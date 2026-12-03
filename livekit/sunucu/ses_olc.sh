#!/usr/bin/env bash
# Kendi ses sunucumuzun hızını farklı ayarlarla ölçer. Canlı aramaları etkilemez.
#   sudo bash /opt/xre-ai/ses_olc.sh [ses-adı]      (varsayılan ses: sicak-hizli)
# "hız" 1'den küçükse ses konuşmaya yetişir; küçüldükçe daha rahat yetişir.
set -uo pipefail
ADRES=${SES_ADRES:-http://127.0.0.1:8090}
SES=${1:-sicak-hizli}
METIN="Çanakkale Biga projemizde sekiz yüz kırk dokuz bin liraya arsa alıp daire sahibi olabiliyorsunuz. Yarın saat on beş sizin için uygun mu?"
CIKTI=${SES_OLCUM_KLASORU:-/opt/xre-ai/ses-deneme}; mkdir -p "$CIKTI"
olc() {  # $1 adım, $2 cfg
  local d="$CIKTI/adim$1-cfg$2.wav"
  local g; g=$(printf '{"metin":"%s","ses":"%s","adim":%s,"cfg":%s}' "$METIN" "$SES" "$1" "$2")
  curl -s -m 120 -o "$d" -w "%{http_code} %{time_starttransfer} %{time_total} %{size_download}\n" -H 'Content-Type: application/json' -d "$g" "$ADRES/ses" |
    awk -v a="$1" -v c="$2" '{ if ($1 != 200) { printf "adım %-2s cfg %-3s → hata (%s)\n", a, c, $1; next }
      s = ($4 - 44) / 48000; printf "adım %-2s cfg %-3s → ilk ses %.2f sn, üretim %5.1f sn, ses %4.1f sn, hız %.2f %s\n", a, c, $2, $3, s, $3 / s, ($3 / s < 0.9 ? "✓ yetişir" : ($3 / s < 1 ? "~ sınırda" : "✗ yetişmez")) }'
}
if [ "${1:-}" = "sabitle" ]; then   # panelde son üretilen sesi kalıcı ses yapar (sudo bash ses_olc.sh sabitle [ad])
  # "sicak-hizli" satırının SON üretimi alınır (başka satırlar sonradan üretilmiş olsa da)
  curl -s -m 20 -H 'Content-Type: application/json' -d "{\"ad\":\"${2:-sicak}\",\"kaynak\":\"${3:-sicak-hizli}\"}" "$ADRES/sabitle"; echo
  # Ses değişti: eski sesle saklanmış hazır cümleler (açılış vb.) silinir, yeni sesle yeniden üretilir
  cd /opt/xre-ai 2>/dev/null && for d in 'ses-cumle:*' 'ses-cumle-sayac:*' 'ses-onbellek:kendi-*'; do
    docker compose exec -T redis redis-cli --scan --pattern "$d" | xargs -r -n 200 docker compose exec -T redis redis-cli del >/dev/null
  done
  exit 0
fi
if [ "${1:-}" = "parca" ]; then   # yavaşlık modelin hangi parçasında? (sudo bash ses_olc.sh parca)
  SES=${2:-sicak-hizli}
  g=$(printf '{"metin":"%s","ses":"%s","profil":true}' "$METIN" "$SES")
  curl -s -m 120 -o /dev/null -H 'Content-Type: application/json' -d "$g" "$ADRES/ses"   # ısınma
  curl -s -m 120 -o /dev/null -H 'Content-Type: application/json' -d "$g" "$ADRES/ses"
  sleep 1; curl -s "$ADRES/son" | python3 -c '
import sys, json
d = json.load(sys.stdin)
print("ses %.1f sn, üretim %.1f sn, hız %s" % (d.get("ses_suresi_sn") or 0, (d.get("toplam_ms") or 0) / 1000, d.get("rtf")))
for ad, v in (d.get("olcum") or {}).items():
    print("  %-18s %6.2f sn  %s" % (ad, v["sn"], ("%d çağrı, çağrı başına %s ms" % (v["cagri"], v["ms_cagri"])) if v.get("cagri") else ""))
if not d.get("olcum"): print("  ölçüm gelmedi:", d)'
  exit 0
fi
echo "Ses: $SES   (kayıtlar: $CIKTI)"
olc 6 2.0 >/dev/null    # ısınma: ilk üretim her zaman yavaştır, sayılmaz
for a in 6 4 3 2; do olc "$a" 2.0; done
for a in 4 3; do olc "$a" 1.0; done
