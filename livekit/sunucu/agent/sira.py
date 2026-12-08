"""Hat başına arama sırası.

Her hat aynı anda tek görüşme taşır. n8n bir hat için art arda birkaç arama isteği gönderebilir; istekler burada
hat başına sıraya girer ve hat boşalır boşalmaz sıradaki aranır (akışın bir sonraki turu beklenmez).

Redis anahtarları:
  sira:<hat>        bekleyen aramalar (liste, baştan alınır)
  sira-hatlar       sırası olan hatlar (küme)
  hat-kilit:<hat>   hat doluyken çağrı kimliği; görüşme bitince kısa süre "dinlenme" değeriyle kalır
  sirada:<imza>     aynı müşteri aynı asistanla zaten sıradaysa ikinci kez eklenmesin
"""
from __future__ import annotations

import hashlib
import json
import os
import time

AZAMI_BEKLEME_SN = int(os.environ.get("SIRA_AZAMI_SN", "600"))   # bu kadar bekleyen kişi aranmadan sıradan düşer
HAT_ARA_SN = int(os.environ.get("HAT_ARA_SN", "3"))              # iki arama arasında hattın dinlenme süresi
BASLATMA_KILIDI_SN = 120                                           # ajan bu sürede hattı devralmazsa kilit kendiliğinden kalkar
DINLENME = "dinlenme"


def hat_adi(meta: dict) -> str:
    """Dahili hat tek kuyruktur; trunk hatlarında her arayan numara ayrı kuyruktur."""
    hat = str(meta.get("hat") or "dahili")
    return "dahili" if hat == "dahili" else f"trunk:{meta.get('arayan') or ''}"


def kilit_anahtari(meta: dict) -> str:
    return "hat-kilit:" + hat_adi(meta)


def _imza(meta: dict) -> str:
    ham = f"{(meta.get('customer') or {}).get('number')}|{(meta.get('asistan') or {}).get('id')}"
    return "sirada:" + hashlib.sha256(ham.encode()).hexdigest()[:24]


async def ekle(r, meta: dict, zorla: bool = False) -> str | None:
    """Aramayı hattının sırasına ekler. Aynı müşteri aynı asistanla zaten sıradaysa eklemez, bekleyen aramanın kimliğini
    döndürür (zorla=True: bu denetim atlanır)."""
    imza = _imza(meta)
    if not await r.set(imza, meta["id"], nx=not zorla, ex=AZAMI_BEKLEME_SN + 60):
        return str(await r.get(imza) or "") or None
    hat = hat_adi(meta)
    await r.rpush("sira:" + hat, json.dumps({"t": time.time(), "meta": meta}, ensure_ascii=False))
    await r.sadd("sira-hatlar", hat)
    return None


async def hatti_birak(r, meta: dict) -> None:
    """Görüşme bitti: hat kısa bir dinlenmeden sonra sıradaki arama için açılır."""
    anahtar = kilit_anahtari(meta)
    if await r.get(anahtar) == meta.get("id"):
        if HAT_ARA_SN > 0:
            await r.set(anahtar, DINLENME, ex=HAT_ARA_SN)
        else:
            await r.delete(anahtar)


async def tur(r, gonder) -> int:
    """Boş hatların sırasındaki ilk aramayı başlatır. gonder(meta): aramayı ajana verir (hata fırlatabilir).
    Fazla beklemiş aramalar meta["sira_asimi"]=True ile gönderilir; ajan aramadan kapatır ve akışa bildirir."""
    baslayan = 0
    for hat in await r.smembers("sira-hatlar"):
        kilit, liste = "hat-kilit:" + hat, "sira:" + hat
        while True:
            if not await r.set(kilit, "siradan", nx=True, ex=BASLATMA_KILIDI_SN):
                break   # hat dolu ya da dinleniyor
            ham = await r.lpop(liste)
            if not ham:
                await r.delete(kilit)
                break
            try:
                kayit = json.loads(ham)
                meta = kayit["meta"]
            except (ValueError, KeyError, TypeError):
                await r.delete(kilit)
                continue
            await r.delete(_imza(meta))
            if time.time() - float(kayit.get("t") or 0) > AZAMI_BEKLEME_SN:
                await r.delete(kilit)
                try:
                    await gonder({**meta, "sira_asimi": True})
                except Exception:
                    pass
                continue
            await r.set(kilit, meta["id"], ex=BASLATMA_KILIDI_SN)
            try:
                await gonder(meta)
                baslayan += 1
            except Exception:
                await r.delete(kilit)
                raise
            break
    return baslayan


async def durum(r) -> dict:
    """Panel için: hat → {"sirada": bekleyen sayısı, "mesgul": hat şu an dolu mu}."""
    out = {}
    for hat in await r.smembers("sira-hatlar"):
        v = await r.get("hat-kilit:" + hat)
        out[hat] = {"sirada": int(await r.llen("sira:" + hat)), "mesgul": bool(v) and v != DINLENME}
    return out
