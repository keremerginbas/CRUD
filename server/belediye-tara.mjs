// Belediye sistemlerini kendiliğinden bulan ve sınayan tarama (haftalık görev; elle de çalışır).
//  1) TKGM il/ilçe listesinden olası adresler üretilir (keos.<ilçe>.bel.tr, webgis… ), DNS ve sayfa kontrolünden geçer.
//  2) Bulunan her sistem gerçek sorguyla doğrulanır (NetGIS parsel katmanı ya da e-İmar mahalle listesi).
//  3) Her belediyede bir örnek parsel bulunup ada/parsel ve (harita servisi varsa) nokta sorgusu denenir: "sinir" ve "nokta".
// Sonuç veri klasörüne belediye-liste.json olarak yazılır ve çalışan sunucuya anında uygulanır; elle bakım gerekmez.
// Yalnız herkese açık sayfalar okunur; belediye başına birkaç istek yapılır, toplu veri indirilmez.
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import {_ic,LISTE,listeYenile,listeDosyasi} from './belediye.mjs';
import {belediyeParsel,belediyeNokta} from './belediye-parsel.mjs';
import {keosSiteDogrula,eimarMahalleDogrula} from './belediye.mjs';

const {site,runxml,metin,esit}=_ic;
const UA={'User-Agent':'Mozilla/5.0 (compatible; XRE-Parsel-Sorgu/1.0; belediye imar servisi taramasi)'};
const TKGM='https://cbsapi.tkgm.gov.tr/megsiswebapi.v8.1/api/idariYapi/';
const bekle=ms=>new Promise(r=>setTimeout(r,ms));
const sure=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r(Error('süre')),ms))]);
const asc=s=>String(s).replace(/İ/g,'i').replace(/I/g,'ı').toLocaleLowerCase('tr-TR').replace(/ı/g,'i').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
async function havuz(list,n,f){let i=0;const out=[];await Promise.all(Array.from({length:n},async()=>{while(i<list.length){const k=i++;out[k]=await f(list[k])}}));return out}
const al=async u=>{try{const r=await fetch(u,{signal:AbortSignal.timeout(12000),headers:UA});return {s:r.status,t:(await r.text()).slice(0,200000)}}catch{return null}};
const alan=(u,k)=>{const m=u.match(new RegExp('<'+k+'>([^<]*)</'+k+'>','i'));return m?m[1].trim():''};

// ---- 1-2) keşif ----
export async function belediyeKesfet(){
 const tk=async u=>{for(let i=0;i<3;i++){try{const r=await fetch(TKGM+u,{signal:AbortSignal.timeout(30000)});if(r.ok)return r.json()}catch{}await bekle(1500)}throw Error('TKGM '+u)};
 const ilceler=[];
 for(const f of (await tk('ilListe')).features){for(const g of (await tk('ilceListe/'+f.properties.id)).features)ilceler.push({il:f.properties.text,ilce:g.properties.text});await bekle(250)}
 const ON=['keos','webgis','kbs','ekent','cbs','eimar','imar','harita','kentrehberi','netgis','gis','kentbilgi','e-imar','imardurumu'];
 const aday=new Map();
 for(const x of ilceler){const i=asc(x.il),c=asc(x.ilce);
  for(const [s,ilce] of (c==='merkez'?[[i,x.ilce]]:[[c,x.ilce],[i,'*']]))for(const o of ON){const h=o+'.'+s+'.bel.tr';if(!aday.has(h))aday.set(h,{il:x.il,ilce,host:h})}}
 const R=new dns.Resolver({timeout:2500,tries:2});
 const dnsli=(await havuz([...aday.values()],120,async a=>{try{await sure(R.resolve4(a.host),6000);return a}catch{try{await sure(R.resolveCname(a.host),6000);return a}catch{return null}}})).filter(Boolean);
 const bulunan=[];
 await havuz(dnsli,12,async a=>{
  for(const pr of ['https','http']){const kok=pr+'://'+a.host;let bir=false;
   const k=await al(kok+'/keos/');
   if(k?.s===200&&/_startupParameters/.test(k.t)){try{const s=await keosSiteDogrula(kok);if(s?.ok&&s.katman?.parsel){bulunan.push({...a,tur:'keos',kok});bir=true}}catch{}}
   try{const t=await eimarMahalleDogrula(kok+'/imardurumu');const j=JSON.parse(t);if(Array.isArray(j)&&j.some(m=>m.TAPU_MAH_ADI)){bulunan.push({...a,tur:'eimar',kok:kok+'/imardurumu'});bir=true}}catch{}
   if(bir)break;
  }});
 const m=new Map();
 for(const x of bulunan){const k=x.il+'|'+x.ilce;const o=m.get(k)||{il:x.il,ilce:x.ilce};if(!o[x.tur])o[x.tur]=x.kok;m.set(k,o)}
 return {ilceSayisi:ilceler.length,aday:aday.size,dnsli:dnsli.length,belediyeler:[...m.values()]};
}

