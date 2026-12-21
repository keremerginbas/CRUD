// Deprem tehlike parametreleri: parselin bulunduğu noktada AFAD Türkiye Deprem Tehlike Haritası değerleri
// (PGA, Ss, S1, PGV; 475 ve 2475 yıl), zemin için kaba bir vekil (Vs30) ve karşılaştırma için ikinci bir model.
//
// Kaynak sırası
//  1) AFAD TDTH canlı servisi: GET https://tdth.afad.gov.tr/api/info (girişsiz JSON; haritanın kendi istemcisinin kullandığı uç).
//     Rapordaki sayı, kullanıcının tdth.afad.gov.tr'de aynı koordinat için göreceği sayıyla aynı olsun diye önce buna gidilir.
//  2) Depodaki resmî 0,1° parametre ızgarası (veri/afad-izgara-0p1.json.gz): 2018/11275 sayılı Karar eki tablo
//     (Resmî Gazete 18.03.2018, 30364 mükerrer). Çift doğrusal aradeğerleme canlı servise göre PGA(475)'te ortalama
//     0,0017 g, en çok 0,012 g (%1,8) sapıyor (araştırmada 24 kara noktası).
//  Zemin vekili : USGS Global Vs30 Mosaic'in Türkiye kesiti (topoğrafik eğim tabanlı küresel model; ölçüm değildir).
//  İkinci model : ESHM20 PGA(475) (EFEHR, CC BY 4.0). Yalnız karşılaştırma içindir; başlık değeri her zaman AFAD'dır.
//
// Hukuki sınırlar: sayısal değerler kaynak gösterilerek kullanılır. AFAD harita görseli ve WMS karosu rapora gömülmez
// (AFAD yayında kullanım için izin başvurusu bekliyor). MTA Yer Bilimleri Portalı verisi (sıvılaşma, heyelan) ticari
// kullanıma kapalı olduğu için hiç kullanılmaz. Kişisel veri yoktur; AFAD yanıtındaki sokak ve bina alanları okunmaz.
//
// Sonuç model tabanlı, bölgesel bir göstergedir: zemin etüdünün ve TBDY-2018 hesabının yerini tutmaz, bir yapının
// güvenliği hakkında hüküm değildir. Arayüz metinleri (dist/deprem-tehlike.js) bunu açıkça söyler.
import {readFile} from 'node:fs/promises';
import {gunzip} from 'node:zlib';
import {promisify} from 'node:util';
import {tabloKur,upsertSql,simdi,jsonOku,jsonYaz} from './tablo.mjs';
import {gorevKaydet} from './gorev.mjs';

const UA='Mozilla/5.0 (compatible; XRE-Parsel-Sorgu/1.0)';
const GUNLUK='[DEPREM TEHLIKE]';
export const KAYNAK_CANLI='AFAD TDTH (canlı servis)';
export const KAYNAK_YEREL='AFAD 0,1° resmî ızgara (yerel aradeğerleme)';
// Rapor tablosunun gerektirdiği katmanlar; canlı servisten ve yerel ızgaradan aynı liste istenir.
export const KATMANLAR=['PGA_475','PGA_2475','SS_475','SS_2475','S1_475','S1_2475','PGV_475'];
// Akla yatkınlık sınırları: canlı yanıtta bunların dışında kalan sayı bozuk veri sayılır (Türkiye'de PGA(2475) en çok 1,35 g).
const UST_SINIR={PGA:5,SS:10,S1:5,PGV:1000};

// Türkiye'yi içine alan kutu; Vs30 kesiti de bu kutuyu kapsar. Dışındaki koordinat reddedilir.
const KUTU={latMin:35.5,latMax:42.5,lngMin:25.5,lngMax:45.0};
export const turkiyeKutusunda=(lat,lng)=>lat>=KUTU.latMin&&lat<=KUTU.latMax&&lng>=KUTU.lngMin&&lng<=KUTU.lngMax;

// Canlı servise sıra beklemesi dahil ayrılan toplam süre. Araştırma 8 sn önerir; arayüzdeki en kısa sağlayıcı sınırı
// (yapay zekâ verisi, 7 sn) aşılmasın diye 6 sn tutuldu. Servisin olağan yanıt süresi 0,2–1,5 sn.
const CANLI_SURE_MS=6000;
const CANLI_EN_AZ_MS=1500;      // sıradan sonra bundan az süre kalıyorsa istek hiç atılmaz
const CANLI_ARALIK_MS=500;      // AFAD'a ardışık iki isteğin başlangıcı arasında en az bu kadar (saniyede en çok 2 istek)
const DEVRE_ESIK=5;             // ardışık bu kadar hatadan sonra canlı servise ara verilir
const DEVRE_MOLA_MS=15*60e3;
const KALICI_MS=30*86400e3;     // harita 2018'den beri değişmedi: canlı servis sonucu 30 gün saklanır
const GECICI_MS=10*60e3;        // canlı servise ulaşılamadan üretilen sonuç kısa tutulur ki sonra canlı değerle yenilensin
const BELLEK_SINIR=2000;
const TABLO_SINIR=100000;
const YANIT_SINIR_BAYT=64*1024; // canlı yanıt ~1,5 KB; bundan büyük gövde okunmaz

