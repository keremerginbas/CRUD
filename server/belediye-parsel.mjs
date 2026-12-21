// Parsel sınırı için belediye yedeği.
// TKGM 18 Aralık 2026'dan beri parsel sorgusunda e-Devlet girişi istiyor. Sistemi herkese açık olan belediyelerde
// (server/keos-liste.json) parselin sınırı, belediyenin kendi yayımladığı kaynaktan alınır:
//   - Netcad NetGIS (KEOS harita sayfası): parsel katmanında ada/parsel ya da nokta sorgusu, geometriyle birlikte.
//   - KEOS e-İmar modülü: imar durumu raporundaki ".KML Formatında Parsel Geometrisini İNDİR" bağlantısı.
// İkisi de vatandaşa açık sayfaların kullandığı uçlardır; giriş, belirteç ya da engel aşma yoktur.
// Sorgular parsel başınadır ve önbelleklidir; toplu indirme yapılmaz.
//
// Koordinatlar çoğunlukla ED50 / 3° TM'dir ve projeksiyon.mjs ile WGS84'e çevrilir (ölçülen sapma ~1 m,
// yöreye göre birkaç metreyi bulabilir). Sonuç bu yüzden "belediye kaydı" olarak işaretlenir; resmî sınır TKGM'dedir.
import {inflateRawSync} from 'node:zlib';
import {placeKey} from './market.mjs';
import {_ic,LISTE} from './belediye.mjs';
import {tanimBul,wktTanim,epsgKod,wgs84e,wgs84ten,sistemTani,ed50mi,turkiyede} from './projeksiyon.mjs';

const {site,siteCache,runxml,metin,al,eimarBul,eimarRaporOku,ilYedek,LK,LE,asc,xmlEsc,esit,sayi}=_ic;
const onbellek=new Map(); // anahtar → {veri, bitis}
const onbAl=k=>{const c=onbellek.get(k);if(c&&c.bitis>Date.now())return c.veri;if(c)onbellek.delete(k);return undefined};
const onbYaz=(k,veri,ms)=>{if(onbellek.size>800)onbellek.delete(onbellek.keys().next().value);onbellek.set(k,{veri,bitis:Date.now()+ms});return veri};
const GUN=24*3600e3;

// "5.077,66 m²", "611,84", "454.00", "9.180" (binlik) → sayı
export const sayiTR=v=>{if(v==null)return null;const m=String(v).replace(/\s/g,'').match(/-?\d[\d.,]*/);if(!m)return null;let t=m[0].replace(/[.,]+$/,'');
 if(t.includes(',')&&t.includes('.'))t=t.lastIndexOf(',')>t.lastIndexOf('.')?t.replace(/\./g,'').replace(',','.'):t.replace(/,/g,'');
 else if(t.includes(','))t=/^-?\d{1,3}(,\d{3})+$/.test(t)?t.replace(/,/g,''):t.replace(',','.');
 else if(/^-?\d{1,3}(\.\d{3})+$/.test(t))t=t.replace(/\./g,'');
 const n=Number(t);return Number.isFinite(n)?n:null};
