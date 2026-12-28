#!/usr/bin/env bash
# SOA CRM taşıma, ESKİ sunucu tarafı (root).
#   eski.sh anahtar              yeni sunucuya yapıştırılacak komutu yazar
#   eski.sh dene <IP>            canlı CRM'i durdurmadan kopyasını yeni sunucuda açar (dışarıya mesaj göndermez)
#   eski.sh gecis <IP> <adres>   canlıyı yeni sunucuya geçirir; WhatsApp motoru burada kalır ve tünelle bağlanır
#   eski.sh geri <IP>            geçişi geri alır, CRM yeniden bu sunucuda açılır
set -euo pipefail
KOK="${KOK:-/opt/anahtar-crm}"; SERVIS="${SERVIS:-anahtar-crm-v2}"; SSHP="${SSHP:-22}"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6}"
A=/root/.ssh/soa_tasima; T=/root/.ssh/soa_tunel; ARA="$KOK/.tasima"
# Tek bağlantı açık tutulup yeniden kullanılır: güvenlik duvarı ve fail2ban art arda bağlantıları engellemesin
TEK="-o ControlMaster=auto -o ControlPath=/root/.ssh/soa-%C -o ControlPersist=300 -o ServerAliveInterval=20"
hata() { echo "HATA: $*"; exit 1; }
[ "$(id -u)" = 0 ] || hata "root olarak çalıştırın."
[ -f "$KOK/v2/server.js" ] && [ -f "$KOK/data/soa.db" ] || hata "SOA CRM bu sunucuda bulunamadı. Bu komut ESKİ sunucuda çalıştırılır."
wa() { node -e 'const a=JSON.parse(require("fs").readFileSync(process.argv[1]));console.log(process.argv[2]==="kanca"?new URL(a.kanca).hostname:new URL(a.adres).port)' "$KOK/data/whatsapp.json" "$1"; }
uzak() { ssh -n $TEK -i $A -p "$SSHP" -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new "root@$IP" "$@"; }
rs() { rsync -a --info=stats1 -e "ssh $TEK -i $A -p $SSHP -o BatchMode=yes -o StrictHostKeyChecking=accept-new" "$@" | grep '^sent' || true; }
yeniSh() { uzak "curl -fsSL --retry 3 '$KAYNAK/soa-tasima/yeni.sh' -o /root/soa-yeni.sh && KAYNAK='$KAYNAK' bash /root/soa-yeni.sh $*"; }
say() { SOA_DB="$1" node --no-warnings -e 'const{DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.env.SOA_DB,{readOnly:true});console.log(["leads","sales","payments","users"].map(t=>t+"="+d.prepare("SELECT COUNT(*) n FROM "+t).get().n).join(" "))'; }
kontrol() {
  [[ "$IP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || hata "yeni sunucunun IP adresini yazın."
  command -v rsync >/dev/null || apt-get install -y -qq rsync >/dev/null
  local e; e=$(uzak true 2>&1) || hata "yeni sunucuya bağlanılamadı ($IP): $(tail -1 <<<"$e"). Önce 'anahtar' adımının yazdığı satır yeni sunucuda çalıştırılmış olmalı."
  uzak "test -f /etc/systemd/system/anahtar-crm-v2.service" || hata "yeni sunucu hazırlanmamış."
  ! uzak "test -e $KOK/.canli" || hata "yeni sunucuda CRM zaten canlı. Üzerine yazılmadı."
}
# Veritabanlarının tutarlı kopyası alınır; açık dosyalar doğrudan kopyalanmaz
aktar() {
  rm -rf "$ARA"; mkdir -m 700 "$ARA"
  local f; for f in "$KOK"/data/*.db; do KAY="$f" HED="$ARA/$(basename "$f")" node --no-warnings -e 'const{DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.env.KAY);d.exec("PRAGMA busy_timeout=20000");d.prepare("VACUUM INTO ?").run(process.env.HED);d.close();const k=new DatabaseSync(process.env.HED,{readOnly:true});if(k.prepare("PRAGMA integrity_check").get().integrity_check!=="ok")throw new Error("kopya bozuk")' || hata "veritabanı kopyalanamadı: $f"; done
  uzak "systemctl stop anahtar-crm-v2 2>/dev/null; mkdir -p $KOK/data $KOK/v2"
  echo "   uygulama:"; rs --delete "$KOK/v2/" "root@$IP:$KOK/v2/"
  echo "   dosyalar:"; rs --delete --exclude='/*.db' --exclude='/*.db-wal' --exclude='/*.db-shm' --exclude='/yedek' "$KOK/data/" "root@$IP:$KOK/data/"
  uzak "rm -f $KOK/data/*.db-wal $KOK/data/*.db-shm"
  echo "   veritabanı:"; rs "$ARA/" "root@$IP:$KOK/data/"
  SAYI=$(say "$ARA/soa.db"); rm -rf "$ARA"
}
bekle() { local _; for _ in $(seq 1 40); do curl -fsS -m 8 -o /dev/null "https://$1/soa/" 2>/dev/null && return 0; sleep 3; done; return 1; }

anahtar() {
  [ -f "$KOK/data/whatsapp.json" ] || hata "WhatsApp ayarı bulunamadı."
  install -d -m 700 /root/.ssh
  [ -f $A ] || ssh-keygen -q -t ed25519 -N '' -C soa-tasima -f $A; [ -f $T ] || ssh-keygen -q -t ed25519 -N '' -C soa-tunel -f $T
  echo; echo "Aşağıdaki satırın TAMAMINI kopyalayıp YENİ sunucunun terminaline yapıştırın:"; echo
  echo "curl -fsSL $KAYNAK/soa-tasima/yeni.sh -o /root/soa-yeni.sh && KAYNAK=$KAYNAK bash /root/soa-yeni.sh hazirla $(wa port) '$(cat $A.pub)' '$(cat $T.pub)' $(curl -4fsS -m 10 https://api.ipify.org || true)"; echo
}
dene() {
  kontrol; echo "1/2 Kopya gönderiliyor (veri 14 GB civarındaysa uzun sürebilir; canlı CRM çalışmaya devam eder)..."; aktar
  echo "2/2 Yeni sunucuda açılıyor..."; local c; c=$(yeniSh basla dene) || { echo "$c"; hata "yeni sunucuda açılamadı."; }
  local adr; adr=$(sed -n 's/^ADRES=//p' <<<"$c"); echo "   kayıtlar: $SAYI"
  bekle "$adr" || { echo "UYARI: CRM açıldı ama https://$adr/soa/ henüz yanıt vermiyor. Birkaç dakika sonra tarayıcıdan deneyin; açılmazsa bana yazın."; return; }
  echo "TAMAM: deneme kopyası hazır: https://$adr/soa/"
  echo "Bu bir KOPYADIR: buraya yazılanlar geçişte silinir. SMS, WhatsApp ve e-posta bilerek kapalıdır."
}
gecis() {
  kontrol; [[ "$ADR" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || hata "CRM'in yeni adresini yazın (ör. crm.firma.com)."
  local d; d=$(getent ahostsv4 "$ADR" | awk 'NR==1{print $1}'); [ "$d" = "$IP" ] || hata "$ADR adresi $IP sunucusuna yönlenmiyor (şu an: ${d:-yok}). DNS'te A kaydını düzeltip yeniden deneyin."
  read -r -p "CRM birkaç dakika kapanacak ve $ADR adresine taşınacak. Onaylıyorsanız EVET yazın: " o </dev/tty; [ "$o" = EVET ] || { echo "Vazgeçildi, hiçbir şey değişmedi."; exit 0; }
  echo "1/4 Ön kopya (CRM açık)..."; aktar
  echo "2/4 CRM kapatılıyor ve son değişiklikler aktarılıyor..."; systemctl stop "$SERVIS"
  # Buradan sonra bir şey ters giderse eski CRM kendiliğinden yeniden açılır
  geriAl() { echo "Geçiş tamamlanamadı; CRM eski sunucuda yeniden açılıyor."; uzak "systemctl disable --now anahtar-crm-v2; rm -f $KOK/.canli /etc/cron.d/soa-yedek" 2>/dev/null || true; systemctl disable --now soa-tunel soa-yonlendir 2>/dev/null || true; systemctl enable -q "$SERVIS"; systemctl start "$SERVIS"; }
  trap geriAl EXIT; aktar
  echo "3/4 WhatsApp tüneli ve yeni CRM açılıyor..."; local p g; p=$(wa port); g=$(wa kanca)
  cat > /etc/systemd/system/soa-tunel.service <<S
[Unit]
Description=SOA CRM WhatsApp tuneli (motor burada, CRM $IP sunucusunda)
After=network-online.target docker.service
Wants=network-online.target
[Service]
ExecStart=/usr/bin/ssh -N -i $T -p $SSHP -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=accept-new -R 127.0.0.1:$p:127.0.0.1:$p -L $g:4192:127.0.0.1:4192 soatunel@$IP
Restart=always
RestartSec=10
[Install]
WantedBy=multi-user.target
S
  systemctl daemon-reload; systemctl enable -q soa-tunel; systemctl restart soa-tunel
  local c; c=$(yeniSh basla canli "$ADR") || { echo "$c"; exit 1; }
  bekle "$ADR" || { echo "https://$ADR/soa/ yanıt vermiyor."; exit 1; }
  [ "$(uzak "cd /tmp; SOA_DB=$KOK/data/soa.db node --no-warnings -e 'const{DatabaseSync}=require(\"node:sqlite\");const d=new DatabaseSync(process.env.SOA_DB,{readOnly:true});console.log(d.prepare(\"SELECT COUNT(*) n FROM leads\").get().n>0)'")" = true ] || { echo "Yeni sunucuda müşteri kayıtları görünmüyor."; exit 1; }
  trap - EXIT
  echo "4/4 Eski adres yenisine yönlendiriliyor..."; systemctl disable -q "$SERVIS"; [ -f /etc/cron.d/soa-yedek ] && mv /etc/cron.d/soa-yedek /root/soa-yedek.cron-eski
  cat > /opt/soa-yonlendir.js <<'S'
// SOA CRM taşındı: eski adrese gelen herkesi yenisine gönderir
require('node:http').createServer((q, r) => { r.writeHead(302, { Location: 'https://' + process.env.YENI + (/^\/soa(\/|$|\?)/.test(q.url) ? q.url : '/soa/'), 'Cache-Control': 'no-store' }); r.end(); }).listen(+process.env.PORT, process.env.HOST);
S
  local ort; ort=$(systemctl show -p Environment --value "$SERVIS" | tr ' ' '\n' | grep -E '^(HOST|PORT)=' | sed 's/^/Environment=/')
  printf '[Unit]\nDescription=SOA CRM eski adres yonlendirmesi\nAfter=network.target\n[Service]\nUser=nobody\n%s\nEnvironment=YENI=%s\nExecStart=%s /opt/soa-yonlendir.js\nRestart=always\nRestartSec=5\n[Install]\nWantedBy=multi-user.target\n' "$ort" "$ADR" "$(command -v node)" > /etc/systemd/system/soa-yonlendir.service
  systemctl daemon-reload; systemctl enable -q --now soa-yonlendir || echo "UYARI: eski adres yönlendirmesi açılamadı; yeni adres çalışıyor."
  sleep 3; if uzak "curl -fsS -m 8 -o /dev/null http://127.0.0.1:$p/" ; then echo "   WhatsApp motoruna tünelden ulaşıldı."; else echo "UYARI: WhatsApp tüneli yanıt vermedi. Şunu gönderin: journalctl -u soa-tunel -n 20"; fi
  echo "TAMAM: CRM artık https://$ADR/soa/ adresinde. Kayıtlar: $SAYI"
  echo "Eski sunucudaki veriler silinmedi. Sorun çıkarsa: bash $0 geri $IP"
}
geri() {
  [[ "$IP" =~ ^[0-9.]+$ ]] || hata "yeni sunucunun IP adresini yazın."
  read -r -p "Geçişten SONRA yeni sunucuya girilen kayıtlar eski sunucuda GÖRÜNMEZ. Devam için EVET yazın: " o </dev/tty; [ "$o" = EVET ] || { echo "Vazgeçildi."; exit 0; }
  uzak "systemctl disable --now anahtar-crm-v2; rm -f $KOK/.canli /etc/cron.d/soa-yedek; y=/root/soa-geri-alinan-\$(date +%s); mkdir -m 700 \$y; cp -a $KOK/data/soa.db* \$y/" || hata "yeni sunucudaki CRM durdurulamadı. İki CRM aynı anda çalışmasın diye eskisi açılmadı."
  systemctl disable --now soa-tunel soa-yonlendir 2>/dev/null || true; [ -f /root/soa-yedek.cron-eski ] && mv /root/soa-yedek.cron-eski /etc/cron.d/soa-yedek
  systemctl enable -q "$SERVIS"; systemctl start "$SERVIS"; echo "TAMAM: CRM yeniden bu sunucuda. Yeni sunucudaki veritabanının kopyası orada /root altında duruyor."
}
KOMUT="${1:-}"; IP="${2:-}"; ADR="${3:-}"
case "$KOMUT" in anahtar|dene|gecis|geri) "$KOMUT";; *) hata "kullanım: anahtar | dene <IP> | gecis <IP> <adres> | geri <IP>";; esac
