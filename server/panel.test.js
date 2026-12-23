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

async function setup(t, client = testClient()) {
  const db = openDb(':memory:');
  saveUser(db, { username: 'admin', name: 'Admin', password: 'gizli-sifre-1', role: 'admin' });
  saveUser(db, { username: 'ekip', name: 'Ekip', password: 'gizli-sifre-2' });
  const worker = createWorker(db, client, { reportGap: 0 });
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
