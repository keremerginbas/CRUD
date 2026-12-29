#!/usr/bin/env bash
# Yalnız Satış Kayıtları toplu seçimini ekler. İki yeni dosya koyar, satis-ek.js sonuna tek satır ekler; başka dosyaya dokunmaz.
# YENİ sunucuda root olarak: bash toplu-kur.sh   |   kaldırmak için: bash toplu-kur.sh --kaldir
set -euo pipefail
hata() { echo "HATA: $*"; exit 1; }
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"; SERVIS="${SERVIS-anahtar-crm-v2}"; P="$HEDEF/public"; EK="$P/js/satis-ek.js"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6/soa-satis}"
if systemctl is-enabled --quiet soa-yonlendir 2>/dev/null; then hata "SOA CRM bu sunucudan taşındı; yeni sunucuda çalıştırın. Hiçbir şey değiştirilmedi."; fi
[ -f "$HEDEF/server.js" ] && [ -f "$EK" ] && [ -f "$P/js/sayfalar/satis-ortak.js" ] || hata "$HEDEF içinde SOA CRM bulunamadı. Hiçbir şey değiştirilmedi."
baslat() { [ -z "$SERVIS" ] && return 0; systemctl restart "$SERVIS"; sleep 3; systemctl is-active --quiet "$SERVIS"; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
if [ "${1:-}" = "--kaldir" ]; then sed -i '/satis-toplu\.js/d' "$EK"; rm -f "$P/js/satis-toplu.js" "$P/css/satis-toplu.css"; baslat || hata "servis açılmadı: journalctl -u $SERVIS -n 30"; echo "TAMAM: toplu seçim kaldırıldı."; exit 0; fi
for f in js/satis-toplu.js css/satis-toplu.css; do if [ -d "$KAYNAK" ]; then cp "$KAYNAK/$f" "$T/"; else curl -fsSL --retry 3 "$KAYNAK/$f" -o "$T/$(basename "$f")"; fi; done
cp "$T/satis-toplu.js" "$T/denetim.mjs"; node --check "$T/denetim.mjs" || hata "dosya eksik indi. Hiçbir şey değiştirilmedi."
SAHIP=$(stat -c '%U:%G' "$HEDEF/server.js")
install -m 644 "$T/satis-toplu.js" "$P/js/satis-toplu.js"; install -m 644 "$T/satis-toplu.css" "$P/css/satis-toplu.css"
grep -q 'satis-toplu\.js' "$EK" || printf "\nimport('./satis-toplu.js').catch(e => console.warn('Toplu seçim yüklenemedi:', e.message));\n" >> "$EK"
chown "$SAHIP" "$P/js/satis-toplu.js" "$P/css/satis-toplu.css"
baslat || hata "servis açılmadı. Gönderin: journalctl -u $SERVIS -n 30"
echo "TAMAM: Satış Kayıtları toplu seçimi kuruldu. CRM'i yenileyin (Ctrl+F5)."
