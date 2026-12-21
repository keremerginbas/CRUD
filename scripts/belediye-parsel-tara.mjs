// Listedeki belediyelerde "parsel sınırı yedeği" çalışıyor mu? Her belediyede bir örnek parsel bulunur,
// ada/parsel ile (ve harita servisi varsa parselin içindeki bir noktadan) yeniden sorgulanır.
//   node scripts/belediye-parsel-tara.mjs            → hepsi
//   node scripts/belediye-parsel-tara.mjs Etimesgut  → adı geçenler
//   node scripts/belediye-parsel-tara.mjs --yaz      → sonucu server/keos-liste.json içine işler (sinir, nokta alanları)
// Belediye başına birkaç istek atılır; toplu indirme yapmaz. --yaz verilmezse dosyaya dokunmaz.
import {belediyeParsel,belediyeNokta,belediyeKapsam} from '../server/belediye-parsel.mjs';
import {_ic,LISTE} from '../server/belediye.mjs';

const {site,runxml,metin,esit}=_ic;
import fs from 'node:fs';
const YAZ=process.argv.includes('--yaz');
const filtre=process.argv.slice(2).filter(s=>!s.startsWith('--')).map(s=>s.toLocaleLowerCase('tr-TR'));
const bulgu=new Map(); // 'il|ilce' → {sinir, nokta}
const bekle=ms=>new Promise(r=>setTimeout(r,ms));
const sure=async(f,ms)=>Promise.race([f(),new Promise((_,r)=>setTimeout(()=>r(Error('zaman aşımı '+ms/1000+' sn')),ms))]);
const alan=(u,k)=>{const m=u.match(new RegExp('<'+k+'>([^<]*)</'+k+'>','i'));return m?m[1].trim():''};

// Harita servisinde örnek parsel: parsel no 1..9 olan, ada ve tapu mahallesi dolu ilk kayıt
async function ornekHarita(kok){
 const S=await site(kok);if(!S.ok)throw Error('harita servisi açılmadı');
 const P=S.katman.parsel;
 for(const no of ['5','12','3','1']){
  const q=`<GetInfo version="2.0"><LayerName>${P.layer}</LayerName><Filter><And>${esit('parsel',no)}</And></Filter><MaxRecordCount>12</MaxRecordCount></GetInfo>`;
  const xml=await runxml(P.o,P.ws,'CONMAN.GETINFO',q);
  for(const m of xml.matchAll(/<(?:Record|gml:featureMember)[^>]*>([\s\S]*?)<\/(?:Record|gml:featureMember)>/g)){
   const ada=alan(m[1],'ada'),mah=alan(m[1],'tapu_mah_adi')||alan(m[1],'idari_mah_adi');
   if(/^[1-9]\d*$/.test(ada)&&mah)return {ada,parsel:no,mahalle:mah,mahalleId:Number(alan(m[1],'mahalleref'))||null};
  }
 }
 throw Error('örnek parsel bulunamadı');
}
async function ornekEimar(kok){
 for(const ap of ['105/3','120/4','101/1','210/2','300/1']){
  let l=[];try{l=JSON.parse(await metin(kok+'/service/imarsvc.aspx?type=adaparsel&adaparsel='+encodeURIComponent(ap)+'&tmahalle=&tamKelimeAra=1',20000))}catch{continue}
  const tam=(Array.isArray(l)?l:[]).filter(x=>String(x.ADAPARSEL).replace(/\s/g,'')===ap&&x.TAPU_MAH_ADI);
  // aynı ada/parsel tek mahallede ise sonuç belirsiz olmaz
  const tek=tam.filter(x=>tam.filter(y=>y.TAPU_MAH_ADI===x.TAPU_MAH_ADI).length===1);
  if(tek.length){const [ada,parsel]=ap.split('/');return {ada,parsel,mahalle:tek[0].TAPU_MAH_ADI,mahalleId:null}}
 }
 throw Error('örnek parsel bulunamadı');
}
const icNokta=g=>{ // çokgenin içinde kalan bir nokta: ilk üç köşenin ağırlık merkezi çoğu parselde içeridedir
 const r=(g.type==='Polygon'?g.coordinates:g.coordinates[0])[0];
 for(let i=0;i+2<r.length;i++){const x=(r[i][0]+r[i+1][0]+r[i+2][0])/3,y=(r[i][1]+r[i+1][1]+r[i+2][1])/3;
  let k=false;for(let a=0,b=r.length-1;a<r.length;b=a++){if((r[a][1]>y)!==(r[b][1]>y)&&x<(r[b][0]-r[a][0])*(y-r[a][1])/(r[b][1]-r[a][1])+r[a][0])k=!k}
  if(k)return [y,x]}
 return null};

