"""Destek talepleri: ekip panelden sorun ya da istek yazar, her hareket Telegram grubuna haber verilir.
Talepler veri/talepler.json dosyasında durur (sunucu yeniden kurulsa da kalır). Telegram ayarı destek_kur.sh ile girilir;
girilmemişse talepler yine çalışır, yalnızca bildirim gitmez."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request

import ortak
import panel

log = logging.getLogger("xre-destek")
router = APIRouter()
DOSYA = ortak.AYAR_KLASORU / "veri" / "talepler.json"
_kilit = asyncio.Lock()          # tek süreç çalışır (uvicorn, tek işçi): dosyayı aynı anda iki istek yazmasın

KONULAR = {"asistan": "Asistan konuşması", "arama": "Arama / hat / numara", "bitrix": "Bitrix / n8n akışı",
           "sms": "SMS", "panel": "Panel", "diger": "Diğer"}
DURUMLAR = {"acik": "Açık", "islemde": "İşlemde", "cozuldu": "Çözüldü"}
BASLIK_SINIRI, METIN_SINIRI, TALEP_SINIRI = 120, 4000, 5000


def _oku() -> dict:
    try:
        v = json.loads(DOSYA.read_text(encoding="utf-8"))
        if isinstance(v, dict) and isinstance(v.get("talepler"), list):
            return v
    except FileNotFoundError:
        pass
    except ValueError:
        log.error("talepler.json okunamadı; dosya bozuk olabilir")
        raise HTTPException(500, "Talep dosyası okunamadı. Yöneticiye haber verin.")
    return {"sayac": 0, "talepler": []}


def _yaz(v: dict) -> None:
    DOSYA.parent.mkdir(parents=True, exist_ok=True)
    gecici = DOSYA.with_suffix(".yeni")
    gecici.write_text(json.dumps(v, ensure_ascii=False), encoding="utf-8")
    os.replace(gecici, DOSYA)    # yarım yazılmış dosya kalmasın


def _metin(deger, sinir: int, tek_satir: bool = False) -> str:
    m = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", str(deger or "")).replace("\r\n", "\n").strip()
    if tek_satir:
        m = re.sub(r"\s+", " ", m)
    if len(m) > sinir:
        raise HTTPException(400, f"Metin en çok {sinir} karakter olabilir")
    return m


def _bul(v: dict, no: int) -> dict:
    t = next((x for x in v["talepler"] if x.get("no") == no), None)
    if not t:
        raise HTTPException(404, "Talep bulunamadı")
    return t


def _ozet(t: dict) -> dict:
    yorumlar = [h for h in t.get("hareketler", []) if h.get("tur") == "yorum"]
    return {k: t.get(k) for k in ("no", "baslik", "konu", "proje", "acil", "durum", "acan", "olusturma", "guncelleme")} | {
        "yorum": len(yorumlar), "son_yazan": (t.get("hareketler") or [{}])[-1].get("kim") or t.get("acan")}


def telegram_hazir() -> bool:
    return bool(os.environ.get("TELEGRAM_BOT_TOKEN", "").strip() and os.environ.get("DESTEK_TELEGRAM_GRUBU", "").strip())


async def _telegram(metin: str) -> None:
    """Gruba düz yazı gönderir. Hata talebi etkilemez; anahtar adresin içinde olduğu için hata metni günlüğe yazılmaz."""
    anahtar, grup = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip(), os.environ.get("DESTEK_TELEGRAM_GRUBU", "").strip()
    if not anahtar or not grup:
        return
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            y = await c.post(f"https://api.telegram.org/bot{anahtar}/sendMessage",
                             json={"chat_id": grup, "text": metin[:3900], "disable_web_page_preview": True})
        if y.status_code != 200:
            log.warning("Telegram bildirimi gitmedi (HTTP %s)", y.status_code)
    except Exception as h:
        log.warning("Telegram bildirimi gitmedi (%s)", type(h).__name__)


_gorevler: set = set()


def _bildir(metin: str) -> None:
    g = asyncio.create_task(_telegram(metin))
    _gorevler.add(g)
    g.add_done_callback(_gorevler.discard)


def _adres(request: Request, no: int) -> str:
    kok = os.environ.get("PANEL_ADRESI", "").strip().rstrip("/")
    if not kok:
        sunucu = request.headers.get("host", "")
        yerel = bool(re.match(r"^(\d+\.\d+\.\d+\.\d+|localhost)(:\d+)?$", sunucu))
        kok = f"{'http' if yerel else 'https'}://{sunucu}"
    return f"{kok}/yeni/destek?talep={no}"


def _kisalt(m: str, n: int) -> str:
    return m if len(m) <= n else m[:n].rstrip() + "…"


@router.get("/panel/api/talepler")
async def talep_listesi(_k: dict = Depends(panel.oturum)):
    v = _oku()
    sira = {"acik": 0, "islemde": 1, "cozuldu": 2}
    liste = sorted(v["talepler"], key=lambda t: t.get("guncelleme") or "", reverse=True)
    liste.sort(key=lambda t: (sira.get(t.get("durum"), 3), not t.get("acil")))
    return {"talepler": [_ozet(t) for t in liste], "sayilar": {d: sum(1 for t in v["talepler"] if t.get("durum") == d) for d in DURUMLAR},
            "konular": KONULAR, "telegram": telegram_hazir()}


@router.get("/panel/api/talepler/{no}")
async def talep_getir(no: int, _k: dict = Depends(panel.oturum)):
    return _bul(_oku(), no)


@router.post("/panel/api/talepler", status_code=201)
async def talep_ac(request: Request, k: dict = Depends(panel.oturum)):
    g = await request.json()
    if not isinstance(g, dict):
        raise HTTPException(400, "Geçersiz istek")
    baslik = _metin(g.get("baslik"), BASLIK_SINIRI, tek_satir=True)
    if len(baslik) < 3:
        raise HTTPException(400, "Başlık yazın (en az 3 karakter)")
    konu = str(g.get("konu") or "diger")
    if konu not in KONULAR:
        raise HTTPException(400, "Bilinmeyen konu")
    simdi = ortak.simdi_iso()
    async with _kilit:
        v = _oku()
        if len(v["talepler"]) >= TALEP_SINIRI:
            raise HTTPException(400, "Talep sayısı sınıra ulaştı. Yönetici eski talepleri silmeli.")
        v["sayac"] = int(v.get("sayac") or 0) + 1
        t = {"no": v["sayac"], "baslik": baslik, "aciklama": _metin(g.get("aciklama"), METIN_SINIRI), "konu": konu,
             "proje": _metin(g.get("proje"), 60, tek_satir=True), "acil": g.get("acil") is True, "durum": "acik",
             "acan": k["ad"], "olusturma": simdi, "guncelleme": simdi, "hareketler": []}
        v["talepler"].append(t)
        _yaz(v)
    _bildir("\n".join([
        f"{'🚨 ACİL talep' if t['acil'] else '🆕 Yeni talep'} #{t['no']}: {t['baslik']}",
        f"Konu: {KONULAR[konu]}" + (f" · Proje: {t['proje']}" if t["proje"] else ""),
        f"Açan: {t['acan']}"] + (["", _kisalt(t["aciklama"], 700)] if t["aciklama"] else []) + ["", _adres(request, t["no"])]))
    return t


@router.post("/panel/api/talepler/{no}/yorum")
async def talep_yorum(no: int, request: Request, k: dict = Depends(panel.oturum)):
    """Talebe yanıt yazar; istenirse aynı anda durumunu da değiştirir (ör. yanıt + "Çözüldü")."""
    g = await request.json()
    if not isinstance(g, dict):
        raise HTTPException(400, "Geçersiz istek")
    metin = _metin(g.get("metin"), METIN_SINIRI)
    durum = g.get("durum")
    if durum is not None and durum not in DURUMLAR:
        raise HTTPException(400, "Bilinmeyen durum")
    if not metin and not durum:
        raise HTTPException(400, "Yanıt yazın")
    simdi = ortak.simdi_iso()
    async with _kilit:
        v = _oku()
        t = _bul(v, no)
        degisti = bool(durum) and durum != t.get("durum")
        if not metin and not degisti:
            return t
        if metin:
            t.setdefault("hareketler", []).append({"tur": "yorum", "kim": k["ad"], "zaman": simdi, "metin": metin})
        if degisti:
            t.setdefault("hareketler", []).append({"tur": "durum", "kim": k["ad"], "zaman": simdi, "eski": t.get("durum"), "yeni": durum})
            t["durum"] = durum
        t["guncelleme"] = simdi
        _yaz(v)
    bas = {"cozuldu": "✅ Çözüldü", "islemde": "🔧 İşleme alındı", "acik": "↩️ Yeniden açıldı"}[durum] if degisti else "💬 Yanıt"
    _bildir("\n".join([f"{bas} · #{t['no']}: {t['baslik']}", f"Yazan: {k['ad']}"] + (["", _kisalt(metin, 700)] if metin else []) + ["", _adres(request, no)]))
    return t


@router.delete("/panel/api/talepler/{no}")
async def talep_sil(no: int, _k: dict = Depends(panel.yonetici)):
    async with _kilit:
        v = _oku()
        _bul(v, no)
        v["talepler"] = [t for t in v["talepler"] if t.get("no") != no]
        _yaz(v)
    return {"silindi": no}
