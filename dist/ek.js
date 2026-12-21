/* Eklenti kayıt noktaları. Yeni özellikler (portföy, kamulaştırma, icra ilanı, sosyoekonomik, ek katmanlar…)
   mevcut dosyalara dokunmadan buraya kaydolur; rapor, kontrol kutuları, yapay zekâ analizi ve parsel kartı bunları kendiliğinden kullanır.

   A.raporBolum(ad, fn, sira)   fn(p, secenek) → HTML ('<section class=bolum><h2>…</h2>…</section>') | '' | null   (PDF raporuna bölüm)
   A.kontrolKutu(ad, fn, sira)  fn(p) → {bas, durum:'temiz'|'turuncu'|'kirmizi'|'bilinmiyor', deger, acik?, kaynak?} | dizi | null
   A.aiEkVeri(ad, fn)           fn(p) → küçük JSON nesnesi | null   (yapay zekâ analizine "xreHesaplari.ek.<ad>" olarak gider)
   A.kartEk(ad, fn, sira)       fn(p, {bant, dugmeler})   bant: uyarı/bilgi satırları için kutu, dugmeler: ek düğmeler için kutu
   Hepsi async olabilir; hata ve gecikmeler yutulur (süre sınırı), ana akışı durdurmaz. */
(function(){
const A=window.A,$=A.$,esc=A.esc;
A.ek={rapor:[],kontrol:[],ai:[],kart:[]};
const kayit=tur=>(ad,fn,sira)=>{const L=A.ek[tur],i=L.findIndex(x=>x.ad===ad);const k={ad,fn,sira:sira==null?50:sira};if(i>=0)L[i]=k;else L.push(k)};
A.raporBolum=kayit('rapor');A.kontrolKutu=kayit('kontrol');A.aiEkVeri=kayit('ai');A.kartEk=kayit('kart');
const sureli=(f,ms)=>Promise.race([Promise.resolve().then(f).catch(e=>{console.warn('[ek]',e&&e.message||e);return null}),new Promise(r=>setTimeout(()=>r(null),ms))]);
// tur: 'rapor' | 'kontrol' | 'ai' | 'kart' → [{ad, sonuc}] (sonucu boş olanlar atılır, sira'ya göre sıralı)
A.ekTopla=async(tur,p,ms,...arg)=>{const L=(A.ek[tur]||[]).slice().sort((a,b)=>a.sira-b.sira);
 const R=await Promise.all(L.map(x=>sureli(()=>x.fn(p,...arg),ms||8000)));
 return L.map((x,i)=>({ad:x.ad,sonuc:R[i]})).filter(x=>x.sonuc!=null&&x.sonuc!=='')};
// kontrol kutuları: sağlayıcı sonuçlarını düz listeye çevirir (parsel başına 5 dk önbellek; rapor ve panel aynı sonucu kullanır)
const kOnb=new Map();
A.ekKontroller=async(p,ms)=>{const k=p.id,h=kOnb.get(k);if(h&&Date.now()-h.t<300e3)return h.v;
 const v=(await A.ekTopla('kontrol',p,ms||9000)).flatMap(x=>[].concat(x.sonuc)).filter(k=>k&&k.bas);
 if(kOnb.size>40)kOnb.clear();kOnb.set(k,{t:Date.now(),v});return v};
const RENK={temiz:'#1e8449',turuncu:'#b9770e',kirmizi:'#c0392b',bilinmiyor:'#7b8885'};
A.kontrolKutuHtml=k=>'<div class="kk '+(RENK[k.durum]?k.durum:'bilinmiyor')+'"><div class=kk-b>'+esc(k.bas)+'</div><div class=kk-d>'+esc(k.deger||'')+'</div>'+(k.acik?'<div class=kk-a>'+esc(k.acik)+'</div>':'')+'</div>';
// parsel kartı: her parsel seçiminde sağlayıcılar çağrılır
A.parselDinle&&A.parselDinle(p=>{if(!p)return;const bant=$('k_ek'),dugmeler=$('k_ek_dg');if(!bant)return;
 (A.ek.kart||[]).slice().sort((a,b)=>a.sira-b.sira).forEach(x=>sureli(()=>{if(A.sonParsel()&&A.sonParsel().id===p.id)return x.fn(p,{bant,dugmeler})},15000))});
// Çevre panelinde "Ek kontroller": kontrol sağlayıcılarının sonuçları
const eskiCevre=A.PNL.cevre;
if(eskiCevre)A.PNL.cevre=el=>{const r=eskiCevre(el);const p=A.sonParsel&&A.sonParsel();
 if(p&&(A.ek.kontrol||[]).length){const kutu=document.createElement('div');kutu.id='ek_kontrol';kutu.innerHTML='<h3>Resmî kayıt ve plan kontrolleri</h3><div class=not>Taranıyor…</div>';el.appendChild(kutu);
  A.ekKontroller(p).then(L=>{if(!kutu.isConnected)return;kutu.innerHTML='<h3>Resmî kayıt ve plan kontrolleri</h3>'+(L.length?'<div class=ekk>'+L.map(A.kontrolKutuHtml).join('')+'</div>':'<div class=not>Bu parsel için ek kayıt bulunamadı.</div>')})}
 return r};
})();
