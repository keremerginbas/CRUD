'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const express = require('express');
const scrypt = promisify(crypto.scrypt);
const DAY = 864e5;
const hashPassword = (p) => { const s = crypto.randomBytes(16).toString('hex'); return `${s}:${crypto.scryptSync(p, s, 32).toString('hex')}`; };
const checkPassword = async (p, stored) => { const [s, h] = stored.split(':'); return crypto.timingSafeEqual(await scrypt(p, s, 32), Buffer.from(h, 'hex')); };
function validPassword(p) { if (typeof p !== 'string' || p.length < 10 || p.length > 200) throw new Error('Şifre 10-200 karakter olmalı.'); return p; }
const DUMMY = hashPassword('x');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const token = (req) => /(?:^|; )sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];

function saveUser(db, { username, name, password, role = 'user' }) {
  if (!username?.trim() || !name?.trim()) throw new Error('Kullanıcı adı ve ad gerekli.');
  if (username.trim().length > 64) throw new Error('Kullanıcı adı çok uzun.');
  validPassword(password);
  db.prepare('INSERT INTO users(username,name,pass,role) VALUES(?,?,?,?)').run(username.trim().toLowerCase(), name.trim(), hashPassword(password), role === 'admin' ? 'admin' : 'user');
}

/** Şifreyi değiştirir ve (varsa keep dışındaki) oturumları kapatır. */
function setPassword(db, id, password, keep = '') {
  db.prepare('UPDATE users SET pass=? WHERE id=?').run(hashPassword(validPassword(password)), id);
  db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(id, keep);
}

function authRoutes(app, db, { secure }) {
  const fails = new Map(); let running = 0;
  const WINDOW = 15 * 60000;
  const count = (k) => { const f = fails.get(k); return f && Date.now() < f.until ? f.n : 0; };
  const fail = (k) => {
    if (fails.size > 5000) for (const [x, f] of fails) if (Date.now() >= f.until) fails.delete(x);
    if (fails.size < 20000) fails.set(k, { n: count(k) + 1, until: Date.now() + WINDOW });
  };
  app.post('/api/login', express.json({ limit: '10kb' }), async (req, res) => {
    const username = String(req.body.username || '').trim().toLowerCase(), password = String(req.body.password || '');
    if (username.length > 64 || password.length > 200) return res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' });
    const k = `${req.ip}|${username}`;
    if (count(k) >= 5 || count(req.ip) >= 30) return res.status(429).json({ error: 'Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.' });
    if (running >= 4) return res.status(429).json({ error: 'Sunucu meşgul, tekrar deneyin.' });
    running++;
    const u = db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(username);
    let good = false;
    try { good = (await checkPassword(password, u?.pass || DUMMY)) && !!u; } catch { good = false; } finally { running--; }
    if (!good) { fail(k); fail(req.ip); return res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' }); }
    fails.delete(k);
    const t = crypto.randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(t), u.id, Date.now() + 7 * DAY);
    res.cookie('sid', t, { httpOnly: true, sameSite: 'strict', secure, maxAge: 7 * DAY });
    res.json({ ok: true });
  });
  app.use('/api', (req, res, next) => {
    const t = token(req);
    req.user = t && db.prepare('SELECT u.id,u.username,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1').get(sha(t), Date.now());
    if (!req.user) return res.status(401).json({ error: 'Giriş yapın.' });
    next();
  });
  app.use(express.json({ limit: '200kb' }));
  app.post('/api/password', async (req, res) => {
    const u = db.prepare('SELECT pass FROM users WHERE id=?').get(req.user.id);
    if (count(`p${req.user.id}`) >= 5) return res.status(429).json({ error: 'Çok fazla hatalı deneme.' });
    let good = false;
    try { good = await checkPassword(String(req.body.current || '').slice(0, 200), u.pass); } catch { good = false; }
    if (!good) { fail(`p${req.user.id}`); return res.status(400).json({ error: 'Mevcut şifre hatalı.' }); }
    try { setPassword(db, req.user.id, req.body.password, sha(token(req))); } catch (e) { return res.status(400).json({ error: e.message }); }
    res.json({ ok: true });
  });
  app.post('/api/logout', (req, res) => { db.prepare('DELETE FROM sessions WHERE token=?').run(sha(token(req))); res.clearCookie('sid'); res.json({ ok: true }); });
}
const adminOnly = (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Bu işlem için yönetici olmalısınız.' }));
module.exports = { authRoutes, adminOnly, saveUser, setPassword };
