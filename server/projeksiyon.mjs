// Türkiye'de kullanılan izdüşüm koordinatları ↔ WGS84 (enlem, boylam).
// Belediye kent bilgi sistemleri (Netcad NetGIS / e-İmar) parsel köşelerini çoğunlukla ED50 / 3° TM
// (EPSG:2319–2325) ya da TUREF / ITRF96 3° TM (EPSG:5253–5259) olarak verir.
//
// ED50 → WGS84 için iki tanım vardır:
//   'tr'     : Türkiye için tanımlı 7 parametreli dönüşüm (EPSG:1784, "ED50 to WGS 84 (30)"). VARSAYILAN.
//   'netcad' : Netcad istemcisinin eski varsayılanı, 3 parametreli Avrupa ortalaması (-87,-98,-121).
// Ölçüm (Etimesgut, 21.12.2026): belediyenin bina katmanı OpenStreetMap binalarıyla karşılaştırıldı (139–153 eşleşme).
// 'netcad' ile sistematik kayma 5,4 m doğu / 5,8 m güney; 'tr' ile 0,4 m / 0,9 m. Bu yüzden konum için 'tr' kullanılır.
// 'netcad' tanımı, bir belediye raporunda yazan coğrafi koordinatı yeniden üretmek (koordinat sistemini tanımak) için tutulur.
// Dış bağımlılık yoktur; proj4 ile karşılaştırmada fark en çok ~1 mm (scripts/test-projeksiyon.mjs).

const ELIPSOID={
 intl:{a:6378388,rf:297},
 GRS80:{a:6378137,rf:298.257222101},
 WGS84:{a:6378137,rf:298.257223563}
};
const ED50_NETCAD=[-87,-98,-121,0,0,0,0];             // 3 parametre (Netcad'in eski varsayılanı)
const ED50_TR=[-84.1,-101.8,-129.7,0,0,0.468,1.05];   // EPSG:1784, Türkiye (Netcad'de "ProjectionV30")
const ED50=ED50_TR;
const ITRF96=[0.060,-0.517,-0.223,-0.011,0.0183,-0.0003,0.0070];
const tm=(lon0,el,k0=1,x0=500000,dt=null)=>({tur:'tm',lon0,k0,x0,y0:0,el,dt});
const utm=(dilim,el,dt=null)=>tm(dilim*6-183,el,0.9996,500000,dt);

export const TANIM=new Map();
// ED50 / TM27..TM45 (3°)
[27,30,33,36,39,42,45].forEach((m,i)=>{
 TANIM.set(2319+i,tm(m,'intl',1,500000,ED50));
 TANIM.set(5253+i,tm(m,'GRS80'));                    // TUREF / TM
 TANIM.set(7834+i,tm(m,'GRS80',1,500000,ITRF96));    // ITRF96 / TM (Netcad kodları)
 TANIM.set(7931+i,tm(m,'GRS80'));                    // ITRF96 / TM (Netcad NetGIS çalışma alanlarının bildirdiği kodlar; 7932=TM30, 7933=TM33 doğrulandı)
 TANIM.set(7924+i,tm(m,'WGS84'));                    // WGS84 / TM (Netcad kodları)
});
// 6° dilimler (UTM 35–38)
[35,36,37,38].forEach(z=>{
 TANIM.set(23000+z,utm(z,'intl',ED50));
 TANIM.set(25800+z,utm(z,'GRS80'));
 TANIM.set(32600+z,utm(z,'WGS84'));
 TANIM.set(7869+z-35,utm(z,'GRS80',ITRF96));
});
TANIM.set(4326,{tur:'cografi'});
TANIM.set(3857,{tur:'merkator'});TANIM.set(900913,{tur:'merkator'});TANIM.set(102100,{tur:'merkator'});TANIM.set(102113,{tur:'merkator'});

