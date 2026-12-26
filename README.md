# SMS Paneli

Netgsm üzerinden SMS göndermek, kişi listesi yüklemek, gelen mesajları ve iletim durumunu görmek için panel.

## Proxmox'a kurulum
Proxmox ana makinesinin komut isteminde (root):

```bash
curl -fsSL https://raw.githubusercontent.com/keremerginbas/CRUD/claude/vibrant-johnson-eldnb5/deploy/proxmox-kur.sh -o /root/sms-kur.sh && bash /root/sms-kur.sh
```

Yeni bir konteyner (`sms-panel`) açılır, mevcut makinelere dokunulmaz. Panel yalnızca yerel ağdan `http://<konteyner IP>:4000` ile açılır ve **test modunda** başlar. `<no>` konteyner numarasıdır:

- Gerçek gönderim: `pct exec <no> -- /usr/local/bin/sms-mod live`, geri dönüş: `pct exec <no> -- /usr/local/bin/sms-mod test`
- Güncelleme: `pct exec <no> -- bash /root/kur.sh` (ayarlar ve veriler korunur)
- Günlük: `pct exec <no> -- journalctl -u sms-panel -n 50`

Başka bir Debian/Ubuntu makinede doğrudan `deploy/kur.sh` çalıştırılabilir.

## İkinci panel: XRE (Erccell)
Aynı makinede, kişileri ve girişi ayrı ikinci bir paneldir (port 4001, veriler `data-xre`, ayarlar `.env.xre`). `kur.sh` sonrası `deploy/xre-kur.sh` ile kurulur; `kur.sh` ikisini birlikte günceller. Mod: `/usr/local/bin/sms-mod-xre live|test`.

Erccell'in API belgesi elimizde olmadığından iletim raporu, gelen SMS ve kampanya (İYS kontrollü) türü yoktur. Numaralar 90 ile gönderilir. Yedeği `data-xre/yedek` içindedir.

## Yedek
Her gece `/opt/sms-panel/data/yedek` içine alınır, 14 gün saklanır. Aynı diskte olduğu için konteyneri Proxmox yedeklemesine de ekleyin (engelli numara listesi de buradadır).

Geri yükleme: `systemctl stop sms-panel`; `data/sms.db`, `sms.db-wal` ve `sms.db-shm` dosyalarını başka yere taşıyın; yedeği `data/sms.db` olarak kopyalayıp sahibini `smspanel` yapın; `systemctl start sms-panel`.

## İnternete açarken
Yönlendiricide port açmayın. HTTPS sağlayan bir ters vekil arkasına alın ve `.env` içinde `COOKIE_SECURE=1`, `TRUST_PROXY=1` yapın.

## Kampanya mesajları
"Kampanya" türünde Netgsm İYS onayını kontrol eder. Netgsm aboneliğinde ticari gönderim yetkisi ve İYS marka kaydı gerekir. Ayarlar'dan kampanya alt metnini (firma bilgisi, MERSİS no, ret yolu) doldurun.

## Geliştirme
Node.js 22.13+ gerekir. `npm install`, `npm run build`, `npm run user:add`, `npm start` ile test modunda http://localhost:4000 adresinde açılır. `npm test` sunucu testlerini çalıştırır. Ayar örneği `.env.example`, tasarım `docs/superpowers/specs/` içindedir.
