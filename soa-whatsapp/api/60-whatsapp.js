// WhatsApp: hatlar, sohbetler, mesajlar. Mesajlaşmayı aynı sunucudaki WhatsApp motoru (Evolution API) yürütür.
// Motorun adresi ve anahtarı veri klasöründeki whatsapp.json dosyasındadır (kur.sh yazar); dosya yoksa ekran "kurulmadı" der.
// Gelen mesaj iki yoldan alınır: motor anında bildirir, ayrıca kaçan olmasın diye düzenli aralıkla motorun kayıtlarına bakılır.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const D = require('../db');

D.db.exec(`CREATE TABLE IF NOT EXISTS wa_hat (id TEXT PRIMARY KEY, ad TEXT NOT NULL, numara TEXT DEFAULT '', profil TEXT DEFAULT '', durum TEXT DEFAULT 'kapali', kisiler TEXT DEFAULT '[]', gorulen INTEGER DEFAULT 0, olustu TEXT);
  CREATE TABLE IF NOT EXISTS wa_sohbet (id TEXT PRIMARY KEY, hat TEXT NOT NULL, tel TEXT NOT NULL, gizli INTEGER DEFAULT 0, ad TEXT DEFAULT '', son_zaman INTEGER DEFAULT 0, son_metin TEXT DEFAULT '', son_yon TEXT DEFAULT '', okunmamis INTEGER DEFAULT 0);
  CREATE INDEX IF NOT EXISTS wa_sohbet_zaman ON wa_sohbet(hat, son_zaman);
  CREATE TABLE IF NOT EXISTS wa_mesaj (hat TEXT NOT NULL, id TEXT NOT NULL, sohbet TEXT NOT NULL, yon TEXT NOT NULL, tur TEXT NOT NULL, metin TEXT DEFAULT '', durum TEXT DEFAULT '', gonderen TEXT DEFAULT '', ilk INTEGER DEFAULT 0, zaman INTEGER NOT NULL, jid TEXT DEFAULT '', veri TEXT DEFAULT '{}', PRIMARY KEY (hat, id));
  CREATE INDEX IF NOT EXISTS wa_mesaj_sohbet ON wa_mesaj(sohbet, zaman);
  CREATE TABLE IF NOT EXISTS wa_gizli (hat TEXT, lid TEXT, tel TEXT, PRIMARY KEY (hat, lid));
  CREATE INDEX IF NOT EXISTS wa_mesaj_hat ON wa_mesaj(hat, zaman);
  CREATE TABLE IF NOT EXISTS wa_foto (sohbet TEXT PRIMARY KEY, dosya TEXT DEFAULT '', zaman INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS wa_ai_sohbet (sohbet TEXT PRIMARY KEY, durum TEXT NOT NULL, an INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS wa_hazir (id TEXT PRIMARY KEY, ad TEXT NOT NULL, metin TEXT NOT NULL);`);
// Sonradan eklenen sütunlar. herkes=1: hattı bütün ekip görür; 0: yalnız seçilen kişiler ve yöneticiler
const sutun = D.hepsi('PRAGMA table_info(wa_hat)').map(x => x.name);
if (!sutun.includes('herkes')) D.db.exec("ALTER TABLE wa_hat ADD COLUMN herkes INTEGER DEFAULT 1; UPDATE wa_hat SET herkes = (kisiler = '[]')");
if (!sutun.includes('baglandi')) D.db.exec('ALTER TABLE wa_hat ADD COLUMN baglandi INTEGER DEFAULT 0');

const KLASOR = path.dirname(D.DB_PATH || process.env.SOA_DB || path.join(__dirname, '..', '..', 'data', 'soa.db'));
const AYAR_DOSYA = process.env.WA_AYAR || path.join(KLASOR, 'whatsapp.json'), MEDYA = path.join(KLASOR, 'whatsapp-medya');
const EN_BUYUK = 16 * 1024 * 1024, GUN = 86400e3;
const YONETICI = ['OWNER', 'ADMIN'];
let ayar = null; try { ayar = JSON.parse(fs.readFileSync(AYAR_DOSYA, 'utf8')); } catch { /* kurulmadı */ }

class Hata extends Error { constructor(kod, m, ek) { super(m); this.kod = kod; Object.assign(this, ek); } }
const yonetici = u => YONETICI.includes(u.role);
const uyari = (nerede, e) => console.warn('WhatsApp', nerede + ':', e.message);

