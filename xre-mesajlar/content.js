/* Walks the conversation list one conversation at a time, at a human pace, and hands each one to
   the background worker for storage. Progress lives in chrome.storage so a page reload resumes it.
   It never bypasses a login or verification page: if the list disappears it stops and says so. */
(() => {
  'use strict';
  if (globalThis.__xreMesajContentLoaded) return;
  globalThis.__xreMesajContentLoaded = true;
  const JOB = 'mesaj.job.v1';
  const R = globalThis.MesajReader;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const SPEED = globalThis.__xreMesajTestSpeed || 1;
  const wait = ms => sleep(ms * SPEED);
  let running = false;

  const loadJob = async () => (await chrome.storage.local.get(JOB))[JOB] || null;
  const saveJob = async patch => { const job = {...(await loadJob()), ...patch, updatedAt: Date.now()}; await chrome.storage.local.set({[JOB]: job}); return job; };
  const send = message => chrome.runtime.sendMessage(message);

  async function until(test, timeout = 10000, step = 250) {
    const end = Date.now() + timeout * SPEED;
    for (;;) { const value = await test(); if (value) return value; if (Date.now() > end) return null; await wait(step); }
  }

  // Returns to the full list when the page has collapsed it to the open conversation (narrow windows).
  async function showList() {
    const back = R.backLink();
    if (back) { back.click(); await wait(800); }
    return until(() => R.cards().length > 0 && !R.backLink(), 12000);
  }

  // First card not handled yet; scrolls the list down to load more when all visible ones are done.
  async function nextCard(visited) {
    let still = 0, lastCount = -1;
    for (;;) {
      const all = R.cards();
      const card = all.find(el => !visited.has(R.readCard(el).key + '|' + R.readCard(el).lastDate));
      if (card) return card;
      const scroller = R.listScroller();
      if (!scroller) return null;
      const before = scroller.scrollTop;
      all[all.length - 1]?.scrollIntoView({block: 'end'});
      scroller.scrollTop = scroller.scrollHeight;
      await wait(1200);
      const moved = scroller.scrollTop !== before || R.cards().length !== lastCount;
      lastCount = R.cards().length;
      still = moved ? 0 : still + 1;
      if (still >= 2) return null;
    }
  }

  async function openAndRead(card, summary) {
    const before = location.pathname;
    const signature = () => R.detailPanel()?.textContent || '';
    const stale = signature();
    card.scrollIntoView({block: 'center'});
    card.click();
    // Most panels change the address when a conversation opens; some only redraw the pane.
    const opened = await until(() => location.pathname !== before || (signature() !== stale && R.messageCount() > 0), 8000);
    if (!opened && !(card.classList.contains('active') && R.messageCount() > 0)) throw Error('Konuşma açılmadı.');
    // Do not read the previous conversation while the new one is still loading.
    await until(() => signature() !== stale && R.messageCount() > 0, opened ? 8000 : 1);
    let count = -1, stable = 0;
    await until(() => { const now = R.messageCount(); stable = now > 0 && now === count ? stable + 1 : 0; count = now; return stable >= 2; }, 10000, 350);
    // Older messages load when the conversation is scrolled to the top.
    for (let i = 0; i < 30; i++) {
      const scroller = R.messageScroller();
      if (!scroller) break;
      scroller.scrollTop = 0;
      await wait(900);
      const now = R.messageCount();
      if (now === count) break;
      count = now;
    }
    const detail = R.readDetail();
    if (!detail || !detail.messages.length) throw Error('Konuşmada mesaj okunamadı.');
    return {...detail, id: detail.id || summary.key, cardKey: summary.key, name: summary.name,
      listingTitle: summary.title || detail.listingTitle, listingId: detail.listingId || summary.listingId,
      preview: summary.preview, lastDate: summary.lastDate, thumb: summary.thumb};
  }

  async function run() {
    if (running) return;
    running = true;
    try {
      let job = await loadJob();
      if (!job || job.status !== 'running') return;
      if (!await until(() => R.cards().length > 0 || R.backLink(), 15000)) {
        await saveJob({status: 'stopped', error: 'Bu sekmede mesaj listesi bulunamadı. Giriş ya da doğrulama isteniyor olabilir. Mesajlar farklı bir sayfadaysa (ör. Ofisim) o sayfayı açıp oradan başlatın; yine olmazsa “Sayfa yapısını kaydet” ile dosyayı gönderin.'});
        return;
      }
      const visited = new Set(job.visited || []);
      let failures = 0;
      for (;;) {
        job = await loadJob();
        if (!job || job.status !== 'running') return;
        if (!await showList()) { await saveJob({status: 'stopped', error: 'Mesaj listesine dönülemedi. Sekmeyi kontrol edip yeniden başlatın.'}); return; }
        const card = await nextCard(visited);
        if (!card) break;
        const summary = R.readCard(card);
        const mark = summary.key + '|' + summary.lastDate;
        let patch = {};
        try {
          const known = job.full ? null : await send({type: 'MESAJ_KNOWN', cardKey: summary.key});
          if (known?.lastDate && known.lastDate === summary.lastDate) patch = {skipped: (job.skipped || 0) + 1};
          else {
            const conversation = await openAndRead(card, summary);
            const saved = await send({type: 'MESAJ_SAVE', conversation});
            if (!saved?.ok) throw Error(saved?.error || 'Kayıt başarısız.');
            patch = {done: (job.done || 0) + 1, messages: (job.messages || 0) + conversation.messages.length};
            failures = 0;
          }
        } catch (error) {
          failures++;
          patch = {failed: (job.failed || 0) + 1, lastError: `${summary.name || summary.title}: ${error.message}`};
          if (failures >= 3) { visited.add(mark); await saveJob({...patch, visited: [...visited], status: 'stopped', error: 'Art arda üç konuşma okunamadı; durduruldu. Sayfa yapısı değişmiş ya da site doğrulama istiyor olabilir.'}); return; }
        }
        visited.add(mark);
        await saveJob({...patch, visited: [...visited], current: summary.name});
        if (!patch.skipped) await wait(2000 + Math.random() * 2500);
      }
      await showList();
      await saveJob({status: 'finished', current: '', finishedAt: Date.now()});
    } catch (error) {
      await saveJob({status: 'stopped', error: error.message || String(error)});
    } finally { running = false; }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'MESAJ_RUN') { run(); sendResponse({ok: true}); }
    else if (message?.type === 'MESAJ_PROBE') sendResponse({ok: true, cards: R.cards().length});
    else if (message?.type === 'MESAJ_SNAPSHOT') sendResponse({ok: true, html: R.snapshot()});
  });
  // Resume after a reload — only in the tab the job belongs to, and not a job abandoned long ago.
  loadJob().then(async job => {
    if (job?.status !== 'running' || Date.now() - (job.updatedAt || 0) > 15 * 60000) return;
    const me = await send({type: 'MESAJ_WHOAMI'});
    if (me?.tabId === job.tabId) run();
  });
})();
