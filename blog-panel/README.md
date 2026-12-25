# Blog Panel — WHM domainleri için otomatik AI + SEO blog paylaşımı

WHM sunucunuzdaki her domain için **N günde bir (varsayılan 3)** otomatik blog yazısı üretip yayınlayan panel.
Panel PHP/HTML/CSS/JS ile yazıldı; içerik üretimi **n8n** workflow'unda **Claude** ile yapılır.

```
 ┌──────────── Blog Panel (PHP) ────────────┐        ┌──────────────── n8n ────────────────┐
 │ cron/run.php (15 dk'da bir)              │        │ 1. Webhook (Header Auth)            │
 │  └─ vakti gelen domain? ──► iş oluştur ──┼──POST──►│ 2. Siteyi getir + metni çıkar       │
 │                                          │        │ 3. Claude: konu & anahtar kelime    │
 │ api/callback.php  ◄──────────────────────┼──POST───│ 4. Claude: SEO uyumlu makale (JSON) │
 │  ├─ HTML temizleme + SEO puanı           │        │ 5. Sonucu panele gönder             │
 │  ├─ Yayın: WordPress REST / statik HTML  │        └─────────────────────────────────────┘
 │  └─ sonraki paylaşım = +3 gün            │
 └──────────────────────────────────────────┘
```

## Özellikler

- **WHM senkronizasyonu:** `get_domain_info` ile tüm ana/addon/subdomainler (docroot ve cPanel kullanıcısıyla) panele gelir. Yeni domainler pasif eklenir, siz seçip aktifleştirirsiniz.
- **Zamanlama:** Her domain için sıklık (gün) ve yayın saati. Aktifleştirilen domainler aralığa yayılır; 100 domaini aynı anda değil, 3 güne dağıtarak paylaşır. Cron başına iş sınırı vardır.
- **AI analizi (n8n):** Sitenin ana sayfası okunur, sektör / hedef kitle / hedef kelimeler / önceki başlıklar dikkate alınarak tekrar etmeyen, uzun kuyruklu bir konu seçilir; ardından bu plana göre makale yazılır. Çıktı JSON şemasıyla zorunlu kılınır.
- **SEO:** meta başlık/açıklama, slug, odak + ikincil kelimeler, H2/H3 yapısı, iç linkler (önceki yazılardan), SSS. Panel yayından önce 12 maddelik SEO kontrolü yapar ve puanlar; minimum puanın altındaki yazı yayınlanmaz.
- **Yayın yöntemleri:**
  - **Statik HTML (WHM):** WordPress olmayan siteler için `/blog/yazi-slug` sayfası, `blog/index.html`, `sitemap.xml`, `feed.xml` (RSS) üretir; canonical, Open Graph ve JSON-LD (BlogPosting, FAQPage, BreadcrumbList) içerir. Dosyalar WHM API üzerinden ilgili cPanel kullanıcısı adına yazılır.
  - **WordPress:** REST API + Uygulama Şifresi. Kategori, etiket, taslak/yayın; Yoast / Rank Math alanları.
  - **Statik HTML (yerel):** Panel aynı sunucuda ve docroot'a yazma izni varsa doğrudan dosya yazar.
- **Dayanıklılık:** Hata olursa 2 saat sonra tekrar dener; üst üste 3 hatada normal takvime döner. n8n yanıt vermezse 45 dk sonra iş zaman aşımına düşer. Aynı sonucun iki kez gelmesi (n8n retry) çift yazı oluşturmaz.
- **Güvenlik:** Oturum + CSRF, bcrypt şifre, WHM token / WP şifresi / n8n anahtarı veritabanında şifreli (libsodium), n8n ↔ panel arası paylaşılan gizli anahtar + iş başına tek kullanımlık token, AI HTML'i beyaz liste ile temizlenir.

## Gereksinimler

- PHP 8.1+ (`pdo_mysql` veya `pdo_sqlite`, `curl`, `sodium`, `mbstring`, `dom`) — cPanel'de MultiPHP ile seçilebilir
- MySQL/MariaDB (önerilir) veya SQLite
- WHM root (veya yeterli yetkili reseller) API token
- n8n (self-hosted veya n8n Cloud) ve bir Anthropic API anahtarı

## Kurulum

### 1. Paneli yükleyin
Örneğin `panel.alanadiniz.com` subdomain'i açıp `blog-panel` klasörünün içeriğini o subdomain'in docroot'una yükleyin. **SSL'in aktif olduğundan emin olun** (AutoSSL).

cPanel > MySQL Databases'tan bir veritabanı ve kullanıcı oluşturun.

