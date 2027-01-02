#!/usr/bin/env bash
# XRE CRM'i (xrecrm-crm) verilen sürüme yükseltir:  bash yukselt.sh <sürüm kodu>
# Yeni program, CRM çalışırken hazırlanır; CRM yalnız geçişte kısa süre kapanır.
# Veri ve kaynak yedeklenir. Yeni program açılmazsa eski programa ve eski veriye döner.
# WhatsApp by XRE, deneme kurulumu, Caddy ve diğer programlara dokunmaz.
set -euo pipefail
SURUM="${1:-}"; AD=xrecrm-crm; KOK="${KAYNAK_KLASOR:-/opt/xre/xrecrm}"; VPS="$KOK/deploy/vps"; YEDEK="${YEDEK_KLASOR:-/root/xre-yedek}"
DEPO="${KAYNAK_ADRES:-https://codeload.github.com/keremerginbas/CRUD/tar.gz}"
dur() { echo "HATA: $1 Hiçbir şey değişmedi."; exit 1; }
[[ "$SURUM" =~ ^[0-9a-f]{40}$ ]] || dur "sürüm kodu eksik."
docker inspect "$AD" >/dev/null 2>&1 || dur "$AD burada yok. Yanlış sunucudasınız (srv1545466 olmalı)."
[ -f "$VPS/docker-compose.yml" ] && [ -f "$VPS/.env" ] || dur "$VPS bulunamadı."
[ "$(docker inspect "$AD" --format '{{.State.Running}}')" = true ] || dur "CRM şu an çalışmıyor."
surum() { docker exec "$AD" printenv XRE_COMMIT 2>/dev/null || true; }
[ "$(surum)" != "$SURUM" ] || { echo "TAMAM: bu sürüm zaten kurulu."; exit 0; }
docker exec "$AD" test -f /app/data/xrecrm-data.json || dur "veri dosyası bulunamadı."
[ "$(df -Pm / | awk 'NR==2{print $4}')" -gt 5000 ] || dur "diskte yer az (5 GB gerekli)."
IMAJ=$(docker inspect "$AD" --format '{{.Config.Image}}'); ESKI=$(docker inspect "$AD" --format '{{.Image}}')
case "$IMAJ" in sha256:*|"") dur "program adı okunamadı.";; esac
mkdir -p "$YEDEK"; chmod 700 "$YEDEK"; TS=$(date +%Y%m%d-%H%M%S)
G=$(mktemp -d); trap 'rm -rf "$G"' EXIT

echo "1/4 Yeni sürüm indiriliyor..."
curl -fsSL --retry 3 "$DEPO/$SURUM" -o "$G/k.tgz" || dur "indirilemedi."
mkdir "$G/k"; tar xzf "$G/k.tgz" -C "$G/k" --strip-components=1 || dur "indirilen dosya bozuk."
YENI="$G/k/xrecrm"; [ -f "$YENI/Dockerfile" ] || dur "indirilen dosya eksik."
# Sunucuya özel dosyalar (gerçek hat listesi, ayarlar) repoda yoktur; yeni kaynağa taşınır.
for f in "$KOK"/config/*; do if [ -f "$f" ] && [ ! -e "$YENI/config/$(basename "$f")" ]; then cp -a "$f" "$YENI/config/"; fi; done

echo "2/4 Yeni program hazırlanıyor (birkaç dakika sürer, CRM bu sırada açık)..."
docker build -t "xrecrm-crm-yeni:$TS" --build-arg XRE_COMMIT="$SURUM" --build-arg XRE_COMMIT_DATE="$(date -u +%FT%TZ)" "$YENI" >"$YEDEK/yukseltme-$TS.log" 2>&1 \
  || { tail -25 "$YEDEK/yukseltme-$TS.log"; dur "program hazırlanamadı. Yukarıdaki yazıyı gönderin."; }

ac() { (cd "$VPS" && docker compose -p xrecrm up -d --no-deps --no-build -t 180 crm) >/dev/null 2>&1; }
bekle() { for _ in $(seq 45); do docker exec "$AD" node -e 'fetch("http://127.0.0.1:3000/login").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' 2>/dev/null && return 0; sleep 2; done; return 1; }
say() { docker run --rm -i --network none --volumes-from "$AD" "$ESKI" node - <<'JS'
const d = JSON.parse(require("fs").readFileSync("/app/data/xrecrm-data.json", "utf8"));
if (!d.records?.length) process.exit(1);
console.log(d.records.length);
JS
}
geri() {
  trap 'rm -rf "$G"' EXIT
  echo "Eski programa dönülüyor..."
  docker logs --tail 25 "$AD" 2>&1 || true
  docker stop -t 180 "$AD" >/dev/null 2>&1 || true
  docker run --rm --network none --volumes-from "$AD" -v "$YEDEK":/yedek "$ESKI" sh -c "tar xzf /yedek/veri-$TS.tgz -C /app/data" || echo "UYARI: veri yedeği geri yazılamadı."
  docker tag "$ESKI" "$IMAJ"
  if ac && bekle; then echo "Eski program açıldı, veri eski halinde. Bu yazıyı gönderin."; else echo "UYARI: CRM açılmadı. Bu yazıyı hemen gönderin."; fi
  exit 1
}

echo "3/4 Veri yedekleniyor ve yeni programa geçiliyor (CRM kısa süre kapalı)..."
docker tag "$ESKI" "xrecrm-crm-onceki:$TS"
trap 'docker start "$AD" >/dev/null 2>&1; rm -rf "$G"; echo "Yedek alınamadı; eski program yeniden açıldı."' EXIT
docker stop -t 180 "$AD" >/dev/null
ONCE=$(say)
# Medya dosyaları değişmez; yedekte yalnız veri ve ayar dosyaları vardır.
docker run --rm --network none --volumes-from "$AD" -v "$YEDEK":/yedek "$ESKI" sh -c "cd /app/data && tar czf /yedek/veri-$TS.tgz --exclude=./media --exclude=./media-eski --exclude=./backups . && tar tzf /yedek/veri-$TS.tgz | grep -q '^./xrecrm-data.json$' && chmod 600 /yedek/veri-$TS.tgz"
trap geri ERR; trap 'rm -rf "$G"' EXIT
docker tag "xrecrm-crm-yeni:$TS" "$IMAJ"
ac || geri
bekle || geri
[ "$(surum)" = "$SURUM" ] || geri
SONRA=$(say) || geri
[ "$SONRA" -ge "$ONCE" ] || { echo "Kayıt sayısı düştü: $ONCE -> $SONRA"; geri; }
trap - ERR

echo "4/4 Kaynak klasörü güncelleniyor..."
tar czf "$YEDEK/kaynak-$TS.tgz" --exclude=node_modules --exclude=dist -C "$(dirname "$KOK")" "$(basename "$KOK")"; chmod 600 "$YEDEK/kaynak-$TS.tgz"
# .env repoda yoktur; docker-compose.yml sunucuda özelleştirilmiş olabilir, korunur.
rm -f "$YENI/deploy/vps/docker-compose.yml"
for d in client server shared public; do rm -rf "${KOK:?}/$d"; done
cp -a "$YENI/." "$KOK/"
echo "TAMAM: CRM yeni sürümle açıldı."
echo "Kayıt: $ONCE önce, $SONRA sonra. Sürüm: ${SURUM:0:7}. Yedekler: $YEDEK (veri-$TS.tgz, kaynak-$TS.tgz)"
