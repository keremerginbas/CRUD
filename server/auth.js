'use strict';
const crypto = require('node:crypto');
const DAY = 864e5;
const hashPassword = (p) => { const s = crypto.randomBytes(16).toString('hex'); return `${s}:${crypto.scryptSync(p, s, 32).toString('hex')}`; };
const checkPassword = (p, stored) => { const [s, h] = stored.split(':'); return crypto.timingSafeEqual(crypto.scryptSync(p, s, 32), Buffer.from(h, 'hex')); };
const DUMMY = hashPassword('x');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const token = (req) => /(?:^|; )sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];

function saveUser(db, { username, name, password, role = 'user' }) {
  if (!username?.trim() || !name?.trim()) throw new Error('Kullanıcı adı ve ad gerekli.');
  if (typeof password !== 'string' || password.length < 10) throw new Error('Şifre en az 10 karakter olmalı.');
  db.prepare('INSERT INTO users(username,name,pass,role) VALUES(?,?,?,?)').run(username.trim().toLowerCase(), name.trim(), hashPassword(password), role === 'admin' ? 'admin' : 'user');
}

function authRoutes(app, db, { secure }) {
  const fails = new Map();
  app.post('/api/login', (req, res) => {
    const username = String(req.body.username || '').trim().toLowerCase(), k = `${req.ip}|${username}`;
    const f = fails.get(k);
    if (f && f.n >= 5 && Date.now() < f.until) return res.status(429).json({ error: 'Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.' });
    const u = db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(username);
    if (!checkPassword(String(req.body.password || ''), u?.pass || DUMMY) || !u) {
      if (fails.size > 5000) fails.clear();
      fails.set(k, { n: (f && Date.now() < f.until ? f.n : 0) + 1, until: Date.now() + 15 * 60000 });
      return res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' });
    }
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
  app.post('/api/logout', (req, res) => { db.prepare('DELETE FROM sessions WHERE token=?').run(sha(token(req))); res.clearCookie('sid'); res.json({ ok: true }); });
}
const adminOnly = (req, res, next) => (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Bu işlem için yönetici olmalısınız.' }));
module.exports = { authRoutes, adminOnly, saveUser };
