# switchzonepilates.com: başka firmadaki cPanel + footer blog sütunu örneği

Site, bayi WHM'de değil başka bir firmanın cPanel'inde barındırılıyor. Panel, yayın yöntemi **"Statik HTML (başka sunucudaki cPanel hesabı, API token ile)"** seçilerek o hesabın kendi API token'ıyla bağlanıyor.

## Dosyalar (`public_html/blog/`)
- `_sablon-yazi.html`: yazı sayfası. `<!-- blog-panel:klasor -->` sayesinde yazılar `/blog/{slug}/` olarak yayınlanır.
- `_sablon-kart.html`: `/blog` liste sayfasındaki kart (sitenin `card-link` tasarımı).
- `_sablon-footer.html`: footer'daki Blog sütunu. `{{links}}` son 5 yazının `<li><a>` listesi, `{{list_url}}` liste sayfasının yolu. İçindeki `<style>`, sütun eklendiğinde footer ızgarasını 4 sütuna çıkarır.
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
