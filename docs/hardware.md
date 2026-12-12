# Donanım Alışveriş Listesi (Odak Koçu Kulak Klipsi, ilk prototip)

> Fiyat ve stok bu belgede yok. **Satın almadan önce güncel stok, fiyat ve kart sürümü doğrulanmalı.**
> Modüller için pimli (header'lı) sürümler lehimsiz bağlanır. **İstisna: pil.** XIAO'da pil soketi yok, pil kablosu kartın arkasındaki BAT+/BAT- pedlerine lehimlenir (lehim havyası veya hazır lehimli pil kablosu gerekir).

| # | Parça | Ne için | Zorunlu mu |
|---|---|---|---|
| 1 | **Seeed XIAO nRF52840 Sense** (pimli) | Ana kart. Bluetooth, hareket sensörü (LSM6DS3TR-C), pil şarj devresi hazır; çok küçük | Evet |
| 2 | **MAX30102 modülü** | Kulakta nabız (ışıkla ölçüm) | İsteğe bağlı. Yoksa skor hareket + butonla çalışır |
| 3 | **MAX30205 sıcaklık modülü** (TMP117 değil: ölçeği farklı, firmware desteklemiyor) | Doğru cilt sıcaklığı ve güvenlik kapanması | İsteğe bağlı. Yoksa kayıtta "sıcaklık yok" yazar ve **termal kapanma çalışmaz**; sensörsüz cihazı uzun süre takmayın |
| 4 | **DRV2605L sürücü kartı + madeni para tipi titreşim motoru** | Titreşim desenleri (uyarı, onay) | Evet |
| 5 | **100-200 mAh tek hücreli LiPo pil** (korumalı devreli) | Taşınabilir güç; kartın arka pedlerine lehimlenir | Evet |
| 6 | **Tek buton** (dokunmatik buton, 6 mm) | Oturum başlat/bitir, "dağıldım", sessiz mod | Evet |
| 7 | Breadboard, jumper kablo, kısa (10-15 cm) uzatma kablosu | Prototip bağlantısı; nabız sensörünü kulak/ense arasında denemek için | Evet |
| 8 | Bilgisayara bağlamak için USB-C kablo | Programlama ve şarj | Evet |

## Bağlantı özeti (I2C)

MAX30102, MAX30205 ve DRV2605L aynı I2C hattına (SDA/SCL) bağlanır. Buton, `D1` ile GND arasına bağlanır (kart içi pull-up kullanılır). Hareket sensörü kartın üstünde hazırdır.

## Konum denemesi

Aynı kart ve nabız sensörü kısa kabloyla hem **kulak arkasında/kulak memesinde** hem **ensede** denenir. Hangisinde nabız kullanılabilir çıkarsa tasarım ona göre kilitlenir. Sonuç aşağıya yazılacak:

- Kulak arkası/kulak memesi: _henüz denenmedi_
- Ense: _henüz denenmedi_

## Pil süresi ölçümü

Hedef 8 saat (kesin gereksinim değil). Donanım gelince ilk oturumda ölçülür ve buraya yazılır:

- Ölçülen süre: _henüz ölçülmedi_
- Nabız LED penceresi: her dakika başında 15 sn (`hw_sensors.cpp`)

## Bluetooth ve veri

- Bluetooth **varsayılan olarak kapalı (görünmez)**. Açılışta ve oturum dışındayken (oturum yokken) butona **uzun basınca** 2 dakika görünür olur, sonra kapanır. Bağlıyken kapanmaz.
- Komutlar (Nordic UART benzeri metin servisi, satır sonu ile): `TIME <epoch_ms>` saati ayarlar, `CSV` kaydı küçük parçalarla gönderir, `CLEAR` kaydı siler.
- CSV sütunları: `t_device_ms,t_epoch_ms,score_estimate,pulse,temp,event`. `event`: `start`, `minute`, `mark`, `end` (`end` satırındaki skor oturumun ortalamasıdır).
- Kayıt cihazın RAM'inde tutulur ve **en fazla 2000 satır**; dolunca en eski satırlar silinir (yaklaşık 4-5 çalışma günü). Cihaz sıfırlanırsa veya pil biterse kayıt **kaybolur**; aktarmadan önce pili boşaltmayın.

## Bilinen sınırlar (v1)

- Bluetooth eşleştirme şifresi `firmware/src/hw_config.h` içinde sabit. Gerçek kullanımdan önce cihaza özel hale getirilmeli.
- Kart "şarj oluyor" bilgisini USB gücünün varlığından çıkarır (şarj devresinin durum pinini değil). USB takılıyken oturum başlamaz. Oturum sırasında USB takılırsa oturum sürer.
- Kalibrasyon ("ilk 3 oturum") RAM'de; cihaz sıfırlanırsa baştan başlar.
- Butonda gürültü (debounce) filtresi yok; gerçek buton bağlanınca ilk eklenecek şey bu.
- Hareket sensörü okunamazsa skor sabit kalır ve cihaz bunu bildirmez; açılışta seri çıktıdan kontrol edin.
- Bu belge ve donanım katmanı kartsız yazıldı; derleme dışında doğrulanmadı. Nabız vuruş algılama (SparkFun `checkForBeat`, 25 Hz) kartla ayrıca doğrulanmalı.
