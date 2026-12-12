"""Kendi sunucumuzdaki ses modeliyle (ses/sunucu.py, VoxCPM2) seslendirme.

Asistan dosyasında `ses_saglayici: kendi` yazılırsa kullanılır; `ses_adi` hangi sesle konuşulacağını söyler.
Ses sunucusu aynı anda tek cümle üretir: sunucu meşgulse ya da ilk ses SES_ILK_SES_SN saniyede gelmezse hata
verilir, agent.py bu durumda o cümleyi yedek sağlayıcıyla (ElevenLabs) seslendirir.
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import time
import uuid

import httpx
from livekit.agents import APIConnectionError, APIConnectOptions, APIStatusError, APITimeoutError, tts
from livekit.agents.types import DEFAULT_API_CONNECT_OPTIONS

ADRES = os.environ.get("SES_ADRES", "http://127.0.0.1:8090").rstrip("/")
HIZ = int(os.environ.get("SES_HIZ", "24000"))               # ses sunucusunun çıkış örnekleme hızı (ses/sunucu.py SES_HIZ)
ILK_SES_SN = float(os.environ.get("SES_ILK_SES_SN", "2.5"))   # ilk ses bu sürede gelmezse yedeğe geçilir
WAV_BASLIK = 44
# Asistanın cevapları büyük ölçüde aynı cümlelerden oluşur ("Randevuyu kimin adına oluşturayım?" gibi). Aynı cümle
# SAKLA_ESIK kez istenince sesi Redis'te saklanır; sonraki aramalarda üretilmeden, beklemeden çalınır. Bu hem cevabı
# hızlandırır hem de aynı anda birkaç arama varken tek ekran kartının yükünü azaltır.
SAKLA_ESIK = int(os.environ.get("SES_CUMLE_ESIK", "2"))
SAKLA_GUN = float(os.environ.get("SES_CUMLE_GUN", "3"))
SAKLA_AZAMI_BAYT = 24000 * 2 * 25           # 25 saniyeden uzun cümle saklanmaz
log = logging.getLogger("xre-ajan")


class KendiSes(tts.TTS):
    def __init__(self, *, ses: str, adim: int | None = None, redis=None):
        super().__init__(capabilities=tts.TTSCapabilities(streaming=False), sample_rate=HIZ, num_channels=1)
        self.ses, self.adim, self.redis = ses, adim, redis
        self._istemci = httpx.AsyncClient(timeout=httpx.Timeout(connect=1.0, read=ILK_SES_SN, write=2.0, pool=1.0))

    @property
    def model(self) -> str:
        return "voxcpm2"

    @property
    def provider(self) -> str:
        return "kendi"

    def synthesize(self, text: str, *, conn_options: APIConnectOptions = DEFAULT_API_CONNECT_OPTIONS) -> "_Akis":
        return _Akis(tts=self, input_text=text, conn_options=conn_options)

    async def aclose(self) -> None:
        await self._istemci.aclose()


class _Akis(tts.ChunkedStream):
    async def _run(self, output_emitter: tts.AudioEmitter) -> None:
        t: KendiSes = self._tts  # type: ignore[assignment]
        govde = {"metin": self.input_text, "ses": t.ses, **({"adim": t.adim} if t.adim else {})}
        metin = " ".join(self.input_text.split())
        anahtar = hashlib.sha256(f"{t.ses}|{t.adim}|{metin}".encode()).hexdigest()[:32]
        sakla = False
        if t.redis is not None and 4 <= len(metin) <= 400:
            try:
                v = await t.redis.get(f"ses-cumle:{anahtar}")
                if v:
                    d = json.loads(v)
                    pcm = base64.b64decode(d["pcm"])
                    output_emitter.initialize(request_id="onbellek-" + anahtar[:8], sample_rate=int(d["hz"]), num_channels=1, mime_type="audio/pcm")
                    for i in range(0, len(pcm), 9600):
                        output_emitter.push(pcm[i:i + 9600])
                    output_emitter.flush()
                    return
                kez = await t.redis.incr(f"ses-cumle-sayac:{anahtar}")
                if kez == 1:
                    await t.redis.expire(f"ses-cumle-sayac:{anahtar}", int(SAKLA_GUN * 86400))
                sakla = kez >= SAKLA_ESIK
            except Exception as e:      # önbellek çalışmıyor diye konuşma durmasın
                log.warning("cümle önbelleği okunamadı: %s", e)
        biriken, hz = [], HIZ
        try:
            async with t._istemci.stream("POST", ADRES + "/ses", json=govde) as c:
                if c.status_code != 200:
                    metin = (await c.aread()).decode("utf-8", "replace")[:200]
                    raise APIStatusError(f"ses sunucusu: {metin}", status_code=c.status_code, body=metin)
                hz = int(c.headers.get("X-Ornekleme-Hizi") or HIZ)
                output_emitter.initialize(request_id=c.headers.get("X-Istek-No") or uuid.uuid4().hex,
                                          sample_rate=hz, num_channels=1, mime_type="audio/pcm")
                atla, artik = WAV_BASLIK, b""
                async for parca in c.aiter_bytes():
                    if atla:
                        k = min(atla, len(parca))
                        parca, atla = parca[k:], atla - k
                    parca = artik + parca
                    cift = len(parca) - len(parca) % 2          # 16 bit örnekler ikiye bölünmesin
                    artik = parca[cift:]
                    if cift:
                        output_emitter.push(parca[:cift])
                        if sakla:
                            biriken.append(parca[:cift])
                output_emitter.flush()
            pcm = b"".join(biriken)
            if sakla and hz * 2 * 0.4 <= len(pcm) <= SAKLA_AZAMI_BAYT:
                try:
                    await t.redis.set(f"ses-cumle:{anahtar}", json.dumps({"hz": hz, "pcm": base64.b64encode(pcm).decode()}),
                                      ex=int(SAKLA_GUN * 86400))
                except Exception as e:
                    log.warning("cümle sesi saklanamadı: %s", e)
        except httpx.TimeoutException as e:
            raise APITimeoutError() from e
        except httpx.HTTPError as e:
            raise APIConnectionError() from e


class KendiOncelikliYedek(tts.FallbackAdapter):
    """FallbackAdapter gibi çalışır, tek farkla: kendi sesimiz bir cümlede geç kalınca TÜM sonraki cümleler yedeğe (ElevenLabs)
    gitmez. Standart davranış: bir hata olunca ilk seslendirici "kullanılamaz" işaretlenir ve arka plandaki deneme (aynı
    meşgul sunucuya gider) başarılı olana kadar her cümle yedekten çıkar; görüşmenin ortasında ses de değişir. Burada ilk
    seslendirici her cümlede yeniden denenir, yalnızca o geç kalan cümle yedekten söylenir.
    Sunucu gerçekten çökmüşse (HATA_ESIK hata, HATA_PENCERE_SN saniye içinde) standart davranışa dönülür:
    her cümle önce kendi sesi bekleyip vakit kaybetmesin."""
    HATA_ESIK = int(os.environ.get("SES_HATA_ESIK", "3"))
    HATA_PENCERE_SN = float(os.environ.get("SES_HATA_PENCERE_SN", "20"))

    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self._hata_zamanlari: list[float] = []
        self.on("tts_availability_changed", self._kullanilamaz)

    def _kullanilamaz(self, olay) -> None:
        if olay.tts is self._tts_instances[0] and not olay.available:
            self._hata_zamanlari.append(time.monotonic())

    def _ilki_geri_ac(self) -> None:
        simdi = time.monotonic()
        self._hata_zamanlari = [z for z in self._hata_zamanlari if simdi - z < self.HATA_PENCERE_SN]
        if len(self._hata_zamanlari) < self.HATA_ESIK:
            self._status[0].available = True

    def synthesize(self, *a, **k):
        self._ilki_geri_ac()
        return super().synthesize(*a, **k)

    def stream(self, *a, **k):
        self._ilki_geri_ac()
        return super().stream(*a, **k)
