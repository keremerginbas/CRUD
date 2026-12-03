// Günüm: danışmanın bugün önce yapması gereken işler (cevapsızlar, geri aramalar, randevular, alıcı takipleri, eskiyen ilanlar).
// Yalnızca panelin kendi verisinden hesaplanır.
import { trDay, TR_DATE } from './index.js';

const KEY_RE = /^(call|cb|appt|buyer|listing):\d{1,12}$/;
// Puanlar bilerek basit: büyük olan listede üstte çıkar
const SCORE = { overdue: 95, appointment: 90, missed: 85, missedPerDay: 5, callback: 75, buyer: 65, listing: 50 };
const CONNECTED = "('completed','answered')";

const pad = (n) => String(n).padStart(2, '0');
// UTC "YYYY-MM-DD HH:MM:SS" → Türkiye saatine kaydırılmış Date (UTC alanları Türkiye saatini verir)
// Okunamayan bir tarih gelirse null döner; tek bozuk kayıt bütün sayfayı düşürmesin
const trTime = (sqlUtc) => {
  const ms = Date.parse(`${String(sqlUtc ?? '').trim().replace(' ', 'T')}Z`);
  return Number.isNaN(ms) ? null : new Date(ms + 3 * 3600e3);
};
// Türkiye gününe göre kaç gün önce (gelecekse eksi); tarih okunamıyorsa null
const daysAgo = (sqlUtc, today) => { const d = trTime(sqlUtc); return d && daysBetween(d.toISOString().slice(0, 10), today); };
const daysBetween = (dayA, dayB) => Math.round((Date.parse(dayB) - Date.parse(dayA)) / 86400e3);
// Saate gelen ek: 14:20'de, 14:30'da, 15:00'te
const UNIT = ['', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'];
const TEN = ['', 'da', 'de', 'da', 'ta', 'de'];
const suffixOf = (n) => (n % 10 ? UNIT[n % 10] : TEN[n / 10] || 'da');
const clock = (d) => { const h = d.getUTCHours(), m = d.getUTCMinutes(); return `${pad(h)}:${pad(m)}'${m ? suffixOf(m) : suffixOf(h)}`; };
// "Bugün 14:20'de", "Dün 09:05'te", "3 gün önce 11:00'de"
function when(sqlUtc, today) {
  const d = trTime(sqlUtc);
  if (!d) return '';
  const diff = daysBetween(d.toISOString().slice(0, 10), today);
  const day = diff === 0 ? 'Bugün' : diff === 1 ? 'Dün' : diff === -1 ? 'Yarın' : diff > 0 ? `${diff} gün önce` : `${-diff} gün sonra`;
  return `${day} ${clock(d)}`;
}
const price = (p) => (p == null ? null : `${Number(p).toLocaleString('tr-TR')} ₺`);
const join = (...parts) => parts.filter(Boolean).join(' · ');

export function register(app, { db, q, auth, MANAGER_ROLES }) {
  const sql = {
    missed: db.prepare(`SELECT c.id, c.customer_phone, c.contact_id, c.started_at, ct.name AS contact_name, l.title AS listing_title
      FROM calls c LEFT JOIN contacts ct ON ct.id = c.contact_id LEFT JOIN listings l ON l.id = c.listing_id
      WHERE c.user_id = ? AND c.direction = 'inbound' AND c.status IN ('missed','failed') AND c.started_at >= datetime('now', '-3 days')
        AND NOT EXISTS (SELECT 1 FROM calls x WHERE x.customer_phone = c.customer_phone AND x.status IN ${CONNECTED}
          AND (x.started_at > c.started_at OR (x.started_at = c.started_at AND x.id > c.id)))
      ORDER BY c.started_at DESC, c.id DESC LIMIT 200`),
    callbacks: db.prepare(`SELECT c.id, c.customer_phone, c.contact_id, c.started_at, c.outcome_note, ct.name AS contact_name
      FROM calls c LEFT JOIN contacts ct ON ct.id = c.contact_id
      WHERE c.user_id = ? AND c.outcome = 'tekrar-ara' AND c.started_at >= datetime('now', '-14 days')
        AND NOT EXISTS (SELECT 1 FROM calls x WHERE x.customer_phone = c.customer_phone
          AND (x.started_at > c.started_at OR (x.started_at = c.started_at AND x.id > c.id)))
      ORDER BY c.started_at DESC, c.id DESC LIMIT 200`),
    appointments: db.prepare(`SELECT id, contact_id, name, phone, due_at, note, due_at < datetime('now') AS overdue
      FROM appointments WHERE user_id = ? AND status = 'open'
        AND (${TR_DATE('due_at')} = ? OR (due_at < datetime('now') AND due_at >= datetime('now', '-7 days')))
      ORDER BY due_at LIMIT 200`),
    buyers: db.prepare(`SELECT id, contact_id, name, phone, deal, category, districts, price_max, next_follow_at
      FROM buyers WHERE owner_id = ? AND status = 'aktif' AND next_follow_at IS NOT NULL AND ${TR_DATE('next_follow_at')} <= ?
      ORDER BY next_follow_at LIMIT 200`),
    // datetime() okunamayan yayın tarihini NULL yapar; o zaman ilanın eklenme tarihine bakılır
    listings: db.prepare(`SELECT l.id, l.ref, l.title, l.district, l.price, COALESCE(datetime(l.published_at), datetime(l.created_at)) AS since
      FROM listings l WHERE l.user_id = ? AND l.active = 1 AND l.closed_at IS NULL
        AND COALESCE(datetime(l.published_at), datetime(l.created_at)) <= datetime('now', '-90 days')
        AND NOT EXISTS (SELECT 1 FROM listing_prices p WHERE p.listing_id = l.id AND p.changed_at >= datetime('now', '-60 days'))
      ORDER BY since LIMIT 200`),
    callStats: db.prepare(`SELECT COUNT(*) AS calls_today, COALESCE(SUM(status IN ${CONNECTED}), 0) AS answered_today,
        COALESCE(SUM(status IN ('missed','failed')), 0) AS missed_today
      FROM calls WHERE user_id = ? AND ${TR_DATE('started_at')} = ?`),
    apptToday: db.prepare(`SELECT COUNT(*) AS n FROM appointments WHERE user_id = ? AND status != 'cancelled' AND ${TR_DATE('due_at')} = ?`),
    done: db.prepare('SELECT item_key FROM today_done WHERE user_id = ? AND day = ?'),
    markDone: db.prepare('INSERT OR IGNORE INTO today_done (user_id, day, item_key) VALUES (?, ?, ?)'),
    unmarkDone: db.prepare('DELETE FROM today_done WHERE user_id = ? AND day = ? AND item_key = ?'),
    // Eski günlerin işaretleri birikmesin
    cleanup: db.prepare("DELETE FROM today_done WHERE user_id = ? AND day < date(?, '-30 days')"),
  };

  const item = (key, kind, score, fields) => ({
    key, kind, title: '', subtitle: '', reason: '', phone: null, contact_id: null, call_id: null,
    appointment_id: null, buyer_id: null, listing_id: null, score, done: false, ...fields,
  });

  function buildItems(userId, today) {
    const items = [];
    const seenPhones = new Set(); // aynı müşteri hem cevapsız hem geri arama olarak iki kez çıkmasın
    for (const c of sql.missed.all(userId)) {
      if (seenPhones.has(c.customer_phone)) continue;
      seenPhones.add(c.customer_phone);
      const age = Math.max(0, daysAgo(c.started_at, today) ?? 0);
      items.push(item(`call:${c.id}`, 'missed', SCORE.missed - SCORE.missedPerDay * age, {
        title: c.contact_name ?? c.customer_phone,
        subtitle: join(c.contact_name ? c.customer_phone : 'Kayıtlı olmayan numara', c.listing_title),
        reason: `${when(c.started_at, today)} aradı, ulaşamadı`.trim(),
        phone: c.customer_phone, contact_id: c.contact_id, call_id: c.id,
      }));
    }
    for (const c of sql.callbacks.all(userId)) {
      if (seenPhones.has(c.customer_phone)) continue;
      seenPhones.add(c.customer_phone);
      items.push(item(`cb:${c.id}`, 'callback', SCORE.callback, {
        title: c.contact_name ?? c.customer_phone,
        subtitle: join(c.contact_name ? c.customer_phone : null, c.outcome_note) || 'Not yazılmamış',
        reason: `${when(c.started_at, today)} görüşüldü, "tekrar aranacak" dendi`.trim(),
        phone: c.customer_phone, contact_id: c.contact_id, call_id: c.id,
      }));
    }
    for (const a of sql.appointments.all(userId, today)) {
      items.push(item(`appt:${a.id}`, 'appointment', a.overdue ? SCORE.overdue : SCORE.appointment, {
        title: a.name, subtitle: join(a.phone, a.note),
        reason: (a.overdue ? `Randevu saati geçti (${when(a.due_at, today)})` : `Randevu ${when(a.due_at, today).replace(/^./, (c) => c.toLocaleLowerCase('tr-TR'))}`).replace(' ()', '').trim(),
        phone: a.phone, contact_id: a.contact_id, appointment_id: a.id,
      }));
    }
    for (const b of sql.buyers.all(userId, today)) {
      const late = daysAgo(b.next_follow_at, today) ?? 0;
      items.push(item(`buyer:${b.id}`, 'buyer', SCORE.buyer, {
        title: b.name,
        subtitle: join(b.deal === 'kiralik' ? 'Kiralık arıyor' : 'Satılık arıyor', b.category, b.districts, b.price_max != null && `en çok ${price(b.price_max)}`),
        reason: late > 0 ? `Alıcı takibi ${late} gün gecikti` : 'Alıcı takibi bugün',
        phone: b.phone, contact_id: b.contact_id, buyer_id: b.id,
      }));
    }
    for (const l of sql.listings.all(userId)) {
      const days = Math.max(90, daysAgo(l.since, today) ?? 90);
      items.push(item(`listing:${l.id}`, 'listing', SCORE.listing, {
        title: l.title, subtitle: join(`İlan ${l.ref}`, l.district, price(l.price)),
        reason: `${days} gündür yayında, son 60 günde fiyat değişmedi: fiyatı gözden geçir`,
        listing_id: l.id,
      }));
    }
    const done = new Set(sql.done.all(userId, today).map((r) => r.item_key));
    for (const it of items) it.done = done.has(it.key);
    return items.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  }

  // Danışman yalnızca kendi gününü görür; yönetici ?user_id ile bir danışmanın gününe bakabilir
  app.get('/api/today', auth, (req, res) => {
    let user = q.userById.get(req.user.sub);
    const wanted = req.query.user_id;
    if (wanted !== undefined && String(wanted) !== String(req.user.sub)) {
      if (!MANAGER_ROLES.has(req.user.role)) return res.status(403).json({ error: 'Başka bir danışmanın gününü yalnızca yönetici görebilir' });
      if (typeof wanted !== 'string' || !/^\d{1,12}$/.test(wanted)) return res.status(400).json({ error: 'Geçersiz kullanıcı' });
      user = q.userById.get(Number(wanted));
    }
    if (!user) return res.status(404).json({ error: 'Kullanıcı bulunamadı' });

    const day = trDay();
    const items = buildItems(user.id, day);
    const count = (kind) => items.filter((i) => i.kind === kind).length;
    res.json({
      day, user_id: user.id, name: user.name,
      kpis: {
        ...sql.callStats.get(user.id, day),
        appointments_today: sql.apptToday.get(user.id, day).n,
        callbacks_open: count('callback'), buyers_due: count('buyer'), aging_listings: count('listing'),
      },
      items,
      done_count: items.filter((i) => i.done).length,
      total_count: items.length,
    });
  });

  // İşi "tamam" işaretle / işareti kaldır (yalnızca kendi günü için)
  app.put('/api/today/done', auth, (req, res) => {
    const { key, done } = req.body ?? {};
    if (typeof key !== 'string' || !KEY_RE.test(key)) return res.status(400).json({ error: 'Geçersiz iş' });
    if (typeof done !== 'boolean') return res.status(400).json({ error: 'Tamamlandı bilgisi evet ya da hayır olmalı' });
    const day = trDay();
    if (done) {
      sql.markDone.run(req.user.sub, day, key);
      sql.cleanup.run(req.user.sub, day);
    } else sql.unmarkDone.run(req.user.sub, day, key);
    res.json({ key, done, day });
  });
}
