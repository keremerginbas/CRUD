const test = require('node:test');
const assert = require('node:assert');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');
const { createScheduler } = require('../src/scheduler');

// Bellekte sahte Bitrix24: deal'ler, contact'lar ve aşamalar.
function fakeBitrix() {
  const deals = {};
  const leads = {};
  const listCalls = [];
  const pollCalls = [];
  const contacts = {
    7: { ID: '7', NAME: 'Mehmet', LAST_NAME: 'Kaya', PHONE: [{ VALUE: '0312 444 55 66' }, { VALUE: '+90 533 444 55 66' }], UF_IYS: 'Y' },
  };
  const client = {
    async call(method, params) {
      if (method === 'crm.deal.get') return { result: deals[params.id] };
      if (method === 'crm.lead.get') return { result: leads[params.id] };
      if (method === 'crm.lead.list') {
        pollCalls.push(params.filter);
        const rows = Object.values(leads)
          .filter((l) => params.filter.STATUS_ID.includes(l.STATUS_ID) && l.DATE_MODIFY >= params.filter['>=DATE_MODIFY'])
          .sort((x, y) => x.DATE_MODIFY.localeCompare(y.DATE_MODIFY));
        return { result: rows.slice(0, 50).map((l) => ({ ID: l.ID, STATUS_ID: l.STATUS_ID, DATE_MODIFY: l.DATE_MODIFY })) };
      }
      if (method === 'crm.contact.get') return { result: contacts[params.id] };
      if (method === 'crm.category.list') return { result: { categories: [{ id: 0, name: 'Genel' }, { id: 1, name: 'Ankaport' }] } };
      if (method === 'crm.deal.fields') return { result: { UF_PROJE: { type: 'enumeration', items: [{ ID: '45', VALUE: 'Ankaport Saray' }, { ID: '46', VALUE: 'West Point' }] } } };
      throw new Error(`beklenmeyen ${method}`);
    },
    async callAll(method, params) {
      if (method === 'crm.lead.list') {
        listCalls.push(params.filter);
        return Object.values(leads).filter((l) => params.filter.STATUS_ID.includes(l.STATUS_ID)).map((l) => ({ ID: l.ID }));
      }
      assert.strictEqual(method, 'crm.status.list');
      return [
        { ENTITY_ID: 'STATUS', STATUS_ID: 'NEW', NAME: 'Yeni lead' },
        { ENTITY_ID: 'DEAL_STAGE', STATUS_ID: 'NEW', NAME: 'Yeni' },
        { ENTITY_ID: 'DEAL_STAGE_1', STATUS_ID: 'C1:NEW', NAME: 'İlk görüşme' },
        { ENTITY_ID: 'SOURCE', STATUS_ID: 'WEB', NAME: 'Web' },
      ];
    },
  };
  return { client, deals, leads, contacts, listCalls, pollCalls };
}

function setup() {
  const db = openDb(':memory:');
  const clock = { now: new Date('2026-10-14T09:00:00Z') }; // 12:00 TR
  const sent = [];
  const provider = { name: 'fake', async send(phone, body) { sent.push({ phone, body }); return { ref: 'x' }; } };
  const scheduler = createScheduler({ db, provider, now: () => clock.now, log: () => {} });
  const fb = fakeBitrix();
  const config = { appToken: 'tok', projectField: 'UF_PROJE', consentField: 'UF_IYS', optOutField: 'UF_STOP', defaultConsent: false };
  const app = createApp({ db, scheduler, now: () => clock.now, bitrix: { client: fb.client, config, log: () => {} } });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const json = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  // Bitrix giden webhook'u gibi form-urlencoded gönder.
  const hook = async (event, id, token = 'tok') => {
    const form = new URLSearchParams({ event, 'data[FIELDS][ID]': String(id), 'auth[application_token]': token });
    const res = await fetch(`${base}/bitrix/webhook`, { method: 'POST', body: form });
    return { status: res.status, body: await res.json() };
  };
  return { db, clock, sent, scheduler, fb, config, json, hook, close: () => server.close() };
}

const steps = (label) => [
  { day_offset: 0, send_time: '00:00', message: `Merhaba {ad}, {proje} ${label}` },
  { day_offset: 3, send_time: '11:00', message: `{proje} hâlâ değerlendiriyor musunuz? (${label})` },
];

