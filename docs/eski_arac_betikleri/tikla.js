/* Parsele tıkla -> TKGM'den anlık parsel bilgisi + otomatik ölçü (alan, çevre, kenar uzunlukları) + ölçüm aleti (mesafe / alan).
   Sayfada Leaflet `map` bulunmalı. Veri: TKGM herkese açık servisi (anahtar gerekmez). */
(function(){
const API='https://cbsapi.tkgm.gov.tr/megsiswebapi.v3/api/';
const css=document.createElement('style');css.textContent=`
#tb{position:absolute;z-index:1001;left:10px;bottom:106px;display:flex;flex-direction:column;gap:5px;font:600 13px system-ui,sans-serif}
#tb button{background:#0b1f4d;color:#fff;border:0;border-radius:8px;padding:8px 12px;cursor:pointer;box-shadow:0 1px 5px #0005;text-align:left}
#tb button.on{background:#ff00aa}
#pk{position:absolute;z-index:1002;right:10px;bottom:46px;width:310px;max-height:62vh;overflow:auto;background:#fff;border:1px solid #ccd;border-radius:10px;box-shadow:0 2px 12px #0005;color:#17233b;font:13px system-ui,sans-serif;display:none}
#pk .h{display:flex;align-items:center;gap:6px;padding:8px 10px;background:#ff00aa;color:#fff;border-radius:10px 10px 0 0}#pk .h b{flex:1;font-size:14px}#pk .h span{cursor:pointer;font-size:18px;padding:0 4px}
#pk .b{padding:8px 10px}#pk table{border-collapse:collapse;width:100%}#pk td{padding:2px 4px;border-bottom:1px solid #eee;vertical-align:top}#pk td:first-child{color:#667;white-space:nowrap}
#pk .big{font-size:20px;font-weight:700;color:#0b1f4d}#pk .hata{color:#b3261e}#pk h4{margin:10px 0 4px;font-size:12px;color:#667;text-transform:uppercase}
#pk .btn{display:inline-block;margin:3px 3px 0 0;padding:5px 9px;background:#eef1fb;border:1px solid #ccd;border-radius:6px;cursor:pointer;font:600 12px system-ui;color:#0b1f4d;text-decoration:none}
#ol{position:absolute;z-index:1002;left:50%;transform:translateX(-50%);top:58px;display:none;background:#0b1f4d;color:#fff;border-radius:10px;padding:8px 12px;box-shadow:0 2px 10px #0006;font:13px system-ui;text-align:center;max-width:92vw}
#ol b{font-size:18px}#ol button{font:600 12px system-ui;margin:4px 3px 0;padding:4px 9px;border:0;border-radius:6px;cursor:pointer}
.kl{background:#fff;border:1px solid #ff00aa;border-radius:4px;padding:0 3px;font:600 11px system-ui;color:#0b1f4d;white-space:nowrap;box-shadow:none}
.ml{background:#fff;border:1px solid #0b1f4d;border-radius:4px;padding:0 4px;font:600 11px system-ui;color:#0b1f4d;white-space:nowrap}
#tt{position:absolute;z-index:1003;left:50%;transform:translateX(-50%);bottom:60px;background:#222d;color:#fff;border-radius:8px;padding:6px 12px;font:13px system-ui;display:none}
@media(max-width:700px){#pk{width:auto;left:10px;max-height:48vh}#tb{bottom:106px}}
`;document.head.appendChild(css);
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const tb=document.createElement('div');tb.id='tb';tb.innerHTML='<button id=tb_p class=on>📍 Parsel bilgisi: açık</button><button id=tb_m>📏 Mesafe ölç</button><button id=tb_a>⬛ Alan ölç</button>';document.body.appendChild(tb);
const pk=document.createElement('div');pk.id='pk';document.body.appendChild(pk);
const ol=document.createElement('div');ol.id='ol';document.body.appendChild(ol);
const tt=document.createElement('div');tt.id='tt';document.body.appendChild(tt);
[tb,pk,ol].forEach(b=>['mousedown','dblclick','wheel','click','touchstart'].forEach(e=>b.addEventListener(e,ev=>ev.stopPropagation())));
const toast=(m,ms)=>{tt.textContent=m;tt.style.display='block';clearTimeout(tt._t);tt._t=setTimeout(()=>tt.style.display='none',ms||2500)};
// geometri yardımcıları
const fm=m=>m>=1000?(m/1000).toLocaleString('tr',{maximumFractionDigits:2})+' km':Math.round(m).toLocaleString('tr',{maximumFractionDigits:1})+' m';
const fa=a=>a.toLocaleString('tr',{maximumFractionDigits:1})+' m²'+(a>=1000?' ('+(a/1000).toLocaleString('tr',{maximumFractionDigits:2})+' dönüm)':'')+(a>=1e6?' = '+(a/1e6).toLocaleString('tr',{maximumFractionDigits:3})+' km²':'');
function alan(ring){ // [[lng,lat],...]
 const la0=ring.reduce((s,p)=>s+p[1],0)/ring.length,kx=111320*Math.cos(la0*Math.PI/180),ky=110540;let s=0;
 for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];s+=(a[0]*kx)*(b[1]*ky)-(b[0]*kx)*(a[1]*ky)}return Math.abs(s)/2}
