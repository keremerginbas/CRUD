// Arz–talep ve fiyat hareketi: uygulamanın KENDİ ilan arşivinden (veri.db; ulaşılamazsa emsal tablosu) mahalle / ilçe
// düzeyinde stok, yeni ve kalkan ilan akışı, yayın süresi, fiyat indirimi ve medyan m² ilan fiyatı. Dış kaynak yoktur.
// Bütün sayılar satırlardan KODDA hesaplanır; hesaplanamayan gösterge null döner ve nedeni `hesaplanamayan` içinde yazar.
//
// KVKK: ilanlar.ad_soyad, telefonlar tablosu, ilan açıklaması ve başlığı OKUNMAZ; yalnız OKUNAN listesindeki piyasa
// sütunları okunur (sorgular bu listeden kurulur, başka sütun adı sorguya giremez).
//
// Dürüstlük (çıktıda `uyarilar` olarak da verilir):
//  - fiyatlar ilan (istenen) fiyatıdır, gerçekleşen satış fiyatı değildir;
//  - "kalkan" ilan satılmış sayılmaz (süre dolması, vazgeçme, yeniden yayımlama da ilanı kaldırır);
//  - arşiv üretimde 2026 sonunda başlar: pencere kısayken 90 günlük göstergeler eksik kalır, güven düşük verilir.
//
// Başarım: SQLite çağrıları eşzamanlıdır. veri.db bir kez rowid pencereleriyle taranıp "hangi satır hangi ilçede" dizini
// çıkarılır (pencere içi GROUP BY); ilçenin satırları sonra rowid ile küçük parçalar hâlinde okunur. Her parça ölçülür,
// aralarda olay döngüsü serbest bırakılır. Sonuçlar (il, ilçe, kategori) başına 6 saat bellekte tutulur.
import fs from 'node:fs';
import {placeKey,parseNumber} from './market.mjs';

// veri.mjs ile aynı varsayılan yol (orada dışa aktarılmıyor)
const VARSAYILAN_YOL='/home/xresoftware/web/veri.xresoftware.com.tr/private/veri.db';
const OKUNAN=['kaynak','ilan_no','kategori','tur','fiyat','para_birimi','m2','il','ilce','mahalle','ilan_tarihi','yayin_durumu','ilk_gorulme','son_gorulme','islem'];
const GEREKLI=['ilan_no','il','ilce','fiyat','m2'];
const KATEGORILER=['arsa','konut','isyeri'];
const KAT_AD={arsa:'arsa',konut:'konut',isyeri:'iş yeri'};

const ESIK_MAHALLE=8;        // mahalle kapsamı için en az aktif ilan; altında ilçe geneline dönülür
const ESIK_ORNEK=8;          // 90 gün önceki medyan için o gün arşivde olması gereken en az ilan
const TARIH_KAPSAM=.8;       // arşiv pencereden kısayken "yeni ilan" sayımı için ilan tarihi bilinen ilan payı
const OMUR=6*3600e3;         // sonuç ve dizin önbelleği
const BOS_OMUR=3600e3;       // "bu ilçede ilan yok" sonucu daha kısa tutulur (yeni yükleme gelebilir)
const EN_COK_KAYIT=900;      // önbellekteki (il, ilçe, kategori) sayısı
const EN_COK_BEKLEYEN=6;     // sırada bekleyen hesap sayısı; fazlası "meşgul" yanıtı alır
// Piyasa baskısı kuralları (tanımlar aşağıda ARZ_TALEP_TANIM içinde kullanıcıya da gösterilir)
const KURAL={enAzAktif:10,enAzPencereGun:45,stokSatici:3,stokAlici:8,akisSatici:1.15,akisAlici:.70,indirimAlici:.15,enAzKalkan:3,enAzAkis:10};
const GUVEN={yuksek:{pencere:90,aktif:30,kalkan:10},orta:{pencere:45,aktif:15}};

// ---------- küçük yardımcılar ----------
const GUN=864e5;
const mola=(ms=3)=>new Promise(r=>setTimeout(r,ms));
// Türkiye yıl boyu UTC+3'tür; "bugün" sunucunun saat diliminden bağımsız hesaplanır.
const bugunGun=()=>Math.floor((Date.now()+3*3600e3)/GUN);
const gunYaz=g=>g==null?null:new Date(g*GUN).toISOString().slice(0,10);
const gunTR=g=>{const s=gunYaz(g);return s?s.slice(8)+'.'+s.slice(5,7)+'.'+s.slice(0,4):''};
const yuvarla=(n,b=0)=>n==null||!Number.isFinite(n)?null:Math.round(n*10**b)/10**b;
const sayiTR=(n,b=0,enAz=0)=>Number(n).toLocaleString('tr-TR',{maximumFractionDigits:b,minimumFractionDigits:enAz});
const medyan=d=>{if(!d.length)return null;const s=[...d].sort((a,b)=>a-b),n=s.length;return n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2};
const metin=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const kucuk=v=>String(v??'').trim().slice(0,200).toLocaleLowerCase('tr-TR');

// Tarih → gün numarası (1970'ten beri gün). Kaynaklar farklı biçimler yazabildiği için hoşgörülü okunur;
// anlaşılmayan değer null döner (asla tahmin edilmez).
const AYLAR={ocak:1,subat:2,mart:3,nisan:4,mayis:5,haziran:6,temmuz:7,agustos:8,eylul:9,ekim:10,kasim:11,aralik:12};
function gunKur(yil,ay,gun){
 if(yil<2000||yil>2100||ay<1||ay>12||gun<1||gun>31)return null;
 const t=Date.UTC(yil,ay-1,gun);
 return new Date(t).getUTCMonth()===ay-1?t/GUN:null;
}
function gunOku(v){
 if(v==null||v==='')return null;
 if(v instanceof Date)return Number.isNaN(v.getTime())?null:Math.floor((v.getTime()+3*3600e3)/GUN);
 if(typeof v==='number'){const sn=v>1e11?v/1000:v;return sn>9e8&&sn<4.2e9?Math.floor((sn+3*3600)/86400):null}
 const s=String(v).trim();let m;
 if((m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?)?/))){
  // saat dilimi yazılmışsa (ISO) Türkiye gününe çevrilir; yazılmamışsa tarih olduğu gibi alınır
  if(m[4]){const t=Date.parse(s.replace(' ','T'));if(!Number.isNaN(t))return Math.floor((t+3*3600e3)/GUN)}
  return gunKur(+m[1],+m[2],+m[3]);
 }
 if((m=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/)))return gunKur(+m[3],+m[2],+m[1]);
 if((m=s.match(/^(\d{1,2})\s+([^\s\d.,]+)[.,]?\s+(\d{4})/))){const ay=AYLAR[placeKey(m[2])];return ay?gunKur(+m[3],ay,+m[1]):null}
 if(/^\d{9,13}$/.test(s))return gunOku(Number(s));
 return null;
}

