// Santral (Netgsm Netsantral): hesap bağlantısı, dahili listesi, tıkla-ara ve deneme araması.
// Ayarlar kv tablosunda durur ("santral/ayar", "santral/dahililer"); API şifresi şifreli saklanır
// ve hiçbir yanıtta, günlükte ya da hata iletisinde geri verilmez.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const D = require('../db');

const YONETICI = ['OWNER', 'ADMIN'];
const DAHILI_SANTRAL = /^\d{2,6}-\d{7,12}$/;
const VARSAYILAN_WSS = 'wss://sip8.netsantral.com:8089/ws';

// Tarayıcı telefonuyla yapılan görüşmeler (rapor ve müşteri kartı için). Uygulamanın kendi tablolarına dokunmaz.
D.db.exec(`CREATE TABLE IF NOT EXISTS santral_aramalar (id TEXT PRIMARY KEY, user_id TEXT, lead_id TEXT, telefon TEXT, yon TEXT,
  cevaplandi INTEGER, sure INTEGER, basladi TEXT, veri TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS santral_aramalar_lead ON santral_aramalar(lead_id);
  CREATE INDEX IF NOT EXISTS santral_aramalar_kisi ON santral_aramalar(user_id, basladi);`);
const SERVIS = process.env.NETSANTRAL_API_URL || 'http://crmsntrl.netgsm.com.tr:9111';
const yonetici = u => YONETICI.includes(u.role);
const rakam = v => String(v ?? '').replace(/\D/g, '');

// ---- şifreleme: anahtar veritabanının yanındaki dosyada (yalnız servis kullanıcısı okur) ----
let anahtar = null;
function anahtarAl() {
  if (anahtar) return anahtar;
  const f = path.join(path.dirname(D.DB_PATH), 'santral.key');
  try { anahtar = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'hex'); } catch { /* ilk kullanım */ }
  if (!anahtar || anahtar.length !== 32) { anahtar = crypto.randomBytes(32); fs.writeFileSync(f, anahtar.toString('hex'), { mode: 0o600 }); }
  return anahtar;
}
function sifrele(metin) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', anahtarAl(), iv);
  const govde = Buffer.concat([c.update(String(metin), 'utf8'), c.final()]);
  return ['v1', iv.toString('hex'), c.getAuthTag().toString('hex'), govde.toString('hex')].join(':');
}
function coz(saklanan) {
  try {
    const [v, iv, tag, govde] = String(saklanan || '').split(':'); if (v !== 'v1') return '';
    const d = crypto.createDecipheriv('aes-256-gcm', anahtarAl(), Buffer.from(iv, 'hex')); d.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([d.update(Buffer.from(govde, 'hex')), d.final()]).toString('utf8');
  } catch { return ''; }
}

