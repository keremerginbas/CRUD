// Koordinat dönüşümü denetimi (dış bağımlılık yok):  node scripts/test-projeksiyon.mjs
// Beklenen değerler proj4 2.5.0 ile, belediye harita istemcilerinin kendi tanımlarından üretilmiştir.
import {tanimBul,wgs84e,wgs84ten,sistemTani,TANIM} from '../server/projeksiyon.mjs';

// [EPSG, ed50 seçeneği, enlem, boylam, beklenen sağa (m), beklenen yukarı (m)]
const BEKLENEN=[
 [2321,'netcad',39.954776,32.633909,468752.0422,4424749.1098],
 [2321,'tr',39.954776,32.633909,468745.7257,4424756.0793],
 [2320,'tr',38.42,27.14,250247.9999,4258179.2294],
 [2323,'netcad',40.6,43.09,846253.5842,4504378.7341],
 [5255,'tr',36.8,34.63,645473.7392,4075555.5618],
 [5254,'tr',41,28.98,414181.4706,4541074.474],
 [23035,'netcad',37.03,27.43,538292.8601,4098464.5346],
 [32636,'tr',37.07,37.38,889462.0781,4111621.0891],
 [7836,'tr',39.93,32.86,488033.1479,4421766.7192],
 [3857,'tr',39,35,3896182.1778,4721671.5726]
];
const uzaklik=(a,b)=>{const R=6371008.8,r=Math.PI/180,dl=(b[0]-a[0])*r,dn=(b[1]-a[1])*r;return 2*R*Math.asin(Math.sqrt(Math.sin(dl/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dn/2)**2))};
let hata=0;
const kontrol=(ad,kosul,ayrinti='')=>{if(!kosul){hata++;console.log('HATA',ad,ayrinti)}else console.log('tamam',ad,ayrinti)};

for(const [kod,ed50,lat,lon,x,y] of BEKLENEN){
 const t=tanimBul(kod,{ed50});
 const [x2,y2]=wgs84ten(t,lat,lon),d=Math.hypot(x-x2,y-y2);
 const geri=wgs84e(t,x,y),d2=uzaklik([lat,lon],geri);
 kontrol('EPSG:'+kod+' ('+ed50+')',d<0.003&&d2<0.003,'ileri '+(d*1000).toFixed(2)+' mm, geri '+(d2*1000).toFixed(2)+' mm');
}
// gidiş–dönüş: bütün tanımlar, dilim ortasından ±1,5°. Datum kaydırmalı tanımlarda (ED50) ~1 mm fark doğaldır:
// iki boyutlu dönüşümde elipsoit yüksekliği atılır (proj4 de aynı sonucu verir).
let enk=0;
for(const [kod,t] of TANIM){
 if(t.tur!=='tm')continue;
 for(let lat=36;lat<=42;lat+=1.5)for(const dl of [-1.5,-0.4,0,0.9,1.5]){
  const lon=t.lon0+dl,[x,y]=wgs84ten(t,lat,lon),p=wgs84e(t,x,y);enk=Math.max(enk,uzaklik([lat,lon],p));
 }
}
kontrol('gidiş–dönüş (bütün tanımlar)',enk<0.002,'en büyük '+(enk*1000).toFixed(4)+' mm');
// koordinat sistemini tanıma: belediye raporundaki izdüşüm + coğrafi koordinat çifti
const s=sistemTani(499119.80,4436738.02,40+3/60+47.978/3600,32+59/60+21.390/3600);
kontrol('sistem tanıma (ED50 / TM33)',s&&s.kod===2321&&s.ed50==='netcad',JSON.stringify(s));
kontrol('sistem tanıma (uyuşmayan çift → yok)',sistemTani(499119.80,4436738.02,38.5,27.1)===null);
// ED50 sayıları yanlışlıkla ITRF sayılırsa oluşacak kayma (neden doğru tanım gerekli)
const k=uzaklik(wgs84e(tanimBul(2321),480000,4420000),wgs84e(tanimBul(5255),480000,4420000));
kontrol('ED50 ↔ ITRF karışırsa kayma ~180 m',k>150&&k<210,k.toFixed(1)+' m');
console.log(hata?'BAŞARISIZ: '+hata+' hata':'BAŞARILI');
process.exit(hata?1:0);