// Aşağıdaki dört kural server/veri.mjs içindeki aktarım kurallarının aynısıdır (orada dışa aktarılmadığı için burada
// yinelenir): emsal tablosundaki kategori / durum ile aynı sonucu vermesi gerekir. Tek fark: ilan başlığı okunmaz.
function kategoriBul(r){
 const k=kucuk(r.kategori);
 if(/^arsa|arazi/.test(k))return 'arsa';
 if(/iş ?yeri|isyeri|ticari/.test(k))return 'isyeri';
 if(/konut/.test(k))return 'konut';
 if(k)return 'diger';
 const s=kucuk(r.tur);
 if(/arsa|tarla|bağ|bahçe|zeytinlik|arazi|çiftlik/.test(s))return 'arsa';
 if(/iş ?yeri|dükkan|dükkân|ofis|büro|depo|plaza|mağaza|fabrika|atölye|imalathane|otel/.test(s))return 'isyeri';
 if(/konut|daire|villa|rezidans|residence|müstakil|yalı|köşk|çatı katı|dubleks|apart/.test(s))return 'konut';
 return 'diger';
}
const kiralik=r=>/kira|devren/.test(kucuk([r.islem,r.kategori,r.tur].join(' ')));
const kalkmis=r=>/kald[ıi]r|pasif|yay[ıi]nda de[ğg]il|silin|kapal|bitti|satıldı|removed|inactive/.test(kucuk(r.yayin_durumu));
const tlMi=v=>{const s=String(v??'').trim().toUpperCase();return !s||['TL','TRY','₺'].includes(s)};
const mahalleAd=v=>metin(String(v??''),150).replace(/\s+(mahalles[iİ]|mahalle|mah\.?|mh\.?)$/i,'').trim();

// Eşzamanlı bir parçanın süresini ölçer: "olay döngüsü en çok ne kadar tutuldu" sorusunun yanıtı buradan çıkar.
function olc(olcum,f){
 const t=performance.now(),r=f(),d=performance.now()-t;
 olcum.parca++;olcum.son=d;if(d>olcum.enUzun)olcum.enUzun=d;
 return r;
}
// Parça boyu ayarı: parça 40 ms'yi aşarsa yarıya iner, 10 ms'nin altındaysa (üst sınıra kadar) iki katına çıkar.
// Küçük başlar ki disk önbelleği soğukken ilk parça da kısa kalsın.
const boyAyarla=(boy,sure,enAz,enCok)=>sure>40?Math.max(enAz,boy>>1):sure<10?Math.min(enCok,boy*2):boy;
// Tabloyu rowid pencereleriyle tarar; her pencere tek eşzamanlı parçadır, aralarda olay döngüsü serbest kalır.
async function pencereTara(sorgu,bas,son,isle,olcum,{ilk=1000,enCok=4000}={}){
 for(let alt=bas,pencere=ilk;alt<son;){
  const ust=Math.min(son,alt+pencere);
  olc(olcum,()=>isle(sorgu.all(alt,ust)));
  pencere=boyAyarla(pencere,olcum.son,250,enCok);
  alt=ust;await mola();
 }
}

// ---------- veri.db ----------
async function veriAc(){
 const yol=process.env.VERI_DB_PATH||VARSAYILAN_YOL;
 if(!fs.existsSync(yol))return null;
 let db;
 try{
  const {DatabaseSync}=await import('node:sqlite');
  db=new DatabaseSync(yol,{readOnly:true});
  const sutun=new Set(db.prepare('PRAGMA table_info(ilanlar)').all().map(s=>s.name));
  if(!GEREKLI.every(s=>sutun.has(s)))throw Error('ilanlar tablosunda beklenen sütunlar yok');
  // eksik isteğe bağlı sütun NULL okunur; liste sabit olduğundan sorguya başka sütun giremez
  return {db,yol,secim:OKUNAN.map(s=>sutun.has(s)?s:`NULL AS ${s}`).join(',')};
 }catch(e){
  try{db?.close()}catch{}
  console.error('[ARZTALEP] veri.db okunamadı:',e.message);return null;
 }
}

// Dizin: ilçe anahtarı → o ilçedeki satırların rowid listesi. Tabloda il/ilçe indeksi olmadığı varsayılır; bu yüzden
// tablo bir kez taranır, sonraki ilçe istekleri yalnız kendi satırlarını okur. Yeni eklenen satırlar (rowid büyür)
// her hesapta artımlı taranır; dizin 6 saatte bir baştan kurulur.
let dizin=null;
const ilceAnahtar=(d,il,ilce)=>{
 const ham=il+'\u0001'+ilce;let k=d.adlar.get(ham);
 if(k===undefined){const a=placeKey(il),b=placeKey(ilce);k=a&&b?a+'|'+b:null;d.adlar.set(ham,k)}
 return k;
};
async function dizinAl(v,olcum,yenile){
 const ino=fs.statSync(v.yol).ino,enBuyuk=Number(v.db.prepare('SELECT MAX(rowid) AS m FROM ilanlar').get().m||0);
 const gecerli=!yenile&&dizin&&dizin.yol===v.yol&&dizin.ino===ino&&Date.now()-dizin.t<OMUR&&enBuyuk>=dizin.enBuyuk;
 if(!gecerli)dizin={yol:v.yol,ino,t:Date.now(),enBuyuk:0,ilceler:new Map(),adlar:new Map()};
 const d=dizin;
 if(enBuyuk>d.enBuyuk){
  const sorgu=v.db.prepare('SELECT il,ilce,group_concat(rowid) AS idler FROM ilanlar WHERE rowid>? AND rowid<=? GROUP BY il,ilce');
  await pencereTara(sorgu,d.enBuyuk,enBuyuk,gruplar=>{
   for(const g of gruplar){
    if(g.il==null||g.ilce==null)continue;
    const k=ilceAnahtar(d,String(g.il),String(g.ilce));if(!k)continue;
    let kayit=d.ilceler.get(k);
    if(!kayit)d.ilceler.set(k,kayit={il:metin(String(g.il),100),ilce:metin(String(g.ilce),100),idler:[]});
    for(const id of String(g.idler).split(','))kayit.idler.push(+id);
   }
  },olcum);
  d.enBuyuk=enBuyuk;
 }
 return d;
}

// Kaynak satırı → hesapta kullanılan sade kayıt. Satılık değilse ya da üç kategoriden biri değilse null.
function ilanKur(r,mahAnahtar){
 if(r.ilan_no==null||kiralik(r))return null;
 const kat=kategoriBul(r);if(!KATEGORILER.includes(kat))return null;
 const fiyat=tlMi(r.para_birimi)?parseNumber(r.fiyat):null,m2=parseNumber(r.m2);
 let ilk=gunOku(r.ilk_gorulme);const son=gunOku(r.son_gorulme),ilan=gunOku(r.ilan_tarihi);
 if(ilk!=null&&son!=null&&ilk>son)ilk=son; // son görülmeden sonra "ilk görülme" olamaz
 const mah=String(r.mahalle??'');
 return {no:String(r.ilan_no),kat,mk:mahAnahtar(mah),mad:mahalleAd(mah),aktif:!kalkmis(r),
  fiyat:fiyat>0&&m2>0?fiyat:null,m2:m2>0?m2:null,ilk,son,ilan,
  // yayın başlangıcı: ilanın sitedeki tarihi ile arşivde ilk görülmeden erken olanı
  bas:ilk==null?ilan:ilan==null?ilk:Math.min(ilk,ilan)};
}
const mahAnahtarci=()=>{const m=new Map();return ham=>{let k=m.get(ham);if(k===undefined){k=placeKey(ham);m.set(ham,k)}return k}};

