// Excel'den ilan aktarma / Excel'e alma.
// Dosyayı tarayıcı okur (xlsx/csv) ve satırları JSON olarak gönderir; burada her satır normal ilan
// kaydıyla aynı kurallardan geçer (ctx.listingBody). Aynı ilan no varsa güncellenir, yoksa eklenir.
const MAX_ROWS = 200;
const MAX_PRICE = 1e12;
const MAX_AREA = 1e8;
const FIELDS = ['ref', 'title', 'category', 'deal', 'price', 'district', 'neighborhood', 'rooms', 'area', 'published_at', 'active', 'url', 'description'];
// Değişiklik var mı diye bakılan alanlar (ilan sahibi dahil)
const COMPARED = [...FIELDS, 'user_id'];

// "İş Yeri" → "isyeri": büyük/küçük harf, Türkçe harf ve boşluk farkını yok sayar
export const fold = (s) => String(s ?? '').replaceAll('İ', 'i').replaceAll('I', 'i').replaceAll('ı', 'i').toLowerCase()
  .normalize('NFKD').replace(/[^a-z0-9]/g, '');
const lowerTr = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');

// Etiket tabloları kalıtsız nesnedir: "constructor" gibi bir hücre değeri Object.prototype'tan karşılık bulmasın
const table = (o) => Object.assign(Object.create(null), o);
const CATEGORY = table({
  konut: 'konut', daire: 'konut', villa: 'konut', rezidans: 'konut', mustakil: 'konut', mustakilev: 'konut', yazlik: 'konut',
  ticari: 'ticari', isyeri: 'ticari', dukkan: 'ticari', ofis: 'ticari', buro: 'ticari', depo: 'ticari', magaza: 'ticari', plaza: 'ticari',
  arazi: 'arazi', arsa: 'arazi', tarla: 'arazi', bahce: 'arazi', bag: 'arazi',
});
const DEAL = table({ satilik: 'satilik', satis: 'satilik', kiralik: 'kiralik', kira: 'kiralik' });
const ACTIVE = table({
  aktif: 1, yayinda: 1, acik: 1, evet: 1, var: 1, true: 1, 1: 1,
  pasif: 0, kapali: 0, yayindadegil: 0, hayir: 0, yok: 0, false: 0, 0: 0, satildi: 0, kiralandi: 0, cekildi: 0, yayindancekildi: 0,
});

const empty = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

// "1.250.000", "1.250.000,50", "1250000.5", "3,2", "1 250 000 ₺" → sayı; anlaşılmazsa NaN
// Tek virgül + tam üç hane ("25,000", "1,250") iki türlü okunabilir: İngilizce yazımda bin ayırıcı, Türkçe yazımda ondalık.
// commaThousands verilirse binlik sayılır (fiyatta üç ondalık hane olmaz); verilmezse tahmin edilmez, NaN döner
export function parseNumber(v, { commaThousands = false } = {}) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;
  let s = v.replace(/[\s ]/g, '').replace(/(₺|tl|try|m²|m2)$/i, '').replace(/^₺/, '');
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', ''); // sonda duran ondalık ayırıcıdır
  else if (/^[+-]?[1-9]\d{0,2},\d{3}$/.test(s)) { if (!commaThousands) return NaN; s = s.replace(',', ''); } // 25,000
  else if (comma >= 0) s = /^[+-]?\d{1,3}(,\d{3}){2,}$/.test(s) ? s.replaceAll(',', '') : s.replace(',', '.'); // 1,250,000 ya da 3,5
  else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replaceAll('.', ''); // 1.250.000
  return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

