import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createApp } from '../src/app.js';

// Fotoğraflar depoya değil geçici klasöre yazılır
const mediaDir = mkdtempSync(join(tmpdir(), 'xre-portfoy-'));
after(() => rmSync(mediaDir, { recursive: true, force: true }));
const config = { jwtSecret: 'test', mediaDir, timezone: 'Europe/Istanbul', pbx: { webhookSecret: 'hook', huntGroupDestination: 'queue:karsilama' } };
let base, db, tokens = {};
const ids = {};

async function call(method, path, body, { token } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
}
const ago = (days) => `datetime('now', '-${days} days')`;
const portfolio = async (query = '', who = 'kaan') => (await call('GET', `/api/portfolio${query}`, null, { token: tokens[who] })).body;
const row = async (id, who = 'kaan') => (await portfolio('?status=hepsi', who)).rows.find((r) => r.id === id);

before(async () => {
  db = openDb(':memory:');
  const pw = hashPassword('Sifre1234');
  const add = db.prepare('INSERT INTO users (name, role, email, password_hash, phone) VALUES (?, ?, ?, ?, ?)');
  add.run('KAAN', 'danisman', 'kaan@x.com', pw, '+905050000000');
  add.run('BROKER', 'broker', 'broker@x.com', pw, '+905060000000');
  add.run('BAŞKA', 'danisman', 'baska@x.com', pw, '+905070000000');

  const app = createApp({ db, provider: createMockProvider(), config, notify: async () => {} });
  const server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  server.unref();
  for (const who of ['kaan', 'broker', 'baska']) {
    tokens[who] = (await call('POST', '/api/auth/login', { email: `${who}@x.com`, password: 'Sifre1234' })).body.token;
  }

  // Taze ve eksiksiz ilan (Kaan): sağlık 100
  ids.taze = (await call('POST', '/api/listings', {
    ref: 'T-1', title: 'Çankaya 3+1 daire', category: 'konut', deal: 'satilik', district: 'Çankaya', neighborhood: 'Ayrancı',
    rooms: '3+1', area: 100, price: 5000000, url: 'https://ornek.com/1',
  }, { token: tokens.kaan })).body.id;
  // 128 gündür yayında, bilgileri eksik, hiç revize edilmemiş (Kaan)
  ids.eski = (await call('POST', '/api/listings', { ref: 'E-1', title: 'Eski daire', category: 'konut', price: 3000000 }, { token: tokens.kaan })).body.id;
  db.exec(`UPDATE listings SET created_at = ${ago(128)} WHERE id = ${ids.eski}`);
  db.exec(`UPDATE listing_prices SET changed_at = ${ago(128)} WHERE listing_id = ${ids.eski}`);
  // Başka danışmanın kiralık dükkânı
  ids.dukkan = (await call('POST', '/api/listings', {
    ref: 'D-1', title: 'Kızılay dükkân', category: 'ticari', deal: 'kiralik', district: 'Kızılay', area: 80, price: 40000, url: 'https://ornek.com/3',
  }, { token: tokens.baska })).body.id;
});

test('giriş yapmadan portföy açılmaz', async () => {
  assert.equal((await call('GET', '/api/portfolio')).status, 401);
  assert.equal((await call('GET', `/api/listings/${ids.taze}/history`)).status, 401);
  assert.equal((await call('POST', `/api/listings/${ids.taze}/close`, { reason: 'satildi' })).status, 401);
  assert.equal((await call('POST', `/api/listings/${ids.taze}/reopen`)).status, 401);
});

test('taze ve eksiksiz ilanın sağlığı 100, uyarısı yok', async () => {
  const r = await row(ids.taze);
  assert.equal(r.health, 100);
  assert.deepEqual(r.flags, []);
  assert.equal(r.age_days, 0);
  assert.equal(r.per_m2, 50000);
  assert.equal(r.first_price, 5000000);
  assert.equal(r.price_changes, 0);
  assert.equal(r.last_price_change_at, null);
  assert.equal(r.price_delta_pct, 0);
  assert.equal(r.calls_30d, 0);
  assert.equal(r.market_avg_m2, null);
  assert.equal(r.market_pos_pct, null);
  assert.equal(r.user_name, 'KAAN');
});

test('eskimiş ve eksik ilan puan kaybeder, nedenleri yazılır', async () => {
  const r = await row(ids.eski);
  assert.equal(r.age_days, 128);
  // 100 - 45 (yaş) - 15 (revizyon yok) - 10 (arama yok) - 5×4 (m², oda, semt, bağlantı)
  assert.equal(r.health, 10);
  assert.deepEqual(r.flags, ['128 gündür yayında', '60 gündür fiyat revizyonu yok', '30 gündür arama yok',
    'm² girilmemiş', 'Oda sayısı girilmemiş', 'Semt girilmemiş', 'İlan bağlantısı yok']);
  assert.equal(r.per_m2, null);
});

