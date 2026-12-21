# XRE Parsel Sorgu — eklenti geliştirme rehberi

Bu belge, uygulamaya **yeni bir özellik modülü** ekleyen geliştirici (ya da yardımcı ajan) içindir. Amaç: yeni özellikler
mevcut dosyalara dokunmadan, kendi dosyalarında yazılsın ve tek bir yerden bağlansın.

## 1. Genel yapı

| Katman | Yer | Not |
|---|---|---|
| Sunucu | `server/*.mjs` (Node ≥ 22.13, ESM, Express 4) | Giriş: `server/index.mjs`. Üretim: tek süreç, SQLite (`node:sqlite`), port 3020, `BASE_PATH=/parsel-sorgu` |
| Arayüz | `dist/*.js`, `dist/stil.css`, `dist/vireo.css`, `dist/index.html` | **Derleme yok.** Düz JS; ortak nesne `window.A`. Leaflet 1.9, turf 7 (`window.turf`) |
| Veri | `./data/` (çalışma klasörü; depoya girmez) | SQLite dosyası, yüklenen dosyalar, önbellekler |
| Betikler | `scripts/*.mjs` | Elle çalıştırılan bakım betikleri |

Kod stili: sıkışık ama okunur JS; **tanımlayıcılar ve yorumlar Türkçe**; noktalı virgül var; 1 boşluk girinti. Yeni dosyalarda
aynı üslup kullanılır ama aşırı sıkıştırmayın — okunabilirlik önce gelir. Bağımlılık eklemeyin (npm paketi yok); Node yerleşikleri
ve mevcut paketler (`express`, `puppeteer-core`) yeter.

## 2. Sunucu modülü kalıbı

```js
// server/ornek.mjs
import {tabloKur,upsertSql,islem,simdi,veriDizini,jsonOku,jsonYaz,placeKey} from './tablo.mjs';
import {gorevKaydet} from './gorev.mjs';

export async function ornekIslev(girdi){ /* diğer modüllerin de çağırabileceği saf işlev */ }

export function installOrnek(app,{pool,databaseMode,openaiResponse,takeAiQuota,extractOutput}){
 tabloKur(pool,databaseMode,[
  'CREATE TABLE IF NOT EXISTS ornek(id INTEGER PRIMARY KEY AUTOINCREMENT,anahtar VARCHAR(120) NOT NULL,veri TEXT,zaman VARCHAR(40),UNIQUE(anahtar))',
  'CREATE INDEX IF NOT EXISTS idx_ornek_zaman ON ornek(zaman)',
 ]);
 app.get('/api/ornek/:id',async(req,res)=>{ … res.json(…) });
 gorevKaydet('ornek-tara',{aciklama:'…',saat:'04:10',calistir:async()=>({islenen:0})});
}
```

Kurallar:
- **Kimlik doğrulama hazır:** `index.mjs` içinde `installAuth` önce çalışır; ondan sonra kaydedilen **bütün `/api/...` yolları oturum ister**
  ve başka siteden gelen yazma istekleri reddedilir. Modül ayrıca kontrol yazmaz. Kullanıcı kavramı yoktur (tek ortak şifre).
- **Gövde sınırı:** JSON gövdesi varsayılan 100 KB. Yükleme gibi büyük gövde alan yolları **`/api/yukle/<modul>/…`** altında açın: bu önek
  kendiliğinden 8 MB kabul eder (dosyalar JSON içinde base64 gider). Başka yol gerekiyorsa birleştirmeyi yapan kişiye bildirin; `index.mjs`'e dokunmayın.
- **Veritabanı:** `pool.execute(sql,params)` / `pool.query(sql,params)`. Dönüş: `SELECT` ile başlayan cümlelerde `[satırlar]`, diğerlerinde
  `[{insertId,affectedRows}]`. SQLite uyarlayıcısı **yalnız `SELECT` ile başlayan** cümlelerde satır döndürür (`WITH …` kullanmayın).
  Tablo kuralları `server/tablo.mjs` başındaki yorumda: kimlik `INTEGER PRIMARY KEY AUTOINCREMENT`, indeksli/UNIQUE sütunlar `VARCHAR(n≤191)`,
  zaman damgası `VARCHAR(40)` ISO metin (`simdi()`), JSON alanları `TEXT` (`jsonYaz` / `jsonOku`). Çoklu yazımda `islem(pool,databaseMode,f)`.
