/* Portföy: parselleri izleme listesine alma, otomatik denetim sonuçları (bildirimler) ve bildirim kanalları.
   Sunucu: server/portfoy.mjs, server/bildirim.mjs. Kişisel veri (mal sahibi adı, telefon) girilmez. */
(function(){
const A=window.A;if(!A||!A.menuEkle||!A.kartEk)return;
const esc=A.esc;
const j=async(yol,o)=>{const r=await fetch('api/'+yol,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},o));
 let d=null;try{d=await r.json()}catch(e){}if(!r.ok)throw Error((d&&(d.error||d.message))||('HTTP '+r.status));return d};
const TUR={sahip:'Kendi mülküm',musteri:'Müşteri',izleme:'İzleme'};
const ONEM={bilgi:'Bilgi',uyari:'Uyarı',kritik:'Kritik'};
const tarih=s=>{if(!s)return 'henüz yok';const d=new Date(s);return isNaN(d)?String(s):d.toLocaleString('tr',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})};
const gun=s=>{const d=new Date(s);return isNaN(d)?'':d.toLocaleDateString('tr',{day:'numeric',month:'long',year:'numeric'})};
const para=v=>v==null||v===''?'':Number(v).toLocaleString('tr')+' TL';
const stil=document.createElement('style');
stil.textContent='.pf-s{display:flex;gap:6px;margin:0 0 10px}.pf-s button{flex:1;padding:7px 4px;border:1px solid var(--x-ince);background:#fff;border-radius:var(--x-r-md);font:600 12.5px Manrope,sans-serif;cursor:pointer}.pf-s button.on{background:var(--x-zeytin);color:#fff;border-color:var(--x-zeytin)}'+
 '.pf-k{border:1px solid var(--x-ince);border-radius:var(--x-r-md);padding:9px 11px;margin:0 0 8px;background:#fff;cursor:pointer}.pf-k:hover{border-color:var(--x-zeytin)}.pf-k b{display:block;font-size:13.5px}.pf-k small{color:var(--x-soluk);font-size:11.5px}'+
 '.pf-r{display:inline-block;min-width:18px;padding:0 6px;margin-left:6px;border-radius:9px;background:#b3261e;color:#fff;font:700 11px/18px Manrope,sans-serif;text-align:center}'+
 '.pf-o{border-left:4px solid var(--x-ince);padding:6px 10px;margin:0 0 8px;background:#fff;border-radius:0 var(--x-r-md) var(--x-r-md) 0}.pf-o.uyari{border-left-color:#b9770e}.pf-o.kritik{border-left-color:#b3261e}.pf-o.okundu{opacity:.6}'+
 '.pf-o b{display:block;font-size:13px}.pf-o p{margin:3px 0;font-size:12.5px;line-height:1.45}.pf-o small{color:var(--x-soluk)}.pf-g{font:700 11px Manrope,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--x-soluk);margin:12px 0 6px}'+
 '.pf-f label{display:block;font-size:12px;color:var(--x-soluk);margin:8px 0 2px}.pf-f input,.pf-f select,.pf-f textarea{width:100%;box-sizing:border-box}.pf-f .sat{display:flex;gap:8px}.pf-f .sat>div{flex:1}';
document.head.appendChild(stil);

let liste=[],gorunum='parseller',acik=null,sonOzet=null;
const yukle=async()=>{const d=await j('portfoy');liste=d.parseller||[];return d};
const anahtarVar=p=>{const k=A.parselAnahtar&&A.parselAnahtar(p);return k?liste.find(x=>x.anahtar===k):null};

async function rozetYenile(){try{const o=await j('portfoy/ozet');sonOzet=o;A.menuRozet('portfoy',o.okunmamis||0)}catch(e){}}

A.menuEkle({ad:'portfoy',baslik:'Portföy',grup:'Parsel',sira:30,svg:'<path d="M4 8h16v11H4z"/><path d="M9 8V5h6v3M4 13h16"/>'});
setTimeout(rozetYenile,2500);
setInterval(()=>{if(!document.hidden)rozetYenile()},300000);

