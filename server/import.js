'use strict';
const ExcelJS = require('exceljs');
const { normalizePhone, key } = require('./text');

function parseCsv(buf) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1254').decode(buf); }
  text = text.replace(/^\ufeff/, '');
  const head = text.split('\n', 1)[0];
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
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r, i) => ({ n: i + 1, cells: r.map((x) => x.trim()) }));
}

async function parseXlsx(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets.find((w) => w.actualRowCount) || wb.worksheets[0];
  const rows = [];
  ws?.eachRow((r, n) => {
    const cells = [];
    r.eachCell({ includeEmpty: true }, (c, i) => {
      let v = c.value;
      if (v && typeof v === 'object' && !(v instanceof Date)) v = v.result ?? v.text ?? v.richText?.map((t) => t.text).join('') ?? '';
      if (v && typeof v === 'object' && v.richText) v = v.richText.map((t) => t.text).join('');
      cells[i - 1] = v instanceof Date ? v.toLocaleDateString('tr-TR', { timeZone: 'UTC' }) : String(v ?? '').trim();
    });
    rows.push({ n, cells: Array.from(cells, (x) => x ?? '') });
  });
  return rows;
}

const PHONE = /telefon|^tel|gsm|cep|phone|mobil|numara/, FIRST = /^(ad|adı|isim|ismi|name|müşteri|müşteri adı|ad soyad|adı soyadı|ad-soyad|isim soyisim|ünvan|unvan|full name|first name)$/, LAST = /^(soyad|soyadı|soyisim|surname|last name)$/;

async function parseContacts(buf) {
  if (buf.subarray(0, 4).toString('hex') === 'd0cf11e0') throw new Error('Eski .xls biçimi desteklenmiyor. Excel’de .xlsx olarak kaydedip yeniden yükleyin.');
  let rows;
  if (buf.subarray(0, 2).toString() === 'PK') {
    try { rows = await parseXlsx(buf); } catch { throw new Error('Excel dosyası okunamadı.'); }
  } else rows = parseCsv(buf);
  rows = rows.filter((r) => r.cells.some(Boolean));
  if (!rows.length) throw new Error('Dosya boş.');
  const hasHeader = !rows[0].cells.some(normalizePhone);
  const header = hasHeader ? rows[0].cells.map(key) : [];
  const titles = hasHeader ? rows[0].cells : [];
  const body = hasHeader ? rows.slice(1) : rows;
  const width = Math.max(...rows.map((r) => r.cells.length));
  // Telefon sütunu: en çok geçerli cep numarası içeren; eşitlikte adı telefona benzeyen.
  let phone = -1, best = 0;
  for (let c = 0; c < width; c++) {
    const hits = body.filter((r) => normalizePhone(r.cells[c])).length;
    const score = hits ? hits + (PHONE.test(header[c] || '') ? 0.5 : 0) : 0;
    if (score > best) { best = score; phone = c; }
  }
  if (phone < 0) throw new Error('Geçerli cep telefonu içeren bir sütun bulunamadı.');
  let first = header.findIndex((h) => FIRST.test(h));
  const last = header.findIndex((h) => LAST.test(h));
  if (!hasHeader) first = Array.from({ length: width }, (_, c) => c).findIndex((c) => c !== phone && body.some((r) => /\p{L}{2}/u.test(r.cells[c] || '')));
  const contacts = new Map(), invalid = []; let duplicates = 0;
  for (const r of body) {
    const p = normalizePhone(r.cells[phone]);
    if (!p) { invalid.push({ row: r.n, value: r.cells[phone] || '(boş)' }); continue; }
    if (contacts.has(p)) { duplicates++; continue; }
    const extra = {};
    titles.forEach((t, c) => { if (t && ![phone, first, last].includes(c) && r.cells[c]) extra[t] = r.cells[c]; });
    contacts.set(p, { phone: p, name: [r.cells[first], r.cells[last]].filter(Boolean).join(' '), extra });
  }
  return { contacts: [...contacts.values()], invalid, duplicates };
}
module.exports = { parseContacts };
