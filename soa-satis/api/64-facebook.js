// Facebook ve Instagram müşteri formları: bağlanan formlara gelen kişiler dakikada bir okunur ve müşteri olarak açılır.
// Dışarıya adres açılmaz; sunucu Facebook'a kendisi sorar. Erişim anahtarı veri klasöründeki facebook.json dosyasında durur, ekrana geri gönderilmez.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const D = require('../db');
const { Hata, uc, yonet, cagir, metin, KLASOR } = require('./63-sozlesme').ortak;

D.db.exec(`CREATE TABLE IF NOT EXISTS fb_form (id TEXT PRIMARY KEY, veri TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS fb_kisi (id TEXT PRIMARY KEY, form TEXT NOT NULL, durum TEXT NOT NULL, ad TEXT DEFAULT '', lead_id TEXT, mesaj TEXT DEFAULT '', veri TEXT DEFAULT '{}', geldi INTEGER NOT NULL, islendi INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS fb_kisi_form ON fb_kisi(form, geldi);`);
const DOSYA = path.join(KLASOR, 'facebook.json'), ADRES = process.env.FB_ADRES || 'https://graph.facebook.com/v27.0', ARA = Number(process.env.FB_ARA) || 60e3;
const anahtar = () => { try { return JSON.parse(fs.readFileSync(DOSYA, 'utf8')).anahtar || ''; } catch { return ''; } };
let sayfaAnahtar = new Map(), son = { an: 0, hata: '' };

async function fb(yol, q, token) {
  const u = new URL(ADRES + yol); for (const [k, v] of Object.entries(q || {})) u.searchParams.set(k, v); let r;
  try { r = await fetch(u, { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(30e3) }); } catch { throw new Hata(503, 'Facebook’a ulaşılamadı.'); }
  const j = await r.json().catch(() => ({})); if (r.ok && !j.error) return j;
  const e = j.error || {}, k = Number(e.code); console.warn('Facebook:', r.status, k, String(e.message || '').replace(/EAA\w+/g, 'EAA…').slice(0, 300));
  if (k === 190) throw new Hata(422, 'Facebook bağlantı anahtarı geçersiz ya da süresi dolmuş. Yeni anahtar yapıştırın.');
  if (k === 10 || k === 3 || (k >= 200 && k < 300)) throw new Hata(422, 'Anahtarın izni eksik. Gerekenler: leads_retrieval, pages_show_list, pages_read_engagement, pages_manage_ads, ads_management.');
  if ([4, 17, 32, 341, 613, 80001, 80005].includes(k)) throw new Hata(429, 'Facebook şu an çok istek aldığını söylüyor. Biraz sonra kendiliğinden devam eder.');
  throw new Hata(502, 'Facebook isteği kabul etmedi: ' + metin(e.message || r.status, 200).replace(/EAA\w+/g, 'EAA…'));
}
async function hepsi(yol, q, token, en = 20) { const o = []; let after = ''; for (let i = 0; i < en; i++) { const j = await fb(yol, { ...q, ...(after ? { after } : {}) }, token); o.push(...(j.data || [])); after = j.paging?.next ? j.paging.cursors?.after : ''; if (!after) break; } return o; }
async function sayfalar(token = anahtar()) { const l = await hepsi('/me/accounts', { fields: 'id,name,access_token', limit: 100 }, token); sayfaAnahtar = new Map(l.map(s => [String(s.id), s.access_token || token])); return l; }

const formlar = () => D.hepsi('SELECT * FROM fb_form').map(r => ({ id: r.id, ...JSON.parse(r.veri) }));
const formKoy = ({ id, ...v }) => D.calistir('INSERT INTO fb_form (id, veri) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET veri=excluded.veri', id, JSON.stringify(v));

