/* Değerleme ve kârlılık: emsal ilan arşivinden arsa / konut / iş yeri değeri (hızlı satış, ortalama, yüksek),
   benzer ilanların mahalle bazında haritası, aylık fiyat grafiği, arz ve satış hızı, inşaat maliyeti,
   müteahhit kat karşılığı kârlılığı. Sayılar kodda hesaplanır; AI yalnızca yorumlar. */
(function(){
const A=window.A,$=A.$,esc=A.esc,map=A.map;
A.BAS.deger='Değerleme ve kârlılık';
const TL=n=>n==null||!isFinite(n)?'-':Math.round(n).toLocaleString('tr')+' TL';
const TLk=n=>n==null||!isFinite(n)?'-':Math.abs(n)>=1e6?(n/1e6).toLocaleString('tr',{maximumFractionDigits:2})+' milyon TL':TL(n);
const sayi=(n,b=0)=>n==null||!isFinite(n)?'-':(+n).toLocaleString('tr',{maximumFractionDigits:b});
const oku=v=>{const n=parseFloat(String(v).replace(/\./g,'').replace(',','.'));return isFinite(n)?n:0};
const KAT={arsa:'Arsa',konut:'Konut',isyeri:'İş yeri'};
async function j(yol,o){const r=await fetch('api/'+yol,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},o));
 let d=null;try{d=await r.json()}catch(e){}if(!r.ok)throw Error((d&&d.error)||('Sunucu hatası '+r.status));return d}
