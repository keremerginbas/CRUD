# Yapay zeka ile branda tasarımı: tasarım belgesi

Durum: onay bekliyor · 8 Aralık 2026

## Amaç

Müşteri istediği brandayı kendi cümleleriyle anlatır ("kafem için 4×3 şeffaf
branda, üstünde Kahve Durağı yazsın"). Yapay zeka bunu sipariş verilebilir bir
tasarıma çevirir ve müşterinin önüne koyar. Müşteri 3D ön izlemede görür,
konuşarak düzeltir, isterse brandaya basılacak bir görsel de ürettirir ve
sipariş verir.

Neden: bugünkü editör ürün, ölçü, renk, malzeme ve yazıyı tek tek elle
seçtiriyor. Ne istediğini bilen ama hangi ürünün, hangi malzemenin uygun
olduğunu bilmeyen müşteri bu adımda kayboluyor.

## Hedefler

- Tek cümlelik tariften, 10 saniyenin altında, editörde açılmış bir tasarım.
- Konuşarak düzeltme: "rengi lacivert yap", "yazıyı büyüt", "5 metre olsun".
- Reklam ve baskılı brandalar için tarife uygun baskı görseli üretimi.
- Yapay zekanın önerdiği her tasarım, elle yapılmış tasarımla aynı sipariş ve
  ödeme akışından geçer; fiyatı her zaman sunucu hesaplar.
- Maliyet kontrol altında: ziyaretçi başına ve günlük toplam sınırlar.

## Hedef olmayanlar

- Yapay zeka fiyat belirlemez, indirim yapmaz, teslim tarihi vermez.
- Genel sohbet botu değildir; branda dışındaki konulara girmez.
- Üretilen görsel baskıya hazır dosya değildir (aşağıda "Baskı görseli").
- İlk sürümde konuşma geçmişi hesaplara bağlanmaz (sitede üyelik yok).

## Başarısızlık sayılacak durumlar

- Yapay zeka katalogda olmayan ürün, ölçü veya malzeme önerirse.
- Müşteriye gösterilen fiyat ile ödeme ekranındaki fiyat farklı olursa.
- Birisi sistemi kötüye kullanıp OpenAI faturasını şişirebilirse.
- Türkçe karakterler görselde bozuk çıkarsa ("ş", "ğ", "İ").

## Değerlendirilen yaklaşımlar

1. **Yalnızca editörü dolduran asistan.** Yapay zeka ürünü, ölçüyü, rengi,
   yazıyı, malzemeyi seçer. Ucuz ve hızlı, fiyat kesin; ama reklam brandası
   isteyen müşteriye görsel sunamaz.
2. **Yalnızca görsel üreten asistan.** Etkileyici; ama görsel başına maliyet
   yüksek, ölçü ve malzeme bilgisi çıkmaz, sipariş verilebilir bir şey oluşmaz.
3. **İkisi birlikte (seçilen).** Sohbet editörü doldurur; müşteri isterse
   üzerine baskı görseli ürettirir. Önce 1. kısım yayına girer, görsel üretimi
   ikinci adımda eklenir. Seçilme nedeni: her müşteri sipariş verilebilir bir
   tasarım alır, görsel isteyen de alır; pahalı kısım isteğe bağlı kalır.

## Müşterinin göreceği akış

```
Ana sayfa                          Tasarım editörü
┌──────────────────────────┐      ┌─────────────┬──────────────┬───────────┐
│ Brandanı tarif et:       │      │ Asistan     │              │ Özet      │
│ [kafem için 4x3 şeffaf…] │ ───▶ │ > 4×3 m     │  3D ön izleme│ 4 × 3 m   │
│          [Tasarla]       │      │   şeffaf…   │              │ 1.320 ₺   │
└──────────────────────────┘      │ [mesaj yaz] │              │ [Sepete]  │
                                  │ [Görsel üret]│             │           │
                                  └─────────────┴──────────────┴───────────┘
```

1. Müşteri ana sayfadaki kutuya veya editördeki "Asistan" sekmesine tarifini yazar.
2. Asistan tasarımı editöre uygular ve kısa bir açıklama yazar: hangi ürünü
   neden seçtiği, ölçü, fiyat. Eksik bilgi varsa (ör. ölçü) bir soru sorar,
   ama yine de makul bir varsayımla tasarımı gösterir.
3. Müşteri yazarak ya da editörün normal kontrolleriyle düzeltir. İkisi aynı
   tasarım üzerinde çalışır.
4. "Baskı görseli üret" düğmesi tarife göre bir görsel üretir ve brandanın
   yüzeyine yerleştirir. Beğenmezse yeniden ürettirir veya kaldırır.
5. Sepete ekler; sipariş akışı değişmez.

Mobilde asistan, editörün alt sekmelerinden biri olur.

## Nasıl çalışacak

### Sohbet → tasarım

- Yeni sunucu uç noktası `ai.design`: girdi olarak konuşma (son 12 mesaj) ve
  editördeki mevcut tasarım; çıktı olarak tasarım değişikliği ve Türkçe yanıt.
- Model, katalogdan üretilen bir sistem yönergesi alır: ürünler, ölçü
  sınırları, malzemeler, renkler. Katalog değişince yönerge kendiliğinden
  güncellenir (`shared/catalog.ts`).
- Yanıt serbest metin değil, şemaya bağlı JSON'dur (ürün, genişlik, yükseklik,
  renk, yazı, yazı rengi, malzeme, adet, açıklama, soru). Editördeki
  `sanitizeDesign` her alanı ürün sınırlarına çeker; model saçmalasa bile
  editöre geçersiz değer giremez.
