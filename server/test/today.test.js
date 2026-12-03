import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createApp } from '../src/app.js';
import { trDay } from '../src/modules/index.js';

const config = {
  jwtSecret: 'test', timezone: 'Europe/Istanbul',
  pbx: { webhookSecret: 'hook', huntGroupDestination: 'queue:karsilama', customerAnnouncement: 'anons', huntIvr: true },
};
let base, db, tokens = {};
const KAAN = 1, BROKER = 2, BASKA = 3;

before(async () => {
  db = openDb(':memory:');
  const pw = hashPassword('Sifre1234');
  const add = db.prepare(`INSERT INTO users (name, role, email, password_hash, phone, extension) VALUES (?, ?, ?, ?, ?, ?)`);
  add.run('KAAN', 'danisman', 'kaan@x.com', pw, '+905050000000', '1001');
  add.run('BROKER', 'broker', 'broker@x.com', pw, '+905060000000', '1000');
  add.run('BAŞKA', 'danisman', 'baska@x.com', pw, '+905070000000', '1002');
  const app = createApp({ db, provider: createMockProvider(), config, bitrix: null, sms: { enabled: false }, notify: async () => {} });
  const server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  server.unref();
  for (const who of ['kaan', 'broker', 'baska']) {
    tokens[who] = (await call('POST', '/api/auth/login', { email: `${who}@x.com`, password: 'Sifre1234' })).body.token;
  }
});

