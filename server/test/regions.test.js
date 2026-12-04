// Uzmanlık bölgesi: danışman Pazar'da yalnızca kendisine atanan bölgelerin ilanlarını görür; yöneticiler hepsini görür
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createApp } from '../src/app.js';
import { cleanRegions, regionMatcher } from '../src/modules/market.js';

let base, db;
const tokens = {};
const ids = {};
const L = {};

async function call(method, path, body, who) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(who && { authorization: `Bearer ${tokens[who]}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
}
const get = (path, who) => call('GET', path, undefined, who);
const setRegions = (who, regions, as = 'admin') => call('PUT', `/api/users/${ids[who]}/regions`, { regions }, as);
const titles = (r) => r.body.rows.map((l) => l.title).sort((a, b) => a.localeCompare(b, 'tr'));
let seq = 0;
function seed(o = {}) {
  seq += 1;
  const l = { title: `İlan ${seq}`, deal: 'satilik', category: 'konut', city: 'Ankara', district: 'Çankaya', neighborhood: null, area: 100, price: 4000000,
    status: 'aktif', source: 'test', ...o };
  return Number(db.prepare(`INSERT INTO market_listings (source, source_ref, title, deal, category, city, district, neighborhood, area, price, first_price, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(l.source, `r${seq}`, l.title, l.deal, l.category, l.city, l.district, l.neighborhood, l.area, l.price, l.price, l.status)
    .lastInsertRowid);
}

before(async () => {
  db = openDb(':memory:');
  const pw = hashPassword('Sifre1234');
  const add = db.prepare('INSERT INTO users (name, role, email, password_hash, phone, extension) VALUES (?, ?, ?, ?, ?, ?)');
  for (const [i, [who, role]] of [['kerem', 'danisman'], ['bos', 'danisman'], ['admin', 'admin'], ['broker', 'broker'], ['asistan', 'asistan']].entries()) {
    ids[who] = Number(add.run(who.toUpperCase(), role, `${who}@x.com`, pw, `+90505000000${i}`, `100${i}`).lastInsertRowid);
  }
  const app = createApp({ db, provider: createMockProvider(), config: { jwtSecret: 'test', timezone: 'Europe/Istanbul', disableJobs: true, pbx: { webhookSecret: 'hook' } }, notify: async () => {} });
  const server = app.listen(0);
  server.unref();
  base = `http://127.0.0.1:${server.address().port}`;
  for (const who of Object.keys(ids)) tokens[who] = (await call('POST', '/api/auth/login', { email: `${who}@x.com`, password: 'Sifre1234' })).body.token;

  L.cukur = seed({ title: 'A Çukurambar mahallesinde daire', neighborhood: 'Çukurambar Mah.' });
  L.semt = seed({ title: "B ÇUKURAMBAR'da 3+1 lüks daire", neighborhood: 'Kızılırmak Mh.' }); // semt adı yalnızca başlıkta
  L.yapisik = seed({ title: 'C Çukurambarlı sitede daire', neighborhood: 'Kızılırmak Mh.' }); // tam sözcük değil
  L.ayranci = seed({ title: 'D Ayrancı daire', neighborhood: 'Ayrancı Mahallesi' });
  L.yeni = seed({ title: 'E Bahçeli ev', neighborhood: 'Yeni Mah.' });
  L.pasif = seed({ title: 'F Çukurambar kalkmış ilan', neighborhood: 'Çukurambar', status: 'pasif' });
  L.golbasi = seed({ title: 'G Gölbaşı arsa Çukurambar yolu', district: 'Gölbaşı', neighborhood: 'İsaca Mh.', category: 'arazi', source: 'hepsiemlak' });
  L.izmir = seed({ title: 'H İzmir Çankaya daire', city: 'İzmir', district: 'ÇANKAYA', neighborhood: 'Çukurambar' });
  L.ilsiz = seed({ title: 'I İli yazılmamış daire', city: null, neighborhood: 'Ayrancı' });
});

test('yönetici, broker ve asistan bütün ilanları görür; bölge atansa da süzülmez', async () => {
  for (const who of ['admin', 'broker', 'asistan']) {
    const r = await get('/api/market?status=hepsi', who);
    assert.equal(r.body.total, 9, who);
    assert.equal(r.body.restricted, false);
    assert.equal(r.body.no_region, false);
    assert.equal((await get(`/api/market/${L.golbasi}`, who)).status, 200);
  }
  assert.equal((await setRegions('broker', [{ district: 'Gölbaşı' }])).status, 200);
  assert.equal((await get('/api/market?status=hepsi', 'broker')).body.total, 9);
  assert.equal((await get('/api/market/summary', 'broker')).body.total_active, 8);
});

test('bölgesi olmayan danışman: boş liste, boş özet ve no_region işareti', async () => {
  const list = await get('/api/market?status=hepsi', 'bos');
  assert.equal(list.status, 200);
  assert.deepEqual([list.body.total, list.body.rows, list.body.restricted, list.body.no_region, list.body.regions], [0, [], true, true, []]);
  const s = (await get('/api/market/summary', 'bos')).body;
  assert.deepEqual([s.total_active, s.new_7d, s.districts, s.sources, s.no_region], [0, 0, [], [], true]);
  assert.equal(s.signals.yeni, 0);
  assert.equal((await get(`/api/market/${L.cukur}`, 'bos')).status, 404);
  assert.equal((await call('PUT', `/api/market/${L.cukur}/follow`, { favorite: true }, 'bos')).status, 404);
  assert.equal((await get('/api/me', 'bos')).body.regions.length, 0);
});

test('yalnızca ilçe atanmış danışman o ilçenin bütün ilanlarını görür (il yazıldıysa o da tutmalı)', async () => {
  const saved = await setRegions('kerem', [{ city: 'ankara', district: 'çankaya' }]);
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.regions, [{ city: 'ankara', district: 'çankaya', neighborhood: null }]);
  assert.equal(saved.body.password_hash, undefined);
  const r = await get('/api/market?status=hepsi&limit=100', 'kerem');
  // Gölbaşı ve İzmir Çankaya yok; bölgede il yazılı olduğu için ili yazılmamış Çankaya ilanı da yok
  assert.deepEqual(r.body.rows.map((l) => l.id).sort((a, b) => a - b), [L.cukur, L.semt, L.yapisik, L.ayranci, L.yeni, L.pasif]);
  assert.equal((await get(`/api/market/${L.ilsiz}`, 'kerem')).status, 404);
  assert.equal(r.body.restricted, true);
  assert.equal(r.body.no_region, false);
  assert.deepEqual(r.body.regions, saved.body.regions);
  assert.deepEqual((await get('/api/me', 'kerem')).body.regions, saved.body.regions);
  assert.deepEqual((await get('/api/users', 'admin')).body.find((u) => u.id === ids.kerem).regions, saved.body.regions);
  // İl yazılmazsa aynı adlı iki ilçe de, ili yazılmamış ilan da gelir
  await setRegions('kerem', [{ district: 'Çankaya' }]);
  assert.equal((await get('/api/market?status=hepsi', 'kerem')).body.total, 8);
});

