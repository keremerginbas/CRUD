/* Parsel sorgusu (TKGM), kart, ölçüm aracı, kot/eğim, THA eşleştirme, notlar, rapor. */
(function(){
const A=window.A,$=A.$,esc=A.esc,map=A.map;
// ---------- veri ----------
A.veri={};
const yukle=async(ad,url)=>A.veri[ad]||(A.veri[ad]=fetch(url).then(r=>{if(!r.ok)throw Error(r.status);return r.json()}));
A.idler=()=>Promise.all([yukle('idl',AYAR.THA+'data/idler.json'),yukle('idx',AYAR.THA+'data/mahalle/index.json')]).then(([a,b])=>({IDL:a,IDX:b}));
A.ilDosya=id=>yukle('il'+id,AYAR.THA+'data/mahalle/'+id+'.json');
A.thaVeri=()=>Promise.all([yukle('tha',AYAR.THA+'data/bos_tha.json'),yukle('ekim',AYAR.THA+'data/tha_ekim.json').catch(()=>({}))]).then(([D,E])=>{
 if(!A.G){A.G={};D.forEach((r,i)=>{const k=Math.floor(r[0]*20)+'_'+Math.floor(r[1]*20);(A.G[k]=A.G[k]||[]).push(i)})}return{D,E}});
// ---------- geometri ----------
const fm=A.fm=m=>m>=1000?(m/1000).toLocaleString('tr',{maximumFractionDigits:2})+' km':Math.round(m).toLocaleString('tr')+' m';
const fa=A.fa=a=>a.toLocaleString('tr',{maximumFractionDigits:1})+' m²'+(a>=1000?' ('+(a/1000).toLocaleString('tr',{maximumFractionDigits:2})+' dönüm)':'');
// Alan: bir derecenin metre karşılığı WGS84 elipsoidine göre o enlemde hesaplanır. (Eski sabitler ekvator değeriydi;
// Türkiye enlemlerinde alanı %0,6 eksik veriyordu.)
const alan=A.alan=ring=>{const la0=ring.reduce((s,p)=>s+p[1],0)/ring.length,f=la0*Math.PI/180,e2=0.00669437999014,w=Math.sqrt(1-e2*Math.sin(f)**2),
 kx=Math.PI/180*6378137*Math.cos(f)/w,ky=Math.PI/180*6378137*(1-e2)/(w*w*w);let s=0;
 for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];s+=(a[0]*kx)*(b[1]*ky)-(b[0]*kx)*(a[1]*ky)}return Math.abs(s)/2};
const dist=A.dist=(a,b)=>map.distance([a[1],a[0]],[b[1],b[0]]);
const cevre=A.cevre=r=>{let s=0;for(let i=0;i<r.length;i++)s+=dist(r[i],r[(i+1)%r.length]);return s};
const ray=(x,y,r)=>{let c=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])c=!c}return c};
const halkalar=g=>g.type=='MultiPolygon'?g.coordinates.map(p=>p[0]):[g.coordinates[0]];
const icinde=(f,x,y)=>halkalar(f.geometry).some(r=>ray(x,y,r));
const acik=r=>r.length>1&&r[0][0]==r[r.length-1][0]&&r[0][1]==r[r.length-1][1]?r.slice(0,-1):r;
A.merkez=r=>{const n=acik(r);return[n.reduce((s,p)=>s+p[0],0)/n.length,n.reduce((s,p)=>s+p[1],0)/n.length]};
// ---------- TKGM ----------
const PC='ta_pcache';
const pcOku=()=>{try{return JSON.parse(localStorage.getItem(PC)||'[]')}catch(e){return[]}};
const onbellek=pcOku();
const pcYaz=f=>{try{const q=f.properties||{};const k=(q.mahalleId||q.mahalleAd)+':'+q.adaNo+'/'+q.parselNo;
 const l=onbellek.filter(x=>((x.properties.mahalleId||x.properties.mahalleAd)+':'+x.properties.adaNo+'/'+x.properties.parselNo)!=k);l.unshift(Object.assign({},f,{_t:Date.now()}));
 while(l.length>300)l.pop();onbellek.length=0;l.forEach(x=>onbellek.push(x));localStorage.setItem(PC,JSON.stringify(l))}catch(e){}};
A.parselKayit=()=>onbellek.slice();
A.tkgmDurum='bilinmiyor';
class Limit extends Error{}
// TKGM 18 Aralık 2026'dan beri parsel sorgusunda e-Devlet girişi (Bearer belirteci) istiyor: 401.
// İl / ilçe / mahalle listeleri açık kalmıştır. Bu engel aşılmaya çalışılmaz; diğer kaynaklara geçilir.
class Giris extends Error{}
const GK='ta_tkgm_giris';
const girisBilinen=()=>{try{return +sessionStorage.getItem(GK)>Date.now()}catch(e){return false}};
const girisYaz=()=>{A.tkgmDurum='e-Devlet girişi istiyor';try{sessionStorage.setItem(GK,String(Date.now()+18e5))}catch(e){}};
A.tkgmGirisIstiyor=()=>girisBilinen();
async function tkgm(yol){
 // giriş istediği bilinirken her tıklamada boşa istek atılmaz (30 dk sonra yeniden denenir)
 if(girisBilinen()){A.tkgmDurum='e-Devlet girişi istiyor';throw new Giris('TKGM parsel sorgusu e-Devlet girişi istiyor')}
 const r=await fetch(AYAR.TKGM+yol);
 if(r.status==401){girisYaz();throw new Giris('TKGM parsel sorgusu e-Devlet girişi istiyor')}
 if(r.status==403){let t='';try{t=await r.text()}catch(e){}
  if(/ncelleyiniz/.test(t)){A.tkgmDurum='sürüm değişti';throw new Giris('TKGM servis sürümünü değiştirdi')}
  A.tkgmDurum='sınır';throw new Limit('TKGM günlük sorgu sınırı')}
 if(r.ok)A.tkgmDurum='çalışıyor';
 if(r.status==404)return null;if(!r.ok)throw Error('TKGM '+r.status);
 const j=await r.json();return j&&j.geometry?j:null;
}
// Hiçbir kaynak parseli veremediğinde gösterilecek tek ve doğru açıklama.
A.parselHataMetni=x=>{
 if(x&&x.giris)return{bas:'Parsel alınamadı: TKGM giriş istiyor',
  ic:'TKGM, 18 Aralık 2026 güncellemesiyle parsel sorgusunu e-Devlet girişine bağladı; herkese açık sorgu artık yanıt vermiyor. Bu bir günlük sınır değildir, yarın kendiliğinden düzelmez.'+
   '<br><b>Çalışan yollar:</b> IKA anahtarı (Bilgi sekmesi) · daha önce açılmış parseller (arşiv) · sistemi açık belediyelerde ada/parsel ya da haritaya tıklama.'+
   (x.ayrinti?'<br><small>'+esc(x.ayrinti)+'</small>':'')};
 if(x&&x.bulunamadi)return{bas:'Parsel bulunamadı',ic:esc(x.message)};
 if(x&&x.limit)return{bas:'TKGM günlük sınır doldu',ic:esc(x.message)};
 return{bas:'Parsel alınamadı',ic:esc(x&&x.message||'Bilinmeyen hata')};
};
const hataKur=(e,e2,ikaHata)=>{
 const giris=e instanceof Giris||(e2&&(e2.kod=='AUTH_REQUIRED'||e2.kod=='API_CHANGED'));
 const parca=[];
 if(e2&&e2.message&&!/e-Devlet girişi/.test(e2.message))parca.push('Sunucu: '+e2.message);
 if(ikaHata)parca.push('IKA: '+ikaHata.message);
 const h=Error(giris?'TKGM parsel sorgusu e-Devlet girişi istiyor'+(parca.length?' · '+parca.join(' · '):''):(e instanceof Limit?'TKGM günlük sınır':'TKGM tarayıcıdan: '+e.message)+(parca.length?' · '+parca.join(' · '):''));
 if(giris){h.giris=true;h.ayrinti=parca.join(' · ')}else if(e instanceof Limit)h.limit=true;
 return h;
};
A.tkgmKoordinat=async(lat,lng)=>{
 for(const f of onbellek)if(icinde(f,lng,lat))return f;
 let f=null,ikaHata=null;
 if(A.sunucu&&A.sunucu.arsiv){f=await A.sunucu.arsiv(lat,lng);if(f){pcYaz(f);return f}}
 if(A.ika.gecerli()){try{f=await A.ikaParsel(lat,lng);if(f){pcYaz(f);A.sunucu&&A.sunucu.sakla&&A.sunucu.sakla(f);return f}}catch(e){ikaHata=e}}
 // 1) tarayıcıdan TKGM; 2) herhangi bir hatada (giriş şartı, günlük sınır, ağ) XRE sunucusu: TKGM ve belediye sistemleri
 try{f=await tkgm('parsel/'+lat.toFixed(6)+'/'+lng.toFixed(6))}
 catch(e){
  if(A.sunucu&&A.sunucu.koordinat){try{f=await A.sunucu.koordinat(lat,lng);if(f){pcYaz(f);return f}return null}
   catch(e2){if(e2.durum==404)return null;throw hataKur(e,e2,ikaHata)}}
  else throw hataKur(e,null,ikaHata)}
 if(f){pcYaz(f);A.sunucu&&A.sunucu.sakla&&A.sunucu.sakla(f)}return f;
};

