#!/usr/bin/env bash
# Numara listesini (panel > Numaralar) güncel proje dağılımına göre düzeltir. Eski liste yedeklenir; birden çok kez çalıştırmak zararsızdır.
#   - 60 04 ve 56 28 → ModaPort, gelen asistan MODAPORT - INBOUND
#   - 71 15 → İz Royal (listede yoksa eklenir), gelen asistan İZ ROYAL - INBOUND
#   - 59 65 ve 67 16 → West Point (yazım düzeltilir)
#   sudo bash /opt/xre-ai/numaralar_duzelt.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root olarak çalıştırın (sudo)."; exit 1; }
export NUM_DOSYA=${NUM_DOSYA:-/opt/xre-ai/numaralar.yaml} ASISTAN_KLASOR=${ASISTAN_KLASOR:-/opt/xre-ai/asistanlar}
cp "$NUM_DOSYA" "$NUM_DOSYA.yedek-$(date +%Y%m%d-%H%M%S)"
python3 - <<'PY'
import os, yaml, subprocess, glob
F, AK = os.environ["NUM_DOSYA"], os.environ["ASISTAN_KLASOR"]
liste = (yaml.safe_load(open(F, encoding="utf-8")) or {}).get("numaralar") or []
varolan = {os.path.splitext(os.path.basename(p))[0] for p in glob.glob(AK + "/*.yaml")}
def gelen(asistan):
    if asistan in varolan or not os.path.isdir(AK): return asistan
    print(f"  ! '{asistan}' asistanı henüz panelde yok (Asistanlar → Toplu yükle). Gelen asistan şimdilik DEĞİŞTİRİLMEDİ.")
    return None
def bul(num): return next((n for n in liste if n.get("numara") == num), None)
def ayarla(num, id_, ad, asistan):
    n = bul(num); yeni = n is None
    if yeni:
        n = {"id": id_, "ad": ad, "numara": num, "on_ek": "77", "hat": "trunk", "vapi_id": "", "gelen_asistan": ""}; liste.append(n)
    n["ad"] = ad; n["hat"] = "trunk"
    g = gelen(asistan)
    if g: n["gelen_asistan"] = g
    print(("  + eklendi : " if yeni else "  ~ güncellendi: ") + f"{num}  {ad}  → gelen: {n.get('gelen_asistan') or '-'}")
ayarla("+905337436004", "franchise-6004", "MODAPORT", "modaport-inbound")
ayarla("+905337435628", "modaport-5628", "MODAPORT", "modaport-inbound")
ayarla("+905337437115", "izroyal-7115", "İZ ROYAL", "iz-royal-inbound")
ayarla("+905337435965", "ankaport-5965", "WEST POİNT", "westpoint-inbound")
ayarla("+905337436716", "ankaport-6716", "WEST POİNT", "westpoint-inbound")
with open(F, "w", encoding="utf-8") as f:   # yerinde yaz: dosya Docker'a bağlı
    yaml.safe_dump({"numaralar": liste}, f, allow_unicode=True, sort_keys=False, width=1000)
print(f"\n{len(liste)} numara kayıtlı. Santral (Asterisk) hat kontrolü:")
for num in ("+905337436004", "+905337435628", "+905337437115", "+905337435965", "+905337436716"):
    t = "trunk-" + num[3:]
    try:
        c = subprocess.run(["asterisk", "-rx", f"pjsip show endpoint {t}"], capture_output=True, text=True, timeout=15).stdout
        ok = f"Endpoint:  {t}" in c or f"Endpoint: {t}" in c
    except Exception:
        ok = None
    print(f"  {num}: " + ("santralde tanımlı ✓" if ok else ("santralde YOK ✗  → sudo bash /opt/xre-ai/trunk_ekle.sh" if ok is False else "denetlenemedi")))
PY
echo; echo "Bitti. Panelde Numaralar sayfasını yenileyin (F5); yeniden başlatmak gerekmez."