const pad = (n) => String(n).padStart(2, '0');
// Tarih hücresi → Türkiye günü "YYYY-MM-DD"; anlaşılmazsa null
// Kabul edilenler: 05.01.2026, 5/1/2026, 2026-01-05, 2026-01-05 14:30:00 (UTC), Excel gün sayısı (46027)
export function parseDay(v) {
  if (typeof v === 'number' || (typeof v === 'string' && /^\d{5}(\.\d+)?$/.test(v.trim()))) {
    const n = Number(v);
    if (!(n > 20000 && n < 80000)) return null;
    return new Date(Math.round((n - 25569) * 86400e3)).toISOString().slice(0, 10);
  }
  const s = String(v ?? '').trim();
  let m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(s);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return s;
  // Tam zaman (UTC) verilmişse Türkiye gününe çevrilir
  m = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?Z?$/.exec(s);
  if (m) {
    const t = new Date(`${s.replace(' ', 'T').replace(/Z$/, '')}Z`).getTime();
    return Number.isFinite(t) ? new Date(t + 3 * 3600e3).toISOString().slice(0, 10) : null;
  }
  return null;
}
// Türkiye günü → o günün gece yarısı, UTC yazımıyla (panel de yayın tarihini böyle saklar)
const trDayToUtc = (day) => {
  const t = new Date(`${day}T00:00:00+03:00`);
  return Number.isNaN(t.getTime()) || new Date(t.getTime() + 3 * 3600e3).toISOString().slice(0, 10) !== day ? null : t.toISOString().slice(0, 19).replace('T', ' ');
};
const trDayOfUtc = (sqlUtc) => {
  const t = new Date(`${String(sqlUtc).length <= 10 ? `${sqlUtc} 00:00:00` : sqlUtc}Z`.replace(' ', 'T')).getTime();
  return Number.isFinite(t) ? new Date(t + 3 * 3600e3).toISOString().slice(0, 10) : null;
};