test('Bitrix aşamasına giren müşteriye o projenin serisi başlar, aşama değişince eski seri durur', async (t) => {
  const env = setup();
  t.after(env.close);
  const a = await env.json('POST', '/campaigns', { name: 'Ankaport - İlk görüşme', type: 'proje', project: 'Ankaport Saray',
    bitrix_entity: 'deal', bitrix_stages: ['C1:NEW'], bitrix_project: '45', steps: steps('ilk') });
  const b = await env.json('POST', '/campaigns', { name: 'Ankaport - Teklif', type: 'proje', project: 'Ankaport Saray',
    bitrix_entity: 'deal', bitrix_stages: ['C1:PREPARATION', 'C1:PREPAYMENT'], bitrix_project: '45', steps: steps('teklif') });
  assert.strictEqual(a.status, 201);

  env.fb.deals[10] = { ID: '10', STAGE_ID: 'C1:NEW', CONTACT_ID: '7', UF_PROJE: '45' };
  let r = await env.hook('ONCRMDEALADD', 10);
  assert.strictEqual(r.body.action, 'enrolled');
  await env.scheduler.tick();
  assert.deepStrictEqual(env.sent, [{ phone: '5334445566', body: 'Merhaba Mehmet, Ankaport Saray ilk' }]);

  // Başka bir alan güncellendi, aşama aynı: tekrar başlatma yok.
  r = await env.hook('ONCRMDEALUPDATE', 10);
  assert.strictEqual(r.body.action, 'unchanged');

  // Teklif aşamasına geçti.
  env.fb.deals[10].STAGE_ID = 'C1:PREPARATION';
  r = await env.hook('ONCRMDEALUPDATE', 10);
  assert.strictEqual(r.body.action, 'enrolled');
  assert.strictEqual(r.body.cancelled, 1);
  await env.scheduler.tick();
  assert.strictEqual(env.sent[1].body, 'Merhaba Mehmet, Ankaport Saray teklif');
  let enr = (await env.json('GET', '/enrollments')).body;
  assert.deepStrictEqual(Object.fromEntries(enr.map((e) => [e.campaign_id, e.status])), { [a.body.id]: 'cancelled', [b.body.id]: 'active' });

  // Aynı kampanyanın diğer statüsüne geçti: seri baştan başlamaz, devam eder.
  env.fb.deals[10].STAGE_ID = 'C1:PREPAYMENT';
  r = await env.hook('ONCRMDEALUPDATE', 10);
  assert.deepStrictEqual([r.body.action, r.body.cancelled], ['enrolled', 0]);
  await env.scheduler.tick();
  assert.strictEqual(env.sent.length, 2);

  // Kampanyasız ara statü (ör. "yapay zeka arıyor"): seri devam eder.
  env.fb.deals[10].STAGE_ID = 'C1:CALLING';
  r = await env.hook('ONCRMDEALUPDATE', 10);
  assert.deepStrictEqual([r.body.action, r.body.cancelled], ['no-campaign', 0]);
  assert.strictEqual((await env.json('GET', '/enrollments?status=active')).body.length, 1);

  // Durdurma statüsü (satış): seri durur.
  await env.json('PUT', '/settings', { bitrix_stop_stages: ['C1:WON', 'C1:LOSE'] });
  env.fb.deals[10].STAGE_ID = 'C1:WON';
  r = await env.hook('ONCRMDEALUPDATE', 10);
  assert.deepStrictEqual([r.body.action, r.body.cancelled], ['stopped', 1]);
  enr = (await env.json('GET', '/enrollments?status=active')).body;
  assert.strictEqual(enr.length, 0);
});

