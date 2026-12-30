// Canlıdaki dosyaları olduğu gibi değiştirmez: yalnız aşağıdaki küçük parçaları bulup değiştirir. Böylece sunucuda elle yapılan başka düzeltmeler korunur.
// Parçalardan biri bulunamazsa hiçbir dosyaya dokunmaz. Yeniden çalıştırılabilir. Kullanım: node yama.js <public klasörü> [--dene]
'use strict';
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process'), os = require('node:os');
const Y = []; let surum = 1; // sürüm: önceki kurulumda yamalanmış dosyaya yalnız yeni sürümün değişiklikleri uygulanır
const y = (dosya, ara, koy) => Y.push({ dosya, ara, koy, surum });

// ---------- sol menü ----------
const K = 'js/kabuk.js';
y(K, `eslesme: ['/leads', '/messages', '/calendar', '/pipeline'], izin: ['lead.read.all', 'lead.read.tenant', 'lead.read.assigned'] },`,
  `eslesme: ['/leads', '/messages', '/pipeline'], izin: ['lead.read.all', 'lead.read.tenant', 'lead.read.assigned'] },
  { yol: '/calendar', ad: 'Takvim', ikon: 'calendar', eslesme: ['/calendar'], izin: ['lead.read.all', 'lead.read.tenant', 'lead.read.assigned'] },`);
y(K, `yol: '/inventory', ad: 'Satış',`, `yol: '/inventory', ad: 'Envanter',`);
y(K, `yol: '/campaigns', ad: 'Kampanyalar',`, `yol: '/campaigns', ad: 'Kampanyalar', yonetici: true,`);
y(K, `MENU.filter(m => !m.izin || izin(m.izin))`, `MENU.filter(m => (!m.izin || izin(m.izin)) && (!m.yonetici || ['OWNER', 'ADMIN'].includes(u?.role)))`);
const E = 'js/satis-ek.js';
y(E, `['/sozlesmeler', 'Sözleşmeler', IMZA],`, `['/sozlesmeler', 'Sözleşmeler', IMZA], ['/odeme-plani', 'Ödeme planı oluştur', svg('<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15v3M8 18h4"/>')], ['/mukerrer', 'Mükerrer kayıtlar', svg('<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>'), true],`);
y(E, `rota('/sozlesmeler',`, `rota('/odeme-plani', () => import('./sayfalar/odeme-plani-olustur.js')); rota('/mukerrer', () => import('./sayfalar/mukerrer.js')); rota('/sozlesmeler',`);
y(E, `if (!nav.querySelector('[data-sts-dis]'))`, `if (!O?.yonetici) nav.querySelector('[data-sts-dis]')?.remove(); else if (!nav.querySelector('[data-sts-dis]'))`);

// ---------- Müşteriler: takvim sekmesi ve eski/yeni data yazıları ----------
const M = 'js/sayfalar/musteriler.js';
y(M, `export const altSekmeler = aktif => html\``, `export const altSekmeler = aktif => aktif === 'takvim' ? '' : html\``);
y(M, `
  <a class="sekme \${aktif === 'takvim' ? 'aktif' : ''}" href="/calendar">Takvim</a></nav>`, `</nav>`);
