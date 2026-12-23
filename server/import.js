'use strict';
const ExcelJS = require('exceljs');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { normalizePhone, fold } = require('./text');
const MAX_COLS = 200, MAX_ROWS = 100000;

function parseCsv(buf) {
  let text;
  const bom = buf.subarray(0, 2).toString('hex');
  if (bom === 'fffe') text = new TextDecoder('utf-16le').decode(buf);
  else if (bom === 'feff') text = new TextDecoder('utf-16be').decode(buf);
  else try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1254').decode(buf); }
  text = text.replace(/^\ufeff/, '');
  if (text.includes('\0')) throw new Error('Dosya biçimi tanınmadı. Excel’de .xlsx olarak kaydedip yükleyin.');
  const head = text.split('\n', 10).join('\n');
  const sep = [';', '\t', ','].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (q) throw new Error('Dosyada kapanmamış çift tırnak (") var. Düzeltip yeniden yükleyin.');
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r, i) => ({ n: i + 1, cells: r.map((x) => x.trim()) }));
}

function cellText(v, fmt) {
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if (v.error) return '';
    if (v.richText) return v.richText.map((t) => t.text).join('').trim();
    return cellText(v.result ?? v.text ?? '', fmt);
  }
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    const hm = v.toISOString().slice(11, 16);
    if (v.getUTCFullYear() < 1901) return hm;
    const [y, m, d] = v.toISOString().slice(0, 10).split('-');
    return `${d}.${m}.${y}${/h/i.test(fmt) ? ` ${hm}` : ''}`;
  }
  if (typeof v === 'number') {
    if (Number.isInteger(v) && !fmt.includes('%')) return String(v);
    return `${fmt.includes('%') ? '%' : ''}${Number((fmt.includes('%') ? v * 100 : v).toFixed(4)).toLocaleString('tr-TR', { useGrouping: false, maximumFractionDigits: 4 })}`;
  }
  return String(v ?? '').trim();
}

async function parseXlsx(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets.find((w) => w.actualRowCount) || wb.worksheets[0];
  const rows = [];
  ws?.eachRow((r, n) => {
    const cells = [];
    r.eachCell({ includeEmpty: true }, (c, i) => {
      cells[i - 1] = cellText(c.value, c.numFmt || '');
    });
    rows.push({ n, cells: Array.from(cells, (x) => x ?? '') });
  });
  return rows;
}

const head = (s) => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const PHONE = /telefon|^tel|gsm|cep|phone|mobil|numara/;
const FULL = /^(musteri |müşteri |yetkili )?((ad|adi|isim|ismi)( ve)? ?(soyad|soyadi|soyisim|soyismi)|full name|name surname)$/;
const FIRST = /^(ad|adi|isim|ismi|name|first name)$/, LAST = /^(soyad|soyadi|soyisim|soyismi|surname|last name)$/;
const OTHER = /^(müşteri|müşteri adi|musteri|musteri adi|yetkili|ünvan|unvan)$/;

/** Bir hücredeki ilk geçerli cep numarası ("0532... / 0533..." gibi hücreler dahil). */
function phoneIn(v) {
  const s = String(v ?? '');
  if (s.length > 100) return null;
  return normalizePhone(s) || s.split(/[/,;\n|]/).map(normalizePhone).find(Boolean) || null;
}

