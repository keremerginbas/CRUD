// Fiyat belirleme raporu: pazar ilanlarından hesaplanan aralığın o anki hali saklanır ve müşteriye
// giriş gerektirmeyen, yazdırılabilir bir sayfa olarak verilir (/r/<token>).
// Girişsiz sayfada YALNIZCA şunlar görünür: rapora yazılanlar (başlık, isteğe bağlı müşteri adı, not, istenen fiyat),
// hesap sonucu, benzer ilanların başlık/m²/fiyat bilgisi, danışmanın adı, unvanı ve şirket hattı (numbers tablosu).
// Danışmanın cep numarası, satıcı bilgisi ve ilanların başka sitelerdeki bağlantıları sayfaya ve sakladığımız kopyaya girmez.
import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { scrub } from './market.js';
import { proxyAware } from './shares.js';
import { OFFICE_NAME, esc, money, notFoundPage, page, prettyPhone, safeHref, sendPage } from './public-html.js';

const TOKEN_RE = /^[A-Za-z0-9_-]{22,64}$/;
const MAX_COMPS = 15;
const MIN_SAMPLE = 5;
const TITLE_MAX = 120;
const CLIENT_MAX = 80;
const NOTE_MAX = 1000;
const MAX_PRICE = 1e12;
const ACTIVE_LIMIT = 200;           // bir kişinin aynı anda açık rapor sayısı
const LIST_LIMIT = 200;
const RATE_WINDOW_MS = 60e3;
const RATE_MAX = 90;
const VIEW_DEDUPE_MS = 30 * 60e3;
const MAX_KEYS = 50000;             // bellekte tutulan adres sayısının üst sınırı (istek sınırı ve tekrar sayımı)
const CREATE_WINDOW_MS = 10 * 60e3; // bir kişi bu sürede en çok CREATE_MAX rapor oluşturabilir
const CREATE_MAX = 30;
// Sayfayı insan yerine açan programlar (bağlantı önizlemesi, arama motoru, komut satırı): görüntüleme sayılmaz
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|slack|discord|skype|curl|wget|python|okhttp|httpclient|headless|lighthouse|monitor|scan/i;
const DEAL_LABELS = { satilik: 'Satılık', kiralik: 'Kiralık' };
const CATEGORY_LABELS = { konut: 'Konut', ticari: 'Ticari', arazi: 'Arazi', diger: 'Diğer' };
const DISCLAIMER = 'Bu rapor bilgilendirme amaçlıdır; resmi (SPK lisanslı) bir değerleme raporu değildir.';

const newToken = () => randomBytes(18).toString('base64url'); // 144 bit
const num = (n) => Number(n).toLocaleString('tr-TR');
const perM2 = (n) => `${num(n)} ₺/m²`;
// Görünmez denetim karakterlerini atar, baş/son boşluğu kırpar (satır sonu yalnızca istenirse kalır)
const cleanText = (v, { multiline = false } = {}) => String(v)
  // eslint-disable-next-line no-control-regex
  .replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, ' ').trim();