const satirlar=[];let iyi=0,nokIyi=0,nokDenenen=0;
for(const b of LISTE.belediyeler||[]){
 const ad=b.il+' / '+b.ilce;
 if(filtre.length&&!filtre.some(f=>ad.toLocaleLowerCase('tr-TR').includes(f)))continue;
 if(b.ilce==='*'){satirlar.push([ad,'-','atlandı (il geneli kayıt; ilçe adıyla sorgulanır)','','']);continue}
 const t0=Date.now();let durum='',ayrinti='',nokta='';
 try{
  const orn=await sure(()=>b.keos?ornekHarita(b.keos).catch(e=>{if(b.eimar)return ornekEimar(b.eimar);throw e}):ornekEimar(b.eimar),60000);
  const r=await sure(()=>belediyeParsel({province:b.il,district:b.ilce,mahalleId:orn.mahalleId,mahalle:orn.mahalle,ada:orn.ada,parsel:orn.parsel}),70000);
  if(r.ok){iyi++;const g=r.parcel.geometry.geometry,ilk=(g.type==='Polygon'?g.coordinates:g.coordinates[0])[0][0];
   bulgu.set(b.il+'|'+b.ilce,{sinir:/e-İmar/.test(r.source)?'eimar':'harita',nokta:false});
   durum='TAMAM';ayrinti=orn.mahalle+' '+orn.ada+'/'+orn.parsel+' · '+Math.round(r.parcel.areaM2)+' m² ('+r.areaSource+') · '+ilk[1].toFixed(5)+','+ilk[0].toFixed(5)+' · '+(/e-İmar/.test(r.source)?'e-İmar':'harita');
   if(b.keos){nokDenenen++;const p=icNokta(g);
    if(p){const n=await sure(()=>belediyeNokta(p[0],p[1],{province:b.il,district:b.ilce}),40000).catch(e=>({ok:false,error:e.message}));
     if(n.ok&&n.parcel.block===orn.ada&&n.parcel.parcel===orn.parsel){nokIyi++;nokta='nokta: tamam';bulgu.get(b.il+'|'+b.ilce).nokta=true}
     else nokta='nokta: '+(n.ok?'başka parsel döndü ('+n.parcel.block+'/'+n.parcel.parcel+')':String(n.error).slice(0,70))}
    else nokta='nokta: iç nokta bulunamadı'}
  }else{bulgu.set(b.il+'|'+b.ilce,{sinir:null,nokta:false});durum='OLMADI';ayrinti=orn.mahalle+' '+orn.ada+'/'+orn.parsel+' → '+r.code+': '+r.error+(r.ayrinti?.length>1?' ['+r.ayrinti.join(' ; ')+']':'')}
 }catch(e){durum='HATA';ayrinti=String(e.message).slice(0,140);if(!bulgu.has(b.il+'|'+b.ilce))bulgu.set(b.il+'|'+b.ilce,{sinir:null,nokta:false})}
 satirlar.push([ad,b.keos?(b.eimar?'harita+e-İmar':'harita'):'e-İmar',durum,ayrinti,nokta,((Date.now()-t0)/1000).toFixed(1)+' sn']);
 console.log(satirlar.at(-1).join(' | '));
 await bekle(600);
}
const denenen=satirlar.filter(s=>s[1]!=='-').length;
console.log('\nÖZET: ada/parsel '+iyi+' / '+denenen+' belediyede çalıştı · noktadan sorgu '+nokIyi+' / '+nokDenenen+' (harita servisi olanlar) · kapsam listesi '+belediyeKapsam().length);
if(YAZ){
 // yalnızca bu çalıştırmada denenen belediyeler güncellenir; zaman aşımına uğrayan bir belediye çalışan kaydını silmesin diye
 // "çalışıyor" → "çalışmıyor" değişimi ancak hata ağ kaynaklı değilse (OLMADI) yazılır.
 const dosya=new URL('../server/keos-liste.json',import.meta.url),d=JSON.parse(fs.readFileSync(dosya,'utf8'));let degisen=0;
 for(const b of d.belediyeler){const k=bulgu.get(b.il+'|'+b.ilce);if(!k)continue;
  const satir=satirlar.find(s=>s[0]===b.il+' / '+b.ilce),agHatasi=satir&&satir[2]==='HATA';
  if(agHatasi&&b.sinir)continue;
  if(b.sinir!==k.sinir||Boolean(b.nokta)!==k.nokta){b.sinir=k.sinir;b.nokta=k.nokta;degisen++}}
 for(const b of d.belediyeler)if(!('sinir' in b)){b.sinir=null;b.nokta=false}
 d.sinirTarama=new Date().toISOString().slice(0,10);
 fs.writeFileSync(dosya,JSON.stringify(d,null,1));console.log('Liste güncellendi: '+degisen+' kayıt değişti.');
}
process.exit(0);
