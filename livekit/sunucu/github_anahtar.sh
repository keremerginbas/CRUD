#!/usr/bin/env bash
# Kod deposu gizli (private) olduğunda sunucunun güncelleme indirebilmesi için GitHub erişim anahtarını kaydeder.
# Anahtar yazarken ekranda görünmez; yalnızca bu sunucuda, yalnızca root'un okuyabildiği bir dosyada durur.
#   sudo bash /opt/xre-ai/github_anahtar.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root olarak çalıştırın (sudo)."; exit 1; }
HEDEF=${XRE_AI_KLASORU:-/opt/xre-ai}
DOSYA="$HEDEF/.github_anahtar"
echo "GitHub'da: Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token"
echo "  Repository access: Only select repositories → keremerginbas/CRUD"
echo "  Permissions → Repository permissions → Contents: Read-only"
read -rsp "Erişim anahtarını yapıştırın (yazarken görünmez): " A || A=""; echo
A=$(printf '%s' "$A" | tr -d '[:space:]')
[[ "$A" =~ ^[A-Za-z0-9_]{30,}$ ]] || { echo "✗ Bu bir GitHub anahtarına benzemiyor. Kaydedilmedi."; exit 1; }
BASLIK=$(mktemp); trap 'rm -f "$BASLIK"' EXIT
printf 'Authorization: Bearer %s\n' "$A" > "$BASLIK"
KOD=$(curl -s -m 30 -o /dev/null -w '%{http_code}' -H @"$BASLIK" -H 'Accept: application/vnd.github+json' \
  "https://api.github.com/repos/keremerginbas/CRUD/contents/livekit/sunucu/guncelle.sh?ref=claude/tender-cori-xgh6nr" || true)
case "$KOD" in
  200) ;;
  401) echo "✗ GitHub bu anahtarı tanımadı (yanlış kopyalanmış ya da süresi dolmuş). Kaydedilmedi."; exit 1 ;;
  403|404) echo "✗ Anahtar geçerli ama bu depoyu okuyamıyor. Depo seçimini ve 'Contents: Read-only' iznini kontrol edin. Kaydedilmedi."; exit 1 ;;
  *) echo "✗ GitHub'a ulaşılamadı (cevap: ${KOD:-yok}). Kaydedilmedi; biraz sonra yeniden deneyin."; exit 1 ;;
esac
( umask 077; printf '%s\n' "$A" > "$DOSYA" ); chown root:root "$DOSYA"; chmod 600 "$DOSYA"
echo "✓ Anahtar doğrulandı ve kaydedildi. Bundan sonra güncelleme komutu: sudo bash $HEDEF/guncelle.sh"
