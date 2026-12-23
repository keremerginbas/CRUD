import React, { useState } from 'react';
import { useData, phone, time, num, STATUS, TYPES } from './api';

function Detail({ id }) {
  const { data } = useData(`/sends/${id}`, 10000);
  if (!data) return <p className="muted">Yükleniyor…</p>;
  return (
    <div className="scroll"><table>
      <thead><tr><th>Ad</th><th>Telefon</th><th>Durum</th></tr></thead>
      <tbody>{data.map((m) => <tr key={m.id}><td>{m.name}</td><td className="nowrap">{phone(m.phone)}</td>
        <td><span className={`tag ${m.status}`}>{STATUS[m.status]}</span> <span className="muted">{m.error}</span></td></tr>)}</tbody>
    </table>{data.length === 500 && <p className="muted">İlk 500 kayıt gösteriliyor, iletilmeyenler başta.</p>}</div>
  );
}

export default function Reports() {
  const { data } = useData('/sends', 5000);
  const [open, setOpen] = useState(null);
  return (
    <>
      <h1>Raporlar</h1>
      {data && !data.length && <p className="card muted">Henüz gönderim yok.</p>}
      {data?.map((s) => (
        <section key={s.id} className="card report">
          <div className="row wrap"><b>{s.label}</b><span className="muted">{TYPES[s.type]} · {time(s.created)} · {s.user}</span>
            <button className="link push" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? 'Kapat' : 'Kişileri göster'}</button></div>
          <p className="body">{s.body}</p>
          <div className="row wrap">
            <span>{num(s.total)} kişi</span>
            <span className="tag delivered">{num(s.delivered)} iletildi</span>
            {s.waiting > 0 && <span className="tag">{num(s.waiting)} bekliyor</span>}
            {s.failed > 0 && <span className="tag failed">{num(s.failed)} iletilmedi</span>}
            {s.unknown > 0 && <span className="tag unknown">{num(s.unknown)} belirsiz: Netgsm panelinden kontrol edin</span>}
          </div>
          {open === s.id && <Detail id={s.id} />}
        </section>
      ))}
    </>
  );
}
