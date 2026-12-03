// Pazar: dışarıdaki ilanların piyasa bilgisi. Veri ofisin İlan5 tarayıcı eklentisinden gelir (burada site tarama kodu yoktur).
// KVKK: satıcı adı/telefonu hiçbir zaman saklanmaz; gelen kayıttaki bu alanlar yok sayılır.
import { createHash, timingSafeEqual } from 'node:crypto';
import { jpegFromBase64 } from './media.js';

const DAY = 86400e3;
const DEALS = ['satilik', 'kiralik'];
const CATEGORIES = ['konut', 'ticari', 'arazi', 'diger'];
const SELLERS = ['sahibinden', 'ofis', 'insaat', 'banka'];
const STATUSES = ['aktif', 'pasif', 'hepsi'];
const SIGNALS = ['yeni', 'dusen', 'artan', 'yeniden', 'yorgun', 'ort-alti', 'takip'];
// Eklentideki kategori adı → paneldeki kategori (araç ilanları alınmaz)
const CATEGORY_MAP = { arsa: 'arazi', arazi: 'arazi', isyeri: 'ticari', ticari: 'ticari', konut: 'konut', diger: 'diger', belirsiz: 'diger' };
const SOURCE_RE = /^[a-z0-9_-]{1,30}$/;
const MAX_RECORDS = 500;
const MAX_PRICE = 1e12;
const MAX_AREA = 1e8;
// Kapak görseli: ilan başına tek küçük kopya (yalnızca ofis içi). Eklenti küçültüp JPEG olarak gönderir
const MAX_THUMB_BYTES = 150 * 1024;
const MAX_THUMB_ITEMS = 20;
const MAX_THUMB_REFS = 500;
// Metne yazılmış telefon (cep ya da sabit; +90 / 0 önekli ya da öneksiz, 444'lü hatlar) ve e-posta adresi — KVKK gereği silinir
const PHONE_RE = /(?<!\d)(?:(?:\+?90|0)?[\s(.-]*\d{3}[\s).-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}|444[\s.-]*\d[\s.-]*\d{3})(?!\d)/g;
const EMAIL_RE = /[^\s@]+@[^\s@]+/g;
// Kişiyi tanıtabilecek ayrıntı başlıkları saklanmaz
const PRIVATE_KEY_RE = /(^|[^a-zçğıöşü])(tel|telefon\w*|gsm|cep|phone|whatsapp|e-?posta|e-?mail|isim|ad[ıi]?|soyad[ıi]?)($|[^a-zçğıöşü])|sahib|ileti[şs]im|yetkili|dan[ıi][şs]man|a[çc][ıi]klama|firma|ofis ad|ma[ğg]aza/;

const parseUtc = (s) => new Date(`${String(s).replace(' ', 'T')}Z`).getTime();
const sqlTime = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const lowerTr = (s) => String(s ?? '').trim().toLocaleLowerCase('tr-TR');
const round1 = (n) => Math.round(n * 10) / 10;
const clean = (v, max) => (typeof v === 'string' || typeof v === 'number'
  ? String(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const scrub = (s) => s.replace(EMAIL_RE, ' ').replace(PHONE_RE, ' ').replace(/\s+/g, ' ').trim();
// Yer adı: içinde telefon ya da e-posta varsa hiç saklanmaz
const placeOf = (v) => { const s = clean(v, 80); return s && scrub(s) === s ? s : null; };
const posInt = (v, max) => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && Math.round(n) > 0 && n <= max ? Math.round(n) : null;
};
// ISO tarih → ms (2000 yılı ile yarın arası değilse null)
const isoMs = (v, maxMs = Date.now() + DAY) => {
  if (typeof v !== 'string' || v.length > 40) return null;
  const ms = Date.parse(v);
  return Number.isFinite(ms) && ms >= 946684800000 && ms <= maxMs ? ms : null;
};
const httpUrl = (v) => {
  const s = clean(v, 501);
  if (!s) return null;
  if (s.length > 500 || !/^https?:\/\/[^\s]+$/i.test(s)) return false;
  try { return ['http:', 'https:'].includes(new URL(s).protocol) ? s : false; } catch { return false; }
};
const currencyOf = (v) => {
  const c = clean(v, 5).toUpperCase();
  return c === 'TL' || c === '₺' ? 'TRY' : /^[A-Z]{3}$/.test(c) ? c : 'TRY';
};
// Oda sayısı yalnızca bilinen biçimlerde saklanır: "3+1", "2.5+1", "4", "Stüdyo" (başka her şey atılır)
const roomsOf = (v) => {
  const s = lowerTr(clean(v, 30));
  const m = s.match(/(?<![\d+.,])\d{1,2}(?:[.,]5)?\+\d(?![\d+])/)?.[0];
  return m ? m.replace(',', '.') : /^st[üu]dyo/.test(s) ? 'Stüdyo' : /^\d{1,2}$/.test(s) ? s : null;
};
// Sıralı dizide yüzdelik (doğrusal ara değer)
const quantile = (sorted, p) => {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo);
};
const median = (sorted) => quantile(sorted, 0.5);

