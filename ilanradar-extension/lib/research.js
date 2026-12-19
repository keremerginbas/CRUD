/*
 * İlanRadar — firma telefonu web araştırmasının saf mantığı (Node testlerinde de çalışır).
 * Arama sonucu / web sayfası metninde firmanın ayırt edici adını bulur ve yalnız o adın
 * yakınında geçen telefonları aday olarak döndürür. Komiser, avukat, mahkeme numaraları elenir.
 */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./parse.js') : root.IRParse);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IRResearch = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (P) {
  'use strict';

  const LEGAL = new Set(['LIMITED', 'SIRKETI', 'ANONIM', 'LTD', 'LMT', 'STI', 'AS', 'A', 'S', 'KOLLEKTIF', 'KOMANDIT', 'KOOPERATIFI', 'VE', 'TIC', 'SAN', 'TICARET', 'SANAYI', 'SANAYII']);
  // Sektör sözcükleri: marka adı bunlardan önce biter.
  const SECTOR = new Set(['INSAAT', 'GIDA', 'NAKLIYE', 'NAKLIYAT', 'LOJISTIK', 'TEKSTIL', 'TURIZM', 'ITHALAT', 'IHRACAT', 'DIS',
    'PAZARLAMA', 'TAAHHUT', 'MADENCILIK', 'ENERJI', 'OTOMOTIV', 'TARIM', 'HAYVANCILIK', 'URUNLERI', 'SISTEMLERI', 'HIZMETLERI',
    'MALZEMELERI', 'YAPI', 'MUHENDISLIK', 'ELEKTRIK', 'ELEKTRONIK', 'MAKINA', 'MAKINE', 'MOBILYA', 'PLASTIK', 'METAL', 'KIMYA',
    'AMBALAJ', 'MATBAA', 'YAYINCILIK', 'DANISMANLIK', 'BILISIM', 'YAZILIM', 'SAGLIK', 'EGITIM', 'GAYRIMENKUL', 'EMLAK', 'PETROL',
    'AKARYAKIT', 'ORMAN', 'AHSAP', 'CELIK', 'DEMIR', 'CAM', 'BETON', 'KAGIT', 'TASIMACILIK', 'SEYAHAT', 'RESTORAN', 'OTEL',
    'TEMIZLIK', 'GUVENLIK', 'MEDYA', 'REKLAM', 'KOZMETIK', 'TICARI', 'ENDUSTRIYEL', 'ENDUSTRI', 'IMALAT', 'URETIM', 'DAGITIM',
    'MAGAZACILIK', 'YATIRIM', 'HOLDING', 'GRUP', 'KONFEKSIYON', 'ISI', 'SOGUTMA', 'MUTFAK', 'TARIMSAL', 'SERA', 'PEYZAJ']);
  const COMMON = new Set(['YENI', 'ALTIN', 'GUNES', 'YILDIZ', 'OZ', 'AK', 'KARA', 'SAGLAM', 'GUVEN', 'BIRLIK', 'DOGAN', 'MAVI',
    'YESIL', 'BEYAZ', 'TURK', 'TURKIYE', 'ANADOLU', 'EGE', 'AKDENIZ', 'KARADENIZ', 'MARMARA', 'BATI', 'DOGU', 'GLOBAL', 'MODERN',
    'IKI', 'UC', 'BIR', 'MEGA', 'STAR', 'PARK', 'CITY', 'PLUS', 'TEKNIK', 'KALITE', 'ASIL', 'ONUR', 'ATLAS']);
  const BAD_CONTEXT = /KOMISER|MAHKEME|AVUKAT|\bAV\.|VEKIL|ICRA|IFLAS\s+MUDUR|SMMM|MALI\s+MUSAVIR|BILIRKISI|NOTER|BASIN\s+ILAN|HUKUKCU|DENETCI|YMM/;
  const SKIP_HOSTS = /(?:^|\.)(?:konkordatotakip\.com|ilan\.gov\.tr|ticaretsicil\.gov\.tr|resmigazete\.gov\.tr|google\.[a-z.]+|bing\.com|facebook\.com|instagram\.com|twitter\.com|x\.com|youtube\.com|linkedin\.com|tiktok\.com|wikipedia\.org|pinterest\.[a-z.]+|uyap\.gov\.tr|kap\.org\.tr)$/i;

  const words = name => P.fold(name).replace(/A\s?\.\s?S\s?\./g, ' AS ').replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const originalWords = name => P.clean(name).split(/\s+/);

  /**
   * Firmanın ayırt edici adı: unvanın baştaki marka sözcükleri (sektör/tür sözcüklerinden önce).
   * @returns {{tokens:string[], label:string}|null}  tokens katlanmış; label sorgu için özgün yazım.
   */
  function brandOf(name) {
    const w = words(name);
    const o = originalWords(name);
    const brand = [];
    for (let i = 0; i < w.length && brand.length < 3; i++) {
      if (LEGAL.has(w[i]) || SECTOR.has(w[i])) break;
      brand.push(i);
    }
    let idx = brand;
    if (!idx.length) {
      // Unvan doğrudan sektörle başlıyorsa ("PLASTİK SANAYİ…") ilk iki anlamlı sözcük.
      idx = w.map((x, i) => i).filter(i => !LEGAL.has(w[i])).slice(0, 2);
    }
    if (!idx.length) return null;
    // Tek, kısa ya da yaygın sözcük yetmez: bir sonraki sözcüğü de ekle.
    const first = w[idx[0]];
    if (idx.length === 1 && (first.length < 5 || COMMON.has(first) || P.provinceOf(first))) {
      const nxt = w.findIndex((x, i) => i > idx[0] && !LEGAL.has(x));
      if (nxt > 0) idx = [idx[0], nxt];
    }
    const tokens = idx.map(i => w[i]);
    const label = idx.map(i => o[i] || w[i]).join(' ').replace(/[“”"]/g, '');
    if (tokens.join('').length < 4) return null;
    const weak = tokens.length === 1 && (SECTOR.has(tokens[0]) || COMMON.has(tokens[0]));
    return {tokens, label, weak};
  }

  function brandRegex(brand) {
    const parts = brand.tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(`(?<![A-Z0-9])${parts.join('[^A-Z0-9]{0,3}')}(?![A-Z0-9])`, 'g');
  }

  function brandPositions(folded, brand) {
    const re = brandRegex(brand);
    const out = [];
    let m;
    while ((m = re.exec(folded))) { out.push(m.index); if (out.length > 200) break; }
    return out;
  }

  function hostMatchesBrand(host, brand) {
    const h = P.fold(String(host || '')).replace(/[^A-Z0-9]/g, '');
    const key = brand.tokens.join('');
    const first = brand.tokens[0];
    return h.includes(key) || (first.length >= 5 && !COMMON.has(first) && h.includes(first));
  }

  function queriesFor(name, province) {
    const b = brandOf(name);
    if (!b) return [];
    const il = province ? P.titleCaseTR(province) : '';
    const noLegal = originalWords(name).filter(x => !LEGAL.has(P.fold(x).replace(/[^A-Z]/g, ''))).join(' ');
    const qs = [`"${b.label}" ${il} telefon`.replace(/\s+/g, ' ').trim()];
    const second = `${noLegal.split(' ').slice(0, 6).join(' ')} ${il} iletişim`.replace(/\s+/g, ' ').trim();
    if (P.fold(second) !== P.fold(qs[0])) qs.push(second);
    return qs;
  }

  const LEGAL_MARK = /LIMITED|LTD|ANONIM|(?<![A-Z])A\s?\.\s?S\s?\.|SIRKETI|STI\b/;

  /**
   * Metinde markanın yakınındaki telefonları bulur.
   * @param opts {text, brand, own:boolean, exclude:Set<string>, maxDistance, telLinks:string[]}
   */
  function phonesNearBrand(opts) {
    const text = String(opts.text || '');
    const folded = P.fold(text);
    const pos = brandPositions(folded, opts.brand);
    if (!pos.length) return [];
    const phones = P.extractPhones(text, {withIndex: true});
    const out = [];
    const tel = new Set(opts.telLinks || []);
    for (const ph of phones) {
      if (opts.exclude && opts.exclude.has(ph.phone)) continue;
      if (BAD_CONTEXT.test(P.fold(ph.context || ''))) continue; // numaranın satırındaki bağlam
      const idxs = ph.indexes || [];
      const maxD = opts.own ? 4000 : (opts.maxDistance || 350);
      let best = Infinity, bestPos = -1, bestIdx = -1;
      for (const i of idxs) for (const p of pos) {
        const d = Math.abs(i - p);
        if (d >= best) continue;
        if (!opts.own) {
          if (i < p) {
            // Addan önce gelen numara yalnız aynı satırda ve çok yakınsa kabul edilir.
            if (d > 80 || folded.slice(i, p).includes('\n')) continue;
          } else {
            // Rehberlerde: adın satırından sonra başka bir firma unvanı başlıyorsa numara o firmanındır.
            const between = folded.slice(p, i);
            const nl = between.indexOf('\n');
            if (nl >= 0 && LEGAL_MARK.test(between.slice(nl))) continue;
          }
        }
        best = d; bestPos = p; bestIdx = i;
      }
      if (bestIdx < 0) continue;
      const lineStart = folded.lastIndexOf('\n', bestIdx - 1) + 1;
      const before = folded.slice(Math.max(lineStart, bestIdx - 90), bestIdx);
      if (BAD_CONTEXT.test(before)) continue;
      const inTel = tel.has(ph.phone);
      if (best > maxD && !(opts.own && inTel)) continue;
      const s = Math.max(0, Math.min(bestPos, bestIdx) - 40);
      const e = Math.min(text.length, Math.max(bestPos, bestIdx) + 40);
      out.push({
        phone: ph.phone,
        score: opts.own || (best <= 160 && !opts.brand.weak) ? 'Yüksek' : 'Orta',
        evidence: P.clean(text.slice(s, e)).slice(0, 260),
        distance: best,
      });
    }
    return out;
  }

  function titleOf(html) {
    const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || '');
    return m ? P.clean(P.decodeEntities(m[1].replace(/<[^>]+>/g, ''))) : '';
  }

  function telLinksOf(html) {
    const out = [];
    const re = /href\s*=\s*["']tel:([^"']+)["']/gi;
    let m;
    while ((m = re.exec(html || ''))) {
      const p = P.extractPhones(decodeURIComponent(m[1]).replace(/^\+?90/, '0'));
      if (p.length) out.push(p[0].phone);
    }
    return [...new Set(out)];
  }

  function contactLinksOf(html, baseUrl) {
    const out = [];
    const re = /<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    let base;
    try { base = new URL(baseUrl); } catch (_) { return out; }
    while ((m = re.exec(html || ''))) {
      const label = P.fold(P.decodeEntities(m[2].replace(/<[^>]+>/g, ' ')));
      const href = m[1];
      if (!/ILETISIM|CONTACT|BIZE ULAS|ULASIM/.test(label) && !/iletisim|contact|bize-ulas/i.test(href)) continue;
      try {
        const u = new URL(href, base);
        if (u.hostname === base.hostname && /^https?:$/.test(u.protocol) && u.href !== base.href) out.push(u.href);
      } catch (_) {}
    }
    return [...new Set(out)].slice(0, 2);
  }

  /** Bir web sayfasını inceler. */
  function analyzePage({url, html, name, exclude}) {
    const brand = brandOf(name);
    if (!brand) return {candidates: [], contactLinks: [], own: false};
    let host = '';
    try { host = new URL(url).hostname; } catch (_) {}
    const text = P.htmlToText(html);
    const title = titleOf(html);
    const own = hostMatchesBrand(host, brand);
    const telLinks = telLinksOf(html);
    const candidates = phonesNearBrand({text: title + '\n' + text, brand, own, exclude, telLinks})
      .map(c => ({...c, url, title, kind: own ? 'Firma sitesi' : 'Web sayfası'}));
    return {candidates, contactLinks: own ? contactLinksOf(html, url) : [], own, title};
  }

  /** Arama sonucu başlığı + özetini inceler. */
  function analyzeSnippet({url, title, snippet, name, exclude}) {
    const brand = brandOf(name);
    if (!brand) return [];
    return phonesNearBrand({text: `${title}\n${snippet}`, brand, own: false, exclude, maxDistance: 220})
      .map(c => ({...c, score: 'Orta', url, title, kind: 'Arama özeti'}));
  }

  /** Google/Bing işletme kartı (sağ panel). */
  function analyzePanel({title, text, phones, url, name, exclude, engine}) {
    const brand = brandOf(name);
    if (!brand) return [];
    const ft = P.fold(title || '');
    if (!brandPositions(ft, brand).length) return [];
    const found = [...(phones || []), ...P.extractPhones(text || '').map(p => p.phone)];
    const out = [];
    for (const raw of found) {
      const p = P.extractPhones(String(raw).replace(/^\+?90/, '0'))[0];
      if (!p || (exclude && exclude.has(p.phone)) || out.some(x => x.phone === p.phone)) continue;
      out.push({phone: p.phone, score: 'Yüksek', url, title, evidence: `${engine || 'Arama'} işletme kartı: ${P.clean(title)}`, kind: 'İşletme kartı'});
    }
    return out;
  }

  function skipUrl(url) {
    try {
      const u = new URL(url);
      if (!/^https?:$/.test(u.protocol)) return true;
      if (SKIP_HOSTS.test(u.hostname)) return true;
      if (/\.(pdf|docx?|xlsx?|zip|rar|jpe?g|png|gif|mp4)(\?|$)/i.test(u.pathname)) return true;
      return false;
    } catch (_) { return true; }
  }

  /** Bing yönlendirme bağlantısını (bing.com/ck/a?…&u=a1<base64>) gerçek adrese çevirir. */
  function decodeBingUrl(href) {
    try {
      const u = new URL(href);
      if (!/bing\.com$/.test(u.hostname) || !u.pathname.startsWith('/ck/')) return href;
      const v = u.searchParams.get('u');
      if (!v || !v.startsWith('a1')) return href;
      const b64 = v.slice(2).replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64 + '='.repeat((4 - b64.length % 4) % 4);
      const bin = typeof atob === 'function' ? atob(pad) : Buffer.from(pad, 'base64').toString('binary');
      return decodeURIComponent(escape(bin));
    } catch (_) { return href; }
  }

  /** Google /url?q= yönlendirmesini çözer. */
  function decodeGoogleUrl(href) {
    try {
      const u = new URL(href);
      if (/google\./.test(u.hostname) && u.pathname === '/url') return u.searchParams.get('q') || u.searchParams.get('url') || href;
      return href;
    } catch (_) { return href; }
  }

  const RANK = {'Yüksek': 2, 'Orta': 1};

  /** Aynı numaranın adaylarını birleştirir, güvene ve kaynak sayısına göre sıralar. */
  function mergeCandidates(list, company) {
    const by = new Map();
    for (const c of list) {
      const prev = by.get(c.phone);
      const src = {url: c.url, title: c.title || '', evidence: c.evidence || '', kind: c.kind || ''};
      if (!prev) { by.set(c.phone, {phone: c.phone, company, score: c.score, sources: [src]}); continue; }
      if (RANK[c.score] > RANK[prev.score]) prev.score = c.score;
      if (!prev.sources.some(s => s.url === src.url) && prev.sources.length < 4) prev.sources.push(src);
    }
    for (const v of by.values()) if (v.score === 'Orta' && new Set(v.sources.map(s => { try { return new URL(s.url).hostname; } catch (_) { return s.url; } })).size >= 2) v.score = 'Yüksek';
    return [...by.values()].sort((a, b) => RANK[b.score] - RANK[a.score] || b.sources.length - a.sources.length);
  }

  return {brandOf, queriesFor, phonesNearBrand, analyzePage, analyzeSnippet, analyzePanel, skipUrl,
    decodeBingUrl, decodeGoogleUrl, mergeCandidates, telLinksOf, contactLinksOf, hostMatchesBrand};
});
