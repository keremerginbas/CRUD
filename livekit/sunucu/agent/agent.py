"""XRE sesli asistan (LiveKit Agents). Giden ve gelen telefon görüşmelerini yürütür,
bitince n8n'e Vapi ile aynı biçimde "end-of-call-report" gönderir."""
from __future__ import annotations

import asyncio
import json
import re
import logging
import os
from datetime import datetime
import time
import uuid

import httpx
from google.protobuf.duration_pb2 import Duration
from livekit import api, rtc
from livekit.agents import Agent, AgentSession, JobContext, RunContext, StopResponse, WorkerOptions, cli, function_tool, room_io
from livekit.agents.voice.events import CloseEvent, CloseReason
from livekit.plugins import deepgram, elevenlabs, openai, silero, soniox
from livekit.agents import tokenize, tts as lk_tts

import kendi_ses

import ortak
import sira

log = logging.getLogger("xre-ajan")
def model_secenekleri(a: dict) -> dict:
    """Modele özel ayarlar. asistan_kontrol.sh her modeli gerçek istekle sınar ve çalışan en hızlı ayarı
    model_ayari olarak kaydeder (düşünen modeller sıcaklık kabul etmez, düşünme düzeyi ister).
    Kayıt yoksa ya da model sonradan değiştirildiyse eski davranış: yalnızca sıcaklık gönderilir."""
    ayar = a.get("model_ayari") if isinstance(a.get("model_ayari"), dict) else {}
    if ayar.get("model") != a.get("model", "gpt-4.1"):
        return {"temperature": float(a.get("sicaklik", 0.4))}
    out: dict = {}
    if ayar.get("sicaklik"):
        out["temperature"] = float(a.get("sicaklik", 0.4))
    if ayar.get("dusunme"):
        out["reasoning_effort"] = ayar["dusunme"]
    return out


KURU_MOD = os.environ.get("KURU_MOD") == "1"  # yalnızca hat/altyapı testi: yapay zekâ çalışmaz
MUSTERI = "musteri"

KAPATMA_NOTU = """

# GÖRÜŞMEYİ KAPATMA (teknik kural)
Görüşmeyi bitireceğin zaman kapanış/vedalaşma cümleni kendin SÖYLEME; end_call aracını çağır ve cümleyi
aracın kapanis_cumlesi alanına yaz. Sistem o cümleyi müşteriye seslendirir ve telefonu kapatır.
Yalnızca görüşme gerçekten bittiğinde çağır: müşteri vedalaştığında ya da prompt görüşmeyi kapatmanı söylediğinde.
Sorduğun bir soruya müşterinin cevabı anlamsızsa, konuyla ilgisizse ya da tek kelimelik belirsiz bir şeyse
(telefonda ses yanlış anlaşılmış olabilir) görüşmeyi KAPATMA; "Pardon, tam duyamadım, tekrar eder misiniz?" de.

# ARKA PLAN SESLERİ (teknik kural)
Müşterinin yanında televizyon, radyo ya da başka insanlar konuşuyor olabilir ve bunlar sana müşterinin sözü gibi gelebilir.
Konuşmayla ilgisi olmayan, sana hitap etmeyen, yarım ya da anlamsız cümlelere cevap verme ve konu değiştirme;
kaldığın yerden devam et ya da son sorunu kısaca tekrarla."""


ACILIS_NOTU = """

# AÇILIŞ CÜMLESİ (teknik kural)
Açılış cümlen görüşmenin başında sistem tarafından söylenir: "{ilk}"
Konuşma geçmişinde bu cümle TAM görünüyorsa tekrar etme, müşterinin cevabına göre devam et.
Yarıda kesilmiş görünüyorsa (müşteri araya girdiyse) müşteri teklifi duymamıştır: söylediğine çok kısa cevap ver,
sonra açılış cümlesindeki teklifi baştan, eksiksiz söyle. Teklifi duymamış müşteriye isim ya da başka soru sorma."""


# Hat gürültüsünden (çalma tonu, kapanış sesi, yankı) ses tanımanın ürettiği, gerçekte söylenmemiş kalıplar.
# Gerçek aramalarda defalarca görüldü: müşteri hiçbir şey demeden kapattığı hâlde dökümde bu sözler çıkıyor.
_HAYALET = {"sınırı yoktur", "yoktur", "gitmiştir", "umarım", "umarım iyisinizdir", "iyisinizdir", "ıyisinizdir", "ederiz", "teşekkür ederiz", "merhaba ederiz", "zamankinden dur"}


ANLASILMADI_CUMLESI = "Sizi tam duyamadım, tekrar eder misiniz?"
ANLASILMADI_ALT_GUVEN = 0.25   # bunun altı arka plan sesi sayılır, tekrar istenmez


def hayalet_mi(metin: str) -> bool:
    return re.sub(r"[^a-zçğıöşü ]", "", str(metin or "").replace("İ", "i").replace("I", "ı").lower()).strip() in _HAYALET


def _anahtarlari_kirp(v):
    """Vapi'den gelen bazı şemalarda alan adlarının sonunda boşluk var ("appointment_date ", "arama_sonucu  ").
    n8n akışlarının çoğu alanı boşluksuz adıyla okuduğu için randevu tarihi boş görünüyor, randevu işlenmiyordu.
    Boşluksuz ad EKLENİR, boşluklu özgün ad da durur: alanı boşluklu adıyla okuyan bir akış varsa o da çalışmaya devam eder."""
    if isinstance(v, dict):
        out = {k: _anahtarlari_kirp(x) for k, x in v.items()}
        for k in list(out):
            if isinstance(k, str) and k != k.strip() and k.strip() not in out:
                out[k.strip()] = out[k]
        return out
    if isinstance(v, list):
        return [_anahtarlari_kirp(x) for x in v]
    return v


def _sonucu_duzle(sd):
    """Analiz sonucu şemadaki üst başlığın içinde durur ({"biga_sonuc": {"sonuc": ...}}). Bazı n8n akışları (EFAS, Biga,
    Ankaport Hisse) alanları doğrudan en üstte arar (Vapi'de öyle geliyordu); bulamayınca "randevu" ya da "olumsuz" sonucunu
    hiç görmüyordu. İçteki alanlar en üste de KOPYALANIR; üst başlıklar yerinde durur, onları okuyan akışlar etkilenmez."""
    if not isinstance(sd, dict):
        return sd
    ek = {}
    for v in sd.values():
        if isinstance(v, dict):
            for k, x in v.items():
                if k not in sd and k not in ek:
                    ek[k] = x
    return {**ek, **sd}


def _randevu_tarihi_tamamla(sd, simdi=None):
    """Asistan gün ve saat sormadan randevu açıyorsa (YAML: tarihsiz_randevu: true) analiz "randevu" der ama tarih boş kalır.
    Bazı n8n akışları tarihi boş olan randevuyu randevu saymaz; o yüzden boş tarih aramanın yapıldığı an ile doldurulur
    (Türkiye saati, YYYY-AA-GGTSS:DD:SS+03:00). Müşterinin kendi söylediği tarih varsa ona dokunulmaz."""
    from datetime import datetime

    an = (simdi or datetime.now(ortak.TR)).strftime("%Y-%m-%dT%H:%M:%S+03:00")

    def gez(d):
        if not isinstance(d, dict):
            return
        kirpik = {k.strip(): k for k in d if isinstance(k, str)}   # alan adlarının sonunda boşluk olabilir
        if "arama_sonucu" in kirpik and str(d[kirpik["arama_sonucu"]] or "").strip().lower() == "randevu":
            for k in [k for k in d if isinstance(k, str) and k.strip() == "appointment_date"] or ["appointment_date"]:
                if not str(d.get(k) or "").strip():
                    d[k] = an
        for v in d.values():
            gez(v)

    gez(sd)
    return sd


