import React, { useState } from 'react';
import { useData, phone, time, num, STATUS, TYPES } from './api';
import { Icon, Avatar } from './icons';

function Detail({ id }) {
  const { data } = useData(`/sends/${id}`, 10000);
  if (!data) return <p className="muted">Yükleniyor…</p>;
  return (
    <div className="scroll"><table>
      <thead><tr><th>Ad</th><th>Telefon</th><th>Durum</th></tr></thead>
      <tbody>{data.map((m) => <tr key={m.id}><td><div className="person"><Avatar name={m.name} />{m.name || <span className="muted">(ad yok)</span>}</div></td><td className="nowrap">{phone(m.phone)}</td>
        <td><span className={`tag ${m.status}`}>{STATUS[m.status]}</span> <span className="muted">{m.error}</span></td></tr>)}</tbody>
    </table>{data.length === 500 && <p className="muted">İlk 500 kayıt gösteriliyor, iletilmeyenler başta.</p>}</div>
  );
}

export default function Reports({ provider }) {
  const { data } = useData('/sends', 5000);
  const [open, setOpen] = useState(null);
  return (
    <>
      <h1>Raporlar</h1>
      {data && !data.length && <p className="card muted">Henüz gönderim yok. İlk SMS’inizi Yeni Gönderim’den gönderin.</p>}
      {data?.map((s) => (
        <section key={s.id} className="card report">
          <div className="report-top">
            <div><h2>{/^\d+$/.test(s.label) ? phone(s.label) : s.label}</h2><p className="muted small">{TYPES[s.type]}, {time(s.created)}, {s.user}</p></div>
            <p className="rate"><b>%{s.total ? Math.floor(((s.delivered + s.accepted) / s.total) * 100) : 0}</b><span className="muted small">{s.accepted ? 'gönderildi' : 'iletildi'}</span></p>
          </div>
          <p className="body">{s.body}</p>
          <div className="bar" role="img" aria-label={`${s.total} kişiden ${s.delivered} iletildi${s.accepted ? `, ${s.accepted} gönderildi` : ''}`}>
            {['delivered', 'accepted', 'waiting', 'unknown', 'failed'].map((k) => s[k] > 0 && <i key={k} className={k} style={{ flexGrow: s[k] }} />)}</div>
          <div className="row wrap legend">
            <span>{num(s.total)} kişi</span>
            {(s.delivered > 0 || !s.accepted) && <span className="key delivered">{num(s.delivered)} iletildi</span>}
            {s.accepted > 0 && <span className="key accepted">{num(s.accepted)} gönderildi, iletim raporu yok</span>}
            {s.waiting > 0 && <span className="key waiting">{num(s.waiting)} bekliyor</span>}
            {s.failed > 0 && <span className="key failed">{num(s.failed)} iletilmedi</span>}
            {s.unknown > 0 && <span className="key unknown">{num(s.unknown)} belirsiz: {provider} panelinden kontrol edin</span>}
            <button className="link push" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? 'Kapat' : 'Kişileri göster'}<Icon name="chevron" /></button>
          </div>
          {open === s.id && <Detail id={s.id} />}
        </section>
      ))}
    </>
  );
}