const baslik=s=>String(s||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('tr-TR').replace(/(^|[\s\-\/(.])(\S)/g,(m,a,b)=>a+b.toLocaleUpperCase('tr-TR'));
const belediyeAd=(il,ilce)=>{const b=(LISTE.belediyeler||[]).find(x=>asc(x.il)===asc(il)&&(x.ilce==='*'||asc(x.ilce)===asc(ilce)));
 if(!b)return baslik(ilce)+' Belediyesi';return b.ilce==='*'?b.il+' Büyükşehir Belediyesi':(b.ilce==='Merkez'?b.il:b.ilce)+' Belediyesi'};

// ---------- geometri ----------
const halkaOku=metinKoord=>{const p=String(metinKoord).trim().split(/\s+/).map(s=>s.split(',').slice(0,2).map(Number)).filter(q=>q.length===2&&Number.isFinite(q[0])&&Number.isFinite(q[1]));
 if(p.length>=3&&(p[0][0]!==p.at(-1)[0]||p[0][1]!==p.at(-1)[1]))p.push([p[0][0],p[0][1]]);return p.length>=4?p:null};
// GML ya da KML içindeki bütün çokgenler: [{dis:[[x,y]..], ic:[halka..]}], srs (varsa)
export function cokgenler(xml){
 const out=[];let srs=null;
 for(const m of String(xml).matchAll(/<(?:gml:)?Polygon\b([^>]*)>([\s\S]*?)<\/(?:gml:)?Polygon>/g)){
  const s=m[1].match(/srsName="([^"]+)"/);if(s&&!srs)srs=s[1];
  const halka=(etiket)=>[...m[2].matchAll(new RegExp('<(?:gml:)?'+etiket+'\\b[^>]*>([\\s\\S]*?)<\\/(?:gml:)?'+etiket+'>','g'))]
   .map(h=>(h[1].match(/<(?:gml:)?coordinates\b[^>]*>([^<]*)<\/(?:gml:)?coordinates>/)||[])[1]).filter(Boolean).map(halkaOku).filter(Boolean);
  const dis=halka('outerBoundaryIs');if(!dis.length)continue;
  out.push({dis:dis[0],ic:halka('innerBoundaryIs')});
 }
 return {cokgenler:out,srs};
}
const halkaAlan=r=>{let a=0;for(let i=0;i<r.length-1;i++)a+=r[i][0]*r[i+1][1]-r[i+1][0]*r[i][1];return Math.abs(a)/2};
export const duzlemAlan=cg=>cg.reduce((s,c)=>s+halkaAlan(c.dis)-c.ic.reduce((t,h)=>t+halkaAlan(h),0),0);
const halkaIcinde=(x,y,r)=>{let k=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const [xi,yi]=r[i],[xj,yj]=r[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)k=!k}return k};
export const cokgenIcinde=(x,y,cg)=>cg.some(c=>halkaIcinde(x,y,c.dis)&&!c.ic.some(h=>halkaIcinde(x,y,h)));
// izdüşüm çokgenleri → WGS84 GeoJSON geometri ([boylam, enlem], 7 basamak ≈ 1 cm)
export function geojsonYap(cg,tanim){
 const cevir=r=>r.map(([x,y])=>{const [lat,lon]=wgs84e(tanim,x,y);return [Math.round(lon*1e7)/1e7,Math.round(lat*1e7)/1e7]});
 const pol=cg.map(c=>[cevir(c.dis),...c.ic.map(cevir)]);
 for(const p of pol)for(const r of p)for(const [lon,lat] of r)if(!turkiyede(lat,lon))throw Error('Koordinat dönüşümü Türkiye dışında sonuç verdi (koordinat sistemi uyuşmuyor).');
 return pol.length===1?{type:'Polygon',coordinates:pol[0]}:{type:'MultiPolygon',coordinates:pol};
}
const noktaSay=cg=>cg.reduce((s,c)=>s+c.dis.length+c.ic.reduce((t,h)=>t+h.length,0),0);
const dogrulukNotu=tanim=>ed50mi(tanim)
 ?'Sınır belediye kaydından alındı; ED50 koordinatları WGS84\'e çevrildi (konum sapması genelde 1–3 m). Resmî sınır için TKGM kaydı esastır.'
 :'Sınır belediye kaydından alındı. Resmî sınır için TKGM kaydı esastır.';

function sonucKur({il,ilce,mahalle,mahalleId,ada,parsel,cg,tanim,alanNitelik,kaynakAd,kaynakUrl,sorguTuru,not}){
 if(!cg.length)throw Error('Belediye kaydında geometri yok.');
 if(noktaSay(cg)>12000)throw Error('Parsel geometrisi çok büyük.');
 const geo=geojsonYap(cg,tanim),cizim=Math.round(duzlemAlan(cg)*100)/100;
 let alan=alanNitelik.alan,alanKaynak='belediye kaydı';
 // kayıttaki alan yoksa ya da çizimle bağdaşmıyorsa çizimden hesaplanan alan verilir (izdüşüm düzleminde, hata < %0,1)
 if(!(alan>0)||Math.abs(alan-cizim)/cizim>0.5){alan=cizim;alanKaynak='çizimden hesaplandı'}
 return {ok:true,source:kaynakAd+' (belediye kaydı; resmî belge değildir)',sourceKind:'belediye',sourceUrl:kaynakUrl,
  checkedAt:new Date().toISOString(),queryType:sorguTuru,accuracyNote:not||dogrulukNotu(tanim),areaSource:alanKaynak,
  parcel:{province:il,district:ilce,neighborhood:mahalle,neighborhoodId:mahalleId||null,block:String(ada),parcel:String(parsel),
   areaM2:alan,qualification:alanNitelik.nitelik||null,sheet:alanNitelik.pafta||null,
   geometry:{type:'Feature',properties:{},geometry:geo}}};
}
const hata=(code,error,ek={})=>({ok:false,code,error,...ek});

