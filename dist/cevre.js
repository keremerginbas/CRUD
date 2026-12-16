/* Çevre ve risk: OpenStreetMap'ten (tek Overpass sorgusu) ulaşım, sağlık, eğitim, alışveriş mesafeleri,
   çevredeki inşaat projeleri ve parsele yakın kısıtlar (dere, enerji hattı, orman, kıyı, koruma alanı, havalimanı…);
   bunlarla parsel/yapı verisinden kural tabanlı hukuki ve teknik risk listesi. Mesafeler kuş uçuşudur. */
(function(){
const A=window.A,$=A.$,esc=A.esc,map=A.map,T=window.turf;
A.BAS.cevre='Çevre ve risk';
const st={pid:null,veri:null,katman:L.layerGroup(),hata:null,yukleniyor:false};
A.cevre={son:()=>st.veri&&st.pid==(A.sonParsel()||{}).id?st.veri:null};
const m=d=>d==null?'-':d<1000?Math.round(d)+' m':(d/1000).toLocaleString('tr',{maximumFractionDigits:1})+' km';
const yuru=d=>Math.max(1,Math.round(d*1.3/80))+' dk';
// mesafe grupları: [anahtar, ad, eşleştirme, arama yarıçapı]
const GRUP=[
 ['hastane','Hastane',t=>t.amenity=='hospital',4000],
 ['saglik','Sağlık ocağı / klinik',t=>t.amenity=='clinic'||t.amenity=='doctors'||t.healthcare=='centre',2500],
 ['eczane','Eczane',t=>t.amenity=='pharmacy',1500],
 ['anaokul','Anaokulu',t=>t.amenity=='kindergarten',2000],
 ['okul','Okul (ilk, orta, lise)',t=>t.amenity=='school',2500],
 ['uni','Üniversite',t=>t.amenity=='university'||t.amenity=='college',5000],
 ['market','Market',t=>t.shop=='supermarket'||t.shop=='convenience'||t.amenity=='marketplace',1500],
 ['avm','Alışveriş merkezi',t=>t.shop=='mall',5000],
 ['durak','Otobüs durağı',t=>t.highway=='bus_stop'||t.amenity=='bus_station',1500],
 ['rayli','Metro, tren, tramvay',t=>/^(station|halt|tram_stop|subway_entrance)$/.test(t.railway||'')||t.public_transport=='station',5000],
 ['park','Park',t=>t.leisure=='park'||t.leisure=='playground',1500],
 ['ibadet','İbadethane',t=>t.amenity=='place_of_worship',1500]
];
function sorgu(lat,lng){
 const a=r=>'(around:'+r+','+lat.toFixed(6)+','+lng.toFixed(6)+')';
 return '[out:json][timeout:45];('+
  'nwr'+a(4000)+'[amenity=hospital];nwr'+a(2500)+'[amenity~"^(clinic|doctors)$"];nwr'+a(1500)+'[amenity=pharmacy];'+
  'nwr'+a(2500)+'[amenity~"^(school|kindergarten)$"];nwr'+a(5000)+'[amenity~"^(university|college)$"];'+
  'nwr'+a(1500)+'[shop~"^(supermarket|convenience)$"];nwr'+a(5000)+'[shop=mall];node'+a(1500)+'[highway=bus_stop];'+
  'nwr'+a(5000)+'[railway~"^(station|halt|tram_stop|subway_entrance)$"];nwr'+a(1500)+'[leisure~"^(park|playground)$"];nwr'+a(1500)+'[amenity=place_of_worship];'+
  'nwr'+a(3000)+'[landuse=construction];nwr'+a(3000)+'[building=construction];way'+a(3000)+'[highway=construction];way'+a(4000)+'[railway=construction];'+
  'way'+a(150)+'[waterway~"^(river|stream|canal|ditch|drain)$"];way'+a(120)+'[power=line];way'+a(120)+'[railway~"^(rail|light_rail|subway|tram)$"];'+
  'nwr'+a(300)+'[landuse=forest];nwr'+a(300)+'[natural=wood];way'+a(400)+'[natural=coastline];nwr'+a(6000)+'[aeroway=aerodrome];'+
  'nwr'+a(400)+'[boundary=protected_area];nwr'+a(250)+'[historic];nwr'+a(1000)+'[landuse=military];nwr'+a(400)+'[landuse=cemetery];nwr'+a(400)+'[landuse=industrial];'+
  'way'+a(40)+'[highway];'+
  ')->.a;node.a;out tags;way.a;out tags geom;rel.a;out tags center;';
}
async function osm(q){
 if(A.sunucu&&A.sunucu.osm)return A.sunucu.osm(q);
 let son='';for(const u of [AYAR.OVERPASS,'https://overpass.private.coffee/api/interpreter']){
  try{const r=await fetch(u,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'Content-Type':'application/x-www-form-urlencoded'}});if(r.ok)return await r.json();son='HTTP '+r.status}catch(e){son=e.message}}
 throw Error('OpenStreetMap servisine ulaşılamadı ('+son+')');
}
// OSM öğesini turf geometrisine çevir
function geom(e){
 if(e.type=='node')return T.point([e.lon,e.lat]);
 if(e.type=='relation')return e.center?T.point([e.center.lon,e.center.lat]):null;
 const g=(e.geometry||[]).map(p=>[p.lon,p.lat]);if(g.length<2)return null;
 const kapali=g.length>3&&g[0][0]==g[g.length-1][0]&&g[0][1]==g[g.length-1][1]&&!e.tags.highway&&!e.tags.waterway&&!e.tags.power&&!e.tags.railway&&e.tags.natural!='coastline';
 return kapali?T.polygon([g]):T.lineString(g);
}
// parsel ile öğe arası en kısa mesafe (m); öğe parselin içindeyse/kesişiyorsa 0
function mesafe(pg,sinir,g){
 try{
  if(g.geometry.type=='Point'){return T.booleanPointInPolygon(g,pg)?0:T.pointToLineDistance(g,sinir,{units:'meters'})}
  if(T.booleanIntersects(g,pg))return 0;
  const kc=T.coordAll(g),pc=T.coordAll(sinir);const hat=g.geometry.type=='Polygon'?T.polygonToLine(g):g;
  let d=Infinity;const adim=Math.max(1,Math.floor(kc.length/300));
  for(let i=0;i<kc.length;i+=adim)d=Math.min(d,T.pointToLineDistance(T.point(kc[i]),sinir,{units:'meters'}));
  for(const c of pc)d=Math.min(d,T.pointToLineDistance(T.point(c),hat.type=='Feature'?hat:hat.features?hat.features[0]:hat,{units:'meters'}));
  return d;
 }catch(e){return null}
}
const ad=t=>t.name||t['name:tr']||t.operator||t.brand||'';
function cozumle(p,d){
 const pg=p.f.geometry.type=='Polygon'?T.polygon(p.f.geometry.coordinates):T.multiPolygon(p.f.geometry.coordinates),sinir=T.polygonToLine(pg);
 const sinirL=sinir.type=='FeatureCollection'?sinir.features[0]:sinir;
 const el=(d.elements||[]).map(e=>{const g=geom(e);return g?{e,t:e.tags||{},g,d:mesafe(pg,sinirL,g)}:null}).filter(x=>x&&x.d!=null);
 const yakin=(f,r=Infinity)=>el.filter(x=>f(x.t)&&x.d<=r).sort((a,b)=>a.d-b.d);
 const nokta=x=>x.g.geometry.type=='Point'?x.g.geometry.coordinates:T.coordAll(T.centroid(x.g))[0];
 const mesafeler=GRUP.map(([k,baslik,f,r])=>{const l=yakin(f,r);const x=l[0];return {k,baslik,ad:x?ad(x.t):'',d:x?x.d:null,adet:l.length,yer:x?nokta(x):null,r}});
 const projeler=yakin(t=>t.landuse=='construction'||t.building=='construction'||t.highway=='construction'||t.railway=='construction',4000)
  .map(x=>({ad:ad(x.t)||(x.t.highway=='construction'?'Yapım aşamasında yol'+(x.t.construction?' ('+x.t.construction+')':''):x.t.railway=='construction'?'Yapım aşamasında raylı sistem':x.t.building=='construction'?'İnşaat hâlinde bina':'İnşaat alanı'),
   tur:x.t.highway=='construction'?'yol':x.t.railway=='construction'?'raylı':x.t.building=='construction'?'bina':'alan',d:x.d,yer:nokta(x),alan:x.g.geometry.type=='Polygon'?T.area(x.g):null}))
  .filter((x,i,l)=>l.findIndex(y=>y.ad==x.ad&&Math.abs(y.d-x.d)<30)==i).slice(0,15);
 const en=(f,r)=>{const l=yakin(f,r);return l[0]||null};
 const k={
  dere:en(t=>!!t.waterway,150),hat:en(t=>t.power=='line',120),demir:en(t=>/^(rail|light_rail|subway|tram)$/.test(t.railway||''),120),
  orman:en(t=>t.landuse=='forest'||t.natural=='wood',300),kiyi:en(t=>t.natural=='coastline',400),hava:en(t=>t.aeroway=='aerodrome',6000),
  koruma:en(t=>t.boundary=='protected_area',400),tarihi:en(t=>!!t.historic,250),askeri:en(t=>t.landuse=='military',1000),
  mezar:en(t=>t.landuse=='cemetery',400),sanayi:en(t=>t.landuse=='industrial',400),yol:en(t=>!!t.highway&&t.highway!='construction'&&!/^(footway|path|steps|cycleway|track)$/.test(t.highway),40)
 };
 return {mesafeler,projeler,k,riskler:riskler(p,k),zaman:Date.now()};
}
// ---------- kural tabanlı risk listesi ----------
function riskler(p,k){
 const q=p.q||{},R=[],ek=(seviye,tur,baslik,acik)=>R.push({seviye,tur,baslik,acik});
 const nit=String(q.nitelik||'').toLocaleLowerCase('tr');
 if(/tarla|bağ|bahçe|zeytin|mera|çayır|fındık|tarım|sulu|kuru/.test(nit))ek('yuksek','Hukuki','Tarım niteliğinde taşınmaz ('+q.nitelik+')','İmar planı içinde değilse yapılaşma 5403 sayılı Kanun ve tarım dışı kullanım iznine bağlıdır; hisseli satış ve ifraz kısıtları olabilir. Plan içindeyse 3194/18. madde uygulamasında düzenleme ortaklık payı (%45\'e kadar) kesilebilir.');
 else if(/arsa/.test(nit))ek('olumlu','Hukuki','Nitelik: arsa','Tapuda arsa niteliği; yine de imar durum belgesiyle yapılaşma hakkını doğrulayın.');
 else if(/bina|ev|apartman|kargir|yığma|depo|dükkan|fabrika/.test(nit))ek('orta','Hukuki','Üzerinde yapı var ('+q.nitelik+')','Yıkım maliyeti, kiracı/tahliye, kat mülkiyeti ve iskân durumu kontrol edilmeli.');
 if(/kat (mülkiyeti|irtifakı)/i.test(q.zeminKmdurum||''))ek('orta','Hukuki','Kat mülkiyeti / irtifakı kurulu','Satın alınan bir bağımsız bölümdür; arsanın tamamı üzerinde tasarruf için tüm maliklerin onayı gerekir.');
 ek('bilgi','Hukuki','Tapu kaydı ve takyidatlar','Hisse, şerh, ipotek, haciz, intifa ve beyanlar haritada görünmez: e-Devlet "Tapu Bilgilerim" ya da tapu müdürlüğünden güncel tapu kaydı alın.');
 const by=A.imarBeyan&&A.imarBeyan.al(p.id);
 const bel=A.oto&&A.oto.son().imar;
 if(bel&&bel.available&&bel.ozet&&bel.ozet.planYok)ek('yuksek','Hukuki','1/1000 uygulama imar planı yok','Belediye e-İmar: parsel uygulama imar planı dışında. Yapılaşma ancak plan yapılırsa ya da plan dışı alan mevzuatına (tarım/köy yerleşik alan) göre mümkündür; ifraz ve yapı ruhsatı kısıtlıdır.');
 if(!by&&bel&&bel.available)ek('orta','Hukuki','Belediye planı alındı, emsal doğrulanmadı','Belediye kent bilgi sisteminde: '+[bel.ozet.fonksiyon,bel.ozet.kat&&bel.ozet.kat+' kat'].filter(Boolean).join(', ')+'. Emsal ve plan notları için imar durum belgesini alın.');
 else if(!by)ek('yuksek','Hukuki','İmar durumu doğrulanmadı','Yapılaşma değerleri varsayımdır. Belediyeden imar durum belgesi ve plan notlarını alıp İmar bölümüne girin.');
 else if(by.kaynak==='belediye')ek('olumlu','Hukuki','İmar belediye sisteminden alındı','Değerler belediyenin açık kent bilgi sisteminden; resmî işlem için imar durum belgesi alın.');
 if(k.kiyi)ek(k.kiyi.d<=100?'yuksek':'orta','Hukuki','Kıyıya '+m(k.kiyi.d),'Kıyı Kanunu: kıyı kenar çizgisinden itibaren en az 100 m sahil şeridinde yapılaşma kısıtlıdır.');
 if(k.orman)ek(k.orman.d==0?'yuksek':'orta','Hukuki',k.orman.d==0?'Orman / ağaçlık alanla kesişiyor':'Orman / ağaçlık alana '+m(k.orman.d),'6831 sayılı Orman Kanunu: orman sınırı içi yapılaşmaya kapalıdır; orman kadastro haritasından ve OGM\'den sınırı doğrulayın.');
 if(k.koruma)ek('yuksek','Hukuki','Koruma alanına '+m(k.koruma.d)+(ad(k.koruma.t)?' ('+ad(k.koruma.t)+')':''),'Doğal/arkeolojik sit veya koruma alanı içinde Koruma Bölge Kurulu kararı gerekir.');
 if(k.tarihi)ek('orta','Hukuki','Tarihî öğeye '+m(k.tarihi.d)+(ad(k.tarihi.t)?' ('+ad(k.tarihi.t)+')':''),'Tescilli yapı/eser yakınında koruma alanı ve kurul izni gerekebilir.');
 if(k.askeri)ek(k.askeri.d<=400?'yuksek':'orta','Hukuki','Askerî alana '+m(k.askeri.d),'Askerî yasak/güvenlik bölgesinde yapı ve satış izni gerekebilir.');
 if(k.hava)ek(k.hava.d<=3000?'orta':'bilgi','Teknik','Havalimanına '+m(k.hava.d)+(ad(k.hava.t)?' ('+ad(k.hava.t)+')':''),'Mania (yükseklik) kısıtı olabilir: SHGM / DHMİ görüşü ile azami bina yüksekliğini doğrulayın; uçuş gürültüsü.');
 if(k.dere)ek(k.dere.d<=20?'yuksek':'orta','Teknik','Dere / su yoluna '+m(k.dere.d)+(ad(k.dere.t)?' ('+ad(k.dere.t)+')':''),'Taşkın riski ve dere koruma bandı (DSİ görüşü) yapılaşmayı kısıtlayabilir; bodrum katta su yalıtımı maliyeti.');
 if(k.hat)ek(k.hat.d<=30?'yuksek':'orta','Teknik','Enerji nakil hattına '+m(k.hat.d),'Yüksek gerilim hattı irtifak koridorunda yapı yasağı; TEİAŞ/dağıtım şirketinden güvenlik mesafesini doğrulayın.');
 if(k.demir)ek(k.demir.d<=30?'orta':'bilgi','Teknik','Demiryoluna '+m(k.demir.d),'Gürültü, titreşim ve demiryolu koruma bandı.');
 if(!k.yol)ek('orta','Teknik','Bitişik yol görünmüyor','OpenStreetMap\'te parsele 40 m içinde araç yolu yok. İmar yoluna cephesi olmayan parsele ruhsat verilmez; kadastral ve imar yolunu doğrulayın.');
 else if(k.yol.d>3)ek('bilgi','Teknik','En yakın yol '+m(k.yol.d),'Parselin yola doğrudan cephesi olup olmadığını imar planında kontrol edin.');
 else ek('olumlu','Teknik','Yola cepheli'+(ad(k.yol.t)?' ('+ad(k.yol.t)+')':''),'Parsel sınırı bir araç yoluna bitişik görünüyor (OSM).');
 if(p.tk&&p.alan&&Math.abs(p.alan-p.tk)/p.tk>.03)ek('orta','Teknik','Alan farkı %'+(Math.abs(p.alan-p.tk)/p.tk*100).toFixed(1),'Haritadan hesaplanan alan ('+Math.round(p.alan)+' m²) tapudakinden ('+Math.round(p.tk)+' m²) farklı: aplikasyon ölçüsü yaptırın.');
 if(p.kot){if(p.kot.egim>30)ek('yuksek','Teknik','Eğim %'+p.kot.egim.toFixed(0),'Çok eğimli arazi: istinat duvarı, hafriyat ve kademeli temel maliyeti yüksek.');else if(p.kot.egim>15)ek('orta','Teknik','Eğim %'+p.kot.egim.toFixed(0),'Eğimli arazi: ek hafriyat/istinat maliyeti ve bodrum kotu değerlendirmesi.');}
 else ek('bilgi','Teknik','Kot ve eğim hesaplanmadı','Parsel kartında "Kot ve eğim" düğmesine basın.');
 if(k.sanayi)ek('bilgi','Çevresel','Sanayi alanına '+m(k.sanayi.d),'Konut değerini ve yaşam kalitesini etkileyebilir (gürültü, koku, trafik).');
 if(k.mezar)ek('bilgi','Çevresel','Mezarlığa '+m(k.mezar.d),'Konut talebini etkileyebilir.');
 const ys=A.yapi&&A.yapi.sonuc&&A.yapi.sonuc.id==p.id?A.yapi.sonuc:null;
 if(ys)(ys.uyarilar||[]).forEach(u=>{const t=String(u&&u.m||u).replace(/<[^>]+>/g,'');ek(u&&u.k=='uyari'?'orta':'bilgi','Teknik','Yapılaşma hesabı',t)});
 ek('bilgi','Teknik','Deprem ve zemin','Zemin etüdü zorunludur. AFAD Türkiye Deprem Tehlike Haritası ve MTA diri fay haritasından parselin konumunu kontrol edin.');
 const sira={yuksek:0,orta:1,bilgi:2,olumlu:3};return R.sort((a,b)=>sira[a.seviye]-sira[b.seviye]);
}
// ---------- harita ----------
function ciz(){
 st.katman.clearLayers();const v=st.veri;if(!v)return;
 v.mesafeler.filter(x=>x.yer).forEach(x=>L.marker([x.yer[1],x.yer[0]],{icon:L.divIcon({className:'cv-et',html:x.baslik.split(' ')[0]+' · '+m(x.d),iconSize:null})}).bindTooltip(esc(x.baslik+(x.ad?': '+x.ad:''))).addTo(st.katman));
 v.projeler.forEach(x=>L.marker([x.yer[1],x.yer[0]],{icon:L.divIcon({className:'cv-et proje',html:'🏗 '+esc(x.ad.slice(0,24)),iconSize:null})}).bindTooltip(esc(x.ad)+' · '+m(x.d)).addTo(st.katman));
 st.katman.addTo(map);
}
// ---------- panel ----------
const RENK={yuksek:'#b5174f',orta:'#c58b1b',bilgi:'#566360',olumlu:'#2e7d46'},SEV={yuksek:'Yüksek',orta:'Orta',bilgi:'Kontrol',olumlu:'Olumlu'};
A.PNL.cevre=el=>{
 const p=A.sonParsel();if(!p){el.innerHTML='<div class=not>Önce haritada bir parsele tıklayın.</div>';return}
 if(st.pid!=p.id){st.veri=null;st.katman.clearLayers()}
 const v=st.veri;
 // sekme açıldığında veri yoksa kendiliğinden taranır (ek tıklama gerekmez)
 const kendi=!v&&!st.yukleniyor&&!(st.hataPid==p.id&&Date.now()-st.hataZaman<15000);
 let s='<div class=not><b>'+esc(p.baslik)+'</b> · OpenStreetMap verisi, kuş uçuşu mesafe. OSM eksik olabilir; önemli kararlar için yerinde kontrol edin.</div>'+
  '<button class="dgm tam" id=cv_tara>'+(v?'Yeniden tara':'Çevreyi tara')+'</button><div id=cv_d class=not>'+(st.hata?esc(st.hata):'')+'</div>';
 if(v){
  const say=t=>v.riskler.filter(r=>r.seviye==t).length;
  s+='<h3>Risk kontrolleri</h3><div class=cv-oz>'+['yuksek','orta','bilgi','olumlu'].map(t=>'<span style="background:'+RENK[t]+'">'+SEV[t]+' '+say(t)+'</span>').join('')+'</div>'+
   '<ul class=cv-risk>'+v.riskler.map(r=>'<li style="border-color:'+RENK[r.seviye]+'"><b>'+esc(r.baslik)+'</b> <small>'+r.tur+' · '+SEV[r.seviye]+'</small>'+(r.acik?'<div>'+esc(r.acik)+'</div>':'')+'</li>').join('')+'</ul>'+
   '<div class=not><a target=_blank rel=noopener href="https://tdth.afad.gov.tr">AFAD deprem tehlike haritası</a> · <a target=_blank rel=noopener href="https://www.mta.gov.tr/v3.0/hizmetler/yenilenmis-diri-fay-haritalari">MTA diri fay haritası</a> · <a target=_blank rel=noopener href="https://www.turkiye.gov.tr/tapu-bilgileri-sorgulama">e-Devlet tapu bilgileri</a></div>';
  if(v.yedek)s+='<div class=uyari-k>Mesafeler yedek kaynaktan ('+esc(v.yedek)+').</div>';
 s+='<h3>Mesafeler</h3><table class="k cv-t"><tr><th>En yakın</th><th>Mesafe</th><th>Yürüme</th></tr>'+v.mesafeler.map(x=>'<tr><td>'+x.baslik+(x.ad?'<small>'+esc(x.ad)+'</small>':'')+'</td><td>'+(x.d==null?'<span class=not>'+m(x.r)+' içinde yok</span>':m(x.d))+'</td><td>'+(x.d==null?'':yuru(x.d))+'</td></tr>').join('')+'</table>';
  s+='<h3>Çevredeki projeler</h3>'+(v.projeler.length?'<ul class=liste>'+v.projeler.map(x=>'<li style="cursor:default"><div style="flex:1"><b>'+esc(x.ad)+'</b><small>'+(x.tur=='alan'&&x.alan?Math.round(x.alan).toLocaleString('tr')+' m² inşaat alanı':x.tur)+'</small></div><span class=not>'+m(x.d)+'</span></li>').join('')+'</ul>':'<div class=not>OSM\'de 4 km içinde işaretli inşaat yok.</div>')+
   '<div class=not>Büyük kamu yatırımları (metro, yol, kentsel dönüşüm) için belediye meclis kararları ve <a target=_blank rel=noopener href="https://e-plan.gov.tr">e-Plan</a> plan değişikliklerine de bakın.</div>'+
   '<label style="display:flex;gap:8px;margin-top:10px;align-items:center"><input type=checkbox id=cv_har '+(map.hasLayer(st.katman)?'checked':'')+'> Haritada göster</label>';
 }
 el.innerHTML=s;
 $('cv_tara').onclick=async()=>{const b=$('cv_tara');b.disabled=true;$('cv_d').textContent='OpenStreetMap sorgulanıyor (10–30 sn)…';
  st.yukleniyor=true;
  try{let v;try{v=cozumle(p,await osm(sorgu(p.lat,p.lng)))}catch(e1){$('cv_d').textContent='Overpass yanıt vermedi, yedek kaynak deneniyor…';v=await yedekOzet(p)}st.veri=v;st.pid=p.id;st.hata=null;ciz();if(b.isConnected)A.PNL.cevre(el)}
  catch(e){st.hata='Çevre verisi alınamadı: '+e.message;st.hataPid=p.id;st.hataZaman=Date.now();if(b.isConnected){$('cv_d').textContent=st.hata;b.disabled=false}}
  finally{st.yukleniyor=false}};
 if(v)$('cv_har').onchange=e=>e.target.checked?ciz():st.katman.remove();
 if(kendi)setTimeout(()=>{const b=$('cv_tara');if(b&&!b.disabled)b.click()},50);
};
A.parselDinle&&A.parselDinle(p=>{if(!p||p.id!=st.pid)st.katman.clearLayers()});
// otomatik tarama için: paneli açmadan çevreyi tara
// Overpass çökerse sunucunun yedek özeti (Nominatim) ile mesafeler doldurulur; kısıt katmanları o zaman eksik kalır
async function yedekOzet(p){
 const r=await fetch('api/cevre/ozet?lat='+p.lat.toFixed(6)+'&lng='+p.lng.toFixed(6),{credentials:'same-origin'});const o=await r.json().catch(()=>({}));
 if(!r.ok||!o.available)throw Error(o.reason||o.error||'çevre verisi alınamadı');
 return sunucuOzeti(p,o);
}
function sunucuOzeti(p,o){
 const ad2k={'Hastane':'hastane','Sağlık ocağı / klinik':'saglik','Eczane':'eczane','Anaokulu':'anaokul','Okul':'okul','Üniversite':'uni','Market':'market','Alışveriş merkezi':'avm','Otobüs durağı':'durak','Metro / tren / tramvay':'rayli','Park':'park','İbadethane':'ibadet'};
 const mesafeler=GRUP.map(([k,baslik,,r])=>{const kay=Object.entries(o.mesafeler_m||{}).find(([b])=>ad2k[b]===k);const x=kay&&kay[1];return {k,baslik,ad:x&&x.ad||'',d:x?x.m:null,adet:x?1:0,yer:null,r}});
 const bos={dere:null,hat:null,demir:null,orman:null,kiyi:null,hava:null,koruma:null,tarihi:null,askeri:null,mezar:null,sanayi:null,yol:{d:0,t:{}}};
 const v={mesafeler,projeler:[],k:bos,riskler:riskler(p,bos).filter(r=>!/Yola cepheli|En yakın yol/.test(r.baslik)),zaman:Date.now(),yedek:o.kaynak};
 v.riskler.push({seviye:'bilgi',tur:'Teknik',baslik:'Kısıt katmanları alınamadı',acik:'OpenStreetMap Overpass servisi şu an yanıt vermiyor; dere, enerji hattı, orman gibi yakın kısıtlar daha sonra yeniden taranmalı.'});
 return v;
}
// analiz sunucusu çevreyi kendisi bulduysa (tarayıcı taraması bitmemişken) panel ve kartlar da onu kullanır
A.cevreSunucudan=o=>{const p=A.sonParsel&&A.sonParsel();if(!p||!o||!o.mesafeler_m||(st.pid==p.id&&st.veri))return;
 try{st.veri=sunucuOzeti(p,o);st.pid=p.id;st.hata=null;if($('ai_ozet')&&A.analizOzet)A.analizOzet($('ai_ozet'))}catch(e){}};