// ---- kayıtlar ----
const ayarAl = () => D.kvAl('santral/ayar') || {};
const dahililerAl = () => D.kvAl('santral/dahililer') || [];
const eksikler = a => [!a.usercode && 'API kullanıcı adı', !a.sifre && 'API şifresi', !a.pbxnum && 'Santral numarası'].filter(Boolean);
const hazir = a => eksikler(a).length === 0;
function ayarGorunum(a) {
  return { usercode: a.usercode || '', pbxnum: a.pbxnum || '', trunk: a.trunk || '', ring_timeout: a.ring_timeout || 20, sira: a.sira === 'of' ? 'of' : 'if',
    sifre_var: Boolean(a.sifre), updated_at: a.updated_at || null, updated_by: a.updated_by || null,
    wss: a.wss || VARSAYILAN_WSS, sip_alan: a.sip_alan || '' };
}
// Bu sunucunun internete çıktığı adres: Netgsm'deki "API IP Erişim" listesine yazılacak adres.
function sunucuIp() {
  if (process.env.SUNUCU_IP) return process.env.SUNUCU_IP;
  for (const liste of Object.values(os.networkInterfaces()))
    for (const n of liste || [])
      if (n.family === 'IPv4' && !n.internal && !/^(10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(n.address)) return n.address;
  return '';
}
const benimDahili = u => dahililerAl().find(d => d.user_id === u.id) || null;
const telefonlar = () => D.kvAl('santral/telefonlar') || {};

// ---- Netgsm çağrısı ----
// Müşteri numarası Netgsm'e yurt içi biçimde (0XXXXXXXXXX) gider.
function aranacak(numara) {
  const d = rakam(numara);
  if (d.length === 12 && d.startsWith('90')) return '0' + d.slice(2);
  if (d.length === 10 && d.startsWith('5')) return '0' + d;
  return d;
}
const gizle = (metin, sifre) => { let o = String(metin ?? ''); for (const s of [sifre, encodeURIComponent(sifre || '')]) if (s) o = o.split(s).join('***'); return o.replace(/https?:\/\/\S+/gi, '[adres]').replace(/\s+/g, ' ').trim().slice(0, 160); };

// Netgsm'in yanıtını ekipteki kişinin anlayacağı, ne yapacağını söyleyen bir iletiye çevirir.
function hataMetni(govde, httpKod, sifre) {
  const g = govde && typeof govde === 'object' ? govde : {};
  const kod = Number(g.code), ham = gizle(g.message, sifre);
  if (kod === 30 || /do[gğ]rulanamad/i.test(ham))
    return { tur: 'giris', mesaj: 'Netgsm girişi kabul etmedi. API kullanıcı adı ya da şifresi yanlış olabilir, ya da Netgsm panelindeki IP izin listesinde bu sunucunun adresi yok.' };
  if (/no registration/i.test(ham))
    return { tur: 'dahili', mesaj: 'Bu dahili santrale bağlı görünmüyor. Dahilinin telefonu (ya da telefon uygulaması) açık ve bağlı mı, kontrol edin.' };
  if (/parametre/i.test(ham))
    return { tur: 'numara', mesaj: 'Netgsm isteği kabul etmedi: dahili numarası ya da santral / dış hat numarası santralde tanımlı görünmüyor.' };
  if (kod === 40) return { tur: 'numara', mesaj: 'Netgsm santral numarasını tanımadı. Santral numarasını kontrol edin.' };
  if (kod === 70) return { tur: 'numara', mesaj: 'Netgsm isteği eksik buldu. Hesap alanlarını kontrol edin.' };
  if (kod === 80) return { tur: 'bekle', mesaj: 'Netgsm çok sık istek geldiğini bildirdi. Bir dakika bekleyip yeniden deneyin.' };
  if (kod === 100) return { tur: 'bekle', mesaj: 'Netgsm tarafında geçici bir sorun var. Biraz sonra yeniden deneyin.' };
  return { tur: 'diger', mesaj: ham ? `Netgsm aramayı başlatmadı: ${ham}` : `Netgsm aramayı başlatmadı (yanıt kodu ${httpKod}).` };
}
function kabulMu(g) {
  const durum = String(g.status ?? '').trim().toLowerCase(), mesaj = String(g.message ?? '').trim().toLowerCase();
  if (/^(error|fail|failed|failure|hata)$/.test(durum) || /do[gğ]rulanamad|parametre|not specified|no registration|hata|error|fail/.test(mesaj)) return false;
  const iyi = v => /^(success|successfully|ok|queued)\b|ba[sş]ar[ıi]l[ıi]|successfully queued/.test(v);
  return iyi(durum) || iyi(mesaj) || Boolean(g.unique_id || g.uniqueid || g.uniqueId);
}
let getir = (...a) => fetch(...a); // testler için değiştirilebilir
// bekle=true: Netgsm aramanın sonucunu bekler; dahili bağlı değilse hemen söyler (deneme araması için).
async function ara(a, { ext, numara, bekle = false }) {
  const u = new URL(SERVIS);
  const yol = u.pathname.replace(/\/+$/, '') || '/' + encodeURIComponent(a.usercode);
  const adres = new URL(yol + '/originate', u.origin);
  const p = { username: a.usercode, password: a.sifre, customer_num: aranacak(numara), pbxnum: a.pbxnum, internal_num: ext, ring_timeout: String(a.ring_timeout || 20),
    crm_id: 'crm-' + crypto.randomUUID(), wait_response: bekle ? '1' : '0', originate_order: a.sira === 'of' ? 'of' : 'if', trunk: a.trunk || a.pbxnum };
  for (const [k, v] of Object.entries(p)) adres.searchParams.set(k, v);
  let yanit, metin = '';
  const kes = new AbortController(), sure = setTimeout(() => kes.abort(), bekle ? 45000 : 15000);
  try {
    yanit = await getir(adres, { method: 'GET', headers: { accept: 'application/json' }, signal: kes.signal, redirect: 'error' });
    metin = (await yanit.text()).slice(0, 4000);
  } catch (e) {
    // Asıl hata adresi (dolayısıyla şifreyi) içerebilir; bilerek aktarılmaz.
    return { ok: false, tur: 'ag', mesaj: e && e.name === 'AbortError' ? 'Netgsm zamanında yanıt vermedi. Biraz sonra yeniden deneyin.' : 'Netgsm sunucusuna ulaşılamadı. Sunucunun internet çıkışını kontrol edin.' };
  } finally { clearTimeout(sure); }
  let govde = null;
  try { const j = JSON.parse(metin); if (j && typeof j === 'object' && !Array.isArray(j)) govde = j; } catch { /* düz metin */ }
  // Sonuç beklenirken "No Answer" / "Busy": Netgsm aramayı yaptı, telefon çaldı ama açılmadı ya da meşguldü.
  // Bağlantı çalışıyor demektir; kurulum hatası değildir.
  const sonuc = govde ? String(govde.message ?? '').trim().toLowerCase() : '';
  if (bekle && yanit.ok && /^(no answer|noanswer|busy|cancel|cancelled)$/.test(sonuc))
    return { ok: true, cevapsiz: true, mesaj: sonuc === 'busy' ? 'Telefon çaldırıldı ama hat meşguldü.' : 'Telefon çaldı ama açılmadı.' };
  if (!yanit.ok || !govde || !kabulMu(govde)) {
    if (!govde && yanit.ok) return { ok: false, tur: 'diger', mesaj: 'Netgsm beklenmeyen bir yanıt verdi; aramanın başlayıp başlamadığı anlaşılamadı.' };
    return { ok: false, ...hataMetni(govde, yanit.status, a.sifre) };
  }
  return { ok: true, mesaj: bekle ? 'Arama tamamlandı.' : 'Netgsm aramayı kabul etti; önce dahili, sonra karşı taraf çalar.' };
}
const ayarCozulmus = () => { const a = ayarAl(); return { ...a, sifre: coz(a.sifre_enc) }; };

// ---- doğrulama ----
function ayarOku(b, eski) {
  // Numaralar başında 0 olmadan saklanır (0850… yazılırsa 850… olur).
  const sifirsiz = v => { const d = rakam(v); return d.length === 11 && d.startsWith('0') ? d.slice(1) : d; };
  const usercode = String(b.usercode ?? '').trim(), pbxnum = sifirsiz(b.pbxnum), trunk = sifirsiz(b.trunk);
  if (!/^[\w.@+-]{3,64}$/.test(usercode)) throw new Error('API kullanıcı adı 3-64 karakter olmalı (harf, rakam, . _ - @).');
  if (pbxnum.length < 7 || pbxnum.length > 15) throw new Error('Santral numarasını rakamlarla yazın (ör. 8501234567).');
  if (trunk && (trunk.length < 7 || trunk.length > 15)) throw new Error('Dış hat numarasını rakamlarla yazın ya da boş bırakın.');
  const sure = Math.round(Number(b.ring_timeout || 20));
  if (!(sure >= 5 && sure <= 120)) throw new Error('Çalma süresi 5 ile 120 saniye arasında olmalı.');
  const sifre = String(b.sifre ?? '');
  if (sifre.length > 128 || /[\r\n]/.test(sifre)) throw new Error('API şifresi en fazla 128 karakter olabilir.');
  if (!sifre && !eski.sifre_enc) throw new Error('API şifresini yazın.');
  const wss = String(b.wss ?? '').trim();
  if (wss && !/^wss:\/\/[a-z0-9.-]+(:\d{2,5})?(\/[\w./-]*)?$/i.test(wss)) throw new Error('Tarayıcı telefonu adresi wss:// ile başlamalı (ör. wss://sip8.netsantral.com:8089/ws).');
  const sip_alan = String(b.sip_alan ?? '').trim().toLowerCase();
  if (sip_alan && !/^[a-z0-9.-]{3,120}$/.test(sip_alan)) throw new Error('SIP alan adı geçersiz.');
  return { usercode, pbxnum, trunk, ring_timeout: sure, sira: b.sira === 'of' ? 'of' : 'if', sifre_enc: sifre ? sifrele(sifre) : eski.sifre_enc,
    wss: wss && wss !== VARSAYILAN_WSS ? wss : '', sip_alan };
}
function dahiliOku(b, liste, kendiId) {
  const ext = String(b.ext ?? '').trim();
  if (!/^\d{2,6}$/.test(ext)) throw new Error('Dahili numarası yalnız rakamlardan oluşmalı, 2-6 haneli (ör. 125).');
  if (liste.some(d => d.ext === ext && d.id !== kendiId)) throw new Error(`Dahili ${ext} listede zaten var.`);
  const user_id = b.user_id ? String(b.user_id) : null;
  if (user_id && !D.al('users', user_id)) throw new Error('Seçilen kullanıcı bulunamadı.');
  // Ön ek: Netsantral > Giden Çağrı'da numaraya tanımlı ön ek. Dışarı aramada numaranın başına eklenir; arama o numaradan çıkar.
  const on_ek = String(b.on_ek ?? '').trim();
  if (on_ek && !/^\d{1,4}$/.test(on_ek)) throw new Error('Ön ek yalnız rakam olmalı, en çok 4 hane (ör. 9).');
  return { ext, user_id, not: String(b.not ?? '').trim().slice(0, 80), on_ek };
}
function dahiliGorunum(d) {
  const u = d.user_id ? D.al('users', d.user_id) : null;
  return { ...d, tarayici: Boolean(d.user_id && telefonlar()[d.user_id]), kullanici: u ? { id: u.id, first_name: u.first_name, last_name: u.last_name, role: u.role, is_active: u.is_active !== false } : null };
}
function gunluk(u, action, changes) {
  D.koy('audit_logs', { id: D.uuid(), user_id: u.id, action, entity_type: 'santral', entity_id: 'santral', changes, created_at: D.iso() });
}
const yasak = hata => hata(403, 'Bu ayarı yalnız yönetici değiştirebilir.');
// Deneme ve tıkla-ara için kişi başına dakikada en çok 6 arama.
const SIKLIK = new Map();
function cokSik(u) {
  const simdi = Date.now(), l = (SIKLIK.get(u.id) || []).filter(t => simdi - t < 60e3);
  if (l.length >= 6) return true;
  l.push(simdi); SIKLIK.set(u.id, l); return false;
}

module.exports = [
  ['GET', '/santral', ({ u, ok }) => {
    const a = ayarCozulmus(), benim = benimDahili(u);
    if (!yonetici(u)) return ok({ yonetici: false, hazir: hazir(a), benim: benim ? { ext: benim.ext } : null });
    return ok({ yonetici: true, hazir: hazir(a), eksik: eksikler(a), ayar: ayarGorunum(a), dahililer: dahililerAl().map(dahiliGorunum),
      sunucu_ip: sunucuIp(), son_deneme: D.kvAl('santral/son-deneme'), benim: benim ? { ext: benim.ext } : null });
  }],
  ['PUT', '/santral/ayar', ({ u, b, ok, hata }) => {
    if (!yonetici(u)) return yasak(hata);
    const eski = ayarAl();
    let yeni;
    try { yeni = ayarOku(b, eski); } catch (e) { return hata(422, e.message); }
    D.kvKoy('santral/ayar', { ...yeni, updated_at: D.iso(), updated_by: [u.first_name, u.last_name].filter(Boolean).join(' ') });
    gunluk(u, 'update', { santral: 'hesap ayarları', sifre_degisti: Boolean(b.sifre) });
    const a = ayarCozulmus();
    return ok({ ayar: ayarGorunum(a), hazir: hazir(a), eksik: eksikler(a) });
  }],
  ['POST', '/santral/dahililer', ({ u, b, ok, hata }) => {
    if (!yonetici(u)) return yasak(hata);
    let liste = dahililerAl(), d;
    if (liste.length >= 200) return hata(422, 'En fazla 200 dahili eklenebilir.');
    try { d = dahiliOku(b, liste); } catch (e) { return hata(422, e.message); }
    // Bir kullanıcının tek dahilisi olur: yeni atama eskisini boşa çıkarır.
    if (d.user_id) liste = liste.map(x => x.user_id === d.user_id ? { ...x, user_id: null } : x);
    const kayit = { id: D.uuid(), ...d, created_at: D.iso() };
    D.kvKoy('santral/dahililer', [...liste, kayit].sort((x, y) => Number(x.ext) - Number(y.ext)));
    gunluk(u, 'create', { dahili: d.ext, user_id: d.user_id });
    return ok({ dahililer: dahililerAl().map(dahiliGorunum) });
  }],
  ['PATCH', '/santral/dahililer/:id', ({ u, p, b, ok, hata }) => {
    if (!yonetici(u)) return yasak(hata);
    let liste = dahililerAl();
    const eski = liste.find(x => x.id === p.id); if (!eski) return hata(404, 'Dahili bulunamadı.');
    let d;
    try { d = dahiliOku({ ext: b.ext ?? eski.ext, user_id: b.user_id === undefined ? eski.user_id : b.user_id, not: b.not ?? eski.not, on_ek: b.on_ek ?? eski.on_ek }, liste, eski.id); } catch (e) { return hata(422, e.message); }
    if (d.user_id) liste = liste.map(x => x.user_id === d.user_id && x.id !== eski.id ? { ...x, user_id: null } : x);
    D.kvKoy('santral/dahililer', liste.map(x => x.id === eski.id ? { ...x, ...d } : x).sort((x, y) => Number(x.ext) - Number(y.ext)));
    gunluk(u, 'update', { dahili: d.ext, user_id: d.user_id });
    return ok({ dahililer: dahililerAl().map(dahiliGorunum) });
  }],
  ['DELETE', '/santral/dahililer/:id', ({ u, p, ok, hata }) => {
    if (!yonetici(u)) return yasak(hata);
    const liste = dahililerAl(), eski = liste.find(x => x.id === p.id); if (!eski) return hata(404, 'Dahili bulunamadı.');
    D.kvKoy('santral/dahililer', liste.filter(x => x.id !== p.id));
    gunluk(u, 'delete', { dahili: eski.ext });
    return ok({ dahililer: dahililerAl().map(dahiliGorunum) });
  }],
  // Deneme araması: seçilen dahiliyi çaldırır, açınca yazılan numarayı arar. Netgsm sonucu beklenir.
  ['POST', '/santral/deneme', async ({ u, b, ok, hata }) => {
    if (!yonetici(u)) return yasak(hata);
    const a = ayarCozulmus();
    if (!hazir(a)) return hata(422, `Önce hesabı bağlayın. Eksik: ${eksikler(a).join(', ')}.`);
    const ext = rakam(b.ext), numara = aranacak(b.numara);
    if (!/^\d{2,6}$/.test(ext)) return hata(422, 'Denenecek dahiliyi seçin.');
    if (!/^0\d{10}$/.test(numara)) return hata(422, 'Aranacak numarayı yazın (ör. 0532 123 45 67).');
    if (cokSik(u)) return hata(429, 'Çok sık deneme yapıldı. Bir dakika bekleyin.');
    const r = await ara(a, { ext, numara, bekle: true });
    D.kvKoy('santral/son-deneme', { ok: r.ok, tur: r.tur || null, mesaj: r.mesaj, ext, at: D.iso() });
    return ok(r);
  }],
  // ---- Tarayıcı telefonu: her kişinin kendi dahili şifresi (şifreli saklanır, yalnız sahibine döner) ----
  ['GET', '/santral/telefon', ({ u, ok }) => {
    const a = ayarAl(), benim = benimDahili(u);
    if (!hazir({ ...a, sifre: a.sifre_enc })) return ok({ enabled: false, reason: 'not-configured' });
    if (!benim) return ok({ enabled: false, reason: 'no-extension' });
    // Dahili değiştiyse eski dahilinin şifresi kullanılmaz
    const eski = telefonlar()[u.id] || {}, kayit = !eski.ext || eski.ext === benim.ext ? eski : {};
    const olagan = `${benim.ext}-${a.pbxnum}`, authUser = kayit.kullanici && !DAHILI_SANTRAL.test(kayit.kullanici) ? kayit.kullanici : olagan;
    const sifre = coz(kayit.sifre_enc);
    const wssUrl = a.wss || VARSAYILAN_WSS;
    const domain = a.sip_alan || new URL(wssUrl).hostname;
    if (!sifre) return ok({ enabled: false, reason: 'no-credentials', extension: benim.ext, authUser });
    return ok({ enabled: true, wssUrl, domain, extension: benim.ext, authUser, password: sifre, dialPrefix: benim.on_ek || '',
      displayName: [u.first_name, u.last_name].filter(Boolean).join(' ').slice(0, 60), iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }] });
  }],
  ['PUT', '/santral/telefon', ({ u, b, ok, hata }) => {
    const benim = benimDahili(u);
    if (!benim) return hata(422, 'Size tanımlı bir dahili yok. Yöneticiniz Santral sayfasında size bir dahili atamalı.');
    const sifre = String(b.sifre ?? '');
    const kullanici = String(b.kullanici ?? '').trim();
    if (sifre.length > 128 || /[\r\n]/.test(sifre)) return hata(422, 'Dahili şifresi en fazla 128 karakter olabilir.');
    if (kullanici && !/^[\w.+@-]{2,80}$/.test(kullanici)) return hata(422, 'SIP kullanıcı adı yalnız harf, rakam ve . _ + - @ içerebilir.');
    // "102-850…" biçimindeki ad dahili ile santral numarasından oluşur; başka bir numara yazılırsa santral girişi reddeder
    const olagan = `${benim.ext}-${ayarAl().pbxnum}`;
    if (DAHILI_SANTRAL.test(kullanici) && kullanici !== olagan) return hata(422, `SIP kullanıcı adı ${olagan} olmalı (dahili-santral numarası).`);
    const hepsi = telefonlar();
    if (!sifre) delete hepsi[u.id];
    else hepsi[u.id] = { sifre_enc: sifrele(sifre), kullanici: kullanici && kullanici !== olagan ? kullanici : undefined, ext: benim.ext, updated_at: D.iso() };
    D.kvKoy('santral/telefonlar', hepsi);
    gunluk(u, 'update', { santral: sifre ? 'tarayıcı telefonu şifresi kaydedildi' : 'tarayıcı telefonu şifresi silindi' });
    return ok({ ok: true });
  }],
  // Gelen aramada numaranın hangi müşteriye ait olduğu (son 10 haneyle eşleşir).
  ['GET', '/santral/numara/:tel', ({ p, ok }) => {
    const son10 = rakam(p.tel).slice(-10);
    if (son10.length < 10) return ok({ lead: null });
    const r = D.bir("SELECT veri FROM leads WHERE gsm LIKE ? ORDER BY COALESCE(last_event_at, created_at) DESC LIMIT 1", '%' + son10);
    if (!r) return ok({ lead: null });
    const l = JSON.parse(r.veri), c = l.contact || {};
    return ok({ lead: { id: l.id, ad: [c.first_name, c.last_name].filter(Boolean).join(' ') || c.full_name || l.title || '', asama: l.pipeline_stage || '' } });
  }],
  // Tarayıcı telefonundaki görüşmenin kaydı: müşteri kartına olay ve arama tablosuna satır yazar.
  ['POST', '/santral/arama-kaydi', ({ u, b, ok, hata }) => {
    const oturum = String(b.sessionId || '').replace(/[^\w.:-]/g, '').slice(0, 80);
    if (!oturum) return hata(400, 'Görüşme kimliği gerekli.');
    const tel = rakam(b.phone);
    if (tel.length < 10) return ok({ ok: true, atlandi: true });
    const yon = b.direction === 'inbound' ? 'inbound' : 'outbound';
    const sure = Math.min(86400, Math.max(0, Math.round(Number(b.durationSeconds) || 0)));
    const cevap = Boolean(b.answered);
    const tarihOku = (v, yedek) => { const t = Date.parse(String(v || '')); return Number.isFinite(t) ? new Date(t).toISOString() : yedek; };
    const simdi = D.iso(), basladi = tarihOku(b.startedAt, simdi), bitti = tarihOku(b.endedAt, simdi);
    let lead = b.leadId ? D.al('leads', String(b.leadId)) : null;
    if (lead && rakam(lead.contact && lead.contact.gsm_normalized).slice(-10) !== tel.slice(-10)) lead = null;
    if (!lead) { const r = D.bir('SELECT veri FROM leads WHERE gsm LIKE ? ORDER BY COALESCE(last_event_at, created_at) DESC LIMIT 1', '%' + tel.slice(-10)); lead = r ? JSON.parse(r.veri) : null; }
    const not = String(b.not ?? '').trim().slice(0, 2000);
    const id = `tel-${u.id}-${oturum}`.slice(0, 160);
    const benim = benimDahili(u);
    const kayit = { id, user_id: u.id, lead_id: lead ? lead.id : null, telefon: tel, yon, cevaplandi: cevap, sure, basladi, bitti, dahili: benim ? benim.ext : null, not };
    const vardi = D.bir('SELECT id FROM santral_aramalar WHERE id=?', id);
    D.calistir(`INSERT INTO santral_aramalar (id, user_id, lead_id, telefon, yon, cevaplandi, sure, basladi, veri) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET veri=excluded.veri, lead_id=excluded.lead_id`, id, u.id, kayit.lead_id, tel, yon, cevap ? 1 : 0, sure, basladi, JSON.stringify(kayit));
    if (lead && !vardi) {
      const dk = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const ozet = `${yon === 'inbound' ? 'Gelen' : 'Giden'} arama${cevap ? ' · ' + dk(sure) : ' · cevaplanmadı'}${benim ? ' · Dahili ' + benim.ext : ''}${not ? ' — ' + not : ''}`;
      D.koy('events', { id: D.uuid(), lead_id: lead.id, contact_id: lead.contact_id, project_id: lead.project_id, campaign_id: lead.campaign_id, actor_user_id: u.id,
        actor: { id: u.id, first_name: u.first_name, last_name: u.last_name }, event_type: cevap ? 'CALL_REACHED' : 'CALL_NOT_REACHED', source: 'USER', summary: ozet,
        payload: { direction: yon, duration_seconds: sure, ext: benim ? benim.ext : null, provider: 'netsantral-tarayici', notes: not || undefined,
          call_duration_bucket: !cevap ? undefined : sure < 30 ? 'UNDER_30S' : sure <= 120 ? '30S_2M' : 'OVER_2M' },
        occurred_at: basladi, created_at: simdi });
      lead.last_event_at = simdi; lead.updated_at = simdi; D.koy('leads', lead);
    } else if (lead && vardi && not) {
      // not sonradan yazıldıysa olay özetine eklenir
      const e = D.bir("SELECT veri FROM events WHERE lead_id=? AND json_extract(veri,'$.payload.provider')='netsantral-tarayici' ORDER BY created_at DESC LIMIT 1", lead.id);
      if (e) { const o = JSON.parse(e.veri); if (!(o.payload || {}).notes) { o.payload = { ...(o.payload || {}), notes: not }; o.summary = `${o.summary} — ${not}`; D.koy('events', o); } }
    }
    return ok({ ok: true, lead_id: kayit.lead_id });
  }],
  // Tıkla-ara: oturumdaki kişinin dahilisini çaldırır, açınca müşteriyi arar.
  ['POST', '/santral/ara', async ({ u, b, ok, hata }) => {
    const a = ayarCozulmus();
    if (!hazir(a)) return hata(422, 'Santral henüz bağlanmamış. Yöneticinizden Santral sayfasını doldurmasını isteyin.');
    const benim = benimDahili(u);
    if (!benim) return hata(422, 'Size tanımlı bir dahili yok. Yöneticinizden Santral sayfasında dahilinizi atamasını isteyin.');
    const lead = b.lead_id ? D.al('leads', b.lead_id) : null;
    if (b.lead_id && !lead) return hata(404, 'Müşteri bulunamadı.');
    const numara = aranacak(lead ? lead.contact && lead.contact.gsm_normalized : b.numara);
    if (!/^0\d{10}$/.test(numara)) return hata(422, 'Bu kayıtta aranabilir bir telefon numarası yok.');
    if (cokSik(u)) return hata(429, 'Çok sık arama başlatıldı. Bir dakika bekleyin.');
    const r = await ara(a, { ext: benim.ext, numara });
    if (!r.ok) return hata(502, r.mesaj);
    if (lead) {
      const simdi = D.iso();
      D.koy('events', { id: D.uuid(), lead_id: lead.id, contact_id: lead.contact_id, project_id: lead.project_id, campaign_id: lead.campaign_id, actor_user_id: u.id,
        actor: { id: u.id, first_name: u.first_name, last_name: u.last_name }, event_type: 'CALL_ATTEMPTED', source: 'USER', summary: `Santral üzerinden arama başlatıldı · Dahili ${benim.ext}`, payload: { provider: 'netsantral', ext: benim.ext }, occurred_at: simdi, created_at: simdi });
      lead.last_event_at = simdi; lead.updated_at = simdi; D.koy('leads', lead);
    }
    return ok({ ok: true, mesaj: `Dahiliniz (${benim.ext}) çalıyor; açınca müşteri aranır.`, ext: benim.ext });
  }],
];
module.exports._test = { getirDegistir: fn => { getir = fn || ((...a) => fetch(...a)); }, aranacak, kabulMu, hataMetni, sifrele, coz };
