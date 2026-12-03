import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createApp } from '../src/app.js';
import { parseNumber, parseDay, fold } from '../src/modules/listing-io.js';

const config = { jwtSecret: 'test', timezone: 'Europe/Istanbul', pbx: { webhookSecret: 'hook', huntGroupDestination: 'queue:karsilama' } };
let base, db, tokens = {};
const uid = {};

async function call(method, path, body, { token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
}
const imp = (rows, who = 'kaan', extra = {}) => call('POST', '/api/listings/import', { rows, ...extra }, { token: tokens[who] });
const listing = (ref) => db.prepare('SELECT * FROM listings WHERE ref = ?').get(ref);
const count = () => db.prepare('SELECT COUNT(*) AS n FROM listings').get().n;
const prices = (ref) => db.prepare('SELECT price FROM listing_prices WHERE listing_id = ? ORDER BY id').all(listing(ref).id).map((p) => p.price);

before(async () => {
  db = openDb(':memory:');
  const pw = hashPassword('Sifre1234');
  const add = db.prepare('INSERT INTO users (name, role, email, password_hash, phone) VALUES (?, ?, ?, ?, ?)');
  uid.kaan = add.run('Kaan Işık', 'danisman', 'kaan@x.com', pw, '+905050000000').lastInsertRowid;
  uid.broker = add.run('BROKER', 'broker', 'broker@x.com', pw, '+905060000000').lastInsertRowid;
  uid.baska = add.run('Başka Danışman', 'danisman', 'baska@x.com', pw, '+905070000000').lastInsertRowid;

  const app = createApp({ db, provider: createMockProvider(), config, notify: async () => {} });
  const server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  server.unref();
  for (const who of ['kaan', 'broker', 'baska']) {
    tokens[who] = (await call('POST', '/api/auth/login', { email: `${who}@x.com`, password: 'Sifre1234' })).body.token;
  }
});

test('sayı, tarih ve başlık çözümleme', () => {
  assert.equal(parseNumber('1.250.000'), 1250000);
  assert.equal(parseNumber('1.250.000,50'), 1250000.5);
  assert.equal(parseNumber('1,250,000.50'), 1250000.5);
  assert.equal(parseNumber('1,250,000'), 1250000);
  assert.equal(parseNumber('3,5'), 3.5);
  assert.equal(parseNumber('1250000.5'), 1250000.5);
  assert.equal(parseNumber(' 25 000 ₺'), 25000);
  assert.equal(parseNumber('120 m²'), 120);
  assert.equal(parseNumber(42), 42);
  assert.ok(Number.isNaN(parseNumber('3+1')));
  // Tek virgül + üç hane: fiyatta binlik, başka yerde tahmin edilmez
  assert.ok(Number.isNaN(parseNumber('25,000')));
  assert.ok(Number.isNaN(parseNumber('1,250')));
  assert.equal(parseNumber('25,000', { commaThousands: true }), 25000);
  assert.equal(parseNumber('1,250', { commaThousands: true }), 1250);
  assert.equal(parseNumber('0,125', { commaThousands: true }), 0.125);
  assert.equal(parseNumber('3,5', { commaThousands: true }), 3.5);
  assert.equal(parseNumber('120,45'), 120.45);
  assert.equal(parseNumber('1,250.50'), 1250.5);
  assert.ok(Number.isNaN(parseNumber('pazarlık')));
  assert.equal(parseDay('05.01.2026'), '2026-01-05');
  assert.equal(parseDay('5/1/26'), '2026-01-05');
  assert.equal(parseDay('2026-01-05'), '2026-01-05');
  assert.equal(parseDay('2026-01-04 21:00:00'), '2026-01-05'); // UTC → Türkiye günü
  assert.equal(parseDay(46027), '2026-01-05'); // Excel gün sayısı
  assert.equal(parseDay('yarın'), null);
  assert.equal(fold('İş Yeri'), 'isyeri');
  assert.equal(fold('SATILIK'), 'satilik');
  assert.equal(fold('Kiralık'), 'kiralik');
});

test('giriş yapmadan aktarma ve dışa alma olmaz', async () => {
  assert.equal((await call('POST', '/api/listings/import', { rows: [{ ref: 'X', title: 'x', category: 'konut' }] })).status, 401);
  assert.equal((await call('GET', '/api/listings/export')).status, 401);
});

test('boş, çok uzun ya da dizi olmayan gönderi reddedilir', async () => {
  assert.equal((await imp([])).status, 400);
  assert.equal((await call('POST', '/api/listings/import', { rows: 'x' }, { token: tokens.kaan })).status, 400);
  const many = Array.from({ length: 201 }, (_, i) => ({ ref: `C-${i}`, title: 'x', category: 'konut' }));
  const res = await imp(many);
  assert.equal(res.status, 400);
  assert.match(res.body.error, /200/);
  assert.equal(count(), 0);
});

test('dry_run yalnızca true/false olabilir; başka değer kayıt yapmadan reddedilir', async () => {
  for (const bad of ['true', 'false', 1, 0, '1', null, {}, []]) {
    const res = await imp([{ ref: 'DR-1', title: 't', category: 'konut' }], 'kaan', { dry_run: bad });
    assert.equal(res.status, 400, JSON.stringify(bad));
    assert.match(res.body.error, /dry_run/);
  }
  assert.equal(count(), 0);
  const off = await imp([{ ref: 'DR-1', title: 't', category: 'konut' }], 'kaan', { dry_run: false });
  assert.deepEqual([off.status, off.body.created, off.body.dry_run], [200, 1, false]);
  db.prepare('DELETE FROM listing_prices').run();
  db.prepare("DELETE FROM listings WHERE ref = 'DR-1'").run();
  assert.equal(count(), 0);
});

test('deneme (dry_run) aynı sonucu bildirir ama hiçbir şey yazmaz', async () => {
  const rows = [
    { row: 2, ref: 'A-1', title: 'Çankaya 3+1', category: 'Konut', deal: 'Satılık', price: '1.250.000', area: '120', rooms: '3+1', district: 'Çankaya', published_at: '05.01.2026' },
    { row: 3, ref: 'A-2', title: '', category: 'konut' },
  ];
  const dry = await imp(rows, 'kaan', { dry_run: true });
  assert.equal(dry.status, 200);
  assert.deepEqual([dry.body.created, dry.body.updated, dry.body.skipped], [1, 0, 0]);
  assert.deepEqual(dry.body.errors.map((e) => e.row), [3]);
  assert.equal(count(), 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM listing_prices').get().n, 0);
});

test('yeni ilanlar eklenir; Türkçe etiket ve sayılar çözülür; hatalı satır diğerlerini engellemez', async () => {
  const res = await imp([
    { row: 2, ref: 'A-1', title: 'Çankaya 3+1', category: 'Konut', deal: 'Satılık', price: '1.250.000', area: '120,4', rooms: '3+1', district: 'Çankaya', neighborhood: 'Ayrancı', published_at: '05.01.2026', url: 'https://ornek.com/a1', description: 'Güney cephe' },
    { row: 3, ref: 'A-2', title: 'Hatalı fiyat', category: 'konut', price: 'pazarlık' },
    { row: 4, ref: 'A-3', title: 'Dükkân', category: 'İş Yeri', deal: 'KİRALIK', price: 40000, active: 'Pasif' },
    { row: 5, ref: 'A-4', title: 'Bilinmeyen tür', category: 'uzay üssü' },
    { row: 6, ref: 'A-5', title: 'Kötü bağlantı', category: 'arsa', url: 'javascript:alert(1)' },
    { row: 7, title: 'İlan no yok', category: 'konut' },
    { row: 8, ref: 'A-6', category: 'konut' },
    { row: 9, ref: 'A-7', title: 'Kötü tarih', category: 'konut', published_at: '32.13.2026' },
    { row: 10 },
    { row: 11, ref: 'A-1', title: 'Aynı no yine', category: 'konut' },
  ]);
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.created, res.body.updated, res.body.skipped], [2, 0, 1]);
  assert.deepEqual(res.body.errors.map((e) => e.row), [3, 5, 6, 7, 8, 9, 11]);
  const msg = Object.fromEntries(res.body.errors.map((e) => [e.row, e.message]));
  assert.match(msg[3], /Fiyat/);
  assert.match(msg[5], /İlan türü/);
  assert.match(msg[6], /http/);
  assert.match(msg[7], /İlan no/);
  assert.match(msg[8], /Başlık/);
  assert.match(msg[9], /tarih/);
  assert.match(msg[11], /birden fazla/);

  const a1 = listing('A-1');
  assert.equal(a1.user_id, uid.kaan);
  assert.equal(a1.category, 'konut'); assert.equal(a1.deal, 'satilik');
  assert.equal(a1.price, 1250000); assert.equal(a1.area, 120); assert.equal(a1.rooms, '3+1');
  assert.equal(a1.published_at, '2026-01-04 21:00:00'); // 5 Ocak Türkiye gece yarısı
  assert.equal(a1.active, 1); assert.equal(a1.closed_at, null);
  assert.deepEqual(prices('A-1'), [1250000]);
  const a3 = listing('A-3');
  assert.equal(a3.category, 'ticari'); assert.equal(a3.deal, 'kiralik'); assert.equal(a3.active, 0);
  assert.ok(a3.closed_at);
  assert.equal(count(), 2);
});

