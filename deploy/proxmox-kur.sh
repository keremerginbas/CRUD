#!/usr/bin/env bash
# Proxmox ana makinesinde root olarak çalıştırılır. Yeni ve ayrı bir konteyner açıp SMS panelini kurar.
# Mevcut makinelere dokunmaz. Sabit IP için: IP=192.168.1.210/24 GW=192.168.1.1 bash proxmox-kur.sh
set -euo pipefail
RAW=https://raw.githubusercontent.com/keremerginbas/CRUD/claude/vibrant-johnson-eldnb5
die() { echo "HATA: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] && command -v pct >/dev/null || die "Bu komut Proxmox ana makinesinde (root@pve) çalıştırılmalı."
if pct list | awk 'NR>1{print $NF}' | grep -qx sms-panel; then die "sms-panel adlı konteyner zaten var. Güncellemek için: pct exec <numarası> -- bash /root/kur.sh"; fi

ID="$(pvesh get /cluster/nextid)"
pick() { pvesm status --content "$1" 2>/dev/null | awk 'NR>1 && $3=="active"{print $6, $1}' | sort -rn | awk 'NR==1{print $2}'; }
DISK="${DISK:-$(pick rootdir)}"; TS="$(pick vztmpl)"
[ -n "$DISK" ] || die "Konteyner diski için uygun depolama bulunamadı."
[ -n "$TS" ] || die "Konteyner şablonu için uygun depolama bulunamadı."
BR="${BR:-$(ip -o route show default | awk '{for(i=1;i<NF;i++)if($i=="dev"){print $(i+1);exit}}')}"
case "$BR" in vmbr*) ;; *) BR=vmbr0;; esac
NET="name=eth0,bridge=$BR,ip=${IP:-dhcp}"; if [ -n "${IP:-}" ]; then NET="$NET,gw=${GW:?GW (ağ geçidi) da yazılmalı}"; fi

echo "Konteyner $ID açılacak: ad sms-panel, disk 8 GB ($DISK), bellek 2 GB, ağ $BR (${IP:-otomatik IP})"
read -rp "Devam edilsin mi? (e/h): " A; [ "$A" = e ] || exit 1

pveam update >/dev/null || true
T="$(pveam available --section system | awk '{print $2}' | grep -E '^debian-1[23]-standard.*amd64' | sort -V | tail -1)"
[ -n "$T" ] || die "Debian şablonu bulunamadı."
pveam list "$TS" | grep -q "$T" || pveam download "$TS" "$T"
pct create "$ID" "$TS:vztmpl/$T" --hostname sms-panel --unprivileged 1 --features nesting=1 --cores 2 --memory 2048 --swap 512 --rootfs "$DISK:8" --net0 "$NET" --onboot 1
pct start "$ID"
echo "Ağ bekleniyor..."
for i in $(seq 40); do pct exec "$ID" -- getent hosts deb.debian.org >/dev/null 2>&1 && break; [ "$i" = 40 ] && die "Konteyner internete çıkamadı (numara $ID)."; sleep 2; done
pct exec "$ID" -- bash -c "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl ca-certificates >/dev/null && curl -fsSL $RAW/deploy/kur.sh -o /root/kur.sh"
pct exec "$ID" -- bash /root/kur.sh || die "Kurulum yarım kaldı. Yeniden denemek için: pct exec $ID -- bash /root/kur.sh"
echo "Gerçek SMS'i açmak için:  pct exec $ID -- /usr/local/bin/sms-mod live"
echo "Test moduna dönmek için:  pct exec $ID -- /usr/local/bin/sms-mod test"
