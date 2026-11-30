#!/usr/bin/env bash
# Bütün NetGSM numaralarını sırayla dener: her numaradan verdiğiniz telefonu arar, NetGSM'in kabul edip etmediğine bakar,
# sonra o aramayı kapatıp sıradakine geçer. Yapay zekâ konuşmaz; amaç yalnızca "bu numaradan arama çıkıyor mu".
#   sudo bash /opt/xre-ai/numaralari_dene.sh 05061288930
#   sudo bash /opt/xre-ai/numaralari_dene.sh 05061288930 5632 5654     (yalnızca son dört hanesi bunlar olanlar)
# Telefonunuz her numara için kısa süre çalar; AÇMAYIN. Ekranda görünen numaranın doğru olduğuna bakmanız yeterli.
# O sırada gerçek bir görüşme taşıyan numara atlanır (görüşme kesilmez).
set -uo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root olarak çalıştırın (sudo)."; exit 1; }
HEDEF=$(echo "${1:-}" | tr -cd '0-9'); HEDEF=0$(echo "$HEDEF" | sed -E 's/^(90|0)//')
[ "${#HEDEF}" -eq 11 ] || { echo "Kullanım: sudo bash numaralari_dene.sh <aranacak cep numarası> [son dört hane …]"; exit 1; }
shift; SUZGEC=("$@")
BEKLE=${BEKLE:-22}                       # NetGSM'in reddi en geç ~16 sn'de geliyor (gerçek hatta görüldü)
GUNLUK=/var/log/asterisk/trunk_dene.log; touch "$GUNLUK"; chown asterisk:asterisk "$GUNLUK" 2>/dev/null || chmod 666 "$GUNLUK"
AYAR=${AYAR:-/opt/xre-ai/numaralar.yaml}

ad_bul() {  # numaralar.yaml içinden proje adı (bulunamazsa boş)
  python3 - "$AYAR" "$1" 2>/dev/null <<'PY' || true
import re, sys
try:
    metin = open(sys.argv[1], encoding="utf-8").read()
except OSError:
    raise SystemExit
for blok in re.split(r"\n\s*-\s", "\n" + metin):
    if sys.argv[2] in re.sub(r"\D", "", blok):
        m = re.search(r"\bad:\s*[\"']?([^\"'\n,}]+)", blok)
        if m:
            print(m.group(1).strip()); break
PY
}
kanal() { asterisk -rx "core show channels concise" 2>/dev/null | grep -E "^PJSIP/trunk-$1-" | cut -d'!' -f1; }

mapfile -t NUMARALAR < <(grep -oE '^\[trunk-[0-9]{10}\]' /etc/asterisk/pjsip.conf | tr -d '[]' | sed 's/^trunk-//' | sort -u)
[ "${#NUMARALAR[@]}" -gt 0 ] || { echo "Tanımlı trunk bulunamadı. Önce: sudo bash /opt/xre-ai/trunk_ekle.sh"; exit 1; }
if [ "${#SUZGEC[@]}" -gt 0 ]; then    # yalnızca istenen son dört haneler
  SECILEN=(); for N in "${NUMARALAR[@]}"; do for s in "${SUZGEC[@]}"; do [ "${N: -4}" = "$s" ] && SECILEN+=("$N"); done; done
  [ "${#SECILEN[@]}" -gt 0 ] || { echo "Verdiğiniz son dört hanelerle eşleşen numara yok: ${SUZGEC[*]}"; exit 1; }
  NUMARALAR=("${SECILEN[@]}")
fi
echo "Aranacak telefon: $HEDEF · denenecek numara: ${#NUMARALAR[@]} · her biri en çok $((BEKLE + 4)) sn"
echo "Telefonunuz her numara için kısa süre çalacak; AÇMAYIN."
echo
SONUC=()
for N in "${NUMARALAR[@]}"; do
  AD=$(ad_bul "$N"); ETIKET=$(printf '0%s %-22s' "$N" "${AD:0:22}")
  if [ -n "$(kanal "$N")" ]; then
    echo "  $ETIKET ⏭  şu an görüşmede, atlandı"; SONUC+=("$ETIKET|ATLANDI|görüşmede"); continue
  fi
  ONCE=$(wc -l < "$GUNLUK")
  asterisk -rx "channel originate Local/${N}*${HEDEF}@trunk-dene extension test@gelen" >/dev/null 2>&1
  RED=""
  for _ in $(seq 1 "$BEKLE"); do
    sleep 1
    RED=$(tail -n +$((ONCE + 1)) "$GUNLUK" | grep -F "|$N|ACILMADI|" | tail -1 || true)
    [ -n "$RED" ] && break
  done
  for k in $(kanal "$N"); do asterisk -rx "channel request hangup $k" >/dev/null 2>&1; done   # yalnızca bu denemenin kanalı
  if [ -n "$RED" ]; then
    NEDEN=$(echo "$RED" | cut -d'|' -f5-6 | tr '|' ' ')
    echo "  $ETIKET ✗  ÇIKMIYOR ($NEDEN)"; SONUC+=("$ETIKET|HATA|$NEDEN")
  else
    echo "  $ETIKET ✓  arama çıktı (telefonunuz 0$N'den çalmış olmalı)"; SONUC+=("$ETIKET|TAMAM|")
  fi
  sleep 4                                   # telefonun bir sonraki aramadan önce boşa çıkması için
done
echo
TAMAM=$(printf '%s\n' "${SONUC[@]}" | grep -c '|TAMAM|' || true); HATA=$(printf '%s\n' "${SONUC[@]}" | grep -c '|HATA|' || true)
echo "Özet: $TAMAM numara çalışıyor, $HATA numara çıkış yapamıyor."
if [ "$HATA" -gt 0 ]; then
  echo "Çıkış yapamayanlar (NetGSM'e bunları bildirin):"
  printf '%s\n' "${SONUC[@]}" | grep '|HATA|' | awk -F'|' '{printf "  %s → %s\n", $1, $3}'
  echo "  'neden=34 / SIP 503' = NetGSM aramayı kendi hattından çıkaramıyor. '401/403' = şifre ya da numara kabul edilmedi."
fi
echo "Not: '✓' NetGSM'in aramayı kabul ettiğini gösterir. Telefonunuzda görünen numaraların doğru olduğunu siz doğrulayın."
