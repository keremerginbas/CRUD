"""Kendi sunucumuzdaki ses modeliyle (ses/sunucu.py, VoxCPM2) seslendirme.

Asistan dosyasında `ses_saglayici: kendi` yazılırsa kullanılır; `ses_adi` hangi sesle konuşulacağını söyler.
Ses sunucusu aynı anda tek cümle üretir: sunucu meşgulse ya da ilk ses SES_ILK_SES_SN saniyede gelmezse hata
verilir, agent.py bu durumda o cümleyi yedek sağlayıcıyla (ElevenLabs) seslendirir.
"""
from __future__ import annotations

import os
import uuid

import httpx
from livekit.agents import APIConnectionError, APIConnectOptions, APIStatusError, APITimeoutError, tts
from livekit.agents.types import DEFAULT_API_CONNECT_OPTIONS

ADRES = os.environ.get("SES_ADRES", "http://127.0.0.1:8090").rstrip("/")
HIZ = int(os.environ.get("SES_HIZ", "24000"))               # ses sunucusunun çıkış örnekleme hızı (ses/sunucu.py SES_HIZ)
ILK_SES_SN = float(os.environ.get("SES_ILK_SES_SN", "2.5"))   # ilk ses bu sürede gelmezse yedeğe geçilir
WAV_BASLIK = 44


class KendiSes(tts.TTS):
    def __init__(self, *, ses: str, adim: int | None = None):
        super().__init__(capabilities=tts.TTSCapabilities(streaming=False), sample_rate=HIZ, num_channels=1)
        self.ses, self.adim = ses, adim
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
        try:
            async with t._istemci.stream("POST", ADRES + "/ses", json=govde) as c:
                if c.status_code != 200:
                    metin = (await c.aread()).decode("utf-8", "replace")[:200]
                    raise APIStatusError(f"ses sunucusu: {metin}", status_code=c.status_code, body=metin)
                output_emitter.initialize(request_id=c.headers.get("X-Istek-No") or uuid.uuid4().hex,
                                          sample_rate=int(c.headers.get("X-Ornekleme-Hizi") or HIZ), num_channels=1,
                                          mime_type="audio/pcm")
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
                output_emitter.flush()
        except httpx.TimeoutException as e:
            raise APITimeoutError() from e
        except httpx.HTTPError as e:
            raise APIConnectionError() from e
