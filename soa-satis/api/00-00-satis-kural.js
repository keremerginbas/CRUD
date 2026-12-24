// Satış kuralları: uygulamanın kendi uçlarından önce çalışır (dosya adı sırası). Engel yoksa hiçbir şey döndürmez ve iş uygulamaya geçer.
// 1) Müşteri, yönetici satışı onaylamadan "Satış" aşamasına geçemez.
// 2) Ödeme, dekontu olmadan onaylanamaz ve "ödendi" diye kaydedilemez (yönetici de olsa).
// 3) Satış sayfasından yazılan SMS, SMS hesabı bağlıysa gerçekten gönderilir.
'use strict';
const D = require('../db');
const dene = fn => { try { return fn(); } catch { return null; } };
const belgeler = ids => Array.isArray(ids) && ids.length > 0 && ids.every(x => typeof x === 'string' && dene(() => D.al('documents', x)));
const odemeninDekontu = id => !!dene(() => D.bir('SELECT 1 FROM documents WHERE payment_id=?', String(id)))
  || (dene(() => D.hepsi('SELECT veri FROM approval_requests WHERE payment_id=?', String(id))) || []).some(r => (JSON.parse(r.veri).payload?.dekont_document_ids || []).length > 0);
const sms = () => dene(() => require('./67-sms').sms);

module.exports = [
  ['POST', '/leads/:id/stage', ({ p, b, hata }) => {
    if (!['WON', 'OPERATIONS'].includes(b && b.pipeline_stage)) return undefined;
    return require('./63-sozlesme').satisaGecebilir(p.id) ? undefined : hata(422, 'Satışa geçmek için önce satışın yönetici tarafından onaylanması gerekir. Daireyi Satış bölümünden müşteriye bağlayın; yönetici Sözleşmeler sayfasından onaylar.');
  }],
  ['POST', '/payments/:id/confirm', ({ p, b, hata }) => {
    const o = dene(() => D.al('payments', p.id)); if (!o) return undefined;
    if (o.status === 'PENDING_APPROVAL') return undefined; // ekip dekontla göndermiş; yönetici inceleyip onaylıyor
    return belgeler(b && b.dekont_document_ids) || odemeninDekontu(p.id) ? undefined : hata(422, 'Dekont eklemeden ödeme onaylanamaz. Dekontu seçip yeniden deneyin.');
  }],
  ['POST', '/payments', ({ b, hata }) => (b && b.paid && !belgeler(b.dekont_document_ids) ? hata(422, 'Ödendi olarak kaydetmek için dekont ekleyin.') : undefined)],
  ['POST', '/leads/:id/messages', async ({ p, b, hata }) => {
    const S = sms(); if (!b || b.channel !== 'SMS' || !S || !S.hazir()) return undefined;
    const l = dene(() => D.al('leads', p.id)); if (!l) return undefined;
    try { await S.gonder(l.contact && l.contact.gsm_normalized, String(b.body || ''), { lead: l.id, tur: 'elle' }); } catch (e) { return hata(e.kod || 502, e.kod ? e.message : 'SMS gönderilemedi.'); }
    return undefined;
  }],
];
