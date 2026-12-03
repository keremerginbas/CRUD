#!/usr/bin/env bash
# Pazar verisi aktarım anahtarını üretir ve sunucunun .env dosyasına yazar (İlan5 eklentisi bu anahtarla veri gönderir).
# Proxmox'ta:  pct exec 140 -- /opt/santral/server/deploy/ingest-setup.sh
# Anahtar yalnızca bu ekranda bir kez gösterilir; eklentiye yapıştırın, başka yere yazmayın.
set -euo pipefail
ENV=/opt/santral/server/.env
TOKEN="$(openssl rand -hex 24)"
touch "$ENV"; chmod 600 "$ENV"
if grep -q '^INGEST_TOKEN=' "$ENV"; then sed -i "s#^INGEST_TOKEN=.*#INGEST_TOKEN=$TOKEN#" "$ENV"; else echo "INGEST_TOKEN=$TOKEN" >> "$ENV"; fi
systemctl restart santral
sleep 2
CODE="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TOKEN" http://127.0.0.1:3000/api/ingest/ping || true)"
[[ "$CODE" == "200" ]] && echo "== Aktarım açıldı." || echo "== UYARI: sunucu $CODE döndürdü (journalctl -u santral ile bakın)."
cat <<MSG
== İlan5 eklentisinde (3.2.2 ve üstü): paneli açın → Klasik panel → XRE aktarımı
   XRE adresi      : https://santral.xresoftware.com.tr
   Aktarım anahtarı: $TOKEN
   (Bu komutu tekrar çalıştırırsanız anahtar değişir; eklentiye yenisini girmeniz gerekir.)
MSG
