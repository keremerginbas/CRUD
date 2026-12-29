#!/usr/bin/env bash
# SOA CRM'e sözleşme/dekont onayı, projeler, otomasyonlar, Facebook formları ve CRM asistanını ekler.
# Hostinger sunucusunda root olarak: bash kur.sh   |   kaldırmak için: bash kur.sh --kaldir
# Uygulamanın kendi dosyalarından yalnız index.html'e bir satır ekler; kayıtlar ayrı tablolarda durur ve --kaldir ile silinmez. Tekrar çalıştırılabilir.
set -euo pipefail
if systemctl is-enabled --quiet soa-yonlendir 2>/dev/null; then echo "HATA: SOA CRM bu sunucudan taşındı. Bu komutu yeni sunucuda çalıştırın. Hiçbir şey değiştirilmedi."; exit 1; fi
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6/soa-satis}"
SERVIS="${SERVIS-anahtar-crm-v2}"
SAYFA="$HEDEF/public/index.html"
API="00-00-satis-kural 62-crm-asistan 63-sozlesme 64-facebook 65-mesai 65-proje 66-otomasyon 65-ret 67-sms 68-alacak 69-takip 70-dagitim 71-plan-aktar 72-arama-analiz 73-rapor 74-sozlesme-uret 75-onay-talep 76-finans 77-teslimat 78-eposta 79-anlik 80-is-ortaklari"
DOSYA="api/asistan/isci.js js/satis-ek.js js/satis-dosya.js js/satis-ozet.js js/satis-toplu.js js/sozlesme-uret.js js/onay-talep.js js/cari-ekstre.js js/teslimat.js js/anlik-bildirim.js js/arama-ozet.js js/proje-gezi.js js/sayfalar/satis-dosyalari.js js/sayfalar/facebook.js js/sayfalar/proje-sayfalari.js js/sayfalar/otomasyon.js js/sayfalar/dagitim.js js/sayfalar/bildirimler.js js/sayfalar/is-ortaklari.js js/sayfalar/yonetim-raporu.js css/satis-ek.css css/satis-toplu.css css/proje-gezi.css"
for a in $API; do DOSYA="$DOSYA api/$a.js"; done
hata() { echo "HATA: $*"; exit 1; }
yer() { case "$1" in api/*) echo "$HEDEF/$1";; *) echo "$HEDEF/public/$1";; esac; }
baslat() { [ -z "$SERVIS" ] && return 0; systemctl restart "$SERVIS" || return 1; for _ in 1 2 3; do sleep 2; systemctl is-active --quiet "$SERVIS" || return 1; done; }
sok() { sed -i '/js\/satis-ek\.js/d' "$SAYFA"; for a in $API 04-satis-kapi; do rm -f "$HEDEF/api/$a.js"; done; rm -rf "$HEDEF/api/asistan"; }

[ -f "$HEDEF/server.js" ] && [ -f "$HEDEF/public/js/cekirdek.js" ] && grep -q '</head>' "$SAYFA" 2>/dev/null || hata "$HEDEF bir SOA CRM v2 klasörü değil (Hostinger sunucusunda mısınız?). Hiçbir şey değiştirilmedi."
if [ "${1:-}" = "--kaldir" ]; then sok; baslat || hata "servis açılmadı: journalctl -u $SERVIS -n 30"; echo "Kaldırıldı. Sözleşmeler, dekontlar ve proje dosyaları saklandı; yeniden kurarsanız geri gelir."; exit 0; fi
grep -q 'export function rota' "$HEDEF/public/js/cekirdek.js" || hata "uygulamanın çekirdeği beklenenden farklı. Hiçbir şey değiştirilmedi."
grep -q sistemAsamalari "$HEDEF/api/50-musteri-karti.js" 2>/dev/null || hata "önce satış ekranının (soa-pano) yeni sürümü kurulmalı. Hiçbir şey değiştirilmedi."

# Yeni sunucuda bu paketin dosyaları yerinde geliştirildi (tahsilat ekranı, iş ortakları...); eski kopya üstlerine yazılmasın
[ ! -f "$HEDEF/public/js/tahsilat-gir.js" ] || [ "${UZERINE_YAZ:-}" = 1 ] || hata "bu sunucuda paketin dosyaları sonradan geliştirilmiş (tahsilat-gir.js var); bu kurulum onların üstüne yazardı. Hiçbir şey değiştirilmedi."
echo "1/2 Dosyalar indiriliyor..."
GECICI=$(mktemp -d); trap 'rm -rf "$GECICI"' EXIT
for d in $DOSYA; do mkdir -p "$GECICI/$(dirname "$d")"; if [ -d "$KAYNAK" ]; then cp "$KAYNAK/$d" "$GECICI/$d"; else curl -fsSL --retry 3 "$KAYNAK/$d" -o "$GECICI/$d"; fi; done
for d in $DOSYA; do case "$d" in api/*) node --check "$GECICI/$d";; esac; done
echo "2/2 Yerleştiriliyor..."
SAHIP=$(stat -c '%U:%G' "$HEDEF/server.js"); mkdir -p "$HEDEF/api/asistan"; chown "$SAHIP" "$HEDEF/api/asistan"
# İlk sürüm uygulamanın projeler.js dosyasının üstüne yazıyordu; bizim dosyamız oradaysa eski adres yeni sayfayı açsın
ESKI="$HEDEF/public/js/sayfalar/projeler.js"
if grep -q "proje-sayfa/dosya" "$ESKI" 2>/dev/null; then echo "export { default } from './proje-sayfalari.js';" > "$ESKI"; fi
rm -f "$HEDEF/api/04-satis-kapi.js" # yeni adı 00-00-satis-kural: uygulamanın bütün uçlarından önce çalışmalı
for d in $DOSYA; do install -m 644 "$GECICI/$d" "$(yer "$d")"; chown "$SAHIP" "$(yer "$d")"; done
if ! baslat; then sok; baslat || true; hata "servis yeni dosyayla açılmadı, eski haline alındı. Şu çıktıyı gönderin: journalctl -u $SERVIS -n 30"; fi
# Günlük yedek: her gece 03.30'da (Türkiye saati) veritabanının denetlenmiş kopyası alınır, 14 gün saklanır
mkdir -p "$HEDEF/araclar"; if [ -d "$KAYNAK" ]; then cp "$KAYNAK/yedek.js" "$HEDEF/araclar/soa-yedek.js"; else curl -fsSL --retry 3 "$KAYNAK/yedek.js" -o "$HEDEF/araclar/soa-yedek.js"; fi
if [ -n "$SERVIS" ] && [ -d /etc/cron.d ]; then
  VT=$(systemctl show "$SERVIS" -p Environment 2>/dev/null | tr ' ' '\n' | sed -n 's/^\(Environment=\)\?SOA_DB=//p' | head -1); VT="${VT:-/opt/anahtar-crm/data/soa.db}"
  printf 'SHELL=/bin/bash\nPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\n30 0 * * * root SOA_DB=%s node --no-warnings %s/araclar/soa-yedek.js >> /var/log/soa-yedek.log 2>&1\n' "$VT" "$HEDEF" > /etc/cron.d/soa-yedek; chmod 644 /etc/cron.d/soa-yedek
  if SOA_DB="$VT" node --no-warnings "$HEDEF/araclar/soa-yedek.js" >> /var/log/soa-yedek.log 2>&1; then echo "YEDEK: ilk yedek alındı ve denetlendi ($(dirname "$(dirname "$VT")")/yedek). Her gece yenilenir."; else echo "NOT: yedek alınamadı. Şu çıktıyı gönderin: tail -5 /var/log/soa-yedek.log"; fi
fi
grep -q 'js/satis-ek\.js' "$SAYFA" || sed -i 's#</head>#<script type="module" src="js/satis-ek.js"></script>\n</head>#' "$SAYFA"
ILK=$(ls "$HEDEF/api" | grep '\.js$' | LC_ALL=C sort | head -1); [ "$ILK" = 00-00-satis-kural.js ] || echo "NOT: api klasöründe $ILK dosyası kurallardan önce çalışıyor; dekont ve onay kuralı etkisiz kalabilir. Bu satırı gönderin."
IZ=$(grep -lE "daily_auto_distribute_enabled|unreached_cadence_enabled|first_response_sla_enabled" "$HEDEF"/*.js "$HEDEF"/api/*.js 2>/dev/null | xargs -r grep -lE "setInterval|setTimeout" 2>/dev/null | xargs -r -n1 basename | tr '\n' ' ' || true); echo "BİLGİ: uygulamanın kendi otomasyon motoru: ${IZ:-görünmüyor}"
[ -f "$HEDEF/api/61-wa-asistan.js" ] || echo "NOT: CRM asistanı için WhatsApp bölümünün yeni sürümü de kurulmalı."
echo "TAMAM: Projeler, Sözleşmeler, Otomasyonlar, Facebook formları ve CRM asistanı kuruldu. CRM'i yenileyin (Ctrl+F5)."