test('yayın tarihi girilmişse yaş ondan hesaplanır; yaş kademeleri doğru', async () => {
  const stamp = (days) => new Date(Date.now() - days * 86400e3).toISOString().slice(0, 19).replace('T', ' ');
  const set = (days) => db.prepare('UPDATE listings SET published_at = ? WHERE id = ?').run(stamp(days), ids.taze);
  db.prepare("INSERT INTO calls (direction, customer_phone, user_id, listing_id) VALUES ('inbound', '+905551112233', 1, ?)").run(ids.taze);
  try {
    set(59);
    assert.equal((await row(ids.taze)).health, 100);
    set(60); // -15 yaş, -15 revizyon yok
    assert.equal((await row(ids.taze)).health, 70);
    set(95);
    assert.equal((await row(ids.taze)).health, 55);
    set(400);
    const r = await row(ids.taze);
    assert.equal(r.age_days, 400);
    assert.equal(r.health, 40);
    assert.equal(r.calls_30d, 1);
  } finally {
    db.prepare('UPDATE listings SET published_at = NULL WHERE id = ?').run(ids.taze);
    db.prepare('DELETE FROM calls WHERE listing_id = ?').run(ids.taze);
  }
});

test('fiyat revizyonu sayılır ve son 60 gündeki revizyon cezayı kaldırır', async () => {
  const put = await call('PUT', `/api/listings/${ids.eski}`, { price: 2700000 }, { token: tokens.kaan });
  assert.equal(put.status, 200);
  const r = await row(ids.eski);
  assert.equal(r.first_price, 3000000);
  assert.equal(r.price_changes, 1);
  assert.equal(r.price_delta_pct, -10);
  assert.ok(r.last_price_change_at);
  assert.equal(r.health, 25);
  assert.ok(!r.flags.includes('60 gündür fiyat revizyonu yok'));
  // Revizyon 70 gün önce yapıldıysa ceza geri gelir
  db.exec(`UPDATE listing_prices SET changed_at = ${ago(70)} WHERE listing_id = ${ids.eski} AND price = 2700000`);
  assert.equal((await row(ids.eski)).health, 10);
});

test('son 30 gündeki aramalar sayılır, eskiler sayılmaz', async () => {
  db.exec(`INSERT INTO calls (direction, customer_phone, user_id, listing_id, started_at) VALUES ('inbound', '+905551112233', 1, ${ids.eski}, ${ago(40)})`);
  assert.equal((await row(ids.eski)).calls_30d, 0);
  db.exec(`INSERT INTO calls (direction, customer_phone, user_id, listing_id, started_at) VALUES ('inbound', '+905551112233', 1, ${ids.eski}, ${ago(2)})`);
  const r = await row(ids.eski);
  assert.equal(r.calls_30d, 1);
  assert.ok(!r.flags.includes('30 gündür arama yok'));
  assert.equal(r.health, 20);
});

test('bölge ortalaması en az 3 benzer ilanla hesaplanır; %15 üstü puan düşürür', async () => {
  const add = db.prepare(`INSERT INTO market_listings (source, source_ref, title, deal, category, district, area, price, status)
    VALUES ('elle', ?, 'Benzer', ?, ?, ?, ?, ?, ?)`);
  add.run('m1', 'satilik', 'konut', 'Çankaya', 100, 4000000, 'aktif');
  add.run('m2', 'satilik', 'konut', 'ÇANKAYA', 100, 4000000, 'aktif');
  assert.equal((await row(ids.taze)).market_avg_m2, null); // 2 ilan yetmez
  add.run('m3', 'satilik', 'konut', 'Çankaya', 100, 4000000, 'aktif');
  // Sayılmayanlar: pasif, kiralık, başka semt, m²'siz, fiyatsız
  add.run('m4', 'satilik', 'konut', 'Çankaya', 100, 90000000, 'pasif');
  add.run('m5', 'kiralik', 'konut', 'Çankaya', 100, 90000000, 'aktif');
  add.run('m6', 'satilik', 'konut', 'Keçiören', 100, 90000000, 'aktif');
  add.run('m7', 'satilik', 'konut', 'Çankaya', null, 90000000, 'aktif');
  add.run('m8', 'satilik', 'konut', 'Çankaya', 100, 0, 'aktif');
  const r = await row(ids.taze);
  assert.equal(r.market_avg_m2, 40000);
  assert.equal(r.market_pos_pct, 25);
  assert.equal(r.health, 90);
  assert.deepEqual(r.flags, ['Bölge ortalamasının %25 üstünde']);
  // %15 ve altı ceza almaz
  db.exec(`UPDATE listings SET price = 4400000 WHERE id = ${ids.taze}`);
  const ok = await row(ids.taze);
  assert.equal(ok.market_pos_pct, 10);
  assert.equal(ok.health, 100);
  db.exec(`UPDATE listings SET price = 5000000 WHERE id = ${ids.taze}`);
});

