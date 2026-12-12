# Odak Koçu: Ense Sensörü Firmware Tasarımı

Tarih: 2026-12-12
Durum: Onay bekliyor

## Amaç ve neden

Ders çalışan biri, geçmişte Concerta benzeri bir ilaçla elde ettiği ekstra odağı ilaçsız ve güvenli bir şekilde desteklemek istiyor. Ensede (boyun arkası) taşınan küçük bir cihaz, çalışırken kullanıcının duruşunu, hareketini, cilt sıcaklığını ve nabzını izler. Dikkat dağıldığına dair işaretler görünce hafif bir titreşimle uyarır, çalışma süresini ve mola zamanlarını önerir.

Cihaz hiçbir sinire veya vücuda elektrik vermez. Sadece ölçer ve titreşimle geri bildirim verir.

## Hedefler

- Ense bölgesine takılabilen, gün boyu rahat taşınan bir prototip cihaz için firmware.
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
- Cilt veya kıyafet teması: nabız sensörü hareketten kolay etkilenir, bu yüzden skor tek sensöre dayanmamalı.
- Veriler yalnızca cihazda ve kullanıcının telefonunda kalır.

## Yaklaşımlar

1. **Odak koçu (sadece ölçer): SEÇİLDİ.** Sensörler ve titreşim geri bildirimi. Düşük risk, bugün prototiplenebilir.
2. Ölçer ve hafif uyarıcı. Tıbbi cihaz düzenlemelerine ve klinik teste girer, riskli ve uzun. Seçilmedi.
3. Sadece uyarım. Cihaz neyi etkilediğini ölçemez. Seçilmedi.

## Kullanıcının verdiği kararlar

- Yaklaşım 1 (sadece ölçer) seçildi.
- Elektrik verilmeyecek.
- Elinde hiç donanım yok.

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