// Güvenli ayrıntılar: en çok 20 başlık, kişisel bilgi içerebilecekler atılır
function safeDetails(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (n >= 20) break;
    const key = clean(k, 40);
    const val = clean(v, 200);
    if (!key || !val || PRIVATE_KEY_RE.test(lowerTr(key)) || scrub(val) !== val) continue;
    out[key] = val;
    n += 1;
  }
  return n ? JSON.stringify(out) : null;
}

// Kaynak + ilan no: ilan aktarımıyla aynı denetim (geçersizse null)
function refOf(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const source = clean(r.source, 31).toLowerCase();
  const ref = clean(r.listingId, 81);
  return SOURCE_RE.test(source) && ref && ref.length <= 80 ? { source, ref } : null;
}

// Eklentiden gelen kaydı tablo alanlarına çevirir; alınmayacaksa null
function fromRecord(r) {
  const key = refOf(r);
  if (!key) return null;
  const { source, ref } = key;
  const title = scrub(clean(r.title, 300));
  const category = CATEGORY_MAP[clean(r.category, 20).toLowerCase() || 'belirsiz'];
  const url = httpUrl(r.url);
  if (!title || !category || url === false) return null;
  const raw = r.rawDetails && typeof r.rawDetails === 'object' ? r.rawDetails : {};
  const loc = r.location && typeof r.location === 'object' ? r.location : {};
  // Kalkmış sayılması için geçerli bir kalkış tarihi ya da "removed" durumu gerekir (boş metin, 0, false kalkış değildir)
  const removed = (typeof r.deletedAt === 'string' && r.deletedAt.length <= 40 && Number.isFinite(Date.parse(r.deletedAt))) || r.monitoring?.status === 'removed';
  return {
    source, ref, title, category, url,
    deal: DEALS.includes(r.deal) ? r.deal : /k[ıi]ral[ıi]k/.test(lowerTr(`${title} ${url ?? ''}`)) ? 'kiralik' : 'satilik',
    seller: SELLERS.includes(r.sellerType) ? r.sellerType : null,
    city: placeOf(loc.city), district: placeOf(loc.district), neighborhood: placeOf(loc.neighborhood),
    rooms: roomsOf(r.rooms) ?? title.match(/\b(\d{1,2}\+\d)\b/)?.[1] ?? roomsOf(raw['Oda Sayısı']),
    area: posInt(r.area, MAX_AREA), price: posInt(r.price, MAX_PRICE), currency: currencyOf(r.currency),
    details: safeDetails(r.rawDetails),
    seenAt: isoMs(r.capturedAt), removed, removedAt: removed ? isoMs(r.deletedAt) : null,
  };
}