- Fiyatı model yazmaz; sunucu hesaplayıp yanıta ekler.
- Editör, tasarımı tek bir nesne olarak alacak şekilde yeniden düzenlendi
  (bu güncellemede yapıldı); asistan aynı yolu kullanır.

### Baskı görseli

- Yeni uç nokta `ai.printImage`: tarif + brandanın en-boy oranı → görsel.
- Görsel sunucuya kaydedilir (`uploads/ai/`), editörde brandanın yüzeyine
  kaplanır, siparişe eklenir. Yönetim panelinde sipariş detayında tarif ve
  görsel birlikte görünür.
- **Yazı görselin içine yazdırılmaz.** Görsel üreten modeller Türkçe
  karakterleri sık sık bozar. Model yalnızca arka plan/illüstrasyon üretir;
  yazı ve logo editörün kendi katmanıyla üstüne konur, böylece her zaman net
  ve doğru olur.
- **Baskı çözünürlüğü:** OpenAI'ın güncel görsel modelleri uzun kenarı 3840
  piksele kadar, 1:3 ile 3:1 arası her en-boy oranında görsel üretebiliyor
  (OpenAI belgeleri, Aralık 2026). Bu küçük brandalar için yeterli olabilir;
  birkaç metrelik reklam brandasında baskı için yine düşük kalır. Bu yüzden
  görsel müşteriye "taslak görsel" olarak sunulur; büyük ebatta atölyenin
  üretimden önce görseli büyütmesi veya yeniden çizmesi gerekir. Bu, sipariş
  sayfasında ve yönetim panelinde açıkça belirtilir. Görsel tek kalitede
  üretilir (`OPENAI_IMAGE_QUALITY`, varsayılan orta); siparişte yeniden
  üretilmez, çünkü yeniden üretim müşterinin gördüğünden farklı bir görsel
  verir.

### Maliyet ve kötüye kullanım

- OpenAI anahtarı yalnızca sunucuda durur (`OPENAI_API_KEY`), tarayıcıya gitmez.
- Sınırlar (hepsi ayarlanabilir, başlangıç değerleri öneridir):
  - Sohbet: ziyaretçi başına saatte 30 mesaj.
  - Görsel: ziyaretçi başına günde 5, site genelinde günde 200.
  - Mesaj uzunluğu 600 karakter.
- Site geneli günlük sınır dolunca asistan kibarca kapanır, editör çalışmaya
  devam eder.
- Tarifler uygunsuz içerik denetiminden geçer.
- Modeller ortam değişkeniyle seçilir (`OPENAI_TEXT_MODEL`,
  `OPENAI_IMAGE_MODEL`); OpenAI model değiştirdiğinde kod değişmez.

### OpenAI tarafı (belgelerinden doğrulandı, Aralık 2026)

- Sohbet: Responses API, şemaya bağlı JSON çıktısı (`text.format`,
  `type: "json_schema"`, `strict: true`).
- Görsel: `POST /v1/images/generations`; yanıt base64 gelir, sunucu dosyaya
  yazar. Eski `gpt-image-1` modeli Ekim 2026'da kapatıldı; güncel model adı
  ortam değişkeninden okunur.
- Müşterinin logosunu görsele yerleştirme (3. aşama): `POST /v1/images/edits`.
- Uygunsuz içerik denetimi: `omni-moderation-latest` (ücretsiz).
- Ücretlendirme kullanım başınadır (token üzerinden); görsel üretimi sohbete
  göre çok daha pahalıdır. Kesin tutarı OpenAI panelindeki maliyet
  hesaplayıcısından görmek gerekir; ilk hafta gerçek kullanımı izleyip
  sınırları ona göre ayarlamayı öneririm.
- OpenAI, görsel modelleri için hesapta "kuruluş doğrulaması" isteyebiliyor;
  anahtarı oluştururken OpenAI panelinden kontrol edilmeli.

### Gizlilik

- Asistan kutusunun altında kısa not: mesajlar tasarım üretmek için OpenAI'a
  gönderilir; kişisel bilgi yazmayın. KVKK ve gizlilik metinlerine ilgili
  madde eklenir.
- Sunucu, OpenAI'a ad, telefon, adres göndermez; yalnızca tarif ve tasarım.

## Aşamalar

1. **Sohbetle tasarım** (`ai.design`, editörde asistan sekmesi, ana sayfa
   kutusu, sınırlar, testler).
2. **Baskı görseli** (`ai.printImage`, yüzeye kaplama, siparişe ekleme,
   yönetim panelinde gösterim).
3. **İnce ayar:** müşterinin yüklediği logoyu yerleştirme önerisi, hazır
   örnek tarifler, kullanım istatistikleri.

## Benim verdiğim, sizin onaylamanız gereken kararlar

- Görsel üretimi için iletişim bilgisi istenmez; sınır IP başınadır.
  (Alternatif: görsel üretmeden önce telefon numarası istemek. Kötüye
  kullanımı azaltır, ama müşteriyi de kaçırır.)
- Yapay zeka görselli siparişler de doğrudan ödemeye geçer; atölye görseli
  üretimden önce müşteriyle teyit eder. (Alternatif: bu siparişlerde ödeme
  yerine "teklif iste" akışı.)
- Başlangıç sınırları yukarıdaki gibidir.

## Uygulayana bırakılanlar

- Sistem yönergesinin tam metni ve örnek konuşmalar.
- Asistan panelinin görsel tasarımı (mevcut `AIChatBox` bileşeni temel alınır).
- Görsel boyutu seçimi: brandanın en-boy oranına en yakın desteklenen boyut.
