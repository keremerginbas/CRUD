/* Deprem: diri fay hatları katmanı (GEM Küresel Aktif Faylar; Türkiye kısmı MTA Diri Fay Haritası tabanlı),
   parsele en yakın fay mesafesi ve çevredeki geçmiş depremler (sunucu: EMSC / AFAD). */
(function(){
const A=window.A,$=A.$,esc=A.esc,T=window.turf;
let fayP=null;
A.faylar=()=>fayP||(fayP=fetch('data/faylar_tr.geojson').then(r=>{if(!r.ok)throw Error('fay verisi '+r.status);return r.json()}).catch(e=>{fayP=null;throw e}));
const TIP={'Dextral':'sağ yanal doğrultu atımlı','Sinistral':'sol yanal doğrultu atımlı','Normal':'normal','Reverse':'ters','Thrust':'bindirme'};
const tipTr=t=>String(t||'').split('-').map(x=>TIP[x]||x.toLowerCase()).join(' / ')||'belirtilmemiş';
A.fayTip=tipTr;
// haritada katman
const kat=L.geoJSON(null,{interactive:true,style:f=>({color:'#d7263d',weight:2.2,opacity:.9}),
 onEachFeature:(f,l)=>l.bindTooltip('Diri fay · '+tipTr(f.properties.tip)+(f.properties.ad?' · '+esc(f.properties.ad):''),{sticky:true})});
let yuklendi=false;
kat.on('add',()=>{if(yuklendi)return;yuklendi=true;A.faylar().then(g=>kat.addData(g)).catch(()=>{yuklendi=false})});
if(A.katmanlar)A.katmanlar['Diri fay hatları (MTA/GEM)']={l:[kat],on:false,op:false};
// en yakın fay
const fayOnb=new Map();
A.fayMesafe=async p=>{const k=p.lat.toFixed(5)+','+p.lng.toFixed(5);if(fayOnb.has(k))return fayOnb.get(k);
 const g=await A.faylar(),nokta=T.point([p.lng,p.lat]);let en=null;
 for(const f of g.features){const parca=f.geometry.type==='MultiLineString'?f.geometry.coordinates:[f.geometry.coordinates];
  for(const c of parca){if(c.length<2)continue;const d=T.pointToLineDistance(nokta,T.lineString(c),{units:'kilometers'});if(!en||d<en.km)en={km:d,tip:f.properties.tip,ad:f.properties.ad||null,hiz:f.properties.hiz||null,koord:c}}}
 const v=en?{km:Math.round(en.km*10)/10,tip:tipTr(en.tip),ad:en.ad,koord:en.koord}:null;fayOnb.set(k,v);return v};
// geçmiş depremler (sunucu)
const dOnb=new Map();
A.depremGetir=p=>{const k=p.lat.toFixed(3)+','+p.lng.toFixed(3);if(!dOnb.has(k))dOnb.set(k,fetch('api/deprem?lat='+p.lat.toFixed(5)+'&lng='+p.lng.toFixed(5),{credentials:'same-origin'}).then(r=>r.json()).catch(()=>({available:false})));return dOnb.get(k)};
// risk düzeyi: fay mesafesi + 50 km içinde M5+ sayısı (bilgilendirme amaçlı kaba sınıflama)
A.depremDuzey=(fay,dep)=>{const f=fay?fay.km:999,m5=dep&&dep.available?dep.ozet.m5_50km:0,m6=dep&&dep.available?dep.ozet.m6_100km:0;
 if(f<2||m6>=2||(f<10&&m5>=3))return {d:'Yüksek',r:'#c0392b'};if(f<10||m5>=1||m6>=1)return {d:'Orta',r:'#d68910'};return {d:'Düşük',r:'#1e8449'}};
A.depremBaglam=async p=>{try{const [f,d]=await Promise.all([A.fayMesafe(p).catch(()=>null),A.depremGetir(p)]);const z=A.depremDuzey(f,d);
 return {enYakinDiriFay_km:f?f.km:null,fayTipi:f?f.tip:null,duzey:z.d,kaynakFay:'GEM Küresel Aktif Faylar (Türkiye: MTA Diri Fay Haritası tabanlı)',
  depremler:d&&d.available?{kaynak:d.kaynak,donem:d.baslangic+' – bugün',M5_50km:d.ozet.m5_50km,M6_100km:d.ozet.m6_100km,M4_25km:d.ozet.m4_25km,enBuyuk:d.ozet.enBuyuk&&{M:d.ozet.enBuyuk.m,tarih:d.ozet.enBuyuk.t,uzaklik_km:d.ozet.enBuyuk.km}}:null}}catch(e){return null}};
})();