test('kapsam, kategori, işlem türü ve arama filtreleri', async () => {
  assert.deepEqual((await portfolio('?scope=mine')).rows.map((r) => r.id).sort(), [ids.taze, ids.eski].sort());
  assert.equal((await portfolio('?scope=all')).rows.length, 3); // danışman tüm ofisi görebilir
  assert.deepEqual((await portfolio('?scope=mine', 'baska')).rows.map((r) => r.id), [ids.dukkan]);
  assert.deepEqual((await portfolio('?category=ticari')).rows.map((r) => r.id), [ids.dukkan]);
  assert.deepEqual((await portfolio('?deal=kiralik')).rows.map((r) => r.id), [ids.dukkan]);
  assert.deepEqual((await portfolio(`?q=${encodeURIComponent('ÇANKAYA')}`)).rows.map((r) => r.id), [ids.taze]);
  assert.deepEqual((await portfolio(`?q=${encodeURIComponent('ayrancı')}`)).rows.map((r) => r.id), [ids.taze]);
  assert.deepEqual((await portfolio(`?q=${encodeURIComponent('başka')}`)).rows.map((r) => r.id), [ids.dukkan]);
  assert.deepEqual((await portfolio(`?q=${encodeURIComponent("' OR 1=1 --")}`)).rows, []);
});

test('geçersiz filtre değerleri reddedilir', async () => {
  for (const query of ['?scope=herkes', '?status=x', '?category=villa', '?deal=takas', '?sort=id;DROP', '?sort=constructor', '?category=konut&category=ticari', '?scope=mine&scope=all']) {
    const res = await call('GET', `/api/portfolio${query}`, null, { token: tokens.kaan });
    assert.equal(res.status, 400, query);
    assert.ok(res.body.error);
  }
});

test('sıralama: yaş, fiyat, sağlık, en yeni', async () => {
  const order = async (sort) => (await portfolio(`?sort=${sort}`)).rows.map((r) => r.id);
  assert.equal((await order('age'))[0], ids.eski);
  assert.deepEqual(await order('price'), [ids.taze, ids.eski, ids.dukkan]);
  assert.equal((await order('health'))[0], ids.eski);
  assert.equal((await order('recent')).at(-1), ids.eski);
});

test('özet: sayılar, ortalamalar, yaş dağılımı ve kategori kırılımı', async () => {
  const { summary: s, rows } = await portfolio();
  assert.equal(s.active, 3);
  assert.equal(s.closed, 0);
  assert.equal(s.avg_age, Math.round(128 / 3));
  assert.equal(s.avg_health, Math.round(rows.reduce((t, r) => t + r.health, 0) / 3));
  assert.equal(s.flagged, 1);
  assert.equal(s.total_value, 5000000 + 2700000); // kiralık sayılmaz
  assert.deepEqual(s.aging, [{ label: '0-30', count: 2 }, { label: '31-60', count: 0 }, { label: '61-90', count: 0 },
    { label: '91-120', count: 0 }, { label: '120+', count: 1 }]);
  assert.deepEqual(s.by_category, [{ category: 'konut', satilik: 2, kiralik: 0 }, { category: 'ticari', satilik: 0, kiralik: 1 },
    { category: 'arazi', satilik: 0, kiralik: 0 }]);
  // Özet de filtreye uyar; boş kümede ortalama yok
  const empty = (await portfolio('?category=arazi')).summary;
  assert.equal(empty.active, 0);
  assert.equal(empty.avg_age, null);
  assert.equal(empty.avg_health, null);
  assert.equal(empty.total_value, 0);
});

test('ilanı yalnızca sahibi ya da yönetici kapatır; neden zorunlu', async () => {
  const path = `/api/listings/${ids.dukkan}/close`;
  assert.equal((await call('POST', path, { reason: 'kiralandi' }, { token: tokens.kaan })).status, 403);
  assert.equal((await call('POST', path, { reason: 'bilmem' }, { token: tokens.baska })).status, 400);
  assert.equal((await call('POST', path, {}, { token: tokens.baska })).status, 400);
  assert.equal((await call('POST', '/api/listings/9999/close', { reason: 'satildi' }, { token: tokens.broker })).status, 404);
  assert.equal((await call('POST', '/api/listings/abc/close', { reason: 'satildi' }, { token: tokens.broker })).status, 404);

  const res = await call('POST', path, { reason: 'kiralandi' }, { token: tokens.baska });
  assert.equal(res.status, 200);
  assert.equal(res.body.active, 0);
  assert.equal(res.body.close_reason, 'kiralandi');
  assert.ok(res.body.closed_at);
  assert.equal(res.body.health, null);
  assert.deepEqual(res.body.flags, []);
  assert.equal((await call('POST', path, { reason: 'cekildi' }, { token: tokens.baska })).status, 400); // zaten kapalı

  // Kapalı ilan varsayılan listede görünmez; kapalı ve hepsi filtrelerinde görünür
  const aktif = await portfolio();
  assert.ok(!aktif.rows.some((r) => r.id === ids.dukkan));
  assert.equal(aktif.summary.active, 2);
  assert.equal(aktif.summary.closed, 1);
  assert.deepEqual((await portfolio('?status=kapali')).rows.map((r) => r.id), [ids.dukkan]);
  assert.equal((await portfolio('?status=hepsi')).rows.length, 3);
  assert.equal((await portfolio('?status=hepsi&sort=health')).rows.at(-1).id, ids.dukkan);
});

