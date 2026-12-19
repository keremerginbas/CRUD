// veri.xresoftware.com.tr ilan arşivi (aynı makinede, private/veri.db) -> Parsel Sorgu emsal tablosu.
// Veritabanı SALT-OKUNUR açılır. Satıcı adı (ad_soyad), telefonlar, açıklama ve fotoğraflar
// bilinçli olarak okunmaz (KVKK); yalnızca piyasa alanları aktarılır.
import fs from 'node:fs';
import {placeKey,parseNumber} from './market.mjs';

const VARSAYILAN='/home/xresoftware/web/veri.xresoftware.com.tr/private/veri.db';
const ALANLAR='kaynak,ilan_no,kategori,tur,baslik,fiyat,para_birimi,m2,il,ilce,mahalle,url,ozellikler,yayin_durumu,ilk_gorulme,son_gorulme,ilan_tarihi,islem';
const PARCA=500;
const txt=(v,n=500)=>v==null?'':String(v).trim().slice(0,n);
const kucuk=s=>txt(s,400).toLocaleLowerCase('tr-TR');

function kategori(r){
 // Önce sitenin kendi kategori alanı (Konut / İşyeri / Arsa); başlık yalnız kategori boşsa okunur,
 // çünkü konut ilanlarında "arsa payı" gibi ifadeler geçer.
 const k=kucuk(r.kategori);
 if(/^arsa|arazi/.test(k))return 'arsa';
 if(/iş ?yeri|isyeri|ticari/.test(k))return 'isyeri';
 if(/konut/.test(k))return 'konut';
 if(k)return 'diger';
 const s=kucuk([r.tur,r.baslik].join(' '));
 if(/arsa|tarla|bağ|bahçe|zeytinlik|arazi|çiftlik/.test(s))return 'arsa';
 if(/iş ?yeri|dükkan|dükkân|ofis|büro|depo|plaza|mağaza|fabrika|atölye|imalathane|otel/.test(s))return 'isyeri';
 if(/konut|daire|villa|rezidans|residence|müstakil|yalı|köşk|çatı katı|dubleks|apart/.test(s))return 'konut';
 return 'diger';
}
const kiralik=r=>/kira|devren/.test(kucuk([r.islem,r.kategori,r.tur].join(' ')));
const kalkmis=r=>/kald[ıi]r|pasif|yay[ıi]nda de[ğg]il|silin|kapal|bitti|satıldı|removed|inactive/.test(kucuk(r.yayin_durumu));
function paraBirimi(v){const s=txt(v,8).toUpperCase();return !s||['TL','TRY','₺'].includes(s)?'TRY':s==='$'?'USD':s==='€'?'EUR':s}

// ozellikler: JSON nesnesi, [{ad,deger}] / [[ad,deger]] dizisi ya da "Ad: değer" satırları olabilir.
function ozellik(raw){
 const m=new Map();if(!raw)return m;
 let v=raw;if(typeof v==='string'){try{v=JSON.parse(v)}catch{v=String(raw)}}
 if(typeof v==='string'){for(const l of v.split(/\r?\n|\s*[;|]\s*/)){const i=l.indexOf(':');if(i>0)m.set(l.slice(0,i).trim(),l.slice(i+1).trim())}}
 else if(Array.isArray(v)){for(const x of v){if(Array.isArray(x))m.set(txt(x[0]),txt(x[1]));else if(x&&typeof x==='object'){const k=x.ad??x.name??x.key??x.baslik,d=x.deger??x.value??x.val;if(k!=null)m.set(txt(k),txt(d))}}}
 else if(v&&typeof v==='object'){for(const [k,d] of Object.entries(v))if(d==null||typeof d!=='object')m.set(txt(k),txt(d))}
 return m;
}
const bul=(m,re)=>{for(const [k,v] of m)if(re.test(k.toLocaleLowerCase('tr-TR'))&&v)return txt(v,200);return ''};

function donustur(r){
 if(!r.ilan_no||kiralik(r))return null;
 const oz=ozellik(r.ozellikler);
 let ap=bul(oz,/ada.*parsel/);
 if(!ap){const a=bul(oz,/^ada/),p=bul(oz,/^parsel/);if(a&&p)ap=a+'/'+p}
 const url=/^https?:\/\//i.test(txt(r.url,1000))?txt(r.url,1000):'';
 const city=txt(r.il,100),district=txt(r.ilce,100),neighborhood=txt(r.mahalle,150);
 return [txt(r.kaynak||'veri',40).toLowerCase(),txt(r.ilan_no,80),txt(r.baslik),parseNumber(r.fiyat),paraBirimi(r.para_birimi),parseNumber(r.m2),
  city,district,neighborhood,placeKey(city),placeKey(district),placeKey(neighborhood),kategori(r),url,
  bul(oz,/imar/),bul(oz,/kaks|emsal/),bul(oz,/tapu/),ap,kalkmis(r)?'removed':'active',txt(r.ilk_gorulme||r.ilan_tarihi||r.son_gorulme,40)];
}

