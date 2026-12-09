#!/usr/bin/env bash
# Kendi ses sunucumuza yeni bir örnek ses ekler: verilen WAV kaydı "<ad>-sabit" ve "<ad>-sabit-hizli" adlarıyla seçilebilir olur.
#   sudo bash /opt/xre-ai/ses_ornek_ekle.sh /yol/kerem.wav        (ses adı dosya adından alınır: kerem)
# Kayıt: 8-15 saniye, tek kişi, temiz; WAV, tek kanal. Ses sunucusu yeniden başlatılır (birkaç dakika); bu sırada
# asistanlar yedek sesle konuşur, aramalar kesilmez.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root olarak çalıştırın (sudo)."; exit 1; }
HEDEF=${XRE_AI_KLASORU:-/opt/xre-ai}
ADRES=${SES_ADRES:-http://127.0.0.1:8090}
DOSYA=${1:-}
[ -f "$DOSYA" ] || { echo "Kullanım: sudo bash $0 /yol/ad.wav"; exit 1; }
AD=$(basename "$DOSYA" .wav)
[[ "$AD" =~ ^[a-z0-9-]{2,30}$ ]] || { echo "Dosya adı küçük harf, rakam ve tireden oluşmalı (örnek: kerem.wav): $AD"; exit 1; }
[ "$(head -c 4 "$DOSYA" | tr -d '\0')" = "RIFF" ] && [ "$(tail -c +9 "$DOSYA" | head -c 4 | tr -d '\0')" = "WAVE" ] || { echo "✗ Bu dosya WAV değil: $DOSYA"; exit 1; }
BOY=$(stat -c %s "$DOSYA")
[ "$BOY" -ge 100000 ] && [ "$BOY" -le 3000000 ] || { echo "✗ Dosya boyu beklenenin dışında ($BOY bayt); 8-15 saniyelik tek kanal WAV olmalı."; exit 1; }
cd "$HEDEF"

# Ses sunucusunu çalıştırır / yeniden başlatır. Ekran kartı sürücüsü kendiliğinden güncellenmişse kapsayıcı
# "driver/library version mismatch" hatasıyla açılmaz; o durumda çekirdek modülü yenilenir (sunucu yeniden başlatılmaz).
ses_calistir() {
  local cikti
  if cikti=$(docker compose --profile ses "$@" 2>&1); then return 0; fi
  if echo "$cikti" | grep -qi "version mismatch"; then
    echo "Ekran kartı sürücüsü güncellenmiş; sürücü yenileniyor…"
    docker compose --profile ses stop ses >/dev/null 2>&1 || true
    rmmod nvidia_uvm nvidia_drm nvidia_modeset nvidia 2>/dev/null || true
    if nvidia-smi >/dev/null 2>&1 && docker compose --profile ses up -d ses >/dev/null 2>&1; then return 0; fi
    echo "✗ Sürücü yenilenemedi. Şu komutun çıktısını gönderin: nvidia-smi"
    return 1
  fi
  echo "$cikti" | tail -5
  return 1
}

[ -n "$(docker compose --profile ses ps -a -q ses | head -1)" ] || { echo "✗ Ses sunucusu kurulu değil (önce ses_kur.sh)."; exit 1; }
if [ -z "$(docker compose --profile ses ps -q ses | head -1)" ]; then
  echo "Ses sunucusu durmuş, başlatılıyor…"
  ses_calistir up -d ses || { echo "✗ Ses sunucusu başlatılamadı."; exit 1; }
fi
KAP=$(docker compose --profile ses ps -q ses | head -1)
[ -n "$KAP" ] || { echo "✗ Ses sunucusu çalışmıyor: docker compose --profile ses logs --tail 50 ses"; exit 1; }
docker exec "$KAP" mkdir -p /veri/sesler
docker cp "$DOSYA" "$KAP:/veri/sesler/$AD.wav"
echo "Kayıt kopyalandı, ses sunucusu yeniden başlatılıyor (birkaç dakika sürebilir)…"
ses_calistir restart ses || { echo "✗ Ses sunucusu yeniden başlatılamadı; asistanlar şimdilik yedek sesle konuşur."; exit 1; }
# Aynı adla yeni kayıt yüklendiyse önceden üretilip saklanmış cümleler eski sesle kalır; saklı sesler silinir (yeniden üretilir).
docker compose exec -T redis sh -c 'redis-cli --scan --pattern "ses-onbellek:kendi-*" | xargs -r redis-cli del; redis-cli --scan --pattern "ses-cumle:*" | xargs -r redis-cli del' >/dev/null 2>&1 || echo "Uyarı: saklı sesler silinemedi; eski ses bir süre daha duyulabilir."
for i in $(seq 1 120); do
  S=$(curl -s -m 5 "$ADRES/saglik" || true)
  case "$S" in *'"hazir": true'*|*'"hazir":true'*)
    if echo "$S" | grep -q "\"$AD-sabit\""; then
      echo "✓ Ses eklendi. Panelde seçilecek adlar: $AD-sabit-hizli (aramalar için önerilen) ve $AD-sabit"
      exit 0
    fi ;;
  esac
  sleep 5
done
echo "✗ Ses sunucusu 10 dakikada hazır olmadı: docker compose --profile ses logs --tail 50 ses"
exit 1
