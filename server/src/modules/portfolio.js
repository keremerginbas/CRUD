// Portföy: ofis ilanlarının yayın süresi, fiyat geçmişi, arama ilgisi ve "sağlık" puanı
const DAY = 86400e3;
const DEALS = ['satilik', 'kiralik'];
const CLOSE_REASONS = ['satildi', 'kiralandi', 'cekildi'];
const STATUSES = ['aktif', 'kapali', 'hepsi'];
const AGING = [['0-30', 30], ['31-60', 60], ['61-90', 90], ['91-120', 120], ['120+', Infinity]];
// "YYYY-MM-DD HH:MM:SS" (UTC) → ms; yalnızca gün yazılmışsa gece yarısı sayılır
const parseUtc = (s) => new Date(`${String(s).length <= 10 ? `${s} 00:00:00` : String(s)}Z`.replace(' ', 'T')).getTime();
const lowerTr = (s) => String(s ?? '').trim().toLocaleLowerCase('tr-TR');
// İlanın yayına çıkış anı: yayın tarihi bozuksa kayıt tarihine, o da yoksa şimdiye düşer (yaş hiç NaN olmaz)
const startOf = (l, now = Date.now()) => [l.published_at, l.created_at].filter(Boolean).map(parseUtc).find(Number.isFinite) ?? now;
const round1 = (n) => Math.round(n * 10) / 10;

