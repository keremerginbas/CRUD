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
A.analizHtml=metin=>{
 const bolum=[];let cur=null;
 String(metin||'').split(/\r?\n/).forEach(l=>{
  // başlık: ##..###### ya da tek başına kalın satır (**Başlık**); madde içindeki kalın yazı başlık sayılmaz
  const h=l.match(/^\s*#{1,6}\s*(.+?)\s*$/)||l.match(/^\s*\*\*([^*:]{3,60})\*\*\s*:?\s*$/);
  if(h){cur={bas:h[1].replace(/[*#]/g,'').trim(),satir:[]};bolum.push(cur);return}
  if(!l.trim()||/^\s*([-*_•—]\s*){1,}$/.test(l))return;if(!cur){cur={bas:'Özet',satir:[]};bolum.push(cur)}cur.satir.push(l);
 });
 for(let i=bolum.length-1;i>=0;i--)if(!bolum[i].satir.length)bolum.splice(i,1); // boş başlıklar gösterilmez
 if(!bolum.length)return '<div style="white-space:pre-wrap">'+esc(metin)+'</div>';
 return '<h3>Yapay zekâ değerlendirmesi</h3><div class=as-liste>'+bolum.map((b,i)=>'<details class=as'+(i<3||/Yatırım|Risk/.test(b.bas)?' open':'')+'><summary>'+(IKON[b.bas]||(Object.entries(IKON).find(([k])=>b.bas.startsWith(k.split(' (')[0]))||[])[1]||'•')+' '+esc(b.bas)+'</summary><div class=as-ic>'+b.satir.map(satir).join('')+'</div></details>').join('')+'</div>';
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
