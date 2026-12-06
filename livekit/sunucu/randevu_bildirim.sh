#!/usr/bin/env bash
# Yapay zekâ bir randevu oluşturduğunda haber verilecek adresi (n8n akışının webhook adresi) sunucuya tanıtır.
# O akış Bitrix'ten sorumlu kişiyi bulur ve Telegram grubuna yazar. Hangi asistan olursa olsun her randevu bildirilir.
#   sudo bash /opt/xre-ai/randevu_bildirim.sh https://ornek.alanadi/webhook/ai-randevu-bildirim
#   sudo bash /opt/xre-ai/randevu_bildirim.sh kapat        (bildirimi kapatır)
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root olarak çalıştırın (sudo)."; exit 1; }
cd /opt/xre-ai
URL="${1:-}"
[ -n "$URL" ] || { echo "Kullanım: sudo bash /opt/xre-ai/randevu_bildirim.sh <n8n webhook adresi>"; exit 1; }
sed -i '/^RANDEVU_BILDIRIM_URL=/d' .env
if [ "$URL" = "kapat" ]; then
  docker compose up -d ajan >/dev/null 2>&1; echo "Randevu bildirimi kapatıldı."; exit 0
fi
case "$URL" in https://*) ;; *) echo "Adres https:// ile başlamalı."; exit 1 ;; esac
echo "RANDEVU_BILDIRIM_URL=$URL" >> .env
echo "== Deneme bildirimi gönderiliyor =="
KOD=$(curl -s -o /dev/null -w '%{http_code}' -m 20 -X POST -H 'Content-Type: application/json' -d '{"tip":"deneme"}' "$URL" || true)
if [ "$KOD" = "200" ]; then
  echo "✓ n8n akışı cevap verdi. Bir dakika içinde Telegram grubuna deneme mesajı düşmeli."
else
  echo "✗ n8n akışı cevap vermedi (kod: ${KOD:-yok}). Akışın yüklenip Publish edildiğini ve adresin doğru olduğunu kontrol edin."
  echo "  Adres yine de kaydedildi; akış yayınlanınca bildirimler gitmeye başlar."
fi
docker compose up -d ajan 2>&1 | tail -1
echo "Kaydedildi. Bundan sonra her randevuda bu adrese bildirim gönderilecek."
