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
 if(o.emsal==null)return false;
 const taks=o.taks||null,emsal=o.emsal;
 const kayit={emsal,taks,kat:o.kat,hmax:o.hmax,on:o.onBahce,yan:o.yanBahce,
  not:[o.fonksiyon,o.nizam&&('Nizam: '+o.nizam),...(o.planNotlari||[])].filter(Boolean).join(' · ').slice(0,500),
  kaynak:'belediye',kaynakAdres:r.kaynak,il:p.q.ilAd,ilce:p.q.ilceAd,mah:p.q.mahalleAd,ada:p.q.adaNo,parsel:p.q.parselNo};
 if(!kayit.emsal)return false;
 A.imarBeyan.yaz(p.id,kayit);const b=A.imarBeyan.al(p.id);A.imarBeyan.uygula(p,b);
 if($('k_yapi_oz'))A.yapiOzet&&A.yapiOzet(p);A.yapi.guncelle&&A.yapi.guncelle();A.imarKart&&A.imarKart(p);A.ucb&&A.ucb.yenile&&A.ucb.yenile();
 return true;
}
// ---------- ana akış ----------
async function tara(p){
 if(!p||!A.sunucuVar)return;await A.sunucuHazir;if(!A.sunucu)return;
 st.pid=p.id;st.d={};st.durum={};ADIM.forEach(([k])=>st.durum[k]='bekle');serit();
 const ayni=()=>st.pid==p.id,q=p.q;
 const is=async(k,f)=>{isaretle(k,'calis');try{const r=await f();if(!ayni())return;isaretle(k,r===false?'yok':'ok')}catch(e){if(ayni())isaretle(k,'hata',e.message)}};
 await Promise.all([
  is('imar',async()=>{
   // Çankaya: belediyenin e-İmar belgesi (V8 sorgusu) KEOS'tan daha ayrıntılı; önce o denenir
   if(/^cankaya$/i.test(String(q.ilceAd||'').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i'))){
    try{const c=await j('xre8/cankaya?ada='+encodeURIComponent(q.adaNo)+'&parsel='+encodeURIComponent(q.parselNo));
     if(c&&c.rows&&c.rows.length){const sade=x=>String(x||'').toLocaleUpperCase('tr').replace(/İ/g,'I').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]/g,'');
      const rows=[...c.rows].sort((x,y)=>(+y[11]||0)-(+x[11]||0)),m=rows.find(x=>sade(x[0])===sade(q.mahalleAd))||rows[0],sy=v=>{const n=parseFloat(String(v??'').replace(',','.'));return isFinite(n)?n:null};
      const r={available:true,kaynak:c.url,sorgu:new Date().toISOString(),belge:c.url,ozet:{fonksiyon:m[2],nizam:m[3],taks:sy(m[4]),emsal:sy(m[5]),kat:sy(m[6]),onBahce:sy(m[7]),yanBahce:sy(m[8]),arkaBahce:sy(m[9]),hmax:sy(m[10]),digerFonksiyonlar:rows.filter(x=>x!==m).map(x=>x[2]),planNotlari:[],yapi:[],nitelik:null}};
      st.d.imar=r;imarUygula(p,r);A.imarKart&&A.imarKart(p);return true}}catch(e){}
   }
   const r=await j('belediye/imar',{method:'POST',body:JSON.stringify({province:q.ilAd,district:q.ilceAd,neighborhood:q.mahalleAd,mahalleId:q.mahalleId,block:q.adaNo,parcel:q.parselNo})});
   st.d.imar=r;if(!r.available){st.d.imarNeden=r.reason;return false}imarUygula(p,r);A.imarKart&&A.imarKart(p);return true}),
  is('kot',async()=>{if(!$('k_kot'))return false;await A.kotGoster(p);return !!p.kot}),
  is('cevre',async()=>{st.d.cevre=await A.cevreTara(p);if(ayni()&&$('cv_tara')&&!document.querySelector('.cv-risk'))A.PNL.cevre($('pgov'));return true}),
  is('deger',async()=>{const r=await A.degerGetir(p);st.d.deger=r;if(ayni()&&$('dg_getir')&&!document.querySelector('.dg-t'))A.PNL.deger($('pgov'));return !!(r&&r.total)}),
  is('tkgm',async()=>{const r=await j('auto/tkgm-satis',{method:'POST',body:JSON.stringify({province:q.ilAd,district:q.ilceAd,lat:p.lat,lng:p.lng})});st.d.tkgm=r;if(!r.available){st.d.tkgmNeden=(r.notes||[]).join('; ')||'TKGM verisi alınamadı';return false}return true}),
  is('plan',async()=>{await A.imarSorgu(p);st.d.plan=p.imar||[];return (p.imar||[]).length>0})
 ]);
 if(ayni()&&A.yapi&&A.yapi.guncelle)A.yapi.guncelle();
}
A.parselDinle(p=>{if(p&&p.id!==st.pid)setTimeout(()=>tara(A.sonParsel()),300)});
A.otoSerit=serit;A.otoTara=()=>{st.pid=null;tara(A.sonParsel())};
// ---------- kartta belediye imar satırı ----------
const eskiKart=A.imarKart;
A.imarKart=p=>{eskiKart&&eskiKart(p);const k=$('k_imar');if(!k)return;const r=st.pid==p.id&&st.d.imar;if(!r||!r.available)return;const o=r.ozet||{};
 const b=A.imarBeyan.al(p.id),sy=x=>Number(x).toLocaleString('tr',{maximumFractionDigits:2});
 const parca=[o.fonksiyon,o.kat!=null&&o.kat+' kat',o.hmax&&('Hmax '+sy(o.hmax)+' m'),o.emsal&&('E '+sy(o.emsal)),o.taks&&('TAKS '+sy(o.taks)),o.nizam].filter(Boolean);
 const say={};((r.yapi&&r.yapi.length?r.yapi.map(y=>({kat:+y.katadedi||null})):o.yapi)||[]).forEach(y=>{if(y.kat)say[y.kat]=(say[y.kat]||0)+1});
 const yapi=Object.entries(say).map(([k,n])=>(n>1?n+' bina ':'')+k+' kat');
 k.insertAdjacentHTML('beforeend','<div class=k-bel title="'+esc(r.kaynak)+'">🏛 Belediye planı'+(r.belge?' (<a target=_blank rel=noopener href="'+esc(r.belge)+'">belge</a>)':'')+': <b>'+esc(parca.join(' · ')||'kayıt var')+'</b>'+(yapi.length?' · mevcut: '+esc(yapi.join(', ')):'')+(o.emsal==null&&!(b&&b.kaynak!=='belediye')?'<small> · emsal belediye sisteminde yok: İmar\'a basıp belgedeki emsali girin</small>':'')+'</div>');
};
// ---------- rapor bölümü ----------
A.otoRaporHtml=p=>{
 const d=A.oto.son();let h='';
 if(d.imar&&d.imar.available){const o=d.imar.ozet||{},sat=(a,v)=>v!=null&&v!==''?'<tr><td>'+a+'</td><td>'+esc(v)+'</td></tr>':'';
  h+='<h2>Belediye imar bilgisi (KEOS)</h2><table>'+sat('Plan fonksiyonu',o.fonksiyon)+sat('Diğer fonksiyonlar',(o.digerFonksiyonlar||[]).join(', '))+sat('Kat adedi',o.kat)+sat('Hmax (m)',o.hmax)+sat('Emsal',o.emsal)+sat('TAKS',o.taks)+sat('Nizam',o.nizam)+sat('Ön / yan bahçe (m)',[o.onBahce,o.yanBahce].filter(x=>x!=null).join(' / '))+sat('Tapu cinsi',o.nitelik)+sat('Plan notları',(o.planNotlari||[]).join(' | '))+sat('Mevcut yapılar',(o.yapi||[]).map(y=>[y.ad,y.kat&&y.kat+' kat',y.daire&&y.daire+' daire'].filter(Boolean).join(' ')).join('; '))+'</table><small>Kaynak: '+esc(d.imar.kaynak)+' ('+new Date(d.imar.sorgu).toLocaleDateString('tr')+'). Resmî imar durum belgesi yerine geçmez.</small>'}
 if(d.tkgm&&d.tkgm.available)h+='<h2>TKGM alım-satım (parsel çevresi)</h2><table><tr><th style="text-align:left">Yıl</th><th>500 m</th><th>1 km</th><th>3 km</th><th>İlçe toplam</th></tr>'+d.tkgm.years.map(y=>'<tr><td>'+y.year+'</td>'+y.near.map(n=>'<td style="text-align:right">'+n.transactions.toLocaleString('tr')+'</td>').join('')+'<td style="text-align:right">'+y.district.transactions.toLocaleString('tr')+'</td></tr>').join('')+'</table><small>Kaynak: '+esc(d.tkgm.source)+' (işlem adedi; fiyat değildir).</small>';
 return h;
};
A.otoTkgmHtml=()=>{const d=A.oto.son();if(!d.tkgm||!d.tkgm.available)return '';const Y=d.tkgm.years,mx=Math.max(...Y.map(y=>(y.near[1]||{}).transactions||0),1);
 return '<h3>TKGM alım-satım (1 km)</h3><div class=tk-bar>'+Y.map(y=>{const v=(y.near[1]||{}).transactions||0;return '<div><span style="height:'+Math.max(4,v/mx*70)+'px" title="'+y.year+': '+v+' işlem"></span><b>'+v.toLocaleString('tr')+'</b><small>'+y.year+'</small></div>'}).join('')+'</div>'};
})();