### 2. Kurulum sihirbazı
`https://panel.alanadiniz.com/install.php` adresini açın, veritabanı ve yönetici bilgilerini girin. Kurulum bitince **`install.php` dosyasını silin.**

> Apache'de `app/`, `storage/`, `config.php` erişimi `.htaccess` ile kapatılmıştır. Nginx kullanıyorsanız bu yollar için `deny all` kuralı ekleyin.

### 3. WHM API token
WHM > Development > **Manage API Tokens** > Generate Token. Güvenlik için token'a yalnızca n8n/panel sunucusunun IP'sini izinli girin.
Panelde **Ayarlar > WHM bağlantısı** bölümüne `https://sunucu.alanadiniz.com:2087`, kullanıcı (`root`) ve token'ı girip **Test et**'e basın.

### 4. n8n workflow
1. n8n'de **Credentials** oluşturun (ikisi de *Header Auth* tipinde):
   - `Blog Panel Secret` → Name: `X-Blog-Panel-Secret`, Value: paneldeki gizli anahtar (Ayarlar > n8n > *Göster*)
   - `Anthropic API Key` → Name: `x-api-key`, Value: Anthropic API anahtarınız
2. **Import from File** ile `n8n/blog-generator-workflow.json` dosyasını içe aktarın.
3. *Panel Webhook*, *Claude: Konu Analizi*, *Claude: Makale Yaz* ve *Panele Gönder* düğümlerinde credential'ları seçin (içe aktarmada kimlikler eşleşmeyebilir).
4. Workflow'u **Active** yapın ve Webhook düğümündeki **Production URL**'yi kopyalayın.
5. Panel > Ayarlar > n8n: Webhook adresini yapıştırın, **n8n bağlantısını test et**.

> Varsayılan model `claude-opus-5-5` (effort: `medium`). Ret durumunda istek otomatik olarak uygun bir modele yönlendirilir (`fallbacks: "default"`). Maliyeti düşürmek isterseniz iki Claude düğümündeki Code adımlarında `model` değerini `claude-sonnet-5-5` yapabilirsiniz.

> **OpenAI ile kullanmak isterseniz:** `n8n/blog-generator-workflow-openai.json` dosyasını içe aktarın. Claude düğümleri yerine n8n'in hazır **OpenAI** credential'ını kullanır (Authentication: OpenAI). Model adı *Konu İsteği Oluştur* düğümünün en üstündeki `MODEL` satırından değiştirilir. Webhook yolu `blog-panel-generate-openai` olduğu için iki workflow aynı anda aktif olabilir; panelde hangisinin Production URL'sini girerseniz o kullanılır.

### 5. Cron
cPanel > **Cron Jobs**:
```
*/15 * * * * /usr/local/bin/php /home/KULLANICI/public_html/panel/cron/run.php >/dev/null 2>&1
```
(Tam yol Ayarlar sayfasında gösterilir.)

### 6. Domainleri ayarlayın
1. **Domainler > WHM'den senkronize et**
2. Her domain için **Düzenle**: sektör, hedef kitle, hedef anahtar kelimeler, ton, yayın yöntemi.
3. **Yayın bağlantısını test et** ile yazma/WordPress erişimini doğrulayın.
4. Anahtarı açın (aktif). İlk yazıyı hemen görmek için **Şimdi paylaş**.

#### Sitenin kendi blog tasarımıyla yayın (site şablonu)
Sitenizde zaten bir blog bölümü varsa (ör. `/blog/yazi.html` sayfaları ve `rehber.html` listesi), yeni yazılar aynı tasarımla oraya eklenebilir:

1. Blog klasörüne (ör. `public_html/blog/`) iki şablon dosyası koyun:
   - `_sablon-yazi.html` — mevcut bir yazının kopyası; başlık, açıklama, içerik vb. yerine aşağıdaki yer tutucular yazılır.
   - `_sablon-kart.html` — liste sayfasındaki tek bir yazı kartının HTML'i, yer tutucularla.
2. Liste sayfasında (ör. `rehber.html`) yeni kartların ekleneceği yere şu satırı ekleyin: `<!-- blog-panel:liste -->`
3. Domain ayarlarında **Blog klasörü** = `blog`, **Liste sayfası** = `rehber.html` yapıp **Yayın bağlantısını test et**'e basın.

Panel yalnızca yeni `{slug}.html` dosyasını yazar, liste sayfasına işaretin altına kart ekler ve kökteki `sitemap.xml` / `rss.xml` varsa yeni adresi ekler. Sitenizin diğer dosyalarına dokunmaz; işaret ya da şablon eksikse hiçbir şey yazmadan durur.

