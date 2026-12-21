// Bildirim kanalları: e-posta (SMTP), Telegram ve webhook. Üçü de isteğe bağlıdır ve YALNIZ ortam değişkenleriyle ayarlanır;
// hedef adresler hiçbir zaman istekten ya da veritabanından okunmaz. Uygulama içi bildirimler ayrıca vardır (portföy olayları);
// buradaki kanallar onların üstüne ek duyurudur.
// Gizli değerler (şifre, bot anahtarı, webhook adresi) günlüğe ve yanıtlara yazılmaz; yalnız tanımlı olup olmadıkları bildirilir.
import net from 'node:net';
import tls from 'node:tls';
import os from 'node:os';
import crypto from 'node:crypto';
import {StringDecoder} from 'node:string_decoder';

const UA='Mozilla/5.0 (compatible; XRE-Parsel-Sorgu/1.0)';
const HTTP_SURE=8000;      // webhook ve Telegram istekleri
const SMTP_SURE=15000;     // SMTP'de her adım (bağlantı, komut yanıtı)
const SMTP_TOPLAM=60000;   // tek iletinin tamamı için üst sınır (yanıtı damla damla veren sunucuya karşı)
const ONEMLER=['bilgi','uyari','kritik'];
const ONEM_AD={bilgi:'Bilgi',uyari:'Uyarı',kritik:'Kritik'};

// ---------- ortam değişkenleri ----------
// [ad, ne işe yarar, zorunlu mu]. Arayüzdeki Ayarlar görünümü bu listeyi (yalnız adları ve tanımlı olup olmadıklarını) gösterir.
const DEGISKENLER={
 eposta:[
  ['SMTP_HOST','Posta sunucusunun adresi (ör. smtp.firma.com.tr)',true],
  ['SMTP_PORT','Bağlantı noktası; boşsa güvenliğe göre 465 (tls), 587 (starttls) ya da 25 (yok)',false],
  ['SMTP_GUVENLIK','Bağlantı güvenliği: tls, starttls ya da yok; boşsa starttls',false],
  ['SMTP_USER','Kullanıcı adı (sunucu kimlik doğrulama istiyorsa)',false],
  ['SMTP_PASS','Şifre ya da uygulama şifresi',false],
  ['SMTP_GONDEREN','Gönderen adresi; "Ad <adres>" biçiminde de yazılabilir',true],
  ['BILDIRIM_EPOSTA_KIME','Alıcı adresleri, virgülle ayrılmış (en çok 20)',true],
 ],
 telegram:[
  ['TELEGRAM_BOT_TOKEN','BotFather\'dan alınan bot anahtarı',true],
  ['TELEGRAM_CHAT_ID','İletinin gideceği sohbet ya da grup kimliği',true],
 ],
 webhook:[
  ['BILDIRIM_WEBHOOK_URL','JSON gönderilecek https adresi (n8n, Slack uyumlu köprü, Bitrix gelen webhook)',true],
 ],
};
const KANAL_AD={eposta:'E-posta (SMTP)',telegram:'Telegram',webhook:'Webhook'};
const ortam=ad=>String(process.env[ad]??'').trim();

const ADRES=/^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const SUNUCU_ADI=/^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
const KONTROL=/[\u0000-\u001f\u007f]/;

// "Ad <adres>" ya da yalın adres → {ad, adres}; anlaşılmazsa null.
function gonderenCoz(v){
 const m=/^\s*"?([^"<>]*?)"?\s*<\s*([^<>\s]+)\s*>\s*$/.exec(v);
 const adres=m?m[2]:v.trim(),ad=m?m[1].trim():'';
 return ADRES.test(adres)&&!KONTROL.test(ad)?{ad:ad.slice(0,80),adres}:null;
}