// ---------- Netcad NetGIS ----------
const uyeAlan=(u,k)=>{const m=u.match(new RegExp('<'+k+'>([^<]*)</'+k+'>','i'));return m?m[1].trim():''};
async function hamSorgu(K,filtre,max){
 const q=`<GetInfo version="2.0"><LayerName>${K.layer}</LayerName><Filter><And>${filtre}</And></Filter><MaxRecordCount>${max}</MaxRecordCount></GetInfo>`;
 const xml=await runxml(K.o,K.ws,'CONMAN.GETINFOEX',`<GetInfoEx version="2.0">${q}</GetInfoEx>`);
 return [...xml.matchAll(/<gml:featureMember[^>]*>([\s\S]*?)<\/gml:featureMember>/g)].map(m=>m[1]);
}
// Çalışma alanının izdüşümü: sistemin kendi bildirdiği tanım (WKT) esas alınır; kod yalnızca WKT okunamazsa kullanılır.
// Dönen: {srs:'EPSG:xxxx', kod, tanim}
async function siteIzdusum(S){
 const P=S.katman.parsel;if(P.izd)return P.izd;
 const x=await runxml(P.o,P.ws,'NCDD.PROJECTINFO','<NETCADWEBSERVICES><NCDD><METHOD>PROJECTINFO</METHOD></NCDD></NETCADWEBSERVICES>');
 const k=Number((x.match(/<EPSG>\s*(\d{4,6})\s*<\/EPSG>/)||[])[1])||null,wkt=(x.match(/<WKT>([\s\S]*?)<\/WKT>/)||[])[1]||'';
 const tanim=wktTanim(wkt)||(k?tanimBul(k):null);
 if(!k||!tanim)throw Error('Belediye sisteminin koordinat sistemi tanınmıyor'+(k?' (EPSG:'+k+')':'')+'.');
 return P.izd={srs:'EPSG:'+k,kod:k,tanim};
}
// Kayıt kendi koordinat sistemini yazıyorsa ve çalışma alanınınkinden farklıysa o kullanılır.
async function kayitTanim(S,srs){
 const izd=await siteIzdusum(S),k=srs?epsgKod(srs):null;
 if(!k||k===izd.kod)return izd.tanim;
 return tanimBul(k);
}
// Oturum süresi dolmuşsa (önbellekteki oturum 6 saat tutulur) site yeniden açılıp bir kez daha denenir.
async function siteIle(kok,is){
 let S=await site(kok);if(!S.ok)return null;
 try{return await is(S)}
 catch(e){siteCache.delete(kok);S=await site(kok);if(!S.ok)throw e;return is(S)}
}
function netgisKayit(u){
 const {cokgenler:cg,srs}=cokgenler(u);
 return {cg,srs,ada:uyeAlan(u,'ada'),parsel:uyeAlan(u,'parsel'),mahRef:uyeAlan(u,'mahalleref'),tapuMah:uyeAlan(u,'tapu_mah_adi'),idariMah:uyeAlan(u,'idari_mah_adi'),
  alan:sayiTR(uyeAlan(u,'tapuyuzolcumu'))??sayiTR(uyeAlan(u,'tapualan'))??sayiTR(uyeAlan(u,'alan')),nitelik:baslik(uyeAlan(u,'tapucinsaciklama'))||null,pafta:uyeAlan(u,'paftaadi')||null,objectid:uyeAlan(u,'objectid')};
}
// Bazı sistemlerde aynı parsel birden çok kez kayıtlıdır; geometrisi aynı olanlar tek sayılır.
function tekillestir(kayitlar){
 const out=[];
 for(const k of kayitlar){const a=duzlemAlan(k.cg),p=k.cg[0].dis[0];
  if(!out.some(o=>{const b=duzlemAlan(o.cg),q=o.cg[0].dis;return Math.abs(a-b)<=Math.max(0.5,a*0.002)&&q.some(v=>Math.hypot(v[0]-p[0],v[1]-p[1])<0.05)}))out.push(k)}
 return out;
}
async function netgisAdaParsel(kok,{il,ilce,mahalleId,mahalle,ada,parsel}){
 return siteIle(kok,async S=>{
  const P=S.katman.parsel;
  const ham=(await hamSorgu(P,esit('ada',ada)+esit('parsel',parsel),25)).map(netgisKayit).filter(k=>k.cg.length);
  if(!ham.length)return hata('NOT_FOUND','Parsel belediye sisteminde bulunamadı.');
  const mk=placeKey(mahalle||'');
  // önce TKGM mahalle kimliği, sonra tapu mahallesi adı; ada/parsel tek başına yeterli sayılmaz
  let uyan=mahalleId?ham.filter(k=>k.mahRef&&String(k.mahRef)===String(mahalleId)):[];
  if(!uyan.length&&mk)uyan=ham.filter(k=>placeKey(k.tapuMah)===mk);
  if(!uyan.length&&mk)uyan=ham.filter(k=>!k.tapuMah&&placeKey(k.idariMah)===mk);
  uyan=tekillestir(uyan);
  if(uyan.length!==1){
   const adaylar=[...new Set(ham.map(k=>baslik(k.tapuMah||k.idariMah)).filter(Boolean))];
   return hata(uyan.length?'AMBIGUOUS':'NOT_FOUND',uyan.length?'Belediye sisteminde bu mahalle ve ada/parsel için birden fazla kayıt var.'
    :'Belediye sisteminde '+ada+'/'+parsel+' bu mahallede kayıtlı değil'+(adaylar.length?' (kayıtlı olduğu mahalleler: '+adaylar.slice(0,6).join(', ')+').':'.'),{adaylar});
  }
  const k=uyan[0],tanim=await kayitTanim(S,k.srs);
  if(!tanim)return hata('UPSTREAM','Belediye sisteminin koordinat sistemi tanınmıyor ('+(k.srs||'?')+').');
  return sonucKur({il,ilce,mahalle:mahalle||baslik(k.tapuMah),mahalleId,ada,parsel,cg:k.cg,tanim,alanNitelik:k,kaynakAd:belediyeAd(il,ilce)+' kent bilgi sistemi',kaynakUrl:S.kok+'/keos/',sorguTuru:'ada-parsel'});
 });
}
async function netgisNokta(kok,lat,lng,{il,ilce,mahalleAdBul}){
 return siteIle(kok,async S=>{
  const P=S.katman.parsel,{srs,tanim}=await siteIzdusum(S);
  const [x,y]=wgs84ten(tanim,lat,lng);
  const nokta=`<gml:Point srsName="${xmlEsc(srs)}" xmlns:gml="http://www.opengis.net/gml"><gml:coordinates decimal="." cs="," ts=" ">${x.toFixed(3)},${y.toFixed(3)}</gml:coordinates></gml:Point>`;
  const d=0.25,kose=[[x-d,y-d],[x+d,y-d],[x+d,y+d],[x-d,y+d],[x-d,y-d]].map(q=>q[0].toFixed(3)+','+q[1].toFixed(3)).join(' ');
  const kutu=`<gml:Polygon srsName="${xmlEsc(srs)}" xmlns:gml="http://www.opengis.net/gml"><outerBoundaryIs><LinearRing><coordinates decimal="." cs="," ts=" ">${kose}</coordinates></LinearRing></outerBoundaryIs></gml:Polygon>`;
  // bazı sürümler nokta geometrisini kabul etmez (500): yarım metrelik kare ile yeniden sorulur
  let ham=null;
  try{ham=await hamSorgu(P,`<Intersects><PropertyName>Geometry</PropertyName>${nokta}</Intersects>`,8)}catch(e){if(!/NetGIS 5\d\d/.test(e.message))throw e}
  if(!ham||!ham.length)ham=await hamSorgu(P,`<Intersects><PropertyName>Geometry</PropertyName>${kutu}</Intersects>`,12);
  ham=ham.map(netgisKayit).filter(k=>k.cg.length);
  // sistem yakın komşuları da döndürebilir: yalnızca noktayı gerçekten içeren çokgen; üst üste kayıt varsa en küçüğü
  const iceren=ham.filter(k=>cokgenIcinde(x,y,k.cg)).sort((a,b)=>duzlemAlan(a.cg)-duzlemAlan(b.cg));
  if(!iceren.length)return hata('NOT_FOUND','Bu noktada belediye kaydında parsel yok (yol, dere ya da kayıt dışı alan olabilir).');
  const k=iceren[0];
  if(k.srs&&epsgKod(k.srs)!==epsgKod(srs))return hata('UPSTREAM','Belediye kaydının koordinat sistemi çalışma alanıyla uyuşmuyor.');
  if(!/^\d+$/.test(k.ada)||!/^\d+$/.test(k.parsel))return hata('NOT_FOUND','Belediye kaydında bu parselin ada/parsel numarası yok.');
  let mahalle=baslik(k.tapuMah||k.idariMah),mahalleId=null;
  // mahalle adı, kayıttaki TKGM mahalle kimliği gerçekten o ada sahipse TKGM yazımıyla verilir
  if(k.mahRef&&mahalleAdBul){try{const m=await mahalleAdBul(k.mahRef);if(m&&placeKey(m)===placeKey(k.tapuMah)){mahalle=m;mahalleId=Number(k.mahRef)}}catch{}}
  if(!mahalle)return hata('NOT_FOUND','Belediye kaydında bu parselin mahallesi yazmıyor.');
  return sonucKur({il,ilce,mahalle,mahalleId,ada:k.ada,parsel:k.parsel,cg:k.cg,tanim,alanNitelik:k,kaynakAd:belediyeAd(il,ilce)+' kent bilgi sistemi',kaynakUrl:S.kok+'/keos/',sorguTuru:'koordinat'});
 });
}

