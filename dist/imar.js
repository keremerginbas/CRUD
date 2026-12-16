/* İmar durumu akışı: belediye e-imar bağlantısı (data/eimar.json), ÇŞİDB plan katmanları ve
   imar durum belgesinden girilen Emsal / TAKS / kat değerleri ("üye beyanı"). Beyan parsel bazında saklanır,
   Yapılaşma hesabı, 3B kütle ve rapor bu değerleri kullanır. Ortak nesne: window.A.imarBeyan, A.imarAc */
(function(){
const A=window.A,$=A.$,esc=A.esc;
const BK='ta_imar_beyan';
const oku=()=>{try{return JSON.parse(localStorage.getItem(BK)||'{}')}catch(e){return{}}};
A.imarBeyan={
 al:id=>oku()[id]||null,
 yaz:(id,o)=>{const n=oku();n[id]=Object.assign({},o,{t:Date.now()});localStorage.setItem(BK,JSON.stringify(n));return n[id]},
 sil:id=>{const n=oku();delete n[id];localStorage.setItem(BK,JSON.stringify(n))},
 // beyanı Yapılaşma ayarına uygular; kat boşsa emsal/TAKS'tan türetilir
 uygula:(p,b)=>{if(!b)return false;const a=A.yapi.ayar;a.tip='beyan';a.kaks=+b.emsal||(b.katEsasli&&+b.kat?+b.kat:a.kaks);a.taks=+b.taks||.40;
  // kat: belgede yazan kat > Yençok/kat yüksekliği > emsal/TAKS. Girilen kat Yençok yüzünden sessizce düşürülmez (hesapta uyarı verilir)
  a.hmax=+b.hmax||null;a.kat=+b.kat||(a.hmax?Math.max(1,Math.floor(a.hmax/a.hkat+1e-6)):Math.max(1,Math.ceil((a.kaks||1)/a.taks-1e-6)));
  if(b.on!=null&&b.on!=='')a.on=+b.on;if(b.yan!=null&&b.yan!=='')a.yan=+b.yan;return true},
 ozet:b=>b?(b.emsal?'E='+b.emsal:'Emsal belgede yok (kat adedi esas)')+(b.taks?' · TAKS '+b.taks:' · TAKS 0,40 (varsayım)')+(b.kat?' · '+b.kat+' kat':' · kat emsalden')+(b.hmax?' · Hmax '+b.hmax+' m':''):''
};
const nrm=s=>String(s||'').toLocaleUpperCase('tr').replace(/İ/g,'I').replace(/Ğ/g,'G').replace(/Ü/g,'U').replace(/Ş/g,'S').replace(/Ö/g,'O').replace(/Ç/g,'C').replace(/[^A-Z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
let EIMAR=null;
const eimarYukle=()=>EIMAR||(EIMAR=fetch('data/eimar.json').then(r=>r.ok?r.json():{}).catch(()=>({})));
// il/ilçe için bilinen e-imar bağlantıları
async function belediyeLinkleri(q){
 const d=await eimarYukle();const il=nrm(q.ilAd),ilce=nrm(q.ilceAd);const out=[];
 for(const k of [il+'/'+ilce,il]){const v=d[k];if(v)(Array.isArray(v)?v:[v]).forEach(x=>out.push(x))}
 return out;
}
function baslikDuzelt(s){return String(s||'').toLocaleLowerCase('tr').replace(/(^|\s)(\S)/g,(m,a,b)=>a+b.toLocaleUpperCase('tr'))}
// ---------- modal ----------
function modal(){let m=$('imarM');if(m)return m;m=document.createElement('div');m.id='imarM';m.innerHTML='<div class=ik><header><h2 id=im_bas>İmar durumu</h2><button id=im_kapat title=Kapat>×</button></header><div id=im_gov></div></div>';document.body.appendChild(m);
 $('im_kapat').onclick=()=>m.style.display='none';m.addEventListener('click',e=>{if(e.target==m)m.style.display='none'});
 document.addEventListener('keydown',e=>{if(e.key=='Escape')m.style.display='none'});return m}
A.imarAc=async(p,odak)=>{
 const m=modal();m.style.display='grid';const q=p.q||{},b=A.imarBeyan.al(p.id)||{};
 $('im_bas').textContent='İmar durumu · '+p.baslik;
 const ilce=baslikDuzelt(q.ilceAd),il=baslikDuzelt(q.ilAd);
 const ara=encodeURIComponent((ilce?ilce+' Belediyesi ':'')+(il?il+' ':'')+'e-imar imar durumu sorgulama');
 $('im_gov').innerHTML=
 '<h3>1 · Belediye e-imar</h3><div id=im_bel class=not>Bakılıyor…</div>'+
 '<div class=dg style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px"><a class="dgm kucuk ikinci" target=_blank rel=noopener href="https://www.google.com/search?q='+ara+'">Belediye e-imar ara</a><a class="dgm kucuk ikinci" target=_blank rel=noopener href="https://www.turkiye.gov.tr/arama?aranan='+encodeURIComponent((ilce||il||'belediye')+' imar')+'&type=3">e-Devlet\'te '+esc(ilce||il||'belediye')+' imar hizmetleri</a><a class="dgm kucuk ikinci" target=_blank rel=noopener href="https://mekansalplan.csb.gov.tr/">e-Plan (ÇŞİDB)</a><button class="dgm kucuk ikinci" id=im_cdp>Çevre düzeni planı katmanları</button></div><div id=im_cdp_s class=not style="margin-top:6px"></div>'+
 '<h3>2 · Belgedeki değerleri girin</h3><div class=not>Belediyeden aldığınız imar durum belgesinde (ya da e-imar sayfasında) yazan değerleri girin. 3B görünüm, Yapılaşma hesabı ve rapor bu değerlerle çalışır; raporda <b>üye beyanı</b> olarak belirtilir.</div>'+
 (A.sunucuVar?'<div class=im-oku><b>Belgeyi otomatik oku</b><div class=not>İmar durum belgesinin fotoğrafını ya da PDF\'ini seçin; yapay zekâ değerleri okuyup aşağıya yazar. Kaydetmeden önce belgeyle karşılaştırın.</div><label class="dgm kucuk" style="display:inline-block;cursor:pointer;margin-top:6px">Belge seç (PDF / fotoğraf)<input type=file id=im_dosya accept="application/pdf,image/*" hidden></label><div id=im_oku_d class=not></div></div>':'')+
 '<div class=ornek><div class=ob>Belgede böyle görünür (örnek)</div><table class=k><tr><td>Emsal (KAKS / E)</td><td><b>1,50</b></td></tr><tr><td>TAKS</td><td><b>0,40</b></td></tr><tr><td>Kat adedi / Yençok</td><td><b>5 kat</b></td></tr></table></div>'+
 '<label class=e>Emsal (KAKS / E) *</label><input type=text id=im_emsal inputmode=decimal placeholder="örn. 1,50" value="'+esc(b.emsal||'')+'"><div class=not>Belgenizde "Emsal", "KAKS" ya da "E=" satırında yazan sayı.</div>'+
 '<div class=sat><div><label class=e>Kat adedi</label><input type=text id=im_kat inputmode=numeric placeholder="örn. 5" value="'+esc(b.kat||'')+'"></div><div><label class=e>Yençok / Hmax (m)</label><input type=text id=im_hmax inputmode=decimal placeholder="örn. 15,50" value="'+esc(b.hmax||'')+'"></div></div><div class=not>"Kat adedi", "Yençok" ya da "Z+4" biçiminde yazar (Z+4 = 5 kat). Boş bırakırsanız kat sayısını emsal ve TAKS belirler.</div>'+
 '<div class=sat><div><label class=e>TAKS</label><input type=text id=im_taks inputmode=decimal placeholder="örn. 0,40 ya da %40" value="'+esc(b.taks||'')+'"></div><div><label class=e>Çekme ön / yan (m)</label><div class=sat><input type=text id=im_on inputmode=decimal placeholder="ön 5" value="'+esc(b.on!=null?b.on:'')+'"><input type=text id=im_yan inputmode=decimal placeholder="yan 3" value="'+esc(b.yan!=null?b.yan:'')+'"></div></div></div><div class=not>TAKS boşsa 0,40 varsayılır ve raporda varsayım olarak yazılır.</div>'+
 '<label class=e>Not (plan notu, belge tarihi vb.)</label><textarea id=im_not rows=2>'+esc(b.not||'')+'</textarea>'+
 '<div id=im_hata class=hata style="margin-top:6px"></div>'+
 '<div class=dg style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px"><button class="dgm" id=im_kaydet>Kaydet</button><button class="dgm" id=im_3b>Kaydet ve 3B\'de gör</button>'+(A.imarBeyan.al(p.id)?'<button class="dgm ikinci" id=im_sil>Beyanı sil</button>':'')+'</div>';
 belediyeLinkleri(q).then(L=>{const k=$('im_bel');if(!k)return;
  k.innerHTML=L.length?'<div class="uy ok">'+esc(ilce||il)+' için bilinen çevrimiçi imar sistemi (e-Devlet bağlantıları e-Devlet girişi ister):</div><ul class=liste>'+L.map(x=>'<li style="cursor:default"><div style="flex:1"><a target=_blank rel=noopener href="'+esc(x.url)+'"><b>'+esc(x.ad)+'</b></a><small>'+esc(x.not||x.url)+'</small></div></li>').join('')+'</ul>'
  :'<div class="uy uyari">'+esc(ilce?ilce+' Belediyesi':'Bu belediye')+'\'nin çevrimiçi imar sistemi bu uygulamada kayıtlı değil. Çoğu belediyenin e-Devlet\'te "e-İmar" ya da "İmar Durum Bilgisi Sorgulama" hizmeti vardır: yukarıdaki <b>e-Devlet</b> düğmesi belediyenin hizmetlerini listeler. Bağlantı biliyorsanız <code>dist/data/eimar.json</code> dosyasına ekleyin.</div>'});
 const sayi=v=>{v=String(v||'').trim().replace('%','').replace(',','.');if(!v)return null;let n=parseFloat(v);if(!isFinite(n))return null;return n};
 const katCoz=v=>{v=String(v||'').trim().toLocaleUpperCase('tr');if(!v)return null;const z=v.match(/Z\s*\+\s*(\d+)/);if(z)return +z[1]+1;const n=parseInt(v);return isFinite(n)&&n>0?n:null};
 const kaydet=()=>{const emsal=sayi($('im_emsal').value);let taks=sayi($('im_taks').value);if(taks!=null&&taks>1)taks=taks/100;
  const kat=katCoz($('im_kat').value),hmax=sayi($('im_hmax').value),on=sayi($('im_on').value),yan=sayi($('im_yan').value);
  if(emsal==null||emsal<=0||emsal>20){$('im_hata').textContent='Emsal (KAKS) zorunlu; 0,05 ile 20 arasında bir sayı girin.';return null}
  if(taks!=null&&(taks<=0||taks>1)){$('im_hata').textContent='TAKS 0 ile 1 arasında olmalı (ya da %5–%100).';return null}
  const b=A.imarBeyan.yaz(p.id,{emsal,taks,kat,hmax,on,yan,not:$('im_not').value.trim().slice(0,500),kaynak:'üye beyanı',il:q.ilAd,ilce:q.ilceAd,mah:q.mahalleAd,ada:q.adaNo,parsel:q.parselNo});
  yenile(p);
  return b};
 $('im_kaydet').onclick=()=>{if(kaydet()){m.style.display='none';A.panel('yapi')}};
 $('im_3b').onclick=()=>{if(kaydet()){m.style.display='none';A.ucb&&A.ucb.ac(p,'dis')}};
 if($('im_sil'))$('im_sil').onclick=()=>{A.imarBeyan.sil(p.id);A.yapi.tipSec('ayrik2');yenile(p);m.style.display='none'};
 $('im_cdp').onclick=async()=>{const s=$('im_cdp_s');s.textContent='Çevre düzeni planı sorgulanıyor (10–20 sn)…';try{await A.imarSorgu(p)}catch(e){}
  s.innerHTML=p.imar&&p.imar.length?p.imar.slice(0,10).map(x=>'<div class="uy bilgi"><b>'+esc(x.katman)+'</b><br><small>'+Object.entries(x.o).map(([k,v])=>esc(k+': '+v)).join(' · ')+'</small></div>').join('')+'<div class=not>1/25.000–1/100.000 çevre düzeni planı; parsel bazlı 1/1000 plan değildir.</div>':'Bu noktada çevre düzeni planı katmanı bulunamadı.'};
 if($('im_dosya'))$('im_dosya').onchange=async e=>{const f=e.target.files[0];if(!f)return;const d=$('im_oku_d');
  try{d.textContent='Belge hazırlanıyor…';const imgs=await A.belgeGoruntu(f);d.textContent='Yapay zekâ okuyor (10–30 sn)…';
   const r=await fetch('api/imar/read',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({images:imgs})});
   const x=await r.json().catch(()=>({}));if(!r.ok)throw Error(x.error||r.status);
   const yaz=(id,v)=>{if(v!=null&&$(id)){$(id).value=String(v).replace('.',',');$(id).classList.add('im-dolu')}};
   yaz('im_emsal',x.emsal);yaz('im_taks',x.taks);yaz('im_kat',x.katAdedi);yaz('im_hmax',x.hmax);yaz('im_on',x.onBahce);yaz('im_yan',x.yanBahce);
   const not=[x.belgeTuru,x.fonksiyon&&('Fonksiyon: '+x.fonksiyon),x.nizam&&('Nizam: '+x.nizam),x.arkaBahce!=null&&('Arka bahçe: '+x.arkaBahce+' m'),...(x.planNotlari||[])].filter(Boolean).join(' · ');
   if(not)$('im_not').value=not.slice(0,500);
   const adaUy=x.ada&&x.parsel&&(String(x.ada).replace(/\D/g,'')!=String(q.adaNo)||String(x.parsel).replace(/\D/g,'')!=String(q.parselNo));
   d.innerHTML=(x.emsal==null?'<span class=hata>Emsal okunamadı; değeri elle girin.</span> ':'✓ Okunan değerler sarıyla işaretlendi; belgeyle karşılaştırıp <b>Kaydet</b>\'e basın.')+
    (adaUy?'<div class=hata>Dikkat: belgedeki ada/parsel ('+esc(x.ada+'/'+x.parsel)+') bu parselle eşleşmiyor.</div>':'')+((x.okunamayan||[]).length?'<div>Okunamayan: '+esc(x.okunamayan.join(', '))+'</div>':'');
  }catch(er){d.innerHTML='<span class=hata>Okunamadı: '+esc(er.message)+'</span>'}e.target.value=''};
 if(odak)setTimeout(()=>$('im_emsal').focus(),50);
};
// beyan değişince hesap, kart özeti, panel ve 3B yenilenir (kart kapalıysa yalnız hesap)
function yenile(p){const b=A.imarBeyan.al(p.id);if(b)A.imarBeyan.uygula(p,b);
 if($('k_yapi_oz'))A.yapiOzet(p);else A.yapiHesapla(p,A.yapi.osmId==p.id?A.yapi.osm:null);
 A.yapi.guncelle&&A.yapi.guncelle();A.imarKart&&A.imarKart(p);A.ucb&&A.ucb.yenile&&A.ucb.yenile()}
// kartta beyan satırı
A.imarKart=p=>{const k=$('k_imar');if(!k)return;const b=A.imarBeyan.al(p.id);
 const sy=x=>Number(x).toLocaleString('tr',{maximumFractionDigits:2});
 k.innerHTML=b?'<div class=k-beyan>'+(b.kaynak==='belediye'?'🏛 Belediyeden':'✓ Belgeden')+': '+(b.emsal?'E '+sy(b.emsal):'kat adedi esaslı')+' · TAKS '+(b.taks?sy(b.taks):'0,4 (varsayım)')+(b.kat?' · '+b.kat+' kat':'')+(b.hmax?' · Hmax '+sy(b.hmax)+' m':'')+'</div>':''};
})();

// Belge (PDF ya da fotoğraf) → en çok 2 sayfa JPEG (data URL). PDF için pdf.js yalnız gerektiğinde yüklenir.
A.belgeGoruntu=async f=>{
 const kucult=(src,w0,h0)=>{const k=Math.min(1,1800/Math.max(w0,h0)),c=document.createElement('canvas');c.width=Math.round(w0*k);c.height=Math.round(h0*k);c.getContext('2d').drawImage(src,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.85)};
 if(/pdf/i.test(f.type)||/\.pdf$/i.test(f.name)){
  const pdfjs=await import('./lib/pdfjs/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('lib/pdfjs/pdf.worker.min.mjs',location.href).href;
  const doc=await pdfjs.getDocument({data:await f.arrayBuffer()}).promise,out=[];
  for(let i=1;i<=Math.min(2,doc.numPages);i++){const pg=await doc.getPage(i),v0=pg.getViewport({scale:1}),sc=Math.min(2.5,1800/Math.max(v0.width,v0.height)),v=pg.getViewport({scale:sc});
   const c=document.createElement('canvas');c.width=v.width;c.height=v.height;const cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height);await pg.render({canvasContext:cx,viewport:v}).promise;out.push(c.toDataURL('image/jpeg',.85))}
  return out}
 if(!/^image\//.test(f.type))throw Error('PDF ya da fotoğraf seçin');
 const bmp=await createImageBitmap(f);return [kucult(bmp,bmp.width,bmp.height)];
};
