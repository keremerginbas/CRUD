#!/usr/bin/env bash
# YUKLE'nin sunucudaki yarısı: yalnız sizin değiştirdiğiniz dosyaları yerleştirir. Önce yedek alır; servis açılmazsa geri döner.
# Aynı dosyayı bu arada başkası değiştirdiyse hiçbir şey yazmadan durur.
set -euo pipefail
GELEN="$(cd "$(dirname "$0")/.." && pwd)"; HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"; SERVIS="${SERVIS-anahtar-crm-v2}"; YEDEK="${YEDEK:-/root/soa-kod-yedek}"
[ -f "$HEDEF/server.js" ] && [ -f "$GELEN/v2/server.js" ] && [ -f "$GELEN/paket/ozet.txt" ] || { echo "HATA: paket ya da $HEDEF klasörü eksik. Hiçbir şey değiştirilmedi."; exit 1; }
KIMLIK=$(tr -cd 'a-f0-9' < "$GELEN/paket/kimlik.txt"); mkdir -p "$YEDEK/yuklenen"; chmod 700 "$YEDEK"; KAYIT="$YEDEK/yuklenen/$KIMLIK"; touch "$KAYIT"
ozet() { [ -f "$1" ] && sha256sum "$1" | cut -d' ' -f1 || echo yok; }
eski() { local k; k=$(awk -v d="$2" 'substr($0,67)==d {h=substr($0,1,64)} END {print h}' "$1"); echo "${k:-yok}"; }
degisen=(); cakisan=()
while IFS= read -r -d '' y; do
  d="${y#"$GELEN"/v2/}"; case "$d" in node_modules/*|.*|*/.*|*.db|*.db-*) continue;; esac
  yeni=$(ozet "$y"); temel=$(eski "$GELEN/paket/ozet.txt" "$d"); son=$(eski "$KAYIT" "$d"); canli=$(ozet "$HEDEF/$d")
  if [ "$yeni" = "$canli" ]; then continue; fi
  if [ "$son" != yok ]; then [ "$yeni" = "$son" ] && continue; [ "$canli" = "$son" ] || { cakisan+=("$d"); continue; }
  else [ "$yeni" = "$temel" ] && continue; [ "$canli" = "$temel" ] || { cakisan+=("$d"); continue; }; fi
  degisen+=("$d")
done < <(find "$GELEN/v2" -type f -print0 | sort -z)
if [ ${#cakisan[@]} -gt 0 ]; then
  echo "DURDU: bu dosyalar siz çalışırken sunucuda da değişmiş. Hiçbir şey yüklenmedi:"; printf '  %s\n' "${cakisan[@]}"
  echo "Yeni bir zip alın, değişikliğinizi onun üstüne yapın."; exit 2
fi
[ ${#degisen[@]} -gt 0 ] || { echo "Değişen dosya yok, yüklenecek bir şey bulunamadı."; exit 0; }
for d in "${degisen[@]}"; do case "$d" in public/*|*/public/*) ;; *.js) node --check "$GELEN/v2/$d" || { echo "HATA: $d dosyasında yazım hatası var. Hiçbir şey yüklenmedi."; exit 1; };; esac; done
echo "Yüklenecek dosyalar:"; printf '  %s\n' "${degisen[@]}"
Y="$YEDEK/$(date +%Y%m%d-%H%M%S).tgz"; tar -czf "$Y" --exclude=node_modules -C "$HEDEF" .; chmod 600 "$Y"; ls -1t "$YEDEK"/*.tgz | tail -n +16 | xargs -r rm -f
baslat() { [ -z "$SERVIS" ] && return 0; systemctl restart "$SERVIS" || return 1; for _ in 1 2 3; do sleep 2; systemctl is-active --quiet "$SERVIS" || return 1; done; }
SAHIP=$(stat -c '%U:%G' "$HEDEF/server.js"); yeniler=()
for d in "${degisen[@]}"; do
  [ -e "$HEDEF/$d" ] || yeniler+=("$d")
  k="$(dirname "$d")"; [ -d "$HEDEF/$k" ] || { mkdir -p "$HEDEF/$k"; chmod 755 "$HEDEF/$k"; chown "$SAHIP" "$HEDEF/$k"; }
  install -m 644 "$GELEN/v2/$d" "$HEDEF/$d"; chown "$SAHIP" "$HEDEF/$d"
done
if ! baslat; then
  for d in "${yeniler[@]}"; do rm -f "$HEDEF/$d"; done; tar -xzf "$Y" -C "$HEDEF"; baslat || true
  echo "HATA: servis yeni kodla açılmadı, eski haline alındı. Nedeni: journalctl -u $SERVIS -n 30"; exit 1
fi
for d in "${degisen[@]}"; do echo "$(ozet "$HEDEF/$d")  $d" >> "$KAYIT"; done
echo "== ${#degisen[@]} dosya yüklendi. Tarayıcıda Ctrl+F5 yapın. Önceki hal: $Y =="
