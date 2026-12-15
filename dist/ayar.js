/* Tapu Atlas / XRE Parsel Sorgu ayarları.
   THA: THA/parsel karolarının ve veri dosyalarının (data/, tiles/) bulunduğu adres (sonunda / olmalı).
        Bu depoda karolar yoktur; './' iken yalnız data/cdp_wms.json yerelden gelir, THA karoları boş kalır.
        Harita sunucunuz varsa adresini yazın, ör. 'https://harita.ornek.com/'.
   TKGM: TKGM herkese açık servisi (tarayıcıdan; günlük sınır dolarsa XRE sunucusu üzerinden sorgulanır).
   OVERPASS: OpenStreetMap bina/arazi verisi (3B görünüm ve komşu binalar).
   GOOGLE_KEY: Google Maps Platform anahtarı. Boşsa sunucudan (/api/config) alınır; o da boşsa
        Google Earth sekmesi anahtarsız uydu gömmesi + Google Earth bağlantısı gösterir. */
window.AYAR={
 THA:'api/tha-katman/',
 TKGM:'https://cbsapi.tkgm.gov.tr/megsiswebapi.v3/api/',
 YUKSEKLIK:'https://api.open-meteo.com/v1/elevation',
 OVERPASS:'https://overpass-api.de/api/interpreter',
 GOOGLE_KEY:''
};
