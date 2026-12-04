// Alıcılar: potansiyel alıcı/kiracıların aradığı ev ve bunlara uyan ofis + pazar ilanları
const DEALS = ['satilik', 'kiralik'];
const CATEGORIES = ['konut', 'ticari', 'arazi'];
const STATUSES = ['aktif', 'buldu', 'vazgecti'];
const MATCH_STATES = ['paylasildi', 'ilgilendi', 'ilgilenmedi'];
const MAX_PRICE = 1e12; // ₺
const MAX_AREA = 1e7; // m²
const TOLERANCE = 0.10; // bütçe ve m² için esneme payı
const lowerTr = (s) => String(s ?? '').trim().toLocaleLowerCase('tr-TR');
const roomKey = (s) => lowerTr(s).replace(/\s+/g, '');
const has = (v) => v !== null && v !== undefined;
const sqlNow = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const pct = (ratio) => Math.max(1, Math.round(ratio * 100));
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// "Çankaya, Gölbaşı" ya da ['Çankaya','Gölbaşı'] → "Çankaya,Gölbaşı" (en çok 10 madde, her biri en çok 40 harf)
function listField(value, label) {
  if (!has(value) || value === '') return { value: null };
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : null;
  if (!raw || raw.some((x) => typeof x !== 'string')) return { error: `${label} listesi geçersiz` };
  const seen = new Set();
  const items = raw.map((x) => x.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()).filter((x) => x && !seen.has(lowerTr(x)) && seen.add(lowerTr(x)));
  if (items.length > 10) return { error: `${label} için en çok 10 seçenek girilebilir` };
  if (items.some((x) => x.length > 40)) return { error: `${label} en çok 40 harf olabilir` };
  return { value: items.join(',') || null };
}

// Boş → null; değilse 0..max arası tam sayı
function numberField(value, max, label) {
  if (!has(value) || value === '') return { value: null };
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d{1,15}$/.test(value.trim()) ? Number(value.trim()) : NaN;
  if (!Number.isInteger(n) || n < 0 || n > max) return { error: `${label} 0 ile ${max.toLocaleString('tr-TR')} arasında tam sayı olmalı` };
  return { value: n };
}

