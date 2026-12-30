// Satış motorundaki "sıradaki iş": müşterinin en yakın açık görevi ya da planlı randevusu.
// GET /leads?dz_is=geciken|bugun|yok süzgeci de buradadır; hangi müşterinin görüleceğine yine uygulamanın kendi /leads ucu karar verir.
'use strict';
const D = require('../db');
const handle = (m, yol, q, b, u) => require('../api').handle(m, yol, q || new URLSearchParams(), b || {}, u);
const YONETICI = ['OWNER', 'ADMIN'], TZ = 3 * 3600e3, SAKLA = 8000;
const ISLER = "SELECT id, lead_id, due_at t, 'gorev' tur FROM todos WHERE status='OPEN' AND lead_id IS NOT NULL UNION ALL SELECT id, lead_id, scheduled_at t, 'randevu' tur FROM appointments WHERE status='PLANNED' AND lead_id IS NOT NULL";
const gunSonu = () => { const g = new Date(Date.now() + TZ).toISOString().slice(0, 10); return new Date(new Date(g + 'T00:00:00Z').getTime() - TZ + 864e5).toISOString(); };

// Tarihler farklı biçimde saklanmış olabileceği için karşılaştırma metinle değil zamanla yapılır
function kume(is) {
  const simdi = Date.now(), son = new Date(gunSonu()).getTime(), ilk = new Map();
  for (const r of D.hepsi(ISLER)) { const t = r.t ? new Date(r.t).getTime() : Infinity, k = String(r.lead_id); if (!ilk.has(k) || t < ilk.get(k)) ilk.set(k, t); }
  if (is === 'yok') return { var: x => !ilk.has(String(x.id)) && !['SALE_COMPLETED', 'LOST'].includes(x.journey_stage) };
  const l = new Set([...ilk].filter(([, t]) => (is === 'geciken' ? t < simdi : t >= simdi && t < son)).map(([k]) => k)); return { l, var: x => l.has(String(x.id)) };
}
const bellek = new Map(); // anahtarda total_changes var: herhangi bir kayıt değişince eski sonuç kullanılmaz
async function suz(q, u) {
  const is = q.get('dz_is'), s = new URLSearchParams(q); for (const k of ['dz_is', 'limit', 'offset']) s.delete(k);
  const anahtar = JSON.stringify([u.id, is, s.toString(), D.bir('SELECT total_changes() n').n]), v = bellek.get(anahtar); if (v && Date.now() - v.an < SAKLA) return v.l;
  for (const [k, x] of bellek) if (Date.now() - x.an >= SAKLA) bellek.delete(k);
  const k = kume(is), l = [];
  // Az müşteri aranıyorsa yalnız onların kişileri istenir; bütün liste okunmaz
  if (k.l) {
    if (!k.l.size) return l;
    if (k.l.size <= 5000 && !s.has('contact_id')) { const kisi = [], ids = [...k.l]; for (let i = 0; i < ids.length; i += 500) { const p = ids.slice(i, i + 500); kisi.push(...D.hepsi(`SELECT contact_id c FROM leads WHERE id IN (${p.map(() => '?').join(',')})`, ...p).map(r => r.c)); } if (kisi.every(Boolean)) s.set('contact_id__in', [...new Set(kisi)].join(',')); }
  }
  s.set('limit', '500');
  for (let o = 0; o < 100000; o += 500) {
    s.set('offset', String(o)); const r = await handle('GET', '/leads', s, null, u), g = r.data && r.data.items; if (!Array.isArray(g)) return r;
    for (const x of g) if (k.var(x)) l.push(x); if (g.length < 500 && o + g.length >= (r.data.total || 0) || !g.length) break; await new Promise(setImmediate);
  }
  bellek.set(anahtar, { an: Date.now(), l }); return l;
}

module.exports = [
  ['GET', '/leads', async ({ q, u, ok, hata }) => {
    if (!q.has('dz_is')) return undefined; if (!['geciken', 'bugun', 'yok'].includes(q.get('dz_is'))) return hata(422, 'Süzgeç tanınmadı.');
    const l = await suz(q, u); if (!Array.isArray(l)) return l;
    const limit = Math.min(500, Math.max(1, Number(q.get('limit')) || 50)), offset = Math.max(0, Number(q.get('offset')) || 0); return ok({ items: l.slice(offset, offset + limit), total: l.length, limit, offset });
  }],
  // Karttaki satır: { lead: { ad, t, tur, sayi } }
  ['POST', '/pano-is', async ({ b, u, ok }) => {
    let ids = [...new Set((Array.isArray(b && b.ids) ? b.ids : []).map(String))].slice(0, 1000); const o = {}; if (!ids.length) return ok(o);
    const l = []; for (let i = 0; i < ids.length; i += 500) { const p = ids.slice(i, i + 500); l.push(...D.hepsi(`SELECT * FROM (${ISLER}) WHERE lead_id IN (${p.map(() => '?').join(',')})`, ...p)); }
    const zaman = r => (r.t ? new Date(r.t).getTime() : Infinity); l.sort((x, y) => zaman(x) - zaman(y));
    const gorur = new Map(), bak = async id => { if (YONETICI.includes(u.role)) return true; if (!gorur.has(id)) gorur.set(id, ((await handle('GET', '/leads/' + encodeURIComponent(id), null, null, u)).code || 200) === 200); return gorur.get(id); };
    for (const r of l) { const k = String(r.lead_id); if (o[k]) { o[k].sayi++; continue; } if (!await bak(k)) continue; const v = D.al(r.tur === 'gorev' ? 'todos' : 'appointments', r.id) || {}; o[k] = { ad: r.tur === 'gorev' ? String(v.title || 'Görev').slice(0, 120) : v.appointment_type === 'ONLINE' ? 'Online randevu' : 'Ofis randevusu', t: r.t || null, tur: r.tur, sayi: 1 }; }
    return ok(o);
  }],
];