// Düzey eşikleri (g). AFAD haritasının PGA (475 yıl) lejantındaki sınıf sınırlarından üçü; adlandırma XRE'ye aittir,
// AFAD'ın ya da yönetmeliğin sınıflaması değildir. Türkiye kara alanı bu eşiklerle kabaca dörde bölünür
// (yaklaşık %31 / %29 / %21 / %19; paylar aşağıda ızgaradan hesaplanır ve yanıtla birlikte verilir).
export const DUZEY_ESIK=[0.20,0.30,0.40];
export const DUZEY_AD=['düşük','orta','yüksek','çok yüksek'];
const yuvarla=(x,n)=>Math.round(x*10**n)/10**n;
// İki ondalığa yuvarlama, arayüzdekiyle aynı kural: önce binde bire, sonra yüzde bire (yarım yukarı). Doğrudan x*100
// yuvarlamak 0,965 gibi sayılarda ikili gösterim yüzünden aşağı kayabiliyor.
const ikiOndalik=x=>Math.round(Math.round(x*1000)/10)/100;
// Sınıflama ekranda gösterilen iki ondalıklı değer üzerinden yapılır: "0,40 g" yazıp "yüksek" demek çelişki olurdu.
const duzeySira=pga=>{const g=ikiOndalik(pga);let i=0;while(i<DUZEY_ESIK.length&&g>=DUZEY_ESIK[i])i++;return i};

const bekle=ms=>new Promise(r=>setTimeout(r,ms));
const uzaklikKm=(lat1,lng1,lat2,lng2)=>{const r=Math.PI/180,x=(lng2-lng1)*r*Math.cos((lat1+lat2)/2*r),y=(lat2-lat1)*r;return Math.hypot(x,y)*6371};
const temizMetin=(v,uzunluk)=>String(v).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,uzunluk);
// Veri dosyalarının tanımındaki "2022-09-28" biçimli tarihi "28.09.2022" yapar; biçim tutmuyorsa boş döner.
const tarihTR=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('.'):'';

// Ortam değişkenleri çağrı anında okunur: modül .env yüklenmeden içe aktarılmış olsa da doğru değer kullanılır.
// Taban adresi yalnız işletmeci değiştirebilir (deneme ve taşınma için); kullanıcı girdisinden adres üretilmez.
const afadTaban=()=>{const v=String(process.env.XRE_AFAD_TDTH_URL||'').trim().replace(/\/+$/,'');return /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(v)?v:'https://tdth.afad.gov.tr'};
const canliAcik=()=>process.env.XRE_DEPREM_CANLI!=='false';

// ---------- yerel veri dosyaları (ilk kullanımda bir kez açılır) ----------
const VERI=new URL('./veri/',import.meta.url);
const gunzipAsync=promisify(gunzip);
// Okuma ve açma olay döngüsünü tutmaz (dosya ve zlib işleri iş parçacığı havuzunda yürür).
async function dosyaOku(ad){
 const b=await readFile(new URL(ad,VERI));
 return ad.endsWith('.gz')?gunzipAsync(b):b;
}
// Dosya eksik ya da bozuksa özellik o kaynak olmadan çalışmayı sürdürür; hata bir kez günlüğe yazılır.
const birKez=(ad,uret)=>{
 let soz=null;
 return ()=>soz||(soz=uret().catch(e=>{console.error(GUNLUK,ad+' okunamadı:',e.message);return null}));
};

// Izgara dosyası: {lon0,lat0,adim,nx,ny,bos,katman:{AD:{olcek,fark:[…]}},kara?}. Değerler tam sayıya ölçeklenmiş ve
// ardışık fark olarak saklanır (komşu düğümler yakın olduğundan gzip daha iyi sıkıştırır); birikimli toplam özgün değeri verir.
async function izgaraAc(ad){
 const g=JSON.parse((await dosyaOku(ad)).toString('utf8'));
 const n=g.nx*g.ny,katman={};
 if(!(n>0)||!g.katman)throw Error('ızgara tanımı eksik');
 for(const [k,o] of Object.entries(g.katman)){
  if(!Array.isArray(o.fark)||o.fark.length!==n||!(o.olcek>0))throw Error(k+' katmanı ızgara boyutuyla uyuşmuyor');
  const d=new Int32Array(n);
  let onceki=0;
  for(let i=0;i<n;i++){onceki+=o.fark[i];d[i]=onceki}
  katman[k]={d,olcek:o.olcek};
 }
 let kara=null;
 if(typeof g.kara==='string'&&g.kara.length===n){
  kara=new Uint8Array(n);
  for(let i=0;i<n;i++)kara[i]=g.kara.charCodeAt(i)===49?1:0;
 }
 return {lon0:g.lon0,lat0:g.lat0,adim:g.adim,nx:g.nx,ny:g.ny,bos:g.bos,katman,kara,meta:g.meta||{}};
}
const afadIzgara=birKez('AFAD ızgarası',async()=>{
 const g=await izgaraAc('afad-izgara-0p1.json.gz');
 const eksik=KATMANLAR.filter(k=>!g.katman[k]);
 if(eksik.length)throw Error('eksik katman: '+eksik.join(','));
 return g;
});
const eshmIzgara=birKez('ESHM20 ızgarası',()=>izgaraAc('eshm20-pga475-tr.json.gz'));
const vs30Raster=birKez('Vs30 kesiti',async()=>{
 const m=JSON.parse((await dosyaOku('vs30-tr.meta.json')).toString('utf8'));
 const b=await dosyaOku('vs30-tr.bin.gz');
 if(!(m.nx>0&&m.ny>0)||b.length!==m.nx*m.ny*2)throw Error('ikili dosya boyutu tanımla uyuşmuyor');
 if(![m.lonBati,m.latKuzey,m.adimDerece].every(Number.isFinite)||!m.kod||!Number.isInteger(m.kod.su)||!Number.isInteger(m.kod.veriYok))throw Error('tanım dosyası eksik');
 return {m,b,bolu:Math.round(1/m.adimDerece)};
});

