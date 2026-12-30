#!/usr/bin/env bash
# Düzen paketi. YENİ sunucuda root olarak: bash kur.sh   |   geri almak için: bash kur.sh --kaldir
# Yeni dosyalarını koyar, on bir dosyada küçük parçaları değiştirir (yama.js). Beklediği parçayı bulamazsa hiçbir şey değiştirmez.
set -euo pipefail
hata() { echo "HATA: $*"; exit 1; }
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"; SERVIS="${SERVIS-anahtar-crm-v2}"; P="$HEDEF/public"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6/soa-duzen}"
YENI="js/pano-is.js js/kart-akis.js js/kart-birlesik.js js/daire-secici.js js/teklif-akis.js js/menu-kaydir.js js/menu-grup.js js/sayfalar/tapu-kocan.js js/sayfalar/mukerrer.js js/sayfalar/eski-gorevler.js js/sayfalar/odeme-plani-olustur.js css/soa-duzen.css"
DEGISEN="js/kabuk.js js/satis-ek.js js/sayfalar/musteriler.js js/sayfalar/kisi-karti.js js/sayfalar/musteri-karti.js js/sayfalar/kisi-karti-modallar.js js/sayfalar/satis-ortak.js js/sayfalar/kisi-karti-sekmeler.js js/sayfalar/satis-panosu.js js/sayfalar/satis-dosyalari.js js/sayfalar/satis-envanter.js"
API="00-01-soa-duzen.js 00-02-teklif-akis.js 00-03-pano-is.js 00-04-eski-gorev.js"
if systemctl is-enabled --quiet soa-yonlendir 2>/dev/null; then hata "SOA CRM bu sunucudan taşındı; yeni sunucuda çalıştırın. Hiçbir şey değiştirilmedi."; fi
[ -f "$HEDEF/server.js" ] && [ -f "$P/js/sayfalar/musteri-karti.js" ] && [ -f "$P/js/odeme-plani.js" ] || hata "$HEDEF içinde SOA CRM bulunamadı. Hiçbir şey değiştirilmedi."
VT="${SOA_DB:-}"; [ -n "$VT" ] || [ -z "$SERVIS" ] || VT=$(systemctl show "$SERVIS" -p Environment 2>/dev/null | tr ' ' '\n' | sed -n 's/^\(Environment=\)\?SOA_DB=//p' | head -1)
VT="${VT:-$(dirname "$HEDEF")/data/soa.db}"; [ -f "$VT" ] || hata "veritabanı bulunamadı ($VT). Hiçbir şey değiştirilmedi."
KASA="$(dirname "$(dirname "$VT")")/yedek/duzen-oncesi"; SAHIP=$(stat -c '%U:%G' "$HEDEF/server.js")
# Bizim koyduğumuz ama sonradan başkasının geliştirdiği dosyalara dokunulmaz (soa-daire: ödeme planındaki daire seçimi)
KALAN=""; for f in $YENI; do
  if [ -f "$P/$f" ] && { grep -q 'soa-daire' "$P/$f" || { E=$(sed -n "s#  $f\$##p" "$KASA/yeni.txt" 2>/dev/null); [ -n "$E" ] && [ "$E" != "$(sha256sum < "$P/$f" | cut -d' ' -f1)" ]; }; }; then echo "Dokunulmadı (sonradan geliştirilmiş): $f"; else KALAN="$KALAN $f"; fi
done; YENI="$KALAN"
baslat() { [ -z "$SERVIS" ] && return 0; systemctl restart "$SERVIS" || return 1; sleep 4; systemctl is-active --quiet "$SERVIS"; }
geri() { for f in $DEGISEN; do cp "$KASA/$f" "$P/$f"; chown "$SAHIP" "$P/$f"; done; for f in $API; do rm -f "$HEDEF/api/$f"; done; for f in $YENI; do rm -f "$P/$f"; done; }
if [ "${1:-}" = "--kaldir" ]; then
  [ -f "$KASA/ozet.txt" ] || hata "kurulum yedeği yok; geri alınacak bir şey bulunamadı."
  (cd "$P" && sha256sum --quiet -c "$KASA/ozet.txt") || hata "yukarıdaki dosyalar kurulumdan sonra elle değiştirilmiş. O değişiklikler kaybolmasın diye geri alınmadı. Eski hâlleri: $KASA"
  D=""; for f in $DEGISEN; do ! grep -q '/\* soa-duzen' "$P/$f" || D="$D $f"; done; DEGISEN="$D" # yalnız yamalanmış dosyalar
  for f in $DEGISEN; do [ -f "$KASA/$f" ] || hata "yedek eksik: $f. Geri alınmadı."; done
  geri; rm -f "$KASA/ozet.txt"; baslat || hata "servis açılmadı: journalctl -u $SERVIS -n 30"; echo "TAMAM: düzen paketi kaldırıldı. Birleştirilmiş kayıtlar ayrılmaz."; exit 0