// ---- 3) örnek parsel ve yetenek sınaması ----
async function ornekHarita(kok){
 const S=await site(kok);if(!S.ok)throw Error('harita servisi açılmadı');
 const P=S.katman.parsel;
 for(const no of ['5','12','3','1']){
  const q=`<GetInfo version="2.0"><LayerName>${P.layer}</LayerName><Filter><And>${esit('parsel',no)}</And></Filter><MaxRecordCount>12</MaxRecordCount></GetInfo>`;
  const xml=await runxml(P.o,P.ws,'CONMAN.GETINFO',q);
  for(const m of xml.matchAll(/<(?:Record|gml:featureMember)[^>]*>([\s\S]*?)<\/(?:Record|gml:featureMember)>/g)){
   const ada=alan(m[1],'ada'),mah=alan(m[1],'tapu_mah_adi')||alan(m[1],'idari_mah_adi')||alan(m[1],'mahalle_adi');
   if(/^[1-9]\d*$/.test(ada)&&mah)return {ada,parsel:no,mahalle:mah,mahalleId:Number(alan(m[1],'mahalleref'))||null};
  }
 }
 throw Error('örnek parsel bulunamadı');
}
async function ornekEimar(kok){
 for(const ap of ['105/3','120/4','101/1','210/2','300/1']){
  let l=[];try{l=JSON.parse(await metin(kok+'/service/imarsvc.aspx?type=adaparsel&adaparsel='+encodeURIComponent(ap)+'&tmahalle=&tamKelimeAra=1',20000))}catch{continue}
  const tam=(Array.isArray(l)?l:[]).filter(x=>String(x.ADAPARSEL).replace(/\s/g,'')===ap&&x.TAPU_MAH_ADI);
  const tek=tam.filter(x=>tam.filter(y=>y.TAPU_MAH_ADI===x.TAPU_MAH_ADI).length===1);
  if(tek.length){const [ada,parsel]=ap.split('/');return {ada,parsel,mahalle:tek[0].TAPU_MAH_ADI,mahalleId:null}}
 }
 throw Error('örnek parsel bulunamadı');
}
const icNokta=g=>{const r=(g.type==='Polygon'?g.coordinates:g.coordinates[0])[0];
 for(let i=0;i+2<r.length;i++){const x=(r[i][0]+r[i+1][0]+r[i+2][0])/3,y=(r[i][1]+r[i+1][1]+r[i+2][1])/3;let k=false;
  for(let a=0,b=r.length-1;a<r.length;b=a++){if((r[a][1]>y)!==(r[b][1]>y)&&x<(r[b][0]-r[a][0])*(y-r[a][1])/(r[b][1]-r[a][1])+r[a][0])k=!k}
  if(k)return [y,x]}
 return null};