// İstenen ilçenin (ilceKey verilmemişse ilin tüm ilçelerinin) ilanlarını veri.db'den okur.
// Dönüş: {ilceler: Map<ilçe anahtarı,{il,ilce,ilanlar}>, fg} | null (veri.db yok / okunamadı)
async function veridenOku(ilKey,ilceKey,olcum){
 const v=await veriAc();if(!v)return null;
 try{
  for(let deneme=0;deneme<2;deneme++){
   const d=await dizinAl(v,olcum,deneme>0);
   const hedef=[...d.ilceler.keys()].filter(k=>ilceKey?k===ilKey+'|'+ilceKey:k.startsWith(ilKey+'|'));
   const ilceler=new Map(),mahAnahtar=mahAnahtarci();let uyumsuz=0,beklenen=0,bulunan=0;
   for(const k of hedef){
    const kayit=d.ilceler.get(k),tekil=new Map();beklenen+=kayit.idler.length;
    await rowidIleOku(v,kayit.idler,satirlar=>{
     for(const r of satirlar){
      // dizin eskimişse (tablo yeniden yazılmış, rowid'ler kaymış) satır başka ilçeye ait çıkar
      if(ilceAnahtar(d,String(r.il),String(r.ilce))!==k){uyumsuz++;continue}
      bulunan++;
      const x=ilanKur(r,mahAnahtar);if(x)tekil.set(kucuk(r.kaynak)+'|'+x.no,x); // aynı ilan iki kez yazılmışsa sonuncusu
     }
    },olcum);
    ilceler.set(k.split('|')[1],{il:kayit.il,ilce:kayit.ilce,ilanlar:[...tekil.values()]});
   }
   // dizin güvenilmez görünüyorsa bir kez baştan kurulup yeniden okunur
   if(deneme===0&&(uyumsuz>0||(beklenen>=20&&bulunan<beklenen*.9)))continue;
   const nolar=new Set();for(const i of ilceler.values())for(const x of i.ilanlar)nolar.add(x.no);
   return {ilceler,fg:nolar.size?await fiyatGecmisi(v.db,nolar,olcum):null};
  }
  return null;
 }catch(e){console.error('[ARZTALEP] veri.db taraması:',e.message);return null}
 finally{try{v.db.close()}catch{}}
}
async function rowidIleOku(v,idler,isle,olcum){
 const hazir=new Map();
 const sorgu=n=>{let s=hazir.get(n);if(!s)hazir.set(n,s=v.db.prepare(`SELECT ${v.secim} FROM ilanlar WHERE rowid IN (${'?,'.repeat(n).slice(0,-1)})`));return s};
 for(let i=0,boy=200;i<idler.length;){
  const p=idler.slice(i,i+boy);
  olc(olcum,()=>isle(sorgu(p.length).all(...p)));
  i+=p.length;boy=boyAyarla(boy,olcum.son,25,400);
  await mola();
 }
}
// Fiyat geçmişi: yalnız verilen ilanların kayıtları, zamana göre sıralı. Tablo yoksa ya da boşsa null.
async function fiyatGecmisi(db,nolar,olcum){
 let enBuyuk=0;
 try{
  const sutun=new Set(db.prepare('PRAGMA table_info(fiyat_gecmisi)').all().map(s=>s.name));
  if(!['ilan_no','eski','yeni','zaman'].every(s=>sutun.has(s)))return null;
  enBuyuk=Number(db.prepare('SELECT MAX(rowid) AS m FROM fiyat_gecmisi').get().m||0);
 }catch{return null}
 if(!enBuyuk)return null;
 const kayitlar=new Map(),sorgu=db.prepare('SELECT ilan_no,eski,yeni,zaman FROM fiyat_gecmisi WHERE rowid>? AND rowid<=? ORDER BY rowid');
 await pencereTara(sorgu,0,enBuyuk,satirlar=>{
  for(const r of satirlar){
   const no=String(r.ilan_no);if(!nolar.has(no))continue;
   const gun=gunOku(r.zaman),eski=parseNumber(r.eski),yeni=parseNumber(r.yeni);
   if(gun==null||!(eski>0)||!(yeni>0))continue;
   let l=kayitlar.get(no);if(!l)kayitlar.set(no,l=[]);l.push({gun,eski,yeni});
  }
 },olcum,{ilk:5000,enCok:20000}); // satırlar küçük: pencere daha geniş olabilir
 // aynı gün içindeki sıra tablo sırasıdır (sıralama kararlıdır)
 for(const l of kayitlar.values())l.sort((a,b)=>a.gun-b.gun);
 return kayitlar;
}

// ---------- emsal tablosu (veri.db yoksa) ----------
// Emsal tablosunda yalnız ilk görülme (captured_at / imported_at) ve son durum vardır: kalkma zamanı ve fiyat geçmişi yoktur.
let havuz=null;
const havuzAl=async()=>havuz||(havuz=(await import('./db.mjs')).pool);
async function emsaldenOku(ilKey,ilceKey,olcum){
 const pool=await havuzAl(),ilceler=new Map(),mahAnahtar=mahAnahtarci();
 // tek sorguda ilçe + mahalle grupları (indeks: city_key, district_key, neighborhood_key); satırlar grup grup okunur
 const [gruplar]=await pool.execute('SELECT district_key AS dk,neighborhood_key AS mk,COUNT(*) AS n FROM comparables WHERE city_key=?'+
  (ilceKey?' AND district_key=?':'')+' GROUP BY district_key,neighborhood_key',ilceKey?[ilKey,ilceKey]:[ilKey]);
 let sonMola=performance.now();
 for(const g of gruplar){
  if(!g.dk)continue;
  const mk=g.mk==null?['neighborhood_key IS NULL',[]]:['neighborhood_key=?',[g.mk]];
  for(let sonId=0;;){
   const t=performance.now();
   const [satirlar]=await pool.execute('SELECT id,category,price,currency,area,city,district,neighborhood,listing_status,captured_at,imported_at FROM comparables WHERE city_key=? AND district_key=? AND '+
    mk[0]+' AND id>? ORDER BY id LIMIT 2000',[ilKey,g.dk,...mk[1],sonId]);
   for(const r of satirlar){
    if(!KATEGORILER.includes(r.category))continue;
    let ilce=ilceler.get(g.dk);if(!ilce)ilceler.set(g.dk,ilce={il:metin(String(r.city??''),100),ilce:metin(String(r.district??''),100),ilanlar:[]});
    const fiyat=Number(r.price),m2=Number(r.area),a=gunOku(r.captured_at),b=gunOku(r.imported_at);
    // captured_at eklenti kayıtlarında son tarama zamanıdır; ilk görülme için tabloya ilk giriş (imported_at) ile erken olanı alınır
    const ilk=a==null?b:b==null?a:Math.min(a,b),mah=String(r.neighborhood??'');
    ilce.ilanlar.push({no:String(r.id),kat:r.category,mk:g.mk||mahAnahtar(mah),mad:mahalleAd(mah),aktif:r.listing_status!=='removed',
     fiyat:r.currency==='TRY'&&fiyat>0&&m2>0?fiyat:null,m2:m2>0?m2:null,ilk,son:null,ilan:null,bas:ilk});
   }
   const d=performance.now()-t;olcum.parca++;if(d>olcum.enUzun)olcum.enUzun=d;
   if(performance.now()-sonMola>15){await mola();sonMola=performance.now()}
   if(satirlar.length<2000)break;
   sonId=Number(satirlar.at(-1).id);
  }
 }
 return {ilceler,fg:null};
}

