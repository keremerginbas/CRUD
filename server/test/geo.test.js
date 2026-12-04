// İl / ilçe / mahalle listesi uçları, üye olurken bölge seçimi ve semt → mahalle eşleşmesi
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createApp } from '../src/app.js';
import { regionMatcher } from '../src/modules/market.js';
import { geo } from '../src/modules/geo.js';

let base, db, adminToken;
const config = { jwtSecret: 'test', timezone: 'Europe/Istanbul', disableJobs: true, pbx: { webhookSecret: 'hook' } };

async function call(method, path, body, token, root = base) {
  const res = await fetch(root + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
}
const get = (path, token) => call('GET', path, undefined, token);
const q = (o) => new URLSearchParams(o).toString();
let n = 0;
const signup = (regions, extra = {}) => {
  n += 1;
  return call('POST', '/api/auth/register', { name: `Aday ${n}`, email: `aday.${n}`, phone: '0532 123 45 67', password: 'uzunSifre1', specialties: ['konut'],
    ...(regions !== undefined && { regions }), ...extra });
};

before(async () => {
  db = openDb(':memory:');
  db.prepare('INSERT INTO users (name, role, email, password_hash, phone, extension) VALUES (?, ?, ?, ?, ?, ?)')
    .run('ADMIN', 'admin', 'admin@x.com', hashPassword('Sifre1234'), '+905050000001', '1001');
  const server = createApp({ db, provider: createMockProvider(), config, notify: async () => {} }).listen(0);
  server.unref();
  base = `http://127.0.0.1:${server.address().port}`;
  adminToken = (await call('POST', '/api/auth/login', { email: 'admin@x.com', password: 'Sifre1234' })).body.token;
});

test('yer listesi giriş yapmadan okunur: iller, ilçeler, mahalleler ve semtler', async () => {
  const cities = await get('/api/geo/cities');
  assert.equal(cities.status, 200);
  assert.equal(cities.body.cities.length, 81);
  assert.match(cities.headers.get('cache-control'), /public, max-age=\d+/);
  // Türkçe sıralama: Çanakkale, Çankırı, Çorum C'lerden sonra, D'den önce; İstanbul I'dan sonra
  const at = (name) => cities.body.cities.indexOf(name);
  assert.ok(at('Bursa') < at('Çanakkale') && at('Çorum') < at('Denizli'));
  assert.ok(at('Iğdır') < at('Isparta') && at('Isparta') < at('İstanbul') && at('İstanbul') < at('İzmir'));

  const districts = await get(`/api/geo/districts?${q({ city: 'Ankara' })}`);
  assert.equal(districts.status, 200);
  assert.ok(districts.body.districts.includes('Çankaya') && districts.body.districts.includes('Gölbaşı'));
  assert.match(districts.headers.get('cache-control'), /public/);
  // Yazım farkı (büyük harf) sorun olmaz, cevap listedeki yazımla gelir
  assert.equal((await get(`/api/geo/districts?${q({ city: 'ANKARA' })}`)).body.city, 'Ankara');

  const hoods = await get(`/api/geo/neighborhoods?${q({ city: 'Ankara', district: 'Çankaya' })}`);
  assert.equal(hoods.status, 200);
  assert.deepEqual(hoods.body.neighborhoods.find((h) => h.name === 'Çukurambar Mh.'), { name: 'Çukurambar Mh.', semt: ['Balgat'] });
  assert.ok(hoods.body.semts.includes('Balgat') && hoods.body.semts.includes('Ayrancı'));
  const names = hoods.body.neighborhoods.map((h) => h.name);
  assert.deepEqual(names, [...names].sort(new Intl.Collator('tr').compare));
  assert.equal(new Set(hoods.body.semts).size, hoods.body.semts.length);
});

test('yer listesi: eksik, bozuk ya da bilinmeyen değerler reddedilir', async () => {
  for (const path of ['/api/geo/districts', '/api/geo/districts?city=', '/api/geo/districts?city=a&city=b', '/api/geo/districts?city[x]=1',
    `/api/geo/districts?city=${'a'.repeat(61)}`, '/api/geo/districts?city=Ank%00ara', '/api/geo/neighborhoods?city=Ankara',
    '/api/geo/neighborhoods?district=Çankaya', '/api/geo/neighborhoods?city=Ankara&district[]=x']) {
    const r = await get(path);
    assert.equal(r.status, 400, path);
    assert.ok(r.body.error, path);
  }
  const unknown = await get(`/api/geo/districts?${q({ city: 'Atlantis' })}`);
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, 'İl bulunamadı');
  assert.equal((await get(`/api/geo/neighborhoods?${q({ city: 'Atlantis', district: 'Çankaya' })}`)).status, 404);
  const noDistrict = await get(`/api/geo/neighborhoods?${q({ city: 'Ankara', district: 'Kadıköy' })}`);
  assert.equal(noDistrict.status, 404);
  assert.equal(noDistrict.body.error, 'İlçe bulunamadı');
  assert.equal((await get(`/api/geo/districts?${q({ city: '__proto__' })}`)).status, 404);
});

