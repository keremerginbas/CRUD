# SOA satış eki

SOA CRM v2'ye eklenir; uygulamanın dosyalarından yalnız `index.html`'e bir satır yazar. Kurulum: depo kökündeki `soa-kur.sh` (hepsi) ya da `kur.sh` (yalnız bu parça), geri alma: `kur.sh --kaldir`.

| Bölüm | Dosya | Not |
|---|---|---|
| Satış onayı ve özet | `js/satis-ozet.js`, `js/sayfalar/satis-dosyalari.js`, `api/00-00-satis-kural.js` | Uygulamanın kendi satış kayıtları (daire bağlama) Sözleşmeler sayfasında onaya düşer; yönetici özeti (liste fiyatı farkı, ödeme planı) görüp uygulamanın kendi onay uçlarıyla karar verir. Kural dosyası uygulamanın uçlarından önce çalışır: onaysız satışta Satış aşaması, dekontsuz ödeme onayı reddedilir. |
| SMS ve hazır otomasyonlar | `api/67-sms.js` | Netgsm hesabı Otomasyonlar > Hazır otomasyonlar sekmesinden bağlanır (`sms.json`, veri klasörü). Müşteri, randevu, satış ve ödeme olaylarında SMS; ödeme gecikmesi ve opsiyon bitişi için satışçıya görev. Değişimi tabloları `sms_son` ile karşılaştırarak bulur; açılmadan önceki kayıtlara mesaj atmaz. |
| Vadesi geçmiş alacaklar | `api/68-alacak.js` | Sözleşmeler sayfasındaki sekme ve CSV dökümü. Yalnız okur. |
| Zamana bağlı otomasyonlar | `api/69-takip.js` | Lead dağıtımı, ilk arama/sıcak/soğuk uyarıları, kademeli gecikme, anket, hukuki süre, şikâyet, günlük özet ve aylık karne. Ayarları `67-sms.js` tutar. Atama ve görev uygulamanın uçlarıyla, bildirim `notifications` tablosuna eklenerek yapılır. |
| Hazır kural paketleri | `api/66-otomasyon.js` | Ulaşılamayan ve teklif takibi: aşama kuralları olarak kurulur. |
| İletişim reddi | `api/65-ret.js` | Müşteri kartından işaretlenir. Otomatik satış mesajı, arama görevi, dağıtım ve havuz bu müşteriyi atlar; ödeme ve randevu bildirimleri sürer. |
| Dağıtım masası | `api/70-dagitim.js`, `js/sayfalar/dagitim.js` | Sorumlusu olmayanlar, aynı telefonla daha önce kayıtlı olanlar ve atanıp aranmayanlar. Atamayı yönetici yapar; sistem yalnız eşit dağıtım önerir. |
| Plan aktarımı | `api/71-plan-aktar.js` | Karttaki ödeme planını satışın ödemelerine bir kez yazar; açık ödeme varsa reddeder, ödenmiş peşinatı yeniden yazmaz. |
| Arama raporu ve özeti | `api/72-arama-analiz.js`, `js/arama-ozet.js` | Netsantral görüşme raporunu okur (süre, ses kaydı), CRM dışı aramaları karta yazar; istenirse kaydı yazıya döküp özetini karta not düşer. Santral hesabını Santral sayfasındaki ayardan, OpenAI anahtarını `openai.json` dosyasından okur. Kayıtlar veri klasöründe `arama-kayit` altında durur. |
| Temas sınırları | `api/66-otomasyon.js`, `api/67-sms.js` | Müşteri başına günde 1 otomatik satış mesajı ve 2 arama görevi, görevler arası 3 saat, 09.00–18.00 dışındaki görev ertesi sabaha. |
| Asistan sayfası, yönetim kısayolları | `js/satis-ek.js` | `/asistan` tam sayfa; Çalışanlar ve izinler (`/users`) ile İşlem günlüğü (`/audit-logs`) uygulamanın kendi sayfalarına menü kısayoludur. |
| Sözleşme dosyaları (eski yöntem) | `api/63-sozlesme.js`, `js/satis-dosya.js` | Satış modülü olan kurulumda yeni dosya açılmaz, var olanlar görünür. Yönetici onayı olmadan Satış aşamasına geçilemez (`api/04-satis-kapi.js`). Tutarlar kuruş olarak tutulur. |
| Facebook formları | `api/64-facebook.js` | Bağlı formlar dakikada bir okunur; dışarıya adres açılmaz. Anahtar veri klasöründe `facebook.json`. |
| Projeler ve gezinti | `api/65-proje.js`, `js/proje-gezi.js` | Fotoğraf, bilgi, sunum. Gezinti kodu bağımsızdır; tek dosyalık sayfa olarak da indirilir. Bilgiler WhatsApp asistanının bilgi tabanına girer. |
| Otomasyonlar | `api/66-otomasyon.js` | Aşamaya gelince görev, WhatsApp mesajı ya da sorumlu atama. 30'dan çok müşteri aynı anda gelirse (toplu aktarım) çalışmaz. |
| CRM asistanı | `api/62-crm-asistan.js`, `api/asistan/isci.js` | Sohbet penceresinde. Yalnız kullanıcının görebildiği kayıtların bellekteki kopyasında SELECT çalıştırır. OpenAI anahtarı WhatsApp > AI Asistan bölümünden girilir. |

CSS sınıfları `sts-`, `stp-`, `sto-`, `sta-`, `stf-`, `gzt-` önekiyle başlar (uygulamada `.sd` gibi kısa adlar kullanılıyor).
