/* Starts/stops the reading job and stores what the page reader sends. */
'use strict';
importScripts('database.js');
const JOB = 'mesaj.job.v1';
const PAGE = 'https://banaozel.sahibinden.com/mesajlarim';
const loadJob = async () => (await chrome.storage.local.get(JOB))[JOB] || null;

const onSahibinden = url => /^https:\/\/([a-z0-9-]+\.)*sahibinden\.com\//i.test(url || '');

// The tab to read: the one in front when it already shows a message list (personal account or Ofisim),
// otherwise the personal-account messages page.
async function pickTab() {
  const [active] = await chrome.tabs.query({active: true, lastFocusedWindow: true});
  if (active && onSahibinden(active.url)) {
    try { const probe = await chrome.tabs.sendMessage(active.id, {type: 'MESAJ_PROBE'}); if (probe?.cards > 0) return {tab: active, ready: true}; }
    catch { if (/mesaj/i.test(active.url)) return {tab: active, ready: false}; }
  }
  const [open] = await chrome.tabs.query({url: PAGE + '*'});
  if (open) { try { await chrome.tabs.sendMessage(open.id, {type: 'MESAJ_PROBE'}); return {tab: open, ready: true}; } catch { return {tab: open, ready: false}; } }
  return {tab: await chrome.tabs.create({url: PAGE, active: true}), ready: null};
}

async function start(full) {
  const {tab, ready} = await pickTab();
  const job = {status: 'running', tabId: tab.id, full: Boolean(full), visited: [], done: 0, skipped: 0, failed: 0, messages: 0, error: '', lastError: '', current: '', startedAt: Date.now(), updatedAt: Date.now()};
  await chrome.storage.local.set({[JOB]: job});
  if (ready === null) return job;                       // new tab: the reader starts when it loads
  await chrome.tabs.update(tab.id, {active: true});
  // A tab opened before the extension was installed has no reader in it; reloading starts the job.
  if (ready) await chrome.tabs.sendMessage(tab.id, {type: 'MESAJ_RUN'}); else await chrome.tabs.reload(tab.id);
  return job;
}

async function snapshot() {
  const [active] = await chrome.tabs.query({active: true, lastFocusedWindow: true});
  if (!active || !onSahibinden(active.url)) throw Error('Önce Sahibinden mesajlarının açık olduğu sekmeye geçin.');
  try { return await chrome.tabs.sendMessage(active.id, {type: 'MESAJ_SNAPSHOT'}); }
  catch { throw Error('Bu sekme eklenti kurulmadan önce açılmış. Sayfayı yenileyip tekrar deneyin.'); }
}

async function stop() {
  const job = await loadJob();
  if (job?.status === 'running') await chrome.storage.local.set({[JOB]: {...job, status: 'stopped', error: '', updatedAt: Date.now()}});
}

async function handle(message, sender) {
  switch (message?.type) {
    case 'MESAJ_START': return {ok: true, job: await start(message.full)};
    case 'MESAJ_WHOAMI': return {ok: true, tabId: sender?.tab?.id ?? null};
    case 'MESAJ_SNAPSHOT_ACTIVE': return snapshot();
    case 'MESAJ_STOP': await stop(); return {ok: true};
    case 'MESAJ_KNOWN': { const found = await MesajDB.byCardKey(message.cardKey); return {ok: true, lastDate: found?.lastDate || ''}; }
    case 'MESAJ_SAVE': { const saved = await MesajDB.upsert(message.conversation); return {ok: true, count: saved.messages.length}; }
    case 'MESAJ_STATUS': { const all = await MesajDB.getAll(); return {ok: true, job: await loadJob(), conversations: all.length, messages: all.reduce((sum, c) => sum + c.messages.length, 0)}; }
    case 'MESAJ_CLEAR': await MesajDB.clear(); await chrome.storage.local.remove(JOB); return {ok: true};
    default: return undefined;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!String(message?.type || '').startsWith('MESAJ_') || ['MESAJ_RUN', 'MESAJ_PROBE', 'MESAJ_SNAPSHOT'].includes(message.type)) return;
  handle(message, sender).then(sendResponse).catch(error => sendResponse({ok: false, error: error.message || String(error)}));
  return true;
});
