// Parsel sınırı kaynakları ve sırası.
// TKGM 18 Aralık 2026'da parsel sorgusunu e-Devlet girişine bağladı (il/ilçe/mahalle listeleri açık kaldı).
// Bu modül sunucudaki sorguları şu sırayla dener ve hiçbir erişim engelini aşmaya çalışmaz:
//   ada/parsel : TKGM (yalnızca açık ya da yetkili erişim varsa) → XRE arşivi → belediyenin açık sistemi
//   koordinat  : TKGM (aynı koşul) → belediyenin harita servisi (nokta, kapsanan ilçenin sınırı içindeyse)
// Arşiv koordinat sorgusunda tarayıcı tarafından önce ayrıca sorulur (/api/parcels/containing).
import {tkgmQuery} from './tkgm-bridge.mjs';
import {placeKey} from './market.mjs';
import {belediyeParsel,belediyeNokta,belediyeKapsam,belediyeVar} from './belediye-parsel.mjs';
import {LISTE} from './belediye.mjs';
import {ikaParsel,ikaDurum} from './ika.mjs';
import {veriDizini} from './tablo.mjs';
import path from 'node:path';
import fs from 'node:fs';

const DK=60e3;
// ---- TKGM parsel sorgusunun durumu: giriş istediği bilinirken her istekte yeniden denenmez ----
const tkgm={kapaliBitis:0,kod:null,sonDeneme:0,sonBasari:0};
const KAPALI_KOD=new Set(['AUTH_REQUIRED','ACCESS_RESTRICTED','API_CHANGED']);
const TKGM_MESAJ={
 AUTH_REQUIRED:'TKGM parsel sorgusu e-Devlet girişi istiyor; herkese açık sorgu kapalı.',
 API_CHANGED:'TKGM servis sürümünü değiştirdi; uygulamanın TKGM adresi güncellenmeli.',
 ACCESS_RESTRICTED:'TKGM sunucusu parsel sorgusunu reddediyor (403).'
};
const tkgmKapali=()=>tkgm.kapaliBitis>Date.now();
function tkgmIsle(r){
 tkgm.sonDeneme=Date.now();
 if(r?.ok){tkgm.sonBasari=Date.now();tkgm.kapaliBitis=0;tkgm.kod=null}
 else if(KAPALI_KOD.has(r?.code)){tkgm.kapaliBitis=Date.now()+20*DK;tkgm.kod=r.code}
 return r;
}
// Köprü aynı anda en çok iki sorgu yürütür; doluysa kısa bekleyip yeniden dener.
async function tkgmSor(istek,secenek,deneme=4){
 for(let i=0;;i++){const r=await tkgmQuery(istek,secenek);if(r?.code!=='BUSY'||i>=deneme)return r;await new Promise(c=>setTimeout(c,1500))}
}
// TKGM ara sıra 503 döndürüyor; parsel sorgusunda gerçek durumu (giriş şartı / bulunamadı) görmek için bir kez daha denenir.
async function tkgmParselSor(istek){
 let r=await tkgmSor(istek);
 if(r&&!r.ok&&(r.code==='UPSTREAM'||r.code==='UNAVAILABLE')){await new Promise(c=>setTimeout(c,900));r=await tkgmSor(istek)}
 return tkgmIsle(r);
}
export function parselKaynakDurum(){
 const b=belediyeKapsam();
 return {tkgm:{parsel:tkgmKapali()?(tkgm.kod==='API_CHANGED'?'surum-degisti':'giris-gerekli'):tkgm.sonBasari?'acik':'bilinmiyor',
   mod:process.env.TKGM_PARCEL_MODE==='authorized'?'yetkili':'acik',sonDeneme:tkgm.sonDeneme?new Date(tkgm.sonDeneme).toISOString():null},
  belediye:{liste:b.length,sayi:b.filter(x=>x.sinir).length,nokta:b.filter(x=>x.nokta).length,harita:b.filter(x=>x.harita).length,eimar:b.filter(x=>x.eimar).length,
   tarama:LISTE.sinirTarama||null,sinirHazir:sinir.ilceler.length>0,sinirSayi:sinir.ilceler.length}};
}

