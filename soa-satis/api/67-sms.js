// SMS (Netgsm): hesap bağlantısı, satış onayı / ödeme / vade hatırlatma mesajları ve gönderim kaydı.
// Uygulamanın tablolarını yalnız okur. Hesap bilgisi veri klasöründeki sms.json dosyasında durur ve dışarı verilmez.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const D = require('../db');
const { Hata, yonet, cagir, metin, KLASOR } = require('./63-sozlesme').ortak;

D.db.exec(`CREATE TABLE IF NOT EXISTS sms_is (id INTEGER PRIMARY KEY AUTOINCREMENT, anahtar TEXT UNIQUE, tur TEXT NOT NULL, lead_id TEXT NOT NULL DEFAULT '', tel TEXT NOT NULL, metin TEXT NOT NULL, durum TEXT NOT NULL, mesaj TEXT NOT NULL DEFAULT '', zaman INTEGER NOT NULL, olustu INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sms_son (k TEXT PRIMARY KEY, d TEXT);`);
try { D.db.exec('ALTER TABLE sms_is ADD COLUMN son INTEGER'); } catch { /* sütun zaten var */ }
try { D.db.exec('ALTER TABLE sms_is ADD COLUMN ref TEXT'); } catch { /* sütun zaten var */ } // açılan görevin kimliği: iş bitince kapatılabilsin
const DOSYA = path.join(KLASOR, 'sms.json'), ADRES = process.env.SMS_ADRES || 'https://api.netgsm.com.tr', ARA = Number(process.env.SMS_ARA) || 60e3, TOPLU = 30, EN = 480;
// kanal 'gorev' olanlar SMS göndermez, ilgili satışçıya görev açar. gun: vadeye göre gün sayısı (yon 'once' ya da 'sonra')
const SABLON = {
  karsilama: { grup: 'Müşteri', ad: 'SMS 01: Yeni müşteri başvurusu', metin: 'Sayın {ad}, {proje} projemize göstermiş olduğunuz ilgi için teşekkür ederiz. Bilgi talebiniz alınmıştır. En kısa sürede sizinle iletişime geçeceğiz. {firma}' },
  danisman: { grup: 'Müşteri', ad: 'Danışman atandığında (istenmedi, kapalı kalır)', metin: 'Sayın {ad}, sizinle danışmanımız {danışman} ilgilenecektir. {firma}' },
  randevu: { grup: 'Randevu', ad: 'SMS 03: Randevu oluşturuldu', metin: 'Sayın {ad}, {proje} satış ofisindeki randevunuz {tarih} saat {saat} olarak oluşturulmuştur. Sizi ağırlamaktan memnuniyet duyarız. Konum: {konum} {firma}' },
  randevu24: { grup: 'Randevu', ad: 'SMS 04: Randevudan 24 saat önce', metin: 'Sayın {ad}, yarın saat {saat} için planlanan {proje} satış ofisi randevunuzu hatırlatmak isteriz. Konum: {konum} İletişim: {telefon}' },
  randevu2: { grup: 'Randevu', ad: 'SMS 05: Randevudan 2 saat önce', metin: 'Sayın {ad}, bugün saat {saat} gerçekleşecek randevunuz için sizi {proje} satış ofisimizde bekliyoruz. Konum: {konum} {firma}' },
  randevuDegisti: { grup: 'Randevu', ad: 'SMS 06: Randevu değişikliği', metin: 'Sayın {ad}, {proje} satış ofisi randevunuz {tarih} saat {saat} olarak güncellenmiştir. Bilginize sunarız. {firma}' },
  gelmedi: { grup: 'Randevu', ad: 'SMS 07: Randevuya gelmeyen müşteri (1 saat sonra)', metin: 'Sayın {ad}, bugün sizi ağırlayamadık. Size uygun başka bir tarih için randevunuzu yeniden planlamaktan memnuniyet duyarız. İletişim: {telefon} {firma}' },
  ziyaret: { grup: 'Randevu', ad: 'SMS 08: Satış ofisi ziyareti sonrası (2 saat sonra)', metin: 'Sayın {ad}, satış ofisimizi ziyaret ettiğiniz için teşekkür ederiz. {proje} ile ilgili tüm sorularınız için bize {telefon} numarasından ulaşabilirsiniz. {firma}' },
  randevuTeyit: { grup: 'Randevu', kanal: 'gorev', ad: 'Randevu teyidi görevi', aciklama: 'Randevudan 24 saat önce danışmana teyit görevi açar; randevu daha yakınsa hemen. Teyit kaydedilince ya da randevu değişince görev kapanır. 12 saat kala hâlâ teyitsizse yöneticilere bildirim gider.', metin: '{ad}: {tarih} saat {saat} randevusunu teyit edin.' },
  katilim: { grup: 'Randevu', kanal: 'bildirim', ad: 'Randevuya geldi mi sorusu', aciklama: 'Randevu saatinden 15 dakika sonra “geldi” ya da “gelmedi” girilmediyse danışmana, 30 dakikada yöneticilere bildirim gider. Müşteriye mesaj gitmez.' },
  gelmediGorev: { grup: 'Randevu', kanal: 'gorev', ad: 'Gelmeyen müşteri için görev', aciklama: '“Gelmedi” işaretlendikten 2 saat sonra, yeni randevu alınmadıysa danışmana yeniden planlama görevi açar.', metin: '{ad}: randevuya gelmedi. Yeni randevu için arayın.' },
  opsiyon: { grup: 'Satış', ad: 'SMS 09: Rezervasyon oluşturuldu', metin: 'Sayın {ad}, {proje} projemizde {blok} blok {no} numaralı taşınmaz için rezervasyonunuz oluşturulmuştur. Rezervasyon bitiş tarihi: {tarih} {saat}. {firma}' },
  opsiyon24: { grup: 'Satış', ad: 'SMS 10: Rezervasyon bitimine 24 saat kala', metin: 'Sayın {ad}, {proje} projemizdeki rezervasyonunuzun süresi {tarih} {saat} itibarıyla sona erecektir. Detaylı bilgi için {telefon}. {firma}' },
  opsiyonBitti: { grup: 'Satış', ad: 'SMS 11: Rezervasyon süresi sona erdi', metin: 'Sayın {ad}, {proje} projemizdeki rezervasyon süreniz sona ermiştir. Güncel müsaitlik durumu ve detaylı bilgi için bizimle iletişime geçebilirsiniz. {telefon} {firma}' },
  kapora: { grup: 'Satış', ad: 'SMS 12: Kapora ödemesi alındı', aciklama: 'Açıklamasında “kapora” geçen ödeme onaylandığında gider; o ödeme için SMS 17 ayrıca gitmez.', metin: 'Sayın {ad}, {proje} projemiz için gerçekleştirdiğiniz {tutar} tutarındaki kapora ödemeniz onaylanmış ve kayıtlarımıza işlenmiştir. Teşekkür ederiz. {firma}' },
  satis: { grup: 'Satış', ad: 'SMS 13: Satış onayı ve tebrik', metin: 'Sayın {ad}, {proje} projemizden gerçekleştirdiğiniz satın alma işleminiz onaylanmıştır. Yeni yatırımınızın size ve ailenize hayırlı olmasını diler, bizi tercih ettiğiniz için teşekkür ederiz. {firma}' },
  hatirlat: { grup: 'Ödeme', ad: 'SMS 14: Vadeden önce', gun: 7, yon: 'once', metin: 'Sayın {ad}, {proje} ödeme planınız kapsamında {tarih} vadeli {tutar} ödemeniz bulunmaktadır. Bilginize sunarız. {firma}' },
  hatirlat2: { grup: 'Ödeme', ad: 'SMS 15: Vadeden 1 gün önce', gun: 1, yon: 'once', metin: 'Sayın {ad}, ödeme planınızdaki {tutar} tutarındaki ödemenizin vadesi yarındır. Ödemenizi gerçekleştirdiyseniz bu mesajı dikkate almayınız. {firma}' },
  vadegunu: { grup: 'Ödeme', ad: 'SMS 16: Ödeme günü', gun: 0, metin: 'Sayın {ad}, bugün {tutar} tutarındaki ödemenizin vade günüdür. Ödemenizi gerçekleştirdiyseniz bu mesajı dikkate almayınız. {firma}' },
  odeme: { grup: 'Ödeme', ad: 'SMS 17: Ödeme alındı', metin: 'Sayın {ad}, {tarih} tarihinde gerçekleştirdiğiniz {tutar} tutarındaki ödemeniz onaylanmış ve kayıtlarımıza işlenmiştir. Teşekkür ederiz. {firma}' },
  gecikti: { grup: 'Ödeme', ad: 'SMS 18: 1 gün gecikme', gun: 1, yon: 'sonra', sabit: true, metin: 'Sayın {ad}, {tarih} vadeli {tutar} tutarındaki ödemeniz kayıtlarımızda henüz görünmemektedir. Ödeme yaptıysanız dekontunuzu iletmenizi rica ederiz. {firma}' },
  gecikti3: { grup: 'Ödeme', ad: 'SMS 19: 3 gün gecikme', gun: 3, yon: 'sonra', sabit: true, metin: 'Sayın {ad}, ödeme planınıza ait {tutar} tutarındaki ödemenizin vadesi 3 gün geçmiştir. Ödemenizi gerçekleştirmenizi veya bizimle iletişime geçmenizi rica ederiz. {telefon} {firma}' },
  gecikti7: { grup: 'Ödeme', ad: 'SMS 20: 7 gün gecikme', gun: 7, yon: 'sonra', sabit: true, metin: 'Sayın {ad}, {tarih} vadeli {tutar} tutarındaki ödemeniz 7 gündür gecikmededir. Ödemenizle ilgili finans birimimizle iletişime geçmenizi rica ederiz. {telefon} {firma}' },
  gecikti15: { grup: 'Ödeme', ad: 'SMS 21: 15 gün gecikme', gun: 15, yon: 'sonra', sabit: true, toplam: true, aciklama: 'Tutar olarak satışın vadesi geçmiş toplam borcu yazılır.', metin: 'Sayın {ad}, ödeme planınız kapsamında vadesi geçmiş toplam borcunuz {tutar}’dir. Ödeme durumunuzun değerlendirilmesi için finans birimimizle en kısa sürede iletişime geçmenizi rica ederiz. {telefon} {firma}' },
  gecikti30: { grup: 'Ödeme', ad: 'SMS 22: 30 gün gecikme', gun: 30, yon: 'sonra', sabit: true, metin: 'Sayın {ad}, ödeme planınız kapsamında 30 gündür gecikmede olan ödemeniz bulunmaktadır. Güncel borç durumunuz ve ödeme süreciniz hakkında finans birimimizle iletişime geçmenizi önemle rica ederiz. {telefon} {firma}' },
  araOdeme: { grup: 'Ödeme', ad: 'SMS 23: Ara ödeme hatırlatması (15 gün önce)', gun: 15, yon: 'once', sabit: true, ara: true, aciklama: 'Açıklamasında “ara ödeme” geçen ödemeler için.', metin: 'Sayın {ad}, {proje} ödeme planınız kapsamında {tarih} tarihinde {tutar} tutarında ara ödemeniz bulunmaktadır. Bilginize sunarız. {firma}' },
  tapu: { grup: 'Tapu ve teslimat', ad: 'SMS 25: Tapu randevusu', aciklama: 'Satış özetindeki “Tapu ve teslimat” penceresinden tapu randevusu verildiğinde ya da saati değiştiğinde gider.', metin: 'Sayın {ad}, {proje} projemize ait tapu işlemleriniz için randevunuz {tarih} saat {saat} olarak planlanmıştır. Detaylı bilgi için {telefon}. {firma}' },
  teslimat: { grup: 'Tapu ve teslimat', ad: 'SMS 26: Teslimat randevusu', aciklama: 'Teslimat randevusu verildiğinde ya da saati değiştiğinde gider.', metin: 'Sayın {ad}, {proje} projemizdeki bağımsız bölümünüzün teslimat randevusu {tarih} saat {saat} olarak oluşturulmuştur. Hayırlı olmasını dileriz. {firma}' },
  teslimSonrasi: { grup: 'Tapu ve teslimat', ad: 'SMS 27: Teslimat sonrası teşekkür', aciklama: 'Teslimat randevusu “teslim edildi” olarak işaretlendiğinde gider.', metin: 'Sayın {ad}, {proje} projemizdeki bağımsız bölümünüzün teslimi tamamlanmıştır. Yeni yaşam alanınızda sağlık, huzur ve mutluluk dileriz. {firma}' },
  tamam: { grup: 'Ödeme', ad: 'SMS 24: Tüm ödemeler tamamlandı', aciklama: 'Satışın son ödemesi onaylanıp açık ödemesi kalmadığında gider.', metin: 'Sayın {ad}, {proje} projemize ait ödeme planınızdaki tüm ödemeleriniz tamamlanmıştır. Bizi tercih ettiğiniz için teşekkür eder, yatırımınızın hayırlı olmasını dileriz. {firma}' },
  gorevGecikti: { grup: 'Ekibe görev', kanal: 'gorev', ad: 'Ödeme gecikince satışçıya görev', gun: 1, yon: 'sonra', metin: '{ad}: {tarih} vadeli {tutar} ödeme gecikti. Müşteriyi arayın.' },
  gorevOpsiyon: { grup: 'Ekibe görev', kanal: 'gorev', ad: 'Opsiyon bitmeden bir gün önce görev', metin: '{ad}: {daire} opsiyonu {tarih} tarihinde bitiyor. Müşteriyle görüşün.' },
  // Aramalar: 72-arama-analiz.js çalıştırır
  aramaRapor: { grup: 'Aramalar', kanal: 'sistem', ad: 'Görüşme süresi ve ses kaydını santralden al', aciklama: 'Birkaç dakikada bir Netgsm’in görüşme raporunu okur: CRM’den yapılan aramaların gerçek süresini ve ses kaydını işler; masa telefonundan yapılan ya da gelen aramaları da müşteri kartına yazar. Ses kayıtları sunucunuzda saklanır.' },
  aramaAnaliz: { grup: 'Aramalar', kanal: 'sistem', ad: 'Görüşmeleri yapay zekâyla özetle', aciklama: 'Ses kaydı yazıya dökülür; özet, müşterinin ilgisi, itirazlar ve önerilen sonraki adım müşteri kartına not olarak düşer. Ses kaydı ve yazısı OpenAI’a gönderilir; müşteriye görüşmenin kaydedildiği bildirilmiş olmalı. Aşağıya kendi değerlendirme ölçütlerinizi yazabilirsiniz.', metin: 'Danışman kendini ve firmayı tanıttı mı? Müşterinin bütçesi, istediği daire tipi ve ne zaman almayı düşündüğü soruldu mu? Görüşme randevu ya da ofis davetiyle bitti mi?', uzun: 1500, p: [{ k: 'sayi', tur: 'sec', ad: 'En kısa görüşme', sec: [20, 30, 60, 120], v: 30, ek: ' saniye' }] },
  // Aşağıdakileri 69-takip.js çalıştırır. p: ayar alanları (kisi: danışman listesi, sec: seçenekli sayı, tel: telefon)
  dagitAninda: { grup: 'Lead dağıtımı', kanal: 'sistem', ad: 'Yeni müşteriyi hemen dağıt', aciklama: 'Sorumlusu olmadan gelen her yeni müşteri, seçtiğiniz danışmanlara eşit ve sıralı verilir. İzinli ve pasif danışman atlanır; günlük sınırı dolan danışmana verilmez. Herkesin sınırı dolduysa müşteri Dağıtım sayfasında bekler.', p: [{ k: 'kisiler', tur: 'kisi', ad: 'Hangi danışmanlara?' }, { k: 'sayi', tur: 'sec', ad: 'Danışman başına günlük sınır', sec: [10, 20, 30, 50, 100], v: 30, ek: ' müşteri' }] },
  dagitGunluk: { grup: 'Lead dağıtımı', kanal: 'sistem', ad: 'Günlük otomatik dağıtım', aciklama: 'Her sabah 09.00’da sorumlusu olmayan müşterileri seçtiğiniz danışmanlara sırayla dağıtır (en yeni önce).', p: [{ k: 'kisiler', tur: 'kisi', ad: 'Hangi danışmanlara?' }, { k: 'sayi', tur: 'sec', ad: 'Danışman başına günde en çok', sec: [5, 10, 20, 30, 50], v: 20, ek: ' müşteri' }] },
  dagitDoldur: { grup: 'Lead dağıtımı', kanal: 'sistem', ad: 'Gün içinde biten listeyi doldur', aciklama: 'Danışmanın Yeni gelen aşamasındaki müşterisi azalınca, sorumlusu olmayan yeni müşterilerden verir. 09.00 ile 18.00 arasında, günde en çok 5 kez.', p: [{ k: 'kisiler', tur: 'kisi', ad: 'Hangi danışmanlara?' }, { k: 'sayi', tur: 'sec', ad: 'Listede şu kadar kalınca', sec: [0, 3, 5, 10], v: 5, ek: ' müşteri' }, { k: 'sayi2', tur: 'sec', ad: 'Her seferinde verilecek', sec: [5, 10, 20], v: 10, ek: ' müşteri' }] },
  havuzGeri: { grup: 'Lead dağıtımı', kanal: 'sistem', ad: 'Ulaşılamayanları başka danışmana ver', aciklama: 'Ulaşılamadı aşamasında bekleyen müşteriyi başka bir danışmana atar ve ona arama görevi açar. Günde en çok 50 müşteri.', metin: '{ad}: daha önce ulaşılamadı, yeniden arayın.', p: [{ k: 'kisiler', tur: 'kisi', ad: 'Hangi danışmanlara?' }, { k: 'sayi', tur: 'sec', ad: 'Ulaşılamadı aşamasında şu kadar bekleyince', sec: [7, 14, 30, 60], v: 30, ek: ' gün' }] },
  ilkArama: { grup: 'Arama ve takip', kanal: 'bildirim', ad: 'İlk arama kontrolü', aciklama: 'Yeni müşteri aranmadıysa: ilk sürede danışmana uyarı, ikinci sürede satış yöneticisine bildirim, üçüncü sürede müşteri seçtiğiniz danışmanlardan sıradakine kendiliğinden aktarılır ve yöneticilere haber verilir. Arama kaydedilince durur. Süre mesai içinde (09.00–18.00) sayılır; mesai dışında gelen müşteri için sabah 09.00’da başlar.', p: [{ k: 'sayi', tur: 'sec', ad: 'Danışmana uyarı', sec: [5, 10, 15], v: 5, ek: ' dakika' }, { k: 'sayi2', tur: 'sec', ad: 'Satış yöneticisine bildirim', sec: [10, 15, 20, 30], v: 15, ek: ' dakika' }, { k: 'sayi3', tur: 'sec', ad: 'Otomatik yeniden dağıtım', sec: [20, 30, 45, 60], v: 30, ek: ' dakika' }, { k: 'kisiler', tur: 'kisi', ad: 'Yeniden dağıtımda kimlere verilsin? (boşsa aktarılmaz, yalnız bildirim gider)', bosOlur: true }] },
  sicak: { grup: 'Arama ve takip', kanal: 'gorev', ad: 'Sıcak müşteri hatırlatması', aciklama: 'Randevu, Ofise geldi ya da Teklif aşamasındaki müşteriyle bu kadar gündür görüşülmediyse danışmanına görev açar.', metin: '{ad}: sıcak müşteriyle günlerdir görüşülmedi, arayın.', p: [{ k: 'sayi', tur: 'sec', ad: 'Görüşülmeyen süre', sec: [2, 3, 5, 7], v: 3, ek: ' gün' }] },
  soguk: { grup: 'Arama ve takip', kanal: 'bildirim', ad: 'Soğuyan müşteri uyarısı', aciklama: 'Yeni gelen ya da Görüşüldü aşamasındaki müşteride bu kadar gündür işlem yoksa danışmanına bildirim gider.', metin: '{ad} ile uzun süredir işlem yapılmadı.', p: [{ k: 'sayi', tur: 'sec', ad: 'İşlem yapılmayan süre', sec: [7, 14, 21, 30], v: 14, ek: ' gün' }] },
  gecikmeFinans: { grup: 'Satış sonrası', kanal: 'gorev', ad: 'Geciken ödemede finans sorumlusuna arama görevi', aciklama: 'Onaylı bir satışın ödemesi seçtiğiniz gün kadar gecikince, seçtiğiniz finans sorumlusuna “müşteriyi arayın” görevi açılır ve bildirim gider. Birden çok kişi seçerseniz görevler sırayla paylaştırılır. Dekontu onay bekleyen ödemeler için görev açılmaz.', p: [{ k: 'kisiler', tur: 'kisi', ad: 'Finans sorumlusu' }, { k: 'sayi', tur: 'sec', ad: 'Kaç gün gecikince?', sec: [1, 2, 3, 5, 7], v: 1, ek: ' gün' }] },
  gecikmeKademe: { grup: 'Satış sonrası', kanal: 'bildirim', ad: 'Geciken ödeme takibi (kademeli)', aciklama: 'Ödeme 7 gün gecikince satış yöneticisine, 15 gün gecikince satış yöneticisine ve şirket sahibine ödeme durumu ve müşteriyle yapılan son işlem bildirim olarak gider; aşağıdaki günü geçince “hukuka devredin” uyarısı düşer. İlk gün danışmana görev için “Ödeme gecikince satışçıya görev”i açın.', p: [{ k: 'sayi', tur: 'sec', ad: 'Hukuka devir uyarısı', sec: [30, 45, 60, 90], v: 30, ek: ' gün gecikince' }] },
  anket: { grup: 'Satış sonrası', kanal: 'gorev', ad: 'Memnuniyet anketi görevi', aciklama: 'Satıştan 30 ve 90 gün sonra satışçıya anket görevi açar.', metin: '{ad}: satışın üzerinden zaman geçti, memnuniyet anketini doldurun.' },
  hukuk: { grup: 'Satış sonrası', kanal: 'bildirim', ad: 'Hukuki süre hatırlatması', aciklama: 'Hukuk sayfasındaki açık sürelerde, kayıttaki hatırlatma gününde ve son gün yöneticilere bildirim gider.' },
  sikayet: { grup: 'Satış sonrası', kanal: 'bildirim', ad: 'Şikâyet süresi uyarısı', aciklama: 'Açık bir şikâyete bu sürede yanıt verilmediyse yöneticilere bildirim gider.', p: [{ k: 'sayi', tur: 'sec', ad: 'Yanıt süresi', sec: [2, 4, 24, 48, 72], v: 24, ek: ' saat' }] },
  gunlukRapor: { grup: 'Raporlar', kanal: 'bildirim', ad: 'Günlük performans özeti', aciklama: 'Her gün seçtiğiniz saatte yöneticilere danışman bazında arama, yeni müşteri, randevu ve satış sayıları bildirim olarak gider. Telefon yazarsanız kısa özet SMS olarak da gelir.', p: [{ k: 'sayi', tur: 'sec', ad: 'Saat', sec: [17, 18, 18.5, 19, 20], v: 18.5, etiket: { 17: '17.00', 18: '18.00', 18.5: '18.30', 19: '19.00', 20: '20.00' } }, { k: 'tel', tur: 'tel', ad: 'SMS gidecek telefon (isteğe bağlı)' }] },
  izinDevir: { grup: 'Lead dağıtımı', kanal: 'sistem', ad: 'İzinde görev devri', aciklama: 'Dağıtım sayfasında izin eklerken “görevleri devret” seçilen kişinin açık görevleri izin başlayınca seçilen danışmana geçer; izin bitince hâlâ açık olanlar geri döner.' },
  pasifHavuz: { grup: 'Arama ve takip', kanal: 'sistem', ad: 'Pasif müşteri havuzu', aciklama: 'Ulaşılamadı aşamasında seçtiğiniz gün kadar hiç işlem görmeyen müşteri pasif havuza alınır: bekleyen görevleri kapanır, otomatik takip durur. Dağıtım sayfasından yeniden bir danışmana verilebilir.', p: [{ k: 'sayi', tur: 'sec', ad: 'Kaç gün işlem yoksa?', sec: [15, 20, 30, 45, 60], v: 20, ek: ' gün' }] },
  yenidenOnay: { grup: 'Raporlar', kanal: 'sistem', ad: 'Onaylı satış değişirse yeniden onay', aciklama: 'Onaylanmış bir satışın tutarı, kaporası ya da dairesi sonradan değiştirilirse satış yeniden şirket sahibinin onayına düşer ve neyin değiştiği bildirilir. Onaylanmış bir özel indirim talebine uyan tutar değişikliği bundan muaftır.' },
  onayBildirim: { grup: 'Raporlar', kanal: 'bildirim', ad: 'Onay ve rezervasyon bildirimleri', aciklama: 'Onay bekleyen yeni satış ve ödeme şirket sahibine; yeni rezervasyon satış yöneticisine ve şirket sahibine bildirim olarak gider. Telefon yazarsanız onay bekleyen satış ve ödemeler SMS olarak da gelir.', p: [{ k: 'tel', tur: 'tel', ad: 'Onay SMS’i gidecek telefon (isteğe bağlı)' }] },
  kanal: { grup: 'Raporlar', kanal: 'bildirim', ad: 'Kanal kesintisi uyarısı', aciklama: 'SMS art arda gönderilemiyorsa ya da bağlı bir WhatsApp hattı koparsa yöneticilere bildirim gider; düzelince ayrıca haber verir.' },
  karne: { grup: 'Raporlar', kanal: 'bildirim', ad: 'Aylık danışman karnesi', aciklama: 'Her ayın ilk günü danışmanlara geçen ayın randevu ve satış sayıları, yöneticilere ekip özeti bildirim olarak gider.' },
};
for (const v of Object.values(SABLON)) v.acik = false;
const HATA = { 20: 'Mesaj metni çok uzun ya da hatalı.', 30: 'Netgsm kullanıcı adı ya da şifresi yanlış, veya bu kullanıcının API izni yok.', 40: 'Mesaj başlığı Netgsm hesabınızda tanımlı değil.', 50: 'Netgsm hesabınız İYS kontrollü gönderime kapalı.', 51: 'Netgsm hesabınızda İYS marka bilgisi yok.', 70: 'Netgsm isteği kabul etmedi (eksik ya da hatalı bilgi).', 80: 'Netgsm gönderim sınırı aşıldı.', 85: 'Aynı numaraya bir dakikada çok fazla mesaj gönderildi.' };

