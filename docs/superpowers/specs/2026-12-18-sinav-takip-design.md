# Sınav Takip — kısa tasarım

## Amaç
Dağınık Excel dosyaları yerine sınavları (okul ismi, sınav tarihi, BB durumu ve
diğer sütunlar) tek yerden takip etmek. Herkesin ilk bakışta anlayacağı kadar basit olmalı.

## Hedefler
- Excel/CSV yükle; sistem sütunları kendisi tanısın, tabloya eklesin.
- Tabloda hücreye tıklayıp düzenle, satır ekle/sil, ara, Excel olarak indir.
- Ana sayfada özet: toplam, bu hafta, tarihi geçen, BB durumuna göre sayılar, yaklaşan sınavlar.
- Arayüz Türkçe, tarihler GG.AA.YYYY.

## Hedef dışı
- Giriş/şifre, sunucu, çok kullanıcılı ortak veri (ilk sürümde yok).
- Grafikler, karmaşık filtreler, ayrı sütun eşleştirme ekranı.

## Kaçınılacak
- Kalabalık ekran, çok buton, açıklama gerektiren adımlar.

## Yaklaşımlar
1. **Düz HTML/CSS/JS, veri tarayıcıda (localStorage)** — seçildi. Kullanıcı HTML-CSS-JS
   istedi; kurulum/derleme yok, dosyayı açınca çalışır. Sınırı: veri o tarayıcıda kalır.
2. React (depodaki iskelet) — kullanıcı düz HTML/CSS/JS istediği için elendi.
3. Sunucu + veritabanı — ortak veri sağlar ama giriş sistemi gerektirir; basitlik hedefine ters, sonraya bırakıldı.

## Tasarım
- Sayfalar: `index.html` (giriş), `panel.html` (ana sayfa), `sinavlar.html` (tablo).
- Excel okuma/yazma: SheetJS, depoya kopyalanmış tek dosya (internet gerektirmez).
- Sütun tanıma: başlık metni normalize edilip eş anlamlılarla eşleştirilir
  (okul/kurum → Okul İsmi; tarih → Sınav Tarihi; "bb" → BB Durumu). Tanınmayan
  sütunlar olduğu gibi ek sütun olarak tutulur. Okul sütunu bulunamazsa kullanıcıya sorulur.
- BB durumu değerleri sabit değil: veride ne varsa o; her değere otomatik renk.
- Tekrar yükleme: aynı okul + aynı tarih varsa satır güncellenir, yoksa eklenir.
- Mantık (sütun tanıma, tarih çevirme, birleştirme, özet) arayüzden ayrı, testli bir modülde.

## Yapana bırakılan (benim kararlarım)
Görsel dil, dosya düzeni, test aracı (node:test).
