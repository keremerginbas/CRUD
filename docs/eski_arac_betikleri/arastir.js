/* Araştırma paneli: THA alanına tıkla -> bilgi, komşu parseller, tarım okumaları, yıl karşılaştırma, notlar, vaka dosyası (yazdır).
   Sayfada Leaflet `map`, `wbs` (uydu tarihi select) ve `WB` (Wayback listesi) bulunmalı. */
(function(){
const css=document.createElement('style');css.textContent=`
#ak{position:absolute;z-index:1002;left:10px;top:62px;width:330px;max-height:calc(100vh - 150px);overflow:auto;background:#fff;border:1px solid #ccd;border-radius:10px;box-shadow:0 2px 12px #0005;color:#17233b;font:13px system-ui,sans-serif;display:none}
#ak .h{display:flex;align-items:center;gap:6px;padding:8px 10px;background:#0b1f4d;color:#fff;border-radius:10px 10px 0 0}#ak .h b{flex:1;font-size:14px}#ak .h span{cursor:pointer;font-size:18px;padding:0 4px}
#ak .b{padding:8px 10px}#ak table{border-collapse:collapse;width:100%}#ak td{padding:2px 4px;border-bottom:1px solid #eee;vertical-align:top}#ak td:first-child{color:#667;white-space:nowrap}
#ak .rozet{display:inline-block;padding:2px 8px;border-radius:10px;color:#fff;font-weight:600;font-size:12px}
#ak h4{margin:10px 0 4px;font-size:12px;color:#667;text-transform:uppercase}
#ak .btn{display:inline-block;margin:3px 3px 0 0;padding:5px 9px;background:#eef1fb;border:1px solid #ccd;border-radius:6px;cursor:pointer;font:600 12px system-ui;color:#0b1f4d;text-decoration:none}
#ak .btn.p{background:#0b1f4d;color:#fff}
#ak .kp{display:flex;flex-wrap:wrap;gap:4px}#ak .kp i{font-style:normal;background:#f3f4f8;border:1px solid #dde;border-radius:6px;padding:2px 6px;font-size:12px}
#ak textarea{width:100%;box-sizing:border-box;height:60px;font:inherit;border:1px solid #bbc;border-radius:6px;padding:5px}
#ak select{width:100%;font:inherit;padding:4px;border:1px solid #bbc;border-radius:6px}
#yk{position:absolute;z-index:1002;left:50%;transform:translateX(-50%);bottom:8px;display:none;background:#fff;border:1px solid #ccd;border-radius:10px;padding:5px 8px;box-shadow:0 2px 8px #0005;font:12px system-ui;max-width:96vw;overflow-x:auto;white-space:nowrap}
#yk b{margin-right:6px;color:#0b1f4d}#yk button{font:600 12px system-ui;border:1px solid #ccd;background:#eef1fb;border-radius:6px;padding:4px 7px;margin:0 2px;cursor:pointer}#yk button.on{background:#0b1f4d;color:#fff}
@media(max-width:700px){#ak{width:auto;right:10px;top:auto;bottom:50px;max-height:55vh}#yk{bottom:4px}}
`;document.head.appendChild(css);
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const ak=document.createElement('div');ak.id='ak';document.body.appendChild(ak);
const yk=document.createElement('div');yk.id='yk';document.body.appendChild(yk);
[ak,yk].forEach(b=>['mousedown','dblclick','wheel','click'].forEach(e=>b.addEventListener(e,ev=>ev.stopPropagation())));
let D=null,E=null,G=null,mark=null,cur=null;
const NOT=()=>{try{return JSON.parse(localStorage.getItem('tha_not')||'{}')}catch(e){return{}}};
const kaydet=(i,o)=>{const n=NOT();n[i]=Object.assign(n[i]||{},o);localStorage.setItem('tha_not',JSON.stringify(n))};
async function yukle(){
 if(D)return;
 D=await (await fetch('data/bos_tha.json')).json();
 try{E=await (await fetch('data/tha_ekim.json')).json()}catch(e){E={}}
 G={};D.forEach((r,i)=>{const k=Math.floor(r[0]*20)+'_'+Math.floor(r[1]*20);(G[k]=G[k]||[]).push(i)});
}
const mesafe=(a,b,c,d)=>{const x=(d-b)*111320*Math.cos(a*Math.PI/180),y=(c-a)*111320;return Math.hypot(x,y)};
function bul(lat,lng){
 const cx=Math.floor(lat*20),cy=Math.floor(lng*20);let best=null,bd=1e9;
 for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const k of (G[(cx+i)+'_'+(cy+j)]||[])){
  const r=D[k],d=mesafe(lat,lng,r[0],r[1]),rad=Math.max(Math.sqrt(r[2]/Math.PI)*1.6,40);
  if(d<rad&&d/rad<bd){bd=d/rad;best=k}}
 return best;
}
function sinif(e){
 if(!e)return{ad:'Veri yok',renk:'#889',n:0,v:[]};
 const v=[e[0],e[1],e[2],e[3]].filter(x=>x!=null);const n=v.filter(x=>x>=50).length;
 if(n>=4)return{ad:'KESİN tarım',renk:'#1b8a3a',n,v};if(n==3)return{ad:'MUHTEMEL tarım',renk:'#d98a00',n,v};
 if(n>=1||v.some(x=>x>=20))return{ad:'KISMEN',renk:'#c46a1a',n,v};return{ad:'Tarım görünmüyor',renk:'#889',n,v};
}
const dn=m=>(m/1000).toLocaleString('tr',{maximumFractionDigits:1})+' dönüm';
const komsu=s=>/^yok/.test(s||'')||!s?[]:s.split('; ').map(x=>x.trim()).filter(Boolean);
function ciz(i){
 const r=D[i],e=E[i],sn=sinif(e),n=NOT()[i]||{},kp=komsu(r[8]);cur=i;
 const gm='https://www.google.com/maps/@'+r[0].toFixed(6)+','+r[1].toFixed(6)+',19z/data=!3m1!1e3';
 ak.innerHTML='<div class=h><b>THA alanı #'+(i+1)+'</b><span id=ak_k title=Kapat>×</span></div><div class=b>'+
 '<span class=rozet style="background:'+sn.renk+'">'+sn.ad+'</span> <small style="color:#667">'+sn.n+'/4 okuma tarım</small>'+
 '<table style="margin-top:6px"><tr><td>İl / İlçe</td><td>'+esc(r[3])+' / '+esc(r[4])+'</td></tr><tr><td>Mahalle</td><td>'+esc(r[5])+'</td></tr>'+
 '<tr><td>Alan</td><td>'+r[2].toLocaleString('tr')+' m² ('+dn(r[2])+')</td></tr><tr><td>Koordinat</td><td>'+r[0].toFixed(6)+', '+r[1].toFixed(6)+'</td></tr>'+
 (e?'<tr><td>Tarım %</td><td>WorldCover 2021: <b>'+e[0]+'</b><br>IO 2021: <b>'+(e[1]==null?'-':e[1])+'</b> · 2022: <b>'+(e[2]==null?'-':e[2])+'</b> · 2023: <b>'+(e[3]==null?'-':e[3])+'</b></td></tr>':'')+
 '</table><h4>Komşu parseller (60 m çevre)</h4>'+(kp.length?'<div class=kp>'+kp.map(x=>'<i>'+esc(x)+'</i>').join('')+'</div>':'<small>Çevrede parsel bulunamadı</small>')+
 '<h4>Uydu geçmişi</h4><a class=btn id=ak_y>Yıl çubuğunu aç</a><a class=btn target=_blank href="'+gm+'">Google Haritalar</a><a class=btn id=ak_c>Koordinatı kopyala</a>'+
 '<h4>Durum ve not</h4><select id=ak_d><option value="">İncelenecek</option><option>Uygun - dava açılabilir</option><option>Görsel kontrol yapıldı</option><option>HGM/TKGM eski foto istendi</option><option>Elendi</option></select><textarea id=ak_n placeholder="Not: tanık, kullanıcı, eski foto no…" style="margin-top:4px"></textarea>'+
 '<div style="margin-top:6px"><a class="btn p" id=ak_v>Vaka dosyası (yazdır / PDF)</a><a class=btn id=ak_x>Notlarımı indir (CSV)</a></div></div>';
 $('ak_d').value=n.d||'';$('ak_n').value=n.n||'';
 $('ak_d').onchange=e=>kaydet(i,{d:e.target.value});$('ak_n').oninput=e=>kaydet(i,{n:e.target.value});
 $('ak_k').onclick=()=>{ak.style.display='none';if(mark)map.removeLayer(mark);mark=null};
 $('ak_y').onclick=yilBar;
 $('ak_c').onclick=e=>{navigator.clipboard&&navigator.clipboard.writeText(r[0].toFixed(6)+', '+r[1].toFixed(6));e.target.textContent='Kopyalandı'};
 $('ak_v').onclick=()=>vaka(i);$('ak_x').onclick=notIndir;
 ak.style.display='block';
 if(mark)map.removeLayer(mark);
 mark=L.circle([r[0],r[1]],{radius:Math.max(Math.sqrt(r[2]/Math.PI),8),color:'#ff00aa',weight:2.5,fill:false,dashArray:'5 4'}).addTo(map);
}
// yıl çubuğu: Wayback yılları + Sentinel
function yilBar(){
 const wb=typeof WB!='undefined'?WB:[];yk.innerHTML='<b>Uydu yılı</b><button data-v="" class=on>Güncel</button>'+wb.map(([d,k])=>'<button data-v="wb:'+k+'">'+d.slice(0,4)+'</button>').join('')+'<span style="color:#667"> ← → tuşları ile gez</span>';
 yk.style.display='block';
 const bs=[...yk.querySelectorAll('button')];
 const sec=b=>{bs.forEach(x=>x.classList.remove('on'));b.classList.add('on');const w=$('wb');if(w){w.value=b.dataset.v;w.dispatchEvent(new Event('change'))}};
 bs.forEach(b=>b.onclick=()=>sec(b));
 window._yilGez=d=>{const k=bs.findIndex(x=>x.classList.contains('on'));const n=bs[Math.max(0,Math.min(bs.length-1,k+d))];sec(n)};
}
document.addEventListener('keydown',e=>{if(yk.style.display=='block'&&!/INPUT|TEXTAREA|SELECT/.test((e.target.tagName||''))){if(e.key=='ArrowRight')window._yilGez(-1);if(e.key=='ArrowLeft')window._yilGez(1)}});
function notIndir(){
 const n=NOT();const rows=[['No','İl','İlçe','Mahalle','Alan m2','Enlem','Boylam','Durum','Not']];
 Object.keys(n).forEach(i=>{const r=D[i];rows.push([+i+1,r[3],r[4],r[5],r[2],r[0],r[1],n[i].d||'',(n[i].n||'').replace(/\s+/g,' ')])});
 const csv='﻿'+rows.map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(';')).join('\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='tha_notlarim.csv';a.click();
}
// vaka dosyası
const tx=(lon,z)=>(lon+180)/360*2**z,ty=(lat,z)=>(1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2*2**z;
function ızgara(urlf,lat,lon,z,boyut){
 const px=tx(lon,z)*256,py=ty(lat,z)*256,x0=Math.floor((px-boyut/2)/256),x1=Math.floor((px+boyut/2)/256),y0=Math.floor((py-boyut/2)/256),y1=Math.floor((py+boyut/2)/256);
 let h='';for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)h+='<img src="'+urlf(z,x,y)+'" style="position:absolute;left:'+(x*256-(px-boyut/2))+'px;top:'+(y*256-(py-boyut/2))+'px;width:256px;height:256px">';
 return h;
}
function vaka(i){
 const r=D[i],e=E[i],sn=sinif(e),n=NOT()[i]||{},kp=komsu(r[8]),O=location.origin+location.pathname.replace(/[^/]*$/,'');
 const B=300,z=17,wb=typeof WB!='undefined'?WB:[];
 const esri=(z,x,y)=>'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/'+z+'/'+y+'/'+x;
 const way=k=>(z,x,y)=>'https://wayback.maptiles.arcgis.com/arcgis/rest/services/world_imagery/wmts/1.0.0/default028mm/mapserver/tile/'+k+'/'+z+'/'+y+'/'+x;
 const hucre=(bas,url,ov)=>'<div class=c><div class=g style="width:'+B+'px;height:'+B+'px">'+ızgara(url,r[0],r[1],z,B)+(ov||'')+'<div class=x></div></div><div class=t>'+bas+'</div></div>';
 // parsel çizgisi: z16 karosu, 2x ölçekli
 const pz=16,ppx=tx(r[1],pz)*256,ppy=ty(r[0],pz)*256;let pov='';
 for(let a=Math.floor((ppx-B/4)/256);a<=Math.floor((ppx+B/4)/256);a++)for(let b=Math.floor((ppy-B/4)/256);b<=Math.floor((ppy+B/4)/256);b++)pov+='<img src="'+O+'tiles/p_line/16/'+a+'/'+b+'.png" style="position:absolute;left:'+((a*256-(ppx-B/4))*2)+'px;top:'+((b*256-(ppy-B/4))*2)+'px;width:512px;height:512px" onerror="this.remove()">';
 const yillar=wb.map(([d,k])=>hucre(d.slice(0,7)+' (Esri Wayback)',way(k))).join('');
 const html='<!DOCTYPE html><html lang=tr><head><meta charset=utf-8><title>THA vaka dosyası #'+(i+1)+'</title><style>body{font:13px system-ui,sans-serif;margin:18px;color:#17233b}h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:16px 0 6px;border-bottom:2px solid #0b1f4d;padding-bottom:2px}table{border-collapse:collapse}td{padding:3px 10px 3px 0;vertical-align:top}td:first-child{color:#667}.gr{display:flex;flex-wrap:wrap;gap:8px}.c{width:'+B+'px;break-inside:avoid}.g{position:relative;overflow:hidden;border:1px solid #888;background:#ddd}.x{position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;border:2px solid #ff00aa;border-radius:50%}.t{font-size:11px;text-align:center;padding:2px}.u{font-size:11px;color:#555;margin-top:14px}.no{margin-bottom:10px}@media print{.no{display:none}}</style></head><body>'+
 '<div class=no><button onclick=print()>Yazdır / PDF kaydet</button> Görseller yüklenince yazdırın. Resimlerde veri yoksa o yıl için uydu kaydı yok demektir.</div>'+
 '<h1>Tespit Dışı Alan (THA) – İnceleme Dosyası #'+(i+1)+'</h1><div>'+esc(r[3])+' / '+esc(r[4])+' / '+esc(r[5])+' mahallesi · '+new Date().toLocaleDateString('tr')+'</div>'+
 '<h2>Alan bilgisi</h2><table><tr><td>Alan</td><td>'+r[2].toLocaleString('tr')+' m² ('+dn(r[2])+')</td></tr><tr><td>Koordinat</td><td>'+r[0].toFixed(6)+', '+r[1].toFixed(6)+'</td></tr>'+
 '<tr><td>Tarım okuması</td><td>'+sn.ad+' ('+sn.n+'/4)'+(e?' · WorldCover 2021: %'+e[0]+' · IO 2021: %'+(e[1]==null?'-':e[1])+' · 2022: %'+(e[2]==null?'-':e[2])+' · 2023: %'+(e[3]==null?'-':e[3]):'')+'</td></tr>'+
 '<tr><td>Komşu parseller</td><td>'+(kp.length?kp.map(esc).join('; '):'Çevrede parsel bulunamadı (60 m)')+'</td></tr>'+
 (n.d?'<tr><td>Durum</td><td>'+esc(n.d)+'</td></tr>':'')+(n.n?'<tr><td>Not</td><td>'+esc(n.n)+'</td></tr>':'')+'</table>'+
 '<h2>Güncel görüntü ve parsel sınırları</h2><div class=gr>'+hucre('Güncel (Esri)',esri)+hucre('Güncel + parsel çizgileri',esri,pov)+'</div>'+
 '<h2>Yıllara göre uydu görüntüsü (merkez işaretli, yaklaşık '+Math.round(B*156543/2**z*Math.cos(r[0]*Math.PI/180))+' m genişlik)</h2><div class=gr>'+yillar+'</div>'+
 '<h2>Kanıt kontrol listesi</h2><table><tr><td>☐</td><td>HGM/TKGM eski hava fotoğrafı (1990–2010) talebi</td></tr><tr><td>☐</td><td>Bilirkişi keşfi (zilyetlik ve ekim izi)</td></tr><tr><td>☐</td><td>Tanık listesi / muhtarlık yazısı</td></tr><tr><td>☐</td><td>ÇKS / tarım kayıtları, vergi kaydı</td></tr><tr><td>☐</td><td>Komşu parsel malikleri ve tapu kayıtları</td></tr></table>'+
 '<div class=u>Kaynak: IKA THA katmanları, TKGM parsel verisi, Esri Wayback, ESA WorldCover 2021, Impact Observatory 2021–2023. Uydu tarımı okuması ön elemedir; 20 yıl kullanım kanıtı için eski hava fotoğrafı ve keşif gerekir.</div></body></html>';
 const w=window.open('','_blank');if(!w){alert('Açılır pencere engellendi, izin verin.');return}w.document.write(html);w.document.close();
}
// harita tıklaması
map.on('click',async e=>{
 if(!D){try{await yukle()}catch(x){return}}
 const k=bul(e.latlng.lat,e.latlng.lng);if(k!=null)ciz(k);
});
// yükleyince arka planda ısıt
setTimeout(()=>yukle().catch(()=>{}),4000);
document.addEventListener('click',e=>{const tr=e.target.closest&&e.target.closest('#lgov tr.r');if(tr&&D)setTimeout(()=>ciz(+tr.dataset.i),50)});
window.THA_ac=i=>yukle().then(()=>{ciz(i);map.setView([D[i][0],D[i][1]],18)});
})();
