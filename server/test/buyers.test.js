import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createApp } from '../src/app.js';
import { matchScore } from '../src/modules/buyers.js';

const config = {
  jwtSecret: 'test', timezone: 'Europe/Istanbul',
  pbx: { webhookSecret: 'hook', huntGroupDestination: 'queue:karsilama', customerAnnouncement: 'anons', huntIvr: true },
};
let base, db;
const tokens = {};
const as = (who) => ({ token: tokens[who] });

before(async () => {
  db = openDb(':memory:');
  const pw = hashPassword('Sifre1234');
  const add = db.prepare("INSERT INTO users (name, role, email, password_hash, phone) VALUES (?, ?, ?, ?, ?)");
  add.run('KAAN', 'danisman', 'kaan@x.com', pw, '+905050000000'); // 1
  add.run('BROKER', 'broker', 'broker@x.com', pw, '+905060000000'); // 2
  add.run('BAŞKA', 'danisman', 'baska@x.com', pw, '+905070000000'); // 3
  // Danışman pazar ilanlarını yalnızca uzmanlık bölgesinde görür (bkz. regions.test.js); buradaki ilanların ilçeleri atanır
  db.prepare('UPDATE users SET regions = ? WHERE id = 1').run(JSON.stringify([{ district: 'Çankaya' }, { district: 'Gölbaşı' }]));
  db.exec("INSERT INTO contacts (name, phone, type, owner_id) VALUES ('MUSTAFA UTKU', '+905464962638', 'ALICI', 3)");

  const listing = db.prepare(`INSERT INTO listings (ref, title, category, deal, district, rooms, area, price, user_id, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`);
  listing.run('L1', 'Tam uyan daire', 'konut', 'satilik', 'ÇANKAYA', '3+1', 120, 4_000_000, 1); // 1
  listing.run('L2', 'Biraz pahalı', 'konut', 'satilik', 'Gölbaşı', '3 + 1', 130, 5_300_000, 1); // 2 (%6 üstünde)
  listing.run('L3', 'Çok pahalı', 'konut', 'satilik', 'Çankaya', '3+1', 120, 5_600_000, 1); // 3 (%12 üstünde: elenir)
  listing.run('L4', 'Semti yok', 'konut', 'satilik', null, '3+1', 120, 4_000_000, 1); // 4 (semt boş: elenir)
  listing.run('L5', 'Başka semt', 'konut', 'satilik', 'Keçiören', '3+1', 120, 4_000_000, 1); // 5
  listing.run('L6', 'Bilgisi eksik', 'konut', 'satilik', 'Çankaya', null, null, 2_800_000, 1); // 6 (-10 -5 -5)
  listing.run('L7', 'Fiyatı yok', 'konut', 'satilik', 'Çankaya', '3+1', 120, null, 1); // 7 (elenir)
  listing.run('L8', 'Kiralık', 'konut', 'kiralik', 'Çankaya', '3+1', 120, 4_000_000, 1); // 8
  listing.run('L9', 'Pasif', 'konut', 'satilik', 'Çankaya', '3+1', 120, 4_000_000, 0); // 9
  listing.run('L10', 'Oda uymuyor', 'konut', 'satilik', 'Çankaya', '1+1', 120, 4_000_000, 1); // 10
  listing.run('L11', 'Biraz büyük', 'konut', 'satilik', 'Çankaya', '2+1', 150, 3_000_000, 1); // 11 (-10 m²)
  listing.run('L12', 'Çok büyük', 'konut', 'satilik', 'Çankaya', '2+1', 200, 3_000_000, 1); // 12 (elenir)
  listing.run('L13', 'Dükkan', 'ticari', 'satilik', 'Çankaya', null, 80, 4_000_000, 1); // 13

  const market = db.prepare(`INSERT INTO market_listings (source, source_ref, title, deal, category, seller_type, district, rooms, area, price, currency, status, details)
    VALUES ('sahibinden', ?, ?, ?, 'konut', 'sahibinden', ?, ?, ?, ?, ?, ?, ?)`);
  market.run('M1', 'Pazar uyan', 'satilik', 'çankaya', '3+1', 110, 3_500_000, 'TRY', 'aktif', '{"tapu":"kat mülkiyeti"}'); // 1
  market.run('M2', 'Pazar pasif', 'satilik', 'Çankaya', '3+1', 110, 3_500_000, 'TRY', 'pasif', null); // 2
  market.run('M3', 'Pazar dolar', 'satilik', 'Çankaya', '3+1', 110, 100_000, 'USD', 'aktif', null); // 3
  market.run('M4', 'Pazar kiralık', 'kiralik', 'Çankaya', '3+1', 110, 3_500_000, 'TRY', 'aktif', null); // 4
  market.run('M5', 'Pazar ucuz', 'satilik', 'Gölbaşı', '2+1', 95, 2_750_000, 'TRY', 'aktif', null); // 5 (-10)

  const app = createApp({ db, provider: createMockProvider(), config, notify: async () => {} });
  const server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  server.unref();
  for (const who of ['kaan', 'broker', 'baska']) {
    tokens[who] = (await call('POST', '/api/auth/login', { email: `${who}@x.com`, password: 'Sifre1234' })).body.token;
  }
});