// ---------- göstergeler ----------
// L: tek kapsamın (ilçe ya da mahalle) tek kategorideki ilanları. o: ilçe düzeyinde ortak bağlam
// {ref, ilkGun, W (arşiv penceresi, gün), P (akış penceresi = min(90, W)), veri (veri.db mi), fg, tarihKapsam}.
function gostergeler(L,o){
 const {ref,W,P}=o,yok=[],neden=(gosterge,m)=>yok.push({gosterge,neden:m});
 const aktifL=L.filter(x=>x.aktif),kalkanL=L.filter(x=>!x.aktif),aktif=aktifL.length;
 // Arşiv pencereden kısaysa arşive İLK giren mevcut ilanlar "yeni" görünür; o durumda yalnız ilan tarihi bilinenler sayılır.
 const tarihliMi=o.tarihKapsam>=TARIH_KAPSAM;
 const yeniSay=N=>!W?null:W>=N?L.filter(x=>x.bas!=null&&x.bas>ref-N).length:tarihliMi?L.filter(x=>x.ilan!=null&&x.bas>ref-N).length:null;
 const yeni30=yeniSay(30),yeni90=yeniSay(90),yeniP=!W?null:W>=90?yeni90:tarihliMi?L.filter(x=>x.ilan!=null&&x.bas>ref-P).length:null;
 for(const [ad,v] of [['yeni30',yeni30],['yeni90',yeni90]])if(v==null)neden(ad,W?`Arşiv ${W} günlük ve ilan tarihi çoğu ilanda yok; yeni ilan ile arşive ilk giren mevcut ilan ayırt edilemiyor.`:'İlanlarda tarih bilgisi yok.');

 // Kalkma günü = ilanın son görüldüğü gün. Tarih yoksa ama ilan zaten son 90 günde arşive girdiyse kalkma da o süre içindedir.
 let kalkan90=null,tarihsiz=0;
 if(o.veri&&W){
  kalkan90=0;
  for(const x of kalkanL){
   const g=x.son!=null?x.son:x.ilk!=null&&x.ilk>ref-90?ref:null;
   if(g==null)tarihsiz++;else if(g>ref-90)kalkan90++;
  }
 }else neden('kalkan90',o.veri?'İlanlarda tarih bilgisi yok.':'Emsal tablosunda ilanın yayından kalkma tarihi tutulmuyor.');

 let stok=null;
 if(kalkan90==null)neden('stokAy','Kalkan ilan sayısı hesaplanamadı.');
 else if(P<30)neden('stokAy',`Arşiv 30 günden kısa (${W} gün).`);
 else if(!kalkan90)neden('stokAy','Pencerede yayından kalkan ilan yok; oran hesaplanamaz.');
 else stok=aktif*P/(30*kalkan90);

 const sureler=aktifL.filter(x=>x.bas!=null).map(x=>Math.max(0,ref-x.bas)),yayin=medyan(sureler);
 if(yayin==null)neden('medyanYayinGun','Aktif ilanlarda tarih bilgisi yok.');

 // Fiyat indirimi: penceredeki ilk kayıttaki eski fiyat ile son kayıttaki yeni fiyat karşılaştırılır (net düşüş).
 let dusen=null,dususTop=0;
 if(o.fg&&aktif){
  dusen=0;
  for(const x of aktifL){
   const k=o.fg.get(x.no);if(!k)continue;
   const p=k.filter(c=>c.gun>ref-90);if(!p.length)continue;
   const e=p[0].eski,y=p[p.length-1].yeni;
   if(y<e){dusen++;dususTop+=(e-y)/e*100}
  }
 }else neden('fiyatDusenOran',o.veri?'Arşivde fiyat geçmişi kaydı yok.':'Fiyat geçmişi yalnız ayrıntılı ilan arşivinde (veri.db) tutulur.');
 if(!dusen)neden('ortDususYuzde',dusen==null?'Fiyat geçmişi yok.':'Fiyatı düşen aktif ilan yok.');

 const birimler=aktifL.filter(x=>x.fiyat!=null).map(x=>x.fiyat/x.m2),m2Medyan=medyan(birimler);
 if(m2Medyan==null)neden('m2Medyan','TL fiyatı ve m² bilgisi olan aktif ilan yok.');

 // 90 gün önceki medyan: o gün arşivde yayında olan ilanlar, o günkü fiyatlarıyla (sonraki ilk değişikliğin "eski" fiyatı).
 let once=null;
 if(!o.veri)neden('m2Medyan90Once','Emsal tablosunda geçmiş stok ve fiyat bilgisi yok.');
 else if(!W||o.ilkGun>ref-90)neden('m2Medyan90Once',`Arşiv 90 günden kısa (${W||0} gün).`);
 else if(!o.fg)neden('m2Medyan90Once','Fiyat geçmişi olmadan 90 gün önceki fiyatlar bilinemez.');
 else{
  const T=ref-90,d=[];
  for(const x of L){
   if(x.fiyat==null||x.ilk==null||x.ilk>T)continue;
   if(!x.aktif&&!(x.son!=null&&x.son>T))continue;
   const c=o.fg.get(x.no)?.find(c=>c.gun>T);
   d.push((c?c.eski:x.fiyat)/x.m2);
  }
  if(d.length>=ESIK_ORNEK)once=medyan(d);
  else neden('m2Medyan90Once',`90 gün önce arşivde bu kapsamda ${d.length} ilan vardı (en az ${ESIK_ORNEK} gerekir).`);
 }
 const degisim=once!=null&&m2Medyan!=null?(m2Medyan/once-1)*100:null;
 if(degisim==null)neden('m2DegisimYuzde','Karşılaştırılacak iki medyandan biri yok.');

 // Haftalık akış (grafik): referans gününden geriye 7 günlük dilimler; arşiv başlangıcından önceki dilimler verilmez.
 const hafta=W?Math.min(13,Math.ceil(P/7)):0,seri=[];
 for(let h=hafta-1;h>=0;h--)seri.push({bas:gunYaz(Math.max(ref-7*h-6,ref-P+1)),bit:gunYaz(ref-7*h),yeni:yeniP==null?null:0,kalkan:kalkan90==null?null:0});
 const dilim=g=>{const h=Math.floor((ref-g)/7);return g<=ref&&g>ref-P&&h<hafta?seri[hafta-1-h]:null};
 if(yeniP!=null)for(const x of L){if(x.bas==null||(W<90&&x.ilan==null))continue;const s=dilim(Math.min(x.bas,ref));if(s)s.yeni++}
 if(kalkan90!=null)for(const x of kalkanL){const g=x.son!=null?x.son:x.ilk!=null&&x.ilk>ref-90?ref:null;const s=g==null?null:dilim(Math.min(g,ref));if(s)s.kalkan++}

 const g={aktif,yeni30,yeni90,kalkan90,medyanYayinGun:yuvarla(yayin,1),fiyatDusenOran:dusen==null?null:yuvarla(dusen/aktif,4),
  ortDususYuzde:dusen?yuvarla(dususTop/dusen,1):null,m2Medyan:yuvarla(m2Medyan),m2Medyan90Once:yuvarla(once),m2DegisimYuzde:yuvarla(degisim,1),
  stokAy:yuvarla(stok,1),baski:null,guven:null,ornek:{aktif:birimler.length,kalkan:kalkanL.length},
  fiyatiDusen:dusen,yeniAkis:yeniP,kalkanTarihsiz:tarihsiz,seri,hesaplanamayan:yok};
 g.baskiAyrinti=baskiBul(g,stok,o);g.baski=g.baskiAyrinti.etiket;
 if(!g.baski)neden('baski',g.baskiAyrinti.neden);
 // emsal tablosuyla akış göstergeleri hiç hesaplanamadığı için güven en çok "düşük" olur
 g.guven=!o.veri?'düşük':W>=GUVEN.yuksek.pencere&&aktif>=GUVEN.yuksek.aktif&&kalkan90>=GUVEN.yuksek.kalkan?'yüksek':W>=GUVEN.orta.pencere&&aktif>=GUVEN.orta.aktif?'orta':'düşük';
 return g;
}

