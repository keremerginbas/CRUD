// İlan paylaşım bağlantısı (/p/<token>) ve dijital kartvizit (/k/<adres>).
// Girişsiz açılan sayfalarda YALNIZCA şunlar görünür: ilanın tanıtım bilgileri, danışmanın adı, kart için kendi
// girdikleri ve danışmana atanmış şirket hattı (numbers tablosu). Danışmanın cep numarası (users.phone /
// forward_phone), müşteri ya da mal sahibi bilgisi, iç notlar ve fiyat geçmişi hiçbir zaman yazılmaz.
import { createHash, randomBytes } from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { jpegFromBase64 } from './media.js';
import { OFFICE_NAME, esc, money, notFoundPage, page, prettyPhone, qrSvg, safeHref, sendPage } from './public-html.js';

const PHOTO_KIND = 'listings';
const CARD_KIND = 'cards';
const CARD_PHOTO_MAX_BYTES = 1.4 * 1024 * 1024; // gövde sınırı 2 MB (app.js); base64 hali bunun altında kalır
const PAGE_PHOTO_LIMIT = 12;
const CARD_LISTING_LIMIT = 12;
const ACTIVE_SHARE_LIMIT = 30;      // bir ilan için aynı anda açık bağlantı
const EXPIRY_MAX_DAYS = 365;
const NOTE_MAX = 200;
const TITLE_MAX = 80;
const BIO_MAX = 400;
const TOKEN_RE = /^[A-Za-z0-9_-]{22,64}$/;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;
const DEAL_LABELS = { satilik: 'Satılık', kiralik: 'Kiralık' };
const CATEGORY_LABELS = { konut: 'Konut', ticari: 'Ticari', arazi: 'Arazi' };
// Sayfayı insan yerine açan programlar (bağlantı önizlemesi, arama motoru, komut satırı): görüntüleme sayılmaz
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|slack|discord|skype|curl|wget|python|okhttp|httpclient|headless|lighthouse|monitor|scan/i;
const VIEW_DEDUPE_MS = 30 * 60e3;
const RATE_WINDOW_MS = 60e3;
const RATE_MAX = 90;

const thumbOf = (file) => file.replace(/\.jpg$/, '.t.jpg');
const newToken = () => randomBytes(18).toString('base64url'); // 144 bit
// Görünmez denetim karakterlerini atar, baş/son boşluğu kırpar (satır sonu yalnızca istenirse kalır)
const cleanText = (v, max, { multiline = false } = {}) => String(v ?? '')
  // eslint-disable-next-line no-control-regex
  .replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, ' ').replace(/\r/g, '').trim().slice(0, max);

