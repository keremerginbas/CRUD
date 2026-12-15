/* Harita çekirdeği: altlıklar, THA/parsel karoları, geçmiş uydu yılları, yıl perdesi. Ortak nesne: window.A */
(function(){
const A=window.A={},T=AYAR.THA,NONE='data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
A.$=id=>document.getElementById(id);
// Türkçe ya da İngilizce biçimli sayıyı oku: "4.123,45", "4,123.45", "4123.45", "4123,45", 4123.45
A.sayiTR=v=>{if(typeof v=='number')return isFinite(v)?v:0;let t=String(v==null?'':v).replace(/[^\d.,-]/g,'');if(!t)return 0;
 const sv=t.lastIndexOf(','),sn=t.lastIndexOf('.');
 if(sv>-1&&sn>-1){t=sv>sn?t.replace(/\./g,'').replace(',','.'):t.replace(/,/g,'')}
 else if(sv>-1){t=/,\d{3}$/.test(t)&&(t.match(/,/g)||[]).length>1?t.replace(/,/g,''):t.replace(',','.')}
 else if(sn>-1&&((t.match(/\./g)||[]).length>1||/^\d{1,3}\.\d{3}$/.test(t)&&false))t=t.replace(/\./g,'');
 const n=parseFloat(t);return isFinite(n)?n:0};
A.esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const map=A.map=L.map('map',{maxZoom:19,zoomControl:false,attributionControl:false}).setView([39.0,35.2],6);
L.control.zoom({position:'topleft'}).addTo(map);
L.control.attribution({prefix:false,position:'bottomright'}).addTo(map);
// altlıklar
const esri='https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
A.bases={
 uydu:L.tileLayer(esri,{maxZoom:19,maxNativeZoom:18,attribution:'Esri World Imagery'}),
 hibrit:L.layerGroup([L.tileLayer(esri,{maxZoom:19,maxNativeZoom:18,attribution:'Esri World Imagery'}),L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,maxNativeZoom:13,opacity:.9})]),
 harita:L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'})
};
A.baz='uydu';A.bases.uydu.addTo(map);
A.bazSec=k=>{A.bases[A.baz].remove();A.baz=k;A.bases[k].addTo(map);A.bases[k].eachLayer&&A.bases[k].eachLayer(l=>l.bringToBack&&l.bringToBack());A.bases[k].bringToBack&&A.bases[k].bringToBack()};
// THA / parsel karoları
const pf=(src,fb)=>L.TileLayer.extend({createTile:function(c,done){const t=document.createElement('img');const u=this.getTileUrl(c);t.onload=()=>done(null,t);t.onerror=()=>{if(!t._f&&fb){t._f=1;t.src=u.replace(src,fb)}else{t.onerror=null;t.src=NONE;done(null,t)}};t.src=u;return t}});
const PF=pf('z17_parsel_1024','z17_parsel'),FBK=pf('tkgm_1024','tkgm_512');
const mk17=(d,z,op,pri,per)=>{const Tl=(o,i)=>pri?new PF(T+'tiles/'+(per?per[i]:pri)+'/{z}/{x}/{y}.png',o):L.tileLayer(T+'tiles/'+d+'/{z}/{x}/{y}.png',o);
 return[Tl({minZoom:16,maxZoom:16,tileSize:128,zoomOffset:1,opacity:op,zIndex:z,errorTileUrl:NONE},0),Tl({minZoom:17,maxZoom:17,maxNativeZoom:17,tileSize:256,opacity:op,zIndex:z,errorTileUrl:NONE},1),Tl({minZoom:18,maxZoom:18,maxNativeZoom:18,tileSize:512,zoomOffset:-1,opacity:op,zIndex:z,errorTileUrl:NONE},2),Tl({minZoom:19,maxZoom:19,maxNativeZoom:19,tileSize:1024,zoomOffset:-2,opacity:op,zIndex:z,errorTileUrl:NONE},3)]};
