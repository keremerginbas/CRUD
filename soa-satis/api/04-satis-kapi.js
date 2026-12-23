// Satış kapısı: müşteri, yönetici sözleşmeyi onaylamadan "Satış" aşamasına geçemez.
// Uygulamanın kendi aşama ucundan önce çalışır (dosya adı sırası); engel yoksa hiçbir şey döndürmez ve iş uygulamaya geçer.
'use strict';
module.exports = [
  ['POST', '/leads/:id/stage', ({ p, b, hata }) => {
    if (!['WON', 'OPERATIONS'].includes(b && b.pipeline_stage)) return undefined;
    return require('./63-sozlesme').satisaGecebilir(p.id) ? undefined : hata(422, 'Satışa geçmek için önce sözleşmenin yönetici tarafından onaylanması gerekir. Müşteri kartındaki “Sözleşme” sekmesinden onaya gönderin.');
  }],
];