// ---------- varsayımlar (kullanıcı değiştirir, tarayıcıda saklanır) ----------
const VARS={pazarlik:10,birim:30000,bodrumOran:70,proje:6,genel:8,beklenmeyen:5,netBrut:80,arsaPay:50,daireNet:100,isyeriOran:0,satisAy:18};
const ayar=()=>{try{return Object.assign({},VARS,JSON.parse(localStorage.getItem('ta_deger_ayar')||'{}'))}catch(e){return{...VARS}}};
const ayarYaz=a=>localStorage.setItem('ta_deger_ayar',JSON.stringify(a));
// ---------- durum ----------
const st={rapor:null,pid:null,katman:L.layerGroup(),haritaKat:'arsa',yukleniyor:false};
A.deger={son:()=>st.rapor&&st.pid==(A.sonParsel()||{}).id?{rapor:st.rapor,hesap:hesapla()}:null};
const parselAlan=p=>p.tk||p.alan;
// değer aralığı: P25 = hızlı satış, medyan = ortalama, P75 = yüksek; ilan fiyatından pazarlık payı düşülür
function aralik(m,alan,a){
 if(!m||!m.available)return null;const k=1-a.pazarlik/100,s=m.stats;
 return {n:s.n,scope:m.scope,r:m.radiusKm,birim:{hizli:s.p25*k,orta:s.median*k,yuksek:s.p75*k},toplam:alan?{hizli:s.p25*k*alan,orta:s.median*k*alan,yuksek:s.p75*k*alan}:null};
}
// ---------- maliyet ve kârlılık ----------
function hesapla(){
 const p=A.sonParsel();if(!p)return null;const a=ayar(),r=st.rapor,ys=A.yapi&&A.yapi.sonuc&&A.yapi.sonuc.id==p.id?A.yapi.sonuc:null;
 const insaat=a.insaat!=null&&a.insaatPid==p.id?a.insaat:(ys?ys.toplam:0),bodrum=a.bodrum!=null&&a.insaatPid==p.id?a.bodrum:(ys?ys.taban:0);
 const ar=r?aralik(r.arsa,parselAlan(p),a):null,ko=r?aralik(r.konut,null,a):null,is=r?aralik(r.isyeri,null,a):null;
 const satisM2=a.satisM2>0?a.satisM2:(ko?ko.birim.orta:0),isyeriM2=a.isyeriM2>0?a.isyeriM2:(is?is.birim.orta:satisM2);
 const yapim=insaat*a.birim,bodrumM=bodrum*a.birim*a.bodrumOran/100,ana=yapim+bodrumM;
 const kalem=[['Kaba inşaat (taşıyıcı sistem, duvar, çatı)',ana*.38],['İnce işler (sıva, doğrama, kaplama, boya)',ana*.34],['Mekanik ve elektrik tesisat',ana*.20],['Çevre düzenleme, altyapı bağlantıları',ana*.08]];
 const proje=ana*a.proje/100,genel=ana*a.genel/100,bek=ana*a.beklenmeyen/100,toplamMaliyet=ana+proje+genel+bek;
 const net=insaat*a.netBrut/100,isyeriNet=net*a.isyeriOran/100,konutNet=net-isyeriNet;
 const hasilat=konutNet*satisM2+isyeriNet*isyeriM2;
 const arsaPayi=hasilat*a.arsaPay/100,muteahhit=hasilat-arsaPayi,kar=muteahhit-toplamMaliyet;
 const basabasPay=hasilat>0?Math.max(0,(1-toplamMaliyet/hasilat)*100):null;
 const daire=a.daireNet>0?konutNet/a.daireNet:0;
 const arsaNakit=ar&&ar.toplam?ar.toplam.orta:null,satinAlKar=arsaNakit!=null?hasilat-toplamMaliyet-arsaNakit:null;
 return {a,ys,insaat,bodrum,kalem,proje,genel,bek,ana,toplamMaliyet,net,konutNet,isyeriNet,satisM2,isyeriM2,hasilat,arsaPayi,muteahhit,kar,
  marj:hasilat?kar/muteahhit*100:null,karMaliyet:toplamMaliyet?kar/toplamMaliyet*100:null,basabasPay,daire,arsaSahibiDaire:daire*a.arsaPay/100,arsaNakit,satinAlKar,ar,ko,is};
}
// ---------- grafik ----------
function grafik(monthly){
 const R={arsa:'#b5651d',konut:'#1f5fa8',isyeri:'#2e7d46'},seri=Object.entries(monthly||{}).filter(([,v])=>v.filter(x=>x.n>=3).length>=2);
 if(!seri.length)return '<div class=not>Fiyat değişimi grafiği için en az iki ayda (her ayda en az 3 ilan) tarama gerekir. İlan5 eklentisiyle düzenli tarama yaptıkça grafik oluşur.</div>';
 const ay=[...new Set(seri.flatMap(([,v])=>v.map(x=>x.month)))].sort(),W=300,H=150,P=34;
 const tum=seri.flatMap(([,v])=>v.filter(x=>x.n>=3).map(x=>x.median)),mn=Math.min(...tum)*.95,mx=Math.max(...tum)*1.05;
 const X=m=>P+(ay.indexOf(m)/(Math.max(1,ay.length-1)))*(W-P-8),Y=v=>H-18-(v-mn)/(mx-mn||1)*(H-30);
 let s='<svg viewBox="0 0 '+W+' '+H+'" class=grf><line x1='+P+' y1='+(H-18)+' x2='+(W-4)+' y2='+(H-18)+' stroke="#bbb"/>';
 [mn,(mn+mx)/2,mx].forEach(v=>s+='<text x=2 y='+(Y(v)+3)+' font-size=8 fill="#666">'+sayi(v/1000)+'b</text>');
 [ay[0],ay[ay.length-1]].forEach(m=>s+='<text x='+(X(m)-14)+' y='+(H-5)+' font-size=8 fill="#666">'+m+'</text>');
 seri.forEach(([k,v])=>{const pts=v.filter(x=>x.n>=3);s+='<polyline fill=none stroke="'+R[k]+'" stroke-width=2 points="'+pts.map(x=>X(x.month)+','+Y(x.median)).join(' ')+'"/>'+pts.map(x=>'<circle cx='+X(x.month)+' cy='+Y(x.median)+' r=2.5 fill="'+R[k]+'"><title>'+KAT[k]+' '+x.month+': '+sayi(x.median)+' TL/m² ('+x.n+' ilan)</title></circle>').join('')});
 s+='</svg><div class=grf-l>'+seri.map(([k,v])=>{const p=v.filter(x=>x.n>=3),d=(p[p.length-1].median/p[0].median-1)*100;return '<span style="color:'+R[k]+'">■ '+KAT[k]+' '+(d>=0?'+':'')+d.toFixed(1)+'%</span>'}).join(' ')+'</div><div class=not>Aylık medyan ilan m² fiyatı (ilanın tarandığı aya göre; enflasyon arındırılmamış).</div>';
 return s;
}
// ---------- haritada emsaller ve arz ----------
function haritaCiz(tur){
 st.katman.clearLayers();st.haritaKat=tur;if(!st.rapor){return}
 const hs=st.rapor.neighborhoods.filter(n=>n.center);if(!hs.length){A.durum('Mahalle merkezleri bulunamadı (TKGM bölge verisi gerekli).');return}
 const mx=Math.max(...hs.map(n=>n.active+n.removed),1);
 hs.forEach(n=>{
  const t=tur=='arz',m=n[tur],toplam=n.active+n.removed,orn=toplam?n.removed/toplam:0;
  if(!t&&!m)return;
  const r=t?8+22*Math.sqrt(toplam/mx):9,renk=t?(orn>.4?'#2e7d46':orn>.2?'#c58b1b':'#b5174f'):(n.isTarget?'#b5174f':'#1c2b2a');
  L.circleMarker(n.center,{radius:r,color:'#fff',weight:2,fillColor:renk,fillOpacity:.8}).bindTooltip('<b>'+esc(n.name)+'</b><br>'+
   (t?n.active+' aktif · '+n.removed+' kalkmış ilan · kalkma oranı %'+Math.round(orn*100):KAT[tur]+' medyan '+sayi(m.median)+' TL/m² ('+m.n+' ilan)')).addTo(st.katman);
  if(!t)L.marker(n.center,{icon:L.divIcon({className:'emsal-et'+(n.isTarget?' hedef':''),html:sayi(m.median/1000,1)+'b',iconSize:null}),interactive:false}).addTo(st.katman);
 });
 // ada/parseli bilinen ilanlar: tam parsel konumunda
 if(tur!='arz')(st.rapor.points||[]).filter(x=>x.category==tur).forEach(x=>L.circleMarker([x.lat,x.lng],{radius:6,color:'#fff',weight:1.5,fillColor:x.status=='removed'?'#888':'#e8c27a',fillOpacity:.95})
  .bindPopup('<b>'+esc(x.title||'İlan')+'</b><br>'+x.ref+' · '+sayi(x.area)+' m² · '+TL(x.price)+'<br>'+sayi(x.pricePerM2)+' TL/m²'+(x.status=='removed'?' · yayından kalkmış':'')+(x.url?'<br><a target=_blank rel=noopener href="'+esc(x.url)+'">İlanı aç</a>':'')).addTo(st.katman));
 st.katman.addTo(map);
 A.durum(tur=='arz'?'Arz haritası: daire büyüklüğü ilan sayısı; yeşil = ilanların çoğu kalkmış (hızlı satış), kırmızı = ilanlar bekliyor.':KAT[tur]+' emsalleri: mahalle başına medyan ilan m² fiyatı (bin TL).');
}
// ---------- panel ----------
A.PNL.deger=el=>{
 const p=A.sonParsel();
 if(!p){el.innerHTML='<div class=not>Önce haritada bir parsele tıklayın.</div>';return}
 if(!A.sunucuVar){el.innerHTML='<div class=not>Değerleme, sunucudaki emsal ilan arşivini kullanır; uygulamayı XRE sunucusundan açın.</div>';return}
 if(st.pid!=p.id){st.rapor=null;st.katman.clearLayers()}
 const a=ayar(),h=st.rapor?hesapla():null,r=st.rapor;
 let s='<div class=not><b>'+esc(p.baslik)+'</b> · '+esc((p.q.ilceAd||'')+' / '+(p.q.mahalleAd||''))+' · '+sayi(parselAlan(p))+' m²</div>';
 s+='<button class="dgm tam" id=dg_getir>'+(r?'Emsalleri yenile':'Emsal raporunu getir')+'</button><div id=dg_d class=not></div>';
 if(r){
  s+='<h3>Değerleme</h3><div class=not>İlan fiyatlarından <b>%'+a.pazarlik+'</b> pazarlık payı düşüldü. Hızlı satış = alt çeyrek, ortalama = medyan, yüksek = üst çeyrek.</div>';
  s+='<table class="k dg-t"><tr><th></th><th>Hızlı satış</th><th>Ortalama</th><th>Yüksek</th></tr>';
  [['arsa',h.ar],['konut',h.ko],['isyeri',h.is]].forEach(([k,v])=>{const m=r[k];
   if(!v){s+='<tr><td>'+KAT[k]+' m²</td><td colspan=3 class=not>'+esc(m&&m.reason||'Emsal yok')+'</td></tr>';return}
   s+='<tr><td>'+KAT[k]+' m²<small>'+v.n+' ilan · '+(v.scope=='neighborhood'?'mahalle':v.scope=='near'?(v.r||'')+' km içi':'ilçe')+'</small></td><td>'+sayi(v.birim.hizli)+'</td><td><b>'+sayi(v.birim.orta)+'</b></td><td>'+sayi(v.birim.yuksek)+'</td></tr>';
   if(v.toplam)s+='<tr class=dg-top><td>Parsel değeri</td><td>'+TLk(v.toplam.hizli)+'</td><td><b>'+TLk(v.toplam.orta)+'</b></td><td>'+TLk(v.toplam.yuksek)+'</td></tr>'});
  s+='</table>';
  if(h.ys||h.insaat){const pd=h.hasilat;s+='<div class=not>Projenin satış değeri (net '+sayi(h.net)+' m² × konut ortalaması): <b>'+TLk(pd)+'</b></div>'}
  if(r.arsa&&r.arsa.sameParcelListings&&r.arsa.sameParcelListings.length)s+='<div class="uyari-k">Bu parsel ilanda olabilir: '+r.arsa.sameParcelListings.map(c=>'<a target=_blank rel=noopener href="'+esc(c.url)+'">'+TL(c.price)+'</a>').join(', ')+'</div>';
  s+='<h3>Benzer ilanlar haritada</h3><div class=yillar id=dg_hk>'+['arsa','konut','isyeri'].map(k=>'<button data-h='+k+'>'+KAT[k]+'</button>').join('')+'<button data-h=arz>Arz ve satış hızı</button><button data-h="">Gizle</button></div>';
  const ems=(r.arsa&&r.arsa.comparables)||[];
  if(ems.length)s+='<details><summary>En yakın büyüklükteki '+ems.length+' arsa ilanı</summary><ul class=liste>'+ems.map(c=>'<li style="cursor:default"><div style="flex:1"><a target=_blank rel=noopener href="'+esc(c.url)+'">'+esc(c.title||'İlan')+'</a><small>'+esc(c.neighborhood||'')+' · '+sayi(c.area)+' m²'+(c.imar?' · '+esc(c.imar):'')+(c.kaks?' · E '+esc(c.kaks):'')+'</small></div><span class=not>'+sayi(c.pricePerM2)+' TL/m²</span></li>').join('')+'</ul></details>';
  s+='<h3>Fiyat değişimi</h3>'+grafik(r.monthly);
  if(A.otoTkgmHtml)s+=A.otoTkgmHtml();
  // arz, satış hızı, sosyoekonomik sıra
  const hs=r.neighborhoods.filter(n=>n.konut||n.arsa);
  if(hs.length){const sira=[...r.neighborhoods].filter(n=>n.konut&&n.konut.n>=3).sort((x,y)=>y.konut.median-x.konut.median),hedef=r.neighborhoods.find(n=>n.isTarget);
   s+='<h3>Arz, satış hızı ve mahalle</h3>';
   if(hedef){const t=hedef.active+hedef.removed,ix=sira.findIndex(n=>n.isTarget);
    s+='<table class=k><tr><td>Mahallede aktif ilan</td><td>'+hedef.active+'</td></tr><tr><td>Yayından kalkan ilan</td><td>'+hedef.removed+(t?' (kalkma oranı %'+Math.round(hedef.removed/t*100)+')':'')+'</td></tr>'+
    (ix>=0?'<tr><td>Konut fiyat sırası</td><td>İlçedeki '+sira.length+' mahalle içinde '+(ix+1)+'. ('+(ix<sira.length/3?'üst':ix<sira.length*2/3?'orta':'alt')+' gelir grubu göstergesi)</td></tr>':'')+'</table>'}
   s+='<div class=not>Kalkma oranı yüksekse ilanlar hızlı satılıyor (ya da fiyat düşürülüp yeniden ilana çıkıyor). Mahalle sırası konut m² fiyatına dayanan kaba bir sosyoekonomik göstergedir.</div>';
   if(r.density&&r.density.available)s+='<div class=not>TKGM alım-satım yoğunluğu ('+r.density.year+'): '+(r.density.rings||[]).map(x=>x.radiusM+' m içinde '+x.transactions+' işlem').join(' · ')+'</div>';
  }
  // maliyet ve kârlılık
  const g=(id,ad,v,birim,ipucu)=>'<label title="'+esc(ipucu||'')+'">'+ad+'</label><span><input id=dg_'+id+' value="'+esc(v)+'" inputmode=decimal>'+birim+'</span>';
  s+='<h3>İnşaat maliyeti</h3>'+(h.ys?'':'<div class=not>Önce Yapılaşma panelinde ya da İmar\'dan yapı hesabı yapın; inşaat alanı oradan gelir.</div>')+
   '<div class=dg-f>'+g('insaat','İnşaat alanı',Math.round(h.insaat),'m²','Emsale dahil toplam inşaat alanı')+g('bodrum','Bodrum / otopark',Math.round(h.bodrum),'m²','Emsal dışı bodrum alanı')+
   g('birim','Birim maliyet',a.birim,'TL/m²','Anahtar teslim yapım maliyeti (arsa hariç)')+g('bodrumOran','Bodrum maliyet oranı',a.bodrumOran,'%')+
   g('proje','Proje, ruhsat, harç',a.proje,'%')+g('genel','Genel gider, finansman',a.genel,'%')+g('beklenmeyen','Beklenmeyen',a.beklenmeyen,'%')+'</div>'+
   (a.birimDegisti?'':'<div class="uyari-k">Birim maliyet örnek değerdir; kendi teklif/keşif rakamınızı girin (bkz. Çevre ve Şehircilik Bakanlığı yıllık "Yapı Yaklaşık Birim Maliyetleri" tebliği).</div>')+
   '<table class=k>'+h.kalem.map(([k,v])=>'<tr><td>'+k+'</td><td>'+TLk(v)+'</td></tr>').join('')+
   '<tr><td>Proje, ruhsat, harç</td><td>'+TLk(h.proje)+'</td></tr><tr><td>Genel gider, finansman</td><td>'+TLk(h.genel)+'</td></tr><tr><td>Beklenmeyen</td><td>'+TLk(h.bek)+'</td></tr>'+
   '<tr class=dg-top><td>Toplam maliyet</td><td><b>'+TLk(h.toplamMaliyet)+'</b> ('+sayi(h.insaat?h.toplamMaliyet/h.insaat:0)+' TL/m²)</td></tr></table>';
  s+='<h3>Müteahhit kârlılığı ve kat karşılığı</h3><div class=dg-f>'+g('netBrut','Net / brüt oranı',a.netBrut,'%')+g('satisM2','Konut satış fiyatı',Math.round(h.satisM2),'TL/m²','Boş bırakılırsa konut emsal ortalaması')+
   g('isyeriOran','Ticari alan payı',a.isyeriOran,'%')+g('arsaPay','Arsa sahibine kalan',a.arsaPay,'%')+g('daireNet','Ortalama daire (net)',a.daireNet,'m²')+'</div>'+
   '<table class=k><tr><td>Satılabilir net alan</td><td>'+sayi(h.net)+' m² (≈ '+sayi(h.daire,1)+' daire)</td></tr><tr><td>Toplam satış hasılatı</td><td>'+TLk(h.hasilat)+'</td></tr>'+
   '<tr><td>Arsa sahibine (%'+a.arsaPay+')</td><td>'+TLk(h.arsaPayi)+' · ≈ '+sayi(h.arsaSahibiDaire,1)+' daire</td></tr><tr><td>Müteahhide kalan</td><td>'+TLk(h.muteahhit)+'</td></tr><tr><td>Maliyet</td><td>'+TLk(h.toplamMaliyet)+'</td></tr>'+
   '<tr class=dg-top><td>Müteahhit kârı</td><td><b style="color:'+(h.kar>=0?'#2e7d46':'#b5174f')+'">'+TLk(h.kar)+'</b>'+(h.marj!=null?' · ciro marjı %'+h.marj.toFixed(1)+' · maliyete göre %'+h.karMaliyet.toFixed(1):'')+'</td></tr>'+
   (h.basabasPay!=null?'<tr><td>Başabaş arsa payı</td><td>Arsa sahibine en çok %'+h.basabasPay.toFixed(1)+' verilirse müteahhit zarar etmez</td></tr>':'')+
   (h.arsaNakit!=null?'<tr><td>Arsayı nakit alıp yapmak</td><td>Arsa '+TLk(h.arsaNakit)+' ile kâr '+TLk(h.satinAlKar)+'</td></tr><tr><td>Arsa sahibi için</td><td>Kat karşılığı payı '+TLk(h.arsaPayi)+' ↔ bugün nakit satış '+TLk(h.arsaNakit)+(h.arsaPayi>h.arsaNakit?' (kat karşılığı daha değerli, ama inşaat süresi ve risk beklenir)':' (nakit satış daha değerli)')+'</td></tr>':'')+
   '</table><div class=not>Satış fiyatı bugünkü ilan ortalamasıdır; inşaat süresince fiyat artışı ve maliyet enflasyonu hesaba katılmadı. Vergi (KDV, kurumlar) ve pazarlama giderleri hariçtir.</div>';
  s+='<div class=dg style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap"><button class="dgm kucuk" id=dg_ai>AI yatırım değerlendirmesi</button><button class="dgm kucuk ikinci" id=dg_rapor>PDF rapor</button><button class="dgm kucuk ikinci" id=dg_sifir>Varsayımları sıfırla</button></div>';
 }
 el.innerHTML=s;
 $('dg_getir').onclick=async()=>{const b=$('dg_getir');b.disabled=true;$('dg_d').textContent='Emsal arşivi taranıyor…';
  try{const q=p.q;st.rapor=await j('market/report',{method:'POST',body:JSON.stringify({province:q.ilAd,district:q.ilceAd,neighborhood:q.mahalleAd,areaM2:Math.round(parselAlan(p)),block:q.adaNo,parcel:q.parselNo,lat:p.lat,lng:p.lng})});st.pid=p.id;
   if(!b.isConnected)return; // bu arada başka panele geçildi
   A.PNL.deger(el);if(!st.rapor.total&&$('dg_d'))$('dg_d').innerHTML='Bu ilçe için arşivde ilan yok. veri.xresoftware.com.tr ilanları her 3 saatte bir otomatik aktarılır; bu ilçede henüz taranmış ilan yoksa İlan5 eklentisiyle tarayın.'}
  catch(e){if(b.isConnected){$('dg_d').textContent='Alınamadı: '+e.message;b.disabled=false}}};
 if(!r)return;
 el.querySelectorAll('#dg_hk [data-h]').forEach(b=>b.onclick=()=>{el.querySelectorAll('#dg_hk button').forEach(x=>x.classList.toggle('on',x==b));if(b.dataset.h)haritaCiz(b.dataset.h);else{st.katman.clearLayers();A.durum('')}});
 el.querySelectorAll('.dg-f input').forEach(i=>i.onchange=()=>{const k=i.id.slice(3),a=ayar(),v=oku(i.value);
  if(k=='insaat'||k=='bodrum'){a[k]=v;a.insaatPid=p.id}else if(k=='satisM2'){a.satisM2=v}else{a[k]=v;if(k=='birim')a.birimDegisti=true}
  ayarYaz(a);const y=el.scrollTop;A.PNL.deger(el);el.scrollTop=y});
 $('dg_sifir').onclick=()=>{localStorage.removeItem('ta_deger_ayar');A.PNL.deger(el)};
 $('dg_rapor').onclick=e=>(A.raporPdf||A.rapor)(p,e.currentTarget);
 $('dg_ai').onclick=()=>{A.yatirimAnalizi=true;A.panel('ai');setTimeout(()=>A.analizBaslat&&A.analizBaslat(),100)};
};
A.parselDinle&&A.parselDinle(p=>{if(!p||p.id!=st.pid){st.katman.clearLayers()}});
// otomatik tarama için: emsal raporunu paneli açmadan getir
A.degerGetir=async p=>{if(st.pid==p.id&&st.rapor)return st.rapor;const q=p.q;st.rapor=await j('market/report',{method:'POST',body:JSON.stringify({province:q.ilAd,district:q.ilceAd,neighborhood:q.mahalleAd,areaM2:Math.round(parselAlan(p)),block:q.adaNo,parcel:q.parselNo,lat:p.lat,lng:p.lng})});st.pid=p.id;return st.rapor};
// rapor bölümü
A.degerRaporHtml=p=>{
 if(!st.rapor||st.pid!=p.id)return '';const h=hesapla();if(!h)return '';
 const sat=(ad,v)=>v?'<tr><td>'+ad+' (TL/m²)</td><td>'+sayi(v.birim.hizli)+'</td><td>'+sayi(v.birim.orta)+'</td><td>'+sayi(v.birim.yuksek)+'</td><td>'+v.n+' ilan</td></tr>':'';
 const degVar=h.ar||h.ko||h.is;
 return (degVar?'<h2>Değerleme (emsal ilanlardan, %'+h.a.pazarlik+' pazarlık payı düşülmüş)</h2><table class=c4><tr><th></th><th>Hızlı satış</th><th>Ortalama</th><th>Yüksek</th><th>Örnek</th></tr>'+sat('Arsa',h.ar)+sat('Konut',h.ko)+sat('İş yeri',h.is)+
  (h.ar&&h.ar.toplam?'<tr><td><b>Parsel değeri</b></td><td>'+TLk(h.ar.toplam.hizli)+'</td><td><b>'+TLk(h.ar.toplam.orta)+'</b></td><td>'+TLk(h.ar.toplam.yuksek)+'</td><td></td></tr>':'')+'</table>':'<h2>Değerleme</h2><p>Bu ilçe için emsal ilan arşivinde yeterli kayıt yok; değer aralığı hesaplanmadı.</p>')+
  (h.insaat?'<h2>Maliyet ve müteahhit kârlılığı</h2><table><tr><td>İnşaat alanı</td><td>'+sayi(h.insaat)+' m² + bodrum '+sayi(h.bodrum)+' m²</td></tr><tr><td>Birim maliyet</td><td>'+sayi(h.a.birim)+' TL/m²</td></tr><tr><td>Toplam maliyet</td><td>'+TLk(h.toplamMaliyet)+'</td></tr><tr><td>Satış hasılatı</td><td>'+TLk(h.hasilat)+' (net '+sayi(h.net)+' m² × '+sayi(h.satisM2)+' TL/m²)</td></tr><tr><td>Arsa sahibi payı (%'+h.a.arsaPay+')</td><td>'+TLk(h.arsaPayi)+'</td></tr><tr><td>Müteahhit kârı</td><td><b>'+TLk(h.kar)+'</b>'+(h.marj!=null?' · ciro marjı %'+h.marj.toFixed(1):'')+'</td></tr>'+(h.basabasPay!=null?'<tr><td>Başabaş arsa payı</td><td>%'+h.basabasPay.toFixed(1)+'</td></tr>':'')+'</table>':'');
};
// AI analizine giden ek bağlam: kodda hesaplanmış değerleme ve kârlılık
A.degerAiBaglam=p=>{
 if(!st.rapor||st.pid!=p.id)return null;const h=hesapla();if(!h)return null;const r5=n=>n==null?null:Math.round(n/1000)*1000;
 const b=v=>v&&{hizli:Math.round(v.birim.hizli),ortalama:Math.round(v.birim.orta),yuksek:Math.round(v.birim.yuksek),ornek:v.n};
 return {pazarlikPayiYuzde:h.a.pazarlik,m2Fiyatlari_TL:{arsa:b(h.ar),konut:b(h.ko),isyeri:b(h.is)},parselDegeri_TL:h.ar&&h.ar.toplam?{hizli:r5(h.ar.toplam.hizli),ortalama:r5(h.ar.toplam.orta),yuksek:r5(h.ar.toplam.yuksek)}:null,
  proje:h.insaat?{insaatM2:Math.round(h.insaat),bodrumM2:Math.round(h.bodrum),birimMaliyet_TL:h.a.birim,toplamMaliyet_TL:r5(h.toplamMaliyet),satisHasilati_TL:r5(h.hasilat),arsaSahibiPayiYuzde:h.a.arsaPay,muteahhitKari_TL:r5(h.kar),ciroMarjiYuzde:h.marj&&+h.marj.toFixed(1),basabasArsaPayiYuzde:h.basabasPay&&+h.basabasPay.toFixed(1)}:null};
};
})();
