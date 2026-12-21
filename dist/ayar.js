/* Tapu Atlas / XRE Parsel Sorgu ayarları.
   THA: THA/parsel karolarının ve veri dosyalarının (data/, tiles/) bulunduğu adres (sonunda / olmalı).
        Bu depoda karolar yoktur; './' iken yalnız data/cdp_wms.json yerelden gelir, THA karoları boş kalır.
        Harita sunucunuz varsa adresini yazın, ör. 'https://harita.ornek.com/'.
   TKGM: TKGM servisi. 18 Aralık 2026'dan beri güncel sürüm v8.1'dir; eski sürümler "Uygulamayı güncelleyiniz" yanıtı verir.
         İl / ilçe / mahalle listeleri girişsiz açıktır; parsel sorgusu e-Devlet girişi ister (401) ve bu durumda
         arşiv, IKA ve belediye sistemleri kullanılır.
   OVERPASS: OpenStreetMap bina/arazi verisi (3B görünüm ve komşu binalar).
   GOOGLE_KEY: Google Maps Platform anahtarı. Boşsa sunucudan (/api/config) alınır; o da boşsa
        Google Earth sekmesi anahtarsız uydu gömmesi + Google Earth bağlantısı gösterir. */
window.AYAR={
 THA:'api/tha-katman/',
 TKGM:'https://cbsapi.tkgm.gov.tr/megsiswebapi.v8.1/api/',
 YUKSEKLIK:'https://api.open-meteo.com/v1/elevation',
 OVERPASS:'https://overpass-api.de/api/interpreter',
 GOOGLE_KEY:''
};