test('Object.prototype adları etiket sayılmaz; tek virgüllü fiyat binlik okunur, m² için sorulur', async () => {
  const res = await imp([
    { row: 2, ref: 'P-1', title: 't', category: 'konut', active: 'constructor' },
    { row: 3, ref: 'P-2', title: 't', category: 'konut', deal: 'constructor' },
    { row: 4, ref: 'P-3', title: 't', category: 'toString' },
    { row: 5, ref: 'P-4', title: 't', category: 'konut', active: '__proto__' },
    { row: 6, ref: 'P-5', title: 't', category: 'konut', deal: 'hasOwnProperty' },
    { row: 7, ref: 'P-6', title: 'Kira', category: 'konut', deal: 'kiralık', price: '25,000' },
    { row: 8, ref: 'P-7', title: 'Arsa', category: 'arsa', area: '1,250' },
  ]);
  assert.deepEqual(res.body.errors.map((e) => e.row), [2, 3, 4, 5, 6, 8]);
  const msg = Object.fromEntries(res.body.errors.map((e) => [e.row, e.message]));
  assert.match(msg[2], /Durum.*anlaşılamadı/);
  assert.match(msg[3], /İşlem.*anlaşılamadı/);
  assert.match(msg[4], /İlan türü.*anlaşılamadı/);
  assert.match(msg[5], /Durum.*anlaşılamadı/);
  assert.match(msg[6], /İşlem.*anlaşılamadı/);
  assert.match(msg[8], /m² anlaşılamadı/);
  assert.equal(res.body.created, 1);
  assert.equal(listing('P-6').price, 25000);
  assert.deepEqual(prices('P-6'), [25000]);
  db.prepare('DELETE FROM listing_prices WHERE listing_id = ?').run(listing('P-6').id);
  db.prepare("DELETE FROM listings WHERE ref = 'P-6'").run();
});