// ---------- kişiyi müşteriye çevirme ----------
const KOD = ['90', '44', '49', '31', '33', '32', '43', '41', '46', '357', '380', '994', '964', '966', '971', '98', '7', '1'];
function telCoz(v) {
  const s = String(v || '').trim(); let d = s.replace(/\D/g, ''); if (s.startsWith('+') || s.startsWith('00')) d = d.replace(/^00/, ''); else if (/^0[2-5]\d{9}$/.test(d)) d = '9' + d; else if (/^[2-5]\d{9}$/.test(d)) d = '90' + d;
  if (d.startsWith('900')) d = '90' + d.slice(3); if (/^90/.test(d) ? !/^90[2-5]\d{9}$/.test(d) : d.length < 8 || d.length > 14) return null; const kod = KOD.find(k => d.startsWith(k)); return kod ? { kod, gsm: d.slice(kod.length), tam: d } : null;
}
const AD = { full_name: 'ad', first_name: 'adi', last_name: 'soyadi', phone_number: 'tel', phone: 'tel', email: 'eposta', city: 'sehir' };
function coz(k) {
  const o = { cevaplar: [] };
  for (const f of k.field_data || []) { const v = metin((f.values || []).join(', '), 500), a = AD[f.name] || (/^(telefon|cep|tel)/i.test(f.name) ? 'tel' : /^(ad[ıi]?_?(ve_)?soyad|isim)/i.test(f.name) ? 'ad' : ''); if (!v) continue; if (a && !o[a]) o[a] = v; else o.cevaplar.push([metin(String(f.name).replace(/_/g, ' '), 200), v]); }
  if (!o.adi && o.ad) { const p = o.ad.split(/\s+/); o.soyadi = o.soyadi || (p.length > 1 ? p.pop() : ''); o.adi = p.join(' '); } return o;
}
const patron = () => { const r = D.bir("SELECT veri FROM users WHERE role='OWNER' AND COALESCE(is_active,1)<>0 LIMIT 1") || D.bir("SELECT veri FROM users WHERE role='ADMIN' AND COALESCE(is_active,1)<>0 LIMIT 1"); if (!r) throw new Hata(500, 'Yönetici hesabı bulunamadı.'); return JSON.parse(r.veri); };
async function musteriAc(form, k) {
  const c = coz(k), ad = [c.adi, c.soyadi].filter(Boolean).join(' '), yaz = (durum, lead_id, mesaj) => D.calistir('INSERT INTO fb_kisi (id, form, durum, ad, lead_id, mesaj, veri, geldi, islendi) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET durum=excluded.durum, lead_id=excluded.lead_id, mesaj=excluded.mesaj, islendi=excluded.islendi', String(k.id), form.id, durum, ad, lead_id, mesaj, JSON.stringify(k), new Date(k.created_time).getTime() || Date.now(), Date.now());
  const t = telCoz(c.tel); if (!t) return yaz('sorun', null, c.tel ? 'Telefon numarası anlaşılamadı: ' + c.tel : 'Formda telefon numarası yok.');
  const u = patron(), kisiler = (form.kisiler || []).filter(i => { const x = D.al('users', i); return x && x.is_active !== false; }), sorumlu = kisiler.length ? kisiler[(form.sira || 0) % kisiler.length] : null;
  const kay = await cagir('GET', '/settings/lead-sources', {}, u).catch(() => null), kl = kay && (Array.isArray(kay.data) ? kay.data : kay.data?.items) || [], kaynak = kl.find(x => /facebook/i.test(x.name) && x.is_active !== false)?.id || null;
  const not = [`${form.ad} formundan geldi (${/ig/i.test(k.platform || '') ? 'Instagram' : 'Facebook'})`, k.campaign_name && 'Kampanya: ' + k.campaign_name, k.ad_name && 'Reklam: ' + k.ad_name, ...c.cevaplar.map(([s, v]) => `${s}: ${v}`)].filter(Boolean).join('\n');
  const r = await cagir('POST', '/leads', { first_name: c.adi || 'Adsız', last_name: c.soyadi || '', email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.eposta || '') ? c.eposta : '', city: c.sehir || '', gsm: t.gsm, country_code: t.kod, contact_id: null, project_id: form.proje, sales_assigned_user_id: sorumlu, campaign_id: null, lead_source_id: kaynak, referred_by_contact_id: null, birth_year: null, has_investment_experience: null }, u);
  let id = r.data?.id, eski = false;
  if ((r.code || 200) >= 300 || !id) {
    const l = D.bir('SELECT id FROM leads WHERE gsm IN (?,?) ORDER BY created_at DESC LIMIT 1', t.tam, '+' + t.tam); if (!l) { if (r.code >= 500) throw new Hata(502, 'Müşteri kaydedilemedi.'); return yaz('sorun', null, 'Kaydedilemedi: ' + (r.data?.error?.message || r.code)); } id = l.id; eski = true;
  } else if (sorumlu) formKoy({ ...form, sira: ((form.sira || 0) + 1) % 1e6 });
  yaz(eski ? 'kayitli' : 'yeni', id, ''); // önce işlendi yazılır: not eklenemezse aynı kişi yeniden açılmaz
  if (eski) { const l = D.al('leads', id), kim = l && D.al('users', l.sales_assigned_user_id || l.current_assignee_user_id || '-'); if (kim && kim.is_active !== false) D.koy('notifications', { id: D.uuid(), created_at: D.iso(), user_id: kim.id, kind: 'AUTOMATION', title: 'Müşteriniz yeniden başvurdu', body: `${ad || 'Müşteri'}, ${form.ad} formunu doldurdu.`, link_path: '/leads/' + id, is_read: false }); } // mevcut müşteri kendi danışmanında kalır
  await cagir('POST', `/leads/${id}/notes`, { body: (eski ? 'Yeniden form doldurdu. ' : '') + not, note_type: 'manual', visibility: 'shared' }, u).catch(e => console.warn('Facebook notu yazılamadı:', e.message));
}

