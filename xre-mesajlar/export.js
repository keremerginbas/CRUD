/* Conversations → Excel rows. Kept apart from the popup so it can be tested without a browser. */
(function (root) {
  'use strict';
  const byDate = (a, b) => String(b.lastDate).localeCompare(String(a.lastDate));
  function conversationRows(conversations) {
    return [...conversations].sort(byDate).map(c => ({
      'Kişi': c.name || '', 'Telefon': c.phoneText || '', 'Telefon (90)': c.phone || '',
      'İlan No': c.listingId || '', 'İlan Başlığı': c.listingTitle || '', 'Fiyat': c.price || '', 'İlan Linki': c.listingUrl || '',
      'Mesaj Sayısı': c.messages.length, 'Gelen': c.messages.filter(m => m.direction === 'gelen').length, 'Giden': c.messages.filter(m => m.direction === 'giden').length,
      'İlk Mesaj': c.messages[0]?.date || '', 'Son Mesaj': c.messages[c.messages.length - 1]?.date || c.lastDate || '',
      'Son Mesaj Metni': c.messages[c.messages.length - 1]?.text || c.preview || '', 'Konuşma Linki': c.url || '', 'Son Okuma': c.updatedAt || ''
    }));
  }
  function messageRows(conversations) {
    return [...conversations].sort(byDate).flatMap(c => c.messages.map(m => ({
      'Kişi': c.name || '', 'Telefon': c.phoneText || '', 'İlan No': c.listingId || '', 'İlan Başlığı': c.listingTitle || '',
      'Tarih': m.date, 'Yön': m.direction === 'giden' ? 'Giden' : 'Gelen', 'Mesaj': m.text, 'Konuşma Linki': c.url || ''
    })));
  }
  function workbook(XLSX, conversations) {
    const book = XLSX.utils.book_new();
    const add = (rows, name, widths) => { const sheet = XLSX.utils.json_to_sheet(rows); sheet['!cols'] = widths.map(wch => ({wch})); XLSX.utils.book_append_sheet(book, sheet, name); };
    add(conversationRows(conversations), 'Konuşmalar', [22, 16, 14, 12, 40, 14, 36, 8, 8, 8, 17, 17, 50, 50, 22]);
    add(messageRows(conversations), 'Mesajlar', [22, 16, 12, 40, 17, 8, 80, 50]);
    return book;
  }
  root.MesajExport = {conversationRows, messageRows, workbook};
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MesajExport;
})(typeof globalThis === 'undefined' ? self : globalThis);
