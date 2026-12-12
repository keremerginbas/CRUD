/* 3B görünüm (three.js): parsel, komşu binalar (OSM), önerilen yapı kütlesi (kat kat), güneş ışığı ve gölge
   (SunCalc), dış / iç / kesit modları ve Google Earth sekmesi. Ortak nesne: window.A.ucb */
import * as THREE from './lib/three.module.js';
import {OrbitControls} from './lib/OrbitControls.js';
const A=window.A,$=A.$,esc=A.esc,T=window.turf,G=A.gunes;
const el=$('ucb'),sahne=$('ucb_sahne'),earthEl=$('ucb_earth');
const st={mod:'dis',p:null,pid:null,kat:0,saat:12,tarih:new Date(),oynat:false,raf:0,gosterKomsu:true,gosterKutle:true};
let renderer,scene,camera,controls,sun,sunMesh,hemi,ground,gParsel,gBina,gKutle,yerel,klip,katlar=[],kutleBilgi=null,resizeObs;
const to3=(x,y,z=0)=>new THREE.Vector3(x,z,-y);
const matBina=new THREE.MeshStandardMaterial({color:0xcdc3b2,roughness:.92});
const matBinaIc=new THREE.MeshStandardMaterial({color:0x8d6e63,roughness:.9,transparent:true,opacity:.7});
const matCatiUydu=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.95});
const halka=f=>{const g=f.geometry;if(g.type=='Polygon')return g.coordinates[0];let b=null,ba=0;g.coordinates.forEach(p=>{const a=T.area(T.polygon([p[0]]));if(a>ba){ba=a;b=p[0]}});return b};
const acik=r=>r.length>1&&r[0][0]==r[r.length-1][0]&&r[0][1]==r[r.length-1][1]?r.slice(0,-1):r;
function sekil(ring){const s=new THREE.Shape();acik(ring).forEach((c,i)=>{const [x,y]=yerel.xy(c[0],c[1]);i?s.lineTo(x,y):s.moveTo(x,y)});s.closePath();return s}
function prizma(ring,h,mat,z0=0,delik){const s=sekil(ring);if(delik)s.holes.push(sekil(delik));const g=new THREE.ExtrudeGeometry(s,{depth:h,bevelEnabled:false});const m=new THREE.Mesh(g,mat);m.rotation.x=-Math.PI/2;m.position.y=z0;m.castShadow=true;m.receiveShadow=true;return m}
function init(){
 if(renderer)return;
 renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.localClippingEnabled=true;
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
 sahne.appendChild(renderer.domElement);
 const ip=document.createElement('div');ip.className='ipucu';ip.id='ucb_ip';sahne.appendChild(ip);
 scene=new THREE.Scene();scene.background=new THREE.Color(0x9fc5e8);scene.fog=new THREE.Fog(0x9fc5e8,500,1500);
 camera=new THREE.PerspectiveCamera(55,1,0.2,4000);
 controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.08;controls.maxPolarAngle=Math.PI/2-.02;
 hemi=new THREE.HemisphereLight(0xdfe9ff,0x6b6a55,.65);scene.add(hemi);
 sun=new THREE.DirectionalLight(0xfff2d6,2.2);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.near=10;sun.shadow.camera.far=1200;sun.shadow.bias=-.0006;sun.shadow.normalBias=.03;
 const sc=sun.shadow.camera;sc.left=-260;sc.right=260;sc.top=260;sc.bottom=-260;scene.add(sun);scene.add(sun.target);
 sunMesh=new THREE.Mesh(new THREE.SphereGeometry(6,16,16),new THREE.MeshBasicMaterial({color:0xffd27a}));scene.add(sunMesh);
 klip=new THREE.Plane(new THREE.Vector3(0,-1,0),1e6);
 resizeObs=new ResizeObserver(()=>boyut());resizeObs.observe(sahne);
}
function boyut(){if(!renderer)return;const w=sahne.clientWidth||1,h=sahne.clientHeight||1;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
// ---------- zemin: Esri uydu karoları dokuya çizilir ----------
// iç halka z19 (~0,23 m/piksel, ~470 m), dış halka z16 (~1,9 km). Çatılar da iç dokudan kaplanır.
const ESRI='https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/';
let zeminTex=null,zeminW=0;
function dokuYap(lat,lng,z,S,renk){
 const n=2**z,px=(lng+180)/360*n*256,py=(1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2*n*256;
 const mpp=156543.03392*Math.cos(lat*Math.PI/180)/n,W=S*mpp;
 const cv=document.createElement('canvas');cv.width=cv.height=S;const cx=cv.getContext('2d');cx.fillStyle=renk;cx.fillRect(0,0,S,S);
 const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=renderer.capabilities.getMaxAnisotropy();
 const x0=px-S/2,y0=py-S/2;
 for(let tx=Math.floor(x0/256);tx<=Math.floor((x0+S-1)/256);tx++)for(let ty=Math.floor(y0/256);ty<=Math.floor((y0+S-1)/256);ty++){
  const img=new Image();img.crossOrigin='anonymous';
  img.onload=()=>{cx.drawImage(img,tx*256-x0,ty*256-y0);tex.needsUpdate=true};img.onerror=()=>{};
  img.src=ESRI+z+'/'+ty+'/'+tx}
 return {tex,W};
}
function zemin(p){
 if(ground){scene.remove(ground);ground.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material&&o.material.map)o.material.map.dispose()})}
 const ic=dokuYap(p.lat,p.lng,19,2048,'#6b7a5a'),dis=dokuYap(p.lat,p.lng,16,1024,'#5d6b4c');
 zeminTex=ic.tex;zeminW=ic.W;matCatiUydu.map=ic.tex;matCatiUydu.needsUpdate=true;
 ground=new THREE.Mesh(new THREE.PlaneGeometry(ic.W,ic.W),new THREE.MeshStandardMaterial({map:ic.tex,roughness:1,metalness:0}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
 const uzak=new THREE.Mesh(new THREE.PlaneGeometry(dis.W,dis.W),new THREE.MeshStandardMaterial({map:dis.tex,roughness:1,metalness:0}));uzak.position.z=-.06;uzak.receiveShadow=true;ground.add(uzak);
 const enUzak=new THREE.Mesh(new THREE.PlaneGeometry(8000,8000),new THREE.MeshStandardMaterial({color:0x5d6b4c,roughness:1}));enUzak.position.z=-.12;ground.add(enUzak);
}
// prizmanın üst yüzüne uydu dokusunu, yerel koordinata göre (zemindeki aynı piksel) eşler
function uyduUV(geo){const pos=geo.attributes.position,uv=new Float32Array(pos.count*2);
 for(let i=0;i<pos.count;i++){uv[2*i]=pos.getX(i)/zeminW+.5;uv[2*i+1]=pos.getY(i)/zeminW+.5}
 geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));return geo}
