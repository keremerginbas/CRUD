#!/usr/bin/env bash
# Santral (Netgsm dahili listesi) sayfasını SOA CRM v2'ye kurar. Root olarak çalıştırın.
# Tekrar çalıştırılabilir; müşteri verisine (data klasörü) dokunmaz.
#   bash kur.sh            -> /opt/anahtar-crm/v2 içine kurar ve servisi yeniden başlatır
#   HEDEF=/yol bash kur.sh -> başka bir v2 klasörüne kurar
set -euo pipefail
if systemctl is-enabled --quiet soa-yonlendir 2>/dev/null; then echo "HATA: SOA CRM bu sunucudan taşındı. Bu komutu yeni sunucuda çalıştırın. Hiçbir şey değiştirilmedi."; exit 1; fi
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6/anahtar-santral}"
DOSYALAR="api/40-santral.js public/js/sayfalar/santral.js public/css/santral.css public/santral.html public/js/santral-tek.js public/js/santral-ara.js public/js/santral-telefon.js public/js/santral-telefon-motoru.js yama.js"

[ -f "$HEDEF/server.js" ] && [ -d "$HEDEF/api" ] && [ -f "$HEDEF/public/js/app.js" ] || { echo "HATA: $HEDEF bir SOA CRM v2 klasörü değil."; exit 1; }
command -v node >/dev/null || { echo "HATA: node bulunamadı."; exit 1; }

GECICI=$(mktemp -d); trap 'rm -rf "$GECICI"' EXIT
echo "1/4 Dosyalar indiriliyor..."
for f in $DOSYALAR; do
  mkdir -p "$GECICI/$(dirname "$f")"
  if [ -d "$KAYNAK" ]; then cp "$KAYNAK/$f" "$GECICI/$f"; else curl -fsSL "$KAYNAK/$f" -o "$GECICI/$f"; fi
done
# İnen dosyalar gerçekten JavaScript mi (hata sayfası değil mi)?
node --check "$GECICI/api/40-santral.js" && node --check "$GECICI/yama.js"
grep -q "export default" "$GECICI/public/js/sayfalar/santral.js" || { echo "HATA: indirilen sayfa dosyası bozuk."; exit 1; }

echo "2/4 Değişecek iki dosyanın yedeği alınıyor..."
YEDEK="$HEDEF/../santral-kurulum-yedek-$(date +%Y%m%d-%H%M%S)"; mkdir -p "$YEDEK"
cp "$HEDEF/public/js/app.js" "$HEDEF/public/js/kabuk.js" "$YEDEK/"
echo "    Yedek: $YEDEK"

echo "3/4 Dosyalar yerleştiriliyor..."
# Menüye ekleme başarısız olsa da kurulum sürer: sayfa <adres>/santral.html üzerinden her zaman açılır.
node "$GECICI/yama.js" "$HEDEF" || echo "    UYARI: menüye eklenemedi; sayfa yine de /santral.html adresinden açılır."
SAHIP=$(stat -c '%U:%G' "$HEDEF/server.js")
for f in api/40-santral.js public/js/sayfalar/santral.js public/css/santral.css public/santral.html public/js/santral-tek.js public/js/santral-ara.js public/js/santral-telefon.js public/js/santral-telefon-motoru.js; do
  install -D -m 644 "$GECICI/$f" "$HEDEF/$f"; chown "$SAHIP" "$HEDEF/$f"
done
chown "$SAHIP" "$HEDEF/public/js/app.js" "$HEDEF/public/js/kabuk.js"

echo "4/4 Servis yeniden başlatılıyor..."
BIRIM=$(grep -ls "WorkingDirectory=$HEDEF\$" /etc/systemd/system/*.service 2>/dev/null | head -1 || true)
if [ -n "$BIRIM" ]; then
  AD=$(basename "$BIRIM"); systemctl restart "$AD"; sleep 2
  systemctl is-active --quiet "$AD" && echo "    $AD çalışıyor." || { echo "HATA: $AD açılmadı. Kayıtlar: journalctl -u $AD -n 30 --no-pager"; echo "Geri almak için: cp $YEDEK/*.js $HEDEF/public/js/ && rm $HEDEF/api/40-santral.js && systemctl restart $AD"; exit 1; }
else
  echo "    Servis dosyası bulunamadı; v2 sunucusunu elle yeniden başlatın."
fi
echo "== Santral sayfası kuruldu. =="
echo "Her zaman açılan adres: <CRM adresi>/santral.html"
echo "Sol menüdeki 'Santral' bağlantısı, uygulamanın menü dosyası yeniden yüklenirse kaybolabilir; bu adres kaybolmaz."