// ---- kapsanan ilçelerin TKGM sınırları (noktanın hangi belediyede olduğunu bulmak için) ----
const sinir={ilceler:[],yukleniyor:null,zaman:0};
const SINIR_DOSYA=()=>path.join(veriDizini(),'belediye-ilce-sinir.json');
const dosyaOku=d=>{try{return JSON.parse(fs.readFileSync(d,'utf8'))}catch{return null}};
// yarım dosya kalmasın: önce geçici ada yazılır, sonra yeniden adlandırılır
const dosyaYaz=(d,v)=>{const g=d+'.yaz';fs.writeFileSync(g,JSON.stringify(v));fs.renameSync(g,d)};
const kutu=g=>{const a=[180,90,-180,-90],w=c=>{if(typeof c[0]==='number'){a[0]=Math.min(a[0],c[0]);a[1]=Math.min(a[1],c[1]);a[2]=Math.max(a[2],c[0]);a[3]=Math.max(a[3],c[1])}else c.forEach(w)};w(g.coordinates);return a};
const halkaIc=(x,y,r)=>{let k=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [xi,yi]=r[i],[xj,yj]=r[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)k=!k}return k};
const geoIc=(g,lng,lat)=>(g.type==='Polygon'?[g.coordinates]:g.coordinates).some(p=>halkaIc(lng,lat,p[0])&&!p.slice(1).some(h=>halkaIc(lng,lat,h)));
async function sinirKur(){
 const hedef=belediyeKapsam().filter(b=>b.harita&&b.ilce!=='*');
 const iller=await tkgmSor({action:'provinces'},{cacheMs:24*60*DK});
 if(!iller?.ok)throw Error('il listesi alınamadı: '+(iller?.error||'?'));
 const out=[];
 for(const ilAd of [...new Set(hedef.map(b=>b.il))]){
  const il=(iller.items||[]).find(x=>placeKey(x.name)===placeKey(ilAd));if(!il)continue;
  let ilceler=await tkgmSor({action:'districts',provinceId:Number(il.id)},{cacheMs:12*60*DK});
  if(!ilceler?.ok){await new Promise(c=>setTimeout(c,2500));ilceler=await tkgmSor({action:'districts',provinceId:Number(il.id)},{cacheMs:12*60*DK})} // TKGM ara sıra 503 verir
  if(!ilceler?.ok){console.error('[PARSEL KAYNAK] ilçe sınırı alınamadı',ilAd,ilceler?.error);continue}
  for(const b of hedef.filter(x=>x.il===ilAd)){
   const d=(ilceler.items||[]).find(x=>placeKey(x.name)===placeKey(b.ilce));
   if(d?.geometry)out.push({il:il.name,ilId:Number(il.id),ilce:d.name,ilceId:Number(d.id),kutu:kutu(d.geometry),geometry:d.geometry});
  }
 }
 return out;
}
// Sunucu açılışında arka planda hazırlanır; eksiksiz kopya dosyada 30 gün kullanılır.
// Eksik kalırsa (TKGM geçici hata) dosyaya yazılmaz, eldekiyle çalışılır ve 10 dakika sonra yeniden denenir (en çok 6 kez).
let sinirDeneme=0;
export async function sinirHazirla({zorla=false}={}){
 if(sinir.yukleniyor)return sinir.yukleniyor;
 sinir.yukleniyor=(async()=>{
  try{
   const d=zorla?null:dosyaOku(SINIR_DOSYA());
   const hedefSayi=belediyeKapsam().filter(b=>b.harita&&b.ilce!=='*').length;
   const tam=d&&Array.isArray(d.ilceler)&&d.hedef===hedefSayi&&d.ilceler.length===hedefSayi;
   if(tam&&Date.now()-Date.parse(d.zaman||0)<30*24*60*DK){sinir.ilceler=d.ilceler;sinir.zaman=Date.parse(d.zaman);return sinir.ilceler.length}
   const y=await sinirKur();
   if(y.length>=sinir.ilceler.length&&y.length){sinir.ilceler=y;sinir.zaman=Date.now()}
   else if(!sinir.ilceler.length&&d?.ilceler?.length){sinir.ilceler=d.ilceler;sinir.zaman=Date.parse(d.zaman||0)}
   if(y.length===hedefSayi){try{dosyaYaz(SINIR_DOSYA(),{zaman:new Date().toISOString(),hedef:hedefSayi,ilceler:y})}catch(e){console.error('[PARSEL KAYNAK] sınır dosyası yazılamadı',e.message)}}
   else if(++sinirDeneme<=6){console.error('[PARSEL KAYNAK] ilçe sınırları eksik ('+y.length+'/'+hedefSayi+'); 10 dakika sonra yeniden denenecek');setTimeout(()=>sinirHazirla({zorla:true}).catch(()=>{}),10*DK).unref?.()}
   return sinir.ilceler.length;
  }catch(e){console.error('[PARSEL KAYNAK] ilçe sınırları hazırlanamadı:',e.message);return 0}
  finally{sinir.yukleniyor=null}
 })();
 return sinir.yukleniyor;
}
const ilceBul=(lat,lng)=>sinir.ilceler.filter(d=>lng>=d.kutu[0]&&lng<=d.kutu[2]&&lat>=d.kutu[1]&&lat<=d.kutu[3]&&geoIc(d.geometry,lng,lat));
// Belediye kaydındaki TKGM mahalle kimliğinin adı (ilçenin mahalle listesi 12 saat bellekte tutulur)
const mahalleAdBulucu=ilceId=>async kimlik=>{
 const r=await Promise.race([tkgmSor({action:'neighborhoods',districtId:ilceId},{cacheMs:12*60*DK},2),new Promise(c=>setTimeout(()=>c(null),7000))]);
 const m=r?.ok&&(r.items||[]).find(x=>String(x.id)===String(kimlik));return m?m.name:null;
};

