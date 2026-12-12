# Odak Koçu: Kulak Klipsi Firmware Tasarımı

Tarih: 2026-12-12
Durum: Onay bekliyor

## Amaç ve neden

Ders çalışan biri, geçmişte Concerta benzeri bir ilaçla elde ettiği ekstra odağı ilaçsız ve güvenli bir şekilde desteklemek istiyor. Kulak arkasına veya kulak memesine takılan küçük bir klips cihaz, çalışırken kullanıcının duruşunu, hareketini, cilt sıcaklığını ve nabzını izler. Dikkat dağıldığına dair işaretler görünce hafif bir titreşimle uyarır, çalışma süresini ve mola zamanlarını önerir.

Cihaz hiçbir sinire veya vücuda elektrik vermez. Sadece ölçer ve titreşimle geri bildirim verir.

## Hedefler

- Kulak arkasına/kulak memesine takılan, gün boyu rahat taşınan bir klips prototipi için firmware.
- Duruş (baş eğimi), hareket, nabız ve cilt sıcaklığından bir "odak skoru" hesaplamak.
- Skor uzun süre düşük kalınca veya çalışma süresi dolunca hafif titreşimle haber vermek.
- Kullanıcının "şu an dağıldım" diye işaret verebileceği bir buton ile cihazı kişiye göre ayarlamak (kalibrasyon).
- Çalışma oturumlarını (süre, mola, skor) cihazda saklamak ve telefona aktarmak.
- Donanım olmadan da geliştirilip test edilebilmek (simülasyon-önce).

## Hedef dışı (non-goals)

- Elektriksel veya başka türde sinir uyarımı. İleride ayrı bir proje olarak, uzman desteğiyle ele alınır.
- Teşhis veya tedavi (ADHD dahil) ve her türlü tıbbi iddia.
- "Concerta kadar etkili" gibi performans vaatleri.
- Bulut, hesap sistemi, sosyal özellikler.

## Anti-hedefler (teknik olarak çalışsa da başarısızlık sayılır)

- Sürekli titreşip çalışmayı bölen, kullanıcıyı bunaltan cihaz.
- Odak skorunu kesin bir ölçüm gibi sunmak. Skor bir tahmindir ve öyle gösterilmelidir.
- Sağlık verisinin kullanıcının izni dışında cihazdan ve telefondan çıkması.
- Cilt tahrişi veya aşırı ısınma. Ölçüm yapan elektronik dışında bir şey ısıtmamalı.

## Kısıtlar

- Donanım yok: kullanıcının elinde kart, sensör veya lehim ekipmanı bulunmuyor. Alışveriş listesi tasarımın parçası.
- Küçük pilli, uzun çalışma süresi gerekiyor (hedef: bir ders gününü şarj etmeden geçirmek, en az 8 saat).
- Cilt teması: nabız sensörü hareketten etkilenir (kulakta daha az), bu yüzden skor tek sensöre dayanmamalı.
- Klips konumu: kulak arkası/kulak memesi. Ense sürümü ileride ayrı bir varyant olabilir.
- Veriler yalnızca cihazda ve kullanıcının telefonunda kalır.

## Yaklaşımlar

1. **Odak koçu (sadece ölçer): SEÇİLDİ.** Sensörler ve titreşim geri bildirimi. Düşük risk, bugün prototiplenebilir.
2. Ölçer ve hafif uyarıcı. Tıbbi cihaz düzenlemelerine ve klinik teste girer, riskli ve uzun. Seçilmedi.
3. Sadece uyarım. Cihaz neyi etkilediğini ölçemez. Seçilmedi.

## Kullanıcının verdiği kararlar

- Yaklaşım 1 (sadece ölçer) seçildi.
- Elektrik verilmeyecek.
- Elinde hiç donanım yok.
- Cihaz kulak arkasına/kulak memesine takılan bir klips olacak (ilk fikir ense idi; nabız ölçümü orada zayıf, bilek ise saatlerle dolu olduğu için pazarlama açısından ayırt edici değil).
- Çalışma düzeni 45 dakika çalışma, 5 dakika mola.

## Benim önerdiğim kararlar (kullanıcı onayına açık)

Aşağıdaki donanım ve yazılım seçimleri benim önerimdir, satın almadan önce güncel stok ve fiyatla doğrulanmalıdır.

**Donanım (başlangıç alışveriş listesi):**
- Ana kart: Seeed XIAO nRF52840 Sense. Bluetooth, hareket sensörü (IMU), mikrofon ve pil şarj devresi hazır geliyor, çok küçük.
- Nabız sensörü: MAX30102 modülü (ışıkla nabız ölçer).
- Cilt sıcaklığı: MAX30205 veya TMP117 sıcaklık sensörü modülü (nabız sensörünün kendi sıcaklık ölçümü cilt sıcaklığı için yeterince doğru değil).
- Titreşim: küçük madeni para tipi titreşim motoru ve DRV2605L sürücü kartı.
- Pil: 100-200 mAh tek hücreli LiPo, JST bağlantılı.
- Buton ve breadboard veya prototip kartı, kablolar.
- Lehim ekipmanı gerekmeyecek şekilde pimli modüller tercih edilir.

**Yazılım:**
- Dil: C++ (Arduino çerçevesi, PlatformIO ile).
- Mimari: iki katman.
  - Çekirdek kütüphane: odak skoru, mola mantığı, oturum kaydı. Donanımdan bağımsız, bilgisayarda test edilir.
  - Donanım katmanı: sensör okuma, titreşim, Bluetooth. İnce tutulur.
