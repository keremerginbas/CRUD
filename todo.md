# Özgün ZIP Projesi Üzerinde Yapılanlar

| Durum | İş | Not |
|---|---|---|
| [x] | Giriş yap / üyelik bağlantıları kaldırıldı | Navbar ve ana rota akışı girişsiz hale getirildi. |
| [x] | Ana sayfa yenilendi | Branda üretimi, özel ölçü, hızlı tasarım ve teklif akışı öne çıkarıldı. |
| [x] | Ürünler düzenlendi | PVC, şeffaf, mesh, kamyon, gölgelik ve reklam brandası eklendi. |
| [x] | Blog/haber ve iletişim eklendi | SEO rehberleri ve teklif iletişim sayfası hazırlandı. |
| [x] | Tasarım editörü sadeleştirildi | Header/panel çakışması azaltıldı, açılır kapanır paneller eklendi. |
| [x] | Sallanan branda efekti eklendi | CSS tabanlı kumaş/dalga animasyonu ile gerçekçi ön izleme sağlandı. |
| [x] | Kolay kurulum belgesi eklendi | README_KOLAY_KURULUM.md dosyası hazırlandı. |

# Yeni İstek: Tasarım Editörünü Eski 3D Görünüme Yaklaştırma

- [x] Eski ZIP’teki `Designer.tsx` yapısı ile mevcut `Designer.tsx` yapısını karşılaştır.
- [x] Tasarım editörünü ikinci görseldeki koyu, 3D sahneli, sol ayar paneli ve sağ sipariş paneli düzenine yaklaştır.
- [x] Mevcut girişsiz akışı, ürün verilerini, PNG/JSON indirme ve sepete ekleme işlevlerini koru.
- [x] Header/panel çakışması oluşturmadan responsive davranışı kontrol et.
- [x] `pnpm build` ile derlemeyi doğrula.
- [x] Güncellenmiş teslim ZIP’ini hazırla.

# Yeni İstek: Brandan Marka Dönüşümü, PayTR ve Hayal Host Rehberi

- [x] Mevcut marka metinlerini, alan adı ifadelerini ve ödeme akışı dosyalarını incele.
- [x] Ömür Branda marka adını Brandan / brandacim.com kimliğine dönüştür.
- [x] Branda sitesi için ana sayfa, ürün, iletişim, SEO ve güven unsurlarını güçlendir.
- [x] PayTR entegrasyonu için gerekli ortam değişkenleri, hata kontrolleri ve README yönergelerini netleştir.
- [x] Hayal Host üzerinde kurulum, build alma, çalıştırma, Node.js/PM2 ve domain yönlendirme adımlarını anlatan rehber hazırla.
- [x] Production build çalıştır ve hataları düzelt.
- [x] Güncellenmiş teslim ZIP paketini oluştur.

# Devam Oturumu Görevleri

- [ ] Blog veritabanı için `blogPosts` tablo kurulum SQL dosyasını hazırla.
- [ ] Statik blog yazılarını veritabanına aktaracak seed script'i ekle.
- [ ] PayTR callback endpoint'i için güvenli test script'i ekle ve doğrula.
- [ ] Hayal Host kurulum paketini yeni DB/seed/test adımlarıyla güncelle.
- [ ] Ana sayfada güven, süreç ve teklif odaklı ek bölümlerle geliştirme yap.
- [ ] Tasarım editöründe görseldeki panel üst çakışmasını düzelt.
- [ ] `npm run check` ve `npm run build` kontrollerini çalıştır.
- [ ] Güncel ZIP paketini teslim et.


# Yerel Kurulum Sonrası Kalan Sorunlar

- [ ] Blog sayfasında phpMyAdmin’de görünen `blogposts` kayıtlarının uygulamada görünmemesini veritabanı bağlantısı, `.env` ve tablo adı eşleşmesi üzerinden düzelt.
- [ ] Tasarım editörü ekranında sol panel başlığı ve üst kontrol alanlarının üst üste binmesini kalıcı CSS/JSX yerleşim düzeltmesiyle gider.
- [ ] Kullanıcıya Windows PowerShell üzerinde çalıştırılacak kısa doğrulama komutlarını ver.
