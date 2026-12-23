# SMS Paneli: tasarım

**Amaç:** Excel/CSV kişi listesi yüklemek, listeye tek tıkla SMS göndermek, giden/gelen mesajları ve iletim durumunu tek yerde görmek.

**Kapsam dışı (ilk sürüm):** CRM entegrasyonu, ileri tarihli gönderim, yanıt botu.

## Yaklaşımlar
1. **Ayrı panel (seçilen):** React + küçük Node sunucusu + SQLite. Bağımsız; müşteri verisi CRM'den ayrı kalır.
2. SOA CRM içinde ekran: ikinci ekran açtırmaz, CRM koduna erişim ister.
3. Bitrix24 + n8n: az kod; tek tıkla liste gönderimi ve gelen kutusu için yetersiz.

## Kurallar
- Netgsm şifresi yalnızca sunucuda. Varsayılan mod `test`: gerçek SMS gitmez; `NETGSM_MODE=live` ile açılır.
- Mesaj türü zorunlu: bilgilendirme (`iysfilter=0`), kampanya bireysel (`11`), kampanya tacir (`12`).
- Gönderimden önce alıcı ve SMS sayısı gösterilir; onaylanan sayı sunucuda değişmişse gönderim reddedilir.
- Aynı gönderim iki kez oluşturulamaz (istemci anahtarı). Netgsm'den cevap alınamazsa mesaj "belirsiz" olur, otomatik tekrar gönderilmez.
- Engelli numaralara gönderilmez. RET/IPTAL/STOP yazan numara otomatik engellenir.
- Gelen kutusu her zaman tarih aralığıyla sorgulanır (tarihsiz sorguda mesaj bir kez listelenir) ve Netgsm `id` ile tekilleştirilir.
- Rapor: aynı iş için dakikada bir sorgu, toplamda dakikada 60 sınırının altında.
- Herkes kendi hesabıyla girer, ortak kayıtları görür; gönderen kişi kaydedilir.
