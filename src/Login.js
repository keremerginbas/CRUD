import React, { useEffect, useRef, useState } from 'react';
import { api } from './api';
import logo from './soa-logo.png';
import './login.css';

const VIDEO = 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260912_104303_0c6d60b2-9353-408e-9449-585108a22fb5.mp4';
const POSTER = 'https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/130837c4-0244-4f37-9c61-8d801d93fd29.jpg';

// Video 36 MB; telefonda mobil veri harcamasın diye yalnızca görsel gösterilir.
const wide = window.matchMedia('(min-width:600px) and (min-height:430px)').matches;

export default function Login({ onDone }) {
  const [f, set] = useState({ username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const video = useRef(null);

  // "Hareketi azalt" açıksa video ilk karesinde durur.
  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion:reduce)');
    const sync = () => { const v = video.current; if (!v || !wide) return; if (q.matches) v.pause(); else v.play()?.catch(() => {}); };
    sync();
    q.addEventListener('change', sync);
    return () => q.removeEventListener('change', sync);
  }, []);

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api('POST', '/login', f); onDone(); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <div className="lg">
      <video ref={video} className="lg-art" autoPlay muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1} poster={POSTER} src={wide ? VIDEO : undefined} />
      <div className="lg-veil" />
      <img className="lg-logo" src={logo} width="574" height="197" alt="SOA Holding" />
      <div className="lg-hero">
        <h1>SMS Paneli</h1>
        <p className="lg-sub">Gönderimler, yanıtlar ve raporlar tek yerde.</p>
        <form className="lg-form" onSubmit={submit}>
          <label>Kullanıcı adı<input required autoFocus autoComplete="username" autoCapitalize="none" spellCheck="false" value={f.username} onChange={(e) => set({ ...f, username: e.target.value })} /></label>
          <label>Şifre<input required type="password" autoComplete="current-password" value={f.password} onChange={(e) => set({ ...f, password: e.target.value })} /></label>
          {err && <p className="lg-err" role="alert">{err}</p>}
          <button className="lg-cta" disabled={busy}>{busy ? 'Giriş yapılıyor…' : 'Giriş yap'}
            <svg viewBox="0 0 16 11" aria-hidden="true"><path d="M0 5.5 H14.6 M10.3 1.2 L14.9 5.5 L10.3 9.8" /></svg></button>
        </form>
      </div>
      <p className="lg-foot">SOA Holding</p>
    </div>
  );
}