async function call(method, path, body, { token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
}

const CRITERIA = {
  name: 'Ayşe  Yılmaz', phone: '0532 111 22 33', deal: 'satilik', category: 'konut',
  districts: [' Çankaya ', 'Gölbaşı', 'çankaya'], rooms: ['2+1', '3+1'],
  price_min: 3_000_000, price_max: 5_000_000, area_min: 90, area_max: 140, note: ' Site içinde olsun ',
};
let ayse; // Kaan'ın alıcısı

test('oturum açmadan hiçbir uca girilmez', async () => {
  for (const [m, p] of [['GET', '/api/buyers'], ['POST', '/api/buyers'], ['PUT', '/api/buyers/1'], ['DELETE', '/api/buyers/1'],
    ['GET', '/api/buyers/1/matches'], ['PUT', '/api/buyers/1/matches'], ['GET', '/api/listings/1/buyers']]) {
    assert.equal((await call(m, p, m === 'GET' ? undefined : {})).status, 401, `${m} ${p}`);
  }
});

test('alıcı eklenir: telefon düzenlenir, listeler virgüllü saklanır, yeni kişi açılır', async () => {
  const res = await call('POST', '/api/buyers', CRITERIA, as('kaan'));
  assert.equal(res.status, 201);
  ayse = res.body;
  assert.equal(ayse.name, 'Ayşe Yılmaz');
  assert.equal(ayse.phone, '+905321112233');
  assert.equal(ayse.districts, 'Çankaya,Gölbaşı');
  assert.equal(ayse.rooms, '2+1,3+1');
  assert.equal(ayse.note, 'Site içinde olsun');
  assert.equal(ayse.status, 'aktif');
  assert.equal(ayse.owner_id, 1);
  assert.equal(ayse.owner_name, 'KAAN');
  const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(ayse.contact_id);
  assert.deepEqual([contact.name, contact.phone, contact.type, contact.owner_id], ['AYŞE YILMAZ', '+905321112233', 'ALICI', 1]);
});

test('telefonu kayıtlı kişiyle eşleşen alıcı o kişiye bağlanır; kişi seçilince ad ve telefon ondan alınır', async () => {
  const before = db.prepare('SELECT COUNT(*) AS n FROM contacts').get().n;
  const byPhone = await call('POST', '/api/buyers', { name: 'Mustafa', phone: '0546 496 26 38', deal: 'kiralik', category: 'ticari' }, as('baska'));
  assert.equal(byPhone.status, 201);
  assert.equal(byPhone.body.contact_id, 1);
  const byContact = await call('POST', '/api/buyers', { contact_id: 1, deal: 'satilik', category: 'arazi' }, as('baska'));
  assert.equal(byContact.status, 201);
  assert.deepEqual([byContact.body.name, byContact.body.phone, byContact.body.contact_id], ['MUSTAFA UTKU', '+905464962638', 1]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM contacts').get().n, before);
  const noPhone = await call('POST', '/api/buyers', { name: 'Telefonsuz', deal: 'satilik', category: 'arazi' }, as('baska'));
  assert.equal(noPhone.status, 201);
  assert.equal(noPhone.body.contact_id, null);
  assert.equal((await call('POST', '/api/buyers', { name: 'X', contact_id: 9999, deal: 'satilik', category: 'konut' }, as('kaan'))).status, 400);
});

test('hatalı girişler Türkçe hata ile reddedilir', async () => {
  const bad = [
    { name: '' }, { name: 'a'.repeat(121) }, { name: 5 }, { deal: 'takas' }, { category: 'diger' }, { category: undefined },
    { phone: '12' }, { phone: 'abc' }, { price_min: -1 }, { price_max: 1.5 }, { price_max: 1e13 }, { area_min: 'çok' },
    { price_min: 6_000_000 }, { area_min: 200 }, { districts: Array.from({ length: 11 }, (_, i) => `Semt ${i}`) },
    { districts: ['x'.repeat(41)] }, { districts: [1, 2] }, { rooms: { a: 1 } }, { note: 'n'.repeat(1001) }, { note: 7 },
    { next_follow_at: 'yarın' }, { next_follow_at: '1990-01-01 10:00:00' }, { status: 'bitti' }, { owner_id: 9999 },
  ];
  for (const patch of bad) {
    const res = await call('POST', '/api/buyers', { ...CRITERIA, phone: undefined, ...patch }, as('broker'));
    assert.equal(res.status, 400, JSON.stringify(patch));
    assert.equal(typeof res.body.error, 'string');
  }
  assert.equal((await call('POST', '/api/buyers', [1], as('kaan'))).status, 400);
  // SQL'e sızma denemesi düz metin olarak saklanır
  const odd = await call('POST', '/api/buyers', { name: "Robert'); DROP TABLE buyers;--", deal: 'satilik', category: 'arazi' }, as('baska'));
  assert.equal(odd.status, 201);
  assert.equal((await call('DELETE', `/api/buyers/${odd.body.id}`, undefined, as('baska'))).status, 204);
  assert.ok(db.prepare('SELECT COUNT(*) AS n FROM buyers').get().n > 0);
});

test('sorumluyu yalnızca yönetici belirler', async () => {
  assert.equal((await call('POST', '/api/buyers', { ...CRITERIA, phone: undefined, owner_id: 3 }, as('kaan'))).status, 403);
  const res = await call('POST', '/api/buyers', { name: 'Ofisin alıcısı', deal: 'satilik', category: 'ticari', owner_id: 3 }, as('broker'));
  assert.equal(res.status, 201);
  assert.equal(res.body.owner_name, 'BAŞKA');
  assert.equal((await call('PUT', `/api/buyers/${ayse.id}`, { owner_id: 3 }, as('kaan'))).status, 403);
});

test('liste: danışman yalnızca kendi alıcılarını, yönetici tüm ofisi görür', async () => {
  const mine = await call('GET', '/api/buyers', undefined, as('kaan'));
  assert.deepEqual(mine.body.map((b) => b.id), [ayse.id]);
  const sneaky = await call('GET', '/api/buyers?scope=all', undefined, as('kaan'));
  assert.deepEqual(sneaky.body.map((b) => b.id), [ayse.id]);
  assert.equal((await call('GET', '/api/buyers', undefined, as('broker'))).body.length, 0);
  const all = await call('GET', '/api/buyers?scope=all', undefined, as('broker'));
  assert.equal(all.body.length, 5);
  assert.ok(all.body.every((b) => 'owner_name' in b && 'match_count' in b && 'follow_due' in b));
  assert.equal((await call('GET', '/api/buyers?scope=x', undefined, as('kaan'))).status, 400);
  assert.equal((await call('GET', '/api/buyers?status=x', undefined, as('kaan'))).status, 400);
});

test('liste: arama, durum süzgeci, eşleşme sayısı ve takip zamanı', async () => {
  const find = async (q) => (await call('GET', `/api/buyers?scope=all&q=${encodeURIComponent(q)}`, undefined, as('broker'))).body.map((b) => b.name);
  assert.deepEqual(await find('AYŞE'), ['Ayşe Yılmaz']);
  assert.deepEqual(await find('0532 111'), ['Ayşe Yılmaz']);
  assert.deepEqual(await find('gölbaşı'), ['Ayşe Yılmaz']);
  assert.deepEqual(await find("%' OR 1=1 --"), []);

  let row = (await call('GET', '/api/buyers', undefined, as('kaan'))).body[0];
  assert.equal(row.match_count, 4); // L1, L2, L6, L11
  assert.equal(row.follow_due, false);

  const past = await call('PUT', `/api/buyers/${ayse.id}`, { next_follow_at: '2024-01-05T09:00:00+03:00' }, as('kaan'));
  assert.equal(past.body.next_follow_at, '2024-01-05 06:00:00');
  assert.equal((await call('GET', '/api/buyers', undefined, as('kaan'))).body[0].follow_due, true);
  await call('PUT', `/api/buyers/${ayse.id}`, { next_follow_at: '2099-01-01 10:00:00' }, as('kaan'));
  assert.equal((await call('GET', '/api/buyers', undefined, as('kaan'))).body[0].follow_due, false);

  await call('PUT', `/api/buyers/${ayse.id}`, { status: 'buldu' }, as('kaan'));
  assert.equal((await call('GET', '/api/buyers', undefined, as('kaan'))).body.length, 0);
  assert.equal((await call('GET', '/api/buyers?status=buldu', undefined, as('kaan'))).body.length, 1);
  assert.equal((await call('GET', '/api/buyers?status=hepsi', undefined, as('kaan'))).body.length, 1);
  row = (await call('PUT', `/api/buyers/${ayse.id}`, { status: 'aktif', next_follow_at: null }, as('kaan'))).body;
  assert.equal(row.next_follow_at, null);
});

test('güncelleme: yalnızca gönderilen alan değişir, başkasının alıcısına dokunulmaz', async () => {
  db.prepare("UPDATE buyers SET updated_at = '2020-01-01 00:00:00' WHERE id = ?").run(ayse.id);
  const res = await call('PUT', `/api/buyers/${ayse.id}`, { note: 'Acelesi var' }, as('kaan'));
  assert.equal(res.status, 200);
  assert.equal(res.body.note, 'Acelesi var');
  assert.equal(res.body.districts, 'Çankaya,Gölbaşı');
  assert.equal(res.body.price_max, 5_000_000);
  assert.ok(res.body.updated_at > '2020-01-01 00:00:00');

  assert.equal((await call('PUT', `/api/buyers/${ayse.id}`, { price_min: 9_000_000 }, as('kaan'))).status, 400); // en az > en çok
  assert.equal((await call('PUT', `/api/buyers/${ayse.id}`, { name: ' ' }, as('kaan'))).status, 400);
  assert.equal((await call('PUT', `/api/buyers/${ayse.id}`, { note: 'x' }, as('baska'))).status, 403);
  assert.equal((await call('PUT', `/api/buyers/${ayse.id}`, { note: 'Yönetici notu' }, as('broker'))).status, 200);
  assert.equal((await call('PUT', '/api/buyers/9999', { note: 'x' }, as('kaan'))).status, 404);
  assert.equal((await call('PUT', '/api/buyers/abc', { note: 'x' }, as('kaan'))).status, 404);
});

test('eşleşmeler: semt, oda, bütçe ve m² kuralları; puan ve gerekçeler', async () => {
  const res = await call('GET', `/api/buyers/${ayse.id}/matches`, undefined, as('kaan'));
  assert.equal(res.status, 200);
  assert.equal(res.body.buyer.id, ayse.id);
  const office = Object.fromEntries(res.body.office.map((l) => [l.ref, l]));
  assert.deepEqual(Object.keys(office).sort(), ['L1', 'L11', 'L2', 'L6']);
  assert.deepEqual(res.body.office.map((l) => l.score), [100, 90, 85, 80]);
  assert.deepEqual(office.L1.reasons, ['Semt uyuyor', 'Oda sayısı uyuyor', 'Bütçeye uygun', 'm² uyuyor']);
  assert.equal(office.L1.state, null);
  assert.equal(office.L1.user_name, 'KAAN');
  assert.ok(office.L2.reasons.includes('Bütçenin %6 üstünde'));
  assert.equal(office.L2.score, 85);
  assert.equal(office.L6.score, 80); // bütçenin altında (-10), oda (-5) ve m² (-5) bilinmiyor
  assert.ok(office.L6.reasons.includes('Bütçenin %7 altında'));
  assert.equal(office.L11.score, 90);

  // Pazar: pasif, kiralık ve dövizli ilan gelmez; satıcı bilgisi içeren alan yok
  assert.deepEqual(res.body.market.map((m) => [m.title, m.score]), [['Pazar uyan', 100], ['Pazar ucuz', 90]]);
  const allowed = ['id', 'source', 'url', 'title', 'deal', 'category', 'seller_type', 'district', 'neighborhood', 'rooms', 'area',
    'price', 'currency', 'first_seen_at', 'score', 'reasons', 'state'];
  for (const m of res.body.market) assert.deepEqual(Object.keys(m).filter((k) => !allowed.includes(k)), []);

  assert.equal((await call('GET', `/api/buyers/${ayse.id}/matches`, undefined, as('baska'))).status, 403);
  assert.equal((await call('GET', `/api/buyers/${ayse.id}/matches`, undefined, as('broker'))).status, 200);
  assert.equal((await call('GET', '/api/buyers/9999/matches', undefined, as('kaan'))).status, 404);
});

test('eşleşme: ölçüt yoksa aynı tür ve kategorideki her ilan uyar; en çok 50 pazar ilanı döner', async () => {
  const b = (await call('POST', '/api/buyers', { name: 'Her şeye açık', deal: 'satilik', category: 'konut' }, as('kaan'))).body;
  const res = await call('GET', `/api/buyers/${b.id}/matches`, undefined, as('kaan'));
  assert.equal(res.body.office.length, 10); // L1-L7, L10-L12 (kiralık, pasif ve ticari hariç)
  // Bilgisi tam ilan 100 alır; oda ve m² yazmayan ilan alıcı bunları sormasa da 5'er puan kaybeder ve sona düşer
  const eksik = res.body.office.at(-1);
  assert.deepEqual([eksik.ref, eksik.score, eksik.reasons], ['L6', 90, ['Oda sayısı bilinmiyor', 'm² bilinmiyor']]);
  assert.ok(res.body.office.slice(0, -1).every((l) => l.score === 100 && l.reasons.length === 0));
  assert.equal(res.body.market.length, 3); // dövizli ilan bütçe yokken gelir

  const many = db.prepare(`INSERT INTO market_listings (source, source_ref, title, deal, category, district, price) VALUES ('csv', ?, 'Toplu', 'satilik', 'konut', 'Çankaya', 1000)`);
  for (let i = 0; i < 60; i++) many.run(`T${i}`);
  assert.equal((await call('GET', `/api/buyers/${b.id}/matches`, undefined, as('kaan'))).body.market.length, 50);
  db.exec("DELETE FROM market_listings WHERE source = 'csv'");
  assert.equal((await call('DELETE', `/api/buyers/${b.id}`, undefined, as('kaan'))).status, 204);
});

test('matchScore: tek yönlü sınırlar ve konut dışı kategoride oda süzgeci', () => {
  const buyer = { deal: 'satilik', category: 'ticari', districts: null, rooms: '3+1', price_min: null, price_max: 1000, area_min: 50, area_max: null };
  const item = { deal: 'satilik', category: 'ticari', district: null, rooms: '1+1', area: 60, price: 1000 };
  assert.deepEqual(matchScore(buyer, item), { score: 100, reasons: ['Bütçeye uygun', 'm² uyuyor'] }); // ticaride oda bakılmaz
  assert.equal(matchScore(buyer, { ...item, price: 1100 }).score, 85); // tam %10: içeride
  assert.equal(matchScore(buyer, { ...item, price: 1101 }), null);
  assert.equal(matchScore(buyer, { ...item, price: 0 }).score, 100);
  assert.equal(matchScore(buyer, { ...item, area: 45 }).score, 90);
  assert.equal(matchScore(buyer, { ...item, area: 44 }), null);
  assert.equal(matchScore(buyer, { ...item, area: 5000 }).score, 100);
  assert.equal(matchScore(buyer, { ...item, category: 'konut' }), null);
  assert.equal(matchScore({ ...buyer, districts: 'IĞDIR' }, { ...item, district: 'ığdır' }).score, 100);
  assert.equal(matchScore({ ...buyer, districts: 'IĞDIR' }, { ...item, district: 'Igdir' }), null);
});

test('eşleşme durumu: işaretlenir, değişir, kaldırılır; ilgilenmedi sayıdan düşer', async () => {
  const url = `/api/buyers/${ayse.id}/matches`;
  const state = async (kind, ref) => {
    const m = (await call('GET', url, undefined, as('kaan'))).body;
    return (kind === 'listing' ? m.office.find((l) => l.ref === ref) : m.market.find((x) => x.title === ref)).state;
  };
  assert.equal((await call('PUT', url, { kind: 'listing', target_id: 1, status: 'paylasildi' }, as('kaan'))).status, 200);
  assert.equal(await state('listing', 'L1'), 'paylasildi');
  await call('PUT', url, { kind: 'listing', target_id: 1, status: 'ilgilendi' }, as('kaan'));
  assert.equal(await state('listing', 'L1'), 'ilgilendi');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM buyer_matches WHERE buyer_id = ?').get(ayse.id).n, 1);

  await call('PUT', url, { kind: 'listing', target_id: 2, status: 'ilgilenmedi' }, as('kaan'));
  assert.equal((await call('GET', '/api/buyers', undefined, as('kaan'))).body[0].match_count, 3);
  assert.equal(await state('listing', 'L2'), 'ilgilenmedi'); // listede kalır, soluk gösterilir

  // Aynı numaralı pazar ilanı ayrı tutulur
  await call('PUT', url, { kind: 'market', target_id: 1, status: 'paylasildi' }, as('broker'));
  assert.equal(await state('market', 'Pazar uyan'), 'paylasildi');
  assert.equal(await state('listing', 'L1'), 'ilgilendi');

  await call('PUT', url, { kind: 'listing', target_id: 2, status: null }, as('kaan'));
  assert.equal(await state('listing', 'L2'), null);
  assert.equal((await call('GET', '/api/buyers', undefined, as('kaan'))).body[0].match_count, 4);

  assert.equal((await call('PUT', url, { kind: 'x', target_id: 1, status: 'ilgilendi' }, as('kaan'))).status, 400);
  assert.equal((await call('PUT', url, { kind: 'listing', target_id: 1, status: 'sevdi' }, as('kaan'))).status, 400);
  assert.equal((await call('PUT', url, { kind: 'listing', target_id: 9999, status: 'ilgilendi' }, as('kaan'))).status, 404);
  assert.equal((await call('PUT', url, { kind: 'market', target_id: '1 OR 1=1', status: 'ilgilendi' }, as('kaan'))).status, 404);
  assert.equal((await call('PUT', url, { kind: 'listing', target_id: 1, status: 'ilgilendi' }, as('baska'))).status, 403);
});

test('matchScore: ilanda oda ya da m² yazmıyorsa alıcı sormasa da puan düşer (oda yalnızca konutta)', () => {
  const buyer = { deal: 'satilik', category: 'konut', districts: null, rooms: null, price_min: null, price_max: null, area_min: null, area_max: null };
  const item = { deal: 'satilik', category: 'konut', district: null, rooms: null, area: null, price: null };
  assert.deepEqual(matchScore(buyer, item), { score: 90, reasons: ['Oda sayısı bilinmiyor', 'm² bilinmiyor'] });
  assert.deepEqual(matchScore(buyer, { ...item, rooms: '2+1' }), { score: 95, reasons: ['m² bilinmiyor'] });
  assert.deepEqual(matchScore(buyer, { ...item, area: 100 }), { score: 95, reasons: ['Oda sayısı bilinmiyor'] });
  assert.deepEqual(matchScore(buyer, { ...item, rooms: '2+1', area: 100 }), { score: 100, reasons: [] });
  const arazi = { ...buyer, category: 'arazi' };
  assert.deepEqual(matchScore(arazi, { ...item, category: 'arazi' }), { score: 95, reasons: ['m² bilinmiyor'] });
  assert.deepEqual(matchScore(arazi, { ...item, category: 'arazi', area: 900 }), { score: 100, reasons: [] });
});

test('kişi seçilen alıcıda telefon kişinin numarasıdır: başka numara reddedilir, kişide değişen numara alıcıya yansır', async () => {
  const wrong = await call('POST', '/api/buyers', { name: 'A', category: 'konut', contact_id: 1, phone: '0532 111 22 33' }, as('kaan'));
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.error, 'Telefon seçilen kişinin numarasıyla uyuşmuyor');
  const same = await call('POST', '/api/buyers', { name: 'A', category: 'konut', contact_id: 1, phone: '0546 496 26 38' }, as('kaan'));
  assert.equal(same.status, 201);
  assert.deepEqual([same.body.contact_id, same.body.phone], [1, '+905464962638']);

  // Telefonu olan alıcı sonradan başka kişiye bağlanırsa eski numara kalmaz
  const loose = (await call('POST', '/api/buyers', { name: 'B', category: 'konut', phone: '0533 444 55 66' }, as('kaan'))).body;
  assert.equal((await call('PUT', `/api/buyers/${loose.id}`, { contact_id: 1, phone: '0533 444 55 66' }, as('kaan'))).status, 400);
  const moved = await call('PUT', `/api/buyers/${loose.id}`, { contact_id: 1 }, as('kaan'));
  assert.deepEqual([moved.status, moved.body.contact_id, moved.body.phone], [200, 1, '+905464962638']);
  assert.equal(db.prepare('SELECT phone FROM buyers WHERE id = ?').get(loose.id).phone, '+905464962638');

  // Kişiler'de numara değişince alıcıda görünen (ve aranan) numara da değişir
  db.prepare("UPDATE contacts SET phone = '+905550001122' WHERE id = 1").run();
  try {
    assert.equal((await call('GET', `/api/buyers/${same.body.id}/matches`, undefined, as('kaan'))).body.buyer.phone, '+905550001122');
    const listed = (await call('GET', '/api/buyers?q=5550001122', undefined, as('kaan'))).body;
    assert.deepEqual(listed.map((x) => x.id).sort(), [same.body.id, loose.id].sort());
    assert.ok(listed.every((x) => x.phone === '+905550001122'));
    // Başka alan güncellenince saklanan numara da tazelenir, kişi bağı kopmaz
    const noted = await call('PUT', `/api/buyers/${loose.id}`, { note: 'Not' }, as('kaan'));
    assert.deepEqual([noted.body.contact_id, noted.body.phone], [1, '+905550001122']);
    assert.equal(db.prepare('SELECT phone FROM buyers WHERE id = ?').get(loose.id).phone, '+905550001122');
  } finally {
    db.prepare("UPDATE contacts SET phone = '+905464962638' WHERE id = 1").run();
  }
  // Kişi bağı kaldırılınca numara alıcıda kalır
  const freed = await call('PUT', `/api/buyers/${loose.id}`, { contact_id: null }, as('kaan'));
  assert.deepEqual([freed.body.contact_id, freed.body.phone], [null, '+905464962638']);
  for (const id of [same.body.id, loose.id]) assert.equal((await call('DELETE', `/api/buyers/${id}`, undefined, as('kaan'))).status, 204);
});

test('takip zamanı: takvimde olmayan gün kaydırılmaz, reddedilir; geçerli biçimler UTC olarak saklanır', async () => {
  const b = (await call('POST', '/api/buyers', { name: 'Takipli', category: 'arazi' }, as('kaan'))).body;
  const put = (v) => call('PUT', `/api/buyers/${b.id}`, { next_follow_at: v }, as('kaan'));
  for (const v of ['2026-02-31 10:00', '2026-02-30T10:00:00.000Z', '2027-02-29 10:00:00', '2026-04-31T08:00:00+03:00', '2026-13-01 10:00',
    '2026-00-10 10:00', '2026-05-00 10:00', '2026-05-10 24:00', '2026-05-10 10:60', '2026-05-10', 'Dec 3 2027 10:00', 20270101, '2101-01-01 10:00']) {
    const res = await put(v);
    assert.equal(res.status, 400, String(v));
    assert.equal(res.body.error, 'Takip zamanı geçersiz');
  }
  assert.equal((await call('GET', `/api/buyers/${b.id}/matches`, undefined, as('kaan'))).body.buyer.next_follow_at, null);
  for (const [v, want] of [['2028-02-29 10:00', '2028-02-29 10:00:00'], ['2026-12-31 23:59:59', '2026-12-31 23:59:59'],
    ['2026-12-06T10:00:00.000Z', '2026-12-06 10:00:00'], ['2026-03-01T01:30:00+03:00', '2026-02-28 22:30:00'], ['2026-05-10T10:00', '2026-05-10 10:00:00']]) {
    const res = await put(v);
    assert.deepEqual([res.status, res.body.next_follow_at], [200, want], v);
  }
  assert.equal((await put(null)).body.next_follow_at, null);
  assert.equal((await call('DELETE', `/api/buyers/${b.id}`, undefined, as('kaan'))).status, 204);
});

test('ilana uyan alıcılar: danışman kendi alıcılarını, yönetici hepsini görür', async () => {
  const other = (await call('POST', '/api/buyers', { name: 'Başkasının alıcısı', deal: 'satilik', category: 'konut', districts: 'Çankaya', price_max: 3_800_000 }, as('baska'))).body;
  const passive = (await call('POST', '/api/buyers', { name: 'Vazgeçen', deal: 'satilik', category: 'konut', status: 'vazgecti' }, as('kaan'))).body;

  const mine = await call('GET', '/api/listings/1/buyers', undefined, as('kaan'));
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.map((b) => [b.id, b.score, b.state]), [[ayse.id, 100, 'ilgilendi']]);
  const all = await call('GET', '/api/listings/1/buyers', undefined, as('broker'));
  assert.deepEqual(all.body.map((b) => [b.name, b.score]), [['Ayşe Yılmaz', 100], ['Başkasının alıcısı', 85]]);
  assert.deepEqual((await call('GET', '/api/listings/1/buyers', undefined, as('baska'))).body.map((b) => b.id), [other.id]);
  assert.deepEqual((await call('GET', '/api/listings/13/buyers', undefined, as('kaan'))).body, []); // ticari ilan
  assert.equal((await call('GET', '/api/listings/9999/buyers', undefined, as('kaan'))).status, 404);
  await call('DELETE', `/api/buyers/${passive.id}`, undefined, as('kaan'));
});

test('telefon değişince alıcı yeni numaranın kişisine bağlanır', async () => {
  const res = await call('PUT', `/api/buyers/${ayse.id}`, { phone: '+90 546 496 26 38' }, as('kaan'));
  assert.equal(res.body.contact_id, 1);
  const cleared = await call('PUT', `/api/buyers/${ayse.id}`, { phone: '' }, as('kaan'));
  assert.deepEqual([cleared.body.phone, cleared.body.contact_id], [null, null]);
});

test('silme: sahibi ya da yönetici siler, eşleşme işaretleri de gider', async () => {
  assert.equal((await call('DELETE', `/api/buyers/${ayse.id}`, undefined, as('baska'))).status, 403);
  assert.equal((await call('DELETE', `/api/buyers/${ayse.id}`, undefined, as('broker'))).status, 204);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM buyer_matches WHERE buyer_id = ?').get(ayse.id).n, 0);
  assert.equal((await call('DELETE', `/api/buyers/${ayse.id}`, undefined, as('kaan'))).status, 404);
  assert.equal((await call('GET', `/api/buyers/${ayse.id}/matches`, undefined, as('kaan'))).status, 404);
});
