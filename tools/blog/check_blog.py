"""Blog içerik dosyasını doğrular: python3 check_blog.py orphion.json

Kurallar (her yazı, her dil):
- seo_title <= 55 karakter, description 110-150 karakter
- 4 bölüm (H2), alt başlık (H3) sayıları [3, 3, 2, 3] -> toplam 11
- 4. bölüm SSS: H3'ler soru cümlesi (? ile biter)
- keywords 5-8 adet, summary 3 madde
- iç bağlantılar yalnızca izinli sayfalara: [metin](page:ANAHTAR#çapa) ya da [metin](post:ID)
"""
import json
import re
import sys

ALLOWED = {
    "orphion": {"home", "about", "services", "events", "partners", "contact", "mission"},
    "rome": {"home", "about", "contact"},
}
ANCHORS = {"services": {"named-patient", "institutional", "market-access", "regulatory", "distribution",
                        "rare-disease", "licensing", ""}}
LINK = re.compile(r"\[([^\]]+)\]\((page|post):([a-z0-9-]+)(?:#([a-z0-9-]+))?\)")


def text_len(s):
    return len(LINK.sub(r"\1", s))


def main(path):
    brand = "orphion" if "orphion" in path else "rome"
    data = json.load(open(path, encoding="utf-8"))
    errors = []
    ids = {p["id"] for p in data["posts"]}
    for p in data["posts"]:
        pid = p["id"]
        for lang in ("tr", "en"):
            e = lambda m: errors.append(f"{pid}/{lang}: {m}")
            if len(p["seo_title"][lang]) > 55:
                e(f"seo_title {len(p['seo_title'][lang])} > 55")
            d = len(p["description"][lang])
            if not 110 <= d <= 150:
                e(f"description {d} (110-150)")
            if not re.fullmatch(r"[a-z0-9-]+", p["slug"][lang]):
                e("slug yalnızca a-z 0-9 -")
            if not 5 <= len(p["keywords"][lang]) <= 8:
                e("keywords 5-8")
            if len(p["summary"][lang]) != 3:
                e("summary 3 madde")
            secs = p["sections"]
            if len(secs) != 4:
                e("4 bölüm olmalı")
            counts = [len(sc["subs"]) for sc in secs]
            if counts != [3, 3, 2, 3]:
                e(f"H3 sayıları {counts} != [3,3,2,3]")
            for sub in secs[3]["subs"]:
                if not sub["h3"][lang].strip().endswith("?"):
                    e("SSS başlıkları soru olmalı")
            words = 0
            body = " ".join(p["intro"][lang]) + " " + " ".join(
                " ".join([sc["intro"][lang]] + [" ".join(sb["paras"][lang]) for sb in sc["subs"]]) for sc in secs)
            words = len(LINK.sub(r"\1", body).split())
            if words < 750:
                e(f"metin kısa: {words} kelime (en az 750)")
            links = LINK.findall(body)
            if len(links) < 3:
                e(f"iç bağlantı {len(links)} < 3")
            for _t, kind, key, anchor in links:
                if kind == "page" and key not in ALLOWED[brand]:
                    e(f"izinsiz sayfa: {key}")
                if kind == "page" and key in ANCHORS and anchor and anchor not in ANCHORS[key]:
                    e(f"bilinmeyen çapa: {key}#{anchor}")
                if kind == "post" and key not in ids:
                    e(f"bilinmeyen yazı: {key}")
            if re.search(r"<[a-z]", body):
                e("HTML etiketi kullanma")
    print("\n".join(errors) if errors else f"OK: {len(data['posts'])} yazı")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
