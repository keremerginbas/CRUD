// Onay talepleri: özel indirim, satış iptali ve ödeme planı değişikliği. Talebi satışı gören herkes açar; kararı yalnız şirket sahibi verir.
// Ayrıca: onaylı satışın tutarı, kaporası ya da dairesi sonradan değişirse satış yeniden onaya düşer (onaylanmış bir indirim talebine uyan değişiklik hariç).
'use strict';
const D = require('../db');
const { Hata, uc, yonetici, cagir, metin, satisBedeli } = require('./63-sozlesme').ortak;
D.db.exec(`CREATE TABLE IF NOT EXISTS on_talep (id TEXT PRIMARY KEY, tur TEXT NOT NULL, sale_id TEXT NOT NULL, lead_id TEXT, isteyen TEXT NOT NULL, isteyen_ad TEXT NOT NULL, aciklama TEXT NOT NULL, deger REAL, eski REAL, para TEXT NOT NULL DEFAULT 'TRY', durum TEXT NOT NULL DEFAULT 'bekliyor', karar_not TEXT NOT NULL DEFAULT '', karar_veren TEXT NOT NULL DEFAULT '', olustu INTEGER NOT NULL, karar_zaman INTEGER);
  CREATE INDEX IF NOT EXISTS on_talep_durum ON on_talep (durum, olustu);
  CREATE TABLE IF NOT EXISTS on_iz (sale_id TEXT PRIMARY KEY, iz TEXT NOT NULL, zaman INTEGER NOT NULL);`);