- Test: çekirdek kütüphane için bilgisayarda çalışan otomatik testler. Sahte ve kayıttan oynatılan sensör verisi ile skor davranışı doğrulanır.
- Telefon: ilk sürümde hazır bir Bluetooth uygulaması ile oturum verisini okuma. Özel mobil uygulama sonraki aşama.

**Odak skoru (ilk sürüm, sade):**
- Girdiler: baş eğimi değişimi, hareket yoğunluğu (huzursuzluk), nabız değişkenliği, buton işaretleri.
- Hesap: kural tabanlı, ağırlıklı skor. Kalibrasyon butonu ile eşikler kişiye göre ayarlanır.
- Çıktı: 0-100 arası tahmini skor, dağılma olasılığı yüksekse titreşim.
- Titreşim kuralı: art arda en az 10 dakika arayla, hafif ve kısa. Kullanıcı bastığında bir süre sessiz mod.
- Makine öğrenmesi şimdilik yok. Yeterli veri toplandığında sonraki sürümde değerlendirilir.

**Veri ve gizlilik:** Cihaz ve telefon dışına veri gönderilmez. Bluetooth bağlantısı eşleştirme ister.

## Geliştirici kararına bırakılanlar

- Skor formülündeki ağırlıkların ve eşiklerin ince ayarı.
- Kod yapısının ayrıntıları, dosya düzeni ve test araçlarının seçimi.
- Titreşim desenlerinin süreleri.
- Ensede taşımak için fiziksel kılıf ve bağlantı yöntemi (bu belge sadece yazılımı kapsar).

## Başarı ölçütü

- Çekirdek kütüphane testleri bilgisayarda geçer: sahte "odaklı" ve "dağınık" veri setlerinde skor beklenen yönde değişir.
- Donanım geldiğinde sensör katmanı çalışır, cihaz bir oturum boyunca veri kaydeder ve en az bir gerçek çalışma oturumunda titreşim uyarıları kullanıcıyı bunaltmadan çalışır.

## Gözden geçirme sonrası eklenen kararlar (benim kararlarım)

Belgeyi okuyan bağımsız bir mühendisin sorularına verdiğim cevaplar. Hepsi kullanıcı onayına açıktır.

1. **Doğrulama:** Gerçek doğruluk ancak kullanıcının kendi oturumlarıyla ölçülebilir. v1'de ham sensör kaydı ve "dağıldım" işaretleri cihazda saklanır (yalnızca yerel, kullanıcı silebilir). Sahte veri setleri sadece "skor doğru yöne gidiyor mu" testidir. Gerçek başarı için 3-5 çalışma oturumu verisiyle eşikler ayarlanır. Skorun doğruluğu için sayısal hedef konmaz, amaç kullanıcıyı gereksiz uyarmamaktır.
2. **Sensör önceliği:** Birincil sinyal hareket sensörüdür (baş duruşu ve huzursuzluk). Kulakta nabız ensedekinden çok daha güvenilirdir ve sıcaklık da orada doğru ölçülür, yine de nabız ve cilt sıcaklığı destek sinyali olarak kalır. Nabız kullanılamazsa skor hareket ve buton ile çalışır ve oturum kaydına "nabız yok" yazılır. Sıcaklık v1'de sadece kaydedilir, skora girmez. Alışveriş listesinde nabız ve sıcaklık parçaları "isteğe bağlı, ucuz" olarak işaretlenir.
3. **Pil:** 8 saat hedeftir, kesin gereksinim değildir. Nabız sensörü LED'i periyodik açılır (örneğin her dakika kısa pencere). Hareket sensörü düşük hızda örneklenir. Gerçek süre ilk prototipte ölçülür, gerekirse pil büyütülür.
4. **Çalışma ve mola:** Varsayılan 45 dakika çalışma, 5 dakika mola (kullanıcının kendi düzeni). Süreler değiştirilebilir. Oturum butona çift basınca başlar, uzun basınca biter. Süre dolma titreşimi, "en az 10 dakika arayla" kuralından muaftır (mola titreşimi ayrı ve ayırt edilebilir bir desendir).
5. **Buton:** Kısa basış "şu an dağıldım" işareti. Çift basış oturum başlat. Uzun basış oturumu bitir. Üç kısa basış 30 dakika sessiz mod. Her işlem farklı bir titreşim desenle onaylanır. Kalibrasyon: ilk 3 oturum boyunca biriken işaretler eşikleri ayarlar, ayrı bir kalibrasyon modu yoktur.
6. **Veri biçimi:** Cihazda oturum özeti ve dakikalık skor serisi tutulur. Telefona Nordic UART benzeri basit bir metin servisi ile CSV gönderilir (hazır uygulamalarla okunabilir). Eşleştirme: bağlayıcı eşleştirme (bonding) ve şifre doğrulaması.
7. **Saat:** Cihazda pil destekli saat yok. Telefon bağlanınca saati ayarlar, bağlanmadıysa oturumlar cihaz çalışma süresiyle damgalanır ve sonra eşlenir.
8. **Yön:** Her oturum başında kısa bir referans alınır (kullanıcı dik oturup butona basar). Klips kulakta sabit durduğu için eğim kulak hattına göre göreli hesaplanır. Duruş, bu referansa göre göreli değişim olarak hesaplanır, mutlak açı gerekmez.
9. **Isı ve güvenlik:** Cilt temas eden parçalar pasif olarak soğuk kalmalıdır. Sıcaklık sensörü 40 °C üzerini okursa firmware LED'i ve titreşimi kapatıp uyarır. Cihaz şarj olurken oturum başlatılmaz, şarj sırasında takılmaz.
