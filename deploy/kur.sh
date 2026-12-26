#!/usr/bin/env bash
# Debian/Ubuntu makineye SMS panelini kurar. Tekrar çalıştırmak günceller; ayarlar ve veriler korunur.
set -euo pipefail
export LC_ALL=C.UTF-8
APP=/opt/sms-panel; PORT=4000
TAR="${TAR:-https://github.com/keremerginbas/CRUD/archive/refs/heads/claude/vibrant-johnson-eldnb5.tar.gz}"
NODE_URL=https://nodejs.org/dist/latest-v22.x
die() { echo "HATA: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "root olarak çalıştırın."
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
id smspanel >/dev/null 2>&1 || useradd --system --home-dir "$APP" --shell /usr/sbin/nologin smspanel
mkdir -p "$APP"

if ! "$APP/node/bin/node" -e 0 2>/dev/null; then
  echo "Node.js indiriliyor..."
  case "$(uname -m)" in x86_64) A=x64;; aarch64) A=arm64;; *) die "Desteklenmeyen işlemci.";; esac
  curl -fsSL "$NODE_URL/SHASUMS256.txt" -o "$W/sums"
  F="$(awk '{print $2}' "$W/sums" | grep -E "^node-v[0-9.]+-linux-$A\.tar\.gz$")"
  curl -fsSL "$NODE_URL/$F" -o "$W/$F"
  (cd "$W" && grep " $F\$" sums | sha256sum -c --quiet -) || die "Node.js indirmesi doğrulanamadı."
  rm -rf "$APP/node"; mkdir "$APP/node"; tar xzf "$W/$F" -C "$APP/node" --strip-components=1 --no-same-owner
fi
export PATH="$APP/node/bin:$PATH"

echo "Panel hazırlanıyor (birkaç dakika sürebilir)..."
mkdir "$W/src"; curl -fsSL "$TAR" | tar xz -C "$W/src" --strip-components=1 --no-same-owner
(cd "$W/src" && npm ci --no-audit --no-fund --loglevel=error >/dev/null && npm run build >/dev/null && npm prune --omit=dev --no-audit --no-fund --loglevel=error >/dev/null)

if [ ! -f "$APP/.env" ]; then
  while :; do
    read -rp "Netgsm abone numarası (850...): " U
    read -rsp "Netgsm API alt kullanıcı şifresi (yazarken görünmez): " P; echo
    read -rp "Netgsm mesaj başlığı: " H
    if [ -z "$U" ] || [ -z "$P" ] || [ -z "$H" ]; then echo "Boş alan bırakmayın."; continue; fi
    case "$U$P$H" in *"'"*) echo "Tek tırnak (') kullanılamaz."; continue;; esac
    break
  done
  (umask 077; printf "NETGSM_MODE=test\nNETGSM_USERNAME='%s'\nNETGSM_PASSWORD='%s'\nNETGSM_HEADER='%s'\nHOST=0.0.0.0\nPORT=%s\nCOOKIE_SECURE=0\nTRUST_PROXY=0\n" "$U" "$P" "$H" "$PORT" > "$APP/.env")
fi
chown root:smspanel "$APP/.env"; chmod 640 "$APP/.env"
install -d -o smspanel -g smspanel -m 700 "$APP/data"

# Aynı programı kullanan XRE paneli de varsa birlikte güncellenir.
XRE=; [ ! -f /etc/systemd/system/sms-xre.service ] || XRE=1
if systemctl is-active -q sms-panel; then systemctl stop sms-panel; fi
[ -z "$XRE" ] || systemctl stop sms-xre
for d in server build node_modules package.json; do rm -rf "${APP:?}/$d"; cp -r "$W/src/$d" "$APP/$d"; done
chmod -R u=rwX,go=rX "$APP/server" "$APP/build" "$APP/node_modules" "$APP/package.json"

cat > /etc/systemd/system/sms-panel.service <<EOF
[Unit]
Description=SMS Paneli
After=network-online.target
Wants=network-online.target
[Service]
User=smspanel
WorkingDirectory=$APP
ExecStart=$APP/node/bin/node --env-file=.env server/index.js
Restart=always
RestartSec=3
TimeoutStopSec=45
NoNewPrivileges=yes
[Install]
WantedBy=multi-user.target
EOF
cat > /etc/systemd/system/sms-yedek.service <<EOF
[Service]
Type=oneshot
User=smspanel
WorkingDirectory=$APP
ExecStart=$APP/node/bin/node --env-file=.env server/backup.js
EOF
cat > /etc/systemd/system/sms-yedek.timer <<EOF
[Timer]
OnCalendar=*-*-* 03:17:00
Persistent=true
[Install]
WantedBy=timers.target
EOF
cat > /usr/local/bin/sms-mod <<EOF
#!/bin/sh
case "\$1" in live|test) ;; *) echo "Kullanım: sms-mod live | sms-mod test"; exit 1;; esac
sed -i "s/^NETGSM_MODE=.*/NETGSM_MODE=\$1/" $APP/.env && systemctl restart sms-panel
[ "\$1" = live ] && echo "CANLI: panelden gönderilenler gerçek ve ücretlidir." || echo "TEST: gerçek SMS gitmez."
EOF
chmod 755 /usr/local/bin/sms-mod

run() { (cd "$APP" && runuser -u smspanel -- "$APP/node/bin/node" --no-warnings --env-file=.env "$@"); }
R=0; run server/add-user.js --check || R=$?
if [ "$R" = 3 ]; then echo; echo "Panele gireceğiniz yönetici hesabını oluşturun:"; 
  for i in 1 2 3 4 5; do run server/add-user.js && break; [ "$i" = 5 ] && die "Hesap açılamadı. Aynı komutu yeniden çalıştırın."; echo "Tekrar deneyin."; done
elif [ "$R" != 0 ]; then die "Veritabanı açılamadı."; fi

systemctl daemon-reload; systemctl enable -q sms-panel; systemctl enable -q --now sms-yedek.timer; systemctl restart sms-panel
[ -z "$XRE" ] || systemctl restart sms-xre
OK=; for _ in $(seq 20); do curl -fsS "http://127.0.0.1:$PORT/" >/dev/null 2>&1 && OK=1 && break; sleep 1; done
[ -n "$OK" ] || { journalctl -u sms-panel -n 20 --no-pager; die "Panel başlamadı."; }
echo; echo "PANEL HAZIR: http://$(hostname -I | awk '{print $1}'):$PORT"
if grep -q '^NETGSM_MODE=live' "$APP/.env"; then echo "CANLI mod: gerçek SMS gider ve ücretlidir."; else echo "Test modunda: gerçek SMS gitmez."; fi
