# Dosya Takip Sistemi

Kurslar Tabur Komutanlığı — Savaş Beden Eğitimi Amirliği için sınav/dosya takip
uygulaması. Excel dosyasını yükler, sütunları kendisi tanır, tablo olarak açar;
üzerinde düzenleme yapılır, ana sayfada özet görülür. Giriş sistemi ve kullanıcı
yönetimi vardır; veriler sunucudaki veritabanında (SQLite) tutulur.

## İçindekiler
- `index.html` — tek sayfalık arayüz (giriş, panel, sınavlar, kullanıcılar)
- `api.php` — sunucu: giriş/çıkış, kullanıcılar, sınav verisi (PHP + SQLite)
- `css/stil.css`, `js/` — arayüz
- `js/vendor/xlsx.full.min.js` — Excel okuma/yazma (internet gerektirmez)
- `veri/` — veritabanının tutulduğu klasör (dışarıya kapalı)

## Gereksinim
- PHP 7.4 veya üzeri, `pdo_sqlite` eklentisi açık (Plesk'te genelde açıktır).
- Ayrı bir veritabanı sunucusu, kurulum veya derleme **gerekmez.**

## Kurulum (Plesk)
1. Plesk'te alan adını ekleyin (Alan Adları → Alan Adı Ekle), PHP etkin olsun.
2. Bu klasördeki tüm dosyaları alan adının **httpdocs** klasörüne yükleyin
   (File Manager ya da FTP). Klasör yapısını koruyun (`css/`, `js/`, `img/`, `veri/`).
3. `veri/` klasörünün **yazılabilir** olduğundan emin olun (Plesk'te varsayılan olarak öyledir).
4. Siteyi açın. İlk açılışta **ilk yönetici hesabını** oluşturursunuz; sonra
   Kullanıcılar sayfasından istediğiniz kadar kullanıcı eklersiniz.
5. SSL için: Plesk → SSL/TLS Sertifikaları → Let's Encrypt (alan adı çözülmeye başladıktan sonra).

## Alan adını bu sunucuya yönlendirme (Yöncü)
Alan adınızın isim sunucuları Yöncü'de (`ns1.yoncu.com`, `ns2.yoncu.com`), bu yüzden
DNS kayıtları **Yöncü panelinden** yönetilir. "URL Yönlendirme" aracını **kullanmayın**
(o, başka bir adrese yönlendirme yapar). Bunun yerine:

1. Yöncü → ilgili alan adı → **DNS Kayıtları / DNS Yönetimi**.
2. Şu **A kayıtlarını** ekleyin/düzenleyin (hedef: Plesk sunucu IP'si `213.238.191.154`):
   - `@`  (ya da boş/kök)  →  `213.238.191.154`
   - `www`  →  `213.238.191.154`
3. Kaydedin. Yayılma birkaç dakika–birkaç saat sürebilir.

> Not: Sunucu IP'si değişirse yalnızca bu iki A kaydını güncellemeniz yeter.

## Yerelde deneme
```bash
php -S localhost:8000
```
Sonra tarayıcıda `http://localhost:8000/` açın.

## Testler
```bash
npm test
```
`tests/cekirdek.test.js` (mantık) ve `tests/api.test.js` (sunucu; `php` gerektirir).

## Güvenlik notları
- Şifreler `password_hash` ile saklanır; oturum çerezi HttpOnly + SameSite=Lax; her
  değiştirme işleminde CSRF anahtarı; hatalı girişlerde geçici kilit; silinen kullanıcının
  oturumu düşer.
- Veritabanı dosyası `veri/` içinde rastgele adla durur ve `.htaccess` ile kapatılır.
  **Sunucunuz yalnızca nginx kullanıyorsa `.htaccess` yok sayılır.** Bu durumda ek güvenlik için:
  Plesk'te bir ortam değişkeni `SINAV_VERI_DIZINI` tanımlayıp veritabanını `httpdocs`
  **dışında** bir klasöre aldırabilir ya da nginx'e `location ^~ /veri/ { deny all; }`
  kuralı ekleyebilirsiniz.