test('yer listesi: aynı adresten çok istek gelirse bir süre durdurulur', async () => {
  const server = createApp({ db: openDb(':memory:'), provider: createMockProvider(), config: { ...config, geoRateLimit: 3 }, notify: async () => {} }).listen(0);
  server.unref();
  const root = `http://127.0.0.1:${server.address().port}`;
  const statuses = [];
  for (const path of ['/api/geo/cities', '/api/geo/districts?city=Ankara', '/api/geo/cities', '/api/geo/cities', '/api/geo/districts?city=Ankara']) {
    statuses.push((await call('GET', path, undefined, undefined, root)).status);
  }
  assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
  const blocked = await call('GET', '/api/geo/cities', undefined, undefined, root);
  assert.match(blocked.body.error, /fazla istek/);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
});

test('ctx.geo yardımcıları: var mı, resmi yazım, semtin mahalleleri', () => {
  assert.equal(geo.has('Ankara', 'Çankaya'), true);
  assert.equal(geo.has('ankara', 'ÇANKAYA', 'çukurambar mahallesi'), true);
  assert.equal(geo.has('Ankara', 'Çankaya', 'Balgat'), true);
  assert.equal(geo.has('Ankara', 'Çankaya', 'Uydurma Mh.'), false);
  assert.equal(geo.has('Ankara', 'Kadıköy'), false);
  assert.equal(geo.has(null, 'Çankaya'), false);
  assert.deepEqual(geo.resolve('ankara', 'çankaya', 'Çukurambar Mah.'), { city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar Mh.', kind: 'mahalle' });
  const balgat = geo.mahallesOfSemt('Ankara', 'Çankaya', 'Balgat');
  assert.ok(balgat.includes('Çukurambar Mh.') && balgat.includes('Kızılırmak Mh.') && !balgat.includes('Ayrancı Mh.'));
  assert.deepEqual(geo.mahallesOfSemt('Ankara', 'Çankaya', 'Çukurambar'), []);
  assert.deepEqual(geo.mahallesOfSemt('Ankara', 'Yok', 'Balgat'), []);
});

test('üye ol: başvuran kendi bölgesini seçer; yalnızca listedeki yerler kabul edilir', async () => {
  const missing = await signup(undefined);
  assert.equal(missing.status, 400);
  assert.match(missing.body.error, /bölge/i);
  assert.equal((await signup([])).status, 400);
  assert.equal((await signup('Ankara')).status, 400);

  const noCity = await signup([{ district: 'Çankaya' }]);
  assert.equal(noCity.status, 400);
  assert.match(noCity.body.error, /il seçin/);
  const badDistrict = await signup([{ city: 'Ankara', district: 'Kadıköy' }]);
  assert.equal(badDistrict.status, 400);
  assert.match(badDistrict.body.error, /listede yok/);
  assert.equal((await signup([{ city: 'Atlantis', district: 'Çankaya' }])).status, 400);
  const badHood = await signup([{ city: 'Ankara', district: 'Çankaya', neighborhood: '<b>Uydurma</b>' }]);
  assert.equal(badHood.status, 400);
  assert.match(badHood.body.error, /bulunamadı/);
  assert.equal((await signup([{ city: 'Ankara', district: 'Çankaya', neighborhood: 42 }])).status, 400);

  const eleven = ['Çankaya', 'Gölbaşı', 'Keçiören', 'Mamak', 'Etimesgut', 'Sincan', 'Yenimahalle', 'Altındağ', 'Pursaklar', 'Polatlı', 'Beypazarı']
    .map((district) => ({ city: 'Ankara', district }));
  const many = await signup(eleven);
  assert.equal(many.status, 400);
  assert.match(many.body.error, /En çok 10/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'pending'").get().n, 0);
  assert.equal((await signup(eleven.slice(0, 10))).status, 201);

  // Geçerli başvuru: yazım listedeki haline çevrilir, aynı yer iki kez yazıldıysa tek kayıt tutulur
  const ok = await signup([
    { city: 'ankara', district: 'ÇANKAYA', neighborhood: 'Çukurambar Mah.' },
    { city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar Mh.' },
    { city: 'Ankara', district: 'Çankaya', neighborhood: 'Balgat' },
    { city: 'Ankara', district: 'Gölbaşı' },
  ], { email: 'yeni.aday' });
  assert.equal(ok.status, 201);
  assert.deepEqual(ok.body, { pending: true });
  const expected = [
    { city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar Mh.', kind: 'mahalle' },
    { city: 'Ankara', district: 'Çankaya', neighborhood: 'Balgat', kind: 'semt' },
    { city: 'Ankara', district: 'Gölbaşı', neighborhood: null },
  ];

  // Yönetici bekleyen başvuruda seçilen bölgeleri görür, onaylamadan önce değiştirebilir
  const pending = (await get('/api/users', adminToken)).body.find((u) => u.email === 'yeni.aday');
  assert.equal(pending.status, 'pending');
  assert.deepEqual(pending.regions, expected);
  const changed = await call('PUT', `/api/users/${pending.id}/regions`, { regions: expected.slice(0, 2) }, adminToken);
  assert.equal(changed.status, 200);
  assert.equal((await call('POST', `/api/users/${pending.id}/approve`, undefined, adminToken)).body.regions.length, 2);

  // Danışman onaydan sonra kendi bölgesini değiştiremez: kendine ait böyle bir uç yok, yönetici ucu da kapalı
  const token = (await call('POST', '/api/auth/login', { email: 'yeni.aday', password: 'uzunSifre1' })).body.token;
  const mine = [{ city: 'Ankara', district: 'Keçiören' }];
  assert.equal((await call('PUT', `/api/users/${pending.id}/regions`, { regions: mine }, token)).status, 403);
  for (const [method, path] of [['PUT', '/api/me/regions'], ['POST', '/api/me/regions'], ['PUT', '/api/me']]) {
    assert.equal((await call(method, path, { regions: mine }, token)).status, 404, `${method} ${path}`);
  }
  await call('PUT', '/api/me/specialties', { specialties: ['konut'], regions: mine }, token);
  await call('PUT', '/api/me/santral', { regions: mine }, token);
  assert.deepEqual((await get('/api/me', token)).body.regions, expected.slice(0, 2));
});

test('semt seçilirse semte bağlı mahallelerin ilanları da görünür', () => {
  const l = (neighborhood, o = {}) => ({ city: 'Ankara', district: 'Çankaya', neighborhood, title: 'Satılık daire', ...o });
  const balgat = regionMatcher([{ city: 'Ankara', district: 'Çankaya', neighborhood: 'Balgat' }]);
  for (const hood of ['Çukurambar Mh.', 'Çukurambar Mah.', 'ÇUKURAMBAR MAHALLESİ', 'Kızılırmak Mh.', 'Balgat Mah.', 'Balgat']) assert.equal(balgat.matches(l(hood)), true, hood);
  assert.equal(balgat.matches(l('Ayrancı Mh.')), false);
  assert.equal(balgat.matches(l('Çukurambar Mh.', { district: 'Gölbaşı' })), false);
  assert.equal(balgat.matches(l('Çukurambar Mh.', { city: 'İzmir' })), false);
  assert.equal(balgat.matches(l(null)), false);
  assert.equal(balgat.matches(l(null, { title: "Balgat'ta 3+1 daire" })), true); // başlık kuralı aynen sürer

  // İli yazılmamış (eski, elle girilmiş) bölge semte genişletilmez: ilçe adları illerde tekrar eder, başka ilin semti karışmasın
  const noCity = regionMatcher([{ city: null, district: 'Çankaya', neighborhood: 'balgat' }]);
  assert.equal(noCity.matches(l('Kızılırmak Mh.')), false);
  assert.equal(noCity.matches(l('Çukurambar Mh.', { city: 'Mersin' })), false);
  assert.equal(noCity.matches(l('Balgat Mh.', { city: 'Mersin' })), true); // eski kural: mahalle adı tutuyorsa girer
  assert.deepEqual(geo.mahallesOfSemt(null, 'Merkez', 'Merkez'), []);
  // "Balgat Mah." yazıldıysa yalnızca o mahalle kastedilir
  const onlyHood = regionMatcher([{ city: 'Ankara', district: 'Çankaya', neighborhood: 'Balgat Mah.' }]);
  assert.equal(onlyHood.matches(l('Balgat Mahallesi')), true);
  assert.equal(onlyHood.matches(l('Çukurambar Mh.')), false);
  // Semt olmayan ad genişlemez
  assert.equal(regionMatcher([{ city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar' }]).matches(l('Kızılırmak Mh.')), false);
});

test('mahalle eki farklı yazılsa da "X Mh." bölgesi ilanla eşleşir', () => {
  const m = regionMatcher([{ city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar Mh.' }]);
  for (const hood of ['Çukurambar Mah.', 'Çukurambar Mh.', 'Çukurambar Mahallesi', 'çukurambar mah', 'ÇUKURAMBAR']) {
    assert.equal(m.matches({ city: 'Ankara', district: 'Çankaya', neighborhood: hood, title: 'Daire' }), true, hood);
  }
  assert.equal(m.matches({ city: 'Ankara', district: 'Çankaya', neighborhood: 'Kızılırmak Mh.', title: 'Daire' }), false);
});

test('yer listesi: istek sınırı vekil arkasında ziyaretçi başına sayılır', async () => {
  const server = createApp({ db: openDb(':memory:'), provider: createMockProvider(), config: { ...config, geoRateLimit: 3, trustedProxies: '127.0.0.1' }, notify: async () => {} }).listen(0);
  server.unref();
  const root = `http://127.0.0.1:${server.address().port}`;
  const from = async (ip) => (await fetch(`${root}/api/geo/cities`, { headers: { 'x-forwarded-for': ip } })).status;
  // Hepsi aynı vekilden (127.0.0.1) gelir ama ziyaretçiler farklıdır: biri sınırı doldurunca ötekiler etkilenmez
  const statuses = [];
  for (let i = 0; i < 8; i += 1) statuses.push(await from(`85.1.2.${i}`));
  assert.deepEqual(statuses, Array(8).fill(200));
  const one = [];
  for (let i = 0; i < 5; i += 1) one.push(await from('85.1.2.200'));
  assert.deepEqual(one, [200, 200, 200, 429, 429]);
  assert.equal(await from('198.51.100.7'), 200);
});

test('aynı adı taşıyan semt ve mahalle ayrı yerlerdir: seçilen tür saklanır ve ona göre eşleşir', async () => {
  // Kuşadası'nda "Davutlar" hem (eksiz yazılan) bir mahalle hem de birkaç mahalleyi kapsayan semt
  const l = (neighborhood) => ({ city: 'Aydın', district: 'Kuşadası', neighborhood, title: 'Satılık daire' });
  assert.deepEqual(geo.resolve('Aydın', 'Kuşadası', 'Davutlar', 'mahalle'), { city: 'Aydın', district: 'Kuşadası', neighborhood: 'Davutlar', kind: 'mahalle' });
  assert.equal(geo.resolve('Aydın', 'Kuşadası', 'Davutlar', 'semt').kind, 'semt');
  assert.equal(geo.resolve('Aydın', 'Kuşadası', 'Davutlar').kind, 'semt'); // tür yazılmamışsa eksiz ad semt sayılır
  assert.equal(geo.resolve('Ankara', 'Çankaya', 'Çukurambar', 'semt'), null); // semt değil
  assert.equal(geo.resolve('Ankara', 'Çankaya', 'Balgat Mah.', 'semt'), null);
  const asHood = regionMatcher([{ city: 'Aydın', district: 'Kuşadası', neighborhood: 'Davutlar', kind: 'mahalle' }]);
  assert.equal(asHood.matches(l('Davutlar')), true);
  assert.equal(asHood.matches(l('Caferli Mh.')), false);
  const asSemt = regionMatcher([{ city: 'Aydın', district: 'Kuşadası', neighborhood: 'Davutlar', kind: 'semt' }]);
  assert.equal(asSemt.matches(l('Davutlar')), true);
  assert.equal(asSemt.matches(l('Caferli Mh.')), true);

  // Üye ol: mahalle olarak seçilen "Davutlar" mahalle olarak saklanır; semt + aynı adlı mahalle birlikte seçilirse ikisi de kalır
  const both = [
    { city: 'Ankara', district: 'Çankaya', neighborhood: 'Balgat Mah.', kind: 'mahalle' },
    { city: 'Ankara', district: 'Çankaya', neighborhood: 'Balgat', kind: 'semt' },
    { city: 'Aydın', district: 'Kuşadası', neighborhood: 'Davutlar', kind: 'mahalle' },
  ];
  assert.equal((await signup(both, { email: 'ayni.ad' })).status, 201);
  const user = (await get('/api/users', adminToken)).body.find((u) => u.email === 'ayni.ad');
  assert.deepEqual(user.regions, [
    { city: 'Ankara', district: 'Çankaya', neighborhood: 'Balgat Mah.', kind: 'mahalle' },
    { city: 'Ankara', district: 'Çankaya', neighborhood: 'Balgat', kind: 'semt' },
    { city: 'Aydın', district: 'Kuşadası', neighborhood: 'Davutlar', kind: 'mahalle' },
  ]);
  assert.equal(regionMatcher(user.regions).matches({ city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar Mh.', title: 'Daire' }), true);
  assert.equal(regionMatcher(user.regions).matches(l('Caferli Mh.')), false);
  // Tür yazılmadan (eski istemci) da aynı: önce mahalle, sonra semt gelse bile semt düşmez; ters sırada da
  for (const list of [[both[0], both[1]], [both[1], both[0]]]) {
    const plain = list.map(({ kind, ...r }) => r);
    const saved = await call('PUT', `/api/users/${user.id}/regions`, { regions: plain }, adminToken);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.regions.length, 2);
    assert.equal(regionMatcher(saved.body.regions).matches({ city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar Mh.', title: 'Daire' }), true);
  }
  // Yönetici ucu türü saklar; geçersiz tür reddedilir; gerçekten aynı yer yine tek kayıt olur
  const kept = await call('PUT', `/api/users/${user.id}/regions`, { regions: [both[2], { ...both[2], neighborhood: 'DAVUTLAR' }, both[0], { ...both[0], neighborhood: 'Balgat Mh.' }] }, adminToken);
  assert.deepEqual(kept.body.regions, [both[2], both[0]]);
  assert.equal((await call('PUT', `/api/users/${user.id}/regions`, { regions: [{ ...both[2], kind: 'ülke' }] }, adminToken)).status, 400);
  assert.equal((await signup([{ ...both[2], kind: 'semt', neighborhood: 'Caferli Mh.' }])).status, 400);
});

test('üye ol: 10 sınırı tekrarlar ayıklandıktan sonra sayılır', async () => {
  const ten = ['Çankaya', 'Gölbaşı', 'Keçiören', 'Mamak', 'Etimesgut', 'Sincan', 'Yenimahalle', 'Altındağ', 'Pursaklar']
    .map((district) => ({ city: 'Ankara', district }));
  ten.push({ city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar Mh.' });
  const repeated = await signup([...ten, { city: 'ankara', district: 'ÇANKAYA', neighborhood: 'Çukurambar Mah.' }], { email: 'tekrarli' });
  assert.equal(repeated.status, 201);
  assert.equal((await get('/api/users', adminToken)).body.find((u) => u.email === 'tekrarli').regions.length, 10);
  const distinct = await signup([...ten, { city: 'Ankara', district: 'Polatlı' }]);
  assert.equal(distinct.status, 400);
  assert.match(distinct.body.error, /En çok 10/);
  // 20'den fazla ayrı bölge de aynı açıklamayla reddedilir; aşırı uzun liste hiç işlenmez
  const lots = (await call('GET', `/api/geo/districts?${q({ city: 'Ankara' })}`)).body.districts.map((district) => ({ city: 'Ankara', district }));
  assert.ok(lots.length > 20);
  assert.match((await signup(lots)).body.error, /En çok 10/);
  assert.match((await signup(Array(150).fill(ten[0]))).body.error, /En çok 10/);
});
