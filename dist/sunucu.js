/* XRE sunucusu bağlantısı (varsa): giriş, TKGM köprüsü, AI analiz, emsal özeti, kayıtlı noktalar.
   Uygulama XRE Node sunucusundan (aynı adres) açıldığında çalışır; statik barındırmada sessizce devre dışıdır. */
(function(){
const A=window.A,$=A.$,esc=A.esc,API='api/';
const j=async(yol,o)=>{const r=await fetch(API+yol,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},o));
 let d=null;try{d=await r.json()}catch(e){}if(r.status==401){girisIste();throw Error('Oturum gerekli')}if(!r.ok){const h=Error((d&&(d.error||d.message))||r.status);h.kod=d&&d.code;h.durum=r.status;throw h}return d};
function girisIste(){$('giris').style.display='grid';$('gsifre').focus()}
$('gform').onsubmit=async e=>{e.preventDefault();$('ghata').textContent='';
 try{await j('auth/login',{method:'POST',body:JSON.stringify({password:$('gsifre').value})});$('giris').style.display='none';$('gsifre').value='';baglan()}
 catch(x){$('ghata').textContent=x.message}};
// sonucu TKGM biçimine çevir
const tkgmBicim=r=>{const p=r.parcel||r;const g=p.geometry;const f=g&&g.type=='Feature'?g:{type:'Feature',geometry:g,properties:{}};
 f.properties=Object.assign({},f.properties,{ilAd:p.province,ilceAd:p.district,mahalleAd:p.neighborhood,adaNo:p.block,parselNo:p.parcel,nitelik:p.qualification,pafta:p.sheet,alan:p.areaM2!=null?String(p.areaM2).replace('.',','):'',ozet:(p.neighborhood||'')+'-'+p.block+'/'+p.parcel});
 if(p.neighborhoodId)f.properties.mahalleId=+p.neighborhoodId;
 const kAd=r.source||p.source,kTur=r.sourceKind||(/belediye/i.test(kAd||'')?'belediye':null);
 if(kTur)f.properties.kaynak=kTur;if(kAd)f.properties.kaynakAd=kAd;if(r.sourceUrl)f.properties.kaynakUrl=r.sourceUrl;if(r.accuracyNote)f.properties.kaynakNot=r.accuracyNote;if(r.areaSource)f.properties.alanKaynak=r.areaSource;return f};
