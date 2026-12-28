#!/usr/bin/env bash
# SOA CRM satış ekranı, müşteri kartı, logo ve renkler. Root olarak: bash kur.sh   |   geri almak için: bash kur.sh --kaldir
# Yeni dosyalar ekler; uygulamanın kendi dosyalarından yalnız app.js (iki adres) ve index.html (bir stil ve bir betik satırı, simge) değişir.
# Müşteri kayıtlarına dokunmaz; yalnız veritabanına üç arama dizini ekler (api/05-hiz.js, --kaldir sonrası da zararsız kalır). Kart ek bilgileri ayrı bir tabloda durur ve --kaldir ile silinmez. Tekrar çalıştırılabilir.
set -euo pipefail
if systemctl is-enabled --quiet soa-yonlendir 2>/dev/null; then echo "HATA: SOA CRM bu sunucudan taşındı. Bu komutu yeni sunucuda çalıştırın. Hiçbir şey değiştirilmedi."; exit 1; fi
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6}"
SERVIS="${SERVIS-anahtar-crm-v2}"
APP="$HEDEF/public/js/app.js"; SAYFA="$HEDEF/public/index.html"; API="$HEDEF/api/50-musteri-karti.js"; API2="$HEDEF/api/51-gorunum.js"; API3="$HEDEF/api/05-hiz.js"
[ -f "$APP" ] && [ -f "$SAYFA" ] && [ -f "$HEDEF/server.js" ] || { echo "HATA: $HEDEF bir SOA CRM v2 klasörü değil (Hostinger sunucusunda mısınız?). Hiçbir şey değiştirilmedi."; exit 1; }
baslat() { [ -z "$SERVIS" ] && return 0; systemctl restart "$SERVIS" || return 1; for _ in 1 2 3; do sleep 2; systemctl is-active --quiet "$SERVIS" || return 1; done; }
geri_al() {
  sed -i -E "s#\['/satis-motoru', *'satis-panosu'\]#['/satis-motoru', 'satis-motoru']#; s#\['/leads/:id', *'musteri-karti'\]#['/leads/:id', 'kisi-karti']#" "$APP"
  sed -i -E '/css\/marka\.css/d; /js\/gorunum\.js/d; s#img/marka/simge\.png#img/favicon.png#' "$SAYFA"
}
if [ "${1:-}" = "--kaldir" ]; then geri_al; rm -f "$API" "$API2" "$API3"; baslat || { echo "HATA: servis açılmadı: journalctl -u $SERVIS -n 30"; exit 1; }; echo "Eski ekranlara ve renklere dönüldü."; exit 0; fi

grep -Eq "\['/satis-motoru', *'satis-(motoru|panosu)'\]" "$APP" && grep -Eq "\['/leads/:id', *'(kisi|musteri)-karti'\]" "$APP" && grep -q '</head>' "$SAYFA" \
  || { echo "HATA: app.js içinde beklenen sayfa adresleri bulunamadı. Hiçbir şey değiştirilmedi."; exit 1; }
GECICI=$(mktemp -d); trap 'rm -rf "$GECICI"' EXIT
DOSYA="soa-pano:public/js/sayfalar/satis-panosu.js soa-pano:public/js/sayfalar/musteri-karti.js soa-pano:public/js/pano-ortak.js soa-pano:public/js/pano-surukle.js soa-pano:public/js/pano-statu.js soa-pano:public/js/pano-randevu.js soa-pano:public/js/odeme-plani.js soa-pano:public/js/gorunum.js
soa-pano:public/css/satis-panosu.css soa-pano:public/css/musteri-karti.css soa-pano:public/css/marka.css soa-pano:public/css/gorunum.css soa-pano:public/img/marka/logo-acik.png soa-pano:public/img/marka/logo-koyu.png soa-pano:public/img/marka/simge.png soa-pano:api/50-musteri-karti.js soa-pano:api/51-gorunum.js soa-pano:api/05-hiz.js
soa-pano:public/fonts/inter.woff2 soa-pano:public/fonts/inter-tr.woff2 soa-pano:public/fonts/inter-LICENSE.txt"
# Hareketli giriş ekranı kuruluysa logosu da yenilenir
[ -f "$HEDEF/public/js/giris-arka.js" ] && DOSYA="$DOSYA soa-giris:public/js/giris-arka.js soa-giris:public/css/giris-arka.css"
echo "1/2 Dosyalar indiriliyor..."
for d in $DOSYA; do
  y="${d#*:}"; k="$KAYNAK/${d%%:*}/${y#public/}"; mkdir -p "$GECICI/$(dirname "$y")"
  if [ -d "$KAYNAK" ]; then cp "$k" "$GECICI/$y"; else curl -fsSL --retry 3 "$k" -o "$GECICI/$y"; fi
done
echo "2/2 Yerleştiriliyor..."
SAHIP=$(stat -c '%U:%G' "$HEDEF/server.js")
mkdir -p "$HEDEF/public/img/marka" "$HEDEF/public/fonts"; chown "$SAHIP" "$HEDEF/public/img/marka" "$HEDEF/public/fonts"
for d in $DOSYA; do y="${d#*:}"; install -m 644 "$GECICI/$y" "$HEDEF/$y"; chown "$SAHIP" "$HEDEF/$y"; done
if ! baslat; then
  rm -f "$API" "$API2" "$API3"; geri_al; baslat || true
  echo "HATA: servis yeni dosyayla açılmadı, eski haline alındı. Şu çıktıyı gönderin: journalctl -u $SERVIS -n 30"; exit 1
fi
sed -i -E "s#\['/satis-motoru', *'satis-motoru'\]#['/satis-motoru', 'satis-panosu']#; s#\['/leads/:id', *'kisi-karti'\]#['/leads/:id', 'musteri-karti']#" "$APP"
grep -q 'css/marka\.css' "$SAYFA" || sed -i 's#</head>#<link rel="stylesheet" href="css/marka.css">\n</head>#' "$SAYFA"
grep -q 'js/gorunum\.js' "$SAYFA" || sed -i 's#</head>#<script type="module" src="js/gorunum.js"></script>\n</head>#' "$SAYFA"
sed -i 's#img/favicon\.png#img/marka/simge.png#' "$SAYFA"
chown "$SAHIP" "$APP" "$SAYFA"
echo; echo "Sunucunun durumu (yavaşlık sürerse bu bölümü gönderin):"
uptime 2>/dev/null || true; free -m 2>/dev/null | sed -n 1,3p || true; ps -eo pcpu,pmem,comm --sort=-pcpu 2>/dev/null | sed -n 1,5p || true
echo "== Yeni tasarım ve hız ayarları hazır. Ctrl+F5 ile bakın. =="
