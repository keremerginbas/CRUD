# Santral sayfası (Netgsm Netsantral)

SOA CRM v2 için ek sayfa: Netgsm hesabını bağlama, dahili listesi (dahili ↔ kullanıcı eşleştirme),
deneme araması ve tıkla-ara ucu.

## Kurulum

Sunucuda root olarak:

    curl -fsSL https://raw.githubusercontent.com/keremerginbas/CRUD/claude/wizardly-hawking-u26qk6/anahtar-santral/kur.sh | bash

Betik üç yeni dosya ekler, `public/js/app.js` ve `public/js/kabuk.js` dosyalarına birer satır ekler
(önce yedeğini alır) ve v2 servisini yeniden başlatır. Tekrar çalıştırılabilir.

## v2'yi geliştiren kişi için

v2 kaynak klasörünüze şunları da alın; yoksa bir sonraki yüklemenizde sayfa kaybolur:

- `api/40-santral.js` (yeni)
- `public/js/sayfalar/santral.js` (yeni)
- `public/css/santral.css` (yeni)
- `public/js/app.js`: rota listesine `['/santral', 'santral'],`
- `public/js/kabuk.js`: alt menüde Ayarlar'ın üstüne Santral bağlantısı (bkz. `yama.js`)

## Tarayıcı telefonu

- `public/js/santral-telefon.js`: üst çubuktaki telefon düğmesi, panel ve arama penceresi
- `public/js/santral-ara.js`: müşteri kartındaki Ara düğmesi (`app.js` sonunda yüklenir)
- `public/js/santral-telefon-motoru.js`: SIP.js dahil derlenmiş motor; kaynağı `kaynak/`, derleme `bash kaynak/derle.sh`
- Her kullanıcı dahili şifresini bir kez girer; şifreli saklanır, yalnız kendi oturumuna döner
- Netsantral'de dahilinin Bağlantı Tipi **WSS**, Yönlendirme **Pasif** olmalı
- Görüşmeler `santral_aramalar` tablosuna ve müşterinin olaylarına (`CALL_REACHED` / `CALL_NOT_REACHED`) yazılır

## Uçlar (`/api/v1`)

| Uç | Kim | Ne yapar |
|---|---|---|
| `GET /santral` | herkes | Yöneticiye ayar + dahili listesi, diğerlerine yalnız kendi dahilisi |
| `PUT /santral/ayar` | yönetici | Hesap bilgilerini kaydeder (şifre şifreli saklanır, geri okunmaz) |
| `POST /santral/dahililer`, `PATCH`/`DELETE /santral/dahililer/:id` | yönetici | Dahili ekler, atar, siler |
| `POST /santral/deneme` | yönetici | Seçilen dahiliyi çaldırıp yazılan numarayı arar, sonucu bekler |
| `POST /santral/ara` | herkes | `{ lead_id }` ya da `{ numara }`: kişinin kendi dahilisinden arama başlatır |

Veri `kv` tablosunda durur: `santral/ayar`, `santral/dahililer`, `santral/son-deneme`.
Şifreleme anahtarı veritabanının yanındaki `santral.key` dosyasındadır.