const TUR = { indirim: 'Özel indirim', iptal: 'Satış iptali', plan: 'Ödeme planı değişikliği' };
const isim = u => (u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : ''), tl = (v, c) => `${Number(v || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${!c || c === 'TRY' ? 'TL' : c}`;
const sahipler = () => D.hepsi("SELECT veri FROM users WHERE role='OWNER' AND COALESCE(is_active,1)<>0").map(r => JSON.parse(r.veri));
const bildir = (kime, baslik, govde, yol) => { for (const u of kime) if (u) D.koy('notifications', { id: D.uuid(), created_at: D.iso(), user_id: u.id || u, kind: 'AUTOMATION', title: baslik, body: govde, link_path: yol, is_read: false }); };
async function satisAl(id, u) { const r = await cagir('GET', '/sales/' + encodeURIComponent(id), {}, u); if ((r.code || 200) !== 200 || !r.data?.id) throw new Hata(r.code === 403 ? 403 : 404, 'Satış bulunamadı.'); return r.data; }
const kim = s => `${[s.customer_first_name, s.customer_last_name].filter(Boolean).join(' ') || 'Müşteri'}, ${s.flat_identity_no || 'daire atanmadı'}`;
function gorunum(t) { const s = D.al('sales', t.sale_id); return { id: t.id, tur: t.tur, turAd: TUR[t.tur], sale_id: t.sale_id, lead_id: t.lead_id, musteri: s ? kim(s) : '', proje: s ? D.al('projects', s.project_id || '-')?.name || '' : '', isteyen: t.isteyen_ad, aciklama: t.aciklama, deger: t.deger, eski: t.eski, para: t.para, durum: t.durum, kararNot: t.karar_not, kararVeren: t.karar_veren, olustu: t.olustu, kararZaman: t.karar_zaman }; }
const bekleyenSayi = () => D.bir("SELECT COUNT(*) n FROM on_talep WHERE durum='bekliyor'").n;
const iz = s => [Number(s.sale_price) || 0, s.sale_price_currency || 'TRY', Number(s.deposit_amount) || 0, s.flat_id || ''].join('|');
/** Onaylı satışlarda finansal değişiklik denetimi; 69-takip'in zamanlayıcısı çağırır (Hazır otomasyonlar: "Onaylı satış değişirse yeniden onay") */
function yenidenOnay() {
  D.calistir("DELETE FROM on_iz WHERE sale_id IN (SELECT id FROM sales WHERE COALESCE(approval,'')='PENDING' OR COALESCE(approval,'')='REJECTED')"); // karar bekleyen satışın izi tutulmaz
  let n = 0;
  for (const r of D.hepsi("SELECT veri FROM sales WHERE approval='APPROVED'")) {
    const s = JSON.parse(r.veri), yeni = iz(s), eski = D.bir('SELECT iz FROM on_iz WHERE sale_id=?', s.id)?.iz; if (eski === yeni) continue;
    if (eski == null) { D.calistir('INSERT OR REPLACE INTO on_iz (sale_id, iz, zaman) VALUES (?,?,?)', s.id, yeni, Date.now()); continue; }
    const [ef, , ek, ed] = eski.split('|'), izinli = D.bir("SELECT 1 FROM on_talep WHERE sale_id=? AND tur='indirim' AND durum='onay' AND ABS(deger-?)<0.5 AND karar_zaman>=?", s.id, Number(s.sale_price) || 0, Date.now() - 30 * 864e5);
    if (izinli && Number(ek) === (Number(s.deposit_amount) || 0) && ed === (s.flat_id || '')) { D.calistir('UPDATE on_iz SET iz=?, zaman=? WHERE sale_id=?', yeni, Date.now(), s.id); continue; } // onaylanan indirim uygulanmış
    const fark = [Number(ef) !== (Number(s.sale_price) || 0) && `satış tutarı ${tl(ef, s.sale_price_currency)} → ${tl(s.sale_price, s.sale_price_currency)}`, Number(ek) !== (Number(s.deposit_amount) || 0) && `kapora ${tl(ek, s.deposit_currency)} → ${tl(s.deposit_amount, s.deposit_currency)}`, ed !== (s.flat_id || '') && 'daire değişti'].filter(Boolean).join(', ');
    D.koy('sales', { ...s, approval_status: 'PENDING', decision_note: `Onaydan sonra değişti: ${fark}`, updated_at: D.iso() }); D.calistir('DELETE FROM on_iz WHERE sale_id=?', s.id);
    bildir(sahipler(), 'Onaylı satış değişti, yeniden onayınızda', `${kim(s)}: ${fark}. Sözleşmeler sayfasından inceleyin.`, '/sozlesmeler'); n++;
  }
  return n;
}
module.exports = [
  ['GET', '/onay-talep', uc(({ q, u, ok }) => {
    const hepsi = yonetici(u), d = q.get('durum'), l = D.hepsi('SELECT * FROM on_talep' + (d ? ' WHERE durum=?' : '') + ' ORDER BY (durum=\'bekliyor\') DESC, olustu DESC LIMIT 300', ...(d ? [d] : [])).filter(t => hepsi || t.isteyen === String(u.id));
    return ok({ items: l.map(gorunum), turler: TUR, kararVerebilir: u.role === 'OWNER', bekleyen: hepsi ? bekleyenSayi() : l.filter(t => t.durum === 'bekliyor').length });
  })],
  ['POST', '/onay-talep', uc(async ({ b, u, ok }) => {
    if (!TUR[b.tur]) throw new Hata(422, 'Talep türünü seçin.'); const s = await satisAl(String(b.sale_id || ''), u), aciklama = metin(b.aciklama, 1000); if (aciklama.length < 5) throw new Hata(422, 'Talebin nedenini yazın.');
    if (D.bir("SELECT 1 FROM on_talep WHERE sale_id=? AND tur=? AND durum='bekliyor'", s.id, b.tur)) throw new Hata(422, 'Bu satış için aynı türde bekleyen bir talep zaten var.');
    let deger = null, eski = null, ek = '';
    if (b.tur === 'indirim') {
      eski = satisBedeli(s); deger = Number(String(b.deger ?? '').replace(/\./g, '').replace(',', '.')); if (!Number.isFinite(deger) || deger <= 0) throw new Hata(422, 'İndirimli satış tutarını yazın.'); if (eski && deger >= eski) throw new Hata(422, 'İndirimli tutar mevcut satış tutarından düşük olmalı.');
      let sinir = null; try { sinir = require('./65-proje').finans(s.project_id).maxIndirim; } catch { /* yok */ } const liste = Number(s.list_price || D.al('units', s.flat_id || '-')?.list_price) || eski;
      const yz = v => v.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
      ek = `Satış tutarı ${tl(eski, s.sale_price_currency)} → ${tl(deger, s.sale_price_currency)}${eski ? `, mevcut tutara göre %${yz((eski - deger) / eski * 100)} indirim` : ''}${liste && liste !== eski ? ` (liste fiyatına göre %${yz((liste - deger) / liste * 100)}${sinir != null && sinir !== '' ? `, proje sınırı %${sinir}` : ''})` : sinir != null && sinir !== '' ? ` (proje sınırı %${sinir})` : ''}. `;
    }
    const t = { id: D.uuid(), tur: b.tur, sale_id: s.id, lead_id: s.lead_id || null, isteyen: String(u.id), isteyen_ad: isim(u), aciklama, deger, eski, para: s.sale_price_currency || 'TRY', olustu: Date.now() };
    D.calistir('INSERT INTO on_talep (id, tur, sale_id, lead_id, isteyen, isteyen_ad, aciklama, deger, eski, para, olustu) VALUES (?,?,?,?,?,?,?,?,?,?,?)', t.id, t.tur, t.sale_id, t.lead_id, t.isteyen, t.isteyen_ad, t.aciklama, t.deger, t.eski, t.para, t.olustu);
    bildir(sahipler(), `${TUR[b.tur]} talebi onayınızı bekliyor`, `${kim(s)}. ${ek}İsteyen: ${isim(u)}. Neden: ${aciklama.slice(0, 200)}`, '/sozlesmeler');
    return ok(gorunum(D.bir('SELECT * FROM on_talep WHERE id=?', t.id)));
  })],
  ['POST', '/onay-talep/:id/karar', uc(({ p, b, u, ok }) => {
    if (u.role !== 'OWNER') throw new Hata(403, 'Bu talepleri yalnız şirket sahibi karara bağlayabilir.'); const t = D.bir('SELECT * FROM on_talep WHERE id=?', p.id); if (!t) throw new Hata(404, 'Talep bulunamadı.'); if (t.durum !== 'bekliyor') throw new Hata(422, 'Bu talep zaten karara bağlanmış.');
    const onay = b.onay === true, not = metin(b.not, 500); if (!onay && not.length < 3) throw new Hata(422, 'Reddederken nedenini yazın.');
    D.calistir('UPDATE on_talep SET durum=?, karar_not=?, karar_veren=?, karar_zaman=? WHERE id=?', onay ? 'onay' : 'ret', not, isim(u), Date.now(), t.id);
    const s = D.al('sales', t.sale_id), sonra = { indirim: 'Satış tutarını satış sayfasından güncelleyebilirsiniz.', iptal: 'Satışı satış sayfasından iptal edebilirsiniz.', plan: 'Ödeme planını satış sayfasından güncelleyebilirsiniz.' }[t.tur];
    bildir([t.isteyen], `${TUR[t.tur]} talebiniz ${onay ? 'onaylandı' : 'reddedildi'}`, `${s ? kim(s) : ''}${not ? '. Not: ' + not : ''}${onay ? '. ' + sonra : ''}`, s ? '/sales/' + s.id : '/sozlesmeler');
    return ok(gorunum(D.bir('SELECT * FROM on_talep WHERE id=?', t.id)));
  })],
];
module.exports.bekleyenSayi = bekleyenSayi; module.exports.yenidenOnay = yenidenOnay;