// ---------- sahne kurulumu ----------
function kur(p){
 init();
 yerel=A.yerel(p.lat,p.lng);st.p=p;st.pid=p.id;
 [gParsel,gBina,gKutle].forEach(g=>g&&scene.remove(g));
 zemin(p);
 // parsel
 gParsel=new THREE.Group();scene.add(gParsel);
 const ring=halka(p.f);
 const pts=acik(ring).map(c=>{const [x,y]=yerel.xy(c[0],c[1]);return to3(x,y,.12)});pts.push(pts[0].clone());
 gParsel.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0xff2d6f})));
 const dolgu=new THREE.Mesh(new THREE.ShapeGeometry(sekil(ring)),new THREE.MeshBasicMaterial({color:0xff2d6f,transparent:true,opacity:.18,depthWrite:false}));dolgu.rotation.x=-Math.PI/2;dolgu.position.y=.08;gParsel.add(dolgu);
 // köşe direkleri
 acik(ring).forEach(c=>{const [x,y]=yerel.xy(c[0],c[1]);const d=new THREE.Mesh(new THREE.CylinderGeometry(.12,.12,1.2,8),new THREE.MeshStandardMaterial({color:0xffffff}));d.position.copy(to3(x,y,.6));gParsel.add(d)});
 binalar(p);kutle(p);
 // kamera
 const bb=T.bbox(T.polygon([ring]));const [x1,y1]=yerel.xy(bb[0],bb[1]),[x2,y2]=yerel.xy(bb[2],bb[3]);const R=Math.max(30,Math.hypot(x2-x1,y2-y1));
 controls.target.set(0,2,0);camera.position.set(R*.9,R*.7,R*.9);st.R=R;
 if(A.taramaParsel)A.taramaParsel(p);
 $('ucb_bas').textContent=p.baslik+' · '+(p.q.ilAd||'')+' / '+(p.q.ilceAd||'')+' / '+(p.q.mahalleAd||'')+' · fare: döndür · tekerlek: yaklaş · sağ tuş: kaydır';
}

