/* Otomatik tarama: parsel seçildiğinde açık kaynakları kendiliğinden sorgular ve sonuçları karta,
   imar formuna, değerleme ve rapora işler. Kullanıcının elle girdiği imar beyanı her zaman önceliklidir.
   Kaynaklar: belediye KEOS (imar planı, bina), TKGM alım-satım yoğunluğu, OpenStreetMap çevre,
   Copernicus DEM kot, emsal ilan arşivi, ÇŞİDB çevre düzeni planı. */
(function(){
const A=window.A,$=A.$,esc=A.esc;
const ADIM=[['imar','İmar','Belediye kent bilgi sistemi (KEOS)'],['kot','Kot','Copernicus DEM'],['cevre','Çevre','OpenStreetMap'],['deger','Emsal','İlan arşivi'],['tkgm','TKGM','TKGM alım-satım yoğunluğu'],['plan','Plan','ÇŞİDB çevre düzeni planı']];
const st={pid:null,d:{},durum:{},calisiyor:false};
A.oto={son:()=>st.pid==(A.sonParsel()||{}).id?st.d:{},durum:()=>({...st.durum})};
async function j(yol,o){const r=await fetch('api/'+yol,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},o));
 let d=null;try{d=await r.json()}catch(e){}if(!r.ok)throw Error((d&&d.error)||('Sunucu '+r.status));return d}