test('farklı proje, telefonsuz kayıt, izinsiz kişi ve yanlış anahtar', async (t) => {
  const env = setup();
  t.after(env.close);
  await env.json('POST', '/campaigns', { name: 'A', bitrix_entity: 'deal', bitrix_stages: ['C1:NEW'], bitrix_project: '45', steps: steps('x') });

  env.fb.deals[20] = { ID: '20', STAGE_ID: 'C1:NEW', CONTACT_ID: '7', UF_PROJE: '46' };
  assert.strictEqual((await env.hook('ONCRMDEALADD', 20)).body.action, 'no-campaign');

  env.fb.deals[21] = { ID: '21', STAGE_ID: 'C1:NEW', CONTACT_ID: '0', UF_PROJE: '45' };
  assert.strictEqual((await env.hook('ONCRMDEALADD', 21)).body.action, 'no-phone');

  env.fb.contacts[8] = { ID: '8', NAME: 'İzinsiz', PHONE: [{ VALUE: '05351112233' }], UF_IYS: 'N' };
  env.fb.deals[22] = { ID: '22', STAGE_ID: 'C1:NEW', CONTACT_ID: '8', UF_PROJE: '45' };
  assert.strictEqual((await env.hook('ONCRMDEALADD', 22)).body.action, 'enrolled');
  await env.scheduler.tick();
  assert.strictEqual(env.sent.length, 0);

  assert.strictEqual((await env.hook('ONCRMDEALADD', 22, 'yanlis')).status, 401);
  assert.strictEqual((await env.hook('ONCRMCONTACTUPDATE', 7)).body.action, 'ignored');
});

test('panel için aşama ve proje listeleri', async (t) => {
  const env = setup();
  t.after(env.close);
  assert.deepStrictEqual((await env.json('GET', '/bitrix/stages?type=deal')).body, [
    { id: 'NEW', name: 'Genel › Yeni' }, { id: 'C1:NEW', name: 'Ankaport › İlk görüşme' },
  ]);
  assert.deepStrictEqual((await env.json('GET', '/bitrix/stages?type=lead')).body, [{ id: 'NEW', name: 'Yeni lead' }]);
  assert.strictEqual((await env.json('GET', '/bitrix/project-options?type=deal')).body[1].name, 'West Point');
  const bad = await env.json('POST', '/campaigns', { name: 'X', bitrix_entity: 'deal', steps: [] });
  assert.strictEqual(bad.status, 400);
});

test('lead: telefon bağlı kişiden alınır, "bir daha aranmasın" seriyi başlatmaz', async (t) => {
  const env = setup();
  t.after(env.close);
  await env.json('POST', '/campaigns', { name: 'Ankaport', project: 'Ankaport', bitrix_entity: 'lead', bitrix_stages: ['UC_0RQEPM'], steps: steps('x') });
  env.fb.leads[5] = { ID: '5', STATUS_ID: 'UC_0RQEPM', TITLE: 'Facebook form', HAS_PHONE: 'N', CONTACT_ID: '7' };
  const r = await env.hook('ONCRMLEADADD', 5);
  assert.strictEqual(r.body.action, 'enrolled');
  await env.scheduler.tick();
  assert.deepStrictEqual(env.sent, [{ phone: '5334445566', body: 'Merhaba Mehmet, Ankaport x' }]);

  env.fb.leads[6] = { ID: '6', STATUS_ID: 'UC_0RQEPM', NAME: 'Ali', PHONE: [{ VALUE: '05557778899' }], UF_STOP: '1' };
  assert.strictEqual((await env.hook('ONCRMLEADADD', 6)).body.action, 'stopped');
});

test('doldurulmamış [ALAN] içeren kampanya aktif edilemez', async (t) => {
  const env = setup();
  t.after(env.close);
  const bad = { name: 'F', steps: [{ day_offset: 5, send_time: '10:30', message: 'Fiyat: [FİYAT]' }] };
  const r = await env.json('POST', '/campaigns', bad);
  assert.strictEqual(r.status, 400);
  assert.match(r.body.error, /\[FİYAT\]/);
  const draft = await env.json('POST', '/campaigns', { ...bad, active: false });
  assert.strictEqual(draft.status, 201);
  assert.strictEqual((await env.json('PUT', `/campaigns/${draft.body.id}`, { active: true })).status, 400);
});