export function epsgKod(srs){const m=String(srs??'').match(/(\d{4,6})\s*$/);return m?Number(m[1]):null}
// ed50: 'tr' (varsayılan, 7 parametre) | 'netcad' (3 parametre). Yalnızca ED50 tabanlı tanımları etkiler.
export function tanimBul(srs,{ed50='tr'}={}){
 const k=typeof srs==='number'?srs:epsgKod(srs);if(!k)return null;
 const t=TANIM.get(k);if(!t)return null;
 if(t.dt===ED50_TR&&ed50==='netcad')return {...t,dt:ED50_NETCAD};
 return t;
}
export const ed50mi=t=>Boolean(t&&(t.dt===ED50_TR||t.dt===ED50_NETCAD));
// Belediye sisteminin bildirdiği izdüşüm tanımı (OGC WKT) → tanım. Yalnızca Transversal Merkatör desteklenir.
// Elipsoit Uluslararası 1924 ise (ED50) WKT'de yazan kaydırma yerine Türkiye için tanımlı 7 parametre kullanılır.
export function wktTanim(wkt){
 const s=String(wkt||'');
 if(!/PROJECTION\["Transverse_Mercator"/i.test(s))return null;
 const par=ad=>{const m=s.match(new RegExp('PARAMETER\\["'+ad+'",\\s*(-?[\\d.]+)','i'));return m?Number(m[1]):null};
 const sf=s.match(/SPHEROID\["[^"]*",\s*([\d.]+),\s*([\d.]+)/i);
 const lon0=par('Central_Meridian'),k0=par('Scale_Factor')??1,x0=par('False_Easting')??500000,y0=par('False_Northing')??0;
 if(lon0==null||!sf||!/UNIT\["Met(re|er)",\s*1\b/i.test(s))return null;
 const a=Number(sf[1]),rf=Number(sf[2]);let el=null,dt=null;
 if(Math.abs(a-6378388)<0.5&&Math.abs(rf-297)<0.001){el='intl';dt=ED50_TR}
 else if(Math.abs(a-6378137)<0.5&&Math.abs(rf-298.2572)<0.001){
  el=Math.abs(rf-298.257223563)<1e-7?'WGS84':'GRS80';
  const tw=s.match(/TOWGS84\[([^\]]+)\]/i);
  if(tw){const v=tw[1].split(',').map(Number);if(v.length===7&&v.every(Number.isFinite)&&v.some(x=>x!==0)&&v.slice(0,3).every(x=>Math.abs(x)<5))dt=v}
 }else return null;
 if(lon0<24||lon0>48||k0<0.999||k0>1.0001||Math.abs(y0)>1e-6&&Math.abs(y0)>1e7)return null;
 return {tur:'tm',lon0,k0,x0,y0,el,dt};
}
// Bir belediye raporunda aynı noktanın hem izdüşüm (sağa, yukarı) hem coğrafi koordinatı yazıyorsa,
// hangi koordinat sisteminin kullanıldığı buradan bulunur (1,5 m içinde örtüşen tek tanım). Bulunamazsa null.
export function sistemTani(saga,yukari,lat,lon){
 const R0=6371008.8,r=Math.PI/180,uz=(a,b)=>{const dl=(b[0]-a[0])*r,dn=(b[1]-a[1])*r;return 2*R0*Math.asin(Math.sqrt(Math.sin(dl/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dn/2)**2))};
 const uyan=[];
 for(const [kod,t] of TANIM){
  if(t.tur!=='tm')continue;
  for(const ed50 of (t.dt===ED50_TR?['netcad','tr']:['tr'])){
   const tt=tanimBul(kod,{ed50});let p;try{p=wgs84e(tt,saga,yukari)}catch{continue}
   if(!Number.isFinite(p[0])||!Number.isFinite(p[1]))continue;
   const d=uz(p,[lat,lon]);if(d<1.5)uyan.push({kod,ed50,fark:d});
  }
 }
 if(!uyan.length)return null;
 uyan.sort((a,b)=>a.fark-b.fark);
 // aynı elipsoit/dilimi anlatan eş kodlar (ör. 5255, 7836, 7926) aynı sonucu verir: ilki yeterli
 return uyan[0];
}

const R=Math.PI/180;
// ---- Transversal Merkatör (Krüger serileri, n'in 4. kuvvetine kadar) ----
function kruger(el){
 const {a,rf}=ELIPSOID[el],f=1/rf,n=f/(2-f),n2=n*n,n3=n2*n,n4=n3*n;
 return {a,f,e2:f*(2-f),
  A:a/(1+n)*(1+n2/4+n4/64),
  al:[n/2-2*n2/3+5*n3/16+41*n4/180,13*n2/48-3*n3/5+557*n4/1440,61*n3/240-103*n4/140,49561*n4/161280],
  be:[n/2-2*n2/3+37*n3/96-n4/360,n2/48+n3/15-437*n4/1440,17*n3/480-37*n4/840,4397*n4/161280],
  // konform ↔ coğrafi enlem (seri)
  de:[2*n-2*n2/3-2*n3+116*n4/45,7*n2/3-8*n3/5-227*n4/45,56*n3/15-136*n4/35,4279*n4/630]};
}
const KR={};const krAl=el=>KR[el]||(KR[el]=kruger(el));

function tmIleri(t,lat,lon){
 const K=krAl(t.el),e=Math.sqrt(K.e2),fi=lat*R,dl=(lon-t.lon0)*R;
 const s=Math.sin(fi),tt=Math.sinh(Math.atanh(s)-e*Math.atanh(e*s));
 const xi=Math.atan2(tt,Math.cos(dl)),eta=Math.atanh(Math.sin(dl)/Math.sqrt(1+tt*tt));
 let x=eta,y=xi;
 for(let j=1;j<=4;j++){x+=K.al[j-1]*Math.cos(2*j*xi)*Math.sinh(2*j*eta);y+=K.al[j-1]*Math.sin(2*j*xi)*Math.cosh(2*j*eta)}
 return [t.x0+t.k0*K.A*x,t.y0+t.k0*K.A*y];
}
function tmTers(t,x,y){
 const K=krAl(t.el),xi=(y-t.y0)/(t.k0*K.A),eta=(x-t.x0)/(t.k0*K.A);
 let xi1=xi,eta1=eta;
 for(let j=1;j<=4;j++){xi1-=K.be[j-1]*Math.sin(2*j*xi)*Math.cosh(2*j*eta);eta1-=K.be[j-1]*Math.cos(2*j*xi)*Math.sinh(2*j*eta)}
 const chi=Math.asin(Math.sin(xi1)/Math.cosh(eta1));
 let fi=chi;for(let j=1;j<=4;j++)fi+=K.de[j-1]*Math.sin(2*j*chi);
 return [fi/R,t.lon0+Math.atan2(Math.sinh(eta1),Math.cos(xi1))/R];
}
// ---- datum: coğrafi ↔ yer merkezli, Helmert (proj4 "towgs84" sırası ve işaret kuralı) ----
function yerMerkezli(el,lat,lon,h=0){
 const {a,rf}=ELIPSOID[el],f=1/rf,e2=f*(2-f),fi=lat*R,la=lon*R,N=a/Math.sqrt(1-e2*Math.sin(fi)**2);
 return [(N+h)*Math.cos(fi)*Math.cos(la),(N+h)*Math.cos(fi)*Math.sin(la),(N*(1-e2)+h)*Math.sin(fi)];
}
function cografi(el,X,Y,Z){
 const {a,rf}=ELIPSOID[el],f=1/rf,e2=f*(2-f),p=Math.hypot(X,Y);
 let fi=Math.atan2(Z,p*(1-e2));
 for(let i=0;i<8;i++){const N=a/Math.sqrt(1-e2*Math.sin(fi)**2);fi=Math.atan2(Z+e2*N*Math.sin(fi),p)}
 return [fi/R,Math.atan2(Y,X)/R];
}
const SN=Math.PI/648000; // yay saniyesi → radyan
function helmert(dt,[X,Y,Z],ters=false){
 const [dx,dy,dz,rx,ry,rz,ppm]=dt,s=1+ppm*1e-6,ax=rx*SN,ay=ry*SN,az=rz*SN;
 if(!ters)return [dx+s*(X-az*Y+ay*Z),dy+s*(az*X+Y-ax*Z),dz+s*(-ay*X+ax*Y+Z)];
 const x=(X-dx)/s,y=(Y-dy)/s,z=(Z-dz)/s;
 return [x+az*y-ay*z,-az*x+y+ax*z,ay*x-ax*y+z];
}
function wgsYap(t,lat,lon){
 if(!t.dt)return [lat,lon]; // GRS80/WGS84: aynı kabul edilir (fark < 1 mm)
 return cografi('WGS84',...helmert(t.dt,yerMerkezli(t.el,lat,lon)));
}
function wgsden(t,lat,lon){
 if(!t.dt)return [lat,lon];
 return cografi(t.el,...helmert(t.dt,yerMerkezli('WGS84',lat,lon),true));
}
const YARICAP=6378137;
// İzdüşüm (x=sağa/doğu, y=yukarı/kuzey) → [enlem, boylam] WGS84
export function wgs84e(tanim,x,y){
 if(!tanim)throw Error('Koordinat sistemi tanımsız');
 if(tanim.tur==='cografi')return [y,x];
 if(tanim.tur==='merkator')return [(2*Math.atan(Math.exp(y/YARICAP))-Math.PI/2)/R,x/YARICAP/R];
 const [lat,lon]=tmTers(tanim,x,y);return wgsYap(tanim,lat,lon);
}
// [enlem, boylam] WGS84 → izdüşüm [x, y]
export function wgs84ten(tanim,lat,lon){
 if(!tanim)throw Error('Koordinat sistemi tanımsız');
 if(tanim.tur==='cografi')return [lon,lat];
 if(tanim.tur==='merkator')return [lon*R*YARICAP,Math.log(Math.tan(Math.PI/4+lat*R/2))*YARICAP];
 const [la,lo]=wgsden(tanim,lat,lon);return tmIleri(tanim,la,lo);
}
// Türkiye sınırları içinde mi? (yanlış koordinat sistemi / eksen sırası yakalamak için)
export const turkiyede=(lat,lon)=>Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=35.5&&lat<=42.5&&lon>=25.5&&lon<=45;