test('aynı ilan no güncellenir: fiyat geçmişe yazılır, boş hücre eski değeri silmez, değişmeyen satır atlanır', async () => {
  const same = await imp([{ ref: 'A-1', title: 'Çankaya 3+1', category: 'konut', price: 1250000, published_at: '05.01.2026' }]);
  assert.deepEqual([same.body.created, same.body.updated, same.body.skipped], [0, 0, 1]);

  const res = await imp([{ ref: 'A-1', price: '1.150.000', district: '', active: 'pasif' }]);
  assert.deepEqual([res.body.created, res.body.updated, res.body.skipped, res.body.errors.length], [0, 1, 0, 0]);
  let a1 = listing('A-1');
  assert.equal(a1.price, 1150000);
  assert.equal(a1.title, 'Çankaya 3+1');
  assert.equal(a1.district, 'Çankaya');
  assert.equal(a1.description, 'Güney cephe');
  assert.equal(a1.active, 0); assert.ok(a1.closed_at);
  assert.deepEqual(prices('A-1'), [1250000, 1150000]);

  db.prepare("UPDATE listings SET close_reason = 'cekildi' WHERE id = ?").run(a1.id);
  await imp([{ ref: 'A-1', active: 'Aktif' }]);
  a1 = listing('A-1');
  assert.equal(a1.active, 1); assert.equal(a1.closed_at, null); assert.equal(a1.close_reason, null);
  assert.equal(count(), 2);
});

test('danışman başkasının ilanını güncelleyemez; sahip sütunu danışmanda yok sayılır', async () => {
  const res = await imp([
    { row: 2, ref: 'A-1', title: 'Ele geçirildi', price: 1 },
    { row: 3, ref: 'B-1', title: 'Benim ilanım', category: 'arazi', owner: 'kaan@x.com' },
  ], 'baska');
  assert.deepEqual([res.body.created, res.body.updated], [1, 0]);
  assert.deepEqual(res.body.errors.map((e) => e.row), [2]);
  assert.match(res.body.errors[0].message, /kendi ilanlarınızı/);
  assert.equal(listing('A-1').title, 'Çankaya 3+1');
  assert.equal(listing('A-1').user_id, uid.kaan);
  assert.equal(listing('B-1').user_id, uid.baska);
  // user_id alanı gönderilse de dikkate alınmaz
  await imp([{ ref: 'B-2', title: 'Yine benim', category: 'konut', user_id: uid.kaan }], 'baska');
  assert.equal(listing('B-2').user_id, uid.baska);
});