// Her çağrıda ortamdan okunur: .env sonradan yüklense de (sınama betiği) güncel değer kullanılır.
function epostaAyar(){
 const tanimli=DEGISKENLER.eposta.filter(d=>ortam(d[0])).map(d=>d[0]);
 const eksik=DEGISKENLER.eposta.filter(d=>d[2]&&!ortam(d[0])).map(d=>d[0]);
 if(!tanimli.length)return {tamam:false,bos:true,eksik,sorun:null};
 if(eksik.length)return {tamam:false,eksik,sorun:'Eksik ayar: '+eksik.join(', ')+'.'};
 const host=ortam('SMTP_HOST');
 if(!SUNUCU_ADI.test(host)&&!net.isIP(host))return {tamam:false,eksik,sorun:'SMTP_HOST geçerli bir sunucu adı değil.'};
 const guvenlik=(ortam('SMTP_GUVENLIK')||'starttls').toLowerCase();
 if(!['yok','starttls','tls'].includes(guvenlik))return {tamam:false,eksik,sorun:'SMTP_GUVENLIK yalnız yok, starttls ya da tls olabilir.'};
 const port=ortam('SMTP_PORT')?Number(ortam('SMTP_PORT')):({tls:465,starttls:587,yok:25})[guvenlik];
 if(!Number.isInteger(port)||port<1||port>65535)return {tamam:false,eksik,sorun:'SMTP_PORT 1–65535 arasında bir sayı olmalı.'};
 const kullanici=ortam('SMTP_USER'),sifre=String(process.env.SMTP_PASS??'');
 if(Boolean(kullanici)!==Boolean(sifre))return {tamam:false,eksik,sorun:'SMTP_USER ve SMTP_PASS birlikte tanımlanmalı.'};
 if(kullanici&&guvenlik==='yok'&&!yerelSunucu(host))return {tamam:false,eksik,sorun:'SMTP_GUVENLIK=yok iken kimlik bilgisi gönderilmez; starttls ya da tls kullanın.'};
 const gonderen=gonderenCoz(ortam('SMTP_GONDEREN'));
 if(!gonderen)return {tamam:false,eksik,sorun:'SMTP_GONDEREN geçerli bir e-posta adresi değil.'};
 const kime=[...new Set(ortam('BILDIRIM_EPOSTA_KIME').split(/[,;]/).map(x=>x.trim()).filter(Boolean))];
 if(!kime.length||kime.length>20||!kime.every(a=>ADRES.test(a)))return {tamam:false,eksik,sorun:'BILDIRIM_EPOSTA_KIME virgülle ayrılmış 1–20 geçerli adres olmalı.'};
 return {tamam:true,eksik,sorun:null,ayar:{host,port,guvenlik,kullanici,sifre,gonderen:gonderen.adres,gonderenAd:gonderen.ad,kime}};
}
function telegramAyar(){
 const token=ortam('TELEGRAM_BOT_TOKEN'),sohbet=ortam('TELEGRAM_CHAT_ID');
 const eksik=DEGISKENLER.telegram.filter(d=>!ortam(d[0])).map(d=>d[0]);
 if(!token&&!sohbet)return {tamam:false,bos:true,eksik,sorun:null};
 if(eksik.length)return {tamam:false,eksik,sorun:'Eksik ayar: '+eksik.join(', ')+'.'};
 // Anahtar adres yoluna yazıldığı için biçimi sıkı denetlenir.
 if(!/^\d{3,20}:[A-Za-z0-9_-]{20,120}$/.test(token))return {tamam:false,eksik,sorun:'TELEGRAM_BOT_TOKEN beklenen biçimde değil (sayı:anahtar).'};
 if(!/^(-?\d{1,20}|@[A-Za-z0-9_]{4,64})$/.test(sohbet))return {tamam:false,eksik,sorun:'TELEGRAM_CHAT_ID sayı ya da @kanaladi olmalı.'};
 return {tamam:true,eksik,sorun:null,ayar:{token,sohbet}};
}
function webhookAyar(){
 const ham=ortam('BILDIRIM_WEBHOOK_URL');
 if(!ham)return {tamam:false,bos:true,eksik:['BILDIRIM_WEBHOOK_URL'],sorun:null};
 let u;try{u=new URL(ham)}catch{return {tamam:false,eksik:[],sorun:'BILDIRIM_WEBHOOK_URL geçerli bir adres değil.'}}
 if(u.protocol!=='https:')return {tamam:false,eksik:[],sorun:'BILDIRIM_WEBHOOK_URL https:// ile başlamalı.'};
 return {tamam:true,eksik:[],sorun:null,ayar:{adres:u}};
}

