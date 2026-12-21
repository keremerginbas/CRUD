/* e-İmar / KEOS bağlı belediyeler: sunucudaki doğrulanmış listeden aranabilir liste (Bilgi sekmesi).
   Parsel seçilince imar bilgisi bu listedeki belediyelerden otomatik çekilir. */
(function(){
const A=window.A,$=A.$,esc=A.esc;
let veri=null;
A.belediyeListe=()=>veri||(veri=fetch('api/belediye/liste',{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error('Liste '+r.status);return r.json()}).catch(e=>{veri=null;throw e}));
const kucuk=s=>String(s||'').replace(/İ/g,'i').replace(/I/g,'ı').toLocaleLowerCase('tr-TR');
function ciz(el,d,q){
 const k=kucuk(q).trim(),L=(d.belediyeler||[]).filter(b=>!k||kucuk(b.il+' '+b.ilce).includes(k));
 const ilSay=new Set((d.belediyeler||[]).map(b=>b.il)).size;
 el.querySelector('.bl-say').textContent=(d.belediyeler||[]).length+' belediye · '+ilSay+' il'+(d.guncelleme?' · liste '+d.guncelleme:'');
 el.querySelector('.bl-l').innerHTML=L.slice(0,300).map(b=>'<li style="cursor:default"><div style="flex:1"><b>'+esc(b.ilce==='*'?b.il+' Büyükşehir':b.ilce)+'</b><small>'+esc(b.il)+'</small></div>'+
  (b.sinir?'<span class="oto" title="TKGM parsel sorgusu kapalıyken parsel sınırı bu belediyenin kendi sisteminden alınır'+(b.nokta?'; haritaya tıklayarak da bulunur':'; ada/parsel ile')+'">sınır'+(b.nokta?' · tıklama':'')+'</span> ':'')+(b.eimar?'<a class="oto ok" target=_blank rel=noopener href="'+esc(b.eimar)+'/">e-İmar</a> ':'')+(b.keos?'<a class="oto ok" target=_blank rel=noopener href="'+esc(b.keos)+'/keos/">KEOS</a>':'')+'</li>').join('')+
  (L.length>300?'<li class=not>… '+(L.length-300)+' belediye daha; aramayı daraltın</li>':'')+(L.length?'':'<li class=not>Bu aramaya uyan bağlı belediye yok. Bu ilçelerde imar bilgisi belge yüklenerek girilir.</li>');
}
const eski=A.PNL.hak;
A.PNL.hak=el=>{eski&&eski(el);if(!A.sunucu)return;
 el.insertAdjacentHTML('beforeend','<h3>e-İmar / KEOS bağlı belediyeler</h3><div class=not>Parsel seçince imar durumu bu belediyelerin sisteminden kendiliğinden okunur. "sınır" işaretli belediyelerde parselin sınırı da belediye kaydından gelir (TKGM parsel sorgusu e-Devlet girişi istediği için). Bunlara ek olarak Ankara Çankaya ve İstanbul (İBB e-Plan) da ayrıca bağlıdır. <span class=bl-say>Yükleniyor…</span></div><input type=search class=bl-q placeholder="İl ya da ilçe ara (ör. Nilüfer, Mersin)" style="margin:6px 0"><ul class="liste bl-l"></ul>');
 const kutu=el,inp=el.querySelector('.bl-q');
 A.belediyeListe().then(d=>{if(!kutu.isConnected)return;ciz(kutu,d,'');inp.oninput=()=>ciz(kutu,d,inp.value)}).catch(e=>{const s=kutu.querySelector('.bl-say');if(s)s.textContent='Liste alınamadı ('+e.message+')'});
};
})();
