// Sunucu tarafı çevre özeti (yapay zekâ analizi için): tarayıcıdaki çevre taraması başarısız olsa da analiz
// en yakın okul, hastane, durak, market vb. mesafeleri ve yakındaki kısıtları (dere, enerji hattı, orman…) bilsin.
// OpenStreetMap Overpass; birden çok ayna, 429'da bekleyip yeniden dener, sonuç 24 saat önbellekte.
const KAT=[
 ['hastane','Hastane',t=>t.amenity==='hospital'],['saglik','Sağlık ocağı / klinik',t=>t.amenity==='clinic'||t.amenity==='doctors'],
 ['eczane','Eczane',t=>t.amenity==='pharmacy'],['okul','Okul',t=>t.amenity==='school'],['anaokul','Anaokulu',t=>t.amenity==='kindergarten'],
 ['universite','Üniversite',t=>t.amenity==='university'||t.amenity==='college'],['market','Market',t=>t.shop==='supermarket'||t.shop==='convenience'],
 ['avm','Alışveriş merkezi',t=>t.shop==='mall'],['durak','Otobüs durağı',t=>t.highway==='bus_stop'],
 ['rayli','Metro / tren / tramvay',t=>/^(station|halt|tram_stop|subway_entrance)$/.test(t.railway||'')],['park','Park',t=>t.leisure==='park'],
 ['ibadet','İbadethane',t=>t.amenity==='place_of_worship']
];
const KISIT=[
 ['dere','Dere / su yolu',t=>!!t.waterway,150],['enerji','Enerji nakil hattı',t=>t.power==='line',150],['demiryolu','Demiryolu',t=>/^(rail|light_rail|subway)$/.test(t.railway||''),150],
 ['orman','Orman / ağaçlık',t=>t.landuse==='forest'||t.natural==='wood',400],['kiyi','Kıyı',t=>t.natural==='coastline',500],
 ['havalimani','Havalimanı',t=>t.aeroway==='aerodrome',6000],['askeri','Askerî alan',t=>t.landuse==='military',1000],
 ['sanayi','Sanayi alanı',t=>t.landuse==='industrial',500],['mezarlik','Mezarlık',t=>t.landuse==='cemetery',500],
 ['insaat','İnşaat / proje alanı',t=>t.landuse==='construction'||t.building==='construction',2000]
];
const onbellek=new Map();
const mesafe=(a,b,c,d)=>{const R=6371000,r=x=>x*Math.PI/180,dl=r(c-a),dn=r(d-b),h=Math.sin(dl/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(h))};
function sorgu(lat,lng){
 const a=r=>`(around:${r},${lat.toFixed(5)},${lng.toFixed(5)})`;
 return `[out:json][timeout:40];(nwr${a(3000)}[amenity~"^(hospital|university|college)$"];nwr${a(2500)}[amenity~"^(clinic|doctors|school|kindergarten)$"];nwr${a(1500)}[amenity~"^(pharmacy|place_of_worship)$"];`+
  `nwr${a(1500)}[shop~"^(supermarket|convenience)$"];nwr${a(3000)}[shop=mall];node${a(1500)}[highway=bus_stop];nwr${a(3000)}[railway~"^(station|halt|tram_stop|subway_entrance)$"];nwr${a(1500)}[leisure=park];`+
  `way${a(150)}[waterway];way${a(150)}[power=line];way${a(150)}[railway~"^(rail|light_rail|subway)$"];nwr${a(400)}[landuse=forest];nwr${a(400)}[natural=wood];way${a(500)}[natural=coastline];`+
  `node${a(6000)}[aeroway=aerodrome];way${a(6000)}[aeroway=aerodrome];nwr${a(1000)}[landuse=military];nwr${a(500)}[landuse~"^(industrial|cemetery)$"];nwr${a(2000)}[landuse=construction];nwr${a(2000)}[building=construction];);out tags center qt;`;
}
// butce_ms: Overpass denemelerine ayrılan toplam süre; dolunca Nominatim yedeğine geçilir (analiz beklemesin).
export async function cevreOzet(lat,lng,urls,butce_ms=18000){
 const key=lat.toFixed(4)+','+lng.toFixed(4),hit=onbellek.get(key);if(hit&&hit.exp>Date.now())return hit.v;
 const q=sorgu(lat,lng);let data=null,son='';
 const bitis=Date.now()+butce_ms;
 for(const [i,u] of [...urls,...urls.slice(0,2)].entries()){
  if(Date.now()>bitis-3000){son=son||'süre doldu';break}
  if(/429/.test(son))await new Promise(r=>setTimeout(r,Math.min(2000+i*500,Math.max(0,bitis-Date.now()-3000))));
  try{const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'XRE-Parsel-Sorgu/1.0 (parsel cevre analizi)','Accept':'application/json'},body:'data='+encodeURIComponent(q),signal:AbortSignal.timeout(Math.max(3000,Math.min(30000,bitis-Date.now())))});
   if(!r.ok){son='Overpass '+r.status;continue}
   const t=await r.text();
   // arızalı aynalar 200 ile hata sayfası döndürür: tanı ve sıradakine geç
   if(!/^\s*\{/.test(t)){son=new URL(u).host+': '+((t.match(/Error<\/strong>:\s*([^<]{0,90})/)||t.match(/<remark>\s*([^<]{0,90})/)||[])[1]||'JSON olmayan yanıt').trim();continue}
   const j=JSON.parse(t);if(Array.isArray(j?.elements)){data=j;break}}catch(e){son=e.name==='TimeoutError'?'zaman aşımı':e.message}
 }
 if(!data){const n=await nominatimOzet(lat,lng).catch(e=>({available:false,reason:e.message}));if(n.available){onbellek.set(key,{v:n,exp:Date.now()+24*3600e3});return n}
  return {available:false,reason:'OpenStreetMap servisine ulaşılamadı ('+son+'); yedek arama: '+n.reason}}
 const el=data.elements.map(e=>{const la=e.lat??e.center?.lat,lo=e.lon??e.center?.lon;return la==null?null:{t:e.tags||{},d:Math.round(mesafe(lat,lng,la,lo))}}).filter(Boolean);
 const ad=t=>t.name||t['name:tr']||t.brand||t.operator||'';
 const enYakin=f=>el.filter(x=>f(x.t)).sort((a,b)=>a.d-b.d)[0]||null;
 const mesafeler={},kisitlar={};
 for(const [k,baslik,f] of KAT){const x=enYakin(f);mesafeler[baslik]=x?{m:x.d,ad:ad(x.t)||null}:null}
 for(const [k,baslik,f,r] of KISIT){const x=enYakin(f);if(x&&x.d<=r)kisitlar[baslik]={m:x.d,ad:ad(x.t)||null}}
 const projeler=el.filter(x=>x.t.landuse==='construction'||x.t.building==='construction').sort((a,b)=>a.d-b.d).slice(0,5).map(x=>(ad(x.t)||'İnşaat alanı')+' ('+x.d+' m)');
 const v={available:true,kaynak:'OpenStreetMap (sunucu; parsel merkezinden kuş uçuşu)',mesafeler_m:mesafeler,yakinKisitlar:kisitlar,projeler};
 onbellek.set(key,{v,exp:Date.now()+24*3600e3});if(onbellek.size>500)onbellek.delete(onbellek.keys().next().value);
 return v;
}

