#!/usr/bin/env bash
# SOA CRM satış motoru ekranı (pano). Root olarak: bash kur.sh   |   eski ekrana dönmek için: bash kur.sh --kaldir
# İki yeni dosya koyar ve app.js'te /satis-motoru adresini yeni sayfaya yönlendirir. Eski sayfa dosyası yerinde durur
# (Satış Kiti onu kullanmayı sürdürür); veriye ve servise dokunmaz. Tekrar çalıştırılabilir.
set -euo pipefail
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6/soa-pano}"
APP="$HEDEF/public/js/app.js"
[ -f "$APP" ] && [ -f "$HEDEF/server.js" ] || { echo "HATA: $HEDEF bir SOA CRM v2 klasörü değil (Hostinger sunucusunda mısınız?)."; exit 1; }
if [ "${1:-}" = "--kaldir" ]; then
  sed -i "s#\['/satis-motoru', *'satis-panosu'\]#['/satis-motoru', 'satis-motoru']#" "$APP"; echo "Eski satış motoru ekranına dönüldü."; exit 0
fi
grep -Eq "\['/satis-motoru', *'satis-(motoru|panosu)'\]" "$APP" || { echo "HATA: app.js içinde satış motoru adresi bulunamadı. Hiçbir şey değiştirilmedi."; exit 1; }
GECICI=$(mktemp -d); trap 'rm -rf "$GECICI"' EXIT
for f in js/sayfalar/satis-panosu.js css/satis-panosu.css; do
  if [ -d "$KAYNAK" ]; then cp "$KAYNAK/$f" "$GECICI/"; else curl -fsSL "$KAYNAK/$f" -o "$GECICI/$(basename "$f")"; fi
done
install -m 644 "$GECICI/satis-panosu.js" "$HEDEF/public/js/sayfalar/satis-panosu.js"; install -m 644 "$GECICI/satis-panosu.css" "$HEDEF/public/css/satis-panosu.css"
sed -i -E "s#\['/satis-motoru', *'satis-motoru'\]#['/satis-motoru', 'satis-panosu']#" "$APP"
chown "$(stat -c '%U:%G' "$HEDEF/server.js")" "$HEDEF/public/js/sayfalar/satis-panosu.js" "$HEDEF/public/css/satis-panosu.css" "$APP"
echo "== Yeni satış ekranı hazır. Ctrl+F5 ile bakın. =="
