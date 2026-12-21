/* Deprem tehlike parametreleri (AFAD TDTH): parselin konumunda PGA / Ss / S1 (475 ve 2475 yıl), AFAD/MTA'ya göre en yakın
   diri fay, zemin için Vs30 vekili (USGS küresel modeli) ve ikinci model olarak ESHM20. Sunucu: api/deprem/tehlike.
   dist/deprem.js'nin gösterdiklerini (fay haritası, geçmiş depremler, kaba düzey) yinelemez; onları resmî haritanın sayısal
   değerleriyle tamamlar. AFAD harita görseli ya da WMS karosu kullanılmaz (yayında kullanımı AFAD iznine bağlı).
   Metinler bilerek "tehlike" der, "risk" demez ve hiçbir yerde bir yapının güvenliği hakkında hüküm kurmaz. */
(function(){
const A=window.A;
if(!A||!A.kontrolKutu||!A.raporBolum||!A.aiEkVeri||!A.panelEk)return;
const esc=A.esc;
const BASLIK='Deprem tehlike parametreleri (AFAD)';
const KUTU_BASLIK='Deprem tehlikesi (AFAD)';

// ---------- biçimler ----------
// İvme ve katsayılar iki ondalık gösterilir: üçüncü ondalık bu ölçekte sahte kesinlik izlenimi verir.
// Yuvarlama sunucudaki düzey sınıflamasıyla aynı kuraldır (önce binde bire, sonra yüzde bire; yarım yukarı):
// doğrudan iki ondalığa yuvarlamak 0,965 gibi sayılarda ikili gösterim yüzünden 0,96 verir.
const sayiMi=x=>typeof x==='number'&&isFinite(x);
const iki=x=>Math.round(Math.round(x*1000)/10)/100;
const tr=(x,ondalik)=>Number(x).toLocaleString('tr-TR',{minimumFractionDigits:ondalik,maximumFractionDigits:ondalik});
const g2=x=>sayiMi(x)?tr(iki(x),2):'—';
const tarih=iso=>{const t=new Date(iso);return isNaN(t)?'':t.toLocaleDateString('tr-TR')};
// "%84’ünde", "%15’inde": yüzdeye gelen ek, sayının okunuşundaki son sese göre değişir (1–99).
const EK_BIRLER=['','inde','sinde','ünde','ünde','inde','sında','sinde','inde','unda'];
const EK_ONLAR=['','unda','sinde','unda','ında','sinde','ında','inde','inde','ında'];
const yuzdeEkli=x=>{const n=Math.min(99,Math.max(1,Math.round(x)));return '%'+n+'’'+(n%10?EK_BIRLER[n%10]:EK_ONLAR[n/10])};

// ---------- düzeyler ----------
const DUZEYLER=['düşük','orta','yüksek','çok yüksek'];
// Kontrol kutusunun rengi. Kutu dikkat çağrısıdır, hüküm değil: ayrıntı ve eşikler panelde ve rapor bölümünde yazar.
const DURUM={'düşük':'temiz','orta':'turuncu','yüksek':'turuncu','çok yüksek':'kirmizi'};
// Sıralı düzeyler için tek tonlu basamak (açık → koyu). Trafik ışığı renkleri bilerek kullanılmadı: bölüm bir sıralama
// gösterir, alarm vermez. Basamaklar açıklık farkı ve zemin karşıtlığı bakımından sınandı.
const TON=['#b3b884','#8a8f55','#5f633a','#3a3d22'];
const TON_YAZI=['#1b2016','#fff','#fff','#fff'];
const MUREKKEP='#1b2016',SOLUK='#566360';
const esikler=d=>Array.isArray(d.duzeyEsik)&&d.duzeyEsik.length===3&&d.duzeyEsik.every(sayiMi)?d.duzeyEsik:[0.2,0.3,0.4];
const aralikMetni=(e,i)=>i===0?g2(e[0])+' g altı':i===e.length?g2(e[i-1])+' g ve üzeri':g2(e[i-1])+'–'+g2(e[i])+' g';
// Ölçeğin altındaki dar yer için aynı aralığın kısa yazımı.
const aralikKisa=(e,i)=>i===0?'< '+g2(e[0])+' g':i===e.length?'≥ '+g2(e[i-1])+' g':g2(e[i-1])+'–'+g2(e[i]);

// ---------- sabit metinler ----------
// Atıf, araştırma raporunun önerdiği biçimdedir. ESHM20 atfı CC BY 4.0 gereği tam künyeyle verilir.
const ATIF='Kaynak: AFAD, Türkiye Deprem Tehlike Haritaları (tdth.afad.gov.tr); 2018/11275 sayılı Karar eki parametre değerleri.';
const ESHM_ATIF='Danciu L., Nandan S., Reyes C., Basili R., Weatherill G., Beauval C., Rovida A., Vilanova S., Sesetyan K., Bard P-Y., Cotton F., Wiemer S., Giardini D. (2021) – The 2020 update of the European Seismic Hazard Model: Model Overview. EFEHR Technical Report 001, v1.0.0, https://doi.org/10.12686/a15 (CC BY 4.0)';
const SABIT_UYARI='Bu değerler model tabanlı, bölgesel ölçekli deprem tehlikesi göstergeleridir; parsele özgü zemin etüdünün, sahaya özel tehlike analizinin ve Türkiye Bina Deprem Yönetmeliği (2018) kapsamındaki mühendislik hesabının yerini tutmaz. Yapı tasarımında AFAD Türkiye Deprem Tehlike Haritaları’nın resmî değerleri ile yetkili kuruluşça hazırlanmış zemin ve temel etüdü raporu esas alınır. Deprem tehlikesi, bir yapının hasar görme riskini tek başına belirlemez.';
const anlam=d=>'PGA (en büyük yer ivmesi), referans kaya zeminde 50 yıl içinde %10 olasılıkla aşılması beklenen yer ivmesidir; '+g2(d.pga475)+' g, yer çekimi ivmesinin '+g2(d.pga475)+' katı demektir. '+
 'Ss ve S1, kısa (0,2 sn) ve 1,0 sn periyotlar için harita spektral ivme katsayılarıdır; Türkiye Bina Deprem Yönetmeliği’nde (2018) tasarım spektrumunun hesabına girer. Hepsi referans zemin (Vs30 = 760 m/s) içindir; parseldeki zeminin büyütme etkisini içermez. '+
 '2475 yıllık değerler daha seyrek (50 yılda %2 olasılıkla) ama daha şiddetli yer hareketini gösterir.';
function duzeyAciklama(d){
 const e=esikler(d),pay=d.turkiye&&d.turkiye.pay;
 return 'Düzey, PGA (475 yıl) değerinin Türkiye içindeki göreli yerini anlatır: '+DUZEYLER.map((ad,i)=>aralikMetni(e,i)+' '+ad).join(', ')+'. '+
  'Eşikler AFAD haritasının lejant sınırlarıdır; adlandırma XRE’ye aittir, AFAD’ın ya da yönetmeliğin sınıflaması değildir. '+
  (Array.isArray(pay)&&pay.length===4?'Türkiye kara alanındaki yaklaşık payları: '+DUZEYLER.map((ad,i)=>ad+' %'+pay[i]).join(', ')+' (AFAD 0,1° ızgarasından hesap). ':'')+
  'Düşük düzey deprem tehlikesinin olmadığı anlamına gelmez; düzey bir yapının güvenliği hakkında hüküm değildir.';
}
// Değerin nereden ve ne zaman geldiği: canlı serviste sorgu tarihi, yerel ızgarada tablonun tarihi ve hesap tarihi.
const kaynakSatiri=(d,uzun)=>esc(d.kaynak||'')+(d.canli?' · sorgu '+esc(tarih(d.sorgu)):(uzun?' · Resmî Gazete 18.03.2018 tarihli tablo, hesap ':' · 2018 tablosu · hesap ')+esc(tarih(d.sorgu)));
// Panelde 120 karakteri aşan açıklamalar kendiliğinden kısaltılır (dist/arayuz.js). Bu uyarı kısaltılmadan görünmesi
// gerektiği için o sınırın altında tutulur; uzun biçimi (SABIT_UYARI) açılır yardımda ve raporda yer alır.
const KISA_UYARI='Referans kaya zemin için model değeridir; zemin etüdünün yerini tutmaz, yapı güvenliği hakkında hüküm değildir.';

// ---------- veri (parsel başına önbellek) ----------
// Kontrol kutusu, rapor bölümü, panel ve yapay zekâ verisi aynı yanıtı paylaşır. Anahtar sunucudakiyle aynıdır (4 ondalık).
const onbellek=new Map();
const SESSIZ={available:false,sessiz:true};
A.depremTehlike=p=>{
 // Sunucusuz (statik) kullanımda modül sessizce devre dışı kalır.
 if(!p||!isFinite(p.lat)||!isFinite(p.lng)||A.sunucuVar===false)return Promise.resolve(SESSIZ);
 const lat=(+p.lat).toFixed(4),lng=(+p.lng).toFixed(4),anahtar=lat+','+lng,h=onbellek.get(anahtar);
 if(h&&h.son>Date.now())return h.soz;
 const soz=fetch('api/deprem/tehlike?lat='+lat+'&lng='+lng,{credentials:'same-origin',signal:AbortSignal.timeout?AbortSignal.timeout(11000):undefined})
  .then(async r=>{const d=await r.json().catch(()=>null);if(!r.ok||!d||typeof d!=='object')throw Error('HTTP '+r.status);return d})
  .catch(()=>({available:false,gecici:true,reason:'Sunucudan yanıt alınamadı.'}));
 const kayit={soz,son:Date.now()+3600e3};
 onbellek.delete(anahtar);onbellek.set(anahtar,kayit);
 if(onbellek.size>60)onbellek.delete(onbellek.keys().next().value);
 // Başarısız yanıt 20 sn, canlı servise ulaşılamadan üretilmiş yanıt 10 dk tutulur: sonraki denemede canlı değer gelebilir.
 soz.then(d=>{if(d.gecici)kayit.son=Date.now()+20e3;else if(d.available&&!d.canli)kayit.son=Date.now()+600e3});
 return soz;
};
// Yanıtta gösterilecek ana sayılar tam mı? Eksikse hiçbir şey uydurulmaz, "veri alınamadı" denir.
const gecerli=d=>!!d&&d.available===true&&[d.pga475,d.pga2475,d.ss475,d.ss2475,d.s1475,d.s12475].every(sayiMi)&&DUZEYLER.includes(d.duzey);

// ---------- Türkiye içindeki yer: tek satırlık ölçek ----------
// Çubuk Türkiye kara alanıdır; blok genişlikleri düzeylerin alan paylarıdır, işaret parselin bu dağılımdaki yeridir.
// Etiket satırları ancak dört etiketin dördü de bloğuna sığıyorsa yazılır (yarım satır yanıltıcı olur, taşan metin okunmaz);
// yazılmayan bilgi tabloda ve açıklamada zaten vardır. Genişlikler sayfanın yazı tipiyle ölçülür.
const olcer=document.createElement('canvas').getContext('2d');
const metinGenislik=(metin,boyut,agirlik)=>{olcer.font=agirlik+' '+boyut+'px '+(getComputedStyle(document.body).fontFamily||'sans-serif');return olcer.measureText(metin).width};
function olcekSvg(d,W){
 const t=d.turkiye;
 if(!t||!Array.isArray(t.pay)||t.pay.length!==4||!t.pay.every(x=>sayiMi(x)&&x>0)||!sayiMi(t.yuzdelik))return '';
 const e=esikler(d),BOSLUK=2,H=22,Y=24,toplam=t.pay.reduce((a,b)=>a+b,0),k=DUZEYLER.indexOf(d.duzey);
 const blok=[];
 let x=0,birikim=0,isaretX=0;
 t.pay.forEach((pay,i)=>{
  const w=(W-BOSLUK*3)*pay/toplam;
  blok.push({x,w,pay,ad:DUZEYLER[i],aralik:aralikKisa(e,i),uzun:aralikMetni(e,i)});
  // İşaret her zaman parselin düzeyine ait bloğun içinde kalır (yüzdelik ve paylar ayrı ayrı yuvarlandığı için sınırda kayabilirdi).
  if(i===k)isaretX=x+w*Math.min(0.95,Math.max(0.05,(t.yuzdelik-birikim)/pay));
  x+=w+BOSLUK;birikim+=pay;
 });
 const sigar=(alan,boyut,agirlik,pay)=>blok.every(b=>metinGenislik(alan(b),boyut,agirlik)+pay<=b.w);
 const payYaz=sigar(b=>'%'+b.pay,11,700,12),adYaz=sigar(b=>b.ad,10.5,700,1),aralikYaz=sigar(b=>b.aralik,10,400,1);
 let govde='';
 blok.forEach((b,i)=>{
  govde+='<rect x="'+b.x.toFixed(1)+'" y="'+Y+'" width="'+b.w.toFixed(1)+'" height="'+H+'" rx="4" fill="'+TON[i]+'"><title>'+esc(b.ad+': PGA '+b.uzun+' · Türkiye kara alanının yaklaşık %'+b.pay)+'</title></rect>';
  if(payYaz)govde+='<text x="'+(b.x+7).toFixed(1)+'" y="'+(Y+15)+'" font-size="11" font-weight="700" fill="'+TON_YAZI[i]+'">%'+b.pay+'</text>';
  if(adYaz)govde+='<text x="'+b.x.toFixed(1)+'" y="'+(Y+H+13)+'" font-size="10.5" font-weight="700" fill="'+MUREKKEP+'">'+esc(b.ad)+'</text>';
  if(aralikYaz)govde+='<text x="'+b.x.toFixed(1)+'" y="'+(Y+H+(adYaz?26:13))+'" font-size="10" fill="'+SOLUK+'">'+esc(b.aralik)+'</text>';
 });
 const yukseklik=Y+H+4+(adYaz?13:0)+(aralikYaz?13:0);
 const etiket='Bu parsel · '+g2(d.pga475)+' g',cap=isaretX<W*0.3?'start':isaretX>W*0.7?'end':'middle';
 const etiketX=cap==='start'?Math.max(0,isaretX-6):cap==='end'?Math.min(W,isaretX+6):isaretX;
 const anlatim='Türkiye kara alanının PGA (475 yıl) düzeylerine dağılımı: '+blok.map(b=>b.ad+' (PGA '+b.uzun+') %'+b.pay).join(', ')+'. Bu parsel '+g2(d.pga475)+' g; kara alanının yaklaşık '+yuzdeEkli(t.yuzdelik)+' değer daha düşük.';
 return '<svg viewBox="0 0 '+W+' '+yukseklik+'" width="'+W+'" height="'+yukseklik+'" role="img" aria-label="'+esc(anlatim)+'">'+govde+
  '<text x="'+etiketX.toFixed(1)+'" y="11" text-anchor="'+cap+'" font-size="11.5" font-weight="700" fill="'+MUREKKEP+'">'+esc(etiket)+'</text>'+
  '<path d="M'+(isaretX-5).toFixed(1)+' '+(Y-8)+'h10l-5 7z" fill="'+MUREKKEP+'"/></svg>';
}
const olcekAltYazi='Türkiye kara alanının PGA (475 yıl) düzeylerine dağılımı ve parselin yeri. Blok genişlikleri alan paylarıdır.';

// ---------- kontrol kutusu ----------
A.kontrolKutu('deprem-tehlike',async p=>{
 const d=await A.depremTehlike(p);
 if(d.sessiz)return null;
 if(!gecerli(d))return {bas:KUTU_BASLIK,durum:'bilinmiyor',deger:d.kod==='kapsam_disi'?'Kapsam dışı':'Veri alınamadı',acik:d.reason||''};
 return {bas:KUTU_BASLIK,durum:DURUM[d.duzey],
  deger:'PGA '+(d.canli?'':'≈ ')+g2(d.pga475)+' g · 475 yıl',
  acik:'Ss '+g2(d.ss475)+' · S1 '+g2(d.s1475)+(d.vs30&&d.vs30.sinif?' · zemin vekili '+d.vs30.sinif+' (model)':'')};
},30);

// ---------- yapay zekâ verisi ----------
// Düzey ve yüzdelik nötr bağlam olarak verilir; zemin notu modelin "zemin ZC" gibi kesin cümle kurmasını önlemek içindir.
A.aiEkVeri('depremTehlike',async p=>{
 const d=await A.depremTehlike(p);
 if(!gecerli(d))return null;
 const o={
  kaynak:'AFAD Türkiye Deprem Tehlike Haritaları (tdth.afad.gov.tr), 2018/11275 sayılı Karar eki parametre değerleri; '+d.kaynak,
  tarih:String(d.sorgu||'').slice(0,10),
  pga475_g:iki(d.pga475),pga2475_g:iki(d.pga2475),ss475:iki(d.ss475),s1475:iki(d.s1475),
  aciklama:'Referans kaya zemin (Vs30 = 760 m/s) için 50 yılda %10 (475 yıl) ve %2 (2475 yıl) aşılma olasılıklı harita değerleri; yerel zemin büyütmesini içermez.',
  turkiyeIcindekiDuzey:d.duzey,
  duzeyNotu:'Türkiye içi göreli sınıflama (eşikler AFAD lejant sınırları; adlandırma XRE). Yapı güvenliği hükmü değildir; tek başına alım kararı gerekçesi yapılmamalıdır.',
  uyari:'Model tabanlı bölgesel tehlike göstergesidir; zemin etüdünün ve TBDY-2018 hesabının yerini tutmaz. Tehlike, yapının hasar riskini tek başına belirlemez.'};
 if(d.turkiye&&sayiMi(d.turkiye.yuzdelik))o.turkiyeKarsilastirma='Türkiye kara alanının yaklaşık '+yuzdeEkli(d.turkiye.yuzdelik)+' PGA (475 yıl) daha düşük.';
 if(d.enYakinFay&&d.enYakinFay.ad)o.enYakinDiriFay={ad:String(d.enYakinFay.ad).slice(0,80),km:sayiMi(d.enYakinFay.km)?d.enYakinFay.km:null,kaynak:'AFAD TDTH / MTA Diri Fay Haritası'};
 if(d.vs30&&sayiMi(d.vs30.deger))o.zeminGostergesi={vs30_ms:Math.round(d.vs30.deger/10)*10,vs30Araligi:d.vs30.sinif,
  not:'Tahminî: küresel eğim tabanlı modelden (USGS); ölçüm değildir, zemin sınıfı olarak sunulmamalıdır; ZE ve ZF zeminleri ayırt edemez. Zemin sınıfı ancak zemin etüdüyle belirlenir.'};
 if(d.eshm20&&sayiMi(d.eshm20.pga475))o.ikinciModel={ad:'ESHM20 (bağımsız Avrupa modeli; kaya Vs30 = 800 m/s)',pga475_g:iki(d.eshm20.pga475)};
 return o;
});

// ---------- rapor bölümü ----------
const sureli=(soz,ms)=>Promise.race([Promise.resolve(soz).catch(()=>null),new Promise(r=>setTimeout(()=>r(null),ms))]);
A.raporBolum('deprem-tehlike',async(p,secenek)=>{
 const d=await A.depremTehlike(p);
 if(!gecerli(d))return '';
 const ozet=secenek&&secenek.boyut==='ozet',yak=d.canli?'':'≈ ',e=esikler(d),k=DUZEYLER.indexOf(d.duzey);
 const kucuk=m=>'<br><small style="color:#566360">'+m+'</small>';
 // İki tablo aynı sütun düzenini kullanır (etiket %38): sayılar, alttaki tablonun değer sütunuyla aynı hizada başlar.
 let h='<section class=bolum><h2>'+BASLIK+'</h2>'+
  '<table><tr><th>Parametre (referans kaya zemin)</th><th style="width:22%">475 yıl<br>50 yılda %10 · DD-2</th><th>2475 yıl<br>50 yılda %2 · DD-1</th></tr>'+
  '<tr><td>PGA · en büyük yer ivmesi</td><td><b>'+yak+g2(d.pga475)+' g</b></td><td>'+yak+g2(d.pga2475)+' g</td></tr>'+
  '<tr><td>Ss · kısa periyot (0,2 sn) katsayısı</td><td>'+yak+g2(d.ss475)+'</td><td>'+yak+g2(d.ss2475)+'</td></tr>'+
  '<tr><td>S1 · 1,0 sn periyot katsayısı</td><td>'+yak+g2(d.s1475)+'</td><td>'+yak+g2(d.s12475)+'</td></tr>'+
  (sayiMi(d.pgv475)?'<tr><td>PGV · en büyük yer hızı</td><td>'+yak+tr(d.pgv475,1)+' cm/sn</td><td>—</td></tr>':'')+'</table>';
 // İkinci tablo: değerin Türkiye içindeki yeri, fay, zemin vekili, ikinci model.
 let t='<tr><td>Türkiye içindeki yeri</td><td><b>'+esc(d.duzey)+'</b> aralık (PGA '+aralikMetni(e,k)+')'+
  (d.turkiye&&sayiMi(d.turkiye.yuzdelik)?' · Türkiye kara alanının yaklaşık '+yuzdeEkli(d.turkiye.yuzdelik)+' değer daha düşük':'')+'</td></tr>';
 if(d.enYakinFay&&d.enYakinFay.ad){
  // Rapordaki "Deprem ve diri fay durumu" bölümü mesafeyi GEM veri tabanından ölçer. İki kaynak belirgin ayrışıyorsa
  // okur iki farklı sayı görüp şaşırmasın diye fark burada kaynağıyla yazılır.
  const gem=A.fayMesafe?await sureli(A.fayMesafe(p),3000):null,km=d.enYakinFay.km;
  const farkli=gem&&sayiMi(gem.km)&&sayiMi(km)&&Math.abs(gem.km-km)>Math.max(1,km*0.1);
  t+='<tr><td>En yakın diri fay</td><td>'+esc(d.enYakinFay.ad)+(sayiMi(km)?' · '+tr(km,1)+' km':'')+kucuk('AFAD TDTH / MTA Diri Fay Haritası'+
   (farkli?'. Bu raporun “Deprem ve diri fay durumu” bölümü mesafeyi GEM veri tabanından '+tr(gem.km,1)+' km ölçer; iki veri tabanının fay kapsamı ve çizim ayrıntısı farklıdır.':''))+'</td></tr>';
 }
 if(d.vs30&&sayiMi(d.vs30.deger))t+='<tr><td>Zemin göstergesi (tahminî)</td><td>Vs30 ≈ '+tr(Math.round(d.vs30.deger/10)*10,0)+' m/s; yalnız Vs30 ölçütüne göre '+esc(d.vs30.sinif)+' aralığı ('+esc(d.vs30.aralik)+')'+
  kucuk(esc(d.vs30.uyari||''))+'</td></tr>';
 if(!ozet&&d.eshm20&&sayiMi(d.eshm20.pga475))t+='<tr><td>İkinci model (ESHM20)</td><td>PGA '+g2(d.eshm20.pga475)+' g (475 yıl; kaya, Vs30 = 800 m/s)'+
  kucuk('AFAD haritasından bağımsız Avrupa modeli. İki değer arasındaki fark model belirsizliğini gösterir; ortalaması alınmaz, esas değer AFAD değeridir.')+'</td></tr>';
 h+='<table>'+t+'</table>';
 if(!ozet){
  const svg=olcekSvg(d,470);
  if(svg)h+='<figure class=c style="width:470px;margin:4mm 0 2mm">'+svg+'<figcaption style="text-align:left">'+olcekAltYazi+'</figcaption></figure>';
  h+='<p style="margin:3mm 0 2mm">'+anlam(d)+'</p><p class=kaynak style="color:#566360">'+duzeyAciklama(d)+'</p>';
 }
 if((d.uyarilar||[]).length)h+='<p class=kaynak style="color:#566360">'+d.uyarilar.map(esc).join(' ')+'</p>';
 h+='<p class=kaynak>'+ATIF+' '+kaynakSatiri(d,true)+'.'+(d.enYakinFay?' En yakın diri fay: AFAD TDTH / MTA Diri Fay Haritası.':'')+
  (d.vs30?' Zemin göstergesi: '+esc(d.vs30.kaynak||'USGS Global Vs30 Mosaic')+'.':'')+
  (!ozet&&d.eshm20?' İkinci model: '+ESHM_ATIF+'.':'')+' '+SABIT_UYARI+'</p></section>';
 return h;
},45);

// ---------- Çevre paneli ----------
if(!document.getElementById('dt-stil')){
 const s=document.createElement('style');s.id='dt-stil';
 s.textContent='.dt-k td small{display:block;color:var(--x-soluk);font-size:11px;font-weight:400;line-height:1.4}'+
  '.dt-dz{display:inline-flex;align-items:center;gap:5px;margin-left:9px;font-size:12px;font-weight:600;color:var(--x-metin);white-space:nowrap}'+
  '.dt-dz i{width:9px;height:9px;border-radius:2px}'+
  '.dt-olcek{margin:10px 0 4px}.dt-olcek svg{display:block;max-width:100%;height:auto;font-family:inherit}'+
  '.dt-ac{margin-top:8px;border-top:1px solid var(--x-ince);padding-top:4px}'+
  '.dt-ac summary{cursor:pointer;font:600 12.5px var(--yazi);color:var(--x-metin);padding:4px 0}'+
  '.dt-ac p{margin:6px 0;font-size:12.5px;line-height:1.5;color:var(--x-soluk)}'+
  // Paneldeki kontrol kutuları (.ekk .kk) stil.css'teki harita etiketi sınıfı .kk'nın (köşe kotu) kaydırma, tek satır ve
  // gölge kurallarını devralıyor ve yerinden kayıyor. Ortak düzeltme vireo.css'e alınana kadar kutu doğru görünsün diye:
  '.ekk .kk{transform:none;white-space:normal;box-shadow:none;padding:0;font:inherit;color:inherit}';
 document.head.appendChild(s);
}
let sonKutu=null;
async function panelCiz(kutu,p){
 sonKutu=kutu;
 if(!p){kutu.innerHTML='';return}
 const anahtar=p.id+'|'+(+p.lat).toFixed(4)+','+(+p.lng).toFixed(4);
 kutu.dataset.dt=anahtar;
 if(A.sunucuVar===false){kutu.innerHTML='';return}
 kutu.innerHTML='<h3>'+BASLIK+'</h3><div class=not>AFAD değerleri alınıyor…</div>';
 const d=await A.depremTehlike(p);
 // Yanıt gelene kadar panel kapanmış ya da başka parsele geçilmiş olabilir.
 if(!kutu.isConnected||kutu.dataset.dt!==anahtar)return;
 if(d.sessiz){kutu.innerHTML='';return}
 if(!gecerli(d)){kutu.innerHTML='<h3>'+BASLIK+'</h3><div class=not>'+(d.kod==='kapsam_disi'?'':'Deprem tehlike verisi alınamadı. ')+esc(d.reason||'')+'</div>';return}
 const yak=d.canli?'':'≈ ',k=DUZEYLER.indexOf(d.duzey),satir=(a,b)=>'<tr><td>'+a+'</td><td>'+b+'</td></tr>';
 let t=satir('PGA · 475 yıl','<b>'+yak+g2(d.pga475)+' g</b><span class=dt-dz><i style="background:'+TON[k]+'"></i>'+esc(d.duzey)+'</span>')+
  satir('Ss · S1 · 475 yıl',yak+g2(d.ss475)+' · '+g2(d.s1475))+
  satir('PGA · 2475 yıl',yak+g2(d.pga2475)+' g')+
  satir('Ss · S1 · 2475 yıl',yak+g2(d.ss2475)+' · '+g2(d.s12475));
 if(d.enYakinFay&&d.enYakinFay.ad)t+=satir('En yakın diri fay',esc(d.enYakinFay.ad)+(sayiMi(d.enYakinFay.km)?' · '+tr(d.enYakinFay.km,1)+' km':'')+'<small>AFAD TDTH / MTA</small>');
 if(d.vs30&&sayiMi(d.vs30.deger))t+=satir('Zemin göstergesi','Vs30 ≈ '+tr(Math.round(d.vs30.deger/10)*10,0)+' m/s · '+esc(d.vs30.sinif)+' aralığı<small>tahminî: küresel eğim modeli, ölçüm değil'+(d.vs30.komsuHucre?'; kıyı hücresi':'')+'</small>');
 if(d.eshm20&&sayiMi(d.eshm20.pga475))t+=satir('İkinci model',g2(d.eshm20.pga475)+' g<small>ESHM20 (Danciu vd., 2021) · kaya Vs30 = 800 m/s</small>');
 const svg=olcekSvg(d,Math.min(480,Math.max(260,kutu.clientWidth||318)));
 kutu.innerHTML='<h3>'+BASLIK+'</h3><table class="k dt-k">'+t+'</table>'+
  (svg?'<div class=dt-olcek>'+svg+'</div><div class=not>'+olcekAltYazi+'</div>':'')+
  ((d.uyarilar||[]).length?'<div class=uyari-k>'+d.uyarilar.map(esc).join(' ')+'</div>':'')+
  '<div class=not style="margin-top:8px">'+KISA_UYARI+'</div>'+
  '<details class=dt-ac><summary>Sayılar ne anlatır, düzey nasıl belirlenir?</summary><p>'+anlam(d)+'</p><p>'+duzeyAciklama(d)+'</p>'+
  (d.vs30?'<p><b>Zemin göstergesi.</b> '+esc(d.vs30.uyari||'')+' Kaynak: '+esc(d.vs30.kaynak||'USGS Global Vs30 Mosaic')+'.</p>':'')+
  (d.eshm20?'<p><b>İkinci model.</b> ESHM20, AFAD haritasından bağımsız Avrupa modelidir. İki değer arasındaki fark model belirsizliğini gösterir; ortalaması alınmaz, esas değer AFAD değeridir. Kaynak: '+ESHM_ATIF+'.</p>':'')+
  '<p>'+SABIT_UYARI+'</p></details>'+
  '<div class=not style="margin-top:8px">'+ATIF+'</div>'+
  '<div class=not>'+kaynakSatiri(d)+' · resmî sorgu: <a target=_blank rel="noopener noreferrer" href="https://tdth.afad.gov.tr/">tdth.afad.gov.tr</a></div>';
}
A.panelEk('cevre','deprem-tehlike',panelCiz,40);
// Parsel seçilir seçilmez tek istekle veri alınır. Neden: parsel seçimini izleyen otomatik tarama tarayıcının sunucu başına
// eşzamanlı bağlantı hakkını (6) uzun süren isteklerle doldurabiliyor; o sırada çıkan istek sırada bekleyip kontrol kutusunun
// süre sınırını kaçırıyor ve kutu beş dakika boş kalıyor. Erken istenen yanıt panel, rapor ve analiz için hazır bekler.
// Açık paneldeki kutu da yeni parsele göre yenilenir.
A.parselDinle&&A.parselDinle(p=>{
 if(p)A.depremTehlike(p);
 if(sonKutu&&sonKutu.isConnected)panelCiz(sonKutu,p);
});
})();
