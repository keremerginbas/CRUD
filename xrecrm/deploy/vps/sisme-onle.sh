#!/usr/bin/env bash
# XRE CRM: veri dosyasının yeniden şişmesini önleyen düzeltmeyi çalışan programa uygular.
# Programı baştan derlemez; kurulu sürüm neyse onun yalnız ilgili satırlarını değiştirir.
# Satırlar beklendiği gibi değilse hiçbir şeye dokunmaz. Açılış başarısızsa eski programa döner.
set -euo pipefail
AD=xrecrm-crm; KLASOR="${VPS_KLASOR:-/opt/xre/xrecrm/deploy/vps}"
docker inspect "$AD" >/dev/null 2>&1 || { echo "HATA: $AD burada yok. Yanlış sunucudasınız (srv1545466 olmalı). Hiçbir şey değişmedi."; exit 1; }
[ -f "$KLASOR/docker-compose.yml" ] && [ -f "$KLASOR/.env" ] || { echo "HATA: $KLASOR bulunamadı. Hiçbir şey değişmedi."; exit 1; }
if docker exec "$AD" grep -q soa-sisme-onle /app/dist/server.js; then echo "TAMAM: düzeltme zaten kurulu."; exit 0; fi
IMAJ=$(docker inspect "$AD" --format '{{.Config.Image}}'); ESKI=$(docker inspect "$AD" --format '{{.Image}}')
case "$IMAJ" in sha256:*|"") echo "HATA: program adı okunamadı. Hiçbir şey değişmedi."; exit 1;; esac
G=$(mktemp -d); trap 'rm -rf "$G"' EXIT
docker cp "$AD":/app/dist/server.js "$G/server.js"
cat > "$G/yama.cjs" <<'JS'
const fs = require("fs"), file = process.argv[2];
let s = fs.readFileSync(file, "utf8");
const put = (name, re, to) => {
  const n = (s.match(new RegExp(re.source, "g")) || []).length;
  if (n !== 1) { console.error(`HATA: "${name}" satırı ${n} kez bulundu (1 olmalı).`); process.exit(1); }
  s = s.replace(re, to);
};
put("mesaj kaydı", /(await processEvolutionWebhook\((\w+), (\w+), req\.body\);\s*await \2\.updateEvent\(saved\d*\.event\.id, \3, \{\s*status: "completed")(\s*\})/,
  (_, a, _s, _o, b) => `${a},\n            payload: { type: "webhook", provider: "evolution", payload: slimWebhookBodyDz(req.body) }${b}`);
put("yeniden deneme", /(lastError: null,\s*payload: \{ \.\.\.)event\.payload(, result \})/, "$1slimWebhookBodyDz(event.payload)$2");
put("yazım sırası", /(this\.timer = setTimeout\(\(\) => \{\s*this\.timer = null;)(\s*const tmp = `\$\{this\.file\}\.tmp`;)/,
  "$1\n      if (this.yaziliyorDz) return this.schedule();\n      this.yaziliyorDz = true;$2");
put("yazım sonu", /(\.catch\(\((\w+)\) => console\.error\("Yerel veritaban[^"]*", \2\)\));/, "$1.finally(() => {\n        this.yaziliyorDz = false;\n      });");
put("kapanış", /(if \(!this\.loaded\) return;\s*const tmp = `\$\{this\.file\})\.tmp`/, "$1.kapanis.tmp`");
s += `
// soa-sisme-onle
function slimWebhookBodyDz(value) {
  if (Array.isArray(value)) return value.map((item) => slimWebhookBodyDz(item));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "base64" && typeof item === "string" && item.length > 1000 ? "[kaydedildi]" : slimWebhookBodyDz(item)]));
}
`;
fs.writeFileSync(file, s);
console.log("5 satır düzeltildi.");
JS
docker run --rm --network none -v "$G":/g "$ESKI" sh -c 'cp /g/server.js /g/yeni.mjs && node /g/yama.cjs /g/yeni.mjs && node --check /g/yeni.mjs' || { echo "Hiçbir şey değişmedi, CRM çalışmaya devam ediyor. Bu yazıyı gönderin."; exit 1; }
docker tag "$ESKI" xrecrm-crm-onceki:sisme
printf 'FROM xrecrm-crm-onceki:sisme\nCOPY yeni.mjs /app/dist/server.js\n' > "$G/Dockerfile"
docker build -q -t xrecrm-crm-duzeltme:sisme "$G" >/dev/null
cd "$KLASOR"
ac() { docker compose -p xrecrm up -d --no-deps --no-build -t 180 crm >/dev/null 2>&1; }
bekle() { for _ in $(seq 30); do docker exec "$AD" node -e 'fetch("http://127.0.0.1:3000/login").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' 2>/dev/null && return 0; sleep 2; done; return 1; }
echo "CRM yeniden başlatılıyor..."
docker tag xrecrm-crm-duzeltme:sisme "$IMAJ"
if ac && bekle && docker exec "$AD" grep -q soa-sisme-onle /app/dist/server.js; then
  echo "TAMAM: düzeltme kuruldu, CRM açıldı."
  docker exec "$AD" ls -la /app/data/xrecrm-data.json
  exit 0
fi
echo "Yeni program açılmadı, eskisine dönülüyor..."
docker tag xrecrm-crm-onceki:sisme "$IMAJ"
if ac && bekle; then echo "Eski program açıldı, veri değişmedi. Bu yazıyı gönderin."; else echo "UYARI: CRM açılmadı. Bu yazıyı hemen gönderin."; fi
exit 1