// komşu binalar: OSM taban + yükseklik; çatı uydu görüntüsünden (gerçek çatı rengi), duvar düz renk
function binalar(p){
 if(gBina){scene.remove(gBina);gBina.traverse(o=>o.geometry&&o.geometry.dispose())}gBina=new THREE.Group();scene.add(gBina);
 const o=A.yapi&&A.yapi.osmId==p.id?A.yapi.osm:null;if(!o)return;
 const s=A.yapi.sonuc;const ic=new Set(((s&&s.cevre)?s.cevre.icinde:[]).map(b=>b.id));
 for(const b of o.binalar){try{const m=prizma(b.ring,b.h,ic.has(b.id)?[matCatiUydu,matBinaIc]:[matCatiUydu,matBina]);uyduUV(m.geometry);gBina.add(m)}catch(e){}}
 gBina.visible=st.gosterKomsu;
}
const matDuvar=new THREE.MeshStandardMaterial({color:0xe8dcc3,roughness:.8,side:THREE.DoubleSide});
const matDoseme=new THREE.MeshStandardMaterial({color:0xb8aa92,roughness:.95,side:THREE.DoubleSide});
const matCam=new THREE.MeshStandardMaterial({color:0x8fb8d8,roughness:.2,metalness:.3,transparent:true,opacity:.55,side:THREE.DoubleSide});
function kutle(p){
 if(gKutle)scene.remove(gKutle);gKutle=new THREE.Group();scene.add(gKutle);katlar=[];kutleBilgi=null;
 const s=A.yapi&&A.yapi.sonuc&&A.yapi.sonuc.id==p.id&&A.yapi.sonuc.oturumRing?A.yapi.sonuc:null;
 let ring,kat,hk;
 if(s){ring=s.oturumRing;kat=s.kat;hk=s.hkat}else{ring=null}
 if(!ring){kutleBilgi={kat:0};doldurKat();return}
 let icRing=null;try{const b=T.buffer(T.polygon([ring]),-0.3,{units:'meters'});if(b&&b.geometry.type=='Polygon')icRing=b.geometry.coordinates[0]}catch(e){}
 for(let i=0;i<kat;i++){const z0=i*hk;const grp=new THREE.Group();
  const dos=prizma(ring,.25,matDoseme,z0);grp.add(dos);
  const duvar=prizma(ring,hk-.25,matDuvar.clone(),z0+.25,icRing);grp.add(duvar);
  // pencere bandı: duvarın ortasında yarı saydam şerit (dışarıdan içe bakış için)
  if(icRing){const cam=prizma(ring,hk*.35,matCam.clone(),z0+hk*.4,icRing);cam.scale.set(1.002,1,1.002);grp.add(cam)}
  gKutle.add(grp);katlar.push({grp,z0,duvar,cam:grp.children[2]||null})}
 const cati=prizma(ring,.3,new THREE.MeshStandardMaterial({color:0x6e5a4a,roughness:.9}),kat*hk);gKutle.add(cati);
 // merdiven/kolon izlenimi: merkezde ince kolon
 const c=T.centroid(T.polygon([ring])).geometry.coordinates;const [cx,cy]=yerel.xy(c[0],c[1]);
 const kol=new THREE.Mesh(new THREE.BoxGeometry(.4,kat*hk,.4),new THREE.MeshStandardMaterial({color:0xcfc6b5}));kol.position.copy(to3(cx,cy,kat*hk/2));kol.castShadow=true;gKutle.add(kol);
 kutleBilgi={kat,hk,ring,cx,cy,h:kat*hk};gKutle.visible=st.gosterKutle;
 doldurKat();
}
function doldurKat(){const sel=$('ucb_kat');const n=kutleBilgi?kutleBilgi.kat:0;sel.innerHTML=n?Array.from({length:n},(_,i)=>'<option value="'+i+'">'+(i?i+'. kat':'Zemin kat')+'</option>').join(''):'<option value="0">yapı yok</option>';sel.value=Math.min(st.kat,Math.max(0,n-1));st.kat=+sel.value}
// ---------- güneş ----------
function gunes(){
 if(!st.p)return;const d=G.trYap(st.tarih,st.saat);
 const k=G.konum(d,st.p.lat,st.p.lng);const alt=k.altRad,az=k.az*Math.PI/180;
 const dir=new THREE.Vector3(Math.cos(alt)*Math.sin(az),Math.sin(alt),-Math.cos(alt)*Math.cos(az));
 sun.position.copy(dir.clone().multiplyScalar(500));sun.target.position.set(0,0,0);sunMesh.position.copy(dir.clone().multiplyScalar(900));
 const gun=Math.max(0,Math.min(1,(k.alt+4)/18));
 sun.intensity=2.6*gun;sun.visible=k.alt>-3;sunMesh.visible=k.alt>-1;
 const renk=new THREE.Color().lerpColors(new THREE.Color(0xff9a4a),new THREE.Color(0xfff6e4),Math.min(1,Math.max(0,k.alt/35)));sun.color.copy(renk);
 hemi.intensity=.12+.38*gun;
 golgePoligon(d);if(st.mod=='gercek')czSaat();
 const gok=new THREE.Color().lerpColors(new THREE.Color(0x1a2240),new THREE.Color(0x9fc5e8),gun);scene.background.copy(gok);scene.fog.color.copy(gok);
 const L=k.alt>.5&&kutleBilgi&&kutleBilgi.h?kutleBilgi.h/Math.tan(alt):null;
 $('ucb_saat_v').textContent=String(Math.floor(st.saat)).padStart(2,'0')+':'+String(Math.round((st.saat%1)*60)).padStart(2,'0');
 $('ucb_gunes').textContent=k.alt>0?'☀ yükseklik '+k.alt.toFixed(0)+'° · azimut '+k.az.toFixed(0)+'° ('+yon(k.az)+')'+(L?' · gölge boyu '+L.toFixed(1)+' m':''):'☾ güneş ufkun altında';
 document.querySelectorAll('#ucb_saatler button').forEach(b=>b.classList.toggle('on',Math.abs(+b.dataset.h-st.saat)<.01));
}
// zemine düşen gölge: SunCalc + turf ile hesaplanan poligon (GPU gölgesinden bağımsız, her zaman görünür)
let gGolge=null;
function golgePoligon(d){
 if(gGolge){scene.remove(gGolge);gGolge.traverse(o=>o.geometry&&o.geometry.dispose());gGolge=null}
 if(!st.p||!st.gosterKutle)return;const kb=kutleBilgi;if(!kb||!kb.ring)return;
 const g=G.golge(kb.ring,kb.h,d,st.p.lat,st.p.lng);if(!g||!g.f)return;
 gGolge=new THREE.Group();const polys=g.f.geometry.type=='MultiPolygon'?g.f.geometry.coordinates:[g.f.geometry.coordinates];
 for(const po of polys){try{const m=new THREE.Mesh(new THREE.ShapeGeometry(sekil(po[0])),new THREE.MeshBasicMaterial({color:0x101830,transparent:true,opacity:.42,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.y=.15;gGolge.add(m)}catch(e){}}
 scene.add(gGolge);
}
const yon=az=>['Kuzey','Kuzeydoğu','Doğu','Güneydoğu','Güney','Güneybatı','Batı','Kuzeybatı'][Math.round(az/45)%8];
function saatler(){const z=G.zamanlar(G.trYap(st.tarih,12),st.p.lat,st.p.lng);const b=Math.ceil(G.trSaat(z.sunrise)),s=Math.floor(G.trSaat(z.sunset));
 const h=[];for(let x=b;x<=s;x+=2)h.push(x);$('ucb_saatler').innerHTML=h.map(x=>'<button data-h="'+x+'">'+String(x).padStart(2,'0')+'</button>').join('');
 document.querySelectorAll('#ucb_saatler button').forEach(bt=>bt.onclick=()=>{st.saat=+bt.dataset.h;st.saatElle=true;$('ucb_saat').value=st.saat;gunes()})}
// ---------- modlar ----------
function mod(m){
 st.mod=m;if(A.taramaMod)A.taramaMod(m);el.classList.toggle('earth',m=='earth');el.classList.toggle('gercek',m=='gercek');document.querySelectorAll('#ucb .sek button').forEach(b=>b.classList.toggle('on',b.dataset.m==m));
 if(m=='earth'){earth();return}
 if(m=='gercek'){gercek();return}
 const ic=m=='ic',kesit=m=='kesit';const kb=kutleBilgi||{};
 katlar.forEach((k,i)=>{k.duvar.material.transparent=ic;k.duvar.material.opacity=ic?.28:1;k.duvar.material.needsUpdate=true;k.grp.visible=!(ic&&i>st.kat);
  [k.duvar,k.cam,k.grp.children[0]].forEach(x=>{if(x)x.material.clippingPlanes=kesit?[klip]:[]})});
 if(gKutle)gKutle.children.forEach(ch=>{if(ch.isMesh)ch.material.clippingPlanes=kesit?[klip]:[];if(ch.isMesh&&ic&&ch.geometry.type!='BoxGeometry')ch.visible=false;else if(ch.isMesh)ch.visible=true});
 // three.js Plane: n·p + c >= 0 olan taraf görünür; n=(0,-1,0) için y <= c kalır → c = kesit yüksekliği
 if(kesit&&kb.hk){klip.normal.set(0,-1,0);klip.constant=st.kat*kb.hk+kb.hk*.6}
 controls.minDistance=ic?.3:2;controls.maxDistance=ic?.3:1500;controls.enablePan=!ic;controls.enableZoom=!ic;controls.maxPolarAngle=ic?Math.PI-.05:Math.PI/2-.02;
 if(ic&&kb.hk){const y=st.kat*kb.hk+1.6;camera.position.set(kb.cx,y,-kb.cy);controls.target.set(kb.cx+.3,y-.02,-kb.cy-.1);$('ucb_ip').textContent=(st.kat?st.kat+'. kat':'Zemin kat')+' · içeriden bakış: fareyle çevrenize bakın, güneş ışığı pencere bandından girer. Kat seçiciden kat değiştirin.'}
 else if(ic){$('ucb_ip').textContent='İç görünüm için önce Yapılaşma panelinde yapı kütlesi hesaplanmalı.';}
 else if(kesit){camera.position.set(st.R*.8,st.R*.9,st.R*.8);controls.target.set(0,(st.kat+.5)*(kb.hk||3),0);$('ucb_ip').textContent='Kesit: seçili katın üstü kesildi; döşeme planı ve komşu binalarla ilişki görünür.'}
 else{if(camera.position.length()<5)camera.position.set(st.R*.9,st.R*.7,st.R*.9);controls.target.set(0,2,0);$('ucb_ip').textContent=kutleBilgi&&kutleBilgi.kat?'Dış görünüm: yeşil-bej kütle önerilen yapı ('+kutleBilgi.kat+' kat), bej bloklar OSM komşu binalar, kırmızı çizgi parsel sınırı.':'Dış görünüm: kırmızı çizgi parsel sınırı, bej bloklar komşu binalar. Yapı kütlesi için Yapılaşma panelini açın.'}
 controls.update();
}
// ---------- Google Earth sekmesi ----------
let gm=null;
async function earth(){
 const p=st.p;if(!p)return;const key=AYAR.GOOGLE_KEY||'';
 const link='https://earth.google.com/web/@'+p.lat.toFixed(6)+','+p.lng.toFixed(6)+',0a,260d,35y,0h,45t,0r',sv='https://www.google.com/maps?layer=c&cbll='+p.lat.toFixed(6)+','+p.lng.toFixed(6);
 const arac='<div class=arac><a target=_blank rel=noopener href="'+link+'">Google Earth\'te aç</a><a target=_blank rel=noopener href="'+sv+'">Street View</a><a target=_blank rel=noopener href="https://www.google.com/maps/@'+p.lat.toFixed(6)+','+p.lng.toFixed(6)+',19z/data=!3m1!1e3">Google Haritalar</a></div>';
 if(!key){earthEl.innerHTML=arac+'<iframe title="Google uydu" loading=lazy referrerpolicy=no-referrer-when-downgrade src="https://maps.google.com/maps?q='+p.lat.toFixed(6)+','+p.lng.toFixed(6)+'&t=k&z=19&hl=tr&output=embed"></iframe><div class=uyari>Bu sekme yalnız görüntüleme içindir; parsel sorgusu için × ile haritaya dönün. Anahtarsız Google uydu gömmesi gösteriliyor. Fotogerçekçi 3B (Google Earth benzeri) görünüm için sunucu .env dosyasına GOOGLE_MAPS_API_KEY ekleyin (Map Tiles API + Maps JavaScript API açık olmalı).</div>';return}
 earthEl.innerHTML=arac+'<div class=uyari id=ucb_gm_not>Google 3B yükleniyor…</div>';
 try{
  if(!window.google||!window.google.maps){await new Promise((ok,hata)=>{const s=document.createElement('script');s.src='https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(key)+'&v=alpha&libraries=maps3d&language=tr';s.onload=ok;s.onerror=()=>hata(Error('Google Maps betiği yüklenemedi'));document.head.appendChild(s)})}
  const {Map3DElement,Polygon3DElement,AltitudeMode}=await google.maps.importLibrary('maps3d');
  gm=new Map3DElement({center:{lat:p.lat,lng:p.lng,altitude:0},range:Math.max(120,Math.sqrt(p.alan)*4),tilt:62,heading:0});
  const poly=new Polygon3DElement({strokeColor:'#ff2d6f',strokeWidth:4,fillColor:'rgba(255,45,111,0.28)',altitudeMode:AltitudeMode.CLAMP_TO_GROUND,drawsOccludedSegments:true});
  poly.outerCoordinates=acik(halka(p.f)).map(c=>({lat:c[1],lng:c[0],altitude:0}));gm.append(poly);
  earthEl.appendChild(gm);const n=$('ucb_gm_not');if(n)n.remove();
 }catch(e){const n=$('ucb_gm_not');if(n)n.innerHTML='Google 3B açılamadı: '+esc(e.message)+'. Anahtarda Map Tiles API ve Maps JavaScript API etkin olmalı. <a style="color:#f5c76b" target=_blank href="'+link+'">Google Earth\'te aç</a>';
  earthEl.insertAdjacentHTML('beforeend','<iframe title="Google uydu" src="https://maps.google.com/maps?q='+p.lat.toFixed(6)+','+p.lng.toFixed(6)+'&t=k&z=19&hl=tr&output=embed"></iframe>')}
}
// ---------- Gerçek 3B: CesiumJS + Google Photorealistic 3D Tiles ----------
// Anahtar sırası: GOOGLE_MAPS_API_KEY (Map Tiles API, faturalı Google hesabı) ya da CESIUM_ION_TOKEN (Cesium ion üzerinden).
const CZ='https://cdn.jsdelivr.net/npm/cesium@1.148.1/Build/Cesium/';
let cz=null,czTs=null,czPid=null,czZ=null,czVar=[];
function czYukle(){
 if(window.Cesium)return Promise.resolve();
 window.CESIUM_BASE_URL=CZ;
 const l=document.createElement('link');l.rel='stylesheet';l.href=CZ+'Widgets/widgets.css';document.head.appendChild(l);
 return new Promise((ok,hata)=>{const sc=document.createElement('script');sc.src=CZ+'Cesium.js';sc.onload=ok;sc.onerror=()=>hata(Error('CesiumJS indirilemedi (cdn.jsdelivr.net)'));document.head.appendChild(sc)});
}
const kap=()=>$('ucb_gercek');
function czNot(h){let n=$('ucb_cz_not');if(!n){n=document.createElement('div');n.id='ucb_cz_not';n.className='uyari';kap().appendChild(n)}n.innerHTML=h;n.style.display=h?'':'none'}
function czNasil(){
 kap().innerHTML='<div class=nasil><h3>Gerçek 3B görünüm (fotogerçekçi şehir modeli)</h3>'+
 '<p>Bu sekme Google\'ın fotogerçekçi 3B şehir modelini (Google Earth\'teki binalar, ağaçlar, arazi) gösterir; parsel kırmızıyla zemine çizilir, girilen imar değerlerine göre önerilen bina kat kat üstüne oturtulur ve güneş/gölge alttaki saat çubuğuyla değişir.</p>'+
 '<p>Görüntü için bir anahtar gerekir. Ön ödemesiz yol:</p><ol>'+
 '<li><a target=_blank rel=noopener href="https://ion.cesium.com/signup/">ion.cesium.com</a> adresinde ücretsiz Community hesabı açın.</li>'+
 '<li><b>Asset Depot</b> bölümünde <b>Google Photorealistic 3D Tiles</b> öğesini bulup <b>Add to my assets</b> deyin.</li>'+
 '<li><b>Access Tokens</b> bölümünde yeni bir token oluşturun; <b>Allowed URLs</b> alanına <code>https://xresoftware.com.tr</code> yazın.</li>'+
 '<li>Sunucudaki <code>.env</code> dosyasına <code>CESIUM_ION_TOKEN=</code> satırıyla ekleyip uygulamayı yeniden başlatın.</li></ol>'+
 '<p class=k>Not: Cesium ion Community planı kişisel ve ticari olmayan kullanım içindir ve ayda yaklaşık 1.000 Google 3B oturumu içerir. Müşteriye sunulan ticari kullanımda Cesium\'un ücretli planı ya da faturalı bir Google Maps anahtarı (GOOGLE_MAPS_API_KEY, Map Tiles API) gerekir.</p>'+
 '<p>Anahtar yokken <b>3B Dış</b> sekmesi uydu dokulu zemin ve uydu çatılı komşu binalarla çalışmaya devam eder.</p></div>';
}
function czSaat(){if(!cz||!st.p)return;cz.clock.currentTime=Cesium.JulianDate.fromDate(G.trYap(st.tarih,st.saat))}
async function czZemin(p,ring){
 const C=Cesium,pts=[[p.lng,p.lat],...acik(ring)].map(c=>C.Cartographic.fromDegrees(c[0],c[1]));
 try{const r=await cz.scene.sampleHeightMostDetailed(pts,czVar);const h=r.map(x=>x.height).filter(x=>x!=null&&isFinite(x));if(h.length)return Math.min(...h)}catch(e){}
 return (p.kot&&p.kot.ort!=null?p.kot.ort:1000)+37; // Türkiye'de jeoit ≈ elipsoidin 35-40 m üstü
}
function czTemizle(){czVar.forEach(v=>cz.entities.remove(v));czVar=[]}
function czKutle(){
 if(!cz||czZ==null||!st.p)return;const C=Cesium,p=st.p,ring=acik(halka(p.f));
 czTemizle();
 const ekle=o=>{const e=cz.entities.add(o);czVar.push(e);return e};
 ekle({polygon:{hierarchy:C.Cartesian3.fromDegreesArray(ring.flat()),material:C.Color.fromCssColorString('#ff2d6f').withAlpha(.35),classificationType:C.ClassificationType.CESIUM_3D_TILE}});
 ekle({polyline:{positions:C.Cartesian3.fromDegreesArray([...ring,ring[0]].flat()),width:4,material:C.Color.fromCssColorString('#ff2d6f'),clampToGround:true,classificationType:C.ClassificationType.CESIUM_3D_TILE}});
 const s=A.yapi&&A.yapi.sonuc&&A.yapi.sonuc.id==p.id?A.yapi.sonuc:null;
 if(st.gosterKutle&&s&&s.oturumRing){const r=acik(s.oturumRing),hz=C.Cartesian3.fromDegreesArray(r.flat()),hk=s.hkat;
  for(let i=0;i<s.kat;i++){const z0=czZ+i*hk;
   ekle({polygon:{hierarchy:hz,height:z0,extrudedHeight:z0+hk*.62,material:C.Color.fromCssColorString('#fff4dc'),shadows:C.ShadowMode.ENABLED}});
   ekle({polygon:{hierarchy:hz,height:z0+hk*.62,extrudedHeight:z0+hk-.05,material:C.Color.fromCssColorString('#8fc0e6'),shadows:C.ShadowMode.ENABLED}})}
  ekle({polygon:{hierarchy:hz,height:czZ+s.kat*hk,extrudedHeight:czZ+s.kat*hk+.4,material:C.Color.fromCssColorString('#6e5a4a'),shadows:C.ShadowMode.ENABLED}})}
 czNot(s&&s.oturumRing?'Önerilen yapı: '+s.kat+' kat · ≈ '+s.h.toFixed(1)+' m · taban '+s.taban.toFixed(0)+' m² (açık bej: kat, mavi: pencere bandı). Sol tuş: kaydır · sağ tuş/tekerlek: yaklaş · Ctrl+sürükle: döndür.':'Kırmızı alan parsel. Yapı kütlesi için İmar ya da Yapılaşma panelinde değer girin.');
}
async function gercek(){
 const p=st.p;if(!p)return;
 const tok=AYAR.CESIUM_TOKEN||'',key=AYAR.GOOGLE_KEY||'';
 if(!tok&&!key){czNasil();return}
 if(cz&&czPid==p.id){czSaat();czKutle();return}
 try{
  if(!cz){
   kap().innerHTML='<div id=ucb_cz></div>';czNot('Gerçek 3B yükleniyor…');
   await czYukle();const C=Cesium;
   if(tok)C.Ion.defaultAccessToken=tok;if(key)C.GoogleMaps.defaultApiKey=key;
   cz=new C.Viewer('ucb_cz',{baseLayer:false,baseLayerPicker:false,geocoder:false,homeButton:false,sceneModePicker:false,navigationHelpButton:false,animation:false,timeline:false,fullscreenButton:false,infoBox:false,selectionIndicator:false,shadows:true,shouldAnimate:false});
   cz.scene.globe.show=false;cz.scene.shadowMap.softShadows=true;cz.scene.shadowMap.darkness=.35;cz.scene.shadowMap.maximumDistance=600;cz.scene.shadowMap.size=4096;
   // netlik: ekranın gerçek piksel yoğunluğunda çiz, kenar yumuşatma aç
   cz.useBrowserRecommendedResolution=false;cz.resolutionScale=Math.min(window.devicePixelRatio||1,2);
   if(cz.scene.msaaSamples!==undefined)cz.scene.msaaSamples=4;cz.scene.postProcessStages.fxaa.enabled=true;
   // ayrıntı: varsayılan 16 piksel hata payı yerine 2 (en ayrıntılı karolar yüklenir)
   czTs=await C.createGooglePhotorealistic3DTileset({onlyUsingWithGoogleGeocoder:true},{maximumScreenSpaceError:2,dynamicScreenSpaceError:false,skipLevelOfDetail:false,foveatedScreenSpaceError:false});
   cz.scene.primitives.add(czTs);
  }else czNot('Parsel yükleniyor…');
  const C=Cesium;czPid=p.id;czZ=null;czTemizle();czSaat();
  cz.camera.setView({destination:C.Cartesian3.fromDegrees(p.lng,p.lat-.006,3200),orientation:{heading:0,pitch:C.Math.toRadians(-55),roll:0}});
  const ring=halka(p.f);czZ=await czZemin(p,ring);if(czPid!=p.id)return;
  const R=Math.max(40,st.R||60);
  cz.camera.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(p.lng,p.lat,czZ+10),R),{offset:new C.HeadingPitchRange(C.Math.toRadians(25),C.Math.toRadians(-28),Math.max(70,R*1.8)),duration:1.2});
  czKutle();
 }catch(e){czNot('Gerçek 3B açılamadı: '+esc(e.message||String(e))+(tok?' · Cesium ion token\'ında Google Photorealistic 3D Tiles öğesi "My assets" listesinde olmalı ve token bu adrese izin vermeli.':' · Google anahtarında Map Tiles API etkin ve faturalandırma açık olmalı.'))}
}
// ---------- döngü ----------
let sonT=0;
function dongu(t){st.raf=requestAnimationFrame(dongu);
 if(st.oynat){const dt=(t-sonT)/1000;st.saat+=dt*1.6;const z=G.zamanlar(G.trYap(st.tarih,12),st.p.lat,st.p.lng);const son=G.trSaat(z.sunset)+.5;if(st.saat>son){st.saat=Math.max(4,G.trSaat(z.sunrise)-.5)}$('ucb_saat').value=st.saat;gunes()}
 sonT=t;if(st.mod=='earth'||st.mod=='gercek')return;controls.update();renderer.render(scene,camera)}
// ---------- dışa açık ----------
A.ucb={
 ac(p,m){
  if(!p){A.panel('ucb');return}
  el.classList.add('acik');init();boyut();
  const yeni=st.pid!=p.id||!scene.children.length;
  if(yeni||!gParsel){kur(p);if(A.osmYukle)A.osmYukle(p).then(()=>{if(st.pid==p.id){A.yapiHesapla&&A.yapiHesapla(p,A.yapi.osm);binalar(p);kutle(p);mod(st.mod)}}).catch(()=>{})}
  else{binalar(p);kutle(p)}
  if(!st.tarihElle)st.tarih=new Date();const [ty,tm,tg]=G.trTarih(st.tarih);$('ucb_tarih').value=ty+'-'+String(tm+1).padStart(2,'0')+'-'+String(tg).padStart(2,'0');
  if(!st.saatElle){st.saat=Math.round(G.trSaat(new Date())*4)/4;if(G.konum(new Date(),p.lat,p.lng).alt<=3)st.saat=12}$('ucb_saat').value=st.saat;saatler();mod(m||'dis');gunes();
  cancelAnimationFrame(st.raf);sonT=performance.now();dongu(sonT);
 },
 kapat(){el.classList.remove('acik');st.oynat=false;cancelAnimationFrame(st.raf);$('ucb_oynat').textContent='▶ Günü oynat'},
 // saha taraması (tarama.js) sahneye buradan erişir
 sahne:()=>({THREE,scene,camera,controls,renderer,st,ground,gBina,gKutle,mod}),
 yenile(){if(st.p&&el.classList.contains('acik')){binalar(st.p);kutle(st.p);if(st.mod=='gercek')czKutle();else mod(st.mod)}}
};
$('ucb_kapat').onclick=A.ucb.kapat;
document.querySelectorAll('#ucb .sek button').forEach(b=>b.onclick=()=>mod(b.dataset.m));
$('ucb_saat').oninput=e=>{st.saat=+e.target.value;st.saatElle=true;st.oynat=false;$('ucb_oynat').textContent='▶ Günü oynat';gunes()};
$('ucb_tarih').onchange=e=>{if(e.target.value){st.tarih=new Date(e.target.value+'T12:00:00+03:00');st.tarihElle=true;saatler();gunes()}};
$('ucb_oynat').onclick=()=>{st.oynat=!st.oynat;$('ucb_oynat').textContent=st.oynat?'❚❚ Durdur':'▶ Günü oynat'};
$('ucb_kat').onchange=e=>{st.kat=+e.target.value;mod(st.mod)};
document.addEventListener('keydown',e=>{if(e.key=='Escape'&&el.classList.contains('acik'))A.ucb.kapat()});
A.parselDinle(p=>{if(!p)A.ucb.kapat();else if(el.classList.contains('acik'))A.ucb.ac(p,st.mod)});
// yan panel
A.PNL.ucb=pel=>{
 const p=A.sonParsel();
 pel.innerHTML='<div class=not>Seçili parselin çevresiyle birlikte 3 boyutlu görünümü: uydu zemini, OSM komşu binaları, Yapılaşma panelinde hesaplanan yapı kütlesi (kat kat), seçilen tarih ve saatte güneş ışığı ve gölgeler. Dış görünüm, içeriden bakış, kat kesiti ve Google Earth sekmesi.</div>'+
 (p?'<h3>'+esc(p.baslik)+'</h3><div class=dg style="display:flex;gap:5px;flex-wrap:wrap"><button class="dgm kucuk" id=u_dis>3B dış</button><button class="dgm kucuk" id=u_ic>3B iç</button><button class="dgm kucuk" id=u_kesit>Kesit</button><button class="dgm kucuk" id=u_gercek>Gerçek 3B</button><button class="dgm kucuk ikinci" id=u_earth>Google Earth</button></div>':'<div class=not style="margin-top:8px">Önce haritada bir parsele tıklayın.</div>')+
 '<h3>Katmanlar</h3><div class=grup><div class=s><input type=checkbox id=u_komsu '+(st.gosterKomsu?'checked':'')+'><label for=u_komsu>Komşu binalar (OSM)</label></div><div class=s><input type=checkbox id=u_kutle '+(st.gosterKutle?'checked':'')+'><label for=u_kutle>Önerilen yapı kütlesi</label></div></div>'+
 '<h3>Gerçek 3B</h3><div class=not>'+(AYAR.CESIUM_TOKEN||AYAR.GOOGLE_KEY?'Fotogerçekçi şehir modeli açık: parsel ve önerilen yapı Google 3B binalarının arasına oturtulur.':'Fotogerçekçi şehir modeli için sunucu .env dosyasına ücretsiz CESIUM_ION_TOKEN ekleyin (sekmede adım adım anlatılıyor).')+'</div>'+
 '<h3>Google Earth</h3><div class=not>'+(AYAR.GOOGLE_KEY?'Google Maps anahtarı tanımlı: fotogerçekçi 3B görünüm açılır.':'Anahtar tanımlı değil: anahtarsız Google uydu gömmesi ve Google Earth bağlantısı gösterilir. Sunucu .env dosyasına GOOGLE_MAPS_API_KEY ekleyin.')+'</div>'+
 '<h3>Kullanım</h3><table class=k><tr><td>Sol tuş</td><td>Döndür / içeride bakın</td></tr><tr><td>Tekerlek</td><td>Yaklaş</td></tr><tr><td>Sağ tuş</td><td>Kaydır</td></tr><tr><td>Esc</td><td>Kapat</td></tr></table>';
 if(p){$('u_dis').onclick=()=>A.ucb.ac(p,'dis');$('u_ic').onclick=()=>A.ucb.ac(p,'ic');$('u_kesit').onclick=()=>A.ucb.ac(p,'kesit');$('u_earth').onclick=()=>A.ucb.ac(p,'earth');$('u_gercek').onclick=()=>A.ucb.ac(p,'gercek')}
 $('u_komsu').onchange=e=>{st.gosterKomsu=e.target.checked;if(gBina)gBina.visible=st.gosterKomsu};
 $('u_kutle').onchange=e=>{st.gosterKutle=e.target.checked;if(gKutle)gKutle.visible=st.gosterKutle;gunes()};
};
