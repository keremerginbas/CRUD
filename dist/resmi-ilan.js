/* Resmî satış ilanları (icra / ihale): elle kontrol yönlendirmesi.
   ilan.gov.tr (Basın İlan Kurumu) Kullanım Koşulları otomatik erişimi, ilanların başka veritabanına aktarılmasını ve
   ilanlara doğrudan bağlantı verilmesini yasaklıyor. Bu yüzden uygulama o siteye hiçbir istek atmaz ve derin bağlantı
   vermez: yalnızca portalın ana sayfasını ve orada aranacak ifadeyi gösterir. Kurumdan yazılı izin alınırsa
   otomatik sorgu ayrıca eklenebilir. UYAP e-Satış'ta ihaleleri görmek e-Devlet girişi ister; o da elle yapılır. */
(function(){
const A=window.A,esc=A.esc;
if(!A.kontrolKutu||!A.panelEk)return;
// Portalın içerik araması mahalle + ada + parsel ifadesiyle en iyi sonucu verir.
const ifade=p=>{const q=p&&p.q||{};if(!q.mahalleAd||q.adaNo==null||q.parselNo==null||q.adaNo===''||q.parselNo==='')return null;
 return (String(q.mahalleAd).replace(/\s+(mahallesi|mah\.?|köyü|mh\.?)$/i,'').trim()+' '+q.adaNo+' '+q.parselNo).toLocaleLowerCase('tr-TR')};

A.kontrolKutu('resmi-ilan',p=>{const s=ifade(p);if(!s)return null;
 return {bas:'İcra / ihale ilanı',durum:'bilinmiyor',deger:'Elle kontrol edilmeli',acik:'ilan.gov.tr ve UYAP e-Satış\'ta "'+s+'" ifadesiyle arayın. Uygulama bu sitelere otomatik bağlanmaz.'}},80);

A.panelEk('cevre','resmi-ilan',(kutu,p)=>{const s=ifade(p);if(!s){kutu.innerHTML='';return}
 kutu.innerHTML='<h3>Resmî satış ilanı kontrolü (icra / ihale)</h3>'+
  '<div class=not>Bu parsel için icra ya da ihale yoluyla satış ilanı olup olmadığı resmî portallardan elle kontrol edilir. Uygulama bu sitelere otomatik bağlanmaz; kullanım koşulları buna izin vermiyor.</div>'+
  '<table class=k><tr><td>Aranacak ifade</td><td><b id=ri_ifade>'+esc(s)+'</b></td></tr></table>'+
  '<div class=sat style="gap:8px;margin-top:6px"><button class="dgm ikinci kucuk" id=ri_kopya type=button>İfadeyi kopyala</button>'+
  '<a class="dgm ikinci kucuk" target=_blank rel="noopener noreferrer" href="https://www.ilan.gov.tr/">ilan.gov.tr</a>'+
  '<a class="dgm ikinci kucuk" target=_blank rel="noopener noreferrer" href="https://esatis.uyap.gov.tr/">UYAP e-Satış</a></div>'+
  '<div class=not id=ri_msg style="margin-top:6px">ilan.gov.tr\'de arama kutusuna ifadeyi yapıştırın; UYAP e-Satış e-Devlet girişi ister.</div>';
 const b=kutu.querySelector('#ri_kopya'),m=kutu.querySelector('#ri_msg');
 b.onclick=async()=>{try{await navigator.clipboard.writeText(s);m.textContent='Kopyalandı: '+s}catch(e){
  // pano izni yoksa metin seçilir, kullanıcı Ctrl+C ile kopyalar
  const r=document.createRange();r.selectNodeContents(kutu.querySelector('#ri_ifade'));const se=getSelection();se.removeAllRanges();se.addRange(r);m.textContent='İfade seçildi; Ctrl+C ile kopyalayın.'}};
},85);
// parsel değişince açık Çevre panelindeki kutu yenilensin
A.parselDinle&&A.parselDinle(p=>{const k=document.querySelector('#pgov > .pnl-ek[data-ek="resmi-ilan"]');if(k&&p){k.remove()}});
})();
