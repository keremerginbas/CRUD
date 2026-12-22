#!/usr/bin/env bash
# SOA CRM neden yavaş? Yalnız okur, hiçbir şeyi değiştirmez; müşteri bilgisi yazdırmaz.
set -u
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"; SERVIS="${SERVIS:-anahtar-crm-v2}"
echo "== Sunucu =="; uptime; free -m | sed -n 1,3p; df -h / | tail -1
echo "== En çok işlemci kullananlar =="; ps -eo pcpu,pmem,etime,comm --sort=-pcpu | head -7
echo "== CRM servisi =="; systemctl show "$SERVIS" -p ActiveState -p NRestarts -p MemoryCurrent 2>/dev/null
PID="$(systemctl show "$SERVIS" -p MainPID --value 2>/dev/null || true)"
[ -n "$PID" ] && [ "$PID" != 0 ] && ps -o pcpu,pmem,etime -p "$PID"
echo "== Sayfanın gelme süresi (5 kez) =="
for _ in 1 2 3 4 5; do curl -s -o /dev/null -m 20 -w '%{http_code} %{time_total} sn\n' "${ADRES:-https://crm.xresoftware.com.tr/soa/giris}"; done
echo "== Son 1 saatteki hata satırı sayısı =="; journalctl -u "$SERVIS" --since '1 hour ago' --no-pager 2>/dev/null | grep -ciE 'error|hata|locked' || true