const ret = () => { try { return require('./65-ret').ret; } catch { return null; } };
const retli = (lead, tur) => { const R = ret(); return !!(R && lead && R.SATIS_SMS.includes(tur) && (R.retMi(lead) || R.kanalKapali?.(lead, 'sms'))); }; // hizmet bildirimleri (ödeme, randevu) etkilenmez
let bellek = null;
const ayar = () => { if (!bellek) { try { bellek = JSON.parse(fs.readFileSync(DOSYA, 'utf8')); } catch { bellek = {}; } } return bellek; };
const yaz = a => { fs.mkdirSync(KLASOR, { recursive: true }); fs.writeFileSync(DOSYA, JSON.stringify(a), { mode: 0o600 }); bellek = a; };
const sablonlar = () => Object.fromEntries(Object.entries(SABLON).map(([k, v]) => [k, { ...Object.fromEntries((v.p || []).map(a => [a.k, a.tur === 'kisi' ? [] : a.tur === 'tel' ? '' : a.v])), ...v, ...(ayar().sablon?.[k] || {}), ad: v.ad, grup: v.grup, kanal: v.kanal || 'sms', yon: v.yon || '', sabit: !!v.sabit, aciklama: v.aciklama || '', p: v.p || [], uzun: v.uzun || 0 }]));
const hazir = () => !!(ayar().kullanici && ayar().sifre && ayar().baslik);
/** Yalnız Türkiye cep numarası: 905XXXXXXXXX */
const telYap = t => { const d = String(t || '').replace(/\D/g, '').replace(/^00/, '').replace(/^0(?=5\d{9}$)/, '90').replace(/^(?=5\d{9}$)/, '90'); return /^905\d{9}$/.test(d) ? d : ''; };

