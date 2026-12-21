/* Eklenti kayıt noktaları. Yeni özellikler (portföy, kamulaştırma, icra ilanı, sosyoekonomik, ek katmanlar…)
   mevcut dosyalara dokunmadan buraya kaydolur; rapor, kontrol kutuları, yapay zekâ analizi ve parsel kartı bunları kendiliğinden kullanır.

   A.raporSon(ad, fn, sira)     fn(html, p, secenek) → tam HTML | null   (rapor bittikten sonra: boyut, danışman, ekler, dil)
   A.menuEkle({ad,baslik,grup,svg,sira}) · A.menuRozet(ad,n) · A.parselAnahtar(p) · A.yerAnahtar(metin)
   A.panelEk(panelAd, ad, fn, sira)  fn(kutu, p)   (mevcut bir panelin sonuna bölüm; panel yeniden çizilse de kalır)
   A.raporBolum(ad, fn, sira)   fn(p, secenek) → HTML ('<section class=bolum><h2>…</h2>…</section>') | '' | null   (PDF raporuna bölüm)
   A.kontrolKutu(ad, fn, sira)  fn(p) → {bas, durum:'temiz'|'turuncu'|'kirmizi'|'bilinmiyor', deger, acik?, kaynak?} | dizi | null
   A.aiEkVeri(ad, fn)           fn(p) → küçük JSON nesnesi | null   (yapay zekâ analizine "xreHesaplari.ek.<ad>" olarak gider)
   A.kartEk(ad, fn, sira)       fn(p, {bant, dugmeler})   bant: uyarı/bilgi satırları için kutu, dugmeler: ek düğmeler için kutu
   Hepsi async olabilir; hata ve gecikmeler yutulur (süre sınırı), ana akışı durdurmaz. */
