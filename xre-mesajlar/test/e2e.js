// Loads the real extension in Chromium against a stand-in for the Sahibinden messages page.
const {chromium} = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
const ext = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(__dirname, 'mock.html'), 'utf8');

async function scenario(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xre-mesaj-'));
  const ctx = await chromium.launchPersistentContext(dir, {headless: false, acceptDownloads: true, viewport: {width: 1200, height: 800},
    args: ['--headless=new', '--no-sandbox', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`]});
  try {
    await ctx.route('https://banaozel.sahibinden.com/**', route => route.fulfill({contentType: 'text/html; charset=utf-8', body: html.replace('<script>', `<script>window.__MODE=${JSON.stringify(mode)};`)}));
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
    const id = sw.url().split('/')[2];
    const popup = await ctx.newPage();
    const errors = []; popup.on('pageerror', e => errors.push(e.message));
    await popup.goto(`chrome-extension://${id}/popup.html`);
    const finish = async () => { for (let i = 0; i < 240; i++) { const job = await sw.evaluate(async () => (await chrome.storage.local.get('mesaj.job.v1'))['mesaj.job.v1']); if (job && job.status !== 'running') return job; await new Promise(r => setTimeout(r, 500)); } throw Error('zaman aşımı'); };

    // The tab is opened here because request interception only covers tabs the test itself opens.
    const site = await ctx.newPage(); await site.goto('https://banaozel.sahibinden.com/mesajlarim');
    await popup.click('#start');
    let job = await finish();
    assert.strictEqual(job.status, 'finished', JSON.stringify(job));
    assert.strictEqual(job.done, 7, JSON.stringify(job)); assert.strictEqual(job.failed, 0);
    const all = await sw.evaluate(() => MesajDB.getAll());
    assert.strictEqual(all.length, 7);
    const by = name => all.find(c => c.name === name);
    const first = by('Asil Arda Uysal');
    assert.strictEqual(first.listingId, '1311416650'); assert.strictEqual(first.id, '1311416650/6a31538b781acc2e2a566650/6a31538b781acc2e2a566650');
    assert.strictEqual(first.phone, '905302360550'); assert.strictEqual(first.price, '1.510.000 TL');
    assert.strictEqual(first.listingUrl, 'https://www.sahibinden.com/ilan/vasita-1311416650/detay');
    assert.deepStrictEqual(first.messages.map(m => [m.direction, m.text, m.date]), [['giden', 'Merhaba takas var mı', '2026-06-20 15:40'], ['gelen', 'Araç nedir', '2026-06-20 15:49'], ['giden', 'Citroen ec3 max\nikinci satır', '2026-06-20 16:40']]);
    assert.strictEqual(by('İshak K.').phone, '905302360551', 'mesaj içindeki numara kişi telefonu sayılmamalı');
    assert.strictEqual(by('Ali Akpınar').messages[0].text, '[görsel / dosya]');
    assert.strictEqual(by('Caner Kaderoğlu').messages[0].text, 'En eski mesaj', 'yukarı kaydırınca gelen eski mesaj');
    for (const c of all) assert.ok(c.messages.length >= 3 && c.url.includes(c.listingId), c.name);

    await popup.click('#start');                       // second run: nothing new
    job = await finish();
    assert.strictEqual(job.done, 0, JSON.stringify(job)); assert.strictEqual(job.skipped, 7);

    const snap = await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({url: 'https://banaozel.sahibinden.com/*'}); return chrome.tabs.sendMessage(tab.id, {type: 'MESAJ_SNAPSHOT'}); });
    assert.ok(snap.html.includes('message-card-by-person') && !/Uysal|takas|0530|1311416650/.test(snap.html), 'yapı dosyasında kişisel veri olmamalı');
    await popup.bringToFront();
    assert.strictEqual(await popup.textContent('#conversations'), '7');
    const [download] = await Promise.all([popup.waitForEvent('download'), popup.click('#excel')]);
    const file = path.join(dir, 'out.xlsx'); await download.saveAs(file);
    const XLSX = require(path.join(ext, 'vendor/xlsx.full.min.js'));
    const book = XLSX.read(fs.readFileSync(file));
    assert.deepStrictEqual(book.SheetNames, ['Konuşmalar', 'Mesajlar']);
    assert.strictEqual(XLSX.utils.sheet_to_json(book.Sheets['Konuşmalar']).length, 7);
    assert.strictEqual(XLSX.utils.sheet_to_json(book.Sheets['Mesajlar']).length, 27);
    assert.deepStrictEqual(errors, []);
    if (mode === 'wide') await popup.screenshot({path: path.join(__dirname, 'popup.png')});
    console.log(mode, 'OK');
  } finally { await ctx.close(); fs.rmSync(dir, {recursive: true, force: true}); }
}
(async () => { for (const mode of (process.env.MODE || 'wide,narrow').split(',')) await scenario(mode); })().catch(e => { console.error(e); process.exit(1); });
