// Portföy izleme ("varlık yönetimi"): çalışanların bilerek eklediği parseller düzenli aralıklarla denetlenir; önemli bir değişiklik
// olduğunda uygulama içi olay (bildirim) üretilir, "uyarı" ve "kritik" olanlar ayrıca bildirim kanallarına tek özet iletiyle gider.
// Kayıt: parsel + kullanıcının kendi iş notları. Malik adı, telefon gibi kişisel veri alanı YOKTUR; serbest metin alanlarına
// telefon, e-posta ya da T.C. kimlik numarası yazılması da reddedilir (KVKK).
//
// Denetimler "denetçi" olarak kayıtlıdır (portfoyDenetciEkle). Yerleşik beş denetçi de aynı yoldan kaydolur; başka modüller
// (ör. Resmî Gazete kamulaştırma takibi) kendi denetçisini installPortfoy'dan önce ya da sonra ekleyebilir.
import crypto from 'node:crypto';
import {tabloKur,islem,simdi,jsonOku,jsonYaz,placeKey,parselAnahtar} from './tablo.mjs';
import {gorevKaydet} from './gorev.mjs';
import {summarize} from './market.mjs';
import {belediyeImar,LISTE as BELEDIYE_LISTE,KEOS_BILINEN,EIMAR_BILINEN} from './belediye.mjs';
import {bildirimGonder} from './bildirim.mjs';

const UA='Mozilla/5.0 (compatible; XRE-Parsel-Sorgu/1.0)';
const TURLER=['sahip','musteri','izleme'];
const ONEMLER=['bilgi','uyari','kritik'];
const EN_COK_PARSEL=1000;
const GEOMETRI_SINIR=60*1024;   // bayt; MySQL TEXT (64 KB) sınırının altında kalır
const ANLIK_SINIR=4096;         // denetçi başına saklanan anlık görüntü (JSON) üst sınırı
const DENETCI_SURE_MS=30000;    // bir denetçinin tek parsel için süresi
const GUN=86400e3;
// Zamanlanmış tur: en eski taranan parsellerden başlanır; sayı ve süre sınırlıdır, parseller arasında kısa mola verilir.
const TUR_ARALIK_DK=180,TUR_BASINA=300,PARSEL_ARASI_MS=250,TUR_SURE_MS=20*60000;

// ---- eşikler (olay üretme kuralları) ----
// Emsal: mahalle m² medyanı karşılaştırma tabanına göre en az %5 değişmişse olay; %10 ve üzeri "uyarı".
// Örnek hem tabanda hem yeni ölçümde en az 10 ilan olmalı: daha küçük örnekte tek ilanın girip çıkması medyanı %5'ten fazla oynatır.
const EMSAL_ESIK=0.05,EMSAL_UYARI_ESIK=0.10,EMSAL_ASGARI_ORNEK=10;
// Mahalledeki aktif ilan sayısı: tabana göre hem en az %25 hem en az 10 ilan fark varsa "belirgin" sayılır.
const ILAN_SAYI_ORAN=0.25,ILAN_SAYI_FARK=10;
// İlan eşleşmesinde alan uyumu: ilan alanı parsel alanının ±%20'si içindeyse aynı parsel olma olasılığı yüksek sayılır.
const ILAN_ALAN_TOLERANS=0.20;
const DEPREM_KM=50,DEPREM_M=4.5,DEPREM_UYARI_M=5.5;

let havuz=null,lehce='sqlite',hazir=Promise.resolve(),kuruldu=false;
const denetciler=new Map();   // ad → {ad, aciklama, aralikSaat, katiAralik, sureMs, calistir}
const suren=new Map();        // parsel kimliği → süren taramanın sözü (aynı parsel aynı anda iki kez taranmaz)
const bekleyenOnemli=[];      // kanallara henüz gitmemiş uyarı/kritik olaylar; bir sonraki özet iletisine girer

class Hata extends Error{constructor(ileti,kod=400){super(ileti);this.kod=kod}}
const bekle=ms=>new Promise(r=>setTimeout(r,ms));
function sureli(f,ms){
 let zam;
 const sinir=new Promise((_,red)=>{zam=setTimeout(()=>red(Error('zaman aşımı ('+Math.round(ms/1000)+' sn)')),ms)});
 return Promise.race([Promise.resolve().then(f),sinir]).finally(()=>clearTimeout(zam));
}

