import React, { useEffect, useState } from 'react';
import { api, useData, num } from './api';
import Conversations from './Conversations';
import Contacts from './Contacts';
import Compose from './Compose';
import Reports from './Reports';
import Settings from './Settings';
import Login from './Login';
import { Icon, Avatar } from './icons';
import { Brand, useBrand } from './brand';

const TABS = [['send', 'Yeni Gönderim'], ['chats', 'Konuşmalar'], ['contacts', 'Kişiler'], ['reports', 'Raporlar'], ['settings', 'Ayarlar']];

function Panel({ brand, onLogout }) {
  const { data: me, reload } = useData('/me', 15000);
  const [tab, setTab] = useState('send');
  const [listId, setListId] = useState('');
  if (!me) return <p className="center muted">Yükleniyor…</p>;
  const go = (t, list) => { if (list) setListId(String(list)); setTab(t); };
  return (
    <div className="shell">
      <nav>
        <Brand brand={brand} className="logo" />
        <div className="tabs">
          {TABS.map(([k, t]) => (
            <button key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); window.scrollTo(0, 0); }}>
              <Icon name={k} /><span>{t}</span>{k === 'chats' && me.unread > 0 && <span className="count">{num(me.unread)}</span>}
            </button>
          ))}
        </div>
        <div className="who"><Avatar name={me.user.name} /><span className="ellipsis">{me.user.name}</span><button className="link" onClick={onLogout}>Çıkış</button></div>
      </nav>
      <main>
        {me.mode === 'test' && <p className="banner">Test modu: gönderimler kaydedilir, <b>gerçek SMS gitmez</b>.</p>}
        {(me.sendError || me.lastError) && <p className="banner bad">{me.sendError || `${me.provider}: ${me.lastError}`}</p>}
        {tab === 'send' && <Compose me={me} listId={listId} setListId={setListId} onSent={() => setTab('reports')} />}
        {tab === 'chats' && <Conversations inbox={me.inbox} onRead={reload} />}
        {tab === 'contacts' && <Contacts onSend={(id) => go('send', id)} />}
        {tab === 'reports' && <Reports provider={me.provider} />}
        {tab === 'settings' && <Settings me={me} onSaved={reload} />}
      </main>
    </div>
  );
}

export default function App() {
  const [inn, setIn] = useState(null);
  const brand = useBrand();
  useEffect(() => {
    api('GET', '/me').then(() => setIn(true), () => setIn(false));
    const out = () => setIn(false);
    window.addEventListener('logged-out', out);
    return () => window.removeEventListener('logged-out', out);
  }, []);
  if (inn === null || !brand) return null;
  return inn ? <Panel brand={brand} onLogout={async () => { await api('POST', '/logout').catch(() => {}); setIn(false); }} /> : <Login brand={brand} onDone={() => setIn(true)} />;
}