async function netgsm(yol, govde, a = ayar()) {
  let r, t; try { r = await fetch(ADRES + yol, { method: govde ? 'POST' : 'GET', headers: { authorization: 'Basic ' + Buffer.from(`${a.kullanici}:${a.sifre}`, 'utf8').toString('base64'), ...(govde ? { 'content-type': 'application/json' } : {}) }, body: govde ? JSON.stringify(govde) : undefined, signal: AbortSignal.timeout(15e3) }); t = await r.text(); }
  catch { throw new Hata(502, 'Netgsm’e ulaşılamadı. Biraz sonra yeniden deneyin.'); }
  let j = null; try { j = JSON.parse(t); } catch { /* düz yazı dönebilir */ }
  return { kod: String(j?.code ?? t.trim().split(/\s+/)[0] ?? ''), j, http: r.status };
}
/** Tek mesaj gönderir; kayda da yazar. Hata durumunda Hata fırlatır. */
async function gonder(tel, yazi, { lead = '', tur = 'elle' } = {}) {
  if (!hazir()) throw new Hata(503, 'SMS hesabı bağlı değil.'); const no = telYap(tel), m = metin(yazi, EN), an = Date.now();
  if (retli(lead, tur)) throw new Hata(422, 'Bu müşteri satış iletişimi istemiyor; mesaj gönderilmedi.');
  if (!m) throw new Hata(422, 'Mesaj boş.'); if (!no) throw new Hata(422, 'Müşterinin Türkiye cep telefonu kayıtlı değil; SMS gönderilemez.');
  const kayit = (durum, mesaj) => D.calistir('INSERT INTO sms_is (tur, lead_id, tel, metin, durum, mesaj, zaman, olustu) VALUES (?,?,?,?,?,?,?,?)', tur, String(lead || ''), no, m, durum, mesaj, an, an);
  let r; try { r = await netgsm('/sms/rest/v2/send', { msgheader: ayar().baslik, encoding: 'TR', messages: [{ msg: m, no }] }); } catch (e) { kayit('hata', e.message); throw e; }
  if (r.kod !== '00') { const h = HATA[r.kod] || `Netgsm mesajı kabul etmedi (kod ${r.kod || r.http}).`; kayit('hata', h); throw new Hata(502, h); }
  kayit('gitti', ''); return true;
}

