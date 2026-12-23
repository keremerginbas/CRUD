'use strict';
const BASE = 'https://api.netgsm.com.tr/sms/rest/v2';
const IYS = { info: '0', campaign: '11', campaign_merchant: '12' };
const ERRORS = {
  20: 'Mesaj metni hatalı veya çok uzun', 30: 'Netgsm girişi reddedildi (şifre, API yetkisi veya IP)',
  40: 'Mesaj başlığı Netgsm’de tanımlı değil', 50: 'Bu Netgsm aboneliğiyle İYS kontrollü (ticari) gönderim yapılamıyor',
  51: 'Aboneliğe ait İYS marka bilgisi yok', 70: 'Eksik veya hatalı parametre', 80: 'Gönderim sınırı aşıldı', 85: 'Aynı numaraya çok sık gönderim',
};
const STATUS = {
  1: ['delivered'], 2: ['failed', 'Süresi doldu'], 3: ['failed', 'Hatalı veya kısıtlı numara'], 4: ['failed', 'Operatöre gönderilemedi'],
  11: ['failed', 'Operatör reddetti'], 12: ['failed', 'Gönderim hatası'], 13: ['failed', 'Mükerrer mesaj'], 14: ['failed', 'Yetersiz bakiye'],
  15: ['failed', 'Kara listede'], 16: ['failed', 'İYS onayı yok'], 17: ['failed', 'İYS hatası'],
};

class NetgsmError extends Error {
  /** code varsa Netgsm isteği kesin reddetmiştir; yoksa sonucu bilinmiyordur. */
  constructor(message, code) { super(message); this.code = code; }
}
const ddmmyyyy = (d) => {
  const [y, m, day] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d).split('-');
  return day + m + y;
};

function liveClient({ username, password, header, fetchImpl = fetch }) {
  if (!username || !password || !header) throw new Error('NETGSM_USERNAME, NETGSM_PASSWORD ve NETGSM_HEADER gerekli');
  const auth = 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
  async function call(path, body) {
    let data;
    try {
      const res = await fetchImpl(BASE + path, {
        method: body ? 'POST' : 'GET', headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body), signal: AbortSignal.timeout(30000),
      });
      data = await res.json();
    } catch (e) {
      const err = new NetgsmError('Netgsm’den cevap alınamadı: ' + e.message);
      // Bağlantı hiç kurulamadıysa mesaj kesin gitmemiştir; güvenle yeniden denenebilir.
      err.notSent = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'].includes(e.cause?.code);
      throw err;
    }
    if (!data || data.code === undefined) throw new NetgsmError('Netgsm’den beklenmeyen cevap');
    return data;
  }
  const fail = (d) => { throw new NetgsmError(ERRORS[d.code] || d.description || 'Netgsm hatası', String(d.code)); };
  return {
    mode: 'live', header,
    async send(type, messages, turkish) {
      const d = await call('/send', {
        msgheader: header, iysfilter: IYS[type], ...(turkish && { encoding: 'TR' }),
        messages: messages.map((m) => ({ msg: m.body, no: m.phone })),
      });
      if (d.code !== '00') fail(d);
      if (!d.jobid) throw new NetgsmError('Netgsm işlem numarası dönmedi');
      return String(d.jobid);
    },
    async report(jobid) {
      const d = await call('/report', { jobids: [jobid], pagenumber: 0, pagesize: 100 });
      if (d.code === '60') return [];
      if (d.code !== '00') fail(d);
      return (d.jobs || []).map((j) => ({ phone: String(j.number), status: j.status, delivered: j.deliveredDate }));
    },
    async inbox(days = 3) {
      const now = Date.now();
      const d = await call(`/inbox?startdate=${ddmmyyyy(new Date(now - days * 864e5))}&stopdate=${ddmmyyyy(new Date(now))}`);
      if (d.code === '40') return [];
      if (d.code !== '00') fail(d);
      return (d.messages || []).map((m) => {
        const from = String(m.gonderen ?? m.sender ?? ''), text = String(m.mesaj ?? m.message ?? '');
        const when = m.kayittar ?? m.datetime ?? '';
        return { id: String(m.id ?? `${from}|${when}|${text}`), from, text, at: Number(when) || now };
      });
    },
  };
}

/** Gerçek SMS göndermeyen deneme istemcisi. */
function testClient() {
  let n = 0; const jobs = new Map();
  return {
    mode: 'test', header: 'TEST',
    async send(_type, messages) { const id = `test-${Date.now()}-${++n}`; jobs.set(id, messages.map((m) => m.phone)); return id; },
    async report(id) { return (jobs.get(id) || []).map((phone) => ({ phone, status: 1, delivered: new Date().toISOString() })); },
    async inbox() { return []; },
  };
}
module.exports = { liveClient, testClient, NetgsmError, STATUS };
