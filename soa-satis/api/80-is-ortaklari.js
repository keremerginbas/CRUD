// İş ortakları: satışçının şirkete getirdiği danışmanlar ve bundan alacağı pay (%). Satışçı kaydı girer; pay oranını yalnız yönetici belirler ve onaylar (oran 0: henüz belirlenmedi);
// ay sonunda kişi başına kaç danışman getirildiği ve toplam pay görülür. Satışçı yalnız kendi kayıtlarını görür.
'use strict';
const D = require('../db');
const { Hata, uc, yonetici, metin } = require('./63-sozlesme').ortak;
D.db.exec(`CREATE TABLE IF NOT EXISTS io_ortak (id TEXT PRIMARY KEY, ad TEXT NOT NULL, telefon TEXT NOT NULL DEFAULT '', firma TEXT NOT NULL DEFAULT '', tarih TEXT NOT NULL, getiren TEXT NOT NULL, oran REAL NOT NULL, tutar REAL, aciklama TEXT NOT NULL DEFAULT '', durum TEXT NOT NULL DEFAULT 'bekliyor', karar_not TEXT NOT NULL DEFAULT '', karar_veren TEXT NOT NULL DEFAULT '', olusturan TEXT NOT NULL, olustu INTEGER NOT NULL, guncel INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS io_ortak_tarih ON io_ortak (tarih, getiren);`);
const isim = u => (u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : '') || 'Silinmiş kullanıcı', yuvar = v => Math.round(v * 100) / 100, bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const kisiler = () => D.hepsi('SELECT veri FROM users WHERE COALESCE(is_active,1)<>0').map(r => JSON.parse(r.veri)), etkin = id => kisiler().find(u => String(u.id) === String(id));
const bildir = (kime, baslik, govde) => { for (const u of kime) D.koy('notifications', { id: D.uuid(), created_at: D.iso(), user_id: u, kind: 'AUTOMATION', title: baslik, body: govde, link_path: '/is-ortaklari', is_read: false }); };
const kayit = id => { const t = D.bir('SELECT * FROM io_ortak WHERE id=?', id); if (!t) throw new Hata(404, 'Kayıt bulunamadı.'); return t; };
const telNo = v => { const s = String(v || '').replace(/\D/g, ''); return s ? s.replace(/^0+/, '').replace(/^90(?=\d{10}$)/, '') : ''; };
const yz = v => '%' + Number(v).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
// "3,5" ve "3.5" yüzde olarak; "1.250.000,50" tutar olarak okunur
const oranOku = v => { const n = Number(String(v ?? '').replace('%', '').trim().replace(',', '.') || NaN); if (!Number.isFinite(n) || n <= 0 || n > 100) throw new Hata(422, 'Pay oranını 0 ile 100 arasında yazın. Örnek: 3 ya da 3,5'); return yuvar(n); };
const tutarOku = v => { const s = String(v ?? '').trim(); if (!s) return null; const n = Number(s.replace(/\./g, '').replace(',', '.')); if (!Number.isFinite(n) || n <= 0) throw new Hata(422, 'Tutarı rakamla yazın ya da boş bırakın.'); return yuvar(n); };
const hakki = (t, u) => yonetici(u) || (t.getiren === String(u.id) && t.durum === 'bekliyor');
function oku(b, u, eski) {
  const y = yonetici(u), ad = metin(b.ad, 120), telefon = telNo(b.telefon), tarih = metin(b.tarih, 10) || bugun(), getiren = y ? String(b.getiren || eski?.getiren || '') : String(u.id);
  if (ad.length < 2) throw new Hata(422, 'Getirilen danışmanın adını yazın.'); if (telefon && telefon.length < 7) throw new Hata(422, 'Telefon numarası eksik görünüyor.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih) || Number.isNaN(Date.parse(tarih)) || new Date(tarih + 'T00:00:00Z').toISOString().slice(0, 10) !== tarih) throw new Hata(422, 'Tarihi seçin.'); if (tarih > bugun()) throw new Hata(422, 'Tarih ileri bir gün olamaz.');
  if (getiren !== eski?.getiren && !etkin(getiren)) throw new Hata(422, 'Getiren kişiyi seçin.');
  // Aynı danışman iki kişinin hanesine yazılmasın
  const ayni = telefon && D.bir("SELECT getiren FROM io_ortak WHERE telefon=? AND durum<>'ret' AND id<>?", telefon, eski?.id || '');
  if (ayni) throw new Hata(422, ayni.getiren === getiren ? 'Bu telefon numarası bu kişide zaten kayıtlı.' : y ? `Bu telefon numarası zaten kayıtlı. Getiren: ${isim(D.al('users', ayni.getiren))}.` : 'Bu telefon numarası başka bir çalışan adına kayıtlı. Yöneticinize danışın.');
  return { ad, telefon, firma: metin(b.firma, 120), tarih, getiren, oran: y ? oranOku(b.oran) : eski?.oran || 0, tutar: tutarOku(b.tutar), aciklama: metin(b.aciklama, 500) };
}
const yazSatir = t => D.calistir('INSERT INTO io_ortak (id, ad, telefon, firma, tarih, getiren, oran, tutar, aciklama, durum, karar_not, karar_veren, olusturan, olustu, guncel) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ad=excluded.ad, telefon=excluded.telefon, firma=excluded.firma, tarih=excluded.tarih, getiren=excluded.getiren, oran=excluded.oran, tutar=excluded.tutar, aciklama=excluded.aciklama, durum=excluded.durum, karar_not=excluded.karar_not, karar_veren=excluded.karar_veren, guncel=excluded.guncel', t.id, t.ad, t.telefon, t.firma, t.tarih, t.getiren, t.oran, t.tutar, t.aciklama, t.durum, t.karar_not, t.karar_veren, t.olusturan, t.olustu, Date.now());
const gorunum = (t, u) => ({ id: t.id, ad: t.ad, telefon: t.telefon, firma: t.firma, tarih: t.tarih, getiren: t.getiren, getirenAd: isim(D.al('users', t.getiren)), oran: t.oran, tutar: t.tutar, pay: t.tutar == null || !t.oran ? null : yuvar(t.tutar * t.oran / 100), aciklama: t.aciklama, durum: t.durum, kararNot: t.karar_not, kararVeren: t.karar_veren, duzenler: hakki(t, u) });

module.exports = [
  ['GET', '/is-ortaklari', uc(({ q, u, ok }) => {
    const y = yonetici(u), ay = /^\d{4}-\d{2}$/.test(q.get('ay') || '') ? q.get('ay') : '';
    const l = D.hepsi(`SELECT * FROM io_ortak WHERE 1=1${ay ? ' AND substr(tarih,1,7)=?' : ''}${y ? '' : ' AND getiren=?'} ORDER BY tarih DESC, olustu DESC`, ...(ay ? [ay] : []), ...(y ? [] : [String(u.id)])).map(t => gorunum(t, u));
    const m = new Map();
    for (const t of l) {
      const o = m.get(t.getiren) || { getiren: t.getiren, ad: t.getirenAd, kisi: 0, oran: 0, pay: 0, odenmemis: 0, bekleyen: 0, tutarsiz: 0 }; m.set(t.getiren, o);
      if (t.durum === 'bekliyor') o.bekleyen++;
      if (t.durum === 'onay' || t.durum === 'odendi') { o.kisi++; o.oran = yuvar(o.oran + t.oran); o.pay = yuvar(o.pay + (t.pay || 0)); if (t.pay == null) o.tutarsiz++; if (t.durum === 'onay') o.odenmemis++; }
    }
    return ok({ items: l, ozet: [...m.values()].filter(o => o.kisi || o.bekleyen).sort((a, b) => b.kisi - a.kisi || b.oran - a.oran || a.ad.localeCompare(b.ad, 'tr')), yonetici: y, ben: String(u.id), bugun: bugun(), kisiler: y ? kisiler().map(k => ({ id: String(k.id), ad: isim(k) })).sort((a, b) => a.ad.localeCompare(b.ad, 'tr')) : [] });
  })],
  ['POST', '/is-ortaklari', uc(({ b, u, ok }) => {
    const y = yonetici(u), v = oku(b, u, null), t = { id: D.uuid(), ...v, durum: y ? 'onay' : 'bekliyor', karar_not: '', karar_veren: y ? isim(u) : '', olusturan: String(u.id), olustu: Date.now() }; yazSatir(t);
    if (!y) bildir(kisiler().filter(yonetici).map(k => k.id), 'Yeni iş ortağı onayınızı bekliyor', `${isim(u)}, ${v.ad} adlı danışmanı getirdi. Pay oranını belirleyip onaylayın.`);
    else if (v.getiren !== String(u.id)) bildir([v.getiren], 'Hanenize iş ortağı eklendi', `${v.ad}, pay: ${yz(v.oran)}.`);
    return ok(gorunum(t, u));
  })],
  ['PUT', '/is-ortaklari/:id', uc(({ p, b, u, ok }) => {
    const t = kayit(p.id); if (!hakki(t, u)) throw new Hata(403, 'Bu kaydı yalnız yönetici değiştirebilir.'); if (t.durum === 'odendi') throw new Hata(422, 'Ödenmiş kayıt değiştirilemez. Önce ödemeyi geri alın.');
    const n = { ...t, ...oku(b, u, t) }; yazSatir(n); return ok(gorunum(n, u));
  })],
  ['POST', '/is-ortaklari/:id/durum', uc(({ p, b, u, ok }) => {
    if (!yonetici(u)) throw new Hata(403, 'Bu işlemi yalnız yönetici yapabilir.'); const t = kayit(p.id), not = metin(b.not, 300);
    const IZIN = { bekliyor: ['onay', 'ret'], onay: ['odendi', 'ret'], ret: ['onay'], odendi: ['onay'] }; if (!(IZIN[t.durum] || []).includes(b.durum)) throw new Hata(422, 'Kayıt bu arada değişmiş. Sayfayı yenileyin.'); if (b.durum === 'ret' && not.length < 3) throw new Hata(422, 'Reddederken nedenini yazın.');
    if (b.durum === 'onay' && t.durum === 'ret' && t.telefon && D.bir("SELECT 1 FROM io_ortak WHERE telefon=? AND durum<>'ret' AND id<>?", t.telefon, t.id)) throw new Hata(422, 'Bu telefon numarası başka bir kayıtta var.');
    const oran = b.durum === 'onay' && t.durum !== 'odendi' ? oranOku(b.oran ?? (t.oran || '')) : t.oran;
    const n = { ...t, oran, durum: b.durum, karar_not: b.durum === 'ret' ? not : '', karar_veren: isim(u) }; yazSatir(n);
    const baslik = t.durum === 'odendi' ? null : { onay: 'İş ortağı kaydınız onaylandı', ret: 'İş ortağı kaydınız reddedildi', odendi: 'İş ortağı payınız ödendi' }[b.durum]; if (baslik && t.getiren !== String(u.id)) bildir([t.getiren], baslik, b.durum === 'ret' ? `${t.ad}. Neden: ${not}` : `${t.ad}, pay: ${yz(oran)}.`);
    return ok(gorunum(n, u));
  })],
  ['DELETE', '/is-ortaklari/:id', uc(({ p, u, ok }) => { const t = kayit(p.id); if (!hakki(t, u)) throw new Hata(403, 'Bu kaydı yalnız yönetici silebilir.'); if (t.durum === 'odendi') throw new Hata(422, 'Ödenmiş kayıt silinemez. Önce ödemeyi geri alın.'); D.calistir('DELETE FROM io_ortak WHERE id=?', t.id); return ok({ ok: true }); })],
];
