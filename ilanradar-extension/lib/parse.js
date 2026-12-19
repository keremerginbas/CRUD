/*
 * İlanRadar — saf ayrıştırma fonksiyonları (tarayıcı ve Node testlerinde ortak).
 * Ağ, DOM veya chrome.* API'si kullanmaz.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IRParse = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Metin yardımcıları                                                  */
  /* ------------------------------------------------------------------ */

  const NAMED_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
    lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', laquo: '«', raquo: '»',
    middot: '·', bull: '•', deg: '°', shy: '', zwnj: '', zwj: '',
    Ccedil: 'Ç', ccedil: 'ç', Ouml: 'Ö', ouml: 'ö', Uuml: 'Ü', uuml: 'ü', Acirc: 'Â', acirc: 'â',
    Icirc: 'Î', icirc: 'î', Ucirc: 'Û', ucirc: 'û', Iuml: 'Ï', iuml: 'ï', Euml: 'Ë', euml: 'ë',
  };

  function decodeEntities(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        try { return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : m; } catch (_) { return m; }
      }
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, e) ? NAMED_ENTITIES[e] : m;
    });
  }

  /** HTML'yi satır yapısını koruyarak düz metne çevirir. */
  function htmlToText(html) {
    let s = String(html || '');
    s = s.replace(/<!--[\s\S]*?-->/g, ' ');
    s = s.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, ' ');
    s = s.replace(/<br\s*\/?>/gi, '\n');
    s = s.replace(/<\/(p|div|h[1-6]|li|tr|table|section|article|blockquote|ul|ol)\s*>/gi, '\n');
    s = s.replace(/<(p|div|h[1-6]|li|tr|table|section|article|blockquote|ul|ol)\b[^>]*>/gi, '\n');
    s = s.replace(/<\/t[dh]\s*>/gi, ' \t ');
    s = s.replace(/<[^>]+>/g, '');
    s = decodeEntities(s);
    // Bazı ilanlarda gövde içine stil metni sızıyor (".ilan-baslik { ... }").
    s = s.replace(/(^|\n)\s*[.#]?[\w-]+(?:\s*,\s*[.#]?[\w-]+)*\s*\{[^}]*\}/g, '$1');
    s = s.replace(/(^|\n)\s*(?:table|td|th|tr|body)\s*\{[^}]*\}/gi, '$1');
    s = s.replace(/[\u00a0\u2007\u202f\t ]+/g, ' ');
    s = s.replace(/\s*\n\s*/g, '\n').replace(/\n{2,}/g, '\n');
    return s.trim();
  }

  const FOLD = {
    'İ': 'I', 'ı': 'I', 'i': 'I', 'Ş': 'S', 'ş': 'S', 'Ğ': 'G', 'ğ': 'G', 'Ü': 'U', 'ü': 'U',
    'Ö': 'O', 'ö': 'O', 'Ç': 'C', 'ç': 'C', 'Â': 'A', 'â': 'A', 'Î': 'I', 'î': 'I', 'Û': 'U', 'û': 'U',
    '’': "'", '‘': "'", '`': "'",
  };

  /** Uzunluğu koruyan katlama: Türkçe harfleri ASCII büyük harfe çevirir (indeksler değişmez). */
  function fold(s) {
    let out = '';
    for (const ch of String(s)) {
      if (FOLD[ch] !== undefined) { out += FOLD[ch]; continue; }
      const up = ch.toUpperCase();
      out += up.length === ch.length ? up : ch;
    }
    return out;
  }

  const TR_UPPER = s => String(s || '').replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase();
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();

  /* ------------------------------------------------------------------ */
  /* İl listesi                                                          */
  /* ------------------------------------------------------------------ */

  const PROVINCES = ['ADANA', 'ADIYAMAN', 'AFYONKARAHİSAR', 'AĞRI', 'AKSARAY', 'AMASYA', 'ANKARA', 'ANTALYA',
    'ARDAHAN', 'ARTVİN', 'AYDIN', 'BALIKESİR', 'BARTIN', 'BATMAN', 'BAYBURT', 'BİLECİK', 'BİNGÖL', 'BİTLİS',
    'BOLU', 'BURDUR', 'BURSA', 'ÇANAKKALE', 'ÇANKIRI', 'ÇORUM', 'DENİZLİ', 'DİYARBAKIR', 'DÜZCE', 'EDİRNE',
    'ELAZIĞ', 'ERZİNCAN', 'ERZURUM', 'ESKİŞEHİR', 'GAZİANTEP', 'GİRESUN', 'GÜMÜŞHANE', 'HAKKARİ', 'HATAY',
    'IĞDIR', 'ISPARTA', 'İSTANBUL', 'İZMİR', 'KAHRAMANMARAŞ', 'KARABÜK', 'KARAMAN', 'KARS', 'KASTAMONU',
    'KAYSERİ', 'KİLİS', 'KIRIKKALE', 'KIRKLARELİ', 'KIRŞEHİR', 'KOCAELİ', 'KONYA', 'KÜTAHYA', 'MALATYA',
    'MANİSA', 'MARDİN', 'MERSİN', 'MUĞLA', 'MUŞ', 'NEVŞEHİR', 'NİĞDE', 'ORDU', 'OSMANİYE', 'RİZE', 'SAKARYA',
    'SAMSUN', 'ŞANLIURFA', 'SİİRT', 'SİNOP', 'ŞIRNAK', 'SİVAS', 'TEKİRDAĞ', 'TOKAT', 'TRABZON', 'TUNCELİ',
    'UŞAK', 'VAN', 'YALOVA', 'YOZGAT', 'ZONGULDAK'];
  const PROVINCE_BY_FOLD = new Map(PROVINCES.map(p => [fold(p), p]));
  const PROVINCE_ALIASES = new Map([
    ['AFYON', 'AFYONKARAHİSAR'], ['K.MARAS', 'KAHRAMANMARAŞ'], ['MARAS', 'KAHRAMANMARAŞ'], ['URFA', 'ŞANLIURFA'],
    ['ICEL', 'MERSİN'], ['ANTEP', 'GAZİANTEP'], ['IZMIT', 'KOCAELİ'], ['ADAPAZARI', 'SAKARYA'],
  ]);
  // Sitelerde il gibi kullanılan bazı ilçeler.
  const DISTRICT_PROVINCE = new Map([
    ['GEBZE', 'KOCAELİ'], ['IZMIT', 'KOCAELİ'], ['CORLU', 'TEKİRDAĞ'], ['INEGOL', 'BURSA'], ['TARSUS', 'MERSİN'],
    ['ISKENDERUN', 'HATAY'], ['ALANYA', 'ANTALYA'], ['ERESLI', 'KONYA'], ['BAFRA', 'SAMSUN'], ['CARSAMBA', 'SAMSUN'],
  ]);

  function provinceOf(name) {
    const f = fold(clean(name)).replace(/[^A-Z.]/g, '');
    if (!f) return '';
    return PROVINCE_BY_FOLD.get(f) || PROVINCE_ALIASES.get(f) || '';
  }

  function titleCaseTR(s) {
    return clean(s).toLocaleLowerCase('tr-TR').replace(/(^|[\s\-/(])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('tr-TR'));
  }

  /* ------------------------------------------------------------------ */
  /* Tarih                                                               */
  /* ------------------------------------------------------------------ */

  const pad = n => String(n).padStart(2, '0');

  /** ISO zaman damgasını Türkiye saatine (UTC+3) göre YYYY-MM-DD yapar. */
  function isoToTRDate(iso) {
    if (!iso) return '';
    const s = String(iso);
    // Saat bilgisi olmayan veya 00:00Z gün başı değerleri olduğu gibi gün olarak alınır.
    if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?Z?)?$/.test(s)) return s.slice(0, 10);
    const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(s);
    const d = new Date(hasZone ? s : s + '+03:00');
    if (Number.isNaN(d.getTime())) return '';
    const tr = new Date(d.getTime() + 3 * 3600 * 1000);
    return `${tr.getUTCFullYear()}-${pad(tr.getUTCMonth() + 1)}-${pad(tr.getUTCDate())}`;
  }

  /** YYYY-MM-DD → GG.AA.YYYY */
  function displayDate(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
  }

  /* ------------------------------------------------------------------ */
  /* Telefon ve e-posta                                                  */
  /* ------------------------------------------------------------------ */

  const PHONE_RE = /(?<![\d/])((?:\+|00)\s?90[\s.\-]*|0[\s.\-]*)?(\(\s*)?([2-58]\d{2})(\s*\))?([\s.\-]*)(\d{3})([\s.\-]*)(\d{2})([\s.\-]*)(\d{2})(?![\d])/g;
  const PHONE_STRIP = /(?:\+?90|0)?[\s(]*[2-58]\d{2}[\s)./-]*\d{3}[\s./-]*\d{2}[\s./-]*\d{2}/g;
  const NOT_PHONE_CONTEXT = /(VKN|VERGI|KIMLIK|TCKN|T\.C\.?\s*NO|MERSIS|SICIL|IBAN|HESAP|ESAS|KARAR\s*NO|DOSYA|SAYI\s*:|MAHALLE|NO\s*:\s*$)/;

  const AREA_CODES = new Set(('212 216 222 224 226 228 232 236 242 246 248 252 256 258 262 264 266 272 274 276 282 284 286 288 ' +
    '312 318 322 324 326 328 332 338 342 344 346 348 352 354 356 358 362 364 366 368 370 372 374 376 378 380 382 384 386 388 ' +
    '412 414 416 422 424 426 428 432 434 436 438 442 446 452 454 456 458 462 464 466 472 474 476 478 482 484 486 488 850').split(' '));

  function validArea(area) {
    if (area[0] === '5') return Number(area) >= 501 && Number(area) <= 559;
    return AREA_CODES.has(area);
  }

  function formatPhone(digits10) {
    return `0${digits10.slice(0, 3)} ${digits10.slice(3, 6)} ${digits10.slice(6, 8)} ${digits10.slice(8, 10)}`;
  }

  function phoneRole(ctxFold) {
    if (/KOMISER/.test(ctxFold)) return 'Komiser';
    if (/\bAV\.|AVUKAT|VEKIL|HUKUK BUROSU/.test(ctxFold)) return 'Avukat';
    if (/FAKS|FAX/.test(ctxFold)) return 'Faks';
    if (/SIRKET|FIRMA|BORCLU|MERKEZ/.test(ctxFold)) return 'Firma';
    return 'İlan metni';
  }

  /**
   * Metindeki Türkiye telefon numaralarını bulur.
   * @returns {{phone:string, raw:string, context:string, role:string}[]}
   */
  function extractPhones(text, opts = {}) {
    const src = String(text || '');
    const folded = fold(src);
    const out = new Map();
    PHONE_RE.lastIndex = 0;
    let m;
    while ((m = PHONE_RE.exec(src))) {
      const [raw, prefix, openP, area, closeP, sep1, p1, sep2, p2, sep3, p3] = m;
      if (!validArea(area)) continue;
      const hasSep = Boolean(closeP || sep1 || sep2 || sep3);
      const after = folded.slice(m.index + raw.length, m.index + raw.length + 12);
      if (/^\s*\)?\s*(VKN|VERGI|TCKN|NOLU|NUMARALI)/.test(after)) continue;
      const before = folded.slice(Math.max(0, m.index - 28), m.index);
      if (!prefix) {
        // Ön eki olmayan 10 haneli sayılar çoğunlukla vergi numarasıdır.
        if (!hasSep) continue;
        if (NOT_PHONE_CONTEXT.test(before)) continue;
      } else if (/(VKN|VERGI|KIMLIK|TCKN|MERSIS|IBAN)\W{0,25}$/.test(before)) {
        continue;
      }
      const digits = area + p1 + p2 + p3;
      if (/^(\d)\1+$/.test(digits.slice(3))) continue;
      const phone = formatPhone(digits);
      if (out.has(phone)) { const prev = out.get(phone); if (prev.indexes) prev.indexes.push(m.index); continue; }
      // Bağlam: aynı satırda numaradan önceki son öğe.
      const lineStart = src.lastIndexOf('\n', m.index) + 1;
      let ctx = src.slice(Math.max(lineStart, m.index - 160), m.index);
      const cut = Math.max(ctx.lastIndexOf('),'), ctx.lastIndexOf(', '), ctx.lastIndexOf(';'), ctx.lastIndexOf('. '));
      if (cut >= 0 && ctx.length - cut > 6) ctx = ctx.slice(cut + 1);
      if (m.index - 160 > lineStart) ctx = ctx.replace(/^\S*\s/, '');
      ctx = clean(ctx.replace(PHONE_STRIP, ' ').replace(/[\/,]\s*$/, '')).replace(/[(:\-–/\s]*(tel(efon)?(\s*no)?|gsm|cep|irtibat|iletişim|faks|fax)?\s*(no)?\s*[:.]?\s*\(?$/i, '').trim();
      let role = opts.role || phoneRole(fold(ctx));
      if (role === 'İlan metni') role = phoneRole(folded.slice(Math.max(0, m.index - 400), m.index));
      out.set(phone, {phone, raw: clean(raw), context: ctx.slice(-120), role});
      if (opts.withIndex) Object.defineProperty(out.get(phone), 'indexes', {value: [m.index], enumerable: false});
    }
    return [...out.values()];
  }

  const EMAIL_RE = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
  function extractEmails(text) {
    return [...new Set((String(text || '').match(EMAIL_RE) || []).map(e => e.replace(/\.$/, '').toLowerCase()))];
  }

  /* ------------------------------------------------------------------ */
  /* Firma adı                                                           */
  /* ------------------------------------------------------------------ */

  // Katlanmış (ASCII büyük harf) metin üzerinde aranan şirket türü ekleri.
  const SUFFIX_RE = /(?<![A-Z0-9])(LIMITED\s+SIRKETI|ANONIM\s+SIRKETI|KOLLEKTIF\s+SIRKETI|KOMANDIT\s+SIRKETI|KOOPERATIFI|LIMITED\s+STI\.?|LTD\s*\.?\s*-?\s*STI\b\.?|LMT\s*\.?\s*STI\b\.?|LTD\s*\.?\s*SIRKETI|LMT\s*\.?\s*SIRKETI|A\s?\.\s?S\s?\.|(?:TIC|SAN)\s*\.\s*A\s?\.\s?S\b\.?)(?:(?<=SIRKETI)(?=(?:N[IU]N|NE|N[IU]|NDEN|NDE|YLE)(?![A-Z]))|(?![A-Z]))/g;

  const STOP_WORDS = new Set(['DAVACI', 'DAVACILAR', 'DAVALI', 'DAVALILAR', 'BORCLU', 'BORCLULAR', 'TALEP', 'EDEN',
    'KONKORDATO', 'MAHKEMESI', 'MAHKEMESININ', 'MAHKEMESINCE', 'MUDURLUGU', 'MUDURLUGUNUN', 'MEMURLUGU', 'MEMURLUGUNUN',
    'SICIL', 'SICILINDE', 'KAYITLI', 'NO', 'NO:', 'NOLU', 'VKN', 'VKN:', 'VERGI', 'DAIRESI', 'ESAS', 'SAYILI', 'T.C.', 'TC',
    'ILAN', 'ILANI', 'HAKKINDA', 'OLAN', 'ILE', 'UNVANLI', 'UNVANI', 'UNVANI:', 'FIRMASI', 'SIRKETI', 'STI.', 'STI', 'A.S.',
    'MUFLIS', 'MUHATAP', 'MUHATABI', 'KONUSU', 'TEBLIGAT', 'SAYIN', 'KESIN', 'GECICI', 'MUHLET', 'MUHLETI', 'KARARI',
    'ALACAKLILAR', 'ALACAKLILARA', 'DAVET', 'DUYURU', 'BILGILERI', 'ADRES', 'ADRESI', 'METNI', 'TARIHLI', 'ICIN',
    'YONUNDEN', 'ADINA', 'VEKILI', 'BIRLESEN', 'DOSYASI', 'KOMISERLIGI', 'KOMISERLIGINDEN', 'KURULU', 'HEYETI',
    'LIMITED', 'ANONIM', 'ILGILI', 'NUMARALI', 'NUMARASI', 'NUMARASINDA', 'NOSUNDA', 'NOLU', 'SAHIS', 'SIRKET', 'SIRKETLER', 'TALEP', 'EDENLER', 'DAVACI/BORCLU', 'OLARAK', 'ILAN:', 'DAVACI:', 'BORCLU:', 'ADI', 'SOYADI', 'IFLAS', 'IFLASINA', 'TASDIK']);
  const CONNECTORS = new Set(['VE', '&', '-', 'İLE']);

  function isNameToken(tok) {
    const t = tok.replace(/^[“"'(]+/, '');
    if (!t) return false;
    if (/^\d/.test(t)) return /^\d{1,3}[\p{L}]/u.test(t) || /^\d{1,2}$/.test(t); // "3M", "2K", "1." değil
    return /^\p{Lu}/u.test(t);
  }

  function walkBackName(src, folded, start) {
    // src[0..start) üzerinde geriye doğru şirket adı sözcüklerini topla.
    const lineStart = Math.max(src.lastIndexOf('\n', start - 1) + 1, 0);
    const seg = src.slice(lineStart, start);
    const tokens = seg.split(/(\s+)/);
    const kept = [];
    for (let i = tokens.length - 1; i >= 0; i--) {
      const tok = tokens[i];
      if (!tok || /^\s+$/.test(tok)) { if (kept.length) kept.unshift(tok); continue; }
      if (/[,;:)\]]$/.test(tok) || /[(]/.test(tok)) break;
      // "numaralı,WENTA" / "2-BULUNG" / "-ÖZBEYEN": ayraçtan sonraki parçayı al ve dur.
      const glued = /^(?:.*[,;:]|\d{1,2}\s*[-.)]|[-–•])(\p{Lu}.*)$/u.exec(tok);
      if (glued) { kept.unshift(glued[1]); break; }
      const f = fold(tok).replace(/[“"'’]+/g, '');
      if (f.split('/').some(x => STOP_WORDS.has(x.replace(/[.:,]+$/, '')))) break;
      const fBare = f.replace(/[.:,]+$/, '');
      if (CONNECTORS.has(fBare)) { kept.unshift(tok); continue; }
      if (STOP_WORDS.has(f) || STOP_WORDS.has(fBare)) break;
      if (/(NUN|NIN|NUNDA|NINDA|SINDA|SINE|NDEN|NDAN)$/.test(fBare) && /'/.test(tok)) break; // "Müdürlüğü'nün"
      if (!isNameToken(tok)) break;
      kept.unshift(tok);
      if (kept.filter(x => !/^\s+$/.test(x)).length > 22) break;
    }
    let name = kept.join('');
    // Baştaki bağlaçları ve tırnakları at.
    name = name.replace(/^[\s“"'(\-–&]+/, '');
    while (/^(ve|VE|Ve|&|-|ile|İLE)\s+/.test(name)) name = name.replace(/^\S+\s+/, '');
    return name;
  }

  const ABBR = new Map([
    ['LTD', 'LIMITED'], ['LMT', 'LIMITED'], ['STI', 'SIRKETI'], ['SAN', 'SANAYI'], ['SN', 'SANAYI'],
    ['TIC', 'TICARET'], ['TC', 'TICARET'], ['INS', 'INSAAT'], ['ITH', 'ITHALAT'], ['IHR', 'IHRACAT'],
    ['PAZ', 'PAZARLAMA'], ['NAK', 'NAKLIYE'], ['TAAH', 'TAAHHUT'], ['OTO', 'OTOMOTIV'], ['MAD', 'MADDELERI'],
    ['MUH', 'MUHENDISLIK'], ['ELK', 'ELEKTRIK'], ['DIS', 'DIS'], ['GID', 'GIDA'], ['TEKS', 'TEKSTIL'],
  ]);
  const LEGAL_WORDS = new Set(['LIMITED', 'SIRKETI', 'ANONIM', 'KOLLEKTIF', 'KOMANDIT', 'KOOPERATIFI', 'AS', 'VE', 'SANAYI', 'TICARET']);

  function legalType(nameFold) {
    if (/ANONIM|(^|\W)A\s?\.\s?S\b/.test(nameFold)) return 'AŞ';
    if (/LIMITED|LTD|LMT/.test(nameFold)) return 'LTD';
    if (/KOOPERATIF/.test(nameFold)) return 'KOOP';
    if (/KOLLEKTIF|KOMANDIT/.test(nameFold)) return 'KOL';
    return '';
  }

  /** Aynı firmanın kısaltılmış/uzun yazımlarını eşlemek için anahtar. */
  function companyKey(name) {
    const f = fold(name).replace(/A\s?\.\s?S\s?\./g, ' AS ').replace(/[^A-Z0-9]+/g, ' ').trim();
    const toks = f.split(' ').filter(Boolean).map(t => ABBR.get(t) || t);
    const sig = toks.filter(t => !LEGAL_WORDS.has(t));
    return `${sig.slice(0, 2).join(' ')}|${legalType(fold(name))}`;
  }

  function tidyCompany(name) {
    let n = clean(name).replace(/\s+([.,])/g, '$1').replace(/[“”"]/g, '').replace(/[,;:\s]+$/, '');
    n = n.replace(/^(?:unvanlı|ünvanlı|isimli|adlı)\s+/i, '');
    return n;
  }

  function scoreName(n) {
    // Daha uzun ve kısaltmasız yazım tercih edilir.
    const dots = (n.match(/\./g) || []).length;
    return n.length - dots * 6;
  }

  /**
   * Metindeki şirket unvanlarını sırasıyla döndürür.
   * @returns {string[]}
   */
  function extractCompanies(text) {
    const src = String(text || '');
    const folded = fold(src);
    const found = [];
    SUFFIX_RE.lastIndex = 0;
    let m;
    while ((m = SUFFIX_RE.exec(folded))) {
      const head = walkBackName(src, folded, m.index);
      if (!head || head.replace(/[^\p{L}]/gu, '').length < 2) continue;
      let name = tidyCompany(head.trimEnd() + ' ' + src.slice(m.index, m.index + m[0].length));
      const headWords = fold(head).split(/\s+/).filter(w => w && !CONNECTORS.has(w));
      if (headWords.length === 0) continue;
      // Yalnız "SANAYİ VE TİCARET A.Ş." gibi anlamsız sonuçları ele.
      if (headWords.every(w => LEGAL_WORDS.has(w.replace(/[^A-Z]/g, '')) || ABBR.has(w.replace(/[^A-Z]/g, '')))) continue;
      found.push(name);
    }
    return dedupeCompanies(found);
  }

  function dedupeCompanies(names) {
    const byKey = new Map();
    const order = [];
    for (const raw of names) {
      const name = tidyCompany(raw);
      if (!name) continue;
      const key = companyKey(name);
      const prev = byKey.get(key);
      if (!prev) { byKey.set(key, name); order.push(key); }
      else if (scoreName(name) > scoreName(prev)) byKey.set(key, name);
    }
    const list = order.map(k => byKey.get(k));
    // "NAKLİYE LOJİSTİK … ŞİRKETİ" gibi, başka bir unvanın sonundan kopmuş parçaları at.
    const wordsOf = n => fold(n).replace(/[^A-Z0-9]+/g, ' ').trim();
    return list.filter(n => {
      const w = wordsOf(n);
      return !list.some(o => o !== n && wordsOf(o).length > w.length && wordsOf(o).endsWith(' ' + w));
    });
  }

  /** Şirket bulunamadığında konkordato talep eden gerçek kişileri bulmaya çalışır. */
  function extractPersons(text) {
    const src = String(text || '');
    const folded = fold(src);
    const out = [];
    const re = /(DAVACI(?:LAR)?(?:\s+SAHIS)?|BORCLU(?:LAR)?|TALEP EDEN(?: BORCLU(?:LAR)?)?|MIRASI REDDEDILEN|MUFLIS|(?:T\.?\s?C\.?\s+)?KIMLIK(?:\s+(?:NUMARALI|NOLU|NO'LU))?)\s*[:,]?\s*(?:\d+\s*[-.)]\s*)?/g;
    let m;
    while ((m = re.exec(folded))) {
      const rest = src.slice(m.index + m[0].length, m.index + m[0].length + 80);
      const toks = rest.split(/\s+/);
      const name = [];
      for (const t of toks) {
        const glue = /^(\p{Lu}{2,})\p{Ll}/u.exec(t);
        const cut = /^([^'’(]+)['’(]/u.exec(t); // "Habalı'nın", "Çonkur(Tckn"
        const bare = (glue ? glue[1] : cut ? cut[1] : t).replace(/[,;:.()]+$/, '');
        if (!bare || !/^\p{Lu}/u.test(bare) || STOP_WORDS.has(fold(bare))) break;
        name.push(bare);
        if (glue || cut || /[,;:()]$/.test(t) || name.length >= 4) break;
      }
      if (name.length >= 2 && !name.some(w => /^(TICARET|SICIL|MUDURLUGU|SANAYI|MAHKEMESI|KOMISER|ASLIYE)/.test(fold(w)))) out.push(titleCaseTR(name.join(' ')));
    }
    return [...new Set(out)];
  }

  /* ------------------------------------------------------------------ */
  /* Kaynak: ilan.gov.tr                                                 */
  /* ------------------------------------------------------------------ */

  const ILAN_BASE = 'https://www.ilan.gov.tr';

  function ilanGovDate(detail, listItem) {
    const pubs = (detail && Array.isArray(detail.publishes) ? detail.publishes : [])
      .map(p => isoToTRDate(p.startDate)).filter(Boolean).sort();
    if (pubs.length) return pubs[0];
    return isoToTRDate(listItem?.publishStartDate || detail?.publishStartDate || '');
  }

  function filterValue(arr, key) {
    const f = fold(key);
    const hit = (arr || []).find(x => fold(x.key || '') === f);
    return hit ? clean(hit.value) : '';
  }

  /**
   * ilan.gov.tr GetAdDetail sonucunu (ve varsa liste öğesini) kayda çevirir.
   */
  function parseIlanGov(detail, listItem) {
    const d = detail || {};
    const li = listItem || {};
    const text = htmlToText(d.content || '');
    const filters = d.adTypeFilters || li.adTypeFilters || [];
    const tebligatKonusu = (/Tebligat Konusu\s*:\s*([^\n]+)/i.exec(text) || [])[1] || '';
    const advertiser = clean(d.advertiserName || li.advertiserName || '');
    const muhatap = filterValue(filters, 'Tebligat Muhatabı');

    const candidates = [];
    if (tebligatKonusu) candidates.push(...extractCompanies(tebligatKonusu));
    if (/(LIMITED|LTD|LMT|ANONIM|A\.\s?S\.|KOOPERATIF)/.test(fold(advertiser))) candidates.push(...extractCompanies(advertiser));
    if (muhatap) candidates.push(...extractCompanies(muhatap));
    candidates.push(...extractCompanies(text));
    let companies = dedupeCompanies(candidates);
    let kind = companies.length ? 'Firma' : 'Şahıs';
    let persons = [];
    if (!companies.length) persons = extractPersons(text);

    const phones = extractPhones(text);
    const emails = extractEmails(text);
    const vkn = [...new Set((fold(text).match(/(?:VKN|VERGI\s*(?:NO|NUMARASI|KIMLIK\s*NO)|VERGI\s*NUMARALI)\W{0,15}(\d{10})(?!\d)|(?<!\d)(\d{10})\s*VERGI\s*NUMARALI/g) || [])
      .map(s => (s.match(/\d{10}/) || [])[0]).filter(Boolean))];
    const sicil = (/([\p{L}]+)\s+Ticaret\s+Sicil/iu.exec(text) || [])[1] || '';
    const esas = filterValue(filters, 'Dosya Numarası') || (/(\d{4}\s*\/\s*\d+)\s*(?:E\.|Esas)/i.exec(text) || [])[1] || '';
    const id = String(d.id || li.id || '');
    const urlPath = d.urlStr || li.urlStr || (id ? `/ilan/${id}` : '');
    return {
      key: `ilangov:${id}`,
      source: 'ilan.gov.tr',
      id,
      adNo: d.adNo || li.adNo || '',
      url: urlPath ? ILAN_BASE + urlPath : '',
      date: ilanGovDate(d, li),
      title: clean(d.title || li.title || ''),
      company: companies[0] || persons[0] || '',
      companies: companies.length ? companies : persons,
      kind,
      province: TR_UPPER(clean(d.addressCityName || li.addressCityName || '')),
      district: clean(d.addressCountyName || li.addressCountyName || ''),
      registry: sicil ? titleCaseTR(sicil) : '',
      phones,
      emails,
      taxIds: vkn,
      caseNo: clean(esas),
      authority: advertiser,
      decision: clean(d.title || li.title || ''),
      text: text.slice(0, 12000),
      fetchedAt: new Date().toISOString(),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Kaynak: konkordatotakip.com                                         */
  /* ------------------------------------------------------------------ */

  /** "ETİKET: değer" satırlarını sözlüğe çevirir (anahtarlar katlanmış). */
  function labelFields(text) {
    const fields = {};
    const re = /(^|\n)\s*([A-ZÇĞİÖŞÜÂÎÛ][A-ZÇĞİÖŞÜÂÎÛ0-9 /–\-.()]{3,90}?)\s*:\s*([^\n]*)/g;
    let m;
    while ((m = re.exec(text))) {
      const label = fold(m[2]).replace(/\s+/g, ' ').trim();
      if (!(label in fields)) fields[label] = clean(m[3]);
    }
    return fields;
  }

  function pickField(fields, ...prefixes) {
    for (const p of prefixes) {
      const fp = fold(p);
      const k = Object.keys(fields).find(x => x.startsWith(fp));
      if (k) return fields[k];
    }
    return '';
  }

  /** "3027 / DİNAR / AFYONKARAHİSAR" → {il, ilçe} */
  function parseRegistryPlace(value) {
    const parts = String(value || '').split('/').map(clean).filter(Boolean);
    const words = parts.map(p => p.replace(/^[\d\s\-]+|[\s\-]*\d+[\d\-]*$/g, '').replace(/[-\d]+/g, ' ').trim()).filter(Boolean);
    let province = '', district = '';
    for (let i = words.length - 1; i >= 0; i--) {
      const f = fold(words[i]);
      if (f === 'BIREYSEL') continue;
      const pv = provinceOf(words[i]);
      if (pv && !province) { province = pv; continue; }
      if (!district) {
        district = f === 'MERKEZ' ? 'MERKEZ' : TR_UPPER(words[i]);
        if (!province && DISTRICT_PROVINCE.has(f)) province = DISTRICT_PROVINCE.get(f);
      }
    }
    return {province, district};
  }

  /**
   * WordPress REST API yazısını kayda çevirir.
   * @param post  /wp-json/wp/v2/posts öğesi
   * @param catInfo  {id: {name, slug, parent}} ve ilKökü id'si: {cats, ilRootId}
   */
  function parseKonkordatoPost(post, catInfo = {}) {
    const p = post || {};
    const html = p.content?.rendered || '';
    const text = htmlToText(html);
    const fields = labelFields(text);
    const title = clean(decodeEntities(String(p.title?.rendered || '').replace(/<[^>]+>/g, '')));
    const isNotice = /UNVANI|DOSYA ESAS NO|KONKORDATO KARARI/.test(Object.keys(fields).join('|'));
    const name = pickField(fields, 'ADI / SOYADI / UNVANI', 'UNVANI', 'ADI SOYADI') || title;
    const vergi = pickField(fields, 'VERGI NUMARASI', 'VERGI NO');
    const registry = pickField(fields, 'TICARET SICIL NUMARASI', 'TICARET SICIL');
    const reg = parseRegistryPlace(registry);
    const cats = catInfo.cats || {};
    const catNames = (p.categories || []).map(id => cats[id]).filter(Boolean);
    const ilCat = catNames.find(c => catInfo.ilRootId != null && c.parent === catInfo.ilRootId);
    let province = reg.province;
    let district = reg.district;
    if (ilCat) {
      const fromCat = provinceOf(ilCat.name) || DISTRICT_PROVINCE.get(fold(ilCat.name)) || '';
      if (!province) province = fromCat;
      if (!provinceOf(ilCat.name) && DISTRICT_PROVINCE.has(fold(ilCat.name)) && !district) district = TR_UPPER(ilCat.name);
    }
    const authority = pickField(fields, 'KONKORDATO DURUSMASININ', 'MAHKEME');
    if (!district) {
      // İlçe mahkemesi ("T.C. DAZKIRI ASLİYE HUKUK MAHKEMESİ") ilçeyi gösterir; il merkezi mahkemesi göstermez.
      const court = /^(?:T\.\s?C\.\s*)?([\p{Lu}]+)\s+(?:\d+\s*\.\s*)?(?:ASL[İI]YE|T[İI]CARET|SULH|[İI]CRA)/u.exec(clean(authority));
      const f = court ? fold(court[1]) : '';
      if (court && !provinceOf(court[1]) && !['BATI', 'ANADOLU', 'DOGU', 'KUZEY', 'GUNEY'].includes(f)) {
        district = TR_UPPER(court[1]);
        if (!province && DISTRICT_PROVINCE.has(f)) province = DISTRICT_PROVINCE.get(f);
      }
    }
    const typeCats = catNames.filter(c => catInfo.typeRootId != null && c.parent === catInfo.typeRootId).map(c => c.name);
    const companiesInText = extractCompanies(text);
    const nameIsCompany = /(LIMITED|LTD|LMT|ANONIM|A\.\s?S\.|KOOPERATIF|KOLLEKTIF|KOMANDIT|SIRKETI)/.test(fold(name));
    const companies = dedupeCompanies([name, ...companiesInText.filter(c => companyKey(c) !== companyKey(name))]);
    const komiserText = pickField(fields, 'KONKORDATO KOMISERLERI', 'KOMISER');
    const komiserPhones = extractPhones(komiserText, {role: 'Komiser'});
    const textPhones = extractPhones(text).filter(x => !komiserPhones.some(k => k.phone === x.phone));
    const vkn = /^\d{10}$/.test((vergi.match(/\d{10}/) || [''])[0]) ? [vergi.match(/\d{10}/)[0]] : [];
    return {
      key: `kt:${p.id}`,
      source: 'konkordatotakip.com',
      id: String(p.id || ''),
      adNo: '',
      url: p.link || '',
      date: isoToTRDate(p.date || ''),
      title,
      company: clean(name),
      companies: nameIsCompany ? companies : [clean(name)],
      kind: nameIsCompany ? 'Firma' : 'Şahıs',
      province,
      district,
      registry: registry,
      phones: [...komiserPhones, ...textPhones],
      emails: extractEmails(text),
      taxIds: vkn,
      caseNo: pickField(fields, 'DOSYA ESAS NO', 'ESAS NO'),
      authority,
      decision: pickField(fields, 'KONKORDATO KARARI') || typeCats.join(', '),
      decisionDate: pickField(fields, 'MAHKEME KARAR TARIHI'),
      isNotice,
      text: text.slice(0, 12000),
      fetchedAt: new Date().toISOString(),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Bağlantı çözümleme                                                  */
  /* ------------------------------------------------------------------ */

  /**
   * Kullanıcının yapıştırdığı bağlantıyı tarama hedefine çevirir.
   * @returns {{site:'ilangov'|'kt', kind:string, url:string, ...}}
   */
  function classifyUrl(input) {
    let u;
    try { u = new URL(String(input).trim()); } catch (_) { throw new Error(`Geçersiz bağlantı: ${input}`); }
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    u.hash = '';
    if (host === 'ilan.gov.tr') {
      const detail = /^\/ilan\/(\d+)(?:\/|$)/.exec(u.pathname);
      if (detail) return {site: 'ilangov', kind: 'detail', id: detail[1], url: `https://www.ilan.gov.tr${u.pathname}`};
      const cat = /^\/ilan\/kategori\/(\d+)/.exec(u.pathname);
      if (cat) return {site: 'ilangov', kind: 'list', categoryId: Number(cat[1]), url: `https://www.ilan.gov.tr${u.pathname}${u.search}`};
      if (/^\/ilan\//.test(u.pathname) || u.pathname === '/' ) return {site: 'ilangov', kind: 'list', categoryId: null, url: `https://www.ilan.gov.tr${u.pathname}${u.search}`};
      throw new Error('ilan.gov.tr için kategori/arama veya ilan bağlantısı girin.');
    }
    if (host === 'konkordatotakip.com') {
      const path = u.pathname.replace(/\/+$/, '/') || '/';
      const post = /^\/\d{4}\/\d{2}\/([^/]+)\/?$/.exec(path);
      if (post) return {site: 'kt', kind: 'post', slug: decodeURIComponent(post[1]), url: u.href};
      const cat = /^\/category\/(?:[^/]+\/)*([^/]+)\/(?:page\/\d+\/?)?$/.exec(path);
      if (cat) return {site: 'kt', kind: 'category', slug: decodeURIComponent(cat[1]), url: u.href};
      const tag = /^\/tag\/([^/]+)\/(?:page\/\d+\/?)?$/.exec(path);
      if (tag) return {site: 'kt', kind: 'tag', slug: decodeURIComponent(tag[1]), url: u.href};
      const search = u.searchParams.get('s');
      if (search) return {site: 'kt', kind: 'search', search, url: u.href};
      if (path === '/' || /^\/page\/\d+\/?$/.test(path)) return {site: 'kt', kind: 'all', url: u.href};
      throw new Error('konkordatotakip.com için ana sayfa, kategori, etiket veya ilan bağlantısı girin.');
    }
    throw new Error(`Desteklenmeyen site: ${host}. Yalnız ilan.gov.tr ve konkordatotakip.com.`);
  }

  return {
    decodeEntities, htmlToText, fold, clean, TR_UPPER, titleCaseTR,
    PROVINCES, provinceOf, isoToTRDate, displayDate,
    extractPhones, extractEmails, extractCompanies, extractPersons, dedupeCompanies, companyKey,
    labelFields, parseRegistryPlace, parseIlanGov, parseKonkordatoPost, classifyUrl,
  };
});
