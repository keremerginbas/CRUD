// Satış sözleşmesi: şablon metninden otomatik doldurulan sözleşme. Şablonlar sunucuda saklanır (proje bazlı ya da genel),
// {ALAN} yazılan yere satış bilgisi gelir. Her üretim bir sürümdür; sözleşme numarası satış başına tektir. Çıktı Word ve yazdırma (PDF) içindir.
'use strict';
const D = require('../db');
const { Hata, uc, yonetici, cagir, metin, satisBedeli } = require('./63-sozlesme').ortak;
D.db.exec(`CREATE TABLE IF NOT EXISTS sz_sablon (id TEXT PRIMARY KEY, ad TEXT NOT NULL, proje TEXT NOT NULL DEFAULT '', metin TEXT NOT NULL, kim TEXT NOT NULL DEFAULT '', guncel INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sz_belge (id TEXT PRIMARY KEY, no TEXT NOT NULL, sale_id TEXT NOT NULL, lead_id TEXT, sablon TEXT NOT NULL, sablon_ad TEXT NOT NULL, surum INTEGER NOT NULL, alanlar TEXT NOT NULL, html TEXT NOT NULL, kim TEXT NOT NULL, zaman INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS sz_belge_satis ON sz_belge (sale_id, surum);`);
const ALAN = [['SOZLESME_NO', 'Sözleşme numarası'], ['TARIH', 'Sözleşme tarihi'], ['ALICI_AD', 'Alıcının adı soyadı'], ['ALICI_TC', 'T.C. kimlik no'], ['ALICI_ADRES', 'Alıcının adresi'], ['ALICI_TELEFON', 'Alıcının telefonu'], ['ALICI_EPOSTA', 'Alıcının e-postası'],
  ['PROJE', 'Proje'], ['IL', 'İl'], ['ILCE', 'İlçe'], ['MAHALLE', 'Mahalle'], ['ADA', 'Ada'], ['PARSEL', 'Parsel'], ['BLOK', 'Blok'], ['KAT', 'Kat'], ['NO', 'Bağımsız bölüm no'], ['DAIRE_TIPI', 'Daire tipi'], ['ALAN_M2', 'Alan (m²)'],
  ['SATIS_BEDELI', 'Satış bedeli'], ['SATIS_BEDELI_YAZI', 'Satış bedeli (yazıyla)'], ['PESINAT', 'Peşinat'], ['PESINAT_YAZI', 'Peşinat (yazıyla)'], ['KALAN', 'Kalan tutar'], ['TAKSIT_SAYISI', 'Taksit sayısı'], ['DANISMAN', 'Satış danışmanı'], ['ODEME_PLANI', 'Ödeme planı tablosu (tek başına bir satıra yazın)']];