beforeEach(() => {
  db.exec('DELETE FROM today_done; DELETE FROM calls; DELETE FROM appointments; DELETE FROM buyers; DELETE FROM listing_prices; DELETE FROM listings; DELETE FROM contacts;');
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
const today = (who = 'kaan', query = '') => call('GET', `/api/today${query}`, null, { token: tokens[who] });
const sqlTime = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
const ago = (ms) => sqlTime(new Date(Date.now() - ms));
const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
// Türkiye gününün sonu (23:59:59) ve başka bir günün belli bir Türkiye saati, UTC olarak
const endOfToday = () => `${trDay()} 20:59:59`;
const trAt = (dayOffset, hhmm) => sqlTime(new Date(Date.parse(`${trDay(new Date(Date.now() + dayOffset * DAY))}T${hhmm}:00Z`) - 3 * HOUR));

function addCall({ user = KAAN, phone = '+905301112233', direction = 'inbound', status = 'missed', at = ago(HOUR), outcome = null, note = null, contact = null }) {
  return Number(db.prepare(`INSERT INTO calls (direction, customer_phone, user_id, contact_id, status, started_at, outcome, outcome_note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(direction, phone, user, contact, status, at, outcome, note).lastInsertRowid);
}
const addAppt = ({ user = KAAN, due, status = 'open', name = 'AYŞE', note = null }) => Number(db.prepare(
  'INSERT INTO appointments (user_id, name, phone, due_at, note, status) VALUES (?, ?, ?, ?, ?, ?)').run(user, name, '+905320000001', due, note, status).lastInsertRowid);
const addBuyer = ({ owner = KAAN, follow, status = 'aktif' }) => Number(db.prepare(
  `INSERT INTO buyers (owner_id, name, phone, category, districts, price_max, status, next_follow_at) VALUES (?, 'ALICI ALİ', '+905330000002', 'konut', 'Çankaya', 5000000, ?, ?)`)
  .run(owner, status, follow).lastInsertRowid);
const addListing = ({ user = KAAN, created = ago(120 * DAY), published = null, active = 1 }) => Number(db.prepare(
  `INSERT INTO listings (ref, title, category, district, price, user_id, active, created_at, published_at) VALUES ('R1', 'Bahçeli 3+1', 'konut', 'Çankaya', 4500000, ?, ?, ?, ?)`)
  .run(user, active, created, published).lastInsertRowid);
const keys = (res) => res.body.items.map((i) => i.key);

test('oturum yoksa 401 döner', async () => {
  assert.equal((await call('GET', '/api/today')).status, 401);
  assert.equal((await call('PUT', '/api/today/done', { key: 'call:1', done: true })).status, 401);
});

test('boş günde sayılar sıfır, liste boş', async () => {
  const res = await today();
  assert.equal(res.status, 200);
  assert.equal(res.body.day, trDay());
  assert.equal(res.body.name, 'KAAN');
  assert.deepEqual(res.body.items, []);
  assert.deepEqual(res.body.kpis, { calls_today: 0, answered_today: 0, missed_today: 0, appointments_today: 0, callbacks_open: 0, buyers_due: 0, aging_listings: 0 });
  assert.equal(res.body.done_count, 0);
  assert.equal(res.body.total_count, 0);
});

test('cevapsız arama: müşteri başına en son arama, sonradan görüşüldüyse çıkmaz', async () => {
  db.prepare(`INSERT INTO contacts (name, phone, owner_id) VALUES ('MUSTAFA UTKU', '+905301112233', 1)`).run();
  addCall({ at: ago(5 * HOUR), contact: 1 });
  const latest = addCall({ at: ago(2 * HOUR), contact: 1, status: 'failed' });
  addCall({ phone: '+905309999999', at: ago(3 * HOUR) });            // sonradan arandı, görüşüldü
  addCall({ phone: '+905309999999', at: ago(HOUR), direction: 'outbound', status: 'completed' });
  addCall({ phone: '+905308888888', at: ago(4 * DAY) });             // 3 günden eski
  addCall({ phone: '+905307777777', user: BASKA });                  // başkasının araması
  addCall({ phone: '+905306666666', direction: 'outbound', status: 'failed' }); // giden arama cevapsız sayılmaz
  const res = await today();
  assert.deepEqual(keys(res), [`call:${latest}`]);
  const it = res.body.items[0];
  assert.equal(it.kind, 'missed');
  assert.equal(it.title, 'MUSTAFA UTKU');
  assert.equal(it.phone, '+905301112233');
  assert.equal(it.contact_id, 1);
  assert.equal(it.call_id, latest);
  assert.equal(it.done, false);
  assert.match(it.reason, /aradı, ulaşamadı$/);
});

test('cevapsız arama: sonraki cevapsız deneme işi kapatmaz, başkasının görüşmesi kapatır', async () => {
  const a = addCall({ phone: '+905301000001', at: ago(3 * HOUR) });
  addCall({ phone: '+905301000001', at: ago(HOUR), direction: 'outbound', status: 'failed' });
  addCall({ phone: '+905301000002', at: ago(3 * HOUR) });
  addCall({ phone: '+905301000002', at: ago(HOUR), direction: 'inbound', status: 'answered', user: BASKA });
  assert.deepEqual(keys(await today()), [`call:${a}`]);
});

test('cevapsız arama puanı gün geçtikçe düşer, açıklama Türkiye saatini yazar', async () => {
  const fresh = addCall({ phone: '+905301000001', at: ago(MIN) });
  const old = addCall({ phone: '+905301000002', at: trAt(-1, '14:20') });
  const res = await today();
  const byKey = Object.fromEntries(res.body.items.map((i) => [i.key, i]));
  assert.equal(byKey[`call:${fresh}`].score, 85);
  assert.equal(byKey[`call:${old}`].score, 80);
  assert.equal(byKey[`call:${old}`].reason, "Dün 14:20'de aradı, ulaşamadı");
  assert.equal(byKey[`call:${old}`].title, '+905301000002');
  assert.deepEqual(keys(res), [`call:${fresh}`, `call:${old}`]);
});

test('geri arama: "tekrar ara" denmiş ve sonra aranmamış müşteriler', async () => {
  const cb = addCall({ phone: '+905302000001', direction: 'outbound', status: 'completed', outcome: 'tekrar-ara', note: 'Akşam 6dan sonra', at: ago(2 * DAY) });
  addCall({ phone: '+905302000002', direction: 'outbound', status: 'completed', outcome: 'tekrar-ara', at: ago(2 * DAY) });
  addCall({ phone: '+905302000002', direction: 'outbound', status: 'failed', at: ago(DAY) });       // sonra arandı
  addCall({ phone: '+905302000003', direction: 'outbound', status: 'completed', outcome: 'tekrar-ara', at: ago(15 * DAY) }); // 14 günden eski
  addCall({ phone: '+905302000004', direction: 'outbound', status: 'completed', outcome: 'ilgileniyor', at: ago(DAY) });
  addCall({ phone: '+905302000005', direction: 'outbound', status: 'completed', outcome: 'tekrar-ara', at: ago(DAY), user: BASKA });
  const res = await today();
  assert.deepEqual(keys(res), [`cb:${cb}`]);
  assert.equal(res.body.items[0].kind, 'callback');
  assert.equal(res.body.items[0].score, 75);
  assert.match(res.body.items[0].subtitle, /Akşam 6dan sonra/);
  assert.equal(res.body.kpis.callbacks_open, 1);
});

test('randevular: bugünkü ve gecikmiş açık randevular, gecikmiş üstte', async () => {
  const late = addAppt({ due: ago(2 * DAY), note: 'Tapu konuşulacak' });
  const soon = addAppt({ due: endOfToday() });
  addAppt({ due: ago(8 * DAY) });                       // 7 günden eski
  addAppt({ due: ago(DAY), status: 'done' });
  addAppt({ due: ago(DAY), status: 'cancelled' });
  addAppt({ due: trAt(1, '10:00') });                   // yarın
  addAppt({ due: ago(HOUR), user: BASKA });
  const res = await today();
  assert.deepEqual(keys(res), [`appt:${late}`, `appt:${soon}`]);
  assert.deepEqual(res.body.items.map((i) => i.score), [95, 90]);
  assert.equal(res.body.items[0].appointment_id, late);
  assert.match(res.body.items[0].reason, /geçti/);
  assert.match(res.body.items[0].subtitle, /Tapu konuşulacak/);
  assert.equal(res.body.kpis.appointments_today, 1);
});

test('alıcı takibi: bugün ya da daha önce takip günü gelen aktif alıcılar', async () => {
  const due = addBuyer({ follow: endOfToday() });
  const late = addBuyer({ follow: ago(3 * DAY) });
  addBuyer({ follow: trAt(1, '00:30') });               // yarın
  addBuyer({ follow: null });
  addBuyer({ follow: ago(DAY), status: 'buldu' });
  addBuyer({ follow: ago(DAY), owner: BASKA });
  const res = await today();
  assert.deepEqual(keys(res).sort(), [`buyer:${due}`, `buyer:${late}`].sort());
  const it = res.body.items.find((i) => i.buyer_id === late);
  assert.equal(it.kind, 'buyer');
  assert.equal(it.score, 65);
  assert.match(it.reason, /gecikti/);
  assert.equal(it.phone, '+905330000002');
  assert.equal(res.body.kpis.buyers_due, 2);
});

test('eskiyen ilan: 90 günden eski, 60 gündür fiyatı değişmemiş aktif ilanlar', async () => {
  const stale = addListing({});
  const repriced = addListing({});
  db.prepare('INSERT INTO listing_prices (listing_id, price, changed_at) VALUES (?, 4000000, ?)').run(repriced, ago(10 * DAY));
  const oldPrice = addListing({});
  db.prepare('INSERT INTO listing_prices (listing_id, price, changed_at) VALUES (?, 4000000, ?)').run(oldPrice, ago(70 * DAY));
  addListing({ created: ago(30 * DAY) });                                  // yeni ilan
  addListing({ created: ago(200 * DAY), published: ago(20 * DAY) });       // yeni yayına çıkmış
  const republished = addListing({ created: ago(10 * DAY), published: ago(100 * DAY) });
  addListing({ active: 0 });
  addListing({ user: BASKA });
  const res = await today();
  assert.deepEqual(keys(res).sort(), [stale, oldPrice, republished].map((id) => `listing:${id}`).sort());
  const it = res.body.items.find((i) => i.listing_id === stale);
  assert.equal(it.score, 50);
  assert.equal(it.phone, null);
  assert.match(it.reason, /fiyatı gözden geçir/);
  assert.equal(res.body.kpis.aging_listings, 3);
});

test('eskiyen ilan: okunamayan yayın tarihi sayfayı düşürmez, eklenme tarihine bakılır', async () => {
  const broken = addListing({ created: ago(120 * DAY), published: '2025-01-15xyz' });
  const garbage = addListing({ created: ago(100 * DAY), published: 'bilinmiyor' });
  addListing({ created: ago(30 * DAY), published: '2025-01-15xyz' });       // tarihi bozuk ama ilan yeni: çıkmaz
  const dateOnly = addListing({ created: ago(5 * DAY), published: '2025-01-15' }); // yalnızca gün yazılmış: geçerli
  const res = await today();
  assert.equal(res.status, 200);
  assert.deepEqual(keys(res).sort(), [broken, garbage, dateOnly].map((id) => `listing:${id}`).sort());
  assert.match(res.body.items.find((i) => i.listing_id === broken).reason, /^120 gündür yayında/);
  assert.match(res.body.items.find((i) => i.listing_id === garbage).reason, /^100 gündür yayında/);
  assert.match(res.body.items.find((i) => i.listing_id === dateOnly).reason, /^\d{3,} gündür yayında/);
});

test('bozuk tarihli randevu sayfayı düşürmez', async () => {
  const bad = addAppt({ due: `${ago(2 * DAY).slice(0, 10)}xyz` }); // metin olarak "gecikmiş" aralığına düşer
  const res = await today();
  assert.equal(res.status, 200);
  assert.deepEqual(keys(res), [`appt:${bad}`]);
  assert.equal(res.body.items[0].reason, 'Randevu saati geçti');
});

test('işler puana göre sıralanır, günün arama sayıları doğru', async () => {
  addListing({});
  addBuyer({ follow: ago(DAY) });
  addCall({ phone: '+905302000001', direction: 'outbound', status: 'completed', outcome: 'tekrar-ara', at: ago(MIN) });
  addCall({ phone: '+905301000001', at: ago(MIN) });
  addAppt({ due: endOfToday() });
  addAppt({ due: ago(DAY) });
  addCall({ phone: '+905301000009', at: ago(2 * DAY), status: 'completed' }); // bugünün sayısına girmez
  const res = await today();
  assert.deepEqual(res.body.items.map((i) => i.kind), ['appointment', 'appointment', 'missed', 'callback', 'buyer', 'listing']);
  const scores = res.body.items.map((i) => i.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.equal(res.body.total_count, 6);
  assert.equal(res.body.kpis.calls_today, 2);
  assert.equal(res.body.kpis.answered_today, 1);
  assert.equal(res.body.kpis.missed_today, 1);
});

test('aynı müşteri hem cevapsız hem geri arama olarak iki kez çıkmaz', async () => {
  // "Tekrar ara" işaretli son arama da ulaşamamış: yalnızca cevapsız işi görünür
  const missed = addCall({ phone: '+905301000001', at: ago(HOUR), outcome: 'tekrar-ara' });
  assert.deepEqual(keys(await today()), [`call:${missed}`]);
});

test('tamam işaretleme: işaretlenir, sayılır, geri alınır; başkasını etkilemez', async () => {
  const id = addCall({ phone: '+905301000001' });
  addAppt({ due: endOfToday() });
  const put = (body, who = 'kaan') => call('PUT', '/api/today/done', body, { token: tokens[who] });
  const res = await put({ key: `call:${id}`, done: true });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { key: `call:${id}`, done: true, day: trDay() });
  assert.equal((await put({ key: `call:${id}`, done: true })).status, 200); // iki kez işaretlemek sorun değil
  let day = (await today()).body;
  assert.equal(day.done_count, 1);
  assert.equal(day.total_count, 2);
  assert.equal(day.items.find((i) => i.key === `call:${id}`).done, true);
  // Başka danışmanın işareti KAAN'ın gününe yansımaz
  await put({ key: day.items.find((i) => i.kind === 'appointment').key, done: true }, 'baska');
  assert.equal((await today()).body.done_count, 1);
  // Yönetici danışmanın gününde işareti görür
  assert.equal((await today('broker', `?user_id=${KAAN}`)).body.done_count, 1);
  assert.equal((await put({ key: `call:${id}`, done: false })).status, 200);
  day = (await today()).body;
  assert.equal(day.done_count, 0);
});

test('dünün işareti bugüne taşınmaz', async () => {
  const id = addCall({ phone: '+905301000001' });
  db.prepare('INSERT INTO today_done (user_id, day, item_key) VALUES (?, ?, ?)').run(KAAN, trDay(new Date(Date.now() - DAY)), `call:${id}`);
  db.prepare("INSERT INTO today_done (user_id, day, item_key) VALUES (?, '2020-01-01', 'call:1')").run(KAAN);
  assert.equal((await today()).body.items[0].done, false);
  // Yeni işaret eski kayıtları temizler
  await call('PUT', '/api/today/done', { key: `call:${id}`, done: true }, { token: tokens.kaan });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM today_done WHERE day = '2020-01-01'").get().n, 0);
});

test('tamam işaretleme: geçersiz girdiler reddedilir', async () => {
  const put = (body) => call('PUT', '/api/today/done', body, { token: tokens.kaan });
  for (const body of [
    {}, { key: 'call:1' }, { key: 'call:1', done: 'evet' }, { key: 'call:1', done: 1 }, { key: 'xyz:1', done: true },
    { key: 'call:abc', done: true }, { key: "call:1'; DROP TABLE today_done;--", done: true }, { key: 12, done: true },
    { key: ['call:1'], done: true }, { key: `call:${'9'.repeat(40)}`, done: true }, { key: ' call:1', done: true },
  ]) {
    const res = await put(body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.ok(res.body.error);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM today_done').get().n, 0);
});

test('yetki: danışman başkasının gününü göremez, yönetici görebilir', async () => {
  const id = addCall({ phone: '+905301000001' });
  assert.equal((await today('baska', `?user_id=${KAAN}`)).status, 403);
  assert.deepEqual((await today('baska')).body.items, []);
  assert.equal((await today('kaan', `?user_id=${KAAN}`)).status, 200); // kendi kimliği serbest
  const res = await today('broker', `?user_id=${KAAN}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.name, 'KAAN');
  assert.equal(res.body.user_id, KAAN);
  assert.deepEqual(keys(res), [`call:${id}`]);
  assert.equal((await today('broker')).body.name, 'BROKER');
  assert.equal((await today('broker', '?user_id=999')).status, 404);
  for (const bad of ['abc', '1%20OR%201=1', '-1', '1.5', '']) {
    assert.equal((await today('broker', `?user_id=${bad}`)).status, 400, bad);
  }
  assert.equal((await today('broker', '?user_id=1&user_id=3')).status, 400);
});