// Kanalların durumu: hangi değişkenler tanımlı, kanal kullanılabilir mi. Hiçbir değer dönmez.
export function bildirimDurum(){
 const e=epostaAyar(),t=telegramAyar(),w=webhookAyar();
 const kanal=(ad,a,ozet)=>({ad,baslik:KANAL_AD[ad],ayarli:a.tamam,
  aciklama:a.tamam?ozet:a.sorun||('Ayarlı değil. Gerekli: '+DEGISKENLER[ad].filter(d=>d[2]).map(d=>d[0]).join(', ')+'.'),
  eksik:a.eksik,sorun:a.sorun,
  degiskenler:DEGISKENLER[ad].map(([dAd,ne,zorunlu])=>({ad:dAd,ne,zorunlu,tanimli:Boolean(ortam(dAd))}))});
 return {kanallar:[
  kanal('eposta',e,e.tamam?`Güvenlik: ${e.ayar.guvenlik}; kimlik doğrulama: ${e.ayar.kullanici?'var':'yok'}; ${e.ayar.kime.length} alıcı.`:''),
  kanal('telegram',t,'Bot anahtarı ve sohbet kimliği tanımlı.'),
  kanal('webhook',w,'Adres tanımlı; her bildirimde JSON gönderilir.'),
 ]};
}