const ELLE = ['TARIH', 'ALICI_AD', 'ALICI_TC', 'ALICI_ADRES', 'ALICI_TELEFON', 'ALICI_EPOSTA', 'IL', 'ILCE', 'MAHALLE', 'ADA', 'PARSEL', 'BLOK', 'KAT', 'NO', 'DAIRE_TIPI', 'ALAN_M2', 'SATIS_BEDELI', 'PESINAT']; // üretim ekranında düzeltilebilenler
const isim = u => (u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : ''), tl = (v, c) => `${Number(v || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${!c || c === 'TRY' ? 'TL' : c}`, trh = t => { const d = new Date(new Date(t).getTime() + 3 * 3600e3).toISOString().slice(0, 10).split('-'); return `${d[2]}.${d[1]}.${d[0]}`; };
const BIR = ['', 'Bir', 'İki', 'Üç', 'Dört', 'Beş', 'Altı', 'Yedi', 'Sekiz', 'Dokuz'], ON = ['', 'On', 'Yirmi', 'Otuz', 'Kırk', 'Elli', 'Altmış', 'Yetmiş', 'Seksen', 'Doksan'], BIN = ['', 'Bin', 'Milyon', 'Milyar', 'Trilyon'];
/** 850000 → "Sekiz Yüz Elli Bin" */
function yaziyla(n) {
  n = Math.floor(Math.abs(Number(n) || 0)); if (!n) return 'Sıfır'; const p = [];
  for (let i = 0; n > 0; i++, n = Math.floor(n / 1000)) { const u = n % 1000; if (!u) continue; const y = Math.floor(u / 100), s = [y > 1 ? BIR[y] : '', y ? 'Yüz' : '', ON[Math.floor(u % 100 / 10)], BIR[u % 10]].filter(Boolean).join(' '); p.unshift(i === 1 && u === 1 ? 'Bin' : [s, BIN[i]].filter(Boolean).join(' ')); }
  return p.join(' ');
}
const paraYazi = (v, c) => { const t = Math.floor(Number(v) || 0), k = Math.round(((Number(v) || 0) - t) * 100); return `${yaziyla(t)} ${!c || c === 'TRY' ? 'Türk Lirası' : c}${k ? ' ' + yaziyla(k) + ' Kuruş' : ''}`; };
const kac = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
async function satisAl(id, u) { const r = await cagir('GET', '/sales/' + encodeURIComponent(id), {}, u); if ((r.code || 200) !== 200 || !r.data?.id) throw new Hata(r.code === 403 ? 403 : 404, 'Satış bulunamadı.'); return r.data; }
const odemeler = id => D.hepsi("SELECT veri FROM payments WHERE sale_id=? AND status NOT IN ('VOID','FAILED','REFUNDED')", String(id)).map(r => JSON.parse(r.veri)).sort((a, b) => String(a.due_at || '').localeCompare(String(b.due_at || '')));
/** Satıştan gelen hazır değerler */
function hazir(s) {
  const l = D.al('leads', s.lead_id || '-') || {}, c = l.contact || {}, d = (s.flat_id && D.al('units', s.flat_id)) || {}, od = odemeler(s.id), cur = s.sale_price_currency, pes = Number(s.deposit_amount) || 0, bedel = satisBedeli(s);
  return { TARIH: trh(Date.now()), ALICI_AD: [s.customer_first_name || c.first_name, s.customer_last_name || c.last_name].filter(Boolean).join(' '), ALICI_TC: c.national_id || '', ALICI_ADRES: c.address || '', ALICI_TELEFON: c.gsm_normalized || c.gsm || l.gsm || '', ALICI_EPOSTA: c.email || '',
    PROJE: D.al('projects', s.project_id || '-')?.name || '', IL: '', ILCE: '', MAHALLE: '', ADA: d.island || d.ada || '', PARSEL: d.parcel || d.parsel || '', BLOK: String(s.flat_block || d.block || '').replace(/\s*blok$/i, ''), KAT: d.floor ?? '', NO: s.flat_no || d.flat_no || d.identity_no || s.flat_identity_no || '', DAIRE_TIPI: d.room_type || d.flat_type || '', ALAN_M2: d.gross_area || d.area || '',
    SATIS_BEDELI: bedel ? tl(bedel, cur) : '', PESINAT: pes ? tl(pes, s.deposit_currency || cur) : '', TAKSIT_SAYISI: String(od.length), DANISMAN: isim(D.al('users', s.salesperson_user_id || '-')) };
}
const sayi = v => Number(String(v || '').replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) || 0;
function planTablo(s) {
  const od = odemeler(s.id); if (!od.length) return '<p><i>Ödeme planı girilmemiştir.</i></p>'; const top = {}; for (const o of od) top[o.currency || 'TRY'] = (top[o.currency || 'TRY'] || 0) + (Number(o.amount) || 0);
  return `<table class="plan"><thead><tr><th>Sıra</th><th>Vade</th><th>Açıklama</th><th class="r">Tutar</th></tr></thead><tbody>${od.map((o, i) => `<tr><td>${i + 1}</td><td>${o.due_at ? trh(o.due_at) : ''}</td><td>${kac(o.notes || 'Ödeme')}</td><td class="r">${tl(o.amount, o.currency)}</td></tr>`).join('')}<tr><td colspan="3"><b>Toplam</b></td><td class="r"><b>${Object.entries(top).map(([c, v]) => tl(v, c)).join(' + ')}</b></td></tr></tbody></table>`;
}
/** Şablon metni → HTML. İlk satır başlıktır; "MADDE 1 ..." ya da "1. BAŞLIK" satırları kalın; "| a | b |" satırları tablo; {ODEME_PLANI} satırı plan tablosu. Boş kalan alan noktalı çizgi olur. */
function doldur(sablon, d, s) {
  const koy = t => kac(t).replace(/\{([A-Z0-9_ÇĞİÖŞÜ]+)\}/g, (x, k) => (k in d ? (String(d[k]).trim() ? `<b>${kac(d[k])}</b>` : '……………………') : x)); let o = '', tablo = [], ilk = true;
  const tabloBit = () => { if (tablo.length) o += `<table class="bilgi">${tablo.map(r => `<tr>${r.map(h => `<td>${koy(h)}</td>`).join('')}</tr>`).join('')}</table>`; tablo = []; };
  for (const ham of String(sablon).replace(/\r/g, '').split('\n')) {
    const t = ham.trim(); if (/^\|.*\|$/.test(t)) { tablo.push(t.slice(1, -1).split('|').map(x => x.trim())); continue; } tabloBit();
    if (!t) { o += '<p class="bos">&nbsp;</p>'; continue; } if (t === '{ODEME_PLANI}') { o += planTablo(s); continue; } if (t === '---') { o += '<div class="sayfa"></div>'; continue; }
    if (ilk) { o += `<h1>${koy(t)}</h1>`; ilk = false; continue; }
    o += /^(MADDE\s+\d+|EK\s*[-–]?\s*\d+|\d+(\.\d+)*[.)]?\s+[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ0-9 ,/’'()\-–]{3,}$)/.test(t) && t.length < 140 ? `<h2>${koy(t)}</h2>` : `<p>${koy(t)}</p>`;
  }
  tabloBit(); return o;
}
const sayfa = (b, govde) => `<!doctype html><html lang="tr" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${kac(b.no)} sözleşme</title><style>@page{size:A4;margin:22mm 20mm}body{font:11pt/1.5 "Times New Roman",Times,serif;color:#000}h1{font-size:13pt;text-align:center;margin:0 0 14pt}h2{font-size:11pt;margin:12pt 0 4pt}p{margin:0 0 6pt;text-align:justify}p.bos{margin:0;line-height:.8}table{border-collapse:collapse;width:100%;margin:6pt 0 10pt}td,th{border:1px solid #000;padding:3pt 6pt;font-size:10.5pt;text-align:left;vertical-align:top}.r{text-align:right}.no{text-align:right;font-size:9.5pt;margin-bottom:10pt}.sayfa{page-break-after:always}</style></head><body><p class="no">Sözleşme no: ${kac(b.no)} · Sürüm ${b.surum}</p>${govde}</body></html>`;
const sablonAl = id => D.bir('SELECT * FROM sz_sablon WHERE id=?', String(id)), sablonlar = proje => D.hepsi("SELECT id, ad, proje, kim, guncel, LENGTH(metin) boyut FROM sz_sablon" + (proje === undefined ? '' : " WHERE proje IN ('', ?)") + ' ORDER BY proje DESC, ad', ...(proje === undefined ? [] : [String(proje || '')])).map(x => ({ ...x, projeAd: x.proje ? D.al('projects', x.proje)?.name || '' : '' }));
const belgeler = sale => D.hepsi('SELECT id, no, sablon_ad, surum, kim, zaman FROM sz_belge WHERE sale_id=? ORDER BY surum DESC', String(sale));
const sahip = fn => uc(c => { if (c.u.role !== 'OWNER' && !yonetici(c.u)) throw new Hata(403, 'Sözleşme şablonlarını yalnız yönetici düzenleyebilir.'); return fn(c); });
module.exports = [
  ['GET', '/sozlesme-sablon', sahip(({ ok }) => ok({ items: sablonlar(), alanlar: ALAN.map(([k, ad]) => ({ k, ad })), projeler: D.hepsi('SELECT id, name FROM projects WHERE COALESCE(is_active,1)<>0 ORDER BY name') }))],
  ['GET', '/sozlesme-sablon/:id', sahip(({ p, ok }) => { const s = sablonAl(p.id); if (!s) throw new Hata(404, 'Şablon bulunamadı.'); return ok(s); })],
  ['PUT', '/sozlesme-sablon/:id', sahip(({ p, b, u, ok }) => {
    const ad = metin(b.ad, 80), m = String(b.metin || '').replace(/\r/g, '').slice(0, 400000), proje = String(b.proje || ''); if (!ad) throw new Hata(422, 'Şablona bir ad verin.'); if (m.trim().length < 50) throw new Hata(422, 'Sözleşme metnini yapıştırın.'); if (proje && !D.al('projects', proje)) throw new Hata(422, 'Proje bulunamadı.');
    const id = p.id === 'yeni' ? D.uuid() : p.id; if (p.id !== 'yeni' && !sablonAl(id)) throw new Hata(404, 'Şablon bulunamadı.');
    D.calistir('INSERT INTO sz_sablon (id, ad, proje, metin, kim, guncel) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ad=excluded.ad, proje=excluded.proje, metin=excluded.metin, kim=excluded.kim, guncel=excluded.guncel', id, ad, proje, m, isim(u), Date.now());
    const bilinmeyen = [...new Set((m.match(/\{([A-Z0-9_ÇĞİÖŞÜ]+)\}/g) || []).map(x => x.slice(1, -1)).filter(k => !ALAN.some(a => a[0] === k)))]; return ok({ id, items: sablonlar(), bilinmeyen });
  })],
  ['DELETE', '/sozlesme-sablon/:id', sahip(({ p, ok }) => { D.calistir('DELETE FROM sz_sablon WHERE id=?', p.id); return ok({ items: sablonlar() }); })], // üretilmiş sözleşmeler kendi metnini sakladığı için etkilenmez
  ['GET', '/sozlesme-uret/:sale', uc(async ({ p, u, ok }) => { const s = await satisAl(p.sale, u), son = D.bir('SELECT alanlar FROM sz_belge WHERE sale_id=? ORDER BY surum DESC LIMIT 1', s.id); return ok({ onayli: !s.approval_status || s.approval_status === 'APPROVED', sablonlar: sablonlar(s.project_id), alanlar: { ...hazir(s), ...(son ? JSON.parse(son.alanlar) : {}) }, elle: ALAN.filter(a => ELLE.includes(a[0])).map(([k, ad]) => ({ k, ad })), belgeler: belgeler(s.id) }); })],
  ['POST', '/sozlesme-uret/:sale', uc(async ({ p, b, u, ok }) => {
    const s = await satisAl(p.sale, u); if (s.approval_status && s.approval_status !== 'APPROVED') throw new Hata(422, 'Satış onaylanmadan sözleşme hazırlanamaz.'); const sb = sablonAl(b.sablon || ''); if (!sb || (sb.proje && sb.proje !== String(s.project_id || ''))) throw new Hata(422, 'Sözleşme şablonunu seçin.');
    const d = hazir(s), elle = {}; for (const k of ELLE) if (b.alanlar && typeof b.alanlar[k] === 'string') { elle[k] = metin(b.alanlar[k], 300); d[k] = elle[k]; }
    if (!d.ALICI_AD) throw new Hata(422, 'Alıcının adını yazın.'); const cur = s.sale_price_currency, bedel = sayi(d.SATIS_BEDELI), pes = sayi(d.PESINAT);
    d.SATIS_BEDELI_YAZI = bedel ? paraYazi(bedel, cur) : ''; d.PESINAT_YAZI = pes ? paraYazi(pes, cur) : ''; d.KALAN = bedel ? tl(Math.max(0, bedel - pes), cur) : ''; d.ODEME_PLANI = '';
    const onceki = D.bir('SELECT no, MAX(surum) s FROM sz_belge WHERE sale_id=?', s.id), yil = new Date(Date.now() + 3 * 3600e3).getUTCFullYear();
    const no = onceki?.no || D.islem(() => { const n = (D.bir("SELECT COUNT(DISTINCT sale_id) n FROM sz_belge WHERE no LIKE ?", `SOA-${yil}-%`).n || 0) + 1; return `SOA-${yil}-${String(n).padStart(4, '0')}`; });
    d.SOZLESME_NO = no; const belge = { id: D.uuid(), no, surum: (onceki?.s || 0) + 1 }, h = sayfa(belge, doldur(sb.metin, d, s));
    D.calistir('INSERT INTO sz_belge (id, no, sale_id, lead_id, sablon, sablon_ad, surum, alanlar, html, kim, zaman) VALUES (?,?,?,?,?,?,?,?,?,?,?)', belge.id, no, s.id, s.lead_id || null, sb.id, sb.ad, belge.surum, JSON.stringify(elle), h, isim(u), Date.now());
    return ok({ id: belge.id, no, surum: belge.surum, belgeler: belgeler(s.id) });
  })],
  ['GET', '/sozlesme-belge/:id', uc(async ({ p, u, ok }) => { const b = D.bir('SELECT * FROM sz_belge WHERE id=?', p.id); if (!b) throw new Hata(404, 'Sözleşme bulunamadı.'); await satisAl(b.sale_id, u); return ok({ no: b.no, surum: b.surum, html: b.html }); })],
];
module.exports.yaziyla = yaziyla; module.exports.doldur = doldur;
