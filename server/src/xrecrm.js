// XRE CRM bağlantısı: müşterinin sorumlusu CRM'de tutulur. Gelen aramada sorumlu CRM'e sorulur,
// biten arama CRM'deki müşteri kartına yazılır.
// Adres: CRM → Webhook merkezi → gelen webhook (işlemler: "Gelen arama yönlendirme", "Arama kaydı").
// Biçim: https://<crm>/api/hooks/in/<kimlik>/<anahtar>
export function createCrm({ hookUrl, timeoutMs = 2000, fetchImpl = fetch } = {}) {
  if (!hookUrl) return null;
  const base = hookUrl.replace(/\/+$/, '');
  async function post(action, body, ms) {
    const res = await fetchImpl(`${base}/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(ms),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(`CRM ${action}: ${data.message ?? data.error ?? res.status}`);
    return data.result ?? {};
  }
  return {
    // Santral aramayı bekletmesin diye kısa süre sınırı; cevap gelmezse yerel kişi listesi kullanılır
    route: (phone) => post('call.route', { phone }, timeoutMs),
    logCall: (payload) => post('call.log', payload, 10000),
  };
}

const fold = (v) => String(v ?? '').trim().toLocaleLowerCase('tr-TR');

// CRM'deki sorumluyu santral kullanıcısıyla eşleştirir: önce e-posta, sonra e-postanın kullanıcı adı
// kısmı (santralde "ad.soyad" olarak kayıtlı hesaplar), en son ad. Pasif eşleşme yoksa null.
export function matchCrmOwner(users, lead) {
  // E-posta Türkçe kurallarıyla küçültülmez ("ELIF" → "elıf" olur ve eşleşmez)
  const mail = (v) => String(v ?? '').trim().toLowerCase();
  const email = mail(lead?.ownerEmail);
  const names = [lead?.ownerName, lead?.owner].map(fold).filter(Boolean);
  return (email && (users.find((u) => mail(u.email) === email) ?? users.find((u) => mail(u.email) === email.split('@')[0])))
    || users.find((u) => names.includes(fold(u.name)))
    || null;
}

const CRM_STATUS = { completed: 'answered', missed: 'missed', failed: 'failed' };

// Biten çağrının CRM'e yazılacak hâli (call.log). Aynı çağrı tekrar gönderilirse CRM kaydı günceller.
export function crmCallPayload(call, user) {
  const iso = (t) => (t ? new Date(`${t.replace(' ', 'T')}Z`).toISOString() : undefined);
  return {
    callId: `santral-${call.provider_call_id ?? call.id}`,
    phone: call.customer_phone,
    direction: call.direction,
    status: CRM_STATUS[call.status] ?? 'failed',
    durationSeconds: call.duration_sec,
    startedAt: iso(call.started_at),
    endedAt: iso(call.ended_at),
    agent: user?.name,
    line: call.dialed_number ?? undefined,
    provider: 'santral',
    // Kayıtlı olmayan numaradan gelen arama CRM'de yeni müşteri açar; giden aramada açılmaz
    createLead: call.direction === 'inbound',
  };
}
