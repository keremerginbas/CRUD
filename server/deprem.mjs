// Parsel çevresindeki geçmiş depremler (M≥4, 100 km, 1990'dan bugüne): EMSC FDSN kataloğu, erişilemezse AFAD.
// Yalnız özet döner (büyüklük, tarih, uzaklık); 24 saat önbellek.
const onbellek=new Map();
const km=(a,b,c,d)=>{const r=Math.PI/180,x=(d-b)*r*Math.cos((a+c)/2*r),y=(c-a)*r;return Math.hypot(x,y)*6371};
const UA={'User-Agent':'XRE-Parsel-Sorgu/1.0 (parsel deprem ozeti)','Accept':'application/json'};

async function afad(lat,lng,yaricapKm,baslangic){
 const q=new URLSearchParams({start:baslangic+' 00:00:00',end:new Date().toISOString().slice(0,10)+' 23:59:59',lat:String(lat),lon:String(lng),maxrad:String(yaricapKm*1000),minmag:'4',orderby:'magdesc',limit:'200',format:'json'});
 const r=await fetch('https://servisnet.afad.gov.tr/apigateway/deprem/apiv2/event/filter?'+q,{headers:UA,signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('AFAD '+r.status);
 const j=await r.json();if(!Array.isArray(j)||!j.length)return null;
 return j.map(e=>({m:Number(e.magnitude),t:String(e.date||'').slice(0,10),lat:Number(e.latitude),lng:Number(e.longitude),derinlik:Number(e.depth)||null,yer:e.location||null}));
}
async function emsc(lat,lng,yaricapKm,baslangic){
 const q=new URLSearchParams({lat:String(lat),lon:String(lng),maxradius:String(yaricapKm/111.2),minmag:'4',starttime:baslangic,orderby:'magnitude',limit:'1000',format:'json'});
 const r=await fetch('https://www.seismicportal.eu/fdsnws/event/1/query?'+q,{headers:UA,signal:AbortSignal.timeout(20000)});
 if(r.status===204)return [];if(!r.ok)throw Error('EMSC '+r.status);
 const j=await r.json();
 return (j.features||[]).map(f=>({m:Number(f.properties.mag),t:String(f.properties.time||'').slice(0,10),lat:f.geometry.coordinates[1],lng:f.geometry.coordinates[0],derinlik:Math.abs(f.geometry.coordinates[2])||null,yer:f.properties.flynn_region||null}));
}
export async function depremOzet(lat,lng,yaricapKm=100,baslangic='1990-01-01'){
 const k=lat.toFixed(3)+','+lng.toFixed(3),h=onbellek.get(k);if(h&&h.exp>Date.now())return h.v;
 let L=null,kaynak='';
 // geçmiş (1990'dan bugüne) için EMSC eksiksiz; AFAD servisi yalnız yakın dönemi veriyor, yedek olarak kullanılır
 try{L=await emsc(lat,lng,yaricapKm,baslangic);kaynak='EMSC (Avrupa-Akdeniz Sismoloji Merkezi) deprem kataloğu'}catch{}
 if(!L||!L.length){try{const a=await afad(lat,lng,yaricapKm,baslangic);if(a){L=a;kaynak='AFAD Deprem Kataloğu (yakın dönem)'}}catch{}}
 if(!L)return {available:false,reason:'Deprem kataloğuna ulaşılamadı'};
 L=L.filter(e=>Number.isFinite(e.m)&&Number.isFinite(e.lat)).map(e=>({...e,km:Math.round(km(lat,lng,e.lat,e.lng)*10)/10})).filter(e=>e.km<=yaricapKm);
 const say=(r,m)=>L.filter(e=>e.km<=r&&e.m>=m).length;
 const v={available:true,kaynak,yaricapKm,baslangic,toplam:L.length,
  ozet:{m5_50km:say(50,5),m6_100km:say(100,6),m4_25km:say(25,4),enBuyuk:L.slice().sort((a,b)=>b.m-a.m)[0]||null,enYakinM5:L.filter(e=>e.m>=5).sort((a,b)=>a.km-b.km)[0]||null},
  depremler:L.sort((a,b)=>b.m-a.m||a.km-b.km).slice(0,15)};
 onbellek.set(k,{v,exp:Date.now()+24*3600e3});if(onbellek.size>2000)onbellek.clear();
 return v;
}
export function installDeprem(app){
 app.get('/api/deprem',async(req,res)=>{
  const lat=Number(req.query.lat),lng=Number(req.query.lng);
  if(!(lat>35&&lat<43&&lng>25&&lng<46))return res.status(400).json({error:'Türkiye içinde geçerli koordinat gerekli.'});
  try{res.json(await depremOzet(lat,lng))}catch(e){res.status(502).json({error:e.message})}
 });
}