// ---- kendiliğinden çalışanlar ----
// Değişiklikler, tabloların o anki durumu sms_son ile karşılaştırılarak bulunur; ilk açılışta herkes "görülmüş" sayılır, eski kayıtlara mesaj gitmez.
const para = (v, c) => `${Number(v || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${{ TRY: 'TL', GBP: 'GBP', USD: 'USD', EUR: 'EUR' }[c || 'TRY'] || c}`;
const yerel = t => new Date(new Date(t).getTime() + 3 * 3600e3), gun = t => yerel(t).toISOString().slice(0, 10), trGun = g => g.split('-').reverse().join('.'), isim = u => (u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : '');
const AILE = { S: "SELECT 'S:' || id k, COALESCE(approval,'') || '|' || COALESCE(stage,'') d FROM sales", p: "SELECT 'p:' || id k, COALESCE(status,'') d FROM payments", l: "SELECT 'l:' || id k, '1' d FROM leads", d: "SELECT 'd:' || id k, COALESCE(sales_user,'') d FROM leads", R: "SELECT 'R:' || id k, COALESCE(status,'') || '|' || COALESCE(scheduled_at,'') d FROM appointments" };
const SIMDI = Object.values(AILE).join(' UNION ALL ');
const taban = () => { D.islem(() => { D.calistir('DELETE FROM sms_son'); D.db.exec('INSERT INTO sms_son (k, d) ' + SIMDI); }); yaz({ ...ayar(), aile: Object.keys(AILE) }); };
const projeBilgi = id => { try { return require('./65-proje').bilgi(id); } catch { return {}; } };
function doldur(sablon, { lead, s, o, r, odendi, tutar }) {
  const l = lead || (s && D.al('leads', s.lead_id)) || (r && D.al('leads', r.lead_id)) || null, c = l?.contact || r?.contact || {}, ad = [s?.customer_first_name || c.first_name, s?.customer_last_name || c.last_name].filter(Boolean).join(' ').trim();
  const zaman = (odendi && o?.paid_at) || o?.due_at || r?.scheduled_at || s?.hold_expires_at, kim = D.al('users', l?.sales_assigned_user_id || r?.assigned_user_id || s?.salesperson_user_id || '-'), pid = s?.project_id || l?.project_id || '', pb = pid ? projeBilgi(pid) : {}, saatli = r?.scheduled_at || (!o && s?.hold_expires_at);
  const d = { ad, proje: D.al('projects', pid || '-')?.name || '', daire: s?.flat_identity_no || s?.flat_unit_no || '', blok: String(s?.flat_block || '').replace(/\s*blok$/i, ''), no: s?.flat_unit_no || s?.flat_identity_no || '', tutar: tutar != null ? para(tutar, o?.currency || s?.sale_price_currency) : o ? para(o.amount, o.currency) : s ? para(s.sale_price, s.sale_price_currency) : '', tarih: zaman ? trGun(gun(zaman)) : '', saat: saatli ? yerel(saatli).toISOString().slice(11, 16) : '',
    telefon: pb.tel || ayar().tel || '', konum: pb.harita || ayar().konum || '', sunum: (() => { try { const k = pid && ayar().adres ? require('./65-proje').sunumAnahtari(pid) : ''; return k ? `${ayar().adres}/sunum/${k}` : ''; } catch { return ''; } })(), 'danışman': isim(kim), danisman: isim(kim), firma: ayar().firma || '' };
  return { lead: l, tel: c.gsm_normalized, satisci: s?.salesperson_user_id || l?.sales_assigned_user_id || r?.assigned_user_id || '', yazi: sablon.replace(d.konum ? /$^/ : /Konum:\s*\{konum\}\s*/g, '').replace(d.telefon ? /$^/ : /İletişim:\s*\{telefon\}\s*/g, '').replace(d.sunum ? /$^/ : /(Sunum|Proje sunumu|Katalog):\s*\{sunum\}\s*/g, '').replace(/\{([\wığüşöçİ]+)\}/g, (x, k) => (k in d ? d[k] : x)).replace(/[ \t]+([,.!?:])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim() };
}
const sirala = (anahtar, tur, x, son = null, bekle = 0) => { const no = telYap(x.tel), an = Date.now(), r = retli(x.lead?.id, tur); D.calistir('INSERT OR IGNORE INTO sms_is (anahtar, tur, lead_id, tel, metin, durum, mesaj, zaman, olustu, son) VALUES (?,?,?,?,?,?,?,?,?,?)', anahtar, tur, String(x.lead?.id || ''), no, x.yazi, no && !r ? 'bekliyor' : 'atlandi', r ? 'Müşteri satış iletişimi istemiyor.' : no ? '' : 'Müşterinin Türkiye cep telefonu yok.', an + bekle, an, son); };
const patron = () => { const r = D.bir("SELECT veri FROM users WHERE role IN ('OWNER','ADMIN') AND COALESCE(is_active,1)<>0 ORDER BY role='OWNER' DESC LIMIT 1"); return r ? JSON.parse(r.veri) : null; };
/** Satışçıya görev açar (uygulamanın kendi görev ucuyla); aynı anahtar için bir kez */
async function gorevAc(anahtar, tur, x) {
  if (D.bir('SELECT 1 FROM sms_is WHERE anahtar=?', anahtar)) return; const u = patron(), an = Date.now(), kim = D.al('users', x.satisci || '-') || u; if (!u || !x.lead) return;
  D.calistir("INSERT OR IGNORE INTO sms_is (anahtar, tur, lead_id, tel, metin, durum, mesaj, zaman, olustu) VALUES (?,?,?,'',?,'calisiyor','',?,?)", anahtar, tur, String(x.lead.id), x.yazi, an, an);
  let r; try { r = await cagir('POST', '/todos', { title: x.yazi.slice(0, 200), due_at: new Date(an + 24 * 3600e3).toISOString(), lead_id: x.lead.id, assigned_user_id: kim.id }, u); } catch { r = { code: 500 }; }
  const iyi = (r.code || 200) < 300; D.calistir('UPDATE sms_is SET durum=?, mesaj=?, ref=? WHERE anahtar=?', iyi ? 'gitti' : 'hata', iyi ? `Görev açıldı: ${isim(kim)}` : 'Görev açılamadı.', iyi ? r.data?.id || null : null, anahtar);
}
/** Otomasyonun açtığı görevi kapatır (iş başka yoldan tamamlandıysa); yalnız bir kez */
async function gorevKapat(anahtar, neden) {
  const i = D.bir('SELECT ref FROM sms_is WHERE anahtar=? AND ref IS NOT NULL', anahtar); if (!i) return; D.calistir('UPDATE sms_is SET ref=NULL, mesaj=? WHERE anahtar=?', `Görev kapatıldı: ${neden}`, anahtar);
  const t = D.al('todos', i.ref); if (!t || t.status !== 'OPEN') return; try { await cagir('POST', `/todos/${encodeURIComponent(i.ref)}/complete`, {}, patron()); } catch { /* görev elle kapatılır */ }
}
function olaylar(S) {
  const eksik = Object.keys(AILE).filter(a => !(ayar().aile || []).includes(a));
  if (eksik.length) { D.islem(() => { D.calistir("DELETE FROM sms_son WHERE k LIKE 's:%'"); for (const a of eksik) D.db.exec(`INSERT OR REPLACE INTO sms_son (k, d) ${AILE[a]}`); }); yaz({ ...ayar(), aile: Object.keys(AILE) }); }
  const d = D.hepsi(`SELECT x.k, x.d FROM (${SIMDI}) x LEFT JOIN sms_son o ON o.k=x.k WHERE o.d IS NOT x.d`); if (!d.length) return;
  const is = []; // [şablon, anahtar, bağlam]
  for (const x of d) {
    const a = x.k[0], id = x.k.slice(2);
    if (a === 'S' && x.d.startsWith('APPROVED|')) { const s = D.al('sales', id); if (s) is.push([s.stage === 'OPTIONED' ? 'opsiyon' : 'satis', `${s.stage === 'OPTIONED' ? 'opsiyon' : 'satis'}:${id}`, { s }]); }
    else if (a === 'p' && x.d === 'CONFIRMED') {
      const o = D.al('payments', id), s = o && D.al('sales', o.sale_id); if (!s || (s.approval_status && s.approval_status !== 'APPROVED')) continue; const kaporaMi = /kapora/i.test(o.notes || '') && S.kapora.acik;
      is.push([kaporaMi ? 'kapora' : 'odeme', `${kaporaMi ? 'kapora' : 'odeme'}:${id}`, { s, o, odendi: true }]);
      const hepsi = D.hepsi('SELECT veri FROM payments WHERE sale_id=?', s.id).map(z => JSON.parse(z.veri)).filter(z => !['VOID', 'FAILED', 'REFUNDED'].includes(z.status)); if (hepsi.length > 1 && hepsi.every(z => z.status === 'CONFIRMED')) is.push(['tamam', `tamam:${s.id}`, { s }]);
    }
    else if (a === 'l') { const lead = D.al('leads', id); if (lead && lead.is_active !== false) is.push(['karsilama', `karsilama:${id}`, { lead }]); }
    else if (a === 'd' && x.d) { // yalnız ilk atamada; kurum içi yeniden atama yeni mesaj başlatmaz, aynı gün karşılama gittiyse tanıtım ayrıca gitmez
      const lead = D.al('leads', id), once = D.bir('SELECT d FROM sms_son WHERE k=?', x.k)?.d; if (!lead || once) continue;
      if (S.karsilama.acik && (is.some(i => i[1] === `karsilama:${id}`) || D.bir("SELECT 1 FROM sms_is WHERE anahtar=? AND olustu>?", `karsilama:${id}`, Date.now() - 864e5))) continue; is.push(['danisman', `danisman:${id}`, { lead }]); }
    else if (a === 'R') { // randevu: yeni, saati değişti, gelmedi, geldi
      const r = D.al('appointments', id), once = D.bir('SELECT d FROM sms_son WHERE k=?', x.k)?.d, [durum, zaman] = x.d.split('|'), [eDurum, eZaman] = (once || '|').split('|'); if (!r) continue;
      if (durum === 'PLANNED' && Date.parse(zaman) > Date.now()) { if (!once) is.push(['randevu', `randevu:${id}`, { r }]); else if (eDurum === 'PLANNED' && eZaman !== zaman) is.push(['randevuDegisti', `randevuDegisti:${id}:${zaman}`, { r }]); }
      else if (durum === 'NO_SHOW' && eDurum !== 'NO_SHOW') is.push(['gelmedi', `gelmedi:${id}`, { r }, 3600e3]);
      else if (durum === 'ATTENDED' && eDurum !== 'ATTENDED' && once) is.push(['ziyaret', `ziyaret:${id}`, { r }, 2 * 3600e3]);
    }
  }
  D.islem(() => {
    for (const x of d) D.calistir('INSERT INTO sms_son (k, d) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET d=excluded.d', x.k, x.d);
    for (const t of new Set(is.map(i => i[0]))) {
      const u = is.filter(i => i[0] === t); if (!S[t].acik) continue; // liste içe aktarılınca yüzlerce kişiye mesaj gitmesin
      if (u.length > TOPLU) { D.calistir("INSERT INTO sms_is (tur, tel, metin, durum, mesaj, zaman, olustu) VALUES (?,'','','atlandi',?,?,?)", t, `${u.length} kayıt aynı anda değişti (toplu işlem). Mesaj gönderilmedi.`, Date.now(), Date.now()); continue; }
      for (const [, anahtar, b, bekle] of u) sirala(anahtar, t, doldur(S[t].metin, b), null, bekle || 0);
    }
  });
}
async function zamanlilar(S) {
  const an = Date.now(), y = yerel(an), SAAT = 3600e3;
  // randevu hatırlatmaları: 24 saat ve 2 saat kala; randevu saati geçtiyse gönderilmez
  if (hazir() && (S.randevu24.acik || S.randevu2.acik)) for (const row of D.hepsi("SELECT veri FROM appointments WHERE status='PLANNED' AND scheduled_at > ? AND scheduled_at <= ?", new Date(an).toISOString(), new Date(an + 24 * SAAT).toISOString())) {
    const r = JSON.parse(row.veri), t = Date.parse(r.scheduled_at), kala = t - an;
    if (S.randevu24.acik && kala > 23 * SAAT) sirala(`randevu24:${r.id}:${r.scheduled_at}`, 'randevu24', doldur(S.randevu24.metin, { r }), t);
    if (S.randevu2.acik && kala <= 2 * SAAT && kala > SAAT) sirala(`randevu2:${r.id}:${r.scheduled_at}`, 'randevu2', doldur(S.randevu2.metin, { r }), t);
  }
  // vadeye göre: saat 10.00'dan sonra, vadesi tam o güne denk gelen bekleyen ödemeler
  if (process.env.SMS_GECE || y.getUTCHours() >= 10) for (const t of ['hatirlat', 'hatirlat2', 'vadegunu', 'araOdeme', 'gecikti', 'gecikti3', 'gecikti7', 'gecikti15', 'gecikti30', 'gorevGecikti']) {
    const h = S[t]; if (!h.acik || (h.kanal !== 'gorev' && !hazir())) continue; // SMS olanlar hesap ister
    const hedef = new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate() + (h.yon === 'sonra' ? -h.gun : h.gun))).toISOString().slice(0, 10), g = n => new Date(Date.parse(hedef) + n * 864e5).toISOString().slice(0, 10);
    for (const row of D.hepsi("SELECT veri FROM payments WHERE status IN ('PENDING','OVERDUE') AND due_at >= ? AND due_at < ?", g(-2), g(2))) {
      const o = JSON.parse(row.veri), anahtar = `${t}:${o.id}:${hedef}`; if (gun(o.due_at) !== hedef || D.bir('SELECT 1 FROM sms_is WHERE anahtar=?', anahtar)) continue;
      const s = o.sale_id && D.al('sales', o.sale_id); if (!s || (s.approval_status && s.approval_status !== 'APPROVED') || s.payment_status === 'REFUNDED') continue;
      const araMi = /ara ödeme/i.test(o.notes || ''); if (SABLON[t].ara ? !araMi : false) continue;
      const toplam = SABLON[t].toplam ? D.hepsi("SELECT veri FROM payments WHERE sale_id=? AND status IN ('PENDING','OVERDUE')", s.id).map(z => JSON.parse(z.veri)).filter(z => z.due_at && gun(z.due_at) < gun(Date.now())).reduce((a, z) => a + (Number(z.amount) || 0), 0) : null;
      h.kanal === 'gorev' ? await gorevAc(anahtar, t, doldur(h.metin, { s, o })) : sirala(anahtar, t, doldur(h.metin, { s, o, tutar: toplam }));
    }
  }
  if (hazir() && (S.opsiyon24.acik || S.opsiyonBitti.acik)) for (const row of D.hepsi("SELECT veri FROM sales WHERE stage='OPTIONED' AND COALESCE(approval,'APPROVED')='APPROVED'")) {
    const s = JSON.parse(row.veri), t = Date.parse(s.hold_expires_at || ''); if (!Number.isFinite(t) || s.payment_status === 'REFUNDED') continue;
    if (S.opsiyon24.acik && t > an && t - an <= 24 * SAAT && t - an > 20 * SAAT) sirala(`opsiyon24:${s.id}:${s.hold_expires_at}`, 'opsiyon24', doldur(S.opsiyon24.metin, { s }), t);
    if (S.opsiyonBitti.acik && t <= an && an - t < 6 * SAAT) sirala(`opsiyonBitti:${s.id}:${s.hold_expires_at}`, 'opsiyonBitti', doldur(S.opsiyonBitti.metin, { s }));
  }
  if (S.gorevOpsiyon.acik) for (const row of D.hepsi("SELECT veri FROM sales WHERE stage='OPTIONED' AND approval='APPROVED'")) {
    const s = JSON.parse(row.veri), t = Date.parse(s.hold_expires_at || ''); if (!(t > an && t - an <= 24 * SAAT)) continue; await gorevAc(`gorevOpsiyon:${s.id}:${s.hold_expires_at}`, 'gorevOpsiyon', doldur(S.gorevOpsiyon.metin, { s }));
  }
}
async function tara() { const S = sablonlar(); if (!Object.values(S).some(x => x.acik)) return; olaylar(Object.fromEntries(Object.entries(S).map(([k, v]) => [k, { ...v, acik: v.acik && hazir() }]))); await zamanlilar(S); }
async function yolla() {
  if (!hazir()) return; const s = yerel(Date.now()).getUTCHours(); if (!process.env.SMS_GECE && (s < 9 || s >= 20)) return; // gece mesaj gitmez, sabahı bekler
  const gunBasi = (() => { const y = yerel(Date.now()); return Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate()) - 3 * 3600e3; })();
  for (const i of D.hepsi("SELECT * FROM sms_is WHERE durum='bekliyor' AND tel<>'' AND zaman<=? ORDER BY id LIMIT 20", Date.now())) {
    if (i.son && Date.now() > i.son) { D.calistir("UPDATE sms_is SET durum='atlandi', mesaj='Zamanı geçti.' WHERE id=?", i.id); continue; }
    if (['hatirlat', 'hatirlat2', 'vadegunu', 'araOdeme', 'gecikti', 'gecikti3', 'gecikti7', 'gecikti15', 'gecikti30'].includes(i.tur)) { const o = D.al('payments', (i.anahtar || '').split(':')[1] || '-'); if (!o || !['PENDING', 'OVERDUE'].includes(o.status)) { D.calistir("UPDATE sms_is SET durum='atlandi', mesaj='Ödeme yapılmış ya da iptal edilmiş.' WHERE id=?", i.id); continue; } } // gönderimden hemen önce bakiye kontrolü
    if (['karsilama', 'danisman', 'gelmedi'].includes(i.tur) && i.lead_id && D.bir("SELECT 1 FROM sms_is WHERE lead_id=? AND durum='gitti' AND tur IN ('karsilama','danisman','gelmedi','otomasyon') AND zaman>=?", i.lead_id, gunBasi)) { D.calistir('UPDATE sms_is SET zaman=? WHERE id=?', gunBasi + 33 * 3600e3, i.id); continue; } // günde en çok bir otomatik satış mesajı: ertesi sabah 09.00
    if (/^(gelmedi|ziyaret):/.test(i.anahtar || '')) { const r = D.al('appointments', i.anahtar.split(':')[1]); if (!r || r.status !== (i.tur === 'gelmedi' ? 'NO_SHOW' : 'ATTENDED')) { D.calistir("UPDATE sms_is SET durum='atlandi', mesaj='Randevunun durumu değişti.' WHERE id=?", i.id); continue; } }
    if (/^randevu(24|2|Degisti):/.test(i.anahtar || '')) { const [, rid, ...z] = i.anahtar.split(':'), r = D.al('appointments', rid); if (!r || r.status !== 'PLANNED' || r.scheduled_at !== z.join(':')) { D.calistir("UPDATE sms_is SET durum='atlandi', mesaj='Randevu değişti ya da iptal edildi.' WHERE id=?", i.id); continue; } } // ertelenen randevunun eski hatırlatması gitmez
    D.calistir("UPDATE sms_is SET durum='calisiyor' WHERE id=?", i.id); // yarıda kesilirse iki kez gitmez
    let r; try { r = await netgsm('/sms/rest/v2/send', { msgheader: ayar().baslik, encoding: 'TR', messages: [{ msg: i.metin, no: i.tel }] }); } catch (e) { D.calistir("UPDATE sms_is SET durum='hata', mesaj=?, zaman=? WHERE id=?", e.message, Date.now(), i.id); continue; }
    r.kod === '00' ? D.calistir("UPDATE sms_is SET durum='gitti', zaman=? WHERE id=?", Date.now(), i.id) : D.calistir("UPDATE sms_is SET durum='hata', mesaj=?, zaman=? WHERE id=?", HATA[r.kod] || `Netgsm mesajı kabul etmedi (kod ${r.kod || r.http}).`, Date.now(), i.id);
    if (r.kod === '30') break;
  }
}
let suren = false;
async function tur() { if (suren) return; suren = true; try { await tara(); await yolla(); } catch (e) { console.warn('SMS:', e.message); } finally { suren = false; } }
setInterval(tur, ARA).unref();
setInterval(() => D.calistir('DELETE FROM sms_is WHERE olustu<?', Date.now() - 180 * 864e5), 864e5).unref();

