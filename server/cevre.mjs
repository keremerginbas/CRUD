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
export async function cevreOzet(lat,lng,urls){
 const key=lat.toFixed(4)+','+lng.toFixed(4),hit=onbellek.get(key);if(hit&&hit.exp>Date.now())return hit.v;
 const q=sorgu(lat,lng);let data=null,son='';
 for(const [i,u] of [...urls,...urls.slice(0,2)].entries()){
  if(/429/.test(son))await new Promise(r=>setTimeout(r,2000+i*500));
  try{const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'XRE-Parsel-Sorgu/1.0 (parsel cevre analizi)','Accept':'application/json'},body:'data='+encodeURIComponent(q),signal:AbortSignal.timeout(30000)});
   if(!r.ok){son='Overpass '+r.status;continue}const j=await r.json();if(Array.isArray(j?.elements)){data=j;break}}catch(e){son=e.name==='TimeoutError'?'zaman aşımı':e.message}
 }
 if(!data)return {available:false,reason:'OpenStreetMap servisine ulaşılamadı ('+son+')'};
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