test('kapalı ilanın yaşı kapanış gününde durur', async () => {
  db.exec(`UPDATE listings SET created_at = ${ago(50)}, closed_at = ${ago(20)} WHERE id = ${ids.dukkan}`);
  assert.equal((await row(ids.dukkan)).age_days, 30);
});

test('yeniden yayına alma: sahibi ya da yönetici', async () => {
  const path = `/api/listings/${ids.dukkan}/reopen`;
  assert.equal((await call('POST', path, null, { token: tokens.kaan })).status, 403);
  const res = await call('POST', path, null, { token: tokens.broker });
  assert.equal(res.status, 200);
  assert.equal(res.body.active, 1);
  assert.equal(res.body.closed_at, null);
  assert.equal(res.body.close_reason, null);
  assert.equal(typeof res.body.health, 'number');
  assert.equal((await call('POST', path, null, { token: tokens.broker })).status, 400); // zaten yayında
  // Yönetici başkasının ilanını da kapatabilir
  assert.equal((await call('POST', `/api/listings/${ids.dukkan}/close`, { reason: 'cekildi' }, { token: tokens.broker })).status, 200);
  assert.equal((await call('POST', path, null, { token: tokens.baska })).status, 200);
});

test('geçmiş: fiyatlar eskiden yeniye, aramalar yeniden eskiye', async () => {
  const res = await call('GET', `/api/listings/${ids.eski}/history`, null, { token: tokens.kaan });
  assert.equal(res.status, 200);
  assert.equal(res.body.listing.id, ids.eski);
  assert.equal(typeof res.body.listing.health, 'number');
  assert.deepEqual(res.body.prices.map((p) => p.price), [3000000, 2700000]);
  assert.equal(res.body.prices[0].user_name, 'KAAN');
  assert.equal(res.body.calls.length, 2);
  assert.ok(res.body.calls[0].started_at > res.body.calls[1].started_at);
  assert.equal(res.body.calls[0].listing_ref, 'E-1');
  assert.equal((await call('GET', '/api/listings/9999/history', null, { token: tokens.kaan })).status, 404);
});

test('geçmişte başka danışman yalnızca kendi aramalarını görür; en çok 50 arama', async () => {
  db.exec(`INSERT INTO calls (direction, customer_phone, user_id, listing_id) VALUES ('outbound', '+905559998877', 3, ${ids.eski})`);
  const path = `/api/listings/${ids.eski}/history`;
  const other = (await call('GET', path, null, { token: tokens.baska })).body;
  assert.equal(other.calls.length, 1);
  assert.equal(other.calls[0].user_id, 3);
  assert.equal(other.prices.length, 2);
  assert.equal((await call('GET', path, null, { token: tokens.kaan })).body.calls.length, 3); // ilan sahibi
  assert.equal((await call('GET', path, null, { token: tokens.broker })).body.calls.length, 3); // yönetici
  const add = db.prepare("INSERT INTO calls (direction, customer_phone, user_id, listing_id) VALUES ('inbound', '+905551112233', 1, ?)");
  for (let i = 0; i < 60; i++) add.run(ids.eski);
  assert.equal((await call('GET', path, null, { token: tokens.broker })).body.calls.length, 50);
});

test('yalnızca gün olarak girilen yayın tarihi de yaş hesabında çalışır', async () => {
  const day = new Date(Date.now() - 10 * 86400e3).toISOString().slice(0, 10);
  assert.equal((await call('PUT', `/api/listings/${ids.taze}`, { published_at: day }, { token: tokens.kaan })).status, 200);
  const r = await row(ids.taze);
  assert.ok(r.age_days === 10 || r.age_days === 9, `yaş ${r.age_days}`);
  assert.equal(typeof r.health, 'number');
});

test('eski "Yayında" düğmesiyle yeniden açılan ilanda eski kapanış tarihi yaşı dondurmaz', async () => {
  const id = (await call('POST', '/api/listings', {
    ref: 'Y-1', title: 'Yeniden açılan', category: 'konut', district: 'Çankaya', rooms: '2+1', area: 90, price: 2000000, url: 'https://ornek.com/y',
  }, { token: tokens.kaan })).body.id;
  db.exec(`UPDATE listings SET created_at = ${ago(200)} WHERE id = ${id}`);
  db.exec(`UPDATE listing_prices SET changed_at = ${ago(200)} WHERE listing_id = ${id}`);
  assert.equal((await call('POST', `/api/listings/${id}/close`, { reason: 'cekildi' }, { token: tokens.kaan })).status, 200);
  db.exec(`UPDATE listings SET closed_at = ${ago(190)} WHERE id = ${id}`);
  assert.equal((await row(id)).age_days, 10); // kapalıyken yaş kapanışta durur
  assert.equal((await call('PUT', `/api/listings/${id}`, { active: 1 }, { token: tokens.kaan })).status, 200);
  const r = await row(id);
  assert.equal(r.active, 1);
  assert.equal(r.age_days, 200);
  assert.equal(r.closed_at, null);
  assert.equal(r.close_reason, null);
  assert.ok(r.health <= 40, `sağlık ${r.health}`);
  assert.ok(r.flags.includes('200 gündür yayında'));
  assert.ok(r.flags.includes('60 gündür fiyat revizyonu yok'));
  db.exec(`DELETE FROM listing_prices WHERE listing_id = ${id}; DELETE FROM listings WHERE id = ${id}`);
});