const maske = t => (t ? t.slice(0, 5) + '•••' + t.slice(-2) : '');
const yanit = () => { const a = ayar(); return { bagli: hazir(), kullanici: a.kullanici || '', baslik: a.baslik || '', firma: a.firma || '', tel: a.tel || '', konum: a.konum || '', satisYoneticisi: a.satisYoneticisi || [], sablon: sablonlar(), en: EN, tuketim: (() => { const y = yerel(Date.now()), gb = Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate()) - 3 * 3600e3, ab = Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), 1) - 3 * 3600e3, say = t => D.bir("SELECT COUNT(*) n, COALESCE(SUM((LENGTH(metin) + 149) / 150), 0) k FROM sms_is WHERE durum='gitti' AND tel<>'' AND zaman>=?", t), hata = D.bir("SELECT COUNT(*) n FROM sms_is WHERE durum='hata' AND tel<>'' AND zaman>=?", ab).n; return { bugun: say(gb), ay: say(ab), hata }; })(),
  gecmis: D.hepsi('SELECT * FROM sms_is ORDER BY id DESC LIMIT 60').map(i => { const l = i.lead_id && D.al('leads', i.lead_id); return { id: i.id, tur: i.tur, tel: maske(i.tel), metin: i.metin, durum: i.durum === 'calisiyor' ? 'bekliyor' : i.durum, mesaj: i.mesaj, zaman: i.zaman, lead_id: i.lead_id, musteri: l ? [l.contact?.first_name, l.contact?.last_name].filter(Boolean).join(' ') : '' }; }) }; };