fi
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; mkdir -p "$T/p"
for f in yama.js $(printf 'api/%s ' $API) $YENI; do mkdir -p "$T/$(dirname "$f")"; if [ -d "$KAYNAK" ]; then cp "$KAYNAK/$f" "$T/$f"; else curl -fsSL --retry 3 "$KAYNAK/$f" -o "$T/$f"; fi; done
for f in yama.js $(printf 'api/%s ' $API); do node --check "$T/$f" || hata "dosya eksik indi. Hiçbir şey değiştirilmedi."; done
for f in $YENI; do case "$f" in *.js) cp "$T/$f" "$T/denetim.mjs"; node --check "$T/denetim.mjs" || hata "dosya eksik indi. Hiçbir şey değiştirilmedi.";; esac; done
node "$T/yama.js" "$P" --dene || hata "Hiçbir şey değiştirilmedi. Yukarıdaki satırları gönderin."
# Birleştirme geri alınamadığı için veritabanının bir kopyası saklanır (yalnız ilk kurulumda)
if [ ! -f "$KASA/soa.db" ]; then
  mkdir -p "$KASA"; chmod 700 "$KASA"; rm -f "$KASA/soa.db.yarim"
  node --no-warnings -e 'const {DatabaseSync}=require("node:sqlite"),[,a,b]=process.argv,d=new DatabaseSync(a);d.exec("PRAGMA busy_timeout=15000");d.prepare("VACUUM INTO ?").run(b);d.close();const k=new DatabaseSync(b,{readOnly:true});if(k.prepare("PRAGMA quick_check").get().quick_check!=="ok")process.exit(1)' "$VT" "$KASA/soa.db.yarim" || { rm -f "$KASA/soa.db.yarim"; hata "veritabanı kopyası alınamadı (disk dolu olabilir: df -h). Hiçbir şey değiştirilmedi."; }
  mv "$KASA/soa.db.yarim" "$KASA/soa.db"; chmod 600 "$KASA/soa.db"
fi
# Bir adım aksarsa bu çalıştırmadan önceki hâle dönülür (önceki kurulum silinmez)
VARDI=""; for f in $(printf 'api/%s ' $API) $(printf 'public/%s ' $YENI $DEGISEN); do [ -f "$HEDEF/$f" ] && VARDI="$VARDI $f"; done; tar -C "$HEDEF" -cf "$T/once.tar" $VARDI
oncesine() { for f in $API; do rm -f "$HEDEF/api/$f"; done; for f in $YENI; do rm -f "$P/$f"; done; tar -C "$HEDEF" -xf "$T/once.tar"; }
# Kurulumdan sonra elle değiştirilmiş dosyalar: eski özeti korunur ki --kaldir onları ezmesin
ELLE=""; [ ! -f "$KASA/ozet.txt" ] || ELLE=$(cd "$P" && sha256sum -c "$KASA/ozet.txt" 2>/dev/null | sed -n 's/: FAILED.*//p' || true)
for f in $DEGISEN; do grep -q '/\* soa-duzen' "$P/$f" || { mkdir -p "$KASA/$(dirname "$f")"; cp "$P/$f" "$KASA/$f"; }; done
for f in $API; do install -m 644 "$T/api/$f" "$HEDEF/api/$f"; chown "$SAHIP" "$HEDEF/api/$f"; done
for f in $YENI; do install -m 644 "$T/$f" "$P/$f"; chown "$SAHIP" "$P/$f"; done
node "$T/yama.js" "$P" || { oncesine; hata "değişiklik yazılamadı, eski hâline döndürüldü."; }
for f in $DEGISEN; do chown "$SAHIP" "$P/$f"; done
baslat || { oncesine; baslat || true; hata "servis açılmadı, dosyalar eski hâline döndürüldü. Gönderin: journalctl -u $SERVIS -n 30"; }
(cd "$P" && sha256sum $DEGISEN) > "$T/ozet.txt"
for f in $ELLE; do E=$(grep "  $f\$" "$KASA/ozet.txt"); sed -i "s#^.*  $f\$#$E#" "$T/ozet.txt"; done; cp "$T/ozet.txt" "$KASA/ozet.txt"
touch "$KASA/yeni.txt"; for f in $YENI; do sed -i "\\#  $f\$#d" "$KASA/yeni.txt"; done; (cd "$P" && sha256sum $YENI) >> "$KASA/yeni.txt"
echo "TAMAM: düzen paketi kuruldu. CRM'i yenileyin (Ctrl+F5). Kurulum öncesi kopya: $KASA"