test('bozuk yayın tarihi yaşı, özeti ve sıralamayı bozmaz; kayıt tarihine düşülür', async () => {
  const res = await call('POST', '/api/listings', {
    ref: 'B-1', title: 'Bozuk tarihli', category: 'arazi', district: 'Gölbaşı', area: 500, price: 1000000, url: 'https://ornek.com/b',
  }, { token: tokens.kaan });
  assert.equal(res.status, 201);
  const id = res.body.id;
  // Sunucu artık bozuk tarihi kabul etmiyor; eski kayıtlarda kalmış olabilecek bozuk değer doğrudan yazılır
  assert.equal((await call('PUT', `/api/listings/${id}`, { published_at: '2026-99-99' }, { token: tokens.kaan })).status, 400);
  db.exec(`UPDATE listings SET created_at = ${ago(40)}, published_at = '2026-99-99' WHERE id = ${id}`);
  for (const sort of ['age', 'recent', 'health', 'price']) {
    const all = await portfolio(`?sort=${sort}`);
    const r = all.rows.find((x) => x.id === id);
    assert.equal(r.age_days, 40);
    assert.ok(Number.isInteger(all.summary.avg_age), `ort. yaş ${all.summary.avg_age}`);
    assert.equal(all.summary.aging.reduce((t, a) => t + a.count, 0), all.summary.active);
    assert.ok(all.rows.every((x) => Number.isInteger(x.age_days)));
  }
  const byAge = (await portfolio('?sort=age')).rows.map((r) => r.age_days);
  assert.deepEqual(byAge, [...byAge].sort((a, b) => b - a));
  // Kapanış tarihi bozuk olsa da yaş sayı kalır
  db.exec(`UPDATE listings SET active = 0, closed_at = 'bozuk' WHERE id = ${id}`);
  assert.equal((await row(id)).age_days, 40);
  db.exec(`DELETE FROM listing_prices WHERE listing_id = ${id}; DELETE FROM listings WHERE id = ${id}`);
});