test('yönetici sahibi e-posta ya da adla belirler; bulunamayan danışman satır hatasıdır', async () => {
  const res = await imp([
    { row: 2, ref: 'M-1', title: 'E-postayla', category: 'konut', owner: 'KAAN@x.com' },
    { row: 3, ref: 'M-2', title: 'Adla', category: 'konut', owner: 'başka danışman' },
    { row: 4, ref: 'M-3', title: 'Yok', category: 'konut', owner: 'Olmayan Kişi' },
    { row: 5, ref: 'M-4', title: 'Sahipsiz', category: 'konut' },
    { row: 6, ref: 'A-1', owner: 'baska@x.com' },
    { row: 7, ref: 'B-1', price: '2.000.000' },
  ], 'broker');
  assert.deepEqual([res.body.created, res.body.updated], [3, 2]);
  assert.deepEqual(res.body.errors.map((e) => e.row), [4]);
  assert.match(res.body.errors[0].message, /bulunamadı/);
  assert.equal(listing('M-1').user_id, uid.kaan);
  assert.equal(listing('M-2').user_id, uid.baska);
  assert.equal(listing('M-4').user_id, uid.broker);
  assert.equal(listing('A-1').user_id, uid.baska); // devredildi
  assert.equal(listing('B-1').user_id, uid.baska); // sütun boş: sahibi değişmez
  assert.equal(listing('B-1').price, 2000000);
  assert.equal(listing('M-3'), undefined);
});

test('aynı adda iki kişi varsa e-posta istenir; aynı ilan no iki ilanda varsa satır hatasıdır', async () => {
  db.prepare('INSERT INTO users (name, role, email, password_hash, phone) VALUES (?, ?, ?, ?, ?)').run('Kaan Işık', 'danisman', 'kaan2@x.com', 'x', '+905080000000');
  const res = await imp([{ ref: 'N-1', title: 'Kimin', category: 'konut', owner: 'Kaan Işık' }], 'broker');
  assert.equal(res.body.created, 0);
  assert.match(res.body.errors[0].message, /e-posta/);

  db.prepare("INSERT INTO listings (ref, title, category, user_id) VALUES ('M-1', 'İkiz', 'konut', ?)").run(uid.kaan);
  const dup = await imp([{ ref: 'M-1', price: 5 }], 'broker');
  assert.equal(dup.body.updated, 0);
  assert.match(dup.body.errors[0].message, /birden fazla ilanda/);
});

test('dışa alma: danışman yalnızca kendi ilanlarını, yönetici hepsini alır; özel bilgi çıkmaz; dosya temiz geri aktarılır', async () => {
  const mine = await call('GET', '/api/listings/export', null, { token: tokens.kaan });
  assert.equal(mine.status, 200);
  assert.ok(mine.body.rows.length > 0);
  assert.ok(mine.body.rows.every((r) => r.owner === 'Kaan Işık'));
  const all = await call('GET', '/api/listings/export', null, { token: tokens.broker });
  assert.equal(all.body.rows.length, count());
  const text = JSON.stringify(all.body);
  for (const secret of ['+9050', 'password', '@x.com', 'user_id']) assert.ok(!text.includes(secret), secret);
  assert.deepEqual(Object.keys(all.body.rows[0]).sort(), ['active', 'area', 'category', 'deal', 'description', 'district', 'neighborhood', 'owner', 'price', 'published_at', 'ref', 'rooms', 'title', 'url']);

  // Yöneticinin dışa aldığı dosya (çift kayıtlı ilan no dışında) değişiklik yapmadan geri aktarılır;
  // adaşı olan danışmanların ilanları da: ad birden fazla kişide olsa bile ilanın şimdiki sahibi korunur
  db.prepare("INSERT INTO listings (ref, title, category, user_id) SELECT 'K2-1', 'Adaşın ilanı', 'konut', id FROM users WHERE email = 'kaan2@x.com'").run();
  const full = (await call('GET', '/api/listings/export', null, { token: tokens.broker })).body.rows;
  assert.ok(full.filter((r) => r.owner === 'Kaan Işık').length >= 2);
  const before = db.prepare('SELECT * FROM listings ORDER BY id').all();
  const back = await imp(full.filter((r) => r.ref !== 'M-1'), 'broker');
  assert.deepEqual([back.body.created, back.body.updated, back.body.errors], [0, 0, []]);
  assert.deepEqual(db.prepare('SELECT * FROM listings ORDER BY id').all(), before);

  // Adaşlı satırda başka bir değişiklik de yapılabilir; sahip yerinde kalır
  const kaan2 = db.prepare("SELECT id FROM users WHERE email = 'kaan2@x.com'").get().id;
  const edit = await imp([{ ref: 'K2-1', owner: 'Kaan Işık', price: '900.000' }], 'broker');
  assert.deepEqual([edit.body.updated, edit.body.errors], [1, []]);
  assert.equal(listing('K2-1').user_id, kaan2);
  assert.equal(listing('K2-1').price, 900000);
  // Sahibi adaşlardan biri olmayan ilanı o ada devretmek hâlâ e-posta ister
  const amb = await imp([{ ref: 'B-1', owner: 'Kaan Işık' }], 'broker');
  assert.equal(amb.body.updated, 0);
  assert.match(amb.body.errors[0].message, /e-posta/);
});
