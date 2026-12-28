#!/usr/bin/env bash
# SOA CRM giriş ekranı (kaydırdıkça dalan sahne). Root olarak: bash kur.sh   |   kaldırmak için: bash kur.sh --kaldir
# app.js sonuna tek satır ekler; giriş formuna, veriye ve servise dokunmaz. Tekrar çalıştırılabilir.
set -euo pipefail
if systemctl is-enabled --quiet soa-yonlendir 2>/dev/null; then echo "HATA: SOA CRM bu sunucudan taşındı. Bu komutu yeni sunucuda çalıştırın. Hiçbir şey değiştirilmedi."; exit 1; fi
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6/soa-giris}"
APP="$HEDEF/public/js/app.js"
[ -f "$APP" ] && [ -f "$HEDEF/server.js" ] || { echo "HATA: $HEDEF bir SOA CRM v2 klasörü değil (Hostinger sunucusunda mısınız?)."; exit 1; }
if [ "${1:-}" = "--kaldir" ]; then
  sed -i '/giris-arka\.js/d' "$APP"; echo "Giriş ekranı eski haline döndü. Fotoğraflar $HEDEF/public/img/dalis klasöründe duruyor."; exit 0
fi
SAHIP=$(stat -c '%U:%G' "$HEDEF/server.js")
GECICI=$(mktemp -d); trap 'rm -rf "$GECICI"' EXIT
al() { if [ -d "$KAYNAK" ]; then cp "$KAYNAK/$1" "$GECICI/$(basename "$1")"; else curl -fsSL "$KAYNAK/$1" -o "$GECICI/$(basename "$1")"; fi; }
echo "1/3 Dosyalar indiriliyor..."; al js/giris-arka.js; al css/giris-arka.css; al fotograflar.txt
echo "2/3 Fotoğraflar kendi sunucunuza indiriliyor (99 dosya, yaklaşık 20 MB)..."
D="$HEDEF/public/img/dalis"; mkdir -p "$D"
# Dosyalar webp'dir; sunucu yalnız .png uzantısını önbelleğe aldırdığı için .png adıyla durur.
indir() { # sıra kimlik boy kalite
  f="$D/$1-$3.png"; [ -s "$f" ] && return 0
  curl -fsS --retry 3 -m 60 -o "$f.yeni" "https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_$2.png&w=$3&q=$4"
  [ "$(head -c 4 "$f.yeni")" = "RIFF" ] && chmod 644 "$f.yeni" && mv "$f.yeni" "$f"
}
export D; export -f indir
awk 'NF{n++; print n,$1,512,72; print n,$1,1024,80; print n,$1,2048,78}' "$GECICI/fotograflar.txt" | xargs -P 8 -L 1 bash -c 'indir "$@"' _ \
  || { rm -f "$D"/*.yeni; echo "HATA: bazı fotoğraflar inmedi. Giriş ekranı değiştirilmedi; komutu yeniden çalıştırın, kaldığı yerden sürer."; exit 1; }
echo "3/3 Yerleştiriliyor..."
install -m 644 "$GECICI/giris-arka.js" "$HEDEF/public/js/giris-arka.js"; install -m 644 "$GECICI/giris-arka.css" "$HEDEF/public/css/giris-arka.css"
grep -q 'giris-arka\.js' "$APP" || printf "\nimport('./giris-arka.js').catch(() => {}); // giriş ekranı arka planı\n" >> "$APP"
chown -R "$SAHIP" "$HEDEF/public/img/dalis" "$HEDEF/public/js/giris-arka.js" "$HEDEF/public/css/giris-arka.css" "$APP"
# önceki sürümün artık kullanılmayan dokuz fotoğrafı
for i in 1 2 3 4 5 6 7 8 9; do rm -f "$HEDEF/public/img/giris/$i-1024.png" "$HEDEF/public/img/giris/$i-2048.png"; done; rmdir "$HEDEF/public/img/giris" 2>/dev/null || true
echo "== Giriş ekranı hazır. Çıkış yapıp Ctrl+F5 ile bakın. =="
