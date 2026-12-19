/*
 * İlanRadar — veri kaynakları ve tarama motoru.
 *  - ilan.gov.tr: sitenin kendi JSON servisleri (AdsByFilter, GetAdDetail), arka planda açılan
 *    bir ilan.gov.tr sekmesinin içinden çağrılır (site, istekleri kendi sayfasından bekliyor).
 *  - konkordatotakip.com: WordPress REST API (/wp-json/wp/v2/posts).
 * Eklenti sayfasında (panel) çalışır; chrome.tabs ve chrome.scripting kullanır.
 */
(function (root) {
  'use strict';
  const P = root.IRParse;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  class StopError extends Error { constructor() { super('Tarama durduruldu.'); this.stop = true; } }

  /* ------------------------------------------------------------------ */
  /* Sekme içinden istek                                                  */
  /* ------------------------------------------------------------------ */

  // Sayfanın kendi bağlamında (MAIN world) çalışan fonksiyonlar: dış değişken kullanamaz.
  async function inPageFetch(path, method, body, headers) {
    try {
      const r = await fetch(path, {method, headers, body: body == null ? undefined : body, credentials: 'include', cache: 'no-store'});
      return {status: r.status, text: await r.text()};
    } catch (e) {
      return {status: 0, text: String(e && e.message || e)};
    }
  }
  function readCapturedFilter() {
    return globalThis.__IR_LAST_FILTER ? JSON.stringify(globalThis.__IR_LAST_FILTER) : null;
  }

  function waitForComplete(tabId, timeoutMs) {
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); chrome.tabs.onUpdated.removeListener(onUpd); chrome.tabs.onRemoved.removeListener(onRem); fn(v); };
      const onUpd = (id, info) => { if (id === tabId && info.status === 'complete') finish(resolve); };
      const onRem = id => { if (id === tabId) finish(reject, new Error('Çalışma sekmesi kapatıldı.')); };
      const timer = setTimeout(() => finish(resolve), timeoutMs);
      chrome.tabs.onUpdated.addListener(onUpd);
      chrome.tabs.onRemoved.addListener(onRem);
      chrome.tabs.get(tabId).then(t => { if (t.status === 'complete') finish(resolve); }).catch(e => finish(reject, e));
    });
  }

  class TabRunner {
    constructor(origin, log) { this.origin = origin; this.log = log; this.tabId = null; }
    async open(url) {
      if (this.tabId != null) {
        try { await chrome.tabs.update(this.tabId, {url}); }
        catch (_) { this.tabId = null; }
      }
      if (this.tabId == null) {
        const tab = await chrome.tabs.create({url, active: false});
        this.tabId = tab.id;
      }
      await sleep(300);
      await waitForComplete(this.tabId, 45000);
    }
    async ensure() {
      if (this.tabId != null) {
        try { const t = await chrome.tabs.get(this.tabId); if (t.url && t.url.startsWith(this.origin)) return; } catch (_) {}
        this.tabId = null;
      }
      this.log(`${this.origin} çalışma sekmesi açılıyor…`);
      await this.open(this.origin + '/');
    }
    async exec(func, args = []) {
      await this.ensure();
      const [res] = await chrome.scripting.executeScript({target: {tabId: this.tabId}, world: 'MAIN', func, args});
      return res ? res.result : undefined;
    }
    async close() {
      if (this.tabId != null) { try { await chrome.tabs.remove(this.tabId); } catch (_) {} }
      this.tabId = null;
    }
  }

  /* ------------------------------------------------------------------ */
  /* ilan.gov.tr                                                         */
  /* ------------------------------------------------------------------ */

  const IG_ORIGIN = 'https://www.ilan.gov.tr';
  const IG_API = '/api/api/services/app';
  const IG_HEADERS = {
    'Content-Type': 'application/json-patch+json', 'Accept': 'text/plain',
    'X-Request-Origin': 'IGT-UI', 'X-Requested-With': 'XMLHttpRequest',
  };

  class IlanGovClient {
    constructor(ctx) { this.ctx = ctx; this.tab = new TabRunner(IG_ORIGIN, ctx.log); }

    async call(path, method = 'GET', bodyObj = null) {
      let lastErr;
      for (let attempt = 1; attempt <= 4; attempt++) {
        this.ctx.checkStop();
        let res;
        try {
          res = await this.tab.exec(inPageFetch, [IG_API + path, method, bodyObj ? JSON.stringify(bodyObj) : null, IG_HEADERS]);
        } catch (e) {
          lastErr = e; this.tab.tabId = null;
          await this.ctx.wait(1500 * attempt); continue;
        }
        if (res && res.status === 200) {
          let json;
          try { json = JSON.parse(res.text); } catch (_) { lastErr = new Error('ilan.gov.tr geçersiz yanıt döndü.'); await this.ctx.wait(1500 * attempt); continue; }
          if (json && json.success === false) throw new Error(json.error?.message || 'ilan.gov.tr hata döndü.');
          return json.result;
        }
        lastErr = new Error(`ilan.gov.tr yanıtı: HTTP ${res ? res.status : '?'}`);
        if (res && res.status === 403 && attempt === 1) {
          // Oturum çerezleri / güvenlik kontrolü için sayfayı yenile.
          this.ctx.log('ilan.gov.tr erişimi reddetti; çalışma sekmesi yenileniyor…', 'warn');
          await this.tab.open(IG_ORIGIN + '/');
        }
        await this.ctx.wait(2000 * attempt);
      }
      throw lastErr;
    }

    async filterFor(target) {
      // Kullanıcının bağlantısını açıp sitenin gönderdiği filtreyi yakala (il, tarih, kurum vb. süzgeçler dahil).
      this.ctx.log('ilan.gov.tr sayfası açılıyor ve filtre okunuyor…');
      await this.tab.open(target.url);
      for (let i = 0; i < 40; i++) {
        this.ctx.checkStop();
        const raw = await this.tab.exec(readCapturedFilter).catch(() => null);
        if (raw) {
          try {
            const f = JSON.parse(raw);
            if (f && f.keys) return {keys: f.keys, sorting: f.sorting, pageSize: Math.min(Math.max(Number(f.maxResultCount) || 20, 10), 50)};
          } catch (_) {}
        }
        await sleep(500);
      }
      if (target.categoryId) {
        this.ctx.log('Sayfa filtresi yakalanamadı; bağlantıdaki kategori numarası kullanılıyor.', 'warn');
        return {keys: {txv: [target.categoryId]}, pageSize: 20};
      }
      throw new Error('ilan.gov.tr arama filtresi okunamadı. Kategori bağlantısı (…/ilan/kategori/49/…) kullanın.');
    }

    async detail(id) {
      return this.call(`/AdDetail/GetAdDetail?id=${encodeURIComponent(id)}`);
    }

    async scan(target, state) {
      const {opts, db, log, emit} = this.ctx;
      if (target.kind === 'detail') {
        const key = `ilangov:${target.id}`;
        if (opts.skipExisting && await db.has(key)) { state.skipped++; log(`İlan ${target.id} zaten kayıtlı, atlandı.`); return; }
        const d = await this.detail(target.id);
        if (!d) throw new Error(`İlan ${target.id} bulunamadı.`);
        const rec = P.parseIlanGov(d, null);
        await db.put(rec); state.saved++; emit(rec);
        return;
      }
      const filter = await this.filterFor(target);
      let skip = state.cursor || 0;
      let total = null;
      while (true) {
        this.ctx.checkStop();
        const body = {keys: filter.keys, skipCount: skip, maxResultCount: filter.pageSize};
        if (filter.sorting) body.sorting = filter.sorting;
        const res = await this.call('/Ad/AdsByFilter', 'POST', body);
        const ads = res?.ads || [];
        total = res?.numFound ?? total;
        if (state.total == null && total != null) { state.total = total; log(`ilan.gov.tr: filtrede toplam ${total} ilan var.`); }
        if (!ads.length) break;
        let olderOnPage = 0;
        for (const ad of ads) {
          this.ctx.checkStop();
          state.seen++;
          const date = P.isoToTRDate(ad.publishStartDate);
          if (opts.fromDate && date && date < opts.fromDate) { olderOnPage++; continue; }
          if (opts.toDate && date && date > opts.toDate) continue;
          const key = `ilangov:${ad.id}`;
          if (opts.skipExisting && await db.has(key)) { state.skipped++; continue; }
          let rec;
          try {
            const d = await this.detail(ad.id);
            rec = P.parseIlanGov(d || {}, ad);
          } catch (e) {
            if (e.stop) throw e;
            state.errors++; log(`İlan ${ad.id} detayı alınamadı: ${e.message}`, 'warn');
            rec = P.parseIlanGov({}, ad); rec.incomplete = true;
          }
          await db.put(rec); state.saved++; emit(rec);
          if (opts.limit && state.saved >= opts.limit) { log(`ilan.gov.tr: ${opts.limit} ilan sınırına ulaşıldı.`); return; }
          await this.ctx.wait(opts.delayMs);
        }
        skip += ads.length; state.cursor = skip; await this.ctx.saveProgress();
        log(`ilan.gov.tr: ${Math.min(skip, total ?? skip)}/${total ?? '?'} liste öğesi incelendi, ${state.saved} kayıt.`);
        if (opts.fromDate && olderOnPage === ads.length) { log('ilan.gov.tr: başlangıç tarihinden eski ilanlara gelindi.'); break; }
        if (total != null && skip >= total) break;
        await this.ctx.wait(opts.delayMs);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* konkordatotakip.com                                                 */
  /* ------------------------------------------------------------------ */

  const KT_ORIGIN = 'https://www.konkordatotakip.com';

  class KonkordatoClient {
    constructor(ctx) { this.ctx = ctx; this.tab = new TabRunner(KT_ORIGIN, ctx.log); this.useTab = false; this.catInfo = null; }

    async getJson(pathAndQuery) {
      let lastErr;
      for (let attempt = 1; attempt <= 4; attempt++) {
        this.ctx.checkStop();
        try {
          let status, text, totalPages = null, total = null;
          if (!this.useTab) {
            const r = await fetch(KT_ORIGIN + pathAndQuery, {credentials: 'omit', cache: 'no-store'});
            status = r.status; text = await r.text();
            totalPages = r.headers.get('X-WP-TotalPages'); total = r.headers.get('X-WP-Total');
            if (status === 403 || status === 503) {
              this.ctx.log('konkordatotakip.com doğrudan erişimi reddetti; site sekmesi üzerinden devam ediliyor.', 'warn');
              this.useTab = true; continue;
            }
          } else {
            const r = await this.tab.exec(inPageFetch, [pathAndQuery, 'GET', null, {Accept: 'application/json'}]);
            status = r?.status; text = r?.text;
          }
          if (status === 400 && /rest_post_invalid_page_number/.test(text)) return {data: [], totalPages: 0, end: true};
          if (status !== 200) { lastErr = new Error(`konkordatotakip.com yanıtı: HTTP ${status}`); await this.ctx.wait(1500 * attempt); continue; }
          return {data: JSON.parse(text), totalPages: totalPages == null ? null : Number(totalPages), total: total == null ? null : Number(total)};
        } catch (e) {
          if (e.stop) throw e;
          lastErr = e;
          if (!this.useTab && e instanceof TypeError) { this.useTab = true; continue; }
          await this.ctx.wait(1500 * attempt);
        }
      }
      throw lastErr;
    }

    async categories() {
      if (this.catInfo) return this.catInfo;
      const cacheKey = 'ir.ktCats';
      const cached = (await chrome.storage.local.get(cacheKey))[cacheKey];
      let list;
      if (cached && Date.now() - cached.at < 3 * 24 * 3600 * 1000) list = cached.list;
      else {
        list = [];
        for (let page = 1; page <= 20; page++) {
          const r = await this.getJson(`/wp-json/wp/v2/categories?per_page=100&page=${page}&_fields=id,name,slug,parent`);
          list.push(...r.data);
          if (!r.data.length || r.end || (r.totalPages != null && page >= r.totalPages)) break;
        }
        await chrome.storage.local.set({[cacheKey]: {at: Date.now(), list}});
      }
      const cats = Object.fromEntries(list.map(c => [c.id, {name: P.decodeEntities(c.name), slug: c.slug, parent: c.parent}]));
      const ilRoot = list.find(c => c.slug === 'il' && c.parent === 0);
      const typeRoot = list.find(c => c.slug === 'konkordato-turu' && c.parent === 0);
      this.catInfo = {cats, list, ilRootId: ilRoot ? ilRoot.id : null, typeRootId: typeRoot ? typeRoot.id : null};
      return this.catInfo;
    }

    async termId(kind, slug) {
      if (kind === 'category') {
        const info = await this.categories();
        const hit = info.list.find(c => c.slug === slug);
        if (hit) return hit.id;
      }
      const r = await this.getJson(`/wp-json/wp/v2/${kind === 'tag' ? 'tags' : 'categories'}?slug=${encodeURIComponent(slug)}&_fields=id`);
      if (!r.data.length) throw new Error(`konkordatotakip.com: "${slug}" bulunamadı.`);
      return r.data[0].id;
    }

    async scan(target, state) {
      const {opts, db, log, emit} = this.ctx;
      const info = await this.categories();
      const q = new URLSearchParams({per_page: '50', _fields: 'id,date,link,title,content,categories', orderby: 'date', order: 'desc'});
      if (target.kind === 'category') q.set('categories', String(await this.termId('category', target.slug)));
      if (target.kind === 'tag') q.set('tags', String(await this.termId('tag', target.slug)));
      if (target.kind === 'search') q.set('search', target.search);
      if (target.kind === 'post') q.set('slug', target.slug);
      if (opts.fromDate) q.set('after', `${opts.fromDate}T00:00:00`);
      if (opts.toDate) q.set('before', `${opts.toDate}T23:59:59`);
      let page = state.cursor || 1;
      while (true) {
        this.ctx.checkStop();
        q.set('page', String(page));
        const r = await this.getJson(`/wp-json/wp/v2/posts?${q}`);
        if (state.total == null && r.total != null) { state.total = r.total; log(`konkordatotakip.com: seçimde ${r.total} yazı var.`); }
        if (!r.data.length) break;
        for (const post of r.data) {
          this.ctx.checkStop();
          state.seen++;
          const key = `kt:${post.id}`;
          if (opts.skipExisting && await db.has(key)) { state.skipped++; continue; }
          const rec = P.parseKonkordatoPost(post, info);
          if (!rec.isNotice) { state.ignored++; continue; }
          await db.put(rec); state.saved++; emit(rec);
          if (opts.limit && state.saved >= opts.limit) { log(`konkordatotakip.com: ${opts.limit} ilan sınırına ulaşıldı.`); return; }
        }
        state.cursor = page + 1; await this.ctx.saveProgress();
        log(`konkordatotakip.com: ${page}. sayfa bitti (${state.seen}/${state.total ?? '?'} yazı), ${state.saved} kayıt.`);
        if (r.totalPages != null && page >= r.totalPages) break;
        page++;
        await this.ctx.wait(opts.delayMs);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Tarama işi                                                          */
  /* ------------------------------------------------------------------ */

  const JOB_KEY = 'ir.job';

  /**
   * @param job {targets:[{url,...classify, state}], opts}
   * @param hooks {log(msg, level), onRecord(rec), onProgress(job)}
   */
  function createRunner(job, hooks) {
    let stopped = false;
    const ctx = {
      opts: job.opts,
      db: root.IRDB,
      log: (m, level = 'info') => hooks.log(m, level),
      emit: rec => hooks.onRecord(rec),
      checkStop() { if (stopped) throw new StopError(); },
      async wait(ms) {
        const end = Date.now() + (ms || 0);
        while (Date.now() < end) { if (stopped) throw new StopError(); await sleep(Math.min(250, end - Date.now())); }
      },
      async saveProgress() { await chrome.storage.local.set({[JOB_KEY]: job}); hooks.onProgress(job); },
    };
    const clients = {ilangov: new IlanGovClient(ctx), kt: new KonkordatoClient(ctx)};

    async function run() {
      job.status = 'running'; await ctx.saveProgress();
      try {
        for (const t of job.targets) {
          if (t.state.done) continue;
          ctx.log(`Başlıyor: ${t.url}`);
          try {
            await clients[t.site].scan(t, t.state);
            t.state.done = true;
            ctx.log(`Bitti: ${t.url} — ${t.state.saved} yeni kayıt, ${t.state.skipped} önceden kayıtlı.`, 'ok');
          } catch (e) {
            if (e.stop) throw e;
            t.state.error = e.message; t.state.done = true;
            ctx.log(`Hata (${t.url}): ${e.message}`, 'error');
          }
          await ctx.saveProgress();
        }
        job.status = 'done';
      } catch (e) {
        if (!e.stop) throw e;
        job.status = 'stopped';
        ctx.log('Tarama durduruldu. "Devam et" ile kaldığı yerden sürdürebilirsiniz.', 'warn');
      } finally {
        await ctx.saveProgress();
        await clients.ilangov.tab.close();
        await clients.kt.tab.close();
      }
    }
    return {run, stop() { stopped = true; }};
  }

  function newJob(urls, opts) {
    const targets = urls.map(u => ({...P.classifyUrl(u), state: {saved: 0, skipped: 0, seen: 0, errors: 0, ignored: 0, cursor: null, total: null, done: false}}));
    return {id: Date.now(), createdAt: new Date().toISOString(), opts, targets, status: 'new'};
  }

  root.IRSources = {createRunner, newJob, JOB_KEY, inPageFetch};
})(globalThis);
