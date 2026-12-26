import React, { useState } from 'react';
import { api, useData, TYPES } from './api';

export default function Settings({ me, onSaved }) {
  const admin = me.user.role === 'admin';
  const templates = useData('/templates');
  const users = useData(admin ? '/users' : null);
  const [footer, setFooter] = useState(me.footer);
  const [u, setU] = useState({ name: '', username: '', password: '', role: 'user' });
  const [pw, setPw] = useState({ current: '', password: '' });
  const [msg, setMsg] = useState(null);
  const run = async (fn, text) => { try { await fn(); setMsg({ text }); } catch (e) { setMsg({ bad: true, text: e.message }); } };
  const field = (k) => ({ value: u[k], onChange: (e) => setU({ ...u, [k]: e.target.value }) });
  return (
    <>
      <h1>Ayarlar</h1>
      {msg && <p className={msg.bad ? 'err' : 'okmsg'} role="status">{msg.text}</p>}
      {me.types.includes('campaign') && <section className="card setting">
        <header><h2>Kampanya alt metni</h2><p className="muted small">Kampanya mesajlarının sonuna eklenir. Firma bilginizi, MERSİS numaranızı ve ret (çıkış) yolunu yazın.</p></header><div>
        <textarea rows="2" aria-label="Kampanya alt metni" disabled={!admin} value={footer} onChange={(e) => setFooter(e.target.value)} />
        {admin && <button className="primary" onClick={() => run(async () => { await api('PUT', '/footer', { footer }); onSaved(); }, 'Alt metin kaydedildi.')}>Kaydet</button>}
      </div></section>}
      <section className="card setting">
        <header><h2>Şablonlar</h2><p className="muted small">Yeni Gönderim ekranındaki “Şablon olarak kaydet” ile eklenir.</p></header><div>
        {(templates.data || []).map((t) => <div className="line" key={t.id}><div><b>{t.name}</b> <span className="muted small">{TYPES[t.type]}</span><p className="body">{t.body}</p></div>
          <button className="link danger" onClick={() => window.confirm(`“${t.name}” silinsin mi?`) && run(async () => { await api('DELETE', `/templates/${t.id}`); templates.reload(); }, 'Şablon silindi.')}>Sil</button></div>)}
      </div></section>
      <section className="card setting">
        <header><h2>Şifremi değiştir</h2><p className="muted small">En az 10 karakter olmalı.</p></header><div>
        <form className="grid" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('POST', '/password', pw); setPw({ current: '', password: '' }); }, 'Şifreniz değişti.'); }}>
          <label>Mevcut şifre<input required type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
          <label>Yeni şifre<input required minLength="10" type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} /></label>
          <button>Şifreyi değiştir</button>
        </form>
      </div></section>
      {admin && <section className="card setting">
        <header><h2>Kullanıcılar</h2><p className="muted small">Ekibinizden panele girebilecek kişiler.</p></header><div>
        {(users.data || []).map((x) => <div className="line" key={x.id}><div><b>{x.name}</b> <span className="muted">{x.username}{x.role === 'admin' && ' · yönetici'}{!x.active && ' · kapalı'}</span></div>
          {x.id !== me.user.id && <button className="link" onClick={() => run(async () => { await api('PUT', `/users/${x.id}/active`, { active: !x.active }); users.reload(); }, 'Kullanıcı güncellendi.')}>{x.active ? 'Hesabı kapat' : 'Hesabı aç'}</button>}
          {x.id !== me.user.id && <button className="link" onClick={() => { const password = window.prompt(`${x.name} için yeni şifre (en az 10 karakter):`); if (password) run(() => api('PUT', `/users/${x.id}/password`, { password }), 'Şifre değiştirildi.'); }}>Şifre ver</button>}</div>)}
        <form className="grid" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('POST', '/users', u); setU({ name: '', username: '', password: '', role: 'user' }); users.reload(); }, 'Kullanıcı eklendi.'); }}>
          <label>Ad soyad<input required {...field('name')} /></label>
          <label>Kullanıcı adı<input required autoComplete="off" {...field('username')} /></label>
          <label>Şifre (en az 10 karakter)<input required minLength="10" type="password" autoComplete="new-password" {...field('password')} /></label>
          <label>Yetki<select {...field('role')}><option value="user">Ekip</option><option value="admin">Yönetici</option></select></label>
          <button className="primary">Kullanıcı ekle</button>
        </form>
      </div></section>}
    </>
  );
}
