#!/usr/bin/env bash
# Paneldeki destek taleplerinin Telegram grubuna haber vermesini açar.
# Telegram botunun anahtarını ve grubun numarasını sorar, deneme mesajı gönderir, sonra kaydeder.
#   sudo bash /opt/xre-ai/destek_kur.sh           (aç ya da değiştir)
#   sudo bash /opt/xre-ai/destek_kur.sh kapat     (bildirimi kapatır; talepler panelde çalışmaya devam eder)
# Anahtar: Telegram'da @BotFather → /mybots → botunuz → API Token. Bot, bildirim gidecek gruba eklenmiş olmalı.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root olarak çalıştırın (sudo)."; exit 1; }
cd /opt/xre-ai
[ -f .env ] || { echo "Önce kurulum (kur_ai.sh) yapılmalı."; exit 1; }

if [ "${1:-}" = "kapat" ]; then
  sed -i '/^TELEGRAM_BOT_TOKEN=/d;/^DESTEK_TELEGRAM_GRUBU=/d' .env
  docker compose up -d api 2>&1 | tail -1
  echo "Telegram bildirimi kapatıldı."; exit 0
fi

read -r -s -p "Telegram bot anahtarı (yazarken görünmez): " ANAHTAR; echo
ANAHTAR=$(printf '%s' "$ANAHTAR" | tr -d '[:space:]')
[[ "$ANAHTAR" =~ ^[0-9]{6,12}:[A-Za-z0-9_-]{30,60}$ ]] || { echo "✗ Anahtar biçimi tanınmadı. BotFather'ın verdiği satırın tamamını yapıştırın (123456:ABC… biçiminde)."; exit 1; }
read -r -p "Telegram grup numarası (örn. -1001234567890): " GRUP
GRUP=$(printf '%s' "$GRUP" | tr -d '[:space:]')
[[ "$GRUP" =~ ^-?[0-9]{5,20}$ ]] || { echo "✗ Grup numarası yalnızca rakamlardan (başında eksi olabilir) oluşmalı."; exit 1; }

# Anahtar adresin içinde: komut satırında görünmesin diye curl'e adres standart girdiden verilir
tg() { printf 'url = "https://api.telegram.org/bot%s/%s"\n' "$ANAHTAR" "$1" | curl -s -m 20 -K - "${@:2}" || true; }

BOT=$(tg getMe)
case "$BOT" in *'"ok":true'*) ;; *) echo "✗ Telegram bu anahtarı kabul etmedi. Anahtarı BotFather'dan yeniden kopyalayın."; exit 1 ;; esac
AD=$(printf '%s' "$BOT" | sed -n 's/.*"username":"\([^"]*\)".*/\1/p')
echo "Bot bulundu: @${AD:-?}"

CEVAP=$(tg sendMessage --data-urlencode "chat_id=$GRUP" --data-urlencode "text=✅ XRE Arama paneli: destek bildirimleri bu gruba gelecek. (Deneme mesajı)")
case "$CEVAP" in
  *'"ok":true'*) echo "✓ Deneme mesajı gruba gönderildi." ;;
  *) echo "✗ Mesaj gruba gönderilemedi. Botun (@${AD:-?}) o gruba eklendiğini ve grup numarasının doğru olduğunu kontrol edin."
     echo "  Telegram'ın cevabı: $(printf '%s' "$CEVAP" | sed -n 's/.*"description":"\([^"]*\)".*/\1/p')"
     exit 1 ;;
esac

sed -i '/^TELEGRAM_BOT_TOKEN=/d;/^DESTEK_TELEGRAM_GRUBU=/d' .env
printf 'TELEGRAM_BOT_TOKEN=%s\nDESTEK_TELEGRAM_GRUBU=%s\n' "$ANAHTAR" "$GRUP" >> .env
chmod 600 .env
docker compose up -d api 2>&1 | tail -1
echo "Kaydedildi. Bundan sonra her yeni talep ve yanıt bu gruba bildirilecek."