// ---------- kartta küçük durum şeridi ----------
function serit(){
 const k=$('k_oto');if(!k)return;
 k.innerHTML=ADIM.map(([key,ad,kaynak])=>{const s=st.durum[key]||'bekle';return '<span class="oto '+s+'" data-k="'+key+'" title="'+esc(kaynak)+': '+({bekle:'sırada',calis:'sorgulanıyor',ok:'alındı',yok:'veri yok',hata:'ulaşılamadı'}[s]||s)+(st.d[key+'Neden']?' · '+esc(st.d[key+'Neden']):'')+'">'+ad+'</span>'}).join('');
 k.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>({imar:()=>A.imarAc&&A.imarAc(A.sonParsel()),cevre:()=>A.panel('cevre'),deger:()=>A.panel('deger'),tkgm:()=>A.panel('deger'),kot:()=>{},plan:()=>A.imarAc&&A.imarAc(A.sonParsel())})[b.dataset.k]());
}
const isaretle=(k,s,neden)=>{st.durum[k]=s;if(neden)st.d[k+'Neden']=neden;serit()};
// ---------- belediye imarını uygula ----------
function imarUygula(p,r){
 const o=r.ozet||{};if(!o.fonksiyon&&o.kat==null&&o.emsal==null)return false;
 const mevcut=A.imarBeyan.al(p.id);if(mevcut&&mevcut.kaynak!=='belediye')return false; // kullanıcı beyanı öncelikli
 // emsal belediyede yoksa uydurulmaz: beyan yazılmaz, plan bilgisi kartta gösterilir ve kullanıcıdan emsal istenir
 // emsalsiz ama kat adedi yazan planlar (ör. Çankaya "KONUT 4KAT"): emsal uydurulmaz, kat adedi esas alınır;
 // taban TAKS (belgede yoksa 0,40 varsayımı, açıkça yazılır) ve çekme mesafeleriyle sınırlanır.
 const katEsasli=o.emsal==null&&o.kat>0;
 if(o.emsal==null&&!katEsasli)return false;
 const taks=o.taks||null,emsal=o.emsal??null;
 const kayit={emsal,katEsasli,taks,kat:o.kat,hmax:o.hmax,on:o.onBahce,yan:o.yanBahce,
  not:[o.fonksiyon,o.nizam&&('Nizam: '+o.nizam),...(o.planNotlari||[])].filter(Boolean).join(' · ').slice(0,500),
  kaynak:'belediye',kaynakAdres:r.kaynak,il:p.q.ilAd,ilce:p.q.ilceAd,mah:p.q.mahalleAd,ada:p.q.adaNo,parsel:p.q.parselNo};
 if(!kayit.emsal&&!katEsasli)return false;
 A.imarBeyan.yaz(p.id,kayit);const b=A.imarBeyan.al(p.id);A.imarBeyan.uygula(p,b);
 if($('k_yapi_oz'))A.yapiOzet&&A.yapiOzet(p);A.yapi.guncelle&&A.yapi.guncelle();A.imarKart&&A.imarKart(p);A.ucb&&A.ucb.yenile&&A.ucb.yenile();
 return true;
}
// ---------- e-İmar kaynak zinciri: konuma göre en iyi açık kaynak ----------
const sade=x=>String(x||'').toLocaleUpperCase('tr').replace(/İ/g,'I').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^A-Z0-9]/g,'');
const sy=v=>{const n=parseFloat(String(v??'').replace(',','.'));return isFinite(n)?n:null};
const qs=o=>Object.entries(o).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
async function imarZinciri(p){
 const q=p.q,il=sade(q.ilAd),ilce=sade(q.ilceAd),temel={ada:q.adaNo,parsel:q.parselNo,ilce:q.ilceAd,mahalle:q.mahalleAd};
 const notlar=[];
 // İstanbul: İBB e-Plan plan durumu (lejant/fonksiyon ve plan adları)
 if(il==='ISTANBUL'){
  try{const r=await j('xre13/ibb?'+qs(temel));
   if(r&&r.url&&!r.error){return {available:true,kaynak:r.url,belge:r.url,sorgu:new Date().toISOString(),saglayici:'İBB e-Plan',
    ozet:{fonksiyon:(r.functions||[])[0]||null,digerFonksiyonlar:(r.functions||[]).slice(1),planNotlari:(r.plans||[]).slice(0,6).map(x=>'Plan: '+x),emsal:null,taks:null,kat:null,hmax:null,nizam:null,yapi:[],nitelik:null,tapuAlan:r.area||null}}}
   notlar.push('İBB: '+((r&&r.error)||'kayıt yok'))}catch(e){notlar.push('İBB: '+e.message)}
 }
 // Çankaya: belediyenin e-İmar belgesi (TAKS, KAKS, kat, nizam, çekmeler)
 if(il==='ANKARA'&&ilce==='CANKAYA'){
  try{const r=await j('xre13/cankaya?'+qs(temel));
   if(r&&r.rows&&r.rows.length){const rows=[...r.rows].sort((x,y)=>(+y[11]||0)-(+x[11]||0)),m=rows[0];
    return {available:true,kaynak:r.url,belge:r.url,sorgu:new Date().toISOString(),saglayici:'Çankaya e-İmar',
     ozet:{fonksiyon:m[2],nizam:m[3],taks:sy(m[4]),emsal:sy(m[5]),kat:sy(m[6]),onBahce:sy(m[7]),yanBahce:sy(m[8]),arkaBahce:sy(m[9]),hmax:sy(m[10]),digerFonksiyonlar:rows.slice(1).map(x=>x[2]),planNotlari:[],yapi:[],nitelik:null,tapuAlan:r.area||null}}}
   notlar.push('Çankaya: '+((r&&(r.error||(r.empty&&'belgede fonksiyon yok')))||'kayıt yok'))}catch(e){notlar.push('Çankaya: '+e.message)}
 }
 // Türkiye geneli: belediyenin Netcad KEOS kent bilgi sistemi (otomatik keşif)
 let keos=null;
 try{keos=await j('belediye/imar',{method:'POST',body:JSON.stringify({province:q.ilAd,district:q.ilceAd,neighborhood:q.mahalleAd,mahalleId:q.mahalleId,block:q.adaNo,parcel:q.parselNo})});
  if(keos&&keos.available)keos.saglayici=keos.saglayici||'Belediye KEOS';else notlar.push('KEOS: '+((keos&&keos.reason)||'yok'))}catch(e){notlar.push('KEOS: '+e.message)}
 // Ankara (Çankaya dışı): Büyükşehir e-İmar raporu bağlantısı
 if(il==='ANKARA'&&ilce!=='CANKAYA'&&!(keos&&keos.available&&keos.belge)){
  try{const r=await j('xre13/abb?'+qs(temel));if(r&&r.url){if(keos&&keos.available){keos.belge=keos.belge||r.url;return keos}
   return {available:true,kaynak:r.url,belge:r.url,sorgu:new Date().toISOString(),saglayici:'Ankara BB e-İmar',ozet:{fonksiyon:null,planNotlari:['Değerler Büyükşehir e-İmar raporunda (belge bağlantısı)'],yapi:[],digerFonksiyonlar:[]}}}}
  catch(e){notlar.push('ABB: '+e.message)}
 }
 if(keos&&keos.available)return keos;
 return {available:false,reason:notlar.join(' · ')||'Bu belediye için açık e-İmar servisi bulunamadı.'};
}
// ---------- ana akış ----------
async function tara(p){
 if(!p||!A.sunucuVar)return;await A.sunucuHazir;if(!A.sunucu)return;
 st.pid=p.id;st.d={};st.durum={};ADIM.forEach(([k])=>st.durum[k]='bekle');serit();
 const ayni=()=>st.pid==p.id,q=p.q;
 const is=async(k,f)=>{isaretle(k,'calis');try{const r=await f();if(!ayni())return;isaretle(k,r===false?'yok':'ok')}catch(e){if(ayni())isaretle(k,'hata',e.message)}};
 let bitti;st.bitti=new Promise(r=>bitti=r);
 await Promise.all([
  is('imar',async()=>{const r=await imarZinciri(p);st.d.imar=r;if(!r.available){st.d.imarNeden=r.reason;return false}imarUygula(p,r);A.imarKart&&A.imarKart(p);return true}),
  is('kot',async()=>{if(!$('k_kot'))return false;await A.kotGoster(p);return !!p.kot}),
  is('cevre',async()=>{st.d.cevre=await A.cevreTara(p);if(ayni()&&$('cv_tara')&&!document.querySelector('.cv-risk'))A.PNL.cevre($('pgov'));return true}),
  is('deger',async()=>{const r=await A.degerGetir(p);st.d.deger=r;if(ayni()&&$('dg_getir')&&!document.querySelector('.dg-t'))A.PNL.deger($('pgov'));return !!(r&&r.total)}),
  is('tkgm',async()=>{const r=await j('auto/tkgm-satis',{method:'POST',body:JSON.stringify({province:q.ilAd,district:q.ilceAd,lat:p.lat,lng:p.lng})});st.d.tkgm=r;if(!r.available){st.d.tkgmNeden=(r.notes||[]).join('; ')||'TKGM verisi alınamadı';return false}return true}),
  is('plan',async()=>{await A.imarSorgu(p);st.d.plan=p.imar||[];return (p.imar||[]).length>0})
 ]);
 if(ayni()&&A.yapi&&A.yapi.guncelle)A.yapi.guncelle();
 bitti();if(ayni()&&$('ai_ozet')&&A.analizOzet)A.analizOzet($('ai_ozet'));
}
A.otoBitti=()=>st.bitti||Promise.resolve();
A.parselDinle(p=>{if(p&&p.id!==st.pid)setTimeout(()=>tara(A.sonParsel()),300)});
A.otoSerit=serit;A.otoTara=()=>{st.pid=null;tara(A.sonParsel())};
// ---------- kartta belediye imar satırı ----------
const eskiKart=A.imarKart;
A.imarKart=p=>{eskiKart&&eskiKart(p);const k=$('k_imar');if(!k)return;const r=st.pid==p.id&&st.d.imar;if(!r||!r.available)return;const o=r.ozet||{};
 const b=A.imarBeyan.al(p.id),sy=x=>Number(x).toLocaleString('tr',{maximumFractionDigits:2});
 if(b&&b.kaynak==='belediye'){const kb=k.querySelector('.k-beyan');if(kb)kb.remove()} // aynı bilgi aşağıdaki belediye satırında
 const parca=[o.fonksiyon,o.kat!=null&&o.kat+' kat',o.hmax&&('Hmax '+sy(o.hmax)+' m'),o.emsal&&('E '+sy(o.emsal)),o.taks&&('TAKS '+sy(o.taks)),o.nizam].filter(Boolean);
 const say={};((r.yapi&&r.yapi.length?r.yapi.map(y=>({kat:+y.katadedi||null})):o.yapi)||[]).forEach(y=>{if(y.kat)say[y.kat]=(say[y.kat]||0)+1});
 const yapi=Object.entries(say).map(([k,n])=>(n>1?n+' bina ':'')+k+' kat');
 k.insertAdjacentHTML('beforeend','<div class=k-bel title="'+esc(r.kaynak)+'">🏛 '+esc(r.saglayici||'Belediye planı')+(r.belge?' (<a target=_blank rel=noopener href="'+esc(r.belge)+'">belge</a>)':'')+': <b>'+esc(parca.join(' · ')||'kayıt var')+'</b>'+(yapi.length?' · mevcut: '+esc(yapi.join(', ')):'')+(o.emsal==null&&!(b&&b.kaynak!=='belediye')?(b&&b.katEsasli?'<small> · emsal belgede yok; yapılaşma '+b.kat+' kat ve TAKS '+(b.taks?sy(b.taks):'0,40 (varsayım)')+' ile hesaplandı. Kesin değer için belgeyi kontrol edin.</small>':'<small> · emsal belediye sisteminde yok: İmar\'a basıp belgedeki emsali girin</small>'):'')+'</div>');
};
// ---------- rapor bölümü ----------
A.otoRaporHtml=p=>{
 const d=A.oto.son();let h='';
 if(d.imar&&d.imar.available){const o=d.imar.ozet||{},sat=(a,v)=>v!=null&&v!==''?'<tr><td>'+a+'</td><td>'+esc(v)+'</td></tr>':'';
  h+='<h2>Belediye imar bilgisi ('+esc(d.imar.saglayici||'belediye')+')</h2><table>'+sat('Plan fonksiyonu',o.fonksiyon)+sat('Diğer fonksiyonlar',(o.digerFonksiyonlar||[]).join(', '))+sat('Kat adedi',o.kat)+sat('Hmax (m)',o.hmax)+sat('Emsal',o.emsal)+sat('TAKS',o.taks)+sat('Nizam',o.nizam)+sat('Ön / yan bahçe (m)',[o.onBahce,o.yanBahce].filter(x=>x!=null).join(' / '))+sat('Plan',[o.planAdi,o.olcek,o.meclisTarihi&&('meclis '+o.meclisTarihi)].filter(Boolean).join(' · '))+sat('Tapu cinsi',o.nitelik)+sat('Plan notları',(o.planNotlari||[]).join(' | '))+sat('Mevcut yapılar',(o.yapi||[]).map(y=>[y.ad,y.kat&&y.kat+' kat',y.daire&&y.daire+' daire'].filter(Boolean).join(' ')).join('; '))+'</table><small>Kaynak: '+esc(d.imar.kaynak)+' ('+new Date(d.imar.sorgu).toLocaleDateString('tr')+'). Resmî imar durum belgesi yerine geçmez.</small>'}
 if(d.tkgm&&d.tkgm.available)h+='<h2>TKGM alım-satım (parsel çevresi)</h2><table><tr><th style="text-align:left">Yıl</th><th>500 m</th><th>1 km</th><th>3 km</th><th>İlçe toplam</th></tr>'+d.tkgm.years.map(y=>'<tr><td>'+y.year+'</td>'+y.near.map(n=>'<td style="text-align:right">'+n.transactions.toLocaleString('tr')+'</td>').join('')+'<td style="text-align:right">'+y.district.transactions.toLocaleString('tr')+'</td></tr>').join('')+'</table><small>Kaynak: '+esc(d.tkgm.source)+' (işlem adedi; fiyat değildir).</small>';
 return h;
};
A.otoTkgmHtml=()=>{const d=A.oto.son();if(!d.tkgm||!d.tkgm.available)return '';const Y=d.tkgm.years,mx=Math.max(...Y.map(y=>(y.near[1]||{}).transactions||0),1);
 return '<h3>TKGM alım-satım (1 km)</h3><div class=tk-bar>'+Y.map(y=>{const v=(y.near[1]||{}).transactions||0;return '<div><span style="height:'+Math.max(4,v/mx*70)+'px" title="'+y.year+': '+v+' işlem"></span><b>'+v.toLocaleString('tr')+'</b><small>'+y.year+'</small></div>'}).join('')+'</div>'};
})();