// ---------- motor ----------
async function motor(yontem, yol, govde, sure = 20e3) {
  if (!ayar) throw new Hata(503, 'WhatsApp bu sunucuda henüz kurulmadı.');
  let r;
  try { r = await fetch(ayar.adres + yol, { method: yontem, headers: { apikey: ayar.anahtar, 'content-type': 'application/json' }, body: govde ? JSON.stringify(govde) : undefined, signal: AbortSignal.timeout(sure) }); }
  catch (e) { throw new Hata(503, e.name === 'TimeoutError' ? 'WhatsApp zamanında yanıt vermedi. Birazdan yeniden deneyin.' : 'WhatsApp motoruna ulaşılamadı. Birazdan yeniden deneyin.', { gecici: true }); }
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  const m = [j?.response?.message, j?.message, j?.error].flat(3).map(x => typeof x === 'string' ? x : x && x.exists === false ? 'yok' : '').filter(Boolean).join(' ');
  if (/\byok\b|exists.*false/i.test(m)) throw new Hata(422, 'Bu numara WhatsApp kullanmıyor.');
  if (/connection closed|not connected|disconnected/i.test(m)) throw new Hata(409, 'WhatsApp hattı bağlı değil. Hattı yeniden bağlayın.');
  throw new Hata(r.status === 404 ? 404 : 502, r.status === 404 ? 'Hat WhatsApp motorunda bulunamadı.' : 'WhatsApp işlemi kabul etmedi. Birazdan yeniden deneyin.', { ham: m.slice(0, 200) });
}
const OLAYLAR = ['CONNECTION_UPDATE', 'QRCODE_UPDATED', 'MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'MESSAGES_EDITED', 'MESSAGES_DELETE', 'MESSAGES_SET'];
const kanca = () => ({ enabled: true, url: ayar.kanca, byEvents: false, base64: true, headers: { authorization: 'Bearer ' + ayar.sir }, events: OLAYLAR });
const y = encodeURIComponent;

// ---------- değişiklik bildirimi: açık ekranlar bekler, yeni bir şey olunca hemen yanıt alır ----------
const gelenDinle = new Set(); // yeni müşteri mesajını bekleyenler (AI asistan)
let surum = 0; const ACILIS = crypto.randomBytes(3).toString('hex'), bekleyen = new Set(); let sonGelen = null;
const surumAl = () => ACILIS + '-' + surum;
function degisti() { surum++; for (const f of [...bekleyen]) f(); }

// ---------- hat ve yetki ----------
const hatlar = () => D.hepsi('SELECT * FROM wa_hat ORDER BY olustu').map(h => ({ ...h, kisiler: JSON.parse(h.kisiler || '[]') }));
const hatAl = id => hatlar().find(h => h.id === id);
const gorur = (h, u) => yonetici(u) || !!h.herkes || h.kisiler.includes(u.id);
const benimHatlar = u => hatlar().filter(h => gorur(h, u));
function sohbetAl(id, u) { const s = D.bir('SELECT * FROM wa_sohbet WHERE id=?', String(id)), h = s && hatAl(s.hat); if (!h || !gorur(h, u)) throw new Hata(404, 'Sohbet bulunamadı.'); return s; }
const okunmamis = u => { const l = benimHatlar(u).map(h => h.id); return l.length ? D.bir(`SELECT COUNT(*) n FROM wa_sohbet WHERE okunmamis>0 AND hat IN (${l.map(() => '?')})`, ...l).n : 0; };

// ---------- numara ----------
const rakam = v => String(v ?? '').replace(/\D/g, '');
function telAl(v) {
  let d = rakam(v); if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = '90' + d.slice(1); else if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  return /^\d{10,15}$/.test(d) ? d : '';
}
// Müşteri, numarasıyla bulunur; aynı numaralı birden çok kayıtta son işlem gören alınır
function musteriler(teller) {
  const o = new Map(), l = [...new Set(teller)].filter(Boolean); if (!l.length) return o;
  const p = l.flatMap(t => ['+' + t, t]);
  for (const r of D.hepsi(`SELECT veri FROM leads WHERE gsm IN (${p.map(() => '?')}) ORDER BY COALESCE(last_event_at, created_at)`, ...p)) { const x = JSON.parse(r.veri); o.set(rakam(x.contact?.gsm_normalized), x); }
  return o;
}
const adYaz = c => [c?.first_name, c?.last_name].filter(Boolean).join(' ');

// WhatsApp bazen numara yerine gizli kimlik (…@lid) gönderir; eşleşme öğrenilince sohbet gerçek numaraya taşınır
function karsiTaraf(hat, k, veri) {
  const ham = String(k?.remoteJid || ''); if (!ham.endsWith('@lid')) return { tel: rakam(ham.split('@')[0].split(':')[0]), gizli: 0 };
  const lid = rakam(ham.split('@')[0]), kendi = hatAl(hat)?.numara;
  const pn = [k.remoteJidAlt, k.senderPn, veri?.senderPn, veri?.remoteJidAlt].map(v => String(v || '')).find(v => v.endsWith('@s.whatsapp.net') && rakam(v.split('@')[0].split(':')[0]) !== kendi);
  if (pn) { const tel = rakam(pn.split('@')[0].split(':')[0]); gizliEsle(hat, lid, tel); return { tel, gizli: 0 }; }
  const b = D.bir('SELECT tel FROM wa_gizli WHERE hat=? AND lid=?', hat, lid);
  return b ? { tel: b.tel, gizli: 0 } : { tel: lid, gizli: 1 };
}
function gizliEsle(hat, lid, tel) {
  if (!lid || !tel || lid === tel) return;
  D.calistir('INSERT INTO wa_gizli (hat, lid, tel) VALUES (?,?,?) ON CONFLICT(hat, lid) DO UPDATE SET tel=excluded.tel', hat, lid, tel);
  const eski = D.bir('SELECT * FROM wa_sohbet WHERE id=? AND gizli=1', hat + '~' + lid); if (!eski) return;
  const yeni = hat + '~' + tel;
  sohbetAc(hat, tel, 0, eski.ad); D.calistir('UPDATE wa_mesaj SET sohbet=? WHERE sohbet=?', yeni, eski.id); D.calistir('DELETE FROM wa_sohbet WHERE id=?', eski.id);
  D.calistir('UPDATE wa_sohbet SET okunmamis=okunmamis+? WHERE id=?', eski.okunmamis, yeni); ozetle(yeni);
}
function sohbetAc(hat, tel, gizli = 0, ad = '') {
  const id = hat + '~' + tel;
  D.calistir(`INSERT INTO wa_sohbet (id, hat, tel, gizli, ad) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ad=CASE WHEN excluded.ad<>'' THEN excluded.ad ELSE wa_sohbet.ad END`, id, hat, tel, gizli, ad || '');
  return id;
}
const TUR_AD = { resim: '📷 Fotoğraf', video: '🎬 Video', ses: '🎤 Ses', belge: '📄 Belge', cikartma: 'Çıkartma' };
// Asistanın temsilciye devrettiği sohbete ekipten biri yazınca bekleme biter
const temsilciYazdi = id => D.calistir("UPDATE wa_ai_sohbet SET durum='insan', an=? WHERE sohbet=? AND durum='devir'", Date.now(), id);
function ozetle(id) {
  const m = D.bir('SELECT * FROM wa_mesaj WHERE sohbet=? ORDER BY zaman DESC, rowid DESC LIMIT 1', id); if (!m) return;
  const v = JSON.parse(m.veri), metin = v.silindi ? 'Bu mesaj silindi' : m.metin || (m.tur === 'belge' && v.medya?.ad ? '📄 ' + v.medya.ad : TUR_AD[m.tur]) || '';
  D.calistir('UPDATE wa_sohbet SET son_zaman=?, son_metin=?, son_yon=? WHERE id=?', m.zaman, metin.slice(0, 200), m.yon, id);
}

// ---------- mesaj içeriği ----------
const ZARF = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage', 'editedMessage', 'deviceSentMessage'];
const TUR = { imageMessage: 'resim', videoMessage: 'video', ptvMessage: 'video', audioMessage: 'ses', documentMessage: 'belge', stickerMessage: 'cikartma' };
function ac(m) { let c = m && typeof m === 'object' ? m : {}; for (let i = 0; i < 5; i++) { const z = ZARF.find(k => c[k]?.message); if (!z) break; c = { ...c[z].message, ...(c.base64 ? { base64: c.base64 } : {}) }; } return c; }
const icerikAdi = m => Object.keys(m).find(k => !['messageContextInfo', 'senderKeyDistributionMessage', 'base64', 'mediaUrl'].includes(k)) || '';
function metinAl(m) {
  const k = m.locationMessage || m.liveLocationMessage; if (k) return `📍 Konum${k.name || k.address ? ': ' + [k.name, k.address].filter(Boolean).join(' · ') : ''}\nhttps://maps.google.com/?q=${k.degreesLatitude},${k.degreesLongitude}`;
  const kisi = c => `👤 ${c.displayName || 'Kişi'}${(String(c.vcard || '').match(/^TEL[^:]*:(.+)$/m) || [])[1] ? ' · ' + String(c.vcard).match(/^TEL[^:]*:(.+)$/m)[1].trim() : ''}`;
  if (m.contactMessage) return kisi(m.contactMessage); if (m.contactsArrayMessage) return (m.contactsArrayMessage.contacts || []).map(kisi).join('\n');
  const a = m.pollCreationMessage || m.pollCreationMessageV2 || m.pollCreationMessageV3; if (a) return `📊 ${a.name || 'Anket'}\n${(a.options || []).map(o => '• ' + o.optionName).join('\n')}`;
  const t = m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || m.documentMessage?.caption || m.buttonsResponseMessage?.selectedDisplayText || m.listResponseMessage?.title || m.templateButtonReplyMessage?.selectedDisplayText || m.interactiveResponseMessage?.body?.text;
  return t || (icerikAdi(m) in TUR ? '' : 'Bu mesaj türü burada gösterilemiyor; telefondan bakın.');
}
const dosyaAdi = (ad, mime) => String(ad || '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/^\.+/, '').slice(0, 120) || 'dosya.' + (mime.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'bin');
function medyaYaz(buf, mime, ad) {
  const id = crypto.randomBytes(16).toString('hex'), m = /^[a-z]+\/[a-z0-9.+-]+/i.exec(mime || '')?.[0].toLowerCase() || 'application/octet-stream';
  fs.mkdirSync(MEDYA, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(MEDYA, id), buf, { mode: 0o600 });
  return { id, mime: m, ad: dosyaAdi(ad, m), boyut: buf.length };
}
const b64 = s => Buffer.from(String(s).replace(/^data:[^,]+,/, ''), 'base64');

// ---------- kaydetme ----------
const SIRA = { hata: 0, bekliyor: 1, gonderildi: 2, iletildi: 3, okundu: 4 };
const DURUM = { ERROR: 'hata', PENDING: 'bekliyor', SERVER_ACK: 'gonderildi', DELIVERY_ACK: 'iletildi', READ: 'okundu', PLAYED: 'okundu' };
const erken = new Map(); // mesaj kaydından önce gelen durumlar
const zamanMs = t => { const n = Number(t?.low ?? t); return n > 0 ? (n < 1e12 ? n * 1000 : n) : Date.now(); };
const mesajAl = (hat, id) => D.bir('SELECT * FROM wa_mesaj WHERE hat=? AND id=?', hat, String(id));
const veriYaz = (hat, id, fn) => { const m = mesajAl(hat, id); if (!m) return null; const v = JSON.parse(m.veri); fn(v); D.calistir('UPDATE wa_mesaj SET veri=? WHERE hat=? AND id=?', JSON.stringify(v), hat, id); return m; };
function durumYaz(hat, id, durum) {
  if (!durum) return false; const m = mesajAl(hat, id);
  if (!m) { erken.set(hat + id, durum); if (erken.size > 500) erken.delete(erken.keys().next().value); return false; }
  if (m.yon !== 'giden' || m.durum === durum || (durum !== 'hata' && (SIRA[m.durum] ?? -1) >= SIRA[durum]) || (durum === 'hata' && SIRA[m.durum] >= 3)) return false;
  D.calistir('UPDATE wa_mesaj SET durum=? WHERE hat=? AND id=?', durum, hat, id); return true;
}
/** Bir WhatsApp mesajını kaydeder. Aynı mesaj ikinci kez gelirse kayıt çoğalmaz. Yeni mesajsa true döner. */
function mesajYaz(hat, d, { gecmis = false } = {}) {
  const k = d?.key, jid = String(k?.remoteJid || '');
  if (!k?.id || !d.message || !/@(s\.whatsapp\.net|lid|c\.us)$/.test(jid)) return false; // grup, durum ve kanal alınmaz
  const m = ac(d.message), ic = icerikAdi(m); if (!ic || ['protocolMessage', 'keepInChatMessage', 'pollUpdateMessage'].includes(ic)) return false;
  const { tel, gizli } = karsiTaraf(hat, k, d); if (!tel || tel === '0') return false;
  if (m.reactionMessage) { const t = veriYaz(hat, m.reactionMessage.key?.id, v => { v.tepki = { ...v.tepki, [k.fromMe ? 'ben' : 'o']: m.reactionMessage.text || undefined }; }); return !!t; }
  if (mesajAl(hat, k.id)) return false;
  const yon = k.fromMe ? 'giden' : 'gelen', tur = TUR[ic] || 'metin', b = m[ic] || {}, zaman = zamanMs(d.messageTimestamp), veri = {};
  if (tur !== 'metin') {
    const ham = m.base64 || d.message.base64 || d.base64; veri.medya = { mime: String(b.mimetype || '').split(';')[0], ad: b.fileName || '', boyut: Number(b.fileLength?.low ?? b.fileLength) || 0 };
    if (ham) try { veri.medya = medyaYaz(b64(ham), b.mimetype, b.fileName); } catch (e) { uyari('dosya yazılamadı', e); }
  }
  const c = d.contextInfo || b.contextInfo; if (c?.quotedMessage) { const q = ac(c.quotedMessage); veri.alinti = { id: c.stanzaId || '', metin: (metinAl(q) || TUR_AD[TUR[icerikAdi(q)]] || '').slice(0, 200) }; }
  const ad = !k.fromMe && d.pushName && !/^\d+$/.test(d.pushName) ? String(d.pushName).slice(0, 100) : '', durum = k.fromMe ? erken.get(hat + k.id) || DURUM[d.status] || 'gonderildi' : '';
  erken.delete(hat + k.id);
  const s = sohbetAc(hat, tel, gizli, ad);
  D.calistir('INSERT INTO wa_mesaj (hat, id, sohbet, yon, tur, metin, durum, zaman, jid, veri) VALUES (?,?,?,?,?,?,?,?,?,?)', hat, k.id, s, yon, tur, metinAl(m).slice(0, 20000), durum, zaman, jid, JSON.stringify(veri));
  // Telefondan yanıtlanan sohbet okunmuş sayılır
  if (!gecmis) D.calistir(yon === 'gelen' ? 'UPDATE wa_sohbet SET okunmamis=okunmamis+1 WHERE id=?' : 'UPDATE wa_sohbet SET okunmamis=0 WHERE id=?', s);
  ozetle(s); if (!gecmis && yon === 'giden') temsilciYazdi(s);
  if (!gecmis && yon === 'gelen' && Date.now() - zaman < 10 * 60e3) for (const f of gelenDinle) setImmediate(f, s);
  if (!gecmis) { if (yon === 'gelen' && Date.now() - zaman < 10 * 60e3) sonGelen = { hat, sohbet: s, id: k.id }; kartaYaz(tel, yon, zaman); }
  return true;
}
// Müşteri kartının geçmişine günde bir satır (yön başına) yazar ve "son temas"ı ilerletir
function kartaYaz(tel, yon, zaman, u = null) {
  try {
    const l = musteriler([tel]).get(tel); if (!l) return;
    const an = new Date(zaman).toISOString(), gun = new Date(zaman + 3 * 3600e3).toISOString().slice(0, 10), id = `wa-${l.id}-${gun}-${yon}`;
    if (!D.al('events', id)) D.koy('events', { id, lead_id: l.id, contact_id: l.contact_id, project_id: l.project_id, campaign_id: l.campaign_id, actor_user_id: u?.id || null, actor: u ? { id: u.id, first_name: u.first_name, last_name: u.last_name } : null,
      event_type: 'WHATSAPP', source: u ? 'USER' : 'SYSTEM', summary: yon === 'gelen' ? 'Müşteri WhatsApp’tan yazdı' : 'WhatsApp’tan mesaj gönderildi', payload: {}, created_at: an });
    if (!l.last_event_at || Date.parse(l.last_event_at) < zaman - 60e3) { const g = D.al('leads', l.id); g.last_event_at = an; D.koy('leads', g); }
  } catch (e) { uyari('karta yazılamadı', e); }
}

// ---------- motordan gelen olaylar ----------
const qr = new Map(); // hat -> { resim, an }
function durumKoy(hat, durum, ek = {}) {
  const h = hatAl(hat); if (!h) return;
  D.calistir('UPDATE wa_hat SET durum=?, numara=?, profil=? WHERE id=?', durum, ek.numara || h.numara, ek.profil || h.profil, hat);
  if (durum === 'acik') { qr.delete(hat); if (h.durum !== 'acik') D.calistir('UPDATE wa_hat SET baglandi=? WHERE id=?', Date.now(), hat); } if (durum !== h.durum) degisti();
}
const durumCevir = s => ({ open: 'acik', connecting: 'baglaniyor' }[s] || 'kapali');
function olay(g) {
  const hat = String(g?.instance || ''), d = g?.data; if (!hatAl(hat) || !d) return;
  const ad = String(g.event || '').toLowerCase().replace(/_/g, '.');
  if (ad === 'connection.update') return durumKoy(hat, durumCevir(d.state), { numara: d.wuid ? rakam(String(d.wuid).split('@')[0].split(':')[0]) : '', profil: String(d.profileName || '').slice(0, 100) });
  if (ad === 'qrcode.updated') { if (d.qrcode?.base64) { qr.set(hat, { resim: d.qrcode.base64, an: Date.now() }); durumKoy(hat, 'baglaniyor'); } return; }
  let n = 0;
  D.islem(() => {
    const l = Array.isArray(d) ? d : [d];
    if (ad === 'messages.upsert') for (const x of l) n += mesajYaz(hat, x) ? 1 : 0;
    else if (ad === 'messages.set') for (const x of [...l].sort((a, b) => zamanMs(a.messageTimestamp) - zamanMs(b.messageTimestamp))) n += mesajYaz(hat, x, { gecmis: true }) ? 1 : 0;
    else if (ad === 'messages.update') for (const x of l) n += durumYaz(hat, x.keyId || x.key?.id, DURUM[x.status]) ? 1 : 0;
    else if (ad === 'messages.edited' || ad === 'messages.delete') for (const x of l) {
      const sil = ad === 'messages.delete' || x.type === 'REVOKE' || x.type === 0, id = x.key?.id || (ad === 'messages.delete' ? x.id : ''), yeni = !sil && x.editedMessage ? metinAl(ac(x.editedMessage)) : ''; if (!sil && !yeni) continue;
      const m = id && veriYaz(hat, id, v => { if (sil) { v.silindi = true; } else v.duzenlendi = true; }); if (!m) continue;
      if (!sil) D.calistir('UPDATE wa_mesaj SET metin=? WHERE hat=? AND id=?', yeni, hat, id); ozetle(m.sohbet); n++;
    }
  });
  if (n) degisti();
}
function dinle() {
  // Motor başka sunucudaysa haberler tünelden gelir: dinlenen adres (ayar.dinle) motorun bildiği adresten farklıdır
  const u = new URL(ayar.kanca), yer = ayar.dinle || u.hostname, bek = Buffer.from('Bearer ' + ayar.sir);
  const s = http.createServer((q, r) => {
    const son = (k, m = '') => { r.writeHead(k); r.end(m); };
    if (q.method === 'GET' && q.url === '/saglik') return son(200, 'tamam');
    const a = Buffer.from(String(q.headers.authorization || '')); if (q.method !== 'POST' || a.length !== bek.length || !crypto.timingSafeEqual(a, bek)) { q.resume(); return son(401); }
    const p = []; let n = 0; q.on('data', c => { n += c.length; if (n > 100e6) { son(413); q.destroy(); } else p.push(c); });
    q.on('end', () => { let g; try { g = JSON.parse(Buffer.concat(p)); } catch { return son(400); } try { olay(g); son(200); } catch (e) { uyari('olay işlenemedi', e); son(500); } });
  });
  // Sunucu açılışında motorun ağı CRM'den sonra kalkabilir: hazır olana kadar yeniden denenir
  s.on('error', e => { if (!dinle.soylendi) uyari('dinleyici bekliyor', e); dinle.soylendi = true; setTimeout(() => s.listen(+u.port, yer), 10e3).unref(); });
  s.on('listening', () => { dinle.soylendi = false; console.log('WhatsApp dinleyicisi hazır'); });
  s.listen(+u.port, yer); s.unref();
}

// ---------- düzenli kontrol ----------
let calisiyor = false, motorVar = null;
async function kontrol(tamamla) {
  if (calisiyor) return; calisiyor = true;
  try {
    const l = await motor('GET', '/instance/fetchInstances'); motorVar = true;
    for (const h of hatlar()) {
      const i = (Array.isArray(l) ? l : []).find(x => (x.name || x.instance?.instanceName) === h.id); if (!i) { durumKoy(h.id, 'kapali'); continue; }
      const d = durumCevir(i.connectionStatus || i.instance?.state); durumKoy(h.id, d, { numara: rakam(String(i.ownerJid || '').split('@')[0].split(':')[0]), profil: String(i.profileName || '').slice(0, 100) });
      if (tamamla && d === 'acik') await tamamlaHat(h).catch(e => uyari('eksik mesaj kontrolü', e));
    }
  } catch (e) { if (motorVar !== false) uyari('motor', e); motorVar = false; } finally { calisiyor = false; }
}
async function tamamlaHat(h) {
  const simdi = Date.now(), bas = (h.gorulen || Date.parse(h.olustu) || simdi) - 10 * 60e3, l = [];
  for (let s = 1; s <= 20; s++) {
    const r = await motor('POST', '/chat/findMessages/' + y(h.id), { where: { messageTimestamp: { gte: new Date(bas).toISOString(), lte: new Date(simdi + 60e3).toISOString() } }, page: s, offset: 100 });
    l.push(...(r?.messages?.records || [])); if (s >= (r?.messages?.pages || 1)) break;
  }
  let n = 0;
  D.islem(() => { for (const x of l.reverse()) { if (mesajYaz(h.id, x)) n++; for (const g of x.MessageUpdate || []) if (durumYaz(h.id, x.key?.id, DURUM[g.status])) n++; } });
  D.calistir('UPDATE wa_hat SET gorulen=? WHERE id=?', simdi, h.id); if (n) degisti();
}
if (ayar && !process.env.WA_BEKLE) {
  dinle();
  const ilk = async () => { await kontrol(true); for (const h of hatlar()) await motor('POST', '/webhook/set/' + y(h.id), { webhook: kanca() }).catch(e => uyari('bildirim adresi', e)); };
  setTimeout(ilk, 3000).unref(); let t = 0; setInterval(() => kontrol(++t % 3 === 0), 60e3).unref();
}

// ---------- gönderme ----------
const sira = new Map(); // hat başına tek sıra: mesajlar arasında en az 1,2 sn
function siraya(hat, fn) {
  const o = sira.get(hat) || { p: Promise.resolve(), n: 0 }; if (o.n >= 20) throw new Hata(429, 'Bu hatta sırada bekleyen çok mesaj var. Birazdan yeniden deneyin.');
  o.n++; const p = o.p.then(fn); o.p = p.catch(() => {}).then(() => new Promise(r => setTimeout(r, 1200))); p.catch(() => {}).finally(() => o.n--); sira.set(hat, o); return p;
}
function hedef(b, u) {
  if (b.sohbet) { const s = sohbetAl(b.sohbet, u); return { hat: hatAl(s.hat), tel: s.tel, gizli: s.gizli, sohbet: s.id }; }
  const h = hatAl(String(b.hat || '')); if (!h || !gorur(h, u)) throw new Hata(422, 'Gönderecek hattı seçin.');
  const tel = telAl(b.tel); if (!tel) throw new Hata(422, 'Geçerli bir telefon numarası yazın (ör. 0532 123 45 67).');
  return { hat: h, tel, gizli: 0, sohbet: h.id + '~' + tel };
}
const GUNLUK = 40;
// Hiç yazışılmamış kişilere günde en çok 40 ilk mesaj: WhatsApp'ın numarayı kısıtlamaması için
function ilkMi(h) {
  if (D.bir('SELECT 1 FROM wa_mesaj WHERE sohbet=? LIMIT 1', h.sohbet)) return 0;
  const bas = new Date(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10) + 'T00:00:00+03:00').getTime();
  if (D.bir('SELECT COUNT(*) n FROM wa_mesaj WHERE hat=? AND ilk=1 AND zaman>=?', h.hat.id, bas).n >= GUNLUK) throw new Hata(429, `Bu hattan bugün ${GUNLUK} yeni kişiye yazıldı. WhatsApp numarayı kısıtlamasın diye yarın devam edin.`);
  return 1;
}
async function gonder(b, u, { tur, metin, medya = null, yol, govde, ai = false }) {
  const h = hedef(b, u); if (h.hat.durum === 'kapali') throw new Hata(409, 'Bu WhatsApp hattı bağlı değil. Yönetici, Bağlantılar bölümünden yeniden bağlamalı.');
  const ilk = ilkMi(h), al = b.alinti && mesajAl(h.hat.id, b.alinti), alinti = al && al.sohbet === h.sohbet ? al : null;
  if (alinti) govde.quoted = { key: { id: alinti.id, remoteJid: alinti.jid, fromMe: alinti.yon === 'giden' }, message: { conversation: alinti.metin || TUR_AD[alinti.tur] || '' } };
  const r = await siraya(h.hat.id, () => motor('POST', `/message/${yol}/${y(h.hat.id)}`, { number: h.gizli ? h.tel + '@lid' : h.tel, ...govde }, 60e3));
  const id = r?.key?.id; if (!id) throw new Hata(502, 'WhatsApp mesajı aldığını doğrulamadı. Yeniden göndermeden önce telefondan kontrol edin.');
  const jid = String(r.key.remoteJid || ''), lid = jid.endsWith('@lid') ? rakam(jid.split('@')[0]) : '';
  const kim = [u.first_name, u.last_name].filter(Boolean).join(' '), veri = { ...(ai ? { ai: true } : {}), ...(medya ? { medya } : {}), ...(alinti ? { alinti: { id: alinti.id, metin: (alinti.metin || TUR_AD[alinti.tur] || '').slice(0, 200) } } : {}) }, zaman = zamanMs(r.messageTimestamp);
  D.islem(() => {
    if (lid && !h.gizli) gizliEsle(h.hat.id, lid, h.tel);
    sohbetAc(h.hat.id, h.tel, h.gizli);
    // Motorun kendi bildirimi yanıttan önce gelmiş olabilir: o kayıt tamamlanır
    D.calistir(`INSERT INTO wa_mesaj (hat, id, sohbet, yon, tur, metin, durum, gonderen, ilk, zaman, jid, veri) VALUES (?,?,?,'giden',?,?,?,?,?,?,?,?)
      ON CONFLICT(hat, id) DO UPDATE SET sohbet=excluded.sohbet, gonderen=excluded.gonderen, ilk=excluded.ilk, veri=excluded.veri`, h.hat.id, id, h.sohbet, tur, metin, erken.get(h.hat.id + id) || 'gonderildi', kim, ilk, zaman, jid, JSON.stringify(veri));
    erken.delete(h.hat.id + id); D.calistir('UPDATE wa_sohbet SET okunmamis=0 WHERE id=?', h.sohbet); ozetle(h.sohbet); if (!ai) temsilciYazdi(h.sohbet); kartaYaz(h.tel, 'giden', zaman, ai ? null : u);
  });
  degisti(); return { sohbet: h.sohbet, mesaj: mesajYanit(mesajAl(h.hat.id, id)) };
}

// ---------- yanıt biçimleri ----------
const mesajYanit = m => { const v = JSON.parse(m.veri); return { id: m.id, yon: m.yon, tur: m.tur, metin: v.silindi ? '' : m.metin, durum: m.durum, gonderen: m.gonderen, zaman: m.zaman, ...v, ...(v.silindi ? { medya: undefined } : {}) }; };
function sohbetYanit(l) {
  const mus = musteriler(l.filter(s => !s.gizli).map(s => s.tel)), kisi = new Map();
  const sorumlu = id => { if (!id) return ''; if (!kisi.has(id)) kisi.set(id, adYaz(D.al('users', id))); return kisi.get(id); };
  return l.map(s => { const m = mus.get(s.tel); return { id: s.id, hat: s.hat, tel: s.gizli ? '' : s.tel, ad: (m && adYaz(m.contact)) || s.ad, son: { zaman: s.son_zaman, metin: s.son_metin, yon: s.son_yon, durum: s.son_yon === 'giden' ? D.bir('SELECT durum FROM wa_mesaj WHERE sohbet=? ORDER BY zaman DESC, rowid DESC LIMIT 1', s.id)?.durum || '' : '' }, okunmamis: s.okunmamis, devir: D.bir('SELECT durum FROM wa_ai_sohbet WHERE sohbet=?', s.id)?.durum === 'devir',
    musteri: m ? { id: m.id, asama: m.journey_stage || '', sorumlu: sorumlu(m.sales_assigned_user_id || m.current_assignee_user_id), proje: m.project_id || '' } : null }; });
}
const hatYanit = (h, u) => ({ id: h.id, ad: h.ad, numara: h.numara, profil: h.profil, durum: h.durum, ...(yonetici(u) ? { kisiler: h.kisiler, herkes: !!h.herkes } : {}) });
const MUS = "SELECT 1 FROM leads l WHERE l.gsm IN ('+'||s.tel, s.tel)";

// Hata sınıfı kullanıcıya olduğu gibi gösterilir; beklenmeyen hata uygulamanın kendi hata yoluna gider
const uc = fn => async c => { try { return await fn(c); } catch (e) { if (!(e instanceof Hata)) throw e; if (e.ham) console.warn('WhatsApp motoru:', e.ham); return c.hata(e.kod, e.message); } };
const yonet = fn => uc(c => { if (!yonetici(c.u)) throw new Hata(403, 'WhatsApp hatlarını yalnız yönetici değiştirebilir.'); return fn(c); });
const hatBul = p => { const h = hatAl(p.id); if (!h) throw new Hata(404, 'Hat bulunamadı.'); return h; };
const adOku = b => { const ad = String(b.ad || '').trim().slice(0, 40); if (!ad) throw new Hata(422, 'Hatta bir ad verin (ör. Satış).'); return ad; };
const kisiOku = b => [...new Set((Array.isArray(b.kisiler) ? b.kisiler : []).map(String))].filter(id => D.al('users', id)).slice(0, 200);

// ---------- profil fotoğrafı ----------
// WhatsApp'tan bir kez alınır ve saklanır; haftada bir (fotoğrafı olmayan için günde bir) yenilenir. Hat yorulmasın diye tek tek sorulur.
let fotoSira = Promise.resolve(), fotoBekleyen = 0; const fotoIs = new Map();
async function fotoAl(s) {
  const r = await motor('POST', '/chat/fetchProfilePictureUrl/' + y(s.hat), { number: s.gizli ? s.tel + '@lid' : s.tel }, 15e3); let dosya = '';
  if (r?.profilePictureUrl) {
    const u = new URL(r.profilePictureUrl); if (u.protocol !== 'https:' || !u.hostname.endsWith('.whatsapp.net')) throw new Error('beklenmeyen adres');
    const c = await fetch(u, { signal: AbortSignal.timeout(15e3), redirect: 'error' }); if (!c.ok || Number(c.headers.get('content-length')) > 3e6) throw new Error('fotoğraf inmedi (' + c.status + ')');
    const b = Buffer.from(await c.arrayBuffer()); if (b.length > 3e6 || b[0] !== 0xff || b[1] !== 0xd8) throw new Error('beklenmeyen dosya'); dosya = medyaYaz(b, 'image/jpeg', 'profil.jpg').id;
  }
  const eski = D.bir('SELECT dosya FROM wa_foto WHERE sohbet=?', s.id)?.dosya; D.calistir('INSERT INTO wa_foto (sohbet, dosya, zaman) VALUES (?,?,?) ON CONFLICT(sohbet) DO UPDATE SET dosya=excluded.dosya, zaman=excluded.zaman', s.id, dosya, Date.now());
  if (eski) fs.rmSync(path.join(MEDYA, eski), { force: true }); return dosya;
}
function fotoSor(s) {
  if (fotoIs.has(s.id)) return fotoIs.get(s.id); if (fotoBekleyen >= 60 || hatAl(s.hat)?.durum !== 'acik') return Promise.resolve('');
  fotoBekleyen++; const p = fotoSira.then(() => fotoAl(s)).catch(e => { if (!(e instanceof Hata)) uyari('profil fotoğrafı', e); return ''; });
  fotoSira = p.then(() => new Promise(r => setTimeout(r, 300))); p.finally(() => { fotoBekleyen--; fotoIs.delete(s.id); }); fotoIs.set(s.id, p); return p;
}

// ---------- hat ve personel sayıları ----------
const gunBasi = (once = 0) => new Date(new Date(Date.now() + 3 * 3600e3 - once * GUN).toISOString().slice(0, 10) + 'T00:00:00+03:00').getTime();
const HEDEF_SURE = 15 * 60e3; // yanıt hedefi
const calisanlar = () => D.hepsi('SELECT veri FROM users').map(r => JSON.parse(r.veri)).filter(x => x.is_active !== false);
function hatSayilari() {
  const bugun = gunBasi(), g = new Map(D.hepsi("SELECT hat, SUM(yon='gelen') gelen, SUM(yon='giden') giden FROM wa_mesaj WHERE zaman>=? GROUP BY hat", bugun).map(x => [x.hat, x]));
  const s = new Map(D.hepsi("SELECT hat, COUNT(*) n, SUM(son_yon='gelen') bekleyen, SUM(okunmamis>0) okunmamis, MAX(son_zaman) son FROM wa_sohbet WHERE son_zaman>0 GROUP BY hat").map(x => [x.hat, x]));
  return h => ({ baglandi: h.baglandi || 0, gelen: g.get(h.id)?.gelen || 0, giden: g.get(h.id)?.giden || 0, sohbet: s.get(h.id)?.n || 0, bekleyen: s.get(h.id)?.bekleyen || 0, okunmamis: s.get(h.id)?.okunmamis || 0, son: s.get(h.id)?.son || 0 });
}
const orta = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null, medyan = l => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
const perfBellek = new Map();
/** Yanıt süresi: müşterinin cevapsız ilk mesajından ekibin ilk cevabına kadar geçen süre. */
function performans(gun, ids) {
  const an = gun + '|' + ids, b = perfBellek.get(an); if (b && Date.now() - b.t < 30e3) return b.v;
  const bas = gunBasi(gun - 1), iyi = ids.map(() => '?'), gunluk = Array.from({ length: gun }, (_, i) => ({ gun: new Date(gunBasi(gun - 1 - i) + 3 * 3600e3).toISOString().slice(0, 10), gelen: 0, giden: 0 })), saat = Array(24).fill(0);
  const yeni = () => ({ gelen: 0, giden: 0, sure: [] }), hat = new Map(ids.map(i => [i, yeni()])), kisi = new Map(), sure = []; let son = '', acik = 0;
  for (const m of D.hepsi(`SELECT hat, sohbet, yon, zaman, gonderen FROM wa_mesaj WHERE hat IN (${iyi}) AND zaman>=? ORDER BY sohbet, zaman`, ...ids, bas)) {
    if (m.sohbet !== son) { son = m.sohbet; acik = 0; }
    const g = gunluk[Math.floor((m.zaman - bas) / GUN)], h = hat.get(m.hat); if (g) g[m.yon]++; h[m.yon]++;
    if (m.yon === 'gelen') { saat[new Date(m.zaman + 3 * 3600e3).getUTCHours()]++; acik ||= m.zaman; continue; }
    let k = null; if (m.gonderen) { k = kisi.get(m.gonderen); if (!k) kisi.set(m.gonderen, k = { ...yeni(), sohbet: new Set() }); k.giden++; k.sohbet.add(m.sohbet); }
    if (acik) { const d = m.zaman - acik; sure.push(d); h.sure.push(d); k?.sure.push(d); acik = 0; }
  }
  const say = (sql, ...a) => new Map(D.hepsi(sql, ...a).map(x => [x.hat, x]));
  const bek = say(`SELECT hat, COUNT(*) n, SUM(son_zaman<?) geciken FROM wa_sohbet WHERE hat IN (${iyi}) AND son_yon='gelen' GROUP BY hat`, Date.now() - HEDEF_SURE, ...ids);
  const yk = say(`SELECT s.hat hat, COUNT(*) n FROM wa_sohbet s WHERE s.hat IN (${iyi}) AND s.son_zaman>=? AND NOT EXISTS (SELECT 1 FROM wa_mesaj m WHERE m.sohbet=s.id AND m.zaman<?) GROUP BY s.hat`, ...ids, bas, bas);
  const top = (m, k) => [...m.values()].reduce((a, x) => a + (x[k] || 0), 0);
  const v = { gunluk, saat, hedef: HEDEF_SURE, toplam: { gelen: top(hat, 'gelen'), giden: top(hat, 'giden'), yeni: top(yk, 'n'), ortalama: orta(sure), medyan: medyan(sure), bekleyen: top(bek, 'n'), geciken: top(bek, 'geciken') },
    hatlar: ids.map(i => { const x = hat.get(i); return { id: i, gelen: x.gelen, giden: x.giden, yeni: yk.get(i)?.n || 0, ortalama: orta(x.sure), medyan: medyan(x.sure), bekleyen: bek.get(i)?.n || 0 }; }).sort((a, b) => b.gelen - a.gelen),
    kisiler: [...kisi].map(([ad, x]) => ({ ad, giden: x.giden, sohbet: x.sohbet.size, yanit: x.sure.length, ortalama: orta(x.sure), medyan: medyan(x.sure) })).sort((a, b) => b.giden - a.giden) };
  if (perfBellek.size > 50) perfBellek.clear(); perfBellek.set(an, { t: Date.now(), v }); return v;
}
const mesajBul = (b, u) => { const h = hatAl(String(b.hat || '')), m = h && gorur(h, u) && mesajAl(h.id, b.id); if (!m || JSON.parse(m.veri).silindi) throw new Hata(404, 'Mesaj bulunamadı.'); if (h.durum === 'kapali') throw new Hata(409, 'Bu WhatsApp hattı bağlı değil.'); return m; };

module.exports = [
  ['GET', '/whatsapp/durum', uc(({ u, ok }) => ok({ kurulu: !!ayar, motor: motorVar !== false, yonetici: yonetici(u), hatlar: benimHatlar(u).map(h => hatYanit(h, u)), okunmamis: okunmamis(u), surum: surumAl() }))],
  // Yeni bir şey olana kadar (en çok 20 sn) bekler
  ['GET', '/whatsapp/bekle', uc(async ({ u, q, ok }) => {
    if (q.get('surum') === surumAl() && bekleyen.size < 500) await new Promise(r => { const t = setTimeout(bit, 20e3); function bit() { clearTimeout(t); bekleyen.delete(bit); r(); } bekleyen.add(bit); });
    let son = null; if (sonGelen) { const h = hatAl(sonGelen.hat), s = h && gorur(h, u) && D.bir('SELECT * FROM wa_sohbet WHERE id=?', sonGelen.sohbet); if (s && s.okunmamis) { const x = sohbetYanit([s])[0]; son = { id: sonGelen.id, sohbet: x.id, ad: x.ad || (x.tel ? '+' + x.tel : 'WhatsApp'), metin: x.son.metin }; } }
    return ok({ surum: surumAl(), okunmamis: okunmamis(u), son });
  })],
  ['POST', '/whatsapp/hatlar', yonet(async ({ b, u, ok }) => {
    const ad = adOku(b), id = 'soa-' + crypto.randomBytes(5).toString('hex'); if (hatlar().length >= 50) throw new Hata(422, 'En çok 50 hat eklenebilir.');
    const r = await motor('POST', '/instance/create', { instanceName: id, integration: 'WHATSAPP-BAILEYS', qrcode: true, groupsIgnore: true, alwaysOnline: false, readMessages: false, webhook: kanca() }, 45e3);
    D.calistir('INSERT INTO wa_hat (id, ad, kisiler, herkes, durum, olustu) VALUES (?,?,?,?,?,?)', id, ad, JSON.stringify(kisiOku(b)), b.herkes === false ? 0 : 1, 'baglaniyor', D.iso());
    if (r?.qrcode?.base64) qr.set(id, { resim: r.qrcode.base64, an: Date.now() }); degisti(); return ok(hatYanit(hatAl(id), u));
  })],
  ['GET', '/whatsapp/hatlar', yonet(({ u, ok }) => { const f = hatSayilari(); return ok({ items: hatlar().map(h => ({ ...hatYanit(h, u), ...f(h) })) }); })],
  // Bir kişinin göreceği hatlar. Herkese açık hattan biri çıkarılırsa hat, kalan ekibe tek tek açılmış olur
  ['PATCH', '/whatsapp/personel/:id', yonet(({ p, b, ok }) => {
    const k = D.al('users', p.id); if (!k) throw new Hata(404, 'Personel bulunamadı.'); if (yonetici(k)) throw new Hata(422, 'Yöneticiler bütün hatları görür.'); const ist = new Set((Array.isArray(b.hatlar) ? b.hatlar : []).map(String));
    D.islem(() => { for (const h of hatlar()) {
      const var_ = !!h.herkes || h.kisiler.includes(k.id), olsun = ist.has(h.id); if (var_ === olsun) continue;
      const l = olsun ? [...h.kisiler, k.id] : (h.herkes ? calisanlar().filter(x => !yonetici(x)).map(x => x.id) : h.kisiler).filter(x => x !== k.id); D.calistir('UPDATE wa_hat SET kisiler=?, herkes=0 WHERE id=?', JSON.stringify(l), h.id);
    } }); degisti(); return ok({ ok: true });
  })],
  ['GET', '/whatsapp/performans', yonet(({ u, q, ok }) => {
    const gun = [1, 7, 30, 90].includes(+q.get('gun')) ? +q.get('gun') : 7, ids = hatlar().map(h => h.id).filter(i => !q.get('hat') || i === q.get('hat')); if (!ids.length) throw new Hata(404, 'Hat bulunamadı.'); return ok(performans(gun, ids));
  })],
  ['GET', '/whatsapp/hazir', uc(({ ok }) => ok({ items: D.hepsi('SELECT * FROM wa_hazir ORDER BY ad') }))],
  ['POST', '/whatsapp/hazir', yonet(({ b, ok }) => {
    const ad = String(b.ad || '').trim().slice(0, 60), metin = String(b.metin || '').trim().slice(0, 4096); if (!ad || !metin) throw new Hata(422, 'Başlık ve metin yazın.'); if (D.bir('SELECT COUNT(*) n FROM wa_hazir').n >= 200) throw new Hata(422, 'En çok 200 hazır cevap eklenebilir.');
    const id = b.id && D.bir('SELECT id FROM wa_hazir WHERE id=?', String(b.id))?.id || crypto.randomBytes(6).toString('hex'); D.calistir('INSERT INTO wa_hazir (id, ad, metin) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET ad=excluded.ad, metin=excluded.metin', id, ad, metin); return ok({ id });
  })],
  ['DELETE', '/whatsapp/hazir/:id', yonet(({ p, ok }) => { D.calistir('DELETE FROM wa_hazir WHERE id=?', p.id); return ok({ ok: true }); })],
  ['PATCH', '/whatsapp/hatlar/:id', yonet(({ p, b, u, ok }) => { const h = hatBul(p); D.calistir('UPDATE wa_hat SET ad=?, kisiler=?, herkes=? WHERE id=?', 'ad' in b ? adOku(b) : h.ad, JSON.stringify('kisiler' in b ? kisiOku(b) : h.kisiler), 'herkes' in b ? (b.herkes ? 1 : 0) : h.herkes, h.id); degisti(); return ok(hatYanit(hatAl(h.id), u)); })],
  // Bağlama kodu: motorun verdiği son kod, eskidiyse yenisi istenir
  ['GET', '/whatsapp/hatlar/:id/qr', yonet(async ({ p, ok }) => {
    const h = hatBul(p); let k = qr.get(h.id);
    if (h.durum !== 'acik' && (!k || Date.now() - k.an > 50e3)) {
      const i = await motor('GET', '/instance/connect/' + y(h.id), null, 30e3).catch(async e => { if (e.kod !== 404) throw e; return motor('POST', '/instance/create', { instanceName: h.id, integration: 'WHATSAPP-BAILEYS', qrcode: true, groupsIgnore: true, webhook: kanca() }, 45e3); });
      const resim = i?.base64 || i?.qrcode?.base64; if (resim) { k = { resim, an: Date.now() }; qr.set(h.id, k); } else if ((i?.instance?.state) === 'open') durumKoy(h.id, 'acik');
    }
    const s = hatAl(h.id); return ok({ durum: s.durum, numara: s.numara, qr: s.durum === 'acik' ? null : k?.resim || null });
  })],
  ['POST', '/whatsapp/hatlar/:id/cikis', yonet(async ({ p, ok }) => { const h = hatBul(p); await motor('DELETE', '/instance/logout/' + y(h.id)).catch(e => { if (e.gecici) throw e; }); qr.delete(h.id); durumKoy(h.id, 'kapali'); return ok({ ok: true }); })],
  // Hattı kaldırır; yazışmalar silinmez, hat yeniden eklenmedikçe görünmez
  ['DELETE', '/whatsapp/hatlar/:id', yonet(async ({ p, ok }) => {
    const h = hatBul(p); await motor('DELETE', '/instance/logout/' + y(h.id)).catch(e => { if (e.gecici) throw e; }); await motor('DELETE', '/instance/delete/' + y(h.id)).catch(e => { if (e.kod !== 404) throw e; });
    D.calistir('DELETE FROM wa_hat WHERE id=?', h.id); qr.delete(h.id); degisti(); return ok({ ok: true });
  })],
  ['GET', '/whatsapp/sohbetler', uc(({ u, q, ok }) => {
    const l = benimHatlar(u).map(h => h.id).filter(id => !q.get('hat') || id === q.get('hat')); if (!l.length) return ok({ items: [], toplam: 0 });
    const k = [`s.hat IN (${l.map(() => '?')})`, 's.son_zaman>0'], a = [...l], suz = q.get('suz'), ara = String(q.get('q') || '').trim().slice(0, 80);
    if (suz === 'okunmamis') k.push('s.okunmamis>0'); if (suz === 'bekleyen') k.push("(s.son_yon='gelen' OR EXISTS (SELECT 1 FROM wa_ai_sohbet a WHERE a.sohbet=s.id AND a.durum='devir'))"); if (suz === 'kayitsiz') k.push(`NOT EXISTS (${MUS})`);
    if (suz === 'benim') { k.push(`EXISTS (${MUS} AND (l.sales_user=? OR l.assignee=?))`); a.push(u.id, u.id); }
    if (ara) {
      const t = '%' + ara.replace(/[\\%_]/g, '\\$&') + '%', r = rakam(ara).replace(/^0+/, ''), p = ["s.ad LIKE ? ESCAPE '\\'", "s.son_metin LIKE ? ESCAPE '\\'"]; a.push(t, t); if (r.length >= 3) { p.push('s.tel LIKE ?'); a.push('%' + r + '%'); }
      // Müşteri adıyla arama uygulamanın kendi aramasıyla yapılır (Türkçe harfler doğru eşleşsin)
      const m = require('../api').liste('leads', new URLSearchParams({ q: ara, limit: '200' }), 'leads').items.map(x => rakam(x.contact?.gsm_normalized)).filter(Boolean); if (m.length) { p.push(`s.tel IN (${m.map(() => '?')})`); a.push(...m); }
      k.push('(' + p.join(' OR ') + ')');
    }
    const w = k.join(' AND '), limit = Math.min(100, Math.max(1, Number(q.get('limit')) || 40));
    return ok({ items: sohbetYanit(D.hepsi(`SELECT s.* FROM wa_sohbet s WHERE ${w} ORDER BY s.son_zaman DESC LIMIT ?`, ...a, limit)), toplam: D.bir(`SELECT COUNT(*) n FROM wa_sohbet s WHERE ${w}`, ...a).n });
  })],
  // Müşterinin ya da numaranın sohbeti; hiç yazışılmamışsa sohbet: null
  ['GET', '/whatsapp/bul', uc(({ u, q, ok }) => {
    const m = q.get('musteri') ? D.al('leads', q.get('musteri')) : null, tel = telAl(m ? m.contact?.gsm_normalized : q.get('tel')); if (!tel) throw new Hata(422, 'Bu kayıtta WhatsApp’tan yazılabilecek bir numara yok.');
    const l = benimHatlar(u).map(h => h.id), s = l.length ? D.bir(`SELECT * FROM wa_sohbet WHERE tel=? AND gizli=0 AND hat IN (${l.map(() => '?')}) ORDER BY son_zaman DESC LIMIT 1`, tel, ...l) : null, x = musteriler([tel]).get(tel);
    return ok({ sohbet: s ? sohbetYanit([s])[0] : null, tel, ad: x ? adYaz(x.contact) : '' });
  })],
  ['GET', '/whatsapp/sohbetler/:id', uc(({ p, u, q, ok }) => {
    const s = sohbetAl(p.id, u), n = Math.min(1000, Math.max(50, Number(q.get('adet')) || 0)), l = D.hepsi('SELECT * FROM wa_mesaj WHERE sohbet=? ORDER BY zaman DESC, rowid DESC LIMIT ?', s.id, n + 1);
    return ok({ sohbet: sohbetYanit([s])[0], mesajlar: l.slice(0, n).reverse().map(mesajYanit), daha: l.length > n });
  })],
  // Yazışma içinde arama: Türkçe büyük/küçük harf ayrımı gözetmez, son 5000 mesaja bakar
  ['GET', '/whatsapp/sohbetler/:id/ara', uc(({ p, u, q, ok }) => {
    const s = sohbetAl(p.id, u), a = String(q.get('q') || '').trim().toLocaleLowerCase('tr').slice(0, 80); if (a.length < 2) return ok({ items: [] }); const o = []; let sira = 0;
    for (const m of D.hepsi("SELECT id, yon, metin, zaman, veri FROM wa_mesaj WHERE sohbet=? ORDER BY zaman DESC, rowid DESC LIMIT 5000", s.id)) { sira++; const v = JSON.parse(m.veri), t = v.silindi ? '' : [m.metin, v.medya?.ad].filter(Boolean).join(' '); if (t.toLocaleLowerCase('tr').includes(a)) o.push({ id: m.id, yon: m.yon, metin: t.slice(0, 300), zaman: m.zaman, sira }); if (o.length >= 60) break; }
    return ok({ items: o });
  })],
  ['GET', '/whatsapp/sohbetler/:id/foto', uc(async ({ p, u, ok }) => {
    const s = sohbetAl(p.id, u), k = D.bir('SELECT * FROM wa_foto WHERE sohbet=?', s.id), taze = k && Date.now() - k.zaman < (k.dosya ? 7 * GUN : GUN), oku = d => { try { return d ? fs.readFileSync(path.join(MEDYA, d)).toString('base64') : null; } catch { return null; } };
    const eldeki = k && oku(k.dosya); if (eldeki) { if (!taze) fotoSor(s); return ok({ veri: eldeki }); } if (taze && !k.dosya) return ok({ veri: null }); return ok({ veri: oku(await fotoSor(s)) });
  })],
  ['POST', '/whatsapp/tepki', uc(async ({ b, u, ok }) => {
    const m = mesajBul(b, u), t = String(b.tepki || ''); if (t && (t.length > 16 || !/\p{Extended_Pictographic}/u.test(t))) throw new Hata(422, 'Geçerli bir tepki seçin.');
    await siraya(m.hat, () => motor('POST', '/message/sendReaction/' + y(m.hat), { key: { id: m.id, remoteJid: m.jid, fromMe: m.yon === 'giden' }, reaction: t }, 30e3)); veriYaz(m.hat, m.id, v => { v.tepki = { ...v.tepki, ben: t || undefined }; }); degisti(); return ok({ ok: true });
  })],
  // Herkesten silme: yalnız bizim gönderdiğimiz, son iki gündeki mesaj; yazan kişi ya da yönetici silebilir
  ['POST', '/whatsapp/sil', uc(async ({ b, u, ok }) => {
    const m = mesajBul(b, u); if (m.yon !== 'giden') throw new Hata(422, 'Yalnız sizin gönderdiğiniz mesajlar herkesten silinebilir.'); if (!yonetici(u) && m.gonderen !== [u.first_name, u.last_name].filter(Boolean).join(' ')) throw new Hata(403, 'Bu mesajı yalnız gönderen kişi ya da yönetici silebilir.');
    if (Date.now() - m.zaman > 2 * GUN) throw new Hata(422, 'WhatsApp iki günden eski mesajları herkesten silmeye izin vermiyor.');
    await motor('DELETE', '/chat/deleteMessageForEveryone/' + y(m.hat), { id: m.id, remoteJid: m.jid, fromMe: true }, 30e3); veriYaz(m.hat, m.id, v => { v.silindi = true; }); ozetle(m.sohbet); degisti(); return ok({ ok: true });
  })],
  ['POST', '/whatsapp/sohbetler/:id/okundu', uc(({ p, u, ok }) => {
    const s = sohbetAl(p.id, u); if (!s.okunmamis) return ok({ ok: true });
    const l = D.hepsi("SELECT id, jid FROM wa_mesaj WHERE sohbet=? AND yon='gelen' ORDER BY zaman DESC, rowid DESC LIMIT ?", s.id, Math.min(50, s.okunmamis));
    D.calistir('UPDATE wa_sohbet SET okunmamis=0 WHERE id=?', s.id); degisti();
    motor('POST', '/chat/markMessageAsRead/' + y(s.hat), { readMessages: l.map(m => ({ remoteJid: m.jid, fromMe: false, id: m.id })) }).catch(e => uyari('okundu bilgisi', e)); return ok({ ok: true });
  })],
  ['POST', '/whatsapp/gonder', uc(async ({ b, u, ok }) => {
    const metin = String(b.metin || '').trim(); if (!metin) throw new Hata(422, 'Mesaj boş olamaz.'); if (metin.length > 4096) throw new Hata(422, 'Mesaj en çok 4096 karakter olabilir.');
    return ok(await gonder(b, u, { tur: 'metin', metin, yol: 'sendText', govde: { text: metin } }));
  })],
  ['POST', '/whatsapp/dosya', uc(async ({ b, u, ok }) => {
    const buf = b64(b.veri || ''), mime = /^[a-z]+\/[a-z0-9.+-]+/i.exec(b.mime || '')?.[0].toLowerCase() || 'application/octet-stream', metin = String(b.metin || '').trim().slice(0, 1024);
    if (!buf.length) throw new Hata(422, 'Dosya boş.'); if (buf.length > EN_BUYUK) throw new Hata(422, 'Dosya en çok 16 MB olabilir.');
    const tur = /^image\/(jpeg|png|webp)$/.test(mime) ? 'resim' : mime === 'video/mp4' ? 'video' : /^audio\//.test(mime) ? 'ses' : 'belge', ad = dosyaAdi(b.ad, mime), h = hedef(b, u);
    const medya = medyaYaz(buf, mime, ad), veri = buf.toString('base64'); // gönderilemezse dosya silinir
    try { return ok(await gonder({ ...b, sohbet: b.sohbet || null, hat: h.hat.id }, u, { tur, metin: tur === 'ses' ? '' : metin, medya, ...(tur === 'ses' ? { yol: 'sendWhatsAppAudio', govde: { audio: veri } } : { yol: 'sendMedia', govde: { mediatype: { resim: 'image', video: 'video', belge: 'document' }[tur], mimetype: mime, caption: metin, media: veri, fileName: ad } }) })); }
    catch (e) { fs.rmSync(path.join(MEDYA, medya.id), { force: true }); throw e; }
  })],
  ['GET', '/whatsapp/dosya/:hat/:id', uc(async ({ p, u, ok }) => {
    const h = hatAl(p.hat), m = h && gorur(h, u) && mesajAl(h.id, decodeURIComponent(p.id)); let d = m && JSON.parse(m.veri); if (!d?.medya || d.silindi) throw new Hata(404, 'Dosya bulunamadı.');
    let v = null; if (d.medya.id) try { v = fs.readFileSync(path.join(MEDYA, d.medya.id)); } catch { /* aşağıda yeniden istenir */ }
    if (!v) {
      const r = await motor('POST', '/chat/getBase64FromMediaMessage/' + y(h.id), { message: { key: { id: m.id } } }, 60e3).catch(e => { throw e.gecici ? e : new Hata(404, 'Bu dosya artık WhatsApp’tan indirilemiyor. Telefondan bakabilirsiniz.'); });
      if (!r?.base64) throw new Hata(404, 'Bu dosya artık WhatsApp’tan indirilemiyor. Telefondan bakabilirsiniz.');
      v = b64(r.base64); const y2 = medyaYaz(v, r.mimetype || d.medya.mime, d.medya.ad || r.fileName); veriYaz(h.id, m.id, x => { x.medya = y2; }); d = { medya: y2 };
    }
    return ok({ mime: d.medya.mime, ad: d.medya.ad, veri: v.toString('base64') });
  })],
  ['POST', '/whatsapp/kontrol', uc(async ({ b, u, ok }) => {
    const h = hedef(b, u), r = await motor('POST', '/chat/whatsappNumbers/' + y(h.hat.id), { numbers: [h.tel] }), x = Array.isArray(r) ? r[0] : null; return ok({ var: !!x?.exists, ad: x?.name || '' });
  })],
];
module.exports.wa = { benimHatlar, Hata, uc, yonet, hatlar, hatAl, sohbetAl, gonder, degisti, musteriler, adYaz, gelenDinle, KLASOR, TUR_AD };
module.exports._test = { olay, kontrol, mesajYaz, fotoAl };