test('fiyat geçmişi olmayan eski ilanın ilk revizyonu kaybolmaz', async () => {
  // Fiyat geçmişi özelliğinden önce girilmiş ilan: listing_prices satırı yok
  const old = openDb(':memory:');
  old.prepare('INSERT INTO users (name, role, email, password_hash, phone) VALUES (?, ?, ?, ?, ?)').run('KAAN', 'danisman', 'kaan@x.com', hashPassword('Sifre1234'), '+905050000000');
  old.exec(`INSERT INTO listings (ref, title, category, price, user_id, created_at) VALUES ('ESKI-1', 'Eski kayıt', 'konut', 5000000, 1, ${ago(100)})`);
  old.exec("INSERT INTO listings (ref, title, category, user_id) VALUES ('ESKI-2', 'Fiyatsız', 'konut', 1)");
  const mk = () => createApp({ db: old, provider: createMockProvider(), config, notify: async () => {} });
  mk();
  const server = mk().listen(0); // ikinci açılış kaydı çoğaltmaz
  server.unref();
  const url = `http://127.0.0.1:${server.address().port}`;
  const req = async (method, path, body, token) => {
    const r = await fetch(url + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
    return r.json();
  };
  const { token } = await req('POST', '/api/auth/login', { email: 'kaan@x.com', password: 'Sifre1234' });
  assert.deepEqual(old.prepare('SELECT listing_id, price FROM listing_prices').all().map((p) => ({ ...p })), [{ listing_id: 1, price: 5000000 }]);
  await req('PUT', '/api/listings/1', { price: 4500000 }, token);
  const hist = await req('GET', '/api/listings/1/history', null, token);
  assert.deepEqual(hist.prices.map((p) => p.price), [5000000, 4500000]);
  assert.equal(hist.prices[0].user_name, 'KAAN');
  const r = hist.listing;
  assert.equal(r.first_price, 5000000);
  assert.equal(r.price_changes, 1);
  assert.equal(r.price_delta_pct, -10);
  assert.equal(r.age_days, 100);
  assert.ok(!r.flags.includes('60 gündür fiyat revizyonu yok'));
  server.close();
});

// ---- Fotoğraflar ----
// Geçerli sayılan en küçük JPEG: FF D8 FF ile başlar, FF D9 ile biter
const jpeg = (size = 400, fill = 7) => {
  const buf = Buffer.alloc(size, fill);
  buf[0] = 0xff; buf[1] = 0xd8; buf[2] = 0xff; buf[size - 2] = 0xff; buf[size - 1] = 0xd9;
  return buf;
};
const b64 = (buf) => buf.toString('base64');
const photoBody = (fill = 7) => ({ image: `data:image/jpeg;base64,${b64(jpeg(2000, fill))}`, thumb: b64(jpeg(300, fill)) });
const photos = (id, who = 'kaan') => call('GET', `/api/listings/${id}/photos`, null, { token: tokens[who] });
const addPhoto = (id, who = 'kaan', body = photoBody()) => call('POST', `/api/listings/${id}/photos`, body, { token: tokens[who] });
const diskFiles = () => (existsSync(join(mediaDir, 'listings')) ? readdirSync(join(mediaDir, 'listings')).sort() : []);
const fileOf = (url) => url.split('?')[0].split('/').pop();

test('fotoğraf uçları giriş ister', async () => {
  assert.equal((await call('GET', `/api/listings/${ids.taze}/photos`)).status, 401);
  assert.equal((await call('POST', `/api/listings/${ids.taze}/photos`, photoBody())).status, 401);
  assert.equal((await call('PUT', `/api/listings/${ids.taze}/photos/order`, { ids: [] })).status, 401);
  assert.equal((await call('DELETE', `/api/listings/${ids.taze}/photos/1`)).status, 401);
  assert.equal((await photos(9999)).status, 404);
  assert.equal((await addPhoto(9999)).status, 404);
});

test('fotoğraf yükleme: iki dosya diske yazılır, adresler imzalıdır, imzasız erişim 403', async () => {
  assert.deepEqual((await photos(ids.taze)).body, []);
  const res = await addPhoto(ids.taze);
  assert.equal(res.status, 201);
  assert.equal(res.body.position, 0);
  assert.deepEqual(Object.keys(res.body).sort(), ['id', 'position', 'thumb_url', 'url']);
  assert.match(res.body.url, /^\/media\/listings\/[a-f0-9]{24}\.jpg\?e=\d+&s=/);
  assert.match(res.body.thumb_url, /^\/media\/listings\/[a-f0-9]{24}\.t\.jpg\?e=\d+&s=/);

  const file = fileOf(res.body.url);
  assert.deepEqual(diskFiles(), [file, file.replace('.jpg', '.t.jpg')].sort());

  const full = await fetch(base + res.body.url);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), jpeg(2000));
  const small = await fetch(base + res.body.thumb_url);
  assert.equal(small.status, 200);
  assert.deepEqual(Buffer.from(await small.arrayBuffer()), jpeg(300));

  // İmzasız, bozuk imzalı ya da oturum anahtarıyla doğrudan erişim olmaz
  assert.equal((await fetch(`${base}/media/listings/${file}`)).status, 403);
  assert.equal((await fetch(base + res.body.url.replace(/s=.{4}/, 's=AAAA'))).status, 403);
  assert.equal((await fetch(`${base}/media/listings/${file}`, { headers: { authorization: `Bearer ${tokens.kaan}` } })).status, 403);

  // Herkes görebilir (portföy gibi); geçmişte de aynı biçimde gelir
  const seen = await photos(ids.taze, 'baska');
  assert.equal(seen.status, 200);
  assert.deepEqual(seen.body, [res.body]);
  const history = await call('GET', `/api/listings/${ids.taze}/history`, null, { token: tokens.baska });
  assert.deepEqual(history.body.photos, [res.body]);
  assert.deepEqual((await call('GET', `/api/listings/${ids.eski}/history`, null, { token: tokens.kaan })).body.photos, []);
});

test('JPEG olmayan, eksik ya da çok büyük fotoğraf reddedilir; diske bir şey yazılmaz', async () => {
  const before = diskFiles();
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(400, 1)]);
  const bad = async (body, status) => {
    const res = await addPhoto(ids.taze, 'kaan', body);
    assert.equal(res.status, status, JSON.stringify(body).slice(0, 80));
    assert.ok(res.body.error);
  };
  await bad({}, 400);
  await bad({ image: photoBody().image }, 400);
  await bad({ image: b64(png), thumb: photoBody().thumb }, 400);
  await bad({ image: photoBody().image, thumb: b64(png) }, 400);
  await bad({ image: 'bu bir fotoğraf değil!', thumb: photoBody().thumb }, 400);
  await bad({ image: 12345, thumb: photoBody().thumb }, 400);
  await bad({ image: { a: 1 }, thumb: ['x'] }, 400);
  // Sınırlar: büyük hali 1,5 MB, küçük kopya 150 KB
  await bad({ image: b64(jpeg(1.5 * 1024 * 1024 + 1)), thumb: photoBody().thumb }, 413);
  await bad({ image: photoBody().image, thumb: b64(jpeg(150 * 1024 + 1)) }, 413);
  // Gövde sınırını (4 MB) aşan istek de kabul edilmez
  assert.ok((await addPhoto(ids.taze, 'kaan', { image: b64(jpeg(3.2 * 1024 * 1024)), thumb: photoBody().thumb })).status >= 400);
  assert.deepEqual(diskFiles(), before);
  assert.equal((await photos(ids.taze)).body.length, 1);

  // Tam sınırdaki fotoğraf kabul edilir (sonra silinir)
  const edge = await addPhoto(ids.taze, 'kaan', { image: b64(jpeg(1.5 * 1024 * 1024)), thumb: b64(jpeg(150 * 1024)) });
  assert.equal(edge.status, 201);
  assert.equal((await call('DELETE', `/api/listings/${ids.taze}/photos/${edge.body.id}`, null, { token: tokens.kaan })).status, 200);
  assert.deepEqual(diskFiles(), before);
});