export function register(app, ctx) {
  const { db, auth, MANAGER_ROLES, SPECIALTIES, CALL_VIEW, LISTING_VIEW, listingById } = ctx;

  const priceStats = db.prepare(`SELECT listing_id, COUNT(*) AS n, MAX(changed_at) AS last_at,
      (SELECT p2.price FROM listing_prices p2 WHERE p2.listing_id = p.listing_id ORDER BY p2.changed_at, p2.id LIMIT 1) AS first_price
    FROM listing_prices p GROUP BY listing_id`);
  const callStats = db.prepare(`SELECT listing_id, COUNT(*) AS n FROM calls
    WHERE listing_id IS NOT NULL AND started_at >= datetime('now', '-30 days') GROUP BY listing_id`);
  const marketStats = db.prepare(`SELECT category, deal, district, SUM(price * 1.0 / area) AS total, COUNT(*) AS n FROM market_listings
    WHERE status = 'aktif' AND currency = 'TRY' AND price > 0 AND area > 0 AND district IS NOT NULL GROUP BY category, deal, district`);

  // Fiyat geçmişi tutulmadan önce girilmiş ilanlar: bugünkü fiyat "ilk fiyat" olarak yazılır ki
  // sonraki ilk revizyon kaybolmasın (her açılışta çalışır, kaydı olan ilana dokunmaz)
  db.prepare(`INSERT INTO listing_prices (listing_id, price, user_id, changed_at)
    SELECT l.id, l.price, l.user_id, l.created_at FROM listings l
    WHERE l.price IS NOT NULL AND NOT EXISTS (SELECT 1 FROM listing_prices p WHERE p.listing_id = l.id)`).run();

  // İlan satırına hesaplanan alanları ekler (yaş, fiyat değişimi, m² fiyatı, bölge ortalaması, sağlık)
  function enrich(rows) {
    const now = Date.now();
    const prices = new Map(priceStats.all().map((p) => [p.listing_id, p]));
    const calls = new Map(callStats.all().map((c) => [c.listing_id, c.n]));
    const market = new Map();
    for (const m of marketStats.all()) {
      const key = `${m.category}|${m.deal}|${lowerTr(m.district)}`;
      const cur = market.get(key) ?? { total: 0, n: 0 };
      market.set(key, { total: cur.total + m.total, n: cur.n + m.n });
    }
    return rows.map((l) => {
      const p = prices.get(l.id);
      // Kapanış tarihi yalnızca ilan kapalıyken geçerlidir: yeniden yayına alınmış ilanda eski tarih yaşı dondurmaz
      const closedAt = !l.active && l.closed_at ? parseUtc(l.closed_at) : NaN;
      const age = Math.max(0, Math.floor(((Number.isFinite(closedAt) ? closedAt : now) - startOf(l, now)) / DAY));
      const firstPrice = p?.first_price ?? l.price ?? null;
      const changes = Math.max(0, (p?.n ?? 0) - 1);
      const lastChange = changes ? p.last_at : null;
      const perM2 = l.price > 0 && l.area > 0 ? Math.round(l.price / l.area) : null;
      const comps = l.district ? market.get(`${l.category}|${l.deal}|${lowerTr(l.district)}`) : null;
      const avgM2 = comps && comps.n >= 3 ? Math.round(comps.total / comps.n) : null;
      const pos = perM2 && avgM2 ? round1((perM2 / avgM2 - 1) * 100) : null;
      const calls30 = calls.get(l.id) ?? 0;

      let health = null;
      const flags = [];
      if (l.active) {
        health = 100;
        const cut = (n, flag) => { health -= n; flags.push(flag); };
        if (age >= 60) cut(age >= 120 ? 45 : age >= 90 ? 30 : 15, `${age} gündür yayında`);
        if (age >= 60 && !(lastChange && now - parseUtc(lastChange) < 60 * DAY)) cut(15, '60 gündür fiyat revizyonu yok');
        if (age >= 30 && !calls30) cut(10, '30 gündür arama yok');
        if (!l.area) cut(5, 'm² girilmemiş');
        if (l.category === 'konut' && !l.rooms) cut(5, 'Oda sayısı girilmemiş');
        if (!l.district) cut(5, 'Semt girilmemiş');
        if (!l.url) cut(5, 'İlan bağlantısı yok');
        if (pos !== null && pos > 15) cut(10, `Bölge ortalamasının %${Math.round(pos)} üstünde`);
        health = Math.min(100, Math.max(0, health));
      }
      return {
        ...l, closed_at: l.active ? null : l.closed_at, close_reason: l.active ? null : l.close_reason, age_days: age, first_price: firstPrice, price_changes: changes, last_price_change_at: lastChange,
        price_delta_pct: firstPrice > 0 && l.price != null ? round1((l.price / firstPrice - 1) * 100) : null,
        per_m2: perM2, calls_30d: calls30, market_avg_m2: avgM2, market_pos_pct: pos, health, flags,
      };
    });
  }

  const SORTS = {
    age: (a, b) => b.age_days - a.age_days,
    price: (a, b) => (b.price ?? -1) - (a.price ?? -1),
    health: (a, b) => (a.health ?? 101) - (b.health ?? 101), // en çok dikkat isteyen üstte, kapalılar sonda
    recent: (a, b) => startOf(b) - startOf(a),
  };

  app.get('/api/portfolio', auth, (req, res) => {
    const { scope = 'all', status = 'aktif', category = '', deal = '', sort = 'recent' } = req.query;
    if (!['mine', 'all'].includes(scope)) return res.status(400).json({ error: 'Geçersiz kapsam' });
    if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Geçersiz durum' });
    if (category && !SPECIALTIES.includes(category)) return res.status(400).json({ error: 'Geçersiz kategori' });
    if (deal && !DEALS.includes(deal)) return res.status(400).json({ error: 'Geçersiz işlem türü' });
    if (!Object.hasOwn(SORTS, sort)) return res.status(400).json({ error: 'Geçersiz sıralama' });
    const term = lowerTr(typeof req.query.q === 'string' ? req.query.q : '').slice(0, 80);

    const base = db.prepare(`${LISTING_VIEW} WHERE (? OR l.user_id = ?) AND (? = '' OR l.category = ?) AND (? = '' OR l.deal = ?)`)
      .all(scope === 'all' ? 1 : 0, req.user.sub, category, category, deal, deal)
      .filter((l) => !term || lowerTr([l.ref, l.title, l.district, l.neighborhood, l.user_name].filter(Boolean).join(' ')).includes(term));
    const all = enrich(base).sort((a, b) => SORTS[sort](a, b) || b.id - a.id);
    const active = all.filter((l) => l.active);
    const avg = (list, key) => (list.length ? Math.round(list.reduce((t, l) => t + l[key], 0) / list.length) : null);

    res.json({
      rows: all.filter((l) => status === 'hepsi' || (status === 'aktif') === !!l.active).slice(0, 500),
      summary: {
        active: active.length, closed: all.length - active.length,
        avg_age: avg(active, 'age_days'), avg_health: avg(active, 'health'),
        flagged: active.filter((l) => l.health < 60).length,
        total_value: active.reduce((t, l) => t + (l.deal === 'satilik' ? l.price ?? 0 : 0), 0),
        aging: AGING.map(([label, max], i) => ({ label, count: active.filter((l) => l.age_days <= max && (i === 0 || l.age_days > AGING[i - 1][1])).length })),
        by_category: SPECIALTIES.map((c) => ({
          category: c,
          satilik: active.filter((l) => l.category === c && l.deal === 'satilik').length,
          kiralik: active.filter((l) => l.category === c && l.deal === 'kiralik').length,
        })),
      },
    });
  });

  // İlanı bulur; yoksa 404 yazar. owner: yalnızca ilanın sahibi ya da yönetici geçebilir
  function findListing(req, res, { owner = false } = {}) {
    const id = Number(req.params.id);
    const listing = Number.isInteger(id) && id > 0 ? listingById.get(id) : null;
    if (!listing) { res.status(404).json({ error: 'İlan bulunamadı' }); return null; }
    if (owner && listing.user_id !== req.user.sub && !MANAGER_ROLES.has(req.user.role)) {
      res.status(403).json({ error: 'Bu ilanı değiştirme yetkiniz yok' }); return null;
    }
    return listing;
  }

  app.get('/api/listings/:id/history', auth, (req, res) => {
    const listing = findListing(req, res);
    if (!listing) return;
    // Başkasının ilanında danışman yalnızca kendi görüşmelerini görür
    const seeAll = MANAGER_ROLES.has(req.user.role) || listing.user_id === req.user.sub ? 1 : 0;
    res.json({
      listing: enrich([listing])[0],
      prices: db.prepare(`SELECT p.price, p.changed_at, u.name AS user_name FROM listing_prices p
        LEFT JOIN users u ON u.id = p.user_id WHERE p.listing_id = ? ORDER BY p.changed_at, p.id`).all(listing.id),
      calls: db.prepare(`${CALL_VIEW} WHERE c.listing_id = ? AND (? OR c.user_id = ?) ORDER BY c.started_at DESC, c.id DESC LIMIT 50`)
        .all(listing.id, seeAll, req.user.sub),
    });
  });

  app.post('/api/listings/:id/close', auth, (req, res) => {
    const listing = findListing(req, res, { owner: true });
    if (!listing) return;
    const reason = req.body?.reason;
    if (!CLOSE_REASONS.includes(reason)) return res.status(400).json({ error: 'Kapatma nedeni satıldı, kiralandı ya da çekildi olmalı' });
    if (!listing.active && listing.closed_at) return res.status(400).json({ error: 'İlan zaten kapalı' });
    db.prepare("UPDATE listings SET active = 0, closed_at = datetime('now'), close_reason = ? WHERE id = ?").run(reason, listing.id);
    res.json(enrich([listingById.get(listing.id)])[0]);
  });

  app.post('/api/listings/:id/reopen', auth, (req, res) => {
    const listing = findListing(req, res, { owner: true });
    if (!listing) return;
    if (listing.active) return res.status(400).json({ error: 'İlan zaten yayında' });
    db.prepare('UPDATE listings SET active = 1, closed_at = NULL, close_reason = NULL WHERE id = ?').run(listing.id);
    res.json(enrich([listingById.get(listing.id)])[0]);
  });
}