// "Kaan İnce" → "kaan-ince" (Türkçe harfler sadeleşir)
const TR_MAP = { ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
export const slugify = (name) => String(name ?? '').toLocaleLowerCase('tr-TR')
  .replace(/[çğıiöşüâîû]/g, (c) => TR_MAP[c]).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

// vCard 3.0 değer kaçırma: \ ; , ve satır sonu
const vEsc = (v) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
// Satır 75 bayttan uzunsa katlanır (devam satırı boşlukla başlar); çok baytlı harf ortadan bölünmez
function vFold(line) {
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > 75) { out.push(cur); cur = ' '; bytes = 1; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n');
}
export const vcard = (lines) => `${lines.map(([key, value]) => vFold(`${key}:${value}`)).join('\r\n')}\r\n`;

// ---- Vekil sunucu (nginx/Caddy) arkasında ziyaretçi adresi ve genel adres ----
// Sunucu doğrudan internete açılmaz; önünde TLS'i sonlandıran bir vekil durur (aynı makinede, başka bir kapsayıcıda
// ya da yerel ağdaki başka bir makinede). X-Forwarded-* başlıklarına YALNIZCA istek güvenilen bir vekilden geldiyse
// bakılır; internetten doğrudan gelen bir istemcinin yazdığı başlık yok sayılır.
// Güvenilen vekiller: ayarda (config.trustedProxies / TRUSTED_PROXIES; virgülle ayrılmış adres ya da a.b.c.d/n ağları)
// yazanlar; ayar boşsa kendi makinemiz ve özel ağ adresleri (10/8, 172.16/12, 192.168/16, fc00::/7).
const PRIVATE_NETS = [['127.0.0.0', 8, 'ipv4'], ['10.0.0.0', 8, 'ipv4'], ['172.16.0.0', 12, 'ipv4'], ['192.168.0.0', 16, 'ipv4'],
  ['::1', 128, 'ipv6'], ['fc00::', 7, 'ipv6']];
const plainIp = (addr) => {
  const a = String(addr ?? '').trim().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(a);
  return mapped ? mapped[1] : a;
};
function trustedProxyList(setting) {
  const list = new BlockList();
  const items = (Array.isArray(setting) ? setting : String(setting ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean);
  let added = 0;
  for (const item of items) {
    const [addr, bits] = item.split('/');
    const ip = plainIp(addr);
    const family = isIP(ip) === 4 ? 'ipv4' : isIP(ip) === 6 ? 'ipv6' : null;
    if (!family) continue;
    const prefix = bits === undefined ? null : Number(bits);
    if (prefix === null) list.addAddress(ip, family);
    else if (Number.isInteger(prefix) && prefix >= 0 && prefix <= (family === 'ipv4' ? 32 : 128)) list.addSubnet(ip, prefix, family);
    else continue;
    added += 1;
  }
  if (!added) for (const [net, prefix, family] of PRIVATE_NETS) list.addSubnet(net, prefix, family);
  else { list.addSubnet('127.0.0.0', 8, 'ipv4'); list.addAddress('::1', 'ipv6'); } // aynı makinedeki vekil her zaman güvenilir
  return list;
}

// clientIp: istek sınırı ve kısa süreli tekrar sayımı için ziyaretçi adresi (yalnızca bellekte kullanılır, saklanmaz).
// baseUrl: kare kod ve vCard'a yazılan mutlak adres; önce ayardaki genel adres (config.publicUrl / PUBLIC_URL),
// yoksa isteğin geldiği adres.
export function proxyAware(config = {}) {
  const trusted = trustedProxyList(config.trustedProxies ?? process.env.TRUSTED_PROXIES);
  const isTrusted = (addr) => {
    const ip = plainIp(addr);
    const v = isIP(ip);
    return v !== 0 && trusted.check(ip, v === 4 ? 'ipv4' : 'ipv6');
  };
  function clientIp(req) {
    const remote = plainIp(req.socket?.remoteAddress);
    if (!isTrusted(remote)) return remote;
    // Her vekil kendisine bağlananın adresini sona ekler: sağdan sola, güvenilen vekil olmayan ilk adres ziyaretçidir
    const chain = String(req.headers['x-forwarded-for'] ?? '').split(',').map(plainIp).filter(Boolean);
    let ip = remote;
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      if (!isIP(chain[i])) break;
      ip = chain[i];
      if (!isTrusted(ip)) break;
    }
    return ip;
  }
  function baseUrl(req) {
    const fixed = String(config.publicUrl ?? process.env.PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
    if (/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(fixed)) return fixed;
    const fwd = isTrusted(req.socket?.remoteAddress) ? String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase() : '';
    const proto = fwd === 'https' || fwd === 'http' ? fwd : req.protocol;
    const host = String(req.headers.host ?? '');
    return `${proto}://${/^[a-z0-9.-]+(:\d+)?$/i.test(host) ? host : 'localhost'}`;
  }
  return { clientIp, baseUrl };
}

// Girişsiz sayfalar için basit, bellekte tutulan adres başına istek sınırı
function rateLimiter(max, windowMs, clientIp) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
  }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now();
    const key = clientIp(req);
    let h = hits.get(key);
    if (!h || h.reset <= now) { h = { n: 0, reset: now + windowMs }; hits.set(key, h); }
    if (++h.n <= max) return next();
    res.set('retry-after', String(Math.ceil((h.reset - now) / 1000)));
    return sendPage(res, page({
      title: 'Biraz bekleyin',
      body: '<div class="card"><h1>Çok sık denediniz</h1><p class="muted">Lütfen bir dakika sonra sayfayı yeniden açın.</p></div>',
    }), 429);
  };
}