test('fotoğraf yetkisi: başka danışman ekleyemez, silemez, sıralayamaz; yönetici yapabilir', async () => {
  const [first] = (await photos(ids.taze)).body;
  const before = diskFiles();
  assert.equal((await addPhoto(ids.taze, 'baska')).status, 403);
  assert.equal((await call('DELETE', `/api/listings/${ids.taze}/photos/${first.id}`, null, { token: tokens.baska })).status, 403);
  assert.equal((await call('PUT', `/api/listings/${ids.taze}/photos/order`, { ids: [first.id] }, { token: tokens.baska })).status, 403);
  assert.deepEqual(diskFiles(), before);
  assert.equal((await photos(ids.taze)).body.length, 1);

  const byBroker = await addPhoto(ids.taze, 'broker', photoBody(9));
  assert.equal(byBroker.status, 201);
  assert.equal(byBroker.body.position, 1);
  const swapped = await call('PUT', `/api/listings/${ids.taze}/photos/order`, { ids: [byBroker.body.id, first.id] }, { token: tokens.broker });
  assert.equal(swapped.status, 200);
  assert.deepEqual(swapped.body.map((p) => [p.id, p.position]), [[byBroker.body.id, 0], [first.id, 1]]);
  const removed = await call('DELETE', `/api/listings/${ids.taze}/photos/${byBroker.body.id}`, null, { token: tokens.broker });
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.body.map((p) => [p.id, p.position]), [[first.id, 0]]);
  assert.deepEqual(diskFiles(), before);
});

test('sıralama: ilanın bütün fotoğrafları birer kez verilmeli; ilk sıradaki kapak olur', async () => {
  const [a] = (await photos(ids.taze)).body;
  const b = (await addPhoto(ids.taze, 'kaan', photoBody(2))).body;
  const c = (await addPhoto(ids.taze, 'kaan', photoBody(3))).body;
  assert.deepEqual([b.position, c.position], [1, 2]);
  // Başka ilanın fotoğrafı
  const other = (await addPhoto(ids.dukkan, 'baska', photoBody(4))).body;

  const order = (list) => call('PUT', `/api/listings/${ids.taze}/photos/order`, { ids: list }, { token: tokens.kaan });
  for (const wrong of [undefined, 'x', [], [a.id, b.id], [a.id, b.id, b.id], [a.id, b.id, c.id, other.id], [a.id, b.id, other.id],
    [a.id, b.id, String(c.id)], [a.id, b.id, 1.5], [a.id, b.id, null]]) {
    assert.equal((await order(wrong)).status, 400, JSON.stringify(wrong));
  }
  assert.deepEqual((await photos(ids.taze)).body.map((p) => p.id), [a.id, b.id, c.id]);

  const res = await order([c.id, a.id, b.id]);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.map((p) => [p.id, p.position]), [[c.id, 0], [a.id, 1], [b.id, 2]]);
  assert.deepEqual((await photos(ids.taze)).body, res.body);
  assert.equal((await photos(ids.dukkan)).body[0].id, other.id);
});

test('portföy satırında kapak adresi ve fotoğraf sayısı', async () => {
  const list = (await photos(ids.taze)).body;
  const r = await row(ids.taze);
  assert.equal(r.photo_count, 3);
  assert.equal(r.cover_url, list[0].thumb_url);
  assert.equal((await fetch(base + r.cover_url)).status, 200);
  assert.ok(!JSON.stringify(r).includes(mediaDir));
  assert.equal(r.file, undefined);
  const none = await row(ids.eski);
  assert.equal(none.photo_count, 0);
  assert.equal(none.cover_url, null);
  assert.equal((await row(ids.dukkan)).photo_count, 1);
});

