# İlanRadar 2.0 — Konkordato İlan Toplayıcı

Chrome/Edge eklentisi. Şu iki kaynaktaki konkordato ilanlarının **içine girer** ve her ilandan şunları çeker:

| Alan | ilan.gov.tr | konkordatotakip.com |
| --- | --- | --- |
| Firma adı | İlan metnindeki şirket unvanları (birden fazla firma varsa hepsi) | "ADI / SOYADI / UNVANI" alanı |
| İl / İlçe | İlanın il/ilçe bilgisi | "TİCARET SİCİL / KAYIT YERİ" alanı (ör. `3027 / DİNAR / AFYONKARAHİSAR`), sitenin il kategorisi, ilçe mahkemesi |
| İlan tarihi | Yayım tarihi (Türkiye saatiyle) | Yazının yayım tarihi |
| Telefonlar | İlan metnindeki tüm telefonlar | Komiser bilgileri ve ilan metnindeki tüm telefonlar |

Ek olarak: vergi no, esas no, mahkeme, karar türü, e-posta, ilan bağlantısı ve ilan metni.

> **Telefonlar hakkında önemli not:** Konkordato ilanlarındaki telefonların büyük kısmı firmanın değil,
> mahkemenin atadığı **konkordato komiserlerinin** (mali müşavir, hukukçu vb.) numaralarıdır. Eklenti her
> telefonun yanına kime ait olduğunu yazar (`Komiser`, `Avukat`, `Firma`, `İlan metni`) ve Excel'deki
> **Telefonlar** sayfasında her numarayı açıklamasıyla ayrı satırda verir. İlanda telefon yoksa telefon tahmin edilmez.

## Kurulum

1. `ilanradar-extension` klasörünü kalıcı bir yere koyun (ZIP ise çıkarın).
2. Chrome'da `chrome://extensions` (Edge'de `edge://extensions`) sayfasını açın.
3. Sağ üstten **Geliştirici modu**nu açın → **Paketlenmemiş öğe yükle** → `manifest.json` dosyasının bulunduğu `ilanradar-extension` klasörünü seçin.
4. Araç çubuğundaki yapboz simgesinden **İlanRadar**'ı sabitleyin.

Eski 1.0 sürümünü yüklediyseniz önce onu kaldırın (bu sürüm ayrı bir arşiv kullanır).

## Kullanım

1. İlanRadar simgesine basın → **Paneli aç**.
   (ilan.gov.tr veya konkordatotakip.com'da bir sayfadayken **Bu sayfayı tara** o bağlantıyı panele hazırlar.)
2. **Bağlantılar** kutusunda iki kaynak hazır gelir; her satıra bir bağlantı yazabilirsiniz:
   - ilan.gov.tr kategori sayfası: `https://www.ilan.gov.tr/ilan/kategori/49/konkordato-ve-muhlet-iik-288inci-md?currentPage=0`
     (Sitede il, tarih vb. süzgeç seçip o sayfanın bağlantısını yapıştırırsanız aynı süzgeç kullanılır.)
   - ilan.gov.tr tek ilan: `https://www.ilan.gov.tr/ilan/2326578/...`
   - konkordatotakip.com ana sayfa: `https://www.konkordatotakip.com/`
   - konkordatotakip.com il / tür kategorisi: `https://www.konkordatotakip.com/category/il/afyon/`
   - konkordatotakip.com tek ilan veya etiket sayfası
3. **Başlangıç / bitiş tarihi** ile aralığı, **Kaynak başına en fazla ilan** ile adedi seçin (0 = sınırsız).
   Varsayılan: son 30 gün, kaynak başına 200 ilan.
4. **Taramayı başlat**. İlerleme ve günlük panelde görünür. Tarama süresince panel sekmesini kapatmayın;
   ilan.gov.tr için arka planda bir site sekmesi açılır ve bitince kapanır.
5. **Durdur** ile durdurabilir, **Kaldığı yerden devam et** ile (panel kapanıp açılsa bile) sürdürebilirsiniz.
   "Daha önce kaydedilen ilanları yeniden indirme" açıkken tekrar taramalar yalnız yeni ilanları indirir.

## Kayıtlar ve Excel

- Tablo: tarih, firma adı, il/ilçe, telefonlar, kaynak bağlantısı. Satıra tıklayınca tüm alanlar ve ilan metni açılır.
- Süzgeçler: arama (firma, telefon, il, esas no), kaynak, il, tarih, **Yalnız firmalar** (şahıs konkordatolarını gizler), **Yalnız telefonu olanlar**.
- **Excel indir** ekrandaki süzgeçlere uyan kayıtları indirir:
  - **İlanlar** sayfası: Kaynak, İlan Tarihi, Firma Adı, Tür, Diğer Firmalar, İl, İlçe, Telefon 1-3, Tüm Telefonlar, Telefon Kime Ait, E-posta, Vergi No, Esas No, Mahkeme, Karar, Ticaret Sicil, İlan No, Bağlantı.
  - **Telefonlar** sayfası: her telefon bir satır — numara, kime ait, açıklama, firma, il, ilçe, tarih, bağlantı.
- **CSV indir**: Türkçe Excel ile uyumlu (`;` ayraçlı, UTF-8).
- Veriler yalnız bu tarayıcı profilinde saklanır; **Tümünü sil** hepsini siler.

## Nasıl çalışır (teknik)

- **ilan.gov.tr** bir Angular uygulamasıdır; ilanları sayfada değil, kendi JSON servislerinden yükler
  (`/api/api/services/app/Ad/AdsByFilter` liste, `/AdDetail/GetAdDetail` detay). Site bu servislere dışarıdan
  gelen istekleri reddettiği için eklenti, arka planda açtığı bir ilan.gov.tr sekmesinin içinden, sitenin
  kendi istekleriyle aynı biçimde çağırır. `hook.js` sitenin gönderdiği liste filtresini okur; böylece
  sitede seçtiğiniz süzgeçler aynen uygulanır.
- **konkordatotakip.com** bir WordPress sitesidir; yazılar `/wp-json/wp/v2/posts` servisinden alınır
  (sayfadaki reklam/vinyet katmanlarından etkilenmez). İlan olmayan blog yazıları atlanır.
- Firma adı, telefon, il/ilçe ayrıştırması `lib/parse.js` içindedir ve gerçek ilan örnekleriyle test edilir.
- İstekler arasında varsayılan 800 ms beklenir; siteleri yormamak için 300 ms'nin altına inmez.

## Bilinen sınırlar

- Firma adı serbest metinden çıkarıldığı için alışılmadık yazımlarda (ör. şirket türü eki olmayan unvanlar)
  ad eksik/yanlış çıkabilir; satır ayrıntısında ilan metni ve kaynak bağlantısı her zaman vardır.
- ilan.gov.tr'de il/ilçe, ilanın yayımlandığı yerdir (çoğunlukla mahkemenin yeri; büyük şehirlerde "Merkez").
  Firmanın sicil yeri ayrıca "Ticaret Sicil" sütunundadır.
- Siteler servislerini değiştirirse eklentinin güncellenmesi gerekir; hata günlükte görünür.

## Geliştirici testleri

Eklentiyi kullanmak için gerekmez. Node.js 20+ ile, bu klasörde:

```
npm test
```