export function register(app, ctx) {
  const { db, auth, manager, admin, config, media } = ctx;
  // Kapak görselinin dosya adı satır numarasından gelir; panele yalnızca süreli imzalı adres verilir
  const thumbFile = (id) => `${id}.jpg`;
  // Adresin sonuna görselin kaydedildiği an eklenir (v): görsel yenilenince ya da aynı numara başka ilana
  // geçince adres değişir, tarayıcı eski resmi önbellekten göstermez. İmza bu eki kapsamaz, geçerli kalır.
  const thumbVersion = (at) => { const t = Date.parse(`${String(at).replace(' ', 'T')}Z`); return Number.isFinite(t) ? Math.floor(t / 1000) : 0; };
  const thumbUrl = (l) => (l.thumb_at ? `${media.url('market', thumbFile(l.id))}&v=${thumbVersion(l.thumb_at)}` : null);

  // ---- A) İlan5 eklentisinden veri aktarımı (kullanıcı girişi değil, aktarım anahtarı ile) ----
  const digest = (s) => createHash('sha256').update(String(s)).digest();
  function ingestAuth(req, res, next) {
    if (!config?.ingestToken) return res.status(503).json({ error: 'Pazar verisi aktarımı kapalı (INGEST_TOKEN tanımlı değil)' });
    const given = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '')?.[1]?.trim() ?? '';
    if (!given || !timingSafeEqual(digest(given), digest(config.ingestToken))) return res.status(401).json({ error: 'Aktarım anahtarı geçersiz' });
    next();
  }

  const byRef = db.prepare('SELECT * FROM market_listings WHERE source = ? AND source_ref = ?');
  const insert = db.prepare(`INSERT INTO market_listings (source, source_ref, url, title, deal, category, seller_type, city, district, neighborhood,
      rooms, area, price, currency, first_price, status, first_seen_at, last_seen_at, removed_at, details)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const update = db.prepare(`UPDATE market_listings SET url = ?, title = ?, deal = ?, category = ?, seller_type = ?, city = ?, district = ?, neighborhood = ?,
      rooms = ?, area = ?, price = ?, currency = ?, first_price = ?, status = ?, last_seen_at = ?, removed_at = ?, relisted_count = ?, details = ?
    WHERE id = ?`);
  const addPrice = db.prepare('INSERT INTO market_prices (market_id, price, seen_at) VALUES (?, ?, ?)');

  // Kaydı ekler ya da günceller (kaynak + ilan no aynıysa aynı ilandır)
  function upsert(m, now) {
    const nowSql = sqlTime(now);
    const old = byRef.get(m.source, m.ref);
    if (!old) {
      const first = sqlTime(Math.min(m.seenAt ?? now, now));
      const removedAt = m.removed ? sqlTime(Math.min(m.removedAt ?? now, now)) : null;
      const { lastInsertRowid: id } = insert.run(m.source, m.ref, m.url, m.title, m.deal, m.category, m.seller ?? 'bilinmiyor', m.city, m.district,
        m.neighborhood, m.rooms, m.area, m.price, m.currency, m.price, m.removed ? 'pasif' : 'aktif', first, nowSql, removedAt, m.details);
      if (m.price) addPrice.run(id, m.price, first);
      return Number(id);
    }
    const price = m.price ?? old.price;
    let { status, removed_at: removedAt, relisted_count: relisted } = old;
    if (m.removed) {
      if (status !== 'pasif') { status = 'pasif'; removedAt = sqlTime(Math.min(m.removedAt ?? now, now)); }
    } else if (status === 'pasif') { status = 'aktif'; removedAt = null; relisted += 1; }
    update.run(m.url ?? old.url, m.title, m.deal, m.category, m.seller ?? old.seller_type, m.city ?? old.city, m.district ?? old.district,
      m.neighborhood ?? old.neighborhood, m.rooms ?? old.rooms, m.area ?? old.area, price, m.price ? m.currency : old.currency,
      old.first_price ?? price, status, nowSql, removedAt, relisted, m.details ?? old.details, old.id);
    // Fiyatsız gelen ilana sonradan fiyat yazılırsa bu da geçmişe girer (bilerek): ilk satır olmazsa sonraki
    // düşüş/artış karşılaştırılacak fiyat bulamaz. Tek satırla "düşen/artan" işareti oluşmaz.
    if (m.price && m.price !== old.price) addPrice.run(old.id, m.price, nowSql);
    return old.id;
  }

  app.get('/api/ingest/ping', ingestAuth, (_req, res) => res.json({ ok: true, app: 'XRE Software Santral' }));

  // Kayıt paketini işler: eklenti aktarımı (anahtarla) ve panelden yedek yükleme (yönetici) aynı yolu kullanır
  const ingestHandler = (max) => (req, res) => {
    const records = req.body?.records;
    if (!Array.isArray(records)) return res.status(400).json({ error: 'Kayıt listesi (records) gerekli' });
    if (records.length > max) return res.status(413).json({ error: `Bir seferde en çok ${max} kayıt gönderilebilir` });
    let saved = 0;
    let skipped = 0;
    const now = Date.now();
    db.exec('BEGIN');
    try {
      for (const r of records) {
        const m = fromRecord(r);
        if (m) { upsert(m, now); saved += 1; } else skipped += 1;
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    res.json({ saved, skipped });
  };
  app.post('/api/ingest/listings', ingestAuth, ingestHandler(MAX_RECORDS));
  // Panelden İlan5 yedeği yükleme: tarayıcı dosyadan yalnızca piyasa alanlarını ayıklayıp 100'lük paketlerle gönderir
  app.post('/api/market/import', auth, manager, ingestHandler(100));

  // Kapak görselleri: eklenti önce hangi ilanların görseli eksik diye sorar, sonra yalnızca onları gönderir
  app.post('/api/ingest/thumbs/missing', ingestAuth, (req, res) => {
    const refs = req.body?.refs;
    if (!Array.isArray(refs)) return res.status(400).json({ error: 'İlan listesi (refs) gerekli' });
    if (refs.length > MAX_THUMB_REFS) return res.status(413).json({ error: `Bir seferde en çok ${MAX_THUMB_REFS} ilan sorulabilir` });
    const seen = new Set();
    const missing = [];
    for (const r of refs) {
      const k = refOf(r);
      if (!k || seen.has(`${k.source}|${k.ref}`)) continue;
      seen.add(`${k.source}|${k.ref}`);
      const row = byRef.get(k.source, k.ref);
      // Görsel kaydı var ama dosya diskte yoksa (klasör taşındı, yedekten dönüldü vb.) yeniden istenir
      if (row && row.status === 'aktif' && (!row.thumb_at || !media.exists('market', thumbFile(row.id)))) {
        missing.push({ source: k.source, listingId: k.ref });
      }
    }
    res.json({ missing });
  });

  const setThumb = db.prepare('UPDATE market_listings SET thumb_at = ? WHERE id = ?');
  app.post('/api/ingest/thumbs', ingestAuth, (req, res) => {
    const items = req.body?.items;
    if (!Array.isArray(items)) return res.status(400).json({ error: 'Görsel listesi (items) gerekli' });
    if (items.length > MAX_THUMB_ITEMS) return res.status(413).json({ error: `Bir seferde en çok ${MAX_THUMB_ITEMS} görsel gönderilebilir` });
    let saved = 0;
    let skipped = 0;
    for (const it of items) {
      const k = refOf(it);
      const row = k && byRef.get(k.source, k.ref);
      const buf = row ? jpegFromBase64(it.image, MAX_THUMB_BYTES) : null;
      if (!buf) { skipped += 1; continue; }
      try {
        media.save('market', thumbFile(row.id), buf);
        setThumb.run(sqlTime(Date.now()), row.id);
        saved += 1;
      } catch { skipped += 1; } // diske yazılamadıysa bu görsel atlanır, paket bozulmaz
    }
    res.json({ saved, skipped });
  });

  // ---- B) Panel uçları ----
  const lastChanges = db.prepare(`SELECT market_id, price, prev, seen_at FROM (
      SELECT market_id, price, seen_at, LAG(price) OVER (PARTITION BY market_id ORDER BY seen_at, id) AS prev,
        ROW_NUMBER() OVER (PARTITION BY market_id ORDER BY seen_at DESC, id DESC) AS rn FROM market_prices)
    WHERE rn = 1 AND prev IS NOT NULL AND prev <> price`);
  const comparables = db.prepare(`SELECT category, deal, district, SUM(price * 1.0 / area) AS total, COUNT(*) AS n FROM market_listings
    WHERE status = 'aktif' AND currency = 'TRY' AND price > 0 AND area > 0 AND district IS NOT NULL GROUP BY category, deal, district`);
  const follows = db.prepare('SELECT market_id, favorite, note, remind_at FROM market_follows WHERE user_id = ?');
  const placeKey = (l) => `${l.category}|${l.deal}|${lowerTr(l.district)}`;
  const perM2 = (l) => (l.price > 0 && l.area > 0 ? l.price / l.area : null);
  const ageDays = (l, now) => Math.max(0, Math.floor(((l.removed_at ? parseUtc(l.removed_at) : now) - parseUtc(l.first_seen_at)) / DAY));
  const parseDetails = (s) => { try { return s ? JSON.parse(s) : {}; } catch { return {}; } };

  // Satıra hesaplanan alanları ekler: yaş, m² fiyatı, fiyat değişimi, bölge ortalaması, takip bilgisi ve işaretler
  function enrich(rows, userId, tiredDays = 60) {
    const now = Date.now();
    const changes = new Map(lastChanges.all().map((c) => [c.market_id, c]));
    const mine = new Map(follows.all(userId).map((f) => [f.market_id, f]));
    const avg = new Map();
    for (const c of comparables.all()) {
      const cur = avg.get(placeKey(c)) ?? { total: 0, n: 0 };
      avg.set(placeKey(c), { total: cur.total + c.total, n: cur.n + c.n });
    }
    return rows.map((l) => {
      const age = ageDays(l, now);
      const m2 = perM2(l);
      const comps = l.district && l.currency === 'TRY' ? avg.get(placeKey(l)) : null;
      const avgM2 = comps && comps.n >= 3 ? comps.total / comps.n : null;
      const pos = m2 && avgM2 ? round1((m2 / avgM2 - 1) * 100) : null;
      const ch = changes.get(l.id);
      const recent = ch && now - parseUtc(ch.seen_at) <= 30 * DAY;
      const f = mine.get(l.id);
      const follow = f ? { favorite: !!f.favorite, note: f.note, remind_at: f.remind_at } : null;
      const signals = [];
      if (now - parseUtc(l.first_seen_at) <= 7 * DAY) signals.push('yeni');
      if (recent && ch.price < ch.prev) signals.push('dusen');
      if (recent && ch.price > ch.prev) signals.push('artan');
      if (l.relisted_count > 0) signals.push('yeniden');
      if (l.status === 'aktif' && age >= tiredDays) signals.push('yorgun');
      if (pos !== null && pos <= -10) signals.push('ort-alti');
      if (follow && (follow.favorite || follow.note || follow.remind_at)) signals.push('takip');
      return {
        ...l, details: parseDetails(l.details), thumb_url: thumbUrl(l), age_days: age, per_m2: m2 ? Math.round(m2) : null,
        price_delta_pct: l.first_price > 0 && l.price != null ? round1((l.price / l.first_price - 1) * 100) : null,
        last_price_change_at: ch?.seen_at ?? null, district_avg_m2: avgM2 ? Math.round(avgM2) : null, pos_pct: pos, follow, signals,
      };
    });
  }

  // Ortak süzgeçler (kategori, satılık/kiralık, durum) — yalnızca sabit listelerden değer kabul edilir
  function baseRows(query, res, defaultStatus = 'aktif') {
    const { category = '', deal = '', status = defaultStatus } = query;
    const bad = (error) => { res.status(400).json({ error }); return null; };
    if (category && !CATEGORIES.includes(category)) return bad('Geçersiz kategori');
    if (deal && !DEALS.includes(deal)) return bad('Geçersiz ilan türü');
    if (!STATUSES.includes(status)) return bad('Geçersiz durum');
    const where = [];
    const args = [];
    if (category) { where.push('category = ?'); args.push(category); }
    if (deal) { where.push('deal = ?'); args.push(deal); }
    if (status !== 'hepsi') { where.push('status = ?'); args.push(status); }
    return db.prepare(`SELECT * FROM market_listings ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`).all(...args);
  }

  const nullsLast = (get, dir = 1) => (a, b) => {
    const [x, y] = [get(a), get(b)];
    return x == null ? (y == null ? 0 : 1) : y == null ? -1 : (x - y) * dir;
  };
  const SORTS = {
    recent: (a, b) => parseUtc(b.first_seen_at) - parseUtc(a.first_seen_at) || b.id - a.id,
    price: nullsLast((l) => l.price),            // ucuzdan pahalıya
    per_m2: nullsLast((l) => l.per_m2),          // m² fiyatı düşük olan üstte
    age: (a, b) => b.age_days - a.age_days,      // en uzun süredir yayında olan üstte
    drop: nullsLast((l) => l.price_delta_pct),   // ilk fiyatına göre en çok düşen üstte
  };
  const intParam = (v, def, min, max) => {
    if (v === undefined || v === '') return def;
    const n = Number(v);
    return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : null;
  };

  app.get('/api/market', auth, (req, res) => {
    const { district = '', seller = '', source = '', signal = '', q: search = '', sort = 'recent' } = req.query;
    if ([district, seller, source, signal, search, sort].some((v) => typeof v !== 'string')) return res.status(400).json({ error: 'Geçersiz süzgeç' });
    if (seller && ![...SELLERS, 'bilinmiyor'].includes(seller)) return res.status(400).json({ error: 'Geçersiz satıcı türü' });
    if (source && !SOURCE_RE.test(source)) return res.status(400).json({ error: 'Geçersiz kaynak' });
    if (signal && !SIGNALS.includes(signal)) return res.status(400).json({ error: 'Geçersiz işaret' });
    if (!Object.hasOwn(SORTS, sort)) return res.status(400).json({ error: 'Geçersiz sıralama' });
    if (district.length > 80 || search.length > 100) return res.status(400).json({ error: 'Arama metni çok uzun' });
    const limit = intParam(req.query.limit, 50, 1, 100);
    const offset = intParam(req.query.offset, 0, 0, 1e7);
    const days = intParam(req.query.days, 60, 15, 365);
    if (limit === null || offset === null || days === null) return res.status(400).json({ error: 'Geçersiz sayı' });
    // "Takibim" seçiliyken durum belirtilmediyse yayından kalkanlar da gelir
    let rows = baseRows(req.query, res, signal === 'takip' ? 'hepsi' : 'aktif');
    if (!rows) return;
    const d = lowerTr(district);
    const needle = lowerTr(search);
    rows = rows.filter((l) => (!d || lowerTr(l.district) === d) && (!seller || l.seller_type === seller) && (!source || l.source === source)
      && (!needle || [l.title, l.city, l.district, l.neighborhood, l.source_ref].some((v) => lowerTr(v).includes(needle))));
    rows = enrich(rows, req.user.sub, days);
    if (signal) rows = rows.filter((l) => l.signals.includes(signal));
    rows.sort(SORTS[sort]);
    res.json({ total: rows.length, rows: rows.slice(offset, offset + limit) });
  });

  app.get('/api/market/summary', auth, (req, res) => {
    const all = baseRows({ ...req.query, status: 'hepsi' }, res);
    if (!all) return;
    const days = intParam(req.query.days, 60, 15, 365) ?? 60;
    const now = Date.now();
    const within = (t, n) => t && now - parseUtc(t) <= n * DAY;
    const rich = enrich(all, req.user.sub, days);
    const active = rich.filter((l) => l.status === 'aktif');
    // Takip edilenler yayından kalksa da sayılır (kişi notunu ve ilanı gözden kaçırmasın); öteki işaretler yalnızca yayındakiler içindir
    const signals = Object.fromEntries(SIGNALS.map((s) => [s.replace('-', '_'), (s === 'takip' ? rich : active).filter((l) => l.signals.includes(s)).length]));
    const groups = new Map();
    for (const l of active) {
      if (!l.district || !l.per_m2 || l.currency !== 'TRY') continue;
      const g = groups.get(lowerTr(l.district)) ?? { district: l.district, list: [] };
      g.list.push(l.price / l.area);
      groups.set(lowerTr(l.district), g);
    }
    const districts = [...groups.values()].sort((a, b) => b.list.length - a.list.length || a.district.localeCompare(b.district, 'tr')).slice(0, 15)
      .map(({ district, list }) => ({
        district, count: list.length, avg_m2: Math.round(list.reduce((s, v) => s + v, 0) / list.length),
        median_m2: Math.round(median(list.sort((a, b) => a - b))),
      }));
    res.json({
      total_active: active.length,
      new_7d: all.filter((l) => within(l.first_seen_at, 7)).length,
      removed_7d: all.filter((l) => l.status === 'pasif' && within(l.removed_at, 7)).length,
      thumbs: active.filter((l) => l.thumb_at).length,
      signals, districts,
      sources: db.prepare('SELECT DISTINCT source FROM market_listings ORDER BY source').all().map((s) => s.source),
      last_ingest_at: db.prepare('SELECT MAX(last_seen_at) AS t FROM market_listings').get().t ?? null,
      ingest_enabled: !!config?.ingestToken,
    });
  });

  // Fiyat belirleme: benzer pazar ilanlarından tahmini aralık (resmi değerleme değildir).
  // Hem panel ucu hem fiyat belirleme raporu (reports.js, ctx.valuate) aynı hesabı kullanır.
  // Dönen: { error } (geçersiz girdi) ya da { result, input, rows }:
  //   result → GET /api/market/valuation cevabının kendisi
  //   input  → temizlenmiş girdi (ilçe/mahalle adı kayıtlardaki yazımıyla)
  //   rows   → hesaba giren bütün ilanlar, en benzer olan önce (rapor için; satıcı bilgisi zaten hiç saklanmaz)
  function valuate(params = {}) {
    const { category = '', deal = 'satilik', district = '', neighborhood = '', rooms = '' } = params;
    if ([category, deal, district, neighborhood, rooms].some((v) => typeof v !== 'string')) return { error: 'Geçersiz süzgeç' };
    if (!CATEGORIES.includes(category)) return { error: 'Kategori seçin' };
    if (!DEALS.includes(deal)) return { error: 'Geçersiz ilan türü' };
    if (!district.trim() || district.length > 80 || neighborhood.length > 80 || rooms.length > 12) return { error: 'İlçe yazın' };
    let area = null;
    if (params.area !== undefined && params.area !== '') {
      area = posInt(String(params.area), MAX_AREA);
      if (!area) return { error: 'Geçersiz m²' };
    }
    const now = Date.now();
    const d = lowerTr(district);
    const room = category === 'konut' ? lowerTr(roomsOf(rooms) ?? rooms).replace(/\s/g, '') : '';
    let pool = db.prepare(`SELECT * FROM market_listings WHERE category = ? AND deal = ? AND currency = 'TRY' AND price > 0 AND area > 0
        AND (status = 'aktif' OR removed_at >= datetime('now', '-60 days'))`).all(category, deal)
      .filter((l) => lowerTr(l.district) === d && (!area || (l.area >= area * 0.7 && l.area <= area * 1.3))
        && (!room || lowerTr(l.rooms).replace(/\s/g, '') === room))
      .map((l) => ({ ...l, m2: l.price / l.area }));
    const nb = lowerTr(neighborhood);
    const near = nb ? pool.filter((l) => lowerTr(l.neighborhood) === nb) : [];
    const level = near.length >= 5 ? 'mahalle' : 'ilce';
    const input = {
      category, deal, district: pool[0]?.district ?? district.trim(), neighborhood: near[0]?.neighborhood ?? neighborhood.trim(),
      rooms: category === 'konut' ? roomsOf(rooms) ?? rooms.trim() : '', area,
    };
    if (level === 'mahalle') pool = near;
    const before = pool.length;
    if (pool.length >= 4) {
      const s = pool.map((l) => l.m2).sort((a, b) => a - b);
      const [q1, q3] = [quantile(s, 0.25), quantile(s, 0.75)];
      const iqr = q3 - q1;
      pool = pool.filter((l) => l.m2 >= q1 - 1.5 * iqr && l.m2 <= q3 + 1.5 * iqr);
    }
    const row = (l) => ({
      id: l.id, title: l.title, price: l.price, area: l.area, per_m2: Math.round(l.m2), status: l.status, age_days: ageDays(l, now),
      rooms: l.rooms, neighborhood: l.neighborhood,
    });
    if (pool.length < 5) {
      const far = (l) => (area ? Math.abs(l.area - area) / area : 0);
      return { input, result: { enough: false, count: pool.length, level }, rows: pool.sort((a, b) => far(a) - far(b) || a.id - b.id).map(row) };
    }
    const s = pool.map((l) => l.m2).sort((a, b) => a - b);
    const per = { low: Math.round(quantile(s, 0.25)), mid: Math.round(median(s)), high: Math.round(quantile(s, 0.75)) };
    const k = (v) => Math.round((v * area) / 1000) * 1000;
    const dist = (l) => (area ? Math.abs(l.area - area) / area : Math.abs(l.m2 - per.mid) / per.mid);
    pool.sort((a, b) => dist(a) - dist(b));
    return {
      input,
      result: {
        enough: true, count: pool.length, outliers: before - pool.length, level, per_m2: per,
        price: area ? { low: k(per.low), mid: k(per.mid), high: k(per.high) } : null,
        comps: pool.slice(0, 20).map((l) => ({
          id: l.id, title: l.title, price: l.price, area: l.area, per_m2: Math.round(l.m2), status: l.status, age_days: ageDays(l, now), url: l.url,
          thumb_url: thumbUrl(l),
        })),
      },
      rows: pool.map(row),
    };
  }
  ctx.valuate = valuate;

  app.get('/api/market/valuation', auth, (req, res) => {
    const v = valuate(req.query);
    if (v.error) return res.status(400).json({ error: v.error });
    res.json(v.result);
  });

  const byId = db.prepare('SELECT * FROM market_listings WHERE id = ?');
  const find = (req, res) => {
    const row = /^\d{1,15}$/.test(req.params.id) ? byId.get(Number(req.params.id)) : null;
    if (!row) res.status(404).json({ error: 'Pazar ilanı bulunamadı' });
    return row;
  };

  app.get('/api/market/:id', auth, (req, res) => {
    const row = find(req, res);
    if (!row) return;
    const [l] = enrich([row], req.user.sub);
    const d = lowerTr(row.district);
    const near = (x) => (row.area && x.area ? Math.abs(x.area - row.area) / row.area : row.price && x.price ? 1 + Math.abs(x.price - row.price) / row.price : 9);
    const similar = !d ? [] : db.prepare("SELECT * FROM market_listings WHERE category = ? AND deal = ? AND status = 'aktif' AND id <> ?")
      .all(row.category, row.deal, row.id).filter((x) => lowerTr(x.district) === d).sort((a, b) => near(a) - near(b)).slice(0, 10);
    res.json({
      ...l,
      prices: db.prepare('SELECT id, price, seen_at FROM market_prices WHERE market_id = ? ORDER BY seen_at, id').all(row.id),
      similar: enrich(similar, req.user.sub),
    });
  });

  // Takip: favori, not ve hatırlatma (yalnızca kendi kaydı). Hepsi boşsa kayıt silinir.
  app.put('/api/market/:id/follow', auth, (req, res) => {
    const row = find(req, res);
    if (!row) return;
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const uid = req.user.sub;
    const old = db.prepare('SELECT * FROM market_follows WHERE user_id = ? AND market_id = ?').get(uid, row.id);
    let favorite = old?.favorite ? 1 : 0;
    let note = old?.note ?? null;
    let remind = old?.remind_at ?? null;
    if ('favorite' in b) {
      if (![true, false, 0, 1].includes(b.favorite)) return res.status(400).json({ error: 'Geçersiz favori değeri' });
      favorite = b.favorite ? 1 : 0;
    }
    if ('note' in b) {
      if (b.note != null && typeof b.note !== 'string') return res.status(400).json({ error: 'Geçersiz not' });
      note = (b.note ?? '').trim() || null;
      if (note && note.length > 500) return res.status(400).json({ error: 'Not en çok 500 karakter olabilir' });
    }
    if ('remind_at' in b) {
      const ms = b.remind_at == null || b.remind_at === '' ? null : isoMs(b.remind_at, 4102444800000);
      if (ms === null && b.remind_at != null && b.remind_at !== '') return res.status(400).json({ error: 'Geçersiz hatırlatma tarihi' });
      remind = ms === null ? null : sqlTime(ms);
    }
    if (!favorite && !note && !remind) {
      db.prepare('DELETE FROM market_follows WHERE user_id = ? AND market_id = ?').run(uid, row.id);
      return res.json({ follow: null });
    }
    db.prepare(`INSERT INTO market_follows (user_id, market_id, favorite, note, remind_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (user_id, market_id) DO UPDATE SET favorite = excluded.favorite, note = excluded.note, remind_at = excluded.remind_at,
        updated_at = datetime('now')`).run(uid, row.id, favorite, note, remind);
    res.json({ follow: { favorite: !!favorite, note, remind_at: remind } });
  });

  // Elle ilan ekleme (yöneticiler): eklentiyle aynı denetimlerden geçer, satıcı bilgisi alınmaz
  app.post('/api/market', auth, manager, (req, res) => {
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const bad = (error) => res.status(400).json({ error });
    const title = scrub(clean(b.title, 301));
    if (!title || title.length > 300) return bad('Başlık gerekli (en çok 300 karakter)');
    if (!CATEGORIES.includes(b.category)) return bad('Geçersiz kategori');
    const deal = b.deal ?? 'satilik';
    if (!DEALS.includes(deal)) return bad('Geçersiz ilan türü');
    const seller = b.seller_type ?? 'bilinmiyor';
    if (![...SELLERS, 'bilinmiyor'].includes(seller)) return bad('Geçersiz satıcı türü');
    const url = httpUrl(b.url);
    if (url === false) return bad('İlan bağlantısı http:// ya da https:// ile başlamalı (en çok 500 karakter)');
    const num = (v, max) => (v == null || v === '' ? null : posInt(v, max) ?? false);
    const price = num(b.price, MAX_PRICE);
    const area = num(b.area, MAX_AREA);
    if (price === false) return bad('Geçersiz fiyat');
    if (area === false) return bad('Geçersiz m²');
    for (const k of ['city', 'district', 'neighborhood']) {
      if (b[k] != null && (typeof b[k] !== 'string' || b[k].trim().length > 80)) return bad('Yer adı en çok 80 karakter olabilir');
      if (clean(b[k], 80) && !placeOf(b[k])) return bad('Yer adına telefon ya da e-posta yazılamaz');
    }
    if (b.rooms != null && typeof b.rooms !== 'string') return bad('Geçersiz oda sayısı');
    if (clean(b.rooms, 30) && (b.rooms.trim().length > 12 || !roomsOf(b.rooms))) return bad('Oda sayısını 3+1 gibi yazın');
    const now = Date.now();
    let ref = `e${now}`;
    for (let i = 1; byRef.get('elle', ref); i += 1) ref = `e${now}-${i}`;
    const id = upsert({
      source: 'elle', ref, title, category: b.category, url, deal, seller, city: placeOf(b.city), district: placeOf(b.district),
      neighborhood: placeOf(b.neighborhood), rooms: roomsOf(b.rooms), area, price, currency: currencyOf(b.currency), details: null,
      seenAt: now, removed: false, removedAt: null,
    }, now);
    res.status(201).json(enrich([byId.get(id)], req.user.sub)[0]);
  });

  app.delete('/api/market/:id', auth, admin, (req, res) => {
    const row = find(req, res);
    if (!row) return;
    db.prepare('DELETE FROM market_listings WHERE id = ?').run(row.id);
    db.prepare("DELETE FROM buyer_matches WHERE kind = 'market' AND target_id = ?").run(row.id);
    media.remove('market', thumbFile(row.id)); // kapak görseli de diskten silinir
    res.status(204).end();
  });
}
