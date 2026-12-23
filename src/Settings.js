import React, { useState } from 'react';
import { api, useData, TYPES } from './api';

export default function Settings({ me, onSaved }) {
  const admin = me.user.role === 'admin';
  const templates = useData('/templates');
  const users = useData(admin ? '/users' : null);
  const [footer, setFooter] = useState(me.footer);
  const [u, setU] = useState({ name: '', username: '', password: '', role: 'user' });
  const [msg, setMsg] = useState(null);
  const run = async (fn, text) => { try { await fn(); setMsg({ text }); } catch (e) { setMsg({ bad: true, text: e.message }); } };
  const field = (k) => ({ value: u[k], onChange: (e) => setU({ ...u, [k]: e.target.value }) });
  return (
    <>
      <h1>Ayarlar</h1>
      {msg && <p className={msg.bad ? 'err' : 'okmsg'} role="status">{msg.text}</p>}
      <section className="card">
        <h2>Kampanya alt metni</h2>
        <p className="muted">Kampanya mesajlarının sonuna eklenir. Firma bilginizi, MERSİS numaranızı ve ret (çıkış) yolunu yazın.</p>
        <textarea rows="2" aria-label="Kampanya alt metni" disabled={!admin} value={footer} onChange={(e) => setFooter(e.target.value)} />
        {admin && <button className="primary" onClick={() => run(async () => { await api('PUT', '/footer', { footer }); onSaved(); }, 'Alt metin kaydedildi.')}>Kaydet</button>}
      </section>
      <section className="card">
        <h2>Şablonlar</h2>
        {(templates.data || []).map((t) => <div className="line" key={t.id}><div><b>{t.name}</b> <span className="muted small">{TYPES[t.type]}</span><p className="body">{t.body}</p></div>
          <button className="link danger" onClick={() => window.confirm(`“${t.name}” silinsin mi?`) && run(async () => { await api('DELETE', `/templates/${t.id}`); templates.reload(); }, 'Şablon silindi.')}>Sil</button></div>)}
      </section>
      {admin && <section className="card">
        <h2>Kullanıcılar</h2>
        {(users.data || []).map((x) => <div className="line" key={x.id}><div><b>{x.name}</b> <span className="muted">{x.username}{x.role === 'admin' && ' · yönetici'}{!x.active && ' · kapalı'}</span></div>
          {x.id !== me.user.id && <button className="link" onClick={() => run(async () => { await api('PUT', `/users/${x.id}/active`, { active: !x.active }); users.reload(); }, 'Kullanıcı güncellendi.')}>{x.active ? 'Hesabı kapat' : 'Hesabı aç'}</button>}</div>)}
        <form className="grid" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('POST', '/users', u); setU({ name: '', username: '', password: '', role: 'user' }); users.reload(); }, 'Kullanıcı eklendi.'); }}>
          <label>Ad soyad<input required {...field('name')} /></label>
          <label>Kullanıcı adı<input required autoComplete="off" {...field('username')} /></label>
          <label>Şifre (en az 10 karakter)<input required minLength="10" type="password" autoComplete="new-password" {...field('password')} /></label>
          <label>Yetki<select {...field('role')}><option value="user">Ekip</option><option value="admin">Yönetici</option></select></label>
          <button className="primary">Kullanıcı ekle</button>
        </form>
      </section>}
    </>
  );
}