const hata=(code,error,ek={})=>({ok:false,code,error,...ek});
const kapaliAciklama=(il,ilce,ek)=>{
 const b=il&&ilce&&belediyeVar(il,ilce);
 return (TKGM_MESAJ[tkgm.kod]||TKGM_MESAJ.AUTH_REQUIRED)+' '+(ek||(b?'':'Bu ilçenin belediyesinin herkese açık parsel sistemi de listede yok.'))+' IKA anahtarı (Bilgi sekmesi) ile sorgulayabilirsiniz.';
};

// arsivBul({province,district,neighborhood,block,parcel}) → sonuç | null   (index.mjs verir)
export async function adaParselSorgu(q,{arsivBul}={}){
 const {province,district,neighborhood,neighborhoodId,block,parcel}=q;
 let tk=null;
 // 1) TKGM: yalnızca kapalı olduğu bilinmiyorken (yetkili erişim tanımlıysa çalışır)
 if(!tkgmKapali()){
  tk=await tkgmParselSor({action:'parcel',province,district,neighborhood,neighborhoodId:neighborhoodId||null,block,parcel});
  if(tk?.ok)return {...tk,sourceKind:'tkgm'};
  if(tk?.code==='NOT_FOUND'||tk?.code==='BAD_REQUEST')return tk;
 }
 // 2) XRE arşivi (daha önce doğrulanıp kaydedilmiş parsel)
 if(arsivBul&&province&&district&&neighborhood){try{const a=await arsivBul({province,district,neighborhood,block,parcel});if(a)return a}catch(e){console.error('[PARSEL ARSIV]',e.message)}}
 // 3) belediyenin açık sistemi
 if(province&&district&&neighborhood){
  const b=await belediyeParsel({province,district,mahalleId:neighborhoodId||null,mahalle:neighborhood,ada:block,parsel:parcel});
  if(b.ok)return b;
  if(b.code==='NOT_FOUND'||b.code==='AMBIGUOUS')return hata('NOT_FOUND',b.error,{adaylar:b.adaylar||[]});
  if(b.code==='UPSTREAM')return tkgmKapali()?hata(tkgm.kod||'AUTH_REQUIRED',kapaliAciklama(province,district,b.error)):hata('UPSTREAM',b.error);
 }
 if(tkgmKapali())return hata(tkgm.kod||'AUTH_REQUIRED',kapaliAciklama(province,district));
 return tk||hata('UNAVAILABLE','Parsel kaynağına ulaşılamadı.');
}

export async function koordinatSorgu(lat,lng){
 let tk=null;
 if(process.env.TKGM_COORDINATE_ENABLED==='true'&&!tkgmKapali()){
  tk=await tkgmParselSor({action:'coordinate',lat,lng});
  if(tk?.ok)return {...tk,sourceKind:'tkgm'};
  if(tk?.code==='NOT_FOUND')return tk;
 }
 // IKA anahtarı sunucuya kaydedilmişse (Bilgi sekmesi) tüm Türkiye için nokta sorgusu buradan yapılır
 const ika=await ikaParsel(lat,lng);
 if(ika.ok)return ika;
 if(ika.bulunamadi)return hata('NOT_FOUND','Bu noktada IKA kaydında parsel yok (yol, dere ya da kayıt dışı alan olabilir).');
 // belediyenin harita servisi: nokta, kapsanan bir ilçenin sınırı içindeyse
 if(!sinir.ilceler.length&&!sinir.yukleniyor)sinirHazirla();
 const adaylar=ilceBul(lat,lng);let son=null;
 for(const d of adaylar){
  const b=await belediyeNokta(lat,lng,{province:d.il,district:d.ilce,mahalleAdBul:mahalleAdBulucu(d.ilceId)});
  if(b.ok)return b;son=b;
 }
 if(son?.code==='NOT_FOUND')return son;
 if(tkgmKapali()||process.env.TKGM_COORDINATE_ENABLED!=='true'){
  const ikaNot=ika.hata?ika.hata+'. ':'';
  const ek=ikaNot+(son?.code==='UPSTREAM'?son.error:adaylar.length?'':sinir.ilceler.length?'Bu nokta, sistemi açık belediyelerin sınırları dışında.':'Belediye sınırları henüz hazırlanıyor; biraz sonra yeniden deneyin.');
  return hata(tkgm.kod||'AUTH_REQUIRED',(TKGM_MESAJ[tkgm.kod]||TKGM_MESAJ.AUTH_REQUIRED)+' '+ek+' IKA anahtarı (Bilgi sekmesi) ya da ada/parsel ile sorgulayabilirsiniz.');
 }
 return tk||hata('UNAVAILABLE','Parsel kaynağına ulaşılamadı.');
}