// Düzenli ızgarada çift doğrusal aradeğerleme. Eksik köşeler (kapsam dışı düğümler) dışarıda bırakılır, ağırlıklar kalan
// köşelere göre yeniden ölçeklenir. Dönüş: {deger, eksik} | null (dört köşenin hiçbiri yok).
function ornekle(g,ad,lat,lng){
 const k=g.katman[ad];
 if(!k)return null;
 const fx=(lng-g.lon0)/g.adim,fy=(lat-g.lat0)/g.adim,ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy;
 let toplam=0,agirlik=0,eksik=0;
 for(const [dx,dy,w] of [[0,0,(1-tx)*(1-ty)],[1,0,tx*(1-ty)],[0,1,(1-tx)*ty],[1,1,tx*ty]]){
  const x=ix+dx,y=iy+dy,v=x<0||y<0||x>=g.nx||y>=g.ny?g.bos:k.d[y*g.nx+x];
  if(v===g.bos){eksik++;continue}
  toplam+=v*w;agirlik+=w;
 }
 return agirlik<1e-9?null:{deger:toplam/agirlik/k.olcek,eksik};
}
// Noktayı çevreleyen dört düğümden kaçı AFAD haritasının çizdiği Türkiye kara alanında.
function karaKoseSayisi(g,lat,lng){
 if(!g.kara)return 4;
 const ix=Math.floor((lng-g.lon0)/g.adim),iy=Math.floor((lat-g.lat0)/g.adim);
 let n=0;
 for(const [dx,dy] of [[0,0],[1,0],[0,1],[1,1]]){
  const x=ix+dx,y=iy+dy;
  if(x>=0&&y>=0&&x<g.nx&&y<g.ny&&g.kara[y*g.nx+x])n++;
 }
 return n;
}

// Resmî 0,1° ızgaradan değerler. Dönüş: {durum:'ok',degerler,karaKose,eksik} | {durum:'kapsam_disi'} | null (ızgara okunamadı).
// Çevredeki dört düğümün hiçbiri Türkiye kara alanında değilse canlı servis gibi "kapsam dışı" sayılır
// (araştırmada 40 rastgele noktada canlı servisin kararıyla aynı çıktı).
export async function afadYerel(lat,lng){
 const g=await afadIzgara();
 if(!g)return null;
 const karaKose=karaKoseSayisi(g,lat,lng);
 if(!karaKose)return {durum:'kapsam_disi'};
 const degerler={};
 let eksik=0;
 for(const ad of KATMANLAR){
  const o=ornekle(g,ad,lat,lng);
  if(!o)return {durum:'kapsam_disi'};
  degerler[ad]=yuvarla(o.deger,3);
  eksik=Math.max(eksik,o.eksik);
 }
 return {durum:'ok',degerler,karaKose,eksik};
}

// ESHM20 PGA(475), ortalama, kaya VS30 = 800 m/s. EFEHR servisi en yakın düğümü döndürdüğü (aradeğerleme yapmadığı) ve
// fay yakınında bu yanıltıcı olduğu için değer yerel ızgaradan aradeğerlenir.
export async function eshmYerel(lat,lng){
 const g=await eshmIzgara();
 if(!g)return null;
 const o=ornekle(g,'PGA_475',lat,lng);
 if(!o)return null;
 const indirme=tarihTR(g.meta.indirme);
 return {pga475:yuvarla(o.deger,3),
  kaynak:'ESHM20 (Danciu vd., 2021; EFEHR, CC BY 4.0): ortalama, kaya Vs30 = 800 m/s; 0,1° düğümlerden aradeğerleme'+(indirme?'; veri EFEHR servisinden '+indirme+' tarihinde alındı':'')};
}