const opt={zIndex:4,minZoom:8,maxNativeZoom:13,maxZoom:13,tileSize:256,errorTileUrl:NONE};
const parsel=mk17('z17_parsel',3,.9,'z17_parsel_1024',['z17_parsel','z17_parsel','z17_parsel_1024','z17_parsel_1024']);
parsel[0]=L.tileLayer(T+'tiles/p_line/{z}/{x}/{y}.png',{minZoom:14,maxZoom:16,maxNativeZoom:16,tileSize:256,zIndex:3,errorTileUrl:NONE});
const GR=A.katmanlar={
 'Parsel çizgileri':{l:parsel,on:true,op:true},
 'THA sınırlandırma':{l:[L.tileLayer(T+'tiles/deg/{z}/{x}/{y}.png',{minZoom:8,maxZoom:13,tileSize:256,zIndex:5,errorTileUrl:NONE}),L.tileLayer(T+'tiles/deg_512/{z}/{x}/{y}.png',{minZoom:14,maxZoom:14,tileSize:512,zoomOffset:-1,zIndex:5,errorTileUrl:NONE}),L.tileLayer(T+'tiles/deg_1024/{z}/{x}/{y}.png',{minZoom:15,maxZoom:15,maxNativeZoom:15,tileSize:1024,zoomOffset:-2,zIndex:5,errorTileUrl:NONE}),...mk17('z17_deg',6,1)],on:true,op:true},
 'THA öncelik':{l:mk17('z17_onc',4,.85),on:false,op:true},
 'THA TKGM paftası':{l:mk17('z17_paf',2,.7),on:false,op:true},
 'TKGM parsel dolgusu':{l:[new FBK(T+'tiles/tkgm_512/{z}/{x}/{y}.png',{minZoom:14,maxZoom:14,tileSize:512,zoomOffset:-1,opacity:.55,zIndex:3,errorTileUrl:NONE}),new FBK(T+'tiles/tkgm_1024/{z}/{x}/{y}.png',{minZoom:15,maxZoom:19,maxNativeZoom:15,tileSize:1024,zoomOffset:-2,opacity:.55,zIndex:3,errorTileUrl:NONE}),...mk17('z17_tkgm',2,.7)],on:false,op:true},
 'İdari sınırlar':{l:[L.tileLayer(T+'tiles/idari/{z}/{x}/{y}.png',opt)],on:true,op:false}
};
Object.values(GR).forEach(g=>{g.l=[].concat(g.l);g.op0=1;if(g.on)g.l.forEach(l=>l.addTo(map))});
A.katAc=(ad,v)=>{const g=GR[ad];g.on=v;g.l.forEach(l=>v?l.addTo(map):map.removeLayer(l))};
A.katOpak=(ad,v)=>GR[ad].l.forEach(l=>l.setOpacity&&l.setOpacity(v));
// geçmiş uydu yılları
A.WB=[["2026-11","3692"],["2025-12","13192"],["2024-12","16453"],["2023-12","56102"],["2022-12","45134"],["2021-12","26120"],["2020-12","29260"],["2019-12","4756"],["2018-12","23448"],["2017-11","25521"],["2016-12","18966"],["2015-12","28163"],["2014-12","5844"]];
A.zaman={};
A.zamanKatman=k=>{const [t,v]=k.split(':');
 if(t=='wb')return L.tileLayer('https://wayback.maptiles.arcgis.com/arcgis/rest/services/world_imagery/wmts/1.0.0/default028mm/mapserver/tile/'+v+'/{z}/{y}/{x}',{maxZoom:19,maxNativeZoom:18,attribution:'Esri Wayback '+(A.WB.find(x=>x[1]==v)||[''])[0]});
 // en güncel Sentinel-2 sahnesi (Microsoft Planetary Computer, anahtarsız): s2:<sahne kimliği>
 if(t=='s2')return L.tileLayer('https://planetarycomputer.microsoft.com/api/data/v1/item/tiles/WebMercatorQuad/{z}/{x}/{y}@1x?collection=sentinel-2-l2a&item='+encodeURIComponent(v)+'&assets=visual&asset_bidx=visual%7C1%2C2%2C3&nodata=0&format=png',{maxZoom:19,maxNativeZoom:16,minZoom:8,attribution:'Copernicus Sentinel-2 '+v.split('_')[2].slice(0,8).replace(/(\d{4})(\d\d)(\d\d)/,'$3.$2.$1')+' · Microsoft Planetary Computer'});
 if(t=='eox')return L.tileLayer('https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless'+(v=='2016'?'':'-'+v)+'_3857/default/g/{z}/{y}/{x}.jpg',{maxZoom:19,maxNativeZoom:15,attribution:'Sentinel-2 bulutsuz '+v+' · EOX'});
 return L.tileLayer('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/'+v+'/GoogleMapsCompatible_Level12/{z}/{y}/{x}.jpg',{maxZoom:19,maxNativeZoom:12,attribution:'NASA GIBS Landsat '+v.slice(0,4)});
};
// yıl seçimi (tek katman) ve perde (soldaki güncel, sağdaki seçilen yıl)
A.yil=null;A.yilLayer=null;A.perdeAcik=false;
map.createPane('yilPane');map.getPane('yilPane').style.zIndex=250;
A.yilSec=k=>{
 if(A.yilLayer){map.removeLayer(A.yilLayer);A.yilLayer=null}
 A.yil=k;if(k){A.yilLayer=A.zamanKatman(k);A.yilLayer.options.pane='yilPane';A.yilLayer.addTo(map)}
 A.perdeGuncelle();
};
let px=.5;
A.perdeGuncelle=()=>{
 const pr=A.$('perde'),acik=A.perdeAcik&&A.yil;pr.style.display=acik?'block':'none';
 const pane=map.getPane('yilPane');
 if(!acik){pane.style.clip='';return}
 const s=map.getSize(),x=Math.round(s.x*px);A.$('pt').style.left=(x-2)+'px';A.$('ptk').style.left=x+'px';
 const nw=map.containerPointToLayerPoint([0,0]),se=map.containerPointToLayerPoint(s),c=map.containerPointToLayerPoint([x,0]);
 pane.style.clip='rect('+nw.y+'px,'+se.x+'px,'+se.y+'px,'+c.x+'px)';
};
map.on('move zoom resize viewreset',A.perdeGuncelle);
{const k=A.$('ptk');let sur=false;
 const git=e=>{const r=A.$('harita').getBoundingClientRect(),cx=(e.touches?e.touches[0].clientX:e.clientX)-r.left;px=Math.max(.05,Math.min(.95,cx/r.width));A.perdeGuncelle()};
 k.addEventListener('pointerdown',e=>{sur=true;k.setPointerCapture(e.pointerId);map.dragging.disable();e.preventDefault()});
 k.addEventListener('pointermove',e=>{if(sur)git(e)});k.addEventListener('pointerup',()=>{sur=false;map.dragging.enable()});}
// durum satırı (il/ilçe/mahalle + koordinat)
A.durum=m=>{A.$('durum').innerHTML=m};
A.zumGit=(lat,lng,z)=>map.setView([lat,lng],z||18);
})();
