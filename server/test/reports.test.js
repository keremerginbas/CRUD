import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createApp } from '../src/app.js';
import { ipBucket, rateLimiter } from '../src/modules/reports.js';

const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xre-reports-'));
// reportCreateMax: testler aynı kişiyle çok rapor oluşturur; kişi başı sınır ayrı bir sunucuyla denenir
const baseConfig = { jwtSecret: 'test', timezone: 'Europe/Istanbul', disableJobs: true, pbx: { webhookSecret: 'hook' }, mediaDir, reportCreateMax: 1000 };
const UA = { 'user-agent': 'Mozilla/5.0 (deneme)' };
let base, tightBase, db, tokens = {}, ids = {};

async function start(config, database) {
  const app = createApp({ db: database, provider: createMockProvider(), config, notify: async () => {} });
  const server = app.listen(0);
  server.unref();
  return `http://127.0.0.1:${server.address().port}`;
}

before(async () => {
  db = openDb(':memory:');
  const pw = hashPassword('Sifre1234');
  const add = db.prepare('INSERT INTO users (name, role, email, password_hash, phone, extension, forward_phone, title) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  ids.kaan = Number(add.run('Kaan <İnce>', 'danisman', 'kaan@x.com', pw, '+905051112233', '1001', '+905359998877', 'Gayrimenkul Danışmanı').lastInsertRowid);
  ids.broker = Number(add.run('BROKER', 'broker', 'broker@x.com', pw, '+905060000000', '1000', null, 'Broker').lastInsertRowid);
  ids.baska = Number(add.run('BAŞKA', 'danisman', 'baska@x.com', pw, '+905070000000', '1002', null, 'Gayrimenkul Danışmanı').lastInsertRowid);
  ids.asistan = Number(add.run('ASİSTAN', 'asistan', 'asistan@x.com', pw, '+905080000000', '1003', null, 'Asistan').lastInsertRowid);
  db.prepare("INSERT INTO numbers (did, type, user_id, label) VALUES ('+903125550101', 'personal', ?, 'Kaan hattı')").run(ids.kaan);
  base = await start(baseConfig, db);
  tightBase = await start({ ...baseConfig, publicRateMax: 3 }, db);
  after(() => fs.rmSync(mediaDir, { recursive: true, force: true }));
  for (const who of ['kaan', 'broker', 'baska', 'asistan']) {
    tokens[who] = (await call('POST', '/api/auth/login', { email: `${who}@x.com`, password: 'Sifre1234' })).body.token;
  }
  // Mamak 3+1 konut: m² fiyatları 10.000 … 16.000 (7 ilan) + aykırı bir ilan; başlıklardan biri HTML içerir
  [10000, 11000, 12000, 13000, 14000, 15000, 16000].forEach((m2, i) => seed({
    area: 100 + i, price: m2 * (100 + i), neighborhood: i < 5 ? 'Abidinpaşa' : 'Kutlu', title: i === 0 ? '<script>alert(1)</script> Geniş daire' : `Mamak daire ${i}`,
    url: `https://www.sahibinden.com/ilan/gizli-${i}`,
  }));
  seed({ area: 100, price: 100000 * 100, title: 'Aykırı ilan' });
  // Keçiören ticari: 22 ilan (rapora en çok 15'i girer)
  for (let i = 0; i < 22; i += 1) seed({ category: 'ticari', district: 'Keçiören', rooms: null, area: 200, price: (20000 + i * 100) * 200, title: `Dükkan ${i}` });
  // Sincan arazi: yalnızca 3 ilan (yetersiz)
  for (let i = 0; i < 3; i += 1) seed({ category: 'arazi', district: 'Sincan', rooms: null, area: 1000, price: 1000000 + i * 50000, title: `Tarla ${i}` });
});

async function call(method, p, body, { token, root = base, headers = {} } = {}) {
  const res = await fetch(root + p, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...headers },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
}
const create = (body, who = 'kaan') => call('POST', '/api/reports/valuation', body, { token: tokens[who] });
const list = (who = 'kaan') => call('GET', '/api/reports/valuation', undefined, { token: tokens[who] });
const del = (id, who = 'kaan') => call('DELETE', `/api/reports/valuation/${id}`, undefined, { token: tokens[who] });
const open = (p, opts = {}) => call('GET', p, undefined, { headers: UA, ...opts });
const stored = (id) => db.prepare('SELECT * FROM valuation_reports WHERE id = ?').get(id);
let seq = 0;
function seed(o = {}) {
  seq += 1;
  const l = { source: 'sahibinden', source_ref: `r${seq}`, title: `Deneme ${seq}`, deal: 'satilik', category: 'konut', district: 'Mamak', neighborhood: null,
    rooms: '3+1', area: 100, price: 1000000, status: 'aktif', url: null, ...o };
  return Number(db.prepare(`INSERT INTO market_listings (source, source_ref, url, title, deal, category, district, neighborhood, rooms, area, price, first_price, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(l.source, l.source_ref, l.url, l.title, l.deal, l.category, l.district, l.neighborhood, l.rooms, l.area,
    l.price, l.price, l.status).lastInsertRowid);
}
const MAMAK = { category: 'konut', deal: 'satilik', district: 'mamak', area: 100, rooms: '3+1' };

test('rapor uçları giriş ister; geçersiz girdiler reddedilir', async () => {
  assert.equal((await call('POST', '/api/reports/valuation', MAMAK)).status, 401);
  assert.equal((await call('GET', '/api/reports/valuation')).status, 401);
  assert.equal((await call('DELETE', '/api/reports/valuation/1')).status, 401);
  for (const bad of [{ district: 'Mamak' }, { category: 'konut' }, { ...MAMAK, area: -3 }, { ...MAMAK, deal: 'takas' }, { ...MAMAK, district: ['a'] },
    { ...MAMAK, client_name: 'a'.repeat(81) }, { ...MAMAK, client_name: 5 }, { ...MAMAK, subject_title: 'a'.repeat(121) }, { ...MAMAK, note: 'a'.repeat(1001) },
    { ...MAMAK, asking_price: -5 }, { ...MAMAK, asking_price: 'çok' }, { ...MAMAK, asking_price: 1e13 }]) {
    const r = await create(bad);
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.ok(r.body.error);
  }
  // Hiç benzer ilan yoksa rapor oluşmaz
  assert.equal((await create({ category: 'konut', district: 'Olmayan İlçe' })).status, 422);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM valuation_reports').get().n, 0);
});

test('rapor oluşturma: hesabın o anki hali saklanır; satıcı bilgisi ve ilan bağlantısı saklanmaz', async () => {
  const r = await create({ ...MAMAK, client_name: '  Ayşe <b>Yılmaz</b> ', subject_title: 'Abidinpaşa 3+1 daire', note: 'Cephe güzel.\nKat ara kat.', asking_price: 1500000 });
  assert.equal(r.status, 201);
  assert.match(r.body.token, /^[A-Za-z0-9_-]{24}$/);
  assert.equal(r.body.path, `/r/${r.body.token}`);
  assert.equal(r.body.url, `${base}/r/${r.body.token}`);
  assert.equal(r.body.title, 'Abidinpaşa 3+1 daire');
  assert.equal(r.body.client_name, 'Ayşe <b>Yılmaz</b>');
  assert.equal(r.body.enough, true);
  assert.deepEqual(r.body.per_m2, { low: 11500, mid: 13000, high: 14500 });
  assert.deepEqual(r.body.price, { low: 1150000, mid: 1300000, high: 1450000 });

  const row = stored(r.body.id);
  assert.equal(row.user_id, ids.kaan);
  assert.equal(row.note, 'Cephe güzel.\nKat ara kat.');
  assert.deepEqual(JSON.parse(row.params), { category: 'konut', deal: 'satilik', district: 'Mamak', neighborhood: '', rooms: '3+1', area: 100, asking_price: 1500000 });
  const snap = JSON.parse(row.result);
  assert.equal(snap.count, 7);
  assert.equal(snap.outliers, 1);
  assert.equal(snap.comps.length, 7);
  assert.deepEqual(Object.keys(snap.comps[0]).sort(), ['age_days', 'area', 'neighborhood', 'per_m2', 'price', 'rooms', 'status', 'title']);
  assert.equal(snap.hist.bins.reduce((a, b) => a + b, 0), 7);
  assert.ok(!/sahibinden|https?:|url|thumb|source|seller/i.test(row.result));

  // Kopya değişmez: pazar verisi sonradan değişse de rapor aynı kalır
  db.prepare("UPDATE market_listings SET price = price * 2 WHERE district = 'Mamak'").run();
  const again = (await list()).body.find((x) => x.id === r.body.id);
  assert.deepEqual(again.per_m2, { low: 11500, mid: 13000, high: 14500 });
  db.prepare("UPDATE market_listings SET price = price / 2 WHERE district = 'Mamak'").run();
});

test('girişsiz sayfa: aralık, benzerler, uyarı ve danışmanın şirket hattı görünür; cep numarası ve betik görünmez', async () => {
  const { body: rep } = await create({ ...MAMAK, client_name: 'Ayşe <b>Yılmaz</b>', note: '<img src=x onerror=alert(1)>', asking_price: 1500000 });
  const res = await open(rep.path);
  assert.equal(res.status, 200);
  const html = res.body;
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.ok(html.includes('Bu rapor bilgilendirme amaçlıdır; resmi (SPK lisanslı) bir değerleme raporu değildir.'));
  assert.ok(html.includes('1.150.000 ₺') && html.includes('1.300.000 ₺') && html.includes('1.450.000 ₺'));
  assert.ok(html.includes('13.000 ₺/m²'));
  assert.ok(html.includes('7 benzer ilana göre'));
  assert.ok(html.includes('önerilen aralığın üstünde'));
  assert.ok(html.includes('<svg') && html.includes('noprint') && html.includes('PDF olarak kaydet'));
  assert.ok(html.includes('Sayın <b>Ayşe &lt;b&gt;Yılmaz&lt;/b&gt;</b>'));
  // Her değer kaçırılır; sayfada betik yoktur
  assert.ok(!/<script/i.test(html) && !html.includes('<img src=x'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt; Geniş daire'));
  assert.ok(html.includes('Kaan &lt;İnce&gt;'));
  // Yalnızca şirket hattı; cep numaraları ve ilan bağlantıları yok
  assert.ok(html.includes('0312 555 01 01') && html.includes('tel:+903125550101'));
  assert.ok(!html.includes('5359998877') && !html.includes('535 999') && !html.includes('5051112233') && !html.includes('505 111'));
  assert.ok(!html.includes('sahibinden.com') && !html.includes('Aykırı ilan'));

  // Müşteri adı girilmediyse hiç yazılmaz; m² yoksa yalnızca m² fiyatı verilir
  const plain = await create({ category: 'konut', district: 'Mamak' });
  assert.equal(plain.body.title, 'Mamak satılık konut');
  assert.equal(plain.body.price, null);
  const page = (await open(plain.body.path)).body;
  assert.ok(!page.includes('Sayın') && page.includes('yalnızca m² fiyatı'));
});

test('rapora en çok 15 benzer ilan girer', async () => {
  const r = await create({ category: 'ticari', district: 'Keçiören', area: 200 }, 'broker');
  assert.equal(r.body.count, 22);
  assert.equal(JSON.parse(stored(r.body.id).result).comps.length, 15);
  const html = (await open(r.body.path)).body;
  assert.equal(html.match(/<tr><td>\d+<\/td>/g).length, 15);
  assert.ok(html.includes('22 ilandan'));
  // Hattı olmayan danışmanda telefon satırı yoktur
  assert.ok(!html.includes('tel:'));
});

test('benzer ilan 5ten azsa sayfa aralık önermez, bunu açıkça söyler', async () => {
  const r = await create({ category: 'arazi', district: 'Sincan' });
  assert.equal(r.status, 201);
  assert.equal(r.body.enough, false);
  assert.equal(r.body.per_m2, null);
  const html = (await open(r.body.path)).body;
  assert.ok(html.includes('Yeterli benzer ilan yok') && html.includes('yalnızca 3 ilan'));
  assert.ok(!html.includes('<svg') && !html.includes('Orta değer'));
  assert.ok(html.includes('Tarla 0') && html.includes('resmi (SPK lisanslı)'));
});

test('liste ve silme: danışman kendi raporlarını, yöneticiler hepsini görür', async () => {
  const mine = (await create(MAMAK, 'baska')).body;
  const baska = (await list('baska')).body;
  assert.deepEqual(baska.map((r) => r.id), [mine.id]);
  const kaan = (await list('kaan')).body;
  assert.ok(kaan.length >= 3 && kaan.every((r) => r.user_id === ids.kaan));
  for (const who of ['broker', 'asistan']) {
    const all = (await list(who)).body;
    assert.ok(all.some((r) => r.id === mine.id) && all.some((r) => r.user_id === ids.kaan), who);
    assert.equal(all.find((r) => r.id === mine.id).user_name, 'BAŞKA');
  }
  assert.equal((await del(mine.id, 'kaan')).status, 403);
  assert.equal((await open(mine.path)).status, 200);
  assert.equal((await del('abc')).status, 404);
  assert.equal((await del(999999)).status, 404);
  assert.equal((await del(mine.id, 'baska')).status, 204);
  assert.equal((await del(mine.id, 'baska')).status, 404);
  // Silinen rapor veritabanında da kalmaz (sil-oluştur döngüsü tabloyu büyütemez)
  assert.equal(stored(mine.id), undefined);
  assert.deepEqual((await list('baska')).body, []);
  // Yönetici başkasının raporunu silebilir
  const other = (await create(MAMAK, 'baska')).body;
  assert.equal((await del(other.id, 'asistan')).status, 204);

  // Silinen, bilinmeyen ya da bozuk bağlantı: ayrıntı vermeyen 404 sayfası
  for (const p of [mine.path, other.path, `/r/${'A'.repeat(24)}`, '/r/kisa', `/r/${'a'.repeat(200)}`]) {
    const res = await open(p);
    assert.equal(res.status, 404, p);
    assert.ok(res.body.includes('Bu bağlantı artık geçerli değil') && !res.body.includes('Mamak'));
  }
});

test('görüntüleme sayısı: aynı ziyaretçi bir kez sayılır, önizleme programları sayılmaz', async () => {
  const rep = (await create(MAMAK)).body;
  assert.equal(rep.views, 0);
  await open(rep.path, { headers: { 'user-agent': 'WhatsApp/2.23' } });
  await open(rep.path, { headers: {} });
  await open(rep.path);
  await open(rep.path);
  await open(rep.path, { headers: { ...UA, 'x-forwarded-for': '203.0.113.9' } });
  const row = (await list()).body.find((r) => r.id === rep.id);
  assert.equal(row.views, 2);
  assert.ok(row.last_view_at);
});

test('danışman silinse de rapor açılır (yalnızca ofis adı görünür); girişsiz sayfada istek sınırı vardır', async () => {
  const rep = (await create(MAMAK, 'baska')).body;
  db.prepare('DELETE FROM users WHERE id = ?').run(ids.baska);
  const html = (await open(rep.path)).body;
  assert.ok(html.includes('Raporu hazırlayan') && !html.includes('BAŞKA'));

  const statuses = [];
  for (let i = 0; i < 5; i += 1) statuses.push((await open(rep.path, { root: tightBase })).status);
  assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
});

// ---- İnceleme bulguları için eklenen testler ----
const viaProxy = (ip) => ({ ...UA, 'x-forwarded-for': `${ip}, 172.18.0.2` }); // Caddy/nginx başka kapsayıcıda: son adres vekilin kendisi

test('vekil başka kapsayıcıda/makinedeyken de ziyaretçiler ayrı sayılır (istek sınırı, görüntüleme, https adres)', async () => {
  const root = await start({ ...baseConfig, publicRateMax: 3 }, db);
  const rep = (await create(MAMAK)).body;
  const hit = (ip) => open(rep.path, { root, headers: viaProxy(ip) }).then((r) => r.status);
  assert.deepEqual([await hit('203.0.113.1'), await hit('203.0.113.1'), await hit('203.0.113.1'), await hit('203.0.113.1')], [200, 200, 200, 429]);
  // Başka ziyaretçiler birinin sınırı doldurmasından etkilenmez
  assert.equal(await hit('203.0.113.2'), 200);
  assert.equal(await hit('198.51.100.7'), 200);
  // İstemcinin kendi yazdığı sahte başlık sınırı aşmaya yaramaz (vekilin eklediği adres geçerlidir)
  const forged = await open(rep.path, { root, headers: { ...UA, 'x-forwarded-for': '9.9.9.9, 203.0.113.1, 172.18.0.2' } });
  assert.equal(forged.status, 429);
  // Üç ayrı ziyaretçi = üç görüntüleme
  assert.equal((await list()).body.find((r) => r.id === rep.id).views, 3);

  // IPv6: aynı /64 içindeki adresler tek ziyaretçi sayılır, başka /64 ayrı
  const v6 = [];
  for (let i = 1; i <= 4; i += 1) v6.push(await hit(`2001:db8:1:2::${i}`));
  assert.deepEqual(v6, [200, 200, 200, 429]);
  assert.equal(await hit('2001:db8:1:3::1'), 200);

  // TLS'i sonlandıran vekilin arkasında dönen adres https olur
  const made = await call('POST', '/api/reports/valuation', MAMAK, { token: tokens.kaan, headers: { 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.1, 172.18.0.2' } });
  assert.match(made.body.url, /^https:\/\/127\.0\.0\.1:\d+\/r\//);
});

test('ipBucket ve istek sınırının bellek tavanı', () => {
  assert.equal(ipBucket('203.0.113.9'), '203.0.113.9');
  assert.equal(ipBucket('2001:DB8:0001:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1:2::/64');
  assert.equal(ipBucket('2001:db8:1:2::1'), ipBucket('2001:db8:1:2:ffff::9'));
  assert.notEqual(ipBucket('2001:db8:1:2::1'), ipBucket('2001:db8:1:3::1'));
  assert.equal(ipBucket('::1'), '0:0:0:0::/64');
  assert.equal(ipBucket('bozuk'), 'bozuk');

  // En çok 3 anahtar tutulur; sonrakiler ortak sayaca düşer ve birlikte sınırlanır
  let blocked = 0;
  const limiter = rateLimiter(2, 60e3, (req) => req.ip, () => { blocked += 1; }, 3);
  const res = { set() {} };
  let passed = 0;
  for (let i = 0; i < 50; i += 1) limiter({ ip: `198.51.100.${i}` }, res, () => { passed += 1; });
  assert.ok(limiter.size() <= 4, `anahtar sayısı ${limiter.size()}`);
  assert.equal(passed, 3 + 2);
  assert.equal(blocked, 45);
});

test('rapor oluşturmada kişi başına sınır vardır', async () => {
  const root = await start({ ...baseConfig, reportCreateMax: 2 }, db);
  const make = (who) => call('POST', '/api/reports/valuation', MAMAK, { token: tokens[who], root });
  const made = [await make('kaan'), await make('kaan'), await make('kaan')];
  assert.deepEqual(made.map((r) => r.status), [201, 201, 429]);
  assert.ok(made[2].body.error && made[2].headers.get('retry-after'));
  // Sil-oluştur döngüsü de sınıra takılır
  assert.equal((await del(made[0].body.id)).status, 204);
  assert.equal((await make('kaan')).status, 429);
  // Sınır kişiye özeldir
  assert.equal((await make('broker')).status, 201);
});

test('istenen fiyat: m² yoksa karşılaştırılamadığı yazılır; aralık dışındayken "aynı düzeyde" denmez', async () => {
  const noArea = await create({ category: 'konut', district: 'Mamak', asking_price: 1000000 });
  const page = (await open(noArea.body.path, { headers: viaProxy('203.0.113.50') })).body;
  assert.ok(page.includes('1.000.000 ₺') && page.includes('önerilen aralıkla karşılaştırılamadı'));
  assert.ok(!page.includes('önerilen aralığın') && !page.includes('İstenen:'));

  // Dar aralık: m² fiyatları 30.000 … 30.180
  for (let i = 0; i < 7; i += 1) seed({ district: 'Daralan', area: 100, price: (30000 + i * 30) * 100, title: `Dar ${i}` });
  const DAR = { category: 'konut', district: 'Daralan', area: 100, rooms: '3+1' };
  const probe = (await create(DAR)).body;
  const { low, mid, high } = probe.price;
  assert.ok(low < mid && (mid - low) / mid < 0.004);
  const html = async (asking_price) => (await open((await create({ ...DAR, asking_price })).body.path, { headers: viaProxy('203.0.113.51') })).body;
  const below = await html(low - 2000);
  assert.ok(below.includes('önerilen aralığın altında') && !below.includes('aynı düzeyde'));
  assert.match(below, /orta değerin %0,\d altında/);
  const above = await html(high + 2000);
  assert.ok(above.includes('önerilen aralığın üstünde') && !above.includes('aynı düzeyde'));
  const inside = await html(mid);
  assert.ok(inside.includes('önerilen aralığın içinde, orta değerle aynı düzeyde'));
});