// TBDY-2018 Tablo 16.1'in yalnız (VS)30 ölçütü. Tabloda sınıf (N60)30 ve (cu)30 ile de tanımlanır ve ZF ayrıca sahada
// belirlenir; bu yüzden sonuç "zemin sınıfı" değil, Vs30'un düştüğü aralıktır.
function vs30Araligi(vs30){
 if(vs30>1500)return {sinif:'ZA',aralik:'1500 m/s üzeri'};
 if(vs30>760)return {sinif:'ZB',aralik:'760–1500 m/s'};
 if(vs30>360)return {sinif:'ZC',aralik:'360–760 m/s'};
 if(vs30>=180)return {sinif:'ZD',aralik:'180–360 m/s'};
 return {sinif:'ZE',aralik:'180 m/s altı'};
}
const VS30_UYARI='Ölçüm değildir: topoğrafik eğimden türetilmiş küresel modelin yaklaşık 0,9 km’lik hücre değeridir. Dolgu, alüvyon, sıvılaşma ve yeraltı suyu gibi yerel koşulları göremez; ZE ve ZF zeminleri hiç ayırt edemez. Yerel zemin sınıfı ancak zemin etüdüyle belirlenir (TBDY-2018 madde 16.4.1).';
// Dönüş: {deger, sinif, aralik, kaynak, uyari, komsuHucre, kaymaM} | null (su alanı, kapsam dışı ya da dosya okunamadı).
export async function vs30Oku(lat,lng){
 const r=await vs30Raster();
 if(!r)return null;
 const {m,b,bolu}=r,ix=Math.round((lng-m.lonBati)*bolu),iy=Math.round((m.latKuzey-lat)*bolu);
 const al=(x,y)=>x<0||y<0||x>=m.nx||y>=m.ny?m.kod.veriYok:b.readUInt16LE((y*m.nx+x)*2);
 let deger=al(ix,iy),kaymaM=0;
 if(deger===m.kod.veriYok||deger===m.kod.su){
  // Kıyı ve göl kenarındaki parsellerde hücre su olarak kodlu olabilir: ±2 hücre (yaklaşık 2 km) içindeki en yakın kara
  // hücresi alınır ve bu açıkça bildirilir.
  let en=null;
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
   const d=al(ix+dx,iy+dy);
   if(d===m.kod.veriYok||d===m.kod.su)continue;
   const km=uzaklikKm(lat,lng,m.latKuzey-(iy+dy)/bolu,m.lonBati+(ix+dx)/bolu);
   if(!en||km<en.km)en={d,km};
  }
  if(!en)return null;
  deger=en.d;kaymaM=Math.round(en.km*1000);
 }
 const a=vs30Araligi(deger),dosyaTarihi=tarihTR(m.kaynakTarihi);
 return {deger,sinif:a.sinif,aralik:a.aralik,
  kaynak:'USGS Global Vs30 Mosaic (Heath vd., 2020'+(dosyaTarihi?'; veri dosyası '+dosyaTarihi:'')+'): topoğrafik eğim tabanlı küresel model, yaklaşık 0,9 km hücre',
  uyari:VS30_UYARI+(kaymaM?' Parselin hücresi su alanı olarak kodlu; '+kaymaM+' m uzaktaki en yakın kara hücresi kullanıldı (kıyı hücresi, güvenilirlik daha düşük).':''),
  komsuHucre:kaymaM>0,kaymaM};
}

// PGA(475) değerinin Türkiye içindeki yeri: AFAD ızgarasının Türkiye kara düğümleri üzerinden dağılım. Kuzeye gidildikçe
// 0,1°'lik hücrenin alanı küçüldüğü için her düğüm cos(enlem) ile ağırlıklandırılır.
const turkiyeDagilimi=birKez('Türkiye dağılımı',async()=>{
 const g=await afadIzgara();
 if(!g||!g.kara)return null;
 const k=g.katman.PGA_475,dugum=[];
 let toplam=0;
 for(let i=0;i<k.d.length;i++){
  if(!g.kara[i]||k.d[i]===g.bos)continue;
  const w=Math.cos((g.lat0+Math.floor(i/g.nx)*g.adim)*Math.PI/180);
  dugum.push([k.d[i]/k.olcek,w]);toplam+=w;
 }
 if(!dugum.length)return null;
 dugum.sort((a,b)=>a[0]-b[0]);
 const pay=DUZEY_AD.map(()=>0),egri=[];
 let birikim=0;
 for(const [pga,w] of dugum){pay[duzeySira(pga)]+=w/toplam*100;egri.push([pga,birikim]);birikim+=w/toplam}
 // Paylar tam sayıya yuvarlanırken toplam 100 kalsın: artan puanlar küsuratı en büyük olanlara verilir.
 const tam=pay.map(Math.floor);
 pay.map((x,i)=>[x-tam[i],i]).sort((a,b)=>b[0]-a[0]).slice(0,100-tam.reduce((a,b)=>a+b,0)).forEach(([,i])=>tam[i]++);
 return {egri,pay:tam};
});
// Dönüş: {yuzdelik: kara alanının yüzde kaçında değer daha düşük, pay: düzeylerin kara alanındaki yüzde payları} | null
async function turkiyeIcindekiYer(pga){
 const d=await turkiyeDagilimi();
 if(!d)return null;
 let alt=0,ust=d.egri.length;
 while(alt<ust){const orta=(alt+ust)>>1;if(d.egri[orta][0]<pga)alt=orta+1;else ust=orta}
 const oran=alt<d.egri.length?d.egri[alt][1]:1;
 return {yuzdelik:Math.min(99,Math.max(1,Math.round(oran*100))),pay:d.pay};
}

