#!/usr/bin/env bash
# Mac / Linux: değiştirdiğiniz dosyaları canlı siteye yükler.
cd "$(dirname "$0")" || exit 1
read -rp "Değişiklikler CANLI siteye yüklenecek. Devam için e yazın: " c; [ "$c" = e ] || exit 0
COPYFILE_DISABLE=1 tar -czf - v2 paket sunucu | ssh "root@@SUNUCU@" "rm -rf /root/soa-gelen && mkdir -m 700 /root/soa-gelen && tar -xzf - -C /root/soa-gelen && bash /root/soa-gelen/sunucu/kabul.sh"