- **SQLite eşzamanlıdır** (çağrı süresince olay döngüsünü tutar): büyük işlerde 300–500 satırlık parçalar ve aralarında
  `await new Promise(r=>setTimeout(r,20))` kullanın (örnek: `server/veri.mjs`).
- **Dış istekler:** `fetch` + `AbortSignal.timeout(ms)`; `User-Agent: 'Mozilla/5.0 (compatible; XRE-Parsel-Sorgu/1.0)'` (başlık değerleri ASCII olmalı).
  Kibar olun: ana makine başına saniyede ≤ 2 istek, sonuçları önbelleğe alın (bellek + tablo), hata durumunda sessizce `available:false` dönün.
  İç ağa istek atacak kullanıcı girdili URL kabul etmeyin.
- **Yapay zekâ:** `openaiResponse(body)` → `{ok,data}`; metin için `extractOutput(data).text`; her çağrıdan önce `takeAiQuota()` (günlük sınır; `false`
  dönerse çağırmayın). `process.env.OPENAI_API_KEY` yoksa özelliğin yapay zekâsız kısmı çalışmaya devam etmelidir. Model: `process.env.OPENAI_MODEL||'gpt-4.1-mini'`
  (mevcut kullanım için `index.mjs` içinde `/api/analysis` ve `/api/imar/read` örneklerine bakın). Sayıları **kod** hesaplar; model yalnız yorumlar.
- **Zamanlanmış iş:** `gorevKaydet(ad,{aciklama,saat:'HH:MM' | aralikDk,ilkGecikmeSn,calistir})`. Durum `/api/gorev/durum`, elle tetikleme
  `POST /api/gorev/calistir/:ad`. `XRE_GOREVLER=false` iken zamanlama kapalıdır (testlerde böyle çalıştırın).
- **Dosya yükleme / kalıcı dosya:** `veriDizini('alt','klasor')` (varsayılan `./data/...`). Dosya adlarını kullanıcı girdisinden türetmeyin.
- **Gizlilik (KVKK):** kişi adı, telefon, e-posta gibi kişisel verileri dış kaynaklardan **toplamayın/saklamayın**. `veri.xresoftware` veritabanındaki
  `telefonlar` tablosu ve `ad_soyad` sütunu hiçbir koşulda okunmaz.
- **Gizli bilgi:** `.env` içeriğini günlüğe/yanıta yazmayın.

Mevcut yeniden kullanılabilir işlevler (içe aktarın, kopyalamayın):

| İşlev | Dosya | Ne verir |
|---|---|---|
| `placeKey(ad)` | `market.mjs` (ya da `tablo.mjs`) | Türkçe adı eşleştirme anahtarına çevirir (`"Yukarı Bahçelievler Mah."` → `yukari bahcelievler`) |
| `marketAnalysis(rows,parcel,kategori,centers)` | `market.mjs` | Emsal istatistiği (medyan, p25/p75, tahmin, emsal listesi) |
| `belediyeImar({province,district,mahalleId,mahalle,ada,parsel})` | `belediye.mjs` | Belediye e-İmar / KEOS imar özeti (`{available,ozet:{fonksiyon,emsal,taks,kat,hmax,planAdi,…},belge}`) |
| `depremOzet(lat,lng)` | `deprem.mjs` | 100 km içindeki M4+ depremler özeti |
| `cevreOzet(lat,lng,urls,butce_ms)` | `cevre.mjs` | Yakın tesis mesafeleri |
| `tkgmQuery(payload,{cacheMs})` | `tkgm-bridge.mjs` | TKGM il / ilçe / mahalle listeleri (sınır geometrisiyle) ve satış yoğunluğu. **Parsel sorgusu 18.12.2026'dan beri e-Devlet girişi ister; kullanmayın.** Çağrı başına Python süreci açılır: seyrek ve `cacheMs` ile kullanın |
| `mahalleMerkezListesi(il,ilce)` / `mahalleMerkezleri(il,ilce)` | `merkez.mjs` | İlçenin mahalleleri ve merkez koordinatları (`[{key,ad,lat,lng}]` / `{key:[lat,lng]}`); tabloda kalıcı |
| `parselAnahtar({il,ilce,mahalle,ada,parsel})` | `tablo.mjs` | Parselin modüller arası ortak anahtarı (`"ankara\|cankaya\|emek\|2758\|24"`); tarayıcıda `A.parselAnahtar(p)` aynı değeri verir |
| `belediyeParsel(...)`, `adaParselSorgu(...)` | `belediye-parsel.mjs`, `parsel-kaynak.mjs` | Parsel sınırı (arşiv → belediye sistemi). Toplu işlerde kullanmayın |
| `wgs84e(tanim,x,y)`, `wgs84ten(tanim,lat,lon)`, `tanimBul(epsg)` | `projeksiyon.mjs` | TM (ED50 / ITRF96) ↔ WGS84 dönüşümü |
| `thaDosya(dosya)` | `tha-kaynak.mjs` | THA/parsel karosu ve veri dosyası (disk → uzak) |