export function installVeri(app,{pool,databaseMode,columns}){
 const yol=process.env.VERI_DB_PATH||VARSAYILAN;
 const durum={kaynak:'veri.xresoftware.com.tr',etkin:false,calisiyor:false,son:null,sure_ms:null,okunan:0,aktarilan:0,atlanan:0,hata:null};
 const guncelle=columns.slice(2).map(c=>databaseMode==='sqlite'?`${c}=excluded.${c}`:`${c}=VALUES(${c})`).join(',');
 const sql=`INSERT INTO comparables(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')}) `+
  (databaseMode==='sqlite'?`ON CONFLICT(source,listing_id) DO UPDATE SET ${guncelle}`:`ON DUPLICATE KEY UPDATE ${guncelle}`);

 const izler=new Map(); // ilan → son yazılan kayıt özeti
 async function senkron(){
  if(durum.calisiyor)return durum;
  if(process.env.VERI_SYNC==='false'||!fs.existsSync(yol)){durum.etkin=false;durum.hata=fs.existsSync(yol)?'kapalı (VERI_SYNC=false)':'veri.db bulunamadı';return durum}
  durum.etkin=true;durum.calisiyor=true;durum.hata=null;const t0=Date.now();let okunan=0,aktarilan=0,atlanan=0,db;
  try{
   const {DatabaseSync}=await import('node:sqlite');
   db=new DatabaseSync(yol,{readOnly:true});
   const st=db.prepare(`SELECT rowid AS _r,${ALANLAR} FROM ilanlar WHERE rowid>? ORDER BY rowid LIMIT ${PARCA}`);
   let son=0;
   for(;;){
    const satirlar=st.all(son);if(!satirlar.length)break;
    son=satirlar.at(-1)._r;okunan+=satirlar.length;
    const hepsi=satirlar.map(donustur).filter(Boolean);atlanan+=satirlar.length-hepsi.length;
    // yalnız değişen ilanlar yazılır: her ilanın son yazılan hali bellekte özetlenir (ilk turda hepsi yazılır)
    const oz=k=>k.slice(2).join('\u0001'),kayitlar=hepsi.filter(k=>izler.get(k[0]+'|'+k[1])!==oz(k));
    // Parça tek işlemde yazılır (SQLite'ta her satır ayrı fsync olmasın); arada olay döngüsü serbest bırakılır.
    if(databaseMode==='sqlite')await pool.execute('BEGIN');
    try{for(const k of kayitlar)await pool.execute(sql,k);if(databaseMode==='sqlite')await pool.execute('COMMIT');for(const k of kayitlar)izler.set(k[0]+'|'+k[1],oz(k))}
    catch(e){if(databaseMode==='sqlite')try{await pool.execute('ROLLBACK')}catch{}throw e}
    aktarilan+=kayitlar.length;durum.okunan=okunan;
    // sunucu diğer isteklere cevap verebilsin: parçalar arasında kısa mola
    await new Promise(r=>setTimeout(r,kayitlar.length?40:5));
   }
   Object.assign(durum,{son:new Date().toISOString(),okunan,aktarilan,atlanan});
  }catch(e){durum.hata=e.message;console.error('[VERI SYNC]',e.message)}
  finally{try{db?.close()}catch{}durum.calisiyor=false;durum.sure_ms=Date.now()-t0}
  return durum;
 }

 const dk=Math.max(15,Number(process.env.VERI_SYNC_MINUTES)||180);
 setTimeout(senkron,120_000).unref?.();
 setInterval(senkron,dk*60_000).unref?.();

 // Panel/teşhis: yalnızca sayılar ve alan değerlerinin dağılımı (kişisel veri yok).
 app.get('/api/veri/durum',async(_req,res)=>{
  const out={...durum,aralik_dk:dk};
  try{const [[t]]=await pool.query("SELECT COUNT(*) AS n,SUM(CASE WHEN listing_status<>'removed' THEN 1 ELSE 0 END) AS aktif FROM comparables");out.emsalTablosu=t}catch{}
  try{const [k]=await pool.query("SELECT category,COUNT(*) AS n FROM comparables GROUP BY category ORDER BY n DESC");out.kategoriler=k}catch{}
  try{const [i]=await pool.query("SELECT city,district,COUNT(*) AS n FROM comparables WHERE listing_status<>'removed' GROUP BY city_key,district_key ORDER BY n DESC LIMIT 8");out.ilceler=i}catch{}
  res.json(out);
 });
 app.get('/api/veri/alanlar',(_req,res)=>{
  if(!fs.existsSync(yol))return res.json({available:false});
  let db;
  import('node:sqlite').then(({DatabaseSync})=>{
   try{db=new DatabaseSync(yol,{readOnly:true});const say=c=>db.prepare(`SELECT ${c} AS v,COUNT(*) AS n FROM ilanlar GROUP BY ${c} ORDER BY n DESC LIMIT 25`).all();
    res.json({available:true,kaynak:say('kaynak'),kategori:say('kategori'),tur:say('tur'),islem:say('islem'),yayin_durumu:say('yayin_durumu'),para_birimi:say('para_birimi'),
     ozellikAnahtarlari:[...new Set(db.prepare('SELECT ozellikler FROM ilanlar WHERE ozellikler IS NOT NULL AND ozellikler<>\'\' LIMIT 300').all().flatMap(r=>[...ozellik(r.ozellikler).keys()]))].slice(0,80)});
   }catch(e){res.status(500).json({error:e.message})}finally{try{db?.close()}catch{}}
  });
 });
 app.post('/api/veri/senkron',(_req,res)=>{if(!durum.calisiyor)senkron();res.json({ok:true,baslatildi:true,durum})});
 return {senkron,durum};
}