// ---------- AFAD canlı servisi ----------
// Yanıt gövdesi sınırlı okunur: beklenmeyen büyük bir gövde belleği doldurmasın.
async function sinirliMetin(yanit,enCok){
 const okuyucu=yanit.body.getReader(),parcalar=[];
 let toplam=0;
 for(;;){
  const {done,value}=await okuyucu.read();
  if(done)break;
  toplam+=value.length;
  if(toplam>enCok){await okuyucu.cancel().catch(()=>{});throw Error('yanıt beklenenden büyük')}
  parcalar.push(value);
 }
 return Buffer.concat(parcalar).toString('utf8');
}
// Dönüş: {durum:'ok',degerler:{PGA_475:…},fay:{ad,km}|null} | {durum:'kapsam_disi'}; diğer her durumda hata fırlatır.
// "kapsam dışı": servisin önündeki güvenlik duvarı Türkiye kara alanı dışındaki (deniz, göl, yurt dışı) noktalarda
// "Request Rejected" HTML'i döndürür; AFAD'ın kendi istemcisi de bunu böyle yorumlar. Gerçek bir engellemeden ayırt edilemez.
export async function afadCanli(lat,lng,sureMs=CANLI_SURE_MS){
 const adres=afadTaban()+'/api/info?lon='+lng.toFixed(4)+'&lat='+lat.toFixed(4)+'&layers='+KATMANLAR.join(',')+'&includeDetails=true';
 const r=await fetch(adres,{headers:{'User-Agent':UA,'Accept':'application/json'},signal:AbortSignal.timeout(sureMs),redirect:'error'});
 const metin=await sinirliMetin(r,YANIT_SINIR_BAYT);
 if(/^\s*</.test(metin)){
  if(metin.includes('The requested URL was rejected'))return {durum:'kapsam_disi'};
  throw Error('beklenmeyen HTML yanıtı (HTTP '+r.status+')');
 }
 let j;
 try{j=JSON.parse(metin)}catch{throw Error('JSON değil (HTTP '+r.status+')')}
 if(j&&j.error==='outside_land')return {durum:'kapsam_disi'};
 if(!r.ok||!j||typeof j!=='object'||j.error)throw Error('HTTP '+r.status+(j&&j.error?' '+temizMetin(j.error,40):''));
 const degerler={};
 for(const o of Array.isArray(j.items)?j.items:[]){
  if(!o||!KATMANLAR.includes(o.layer))continue;
  // value3: üç ondalıklı metin. "value" alanı float32'den çevrildiği için 0.41200000047 gibi artık taşır, kullanılmaz.
  const v=Number(o.value3);
  if(Number.isFinite(v)&&v>0&&v<UST_SINIR[o.layer.split('_')[0]])degerler[o.layer]=v;
 }
 const eksik=KATMANLAR.filter(k=>!(k in degerler));
 if(eksik.length)throw Error('yanıtta eksik ya da geçersiz katman: '+eksik.join(','));
 // Adres bölümünden yalnız en yakın diri fay okunur (kaynağı MTA Diri Fay Haritası); sokak ve bina alanlarına dokunulmaz.
 const a=j.address&&typeof j.address==='object'?j.address:{};
 const fayAd=typeof a.enYakinFay==='string'?temizMetin(a.enYakinFay,80):'';
 const fayKm=Number(a.fayMesafeKm);
 const fay=fayAd?{ad:fayAd,km:a.fayMesafeKm!=null&&Number.isFinite(fayKm)&&fayKm>=0&&fayKm<3000?yuvarla(fayKm,1):null}:null;
 return {durum:'ok',degerler,fay};
}

// Devre kesici: ardışık DEVRE_ESIK hatadan sonra DEVRE_MOLA_MS boyunca canlı servise gidilmez, yerel ızgarayla devam edilir.
// Mola bitince ilk hata molayı yeniler (sayaç eşiğin bir altında bekler); başarılı ilk yanıt sayacı sıfırlar.
const devre={hata:0,kadar:0};
function devreHata(neden){
 // Günlük dolmasın diye yalnız seri başındaki hata ve mola kararı yazılır.
 if(++devre.hata===1)console.warn(GUNLUK,'AFAD canlı servisi yanıt vermedi, yerel ızgara kullanıldı:',neden);
 if(devre.hata<DEVRE_ESIK)return;
 devre.hata=DEVRE_ESIK-1;devre.kadar=Date.now()+DEVRE_MOLA_MS;
 console.warn(GUNLUK,'AFAD canlı servisine '+DEVRE_MOLA_MS/60000+' dk ara verildi (ardışık hata):',neden);
}
// AFAD'a kibar davranmak için isteklerin başlangıçları arasında en az CANLI_ARALIK_MS bırakılır. Sıra, ayrılan süreyi
// yiyecek kadar uzunsa canlı sorgudan vazgeçilir: kullanıcı beklemez, servise de yığılma olmaz.
let sonBaslangic=0;
function siraAl(butceMs){
 const an=Date.now(),baslangic=Math.max(an,sonBaslangic+CANLI_ARALIK_MS),bekleme=baslangic-an;
 if(bekleme>butceMs-CANLI_EN_AZ_MS)return null;
 sonBaslangic=baslangic;
 return bekleme;
}
// Dönüş: afadCanli sonucu | {durum:'kapali'|'mola'|'sira'} (istek atılmadı) | {durum:'hata',mesaj}
async function canliSorgu(lat,lng){
 if(!canliAcik())return {durum:'kapali'};
 if(Date.now()<devre.kadar)return {durum:'mola'};
 const bekleme=siraAl(CANLI_SURE_MS);
 if(bekleme==null)return {durum:'sira'};
 if(bekleme>0)await bekle(bekleme);
 try{
  const a=await afadCanli(lat,lng,CANLI_SURE_MS-bekleme);
  if(a.durum==='ok')devre.hata=0;
  return a;
 }catch(e){
  const mesaj=temizMetin(e&&e.message||e,120);
  devreHata(mesaj);
  return {durum:'hata',mesaj};
 }
}

