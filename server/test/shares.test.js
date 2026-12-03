import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createApp } from '../src/app.js';
import { proxyAware, slugify, vcard } from '../src/modules/shares.js';

const mediaDir = mkdtempSync(join(tmpdir(), 'xre-paylasim-'));
after(() => rmSync(mediaDir, { recursive: true, force: true }));
const config = { jwtSecret: 'test', mediaDir, timezone: 'Europe/Istanbul', pbx: { webhookSecret: 'hook', huntGroupDestination: 'queue:karsilama' } };
let base, db, tokens = {};
const ids = {};
let ipSeq = 0;

// Her girişsiz istek ayrı bir ziyaretçi adresinden gelir (sunucu yerel vekilin X-Forwarded-For değerine bakar)
async function call(method, path, body, { token, ip, ua } = {}) {
  const res = await fetch(base + path, {
    method, redirect: 'manual',
    headers: {
      'content-type': 'application/json', 'x-forwarded-for': ip ?? `198.51.100.${(ipSeq += 1) % 250}`,
      ...(ua !== undefined && { 'user-agent': ua }), ...(token && { authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
}
const jpeg = (size = 400, fill = 7) => {
  const buf = Buffer.alloc(size, fill);
  buf[0] = 0xff; buf[1] = 0xd8; buf[2] = 0xff; buf[size - 2] = 0xff; buf[size - 1] = 0xd9;
  return buf;
};
const share = async (listing, who = 'kaan', body = {}) => call('POST', `/api/listings/${listing}/shares`, body, { token: tokens[who] });
const shares = async (listing, who = 'kaan') => (await call('GET', `/api/listings/${listing}/shares`, null, { token: tokens[who] })).body;

before(async () => {
  db = openDb(':memory:');
  const pw = hashPassword('Sifre1234');
  const add = db.prepare('INSERT INTO users (name, role, email, password_hash, phone, forward_phone) VALUES (?, ?, ?, ?, ?, ?)');
  ids.kaan = Number(add.run('KAAN İNCE', 'danisman', 'kaan@x.com', pw, '+905051112233', '+905059998877').lastInsertRowid);
  ids.broker = Number(add.run('BROKER', 'broker', 'broker@x.com', pw, '+905060000000', null).lastInsertRowid);
  ids.baska = Number(add.run('BAŞKA <b>KİŞİ</b>', 'danisman', 'baska@x.com', pw, '+905070000000', null).lastInsertRowid);
  // Şirket hatları: Kaan'ın kişisel hattı ve karşılama hattı
  db.prepare("INSERT INTO numbers (did, type, user_id, label) VALUES ('+903125550101', 'personal', ?, 'Kaan hattı')").run(ids.kaan);
  db.prepare("INSERT INTO numbers (did, type, user_id, label) VALUES ('4440312', 'hunt', NULL, 'Karşılama')").run();

  const app = createApp({ db, provider: createMockProvider(), config, notify: async () => {} });
  const server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  server.unref();
  for (const who of ['kaan', 'broker', 'baska']) {
    tokens[who] = (await call('POST', '/api/auth/login', { email: `${who}@x.com`, password: 'Sifre1234' })).body.token;
  }
  ids.daire = (await call('POST', '/api/listings', {
    ref: 'GIZLI-REF-1', title: 'Çankaya 3+1 <script>alert(1)</script> daire', category: 'konut', deal: 'satilik', district: 'Çankaya', neighborhood: 'Ayrancı',
    rooms: '3+1', area: 120, price: 5000000, url: 'https://ornek.com/1', description: 'Geniş salon.\nMetroya yakın & "ferah" <img src=x>',
  }, { token: tokens.kaan })).body.id;
  ids.dukkan = (await call('POST', '/api/listings', {
    ref: 'D-1', title: 'Kızılay dükkân', category: 'ticari', deal: 'kiralik', district: 'Kızılay', area: 80, price: 40000,
  }, { token: tokens.baska })).body.id;
  ids.paylasilmamis = (await call('POST', '/api/listings', { ref: 'P-1', title: 'Paylaşılmamış arsa', category: 'arazi', price: 900000 }, { token: tokens.kaan })).body.id;
});

test('giriş yapmadan panel uçları açılmaz', async () => {
  assert.equal((await call('GET', `/api/listings/${ids.daire}/shares`)).status, 401);
  assert.equal((await call('POST', `/api/listings/${ids.daire}/shares`, {})).status, 401);
  assert.equal((await call('DELETE', '/api/shares/1')).status, 401);
  assert.equal((await call('GET', '/api/me/card')).status, 401);
  assert.equal((await call('PUT', '/api/me/card', { enabled: true })).status, 401);
  assert.equal((await call('POST', '/api/me/card/photo', { image: 'x' })).status, 401);
});

test('danışman yalnızca kendi ilanını paylaşır; yönetici herkesinkini', async () => {
  assert.equal((await share(ids.daire, 'baska')).status, 403);
  assert.equal((await call('GET', `/api/listings/${ids.daire}/shares`, null, { token: tokens.baska })).status, 403);
  assert.equal((await share(999999)).status, 404);
  const mine = await share(ids.daire, 'kaan', { note: 'Ahmet Bey\'e gönderildi' });
  assert.equal(mine.status, 201);
  assert.match(mine.body.token, /^[A-Za-z0-9_-]{22,}$/);
  assert.equal(mine.body.path, `/p/${mine.body.token}`);
  assert.equal(mine.body.views, 0);
  assert.equal(mine.body.show_price, true);
  ids.share = mine.body.id; ids.token = mine.body.token;
  const byBroker = await share(ids.dukkan, 'broker');
  assert.equal(byBroker.status, 201);
  ids.brokerShare = byBroker.body.id; ids.brokerToken = byBroker.body.token;
  assert.notEqual(byBroker.body.token, mine.body.token);
  assert.equal((await share(ids.daire, 'kaan', { expires_days: 0 })).status, 400);
  assert.equal((await share(ids.daire, 'kaan', { expires_days: 'yarın' })).status, 400);
  assert.equal((await share(ids.daire, 'kaan', { buyer_id: 12345 })).status, 400);
});

test('ilan sayfası: bilgiler kaçırılarak yazılır, gizli alanlar ve cep numarası görünmez', async () => {
  db.exec(`UPDATE listing_prices SET price = 5555555 WHERE listing_id = ${ids.daire}`);
  const res = await call('GET', `/p/${ids.token}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  const html = res.body;
  assert.ok(html.includes('Çankaya 3+1 &lt;script&gt;alert(1)&lt;/script&gt; daire'));
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('<img src=x>'));
  assert.ok(html.includes('&amp; &quot;ferah&quot; &lt;img src=x&gt;'));
  assert.ok(html.includes('5.000.000 ₺'));
  for (const chip of ['Satılık', 'Konut', '3+1', '120 m²', 'Ayrancı', 'Çankaya']) assert.ok(html.includes(`<span class="chip">${chip}</span>`), chip);
  // Danışman: ad ve şirket hattı; WhatsApp ve kart bağlantısı (ayarlanmadığı için) yok
  assert.ok(html.includes('KAAN İNCE'));
  assert.ok(html.includes('href="tel:+903125550101"'));
  assert.ok(!html.includes('wa.me'));
  assert.ok(!html.includes('/k/'));
  // Görünmemesi gerekenler: cep numaraları, e-posta, ilan no, portal adresi, paylaşım notu, fiyat geçmişi
  for (const secret of ['5051112233', '5059998877', 'kaan@x.com', 'GIZLI-REF-1', 'ornek.com', 'Ahmet', '5555555', '5.555.555']) assert.ok(!html.includes(secret), secret);
});

test('görüntüleme sayılır: aynı ziyaretçi bir kez, botlar ve HEAD hiç', async () => {
  const before = (await shares(ids.daire)).find((s) => s.id === ids.share).views;
  await call('GET', `/p/${ids.token}`, null, { ip: '203.0.113.5' });
  await call('GET', `/p/${ids.token}`, null, { ip: '203.0.113.5' });
  await call('GET', `/p/${ids.token}`, null, { ip: '203.0.113.6' });
  await call('GET', `/p/${ids.token}`, null, { ip: '203.0.113.7', ua: 'WhatsApp/2.23.20.0' });
  await call('GET', `/p/${ids.token}`, null, { ip: '203.0.113.8', ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
  await call('HEAD', `/p/${ids.token}`, null, { ip: '203.0.113.9' });
  await call('GET', `/p/${ids.token}?k=1`, null, { ip: '203.0.113.10' });
  const row = (await shares(ids.daire)).find((s) => s.id === ids.share);
  assert.equal(row.views, before + 2);
  assert.ok(row.last_view_at);
  // Ziyaretçi adresi hiçbir tabloya yazılmaz
  const cols = db.prepare('PRAGMA table_info(listing_shares)').all().map((c) => c.name);
  assert.ok(!cols.some((c) => /ip|addr/i.test(c)));
});

test('fotoğraflar imzalı adresle sayfada görünür ve açılır', async () => {
  const up = await call('POST', `/api/listings/${ids.daire}/photos`, { image: jpeg(2000).toString('base64'), thumb: jpeg(300).toString('base64') }, { token: tokens.kaan });
  assert.equal(up.status, 201);
  await call('POST', `/api/listings/${ids.daire}/photos`, { image: jpeg(2100, 9).toString('base64'), thumb: jpeg(310, 9).toString('base64') }, { token: tokens.kaan });
  const html = (await call('GET', `/p/${ids.token}`)).body;
  const urls = [...html.matchAll(/src="(\/media\/listings\/[^"]+)"/g)].map((m) => m[1].replaceAll('&amp;', '&'));
  assert.equal(urls.length, 2);
  assert.ok(html.includes('class="hero"'));
  for (const u of urls) {
    const img = await fetch(base + u);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/jpeg');
    // Adres en az 12 saat geçerli
    assert.ok(Number(new URL(base + u).searchParams.get('e')) - Date.now() / 1000 >= 12 * 3600);
  }
});

test('bilinmeyen, kaldırılmış ve süresi dolmuş bağlantı ayrıntı vermeden 404 döner', async () => {
  const unknown = await call('GET', '/p/AAAAAAAAAAAAAAAAAAAAAAAA');
  assert.equal(unknown.status, 404);
  assert.equal((await call('GET', '/p/kisa')).status, 404);
  const temp = (await share(ids.daire, 'kaan', { expires_days: 7 })).body;
  assert.ok(temp.expires_at);
  assert.equal(temp.expired, false);
  assert.equal((await call('GET', temp.path)).status, 200);
  db.prepare("UPDATE listing_shares SET expires_at = datetime('now', '-1 minute') WHERE id = ?").run(temp.id);
  const expired = await call('GET', temp.path);
  assert.equal(expired.status, 404);
  assert.equal(expired.body, unknown.body);
  assert.equal((await shares(ids.daire)).find((s) => s.id === temp.id).expired, true);

  // Kaldırma: başka danışman yapamaz; sahibi yapar; listeden düşer
  assert.equal((await call('DELETE', `/api/shares/${temp.id}`, null, { token: tokens.baska })).status, 403);
  assert.equal((await call('DELETE', '/api/shares/999999', null, { token: tokens.kaan })).status, 404);
  const gone = (await share(ids.daire)).body;
  assert.equal((await call('DELETE', `/api/shares/${gone.id}`, null, { token: tokens.kaan })).status, 200);
  const revoked = await call('GET', gone.path);
  assert.equal(revoked.status, 404);
  assert.equal(revoked.body, unknown.body);
  assert.ok(!(await shares(ids.daire)).some((s) => s.id === gone.id));
  // İlan sahibi, yöneticinin kendi ilanı için açtığı bağlantıyı kaldırabilir
  const byBroker = (await share(ids.daire, 'broker')).body;
  assert.equal((await call('DELETE', `/api/shares/${byBroker.id}`, null, { token: tokens.kaan })).status, 200);
});

test('fiyat gizlenerek paylaşılabilir', async () => {
  const s = (await share(ids.daire, 'kaan', { show_price: false })).body;
  assert.equal(s.show_price, false);
  const html = (await call('GET', s.path)).body;
  assert.ok(!html.includes('5.000.000'));
  assert.ok(html.includes('Fiyat için arayın'));
  await call('DELETE', `/api/shares/${s.id}`, null, { token: tokens.kaan });
});

test('yayından kalkan ilan: kibar bilgi sayfası ve danışman iletişimi; yeni bağlantı açılamaz', async () => {
  const before = (await shares(ids.dukkan, 'broker'))[0].views;
  db.exec(`UPDATE listings SET active = 0 WHERE id = ${ids.dukkan}`);
  const res = await call('GET', `/p/${ids.brokerToken}`);
  assert.equal(res.status, 410);
  assert.ok(res.body.includes('Bu ilan yayından kalktı'));
  assert.ok(!res.body.includes('Kızılay dükkân'));
  assert.ok(!res.body.includes('40.000'));
  // Paylaşan broker'ın kişisel hattı yok: karşılama hattı görünür, cep numarası görünmez
  assert.ok(res.body.includes('href="tel:4440312"'));
  assert.ok(!res.body.includes('5060000000'));
  assert.equal((await shares(ids.dukkan, 'broker'))[0].views, before);
  assert.equal((await share(ids.dukkan, 'broker')).status, 409);
  db.exec(`UPDATE listings SET active = 1 WHERE id = ${ids.dukkan}`);
});

test('kart adresi isimden önerilir; Türkçe harfler sadeleşir', () => {
  assert.equal(slugify('KAAN İNCE'), 'kaan-ince');
  assert.equal(slugify('Çağrı Öztürk Şığ'), 'cagri-ozturk-sig');
  assert.equal(slugify('  Işıl -- Ünal!  '), 'isil-unal');
  assert.ok(slugify('A'.repeat(80)).length <= 40);
});

test('kart ayarları: doğrulama, tekil adres, WhatsApp biçimi', async () => {
  const first = (await call('GET', '/api/me/card', null, { token: tokens.kaan })).body;
  assert.deepEqual([first.enabled, first.slug, first.suggested_slug, first.url, first.qr_svg], [false, '', 'kaan-ince', null, null]);
  assert.equal(first.line, '0312 555 01 01');
  assert.equal((await call('GET', '/k/kaan-ince')).status, 404);

  const put = (body, who = 'kaan') => call('PUT', '/api/me/card', body, { token: tokens[who] });
  for (const slug of ['ab', 'Büyük Harf', 'a_b_c', '-bas', 'son-', 'x'.repeat(41), 'a/b']) assert.equal((await put({ slug })).status, 400, slug);
  assert.equal((await put({ bio: 'x'.repeat(401) })).status, 400);
  assert.equal((await put({ title: 'x'.repeat(81) })).status, 400);
  assert.equal((await put({ whatsapp: '123' })).status, 400);

  // Adres verilmeden açılırsa isimden üretilir
  const on = await put({ enabled: true, title: 'Kıdemli Danışman', bio: 'Çankaya uzmanı.\n10 yıllık deneyim <b>', whatsapp: '0532 111 22 33' });
  assert.equal(on.status, 200);
  assert.equal(on.body.slug, 'kaan-ince');
  assert.equal(on.body.whatsapp, '+905321112233');
  assert.equal(on.body.path, '/k/kaan-ince');
  assert.match(on.body.url, /^http:\/\/127\.0\.0\.1:\d+\/k\/kaan-ince$/);
  assert.match(on.body.qr_svg, /^<svg/);
  // Başkası aynı adresi alamaz
  assert.equal((await put({ enabled: true, slug: 'kaan-ince' }, 'baska')).status, 409);
  const other = await put({ enabled: true, slug: 'baska-kisi' }, 'baska');
  assert.equal(other.status, 200);
  // Kısmi güncelleme diğer alanları silmez
  const partial = await put({ title: 'Portföy Uzmanı' });
  assert.deepEqual([partial.body.title, partial.body.whatsapp, partial.body.enabled], ['Portföy Uzmanı', '+905321112233', true]);
});

test('kart sayfası: şirket hattı, WhatsApp, kare kod ve yalnızca paylaşılmış ilanlar', async () => {
  const res = await call('GET', '/k/kaan-ince');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const html = res.body;
  assert.ok(html.includes('KAAN İNCE'));
  assert.ok(html.includes('Portföy Uzmanı'));
  assert.ok(html.includes('X Real Estate Beştepe'));
  assert.ok(html.includes('10 yıllık deneyim &lt;b&gt;'));
  assert.ok(html.includes('href="tel:+903125550101"'));
  assert.ok(html.includes('href="https://wa.me/905321112233?text='));
  assert.ok(html.includes('href="/k/kaan-ince.vcf"'));
  assert.ok(html.includes('<svg'));
  assert.ok(html.includes(`/p/${ids.token}?k=1`));
  assert.ok(!html.includes('Paylaşılmamış arsa'));
  assert.ok(!html.includes('Kızılay dükkân'));
  for (const secret of ['5051112233', '5059998877', 'kaan@x.com', 'GIZLI-REF-1']) assert.ok(!html.includes(secret), secret);
  // İlan sayfasında artık WhatsApp ve kart bağlantısı var
  const listing = (await call('GET', `/p/${ids.token}`)).body;
  assert.ok(listing.includes('https://wa.me/905321112233?text='));
  assert.ok(listing.includes('href="/k/kaan-ince"'));
  // İsimdeki HTML kaçırılır
  const other = (await call('GET', '/k/baska-kisi')).body;
  assert.ok(other.includes('BAŞKA &lt;b&gt;KİŞİ&lt;/b&gt;'));
  assert.ok(!other.includes('<b>KİŞİ'));
  assert.ok(!other.includes('wa.me'));
  assert.ok(!other.includes('5070000000'));
});

test('rehbere ekle: vCard 3.0, kaçırılmış, yalnızca şirket hattı', async () => {
  const res = await call('GET', '/k/kaan-ince.vcf');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/vcard/);
  assert.match(res.headers.get('content-disposition'), /attachment; filename="kaan-ince\.vcf"/);
  const lines = res.body.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCARD');
  assert.equal(lines[1], 'VERSION:3.0');
  assert.ok(lines.includes('N:İNCE;KAAN;;;'));
  assert.ok(lines.includes('FN:KAAN İNCE'));
  assert.ok(lines.includes('TEL;TYPE=WORK,VOICE:+903125550101'));
  assert.equal(lines.filter((l) => l.startsWith('TEL')).length, 1);
  assert.equal(lines.at(-2), 'END:VCARD');
  assert.ok(!/532|505/.test(res.body));
  assert.equal((await call('GET', '/k/yok-boyle-biri.vcf')).status, 404);

  // Kaçırma ve katlama
  db.prepare("UPDATE users SET card_title = ? WHERE id = ?").run('Satış; Kiralama, Danışmanlık\\Ekspertiz', ids.kaan);
  const esc = (await call('GET', '/k/kaan-ince.vcf')).body;
  assert.ok(esc.includes('TITLE:Satış\\; Kiralama\\, Danışmanlık\\\\Ekspertiz'));
  const folded = vcard([['NOTE', 'ş'.repeat(100)]]);
  assert.ok(folded.split('\r\n').filter(Boolean).every((l) => Buffer.byteLength(l) <= 75));
  assert.equal(folded.replace(/\r\n /g, ''), `NOTE:${'ş'.repeat(100)}\r\n`);
});

test('kart fotoğrafı: yalnızca JPEG; yenisi eskisini siler; kaldırılabilir', async () => {
  const post = (image) => call('POST', '/api/me/card/photo', { image }, { token: tokens.kaan });
  assert.equal((await post(Buffer.from('<svg onload=alert(1)>'.repeat(20)).toString('base64'))).status, 400);
  assert.equal((await post(undefined)).status, 400);
  const a = await post(`data:image/jpeg;base64,${jpeg(900).toString('base64')}`);
  assert.equal(a.status, 201);
  assert.match(a.body.photo_url, /^\/media\/cards\/[a-z0-9]+\.jpg\?e=\d+&s=/);
  assert.equal((await fetch(base + a.body.photo_url)).status, 200);
  assert.ok((await call('GET', '/k/kaan-ince')).body.includes('class="avatar"'));
  const b = await post(jpeg(950, 3).toString('base64'));
  assert.notEqual(b.body.photo_url, a.body.photo_url);
  assert.equal(readdirSync(join(mediaDir, 'cards')).length, 1);
  const del = await call('DELETE', '/api/me/card/photo', null, { token: tokens.kaan });
  assert.equal(del.body.photo_url, null);
  assert.equal(readdirSync(join(mediaDir, 'cards')).length, 0);
  assert.ok(!(await call('GET', '/k/kaan-ince')).body.includes('class="avatar"'));
});

test('kapatılan kart ve vCard 404 döner', async () => {
  assert.equal((await call('PUT', '/api/me/card', { enabled: false }, { token: tokens.kaan })).body.enabled, false);
  assert.equal((await call('GET', '/k/kaan-ince')).status, 404);
  assert.equal((await call('GET', '/k/kaan-ince.vcf')).status, 404);
  assert.ok(!(await call('GET', `/p/${ids.token}`)).body.includes('/k/kaan-ince'));
});

test('girişsiz sayfalarda adres başına istek sınırı vardır', async () => {
  const ip = '203.0.113.200';
  let limited = 0;
  for (let i = 0; i < 100; i += 1) if ((await call('GET', '/p/AAAAAAAAAAAAAAAAAAAAAAAA', null, { ip })).status === 429) limited += 1;
  assert.equal(limited, 10);
  // Başka adres etkilenmez
  assert.equal((await call('GET', '/p/AAAAAAAAAAAAAAAAAAAAAAAA', null, { ip: '203.0.113.201' })).status, 404);
});

// ---- Vekil sunucu arkasında ziyaretçi adresi ve genel adres ----
const fakeReq = (remoteAddress, headers = {}, protocol = 'http') => ({ socket: { remoteAddress }, headers: { host: 'panel.ornek.com', ...headers }, protocol });

test('ziyaretçi adresi: başka makinedeki vekilin (özel ağ) X-Forwarded-For değeri okunur, internetten gelen başlık yok sayılır', () => {
  const { clientIp } = proxyAware({});
  // Hestia nginx (192.168.1.x) ve Caddy kapsayıcısı (172.x) farklı makinededir
  assert.equal(clientIp(fakeReq('192.168.1.100', { 'x-forwarded-for': '203.0.113.7' })), '203.0.113.7');
  assert.equal(clientIp(fakeReq('::ffff:172.18.0.3', { 'x-forwarded-for': '203.0.113.8' })), '203.0.113.8');
  assert.equal(clientIp(fakeReq('10.1.2.3', { 'x-forwarded-for': '2001:db8::5' })), '2001:db8::5');
  assert.equal(clientIp(fakeReq('fd00::10', { 'x-forwarded-for': '203.0.113.9' })), '203.0.113.9');
  assert.equal(clientIp(fakeReq('127.0.0.1', { 'x-forwarded-for': '203.0.113.10' })), '203.0.113.10');
  // Ziyaretçinin kendi yazdığı sahte değerler solda kalır; vekilin eklediği en sağdaki esas alınır
  assert.equal(clientIp(fakeReq('192.168.1.100', { 'x-forwarded-for': '1.1.1.1, 8.8.8.8, 203.0.113.7' })), '203.0.113.7');
  // Art arda iki vekil: güvenilen vekil adresleri atlanır
  assert.equal(clientIp(fakeReq('192.168.1.100', { 'x-forwarded-for': '9.9.9.9, 203.0.113.7, 10.0.0.5' })), '203.0.113.7');
  // Doğrudan internetten gelen istek: başlığa güvenilmez
  assert.equal(clientIp(fakeReq('198.51.100.20', { 'x-forwarded-for': '203.0.113.7' })), '198.51.100.20');
  assert.equal(clientIp(fakeReq('::ffff:198.51.100.20', { 'x-forwarded-for': '203.0.113.7' })), '198.51.100.20');
  // Başlık yoksa ya da bozuksa bağlanan adres kullanılır
  assert.equal(clientIp(fakeReq('192.168.1.100')), '192.168.1.100');
  assert.equal(clientIp(fakeReq('192.168.1.100', { 'x-forwarded-for': 'saçma, <script>' })), '192.168.1.100');
});

test('güvenilen vekil ayarı: verilirse yalnızca o adresler (ve kendi makinemiz) geçerlidir', () => {
  const { clientIp, baseUrl } = proxyAware({ trustedProxies: '198.51.100.20, 192.168.1.0/24' });
  assert.equal(clientIp(fakeReq('198.51.100.20', { 'x-forwarded-for': '203.0.113.7' })), '203.0.113.7');
  assert.equal(clientIp(fakeReq('192.168.1.77', { 'x-forwarded-for': '203.0.113.7' })), '203.0.113.7');
  assert.equal(clientIp(fakeReq('127.0.0.1', { 'x-forwarded-for': '203.0.113.7' })), '203.0.113.7');
  assert.equal(clientIp(fakeReq('10.0.0.9', { 'x-forwarded-for': '203.0.113.7' })), '10.0.0.9');
  assert.equal(baseUrl(fakeReq('10.0.0.9', { 'x-forwarded-proto': 'https' })), 'http://panel.ornek.com');
  assert.equal(baseUrl(fakeReq('198.51.100.20', { 'x-forwarded-proto': 'https' })), 'https://panel.ornek.com');
});

test('mutlak adres: ayardaki genel adres önceliklidir; yoksa güvenilen vekilin X-Forwarded-Proto değeri', () => {
  const { baseUrl } = proxyAware({});
  assert.equal(baseUrl(fakeReq('192.168.1.100', { 'x-forwarded-proto': 'https' })), 'https://panel.ornek.com');
  assert.equal(baseUrl(fakeReq('172.18.0.3', { 'x-forwarded-proto': 'https, http' })), 'https://panel.ornek.com');
  assert.equal(baseUrl(fakeReq('198.51.100.20', { 'x-forwarded-proto': 'https' })), 'http://panel.ornek.com');
  assert.equal(baseUrl(fakeReq('192.168.1.100', { 'x-forwarded-proto': 'javascript' })), 'http://panel.ornek.com');
  assert.equal(baseUrl(fakeReq('192.168.1.100', { host: 'kötü"host' })), 'http://localhost');
  const fixed = proxyAware({ publicUrl: 'https://santral.ornek.com/' }).baseUrl;
  assert.equal(fixed(fakeReq('198.51.100.20', { host: 'baska.ornek.com' })), 'https://santral.ornek.com');
  // Geçersiz ayar yok sayılır
  assert.equal(proxyAware({ publicUrl: 'javascript:alert(1)' }).baseUrl(fakeReq('198.51.100.20')), 'http://panel.ornek.com');
});

// Ayrı bir uygulama: genel adres ayarlı, vekil bu makinenin dış ağ adresi (varsa oradan bağlanılır)
test('genel adres ayarlıyken kart, kare kod ve vCard o adresi kullanır; ayrı ziyaretçiler ayrı sayılır', async (t) => {
  const lan = Object.values(networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal)?.address;
  const db2 = openDb(':memory:');
  const add = db2.prepare('INSERT INTO users (name, role, email, password_hash, phone) VALUES (?, ?, ?, ?, ?)');
  add.run('Ali Veli', 'danisman', 'ali@x.com', hashPassword('Sifre1234'), '+905051112233');
  const app = createApp({ db: db2, provider: createMockProvider(), notify: async () => {},
    config: { ...config, publicUrl: 'https://santral.ornek.com', publicRateMax: 5, ...(lan && { trustedProxies: [lan] }) } });
  const server = app.listen(0);
  t.after(() => server.close());
  const port = server.address().port;
  const local = `http://127.0.0.1:${port}`;
  const json = async (method, path, body, token) => (await fetch(local + path, {
    method, headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body),
  })).json();
  const { token } = await json('POST', '/api/auth/login', { email: 'ali@x.com', password: 'Sifre1234' });
  const card = await json('PUT', '/api/me/card', { enabled: true }, token);
  assert.equal(card.url, 'https://santral.ornek.com/k/ali-veli');
  assert.ok((await (await fetch(`${local}/k/ali-veli`)).text()).includes('https://santral.ornek.com/k/ali-veli'));
  assert.ok((await (await fetch(`${local}/k/ali-veli.vcf`)).text()).includes('URL:https://santral.ornek.com/k/ali-veli\r\n'));

  if (!lan) return t.diagnostic('dış ağ arayüzü yok: vekil üzerinden bağlantı denemesi atlandı');
  // Bağlanan adres bu kez 127.0.0.1 değil, makinenin ağ adresi (vekil gibi); ziyaretçiler X-Forwarded-For ile ayrışır
  const listing = await json('POST', '/api/listings', { ref: 'S-0', title: 'Bedelsiz devir', category: 'konut', price: 0 }, token);
  const link = await json('POST', `/api/listings/${listing.id}/shares`, {}, token);
  const via = (path, ip) => fetch(`http://${lan}:${port}${path}`, { headers: { 'x-forwarded-for': ip, 'user-agent': 'Mozilla/5.0' } });
  const statuses = [];
  for (let i = 1; i <= 8; i += 1) statuses.push((await via(link.path, `203.0.113.${i}`)).status);
  assert.deepEqual(statuses, Array(8).fill(200)); // sınır 5: tek kovada olsaydı son üçü 429 olurdu
  assert.equal((await json('GET', `/api/listings/${listing.id}/shares`, null, token))[0].views, 8);
  // Aynı ziyaretçi sınırı aşınca yalnızca o bekletilir
  const same = [];
  for (let i = 0; i < 6; i += 1) same.push((await via(link.path, '203.0.113.99')).status);
  assert.deepEqual(same, [200, 200, 200, 200, 200, 429]);
  assert.equal((await via(link.path, '203.0.113.100')).status, 200);
});

test('fiyatı 0 olan ilanda "0 ₺" yerine "Fiyat için arayın" yazar', async () => {
  const id = (await call('POST', '/api/listings', { ref: 'S-1', title: 'Fiyatsız daire', category: 'konut', deal: 'satilik', price: 0 }, { token: tokens.kaan })).body.id;
  const link = (await share(id)).body;
  const html = (await call('GET', link.path)).body;
  assert.ok(html.includes('Fiyat için arayın'));
  assert.ok(!/class="price"[^>]*>\s*0/.test(html));
  await call('PUT', '/api/me/card', { enabled: true }, { token: tokens.kaan });
  const cardHtml = (await call('GET', '/k/kaan-ince')).body;
  const tile = cardHtml.slice(cardHtml.indexOf('Fiyatsız daire'));
  assert.ok(tile.slice(0, tile.indexOf('</a>')).includes('Fiyat için arayın'));
  await call('PUT', '/api/me/card', { enabled: false }, { token: tokens.kaan });
});

test('kart yalnızca açık/kapalı değeriyle yayına girer: "false" gibi metinler reddedilir', async () => {
  const put = (body) => call('PUT', '/api/me/card', body, { token: tokens.kaan });
  for (const enabled of ['false', 'true', '0', 'evet', null, 2, [], {}]) {
    const res = await put({ enabled });
    assert.equal(res.status, 400, JSON.stringify(enabled));
    assert.ok(res.body.error);
  }
  assert.equal((await call('GET', '/api/me/card', null, { token: tokens.kaan })).body.enabled, false);
  assert.equal((await call('GET', '/k/kaan-ince')).status, 404);
  assert.equal((await put({ enabled: 1 })).body.enabled, true);
  assert.equal((await put({ enabled: 0 })).body.enabled, false);
});
