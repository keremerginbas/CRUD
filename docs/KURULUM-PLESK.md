# Brandan: Plesk'e kurulum (yaklaşık 15 dakika)

Bu paket derlenmiş haldedir; sunucuda derleme yapılmaz.

## 0. Önce yedek alın
Plesk > brandan.com.tr > **Dosyalar**: mevcut uygulama klasörünü (içinde `dist`,
`uploads`, `.env` olan klasör) zip olarak indirin. **Veritabanları** > Dışa aktar
ile veritabanının da yedeğini alın. Bir sorun olursa bu ikisiyle eski hale dönersiniz.

## 1. Dosyaları yükleyin
1. Uygulama klasöründe eski `dist` klasörünün adını `dist-eski` yapın.
2. `brandan-canli.zip` dosyasını uygulama klasörüne yükleyip **Dosyaları çıkar** deyin.
3. Şunlara **dokunmayın**: `uploads/` (müşteri tasarım görselleri) ve `.env`.
   Zip bu ikisinin üzerine yazmaz.
4. Zip'ten çıkan `package.json` ve `package-lock.json` eskilerinin üzerine yazılmalı.

## 2. Veritabanını güncelleyin
Plesk > **Veritabanları** > phpMyAdmin > veritabanınızı seçin > **İçe aktar** >
`database/2026-12-guncelleme.sql`. (Tekrar çalıştırmak zarar vermez.)

## 3. Ayarları girin
`.env` dosyasını açıp aşağıdaki satırları ekleyin veya güncelleyin
(ya da Plesk > Node.js > *Özel ortam değişkenleri*):

```
PUBLIC_SITE_URL=https://brandan.com.tr
JWT_SECRET=            # en az 32 karakter, rastgele
ADMIN_PASSWORD=        # yönetim paneli şifreniz, en az 10 karakter
OPENAI_API_KEY=        # boş bırakırsanız asistan sitede görünmez
```

Mevcut `DATABASE_URL` ve varsa `PAYTR_*` satırları aynen kalır.
Tüm ayarların listesi `.env.example` dosyasındadır.

## 4. Paketleri kurun ve yeniden başlatın
Plesk > brandan.com.tr > **Node.js**:
1. Uygulama başlangıç dosyası: `dist/index.js` (değişmedi).
2. **NPM install** düğmesine basın.
3. **Uygulamayı yeniden başlat** düğmesine basın.

## 5. Kontrol edin
- `https://brandan.com.tr/` açılıyor, ilk girişte "brandan" açılış ekranı görünüyor.
- `https://brandan.com.tr/sitemap.xml` ürün ve blog adreslerini listeliyor.
- `https://brandan.com.tr/olmayan-sayfa` "Sayfa bulunamadı" gösteriyor.
- `https://brandan.com.tr/yonetim` şifrenizle açılıyor.
- Tasarım editöründe "Tasarım asistanı" görünüyor (OpenAI anahtarı girildiyse).
- Deneme siparişi verin; yönetim panelinde göründüğünü kontrol edin.
- PayTR panelinde Bildirim URL: `https://brandan.com.tr/api/paytr/callback`

## Sorun olursa
Plesk > Node.js > günlükler (veya Dosyalar > `logs/`) içindeki hata satırına bakın.
`[Config]` ile başlayan satırlar eksik ayarı söyler. Eski haline dönmek için
yeni `dist` klasörünü silip `dist-eski` adını tekrar `dist` yapın, 0. adımdaki
`package.json` dosyasını geri koyun ve uygulamayı yeniden başlatın.
