# SMS Paneli

Netgsm üzerinden SMS göndermek, kişi listesi yüklemek, gelen mesajları ve iletim durumunu görmek için panel.

## Kurulum
Node.js 22.13 veya üstü gerekir.

```bash
npm install
npm run build
npm run user:add
npm start
```

`user:add` ilk yöneticiyi ekler. Panel http://localhost:4000 adresinde açılır ve **test modunda** başlar: gerçek SMS gitmez.

## Gerçek gönderime geçiş
1. `.env.example` dosyasını `.env` adıyla kopyalayın.
2. `NETGSM_USERNAME` (abone numarası), `NETGSM_PASSWORD` (API alt kullanıcısının şifresi) ve `NETGSM_HEADER` (onaylı mesaj başlığı) alanlarını doldurun. Şifrede `#` veya boşluk varsa değeri tırnak içine alın.
3. `NETGSM_MODE=live` yapıp paneli yeniden başlatın.

`.env` ve `data/` klasörü (müşteri verisi) depoya eklenmez. `data/` klasörünü düzenli yedekleyin.

## İnternete açarken
Paneli HTTPS sağlayan bir ters vekil (nginx, Caddy) arkasında çalıştırın; `COOKIE_SECURE=1` ve `TRUST_PROXY=1` yapın.

## Kampanya mesajları
"Kampanya" türünde Netgsm İYS onayını kontrol eder. Netgsm aboneliğinde ticari gönderim yetkisi ve İYS marka kaydı gerekir. Ayarlar'dan kampanya alt metnini (firma bilgisi, MERSİS no, ret yolu) doldurun.

## Geliştirme
`npm test` sunucu testlerini, `npm run dev` ekranı geliştirme modunda çalıştırır (`npm start` ayrıca açık olmalı). Tasarım: `docs/superpowers/specs/`.
