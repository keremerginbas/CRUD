# switchzonepilates.com: başka firmadaki cPanel + footer blog sütunu örneği

Site, bayi WHM'de değil başka bir firmanın cPanel'inde barındırılıyor. Panel, yayın yöntemi **"Statik HTML (başka sunucudaki cPanel hesabı, API token ile)"** seçilerek o hesabın kendi API token'ıyla bağlanıyor.

## Dosyalar (`public_html/blog/`)
- `_sablon-yazi.html`: yazı sayfası. `<!-- blog-panel:klasor -->` ile her yazı `blog/{slug}/index.html` olarak yazılır. Sitenin `.htaccess` dosyası `/sayfa/` adreslerini `/sayfa`'ya yönlendirdiği için `<!-- blog-panel:egik-cizgisiz -->` de var; adresler `/blog/{slug}` biçiminde, sondaki `/` olmadan üretilir.
- `_sablon-kart.html`: `/blog` liste sayfasındaki kart (sitenin `card-link` tasarımı).
- `_sablon-footer.html`: footer'daki Blog sütunu. `{{links}}` son 5 yazının `<li><a>` listesi, `{{list_url}}` liste sayfasının yolu.
- `blog.css`: blog sayfalarının ve footer sütununun stilleri. Sitenin CSP başlığı (`style-src 'self'`) sayfaya gömülü `<style>`'a izin vermediği için bütün stiller bu dosyada. Footer sütunu da onu bir `<link>` ile yükler; sütun eklendiğinde footer ızgarası 4 sütuna çıkar. Değiştirirseniz `?v=` numarasını artırın, çünkü site CSS dosyalarını bir yıl önbellekte tutuyor.
- `_footer-sayfalar.txt`: footer'ı güncellenecek sayfalar (her satıra bir yol). Liste sayfası ve son yazıların sayfaları ayrıca otomatik güncellenir.

Footer'ı güncellenecek her sayfada, "Dersler" sütunundan sonra şu satır bulunur:
```
<!-- blog-panel:footer --><!-- /blog-panel:footer -->
```
İlk yazı yayınlanınca bu işaretlerin arasına Blog sütunu yazılır. Her yeni yazıda liste yenilenir, hiç yazı kalmazsa sütun kaldırılır.

`tools/mk_switchzone.py`, sitenin orijinal dosyalarından şablonları, `/blog` sayfasını ve işaret eklenmiş sayfaları üretir:
```
python3 -I tools/mk_switchzone.py <site-klasörü> <çıktı-klasörü>
```

## Panel ayarları
- **Domain:** `www.switchzonepilates.com` (sitenin kanonik adresi www'li)
- **Yöntem:** Statik HTML (başka sunucudaki cPanel hesabı, API token ile)
- **cPanel adresi / kullanıcı / API token:** sitenin cPanel'inden
- **Docroot:** `/home/<kullanıcı>/public_html`, **Blog klasörü:** `blog`, **Liste sayfası:** `blog/index.html`