// {sinir:'harita'|'eimar'|null, nokta:boolean, hata?}
export async function belediyeSina(b){
 try{
  const orn=await sure(b.keos?ornekHarita(b.keos).catch(e=>{if(b.eimar)return ornekEimar(b.eimar);throw e}):ornekEimar(b.eimar),60000);
  const r=await sure(belediyeParsel({province:b.il,district:b.ilce,mahalleId:orn.mahalleId,mahalle:orn.mahalle,ada:orn.ada,parsel:orn.parsel}),70000);
  if(!r.ok)return {sinir:null,nokta:false,hata:r.error};
  const sonuc={sinir:/e-İmar/.test(r.source)?'eimar':'harita',nokta:false};
  if(b.keos){const p=icNokta(r.parcel.geometry.geometry);
   if(p){const n=await sure(belediyeNokta(p[0],p[1],{province:b.il,district:b.ilce}),40000).catch(()=>null);
    sonuc.nokta=Boolean(n?.ok&&n.parcel.block===orn.ada&&n.parcel.parcel===orn.parsel)}}
  return sonuc;
 }catch(e){return {sinir:null,nokta:false,hata:String(e.message).slice(0,140),ag:true}}
}

// ---- tam tarama ----
export const taramaDurum={calisiyor:false,son:null,ozet:null,hata:null};
// secenek.keşif=false: yalnız mevcut listenin yeteneklerini yeniden sınar (daha hızlı)
export async function belediyeTara({kesif=true,yaz=true}={}){
 if(taramaDurum.calisiyor)return {atlandi:true};
 taramaDurum.calisiyor=true;taramaDurum.hata=null;
 try{
  const eski=LISTE.belediyeler||[];
  let liste=eski.map(b=>({...b}));let kesifOzet=null;
  if(kesif){
   const k=await belediyeKesfet();kesifOzet={ilce:k.ilceSayisi,aday:k.aday,dnsli:k.dnsli,bulunan:k.belediyeler.length};
   // ağ sorunu olduysa (çok az sonuç) eski liste korunur; eskiden çalışan belediye bir kez bulunamadıysa silinmez
   if(k.belediyeler.length<eski.length*0.7)throw Error('Keşif eksik sonuç verdi ('+k.belediyeler.length+'/'+eski.length+'); liste değiştirilmedi.');
   const yeni=new Map(k.belediyeler.map(b=>[b.il+'|'+b.ilce,b]));
   for(const b of liste){const y=yeni.get(b.il+'|'+b.ilce);if(y){if(y.keos)b.keos=y.keos;if(y.eimar)b.eimar=y.eimar;yeni.delete(b.il+'|'+b.ilce)}}
   for(const y of yeni.values())liste.push({...y});
  }
  let degisen=0;
  await havuz(liste,3,async b=>{
   if(b.ilce==='*'){return}
   const s=await belediyeSina(b);
   // ağ kaynaklı hata çalışan kaydı bozmaz
   if(s.ag&&b.sinir)return;
   if(b.sinir!==s.sinir||Boolean(b.nokta)!==s.nokta){b.sinir=s.sinir;b.nokta=s.nokta;degisen++}
   await bekle(400);
  });
  liste.sort((a,b)=>a.il.localeCompare(b.il,'tr')||a.ilce.localeCompare(b.ilce,'tr'));
  const bugun=new Date().toISOString().slice(0,10);
  const yeniListe={guncelleme:bugun,sinirTarama:bugun,aciklama:'Sunucunun kendi taramasıyla üretildi (server/belediye-tara.mjs). sinir: parsel sınırı alınabilen yol; nokta: haritaya tıklayarak parsel bulunuyor mu.',belediyeler:liste};
  if(yaz){fs.mkdirSync(path.dirname(listeDosyasi),{recursive:true});const g=listeDosyasi+'.yaz';fs.writeFileSync(g,JSON.stringify(yeniListe,null,1));fs.renameSync(g,listeDosyasi);listeYenile(yeniListe)}
  const ozet={belediye:liste.length,sinirli:liste.filter(b=>b.sinir).length,noktali:liste.filter(b=>b.nokta).length,degisen,kesif:kesifOzet};
  taramaDurum.ozet=ozet;taramaDurum.son=new Date().toISOString();return ozet;
 }catch(e){taramaDurum.hata=e.message;throw e}
 finally{taramaDurum.calisiyor=false}
}