**Her yazının kendi klasörü olan siteler** (`/blog/yazi-adi/index.html`, adres `/blog/yazi-adi/`): `_sablon-yazi.html` içine `<!-- blog-panel:klasor -->` satırını ekleyin. Liste sayfası bu durumda genelde `blog/index.html` olur. Örnek: `examples/vakifbarter/`.

| Yer tutucu | Değer |
|---|---|
| `{{title}}`, `{{meta_title}}`, `{{meta_description}}`, `{{excerpt}}` | Başlık ve açıklamalar |
| `{{url}}`, `{{relative_url}}`, `{{slug}}`, `{{list_url}}` | Tam adres, `blog/slug.html` (klasör düzeninde `blog/slug/`), slug, liste sayfası adresi |
| `{{date}}`, `{{date_long}}`, `{{date_iso}}`, `{{reading_minutes}}` | `07.10.2026`, `7 Ekim 2026`, ISO tarih, okuma süresi |
| `{{focus_keyword}}`, `{{keywords}}`, `{{tags}}` | Anahtar kelimeler |
| `{{content}}`, `{{faq}}`, `{{jsonld}}`, `{{related}}` | Yazı HTML'i, SSS bölümü, JSON-LD `<script>`, diğer yazılar listesi (ham HTML) |
| `{{toc}}` | İçindekiler: yazıdaki `<h2>` başlıklarına bağlantı veren `<ul>` (başlıklara `bolum-N` id'si verilir) |
| `{{image_url}}`, `{{image_alt}}`, `{{image_width}}`, `{{image_height}}` | Öne çıkan görsel |
| `{{#image}}…{{/image}}` / `{{^image}}…{{/image}}` | İçerik yalnızca görsel varsa / yoksa yazılır |

#### Footer'da otomatik blog sütunu
Blog klasörüne `_sablon-footer.html` konursa panel, son 5 yazının linklerini footer'a yazar. Footer'ı güncellenecek sayfalara şu satır eklenir:
```
<!-- blog-panel:footer --><!-- /blog-panel:footer -->
```
Bu sayfalar blog klasöründeki `_footer-sayfalar.txt` dosyasında listelenir (her satıra site köküne göre bir yol). Liste sayfası ve son yazıların sayfaları otomatik eklenir. `_sablon-footer.html` içindeki `{{links}}` yerine `<li><a>` listesi, `{{list_url}}` yerine liste sayfasının yolu konur. Sütun ilk yazıyla açılır, her yazıda yenilenir, hiç yazı kalmazsa kaldırılır. Bir sayfa yazılamazsa yayın durmaz; durum **İşler & Kayıtlar**'a yazılır. Örnek: `examples/switchzone/`.

#### Başka firmada barındırılan siteler (cPanel API token)
Site bayi WHM'nizde değilse yöntem olarak **"Statik HTML (başka sunucudaki cPanel hesabı, API token ile)"** seçilir. Sitenin cPanel'inde **Security > Manage API Tokens** bölümünden bir token oluşturun. Domain ayarlarına cPanel adresini (`https://sunucu.firma.com:2083`), kullanıcı adını ve token'ı girin. Token şifreli saklanır. Dosyalar, görseller ve silme işlemleri o hesabın API'siyle yapılır.

#### Yazıları panelden düzenleme
**Yazılar** listesindeki ya da yazı sayfasındaki **Düzenle** butonu düzenleme ekranını açar. Bu ekranda başlık, özet, yazı metni (biçimlendirme araç çubuğu ve HTML görünümüyle), sık sorulan sorular, meta başlık ve açıklama (karakter sayacı ve canlı Google önizlemesiyle), anahtar kelimeler ve kapak görseli değiştirilir.

- Yüklenen görsel (JPG, PNG, WebP) ortadan 3:2 kırpılır, 1536×1024 WebP'ye çevrilir ve telefon fotoğraflarının yönü düzeltilir. Adrese `?v=` eklenir ki önbellekteki eski görsel gösterilmesin.
- **Kaydet ve sitede güncelle** yazının sayfasını, liste kartını, footer linklerini ve görseli birlikte günceller. WordPress sitelerinde yazı ve öne çıkan görsel REST API ile güncellenir.
- Yayında olmayan bir yazı (ör. SEO puanı düşük kaldığı için) düzeltilip **Kaydet ve yayınla** ile elle yayınlanabilir. O ana kadar yüklenen görsel `storage/pending/` klasöründe bekler.
- İçerik kaydedilirken izin verilmeyen HTML (script, iframe, stil vb.) temizlenir; SEO puanı yeniden hesaplanır.

#### Öne çıkan görsel
OpenAI workflow'u her yazı için konuya uygun, yazısız/logosuz bir görsel üretir (1536×1024 WebP) ve Türkçe alt metin yazar. Panel görseli `{blog klasörü}/img/{slug}.webp` olarak yükler (WHM'de geçici cPanel oturumu ile; API token'da *create-user-session* yetkisi gerekir), kapak, `og:image`, Twitter kartı ve JSON-LD'ye ekler. WordPress'te medya kütüphanesine yüklenip öne çıkan görsel yapılır. Görsel üretilemez veya yüklenemezse yazı görselsiz yayınlanır ve durum **İşler & Kayıtlar**'a yazılır. Model ve kalite *Sonucu Hazırla* düğümünün başındaki `IMAGE_MODEL` / `IMAGE_QUALITY` satırlarından değiştirilir.

#### WordPress siteleri
- WP Admin > Kullanıcılar > Profil > **Uygulama Şifreleri** ile şifre oluşturun (Editör veya Yönetici rolü).
- Yoast/Rank Math meta alanlarının dolması için `wordpress/blog-panel-seo-meta.php` dosyasını sitenin `wp-content/mu-plugins/` klasörüne yükleyin.

#### Statik siteler
- Yazılar `https://domain.com/blog/...` altında yayınlanır. Sitenizin menüsüne `/blog/` linki ekleyin.
- Google Search Console'a `https://domain.com/blog/sitemap.xml` adresini ekleyin (veya `robots.txt`'ye `Sitemap:` satırı).
- Sitenizin görünümüyle uyum için domain ayarlarındaki **Ek &lt;head&gt; kodu** alanına sitenizin CSS dosyasını ekleyebilirsiniz.

