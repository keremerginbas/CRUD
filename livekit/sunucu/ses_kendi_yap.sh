#!/usr/bin/env bash
# Bütün asistanları kendi ses sunucumuzun sesine çevirir (ses_saglayici: kendi). Canlı aramaları kesmez:
# asistan dosyaları her aramada yeniden okunur, değişiklik bir sonraki aramadan itibaren geçerli olur.
#   sudo bash /opt/xre-ai/ses_kendi_yap.sh [ses-adı]        (varsayılan ses: sicak-sabit-hizli)
#   sudo bash /opt/xre-ai/ses_kendi_yap.sh geri             (son yedeğe döner)
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root olarak çalıştırın (sudo)."; exit 1; }
HEDEF=${XRE_AI_KLASORU:-/opt/xre-ai}
KLASOR="$HEDEF/asistanlar"; YEDEK="$HEDEF/yedek"
ADRES=${SES_ADRES:-http://127.0.0.1:8090}
[ -d "$KLASOR" ] || { echo "Asistan klasörü bulunamadı: $KLASOR"; exit 1; }
mkdir -p "$YEDEK"

if [ "${1:-}" = "geri" ]; then
  SON=$(ls -1t "$YEDEK"/asistanlar-ses-*.tgz 2>/dev/null | head -1 || true)
  [ -n "$SON" ] || { echo "Yedek bulunamadı."; exit 1; }
  tar -xzf "$SON" -C "$HEDEF"
  echo "✓ Asistanlar yedekten geri yüklendi: $SON"
  exit 0
fi

SES=${1:-sicak-sabit-hizli}
[[ "$SES" =~ ^[a-z0-9-]{2,40}$ ]] || { echo "Ses adı geçersiz: $SES"; exit 1; }

# Ses sunucusu çalışmıyorsa ya da bu sesi tanımıyorsa hiçbir şey değiştirilmez (yoksa asistanlar sessiz kalır)
SAGLIK=$(curl -s -m 5 "$ADRES/saglik" || true)
case "$SAGLIK" in
  *'"hazir": true'*|*'"hazir":true'*) ;;
  *) echo "✗ Kendi ses sunucumuz hazır değil ($ADRES). Hiçbir asistan değiştirilmedi."; exit 1 ;;
esac
case "$SAGLIK" in
  *"\"$SES\""*) ;;
  *) echo "✗ Ses sunucusunda '$SES' adında bir ses yok. Hiçbir asistan değiştirilmedi."; exit 1 ;;
esac

ARSIV="$YEDEK/asistanlar-ses-$(date +%Y%m%d-%H%M%S).tgz"
tar -czf "$ARSIV" -C "$HEDEF" asistanlar
echo "Yedek alındı: $ARSIV"

# ayarla DOSYA ANAHTAR DEĞER — en üst düzeydeki satır varsa değiştirir, yoksa dosyanın sonuna ekler
ayarla() {
  if grep -qE "^$2:" "$1"; then sed -i -E "s|^$2:.*|$2: $3|" "$1"
  else [ -z "$(tail -c1 "$1")" ] || echo >> "$1"; printf '%s: %s\n' "$2" "$3" >> "$1"; fi
}
DEGISEN=0; ZATEN=0
for f in "$KLASOR"/*.yaml "$KLASOR"/*.yml; do
  [ -f "$f" ] || continue
  if grep -qE "^ses_saglayici: *kendi *$" "$f" && grep -qE "^ses_adi: *$SES *$" "$f"; then ZATEN=$((ZATEN + 1)); continue; fi
  ayarla "$f" ses_saglayici kendi
  ayarla "$f" ses_adi "$SES"
  DEGISEN=$((DEGISEN + 1)); echo "  ✓ $(basename "$f")"
done
echo
echo "Kendi sesimize çevrilen asistan: $DEGISEN   (zaten kendi sesimizde olan: $ZATEN)"
echo "Değişiklik bir sonraki aramadan itibaren geçerli. Geri almak için: sudo bash $HEDEF/ses_kendi_yap.sh geri"
