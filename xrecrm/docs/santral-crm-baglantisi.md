# Santral uygulaması ile CRM bağlantısı

Müşterinin sorumlusu **CRM'de** tutulur. Santral (santral.xresoftware.com.tr, Asterisk'i
yöneten uygulama) gelen aramada sorumluyu CRM'e sorar ve biten aramayı CRM'e yazar.

```
Müşteri → 444 / 0312 → Asterisk → Santral uygulaması ──"bu numara kimin?"──▶ CRM
                                        │  ◀── sorumlunun adı / e-postası ───┘
                                        ├─ sorumlunun paneli ya da cebi çalar
                                        └─ arama bitince ──"arama kaydı"──▶ CRM müşteri kartı
```

## Davranış

| Durum | Ne olur |
|---|---|
| Müşteri CRM'de kayıtlı, sorumlusu Santral'de kullanıcı | Sorumlunun telefonu çalar (Santral'deki yerel kayıt başkasını gösterse bile) |
| Müşteri CRM'de kayıtlı, sorumlusu Santral'de yok ya da pasif | Asistanlara gider |
| Müşteri CRM'de yok | Santral'in kendi kişi listesine bakılır; orada da yoksa asistanlara gider |
| CRM'e ulaşılamıyor (2 sn) | Santral'in kendi kişi listesiyle devam edilir; arama kaybolmaz |
| Arama bitti | CRM'de müşteri kartına süresiyle yazılır; cevapsızlar "cevapsız" görünür |
| Kayıtlı olmayan numara aradı | CRM'de "Telefon" kaynaklı yeni müşteri açılır (giden aramada açılmaz) |

Sorumlu eşleştirmesi sırasıyla: e-posta → e-postanın `@` öncesi (Santral'de `ad.soyad`
olarak kayıtlı hesaplar) → ad. CRM'deki çalışanın e-postası ya da adı Santral'deki
kullanıcıyla aynı olmalıdır.

## Kurulum

1. **CRM:** Webhook merkezi → gelen webhook oluşturun; **Gelen arama yönlendirme**
   (`call.route`) ve **Arama kaydı (PBX/CDR)** (`call.log`) işlemlerini seçin.
2. **Santral (CT 140):** `.env` dosyasına webhook adresini yazıp uygulamayı yeniden başlatın:

   ```
   CRM_HOOK_URL=https://crm.xresoftware.com.tr/api/hooks/in/KIMLIK/ANAHTAR
   ```

   Adres anahtar içerir; yalnız `.env` içinde tutun. Boş bırakılırsa bağlantı kapalıdır
   ve Santral eskisi gibi çalışır.

Asterisk ayarlarında (CT 150) değişiklik gerekmez.

## Santral tarafındaki kod

Santral uygulaması bu deponun `claude/blissful-maxwell-8xset4` dalındadır. Gereken
değişiklik [santral-crm-baglantisi.patch](santral-crm-baglantisi.patch) dosyasındadır
(yeni `server/src/xrecrm.js`, `app.js` içinde yönlendirme ve kapanış, testler). Uygulamak için
o dalda:

```bash
git apply xrecrm/docs/santral-crm-baglantisi.patch
```

## Henüz olmayanlar

- Ses kaydı CRM'e aktarılmıyor; kayıt Santral panelinden dinlenir.
- Gelen aramada CRM ekranında müşteri kartı kendiliğinden açılmıyor.
- CRM'den "ara" düğmesi Santral üzerinden arama başlatmıyor.
