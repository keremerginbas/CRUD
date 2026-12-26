// Dağıtım masası: sorumlusu olmayan müşteriler, mükerrer görünenler ve aranmayı bekleyenler tek listede.
// Dağıtımı yönetici yapar (tek tek ya da toplu); sistem yalnız öneri hazırlar. Atama uygulamanın kendi ucuyla yapılır.
'use strict';
const D = require('../db');
const { Hata, uc, yonetici, metin } = require('./63-sozlesme').ortak;
// Dağıtım masasını yöneticiler ve seçilen satış yöneticisi kullanır
const yonet = fn => uc(c => { if (!yonetici(c.u) && !T().satisYon().some(x => x.id === c.u.id)) throw new Hata(403, 'Bu sayfayı yalnız yönetici ve satış yöneticisi kullanabilir.'); return fn(c); });
const IZIN = ['Yıllık izin', 'Haftalık izin', 'Hastalık izni', 'Mazeret izni', 'Geçici görev'];
const T = () => require('./69-takip').arac;
const on = g => String(g || '').replace(/\D/g, '').slice(-10), ad = c => [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim() || 'Adsız';
function liste() {
  const { RETSIZ } = T(), an = Date.now(), kisi = new Map(D.hepsi('SELECT veri FROM users WHERE COALESCE(is_active,1)<>0').map(r => { const u = JSON.parse(r.veri); return [u.id, u]; })), isim = id => { const u = kisi.get(id); return u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : ''; };
  // aynı telefonun en eski kaydı "asıl" sayılır; sonradan gelen aynı numara inceleme listesine düşer
  const ilk = new Map(); for (const r of D.hepsi("SELECT id, gsm, sales_user, created_at FROM leads WHERE COALESCE(gsm,'')<>'' ORDER BY created_at")) { const k = on(r.gsm); if (k.length === 10 && !ilk.has(k)) ilk.set(k, r); }
  const satir = l => ({ id: l.id, ad: ad(l.contact), tel: l.contact?.gsm_normalized || '', proje: D.al('projects', l.project_id || '-')?.name || '', asama: l.journey_stage || 'NEW_LEAD', geldi: l.created_at });
  const bekleyen = [], inceleme = [];
  for (const r of D.hepsi("SELECT veri FROM leads WHERE COALESCE(is_active,1)<>0" + RETSIZ + " AND COALESCE(sales_user,'')='' AND COALESCE(journey_stage,'NEW_LEAD') NOT IN ('LOST','SALE_COMPLETED') ORDER BY created_at DESC LIMIT 500")) {
    const l = JSON.parse(r.veri), e = ilk.get(on(l.contact?.gsm_normalized)), x = satir(l);
    if (e && e.id !== l.id) { const o = D.al('leads', e.id); inceleme.push({ ...x, eski: { id: e.id, ad: ad(o?.contact), danisman: e.sales_user || '', danismanAd: isim(e.sales_user) } }); } else bekleyen.push(x);
  }
  const aranmayan = D.hepsi("SELECT veri FROM leads WHERE journey_stage='NEW_LEAD' AND COALESCE(is_active,1)<>0" + RETSIZ + " AND COALESCE(sales_user,'')<>'' AND created_at>=? AND created_at<=? ORDER BY created_at", new Date(an - 3 * 864e5).toISOString(), new Date(an - 30 * 60e3).toISOString()).map(r => JSON.parse(r.veri)).filter(l => !(l.last_event_at && Date.parse(l.last_event_at) > Date.parse(l.created_at) + 60e3)).slice(0, 200).map(l => ({ ...satir(l), danisman: l.sales_assigned_user_id, danismanAd: isim(l.sales_assigned_user_id), dakika: Math.round((an - Date.parse(l.created_at)) / 60e3) }));
  const say = (q, id) => D.bir(q, id).n, danismanlar = [...kisi.values()].map(u => ({ id: u.id, ad: isim(u.id), rol: u.role, yeni: say("SELECT COUNT(*) n FROM leads WHERE sales_user=? AND journey_stage='NEW_LEAD' AND COALESCE(is_active,1)<>0", u.id), gorev: say("SELECT COUNT(*) n FROM todos WHERE user_id=? AND status='OPEN'", u.id), izinli: T().izinli(u.id) }));
  const bugun = T().gunStr(an), izinler = D.hepsi('SELECT * FROM tk_izin WHERE son>=? ORDER BY bas LIMIT 200', bugun).map(i => ({ id: i.id, user_id: i.user_id, ad: isim(i.user_id), tur: i.tur, bas: i.bas, son: i.son, aciklama: i.aciklama, bugun: i.bas <= bugun, devir: i.devir ? isim(i.devir) : '' }));
  const pasif = D.hepsi('SELECT p.lead_id, p.neden, p.eski, p.zaman FROM tk_pasif p ORDER BY p.zaman DESC LIMIT 300').map(p => { const l = D.al('leads', p.lead_id); return l ? { id: l.id, ad: [l.contact?.first_name, l.contact?.last_name].filter(Boolean).join(' ') || 'Adsız', tel: l.contact?.gsm_normalized || '', proje: D.al('projects', l.project_id || '-')?.name || '', neden: p.neden, eski: p.eski ? isim(p.eski) : '', zaman: p.zaman } : null; }).filter(Boolean), pasifSayi = D.bir('SELECT COUNT(*) n FROM tk_pasif').n;
  return { bekleyen, inceleme, aranmayan, danismanlar, izinler, izinTurleri: IZIN, pasif, pasifSayi, projeler: D.hepsi('SELECT id, name FROM projects WHERE COALESCE(is_active,1)<>0 ORDER BY name').map(p => ({ id: p.id, ad: p.name })), son: D.hepsi("SELECT metin, mesaj, zaman FROM sms_is WHERE tur='dagitim' ORDER BY id DESC LIMIT 20") };
}
module.exports = [
  ['GET', '/dagitim', yonet(({ ok }) => ok(liste()))],
  ['POST', '/dagitim/izin', yonet(({ b, u, ok }) => {
    const kim = T().etkin(String(b.user_id || '')), T_ = /^\d{4}-\d{2}-\d{2}$/; if (!kim) throw new Hata(422, 'Danışmanı seçin.'); if (!IZIN.includes(b.tur)) throw new Hata(422, 'İzin türünü seçin.'); if (!T_.test(b.bas || '') || !T_.test(b.son || '') || b.son < b.bas) throw new Hata(422, 'Başlangıç ve bitiş tarihlerini doğru yazın.');
    const devir = b.devir ? T().etkin(String(b.devir)) : null; if (b.devir && (!devir || devir.id === kim.id)) throw new Hata(422, 'Görevlerin devredileceği kişiyi doğru seçin.');
    D.calistir('INSERT INTO tk_izin (id, user_id, tur, bas, son, aciklama, ekleyen, olustu, devir) VALUES (?,?,?,?,?,?,?,?,?)', D.uuid(), kim.id, b.tur, b.bas, b.son, metin(b.aciklama, 200), String(u.id), Date.now(), devir ? devir.id : ''); return ok(liste());
  })],
  ['DELETE', '/dagitim/izin/:id', yonet(({ p, ok }) => { D.calistir('DELETE FROM tk_izin WHERE id=?', p.id); return ok(liste()); })],
  ['POST', '/dagitim', yonet(async ({ b, u, ok }) => {
    const { ata, etkin, kayit } = T(), l = Array.isArray(b.atamalar) ? b.atamalar : []; if (!l.length) throw new Hata(422, 'Önce müşteri ve danışman seçin.'); if (l.length > 300) throw new Hata(422, 'Bir seferde en çok 300 müşteri dağıtılabilir.');
    const say = new Map(); let hata = 0;
    for (const a of l) { const lead = D.al('leads', String(a.lead || '')), kim = etkin(String(a.kisi || '')); if (!lead || !kim) { hata++; continue; } const pasifti = !!D.bir('SELECT 1 FROM tk_pasif WHERE lead_id=?', lead.id); if (lead.sales_assigned_user_id === kim.id && !pasifti) continue; if (lead.sales_assigned_user_id === kim.id || (await ata(lead, kim))) { say.set(kim.id, (say.get(kim.id) || 0) + 1); if (pasifti) D.calistir('DELETE FROM tk_pasif WHERE lead_id=?', lead.id); } else hata++; }
    const n = [...say.values()].reduce((a, v) => a + v, 0), ozet = [...say].map(([id, v]) => { const k = D.al('users', id); return `${[k.first_name, k.last_name].filter(Boolean).join(' ')} ${v}`; }).join(', ');
    if (n) kayit(`dagitim:${D.uuid()}`, 'dagitim', '', `${[u.first_name, u.last_name].filter(Boolean).join(' ')} ${n} müşteri dağıttı`, ozet);
    return ok({ ...liste(), atanan: n, hata });
  })],
];
