#!/usr/bin/env bash
# SOA CRM taşıma, YENİ sunucu tarafı (Ubuntu 24.04, root).
#   yeni.sh hazirla <WA_PORT> "<taşıma anahtarı>" "<tünel anahtarı>" [eski sunucunun IP'si]   sunucuyu kurar (Node, Caddy, servis, kullanıcılar)
#   yeni.sh basla dene|canli [adres]                                    veriler geldikten sonra eski sunucu tarafından çağrılır
#   yeni.sh bitir                                                       taşıma anahtarını siler (eski sunucunun root erişimi kapanır)
set -euo pipefail
KOK="${KOK:-/opt/anahtar-crm}"; SERVIS=anahtar-crm-v2; PORT=4181
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6}"
hata() { echo "HATA: $*"; exit 1; }
[ "$(id -u)" = 0 ] || hata "root olarak çalıştırın."
ip4() { curl -4fsS -m 10 https://api.ipify.org || hostname -I | awk '{print $1}'; }

hazirla() {
  local wp="${1:-}" tasi="${2:-}" tunel="${3:-}" eski="${4:-}" nerden=""
  [[ "$wp" =~ ^[0-9]{2,5}$ && "$tasi" == ssh-ed25519\ * && "$tunel" == ssh-ed25519\ * ]] || hata "komut eksik kopyalanmış. Eski sunucunun yazdığı komutun tamamını yapıştırın."
  . /etc/os-release; [ "$ID" = ubuntu ] || hata "bu sunucuda Ubuntu yok ($PRETTY_NAME). Hostinger panelinden Ubuntu 24.04 kurun."
  [ -e "$KOK/.canli" ] && hata "bu sunucuda CRM zaten canlı çalışıyor. Hiçbir şey değiştirilmedi."
  local dolu; dolu=$(ss -ltnpH '( sport = :80 or sport = :443 )' | grep -v caddy || true); [ -z "$dolu" ] || hata "80 ya da 443 numaralı kapıyı başka bir program kullanıyor. Şunu bana gönderin: $dolu"
  [[ "$eski" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] && nerden="from=\"$eski\" " # anahtarlar yalnız eski sunucudan kullanılabilir
  echo "1/4 Programlar kuruluyor (birkaç dakika sürebilir)..."
  export DEBIAN_FRONTEND=noninteractive; apt-get update -qq; apt-get install -y -qq curl rsync ca-certificates caddy >/dev/null
  if ! node -e 'process.exit(+process.versions.node.split(".")[0]>=22?0:1)' 2>/dev/null; then curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null; apt-get install -y -qq nodejs >/dev/null; fi
  node -e 'require("node:sqlite")' 2>/dev/null || hata "Node.js 22 kurulamadı (sürüm: $(node -v 2>/dev/null || echo yok))."
  echo "2/4 Kullanıcılar ve anahtarlar..."
  id anahtar >/dev/null 2>&1 || useradd --system --home "$KOK" --shell /usr/sbin/nologin anahtar
  id soatunel >/dev/null 2>&1 || useradd --create-home --shell /usr/sbin/nologin soatunel
  mkdir -p "$KOK/data"; install -d -m 700 /root/.ssh; touch /root/.ssh/authorized_keys; chmod 600 /root/.ssh/authorized_keys
  sed -i '/ soa-tasima$/d' /root/.ssh/authorized_keys; echo "$nerden$tasi" >> /root/.ssh/authorized_keys
  install -d -m 700 -o soatunel -g soatunel /home/soatunel/.ssh
  # Tünel anahtarı komut çalıştıramaz; yalnız WhatsApp için gereken iki kapıyı aktarabilir
  echo "${nerden:+${nerden% },}restrict,port-forwarding,permitlisten=\"127.0.0.1:$wp\",permitopen=\"127.0.0.1:4192\" $tunel" > /home/soatunel/.ssh/authorized_keys
  chown soatunel:soatunel /home/soatunel/.ssh/authorized_keys; chmod 600 /home/soatunel/.ssh/authorized_keys
  echo "3/4 Servis..."
  cat > /etc/systemd/system/$SERVIS.service <<S
[Unit]
Description=SOA CRM v2
After=network.target
[Service]
Type=simple
User=anahtar
Group=anahtar
WorkingDirectory=$KOK/v2
Environment=PRODUCTION=1
Environment=BASE_PATH=/soa
Environment=HOST=127.0.0.1
Environment=PORT=$PORT
Environment=SOA_DB=$KOK/data/soa.db
ExecStart=$(command -v node) --no-warnings server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$KOK/data
UMask=0077
[Install]
WantedBy=multi-user.target
S
  systemctl daemon-reload
  echo "4/4 Güvenlik duvarı..."
  if command -v ufw >/dev/null && ufw status | grep -q '^Status: active'; then ufw allow 22/tcp >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi
  # SSH ayarı taşımaya engel mi
  mkdir -p /run/sshd; local ss; ss=$(sshd -T 2>/dev/null || true)
  if grep -qx 'permitrootlogin no' <<<"$ss"; then echo "UYARI: bu sunucuda root ile SSH kapalı. Taşıma için geçici olarak açın: echo 'PermitRootLogin prohibit-password' > /etc/ssh/sshd_config.d/00-soa.conf && systemctl reload ssh"; fi
  if grep -qE '^(allowusers|allowgroups) ' <<<"$ss"; then echo "UYARI: SSH yalnız belirli kullanıcılara açık ($(grep -E '^allow(users|groups) ' <<<"$ss" | tr '\n' ' ')). root ve soatunel eklenmeli."; fi
  local kapi; kapi=$(sed -n 's/^port //p' <<<"$ss" | head -1); [ -z "$kapi" ] || [ "$kapi" = 22 ] || echo "UYARI: SSH kapısı 22 değil: $kapi"
  echo "TAMAM: yeni sunucu hazır. IP adresi: $(ip4)"
  echo "Şimdi ESKİ sunucuya dönüp deneme adımını çalıştırın."
}

basla() {
  local mod="${1:-}" adres="${2:-}" ek=/etc/systemd/system/$SERVIS.service.d/deneme.conf
  [[ "$mod" = dene || "$mod" = canli ]] || hata "mod dene ya da canli olmalı."
  [ -f "$KOK/v2/server.js" ] && [ -f "$KOK/data/soa.db" ] || hata "CRM dosyaları gelmemiş."
  if [ -z "$adres" ]; then [ "$mod" = dene ] || hata "canlı geçiş için adres gerekli."; adres="crm-$(ip4 | tr . -).sslip.io"; fi
  [[ "$adres" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || hata "adres geçersiz: $adres"
  systemctl stop $SERVIS 2>/dev/null || true
  # WhatsApp motoru eski sunucuda kalır; CRM ona tünelin bu uçtaki kapısından ulaşır
  if [ -f "$KOK/data/whatsapp.json" ]; then
    curl -fsSL --retry 3 "$KAYNAK/soa-whatsapp/api/60-whatsapp.js" -o /tmp/60-wa.js && node --check /tmp/60-wa.js && install -m 644 /tmp/60-wa.js "$KOK/v2/api/60-whatsapp.js"
    node -e 'const fs=require("fs"),f=process.argv[1],a=JSON.parse(fs.readFileSync(f));a.dinle="127.0.0.1";fs.writeFileSync(f,JSON.stringify(a))' "$KOK/data/whatsapp.json"
  fi
  mkdir -p "$(dirname $ek)"
  if [ "$mod" = dene ]; then
    # Denemede CRM dışarı çıkamaz: gerçek müşterilere ikinci kez SMS, WhatsApp ya da e-posta gitmez
    printf '[Service]\nIPAddressDeny=any\nIPAddressAllow=localhost\n' > $ek
  else
    rm -f $ek; touch "$KOK/.canli"
    # Paylaşılan sunum bağlantıları yeni adresle gönderilir
    node -e 'const fs=require("fs"),f=process.argv[1];try{const a=JSON.parse(fs.readFileSync(f));if(a.adres){a.adres="https://"+process.argv[2]+"/soa";fs.writeFileSync(f,JSON.stringify(a))}}catch{}' "$KOK/data/satis-dosya/sms.json" "$adres"
    node -e 'const fs=require("fs"),f=process.argv[1];try{const a=JSON.parse(fs.readFileSync(f));if(a.adres){a.adres="https://"+process.argv[2]+"/soa";fs.writeFileSync(f,JSON.stringify(a))}}catch{}' "$KOK/data/sms.json" "$adres"
    printf 'SHELL=/bin/bash\nPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\n30 0 * * * root SOA_DB=%s/data/soa.db node --no-warnings %s/v2/araclar/soa-yedek.js >> /var/log/soa-yedek.log 2>&1\n' "$KOK" "$KOK" > /etc/cron.d/soa-yedek; chmod 644 /etc/cron.d/soa-yedek
  fi
  chown -R anahtar:anahtar "$KOK/data" "$KOK/v2"; chmod 700 "$KOK/data"
  printf '%s {\n\tredir / /soa/ 302\n\treverse_proxy 127.0.0.1:%s\n}\n' "$adres" "$PORT" > /etc/caddy/Caddyfile
  systemctl daemon-reload; systemctl enable -q $SERVIS caddy; systemctl restart $SERVIS; systemctl restart caddy
  for _ in $(seq 1 30); do curl -fsS -m 5 "http://127.0.0.1:$PORT/soa/" >/dev/null 2>&1 && { echo "ADRES=$adres"; return 0; }; sleep 1; done
  journalctl -u $SERVIS -n 15 --no-pager; hata "CRM yeni sunucuda açılmadı."
}

case "${1:-}" in
  hazirla) shift; hazirla "$@";;
  basla) shift; basla "$@";;
  bitir) sed -i '/ soa-tasima$/d' /root/.ssh/authorized_keys; echo "TAMAM: eski sunucunun bu sunucudaki root erişimi kapatıldı. WhatsApp tüneli çalışmaya devam eder.";;
  *) hata "kullanım: hazirla | basla | bitir";;
esac
