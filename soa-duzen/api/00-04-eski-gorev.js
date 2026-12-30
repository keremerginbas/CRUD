// Eski gecikmiş görevleri topluca kapatma. Yalnız yönetici. Görev silinmez; "tamamlandı" da sayılmaz (raporlar değişmesin), CANCELLED olur ve geri alınabilir.
'use strict';
const D = require('../db');
const YONETICI = ['OWNER', 'ADMIN'], GUN = 864e5, GUNLER = [7, 14, 30, 60, 90];
D.db.exec('CREATE TABLE IF NOT EXISTS dz_gorev_kapama (id TEXT PRIMARY KEY, zaman TEXT NOT NULL, kim TEXT NOT NULL, kosul TEXT NOT NULL, adet INTEGER NOT NULL, geri TEXT)');
const ad = v => [v && v.first_name, v && v.last_name].filter(Boolean).join(' ');
const gecikenler = () => D.hepsi("SELECT veri FROM todos WHERE status='OPEN' AND lead_id IS NOT NULL AND due_at IS NOT NULL").map(r => JSON.parse(r.veri)).map(v => ({ v, t: new Date(v.due_at).getTime() })).filter(x => x.t < Date.now()).sort((a, b) => a.t - b.t);
const kosul = o => ({ gun: GUNLER.includes(Number(o.gun)) ? Number(o.gun) : 30, kisi: String(o.kisi || ''), sicak: !['0', 'false', ''].includes(String(o.sicak ?? '1')) });
const sicakMi = v => /s[ıi]cak/i.test(String(v.title || '').toLocaleLowerCase('tr-TR'));
const uyan = (l, k) => { const s = Date.now() - k.gun * GUN; return l.filter(x => x.t < s && (!k.kisi || String(x.v.assigned_user_id || 'yok') === k.kisi) && !(k.sicak && sicakMi(x.v))); };
const tekSefer = fn => { D.db.exec('BEGIN IMMEDIATE'); try { const r = fn(); D.db.exec('COMMIT'); return r; } catch (e) { D.db.exec('ROLLBACK'); throw e; } };
const iz = (u, changes) => D.koy('audit_logs', { id: D.uuid(), user_id: u.id, action: 'update', entity_type: 'todo', entity_id: changes.kapama, changes, created_at: D.iso() });
const yetki = fn => x => (YONETICI.includes(x.u && x.u.role) ? fn(x) : x.hata(403, 'Bu işlemi yalnız yönetici yapabilir.'));

module.exports = [
  ['GET', '/eski-gorev', yetki(({ q, ok }) => {
    const k = kosul({ gun: q.get('gun'), kisi: q.get('kisi'), sicak: q.get('sicak') ?? '1' }), hepsi = gecikenler(), l = uyan(hepsi, k), kisi = new Map();
    const isim = new Map(), kim = id => { if (!isim.has(id)) isim.set(id, ad(D.al('users', id)) || 'Sorumlusu yok'); return isim.get(id); };
    for (const x of uyan(hepsi, { ...k, kisi: '' })) { const i = String(x.v.assigned_user_id || 'yok'); kisi.set(i, (kisi.get(i) || 0) + 1); }
    const limit = 50, offset = Math.max(0, Number(q.get('offset')) || 0);
    return ok({ ...k, toplam: l.length, musteri: new Set(l.map(x => x.v.lead_id)).size, geciken: hepsi.length, sicakta: k.sicak ? uyan(hepsi, { ...k, sicak: false }).length - l.length : 0,
      gunler: GUNLER.map(g => ({ gun: g, n: uyan(hepsi, { ...k, gun: g }).length })), kisiler: [...kisi].map(([id, n]) => ({ id, ad: kim(id), n })).sort((a, b) => b.n - a.n),
      randevu: D.hepsi("SELECT scheduled_at t FROM appointments WHERE status='PLANNED'").filter(r => r.t && new Date(r.t).getTime() < Date.now()).length,
      items: l.slice(offset, offset + limit).map(({ v }) => ({ id: v.id, baslik: v.title || 'Görev', t: v.due_at, lead: v.lead_id, musteri: ad((D.al('leads', v.lead_id) || {}).contact) || 'Adsız müşteri', kim: kim(String(v.assigned_user_id || 'yok')) })), limit, offset,
      gecmis: D.hepsi('SELECT id, zaman, kim, kosul, adet, geri FROM dz_gorev_kapama ORDER BY zaman DESC LIMIT 5').map(r => ({ ...r, kim: kim(r.kim), kosul: JSON.parse(r.kosul) })) });
  })],
  ['POST', '/eski-gorev/kapat', yetki(({ b, u, ok, hata }) => {
    const k = kosul(b || {}), l = uyan(gecikenler(), k); if (!l.length) return hata(422, 'Kapatılacak görev yok.');
    if (Number(b.beklenen) !== l.length) return hata(409, `Bu sırada sayı değişti: şimdi ${l.length} görev uyuyor. Listeye yeniden bakıp onaylayın.`);
    const id = D.uuid(), t = D.iso();
    tekSefer(() => { for (const { v } of l) D.koy('todos', { ...v, status: 'CANCELLED', dz_kapama: id, updated_at: t }); D.calistir('INSERT INTO dz_gorev_kapama (id, zaman, kim, kosul, adet) VALUES (?,?,?,?,?)', id, t, u.id, JSON.stringify(k), l.length); iz(u, { kapama: id, toplu_kapatilan_gorev: l.length }); });
    return ok({ id, adet: l.length });
  })],
  ['POST', '/eski-gorev/geri', yetki(({ b, u, ok, hata }) => {
    const r = D.bir('SELECT id, geri FROM dz_gorev_kapama WHERE id=?', String((b && b.id) || '')); if (!r) return hata(404, 'Kapatma kaydı bulunamadı.'); if (r.geri) return hata(409, 'Bu kapatma zaten geri alınmış.');
    const n = tekSefer(() => { let n = 0; for (const x of D.hepsi("SELECT veri FROM todos WHERE status='CANCELLED'")) { const { dz_kapama, ...v } = JSON.parse(x.veri); if (dz_kapama !== r.id) continue; D.koy('todos', { ...v, status: 'OPEN', updated_at: D.iso() }); n++; } D.calistir('UPDATE dz_gorev_kapama SET geri=? WHERE id=?', D.iso(), r.id); iz(u, { kapama: r.id, geri_acilan_gorev: n }); return n; });
    return ok({ adet: n });
  })],
];