// ---------- okuma ----------
async function formOku(form) {
  let token = sayfaAnahtar.get(form.sayfa); if (!token) { await sayfalar(); token = sayfaAnahtar.get(form.sayfa); } if (!token) throw new Hata(422, `“${form.sayfaAd}” sayfası bu anahtarla görünmüyor.`);
  const yeni = []; let after = '';
  // En yeni kişi başta gelir; bağlama anından eskiye ya da bilinenlerle dolu bir sayfaya varınca durulur
  for (let i = 0; i < 40; i++) {
    const j = await fb(`/${form.id}/leads`, { fields: 'id,created_time,field_data,ad_name,campaign_name,platform', limit: 50, ...(after ? { after } : {}) }, token), l = j.data || [], tazeler = l.filter(k => new Date(k.created_time).getTime() >= form.bas), n = tazeler.filter(k => !D.bir('SELECT 1 FROM fb_kisi WHERE id=?', String(k.id)));
    yeni.push(...n); after = j.paging?.next ? j.paging.cursors?.after : ''; if (!after || tazeler.length < l.length || !n.length) break;
  }
  for (const k of yeni.reverse()) { const f = formlar().find(x => x.id === form.id); if (!f?.acik) return; await musteriAc(f, k); }
}
let calisiyor = null;
const oku = () => calisiyor ||= (async () => {
  const l = formlar().filter(f => f.acik); if (!l.length || !anahtar()) return; let hata = '';
  for (const f of l) try { await formOku(f); if (f.hata) formKoy({ ...formlar().find(x => x.id === f.id), hata: '' }); } catch (e) { hata = e instanceof Hata ? e.message : 'Beklenmeyen bir sorun oldu.'; if (!(e instanceof Hata)) console.warn('Facebook formu:', e); if (e.kod === 422) sayfaAnahtar.clear(); const x = formlar().find(y => y.id === f.id); if (x) formKoy({ ...x, hata }); }
  son = { an: Date.now(), hata };
})().finally(() => { calisiyor = null; });
setInterval(() => oku().catch(e => console.warn('Facebook:', e.message)), ARA).unref();

const yanit = () => ({ bagli: !!anahtar(), son, formlar: formlar().map(({ sira, ...f }) => ({ ...f, yeni: D.bir("SELECT COUNT(*) n FROM fb_kisi WHERE form=? AND durum='yeni'", f.id).n, kayitli: D.bir("SELECT COUNT(*) n FROM fb_kisi WHERE form=? AND durum='kayitli'", f.id).n })),
  kisiler: D.hepsi('SELECT id, form, durum, ad, lead_id, mesaj, geldi FROM fb_kisi ORDER BY geldi DESC LIMIT 100'), sorun: D.bir("SELECT COUNT(*) n FROM fb_kisi WHERE durum='sorun'").n });
