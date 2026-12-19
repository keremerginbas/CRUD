/* Analiz ekranı (TapuSor/Elit Rapor düzeni): üstte koddan hesaplanan özet kartları, yapay zekâ metni bölüm bölüm
   açılır kartlarda ("- Etiket: değer" satırları tablo gibi), geniş okuma görünümü. Sayılar AI'dan değil, uygulamanın
   kendi hesaplarından gelir; AI yalnızca yorum yapar. */
(function(){
const A=window.A,$=A.$,esc=A.esc;
const sy=(n,b=0)=>n==null||!isFinite(n)?'-':(+n).toLocaleString('tr',{maximumFractionDigits:b});
const TLk=n=>n==null||!isFinite(n)?'-':Math.abs(n)>=1e6?(n/1e6).toLocaleString('tr',{maximumFractionDigits:1})+' mn TL':sy(n)+' TL';
const m=d=>d==null?'—':d<1000?Math.round(d)+' m':(d/1000).toLocaleString('tr',{maximumFractionDigits:1})+' km';
const IKON={'Özet':'📋','Parsel Verisi':'📐','Alım Satım Hareketliliği (TKGM)':'📈','Emsal Piyasa Analizi':'🏷️','Değer Aralığı (İlan Fiyatlarına Göre)':'💰','Yatırım Değerlendirmesi':'🎯','Çevre ve Ulaşım':'🧭','Resmî Kaynak Bulguları':'🏛️','Riskler ve Eksik Bilgiler':'⚠️','Önerilen Adımlar':'✅'};
// ---------- özet kartları (koddan) ----------
A.analizOzet=kutu=>{
 const p=A.sonParsel&&A.sonParsel();if(!kutu)return;if(!p){kutu.innerHTML='';return}
 const o=A.oto?A.oto.son():{},im=o.imar&&o.imar.available?o.imar.ozet||{}:null,b=A.imarBeyan&&A.imarBeyan.al(p.id);
 const dg=A.deger&&A.deger.son(),h=dg&&dg.hesap,cv=A.cevre&&A.cevre.son(),tk=o.tkgm&&o.tkgm.available?o.tkgm.years:null;
 const kart=(ikon,bas,deger,alt,renk)=>'<div class=ak style="--ak:'+(renk||'var(--vurgu)')+'"><div class=ak-b>'+ikon+' '+bas+'</div><div class=ak-d>'+deger+'</div><div class=ak-a>'+(alt||'')+'</div></div>';
 const kartlar=[];
 kartlar.push(kart('📐','Alan',sy(p.tk||p.alan)+' m²',p.tk?'tapu yüzölçümü':'çizimden'));
 if(im)kartlar.push(kart('🏛️','İmar',esc(im.planYok?'Plan dışı':(im.fonksiyon||'kayıt var')),[im.kat&&im.kat+' kat',im.emsal!=null&&'E '+sy(im.emsal,2),im.taks!=null&&'TAKS '+sy(im.taks,2)].filter(Boolean).join(' · ')||esc(o.imar.saglayici||''),im.planYok?'var(--hata)':null));
 else if(b)kartlar.push(kart('🏛️','İmar',b.emsal?'E '+sy(b.emsal,2):(b.kat?b.kat+' kat':'kayıt var'),(b.kat?b.kat+' kat · ':'')+'beyan'));
 else kartlar.push(kart('🏛️','İmar','Belirsiz','belediye verisi yok','#a8561a'));
 if(h&&h.ar&&h.ar.toplam)kartlar.push(kart('💰','Değer (ortalama)',TLk(h.ar.toplam.orta),'hızlı '+TLk(h.ar.toplam.hizli)+' · yüksek '+TLk(h.ar.toplam.yuksek)));
 else kartlar.push(kart('💰','Arsa değeri','—',h&&h.ko?'yakında arsa ilanı yetersiz · konut ilanı m² '+TLk(h.ko.birim.orta):'yakında arsa ilanı yetersiz','#6b7774'));
 if(tk&&tk.length){const s=tk[tk.length-1],o2=tk.length>1?tk[tk.length-2]:null,v=(s.near[1]||{}).transactions||0,v0=o2?(o2.near[1]||{}).transactions||0:null,deg=v0?((v/v0-1)*100):null;
  kartlar.push(kart('📈','TKGM satış (1 km)',sy(v)+' işlem',s.year+(deg!=null?' · '+(deg>=0?'▲ +':'▼ ')+deg.toFixed(0)+'%':''),deg!=null&&deg<-15?'#a8561a':null))}
 if(cv){const y=cv.riskler.filter(r=>r.seviye=='yuksek').length,o3=cv.riskler.filter(r=>r.seviye=='orta').length;
  kartlar.push(kart('⚠️','Risk',y?y+' yüksek':o3?o3+' orta':'Düşük',o3+' orta · '+cv.riskler.filter(r=>r.seviye=='bilgi').length+' kontrol',y?'var(--hata)':o3?'#c58b1b':'var(--ok)'));
  const ms=Object.fromEntries(cv.mesafeler.map(x=>[x.k,x.d]));
  kartlar.push(kart('🧭','Yakın çevre','Okul '+m(ms.okul),'Hastane '+m(ms.hastane)+' · Durak '+m(ms.durak)+' · Market '+m(ms.market)))}
 else kartlar.push(kart('🧭','Çevre','…','taranıyor','#6b7774'));
 kutu.innerHTML='<div class=ak-izgara>'+kartlar.join('')+'</div>';
};
// ---------- AI metni → bölüm kartları ----------
function satir(t){
 t=t.replace(/^\s*[-*•]\s*/,'');
 const k=t.match(/^([^:]{2,48}):\s*(.+)$/);
 const g=x=>esc(x).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/(https?:\/\/[^\s)]+)/g,'<a target=_blank rel=noopener href="$1">bağlantı</a>');
 return k?'<div class=as-s><span>'+g(k[1].replace(/^Etiket$/i,''))+'</span><span>'+g(k[2])+'</span></div>':'<div class=as-s tek><span>'+g(t)+'</span></div>';
}
// İlk satırlardaki karar bloğu: KARAR / PUAN / RİSK / GEREKÇE
A.analizKarar=metin=>{const k={};String(metin||'').split(/\r?\n/).slice(0,14).forEach(l=>{const m=l.replace(/[*_`]/g,'').match(/^\s*(?:[-•]\s*)?(KARAR|PUAN|R[İI]SK|GEREK[ÇC]E)\s*:\s*(.+?)\s*$/i);if(m)k[m[1].toLocaleUpperCase('tr-TR').replace('RISK','RİSK').replace('GEREKCE','GEREKÇE')]=m[2]});
 if(!k.KARAR)return null;const puan=Math.max(0,Math.min(100,parseInt(k.PUAN)||0));
 const kr=k.KARAR,renk=/alınmamalı|alınmaz|alma\b/i.test(kr)?'#c0392b':/dikkat/i.test(kr)?'#d68910':/yetersiz/i.test(kr)?'#6b7774':'#1e8449';
 const rr=/yüksek/i.test(k['RİSK']||'')?'#c0392b':/orta/i.test(k['RİSK']||'')?'#d68910':'#1e8449';
 return {karar:kr,puan,risk:k['RİSK']||'',gerekce:k['GEREKÇE']||'',renk,riskRenk:rr}};
A.kararHtml=k=>!k?'':'<div class=karar style="--kr:'+k.renk+'"><div class=kr-puan><svg viewBox="0 0 36 36"><circle cx=18 cy=18 r=15.9 fill=none stroke="#e4ebe9" stroke-width=3.2></circle><circle cx=18 cy=18 r=15.9 fill=none stroke="'+k.renk+'" stroke-width=3.2 stroke-linecap=round stroke-dasharray="'+k.puan+' 100" transform="rotate(-90 18 18)"></circle></svg><b>'+k.puan+'</b><small>/100</small></div>'+
 '<div class=kr-ic><div class=kr-etiket>Yapay zekâ kararı</div><div class=kr-karar>'+esc(k.karar)+'</div>'+(k.risk?'<span class=kr-risk style="background:'+k.riskRenk+'">Risk: '+esc(k.risk)+'</span>':'')+(k.gerekce?'<div class=kr-gerekce>'+esc(k.gerekce)+'</div>':'')+'</div></div>';
const SWOT=[['Güçlü Yönler','💪','#1e8449'],['Zayıf Yönler','⚠️','#c0392b'],['Fırsatlar','🚀','#1f6fb2'],['Tehditler','🛑','#8e44ad']];
A.analizHtml=(metin,secenek)=>{
 const bolum=[];let cur=null;const kar=A.analizKarar(metin);
 String(metin||'').split(/\r?\n/).forEach(l=>{
  if(/^\s*(?:[-•]\s*)?\**\s*(KARAR|PUAN|R[İI]SK|GEREK[ÇC]E)\s*\**\s*:/i.test(l)&&!cur)return; // karar bloğu ayrıca gösterilir
  // başlık: ##..###### ya da tek başına kalın satır (**Başlık**); madde içindeki kalın yazı başlık sayılmaz
  const h=l.match(/^\s*#{1,6}\s*(.+?)\s*$/)||l.match(/^\s*\*\*([^*:]{3,60})\*\*\s*:?\s*$/);
  if(h){cur={bas:h[1].replace(/[*#]/g,'').replace(/^[^A-Za-zÇĞİÖŞÜçğıöşü]+/,'').trim(),satir:[]};bolum.push(cur);return}
  if(!l.trim()||/^\s*([-*_•—]\s*){1,}$/.test(l))return;if(!cur){cur={bas:'Özet',satir:[]};bolum.push(cur)}cur.satir.push(l);
 });
 for(let i=bolum.length-1;i>=0;i--)if(!bolum[i].satir.length)bolum.splice(i,1); // boş başlıklar gösterilmez
 if(!bolum.length&&!kar)return '<div style="white-space:pre-wrap">'+esc(metin)+'</div>';
 const sw=SWOT.map(([ad,ik,r])=>{const b=bolum.find(x=>x.bas.toLocaleLowerCase('tr-TR').startsWith(ad.split(' ')[0].toLocaleLowerCase('tr-TR')));return b?{ad,ik,r,b}:null}).filter(Boolean);
 const swotHtml=sw.length?'<div class=swot>'+sw.map(x=>'<div class=sw style="--sw:'+x.r+'"><div class=sw-b>'+x.ik+' '+x.ad+'</div><ul>'+x.b.satir.map(t=>'<li>'+esc(t.replace(/^\s*[-*•]\s*/,'')).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>')+'</li>').join('')+'</ul></div>').join('')+'</div>':'';
 const kalan=bolum.filter(b=>!sw.some(x=>x.b===b));
 const ac=b=>secenek&&secenek.acik?' open':'';
 let ozetSonra=false;
 return (secenek&&secenek.baslikYok?'':'<h3>Yapay zekâ değerlendirmesi</h3>')+A.kararHtml(kar)+'<div class=as-liste>'+kalan.map((b,i)=>{const h='<details class=as'+(i<3||/Yatırım|Risk/.test(b.bas)?' open':ac(b))+'><summary>'+(IKON[b.bas]||(Object.entries(IKON).find(([k])=>b.bas.startsWith(k.split(' (')[0]))||[])[1]||'•')+' '+esc(b.bas)+'</summary><div class=as-ic>'+b.satir.map(satir).join('')+'</div></details>';
  if(!ozetSonra&&/^Özet/.test(b.bas)){ozetSonra=true;return h+swotHtml}return h}).join('')+(ozetSonra?'':swotHtml)+'</div>';
};
// ---------- geniş görünüm: paneli genişlet / okuma penceresi ----------
A.analizGenis=()=>{
 const app=$('app'),acik=document.body.classList.toggle('ai-genis');
 const b=$('ai_genis');if(b)b.textContent=acik?'⤡ Dar görünüm':'⤢ Geniş görünüm';
 setTimeout(()=>A.map.invalidateSize(),80);
};
const eskiPanel=A.panel;A.panel=ad=>{if(ad!='ai'&&document.body.classList.contains('ai-genis')){document.body.classList.remove('ai-genis');setTimeout(()=>A.map.invalidateSize(),80)}return eskiPanel(ad)};
// başka panele geçince geniş görünüm kapanır
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('#ray button[data-t]');if(t&&t.dataset.t!='ai'&&document.body.classList.contains('ai-genis')){document.body.classList.remove('ai-genis');setTimeout(()=>A.map.invalidateSize(),80)}},true);
})();