// ---------- KEOS e-İmar ----------
// İndirilen dosya tek girdili bir zip'tir (netcad.kml); bazı kurulumlar düz KML döndürür.
export function zipIlk(buf){
 if(buf.length<4||buf.readUInt32LE(0)!==0x04034b50)return buf; // zip değil
 let i=buf.length-22;while(i>=0&&buf.readUInt32LE(i)!==0x06054b50)i--;
 if(i<0)throw Error('Dosya okunamadı (zip sonu yok).');
 const md=buf.readUInt32LE(i+16);if(buf.readUInt32LE(md)!==0x02014b50)throw Error('Dosya okunamadı (zip dizini yok).');
 const yontem=buf.readUInt16LE(md+10),boy=buf.readUInt32LE(md+20),acik=buf.readUInt32LE(md+24),yerel=buf.readUInt32LE(md+42);
 if(acik>5e6)throw Error('Dosya çok büyük.');
 const bas=yerel+30+buf.readUInt16LE(yerel+26)+buf.readUInt16LE(yerel+28),veri=buf.subarray(bas,bas+boy);
 if(yontem===0)return veri;if(yontem===8)return inflateRawSync(veri,{maxOutputLength:5e6});
 throw Error('Dosya okunamadı (bilinmeyen sıkıştırma).');
}
// "ED50, Dilim Genişiliği=3°, D.O.M=33°" → EPSG
export function projeksiyonSatiri(s){
 const t=String(s||''),dom=Number((t.match(/D\.?\s*O\.?\s*M\.?\s*=?\s*(\d{2})/i)||[])[1]),gen=Number((t.match(/Geni[şs]i?li[ğg]i\s*=?\s*(\d)/i)||[])[1])||3;
 if(![27,30,33,36,39,42,45].includes(dom))return null;
 const ed50=/ED\s*-?50/i.test(t),itrf=/ITRF|TUREF|GRS|WGS/i.test(t);
 if(!ed50&&!itrf)return null;
 if(gen===3)return (ed50?2319:5253)+(dom-27)/3;
 if(gen===6&&[27,33,39,45].includes(dom))return (ed50?23035:25835)+(dom-27)/6;
 return null;
}
const dmsOku=s=>{const m=String(s||'').match(/(\d{1,2})\s*°\s*(\d{1,2})\s*'\s*([\d.]+)\s*"\s*N\s+(\d{1,2})\s*°\s*(\d{1,2})\s*'\s*([\d.]+)\s*"\s*E/);
 return m?[+m[1]+m[2]/60+m[3]/3600,+m[4]+m[5]/60+m[6]/3600]:null};
// WGS84 GeoJSON çokgeni → verilen izdüşümde çokgen listesi
function wgsCokgen(g,tanim){
 const hal=r=>{const o=r.map(([lon,lat])=>wgs84ten(tanim,lat,lon));if(o.length>=3&&(o[0][0]!==o.at(-1)[0]||o[0][1]!==o.at(-1)[1]))o.push([...o[0]]);return o};
 return (g.type==='Polygon'?[g.coordinates]:g.coordinates).map(p=>({dis:hal(p[0]),ic:p.slice(1).map(hal)}));
}
function polyOku(metinPoly){
 let g;try{g=typeof metinPoly==='string'?JSON.parse(metinPoly):metinPoly}catch{return null}
 if(!g||(g.type!=='Polygon'&&g.type!=='MultiPolygon')||!Array.isArray(g.coordinates))return null;
 const pol=g.type==='Polygon'?[g.coordinates]:g.coordinates;let n=0;
 for(const p of pol){if(!Array.isArray(p)||!p.length)return null;for(const r of p){if(!Array.isArray(r)||r.length<4)return null;
  for(const c of r){if(!Array.isArray(c)||!turkiyede(Number(c[1]),Number(c[0])))return null;n++}}}
 return n<=12000?g:null;
}
async function eimarParsel(kok,{il,ilce,mahalle,mahalleId,ada,parsel}){
 const liste=JSON.parse(await metin(kok+'/service/imarsvc.aspx?type=adaparsel&adaparsel='+encodeURIComponent(ada+'/'+parsel)+'&tmahalle=&tamKelimeAra=1'));
 const tam=(Array.isArray(liste)?liste:[]).filter(x=>String(x.ADAPARSEL).replace(/\s/g,'')===ada+'/'+parsel);
 if(!tam.length)return hata('NOT_FOUND','Parsel belediye e-İmar sisteminde bulunamadı.');
 const mk=placeKey(mahalle||''),esle=tam.filter(x=>x.TAPU_MAH_ADI&&placeKey(x.TAPU_MAH_ADI)===mk);
 if(esle.length!==1){const adaylar=[...new Set(tam.map(x=>baslik(x.TAPU_MAH_ADI)).filter(Boolean))];
  return hata(esle.length?'AMBIGUOUS':'NOT_FOUND','Belediye e-İmar sisteminde '+ada+'/'+parsel+' bu mahallede kayıtlı değil'+(adaylar.length?' (kayıtlı olduğu mahalleler: '+adaylar.slice(0,6).join(', ')+').':'.'),{adaylar})}
 const sec=esle[0],poly=polyOku(sec.POLY),url=kok+'/imar.aspx?parselid='+sec.OBJECTID;
 // Rapor: alan, pafta ve koordinat sistemi. Yeni sürümlerde geometri arama yanıtında geldiği için rapor okunamasa da sonuç verilir.
 let html='',alan={};
 try{html=await metin(url,20000);alan=eimarRaporOku(html).alan}catch(e){if(!poly)throw e}
 const g=ad=>{const k=Object.keys(alan).find(k=>k===ad)??Object.keys(alan).find(k=>k.startsWith(ad));const v=k?alan[k]:null;return v&&v!=='-'&&v!=='EMPTYROW'?v:null};
 // rapor gerçekten bu ada/parseli mi gösteriyor? (etiket "Ada/Parsel" ya da ayrı ayrı "Ada" ve "Parsel")
 const birlesik=(alan['ada/parsel']||'').replace(/\s/g,'').match(/^(\d+)\/(\d+)/);
 const rAda=birlesik?birlesik[1]:(String(alan['ada']||'').match(/^\s*(\d+)\s*$/)||[])[1],rPar=birlesik?birlesik[2]:(String(alan['parsel']||'').match(/^\s*(\d+)\s*$/)||[])[1];
 const raporVar=Boolean(rAda&&rPar),raporUyar=raporVar&&rAda===String(ada)&&rPar===String(parsel);
 if(raporVar&&!raporUyar){if(!poly)return hata('UPSTREAM','Belediye raporu istenen ada/parseli göstermiyor.');alan={}}
 // koordinat sistemi: raporun "Projeksiyon" satırı; aynı noktanın iki koordinatıyla sağlama yapılır
 let kod=projeksiyonSatiri(g('projeksiyon')),tani=null;
 const kart=(g('kartezyen koordinat')||'').match(/=\s*([\d.]+)\s*m[\s\S]*?=\s*([\d.]+)\s*m/),cog=dmsOku(g('coğrafi koordinat'));
 if(kart&&cog){tani=sistemTani(+kart[1],+kart[2],cog[0],cog[1]);
  if(tani){const a=kod&&tanimBul(kod),b=tanimBul(tani.kod);
   // "Projeksiyon" satırı yanlış yazılmış olabilir (ör. Salihli'de dilim 36 yazıyor, koordinatlar 27'yi gösteriyor):
   // aynı noktanın iki koordinatından hesaplanan sistem esas alınır.
   kod=tani.kod}
  else if(kod&&!poly)return hata('UPSTREAM','Belediye raporundaki koordinatlar yazan koordinat sistemiyle uyuşmuyor.')}
 const alanNitelik={alan:sayiTR(g('tapu alanı'))??sayiTR(g('parsel alanı'))??sayiTR(g('hesap alanı')),nitelik:null,pafta:g('pafta')};
 const ortak={il,ilce,mahalle:mahalle||baslik(sec.TAPU_MAH_ADI),mahalleId,ada,parsel,alanNitelik,kaynakAd:belediyeAd(il,ilce)+' e-İmar',kaynakUrl:url,sorguTuru:'ada-parsel'};
 if(poly){
  // Yeni sürüm: sınır coğrafi koordinatla (WGS84) gelir.
  const t0=kod&&tanimBul(kod);
  if(t0&&ed50mi(t0)){
   // Veri ED50 ise belediye sunucusu çevrimi 3 parametreyle yapmış olabilir (~8 m kayma). Raporun kendi koordinat çifti
   // bunu gösteriyorsa çevrim geri alınır ve Türkiye için tanımlı 7 parametreyle yeniden yapılır.
   if(tani&&tani.ed50==='netcad')return sonucKur({...ortak,cg:wgsCokgen(poly,tanimBul(kod,{ed50:'netcad'})),tanim:t0});
   const yerel={tur:'tm',lon0:t0.lon0,k0:1,x0:500000,y0:0,el:'GRS80',dt:null};
   return sonucKur({...ortak,cg:wgsCokgen(poly,yerel),tanim:yerel,not:'Sınır belediye kaydından alındı (belediyenin ED50 verisinden kendi çevirdiği koordinatlar; konum birkaç metre kayık olabilir). Resmî sınır için TKGM kaydı esastır.'});
  }
  const lonlar=(poly.type==='Polygon'?poly.coordinates[0]:poly.coordinates[0][0]).map(c=>c[0]),orta=lonlar.reduce((a,b)=>a+b,0)/lonlar.length;
  const yerel={tur:'tm',lon0:t0?t0.lon0:Math.round(orta/3)*3,k0:1,x0:500000,y0:0,el:'GRS80',dt:null};
  return sonucKur({...ortak,cg:wgsCokgen(poly,yerel),tanim:yerel,not:'Sınır belediye kaydından alındı. Resmî sınır için TKGM kaydı esastır.'});
 }
 // Eski sürüm: rapordaki ".KML" bağlantısı (dosya, çalışma alanının izdüşüm koordinatlarını taşır)
 if(!raporUyar)return hata('UPSTREAM','Belediye raporu okunamadı.');
 const jeton=(html.match(/service\/kml\.ashx\?token=([^"'&\s<]+)/)||[])[1];
 if(!jeton)return hata('NOT_FOUND','Belediye bu parsel için geometri vermiyor.');
 const tanim=kod&&tanimBul(kod);
 if(!tanim)return hata('UPSTREAM','Belediye raporu koordinat sistemini bildirmiyor; sınır güvenle çevrilemiyor.');
 const r=await al(kok+'/service/kml.ashx?token='+encodeURIComponent(decodeURIComponent(jeton.replace(/\+/g,'%2B'))),{timeout:20000,headers:{Referer:url}});
 if(!r.ok)return hata('UPSTREAM','Belediye geometri dosyası alınamadı ('+r.status+').');
 const ham=Buffer.from(await r.arrayBuffer());if(!ham.length||ham.length>3e6)return hata('UPSTREAM','Belediye geometri dosyası boş ya da çok büyük.');
 const {cokgenler:cg}=cokgenler(zipIlk(ham).toString('utf8'));
 if(!cg.length)return hata('NOT_FOUND','Belediye geometri dosyasında çokgen yok.');
 // sağlama: raporda yazan orta nokta, indirilen çokgenin çevresinde olmalı
 if(kart){const xs=cg.flatMap(c=>c.dis.map(p=>p[0])),ys=cg.flatMap(c=>c.dis.map(p=>p[1]));
  if(+kart[1]<Math.min(...xs)-50||+kart[1]>Math.max(...xs)+50||+kart[2]<Math.min(...ys)-50||+kart[2]>Math.max(...ys)+50)return hata('UPSTREAM','Belediye geometri dosyası raporla uyuşmuyor.')}
 return sonucKur({...ortak,cg,tanim});
}

// ---------- dışa açık ----------
const ik=(il,ilce)=>asc(il)+'|'+asc(ilce);
export function belediyeKapsam(){
 // sinir / nokta: scripts/belediye-parsel-tara.mjs taramasında doğrulanan yetenekler (taranmamışsa null)
 return (LISTE.belediyeler||[]).map(b=>({il:b.il,ilce:b.ilce,harita:Boolean(b.keos),eimar:Boolean(b.eimar),sinir:'sinir' in b?b.sinir:null,nokta:Boolean(b.nokta)}));
}
export const belediyeVar=(il,ilce)=>Boolean(ilYedek(LK,ik(il,ilce))||ilYedek(LE,ik(il,ilce)));
export const belediyeNoktaVar=(il,ilce)=>Boolean(ilYedek(LK,ik(il,ilce)));

// Ada/parsel ile: önce harita servisi (nitelik ve alan da gelir), olmazsa e-İmar raporundaki geometri dosyası.
export async function belediyeParsel({province,district,mahalleId,mahalle,ada,parsel}){
 const k=ik(province,district),anahtar='ap|'+k+'|'+(mahalleId||placeKey(mahalle||''))+'|'+ada+'/'+parsel;
 const c=onbAl(anahtar);if(c)return c;
 const keos=ilYedek(LK,k),eimar=ilYedek(LE,k)||await eimarBul(k,asc(district)).catch(()=>null);
 if(!keos&&!eimar)return hata('NOT_COVERED','Bu belediyenin herkese açık harita ya da e-İmar sistemi listede yok.');
 const arg={il:province,ilce:district,mahalleId:mahalleId||null,mahalle,ada:String(ada),parsel:String(parsel)};
 let son=null;const ayrinti=[];
 for(const [tur,kok] of [['harita',keos],['eimar',eimar]]){
  if(!kok)continue;
  try{const r=tur==='harita'?await netgisAdaParsel(kok,arg):await eimarParsel(kok,arg);
   if(r?.ok)return onbYaz(anahtar,r,7*GUN);
   if(r){ayrinti.push(tur+': '+r.error);if(!son||son.code==='UPSTREAM'||(son.code==='NOT_FOUND'&&r.adaylar?.length))son=r}
  }catch(e){console.error('[BELEDIYE PARSEL]',tur,k,e.message);ayrinti.push(tur+': '+String(e.message).slice(0,120));if(!son)son=hata('UPSTREAM','Belediye sistemi yanıt vermedi ('+String(e.message).slice(0,120)+').')}
 }
 son={...(son||hata('NOT_FOUND','Parsel belediye sisteminde bulunamadı.')),ayrinti};
 if(son.code==='NOT_FOUND'||son.code==='AMBIGUOUS')onbYaz(anahtar,son,6*3600e3);
 return son;
}
// Haritadaki bir noktadan: yalnızca harita servisi olan belediyelerde.
export async function belediyeNokta(lat,lng,{province,district,mahalleAdBul}){
 const k=ik(province,district),kok=ilYedek(LK,k);
 if(!kok)return hata('NOT_COVERED','Bu belediyede noktadan parsel sorgusu yapılamıyor.');
 try{const r=await netgisNokta(kok,lat,lng,{il:province,ilce:district,mahalleAdBul});return r||hata('UPSTREAM','Belediye harita servisi açılamadı.')}
 catch(e){console.error('[BELEDIYE NOKTA]',k,e.message);return hata('UPSTREAM','Belediye sistemi yanıt vermedi ('+String(e.message).slice(0,120)+').')}
}