module.exports = [
  ['GET', '/facebook', yonet(({ ok }) => ok(yanit()))],
  ['POST', '/facebook/anahtar', yonet(async ({ b, ok }) => {
    const k = String(b.anahtar || '').trim(); if (!/^[\w|.-]{30,1000}$/.test(k)) throw new Hata(422, 'Bu bir Facebook erişim anahtarına benzemiyor. Anahtar genellikle “EAA” ile başlar.');
    const l = await sayfalar(k); if (!l.length) { sayfaAnahtar.clear(); throw new Hata(422, 'Anahtar çalışıyor ama hiçbir Facebook sayfası görmüyor. Anahtarı verirken sayfayı da seçin.'); }
    try { await fb(`/${l[0].id}/leadgen_forms`, { fields: 'id', limit: 1 }, sayfaAnahtar.get(String(l[0].id))); } catch (e) { sayfaAnahtar.clear(); throw e; }
    const g = DOSYA + '.yeni'; fs.writeFileSync(g, JSON.stringify({ anahtar: k }), { mode: 0o600 }); fs.renameSync(g, DOSYA); son = { an: 0, hata: '' }; return ok(yanit());
  })],
  ['DELETE', '/facebook/anahtar', yonet(({ ok }) => { fs.rmSync(DOSYA, { force: true }); sayfaAnahtar.clear(); return ok(yanit()); })],
  // Facebook'taki bütün formlar
  ['GET', '/facebook/formlar', yonet(async ({ ok }) => {
    if (!anahtar()) throw new Hata(422, 'Önce Facebook’u bağlayın.'); const o = [];
    for (const s of await sayfalar()) o.push({ id: String(s.id), ad: s.name, formlar: (await hepsi(`/${s.id}/leadgen_forms`, { fields: 'id,name,status,leads_count', limit: 100 }, sayfaAnahtar.get(String(s.id)))).map(f => ({ id: String(f.id), ad: f.name, durum: f.status, sayi: f.leads_count ?? null })) }); return ok({ sayfalar: o });
  })],
  ['PUT', '/facebook/form/:id', yonet(async ({ p, b, ok }) => {
    const e = formlar().find(f => f.id === p.id), acik = b.acik === true; if (!/^\d{3,30}$/.test(p.id)) throw new Hata(422, 'Form bulunamadı.'); if (acik && !D.al('projects', b.proje)) throw new Hata(422, 'Bu formdan gelenlerin projesini seçin.');
    const gun = [0, 7, 30].includes(Number(b.geri)) ? Number(b.geri) : 0;
    formKoy({ sira: 0, ...e, id: p.id, ad: metin(b.ad, 200) || e?.ad || 'Form', sayfa: metin(b.sayfa, 40) || e?.sayfa, sayfaAd: metin(b.sayfaAd, 200) || e?.sayfaAd || '', proje: b.proje || null, kisiler: (Array.isArray(b.kisiler) ? b.kisiler : []).map(String).filter(i => D.al('users', i)), bas: e?.acik && acik ? e.bas : Date.now() - gun * 86400e3, acik, hata: '' });
    if (acik) { if (calisiyor) await calisiyor.catch(() => {}); await oku(); } return ok(yanit());
  })],
  ['POST', '/facebook/oku', yonet(async ({ ok }) => { await oku(); return ok(yanit()); })],
  ['POST', '/facebook/kisi/:id/dene', yonet(async ({ p, ok }) => { const k = D.bir("SELECT * FROM fb_kisi WHERE id=? AND durum='sorun'", p.id), f = k && formlar().find(x => x.id === k.form); if (!f) throw new Hata(404, 'Kayıt bulunamadı.'); await musteriAc(f, JSON.parse(k.veri)); return ok(yanit()); })],
];
module.exports._test = { oku, telCoz, coz };
