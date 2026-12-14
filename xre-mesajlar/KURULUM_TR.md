# XRE Coach — Mesajlar

Sahibinden hesabınızın **Mesajlar** sekmesindeki konuşmaları okuyup Excel'e aktaran ayrı bir eklenti.
XRE Coach — Veri Çekme eklentisinden bağımsız çalışır; ikisi aynı tarayıcıda birlikte kurulabilir.

## Kurulum
1. Chrome'da `chrome://extensions` (Edge'de `edge://extensions`) sayfasını açın.
2. **Geliştirici modu**nu açın.
3. **Paketlenmemiş öğe yükle**'ye basıp bu klasörü (`xre-mesajlar`) seçin.

## Kullanım
1. Sahibinden hesabınıza giriş yapın.
2. Eklenti simgesine, ardından **Mesajları çek**'e basın. `banaozel.sahibinden.com/mesajlarim` sekmesi açılır
   ve konuşmalar birkaç saniye arayla tek tek okunur. Bu sırada o sekmeyi kapatmayın, başka sayfaya geçirmeyin.
3. Bitince **Excel indir**'e basın. Dosyada iki sayfa vardır:
   - **Konuşmalar**: kişi, telefon, ilan no, ilan başlığı, fiyat, mesaj sayıları, ilk/son mesaj tarihi.
   - **Mesajlar**: her mesaj ayrı satırda; tarih, yön (Gelen/Giden) ve metin.

Yeniden çalıştırdığınızda yalnızca son mesaj tarihi değişen konuşmalar okunur.
Hepsini baştan okutmak için **Hepsini baştan oku** kutusunu işaretleyin.

## Ofisim (kurumsal) hesabı
Bireysel hesapta eklenti mesajlar sayfasını kendisi açar. Ofisim'de ise **önce mesajların listelendiği sayfayı açın,
o sekme öndeyken** eklentiden **Mesajları çek**'e basın; eklenti öndeki sekmede mesaj listesi görürse orayı okur.
Çekmezse aynı sekmedeyken **Sayfa yapısını kaydet**'e basın; inen `sayfa-yapisi.html` dosyasında tüm harf ve rakamlar
maskelidir (isim, mesaj, telefon içermez), yalnızca sayfa iskeleti vardır. Bu dosyayla okuyucu o sayfaya uyarlanır.

## Bilmeniz gerekenler
- Sahibinden yalnızca son 1 yılın mesajlarını gösterir; eklenti de ancak bunları okuyabilir.
- Eklenti yalnızca ekranda görüneni okur. Giriş ya da doğrulama sayfası çıkarsa durur; aşmaya çalışmaz.
- Mesajlar yalnızca bu tarayıcıda saklanır, hiçbir sunucuya gönderilmez.
- Liste "İlana göre grupla" görünümündeyse kişiye göre görünüme alın.
- Mesaj yönü, balonun sağda (giden) ya da solda (gelen) durmasına göre belirlenir.

## Dosyalar
| Dosya | Görev |
|---|---|
| `sites.js`, `core.js` | XRE Coach'tan aynen alınan temel sınıflar (metin temizleme, telefon, ilan no) |
| `reader.js` | Mesajlar sayfasını okur (liste kartları, konuşma balonları) |
| `content.js` | Listeyi gezer, konuşmaları sırayla açar |
| `background.js`, `database.js` | İşi başlatır/durdurur, konuşmaları yerelde saklar |
| `popup.*`, `export.js` | Açılır pencere ve Excel çıktısı |
| `test/` | Sahte mesajlar sayfasıyla uçtan uca deneme: `node test/e2e.js` |