// A.sunucuHazir: sunucu girişi tamamlanınca çözülür (sunucu yoksa hemen; giriş bekleniyorsa girişten sonra)
let hazirCoz;A.sunucuHazir=new Promise(r=>hazirCoz=r);A.sunucuVar=null;
async function baglan(){
 try{
  const me=await fetch(API+'auth/me',{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error();return r.json()});
  A.sunucuVar=true;
  if(me.authRequired&&!me.authenticated){girisIste();return}
 }catch(e){A.sunucuVar=false;hazirCoz();return}
 A.sunucu={
  liste:async(seviye,ust)=>{const yol=seviye=='province'?'regions/provinces':seviye=='district'?'regions/districts/'+ust:'regions/neighborhoods/'+ust;const r=await j(yol);return (r.items||[]).map(x=>({id:+x.id,text:x.name,bb:null}))},
  arsiv:async(lat,lng)=>{try{const r=await j('parcels/containing?lat='+lat.toFixed(6)+'&lng='+lng.toFixed(6));return r&&r.parcel?tkgmBicim(r):null}catch(e){return null}},
  sakla:async f=>{try{const q=f.properties||{};if(!q.ilAd||!q.ilceAd||!q.mahalleAd||!/^\d+$/.test(String(q.adaNo))||!/^\d+$/.test(String(q.parselNo)))return;
   const a=A.sayiTR(q.alan)||null;
   await j('parcels/store',{method:'POST',body:JSON.stringify({parcel:{province:q.ilAd,district:q.ilceAd,neighborhood:q.mahalleAd,block:String(q.adaNo),parcel:String(q.parselNo),areaM2:a,qualification:q.nitelik||null,sheet:q.pafta||null,geometry:{type:'Feature',properties:{},geometry:f.geometry}}})})}catch(e){}},
  osm:async q=>{const r=await j('osm',{method:'POST',body:JSON.stringify({query:q})});if(!r||!r.elements)throw Error((r&&r.error)||'OSM yanıtı yok');return r},
  parselKaynak:async()=>{try{return await j('parcels/sources')}catch(e){return null}},
  koordinat:async(lat,lng)=>{const r=await j('parcels/coordinate',{method:'POST',body:JSON.stringify({lat,lng})});return r.ok===false?null:tkgmBicim(r)},
  adaParsel:async(mid,ada,par,adlar)=>{const r=await j('parcels/search',{method:'POST',body:JSON.stringify({province:adlar.province,district:adlar.district,neighborhood:adlar.neighborhood,neighborhoodId:+mid,block:String(ada),parcel:String(par)})});return r.ok===false?null:tkgmBicim(r)},
  notlariGonder:async(liste,kutu)=>{kutu.textContent='Gönderiliyor…';let ok=0;
   for(const x of liste){if(x.lat==null)continue;try{await j('markers',{method:'POST',body:JSON.stringify({lat:x.lat,lng:x.lng,note:[x.b,x.d,x.n].filter(Boolean).join(' · ').slice(0,2900),favorite:x.d=='Uygun'||x.d=='Dava açılabilir'})});ok++}catch(e){}}
   kutu.textContent=ok+' kayıt sunucuya gönderildi.'}
 };
 try{const c=await j('config');if(c&&c.googleMapsKey)AYAR.GOOGLE_KEY=c.googleMapsKey;if(c&&c.cesiumToken)AYAR.CESIUM_TOKEN=c.cesiumToken;if(c&&c.thaBase)AYAR.THA=c.thaBase}catch(e){}
 A.durum('XRE sunucusu bağlı');A.analizPanel=analizPanel;hazirCoz();
 A.sunucuBaglandi&&A.sunucuBaglandi();
}
// ---------- Analiz paneli ----------
A.sonAnaliz=null;
function hedef(){const p=A.sonParsel&&A.sonParsel();
 if(A.analizHedef)return A.analizHedef;
 if(p)return{lat:p.lat,lng:p.lng,id:p.id,context:{province:p.q.ilAd,district:p.q.ilceAd,neighborhood:p.q.mahalleAd,block:p.q.adaNo,parcel:p.q.parselNo,areaM2:Math.round(p.tk||p.alan)}};
 return null}
