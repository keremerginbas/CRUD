#!/usr/bin/env bash
# Canlı SOA CRM v2 kodunu VS Code'da çalışmak için zip yapar. Root olarak: bash paketle.sh
# Yalnız okur; canlı siteye dokunmaz. Müşteri veritabanı, şifre dosyaları ve yüklenen belgeler zip'e girmez.
set -euo pipefail
HEDEF="${HEDEF:-/opt/anahtar-crm/v2}"; CIKTI="${CIKTI:-/root/soa-crm-kod.zip}"
KAYNAK="${KAYNAK:-https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6}"
[ -f "$HEDEF/server.js" ] && [ -f "$HEDEF/db.js" ] && [ -f "$HEDEF/public/js/app.js" ] || { echo "HATA: $HEDEF bir SOA CRM v2 klasörü değil (Hostinger sunucusunda mısınız?)."; exit 1; }
command -v python3 >/dev/null || { echo "HATA: python3 yok: apt-get install -y python3"; exit 1; }
G=$(mktemp -d); trap 'rm -rf "$G"' EXIT
for f in OKU.txt BASLAT.bat YUKLE.bat baslat.sh yukle.sh yerel/ornek-veri.js sunucu/kabul.sh; do
  mkdir -p "$G/$(dirname "$f")"; if [ -d "$KAYNAK" ]; then cp "$KAYNAK/soa-paket/$f" "$G/$f"; else curl -fsSL --retry 3 "$KAYNAK/soa-paket/$f" -o "$G/$f"; fi
done
SUNUCU="${SUNUCU:-$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p')}"
umask 077
python3 -I - "$HEDEF" "$G" "$CIKTI" "$SUNUCU" <<'PY'
import hashlib, os, re, sys, uuid, zipfile
hedef, g, cikti, sunucu = sys.argv[1:]
UZANTI = {'.js','.mjs','.cjs','.css','.html','.json','.png','.jpg','.jpeg','.webp','.svg','.ico','.gif','.woff','.woff2','.ttf','.md','.service','.webmanifest','.mp3','.wav','.sh'}
ATLA = {'node_modules','data','veri','yedek','yedekler','backup','uploads','yuklenen','logs'}
SIR = re.compile(rb'(?<![A-Za-z0-9_-])sk-(?=[A-Za-z_-]*\d)(?=[a-z0-9_-]*[A-Z])[A-Za-z0-9_-]{20,}|\b\d{8,10}:AA[A-Za-z0-9_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[A-Za-z0-9_-]{20,}\.eyJ')
ozet, dosya, uyari, atlanan = [], [], [], 0
for kok, dizin, adlar in os.walk(hedef):
    dizin[:] = sorted(d for d in dizin if d.lower() not in ATLA and not d.startswith('.'))
    for ad in sorted(adlar):
        y = os.path.join(kok, ad); r = os.path.relpath(y, hedef).replace(os.sep, '/')
        if ad.startswith('.') or os.path.islink(y) or os.path.splitext(ad)[1].lower() not in UZANTI: atlanan += 1; continue
        v = open(y, 'rb').read()
        if SIR.search(v): uyari.append(r); continue
        ozet.append(hashlib.sha256(v).hexdigest() + '  ' + r); dosya.append((r, v))
with zipfile.ZipFile(cikti, 'w', zipfile.ZIP_DEFLATED) as z:
    def yaz(ad, v, izin=0o644):
        i = zipfile.ZipInfo('soa-crm/' + ad, (2026, 1, 1, 0, 0, 0)); i.external_attr = izin << 16; i.compress_type = zipfile.ZIP_DEFLATED; z.writestr(i, v)
    for r, v in dosya: yaz('v2/' + r, v)
    for kok, _, adlar in os.walk(g):
        for ad in adlar:
            y = os.path.join(kok, ad); v = open(y, 'rb').read().replace(b'@SUNUCU@', sunucu.encode())
            if ad.endswith(('.bat', '.txt')): v = v.replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
            yaz(os.path.relpath(y, g), v, 0o755 if ad.endswith('.sh') else 0o644)
    yaz('paket/ozet.txt', '\n'.join(ozet) + '\n'); yaz('paket/kimlik.txt', uuid.uuid4().hex + '\n')
    yaz('.gitignore', 'yerel-veri/\nsoa-gonder.tgz\nnode_modules/\n.env*\n*.db*\n')
print(f'{len(dosya)} dosya paketlendi, {atlanan} dosya (veri, yedek, gizli) dışarıda bırakıldı.')
if uyari: print('DİKKAT: içinde gizli anahtar göründüğü için şu dosyalar zip\'e KONMADI:\n  ' + '\n  '.join(uyari))
PY
echo "== Hazır: $CIKTI ($(du -h "$CIKTI" | cut -f1)) =="
echo "Şimdi KENDİ bilgisayarınızda PowerShell açıp şunu çalıştırın:"
echo "scp root@$SUNUCU:$CIKTI \$HOME/Downloads/"