// ---------- biçim ve metin yardımcıları ----------
const sayiYaz=(n,ondalik=0)=>Number(n).toLocaleString('tr-TR',{minimumFractionDigits:ondalik,maximumFractionDigits:ondalik});
const para=n=>sayiYaz(Math.round(n))+' TL';
const yuzde=oran=>'%'+sayiYaz(Math.abs(oran)*100,1);
const TSI={timeZone:'Europe/Istanbul'};
const tarihYaz=z=>new Date(z).toLocaleDateString('tr-TR',{...TSI,day:'2-digit',month:'2-digit',year:'numeric'});
const zamanYaz=z=>new Date(z).toLocaleString('tr-TR',{...TSI,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const KAT_AD={arsa:'arsa',konut:'konut',isyeri:'iş yeri'};
const TUR_AD={sahip:'Sahip olunan',musteri:'Müşteri',izleme:'İzleme'};

const temizle=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'');
const tekSatir=(v,n)=>typeof v==='string'||typeof v==='number'?temizle(v).replace(/\s+/g,' ').trim().slice(0,n):'';
const cokSatir=(v,n)=>typeof v==='string'||typeof v==='number'?temizle(v).replace(/\r\n?/g,'\n').trim().slice(0,n):'';
function urlGecerli(v){
 if(typeof v!=='string'||v.length>1000||!/^https?:\/\//i.test(v)||/[\s<>"'`]/.test(v))return null;
 try{return new URL(v).href}catch{return null}
}
// Türkçe ya da İngilizce biçimli sayı ("4.123,45", "4123.45"); tarayıcıdaki A.sayiTR ile aynı kural.
function sayiTR(v){
 if(typeof v==='number')return Number.isFinite(v)?v:0;
 let t=String(v??'').replace(/[^\d.,-]/g,'');if(!t)return 0;
 const virgul=t.lastIndexOf(','),nokta=t.lastIndexOf('.');
 if(virgul>-1&&nokta>-1)t=virgul>nokta?t.replace(/\./g,'').replace(',','.'):t.replace(/,/g,'');
 else if(virgul>-1)t=/,\d{3}$/.test(t)&&(t.match(/,/g)||[]).length>1?t.replace(/,/g,''):t.replace(',','.');
 else if(nokta>-1&&(t.match(/\./g)||[]).length>1)t=t.replace(/\./g,'');
 const n=parseFloat(t);return Number.isFinite(n)?n:0;
}
// Halka alanı (m²): WGS84 elipsoidinde o enlemdeki derece-metre katsayılarıyla; tarayıcıdaki A.alan ile aynı hesap.
function halkaAlan(h){
 const f=h.reduce((s,p)=>s+p[1],0)/h.length*Math.PI/180,e2=0.00669437999014,w=Math.sqrt(1-e2*Math.sin(f)**2);
 const kx=Math.PI/180*6378137*Math.cos(f)/w,ky=Math.PI/180*6378137*(1-e2)/(w*w*w);
 let s=0;for(let i=0;i<h.length;i++){const a=h[i],b=h[(i+1)%h.length];s+=a[0]*kx*b[1]*ky-b[0]*kx*a[1]*ky}
 return Math.abs(s)/2;
}
const uzaklikKm=(a,b,c,d)=>{const r=Math.PI/180,x=(d-b)*r*Math.cos((a+c)/2*r),y=(c-a)*r;return Math.hypot(x,y)*6371};

// ---------- KVKK: serbest metinde kişisel veri denetimi ----------
function tcknGecerli(s){
 const d=[...s].map(Number),tek=d[0]+d[2]+d[4]+d[6]+d[8],cift=d[1]+d[3]+d[5]+d[7];
 return ((tek*7-cift)%10+10)%10===d[9]&&d.slice(0,10).reduce((a,b)=>a+b,0)%10===d[10];
}
// Bulunan kişisel veri türünün adını döndürür (yoksa null). Ad-soyad makinece ayırt edilemez; o kısım arayüzdeki uyarıya kalır.
function kisiselVeri(metin){
 const s=String(metin||'');
 if(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/.test(s))return 'e-posta adresi';
 if(/(?<!\d)(?:\+?90[\s.-]?|0)?\(?5\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?!\d)/.test(s)
  ||/(?<!\d)(?:\+?90[\s.-]?|0)\(?[2-4]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?!\d)/.test(s))return 'telefon numarası';
 for(const m of s.matchAll(/(?<!\d)[1-9]\d{10}(?!\d)/g))if(tcknGecerli(m[0]))return 'T.C. kimlik numarası';
 return null;
}

// ---------- girdi doğrulama ----------
const OZELLIK_METIN=['ilAd','ilceAd','mahalleAd','adaNo','parselNo','alan','nitelik','pafta','mevkii','zeminKmdurum','durum','ozet','kaynak','kaynakAd','kaynakNot','alanKaynak'];
// GeoJSON Feature: yalnız Polygon / MultiPolygon, koordinatlar Türkiye sınırları içinde; özelliklerden yalnız bilinen alanlar saklanır.
function geometriDogrula(g){
 if(!g||typeof g!=='object'||g.type!=='Feature'||!g.geometry||typeof g.geometry!=='object')throw new Hata('Parsel sınırı (GeoJSON Feature) gerekli.');
 const geo=g.geometry;
 if(!['Polygon','MultiPolygon'].includes(geo.type)||!Array.isArray(geo.coordinates))throw new Hata('Parsel sınırı Polygon ya da MultiPolygon olmalı.');
 let nokta=0;
 const halka=h=>{
  if(!Array.isArray(h)||h.length<3)throw new Hata('Parsel sınırı bozuk.');
  return h.map(p=>{
   if(!Array.isArray(p)||typeof p[0]!=='number'||typeof p[1]!=='number'||!(p[0]>=25&&p[0]<=46&&p[1]>=35&&p[1]<=43))throw new Hata('Parsel sınırı Türkiye sınırları içinde değil ya da bozuk.');
   if(++nokta>5000)throw new Hata('Parsel sınırı çok ayrıntılı; portföye eklenemiyor.',413);
   return [p[0],p[1]];
  });
 };
 const poligon=P=>{if(!Array.isArray(P)||!P.length||P.length>50)throw new Hata('Parsel sınırı bozuk.');return P.map(halka)};
 let coordinates;
 if(geo.type==='Polygon')coordinates=poligon(geo.coordinates);
 else{if(!geo.coordinates.length||geo.coordinates.length>50)throw new Hata('Parsel sınırı bozuk.');coordinates=geo.coordinates.map(poligon)}
 const ham=g.properties&&typeof g.properties==='object'?g.properties:{},properties={};
 for(const k of OZELLIK_METIN){const v=tekSatir(ham[k],200);if(v)properties[k]=v}
 const mid=Number(ham.mahalleId);if(Number.isSafeInteger(mid)&&mid>0)properties.mahalleId=mid;
 const kaynakUrl=urlGecerli(ham.kaynakUrl);if(kaynakUrl)properties.kaynakUrl=kaynakUrl;
 const ozellik={type:'Feature',properties,geometry:{type:geo.type,coordinates}};
 if(Buffer.byteLength(JSON.stringify(ozellik),'utf8')>GEOMETRI_SINIR)throw new Hata('Parsel sınırı çok ayrıntılı (60 KB sınırı); portföye eklenemiyor.',413);
 return ozellik;
}
function paraOku(v,ad){
 if(v===null||v===undefined||v==='')return null;
 const n=typeof v==='number'?v:Number(String(v).trim());
 if(!Number.isFinite(n)||n<0||n>=1e13)throw new Hata(ad+' 0 ile 10 trilyon arasında bir sayı olmalı.');
 return n===0?null:Math.round(n);
}
// "2024-05", "05.2024" ya da "5/2024" → "2024-05"
function ayOku(v){
 if(v===null||v===undefined||v==='')return null;
 const s=String(v).trim();
 let m=/^(\d{4})-(\d{1,2})$/.exec(s),yil,ay;
 if(m){yil=+m[1];ay=+m[2]}else if((m=/^(\d{1,2})[./-](\d{4})$/.exec(s))){ay=+m[1];yil=+m[2]}
 if(!m||ay<1||ay>12||yil<1950||yil>2100)throw new Hata('Alış ayı AA.YYYY biçiminde olmalı (ör. 05.2024).');
 return yil+'-'+String(ay).padStart(2,'0');
}
// Kullanıcının düzenleyebildiği alanlar. tamKayit: yeni kayıt (eksik alanlara varsayılan verilir); değilse yalnız gönderilen alanlar döner.
function alanlariOku(b,tamKayit){
 const c={};
 if(tamKayit||'etiket' in b)c.etiket=tekSatir(b.etiket,60);
 if(tamKayit||'tur' in b){const t=b.tur==null||b.tur===''?'izleme':String(b.tur);if(!TURLER.includes(t))throw new Hata('Tür sahip, musteri ya da izleme olmalı.');c.tur=t}
 if(tamKayit||'aciklama' in b)c.aciklama=cokSatir(b.aciklama,4000);
 if(tamKayit||'alisAy' in b)c.alis_ay=ayOku(b.alisAy);
 if(tamKayit||'alisBedeli' in b)c.alis_bedeli=paraOku(b.alisBedeli,'Alış bedeli');
 if(tamKayit||'hedefFiyat' in b)c.hedef_fiyat=paraOku(b.hedefFiyat,'Hedef fiyat');
 if(tamKayit||'izleme' in b){if(b.izleme!=null&&typeof b.izleme!=='boolean')throw new Hata('İzleme alanı açık ya da kapalı olmalı.');c.izleme=b.izleme===false?0:1}
 const kv=kisiselVeri([c.etiket,c.aciklama].filter(Boolean).join('\n'));
 if(kv)throw new Hata('Not ve etiket alanlarına '+kv+' yazılamaz (KVKK). Kişisel veriyi çıkarıp yeniden kaydedin.');
 return c;
}

// Tapu niteliğinden emsal kategorisi. Sıra mevcut kodla aynıdır (veri.mjs → kategori(): önce arsa/arazi sözcükleri, sonra iş yeri,
// sonra konut); tapu cinslerine özgü sözcükler dist/cevre.js ve dist/yapi.js'teki nitelik kurallarından alınmıştır.
// Nitelik boşsa ya da tanınmıyorsa "arsa": kayıt bir parseldir ve Değer paneli de parseli arsa emsaliyle değerler.
function nitelikKategori(nitelik){
 const s=String(nitelik||'').toLocaleLowerCase('tr-TR');
 if(/arsa|tarla|bağ|bahçe|zeytin|arazi|çiftlik|mera|çayır|fındık|ham toprak|tarım/.test(s))return 'arsa';
 if(/iş ?yeri|dükkan|dükkân|ofis|büro|depo|plaza|mağaza|fabrika|atölye|imalathane|otel|akaryakıt/.test(s))return 'isyeri';
 if(/konut|mesken|daire|villa|apartman|kargir|kârgir|ahşap|yığma|bina|(^|\s)ev(\s|$)/.test(s))return 'konut';
 return 'arsa';
}

// ---------- kayıt biçimleri ----------
const SUTUNLAR='id,anahtar,il,ilce,mahalle,mahalle_id,ada,parsel,baslik,lat,lng,alan_m2,nitelik,geometri,etiket,tur,aciklama,alis_ay,alis_bedeli,hedef_fiyat,izleme,durum,son_tarama,olusma,guncelleme';
// Denetçilere giden kayıt (dışa aktarılan sözleşme: alan adları değişmez).
function kayitYap(r){
 return {id:r.id,anahtar:r.anahtar,il:r.il,ilce:r.ilce,mahalle:r.mahalle,mahalleId:r.mahalle_id??null,ada:r.ada,parsel:r.parsel,
  lat:r.lat,lng:r.lng,alanM2:r.alan_m2??null,nitelik:r.nitelik||null,geometri:jsonOku(r.geometri),etiket:r.etiket||'',tur:r.tur||'izleme',
  alisAy:r.alis_ay||null,alisBedeli:r.alis_bedeli??null,hedefFiyat:r.hedef_fiyat??null};
}
function kayitTam(r,okunmamis={n:0,onemli:0}){
 return {...kayitYap(r),baslik:r.baslik||'',aciklama:r.aciklama||'',izleme:Boolean(r.izleme),kategori:nitelikKategori(r.nitelik),
  okunmamis:okunmamis.n,okunmamisOnemli:okunmamis.onemli,sonTarama:r.son_tarama||null,durum:jsonOku(r.durum,{})||{},olusma:r.olusma,guncelleme:r.guncelleme};
}
const olayYap=r=>({id:r.id,portfoyId:r.portfoy_id,tur:r.tur,onem:r.onem,baslik:r.baslik,ayrinti:r.ayrinti||'',kaynakUrl:r.kaynak_url||null,
 veri:jsonOku(r.veri),olusma:r.olusma,okundu:Boolean(r.okundu)});

// ---------- denetçi kaydı ----------
// calistir: async (kayit, onceki) → {anlik, olaylar:[{tur, onem, baslik, ayrinti, kaynakUrl, parmak, veri}]}
//   kayit: {id, anahtar, il, ilce, mahalle, mahalleId, ada, parsel, lat, lng, alanM2, nitelik, geometri, etiket, tur, alisAy, alisBedeli, hedefFiyat}
//   onceki: bu denetçinin aynı parsel için sakladığı son anlık görüntü (yoksa null)
//   anlik: durum[ad] altında saklanan küçük JSON (≤ 4 KB); parmak: aynı bulgunun bir daha bildirilmemesini sağlayan sabit iz
// aralikSaat: aynı parsel için iki çalıştırma arasındaki en kısa süre (varsayılan 6). "Şimdi tara" bu süreyi beklemez;
//   katiAralik:true verilirse elle taramada da beklenir (kaynağı yormamak için; ör. belediye imar sorgusu).
// Denetçi hata fırlatırsa önceki anlık görüntü korunur, parsel "veri alınamadı" olarak işaretlenir ve en geç 24 saat sonra yeniden denenir.
export function portfoyDenetciEkle(ad,{aciklama='',aralikSaat=6,calistir,katiAralik=false,sureMs=DENETCI_SURE_MS}={}){
 if(typeof ad!=='string'||!/^[a-z][a-z0-9-]{1,29}$/.test(ad))throw Error('Denetçi adı küçük harfle başlamalı; harf, rakam ve tire içerebilir (2–30 karakter).');
 if(typeof calistir!=='function')throw Error('Denetçi için "calistir" işlevi gerekli.');
 const saat=Number(aralikSaat),sure=Number(sureMs);
 denetciler.set(ad,{ad,aciklama:tekSatir(aciklama,200),aralikSaat:saat>0?Math.min(saat,24*90):6,katiAralik:Boolean(katiAralik),
  sureMs:sure>=1000&&sure<=120000?sure:DENETCI_SURE_MS,calistir});
}

// ---------- olaylar ----------
const parmakOzet=(ad,p)=>crypto.createHash('sha256').update(ad+'\u0001'+String(p)).digest('hex');
function olayDuzenle(ad,o){
 if(!o||typeof o!=='object')return null;
 const baslik=tekSatir(o.baslik,191);if(!baslik)return null;
 const kaynakUrl=urlGecerli(o.kaynakUrl);
 // parmak verilmemişse tür + başlık + kaynak kullanılır: aynı bulgu yine tek kez yazılır
 const iz=o.parmak==null||o.parmak===''?[o.tur,baslik,kaynakUrl].join('|'):String(o.parmak);
 let veri=null;try{const t=JSON.stringify(o.veri??null);if(t!=='null'&&t.length<=4000)veri=t}catch{}
 return {tur:tekSatir(o.tur,40)||ad,onem:ONEMLER.includes(o.onem)?o.onem:'bilgi',baslik,ayrinti:cokSatir(o.ayrinti,2000),kaynakUrl,parmak:parmakOzet(ad,iz.slice(0,500)),veri};
}
const OLAY_SUTUN='portfoy_id,tur,onem,baslik,ayrinti,kaynak_url,parmak,veri,olusma,okundu';
// Aynı (parsel, parmak) ikinci kez yazılmaz; etkilenen satır sayısı olayın yeni olup olmadığını söyler.
const olayEkleSql=()=>lehce==='mysql'
 ?`INSERT IGNORE INTO portfoy_olay(${OLAY_SUTUN}) VALUES(?,?,?,?,?,?,?,?,?,0)`
 :`INSERT INTO portfoy_olay(${OLAY_SUTUN}) VALUES(?,?,?,?,?,?,?,?,?,0) ON CONFLICT(portfoy_id,parmak) DO NOTHING`;

// ---------- tarama ----------
// Bir parselin denetçilerini sırayla çalıştırır. Her denetçi kendi süre sınırında ve kendi try/catch'inde: biri bozulursa diğerleri sürer.
// Sonuçlar (olaylar + anlık görüntüler) en sonda tek işlemde yazılır.
async function parselTara(satir,{zorla=false,yalniz=null}={}){
 const kayit=kayitYap(satir),eskiDurum=jsonOku(satir.durum,{})||{},sonuc=[],yazilacak={},yeniOlaylar=[];
 for(const d of [...denetciler.values()]){
  if(yalniz&&!yalniz.includes(d.ad))continue;
  const eski=eskiDurum[d.ad]||null,an=Date.now();
  const sonDeneme=eski&&Date.parse(eski.deneme||eski.zaman||'')||0;
  const beklemeMs=(eski?.hata?Math.min(d.aralikSaat,24):d.aralikSaat)*3600e3;
  if(sonDeneme&&an-sonDeneme<beklemeMs&&(!zorla||d.katiAralik)){
   sonuc.push({ad:d.ad,tamam:!eski.hata,hata:eski.hata||null,atlandi:true,sonraki:new Date(sonDeneme+beklemeMs).toISOString()});continue;
  }
  try{
   const c=await sureli(()=>d.calistir(kayit,eski?.anlik??null),d.sureMs);
   if(!c||typeof c!=='object')throw Error('denetçi sonuç döndürmedi');
   const anlik=c.anlik===undefined?eski?.anlik??null:c.anlik;
   if((JSON.stringify(anlik)||'').length>ANLIK_SINIR)throw Error('anlık görüntü 4 KB sınırını aşıyor');
   const olaylar=(Array.isArray(c.olaylar)?c.olaylar:[]).slice(0,20).map(o=>olayDuzenle(d.ad,o)).filter(Boolean);
   yazilacak[d.ad]={zaman:simdi(),deneme:simdi(),anlik,hata:null};
   for(const o of olaylar)yeniOlaylar.push({ad:d.ad,...o});
   sonuc.push({ad:d.ad,tamam:true,hata:null});
  }catch(e){
   const ileti=tekSatir(e?.message||e,160)||'bilinmeyen hata';
   // önceki anlık görüntü ve son başarılı zaman korunur: karşılaştırma tabanı bozulmaz
   yazilacak[d.ad]={zaman:eski?.zaman||null,deneme:simdi(),anlik:eski?.anlik??null,hata:ileti};
   sonuc.push({ad:d.ad,tamam:false,hata:ileti});
  }
 }
 let olayYeni=0;const olayAdet={};
 await islem(havuz,lehce,async()=>{
  const [guncel]=await havuz.query('SELECT durum,baslik,il,ilce,etiket FROM portfoy WHERE id=?',[kayit.id]);
  if(!guncel.length)return; // tarama sürerken kayıt silinmiş: olay yazılmaz
  const an=simdi();
  for(const o of yeniOlaylar){
   const [r]=await havuz.execute(olayEkleSql(),[kayit.id,o.tur,o.onem,o.baslik,o.ayrinti,o.kaynakUrl,o.parmak,o.veri,an]);
   if(!r.affectedRows)continue;
   olayYeni++;olayAdet[o.ad]=(olayAdet[o.ad]||0)+1;
   if(o.onem!=='bilgi'){
    bekleyenOnemli.push({parsel:guncel[0].baslik,yer:[guncel[0].il,guncel[0].ilce].filter(Boolean).join(' / '),etiket:guncel[0].etiket||'',onem:o.onem,baslik:o.baslik,ayrinti:o.ayrinti,kaynakUrl:o.kaynakUrl,olusma:an});
    if(bekleyenOnemli.length>200)bekleyenOnemli.shift();
   }
  }
  // Durum, o andaki kayıtla birleştirilir: tarama sürerken yapılan başka bir güncelleme ezilmez.
  let durum={...(jsonOku(guncel[0].durum,{})||{}),...yazilacak};
  if(jsonYaz(durum).length>60000)durum=Object.fromEntries(Object.entries(durum).filter(([ad])=>denetciler.has(ad)));
  await havuz.execute('UPDATE portfoy SET durum=?,son_tarama=? WHERE id=?',[jsonYaz(durum),an,kayit.id]);
 });
 for(const s of sonuc)if(olayAdet[s.ad])s.olay=olayAdet[s.ad];
 return {olayYeni,denetciler:sonuc};
}
// Aynı parsel için süren bir tarama varsa ona katılır.
function taramaBaslat(id,secenek){
 const s=suren.get(id);if(s)return s;
 const soz=(async()=>{
  const [satirlar]=await havuz.query(`SELECT ${SUTUNLAR} FROM portfoy WHERE id=?`,[id]);
  if(!satirlar.length)throw new Hata('Portföy kaydı bulunamadı.',404);
  return parselTara(satirlar[0],secenek);
 })().finally(()=>suren.delete(id));
 suren.set(id,soz);return soz;
}
const kurulu=()=>{if(!havuz)throw Error('Portföy modülü kurulmadı (installPortfoy çağrılmalı).')};

// Tek parseli hemen denetler (aralık beklenmez; katiAralik'lı denetçiler hariç). → {olayYeni, denetciler:[{ad, tamam, hata}]}
export async function portfoyTara(id){
 kurulu();await hazir;
 const n=Number(id);if(!Number.isSafeInteger(n)||n<1)throw new Hata('Geçersiz portföy kimliği.');
 return taramaBaslat(n,{zorla:true});
}

// → [{...kayit, baslik, aciklama, izleme, kategori, okunmamis, okunmamisOnemli, sonTarama, durum, olusma, guncelleme}]
export async function portfoyListe(){
 kurulu();await hazir;
 const [satirlar]=await havuz.query(`SELECT ${SUTUNLAR} FROM portfoy ORDER BY id DESC LIMIT ?`,[EN_COK_PARSEL+50]);
 const [sayilar]=await havuz.query("SELECT portfoy_id,COUNT(*) AS n,SUM(CASE WHEN onem<>'bilgi' THEN 1 ELSE 0 END) AS onemli FROM portfoy_olay WHERE okundu=0 GROUP BY portfoy_id");
 const say=new Map(sayilar.map(s=>[s.portfoy_id,{n:Number(s.n),onemli:Number(s.onemli||0)}]));
 const liste=[];
 for(let i=0;i<satirlar.length;i++){
  liste.push(kayitTam(satirlar[i],say.get(satirlar[i].id)));
  if(i%200===199)await bekle(0); // büyük portföyde geometri çözümlemesi olay döngüsünü uzun tutmasın
 }
 return liste;
}

// ---------- zamanlanmış tur ve özet bildirimi ----------
function ozetMetni(liste){
 const kritik=liste.filter(o=>o.onem==='kritik').length,uyari=liste.length-kritik;
 const baslik='Portföy: '+[kritik&&kritik+' kritik',uyari&&uyari+' uyarı'].filter(Boolean).join(', ');
 const gruplar=new Map();
 for(const o of liste.slice(0,15)){const k=o.parsel+'\u0001'+o.yer+'\u0001'+o.etiket;if(!gruplar.has(k))gruplar.set(k,[]);gruplar.get(k).push(o)}
 const satirlar=[];
 for(const [k,olaylar] of gruplar){
  const [parsel,yer,etiket]=k.split('\u0001');
  satirlar.push(parsel+(yer?' ('+yer+')':'')+(etiket?' ['+etiket+']':''));
  for(const o of olaylar){
   satirlar.push('- '+(o.onem==='kritik'?'KRİTİK':'UYARI')+': '+o.baslik);
   if(o.ayrinti)satirlar.push('  '+o.ayrinti.replace(/\s+/g,' ').slice(0,280));
   if(o.kaynakUrl)satirlar.push('  '+o.kaynakUrl);
  }
  satirlar.push('');
 }
 if(liste.length>15)satirlar.push('… ve '+(liste.length-15)+' olay daha.','');
 satirlar.push('Tümü uygulamada: Portföy > Bildirimler.');
 return {baslik,metin:satirlar.join('\n'),onem:kritik?'kritik':'uyari'};
}
// Birikmiş uyarı/kritik olaylar için TEK ileti. Kanal ayarlıyken hiçbiri gönderemediyse olaylar bir sonraki tura kalır.
async function ozetGonder(){
 if(!bekleyenOnemli.length)return {olay:0,gonderilen:[],hata:0};
 const liste=bekleyenOnemli.splice(0);
 const s=await bildirimGonder({...ozetMetni(liste),url:process.env.BILDIRIM_UYGULAMA_URL});
 if(!s.gonderilen.length&&s.hatalar.length){
  const sinir=Date.now()-2*GUN;
  bekleyenOnemli.unshift(...liste.filter(o=>Date.parse(o.olusma)>sinir));
  bekleyenOnemli.splice(200);
 }
 return {olay:liste.length,gonderilen:s.gonderilen,hata:s.hatalar.length};
}
async function turCalistir(){
 await hazir;
 const t0=Date.now();
 // En sık çalışan denetçinin aralığı dolmadan parsel yeniden ele alınmaz (10 dakikalık pay ile).
 const enKisaSaat=Math.max(1,Math.min(...[...denetciler.values()].map(d=>d.aralikSaat),24));
 const esik=new Date(t0-enKisaSaat*3600e3+600e3).toISOString();
 const [satirlar]=await havuz.query('SELECT id FROM portfoy WHERE izleme=1 AND (son_tarama IS NULL OR son_tarama<?) ORDER BY son_tarama IS NOT NULL,son_tarama,id LIMIT ?',[esik,TUR_BASINA]);
 let taranan=0,olayYeni=0;const hatalar={};
 for(const s of satirlar){
  if(Date.now()-t0>TUR_SURE_MS)break;
  if(suren.has(s.id))continue;
  try{
   const r=await taramaBaslat(s.id,{zorla:false});
   taranan++;olayYeni+=r.olayYeni;
   for(const d of r.denetciler)if(!d.tamam&&!d.atlandi)hatalar[d.ad]=(hatalar[d.ad]||0)+1;
  }catch(e){hatalar.tarama=(hatalar.tarama||0)+1;console.error('[PORTFOY] tarama:',e.message)}
  await bekle(PARSEL_ARASI_MS);
 }
 const bildirim=await ozetGonder();
 return {parsel:taranan,siradaKalan:satirlar.length-taranan,olayYeni,denetciHatalari:hatalar,bildirim};
}

// ====================================================================================================================
// Yerleşik denetçiler
// ====================================================================================================================

// Mahalledeki aktif ilanların m² fiyat özeti. Süzme kuralı emsal analiziyle aynıdır (market.mjs: TL, kaldırılmamış, fiyat ve alan dolu);
// uç değerler aynı işlevle (summarize) ayıklanır. İlan fiyatı istenen fiyattır, satış fiyatı değildir.
async function mahalleOlcum(kayit,kategori){
 const [satirlar]=await havuz.query("SELECT price,area FROM comparables WHERE city_key=? AND district_key=? AND neighborhood_key=? AND category=? AND currency='TRY' AND listing_status<>'removed' AND price>0 AND area>0 LIMIT ?",
  [placeKey(kayit.il),placeKey(kayit.ilce),placeKey(kayit.mahalle),kategori,20000]);
 const o=summarize(satirlar.map(r=>r.price/r.area)),yuvarla=v=>v==null?null:Math.round(v);
 return {n:o.n,medyan:yuvarla(o.median),p25:yuvarla(o.p25),p75:yuvarla(o.p75)};
}

// 1) emsal: parselin kategorisinde mahalle m² medyanı. Karşılaştırma tabanı (referans) yalnız olay üretildiğinde ilerler;
//    böylece her taramada küçük kalan ama birikince %5'i geçen değişim de yakalanır.
async function emsalDenetci(kayit,onceki){
 const kategori=nitelikKategori(kayit.nitelik),o=await mahalleOlcum(kayit,kategori),an=simdi();
 const yeterli=o.n>=EMSAL_ASGARI_ORNEK,olaylar=[];
 let referans=onceki&&onceki.kategori===kategori?onceki.referans||null:null;
 if(yeterli&&referans&&referans.medyan>0){
  const degisim=(o.medyan-referans.medyan)/referans.medyan;
  if(Math.abs(degisim)>=EMSAL_ESIK){
   const yon=degisim>0?'arttı':'düştü';
   olaylar.push({tur:'emsal',onem:Math.abs(degisim)>=EMSAL_UYARI_ESIK?'uyari':'bilgi',
    baslik:`Mahalle ${KAT_AD[kategori]} ilan fiyatı ${yuzde(degisim)} ${yon}`,
    ayrinti:`${kayit.mahalle} mahallesinde aktif ${KAT_AD[kategori]} ilanlarının m² medyanı ${para(referans.medyan)} → ${para(o.medyan)} (${yuzde(degisim)} ${yon}). `+
     `Örnek: ${referans.n} → ${o.n} ilan; karşılaştırılan ölçüm ${tarihYaz(referans.tarih)}. `+
     `Bunlar ilan (istenen) fiyatlarıdır, satış fiyatı değildir; karşılaştırma en az ${EMSAL_ASGARI_ORNEK} ilan olduğunda yapılır. Kaynak: XRE emsal ilan arşivi.`,
    parmak:['emsal',kategori,referans.medyan,o.medyan,String(referans.tarih).slice(0,10)].join('|'),
    veri:{kategori,onceki:referans.medyan,yeni:o.medyan,degisimYuzde:Math.round(degisim*1000)/10,oncekiOrnek:referans.n,ornek:o.n}});
   referans={medyan:o.medyan,n:o.n,tarih:an};
  }
 }else if(yeterli&&!referans)referans={medyan:o.medyan,n:o.n,tarih:an};
 return {anlik:{kategori,n:o.n,medyan:o.medyan,p25:o.p25,p75:o.p75,yeterli,asgariOrnek:EMSAL_ASGARI_ORNEK,referans},olaylar};
}

// 2) ilan: arşivde bu parselin ada/parsel numarasını taşıyan aktif ilanlar (aynı ilçe) ve mahalledeki aktif ilan sayısı.
//    Ada/parsel numarası yalnız mahalle içinde tekildir; bu yüzden eşleşme mahalle adı ya da alan uyumuyla güçlendirilir.
async function ilanDenetci(kayit,onceki){
 const ilK=placeKey(kayit.il),ilceK=placeKey(kayit.ilce),mahK=placeKey(kayit.mahalle),ada=Number(kayit.ada),parsel=Number(kayit.parsel),olaylar=[],an=simdi();
 const [adaylar]=await havuz.query("SELECT source,listing_id,title,price,area,neighborhood,neighborhood_key,category,url,ada_parsel FROM comparables WHERE city_key=? AND district_key=? AND listing_status<>'removed' AND ada_parsel LIKE ? ORDER BY id DESC LIMIT ?",
  [ilK,ilceK,'%'+ada+'%',2000]);
 const eslesen=adaylar.filter(r=>[...String(r.ada_parsel||'').matchAll(/(\d+)\s*[\/-]\s*(\d+)/g)].some(m=>Number(m[1])===ada&&Number(m[2])===parsel));
 let guclu=0,zayif=0;const ornekler=[];
 for(const r of eslesen){
  // ilan sitelerindeki mahalle adı tapu mahallesiyle birebir tutmayabilir ("Bahçelievler" ↔ "Yukarı Bahçelievler")
  const mk=r.neighborhood_key||'',ayniMahalle=mk===mahK||(mk.length>=4&&mahK.length>=4&&(mk.includes(mahK)||mahK.includes(mk)));
  const alanUyar=kayit.alanM2>0&&r.area>0&&Math.abs(r.area-kayit.alanM2)/kayit.alanM2<=ILAN_ALAN_TOLERANS;
  const kuvvetli=ayniMahalle||alanUyar;
  if(kuvvetli)guclu++;else if(++zayif>5)continue; // farklı mahalledeki aynı numaralar için taramada en çok 5 bilgi satırı
  if(ornekler.length<3&&kuvvetli)ornekler.push({kaynak:r.source,ilanNo:r.listing_id,fiyat:r.price||null,alan:r.area||null});
  const ozet=[r.title,r.neighborhood&&('ilan mahallesi: '+r.neighborhood),r.area>0&&sayiYaz(r.area)+' m²',r.price>0&&para(r.price),r.source].filter(Boolean).join(' · ');
  olaylar.push({tur:'ilan-eslesme',onem:kuvvetli?'uyari':'bilgi',
   baslik:kuvvetli?'Bu parsel ilana çıkmış olabilir':'Aynı ada/parsel numaralı ilan (mahalle ve alan uyuşmuyor)',
   ayrinti:`İlan arşivinde ${kayit.ada}/${kayit.parsel} ada/parsel numarasını taşıyan aktif ilan: ${ozet}. `+
    (kuvvetli?(ayniMahalle?'İlan aynı mahallede':'İlan başka mahalle adıyla girilmiş, alanı parselle uyumlu')+'; ada/parsel bilgisi ilan sahibinin beyanıdır, doğrulanmalıdır.'
     :`Ada/parsel numarası yalnız mahalle içinde tekildir; bu ilan büyük olasılıkla ${kayit.ilce} ilçesindeki başka bir parsele aittir.`)+' Kaynak: XRE emsal ilan arşivi.',
   kaynakUrl:r.url,parmak:'eslesme|'+r.source+'|'+r.listing_id,
   veri:{kaynak:r.source,ilanNo:r.listing_id,fiyat:r.price||null,alan:r.area||null,ilanMahalle:r.neighborhood||null,kategori:r.category,ayniMahalle,alanUyar}});
 }
 const [[say]]=await havuz.query("SELECT COUNT(*) AS n FROM comparables WHERE city_key=? AND district_key=? AND neighborhood_key=? AND listing_status<>'removed'",[ilK,ilceK,mahK]);
 const aktif=Number(say?.n||0);
 let sayiReferans=onceki?.sayiReferans||null;
 if(sayiReferans){
  const fark=aktif-sayiReferans.n;
  if(Math.abs(fark)>=Math.max(ILAN_SAYI_FARK,sayiReferans.n*ILAN_SAYI_ORAN)){
   olaylar.push({tur:'ilan-sayisi',onem:'bilgi',
    baslik:`Mahallede aktif ilan sayısı ${fark>0?'arttı':'azaldı'}: ${sayiYaz(sayiReferans.n)} → ${sayiYaz(aktif)}`,
    ayrinti:`${kayit.mahalle} mahallesinde arşivdeki aktif ilan sayısı ${sayiYaz(sayiReferans.n)} iken ${sayiYaz(aktif)} oldu`+(sayiReferans.n>0?` (${yuzde(fark/sayiReferans.n)} ${fark>0?'artış':'azalış'})`:'')+
     `; karşılaştırılan ölçüm ${tarihYaz(sayiReferans.tarih)}. Değişim en az %${ILAN_SAYI_ORAN*100} ve ${ILAN_SAYI_FARK} ilan olduğunda bildirilir. Kaynak: XRE emsal ilan arşivi.`,
    parmak:['sayi',sayiReferans.n,aktif,String(sayiReferans.tarih).slice(0,10)].join('|'),veri:{onceki:sayiReferans.n,yeni:aktif}});
   sayiReferans={n:aktif,tarih:an};
  }
 }else sayiReferans={n:aktif,tarih:an};
 return {anlik:{eslesen:guclu,zayifEslesen:zayif,ornekler,aktif,sayiReferans},olaylar};
}

// 3) imar: belediyenin açık imar sistemindeki temel plan değerleri (yalnız belediyeImar'ın kapsadığı belediyeler).
const duzAd=s=>placeKey(s).replace(/\s+/g,'');
const IMAR_KAPSAM=(()=>{
 const k=new Set(Object.keys(KEOS_BILINEN).concat(Object.keys(EIMAR_BILINEN)));
 for(const b of BELEDIYE_LISTE.belediyeler||[])if(b.keos||b.eimar)k.add(duzAd(b.il)+'|'+(b.ilce==='*'?'*':duzAd(b.ilce)));
 return k;
})();
const imarKapsar=(il,ilce)=>IMAR_KAPSAM.has(duzAd(il)+'|'+duzAd(ilce))||IMAR_KAPSAM.has(duzAd(il)+'|*');
const IMAR_ALANLAR=[['fonksiyon','Fonksiyon',null],['emsal','Emsal',2],['taks','TAKS',2],['kat','Kat adedi',0],['hmax','Hmax',2],['planAdi','Plan',null]];
const imarDeger=(v,ondalik)=>ondalik==null?(tekSatir(v,120)||null):(Number.isFinite(Number(v))&&v!==null&&v!==''?Math.round(Number(v)*100)/100:null);
const imarYaz=(v,ondalik)=>ondalik==null?String(v):sayiYaz(v,Number.isInteger(v)?Math.min(ondalik,0)||(ondalik===2?2:0):ondalik);
async function imarDenetci(kayit,onceki){
 // Kapsam dışı belediyede hiç istek atılmaz.
 if(!imarKapsar(kayit.il,kayit.ilce))return {anlik:{kapsam:false},olaylar:[]};
 const r=await belediyeImar({province:kayit.il,district:kayit.ilce,mahalleId:kayit.mahalleId?String(kayit.mahalleId):'',mahalle:kayit.mahalle,ada:String(kayit.ada),parsel:String(kayit.parsel)});
 if(!r?.available){
  // Belediye yanıt verdi ama parseli bulamadı: kesin sonuç, önceki değerler korunur. Yanıt yoksa hata sayılır ve ertesi gün yeniden denenir.
  if(r?.kaynak||/eşleşmedi/.test(r?.reason||''))return {anlik:{...(onceki||{}),kapsam:true,bulundu:false,neden:tekSatir(r.reason,160)},olaylar:[]};
  throw Error('belediye sistemi yanıt vermedi');
 }
 const ozet=r.ozet||{},saglayici=r.saglayici||'Belediye KEOS',ayniSaglayici=!onceki?.saglayici||onceki.saglayici===saglayici;
 const degerler={},degisen=[];
 for(const [k,ad,ondalik] of IMAR_ALANLAR){
  const yeni=imarDeger(ozet[k],ondalik),eski=onceki?.degerler?.[k]??null;
  // Yanıtta eksik gelen değer öncekini silmez: servis kimi zaman kısmi yanıt verir, taban korunur.
  degerler[k]=yeni??eski;
  if(yeni==null||eski==null)continue;
  // Metin alanları yalnız aynı sağlayıcıdan geldiyse karşılaştırılır (e-İmar ve KEOS aynı fonksiyonu farklı yazar).
  const farkli=ondalik==null?ayniSaglayici&&placeKey(yeni)!==placeKey(eski):Math.abs(yeni-eski)>0.005;
  if(farkli)degisen.push({k,ad,eski:imarYaz(eski,ondalik),yeni:imarYaz(yeni,ondalik)});
 }
 const olaylar=[],belge=urlGecerli(r.belge)||urlGecerli(r.kaynak);
 if(degisen.length)olaylar.push({tur:'imar',onem:'uyari',
  baslik:tekSatir('İmar bilgisi değişti: '+degisen.map(d=>`${d.ad} ${d.eski} → ${d.yeni}`).join('; '),191),
  ayrinti:'Belediyenin açık imar sisteminde bu parsel için kayıtlı değerler değişti: '+degisen.map(d=>`${d.ad} ${d.eski} → ${d.yeni}`).join('; ')+'. '+
   (onceki?.sorgu?'Önceki sorgu: '+tarihYaz(onceki.sorgu)+'. ':'')+`Kaynak: ${saglayici} (sorgu ${tarihYaz(r.sorgu||simdi())}). Resmî imar durum belgesi yerine geçmez; belediyeden doğrulanmalıdır.`,
  kaynakUrl:belge,parmak:['imar',simdi().slice(0,7),...degisen.map(d=>d.k+':'+d.eski+'>'+d.yeni)].join('|'),veri:{degisen}});
 return {anlik:{kapsam:true,bulundu:true,degerler,saglayici,kaynak:belge,sorgu:r.sorgu||simdi()},olaylar};
}

// 4) deprem: son denetimden bu yana 50 km içinde M ≥ 4,5 deprem. EMSC kataloğu dar pencereyle sorgulanır.
//    (deprem.mjs → depremOzet burada kullanılamıyor: yalnız 1990'dan beri en büyük 15 depremi döndürür ve önbellek anahtarı
//    yarıçap ile başlangıç tarihini içermez; dar pencereyle çağrılırsa raporun deprem bölümünün verisini bozar.)
//    Aynı bölgedeki parseller tek isteği paylaşır: 0,2° hücre merkezinden 65 km (50 km + hücre yarı köşegeni) sorgulanır.
const DEPREM_SORGU_KM=65,DEPREM_ONBELLEK_MS=30*60000;
const depremOnbellek=new Map(); // hücre → {zaman, baslangicMs, liste}
async function bolgeDepremleri(lat,lng,baslangicMs){
 const hLat=(Math.round(lat*5)/5).toFixed(1),hLng=(Math.round(lng*5)/5).toFixed(1),anahtar=hLat+','+hLng,c=depremOnbellek.get(anahtar);
 if(c&&Date.now()-c.zaman<DEPREM_ONBELLEK_MS&&c.baslangicMs<=baslangicMs)return c.liste;
 const gun=new Date(baslangicMs).toISOString().slice(0,10);
 const q=new URLSearchParams({lat:hLat,lon:hLng,maxradius:(DEPREM_SORGU_KM/111.2).toFixed(3),minmag:String(DEPREM_M),starttime:gun,orderby:'time',limit:'500',format:'json'});
 const r=await fetch('https://www.seismicportal.eu/fdsnws/event/1/query?'+q,{headers:{'User-Agent':UA,Accept:'application/json'},signal:AbortSignal.timeout(15000)});
 let liste=[];
 if(r.status!==204){
  if(!r.ok)throw Error('deprem kataloğu yanıt vermedi (EMSC '+r.status+')');
  const j=await r.json();
  liste=(j.features||[]).map(f=>{const p=f.properties||{};return {kimlik:tekSatir(p.unid||f.id,40),m:Number(p.mag),tip:tekSatir(p.magtype,6),ms:Date.parse(p.time),
   lat:Number(p.lat),lng:Number(p.lon),derinlik:Number.isFinite(Number(p.depth))?Math.abs(Number(p.depth)):null,yer:tekSatir(p.flynn_region,60)}})
   .filter(e=>e.kimlik&&Number.isFinite(e.m)&&Number.isFinite(e.ms)&&Number.isFinite(e.lat)&&Number.isFinite(e.lng));
 }
 if(depremOnbellek.size>300)depremOnbellek.clear();
 depremOnbellek.set(anahtar,{zaman:Date.now(),baslangicMs:Date.parse(gun),liste});
 return liste;
}
async function depremDenetci(kayit,onceki){
 if(!(kayit.lat>35&&kayit.lat<43&&kayit.lng>25&&kayit.lng<46))return {anlik:{uygun:false},olaylar:[]};
 const an=Date.now(),sonMs=onceki?.sonZaman?Date.parse(onceki.sonZaman):0;
 // Pencere en az 30 gün; uzun aradan sonra son denetimin 3 gün öncesine uzanır (katalog geç güncellenebilir), en çok 1 yıl.
 const baslangicMs=Math.max(an-365*GUN,Math.min(an-30*GUN,(sonMs||an)-3*GUN));
 const liste=(await bolgeDepremleri(kayit.lat,kayit.lng,baslangicMs)).map(e=>({...e,km:uzaklikKm(kayit.lat,kayit.lng,e.lat,e.lng)}))
  .filter(e=>e.km<=DEPREM_KM&&e.m>=DEPREM_M&&e.ms>=baslangicMs);
 // İlk denetimde penceredeki depremler "bilinen" sayılır (olay üretilmez); sonrakilerde yalnız yeni görülenler bildirilir.
 const bilinen=new Set(onceki?.bilinen||[]);
 const yeni=onceki?liste.filter(e=>!bilinen.has(e.kimlik)).sort((a,b)=>b.m-a.m).slice(0,20):[];
 const olaylar=yeni.map(e=>({tur:'deprem',onem:e.m>=DEPREM_UYARI_M?'uyari':'bilgi',
  baslik:`M ${sayiYaz(e.m,1)} deprem, parsele ${Math.round(e.km)} km`,
  ayrinti:`${zamanYaz(e.ms)} (TSİ) tarihinde ${e.yer?e.yer+' bölgesinde ':''}M ${sayiYaz(e.m,1)}${e.tip?' ('+e.tip+')':''} büyüklüğünde deprem kaydedildi; parsele uzaklığı yaklaşık ${Math.round(e.km)} km`+
   (e.derinlik!=null?`, derinlik ${sayiYaz(e.derinlik)} km`:'')+'. Büyüklük ve konum katalogda sonradan güncellenebilir. Kaynak: EMSC (Avrupa-Akdeniz Sismoloji Merkezi) deprem kataloğu.',
  kaynakUrl:'https://www.seismicportal.eu/eventdetails.html?unid='+encodeURIComponent(e.kimlik),parmak:'deprem|'+e.kimlik,
  veri:{m:e.m,km:Math.round(e.km*10)/10,zaman:new Date(e.ms).toISOString(),derinlik:e.derinlik,yer:e.yer}}));
 // Bildirilemeyenler (taramada en çok 20) bilinen sayılmaz; sonraki denetimde sıraları gelir.
 const bildirilen=new Set(yeni.map(e=>e.kimlik));
 const yeniBilinen=liste.filter(e=>!onceki||bilinen.has(e.kimlik)||bildirilen.has(e.kimlik)).map(e=>e.kimlik).slice(-150);
 const enSon=liste.slice().sort((a,b)=>b.ms-a.ms)[0];
 return {anlik:{uygun:true,sonZaman:new Date(an).toISOString(),pencereGun:Math.round((an-baslangicMs)/GUN),adet:liste.length,bilinen:yeniBilinen,
  enSon:enSon?{m:enSon.m,km:Math.round(enSon.km),zaman:new Date(enSon.ms).toISOString(),yer:enSon.yer}:null},olaylar};
}

// 5) hedef: hedef fiyat tanımlıysa kaba değer tahmini (mahalle arsa m² medyanı × parsel alanı) hedefin öbür yanına geçtiğinde olay.
async function hedefDenetci(kayit,onceki){
 const hedef=Number(kayit.hedefFiyat)||0;
 if(!(hedef>0))return {anlik:null,olaylar:[]};
 // Yapılı parselde "parsel alanı × konut m² fiyatı" anlamlı bir değer vermez; tahmin yalnız arsa kategorisinde yapılır.
 if(nitelikKategori(kayit.nitelik)!=='arsa')return {anlik:{hedef,uygun:false,neden:'yapili'},olaylar:[]};
 if(!(kayit.alanM2>0))return {anlik:{hedef,uygun:false,neden:'alan'},olaylar:[]};
 const o=await mahalleOlcum(kayit,'arsa'),ayniHedef=onceki&&onceki.hedef===hedef;
 // Örnek yetersizken önceki taraf korunur: örnek yeniden yeterli olduğunda geçiş yine yakalanır.
 if(o.n<EMSAL_ASGARI_ORNEK)return {anlik:{hedef,uygun:false,neden:'ornek',n:o.n,taraf:ayniHedef?onceki.taraf||null:null},olaylar:[]};
 const hamTahmin=o.medyan*kayit.alanM2,tahmin=Math.round(hamTahmin/10000)*10000,taraf=hamTahmin>=hedef?'ust':'alt',olaylar=[];
 if(ayniHedef&&onceki.taraf&&onceki.taraf!==taraf)olaylar.push({tur:'hedef',onem:'uyari',
  baslik:taraf==='ust'?'Kaba değer tahmini hedef fiyatı aştı':'Kaba değer tahmini hedef fiyatın altına indi',
  ayrinti:`Kaba tahmin: ${para(o.medyan)}/m² (mahalledeki ${o.n} aktif arsa ilanının medyanı) × ${sayiYaz(kayit.alanM2,2)} m² ≈ ${para(tahmin)}; hedef fiyat ${para(hedef)}. `+
   'Bu bir ekspertiz değildir: ilan (istenen) fiyatlarına dayanır, parselin imarı, konumu ve yapısı hesaba katılmaz. Kaynak: XRE emsal ilan arşivi.',
  parmak:['hedef',hedef,taraf,simdi().slice(0,7)].join('|'),veri:{tahmin,hedef,medyan:o.medyan,ornek:o.n,alanM2:kayit.alanM2,taraf}});
 return {anlik:{hedef,uygun:true,tahmin,medyan:o.medyan,n:o.n,alanM2:kayit.alanM2,taraf,oran:Math.round(hamTahmin/hedef*1000)/10},olaylar};
}

portfoyDenetciEkle('emsal',{aciklama:'Mahalledeki aktif ilanların m² medyanı (parselin kategorisinde); %5 ve üzeri değişim',aralikSaat:6,calistir:emsalDenetci});
portfoyDenetciEkle('ilan',{aciklama:'Parselin ada/parsel numarasını taşıyan ilanlar ve mahalledeki aktif ilan sayısı',aralikSaat:6,calistir:ilanDenetci});
portfoyDenetciEkle('imar',{aciklama:'Belediyenin açık imar sistemindeki plan değerleri (kapsanan belediyelerde, haftada bir)',aralikSaat:168,katiAralik:true,sureMs:45000,calistir:imarDenetci});
portfoyDenetciEkle('deprem',{aciklama:'50 km içinde M 4,5 ve üzeri deprem (EMSC kataloğu)',aralikSaat:3,calistir:depremDenetci});
portfoyDenetciEkle('hedef',{aciklama:'Hedef fiyat tanımlı arsalarda kaba değer tahmininin hedefi geçmesi',aralikSaat:6,calistir:hedefDenetci});

// ====================================================================================================================
// Kurulum ve uç noktalar
// ====================================================================================================================
// CSV hücresi: tırnaklanır; =, +, -, @ ile başlayan metin hesap tablosunda formül sayılmasın diye başına tek tırnak konur.
const csvHucre=v=>{let s=v==null?'':String(v);if(/^[=+\-@\t\r]/.test(s)&&typeof v!=='number')s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
const csvSayi=(n,ondalik=0)=>n==null||n===''?'':Number(n).toFixed(ondalik).replace('.',',');

export function installPortfoy(app,{pool,databaseMode}={}){
 if(kuruldu)return hazir;
 if(!pool)throw Error('installPortfoy: pool gerekli.');
 kuruldu=true;havuz=pool;lehce=databaseMode==='mysql'?'mysql':'sqlite';
 hazir=tabloKur(havuz,lehce,[
  'CREATE TABLE IF NOT EXISTS portfoy(id INTEGER PRIMARY KEY AUTOINCREMENT,anahtar VARCHAR(191) NOT NULL,il VARCHAR(80),ilce VARCHAR(80),mahalle VARCHAR(150),mahalle_id INTEGER,ada VARCHAR(20),parsel VARCHAR(20),baslik VARCHAR(191),lat REAL,lng REAL,alan_m2 REAL,nitelik VARCHAR(120),geometri TEXT,etiket VARCHAR(60),tur VARCHAR(20),aciklama TEXT,alis_ay VARCHAR(7),alis_bedeli REAL,hedef_fiyat REAL,izleme INTEGER NOT NULL DEFAULT 1,durum TEXT,son_tarama VARCHAR(40),olusma VARCHAR(40),guncelleme VARCHAR(40),UNIQUE(anahtar))',
  'CREATE INDEX IF NOT EXISTS idx_portfoy_tarama ON portfoy(izleme,son_tarama)',
  'CREATE TABLE IF NOT EXISTS portfoy_olay(id INTEGER PRIMARY KEY AUTOINCREMENT,portfoy_id INTEGER NOT NULL,tur VARCHAR(40),onem VARCHAR(10),baslik VARCHAR(191),ayrinti TEXT,kaynak_url TEXT,parmak VARCHAR(64) NOT NULL,veri TEXT,olusma VARCHAR(40),okundu INTEGER NOT NULL DEFAULT 0,UNIQUE(portfoy_id,parmak))',
  'CREATE INDEX IF NOT EXISTS idx_portfoy_olay_okundu ON portfoy_olay(okundu,portfoy_id)',
 ]);

 // Express 4 eşzamansız işleyicideki hatayı kendisi yakalamaz; yakalanmayan söz reddi süreci düşürür.
 const sar=f=>async(req,res)=>{
  try{await hazir;await f(req,res)}
  catch(e){
   if(e instanceof Hata)return res.status(e.kod).json({error:e.message});
   console.error('[PORTFOY]',req.method,req.path,e.message);
   if(!res.headersSent)res.status(500).json({error:'İşlem tamamlanamadı.'});
  }
 };
 const kimlik=v=>{const n=Number(v);if(!/^\d{1,12}$/.test(String(v))||!Number.isSafeInteger(n)||n<1)throw new Hata('Geçersiz kimlik.');return n};
 const govde=req=>req.body&&typeof req.body==='object'&&!Array.isArray(req.body)?req.body:{};
 const okunmamisSay=async id=>{
  const [[s]]=await havuz.query("SELECT COUNT(*) AS n,SUM(CASE WHEN onem<>'bilgi' THEN 1 ELSE 0 END) AS onemli FROM portfoy_olay WHERE okundu=0 AND portfoy_id=?",[id]);
  return {n:Number(s?.n||0),onemli:Number(s?.onemli||0)};
 };
 const tekKayit=async id=>{
  const [satirlar]=await havuz.query(`SELECT ${SUTUNLAR} FROM portfoy WHERE id=?`,[id]);
  if(!satirlar.length)throw new Hata('Portföy kaydı bulunamadı.',404);
  return kayitTam(satirlar[0],await okunmamisSay(id));
 };
 const denetciListe=()=>[...denetciler.values()].map(d=>({ad:d.ad,aciklama:d.aciklama,aralikSaat:d.aralikSaat,katiAralik:d.katiAralik}));

 app.get('/api/portfoy',sar(async(_req,res)=>{
  res.set('Cache-Control','private, no-store').json({parseller:await portfoyListe(),denetciler:denetciListe(),sinir:EN_COK_PARSEL});
 }));

 // Menü rozeti için sayılar.
 app.get('/api/portfoy/ozet',sar(async(_req,res)=>{
  const [[p]]=await havuz.query('SELECT COUNT(*) AS n,SUM(CASE WHEN izleme=1 THEN 1 ELSE 0 END) AS izlenen,MAX(son_tarama) AS son FROM portfoy');
  const [[o]]=await havuz.query("SELECT COUNT(*) AS n,SUM(CASE WHEN onem<>'bilgi' THEN 1 ELSE 0 END) AS onemli FROM portfoy_olay WHERE okundu=0");
  res.set('Cache-Control','private, no-store').json({parsel:Number(p?.n||0),izlenen:Number(p?.izlenen||0),okunmamis:Number(o?.n||0),okunmamisOnemli:Number(o?.onemli||0),sonTarama:p?.son||null});
 }));

 app.get('/api/portfoy/olaylar',sar(async(req,res)=>{
  const sinir=Math.min(500,Math.max(1,Number.parseInt(req.query.limit,10)||100)),yalnizOkunmamis=req.query.okunmamis==='1';
  const [satirlar]=await havuz.query('SELECT o.id,o.portfoy_id,o.tur,o.onem,o.baslik,o.ayrinti,o.kaynak_url,o.veri,o.olusma,o.okundu,p.baslik AS parsel_baslik,p.il,p.ilce,p.mahalle,p.etiket '+
   'FROM portfoy_olay o JOIN portfoy p ON p.id=o.portfoy_id '+(yalnizOkunmamis?'WHERE o.okundu=0 ':'')+'ORDER BY o.id DESC LIMIT ?',[sinir]);
  res.set('Cache-Control','private, no-store').json({olaylar:satirlar.map(r=>({...olayYap(r),parsel:{baslik:r.parsel_baslik,il:r.il,ilce:r.ilce,mahalle:r.mahalle,etiket:r.etiket||''}}))});
 }));

 app.get('/api/portfoy/disa-aktar.csv',sar(async(_req,res)=>{
  const liste=await portfoyListe();
  const satirlar=[['Başlık','İl','İlçe','Mahalle','Ada','Parsel','Nitelik','Alan (m²)','Etiket','Tür','Alış ayı','Alış bedeli (TL)','Hedef fiyat (TL)','İzleme',
   'Mahalle m² medyanı (TL, ilan fiyatı)','Medyan kategorisi','Örnek (ilan)','Kaba değer tahmini (TL)','Okunmamış bildirim','Son tarama','Eklenme','Not','Enlem','Boylam']];
  for(const k of liste){
   const e=k.durum.emsal?.anlik,h=k.durum.hedef?.anlik;
   satirlar.push([k.baslik,k.il,k.ilce,k.mahalle,k.ada,k.parsel,k.nitelik||'',csvSayi(k.alanM2,2),k.etiket,TUR_AD[k.tur]||k.tur,k.alisAy||'',csvSayi(k.alisBedeli),csvSayi(k.hedefFiyat),k.izleme?'Açık':'Kapalı',
    e?.yeterli?csvSayi(e.medyan):'',e?KAT_AD[e.kategori]||'':'',e?csvSayi(e.n):'',h?.uygun?csvSayi(h.tahmin):'',csvSayi(k.okunmamis),k.sonTarama?zamanYaz(k.sonTarama):'',k.olusma?tarihYaz(k.olusma):'',
    k.aciklama.replace(/\s+/g,' '),csvSayi(k.lat,6),csvSayi(k.lng,6)]);
  }
  res.set({'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="portfoy-'+simdi().slice(0,10)+'.csv"','Cache-Control':'private, no-store'})
   .send('\ufeff'+satirlar.map(s=>s.map(csvHucre).join(';')).join('\r\n')+'\r\n');
 }));

 app.post('/api/portfoy',sar(async(req,res)=>{
  const b=govde(req),geometri=geometriDogrula(b.geometri),q=geometri.properties;
  const il=tekSatir(q.ilAd,80),ilce=tekSatir(q.ilceAd,80),mahalle=tekSatir(q.mahalleAd,150),ada=String(q.adaNo??'').trim(),parsel=String(q.parselNo??'').trim();
  if(!il||!ilce||!mahalle)throw new Hata('İl, ilçe ve mahalle bilgisi olmayan parsel portföye eklenemez.');
  if(!/^\d{1,10}$/.test(ada)||!/^\d{1,10}$/.test(parsel))throw new Hata('Ada ve parsel numarası sayı olmalı.');
  const anahtar=parselAnahtar({il,ilce,mahalle,ada,parsel});
  if(!anahtar||anahtar.length>191)throw new Hata('Parsel anahtarı oluşturulamadı.');
  const alanlar=alanlariOku(b,true);
  const [var_]=await havuz.query('SELECT id FROM portfoy WHERE anahtar=?',[anahtar]);
  if(var_.length)return res.status(409).json({error:'Bu parsel zaten portföyde.',id:var_[0].id});
  const [[say]]=await havuz.query('SELECT COUNT(*) AS n FROM portfoy');
  if(Number(say.n)>=EN_COK_PARSEL)throw new Hata('Portföy sınırına ulaşıldı (en çok '+EN_COK_PARSEL+' parsel).',409);
  // Alan: istemcinin gönderdiği (tapu alanı, yoksa çizim alanı); yoksa özellikteki alan, o da yoksa sınırdan hesaplanır.
  const disHalka=geometri.geometry.type==='Polygon'?geometri.geometry.coordinates[0]:geometri.geometry.coordinates[0][0];
  const acik=disHalka.length>1&&disHalka[0][0]===disHalka.at(-1)[0]&&disHalka[0][1]===disHalka.at(-1)[1]?disHalka.slice(0,-1):disHalka;
  const gonderilen=typeof b.alanM2==='number'&&b.alanM2>0&&b.alanM2<1e9?b.alanM2:0;
  const alan=gonderilen||sayiTR(q.alan)||halkaAlan(acik);
  const lat=acik.reduce((s,p)=>s+p[1],0)/acik.length,lng=acik.reduce((s,p)=>s+p[0],0)/acik.length,an=simdi();
  const baslik=tekSatir(mahalle+' '+ada+'/'+parsel,191);
  let sonuc;
  try{
   [sonuc]=await havuz.execute('INSERT INTO portfoy(anahtar,il,ilce,mahalle,mahalle_id,ada,parsel,baslik,lat,lng,alan_m2,nitelik,geometri,etiket,tur,aciklama,alis_ay,alis_bedeli,hedef_fiyat,izleme,durum,son_tarama,olusma,guncelleme) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [anahtar,il,ilce,mahalle,q.mahalleId??null,ada,parsel,baslik,lat,lng,Math.round(alan*100)/100,tekSatir(q.nitelik,120)||null,JSON.stringify(geometri),
     alanlar.etiket,alanlar.tur,alanlar.aciklama,alanlar.alis_ay,alanlar.alis_bedeli,alanlar.hedef_fiyat,alanlar.izleme,'{}',null,an,an]);
  }catch(e){
   if(/UNIQUE|Duplicate/i.test(e.message))return res.status(409).json({error:'Bu parsel zaten portföyde.'});
   throw e;
  }
  const kayit=await tekKayit(sonuc.insertId);
  res.status(201).json({ok:true,kayit});
  // İlk tarama arka planda: karşılaştırma tabanını (anlık görüntüleri) oluşturur.
  taramaBaslat(kayit.id,{zorla:true}).catch(e=>console.error('[PORTFOY] ilk tarama:',e.message));
 }));

 app.put('/api/portfoy/:id(\\d+)',sar(async(req,res)=>{
  const id=kimlik(req.params.id),alanlar=alanlariOku(govde(req),false);
  if(!Object.keys(alanlar).length)throw new Hata('Güncellenecek alan yok.');
  // Süren tarama varsa bitmesi beklenir: eski hedefle hesaplanmış sonuç yeni kaydın üstüne yazılmasın.
  if(suren.has(id))await suren.get(id).catch(()=>{});
  const [onceki]=await havuz.query('SELECT hedef_fiyat,durum FROM portfoy WHERE id=?',[id]);
  if(!onceki.length)throw new Hata('Portföy kaydı bulunamadı.',404);
  const hedefDegisti='hedef_fiyat' in alanlar&&(alanlar.hedef_fiyat??null)!==(onceki[0].hedef_fiyat??null);
  if(hedefDegisti){const d=jsonOku(onceki[0].durum,{})||{};delete d.hedef;alanlar.durum=jsonYaz(d)}
  alanlar.guncelleme=simdi();
  // Sütun adları yukarıdaki sabit kümeden gelir (alanlariOku); değerler parametreyle bağlanır.
  const sutunlar=Object.keys(alanlar);
  await havuz.execute('UPDATE portfoy SET '+sutunlar.map(s=>s+'=?').join(',')+' WHERE id=?',[...sutunlar.map(s=>alanlar[s]),id]);
  // Hedef değiştiyse kaba tahmin hemen yeniden hesaplanır (yalnız yerel veri; dış istek yok).
  if(hedefDegisti)await taramaBaslat(id,{zorla:true,yalniz:['hedef']}).catch(()=>{});
  res.json({ok:true,kayit:await tekKayit(id)});
 }));

 app.delete('/api/portfoy/:id(\\d+)',sar(async(req,res)=>{
  const id=kimlik(req.params.id);
  if(suren.has(id))await suren.get(id).catch(()=>{});
  const silinen=await islem(havuz,lehce,async()=>{
   await havuz.execute('DELETE FROM portfoy_olay WHERE portfoy_id=?',[id]);
   const [r]=await havuz.execute('DELETE FROM portfoy WHERE id=?',[id]);
   return r.affectedRows;
  });
  if(!silinen)throw new Hata('Portföy kaydı bulunamadı.',404);
  res.json({ok:true});
 }));

 app.get('/api/portfoy/:id(\\d+)/olaylar',sar(async(req,res)=>{
  const id=kimlik(req.params.id);
  const [satirlar]=await havuz.query('SELECT id,portfoy_id,tur,onem,baslik,ayrinti,kaynak_url,veri,olusma,okundu FROM portfoy_olay WHERE portfoy_id=? ORDER BY id DESC LIMIT ?',[id,200]);
  res.set('Cache-Control','private, no-store').json({olaylar:satirlar.map(olayYap)});
 }));

 app.post('/api/portfoy/olay/:id(\\d+)/okundu',sar(async(req,res)=>{
  const id=kimlik(req.params.id),okundu=govde(req).okundu===false?0:1;
  const [r]=await havuz.execute('UPDATE portfoy_olay SET okundu=? WHERE id=?',[okundu,id]);
  if(!r.affectedRows){const [v]=await havuz.query('SELECT id FROM portfoy_olay WHERE id=?',[id]);if(!v.length)throw new Hata('Bildirim bulunamadı.',404)}
  res.json({ok:true});
 }));

 // Tümünü (ya da gövdede portfoyId verilirse yalnız o parselinkileri) okundu sayar.
 app.post('/api/portfoy/okundu',sar(async(req,res)=>{
  const b=govde(req);
  const [r]=b.portfoyId!=null
   ?await havuz.execute('UPDATE portfoy_olay SET okundu=1 WHERE okundu=0 AND portfoy_id=?',[kimlik(b.portfoyId)])
   :await havuz.execute('UPDATE portfoy_olay SET okundu=1 WHERE okundu=0');
  res.json({ok:true,guncellenen:r.affectedRows});
 }));

 app.post('/api/portfoy/:id(\\d+)/tara',sar(async(req,res)=>{
  const id=kimlik(req.params.id),sonuc=await portfoyTara(id);
  res.json({ok:true,...sonuc,kayit:await tekKayit(id)});
 }));

 gorevKaydet('portfoy-tara',{aciklama:'Portföydeki parselleri denetler (emsal, ilan, imar, deprem, hedef ve eklenen denetçiler); yeni uyarıları tek özet iletiyle bildirir',
  aralikDk:TUR_ARALIK_DK,ilkGecikmeSn:300,calistir:turCalistir});
 return hazir;
}