// ---------- IKA (anahtarlı, günlük sınırı yok) ----------
const IKA='https://thamap.ikaharita.com/map/Wms';
A.ika={
 al:()=>{try{return localStorage.getItem('tha_tok')||''}catch(e){return''}},
 koy:v=>{v=String(v||'').trim().replace(/^.*access_token=/,'').replace(/&.*$/,'');try{localStorage.setItem('tha_tok',v)}catch(e){}return v},
 bitis:()=>{const t=A.ika.al();if(!t)return null;try{const p=t.split('.')[1];return JSON.parse(atob(p.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-p.length%4)%4))).exp*1000}catch(e){return null}},
 gecerli:()=>{const e=A.ika.bitis();return !!A.ika.al()&&(e==null||e>Date.now())}
};
let mahMap=null;
async function mahAd(mid){if(!mahMap){const {IDL}=await A.idler();mahMap={};for(const [ii,il] of Object.entries(IDL))for(const ic of Object.values(il.ilce))for(const [id,ad] of ic.m)mahMap[id]=[il.ad,ic.ad,ad]}return mahMap[mid]||[]}
const merc=(la,lo)=>[lo*20037508.34/180,Math.log(Math.tan((90+la)*Math.PI/360))/(Math.PI/180)*20037508.34/180];
const ters=(x,y)=>[x/20037508.34*180,(Math.atan(Math.exp(y/20037508.34*Math.PI))*360/Math.PI-90)];
const baslik=s=>String(s||'').toLocaleLowerCase('tr').replace(/(^|\s)(\S)/g,(m,a,b)=>a+b.toLocaleUpperCase('tr'));
A.ikaGfi=async(katman,lat,lng,tampon)=>{
 const [x,y]=merc(lat,lng),u=IKA+'?'+new URLSearchParams({SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetFeatureInfo',LAYERS:katman,QUERY_LAYERS:katman,INFO_FORMAT:'application/vnd.ogc.gml',SRS:'EPSG:3857',BBOX:[x-100,y-100,x+100,y+100].join(','),WIDTH:256,HEIGHT:256,X:128,Y:128,FEATURE_COUNT:1,BUFFER:tampon||3,access_token:A.ika.al()});
 const r=await fetch(u);if(!r.ok)throw Error('IKA '+r.status);
 const x2=new DOMParser().parseFromString(await r.text(),'text/xml'),m=x2.getElementsByTagNameNS('*','featureMember')[0];if(!m)return null;
 const o={};[...m.firstElementChild.children].forEach(c=>{if(c.children.length==0)o[c.localName]=c.textContent});return o};
// bir noktanın il / ilçe / mahallesi (mahalle kimliği TKGM ile aynıdır)
A.ikaYer=async(lat,lng)=>{if(!A.ika.gecerli())throw Error('IKA anahtarı gerekli (Bilgi sekmesi)');
 const m=await A.ikaGfi('tha:mahalle',lat,lng),i=await A.ikaGfi('tha:ilce',lat,lng);if(!m||!i)return null;
 const l=await A.ikaGfi('tha:il',lat,lng).catch(()=>null);
 return{mid:+m.id,mah:baslik(m.ad),ilceId:+(m.ilce_id||i.id),ilce:baslik(i.ad),ilId:+(i.il_id||(l&&l.id)),il:baslik(l&&l.ad)||''}};
A.ikaParsel=async(lat,lng)=>{
 const [x,y]=merc(lat,lng),u=IKA+'?'+new URLSearchParams({SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetFeatureInfo',LAYERS:'tha:parseller',QUERY_LAYERS:'tha:parseller',INFO_FORMAT:'application/vnd.ogc.gml',SRS:'EPSG:3857',BBOX:[x-60,y-60,x+60,y+60].join(','),WIDTH:256,HEIGHT:256,X:128,Y:128,FEATURE_COUNT:3,BUFFER:2,access_token:A.ika.al()});
 const r=await fetch(u);if(r.status==401||r.status==403||r.status==500)throw Error('IKA anahtarı geçersiz ya da süresi dolmuş');if(!r.ok)throw Error('IKA '+r.status);
 const x2=new DOMParser().parseFromString(await r.text(),'text/xml');
 const ms=[...x2.getElementsByTagNameNS('*','featureMember')];if(!ms.length)return null;
 let best=null;
 for(const m of ms){const f=m.firstElementChild,o={};[...f.children].forEach(c=>{if(c.children.length==0)o[c.localName]=c.textContent});
  const co=f.getElementsByTagNameNS('*','coordinates')[0];if(!co)continue;
  const ring=co.textContent.trim().split(/\s+/).map(p=>{const[a,b]=p.split(',').map(Number);return ters(a,b)});
  const feat={type:'Feature',geometry:{type:'Polygon',coordinates:[ring]},properties:o,_o:o};
  if(ray(lng,lat,ring)){best=feat;break}if(!best)best=feat}
 if(!best)return null;const o=best._o;let n=await mahAd(o.tapumahalleref);if(!n[2]){try{const y=await A.ikaYer(lat,lng);if(y)n=[y.il,y.ilce,y.mah]}catch(e){}}
 const ka=parseFloat(o.kadastroalan)||0;
 best.properties={ilAd:baslik(n[0]),ilceAd:baslik(n[1]),mahalleAd:baslik(n[2]),mahalleId:+o.tapumahalleref||undefined,adaNo:o.adano,parselNo:o.parselno,nitelik:baslik(o.tapucinsaciklama),alan:ka?String(ka.toFixed(2)).replace('.',','):'',ozet:(baslik(n[2])||'')+'-'+o.adano+'/'+o.parselno,kaynak:'IKA'};
 return best;
};
A.tkgmAdaParsel=async(mid,ada,par,adlar)=>{
 const c=onbellek.find(x=>String(x.properties.mahalleId)==String(mid)&&String(x.properties.adaNo)==String(ada)&&String(x.properties.parselNo)==String(par));if(c)return c;
 try{const f=await tkgm('parsel/'+mid+'/'+ada+'/'+par);if(f){pcYaz(f);A.sunucu&&A.sunucu.sakla&&A.sunucu.sakla(f)}return f}
 catch(e){
  // sunucu: arşiv, TKGM ve (listede varsa) belediyenin kendi sistemi
  if(A.sunucu&&A.sunucu.adaParsel&&adlar&&adlar.province&&adlar.district&&adlar.neighborhood){
   try{const f=await A.sunucu.adaParsel(mid,ada,par,adlar);if(f){if(!f.properties.mahalleId)f.properties.mahalleId=+mid||undefined;pcYaz(f)}return f}
   catch(e2){if(e2.durum==404){if(/belediye/i.test(e2.message)){const h=Error(e2.message);h.bulunamadi=true;throw h}return null}throw hataKur(e,e2,null)}}
  throw hataKur(e,null,null)}
};
// ---------- parsel katmanı ve kart ----------
let pl=null;const et=L.layerGroup().addTo(map);let son=null;
A.sonParsel=()=>son;
A.parselCiz=f=>{
 if(pl)map.removeLayer(pl);et.clearLayers();
 pl=L.geoJSON(f,{style:{color:'#b5174f',weight:3,fillColor:'#b5174f',fillOpacity:.14}}).addTo(map);
 const R=halkalar(f.geometry),n=acik(R[0]);
 if(n.length<=80)n.forEach((p,i)=>{const b=n[(i+1)%n.length],d=dist(p,b);if(d<1)return;L.marker([(p[1]+b[1])/2,(p[0]+b[0])/2],{icon:L.divIcon({className:'kl',html:fm(d),iconSize:null}),interactive:false}).addTo(et)});
};
A.parselTemizle=()=>{if(pl)map.removeLayer(pl);pl=null;et.clearLayers();son=null;$('kart').style.display='none';A.parselDegisti&&A.parselDegisti(null)};
A.parselGoster=(f,odak)=>{
 const q=f.properties||{},R=halkalar(f.geometry);let AA=0,CC=0;R.forEach(r=>{AA+=alan(r);CC+=cevre(r)});
 A.analizHedef=null;A.parselCiz(f);if(odak)map.fitBounds(pl.getBounds(),{maxZoom:19,padding:[80,80]});
 const c=A.merkez(R[0]),tk=(()=>{const t=A.sayiTR(q.alan);if(!(t>0)||AA<5||(t>AA*0.2&&t<AA*5))return t>0?t:0;
  // biçim belirsizse (ör. "10.132" ya da "4,123") ayraçsız oku; o da çizimle uyuşmazsa tapu alanı kullanılmaz
  const alt=parseFloat(String(q.alan).replace(/[^\d]/g,''));return alt>AA*0.5&&alt<AA*2?alt:0})();
 const id='p:'+(q.mahalleId||q.mahalleAd)+':'+q.adaNo+'/'+q.parselNo;
 son={f,q,id,alan:AA,cevre:CC,lng:c[0],lat:c[1],tk,baslik:q.ozet||(q.adaNo+'/'+q.parselNo)};
 A.durum(esc((q.ilAd||'')+' · '+(q.ilceAd||'')+' · '+(q.mahalleAd||''))+' · '+c[1].toFixed(5)+', '+c[0].toFixed(5));
 const nt=A.not.al(id);
 $('kart').innerHTML='<div class=bs><div><h2>'+esc(son.baslik)+'</h2><small>'+esc((q.ilAd||'')+' / '+(q.ilceAd||'')+' / '+(q.mahalleAd||''))+'</small></div><button id=k_kapat title=Kapat>×</button></div><div class=ic>'+
 (q.nitelik?'<span class=rozet style="background:var(--vurgu)">'+esc(q.nitelik)+'</span> ':'')+'<div class=buyuk>'+fa(tk>0?tk:AA)+'</div><div class=not>Ada '+esc(q.adaNo||'-')+' · Parsel '+esc(q.parselNo||'-')+' · '+(tk>0?(q.kaynak=='belediye'?(q.alanKaynak=='çizimden hesaplandı'?'çizimden hesaplanan alan (belediye kaydında alan yok)':'belediye kaydındaki alan'):'tapu yüzölçümü')+(Math.abs(AA-tk)/tk>.005?' <span class="alan-fark'+(Math.abs(AA-tk)/tk>.03?' buyuk-fark':'')+'" title="Haritadaki çizimden hesaplanan alan; fark ölçü/projeksiyon kaynaklıdır, resmî alan tapudakidir.">çizim '+fa(AA)+' ('+(AA>tk?'+':'')+((AA-tk)/tk*100).toFixed(1)+'%)</span>':''):'çizimden hesaplanan (tapu alanı gelmedi)')+'</div>'+
 (q.kaynak=='belediye'?'<div class=k-kaynak title="'+esc(q.kaynakNot||'')+'">Sınır: '+(q.kaynakUrl?'<a target=_blank rel="noopener noreferrer" href="'+esc(q.kaynakUrl)+'">':'')+esc(String(q.kaynakAd||'belediye kaydı').replace(/\s*\(.*$/,''))+(q.kaynakUrl?'</a>':'')+' · TKGM giriş istediği için belediye kaydı kullanıldı'+(q.alanKaynak=='çizimden hesaplandı'?' · alan çizimden':'')+'</div>':'')+
 '<div id=k_oto class=k-oto></div><div id=k_ek class=k-ek></div>'+'<div class=k-iy><div class=k-iy-b>İmar ve yapılaşma</div><div id=k_imar></div><div id=k_yapi_oz class=not>Hesaplanıyor…</div><div id=k_kot class=not></div></div>'+
 '<div class=k-ana><button class=dgm id=k_imar_b>İmar</button><button class=dgm id=k_3b>3B görünüm</button><button class=dgm id=k_rapor>Rapor</button></div>'+
 '<div class=k-iki><button id=k_yapi>Yapılaşma</button><button id=k_gunes>Güneş</button><button id=k_kot_b>Kot ve eğim</button><button id=k_ai>Analiz</button><button id=k_deger>Değerleme</button><button id=k_cevre>Çevre · Risk</button></div><div id=k_ek_dg class=k-iki></div>'+
 '<details class=k-acil><summary>Diğer işlemler</summary><div class=k-iki><button id=k_koord>Koordinat · DXF</button><button id=k_earth>Google Earth</button><button id=k_yil>Uydu geçmişi</button><button id=k_kenar>Kenar ölçüleri</button><button id=k_link>Bağlantı</button><button id=k_kop>Köşeleri kopyala</button><button id=k_gj>GeoJSON</button><button id=k_kml>KML</button>'+(q.mahalleId?'<a target=_blank rel=noopener href="https://parselsorgu.tkgm.gov.tr/#ara/idari/'+q.mahalleId+'/'+q.adaNo+'/'+q.parselNo+'">TKGM\'de aç</a>':'')+'<a target=_blank rel=noopener href="https://www.google.com/maps/@'+c[1].toFixed(6)+','+c[0].toFixed(6)+',19z/data=!3m1!1e3">Google Haritalar</a></div></details>'+
 '<details class=k-acil><summary>Tapu ayrıntıları</summary><table class=k>'+[['Ada / Parsel',(q.adaNo||'')+' / '+(q.parselNo||'')],['Nitelik',q.nitelik],['Mevkii',q.mevkii],['Zemin',q.zeminKmdurum],['Pafta',q.pafta],['Durum',q.durum]].filter(r=>r[1]).map(r=>'<tr><td>'+r[0]+'</td><td>'+esc(r[1])+'</td></tr>').join('')+'</table></details>'+
 '<details class=k-acil'+(nt.n||nt.d?' open':'')+'><summary>Not ve durum'+(nt.d?' · '+esc(nt.d):'')+'</summary><select id=k_durum><option value="">İncelenecek</option><option>Görüşülüyor</option><option>Uygun</option><option>Elendi</option></select><textarea id=k_not rows=3 placeholder="Not yazın…" style="margin-top:5px"></textarea></details></div>';
 $('kart').style.display='block';$('k_durum').value=nt.d||'';$('k_not').value=nt.n||'';
 $('k_durum').onchange=e=>A.not.yaz(id,{d:e.target.value,b:son.baslik,lat:son.lat,lng:son.lng,il:q.ilAd,ilce:q.ilceAd,mah:q.mahalleAd});
 $('k_not').oninput=e=>A.not.yaz(id,{n:e.target.value,b:son.baslik,lat:son.lat,lng:son.lng,il:q.ilAd,ilce:q.ilceAd,mah:q.mahalleAd});
 $('k_kapat').onclick=A.parselTemizle;
 $('k_kot_b').onclick=()=>A.kotGoster(son);
 $('k_deger').onclick=()=>A.panel('deger');$('k_cevre').onclick=()=>A.panel('cevre');
 $('k_imar_b').onclick=()=>A.imarAc?A.imarAc(son,true):A.imarSorgu(son);
 A.imarKart&&A.imarKart(son);
 $('k_kenar').onclick=()=>{if(map.hasLayer(et))map.removeLayer(et);else et.addTo(map)};
 $('k_yil').onclick=()=>A.panel('kat');
 $('k_yapi').onclick=()=>A.panel('yapi');
 $('k_gunes').onclick=()=>A.panel('gunes');
 $('k_3b').onclick=()=>A.ucb?A.ucb.ac(son,'dis'):A.panel('ucb');
 $('k_earth').onclick=()=>A.ucb?A.ucb.ac(son,'earth'):A.panel('ucb');
 A.yapiOzet&&A.yapiOzet(son);
 A.parselDegisti&&A.parselDegisti(son);
 $('k_ai').onclick=()=>{A.panel('ai');A.analizBaslat&&A.analizBaslat()};
 $('k_rapor').onclick=e=>A.raporBaslat(son,e.currentTarget,'pdf');
 $('k_koord').onclick=()=>A.koordAc&&A.koordAc(son);
 $('k_gj').onclick=()=>indir(son.baslik.replace(/[^\w\-]+/g,'_')+'.geojson','application/geo+json',JSON.stringify(Object.assign({},f,{properties:Object.assign({},q,{hesaplananAlan:Math.round(AA*10)/10})}),null,1));
 $('k_kml').onclick=()=>indir(son.baslik.replace(/[^\w\-]+/g,'_')+'.kml','application/vnd.google-earth.kml+xml',kml(son));
 $('k_link').onclick=e=>{const u=location.origin+location.pathname+'#k='+son.lat.toFixed(6)+','+son.lng.toFixed(6)+',19';navigator.clipboard&&navigator.clipboard.writeText(u);history.replaceState(null,'','#k='+son.lat.toFixed(6)+','+son.lng.toFixed(6)+',19');e.target.textContent='Kopyalandı'};
 $('k_kop').onclick=e=>{const t=acik(R[0]).map(p=>p[1].toFixed(6)+','+p[0].toFixed(6)).join('\n');navigator.clipboard&&navigator.clipboard.writeText(t);e.target.textContent='Kopyalandı'};
 A.thaYakin&&A.thaYakin(c[1],c[0],AA);
};
// ---------- imar / plan durumu (ÇŞİDB halka açık WMS: çevre düzeni planları) ----------
A.imarSorgu=async p=>{
 const kutu={};kutu.innerHTML='Plan verisi sorgulanıyor…';
 try{
  const S=await yukle('cdp',AYAR.THA+'data/cdp_wms.json');
  const vk=S.filter(s=>p.lng>=s.bb[0]&&p.lng<=s.bb[2]&&p.lat>=s.bb[1]&&p.lat<=s.bb[3]);
  const d=0.0004,bb=(p.lat-d)+','+(p.lng-d)+','+(p.lat+d)+','+(p.lng+d);
  const sor=async(s,ly)=>{const u=(A.sunucuVar?'api/cdp/'+s.k+'?':'https://tucbs-public-api.csb.gov.tr/csb_cdp_'+s.k+'_wms?')+new URLSearchParams({SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetFeatureInfo',LAYERS:ly,QUERY_LAYERS:ly,INFO_FORMAT:'text/xml',CRS:'EPSG:4326',BBOX:bb,WIDTH:101,HEIGHT:101,I:50,J:50,FEATURE_COUNT:5});
   const r=await fetch(u);if(!r.ok)return[];const x=new DOMParser().parseFromString(await r.text(),'text/xml');return[...x.getElementsByTagNameNS('*','FIELDS')].map(f=>{const o={};[...f.attributes].forEach(a=>{if(!/^(shape|objectid|fid|id$)/i.test(a.name)&&a.value&&a.value.trim()&&a.value!='0'&&!/^\d+(\.\d+)?$/.test(a.value))o[a.name]=a.value});return o}).filter(o=>Object.keys(o).length)};
  const bul=[];
  await Promise.all(vk.map(async s=>{
   const L=s.L,grup=[];for(let i=0;i<L.length;i+=10)grup.push(L.slice(i,i+10));
   await Promise.all(grup.map(async g=>{let r=[];try{r=await sor(s,g.map(x=>x[0]).join(','))}catch(e){}
    if(!r.length)return;
    await Promise.all(g.map(async l=>{try{const q=await sor(s,l[0]);q.forEach(o=>bul.push({plan:s.t,katman:l[1],o}))}catch(e){}}))}))}));
  p.imar=bul;A.yapi&&A.yapi.guncelle&&A.yapi.guncelle();
  if(!vk.length){kutu.innerHTML='<span class=not>Bu konum için halka açık plan verisi yok.</span>'}
  else if(!bul.length){kutu.innerHTML='<span class=not>Bu noktada plan katmanı bulunamadı ('+vk.length+' plan alanı tarandı).</span>'}
  else kutu.innerHTML=bul.slice(0,12).map(b=>'<div style="margin:5px 0;padding:6px 8px;background:var(--zemin2,#f1efe9);border-radius:6px"><b>'+esc(b.katman)+'</b><br><small>'+Object.entries(b.o).map(([k,v])=>esc(k+': '+v)).join(' · ')+'</small></div>').join('')+'<div class=not style="margin-top:4px">Kaynak: ÇŞİDB çevre düzeni planı (1/25.000–1/100.000). Parsel bazlı uygulama imar planı (1/1000) değildir.</div>';
  kutu.innerHTML+='<div style="margin-top:6px"><a target=_blank href="https://mekansalplan.csb.gov.tr/">e-Plan\'da kesin imar durumuna bak</a> · <a target=_blank href="https://www.turkiye.gov.tr/cevre-sehircilik-iklim-degisikligi-imar-durum-sorgulama">e-Devlet imar durumu</a></div>';
 }catch(e){kutu.innerHTML='<span class=hata>Plan servisi yanıt vermedi: '+esc(e.message)+'</span>'}
};
const indir=(ad,tip,ic)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([ic],{type:tip}));a.download=ad;a.click()};
const kml=p=>{const R=halkalar(p.f.geometry);return'<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>'+esc(p.baslik)+'</name><description>'+esc((p.q.nitelik||'')+' · '+Math.round(p.alan)+' m²')+'</description><Polygon><outerBoundaryIs><LinearRing><coordinates>'+R[0].map(c=>c[0]+','+c[1]+',0').join(' ')+'</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>'};
A.kartMesaj=(b,m,renk)=>{$('kart').innerHTML='<div class=bs><div><h2 style="font-size:17px;color:'+(renk||'inherit')+'">'+b+'</h2></div><button id=k_kapat>×</button></div><div class=ic>'+m+'</div>';$('kart').style.display='block';$('k_kapat').onclick=()=>$('kart').style.display='none'};
// ---------- kot ve eğim ----------
A.kotGoster=async p=>{
 const kutu=$('k_kot')||document.createElement('div');kutu.textContent='Yükseklik verisi alınıyor…';
 try{
  let n=acik(halkalar(p.f.geometry)[0]);if(n.length>60){const adim=Math.ceil(n.length/60);n=n.filter((_,i)=>i%adim==0)}
  const pts=[...n,[p.lng,p.lat]];
  const r=await fetch(AYAR.YUKSEKLIK+'?latitude='+pts.map(x=>x[1].toFixed(5)).join(',')+'&longitude='+pts.map(x=>x[0].toFixed(5)).join(','));
  if(!r.ok)throw Error(r.status);const z=(await r.json()).elevation;if(!z||z.length!=pts.length)throw Error('veri yok');
  const kx=111320*Math.cos(p.lat*Math.PI/180),ky=110540,xy=pts.map((q,i)=>[(q[0]-p.lng)*kx,(q[1]-p.lat)*ky,z[i]]);
  const N=xy.length,sx=xy.reduce((s,a)=>s+a[0],0),sy=xy.reduce((s,a)=>s+a[1],0),sz=xy.reduce((s,a)=>s+a[2],0),sxx=xy.reduce((s,a)=>s+a[0]*a[0],0),syy=xy.reduce((s,a)=>s+a[1]*a[1],0),sxy=xy.reduce((s,a)=>s+a[0]*a[1],0),sxz=xy.reduce((s,a)=>s+a[0]*a[2],0),syz=xy.reduce((s,a)=>s+a[1]*a[2],0);
  // z = a x + b y + c  (en küçük kareler)
  const M=[[sxx,sxy,sx,sxz],[sxy,syy,sy,syz],[sx,sy,N,sz]];
  for(let i=0;i<3;i++){let k=i;for(let j=i+1;j<3;j++)if(Math.abs(M[j][i])>Math.abs(M[k][i]))k=j;[M[i],M[k]]=[M[k],M[i]];for(let j=i+1;j<3;j++){const f=M[j][i]/M[i][i];for(let l=i;l<4;l++)M[j][l]-=f*M[i][l]}}
  const c=M[2][3]/M[2][2],b=(M[1][3]-M[1][2]*c)/M[1][1],a=(M[0][3]-M[0][1]*b-M[0][2]*c)/M[0][0];
  const egim=Math.hypot(a,b)*100,yon=(Math.atan2(-a,-b)*180/Math.PI+360)%360,yonler=['Kuzey','Kuzeydoğu','Doğu','Güneydoğu','Güney','Güneybatı','Batı','Kuzeybatı'];
  const kor=z.slice(0,-1),mn=Math.min(...kor),mx=Math.max(...kor);
  p.kot={ort:z[z.length-1],min:mn,max:mx,egim,yon:egim<1?'Düz':yonler[Math.round(yon/45)%8],koseler:n.map((q,i)=>({lng:q[0],lat:q[1],z:kor[i]}))};
  // köşe kotları haritada (en düşük mavi, en yüksek kırmızı)
  if(son&&son.id==p.id)p.kot.koseler.forEach(k=>L.marker([k.lat,k.lng],{icon:L.divIcon({className:'kk'+(k.z==mn?' alt':k.z==mx?' ust':''),html:k.z.toFixed(1)+' m',iconSize:null}),interactive:false}).addTo(et));A.yapi&&A.yapi.guncelle&&A.yapi.guncelle();
  kutu.innerHTML='<table class=k><tr><td>Merkez kotu</td><td>'+Math.round(z[z.length-1])+' m</td></tr><tr><td>Köşe kotları</td><td>'+Math.round(mn)+' – '+Math.round(mx)+' m (fark '+(mx-mn).toFixed(1)+' m) · haritada köşelere yazıldı</td></tr><tr><td>Ortalama eğim</td><td>%'+egim.toFixed(1)+' ('+(Math.atan(egim/100)*180/Math.PI).toFixed(1)+'°)</td></tr><tr><td>Bakı</td><td>'+p.kot.yon+'</td></tr></table><div class=not>Veri: Copernicus DEM (yaklaşık 30 m çözünürlük); küçük parsellerde köşe kotları yaklaşıktır, proje için halihazır harita ya da nivelman ölçüsü gerekir.</div>';
 }catch(e){kutu.innerHTML='<span class=hata>Yükseklik verisi alınamadı ('+esc(e.message)+').</span>'}
};
// ---------- ölçüm ----------
let mod=null,pts=[],vm=L.layerGroup().addTo(map),dots=L.layerGroup().addTo(map),parOn=true;
const olc=$('olc');
function olcCiz(){
 vm.clearLayers();dots.clearLayers();const ll=pts.map(p=>[p[1],p[0]]);
 if(mod=='m'&&ll.length>1)L.polyline(ll,{color:'#e8c27a',weight:3}).addTo(vm);
 if(mod=='a'&&ll.length>1)(ll.length>2?L.polygon:L.polyline)(ll,{color:'#e8c27a',weight:3,fillColor:'#e8c27a',fillOpacity:.22}).addTo(vm);
 ll.forEach(p=>L.circleMarker(p,{radius:4,color:'#000',weight:1,fillColor:'#fff',fillOpacity:1}).addTo(dots));
 for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];L.marker([(a[1]+b[1])/2,(a[0]+b[0])/2],{icon:L.divIcon({className:'ml',html:fm(dist(a,b)),iconSize:null}),interactive:false}).addTo(vm)}
 let h;
 if(mod=='m'){let t=0;for(let i=1;i<pts.length;i++)t+=dist(pts[i-1],pts[i]);h=pts.length<2?'Noktaları tıklayın':'Toplam mesafe<br><b>'+fm(t)+'</b>'}
 else h=pts.length<3?'Köşeleri tıklayın (en az 3)':'Alan<br><b>'+fa(alan(pts))+'</b><br><small>Çevre '+fm(cevre(pts))+'</small>';
 olc.innerHTML=h+'<br><button id=o_g>Son noktayı sil</button><button id=o_t>Temizle</button><button id=o_b>Bitir</button>';olc.style.display='block';
 $('o_g').onclick=()=>{pts.pop();olcCiz()};$('o_t').onclick=()=>{pts=[];olcCiz()};$('o_b').onclick=()=>olcBitir(false);
}
function butonlar(){$('a_pbilgi').classList.toggle('on',parOn&&!mod);$('a_mesafe').classList.toggle('on',mod=='m');$('a_alan').classList.toggle('on',mod=='a')}
function olcBasla(m){if(mod==m){olcBitir(true);return}mod=m;pts=[];map.doubleClickZoom.disable();map.getContainer().style.cursor='crosshair';butonlar();olcCiz()}
function olcBitir(sil){mod=null;map.doubleClickZoom.enable();map.getContainer().style.cursor='';olc.style.display='none';if(sil){vm.clearLayers();dots.clearLayers()}butonlar()}
$('a_mesafe').onclick=()=>olcBasla('m');$('a_alan').onclick=()=>olcBasla('a');
$('a_pbilgi').onclick=()=>{parOn=!parOn;if(mod)olcBitir(true);$('a_pbilgi').textContent=parOn?'Parsel getir':'Parsel getir (kapalı)';butonlar()};
$('a_konum').onclick=()=>navigator.geolocation?navigator.geolocation.getCurrentPosition(p=>{A.zumGit(p.coords.latitude,p.coords.longitude,18);L.circleMarker([p.coords.latitude,p.coords.longitude],{radius:7,color:'#fff',fillColor:'#1a73e8',fillOpacity:1,weight:3}).addTo(map)},()=>A.durum('Konum izni verilmedi')):0;
document.addEventListener('keydown',e=>{if(!mod)return;if(e.key=='Escape')olcBitir(true);if(e.key=='Backspace'&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName||'')){pts.pop();olcCiz();e.preventDefault()}});
['mousedown','dblclick','wheel','click','touchstart'].forEach(e=>['olc','kart','araccub','ust','ucb'].forEach(i=>$(i).addEventListener(e,ev=>ev.stopPropagation())));
let mesgul=false;
map.on('click',async e=>{
 const lat=e.latlng.lat,lng=e.latlng.lng;
 if(mod){pts.push([lng,lat]);olcCiz();return}
 // THA alanı mı?
 if(A.thaTikla&&await A.thaTikla(lat,lng))return;
 if(!parOn||mesgul)return;
 if(map.getZoom()<15){A.durum('Parsel için biraz yakınlaştırın (15 ve üstü)');A.kartMesaj('Biraz yakınlaştırın','<span class=not>Parsel sorgusu için harita 15 ve üstü yakınlıkta olmalı (şu an '+map.getZoom()+'). Tekerlekle yakınlaştırıp tekrar tıklayın.</span>');return}
 mesgul=true;A.kartMesaj('Parsel sorgulanıyor…','<span class=not>Arşiv, IKA ve belediye kaynaklarına bakılıyor</span>');
 try{const f=await A.tkgmKoordinat(lat,lng);
  if(!f){A.kartMesaj('Parsel yok','<span class=not>Bu noktada kayıtlı parsel bulunamadı (yol, dere ya da tescilsiz alan olabilir).<br>Koordinat '+lat.toFixed(6)+', '+lng.toFixed(6)+'</span>')}
  else A.parselGoster(f)}
 catch(x){const m=A.parselHataMetni(x);A.kartMesaj(m.bas,'<div class='+(x.giris?'k-bilgi':'hata')+'>'+m.ic+'</div><div class=k-koord>Koordinat '+lat.toFixed(6)+', '+lng.toFixed(6)+(x.giris?'':'. Ara panelinden il/ilçe/mahalle + ada/parsel ile de sorgulayabilirsiniz.')+'</div>','var(--hata)')}
 finally{mesgul=false}
});
// bağlantıdan açılış: #k=lat,lng,z
setTimeout(async()=>{const m=location.hash.match(/k=(-?[\d.]+),(-?[\d.]+)(?:,(\d+))?/);if(!m)return;const lat=+m[1],lng=+m[2];A.zumGit(lat,lng,+m[3]||19);
 try{const f=await A.tkgmKoordinat(lat,lng);if(f)A.parselGoster(f)}catch(e){const m=A.parselHataMetni(e);A.kartMesaj(m.bas,'<div class='+(e.giris?'k-bilgi':'hata')+'>'+m.ic+'</div>','var(--hata)')}},800);
// ---------- notlar ----------
const NK='ta_notlar',oku=()=>{try{return JSON.parse(localStorage.getItem(NK)||'{}')}catch(e){return{}}};
A.not={al:id=>oku()[id]||{},yaz:(id,o)=>{const n=oku();n[id]=Object.assign(n[id]||{},o,{t:Date.now()});localStorage.setItem(NK,JSON.stringify(n));A.not.degisti&&A.not.degisti(id,n[id])},hepsi:oku,sil:id=>{const n=oku();delete n[id];localStorage.setItem(NK,JSON.stringify(n))}};
// ---------- rapor ----------
const tx=(lon,z)=>(lon+180)/360*2**z,ty=(lat,z)=>(1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2*2**z;
function izgara(urlf,lat,lon,z,B){const px=tx(lon,z)*256,py=ty(lat,z)*256;let h='';
 for(let x=Math.floor((px-B/2)/256);x<=Math.floor((px+B/2)/256);x++)for(let y=Math.floor((py-B/2)/256);y<=Math.floor((py+B/2)/256);y++)h+='<img src="'+urlf(z,x,y)+'" style="position:absolute;left:'+(x*256-(px-B/2))+'px;top:'+(y*256-(py-B/2))+'px;width:256px;height:256px">';return h}
function raporEmsal(d){if(!d||!d.market)return '';const m=d.market,sat=c=>'<tr><td>'+esc(c.title||c.neighborhood||'İlan')+'<br><small>'+esc(c.neighborhood||'')+'</small></td><td>'+(c.area?Math.round(c.area).toLocaleString('tr')+' m²':'')+'</td><td>'+Math.round(c.price).toLocaleString('tr')+' TL</td><td>'+Math.round(c.pricePerM2).toLocaleString('tr')+'</td></tr>',tab=(b,l)=>'<h3>'+b+'</h3><table><tr><th>İlan</th><th>Alan</th><th>Fiyat</th><th>TL/m²</th></tr>'+l.slice(0,10).map(sat).join('')+'</table>';
 let h='';if(m.available&&(m.comparables||[]).length)h+=tab('Arsa emsalleri (ilan fiyatı)',m.comparables);else if(m.reason)h+='<p class=not>Arsa emsali: '+esc(m.reason)+'</p>';
 if(m.konutBaglam&&(m.konutBaglam.comparables||[]).length)h+=tab('Yakındaki konut ilanları (bağlam, arsa değeri değildir)',m.konutBaglam.comparables);return h}
// Rapor: A4, tarayıcı başlık/altlığı yok (sayfa kenarı 0; her sayfada kendi başlık ve altlığımız).
// Pencere hemen açılır (açılır pencere engeline takılmasın), deprem verisi gelince rapor yazılır.
// Bölüm kimliği: son-işlemciler (boyut, dil) bölümleri data-b ile tanır.
const bolumEtiket=(ad,h)=>h?String(h).replace(/<section(?![^>]*\sdata-b=)/g,'<section data-b="'+ad+'"'):'';
const raporHam=async(p,secenek)=>{
 secenek=secenek||{};
 const APP=new URL('./',location.href).href,O=new URL(AYAR.THA,location.href).href,nt=A.not.al(p.id),q=p.q,bugun=new Date().toLocaleDateString('tr');
 const esri=(z,x,y)=>'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/'+z+'/'+y+'/'+x;
 const topo=(z,x,y)=>'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/'+z+'/'+y+'/'+x;
 const way=k=>(z,x,y)=>'https://wayback.maptiles.arcgis.com/arcgis/rest/services/world_imagery/wmts/1.0.0/default028mm/mapserver/tile/'+k+'/'+z+'/'+y+'/'+x;
 // parsel sınırını görüntünün üzerine çiz (aynı Web Mercator izdüşümü)
 const halka=()=>{const g=p.f&&p.f.geometry;if(!g)return null;return g.type==='Polygon'?g.coordinates[0]:g.type==='MultiPolygon'?g.coordinates.map(x=>x[0]).sort((a,b)=>b.length-a.length)[0]:null};
 const px=(lon,lat,z,B)=>[tx(lon,z)*256-(tx(p.lng,z)*256-B/2),ty(lat,z)*256-(ty(p.lat,z)*256-B/2)];
 const sinirSvg=(z,B,renk)=>{const h=halka();if(!h)return '<div class=x></div>';return '<svg class=ov viewBox="0 0 '+B+' '+B+'" width='+B+' height='+B+'><polygon points="'+h.map(c=>px(c[0],c[1],z,B).map(v=>v.toFixed(1)).join(',')).join(' ')+'" fill="'+(renk||'#ffd400')+'33" stroke="'+(renk||'#ffd400')+'" stroke-width=2.5 stroke-linejoin=round></polygon></svg>'};
 const gorsel=(bas,u,z,B,ek)=>'<figure class=c style="width:'+B+'px"><div class=g style="width:'+B+'px;height:'+B+'px">'+izgara(u,p.lat,p.lng,z,B)+(ek==null?sinirSvg(z,B):ek)+'</div><figcaption>'+bas+'</figcaption></figure>';
 let pov='';{const B=300,pz=16,ppx=tx(p.lng,pz)*256,ppy=ty(p.lat,pz)*256;
  for(let a=Math.floor((ppx-B/4)/256);a<=Math.floor((ppx+B/4)/256);a++)for(let b=Math.floor((ppy-B/4)/256);b<=Math.floor((ppy+B/4)/256);b++)pov+='<img src="'+O+'tiles/p_line/16/'+a+'/'+b+'.png" style="position:absolute;left:'+((a*256-(ppx-B/4))*2)+'px;top:'+((b*256-(ppy-B/4))*2)+'px;width:512px;height:512px" onerror="this.remove()">'}
 const by=A.imarBeyan&&A.imarBeyan.al(p.id),ys=A.yapi&&A.yapi.sonuc&&A.yapi.sonuc.id==p.id?A.yapi.sonuc:null;
 const oto=A.oto&&A.oto.son?A.oto.son():{},im=oto.imar&&oto.imar.available?oto.imar.ozet||{}:null;
 const dg=A.deger&&A.deger.son?A.deger.son():null,h=dg&&dg.hesap;
 const an=A.sonAnaliz&&A.sonAnaliz.id==p.id?A.sonAnaliz:null,kar=an&&A.analizKarar?A.analizKarar(an.metin):null;
 // deprem / fay
 // ek veriler en fazla 12 sn beklenir; gelmezse rapor onlarsız hazırlanır (pencere takılı kalmasın)
 const sure=(pr,ms)=>Promise.race([Promise.resolve(pr).catch(()=>null),new Promise(r=>setTimeout(()=>r(null),ms))]);
 let fay=null,dep=null;try{[fay,dep]=await Promise.all([A.fayMesafe?sure(A.fayMesafe(p),8000):null,A.depremGetir?sure(A.depremGetir(p),12000):null])}catch(e){}
 const sy=(n,d)=>n==null||!isFinite(n)?'—':Number(n).toLocaleString('tr',{maximumFractionDigits:d||0});
 const dz=A.depremDuzey?A.depremDuzey(fay,dep):null;
 // il / ilçe / mahalle sınırları (konum haritaları)
 let konum={};try{const r=await fetch('api/regions/konum?'+new URLSearchParams({province:q.ilAd||'',district:q.ilceAd||'',neighborhood:q.mahalleAd||''}),{credentials:'same-origin',signal:AbortSignal.timeout?AbortSignal.timeout(12000):undefined});if(r.ok)konum=await r.json()}catch(e){}
 const halkalarG=g=>!g?[]:g.type==='Polygon'?[g.coordinates[0]]:g.type==='MultiPolygon'?g.coordinates.map(x=>x[0]):[];
 const konumHarita=(bolge,bas,u,maxZ)=>{const H=halkalarG(bolge&&bolge.geometry);if(!H.length)return '';const B=215;
  let a=180,b=90,c=-180,d=-90;H.forEach(r=>r.forEach(([x,y])=>{a=Math.min(a,x);c=Math.max(c,x);b=Math.min(b,y);d=Math.max(d,y)}));
  const clon=(a+c)/2,clat=(b+d)/2;let z=maxZ;while(z>3&&((tx(c,z)-tx(a,z))*256>B*.86||(ty(b,z)-ty(d,z))*256>B*.86))z--;
  const P=(lon,lat)=>[tx(lon,z)*256-(tx(clon,z)*256-B/2),ty(lat,z)*256-(ty(clat,z)*256-B/2)];
  const poly=H.map(r=>'<polygon points="'+r.map(([x,y])=>P(x,y).map(v=>v.toFixed(1)).join(',')).join(' ')+'" fill="#e51c2222" stroke="#e51c22" stroke-width=2.2 stroke-linejoin=round></polygon>').join('');
  const [mx,my]=P(p.lng,p.lat);
  return '<figure class=c style="width:'+B+'px"><div class=g style="width:'+B+'px;height:'+B+'px">'+izgara(u,clat,clon,z,B)+'<svg class=ov viewBox="0 0 '+B+' '+B+'" width='+B+' height='+B+'>'+poly+'<circle cx='+mx.toFixed(1)+' cy='+my.toFixed(1)+' r=6 fill="#5f633a" stroke="#fff" stroke-width=2.5></circle></svg></div><figcaption><b>'+esc(bas)+'</b> · '+esc(bolge.ad)+'</figcaption></figure>'};
 const gri=(z,x,y)=>'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/'+z+'/'+y+'/'+x;
 const konumBolum=(konum.il||konum.ilce||konum.mahalle)?'<section class=bolum data-b=konum><h2>Şehir / ilçe / mahalle konumu</h2><div class=gr>'+konumHarita(konum.il,'Şehir',gri,12)+konumHarita(konum.ilce,'İlçe',gri,14)+konumHarita(konum.mahalle,'Mahalle',esri,17)+'</div></section>':'';
 // teknik ve plan kontrolleri: çevre taraması (OSM) + deprem + belediye imarı
 const cv=A.cevre&&A.cevre.son?A.cevre.son():null,kk=cv&&!cv.yedek?cv.k:null;
 const mt=v=>v>=1000?(v/1000).toLocaleString('tr',{maximumFractionDigits:1})+' km':Math.round(v)+' m';
 const kutu=(bas,dur,ac,acik)=>'<div class="kk '+dur+'"><div class=kk-b>'+bas+'</div><div class=kk-d>'+ac+'</div>'+(acik?'<div class=kk-a>'+acik+'</div>':'')+'</div>';
 const ksit=(bas,x,r,ice,yakin)=>!kk?kutu(bas,'bilinmiyor','Kontrol edilemedi','OpenStreetMap kısıt katmanı alınamadı'):!x?kutu(bas,'temiz',bas+' alanında değil',mt(r)+' içinde kayıt yok'):x.d===0?kutu(bas,'kirmizi',ice,'parsel ile kesişiyor'):kutu(bas,x.d<=yakin?'kirmizi':'turuncu',bas+' alanına '+mt(x.d),(x.t&&x.t.name?esc(x.t.name):''));
 const pl=im?(im.planYok?kutu('İmar planı','kirmizi','Plan dışı','1/1000 uygulama imar planı yok'):kutu('İmar planı','temiz','Plan içinde',esc(im.fonksiyon||'')+(im.planAdi?' · '+esc(im.planAdi):''))):by?kutu('İmar planı','turuncu','Beyana göre','belediye kaydı alınamadı'):kutu('İmar planı','bilinmiyor','Belirsiz','belediye verisi yok');
 const fk=!fay?kutu('Diri fay','bilinmiyor','Kontrol edilemedi',''):kutu('Diri fay',fay.km<2?'kirmizi':fay.km<10?'turuncu':'temiz',fay.km<2?'Diri faya çok yakın':'Diri faya '+sy(fay.km,1)+' km',esc(fay.tip));
 const eg=p.kot?kutu('Eğim',p.kot.egim>20?'kirmizi':p.kot.egim>10?'turuncu':'temiz','Eğim %'+p.kot.egim.toFixed(1),'bakı '+esc(p.kot.yon||'')):'';
 // eklenti kontrol kutuları (kamulaştırma, icra ilanı, ek kısıt katmanları…) ve eklenti rapor bölümleri
 let ekKutular='',ekBolumler='';
 try{if(A.ekKontroller)ekKutular=(await A.ekKontroller(p,9000)).map(A.kontrolKutuHtml).join('')}catch(e){}
 try{if(A.ekTopla)ekBolumler=(await A.ekTopla('rapor',p,12000,secenek)).map(x=>bolumEtiket('ek-'+x.ad,x.sonuc)).join('')}catch(e){}
 const kontrolBolum='<section class=bolum data-b=kontrol><h2>Teknik ve plan kontrolleri</h2><div class=kkg>'+pl+fk+
  ksit('Sit / koruma',kk&&kk.koruma,400,'Koruma alanı içinde',50)+ksit('Orman',kk&&kk.orman,300,'Orman / ağaçlık alan içinde',30)+ksit('Kıyı',kk&&kk.kiyi,400,'Kıyı çizgisinde',100)+
  ksit('Dere / taşkın',kk&&kk.dere,150,'Dere yatağında',20)+ksit('Enerji hattı',kk&&kk.hat,120,'Hat altında',30)+ksit('Demiryolu / raylı',kk&&kk.demir,120,'Hat üzerinde',20)+
  ksit('Havalimanı',kk&&kk.hava,6000,'Havalimanı içinde',3000)+ksit('Askerî alan',kk&&kk.askeri,1000,'Askerî alan içinde',100)+ksit('Tarihî yapı',kk&&kk.tarihi,250,'Tarihî eser üzerinde',30)+
  ksit('Mezarlık',kk&&kk.mezar,400,'Mezarlık içinde',50)+ksit('Sanayi',kk&&kk.sanayi,400,'Sanayi alanında',50)+eg+ekKutular+
  '</div><p class=kaynak>Kontroller OpenStreetMap, GEM/MTA ve belediye e-İmar verisine dayanır; harita kayıtları eksik olabilir. Kesin bilgi için tapu kaydı, imar durum belgesi ve ilgili kurum görüşü esas alınmalıdır.</p></section>';
 const TLk=n=>n==null||!isFinite(n)?'—':Math.abs(n)>=1e6?(n/1e6).toLocaleString('tr',{maximumFractionDigits:1})+' mn TL':sy(n)+' TL';
 const kpi=(ik,bas,deger,alt,renk)=>'<div class=kpi style="--k:'+(renk||'#5f633a')+'"><div class=kpi-b>'+ik+' '+bas+'</div><div class=kpi-d>'+deger+'</div><div class=kpi-a>'+(alt||'')+'</div></div>';
 const alan=p.tk>0?p.tk:p.alan;
 const imarD=im?(im.planYok?'Plan dışı':esc(im.fonksiyon||'kayıt var')):by?(by.emsal?'E '+sy(by.emsal,2):by.kat?by.kat+' kat':'beyan'):'Belirsiz';
 const imarA=im?[im.kat&&im.kat+' kat',im.emsal!=null&&'E '+sy(im.emsal,2),im.taks!=null&&'TAKS '+sy(im.taks,2)].filter(Boolean).join(' · '):by?'kullanıcı beyanı':'belediye verisi yok';
 const deg=h&&h.ar&&h.ar.toplam?h.ar.toplam:null;
 const kpis=kpi('📐','Alan',sy(alan)+' m²',p.tk>0?'tapu yüzölçümü':'çizimden')+kpi('🏛️','İmar',imarD,imarA)+
  kpi('💰','Değer (ortalama)',deg?TLk(deg.orta):'—',deg?'hızlı '+TLk(deg.hizli)+' · yüksek '+TLk(deg.yuksek):'yakında yeterli arsa ilanı yok','#7a5c00')+
  kpi('🌐','Deprem riski',dz?dz.d:'—',fay?'en yakın diri fay '+sy(fay.km,1)+' km':'fay verisi yok',dz?dz.r:null)+
  (kar?kpi('🤖','Yapay zekâ',esc(kar.karar),'puan '+kar.puan+'/100'+(kar.risk?' · risk '+esc(kar.risk):''),kar.renk):'');
 // deprem haritası: topoğrafik zemin + diri faylar + M5+ depremler + 25/50 km halkaları
 let depremBolum='';
 if(fay||(dep&&dep.available)){
  const z=9,B=520,cx=tx(p.lng,z)*256,cy=ty(p.lat,z)*256,in_=(x,y)=>x>-40&&y>-40&&x<B+40&&y<B+40;
  let fs='';try{const g=A.faylar?await A.faylar():null;(g?g.features:[]).forEach(f=>{const parca=f.geometry.type==='MultiLineString'?f.geometry.coordinates:[f.geometry.coordinates];
   parca.forEach(c=>{const pts=c.map(([lo,la])=>px(lo,la,z,B));if(pts.some(([x,y])=>in_(x,y)))fs+='<polyline points="'+pts.map(v=>v[0].toFixed(1)+','+v[1].toFixed(1)).join(' ')+'" fill=none stroke="#d7263d" stroke-width=2.4 stroke-linecap=round stroke-linejoin=round opacity=.9></polyline>'})})}catch(e){}
  const mpk=256*Math.pow(2,z)/(40075.016686*Math.cos(p.lat*Math.PI/180)); // px / km
  const halkalar=[25,50].map(r=>'<circle cx='+B/2+' cy='+B/2+' r='+(r*mpk).toFixed(1)+' fill=none stroke="#3d4126" stroke-width=1.2 stroke-dasharray="5 4" opacity=.7></circle><text x='+(B/2+r*mpk*0.71+3).toFixed(0)+' y='+(B/2-r*mpk*0.71).toFixed(0)+' font-size=11 fill="#3d4126" font-weight=700>'+r+' km</text>').join('');
  const dairler=(dep&&dep.available?dep.depremler:[]).filter(e=>e.m>=5).map(e=>{const [x,y]=px(e.lng,e.lat,z,B);return in_(x,y)?'<circle cx='+x.toFixed(1)+' cy='+y.toFixed(1)+' r='+(3+(e.m-4.5)*4).toFixed(1)+' fill="#ff8c00" fill-opacity=.55 stroke="#7a3d00" stroke-width=1></circle>':''}).join('');
  const isaret='<circle cx='+B/2+' cy='+B/2+' r=7 fill="#5f633a" stroke="#fff" stroke-width=2.5></circle>';
  const harita='<figure class="c genis"><div class=g style="width:'+B+'px;height:'+B+'px">'+izgara(topo,p.lat,p.lng,z,B)+'<svg class=ov viewBox="0 0 '+B+' '+B+'" width='+B+' height='+B+'>'+fs+halkalar+dairler+isaret+'</svg></div><figcaption><span class=lj style="--l:#d7263d"></span>Diri fay hattı <span class=lj nokta style="--l:#ff8c00"></span>M5+ deprem (1990–bugün) <span class=lj nokta style="--l:#5f633a"></span>Parsel</figcaption></figure>';
  const o=dep&&dep.available?dep.ozet:null;
  const tablo='<table class=dz><tr><td>Deprem riski (özet)</td><td><b style="color:'+(dz?dz.r:'#333')+'">'+(dz?dz.d:'—')+'</b> <small>fay mesafesi ve geçmiş depremlere göre kaba sınıflama</small></td></tr>'+
   (fay?'<tr><td>En yakın diri fay</td><td><b>'+sy(fay.km,1)+' km</b> · '+esc(fay.tip)+(fay.ad?' · '+esc(fay.ad):'')+'</td></tr>':'')+
   (o?'<tr><td>50 km içinde M5+ deprem</td><td>'+o.m5_50km+'</td></tr><tr><td>100 km içinde M6+ deprem</td><td>'+o.m6_100km+'</td></tr><tr><td>25 km içinde M4+ deprem</td><td>'+o.m4_25km+'</td></tr>'+(o.enBuyuk?'<tr><td>En büyük deprem</td><td>M'+sy(o.enBuyuk.m,1)+' · '+esc(o.enBuyuk.t)+' · '+sy(o.enBuyuk.km,1)+' km uzakta</td></tr>':''):'')+'</table>',liste=(dep&&dep.available&&dep.depremler.length?'<h3>Çevredeki büyük depremler (100 km, M4+)</h3><table class="liste-t"><tr><th>Büyüklük</th><th>Tarih</th><th>Uzaklık</th><th>Derinlik</th><th>Bölge</th></tr>'+dep.depremler.slice(0,8).map(e=>'<tr><td><b>M'+sy(e.m,1)+'</b></td><td>'+esc(e.t)+'</td><td>'+sy(e.km,1)+' km</td><td>'+(e.derinlik?sy(e.derinlik)+' km':'—')+'</td><td>'+esc(e.yer||'')+'</td></tr>').join('')+'</table>':'');
  depremBolum='<section class=bolum data-b=deprem><h2>Deprem ve diri fay durumu</h2><div class=ikili>'+harita+'<div>'+tablo+'</div></div>'+liste+'<p class=kaynak>Kaynak: diri faylar GEM Küresel Aktif Faylar veritabanı (Türkiye kısmı MTA Diri Fay Haritası tabanlı); depremler '+esc(dep&&dep.kaynak||'EMSC')+'. Parsele özel deprem tehlikesi (PGA) için AFAD Türkiye Deprem Tehlike Haritası (tdth.afad.gov.tr) ve zemin etüdü esas alınmalıdır.</p></section>';
 }
 const imarS=(by?'<tr><td>İmar ('+(by.kaynak==='belediye'?'belediye':'kullanıcı beyanı')+')</td><td>'+esc(A.imarBeyan.ozet(by))+(by.not?' · '+esc(by.not):'')+'</td></tr>':'')+
  (ys?'<tr><td>Yapılaşma hesabı</td><td>Taban '+ys.taban.toFixed(0)+' m² · toplam inşaat '+ys.toplam.toFixed(0)+' m² · '+ys.kat+' kat · ≈ '+ys.h.toFixed(1)+' m'+(by?'':' (varsayılan plan tipiyle)')+'</td></tr>':'');
 const kot=(p.kot?'<tr><td>Kot / eğim</td><td>Merkez '+Math.round(p.kot.ort)+' m · köşeler '+Math.round(p.kot.min)+'–'+Math.round(p.kot.max)+' m · eğim %'+p.kot.egim.toFixed(1)+' · bakı '+p.kot.yon+'</td></tr>':'');
 const ai=an?'<section class="bolum yeni-sayfa" data-b=ai><h2>Yapay zekâ değerlendirmesi</h2>'+(A.analizHtml?A.analizHtml(an.metin,{baslikYok:true}).replace(/<details[^>]*>/g,'<div class=as>').replace(/<\/details>/g,'</div>').replace(/<summary>/g,'<h3>').replace(/<\/summary>/g,'</h3>'):'<div style="white-space:pre-wrap">'+esc(an.metin)+'</div>')+raporEmsal(an.ham)+'</section>':'';
 const yer=esc([q.ilAd,q.ilceAd,q.mahalleAd].filter(Boolean).join(' / '));
 const baslik=esc(p.baslik||((q.mahalleAd||'')+' '+(q.adaNo||'')+'/'+(q.parselNo||'')));
 const kapak='<section class=kapak data-b=kapak><div class=kp-ust><div class=marka><img class=kp-logo src="'+APP+'img/xre-logo.png" alt="XRE X Real Estate · Parsel Sorgu"></div><div class=kp-tarih>Rapor tarihi<br><b>'+bugun+'</b></div></div>'+
  '<div class=kp-bas><div class=kp-tur>Parsel Değerlendirme Raporu</div><h1>'+baslik+'</h1><div class=kp-yer>'+yer+' · Ada '+esc(q.adaNo||'-')+' · Parsel '+esc(q.parselNo||'-')+' · '+sy(alan)+' m²</div></div>'+
  '<div class=kp-gorsel><div class=kesit>'+gorsel('',esri,18,694)+'</div><div class=kp-alt>Güncel uydu görüntüsü ve parsel sınırı</div></div><div class=kpis>'+kpis+'</div>'+
  '<div class=kp-not>'+p.lat.toFixed(6)+', '+p.lng.toFixed(6)+' · Bu rapor bilgilendirme amaçlıdır; resmî tapu, imar durum belgesi ve ekspertiz raporu yerine geçmez.</div></section>';
 const css='@font-face{font-family:Manrope;font-weight:200 800;src:url('+APP+'lib/fonts/manrope-latin-ext-wght-normal.woff2) format("woff2");unicode-range:U+0100-02BA,U+1E00-1EFF,U+20AC,U+2113,U+2C60-2C7F,U+A720-A7FF}@font-face{font-family:Manrope;font-weight:200 800;src:url('+APP+'lib/fonts/manrope-latin-wght-normal.woff2) format("woff2")}'+
 '@page{size:A4;margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;background:#f1f2ea}body{font:12.5px/1.5 Manrope,system-ui,sans-serif;color:#1c2b2a}'+
 'table.sayfa{width:210mm;margin:0 auto;border-collapse:collapse;background:#fff}table.sayfa>thead td,table.sayfa>tfoot td{padding:0 13mm}table.sayfa>tbody>tr>td{padding:2mm 13mm 0}'+
 '.ust{height:15mm;display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #5f633a;font-size:10.5px;color:#566360}.ust b{color:#3d4126}.ust .xre-m{font-size:15px;margin-right:6px}'+
 '.alt{height:12mm;display:flex;align-items:center;justify-content:space-between;border-top:1px solid #d5dfdc;font-size:9.5px;color:#7b8885}'+
 '.xre-m{font:800 26px Manrope,sans-serif;letter-spacing:.08em;color:#5f633a}.xre-a{font-size:10.5px;line-height:1.25;color:#566360}.marka{display:flex;align-items:center;gap:10px}'+
 '.kapak{break-after:page;padding-top:4mm}.kp-logo{height:30mm;width:auto;display:block}.ust-logo{height:6mm;width:auto;vertical-align:middle;margin-right:6px}.ust-sol{display:flex;align-items:center}.kp-bas{border-bottom:3px solid #d4a017}.kp-ust{display:flex;justify-content:space-between;align-items:center}.kp-tarih{text-align:right;font-size:11px;color:#566360}'+
 '.kp-bas{margin:9mm 0 6mm;padding:7mm 8mm;border-radius:14px;background:linear-gradient(120deg,#3d4126,#5f633a 55%,#8a8f4f);color:#fff}.kp-tur{font-size:11px;letter-spacing:.14em;text-transform:uppercase;opacity:.8}.kapak h1{font:800 30px/1.15 Manrope,sans-serif;margin:4px 0 6px;letter-spacing:-.02em}.kp-yer{font-size:13px;opacity:.92}'+
 '.kesit{height:350px;overflow:hidden;position:relative;border-radius:12px}.kesit figure{position:absolute;top:-172px;left:0}.kesit figcaption{display:none}.kp-alt{font-size:10px;color:#566360;text-align:center;padding-top:1.2mm}'+
 '.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(36mm,1fr));gap:3mm;margin:6mm 0 4mm}.kpi{border:1px solid #e1e8e6;border-top:4px solid var(--k);border-radius:10px;padding:3mm 3.5mm;background:#fbfbf6}.kpi-b{font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#6b7774}.kpi-d{font:800 16px/1.2 Manrope,sans-serif;color:var(--k);margin:2px 0}.kpi-a{font-size:10px;color:#566360}'+
 '.kp-not{font-size:10px;color:#7b8885;margin-top:3mm}'+
 '.bolum{margin:2mm 0 5mm}.yeni-sayfa{break-before:page}'+
 'h2{font:800 15px Manrope,sans-serif;color:#3d4126;margin:7mm 0 3mm;padding:2.2mm 3.5mm;background:#f2f3ea;border-left:5px solid #5f633a;border-radius:0 8px 8px 0;break-after:avoid}h3{font:700 13px Manrope,sans-serif;color:#5f633a;margin:4mm 0 2mm;break-after:avoid}'+
 'table{border-collapse:collapse;width:100%;break-inside:avoid}td,th{padding:1.6mm 2.5mm;vertical-align:top;border-bottom:1px solid #edf1f0;text-align:left}th{font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:#566360;background:#f5f8f7}td:first-child{color:#566360;width:38%}table.liste-t td:first-child,table.c4 td:first-child{width:auto}tr:nth-child(even) td{background:#fafcfb}table.c4 th,table.c4 td{text-align:right}table.c4 td:first-child,table.c4 th:first-child{text-align:left}'+
 '.gr{display:flex;flex-wrap:wrap;gap:3mm}figure.c{margin:0;break-inside:avoid}.g{position:relative;overflow:hidden;border-radius:8px;background:#dfe5e3}.ov{position:absolute;left:0;top:0;pointer-events:none}.x{position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;border:2.5px solid #ffd400;border-radius:50%}figcaption{font-size:10px;text-align:center;color:#566360;padding:1.2mm 0}'+
 'table.liste-t td{font-size:11px;padding:1.2mm 2mm}table.liste-t td:nth-child(2){white-space:nowrap}.ikili{display:grid;grid-template-columns:auto 1fr;gap:5mm;align-items:start}.ikili table td:first-child{width:46%}.genis .g{width:92mm!important;height:92mm!important}.genis{width:92mm!important}.lj{display:inline-block;width:14px;height:3px;background:var(--l);vertical-align:middle;margin:0 3px 0 8px}.lj[nokta]{width:9px;height:9px;border-radius:50%}'+
 '.kaynak{font-size:10px;color:#7b8885;margin-top:2mm}'+'.kkg{display:grid;grid-template-columns:repeat(3,1fr);gap:2.5mm}.kk{border:1px solid #e2e8e6;border-radius:8px;overflow:hidden;break-inside:avoid}.kk-b{background:#1f4e79;color:#fff;font-weight:700;font-size:11.5px;padding:1.6mm 3mm}.kk-d{padding:2mm 3mm 0;font-weight:700;font-size:12px}.kk-a{padding:0 3mm 2mm;font-size:10.5px;color:#566360}.kk.temiz .kk-d{color:#1e8449}.kk.turuncu .kk-b{background:#b9770e}.kk.turuncu .kk-d{color:#b9770e}.kk.kirmizi .kk-b{background:#c0392b}.kk.kirmizi .kk-d{color:#c0392b}.kk.bilinmiyor .kk-b{background:#7b8885}.kk.bilinmiyor .kk-d{color:#7b8885}.kk-d{padding-bottom:1mm}'+
 '.as{margin:2mm 0 3mm;break-inside:avoid}.as h3{margin:3mm 0 1mm}.as-s{display:flex;gap:10px;padding:1.2mm 0;border-bottom:1px solid #f1f2ea;font-size:12px}.as-s>span:first-child{min-width:42mm;color:#566360}.as-s[tek]>span{color:#1c2b2a}'+
 '.karar{display:flex;gap:5mm;align-items:center;margin:2mm 0 4mm;padding:4mm 5mm;border-radius:12px;background:#f7f8f1;border:1px solid #dfe8e5;border-left:6px solid var(--kr);break-inside:avoid}.kr-puan{position:relative;width:24mm;height:24mm;flex:none}.kr-puan svg{width:24mm;height:24mm}.kr-puan b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:800 22px Manrope,sans-serif;color:var(--kr);margin-top:-5px}.kr-puan small{position:absolute;left:0;right:0;bottom:5mm;text-align:center;font-size:9px;color:#6b7774}.kr-etiket{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#6b7774}.kr-karar{font:800 20px Manrope,sans-serif;color:var(--kr)}.kr-risk{display:inline-block;color:#fff;font-size:10.5px;font-weight:700;padding:1px 9px;border-radius:20px;margin-top:2px}.kr-gerekce{font-size:12px;margin-top:2mm}'+
 '.swot{display:grid;grid-template-columns:1fr 1fr;gap:3mm;margin:3mm 0}.sw{border:1px solid #e3e9e7;border-top:4px solid var(--sw);border-radius:10px;padding:2.5mm 3.5mm;break-inside:avoid}.sw-b{font-weight:800;color:var(--sw);font-size:12.5px}.sw ul{margin:1mm 0 0;padding-left:4.5mm;font-size:11.5px}'+
 '.u{font-size:10px;color:#7b8885;margin:6mm 0 3mm}.no{position:fixed;right:14px;top:14px;z-index:9}.no button{font:700 13px Manrope,sans-serif;background:#5f633a;color:#fff;border:0;border-radius:10px;padding:10px 16px;cursor:pointer;box-shadow:0 4px 14px #0003}'+
 '@media screen{table.sayfa{box-shadow:0 2px 24px #0002;margin:18px auto}}@media print{.no{display:none}html,body{background:#fff}}';
 const ust='<div class=ust><span class=ust-sol><img class=ust-logo src="'+APP+'img/xre-mark-96.png" alt=XRE> Parsel Değerlendirme Raporu</span><span><b>'+baslik+'</b> · '+yer+'</span></div>';
 const alt='<div class=alt><span>xresoftware.com.tr · '+bugun+'</span><span>Bilgilendirme amaçlıdır; resmî belge yerine geçmez.</span></div>';
 const govde=kapak+konumBolum+
  '<section class=bolum data-b=tapu><h2>Tapu ve ölçü</h2><table><tr><td>Ada / Parsel</td><td>'+esc((q.adaNo||'')+' / '+(q.parselNo||''))+'</td></tr><tr><td>Nitelik</td><td>'+esc(q.nitelik||'-')+'</td></tr><tr><td>Mevkii</td><td>'+esc(q.mevkii||'-')+'</td></tr><tr><td>Pafta</td><td>'+esc(q.pafta||'-')+'</td></tr><tr><td>'+(q.kaynak=='belediye'?(q.alanKaynak=='çizimden hesaplandı'?'Yüzölçümü (çizimden)':'Yüzölçümü (belediye kaydı)'):'TKGM yüzölçümü')+'</td><td>'+(p.tk>0?p.tk.toLocaleString('tr')+' m²':'yok')+'</td></tr><tr><td>Çizimden alan / çevre</td><td>'+fa(p.alan)+' · '+fm(p.cevre)+'</td></tr><tr><td>Merkez koordinat</td><td>'+p.lat.toFixed(6)+', '+p.lng.toFixed(6)+'</td></tr>'+imarS+kot+(nt.d?'<tr><td>Durum</td><td>'+esc(nt.d)+'</td></tr>':'')+(nt.n?'<tr><td>Not</td><td>'+esc(nt.n)+'</td></tr>':'')+'</table></section>'+
  (A.koordTablo?(()=>{const k=A.koordTablo(p);return '<section class=bolum data-b=koordinat><h2>Köşe koordinatları (ITRF96, 3°, DOM '+k.dom+')</h2>'+k.html+'</section>'})():'')+
  '<section class=bolum data-b=gorsel><h2>Parsel ve yakın çevre</h2><div class=gr>'+gorsel('Uydu görüntüsü (Esri)',esri,17,330)+gorsel('Parsel çizgileri',esri,16,330,pov+sinirSvg(16,330))+'</div></section>'+
  bolumEtiket('imar',A.otoRaporHtml?A.otoRaporHtml(p):'')+kontrolBolum+bolumEtiket('deger',A.degerRaporHtml?A.degerRaporHtml(p):'')+depremBolum+bolumEtiket('cevre',A.cevreRaporHtml?A.cevreRaporHtml(p):'')+ekBolumler+
  '<section class="bolum yeni-sayfa" data-b=uydu-yil><h2>Yıllara göre uydu görüntüsü</h2><div class=gr>'+A.WB.map(([d,k])=>gorsel(d+' (Esri Wayback)',way(k),17,161)).join('')+'</div></section>'+ai+
  '<div class=u data-b=kaynaklar>Kaynaklar: '+(q.kaynak=='belediye'?'parsel sınırı '+esc(String(q.kaynakAd||'belediye kaydı').replace(/\s*\(.*$/,''))+' (belediye kaydı; resmî sınır TKGM kaydındadır)':q.kaynak=='IKA'?'IKA Harita parsel verisi':'TKGM / XRE arşivi parsel verisi')+', belediye e-İmar / KEOS, Esri World Imagery ve Wayback, Copernicus DEM, OpenStreetMap, GEM Küresel Aktif Faylar, EMSC/AFAD deprem kataloğu, XRE ilan arşivi. Bu rapor bilgilendirme amaçlıdır; resmî tapu, imar durum belgesi ve ekspertiz raporu yerine geçmez.</div>';
 const html='<!DOCTYPE html><html lang=tr><head><meta charset=utf-8><meta name=referrer content=no-referrer><title>XRE Parsel raporu · '+baslik+'</title><style>'+css+'</style></head><body><div class=no><button onclick=print()>Yazdır / PDF kaydet</button></div>'+
  '<table class=sayfa><thead><tr><td>'+ust+'</td></tr></thead><tfoot><tr><td>'+alt+'</td></tr></tfoot><tbody><tr><td>'+govde+'</td></tr></tbody></table></body></html>';
 return html;
};
// Rapor HTML'i: önce yerleşik bölümler, sonra son-işlemciler (dist/ek.js → A.raporSon): boyut, danışman, ekler, dil.
// Son-işlemci hata verir ya da süresini aşarsa atlanır; rapor yine çıkar.
A.raporHtml=async(p,secenek)=>{
 secenek=secenek||{};
 let html=await raporHam(p,secenek);
 const L=((A.ek&&A.ek.raporSon)||[]).slice().sort((a,b)=>a.sira-b.sira);
 for(const x of L){
  try{const y=await Promise.race([Promise.resolve().then(()=>x.fn(html,p,secenek)),new Promise(r=>setTimeout(()=>r(null),x.sure||60000))]);
   if(typeof y==='string'&&y.length>500&&/<\/html>\s*$/.test(y))html=y;else if(y!=null)console.warn('[rapor son-işlem] '+x.ad+': geçersiz çıktı, atlandı')}
  catch(e){console.warn('[rapor son-işlem] '+x.ad,e&&e.message||e)}
 }
 return html;
};
// Rapor düğmeleri buradan geçer: seçenek penceresi (dil, boyut, danışman, ekler) kayıtlıysa önce o açılır.
// tur: 'pdf' | 'onizle'. Pencere, kullanıcının "Oluştur" tıklamasında A.raporPdf / A.rapor'u seçeneklerle kendisi çağırır.
A.raporBaslat=(p,dugme,tur)=>{
 if(!p)return;
 if(A.raporPencere){try{return A.raporPencere(p,{dugme,tur:tur||'pdf'})}catch(e){console.warn('[rapor penceresi]',e)}}
 return tur==='onizle'?A.rapor(p):A.raporPdf(p,dugme);
};
// Önizleme penceresi (tarayıcıdan yazdır)
A.rapor=async(p,secenek)=>{
 const w=window.open('','_blank');if(!w){alert('Açılır pencere engellendi, izin verin.');return}
 try{w.document.write('<!DOCTYPE html><meta charset=utf-8><title>Rapor hazırlanıyor</title><body style="font:15px system-ui;padding:40px;color:#0f3b3a">XRE raporu hazırlanıyor…</body>')}catch(e){}
 let html;
 try{html=await A.raporHtml(p,secenek)}catch(e){try{w.document.body.innerHTML='<b>Rapor hazırlanamadı.</b><br>'+String(e&&e.message||e).replace(/</g,'&lt;')+'<br><br>Sayfayı yenileyip tekrar deneyin; sürerse bu mesajın ekran görüntüsünü gönderin.'}catch(x){}return}
 const u=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
 try{w.location.replace(u)}catch(e){try{w.location=u}catch(x){}}
 // bazı tarayıcılar (Edge) blob adresine geçişi engelleyebilir: 3 sn sonra hâlâ boşsa içerik doğrudan yazılır
 setTimeout(()=>{try{if(w.location.href==='about:blank'){w.document.open();w.document.write(html);w.document.close()}}catch(e){}},3000);
 setTimeout(()=>URL.revokeObjectURL(u),120000);
};
// PDF: sunucuda Chromium ile basılır ve doğrudan iner; sunucuda PDF motoru yoksa önizleme açılır
A.raporPdf=async(p,dugme,secenek)=>{
 const eski=dugme&&dugme.textContent;const yaz=t=>{if(dugme)dugme.textContent=t};
 if(!A.sunucu)return A.rapor(p,secenek);
 yaz('PDF hazırlanıyor…');if(dugme)dugme.disabled=true;
 try{
  const html=await A.raporHtml(p,secenek),q=p.q||{};
  const ad=('XRE_Parsel_Raporu_'+[q.ilceAd,q.mahalleAd,(q.adaNo||'')+'-'+(q.parselNo||'')].filter(Boolean).join('_')).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/İ/g,'I');
  const r=await fetch('api/rapor/pdf',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({html,ad,kok:new URL('./',location.href).href})});
  if(!r.ok){const e=await r.json().catch(()=>({}));if(r.status===503){A.rapor(p,secenek);return}throw Error(e.error||('PDF '+r.status))}
  try{localStorage.setItem('xre_rapor_say',String((+localStorage.getItem('xre_rapor_say')||0)+1))}catch(x){}
  const b=await r.blob(),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=ad+'.pdf';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 }catch(e){alert('PDF hazırlanamadı: '+e.message+'\nÖnizleme açılıyor; oradan yazdırabilirsiniz.');A.rapor(p,secenek)}
 finally{yaz(eski);if(dugme)dugme.disabled=false}
};
})();

