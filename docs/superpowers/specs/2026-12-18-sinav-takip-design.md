# Sınav Takip — kısa tasarım

## Amaç
Dağınık Excel dosyaları yerine sınavları (okul ismi, sınav tarihi, BB durumu ve
diğer sütunlar) tek yerden takip etmek. Herkesin ilk bakışta anlayacağı kadar basit olmalı.

## Hedefler
- Excel/CSV yükle; sistem sütunları kendisi tanısın, tabloya eklesin.
- Tabloda hücreye tıklayıp düzenle, satır ekle/sil, ara, Excel olarak indir.
- Ana sayfada özet: toplam, bu hafta, tarihi geçen, BB durumuna göre sayılar, yaklaşan sınavlar.
- Arayüz Türkçe, tarihler GG.AA.YYYY.

## Hedef dışı
- Giriş/şifre, sunucu, çok kullanıcılı ortak veri (ilk sürümde yok).
- Grafikler, karmaşık filtreler, ayrı sütun eşleştirme ekranı.

## Kaçınılacak
- Kalabalık ekran, çok buton, açıklama gerektiren adımlar.

## Yaklaşımlar
1. **Düz HTML/CSS/JS, veri tarayıcıda (localStorage)** — seçildi. Kullanıcı HTML-CSS-JS
   istedi; kurulum/derleme yok, dosyayı açınca çalışır. Sınırı: veri o tarayıcıda kalır.
2. React (depodaki iskelet) — kullanıcı düz HTML/CSS/JS istediği için elendi.
3. Sunucu + veritabanı — ortak veri sağlar ama giriş sistemi gerektirir; basitlik hedefine ters, sonraya bırakıldı.

## Tasarım
- Tek sayfa: `index.html` içinde üç görünüm (#giris, #panel, #sinavlar), hash ile geçiş.
- Gömme: kullanıcı dosyaları hazır bir domaindeki sayfanın içine koyacak. Bu yüzden tüm yollar göreli,
  dış istek yok, tüm stiller `#sinav-takip` kökü altında; ayrıca `npm run build` her şeyi tek dosyada
  (`dist/sinav-takip.html`) toplar.
- Excel okuma/yazma: SheetJS, depoya kopyalanmış tek dosya (internet gerektirmez).
- Sütun tanıma: başlık metni normalize edilip eş anlamlılarla eşleştirilir
  (okul/kurum → Okul İsmi; tarih → Sınav Tarihi; "bb" → BB Durumu). Tanınmayan
  sütunlar olduğu gibi ek sütun olarak tutulur. Okul sütunu bulunamazsa kullanıcıya sorulur.
- BB durumu değerleri sabit değil: veride ne varsa o; her değere otomatik renk.
- Tekrar yükleme: aynı okul + aynı tarih varsa satır güncellenir, yoksa eklenir.
- Mantık (sütun tanıma, tarih çevirme, birleştirme, özet) arayüzden ayrı, testli bir modülde.

## Yapana bırakılan (benim kararlarım)
Görsel dil, dosya düzeni, test aracı (node:test).

## Güncelleme (kullanıcı isteği): giriş sistemi ve sunucu veritabanı
Kullanıcı sonradan şunları istedi: giriş/çıkış ekranı, istenildiği kadar kullanıcı eklenebilen bir
sayfa ve verilerin sunucuda (PHP + veritabanı) tutulması. Buna göre:
- "Hedef dışı" listesindeki giriş/sunucu maddesi ve yaklaşım 1'deki localStorage kararı geçersiz;
  yaklaşım 3 (sunucu + veritabanı) seçildi. Tek dosya (`dist/`) çıktısı kaldırıldı.
- Sunucu: tek dosya `api.php`, veritabanı SQLite (PDO) — kurulum gerektirmez, dosyaları yükleyince çalışır.
  Veritabanı dosyası `veri/` içinde, rastgele adla, `.htaccess` ile dışarıya kapalı.
- İlk açılışta kullanıcı yoksa "ilk yönetici hesabını oluştur" ekranı çıkar.
- Roller: yönetici (kullanıcı ekler/siler, şifre sıfırlar) ve kullanıcı (sınavları görür/düzenler).
- Güvenlik: `password_hash`, oturum çerezi HttpOnly + SameSite=Lax, her POST'ta CSRF anahtarı,
  hazırlanmış sorgular, 15 dakikada 5 hatalı girişte geçici kilit, son yönetici silinemez.
- Veri tüm kullanıcılar için ortaktır; aynı hücreyi iki kişi değiştirirse son yazan geçerli olur.
