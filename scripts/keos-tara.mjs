// Türkiye geneli belediye e-İmar (KEOS.EIMAR) ve KEOS (Netcad NetGIS) taraması.
// TKGM il/ilçe listesinden olası adresleri üretir, DNS + sayfa kontrolü yapar, sonra gerçek sorguyla doğrular
// ve server/keos-liste.json dosyasını yazar. Kullanım (uygulama klasöründe):  node scripts/keos-tara.mjs
// Yalnız herkese açık sayfalar okunur; belediye başına birkaç istek yapılır, toplu veri indirilmez.
import fs from 'node:fs';
import dns from 'node:dns/promises';

const KOK=new URL('../',import.meta.url);
const {keosSiteDogrula,eimarMahalleDogrula}=await import(new URL('server/belediye.mjs',KOK));
const UA={'User-Agent':'Mozilla/5.0 (compatible; XRE-Parsel-Sorgu/1.0; belediye imar servisi taramasi)'};
const B='https://cbsapi.tkgm.gov.tr/megsiswebapi.v8.1/api/idariYapi/';
const bekle=ms=>new Promise(r=>setTimeout(r,ms));
const sure=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r(Error('süre')),ms))]);
async function havuz(list,n,f){let i=0;const out=[];await Promise.all(Array.from({length:n},async()=>{while(i<list.length){const k=i++;out[k]=await f(list[k])}}));return out}
const asc=s=>String(s).replace(/İ/g,'i').replace(/I/g,'ı').toLocaleLowerCase('tr-TR').replace(/ı/g,'i').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');

// 1) il / ilçe listesi
const tk=async u=>{for(let i=0;i<3;i++){try{const r=await fetch(B+u,{signal:AbortSignal.timeout(30000)});if(r.ok)return r.json()}catch{}await bekle(1500)}throw Error('TKGM '+u)};
const ilceler=[];
for(const f of (await tk('ilListe')).features){for(const g of (await tk('ilceListe/'+f.properties.id)).features)ilceler.push({il:f.properties.text,ilce:g.properties.text});await bekle(300)}
console.log('ilçe',ilceler.length);

// 2) olası adresler
const ON=['keos','webgis','kbs','ekent','cbs','eimar','imar','harita','kentrehberi','netgis','gis','kentbilgi','e-imar','imardurumu'];
const aday=new Map();
for(const x of ilceler){const i=asc(x.il),c=asc(x.ilce);
 const slug=c==='merkez'?[[i,x.ilce]]:[[c,x.ilce],[i,'*']];
 for(const [s,ilce] of slug)for(const o of ON){const h=o+'.'+s+'.bel.tr';if(!aday.has(h))aday.set(h,{il:x.il,ilce,host:h})}}
const R=new dns.Resolver({timeout:2500,tries:2});
const var_=(await havuz([...aday.values()],150,async a=>{try{await sure(R.resolve4(a.host),6000);return a}catch{try{await sure(R.resolveCname(a.host),6000);return a}catch{return null}}})).filter(Boolean);
console.log('aday',aday.size,'DNS kaydı olan',var_.length);

// 3) sayfa + gerçek servis doğrulaması
const al=async u=>{try{const r=await fetch(u,{signal:AbortSignal.timeout(12000),headers:UA});return {s:r.status,t:(await r.text()).slice(0,200000)}}catch{return null}};
const bulunan=[];
await havuz(var_,16,async a=>{
 for(const pr of ['https','http']){const kok=pr+'://'+a.host;let bir=false;
  const k=await al(kok+'/keos/');
  if(k?.s===200&&/_startupParameters/.test(k.t)){try{const s=await keosSiteDogrula(kok);if(s?.ok&&s.katman?.parsel){bulunan.push({...a,tur:'keos',kok});bir=true}}catch{}}
  try{const t=await eimarMahalleDogrula(kok+'/imardurumu');const j=JSON.parse(t);if(Array.isArray(j)&&j.some(m=>m.TAPU_MAH_ADI)){bulunan.push({...a,tur:'eimar',kok:kok+'/imardurumu'});bir=true}}catch{}
  if(bir)break;
 }});

// 4) liste
const m=new Map();
for(const x of bulunan){const k=x.il+'|'+x.ilce;const o=m.get(k)||{il:x.il,ilce:x.ilce};if(!o[x.tur])o[x.tur]=x.kok;m.set(k,o)}
const out={guncelleme:new Date().toISOString().slice(0,10),aciklama:'Türkiye geneli taramada bulunup doğrulanan belediye e-İmar (KEOS.EIMAR) ve KEOS (Netcad NetGIS) adresleri. Yeniden üretmek için: node scripts/keos-tara.mjs',
 belediyeler:[...m.values()].sort((a,b)=>a.il.localeCompare(b.il,'tr')||a.ilce.localeCompare(b.ilce,'tr'))};
const hedef=new URL('server/keos-liste.json',KOK);
const eskiListe=(()=>{try{return JSON.parse(fs.readFileSync(hedef,'utf8'))}catch{return null}})();
const eski=eskiListe?.belediyeler?.length||0;
// parsel sınırı taramasının sonuçları (scripts/belediye-parsel-tara.mjs --yaz) yeni listeye taşınır
if(eskiListe){for(const b of out.belediyeler){const e=eskiListe.belediyeler.find(x=>x.il===b.il&&x.ilce===b.ilce);if(e&&'sinir' in e){b.sinir=e.sinir;b.nokta=Boolean(e.nokta)}}
 if(eskiListe.sinirTarama){out.sinirTarama=eskiListe.sinirTarama;out.sinirAciklama=eskiListe.sinirAciklama}}
if(out.belediyeler.length<eski*0.7&&!process.argv.includes('--zorla')){console.log('Uyarı: yeni liste ('+out.belediyeler.length+') eskisinden ('+eski+') çok kısa; ağ sorunu olabilir. Yazılmadı (--zorla ile yazılır).');process.exit(1)}
fs.writeFileSync(hedef,JSON.stringify(out,null,1));
console.log('yazıldı:',out.belediyeler.length,'belediye ·',out.belediyeler.filter(b=>b.eimar).length,'e-İmar ·',out.belediyeler.filter(b=>b.keos).length,'KEOS');