A.cevreTara=async p=>{if(st.pid==p.id&&st.veri)return st.veri;let v;try{v=cozumle(p,await osm(sorgu(p.lat,p.lng)))}catch(e){v=await yedekOzet(p)}st.veri=v;st.pid=p.id;return st.veri};
A.cevreRaporHtml=p=>{
 const v=A.cevre.son();if(!v)return '';
 return '<h2>Risk kontrolleri</h2><table>'+v.riskler.map(r=>'<tr><td style="color:'+RENK[r.seviye]+';white-space:nowrap"><b>'+SEV[r.seviye]+'</b></td><td><b>'+esc(r.baslik)+'</b>'+(r.acik?'<br><small>'+esc(r.acik)+'</small>':'')+'</td></tr>').join('')+'</table>'+
  '<h2>Mesafeler (kuş uçuşu)</h2><table>'+v.mesafeler.map(x=>'<tr><td>'+x.baslik+'</td><td>'+(x.d==null?m(x.r)+' içinde yok':m(x.d)+(x.ad?' · '+esc(x.ad):''))+'</td></tr>').join('')+'</table>'+
  (v.projeler.length?'<h2>Çevredeki projeler</h2><table>'+v.projeler.map(x=>'<tr><td>'+esc(x.ad)+'</td><td>'+m(x.d)+'</td></tr>').join('')+'</table>':'');
};
A.cevreAiBaglam=p=>{const v=A.cevre.son();if(!v)return null;
 return {mesafeler_m:Object.fromEntries(v.mesafeler.map(x=>[x.baslik,x.d==null?null:Math.round(x.d)])),projeler:v.projeler.slice(0,6).map(x=>x.ad+' ('+Math.round(x.d)+' m)'),riskler:v.riskler.filter(r=>r.seviye!='olumlu').map(r=>r.seviye+': '+r.baslik)}};
})();