const dist=(a,b)=>map.distance([a[1],a[0]],[b[1],b[0]]);
function cevre(ring){let s=0;for(let i=0;i<ring.length;i++)s+=dist(ring[i],ring[(i+1)%ring.length]);return s}
const ray=(x,y,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])c=!c}return c};
const rings=g=>g.type=='MultiPolygon'?g.coordinates.map(p=>p[0]):[g.coordinates[0]];
const icinde=(f,x,y)=>rings(f.geometry).some(r=>ray(x,y,r));
// ---- parsel bilgisi ----
let parOn=true,mode=null,fl=null,labs=L.layerGroup().addTo(map);const cache=[];let busy=false;
const setBtn=()=>{$('tb_p').className=parOn&&!mode?'on':'';$('tb_p').textContent='📍 Parsel bilgisi: '+(parOn?'açık':'kapalı');$('tb_m').className=mode=='m'?'on':'';$('tb_a').className=mode=='a'?'on':''};
$('tb_p').onclick=()=>{parOn=!parOn;if(mode)bitirOlc(true);setBtn()};
async function sorgu(lat,lng){
 for(const f of cache)if(icinde(f,lng,lat))return f;
 const r=await fetch(API+'parsel/'+lat.toFixed(6)+'/'+lng.toFixed(6));
 if(r.status==403)throw new Error('LIMIT');if(r.status==404)return null;if(!r.ok)throw new Error(r.status);
 const f=await r.json();cache.push(f);if(cache.length>40)cache.shift();return f;
}
function goster(f,lat,lng){
 const q=f.properties||{},R=rings(f.geometry);
 if(fl)map.removeLayer(fl);labs.clearLayers();
 fl=L.geoJSON(f,{style:{color:'#ff00aa',weight:3,fillColor:'#ff00aa',fillOpacity:.15}}).addTo(map);
 const ring=R[0];let A=0,C=0;R.forEach(r=>{A+=alan(r);C+=cevre(r)});
 const n=ring.length>1&&ring[0][0]==ring[ring.length-1][0]&&ring[0][1]==ring[ring.length-1][1]?ring.slice(0,-1):ring;
 if(n.length<=40)n.forEach((p,i)=>{const b=n[(i+1)%n.length],d=dist(p,b);if(d<1)return;L.marker([(p[1]+b[1])/2,(p[0]+b[0])/2],{icon:L.divIcon({className:'kl',html:fm(d),iconSize:null}),interactive:false}).addTo(labs)});
 const tk=parseFloat(String(q.alan||'').replace(/\./g,'').replace(',','.'))||0;
 const c=fl.getBounds().getCenter();
 pk.innerHTML='<div class=h><b>'+esc(q.ozet||((q.adaNo||'')+'/'+(q.parselNo||'')))+'</b><span id=pk_k>×</span></div><div class=b>'+
 '<div class=big>'+fa(A)+'</div><div style="color:#667;margin-bottom:4px">Hesaplanan alan · çevre '+fm(C)+(tk>0?' · TKGM kayıt alanı '+tk.toLocaleString('tr')+' m²':' · TKGM kayıt alanı yok')+'</div>'+
 '<table>'+[['İl / İlçe',(q.ilAd||'')+' / '+(q.ilceAd||'')],['Mahalle',q.mahalleAd],['Ada / Parsel',(q.adaNo||'')+' / '+(q.parselNo||'')],['Nitelik',q.nitelik],['Mevkii',q.mevkii],['Zemin tipi',q.zeminKmdurum],['Pafta',q.pafta],['Durum',q.durum],['Merkez koordinat',c.lat.toFixed(6)+', '+c.lng.toFixed(6)]].filter(r=>r[1]).map(r=>'<tr><td>'+r[0]+'</td><td>'+esc(r[1])+'</td></tr>').join('')+'</table>'+
 '<a class=btn target=_blank href="https://www.google.com/maps/@'+c.lat.toFixed(6)+','+c.lng.toFixed(6)+',19z/data=!3m1!1e3">Google Haritalar</a><a class=btn id=pk_c>Koordinatları kopyala</a><a class=btn id=pk_z>Parsele odaklan</a></div>';
 pk.style.display='block';
 $('pk_k').onclick=()=>{pk.style.display='none';if(fl)map.removeLayer(fl);fl=null;labs.clearLayers()};
 $('pk_c').onclick=e=>{const t=ring.map(p=>p[1].toFixed(6)+','+p[0].toFixed(6)).join('\n');navigator.clipboard&&navigator.clipboard.writeText(t);e.target.textContent='Köşe koordinatları kopyalandı'};
 $('pk_z').onclick=()=>map.fitBounds(fl.getBounds(),{maxZoom:19,padding:[60,60]});
}
async function parselTikla(e){
 if(busy)return;const lat=e.latlng.lat,lng=e.latlng.lng;
 if(map.getZoom()<15){toast('Parsel bilgisi için biraz yakınlaştırın (15 ve üstü)');return}
 busy=true;pk.style.display='block';pk.innerHTML='<div class=h style="background:#0b1f4d"><b>Parsel sorgulanıyor…</b></div>';
 try{
  const f=await sorgu(lat,lng);
  if(!f){pk.innerHTML='<div class=h style="background:#667"><b>Parsel yok</b><span id=pk_k>×</span></div><div class=b>Bu noktada TKGM kaydında parsel yok (yol, dere, tescilsiz alan olabilir).<br>Koordinat: '+lat.toFixed(6)+', '+lng.toFixed(6)+'</div>';$('pk_k').onclick=()=>pk.style.display='none'}
  else goster(f,lat,lng);
 }catch(x){
  let konum='';try{const r=window.THA_bul&&await window.THA_bul(lng,lat);if(r)konum='<br>Konum: '+esc(r.il||'')+' / '+esc(r.ilce||'')+' / '+esc(r.mah||'')}catch(z){}
  pk.innerHTML='<div class=h style="background:#b3261e"><b>'+(x.message=='LIMIT'?'TKGM günlük sınır doldu':'TKGM yanıt vermedi')+'</b><span id=pk_k>×</span></div><div class="b hata">'+(x.message=='LIMIT'?'TKGM bu internet adresi için günlük sorgu sınırını kapattı. Yarın tekrar çalışır; şimdilik <a target=_blank href="https://parselsorgu.tkgm.gov.tr/">parselsorgu.tkgm.gov.tr</a> kullanılabilir. Ölçüm aleti çalışmaya devam eder.':'Bağlantı hatası ('+esc(x.message)+').')+'</div><div class=b>Koordinat: '+lat.toFixed(6)+', '+lng.toFixed(6)+konum+'</div>';
  $('pk_k').onclick=()=>pk.style.display='none';
 }finally{busy=false}
}
// ---- ölçüm aleti ----
let pts=[],pl=null,pg=null,vm=L.layerGroup().addTo(map),dots=L.layerGroup().addTo(map);
function okuma(son){
 let h='';
 if(mode=='m'){let t=0;for(let i=1;i<pts.length;i++)t+=dist(pts[i-1],pts[i]);h=pts.length<2?'Başlangıç noktasını ve sonraki noktaları tıklayın':'Toplam mesafe<br><b>'+fm(t)+'</b>'+(pts.length>2?'<br><small>Son parça '+fm(dist(pts[pts.length-2],pts[pts.length-1]))+'</small>':'')}
 else{if(pts.length<3)h='En az 3 nokta tıklayın';else{const r=pts.map(p=>p);h='Alan<br><b>'+fa(alan(r))+'</b><br><small>Çevre '+fm(cevre(r))+'</small>'}}
 ol.innerHTML=h+'<br><button id=ol_g style="background:#fff;color:#0b1f4d">Son noktayı sil</button><button id=ol_t style="background:#ff5a5a;color:#fff">Temizle</button><button id=ol_b style="background:#ffd54a;color:#000">Bitir</button>';
 $('ol_g').onclick=()=>{pts.pop();ciz()};$('ol_t').onclick=()=>{pts=[];ciz()};$('ol_b').onclick=()=>bitirOlc(false);ol.style.display='block';
}
function ciz(){
 vm.clearLayers();dots.clearLayers();const ll=pts.map(p=>[p[1],p[0]]);
 if(mode=='m'&&ll.length>1)L.polyline(ll,{color:'#ffd54a',weight:3}).addTo(vm);
 if(mode=='a'&&ll.length>1)(ll.length>2?L.polygon:L.polyline)(ll,{color:'#ffd54a',weight:3,fillColor:'#ffd54a',fillOpacity:.2}).addTo(vm);
 ll.forEach(p=>L.circleMarker(p,{radius:4,color:'#000',weight:1,fillColor:'#fff',fillOpacity:1}).addTo(dots));
 for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];L.marker([(a[1]+b[1])/2,(a[0]+b[0])/2],{icon:L.divIcon({className:'ml',html:fm(dist(a,b)),iconSize:null}),interactive:false}).addTo(vm)}
 okuma();
}
function basla(m){if(mode==m){bitirOlc(true);return}mode=m;pts=[];vm.clearLayers();dots.clearLayers();map.doubleClickZoom.disable();map.getContainer().style.cursor='crosshair';setBtn();ciz();toast(m=='m'?'Mesafe: noktaları tıklayın':'Alan: köşeleri tıklayın')}
function bitirOlc(temizle){ // temizle=true: araçtan çık ve sil; false: aracı kapat, ölçüyü haritada bırak
 mode=null;map.doubleClickZoom.enable();map.getContainer().style.cursor='';ol.style.display='none';if(temizle){vm.clearLayers();dots.clearLayers()}setBtn()}
$('tb_m').onclick=()=>basla('m');$('tb_a').onclick=()=>basla('a');
document.addEventListener('keydown',e=>{if(!mode)return;if(e.key=='Escape')bitirOlc(true);if(e.key=='Backspace'&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName||'')){pts.pop();ciz();e.preventDefault()}});
map.on('click',e=>{
 if(mode){pts.push([e.latlng.lng,e.latlng.lat]);ciz();return}
 if(parOn)parselTikla(e);
});
})();
