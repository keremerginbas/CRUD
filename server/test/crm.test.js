import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { createMockProvider } from '../src/providers/mock.js';
import { createApp } from '../src/app.js';
import { createCrm, matchCrmOwner, crmCallPayload } from '../src/xrecrm.js';

const config = {
  jwtSecret: 'test', timezone: 'Europe/Istanbul',
  pbx: { webhookSecret: 'hook', huntGroupDestination: 'queue:karsilama', assistantDestination: '+905312814423' },
};
// Sahte CRM: telefona göre müşteri ve sorumlu döner, gelen arama kayıtlarını saklar
const leads = new Map();
const logged = [];
let crmMode = 'ok';
let base;
let db;

const signed = (body) => ({ 'content-type': 'application/json', 'x-signature': createHmac('sha256', 'hook').update(JSON.stringify(body)).digest('hex') });
const post = async (path, body) => {
  const res = await fetch(base + path, { method: 'POST', headers: signed(body), body: JSON.stringify(body) });
  return res.json();
};
const until = async (check) => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 10));
};

before(async () => {
  db = openDb(':memory:');
  const pw = hashPassword('Sifre1234');
  const add = db.prepare(`INSERT INTO users (name, role, email, password_hash, phone, forward_phone, extension,
    work_start, work_end, saturday_enabled, saturday_start, saturday_end, sunday_enabled, sunday_start, sunday_end)
    VALUES (?, 'danisman', ?, ?, ?, ?, ?, '00:00', '23:59', 1, '00:00', '23:59', 1, '00:00', '23:59')`);
  add.run('KAAN İNCE', 'kaan.ince', pw, '+905050000001', '+905050000001', '1001');
  add.run('ELİF BAYAR', 'elif@xre.test', pw, '+905050000002', '+905050000002', '1002');
  db.exec(`INSERT INTO numbers (did, type, user_id, label) VALUES ('4442453', 'hunt', NULL, '444'),
    ('+903122191034', 'personal', 1, 'Kaan hattı')`);
  // Yerel listede bu müşteri Kaan'a kayıtlı; CRM'de sorumlusu Elif
  db.exec(`INSERT INTO contacts (name, phone, type, owner_id) VALUES ('ESKİ AD', '+905551110001', 'SATICI', 1),
    ('YEREL MÜŞTERİ', '+905551110009', 'ALICI', 1)`);

  const crmServer = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      if (crmMode === 'down') return res.writeHead(500).end('{}');
      if (crmMode === 'slow') return setTimeout(() => res.end('{}'), 400);
      res.setHeader('content-type', 'application/json');
      if (req.url.endsWith('/call.route')) {
        const lead = leads.get(body.phone);
        return res.end(JSON.stringify({ ok: true, result: lead ?? { leadId: null } }));
      }
      if (req.url.endsWith('/call.log')) logged.push(body);
      res.end(JSON.stringify({ ok: true, result: {} }));
    });
  }).listen(0);
  crmServer.unref();
  const crm = createCrm({ hookUrl: `http://127.0.0.1:${crmServer.address().port}/api/hooks/in/h1/anahtar/`, timeoutMs: 150 });
  const server = createApp({ db, provider: createMockProvider(), config, crm, notify: async () => {} }).listen(0);
  server.unref();
  base = `http://127.0.0.1:${server.address().port}`;
});

test('CRM bağlantısı adres yoksa kapalıdır', () => {
  assert.equal(createCrm({ hookUrl: '' }), null);
});

test('CRM sorumlusu santral kullanıcısıyla e-posta, kullanıcı adı ya da adla eşleşir', () => {
  const users = [{ id: 1, name: 'KAAN İNCE', email: 'kaan.ince' }, { id: 2, name: 'ELİF BAYAR', email: 'elif@xre.test' }];
  assert.equal(matchCrmOwner(users, { ownerEmail: 'ELIF@xre.test' })?.id, 2);
  assert.equal(matchCrmOwner(users, { ownerEmail: 'kaan.ince@xre.com.tr' })?.id, 1);
  assert.equal(matchCrmOwner(users, { ownerName: 'Kaan İnce' })?.id, 1);
  assert.equal(matchCrmOwner(users, { owner: 'elif bayar', ownerEmail: 'baska@xre.test' })?.id, 2);
  assert.equal(matchCrmOwner(users, { ownerEmail: 'yok@xre.test', ownerName: 'Yok Kişi' }), null);
  assert.equal(matchCrmOwner(users, {}), null);
});

