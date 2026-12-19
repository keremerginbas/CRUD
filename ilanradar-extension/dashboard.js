/* İlanRadar — kontrol paneli */
(() => {
  'use strict';
  const P = globalThis.IRParse, DB = globalThis.IRDB, S = globalThis.IRSources, X = globalThis.IRExport;
  const $ = id => document.getElementById(id);
  const DEFAULT_URLS = [
    'https://www.ilan.gov.tr/ilan/kategori/49/konkordato-ve-muhlet-iik-288inci-md?currentPage=0',
    'https://www.konkordatotakip.com/',
  ];
  const SETTINGS_KEY = 'ir.settings';
  const PAGE = 300;

  let records = [];
  let filtered = [];
  let shown = PAGE;
  let runner = null;
  let job = null;

  /* ---------------- yardımcılar ---------------- */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const todayISO = () => { const d = new Date(Date.now() + 3 * 3600e3); return d.toISOString().slice(0, 10); };
  const daysAgo = n => { const d = new Date(Date.now() + 3 * 3600e3 - n * 86400e3); return d.toISOString().slice(0, 10); };
  const safeUrl = u => { try { const x = new URL(u); return /^https:$/.test(x.protocol) ? x.href : ''; } catch (_) { return ''; } };

  function log(msg, level = 'info') {
    const li = document.createElement('li');
    li.className = level;
    li.textContent = `${new Date().toLocaleTimeString('tr-TR')} — ${msg}`;
    $('log').appendChild(li);
    while ($('log').children.length > 400) $('log').firstChild.remove();
    $('log').scrollTop = $('log').scrollHeight;
    if (level === 'error' || level === 'warn') $('log').parentElement.open = true;
  }

  function setStatus(text) { $('status').textContent = text || ''; }

  function setRunning(running) {
    $('startBtn').disabled = running; $('resumeBtn').disabled = running; $('stopBtn').disabled = !running; $('researchBtn').disabled = running;
    $('urls').disabled = running;
  }

  /* ---------------- ayarlar ---------------- */
  async function loadSettings() {
    const s = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY] || {};
    const params = new URLSearchParams(location.search);
    $('urls').value = params.get('url') || s.urls || DEFAULT_URLS.join('\n');
    $('fromDate').value = s.fromDate ?? daysAgo(30);
    $('toDate').value = s.toDate || '';
    $('limit').value = s.limit ?? 200;
    $('delay').value = s.delay ?? 800;
    $('skipExisting').checked = s.skipExisting ?? true;
    $('research').checked = s.research ?? true;
    $('engine').value = s.engine || 'google';
    $('maxPages').value = s.maxPages ?? 4;
    $('researchDelay').value = s.researchDelay ?? 6;
  }
  function readOptions() {
    const limit = Math.max(0, parseInt($('limit').value, 10) || 0);
    const delayMs = Math.max(300, parseInt($('delay').value, 10) || 800);
    const fromDate = $('fromDate').value || '';
    const toDate = $('toDate').value || '';
    if (fromDate && toDate && fromDate > toDate) throw new Error('Başlangıç tarihi bitiş tarihinden sonra olamaz.');
    return {limit, delayMs, fromDate, toDate, skipExisting: $('skipExisting').checked, ...researchOptions()};
  }
  function researchOptions() {
    return {
      research: $('research').checked,
      engine: $('engine').value,
      maxPages: Math.min(10, Math.max(0, parseInt($('maxPages').value, 10) || 0)),
      researchDelayMs: Math.max(3000, (parseFloat($('researchDelay').value) || 6) * 1000),
      maxCompaniesPerNotice: 2,
    };
  }
  /** Web sitelerini okuma izni: tıklama anında istenmeli. */
  async function askSitePermission() {
    try { return await chrome.permissions.request({origins: ['https://*/*', 'http://*/*']}); }
    catch (_) { return false; }
  }
  async function saveSettings() {
    await chrome.storage.local.set({[SETTINGS_KEY]: {
      urls: $('urls').value, fromDate: $('fromDate').value, toDate: $('toDate').value,
      limit: $('limit').value, delay: $('delay').value, skipExisting: $('skipExisting').checked,
      research: $('research').checked, engine: $('engine').value, maxPages: $('maxPages').value, researchDelay: $('researchDelay').value,
    }});
  }

  /* ---------------- tarama ---------------- */
  function renderProgress() {
    const box = $('progress');
    box.innerHTML = '';
    if (!job) return;
    for (const t of job.targets) {
      const s = t.state;
      const div = document.createElement('div');
      div.className = 't' + (s.error ? ' err' : s.done ? ' done' : '');
      const site = t.site === 'ilangov' ? 'ilan.gov.tr' : t.site === 'kt' ? 'konkordatotakip.com' : 'Telefon araştırması';
      const parts = [];
      if (t.site === 'research') {
        parts.push(`${s.cursor || 0}/${s.total ?? '?'} kayıt`, `${s.saved} kayıtta firma telefonu bulundu`);
        if (s.skipped) parts.push(`${s.skipped} kayıtta bulunamadı`);
      } else {
        parts.push(`${s.saved} yeni kayıt`);
        if (s.skipped) parts.push(`${s.skipped} önceden kayıtlı`);
        if (s.total != null) parts.push(`kaynakta ${s.total}`);
      }
      if (s.ignored) parts.push(`${s.ignored} ilan dışı yazı atlandı`);
      if (s.errors) parts.push(`${s.errors} hata`);
      parts.push(s.error ? `hata: ${s.error}` : s.done ? 'bitti' : job.status === 'running' ? 'çalışıyor…' : 'bekliyor');
      div.innerHTML = `<b>${esc(site)}</b><span>${esc(t.url)}</span><span class="s">${esc(parts.join(' · '))}</span>`;
      box.appendChild(div);
    }
  }

  async function startJob(resume, prepared) {
    try {
      if (prepared) job = prepared;
      else if (!resume) {
        const urls = $('urls').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        if (!urls.length) throw new Error('En az bir bağlantı girin.');
        const opts = readOptions();
        await saveSettings();
        job = S.newJob(urls, opts);
      }
      if (!job) return;
      setRunning(true); $('resumeBtn').hidden = true;
      setStatus('Tarama sürüyor…');
      log(resume ? 'Tarama kaldığı yerden sürdürülüyor.' : 'Tarama başladı.');
      runner = S.createRunner(job, {
        log,
        status: setStatus,
        onRecord: rec => { upsertLocal(rec); scheduleRender(); },
        onProgress: () => renderProgress(),
      });
      await runner.run();
      const saved = job.targets.filter(t => t.site !== 'research').reduce((a, t) => a + t.state.saved, 0);
      const rs = job.targets.find(t => t.site === 'research');
      const rsText = rs ? ` Firma telefonu bulunan: ${rs.state.saved}.` : '';
      setStatus((job.status === 'done' ? `Tamamlandı: ${saved} yeni kayıt.` : `Durduruldu: ${saved} yeni kayıt.`) + rsText);
      if (job.status === 'done') log(`Tarama tamamlandı. Toplam ${saved} yeni kayıt.${rsText}`, 'ok');
    } catch (e) {
      log(e.message || String(e), 'error');
      setStatus(e.message || 'Hata');
    } finally {
      runner = null;
      setRunning(false);
      $('resumeBtn').hidden = !(job && job.status === 'stopped');
      renderProgress();
      await refreshRecords();
    }
  }

  /* ---------------- kayıtlar ---------------- */
  function upsertLocal(rec) {
    const i = records.findIndex(r => r.key === rec.key);
    if (i >= 0) records[i] = rec; else records.push(rec);
  }

  let renderTimer = null;
  function scheduleRender() {
    if (renderTimer) return;
    renderTimer = setTimeout(() => { renderTimer = null; applyFilters(false); }, 400);
  }

  async function refreshRecords() {
    records = await DB.all();
    applyFilters(true);
  }

  function fillProvinces() {
    const sel = $('fProvince');
    const cur = sel.value;
    const provs = [...new Set(records.map(r => r.province).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
    sel.innerHTML = '<option value="">Tüm iller</option>' + provs.map(p => `<option>${esc(p)}</option>`).join('');
    sel.value = provs.includes(cur) ? cur : '';
  }

  function applyFilters(resetPaging) {
    const q = P.fold($('q').value.trim());
    const src = $('fSource').value, prov = $('fProvince').value, from = $('fFrom').value;
    const onlyCompany = $('fCompany').checked, phoneMode = $('fPhone').value;
    filtered = records.filter(r => {
      if (src && r.source !== src) return false;
      if (prov && r.province !== prov) return false;
      if (from && (r.date || '') < from) return false;
      if (onlyCompany && r.kind !== 'Firma') return false;
      const web = (r.webPhones || []).length > 0;
      if (phoneMode === 'web' && !web) return false;
      if (phoneMode === 'any' && !web && !(r.phones && r.phones.length)) return false;
      if (phoneMode === 'noweb' && (web || !r.research)) return false;
      if (phoneMode === 'todo' && (r.research || r.kind !== 'Firma')) return false;
      if (q) {
        const hay = P.fold([r.company, ...(r.companies || []), r.province, r.district, r.caseNo, r.authority,
          ...[...(r.phones || []), ...(r.webPhones || [])].map(p => p.phone + ' ' + p.phone.replace(/\s/g, '') + ' ' + (p.context || '')), ...(r.taxIds || [])].join(' '));
        if (!q.split(/\s+/).every(w => hay.includes(w))) return false;
      }
      return true;
    }).sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.company.localeCompare(b.company, 'tr'));
    if (resetPaging) shown = PAGE;
    fillProvinces();
    renderTotals();
    renderTable();
  }

  function renderTotals() {
    const ig = records.filter(r => r.source === 'ilan.gov.tr').length;
    const kt = records.length - ig;
    const withWeb = records.filter(r => (r.webPhones || []).length).length;
    const researched = records.filter(r => r.research).length;
    $('totals').innerHTML = `<span>Toplam: <b>${records.length}</b></span><span>ilan.gov.tr: ${ig}</span><span>konkordatotakip: ${kt}</span><span>Firma telefonu bulunan: <b>${withWeb}</b> / ${researched} araştırıldı</span>`;
  }

  const RS_TEXT = {not_found: 'web: bulunamadı', error: 'web: hata', skipped: 'web: ayırt edici ad yok'};
  function phoneChips(r) {
    const web = (r.webPhones || []).map(p => `<span class="phone Web ${esc(p.score)}" title="${esc(`Firma telefonu (web, güven: ${p.score}) — ${p.company || ''}\nKaynak: ${(p.sources || []).map(x => x.url).join('\n')}`)}">☎ ${esc(p.phone)}</span>`);
    const own = (r.phones || []).map(p => `<span class="phone ${esc(p.role)}" title="${esc('İlandaki numara — ' + p.role + (p.context ? ': ' + p.context : ''))}">${esc(p.phone)}</span>`);
    const status = r.research ? RS_TEXT[r.research.status] : r.kind === 'Firma' ? 'web: araştırılmadı' : '';
    return [...web, ...own].join(' ') + (status ? `<span class="rs">${esc(status)}</span>` : '') || '<span class="more">—</span>';
  }

  function renderTable() {
    const body = $('rows');
    $('count').textContent = `${filtered.length} kayıt listeleniyor${filtered.length > shown ? ` (ilk ${shown} gösteriliyor)` : ''}. Satıra tıklayınca ayrıntı açılır.`;
    if (!filtered.length) {
      body.innerHTML = `<tr><td colspan="5" class="empty">${records.length ? 'Süzgeçlere uyan kayıt yok.' : 'Henüz kayıt yok. Yukarıdan taramayı başlatın.'}</td></tr>`;
      $('moreBtn').hidden = true; return;
    }
    const html = [];
    for (const r of filtered.slice(0, shown)) {
      const others = (r.companies || []).filter(c => c !== r.company);
      html.push(`<tr class="main" data-key="${esc(r.key)}" tabindex="0">
        <td class="date">${esc(P.displayDate(r.date))}</td>
        <td class="firm"><b>${esc(r.company || '(ad bulunamadı)')}</b><span class="kind">${esc(r.kind || '')}</span>${others.length ? `<div class="more">+ ${esc(others.slice(0, 3).join(' · '))}${others.length > 3 ? ' …' : ''}</div>` : ''}</td>
        <td>${esc(r.province || '—')}${r.district ? ' / ' + esc(r.district) : ''}</td>
        <td>${phoneChips(r)}</td>
        <td class="src">${safeUrl(r.url) ? `<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">${esc(r.source)}</a>` : esc(r.source)}</td>
      </tr>`);
    }
    body.innerHTML = html.join('');
    $('moreBtn').hidden = filtered.length <= shown;
  }

  function detailHtml(r) {
    const row = (k, v) => v ? `<dt>${esc(k)}</dt><dd>${v}</dd>` : '';
    const phones = (r.phones || []).map(p => `<div><span class="phone ${esc(p.role)}">${esc(p.phone)}</span> <b>${esc(p.role)}</b>${p.context ? ' — ' + esc(p.context) : ''}</div>`).join('');
    const web = (r.webPhones || []).map(p => `<div><span class="phone Web ${esc(p.score)}">☎ ${esc(p.phone)}</span> <b>güven: ${esc(p.score)}</b> — ${esc(p.company || '')}
      ${(p.sources || []).map(x => `<div class="web-src">${esc(x.kind || '')}: ${safeUrl(x.url) ? `<a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${esc(x.title || x.url)}</a>` : esc(x.title)}${x.evidence ? ` <q>${esc(x.evidence)}</q>` : ''}</div>`).join('')}</div>`).join('');
    const rsLine = r.research ? `${RS_TEXT[r.research.status] || 'web: bulundu'} (${new Date(r.research.at).toLocaleString('tr-TR')})` : 'Henüz araştırılmadı';
    return `<dl class="detail-grid">
      ${row('Firmalar / kişiler', esc((r.companies || []).join(' | ')))}
      ${row('İl / İlçe', esc([r.province, r.district].filter(Boolean).join(' / ')))}
      ${row('İlan tarihi', esc(P.displayDate(r.date)))}
      ${row('Firma telefonu (web)', (web || esc(rsLine)) + `<div><button type="button" class="small" data-research="${esc(r.key)}">${r.research ? 'Yeniden araştır' : 'Şimdi araştır'}</button></div>`)}
      ${row('İlandaki telefonlar', phones || '—')}
      ${row('E-posta', esc((r.emails || []).join(', ')))}
      ${row('Vergi no', esc((r.taxIds || []).join(', ')))}
      ${row('Esas no', esc(r.caseNo))}
      ${row('Mahkeme / ilan sahibi', esc(r.authority))}
      ${row('Karar / başlık', esc(r.decision || r.title))}
      ${row('Ticaret sicil', esc(r.registry))}
      ${row('İlan no', esc(r.adNo || r.id))}
    </dl><div class="detail-text">${esc(r.text || '')}</div>`;
  }

  function toggleDetail(tr) {
    const next = tr.nextElementSibling;
    if (next && next.classList.contains('detail')) { next.remove(); return; }
    const r = filtered.find(x => x.key === tr.dataset.key);
    if (!r) return;
    const d = document.createElement('tr');
    d.className = 'detail';
    d.innerHTML = `<td colspan="5">${detailHtml(r)}</td>`;
    tr.after(d);
  }

  function stamp() { return new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, ''); }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /* ---------------- olaylar ---------------- */
  $('startBtn').addEventListener('click', async () => {
    if ($('research').checked) await askSitePermission();
    startJob(false);
  });
  $('researchBtn').addEventListener('click', async () => {
    if (runner) { setStatus('Önce çalışan taramayı durdurun.'); return; }
    const keys = filtered.filter(r => r.kind === 'Firma' && !r.research).map(r => r.key);
    if (!keys.length) { setStatus('Listede araştırılmamış firma kaydı yok. (Süzgeçleri kontrol edin.)'); return; }
    await askSitePermission();
    await saveSettings();
    startJob(false, S.newResearchJob(keys, {...researchOptions(), skipExisting: false}));
  });
  $('resumeBtn').addEventListener('click', () => startJob(true));
  $('stopBtn').addEventListener('click', () => { if (runner) { runner.stop(); setStatus('Durduruluyor…'); } });
  ['q', 'fSource', 'fProvince', 'fFrom', 'fCompany', 'fPhone'].forEach(id => $(id).addEventListener(id === 'q' ? 'input' : 'change', () => applyFilters(true)));
  $('moreBtn').addEventListener('click', () => { shown += PAGE; renderTable(); });
  $('rows').addEventListener('click', async e => {
    if (e.target.closest('a')) return;
    const rb = e.target.closest('button[data-research]');
    if (rb) {
      if (runner) { setStatus('Önce çalışan taramayı durdurun.'); return; }
      await askSitePermission();
      startJob(false, S.newResearchJob([rb.dataset.research], {...researchOptions(), skipExisting: false}, true));
      return;
    }
    const tr = e.target.closest('tr.main'); if (tr) toggleDetail(tr);
  });
  $('rows').addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const tr = e.target.closest('tr.main'); if (tr) { e.preventDefault(); toggleDetail(tr); }
  });
  $('xlsxBtn').addEventListener('click', () => {
    if (!filtered.length) { setStatus('Dışa aktarılacak kayıt yok.'); return; }
    try { X.toXlsx(filtered, `ilanradar_${stamp()}.xlsx`); }
    catch (e) { log(`Excel oluşturulamadı: ${e.message}`, 'error'); }
  });
  $('csvBtn').addEventListener('click', () => {
    if (!filtered.length) { setStatus('Dışa aktarılacak kayıt yok.'); return; }
    download(new Blob([X.toCsv(filtered)], {type: 'text/csv;charset=utf-8'}), `ilanradar_${stamp()}.csv`);
  });
  $('clearBtn').addEventListener('click', async () => {
    if (runner) { setStatus('Önce taramayı durdurun.'); return; }
    if (!confirm(`${records.length} kaydın tamamı silinsin mi? Bu işlem geri alınamaz.`)) return;
    await DB.clear(); await chrome.storage.local.remove(S.JOB_KEY); job = null;
    $('resumeBtn').hidden = true; renderProgress();
    await refreshRecords(); log('Tüm kayıtlar silindi.', 'warn');
  });
  window.addEventListener('beforeunload', e => { if (runner) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------------- açılış ---------------- */
  (async () => {
    $('toDate').max = todayISO();
    await loadSettings();
    const saved = (await chrome.storage.local.get(S.JOB_KEY))[S.JOB_KEY];
    if (saved && saved.status !== 'done') {
      job = saved; job.status = 'stopped';
      $('resumeBtn').hidden = false;
      setStatus('Yarım kalmış bir tarama var.');
      renderProgress();
    }
    await refreshRecords();
    if (new URLSearchParams(location.search).get('autostart') === '1' && !runner) startJob(false);
  })();

  // Testler için.
  globalThis.__IRDashboard = {startJob, get job() { return job; }, get records() { return records; }, get filtered() { return filtered; }};
})();