// Piyasa baskısı: üç gösterge oy verir (+1 satıcı, −1 alıcı, 0 nötr, null oy yok). Kurallar KURAL sabitindedir.
function baskiBul(g,stok,o){
 const K=KURAL,oylar=[];
 // 1) stok süresi. Kalkan ilan çok azsa oran güvenilmez; yalnız "en az K.enAzKalkan ilan kalkmış olsaydı bile stok uzun" ise alıcı oyu verilir.
 let oy=null,not='';
 if(g.kalkan90!=null&&o.P>=30){
  if(g.kalkan90>=K.enAzKalkan)oy=stok<=K.stokSatici?1:stok>=K.stokAlici?-1:0;
  else if(g.aktif*o.P/(30*K.enAzKalkan)>=K.stokAlici){oy=-1;not=`kalkan ilan ${K.enAzKalkan}'ten az; ${K.enAzKalkan} sayılsa bile stok ${K.stokAlici} ayı aşıyor`}
  else not=`kalkan ilan ${K.enAzKalkan}'ten az`;
 }
 oylar.push({gosterge:'stokAy',ad:'Stok süresi (ay)',deger:g.stokAy,oy,kural:`≤ ${K.stokSatici} satıcı, ≥ ${K.stokAlici} alıcı`,not});
 // 2) akış dengesi: aynı pencerede kalkan ÷ yeni
 const akis=g.kalkan90!=null&&g.yeniAkis>0&&g.kalkan90+g.yeniAkis>=K.enAzAkis?g.kalkan90/g.yeniAkis:null;
 oylar.push({gosterge:'akis',ad:'Kalkan ÷ yeni ilan',deger:yuvarla(akis,2),oy:akis==null?null:akis>=K.akisSatici?1:akis<=K.akisAlici?-1:0,
  kural:`≥ ${sayiTR(K.akisSatici,2,2)} satıcı, ≤ ${sayiTR(K.akisAlici,2,2)} alıcı`,not:akis==null?`yeni + kalkan ilan ${K.enAzAkis}'dan az ya da hesaplanamadı`:''});
 // 3) fiyat indirimi yaygınlığı: yalnız alıcı yönünde oy verir (indirimin az olması tek başına satıcı piyasası göstermez)
 oylar.push({gosterge:'fiyatDusenOran',ad:'Fiyatı düşen ilan oranı',deger:g.fiyatDusenOran,oy:g.fiyatDusenOran==null?null:g.fiyatDusenOran>=K.indirimAlici?-1:0,
  kural:`≥ %${K.indirimAlici*100} alıcı`,not:''});
 const verilen=oylar.filter(x=>x.oy!=null),puan=verilen.reduce((t,x)=>t+x.oy,0);
 let etiket=null,nedenM=null;
 if(!o.veri)nedenM='Yalnız emsal tablosu kullanıldı; kalkma zamanı ve fiyat geçmişi olmadan baskı etiketi verilmez.';
 else if(g.aktif<K.enAzAktif)nedenM=`Aktif ilan sayısı ${g.aktif}; etiket için en az ${K.enAzAktif} gerekir.`;
 else if(!(o.W>=K.enAzPencereGun))nedenM=`Arşiv penceresi ${o.W||0} gün; etiket için en az ${K.enAzPencereGun} gün gerekir.`;
 else if(verilen.length<2)nedenM='Üç göstergeden en az ikisi hesaplanabilmeli; veri yetersiz.';
 else etiket=puan>=2?'satıcı lehine':puan<=-2?'alıcı lehine':'dengeli';
 return {etiket,puan:verilen.length?puan:null,oylar,neden:nedenM};
}

// Bir ilçenin tek kategorisini hesaplar: ilçe özeti + her mahalle. O kategoride ilan yoksa null.
// nefes(): hesap dilimi uzadıysa olay döngüsünü serbest bırakır (büyük ilçede mahalle mahalle ilerlenir).
async function kategoriHesapla(ilce,kat,fg,veri,bugun,nefes){
 const L=ilce.ilanlar.filter(x=>x.kat===kat);
 if(!L.length)return null;
 // Referans günü: arşivin bu ilçe ve kategorideki son gözlemi (bugün değil); pencereler bu günden geriye sayılır.
 let ref=null,ilkGun=null,tarihli=0;
 for(const x of L){
  const g=x.son!=null?x.son:x.ilk;
  if(g!=null&&(ref==null||g>ref))ref=g;
  if(x.ilk!=null&&(ilkGun==null||x.ilk<ilkGun))ilkGun=x.ilk;
  if(x.ilan!=null)tarihli++;
 }
 // emsal tablosu sürekli güncellenir ama gözlem zamanı tutmaz: referans bugündür. Saat/tarih hatasına karşı üst sınır bugün + 1.
 ref=!veri||ref==null?bugun:Math.min(ref,bugun+1);
 const W=ilkGun==null?0:Math.max(0,ref-ilkGun+1),o={ref,ilkGun,W,P:Math.min(90,W),veri,fg,tarihKapsam:tarihli/L.length};
 const mah=new Map();
 for(const x of L){if(!x.mk)continue;let m=mah.get(x.mk);if(!m)mah.set(x.mk,m={ad:x.mad,L:[]});m.L.push(x)}
 const ozet=gostergeler(L,o),mahalleler=new Map();
 await nefes();
 for(const [k,m] of mah){mahalleler.set(k,{ad:m.ad,g:gostergeler(m.L,o)});await nefes()}
 return {il:ilce.il,ilce:ilce.ilce,kaynak:veri?'veri.db':'comparables',ref,ilkGun,W,P:o.P,tarihKapsam:o.tarihKapsam,ozet,mahalleler};
}

// ---------- önbellek ve hesap sırası ----------
const onbellek=new Map();   // 'il|ilçe|kategori' → {t, omur, veri|null}
const ilOnbellek=new Map(); // il anahtarı → {t, ilceler:[ilçe anahtarı]} (il geneli sıralama)
const suren=new Map();      // aynı ilçe için süren hesap (ikinci istek aynı sözü bekler)
let sira=Promise.resolve(),bekleyen=0;
const taze=k=>k&&Date.now()-k.t<k.omur?k:null;
function sakla(anahtar,veri){
 onbellek.delete(anahtar);onbellek.set(anahtar,{t:Date.now(),omur:veri?OMUR:BOS_OMUR,veri});
 while(onbellek.size>EN_COK_KAYIT)onbellek.delete(onbellek.keys().next().value);
}
class Mesgul extends Error{}