y(M, /return html`\$\{l\.data_lane === 'NEW' \? html`<span class="ml-etiket yeni"[^`]*`\s*: html`<span class="ml-etiket eski"[^`]*`\}/, 'return html`');
y(M, /<div class="ml-f-iki"><button type="button" class="dugme \$\{s\.veri === 'NEW'[^\n]*data-deger="LEGACY">[^<]*<\/button><\/div>/, '');
y(M, /\n    \$\{s\.veri \? html`<a class="ml-cip"[^\n]*/, '');

// ---------- eski kart: birleşik kartın içinde çalışabilsin ----------
const C = 'js/sayfalar/kisi-karti.js';
y(C, /\n\s*<span class="kk-hap \$\{l\.data_lane === 'NEW'[^\n]*<\/span>/, '');
y(C, `'İlk arama (yeni data)'`, `'İlk arama'`);
y(C, `'İlk arama (eski data)'`, `'Yeniden arama'`);
y(C, /<small class="soluk">\$\{l\.data_lane === 'NEW' \? 'Yeni data' : 'Eski data'\}<\/small>/, '');
y(C, `function sayfa(V) {\n`, `// Birleşik müşteri kartının içinde çalışırken: yalnız istenen sekme çizilir, adres ve sayfa başlığı değişmez
let GOM = null, GNO = 0;
const SEKME_ADI = s => ({ daire: 'daireler', akis: 'notlar' })[s] || s;
function gomSayfa(V) {
  if (V.sekme !== 'detay') return html\`\${uyariSeritleri(V)}<div class="kk-sekme-icerik" id="kk-sekme-icerik">\${sekmeIcerik(V, V.sekme)}</div>\`;
  const diger = V.digerSurecler.filter(x => x.id !== V.lead.id && x.is_active !== false), c = V.lead.contact || {}, y = yas(c.birth_year), isler = V.aiIslemler.length ? V.aiIslemler : dizi(V.asistan?.recent_actions);
  const b = [['Meslek', c.occupation], ['Doğum yılı', c.birth_year ? \`\${c.birth_year}\${y ? \` (\${y} yaş)\` : ''}\` : ''], ['Medeni durum', c.marital_status], ['Yatırım', c.has_investment_experience == null ? '' : c.has_investment_experience ? 'Daha önce yatırım yaptı' : 'İlk yatırımı'], ['Çağrı merkezi', adSoyad(V.lead.call_center_assigned_user)]].filter(x => x[1]);
  return html\`\${uyariSeritleri(V)}<div class="kk-gom-detay">\${b.length ? html\`<section class="kart kk-kart"><h2 class="kk-h2">Bilgiler</h2><dl class="kk-dl">\${b.map(([k, v]) => html\`<div><dt>\${k}</dt><dd>\${v}</dd></div>\`)}</dl></section>\` : ''}
    \${randevuKart(V)}\${aramaBolumu(V)}\${musteriSayfasi(V)}
    <section class="kart kk-kart"><div class="kk-kart-bas2">\${ikon('robot')}<b>AI asistan</b><button class="dugme mini hayalet kk-sag-ust" data-act="ai-kapat">\${V.lead.ai_reply_disabled ? 'Bu müşteride aç' : 'Bu müşteride kapat'}</button></div>\${V.lead.ai_reply_disabled ? html\`<p class="kucuk-yazi soluk">Yapay zeka bu müşteride kapalı.</p>\` : ''}\${isler.length ? html\`<ul class="kk-ai-liste">\${isler.slice(0, 3).map(a => html\`<li><span>\${a.summary || AI_EYLEM[a.action_type] || a.label || a.action_type}</span><small class="soluk">\${once(a.created_at)}</small></li>\`)}</ul>\` : html\`<p class="soluk kucuk-yazi">Henüz bir işlem yapmadı.</p>\`}</section>
    <section class="kart kk-kart"><h2 class="kk-h2">Satış süreçleri</h2>\${diger.length ? html\`<ul class="kk-diger-surec">\${diger.map(x => html\`<li><a href="/leads/\${x.id}"><b>\${projeAd(x.project_id) || 'Projesiz'}</b><span class="soluk kucuk-yazi">\${ASAMA_AD[x.pipeline_stage] || x.pipeline_stage}, \${tarih(x.created_at)}</span></a></li>\`)}</ul>\` : ''}<a class="kk-yeni-surec" href="/leads/new?contactId=\${V.lead.contact_id}">\${ikon('arti')} Yeni satış süreci</a></section></div>\`;
}
async function gomVeri(id, sekme, ayar) { const no = ++GNO, v = await yukle(id, { sekme }); if (no !== GNO) return false; GOM = ayar; V = v; V.sekme = sekme; return true; }
export async function gomulu(kutu, id, sekme, ayar) {
  stil('kisi-karti'); kutu.innerHTML = '<p class="mk2-bos">Yükleniyor</p>'; if (!await gomVeri(id, sekme, ayar) || !kutu.isConnected) return;
  KOK = kutu; kutu.classList.add('kk-gomulu'); kutu.innerHTML = String(sayfa(V)); bagla(kutu, { q: new URLSearchParams() }); cizimSonrasi();
}
export async function eylem(ad, dugme, id, ayar) {
  stil('kisi-karti'); if (!(GOM && V?.lead?.id === id && KOK?.isConnected)) { KOK = null; if (!await gomVeri(id, V?.sekme || 'konusma', ayar)) return; } else GOM = ayar;
  ({ diger: () => digerMenu(dugme), materyal: () => MD.materyalModal(V), arama: () => MD.aramaIsle(V), duzenle: () => MD.duzenleModal(V) })[ad]?.();
}
export async function panel(id, from, ayar) {
  stil('kisi-karti'); if (!await gomVeri(id, 'konusma', ayar)) return; if (from === 'odeme_onayi') ayar.sekme('odemeler');
  MD.aksiyonPaneli(V, from, { senaryoHtml: html\`<div class="kk-senaryo-metin">\${senaryoMetni(V, varsayilanSenaryo(V.lead))}</div>\`, sekmeyeGec });
}
function sayfa(V) {
  if (GOM) return gomSayfa(V);
`);
y(C, `  document.title = musteriAdi(V.lead)`, `  if (!GOM) document.title = musteriAdi(V.lead)`);
y(C, `function urlDurum(degis) {\n`, `function urlDurum(degis) {\n  if (GOM) return;\n`);
y(C, `async function tazele() {\n`, `async function tazele() {\n  if (GOM) { GOM.degisti?.(); if (!KOK?.isConnected) return; }\n`);
y(C, `function sekmeyeGec(s, kanal) {\n`, `function sekmeyeGec(s, kanal) {\n  if (GOM && SEKME_ADI(s) !== V.sekme) return GOM.sekme?.(s);\n`);
y(C, `  async ciz(ctx) {\n    stil('kisi-karti');`, `  async ciz(ctx) {\n    GOM = null; GNO++; stil('kisi-karti');`);

// ---------- müşteri kartı ----------
const R = 'js/sayfalar/musteri-karti.js';
y(R, `import { planHesapla } from '../odeme-plani.js';`, `import { planHesapla } from '../odeme-plani.js';\nimport { SEKME, gomuluMu, sekmeCevir, ekKur, ekEylem, panelAc } from '../kart-birlesik.js';\nexport { plan, planOku, planSonuc, planYazdir, araSatir };`);
y(R, `const SEKME = [['akis', 'Akış'], ['daire', 'Daireler'], ['plan', 'Ödeme planı'], ['sozlesme', 'Sözleşme'], ['arama', 'Aramalar']];\n`, ``);
y(R, `const sagIc = V => V.sekme === 'daire'`, `const sagIc = V => gomuluMu(V.sekme) ? html\`<div data-dz-gomulu></div>\` : V.sekme === 'daire'`);
y(R, `html\`<div data-sozlesme></div>\``, `html\`<div data-sozlesme></div><div data-dz-dosya></div>\``);
y(R, `: html\`\${yazici(V)}<section data-ai-ozet>`, `: html\`<div data-dz-ozet></div>\${yazici(V)}<section data-ai-ozet>`);
y(R, `<a class="mk2-dugme" href="/leads/\${l.id}?sekme=dosyalar">\${ikon('dosya')} Dosyalar</a>`, `<button type="button" class="mk2-dugme" data-dz="arama">Aramayı işle</button><button type="button" class="mk2-dugme" data-dz="materyal">Materyal gönder</button><button type="button" class="mk2-dugme" data-mk="sekme" data-k="dosyalar">\${ikon('dosya')} Dosyalar</button><button type="button" class="mk2-dugme" data-dz="diger" aria-haspopup="menu">Diğer işlemler</button>`);
y(R, `<a class="mk2-link" href="/leads/\${V.lead.id}?sekme=teklifler">Teklifleri yönetin</a>`, `<button type="button" class="mk2-link" data-mk="sekme" data-k="teklifler">Teklifleri yönetin</button>`);
y(R, `sekme: eski?.sekme || (ayar.sayfa`, `sekme: eski?.sekme || ayar.sekme || (ayar.sayfa`);
y(R, `  const sozlesmeKur = () => {`, `  const sekmeGec = s => { const k = sekmeCevir(s); if (!k) return; V.sekme = k; kutu.querySelectorAll('.mk2-sekmeler button').forEach(x => x.setAttribute('aria-selected', x.dataset.k === k)); $('.mk2-sekmeler [aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); sag(); };
  // Eski karttan gelen bir işlem kaydı değiştirince: başlık, aşama ve (kaydedilmemiş yazı yoksa) sol taraf yenilenir, açık sekme yerinde kalır
  const disTazele = async () => {
    let y; try { y = await yukle(ayar.id); } catch (e) { if (e.code === 404 && ayar.kapat) { kirli = false; ayar.kapat(); ayar.degisti?.(); } return; }
    if (!kutu.isConnected) return; Object.assign(V, y); if (!kirli) $('.mk2-kay').innerHTML = String(form(V)); $('#mk2-baslik').textContent = kimlik(V.lead.contact || {}).ad;
    kutu.querySelectorAll('.mk2-serit button').forEach(b => b.dataset.k === simdiki(V)?.k ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')); if (!gomuluMu(V.sekme)) sag(); ayar.degisti?.();
  };
  const ekAyar = () => ({ sekme: sekmeGec, degisti: disTazele, kapat: ayar.kapat && (() => { kirli = false; ayar.kapat(); }) });
  const sozlesmeKur = () => { ekKur(kutu, V, ekAyar());`);
y(R, `  kutu.addEventListener('click', async e => {\n    const b = e.target.closest('[data-mk]');`, `  kutu.addEventListener('click', e => { const b = e.target.closest('[data-dz]'); if (b) ekEylem(b.dataset.dz, b, ayar.id, ekAyar()); });
  kutu.addEventListener('click', async e => {\n    const b = e.target.closest('[data-mk]');`);
y(R, `case 'sekme': V.sekme = b.dataset.k; kutu.querySelectorAll('.mk2-sekmeler button').forEach(x => x.setAttribute('aria-selected', x === b)); return sag();`, `case 'sekme': return sekmeGec(b.dataset.k);`);
y(R, `  await yukleCiz();\n  return { kirliMi: () => kirli };`, `  await yukleCiz(); if (ayar.panel != null) panelAc(ayar.id, ayar.panel, ekAyar());\n  return { kirliMi: () => kirli };`);
y(R, `const eskiMi = q => ['sekme', 'panel', 'duzenle'].some(k => q.has(k));`, `const eskiMi = q => q.get('eski') === '1'; // tek kart: eski kartın bölümleri artık bu kartın sekmeleridir`);
y(R, `kur(kutu, { id: ctx.p.id, sayfa: true })`, `kur(kutu, { id: ctx.p.id, sayfa: true, sekme: sekmeCevir(ctx.q.get('sekme')), panel: ctx.q.get('panel') === 'action' ? ctx.q.get('from') || '' : null })`);

// ---------- karttaki pencereler: bütün dairelerin geldiği, çoklu seçilen açılır liste ----------
const W = 'js/sayfalar/kisi-karti-modallar.js', DS = `<div class="kk-alan tam"><span>Daireler</span><div data-dz-daire></div></div>`;
y(W, `import { belgeAc } from './satis-ortak.js';`, `import { belgeAc } from './satis-ortak.js';\nimport { teklifDaire, sunumDaire, ilgiDaire, ilgiKaydet } from '../daire-secici.js';`);
y(W, /formModal\('Daire bağla', html`\n\s*\$\{alan\('Proje'[^\n]*\n\s*<div class="kk-alan tam"><span>Daire<\/span><select[^\n]*\n\s*(?=<div class="kk-iki">)/, `formModal('Daire ekle', html\`
    ${DS}<input type="hidden" name="project_id" value="\${V.lead.project_id || ''}">
    <p class="soluk kucuk-yazi tam">Daire listede yoksa bilgisini yazın:</p>
    `);
y(W, `gecerli: f => !!(f.flat_id.value || f.label.value.trim()),`, `gecerli: (f, mm) => !!(mm.dzDaire?.secilen().length || f.label.value.trim()),`);
y(W, "kaydet: async v => { const r = await yaz(`/leads/${V.lead.id}/interests`, v); if (!r) return false; bildir('Daire bağlandı'); V.tazele(); return true; } });", `kaydet: (v, f, mm) => ilgiKaydet(mm, V, v, yaz, bildir) });\n  ilgiDaire(m.modal, V);`);
y(W, /\n  const yukleDaire = async \(\) => \{[\s\S]*?\n  \};\n[^\n]*yukleDaire\(\);\n/, '\n');
y(W, `  return { ...m, form };`, `  return { ...m, form, modal: m };`);
y(W, /\$\{alan\('Daire', html`<input class="alan" name="unit_label"[^\n]*\n/, `${DS}
    \${alan('Teklifte yazacak daire bilgisi', html\`<input class="alan" name="unit_label" placeholder="ör. A Blok 12 · 2+1">\`, { tam: true })}<p class="kucuk-yazi soluk tam" data-dz-toplam role="status"></p>\n`);
y(W, /  const daireler = \[\.\.\.V\.ilgiler\.map\(i => i\.label\)\.filter\(Boolean\)\];\n/, '');
y(W, `  m.form.addEventListener('input', () => {\n    const lp = Number(m.form.list_price.value)`, `  teklifDaire(m, V);\n  m.form.addEventListener('input', () => {\n    const lp = Number(m.form.list_price.value)`);
y(W, /  formModal\('Sunum sonucu', html`/, "  const m = formModal('Sunum sonucu', html`");
y(W, /\$\{alan\('Beğendiği daire', html`<input class="alan" name="liked_unit"[^\n]*\n/, `${DS.replace('Daireler', 'Beğendiği daireler')}\${alan('Kaydedilecek daire bilgisi', html\`<input class="alan" name="liked_unit">\`, { tam: true })}\n`);
y(W, "bildir('Sunum sonucu kaydedildi'); V.tazele(); return true; } });", "bildir('Sunum sonucu kaydedildi'); V.tazele(); return true; } });\n  sunumDaire(m, V);");
// Satışa bağlama penceresindeki arama: ilk 10 yerine bütün uygun daireler; kaydırma çubuğuna basınca liste kapanmaz
const O = 'js/sayfalar/satis-ortak.js';
y(O, `musait: '1', dahil, limit: 10 }`, `musait: '1', dahil, limit: 500 }`);
y(O, `const b = e.target.closest('[data-i]'); if (!b) return; e.preventDefault(); const r = sonuc`, `e.preventDefault(); const b = e.target.closest('[data-i]'); if (!b) return; const r = sonuc`);

// ---------- 2. sürüm: tekliften sözleşmeye, envantere ve tapuya tek akış ----------
surum = 2;
y('js/sayfalar/kisi-karti-sekmeler.js', /(Geri çek<\/button><\/div>` : ''\})<\/li>`; \}\)\}<\/ul>`/, `$1</li><li class="dz-akis-satir" data-dz-akis="\${o.id}"></li>\`; })}</ul>\``);
y(W, "`/leads/${V.lead.id}/offers`, { ...v, project_id: V.lead.project_id }", "`/leads/${V.lead.id}/offers`, { ...v, project_id: V.lead.project_id, daireler: m.dzTeklif?.secilen().map(f => f.id) || [] }");
y(R, `location.hash === '#sozlesme' ? 'sozlesme' :`, `location.hash === '#sozlesme' ? 'teklifler' :`);
y(R, 'Sözleşme sekmesinden daireyi bağlayın.', 'Teklifler sekmesinden sözleşmeye geçin.');
y(R, `body: { unit_label: V.ilgiler[0]?.label || '',`, `body: { daireler: [V.ilgiler[0]?.flat_id].filter(Boolean), unit_label: V.ilgiler[0]?.label || '',`);
y('js/sayfalar/satis-panosu.js', 'Sözleşme sekmesinden daireyi bağlayın.', 'Teklifler sekmesinden sözleşmeye geçin.');
y(E, `['/odeme-plani', 'Ödeme planı oluştur',`, `['/tapu-kocan', 'Tapu / koçan', svg('<path d="M4 3h12l4 4v14H4z"/><path d="M15 3v5h5M8 12h8M8 16h4"/><circle cx="16" cy="17" r="2"/>')], ['/odeme-plani', 'Ödeme planı oluştur',`);
y(E, `rota('/odeme-plani',`, `rota('/tapu-kocan', () => import('./sayfalar/tapu-kocan.js')); rota('/odeme-plani',`);
const Z = 'js/sayfalar/satis-dosyalari.js';
y(Z, `[['Daireyi müşteriye bağlayın', 'Satış bölümünde dairenin yanındaki “Müşteriye Bağla” ya da müşteri kartındaki “Daire bağla”.'], ['Tutarı ve ödeme planını yazın', 'Satış tutarı, kapora, peşinat ve taksitler.'],`, `[['Müşteri kartından teklif verin', 'Teklif kaydedildiği anda bu sayfadaki Teklifler bölümüne düşer.'], ['“Sözleşmeye geç” deyin', 'Daireler müşteriye bağlanır ve envantere işlenir; peşinat ve taksitler tekliften gelir.'],`);
y(Z, `<div data-ic>`, `<div data-dz-teklifler></div><div data-ic>`);
y(Z, `    kok.querySelector('[data-sd=sablonlar]')?.addEventListener(`, `    { const e = kok.querySelector('[data-dz-teklifler]'); import('../teklif-akis.js').then(m => m.sayfaKur(e, tazele)).catch(x => { e.textContent = 'Teklifler açılamadı: ' + x.message; }); }\n    kok.querySelector('[data-sd=sablonlar]')?.addEventListener(`);
y('js/sayfalar/satis-envanter.js', `const f = detay.son; if (!f) return;\n`, `const f = detay.son; if (!f) return; import('../teklif-akis.js').then(m => m.envanter(kok, f)).catch(() => {});\n`);

// ---------- 3. sürüm: uzun sol menü ----------
surum = 3;
y(E, `let topluSecim = null;`, `import('./menu-kaydir.js').catch(() => {}); let topluSecim = null;`);

// ---------- 4. sürüm: kartın içi (okunur bilgiler, yapılacaklar ve gün gün akış) ----------
surum = 4;
y(R, `import { SEKME, gomuluMu,`, `import { akisCiz, isCiz } from '../kart-akis.js';\nimport { SEKME, gomuluMu,`);
y(R, `tur: 'yorum', ic: 'kalem',`, `tur: 'yorum', id: n.id, kisi: n.created_by_id, ic: 'kalem',`);
y(R, `tur: /^CALL/.test(e.event_type) ? 'arama' : 'sistem',`, `tur: /^CALL/.test(e.event_type) ? 'arama' : 'sistem', olay: e.event_type, yon: p.direction,`);
y(R, `function gecmisHtml(V) {\n`, `function gecmisHtml(V) {\n  return akisCiz(V, gecmis(V)); // js/kart-akis.js\n`);
y(R, `function yapilacak(V) {\n`, `function yapilacak(V) {\n  return isCiz(V); // js/kart-akis.js\n`);
y(R, `const ekAyar = () => ({ sekme: sekmeGec,`, `const ekAyar = () => ({ vazgec: () => { kirli = false; hata(''); $('.mk2-kay').innerHTML = String(form(V)); }, sekme: sekmeGec,`);

// ---------- 5. sürüm: satış motorunda sıradaki iş ve süzgeçleri ----------
surum = 5;
const P = 'js/sayfalar/satis-panosu.js';
y(P, `import { kartAc } from './musteri-karti.js';`, `import { kartAc } from './musteri-karti.js';\nimport { isSatiri, isYukle, cipler, cipSay, donemsiz } from '../pano-is.js';`);
y(P, `S.q, S.f, S.sira, ASAMALAR`, `S.q, S.f, S.is, S.sira, ASAMALAR`);
y(P, `  if (S.q) o.q = S.q;\n  else if (S.donem !== '0' && !tarihli)`, `  if (S.is) o.dz_is = S.is;\n  if (S.q) o.q = S.q;\n  else if (S.donem !== '0' && !tarihli && !donemsiz(S.is))`);
y(P, `async function ekler(l) {\n  if (!l.length) return;\n`, `async function ekler(l) {\n  if (!l.length) return; await isYukle(l.map(x => x.id));\n`);
y(P, `  V.donmus = { anahtar:`, `  await isYukle(Object.values(V.sutun).flatMap(d => d.liste.map(x => x.id))); if (benim !== V.sira) return true;\n  V.donmus = { anahtar:`);
y(P, `\${alan('Kaynak', kay)}</dl>`, `\${alan('Kaynak', kay)}</dl>\${isSatiri(l.id, a)}`);
y(P, `</button>\`)}</div><a class="pn-kit" href="/materyaller">`, `</button>\`)}</div>\${['kanban', 'liste'].includes(S.gorunum) ? cipler(S.is) : ''}<a class="pn-kit" href="/materyaller">`);
y(P, `aria-label="Dönem" \${S.q ||`, `aria-label="Dönem" \${S.q || donemsiz(S.is) ||`);
y(P, `const benim = ++V.sira, g = S.gorunum;`, `const benim = ++V.sira, g = S.gorunum; if (['kanban', 'liste'].includes(g)) cipSay($('#pn-gor'), is => { const e = S.is; S.is = is; try { return suzgec(); } finally { S.is = e; } });`);
y(P, `        case 'gorunum': S.gorunum`, `        case 'is': S.is = S.is === b.dataset.k ? '' : b.dataset.k; S.sayfa = 1; yaz('#pn-gor', sekmeler()); yaz('#pn-arac', arac()); $(\`[data-pn=is][data-k=\${b.dataset.k}]\`)?.focus(); return yenile();\n        case 'gorunum': S.gorunum`);

// ---------- 6. sürüm: eski görevler sayfası ----------
surum = 6;
y(E, `['/mukerrer', 'Mükerrer kayıtlar',`, `['/eski-gorevler', 'Eski görevler', svg('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18M9 15.5l2 2 4-4"/>'), true], ['/mukerrer', 'Mükerrer kayıtlar',`);
y(E, `rota('/mukerrer',`, `rota('/eski-gorevler', () => import('./sayfalar/eski-gorevler.js')); rota('/mukerrer',`);

const kok = process.argv[2], dene = process.argv.includes('--dene'); if (!kok) { console.error('Kullanım: node yama.js <public klasörü> [--dene]'); process.exit(2); }
const IZ = v => `/* soa-duzen${v > 1 ? '-' + v : ''} */`, dosyalar = new Map(), eksik = [];
for (const [i, { dosya, ara, koy, surum: v }] of Y.entries()) {
  if (!dosyalar.has(dosya)) { const m = fs.readFileSync(path.join(kok, dosya), 'utf8'); dosyalar.set(dosya, { m, var: new Set([1, 2, 3, 4, 5, 6].filter(x => m.includes(IZ(x)))), yeni: new Set() }); }
  const d = dosyalar.get(dosya); if (d.var.has(v)) continue;
  const n = ara instanceof RegExp ? (d.m.match(new RegExp(ara.source, 'g')) || []).length : d.m.split(ara).length - 1;
  if (n !== 1) { eksik.push(`${dosya}, ${i + 1}. değişiklik (${n} yerde bulundu)`); continue; }
  d.m = d.m.replace(ara, (...g) => koy.replace(/^\$1/, () => (typeof g[1] === 'string' ? g[1] : '$1'))); d.yeni.add(v);
}
if (eksik.length) { console.error('Dosyalar beklenenden farklı:\n  ' + eksik.join('\n  ')); process.exit(1); }
const g = fs.mkdtempSync(path.join(os.tmpdir(), 'duzen-')), degisen = [...dosyalar].filter(([, d]) => d.yeni.size);
try {
  let i = 0; for (const [, d] of degisen) { const t = path.join(g, i++ + '.mjs'); d.m = d.m.replace(/\n*$/, '\n' + [...d.yeni].map(IZ).join('\n') + '\n'); fs.writeFileSync(t, d.m); execFileSync(process.execPath, ['--check', t], { stdio: 'pipe' }); }
} catch (e) { console.error('Değişiklik denetimden geçmedi: ' + String(e.stderr || e.message).slice(0, 600)); process.exit(1); } finally { fs.rmSync(g, { recursive: true, force: true }); }
if (!dene) for (const [ad, d] of degisen) fs.writeFileSync(path.join(kok, ad), d.m);
console.log(`${dene ? 'Uygun' : 'Uygulandı'}: ${degisen.length} dosya değişti, ${dosyalar.size - degisen.length} dosya zaten güncel.`);