test('mahalle atanmış danışman: "Mah.", "Mh.", "Mahallesi" ekleri ve harf büyüklüğü fark etmez', async () => {
  await setRegions('kerem', [{ city: 'Ankara', district: 'Çankaya', neighborhood: 'AYRANCI MAH.' }, { city: 'Ankara', district: 'Çankaya', neighborhood: 'yeni mahallesi' }]);
  const r = await get('/api/market?status=hepsi', 'kerem');
  assert.deepEqual(r.body.rows.map((l) => l.id).sort((a, b) => a - b), [L.ayranci, L.yeni]);
  // Bölgede il yazılmadıysa ili boş ilan da gelir
  await setRegions('kerem', [{ district: 'Çankaya', neighborhood: 'Ayrancı' }]);
  assert.deepEqual((await get('/api/market?status=hepsi', 'kerem')).body.rows.map((l) => l.id).sort((a, b) => a - b), [L.ayranci, L.ilsiz]);
  await setRegions('kerem', [{ district: 'Gölbaşı', neighborhood: 'isaca' }]);
  assert.deepEqual((await get('/api/market', 'kerem')).body.rows.map((l) => l.id), [L.golbasi]);
  await setRegions('kerem', [{ district: 'Gölbaşı', neighborhood: 'Başka Mh.' }]);
  assert.equal((await get('/api/market', 'kerem')).body.total, 0);
});

