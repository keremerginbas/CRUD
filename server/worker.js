'use strict';
const { tx } = require('./db');
const { STATUS } = require('./netgsm');
const { normalizePhone, isOptOut, smsInfo } = require('./text');
const BATCH = 100, REPORT_GAP = 65000, REPORT_MAX_AGE = 3 * 864e5;

function createWorker(db, client, { reportGap = REPORT_GAP } = {}) {
  const asked = new Map();
  const state = { lastError: null, lastInbox: null };
  // Sunucu gönderim ortasında kapandıysa sonucu bilemeyiz; tekrar göndermeyiz.
  db.prepare("UPDATE messages SET status='unknown', error='Sunucu gönderim sırasında kapandı' WHERE status='sending'").run();

  async function sendQueued() {
    for (;;) {
      const first = db.prepare(`SELECT m.send_id, s.type FROM messages m JOIN sends s ON s.id=m.send_id WHERE m.status='queued' ORDER BY m.id LIMIT 1`).get();
      if (!first) return;
      const rows = db.prepare("SELECT id, phone, body FROM messages WHERE send_id=? AND status='queued' ORDER BY id LIMIT ?").all(first.send_id, BATCH);
      const mark = (status, error, jobid) => tx(db, () => {
        const q = db.prepare('UPDATE messages SET status=?, error=?, jobid=? WHERE id=?');
        for (const r of rows) q.run(status, error ?? null, jobid ?? null, r.id);
      });
      mark('sending');
      try {
        const jobid = await client.send(first.type, rows, rows.some((r) => smsInfo(r.body).turkish));
        mark('pending', null, jobid);
      } catch (e) {
        state.lastError = e.message;
        if (e.code === '80') { mark('queued'); return; }
        mark(e.code ? 'failed' : 'unknown', e.message);
        if (!e.code) return;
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
    const t = [setInterval(() => api.sendQueued().catch(log), 3000), setInterval(() => api.pollReports().catch(log), 10000),
      setInterval(() => api.pollInbox().catch(log), 60000)];
    api.pollInbox().catch(log);
    return () => t.forEach(clearInterval);
  };
  return api;
}
module.exports = { createWorker };