// ---------- yan sekmeler: açılınca hazır (ek tıklama yok) ----------
(function(){
 const A=window.A,$=A.$,esc=A.esc;
 // İmar penceresi: otomatik bulunan belediye verisi en üstte; beyan yoksa form alanları doldurulur
 const eskiImar=A.imarAc;
 A.imarAc=async(p,odak)=>{
  await eskiImar(p,odak);
  const r=A.oto.son().imar,g=$('im_gov');if(!g||!p)return;
  let h;
  if(r&&r.available){const o=r.ozet||{},sy=x=>Number(x).toLocaleString('tr',{maximumFractionDigits:2}),sat=(a,v)=>v!=null&&v!==''?'<tr><td>'+a+'</td><td><b>'+esc(v)+'</b></td></tr>':'';
   h='<div class=im-oto><div class=im-oto-b>✓ '+esc(r.saglayici||'Belediye')+' · otomatik sorgulandı'+(r.belge?' · <a target=_blank rel=noopener href="'+esc(r.belge)+'">belediye belgesini aç</a>':'')+'</div><table class=k>'+
    sat('Fonksiyon',o.fonksiyon)+sat('Nizam',o.nizam)+sat('Kat adedi',o.kat)+sat('Hmax (m)',o.hmax!=null?sy(o.hmax):null)+sat('Emsal (KAKS)',o.emsal!=null?sy(o.emsal):'belgede yok')+sat('TAKS',o.taks!=null?sy(o.taks):null)+
    sat('Ön / yan / arka bahçe (m)',[o.onBahce,o.yanBahce,o.arkaBahce].some(x=>x!=null)?[o.onBahce,o.yanBahce,o.arkaBahce].map(x=>x==null?'—':sy(x)).join(' / '):null)+
    sat('Diğer fonksiyonlar',(o.digerFonksiyonlar||[]).join(', '))+sat('Plan notları',(o.planNotlari||[]).join(' · '))+'</table></div>';
   // form ön doldurma (kullanıcının kayıtlı beyanı yoksa)
   const b=A.imarBeyan.al(p.id);if(!b||b.kaynak==='belediye'){const yaz=(id,v)=>{const e=$(id);if(e&&!e.value&&v!=null)e.value=String(v).replace('.',',')};
    yaz('im_emsal',o.emsal);yaz('im_taks',o.taks);yaz('im_kat',o.kat);yaz('im_hmax',o.hmax);yaz('im_on',o.onBahce);yaz('im_yan',o.yanBahce)}
  }else{const d=A.oto.durum().imar;h='<div class=im-oto bos><div class=im-oto-b>'+(d=='calis'||d=='bekle'?'⏳ Belediye e-İmar sorgulanıyor…':'Belediye e-İmar verisi otomatik alınamadı'+(A.oto.son().imarNeden?': '+esc(A.oto.son().imarNeden):'')+'. Belgedeki değerleri aşağıya girin ya da belgeyi yükleyin.')+'</div></div>'}
  g.insertAdjacentHTML('afterbegin',h);
  // otomatik sorgu başarılıysa e-Devlet / arama bağlantıları kapalı bir bölüme iner (ekran kalabalığı)
  if(r&&r.available){const h3=[...g.querySelectorAll('h3')],b1=h3.find(x=>/^1\s*·/.test(x.textContent)),b2=h3.find(x=>/^2\s*·/.test(x.textContent));
   if(b1&&b2&&b1.parentNode===b2.parentNode){const d=document.createElement('details');d.className='im-diger';d.innerHTML='<summary>Diğer resmî kaynaklar (e-Devlet, e-Plan, çevre düzeni planı)</summary>';
    b1.parentNode.insertBefore(d,b1);let n=b1.nextSibling;b1.remove();while(n&&n!==b2){const s=n.nextSibling;d.appendChild(n);n=s}}
   const o=r.ozet||{};if(o.emsal==null&&o.kat>0)g.querySelector('.im-oto').insertAdjacentHTML('beforeend','<div class=not style="margin-top:6px">Bu planda emsal yazmıyor; yapılaşma <b>'+o.kat+' kat</b> ve çekme mesafeleriyle hesaplanıyor (TAKS belgede yoksa 0,40 varsayılır). Belgede farklı bir emsal/TAKS görürseniz aşağıya girip kaydedin.</div>')}
 };
 // Analiz sekmesi: açılınca bu parsel için analiz yoksa kendiliğinden başlar
 const eskiAi=A.PNL.ai,yapildi=new Set();
 A.PNL.ai=el=>{eskiAi(el);const p=A.sonParsel&&A.sonParsel();
  if(p&&A.sunucu&&A.analizBaslat&&!(A.sonAnaliz&&A.sonAnaliz.id==p.id)&&!yapildi.has(p.id)){yapildi.add(p.id);setTimeout(()=>{if($('ai_go'))A.analizBaslat()},150)}};
})();
// Belediye / kamu sitelerine giden bağlantılar kaynak bilgisi (Referer) göndermez: bazı belediyeler (ör. Bodrum)
// başka siteden gelen belge bağlantısını ana sayfaya yönlendiriyor.
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href]');if(!a)return;
 try{if(/\.(bel|gov)\.tr$/i.test(new URL(a.href,location.href).hostname)){a.rel='noopener noreferrer';a.referrerPolicy='no-referrer'}}catch(x){}},true);
