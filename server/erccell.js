'use strict';
// Erccell XML API. Belgesi herkese açık değil; buradaki kodlar gerçek denemelerle doğrulandı:
// RESULT 1 + MSG_ID kabul, 00 giriş hatalı, 08 geçerli numara yok, 11 istek boş/bozuk. Numara 90 ile başlamalı.
// İletim raporu, gelen SMS ve İYS kontrolü bilinmediği için yok; bu yüzden yalnızca bilgilendirme türü açıktır.
const { ucs2Info } = require('./text');
const { NetgsmError: SmsError } = require('./netgsm');
const URL_ = 'https://gateway.erccell.com.tr/corporatesms/sendsms/';
const NOT_SENT = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'];
// XML'de geçersiz olan karakterleri atar, CDATA'yı erken kapatan diziyi böler.
// eslint-disable-next-line no-control-regex
const cdata = (s) => `<![CDATA[${String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;

// Alıcı ayracı belgelenmediği için her kişi ayrı istekle gönderilir.
const COMMON = { provider: 'Erccell', types: ['info'], batch: 1, reports: false, smsInfo: ucs2Info, maxSegments: 4 };

function erccellClient({ username, password, header, fetchImpl = fetch }) {
  if (!username || !password || !header) throw new Error('ERCCELL_USERNAME, ERCCELL_PASSWORD ve ERCCELL_HEADER gerekli');
  return {
    ...COMMON, mode: 'live', header,
    async send(type, messages) {
      if (type !== 'info') throw new SmsError('Erccell ile kampanya gönderimi açık değil', 'type');
      const [m] = messages;
      if (messages.length !== 1) throw new SmsError('Erccell’e tek tek gönderilir', 'batch');
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<CORPORATESMS><HEADER><USERNAME>${cdata(username)}</USERNAME><PASSWORD>${cdata(password)}</PASSWORD>`
        + `<SMSHEADER>${cdata(header)}</SMSHEADER><SMSTYPE>UC</SMSTYPE><SENDTYPE>1:N</SENDTYPE></HEADER>`
        + `<SMS><SMS_MESSAGE>${cdata(m.body)}</SMS_MESSAGE><NUMBERS>90${m.phone}</NUMBERS></SMS></CORPORATESMS>`;
      let text;
      try {
        const res = await fetchImpl(URL_, { method: 'POST', headers: { 'Content-Type': 'text/xml' }, body: xml, signal: AbortSignal.timeout(30000) });
        text = await res.text();
      } catch (e) {
        const err = new SmsError('Erccell’den cevap alınamadı: ' + e.message);
        err.notSent = NOT_SENT.includes(e.cause?.code);
        throw err;
      }
      const code = /<RESULT>\s*([^<]*?)\s*<\/RESULT>/.exec(text)?.[1], id = /<MSG_ID>\s*(\d+)\s*<\/MSG_ID>/.exec(text)?.[1];
      if (code === '1' && id) return id;
      if (code === '00') { const e = new SmsError('Erccell girişi reddedildi (kullanıcı adı veya şifre)', '00'); e.retry = true; throw e; }
      if (code === '08') throw new SmsError('Numara Erccell tarafından kabul edilmedi', '08');
      if (code === '11') throw new SmsError('Erccell isteği hatalı buldu', '11');
      // Tanımadığımız cevap: gitmiş olabilir, tekrar gönderilmez.
      throw new SmsError(code ? `Erccell tanınmayan kod döndü: ${code.slice(0, 20)}` : 'Erccell’den beklenmeyen cevap');
    },
  };
}

function erccellTestClient() {
  let n = 0;
  return { ...COMMON, mode: 'test', header: 'TEST', async send() { return `test-${Date.now()}-${++n}`; } };
}
module.exports = { erccellClient, erccellTestClient };