(function(){
const A=window.A,$=A.$,esc=A.esc;
A.ek={rapor:[],kontrol:[],ai:[],kart:[],raporSon:[]};
const kayit=tur=>(ad,fn,sira)=>{const L=A.ek[tur],i=L.findIndex(x=>x.ad===ad);const k={ad,fn,sira:sira==null?50:sira};if(i>=0)L[i]=k;else L.push(k)};
A.raporBolum=kayit('rapor');A.kontrolKutu=kayit('kontrol');A.aiEkVeri=kayit('ai');A.kartEk=kayit('kart');
// Rapor son-işlemcisi: fn(html, p, secenek) → yeni tam HTML (string) | null (değişiklik yok). Sıra küçükten büyüğe;
// öneri: 20 boyut (bölüm çıkar/ekle), 40 danışman, 60 ekler, 90 dil (çeviri en sonda). sure: ms (varsayılan 60000).
A.raporSon=(ad,fn,sira,sure)=>{const L=A.ek.raporSon,i=L.findIndex(x=>x.ad===ad),k={ad,fn,sira:sira==null?50:sira,sure};if(i>=0)L[i]=k;else L.push(k)};
// Yer adı eşleştirme anahtarı (sunucudaki placeKey ile aynı kural) ve parselin modüller arası ortak anahtarı.
A.yerAnahtar=v=>String(v==null?'':v).replace(/İ/g,'i').replace(/I/g,'ı').toLocaleLowerCase('tr-TR').replace(/ı/g,'i').normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
 .replace(/[^a-z0-9 ]+/g,' ').replace(/\b(mahallesi|mahalle|mah|mh|koyu|koy|beldesi|belde)\b\.?/g,' ').replace(/\s+/g,' ').trim();
A.parselAnahtar=p=>{const q=p&&(p.q||p.properties||p)||{};if(!q.ilAd||!q.ilceAd||!q.mahalleAd||q.adaNo==null||q.parselNo==null)return null;
 return [A.yerAnahtar(q.ilAd),A.yerAnahtar(q.ilceAd),A.yerAnahtar(q.mahalleAd),String(q.adaNo).trim(),String(q.parselNo).trim()].join('|')};
// Sol menüye düğme: A.menuEkle({ad:'portfoy', baslik:'Portföy', grup:'Parsel'|'Harita'|'Analiz'|yeni grup adı, svg:'<path …/>', sira}).
// Panel içeriği A.PNL[ad] ile verilir; düğme tıklaması paneli açar. svg: 24×24 görünüm kutusunun içeriği (stroke çizgi).
A.menuEkle=o=>{const ray=$('ray');if(!ray||!o||!o.ad||ray.querySelector('button[data-t="'+o.ad+'"]'))return;
 if(o.baslik&&A.BAS&&!A.BAS[o.ad])A.BAS[o.ad]=o.baslik;
 const b=document.createElement('button');b.dataset.t=o.ad;b.dataset.sira=o.sira==null?50:o.sira;b.innerHTML='<svg viewBox="0 0 24 24">'+(o.svg||'<circle cx="12" cy="12" r="7"/>')+'</svg><span></span>';b.querySelector('span').textContent=o.etiket||o.baslik||o.ad;
 const basliklar=[...ray.querySelectorAll('.grup-bas')];let g=basliklar.find(x=>x.textContent.trim().toLocaleLowerCase('tr')===String(o.grup||'Analiz').toLocaleLowerCase('tr'));
 if(!g){g=document.createElement('div');g.className='grup-bas';g.textContent=o.grup;ray.insertBefore(g,ray.querySelector('.bos'))}
 // grubun sonuna, kendi sırasına göre
 let son=g,n=g.nextElementSibling;while(n&&n.tagName==='BUTTON'&&n.dataset.t){if(n.dataset.sira!=null&&+n.dataset.sira>+b.dataset.sira)break;son=n;n=n.nextElementSibling}
 son.after(b);return b};
// Mevcut bir panelin sonuna bölüm: A.panelEk('deger'|'cevre'|'ai'|…, ad, fn(kutu, p), sira)
// kutu: bu sağlayıcıya ayrılmış <div class=pnl-ek>; p: seçili parsel (yoksa null). Panel her açıldığında ve parsel değişince çağrılır.
// Panel kendi içeriğini baştan yazarsa bölüm kendiliğinden yeniden eklenir.
A.ek.panel={};
A.panelEk=(panelAd,ad,fn,sira)=>{
 const L=A.ek.panel[panelAd]||(A.ek.panel[panelAd]=[]),i=L.findIndex(x=>x.ad===ad),k={ad,fn,sira:sira==null?50:sira};
 if(i>=0)L[i]=k;else L.push(k);
 if(L.sarili)return;L.sarili=true;
 const eski=A.PNL[panelAd];if(!eski)return;
 let izleyici=null;
 const ekle=el=>{if(!el.isConnected)return;const p=A.sonParsel&&A.sonParsel();
  L.slice().sort((a,b)=>a.sira-b.sira).forEach(x=>{if(el.querySelector(':scope > .pnl-ek[data-ek="'+x.ad+'"]'))return;
   const kutu=document.createElement('div');kutu.className='pnl-ek';kutu.dataset.ek=x.ad;el.appendChild(kutu);
   sureli(()=>x.fn(kutu,p),20000)})};
 A.PNL[panelAd]=el=>{const r=eski(el);if(izleyici)izleyici.disconnect();
  ekle(el);
  let zam=0;izleyici=new MutationObserver(()=>{clearTimeout(zam);zam=setTimeout(()=>{if(!el.isConnected||$('pbas').textContent!==(A.BAS[panelAd]||panelAd)){izleyici.disconnect();return}ekle(el)},60)});
  izleyici.observe(el,{childList:true});return r};
};
// Menü düğmesinde okunmamış sayısı rozeti: A.menuRozet('portfoy', 3)  (0 → kaldırır)
A.menuRozet=(ad,n)=>{const b=$('ray')&&$('ray').querySelector('button[data-t="'+ad+'"]');if(!b)return;let r=b.querySelector('.m-rozet');
 if(!n){r&&r.remove();return}if(!r){r=document.createElement('i');r.className='m-rozet';b.appendChild(r)}r.textContent=n>99?'99+':String(n)};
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
