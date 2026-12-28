/* Yan paneller: Ara, Katman, THA, Notlar, Analiz, Bilgi. Hızlı arama. THA alanı işlemleri. */
(function(){
const A=window.A,$=A.$,esc=A.esc,map=A.map;
const tr=(a,b)=>a.localeCompare(b,'tr');
const nrm=s=>String(s||'').toLocaleLowerCase('tr').replace(/ı/g,'i').replace(/ğ/g,'g').replace(/ü/g,'u').replace(/ş/g,'s').replace(/ö/g,'o').replace(/ç/g,'c').replace(/â/g,'a').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const BAS=A.BAS={ara:'Ara',kat:'Katmanlar',yapi:'Yapılaşma',gunes:'Güneş ve gölge',ucb:'3B görünüm',tha:'THA alanları',not:'Notlarım',ai:'Analiz',hak:'Bilgi'};
const PNL=A.PNL={};let aktif='ara';
A.panel=ad=>{aktif=ad;document.querySelectorAll('#ray button[data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t==ad));
 $('app').classList.remove('kapali');$('pbas').textContent=BAS[ad]||ad;$('pgov').innerHTML='';(PNL[ad]||(el=>{el.innerHTML='<div class=not>Bu bölüm yüklenemedi.</div>'}))($('pgov'));setTimeout(()=>map.invalidateSize(),50)};
// menü düğmeleri olay devriyle dinlenir: eklentilerin sonradan eklediği düğmeler (A.menuEkle) de çalışır
$('ray').addEventListener('click',e=>{const b=e.target.closest('button[data-t]');if(!b||!$('ray').contains(b))return;
 aktif==b.dataset.t&&!$('app').classList.contains('kapali')?($('app').classList.add('kapali'),setTimeout(()=>map.invalidateSize(),50)):A.panel(b.dataset.t)});
$('pkapa').onclick=()=>{$('app').classList.add('kapali');setTimeout(()=>map.invalidateSize(),50)};
// ---------- il / ilçe / mahalle ----------
const STY={color:'#0f5c5a',weight:2,fill:false,dashArray:'6 4'};let bolge=null;
const goster=l=>{if(bolge)map.removeLayer(bolge);bolge=l.addTo(map);map.fitBounds(l.getBounds(),{padding:[50,50],maxZoom:19})};
A.mahalleGit=async(ilId,ilAd,ilceAd,mahAd)=>{const rows=await A.ilDosya(ilId);const r=rows.find(r=>r[0]==mahAd&&r[1]==ilceAd);
 if(r)goster(L.geoJSON({type:'MultiPolygon',coordinates:r[3]},{style:{color:'#e51c22',weight:3,fillColor:'#ed2935',fillOpacity:.06}}))};
// ---------- idari listeler (TKGM'den, tam liste) ----------
const LK='ta_idari';let lc={};try{lc=JSON.parse(localStorage.getItem(LK)||'{}')}catch(e){}
// TKGM'nin kapattığı eski sürüm liste yerine tek satırlık "Uygulamayı güncelleyiniz!!!" kaydı döndürüyordu; önbelleğe girdiyse atılır.
const listeGecerli=L=>Array.isArray(L)&&L.length>0&&L.every(x=>x&&+x.id>0&&x.text&&!/ncelleyiniz/.test(x.text));
try{let d=false;for(const k of Object.keys(lc))if(!listeGecerli(lc[k])){delete lc[k];d=true}if(d)localStorage.setItem(LK,JSON.stringify(lc))}catch(e){}
A._il={};
const bboxG=g=>{const a=[1e9,1e9,-1e9,-1e9];if(!g||!g.coordinates)return null;const w=c=>{if(typeof c[0]=='number'){a[0]=Math.min(a[0],c[0]);a[1]=Math.min(a[1],c[1]);a[2]=Math.max(a[2],c[0]);a[3]=Math.max(a[3],c[1])}else c.forEach(w)};w(g.coordinates);return a};
async function liste(yol,k,yedek,srv){
 if(A._il[k])return A._il[k];
 if(lc[k]&&lc[k].length)return A._il[k]=lc[k];
 try{if(A.sunucuHazir)await A.sunucuHazir;if(A.sunucu&&A.sunucu.liste&&srv){const L=await A.sunucu.liste(srv[0],srv[1]);if(listeGecerli(L)){L.sort((x,y)=>tr(x.text,y.text));A._il[k]=L;lc[k]=L;try{localStorage.setItem(LK,JSON.stringify(lc))}catch(e){}return L}}}catch(e){}
 try{const r=await fetch(AYAR.TKGM+'idariYapi/'+yol);if(!r.ok)throw Error(r.status);const j=await r.json();
  const L=(j.features||[]).filter(f=>f&&f.properties).map(f=>({id:f.properties.id,text:f.properties.text,bb:bboxG(f.geometry),g:f.geometry})).sort((x,y)=>tr(x.text,y.text));
  if(!listeGecerli(L))throw Error(L.length?'TKGM servis sürümü değişti':'boş');A._il[k]=L;lc[k]=L.map(x=>({id:x.id,text:x.text,bb:x.bb}));try{localStorage.setItem(LK,JSON.stringify(lc))}catch(e){}return L}
 catch(e){if(lc[k])return A._il[k]=lc[k];let y=null;try{y=await yedek()}catch(e2){}if(y&&y.length){A.listeYedek=true;return A._il[k]=y}
  throw Error(A.sunucuVar===false?'TKGM listesine tarayıcıdan ulaşılamadı ('+e.message+'). Haritada mahalleye gidip "Haritanın ortasındaki mahalleyi seç" düğmesini kullanın.':'Liste alınamadı: '+e.message)}}
const yIl=async()=>{const {IDL,IDX}=await A.idler();return Object.entries(IDL).filter(([i])=>i!='null').map(([id,v])=>({id:+id,text:v.ad.charAt(0)+v.ad.slice(1).toLocaleLowerCase('tr'),bb:IDX[id]&&IDX[id].bbox})).sort((x,y)=>tr(x.text,y.text))};
const yIlce=id=>async()=>{const {IDL}=await A.idler();const il=IDL[id];return il?Object.entries(il.ilce).map(([i,v])=>({id:+i,text:v.ad,bb:null})):[]};
const yMah=(il,ic)=>async()=>{const {IDL}=await A.idler();const v=IDL[il]&&IDL[il].ilce[ic];return v?v.m.map(([i,ad])=>({id:+i,text:ad,bb:null})):[]};
A.iller=()=>liste('ilListe','il',yIl,['province',0]);
A.ilceler=id=>liste('ilceListe/'+id,'ilce'+id,yIlce(id),['district',id]);
A.mahalleler=(ilceId,ilId)=>liste('mahalleListe/'+ilceId,'mah'+ilceId,yMah(ilId,ilceId),['neighborhood',ilceId]);
// Seçilen il / ilçe / mahallenin TKGM sınırı: kırmızı kenar + beyaz hâle (TKGM Parsel Sorgu görünümü)
const sinirOnbellek=new Map();let sinirSira=0;
A.sinirGoster=async(x,seviye,ust)=>{
 const sira=++sinirSira,Z={province:9,district:13,neighborhood:17}[seviye]||16;
 let g=x.g||null;const key=seviye+'/'+(ust||0)+'/'+x.id;
 if(!g&&sinirOnbellek.has(key))g=sinirOnbellek.get(key);
 if(!g&&seviye&&A.sunucuVar){try{const r=await fetch('api/regions/boundary/'+key,{credentials:'same-origin'});if(r.ok){const d=await r.json();if(d&&d.feature&&String(d.feature.properties.id)==String(x.id))g=d.feature.geometry}}catch(e){}}
 if(!g&&seviye){try{const yol=seviye=='province'?'ilListe':seviye=='district'?'ilceListe/'+ust:'mahalleListe/'+ust;const r=await fetch(AYAR.TKGM+'idariYapi/'+yol);if(r.ok){const f=((await r.json()).features||[]).find(f=>f.properties&&String(f.properties.id)==String(x.id));if(f)g=f.geometry}}catch(e){}}
 if(sira!==sinirSira)return; // bu arada başka bir seçim yapıldı
 if(bolge){map.removeLayer(bolge);bolge=null}
 if(g){sinirOnbellek.set(key,g);if(sinirOnbellek.size>60)sinirOnbellek.delete(sinirOnbellek.keys().next().value);
  const f={type:'Feature',geometry:g,properties:{}},ciz=st=>L.geoJSON(f,{style:st,interactive:false,smoothFactor:.4});
  const kenar=ciz({color:'#e51c22',weight:seviye=='neighborhood'?3.2:2.8,opacity:1,fillColor:'#ed2935',fillOpacity:seviye=='neighborhood'?.06:.035});
  bolge=L.featureGroup([ciz({color:'#fffffa',opacity:.75,weight:6,fill:false}),kenar]).addTo(map);kenar.bringToFront();
  const b=kenar.getBounds();if(b.isValid())map.stop().fitBounds(b,{padding:[50,50],maxZoom:Z,animate:true});
  A.durum(esc(x.text)+' · TKGM sınırı');
 }else if(x.bb&&x.bb[0]<1e8){bolge=L.rectangle([[x.bb[1],x.bb[0]],[x.bb[3],x.bb[2]]],{color:'#e51c22',weight:2,fill:false,dashArray:'6 4'}).addTo(map);map.fitBounds(bolge.getBounds(),{padding:[50,50],maxZoom:Z})}
 else A.durum(esc(x.text)+' · sınır alınamadı');
};
A.sinirTemizle=()=>{sinirSira++;if(bolge){map.removeLayer(bolge);bolge=null}};
// ---------- Ara paneli ----------
PNL.ara=async el=>{
 el.innerHTML='<h3>Parsel sorgu</h3><label class=e>İl</label><select id=s_il><option value="">Yükleniyor…</option></select>'+
 '<label class=e>İlçe</label><select id=s_ilce disabled><option value="">Önce il seçin</option></select>'+
 '<label class=e>Mahalle / köy</label><input type=search id=s_mf placeholder="mahalle adı yazın" disabled style="margin-bottom:4px"><select id=s_mah disabled><option value="">Önce ilçe seçin</option></select>'+
 '<div class=sat><div><label class=e>Ada</label><input type=text id=s_ada inputmode=numeric></div><div><label class=e>Parsel</label><input type=text id=s_par inputmode=numeric></div></div>'+
 '<button class="dgm tam" id=s_go>Parseli getir</button><button class="dgm ikinci tam" id=s_mrk style="margin-top:6px">Haritanın ortasındaki mahalleyi seç</button><div id=s_msg class=not style="margin-top:8px"></div>'+
 '<h3>Son aramalar</h3><ul class=liste id=s_son></ul>';
 const il=$('s_il'),ilce=$('s_ilce'),mah=$('s_mah');let ilL=[],ilceL=[],mL=[];
 const doldur=(sel,items,ph)=>{sel.innerHTML='<option value="">'+ph+'</option>'+items.map(x=>'<option value="'+x.id+'">'+esc(x.text)+'</option>').join('');sel.disabled=!items.length};
 const ilYukle=async()=>{try{ilL=await A.iller();doldur(il,ilL,'İl seçin');if($('s_msg'))$('s_msg').innerHTML=''}catch(e){il.innerHTML='<option>Liste alınamadı</option>';if($('s_msg'))$('s_msg').innerHTML='<span class=hata>'+esc(e.message)+'</span>'}};
 await ilYukle();
 A.sunucuBaglandi=()=>{if(!ilL.length&&$('s_il')==il)ilYukle()};
 il.onchange=async()=>{A.listeYedek=false;doldur(ilce,[],'Önce il seçin');doldur(mah,[],'Önce ilçe seçin');$('s_mf').disabled=true;if(!il.value)return;
  const x=ilL.find(v=>v.id==il.value);x&&A.sinirGoster(x,'province',0);ilce.innerHTML='<option>Yükleniyor…</option>';
  try{ilceL=await A.ilceler(il.value);doldur(ilce,ilceL,'İlçe seçin');if(A.listeYedek)$('s_msg').innerHTML='<span class=hata>İlçe listesi eksik olabilir (TKGM listesine ulaşılamadı, yedek veri kullanılıyor).</span> Haritada mahalleye gidip <b>"Haritanın ortasındaki mahalleyi seç"</b> düğmesini kullanın.'}catch(e){ilce.innerHTML='<option>Alınamadı</option>'}};
 ilce.onchange=async()=>{doldur(mah,[],'Önce ilçe seçin');$('s_mf').disabled=true;if(!ilce.value)return;
  const x=ilceL.find(v=>v.id==ilce.value);x&&A.sinirGoster(x,'district',il.value);mah.innerHTML='<option>Yükleniyor…</option>';
  try{mL=await A.mahalleler(ilce.value,il.value);doldur(mah,mL,'Mahalle seçin');$('s_mf').disabled=false;$('s_mf').value=''}catch(e){mah.innerHTML='<option>Alınamadı</option>'}};
 // yazılan ada tek mahalle uyuyorsa (ya da tam eşleşme varsa) kendiliğinden seçilir ve sınırı çizilir
 $('s_mf').oninput=e=>{const q=nrm(e.target.value),L2=mL.filter(m=>nrm(m.text).includes(q));doldur(mah,L2,'Mahalle seçin');
  const tam=L2.filter(m=>nrm(m.text)===q),sec=q&&(L2.length==1?L2[0]:tam.length==1?tam[0]:null);if(sec&&mah.value!=String(sec.id)){mah.value=sec.id;mah.onchange()}};
 mah.onchange=()=>{const x=mL.find(v=>v.id==mah.value);x&&A.sinirGoster(x,'neighborhood',ilce.value)};
 const sorgu=async()=>{const m=mah.value,a=$('s_ada').value.trim(),p=$('s_par').value.trim(),msg=$('s_msg');
  if(!m||!a||!p){msg.innerHTML='<span class=hata>Mahalle, ada ve parsel girin.</span>';return}
  msg.textContent='Sorgulanıyor…';
  const adlar={province:(ilL.find(v=>v.id==il.value)||{}).text,district:(ilceL.find(v=>v.id==ilce.value)||{}).text,neighborhood:(mL.find(x=>x.id==m)||{}).text};
  try{const f=await A.tkgmAdaParsel(m,a,p,adlar);if(!f){msg.innerHTML='<span class=hata>Parsel bulunamadı.</span>';return}
   msg.textContent='';A.parselGoster(f,true);son(adlar,a,p,m)}
  catch(x){const h=A.parselHataMetni(x);msg.innerHTML='<span class=hata><b>'+h.bas+'</b></span><div class=k-bilgi>'+h.ic+'</div>'}};
 $('s_mrk').onclick=async()=>{const msg=$('s_msg');msg.textContent='Mahalle bulunuyor…';
  try{const c=map.getCenter(),y=await A.ikaYer(c.lat,c.lng);if(!y){msg.innerHTML='<span class=hata>Bu noktada mahalle bulunamadı.</span>';return}
   il.innerHTML='<option value='+y.ilId+'>'+esc(y.il)+'</option>';ilce.innerHTML='<option value='+y.ilceId+'>'+esc(y.ilce)+'</option>';mah.innerHTML='<option value='+y.mid+'>'+esc(y.mah)+'</option>';[il,ilce,mah].forEach(x=>{x.disabled=false;x.value=x.options[0].value});
   ilL=[{id:y.ilId,text:y.il}];ilceL=[{id:y.ilceId,text:y.ilce}];mL=[{id:y.mid,text:y.mah}];msg.innerHTML='Seçildi: <b>'+esc(y.mah+' / '+y.ilce+' / '+y.il)+'</b>. Ada ve parsel yazın.';$('s_ada').focus()}
  catch(e){msg.innerHTML='<span class=hata>'+esc(e.message)+'</span>'}};
 $('s_go').onclick=sorgu;['s_ada','s_par'].forEach(i=>$(i).addEventListener('keydown',e=>e.key=='Enter'&&sorgu()));
 const SK='ta_son',liste2=()=>{try{return JSON.parse(localStorage.getItem(SK)||'[]')}catch(e){return[]}};
 function son(adlar,a,p,m){const l=liste2().filter(x=>!(x.m==m&&x.a==a&&x.p==p));l.unshift({m,a,p,adlar});localStorage.setItem(SK,JSON.stringify(l.slice(0,12)));ciz()}
 function ciz(){const u=$('s_son');if(!u)return;const l=liste2();u.innerHTML=l.length?l.map((x,i)=>'<li data-i="'+i+'"><div><b>'+esc(x.adlar.neighborhood+' '+x.a+'/'+x.p)+'</b><small>'+esc(x.adlar.province+' / '+x.adlar.district)+'</small></div></li>').join(''):'<li style="cursor:default"><small>Henüz arama yok</small></li>';
  u.onclick=async e=>{const li=e.target.closest('li[data-i]');if(!li)return;const x=l[+li.dataset.i];try{const f=await A.tkgmAdaParsel(x.m,x.a,x.p,x.adlar);if(f)A.parselGoster(f,true)}catch(z){A.durum(esc(z.message))}}}
 ciz();A.sonKaydet=son;
};
// ---------- hızlı arama ----------
let FLAT=null;
async function flat(){if(FLAT)return FLAT;const {IDL}=await A.idler();FLAT=[];
 for(const [ii,il] of Object.entries(IDL))for(const [ci,ic] of Object.entries(il.ilce))for(const [mid,mad] of ic.m)FLAT.push({k:nrm(il.ad+' '+ic.ad+' '+mad),n:nrm(mad),il:il.ad,ilce:ic.ad,mah:mad,mid,ii,ci});return FLAT}
// tam liste üzerinden: il -> ilçe -> mahalle adı eşleştirme (TKGM listeleri)
async function hiyerarsi(toks){
 const ils=await A.iller().catch(()=>[]);const out=[];
 const ilE=ils.filter(i=>toks.some(t=>nrm(i.text).startsWith(t)||(t.length>=4&&nrm(i.text).includes(t)))).slice(0,3);
 for(const il of ilE){const kalan=toks.filter(t=>!nrm(il.text).includes(t));let ilceler=[];try{ilceler=await A.ilceler(il.id)}catch(e){continue}
  const icE=ilceler.filter(c=>kalan.some(t=>nrm(c.text).startsWith(t)||(t.length>=4&&nrm(c.text).includes(t)))).slice(0,4);
  if(!icE.length&&kalan.length==0){icE.push(...ilceler.slice(0,0))}
  for(const ic of icE){const k2=kalan.filter(t=>!nrm(ic.text).includes(t));let ms=[];try{ms=await A.mahalleler(ic.id,il.id)}catch(e){continue}
   const sec=k2.length?ms.filter(m=>k2.every(t=>nrm(m.text).includes(t))):ms.slice(0,0);
   sec.slice(0,6).forEach(m=>out.push({mid:m.id,il:il.text,ilce:ic.text,mah:m.text,g:m.g,bb:m.bb}));
   if(!k2.length)out.push({tip:'ilce',il:il.text,ilce:ic.text,mah:ic.text+' ilçesi',g:ic.g,bb:ic.bb})}
  if(!icE.length&&!kalan.length)out.push({tip:'il',il:il.text,ilce:'',mah:il.text+' ili',g:il.g,bb:il.bb})}
 return out}
// koordinatı (yapıştırılan) çöz: "41.5935, 26.5995", Google "41.5935,26.5995", "N41.59 E26.59", 41°35'36"N ...
A.koordCoz=t=>{t=String(t||'').trim();if(!t||t.length>80)return null;
 let m=t.match(/(-?\d{1,2}[.,]\d{3,})\s*[,;\s]\s*(-?\d{1,3}[.,]\d{3,})/);
 if(m){let a=+m[1].replace(',','.'),b=+m[2].replace(',','.');if(a>=35&&a<=43&&b>=25&&b<=46)return[a,b];if(b>=35&&b<=43&&a>=25&&a<=46)return[b,a]}
 return null};
A.koordParsel=async(lat,lng)=>{A.zumGit(lat,lng,18);A.kartMesaj('Parsel getiriliyor…','<span class=not>'+lat.toFixed(6)+', '+lng.toFixed(6)+'</span>');
 try{const f=await A.tkgmKoordinat(lat,lng);if(f)A.parselGoster(f,true);else A.kartMesaj('Parsel bulunamadı','<span class=not>Bu koordinatta kadastro parseli yok.</span>')}
 catch(e){const h=A.parselHataMetni(e);A.kartMesaj(h.bas,'<div class='+(e.giris?'k-bilgi':'hata')+'>'+h.ic+'</div>','var(--hata)')}};
document.addEventListener('paste',e=>{const t=e.target;if(t&&/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)&&t.id!='hq')return;const k=A.koordCoz((e.clipboardData||window.clipboardData).getData('text'));if(k){e.preventDefault();A.koordParsel(k[0],k[1])}});
const hq=$('hq'),hs=$('hsonuc');let adaP=null,secili=0,cand=[],zam=0;
async function hizliAra(){
 const ham=hq.value.trim();if(ham.length<3){hs.style.display='none';return}
 const km=A.koordCoz(ham);
 if(km){const [la,lo]=km;cand=[{koord:[la,lo],mah:'Parseli getir',il:la.toFixed(6),ilce:lo.toFixed(6)}];secili=0;hs.innerHTML='<li data-i=0 class=on><b>Bu koordinattaki parseli getir</b><small>'+la.toFixed(6)+', '+lo.toFixed(6)+'</small></li>';hs.style.display='block';return}
 let m=ham.match(/(\d+)\s*[\/\-\.\s]\s*(\d+)\s*$/),q=ham;adaP=null;if(m){adaP=[m[1],m[2]];q=ham.slice(0,m.index)}
 const toks=nrm(q).split(' ').filter(Boolean);
 if(!toks.length){if(adaP){cand=[{merkezMah:true,mah:'Harita ortasındaki mahallede '+adaP[0]+'/'+adaP[1],il:'IKA anahtarı gerekir',ilce:''}];secili=0;hs.innerHTML='<li data-i=0 class=on><b>'+esc(cand[0].mah)+'</b><small>mahalleyi haritadan bulur</small></li>';hs.style.display='block'}else hs.style.display='none';return}
 const my=++zam;let sonuc=[];
 try{sonuc=await hiyerarsi(toks)}catch(e){}
 if(my!=zam)return;
 if(!sonuc.length){const F=await flat();sonuc=F.filter(x=>toks.every(t=>x.k.includes(t))).slice(0,9).map(x=>({mid:x.mid,il:x.il,ilce:x.ilce,mah:x.mah,ii:x.ii}))}
 cand=sonuc.slice(0,10);cand.push({adres:ham,mah:'Adres olarak ara',il:ham,ilce:''});secili=0;
 hs.innerHTML=cand.map((x,i)=>'<li data-i="'+i+'" class="'+(i?'':'on')+'"><b>'+esc(x.mah)+'</b><small>'+esc(x.il+(x.ilce?' / '+x.ilce:''))+(adaP&&x.mid?' · '+adaP[0]+'/'+adaP[1]:'')+'</small></li>').join('');
 hs.style.display='block';
}
async function sec(x){hs.style.display='none';
 if(x.merkezMah){try{const c=map.getCenter(),y=await A.ikaYer(c.lat,c.lng);if(!y){A.kartMesaj('Mahalle bulunamadı','<span class=not>Haritanın ortasında mahalle yok.</span>');return}
  const f=await A.tkgmAdaParsel(y.mid,adaP[0],adaP[1],{province:y.il,district:y.ilce,neighborhood:y.mah});if(f)A.parselGoster(f,true);else A.kartMesaj('Parsel bulunamadı','<span class=not>'+esc(y.mah+' '+adaP[0]+'/'+adaP[1])+' için kayıt yok.</span>')}catch(e){const h=A.parselHataMetni(e);A.kartMesaj(h.bas,'<div class='+(e.giris?'k-bilgi':'hata')+'>'+h.ic+'</div>','var(--hata)')}return}

 if(x.koord){A.koordParsel(x.koord[0],x.koord[1]);return}
 if(x.adres){try{const r=await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=tr&q='+encodeURIComponent(x.adres));const j=await r.json();if(j[0]){A.zumGit(+j[0].lat,+j[0].lon,16);A.durum(esc(j[0].display_name.slice(0,90)))}else A.durum('Adres bulunamadı')}catch(e){A.durum('Adres servisi yanıt vermedi')}return}
 hq.value=(x.mid?x.mah+' / ':'')+x.ilce+(x.ilce?' / ':'')+x.il+(adaP&&x.mid?' '+adaP[0]+'/'+adaP[1]:'');
 if(x.g||x.bb)A.sinirGoster(x,null);else if(x.ii)A.mahalleGit(x.ii,x.il,x.ilce,x.mah);
 if(adaP&&x.mid){try{const f=await A.tkgmAdaParsel(x.mid,adaP[0],adaP[1],{province:x.il,district:x.ilce,neighborhood:x.mah});if(f){A.parselGoster(f,true)}else A.kartMesaj('Parsel bulunamadı','<span class=not>'+esc(x.mah+' '+adaP[0]+'/'+adaP[1])+' için kayıt yok.</span>')}
  catch(e){const h=A.parselHataMetni(e);A.kartMesaj(h.bas,'<div class='+(e.giris?'k-bilgi':'hata')+'>'+h.ic+'</div>','var(--hata)')}}}
hq.addEventListener('input',hizliAra);
hq.addEventListener('keydown',e=>{const li=[...hs.querySelectorAll('li[data-i]')];if(e.key=='ArrowDown'||e.key=='ArrowUp'){e.preventDefault();secili=Math.max(0,Math.min(li.length-1,secili+(e.key=='ArrowDown'?1:-1)));li.forEach((l,i)=>l.classList.toggle('on',i==secili))}if(e.key=='Escape')hs.style.display='none'});
$('hizli').onsubmit=e=>{e.preventDefault();if(cand[secili])sec(cand[secili])};
hs.onclick=e=>{const li=e.target.closest('li[data-i]');if(li)sec(cand[+li.dataset.i])};
document.addEventListener('click',e=>{if(!$('hizli').contains(e.target))hs.style.display='none'});
// ---------- Katmanlar ----------
PNL.kat=el=>{
 let h='<h3>Harita altlığı</h3><div class=yillar id=k_baz>'+[['uydu','Uydu'],['hibrit','Hibrit'],['harita','Harita']].map(([k,t])=>'<button data-b='+k+' class="'+(A.baz==k?'on':'')+'">'+t+'</button>').join('')+'</div>';
 h+='<h3>Katmanlar</h3><div class=grup>'+Object.entries(A.katmanlar).map(([ad,g],i)=>'<div class=s><input type=checkbox id=kt'+i+' data-k="'+esc(ad)+'" '+(g.on?'checked':'')+'><label for=kt'+i+'>'+esc(ad)+'</label>'+(g.op?'<input type=range min=20 max=100 value=100 data-o="'+esc(ad)+'" title=Saydamlık>':'')+'</div>').join('')+'</div>';
 h+='<h3>Geçmiş uydu görüntüsü</h3><div class=not>Yıl seçin; ok tuşlarıyla yıllar arasında gezin. Perdeyi açınca soldaki güncel, sağdaki seçili yıl görünür.</div>';
 h+='<div class=yillar id=k_yil><button data-y="" class="'+(A.yil?'':'on')+'">Güncel</button>'+A.WB.map(([d,k])=>'<button data-y="wb:'+k+'" class="'+(A.yil=='wb:'+k?'on':'')+'">'+d.slice(0,4)+'</button>').join('')+'</div>';
 h+='<h3>En güncel uydu</h3><div class=not>Sentinel-2 (10 m, 2–5 günde bir çekim). Parsel ya da harita merkezi için son bulutsuz görüntüleri listeler; netlik parsel sınırı için yetersiz, ama son günlerde kazı, yapı, hafriyat başladı mı görülür.</div><button class="dgm tam" id=k_s2son>Son görüntüleri getir</button><div class=yillar id=k_s2l></div>';
 h+='<div class=dg style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><a class="dgm kucuk ikinci" id=k_cop target=_blank rel=noopener>Copernicus Browser</a><a class="dgm kucuk ikinci" id=k_gea target=_blank rel=noopener>Google Earth</a></div>';
 h+='<div class=not style="margin-top:6px">Sentinel-2 yıllık bulutsuz (10 m)</div><div class=yillar id=k_s2>'+[2025,2024,2023,2022,2021,2020,2019,2018,2017,2016].map(y=>'<button data-y="eox:'+y+'" class="'+(A.yil=='eox:'+y?'on':'')+'">'+y+'</button>').join('')+'</div>';
 h+='<div class=not>Landsat (30–38 m, çok eski)</div><div class=yillar id=k_ls>'+[['2000','ls:2000-12-01'],['1999','ls:1999-12-01'],['1990','ls:1989-12-01'],['1985','ls:1984-12-01']].map(([t,v])=>'<button data-y="'+v+'" class="'+(A.yil==v?'on':'')+'">'+t+'</button>').join('')+'</div>';
 h+='<label style="display:flex;gap:8px;margin-top:12px;align-items:center;cursor:pointer"><input type=checkbox id=k_perde '+(A.perdeAcik?'checked':'')+'> Perde ile karşılaştır</label>';
 el.innerHTML=h;
 $('k_baz').onclick=e=>{const b=e.target.closest('button');if(!b)return;A.bazSec(b.dataset.b);[...$('k_baz').children].forEach(x=>x.classList.toggle('on',x==b))};
 el.querySelectorAll('[data-k]').forEach(c=>c.onchange=()=>A.katAc(c.dataset.k,c.checked));
 el.querySelectorAll('[data-o]').forEach(c=>c.oninput=()=>A.katOpak(c.dataset.o,c.value/100));
 const yb=()=>[...el.querySelectorAll('[data-y]')];
 const yilSec=b=>{yb().forEach(x=>x.classList.toggle('on',x==b));A.yilSec(b.dataset.y||null);if(b.dataset.y)A.durum('Uydu görüntüsü: '+b.textContent+(A.perdeAcik?' (perde)':''));else A.durum('')};
 yb().forEach(b=>b.onclick=()=>yilSec(b));
 const merkez=()=>{const p=A.sonParsel&&A.sonParsel();if(p)return[p.lat,p.lng];const c=map.getCenter();return[c.lat,c.lng]};
 const bag=()=>{const [la,ln]=merkez(),z=Math.max(15,Math.min(18,map.getZoom()));$('k_cop').href='https://browser.dataspace.copernicus.eu/?zoom='+z+'&lat='+la.toFixed(5)+'&lng='+ln.toFixed(5);$('k_gea').href='https://earth.google.com/web/@'+la.toFixed(6)+','+ln.toFixed(6)+',0a,400d,35y,0h,0t,0r'};
 bag();$('k_cop').onmouseenter=$('k_gea').onmouseenter=bag;
 const s2Ciz=l=>{$('k_s2l').innerHTML=l.length?l.map(x=>'<button data-y="s2:'+esc(x.id)+'" title="Bulut %'+x.bulut.toFixed(1)+'" class="'+(A.yil=='s2:'+x.id?'on':'')+'">'+x.tarih+'</button>').join(''):'<span class=not>Son 6 ayda az bulutlu görüntü bulunamadı.</span>';
  $('k_s2l').querySelectorAll('[data-y]').forEach(b=>b.onclick=()=>yilSec(b))};
 if(A.s2Son)s2Ciz(A.s2Son);
 $('k_s2son').onclick=async()=>{const b=$('k_s2son'),[la,ln]=merkez();b.disabled=true;b.textContent='Aranıyor…';
  try{const bas=new Date(Date.now()-183*864e5).toISOString();
   const r=await fetch('https://planetarycomputer.microsoft.com/api/stac/v1/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({collections:['sentinel-2-l2a'],intersects:{type:'Point',coordinates:[ln,la]},datetime:bas+'/..',sortby:[{field:'datetime',direction:'desc'}],limit:12,query:{'eo:cloud_cover':{lt:25}},fields:{include:['id','properties.datetime','properties.eo:cloud_cover'],exclude:['assets','links','geometry']}})});
   if(!r.ok)throw Error('Sentinel-2 arşivi yanıt vermedi ('+r.status+')');
   const d=await r.json(),gun=new Set();
   A.s2Son=(d.features||[]).map(f=>({id:f.id,bulut:f.properties['eo:cloud_cover']||0,tarih:new Date(f.properties.datetime).toLocaleDateString('tr',{day:'2-digit',month:'2-digit',year:'2-digit'})})).filter(x=>!gun.has(x.tarih)&&gun.add(x.tarih)).slice(0,8);
   s2Ciz(A.s2Son);const ilk=$('k_s2l').querySelector('[data-y]');if(ilk){yilSec(ilk);if(map.getZoom()>16)map.setZoom(16)}
  }catch(e){$('k_s2l').innerHTML='<span class=not>'+esc(e.message)+'</span>'}
  b.disabled=false;b.textContent='Son görüntüleri getir'};
 $('k_perde').onchange=e=>{A.perdeAcik=e.target.checked;A.perdeGuncelle()};
 A.yilGez=d=>{const l=yb(),k=l.findIndex(x=>x.classList.contains('on'));const n=l[Math.max(0,Math.min(WBN,k+d))];n&&yilSec(n)};
};
const WBN=40;
document.addEventListener('keydown',e=>{if(aktif=='kat'&&A.yilGez&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName||'')){if(e.key=='ArrowLeft')A.yilGez(1);if(e.key=='ArrowRight')A.yilGez(-1)}});
// ---------- THA ----------
const sinif=e=>{if(!e)return{ad:'Tarım verisi yok',renk:'#6b7774',n:0};const v=[e[0],e[1],e[2],e[3]].filter(x=>x!=null),n=v.filter(x=>x>=50).length;
 return n>=4?{ad:'Kesin tarım',renk:'#2e7d46',n}:n==3?{ad:'Muhtemel tarım',renk:'#b5651d',n}:(n>=1||v.some(x=>x>=20))?{ad:'Kısmen',renk:'#a8561a',n}:{ad:'Tarım görünmüyor',renk:'#6b7774',n}};
const dn=m=>(m/1000).toLocaleString('tr',{maximumFractionDigits:1})+' dönüm';
const komsu=s=>!s||/^yok/.test(s)?[]:s.split('; ').map(x=>x.trim()).filter(Boolean);
let thaMk=null;
A.thaGoster=async(i,git)=>{
 const {D,E}=await A.thaVeri(),r=D[i],e=E[i],sn=sinif(e),id='t:'+i,nt=A.not.al(id),kp=komsu(r[8]);
 if(thaMk)map.removeLayer(thaMk);
 thaMk=L.circle([r[0],r[1]],{radius:Math.max(Math.sqrt(r[2]/Math.PI),8),color:'#b5651d',weight:3,fill:false,dashArray:'5 4'}).addTo(map);
 if(git)map.setView([r[0],r[1]],18);
 A.durum(esc(r[3]+' · '+r[4]+' · '+r[5])+' · '+r[0].toFixed(5)+', '+r[1].toFixed(5));
 $('kart').innerHTML='<div class=bs><div><h2>THA alanı #'+(i+1)+'</h2><small>'+esc(r[3]+' / '+r[4]+' / '+r[5])+'</small></div><button id=k_kapat>×</button></div><div class=ic>'+
 '<span class=rozet style="background:'+sn.renk+'">'+sn.ad+'</span> <span class=not>'+sn.n+'/4 okuma tarım</span>'+
 '<div class=buyuk style="color:var(--tha);margin-top:6px">'+r[2].toLocaleString('tr')+' m²</div><div class=not>'+dn(r[2])+' · parselsiz (tescil dışı) alan</div>'+
 (e?'<h4>Tarım okumaları (%)</h4><table class=k><tr><td>WorldCover 2021</td><td>'+e[0]+'</td></tr><tr><td>IO 2021 / 2022 / 2023</td><td>'+[e[1],e[2],e[3]].map(x=>x==null?'-':x).join(' / ')+'</td></tr></table>':'')+
 '<h4>Komşu parseller (60 m)</h4>'+(kp.length?'<div class=dg>'+kp.map(x=>'<span class=rozet style="background:#566360">'+esc(x)+'</span>').join('')+'</div>':'<span class=not>Çevrede parsel bulunamadı</span>')+
 '<h4>Durum ve not</h4><select id=k_durum><option value="">İncelenecek</option><option>Görsel kontrol yapıldı</option><option>HGM/TKGM eski foto istendi</option><option>Dava açılabilir</option><option>Elendi</option></select><textarea id=k_not rows=3 placeholder="Not: tanık, kullanıcı, eski foto no…" style="margin-top:5px"></textarea>'+
 '<div class=dg><button class="dgm kucuk" id=k_yil>Uydu geçmişi</button><button class="dgm kucuk ikinci" id=k_rapor>Rapor</button><button class="dgm kucuk ikinci" id=k_ai>Analiz</button><a class="dgm kucuk ikinci" style="text-decoration:none" target=_blank href="https://www.google.com/maps/@'+r[0].toFixed(6)+','+r[1].toFixed(6)+',19z/data=!3m1!1e3">Google</a></div></div>';
 $('kart').style.display='block';$('k_durum').value=nt.d||'';$('k_not').value=nt.n||'';
 const meta={b:'THA #'+(i+1),lat:r[0],lng:r[1],il:r[3],ilce:r[4],mah:r[5],thaIdx:i};
 $('k_durum').onchange=e=>A.not.yaz(id,Object.assign({d:e.target.value},meta));$('k_not').oninput=e=>A.not.yaz(id,Object.assign({n:e.target.value},meta));
 $('k_kapat').onclick=()=>{$('kart').style.display='none';if(thaMk)map.removeLayer(thaMk);thaMk=null};
 $('k_yil').onclick=()=>A.panel('kat');
 const pseudo=()=>({id,baslik:'THA #'+(i+1),q:{ilAd:r[3],ilceAd:r[4],mahalleAd:r[5],nitelik:'Parselsiz (tescil dışı) alan',mevkii:'Komşu: '+(kp.join('; ')||'yok')},alan:r[2],cevre:2*Math.PI*Math.sqrt(r[2]/Math.PI),tk:0,lat:r[0],lng:r[1],f:null});
 $('k_rapor').onclick=()=>A.rapor(pseudo());
 $('k_ai').onclick=()=>{A.analizHedef={lat:r[0],lng:r[1],id,context:{province:r[3],district:r[4],neighborhood:r[5],areaM2:r[2]}};A.panel('ai');A.analizBaslat&&A.analizBaslat()};
};
A.thaTikla=async(lat,lng)=>{
 let d;try{d=await A.thaVeri()}catch(e){return false}
 const cx=Math.floor(lat*20),cy=Math.floor(lng*20);let best=null,bd=1e9;
 for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const k of (A.G[(cx+i)+'_'+(cy+j)]||[])){const r=d.D[k],m=map.distance([lat,lng],[r[0],r[1]]),rad=Math.max(Math.sqrt(r[2]/Math.PI),14);if(m<rad&&m/rad<bd){bd=m/rad;best=k}}
 if(best==null)return false;A.thaGoster(best);return true};
A.thaYakin=async(lat,lng)=>{try{const d=await A.thaVeri();const cx=Math.floor(lat*20),cy=Math.floor(lng*20);let n=0;
 for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const k of (A.G[(cx+i)+'_'+(cy+j)]||[]))if(map.distance([lat,lng],[d.D[k][0],d.D[k][1]])<200)n++;
 if(n&&$('k_kot'))$('k_kot').insertAdjacentHTML('beforebegin','<div class=not style="margin-top:6px;color:var(--tha)">Yakınında '+n+' parselsiz THA alanı var.</div>')}catch(e){}};
PNL.tha=async el=>{
 el.innerHTML='<div class=not id=t_say>Yükleniyor…</div>';
 const {D,E}=await A.thaVeri();
 el.innerHTML='<div class=sat><div><label class=e>İl</label><select id=t_il></select></div><div><label class=e>İlçe</label><select id=t_ilce></select></div></div>'+
 '<div class=sat><div><label class=e>En az alan (m²)</label><select id=t_min><option value=0>Hepsi</option><option value=1000>1.000</option><option value=2000 selected>2.000</option><option value=5000>5.000</option><option value=10000>10.000</option><option value=50000>50.000</option></select></div><div><label class=e>Tarım</label><select id=t_sn><option value="">Hepsi</option><option value=4>Kesin</option><option value=3 selected>Kesin + muhtemel</option><option value=1>En az bir okuma</option></select></div></div>'+
 '<label class=e>Mahalle ara</label><input type=search id=t_q><div class=not id=t_say style="margin:8px 0"></div><ul class=liste id=t_ul></ul><button class="dgm ikinci tam" id=t_daha style="display:none">Daha fazla göster</button>';
 const ilw=[...new Set(D.map(r=>r[3]))].sort(tr);$('t_il').innerHTML='<option value="">Tümü</option>'+ilw.map(x=>'<option>'+esc(x)+'</option>').join('');
 const ilceler=()=>{const il=$('t_il').value;$('t_ilce').innerHTML='<option value="">Tümü</option>'+[...new Set(D.filter(r=>!il||r[3]==il).map(r=>r[4]))].sort(tr).map(x=>'<option>'+esc(x)+'</option>').join('')};ilceler();
 let sayfa=0,F=[];
 const ciz=()=>{const il=$('t_il').value,ic=$('t_ilce').value,mn=+$('t_min').value,sn=$('t_sn').value,q=nrm($('t_q').value);
  F=[];D.forEach((r,i)=>{if(r[2]<mn||(il&&r[3]!=il)||(ic&&r[4]!=ic)||(q&&!nrm(r[5]).includes(q)))return;if(sn){const s=sinif(E[i]);if(s.n<+sn&&!(+sn==1&&s.ad=='Kısmen'))return}F.push(i)});
  F.sort((a,b)=>(sinif(E[b]).n-sinif(E[a]).n)||(D[b][2]-D[a][2]));const tot=F.reduce((s,i)=>s+D[i][2],0);$('t_say').textContent=F.length.toLocaleString('tr')+' alan · toplam '+(tot/1e6).toLocaleString('tr',{maximumFractionDigits:1})+' km²';
  const lim=Math.min(F.length,100*(sayfa+1));$('t_ul').innerHTML=F.slice(0,lim).map(i=>{const r=D[i],s=sinif(E[i]);return'<li data-i="'+i+'"><div style="flex:1"><b>'+esc(r[5])+'</b><small>'+esc(r[3]+' / '+r[4])+' · '+dn(r[2])+'</small></div><span class=rozet style="background:'+s.renk+';align-self:center">'+s.ad.split(' ')[0]+'</span></li>'}).join('');
  $('t_daha').style.display=lim<F.length?'block':'none'};
 ['t_il','t_ilce','t_min','t_sn'].forEach(i=>$(i).onchange=()=>{if(i=='t_il')ilceler();sayfa=0;ciz()});$('t_q').oninput=()=>{sayfa=0;ciz()};
 $('t_daha').onclick=()=>{sayfa++;ciz()};
 $('t_ul').onclick=e=>{const li=e.target.closest('li[data-i]');if(li)A.thaGoster(+li.dataset.i,true)};ciz();
};
// ---------- Notlar ----------
PNL.not=el=>{
 const n=A.not.hepsi(),ks=Object.keys(n).filter(k=>n[k].n||n[k].d).sort((a,b)=>(n[b].t||0)-(n[a].t||0));
 const pk=A.parselKayit();
 el.innerHTML='<h3>Sorguladığım parseller ('+pk.length+')</h3><ul class=liste id=n_pk>'+(pk.length?pk.slice(0,25).map((f,i)=>{const q=f.properties;return'<li data-i='+i+'><div style="flex:1"><b>'+esc((q.mahalleAd||'')+' '+q.adaNo+'/'+q.parselNo)+'</b><small>'+esc((q.ilceAd||'')+' · '+(q.nitelik||''))+'</small></div></li>'}).join(''):'<li style="cursor:default"><small>Sorguladığınız parseller burada saklanır; tekrar sorguda TKGM\'ye gidilmez.</small></li>')+'</ul><button class="dgm ikinci tam" id=n_pgj style="margin-bottom:6px">Hepsini GeoJSON indir</button><h3>Notlarım</h3><div class=not>'+ks.length+' kayıt · bu tarayıcıda saklanır'+(A.sunucu?'':'. Sunucuya bağlanınca senkronlanır')+'.</div><ul class=liste id=n_ul>'+(ks.length?ks.map(k=>'<li data-k="'+esc(k)+'"><div style="flex:1"><b>'+esc(n[k].b||k)+'</b><small>'+esc([n[k].il,n[k].ilce,n[k].mah].filter(Boolean).join(' / '))+(n[k].d?' · '+esc(n[k].d):'')+'</small>'+(n[k].n?'<small>'+esc(n[k].n.slice(0,90))+'</small>':'')+'</div></li>').join(''):'<li style="cursor:default"><small>Henüz not yok. Bir parsele ya da THA alanına tıklayıp not yazın.</small></li>')+'</ul>'+
 '<button class="dgm ikinci tam" id=n_csv>Excel için indir (CSV)</button>'+(A.sunucu?'<button class="dgm tam" id=n_sync>XRE sunucusuna kaydet</button><div class=not id=n_msg></div>':'');
 $('n_pk').onclick=e=>{const li=e.target.closest('li[data-i]');if(li)A.parselGoster(pk[+li.dataset.i],true)};
 $('n_pgj').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({type:'FeatureCollection',features:pk.map(f=>({type:'Feature',geometry:f.geometry,properties:f.properties}))})],{type:'application/geo+json'}));a.download='sorgulanan_parseller.geojson';a.click()};
 $('n_ul').onclick=async e=>{const li=e.target.closest('li[data-k]');if(!li)return;const x=n[li.dataset.k];if(x.thaIdx!=null)A.thaGoster(x.thaIdx,true);else A.zumGit(x.lat,x.lng,18)};
 $('n_csv').onclick=()=>{const rows=[['Kayıt','İl','İlçe','Mahalle','Durum','Not','Enlem','Boylam']];ks.forEach(k=>{const x=n[k];rows.push([x.b||k,x.il||'',x.ilce||'',x.mah||'',x.d||'',(x.n||'').replace(/\s+/g,' '),x.lat||'',x.lng||''])});
  const csv='﻿'+rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='tapu_atlas_notlar.csv';a.click()};
 if(A.sunucu&&$('n_sync'))$('n_sync').onclick=()=>A.sunucu.notlariGonder(ks.map(k=>n[k]),$('n_msg'));
};
// ---------- Analiz (içeriği sunucu.js doldurur) ----------
PNL.ai=el=>{A.analizPanel?A.analizPanel(el):(el.innerHTML='<div class=not>Analiz için XRE sunucusuna bağlanmak gerekir.</div>')};
// ---------- Bilgi ----------
PNL.hak=el=>{const bt=A.ika.bitis(),dk=bt?Math.round((bt-Date.now())/6e4):null;el.innerHTML='<h3>IKA anahtarı</h3><div class=not>Parseller IKA\'dan alınır. Anahtar 12 saat geçerlidir; IKA haritasından kopyaladığınız adresi ya da yalnızca anahtarı yapıştırın.</div><input type=text id=ik_t placeholder="Anahtar ya da IKA adresi" style="margin-top:6px"><button class="dgm tam" id=ik_k>Kaydet</button><div id=ik_sd class=not style="margin-top:6px"></div><div id=ik_d class=not style="margin-top:6px">'+(A.ika.al()?(dk==null?'Anahtar kayıtlı':dk>0?'Anahtar geçerli, yaklaşık '+Math.floor(dk/60)+' sa '+dk%60+' dk kaldı':'<span class=hata>Anahtarın süresi dolmuş, yenisini yapıştırın.</span>'):'Anahtar yok. TKGM 18 Aralık 2026\'dan beri parsel sorgusu için e-Devlet girişi istediğinden, anahtarsız yalnızca arşivdeki parseller ve sistemi açık belediyelerdeki parseller gelir.')+'</div><h3>Parsel kaynakları</h3><table class=k><tr><td>IKA</td><td>'+(A.ika.gecerli()?'hazır':A.ika.al()?'süresi dolmuş':'anahtar yok')+'</td></tr><tr><td>XRE sunucusu</td><td>'+(A.sunucu?'bağlı':'bağlı değil')+'</td></tr><tr><td>XRE arşivi</td><td id=pk_arsiv>…</td></tr><tr><td>Belediye sistemleri</td><td id=pk_bel>…</td></tr><tr><td>TKGM parsel sorgusu</td><td id=pk_tkgm>'+A.tkgmDurum+'</td></tr><tr><td>Yerel kayıt</td><td>'+A.parselKayit().length+' parsel</td></tr></table><div class=not>Sıra: yerel kayıt, XRE arşivi, IKA, TKGM, belediye sistemi. Bir kaynak kapalıysa diğerine geçilir. TKGM il / ilçe / mahalle listelerini açık tutuyor, parsel sorgusunu e-Devlet girişine bağladı.</div><h3>Tapu Atlas</h3><p class=not>Parsel sorgu, THA (tespit dışı alan) araştırma ve ölçüm aracı. Her yerde 15. yakınlıktan itibaren haritaya tıklayınca parsel gelir.</p>'+
 '<h3>Kısayollar</h3><table class=k><tr><td>Esc</td><td>Ölçümü bırak</td></tr><tr><td>Backspace</td><td>Son ölçüm noktasını sil</td></tr><tr><td>← →</td><td>Geçmiş uydu yılları arasında gezin (Katman paneli)</td></tr></table>'+
 '<h3>Veri kaynakları</h3><p class=not>Parsel: IKA Harita, XRE arşivi ve belediye kent bilgi sistemleri (TKGM parsel sorgusu 18.12.2026 tarihinden beri e-Devlet girişi istiyor). İl / ilçe / mahalle sınırları: TKGM. THA ve parsel çizgileri: IKA Harita. Tarım okuması: ESA WorldCover 2021, Impact Observatory 2021–2023. Uydu: Esri, Esri Wayback, Sentinel-2 (EOX), NASA GIBS. Kot: Copernicus DEM (Open-Meteo).</p>'+
 '<h3>Uyarı</h3><p class=not>Bu araçtaki bilgiler ön araştırma içindir; resmî belge yerine geçmez. 20 yıllık kullanım kanıtı için eski hava fotoğrafı, keşif ve tanık gerekir.</p>';
 // Anahtar sunucuya da kaydedilir: bir kez girilince tüm personelin tıklama sorgusu kullanır, sizin tarayıcınıza bağlı kalmaz.
 const sunucuDurum=async()=>{if(!A.sunucu)return;try{const r=await fetch('api/ika/durum',{credentials:'same-origin'});const d=await r.json();const e=$('ik_sd');if(!e)return;
  e.innerHTML=d.var?(d.gecerli?'Sunucuda kayıtlı'+(d.kalanDk!=null?': yaklaşık '+Math.floor(d.kalanDk/60)+' sa '+d.kalanDk%60+' dk kaldı. Süre dolmadan yenisini girin.':'.'):'<span class=hata>Sunucudaki anahtarın süresi dolmuş, yenisini girin.</span>'):'Sunucuda anahtar yok: tıklama sorguları yalnızca arşivden ve belediye kaydından gelir.'}catch(x){}};
 $('ik_k').onclick=async()=>{const ham=$('ik_t').value,v=A.ika.koy(ham);
  if(!v){$('ik_d').textContent='Boş';return}
  $('ik_d').textContent='Kaydediliyor…';
  try{if(A.sunucu){const r=await fetch('api/ika/anahtar',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({anahtar:v})});const d=await r.json();if(!r.ok)throw Error(d.error||r.status)}
   $('ik_d').textContent='Kaydedildi. Haritada bir parsele tıklayın.';$('ik_t').value=''}
  catch(x){$('ik_d').innerHTML='<span class=hata>Sunucuya kaydedilemedi: '+esc(x.message)+'</span>'}
  sunucuDurum()};
 sunucuDurum();
 // sunucudaki parsel kaynaklarının anlık durumu
 const yaz=(id,t)=>{const e=$(id);if(e)e.textContent=t};
 if(A.sunucu&&A.sunucu.parselKaynak)A.sunucu.parselKaynak().then(d=>{
  if(!d){yaz('pk_arsiv','okunamadı');yaz('pk_bel','okunamadı');return}
  yaz('pk_arsiv',d.arsiv&&d.arsiv.sayi!=null?d.arsiv.sayi.toLocaleString('tr-TR')+' parsel':'okunamadı');
  yaz('pk_bel',d.belediye.sayi+' belediyede ada/parsel ile · '+d.belediye.nokta+' belediyede haritadan tıklayarak'+(d.belediye.sinirHazir?'':' (ilçe sınırları hazırlanıyor)'));
  yaz('pk_tkgm',{'giris-gerekli':'e-Devlet girişi istiyor (kapalı)','surum-degisti':'servis sürümü değişti','acik':'açık'}[d.tkgm.parsel]||(A.tkgmGirisIstiyor&&A.tkgmGirisIstiyor()?'e-Devlet girişi istiyor (kapalı)':A.tkgmDurum));
 });else{yaz('pk_arsiv','sunucu yok');yaz('pk_bel','sunucu yok')}};
setTimeout(()=>A.panel('ara'),0);
})();
