'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { openDb } = require('./db');
const { createApp } = require('./app');
const { createWorker } = require('./worker');
const { liveClient, testClient, NetgsmError } = require('./netgsm');
const { saveUser } = require('./auth');
const { parseContacts } = require('./import');
const T = require('./text');

async function setup(t, client = testClient(), opts = {}) {
  const db = openDb(':memory:');
  saveUser(db, { username: 'admin', name: 'Admin', password: 'gizli-sifre-1', role: 'admin' });
  saveUser(db, { username: 'ekip', name: 'Ekip', password: 'gizli-sifre-2' });
  const worker = createWorker(db, client, { reportGap: 0, pauseMs: 0, ...opts });
  const srv = createApp(db, client, worker).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  t.after(() => srv.close());
  const url = `http://127.0.0.1:${srv.address().port}/api`;
  const login = async (username, password) => {
    const r = await fetch(url + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Panel': '1' }, body: JSON.stringify({ username, password }) });
    const cookie = r.headers.get('set-cookie')?.split(';')[0];
    return async (method, path, body) => {
      const raw = Buffer.isBuffer(body);
      const x = await fetch(url + path, { method, headers: { cookie, 'X-Panel': '1', 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }, body: raw ? body : body && JSON.stringify(body) });
      return { status: x.status, data: await x.json() };
    };
  };
  return { db, worker, url, login, call: await login('admin', 'gizli-sifre-1') };
}
const CSV = Buffer.from('Ad;Soyad;Telefon;İlçe\nAyşe;Kaya;0532 111 22 33;Biga\nAli;Can;+90 533 111 22 33;Çan\nAyşe;Kaya;5321112233;Biga\nBozuk;Kişi;123;Biga\n');
const KEY = 'anahtar-0000000001';

test('numara, SMS adedi, çıkış isteği', () => {
  for (const s of ['0532 111 22 33', '+905321112233', '00905321112233', 5321112233]) assert.equal(T.normalizePhone(s), '5321112233');
  assert.equal(T.normalizePhone('+90 0532 111 22 33'), '5321112233');
  assert.ok(T.looksCommercial('BÜYÜK İNDİRİM'));
  assert.equal(T.cleanText('Kâmil'), 'Kamil');
  for (const s of ['123', '02121112233', '', null]) assert.equal(T.normalizePhone(s), null);
  assert.equal(T.smsInfo('a'.repeat(160)).segments, 1);
  assert.equal(T.smsInfo('a'.repeat(161)).segments, 2);
  assert.equal(T.smsInfo('ş'.repeat(78)).segments, 2);
  assert.deepEqual(T.smsInfo('selam 😀').unsupported, ['😀']);
  for (const s of ['RET', 'İPTAL', 'iptal.', 'Stop']) assert.ok(T.isOptOut(s), s);
  assert.ok(!T.isOptOut('retro bir ev arıyorum'));
  assert.equal(T.render('Merhaba {ad}, {İlçe}', { name: '', extra: { İlçe: 'Biga' } }), 'Merhaba, Biga');
});

test('CSV ve Excel okuma', async () => {
  const r = await parseContacts(CSV);
  assert.deepEqual(r.contacts[0], { phone: '5321112233', name: 'Ayşe Kaya', extra: { İlçe: 'Biga' } });
  assert.equal(r.contacts.length, 2); assert.equal(r.duplicates, 1); assert.deepEqual(r.invalid, [{ row: 5, value: '123' }]);
  const wb = new ExcelJS.Workbook(); wb.addWorksheet('s').addRows([['TC', 'Müşteri', 'GSM'], [11111111111, 'Şule', 5441112233]]);
  const x = await parseContacts(Buffer.from(await wb.xlsx.writeBuffer()));
  assert.equal(x.contacts[0].phone, '5441112233'); assert.equal(x.contacts[0].name, 'Şule');
  assert.equal((await parseContacts(Buffer.from('5321112233\n5331112233'))).contacts.length, 2);
  await assert.rejects(parseContacts(Buffer.from('ad;soyad\na;b')), /sütun/);
});

test('giriş ve yetki', async (t) => {
  const { url, login } = await setup(t);
  assert.equal((await fetch(url + '/contacts')).status, 401);
  assert.equal((await fetch(url + '/login', { method: 'POST' })).status, 403);
  const user = await login('ekip', 'gizli-sifre-2');
  assert.equal((await user('GET', '/users')).status, 403);
  assert.equal((await user('GET', '/lists')).status, 200);
});

test('yükle, önizle, gönder, rapor; çift tıklama tek gönderim', async (t) => {
  const sent = []; const base = testClient();
  const { call, worker } = await setup(t, { ...base, send: (type, m, tr) => { sent.push({ type, m }); return base.send(type, m, tr); } });
  assert.equal((await call('POST', '/import?list=Biga', CSV)).data.added, 2);
  const listId = (await call('GET', '/lists')).data[0].id;
  await call('POST', '/blocked', { phone: '5331112233', blocked: true });
  const m = { type: 'campaign', body: 'Merhaba {ad}', listId };
  const p = (await call('POST', '/preview', m)).data;
  assert.equal(p.recipients, 1); assert.equal(p.blocked, 1); assert.equal(p.sample, 'Merhaba Ayşe Kaya'); assert.equal(p.warnings.length, 1);
  assert.equal((await call('POST', '/sends', { ...m, clientKey: KEY, expected: 2, expectedSegments: 2 })).status, 409);
  const go = { ...m, clientKey: KEY, expected: 1, expectedSegments: p.segments };
  const [a, b] = await Promise.all([call('POST', '/sends', go), call('POST', '/sends', go)]);
  assert.equal(a.data.id, b.data.id);
  await worker.sendQueued(); await worker.pollReports();
  assert.equal(sent.length, 1); assert.equal(sent[0].type, 'campaign'); assert.equal(sent[0].m.length, 1);
  assert.equal((await call('GET', '/sends')).data[0].delivered, 1);
  assert.equal((await call('POST', '/preview', { ...m, body: '{yok}' })).status, 400);
});

test('cevap gelmezse belirsiz kalır, tekrar gönderilmez; ret kesin hatadır', async (t) => {
  let n = 0, err = new NetgsmError('zaman aşımı');
  const { call, worker, db } = await setup(t, { ...testClient(), send: async () => { n++; throw err; } });
  const m = { type: 'info', body: 'x', phone: '5321112233', expected: 1, expectedSegments: 1 };
  await call('POST', '/sends', { ...m, clientKey: KEY }); await worker.sendQueued(); await worker.sendQueued();
  assert.equal(n, 1); assert.equal(db.prepare('SELECT status FROM messages').get().status, 'unknown');
  err = new NetgsmError('İYS yok', '51');
  await call('POST', '/sends', { ...m, clientKey: KEY + 'b' }); await worker.sendQueued();
  assert.equal(db.prepare('SELECT status FROM messages ORDER BY id DESC').get().status, 'failed');
});

test('gelen SMS tekilleşir ve RET engeller', async (t) => {
  const { call, worker } = await setup(t, { ...testClient(), inbox: async () => [{ id: '7', from: '905321112233', text: 'RET', at: 1 }, { id: '8', from: 'NETGSM', text: 'Bilgi', at: 2 }] });
  await worker.pollInbox(); await worker.pollInbox();
  assert.equal((await call('GET', '/me')).data.unread, 2);
  const c = (await call('GET', '/conversations/5321112233')).data;
  assert.equal(c.messages.length, 1); assert.equal(c.blocked, true);
  assert.equal((await call('GET', '/conversations/NETGSM')).data.canSend, false);
  await call('POST', '/conversations/5321112233/read'); assert.equal((await call('GET', '/me')).data.unread, 1);
});

test('Netgsm istek ve cevap biçimi', async () => {
  const calls = []; let reply;
  const c = liveClient({ username: 'u', password: 'p', header: 'H', fetchImpl: async (u, o) => { calls.push({ u, b: o.body && JSON.parse(o.body) }); return { json: async () => reply }; } });
  reply = { code: '00', jobid: '9' };
  assert.equal(await c.send('campaign', [{ phone: '5321112233', body: 'ş' }], true), '9');
  assert.deepEqual(calls[0].b, { msgheader: 'H', iysfilter: '11', encoding: 'TR', messages: [{ msg: 'ş', no: '5321112233' }] });
  reply = { code: '00', messages: [{ id: 5, gonderen: '05321112233', mesaj: 'Tamam', kayittar: '1766480000000' }] };
  assert.deepEqual(await c.inbox(), [{ id: '5', from: '05321112233', text: 'Tamam', at: 1766480000000 }]);
  assert.match(calls[1].u, /startdate=\d{8}&stopdate=\d{8}$/);
  reply = { code: '30' };
  await assert.rejects(c.send('info', [], false), (e) => e.code === '30');
});

test('dağınık dosyalar: UTF-16, üst başlık, ünvan, ikinci telefon, saat', async () => {
  const meta = Buffer.from('\ufeffid\tform_name\t"full name"\tphone\nl:1000000000000001\t"Biga - Form"\t"Örnek Kişi"\tp:+905321112233\n', 'utf16le');
  const m = await parseContacts(meta);
  assert.equal(m.contacts[0].name, 'Örnek Kişi'); assert.equal(m.contacts[0].phone, '5321112233');
  const u = await parseContacts(Buffer.from('BİGA LİSTESİ;;;;\nÜnvan;Ad;Soyad;Cep 1;Cep 2\nMüdür;Ayşe;Kaya;0532 111 22 33;\n;Ali;Can;;0533 111 22 33 / 0534 111 22 33\n'));
  assert.deepEqual(u.contacts.map((c) => [c.name, c.phone]), [['Ayşe Kaya', '5321112233'], ['Ali Can', '5331112233']]);
  for (const h of ['Müşteri Adı Soyadı', 'Ad / Soyad', 'FIRST NAME', 'İsim Soyad', 'AD SOYAD', 'Yetkili'])
    assert.equal((await parseContacts(Buffer.from(`${h};Telefon\nŞule;5321112233`))).contacts[0].name, 'Şule', h);
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('s');
  ws.addRows([['Ad', 'Tel', 'Saat', 'Oran'], ['Ece', 5321112233, new Date(Date.UTC(1899, 11, 30, 14, 30)), 0.15]]);
  ws.getCell('C2').numFmt = 'hh:mm'; ws.getCell('D2').numFmt = '0%';
  assert.deepEqual((await parseContacts(Buffer.from(await wb.xlsx.writeBuffer()))).contacts[0].extra, { Saat: '14:30', Oran: '%15' });
  await assert.rejects(parseContacts(Buffer.from('ad;tel\n"Ali;5321112233\n')), /tırnak/);
});

test('hesap hatası ve bağlantı kopması kampanyayı harcamaz; sırada engellenen numaraya gitmez', async (t) => {
  let err = new NetgsmError('şifre', '30'); const got = []; const base = testClient();
  const { call, worker, db } = await setup(t, { ...base, send: async (type, m, tr) => { if (err) throw err; got.push(...m.map((x) => x.phone)); return base.send(type, m, tr); } });
  await call('POST', '/import?list=L', CSV);
  const listId = (await call('GET', '/lists')).data[0].id;
  await call('POST', '/sends', { type: 'info', body: 'x', listId, clientKey: KEY, expected: 2, expectedSegments: 2 });
  const st = () => db.prepare('SELECT DISTINCT status FROM messages').all().map((r) => r.status);
  await worker.sendQueued(); assert.deepEqual(st(), ['queued']);
  err = Object.assign(new NetgsmError('bağlantı'), { notSent: true });
  await worker.sendQueued(); assert.deepEqual(st(), ['queued']);
  db.prepare("INSERT INTO blocked VALUES('5331112233','x',1)").run();
  err = null; await worker.sendQueued(); assert.deepEqual(got, ['5321112233']);
});

test('aynı anahtarla farklı içerik reddedilir; tekrar ve boş alan uyarılır; arama Türkçe', async (t) => {
  const { call } = await setup(t);
  const m = { type: 'info', body: 'x', phone: '5321112233', expected: 1, expectedSegments: 1, clientKey: KEY };
  await call('POST', '/sends', m);
  assert.equal((await call('POST', '/sends', { ...m, body: 'y' })).status, 409);
  assert.match((await call('POST', '/preview', m)).data.warnings.join(), /zaten gönderildi/);
  await call('POST', '/import?list=L', Buffer.from('Ad;Tel;Vade\nŞule;5321112233;1 Ocak\nIşık;5331112233;'));
  const listId = (await call('GET', '/lists')).data[0].id;
  assert.match((await call('POST', '/preview', { type: 'info', body: 'Vade {vade}', listId })).data.warnings.join(), /1 kişide \{vade\}/);
  for (const q of ['şule', 'ŞULE', '0532 111 22 33', '+90532']) assert.equal((await call('GET', '/contacts?q=' + encodeURIComponent(q))).data.total, 1, q);
  assert.equal((await call('GET', '/conversations?q=')).data.length, 1);
  assert.equal((await call('POST', '/import?list=L&replace=1', Buffer.from('Ad;Tel\nŞule;5321112233'))).data.size, 1);
});

test('giriş denemesi sınırı ve şifre değiştirme', async (t) => {
  const { url, login, call } = await setup(t);
  const tryLogin = (username, password) => fetch(url + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Panel': '1' }, body: JSON.stringify({ username, password }) }).then((r) => r.status);
  assert.equal((await fetch(url.replace('/api', '/API') + '/login', { method: 'POST' })).status, 403);
  assert.equal((await call('POST', '/password', { current: 'yanlis', password: 'yeni-sifre-123' })).status, 400);
  assert.equal((await call('POST', '/password', { current: 'gizli-sifre-1', password: 'yeni-sifre-123' })).status, 200);
  assert.equal((await call('GET', '/me')).status, 200);
  assert.equal((await (await login('admin', 'yeni-sifre-123'))('GET', '/me')).status, 200);
  const codes = []; for (let i = 0; i < 31; i++) codes.push(await tryLogin(`k${i}`, 'x'));
  assert.equal(codes[29], 401); assert.equal(codes[30], 429);
});

test('Erccell: istek biçimi, kodlar, yalnızca bilgilendirme, rapor yok', async (t) => {
  const { erccellClient } = require('./erccell');
  const xmls = []; let reply = '<CORPORATESMS><RESULT>1</RESULT><MSG_ID>5</MSG_ID><MSG_COUNT>1</MSG_COUNT></CORPORATESMS>';
  const client = erccellClient({ username: 'u', password: 'p&<', header: 'XRE', fetchImpl: async (_u, o) => { xmls.push(o.body); return { text: async () => reply }; } });
  const { db, call, worker } = await setup(t, client);
  await call('POST', '/import?list=X', CSV);
  const listId = (await call('GET', '/lists')).data[0].id;
  const send = async (body, key) => { const m = { type: 'info', body, listId }; const p = (await call('POST', '/preview', m)).data; const r = await call('POST', '/sends', { ...m, clientKey: key, expected: p.recipients, expectedSegments: p.segments }); await worker.sendQueued(); return r; };
  assert.equal((await call('POST', '/preview', { type: 'campaign', body: 'x', listId })).status, 400);
  assert.equal((await call('POST', '/preview', { type: 'info', body: 'a'.repeat(269), listId })).status, 400);
  assert.equal((await call('POST', '/preview', { type: 'info', body: 'a'.repeat(71), listId })).data.max, 2);
  assert.equal((await send('Merhaba {ad} ]]> son', 'erccell-anahtar-01')).status, 200);
  assert.equal(xmls.length, 2);
  assert.match(xmls[0], /<NUMBERS>905321112233<\/NUMBERS>/); assert.match(xmls[0], /Merhaba Ayşe Kaya \]\]\]\]><!\[CDATA\[> son/); assert.match(xmls[0], /CDATA\[p&<\]/);
  const [s] = (await call('GET', '/sends')).data; assert.equal(s.accepted, 2); assert.equal(s.delivered, 0);
  const after = async (code) => {
    reply = `<CORPORATESMS><RESULT>${code}</RESULT></CORPORATESMS>`;
    const x = await setup(t, client, { pauseMs: 60000 });
    await x.call('POST', '/import?list=X', CSV);
    const m = { type: 'info', body: 'kod', listId: (await x.call('GET', '/lists')).data[0].id }, p = (await x.call('POST', '/preview', m)).data;
    await x.call('POST', '/sends', { ...m, clientKey: 'erccell-anahtar-02', expected: p.recipients, expectedSegments: p.segments });
    await x.worker.sendQueued();
    return [x.db.prepare('SELECT status FROM messages ORDER BY id').all().map((r) => r.status).join(), x.worker.state.sendError || ''];
  };
  assert.equal((await after('08'))[0], 'failed,failed');
  // Tanınmayan kod: denenen belirsiz kalır, kalan sırada bekler.
  assert.equal((await after('081'))[0], 'unknown,queued');
  const auth = await after('00');
  assert.equal(auth[0], 'queued,queued'); assert.match(auth[1], /girişi reddedildi/);
});