def SESSIZLIK_CUMLESI(a: dict) -> str:
    return str(a.get("sessizlik_cumlesi") or "Sesiniz bana ulaşmıyor, beni duyabiliyor musunuz?")


async def _kareler(pcm: bytes, hz: int, kanal: int):
    """Saklı sesi 20 milisaniyelik parçalar hâlinde verir."""
    adim = (hz // 50) * 2 * kanal
    for i in range(0, len(pcm) - len(pcm) % (2 * kanal), adim):
        p = pcm[i:i + adim]
        p = p[:len(p) - len(p) % (2 * kanal)]
        if p:
            yield rtc.AudioFrame(data=p, sample_rate=hz, num_channels=kanal, samples_per_channel=len(p) // (2 * kanal))


def _kelimeler(metin: str) -> list[str]:
    t = re.sub(r"['’`]", "", str(metin or "").replace("İ", "i").replace("I", "ı").lower())  # "Biga'daki" tek kelime
    return re.sub(r"[^a-zçğıöşü ]", " ", t).split()


def yanki_mi(musteri: str, asistan_sozleri: list[str]) -> bool:
    """Müşterinin telefonu hoparlördeyken asistanın kendi sesi hattan geri döner ve müşteri sözü gibi yazıya çevrilir.
    Asistanın az önce söylediği cümleyle büyük oranda aynı olan uzun söz yankıdır; cevap verilmez."""
    k = _kelimeler(musteri)
    if len(k) < 6:  # kısa sözler ("Biga'daki arsa mı?") müşterinin gerçek sorusu olabilir
        return False
    for soz in asistan_sozleri:
        a = set(_kelimeler(soz))
        ortak = sum(1 for w in k if w in a)
        if ortak >= 4 and ortak / len(k) >= 0.5:
            return True
    return False


class Asistan(Agent):
    """ilk_mesaj_modu = musteri_bekle ise: müşterinin ilk sözünden ("alo") sonra açılış cümlesini
    modele sormadan, olduğu gibi söyler."""

    def __init__(self, *, gorusme: "Gorusme", ilk_mesaj: str, **kw):
        super().__init__(**kw)
        self._g = gorusme
        self._ilk = ilk_mesaj

    async def on_user_turn_completed(self, turn_ctx, new_message) -> None:
        g = self._g
        # Ses tanımanın emin olmadığı kısa sözler çoğunlukla arka plan sesidir (televizyon, yandaki kişi): yok say
        guven = getattr(new_message, "transcript_confidence", None)
        metin = (getattr(new_message, "text_content", "") or "").strip()
        if guven is not None and guven < g.guven_esigi and len(metin.split()) <= 4:
            # Açılışı bekliyorsak müşteri telefonu açıp bir şey söylemiştir ("Efendim", "Alo" çoğu kez düşük güvenle
            # yazıya dökülüyor): sözü yok sayıp 8 sn susmak yerine açılışı söyle.
            if g.acilis_bekliyor and self._ilk and g.bekle_modu and not hayalet_mi(metin):
                log.info("düşük güvenli söz (%.2f) açılışı başlattı: %s", guven, metin)
                g.acilis_soyle(self._ilk)
                raise StopResponse()
            # Asistan susmuş dinlerken gelen, yarı anlaşılmış kısa söz çoğunlukla müşterinin gerçek cevabıdır
            # ("ilgilenirim" → "Yarın" diye dökülüp kayboluyordu). Yanlış dökümü modele vermeden tekrarını iste.
            konusuyor = getattr(g.session, "agent_state", "") == "speaking"
            if guven >= ANLASILMADI_ALT_GUVEN and not g.acilis_bekliyor and not konusuyor and g.anlasilmadi < 2:
                g.anlasilmadi += 1
                log.info("düşük güvenli söz (%.2f) için tekrar istendi: %s", guven, metin)
                try:
                    g.soyle(ANLASILMADI_CUMLESI, allow_interruptions=True)
                except Exception as e:
                    log.warning("tekrar isteme cümlesi söylenemedi: %s", e)
                raise StopResponse()
            log.info("düşük güvenli söz yok sayıldı (%.2f): %s", guven, metin)
            raise StopResponse()
        if hayalet_mi(metin):
            log.info("hat gürültüsü sayılan söz yok sayıldı: %s", metin)
            raise StopResponse()
        try:
            son_sozler = [getattr(i, "text_content", "") or "" for i in list(getattr(turn_ctx, "items", []))[-6:]
                          if getattr(i, "role", "") == "assistant"][-2:] + [self._ilk or ""]
        except Exception:
            son_sozler = [self._ilk or ""]
        if yanki_mi(metin, son_sozler):
            log.info("asistanın kendi sesinin yankısı yok sayıldı: %s", metin)
            raise StopResponse()
        if g.acilis_bekliyor and self._ilk and g.bekle_modu:
            g.acilis_soyle(self._ilk)
            raise StopResponse()
        # Açılış cümlesi müşterinin "alo / efendim" demesiyle ya da yanındakine söylediği kısa bir sözle kesildiyse:
        # sus, dinle, sonra açılışı baştan söyle. (Yoksa model açılışı söylenmiş sayıp teklifi hiç duymamış müşteriye
        # doğrudan "yarın mı arasın, hafta sonu mu?" diye soruyordu.)
        h = g.acilis_handle
        if h is not None and h.interrupted and g.acilis_tekrar < 2 and _acilisi_duymadi(getattr(new_message, "text_content", "") or ""):
            g.acilis_tekrar += 1
            g.acilis_handle = g.soyle(self._ilk, allow_interruptions=g.acilis_kesilebilir)
            raise StopResponse()
        g.acilis_handle = None  # müşteri gerçek bir şey söyledi; bundan sonrası modelin işi


_SELAM = {"alo", "efendim", "buyurun", "buyrun", "buyur", "evet", "merhaba", "merhabalar", "selam", "tamam", "dinliyorum",
          "söyleyin", "soyleyin", "hı", "hıhı", "he", "pardon", "ne", "nasıl", "anlamadım", "duyamadım", "kimsiniz", "kim", "o"}


def _selamlama(metin: str) -> bool:
    """Kısa, içeriksiz karşılama mı? ("Alo", "Efendim?", "Alo buyurun" ...)"""
    k = [w for w in "".join(c if c.isalpha() or c.isspace() else " " for c in metin.lower().replace("I", "ı")).split() if w]
    return 0 < len(k) <= 3 and all(w in _SELAM for w in k)


# Açılış kesildiğinde müşterinin sözü bunlardan birini içeriyorsa gerçek bir cevaptır; açılış baştan söylenmez, model cevap verir.
_ANLAMLI = {"hayır", "hayir", "olur", "olmaz", "istemiyorum", "istemem", "ilgilenmiyorum", "yok", "arasın", "arayın", "ara", "aramayın", "arama",
            "müsaitim", "müsait", "değilim", "meşgulüm", "nerede", "nereden", "nerden", "neresi", "kaç", "fiyat", "fiyatı", "neden", "niye", "kapat", "nerelisin", "nerelisiniz", "yarın", "bugün", "sonra"}


def _acilisi_duymadi(metin: str) -> bool:
    """Açılışı kesen söz kısa ve içeriksizse ("alo", "efendim", "annem", "maşallah efendim") müşteri teklifi duymamıştır."""
    if _selamlama(metin):
        return True
    k = _kelimeler(metin)
    return 0 < len(k) <= 3 and not any(w in _ANLAMLI for w in k)


class Gorusme:
    def __init__(self, ctx: JobContext, meta: dict):
        self.ctx = ctx
        self.meta = meta
        self.r = ortak.redis_baglan()
        self.id = meta.get("id") or str(uuid.uuid4())
        self.tur = meta.get("type") or "inboundPhoneCall"
        self.asistan: dict = meta.get("asistan") or {}
        self.degiskenler: dict = dict(meta.get("variableValues") or {})
        self.musteri_no = meta.get("customer", {}).get("number", "")
        self.hat_no = meta.get("phoneNumber", {}).get("number", "")
        self.baslangic: float | None = None
        self.bitis_nedeni = ""
        self.asistan_kapatti = False
        self.session: AgentSession | None = None
        self.rapor_gitti = False
        self.hatti_birak = None   # giden aramada hattı serbest bırakan işlev (hatti_bekle kurar)
        self.acilis_bekliyor = False
        self.acilis_kesilebilir = True
        self.bekle_modu = False
        self.guven_esigi = 0.45
        self.acilis_handle = None
        self.kendi_tts = None
        self.hazir_ses: dict = {}   # metin -> (pcm, hz, kanal): önbellekten gelen hazır sesler
        self.acilis_tekrar = 0
        self.anlasilmadi = 0        # düşük güvenli söz için kaç kez "tekrar eder misiniz" dendi
        self.gecikme: dict[str, list[float]] = {"soz_bitti": [], "yaziya_cevirme": [], "model": [], "ses": []}

    def gecikme_ozeti(self) -> dict:
        """Ortalama gecikmeler (saniye). cevap ≈ müşteri sustuktan sonra asistanın sesi duyulana kadar geçen süre."""
        ort = {k: round(sum(v) / len(v), 2) for k, v in self.gecikme.items() if v}
        # Gerçek cevap süresi: müşteri sustuktan asistanın sesi başlayana kadar (LiveKit'in kendi ölçümü)
        e2e = []
        if self.session:
            for it in self.session.history.items:
                v = (getattr(it, "metrics", None) or {}).get("e2e_latency") if getattr(it, "type", "") == "message" else None
                if v:
                    e2e.append(v)
        if e2e:
            ort["cevap"] = round(sum(e2e) / len(e2e), 2)
            ort["cevap_en_uzun"] = round(max(e2e), 2)
        ort["model_adi"] = self.asistan.get("model", "gpt-4.1")
        # Tur tur ayrıntı: hangi cevapta süre nereye gitti
        turlar, onceki = [], {}
        if self.session:
            for it in self.session.history.items:
                if getattr(it, "type", "") != "message":
                    continue
                m = dict(getattr(it, "metrics", None) or {})
                if it.role == "user":
                    onceki = m
                elif it.role == "assistant" and m.get("e2e_latency"):
                    y = lambda v: round(v, 2) if isinstance(v, (int, float)) else None  # noqa: E731
                    turlar.append({"cevap": y(m.get("e2e_latency")), "soz_bitti": y(onceki.get("end_of_turn_delay")),
                                   "yazi": y(onceki.get("transcription_delay")), "model_ilk": y(m.get("llm_node_ttft")),
                                   "model_cumle": y(m.get("llm_node_ttfs")), "ses": y(m.get("tts_node_ttfb")),
                                   "calma": y(m.get("playback_latency")), "metin": (it.text_content or "")[:40]})
        ort["turlar"] = turlar
        return ort

    # ---------- sabit cümlelerin ses önbelleği ----------
    # Açılış cümlesi her aramada aynıdır ve aramaların çoğu açılıştan hemen sonra biter; seslendirme ücretinin büyük
    # kısmı bu tek cümleye gidiyordu. Aynı cümle bir gün içinde üçüncü kez gerektiğinde sesi bir kez üretilip Redis'te
    # saklanır, sonraki aramalarda ücret ödenmeden oradan çalınır. İsimli açılışlar tekrar etmediği için saklanmaz.
    def _ses_anahtari(self, metin: str) -> str:
        import hashlib
        a = self.asistan
        if a.get("ses_saglayici") == "kendi":       # kendi sesimizle üretilen kayıt ElevenLabs kaydıyla karışmasın
            return "kendi-" + hashlib.sha256(f"{a.get('ses_adi') or 'sicak-sabit-hizli'}|{metin}".encode()).hexdigest()[:32]
        ayar = "|".join(str(x) for x in (a.get("ses_id") or os.environ.get("ELEVEN_VOICE_ID", ""), a.get("ses_modeli", "eleven_flash_v2_5"),
                                         a.get("ses_kodlama", "pcm_24000"), a.get("ses_kararlilik", 0.5), a.get("ses_benzerlik", 0.75), a.get("ses_hizi", 1.0), a.get("dil", "tr")))
        return hashlib.sha256((ayar + "|" + metin).encode()).hexdigest()[:32]

    async def ses_onbellegi_hazirla(self, metinler: list[str]) -> None:
        """Arama başında çağrılır: saklı sesleri belleğe alır, saklı olmayan ama sık geçen cümleleri arka planda üretir."""
        if os.environ.get("SES_ONBELLEK", "1") == "0" or self.asistan.get("ses_onbellek") is False:
            return
        import base64
        for metin in {m for m in metinler if m and 8 <= len(m) <= 600}:
            k = self._ses_anahtari(metin)
            try:
                v = await self.r.get(f"ses-onbellek:{k}")
                if v:
                    d = json.loads(v)
                    pcm = base64.b64decode(d["pcm"])
                    if len(pcm) >= d["hz"] * 2 * d["kanal"] * 0.5:      # yarım saniyeden kısa kayıt bozuktur
                        self.hazir_ses[metin] = (pcm, int(d["hz"]), int(d["kanal"]))
                        continue
                kez = await self.r.incr(f"ses-sayac:{k}")
                if kez == 1:
                    await self.r.expire(f"ses-sayac:{k}", 86400)
                if kez >= 3 and await self.r.set(f"ses-uretiliyor:{k}", "1", nx=True, ex=120):
                    t = asyncio.create_task(self._ses_uret_sakla(metin, k))
                    # Dikkat: kapanış geri çağrısına 'neden' metni verilir; lambda bunu yutmazsa t'nin yerine geçer,
                    # _iptal patlar ve aynı anda çalışan rapor_gonder yarıda kalır (arama "görüşmede" takılı kalıyordu).
                    self.ctx.add_shutdown_callback(lambda *_a, t=t: _iptal(t))
            except Exception as e:
                log.warning("ses önbelleği okunamadı: %s", e)

    async def _ses_uret_sakla(self, metin: str, k: str) -> None:
        import base64
        try:
            await asyncio.sleep(1.5)                                   # açılışın canlı seslendirmesiyle yarışmasın
            # Kendi sesimiz seçiliyse kaydı yalnızca kendi sunucumuz üretir: yedeğe (ElevenLabs) düşen bir üretim
            # saklanırsa açılış her aramada başka sesle çalınır.
            kare = await (self.kendi_tts or self.session.tts).synthesize(metin).collect()
            pcm = bytes(kare.data)
            if len(pcm) < kare.sample_rate * 2 * kare.num_channels * 0.5:
                return
            await self.r.set(f"ses-onbellek:{k}", json.dumps({"hz": kare.sample_rate, "kanal": kare.num_channels, "pcm": base64.b64encode(pcm).decode()}), ex=30 * 86400)
            log.info("ses önbelleğe alındı (%.1f sn): %s", len(pcm) / (kare.sample_rate * 2 * kare.num_channels), metin[:50])
        except asyncio.CancelledError:
            pass
        except Exception as e:
            log.warning("ses önbelleğe alınamadı: %s", e)

    def soyle(self, metin: str, **kw):
        """session.say ile aynı; cümlenin sesi önbellekteyse seslendirme servisine gitmeden oradan çalar."""
        hazir = self.hazir_ses.get(metin)
        if hazir:
            try:
                return self.session.say(metin, audio=_kareler(*hazir), **kw)
            except Exception as e:
                log.warning("önbellekteki ses çalınamadı, canlı seslendiriliyor: %s", e)
        return self.session.say(metin, **kw)

    def acilis_soyle(self, metin: str) -> None:
        if not self.acilis_bekliyor or not self.session:
            return
        self.acilis_bekliyor = False
        self.acilis_handle = self.soyle(metin, allow_interruptions=self.acilis_kesilebilir)

    # ---------- Vapi biçimli "call" nesnesi ----------
    def call_nesnesi(self) -> dict:
        return {
            "id": self.id,
            "type": self.tur,
            "assistantId": self.asistan.get("vapi_id") or self.asistan.get("id"),
            "phoneNumberId": self.meta.get("phoneNumberId"),
            "customer": {"number": self.musteri_no, **({"name": self.meta["customer"]["name"]} if self.meta.get("customer", {}).get("name") else {})},
            "phoneNumber": {"number": self.hat_no},
            "assistantOverrides": {"variableValues": self.degiskenler},
            "metadata": self.meta.get("metadata") or {},
        }

    async def durum(self, status: str, **ek) -> None:
        try:
            await ortak.cagri_guncelle(self.r, self.id, status=status, **ek)
        except Exception as e:  # kayıt tutulamadı diye görüşme durmasın
            log.warning("çağrı durumu yazılamadı: %s", e)

    # ---------- araçlar ----------
    def araclari_kur(self) -> list:
        araclar: list = []
        for t in self.asistan.get("araclar") or []:
            araclar.append(self._webhook_araci(t))

        @function_tool(
            name="end_call",
            description="Görüşmeyi bitirir: kapanis_cumlesi müşteriye seslendirilir, ardından telefon kapanır. "
            "Kapanış cümlesini kendin söyleme, buraya yaz.",
        )
        async def end_call(ctx: RunContext, kapanis_cumlesi: str) -> None:
            """
            Args:
                kapanis_cumlesi: Müşteriye söylenecek son cümle (prompttaki kapanış/vedalaşma cümlesi).
            """
            if self.asistan_kapatti:
                return None
            self.asistan_kapatti = True
            # Bu konuşma sırası bitince (araç çağrısı dahil) vedalaş ve kapat
            ctx.speech_handle.add_done_callback(lambda _h: asyncio.create_task(self._vedalas_kapat(kapanis_cumlesi)))
            return None  # None = model ayrıca cevap üretmez

        araclar.append(end_call)
        return araclar

    async def _vedalas_kapat(self, cumle: str) -> None:
        try:
            cumle = (cumle or "").strip()
            son = next((m["message"] for m in reversed(self._mesajlar()) if m["role"] == "bot"), "")
            if cumle and cumle[:25].lower() not in son.lower():  # model cümleyi zaten söylediyse tekrarlama
                await self.session.say(cumle, allow_interruptions=False)
        except Exception as e:
            log.warning("kapanış cümlesi söylenemedi: %s", e)
        finally:
            self.bitis_nedeni = self.bitis_nedeni or "assistant-ended-call"
            await self.ctx.delete_room()

    def _webhook_araci(self, t: dict):
        ad = t["ad"]
        url = t.get("url") or self.asistan.get("sunucu_url") or ""
        sema = {"name": ad, "description": t.get("aciklama", ""), "parameters": t.get("parametreler") or {"type": "object", "properties": {}}}

        async def calistir(raw_arguments: dict) -> str:
            cagri_id = "call_" + uuid.uuid4().hex[:20]
            if not url:
                log.info("araç %s (URL yok, deneme): %s", ad, raw_arguments)
                return t.get("deneme_yaniti") or "Kaydedildi."
            govde = {"message": {
                "type": "tool-calls",
                "toolCallList": [{"id": cagri_id, "type": "function", "function": {"name": ad, "arguments": raw_arguments}}],
                "call": self.call_nesnesi(), "customer": {"number": self.musteri_no}, "phoneNumber": {"number": self.hat_no},
            }}
            try:
                async with httpx.AsyncClient(timeout=20) as c:
                    y = await c.post(url, json=govde)
                    y.raise_for_status()
                    sonuc = (y.json().get("results") or [{}])[0].get("result")
                    return sonuc if isinstance(sonuc, str) else json.dumps(sonuc, ensure_ascii=False)
            except Exception as e:
                log.error("araç %s başarısız: %s", ad, e)
                return "Sisteme kayıt sırasında teknik bir sorun oldu. Müşteriye talebini not aldığını ve danışmanın arayacağını söyle."

        return function_tool(calistir, raw_schema=sema)

    # ---------- giden arama ----------
    async def musteriyi_ara(self) -> bool:
        trunklar = await self.ctx.api.sip.list_sip_outbound_trunk(api.ListSIPOutboundTrunkRequest())
        trunk = next((t for t in trunklar.items if t.name == ortak.GIDEN_TRUNK_ADI), None)
        if not trunk:
            self.bitis_nedeni = "call.in-progress.error-sip-outbound-trunk-yok"
            return False
        await self.durum("ringing")
        try:
            await self.ctx.api.sip.create_sip_participant(
                api.CreateSIPParticipantRequest(
                    room_name=self.ctx.room.name,
                    sip_trunk_id=trunk.sip_trunk_id,
                    sip_call_to=self.meta["aranacak"],
                    participant_identity=MUSTERI,
                    participant_name=self.meta.get("customer", {}).get("name") or "Müşteri",
                    # X-Cagri-Id: ses kaydının adı · X-Hat/X-Arayan: hangi NetGSM hattından, hangi numara görünerek aranacağı
                    headers={"X-Cagri-Id": self.id, "X-Hat": str(self.meta.get("hat") or "dahili"), "X-Arayan": str(self.meta.get("arayan") or "")},
                    wait_until_answered=True,
                    ringing_timeout=Duration(seconds=int(self.asistan.get("calma_suresi_sn", 40))),
                ),
                timeout=70,
            )
            return True
        except api.TwirpError as e:
            kod = e.metadata.get("sip_status_code") or e.metadata.get("sip_status")
            self.bitis_nedeni = ortak.sip_bitis_nedeni(kod, e.message)
            log.warning("arama bağlanmadı: SIP kodu=%s (%s) → %s", kod, e.message, self.bitis_nedeni)
            return False
        except Exception as e:
            self.bitis_nedeni = "call.in-progress.error-sip-outbound-call-failed-to-connect"
            log.error("arama hatası: %s", e)
            return False

    async def hatti_bekle(self) -> bool:
        """Her hat aynı anda tek görüşme taşır: dahili hat da, numaraların kendi trunk'ları da (NetGSM FCT hatları).
        Hat doluyken gelen yeni arama reddedilip kaybolmasın diye sıraya girer ve hat boşalınca arar.
        Farklı numaralar birbirini beklemez; aynı numaradan ikinci arama birincinin bitmesini bekler."""
        anahtar = sira.kilit_anahtari(self.meta)
        azami = int(os.environ.get("HAT_BEKLEME_SN", "300"))
        sure = int(self.asistan.get("azami_sure_sn", 420)) + 120   # kilit en geç bu kadar sonra kendiliğinden kalkar
        basla = time.time()

        async def birak() -> None:
            try:
                await sira.hatti_birak(self.r, self.meta)
            except Exception as e:
                log.warning("hat kilidi bırakılamadı: %s", e)

        self.hatti_birak = birak
        while True:
            # Sıra (sira.py) hattı bu arama adına önceden ayırır; ayrılmamışsa (kilit süresi dolduysa) hat boşalınca alınır
            if await self.r.get(anahtar) == self.id:
                await self.r.expire(anahtar, sure)
                alindi = True
            else:
                alindi = bool(await self.r.set(anahtar, self.id, nx=True, ex=sure))
            if alindi:
                self.ctx.add_shutdown_callback(birak)
                if time.time() - basla > 2:
                    log.info("hat boşaldı, %s sn bekledikten sonra aranıyor", round(time.time() - basla))
                return True
            if time.time() - basla > azami:
                self.bitis_nedeni = "call.start.error-hat-mesgul"
                log.warning("hat %s sn boyunca boşalmadı, arama yapılamadı", azami)
                return False
            await asyncio.sleep(2)

    # ---------- ana akış ----------
    async def calistir(self) -> None:
        ctx = self.ctx
        ctx.add_shutdown_callback(self.rapor_gonder)
        await ctx.connect()

        if self.tur == "outboundPhoneCall":
            if self.meta.get("sira_asimi"):   # sırada çok bekledi: aranmadan kapanır, akış "hat meşgul" sonucunu alır
                self.bitis_nedeni = "call.start.error-hat-mesgul"
                await self.durum("ended", endedReason=self.bitis_nedeni, endedAt=ortak.simdi_iso())
                ctx.shutdown(reason=self.bitis_nedeni)
                return
            if not await self.hatti_bekle():
                await self.durum("ended", endedReason=self.bitis_nedeni, endedAt=ortak.simdi_iso())
                ctx.shutdown(reason=self.bitis_nedeni)
                return
            if not await self.musteriyi_ara():
                await self.durum("ended", endedReason=self.bitis_nedeni, endedAt=ortak.simdi_iso())
                ctx.shutdown(reason=self.bitis_nedeni)
                return
        katilimci = await ctx.wait_for_participant(identity=MUSTERI if self.tur == "outboundPhoneCall" else None)

        if self.tur != "outboundPhoneCall":  # gelen arama: kim aradı, hangi numarayı aradı
            oz = katilimci.attributes
            self.musteri_no = ortak.e164(oz.get("sip.phoneNumber", ""))
            self.hat_no = ortak.e164(oz.get("sip.trunkPhoneNumber", ""))
            n = ortak.numara_bul(self.hat_no) or {}
            self.meta["phoneNumberId"] = n.get("vapi_id") or n.get("id")
            self.asistan = ortak.asistan_bul(n.get("gelen_asistan") or os.environ.get("VARSAYILAN_GELEN_ASISTAN")) or {}
            self.degiskenler.setdefault("customer_phone", self.musteri_no)
            # Bu hattan daha önce aradığımız müşteri geri arıyorsa adını biliyoruz: asistan isimle karşılar
            for k, v in (await ortak.son_giden_oku(self.r, self.hat_no, self.musteri_no)).items():
                if v:
                    self.degiskenler.setdefault(k, v)
            await ortak.cagri_yaz(self.r, {**self.call_nesnesi(), "status": "in-progress", "createdAt": ortak.simdi_iso()})
            if not self.asistan:
                log.error("gelen arama için asistan tanımlı değil: %s", self.hat_no)
                self.bitis_nedeni = "assistant-not-found"
                await ctx.delete_room()
                return

        self.baslangic = time.time()
        await self.durum("in-progress", startedAt=ortak.simdi_iso())
        azami = int(self.asistan.get("azami_sure_sn", 420))

        if KURU_MOD:
            await asyncio.sleep(float(os.environ.get("KURU_MOD_SN", "5")))
            self.bitis_nedeni = "assistant-ended-call"
            await ctx.delete_room()
            return

        a = self.asistan
        d = self.degiskenler
        if a.get("stt_saglayici") == "soniox" and os.environ.get("SONIOX_API_KEY"):
            ses_tanima = soniox.STT(params=soniox.STTOptions(
                model=a.get("stt_model") if str(a.get("stt_model", "")).startswith("stt-") else "stt-rt-v5",
                language_hints=[a.get("dil", "tr")], enable_language_identification=False))
        else:
            ses_tanima = deepgram.STT(
                model=a.get("stt_model") if not str(a.get("stt_model", "")).startswith("stt-") and a.get("stt_model") else "nova-3",
                language=a.get("dil", "tr"), endpointing_ms=int(a.get("stt_bekleme_ms", 100)),
                **({"base_url": os.environ["DEEPGRAM_URL"]} if os.environ.get("DEEPGRAM_URL") else {}),  # Avrupa sunucusu: daha kısa yol
            )
            # DENEYSEL, varsayılan KAPALI: müşteri susunca Deepgram'dan yazıyı hemen iste.
            # Gerçek hatta denendiğinde Deepgram kesin yazıyı hiç göndermedi ve asistan sustu (26.11.2026);
            # o yüzden yalnızca asistan dosyasında stt_hizli_bitir: true yazılırsa açılır.
            if a.get("stt_hizli_bitir", False):
                ses_tanima.capabilities.manual_flush = True
        def eleven_tts():
            return elevenlabs.TTS(
                voice_id=a.get("ses_id") or os.environ.get("ELEVEN_VOICE_ID", ""),
                model=a.get("ses_modeli", "eleven_flash_v2_5"),
                language=a.get("dil", "tr"),
                encoding=a.get("ses_kodlama", "pcm_24000"),  # sıkıştırmasız; mp3 telefonda boğuk duyuluyor
                voice_settings=elevenlabs.VoiceSettings(
                    stability=float(a.get("ses_kararlilik", 0.5)), similarity_boost=float(a.get("ses_benzerlik", 0.75)), speed=float(a.get("ses_hizi", 1.0))
                ),
            )
        if a.get("ses_saglayici") == "kendi":
            # Yalnızca kendi sunucumuzdaki ses modeli konuşur; ElevenLabs'e HİÇ gidilmez (ücretli).
            # Ses sunucusu meşgulse / geç kalırsa aynı cümle bir kez daha, bu kez daha uzun beklenerek kendi sesimizle denenir.
            # ELEVEN_YEDEK=1 ortam değişkeni eski davranışı (üçüncü deneme olarak ElevenLabs) geri açar.
            # Cümle bölücü: varsayılan ayar bir cümleyi göndermek için arkasından 10 harf daha bekler; kısaltınca ilk ses
            # daha erken başlar (kendi modelimiz cümleyi bütün ister, ElevenLabs gibi kelime kelime alamaz).
            self.kendi_tts = kendi_ses.KendiSes(ses=a.get("ses_adi") or "sicak-sabit-hizli", redis=self.r)
            kendi_uzun = kendi_ses.KendiSes(ses=a.get("ses_adi") or "sicak-sabit-hizli", redis=self.r, ilk_ses_sn=kendi_ses.YEDEK_ILK_SES_SN)
            bolucu = lambda: tokenize.blingfire.SentenceTokenizer(
                retain_format=True, min_sentence_len=int(a.get("cumle_en_kisa", 12)), stream_context_len=int(a.get("cumle_bekleme", 2)))
            zincir = [lk_tts.StreamAdapter(tts=self.kendi_tts, sentence_tokenizer=bolucu()),
                      lk_tts.StreamAdapter(tts=kendi_uzun, sentence_tokenizer=bolucu())]
            if os.environ.get("ELEVEN_YEDEK") == "1":
                zincir.append(eleven_tts())
            seslendirme = lk_tts.FallbackAdapter(zincir, max_retry_per_tts=0)
        else:
            seslendirme = eleven_tts()
        session = AgentSession(
            stt=ses_tanima,
            # prompt_cache_key: aynı asistanın uzun prompt'u OpenAI'da önbellekten okunur, cevap daha çabuk başlar
            llm=openai.LLM(model=a.get("model", "gpt-4.1"), prompt_cache_key=f"xre-{a.get('id', 'asistan')}", **model_secenekleri(a)),
            tts=seslendirme,
            # Müşteri sustuktan sonra "sözü bitti" demek için beklenen süreler. Kısaltınca cevap hızlanır,
            # fazla kısaltınca müşteri cümle ortasında duraksadığında asistan araya girer.
            # ses_esigi: bir sesin "konuşma" sayılması için gereken güven (0-1). Yükseltince arka plan sesleri
            # (televizyon, trafik, uzaktaki konuşmalar) daha az algılanır; fazla yükseltince kısık konuşan müşteri kaçar.
            vad=silero.VAD.load(
                min_silence_duration=float(a.get("sessizlik_esigi_sn", 0.3)),
                activation_threshold=float(a.get("ses_esigi", 0.65)),
                min_speech_duration=float(a.get("en_kisa_konusma_sn", 0.12)),
            ),
            min_endpointing_delay=float(a.get("soz_bitti_bekleme_sn", 0.3)),
            max_endpointing_delay=float(a.get("soz_bitti_azami_sn", 1.8)),
            user_away_timeout=min(float(a.get("sessizlik_yoklama_sn", 8)), float(a.get("sessizlik_sn", 20))),
            # Asistanın sözünü yalnızca gerçekten anlaşılan bir kelime keser ("alo" dahil); gürültü, öksürük, kapı sesi kesmez.
            # Kesildikten sonra anlamlı bir söz gelmezse asistan kaldığı yerden devam eder.
            min_interruption_words=int(a.get("soz_kesme_en_az_kelime", 1)),
            min_interruption_duration=float(a.get("soz_kesme_en_az_sn", 0.7)),
            resume_false_interruption=True,
            # Müşteri susar susmaz cevabı (metin + ses) hazırlamaya başla; söz gerçekten bittiyse hemen çal
            preemptive_generation={"enabled": True, "preemptive_tts": bool(a.get("on_seslendirme", True))},
            false_interruption_timeout=float(a.get("yanlis_kesme_bekleme_sn", 1.2)),
        )
        self.session = session

        @session.on("close")
        def kapandi(ev: CloseEvent) -> None:
            if self.bitis_nedeni:
                ctx.shutdown(reason=self.bitis_nedeni)
                return
            if self.asistan_kapatti:
                self.bitis_nedeni = "assistant-ended-call"
            elif ev.reason == CloseReason.PARTICIPANT_DISCONNECTED:
                self.bitis_nedeni = "customer-ended-call"
            elif ev.reason == CloseReason.ERROR:
                self.bitis_nedeni = "call.in-progress.error-pipeline"
            else:
                self.bitis_nedeni = "assistant-ended-call"
            ctx.shutdown(reason=self.bitis_nedeni)

        @session.on("metrics_collected")
        def olcum(ev) -> None:
            m = ev.metrics
            tip = type(m).__name__
            if tip == "EOUMetrics":
                self.gecikme["soz_bitti"].append(m.end_of_utterance_delay)
                self.gecikme["yaziya_cevirme"].append(m.transcription_delay)
            elif tip == "LLMMetrics" and not m.cancelled and m.ttft > 0:
                self.gecikme["model"].append(m.ttft)
            elif tip == "TTSMetrics" and not m.cancelled and m.ttfb > 0:
                self.gecikme["ses"].append(m.ttfb)

        @session.on("user_state_changed")
        def sessizlik(ev) -> None:
            # Müşteri uzun süre sustuysa (ya da sesi anlaşılamadıysa) önce bir kez yokla; yine ses yoksa kapat.
            # Yoklamadan önce sessizce bekleyip kapatmak, sesi zayıf gelen müşteride "asistan dondu" izlenimi veriyordu.
            self.musteri_durumu = ev.new_state
            if ev.new_state == "speaking":
                self.sessiz_yoklandi = False  # müşteri konuştu: bir sonraki sessizlikte yeniden yoklanır
                self.sessiz_tur += 1          # bekleyen kapatma zamanlayıcısı geçersiz
            if ev.new_state != "away" or self.bitis_nedeni:
                return
            self.sessiz_tur += 1
            tur = self.sessiz_tur
            toplam = float(a.get("sessizlik_sn", 20))
            yoklama = min(float(a.get("sessizlik_yoklama_sn", 8)), toplam)

            async def kapat_sessizse(bekle: float) -> None:
                await asyncio.sleep(bekle)
                if tur == self.sessiz_tur and self.musteri_durumu == "away" and not self.bitis_nedeni:
                    self.bitis_nedeni = "silence-timed-out"
                    await ctx.delete_room()

            if self.sessiz_yoklandi or toplam - yoklama < 3:
                asyncio.ensure_future(kapat_sessizse(0))
                return
            self.sessiz_yoklandi = True
            log.info("müşteri %.0f sn sessiz: yoklama cümlesi söyleniyor", yoklama)
            try:
                self.soyle(SESSIZLIK_CUMLESI(a), allow_interruptions=True)
            except Exception as e:
                log.warning("yoklama cümlesi söylenemedi: %s", e)
            asyncio.ensure_future(kapat_sessizse(toplam - yoklama + 3))

        async def sure_siniri() -> None:
            await asyncio.sleep(azami)
            if not self.bitis_nedeni:
                self.bitis_nedeni = "exceeded-max-duration"
                await ctx.delete_room()

        sinir = asyncio.create_task(sure_siniri())
        ctx.add_shutdown_callback(lambda: _iptal(sinir))

        # ilk_mesaj_isimli: müşterinin hitabı ("Ahmet Bey") biliniyorsa kullanılan açılış; bilinmiyorsa ilk_mesaj söylenir
        ilk = ortak.sablon_doldur((a.get("ilk_mesaj_isimli") if d.get("hitap") and a.get("ilk_mesaj_isimli") else "") or a.get("ilk_mesaj", ""), d).strip()
        ilk = re.sub(r"\bXRE(?=[\s'’.,!?]|$)", "iksre", ilk)  # seslendirme "XRE"yi harf harf okuyor; n8n'den gelen açılışlarda da düzelsin
        bekle = a.get("ilk_mesaj_modu", "asistan") == "musteri_bekle"
        self.acilis_kesilebilir = bool(a.get("ilk_mesaj_kesilebilir", True))
        self.sessiz_yoklandi = False
        self.sessiz_tur = 0
        self.musteri_durumu = "listening"
        self.acilis_bekliyor = bool(ilk)
        self.bekle_modu = bekle
        self.guven_esigi = float(a.get("soz_guven_esigi", 0.45))
        ajan = Asistan(gorusme=self, ilk_mesaj=ilk,
                       instructions=ortak.sablon_doldur(a.get("prompt", ""), d) + (ACILIS_NOTU.format(ilk=ilk) if ilk else "") + ortak.tarih_notu() + KAPATMA_NOTU,
                       tools=self.araclari_kur())
        await session.start(
            ajan, room=ctx.room,
            room_options=room_io.RoomOptions(participant_identity=katilimci.identity, close_on_disconnect=True),
        )
        await self.ses_onbellegi_hazirla([ilk, SESSIZLIK_CUMLESI(a)])
        if ilk and not bekle:
            self.acilis_soyle(ilk)
        elif ilk:
            # Müşteri "alo" demezse sonsuza dek susmayalım: kısa bir beklemeden sonra açılışı söyle
            async def sessiz_acilis() -> None:
                await asyncio.sleep(float(a.get("alo_bekleme_sn", 3.5)))
                self.acilis_soyle(ilk)

            gecikmeli = asyncio.create_task(sessiz_acilis())
            ctx.add_shutdown_callback(lambda: _iptal(gecikmeli))

    def _vapi_mesajlari(self) -> list[dict]:
        """Vapi'nin artifact.messages biçimi: konuşma + araç çağrıları (n8n akışları randevu aracının çağrıldığını buradan anlar)."""
        out = []
        if not self.session:
            return out
        for it in self.session.history.items:
            tur = getattr(it, "type", "")
            if tur == "message" and it.role in ("user", "assistant"):
                metin = (it.text_content or "").strip()
                if metin:
                    out.append({"role": "user" if it.role == "user" else "bot", "message": metin})
            elif tur == "function_call" and it.name != "end_call":
                out.append({"role": "tool_calls", "message": "", "toolCalls": [{"id": it.call_id, "type": "function", "function": {"name": it.name, "arguments": it.arguments}}]})
            elif tur == "function_call_output" and it.name != "end_call":
                out.append({"role": "tool_call_result", "name": it.name, "toolCallId": it.call_id, "result": it.output})
        return out

    # ---------- çağrı sonu raporu ----------
    def _mesajlar(self) -> list[dict]:
        out = []
        if not self.session:
            return out
        for it in self.session.history.items:
            if getattr(it, "type", "") != "message" or it.role not in ("user", "assistant"):
                continue
            metin = (it.text_content or "").strip()
            if metin:
                out.append({"role": "user" if it.role == "user" else "bot", "message": metin})
        return out

    async def _analiz(self, transkript: str) -> dict:
        an = self.asistan.get("analiz") or {}
        if not transkript or KURU_MOD:
            return {"summary": "", "structuredData": {}}
        sema = an.get("yapilandirilmis") or {}
        # Dökümden anlaşılamayan gerçekler analize açıkça verilir (aramanın yönü, müşterinin konuşup konuşmadığı, nasıl bittiği)
        giden = self.tur == "outboundPhoneCall"
        musteri_satir = [satir[5:].strip() for satir in transkript.split("\n") if satir.startswith("User:")]
        gurultu = [x for x in musteri_satir if hayalet_mi(x)]
        musteri_soz = len(musteri_satir) - len(gurultu)
        sure = round(time.time() - self.baslangic) if self.baslangic else 0
        gercekler = (
            "GÖRÜŞME HAKKINDA KESİN BİLGİLER (dökümle çelişirse bunlar doğrudur):\n"
            f"- Aramanın yönü: {'GİDEN (asistan müşteriyi aradı)' if giden else 'GELEN (müşteri bizi aradı)'}. "
            f"Arama türü / yönü soran alanlara yalnızca \"{'Giden' if giden else 'Gelen'}\" yaz.\n"
            f"- Görüşme süresi: {sure} saniye. Müşterinin konuştuğu söz sayısı: {musteri_soz}. Bitiş nedeni: {self.bitis_nedeni or 'müşteri kapattı'}.\n"
            + ("- Müşteri hiç konuşmadı: anlamlı bir görüşme OLMADI. Başarı / anlamlı görüşme soran alanlara false yaz; bilgi aldı, randevu ya da ilgileniyor "
               "gibi bir sonuç SEÇME, izin verilen değerler içinde ulaşılamadı / müsait değil anlamına en yakın olanı seç; özet olarak müşterinin konuşmadan kapattığını yaz.\n"
               if musteri_soz == 0 else
               "- Müşteri yalnızca selam verdiyse ya da tanıtım bitmeden kapattıysa bunu bilgi aldı ya da başarılı görüşme sayma.\n")
            + (f"- Dökümdeki şu müşteri satırları hat gürültüsüdür, müşteri bunları SÖYLEMEDİ, yok say: {'; '.join(sorted(set(gurultu)))}\n" if gurultu else "")
            + "- Dökümde geçmeyen isim, tarih, saat ya da niyet uydurma.\n\n"
        )
        istek = (
            gercekler +
            "Aşağıda bir satış asistanı (AI) ile müşteri (User) arasındaki telefon görüşmesinin dökümü var.\n"
            f"{an.get('ozet_talimati', 'Görüşmeyi Türkçe iki-dört cümleyle özetle.')}\n"
            f"Görüşme şu tarihte yapıldı; tarih alanlarını buna göre doldur ve +03:00 ile yaz.{ortak.tarih_notu()}"
            "Yalnızca şu biçimde JSON döndür: {\"summary\": \"...\", \"structuredData\": {...}}\n"
            f"structuredData şu JSON şemasına uymalı (şema boşsa boş nesne döndür):\n{json.dumps(sema, ensure_ascii=False)}\n"
            f"{an.get('talimat', '')}\n\nDÖKÜM:\n{transkript}"
        )
        try:
            import openai as oa

            y = await oa.AsyncOpenAI().chat.completions.create(
                model=an.get("model", "gpt-4.1-mini"), temperature=0, response_format={"type": "json_object"},
                messages=[{"role": "user", "content": istek}],
            )
            try:   # analiz isteğinin token kullanımı da maliyete sayılır
                u, m = y.usage, an.get("model", "gpt-4.1-mini")
                onb = int(getattr(getattr(u, "prompt_tokens_details", None), "cached_tokens", 0) or 0)
                self.analiz_kullanimi = {f"llm|{m}|girdi": max(0, int(u.prompt_tokens) - onb), f"llm|{m}|onbellek": onb, f"llm|{m}|cikti": int(u.completion_tokens)}
            except Exception:
                pass
            v = json.loads(y.choices[0].message.content or "{}")
            sd = _anahtarlari_kirp(v.get("structuredData") or {})
            if self.asistan.get("tarihsiz_randevu"):
                once = json.dumps(sd, sort_keys=True, ensure_ascii=False)
                sd = _randevu_tarihi_tamamla(sd)
                self.randevu_tarihi_otomatik = json.dumps(sd, sort_keys=True, ensure_ascii=False) != once   # müşteri gün/saat söylemedi
            return {"summary": str(v.get("summary", "")), "structuredData": sd}
        except Exception as e:
            log.error("analiz başarısız: %s", e)
            return {"summary": "", "structuredData": {}}

    def kullanim(self, sure: float) -> dict:
        """Bu aramada hangi servisten ne kadar kullanıldı (maliyet hesabı için)."""
        k: dict[str, float] = {"arama|adet|adet": 1, f"tel|{'gelen' if self.tur != 'outboundPhoneCall' else 'giden'}|sn": float(sure or 0)}
        if sure:
            k["arama|baglanan|adet"] = 1
        def ekle(alan: str, deger) -> None:
            if deger:
                k[alan] = k.get(alan, 0) + float(deger)
        try:
            for u in (self.session.usage.model_usage if self.session else []):
                tur, model = getattr(u, "type", ""), str(getattr(u, "model", "") or "bilinmiyor")
                if tur == "llm_usage":
                    onb = int(u.input_cached_tokens or 0)
                    ekle(f"llm|{model}|girdi", max(0, int(u.input_tokens or 0) - onb)); ekle(f"llm|{model}|onbellek", onb); ekle(f"llm|{model}|cikti", u.output_tokens)
                elif tur == "stt_usage":
                    ekle(f"stt|{model}|sn", u.audio_duration)
                elif tur == "tts_usage":
                    ekle(f"tts|{model}|karakter", u.characters_count)
        except Exception as e:
            log.warning("kullanım okunamadı: %s", e)
        for alan, deger in (getattr(self, "analiz_kullanimi", None) or {}).items():
            ekle(alan, deger)
        return k

    async def rapor_gonder(self, *_a) -> None:
        if self.rapor_gitti:
            return
        self.rapor_gitti = True
        bitis = time.time()
        sure = round(bitis - self.baslangic, 1) if self.baslangic else 0
        mesajlar = self._mesajlar()
        transkript = "\n".join(f"{'User' if m['role'] == 'user' else 'AI'}: {m['message']}" for m in mesajlar)
        neden = self.bitis_nedeni or "customer-ended-call"
        # Önce kaydı kapat: analiz ya da n8n gecikir ve süreç yarıda kesilirse arama "görüşmede" kalıp hattı meşgul göstermesin
        try:
            await self.durum("ended", endedReason=neden, endedAt=ortak.simdi_iso(), durationSeconds=sure, asistanAdi=self.asistan.get("ad"), mesajlar=mesajlar)
        except Exception as e:
            log.warning("arama kaydı kapatılamadı: %s", e)
        if self.hatti_birak:   # hat, analiz ve n8n raporu beklenmeden sıradaki arama için açılır
            await self.hatti_birak()
        analiz = await self._analiz(transkript)
        iso = lambda t: (time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(t)) + "Z") if t else None  # noqa: E731
        call = {**self.call_nesnesi(), "status": "ended", "endedReason": neden, "startedAt": iso(self.baslangic), "endedAt": iso(bitis)}
        rapor = {"message": {
            "type": "end-of-call-report", "endedReason": neden, "call": call,
            "customer": call["customer"], "phoneNumber": call["phoneNumber"],
            "artifact": {"messages": self._vapi_mesajlari(), "transcript": transkript},
            "transcript": transkript, "summary": analiz["summary"], "analysis": {**analiz, "structuredData": _sonucu_duzle(analiz["structuredData"])},
            "startedAt": call["startedAt"], "endedAt": call["endedAt"], "durationSeconds": sure, "cost": 0,
        }}
        # Vapi'nin "structured outputs" biçimi: n8n akışları sonucu artifact.structuredOutputs[<kimlik>].result altından okur
        sd = analiz["structuredData"]
        ciktilar = {str(c.get("id")): {"name": c.get("ad") or "", "result": (sd.get(c["alan"]) if isinstance(sd, dict) else None) if c.get("alan") else sd}
                    for c in (self.asistan.get("vapi_ciktilari") or []) if isinstance(c, dict) and c.get("id")}
        if ciktilar:
            rapor["message"]["artifact"]["structuredOutputs"] = ciktilar
        # Kullanım ve maliyet: günlük toplamlara eklenir; aramanın tahmini maliyeti (ABD doları) rapora "cost" olarak yazılır
        kullanim, maliyet = self.kullanim(sure), {"usd": 0.0, "tl": 0.0}
        try:
            maliyet = ortak.maliyet_hesapla(kullanim, await ortak.fiyatlari_oku(self.r))
            await ortak.kullanim_ekle(self.r, str(self.asistan.get("id") or ""), kullanim)
        except Exception as e:
            log.warning("kullanım kaydedilemedi: %s", e)
        rapor["message"]["cost"] = round(maliyet["usd"], 4)
        # Ses kaydı: yalnızca müşteri açtıysa vardır. Vapi'nin kullandığı bütün alan adlarına yazılır.
        kayit = ortak.kayit_adresi(self.id) if self.baslangic else ""
        if kayit:
            rapor["message"]["recordingUrl"] = rapor["message"]["artifact"]["recordingUrl"] = call["recordingUrl"] = kayit
            rapor["message"]["artifact"]["recording"] = {"mono": {"combinedUrl": kayit}}
        log.info("GECIKME: %s", json.dumps(self.gecikme_ozeti()))
        await self.durum("ended", endedReason=neden, endedAt=ortak.simdi_iso(), durationSeconds=sure, asistanAdi=self.asistan.get("ad"),
                         customer=call["customer"], phoneNumber=call["phoneNumber"],
                         mesajlar=mesajlar, ozet=analiz["summary"], sonuc=analiz["structuredData"], gecikme=self.gecikme_ozeti(),
                         # GET /call cevabı Vapi'ninkiyle aynı alanları taşısın (n8n günlük raporları bunları okur)
                         startedAt=call["startedAt"], analysis=rapor["message"]["analysis"], summary=analiz["summary"], transcript=transkript,
                         cost=round(maliyet["usd"], 4), kullanim=kullanim, maliyetTl=maliyet["tl"],
                         artifact=rapor["message"]["artifact"], recordingUrl=kayit)
        url = self.asistan.get("sunucu_url")
        log.info("görüşme bitti id=%s neden=%s süre=%ss rapor=%s", self.id, neden, sure, url or "(URL yok)")
        if not url:
            log.info("RAPOR: %s", json.dumps(rapor, ensure_ascii=False)[:4000])
        else:
            for deneme in range(3):
                try:
                    async with httpx.AsyncClient(timeout=30) as c:
                        (await c.post(url, json=rapor)).raise_for_status()
                    break
                except Exception as e:
                    log.error("rapor gönderilemedi (%s. deneme): %s", deneme + 1, e)
                    await asyncio.sleep(3)
        await self._randevu_bildir(kayit)
        await self.r.aclose()

    async def _randevu_bildir(self, kayit: str) -> None:
        """Görüşme randevuyla bittiyse RANDEVU_BILDIRIM_URL adresine kısa bir bildirim gönderir (hangi asistan olursa olsun).
        O adresteki n8n akışı Bitrix'ten sorumlu kişiyi bulur ve Telegram grubuna yazar. Adres tanımlı değilse hiçbir şey yapılmaz."""
        url = os.environ.get("RANDEVU_BILDIRIM_URL", "").strip()
        if not url or KURU_MOD:
            return
        try:
            import panel   # randevu tanıma kuralları paneldeki "Randevular" sayfasıyla aynı olsun

            c = await ortak.cagri_oku(self.r, self.id)
            if not c or not panel._randevu_mu(c):
                return
            satir = panel._randevu_satiri(c)
            if getattr(self, "randevu_tarihi_otomatik", False):
                satir["randevu"] = ""   # tarih müşteriden gelmedi, arama anıyla dolduruldu: "belirlenmedi" diye bildirilir
            satir.update(yon="giden" if self.tur == "outboundPhoneCall" else "gelen", kayit=kayit, asistanId=str(self.asistan.get("id") or ""),
                         zaman=datetime.now(ortak.TR).strftime("%d.%m.%Y %H:%M"))
            async with httpx.AsyncClient(timeout=20) as h:
                (await h.post(url, json={"tip": "randevu", "randevu": satir})).raise_for_status()
            log.info("randevu bildirimi gönderildi id=%s", self.id)
        except Exception as e:
            log.error("randevu bildirimi gönderilemedi: %s", e)


async def _iptal(gorev: asyncio.Task) -> None:
    if isinstance(gorev, asyncio.Task):
        gorev.cancel()


async def entrypoint(ctx: JobContext) -> None:
    try:
        meta = json.loads(ctx.job.metadata or "{}")
    except json.JSONDecodeError:
        meta = {}
    await Gorusme(ctx, meta).calistir()


if __name__ == "__main__":
    # shutdown_process_timeout: görüşme bitince analiz + n8n raporu için tanınan süre (varsayılan 10 sn yetmiyor, rapor yarıda kesiliyordu)
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint, agent_name=ortak.AJAN_ADI, port=8081, shutdown_process_timeout=60.0))