test('XRE kurulumu: 8 proje, 1-3-5-10-15-30, eski projeleri kapatır, gönderilmiş mesajlar tekrar gitmez', async () => {
  const { run, PROJECTS, RETIRED, DAYS } = require('../scripts/xre-kurulum');
  const db = openDb(':memory:');
  // Önceki sürümden kalmış durum: aktif West Point (3-5-10-15-20-30, 3. gün gönderilmiş) ve aktif Eskişehir serisi.
  db.exec(`INSERT INTO campaigns (id, name, project, active, bitrix_entity, bitrix_stages) VALUES
      (1, 'West Point - Teşvik serisi', 'West Point', 1, 'lead', '["UC_3CG0TQ"]'),
      (9, 'Eskisehir - Teşvik serisi', 'Eskisehir', 1, 'lead', '["UC_1216EB"]');
    INSERT INTO campaign_steps (campaign_id, day_offset, send_time, message) VALUES
      (1, 3, '10:30', 'eski 3'), (1, 5, '10:30', 'eski 5'), (1, 20, '10:30', 'eski 20'), (9, 3, '10:30', 'x');
    INSERT INTO customers (id, name, phone, consent) VALUES (1, 'A', '5321112233', 1);
    INSERT INTO enrollments (id, customer_id, campaign_id, start_date) VALUES (1, 1, 1, '2026-12-25'), (2, 1, 9, '2026-12-25');
    INSERT INTO messages (enrollment_id, step_id, phone, body, due_at, status, attempts, updated_at)
      VALUES (1, 1, '5321112233', 'eski 3', '2026-12-28T07:30:00Z', 'sent', 1, '2026-12-28T07:30:00Z');
    INSERT INTO settings (key, value) VALUES ('bitrix_stop_stages', '["UC_4WD4HQ","ELLE"]');`);
  const logs = [];
  run(db, (m) => logs.push(m));
  run(db, () => {}); // tekrar çalıştırmak çoğaltmaz

  const camps = db.prepare('SELECT * FROM campaigns ORDER BY id').all();
  assert.strictEqual(camps.length, PROJECTS.length + 1);
  const wp = camps.find((c) => c.id === 1);
  assert.strictEqual(wp.active, 1); // aktif kampanyanın durumu korunur
  assert.deepStrictEqual(JSON.parse(wp.bitrix_stages), PROJECTS[0].stages);
  assert.ok(camps.filter((c) => c.id > 9).every((c) => c.active === 0)); // yeni projeler pasif
  assert.strictEqual(camps.find((c) => c.id === 9).active, 0); // Eskişehir kapatıldı
  assert.strictEqual(db.prepare('SELECT status FROM enrollments WHERE id = 2').get().status, 'cancelled');
  assert.ok(RETIRED.includes('Eskisehir - Teşvik serisi'));

  for (const c of camps.filter((c) => c.id !== 9)) {
    const rows = db.prepare('SELECT * FROM campaign_steps WHERE campaign_id = ? ORDER BY day_offset').all(c.id);
    assert.deepStrictEqual(rows.map((r) => r.day_offset), DAYS, c.name);
    assert.ok(rows.every((r) => r.message.length <= 160 && !/[çğıöşüÇĞİÖŞÜ]/.test(r.message) && !/\[[^\]]+\]/.test(r.message)), c.name);
  }
  // 3. gün adımı yerinde güncellendi: gönderim kaydı duruyor, yani o mesaj tekrar gitmez.
  const step3 = db.prepare('SELECT id, message FROM campaign_steps WHERE campaign_id = 1 AND day_offset = 3').get();
  assert.strictEqual(step3.id, 1);
  assert.notStrictEqual(step3.message, 'eski 3');
  assert.strictEqual(db.prepare('SELECT COUNT(*) n FROM messages WHERE step_id = 1').get().n, 1);

  const stop = JSON.parse(db.prepare(`SELECT value FROM settings WHERE key = 'bitrix_stop_stages'`).get().value);
  assert.ok(stop.includes('ELLE') && stop.includes('UC_5THYGJ') && stop.includes('UC_PTDA4Y'));
  // Formu olan projelerin her mesajında kendi formu var; diğerlerinde form linki yok.
  const { FORM } = require('../scripts/xre-kurulum');
  const formOf = { 'West Point': FORM.westPoint, 'AnkaPort Saray': FORM.ankaport, 'IZ Royal': FORM.izRoyal };
  for (const p of PROJECTS) {
    for (const m of p.messages) {
      if (formOf[p.project]) assert.ok(m.includes(formOf[p.project]), `${p.project}: ${m}`);
      else assert.ok(!m.includes('form.xre.com.tr'), `${p.project}: ${m}`);
    }
  }
  // Hiçbir projenin tetikleyici statüsü durdurma listesinde olmamalı.
  for (const p of PROJECTS) assert.ok(p.stages.every((st) => !stop.includes(st)), p.project);
});

