import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createApp } from '../src/app.js';

const INGEST = 'aktarim-anahtari-123';
// Görseller depoya düşmesin diye geçici klasöre yazılır
const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xre-market-'));
const baseConfig = { jwtSecret: 'test', timezone: 'Europe/Istanbul', disableJobs: true, pbx: { webhookSecret: 'hook' }, mediaDir };
let base, closedBase, db, tokens = {};

async function start(config, database) {
  const app = createApp({ db: database, provider: createMockProvider(), config, notify: async () => {} });
  const server = app.listen(0);
  server.unref();
  return `http://127.0.0.1:${server.address().port}`;
}

before(async () => {
  db = openDb(':memory:');
  const pw = hashPassword('Sifre1234');
  const add = db.prepare('INSERT INTO users (name, role, email, password_hash, phone, extension) VALUES (?, ?, ?, ?, ?, ?)');
  add.run('KAAN', 'danisman', 'kaan@x.com', pw, '+905050000000', '1001');
  add.run('BROKER', 'broker', 'broker@x.com', pw, '+905060000000', '1000');
  add.run('BAŞKA', 'danisman', 'baska@x.com', pw, '+905070000000', '1002');
  add.run('YÖNETİCİ', 'admin', 'admin@x.com', pw, '+905080000000', '1003');
  // Danışmanlar yalnızca uzmanlık bölgelerindeki ilanları görür (ayrıntılı denemeler regions.test.js'te);
  // buradaki denemeler pazarın kendisini sınadığı için iki danışmana da kullanılan bütün ilçeler atanır
  const everywhere = ['Çankaya', 'Gölbaşı', 'Sincan', 'Polatlı', 'Mamak', 'Haymana', 'Kalecik', 'Etimesgut', 'Beypazarı', 'Ulus', 'd'];
  db.prepare("UPDATE users SET regions = ? WHERE role = 'danisman'").run(JSON.stringify(everywhere.map((district) => ({ district }))));
  base = await start({ ...baseConfig, ingestToken: INGEST }, db);
  closedBase = await start({ ...baseConfig, ingestToken: '' }, openDb(':memory:'));
  after(() => fs.rmSync(mediaDir, { recursive: true, force: true }));
  for (const who of ['kaan', 'broker', 'baska', 'admin']) {
    tokens[who] = (await call('POST', '/api/auth/login', { email: `${who}@x.com`, password: 'Sifre1234' })).body.token;
  }
});

