# Sahibinden mesajları eklentisi — kısa tasarım

**Amaç:** Sahibinden hesabındaki Mesajlar sekmesinde duran konuşmaları tek dosyada toplamak (müşteri takibi için).

**Hedefler:** Tüm konuşmalar ve içlerindeki her mesaj (metin, yön, tarih), kişi adı, telefon, ilan no/başlık/fiyat; Excel çıktısı; tekrar çalıştırmada yalnızca değişenler.
**Kapsam dışı:** Mesaj gönderme, Soru-Cevap sekmesi, sunucu/Bitrix aktarımı (sonraki adım).
**Olmaması gerekenler:** Doğrulama/giriş sayfasını aşmak, site içi servisleri doğrudan çağırmak, mesajları tarayıcı dışına göndermek.

**Kısıtlar:** Sayfa `banaozel.sahibinden.com/mesajlarim` altında, tek sayfa uygulaması; konuşma tıklamayla açılır, adres `/mesajlarim/<ilanNo>/<kişi>/<konuşma>` olur. Dar pencerede liste açık konuşmaya daralır ("Mesaj listesine geri dön"). Site yalnızca son 1 yılı gösterir.

**Yaklaşımlar**
1. *Ayrı eklenti, ekranı okuyan içerik betiği (seçilen).* XRE Coach'tan `sites.js` ve `core.js` aynen alınır; mesajlara özgü okuyucu ayrı yazılır. Ana eklentiye dokunmaz, izinleri dardır.
2. *Ana eklentiye yeni mod eklemek.* Tek kurulum, ama 1171 satırlık tarayıcı işine ve derlenmiş panele dokunmayı gerektirir; istenen "ayrı eklenti" ile çelişir.
3. *Sitenin mesaj servisini doğrudan çağırmak.* Daha hızlı, ama mevcut eklentinin "özel servis çağrısı yok" kuralına ve kullanım koşullarına aykırı.

**Kararlar (benim tercihim):** Liste kartları sayfanın kendi sınıf adlarıyla okunur; mesaj balonları sınıf adına değil tarih damgasına ve sağ/sol konuma göre bulunur. İlerleme `chrome.storage`'da tutulur, sayfa yenilenirse kaldığı yerden sürer. Konuşmalar arası 2–4,5 sn beklenir. Art arda üç okuma hatasında iş durur.