## Test

Ağ gerektirmeyen uçtan uca test (SQLite + sahte n8n + yerel statik yayın):
```
php tests/smoke_test.php
```

## Arayüz

Panel koyu tema, indigo vurgu ve shadcn/ui tasarım belirteçleriyle Tailwind CSS'ten derlenir. Animasyonlar Motion (framer-motion'ın JS sürümü) ve GSAP + ScrollTrigger (paralaks), ikonlar Lucide, kutlama efekti canvas-confetti ile yapılır. Hepsi `assets/` altında hazır gelir; sunucuda Node gerekmez ve dışarıdan dosya çekilmez. Hareket azaltma tercihi açık olan cihazlarda animasyonlar kapanır.

Tasarımı değiştirmek için:
```
cd ui
npm install
npm run build    # assets/css/app.css, assets/vendor/*, app/icons.php üretir
```
Kaynak stil `ui/src/app.css`, renk ve yazı tipi ayarları `ui/tailwind.config.js` içindedir. PHP'de yeni bir Lucide ikonu kullanmak için `icon('ikon-adi')` yazıp `npm run build` çalıştırın.

## Dosya yapısı

```
index.php, domains.php, domain_edit.php, posts.php, post_view.php, jobs.php, settings.php   Panel sayfaları
api/action.php        Panel içi AJAX işlemleri (tetikle, test, senkronize)
api/callback.php      n8n → panel sonuç teslimi
cron/run.php          Zamanlayıcı
app/src/              Servisler (WhmClient, JobService, Scheduler, SeoAnalyzer, Publisher/*)
app/templates/        Statik blog sayfa şablonları
app/views/            Panel yerleşimi (kenar menü, üst çubuk, script'ler)
assets/               Derlenmiş CSS, panel.js ve kütüphaneler (vendor/)
ui/                   Arayüz kaynakları ve derleme araçları (sunucuya yüklenmesi gerekmez)
n8n/                  İçe aktarılacak n8n workflow'u
wordpress/            WordPress SEO meta mu-plugin
```

## Notlar

- Yapay zekâ içerikleri otomatik yayınlanır. İlk haftalarda yazıları **Yazılar** sayfasından gözden geçirmeniz, gerekirse WordPress'te `Taslak` durumunu kullanmanız önerilir.
- Zamanlama, n8n tetikleme, callback, SEO kontrolü ve yerel statik yayın otomatik testle doğrulanmıştır. WordPress REST ve WHM (`get_domain_info`, `Fileman` API) entegrasyonları resmi API'lere göre yazılmıştır ancak canlı sunucuda denenmemiştir; canlıya almadan önce **Ayarlar > WHM test** ve her domain için **Yayın bağlantısını test et** butonlarını kullanın.
