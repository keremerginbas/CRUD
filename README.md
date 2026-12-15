# XRE Parsel Sorgu + Tapu Atlas

Tek uygulama: **Tapu Atlas** arayüzü (Leaflet, derlemesiz HTML/JS) + **XRE Parsel Sorgu** Node sunucusu
(şifreli giriş, TKGM Python köprüsü, parsel arşivi, AI analiz, emsal ilanlar, alım-satım yoğunluğu).

Haritada bir noktaya tıklayınca parsel arka planda sorgulanır (yerel kayıt → sunucu arşivi → IKA → TKGM →
sunucu üzerinden TKGM), kart açılır ve aynı anda:

- **Yapılaşma**: TAKS / KAKS / kat / çekme mesafesi ile kaç m² yapılabileceği, çekme sonrası yapı yeri,
  önerilen bina oturumu (haritaya çizilir), komşu binalar / yola cephe / arazi kullanımı (OpenStreetMap),
  ÇŞİDB çevre düzeni planı katmanları ve "yapılabilir / yapılamaz" uyarıları (tarım, mera, orman, sit, su havzası…).
- **Güneş ve gölge**: seçilen tarihte aralıklı saatlerle güneş yüksekliği / yönü, önerilen yapının gölge boyu,
  komşu binaların parsele düşürdüğü gölge oranı; haritaya gölge poligonu ve güneş yönü çizimi.
- **3B görünüm**: uydu zeminli three.js sahnesi; komşu binalar, kat kat yapı kütlesi, saat/tarih kaydırmalı
  güneş ışığı ve gölge; **dış**, **iç** (kat seçerek içeriden bakış) ve **kesit** modları.
- **Google Earth** sekmesi: Google Maps anahtarı varsa fotogerçekçi 3B (Photorealistic 3D Tiles), yoksa
  anahtarsız Google uydu gömmesi + Google Earth / Street View bağlantıları.

## Klasörler

| Yol | İçerik |
|---|---|
| `app.cjs` | cPanel/Passenger başlangıç dosyası (ES modül sunucuyu yükler) |
| `server/` | Express API: giriş, TKGM köprüsü, parsel arşivi, OSM köprüsü (`/api/osm`), yapılandırma (`/api/config`), AI analiz, emsal, yoğunluk |
| `worker/` | TKGM sorguları için Python köprüsü (`requests` gerekir) |
| `dist/` | Tapu Atlas arayüzü. `index.html`, `ayar.js`, `harita.js`, `parsel.js`, `paneller.js`, `sunucu.js` + yeni `yapi.js`, `gunes.js`, `ucb.js`; `lib/` içinde Leaflet, three.js, turf, SunCalc |
| `dist/data/cdp_wms.json` | ÇŞİDB çevre düzeni planı WMS alan/katman listesi |
| `db/schema.sql` | MySQL şeması (SQLite tabloları `server/db.mjs` içinde otomatik kurulur) |
| `docs/` | Tapu Atlas geliştirici notu, kurulum notu, eski araç betikleri |

## Yerelde çalıştırma

```bash
npm install
pip install -r worker/requirements.txt
cp .env.example .env     # APP_PASSWORD doldurun
APP_PASSWORD=uzun-bir-sifre PORT=3001 BASE_PATH= node app.cjs
```

Tarayıcıda `http://localhost:3001/` → şifre → haritada bir parsele tıklayın.

## Sunucuya kurulum (cPanel / Hestia)

`KURULUM_CPANEL.md` adımları aynen geçerlidir; uygulama kökü bu depodur, `dist/` artık Tapu Atlas arayüzüdür.
`.env` içine ek olarak:

- `TKGM_COORDINATE_ENABLED=true` — haritaya tıklayınca sunucu üzerinden koordinat → parsel sorgusu.
- `GOOGLE_MAPS_API_KEY=` — isteğe bağlı; Google Cloud projesinde **Maps JavaScript API** ve **Map Tiles API**
  açık, faturalandırma etkin olmalı. Anahtarı HTTP yönlendiren (referrer) ile `https://alanadiniz/*` olarak sınırlayın.
  (Google **Earth Engine** anahtarı bu iş için gerekli değildir; Earth Engine ayrı bir üründür.)
