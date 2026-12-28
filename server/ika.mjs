// IKA Harita anahtarı (12 saatlik): bir kez girilir, sunucuda saklanır ve tüm personelin parsel sorgusunda kullanılır.
// Anahtar yalnız sunucuda tutulur (veri klasöründe, yalnız sahibi okuyabilir) ve tarayıcıya geri verilmez;
// durumda yalnız "var mı" ve bitiş zamanı gösterilir. Anahtar süresi dolunca sorgu sessizce atlanır, uygulama bozulmaz.
import fs from 'node:fs';
import path from 'node:path';
import {thaDosya} from './tha-kaynak.mjs';
import {veriDizini} from './tablo.mjs';

const WMS='https://thamap.ikaharita.com/map/Wms';
const DOSYA=()=>path.join(veriDizini(),'ika-anahtar.json');
let anahtar=null; // {jeton, bitis(ms|null), kaydedildi}

function jwtBitis(j){try{const p=j.split('.')[1];return JSON.parse(Buffer.from(p.replace(/-/g,'+').replace(/_/g,'/'),'base64').toString('utf8')).exp*1000}catch{return null}}
function temizle(v){return String(v||'').trim().replace(/^.*access_token=/,'').replace(/&.*$/,'').replace(/\s/g,'')}
function yukle(){
 if(anahtar)return anahtar;
 try{const j=JSON.parse(fs.readFileSync(DOSYA(),'utf8'));if(j&&typeof j.jeton==='string')anahtar=j}catch{}
 return anahtar;
}
export function ikaDurum(){
 const a=yukle();
 if(!a)return {var:false,gecerli:false,bitis:null,kalanDk:null};
 const kalan=a.bitis?Math.round((a.bitis-Date.now())/6e4):null;
 return {var:true,gecerli:a.bitis==null||a.bitis>Date.now(),bitis:a.bitis?new Date(a.bitis).toISOString():null,kalanDk:kalan,kaydedildi:a.kaydedildi};
}
export function ikaKaydet(ham){
 const j=temizle(ham);
 if(!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(j)||j.length>4000)throw Error('Anahtar geçerli bir IKA erişim anahtarı gibi görünmüyor.');
 const bitis=jwtBitis(j);
 if(bitis&&bitis<Date.now())throw Error('Bu anahtarın süresi dolmuş; IKA haritasından yenisini alın.');
 anahtar={jeton:j,bitis,kaydedildi:new Date().toISOString()};
 const d=DOSYA(),g=d+'.yaz';fs.writeFileSync(g,JSON.stringify(anahtar),{mode:0o600});fs.renameSync(g,d);
 return ikaDurum();
}
export function ikaSil(){anahtar=null;try{fs.rmSync(DOSYA())}catch{}return ikaDurum()}
const gecerli=()=>{const a=yukle();return a&&(a.bitis==null||a.bitis>Date.now())?a:null};

const mercToLL=(x,y)=>[x/20037508.34*180,Math.atan(Math.exp(y/20037508.34*Math.PI))*360/Math.PI-90];
const llToMerc=(lat,lng)=>[lng*20037508.34/180,Math.log(Math.tan((90+lat)*Math.PI/360))/(Math.PI/180)*20037508.34/180];
const baslik=s=>String(s||'').toLocaleLowerCase('tr').replace(/(^|\s)(\S)/g,(m,a,b)=>a+b.toLocaleUpperCase('tr'));
const icinde=(x,y,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])c=!c}return c};

