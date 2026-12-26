'use strict';
const { tx } = require('./db');
const { STATUS } = require('./netgsm');
const { normalizePhone, isOptOut, smsInfo } = require('./text');
const BATCH = 100, REPORT_GAP = 65000, REPORT_MAX_AGE = 4 * 864e5;
// Hesap/sınır sorunları: mesajlar sırada kalır, düzelince devam eder.
const RETRY_CODES = new Set(['30', '40', '80', '100', '101']);

function createWorker(db, client, { reportGap = REPORT_GAP, pauseMs = 60000 } = {}) {
  const asked = new Map();
  const state = { lastError: null, sendError: null, lastInbox: null };
  let stopping = false, pausedUntil = 0;
  // Sunucu gönderim ortasında kapandıysa sonucu bilemeyiz; tekrar göndermeyiz.
  db.prepare("UPDATE messages SET status='unknown', error='Sunucu gönderim sırasında kapandı' WHERE status='sending'").run();

  async function sendQueued() {
    while (!stopping && Date.now() >= pausedUntil) {
      db.prepare("UPDATE messages SET status='failed', error='Alıcı engelli' WHERE status='queued' AND phone IN (SELECT phone FROM blocked)").run();
      const first = db.prepare("SELECT m.send_id, s.type FROM messages m JOIN sends s ON s.id=m.send_id WHERE m.status='queued' ORDER BY m.id LIMIT 1").get();
      if (!first) { state.sendError = null; return; }
      const rows = db.prepare("SELECT id, phone, body FROM messages WHERE send_id=? AND status='queued' ORDER BY id LIMIT ?").all(first.send_id, client.batch || BATCH);
      const mark = (status, error, jobid) => tx(db, () => {
        const q = db.prepare('UPDATE messages SET status=?, error=?, jobid=? WHERE id=?');
        for (const r of rows) q.run(status, error ?? null, jobid ?? null, r.id);
      });
      const pause = (ms, message) => { pausedUntil = Date.now() + ms; state.sendError = `Gönderim beklemede: ${message}`; };
      mark('sending');
      let jobid;
      try {
        jobid = await client.send(first.type, rows, rows.some((r) => smsInfo(r.body).turkish));
      } catch (e) {
        if (e.notSent || e.retry || RETRY_CODES.has(e.code)) { mark('queued'); pause(pauseMs, e.message); return; }
        if (e.code) { mark('failed', e.message); continue; }
        // Sonuç bilinmiyor: bu grup tekrar gönderilmez, kalanlar bekletilir.
        mark('unknown', e.message); pause(pauseMs, e.message); return;
      }
      try { mark(client.reports === false ? 'accepted' : 'pending', null, jobid); } catch (e) {
        console.error(`İş ${jobid} gönderildi ama kaydedilemedi:`, e.message);
        pause(Infinity, 'veritabanına yazılamıyor, sunucu diskini kontrol edin'); return;
      }
    }
  }

  async function pollReports() {
    const jobs = db.prepare("SELECT jobid, MIN(created) c FROM messages WHERE status='pending' AND created>? GROUP BY jobid ORDER BY c").all(Date.now() - REPORT_MAX_AGE);
    const live = new Set(jobs.map((j) => j.jobid));
    for (const k of asked.keys()) if (!live.has(k)) asked.delete(k);
    const due = jobs.filter((j) => Date.now() - (asked.get(j.jobid) || 0) >= reportGap)
      .sort((a, b) => (asked.get(a.jobid) || 0) - (asked.get(b.jobid) || 0)).slice(0, 8);
    for (const { jobid } of due) {
      asked.set(jobid, Date.now());
      try {
        const rows = await client.report(jobid);
        tx(db, () => {
          const q = db.prepare("UPDATE messages SET status=?, error=?, delivered=? WHERE jobid=? AND phone=? AND status='pending'");
          for (const r of rows) {
            const s = STATUS[r.status];
            if (s) q.run(s[0], s[1] ?? null, r.delivered ?? null, jobid, normalizePhone(r.phone) || r.phone);
          }
        });
      } catch (e) { if (e.code !== '80') state.lastError = e.message; }
    }
    db.prepare("UPDATE messages SET status='unknown', error='Netgsm sonucu alınamadı' WHERE status='pending' AND created<?").run(Date.now() - REPORT_MAX_AGE);
  }

  async function pollInbox() {
    try {
      const rows = await client.inbox();
      tx(db, () => {
        const ins = db.prepare("INSERT OR IGNORE INTO messages(dir,phone,body,status,netgsm_id,created,read) VALUES('in',?,?,'received',?,?,0)");
        for (const m of rows) {
          const phone = normalizePhone(m.from) || m.from;
          const added = ins.run(phone, m.text, m.id, m.at).changes;
          if (added && normalizePhone(m.from) && isOptOut(m.text)) {
            db.prepare("INSERT OR IGNORE INTO blocked VALUES(?,'SMS ile çıkış istedi',?)").run(phone, Date.now());
            db.prepare("UPDATE messages SET status='failed', error='Alıcı çıkış istedi' WHERE phone=? AND status='queued'").run(phone);
          }
        }
      });
      state.lastInbox = Date.now(); state.lastError = null;
    } catch (e) { state.lastError = e.message; }
  }

  const single = (fn) => { let run = null; return () => (run ||= fn().finally(() => { run = null; })); };
  const api = { state, sendQueued: single(sendQueued), pollReports: single(pollReports), pollInbox: single(pollInbox) };
  api.start = () => {
    const log = (e) => { state.lastError = e.message; console.error(e); };
    const t = [setInterval(() => api.sendQueued().catch(log), 3000)];
    if (client.reports !== false) t.push(setInterval(() => api.pollReports().catch(log), 10000));
    if (client.inbox) { t.push(setInterval(() => api.pollInbox().catch(log), 60000)); api.pollInbox().catch(log); }
    // Kapanırken süren gönderimin işlem numarası kaydedilene kadar bekler.
    return async () => { stopping = true; t.forEach(clearInterval); await api.sendQueued().catch(log); };
  };
  return api;
}
module.exports = { createWorker };
