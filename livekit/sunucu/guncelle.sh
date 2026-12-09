#!/usr/bin/env bash
# Yapay zekâ sunucusunu en son sürüme günceller. Anahtarlara, numaralara ve kendi asistanlarınıza dokunmaz.
#   sudo bash /opt/xre-ai/guncelle.sh
set -euo pipefail
# Betik çalışırken kendi dosyasını da yeniler. Bash dosyayı parça parça okuduğu için gövde tek blok içinde:
# böylece tamamı baştan okunur, dosya değişse de yarıda bozulmaz.
{
[ "$(id -u)" -eq 0 ] || { echo "root olarak çalıştırın (sudo)."; exit 1; }
HEDEF=/opt/xre-ai
[ -f "$HEDEF/.env" ] || { echo "Önce kurulum (kur_ai.sh) yapılmalı."; exit 1; }
GECICI=$(mktemp -d); trap 'rm -rf "$GECICI"' EXIT
echo "== Son sürüm indiriliyor =="
# Depo gizliyse GitHub erişim anahtarı gerekir (github_anahtar.sh ile bir kez girilir); anahtar yoksa açık adres denenir.
DAL=claude/tender-cori-xgh6nr
if [ -s "$HEDEF/.github_anahtar" ]; then
  BASLIK=$(mktemp); trap 'rm -rf "$GECICI" "$BASLIK"' EXIT
  printf 'Authorization: Bearer %s\n' "$(tr -d '[:space:]' < "$HEDEF/.github_anahtar")" > "$BASLIK"
  KOD=$(curl -sL -m 300 -o "$GECICI/kaynak.tgz" -w '%{http_code}' -H @"$BASLIK" -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/keremerginbas/CRUD/tarball/$DAL" || true)
  rm -f "$BASLIK"
  if [ "$KOD" != "200" ]; then
    echo "İndirme başarısız (GitHub cevabı: ${KOD:-yok}). Erişim anahtarının süresi dolmuş ya da yetkisi eksik olabilir."
    echo "Yeni anahtar girmek için: sudo bash $HEDEF/github_anahtar.sh"; exit 1
  fi
  tar xzf "$GECICI/kaynak.tgz" --strip-components=1 -C "$GECICI" && rm -f "$GECICI/kaynak.tgz"
else
  curl -sL "https://github.com/keremerginbas/CRUD/archive/refs/heads/$DAL.tar.gz" | tar xz --strip-components=1 -C "$GECICI" || true
fi
K="$GECICI/livekit/sunucu"
[ -f "$K/agent/agent.py" ] || { echo "İndirme başarısız. Depo gizliyse önce erişim anahtarı girilmeli: sudo bash $HEDEF/github_anahtar.sh"; exit 1; }
rm -rf "$HEDEF/agent" "$HEDEF/asterisk" "$HEDEF/ses" && cp -r "$K/agent" "$K/asterisk" "$K/ses" "$K/ses_kur.sh" "$K/ses_olc.sh" "$K/docker-compose.yml" "$K/ai_ara.sh" "$K/ses_analiz.sh" "$K/guncelle.sh" "$K/panel_sifre.sh" "$K/disaridan_erisim.sh" "$K/trunk_ekle.sh" "$K/trunk_dene.sh" "$K/trunk_bicim_dene.sh" "$K/dahili.sh" "$K/gelen_esle.sh" "$K/vapi_trunk_al.sh" "$K/vapi_asistan_al.sh" "$K/vapi_asistan_cevir.py" "$K/asistan_kontrol.sh" "$K/asistan_kontrol.py" "$K/n8n_baglan.sh" "$K/n8n_anahtar_ekle.sh" "$K/randevu_bildirim.sh" "$K/ses_anahtar.sh" "$K/ses_kendi_yap.sh" "$K/ses_ornek_ekle.sh" "$K/destek_kur.sh" "$K/github_anahtar.sh" "$K/numaralari_dene.sh" "$K/numaralari_yukle.sh" "$K/numaralar_xre.yaml" "$HEDEF/"
cp "$K/asistanlar/test.yaml" "$HEDEF/asistanlar/test.yaml"   # yalnızca deneme asistanı yenilenir
# Asterisk arama planını son sürümle değiştir (NetGSM kaydına dokunmaz)
GELEN_NUMARA=$(awk -F'"' '/numara:/{print $2; exit}' "$HEDEF/numaralar.yaml")
[ -n "$GELEN_NUMARA" ] || GELEN_NUMARA=$(awk '/numara:/{print $2; exit}' "$HEDEF/numaralar.yaml" | tr -d "'\"")
sed "s|__GELEN_NUMARA__|$GELEN_NUMARA|" "$K/asterisk/extensions.conf" > /etc/asterisk/extensions.conf
asterisk -rx "dialplan reload" >/dev/null && echo "Asterisk arama planı güncellendi."
# Trunk'larda ek arayan kimliği başlığı (P-Asserted-Identity) gönderilmez: NetGSM kimliği From başlığından alıyor
if grep -qE '^(send_pai|trust_id_outbound)=' /etc/asterisk/pjsip.conf && grep -q '^; ---- TRUNK ' /etc/asterisk/pjsip.conf; then
  sed -i '/^; ---- TRUNK [0-9]* BASLANGIC ----$/,/^; ---- TRUNK [0-9]* BITIS ----$/{/^send_pai=/d;/^trust_id_outbound=/d}' /etc/asterisk/pjsip.conf
  asterisk -rx "module reload res_pjsip.so" >/dev/null && echo "Trunk ayarları güncellendi."
fi
# Panel için gizli anahtar ve veri klasörü
grep -q '^PANEL_GIZLI=' "$HEDEF/.env" || echo "PANEL_GIZLI=$(openssl rand -hex 32)" >> "$HEDEF/.env"
mkdir -p "$HEDEF/veri" && chmod 700 "$HEDEF/veri"
# Deepgram'ın Avrupa sunucusu bu anahtarla çalışıyorsa onu kullan (Türkiye'den daha yakın)
sed -i '/^DEEPGRAM_URL=/d' "$HEDEF/.env"
DG=$(grep -E '^DEEPGRAM_API_KEY=' "$HEDEF/.env" | cut -d= -f2-)
if [ "$(curl -s -o /dev/null -m 15 -w '%{http_code}' https://api.eu.deepgram.com/v1/projects -H "Authorization: Token $DG" || true)" = 200 ]; then
  echo "DEEPGRAM_URL=https://api.eu.deepgram.com/v1/listen" >> "$HEDEF/.env"; echo "Ses tanıma: Deepgram Avrupa sunucusu kullanılacak."
else
  echo "Ses tanıma: Deepgram varsayılan sunucusu kullanılacak (Avrupa sunucusu bu anahtarı kabul etmedi)."
fi
for h in api.deepgram.com api.eu.deepgram.com api.openai.com api.elevenlabs.io; do
  printf '  %-24s bağlantı süresi: %s sn\n' "$h" "$(curl -s -o /dev/null -m 10 -w '%{time_connect}' "https://$h" || echo '?')"
done
echo "== Yapay zekâ yeniden kuruluyor (1-2 dakika) =="
cd "$HEDEF"
docker compose up -d --build ajan api 2>&1 | tail -4
for i in $(seq 1 30); do docker compose logs --since 60s ajan 2>&1 | grep -q "registered worker" && break; sleep 2; done
docker compose ps --format 'table {{.Service}}\t{{.State}}\t{{.Status}}'
docker compose logs --since 90s ajan 2>&1 | grep -q "registered worker" && echo "✓ Güncellendi, yapay zekâ hazır." || echo "✗ Yapay zekâ bağlanmadı: docker compose logs ajan"
LAN_IP=$(ip -4 route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}')
echo
echo "Yönetim paneli: http://$LAN_IP:8080/panel"
ILK=$(docker compose logs api 2>&1 | grep -o "PANEL İLK GİRİŞ.*" | tail -1 || true)
[ -n "$ILK" ] && echo "$ILK" || echo "Şifrenizi unuttuysanız: sudo bash $HEDEF/panel_sifre.sh"
exit 0
}
