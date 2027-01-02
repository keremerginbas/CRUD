#!/usr/bin/env bash
# XRE CRM veri dosyasını hafifletir (bir kerelik bakım).
# İşlenmiş WhatsApp olaylarında kalan ham dosya kopyalarını (base64) çıkarır. Sohbet, müşteri ve
# medya kayıtlarına dokunmaz. Media klasöründe karşılığı olmayan dosyalar önce data/media-eski'ye yazılır.
# CRM bu sırada kapanır; betik nasıl biterse bitsin yeniden açılır.
set -euo pipefail
AD="${CRM_KAP:-xrecrm-crm}"; YEDEK="${YEDEK_KLASOR:-/root/xre-yedek}"
command -v docker >/dev/null && docker inspect "$AD" >/dev/null 2>&1 || { echo "HATA: $AD burada yok. Yanlış sunucudasınız (srv1545466 olmalı). Hiçbir şey değişmedi."; exit 1; }
IMAJ=$(docker inspect "$AD" --format '{{.Image}}')
docker exec "$AD" test -f /app/data/xrecrm-data.json || { echo "HATA: veri dosyası bulunamadı. Hiçbir şey değişmedi."; exit 1; }
mkdir -p "$YEDEK"; chmod 700 "$YEDEK"
BOS=$(df -Pm "$YEDEK" | awk 'NR==2{print $4}')
[ "$BOS" -gt 3000 ] || { echo "HATA: diskte yer az ($BOS MB). Hiçbir şey değişmedi."; exit 1; }
trap 'docker start "$AD" >/dev/null && echo "CRM yeniden başlatıldı."' EXIT
echo "CRM kapatılıyor (son kayıtlar yazılıyor)..."
docker stop -t 180 "$AD" >/dev/null
docker run --rm -i --network none --volumes-from "$AD" -v "$YEDEK":/yedek "$IMAJ" node --max-old-space-size=6000 - <<'JS'
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const DIR = "/app/data", FILE = DIR + "/xrecrm-data.json", mb = (n) => (n / 1048576).toFixed(1) + " MB";
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
if (!Array.isArray(data.records) || !Array.isArray(data.events) || !data.records.length) throw new Error("Veri beklenen biçimde değil; değişiklik yapılmadı.");
const backup = `/yedek/temizlik-oncesi-${new Date().toISOString().slice(0, 23).replace(/[-:.]/g, "")}.json`;
fs.copyFileSync(FILE, backup, fs.constants.COPYFILE_EXCL); fs.chmodSync(backup, 0o600);
if (fs.statSync(backup).size !== fs.statSync(FILE).size) throw new Error("Yedek eksik; değişiklik yapılmadı.");
console.log("Yedek alındı:", path.basename(backup), mb(fs.statSync(backup).size));
const recordsBefore = sha(JSON.stringify(data.records)), count = data.events.length;
const known = new Set();
if (fs.existsSync(DIR + "/media")) for (const f of fs.readdirSync(DIR + "/media")) { const p = DIR + "/media/" + f; if (fs.statSync(p).isFile()) known.add(sha(fs.readFileSync(p))); }
let cut = 0, matched = 0, rescued = 0, qr = 0;
const walk = (x, isQr) => {
  if (!x || typeof x !== "object") return;
  for (const [k, v] of Object.entries(x)) {
    if (k === "base64" && typeof v === "string" && v.length > 1000) {
      if (isQr) qr++;
      else {
        const buf = Buffer.from(v.replace(/^data:[^,]+,/, ""), "base64"), h = sha(buf);
        if (known.has(h)) matched++;
        else { fs.mkdirSync(DIR + "/media-eski", { recursive: true, mode: 0o700 }); fs.writeFileSync(`${DIR}/media-eski/${h}`, buf, { mode: 0o600 }); known.add(h); rescued++; }
      }
      cut += v.length; x[k] = "[kaydedildi]";
    } else walk(v, isQr || k === "qrcode");
  }
};
for (const e of data.events)
  if (e.status === "completed" && e.payload?.type === "webhook" && e.payload?.provider === "evolution") walk(e.payload.payload, e.payload.payload?.event === "qrcode.updated");
const tmp = FILE + ".hafif.tmp";
fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
const check = JSON.parse(fs.readFileSync(tmp, "utf8"));
if (sha(JSON.stringify(check.records)) !== recordsBefore || check.events.length !== count) { fs.unlinkSync(tmp); throw new Error("Denetim tutmadı; değişiklik yapılmadı."); }
fs.renameSync(tmp, FILE);
console.log(`Kayıtlar aynı: ${check.records.length} kayıt, ${count} olay`);
console.log(`Çıkarılan: ${mb(cut)} (medya klasöründe olan ${matched}, media-eski'ye alınan ${rescued}, eski QR ${qr})`);
console.log("YENİ BOYUT:", mb(fs.statSync(FILE).size));
JS
trap - EXIT
docker start "$AD" >/dev/null
for _ in $(seq 30); do
  if docker exec "$AD" node -e 'fetch("http://127.0.0.1:3000/login").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' 2>/dev/null; then
    echo "TAMAM: CRM açıldı."
    docker exec "$AD" sh -c 'echo "Kurulu sürüm: ${XRE_COMMIT:-bilinmiyor} ${XRE_COMMIT_DATE:-}"'
    exit 0
  fi
  sleep 2
done
echo "UYARI: CRM bir dakikada yanıt vermedi. Bu yazıyı gönderin."; exit 1
