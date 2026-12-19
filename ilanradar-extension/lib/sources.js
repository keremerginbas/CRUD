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

  /**
   * Sekmeyi verilen adrese götürür ve YENİ belgenin yüklenmesi bitene kadar bekler
   * (eski sayfanın "complete" durumu yanlışlıkla okunmaz).
   */
  function navigateAndWait(tabId, url, timeoutMs) {
    return new Promise((resolve, reject) => {
      let done = false, sawLoading = false;
      const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); chrome.tabs.onUpdated.removeListener(onUpd); chrome.tabs.onRemoved.removeListener(onRem); fn(v); };
      const onUpd = (id, info) => {
        if (id !== tabId) return;
        if (info.status === 'loading') sawLoading = true;
        else if (info.status === 'complete' && sawLoading) setTimeout(() => finish(resolve), 150);
      };
      const onRem = id => { if (id === tabId) finish(reject, new Error('Çalışma sekmesi kapatıldı.')); };
      const timer = setTimeout(() => finish(resolve), timeoutMs);
      chrome.tabs.onUpdated.addListener(onUpd);
      chrome.tabs.onRemoved.addListener(onRem);
      chrome.tabs.update(tabId, {url}).catch(e => finish(reject, e));
    });
  }

  class TabRunner {
    constructor(origin, log) { this.origin = origin; this.log = log; this.tabId = null; }
    async open(url) {
      if (this.tabId != null) {
        try { await chrome.tabs.get(this.tabId); } catch (_) { this.tabId = null; }
      }
      if (this.tabId == null) {
        const tab = await chrome.tabs.create({url: 'about:blank', active: false});
        this.tabId = tab.id;
      }
      await navigateAndWait(this.tabId, url, 45000);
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
  /* Firma telefonu web araştırması                                      */
  /* ------------------------------------------------------------------ */

  // Arama sonuç sayfasında çalışır (dış değişken kullanamaz).
  function readSerp() {
    const host = location.hostname;
    const txt = (document.body && document.body.innerText) || '';
    const out = {engine: /bing\./.test(host) ? 'Bing' : 'Google', url: location.href, results: [], panels: [], blocked: false};
    if (/\/sorry\//.test(location.pathname) || /consent\./.test(host) || document.querySelector('#captcha-form, form[action*="sorry"], #b_captcha, .captcha')
        || /olağan dışı bir trafik|sıra dışı bir trafik|unusual traffic|robot olmadığınızı|not a robot/i.test(txt.slice(0, 1500))) {
      out.blocked = true; return out;
    }
    const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
    if (out.engine === 'Google') {
      const seen = new Set();
      for (const h3 of document.querySelectorAll('#search a h3, #rso a h3')) {
        const a = h3.closest('a');
        if (!a || !a.href || seen.has(a.href)) continue;
        seen.add(a.href);
        const box = h3.closest('div.g, div.MjjYud, div[data-hveid], div[data-sokoban-container]') || a.parentElement;
        out.results.push({url: a.href, title: clean(h3.innerText), snippet: clean(box ? box.innerText : '').slice(0, 700)});
      }
      // İşletme kartı (sağ panel veya üst yerel kart) ve yerel sonuç paketi.
      const panelRoots = [...document.querySelectorAll('#rhs, [data-attrid="kc:/local:one line summary"], div.kp-wholepage, div[jscontroller][data-local-attribute]')];
      for (const root of panelRoots) {
        const title = clean((root.querySelector('[data-attrid="title"], h2[data-attrid], div[role="heading"][aria-level="2"], h2') || {}).innerText);
        const phones = [...root.querySelectorAll('[data-attrid*="phone"], a[data-dtype="d3ph"], [data-local-attribute="d3ph"], span[aria-label^="Ara"], a[href^="tel:"]')]
          .map(e => e.getAttribute('href')?.startsWith('tel:') ? e.getAttribute('href').slice(4) : (e.innerText || e.getAttribute('aria-label') || ''));
        out.panels.push({title, text: clean(root.innerText).slice(0, 3000), phones});
      }
      for (const item of document.querySelectorAll('div.VkpGBb, div[jscontroller="AtSb"], div.rllt__details')) {
        const title = clean((item.querySelector('[role="heading"], .dbg0pd, .OSrXXb') || {}).innerText);
        out.panels.push({title, text: clean(item.innerText).slice(0, 800), phones: []});
      }
    } else {
      for (const li of document.querySelectorAll('#b_results > li.b_algo')) {
        const a = li.querySelector('h2 a');
        if (!a) continue;
        out.results.push({url: a.href, title: clean(a.innerText), snippet: clean(li.innerText).slice(0, 700)});
      }
      for (const root of document.querySelectorAll('#b_context .b_entityTP, #b_context .b_sideBleed, .b_ans .b_localTP, #lMapContainer')) {
        const title = clean((root.querySelector('h2, .b_entityTitle, .lc_content h2') || {}).innerText);
        const phones = [...root.querySelectorAll('a[href^="tel:"]')].map(a => a.getAttribute('href').slice(4));
        out.panels.push({title, text: clean(root.innerText).slice(0, 3000), phones});
      }
    }
    out.results = out.results.slice(0, 10);
    return out;
  }

  class ResearchClient {
    constructor(ctx) {
      this.ctx = ctx;
      this.tab = new TabRunner('https://www.google.com', ctx.log);
      this.engine = ctx.opts.engine === 'bing' ? 'bing' : 'google';
      this.canFetchPages = null;
      this.cache = null;
    }

    searchUrl(engine, q) {
      return engine === 'bing'
        ? `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=tr&cc=TR`
        : `https://www.google.com/search?q=${encodeURIComponent(q)}&hl=tr&gl=tr&num=10`;
    }

    async waitForHuman(engineLabel) {
      const {log} = this.ctx;
      log(`${engineLabel} doğrulama istiyor. Öne getirilen sekmede "robot değilim" doğrulamasını tamamlayın; araştırma kendiliğinden devam edecek.`, 'warn');
      this.ctx.status?.(`${engineLabel} doğrulaması bekleniyor…`);
      try {
        const t = await chrome.tabs.update(this.tab.tabId, {active: true});
        if (t?.windowId != null) await chrome.windows.update(t.windowId, {focused: true});
      } catch (_) {}
      const end = Date.now() + 5 * 60 * 1000;
      while (Date.now() < end) {
        await this.ctx.wait(2500);
        const r = await chrome.scripting.executeScript({target: {tabId: this.tab.tabId}, func: readSerp}).then(x => x[0]?.result).catch(() => null);
        if (r && !r.blocked && (r.results.length || /\/search/.test(r.url))) { this.ctx.status?.('Araştırma sürüyor…'); return true; }
      }
      return false;
    }

    async search(q) {
      for (let round = 0; round < 2; round++) {
        const engine = this.engine;
        await this.tab.open(this.searchUrl(engine, q));
        await sleep(800 + Math.random() * 700);
        let r = await chrome.scripting.executeScript({target: {tabId: this.tab.tabId}, func: readSerp}).then(x => x[0]?.result).catch(e => ({error: e.message}));
        if (r?.error) throw new Error(`Arama sayfası okunamadı: ${r.error}`);
        if (r.blocked) {
          const ok = await this.waitForHuman(engine === 'bing' ? 'Bing' : 'Google');
          if (ok) {
            r = await chrome.scripting.executeScript({target: {tabId: this.tab.tabId}, func: readSerp}).then(x => x[0]?.result);
            if (r && !r.blocked) return r;
          }
          this.engine = engine === 'google' ? 'bing' : 'google';
          this.ctx.log(`${engine} kullanılamadı; ${this.engine === 'bing' ? 'Bing' : 'Google'} ile devam ediliyor.`, 'warn');
          continue;
        }
        return r;
      }
      throw new Error('Arama motorları doğrulama nedeniyle kullanılamadı.');
    }

    async fetchPage(url) {
      if (this.canFetchPages === null) {
        try { this.canFetchPages = await chrome.permissions.contains({origins: ['https://*/*', 'http://*/*']}); } catch (_) { this.canFetchPages = false; }
        if (!this.canFetchPages) this.ctx.log('Web sitelerini okuma izni verilmedi; yalnız arama sonuçları ve işletme kartları kullanılacak.', 'warn');
      }
      if (!this.canFetchPages) return null;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        const r = await fetch(url, {signal: ctrl.signal, credentials: 'omit', redirect: 'follow', headers: {Accept: 'text/html,application/xhtml+xml'}});
        const type = r.headers.get('content-type') || '';
        if (!r.ok || !/html|xml|text\/plain/i.test(type)) return null;
        const text = await r.text();
        return {url: r.url || url, html: text.slice(0, 1500000)};
      } catch (_) { return null; } finally { clearTimeout(timer); }
    }

    async researchCompany(name, province, exclude) {
      const R = root.IRResearch;
      const {opts, log} = this.ctx;
      const queries = R.queriesFor(name, province);
      if (!queries.length || R.brandOf(name)?.weak) return {status: 'skipped', reason: 'Ayırt edici firma adı yok', queries, items: []};
      const found = [];
      const visited = new Set();
      let engineUsed = '';
      for (const q of queries) {
        this.ctx.checkStop();
        const serp = await this.search(q);
        engineUsed = serp.engine;
        for (const pnl of serp.panels || []) found.push(...R.analyzePanel({...pnl, url: serp.url, name, exclude, engine: serp.engine}));
        const pages = [];
        for (const res of serp.results || []) {
          const url = serp.engine === 'Bing' ? R.decodeBingUrl(res.url) : R.decodeGoogleUrl(res.url);
          found.push(...R.analyzeSnippet({url, title: res.title, snippet: res.snippet, name, exclude}));
          if (!R.skipUrl(url) && !visited.has(url) && pages.length < opts.maxPages) pages.push({url, title: res.title});
        }
        for (const pg of pages) {
          this.ctx.checkStop();
          visited.add(pg.url);
          const got = await this.fetchPage(pg.url);
          if (!got) continue;
          const a = R.analyzePage({url: got.url, html: got.html, name, exclude});
          found.push(...a.candidates);
          for (const link of a.contactLinks) {
            if (visited.has(link)) continue;
            visited.add(link);
            const c = await this.fetchPage(link);
            if (c) found.push(...R.analyzePage({url: c.url, html: c.html, name, exclude}).candidates);
          }
        }
        // İlk sorgu güçlü sonuç verdiyse ikinciye gerek yok.
        if (found.some(f => f.score === 'Yüksek')) break;
        await this.ctx.wait(opts.researchDelayMs);
      }
      const items = R.mergeCandidates(found, name).slice(0, 5);
      log(`${name.slice(0, 60)}: ${items.length ? items.map(i => `${i.phone} (${i.score})`).join(', ') : 'telefon bulunamadı'}`, items.length ? 'ok' : 'info');
      return {status: items.length ? 'found' : 'not_found', engine: engineUsed, queries, items};
    }

    async buildQueue(target) {
      const {opts, db} = this.ctx;
      const all = await db.all();
      let list;
      if (Array.isArray(target.keys)) {
        const set = new Set(target.keys);
        list = all.filter(r => set.has(r.key));
      } else {
        list = all.filter(r => r.kind === 'Firma' && !r.research &&
          (!opts.fromDate || (r.date || '') >= opts.fromDate) && (!opts.toDate || (r.date || '') <= opts.toDate));
      }
      list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      // Aynı firmanın önceki araştırma sonuçları (tekrar arama yapılmaz).
      this.cache = new Map();
      for (const r of all) for (const [k, v] of Object.entries(r.researchByCompany || {})) if (!this.cache.has(k)) this.cache.set(k, v);
      return list.map(r => r.key);
    }

    async scan(target, state) {
      const {opts, db, log, emit} = this.ctx;
      if (!state.queue) {
        state.queue = await this.buildQueue(target);
        state.total = state.queue.length;
        state.cursor = 0;
        log(`Telefon araştırması: ${state.total} firma kaydı sırada.`);
        await this.ctx.saveProgress();
      }
      if (!this.cache) await this.buildQueue({keys: []});
      for (let i = state.cursor || 0; i < state.queue.length; i++) {
        this.ctx.checkStop();
        const rec = await db.get(state.queue[i]);
        state.seen++;
        if (!rec) { state.cursor = i + 1; continue; }
        const names = (rec.companies && rec.companies.length ? rec.companies : [rec.company]).filter(Boolean).slice(0, opts.maxCompaniesPerNotice || 2);
        const exclude = new Set((rec.phones || []).map(p => p.phone));
        const byCompany = {...(rec.researchByCompany || {})};
        let searched = false;
        for (const name of names) {
          const key = `${root.IRParse.companyKey(name)}|${rec.province || ''}`;
          if (!target.force && this.cache.has(key)) { byCompany[key] = this.cache.get(key); continue; }
          let res;
          try { res = await this.researchCompany(name, rec.province, exclude); searched = true; }
          catch (e) {
            if (e.stop) throw e;
            state.errors++; log(`${name.slice(0, 50)} araştırılamadı: ${e.message}`, 'warn');
            res = {status: 'error', reason: e.message, items: []};
          }
          res.company = name; res.at = new Date().toISOString();
          byCompany[key] = res;
          if (res.status !== 'error') this.cache.set(key, res);
          if (searched) await this.ctx.wait(opts.researchDelayMs + Math.random() * 1500);
        }
        const items = Object.values(byCompany).flatMap(v => (v.items || []).map(it => ({...it, company: v.company || it.company})));
        rec.researchByCompany = byCompany;
        rec.webPhones = items;
        const statuses = Object.values(byCompany).map(v => v.status);
        rec.research = {
          at: new Date().toISOString(),
          status: items.length ? 'found' : statuses.includes('error') ? 'error' : statuses.every(s => s === 'skipped') ? 'skipped' : 'not_found',
        };
        await db.put(rec); emit(rec);
        if (items.length) state.saved++; else state.skipped++;
        state.cursor = i + 1;
        await this.ctx.saveProgress();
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
      status: m => hooks.status && hooks.status(m),
      emit: rec => hooks.onRecord(rec),
      checkStop() { if (stopped) throw new StopError(); },
      async wait(ms) {
        const end = Date.now() + (ms || 0);
        while (Date.now() < end) { if (stopped) throw new StopError(); await sleep(Math.min(250, end - Date.now())); }
      },
      async saveProgress() { await chrome.storage.local.set({[JOB_KEY]: job}); hooks.onProgress(job); },
    };
    const clients = {ilangov: new IlanGovClient(ctx), kt: new KonkordatoClient(ctx), research: new ResearchClient(ctx)};

    async function run() {
      job.status = 'running'; await ctx.saveProgress();
      try {
        for (const t of job.targets) {
          if (t.state.done) continue;
          ctx.log(`Başlıyor: ${t.url}`);
          try {
            await clients[t.site].scan(t, t.state);
            t.state.done = true;
            ctx.log(t.site === 'research'
              ? `Telefon araştırması bitti: ${t.state.saved} kayıtta firma telefonu bulundu, ${t.state.skipped} kayıtta bulunamadı.`
              : `Bitti: ${t.url} — ${t.state.saved} yeni kayıt, ${t.state.skipped} önceden kayıtlı.`, 'ok');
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
        await clients.research.tab.close();
      }
    }
    return {run, stop() { stopped = true; }};
  }

  const freshState = () => ({saved: 0, skipped: 0, seen: 0, errors: 0, ignored: 0, cursor: null, total: null, done: false});

  function newJob(urls, opts) {
    const targets = urls.map(u => ({...P.classifyUrl(u), state: freshState()}));
    if (opts.research) targets.push({site: 'research', kind: 'research', url: 'Firma telefonlarını internette araştır', state: freshState()});
    return {id: Date.now(), createdAt: new Date().toISOString(), opts, targets, status: 'new'};
  }

  /** Yalnız telefon araştırması yapan iş (seçili kayıtlar için). */
  function newResearchJob(keys, opts, force = false) {
    return {id: Date.now(), createdAt: new Date().toISOString(), opts, status: 'new',
      targets: [{site: 'research', kind: 'research', url: `${keys.length} firma kaydı için telefon araştırması`, keys, force, state: freshState()}]};
  }

  root.IRSources = {createRunner, newJob, newResearchJob, JOB_KEY, inPageFetch, readSerp};
})(globalThis);
