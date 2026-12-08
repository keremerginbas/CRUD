# Brandan

Özel ölçü branda için online tasarım ve sipariş sitesi (brandan.com.tr).

- **İstemci:** React 19, Vite, Tailwind 4, wouter, three.js (tasarım editörü)
- **Sunucu:** Node 22, Express, tRPC, Drizzle ORM, MySQL/MariaDB
- **Ödeme:** PayTR iFrame

## Kurulum

```bash
npm ci
cp .env.example .env   # değerleri doldurun
```

Veritabanı tabloları için `drizzle/0000…0002` dosyalarını, ardından
`database/brandacim_blog_setup.sql` ve `database/2026-12-guncelleme.sql`
dosyalarını sırayla çalıştırın (phpMyAdmin veya `mysql --default-character-set=utf8mb4`).
SQL dosyaları tekrar çalıştırılabilir.

## Komutlar

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme sunucusu (http://localhost:3000) |
| `npm run build` | İstemciyi ve sunucuyu `dist/` altına derler (sayfa şablonu `dist/template.html`) |
| `npm start` | Derlenmiş sürümü üretim modunda çalıştırır |
| `npm test` | Sunucu testleri |
| `npm run check` | Tip denetimi |

## Yayına alma (Plesk / Node.js)

1. `npm ci && npm run build`
2. Uygulama başlangıç dosyası: `dist/index.js`, ortam: `NODE_ENV=production`
3. `.env` değerlerini Plesk ortam değişkenlerine girin.
4. `uploads/` klasörü yazılabilir olmalı ve dağıtımlar arasında korunmalı (müşteri tasarım görselleri burada).
5. PayTR panelinde Bildirim URL: `https://brandan.com.tr/api/paytr/callback`

## Yapı

- `shared/catalog.ts`: ürünler, ölçü sınırları ve fiyat kuralı. Fiyatı hem editör hem sunucu buradan hesaplar; fiyat değiştirmek için yalnızca bu dosya düzenlenir.
- `shared/site.ts`: firma bilgileri (telefon, e-posta, adres). Sayfalar, yapısal veri ve `llms.txt` buradan beslenir.
- `shared/seo.ts`: her sayfanın başlığı, açıklaması, kanonik adresi ve yapısal verisi.
- `server/seo.ts`: bu bilgileri HTML'e gömer; `sitemap.xml`, `robots.txt`, `llms.txt` üretir.
- `/yonetim`: yönetim paneli (siparişler, iletişim mesajları). Şifre `ADMIN_PASSWORD` ile belirlenir.
