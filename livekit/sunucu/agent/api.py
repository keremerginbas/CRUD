"""n8n'in konuştuğu HTTP API. Vapi ile aynı adresleri taklit eder:
   POST /call  ·  GET /call  ·  GET /call/{id}  ·  GET /assistant  ·  GET /phone-number
n8n'de yalnızca adres (https://api.vapi.ai → http://SUNUCU:8080) ve anahtar değişir."""
from __future__ import annotations

import asyncio
import hashlib
import logging
import hmac
import json
import os
import re
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from livekit import api

import ortak
import panel
import destek
import sira

LK_URL = os.environ.get("LIVEKIT_URL", "http://127.0.0.1:7880")
API_ANAHTARI = os.environ["API_ANAHTARI"]
ASTERISK_ADRES = os.environ.get("ASTERISK_ADRES", "127.0.0.1:5070")
r = ortak.redis_baglan()
log = logging.getLogger("xre-api")


def lk() -> api.LiveKitAPI:
    return api.LiveKitAPI(LK_URL)  # anahtarlar LIVEKIT_API_KEY / LIVEKIT_API_SECRET ortam değişkenlerinden


async def trunklari_hazirla() -> None:
    """LiveKit ↔ Asterisk köprüsünü bir kez tanımlar (zaten varsa dokunmaz)."""
    async with lk() as l:
        giden = await l.sip.list_sip_outbound_trunk(api.ListSIPOutboundTrunkRequest())
        if not any(t.name == ortak.GIDEN_TRUNK_ADI for t in giden.items):
            await l.sip.create_sip_outbound_trunk(api.CreateSIPOutboundTrunkRequest(trunk=api.SIPOutboundTrunkInfo(
                name=ortak.GIDEN_TRUNK_ADI, address=ASTERISK_ADRES, transport=api.SIPTransport.SIP_TRANSPORT_UDP, numbers=["xre-ai"])))
        gelen = await l.sip.list_sip_inbound_trunk(api.ListSIPInboundTrunkRequest())
        g = next((t for t in gelen.items if t.name == ortak.GELEN_TRUNK_ADI), None)
        if not g:
            g = await l.sip.create_sip_inbound_trunk(api.CreateSIPInboundTrunkRequest(trunk=api.SIPInboundTrunkInfo(
                name=ortak.GELEN_TRUNK_ADI, allowed_addresses=os.environ.get("ASTERISK_IPLERI", "127.0.0.1").split(","))))
        kurallar = await l.sip.list_sip_dispatch_rule(api.ListSIPDispatchRuleRequest())
        if not any(k.name == "gelen-aramalar" for k in kurallar.items):
            await l.sip.create_sip_dispatch_rule(api.CreateSIPDispatchRuleRequest(
                name="gelen-aramalar", trunk_ids=[g.sip_trunk_id],
                rule=api.SIPDispatchRule(dispatch_rule_individual=api.SIPDispatchRuleIndividual(room_prefix="gelen-")),
                room_config=api.RoomConfiguration(agents=[api.RoomAgentDispatch(agent_name=ortak.AJAN_ADI)])))


@asynccontextmanager
async def yasam(_app: FastAPI):
    for i in range(30):
        try:
            await trunklari_hazirla()
            break
        except Exception as e:  # livekit henüz açılmamış olabilir
            print(f"LiveKit bekleniyor ({i + 1}/30): {e}", flush=True)
            time.sleep(2)
    sifre = panel.ilk_yonetici()
    if sifre:
        print(f"PANEL İLK GİRİŞ → kullanıcı: yonetici  şifre: {sifre}  (girişten sonra değiştirin)", flush=True)
    dongu = asyncio.create_task(_sira_dongusu())
    yield
    dongu.cancel()


async def _ajana_ver(meta: dict) -> None:
    try:
        async with lk() as l:
            await l.agent_dispatch.create_dispatch(api.CreateAgentDispatchRequest(
                agent_name=ortak.AJAN_ADI, room=f"cagri-{meta['id']}", metadata=json.dumps(meta, ensure_ascii=False)))
    except Exception as e:
        log.error("arama ajana verilemedi (%s): %s", meta.get("id"), e)
        await ortak.cagri_guncelle(r, meta["id"], status="ended", endedReason="call.start.error-livekit", endedAt=ortak.simdi_iso())
        raise


_sira_kilidi = asyncio.Lock()


