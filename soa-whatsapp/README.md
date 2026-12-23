# SOA CRM WhatsApp

SOA CRM'e WhatsApp ekranı ekler: hat bağlama (kod okutma), sohbetler, dosya, tikler, müşteri kartı bağlantısı, okunmamış sayısı.

- `kur.sh`: Hostinger sunucusunda root olarak kurar ve günceller; `--kaldir` ekranı kaldırır, yazışmaları saklar.
- `motor/`: SOA'ya özel WhatsApp motoru (Evolution API 2.3.7, `/opt/soa-whatsapp`). Yalnız sunucunun içinden erişilir.
- `api/60-whatsapp.js`: hatlar, yetki, kayıt, gönderme, kaçan mesaj kontrolü. Anahtarlar kurulumda sunucuda üretilir (`data/whatsapp.json`).
- `api/61-wa-asistan.js`, `js/sayfalar/whatsapp-asistan.js`: AI asistan. OpenAI anahtarı ekrandan girilir, yalnız sunucuda `data/openai.json` içinde durur.
- Ekran: Sohbetler (WhatsApp görünümü, ses kaydı, tepki, silme, hazır cevap, arama, kişi bilgisi) `js/sayfalar/whatsapp.js`; yöneticiye Bağlantılar, Personel, Performans `js/sayfalar/whatsapp-yonetim.js`.
- `js/`, `css/`: ekran ve sol menü bağlantısı. `index.html`'e tek satır eklenir.

Bağlantı "bağlı cihaz" yöntemiyledir (resmî WhatsApp Business API değildir). Hiç yazışılmamış kişilere hat başına günde en çok 40 ilk mesaj gönderilir.