`comparables` tablosu (emsal ilanlar, ~190 bin satır): `source, listing_id, title, price, currency('TRY'), area, city, district, neighborhood,
city_key, district_key, neighborhood_key, category('arsa'|'konut'|'isyeri'|'diger'), url, imar, kaks, tapu, ada_parsel, listing_status('active'|'removed'),
captured_at, imported_at`. `parcels` tablosu: sorgulanmış parsellerin arşivi (`province,district,neighborhood,block_no,parcel_no,geometry,area_m2,…`).

## 3. Arayüz modülü kalıbı

```js
/* dist/ornek.js — kısa açıklama */
(function(){
const A=window.A,$=A.$,esc=A.esc;
const j=(yol,o)=>fetch('api/'+yol,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},o))
 .then(async r=>{const d=await r.json().catch(()=>null);if(!r.ok)throw Error(d&&d.error||('HTTP '+r.status));return d});
…
})();
```

- Tüm adresler **göreli** yazılır (`'api/…'`, `'img/…'`): uygulama `/parsel-sorgu/` altında çalışır.
- `A.sunucu` giriş yapılınca dolar; `A.sunucuHazir` (Promise) bağlantı kurulunca çözülür. Sunucu yoksa modül sessizce devre dışı kalmalı.
- **Seçili parsel:** `const p=A.sonParsel()` → `{id, f (GeoJSON Feature), q (özellikler), lat, lng, alan (çizimden m²), tk (tapu m², 0 olabilir), cevre, baslik, kot?}`.
  `p.q`: `ilAd, ilceAd, mahalleAd, mahalleId?, adaNo, parselNo, nitelik, alan, pafta, mevkii`. Parsel değişimini dinleme: `A.parselDinle(p=>{…})` (`p` null olabilir).
  Kayıtlı bir geometriyi haritada açma: `A.parselGoster(feature,true)` (TKGM'ye gitmez).
- **Panel:** `A.PNL.ad=el=>{…}` ve `A.BAS.ad='Başlık'`; açmak için `A.panel('ad')`. Sol menü düğmesi `index.html`'dedir
  (`<button data-t="ad">`): **düğmeyi birleştirmeyi yapan kişi ekler**, siz PNL/BAS'ı kaydedin ve hangi grupta, hangi ikonla istediğinizi bildirin.
  Panel işlevi her açılışta `el.innerHTML`'i baştan yazar; gecikmeli yazımlarda `if(!el.isConnected)return` denetimi yapın.
- **Harita:** `A.map` (Leaflet). Katman eklemek: `A.katmanlar['Ad']={l:[katman…],on:false,op:true}` (Katman panelinde kutu olarak çıkar; `op` saydamlık sürgüsü).
- **Biçimler:** `A.fa(m2)`, `A.fm(metre)`, `A.sayiTR(metin)`; para için `Number(x).toLocaleString('tr')+' TL'`.
- **Stil sınıfları (panel):** `.not` (soluk açıklama), `.dgm` (ana düğme; `.ikinci`, `.kucuk`, `.tam`), `.liste>li` (kart satırı), `.rozet`, `table.k` (anahtar-değer),
  `.sat` (yan yana alanlar), `label.e`, `.uy` / `.uyari-k` (uyarı kutusu), `.oto.ok|yok|hata` (durum hapı), `.grup>.s` (seçim satırları), `h3` (bölüm başlığı).
  Renk değişkenleri: `--x-zeytin`, `--x-altin`, `--x-ince`, `--x-soluk`, `--x-baslik`, `--x-yikama`, yarıçap `--x-r-md|lg|xl`, gölge `--x-golge-sm`.
  Yeni stiller modülün kendi `<style>` ekiyle ya da ayrı bir CSS dosyasıyla gelir (mevcut CSS dosyalarını düzenlemeyin).
- **Emoji ikon kullanmayın**, süslü/“yapay” görünümden kaçının: sade, kurumsal, veri odaklı. İkon gerekiyorsa satır içi SVG (24×24, `stroke=currentColor`, `fill=none`, kalınlık 1.6).

### Bağlantı noktaları (`dist/ek.js`)

| Çağrı | Sağlayıcı imzası | Nerede görünür |
|---|---|---|
| `A.raporBolum(ad,fn,sira)` | `fn(p,secenek)` → `'<section class=bolum><h2>Başlık</h2>…</section>'` ya da `''` | PDF raporu (çevre bölümünden sonra, `sira` ile sıralı) |
| `A.kontrolKutu(ad,fn,sira)` | `fn(p)` → `{bas,durum,deger,acik?}` ya da dizi | Raporun “Teknik ve plan kontrolleri” ızgarası + Çevre panelinde “Resmî kayıt ve plan kontrolleri” |
| `A.aiEkVeri(ad,fn)` | `fn(p)` → küçük JSON (`kaynak` alanı olsun) | Yapay zekâ analizine `xreHesaplari.ek.<ad>` olarak gider |
| `A.kartEk(ad,fn,sira)` | `fn(p,{bant,dugmeler})` | Parsel kartı: `bant` içine `<div class="ek-bant kirmizi|turuncu|temiz"><b>…</b><small>…</small></div>`, `dugmeler` içine `<button>` |
| `A.panelEk(panelAd,ad,fn,sira)` | `fn(kutu,p)` | Mevcut bir panelin (`deger`, `cevre`, `ai`, …) sonuna bölüm. `kutu` size ayrılmış `<div class=pnl-ek>`; içine `<h3>` + içerik yazın. Panel yeniden çizilse de kalır; parsel değişiminde kendi kutunuzu `A.parselDinle` ile yenileyin |
| `A.raporSon(ad,fn,sira,sure)` | `fn(html,p,secenek)` → tam rapor HTML'i ya da `null` | Rapor üretildikten sonra çalışır (boyut, danışman, ekler, dil). Çıktı `</html>` ile bitmeli; hata/süre aşımında atlanır |
| `A.menuEkle({ad,baslik,grup,svg,sira})` | — | Sol menüye düğme ekler (`grup`: `Parsel`, `Harita`, `Analiz` ya da yeni ad). Panel içeriği `A.PNL[ad]`. Okunmamış sayısı: `A.menuRozet(ad,n)` |
| `A.raporPencere=(p,{dugme,tur})=>…` | — | Tanımlıysa Rapor düğmeleri önce bunu çağırır (seçenek penceresi); pencere `A.raporPdf(p,dugme,secenek)` / `A.rapor(p,secenek)` çağırır |

`durum`: `'temiz'` (yeşil) · `'turuncu'` · `'kirmizi'` · `'bilinmiyor'` (gri). Sağlayıcılar `async` olabilir; 8–12 sn içinde dönmezse yok sayılır.
`secenek`: `{dil:'tr'|'en'|…, boyut:'ozet'|'standart'|'tam', …}` (boş olabilir). Sağlayıcı kendi sunucu çağrısını **parsel başına önbelleğe almalıdır**
(rapor, panel ve analiz aynı veriyi ister).

### Rapor (PDF) kuralları
- Rapor HTML'i `dist/parsel.js` içindeki `A.raporHtml(p,secenek)` üretir; sunucu `server/pdf.mjs` ile Chromium'da basar.
- Her bölüm `data-b` kimliği taşır: `kapak, konum, tapu, koordinat, gorsel, imar, kontrol, deger, deprem, cevre, ek-<ad>, uydu-yil, ai, kaynaklar`.
  Son-işlemciler bölümleri bu kimlikle bulur (ör. özet raporda bazılarını çıkarmak). `A.raporBolum` ile eklenen bölüm kendiliğinden `ek-<ad>` olur.
- Bölümlerde kullanılabilen sınıflar: `section.bolum`, `h2`, `h3`, `table` (ilk sütun etiket), `table.liste-t` (çok sütunlu; `th` kullanın), `.kkg>.kk` kutuları,
  `.gr` (yan yana görseller), `figure.c>.g` + `figcaption`, `.ikili` (iki sütun), `p.kaynak` (küçük kaynak notu), `.yeni-sayfa` (sayfa başı).
- **Dış görsel kullanmayın**: sunucu yalnız Esri karolarını ve uygulamanın `img/`, `lib/fonts/`, `api/tha-katman/` dosyalarını gömer; başka adresler boş çıkar.
  Harita/grafik gerekiyorsa satır içi SVG ya da tarayıcıda hazırlanmış `data:` adresi kullanın. JavaScript raporda çalışmaz.
- Her bölümün sonunda kaynağı ve tarihi belirten `p.kaynak` olsun. Resmî belge yerine geçmediğini abartısız belirtin.

## 4. Birleştirme
Modül dosyaları hazır olunca birleştirmeyi yapan kişi şunları ekler; modül yazarı **yalnız kendi yeni dosyalarını** oluşturur ve şunları bildirir:
1. `server/index.mjs`: `import {installX} from './x.mjs'` ve `installX(app,{…})` çağrısı (hangi bağımlılıklar gerekli).
2. `dist/index.html`: `<script src="x.js?v=1"></script>` (sıra: `kabuk.js`'ten sonra). Menü düğmesini modül `A.menuEkle` ile kendisi ekler.
3. `LARGE_BODY` yolları, `.env.example` satırları, yeni `.gitignore` girdileri, kurulumda gereken sistem paketi.

## 5. Test
- Sözdizimi: `node --check dosya`.
- Sunucu: `SQLITE_PATH=/tmp/…/t.sqlite XRE_DATA_DIR=/tmp/…/data APP_PASSWORD=testtesttest1234 PORT=39xx VERI_SYNC=false XRE_GOREVLER=false node server/index.mjs`
  (her ajan **kendi portunu, kendi SQLite dosyasını ve kendi veri klasörünü** kullanır). Giriş: `POST /api/auth/login {"password":"testtesttest1234"}` → çerez
  (yazma isteklerinde `Origin: http://127.0.0.1:39xx` başlığı gerekir).
- **Henüz `index.mjs`'e bağlanmamış modülü denemek:** `XRE_EK_MODULLER="./ornek.mjs#installOrnek"` ortam değişkeni (virgülle birden çok). Modül `installOrnek(app,{pool,databaseMode,basePath,openaiResponse,takeAiQuota,extractOutput})` ile çağrılır.
- **Gerçekçi test verisi:** `node scripts/test-veri.mjs /tmp/…/fx` → `veri.db` (≈24 bin sahte ilan, fiyat geçmişi) ve `t.sqlite` (97 mahalle merkezi + aktarılmış emsaller).
  Sonra `SQLITE_PATH=/tmp/…/fx/t.sqlite VERI_DB_PATH=/tmp/…/fx/veri.db …` ile başlatın. Üretim verisi içermez.
- Arayüz dosyanızı sayfaya denemede `page.addScriptTag({url:'ornek.js'})` ile yükleyin (index.html'e dokunmadan); menü düğmesini `A.menuEkle` ile kendiniz ekleyin.
- Arayüz: Playwright (`require('playwright')`, chromium kurulu). Giriş alanı `#gsifre`. Örnek parsel:
  `A.parselGoster({type:'Feature',properties:{ilAd:'Muğla',ilceAd:'Bodrum',mahalleAd:'Yeniköy',adaNo:'1100',parselNo:'1',alan:'513,08',nitelik:'Arsa'},geometry:{type:'Polygon',coordinates:[[[27.422271,37.038596],[27.422332,37.038587],[27.422496,37.038603],[27.422461,37.038823],[27.422402,37.038854],[27.422265,37.038824],[27.422271,37.038596]]]}},true)`.
- Sayfa hatası (`pageerror`) kalmamalı. Dış kaynak erişilemezse özellik sessizce “veri alınamadı” demeli, uygulamayı bozmamalı.
- Üretim sunucusu Türkiye'dedir; geliştirme ortamından erişilemeyen kaynaklar için `scripts/` altına tek başına çalışan bir **sınama betiği** bırakın.