test('semt adı başlıkta tam sözcük olarak geçiyorsa da eşleşir (Çankaya · Çukurambar)', async () => {
  await setRegions('kerem', [{ city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar' }]);
  const all = await get('/api/market?status=hepsi', 'kerem');
  // Mahallesi Çukurambar olanlar + başlığında "ÇUKURAMBAR'da" geçen; "Çukurambarlı" ve başka ilçedeki "Çukurambar yolu" gelmez
  assert.deepEqual(all.body.rows.map((l) => l.id).sort((a, b) => a - b), [L.cukur, L.semt, L.pasif]);
  assert.deepEqual(titles(await get('/api/market', 'kerem')), ['A Çukurambar mahallesinde daire', "B ÇUKURAMBAR'da 3+1 lüks daire"]);
  // Sayfalama ve toplam süzülmüş listeye göredir
  const page = await get('/api/market?status=hepsi&limit=1&offset=1&sort=price', 'kerem');
  assert.equal(page.body.total, 3);
  assert.equal(page.body.rows.length, 1);
});

test('süzgeç sorgu parametreleriyle aşılamaz', async () => {
  for (const qs of ['district=G%C3%B6lba%C5%9F%C4%B1', 'q=G%C3%B6lba%C5%9F%C4%B1', 'source=hepsiemlak', 'category=arazi', 'status=hepsi&signal=yeni', 'regions=', 'restricted=false&role=admin']) {
    const r = await get(`/api/market?${qs}`, 'kerem');
    assert.equal(r.status, 200, qs);
    assert.ok(r.body.rows.every((l) => [L.cukur, L.semt, L.pasif].includes(l.id)), qs);
  }
  assert.equal((await get('/api/market?district=G%C3%B6lba%C5%9F%C4%B1', 'kerem')).body.total, 0);
  assert.equal((await get('/api/market?district=G%C3%B6lba%C5%9F%C4%B1', 'admin')).body.total, 1);
});

test('ayrıntı: bölge dışındaki ilan 404 (olmayan ilanla aynı cevap); benzer ilanlar da süzülür', async () => {
  const outside = await get(`/api/market/${L.ayranci}`, 'kerem');
  const missing = await get('/api/market/999999', 'kerem');
  assert.equal(outside.status, 404);
  assert.deepEqual(outside.body, missing.body);
  assert.equal((await get(`/api/market/${L.golbasi}`, 'kerem')).status, 404);
  const inside = await get(`/api/market/${L.cukur}`, 'kerem');
  assert.equal(inside.status, 200);
  assert.deepEqual(inside.body.similar.map((l) => l.id), [L.semt]);
  // Yönetici aynı ilanda ilçedeki bütün benzerleri görür
  const forAdmin = await get(`/api/market/${L.cukur}`, 'admin');
  assert.ok(forAdmin.body.similar.length > 1);
  assert.ok(forAdmin.body.similar.some((l) => l.id === L.ayranci));
});

test('takip: bölge dışındaki ilan takip edilemez; bölge değişince eski takipler görünmez', async () => {
  assert.equal((await call('PUT', `/api/market/${L.ayranci}/follow`, { favorite: true }, 'kerem')).status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM market_follows WHERE user_id = ?').get(ids.kerem).n, 0);
  assert.equal((await call('PUT', `/api/market/${L.cukur}/follow`, { favorite: true }, 'kerem')).status, 200);
  assert.deepEqual((await get('/api/market?signal=takip', 'kerem')).body.rows.map((l) => l.id), [L.cukur]);
  assert.equal((await get('/api/market/summary', 'kerem')).body.signals.takip, 1);
  // Bölge değişti: eski takip kaydı duruyor ama artık dönmüyor
  await setRegions('kerem', [{ district: 'Gölbaşı' }]);
  assert.equal((await get('/api/market?signal=takip', 'kerem')).body.total, 0);
  assert.equal((await get('/api/market/summary', 'kerem')).body.signals.takip, 0);
  assert.equal((await call('PUT', `/api/market/${L.cukur}/follow`, { note: 'x' }, 'kerem')).status, 404);
  await setRegions('kerem', [{ city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar' }]);
  assert.equal((await get('/api/market?signal=takip', 'kerem')).body.total, 1);
});

test('özet sayıları ve ilçe/kaynak listeleri yalnızca bölgedeki ilanlardan çıkar', async () => {
  const mine = (await get('/api/market/summary', 'kerem')).body;
  assert.equal(mine.total_active, 2);
  assert.equal(mine.new_7d, 3);
  assert.equal(mine.signals.yeni, 2);
  assert.deepEqual(mine.districts.map((d) => [d.district, d.count]), [['Çankaya', 2]]);
  assert.deepEqual(mine.sources, ['test']);
  assert.equal(mine.restricted, true);
  assert.deepEqual(mine.regions, [{ city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar' }]);
  assert.equal((await get('/api/market/summary?category=arazi', 'kerem')).body.total_active, 0);
  const all = (await get('/api/market/summary', 'admin')).body;
  assert.equal(all.total_active, 8);
  assert.deepEqual(all.sources, ['hepsiemlak', 'test']);
  assert.equal(all.restricted, false);
});

test('bölgeyi yalnızca yöneticiler atar; danışman kendi bölgesini değiştiremez', async () => {
  assert.equal((await setRegions('kerem', [{ district: 'Gölbaşı' }], 'kerem')).status, 403);
  assert.equal((await setRegions('bos', [{ district: 'Gölbaşı' }], 'kerem')).status, 403);
  assert.equal((await call('PUT', `/api/users/${ids.kerem}/regions`, { regions: [] })).status, 401);
  // Kendi ayar uçları bölgeyi değiştirmez
  await call('PUT', '/api/me/santral', { regions: [{ district: 'Gölbaşı' }] }, 'kerem');
  await call('PUT', '/api/me/specialties', { specialties: ['konut'], regions: [{ district: 'Gölbaşı' }] }, 'kerem');
  assert.deepEqual((await get('/api/me', 'kerem')).body.regions, [{ city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar' }]);
  assert.equal((await get('/api/market/places', 'kerem')).status, 403);
  for (const who of ['broker', 'asistan']) assert.equal((await setRegions('bos', [{ district: 'Gölbaşı' }], who)).status, 200, who);
  assert.equal((await get('/api/market', 'bos')).body.total, 1);
  assert.equal((await setRegions('bos', [], 'admin')).body.regions.length, 0);
  assert.equal((await get('/api/market', 'bos')).body.no_region, true);
  assert.equal((await call('PUT', '/api/users/999999/regions', { regions: [] }, 'admin')).status, 404);
  assert.equal((await call('PUT', '/api/users/abc/regions', { regions: [] }, 'admin')).status, 404);
});

test('bölge listesi sıkı denetlenir: metin, uzunluk, denetim karakteri, yineleme, en çok 20', async () => {
  const bad = [
    undefined, 'Çankaya', { district: 'Çankaya' }, [null], ['Çankaya'], [[]], [{}], [{ district: '' }], [{ district: '   ' }], [{ district: 5 }],
    [{ district: ['Çankaya'] }], [{ district: 'Çankaya', neighborhood: 7 }], [{ district: 'Çankaya', city: {} }], [{ district: 'x'.repeat(81) }],
    [{ district: 'Çankaya', neighborhood: 'y'.repeat(81) }], [{ district: 'Çan\nkaya' }], [{ district: 'Çankaya', neighborhood: 'Çukur\u0000ambar' }],
    [{ district: 'Çankaya\u007f' }], [{ district: '...' }], [{ district: 'Çankaya', neighborhood: '---' }],
    Array.from({ length: 21 }, (_, i) => ({ district: `İlçe ${i}` })),
  ];
  for (const regions of bad) {
    const r = await setRegions('bos', regions);
    assert.equal(r.status, 400, JSON.stringify(regions));
    assert.ok(r.body.error);
  }
  assert.equal((await get('/api/me', 'bos')).body.regions.length, 0);
  // Kırpılır, boş alan null olur, aynı yer (harf/ek farkıyla) tek kayıt kalır
  const ok = await setRegions('bos', [
    { district: '  Çankaya ', neighborhood: ' Çukurambar  ', city: '' }, { district: 'ÇANKAYA', neighborhood: 'çukurambar mah.' },
    { district: 'Çankaya', neighborhood: null }, { district: 'x'.repeat(80), extra: 'yok sayılır' },
  ]);
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.regions, [
    { city: null, district: 'Çankaya', neighborhood: 'Çukurambar' }, { city: null, district: 'Çankaya', neighborhood: null },
    { city: null, district: 'x'.repeat(80), neighborhood: null },
  ]);
  assert.equal((await setRegions('bos', Array.from({ length: 20 }, (_, i) => ({ district: `İlçe ${i}` })))).body.regions.length, 20);
  await setRegions('bos', []);
  assert.equal(db.prepare('SELECT regions FROM users WHERE id = ?').get(ids.bos).regions, null);
  // Kullanıcı eklerken de aynı denetim
  const body = { email: 'yeni.kisi', name: 'Yeni Kişi', phone: '05051112233', role: 'danisman', specialties: ['konut'] };
  assert.equal((await call('POST', '/api/users', { ...body, regions: [{ district: 9 }] }, 'admin')).status, 400);
  const made = await call('POST', '/api/users', { ...body, regions: [{ district: 'Gölbaşı', neighborhood: 'İsaca Mh.' }] }, 'admin');
  assert.equal(made.status, 201);
  assert.deepEqual(made.body.user.regions, [{ city: null, district: 'Gölbaşı', neighborhood: 'İsaca Mh.' }]);
});

test('öneri listesi (yöneticiler): ilçeler, ?district= ile o ilçenin mahalleleri', async () => {
  const d = await get('/api/market/places', 'admin');
  assert.equal(d.status, 200);
  assert.deepEqual(d.body.places.map((p) => [p.city, p.district, p.neighborhood, p.count]).slice(0, 1), [['Ankara', 'Çankaya', null, 6]]);
  assert.ok(d.body.places.some((p) => p.city === 'İzmir' && p.count === 1));
  const n = await get(`/api/market/places?district=${encodeURIComponent('çankaya')}`, 'broker');
  // "Çukurambar Mah." ve "Çukurambar" tek satır; ilk yazım döner
  const cukur = n.body.places.find((p) => p.neighborhood.startsWith('Çukurambar') && p.city === 'Ankara');
  assert.equal(cukur.count, 2);
  assert.ok(n.body.places.every((p) => p.neighborhood));
  assert.equal((await get('/api/market/places?district=Yok', 'admin')).body.places.length, 0);
  assert.equal((await get(`/api/market/places?district=${'x'.repeat(81)}`, 'admin')).status, 400);
  assert.equal((await get('/api/market/places?district=a&district=b', 'admin')).status, 400);
});

test('eşleştirme kuralı (birim): Türkçe harfler, ekler, tam sözcük', () => {
  const m = (regions) => regionMatcher(cleanRegions(regions).regions).matches;
  const l = (o) => ({ city: 'Ankara', district: 'Çankaya', neighborhood: null, title: 'Daire', ...o });
  assert.equal(m([{ district: 'ÇANKAYA' }])(l()), true);
  assert.equal(m([{ district: 'Cankaya' }])(l()), true); // aksansız yazım da tutar
  assert.equal(m([{ district: 'Çankaya' }])(l({ district: 'Çankayalı' })), false);
  assert.equal(m([{ district: 'Çankaya' }])(l({ district: null })), false);
  assert.equal(m([{ city: 'İzmir', district: 'Çankaya' }])(l()), false);
  assert.equal(m([{ city: 'ANKARA', district: 'Çankaya' }])(l()), true);
  assert.equal(m([{ district: 'Ilgaz' }])(l({ district: 'ILGAZ' })), true);
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'İsaca' }])(l({ neighborhood: 'İSACA MH.' })), true);
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Yeniköy Mh.' }])(l({ neighborhood: 'Yeniköy Mahallesi' })), true);
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Yeni' }])(l({ neighborhood: 'Yeniköy Mh.' })), false);
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Çukurambar' }])(l({ title: 'Satılık, ÇUKURAMBAR-Kızılırmak 3+1' })), true);
  // Yer eki kesme işaretsiz de yazılır; türetmeler ("-lı") sayılmaz
  for (const t of ['ÇUKURAMBARDA SATILIK 3+1', 'Çukurambardan metroya 5 dk', 'Çukurambardaki en iyi site', "Çukurambar'da daire", 'daire çukurambarda']) {
    assert.equal(m([{ district: 'Çankaya', neighborhood: 'Çukurambar' }])(l({ neighborhood: 'Kızılırmak Mh.', title: t })), true, t);
  }
  for (const t of ['Çukurambarlı sitede', 'Çukurambarım', 'Yeniçukurambar', 'Çukurambardaydı']) {
    assert.equal(m([{ district: 'Çankaya', neighborhood: 'Çukurambar' }])(l({ neighborhood: 'Kızılırmak Mh.', title: t })), false, t);
  }
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Ayrancı' }])(l({ title: 'AYRANCIDA 2+1' })), true);
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Yukarı Dikmen' }])(l({ title: 'Yukarı Dikmende bahçeli' })), true);
  // Gündelik sözcük olan ya da çok kısa mahalle adları başlıkta aranmaz; mahalle alanı yine eşleşir
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Yeni Mah.' }])(l({ neighborhood: 'Ayrancı Mah.', title: 'Yeni yapılmış sıfır daire' })), false);
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Merkez' }])(l({ neighborhood: 'Ayrancı', title: 'Merkezi konumda, merkez de daire' })), false);
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Öz' }])(l({ neighborhood: 'Ayrancı', title: 'Öz mülk daire' })), false);
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Yeni Mah.' }])(l({ neighborhood: 'YENİ MAHALLESİ', title: 'Daire' })), true);
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Merkez' }])(l({ neighborhood: 'Merkez Mh.' })), true);
  // Bölgede il yazılıysa ilanın ili de tutmalı; ili boş ilan girmez
  assert.equal(m([{ city: 'Ankara', district: 'Çankaya' }])(l({ city: null })), false);
  assert.equal(m([{ city: 'Ankara', district: 'Çankaya' }])(l({ city: '' })), false);
  assert.equal(m([{ district: 'Çankaya' }])(l({ city: null })), true);
  // Yalnızca "Mah." yazılmış mahalle kabul edilmez
  for (const n of ['Mah.', 'mh', 'MAHALLESİ', ' Mahalle ']) assert.ok(cleanRegions([{ district: 'Çankaya', neighborhood: n }]).error, n);
  assert.equal(m([{ district: 'Çankaya', neighborhood: 'Çukurambar' }])(l({ district: 'Gölbaşı', title: 'Çukurambar' })), false);
  assert.equal(m([])(l()), false);
});

test('alıcı eşleşmeleri: pazar ilanları da bölgeye göre süzülür; bölge dışındaki ilan işaretlenemez', async () => {
  await setRegions('kerem', [{ city: 'Ankara', district: 'Çankaya', neighborhood: 'Çukurambar' }]);
  const mk = async (who) => (await call('POST', '/api/buyers', { name: `Alıcı ${who}`, deal: 'satilik', category: 'konut' }, who)).body.id;
  const [bk, bb] = [await mk('kerem'), await mk('bos')];
  const ids2 = async (id, who) => (await get(`/api/buyers/${id}/matches`, who)).body.market.map((m) => m.id).sort((a, b) => a - b);
  assert.deepEqual(await ids2(bk, 'kerem'), [L.cukur, L.semt]);
  assert.deepEqual(await ids2(bb, 'bos'), []); // bölgesi yok: hiç pazar ilanı gelmez
  // Yönetici aynı alıcıda bütün yayındaki konut ilanlarını görür
  assert.deepEqual(await ids2(bk, 'admin'), [L.cukur, L.semt, L.yapisik, L.ayranci, L.yeni, L.izmir, L.ilsiz]);
  const m = (await get(`/api/buyers/${bk}/matches`, 'kerem')).body.market[0];
  assert.equal(m.city, undefined);
  assert.ok(m.title && m.district);

  const mark = (id, target, who, status = 'ilgilenmedi') => call('PUT', `/api/buyers/${id}/matches`, { kind: 'market', target_id: target, status }, who);
  const outside = await mark(bk, L.ayranci, 'kerem');
  const missing = await mark(bk, 999999, 'kerem');
  assert.equal(outside.status, 404);
  assert.deepEqual(outside.body, missing.body);
  assert.equal((await mark(bk, L.ayranci, 'kerem', null)).status, 404);
  assert.equal((await mark(bb, L.cukur, 'bos')).status, 404);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM buyer_matches WHERE kind = 'market'").get().n, 0);
  assert.equal((await mark(bk, L.cukur, 'kerem')).status, 200);
  assert.equal((await mark(bk, L.ayranci, 'admin')).status, 200);
});

test('fiyat belirleme, bölge ortalaması ve son aktarım zamanı: danışmana bölge dışındaki ilanların bilgisi gitmez', async () => {
  // Keçiören: Etlik'te üç ilan (40.000 TL/m²), Ovacık'ta üç ilan (90.000 TL/m²)
  const etlik = [1, 2, 3].map((i) => seed({ title: `K Etlik ${i}`, district: 'Keçiören', neighborhood: 'Etlik Mah.' }));
  const ovacik = [1, 2, 3].map((i) => seed({ title: `K Ovacık GIZLI ${i}`, district: 'Keçiören', neighborhood: 'Ovacık', price: 9000000 }));
  await setRegions('kerem', [{ city: 'Ankara', district: 'Keçiören', neighborhood: 'Etlik' }]);
  const qs = `category=konut&deal=satilik&district=${encodeURIComponent('Keçiören')}`;

  const forAdmin = (await get(`/api/market/valuation?${qs}`, 'admin')).body;
  assert.equal(forAdmin.count, 6);
  assert.equal(forAdmin.comps.length, 6);
  assert.equal(forAdmin.hidden_comps, 0);
  const mine = await get(`/api/market/valuation?${qs}`, 'kerem');
  assert.equal(mine.status, 200);
  // Sayılar aynı (istatistik); tek tek ilanlar yalnızca kendi bölgesinden
  assert.deepEqual([mine.body.count, mine.body.per_m2], [forAdmin.count, forAdmin.per_m2]);
  assert.deepEqual(mine.body.comps.map((c) => c.id).sort((a, b) => a - b), etlik);
  assert.equal(mine.body.hidden_comps, 3);
  assert.ok(!JSON.stringify(mine.body).includes('GIZLI'));
  const none = (await get(`/api/market/valuation?${qs}`, 'bos')).body;
  assert.deepEqual([none.enough, none.comps, none.hidden_comps], [true, [], 6]);
  assert.ok(!JSON.stringify((await get(`/api/market/valuation?${qs}&neighborhood=${encodeURIComponent('Ovacık')}`, 'kerem')).body).includes('GIZLI'));

  // Bölge ortalaması: yönetici ilçenin tamamından (65.000), danışman yalnızca görebildiği ilanlardan (40.000)
  const a = (await get(`/api/market/${etlik[0]}`, 'admin')).body;
  assert.deepEqual([a.district_avg_m2, a.pos_pct, a.signals.includes('ort-alti')], [65000, -38.5, true]);
  const k = (await get(`/api/market/${etlik[0]}`, 'kerem')).body;
  assert.deepEqual([k.district_avg_m2, k.pos_pct, k.signals.includes('ort-alti')], [40000, 0, false]);
  assert.ok(k.similar.every((x) => x.district_avg_m2 === 40000));
  const list = (await get('/api/market', 'kerem')).body;
  assert.deepEqual(list.rows.map((l) => l.id).sort((x, y) => x - y), etlik);
  assert.ok(list.rows.every((l) => l.district_avg_m2 === 40000 && !l.signals.includes('ort-alti')));
  assert.equal((await get('/api/market?signal=ort-alti', 'kerem')).body.total, 0);
  assert.equal((await get('/api/market?signal=ort-alti', 'admin')).body.total, 3);
  const s = (await get('/api/market/summary', 'kerem')).body;
  assert.equal(s.signals.ort_alti, 0);
  assert.ok(s.last_ingest_at);
  assert.equal((await get('/api/market/summary', 'admin')).body.signals.ort_alti, 3);
  // Bölgesi olmayan danışmana son aktarım zamanı da verilmez
  assert.equal((await get('/api/market/summary', 'bos')).body.last_ingest_at, null);
  assert.ok((await get('/api/market/summary', 'admin')).body.last_ingest_at);
  assert.equal(ovacik.length, 3);
});
