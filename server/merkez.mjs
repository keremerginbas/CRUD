// Mahalle merkezleri: önce veritabanı (kalıcı), yoksa TKGM idari yapı servisi; bulunan merkezler saklanır.
// TKGM günlük sınırlı olduğu için bir ilçe bir kez çekilir; sınırlar nadiren değiştiğinden 180 günde bir yenilenir.
import {pool,databaseMode} from './db.mjs';
import {tkgmQuery} from './tkgm-bridge.mjs';
import {placeKey} from './market.mjs';
import {tabloKur,upsertSql,islem,simdi} from './tablo.mjs';

await tabloKur(pool,databaseMode,[
 'CREATE TABLE IF NOT EXISTS mahalle_merkez(id INTEGER PRIMARY KEY AUTOINCREMENT,il_key VARCHAR(80) NOT NULL,ilce_key VARCHAR(80) NOT NULL,mahalle_key VARCHAR(120) NOT NULL,il VARCHAR(80),ilce VARCHAR(80),mahalle VARCHAR(150),lat REAL,lng REAL,guncelleme VARCHAR(40),UNIQUE(il_key,ilce_key,mahalle_key))',
]);
const YENILE_MS=180*86400e3,bellek=new Map(),denendi=new Map();
const halkaOrt=g=>{const r=g?.type==='Polygon'?g.coordinates[0]:g?.type==='MultiPolygon'?g.coordinates.map(p=>p[0]).sort((a,b)=>b.length-a.length)[0]:null;
 if(!r?.length)return null;let x=0,y=0;for(const c of r){x+=c[0];y+=c[1]}return [y/r.length,x/r.length]};

async function tkgmdenCek(il,ilce){
 const pr=await tkgmQuery({action:'provinces'},{cacheMs:864e5});if(!pr.ok)return null;
 const p=(pr.items||[]).find(x=>placeKey(x.name)===placeKey(il));if(!p)return [];
 const dr=await tkgmQuery({action:'districts',provinceId:Number(p.id)},{cacheMs:432e5});if(!dr.ok)return null;
 const d=(dr.items||[]).find(x=>placeKey(x.name)===placeKey(ilce));if(!d)return [];
 const nr=await tkgmQuery({action:'neighborhoods',districtId:Number(d.id)},{cacheMs:432e5});if(!nr.ok)return null;
 return (nr.items||[]).map(n=>{const c=halkaOrt(n.geometry);return c?{key:placeKey(n.name),ad:n.name,lat:c[0],lng:c[1]}:null}).filter(Boolean);
}
// → [{key, ad, lat, lng}] (bulunamazsa boş dizi)
export async function mahalleMerkezListesi(il,ilce){
 const ik=placeKey(il),dk=placeKey(ilce);if(!ik||!dk)return [];
 const ck=ik+'|'+dk,b=bellek.get(ck);if(b&&Date.now()-b.t<6*3600e3)return b.v;
 let liste=[],enEski=null;
 try{const [rows]=await pool.execute('SELECT mahalle_key,mahalle,lat,lng,guncelleme FROM mahalle_merkez WHERE il_key=? AND ilce_key=?',[ik,dk]);
  liste=rows.map(r=>({key:r.mahalle_key,ad:r.mahalle||r.mahalle_key,lat:r.lat,lng:r.lng}));enEski=rows.reduce((m,r)=>!m||r.guncelleme<m?r.guncelleme:m,null)}catch(e){console.error('[MERKEZ]',e.message)}
 const taze=liste.length&&enEski&&Date.now()-new Date(enEski)<YENILE_MS;
 // TKGM'ye ilçe başına en çok 6 saatte bir gidilir (reddedilirse veritabanındaki kopya kullanılır)
 if(!taze&&!(denendi.get(ck)>Date.now()-6*3600e3)){
  denendi.set(ck,Date.now());
  try{const yeni=await tkgmdenCek(il,ilce);
   if(yeni&&yeni.length){const sql=upsertSql(databaseMode,'mahalle_merkez',['il_key','ilce_key','mahalle_key','il','ilce','mahalle','lat','lng','guncelleme'],['il_key','ilce_key','mahalle_key']),z=simdi();
    await islem(pool,databaseMode,async()=>{for(const m of yeni)await pool.execute(sql,[ik,dk,m.key,String(il).slice(0,80),String(ilce).slice(0,80),String(m.ad).slice(0,150),m.lat,m.lng,z])});
    liste=yeni}
  }catch(e){console.error('[MERKEZ TKGM]',e.message)}
 }
 if(liste.length){if(bellek.size>400)bellek.clear();bellek.set(ck,{t:Date.now(),v:liste})}
 return liste;
}
// → {mahalleAnahtari:[lat,lng]} (emsal analizindeki mesafe hesabı için)
export async function mahalleMerkezleri(il,ilce){
 const out={};for(const m of await mahalleMerkezListesi(il,ilce))out[m.key]=[m.lat,m.lng];return out;
}
