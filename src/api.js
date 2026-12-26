import { useCallback, useEffect, useRef, useState } from 'react';

export async function api(method, path, body) {
  const raw = body instanceof Blob;
  let res;
  try {
    res = await fetch('/api' + path, {
      method, headers: { 'X-Panel': '1', 'Content-Type': raw ? 'application/octet-stream' : 'application/json' },
      body: raw ? body : body && JSON.stringify(body),
    });
  } catch { throw new Error('Sunucuya ulaşılamadı.'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') window.dispatchEvent(new Event('logged-out'));
  if (!res.ok) throw Object.assign(new Error(data.error || 'İşlem yapılamadı.'), { status: res.status });
  return data;
}

/** Veriyi çeker; every verilirse belirli aralıkla yeniler. */
export function useData(path, every) {
  const [state, set] = useState({ path: null, data: null, error: null });
  const current = useRef(path);
  current.current = path;
  // Her zaman güncel adresi yükler; geç gelen eski cevapları yok sayar.
  const load = useCallback(async () => {
    const p = current.current;
    if (!p) return;
    try { const data = await api('GET', p); if (p === current.current) set({ path: p, data, error: null }); } catch (e) { if (p === current.current) set((s) => ({ ...s, error: e.message })); }
  }, []);
  useEffect(() => {
    let live = true;
    const run = () => live && load();
    run();
    const t = every && setInterval(run, every);
    return () => { live = false; clearInterval(t); };
  }, [load, every, path]);
  return { data: state.path === path ? state.data : null, error: state.error, reload: load };
}

export const TYPES = { info: 'Bilgilendirme', campaign: 'Kampanya (bireysel)', campaign_merchant: 'Kampanya (tacir)' };
export const STATUS = { queued: 'Sırada', sending: 'Gönderiliyor', pending: 'İletim bekleniyor', accepted: 'Gönderildi', delivered: 'İletildi', failed: 'İletilmedi', unknown: 'Belirsiz' };
export const phone = (p) => (/^5\d{9}$/.test(p) ? `0${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6, 8)} ${p.slice(8)}` : p);
export const time = (t) => new Date(t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export const num = (n) => Number(n || 0).toLocaleString('tr-TR');