function analizPanel(el){
 const h=hedef();
 el.innerHTML='<div class=not>Seçili parsel ya da THA alanı için yapay zekâ destekli değerlendirme: emsal ilanlar, TKGM alım satım yoğunluğu ve resmî kaynak listesi bir arada.</div>'+
 '<div class=ai-ust><button type=button class="dgm kucuk ikinci" id=ai_genis title="Okuma görünümü">⤢ Geniş görünüm</button></div><div id=ai_ozet></div>'+
 '<h3>Hedef</h3><div id=ai_h class=not>'+(h?esc((h.context.neighborhood||'')+' '+(h.context.block?h.context.block+'/'+h.context.parcel:'')+' · '+h.lat.toFixed(5)+', '+h.lng.toFixed(5)):'Haritada bir parsele ya da THA alanına tıklayın.')+'</div>'+
 '<label class=not style="display:block;margin:6px 0 4px">Kimin gözüyle?</label><select id=ai_bak>'+['Yatırımcı','Müteahhit','Arsa sahibi','Danışman'].map(x=>'<option'+(A.aiBakis==x?' selected':'')+'>'+x+'</option>').join('')+'</select>'+
 '<div class=not style="margin:4px 0 8px">Değerleme ve Çevre panellerinde hesap yaptıysanız sonuçlar da analize eklenir.</div>'+
 '<button class="dgm tam" id=ai_go '+(h?'':'disabled')+'>Analiz et</button><div id=ai_s class=not style="margin-top:10px"></div><div id=ai_o></div>';
 $('ai_go').onclick=()=>A.analizBaslat();
 if(A.analizOzet&&$('ai_ozet'))A.analizOzet($('ai_ozet'));if($('ai_genis'))$('ai_genis').onclick=()=>A.analizGenis&&A.analizGenis();
 if(A.sonAnaliz&&A.sonAnaliz.id==(h&&h.id))goster(A.sonAnaliz.ham);
}
function goster(d){
 const o=$('ai_o');if(!o)return;
 let h=A.analizHtml?A.analizHtml(d.analysis||''):'<h3>Değerlendirme</h3><div style="white-space:pre-wrap">'+esc(d.analysis||'')+'</div>';
 if(d.kullanilan){const ad={imar:'Belediye imarı',cevre:'Çevre',deprem:'Deprem / fay',degerleme:'Değerleme / maliyet',tkgm:'TKGM satışları',emsal:'Emsal ilanlar'};h='<div class=ai-veri>Analize giren veriler: '+Object.entries(ad).map(([k,v])=>'<span class="oto '+(d.kullanilan[k]?'ok':'yok')+'">'+v+'</span>').join(' ')+'</div>'+h}
 if(d.note)h+='<div class=not style="margin-top:6px">'+esc(d.note)+'</div>';
 const m=d.market;if(m&&m.available!==false&&(m.comparables||[]).length)h+='<h3>Emsaller</h3><ul class=liste>'+m.comparables.slice(0,8).map(c=>'<li style="cursor:default"><div style="flex:1"><b>'+esc(c.title||c.neighborhood||'İlan')+'</b><small>'+esc([c.neighborhood,c.district].filter(Boolean).join(' / '))+(c.area?' · '+Math.round(c.area).toLocaleString('tr')+' m²':'')+'</small></div><span class=not>'+(c.price?Math.round(c.price).toLocaleString('tr')+' '+(c.currency||'TL'):'')+'</span></li>').join('')+'</ul>';
 else if(m&&m.reason)h+='<div class=not style="margin-top:6px">Emsal: '+esc(m.reason)+'</div>';
 const kb=m&&m.konutBaglam;if(kb&&(kb.comparables||[]).length)h+='<h3>Yakındaki konut ilanları <small class=not>(bağlam; arsa değeri değildir)</small></h3><div class=not>'+kb.stats.n+' ilan · '+(kb.scope=='neighborhood'?'aynı mahalle':kb.scope=='near'?kb.radiusKm+' km içi':'ilçe')+' · m² medyan <b>'+Math.round(kb.stats.median).toLocaleString('tr')+' TL</b> ('+Math.round(kb.stats.p25).toLocaleString('tr')+' – '+Math.round(kb.stats.p75).toLocaleString('tr')+')</div><ul class=liste>'+kb.comparables.slice(0,8).map((c,i)=>'<li style="cursor:default"><div style="flex:1"><b>[K'+(i+1)+'] '+esc(c.title||'İlan')+'</b><small>'+esc(c.neighborhood||'')+(c.area?' · '+Math.round(c.area).toLocaleString('tr')+' m²':'')+' · '+Math.round(c.pricePerM2).toLocaleString('tr')+' TL/m²</small></div><span>'+(c.url?'<a target=_blank rel=noopener href="'+esc(c.url)+'">'+Math.round(c.price).toLocaleString('tr')+' TL</a>':Math.round(c.price).toLocaleString('tr')+' TL')+'</span></li>').join('')+'</ul>';
 if((d.citations||[]).length)h+='<h3>Kaynaklar</h3><ul class=liste>'+d.citations.slice(0,8).map(c=>'<li style="cursor:default"><a target=_blank rel=noopener href="'+esc(c.url||c)+'">'+esc(c.title||c.url||c)+'</a></li>').join('')+'</ul>';
 if((d.sources||[]).length)h+='<h3>Resmî kaynaklar</h3><ul class=liste>'+d.sources.slice(0,8).map(c=>'<li style="cursor:default"><div><b>'+esc(c.title)+'</b><small>'+esc(c.detail||'')+'</small></div></li>').join('')+'</ul>';
 h='<div class=ai-arac><button class="dgm kucuk" id=ai_pdf>📄 PDF indir</button> <button class="dgm kucuk ikinci" id=ai_onizle>Önizle</button></div>'+h;
 o.innerHTML=h;
 const po=$('ai_onizle');if(po)po.onclick=()=>{const p=A.sonParsel&&A.sonParsel();if(p&&A.raporBaslat)A.raporBaslat(p,po,'onizle')};
 const pb=$('ai_pdf');if(pb)pb.onclick=()=>{const p=A.sonParsel&&A.sonParsel();if(p&&A.raporBaslat)A.raporBaslat(p,pb,'pdf');else alert('PDF rapor için önce bir parsel seçin.')};
 if(d.cevre&&A.cevreSunucudan)A.cevreSunucudan(d.cevre);
}
A.analizBaslat=async()=>{
 if(!A.sunucu){if($('pgov'))$('pgov').innerHTML='<div class=not>Analiz için uygulamanın XRE sunucusundan açılmış olması gerekir (şifre ve OpenAI anahtarı sunucuda durur).</div>';return}
 const h=hedef();if(!h)return;const s=$('ai_s');if(s)s.textContent='Analiz hazırlanıyor, yarım dakika sürebilir…';
 if($('ai_o'))$('ai_o').innerHTML=''; // önceki parselin sonucu yeni hedefin altında kalmasın
 A.aiIstek=(A.aiIstek||0)+1;const no=A.aiIstek;
 {const p0=A.sonParsel&&A.sonParsel();if(p0&&h.id==p0.id){const bekle=[];if(A.cevreTara&&!(A.cevre&&A.cevre.son()))bekle.push(A.cevreTara(p0).catch(()=>null));if(A.otoBitti)bekle.push(A.otoBitti());
  if(bekle.length){if(s)s.textContent='Çevre ve belediye verileri toplanıyor…';await Promise.race([Promise.all(bekle),new Promise(r=>setTimeout(r,25000))]);if(s)s.textContent='Analiz hazırlanıyor, yarım dakika sürebilir…'}}}
 const p=A.sonParsel&&A.sonParsel(),bk=$('ai_bak');if(bk)A.aiBakis=bk.value;
 const by=p&&A.imarBeyan&&A.imarBeyan.al(p.id);
 const dep=p&&h.id==p.id&&A.depremBaglam?await A.depremBaglam(p):null;
 // eklenti verileri (kamulaştırma, icra ilanı, sosyoekonomik, ek kısıtlar…): küçük JSON nesneleri
 let ekVeri=null;if(p&&h.id==p.id&&A.ekTopla){try{const L=await A.ekTopla('ai',p,7000);if(L.length)ekVeri=Object.fromEntries(L.map(x=>[x.ad,x.sonuc]))}catch(e){}}
 const extra=p&&h.id==p.id?{ek:ekVeri,deprem:dep,degerleme:A.degerAiBaglam?A.degerAiBaglam(p):null,cevre:A.cevreAiBaglam?A.cevreAiBaglam(p):null,imarBeyani:by?{emsal:by.emsal,katEsasli:!!by.katEsasli,taks:by.taks,kat:by.kat,hmax:by.hmax,kaynak:by.kaynak==='belediye'?'belediye e-İmar (otomatik)':'kullanıcı imar durum belgesinden girdi'}:null,belediyeImar:(()=>{const r=A.oto&&A.oto.son().imar;if(!r||!r.available)return null;const o=r.ozet||{};return {kaynak:r.saglayici,belge:r.belge||null,fonksiyon:o.fonksiyon,planYok:!!o.planYok,kat:o.kat,emsal:o.emsal,taks:o.taks,hmax:o.hmax,nizam:o.nizam,onBahce:o.onBahce,yanBahce:o.yanBahce,plan:o.planAdi,planNotlari:(o.planNotlari||[]).slice(0,5),mevcutBinalar:(o.yapi||[]).slice(0,4)}})(),tkgmSatis:(()=>{const t=A.oto&&A.oto.son().tkgm;return t&&t.available?t.years.map(y=>({yil:y.year,m500:y.near[0].transactions,km1:y.near[1].transactions,km3:y.near[2].transactions})):null})()}:null;
 try{const d=await j('analysis',{method:'POST',body:JSON.stringify({lat:h.lat,lng:h.lng,context:h.context,perspective:A.aiBakis||'Yatırımcı',extra})});
  if(no!==A.aiIstek)return; // bu arada başka parsel için analiz başlatıldı
  A.sonAnaliz={id:h.id,metin:d.analysis,ham:d};const hh=hedef();if(hh&&hh.id!=h.id){if(s)s.textContent='';return}if(s)s.textContent='';goster(d)}
 catch(x){if(no===A.aiIstek&&s)s.innerHTML='<span class=hata>'+esc(x.message)+'</span>'}
};
baglan();
})();