// Sınır anahtarı: IPv4'te adresin kendisi, IPv6'da ilk 64 bit (bir aboneye /64 verilir; yoksa her istekte
// yeni bir adres kullanan istemci sınıra hiç takılmaz)
export function ipBucket(ip) {
  const a = String(ip ?? '');
  if (isIP(a) !== 6) return a;
  if (a.includes('.')) return a; // sonu IPv4 yazılmış özel biçimler olduğu gibi kalır
  const [head, tail] = a.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = tail === undefined ? left : [...left, ...new Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${full.slice(0, 4).map((h) => h.replace(/^0+(?=.)/, '').toLowerCase()).join(':')}::/64`;
}

// Basit, bellekte tutulan istek sınırı. keyOf(req) anahtarı verir. Anahtar sayısı MAX_KEYS'i aşarsa yeni gelenler
// tek bir ortak sayaca düşer: bellek büyümez, sınır da delinmez.
export function rateLimiter(max, windowMs, keyOf, onLimit, maxKeys = MAX_KEYS) {
  const hits = new Map();
  const sweep = (now) => { for (const [k, v] of hits) if (v.reset <= now) hits.delete(k); };
  setInterval(() => sweep(Date.now()), windowMs).unref();
  let lastFullSweep = 0;
  const limiter = (req, res, next) => {
    const now = Date.now();
    let key = keyOf(req);
    if (!hits.has(key) && hits.size >= maxKeys) {
      if (now - lastFullSweep > 1000) { sweep(now); lastFullSweep = now; }
      if (hits.size >= maxKeys) key = '*';
    }
    let h = hits.get(key);
    if (!h || h.reset <= now) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
    if (++h.n <= max) return next();
    res.set('retry-after', String(Math.ceil((h.reset - now) / 1000)));
    return onLimit(req, res);
  };
  limiter.size = () => hits.size;
  return limiter;
}
const tooManyPage = (req, res) => sendPage(res, page({
  title: 'Biraz bekleyin',
  body: '<div class="card"><h1>Çok sık denediniz</h1><p class="muted">Lütfen bir dakika sonra sayfayı yeniden açın.</p></div>',
}), 429);

// m² fiyatlarının dağılımı: eşit genişlikte birkaç dilim (sayfadaki çubuklar bundan çizilir)
function histogram(values) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const n = min === max ? 1 : Math.min(8, Math.max(4, Math.ceil(Math.sqrt(values.length))));
  const bins = new Array(n).fill(0);
  for (const v of values) bins[Math.min(n - 1, Math.floor(((v - min) / (max - min || 1)) * n))] += 1;
  return { min, max, bins };
}

const REPORT_CSS = `
.kicker{text-transform:uppercase;letter-spacing:.08em;font-size:12px;font-weight:700;color:#4063ef;margin-bottom:4px}
.warn{background:#fff8e6;border:2px solid #e0a100;border-radius:16px;padding:14px 18px;margin:14px 0;font-weight:700;color:#5c4300}
.alert{background:#fdecec;border:2px solid #d64545;border-radius:16px;padding:16px 18px;margin:14px 0;color:#6b1414}
.alert b{display:block;font-size:18px;margin-bottom:4px}
.hint{color:#667085;font-size:13px;margin:10px 2px}
.range{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.box{border:1px solid #e3e7f0;border-radius:14px;padding:12px}.box.mid{border:2px solid #4063ef;background:#f5f7ff}
.box .lbl{font-size:12px;color:#667085;font-weight:600}.box .big{font-size:20px;font-weight:800;color:#24315d;line-height:1.3}
.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px 16px;margin:0}
.facts dt{font-size:12px;color:#667085}.facts dd{margin:0;font-weight:600}
.note{white-space:pre-wrap;margin:0}.num{text-align:right;white-space:nowrap}th.num{text-align:right}
.chart{width:100%;height:auto;display:block}
@media (max-width:560px){.range{grid-template-columns:1fr}}
@media print{.wrap{max-width:none;padding:0 8px}.card{margin:10px 0;padding:14px}.warn,.alert,.box.mid{-webkit-print-color-adjust:exact;print-color-adjust:exact}
table{font-size:12px}tr{break-inside:avoid}h1{font-size:20px}@page{margin:14mm}}
`;

// Dağılım görseli (yalnızca SVG; betik yok). Gölgeli alan önerilen aralık, koyu çizgi orta değer.
function chartSvg(r, askM2) {
  const { hist, per_m2: per } = r;
  if (!hist || !Array.isArray(hist.bins) || !hist.bins.length) return '';
  let lo = Math.min(hist.min, per.low);
  let hi = Math.max(hist.max, per.high);
  // İstenen fiyat çok uçta değilse eksene sığdırılır
  const showAsk = askM2 && askM2 >= lo * 0.5 && askM2 <= hi * 1.5;
  if (showAsk) { lo = Math.min(lo, askM2); hi = Math.max(hi, askM2); }
  if (hi - lo < 1) { lo -= 1; hi += 1; }
  const [W, L, R, top, bottom] = [640, 24, 616, 34, 130];
  const x = (v) => Math.round((L + ((v - lo) / (hi - lo)) * (R - L)) * 10) / 10;
  const peak = Math.max(...hist.bins, 1);
  const step = (hist.max - hist.min) / hist.bins.length;
  const bars = hist.bins.map((n, i) => {
    if (!n) return '';
    const [x1, x2] = step > 0 ? [x(hist.min + i * step), x(hist.min + (i + 1) * step)] : [x(hist.min) - 14, x(hist.min) + 14];
    const h = Math.max(4, Math.round((n / peak) * (bottom - top - 8)));
    const mid = (x1 + x2) / 2;
    return `<rect x="${x1 + 1.5}" y="${bottom - h}" width="${Math.max(2, x2 - x1 - 3)}" height="${h}" rx="3" fill="#7d93ea"/>`
      + `<text x="${mid}" y="${bottom - h - 4}" text-anchor="middle" font-size="11" fill="#475069">${esc(n)}</text>`;
  }).join('');
  const clampX = (v, pad) => Math.min(W - pad, Math.max(pad, v));
  const ask = showAsk ? `<line x1="${x(askM2)}" y1="${top - 4}" x2="${x(askM2)}" y2="${bottom + 20}" stroke="#c2410c" stroke-width="2" stroke-dasharray="5 4"/>`
    + `<text x="${clampX(x(askM2), 70)}" y="${bottom + 34}" text-anchor="middle" font-size="12" font-weight="700" fill="#c2410c">İstenen: ${esc(perM2(askM2))}</text>` : '';
  const label = `m² fiyatlarının dağılımı: en düşük ${perM2(Math.round(hist.min))}, orta değer ${perM2(per.mid)}, en yüksek ${perM2(Math.round(hist.max))}`;
  return `<svg class="chart" viewBox="0 0 ${W} ${showAsk ? 172 : 156}" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg" font-family="Inter,-apple-system,'Segoe UI',Roboto,sans-serif">
<title>${esc(label)}</title>
<rect x="${x(per.low)}" y="${top - 4}" width="${Math.max(2, x(per.high) - x(per.low))}" height="${bottom - top + 4}" fill="#e3e9fd"/>
${bars}
<line x1="${L}" y1="${bottom}" x2="${R}" y2="${bottom}" stroke="#aab2c5" stroke-width="1"/>
<line x1="${x(per.mid)}" y1="${top - 8}" x2="${x(per.mid)}" y2="${bottom}" stroke="#24315d" stroke-width="2"/>
<text x="${clampX(x(per.mid), 80)}" y="${top - 14}" text-anchor="middle" font-size="12" font-weight="700" fill="#24315d">Orta: ${esc(perM2(per.mid))}</text>
${showAsk && askM2 === lo ? '' : `<text x="${L}" y="${bottom + 16}" font-size="11" fill="#667085">${esc(perM2(Math.round(lo)))}</text>`}
${showAsk && askM2 === hi ? '' : `<text x="${R}" y="${bottom + 16}" text-anchor="end" font-size="11" fill="#667085">${esc(perM2(Math.round(hi)))}</text>`}
${ask}</svg>`;
}

export function register(app, ctx) {
  const { db, q, config, auth, MANAGER_ROLES, valuate } = ctx;
  if (typeof valuate !== 'function') throw new Error('reports modülü ctx.valuate ister (market önce kaydedilmeli)');

  const insert = db.prepare('INSERT INTO valuation_reports (token, user_id, title, client_name, params, result, note) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const byId = db.prepare('SELECT * FROM valuation_reports WHERE id = ? AND revoked_at IS NULL');
  const byToken = db.prepare('SELECT * FROM valuation_reports WHERE token = ? AND revoked_at IS NULL');
  const LIST = `SELECT r.*, u.name AS user_name FROM valuation_reports r LEFT JOIN users u ON u.id = r.user_id WHERE r.revoked_at IS NULL`;
  const listAll = db.prepare(`${LIST} ORDER BY r.id DESC LIMIT ${LIST_LIMIT}`);
  const listMine = db.prepare(`${LIST} AND r.user_id = ? ORDER BY r.id DESC LIMIT ${LIST_LIMIT}`);
  const activeCount = db.prepare('SELECT COUNT(*) AS n FROM valuation_reports WHERE user_id = ? AND revoked_at IS NULL');
  const remove = db.prepare('DELETE FROM valuation_reports WHERE id = ?');
  // Silinen rapor veritabanından da kalkar. Eski sürümde yalnızca "kaldırıldı" diye işaretlenmiş kayıtlar da temizlenir
  // (bu kayıtlar zaten hiçbir yerde görünmüyordu).
  db.prepare('DELETE FROM valuation_reports WHERE revoked_at IS NOT NULL').run();
  const countView = db.prepare("UPDATE valuation_reports SET views = views + 1, last_view_at = datetime('now') WHERE id = ?");
  const huntLine = db.prepare("SELECT did FROM numbers WHERE type = 'hunt' ORDER BY did LIMIT 1");

  const isManager = (req) => MANAGER_ROLES.has(req.user.role);
  // Ziyaretçi adresi ve genel adres: sunucunun önündeki vekil (Caddy/nginx; başka kapsayıcıda ya da yerel ağda olabilir)
  // paylaşım sayfalarıyla aynı kurala göre tanınır (config.trustedProxies / TRUSTED_PROXIES).
  const { clientIp, baseUrl } = proxyAware(config);
  const visitorKey = (req) => ipBucket(clientIp(req));
  const limit = rateLimiter(config.publicRateMax ?? RATE_MAX, RATE_WINDOW_MS, visitorKey, tooManyPage, config.publicRateKeys ?? MAX_KEYS);
  // Rapor oluşturma: kişi başına sınır (her rapor pazar ilanlarının tamamını tarayan bir hesap çalıştırır)
  const createLimit = rateLimiter(config.reportCreateMax ?? CREATE_MAX, CREATE_WINDOW_MS, (req) => `u${req.user.sub}`,
    (req, res) => res.status(429).json({ error: 'Kısa sürede çok fazla rapor oluşturdunuz. Lütfen birkaç dakika sonra yeniden deneyin.' }));
  const parse = (s) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : null; } catch { return null; } };

  // Panele dönen rapor özeti (saklanan kopyanın tamamı değil)
  function view(req, r) {
    const p = parse(r.params) ?? {};
    const res = parse(r.result) ?? {};
    const path = `/r/${r.token}`;
    return {
      id: r.id, token: r.token, path, url: baseUrl(req) + path, title: r.title, client_name: r.client_name, note: r.note,
      asking_price: p.asking_price ?? null, deal: p.deal ?? 'satilik', enough: !!res.enough, count: res.count ?? 0,
      per_m2: res.enough ? res.per_m2 : null, price: res.enough ? res.price ?? null : null,
      views: r.views, last_view_at: r.last_view_at, created_at: r.created_at, user_id: r.user_id, user_name: r.user_name ?? null,
    };
  }

  // ---- Panel uçları ----
  app.post('/api/reports/valuation', auth, createLimit, (req, res) => {
    const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const bad = (error) => res.status(400).json({ error });
    // Metin alanı: boşsa null, metin değilse ya da çok uzunsa false
    const text = (v, max, opts) => {
      if (v == null) return null;
      if (typeof v !== 'string') return false;
      const s = cleanText(v, opts);
      return s.length > max ? false : s || null;
    };
    const client = text(b.client_name, CLIENT_MAX);
    if (client === false) return bad(`Müşteri adı en çok ${CLIENT_MAX} karakter olabilir`);
    const givenTitle = text(b.subject_title, TITLE_MAX);
    if (givenTitle === false) return bad(`Başlık en çok ${TITLE_MAX} karakter olabilir`);
    const note = text(b.note, NOTE_MAX, { multiline: true });
    if (note === false) return bad(`Not en çok ${NOTE_MAX} karakter olabilir`);
    let asking = null;
    if (b.asking_price != null && b.asking_price !== '') {
      const n = typeof b.asking_price === 'string' && b.asking_price.trim() ? Number(b.asking_price) : b.asking_price;
      if (typeof n !== 'number' || !Number.isFinite(n) || Math.round(n) <= 0 || n > MAX_PRICE) return bad('Geçersiz istenen fiyat');
      asking = Math.round(n);
    }
    // Hesap girdileri: panel ucuyla aynı denetimden geçer (boş bırakılanlar hiç gönderilmemiş sayılır)
    const params = {};
    for (const k of ['category', 'deal', 'district', 'neighborhood', 'rooms', 'area']) {
      if (b[k] == null || b[k] === '') continue;
      params[k] = k === 'area' && typeof b[k] === 'number' ? String(b[k]) : b[k];
    }
    const v = valuate(params);
    if (v.error) return bad(v.error);
    if (!v.rows.length) return res.status(422).json({ error: 'Bu ölçülere uyan ilan bulunamadı; rapor oluşturulamaz' });
    if (activeCount.get(req.user.sub).n >= ACTIVE_LIMIT) {
      return res.status(409).json({ error: `En çok ${ACTIVE_LIMIT} raporunuz olabilir. Yeni rapor için eskilerden birkaçını silin.` });
    }

    const { input, result } = v;
    // Saklanan kopya: yalnızca sayfada gösterilecek alanlar. İlan bağlantısı, görsel adresi ve kaynak bilgisi alınmaz.
    const comps = v.rows.slice(0, MAX_COMPS).map((c) => ({
      title: scrub(String(c.title ?? '')).slice(0, 300), neighborhood: c.neighborhood ?? null, rooms: c.rooms ?? null,
      area: c.area, price: c.price, per_m2: c.per_m2, status: c.status === 'pasif' ? 'pasif' : 'aktif', age_days: c.age_days,
    }));
    const snapshot = result.enough
      ? { enough: true, count: result.count, outliers: result.outliers, level: result.level, per_m2: result.per_m2, price: result.price,
        hist: histogram(v.rows.map((c) => c.price / c.area)), comps }
      : { enough: false, count: result.count, level: result.level, comps };
    const title = givenTitle ?? [input.neighborhood || input.district, input.rooms, input.area ? `${num(input.area)} m²` : '',
      `${DEAL_LABELS[input.deal].toLocaleLowerCase('tr-TR')} ${CATEGORY_LABELS[input.category].toLocaleLowerCase('tr-TR')}`].filter(Boolean).join(' ').slice(0, TITLE_MAX);
    const token = newToken();
    const { lastInsertRowid } = insert.run(token, req.user.sub, title, client, JSON.stringify({ ...input, asking_price: asking }), JSON.stringify(snapshot), note);
    res.status(201).json(view(req, { ...byId.get(Number(lastInsertRowid)), user_name: q.userById.get(req.user.sub)?.name ?? null }));
  });

  app.get('/api/reports/valuation', auth, (req, res) => {
    const rows = isManager(req) ? listAll.all() : listMine.all(req.user.sub);
    res.json(rows.map((r) => view(req, r)));
  });

  // Silinen raporun bağlantısı artık açılmaz; kayıt veritabanından da kalkar
  app.delete('/api/reports/valuation/:id', auth, (req, res) => {
    const r = /^\d{1,15}$/.test(req.params.id) ? byId.get(Number(req.params.id)) : null;
    if (!r) return res.status(404).json({ error: 'Rapor bulunamadı' });
    if (r.user_id !== req.user.sub && !isManager(req)) return res.status(403).json({ error: 'Bu raporu silme yetkiniz yok' });
    remove.run(r.id);
    res.status(204).end();
  });

  // ---- Girişsiz rapor sayfası ----
  // Aynı ziyaretçinin kısa sürede yeniden açması bir kez sayılır. Adres saklanmaz: yalnızca bellekte,
  // her açılışta değişen bir tuzla özetlenmiş anahtar tutulur.
  const salt = randomBytes(16);
  const seen = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, t] of seen) if (now - t > VIEW_DEDUPE_MS) seen.delete(k);
  }, VIEW_DEDUPE_MS).unref();
  // Anahtar rapor numarası değil bağlantıdır: silinen raporun numarası yeni rapora verilebilir.
  function recordView(req, report) {
    const ua = String(req.headers['user-agent'] ?? '');
    if (!ua || BOT_RE.test(ua)) return;
    const key = createHash('sha256').update(salt).update(`${report.token}|${visitorKey(req)}`).digest('base64');
    const now = Date.now();
    if (now - (seen.get(key) ?? 0) < VIEW_DEDUPE_MS) return;
    // Bellek sınırı: dolduysa en eski kayıtlar atılır (o ziyaretçi yeniden açarsa bir kez daha sayılır)
    seen.delete(key);
    while (seen.size >= MAX_KEYS) seen.delete(seen.keys().next().value);
    seen.set(key, now);
    countView.run(report.id);
  }

  // Danışman bilgisi: ad, unvan ve YALNIZCA şirket hattı (kişisel cep numarası hiçbir zaman)
  function consultant(userId) {
    const u = userId ? q.userById.get(userId) : null;
    if (!u || u.status === 'pending') return null;
    const did = q.personalNumber.get(u.id)?.did ?? huntLine.get()?.did ?? '';
    return { name: u.name, title: u.card_title || u.title || 'Gayrimenkul Danışmanı', line: /^\+?\d{7,15}$/.test(did) ? did : '' };
  }
  const longDate = (sqlUtc) => {
    const d = new Date(`${String(sqlUtc).replace(' ', 'T')}Z`);
    if (Number.isNaN(d.getTime())) return '';
    try { return d.toLocaleDateString('tr-TR', { timeZone: config.timezone || 'Europe/Istanbul', day: 'numeric', month: 'long', year: 'numeric' }); }
    catch { return d.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', year: 'numeric' }); }
  };
  const fact = (label, value) => (value ? `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>` : '');

  function reportPage(report, p, r) {
    const deal = p.deal === 'kiralik' ? 'kiralik' : 'satilik';
    const date = longDate(report.created_at);
    const comps = Array.isArray(r.comps) ? r.comps.slice(0, MAX_COMPS) : [];
    const enough = r.enough === true && r.per_m2 && r.count >= MIN_SAMPLE;
    const asking = Number.isFinite(p.asking_price) && p.asking_price > 0 ? p.asking_price : null;
    const askM2 = asking && p.area ? Math.round(asking / p.area) : null;
    const levelText = r.level === 'mahalle' ? 'aynı mahalledeki' : 'aynı ilçedeki';

    const head = `<div class="card"><div class="kicker">Fiyat belirleme raporu</div><h1>${esc(report.title)}</h1>
<p class="muted">${report.client_name ? `Sayın <b>${esc(report.client_name)}</b> için hazırlanmıştır · ` : ''}Hazırlanma tarihi: ${esc(date)}</p></div>`;
    const warn = `<div class="warn">${esc(DISCLAIMER)}</div>`;
    const hint = '<p class="hint noprint">Yazdır / PDF olarak kaydet: tarayıcınızın menüsünden “Yazdır”ı seçin (bilgisayarda Ctrl+P ya da ⌘P). Hedef olarak “PDF olarak kaydet”i seçerseniz rapor dosya olarak iner.</p>';
    const subject = `<div class="card"><h2>Değerlendirilen taşınmaz</h2><dl class="facts">
${fact('İşlem', DEAL_LABELS[deal])}${fact('Tür', CATEGORY_LABELS[p.category])}${fact('İlçe', p.district)}${fact('Mahalle', p.neighborhood)}
${fact('Büyüklük', p.area ? `${num(p.area)} m²` : '')}${fact('Oda sayısı', p.rooms)}${fact(deal === 'kiralik' ? 'İstenen kira' : 'İstenen fiyat', asking ? money(asking, deal) : '')}</dl></div>`;

    let range;
    if (enough) {
      const boxes = [['Alt sınır', 'low'], ['Orta değer (öneri)', 'mid'], ['Üst sınır', 'high']].map(([label, k]) => `<div class="box${k === 'mid' ? ' mid' : ''}">
<div class="lbl">${esc(label)}</div>${r.price ? `<div class="big">${esc(money(r.price[k], deal))}</div><div class="muted">${esc(perM2(r.per_m2[k]))}</div>`
    : `<div class="big">${esc(perM2(r.per_m2[k]))}</div>`}</div>`).join('');
      let askLine = '';
      const askLabel = deal === 'kiralik' ? 'İstenen kira' : 'İstenen fiyat';
      if (asking && r.price) {
        const inside = asking >= r.price.low && asking <= r.price.high;
        const where = asking > r.price.high ? 'önerilen aralığın üstünde' : asking < r.price.low ? 'önerilen aralığın altında' : 'önerilen aralığın içinde';
        // Orta değere uzaklık: %1'den küçükse aralığın içindeyken "aynı düzeyde" denir; aralığın dışındayken
        // ("aralığın altında, orta değerle aynı" çelişkisi olmasın diye) ondalıklı yazılır, o da sıfırsa hiç yazılmaz.
        const diff = Math.abs(asking / r.price.mid - 1) * 100;
        const side = asking > r.price.mid ? 'üstünde' : 'altında';
        const tenth = Math.round(diff * 10) / 10;
        const vsMid = Math.round(diff) >= 1 ? `orta değerin %${Math.round(diff)} ${side}`
          : inside ? 'orta değerle aynı düzeyde'
            : tenth > 0 ? `orta değerin %${tenth.toLocaleString('tr-TR')} ${side}` : '';
        askLine = `<p><b>${esc(askLabel)}: ${esc(money(asking, deal))}</b> (${esc(perM2(askM2))}) — ${esc(where)}${vsMid ? `, ${esc(vsMid)}` : ''}.</p>`;
      } else if (asking) {
        // m² girilmediyse toplam tutar m² fiyatlarıyla karşılaştırılamaz: bunu açıkça söyleriz
        askLine = `<p><b>${esc(askLabel)}: ${esc(money(asking, deal))}</b> — taşınmazın m²’si girilmediği için önerilen aralıkla karşılaştırılamadı.</p>`;
      }
      range = `<div class="card"><h2>Önerilen ${deal === 'kiralik' ? 'kira' : 'fiyat'} aralığı</h2><div class="range">${boxes}</div>
<p class="muted">${esc(num(r.count))} benzer ilana göre (${esc(levelText)} ilanlar), ${esc(date)} tarihindeki verilerle hesaplandı.${
  r.outliers > 0 ? ` Fiyatı ötekilerden çok farklı ${esc(num(r.outliers))} ilan hesaba katılmadı.` : ''}${
  r.price ? '' : ' Taşınmazın m²’si girilmediği için yalnızca m² fiyatı verilmiştir.'}</p>${askLine}</div>
<div class="card"><h2>Benzer ilanların m² fiyatı dağılımı</h2>${chartSvg(r, askM2)}
<p class="muted">Çubuklar o fiyat dilimindeki ilan sayısını gösterir. Gölgeli alan önerilen aralık, koyu çizgi orta değerdir.</p></div>`;
    } else {
      range = `<div class="alert"><b>Yeterli benzer ilan yok</b>Bu ölçülere uyan yalnızca ${esc(num(r.count ?? comps.length))} ilan bulundu. Güvenilir bir aralık için en az ${MIN_SAMPLE} benzer ilan gerekir; bu yüzden bu rapor bir fiyat aralığı <u>önermiyor</u>. Aşağıdaki ilanlar yalnızca fikir vermesi içindir (${esc(date)} tarihli veriler).</div>`;
    }

    const showPlace = comps.some((c) => c.neighborhood);
    const showRooms = comps.some((c) => c.rooms);
    const rows = comps.map((c, i) => `<tr><td>${i + 1}</td><td>${esc(c.title)}</td>${showPlace ? `<td>${esc(c.neighborhood ?? '')}</td>` : ''}${showRooms ? `<td>${esc(c.rooms ?? '')}</td>` : ''}
<td class="num">${esc(num(c.area))}</td><td class="num">${esc(money(c.price, deal))}</td><td class="num">${esc(num(c.per_m2))}</td>
<td>${c.status === 'pasif' ? 'Yayından kalktı' : `Yayında · ${esc(num(c.age_days ?? 0))} gün`}</td></tr>`).join('');
    const more = enough && r.count > comps.length ? ` Hesaba giren ${esc(num(r.count))} ilandan taşınmaza en çok benzeyen ${comps.length} tanesi gösterilmiştir.` : '';
    const table = comps.length ? `<div class="card"><h2>Benzer ilanlar</h2><div class="scroll"><table><thead><tr><th>#</th><th>İlan</th>${showPlace ? '<th>Mahalle</th>' : ''}${showRooms ? '<th>Oda</th>' : ''}
<th class="num">m²</th><th class="num">Fiyat</th><th class="num">₺/m²</th><th>Durum</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="muted">Fiyatlar ilanlarda istenen fiyatlardır; gerçekleşen satış ya da kira bedeli değildir.${more}</p></div>` : '';

    const method = `<div class="card"><h2>Nasıl hesaplandı?</h2><p>Aynı bölgede, aynı türde ve benzer büyüklükteki ilanların m² fiyatları sıralandı; fiyatı ötekilerden çok farklı olanlar çıkarıldı. Kalan ilanların ortadaki yarısı “alt–üst” aralığını, tam ortadaki değer de önerilen fiyatı verir.</p></div>`;
    const noteCard = report.note ? `<div class="card"><h2>Danışmanınızın görüşü</h2><p class="note">${esc(report.note)}</p></div>` : '';
    const c = consultant(report.user_id);
    const who = c
      ? `<div class="card"><h2>Raporu hazırlayan</h2><div><b>${esc(c.name)}</b></div><div class="muted">${esc(c.title)}</div><div class="muted">${esc(OFFICE_NAME)}</div>
${c.line ? `<p>Telefon: <a href="${esc(safeHref(`tel:${c.line}`))}"><b>${esc(prettyPhone(c.line))}</b></a></p>` : ''}</div>`
      : `<div class="card"><h2>Raporu hazırlayan</h2><p class="muted">${esc(OFFICE_NAME)}</p></div>`;

    return page({
      title: `${report.title} · Fiyat belirleme raporu`,
      body: `<style>${REPORT_CSS}</style>${head}${warn}${hint}${subject}${range}${table}${method}${noteCard}${who}
<p class="hint">Hazırlanma tarihi: ${esc(date)}. ${esc(DISCLAIMER)}</p>`,
    });
  }

  app.get('/r/:token', limit, (req, res) => {
    const token = String(req.params.token ?? '');
    const report = TOKEN_RE.test(token) ? byToken.get(token) : null;
    const p = report && parse(report.params);
    const r = report && parse(report.result);
    if (!report || !p || !r) return notFoundPage(res);
    recordView(req, report);
    sendPage(res, reportPage(report, p, r));
  });
}
