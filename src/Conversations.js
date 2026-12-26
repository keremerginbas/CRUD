import React, { useEffect, useRef, useState } from 'react';
import { api, useData, phone, time, STATUS } from './api';
import { Icon, Avatar } from './icons';

function Chat({ number, onRead, onBack }) {
  const { data, reload } = useData(`/conversations/${encodeURIComponent(number)}`, 10000);
  const end = useRef(null);
  const count = data?.messages.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
    if (count) api('POST', `/conversations/${encodeURIComponent(number)}/read`).then(onRead, () => {});
  }, [count, number, onRead]);
  if (!data) return <p className="muted center">Yükleniyor…</p>;
  return (
    <>
      <header className="row"><button className="back" onClick={onBack}>‹ Geri</button><Avatar name={data.contact?.name} /><div><b>{data.contact?.name || phone(number)}</b><div className="muted small">{phone(number)}</div></div>
        {data.canSend && <button className="link push" onClick={async () => { await api('POST', '/blocked', { phone: number, blocked: !data.blocked }); reload(); }}>{data.blocked ? 'Engeli kaldır' : 'Engelle'}</button>}</header>
      <div className="msgs">
        {data.messages.map((m) => (
          <div key={m.id} className={`bubble ${m.dir}`}>{m.body}
            <div className={`meta ${m.status}`}>{time(m.created)}{m.dir === 'out' && ` · ${STATUS[m.status]}${m.error ? `: ${m.error}` : ''} · ${m.user}`}</div></div>
        ))}<div ref={end} />
      </div>
      {data.blocked && <p className="warn">Bu numara engelli, mesaj gönderilmez.</p>}
      {data.canSend && !data.blocked && <Reply number={number} onSent={reload} />}
    </>
  );
}

function Reply({ number, onSent }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef(null);
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    key.current ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    const m = { type: 'info', body: text, phone: number };
    try {
      const p = await api('POST', '/preview', m);
      if (p.warnings.length && !window.confirm(`${p.warnings.join('\n')}\n\nYine de bilgilendirme olarak gönderilsin mi?`)) return;
      await api('POST', '/sends', { ...m, clientKey: key.current, expected: p.recipients, expectedSegments: p.segments });
      key.current = null; setText(''); onSent();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form className="reply" onSubmit={send}>
      <textarea rows="2" aria-label="Mesaj" placeholder="Bilgilendirme mesajı yazın" value={text} onChange={(e) => { setText(e.target.value); key.current = null; }} />
      <button className="primary" disabled={busy || !text.trim()}>Gönder</button>
      {err && <p className="err">{err}</p>}
    </form>
  );
}

export default function Conversations({ inbox, onRead }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const { data } = useData(`/conversations?q=${encodeURIComponent(q)}`, 10000);
  return (
    <>
      <h1>Konuşmalar</h1>
      {!inbox && <p className="muted note">Gelen SMS’ler bu hesapta henüz bağlı değil. Burada yalnızca gönderdikleriniz görünür.</p>}
      <div className={`chats card ${open ? 'open' : ''}`}>
        <aside>
          <span className="find"><Icon name="search" /><input aria-label="Ara" placeholder="Ad veya numara ara" value={q} onChange={(e) => setQ(e.target.value)} /></span>
          {data?.map((c) => (
            <button key={c.phone} className={`chat ${open === c.phone ? 'on' : ''}`} onClick={() => setOpen(c.phone)}>
              <Avatar name={c.name} /><b className="ellipsis">{c.name || phone(c.phone)}</b>{c.unread > 0 ? <span className="count">{c.unread}</span> : <span className="muted small">{time(c.created)}</span>}
              <span className="muted small ellipsis">{c.dir === 'out' ? 'Siz: ' : ''}{c.body}</span>
            </button>
          ))}
          {data && !data.length && <p className="muted empty">Henüz mesaj yok.</p>}
        </aside>
        <div className="chatbox">{open ? <Chat key={open} number={open} onRead={onRead} onBack={() => setOpen(null)} /> : <p className="muted center">Soldan bir konuşma seçin.</p>}</div>
      </div>
    </>
  );
}
