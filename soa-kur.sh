#!/usr/bin/env bash
# SOA CRM'in bütün ek parçalarını sırayla kurar ya da günceller: satış ekranı, WhatsApp, sözleşme/projeler/otomasyonlar.
# Hostinger sunucusunda root olarak: R=<bu deponun ham adresi> bash soa-kur.sh
set -euo pipefail
R="${R:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6}"
G=$(mktemp -d); trap 'rm -rf "$G"' EXIT
for p in soa-pano soa-whatsapp soa-satis; do if [ -d "$R" ]; then cp "$R/$p/kur.sh" "$G/$p.sh"; else curl -fsSL --retry 3 "$R/$p/kur.sh" -o "$G/$p.sh"; fi; done
echo "=== 1/3 Satış ekranı ==="; KAYNAK="$R" bash "$G/soa-pano.sh"
echo "=== 2/3 WhatsApp ==="; KAYNAK="$R/soa-whatsapp" bash "$G/soa-whatsapp.sh" || echo "UYARI: WhatsApp güncellenemedi (yukarıdaki HATA satırını gönderin). Öbür parçalar kuruluyor."
echo "=== 3/3 Sözleşme, projeler, otomasyonlar, Facebook, asistan ==="; KAYNAK="$R/soa-satis" bash "$G/soa-satis.sh"
echo "=== HEPSİ BİTTİ ==="
