/* Yapılaşma: TAKS/KAKS/kat/çekme hesabı, çekme sonrası yapı yeri, önerilen kütle, komşu binalar (OSM),
   "yapılabilir / yapılamaz" uyarıları. Ortak nesne: window.A.yapi  — 3B ve güneş modülleri A.yapi.sonuc'u kullanır. */
(function(){
const A=window.A,$=A.$,esc=A.esc,map=A.map,T=window.turf;
// ---------- parsel değişim olayı ----------
const din=[];A.parselDinle=f=>din.push(f);A.parselDegisti=p=>din.forEach(f=>{try{f(p)}catch(e){console.error(e)}});
// ---------- yerel metre düzlemi (x doğu, y kuzey) ----------
A.yerel=(lat0,lng0)=>{const kx=111320*Math.cos(lat0*Math.PI/180),ky=110540;
 return{lat0,lng0,kx,ky,xy:(lng,lat)=>[(lng-lng0)*kx,(lat-lat0)*ky],ll:(x,y)=>[x/kx+lng0,y/ky+lat0]}};
const halka=g=>g.type=='MultiPolygon'?g.coordinates[0][0]:g.coordinates[0];
const kapat=r=>r.length&&(r[0][0]!=r[r.length-1][0]||r[0][1]!=r[r.length-1][1])?[...r,r[0]]:r;
const poly=r=>T.polygon([kapat(r)]);
const ilkHalka=f=>{if(!f)return null;const g=f.geometry;if(!g)return null;
 if(g.type=='Polygon')return g.coordinates[0];
 if(g.type=='MultiPolygon'){let b=null,ba=0;g.coordinates.forEach(p=>{const a=T.area(T.polygon([p[0]]));if(a>ba){ba=a;b=p[0]}});return b}return null};
// ---------- imar tipleri (yaklaşık, plan notuyla doğrulanmalı) ----------
A.yapi={ayar:{tip:'ayrik2',taks:.30,kaks:.60,kat:2,hkat:3.0,on:5,yan:3},sonuc:null,osm:null,osmId:null};
const TIPLER={
 ayrik2:{ad:'Ayrık nizam · 2 kat (TAKS 0.30 / KAKS 0.60)',taks:.30,kaks:.60,kat:2,on:5,yan:3},
 ayrik3:{ad:'Ayrık nizam · 3 kat (TAKS 0.30 / KAKS 0.90)',taks:.30,kaks:.90,kat:3,on:5,yan:3},
 ayrik4:{ad:'Ayrık nizam · 4 kat (TAKS 0.35 / KAKS 1.40)',taks:.35,kaks:1.40,kat:4,on:5,yan:4},
 blok5:{ad:'Blok nizam · 5 kat (TAKS 0.40 / KAKS 2.00)',taks:.40,kaks:2.00,kat:5,on:5,yan:5},
 e100:{ad:'Emsal 1.00 · serbest kat (TAKS 0.40)',taks:.40,kaks:1.00,kat:3,on:5,yan:5},
 e150:{ad:'Emsal 1.50 · serbest kat (TAKS 0.40)',taks:.40,kaks:1.50,kat:4,on:5,yan:5},
 e200:{ad:'Emsal 2.00 · serbest kat (TAKS 0.40)',taks:.40,kaks:2.00,kat:5,on:5,yan:5},
 koy:{ad:'Köy yerleşik alanı (Plansız Alanlar İmar Yön. · TAKS 0.40 · 2 kat)',taks:.40,kaks:.80,kat:2,on:5,yan:3},
 iskandisi:{ad:'İskân dışı / tarım arazisi (en çok %5 · 2 kat · 6.50 m)',taks:.05,kaks:.10,kat:2,on:5,yan:5},
 beyan:{ad:'Belgeden girilen değerler (üye beyanı)'},
 el:{ad:'Elle gir'}
};
A.yapi.tipSec=k=>{const t=TIPLER[k];A.yapi.ayar.tip=k;if(k!='beyan'&&k!='el')A.yapi.ayar.hmax=null;if(t&&k!='el')Object.assign(A.yapi.ayar,{taks:t.taks,kaks:t.kaks,kat:t.kat,on:t.on,yan:t.yan})};
// ---------- OSM (Overpass): binalar, yollar, arazi kullanımı ----------
const osmYukle=A.osmYukle=async p=>{
 if(A.yapi.osm&&A.yapi.osmId==p.id)return A.yapi.osm;
 if(A.yapi._osmSoz&&A.yapi._osmSozId==p.id)return A.yapi._osmSoz;
 const q='[out:json][timeout:25];(way["building"](around:200,'+p.lat+','+p.lng+');relation["building"]["type"="multipolygon"](around:200,'+p.lat+','+p.lng+');way["highway"](around:80,'+p.lat+','+p.lng+');way["landuse"](around:40,'+p.lat+','+p.lng+');way["natural"](around:40,'+p.lat+','+p.lng+');way["leisure"](around:40,'+p.lat+','+p.lng+');relation["landuse"](around:40,'+p.lat+','+p.lng+'););out tags geom;';
 A.yapi._osmSozId=p.id;
 A.yapi._osmSoz=(async()=>{
  let j=null;
  if(A.sunucu&&A.sunucu.osm){try{j=await A.sunucu.osm(q)}catch(e){console.warn('OSM sunucu:',e.message)}}
  if(!j){let hata='';for(const u of [AYAR.OVERPASS,'https://overpass.private.coffee/api/interpreter']){try{const r=await fetch(u,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'Content-Type':'application/x-www-form-urlencoded'}});
    if(!r.ok){hata='OSM '+r.status;continue}j=await r.json();break}catch(e){hata=e.message}}
   if(!j)throw Error(hata||'OSM yanıt vermedi')}
  const binalar=[],yollar=[],arazi=[];
  const yuk=t=>{let h=parseFloat(String(t.height||'').replace(',','.'));if(h>0)return h;const k=parseInt(t['building:levels'])||0;if(k)return k*3.1+(t['roof:levels']?2.5:0.6);
   return/apartments|office|commercial|hotel|school|hospital|public/.test(t.building||'')?15:/house|detached|residential|semidetached|terrace|farm|bungalow/.test(t.building||'')?6.5:/garage|shed|hut|roof|carport|barn|greenhouse/.test(t.building||'')?3.5:7};
  for(const e of j.elements||[]){const t=e.tags||{};
   if(t.building&&e.type=='way'&&e.geometry&&e.geometry.length>3){const ring=e.geometry.map(g=>[g.lon,g.lat]);binalar.push({id:e.id,ring,h:yuk(t),kat:parseInt(t['building:levels'])||null,tip:t.building,ad:t.name||t['addr:housenumber']||''})}
   else if(t.building&&e.type=='relation'&&e.members){for(const m of e.members)if(m.role=='outer'&&m.geometry&&m.geometry.length>3)binalar.push({id:e.id,ring:m.geometry.map(g=>[g.lon,g.lat]),h:yuk(t),kat:parseInt(t['building:levels'])||null,tip:t.building,ad:t.name||''})}
   else if(t.highway&&e.geometry)yollar.push({id:e.id,ad:t.name||'',tip:t.highway,hat:e.geometry.map(g=>[g.lon,g.lat])});
   else if((t.landuse||t.natural||t.leisure)&&(e.geometry||e.members)){const g=e.geometry||((e.members||[]).find(m=>m.role=='outer'&&m.geometry)||{}).geometry;if(g&&g.length>3)arazi.push({ad:t.landuse||t.natural||t.leisure,etiket:t.landuse?'landuse':t.natural?'natural':'leisure',ring:g.map(x=>[x.lon,x.lat]),isim:t.name||''})}
  }
  const o={binalar,yollar,arazi,zaman:Date.now()};A.yapi.osm=o;A.yapi.osmId=p.id;return o;
 })();
 return A.yapi._osmSoz;
};
// parsel üzerindeki/çevresindeki durum
function cevreOzet(p,osm){
 const P=poly(ilkHalka(p.f)),alanP=T.area(P);
 const icinde=[],komsu=[];let enYakin=null;
 for(const b of osm.binalar){const B=poly(b.ring);let kes=null;try{kes=T.intersect(T.featureCollection([P,B]))}catch(e){}
  const ka=kes?T.area(kes):0;
  if(ka>0.3*T.area(B))icinde.push(Object.assign({},b,{alan:T.area(B)}));
  else{let d;try{d=T.pointToLineDistance(T.centroid(B),T.polygonToLine(P),{units:'meters'})}catch(e){d=map.distance([p.lat,p.lng],T.centroid(B).geometry.coordinates.slice().reverse())}komsu.push(Object.assign({},b,{d:Math.abs(d),alan:T.area(B)}));if(enYakin==null||Math.abs(d)<enYakin)enYakin=Math.abs(d)}}
 const pt=T.point([p.lng,p.lat]);
 const arazi=osm.arazi.filter(a=>{try{return T.booleanPointInPolygon(pt,poly(a.ring))}catch(e){return false}});
 // ön cephe: parsel kenarına 6 m'den yakın yol
 const halkaP=ilkHalka(p.f).slice();if(halkaP.length>1&&halkaP[0][0]==halkaP[halkaP.length-1][0]&&halkaP[0][1]==halkaP[halkaP.length-1][1])halkaP.pop();
 const onKenar=[];
 for(let i=0;i<halkaP.length;i++){const a=halkaP[i],b=halkaP[(i+1)%halkaP.length],m=T.point([(a[0]+b[0])/2,(a[1]+b[1])/2]);
  for(const y of osm.yollar){if(y.hat.length<2)continue;const d=T.pointToLineDistance(m,T.lineString(y.hat),{units:'meters'});if(d<7){onKenar.push({i,a,b,yol:y});break}}}
 const ortKat=komsu.length?komsu.reduce((s,b)=>s+(b.kat||Math.round(b.h/3.1)),0)/komsu.length:null;
 return{alanP,icinde,komsu:komsu.sort((x,y)=>x.d-y.d),enYakin,arazi,onKenar,ortKat,icindeAlan:icinde.reduce((s,b)=>s+b.alan,0)};
}
// ---------- hesap ----------
let yl=L.layerGroup().addTo(map);
A.yapiHesapla=(p,osm)=>{
 const a=A.yapi.ayar,ring=ilkHalka(p.f);if(!ring)return null;
 // emsal/TAKS yasal olarak tapu yüzölçümüne uygulanır; tapu alanı yoksa çizimden hesaplanan alan kullanılır
 const P=poly(ring),alan=p.tk>0?p.tk:T.area(P);
 const cv=osm?cevreOzet(p,osm):null;
 // çekme: tüm kenarlardan yan, yola bakan kenarlardan ön
 let yer=null;try{yer=T.buffer(P,-Math.max(0,a.yan),{units:'meters'})}catch(e){}
 if(yer&&yer.geometry&&yer.geometry.type=='MultiPolygon'){let b=null,ba=0;yer.geometry.coordinates.forEach(c=>{const f=T.polygon(c),ar=T.area(f);if(ar>ba){ba=ar;b=f}});yer=b}
 if(yer&&cv&&a.on>a.yan)for(const k of cv.onKenar){try{const strip=T.buffer(T.lineString([k.a,k.b]),a.on,{units:'meters'});const d=T.difference(T.featureCollection([yer,strip]));if(d){yer=d;if(yer.geometry.type=='MultiPolygon'){let b=null,ba=0;yer.geometry.coordinates.forEach(c=>{const f=T.polygon(c),ar=T.area(f);if(ar>ba){ba=ar;b=f}});yer=b}}else yer=null}catch(e){}}
 const yerAlan=yer?T.area(yer):0;
 const tabanMax=a.taks*alan,toplamKaks=a.kaks*alan;
 let oturum=null,taban=0;
 if(yer&&yerAlan>1){
  if(yerAlan>tabanMax){try{oturum=T.transformScale(yer,Math.sqrt(tabanMax/yerAlan),{origin:'centroid'})}catch(e){oturum=yer}taban=T.area(oturum)}
  else{oturum=yer;taban=yerAlan}}
 const uy=[],ok=[];
 // istenen kat sayısı emsale sığmıyorsa taban küçültülür (emsal/kat); taban çok küçülürse kat düşürülür
 let kat=Math.max(1,a.kat||1),tabanTaks=taban;
 // belgeden/elle girilen kat sabittir: emsale sığmazsa taban küçülür; hazır tiplerde taban çok küçülecekse kat düşer
 const katSabit=a.tip=='beyan'||a.tip=='el';
 if(oturum&&taban>1&&taban*kat>toplamKaks+1e-6){const hedef=toplamKaks/kat;
  if(katSabit||hedef>=Math.max(40,taban*.25)){
   if(hedef<40)uy.push({k:'uyari',m:kat+' kat için emsal kat başına yalnız '+hedef.toFixed(0)+' m² taban bırakıyor; bu kadar küçük katlar konut için genellikle kullanışsızdır. Kat sayısını belgeyle kontrol edin.'});try{oturum=T.transformScale(oturum,Math.sqrt(hedef/taban),{origin:'centroid'});taban=T.area(oturum)}catch(e){}
   uy.push({k:'bilgi',m:kat+' kat için taban emsale göre '+hedef.toFixed(0)+' m²\'ye düşürüldü (TAKS/çekme '+tabanTaks.toFixed(0)+' m² izin veriyordu).'})}
  else{kat=Math.max(1,Math.floor(toplamKaks/taban+1e-6)||1);uy.push({k:'bilgi',m:'KAKS/Emsal ('+a.kaks+') '+a.kat+' kata yetmiyor; emsale göre en çok '+kat+' kat ('+toplamKaks.toFixed(0)+' m² toplam inşaat).'})}}
 const toplam=Math.min(toplamKaks,taban*kat);
 const h=kat*a.hkat;
 if(a.hmax&&h>a.hmax+.01)uy.push({k:'uyari',m:kat+' kat × '+a.hkat+' m = '+h.toFixed(1)+' m, belgedeki Yençok '+a.hmax+' m\'yi aşıyor. Kat yüksekliğini '+(a.hmax/kat).toFixed(2)+' m\'ye düşürün ya da kat sayısını kontrol edin.'});
 const q=p.q||{},nit=String(q.nitelik||'');
 if(/tarla|bağ|bahçe|zeytin|mera|çayır|orman|fındık|fıstık|arazi|incir|narenciye|sera|kavak/i.test(nit))uy.push({k:'kritik',m:'Tapu niteliği "'+nit+'": tarım arazisi. 5403 sayılı Kanun gereği İl Tarım ve Orman Müdürlüğünden tarım dışı kullanım izni alınmadan yapı yapılamaz. Plan dışı (iskân dışı) alanda en çok %5 TAKS, 2 kat / 6.50 m; konut için 250 m² tavan uygulanır.'});
 if(/mera|çayır/i.test(nit))uy.push({k:'kritik',m:'Mera/çayır niteliği: 4342 sayılı Mera Kanunu kapsamında, tahsis amacı değişikliği olmadan hiçbir yapı yapılamaz.'});
 if(/orman/i.test(nit))uy.push({k:'kritik',m:'Orman niteliği: 6831 sayılı Orman Kanunu kapsamında yapı yasağı; yalnız izinli tesisler.'});
 if(/arsa/i.test(nit))ok.push('Tapu niteliği "Arsa": imar planı içinde olma ihtimali yüksek; yine de TAKS/KAKS ve çekme değerleri belediyenin imar durum belgesiyle doğrulanmalıdır.');
 if(/yol|dere|kanal|göl|sahil|kumsal|kıyı/i.test(nit))uy.push({k:'kritik',m:'Nitelik "'+nit+'": tescil harici/kamusal alan; özel yapılaşma mümkün değildir.'});
 if(p.kot&&p.kot.egim>=20)uy.push({k:'uyari',m:'Ortalama eğim %'+p.kot.egim.toFixed(0)+': dik arazi, kademeli yapı/istinat ve bodrum kat çözümü gerekir; %30+ eğimde maliyet ciddi artar.'});
 if(!yer||yerAlan<1)uy.push({k:'kritik',m:'Girilen çekme mesafeleri uygulandığında parselde yapı yeri kalmıyor. Çekme değerlerini plan notundan kontrol edin ya da tevhit (birleştirme) gerekebilir.'});
 else if(taban<40)uy.push({k:'uyari',m:'Kullanılabilir taban alanı '+taban.toFixed(0)+' m²: çok küçük; bağımsız konut için genellikle yetersiz.'});
 if(yer&&yerAlan<tabanMax)uy.push({k:'bilgi',m:'Çekme mesafeleri TAKS\'tan daha kısıtlayıcı: TAKS '+tabanMax.toFixed(0)+' m² verirken yapı yeri '+yerAlan.toFixed(0)+' m². Kullanılabilir taban yapı yeriyle sınırlı.'});
 if(alan<(A.yapi.ayar.tip=='iskandisi'?5000:300)&&A.yapi.ayar.tip=='iskandisi')uy.push({k:'uyari',m:'İskân dışı alanda 5.000 m² altındaki tarım parsellerinde (bazı illerde 2.000) yapı izni genellikle verilmez; il tarım kurulu kararı belirleyicidir.'});
 if(cv){
  if(cv.icinde.length)uy.push({k:'bilgi',m:'Parselde mevcut '+cv.icinde.length+' bina görünüyor (OSM, yaklaşık '+cv.icindeAlan.toFixed(0)+' m² taban). Yeni yapı için yıkım/ruhsat durumu araştırılmalı.'});
  else ok.push('OSM verisinde parsel üzerinde kayıtlı bina yok (boş parsel olabilir; uydu görüntüsüyle doğrulayın).');
  if(cv.enYakin!=null)ok.push('En yakın komşu bina '+cv.enYakin.toFixed(0)+' m; çevrede '+cv.komsu.length+' bina'+(cv.ortKat?', ortalama '+cv.ortKat.toFixed(1)+' kat':'')+'.');
  if(!cv.onKenar.length)uy.push({k:'uyari',m:'Parsel kenarına 7 m içinde kayıtlı yol bulunamadı (OSM): yola cephesi yoksa yapı ruhsatı alınamaz (İmar K. md. 23); geçit hakkı ya da yol terki gerekebilir.'});
  else ok.push('Yola cepheli: '+[...new Set(cv.onKenar.map(k=>k.yol.ad||k.yol.tip))].join(', ')+'. Ön çekme bu kenar(lar)a uygulandı.');
  for(const ar of cv.arazi){const m={forest:'Orman (OSM): yapı yasağı ihtimali yüksek.',wood:'Ağaçlık alan (OSM): orman kadastrosu kontrol edilmeli.',farmland:'Tarım alanı (OSM): tarım dışı kullanım izni gerekir.',meadow:'Çayır/mera (OSM): Mera Kanunu kısıtı olabilir.',orchard:'Meyve bahçesi (OSM): tarım arazisi kısıtı.',vineyard:'Bağ (OSM): tarım arazisi kısıtı.',military:'Askeri alan (OSM): yapılaşma yasak.',cemetery:'Mezarlık (OSM): yapılaşma yasak.',industrial:'Sanayi alanı (OSM): konut yapılamaz, sanayi/depo yapılabilir.',residential:'Konut alanı (OSM): konut yapılaşması uygun.',commercial:'Ticaret alanı (OSM): ticari yapı uygun.',retail:'Ticaret alanı (OSM).',water:'Su alanı (OSM): yapılaşma yasak.',wetland:'Sulak alan (OSM): koruma kısıtı.',park:'Park (OSM): yapılaşma yasak.',quarry:'Taş ocağı (OSM).',scrub:'Çalılık/maki (OSM).',grassland:'Otlak (OSM): mera kısıtı olabilir.',allotments:'Hobi bahçesi (OSM).',grass:'Çimen (OSM).'}[ar.ad];
   if(m)(/uygun|\(OSM\)\.$/.test(m)?ok:uy).push(/uygun|\(OSM\)\.$/.test(m)?m:{k:/yasak|yapılamaz/.test(m)?'kritik':'uyari',m})}
 }
 if(p.imar&&p.imar.length){
  const kat_=p.imar.map(b=>(b.katman+' '+Object.values(b.o).join(' ')).toLocaleUpperCase('tr'));
  const bul=(re,k,m)=>{if(kat_.some(s=>re.test(s)))uy.push({k,m})};
  bul(/SİT|SIT ALAN/,'kritik','Çevre düzeni planında sit alanı: Koruma Bölge Kurulu izni olmadan yapı yapılamaz.');
  bul(/ORMAN/,'kritik','Planda orman alanı: yapı yasağı.');
  bul(/MERA/,'kritik','Planda mera alanı: yapı yasağı.');
  bul(/TARIM|TARIMSAL/,'uyari','Planda tarım alanı: yalnız tarımsal amaçlı yapı; tarım dışı kullanım izni gerekir.');
  bul(/SU KAYNA|İÇME|HAVZA|KORUMA KUŞA/,'kritik','İçme suyu havzası / su kaynağı koruma kuşağı: yapılaşma çok kısıtlı ya da yasak.');
  bul(/AFET/,'kritik','Afet riskli alan: zemin etüdü ve riskli alan kararı; çoğu durumda yapı yasağı.');
  bul(/ASKER/,'kritik','Askeri/güvenlik alanı: yapılaşma yasak.');
  bul(/ÖÇK|ÖZEL ÇEVRE/,'uyari','Özel Çevre Koruma bölgesi: Bakanlık onayı gerekir, yoğunluk çok düşük.');
  bul(/ENERJİ|SULAMA|DSİ|BARAJ/,'uyari','DSİ/enerji-sulama hattı: kamulaştırma şeridi ve çekme zorunluluğu olabilir.');
  bul(/KARAYOL|OTOYOL/,'uyari','Karayolu kenarı: Karayolları Kenarında Yapılacak Yapılar Yönetmeliğine göre ek çekme (genellikle 25 m) gerekir.');
  bul(/DEMİRYOL/,'uyari','Demiryolu hattı: hat kenarı güvenlik şeridi.');
  bul(/JEOLOJİK|HEYELAN|KAYA DÜŞ/,'kritik','Jeolojik sakıncalı alan: yapı yasağı ya da ayrıntılı zemin etüdü.');
  bul(/KENTSEL YERLEŞ|KONUT|GELİŞME/,'ok','Planda kentsel yerleşim/gelişme alanı: yapılaşmaya açık.');
  const okIdx=uy.findIndex(u=>u.k=='ok');if(okIdx>=0){ok.push(uy[okIdx].m);uy.splice(okIdx,1)}
 }
 const s=A.yapi.sonuc={id:p.id,alan,tabanMax,toplamKaks,yer,yerAlan,oturum,taban,kat,katIst:a.kat,toplam,h,hkat:a.hkat,bahce:alan-taban,uyarilar:uy,olumlu:ok,cevre:cv,
  oturumRing:oturum?oturum.geometry.coordinates[0]:null};
 ciz(p,s);return s;
};
function ciz(p,s){
 yl.clearLayers();
 if(s.yer)L.geoJSON(s.yer,{style:{color:'#2e7d46',weight:1.5,dashArray:'5 4',fill:false}}).addTo(yl);
 if(s.oturum){L.geoJSON(s.oturum,{style:{color:'#1a5e32',weight:2,fillColor:'#4caf50',fillOpacity:.35}}).addTo(yl);
  const c=T.centroid(s.oturum).geometry.coordinates;
  L.marker([c[1],c[0]],{icon:L.divIcon({className:'ml',html:'Taban '+s.taban.toFixed(0)+' m² · '+s.kat+' kat',iconSize:null}),interactive:false}).addTo(yl)}
 if(s.cevre){for(const b of s.cevre.icinde)L.polygon(b.ring.map(c=>[c[1],c[0]]),{color:'#6d4c41',weight:1,fillColor:'#8d6e63',fillOpacity:.45}).addTo(yl);
  for(const b of s.cevre.komsu.slice(0,120))L.polygon(b.ring.map(c=>[c[1],c[0]]),{color:'#5d4037',weight:1,fillColor:'#a1887f',fillOpacity:.25}).addTo(yl)}
}
A.yapiTemizle=()=>{yl.clearLayers();A.yapi.sonuc=null};
// kart özeti (parsel gelince arka planda)
A.yapiOzet=async p=>{
 const k=$('k_yapi_oz');if(!k)return;
 const by=A.imarBeyan&&A.imarBeyan.al(p.id);if(by)A.imarBeyan.uygula(p,by);else if(A.yapi.ayar.tip=='beyan')A.yapi.tipSec('ayrik2');
 const s=A.yapiHesapla(p,null);if(!s){k.textContent='Geometri yok.';return}
 const sy=x=>Number(x).toLocaleString('tr',{maximumFractionDigits:2});
 const yaz=s=>{const kr=s.uyarilar.filter(u=>u.k=='kritik');
  k.innerHTML='<div class=k-sonuc><b>'+s.kat+' kat</b> · '+sy(s.toplam.toFixed(0))+' m² inşaat</div><div class=not>Taban '+sy(s.taban.toFixed(0))+' m² · yükseklik ≈ '+sy(s.h.toFixed(1))+' m</div>'+
  (kr.length?'<div class=not style="color:var(--hata)">⚠ '+esc(kr[0].m.split('.')[0])+'.</div>':'')+
  (A.yapi.ayar.tip=='beyan'?'':'<div class=not>Varsayım: '+esc(TIPLER[A.yapi.ayar.tip]?TIPLER[A.yapi.ayar.tip].ad:'elle girilen değerler')+'. Gerçek değerler için <b>İmar</b>\'a basın.</div>')};
 yaz(s);
 try{const o=await osmYukle(p);if(A.sonParsel()&&A.sonParsel().id==p.id){const s2=A.yapiHesapla(p,o);yaz(s2);A.yapi.guncelle&&A.yapi.guncelle()}}catch(e){}
};
A.parselDinle(p=>{if(!p)A.yapiTemizle()});
// ---------- panel ----------
const fa=A.fa,fm=A.fm;
A.PNL.yapi=el=>{
 const p=A.sonParsel();
 if(!p){el.innerHTML='<div class=not>Haritada bir parsele tıklayın; parsel gelince TAKS/KAKS/çekme hesabı, çekme sonrası yapı yeri, komşu binalar ve yapılabilir/yapılamaz uyarıları burada görünür.</div><h3>İmar tipleri</h3><ul class=liste>'+Object.entries(TIPLER).filter(([k])=>k!='el').map(([k,t])=>'<li style="cursor:default"><div><b>'+esc(t.ad)+'</b></div></li>').join('')+'</ul><div class=not style="margin-top:8px">Değerler tipik plan notlarıdır; kesin değer belediye imar durum belgesinden alınır.</div>';return}
 const a=A.yapi.ayar;
 const by=A.imarBeyan&&A.imarBeyan.al(p.id);
 el.innerHTML='<div class=not>'+esc(p.baslik)+' · '+fa(p.tk||p.alan)+'</div>'+
 (by?'<div class="uy ok"><b>Üye beyanı:</b> '+esc(A.imarBeyan.ozet(by))+'</div>':'<div class="uy bilgi">İmar durum belgeniz varsa değerleri <b>İmar</b> düğmesiyle girin; aşağıdaki tip seçimi yalnız varsayımdır.</div>')+
 '<button class="dgm kucuk" id=y_imar_ac style="margin-top:4px">İmar · belediye bağlantısı / belgeden gir</button>'+
 '<h3>İmar tipi</h3><select id=y_tip>'+Object.entries(TIPLER).map(([k,t])=>'<option value="'+k+'"'+(a.tip==k?' selected':'')+'>'+esc(t.ad)+'</option>').join('')+'</select>'+
 '<div class=sat><div><label class=e>TAKS</label><input type=number id=y_taks step=0.01 min=0 max=1 value="'+a.taks+'"></div><div><label class=e>KAKS / Emsal</label><input type=number id=y_kaks step=0.05 min=0 max=10 value="'+a.kaks+'"></div></div>'+
 '<div class=sat><div><label class=e>Kat sayısı</label><input type=number id=y_kat step=1 min=1 max=60 value="'+a.kat+'"></div><div><label class=e>Kat yüksekliği (m)</label><input type=number id=y_hkat step=0.1 min=2.4 max=6 value="'+a.hkat+'"></div></div>'+
 '<div class=sat><div><label class=e>Ön çekme (yola) m</label><input type=number id=y_on step=0.5 min=0 max=50 value="'+a.on+'"></div><div><label class=e>Yan / arka çekme m</label><input type=number id=y_yan step=0.5 min=0 max=50 value="'+a.yan+'"></div></div>'+
 '<h3>Sonuç</h3><div id=y_sonuc class=not>Hesaplanıyor…</div>'+
 '<h3>Yapılabilir / yapılamaz</h3><div id=y_uyari class=not>…</div>'+
 '<h3>Çevre (OpenStreetMap)</h3><div id=y_cevre class=not>Yükleniyor…</div>'+
 '<h3>Plan katmanları (ÇŞİDB)</h3><div id=y_imar class=not>'+(p.imar?'':'Çevre düzeni planı katmanlarını sorgulamak için düğmeye basın.')+'</div><button class="dgm kucuk ikinci" id=y_imar_b>Plan katmanlarını sorgula</button>'+
 '<div class=dg style="display:flex;gap:5px;flex-wrap:wrap;margin-top:12px"><button class="dgm kucuk" id=y_3b>3B görünüm</button><button class="dgm kucuk" id=y_gunes>Güneş ve gölge</button><button class="dgm kucuk ikinci" id=y_kot>Kot ve eğim</button></div>'+
 '<div class=not style="margin-top:14px">Bu hesap bir ön değerlendirmedir. Bağlayıcı TAKS/KAKS, kat, çekme ve yapı yasağı bilgisi yalnızca ilgili belediye/il özel idaresinin imar durum belgesi ve onaylı 1/1000 uygulama imar planı notlarından alınır.</div>';
 const oku=()=>{a.taks=+$('y_taks').value||0;a.kaks=+$('y_kaks').value||0;a.kat=Math.max(1,parseInt($('y_kat').value)||1);a.hkat=+$('y_hkat').value||3;a.on=+$('y_on').value||0;a.yan=+$('y_yan').value||0};
 const yaz=()=>{const s=A.yapiHesapla(p,A.yapi.osmId==p.id?A.yapi.osm:null);if(!s)return;
  $('y_sonuc').innerHTML='<table class=k><tr><td>Parsel alanı</td><td>'+fa(s.alan)+'</td></tr><tr><td>TAKS taban (en çok)</td><td>'+s.tabanMax.toFixed(0)+' m²</td></tr><tr><td>Çekme sonrası yapı yeri</td><td>'+(s.yerAlan?s.yerAlan.toFixed(0)+' m²':'yok')+'</td></tr><tr><td><b>Kullanılabilir taban</b></td><td><b>'+s.taban.toFixed(0)+' m²</b></td></tr><tr><td>KAKS toplam inşaat</td><td>'+s.toplamKaks.toFixed(0)+' m²</td></tr><tr><td><b>Yapılabilir toplam</b></td><td><b>'+s.toplam.toFixed(0)+' m²</b> ('+s.kat+' kat × '+(s.toplam/s.kat).toFixed(0)+' m²)</td></tr><tr><td>Bina yüksekliği</td><td>≈ '+s.h.toFixed(1)+' m ('+s.kat+' kat)</td></tr><tr><td>Açık alan / bahçe</td><td>'+s.bahce.toFixed(0)+' m² (%'+(100*s.bahce/s.alan).toFixed(0)+')</td></tr><tr><td>Konut sayısı (≈110 m²)</td><td>≈ '+Math.max(1,Math.floor(s.toplam/110))+' daire</td></tr></table>';
  $('y_uyari').innerHTML=(s.uyarilar.length?s.uyarilar.map(u=>'<div class="uy '+u.k+'">'+esc(u.m)+'</div>').join(''):'')+(s.olumlu.length?s.olumlu.map(m=>'<div class="uy ok">'+esc(m)+'</div>').join(''):'')+(!s.uyarilar.length&&!s.olumlu.length?'Belirgin bir kısıt bulunmadı.':'');
  const c=s.cevre;if(c){$('y_cevre').innerHTML='<table class=k><tr><td>Parselde bina</td><td>'+(c.icinde.length?c.icinde.length+' ('+c.icindeAlan.toFixed(0)+' m²)':'yok')+'</td></tr><tr><td>200 m içinde bina</td><td>'+c.komsu.length+(c.ortKat?' · ort. '+c.ortKat.toFixed(1)+' kat':'')+'</td></tr><tr><td>En yakın bina</td><td>'+(c.enYakin!=null?c.enYakin.toFixed(0)+' m':'-')+'</td></tr><tr><td>Yola cephe</td><td>'+(c.onKenar.length?[...new Set(c.onKenar.map(k=>k.yol.ad||k.yol.tip))].join(', '):'bulunamadı')+'</td></tr><tr><td>Arazi kullanımı</td><td>'+(c.arazi.length?c.arazi.map(x=>esc(x.ad+(x.isim?' ('+x.isim+')':''))).join(', '):'kayıt yok')+'</td></tr></table>'}
  if(p.imar){$('y_imar').innerHTML=p.imar.length?p.imar.slice(0,12).map(b=>'<div class="uy bilgi"><b>'+esc(b.katman)+'</b><br><small>'+Object.entries(b.o).map(([k,v])=>esc(k+': '+v)).join(' · ')+'</small></div>').join(''):'Bu noktada çevre düzeni planı katmanı bulunamadı.'}
  A.yapi.guncelle=yaz;
 };
 // beyan varken paneldeki değişiklik beyana yazılır (kart, 3B ve rapor aynı değeri kullanır); yoksa "Elle gir"
 ['y_taks','y_kaks','y_kat','y_hkat','y_on','y_yan'].forEach(i=>$(i).oninput=()=>{oku();
  const b=A.imarBeyan&&A.imarBeyan.al(p.id);
  if(b&&a.tip=='beyan'){A.imarBeyan.yaz(p.id,Object.assign({},b,{emsal:a.kaks,taks:a.taks,kat:a.kat,on:a.on,yan:a.yan}));A.imarKart&&A.imarKart(p)}
  else{a.tip='el';$('y_tip').value='el'}
  yaz();A.ucb&&A.ucb.yenile&&A.ucb.yenile()});
 $('y_tip').onchange=()=>{A.yapi.tipSec($('y_tip').value);if($('y_tip').value!='el'){$('y_taks').value=a.taks;$('y_kaks').value=a.kaks;$('y_kat').value=a.kat;$('y_on').value=a.on;$('y_yan').value=a.yan}yaz()};
 $('y_imar_ac').onclick=()=>A.imarAc(p,true);
 $('y_imar_b').onclick=async()=>{$('y_imar').textContent='Plan verisi sorgulanıyor (28 plan alanı taranır, 10-20 sn sürebilir)…';try{await A.imarSorgu(p)}catch(e){p.imar=p.imar||[];$('y_imar').innerHTML='<span class=hata>Plan servisi yanıt vermedi: '+esc(e.message)+'</span>';return}yaz()};
 $('y_3b').onclick=()=>A.ucb&&A.ucb.ac(p,'dis');$('y_gunes').onclick=()=>A.panel('gunes');
 $('y_kot').onclick=async()=>{if(!$('k_kot'))return;await A.kotGoster(p);yaz()};
 yaz();
 osmYukle(p).then(()=>{if(A.sonParsel()==p)yaz()}).catch(e=>{$('y_cevre').innerHTML='<span class=hata>OSM verisi alınamadı ('+esc(e.message)+').</span>'});
};
})();
