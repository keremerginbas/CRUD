'use strict';
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const { tx } = require('./db');
const { authRoutes, adminOnly, saveUser } = require('./auth');
const { parseContacts } = require('./import');
const T = require('./text');
const TYPES = ['info', 'campaign', 'campaign_merchant'];

class Bad extends Error { constructor(m, status = 400) { super(m); this.status = status; } }

function createApp(db, client, worker, { secure = false, trustProxy = false, staticDir } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
    // Başka sitelerden gelen istekleri engeller.
    if (req.path.startsWith('/api') && req.method !== 'GET' && req.get('X-Panel') !== '1') return res.status(403).json({ error: 'Geçersiz istek.' });
    next();
  });
  app.use(express.json({ limit: '2mb' }));
  authRoutes(app, db, { secure });
  const setting = (k) => db.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value || '';
  const ok = (res) => res.json({ ok: true });
  const phoneOf = (v) => T.normalizePhone(v) || (() => { throw new Bad('Geçerli bir cep numarası yazın.'); })();

  app.get('/api/me', (req, res) => res.json({
    user: req.user, mode: client.mode, header: client.header, ...worker.state, footer: setting('campaignFooter'),
    unread: db.prepare("SELECT COUNT(*) n FROM messages WHERE dir='in' AND read=0").get().n,
  }));

  // --- Kişiler ve listeler
  app.get('/api/lists', (_q, res) => res.json(db.prepare('SELECT l.id,l.name,COUNT(m.contact_id) count FROM lists l LEFT JOIN members m ON m.list_id=l.id GROUP BY l.id ORDER BY l.name').all()));
  app.delete('/api/lists/:id', (req, res) => { db.prepare('DELETE FROM lists WHERE id=?').run(Number(req.params.id)); ok(res); });
  app.get('/api/contacts', (req, res) => {
    const list = Number(req.query.list) || 0, q = `%${String(req.query.q || '').replace(/[%_]/g, '')}%`, page = Math.max(0, Number(req.query.page) || 0);
    const where = `WHERE (?=0 OR c.id IN (SELECT contact_id FROM members WHERE list_id=?)) AND (c.name LIKE ? OR c.phone LIKE ?)`;
    const args = [list, list, q, q];
    res.json({
      total: db.prepare(`SELECT COUNT(*) n FROM contacts c ${where}`).get(...args).n,
      rows: db.prepare(`SELECT c.id,c.phone,c.name,c.extra,b.reason blocked FROM contacts c LEFT JOIN blocked b ON b.phone=c.phone ${where} ORDER BY c.name,c.id LIMIT 50 OFFSET ?`).all(...args, page * 50)
        .map((r) => ({ ...r, extra: JSON.parse(r.extra) })),
    });
  });
  const upsert = (c, listId) => {
    const old = db.prepare('SELECT id,name,extra FROM contacts WHERE phone=?').get(c.phone);
    let id = old?.id;
    if (old) db.prepare('UPDATE contacts SET name=?,extra=? WHERE id=?').run(c.name || old.name, JSON.stringify({ ...JSON.parse(old.extra), ...c.extra }), id);
    else id = Number(db.prepare('INSERT INTO contacts(phone,name,extra,created) VALUES(?,?,?,?)').run(c.phone, c.name, JSON.stringify(c.extra || {}), Date.now()).lastInsertRowid);
    if (listId) db.prepare('INSERT OR IGNORE INTO members VALUES(?,?)').run(listId, id);
    return !old;
  };
  const listByName = (name) => {
    db.prepare('INSERT OR IGNORE INTO lists(name) VALUES(?)').run(name);
    return db.prepare('SELECT id FROM lists WHERE name=?').get(name).id;
  };
  app.post('/api/contacts', (req, res) => {
    const phone = phoneOf(req.body.phone), list = String(req.body.list || '').trim();
    tx(db, () => upsert({ phone, name: String(req.body.name || '').trim(), extra: {} }, list && listByName(list)));
    ok(res);
  });
  app.delete('/api/contacts/:id', (req, res) => { db.prepare('DELETE FROM contacts WHERE id=?').run(Number(req.params.id)); ok(res); });
  app.post('/api/import', express.raw({ type: 'application/octet-stream', limit: '15mb' }), async (req, res, next) => {
    try {
      const list = String(req.query.list || '').trim();
      if (!list) throw new Bad('Liste adı yazın.');
      if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Bad('Dosya boş.');
      let p;
      try { p = await parseContacts(req.body); } catch (e) { throw new Bad(e.message); }
      const added = tx(db, () => { const id = listByName(list); return p.contacts.filter((c) => upsert(c, id)).length; });
      res.json({ total: p.contacts.length, added, updated: p.contacts.length - added, duplicates: p.duplicates, invalidCount: p.invalid.length, invalid: p.invalid.slice(0, 50) });
    } catch (e) { next(e); }
  });
  app.post('/api/blocked', (req, res) => {
    const phone = phoneOf(req.body.phone);
    if (req.body.blocked) {
      db.prepare("INSERT OR IGNORE INTO blocked VALUES(?,'Elle eklendi',?)").run(phone, Date.now());
      db.prepare("UPDATE messages SET status='failed', error='Alıcı engellendi' WHERE phone=? AND status='queued'").run(phone);
    } else db.prepare('DELETE FROM blocked WHERE phone=?').run(phone);
    ok(res);
  });

  // --- Gönderim
  function prepare(b) {
    if (!TYPES.includes(b.type)) throw new Bad('Mesaj türünü seçin.');
    let body = T.cleanText(b.body);
    if (!body) throw new Bad('Mesaj yazın.');
    const footer = b.type === 'info' ? '' : setting('campaignFooter');
    if (footer) body += `\n${footer}`;
    let people, label;
    if (b.listId) {
      label = db.prepare('SELECT name FROM lists WHERE id=?').get(Number(b.listId))?.name;
      if (!label) throw new Bad('Liste bulunamadı.');
      people = db.prepare('SELECT c.* FROM contacts c JOIN members m ON m.contact_id=c.id WHERE m.list_id=? ORDER BY c.id').all(Number(b.listId));
    } else {
      const phone = phoneOf(b.phone);
      people = [db.prepare('SELECT * FROM contacts WHERE phone=?').get(phone) || { phone, name: '', extra: '{}' }];
      label = people[0].name || phone;
    }
    people = people.map((p) => ({ ...p, extra: JSON.parse(p.extra) }));
    const blockedSet = new Set(db.prepare('SELECT phone FROM blocked').all().map((r) => r.phone));
    const recipients = people.filter((p) => !blockedSet.has(p.phone));
    const known = new Set(['ad', ...people.flatMap((p) => Object.keys(p.extra).map(T.key))]);
    const unknown = T.placeholders(body).filter((p) => !known.has(p));
    if (unknown.length) throw new Bad(`Bu alan listede yok: {${unknown.join('}, {')}}`);
    let segments = 0, max = 0;
    const messages = recipients.map((p) => {
      const text = T.cleanText(T.render(body, p)), i = T.smsInfo(text);
      if (i.unsupported.length) throw new Bad(`SMS ile gönderilemeyen karakter var: ${i.unsupported.slice(0, 5).join(' ')}`);
      segments += i.segments; max = Math.max(max, i.segments);
      return { phone: p.phone, body: text };
    });
    if (max > 6) throw new Bad('Mesaj çok uzun (en fazla 6 SMS).');
    const warnings = [];
    if (b.type === 'info' && T.looksCommercial(body)) warnings.push('Metin kampanya/tanıtım içeriyor gibi görünüyor. Öyleyse türü "Kampanya" seçin; bilgilendirme türünde İYS onayı kontrol edilmez.');
    if (b.type !== 'info' && !footer) warnings.push('Kampanya alt metni boş. Ticari SMS’te firma bilgisi ve ret (çıkış) yolu bulunmalı; Ayarlar’dan ekleyin.');
    const noName = T.placeholders(body).includes('ad') ? recipients.filter((p) => !p.name).length : 0;
    if (noName) warnings.push(`${noName} kişinin adı yok; mesajda ad boş çıkacak.`);
    return { body, label, messages, segments, max, warnings, blocked: people.length - recipients.length };
  }
  app.post('/api/preview', (req, res) => {
    const p = prepare(req.body);
    res.json({ recipients: p.messages.length, blocked: p.blocked, segments: p.segments, max: p.max, warnings: p.warnings, sample: p.messages[0]?.body || p.body, label: p.label });
  });
  app.post('/api/sends', (req, res) => {
    const clientKey = String(req.body.clientKey || '');
    if (!/^[\w-]{16,64}$/.test(clientKey)) throw new Bad('Geçersiz gönderim anahtarı.');
    const same = db.prepare('SELECT id FROM sends WHERE client_key=?').get(clientKey);
    if (same) return res.json({ id: same.id, repeated: true });
    const p = prepare(req.body);
    if (!p.messages.length) throw new Bad('Gönderilecek kişi yok.');
    if (req.body.expected !== p.messages.length || req.body.expectedSegments !== p.segments) throw new Bad('Liste veya metin değişti. Önizlemeyi yenileyip tekrar onaylayın.', 409);
    const now = Date.now();
    const id = tx(db, () => {
      const sid = Number(db.prepare('INSERT INTO sends(client_key,type,body,label,user_id,created) VALUES(?,?,?,?,?,?)').run(clientKey, req.body.type, p.body, p.label, req.user.id, now).lastInsertRowid);
      const ins = db.prepare("INSERT INTO messages(send_id,dir,phone,body,status,created) VALUES(?,'out',?,?,'queued',?)");
      for (const m of p.messages) ins.run(sid, m.phone, m.body, now);
      return sid;
    });
    worker.sendQueued().catch((e) => console.error(e));
    res.json({ id });
  });
  app.get('/api/sends', (_q, res) => res.json(db.prepare(`SELECT s.id,s.type,s.body,s.label,s.created,u.name user,COUNT(m.id) total,
    SUM(m.status='delivered') delivered, SUM(m.status='failed') failed, SUM(m.status='unknown') unknown, SUM(m.status IN('queued','sending','pending')) waiting
    FROM sends s JOIN users u ON u.id=s.user_id JOIN messages m ON m.send_id=s.id GROUP BY s.id ORDER BY s.id DESC LIMIT 100`).all()));
  app.get('/api/sends/:id', (req, res) => res.json(db.prepare(`SELECT m.id,m.phone,c.name,m.body,m.status,m.error,m.delivered FROM messages m LEFT JOIN contacts c ON c.phone=m.phone
    WHERE m.send_id=? ORDER BY m.status='delivered', m.id LIMIT 500`).all(Number(req.params.id))));

  // --- Konuşmalar
  app.get('/api/conversations', (req, res) => {
    const q = `%${String(req.query.q || '').replace(/[%_]/g, '')}%`;
    res.json(db.prepare(`SELECT m.phone,c.name,m.body,m.dir,m.status,m.created,(SELECT COUNT(*) FROM messages x WHERE x.phone=m.phone AND x.dir='in' AND x.read=0) unread
      FROM (SELECT MAX(id) id FROM messages GROUP BY phone) t JOIN messages m ON m.id=t.id LEFT JOIN contacts c ON c.phone=m.phone
      WHERE m.phone LIKE ? OR c.name LIKE ? ORDER BY m.id DESC LIMIT 200`).all(q, q));
  });
  app.get('/api/conversations/:phone', (req, res) => res.json({
    messages: db.prepare(`SELECT * FROM (SELECT m.id,m.dir,m.body,m.status,m.error,m.created,u.name user FROM messages m LEFT JOIN sends s ON s.id=m.send_id LEFT JOIN users u ON u.id=s.user_id
      WHERE m.phone=? ORDER BY m.created DESC,m.id DESC LIMIT 200) ORDER BY created,id`).all(req.params.phone),
    contact: db.prepare('SELECT id,name FROM contacts WHERE phone=?').get(req.params.phone) || null,
    blocked: !!db.prepare('SELECT 1 FROM blocked WHERE phone=?').get(req.params.phone), canSend: !!T.normalizePhone(req.params.phone),
  }));
  app.post('/api/conversations/:phone/read', (req, res) => { db.prepare("UPDATE messages SET read=1 WHERE phone=? AND dir='in'").run(req.params.phone); ok(res); });

  // --- Şablonlar, ayarlar, kullanıcılar
  app.get('/api/templates', (_q, res) => res.json(db.prepare('SELECT * FROM templates ORDER BY name').all()));
  app.post('/api/templates', (req, res) => {
    const name = String(req.body.name || '').trim(), body = T.cleanText(req.body.body);
    if (!name || !body || !TYPES.includes(req.body.type)) throw new Bad('Şablon adı, metin ve tür gerekli.');
    db.prepare('INSERT INTO templates(name,body,type) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET body=excluded.body,type=excluded.type').run(name, body, req.body.type); ok(res);
  });
  app.delete('/api/templates/:id', (req, res) => { db.prepare('DELETE FROM templates WHERE id=?').run(Number(req.params.id)); ok(res); });
  app.put('/api/footer', adminOnly, (req, res) => {
    db.prepare("INSERT INTO settings VALUES('campaignFooter',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(T.cleanText(req.body.footer)); ok(res);
  });
  app.get('/api/users', adminOnly, (_q, res) => res.json(db.prepare('SELECT id,username,name,role,active FROM users ORDER BY name').all()));
  app.post('/api/users', adminOnly, (req, res) => {
    try { saveUser(db, req.body); } catch (e) { throw new Bad(/UNIQUE/.test(e.message) ? 'Bu kullanıcı adı var.' : e.message); } ok(res);
  });
  app.put('/api/users/:id/active', adminOnly, (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user.id) throw new Bad('Kendi hesabınızı kapatamazsınız.');
    db.prepare('UPDATE users SET active=? WHERE id=?').run(req.body.active ? 1 : 0, id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); ok(res);
  });

  app.use('/api', (_q, res) => res.status(404).json({ error: 'Bulunamadı.' }));
  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get('*', (_q, res) => res.sendFile(path.join(staticDir, 'index.html')));
  }
  // eslint-disable-next-line no-unused-vars
  app.use((e, _q, res, _n) => {
    const status = e.status || 500;
    if (status >= 500) console.error(e);
    res.status(status).json({ error: e.type === 'entity.too.large' ? 'Dosya çok büyük (en fazla 15 MB).' : status < 500 ? e.message : 'Sunucu hatası.' });
  });
  return app;
}
module.exports = { createApp };
