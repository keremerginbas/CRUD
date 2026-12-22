#!/usr/bin/env bash
# SOA CRM giriş ekranı arka planı. Root olarak: bash kur.sh   |   kaldırmak için: bash kur.sh --kaldir
# app.js sonuna tek satır ekler; giriş formuna, veriye ve servise dokunmaz. Tekrar çalıştırılabilir.
set -euo pipefail
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6/soa-giris}"
APP="$HEDEF/public/js/app.js"
[ -f "$APP" ] && [ -f "$HEDEF/server.js" ] || { echo "HATA: $HEDEF bir SOA CRM v2 klasörü değil (Hostinger sunucusunda mısınız?)."; exit 1; }
if [ "${1:-}" = "--kaldir" ]; then
  sed -i '/giris-arka\.js/d' "$APP"; echo "Giriş ekranı eski haline döndü. Fotoğraflar $HEDEF/public/img/giris klasöründe duruyor."; exit 0
fi
SAHIP=$(stat -c '%U:%G' "$HEDEF/server.js")
GECICI=$(mktemp -d); trap 'rm -rf "$GECICI"' EXIT
al() { if [ -d "$KAYNAK" ]; then cp "$KAYNAK/$1" "$GECICI/$(basename "$1")"; else curl -fsSL "$KAYNAK/$1" -o "$GECICI/$(basename "$1")"; fi; }
echo "1/3 Dosyalar indiriliyor..."; al js/giris-arka.js; al css/giris-arka.css; al fotograflar.txt
echo "2/3 Fotoğraflar kendi sunucunuza indiriliyor (yaklaşık 6 MB)..."
mkdir -p "$HEDEF/public/img/giris"; n=0
while read -r ad; do
  [ -n "$ad" ] || continue; n=$((n+1))
  for boy in 1024:80 2048:78; do
    w=${boy%:*}; f="$HEDEF/public/img/giris/$n-$w.png"; [ -s "$f" ] && continue
    # Dosyalar webp'dir; sunucu yalnız .png uzantısını önbelleğe aldırdığı için .png adıyla durur (tarayıcı içeriğe bakar).
    curl -fsS --retry 3 -m 60 -o "$GECICI/foto" "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_$ad.png&w=$w&q=${boy#*:}"
    [ "$(head -c 4 "$GECICI/foto")" = "RIFF" ] || { echo "HATA: $n. fotoğraf inmedi. Giriş ekranı değiştirilmedi."; exit 1; }
    install -m 644 "$GECICI/foto" "$f"
  done
done < "$GECICI/fotograflar.txt"
echo "3/3 Yerleştiriliyor..."
install -m 644 "$GECICI/giris-arka.js" "$HEDEF/public/js/giris-arka.js"; install -m 644 "$GECICI/giris-arka.css" "$HEDEF/public/css/giris-arka.css"
grep -q 'giris-arka\.js' "$APP" || printf "\nimport('./giris-arka.js').catch(() => {}); // giriş ekranı arka planı\n" >> "$APP"
chown -R "$SAHIP" "$HEDEF/public/img/giris" "$HEDEF/public/js/giris-arka.js" "$HEDEF/public/css/giris-arka.css" "$APP"
echo "== Giriş ekranı hazır. Çıkış yapıp Ctrl+F5 ile bakın. =="
