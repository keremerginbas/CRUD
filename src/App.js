import React, { useEffect, useState } from 'react';
import { api, useData, num } from './api';
import Conversations from './Conversations';
import Contacts from './Contacts';
import Compose from './Compose';
import Reports from './Reports';
import Settings from './Settings';

function Login({ onDone }) {
  const [f, set] = useState({ username: '', password: '' });
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try { await api('POST', '/login', f); onDone(); } catch (x) { setErr(x.message); }
  };
  return (
    <form className="login card" onSubmit={submit}>
      <h1>SMS Paneli</h1>
      <label>Kullanıcı adı<input autoFocus autoComplete="username" value={f.username} onChange={(e) => set({ ...f, username: e.target.value })} /></label>
      <label>Şifre<input type="password" autoComplete="current-password" value={f.password} onChange={(e) => set({ ...f, password: e.target.value })} /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="primary">Giriş yap</button>
    </form>
  );
}

const TABS = [['send', 'Yeni Gönderim'], ['chats', 'Konuşmalar'], ['contacts', 'Kişiler'], ['reports', 'Raporlar'], ['settings', 'Ayarlar']];

function Panel({ onLogout }) {
  const { data: me, reload } = useData('/me', 15000);
  const [tab, setTab] = useState('send');
  const [listId, setListId] = useState('');
  if (!me) return <p className="center muted">Yükleniyor…</p>;
  const go = (t, list) => { if (list) setListId(String(list)); setTab(t); };
  return (
    <div className="shell">
      <nav>
        <strong className="brand">SMS Paneli</strong>
        {TABS.map(([k, t]) => (
          <button key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>
            {t}{k === 'chats' && me.unread > 0 && <span className="count">{num(me.unread)}</span>}
          </button>
        ))}
        <div className="who"><span>{me.user.name}</span><button onClick={onLogout}>Çıkış</button></div>
      </nav>
      <main>
        {me.mode === 'test' && <p className="banner">Test modu: gönderimler kaydedilir, <b>gerçek SMS gitmez</b>.</p>}
        {(me.sendError || me.lastError) && <p className="banner bad">{me.sendError || `Netgsm: ${me.lastError}`}</p>}
        {tab === 'send' && <Compose me={me} listId={listId} setListId={setListId} onSent={() => setTab('reports')} />}
        {tab === 'chats' && <Conversations onRead={reload} />}
        {tab === 'contacts' && <Contacts onSend={(id) => go('send', id)} />}
        {tab === 'reports' && <Reports />}
        {tab === 'settings' && <Settings me={me} onSaved={reload} />}
      </main>
    </div>
  );
}

export default function App() {
  const [inn, setIn] = useState(null);
  useEffect(() => {
    api('GET', '/me').then(() => setIn(true), () => setIn(false));
    const out = () => setIn(false);
    window.addEventListener('logged-out', out);
    return () => window.removeEventListener('logged-out', out);
  }, []);
  if (inn === null) return null;
  return inn ? <Panel onLogout={async () => { await api('POST', '/logout').catch(() => {}); setIn(false); }} /> : <Login onDone={() => setIn(true)} />;
}