// "YYYY-MM-DD HH:MM[:SS]" ya da ISO ("...T...Z", "+03:00") → "YYYY-MM-DD HH:MM:SS" (UTC). Saat dilimi yazılmadıysa UTC sayılır
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})[T ]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;
function dateField(value) {
  const bad = { error: 'Takip zamanı geçersiz' };
  if (!has(value) || value === '') return { value: null };
  const m = typeof value === 'string' ? DATE_RE.exec(value) : null;
  if (!m) return bad;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // Takvimde olmayan gün (31 Şubat gibi) başka güne kaydırılmaz, reddedilir
  const cal = new Date(Date.UTC(year, month - 1, day));
  if (year < 2020 || year > 2100 || cal.getUTCMonth() !== month - 1 || cal.getUTCDate() !== day) return bad;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? '00'}${m[7] ?? 'Z'}`);
  if (Number.isNaN(d.getTime())) return bad;
  return { value: d.toISOString().slice(0, 19).replace('T', ' ') };
}

const split = (s) => (s ? String(s).split(',').filter(Boolean) : []);

// Alıcının aradığı ile bir ilanı karşılaştırır: uymuyorsa null, uyuyorsa { score, reasons }
export function matchScore(buyer, item) {
  if (item.deal !== buyer.deal || item.category !== buyer.category) return null;
  const reasons = [];
  let score = 100;

  const districts = split(buyer.districts).map(lowerTr);
  if (districts.length) {
    if (!item.district || !districts.includes(lowerTr(item.district))) return null;
    reasons.push('Semt uyuyor');
  }

  // Oda sayısı yalnızca konutta anlamlıdır; ilanda yazmıyorsa alıcı oda seçmemiş olsa da puan düşer
  if (buyer.category === 'konut') {
    const rooms = split(buyer.rooms).map(roomKey);
    if (!item.rooms) { score -= 5; reasons.push('Oda sayısı bilinmiyor'); }
    else if (rooms.length && !rooms.includes(roomKey(item.rooms))) return null;
    else if (rooms.length) reasons.push('Oda sayısı uyuyor');
  }

  const { price_min: pMin, price_max: pMax, area_min: aMin, area_max: aMax } = buyer;
  if (has(pMin) || has(pMax)) {
    // Dövizli pazar ilanının fiyatı ₺ bütçeyle kıyaslanamaz
    const price = item.currency && item.currency !== 'TRY' ? null : item.price;
    if (!has(price)) return null;
    if (has(pMax) && price > pMax * (1 + TOLERANCE)) return null;
    if (has(pMin) && price < pMin * (1 - TOLERANCE)) return null;
    if (has(pMax) && price > pMax) { score -= 15; reasons.push(`Bütçenin %${pct(price / pMax - 1)} üstünde`); }
    else if (has(pMin) && price < pMin) { score -= 10; reasons.push(`Bütçenin %${pct(1 - price / pMin)} altında`); }
    else reasons.push('Bütçeye uygun');
  }

  // m² ilanda yazmıyorsa alıcı m² aralığı vermemiş olsa da puan düşer
  if (!item.area) { score -= 5; reasons.push('m² bilinmiyor'); }
  else if (has(aMin) || has(aMax)) {
    if ((has(aMax) && item.area > aMax * (1 + TOLERANCE)) || (has(aMin) && item.area < aMin * (1 - TOLERANCE))) return null;
    if (has(aMax) && item.area > aMax) { score -= 10; reasons.push('İstenenden biraz büyük'); }
    else if (has(aMin) && item.area < aMin) { score -= 10; reasons.push('İstenenden biraz küçük'); }
    else reasons.push('m² uyuyor');
  }
  return { score: Math.max(0, Math.min(100, score)), reasons };
}

export function register(app, ctx) {
  const { db, q, auth, MANAGER_ROLES, normalizePhone, listingById } = ctx;
  const isManager = (req) => MANAGER_ROLES.has(req.user.role);

  // Kişiye bağlı alıcının telefonu kişiden okunur: Kişiler'de numara değişirse burada da değişir, ekranda görünen ile aranan aynı kalır
  const BUYER_VIEW = `SELECT b.id, b.contact_id, b.owner_id, b.name, COALESCE(ct.phone, b.phone) AS phone, b.deal, b.category, b.districts, b.rooms,
    b.price_min, b.price_max, b.area_min, b.area_max, b.note, b.status, b.next_follow_at, b.created_at, b.updated_at, u.name AS owner_name
    FROM buyers b LEFT JOIN users u ON u.id = b.owner_id LEFT JOIN contacts ct ON ct.id = b.contact_id`;
  const sql = {
    byId: db.prepare(`${BUYER_VIEW} WHERE b.id = ?`),
    list: db.prepare(`${BUYER_VIEW} WHERE (? OR b.owner_id = ?) AND (? = 'hepsi' OR b.status = ?) ORDER BY b.updated_at DESC, b.id DESC`),
    activeVisible: db.prepare(`${BUYER_VIEW} WHERE b.status = 'aktif' AND (? OR b.owner_id = ?) AND b.deal = ? AND b.category = ?`),
    // Satıcı bilgisi tutan hiçbir alan seçilmez: yalnızca ilanın kendi bilgisi
    office: db.prepare(`SELECT l.id, l.ref, l.title, l.deal, l.category, l.district, l.neighborhood, l.rooms, l.area, l.price, l.url,
      l.user_id, u.name AS user_name FROM listings l LEFT JOIN users u ON u.id = l.user_id WHERE l.active = 1`),
    market: db.prepare(`SELECT id, source, url, title, deal, category, seller_type, city, district, neighborhood, rooms, area, price, currency,
      first_seen_at FROM market_listings WHERE status = 'aktif' AND deal = ? AND category = ?`),
    marketExists: db.prepare('SELECT id, title, city, district, neighborhood FROM market_listings WHERE id = ?'),
    states: db.prepare('SELECT kind, target_id, status FROM buyer_matches WHERE buyer_id = ?'),
    listingStates: db.prepare("SELECT buyer_id, status FROM buyer_matches WHERE kind = 'listing' AND target_id = ?"),
    rejected: db.prepare("SELECT buyer_id, target_id FROM buyer_matches WHERE kind = 'listing' AND status = 'ilgilenmedi'"),
    setState: db.prepare(`INSERT INTO buyer_matches (buyer_id, kind, target_id, status) VALUES (?, ?, ?, ?)
      ON CONFLICT (buyer_id, kind, target_id) DO UPDATE SET status = excluded.status, updated_at = datetime('now')`),
    clearState: db.prepare('DELETE FROM buyer_matches WHERE buyer_id = ? AND kind = ? AND target_id = ?'),
    contactByPhone: db.prepare('SELECT id FROM contacts WHERE phone = ? ORDER BY id LIMIT 1'),
    addContact: db.prepare("INSERT INTO contacts (name, phone, type, owner_id) VALUES (?, ?, 'ALICI', ?)"),
    insert: db.prepare(`INSERT INTO buyers (contact_id, owner_id, name, phone, deal, category, districts, rooms,
      price_min, price_max, area_min, area_max, note, status, next_follow_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    update: db.prepare(`UPDATE buyers SET contact_id = ?, owner_id = ?, name = ?, phone = ?, deal = ?, category = ?, districts = ?, rooms = ?,
      price_min = ?, price_max = ?, area_min = ?, area_max = ?, note = ?, status = ?, next_follow_at = ?, updated_at = datetime('now') WHERE id = ?`),
    remove: db.prepare('DELETE FROM buyers WHERE id = ?'),
  };

  // Alıcıyı bulur; yoksa 404, başkasınınsa 403 yazar (danışman yalnızca kendi alıcısını görür)
  function findBuyer(req, res) {
    const id = Number(req.params.id);
    const buyer = Number.isInteger(id) && id > 0 ? sql.byId.get(id) : null;
    if (!buyer) { res.status(404).json({ error: 'Alıcı bulunamadı' }); return null; }
    if (buyer.owner_id !== req.user.sub && !isManager(req)) { res.status(403).json({ error: 'Bu alıcı başka bir danışmana ait' }); return null; }
    return buyer;
  }

  // Gövdeyi doğrular; gönderilmeyen alan eski değerinde kalır. { error } ya da { fields } döner
  function readBody(req, current) {
    const body = req.body;
    if (!isObject(body)) return { error: 'Geçersiz istek', status: 400 };
    const f = { ...current };
    const fail = (error, status = 400) => ({ error, status });

    let contact = null;
    if ('contact_id' in body) {
      if (!has(body.contact_id) || body.contact_id === '') f.contact_id = null;
      else {
        contact = Number.isInteger(body.contact_id) ? q.contactById.get(body.contact_id) : null;
        if (!contact) return fail('Kişi bulunamadı');
        f.contact_id = contact.id;
      }
    }
    if (has(body.name)) {
      if (typeof body.name !== 'string') return fail('İsim zorunlu');
      f.name = body.name.replace(/\s+/g, ' ').trim();
    }
    // Ad yazılmadıysa seçilen kişiden alınır
    if (!f.name && contact) f.name = contact.name;
    if (!f.name) return fail('İsim zorunlu');
    if (f.name.length > 120) return fail('İsim en çok 120 harf olabilir');

    let phone; // undefined: gönderilmedi, null: boşaltıldı
    if ('phone' in body) {
      if (!has(body.phone) || body.phone === '') phone = null;
      else {
        if (typeof body.phone !== 'string' || body.phone.length > 30) return fail('Telefon numarası geçersiz');
        phone = normalizePhone(body.phone);
        if (!/^\+?\d{7,15}$/.test(phone)) return fail('Telefon numarası geçersiz');
      }
    }
    // Kişi seçildiyse telefon her zaman o kişinin numarasıdır; başka numara yazılamaz
    if (contact) {
      if (phone && phone !== normalizePhone(contact.phone)) return fail('Telefon seçilen kişinin numarasıyla uyuşmuyor');
      f.phone = contact.phone;
    } else if (phone !== undefined) f.phone = phone;

    if ('deal' in body) f.deal = body.deal;
    if (!DEALS.includes(f.deal)) return fail('İşlem türü satılık ya da kiralık olmalı');
    if ('category' in body) f.category = body.category;
    if (!CATEGORIES.includes(f.category)) return fail('Kategori konut, ticari ya da arazi olmalı');
    if ('status' in body) f.status = body.status;
    if (!STATUSES.includes(f.status)) return fail('Geçersiz durum');

    for (const [key, label] of [['districts', 'Semt'], ['rooms', 'Oda sayısı']]) {
      if (!(key in body)) continue;
      const r = listField(body[key], label);
      if (r.error) return fail(r.error);
      f[key] = r.value;
    }
    for (const [key, max, label] of [['price_min', MAX_PRICE, 'En az bütçe'], ['price_max', MAX_PRICE, 'En çok bütçe'],
      ['area_min', MAX_AREA, 'En az m²'], ['area_max', MAX_AREA, 'En çok m²']]) {
      if (!(key in body)) continue;
      const r = numberField(body[key], max, label);
      if (r.error) return fail(r.error);
      f[key] = r.value;
    }
    if (has(f.price_min) && has(f.price_max) && f.price_min > f.price_max) return fail('En az bütçe, en çok bütçeden büyük olamaz');
    if (has(f.area_min) && has(f.area_max) && f.area_min > f.area_max) return fail('En az m², en çok m²\'den büyük olamaz');

    if ('note' in body) {
      if (has(body.note) && typeof body.note !== 'string') return fail('Not geçersiz');
      f.note = (body.note ?? '').trim() || null;
      if (f.note && f.note.length > 1000) return fail('Not en çok 1000 harf olabilir');
    }
    if ('next_follow_at' in body) {
      const r = dateField(body.next_follow_at);
      if (r.error) return fail(r.error);
      f.next_follow_at = r.value;
    }

    // Sorumlu danışmanı yalnızca yönetici değiştirir
    if ('owner_id' in body && body.owner_id !== f.owner_id) {
      if (!isManager(req)) return fail('Sorumlu danışmanı yönetici değiştirir', 403);
      if (!Number.isInteger(body.owner_id) || !q.userById.get(body.owner_id)) return fail('Kullanıcı bulunamadı');
      f.owner_id = body.owner_id;
    }
    return { fields: f };
  }

  // Telefonu kişilerde arar; yoksa yeni kişi açar (sorumlusu işlemi yapan danışman)
  function linkContact(req, f) {
    if (f.contact_id || !f.phone) return f.contact_id ?? null;
    const found = sql.contactByPhone.get(f.phone);
    if (found) return found.id;
    return Number(sql.addContact.run(f.name.toLocaleUpperCase('tr-TR'), f.phone, req.user.sub).lastInsertRowid);
  }

  const values = (f) => [f.contact_id, f.owner_id, f.name, f.phone, f.deal, f.category, f.districts, f.rooms,
    f.price_min, f.price_max, f.area_min, f.area_max, f.note, f.status, f.next_follow_at];
  const followDue = (b, now) => b.status === 'aktif' && !!b.next_follow_at && b.next_follow_at <= now;

  app.get('/api/buyers', auth, (req, res) => {
    const { scope = 'mine', status = 'aktif' } = req.query;
    if (!['mine', 'all'].includes(scope)) return res.status(400).json({ error: 'Geçersiz kapsam' });
    if (![...STATUSES, 'hepsi'].includes(status)) return res.status(400).json({ error: 'Geçersiz durum' });
    const term = lowerTr(typeof req.query.q === 'string' ? req.query.q : '').slice(0, 80);
    const digits = term.replace(/\D/g, '').replace(/^0/, '');
    // Danışman "tüm ofis" istese de yalnızca kendi alıcılarını görür
    const all = scope === 'all' && isManager(req) ? 1 : 0;

    const rows = sql.list.all(all, req.user.sub, status, status)
      .filter((b) => !term || lowerTr([b.name, b.districts, b.rooms, b.note, b.owner_name].filter(Boolean).join(' ')).includes(term)
        || (digits.length >= 3 && (b.phone ?? '').includes(digits)))
      .slice(0, 500);
    const listings = sql.office.all();
    const rejected = new Set(sql.rejected.all().map((r) => `${r.buyer_id}:${r.target_id}`));
    const now = sqlNow();
    res.json(rows.map((b) => ({
      ...b,
      match_count: listings.filter((l) => !rejected.has(`${b.id}:${l.id}`) && matchScore(b, l)).length,
      follow_due: followDue(b, now),
    })));
  });

  app.post('/api/buyers', auth, (req, res) => {
    const blank = { contact_id: null, owner_id: req.user.sub, name: '', phone: null, deal: 'satilik', category: undefined, districts: null,
      rooms: null, price_min: null, price_max: null, area_min: null, area_max: null, note: null, status: 'aktif', next_follow_at: null };
    const { fields: f, error, status } = readBody(req, blank);
    if (error) return res.status(status).json({ error });
    f.contact_id = linkContact(req, f);
    const { lastInsertRowid } = sql.insert.run(...values(f));
    res.status(201).json(sql.byId.get(lastInsertRowid));
  });

  app.put('/api/buyers/:id', auth, (req, res) => {
    const buyer = findBuyer(req, res);
    if (!buyer) return;
    const { fields: f, error, status } = readBody(req, buyer);
    if (error) return res.status(status).json({ error });
    // Telefon değiştiyse (ve kişi ayrıca seçilmediyse) yeni numaranın kişisine bağlanır
    if (f.phone !== buyer.phone && !('contact_id' in req.body)) f.contact_id = linkContact(req, { ...f, contact_id: null });
    sql.update.run(...values(f), buyer.id);
    res.json(sql.byId.get(buyer.id));
  });

  app.delete('/api/buyers/:id', auth, (req, res) => {
    const buyer = findBuyer(req, res);
    if (!buyer) return;
    sql.remove.run(buyer.id);
    res.status(204).end();
  });

  app.get('/api/buyers/:id/matches', auth, (req, res) => {
    const buyer = findBuyer(req, res);
    if (!buyer) return;
    const states = new Map(sql.states.all(buyer.id).map((s) => [`${s.kind}:${s.target_id}`, s.status]));
    const rank = (rows, kind) => rows
      .map((row) => { const m = matchScore(buyer, row); return m && { ...row, ...m, state: states.get(`${kind}:${row.id}`) ?? null }; })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || (a.price ?? Infinity) - (b.price ?? Infinity) || b.id - a.id);
    // Pazar ilanları uzmanlık bölgesine göre süzülür (kural market.js'te; o modül sonra kaydolduğu için istek anında okunur):
    // danışman yalnızca kendi bölgesindeki ilanları görür, bölgesi yoksa hiçbirini; yöneticiler süzülmez.
    const scope = ctx.marketScope(req);
    const market = sql.market.all(buyer.deal, buyer.category).filter((row) => !scope || scope.matches(row)).map(({ city, ...row }) => row);
    res.json({
      buyer: { ...buyer, follow_due: followDue(buyer, sqlNow()) },
      office: rank(sql.office.all(), 'listing'),
      market: rank(market, 'market').slice(0, 50),
    });
  });

  app.put('/api/buyers/:id/matches', auth, (req, res) => {
    const buyer = findBuyer(req, res);
    if (!buyer) return;
    const { kind, target_id: targetId, status = null } = isObject(req.body) ? req.body : {};
    if (!['listing', 'market'].includes(kind)) return res.status(400).json({ error: 'Geçersiz ilan türü' });
    if (status !== null && !MATCH_STATES.includes(status)) return res.status(400).json({ error: 'Geçersiz durum' });
    let target = Number.isInteger(targetId) && targetId > 0 ? (kind === 'listing' ? listingById : sql.marketExists).get(targetId) : null;
    // Bölgesi dışındaki pazar ilanı danışman için "yok" sayılır (aynı 404; ilanın var olduğu da belli olmaz)
    const scope = target && kind === 'market' ? ctx.marketScope(req) : null;
    if (scope && !scope.matches(target)) target = null;
    if (!target) return res.status(404).json({ error: 'İlan bulunamadı' });
    if (status === null) sql.clearState.run(buyer.id, kind, targetId);
    else sql.setState.run(buyer.id, kind, targetId, status);
    res.json({ buyer_id: buyer.id, kind, target_id: targetId, status });
  });

  // Bu ofis ilanına uyan alıcılar (danışman yalnızca kendi alıcılarını görür)
  app.get('/api/listings/:id/buyers', auth, (req, res) => {
    const id = Number(req.params.id);
    const listing = Number.isInteger(id) && id > 0 ? listingById.get(id) : null;
    if (!listing) return res.status(404).json({ error: 'İlan bulunamadı' });
    const now = sqlNow();
    const rows = sql.activeVisible.all(isManager(req) ? 1 : 0, req.user.sub, listing.deal, listing.category);
    const states = new Map(sql.listingStates.all(listing.id).map((s) => [s.buyer_id, s.status]));
    res.json(rows
      .map((b) => { const m = matchScore(b, listing); return m && { ...b, ...m, state: states.get(b.id) ?? null, follow_due: followDue(b, now) }; })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || b.id - a.id)
      .slice(0, 200));
  });
}