test('eski lead\'ler: önizleme, kuyruğa alma (tekrarsız), cron ile işleme', async (t) => {
  const { createBitrixSync } = require('../src/bitrix');
  const { createServices } = require('../src/services');
  const env = setup();
  t.after(env.close);
  const c = await env.json('POST', '/campaigns', { name: 'Ankaport', project: 'Ankaport', active: false, bitrix_entity: 'lead', bitrix_stages: ['UC_0RQEPM'], steps: steps('x') });
  env.fb.leads[5] = { ID: '5', STATUS_ID: 'UC_0RQEPM', CONTACT_ID: '7' };
  env.fb.leads[6] = { ID: '6', STATUS_ID: 'UC_0RQEPM', NAME: 'Ret', PHONE: [{ VALUE: '05557778899' }], UF_STOP: 'Y' };
  env.fb.leads[8] = { ID: '8', STATUS_ID: 'IN_PROCESS', NAME: 'Diger', PHONE: [{ VALUE: '05550001122' }] };

  assert.strictEqual((await env.json('POST', '/bitrix/backfill', { campaign_id: c.body.id })).status, 400); // pasif
  await env.json('PUT', `/campaigns/${c.body.id}`, { active: true });

  const preview = await env.json('POST', '/bitrix/backfill', { campaign_id: c.body.id, days: 90 });
  assert.deepStrictEqual(preview.body, { campaign_id: c.body.id, found: 2, already_queued: 0, dry_run: true });
  assert.ok(env.fb.listCalls.at(-1)['>=DATE_CREATE']);
  assert.strictEqual((await env.json('GET', '/enrollments')).body.length, 0); // önizleme bir şey eklemez

  assert.strictEqual((await env.json('POST', '/bitrix/backfill', { campaign_id: c.body.id, dry_run: false })).body.queued, 2);
  assert.strictEqual((await env.json('POST', '/bitrix/backfill', { campaign_id: c.body.id, dry_run: false })).body.queued, 0);

  const services = createServices({ db: env.db, now: () => env.clock.now });
  const sync = createBitrixSync({ db: env.db, client: env.fb.client, config: env.config, ...services, log: () => {} });
  assert.deepStrictEqual(await sync.processBackfill({ limit: 1, throttleMs: 0 }), { processed: 1 });
  await sync.processBackfill({ throttleMs: 0 });
  const [st] = (await env.json('GET', '/bitrix/backfill')).body;
  assert.deepStrictEqual([st.pending, st.done, st.enrolled, st.skipped], [0, 2, 1, 1]);
  const enr = (await env.json('GET', '/enrollments')).body;
  assert.deepStrictEqual(enr.map((e) => [e.phone, e.status]), [['5334445566', 'active']]);
});

test('seri bir kez gider: tamamlanınca statüye tekrar girse de yeniden başlamaz; iptalden dönen kaldığı yerden devam eder', async (t) => {
  const env = setup();
  t.after(env.close);
  await env.json('PUT', '/settings', { bitrix_stop_stages: ['C1:LOSE'] });
  await env.json('POST', '/campaigns', { name: 'A', project: 'Ankaport', bitrix_entity: 'deal', bitrix_stages: ['C1:NEW'],
    steps: [1, 3, 30].map((d) => ({ day_offset: d, send_time: '10:30', message: `gün ${d}` })) });
  env.fb.deals[10] = { ID: '10', STAGE_ID: 'C1:NEW', CONTACT_ID: '7' };
  await env.hook('ONCRMDEALADD', 10); // 14 Ekim
  const runDays = async (from, days) => {
    for (let h = 0; h < days * 24; h += 1) {
      env.clock.now = new Date(Date.parse(from) + h * 3600 * 1000);
      await env.scheduler.tick();
    }
  };
  // İptal (2. günde olumsuz) ve geri dönüş (2. gün): seri baştan başlamaz, 3. gün mesajıyla devam eder.
  await runDays('2026-10-14T09:00:00Z', 2);
  assert.deepStrictEqual(env.sent.map((s) => s.body), ['gün 1']);
  env.fb.deals[10].STAGE_ID = 'C1:LOSE';
  assert.strictEqual((await env.hook('ONCRMDEALUPDATE', 10)).body.action, 'stopped');
  env.fb.deals[10].STAGE_ID = 'C1:NEW';
  await env.hook('ONCRMDEALUPDATE', 10);
  await runDays('2026-10-16T09:00:00Z', 30);
  assert.deepStrictEqual(env.sent.map((s) => s.body), ['gün 1', 'gün 3', 'gün 30']);
  assert.strictEqual((await env.json('GET', '/enrollments')).body[0].status, 'completed');

  // 2. ay: statüden çıkıp tekrar girse ve aynı numarayla yeni lead gelse de seri tekrar gitmez.
  env.fb.deals[10].STAGE_ID = 'C1:CALLING';
  await env.hook('ONCRMDEALUPDATE', 10);
  env.fb.deals[10].STAGE_ID = 'C1:NEW';
  await env.hook('ONCRMDEALUPDATE', 10);
  env.fb.deals[11] = { ID: '11', STAGE_ID: 'C1:NEW', CONTACT_ID: '7' };
  await env.hook('ONCRMDEALADD', 11);
  await runDays('2026-11-15T09:00:00Z', 31);
  assert.strictEqual(env.sent.length, 3);
  assert.strictEqual((await env.json('GET', '/enrollments')).body[0].status, 'completed');
});