async function call(method, path, body, { token, root = base } = {}) {
  const res = await fetch(root + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
}
const ingest = (records, token = INGEST) => call('POST', '/api/ingest/listings', { records }, { token });
const get = (path, who = 'kaan') => call('GET', path, undefined, { token: tokens[who] });
const rec = (o = {}) => ({
  source: 'sahibinden', listingId: '1001', url: 'https://www.sahibinden.com/ilan/1001', title: 'Çankaya merkezde 3+1 daire',
  price: 4000000, currency: 'TL', area: 100, category: 'konut', location: { city: 'Ankara', district: 'Çankaya', neighborhood: 'Ayrancı' },
  rawDetails: { 'Bina Yaşı': '5' }, capturedAt: new Date().toISOString(), deletedAt: null, monitoring: { status: 'active' }, ...o,
});
const row = (ref, source = 'sahibinden') => db.prepare('SELECT * FROM market_listings WHERE source = ? AND source_ref = ?').get(source, ref);
const ago = (days) => new Date(Date.now() - days * 86400e3).toISOString().slice(0, 19).replace('T', ' ');
let seq = 0;
// Doğrudan tabloya ilan yazar (yaş, kaldırılma gibi durumları denemek için)
function seed(o = {}) {
  seq += 1;
  const l = { source: 'test', source_ref: `t${seq}`, title: `Deneme ${seq}`, deal: 'satilik', category: 'arazi', district: 'Gölbaşı', neighborhood: null,
    rooms: null, area: 1000, price: 1000000, status: 'aktif', first_seen_at: ago(10), removed_at: null, relisted_count: 0, ...o };
  const id = Number(db.prepare(`INSERT INTO market_listings (source, source_ref, title, deal, category, district, neighborhood, rooms, area, price,
      first_price, status, first_seen_at, removed_at, relisted_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(l.source, l.source_ref, l.title, l.deal, l.category, l.district, l.neighborhood, l.rooms, l.area, l.price, l.first_price ?? l.price,
      l.status, l.first_seen_at, l.removed_at, l.relisted_count).lastInsertRowid);
  return id;
}

test('aktarım: anahtar tanımlı değilse 503, yanlış ya da eksik anahtar 401', async () => {
  const closed = await call('GET', '/api/ingest/ping', undefined, { token: INGEST, root: closedBase });
  assert.equal(closed.status, 503);
  assert.match(closed.body.error, /INGEST_TOKEN/);
  assert.equal((await call('POST', '/api/ingest/listings', { records: [] }, { token: INGEST, root: closedBase })).status, 503);
  assert.equal((await call('GET', '/api/ingest/ping')).status, 401);
  assert.equal((await call('GET', '/api/ingest/ping', undefined, { token: 'yanlis' })).status, 401);
  assert.equal((await call('GET', '/api/ingest/ping', undefined, { token: tokens.broker })).status, 401); // kullanıcı girişi aktarım anahtarı değildir
  assert.equal((await ingest([rec()], 'yanlis')).status, 401);
  const ok = await call('GET', '/api/ingest/ping', undefined, { token: INGEST });
  assert.deepEqual(ok.body, { ok: true, app: 'XRE Software Santral' });
});

test('aktarım: yeni kayıt eklenir, alanlar eşlenir, ilk fiyat geçmişe yazılır', async () => {
  const captured = new Date(Date.now() - 3 * 86400e3).toISOString();
  const res = await ingest([rec({ capturedAt: captured })]);
  assert.deepEqual(res.body, { saved: 1, skipped: 0 });
  const l = row('1001');
  assert.equal(l.category, 'konut');
  assert.equal(l.deal, 'satilik');
  assert.equal(l.rooms, '3+1');
  assert.equal(l.currency, 'TRY');
  assert.equal(l.first_price, 4000000);
  assert.equal(l.status, 'aktif');
  assert.equal(l.first_seen_at, captured.slice(0, 19).replace('T', ' '));
  assert.deepEqual(JSON.parse(l.details), { 'Bina Yaşı': '5' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM market_prices WHERE market_id = ?').get(l.id).n, 1);
});

test('aktarım: kategori eşlemesi, kiralık ve oda sayısı tahmini, atlanan kayıtlar', async () => {
  const res = await ingest([
    rec({ listingId: '2001', category: 'arsa', title: 'İmarlı arsa' }),
    rec({ listingId: '2002', category: 'isyeri', title: 'Kiralık dükkan', url: 'https://x.com/a' }),
    rec({ listingId: '2003', category: 'belirsiz', title: 'Bir şey', url: 'https://x.com/emlak-kiralik/1' }),
    rec({ listingId: '2004', title: 'Daire', rawDetails: { 'Oda Sayısı': '2+1' }, deal: 'kiralik', sellerType: 'ofis', price: -5, area: 'abc' }),
    rec({ listingId: '2005', title: 'Daire', rooms: '4+1', sellerType: 'uydurma', price: 1234.6 }),
    rec({ listingId: '3001', category: 'arac' }),                // araç alınmaz
    rec({ listingId: '3002', source: '' }),                       // kaynak yok
    rec({ listingId: '', title: 'x' }),                           // ilan no yok
    rec({ listingId: '3004', title: '   ' }),                     // başlık yok
    rec({ listingId: '3005', url: 'javascript:alert(1)' }),       // bağlantı http değil
    rec({ listingId: '3006', source: 'Kötü Kaynak!' }),           // kaynak adı geçersiz
    rec({ listingId: '3007', category: 'ucak' }),                 // bilinmeyen kategori
    null, 'metin', 42,
  ]);
  assert.deepEqual(res.body, { saved: 5, skipped: 10 });
  assert.equal(row('2001').category, 'arazi');
  assert.equal(row('2002').category, 'ticari');
  assert.equal(row('2002').deal, 'kiralik');
  assert.equal(row('2003').category, 'diger');
  assert.equal(row('2003').deal, 'kiralik');
  const d = row('2004');
  assert.deepEqual([d.deal, d.rooms, d.seller_type, d.price, d.area, d.first_price], ['kiralik', '2+1', 'ofis', null, null, null]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM market_prices WHERE market_id = ?').get(d.id).n, 0);
  assert.deepEqual([row('2005').rooms, row('2005').seller_type, row('2005').price], ['4+1', 'bilinmiyor', 1235]);
  for (const ref of ['3001', '3002', '3004', '3005', '3006', '3007']) assert.equal(db.prepare('SELECT COUNT(*) AS n FROM market_listings WHERE source_ref = ?').get(ref).n, 0);
});

test('aktarım: sınırlar — 500 kayıttan fazlası ve liste olmayan gövde reddedilir, uzun alanlar kısaltılır', async () => {
  assert.equal((await ingest(Array.from({ length: 501 }, (_, i) => rec({ listingId: `x${i}` })))).status, 413);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM market_listings WHERE source_ref LIKE 'x%'").get().n, 0);
  assert.equal((await call('POST', '/api/ingest/listings', { records: 'x' }, { token: INGEST })).status, 400);
  assert.equal((await call('POST', '/api/ingest/listings', {}, { token: INGEST })).status, 400);
  const details = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`Özellik ${i}`.padEnd(60, 'k'), 'd'.repeat(300)]));
  await ingest([rec({ listingId: '4001', title: 'B'.repeat(400), location: { city: 'Ş'.repeat(200), district: 'Çankaya' }, rawDetails: details })]);
  const l = row('4001');
  assert.equal(l.title.length, 300);
  assert.equal(l.city.length, 80);
  const saved = Object.entries(JSON.parse(l.details));
  assert.equal(saved.length, 20);
  assert.ok(saved.every(([k, v]) => k.length <= 40 && v.length <= 200));
});

test('KVKK: satıcı adı, telefonu, açıklama ve fotoğraflar veritabanına hiç yazılmaz', async () => {
  const res = await ingest([rec({
    listingId: '5001', title: 'Sahibinden acil 3+1 ara 0532 111 22 33',
    phones: ['+905321112233', '0 (532) 111 22 33'], sellerName: 'Gizli Satıcı Bey', officeName: 'Saklı Emlak Ofisi',
    description: 'Detay için Gizli Satıcı Bey 05321112233', notes: 'özel not', photos: ['https://img.example/foto-gizli.jpg'],
    seller: { name: 'Gizli Satıcı Bey', phone: '05321112233' },
    rawDetails: { 'Bina Yaşı': '5', Telefon: '0532 111 22 33', 'İlan Sahibi': 'Gizli Satıcı Bey', 'Cep Tel': '5321112233', Cephe: 'Güney',
      'E-posta': 'gizli@ornek.com', Açıklama: 'özel not', Not: 'beni ara 0 532 111 22 33' },
  })]);
  assert.deepEqual(res.body, { saved: 1, skipped: 0 });
  const stored = row('5001');
  const text = JSON.stringify(stored) + JSON.stringify(db.prepare('SELECT * FROM market_prices WHERE market_id = ?').all(stored.id));
  for (const leak of ['Gizli', 'Saklı', '532', '111 22 33', '1112233', 'özel not', 'foto-gizli', 'ornek.com', 'beni ara']) {
    assert.ok(!text.includes(leak), `sızıntı: ${leak}`);
  }
  assert.deepEqual(JSON.parse(stored.details), { 'Bina Yaşı': '5', Cephe: 'Güney' }); // zararsız ayrıntılar kalır
  assert.equal(stored.title, 'Sahibinden acil 3+1 ara');
  const api = JSON.stringify((await get(`/api/market/${stored.id}`)).body);
  assert.ok(!api.includes('Gizli') && !api.includes('532'));
});

test('KVKK: sabit hat, e-posta ve yer adı / oda sayısına yazılmış telefon da saklanmaz', async () => {
  const res = await ingest([
    rec({ listingId: '5101', title: 'Satılık daire 0312 444 55 66 ahmet@x.com ara 0532 111 22 33 ya da +90 (216) 777 88 99, 444 1 234',
      rooms: '05321112233', location: { city: 'Ankara bilgi@emlak.com', district: 'Tel 0532 111 22 33', neighborhood: '0 312 444 55 66' },
      rawDetails: { Cephe: 'Güney 0312 444 55 66', Kat: '3', Isınma: 'sor: a@b.co' } }),
    rec({ listingId: '5102', title: '100. Yıl 1.250.000.000 TL değerinde 12.500 m² arsa', rooms: 'Stüdyo (1+0)', location: { city: 'Ankara', district: 'Çankaya', neighborhood: '100. Yıl' } }),
    rec({ listingId: '5103', title: 'Daire', rooms: 'Ahmet Bey', rawDetails: { 'Oda Sayısı': '3,5+1' } }),
    rec({ listingId: '5104', title: 'Daire', rooms: 4 }),
  ]);
  assert.deepEqual(res.body, { saved: 4, skipped: 0 });
  const l = row('5101');
  const text = JSON.stringify(l);
  for (const leak of ['312', '444', '55 66', '532', '111', '216', '777', '88 99', '234', '@', 'x.com', 'emlak.com', 'Tel']) assert.ok(!text.replace(/"(id|source_ref|url|first_seen_at|last_seen_at)":"?[^,]*/g, '').includes(leak), `sızıntı: ${leak}`);
  assert.equal(l.title, 'Satılık daire ara ya da ,');
  assert.deepEqual([l.city, l.district, l.neighborhood, l.rooms], [null, null, null, null]);
  assert.deepEqual(JSON.parse(l.details), { Kat: '3' });
  const s = (await get('/api/market/summary')).body;
  assert.ok(s.districts.every((d) => !/\d{3}/.test(d.district)));
  // fiyat ve "100. Yıl" gibi sayılı yer adları telefon sanılmaz
  const ok = row('5102');
  assert.deepEqual([ok.title, ok.neighborhood, ok.rooms], ['100. Yıl 1.250.000.000 TL değerinde 12.500 m² arsa', '100. Yıl', '1+0']);
  assert.equal(row('5103').rooms, '3.5+1');
  assert.equal(row('5104').rooms, '4');
  // elle eklemede de aynı kural
  const post = (o) => call('POST', '/api/market', { title: 'Elle daire', category: 'konut', ...o }, { token: tokens.broker });
  assert.equal((await post({ district: 'Çankaya 0532 111 22 33' })).status, 400);
  assert.equal((await post({ rooms: '05321112233' })).status, 400);
  const made = await post({ title: 'Elle daire 0312 444 55 66 a@b.com', rooms: 'stüdyo', district: 'Çankaya' });
  assert.deepEqual([made.status, made.body.title, made.body.rooms], [201, 'Elle daire', 'Stüdyo']);
});

test('aktarım: büyük harfle yazılmış KİRALIK başlığı kiralık sayılır', async () => {
  await ingest([
    rec({ listingId: '5201', title: 'KİRALIK 2+1 DAİRE', url: 'https://x.com/ilan/55' }),
    rec({ listingId: '5202', title: 'SAHİBİNDEN KIRALIK DAİRE', url: 'https://x.com/ilan/56' }),
    rec({ listingId: '5203', title: 'Daire', url: 'https://x.com/KIRALIK/57' }),
    rec({ listingId: '5204', title: 'SATILIK DAİRE', url: 'https://x.com/ilan/58' }),
    rec({ listingId: '5205', title: 'KİRALIK DAİRE', url: 'https://x.com/ilan/59', deal: 'satilik' }),  // açıkça verilen değer geçerlidir
  ]);
  assert.deepEqual(['5201', '5202', '5203', '5204', '5205'].map((r) => row(r).deal), ['kiralik', 'kiralik', 'kiralik', 'satilik', 'satilik']);
});

test('aktarım: boş ya da geçersiz deletedAt ilanı yayından kaldırmaz', async () => {
  const vals = ['', 0, false, 'yok', {}, '   '];
  const res = await ingest(vals.map((deletedAt, i) => rec({ listingId: `53${i}`, deletedAt })));
  assert.deepEqual(res.body, { saved: vals.length, skipped: 0 });
  for (let i = 0; i < vals.length; i += 1) assert.deepEqual([row(`53${i}`).status, row(`53${i}`).removed_at], ['aktif', null]);
  await ingest([rec({ listingId: '530', deletedAt: '' })]);                                    // yeniden gelince de "yeniden yayında" sayılmaz
  assert.deepEqual([row('530').status, row('530').relisted_count], ['aktif', 0]);
  await ingest([rec({ listingId: '530', deletedAt: new Date().toISOString() })]);              // geçerli tarih kaldırır
  assert.equal(row('530').status, 'pasif');
  await ingest([rec({ listingId: '531', deletedAt: '', monitoring: { status: 'removed' } })]); // durum bilgisi tek başına yeter
  assert.equal(row('531').status, 'pasif');
});

test('aktarım: fiyatsız ilana sonradan gelen fiyat ilk fiyat olur ve geçmişin ilk satırıdır; işaret üretmez', async () => {
  await ingest([rec({ listingId: '5401', price: null })]);
  const id = row('5401').id;
  const prices = () => db.prepare('SELECT price FROM market_prices WHERE market_id = ? ORDER BY id').all(id).map((p) => p.price);
  assert.deepEqual([prices(), row('5401').first_price], [[], null]);
  await ingest([rec({ listingId: '5401', price: 900000 })]);
  assert.deepEqual([prices(), row('5401').first_price], [[900000], 900000]);
  assert.deepEqual((await get(`/api/market/${id}`)).body.signals.filter((x) => x === 'dusen' || x === 'artan'), []);
  await ingest([rec({ listingId: '5401', price: 800000 })]);                                   // artık karşılaştırılacak ilk fiyat var
  assert.deepEqual(prices(), [900000, 800000]);
  assert.ok((await get(`/api/market/${id}`)).body.signals.includes('dusen'));
});

test('aktarım: aynı ilan güncellenir, fiyat değişimi geçmişe eklenir, kalkan ilan yeniden yayına girince sayılır', async () => {
  await ingest([rec({ listingId: '6001', price: 5000000 })]);
  const id = row('6001').id;
  const prices = () => db.prepare('SELECT price FROM market_prices WHERE market_id = ? ORDER BY id').all(id).map((p) => p.price);
  await ingest([rec({ listingId: '6001', price: 5000000, title: 'Yeni başlık 2+1' })]);       // fiyat aynı
  assert.deepEqual(prices(), [5000000]);
  assert.equal(row('6001').title, 'Yeni başlık 2+1');
  await ingest([rec({ listingId: '6001', price: 4500000 })]);
  await ingest([rec({ listingId: '6001', price: null })]);                                    // fiyat gelmezse eskisi kalır
  assert.deepEqual(prices(), [5000000, 4500000]);
  assert.deepEqual([row('6001').price, row('6001').first_price], [4500000, 5000000]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM market_listings WHERE source_ref = ?').get('6001').n, 1);

  const gone = new Date(Date.now() - 2 * 86400e3).toISOString();
  await ingest([rec({ listingId: '6001', price: 4500000, deletedAt: gone })]);
  assert.deepEqual([row('6001').status, row('6001').removed_at], ['pasif', gone.slice(0, 19).replace('T', ' ')]);
  await ingest([rec({ listingId: '6001', price: 4500000, monitoring: { status: 'removed' } })]); // zaten pasif: kalkış zamanı korunur
  assert.equal(row('6001').removed_at, gone.slice(0, 19).replace('T', ' '));
  assert.equal(row('6001').relisted_count, 0);
  await ingest([rec({ listingId: '6001', price: 4500000 })]);
  const back = row('6001');
  assert.deepEqual([back.status, back.removed_at, back.relisted_count], ['aktif', null, 1]);

  await ingest([rec({ listingId: '6002', monitoring: { status: 'removed' } })]);               // ilk gelişte kalkmış
  assert.equal(row('6002').status, 'pasif');
  assert.ok(row('6002').removed_at);
  // aynı istekte iki kez gelen kayıt tek satır olur
  assert.deepEqual((await ingest([rec({ listingId: '6003' }), rec({ listingId: '6003', price: 3900000 })])).body, { saved: 2, skipped: 0 });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM market_listings WHERE source_ref = ?').get('6003').n, 1);
});

test('panel uçları giriş ister; yanlış süzgeçler reddedilir', async () => {
  for (const p of ['/api/market', '/api/market/summary', '/api/market/valuation?category=konut&district=x', '/api/market/1']) {
    assert.equal((await call('GET', p)).status, 401, p);
  }
  assert.equal((await call('PUT', '/api/market/1/follow', { favorite: true })).status, 401);
  assert.equal((await call('POST', '/api/market', { title: 'x', category: 'konut' })).status, 401);
  assert.equal((await call('DELETE', '/api/market/1')).status, 401);
  for (const bad of ['category=ucak', 'deal=takas', 'status=x', 'signal=x', 'sort=id;DROP', 'seller=x', 'limit=abc', 'source=a b', 'category=a&category=b',
    `q=${'a'.repeat(101)}`]) {
    assert.equal((await get(`/api/market?${bad}`)).status, 400, bad);
  }
  assert.equal((await get('/api/market/abc')).status, 404);
  assert.equal((await get('/api/market/999999')).status, 404);
});

test('liste: hesaplanan alanlar, bölge ortalaması, süzgeçler, sıralama ve sayfalama', async () => {
  // Gölbaşı arazi: m² fiyatları 1000, 1000, 1000, 600 → ortalama 900
  const a = seed({ title: 'Tarla A', first_seen_at: ago(100) });
  seed({ title: 'Tarla B' });
  seed({ title: 'Tarla C', district: 'gölbaşı' });       // ilçe adı büyük/küçük harf farkıyla da aynı sayılır
  const cheap = seed({ title: 'Ucuz tarla', price: 600000, first_price: 800000 });
  const gone = seed({ title: 'Kalkan tarla', status: 'pasif', first_seen_at: ago(40), removed_at: ago(10) });
  const all = (await get('/api/market?category=arazi&district=G%C3%B6lba%C5%9F%C4%B1&limit=100')).body;
  assert.equal(all.total, 4);
  const c = all.rows.find((r) => r.id === cheap);
  assert.equal(c.per_m2, 600);
  assert.equal(c.district_avg_m2, 900);
  assert.equal(c.pos_pct, -33.3);
  assert.equal(c.price_delta_pct, -25);
  assert.equal(c.follow, null);
  assert.deepEqual(c.details, {});
  assert.equal(all.rows.find((r) => r.id === a).age_days, 100);

  const passive = (await get('/api/market?category=arazi&status=pasif')).body;
  assert.deepEqual(passive.rows.map((r) => [r.id, r.age_days]), [[gone, 30]]);                // yaş kalktığı güne kadar sayılır
  assert.equal((await get('/api/market?category=arazi&district=G%C3%B6lba%C5%9F%C4%B1&status=hepsi')).body.total, 5);
  assert.deepEqual((await get('/api/market?category=arazi&signal=ort-alti')).body.rows.map((r) => r.id), [cheap]);
  assert.deepEqual((await get('/api/market?category=arazi&signal=yorgun')).body.rows.map((r) => r.id), [a]);
  assert.equal((await get('/api/market?category=arazi&signal=yorgun&days=365')).body.total, 0);
  assert.equal((await get('/api/market?q=UCUZ')).body.rows[0].id, cheap);
  assert.equal((await get('/api/market?source=test&seller=ofis')).body.total, 0);
  assert.equal((await get('/api/market?source=test&seller=bilinmiyor&district=G%C3%B6lba%C5%9F%C4%B1')).body.total, 4);

  const sorted = async (sort) => (await get(`/api/market?category=arazi&district=G%C3%B6lba%C5%9F%C4%B1&sort=${sort}`)).body.rows.map((r) => r.id);
  assert.equal((await sorted('price'))[0], cheap);
  assert.equal((await sorted('per_m2'))[0], cheap);
  assert.equal((await sorted('drop'))[0], cheap);
  assert.equal((await sorted('age'))[0], a);
  assert.equal((await sorted('recent')).at(-1), a);
  const page = (await get('/api/market?category=arazi&district=G%C3%B6lba%C5%9F%C4%B1&sort=age&limit=1&offset=1')).body;
  assert.equal(page.total, 4);
  assert.equal(page.rows.length, 1);
  assert.notEqual(page.rows[0].id, a);
  assert.equal((await get('/api/market?limit=5000')).body.rows.length <= 100, true);
});

test('bölge ortalaması en az 3 benzer ilan ister', async () => {
  const one = seed({ district: 'Haymana' });
  seed({ district: 'Haymana', price: 2000000 });
  const r = (await get(`/api/market/${one}`)).body;
  assert.equal(r.district_avg_m2, null);
  assert.equal(r.pos_pct, null);
  assert.equal(r.similar.length, 1);
});

test('işaretler: yeni, fiyatı düşen/artan, yeniden yayında', async () => {
  const price = db.prepare('INSERT INTO market_prices (market_id, price, seen_at) VALUES (?, ?, ?)');
  const fresh = seed({ district: 'Polatlı', first_seen_at: ago(2) });
  const down = seed({ district: 'Polatlı', first_seen_at: ago(50), price: 900000, first_price: 1000000 });
  price.run(down, 1000000, ago(50)); price.run(down, 900000, ago(5));
  const up = seed({ district: 'Polatlı', first_seen_at: ago(50), price: 1100000, first_price: 1000000 });
  price.run(up, 1000000, ago(50)); price.run(up, 1100000, ago(5));
  const oldDrop = seed({ district: 'Polatlı', first_seen_at: ago(90), price: 900000, first_price: 1000000 });
  price.run(oldDrop, 1000000, ago(90)); price.run(oldDrop, 900000, ago(45));                  // 30 günden eski değişim sayılmaz
  const relisted = seed({ district: 'Polatlı', first_seen_at: ago(50), relisted_count: 2 });
  const ids = async (signal) => (await get(`/api/market?district=Polatl%C4%B1&signal=${signal}`)).body.rows.map((r) => r.id);
  assert.deepEqual(await ids('yeni'), [fresh]);
  assert.deepEqual(await ids('dusen'), [down]);
  assert.deepEqual(await ids('artan'), [up]);
  assert.deepEqual(await ids('yeniden'), [relisted]);
  const d = (await get(`/api/market/${down}`)).body;
  assert.equal(d.last_price_change_at, ago(5));
  assert.equal(d.prices.length, 2);
  assert.equal((await get(`/api/market/${oldDrop}`)).body.last_price_change_at, ago(45));
  assert.equal((await get(`/api/market/${fresh}`)).body.last_price_change_at, null);
});

test('takip: herkes yalnızca kendi favori, not ve hatırlatmasını görür; boşalınca kayıt silinir', async () => {
  const id = seed({ district: 'Beypazarı' });
  const put = (body, who = 'kaan') => call('PUT', `/api/market/${id}/follow`, body, { token: tokens[who] });
  assert.deepEqual((await put({ favorite: true })).body.follow, { favorite: true, note: null, remind_at: null });
  assert.equal((await get(`/api/market/${id}`)).body.follow.favorite, true);
  assert.equal((await get(`/api/market/${id}`, 'baska')).body.follow, null);                   // başkası görmez
  assert.deepEqual((await get('/api/market?signal=takip')).body.rows.map((r) => r.id), [id]);
  assert.equal((await get('/api/market?signal=takip', 'baska')).body.total, 0);
  assert.equal((await get('/api/market/summary')).body.signals.takip, 1);
  assert.equal((await get('/api/market/summary', 'baska')).body.signals.takip, 0);

  // takip edilen ilan yayından kalkınca da "Takibim"de ve sayısında kalır
  db.prepare("UPDATE market_listings SET status = 'pasif', removed_at = ? WHERE id = ?").run(ago(1), id);
  assert.deepEqual((await get('/api/market?signal=takip')).body.rows.map((r) => [r.id, r.status]), [[id, 'pasif']]);
  assert.equal((await get('/api/market?signal=takip&status=aktif')).body.total, 0);            // açıkça istenirse yalnızca yayındakiler
  assert.equal((await get('/api/market/summary')).body.signals.takip, 1);
  assert.equal((await get('/api/market/summary')).body.signals.yeni, (await get('/api/market?signal=yeni')).body.total); // öteki işaretler yayındakileri sayar
  db.prepare("UPDATE market_listings SET status = 'aktif', removed_at = NULL WHERE id = ?").run(id);

  const kept = (await put({ note: '  Sahibiyle görüşülecek  ', remind_at: '2027-01-15T09:00:00+03:00' })).body.follow;
  assert.deepEqual(kept, { favorite: true, note: 'Sahibiyle görüşülecek', remind_at: '2027-01-15 06:00:00' }); // gönderilmeyen alan değişmez
  assert.equal((await put({ note: 'a'.repeat(501) })).status, 400);
  assert.equal((await put({ note: 5 })).status, 400);
  assert.equal((await put({ remind_at: 'yarın' })).status, 400);
  assert.equal((await put({ favorite: 'evet' })).status, 400);
  assert.equal((await call('PUT', '/api/market/999999/follow', { favorite: true }, { token: tokens.kaan })).status, 404);

  await put({ favorite: true }, 'baska');
  assert.equal((await put({ favorite: false, note: '', remind_at: null })).body.follow, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM market_follows WHERE market_id = ? AND user_id = 1').get(id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM market_follows WHERE market_id = ?').get(id).n, 1); // başkasının kaydına dokunulmaz
});

test('özet: sayılar, işaret adetleri ve ilçe tablosu', async () => {
  seed({ category: 'ticari', deal: 'satilik', district: 'Sincan', area: 100, price: 10000, first_seen_at: ago(1) });
  seed({ category: 'ticari', deal: 'satilik', district: 'Sincan', area: 100, price: 20000, first_seen_at: ago(20) });
  seed({ category: 'ticari', deal: 'satilik', district: 'Sincan', area: 100, price: 60000, first_seen_at: ago(80) });
  seed({ category: 'ticari', deal: 'satilik', district: 'Etimesgut', area: null, price: 5000 });           // m² yok: ilçe tablosuna girmez
  seed({ category: 'ticari', deal: 'satilik', district: 'Sincan', status: 'pasif', first_seen_at: ago(30), removed_at: ago(3) });
  seed({ category: 'ticari', deal: 'satilik', district: 'Sincan', status: 'pasif', first_seen_at: ago(90), removed_at: ago(30) });
  const s = (await get('/api/market/summary?category=ticari&deal=satilik')).body;
  assert.equal(s.total_active, 4);
  assert.equal(s.new_7d, 1);
  assert.equal(s.removed_7d, 1);
  assert.deepEqual(s.signals, { yeni: 1, dusen: 0, artan: 0, yeniden: 0, yorgun: 1, ort_alti: 2, takip: 0 });
  assert.deepEqual(s.districts, [{ district: 'Sincan', count: 3, avg_m2: 300, median_m2: 200 }]);
  assert.equal(s.ingest_enabled, true);
  assert.match(s.last_ingest_at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  assert.ok(s.sources.includes('sahibinden') && s.sources.includes('test'));
  assert.equal((await get('/api/market/summary?category=x')).status, 400);
  assert.ok((await get('/api/market/summary')).body.districts.length <= 15);

  const closedDb = openDb(':memory:');
  closedDb.prepare('INSERT INTO users (name, role, email, password_hash, phone, extension) VALUES (?, ?, ?, ?, ?, ?)')
    .run('X', 'danisman', 'x@x.com', hashPassword('Sifre1234'), '+905000000000', '1');
  const root = await start({ ...baseConfig, ingestToken: '' }, closedDb);
  const token = (await call('POST', '/api/auth/login', { email: 'x@x.com', password: 'Sifre1234' }, { root })).body.token;
  const empty = (await call('GET', '/api/market/summary', undefined, { token, root })).body;
  assert.deepEqual([empty.total_active, empty.last_ingest_at, empty.ingest_enabled, empty.districts.length], [0, null, false, 0]);
});

test('fiyat belirleme: yeterli veri yoksa söyler; aykırı ilanları atar; aralık ve benzer ilanları döner', async () => {
  const v = (qs) => get(`/api/market/valuation?${qs}`);
  assert.equal((await v('district=Mamak')).status, 400);                    // kategori yok
  assert.equal((await v('category=konut')).status, 400);                    // ilçe yok
  assert.equal((await v('category=konut&district=Mamak&area=-3')).status, 400);
  assert.equal((await v('category=konut&district=Mamak&deal=x')).status, 400);
  assert.deepEqual((await v('category=konut&district=Mamak')).body, { enough: false, count: 0, level: 'ilce' });

  // Mamak konut: m² fiyatları 10.000 … 16.000 (7 ilan) + biri çok pahalı (aykırı) + eski kalkmış ilan (sayılmaz)
  const k = { category: 'konut', district: 'Mamak', rooms: '3+1' };
  [10000, 11000, 12000, 13000, 14000, 15000, 16000].forEach((m2, i) => seed({ ...k, area: 100 + i, price: m2 * (100 + i), neighborhood: i < 5 ? 'Abidinpaşa' : 'Kutlu' }));
  seed({ ...k, area: 100, price: 100000 * 100, title: 'Aykırı' });
  seed({ ...k, area: 100, price: 13000 * 100, status: 'pasif', removed_at: ago(90), first_seen_at: ago(200), title: 'Eski' });
  const recent = seed({ ...k, area: 100, price: 13000 * 100, status: 'pasif', removed_at: ago(20), first_seen_at: ago(100), title: 'Yeni kalkan' });
  seed({ ...k, rooms: '1+1', area: 100, price: 13000 * 100 });
  seed({ ...k, area: 300, price: 13000 * 300 });                             // m² aralığı dışında

  const r = (await v('category=konut&district=mamak&area=100&rooms=3%2B1')).body;
  assert.equal(r.enough, true);
  assert.equal(r.level, 'ilce');
  assert.equal(r.count, 8);                                                  // 7 aktif + 60 gün içinde kalkan 1
  assert.equal(r.outliers, 1);
  assert.deepEqual(r.per_m2, { low: 11750, mid: 13000, high: 14250 });
  assert.deepEqual(r.price, { low: 1175000, mid: 1300000, high: 1425000 });
  assert.ok(r.comps.length === 8 && r.comps.every((c) => c.title !== 'Aykırı' && c.title !== 'Eski'));
  assert.deepEqual(Object.keys(r.comps[0]).sort(), ['age_days', 'area', 'id', 'per_m2', 'price', 'status', 'thumb_url', 'title', 'url']);
  assert.ok(r.comps.some((c) => c.id === recent && c.status === 'pasif' && c.age_days === 80));
  assert.equal(r.comps[0].area, 100);                                        // m²'si en yakın olan önce

  const noArea = (await v('category=konut&district=Mamak')).body;
  assert.equal(noArea.price, null);
  assert.equal(noArea.enough, true);
  const hood = (await v('category=konut&district=Mamak&neighborhood=abidinpa%C5%9Fa&area=100')).body;
  assert.deepEqual([hood.level, hood.count], ['mahalle', 5]);
  assert.equal((await v('category=konut&district=Mamak&neighborhood=Kutlu&area=100&rooms=3%2B1')).body.level, 'ilce'); // mahallede 5'ten az
  assert.deepEqual((await v('category=konut&district=Mamak&rooms=5%2B2')).body, { enough: false, count: 0, level: 'ilce' });
});

test('elle ekleme yalnızca yöneticilere, silme yalnızca admine açıktır', async () => {
  const body = { title: 'Elle eklenen dükkan 0532 111 22 33', category: 'ticari', deal: 'kiralik', seller_type: 'banka', district: 'Ulus', area: 80, price: 25000,
    url: 'https://ornek.com/ilan', sellerName: 'Gizli', phones: ['0532'] };
  const post = (b, who = 'broker') => call('POST', '/api/market', b, { token: tokens[who] });
  assert.equal((await post(body, 'kaan')).status, 403);
  const made = await post(body);
  assert.equal(made.status, 201);
  assert.match(made.body.source_ref, /^e\d+/);
  assert.deepEqual([made.body.source, made.body.title, made.body.seller_type, made.body.per_m2, made.body.first_price],
    ['elle', 'Elle eklenen dükkan', 'banka', 313, 25000]);
  assert.ok(!JSON.stringify(row(made.body.source_ref, 'elle')).includes('Gizli'));
  const second = await post(body);
  assert.notEqual(second.body.source_ref, made.body.source_ref);
  for (const bad of [{ title: '' }, { category: 'arac' }, { deal: 'takas' }, { seller_type: 'x' }, { url: 'ftp://x' }, { price: -1 }, { price: 'çok' },
    { area: 1e12 }, { district: 'd'.repeat(81) }, { rooms: 7 }, { title: 'a'.repeat(301) }]) {
    assert.equal((await post({ ...body, ...bad })).status, 400, JSON.stringify(bad).slice(0, 40));
  }
  const del = (who) => call('DELETE', `/api/market/${made.body.id}`, undefined, { token: tokens[who] });
  assert.equal((await del('kaan')).status, 403);
  assert.equal((await del('broker')).status, 403);
  await call('PUT', `/api/market/${made.body.id}/follow`, { favorite: true }, { token: tokens.kaan });
  assert.equal((await del('admin')).status, 204);
  assert.equal((await get(`/api/market/${made.body.id}`)).status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM market_follows WHERE market_id = ?').get(made.body.id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM market_prices WHERE market_id = ?').get(made.body.id).n, 0);
  assert.equal((await del('admin')).status, 404);
});

test('panelden yedek yükleme: yönetici yükler, danışman yükleyemez, satıcı bilgisi saklanmaz', async () => {
  const rec = { source: 'sahibinden', listingId: 'IMP-1', url: 'https://www.sahibinden.com/ilan/imp-1', title: 'Yedekten gelen arsa', price: 2500000, area: 500,
    category: 'arsa', location: { city: 'Ankara', district: 'Gölbaşı', neighborhood: 'İncek' }, phones: ['905321112233'], sellerName: 'Gizli Kişi' };
  const tokens = Object.fromEntries(await Promise.all(['danisman', 'broker'].map(async (role) => {
    const u = db.prepare('SELECT email FROM users WHERE role = ? LIMIT 1').get(role);
    const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: u.email, password: 'Sifre1234' }) });
    return [role, (await r.json()).token];
  })));
  const post = (token, body) => fetch(`${base}/api/market/import`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  assert.equal((await post(tokens.danisman, { records: [rec] })).status, 403);
  assert.equal((await post(tokens.broker, { records: Array(101).fill(rec) })).status, 413);
  const ok = await post(tokens.broker, { records: [rec, { ...rec, listingId: '', title: '' }] });
  assert.deepEqual(await ok.json(), { saved: 1, skipped: 1 });
  const row = db.prepare("SELECT * FROM market_listings WHERE source_ref = 'IMP-1'").get();
  assert.equal(row.category, 'arazi');
  assert.ok(!/Gizli|5321112233/.test(JSON.stringify(row)));
});

// ---- Kapak görselleri ----
// Geçerli sayılan en küçük JPEG: FF D8 FF ile başlar, FF D9 ile biter
const jpeg = (size = 400, fill = 7) => { const b = Buffer.alloc(size, fill); b.set([0xff, 0xd8, 0xff, 0xe0]); b.set([0xff, 0xd9], size - 2); return b; };
const b64 = (buf) => buf.toString('base64');
const thumbs = (items, opt = { token: INGEST }) => call('POST', '/api/ingest/thumbs', { items }, opt);
const missing = (refs, opt = { token: INGEST }) => call('POST', '/api/ingest/thumbs/missing', { refs }, opt);
const thumbPath = (id) => path.join(mediaDir, 'market', `${id}.jpg`);

test('kapak görseli: eksikler sorulur, görsel kaydedilir, imzalı adresle açılır, imzasız açılmaz', async () => {
  const location = { city: 'Ankara', district: 'Kalecik', neighborhood: 'Merkez' };
  await ingest([rec({ listingId: 'TH-1', title: 'Görselli daire', location }), rec({ listingId: 'TH-2', title: 'Görselsiz daire', location }),
    rec({ listingId: 'TH-3', title: 'Kalkmış daire', location, monitoring: { status: 'removed' } })]);
  const [a, b, c] = ['TH-1', 'TH-2', 'TH-3'].map((r) => row(r));
  assert.equal(c.status, 'pasif');
  const refs = [{ source: 'sahibinden', listingId: 'TH-1' }, { source: 'SAHIBINDEN', listingId: 'TH-2' }, { source: 'sahibinden', listingId: 'TH-3' },
    { source: 'sahibinden', listingId: 'TH-1' }, { source: 'sahibinden', listingId: 'YOK-9' }, { source: 'kötü kaynak!', listingId: '1' },
    { source: 'sahibinden', listingId: '' }, null, 'metin'];
  const m1 = await missing(refs);
  assert.equal(m1.status, 200);
  // Yayından kalkan, bilinmeyen ve geçersiz olanlar dönmez; aynı ilan iki kez dönmez
  assert.deepEqual(m1.body, { missing: [{ source: 'sahibinden', listingId: 'TH-1' }, { source: 'sahibinden', listingId: 'TH-2' }] });

  const img = jpeg(900);
  const res = await thumbs([{ source: 'sahibinden', listingId: 'TH-1', image: `data:image/jpeg;base64,${b64(img)}` }]);
  assert.deepEqual(res.body, { saved: 1, skipped: 0 });
  assert.deepEqual(fs.readFileSync(thumbPath(a.id)), img);
  assert.deepEqual(fs.readdirSync(path.join(mediaDir, 'market')), [`${a.id}.jpg`]); // dosya adı satır numarasıdır
  assert.ok(row('TH-1').thumb_at);
  assert.deepEqual((await missing(refs)).body, { missing: [{ source: 'sahibinden', listingId: 'TH-2' }] });

  const list = (await get('/api/market?q=TH-&status=hepsi')).body.rows;
  const withThumb = list.find((l) => l.id === a.id);
  assert.match(withThumb.thumb_url, new RegExp(`^/media/market/${a.id}\\.jpg\\?e=\\d+&s=[\\w-]+&v=\\d+$`));
  assert.equal(list.find((l) => l.id === b.id).thumb_url, null);
  assert.equal(list.find((l) => l.id === c.id).thumb_url, null);
  assert.ok(!JSON.stringify(list).includes(mediaDir)); // diskteki yol hiç dönmez

  const ok = await fetch(base + withThumb.thumb_url);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await ok.arrayBuffer()), img);
  assert.equal((await fetch(`${base}/media/market/${a.id}.jpg`)).status, 403);
  assert.equal((await fetch(base + withThumb.thumb_url.replace(/s=.{4}/, 's=AAAA'))).status, 403);
  assert.equal((await fetch(base + withThumb.thumb_url.replace(`${a.id}.jpg`, `${b.id}.jpg`))).status, 403); // imza başka ilana taşınamaz

  // Ayrıntı, benzer ilanlar ve özet
  const detail = (await get(`/api/market/${b.id}`)).body;
  assert.equal(detail.thumb_url, null);
  assert.equal(detail.similar.find((x) => x.id === a.id).thumb_url, withThumb.thumb_url);
  assert.ok(detail.similar.filter((x) => x.id !== a.id).every((x) => x.thumb_url === null));
  assert.equal((await get(`/api/market/${a.id}`)).body.thumb_url, withThumb.thumb_url);
  const sum = (await get('/api/market/summary')).body;
  assert.equal(sum.thumbs, db.prepare("SELECT COUNT(*) AS n FROM market_listings WHERE status = 'aktif' AND thumb_at IS NOT NULL").get().n);
  assert.ok(sum.thumbs >= 1);

  // Yayından kalkan ilana da görsel yazılabilir ama özet sayısına girmez
  assert.deepEqual((await thumbs([{ source: 'sahibinden', listingId: 'TH-3', image: b64(jpeg()) }])).body, { saved: 1, skipped: 0 });
  assert.equal((await get('/api/market/summary')).body.thumbs, sum.thumbs);
  // Yeni görsel eskisinin üzerine yazılır
  const img2 = jpeg(500, 9);
  await thumbs([{ source: 'sahibinden', listingId: 'TH-1', image: b64(img2) }]);
  assert.deepEqual(fs.readFileSync(thumbPath(a.id)), img2);
});

test('kapak görseli: anahtar ister; kullanıcı girişi kabul edilmez; aktarım kapalıysa 503', async () => {
  const item = { source: 'sahibinden', listingId: 'TH-2', image: b64(jpeg()) };
  for (const opt of [{}, { token: 'yanlis' }, { token: tokens.admin }, { token: tokens.kaan }]) {
    assert.equal((await thumbs([item], opt)).status, 401);
    assert.equal((await missing([item], opt)).status, 401);
  }
  assert.equal((await thumbs([item], { token: INGEST, root: closedBase })).status, 503);
  assert.equal((await missing([item], { token: INGEST, root: closedBase })).status, 503);
  assert.equal(row('TH-2').thumb_at, null);
  assert.ok(!fs.existsSync(thumbPath(row('TH-2').id)));
});

test('kapak görseli: sınırlar — 501 ilan, 21 görsel ve liste olmayan gövde reddedilir', async () => {
  const ref = { source: 'sahibinden', listingId: 'TH-2' };
  assert.equal((await missing(Array(501).fill(ref))).status, 413);
  assert.equal((await missing(Array(500).fill(ref))).status, 200);
  assert.equal((await missing('x')).status, 400);
  assert.equal((await call('POST', '/api/ingest/thumbs/missing', {}, { token: INGEST })).status, 400);
  assert.equal((await thumbs(Array(21).fill({ ...ref, image: 'x' }))).status, 413);
  assert.equal((await thumbs({ a: 1 })).status, 400);
  assert.deepEqual((await thumbs(Array(20).fill({ ...ref, image: 'x' }))).body, { saved: 0, skipped: 20 });
  assert.equal(row('TH-2').thumb_at, null);
});

test('kapak görseli: bozuk, büyük ya da JPEG olmayan görsel ve bilinmeyen ilan atlanır; paket bozulmaz', async () => {
  await ingest([rec({ listingId: 'TH-4', title: 'Dördüncü daire' })]);
  const ref = { source: 'sahibinden', listingId: 'TH-2' };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 1)]);
  const noEnd = jpeg(); noEnd[noEnd.length - 1] = 0;
  const res = await thumbs([
    { ...ref, image: b64(png) },                       // JPEG değil
    { ...ref, image: b64(noEnd) },                     // yarım JPEG
    { ...ref, image: b64(jpeg(150 * 1024 + 1)) },      // 150 KB'den büyük
    { ...ref, image: 'bu base64 değil <script>' },
    { ...ref, image: 12345 }, { ...ref }, { ...ref, image: { a: 1 } },
    { source: 'sahibinden', listingId: 'YOK-9', image: b64(jpeg()) },             // bilinmeyen ilan
    { source: '../../etc', listingId: 'passwd', image: b64(jpeg()) },             // geçersiz kaynak
    { source: 'sahibinden', listingId: 'TH-2', file: '../../x.jpg', name: 'kotu.php' }, // dosya adı alanları yok sayılır, görsel yok
    null, 'metin',
    { source: 'sahibinden', listingId: 'TH-4', image: b64(jpeg(150 * 1024)) },    // tam sınırda: kabul
  ]);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { saved: 1, skipped: 12 });
  assert.equal(row('TH-2').thumb_at, null);
  assert.ok(!fs.existsSync(thumbPath(row('TH-2').id)));
  assert.ok(fs.existsSync(thumbPath(row('TH-4').id)));
  // Klasörde yalnızca "<numara>.jpg" dosyaları bulunur
  assert.ok(fs.readdirSync(path.join(mediaDir, 'market')).every((f) => /^\d+\.jpg$/.test(f)));
  assert.deepEqual(fs.readdirSync(mediaDir), ['market']);
});

test('kapak görseli: ilan silinince dosya da silinir; fiyat belirleme benzerlerinde adres döner', async () => {
  const ids = [1, 2, 3, 4, 5, 6].map((i) => seed({ source: 'gorsel', source_ref: `g${i}`, category: 'ticari', district: 'Mamak', area: 100, price: 1000000 + i * 10000 }));
  assert.deepEqual((await thumbs([{ source: 'gorsel', listingId: 'g1', image: b64(jpeg()) }])).body, { saved: 1, skipped: 0 });
  const val = (await get('/api/market/valuation?category=ticari&district=Mamak')).body;
  assert.equal(val.enough, true);
  assert.match(val.comps.find((c) => c.id === ids[0]).thumb_url, new RegExp(`^/media/market/${ids[0]}\\.jpg\\?`));
  assert.ok(val.comps.filter((c) => c.id !== ids[0]).every((c) => c.thumb_url === null));

  const url = (await get(`/api/market/${ids[0]}`)).body.thumb_url;
  assert.ok(fs.existsSync(thumbPath(ids[0])));
  assert.equal((await call('DELETE', `/api/market/${ids[0]}`, undefined, { token: tokens.kaan })).status, 403);
  assert.ok(fs.existsSync(thumbPath(ids[0]))); // yetkisiz silme dosyaya dokunmaz
  assert.equal((await call('DELETE', `/api/market/${ids[0]}`, undefined, { token: tokens.admin })).status, 204);
  assert.ok(!fs.existsSync(thumbPath(ids[0])));
  assert.equal((await fetch(base + url)).status, 404); // eski imzalı adres artık boş
  // Görseli olmayan ilanı silmek de sorunsuzdur
  assert.equal((await call('DELETE', `/api/market/${ids[1]}`, undefined, { token: tokens.admin })).status, 204);
});

test('kapak görseli: elle eklenen ilanda ve yedek yüklemede görsel yoktur', async () => {
  const made = await call('POST', '/api/market', { title: 'Elle eklenen dükkan', category: 'ticari' }, { token: tokens.broker });
  assert.equal(made.status, 201);
  assert.equal(made.body.thumb_url, null);
  const imp = await call('POST', '/api/market/import', { records: [rec({ listingId: 'TH-IMP', image: b64(jpeg()), thumb: b64(jpeg()) })] }, { token: tokens.broker });
  assert.deepEqual(imp.body, { saved: 1, skipped: 0 });
  assert.equal(row('TH-IMP').thumb_at, null);
  assert.ok(!fs.existsSync(thumbPath(row('TH-IMP').id)));
});

test('kapak görseli: dosyası diskten kaybolan ilan yeniden eksik sayılır ve yeniden gönderilince düzelir', async () => {
  await ingest([rec({ listingId: 'TH-KAYIP', title: 'Dosyası kaybolan daire' })]);
  const ref = { source: 'sahibinden', listingId: 'TH-KAYIP' };
  const { id } = row('TH-KAYIP');
  await thumbs([{ ...ref, image: b64(jpeg()) }]);
  assert.deepEqual((await missing([ref])).body, { missing: [] });
  fs.rmSync(thumbPath(id));
  assert.ok(row('TH-KAYIP').thumb_at); // kayıt duruyor, dosya yok
  assert.deepEqual((await missing([ref])).body, { missing: [ref] });
  const img = jpeg(600, 3);
  assert.deepEqual((await thumbs([{ ...ref, image: b64(img) }])).body, { saved: 1, skipped: 0 });
  assert.deepEqual((await missing([ref])).body, { missing: [] });
  const res = await fetch(base + (await get(`/api/market/${id}`)).body.thumb_url);
  assert.equal(res.status, 200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), img);
});

test('kapak görseli: görsel yenilenince adres değişir (önbellek eski resmi göstermez), imza geçerli kalır', async () => {
  await ingest([rec({ listingId: 'TH-SURUM', title: 'Görseli yenilenen daire' })]);
  const ref = { source: 'sahibinden', listingId: 'TH-SURUM' };
  const { id } = row('TH-SURUM');
  await thumbs([{ ...ref, image: b64(jpeg(400, 1)) }]);
  // Eski görsel bir gün önce kaydedilmiş olsun
  db.prepare('UPDATE market_listings SET thumb_at = ? WHERE id = ?').run(ago(1), id);
  const url1 = (await get(`/api/market/${id}`)).body.thumb_url;
  assert.equal(new URLSearchParams(url1.split('?')[1]).get('v'), String(Date.parse(`${ago(1).replace(' ', 'T')}Z`) / 1000));
  assert.equal((await get(`/api/market/${id}`)).body.thumb_url, url1); // içerik değişmedikçe adres aynı kalır
  const img2 = jpeg(500, 2);
  await thumbs([{ ...ref, image: b64(img2) }]);
  const url2 = (await get(`/api/market/${id}`)).body.thumb_url;
  assert.notEqual(url2, url1);
  assert.equal(url2.split('&v=')[0], url1.split('&v=')[0]); // yalnızca sürüm eki değişir
  const res = await fetch(base + url2);
  assert.equal(res.status, 200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), img2);
  const list = (await get('/api/market?q=TH-SURUM')).body.rows;
  assert.equal(list.find((l) => l.id === id).thumb_url, url2);

  // Silinen ilanın numarası yeni ilana geçerse (en son satır silinince olur) yeni ilanın adresi eskisinden farklıdır
  const last = seed({ source: 'surum', source_ref: 's1' });
  await thumbs([{ source: 'surum', listingId: 's1', image: b64(jpeg()) }]);
  db.prepare('UPDATE market_listings SET thumb_at = ? WHERE id = ?').run(ago(2), last);
  const oldUrl = (await get(`/api/market/${last}`)).body.thumb_url;
  assert.equal((await call('DELETE', `/api/market/${last}`, undefined, { token: tokens.admin })).status, 204);
  const again = seed({ source: 'surum', source_ref: 's2' });
  await thumbs([{ source: 'surum', listingId: 's2', image: b64(jpeg(300, 5)) }]);
  const newUrl = (await get(`/api/market/${again}`)).body.thumb_url;
  assert.notEqual(newUrl, oldUrl);
});
