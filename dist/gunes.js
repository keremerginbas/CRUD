/* Güneş ve gölge: SunCalc ile güneş yüksekliği/azimutu, aralıklı saatlerde önerilen yapının ve komşu binaların
   gölgesi (düz zemin varsayımı), parselin gölgede kalan oranı. Ortak nesne: window.A.gunes */
(function(){
const A=window.A,$=A.$,esc=A.esc,map=A.map,T=window.turf,S=window.SunCalc;
const YON=['K','KKD','KD','DKD','D','DGD','GD','GGD','G','GGB','GB','BGB','B','BKB','KB','KKB'];
const yonAd=az=>YON[Math.round(az/22.5)%16];
const G=A.gunes={tarih:new Date(),adim:2,komsu:true};
const halka=f=>{const g=f.geometry;if(g.type=='Polygon')return g.coordinates[0];let b=null,ba=0;g.coordinates.forEach(p=>{const a=T.area(T.polygon([p[0]]));if(a>ba){ba=a;b=p[0]}});return b};
const kapat=r=>r.length&&(r[0][0]!=r[r.length-1][0]||r[0][1]!=r[r.length-1][1])?[...r,r[0]]:r;
// güneş konumu: yükseklik (derece), pusula azimutu (0 kuzey, 90 doğu)
G.konum=(d,lat,lng)=>{const p=S.getPosition(d,lat,lng);return{alt:p.altitude*180/Math.PI,az:((p.azimuth*180/Math.PI)+180+360)%360,altRad:p.altitude,azRad:p.azimuth}};
G.zamanlar=(d,lat,lng)=>S.getTimes(d,lat,lng);
// Türkiye saati: 2016'dan beri sabit UTC+3 (yaz saati yok). Tarayıcı hangi dilimde olursa olsun TR saati gösterilir.
const TZ=3;
const trSaatOndalik=d=>((d.getTime()/36e5+TZ)%24+24)%24;            // günün saati (ondalık)
const trTarih=d=>{const u=new Date(d.getTime()+TZ*36e5);return[u.getUTCFullYear(),u.getUTCMonth(),u.getUTCDate()]};
const trYap=(d,h)=>{const [y,m,g]=trTarih(d);return new Date(Date.UTC(y,m,g,0,0,0)+(h-TZ)*36e5)}; // o günün TR saati h olan an
const saat=d=>{const h=trSaatOndalik(d);return String(Math.floor(h)).padStart(2,'0')+':'+String(Math.round((h%1)*60)%60).padStart(2,'0')};
G.saatYaz=saat;G.trSaat=trSaatOndalik;G.trYap=trYap;G.trTarih=trTarih;
// saat listesi: gün doğumu ile batımı arasında adım saatte
G.saatler=(d,lat,lng,adim)=>{const z=S.getTimes(trYap(d,12),lat,lng);const out=[];const bas=Math.ceil(trSaatOndalik(z.sunrise)),son=Math.floor(trSaatOndalik(z.sunset));
 for(let h=bas;h<=son;h+=adim||1)out.push(trYap(d,h));return out};
// bir prizmanın (halka lng/lat, yükseklik h) düz zemindeki gölgesi; güneş ufkun altındaysa null
G.golge=(ring,h,d,lat,lng)=>{
 const k=G.konum(d,lat,lng);if(k.alt<=0.5)return null;
 const L=Math.min(h/Math.tan(k.altRad),2000);
 const yon=(k.az+180)%360; // gölge güneşin ters yönüne düşer
 const P=T.polygon([kapat(ring)]);
 const P2=T.transformTranslate(P,L,yon,{units:'meters'});
 const parcalar=[P,P2];const r=kapat(ring),r2=kapat(P2.geometry.coordinates[0]);
 for(let i=0;i<r.length-1;i++){try{parcalar.push(T.polygon([[r[i],r[i+1],r2[i+1],r2[i],r[i]]]))}catch(e){}}
 let u=null;try{u=T.union(T.featureCollection(parcalar))}catch(e){try{u=T.convex(T.featureCollection([P,P2]))}catch(e2){u=P2}}
 if(u&&u.geometry.type=='MultiPolygon'){try{u=T.convex(T.featureCollection([P,P2]))}catch(e){}}
 return{f:u,L,k};
};
// ---------- harita katmanı ----------
const gl=L.layerGroup().addTo(map);
G.temizle=()=>gl.clearLayers();
A.parselDinle(p=>{if(!p)G.temizle()});
function kutle(p){const s=A.yapi&&A.yapi.sonuc&&A.yapi.sonuc.id==p.id?A.yapi.sonuc:null;
 if(s&&s.oturumRing)return{ring:s.oturumRing,h:s.h,ad:'önerilen yapı ('+s.kat+' kat, '+s.h.toFixed(1)+' m)'};
 return{ring:halka(p.f),h:6.5,ad:'parsel kütlesi (2 kat, 6.5 m varsayımı)'}}
function komsular(p){const o=A.yapi&&A.yapi.osmId==p.id?A.yapi.osm:null;if(!o)return[];const s=A.yapi.sonuc;const ic=new Set(((s&&s.cevre)?s.cevre.icinde:[]).map(b=>b.id));return o.binalar.filter(b=>!ic.has(b.id))}
// bir saat için hesap: kütle gölgesi, komşu gölgeleri ve parselde gölge oranı
G.hesapla=(p,d)=>{
 const km=kutle(p),k=G.konum(d,p.lat,p.lng);
 const r={d,k,kutle:null,komsu:[],oran:0,L:0};
 if(k.alt<=0.5)return r;
 const g=G.golge(km.ring,km.h,d,p.lat,p.lng);if(g){r.kutle=g.f;r.L=g.L}
 if(G.komsu){const P=T.polygon([kapat(halka(p.f))]);const bb=T.bbox(T.buffer(P,250,{units:'meters'}));let top=0;const parc=[];
  for(const b of komsular(p)){const c=T.centroid(T.polygon([kapat(b.ring)])).geometry.coordinates;if(c[0]<bb[0]||c[0]>bb[2]||c[1]<bb[1]||c[1]>bb[3])continue;
   const gg=G.golge(b.ring,b.h,d,p.lat,p.lng);if(!gg)continue;let kes=null;try{kes=T.intersect(T.featureCollection([P,gg.f]))}catch(e){}
   if(kes&&T.area(kes)>0.5){r.komsu.push(gg.f);parc.push(kes)}}
  if(parc.length){let u=null;try{u=parc.length>1?T.union(T.featureCollection(parc)):parc[0]}catch(e){}
   top=u?T.area(u):parc.reduce((s,f)=>s+T.area(f),0);r.oran=Math.min(1,top/T.area(P))}}
 return r;
};
G.ciz=(p,d,vurgu)=>{
 const r=G.hesapla(p,d);const op=vurgu?.6:.16;
 if(r.kutle)L.geoJSON(r.kutle,{style:{color:'#0b1a3a',weight:vurgu?2:.5,fillColor:'#0b1a3a',fillOpacity:op}}).addTo(gl);
 r.komsu.forEach(f=>L.geoJSON(f,{style:{color:'#3b2a6b',weight:vurgu?1:.5,fillColor:'#3b2a6b',fillOpacity:op*.85}}).addTo(gl));
 if(vurgu&&r.k.alt>0){const uc=T.destination(T.point([p.lng,p.lat]),Math.max(30,Math.min(80,r.L)),r.k.az,{units:'meters'}).geometry.coordinates;
  L.polyline([[p.lat,p.lng],[uc[1],uc[0]]],{color:'#ffb020',weight:5,opacity:.95}).addTo(gl);L.circleMarker([uc[1],uc[0]],{radius:11,color:'#fff',weight:2,fillColor:'#ffb020',fillOpacity:1}).addTo(gl);
  L.marker([uc[1],uc[0]],{icon:L.divIcon({className:'ml gs',html:'☀ '+saat(d)+' · '+r.k.alt.toFixed(0)+'°',iconSize:null}),interactive:false}).addTo(gl)}
 return r;
};
// ---------- panel ----------
A.PNL.gunes=el=>{
 const p=A.sonParsel();
 if(!p){el.innerHTML='<div class=not>Haritada bir parsele tıklayın. Seçilen tarih için güneşin saat saat yüksekliği ve yönü, önerilen yapının ve komşu binaların düşürdüğü gölge ile parselin gölgede kalan oranı burada listelenir; 3B görünümde aynı saatler canlı izlenir.</div>';return}
 const t=G.tarih,iso=d=>{const [y,m,g]=trTarih(d);return y+'-'+String(m+1).padStart(2,'0')+'-'+String(g).padStart(2,'0')};
 el.innerHTML='<div class=not>'+esc(p.baslik)+' · '+p.lat.toFixed(5)+', '+p.lng.toFixed(5)+'</div>'+
 '<div class=sat><div><label class=e>Tarih</label><input type=date id=g_tarih value="'+iso(t)+'"></div><div><label class=e>Aralık</label><select id=g_adim><option value=0.5'+(G.adim==.5?' selected':'')+'>30 dakika</option><option value=1'+(G.adim==1?' selected':'')+'>1 saat</option><option value=2'+(G.adim==2?' selected':'')+'>2 saat</option></select></div></div>'+
 '<div class=yillar id=g_hizli><button data-d="12-21">21 Aralık (en kısa gün)</button><button data-d="03-21">21 Mart</button><button data-d="06-21">21 Haziran (en uzun)</button><button data-d="09-23">23 Eylül</button><button data-d="bugun">Bugün</button></div>'+
 '<label class=e><input type=checkbox id=g_komsu '+(G.komsu?'checked':'')+' style="width:auto;margin-right:6px">Komşu binaların gölgesini hesapla (OSM)</label>'+
 '<div id=g_kart></div><div id=g_serit></div>'+
 '<div class=dg style="display:flex;gap:5px;flex-wrap:wrap;margin:8px 0"><button class="dgm kucuk" id=g_oynat>▶ Günü oynat</button><button class="dgm kucuk ikinci" id=g_mevsim>Kış / yaz karşılaştır</button></div><div id=g_mevsim_s></div>'+
 '<div id=g_zaman class=not style="margin-top:6px"></div>'+
 '<details class=g-ay><summary>Saat saat ayrıntı tablosu</summary><div id=g_tablo></div></details>'+
 '<div class=dg style="display:flex;gap:5px;flex-wrap:wrap;margin-top:10px"><button class="dgm kucuk" id=g_hepsi>Tüm gölgeleri çiz</button><button class="dgm kucuk ikinci" id=g_sil>Temizle</button><button class="dgm kucuk ikinci" id=g_3b>3B\'de izle</button></div>'+
 '<div id=g_ozet class=not style="margin-top:10px"></div>'+
 '<div class=not style="margin-top:12px">Gölgeler düz zemin ve dikey cepheler varsayımıyla hesaplanır; arazi eğimi ve ağaçlar dikkate alınmaz. Komşu bina yükseklikleri OSM\'de yoksa kat sayısından ya da tipik değerden türetilir.</div>';
 const yaz=()=>{
  const d=G.tarih,z=S.getTimes(trYap(d,12),p.lat,p.lng),km=kutle(p);
  $('g_zaman').innerHTML='Gün doğumu <b>'+saat(z.sunrise)+'</b> · öğle <b>'+saat(z.solarNoon)+'</b> (yükseklik '+G.konum(z.solarNoon,p.lat,p.lng).alt.toFixed(0)+'°) · batış <b>'+saat(z.sunset)+'</b> · gün uzunluğu '+((z.sunset-z.sunrise)/36e5).toFixed(1)+' sa<br><span class=not>Gölge kaynağı: '+esc(km.ad)+'</span>';
  const sa=G.saatler(d,p.lat,p.lng,G.adim);const sat=[];let topOran=0;
  const rows=sa.map(t=>{const r=G.hesapla(p,t);topOran+=r.oran;sat.push(r);return'<tr data-t="'+t.getTime()+'"><td>'+saat(t)+'</td><td>'+r.k.alt.toFixed(0)+'°</td><td>'+r.k.az.toFixed(0)+'° '+yonAd(r.k.az)+'</td><td>'+(r.L?r.L.toFixed(1)+' m':'-')+'</td><td>'+(G.komsu?(r.oran*100).toFixed(0)+'%':'-')+'</td></tr>'});
  $('g_tablo').innerHTML='<table class="k gt"><tr><th>Saat</th><th>Yüks.</th><th>Yön</th><th>Gölge</th><th title="Parselin komşu gölgesinde kalan oranı">Gölgede</th></tr>'+rows.join('')+'</table><div class=not style="margin-top:4px">Satıra tıklayın: o saatin gölgesi ve güneş yönü haritaya çizilir.</div>';
  const ort=sa.length?topOran/sa.length:0;
  // güneşlenme süresi: güneş ufkun üstündeyken parselin gölgede olmayan payı
  const gun=(z.sunset-z.sunrise)/36e5,gunduz=sat.filter(r=>r.k.alt>0),gunesSaat=gunduz.length?gun*gunduz.reduce((t,r)=>t+(G.komsu?1-r.oran:1),0)/gunduz.length:0;
  const not=gunesSaat>=Math.min(6,gun*.75)?['İyi','var(--ok)']:gunesSaat>=Math.min(3.5,gun*.45)?['Orta','#c58b1b']:['Zayıf','var(--hata)'];
  $('g_kart').innerHTML='<div class=gk style="--gk:'+not[1]+'"><div class=gk-i>☀</div><div><div class=gk-b>'+new Date(d).toLocaleDateString('tr',{day:'numeric',month:'long'})+' · doğrudan güneş</div><div class=gk-d>≈ '+gunesSaat.toFixed(1)+' saat <span>'+not[0]+'</span></div><div class=gk-a>Gün uzunluğu '+gun.toFixed(1)+' sa · öğlen güneş '+G.konum(z.solarNoon,p.lat,p.lng).alt.toFixed(0)+'° yükseklikte'+(G.komsu?'':' · komşu gölgesi hesaba katılmadı')+'</div></div></div>';
  // renkli gün şeridi: sarı = güneşte, lacivert = gölgede (komşu binalar)
  $('g_serit').innerHTML='<div class=gs-serit>'+sat.map(r=>{const g=r.k.alt>0?(G.komsu?1-r.oran:1):0,ren=r.k.alt<=0?'#2a3550':'color-mix(in srgb,#ffb020 '+Math.round(g*100)+'%,#1d2b53)';
   return '<button data-t="'+r.d.getTime()+'" style="background:'+ren+';height:'+(18+Math.max(0,r.k.alt)*0.9)+'px" title="'+saat(r.d)+' · güneş '+r.k.alt.toFixed(0)+'° · '+(r.k.alt>0?Math.round(g*100)+'% güneşte':'gece')+'"></button>'}).join('')+'</div><div class=gs-etiket><span>'+saat(sat[0]?sat[0].d:z.sunrise)+'</span><span>☀ güneşte · ■ gölgede</span><span>'+saat(sat.length?sat[sat.length-1].d:z.sunset)+'</span></div>';
  el.querySelectorAll('.gs-serit button').forEach(b=>b.onclick=()=>{gl.clearLayers();el.querySelectorAll('.gs-serit .on').forEach(x=>x.classList.remove('on'));b.classList.add('on');G.ciz(p,new Date(+b.dataset.t),true)});
  // açılışta şimdiki (ya da öğlen) saatin gölgesi çizilir
  if(!gl.getLayers().length){const simdi=Date.now(),hedef=sat.filter(r=>r.k.alt>0).reduce((a,r)=>Math.abs(r.d-simdi)<Math.abs(a.d-simdi)?r:a,sat.find(r=>r.k.alt>0)||sat[0]);if(hedef){G.ciz(p,hedef.d,true);const bb=el.querySelector('.gs-serit button[data-t="'+hedef.d.getTime()+'"]');if(bb)bb.classList.add('on')}}
  $('g_ozet').innerHTML=G.komsu?'Gün boyunca parselin ortalama <b>%'+(ort*100).toFixed(0)+'</b>\'i komşu gölgesinde'+(ort<.1?' — iyi güneşlenme.':ort<.3?' — orta.':' — gölgeli parsel.')+(sat.length?' En gölgeli saat '+saat(sat.reduce((a,b)=>b.oran>a.oran?b:a).d)+'.':''):'';
  el.querySelectorAll('tr[data-t]').forEach(tr=>tr.onclick=()=>{gl.clearLayers();el.querySelectorAll('tr.on').forEach(x=>x.classList.remove('on'));tr.classList.add('on');G.ciz(p,new Date(+tr.dataset.t),true)});
 };
 $('g_tarih').onchange=()=>{const v=$('g_tarih').value;if(v){G.tarih=new Date(v+'T12:00:00+03:00');yaz()}};
 $('g_adim').onchange=()=>{G.adim=+$('g_adim').value;yaz()};
 $('g_komsu').onchange=()=>{G.komsu=$('g_komsu').checked;yaz()};
 el.querySelectorAll('#g_hizli button').forEach(b=>b.onclick=()=>{const y=new Date().getFullYear();G.tarih=b.dataset.d=='bugun'?new Date():new Date(y+'-'+b.dataset.d+'T12:00:00+03:00');$('g_tarih').value=iso(G.tarih);yaz()});
 $('g_hepsi').onclick=()=>{gl.clearLayers();G.saatler(G.tarih,p.lat,p.lng,G.adim).forEach(t=>G.ciz(p,t,false))};
 $('g_sil').onclick=()=>gl.clearLayers();
 $('g_3b').onclick=()=>A.ucb&&A.ucb.ac(p,'dis');
 let oyn=null;$('g_oynat').onclick=()=>{if(oyn){clearInterval(oyn);oyn=null;$('g_oynat').textContent='▶ Günü oynat';return}
  const bt=[...el.querySelectorAll('.gs-serit button')].filter(b=>b.title.indexOf('gece')<0);let i=0;$('g_oynat').textContent='❚❚ Durdur';
  oyn=setInterval(()=>{if(!el.isConnected||!bt.length){clearInterval(oyn);oyn=null;return}bt[i%bt.length].click();i++;if(i>=bt.length){clearInterval(oyn);oyn=null;$('g_oynat').textContent='▶ Günü oynat'}},900)};
 $('g_mevsim').onclick=()=>{const y=new Date().getFullYear(),hesap=t=>{const d=new Date(y+'-'+t+'T12:00:00+03:00'),z=S.getTimes(trYap(d,12),p.lat,p.lng);let top=0,n=0;G.saatler(d,p.lat,p.lng,1).forEach(x=>{const r=G.hesapla(p,x);if(r.k.alt>0){top+=G.komsu?1-r.oran:1;n++}});const gun=(z.sunset-z.sunrise)/36e5;return{gs:n?gun*top/n:0,gun,ogle:G.konum(z.solarNoon,p.lat,p.lng).alt}};
  const k=hesap('12-21'),yz=hesap('06-21');
  $('g_mevsim_s').innerHTML='<div class=g-mevsim><div><b>❄ 21 Aralık</b><span>≈ '+k.gs.toFixed(1)+' sa güneş</span><small>gün '+k.gun.toFixed(1)+' sa · öğlen '+k.ogle.toFixed(0)+'°</small></div><div><b>☀ 21 Haziran</b><span>≈ '+yz.gs.toFixed(1)+' sa güneş</span><small>gün '+yz.gun.toFixed(1)+' sa · öğlen '+yz.ogle.toFixed(0)+'°</small></div></div>'};
 yaz();
 if(A.osmYukle)A.osmYukle(p).then(()=>{if(A.sonParsel()==p){A.yapiHesapla(p,A.yapi.osm);yaz()}}).catch(()=>{});
};
})();