async def sira_turu() -> None:
    """Boş hatların sırasındaki aramaları başlatır. Hata olursa bir sonraki tur yeniden dener."""
    async with _sira_kilidi:
        try:
            await sira.tur(r, _ajana_ver)
        except Exception as e:
            log.warning("sıra turu yarıda kaldı: %s", e)


async def _sira_dongusu() -> None:
    while True:
        await asyncio.sleep(1)
        await sira_turu()


app = FastAPI(title="XRE Arama API", lifespan=yasam, docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(panel.router)
app.include_router(destek.router)


# EK_API_ANAHTARLARI: virgülle ayrılmış ek anahtarlar. n8n'deki mevcut "Vapi" kimlik bilgisi değiştirilmeden
# çalışsın diye eski Vapi anahtarı buraya yazılabilir (n8n_baglan.sh).
ANAHTARLAR = [API_ANAHTARI] + [k.strip() for k in os.environ.get("EK_API_ANAHTARLARI", "").split(",") if len(k.strip()) >= 16]


async def yetki(request: Request, authorization: str = Header(default="")) -> None:
    gelen = re.sub(r"^bearer\s+", "", authorization.strip(), flags=re.I).strip().strip("\"'")
    if any(hmac.compare_digest(gelen.encode(), k.encode()) for k in ANAHTARLAR):
        return
    # Reddedilen anahtar 15 dakika saklanır: n8n farklı bir anahtar gönderiyorsa yönetici onu
    # n8n_anahtar_ekle.sh ile (maskeli hâlini görüp onaylayarak) tanıtabilir.
    if 16 <= len(gelen) <= 200:
        try:
            ozet = hashlib.sha256(gelen.encode()).hexdigest()[:16]
            await r.set(f"red-anahtar:{ozet}", json.dumps({"anahtar": gelen, "ip": panel._istemci_ip(request), "yol": request.url.path, "zaman": ortak.simdi_iso()}), ex=900)
        except Exception:
            pass
    raise HTTPException(401, "Geçersiz API anahtarı")


def disari(c: dict) -> dict:
    return {k: v for k, v in c.items() if not k.startswith("_")}


@app.get("/saglik")
async def saglik():
    return {"durum": "ok"}


@app.post("/tekil", dependencies=[Depends(yetki)])
async def tekil(govde: dict):
    """n8n akışları için "bunu ilk ben mi yapıyorum?" sorusu. Bitrix aynı lead için akışı aynı anda iki kez tetiklediğinde
    iki çalışma birbirini göremiyor (n8n'in kalıcı verisi çalışma bitince yazılır) ve SMS iki kez gidiyordu.
    Aynı anahtarla gelen ilk istek {"ilk": true}, süre dolana kadar sonrakiler {"ilk": false} alır."""
    anahtar = str(govde.get("anahtar") or "").strip()
    if not anahtar:
        raise HTTPException(400, "anahtar gerekli")
    try:
        sure = max(5, min(int(govde.get("sure_sn") or 600), 86400))
    except (TypeError, ValueError):
        sure = 600
    ilk = await r.set("tekil:" + hashlib.sha256(anahtar.encode()).hexdigest()[:32], ortak.simdi_iso(), nx=True, ex=sure)
    return {"ilk": bool(ilk)}


@app.post("/panel/api/dene", status_code=201)
async def panelden_dene(govde: dict, _k: dict = Depends(panel.oturum)):
    """Panelin "Dene" düğmesi: seçilen asistanı verilen numaraya aratır."""
    return await arama_baslat({"assistantId": govde.get("asistan"), "phoneNumberId": govde.get("hat") or "",
                               "customer": {"number": govde.get("numara"), "name": govde.get("ad") or ""},
                               "assistantOverrides": {"variableValues": govde.get("degiskenler") or {}}})


@app.post("/call", dependencies=[Depends(yetki)], status_code=201)
async def arama_baslat(govde: dict):
    asistan = ortak.asistan_bul(govde.get("assistantId") or (govde.get("assistant") or {}).get("name"))
    if not asistan:
        raise HTTPException(400, f"Asistan bulunamadı: {govde.get('assistantId')}")
    musteri = govde.get("customer") or {}
    numara = ortak.e164(musteri.get("number"))
    if not numara.startswith("+") or len(numara) < 10:
        raise HTTPException(400, f"Geçersiz müşteri numarası: {musteri.get('number')}")
    hat = ortak.numara_bul(govde.get("phoneNumberId"))
    if not hat:
        raise HTTPException(400, f"Arayan numara tanımlı değil: {govde.get('phoneNumberId')}")
    ov = govde.get("assistantOverrides") or {}
    if ov.get("firstMessage"):
        asistan = {**asistan, "ilk_mesaj": ov["firstMessage"]}
    if isinstance(ov.get("firstMessageInterruptionsEnabled"), bool):
        asistan = {**asistan, "ilk_mesaj_kesilebilir": ov["firstMessageInterruptionsEnabled"]}
    if (ov.get("voice") or {}).get("voiceId"):  # Vapi'deki gibi: tek arama için ses değiştirme
        asistan = {**asistan, "ses_id": ov["voice"]["voiceId"]}
    if (ov.get("model") or {}).get("model"):
        asistan = {**asistan, "model": ov["model"]["model"]}
    if ov.get("firstMessage"):  # akış açılışı kendisi gönderdiyse isimli açılış kullanılmaz
        asistan = {k: v for k, v in asistan.items() if k != "ilk_mesaj_isimli"}
    degiskenler = dict(ov.get("variableValues") or {})
    musteri_adi = str(musteri.get("name") or degiskenler.get("musteri_adi") or "").strip()
    if "hitap" not in degiskenler:  # "Ahmet Bey" / "Ayşe Hanım"; ad tanınmıyorsa boş kalır
        degiskenler["hitap"] = ortak.hitap_bul(musteri_adi)
    cid = str(uuid.uuid4())
    # Çift tetiklenen akışlar (aynı müşteri, aynı asistan, aynı hat, saniyeler içinde iki istek) müşteriyi iki kez aratıyordu:
    # 25 saniye içindeki ikinci istek yeni arama başlatmaz, ilk aramanın kaydını döndürür.
    kilit = "cift-arama:" + hashlib.sha256(f"{numara}|{asistan.get('id')}|{hat.get('numara')}".encode()).hexdigest()[:24]
    if not await r.set(kilit, cid, nx=True, ex=25):
        onceki = await ortak.cagri_oku(r, str(await r.get(kilit) or ""))
        if onceki:
            log.warning("çift arama isteği yok sayıldı: %s zaten aranıyor (%s)", numara[:6] + "…", onceki.get("id"))
            return disari(onceki)
    cagri = {
        "id": cid, "type": "outboundPhoneCall", "status": "queued", "createdAt": ortak.simdi_iso(),
        "assistantId": govde.get("assistantId"), "phoneNumberId": govde.get("phoneNumberId") or hat.get("vapi_id") or hat.get("id"),
        "customer": {"number": numara, **({"name": musteri["name"]} if musteri.get("name") else {})},
        "phoneNumber": {"number": ortak.e164(hat.get("numara"))},
        "metadata": govde.get("metadata") or {}, "name": govde.get("name"), "asistanAdi": asistan.get("ad"),
        "degiskenler": degiskenler,   # panelde müşteri kartına (Bitrix) bağlantı için lead numarası buradan okunur
    }
    meta = {**cagri, "asistan": asistan, "variableValues": degiskenler,
            # Aranan numara her iki hatta da 0XXXXXXXXXX biçiminde gider (gerçek hatta denendi: trunk'ta 90XXX… biçimi
            # 25 sn sonra "500, cause=127" veriyor, 0XXX… biçimi bağlanıyor). Dahili hatta başına NetSantral ön eki eklenir.
            "aranacak": ("" if (hat.get("hat") or "dahili") == "trunk" else str(hat.get("on_ek") or "")) + ortak.santral_numarasi(numara),
            "hat": hat.get("hat") or "dahili",
            # NetSantral numaraları başında 0 olmadan gösteriyor (5337437116); trunk'ta arayan numara bu biçimde gönderilir
            "arayan": str(hat.get("arayan") or ortak.santral_numarasi(hat.get("numara")).lstrip("0"))}
    # Arama hattının sırasına girer; hat boşsa hemen, doluysa önündekiler bitince aranır (sira.py).
    # Aynı müşteri aynı asistanla zaten sıradaysa ikinci kez eklenmez, bekleyen aramanın kaydı döner.
    await ortak.cagri_yaz(r, cagri)   # kayıt sıraya girmeden önce yazılır: sıra döngüsü aramayı hemen başlatabilir
    bekleyen = await sira.ekle(r, meta)
    if bekleyen:
        onceki = await ortak.cagri_oku(r, bekleyen)
        if onceki:
            await r.delete(f"cagri:{cid}")
            await r.zrem("cagrilar", cid)
            log.warning("çift arama isteği yok sayıldı: %s zaten sırada (%s)", numara[:6] + "…", bekleyen)
            return disari(onceki)
        await sira.ekle(r, meta, zorla=True)
    await ortak.son_giden_yaz(r, hat.get("numara"), numara, musteri_adi, str(degiskenler.get("hitap") or ""))
    await sira_turu()
    return disari(cagri)


def _zaman(deger: str | None, ad: str) -> float | None:
    if not deger:
        return None
    try:
        return datetime.fromisoformat(deger.replace("Z", "+00:00")).timestamp()
    except ValueError:
        raise HTTPException(400, f"{ad} ISO tarih olmalı")


@app.get("/call", dependencies=[Depends(yetki)])
async def aramalar(createdAtGt: str | None = None, createdAtGe: str | None = None, createdAtLt: str | None = None, createdAtLe: str | None = None,
                   assistantId: str | None = None, phoneNumberId: str | None = None, limit: int = 100):
    """Vapi'nin GET /call süzgeçleri: oluşturulma zamanı aralığı, asistan, numara. En yeni önce."""
    alt = _zaman(createdAtGt, "createdAtGt") or _zaman(createdAtGe, "createdAtGe") or 0.0
    ust = _zaman(createdAtLt, "createdAtLt") or _zaman(createdAtLe, "createdAtLe")
    asistan = ortak.asistan_bul(assistantId) if assistantId else None
    asistan_idleri = {assistantId, (asistan or {}).get("id"), (asistan or {}).get("vapi_id")} - {None, ""}
    limit = max(1, min(limit, 1000))
    idler = await r.zrevrangebyscore("cagrilar", ust if ust is not None else "+inf", alt, start=0, num=5000, withscores=True)
    out = []
    for i in range(0, len(idler), 200):
        parca = idler[i:i + 200]
        for (cid, puan), ham in zip(parca, await r.mget([f"cagri:{c}" for c, _ in parca])):
            try:
                c = json.loads(ham) if ham else None
            except ValueError:
                c = None
            if not isinstance(c, dict):
                continue
            if asistan_idleri and c.get("assistantId") not in asistan_idleri:
                continue
            if phoneNumberId and c.get("phoneNumberId") != phoneNumberId:
                continue
            # 30 dakikadan eski "bitmemiş" kayıt hattı sonsuza dek meşgul göstermesin
            if c.get("status") != "ended" and time.time() - puan > 1800:
                c["status"], c["endedReason"] = "ended", "call.in-progress.error-zaman-asimi"
            out.append(disari(c))
            if len(out) >= limit:
                return out
    return out


@app.get("/call/{cid}", dependencies=[Depends(yetki)])
async def arama(cid: str):
    c = await ortak.cagri_oku(r, cid)
    if not c:
        raise HTTPException(404, "Çağrı bulunamadı")
    return disari(c)


@app.get("/rapor/gunluk", dependencies=[Depends(yetki)])
async def gunluk_rapor(gun: str = ""):
    """Akşam raporu: seçili projelerde o gün (Türkiye saatiyle; verilmezse bugün) kaç arama yapıldı, kaç numara arandı,
    kaç kişiye ulaşıldı, kaç randevu alındı, kaç dakika konuşuldu. `metin` Telegram'a olduğu gibi gönderilebilir."""
    from datetime import timedelta

    bas = panel._gun_coz(gun) or datetime.now(ortak.TR).replace(hour=0, minute=0, second=0, microsecond=0)
    idler = await r.zrangebyscore("cagrilar", bas.timestamp(), (bas + timedelta(days=1)).timestamp(), withscores=True)
    kayitlar = await panel._kayitlari_oku(r, [cid for cid, _ in idler])
    return panel.gunluk_rapor([(t, c) for (_cid, t), c in zip(idler, kayitlar)], ortak.asistanlari_oku(), bas.strftime("%Y-%m-%d"))


@app.get("/assistant", dependencies=[Depends(yetki)])
async def asistanlar():
    return [{"id": a.get("vapi_id") or a["id"], "name": a.get("ad")} for a in ortak.asistanlari_oku()]


@app.get("/phone-number", dependencies=[Depends(yetki)])
async def numaralar():
    return [{"id": n.get("vapi_id") or n.get("id"), "number": ortak.e164(n.get("numara")), "name": n.get("ad", "")} for n in ortak.numaralari_oku()]