// GML (EPSG:3857) → [{ozellik, halka:[[lng,lat]…]}]
export function gmlOku(xml){
 const out=[];
 for(const m of String(xml).matchAll(/<(?:gml:)?featureMember[^>]*>([\s\S]*?)<\/(?:gml:)?featureMember>/g)){
  const govde=m[1],oz={};
  for(const x of govde.matchAll(/<(?:\w+:)?([A-Za-z_][\w]*)>([^<]*)<\/(?:\w+:)?\1>/g))if(!(x[1] in oz))oz[x[1].toLowerCase()]=x[2].trim();
  const c=govde.match(/<(?:gml:)?coordinates[^>]*>([^<]*)<\/(?:gml:)?coordinates>/);if(!c)continue;
  const halka=c[1].trim().split(/\s+/).map(p=>{const [a,b]=p.split(',').map(Number);return mercToLL(a,b)}).filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));
  if(halka.length>=4)out.push({ozellik:oz,halka});
 }
 return out;
}
let mahHarita=null;
async function mahAd(id){
 if(!mahHarita){
  const d=await thaDosya('data/idler.json');if(d.durum!==200)return null;
  const IDL=JSON.parse(d.govde.toString('utf8'));mahHarita=new Map();
  for(const il of Object.values(IDL))for(const ic of Object.values(il.ilce||{}))for(const [mid,ad] of ic.m||[])mahHarita.set(String(mid),[il.ad,ic.ad,ad]);
 }
 return mahHarita.get(String(id))||null;
}

// Noktadaki parsel (TKGM biçimine yakın sonuç). Anahtar yok/geçersizse null; ağ ya da yetki hatasında {hata}.
export async function ikaParsel(lat,lng,{fetchFn=fetch}={}){
 const a=gecerli();if(!a)return {yok:true};
 const [x,y]=llToMerc(lat,lng);
 const u=WMS+'?'+new URLSearchParams({SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetFeatureInfo',LAYERS:'tha:parseller',QUERY_LAYERS:'tha:parseller',INFO_FORMAT:'application/vnd.ogc.gml',SRS:'EPSG:3857',BBOX:[x-60,y-60,x+60,y+60].join(','),WIDTH:256,HEIGHT:256,X:128,Y:128,FEATURE_COUNT:3,BUFFER:2,access_token:a.jeton});
 let r;
 try{r=await fetchFn(u,{signal:AbortSignal.timeout(12000),headers:{'User-Agent':'Mozilla/5.0 (compatible; XRE-Parsel-Sorgu/1.0)'}})}catch(e){return {hata:'IKA yanıt vermedi'}}
 if(r.status===401||r.status===403||r.status===500){ikaSil();return {hata:'IKA anahtarı geçersiz ya da süresi dolmuş',anahtarGecersiz:true}}
 if(!r.ok)return {hata:'IKA '+r.status};
 const adaylar=gmlOku(await r.text());
 if(!adaylar.length)return {bulunamadi:true};
 const sec=adaylar.find(c=>icinde(lng,lat,c.halka))||adaylar[0];
 const o=sec.ozellik;
 if(!/^\d+$/.test(o.adano||'')||!/^\d+$/.test(o.parselno||''))return {bulunamadi:true};
 const n=await mahAd(o.tapumahalleref);
 if(!n)return {hata:'Mahalle adı bulunamadı (THA verisi gerekli)'};
 const ka=parseFloat(o.kadastroalan)||0;
 return {ok:true,source:'IKA Harita parsel verisi (resmî belge değildir)',sourceKind:'ika',checkedAt:new Date().toISOString(),queryType:'koordinat',
  parcel:{province:baslik(n[0]),district:baslik(n[1]),neighborhood:baslik(n[2]),neighborhoodId:Number(o.tapumahalleref)||null,block:o.adano,parcel:o.parselno,areaM2:ka||null,
   qualification:baslik(o.tapucinsaciklama)||null,sheet:null,geometry:{type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[sec.halka]}}}};
}

export function installIka(app){
 app.get('/api/ika/durum',(_req,res)=>res.set('Cache-Control','private, no-store').json(ikaDurum()));
 app.post('/api/ika/anahtar',(req,res)=>{try{res.json({ok:true,...ikaKaydet(req.body&&req.body.anahtar)})}catch(e){res.status(400).json({error:e.message})}});
 app.delete('/api/ika/anahtar',(_req,res)=>res.json({ok:true,...ikaSil()}));
}
