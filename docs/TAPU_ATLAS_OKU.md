# Tapu Atlas - yazılımcı notu

Saf statik site (derleme yok): HTML + JS + Leaflet. Çalıştırmak için `uygulama/` klasörünü bir statik sunucuyla açın (ör. `python3 -m http.server`). `ayar.js` içinde `THA` verinin/karoların adresidir (varsayılan `../`).

## Dosyalar (uygulama/)
- `index.html` - sayfa ve panel iskeleti
- `ayar.js` - adresler (THA verisi, TKGM, yükseklik servisi)
- `harita.js` - Leaflet harita, altlıklar, THA karoları, yıl karşılaştırma
- `parsel.js` - parsel kaynakları, kart, ölçüm, kot/eğim, imar (ÇŞİDB WMS), dışa aktarma
- `paneller.js` - Ara/Katman/THA/Notlar/Analiz/Bilgi panelleri, hızlı arama, koordinat yapıştırma
- `sunucu.js` - XRE sunucusu (Parsel Sorgu) bağlantısı: giriş, arşiv, AI analiz, emsal
- `stil.css`

## Parsel kaynak sırası (parsel.js `A.tkgmKoordinat`)
yerel kayıt -> XRE sunucu arşivi -> IKA WMS (GetFeatureInfo, JWT access_token) -> TKGM (cbsapi.tkgm.gov.tr/megsiswebapi.v3/api) -> XRE sunucusu üzerinden TKGM.
TKGM istemciden "Günlük sorgu limitini aştınız" (403) dönebiliyor; bu durumda diğer kaynaklara düşülür.
IKA anahtarı (12 saat) tarayıcı localStorage `tha_tok` içinde tutulur; koda gömülü değildir.

## Bilinen eksikler
- İl/ilçe/mahalle listesi TKGM `idariYapi/*` uçlarından gelir; sınır doluysa yedek dosya (`data/idler.json`, yalnız THA'lı ilçeler) kullanılır. Kalıcı çözüm: tam listeyi bir kez çekip sabit JSON olarak yayınlamak.
- İmar durumu yalnız ÇŞİDB çevre düzeni planı WMS (veri/cdp_wms.json, 28 plan alanı). 1/1000 uygulama imar planı yok.
- XRE sunucusu ile tarayıcıdan çalışması için aynı origin'den sunulması ya da CORS/Origin kontrolünün ayarlanması gerekir (bkz. notlar/).
- THA karoları ve veri dosyaları (`data/`, `tiles/`) bu ppakete dahil değildir; sunucuda ayrıca durur.
- TKGM kullanım koşulları web servislerine izinsiz erişimi yasaklar; resmî izin konusu karara bağlanmalıdır.
