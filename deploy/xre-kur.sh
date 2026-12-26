#!/usr/bin/env bash
# SOA panelinin kurulu olduğu makineye XRE için ayrı bir panel açar (Erccell). Kişileri, girişi ve ayarları ayrıdır.
# Tekrar çalıştırmak güvenlidir: ayarlar ve veriler korunur.
set -euo pipefail
export LC_ALL=C.UTF-8
APP=/opt/sms-panel; PORT=4001; ENV="$APP/.env.xre"; DATA="$APP/data-xre"
die() { echo "HATA: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "root olarak çalıştırın."
[ -f "$APP/server/erccell.js" ] || die "Önce paneli güncelleyin: bash /root/kur.sh"
if [ ! -f "$ENV" ]; then
  while :; do
    read -rp "Erccell kullanıcı adı: " U
    read -rsp "Erccell şifresi (yazarken görünmez): " P; echo
    read -rp "Erccell mesaj başlığı: " H
    if [ -z "$U" ] || [ -z "$P" ] || [ -z "$H" ]; then echo "Boş alan bırakmayın."; continue; fi
    case "$U$P$H" in *"'"*) echo "Tek tırnak (') kullanılamaz."; continue;; esac
    break
  done
  (umask 077; printf "PROVIDER=erccell\nBRAND=XRE\nERCCELL_MODE=test\nERCCELL_USERNAME='%s'\nERCCELL_PASSWORD='%s'\nERCCELL_HEADER='%s'\nDB_FILE=%s/sms.db\nHOST=0.0.0.0\nPORT=%s\nCOOKIE_SECURE=0\nTRUST_PROXY=0\n" "$U" "$P" "$H" "$DATA" "$PORT" > "$ENV")
fi
chown root:smspanel "$ENV"; chmod 640 "$ENV"
install -d -o smspanel -g smspanel -m 700 "$DATA"

for f in sms-panel.service sms-yedek.service sms-yedek.timer; do [ -f "/etc/systemd/system/$f" ] || die "$f bulunamadı, önce kur.sh çalıştırın."; done
conv() { sed -e 's/--env-file=\.env /--env-file=.env.xre /' -e 's/^Description=.*/Description=XRE SMS Paneli/' "$1"; }
conv /etc/systemd/system/sms-panel.service > /etc/systemd/system/sms-xre.service
conv /etc/systemd/system/sms-yedek.service > /etc/systemd/system/sms-xre-yedek.service
sed 's/03:17:00/03:27:00/' /etc/systemd/system/sms-yedek.timer > /etc/systemd/system/sms-xre-yedek.timer
grep -q -- '--env-file=.env.xre' /etc/systemd/system/sms-xre.service || die "Servis dosyası hazırlanamadı."
cat > /usr/local/bin/sms-mod-xre <<EOF
#!/bin/sh
case "\$1" in live|test) ;; *) echo "Kullanım: sms-mod-xre live | sms-mod-xre test"; exit 1;; esac
sed -i "s/^ERCCELL_MODE=.*/ERCCELL_MODE=\$1/" $ENV && systemctl restart sms-xre
[ "\$1" = live ] && echo "XRE CANLI: panelden gönderilenler gerçek ve ücretlidir." || echo "XRE TEST: gerçek SMS gitmez."
EOF
chmod 755 /usr/local/bin/sms-mod-xre

run() { (cd "$APP" && runuser -u smspanel -- "$APP/node/bin/node" --no-warnings --env-file=.env.xre "$@"); }
R=0; run server/add-user.js --check || R=$?
if [ "$R" = 3 ]; then
  echo; echo "XRE paneline gireceğiniz yönetici hesabını oluşturun:"
  for i in 1 2 3 4 5; do run server/add-user.js && break; [ "$i" = 5 ] && die "Hesap açılamadı. Aynı komutu yeniden çalıştırın."; echo "Tekrar deneyin."; done
elif [ "$R" != 0 ]; then die "Veritabanı açılamadı."; fi
systemctl daemon-reload; systemctl enable -q sms-xre; systemctl enable -q --now sms-xre-yedek.timer; systemctl restart sms-xre
OK=; for _ in $(seq 20); do curl -fsS "http://127.0.0.1:$PORT/api/brand" 2>/dev/null | grep -q XRE && OK=1 && break; sleep 1; done
[ -n "$OK" ] || { journalctl -u sms-xre -n 20 --no-pager; die "XRE paneli başlamadı."; }
echo; echo "XRE PANELİ HAZIR: http://$(hostname -I | awk '{print $1}'):$PORT"
if grep -q '^ERCCELL_MODE=live' "$ENV"; then echo "CANLI mod: gerçek SMS gider ve ücretlidir."; else echo "Test modunda: gerçek SMS gitmez."; fi
