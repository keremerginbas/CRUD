/* İlanRadar — Excel (XLSX) ve CSV dışa aktarma. SheetJS (vendor/xlsx.full.min.js) gerekir. */
(function (root) {
  'use strict';
  const P = root.IRParse;

  function recordRow(r) {
    const phones = r.phones || [];
    const web = r.webPhones || [];
    const others = (r.companies || []).filter(c => c !== r.company);
    const RS = {found: 'Bulundu', not_found: 'Bulunamadı', error: 'Hata', skipped: 'Ayırt edici ad yok'};
    return {
      'Kaynak': r.source,
      'İlan Tarihi': P.displayDate(r.date),
      'Firma Adı': r.company || '',
      'Tür': r.kind || '',
      'Diğer Firmalar / Kişiler': others.join(' | '),
      'İl': r.province || '',
      'İlçe': r.district || '',
      'Firma Telefonu (web)': web[0]?.phone || '',
      'Firma Telefonu 2 (web)': web[1]?.phone || '',
      'Web Telefon Güveni': web.map(p => `${p.phone}: ${p.score}`).join(' | '),
      'Web Kaynağı': web.map(p => `${p.phone} ← ${(p.sources || []).map(x => x.url).join(' , ')}`).join(' | '),
      'Web Araştırma Durumu': r.research ? RS[r.research.status] || '' : (r.kind === 'Firma' ? 'Araştırılmadı' : ''),
      'Telefon 1': phones[0]?.phone || '',
      'Telefon 2': phones[1]?.phone || '',
      'Telefon 3': phones[2]?.phone || '',
      'İlandaki Tüm Telefonlar': phones.map(p => p.phone).join(', '),
      'İlandaki Telefon Kime Ait': phones.map(p => `${p.phone} — ${p.role}${p.context ? ': ' + p.context : ''}`).join(' | '),
      'E-posta': (r.emails || []).join(', '),
      'Vergi No': (r.taxIds || []).join(', '),
      'Esas No': r.caseNo || '',
      'Mahkeme / İlan Sahibi': r.authority || '',
      'Karar / Başlık': r.decision || r.title || '',
      'Ticaret Sicil / Kayıt Yeri': r.registry || '',
      'İlan No': r.adNo || r.id || '',
      'Bağlantı': r.url || '',
    };
  }

  function phoneRows(records) {
    const rows = [];
    for (const r of records) {
      for (const p of r.webPhones || []) {
        rows.push({
          'Telefon': p.phone, 'Kime Ait (rol)': `Firma (web, güven: ${p.score})`,
          'Açıklama': (p.sources || []).map(x => `${x.kind || ''}: ${x.evidence || x.title || ''}`).join(' | ').slice(0, 1000),
          'Firma Adı': p.company || r.company || '', 'İl': r.province || '', 'İlçe': r.district || '',
          'İlan Tarihi': P.displayDate(r.date), 'Kaynak': (p.sources || [])[0]?.url || '', 'Bağlantı': r.url || '',
        });
      }
      for (const p of r.phones || []) {
        rows.push({
          'Telefon': p.phone, 'Kime Ait (rol)': p.role, 'Açıklama': p.context || '',
          'Firma Adı': r.company || '', 'İl': r.province || '', 'İlçe': r.district || '',
          'İlan Tarihi': P.displayDate(r.date), 'Kaynak': r.source, 'Bağlantı': r.url || '',
        });
      }
    }
    return rows;
  }

  function sheetFrom(rows, headers, widths) {
    const XLSX = root.XLSX;
    const ws = XLSX.utils.json_to_sheet(rows, {header: headers});
    // Hücreleri metin olarak işaretle (telefon/vergi no başındaki 0 korunur, formül çalışmaz).
    const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:A1');
    for (let R = range.s.r + 1; R <= range.e.r; R++) {
      for (let C = range.s.c; C <= range.e.c; C++) {
        const cell = ws[XLSX.utils.encode_cell({r: R, c: C})];
        if (cell) { cell.t = 's'; cell.v = String(cell.v ?? ''); cell.z = '@'; }
      }
    }
    ws['!cols'] = headers.map(h => ({wch: widths[h] || 16}));
    ws['!autofilter'] = {ref: ws['!ref']};
    return ws;
  }

  const WIDTHS = {
    'Kaynak': 18, 'İlan Tarihi': 12, 'Firma Adı': 55, 'Tür': 8, 'Diğer Firmalar / Kişiler': 45, 'İl': 16, 'İlçe': 16,
    'Firma Telefonu (web)': 18, 'Firma Telefonu 2 (web)': 18, 'Web Telefon Güveni': 30, 'Web Kaynağı': 60, 'Web Araştırma Durumu': 14,
    'Telefon 1': 16, 'Telefon 2': 16, 'Telefon 3': 16, 'İlandaki Tüm Telefonlar': 30, 'İlandaki Telefon Kime Ait': 70, 'E-posta': 28,
    'Vergi No': 14, 'Esas No': 16, 'Mahkeme / İlan Sahibi': 40, 'Karar / Başlık': 40, 'Ticaret Sicil / Kayıt Yeri': 24,
    'İlan No': 14, 'Bağlantı': 60, 'Telefon': 16, 'Kime Ait (rol)': 14, 'Açıklama': 60,
  };

  function toXlsx(records, filename) {
    const XLSX = root.XLSX;
    if (!XLSX) throw new Error('Excel kütüphanesi yüklenemedi.');
    const rows = records.map(recordRow);
    const headers = Object.keys(recordRow({}));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheetFrom(rows, headers, WIDTHS), 'İlanlar');
    const pr = phoneRows(records);
    const ph = ['Telefon', 'Kime Ait (rol)', 'Açıklama', 'Firma Adı', 'İl', 'İlçe', 'İlan Tarihi', 'Kaynak', 'Bağlantı'];
    XLSX.utils.book_append_sheet(wb, sheetFrom(pr, ph, WIDTHS), 'Telefonlar');
    XLSX.writeFile(wb, filename, {compression: true});
  }

  function csvCell(v) {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // formül enjeksiyonunu önle
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function toCsv(records) {
    const rows = records.map(recordRow);
    const headers = Object.keys(recordRow({}));
    const lines = [headers.map(csvCell).join(';')];
    for (const r of rows) lines.push(headers.map(h => csvCell(r[h])).join(';'));
    return '\ufeff' + lines.join('\r\n');
  }

  root.IRExport = {recordRow, phoneRows, toXlsx, toCsv};
})(globalThis);