// ---------- önbellek: bellek (süreç ömrü) + tablo (30 gün) ----------
const bellek=new Map();   // anahtar → {v, son}
const suren=new Map();    // anahtar → Promise (aynı nokta için eşzamanlı istekler tek hesapta birleşir)
function bellekYaz(anahtar,v,sureMs){
 bellek.delete(anahtar);
 bellek.set(anahtar,{v,son:Date.now()+sureMs});
 // Map ekleme sırasını korur: sınır aşılınca en eski onda bir atılır.
 if(bellek.size>BELLEK_SINIR){let n=BELLEK_SINIR/10;for(const k of bellek.keys()){bellek.delete(k);if(--n<=0)break}}
 return v;
}
let vt=null;              // installDepremTehlike doldurur: {pool, mod, hazir}
let sonVtHata=0;
const vtHata=(is,e)=>{if(Date.now()-sonVtHata>60e3){sonVtHata=Date.now();console.error(GUNLUK,is,e.message)}};
// Tabloda yalnız canlı servisten gelen ham değerler tutulur; Vs30, ikinci model ve düzey her yanıtta yerel veriden
// yeniden kurulur (ucuzdur, kod güncellenince eski metinler tabloda kalmaz).
const kayitGecerli=v=>!!v&&typeof v==='object'&&!!v.d&&KATMANLAR.every(k=>Number.isFinite(v.d[k]))&&
 (v.fay==null||(typeof v.fay==='object'&&typeof v.fay.ad==='string'&&(v.fay.km==null||Number.isFinite(v.fay.km))));
async function tabloOku(anahtar){
 if(!vt)return null;
 try{
  await vt.hazir;
  const [satirlar]=await vt.pool.execute('SELECT veri,zaman FROM deprem_tehlike WHERE anahtar=? LIMIT 1',[anahtar]);
  const s=satirlar&&satirlar[0];
  if(!s)return null;
  const t=Date.parse(s.zaman);
  if(!Number.isFinite(t)||Date.now()-t>KALICI_MS)return null;
  const v=jsonOku(s.veri);
  return kayitGecerli(v)?{d:v.d,fay:v.fay||null,zaman:new Date(t).toISOString()}:null;
 }catch(e){vtHata('önbellek okunamadı:',e);return null}
}
async function tabloYaz(anahtar,kayit,zaman){
 if(!vt)return;
 try{
  await vt.hazir;
  await vt.pool.execute(upsertSql(vt.mod,'deprem_tehlike',['anahtar','veri','zaman'],['anahtar']),[anahtar,jsonYaz(kayit),zaman]);
 }catch(e){vtHata('önbelleğe yazılamadı:',e)}
}

// ---------- birleşik sorgu ----------
// Veri yokken dönen nesnelerdeki "kod" arayüzün durumu ayırt etmesi içindir: kapsam_disi | veri_yok | gecersiz_koordinat.
const YOK_KAPSAM={available:false,kod:'kapsam_disi',reason:'Nokta, AFAD deprem tehlike haritasının kapsadığı Türkiye kara alanının dışında.'};
const UYARI_YEREL='Değerler AFAD canlı servisinden değil, resmî 0,1° parametre tablosunun yerel kopyasından aradeğerleme ile hesaplandı. Canlı servisle fark küçüktür: 24 noktalık karşılaştırmada PGA (475 yıl) için ortalama 0,002 g, en çok 0,012 g (%1,8).';
const UYARI_CANLI_YOK='AFAD canlı servisinden yanıt alınamadı.';
const UYARI_CANLI_RED='AFAD canlı servisi bu nokta için değer döndürmedi (kıyı, göl ya da sınır kenarı olabilir).';
const UYARI_KENAR='Nokta ızgaranın kenarında: eksik düğümler dışarıda bırakılarak hesaplandı.';

