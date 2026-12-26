#!/usr/bin/env bash
# Hestia sunucusunda root olarak: bir alt alan adını yerel ağdaki SMS paneline HTTPS ile bağlar.
# Kullanım: bash hestia-bagla.sh sms.firma.com.tr 192.168.1.183:4000
set -euo pipefail
DOMAIN="${1:-}"; TARGET="${2:-}"
TPL=smspanel; [ "${TARGET##*:}" = 4000 ] || TPL="smspanel-${TARGET##*:}"   # her panelin şablonu ayrı
H=/usr/local/hestia; export HESTIA="$H" PATH="$PATH:$H/bin"
die() { echo "HATA: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "root olarak çalıştırın."
[ -x "$H/bin/v-search-domain-owner" ] || die "Burada Hestia yok. Bu komut web sunucusunda çalıştırılmalı."
[[ "$DOMAIN" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || die "Alan adı hatalı."
[[ "$TARGET" =~ ^[0-9.]+:[0-9]+$ ]] || die "Panel adresi hatalı (örnek 192.168.1.183:4000)."
PARENT="${DOMAIN#*.}"

curl -fsS -m 8 "http://$TARGET/" 2>/dev/null | grep -q "SMS Paneli" || die "Bu sunucudan panele ulaşılamıyor: http://$TARGET. Hiçbir şey değiştirilmedi."
A="$(getent ahostsv4 "$DOMAIN" | awk '{print $1; exit}' || true)"
[ -n "$A" ] || die "$DOMAIN için DNS kaydı yok. $PARENT ile aynı IP'ye bir A kaydı ekleyin. Hiçbir şey değiştirilmedi."

OWNER="$(v-search-domain-owner "$DOMAIN" web 2>/dev/null || true)"
if [ -z "$OWNER" ]; then
  OWNER="$(v-search-domain-owner "$PARENT" web 2>/dev/null || true)"
  [ -n "$OWNER" ] || die "$PARENT Hestia'da bulunamadı."
  echo "$DOMAIN, $OWNER kullanıcısına ekleniyor."
  v-add-web-domain "$OWNER" "$DOMAIN" "" yes none
elif [ -n "$(find "/home/$OWNER/web/$DOMAIN/public_html" -mindepth 1 ! -name index.html ! -name robots.txt ! -name '.*' -print -quit 2>/dev/null)" ]; then
  die "$DOMAIN altında zaten bir site var. Üzerine bağlanmadı."
fi
CONF="/home/$OWNER/conf/web/$DOMAIN"
if [ ! -f "$CONF/ssl/$DOMAIN.pem" ]; then
  echo "SSL sertifikası alınıyor..."
  v-add-letsencrypt-domain "$OWNER" "$DOMAIN" || die "SSL alınamadı. DNS kaydı $PARENT ile aynı dış IP'yi göstermeli (şu an $A)."
fi

. "$H/conf/hestia.conf"
if [ -n "${PROXY_SYSTEM:-}" ]; then DIR="$H/data/templates/web/nginx"; HP=%proxy_port%; SP=%proxy_ssl_port%; SET=v-change-web-domain-proxy-tpl
else DIR="$H/data/templates/web/nginx/php-fpm"; HP=%web_port%; SP=%web_ssl_port%; SET=v-change-web-domain-tpl; fi
cat > "$DIR/$TPL.tpl" <<EOF
server {
	listen      %ip%:$HP;
	server_name %domain_idn% %alias_idn%;
	error_log   /var/log/%web_system%/domains/%domain%.error.log error;
	access_log  off;
	include %home%/%user%/conf/web/%domain%/nginx.conf_*;
	location / {
		return 301 https://\$host\$request_uri;
	}
}
EOF
cat > "$DIR/$TPL.stpl" <<EOF
server {
	listen      %ip%:$SP ssl;
	server_name %domain_idn% %alias_idn%;
	error_log   /var/log/%web_system%/domains/%domain%.error.log error;
	access_log  off;
	ssl_certificate     %ssl_pem%;
	ssl_certificate_key %ssl_key%;
	client_max_body_size 16m;
	add_header X-Robots-Tag "noindex, nofollow" always;
	location / {
		proxy_pass         http://$TARGET;
		proxy_http_version 1.1;
		proxy_set_header   Host \$host;
		proxy_set_header   X-Forwarded-For \$remote_addr;
		proxy_set_header   X-Forwarded-Proto https;
		proxy_read_timeout 120s;
	}
	include %home%/%user%/conf/web/%domain%/nginx.ssl.conf_*;
}
EOF
chmod 644 "$DIR/$TPL.tpl" "$DIR/$TPL.stpl"
$SET "$OWNER" "$DOMAIN" "$TPL" || true
if ! nginx -t >/dev/null 2>&1; then
  $SET "$OWNER" "$DOMAIN" default || true
  die "nginx ayarı kabul edilmedi, geri alındı. Ayrıntı için: nginx -t"
fi
systemctl reload nginx
IP="$(ip -o route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p')"
for _ in 1 2 3 4 5; do
  if curl -fsS -m 8 --resolve "$DOMAIN:443:$IP" "https://$DOMAIN/" 2>/dev/null | grep -q "SMS Paneli"; then echo "BAĞLANDI: https://$DOMAIN"; exit 0; fi
  sleep 2
done
die "Ayar yapıldı ama https://$DOMAIN paneli göstermedi."
