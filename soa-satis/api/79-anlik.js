// Anlık bildirimler: danışmana yeni müşteri atandığı an ve randevusuna 10 dakika kala bildirim üretir; ekrandaki açılır pencere /anlik ucundan beslenir.
// Yalnız CRM içi bildirimdir, müşteriye mesaj göndermez; bu yüzden otomasyonlardan bağımsız, sürekli açıktır.
'use strict';
const D = require('../db');
const ARA = Number(process.env.AN_ARA) || 5000, ONCE = 10 * 60e3, SAAT = 3600e3;
D.db.exec(`CREATE TABLE IF NOT EXISTS an_sahip (lead_id TEXT PRIMARY KEY, kisi TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS an_gitti (anahtar TEXT PRIMARY KEY, zaman INTEGER NOT NULL);`);
const ad = c => [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim() || 'Adsız müşteri', etkin = id => { const u = id && D.al('users', id); return u && u.is_active !== false ? u : null; };
const saat = t => new Date(new Date(t).getTime() + 3 * SAAT).toISOString().slice(11, 16);
const bildir = (kisi, baslik, govde, yol) => D.koy('notifications', { id: D.uuid(), created_at: D.iso(), user_id: kisi, kind: 'AUTOMATION', title: baslik, body: govde, link_path: yol, is_read: false });
// Uygulama ya da başka bir otomasyon aynı müşteri için az önce haber verdiyse ikinci bildirim çıkmaz
const verildi = (kisi, yol) => D.hepsi('SELECT veri FROM notifications WHERE created_at>=? ORDER BY created_at DESC LIMIT 300', new Date(Date.now() - 2 * 60e3).toISOString()).some(r => { const n = JSON.parse(r.veri); return n.user_id === kisi && n.link_path === yol; });

function musteriler() {
  // İlk çalışmada bugünkü sahipler başlangıç sayılır; eski müşteriler için bildirim yağmaz
  if (!D.bir("SELECT 1 FROM an_gitti WHERE anahtar='taban'")) return D.islem(() => { D.calistir("INSERT OR REPLACE INTO an_sahip (lead_id, kisi) SELECT id, COALESCE(sales_user,'') FROM leads"); D.calistir("INSERT INTO an_gitti (anahtar, zaman) VALUES ('taban', ?)", Date.now()); });
  const l = D.hepsi("SELECT l.id, COALESCE(l.sales_user,'') kisi FROM leads l LEFT JOIN an_sahip a ON a.lead_id=l.id WHERE a.lead_id IS NULL OR a.kisi<>COALESCE(l.sales_user,'')"); if (!l.length) return;
  D.islem(() => { for (const x of l) D.calistir('INSERT INTO an_sahip (lead_id, kisi) VALUES (?,?) ON CONFLICT(lead_id) DO UPDATE SET kisi=excluded.kisi', x.id, x.kisi); });
  const grup = new Map(); for (const x of l) if (x.kisi) grup.set(x.kisi, [...(grup.get(x.kisi) || []), x.id]);
  for (const [kisi, idler] of grup) {
    if (!etkin(kisi)) continue;
    if (idler.length > 3) { bildir(kisi, `${idler.length} yeni müşteriniz var`, 'Müşteriler size atandı. Satış motorunda görebilirsiniz.', '/satis-motoru'); continue; } // toplu dağıtım tek bildirim olur
    for (const id of idler) {
      const m = D.al('leads', id), yol = '/leads/' + id; if (!m || m.is_active === false || (m.created_by_id || m.created_by?.id) === kisi || verildi(kisi, yol)) continue;
      const yeni = Date.now() - Date.parse(m.created_at) < 24 * SAAT, proje = D.al('projects', m.project_id || '-')?.name;
      bildir(kisi, yeni ? 'Yeni müşteriniz var' : 'Size bir müşteri aktarıldı', [ad(m.contact), m.contact?.gsm_normalized, proje].filter(Boolean).join(', '), yol);
    }
  }
}
function randevular() {
  const an = Date.now();
  for (const r of D.hepsi("SELECT veri FROM appointments WHERE status='PLANNED' AND scheduled_at>? AND scheduled_at<=?", new Date(an).toISOString(), new Date(an + ONCE).toISOString())) {
    const a = JSON.parse(r.veri), t = Date.parse(a.scheduled_at), k = `randevu:${a.id}:${a.scheduled_at}`; if (D.bir('SELECT 1 FROM an_gitti WHERE anahtar=?', k)) continue;
    const m = D.al('leads', a.lead_id || '-'), kisi = etkin(a.assigned_user_id) || etkin(m?.sales_assigned_user_id); D.calistir('INSERT INTO an_gitti (anahtar, zaman) VALUES (?,?)', k, an); if (!kisi) continue;
    const dk = Math.max(1, Math.round((t - an) / 60e3)), yer = a.appointment_type === 'ONLINE' ? 'Online görüşme' : a.location_name || 'Ofis';
    bildir(kisi.id, `Randevunuz ${dk} dakika sonra başlıyor`, `${ad(m?.contact || a.contact)}, saat ${saat(t)}, ${yer}`, m ? '/leads/' + m.id : '/satis-motoru');
  }
}
let soylendi = '';
const tur = () => { for (const f of [musteriler, randevular]) try { f(); } catch (e) { if (soylendi !== e.message) console.warn('Anlık bildirim:', soylendi = e.message); } };
setTimeout(tur, 1000).unref(); setInterval(tur, ARA).unref();
setInterval(() => { try { D.calistir("DELETE FROM an_gitti WHERE anahtar<>'taban' AND zaman<?", Date.now() - 7 * 24 * SAAT); } catch { /* sonra */ } }, 6 * SAAT).unref();
module.exports = [
  // Kişinin "son" anından sonra oluşan okunmamış bildirimleri. İlk çağrı yalnız sunucu saatini öğrenir.
  ['GET', '/anlik', ({ q, u, ok }) => {
    const simdi = D.iso(), son = q.get('son') || ''; if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(son)) return ok({ simdi, items: [] });
    const items = D.hepsi('SELECT veri FROM notifications WHERE created_at>=? ORDER BY created_at LIMIT 500', son).map(r => JSON.parse(r.veri)).filter(n => n.user_id === u.id && !n.is_read).slice(-20);
    return ok({ simdi, items: items.map(n => ({ id: n.id, baslik: n.title || 'Bildirim', govde: String(n.body || '').slice(0, 300), yol: n.link_path || '', zaman: n.created_at })) });
  }],
];