// ---------- panel ----------
A.PNL.portfoy=async el=>{
 el.innerHTML='<div class=not>Yükleniyor…</div>';
 try{await yukle()}catch(e){el.innerHTML='<div class=uy>Portföy okunamadı: '+esc(e.message)+'</div>';return}
 if(!el.isConnected)return;
 ciz(el);rozetYenile();
};
function ciz(el){
 const sek=[['parseller','Parseller'],['bildirim','Bildirimler'],['ayar','Ayarlar']];
 el.innerHTML='<div class=pf-s>'+sek.map(([k,a])=>'<button type=button data-g="'+k+'" class="'+(gorunum==k?'on':'')+'">'+a+'</button>').join('')+'</div><div id=pf_ic></div>';
 el.querySelectorAll('.pf-s button').forEach(b=>b.onclick=()=>{gorunum=b.dataset.g;acik=null;ciz(el)});
 const ic=el.querySelector('#pf_ic');
 if(acik!=null)return detay(el,ic,acik);
 if(gorunum=='parseller')parseller(el,ic);else if(gorunum=='bildirim')bildirimler(el,ic);else ayarlar(ic);
}
function parseller(el,ic){
 if(!liste.length){ic.innerHTML='<div class=not>Portföy boş. Haritada bir parsel seçip kartındaki "Portföye ekle" düğmesine basın. Eklenen parseller günde birkaç kez otomatik denetlenir: emsal fiyat değişimi, ilan çıkması, imar değişikliği, deprem ve hedef fiyat.</div>';return}
 ic.innerHTML='<input type=search id=pf_ara placeholder="Parsel, mahalle ya da etiket ara" style="margin-bottom:8px"><div id=pf_l></div><div class=not style="margin-top:10px">'+liste.length+' parsel · <a href="api/portfoy/disa-aktar.csv">CSV olarak indir</a></div>';
 const cizL=()=>{const q=A.yerAnahtar(ic.querySelector('#pf_ara').value);
  const L=liste.filter(x=>!q||A.yerAnahtar([x.baslik,x.il,x.ilce,x.mahalle,x.etiket].join(' ')).includes(q));
  ic.querySelector('#pf_l').innerHTML=L.map(x=>'<div class=pf-k data-id="'+x.id+'"><b>'+esc(x.baslik||x.mahalle+' '+x.ada+'/'+x.parsel)+(x.okunmamis?'<span class=pf-r>'+x.okunmamis+'</span>':'')+'</b><small>'+esc(x.il+' / '+x.ilce+' / '+x.mahalle)+' · '+esc(TUR[x.tur]||x.tur)+(x.etiket?' · '+esc(x.etiket):'')+(x.izleme?'':' · izleme kapalı')+'</small><br><small>Son tarama: '+esc(tarih(x.sonTarama))+'</small></div>').join('')||'<div class=not>Eşleşen parsel yok.</div>';
  ic.querySelectorAll('.pf-k').forEach(k=>k.onclick=()=>{acik=+k.dataset.id;ciz(el)})};
 ic.querySelector('#pf_ara').oninput=cizL;cizL();
}
async function bildirimler(el,ic){
 ic.innerHTML='<div class=not>Yükleniyor…</div>';
 let d;try{d=await j('portfoy/olaylar?limit=150')}catch(e){ic.innerHTML='<div class=uy>'+esc(e.message)+'</div>';return}
 if(!el.isConnected)return;
 const O=d.olaylar||[];
 if(!O.length){ic.innerHTML='<div class=not>Henüz bildirim yok. Parseller denetlendikçe değişiklikler burada görünür.</div>';return}
 let son='',h='<button class="dgm ikinci kucuk" id=pf_hepsi type=button>Tümünü okundu say</button>';
 for(const o of O){const g=gun(o.olusma);if(g!=son){h+='<div class=pf-g>'+esc(g)+'</div>';son=g}
  h+='<div class="pf-o '+esc(o.onem)+(o.okundu?' okundu':'')+'"><b>'+esc(o.baslik)+'</b><p>'+esc(o.ayrinti)+'</p><small>'+esc((o.parsel&&o.parsel.baslik)||'')+' · '+esc(ONEM[o.onem]||o.onem)+' · '+esc(tarih(o.olusma))+'</small>'+
   (o.kaynakUrl&&/^https?:\/\//i.test(o.kaynakUrl)?' · <a target=_blank rel="noopener noreferrer" href="'+esc(o.kaynakUrl)+'">kaynak</a>':'')+
   (o.okundu?'':' · <a href="#" data-o="'+o.id+'">okundu say</a>')+'</div>'}
 ic.innerHTML=h;
 ic.querySelector('#pf_hepsi').onclick=async()=>{try{await j('portfoy/okundu',{method:'POST',body:'{}'});await yukle();ciz(el);rozetYenile()}catch(e){alert(e.message)}};
 ic.querySelectorAll('a[data-o]').forEach(a=>a.onclick=async ev=>{ev.preventDefault();try{await j('portfoy/olay/'+a.dataset.o+'/okundu',{method:'POST',body:'{}'});bildirimler(el,ic);rozetYenile()}catch(e){alert(e.message)}});
}
async function ayarlar(ic){
 ic.innerHTML='<div class=not>Yükleniyor…</div>';
 let d;try{d=await j('bildirim/durum')}catch(e){ic.innerHTML='<div class=uy>'+esc(e.message)+'</div>';return}
 ic.innerHTML='<div class=not>Uygulama içi bildirimler her zaman açıktır. Aşağıdaki kanallar sunucudaki ortam değişkenleriyle açılır; yeni uyarılar günde birkaç kez tek özet ileti olarak gönderilir.</div>'+
  (d.kanallar||[]).map(k=>'<div class=pf-k style="cursor:default"><b>'+esc(k.baslik||k.ad)+' — '+(k.ayarli?'ayarlı':'ayarlı değil')+'</b><small>'+esc(k.aciklama||'')+'</small></div>').join('')+
  '<button class="dgm ikinci" id=pf_dene type=button style="margin-top:6px">Deneme bildirimi gönder</button><div class=not id=pf_dm style="margin-top:6px"></div>';
 ic.querySelector('#pf_dene').onclick=async()=>{const m=ic.querySelector('#pf_dm');m.textContent='Gönderiliyor…';
  try{const r=await j('bildirim/deneme',{method:'POST',body:'{}'});m.textContent=(r.gonderilen&&r.gonderilen.length?'Gönderildi: '+r.gonderilen.join(', ')+'. ':'Hiçbir kanal ayarlı değil. ')+((r.hatalar||[]).length?'Hata: '+r.hatalar.map(h=>h.kanal+' ('+h.hata+')').join('; '):'')}catch(e){m.textContent=e.message}};
}
async function detay(el,ic,id){
 const x=liste.find(k=>k.id===id);if(!x){acik=null;return ciz(el)}
 ic.innerHTML='<button class="dgm ikinci kucuk" id=pf_geri type=button>‹ Listeye dön</button><h3 style="margin-top:10px">'+esc(x.baslik)+'</h3><div class=not>'+esc(x.il+' / '+x.ilce+' / '+x.mahalle)+(x.alanM2?' · '+Number(x.alanM2).toLocaleString('tr')+' m²':'')+(x.nitelik?' · '+esc(x.nitelik):'')+'</div>'+
  '<div class=pf-f><label>Etiket</label><input id=pf_et maxlength=60 value="'+esc(x.etiket)+'"><label>Tür</label><select id=pf_tur>'+Object.entries(TUR).map(([k,a])=>'<option value='+k+(x.tur==k?' selected':'')+'>'+a+'</option>').join('')+'</select>'+
  '<div class=sat><div><label>Alış ayı</label><input type=month id=pf_ay value="'+esc(x.alisAy||'')+'"></div><div><label>Alış bedeli (TL)</label><input id=pf_ab inputmode=numeric value="'+esc(x.alisBedeli??'')+'"></div></div>'+
  '<label>Hedef fiyat (TL)</label><input id=pf_hf inputmode=numeric value="'+esc(x.hedefFiyat??'')+'"><label>Not</label><textarea id=pf_nt rows=3 maxlength=2000>'+esc(x.aciklama||'')+'</textarea>'+
  '<div class=not>Not alanına mal sahibinin adı, telefon gibi kişisel veri yazmayın.</div><label><input type=checkbox id=pf_iz'+(x.izleme?' checked':'')+' style="width:auto"> Otomatik izleme açık</label></div>'+
  '<div class=sat style="gap:8px;margin-top:10px"><button class="dgm" id=pf_kaydet type=button>Kaydet</button><button class="dgm ikinci" id=pf_tara type=button>Şimdi tara</button></div><div class=not id=pf_m style="margin-top:6px"></div>'+
  '<div class=sat style="gap:8px"><button class="dgm ikinci kucuk" id=pf_harita type=button>Haritada göster</button><button class="dgm ikinci kucuk" id=pf_sil type=button>Portföyden çıkar</button></div><h3 style="margin-top:14px">Geçmiş</h3><div id=pf_ol><div class=not>Yükleniyor…</div></div>';
 const m=ic.querySelector('#pf_m'),sayi=v=>{v=String(v).replace(/\./g,'').replace(',','.').trim();return v===''?null:Number(v)};
 ic.querySelector('#pf_geri').onclick=()=>{acik=null;ciz(el)};
 ic.querySelector('#pf_harita').onclick=()=>{if(x.geometri)A.parselGoster(x.geometri,true)};
 ic.querySelector('#pf_kaydet').onclick=async()=>{try{
  await j('portfoy/'+id,{method:'PUT',body:JSON.stringify({etiket:ic.querySelector('#pf_et').value,tur:ic.querySelector('#pf_tur').value,alisAy:ic.querySelector('#pf_ay').value||null,alisBedeli:sayi(ic.querySelector('#pf_ab').value),hedefFiyat:sayi(ic.querySelector('#pf_hf').value),aciklama:ic.querySelector('#pf_nt').value,izleme:ic.querySelector('#pf_iz').checked})});
  await yukle();m.textContent='Kaydedildi.'}catch(e){m.textContent=e.message}};
 ic.querySelector('#pf_tara').onclick=async()=>{m.textContent='Taranıyor…';try{const r=await j('portfoy/'+id+'/tara',{method:'POST',body:'{}'});await yukle();m.textContent='Tarama bitti: '+(r.olayYeni||0)+' yeni bildirim.';olaylar();rozetYenile()}catch(e){m.textContent=e.message}};
 ic.querySelector('#pf_sil').onclick=async()=>{if(!confirm('Bu parsel portföyden çıkarılsın mı? Geçmiş bildirimleri de silinir.'))return;try{await j('portfoy/'+id,{method:'DELETE'});await yukle();acik=null;ciz(el);rozetYenile()}catch(e){m.textContent=e.message}};
 async function olaylar(){const k=ic.querySelector('#pf_ol');try{const d=await j('portfoy/'+id+'/olaylar');if(!k.isConnected)return;
  k.innerHTML=(d.olaylar||[]).map(o=>'<div class="pf-o '+esc(o.onem)+(o.okundu?' okundu':'')+'"><b>'+esc(o.baslik)+'</b><p>'+esc(o.ayrinti)+'</p><small>'+esc(tarih(o.olusma))+'</small>'+(o.kaynakUrl&&/^https?:\/\//i.test(o.kaynakUrl)?' · <a target=_blank rel="noopener noreferrer" href="'+esc(o.kaynakUrl)+'">kaynak</a>':'')+'</div>').join('')||'<div class=not>Henüz kayıt yok.</div>';
  if((d.olaylar||[]).some(o=>!o.okundu)){await j('portfoy/okundu',{method:'POST',body:JSON.stringify({portfoyId:id})});rozetYenile()}}catch(e){k.innerHTML='<div class=uy>'+esc(e.message)+'</div>'}}
 olaylar();
}

// ---------- parsel kartı ----------
A.kartEk('portfoy',async(p,{bant,dugmeler})=>{
 try{await yukle()}catch(e){return}
 if(!A.sonParsel()||A.sonParsel().id!==p.id)return;
 const k=anahtarVar(p);
 const b=document.createElement('button');b.type='button';
 if(k){b.textContent='Portföyde';b.onclick=()=>{A.panel('portfoy');acik=k.id;gorunum='parseller';ciz(document.getElementById('pgov'))};
  if(k.okunmamisOnemli){bant.insertAdjacentHTML('beforeend','<div class="ek-bant turuncu"><b>Portföy: '+k.okunmamisOnemli+' okunmamış uyarı</b><small>Ayrıntı için Portföy panelini açın.</small></div>')}}
 else{b.textContent='Portföye ekle';b.onclick=async()=>{b.disabled=true;
  try{const q=p.q||{};await j('portfoy',{method:'POST',body:JSON.stringify({geometri:Object.assign({},p.f,{properties:Object.assign({},p.f.properties,q)}),alanM2:p.tk>0?p.tk:p.alan,etiket:'',tur:'izleme'})});
   await yukle();b.textContent='Portföyde';rozetYenile()}catch(e){b.disabled=false;alert(e.message)}}}
 dugmeler.appendChild(b);
},40);
})();
