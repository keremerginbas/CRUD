'use strict';
const $ = id => document.getElementById(id);
const ask = message => chrome.runtime.sendMessage(message);
const say = (text, error = false) => { $('status').textContent = text; $('status').className = error ? 'error' : ''; };

function describe(job) {
  if (!job) return ['Hazır. Sahibinden hesabınıza giriş yapmış olun.', false];
  const counts = `${job.done || 0} konuşma okundu` + (job.skipped ? `, ${job.skipped} değişmemiş` : '') + (job.failed ? `, ${job.failed} okunamadı` : '');
  if (job.status === 'running') return [`Okunuyor… ${counts}.` + (job.current ? ` Son: ${job.current}` : ''), false];
  if (job.status === 'finished') return [`Bitti: ${counts}.` + (job.failed ? ` (${job.lastError})` : ''), false];
  if (job.error) return [`${job.error} (${counts})`, true];
  return [`Durduruldu: ${counts}.`, false];
}

async function refresh() {
  const state = await ask({type: 'MESAJ_STATUS'});
  if (!state?.ok) return say(state?.error || 'Durum okunamadı.', true);
  $('conversations').textContent = state.conversations;
  $('messages').textContent = state.messages;
  const active = state.job?.status === 'running';
  $('start').hidden = active; $('stop').hidden = !active; $('full').disabled = active;
  $('excel').disabled = !state.conversations; $('clear').disabled = active || !state.conversations;
  say(...describe(state.job));
}

$('start').addEventListener('click', async () => { await ask({type: 'MESAJ_START', full: $('full').checked}); refresh(); });
$('stop').addEventListener('click', async () => { await ask({type: 'MESAJ_STOP'}); refresh(); });
$('clear').addEventListener('click', async () => { if (confirm('Bu tarayıcıda kayıtlı tüm mesajlar silinsin mi?')) { await ask({type: 'MESAJ_CLEAR'}); refresh(); } });
$('excel').addEventListener('click', async () => {
  try {
    const conversations = await MesajDB.getAll();
    if (!conversations.length) throw Error('Dışa aktarılacak mesaj yok.');
    XLSX.writeFile(MesajExport.workbook(XLSX, conversations), 'sahibinden_mesajlar_' + new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-') + '.xlsx');
  } catch (error) { say(error.message, true); }
});
$('snapshot').addEventListener('click', async () => {
  const result = await ask({type: 'MESAJ_SNAPSHOT_ACTIVE'});
  if (!result?.ok) return say(result?.error || 'Sayfa okunamadı.', true);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([result.html], {type: 'text/html'})); a.download = 'sayfa-yapisi.html'; a.click();
  say('sayfa-yapisi.html indirildi. İçinde yazılar maskelidir; dosyayı gönderebilirsiniz.');
});
chrome.storage.onChanged.addListener(refresh);
refresh();
