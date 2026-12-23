import React, { useEffect, useState } from 'react';
import { api, useData, phone, num } from './api';
import { Icon, Avatar } from './icons';

// Meta reklam dosyalarındaki teknik sütunlar kayıtlı kalır, listede gösterilmez.
const TECHNICAL = /^(id|created_time|(ad|adset|campaign|form)_(id|name)|is_organic|platform|lead_status)$/i;

export default function Contacts({ onSend }) {
  const lists = useData('/lists');
  const [list, setList] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const people = useData(`/contacts?list=${list}&q=${encodeURIComponent(q)}&page=${page}`);
  const [name, setName] = useState('');
  const [replace, setReplace] = useState(false);
  const lastPage = people.data ? Math.max(0, Math.ceil(people.data.total / 50) - 1) : null;
  useEffect(() => { if (lastPage !== null && page > lastPage) setPage(lastPage); }, [lastPage, page]);
  const [file, setFile] = useState(null);
  const [one, setOne] = useState({ name: '', phone: '' });
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [pane, setPane] = useState(null);
  const [drag, setDrag] = useState(false);
  const reload = () => { lists.reload(); people.reload(); };
  const run = async (fn) => { setErr(''); setBusy(true); try { await fn(); reload(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const pickList = (id) => { setList(String(id)); setPage(0); };

  const upload = (e) => {
    e.preventDefault(); const form = e.target;
    setPane('file');
    run(async () => { setResult(null); setResult(await api('POST', `/import?list=${encodeURIComponent(name.trim())}${exists && replace ? '&replace=1' : ''}`, file)); setFile(null); setReplace(false); form.reset(); });
  };
  const current = (lists.data || []).find((l) => String(l.id) === list);
  const exists = (lists.data || []).some((l) => l.name === name.trim());
  const d = people.data;
  const show = pane || (d && !d.total && !q && !list ? 'file' : null);
  const toggle = (p) => { setPane(show === p ? null : p); setErr(''); setResult(null); };
  const uploaded = result && (lists.data || []).find((l) => l.name === result.list);
  return (
    <>
      <div className="head"><h1>Kişiler</h1>
        <button aria-expanded={show === 'one'} onClick={() => toggle('one')}><Icon name="add" />Kişi ekle</button>
        <button className="primary" aria-expanded={show === 'file'} onClick={() => toggle('file')}><Icon name="upload" />Dosya yükle</button></div>
      {show === 'file' && (
        <form className="card form" onSubmit={upload}>
          <div className="upload">
            <label className={`drop ${drag ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) setFile(f); }}>
              <Icon name="upload" /><b>{file ? file.name : 'Excel veya CSV dosyası seçin'}</b>
              <span className="muted small">{file ? 'Değiştirmek için tıklayın' : 'Tıklayın ya da dosyayı buraya bırakın'}</span>
              <input required={!file} type="file" aria-label="Excel (.xlsx) veya CSV" accept=".xlsx,.csv,.txt" onChange={(e) => e.target.files[0] && setFile(e.target.files[0])} /></label>
            <div className="form">
              <label>Liste adı<input required pattern=".*\S.*" title="Listeye bir ad yazın" value={name} onChange={(e) => setName(e.target.value)} placeholder="Örn. Biga ilgilenenler" list="lists" /></label>
              <datalist id="lists">{(lists.data || []).map((l) => <option key={l.id} value={l.name} />)}</datalist>
              {exists && <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Bu listedeki eski kişileri çıkar, yalnızca bu dosya kalsın</label>}
              <button className="primary" disabled={busy}>{busy ? 'Yükleniyor…' : 'Yükle'}</button>
            </div>
          </div>
          {result && (
            <div role="status">
              <div className="okmsg row wrap"><span>{num(result.total)} kişi yüklendi: {num(result.added)} yeni, {num(result.updated)} zaten kayıtlıydı. “{result.list}” listesinde şu an {num(result.size)} kişi var.</span>
                {uploaded && <button type="button" className="link push" onClick={() => { pickList(uploaded.id); setPane(null); setResult(null); }}>Listeyi göster</button>}</div>
              {result.noName > 0 && <p className="warn">{num(result.noName)} kişinin adı bulunamadı. Dosyada “Ad Soyad” başlıklı bir sütun olmalı.</p>}
              {result.duplicates > 0 && <p className="muted">{num(result.duplicates)} tekrar eden satır atlandı.</p>}
              {result.invalidCount > 0 && <details><summary>{num(result.invalidCount)} satırda geçerli cep numarası yok</summary>
                <ul>{result.invalid.map((i) => <li key={i.row}>Satır {i.row}: {i.value}</li>)}</ul></details>}
            </div>
          )}
        </form>
      )}
      {show === 'one' && (
        <form className="card trio" onSubmit={(e) => { e.preventDefault(); run(async () => { await api('POST', '/contacts', { ...one, list: current?.name }); setOne({ name: '', phone: '' }); }); }}>
          <label>Ad soyad<input autoFocus value={one.name} onChange={(e) => setOne({ ...one, name: e.target.value })} /></label>
          <label>Cep numarası<input required inputMode="tel" value={one.phone} onChange={(e) => setOne({ ...one, phone: e.target.value })} placeholder="05xx xxx xx xx" /></label>
          <button className="primary" disabled={busy}>{current ? `“${current.name}” listesine ekle` : 'Ekle'}</button>
        </form>
      )}
      {err && <p className="err" role="alert">{err}</p>}
      <section className="card">
        <div className="row wrap">
          <select aria-label="Liste" value={list} onChange={(e) => pickList(e.target.value)}>
            <option value="">Tüm kişiler</option>
            {(lists.data || []).map((l) => <option key={l.id} value={l.id}>{l.name} ({num(l.count)})</option>)}
          </select>
          <span className="find"><Icon name="search" /><input aria-label="Ara" placeholder="Ad veya numara ara" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></span>
          {d && <span className="muted nowrap">{num(d.total)} kişi</span>}
          {current && <>
            <button className="primary push" onClick={() => onSend(current.id)}>Bu listeye SMS gönder</button>
            <button className="link danger" onClick={() => window.confirm(`“${current.name}” listesi silinsin mi? Kişiler silinmez.`) && run(async () => { await api('DELETE', `/lists/${current.id}`); pickList(''); })}>Listeyi sil</button>
          </>}
        </div>
        {d && (d.rows.length ? (
          <div className="scroll"><table className="people">
            <thead><tr><th>Ad</th><th>Telefon</th><th>Diğer bilgiler</th><th /></tr></thead>
            <tbody>{d.rows.map((c) => (
              <tr key={c.id}>
                <td><div className="person"><Avatar name={c.name} /><b>{c.name || <span className="muted">(ad yok)</span>}</b></div></td><td className="nowrap">{phone(c.phone)}</td>
                <td className="muted">{c.blocked ? <span className="tag failed">Engelli: {c.blocked}</span> : <div className="extra">{Object.entries(c.extra).filter(([k, v]) => v && !TECHNICAL.test(k)).map(([k, v]) => <span key={k}><small>{k.replace(/_+/g, ' ').trim()}</small>{v}</span>)}</div>}</td>
                <td className="nowrap right">
                  <button className="link" onClick={() => run(() => api('POST', '/blocked', { phone: c.phone, blocked: !c.blocked }))}>{c.blocked ? 'Engeli kaldır' : 'Engelle'}</button>
                  <button className="link danger" onClick={() => window.confirm(`${c.name || phone(c.phone)} silinsin mi?`) && run(() => api('DELETE', `/contacts/${c.id}`))}>Sil</button>
                </td>
              </tr>))}</tbody>
          </table></div>
        ) : <p className="muted empty">{q ? 'Aramanıza uyan kişi yok.' : 'Bu listede kişi yok. Dosya yükle düğmesiyle Excel veya CSV ekleyin.'}</p>)}
        {d && d.total > 50 && <div className="row"><button disabled={!page} onClick={() => setPage(page - 1)}>Önceki</button>
          <span className="muted">{num(page * 50 + 1)}–{num(Math.min(d.total, page * 50 + 50))} / {num(d.total)}</span>
          <button disabled={(page + 1) * 50 >= d.total} onClick={() => setPage(page + 1)}>Sonraki</button></div>}
      </section>
    </>
  );
}