test('444 hattını arayan müşteri CRM\'deki sorumlusuna gider (yerel kayıt başkasını gösterse de)', async () => {
  leads.set('+905551110001', { leadId: 'L1', leadName: 'Ayşe Demir', owner: 'Elif Bayar', ownerName: 'Elif Bayar', ownerEmail: 'elif@xre.test' });
  const r = await post('/webhooks/pbx/route', { callId: 'crm-1', from: '05551110001', to: '4442453' });
  assert.equal(r.action, 'forward');
  assert.equal(r.destination, '+905050000002');
  assert.equal(r.userId, 2);
  assert.match(r.whisper, /Ayşe Demir/);
  assert.equal(db.prepare("SELECT user_id FROM calls WHERE provider_call_id = 'crm-1'").get().user_id, 2);
});

test('CRM\'de sorumlusu santralde bulunmayan müşteri asistana gider', async () => {
  leads.set('+905551110002', { leadId: 'L2', leadName: 'Sorumlusuz', owner: 'Ayrılan Kişi', ownerName: null, ownerEmail: null });
  const r = await post('/webhooks/pbx/route', { callId: 'crm-2', from: '05551110002', to: '4442453' });
  assert.equal(r.destination, '+905312814423');
});

test('CRM\'de olmayan müşteri için yerel kişi listesi kullanılır', async () => {
  const r = await post('/webhooks/pbx/route', { callId: 'crm-3', from: '05551110009', to: '4442453' });
  assert.equal(r.destination, '+905050000001');
  const unknown = await post('/webhooks/pbx/route', { callId: 'crm-4', from: '05559990000', to: '4442453' });
  assert.equal(unknown.destination, '+905312814423');
});

test('CRM cevap vermezse ya da hata dönerse arama yerel kayıtla yönlenir', async () => {
  for (const mode of ['down', 'slow']) {
    crmMode = mode;
    const started = Date.now();
    const r = await post('/webhooks/pbx/route', { callId: `crm-${mode}`, from: '05551110001', to: '4442453' });
    assert.equal(r.destination, '+905050000001', mode);
    assert.ok(Date.now() - started < 380, `${mode}: santral bekletilmemeli`);
  }
  crmMode = 'ok';
});

test('hat listesinde olmayan numaraya gelen arama için CRM\'e sorulmaz ve reddedilir', async () => {
  const r = await post('/webhooks/pbx/route', { callId: 'crm-5', from: '05551110001', to: '02120000000' });
  assert.equal(r.action, 'reject');
});

test('biten arama CRM\'deki müşteri kartına yazılır', async () => {
  const ev = { callId: 'crm-1', direction: 'inbound', from: '05551110001', to: '4442453', status: 'completed', duration: 42, recording: 'rec-1' };
  await post('/webhooks/pbx/event', ev);
  await until(() => logged.length === 1);
  assert.deepEqual({ ...logged[0], startedAt: undefined, endedAt: undefined }, {
    callId: 'santral-crm-1', phone: '+905551110001', direction: 'inbound', status: 'answered', durationSeconds: 42,
    startedAt: undefined, endedAt: undefined, agent: 'ELİF BAYAR', line: '4442453', provider: 'santral', createLead: true,
  });
  assert.match(logged[0].startedAt, /^\d{4}-\d\d-\d\dT.*Z$/);

  const missed = { callId: 'crm-2', direction: 'inbound', from: '05551110002', to: '4442453', status: 'missed', duration: 0 };
  await post('/webhooks/pbx/event', missed);
  await until(() => logged.length === 2);
  assert.equal(logged[1].status, 'missed');

  // Süren arama (çaldı/açıldı) CRM'e yazılmaz
  await post('/webhooks/pbx/event', { callId: 'crm-3', direction: 'inbound', from: '05551110009', to: '4442453', status: 'answered' });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(logged.length, 2);
});

test('giden arama CRM\'de yeni müşteri açmaz', () => {
  const payload = crmCallPayload({ id: 7, provider_call_id: 'out-1', direction: 'outbound', customer_phone: '+905551110001',
    dialed_number: '+903122191034', status: 'failed', duration_sec: 0, started_at: '2027-01-02 09:00:00', ended_at: null }, { name: 'KAAN İNCE' });
  assert.equal(payload.createLead, false);
  assert.equal(payload.status, 'failed');
  assert.equal(payload.startedAt, '2027-01-02T09:00:00.000Z');
  assert.equal(payload.endedAt, undefined);
});
