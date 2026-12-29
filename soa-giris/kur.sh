#!/usr/bin/env bash
# SOA CRM giriş ekranı (proje fotoğrafları ve giriş kartı). Root olarak: bash kur.sh   |   önceki ekrana dönmek için: bash kur.sh --geri
# Giriş formuna, veriye ve oturum koduna dokunmaz. Proje görselleri depoda değildir: KAYNAK, içinde img/giris bulunan bir klasör olmalı.
set -euo pipefail
if systemctl is-enabled --quiet soa-yonlendir 2>/dev/null; then echo "HATA: SOA CRM bu sunucudan taşındı. Bu komutu yeni sunucuda çalıştırın. Hiçbir şey değiştirilmedi."; exit 1; fi
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"
KAYNAK="${KAYNAK:-$(cd "$(dirname "$0")" && pwd)}"
SERVIS="${SERVIS-anahtar-crm-v2}"
P="$HEDEF/public"; APP="$P/js/app.js"; ONCE="$HEDEF/araclar/giris-onceki"
[ -f "$APP" ] && [ -f "$HEDEF/server.js" ] || { echo "HATA: $HEDEF bir SOA CRM v2 klasörü değil (yeni sunucuda mısınız?). Hiçbir şey değiştirilmedi."; exit 1; }
SAHIP=$(stat -c '%U:%G' "$HEDEF/server.js")
baslat() { [ -z "$SERVIS" ] && return 0; systemctl restart "$SERVIS"; sleep 3; systemctl is-active --quiet "$SERVIS"; }
geri() { install -m 644 "$ONCE/giris-arka.js" "$P/js/giris-arka.js"; install -m 644 "$ONCE/giris-arka.css" "$P/css/giris-arka.css"; chown "$SAHIP" "$P/js/giris-arka.js" "$P/css/giris-arka.css"; }
if [ "${1:-}" = "--geri" ]; then [ -f "$ONCE/giris-arka.js" ] || { echo "HATA: önceki giriş ekranının yedeği yok."; exit 1; }; geri; baslat; echo "TAMAM: önceki giriş ekranına dönüldü. Ctrl+F5 yapın."; exit 0; fi
for f in js/giris-arka.js css/giris-arka.css css/giris-font/poppins-latin-400-normal.woff2 img/giris/{airlife,parion,milas}-{1280,1920,kucuk}.webp img/giris/parion-2560.webp img/marka-denetim; do
  [ "$f" = img/marka-denetim ] && { [ -s "$P/img/marka/logo-acik.png" ] || { echo "HATA: $P/img/marka/logo-acik.png yok. Hiçbir şey değiştirilmedi."; exit 1; }; continue; }
  [ -s "$KAYNAK/$f" ] || { echo "HATA: pakette $f eksik. Hiçbir şey değiştirilmedi."; exit 1; }
done
# önceki ekran bir kez saklanır; yeniden çalıştırınca yedeğin üstüne yazılmaz
if [ -f "$P/js/giris-arka.js" ] && [ ! -f "$ONCE/giris-arka.js" ]; then mkdir -p "$ONCE"; cp "$P/js/giris-arka.js" "$P/css/giris-arka.css" "$ONCE/"; fi
mkdir -p "$P/img/giris" "$P/css/giris-font"
for g in "$KAYNAK"/img/giris/*.webp; do install -m 644 "$g" "$P/img/giris/$(basename "$g" .webp).png"; done # içerik webp; sunucu .png uzantısını önbelleğe aldırır
install -m 644 "$KAYNAK"/css/giris-font/* "$P/css/giris-font/"
install -m 644 "$KAYNAK/css/giris-arka.css" "$P/css/giris-arka.css"; install -m 644 "$KAYNAK/js/giris-arka.js" "$P/js/giris-arka.js"
grep -q 'giris-arka\.js' "$APP" || printf "\nimport('./giris-arka.js').catch(() => {}); // giriş ekranı arka planı\n" >> "$APP"
chmod 755 "$P/img/giris" "$P/css/giris-font"; chown -R "$SAHIP" "$P/img/giris" "$P/css/giris-font" "$P/js/giris-arka.js" "$P/css/giris-arka.css" "$APP"
baslat || { [ -f "$ONCE/giris-arka.js" ] && geri; [ -n "$SERVIS" ] && systemctl restart "$SERVIS" || true; echo "HATA: servis açılmadı, önceki ekran geri kondu. Gönderin: journalctl -u $SERVIS -n 30"; exit 1; }
echo "TAMAM: yeni giriş ekranı kuruldu. Çıkış yapıp Ctrl+F5 ile bakın."