test('silme: iki dosya da diskten gider, sıra yeniden numaralanır, kapak değişir', async () => {
  const [c, a, b] = (await photos(ids.taze)).body;
  const files = [fileOf(c.url), fileOf(c.thumb_url)];
  assert.ok(files.every((f) => existsSync(join(mediaDir, 'listings', f))));
  const del = (photoId, id = ids.taze) => call('DELETE', `/api/listings/${id}/photos/${photoId}`, null, { token: tokens.kaan });

  // Olmayan, bozuk ya da başka ilana ait fotoğraf silinmez
  const other = (await photos(ids.dukkan)).body[0];
  assert.equal((await del(99999)).status, 404);
  assert.equal((await del('abc')).status, 404);
  assert.equal((await del(other.id)).status, 404);
  assert.equal((await photos(ids.dukkan)).body.length, 1);

  const res = await del(c.id);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.map((p) => [p.id, p.position]), [[a.id, 0], [b.id, 1]]);
  assert.ok(files.every((f) => !existsSync(join(mediaDir, 'listings', f))));
  assert.equal((await fetch(base + c.url)).status, 404);
  assert.equal((await del(c.id)).status, 404);

  const r = await row(ids.taze);
  assert.equal(r.photo_count, 2);
  assert.equal(r.cover_url, a.thumb_url);
  // Diskte yalnızca kayıtlı fotoğrafların dosyaları kalır (her biri için iki dosya)
  assert.equal(diskFiles().length, db.prepare('SELECT COUNT(*) AS n FROM listing_photos').get().n * 2);
});

test('bir ilana en çok 12 fotoğraf eklenir; 13.sü 409', async () => {
  const start = (await photos(ids.taze)).body.length;
  for (let i = start; i < 12; i += 1) {
    const res = await addPhoto(ids.taze, 'kaan', photoBody(i));
    assert.equal(res.status, 201);
    assert.equal(res.body.position, i);
  }
  const before = diskFiles();
  const res = await addPhoto(ids.taze);
  assert.equal(res.status, 409);
  assert.match(res.body.error, /en çok 12/);
  assert.deepEqual(diskFiles(), before);
  assert.equal((await row(ids.taze)).photo_count, 12);
  // Biri silinince yeniden eklenebilir
  const last = (await photos(ids.taze)).body.at(-1);
  assert.equal((await call('DELETE', `/api/listings/${ids.taze}/photos/${last.id}`, null, { token: tokens.kaan })).status, 200);
  assert.equal((await addPhoto(ids.taze)).status, 201);
});

test('ilan no boş bırakılırsa panel çakışmayan kısa bir numara verir', async () => {
  const add = (body) => call('POST', '/api/listings', body, { token: tokens.kaan });
  const first = await add({ title: 'Numarasız ilan', category: 'konut' });
  assert.equal(first.status, 201);
  assert.match(first.body.ref, /^XRE-\d+$/);
  const second = await add({ ref: '   ', title: 'Boşluklu numara', category: 'arazi' });
  assert.match(second.body.ref, /^XRE-\d+$/);
  assert.notEqual(second.body.ref, first.body.ref);

  // Elle girilmiş bir XRE numarasının üstüne yazılmaz; sıradaki numara ondan sonra gelir
  const manual = await add({ ref: 'xre-500', title: 'Elle numaralı', category: 'konut' });
  assert.equal(manual.body.ref, 'xre-500');
  const after = await add({ title: 'Sonraki', category: 'konut' });
  assert.equal(after.body.ref, 'XRE-501');
  const refs = db.prepare('SELECT upper(ref) AS ref FROM listings').all().map((r) => r.ref);
  assert.equal(new Set(refs).size, refs.length);

  // Başlık yine zorunlu; girilen ilan no olduğu gibi kalır; düzenlemede ilan no boşaltılamaz
  const untitled = await add({ category: 'konut' });
  assert.equal(untitled.status, 400);
  assert.match(untitled.body.error, /Başlık/);
  assert.equal((await add({ ref: 'ELLE-9', title: 'Numaralı', category: 'konut' })).body.ref, 'ELLE-9');
  assert.equal((await call('PUT', `/api/listings/${first.body.id}`, { ref: '' }, { token: tokens.kaan })).status, 400);
});

test('panelin verdiği ilan no, ilanın numarası değişse ya da ilan silinse de bir daha kullanılmaz', async () => {
  const add = (body) => call('POST', '/api/listings', body, { token: tokens.kaan });
  const temp = await add({ title: 'Geçici numaralı', category: 'konut' });
  assert.match(temp.body.ref, /^XRE-\d+$/);
  const n = Number(temp.body.ref.slice(4));
  // Geçici numara gerçek ilan numarasıyla değiştirilir
  assert.equal((await call('PUT', `/api/listings/${temp.body.id}`, { ref: 'SAH-778899' }, { token: tokens.kaan })).status, 200);
  const next = await add({ title: 'Sonradan eklenen', category: 'konut' });
  assert.equal(next.body.ref, `XRE-${n + 1}`);
  // Hatalı istek numara harcamaz; en büyük numaralı ilan silinse de numarası geri gelmez
  assert.equal((await add({ title: 'Hatalı', category: 'yok' })).status, 400);
  db.prepare('DELETE FROM listings WHERE id = ?').run(next.body.id);
  assert.equal((await add({ title: 'Silinenden sonra', category: 'konut' })).body.ref, `XRE-${n + 2}`);
});