// İlçeyi (ilceKey yoksa ilin tüm ilçelerini) hesaplar ve önbelleğe yazar. Hesaplar tek sırada yürür: aynı anda iki
// tarama olay döngüsünü iki kat meşgul etmesin.
function kur(ilKey,ilceKey){
 const ad=ilKey+'|'+(ilceKey||'*');
 if(suren.has(ad))return suren.get(ad);
 if(bekleyen>=EN_COK_BEKLEYEN)return Promise.reject(new Mesgul('Sunucu şu anda başka ilçeleri hesaplıyor; biraz sonra yeniden deneyin.'));
 bekleyen++;
 const is=sira.then(()=>kurIc(ilKey,ilceKey)).finally(()=>{bekleyen--;suren.delete(ad)});
 sira=is.catch(()=>{});suren.set(ad,is);
 return is;
}
async function kurIc(ilKey,ilceKey){
 const t0=performance.now(),olcum={parca:0,enUzun:0,son:0},bugun=bugunGun();
 let okunan=await veridenOku(ilKey,ilceKey,olcum),veri=true;
 const dolu=o=>o&&[...o.ilceler.values()].some(i=>i.ilanlar.length);
 if(!dolu(okunan)){
  veri=false;
  try{okunan=await emsaldenOku(ilKey,ilceKey,olcum)}catch(e){console.error('[ARZTALEP] emsal tablosu:',e.message);okunan=null}
 }
 const hesap={zaman:new Date().toISOString(),sureMs:0,enUzunParcaMs:0,parca:0,ilan:0};
 const yazilan=[];
 // hesap dilimleri: 12 ms'yi geçen dilimin ardından olay döngüsü serbest bırakılır (dilim süresi de ölçüme girer)
 let dilim=performance.now();
 const nefes=async()=>{
  const d=performance.now()-dilim;if(d<12)return;
  olcum.parca++;if(d>olcum.enUzun)olcum.enUzun=d;
  await mola();dilim=performance.now();
 };
 if(okunan)for(const [ik,ilce] of okunan.ilceler){
  if(!ilce.ilanlar.length)continue;
  hesap.ilan+=ilce.ilanlar.length;
  for(const kat of KATEGORILER){
   const sonuc=await kategoriHesapla(ilce,kat,okunan.fg,veri,bugun,nefes);
   if(sonuc)sonuc.hesap=hesap;
   sakla(ilKey+'|'+ik+'|'+kat,sonuc);
  }
  yazilan.push(ik);
 }
 // istenen ilçede hiç ilan yoksa bu da (daha kısa süreyle) hatırlanır: her istekte yeniden taranmasın
 if(ilceKey&&!yazilan.includes(ilceKey))for(const kat of KATEGORILER)sakla(ilKey+'|'+ilceKey+'|'+kat,null);
 if(!ilceKey){ilOnbellek.delete(ilKey);ilOnbellek.set(ilKey,{t:Date.now(),omur:yazilan.length?OMUR:BOS_OMUR,ilceler:yazilan});while(ilOnbellek.size>100)ilOnbellek.delete(ilOnbellek.keys().next().value)}
 Object.assign(hesap,{sureMs:Math.round(performance.now()-t0),enUzunParcaMs:yuvarla(olcum.enUzun,1),parca:olcum.parca});
}
async function ilceSonuc(ilKey,ilceKey,kat){
 const a=ilKey+'|'+ilceKey+'|'+kat;let k=taze(onbellek.get(a)),onbellekten=true;
 if(!k){onbellekten=false;await kur(ilKey,ilceKey);k=onbellek.get(a)}
 return {veri:k?k.veri:null,onbellekten};
}

