import React, { useEffect, useRef, useState } from 'react';
import { api, useData, TYPES, num } from './api';

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

export default function Compose({ me, listId, setListId, onSent }) {
  const lists = useData('/lists').data || [];
  const templates = useData('/templates');
  const [single, setSingle] = useState(false);
  const [to, setTo] = useState('');
  const [type, setType] = useState('');
  const [body, setBody] = useState('');
  const [preview, setPreview] = useState(null);
  const [msg, setMsg] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const key = useRef({ payload: null, id: null });
  const dialog = useRef(null);

  const target = single ? { phone: to } : { listId };
  const ready = type && body.trim() && (single ? to.replace(/\D/g, '').length >= 10 : listId);
  const payload = JSON.stringify({ type, body, ...target });

  useEffect(() => {
    setPreview(null);
    if (!ready) return undefined;
    let live = true;
    const t = setTimeout(() => api('POST', '/preview', JSON.parse(payload)).then(
      (p) => live && (setPreview(p), setMsg(null)), (e) => live && setMsg({ bad: true, text: e.message })), 350);
    return () => { live = false; clearTimeout(t); };
  }, [payload, ready]);
  useEffect(() => { if (confirm) dialog.current?.showModal(); }, [confirm]);

  const send = async () => {
    setBusy(true);
    if (key.current.payload !== payload) key.current = { payload, id: newKey() };
    try {
      await api('POST', '/sends', { ...JSON.parse(payload), clientKey: key.current.id, expected: preview.recipients, expectedSegments: preview.segments });
      onSent();
    } catch (e) {
      // Aynı anahtar korunur: tekrar basılırsa ikinci kez gönderilmez.
      setMsg({ bad: true, text: !e.status || e.status >= 500 ? `${e.message} Gönderim başlamış olabilir: tekrar göndermeden önce Raporlar’ı kontrol edin.` : e.message }); setConfirm(false);
      if (e.status === 409) api('POST', '/preview', JSON.parse(payload)).then(setPreview, () => {});
    } finally { setBusy(false); }
  };
  const saveTemplate = async () => {
    const name = window.prompt('Şablon adı:');
    if (!name) return;
    try { await api('POST', '/templates', { name, body, type }); templates.reload(); setMsg({ text: 'Şablon kaydedildi.' }); } catch (e) { setMsg({ bad: true, text: e.message }); }
  };

  return (
    <>
      <h1>Yeni Gönderim</h1>
      <div className="split">
        <section className="card form">
          <div className="seg" role="group" aria-label="Alıcı">
            <button className={!single ? 'on' : ''} onClick={() => setSingle(false)}>Liste</button>
            <button className={single ? 'on' : ''} onClick={() => setSingle(true)}>Tek numara</button>
          </div>
          {single
            ? <label>Cep numarası<input inputMode="tel" placeholder="05xx xxx xx xx" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            : <label>Liste<select value={listId} onChange={(e) => setListId(e.target.value)}>
              <option value="">{lists.length ? 'Liste seçin' : 'Önce Kişiler’den liste yükleyin'}</option>
              {lists.map((l) => <option key={l.id} value={l.id}>{l.name} ({num(l.count)} kişi)</option>)}
            </select></label>}
          <label>Hazır şablon<select value="" onChange={(e) => {
            const t = (templates.data || []).find((x) => String(x.id) === e.target.value);
            if (t) { setBody(t.body); setType(t.type); }
          }}>
            <option value="">Şablon seçin (isteğe bağlı)</option>
            {(templates.data || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
          <label>Mesaj türü<select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">Tür seçin</option>
            {Object.entries(TYPES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select></label>
          <label>Mesaj<textarea rows="6" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Merhaba {ad}, …" /></label>
          <p className="muted small">{'{ad}'} kişinin adıyla değişir. Yüklediğiniz dosyadaki diğer sütunları da aynı şekilde yazabilirsiniz, örneğin {'{ilçe}'}.</p>
          {type && body.trim() && <button className="link" onClick={saveTemplate}>Şablon olarak kaydet</button>}
        </section>
        <section className="card">
          <h2>Önizleme</h2>
          <div className="bubble out">{preview ? preview.sample : body || 'Mesajınız burada görünecek.'}</div>
          {preview && (
            <dl className="facts">
              <dt>Alıcı</dt><dd>{num(preview.recipients)} kişi</dd>
              {preview.blocked > 0 && <><dt>Engelli, gönderilmeyecek</dt><dd>{num(preview.blocked)}</dd></>}
              <dt>Kişi başı</dt><dd>en çok {preview.max} SMS</dd>
              <dt>Toplam (yaklaşık)</dt><dd><b>{num(preview.segments)} SMS</b></dd>
              <dt>Başlık</dt><dd>{me.header}</dd>
            </dl>
          )}
          {preview?.warnings.map((w) => <p key={w} className="warn">{w}</p>)}
          {msg && <p className={msg.bad ? 'err' : 'okmsg'} role="status">{msg.text}</p>}
          <button className="primary big" disabled={!preview || !preview.recipients} onClick={() => setConfirm(true)}>
            {preview ? `${num(preview.recipients)} kişiye gönder` : 'Gönder'}
          </button>
        </section>
      </div>
      {confirm && preview && (
        <dialog ref={dialog} onClose={() => setConfirm(false)}>
          <h2>{num(preview.recipients)} kişiye gönderilsin mi?</h2>
          <p><b>{preview.label}</b> · {TYPES[type]} · yaklaşık {num(preview.segments)} SMS</p>
          <div className="bubble out">{preview.sample}</div>
          {preview.warnings.map((w) => <p key={w} className="warn">{w}</p>)}
          <p className="muted">{me.mode === 'test' ? 'Test modu: gerçek SMS gitmez.' : 'Gönderilen SMS geri alınamaz ve bakiyenizden düşer.'}</p>
          <div className="row end">
            <button autoFocus onClick={() => setConfirm(false)}>Vazgeç</button>
            <button className="primary" disabled={busy} onClick={send}>{busy ? 'Gönderiliyor…' : 'Evet, gönder'}</button>
          </div>
        </dialog>
      )}
    </>
  );
}
