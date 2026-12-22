#!/usr/bin/env bash
# NetGSM deneme araması sırasında SES paketlerinin (RTP) hangi yönde aktığını sayar.
# Amaç: "telefon çalıyor, anons duyuluyor ama benim sesim sisteme ulaşmıyor" gibi tek yönlü ses sorununu bulmak.
#   sudo bash rtp_dene.sh <görünecek-numara> <aranacak-numara>
#   örnek: sudo bash rtp_dene.sh 5337436803 05061288930
set -uo pipefail
[ "$(id -u)" = 0 ] || { echo "sudo ile çalıştırın."; exit 1; }
ARAYAN=${1:?Kullanım: rtp_dene.sh <görünecek-numara> <aranacak-numara>}
HEDEF=${2:?Kullanım: rtp_dene.sh <görünecek-numara> <aranacak-numara>}
IP=$(dig +short A sip8.netsantral.com | grep -E '^[0-9.]+$' | head -1)
[ -n "$IP" ] || { echo "sip8.netsantral.com adresi çözülemedi (DNS)."; exit 1; }
IZ=$(mktemp); trap 'rm -f "$IZ"' EXIT
( timeout 50 tcpdump -ni any -nn -l udp and host "$IP" and not port 5060 > "$IZ" 2>/dev/null || true ) &
sleep 1
echo "Arama başlıyor. Telefon çalınca AÇIN, anonsu dinleyin, sonra 10 saniye boyunca KONUŞUN (yankı bekleyin)..."
bash "$(dirname "$0")/trunk_dene.sh" "$ARAYAN" "$HEDEF" >/dev/null 2>&1 || bash /opt/xre-ai/trunk_dene.sh "$ARAYAN" "$HEDEF" >/dev/null 2>&1
wait
GELEN=$(grep -c " IP $IP\." "$IZ" || true)
GIDEN=$(grep -c " > $IP\." "$IZ" || true)
echo
echo "SES PAKETLERİ (NetGSM $IP ile):"
echo "  NetGSM → bize (sizin sesiniz): $GELEN"
echo "  bizden → NetGSM (anons/yapay zekâ): $GIDEN"
echo "Asterisk RTP port aralığı: $(grep -E '^(rtpstart|rtpend)' /etc/asterisk/rtp.conf 2>/dev/null | tr '\n' ' ')"
echo
if [ "${GIDEN:-0}" -gt 0 ] && [ "${GELEN:-0}" -lt 20 ]; then
  echo "SONUÇ: Biz ses gönderiyoruz ama NetGSM'den ses GELMİYOR. Güvenlik duvarı/router UDP ses portlarını"
  echo "       (yukarıdaki aralık) içeri almıyor ya da NAT ayarı bozulmuş. Router/güvenlik duvarı kontrol edilmeli."
elif [ "${GIDEN:-0}" -lt 20 ]; then
  echo "SONUÇ: Neredeyse hiç ses paketi yok. Arama açılmamış ya da çok erken kapanmış olabilir; tekrar deneyin."
else
  echo "SONUÇ: Ses iki yönde de akıyor. Sorun ses yönünde değil."
fi
