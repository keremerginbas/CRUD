# Donanım Alışveriş Listesi (Odak Koçu Kulak Klipsi, ilk prototip)

> Fiyat ve stok bu belgede yok. **Satın almadan önce güncel stok, fiyat ve kart sürümü doğrulanmalı.**
> Modüller için pimli (header'lı) sürümler lehimsiz bağlanır. **İstisna: pil.** XIAO'da pil soketi yok, pil kablosu kartın arkasındaki BAT+/BAT- pedlerine lehimlenir (lehim havyası veya hazır lehimli pil kablosu gerekir).

| # | Parça | Ne için | Zorunlu mu |
|---|---|---|---|
| 1 | **Seeed XIAO nRF52840 Sense** (pimli) | Ana kart. Bluetooth, hareket sensörü (LSM6DS3TR-C), pil şarj devresi hazır; çok küçük | Evet |
| 2 | **MAX30102 modülü** | Kulakta nabız (ışıkla ölçüm) | İsteğe bağlı. Yoksa skor hareket + butonla çalışır |
| 3 | **MAX30205 veya TMP117 sıcaklık modülü** | Doğru cilt sıcaklığı ve güvenlik kapanması | İsteğe bağlı. Yoksa kayıtta "sıcaklık yok" yazar, termal kapanma devre dışı kalır |
| 4 | **DRV2605L sürücü kartı + madeni para tipi titreşim motoru** | Titreşim desenleri (uyarı, onay) | Evet |
| 5 | **100-200 mAh tek hücreli LiPo pil** (korumalı devreli) | Taşınabilir güç; kartın arka pedlerine lehimlenir | Evet |
| 6 | **Tek buton** (dokunmatik buton, 6 mm) | Oturum başlat/bitir, "dağıldım", sessiz mod | Evet |
| 7 | Breadboard, jumper kablo, kısa (10-15 cm) uzatma kablosu | Prototip bağlantısı; nabız sensörünü kulak/ense arasında denemek için | Evet |
| 8 | Bilgisayara bağlamak için USB-C kablo | Programlama ve şarj | Evet |

## Bağlantı özeti (I2C)

MAX30102, MAX30205/TMP117 ve DRV2605L aynı I2C hattına (SDA/SCL) bağlanır. Buton, `D1` ile GND arasına bağlanır (kart içi pull-up kullanılır). Hareket sensörü kartın üstünde hazırdır.

## Konum denemesi

Aynı kart ve nabız sensörü kısa kabloyla hem **kulak arkasında/kulak memesinde** hem **ensede** denenir. Hangisinde nabız kullanılabilir çıkarsa tasarım ona göre kilitlenir. Sonuç aşağıya yazılacak:

- Kulak arkası/kulak memesi: _henüz denenmedi_
- Ense: _henüz denenmedi_

## Pil süresi ölçümü

Hedef 8 saat (kesin gereksinim değil). Donanım gelince ilk oturumda ölçülür ve buraya yazılır:

- Ölçülen süre: _henüz ölçülmedi_
- Nabız LED penceresi: her dakika başında 15 sn (`hw_sensors.cpp`)

## Bilinen sınırlar (v1)

- Bluetooth eşleştirme şifresi `firmware/src/hw_config.h` içinde sabit. Gerçek kullanımdan önce cihaza özel hale getirilmeli.
- Kart "şarj oluyor" bilgisini USB gücünün varlığından çıkarır (şarj devresinin durum pinini değil). USB takılıyken oturum başlamaz.
- Bu belge ve donanım katmanı kartsız yazıldı; derleme dışında doğrulanmadı.