test('yedek senkron: webhook gelmese de statüye giren lead seriye girer, durdurma statüsünde seri durur', async (t) => {
  const { createBitrixSync } = require('../src/bitrix');
  const { createServices } = require('../src/services');
  const env = setup();
  t.after(env.close);
  await env.json('PUT', '/settings', { bitrix_stop_stages: ['UC_4WD4HQ'] });
  await env.json('POST', '/campaigns', { name: 'Gokdemir', project: 'Gokdemir Deniz', bitrix_entity: 'lead', bitrix_stages: ['UC_9E3Z63'], steps: steps('x') });
  await env.json('POST', '/campaigns', { name: 'Kapali', active: false, bitrix_entity: 'lead', bitrix_stages: ['UC_KAPALI'], steps: steps('y') });
  const sync = createBitrixSync({ db: env.db, client: env.fb.client, config: env.config, ...createServices({ db: env.db, now: () => env.clock.now }), log: () => {} });

  // İlk çalışma sadece başlangıç noktasını kaydeder; eski kayıtlara dokunmaz.
  env.fb.leads[1] = { ID: '1', STATUS_ID: 'UC_9E3Z63', NAME: 'Eski', PHONE: [{ VALUE: '05550000001' }], DATE_MODIFY: '2000-01-01T00:00:00+03:00' };
  assert.deepStrictEqual(await sync.pollRecent({ throttleMs: 0 }), { checked: 0, synced: 0, errors: 0 });
  assert.strictEqual(env.fb.pollCalls.length, 0);

  // Webhook gelmeden Gökdemir statüsüne giren yeni lead.
  env.fb.leads[2] = { ID: '2', STATUS_ID: 'UC_9E3Z63', NAME: 'Yeni', PHONE: [{ VALUE: '05550000002' }], DATE_MODIFY: '2099-01-01T10:00:00+03:00' };
  let r = await sync.pollRecent({ throttleMs: 0 });
  assert.deepStrictEqual([r.checked, r.synced], [1, 1]);
  assert.deepStrictEqual(env.fb.pollCalls.at(-1).STATUS_ID.sort(), ['UC_4WD4HQ', 'UC_9E3Z63']); // pasif kampanya sorgulanmaz
  let enr = (await env.json('GET', '/enrollments')).body;
  assert.deepStrictEqual(enr.map((e) => [e.phone, e.status]), [['5550000002', 'active']]);

  // Değişmeyen kayıt tekrar senkronlanmaz.
  r = await sync.pollRecent({ throttleMs: 0 });
  assert.deepStrictEqual([r.checked, r.synced], [1, 0]);

  // OLUMSUZ'a çekildi (webhook yok): seri durur.
  Object.assign(env.fb.leads[2], { STATUS_ID: 'UC_4WD4HQ', DATE_MODIFY: '2099-01-01T11:00:00+03:00' });
  r = await sync.pollRecent({ throttleMs: 0 });
  assert.strictEqual(r.synced, 1);
  enr = (await env.json('GET', '/enrollments')).body;
  assert.strictEqual(enr[0].status, 'cancelled');
});
