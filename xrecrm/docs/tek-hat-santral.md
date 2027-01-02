# Tek hat üzerinden arama (bütün ekip aynı numaradan)

> **Not:** Mevcut kurulumda Asterisk'i ayrı bir Santral uygulaması yönetiyor. O kurulum için
> bu belge değil [santral-crm-baglantisi.md](santral-crm-baglantisi.md) geçerlidir. Aşağıdaki
> anlatım, CRM'in Asterisk'e doğrudan bağlandığı (araya uygulama girmeyen) kurulumlar içindir.

Bütün danışmanlar tek bir numaradan arar; müşteri o numarayı geri aradığında
telefon, müşterinin **CRM'deki sorumlusunda** çalar.

```
Danışman (CRM webphone) ─┐
Danışman (CRM webphone) ─┼─ Asterisk/FreePBX ── tek SIP trunk ── müşteri
Danışman (CRM webphone) ─┘        │
                                  └─ "bu numara kimin müşterisi?" ── CRM
```

## Ön koşul: hat kaç görüşme taşıyor?

Aynı anda konuşacak danışman sayısı kadar **eşzamanlı kanal** gerekir; gelen
aramalar da aynı kanalları kullanır. SIM kartlı bir GSM hattı tek görüşme taşır
ve ekip için uygun değildir; operatörden aynı numara için SIP trunk isteyin.

## 1. CRM tarafı

1. Webhook merkezi → **Gelen webhook** oluşturun, yalnız **Gelen arama yönlendirme**
   (`call.route`) işlemini seçin. Verilen adres santralde kullanılır.
2. Her danışman CRM'de telefon simgesinden dahilisini girer. Yönlendirme, müşteri
   kartındaki **sorumlu** ile bu dahiliyi eşleştirir.
3. Entegrasyonlar → Santral → **Gelen arama yedek hedefi** (`PBX_ROUTE_FALLBACK`):
   arayan kayıtlı değilse ya da sorumlusunun dahilisi yoksa aranacak dahili/grup.

Sorgu (santral bunu her gelen aramada çağırır):

```
GET {CRM}/api/hooks/in/{hookId}/{token}/call.route?format=text&phone=05551112233
→ 104
```

`format=text` olmadan JSON döner: `{ ext, target, matched, leadId, leadName, owner }`.
Pasif çalışana yönlendirilmez; sorgu müşteri kaydı açmaz.

## 2. Santral tarafı (Asterisk örneği)

Aşağıdaki dialplan **örnektir**, gerçek trunk ile denenmemiştir; numara biçimi ve
trunk adı operatöre göre uyarlanmalıdır. `func_curl` modülü yüklü olmalıdır.

```ini
; extensions.conf
[globals]
HAT=05310000000                       ; herkesin çıktığı numara
CRM_ROUTE=https://crm.example.com/api/hooks/in/HOOK_ID/TOKEN/call.route
HERKES=PJSIP/101&PJSIP/102&PJSIP/103  ; yedek: bütün dahililer

[from-internal]                       ; danışman → dışarı, hep aynı numarayla
exten => _0X.,1,Set(CALLERID(num)=${HAT})
 same => n,Dial(PJSIP/${EXTEN}@trunk-hat,60)
 same => n,Hangup()
exten => _1XX,1,Dial(PJSIP/${EXTEN},30)  ; dahiliden dahiliye

[from-trunk]                          ; müşteri geri aradı
exten => _X.,1,Set(CURLOPT(conntimeout)=2)
 same => n,Set(CURLOPT(httptimeout)=3)
 same => n,Set(HEDEF=${CURL(${CRM_ROUTE}?format=text&phone=${CALLERID(num)})})
 same => n,GotoIf($["${HEDEF}" = ""]?herkes)
 same => n,Dial(PJSIP/${HEDEF},25)     ; sorumlunun telefonu çalar
 same => n(herkes),Dial(${HERKES},30)  ; açmadıysa / bulunamadıysa herkes
 same => n,Hangup()
```

CRM'e ulaşılamazsa sorgu boş döner ve arama herkeste çalar; müşteri meşgul sesi almaz.

## 3. Güvenlik

- Santral internete yalnız WSS (8089) ve operatörün IP adresine açık olsun.
- Yurt dışı aramaları dialplan'da kapatın (yukarıdaki `_0X.` yerine `_0[2-5]XXXXXXXXX`).
- Webhook adresi anahtar içerir; yalnız santral yapılandırmasında tutun.

Webphone kurulumu için: [webphone.md](webphone.md)