async function hesapla(lat,lng,anahtar){
 const uyarilar=[];
 let degerler=null,fay=null,canli=false,sorgu=simdi(),sureMs=KALICI_MS,supheliRed=false;
 const kayit=await tabloOku(anahtar);
 if(kayit){
  degerler=kayit.d;fay=kayit.fay;canli=true;sorgu=kayit.zaman;
  sureMs=Math.max(60e3,Date.parse(kayit.zaman)+KALICI_MS-Date.now());
 }else{
  const c=await canliSorgu(lat,lng);
  if(c.durum==='ok'){
   degerler=c.degerler;fay=c.fay;canli=true;
   tabloYaz(anahtar,{d:degerler,fay},sorgu);
  }else{
   // Canlı servis yapılandırmayla kapalıysa ızgara sonucu kesindir; aksi hâlde kısa tutulur ki sonra canlı değerle yenilensin.
   if(c.durum!=='kapali')sureMs=GECICI_MS;
   const y=await afadYerel(lat,lng);
   if(!y)return bellekYaz(anahtar,c.durum==='kapsam_disi'?YOK_KAPSAM:{available:false,kod:'veri_yok',reason:'Deprem tehlike verisi alınamadı (AFAD servisine ulaşılamadı, yerel ızgara okunamadı).'},GECICI_MS);
   if(y.durum!=='ok')return bellekYaz(anahtar,YOK_KAPSAM,c.durum==='kapsam_disi'?KALICI_MS:sureMs);
   degerler=y.degerler;
   if(c.durum==='kapsam_disi'){
    uyarilar.push(UYARI_CANLI_RED);
    supheliRed=y.karaKose===4;
   }else if(c.durum!=='kapali')uyarilar.push(UYARI_CANLI_YOK);
   uyarilar.push(UYARI_YEREL);
   if(y.eksik)uyarilar.push(UYARI_KENAR);
  }
 }
 // İkincil kaynaklardaki beklenmeyen bir hata ana değeri düşürmesin: o alan boş kalır.
 const sessiz=soz=>soz.catch(e=>{console.error(GUNLUK,e&&e.message||e);return null});
 const [vs30,eshm20,turkiye]=await Promise.all([sessiz(vs30Oku(lat,lng)),sessiz(eshmYerel(lat,lng)),sessiz(turkiyeIcindekiYer(degerler.PGA_475))]);
 // Canlı servis göl ve kıyı sularını da "kapsam dışı" sayar; bu olağandır. Çevresi tümüyle kara olan ve Vs30 kesitinde de
 // kara görünen bir noktada aynı yanıt olağan değildir (istek engelleniyor olabilir): yalnız o zaman devre kesiciye işlenir.
 if(supheliRed&&vs30&&!vs30.komsuHucre)devreHata('kara içindeki nokta için "kapsam dışı" yanıtı');
 return bellekYaz(anahtar,{
  available:true,
  kaynak:canli?KAYNAK_CANLI:KAYNAK_YEREL,canli,
  pga475:degerler.PGA_475,pga2475:degerler.PGA_2475,
  ss475:degerler.SS_475,ss2475:degerler.SS_2475,
  s1475:degerler.S1_475,s12475:degerler.S1_2475,
  pgv475:degerler.PGV_475,
  enYakinFay:fay,
  vs30,eshm20,
  duzey:DUZEY_AD[duzeySira(degerler.PGA_475)],duzeyEsik:DUZEY_ESIK,turkiye,
  sorgu,uyarilar,
 },sureMs);
}

// Diğer modüllerin de çağırabileceği işlev. Hata fırlatmaz; veri yoksa {available:false, kod, reason} döner.
// Koordinat yaklaşık 11 m'ye (4 ondalık) yuvarlanır: önbellek anahtarı ve AFAD'a giden koordinat aynıdır.
export async function depremTehlike(lat,lng){
 lat=Number(lat);lng=Number(lng);
 if(!Number.isFinite(lat)||!Number.isFinite(lng)||!turkiyeKutusunda(lat,lng))return {available:false,kod:'gecersiz_koordinat',reason:'Türkiye sınırları içinde geçerli bir koordinat gerekli.'};
 lat=yuvarla(lat,4);lng=yuvarla(lng,4);
 const anahtar=lat.toFixed(4)+','+lng.toFixed(4);
 const h=bellek.get(anahtar);
 if(h&&h.son>Date.now())return h.v;
 if(!suren.has(anahtar)){
  suren.set(anahtar,hesapla(lat,lng,anahtar)
   .catch(e=>{console.error(GUNLUK,e&&e.message||e);return {available:false,kod:'veri_yok',reason:'Deprem tehlike verisi alınamadı.'}})
   .finally(()=>suren.delete(anahtar)));
 }
 return suren.get(anahtar);
}