export function register(app, ctx) {
  const { db, auth, MANAGER_ROLES, LISTING_VIEW, listingById, listingBody, logListingPrice } = ctx;

  const byRef = db.prepare(`${LISTING_VIEW} WHERE l.ref = ? ORDER BY l.active DESC, l.id DESC`);
  const users = db.prepare('SELECT id, name, email FROM users');
  const insert = db.prepare(`INSERT INTO listings (ref, title, category, district, price, url, user_id, active, deal, rooms, area, neighborhood, published_at, description, closed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? THEN NULL ELSE datetime('now') END)`);
  const update = db.prepare(`UPDATE listings SET ref = ?, title = ?, category = ?, district = ?, price = ?, url = ?, user_id = ?, active = ?,
    deal = ?, rooms = ?, area = ?, neighborhood = ?, published_at = ?, description = ? WHERE id = ?`);
  const markClosed = db.prepare("UPDATE listings SET closed_at = COALESCE(closed_at, datetime('now')) WHERE id = ?");
  const markOpen = db.prepare('UPDATE listings SET closed_at = NULL, close_reason = NULL WHERE id = ?');

  // Satırı ilan gövdesine çevirir: boş hücreler atlanır (güncellemede eski değer kalır), etiketler ve sayılar çözülür
  function cleanRow(raw) {
    const body = {};
    for (const k of FIELDS) if (!empty(raw[k])) body[k] = raw[k];
    if ('ref' in body) {
      if (typeof body.ref === 'number' && Number.isFinite(body.ref)) body.ref = String(body.ref);
      if (typeof body.ref !== 'string') return { error: 'İlan no okunamadı' };
      body.ref = body.ref.trim();
      if (body.ref.length > 40) return { error: 'İlan no en çok 40 karakter olabilir' };
    }
    for (const k of ['title', 'district', 'neighborhood', 'url', 'description', 'rooms']) {
      if (!(k in body)) continue;
      if (typeof body[k] === 'number') body[k] = String(body[k]);
      if (typeof body[k] !== 'string') return { error: 'Hücrelerde yalnızca yazı ya da sayı olabilir' };
    }
    if ('category' in body) {
      const c = CATEGORY[fold(body.category)];
      if (!c) return { error: `İlan türü Konut, Ticari ya da Arazi olmalı ("${String(body.category).slice(0, 30)}" anlaşılamadı)` };
      body.category = c;
    }
    if ('deal' in body) {
      const d = DEAL[fold(body.deal)];
      if (!d) return { error: `İşlem Satılık ya da Kiralık olmalı ("${String(body.deal).slice(0, 30)}" anlaşılamadı)` };
      body.deal = d;
    }
    if ('active' in body) {
      const a = typeof body.active === 'boolean' ? Number(body.active) : ACTIVE[fold(body.active)];
      if (a === undefined) return { error: `Durum Aktif ya da Pasif olmalı ("${String(body.active).slice(0, 30)}" anlaşılamadı)` };
      body.active = a;
    }
    if ('price' in body) {
      const n = parseNumber(body.price, { commaThousands: true });
      if (!(n >= 0) || n > MAX_PRICE) return { error: `Fiyat anlaşılamadı ("${String(body.price).slice(0, 30)}"); yalnızca sayı yazın, örn. 1.250.000` };
      body.price = n;
    }
    if ('area' in body) {
      const n = parseNumber(body.area);
      if (!(n > 0) || n > MAX_AREA || Math.round(n) < 1) return { error: `m² anlaşılamadı ("${String(body.area).slice(0, 30)}"); yalnızca sayı yazın, örn. 120 ya da 1250` };
      body.area = n;
    }
    if ('published_at' in body) {
      const day = typeof body.published_at === 'string' || typeof body.published_at === 'number' ? parseDay(body.published_at) : null;
      const utc = day && trDayToUtc(day);
      if (!utc) return { error: `İlan tarihi anlaşılamadı ("${String(body.published_at).slice(0, 30)}"); gün.ay.yıl yazın, örn. 05.01.2026` };
      body.published_at = utc;
      body.publishedDay = day;
    }
    return { body };
  }

  // "Danışman" sütunu: e-posta ya da ad. Bulunamazsa / birden fazla kişi çıkarsa hata döner
  // Ad birden fazla kişide varsa ve ilanın şimdiki sahibi onlardan biriyse sahip değişmez (dışa alınan dosya geri aktarılabilsin)
  function findOwner(text, all, currentId) {
    const raw = String(text).trim();
    if (raw.includes('@')) {
      const hit = all.filter((u) => u.email.toLowerCase() === raw.toLowerCase());
      return hit.length === 1 ? { id: hit[0].id } : { error: `"${raw.slice(0, 60)}" e-postalı bir danışman bulunamadı` };
    }
    let hit = all.filter((u) => lowerTr(u.name) === lowerTr(raw));
    if (!hit.length) hit = all.filter((u) => fold(u.name) === fold(raw));
    if (!hit.length) return { error: `"${raw.slice(0, 60)}" adlı bir danışman bulunamadı; adı paneldeki gibi ya da e-postasını yazın` };
    if (hit.length > 1 && hit.some((u) => u.id === currentId)) return { id: currentId };
    if (hit.length > 1) return { error: `"${raw.slice(0, 60)}" adında birden fazla kişi var; Danışman sütununa e-postasını yazın` };
    return { id: hit[0].id };
  }

  // Tek satır: { kind: 'created' | 'updated' | 'skipped' } ya da { error }
  function importRow(raw, req, state) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'Satır okunamadı' };
    if ([...FIELDS, 'owner'].every((k) => empty(raw[k]))) return { kind: 'skipped' };
    const { body, error } = cleanRow(raw);
    if (error) return { error };
    if (!body.ref) return { error: 'İlan no boş; her satırda ilan no olmalı' };
    if (state.seen.has(body.ref)) return { error: `"${body.ref}" ilan no bu dosyada birden fazla kez geçiyor; yalnızca ilki alındı` };

    const isManager = MANAGER_ROLES.has(req.user.role);
    const matches = byRef.all(body.ref);
    const mine = matches.filter((l) => l.user_id === req.user.sub);
    const candidates = isManager ? matches : mine;
    if (!isManager && matches.length && !mine.length) {
      return { error: `"${body.ref}" ilan no başka bir danışmanın ilanında kayıtlı; yalnızca kendi ilanlarınızı güncelleyebilirsiniz` };
    }
    if (candidates.length > 1) return { error: `"${body.ref}" ilan no birden fazla ilanda kayıtlı; bu ilanı panelden düzenleyin` };
    const current = candidates[0] ?? null;

    // İlan sahibi: danışmanda hep kendisi; yöneticide sütun doluysa o kişi, boşsa yeni ilanda kendisi / eskide aynı kalır
    let userId = current ? current.user_id : req.user.sub;
    if (isManager && !empty(raw.owner)) {
      if (typeof raw.owner !== 'string') return { error: 'Danışman sütunu okunamadı' };
      const owner = findOwner(raw.owner, state.users, current?.user_id ?? null);
      if (owner.error) return { error: owner.error };
      userId = owner.id;
    }
    // Aynı gün yeniden aktarılıyorsa saklanan saat korunur (dışa alınan dosya değişiklik saymasın)
    if (current?.published_at && body.publishedDay && trDayOfUtc(current.published_at) === body.publishedDay) body.published_at = current.published_at;
    delete body.publishedDay;

    const { value: v, error: invalid } = listingBody({ ...body, user_id: userId }, current ?? {});
    if (invalid) return { error: !body.title && !current ? 'Başlık boş; yeni ilanda başlık olmalı' : !body.category && !current ? 'İlan türü boş; Konut, Ticari ya da Arazi yazın' : invalid };
    state.seen.add(v.ref);

    if (!current) {
      const { lastInsertRowid } = insert.run(v.ref, v.title, v.category, v.district, v.price, v.url, userId, v.active, v.deal, v.rooms, v.area, v.neighborhood, v.published_at, v.description, v.active);
      if (v.price !== null) logListingPrice.run(lastInsertRowid, v.price, req.user.sub);
      return { kind: 'created' };
    }
    if (COMPARED.every((k) => (v[k] ?? null) === (current[k] ?? null))) return { kind: 'skipped' };
    update.run(v.ref, v.title, v.category, v.district, v.price, v.url, v.user_id ?? null, v.active, v.deal, v.rooms, v.area, v.neighborhood, v.published_at, v.description, current.id);
    if (current.active && !v.active) markClosed.run(current.id);
    if (!current.active && v.active) markOpen.run(current.id);
    if (v.price !== null && v.price !== current.price) logListingPrice.run(current.id, v.price, req.user.sub);
    return { kind: 'updated' };
  }

  // İlanları toplu ekler/günceller. dry_run: aynı işlem yapılır, sonunda geri alınır (hiçbir şey yazılmaz)
  app.post('/api/listings/import', auth, (req, res) => {
    const rows = req.body?.rows;
    if (!Array.isArray(rows) || !rows.length) return res.status(400).json({ error: 'Aktarılacak satır yok' });
    if (rows.length > MAX_ROWS) return res.status(400).json({ error: `Bir seferde en çok ${MAX_ROWS} satır aktarılabilir` });
    // Deneme bayrağı yalnızca true/false olabilir: "true" ya da 1 gönderen biri deneme sanıp gerçek kayıt yapmasın
    if (req.body.dry_run !== undefined && typeof req.body.dry_run !== 'boolean') return res.status(400).json({ error: 'dry_run true ya da false olmalı' });
    const dryRun = req.body.dry_run === true;
    const out = { created: 0, updated: 0, skipped: 0, errors: [], dry_run: dryRun };
    const state = { seen: new Set(), users: users.all() };

    db.exec('BEGIN IMMEDIATE');
    try {
      rows.forEach((raw, i) => {
        // Satır numarası: dosyadaki sıra gönderildiyse o, yoksa listedeki sıra
        const row = Number.isInteger(raw?.row) && raw.row > 0 && raw.row < 1e7 ? raw.row : i + 1;
        db.exec('SAVEPOINT import_row');
        let result;
        try {
          result = importRow(raw, req, state);
        } catch (e) {
          console.error('İlan aktarma satırı yazılamadı:', e.message);
          result = { error: 'Bu satır kaydedilemedi' };
        }
        if (result.error) db.exec('ROLLBACK TO import_row');
        db.exec('RELEASE import_row');
        if (result.error) out.errors.push({ row, message: result.error });
        else out[result.kind] += 1;
      });
      db.exec(dryRun ? 'ROLLBACK' : 'COMMIT');
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* zaten kapanmış */ }
      throw e;
    }
    res.json(out);
  });

  // Excel'e alma: tarayıcı bu satırlardan xlsx üretir. Yönetici bütün ilanları, danışman yalnızca kendi ilanlarını alır
  // (dosya yeniden aktarıldığında herkes yalnızca değiştirebileceği ilanları görsün)
  app.get('/api/listings/export', auth, (req, res) => {
    const isManager = MANAGER_ROLES.has(req.user.role);
    const mineOnly = !isManager || req.query.scope === 'mine';
    const rows = db.prepare(`${LISTING_VIEW} WHERE (? OR l.user_id = ?) AND (? OR l.active = 1) ORDER BY l.active DESC, l.id DESC`)
      .all(mineOnly ? 0 : 1, req.user.sub, req.query.status === 'aktif' ? 0 : 1);
    res.json({
      rows: rows.map((l) => ({
        ref: l.ref, title: l.title, category: l.category, deal: l.deal ?? 'satilik', price: l.price, district: l.district,
        neighborhood: l.neighborhood, rooms: l.rooms, area: l.area, published_at: l.published_at, active: l.active ? 1 : 0,
        owner: l.user_name ?? null, url: l.url, description: l.description,
      })),
    });
  });
}
