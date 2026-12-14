/* Starts/stops the reading job and stores what the page reader sends. */
'use strict';
importScripts('database.js');
const JOB = 'mesaj.job.v1';
const PAGE = 'https://banaozel.sahibinden.com/mesajlarim';
const loadJob = async () => (await chrome.storage.local.get(JOB))[JOB] || null;

async function start(full) {
  const job = {status: 'running', full: Boolean(full), visited: [], done: 0, skipped: 0, failed: 0, messages: 0, error: '', lastError: '', current: '', startedAt: Date.now(), updatedAt: Date.now()};
  await chrome.storage.local.set({[JOB]: job});
  const [tab] = await chrome.tabs.query({url: PAGE + '*'});
  if (!tab) { await chrome.tabs.create({url: PAGE, active: true}); return job; }
  await chrome.tabs.update(tab.id, {active: true});
  // A tab opened before the extension was installed has no reader in it; reloading starts the job.
  try { await chrome.tabs.sendMessage(tab.id, {type: 'MESAJ_RUN'}); } catch { await chrome.tabs.reload(tab.id); }
  return job;
}

async function stop() {
  const job = await loadJob();
  if (job?.status === 'running') await chrome.storage.local.set({[JOB]: {...job, status: 'stopped', error: '', updatedAt: Date.now()}});
}

async function handle(message) {
  switch (message?.type) {
    case 'MESAJ_START': return {ok: true, job: await start(message.full)};
    case 'MESAJ_STOP': await stop(); return {ok: true};
    case 'MESAJ_KNOWN': { const found = await MesajDB.byCardKey(message.cardKey); return {ok: true, lastDate: found?.lastDate || ''}; }
    case 'MESAJ_SAVE': { const saved = await MesajDB.upsert(message.conversation); return {ok: true, count: saved.messages.length}; }
    case 'MESAJ_STATUS': { const all = await MesajDB.getAll(); return {ok: true, job: await loadJob(), conversations: all.length, messages: all.reduce((sum, c) => sum + c.messages.length, 0)}; }
    case 'MESAJ_CLEAR': await MesajDB.clear(); await chrome.storage.local.remove(JOB); return {ok: true};
    default: return undefined;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!String(message?.type || '').startsWith('MESAJ_') || message.type === 'MESAJ_RUN') return;
  handle(message).then(sendResponse).catch(error => sendResponse({ok: false, error: error.message || String(error)}));
  return true;
});