// ---------- dışa açık işlevler ----------
const girdi=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
// İstekten gelen mahalle adı yanıta (uyarı metni, rapor, yapay zekâ bağlamı) yalnız ad karakterleriyle yansıtılır.
const adTemiz=v=>v.replace(/[^\p{L}\p{N} .,'’()\/-]/gu,'').replace(/\s+/g,' ').trim();
const disaGosterge=g=>({aktif:g.aktif,yeni30:g.yeni30,yeni90:g.yeni90,kalkan90:g.kalkan90,medyanYayinGun:g.medyanYayinGun,fiyatDusenOran:g.fiyatDusenOran,
 ortDususYuzde:g.ortDususYuzde,m2Medyan:g.m2Medyan,m2Medyan90Once:g.m2Medyan90Once,m2DegisimYuzde:g.m2DegisimYuzde,stokAy:g.stokAy,baski:g.baski,guven:g.guven});

// Kapsamın tek cümlelik özeti: yalnız hesaplanmış sayılar yazılır, yorum katılmaz.
function aciklamaYaz(s,g,yer,kat){
 const c=[`${yer} ${g.aktif} aktif satılık ${KAT_AD[kat]} ilanı var.`];
 if(g.yeniAkis!=null&&g.kalkan90!=null)c.push(`Son ${s.P} günde ${g.yeniAkis} yeni ilan girdi, ${g.kalkan90} ilan yayından kalktı`+(g.stokAy!=null?`; bu hızla mevcut stok yaklaşık ${sayiTR(g.stokAy,1)} ayda erir.`:'.'));
 if(g.medyanYayinGun!=null)c.push(`Aktif ilanların medyan yayın süresi ${sayiTR(g.medyanYayinGun)} gün.`);
 if(g.fiyatDusenOran!=null)c.push(`Aktif ilanlarda fiyatı düşen ilan oranı %${sayiTR(g.fiyatDusenOran*100,1)}`+(g.ortDususYuzde!=null?` (ortalama düşüş %${sayiTR(g.ortDususYuzde,1)}).`:'.'));
 if(g.m2Medyan!=null)c.push(`Medyan ilan fiyatı ${sayiTR(g.m2Medyan)} TL/m²`+(g.m2DegisimYuzde!=null?`; 90 gün önceki medyana göre %${sayiTR(Math.abs(g.m2DegisimYuzde),1)} ${g.m2DegisimYuzde>=0?'yüksek':'düşük'}.`:'.'));
 c.push(g.baski?`Tanımlı kurallara göre piyasa baskısı: ${g.baski}.`:'Piyasa baskısı etiketi verilemedi.');
 return c.join(' ');
}
function uyariYaz(s,g,ek){
 const u=[...ek,
  'Fiyatlar ilan (istenen) fiyatıdır; gerçekleşen satış fiyatı değildir.',
  '"Yayından kalkan" ilan satılmış sayılmaz: süre dolması, satıştan vazgeçme ya da yeniden yayımlama da ilanı kaldırır.',
  s.ilkGun!=null?`İlan arşivi bu ilçede ${gunTR(s.ilkGun)} tarihinde başlıyor (${s.W} gün); daha eski dönem ve arşive girmemiş ilanlar hesapta yok.`:'İlanlarda tarih bilgisi olmadığı için arşiv penceresi belirlenemedi.'];
 if(s.W&&s.W<90)u.push(`Arşiv 90 günden kısa: 90 günlük sayılar ${s.W} günü kapsar, 90 gün önceki medyan hesaplanamaz.`);
 if(s.kaynak!=='veri.db')u.push('Ayrıntılı ilan arşivine (veri.db) ulaşılamadı; yalnız emsal tablosu kullanıldı. Kalkan ilan, stok süresi, fiyat indirimi ve 90 günlük fiyat değişimi hesaplanamaz.');
 if(s.tarihKapsam<TARIH_KAPSAM)u.push('İlan tarihi çoğu ilanda yok: yayın süresi arşivde ilk görülme gününden sayıldı, gerçek süre daha uzun olabilir'+(s.W<180?'; arşivin ilk haftalarında arşive giren mevcut ilanlar "yeni" sayılmış olabilir.':'.'));
 const bayat=bugunGun()-s.ref;
 if(s.kaynak==='veri.db'&&bayat>10)u.push(`Arşivin bu ilçedeki son gözlemi ${bayat} gün önce (${gunTR(s.ref)}); göstergeler o güne göredir.`);
 if(g.aktif<GUVEN.orta.aktif)u.push(`Örnek küçük (${g.aktif} aktif ilan); oranlar birkaç ilanla değişir.`);
 if(g.baski==='alıcı lehine'&&s.W<180)u.push('Arşiv henüz kısa: yakalanamayan kalkan ilanlar ve arşive sonradan giren mevcut ilanlar göstergeleri alıcı yönüne kaydırır; etiket temkinli okunmalıdır.');
 if(g.stokAy!=null&&g.kalkan90<KURAL.enAzKalkan)u.push(`Stok süresi yalnız ${g.kalkan90} kalkan ilana dayanıyor; kaba bir göstergedir.`);
 if(g.kalkanTarihsiz)u.push(`${g.kalkanTarihsiz} kalkan ilanın kalkma tarihi bilinmediği için 90 günlük sayıya katılmadı.`);
 if(g.aktif&&g.ornek.aktif<g.aktif*.9)u.push(`${g.aktif-g.ornek.aktif} aktif ilan TL dışı fiyatlı ya da fiyat / m² bilgisi eksik olduğu için m² medyanına girmedi.`);
 return u;
}

export async function arzTalep({il,ilce,mahalle,kategori}={}){
 const ilKey=placeKey(girdi(il,100)),ilceKey=placeKey(girdi(ilce,100)),mah=adTemiz(girdi(mahalle,150)),mk=placeKey(mah);
 if(!ilKey||!ilceKey)return {available:false,reason:'İl ve ilçe gerekli.'};
 if(!KATEGORILER.includes(kategori))return {available:false,reason:'Kategori arsa, konut ya da isyeri olmalı.'};
 let s,onbellekten;
 try{({veri:s,onbellekten}=await ilceSonuc(ilKey,ilceKey,kategori))}
 catch(e){
  if(e instanceof Mesgul)return {available:false,reason:e.message,gecici:true};
  console.error('[ARZTALEP]',e.message);return {available:false,reason:'Arz–talep verisi alınamadı.',gecici:true};
 }
 if(!s)return {available:false,reason:`Bu ilçe için ilan arşivinde satılık ${KAT_AD[kategori]} ilanı yok.`};
 // kapsam: mahallede yeterli aktif ilan varsa mahalle, yoksa ilçe
 const m=mk?s.mahalleler.get(mk):null,mahalleMi=!!m&&m.g.aktif>=ESIK_MAHALLE,g=mahalleMi?m.g:s.ozet,ek=[];
 if(mk&&!mahalleMi)ek.push(m?`${m.ad} mahallesinde ${m.g.aktif} aktif satılık ${KAT_AD[kategori]} ilanı var (eşik ${ESIK_MAHALLE}); göstergeler ${s.ilce} ilçesi geneli içindir.`
  :`"${mah}" mahallesi için arşivde satılık ${KAT_AD[kategori]} ilanı yok (mahalle adı arşivde farklı yazılmış da olabilir); göstergeler ${s.ilce} ilçesi geneli içindir.`);
 const yer=mahalleMi?`${m.ad} mahallesinde`:`${s.ilce} ilçesinde`;
 return {available:true,kapsam:mahalleMi?'mahalle':'ilce',il:s.il,ilce:s.ilce,mahalle:mahalleMi?m.ad:mah||null,kategori,
  ...disaGosterge(g),veriAraligi:{ilk:gunYaz(s.ilkGun),son:gunYaz(s.ref)},ornek:g.ornek,aciklama:aciklamaYaz(s,g,yer,kategori),uyarilar:uyariYaz(s,g,ek),
  // sözleşmeye ek alanlar
  kaynak:s.kaynak,pencereGun:s.W,akisPencereGun:s.P,yeniAkis:g.yeniAkis,fiyatiDusen:g.fiyatiDusen,mahalleAktif:mk?(m?m.g.aktif:0):null,esikMahalle:ESIK_MAHALLE,
  baskiAyrinti:g.baskiAyrinti,hesaplanamayan:g.hesaplanamayan,seri:g.seri,hesap:{...s.hesap,onbellekten}};
}

export async function arzTalepSirala({il,ilce,kategori,enAzIlan=8,limit=50}={}){
 const ilKey=placeKey(girdi(il,100)),ilceKey=placeKey(girdi(ilce,100));
 if(!ilKey)return {available:false,reason:'İl gerekli.'};
 if(!KATEGORILER.includes(kategori))return {available:false,reason:'Kategori arsa, konut ya da isyeri olmalı.'};
 const enAz=Math.min(100000,Math.max(1,Math.round(Number(enAzIlan))||ESIK_MAHALLE)),sinir=Math.min(500,Math.max(1,Math.round(Number(limit))||50));
 let kayitlar=[];
 try{
  if(ilceKey){const {veri}=await ilceSonuc(ilKey,ilceKey,kategori);if(veri)kayitlar=[veri]}
  else{
   // il geneli: ilin ilçe listesi tazeyse ve sonuçları duruyorsa önbellekten, değilse il tek taramada hesaplanır
   let liste=taze(ilOnbellek.get(ilKey));
   if(!liste||liste.ilceler.some(ik=>!taze(onbellek.get(ilKey+'|'+ik+'|'+kategori)))){await kur(ilKey,null);liste=ilOnbellek.get(ilKey)}
   kayitlar=(liste?liste.ilceler:[]).map(ik=>onbellek.get(ilKey+'|'+ik+'|'+kategori)?.veri).filter(Boolean);
  }
 }catch(e){
  if(e instanceof Mesgul)return {available:false,reason:e.message,gecici:true};
  console.error('[ARZTALEP]',e.message);return {available:false,reason:'Arz–talep verisi alınamadı.',gecici:true};
 }
 if(!kayitlar.length)return {available:false,reason:`Bu ${ilceKey?'ilçe':'il'} için ilan arşivinde satılık ${KAT_AD[kategori]} ilanı yok.`};
 const hepsi=kayitlar.flatMap(s=>[...s.mahalleler.values()].map(m=>({mahalle:m.ad,ilce:s.ilce,...disaGosterge(m.g)}))),uygun=hepsi.filter(m=>m.aktif>=enAz);
 // en kısa stok süresi (talebe göre en dar arz) başta; stok süresi hesaplanamayanlar sonda, aktif ilan sayısına göre
 uygun.sort((a,b)=>(a.stokAy==null)-(b.stokAy==null)||(a.stokAy??0)-(b.stokAy??0)||b.aktif-a.aktif||a.mahalle.localeCompare(b.mahalle,'tr'));
 const ilk=kayitlar[0],ilkGunler=kayitlar.map(s=>s.ilkGun).filter(x=>x!=null);
 return {available:true,il:ilk.il,ilce:ilceKey?ilk.ilce:null,kategori,mahalleler:uygun.slice(0,sinir),
  // sözleşmeye ek alanlar
  kaynak:ilk.kaynak,enAzIlan:enAz,toplamMahalle:hepsi.length,uygunMahalle:uygun.length,siralama:'stok süresi artan (hesaplanamayan sonda), sonra aktif ilan azalan',
  veriAraligi:{ilk:gunYaz(ilkGunler.length?Math.min(...ilkGunler):null),son:gunYaz(Math.max(...kayitlar.map(s=>s.ref)))},
  uyarilar:['Fiyatlar ilan (istenen) fiyatıdır; satış fiyatı değildir.','"Yayından kalkan" ilan satılmış sayılmaz.',`En az ${enAz} aktif ilanı olan mahalleler listelenir; küçük örnekte oranlar birkaç ilanla değişir.`]};
}

// Gösterge tanımları ve kurallar: arayüzdeki yardım satırı buradan gelir (kural değişince metin de tek yerden değişir).
export const ARZ_TALEP_TANIM=[
 {ad:'Kapsam',tanim:`Parselin mahallesinde seçilen türde en az ${ESIK_MAHALLE} aktif satılık ilan varsa mahalle, yoksa ilçe geneli. Kiralık ve devren ilanlar hesaba girmez.`},
 {ad:'Referans günü',tanim:'Arşivin o ilçe ve türdeki son gözlem günü. 30 / 90 günlük pencereler bugünden değil bu günden geriye sayılır.'},
 {ad:'Aktif ilan',tanim:'Referans gününde yayında görünen satılık ilan sayısı (stok).'},
 {ad:'Yeni ilan (30 / 90 gün)',tanim:'Yayın başlangıcı pencere içinde olan ilan sayısı (aktif + kalkan). Yayın başlangıcı: ilanın sitedeki tarihi ile arşivde ilk görüldüğü günden erken olanı. Arşiv pencereden kısaysa yalnız ilan tarihi bilinen ilanlar sayılır; onların payı %80’in altındaysa hesaplanmaz.'},
 {ad:'Yayından kalkan (90 gün)',tanim:'Son 90 günde yayından kaldırılmış ilan sayısı; kalkma günü ilanın son görüldüğü gündür. Kalkan ilan satılmış sayılmaz.'},
 {ad:'Stok süresi (ay)',tanim:'Aktif ilan ÷ aylık kalkan ilan. Aylık kalkan = pencerede kalkan ilan ÷ (pencere günü ÷ 30); pencere 90 gün, arşiv daha kısaysa arşiv süresidir. Mevcut stokun bu hızla kaç ayda eriyeceğini gösterir; kalkan ilanların hepsi satış olmadığı için gerçek satış süresinden kısa çıkar.'},
 {ad:'Medyan yayın süresi (gün)',tanim:'Aktif ilanlarda referans günü − yayın başlangıcı farkının medyanı. Yayından kalkmış ilanlar dahil değildir.'},
 {ad:'Fiyatı düşen ilan oranı',tanim:'Aktif ilanlar içinde, son 90 gündeki fiyat geçmişine göre net fiyatı düşmüş olanların payı (penceredeki ilk kaydın eski fiyatı > son kaydın yeni fiyatı).'},
 {ad:'Ortalama düşüş (%)',tanim:'Fiyatı düşen ilanlarda (ilk eski fiyat − son yeni fiyat) ÷ ilk eski fiyat değerinin ortalaması.'},
 {ad:'Medyan m² fiyatı',tanim:'Aktif, TL fiyatlı ilanlarda ilan fiyatı ÷ m² değerlerinin medyanı. İlan (istenen) fiyatıdır.'},
 {ad:'90 gün önceki medyan ve değişim',tanim:`Referans gününden 90 gün önce arşivde yayında olan ilanların o günkü fiyatlarıyla (sonraki fiyat değişiklikleri geri alınarak) medyanı; en az ${ESIK_ORNEK} ilan gerekir. Değişim iki medyanın yüzde farkıdır: enflasyondan arındırılmamıştır ve ilan bileşimindeki değişimi de içerir.`},
 {ad:'Piyasa baskısı',tanim:`Üç gösterge oy verir. Stok süresi: ≤ ${KURAL.stokSatici} ay satıcı (+1), ≥ ${KURAL.stokAlici} ay alıcı (−1). Akış: kalkan ÷ yeni ilan ≥ ${sayiTR(KURAL.akisSatici,2,2)} satıcı (+1), ≤ ${sayiTR(KURAL.akisAlici,2,2)} alıcı (−1). Fiyatı düşen ilan oranı ≥ %${KURAL.indirimAlici*100} alıcı (−1). Toplam ≥ +2 “satıcı lehine”, ≤ −2 “alıcı lehine”, arası “dengeli”. En az ${KURAL.enAzAktif} aktif ilan, en az ${KURAL.enAzPencereGun} günlük arşiv ve en az iki oy yoksa etiket verilmez. Eşikler genel piyasa alışkanlığına dayanan kurallardır; resmî bir sınıflama değildir. Arşiv kısa ya da eksikken (kalkan ilanların bir bölümü yakalanmamışsa) göstergeler alıcı yönüne kayar.`},
 {ad:'Güven',tanim:`Yüksek: arşiv ≥ ${GUVEN.yuksek.pencere} gün, ≥ ${GUVEN.yuksek.aktif} aktif ve ≥ ${GUVEN.yuksek.kalkan} kalkan ilan. Orta: arşiv ≥ ${GUVEN.orta.pencere} gün ve ≥ ${GUVEN.orta.aktif} aktif ilan. Diğer durumlar ve yalnız emsal tablosunun kullanıldığı durum düşük.`},
 {ad:'Örnek',tanim:'aktif: m² fiyatı hesaplanabilen aktif ilan sayısı; kalkan: arşivdeki tüm kalkan ilan sayısı.'},
];

export function installArzTalep(app,deps={}){
 if(deps.pool)havuz=deps.pool;
 const q=(req,ad,n)=>typeof req.query[ad]==='string'?req.query[ad].trim().slice(0,n):'';
 const gonder=(res,r,ek)=>res.status(r.available||!r.gecici?200:503).json(ek?{...r,...ek}:r);
 app.get('/api/arztalep',async(req,res)=>{
  const il=q(req,'il',100),ilce=q(req,'ilce',100),kategori=q(req,'kategori',20);
  if(!placeKey(il)||!placeKey(ilce))return res.status(400).json({error:'İl ve ilçe gerekli.'});
  if(!KATEGORILER.includes(kategori))return res.status(400).json({error:'Kategori arsa, konut ya da isyeri olmalı.'});
  try{const r=await arzTalep({il,ilce,mahalle:q(req,'mahalle',150),kategori});gonder(res,r,r.available?{tanimlar:ARZ_TALEP_TANIM}:null)}
  catch(e){console.error('[ARZTALEP]',e.message);res.status(500).json({error:'Arz–talep hesaplanamadı.'})}
 });
 app.get('/api/arztalep/sirala',async(req,res)=>{
  const il=q(req,'il',100),kategori=q(req,'kategori',20);
  if(!placeKey(il))return res.status(400).json({error:'İl gerekli.'});
  if(!KATEGORILER.includes(kategori))return res.status(400).json({error:'Kategori arsa, konut ya da isyeri olmalı.'});
  const sayi=(ad,vars)=>{const v=q(req,ad,8);return v===''?vars:/^\d{1,6}$/.test(v)?Number(v):NaN};
  const enAzIlan=sayi('enAzIlan',ESIK_MAHALLE),limit=sayi('limit',50);
  if(!(enAzIlan>=1)||!(limit>=1&&limit<=500))return res.status(400).json({error:'enAzIlan en az 1, limit 1–500 arasında tam sayı olmalı.'});
  try{gonder(res,await arzTalepSirala({il,ilce:q(req,'ilce',100),kategori,enAzIlan,limit}))}
  catch(e){console.error('[ARZTALEP]',e.message);res.status(500).json({error:'Mahalle sıralaması hesaplanamadı.'})}
 });
}