// ---------- bakım görevi ----------
// Bilinen bir noktada canlı değer yerel ızgarayla karşılaştırılır: AFAD servisinin sözleşmesi (adres, katman adı, biçim)
// değişirse ya da harita güncellenirse burada görünür. Tolerans, araştırmada ölçülen en büyük farkın (0,012 g) iki katıdır.
const KANARYA={ad:'Ankara Çankaya',lat:39.9219,lng:32.8260,tolerans:0.025};
async function kanarya(){
 if(!canliAcik())return {durum:'atlandı',neden:'canlı servis yapılandırmayla kapalı'};
 try{
  await bekle(siraAl(60000)||0);
  const [c,y]=await Promise.all([afadCanli(KANARYA.lat,KANARYA.lng,8000),afadYerel(KANARYA.lat,KANARYA.lng)]);
  if(c.durum!=='ok')return {durum:'HATA',nokta:KANARYA.ad,neden:'canlı servis değer döndürmedi'};
  devre.hata=0;devre.kadar=0;
  if(!y||y.durum!=='ok')return {durum:'HATA',nokta:KANARYA.ad,neden:'yerel ızgara okunamadı',canliPga475:c.degerler.PGA_475};
  const fark=yuvarla(Math.abs(c.degerler.PGA_475-y.degerler.PGA_475),3);
  return {durum:fark<=KANARYA.tolerans?'TAMAM':'HATA',nokta:KANARYA.ad,canliPga475:c.degerler.PGA_475,izgaraPga475:y.degerler.PGA_475,fark};
 }catch(e){return {durum:'HATA',nokta:KANARYA.ad,neden:temizMetin(e&&e.message||e,120)}}
}
// Resmî tablo dosyası 2018'den beri değişmedi. Boyutu ya da ETag'i değişirse harita güncellenmiş olabilir ve depodaki
// ızgaranın yeniden üretilmesi gerekir; bu yalnız bildirilir, kendiliğinden bir şey indirilmez.
export async function kaynakDosyaDenetle(){
 const g=await afadIzgara(),k=g&&g.meta&&g.meta.kaynakDosya;
 if(!k||!canliAcik())return {durum:'atlandı'};
 try{
  const r=await fetch(afadTaban()+'/downloads/parametre.xlsx',{method:'HEAD',headers:{'User-Agent':UA},signal:AbortSignal.timeout(8000),redirect:'error'});
  if(!r.ok)return {durum:'bilinmiyor',neden:'HTTP '+r.status};
  const boyut=Number(r.headers.get('content-length')),etag=r.headers.get('etag');
  const ayni=boyut===k.boyut&&(!etag||!k.etag||etag===k.etag);
  return ayni?{durum:'TAMAM',boyut}:{durum:'DEĞİŞMİŞ',boyut,etag:etag?temizMetin(etag,60):null,beklenenBoyut:k.boyut,beklenenEtag:k.etag||null};
 }catch(e){return {durum:'bilinmiyor',neden:temizMetin(e&&e.message||e,120)}}
}
async function bakim(){
 const ozet={silinen:0,kayit:null,kanarya:null,kaynakDosya:null};
 if(vt){
  await vt.hazir;
  const esik=new Date(Date.now()-KALICI_MS).toISOString();
  const [silme]=await vt.pool.execute('DELETE FROM deprem_tehlike WHERE zaman<?',[esik]);
  ozet.silinen=Number(silme&&silme.affectedRows)||0;
  const [say]=await vt.pool.execute('SELECT COUNT(*) AS n FROM deprem_tehlike');
  ozet.kayit=Number(say&&say[0]&&say[0].n)||0;
  if(ozet.kayit>TABLO_SINIR){
   // Üst sınır aşıldıysa en yeni TABLO_SINIR kayıt bırakılır (iki lehçede de çalışan biçimde: sınırdaki zaman bulunur, eskileri silinir).
   const [sinir]=await vt.pool.execute('SELECT zaman FROM deprem_tehlike ORDER BY zaman DESC LIMIT 1 OFFSET '+TABLO_SINIR);
   if(sinir&&sinir[0]){
    const [fazla]=await vt.pool.execute('DELETE FROM deprem_tehlike WHERE zaman<=?',[sinir[0].zaman]);
    ozet.silinen+=Number(fazla&&fazla.affectedRows)||0;
   }
  }
 }
 ozet.kanarya=await kanarya();
 await bekle(1000);
 ozet.kaynakDosya=await kaynakDosyaDenetle();
 return ozet;
}

// ---------- kurulum ----------
// Sorgu parametresi yalnız düz ondalık sayı olabilir ("39.9219"); dizi, nesne, üstel ya da onaltılık yazım reddedilir.
const sayiOku=v=>typeof v==='string'&&/^-?\d{1,3}(\.\d{1,12})?$/.test(v)?Number(v):null;

export function installDepremTehlike(app,{pool,databaseMode}={}){
 if(pool){
  vt={pool,mod:databaseMode||'sqlite',hazir:tabloKur(pool,databaseMode||'sqlite',[
   'CREATE TABLE IF NOT EXISTS deprem_tehlike(id INTEGER PRIMARY KEY AUTOINCREMENT,anahtar VARCHAR(40) NOT NULL,veri TEXT,zaman VARCHAR(40),UNIQUE(anahtar))',
   'CREATE INDEX IF NOT EXISTS idx_deprem_tehlike_zaman ON deprem_tehlike(zaman)',
  ])};
 }
 // GET /api/deprem/tehlike?lat=..&lng=..  → depremTehlike() çıktısı; kutu dışı ya da bozuk koordinat 400.
 app.get('/api/deprem/tehlike',async(req,res)=>{
  const lat=sayiOku(req.query.lat),lng=sayiOku(req.query.lng);
  if(lat==null||lng==null||!turkiyeKutusunda(lat,lng))return res.status(400).json({error:'Türkiye içinde geçerli koordinat gerekli (enlem 35,5–42,5; boylam 25,5–45,0).'});
  try{res.json(await depremTehlike(lat,lng))}
  catch(e){console.error(GUNLUK,e&&e.message||e);res.status(502).json({error:'Deprem tehlike verisi alınamadı.'})}
 });
 gorevKaydet('deprem-tehlike-bakim',{
  aciklama:'Deprem tehlike önbelleğinde süresi dolan kayıtları siler; AFAD canlı servisini bilinen bir noktayla ve resmî tablo dosyasının sürümünü denetler',
  aralikDk:7*24*60,ilkGecikmeSn:900,calistir:bakim});
}