- `CESIUM_ION_TOKEN=` — isteğe bağlı; 3B penceresindeki **Gerçek 3B** sekmesi (Google fotogerçekçi 3B şehir modeli, CesiumJS ile). ion.cesium.com'da ücretsiz hesap açın, Asset Depot'tan *Google Photorealistic 3D Tiles* öğesini hesabınıza ekleyin, Access Tokens'tan token oluşturup Allowed URLs'e site adresini yazın. Community planı kişisel/ticari olmayan kullanım içindir (ayda ~1.000 oturum); ticari kullanımda ücretli Cesium planı ya da faturalı `GOOGLE_MAPS_API_KEY` gerekir.
- `SCAN_DIR`, `SCAN_MAX_MB` (600), `SCAN_MAX_TOTAL_GB` (5), `SCAN_CHUNK_MB` (4) — isteğe bağlı; 3B penceresindeki **Saha taraması** (telefon/drone videosundan üretilmiş Gaussian splat dosyalarını parsele oturtma). Dosyalar parça parça yüklenir ve `data/scans` altında saklanır; Nginx 413 hatası verirse `SCAN_CHUNK_MB=1` yapın. Bilgisayardan açılan dosyalar sunucuya hiç gönderilmeden de görüntülenebilir.
- `THA_BASE_URL=` — THA/parsel karolarını sunan harita sunucusu adresi (varsa). Boşsa THA katmanları boş kalır,
  diğer her şey çalışır.
- `OVERPASS_URL=` — isteğe bağlı farklı Overpass (OSM) sunucusu.

`.env`, `data/` (SQLite) ve log dosyaları depoya girmez (`.gitignore`).

## Bilinen sınırlar

- "Neler yapılır yapılamaz" hesabı ön değerlendirmedir; bağlayıcı TAKS/KAKS/çekme yalnız belediye imar durum
  belgesinden ve onaylı 1/1000 plan notundan alınır. 1/1000 planlar halka açık API ile gelmediğinden değerler
  tip seçimi/elle giriş ile verilir; ÇŞİDB WMS yalnız 1/25.000–1/100.000 çevre düzeni planıdır.
- Gölgeler düz zemin varsayımıyla hesaplanır; komşu bina yükseklikleri OSM'de yoksa kat sayısından türetilir.
- "İç görünüm" gerçek bina içi değil, önerilen kütlenin kat planı ve pencere bandından çevreye/güneşe bakıştır.
- TKGM kullanım koşulları: toplu/otomatik tarama yapmayın; günlük sınır dolarsa sorgu sunucuya düşer.

## Otomatik tarama (açık kaynaklar)

Haritada bir parsel seçildiğinde, sunucu bağlıysa aşağıdakiler kendiliğinden sorgulanır; kartta durum şeridi (İmar · Kot · Çevre · Emsal · TKGM · Plan) gösterilir:

- **Belediye imarı (Netcad KEOS):** `server/belediye.mjs`. Belediyenin herkese açık KEOS sayfasının kullandığı NetGIS servisleriyle parsel TKGM mahalle kimliği + ada + parsel ile bulunur; 1/1000 plan fonksiyonu, kat adedi, Hmax, nizam, bahçe mesafeleri, plan notları ve parseldeki binalar alınır. Bilinen adresler `KEOS_BILINEN` listesinde; listede olmayan ilçeler için `keos.<ilce>.bel.tr`, `webgis.<ilce>.bel.tr`, `kbs.<ilce>.bel.tr` denenir. Parsel başına sorgu yapılır ve 7 gün önbelleğe alınır; toplu indirme yapılmaz. Belediyede emsal yoksa değer uydurulmaz.
- **TKGM alım-satım yoğunluğu:** `/api/auto/tkgm-satis`; son 4 yıl, parselin 500 m / 1 km / 3 km çevresi. Eksik yıllar TKGM'den çekilip veritabanına yazılır.
- **ÇŞİDB çevre düzeni planı:** `/api/cdp/:kod` (TUCBS servisi tarayıcıya CORS izni vermediği için sunucu üzerinden).
- OpenStreetMap çevre ve risk, Copernicus DEM kot, emsal ilan arşivi.
