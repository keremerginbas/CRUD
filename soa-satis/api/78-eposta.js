// E-posta: günlük yönetici raporu e-posta ile de gider. Gönderim, firmanın kendi posta hesabıyla (SMTP) yapılır; şifre sunucuda saklanır, ekrana geri dönmez.
'use strict';
const fs = require('node:fs'), path = require('node:path'), net = require('node:net'), tls = require('node:tls');
const { Hata, yonet, metin, KLASOR } = require('./63-sozlesme').ortak;
const DOSYA = path.join(KLASOR, 'eposta.json'), EPOSTA = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/i;
let bellek = null;
const ayar = () => { if (!bellek) { try { bellek = JSON.parse(fs.readFileSync(DOSYA, 'utf8')); } catch { bellek = {}; } } return bellek; };
const yaz = a => { fs.writeFileSync(DOSYA, JSON.stringify(a), { mode: 0o600 }); bellek = a; };
const hazir = () => { const a = ayar(); return !!(a.host && a.kullanici && a.sifre && a.gonderen && a.alicilar?.length); };
const gorunum = () => { const a = ayar(); return { bagli: hazir(), host: a.host || '', port: a.port || 465, kullanici: a.kullanici || '', gonderen: a.gonderen || '', alicilar: a.alicilar || [], sifreVar: !!a.sifre, son: a.son || null }; };
const b64 = s => Buffer.from(String(s), 'utf8').toString('base64'), baslik = s => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
/** SMTP ile tek ileti. 465: baştan şifreli; diğer kapılar: STARTTLS. Hata, sunucunun cevabıyla döner. */
function smtp(a, alicilar, konu, yazi, html) {
  return new Promise((coz, red) => {
    const duz = !!process.env.EPOSTA_DUZ, kapi = Number(a.port) || 465; let s = (kapi === 465 && !duz ? tls : net).connect({ host: a.host, port: kapi, servername: a.host }), ara = '', bekleyen = null, bitti = false;
    const bitir = e => { if (bitti) return; bitti = true; clearTimeout(sure); try { s.destroy(); } catch { /* kapalı */ } e ? red(e) : coz(); }, sure = setTimeout(() => bitir(new Hata(504, 'Posta sunucusu zamanında yanıt vermedi.')), 25000);
    const dinle = soket => { soket.setEncoding('utf8'); soket.on('data', d => { ara += d; let m; while ((m = /^(?:\d{3}-[^\n]*\n)*(\d{3}) ([^\n]*)\n/.exec(ara))) { ara = ara.slice(m[0].length); const f = bekleyen; bekleyen = null; f && f(Number(m[1]), m[2].trim()); } }); soket.on('error', e => bitir(new Hata(502, 'Posta sunucusuna bağlanılamadı: ' + e.message))); soket.on('close', () => bitir(new Hata(502, 'Posta sunucusu bağlantıyı kapattı.'))); };
    const cevap = () => new Promise(r => { bekleyen = (k, m) => r([k, m]); }), sor = async (satir, beklenen, ne) => { if (satir != null) s.write(satir + '\r\n'); const [k, m] = await cevap(); if (!beklenen.includes(k)) throw new Hata(502, `${ne}: ${k} ${m}`.slice(0, 300)); return k; };
    dinle(s);
    (async () => {
      await sor(null, [220], 'Posta sunucusu karşılamadı'); await sor('EHLO crm', [250], 'Sunucu tanışmayı reddetti');
      if (kapi !== 465 && !duz) { await sor('STARTTLS', [220], 'Sunucu şifreli bağlantıyı kabul etmedi'); s.removeAllListeners('data'); s = tls.connect({ socket: s, servername: a.host }); await new Promise((r, j) => { s.once('secureConnect', r); s.once('error', j); }); dinle(s); await sor('EHLO crm', [250], 'Sunucu tanışmayı reddetti'); }
      await sor('AUTH LOGIN', [334], 'Sunucu girişi kabul etmedi'); await sor(b64(a.kullanici), [334], 'Kullanıcı adı kabul edilmedi'); await sor(b64(a.sifre), [235], 'Kullanıcı adı ya da şifre yanlış');
      await sor(`MAIL FROM:<${a.gonderen}>`, [250], 'Gönderen adresi kabul edilmedi'); for (const r of alicilar) await sor(`RCPT TO:<${r}>`, [250, 251], `Alıcı kabul edilmedi (${r})`);
      await sor('DATA', [354], 'Sunucu iletiyi kabul etmedi');
      const sinir = 'soa-' + Date.now().toString(36), govde = ['From: ' + baslik(a.gonderenAd || 'SOA CRM') + ` <${a.gonderen}>`, 'To: ' + alicilar.join(', '), 'Subject: ' + baslik(konu), 'Date: ' + new Date().toUTCString(), 'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${sinir}"`, '', `--${sinir}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(yazi).replace(/.{76}/g, '$&\r\n'), `--${sinir}`, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(html).replace(/.{76}/g, '$&\r\n'), `--${sinir}--`].join('\r\n');
      await sor(govde + '\r\n.', [250], 'İleti gönderilemedi'); s.write('QUIT\r\n'); bitir();
    })().catch(bitir);
  });
}
const kac = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Ayarlı alıcılara gönderir. satirlar: metin satırları; ilk satır özet olarak vurgulanır. */
async function gonder(konu, satirlar, { alicilar } = {}) {
  if (!hazir()) throw new Hata(503, 'E-posta hesabı bağlı değil.'); const a = ayar(), kime = alicilar || a.alicilar, l = satirlar.map(String);
  const html = `<div style="font:15px/1.55 Arial,Helvetica,sans-serif;color:#1d232b;max-width:640px"><div style="height:4px;background:linear-gradient(90deg,#1f4f43 25%,#a11d33 25% 50%,#1c4f80 50% 75%,#4a4d52 75%)"></div><h2 style="font-size:18px;margin:18px 0 10px">${kac(konu)}</h2>${l.map((x, i) => `<p style="margin:0 0 10px;${i ? '' : 'font-weight:700;'}white-space:pre-line">${kac(x)}</p>`).join('')}<p style="color:#66707c;font-size:12.5px;margin-top:22px;border-top:1px solid #d5dae0;padding-top:10px">Bu ileti SOA CRM tarafından kendiliğinden gönderildi.</p></div>`;
  try { await smtp(a, kime, konu, l.join('\n\n'), html); yaz({ ...ayar(), son: { zaman: Date.now(), tamam: true, mesaj: '' } }); } catch (e) { yaz({ ...ayar(), son: { zaman: Date.now(), tamam: false, mesaj: String(e.message).slice(0, 300) } }); throw e; }
}
module.exports = [
  ['GET', '/eposta', yonet(({ ok }) => ok(gorunum()))],
  ['PUT', '/eposta', yonet(({ b, ok }) => {
    const e = ayar(), host = metin(b.host, 120).toLowerCase(), port = Number(b.port) || 465, kullanici = metin(b.kullanici, 120), gonderen = metin(b.gonderen, 120) || kullanici, sifre = String(b.sifre || '') || e.sifre || '';
    const alicilar = [...new Set((Array.isArray(b.alicilar) ? b.alicilar : String(b.alicilar || '').split(/[\s,;]+/)).map(x => String(x).trim()).filter(Boolean))].slice(0, 10);
    if (!/^[a-z0-9.-]{3,}$/.test(host)) throw new Hata(422, 'Posta sunucusunun adresini yazın (ör. smtp.gmail.com).'); if (![25, 465, 587, 2525].includes(port)) throw new Hata(422, 'Kapı 465 ya da 587 olmalı.'); if (!kullanici || !sifre) throw new Hata(422, 'Posta hesabının kullanıcı adını ve şifresini yazın.');
    if (!EPOSTA.test(gonderen)) throw new Hata(422, 'Gönderen adresi geçerli bir e-posta olmalı.'); if (!alicilar.length) throw new Hata(422, 'Raporun gideceği en az bir e-posta adresi yazın.'); const kotu = alicilar.find(x => !EPOSTA.test(x)); if (kotu) throw new Hata(422, `Bu adres geçerli değil: ${kotu}`);
    yaz({ ...e, host, port, kullanici, sifre, gonderen, alicilar }); return ok(gorunum());
  })],
  ['DELETE', '/eposta', yonet(({ ok }) => { yaz({}); return ok(gorunum()); })],
  ['POST', '/eposta/dene', yonet(async ({ u, ok }) => { await gonder('SOA CRM deneme iletisi', ['E-posta bağlantısı çalışıyor.', `Bu deneme iletisini ${[u.first_name, u.last_name].filter(Boolean).join(' ')} gönderdi. Günlük yönetici raporu her gün bu adreslere gelecek.`]); return ok(gorunum()); })],
];
module.exports.eposta = { hazir, gonder };