async function parseContacts(buf) {
  if (buf.subarray(0, 4).toString('hex') === 'd0cf11e0') throw new Error('Eski .xls biçimi desteklenmiyor. Excel’de .xlsx olarak kaydedip yeniden yükleyin.');
  let rows;
  if (buf.subarray(0, 2).toString() === 'PK') {
    try { rows = await parseXlsx(buf); } catch { throw new Error('Excel dosyası okunamadı.'); }
  } else rows = parseCsv(buf);
  rows = rows.filter((r) => r.cells.some(Boolean));
  if (!rows.length) throw new Error('Dosya boş.');
  if (rows.length > MAX_ROWS) throw new Error('Dosyada 100.000’den fazla satır var. Bölerek yükleyin.');
  const width = rows.reduce((m, r) => Math.max(m, r.cells.length), 0);
  if (width > MAX_COLS) throw new Error('Dosyada çok fazla sütun var.');
  const start = rows.findIndex((r) => r.cells.some(phoneIn));
  if (start < 0) throw new Error('Geçerli cep telefonu içeren bir sütun bulunamadı.');
  // Başlık: ilk numaralı satırın üstünde, telefon ya da ad sütunu tanınan en yakın satır; yoksa en az iki dolu hücreli olan.
  const above = rows.slice(0, start).reverse();
  const named = (h) => [FULL, FIRST, LAST, PHONE].some((re) => re.test(h));
  const top = above.find((r) => new Set(r.cells.filter(Boolean)).size > 1 && r.cells.map(head).some(named))
    || above.find((r) => new Set(r.cells.filter(Boolean)).size > 1) || (above.length && above[0]) || null;
  const titles = top ? top.cells : [], header = titles.map(head);
  const body = rows.slice(top ? rows.indexOf(top) + 1 : 0);
  // Telefon sütunu: ilk 500 satırda en çok geçerli cep numarası içeren; eşitlikte adı telefona benzeyen.
  let phone = -1, best = 0; const sample = rows.slice(start, start + 500);
  for (let c = 0; c < width; c++) {
    const hits = sample.filter((r) => phoneIn(r.cells[c])).length;
    const score = hits ? hits + (PHONE.test(header[c] || '') ? 0.5 : 0) : 0;
    if (score > best) { best = score; phone = c; }
  }
  const spare = header.map((h, c) => c).filter((c) => c !== phone && PHONE.test(header[c]));
  let first = header.findIndex((h) => FULL.test(h)), last = -1;
  if (first < 0) { first = header.findIndex((h) => FIRST.test(h)); last = header.findIndex((h) => LAST.test(h)); }
  if (first < 0 && last < 0) first = header.findIndex((h) => OTHER.test(h));
  if (!top) first = Array.from({ length: width }, (_, c) => c).findIndex((c) => c !== phone && sample.some((r) => /\p{L}{2}/u.test(r.cells[c] || '')));
  const contacts = new Map(), invalid = []; let duplicates = 0;
  for (const r of body) {
    const p = [phone, ...spare].map((c) => phoneIn(r.cells[c])).find(Boolean);
    if (!p) { invalid.push({ row: r.n, value: (r.cells[phone] || '(boş)').slice(0, 60) }); continue; }
    if (contacts.has(p)) { duplicates++; continue; }
    const extra = {};
    // Boş hücre de saklanır: yeniden yüklemede eski değerin üzerine yazılır.
    titles.forEach((t, c) => { if (t && ![phone, first, last].includes(c)) extra[t] = r.cells[c] || ''; });
    contacts.set(p, { phone: p, name: [r.cells[first], r.cells[last]].filter(Boolean).join(' ').slice(0, 100), extra });
  }
  return { contacts: [...contacts.values()], invalid, duplicates };
}

/** Dosyayı ayrı iş parçacığında okur; bozuk veya aşırı büyük dosya paneli durduramaz. */
function parseInWorker(buf) {
  return new Promise((resolve, reject) => {
    const w = new Worker(__filename, { workerData: { contacts: buf }, resourceLimits: { maxOldGenerationSizeMb: 512 } });
    const t = setTimeout(() => { w.terminate(); reject(new Error('Dosya çok uzun sürdü. Bölerek yükleyin.')); }, 45000);
    w.once('message', (m) => { clearTimeout(t); if (m.error) reject(new Error(m.error)); else resolve(m.result); });
    w.once('error', () => { clearTimeout(t); reject(new Error('Dosya çok büyük veya bozuk.')); });
    w.once('exit', () => { clearTimeout(t); reject(new Error('Dosya okunamadı.')); });
  });
}
if (!isMainThread && workerData?.contacts) {
  parseContacts(Buffer.from(workerData.contacts)).then((result) => parentPort.postMessage({ result }), (e) => parentPort.postMessage({ error: e.message }));
}
module.exports = { parseContacts, parseInWorker };