// Yedek: Nominatim (OSM arama). Overpass aynaları arızalıyken en yakın tesisleri bulur.
// Kullanım kuralı gereği istekler arasında en az 1,1 sn beklenir; yalnız mesafeler (kısıtlar Overpass gerektirir).
const NOM=[['Hastane','amenity=hospital',4000],['Sağlık ocağı / klinik','amenity=clinic',2500],['Eczane','amenity=pharmacy',1500],['Okul','amenity=school',2500],
 ['Anaokulu','amenity=kindergarten',2000],['Üniversite','amenity=university',5000],['Market','q=[supermarket]',1500],['Alışveriş merkezi','q=[mall]',5000],
 ['Otobüs durağı','q=[bus stop]',1500],['Metro / tren / tramvay','q=[station]',5000],['Park','q=[park]',1500],['İbadethane','amenity=place_of_worship',1500]];
let nomSon=0;
async function nominatimOzet(lat,lng){
 const mesafeler={};let basari=0,hata='';
 for(const [baslik,par,r] of NOM){
  const dLat=r/111320,dLng=r/(111320*Math.cos(lat*Math.PI/180));
  const vb=[lng-dLng,lat+dLat,lng+dLng,lat-dLat].map(x=>x.toFixed(5)).join(',');
  const bekle=Math.max(0,nomSon+1150-Date.now());if(bekle)await new Promise(x=>setTimeout(x,bekle));nomSon=Date.now();
  try{const [k,v]=par.split('=');const url='https://nominatim.openstreetmap.org/search?format=jsonv2&limit=15&bounded=1&viewbox='+vb+'&'+k+'='+encodeURIComponent(v);
   const res=await fetch(url,{headers:{'User-Agent':'XRE-Parsel-Sorgu/1.0 (parsel cevre analizi)','Accept-Language':'tr'},signal:AbortSignal.timeout(8000)});
   if(!res.ok){hata='Nominatim '+res.status;mesafeler[baslik]=null;continue}
   const L=await res.json();basari++;
   const en=(Array.isArray(L)?L:[]).map(x=>({d:Math.round(mesafe(lat,lng,+x.lat,+x.lon)),ad:x.name||null})).filter(x=>x.d<=r).sort((a,b)=>a.d-b.d)[0];
   mesafeler[baslik]=en?{m:en.d,ad:en.ad}:null;
  }catch(e){hata=e.message;mesafeler[baslik]=null}
 }
 if(!basari)return {available:false,reason:hata||'Nominatim yanıt vermedi'};
 return {available:true,kaynak:'OpenStreetMap Nominatim (sunucu; parsel merkezinden kuş uçuşu; kısıt katmanları alınamadı)',mesafeler_m:mesafeler,yakinKisitlar:{},projeler:[]};
}
