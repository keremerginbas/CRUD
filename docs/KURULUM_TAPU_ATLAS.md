# Tapu Atlas — XRE sunucusuna kurulum

Bu klasör XRE Parsel Sorgu uygulamasının `dist` klasörünün yerine geçer (aynı Node sunucusu, aynı şifre, aynı `/api`).

1. Eski `parsel-sorgu-app/dist` klasörünü yedekleyin (örn. `dist_eski`).
2. Bu klasörün içeriğini (`index.html`, `ayar.js`, `harita.js` …, `lib/`) yeni bir `dist` klasörüne yükleyin.
3. Node uygulamasını Restart edin. Giriş ekranı, TKGM köprüsü, AI analiz ve emsal özeti otomatik çalışır.
4. THA karoları ve veri dosyaları harita sunucusundan (`ayar.js` içindeki `THA` adresi) gelir. O sunucunun
   `data/` ve `tiles/` yollarına `Access-Control-Allow-Origin: https://xresoftware.com.tr` başlığı eklenmeli,
   ayrıca temel kimlik doğrulama (şifre sorusu) bu yollar için kapatılmalı ya da aynı adresten verilmelidir.
   Bu yapılmazsa harita ve arama çalışır, THA katmanı ve THA listesi boş kalır.

Not: Tarayıcıdan TKGM sorguları günlük sınıra takılırsa uygulama sorguyu otomatik olarak XRE sunucusu üzerinden yapar.