// ---------- ileti hazırlığı ----------
const tekSatir=(v,n)=>String(v??'').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
const cokSatir=(v,n)=>String(v??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').slice(0,n).trim();
function gecerliUrl(v){
 if(typeof v!=='string'||v.length>2000||!/^https?:\/\//i.test(v)||/[\s<>"']/.test(v))return null;
 try{return new URL(v).href}catch{return null}
}
// Hata iletileri kullanıcıya ve günlüğe gider: gizli değer taşımamalı, kısa ve anlaşılır olmalı.
function hataMetni(e,gizliler=[]){
 const kod=e?.cause?.code||e?.code||'';
 let m=e?.name==='TimeoutError'||e?.name==='AbortError'?'zaman aşımı'
  :/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ALTNAME/.test(kod)?'sunucu sertifikası doğrulanamadı ('+kod+')'
  :['ECONNREFUSED','ENOTFOUND','EAI_AGAIN','ECONNRESET','ETIMEDOUT','EHOSTUNREACH','ENETUNREACH'].includes(kod)?'bağlantı kurulamadı ('+kod+')'
  :String(e?.message||e||'bilinmeyen hata');
 for(const g of gizliler)if(g)m=m.split(g).join('***');
 return m.replace(/\s+/g,' ').slice(0,240);
}

// ---------- webhook ----------
// Gövde: {baslik, metin, onem, url, zaman} ve Slack uyumlu alıcılar için aynı içeriğin düz metni "text".
// Yönlendirme izlenmez: ileti, ayarlanan adresten başka bir yere taşınmasın.
export async function webhookGonder(adres,govde,{sure=HTTP_SURE}={}){
 const u=new URL(adres);
 if(u.protocol!=='https:')throw Error('webhook adresi https olmalı');
 const basliklar={'Content-Type':'application/json; charset=utf-8','User-Agent':UA};
 if(u.username||u.password){ // fetch adres içinde kimlik kabul etmez; başlığa taşınır
  basliklar.Authorization='Basic '+Buffer.from(decodeURIComponent(u.username)+':'+decodeURIComponent(u.password)).toString('base64');
  u.username='';u.password='';
 }
 const r=await fetch(u,{method:'POST',headers:basliklar,body:JSON.stringify(govde),signal:AbortSignal.timeout(sure),redirect:'manual'});
 r.body?.cancel?.().catch(()=>{});
 if(r.status>=300)throw Error('HTTP '+r.status+(r.status<400?' (yönlendirme izlenmez)':''));
}

// ---------- Telegram ----------
// Düz metin gönderilir (parse_mode yok): ilan başlığı gibi dış metinler biçimlendirme olarak yorumlanamaz.
export async function telegramGonder({token,sohbet},metin,{kok='https://api.telegram.org',sure=HTTP_SURE}={}){
 const t=String(metin);
 const r=await fetch(`${kok}/bot${token}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json','User-Agent':UA},
  body:JSON.stringify({chat_id:sohbet,text:t.length>4000?t.slice(0,3999)+'…':t,disable_web_page_preview:true}),
  signal:AbortSignal.timeout(sure),redirect:'error'});
 let d=null;try{d=await r.json()}catch{}
 if(!r.ok||!d?.ok)throw Error('Telegram '+r.status+(d?.description?': '+String(d.description).slice(0,160):''));
}

// ---------- SMTP (bağımlılıksız küçük istemci) ----------
class SmtpHata extends Error{}

// Başlık değerine satır sonu ya da denetim karakteri sokulamaz (başlık enjeksiyonu): temizlenmez, reddedilir.
function baslikDegeri(v,ad){
 const s=String(v??'');
 if(KONTROL.test(s))throw new SmtpHata(ad+' içinde satır sonu ya da denetim karakteri olamaz');
 return s;
}
// RFC 2047: ASCII dışı (ya da tek satıra sığmayacak kadar uzun) başlık değeri UTF-8/Base64 "encoded-word" parçalarına bölünür.
// Parça 39 baytla sınırlanır: kodlanmış sözcük 64 karakter eder, "Subject: " ile birlikte satır 76 sütunu aşmaz; karakter ortasından bölünmez.
function baslikKodla(deger){
 if(/^[\x20-\x7e]*$/.test(deger)&&!deger.includes('=?')&&deger.length<=60)return deger;
 const parcalar=[];let par='';
 for(const ch of deger){
  if(Buffer.byteLength(par+ch,'utf8')>39){parcalar.push(par);par=''}
  par+=ch;
 }
 if(par)parcalar.push(par);
 return parcalar.map(p=>'=?UTF-8?B?'+Buffer.from(p,'utf8').toString('base64')+'?=').join('\r\n ');
}
// RFC 2045 quoted-printable: satırlar ≤ 76 sütun, ASCII dışı baytlar =XX; ham ileti okunur kalır.
function qpKodla(metin){
 const cikti=[];
 for(const satir of String(metin).replace(/\r\n?/g,'\n').split('\n')){
  const bayt=Buffer.from(satir,'utf8'),kod=[];
  for(let i=0;i<bayt.length;i++){
   const b=bayt[i],sonda=i===bayt.length-1;
   const yalin=(b>=33&&b<=126&&b!==61)||((b===32||b===9)&&!sonda);
   kod.push(yalin?String.fromCharCode(b):'='+b.toString(16).toUpperCase().padStart(2,'0'));
  }
  // "From " ile başlayan satırı bazı posta kutusu biçimleri ">From" yapar; ilk harf kodlanır
  if(satir.startsWith('From '))kod[0]='=46';
  let s='';
  for(const k of kod){if(s.length+k.length>75){cikti.push(s+'=');s=''}s+=k}
  cikti.push(s);
 }
 return cikti.join('\r\n');
}
function gonderenBasligi(ad,adres){
 if(!ad)return '<'+adres+'>';
 const kodlu=baslikKodla(baslikDegeri(ad,'Gönderen adı'));
 // ASCII ad tırnak içinde yazılır; kodlanmış ad (encoded-word) tırnak içine alınmaz, yoksa çözülmez
 return (kodlu===ad?'"'+ad.replace(/["\\]/g,'')+'"':kodlu)+' <'+adres+'>';
}
// Tam ileti (başlıklar + gövde), CRLF satır sonlarıyla.
function iletiKur({gonderen,gonderenAd,kime,konu,metin}){
 const alan=gonderen.split('@')[1];
 const b=[
  'From: '+gonderenBasligi(gonderenAd,gonderen),
  'To: '+kime.join(',\r\n '),
  'Subject: '+baslikKodla(baslikDegeri(konu,'Konu')),
  'Date: '+new Date().toUTCString().replace('GMT','+0000'),
  'Message-ID: <'+Date.now().toString(36)+'.'+crypto.randomBytes(8).toString('hex')+'@'+alan+'>',
  'MIME-Version: 1.0',
  'Content-Type: text/plain; charset=UTF-8',
  'Content-Transfer-Encoding: quoted-printable',
  'Auto-Submitted: auto-generated',
 ];
 return b.join('\r\n')+'\r\n\r\n'+qpKodla(metin)+'\r\n';
}
// Tampondaki ilk tam yanıt: "250-…" satırları sürer, "250 …" bitirir. Tamamlanmadıysa null.
function yanitCoz(tampon){
 const satirlar=[];let bas=0;
 for(;;){
  const i=tampon.indexOf('\n',bas);if(i<0)return null;
  const m=/^(\d{3})([ -]?)(.*)$/.exec(tampon.slice(bas,i).replace(/\r$/,''));bas=i+1;
  if(!m)throw new SmtpHata('sunucudan anlaşılmayan yanıt');
  satirlar.push(m[3]);
  if(m[2]!=='-')return {kod:Number(m[1]),satirlar,kalan:tampon.slice(bas)};
 }
}
class SmtpOturum{
 constructor(sure){this.sure=sure;this.tampon='';this.bekleyen=null;this.hata=null;this.soket=null;this.sifreli=false}
 dinle(soket){
  this.soket=soket;this.cozucu=new StringDecoder('utf8');
  soket.on('data',d=>{
   this.tampon+=this.cozucu.write(d);
   if(this.tampon.length>65536)return this.kes(new SmtpHata('sunucu yanıtı çok uzun'));
   this.dene();
  });
  soket.on('error',e=>this.kes(e));
  soket.on('close',()=>this.kes(new SmtpHata('sunucu bağlantıyı kapattı')));
  soket.setTimeout(this.sure,()=>this.kes(new SmtpHata('zaman aşımı ('+Math.round(this.sure/1000)+' sn yanıt yok)')));
 }
 dene(){
  if(!this.bekleyen)return;
  let y;try{y=yanitCoz(this.tampon)}catch(e){return this.kes(e)}
  if(!y)return;
  this.tampon=y.kalan;const b=this.bekleyen;this.bekleyen=null;b.coz(y);
 }
 // Bağlantı düzeyinde hata: bekleyen komuta iletilir, sonraki beklemeler de aynı hatayı alır.
 kes(e){
  if(!this.hata)this.hata=e;
  const b=this.bekleyen;this.bekleyen=null;if(b)b.red(this.hata);
  this.soket?.destroy();
 }
 yanit(){
  return new Promise((coz,red)=>{if(this.hata)return red(this.hata);this.bekleyen={coz,red};this.dene()});
 }
 // asama: hata iletisinde görünen ad. Komut metni iletilere yazılmaz (AUTH satırları kimlik bilgisi taşır).
 async komut(satir,beklenen,asama){
  if(this.hata)throw this.hata;
  if(satir!=null)this.soket.write(satir+'\r\n');
  const y=await this.yanit();
  if(!beklenen.includes(y.kod))throw new SmtpHata(asama+': '+y.kod+' '+y.satirlar.join(' ').slice(0,160));
  return y;
 }
 async ehlo(ad){
  const y=await this.komut('EHLO '+ad,[250],'EHLO');
  // ilk satır karşılama; sonrakiler yetenekler ("AUTH PLAIN LOGIN", eski biçim "AUTH=LOGIN")
  const yetenek=new Map();
  for(const s of y.satirlar.slice(1)){const [k,...d]=s.trim().replace(/^AUTH=/i,'AUTH ').split(/\s+/);if(k)yetenek.set(k.toUpperCase(),d.map(x=>x.toUpperCase()))}
  return yetenek;
 }
 async tlsYukselt(host,ca){
  const duz=this.soket;
  for(const olay of ['data','error','close','timeout'])duz.removeAllListeners(olay);
  duz.setTimeout(0);
  // STARTTLS yanıtından sonra düz metin olarak gelmiş ne varsa atılır (şifreli oturuma komut sokulamasın)
  this.tampon='';
  const s=await new Promise((coz,red)=>{
   const t=tls.connect({socket:duz,host,servername:net.isIP(host)?undefined:host,minVersion:'TLSv1.2',...(ca?{ca}:{})});
   const zam=setTimeout(()=>{t.destroy();red(new SmtpHata('TLS el sıkışması zaman aşımı'))},this.sure);
   t.once('secureConnect',()=>{clearTimeout(zam);t.removeListener('error',hata);coz(t)});
   const hata=e=>{clearTimeout(zam);red(e)};
   t.once('error',hata);
  });
  this.dinle(s);this.sifreli=true;
 }
}
function soketAc({host,port,guvenlik},ca,sure){
 return new Promise((coz,red)=>{
  const dogrudanTls=guvenlik==='tls';
  const s=dogrudanTls?tls.connect({host,port,servername:net.isIP(host)?undefined:host,minVersion:'TLSv1.2',...(ca?{ca}:{})}):net.connect({host,port});
  const zam=setTimeout(()=>{s.destroy();red(new SmtpHata('bağlantı zaman aşımı ('+Math.round(sure/1000)+' sn)'))},sure);
  const hata=e=>{clearTimeout(zam);red(e)};
  s.once('error',hata);
  s.once(dogrudanTls?'secureConnect':'connect',()=>{clearTimeout(zam);s.removeListener('error',hata);coz(s)});
 });
}
const yerelSunucu=h=>h==='localhost'||h==='::1'||/^127\./.test(h);

// Tek ileti gönderir. ayar: {host, port, guvenlik:'yok'|'starttls'|'tls', kullanici, sifre}
// ileti: {gonderen, gonderenAd, kime:[adres…], konu, metin}
// secenek.ca: yalnız sınamalar için güvenilecek kök sertifika (PEM). Ortam değişkeninden OKUNMAZ; üretimde sertifika
//   doğrulaması her zaman açıktır (özel kök gerekiyorsa Node'un NODE_EXTRA_CA_CERTS değişkeni kullanılır).
// Dönüş: {kabul: alıcı sayısı, reddedilen: [yanıt metni…]}. Hata olursa fırlatır.
export async function smtpGonder(ayar,ileti,secenek={}){
 const sure=secenek.sure||SMTP_SURE;
 const {host,guvenlik}=ayar,port=Number(ayar.port);
 if(!['yok','starttls','tls'].includes(guvenlik))throw new SmtpHata('geçersiz güvenlik türü');
 if(!(SUNUCU_ADI.test(String(host))||net.isIP(String(host)))||!Number.isInteger(port)||port<1||port>65535)throw new SmtpHata('geçersiz sunucu adı ya da bağlantı noktası');
 const kime=[...(ileti.kime||[])];
 if(!ADRES.test(String(ileti.gonderen))||!kime.length||kime.length>20||!kime.every(a=>ADRES.test(String(a))))throw new SmtpHata('gönderen ya da alıcı adresi geçersiz');
 // Başlık değerleri bağlantı açılmadan denetlenir: enjeksiyon girişimi sunucuya hiç ulaşmaz.
 const ham=iletiKur({...ileti,kime});
 if(ayar.kullanici&&guvenlik==='yok'&&!yerelSunucu(host))throw new SmtpHata('şifresiz bağlantıda kimlik bilgisi gönderilmez; SMTP_GUVENLIK=starttls ya da tls kullanın');

 const o=new SmtpOturum(sure);
 const toplam=setTimeout(()=>o.kes(new SmtpHata('toplam süre aşıldı ('+SMTP_TOPLAM/1000+' sn)')),secenek.toplamSure||SMTP_TOPLAM);
 try{
  o.dinle(await soketAc({host,port,guvenlik},secenek.ca,sure));
  o.sifreli=guvenlik==='tls';
  await o.komut(null,[220],'Karşılama');
  const kendiAdim=/^[A-Za-z0-9][A-Za-z0-9.-]{0,200}$/.test(os.hostname())?os.hostname():'[127.0.0.1]';
  let yetenek=await o.ehlo(kendiAdim);
  if(guvenlik==='starttls'){
   // Sunucu STARTTLS sunmuyorsa düz metne düşülmez: ayar şifreli bağlantı istiyor.
   if(!yetenek.has('STARTTLS'))throw new SmtpHata('sunucu STARTTLS desteklemiyor');
   await o.komut('STARTTLS',[220],'STARTTLS');
   await o.tlsYukselt(host,secenek.ca);
   yetenek=await o.ehlo(kendiAdim);
  }
  if(ayar.kullanici){
   const yontem=yetenek.get('AUTH')||[];
   if(yontem.includes('PLAIN'))await o.komut('AUTH PLAIN '+Buffer.from('\u0000'+ayar.kullanici+'\u0000'+ayar.sifre).toString('base64'),[235],'Kimlik doğrulama');
   else if(yontem.includes('LOGIN')){
    await o.komut('AUTH LOGIN',[334],'Kimlik doğrulama');
    await o.komut(Buffer.from(ayar.kullanici).toString('base64'),[334],'Kimlik doğrulama');
    await o.komut(Buffer.from(ayar.sifre).toString('base64'),[235],'Kimlik doğrulama');
   }else throw new SmtpHata('sunucu AUTH PLAIN / LOGIN sunmuyor');
  }
  await o.komut('MAIL FROM:<'+ileti.gonderen+'>',[250],'Gönderen');
  let kabul=0;const reddedilen=[];
  for(const a of kime){
   try{await o.komut('RCPT TO:<'+a+'>',[250,251],'Alıcı');kabul++}
   catch(e){if(o.hata)throw e;reddedilen.push(e.message)}
  }
  if(!kabul)throw new SmtpHata(reddedilen[0]||'alıcı kabul edilmedi');
  await o.komut('DATA',[354],'DATA');
  // Nokta ile başlayan satırlara bir nokta eklenir (RFC 5321 4.5.2); ileti "<CRLF>.<CRLF>" ile biter.
  o.soket.write(ham.replace(/^\./gm,'..')+'.\r\n');
  await o.komut(null,[250],'İleti');
  try{await o.komut('QUIT',[221],'QUIT')}catch{}
  return {kabul,reddedilen};
 }finally{
  clearTimeout(toplam);
  o.soket?.destroy();
 }
}

// ---------- gönderim ----------
// Ayarlı bütün kanallara aynı iletiyi yollar. Asla fırlatmaz; sonucu kanal adlarıyla döndürür.
export async function bildirimGonder({baslik,metin,onem,url}={}){
 const gonderilen=[],hatalar=[];
 try{
  const m={baslik:tekSatir(baslik,200)||'Bildirim',metin:cokSatir(metin,6000),onem:ONEMLER.includes(onem)?onem:'bilgi',url:gecerliUrl(url)};
  const duzMetin=m.metin+(m.url?'\n\n'+m.url:'');
  const e=epostaAyar(),t=telegramAyar(),w=webhookAyar();
  const isler=[];
  // Yarım ya da hatalı ayarlanmış kanal sessizce atlanmaz; hiç ayarlanmamış kanal hata sayılmaz.
  for(const [ad,a] of [['eposta',e],['telegram',t],['webhook',w]])if(!a.tamam&&!a.bos)hatalar.push({kanal:ad,hata:a.sorun||'ayar eksik'});
  if(e.tamam)isler.push(['eposta',[e.ayar.sifre],async()=>{
   const s=await smtpGonder(e.ayar,{gonderen:e.ayar.gonderen,gonderenAd:e.ayar.gonderenAd,kime:e.ayar.kime,
    konu:'XRE Parsel Sorgu · '+(m.onem==='bilgi'?'':ONEM_AD[m.onem]+': ')+m.baslik,
    metin:duzMetin+'\n\n-- \nBu ileti XRE Parsel Sorgu tarafından otomatik gönderildi.'});
   if(s.reddedilen.length)hatalar.push({kanal:'eposta',hata:s.reddedilen.length+' alıcı reddedildi ('+hataMetni({message:s.reddedilen[0]},[e.ayar.sifre])+')'});
  }]);
  if(t.tamam)isler.push(['telegram',[t.ayar.token],()=>telegramGonder(t.ayar,(m.onem==='bilgi'?'':ONEM_AD[m.onem].toLocaleUpperCase('tr-TR')+' · ')+m.baslik+'\n\n'+duzMetin)]);
  if(w.tamam)isler.push(['webhook',[w.ayar.adres.href,w.ayar.adres.host,w.ayar.adres.password],()=>webhookGonder(w.ayar.adres,
   {baslik:m.baslik,metin:m.metin,onem:m.onem,url:m.url,zaman:new Date().toISOString(),text:m.baslik+'\n'+duzMetin})]);
  const sonuc=await Promise.allSettled(isler.map(is=>is[2]()));
  sonuc.forEach((s,i)=>{
   const [ad,gizli]=isler[i];
   if(s.status==='fulfilled')gonderilen.push(ad);
   else hatalar.push({kanal:ad,hata:hataMetni(s.reason,gizli)});
  });
  if(gonderilen.length)console.log('[BILDIRIM] gönderildi:',gonderilen.join(', '));
  for(const h of hatalar)console.error('[BILDIRIM]',h.kanal+':',h.hata);
 }catch(e){hatalar.push({kanal:'genel',hata:hataMetni(e)})}
 return {gonderilen,hatalar};
}

export function installBildirim(app,_bag){
 const ARALIK_MS=60000;let sonDeneme=0;
 const kalan=()=>Math.max(0,Math.ceil((sonDeneme+ARALIK_MS-Date.now())/1000));
 app.get('/api/bildirim/durum',(_req,res)=>res.set('Cache-Control','private, no-store').json({...bildirimDurum(),denemeBekleme_sn:kalan()}));
 // Deneme iletisi gerçek alıcılara gider; dakikada bir ile sınırlıdır (düğmeye art arda basılması posta kutularını doldurmasın).
 app.post('/api/bildirim/deneme',async(_req,res)=>{
  try{
   if(!bildirimDurum().kanallar.some(k=>k.ayarli))return res.status(400).json({error:'Ayarlı bildirim kanalı yok. Kanallar sunucudaki .env dosyasından tanımlanır.'});
   if(kalan()>0)return res.status(429).json({error:'Deneme bildirimi dakikada bir gönderilebilir. '+kalan()+' sn sonra yeniden deneyin.',kalan_sn:kalan()});
   sonDeneme=Date.now();
   const s=await bildirimGonder({baslik:'Deneme bildirimi',onem:'bilgi',
    metin:'Bu bir deneme iletisidir. Bu iletiyi aldıysanız bildirim kanalı çalışıyor.\nGönderim zamanı: '+new Date().toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'})+' (TSİ)'});
   res.json({ok:s.gonderilen.length>0,...s,kalan_sn:kalan()});
  }catch(e){console.error('[BILDIRIM] deneme:',hataMetni(e));if(!res.headersSent)res.status(500).json({error:'Deneme bildirimi gönderilemedi.'})}
 });
}