export function register(app, ctx) {
  const { db, q, config, auth, media, MANAGER_ROLES, normalizePhone, listingById } = ctx;

  // Bu modülün isteğe bağlı sütunları (bitiş tarihi, fiyat gizleme): tabloda yoksa burada eklenir.
  // db.js'e taşınırsa bu blok kendiliğinden boşa düşer.
  const shareCols = new Set(db.prepare('PRAGMA table_info(listing_shares)').all().map((c) => c.name));
  if (!shareCols.has('expires_at')) db.exec('ALTER TABLE listing_shares ADD COLUMN expires_at TEXT');
  if (!shareCols.has('show_price')) db.exec('ALTER TABLE listing_shares ADD COLUMN show_price INTEGER NOT NULL DEFAULT 1');

  const LIVE = "s.revoked_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > datetime('now'))";
  const shareByToken = db.prepare(`SELECT s.* FROM listing_shares s WHERE s.token = ? AND ${LIVE}`);
  const shareById = db.prepare('SELECT * FROM listing_shares WHERE id = ?');
  const sharesOfListing = db.prepare(`SELECT s.id, s.token, s.note, s.buyer_id, s.views, s.last_view_at, s.created_at, s.expires_at, s.show_price,
      s.user_id, u.name AS user_name, (s.expires_at IS NOT NULL AND s.expires_at <= datetime('now')) AS expired
    FROM listing_shares s LEFT JOIN users u ON u.id = s.user_id
    WHERE s.listing_id = ? AND s.revoked_at IS NULL ORDER BY s.id DESC`);
  const liveCount = db.prepare(`SELECT COUNT(*) AS n FROM listing_shares s WHERE s.listing_id = ? AND ${LIVE}`);
  const insertShare = db.prepare(`INSERT INTO listing_shares (token, listing_id, user_id, buyer_id, note, show_price, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, CASE WHEN ? IS NULL THEN NULL ELSE datetime('now', '+' || ? || ' days') END)`);
  const revokeShare = db.prepare("UPDATE listing_shares SET revoked_at = datetime('now') WHERE id = ? AND revoked_at IS NULL");
  const countView = db.prepare("UPDATE listing_shares SET views = views + 1, last_view_at = datetime('now') WHERE id = ?");
  const photosOf = db.prepare('SELECT file FROM listing_photos WHERE listing_id = ? ORDER BY position, id LIMIT ?');
  const buyerById = db.prepare('SELECT id, owner_id FROM buyers WHERE id = ?');
  const huntLine = db.prepare("SELECT did FROM numbers WHERE type = 'hunt' ORDER BY did LIMIT 1");
  const userBySlug = db.prepare('SELECT * FROM users WHERE card_slug = ? AND card_enabled = 1');
  const slugOwner = db.prepare('SELECT id FROM users WHERE card_slug = ?');
  // Kartta yalnızca danışmanın kendi paylaştığı, yayındaki ilanlar (ilan başına en yeni açık bağlantı)
  const cardListings = db.prepare(`SELECT l.id, l.title, l.price, l.deal, l.rooms, l.area, l.district, l.neighborhood, s.token, s.show_price,
      (SELECT p.file FROM listing_photos p WHERE p.listing_id = l.id ORDER BY p.position, p.id LIMIT 1) AS cover
    FROM listing_shares s JOIN listings l ON l.id = s.listing_id
    WHERE l.user_id = ? AND l.active = 1 AND s.user_id = l.user_id AND ${LIVE}
      AND s.id = (SELECT MAX(s2.id) FROM listing_shares s2 WHERE s2.listing_id = l.id AND s2.user_id = l.user_id AND ${LIVE.replaceAll('s.', 's2.')})
    ORDER BY s.id DESC LIMIT ?`);

  const isManager = (req) => MANAGER_ROLES.has(req.user.role);
  const { clientIp, baseUrl } = proxyAware(config);
  const limit = rateLimiter(config.publicRateMax ?? RATE_MAX, RATE_WINDOW_MS, clientIp);

  // Girişsiz sayfada görünecek danışman bilgisi. Telefon olarak YALNIZCA şirket hattı döner
  function consultant(userId) {
    const u = userId ? q.userById.get(userId) : null;
    if (!u || u.status === 'pending') return null;
    const did = q.personalNumber.get(u.id)?.did ?? huntLine.get()?.did ?? '';
    const wa = String(u.card_whatsapp ?? '').replace(/\D/g, '');
    return {
      id: u.id, name: u.name, title: u.card_title || u.title || 'Gayrimenkul Danışmanı', bio: u.card_bio || '',
      line: /^\+?\d{7,15}$/.test(did) ? did : '',
      whatsapp: /^\d{10,15}$/.test(wa) ? wa : '',
      photo: u.card_photo && media.exists(CARD_KIND, u.card_photo) ? media.url(CARD_KIND, u.card_photo) : '',
      cardPath: u.card_enabled && u.card_slug ? `/k/${u.card_slug}` : '',
    };
  }
  const waHref = (number, text) => `https://wa.me/${number}?text=${encodeURIComponent(text).replace(/'/g, '%27')}`;
  const contactButtons = (c, waText) => [
    c.line && `<a class="btn primary" href="${esc(safeHref(`tel:${c.line}`))}">Ara: ${esc(prettyPhone(c.line))}</a>`,
    c.whatsapp && `<a class="btn wa" href="${esc(safeHref(waHref(c.whatsapp, waText)))}" rel="noopener noreferrer">WhatsApp'tan yaz</a>`,
  ].filter(Boolean).join('');
  const avatar = (c, size = 72) => (c.photo
    ? `<img class="avatar" style="width:${size}px;height:${size}px" src="${esc(c.photo)}" alt="${esc(c.name)}">` : '');
  function consultantCard(c, waText, { heading = 'Danışmanınız', cardLink = true } = {}) {
    if (!c) return `<div class="card"><h2>İletişim</h2><p class="muted">${esc(OFFICE_NAME)}</p></div>`;
    return `<div class="card"><h2>${esc(heading)}</h2><div class="row">${avatar(c)}<div><b>${esc(c.name)}</b><div class="muted">${esc(c.title)}</div><div class="muted">${esc(OFFICE_NAME)}</div></div></div>
<div class="btns">${contactButtons(c, waText)}${cardLink && c.cardPath ? `<a class="btn" href="${esc(c.cardPath)}">Kartvizitini gör</a>` : ''}</div></div>`;
  }
  const chips = (l) => [DEAL_LABELS[l.deal], CATEGORY_LABELS[l.category], l.rooms, l.area ? `${Number(l.area).toLocaleString('tr-TR')} m²` : '', l.neighborhood, l.district]
    .filter(Boolean).map((t) => `<span class="chip">${esc(t)}</span>`).join('');
  const priceText = (l, showPrice) => (showPrice && Number(l.price) > 0 ? money(l.price, l.deal) : 'Fiyat için arayın');

  // Aynı ziyaretçinin kısa sürede yeniden açması bir kez sayılır. Adres saklanmaz: yalnızca bellekte,
  // her açılışta değişen bir tuzla özetlenmiş anahtar tutulur.
  const salt = randomBytes(16);
  const seen = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, t] of seen) if (now - t > VIEW_DEDUPE_MS) seen.delete(k);
  }, VIEW_DEDUPE_MS).unref();
  function recordView(req, share) {
    const ua = String(req.headers['user-agent'] ?? '');
    // Karttaki ilan listesinden gelen tıklama (?k=1) alıcıya gönderilen bağlantının sayacını şişirmesin
    if (req.method !== 'GET' || !ua || BOT_RE.test(ua) || 'k' in req.query) return;
    const key = createHash('sha256').update(salt).update(`${share.id}|${clientIp(req)}`).digest('base64');
    const now = Date.now();
    if (now - (seen.get(key) ?? 0) < VIEW_DEDUPE_MS) return;
    seen.set(key, now);
    countView.run(share.id);
  }

  // ---- Panel: paylaşım bağlantıları ----
  function findListing(req, res) {
    const id = Number(req.params.id);
    const listing = Number.isInteger(id) && id > 0 ? listingById.get(id) : null;
    if (!listing) { res.status(404).json({ error: 'İlan bulunamadı' }); return null; }
    if (listing.user_id !== req.user.sub && !isManager(req)) { res.status(403).json({ error: 'Bu ilanı paylaşma yetkiniz yok' }); return null; }
    return listing;
  }
  const shareView = (s) => ({
    id: s.id, token: s.token, path: `/p/${s.token}`, note: s.note, buyer_id: s.buyer_id, views: s.views, last_view_at: s.last_view_at,
    created_at: s.created_at, expires_at: s.expires_at, expired: !!s.expired, show_price: !!s.show_price, user_id: s.user_id, user_name: s.user_name ?? null,
  });

  app.get('/api/listings/:id/shares', auth, (req, res) => {
    const listing = findListing(req, res);
    if (!listing) return;
    res.json(sharesOfListing.all(listing.id).map(shareView));
  });

  app.post('/api/listings/:id/shares', auth, (req, res) => {
    const listing = findListing(req, res);
    if (!listing) return;
    if (!listing.active) return res.status(409).json({ error: 'Yayından kalkmış ilan paylaşılamaz' });
    const body = req.body ?? {};
    let days = null;
    if (body.expires_days != null && body.expires_days !== '') {
      days = Number(body.expires_days);
      if (!Number.isInteger(days) || days < 1 || days > EXPIRY_MAX_DAYS) return res.status(400).json({ error: `Geçerlilik süresi 1-${EXPIRY_MAX_DAYS} gün olmalı` });
    }
    let buyerId = null;
    if (body.buyer_id != null && body.buyer_id !== '') {
      const buyer = buyerById.get(Number(body.buyer_id) || 0);
      if (!buyer || (buyer.owner_id !== req.user.sub && !isManager(req))) return res.status(400).json({ error: 'Alıcı bulunamadı' });
      buyerId = buyer.id;
    }
    if (liveCount.get(listing.id).n >= ACTIVE_SHARE_LIMIT) {
      return res.status(409).json({ error: `Bu ilan için en çok ${ACTIVE_SHARE_LIMIT} açık bağlantı olabilir. Kullanmadıklarınızı kaldırın.` });
    }
    const note = cleanText(body.note, NOTE_MAX) || null;
    const showPrice = body.show_price === undefined ? 1 : body.show_price ? 1 : 0;
    const { lastInsertRowid } = insertShare.run(newToken(), listing.id, req.user.sub, buyerId, note, showPrice, days, days);
    res.status(201).json(shareView(sharesOfListing.all(listing.id).find((s) => s.id === Number(lastInsertRowid))));
  });

  app.delete('/api/shares/:id', auth, (req, res) => {
    const id = Number(req.params.id);
    const share = Number.isInteger(id) && id > 0 ? shareById.get(id) : null;
    if (!share) return res.status(404).json({ error: 'Bağlantı bulunamadı' });
    const listing = listingById.get(share.listing_id);
    if (share.user_id !== req.user.sub && listing?.user_id !== req.user.sub && !isManager(req)) {
      return res.status(403).json({ error: 'Bu bağlantıyı kaldırma yetkiniz yok' });
    }
    revokeShare.run(share.id);
    res.json({ ok: true });
  });

  // ---- Girişsiz ilan sayfası ----
  // Fotoğraf adresleri imzalı ve sürelidir (en az 12 saat geçerli, bkz. media.js). Sayfa "no-store" gönderildiği için
  // her açılışta taze adres üretilir; açık kalan sekmede de fotoğraflar en az 12 saat çalışır.
  app.get('/p/:token', limit, (req, res) => {
    const share = TOKEN_RE.test(req.params.token) ? shareByToken.get(req.params.token) : null;
    const l = share ? listingById.get(share.listing_id) : null;
    if (!l) return notFoundPage(res);
    const c = consultant(share.user_id) ?? consultant(l.user_id);
    const waText = `Merhaba, "${l.title}" ilanı hakkında bilgi almak istiyorum.`;

    if (!l.active) {
      return sendPage(res, page({
        title: 'Bu ilan yayından kalktı',
        body: `<div class="card"><h1>Bu ilan yayından kalktı</h1><p class="muted">Aradığınız ilan artık yayında değil. Benzer ilanlar için danışmanımıza ulaşabilirsiniz.</p></div>
${consultantCard(c, 'Merhaba, benzer ilanlar hakkında bilgi almak istiyorum.', { heading: 'İletişim' })}`,
      }), 410);
    }
    recordView(req, share);

    const photos = photosOf.all(l.id, PAGE_PHOTO_LIMIT).filter((p) => media.exists(PHOTO_KIND, p.file));
    const full = (p) => esc(media.url(PHOTO_KIND, p.file));
    const small = (p) => esc(media.url(PHOTO_KIND, media.exists(PHOTO_KIND, thumbOf(p.file)) ? thumbOf(p.file) : p.file));
    const place = [l.neighborhood, l.district].filter(Boolean).join(', ');
    const gallery = photos.length
      ? `<a href="${full(photos[0])}" target="_blank" rel="noopener"><img class="hero" src="${full(photos[0])}" alt="${esc(l.title)}"></a>${photos.length > 1
        ? `<div class="grid" style="margin-top:8px">${photos.slice(1).map((p, i) => `<a href="${full(p)}" target="_blank" rel="noopener"><img src="${small(p)}" alt="${esc(`${l.title} fotoğraf ${i + 2}`)}" loading="lazy"></a>`).join('')}</div>` : ''}`
      : '';
    const description = cleanText(l.description, 5000, { multiline: true });
    sendPage(res, page({
      title: l.title,
      description: [DEAL_LABELS[l.deal], l.rooms, place].filter(Boolean).join(' · '),
      body: `${gallery}
<div class="card"><h1>${esc(l.title)}</h1>${place ? `<div class="muted">${esc(place)}</div>` : ''}
<div class="price" style="margin-top:8px">${esc(priceText(l, share.show_price))}</div><div class="chips">${chips(l)}</div></div>
${description ? `<div class="card"><h2>Açıklama</h2><div style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(description)}</div></div>` : ''}
${consultantCard(c, waText)}`,
    }));
  });

  // ---- Panel: kartvizit ayarları ----
  function suggestSlug(user) {
    let base = slugify(user.name);
    if (base.length < 3) base = `danisman-${user.id}`;
    for (let i = 1; i < 500; i += 1) {
      const candidate = i === 1 ? base : `${base.slice(0, 36)}-${i}`;
      const owner = slugOwner.get(candidate);
      if (!owner || owner.id === user.id) return candidate;
    }
    return `danisman-${user.id}`;
  }
  async function cardView(req, user) {
    const c = consultant(user.id);
    const path = user.card_slug ? `/k/${user.card_slug}` : null;
    const url = path ? baseUrl(req) + path : null;
    return {
      enabled: !!user.card_enabled, slug: user.card_slug ?? '', suggested_slug: user.card_slug || suggestSlug(user),
      title: user.card_title ?? '', bio: user.card_bio ?? '', whatsapp: user.card_whatsapp ?? '',
      photo_url: c?.photo || null, name: user.name, default_title: user.title || 'Gayrimenkul Danışmanı',
      line: c?.line ? prettyPhone(c.line) : null, path, url,
      qr_svg: user.card_enabled && url ? await qrSvg(url) : null,
    };
  }
  const freshUser = (req) => q.userById.get(req.user.sub);

  app.get('/api/me/card', auth, async (req, res) => {
    const user = freshUser(req);
    if (!user) return res.status(401).json({ error: 'Oturum geçersiz' });
    res.json(await cardView(req, user));
  });

  app.put('/api/me/card', auth, async (req, res) => {
    const user = freshUser(req);
    if (!user) return res.status(401).json({ error: 'Oturum geçersiz' });
    const body = req.body ?? {};
    const next = { enabled: user.card_enabled ? 1 : 0, slug: user.card_slug, title: user.card_title, bio: user.card_bio, whatsapp: user.card_whatsapp };
    if ('enabled' in body) {
      // Yalnızca açık/kapalı kabul edilir: "false" gibi bir metin kartı yanlışlıkla yayına almasın
      if (body.enabled !== true && body.enabled !== false && body.enabled !== 1 && body.enabled !== 0) {
        return res.status(400).json({ error: 'Kartın açık mı kapalı mı olacağı anlaşılamadı' });
      }
      next.enabled = body.enabled ? 1 : 0;
    }
    if ('slug' in body) {
      const slug = String(body.slug ?? '').trim().toLowerCase();
      if (slug && !SLUG_RE.test(slug)) return res.status(400).json({ error: 'Kart adresi 3-40 karakter olmalı; yalnızca küçük harf, rakam ve tire kullanın' });
      next.slug = slug || null;
    }
    if ('title' in body) {
      if (String(body.title ?? '').trim().length > TITLE_MAX) return res.status(400).json({ error: `Unvan en çok ${TITLE_MAX} karakter olabilir` });
      next.title = cleanText(body.title, TITLE_MAX) || null;
    }
    if ('bio' in body) {
      const bio = cleanText(body.bio, BIO_MAX + 1, { multiline: true });
      if (bio.length > BIO_MAX) return res.status(400).json({ error: `Tanıtım yazısı en çok ${BIO_MAX} karakter olabilir` });
      next.bio = bio || null;
    }
    if ('whatsapp' in body) {
      const raw = String(body.whatsapp ?? '').trim();
      const wa = raw ? normalizePhone(raw) : '';
      if (raw && !/^\+\d{10,15}$/.test(wa)) return res.status(400).json({ error: 'WhatsApp numarası 05XX XXX XX XX biçiminde olmalı' });
      next.whatsapp = wa || null;
    }
    // Kart açılırken adres boşsa isimden üretilir
    if (next.enabled && !next.slug) next.slug = suggestSlug(user);
    if (next.slug) {
      const owner = slugOwner.get(next.slug);
      if (owner && owner.id !== user.id) return res.status(409).json({ error: 'Bu kart adresi başka bir danışmanda. Başka bir adres deneyin.' });
    }
    try {
      db.prepare('UPDATE users SET card_enabled = ?, card_slug = ?, card_title = ?, card_bio = ?, card_whatsapp = ? WHERE id = ?')
        .run(next.enabled, next.slug, next.title, next.bio, next.whatsapp, user.id);
    } catch (err) {
      if (/UNIQUE/i.test(err.message)) return res.status(409).json({ error: 'Bu kart adresi başka bir danışmanda. Başka bir adres deneyin.' });
      throw err;
    }
    res.json(await cardView(req, freshUser(req)));
  });

  app.post('/api/me/card/photo', auth, async (req, res) => {
    const user = freshUser(req);
    if (!user) return res.status(401).json({ error: 'Oturum geçersiz' });
    const buf = jpegFromBase64(req.body?.image, CARD_PHOTO_MAX_BYTES);
    if (!buf) return res.status(400).json({ error: 'Fotoğraf JPEG olmalı ve 1,4 MB\'ı geçmemeli' });
    const file = `${media.newName()}.jpg`;
    media.save(CARD_KIND, file, buf);
    db.prepare('UPDATE users SET card_photo = ? WHERE id = ?').run(file, user.id);
    if (user.card_photo) media.remove(CARD_KIND, user.card_photo);
    res.status(201).json(await cardView(req, freshUser(req)));
  });

  app.delete('/api/me/card/photo', auth, async (req, res) => {
    const user = freshUser(req);
    if (!user) return res.status(401).json({ error: 'Oturum geçersiz' });
    db.prepare('UPDATE users SET card_photo = NULL WHERE id = ?').run(user.id);
    if (user.card_photo) media.remove(CARD_KIND, user.card_photo);
    res.json(await cardView(req, freshUser(req)));
  });

  // ---- Girişsiz kartvizit ----
  const cardUser = (slug) => {
    const u = SLUG_RE.test(String(slug)) ? userBySlug.get(slug) : null;
    return u && u.status !== 'pending' ? u : null;
  };

  // "Rehbere ekle": vCard 3.0. Telefon olarak yalnızca şirket hattı yazılır
  app.get('/k/:slug.vcf', limit, (req, res) => {
    const u = cardUser(req.params.slug);
    const c = u && consultant(u.id);
    if (!c) return notFoundPage(res);
    const parts = c.name.trim().split(/\s+/);
    const family = parts.length > 1 ? parts.pop() : '';
    const lines = [
      ['BEGIN', 'VCARD'], ['VERSION', '3.0'],
      ['N', `${vEsc(family)};${vEsc(parts.join(' '))};;;`],
      ['FN', vEsc(c.name)],
      ['ORG', vEsc(OFFICE_NAME)],
      ['TITLE', vEsc(c.title)],
      c.line && ['TEL;TYPE=WORK,VOICE', c.line.replace(/[^+\d]/g, '')],
      ['URL', vEsc(`${baseUrl(req)}/k/${u.card_slug}`)],
      ['END', 'VCARD'],
    ].filter(Boolean);
    res.set({
      'content-type': 'text/vcard; charset=utf-8', 'content-disposition': `attachment; filename="${u.card_slug}.vcf"`,
      'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    }).send(vcard(lines));
  });

  app.get('/k/:slug', limit, async (req, res) => {
    const u = cardUser(req.params.slug);
    const c = u && consultant(u.id);
    if (!c) return notFoundPage(res);
    const url = `${baseUrl(req)}/k/${u.card_slug}`;
    const listings = cardListings.all(u.id, CARD_LISTING_LIMIT);
    const listingHtml = listings.map((l) => {
      const cover = l.cover && media.exists(PHOTO_KIND, thumbOf(l.cover)) ? media.url(PHOTO_KIND, thumbOf(l.cover)) : '';
      const sub = [DEAL_LABELS[l.deal], l.rooms, l.area ? `${Number(l.area).toLocaleString('tr-TR')} m²` : '', l.neighborhood, l.district].filter(Boolean).join(' · ');
      return `<a href="${esc(`/p/${l.token}?k=1`)}" style="display:block;text-decoration:none;color:inherit">${cover ? `<img src="${esc(cover)}" alt="${esc(l.title)}" loading="lazy">` : ''}
<div style="margin-top:6px;font-weight:700;overflow-wrap:anywhere">${esc(l.title)}</div><div class="muted" style="font-size:13px">${esc(sub)}</div><div style="font-weight:700;color:#24315d">${esc(priceText(l, l.show_price))}</div></a>`;
    }).join('');
    sendPage(res, page({
      title: `${c.name} · ${OFFICE_NAME}`,
      description: `${c.title} · ${OFFICE_NAME}`,
      body: `<div class="card"><div class="row">${avatar(c, 96)}<div><h1>${esc(c.name)}</h1><div class="muted">${esc(c.title)}</div><div class="muted">${esc(OFFICE_NAME)}</div></div></div>
${c.bio ? `<p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(c.bio)}</p>` : ''}
<div class="btns">${contactButtons(c, 'Merhaba, bilgi almak istiyorum.')}<a class="btn" href="${esc(`/k/${u.card_slug}.vcf`)}">Rehbere ekle</a></div></div>
${listings.length ? `<div class="card"><h2>İlanlarım</h2><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px">${listingHtml}</div></div>` : ''}
<div class="card"><h2>Kartı paylaşın</h2><div class="row"><div class="qr">${await qrSvg(url)}</div><div class="muted" style="flex:1;min-width:180px;overflow-wrap:anywhere">Telefonun kamerasıyla kare kodu okutarak bu kartı açabilirsiniz.<br>${esc(url)}</div></div></div>`,
    }));
  });
}
