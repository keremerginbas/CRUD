/* Döviz, altın, enflasyon ve konut fiyat endeksi karşılaştırması (Değer paneli, rapor, yapay zekâ analizi).
   Sunucu: server/kur.mjs (TCMB EVDS ve TÜİK kaynaklı). Konut verisi ekspertiz değerleridir; arsa ya da ilan fiyatı değildir. */
(function(){
const A=window.A;if(!A||!A.panelEk||!A.raporBolum||!A.aiEkVeri)return;
const esc=A.esc;
const st=document.createElement('style');st.textContent='.kur-g{display:flex;gap:8px}.kur-g>div{flex:1;min-width:0}.kur-g input{width:100%;box-sizing:border-box;min-width:0}';document.head.appendChild(st);
const j=async yol=>{const r=await fetch('api/'+yol,{credentials:'same-origin'});let d=null;try{d=await r.json()}catch(e){}if(!r.ok)throw Error((d&&d.error)||('HTTP '+r.status));return d};
const onb=new Map();const onbekli=(k,f)=>{if(!onb.has(k))onb.set(k,f().catch(e=>{onb.delete(k);throw e}));return onb.get(k)};
A.kur={seri:()=>onbekli('seri',()=>j('kur/seri')),
 karsilastir:(b,t,bit)=>onbekli('k|'+b+'|'+t+'|'+(bit||''),()=>j('kur/karsilastir?baslangic='+encodeURIComponent(b)+'&tutar='+encodeURIComponent(t)+(bit?'&bitis='+encodeURIComponent(bit):''))),
 bolge:il=>onbekli('b|'+il,()=>j('kur/bolge?il='+encodeURIComponent(il)))};
const tl=v=>v==null?'-':Math.round(v).toLocaleString('tr')+' TL';
const yz=v=>v==null?'-':(v>0?'+':'')+Number(v).toLocaleString('tr',{maximumFractionDigits:1})+' %';
const LS='xre_kur_giris';
const oku=p=>{try{return (JSON.parse(localStorage.getItem(LS)||'{}'))[A.parselAnahtar(p)||'']||{}}catch(e){return{}}};
const yaz=(p,o)=>{try{const a=JSON.parse(localStorage.getItem(LS)||'{}'),k=A.parselAnahtar(p);if(!k)return;a[k]=o;localStorage.setItem(LS,JSON.stringify(a))}catch(e){}};
const il=p=>p&&p.q&&p.q.ilAd||'';
const sayi=v=>{const n=Number(String(v||'').replace(/\./g,'').replace(',','.').replace(/[^\d.]/g,''));return isFinite(n)&&n>0?n:null};

// kompakt çizgi grafik (SVG): il medyan m² serisi
function cizgi(seri){
 const S=(seri||[]).filter(x=>x.tlM2>0);if(S.length<3)return '';
 const W=300,H=110,L=44,B=18,T=6,R=6,mx=Math.max(...S.map(x=>x.tlM2)),mn=Math.min(...S.map(x=>x.tlM2));
 const x=i=>L+(W-L-R)*i/(S.length-1),y=v=>T+(H-T-B)*(1-(v-mn)/((mx-mn)||1));
 const d=S.map((s,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(s.tlM2).toFixed(1)).join(' ');
 const et=[0,Math.floor((S.length-1)/2),S.length-1].map(i=>'<text x="'+x(i).toFixed(0)+'" y="'+(H-4)+'" font-size="9" text-anchor="'+(i==0?'start':i==S.length-1?'end':'middle')+'" fill="#6b7262">'+esc(S[i].donem)+'</text>').join('');
 return '<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="İl medyan konut m² değeri"><path d="'+d+'" fill="none" stroke="#5f633a" stroke-width="1.8"/>'+
  '<text x="2" y="'+(T+8)+'" font-size="9" fill="#6b7262">'+Math.round(mx).toLocaleString('tr')+'</text><text x="2" y="'+(H-B)+'" font-size="9" fill="#6b7262">'+Math.round(mn).toLocaleString('tr')+'</text>'+et+'</svg>';
}
function araclarTablo(r){
 const sat=(r.araclar||[]).map(a=>'<tr><td>'+esc(a.ad)+'</td><td>'+tl(a.bugunkuDeger)+'</td><td>'+yz(a.nominalYuzde)+'</td><td>'+yz(a.reelYuzde)+'</td></tr>').join('');
 return '<table class=k style="width:100%"><tr><th></th><th>Bugünkü karşılığı</th><th>Nominal</th><th>Reel</th></tr>'+sat+
  '<tr><td>Enflasyon (TÜFE)</td><td>'+tl(r.enflasyonKarsiligi)+'</td><td>'+yz(r.enflasyonYuzde)+'</td><td>—</td></tr></table>';
}

// ---------- Değer paneli ----------
A.panelEk('deger','kur',async(kutu,p)=>{
 if(!p){kutu.innerHTML='';return}
 const o=oku(p);
 kutu.innerHTML='<h3>Döviz, altın ve enflasyon karşısında</h3><div class=not>Aynı parayla dolar, euro, gram altın ya da konut endeksine yatırım yapılsaydı bugün ne olurdu? Alış ayını ve bedelini girin.</div>'+
  '<div class=kur-g><div><label class=e>Alış ayı</label><input type=month id=kur_ay value="'+esc(o.ay||'')+'" max="'+new Date().toISOString().slice(0,7)+'"></div>'+
  '<div><label class=e>Alış bedeli (TL)</label><input id=kur_tl inputmode=numeric value="'+esc(o.tl||'')+'" placeholder="örn. 2.000.000"></div></div>'+
  '<button class="dgm ikinci kucuk" id=kur_git type=button style="margin-top:6px">Karşılaştır</button><div id=kur_s style="margin-top:8px"></div><div id=kur_b style="margin-top:8px"></div>';
 const s=kutu.querySelector('#kur_s');
 const hesapla=async()=>{const ay=kutu.querySelector('#kur_ay').value,t=sayi(kutu.querySelector('#kur_tl').value);
  if(!ay||!t){s.innerHTML='<div class=not>Alış ayı ve bedeli girin.</div>';return}
  yaz(p,{ay,tl:kutu.querySelector('#kur_tl').value});s.innerHTML='<div class=not>Hesaplanıyor…</div>';
  try{const r=await A.kur.karsilastir(ay,t);if(!kutu.isConnected)return;
   if(!r.available){s.innerHTML='<div class=not>'+esc(r.reason||'Veri alınamadı.')+'</div>';return}
   s.innerHTML='<div class=not>'+esc(r.baslangic)+' → '+esc(r.bitis)+' ('+r.sureAy+' ay), '+tl(r.tutar)+' için. Kur ve altın aylık ortalamadır.</div>'+araclarTablo(r)+
    '<div class=not style="margin-top:6px">Kaynak: '+esc((r.kaynak||[]).join('; '))+'. '+esc((r.uyarilar||[]).join(' '))+'</div>'}
  catch(e){s.innerHTML='<div class=not>Veri alınamadı: '+esc(e.message)+'</div>'}};
 kutu.querySelector('#kur_git').onclick=hesapla;if(o.ay&&o.tl)hesapla();
 const b=kutu.querySelector('#kur_b');
 if(il(p))try{const d=await A.kur.bolge(il(p));if(!kutu.isConnected)return;const bf=d.birimFiyat;
  if(bf&&bf.available)b.innerHTML='<h3>'+esc(il(p))+' konut m² değeri (ortanca)</h3>'+cizgi(bf.seri)+
   '<table class=k><tr><td>Son değer ('+esc(bf.son.donem)+')</td><td>'+tl(bf.son.tlM2)+'/m²</td></tr><tr><td>Son 1 yıl</td><td>'+yz(bf.yillikYuzde)+' (reel '+yz(bf.reelYillikYuzde)+')</td></tr><tr><td>Son 5 yıl</td><td>'+yz(bf.besYillikYuzde)+' (reel '+yz(bf.reelBesYillikYuzde)+')</td></tr>'+
   (d.kfe&&d.kfe.available?'<tr><td>Konut fiyat endeksi ('+esc(d.kfe.bolge)+')</td><td>'+yz(d.kfe.yillikYuzde)+' yıllık (reel '+yz(d.kfe.reelYillikYuzde)+')</td></tr>':'')+'</table>'+
   '<div class=not>'+esc(bf.uyari)+'</div><div class=not>Kaynak: '+esc(bf.kaynak)+'</div>'}
 catch(e){b.innerHTML='<div class=not>Bölge verisi alınamadı.</div>'}
},70);

// ---------- rapor ----------
A.raporBolum('kur',async p=>{
 if(!il(p))return '';
 let d;try{d=await A.kur.bolge(il(p))}catch(e){return ''}
 const bf=d.birimFiyat;if(!bf||!bf.available)return '';
 const o=oku(p);let kar='';
 if(o.ay&&sayi(o.tl)){try{const r=await A.kur.karsilastir(o.ay,sayi(o.tl));if(r.available)kar='<h3>Alış tarihinden bugüne ('+esc(r.baslangic)+' → '+esc(r.bitis)+', '+tl(r.tutar)+')</h3>'+araclarTablo(r)}catch(e){}}
 const yillar=(bf.yillar||[]).slice(-5).map(y=>'<tr><td>'+esc(y.donem)+'</td><td>'+tl(y.tlM2)+'</td><td>'+yz(y.yillikYuzde)+'</td><td>'+yz(y.reelYillikYuzde)+'</td></tr>').join('');
 return '<section class=bolum><h2>Bölge konut fiyatı ve yatırım araçları</h2><h3>'+esc(il(p))+' — konut m² değeri (ortanca)</h3><table class=liste-t><tr><th>Dönem</th><th>TL/m²</th><th>Yıllık</th><th>Reel yıllık</th></tr>'+yillar+'</table>'+kar+
  '<p class=kaynak>'+esc(bf.uyari)+' Kaynak: '+esc(bf.kaynak)+'; kur ve altın TCMB EVDS, enflasyon TÜİK. Geçmiş getiri gelecekteki getirinin göstergesi değildir.</p></section>';
},70);

// ---------- yapay zekâ ----------
A.aiEkVeri('kur',async p=>{
 if(!il(p))return null;const d=await A.kur.bolge(il(p));const bf=d.birimFiyat;if(!bf||!bf.available)return null;
 return {il:il(p),konutM2:{son:bf.son.tlM2,donem:bf.son.donem,yillikYuzde:bf.yillikYuzde,reelYillikYuzde:bf.reelYillikYuzde,besYillikYuzde:bf.besYillikYuzde,reelBesYillikYuzde:bf.reelBesYillikYuzde},
  kfeYillikYuzde:d.kfe&&d.kfe.available?d.kfe.yillikYuzde:null,kaynak:'TCMB EVDS (ekspertiz değerleri; arsa/ilan fiyatı değil)'};
});
})();