module.exports = [
  ['GET', '/sms', yonet(({ ok }) => ok(yanit()))],
  ['PUT', '/sms/hesap', yonet(async ({ b, ok }) => {
    const e = ayar(), a = { ...e, kullanici: metin(b.kullanici, 40), sifre: String(b.sifre || '') || e.sifre || '', baslik: metin(b.baslik, 35), firma: metin(b.firma, 40), tel: metin(b.tel, 20), konum: metin(b.konum, 200) };
    if (!a.kullanici || !a.sifre) throw new Hata(422, 'Netgsm kullanıcı adını ve şifresini yazın.'); if (!a.baslik) throw new Hata(422, 'Mesaj başlığını yazın (Netgsm’de onaylı gönderici adınız).');
    const r = await netgsm('/sms/rest/v2/msgheader', null, a); if (r.kod === '30' || r.http === 401) throw new Hata(422, HATA[30]);
    const l = (Array.isArray(r.j?.msgheaders) ? r.j.msgheaders : Array.isArray(r.j?.msgheader) ? r.j.msgheader : []).map(String);
    if (l.length && !l.includes(a.baslik)) throw new Hata(422, `Bu başlık Netgsm hesabınızda yok. Tanımlı başlıklar: ${l.join(', ')}`);
    yaz(a); return ok(yanit());
  })],
  ['DELETE', '/sms/hesap', yonet(({ ok }) => { const { kullanici, sifre, ...a } = ayar(); yaz(a); D.calistir("UPDATE sms_is SET durum='atlandi', mesaj='SMS hesabı kaldırıldı.' WHERE durum='bekliyor'"); return ok(yanit()); })],
  ['PUT', '/sms/sablon/:tur', yonet(({ p, b, ok }) => {
    const T = SABLON[p.tur]; if (!T) throw new Hata(404, 'Otomasyon bulunamadı.'); const hepsi = sablonlar(), e = hepsi[p.tur], smsMi = (T.kanal || 'sms') === 'sms', y = { acik: typeof b.acik === 'boolean' ? b.acik : e.acik };
    if (T.metin) { y.metin = b.metin == null ? e.metin : metin(b.metin, T.uzun || (smsMi ? EN : 200)); if (!y.metin) throw new Hata(422, 'Metni yazın.'); }
    if (T.yon) y.gun = T.sabit ? T.gun : Math.min(30, Math.max(1, Math.round(Number(b.gun ?? e.gun)) || T.gun));
    for (const a of T.p || []) {
      const v = b[a.k] ?? e[a.k];
      if (a.tur === 'kisi') { y[a.k] = [...new Set((Array.isArray(v) ? v : []).map(String))].filter(id => { const u = D.al('users', id); return u && u.is_active !== false; }); if (y.acik && !y[a.k].length && !a.bosOlur) throw new Hata(422, 'En az bir danışman seçin.'); }
      else if (a.tur === 'sec') y[a.k] = a.sec.includes(Number(v)) ? Number(v) : a.v;
      else if (a.tur === 'tel') { y[a.k] = String(v || '').trim() ? telYap(v) : ''; if (String(v || '').trim() && !y[a.k]) throw new Hata(422, 'Telefonu 05XX XXX XX XX biçiminde yazın.'); if (y.acik && y[a.k] && !hazir()) throw new Hata(422, 'SMS için önce Netgsm hesabını bağlayın ya da telefonu boş bırakın.'); }
    }
    if (y.acik && smsMi && !hazir()) throw new Hata(422, 'Önce Netgsm hesabını bağlayın.');
    const ilk = y.acik && !Object.values(hepsi).some(x => x.acik); yaz({ ...ayar(), sablon: { ...(ayar().sablon || {}), [p.tur]: y } }); if (ilk) taban(); // hiçbiri açık değilken değişiklikler izlenmez; ilk açılışta o anki durum başlangıç sayılır
    return ok(yanit());
  })],
  // Satış yöneticisi: dağıtım masasını kullanır, ekip uyarılarını alır. Onay yetkisi vermez; o yetki uygulamanın izinlerinden gelir.
  ['PUT', '/sms/yonetim', yonet(({ b, ok }) => { const l = [...new Set((Array.isArray(b.satisYoneticisi) ? b.satisYoneticisi : []).map(String))].filter(id => { const u = D.al('users', id); return u && u.is_active !== false; }).slice(0, 5); yaz({ ...ayar(), satisYoneticisi: l }); return ok(yanit()); })],
  // Müşteriye giden SMS'ler (kartta gösterilir); müşteriyi görebilen herkes görür
  ['GET', '/sms/musteri/:lead', async ({ p, u, ok, hata }) => { const r = await cagir('GET', '/leads/' + encodeURIComponent(p.lead), {}, u); if ((r.code || 200) !== 200) return hata(r.code || 404, 'Müşteri bulunamadı.'); return ok({ items: D.hepsi("SELECT * FROM sms_is WHERE lead_id=? AND tel<>'' ORDER BY id DESC LIMIT 100", p.lead).map(i => ({ id: i.id, tur: SABLON[i.tur]?.ad || ({ otomasyon: 'Kural', elle: 'Elle gönderildi' })[i.tur] || i.tur, metin: i.metin, durum: i.durum === 'calisiyor' ? 'bekliyor' : i.durum, mesaj: i.mesaj, zaman: i.zaman })) }); }],
  ['POST', '/sms/dene', yonet(async ({ b, ok }) => { await gonder(b.tel, `${ayar().firma || 'CRM'} deneme mesajı. SMS bağlantınız çalışıyor.`, { tur: 'deneme' }); return ok(yanit()); })],
];
module.exports.sms = { hazir, gonder, telYap };
module.exports._test = { tur, tara, taban };
module.exports._kit = { ayar, yaz, sablonlar, doldur, sirala, gorevAc, gorevKapat, gonder, hazir, patron, yerel, gun, isim };
