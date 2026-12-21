/* Rapor seçenekleri: dil (5), kapsam (özet / standart / kapsamlı), danışman kartı ve ek belgeler.
   - A.raporPencere(p,{dugme,tur}): bütün "Rapor" düğmelerinin açtığı seçenek penceresi (A.raporBaslat çağırır).
   - A.raporSon son-işlemcileri: 'boyut' (20) → 'danisman' (40) → 'ekler' (60) → 'dil' (90). Her biri bitmiş Türkçe rapor
     HTML'ini alır, DOM olarak işler ve yine tam bir HTML metni döndürür (<!DOCTYPE html> … </html>).
   secenek = {dil:'tr'|'en'|'de'|'ru'|'ar', boyut:'ozet'|'standart'|'tam', danismanId, ekler:[id…], cikti:'pdf'|'onizle'}
   cikti'yi pencere ekler: sunucu PDF'inde sayfa altlığını Chromium yazdığı için altlık düzeni önizlemeden farklıdır.
   Sözlükler dist/rapor-dil.js'tedir ve yalnız gerektiğinde yüklenir. */
(function(){
const A=window.A;if(!A||!A.raporSon)return;
const $=A.$,esc=A.esc;

// ------------------------------------------------------------------ ortak
const LS='xre_rapor_secenek';
const DILLER=[['tr','Türkçe'],['en','English'],['de','Deutsch'],['ru','Русский'],['ar','العربية']];
const BELGE_TUR={yetki:'Yetki belgesi',ruhsat:'Ruhsat',tapu:'Tapu fotokopisi',diger:'Diğer'};
// Kapsam açıklamaları gerçek PDF'lerden ölçülmüştür (örnek parsel, A4): sayfa sayısı verinin doluluğuna göre değişir.
const BOYUTLAR=[
 ['ozet','Özet','Yaklaşık 2–4 sayfa. Kapak, tapu ve ölçü, belediye imar bilgisi, teknik ve plan kontrolleri, değer aralığı, deprem özeti, yüksek ve orta düzeydeki riskler, yapay zekâ kararı ile özeti.'],
 ['standart','Standart','Yaklaşık 6–10 sayfa. Bütün bölümler: konum haritaları, köşe koordinatları, uydu görüntüleri, alım-satım, maliyet, mesafeler, yıllara göre uydu ve yapay zekâ değerlendirmesinin tamamı.'],
 ['tam','Kapsamlı','Standart rapor + yaklaşık 2–3 sayfa: “Yöntem ve tanımlar” ile “Veri kaynakları ve sınırlılıklar” (her sayının nasıl hesaplandığı ve hangi kaynaktan geldiği).']
];
const SAYFA_SINIR=12;          // belge başına rapora eklenen en çok PDF sayfası
const EK_ADET=8;               // bir rapora eklenebilen en çok belge
const HTML_BUTCE=17.4e6;       // sunucu PDF yolu 20 MB'tan büyük HTML'i reddeder; hedef 18 MB altı (çeviri ve stil payı bırakılır)
const EK_GENISLIK=1240,EK_KALITE=.72;
const APP=()=>new URL('./',location.href).href;

const j=async(yol,o)=>{
 const r=await fetch('api/'+yol,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},o));
 const d=await r.json().catch(()=>null);
 if(!r.ok)throw Error(d&&d.error||(r.status===413?'Dosya sunucunun gövde sınırını aşıyor (HTTP 413).':'Sunucu hatası (HTTP '+r.status+')'));
 return d;
};
const boyutYaz=b=>b>=1048576?(b/1048576).toLocaleString('tr',{maximumFractionDigits:1})+' MB':Math.max(1,Math.round(b/1024)).toLocaleString('tr')+' KB';
const secenekOku=()=>{let s={};try{s=JSON.parse(localStorage.getItem(LS)||'{}')||{}}catch(e){}
 return {dil:DILLER.some(d=>d[0]===s.dil)?s.dil:'tr',boyut:BOYUTLAR.some(b=>b[0]===s.boyut)?s.boyut:'standart',
  danismanId:Number.isInteger(s.danismanId)&&s.danismanId>0?s.danismanId:0,ekler:Array.isArray(s.ekler)?s.ekler.filter(x=>Number.isInteger(x)&&x>0).slice(0,EK_ADET):[]}};
const secenekYaz=s=>{try{localStorage.setItem(LS,JSON.stringify({dil:s.dil,boyut:s.boyut,danismanId:s.danismanId,ekler:s.ekler}))}catch(e){}};

// Pencere açıkken son-işlemciler ilerlemeyi ve uyarıları buraya yazar (pencere kapalıysa sessizce geçilir).
const st={danismanlar:null,belgeler:null,sunucuDurum:null,pdfVar:null,uyari:[],ilerle:null};
const ilerle=m=>{try{st.ilerle&&st.ilerle(m)}catch(e){}};
const uyar=m=>{if(st.uyari.length<12)st.uyari.push(m)};

// Sözlük dosyası yalnız Türkçe dışı ya da kapsamlı raporda gerekir; sayfa açılışını ağırlaştırmamak için sonradan yüklenir.
let dilP=null;
const dilYukle=()=>A.raporDil?Promise.resolve(A.raporDil):(dilP||(dilP=new Promise(coz=>{
 const s=document.createElement('script');s.src='rapor-dil.js?v=1';
 s.onload=()=>coz(A.raporDil||null);s.onerror=()=>{dilP=null;coz(null)};document.head.appendChild(s)})));

// ------------------------------------------------------------------ rapor HTML'i ↔ DOM
// Büyük data: görselleri (ek sayfaları, 15 MB'a varabilir) ayrıştırmadan önce yer tutucuya alınır; yoksa her son-işlemci
// aynı dev metni yeniden ayrıştırıp yazardı. yaz() çıktıya geri koyar.
function ac(html){
 const veri=[],im='xrv'+Math.random().toString(36).slice(2,9)+'-';
 const hafif=html.replace(/(\ssrc=")(data:[^"]{2000,})(")/g,(m,a,v,c)=>{veri.push(v);return a+im+(veri.length-1)+c});
 const doc=new DOMParser().parseFromString(hafif,'text/html');
 return {doc,
  tut:v=>{veri.push(v);return im+(veri.length-1)},
  yaz:()=>{let h='<!DOCTYPE html>'+doc.documentElement.outerHTML;
   if(veri.length)h=h.replace(new RegExp(im+'(\\d+)','g'),(m,i)=>veri[+i]);return h}};
}
const stilEkle=(doc,ad,css)=>{let s=doc.head.querySelector('style[data-rk="'+ad+'"]');
 if(!s){s=doc.createElement('style');s.setAttribute('data-rk',ad);doc.head.appendChild(s)}s.textContent=css};
const el=(doc,etiket,sinif,metin)=>{const e=doc.createElement(etiket);if(sinif)e.className=sinif;if(metin!=null)e.textContent=metin;return e};
// Sunucu PDF'i: raporun "@page{margin:0}" kuralı Chromium'un alt kenar boşluğunu sıfırladığı için içerik, Chromium'un
// yazdığı sayfa altlığının üstüne taşabiliyor. Alt kenar burada yeniden verilir (yalnız PDF çıktısında; önizlemede
// altlığı raporun kendi tablosu taşır).
const pdfDuzeni=(doc,sec)=>{if(sec&&sec.cikti==='pdf')stilEkle(doc,'pdf','@page{size:A4;margin:0 0 11mm}')};

// Rapor gövdesindeki sarmalanmamış düğümler: otomatik.js, deger.js ve cevre.js bölümleri <section> olmadan,
// yalnız <h2> + tablo olarak gelir. Bölüm seçebilmek (özet) ve çeviride bağlamı bilmek için başlıklarına göre sarılır.
const BASLIK_BOLUM=[[/^Belediye imar bilgisi/,'imar','belediye'],[/^TKGM alım-satım/,'imar','tkgm'],[/^Değerleme/,'deger','deger'],
 [/^Maliyet ve müteahhit/,'deger','maliyet'],[/^Risk kontrolleri/,'cevre','risk'],[/^Mesafeler/,'cevre','mesafe'],[/^Çevredeki projeler/,'cevre','proje']];
const SONRAKI={kapak:'imar',konum:'imar',tapu:'imar',koordinat:'imar',gorsel:'imar',imar:'imar',kontrol:'deger',deger:'deger',deprem:'cevre',cevre:'cevre'};
function bolumle(doc){
 const td=doc.querySelector('table.sayfa>tbody>tr>td');if(!td)return null;
 let onceki='kapak',kutu=null;
 for(const n of [...td.childNodes]){
  if(n.nodeType===1&&n.hasAttribute('data-b')){onceki=n.getAttribute('data-b');kutu=null;continue}
  if(n.nodeType!==1&&!(n.nodeType===3&&n.nodeValue.trim()))continue;
  const baslik=n.nodeType===1&&n.tagName==='H2'?n.textContent.trim():null;
  if(baslik!=null||!kutu){
   const e=baslik!=null?BASLIK_BOLUM.find(x=>x[0].test(baslik)):null,ad=e?e[1]:(SONRAKI[onceki]||'ek-diger');
   kutu=el(doc,'section','bolum');kutu.setAttribute('data-b',ad);if(e)kutu.setAttribute('data-alt',e[2]);
   td.insertBefore(kutu,n);onceki=ad;
  }
  kutu.appendChild(n);
 }
 return td;
}

// ------------------------------------------------------------------ 1) boyut (sıra 20)
const OZET_TUT=new Set(['kapak','tapu','imar','kontrol','deger','deprem','cevre','ai','kaynaklar']);
const OZET_AT=new Set(['tkgm','maliyet','mesafe','proje']);
function ozetle(doc,td){
 for(const s of [...td.children]){
  const b=s.getAttribute('data-b')||'';
  if(!OZET_TUT.has(b)||OZET_AT.has(s.getAttribute('data-alt')))s.remove();
 }
 // deprem: harita ve özet tablo kalır, deprem listesi çıkar
 const dp=td.querySelector('[data-b="deprem"]');if(dp)dp.querySelectorAll(':scope > h3, :scope > table.liste-t').forEach(e=>e.remove());
 // risk listesi: yalnız yüksek ve orta düzey
 const risk=td.querySelector('[data-b="cevre"][data-alt="risk"]'),rt=risk&&risk.querySelector('table');
 if(rt){
  let atilan=0,kalan=0;
  for(const tr of [...rt.rows]){const d=tr.cells[0]?tr.cells[0].textContent.trim():'';if(d==='Yüksek'||d==='Orta')kalan++;else{tr.remove();atilan++}}
  if(!kalan)rt.replaceWith(el(doc,'p','','Yüksek ya da orta düzeyde risk kaydı bulunmadı.'));
  if(atilan)risk.appendChild(el(doc,'p','kaynak','Özet raporda yalnız yüksek ve orta düzeydeki kayıtlar gösterilir; '+atilan+' kayıt daha standart raporda yer alır.'));
 }
 // yapay zekâ: karar kartı, "Özet" bölümü ve güçlü/zayıf yön tablosu kalır
 const ai=td.querySelector('[data-b="ai"]');
 if(ai){
  ai.classList.remove('yeni-sayfa');
  const liste=ai.querySelector('.as-liste');
  if(liste)for(const c of [...liste.children]){
   const h=c.classList.contains('as')?c.querySelector('h3'):null;
   if(!(c.classList.contains('swot')||(h&&/Özet/.test(h.textContent))))c.remove();
  }
  for(const c of [...ai.children])if(!(c.tagName==='H2'||c.classList.contains('karar')||(c.classList.contains('as-liste')&&c.children.length)))c.remove();
  if(ai.children.length<2)ai.remove();
 }
 const kt=doc.querySelector('.kapak .kp-tur');if(kt)kt.textContent=kt.textContent.trim()+' · Özet';
 const not=el(doc,'p','kaynak','Bu bir özet rapordur. Konum haritaları, köşe koordinatları, yıllara göre uydu görüntüleri, mesafeler, maliyet hesabı, alım-satım tablosu ve yapay zekâ değerlendirmesinin ayrıntıları standart ve kapsamlı raporda yer alır.');
 const son=td.querySelector(':scope > [data-b="kaynaklar"]');
 if(son)td.insertBefore(not,son);else td.appendChild(not);
}
// Kapsamlı rapor: yöntem ve veri kaynağı bölümleri doğrudan hedef dilde yazılır (çeviri adımı bunlara dokunmaz).
function kapsamliEkle(doc,td,sec,D){
 const dil=D.yontem[sec.dil]?sec.dil:'tr',Y=D.yontem[dil],K=D.sinir[dil];
 const ikili=L=>{const t=el(doc,'table','rk-yt');for(const [a,b] of L){const tr=doc.createElement('tr');tr.appendChild(el(doc,'td','',a));tr.appendChild(el(doc,'td','',b));t.appendChild(tr)}return t};
 const y=el(doc,'section','bolum yeni-sayfa');y.setAttribute('data-b','yontem');y.setAttribute('data-cv','yok');
 y.appendChild(el(doc,'h2','',Y.bas));y.appendChild(el(doc,'p','rk-giris',Y.giris));y.appendChild(ikili(Y.maddeler));
 y.appendChild(el(doc,'h3','',Y.tanimBas));y.appendChild(ikili(Y.tanimlar));
 const k=el(doc,'section','bolum');k.setAttribute('data-b','kaynak-sinir');k.setAttribute('data-cv','yok');
 k.appendChild(el(doc,'h2','',K.bas));
 const t=el(doc,'table','liste-t rk-ks'),bas=doc.createElement('tr');K.sutun.forEach(s=>bas.appendChild(el(doc,'th','',s)));t.appendChild(bas);
 for(const r of K.satirlar){const tr=doc.createElement('tr');r.forEach(h=>tr.appendChild(el(doc,'td','',h)));t.appendChild(tr)}
 k.appendChild(t);k.appendChild(el(doc,'p','kaynak',K.not));
 const son=td.querySelector(':scope > [data-b="kaynaklar"]');
 if(son){td.insertBefore(y,son);td.insertBefore(k,son)}else{td.appendChild(y);td.appendChild(k)}
 // uzun tablolar sayfalar arasında bölünebilmeli (raporun genel kuralı tabloyu bölmez); satırlar bölünmez
 stilEkle(doc,'kapsamli','.rk-giris{margin:0 0 3mm}table.rk-yt,table.rk-ks{break-inside:auto;font-size:11px}table.rk-yt tr,table.rk-ks tr{break-inside:avoid}'+
  'table.rk-yt td:first-child{width:25%;font-weight:700;color:#3d4126}table.rk-ks th:first-child,table.rk-ks td:first-child{width:22%}table.rk-ks td:nth-child(2){width:33%;white-space:normal}table.rk-ks td:first-child{font-weight:700;color:#3d4126}');
}
A.raporSon('boyut',async(html,p,sec)=>{
 const boyut=BOYUTLAR.some(b=>b[0]===sec.boyut)?sec.boyut:'standart',pdf=sec.cikti==='pdf';
 if(boyut==='standart'&&!pdf)return null;
 const b=ac(html);pdfDuzeni(b.doc,sec);
 if(boyut==='standart')return b.yaz();
 const td=bolumle(b.doc);if(!td)return null;
 if(boyut==='ozet')ozetle(b.doc,td);
 else{const D=await dilYukle();if(!D){uyar('Kapsamlı rapor bölümleri eklenemedi (rapor-dil.js yüklenemedi).');return pdf?b.yaz():null}kapsamliEkle(b.doc,td,sec,D)}
 return b.yaz();
},20,30000);

// ------------------------------------------------------------------ 2) danışman (sıra 40)
const danismanlar=async yenile=>{if(!st.danismanlar||yenile)st.danismanlar=(await j('danisman')).items||[];return st.danismanlar};
const veriAdresi=blob=>new Promise((coz,red)=>{const o=new FileReader();o.onload=()=>coz(o.result);o.onerror=()=>red(Error('Dosya okunamadı'));o.readAsDataURL(blob)});
// Görseli en çok `kenar` piksele küçültüp JPEG data: adresi verir (saydam zemin beyaz olur).
async function kucult(kaynak,kenar,kalite,yukseklik){
 const bmp=await createImageBitmap(kaynak);
 try{
  const k=Math.min(1,kenar/bmp.width,(yukseklik||kenar)/bmp.height),c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(bmp.width*k));c.height=Math.max(1,Math.round(bmp.height*k));
  const cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height);cx.drawImage(bmp,0,0,c.width,c.height);
  return c.toDataURL('image/jpeg',kalite);
 }finally{bmp.close&&bmp.close()}
}
// Fotoğraf rapora data: olarak gömülür: PDF'i basan Chromium oturum çerezi taşımaz, kimlikli adresi indiremez.
async function fotoVeri(id){
 const r=await fetch('api/danisman/'+id+'/foto',{credentials:'same-origin'});if(!r.ok)return null;
 const b=await r.blob();
 return b.size>150e3?kucult(b,420,.85):veriAdresi(b);
}
const CSS_DANISMAN='.rk-dn{display:flex;align-items:center;gap:4mm;margin:4mm 0 2mm;padding:3mm 4mm;border:1px solid #e1e8e6;border-left:5px solid #5f633a;border-radius:10px;background:#fbfbf6;break-inside:avoid}'+
 '.rk-dn-f{width:19mm;height:19mm;object-fit:cover;border-radius:8px;flex:none}.rk-dn-ic{flex:1;min-width:0}'+
 '.rk-dn-e{font-size:9.5px;text-transform:uppercase;letter-spacing:.06em;color:#6b7774}.rk-dn-ad{font:800 15px/1.25 Manrope,sans-serif;color:#3d4126}.rk-dn-un{font-size:11.5px;color:#566360}'+
 '.rk-dn-il{font-size:11px;line-height:1.5;text-align:right;color:#1c2b2a;max-width:52%}.rk-dn-il div{overflow-wrap:anywhere}.rk-dn-y{color:#566360}'+
 // kart kapağa sığsın: uydu görseli kısalır, göstergeler tek satırda kalır
 '.kapak.rk-dnv .kesit{height:286px}.kapak.rk-dnv .kesit figure{top:-204px}.kapak.rk-dnv .kpis{grid-template-columns:repeat(auto-fit,minmax(30mm,1fr))}'+
 '.rk-dn-alt{height:6mm;display:flex;align-items:center;border-top:1px solid #d5dfdc;font-size:9.5px;color:#566360;white-space:nowrap;overflow:hidden}.rk-dn-alt+.alt{border-top:0;height:8mm}';
// Sunucu PDF'inde raporun kendi altlığı gizlenir (altlığı Chromium yazar); danışman satırı görünsün diye altlık geri
// açılır ve yalnız danışman satırı bırakılır.
const CSS_DANISMAN_PDF='table.sayfa>tfoot.rk-dnf{display:table-footer-group!important}tfoot.rk-dnf .alt{display:none}tfoot.rk-dnf .rk-dn-alt{border-top:1px solid #d5dfdc}';
function danismanEkle(doc,d,foto,pdf){
 const kapak=doc.querySelector('.kapak');
 if(kapak&&!kapak.querySelector('.rk-dn')){
  const kart=el(doc,'div','rk-dn');
  if(foto){const im=el(doc,'img','rk-dn-f');im.setAttribute('src',foto);im.setAttribute('alt','');kart.appendChild(im)}
  // kişi bilgisi çeviriye gitmez (data-cv=yok); unvan yalnız sözlükten çevrilir (data-cv=sozluk)
  const ic=el(doc,'div','rk-dn-ic');ic.appendChild(el(doc,'div','rk-dn-e','Danışman'));
  const ad=el(doc,'div','rk-dn-ad',d.ad);ad.setAttribute('data-cv','yok');ic.appendChild(ad);
  if(d.unvan||d.firma){const u=el(doc,'div','rk-dn-un');
   if(d.unvan){const s=el(doc,'span','',d.unvan);s.setAttribute('data-cv','sozluk');u.appendChild(s)}
   if(d.firma){const s=el(doc,'span','',(d.unvan?' · ':'')+d.firma);s.setAttribute('data-cv','yok');u.appendChild(s)}
   ic.appendChild(u)}
  kart.appendChild(ic);
  const il=el(doc,'div','rk-dn-il');
  for(const v of [d.telefon,d.eposta,d.web])if(v){const s=el(doc,'div','',v);s.setAttribute('data-cv','yok');il.appendChild(s)}
  if(d.yetkiNo){const y=el(doc,'div','rk-dn-y');y.appendChild(el(doc,'span','','Taşınmaz ticareti yetki belgesi no'));const n=el(doc,'span','',': '+d.yetkiNo);n.setAttribute('data-cv','yok');y.appendChild(n);il.appendChild(y)}
  if(il.children.length)kart.appendChild(il);
  const not=kapak.querySelector('.kp-not');
  if(not)kapak.insertBefore(kart,not);else kapak.appendChild(kart);
  kapak.classList.add('rk-dnv');
 }
 const tf=doc.querySelector('table.sayfa>tfoot'),hucre=tf&&tf.querySelector('td');
 if(hucre&&!hucre.querySelector('.rk-dn-alt')){
  const satir=el(doc,'div','rk-dn-alt','Danışman: '+[d.ad,d.firma,d.telefon,d.eposta].filter(Boolean).join(' · '));
  hucre.insertBefore(satir,hucre.firstChild);
  if(pdf)tf.classList.add('rk-dnf');
 }
 stilEkle(doc,'danisman',CSS_DANISMAN+(pdf?CSS_DANISMAN_PDF:''));
}
A.raporSon('danisman',async(html,p,sec)=>{
 const id=Number(sec.danismanId);if(!(id>0)||!A.sunucu)return null;
 let d=null;try{d=(await danismanlar()).find(x=>x.id===id)||(await danismanlar(true)).find(x=>x.id===id)}catch(e){}
 if(!d){uyar('Seçilen danışman bulunamadı; kart eklenmedi.');return null}
 let foto=null;if(d.foto){try{foto=await fotoVeri(id)}catch(e){}}
 const b=ac(html);danismanEkle(b.doc,d,foto,sec.cikti==='pdf');pdfDuzeni(b.doc,sec);
 return b.yaz();
},40,25000);

// ------------------------------------------------------------------ 3) ek belgeler (sıra 60)
const belgeler=async yenile=>{if(!st.belgeler||yenile)st.belgeler=(await j('rapor-ek/belge')).items||[];return st.belgeler};
let pdfjsP=null;
const pdfjs=()=>pdfjsP||(pdfjsP=import('./lib/pdfjs/pdf.min.mjs').then(m=>{m.GlobalWorkerOptions.workerSrc=new URL('lib/pdfjs/pdf.worker.min.mjs',location.href).href;return m}).catch(e=>{pdfjsP=null;throw e}));
// PDF belgesini açar. Belge başkasının yüklediği bir dosya olabilir: betik değerlendirme ve XFA kapalıdır.
const pdfAc=async veri=>(await pdfjs()).getDocument({data:veri,isEvalSupported:false,enableXfa:false,disableAutoFetch:true,disableStream:true}).promise;
async function pdfSayfaGorsel(belge,no,genislik,kalite){
 const sayfa=await belge.getPage(no),v0=sayfa.getViewport({scale:1}),v=sayfa.getViewport({scale:Math.min(genislik/v0.width,genislik*1.5/v0.height,4)});
 const c=document.createElement('canvas');c.width=Math.round(v.width);c.height=Math.round(v.height);
 const cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height);
 await sayfa.render({canvasContext:cx,viewport:v}).promise;sayfa.cleanup();
 const d=c.toDataURL('image/jpeg',kalite);c.width=c.height=0;return d;
}
const CSS_EK='.rk-ek-s{display:block;max-width:100%;max-height:224mm;margin:0 auto;border:1px solid #d5dfdc;break-inside:avoid}.rk-ek-d{break-before:page;padding-top:3mm}.rk-ek-b{font-size:10px;color:#566360;margin:0 0 2mm}';
A.raporSon('ekler',async(html,p,sec)=>{
 const idler=[...new Set((Array.isArray(sec.ekler)?sec.ekler:[]).map(Number).filter(n=>Number.isInteger(n)&&n>0))];
 if(!idler.length||!A.sunucu)return null;
 let liste=[];try{liste=await belgeler()}catch(e){uyar('Ek belgeler alınamadı: '+e.message);return null}
 const secilen=idler.map(id=>liste.find(x=>x.id===id)).filter(Boolean);
 if(secilen.length>EK_ADET)uyar('En çok '+EK_ADET+' belge eklenebilir; sonraki '+(secilen.length-EK_ADET)+' belge eklenmedi.');
 if(!secilen.length)return null;
 const b=ac(html),doc=b.doc,td=doc.querySelector('table.sayfa>tbody>tr>td');if(!td)return null;
 let kalan=HTML_BUTCE-html.length,no=0,doldu=false;
 // bütçeye sığmayan sayfa bir kez daha küçük ve düşük kaliteyle denenir
 const sigdir=async uret=>{let v=await uret(EK_GENISLIK,EK_KALITE);if(v.length>kalan)v=await uret(1000,.55);return v.length>kalan?null:v};
 for(const [i,bg] of secilen.slice(0,EK_ADET).entries()){
  if(doldu){uyar('«'+bg.ad+'» eklenmedi: ek belge bütçesi (rapor en çok 18 MB) doldu.');continue}
  ilerle('Ekler hazırlanıyor ('+(i+1)+'/'+Math.min(secilen.length,EK_ADET)+'): '+bg.ad);
  const sayfalar=[];let toplam=1,kesinti='';
  try{
   const r=await fetch('api/rapor-ek/belge/'+bg.id+'/dosya',{credentials:'same-origin'});if(!r.ok)throw Error('HTTP '+r.status);
   if(bg.icerik==='application/pdf'){
    const belge=await pdfAc(new Uint8Array(await r.arrayBuffer()));
    try{
     toplam=belge.numPages;
     for(let s=1;s<=Math.min(toplam,SAYFA_SINIR);s++){
      const v=await sigdir((g,q)=>pdfSayfaGorsel(belge,s,g,q));
      if(!v){doldu=true;break}
      sayfalar.push(v);kalan-=v.length;
     }
    }finally{belge.destroy&&belge.destroy()}
    if(sayfalar.length<toplam)kesinti=doldu?'bütçe':'sayfa';
   }else{
    const blob=await r.blob(),v=await sigdir((g,q)=>kucult(blob,g,q,g*1.5));
    if(v){sayfalar.push(v);kalan-=v.length}else doldu=true;
   }
  }catch(e){uyar('«'+bg.ad+'» rapora eklenemedi: '+(e&&e.message||e));continue}
  if(!sayfalar.length){uyar('«'+bg.ad+'» eklenmedi: ek belge bütçesi (rapor en çok 18 MB) doldu.');continue}
  if(kesinti)uyar('«'+bg.ad+'»: '+toplam+' sayfanın ilk '+sayfalar.length+' sayfası eklendi ('+(kesinti==='sayfa'?'belge başına en çok '+SAYFA_SINIR+' sayfa':'ek belge bütçesi doldu')+').');
  no++;
  const bolum=el(doc,'section','bolum yeni-sayfa rk-ek');bolum.setAttribute('data-b','belge-'+bg.id);
  bolum.appendChild(el(doc,'h2','','Ek '+no+' — '+bg.ad));
  bolum.appendChild(el(doc,'p','kaynak','Belge türü: '+(BELGE_TUR[bg.tur]||BELGE_TUR.diger)+' · Bu belge raporu hazırlayan tarafından eklenmiştir; içeriği XRE tarafından doğrulanmamıştır.'+
   (kesinti?' · Bu belgenin '+toplam+' sayfasından ilk '+sayfalar.length+' sayfası eklenmiştir.':'')));
  sayfalar.forEach((v,s)=>{
   const im=el(doc,'img','rk-ek-s');im.setAttribute('src',b.tut(v));im.setAttribute('alt','');
   if(!s){bolum.appendChild(im);return}
   const d=el(doc,'div','rk-ek-d');d.appendChild(el(doc,'div','rk-ek-b','Ek '+no+' — '+bg.ad+' (sayfa '+(s+1)+' / '+sayfalar.length+')'));d.appendChild(im);bolum.appendChild(d);
  });
  const son=td.querySelector(':scope > [data-b="kaynaklar"]');
  // ekler kaynak satırından sonra gelir: rapor metni biter, belgeler ayrı sayfalarda başlar
  td.appendChild(bolum);if(son&&son.nextSibling!==bolum){/* kaynak satırı yerinde kalır */}
 }
 if(!no)return null;
 stilEkle(doc,'ekler',CSS_EK);pdfDuzeni(doc,sec);
 return b.yaz();
},60,240000);

// ------------------------------------------------------------------ 4) dil (sıra 90)
// Sayı / birim / adres gibi çevrilecek sözcük içermeyen metin mi?
const notr=t=>{
 if(/^(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}(?:[/?#]\S*)?$/i.test(t))return true;
 const k=t.replace(/TL\/m²|km²|m²|km|TL/g,'').replace(/(^|[\s\d(])m(?=$|[\s).,;])/g,'$1').replace(/\bM(?=\d)/g,'');
 return !/\p{L}/u.test(k);
};
const SIMGE=/^((?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}][\uFE0F\u200D]*)+|[•✓▲▼■])\s*/u;
// Sözlük çevirmeni: tam eşleşme → kalıp → (çevrilecek sözcük yoksa) aynen. Bulunamazsa null.
function cevirici(D,dil){
 const ix=D.sira.indexOf(dil),S=D.sozluk,K=D.kalip;
 const doldur=(v,m,c)=>typeof v==='function'?v(m,c):v.replace(/\{(\d)(c?)\}/g,(_,n,cc)=>m[+n]==null?'':cc?c(m[+n]):m[+n]);
 const tam=(t,bolum)=>{
  const a=bolum?'@'+bolum.replace(/-.*$/,'')+'|'+t:null;
  const v=a&&Object.hasOwn(S,a)?S[a]:Object.hasOwn(S,t)?S[t]:null;
  if(v)return v[ix];
  for(const k of K){const m=k[0].exec(t);if(m)return doldur(k[1][ix],m,x=>{const y=tam(x,bolum);return y==null?x:y})}
  return notr(t)?t:null;
 };
 return (t,bolum)=>{const s=SIMGE.exec(t);if(!s||s[0].length===t.length)return tam(t,bolum);const c=tam(t.slice(s[0].length),bolum);return c==null?null:s[0]+c};
}
// Özel ad taşıyan yerler: sözlük uygulanır ama kalan metin makine çevirisine GÖNDERİLMEZ (yer adı, ada/parsel, pafta…).
const ISIM_SATIR=new Set(['Ada / Parsel','Mevkii','Pafta','Merkez koordinat']);
const KISIT_BAS=new Set(['Sit / koruma','Orman','Kıyı','Dere / taşkın','Enerji hattı','Demiryolu / raylı','Havalimanı','Askerî alan','Tarihî yapı','Mezarlık','Sanayi','Diri fay','Eğim']);
function bolge(n){
 const e=n.parentElement,b=e.closest('[data-b]'),bolum=b?b.getAttribute('data-b'):'';
 let mt=true;
 if(e.closest('[data-cv="sozluk"],h1,title,.ust,.alt,.kp-yer,.no'))mt=false;
 else if(/^(konum|koordinat|gorsel|uydu-yil|kaynaklar)$/.test(bolum)||bolum.startsWith('belge-'))mt=false;
 else if(bolum==='tapu'){const tr=e.closest('tr');if(tr&&tr.cells[0]&&ISIM_SATIR.has(tr.cells[0].textContent.trim()))mt=false}
 else if(bolum==='deprem'){const td=e.closest('td');if(td&&td.cellIndex===4&&td.closest('table.liste-t'))mt=false}
 else if(bolum==='cevre'){if(/^(mesafe|proje)$/.test(b.getAttribute('data-alt')||''))mt=false}
 else if(bolum==='kontrol'){const ka=e.closest('.kk-a'),kb=ka&&ka.parentElement.querySelector('.kk-b');if(kb&&KISIT_BAS.has(kb.textContent.trim()))mt=false}
 else if(bolum==='ai'){if(e.closest('td small'))mt=false}
 return {bolum,mt};
}
// Kişisel veri olabilecek metin (e-posta, telefon / kimlik numarası) yapay zekâ servisine gönderilmez.
const kisisel=t=>/[\w.+-]+@[\w-]+\.[\w.-]+/.test(t)||/(?:\+?90[\s.-]?|0)?\(?[2-5]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/.test(t);
const SATIR_ICI=/^(B|STRONG|I|EM)$/;
// Kalın yazıyla bölünmüş bir cümle parça parça çevrilirse bozulur: yalnız metin ve <b>/<i> içeren üst öğe bütün alınır.
function satirIciBlok(n){
 let E=n.parentElement;if(E&&SATIR_ICI.test(E.tagName))E=E.parentElement;
 if(!E)return null;
 let metinli=0;
 for(const c of E.childNodes){
  if(c.nodeType===3){if(c.nodeValue.trim())metinli++;continue}
  if(c.nodeType!==1||!SATIR_ICI.test(c.tagName)||c.children.length||c.attributes.length)return null;
  if(c.textContent.trim())metinli++;
 }
 return metinli>1?E:null;
}
async function makineCevir(dil,birim){
 const T=[...birim.keys()];
 if(!T.length)return {istenen:0,gelen:0,kullanilabilir:true};
 // istek gövdesi 100 KB sınırının altında kalmalı: istek başına en çok 40 metin / 12.000 karakter
 const gruplar=[];let g=[],boy=0;
 for(const t of T){if(g.length&&(g.length>=40||boy+t.length>12000)){gruplar.push(g);g=[];boy=0}g.push(t);boy+=t.length}
 if(g.length)gruplar.push(g);
 let gelen=0,kullanilabilir=true,sira=0,biten=0;const bitis=Date.now()+170000;
 const isci=async()=>{
  while(sira<gruplar.length&&kullanilabilir&&Date.now()<bitis){
   const G=gruplar[sira++];
   try{
    const r=await j('rapor/cevir',{method:'POST',body:JSON.stringify({dil,metinler:G})});
    if(r.available===false)kullanilabilir=false;
    (r.ceviriler||[]).forEach((c,x)=>{if(typeof c==='string'&&c&&birim.has(G[x])){gelen++;birim.get(G[x]).forEach(f=>f(c))}});
   }catch(e){console.warn('[rapor çeviri]',e.message)}
   ilerle('Makine çevirisi: '+(++biten)+'/'+gruplar.length+' grup');
  }
 };
 await Promise.all([isci(),isci()]);
 return {istenen:T.length,gelen,kullanilabilir};
}
const KIRIL='U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116',KIRIL_EK='U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F';
const ARAP='U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC';
// Rapor yazı tipi Manrope'ta Kiril ve Arap harfi yok. Eksik harfler aynı aile adına (Manrope) bağlanan ek dosyalardan
// gelir; böylece rapor CSS'indeki bütün "font: … Manrope" kuralları değişmeden çalışır. Arapça için Noto Sans Arabic.
function yaziTipi(dil){
 const u=APP()+'lib/fonts/';
 if(dil==='ru')return '@font-face{font-family:Manrope;font-weight:200 800;src:url('+u+'manrope-cyrillic-ext-wght-normal.woff2) format("woff2");unicode-range:'+KIRIL_EK+'}'+
  '@font-face{font-family:Manrope;font-weight:200 800;src:url('+u+'manrope-cyrillic-wght-normal.woff2) format("woff2");unicode-range:'+KIRIL+'}';
 if(dil==='ar')return '@font-face{font-family:Manrope;font-weight:100 900;src:url('+u+'noto-sans-arabic-arabic-wght-normal.woff2) format("woff2");unicode-range:'+ARAP+'}';
 return '';
}
// Sağdan sola düzen. unicode-bidi:plaintext: her satırın yönünü kendi ilk harfi belirler; yalnız sayı / Latin harf
// içeren hücreler (513,08 m², koordinat, ada/parsel) kendi sırasıyla kalır, Arapça cümleler sağdan akar.
// Harf aralığı Arap harflerinin birleşmesini bozduğu için sıfırlanır.
const CSS_RTL='html[dir=rtl] body{text-align:right;line-height:1.65}html[dir=rtl] body *{unicode-bidi:plaintext;letter-spacing:0!important}html[dir=rtl] svg,html[dir=rtl] svg *{direction:ltr;unicode-bidi:normal}'+
 'html[dir=rtl] td,html[dir=rtl] th{text-align:right}html[dir=rtl] table.c4 th,html[dir=rtl] table.c4 td{text-align:left}html[dir=rtl] table.c4 td:first-child,html[dir=rtl] table.c4 th:first-child{text-align:right}'+
 'html[dir=rtl] [style*="text-align:left"]{text-align:right!important}html[dir=rtl] [style*="text-align:right"]{text-align:left!important}'+
 'html[dir=rtl] h2{border-left:0;border-right:5px solid #5f633a;border-radius:8px 0 0 8px}html[dir=rtl] .karar{border-left:1px solid #dfe8e5;border-right:6px solid var(--kr)}'+
 'html[dir=rtl] .kp-tarih{text-align:left}html[dir=rtl] figcaption,html[dir=rtl] .kp-alt{text-align:center}html[dir=rtl] .lj{margin:0 8px 0 3px}html[dir=rtl] .sw ul{padding-left:0;padding-right:4.5mm}'+
 'html[dir=rtl] .ust-logo{margin-right:0;margin-left:6px}html[dir=rtl] .no{right:auto;left:14px}'+
 'html[dir=rtl] .rk-dn{border-left:1px solid #e1e8e6;border-right:5px solid #5f633a}html[dir=rtl] .rk-dn-il{text-align:left}html[dir=rtl] .kr-puan b,html[dir=rtl] .kr-puan small{text-align:center}';
A.raporSon('dil',async(html,p,sec)=>{
 const dil=sec.dil;if(!dil||dil==='tr'||!DILLER.some(d=>d[0]===dil))return null;
 ilerle('Çeviri: sözlük yükleniyor…');
 const D=await dilYukle();
 if(!D||!D.sira.includes(dil)){uyar('Çeviri sözlüğü yüklenemedi; rapor Türkçe hazırlandı.');return null}
 const b=ac(html),doc=b.doc;bolumle(doc);
 const cv=cevirici(D,dil);
 // 0) metin düğümleri ve bağlamları (etiketler henüz Türkçeyken)
 const K0=[],w=doc.createTreeWalker(doc.documentElement,NodeFilter.SHOW_TEXT);
 for(let n=w.nextNode();n;n=w.nextNode()){
  if(!n.nodeValue.trim())continue;const e=n.parentElement;
  if(!e||e.closest('style,script,svg,[data-cv="yok"]'))continue;
  K0.push(Object.assign({n},bolge(n)));
 }
 // 1) sözlük: önce düğümün tamamı, olmazsa " · " ile ayrılmış parçaları (ön biçimli metinde satırları)
 for(const k of K0){
  const satirli=!!k.n.parentElement.closest('[style*="pre-wrap"]'),ham=satirli?k.n.nodeValue:k.n.nodeValue.replace(/\s+/g,' '),govde=ham.replace(/\s+/g,' ').trim();
  const butun=satirli?null:cv(govde,k.bolum);
  k.ayr=satirli?'\n':' · ';
  k.P=butun!=null?[{h:ham,c:ham.replace(ham.trim(),()=>butun)}]:ham.split(k.ayr).map(h=>{
   const t=h.replace(/\s+/g,' ').trim();if(!t)return {h,c:h};
   const c=cv(t,k.bolum);return {h,t,c:c==null?null:h.replace(h.trim(),()=>c)}});
 }
 // 2) kalanlar: makine çevirisi birimleri (aynı metin tek kez gönderilir)
 const kayit=new Map(K0.map(k=>[k.n,k])),birim=new Map(),bloklar=new Set();
 const ekle=(t,uygula)=>{if(!birim.has(t))birim.set(t,[]);birim.get(t).push(uygula)};
 const uygun=t=>/\p{L}{2,}/u.test(t)&&t.length<=2000&&!kisisel(t);
 let kalanSabit=0;
 for(const k of K0){
  if(!k.P.some(x=>x.c==null))continue;
  if(!k.mt){k.P.forEach(x=>{if(x.c==null)x.c=x.h});continue}
  const E=satirIciBlok(k.n);
  if(E){
   if(bloklar.has(E))continue;
   const dugumler=[...E.childNodes].flatMap(c=>c.nodeType===3?[c]:[...c.childNodes]).filter(c=>c.nodeType===3&&c.nodeValue.trim());
   // blok ancak içindeki hiçbir parça sözlükten çevrilmediyse bütün gönderilir
   if(dugumler.every(d=>{const r=kayit.get(d);return r&&r.mt&&r.P.length===1&&r.P[0].c==null})){
    bloklar.add(E);
    const t=[...E.childNodes].map(c=>c.nodeType===3?c.nodeValue:/^(B|STRONG)$/.test(c.tagName)?'**'+c.textContent+'**':c.textContent).join('').replace(/\s+/g,' ').trim();
    dugumler.forEach(d=>{kayit.get(d).blok=true});
    if(uygun(t))ekle(t,c=>{
     const P=c.split('**');E.textContent='';
     if(P.length%2===0){E.textContent=c.replace(/\*\*/g,'');return}
     P.forEach((x,i)=>{if(!x)return;E.appendChild(i%2?el(doc,'b','',x):doc.createTextNode(x))});
    });
    continue;
   }
  }
  for(const x of k.P)if(x.c==null){if(uygun(x.t))ekle(x.t,c=>{x.c=x.h.replace(x.h.trim(),()=>c)});else kalanSabit++}
 }
 ilerle(birim.size?'Çeviri: sözlük uygulandı; '+birim.size+' serbest metin makine çevirisinde…':'Çeviri: sözlük uygulandı.');
 const mt=A.sunucu?await makineCevir(dil,birim):{istenen:birim.size,gelen:0,kullanilabilir:false};
 // 3) düğümlere yaz (çevrilemeyen parça Türkçe kalır)
 for(const k of K0){if(k.blok||!k.n.isConnected)continue;const y=k.P.map(x=>x.c==null?x.h:x.c).join(k.ayr);if(y!==k.n.nodeValue)k.n.nodeValue=y}
 // 4) dil, yön, yazı tipi, notlar
 const sb=D.sabit[dil],kok=doc.documentElement;
 kok.setAttribute('lang',dil);if(dil==='ar')kok.setAttribute('dir','rtl');
 stilEkle(doc,'dil',yaziTipi(dil)+(dil==='ar'?CSS_RTL:'')+'.rk-cn{margin-top:1mm}');
 // sunucu PDF altlığını Chromium yazar ve metni sabittir; birleştirme yapılırsa pdf.mjs bu iki değeri okuyabilir
 for(const [ad,deger] of [['xre-altlik',sb.altlik],['xre-sayfa',sb.sayfa]]){const m=doc.createElement('meta');m.setAttribute('name',ad);m.setAttribute('content',deger);doc.head.appendChild(m)}
 const eksik=mt.istenen-mt.gelen;
 const durumNotu=!mt.istenen?'':!mt.kullanilabilir&&!mt.gelen?sb.ceviriYok:eksik>0?(mt.gelen?sb.ceviriKismi:sb.ceviriYok):sb.ceviriNotu;
 const kn=doc.querySelector('.kapak .kp-not');
 if(kn){let son=kn;for(const m of [sb.sayiNotu,durumNotu])if(m){const d=el(doc,'div','kp-not rk-cn',m);d.setAttribute('data-cv','yok');son.parentNode.insertBefore(d,son.nextSibling);son=d}}
 if(mt.istenen&&eksik>0)uyar(!mt.kullanilabilir?'Makine çevirisi kullanılamadı (sunucuda yapay zekâ anahtarı yok ya da günlük sınır doldu): '+eksik+' serbest metin Türkçe kaldı; kapakta belirtildi.':eksik+' serbest metin çevrilemedi ve Türkçe kaldı; kapakta belirtildi.');
 pdfDuzeni(doc,sec);
 return b.yaz();
},90,240000);

// ------------------------------------------------------------------ seçenek penceresi
const CSS_PENCERE='#rkM .ik{width:min(96vw,640px)}#rkM fieldset{border:0;margin:0 0 16px;padding:0;min-width:0}'+
 '#rkM legend{padding:0;margin-bottom:7px;font:700 11px var(--yazi);letter-spacing:.09em;text-transform:uppercase;color:var(--x-soluk)}'+
 '#rkM .rk-sec{display:flex;flex-wrap:wrap;gap:6px}#rkM .rk-sec label{position:relative;cursor:pointer}#rkM .rk-sec input{position:absolute;inset:0;margin:0;opacity:0;cursor:pointer}'+
 '#rkM .rk-sec span{display:block;padding:7px 14px;border:1px solid var(--x-ince2);border-radius:var(--x-r-sm);background:#fff;font-weight:600;font-size:13.5px;color:var(--x-metin)}'+
 '#rkM .rk-sec input:checked+span{border-color:var(--x-zeytin);background:var(--x-yikama);color:var(--x-zeytin-koyu)}#rkM .rk-sec input:focus-visible+span{box-shadow:var(--x-odak)}'+
 '#rkM .rk-k{display:flex;gap:10px;align-items:flex-start;padding:9px 12px;margin-bottom:6px;border:1px solid var(--x-ince);border-radius:var(--x-r-md);background:#fff;cursor:pointer}'+
 '#rkM .rk-k:has(input:checked){border-color:var(--x-zeytin);background:#fafbf6}#rkM .rk-k input{margin-top:3px;flex:none}#rkM .rk-k b{display:block;color:var(--x-baslik);font-size:13.5px}'+
 '#rkM .rk-k small{display:block;color:var(--x-soluk);font-size:12px;line-height:1.45}'+
 '#rkM .rk-sat{display:flex;gap:8px;align-items:center;flex-wrap:wrap}#rkM .rk-sat select{flex:1;min-width:190px}#rkM .dgm{flex:none}'+
 '#rkM .rk-liste{list-style:none;margin:0 0 8px;padding:0;border:1px solid var(--x-ince);border-radius:var(--x-r-md);background:#fff;overflow:hidden}'+
 '#rkM .rk-liste li{display:flex;align-items:center;gap:10px;padding:8px 10px;border-bottom:1px solid #eff1ea}#rkM .rk-liste li:last-child{border-bottom:0}'+
 '#rkM .rk-liste label{display:flex;gap:9px;align-items:flex-start;flex:1;min-width:0;cursor:pointer}#rkM .rk-liste input[type=checkbox]{margin-top:3px;flex:none}'+
 '#rkM .rk-liste b{display:block;font-weight:600;color:var(--x-baslik);overflow-wrap:anywhere}#rkM .rk-liste small{display:block;color:var(--x-soluk);font-size:12px}'+
 '#rkM .rk-liste .rk-kes{color:#8a5a00}#rkM .rk-liste a{font-size:12.5px;flex:none}#rkM .rk-ld{display:flex;gap:6px;flex:none}'+
 '#rkM .rk-bos{padding:10px 12px;color:var(--x-soluk);font-size:12.5px}'+
 '#rkM .rk-foto{width:40px;height:40px;border-radius:8px;object-fit:cover;flex:none;background:var(--x-yikama);border:1px solid var(--x-ince)}'+
 '#rkM .rk-ic{flex:1;min-width:0}#rkM .rk-form{border:1px solid var(--x-ince);border-radius:var(--x-r-md);background:#fff;padding:4px 12px 12px;margin-top:10px}'+
 '#rkM .rk-form input[type=text],#rkM .rk-form input[type=email],#rkM .rk-form input[type=tel],#rkM .rk-yukle input[type=text],#rkM select{width:100%;box-sizing:border-box}'+
 '#rkM .rk-form h3{margin:10px 0 0;font:700 14px var(--yazi);color:var(--x-baslik)}#rkM .rk-fs{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:6px}'+
 '#rkM .rk-yukle{border-top:1px solid #eff1ea;margin-top:8px;padding-top:2px}#rkM .rk-hata{color:var(--hata)}'+
 '#rkM footer{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 22px 14px;border-top:1px solid #eff1ea}#rkM footer .rk-durum{flex:1;min-width:180px;margin:0;font-size:12.5px;color:var(--x-soluk)}'+
 '#rkM footer ul{margin:4px 0 0;padding-left:16px}#rkM .rk-dg{display:flex;gap:8px;flex:none}#rkM [hidden]{display:none!important}'+
 '@media(max-width:560px){#rkM{padding:0}#rkM .ik{width:100%;height:100%;max-height:none;border-radius:0}#rkM .sat{flex-direction:column;gap:0}#rkM footer{padding:10px 14px}#rkM .rk-dg{width:100%}#rkM .rk-dg .dgm{flex:1}#rkM .rk-liste li{flex-wrap:wrap}}';

function pencereKur(){
 let m=$('rkM');if(m)return m;
 const s=document.createElement('style');s.textContent=CSS_PENCERE;document.head.appendChild(s);
 m=document.createElement('div');m.id='rkM';m.className='modalA';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.setAttribute('aria-labelledby','rk_bas');
 m.innerHTML='<div class=ik><header><h2 id=rk_bas>Rapor seçenekleri</h2><button type=button id=rk_kapat title="Kapat" aria-label="Kapat">×</button></header>'+
  '<div class=gov id=rk_gov></div><footer><div class=rk-durum id=rk_durum role=status aria-live=polite></div>'+
  '<div class=rk-dg id=rk_dg><button type=button class="dgm ikinci" id=rk_onizle>Önizle</button><button type=button class=dgm id=rk_pdf>PDF indir</button></div></footer></div>';
 document.body.appendChild(m);
 return m;
}

A.raporPencere=(p,o)=>{
 if(!p)return;o=o||{};
 const m=pencereKur(),gov=$('rk_gov'),durum=$('rk_durum'),bPdf=$('rk_pdf'),bOn=$('rk_onizle');
 const acan=o.dugme&&o.dugme.focus?o.dugme:document.activeElement;
 const sec=secenekOku();
 let mesgul=false,gorunum='secenek';
 const durumYaz=(metin,hata)=>{durum.textContent=metin||'';durum.classList.toggle('rk-hata',!!hata)};
 const kapat=()=>{m.style.display='none';document.removeEventListener('keydown',tus,true);document.removeEventListener('focusin',odakTut,true);st.ilerle=null;
  if(acan&&acan.isConnected)try{acan.focus()}catch(e){}};
 // klavye: Esc kapatır, Tab pencerenin içinde döner
 const odaklanabilir=()=>[...m.querySelectorAll('button,a[href],input,select,textarea')].filter(x=>!x.disabled&&x.type!=='hidden'&&x.offsetParent!==null);
 function tus(e){
  if(m.style.display==='none')return;
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(gorunum==='danisman')secenekGorunumu();else kapat();return}
  if(e.key!=='Tab')return;
  const F=odaklanabilir();if(!F.length)return;
  const ilk=F[0],son=F[F.length-1],a=document.activeElement;
  if(e.shiftKey&&(a===ilk||!m.contains(a))){e.preventDefault();son.focus()}
  else if(!e.shiftKey&&(a===son||!m.contains(a))){e.preventDefault();ilk.focus()}
 }
 function odakTut(e){if(m.style.display!=='none'&&!m.contains(e.target)){const F=odaklanabilir();if(F[0])F[0].focus()}}

 // ---------- seçenek görünümü ----------
 function secenekGorunumu(odak){
  gorunum='secenek';$('rk_bas').textContent='Rapor seçenekleri · '+(p.baslik||'');$('rk_dg').hidden=false;
  const sunucu=!!A.sunucu,sd=st.sunucuDurum;
  gov.innerHTML=
   '<fieldset><legend>Dil</legend><div class=rk-sec>'+DILLER.map(([k,ad])=>'<label><input type=radio name=rk_dil value='+k+(sec.dil===k?' checked':'')+'><span lang='+k+'>'+esc(ad)+'</span></label>').join('')+'</div><div class=not id=rk_dil_not></div></fieldset>'+
   '<fieldset><legend>Kapsam</legend>'+BOYUTLAR.map(([k,ad,acik])=>'<label class=rk-k><input type=radio name=rk_boyut value='+k+(sec.boyut===k?' checked':'')+'><span><b>'+esc(ad)+'</b><small>'+esc(acik)+'</small></span></label>').join('')+'</fieldset>'+
   (sunucu?'<fieldset><legend>Danışman</legend><div class=rk-sat><select id=rk_danisman aria-label="Rapora eklenecek danışman"><option value=0>Danışman eklenmesin</option></select><button type=button class="dgm kucuk ikinci" id=rk_dyonet>Danışmanları yönet</button></div>'+
    '<div class=not>Seçilen danışmanın kartı kapağa, adı sayfa altlığına eklenir.</div></fieldset>'+
    '<fieldset><legend>Ekler</legend><div id=rk_ekler><div class=rk-bos>Belgeler yükleniyor…</div></div>'+
    '<div class=rk-yukle><div class=sat><div><label class=e for=rk_bad>Belge adı</label><input type=text id=rk_bad maxlength=160 placeholder="Boşsa dosya adı kullanılır"></div>'+
    '<div><label class=e for=rk_btur>Tür</label><select id=rk_btur>'+Object.entries(BELGE_TUR).map(([k,v])=>'<option value='+k+'>'+esc(v)+'</option>').join('')+'</select></div></div>'+
    '<div class=rk-fs><button type=button class="dgm kucuk ikinci" id=rk_bsec>Belge seç ve yükle</button><input type=file id=rk_bdosya accept="application/pdf,image/jpeg,image/png,image/webp" hidden>'+
    '<span class=not>PDF, JPG ya da PNG; en çok '+boyutYaz(sd&&sd.sinir?sd.sinir.belge:6291456)+'. PDF sayfaları rapora görsel olarak eklenir (belge başına en çok '+SAYFA_SINIR+' sayfa).</span></div></div></fieldset>'
   :'<div class=uyari-k>Sunucu bağlantısı yok: danışman kartı, ek belgeler ve makine çevirisi kullanılamaz. Dil ve kapsam seçenekleri çalışır.</div>');
  gov.querySelectorAll('input[name=rk_dil]').forEach(r=>r.onchange=()=>{sec.dil=r.value;dilNotu()});
  gov.querySelectorAll('input[name=rk_boyut]').forEach(r=>r.onchange=()=>{sec.boyut=r.value});
  dilNotu();
  if(sunucu){
   $('rk_dyonet').onclick=()=>danismanGorunumu();
   $('rk_danisman').onchange=e=>{sec.danismanId=+e.target.value||0};
   $('rk_bsec').onclick=()=>$('rk_bdosya').click();
   $('rk_bdosya').onchange=belgeYukle;
   danismanSecenekleri();belgeListesi();
  }
  pdfNotu();
  (odak&&$(odak)||(o.tur==='onizle'?bOn:bPdf)).focus();
 }
 function dilNotu(){
  const k=$('rk_dil_not');if(!k)return;
  if(sec.dil==='tr'){k.textContent='';return}
  const sd=st.sunucuDurum;
  k.textContent='Sabit başlık ve etiketler sözlükten çevrilir; sayılar olduğu gibi kalır (ondalık virgül, binlik nokta). '+
   (!A.sunucu||(sd&&!sd.ceviri)?'Makine çevirisi kapalı (sunucuda yapay zekâ anahtarı yok): yapay zekâ değerlendirmesi, notlar ve plan notları Türkçe kalır ve kapakta belirtilir.'
    :'Yapay zekâ değerlendirmesi, notlar ve plan notları makine çevirisi için yapay zekâ servisine gönderilir (danışman bilgisi, telefon ve e-posta içeren metinler gönderilmez). Türkçe asıl metin esastır.');
 }
 function pdfNotu(){
  if(mesgul)return;
  if(st.pdfVar===false)durumYaz('Sunucuda PDF motoru yok: “PDF indir” önizlemeyi açar; oradan yazdırıp PDF kaydedebilirsiniz.');
  else if(!durum.querySelector('ul'))durumYaz('');
 }
 async function danismanSecenekleri(){
  const s=$('rk_danisman');if(!s)return;
  try{
   const L=await danismanlar();if(!s.isConnected)return;
   if(sec.danismanId&&!L.some(d=>d.id===sec.danismanId))sec.danismanId=0;
   s.innerHTML='<option value=0>Danışman eklenmesin</option>'+L.map(d=>'<option value='+d.id+(d.id===sec.danismanId?' selected':'')+'>'+esc(d.ad+(d.firma?' — '+d.firma:''))+'</option>').join('');
  }catch(e){if(s.isConnected)durumYaz('Danışman listesi alınamadı: '+e.message,true)}
 }
 const belgeAlt=b=>[BELGE_TUR[b.tur]||BELGE_TUR.diger,b.icerik==='application/pdf'?'PDF'+(b.sayfa?' · '+b.sayfa+' sayfa':''):'görsel',boyutYaz(b.boyut),b.olusturma?new Date(b.olusturma).toLocaleDateString('tr'):''].filter(Boolean).join(' · ');
 async function belgeListesi(yenile){
  const k=$('rk_ekler');if(!k)return;
  try{
   const L=await belgeler(yenile);if(!k.isConnected)return;
   sec.ekler=sec.ekler.filter(id=>L.some(b=>b.id===id));
   k.innerHTML=L.length?'<ul class=rk-liste>'+L.map(b=>'<li><label><input type=checkbox value='+b.id+(sec.ekler.includes(b.id)?' checked':'')+'><span class=rk-ic><b>'+esc(b.ad)+'</b><small>'+esc(belgeAlt(b))+'</small>'+
    (b.icerik==='application/pdf'&&b.sayfa>SAYFA_SINIR?'<small class=rk-kes>'+b.sayfa+' sayfanın yalnız ilk '+SAYFA_SINIR+' sayfası rapora eklenir.</small>':'')+'</span></label>'+
    '<a target=_blank rel=noopener href="api/rapor-ek/belge/'+b.id+'/dosya">Görüntüle</a><button type=button class="dgm kucuk ikinci" data-sil='+b.id+' aria-label="'+esc(b.ad)+' belgesini sil">Sil</button></li>').join('')+'</ul>'
    :'<div class=rk-bos>Yüklenmiş belge yok. Yetki belgesi, ruhsat ya da tapu fotokopisi yükleyip rapora ek yapabilirsiniz.</div>';
   k.querySelectorAll('input[type=checkbox]').forEach(c=>c.onchange=()=>{
    const id=+c.value;sec.ekler=sec.ekler.filter(x=>x!==id);
    if(c.checked){if(sec.ekler.length>=EK_ADET){c.checked=false;durumYaz('Bir rapora en çok '+EK_ADET+' belge eklenebilir.',true);return}sec.ekler.push(id)}
   });
   k.querySelectorAll('[data-sil]').forEach(d=>d.onclick=async()=>{
    const b=L.find(x=>x.id===+d.dataset.sil);if(!b||!confirm('«'+b.ad+'» belgesi sunucudan silinsin mi?'))return;
    try{await j('rapor-ek/belge/'+b.id,{method:'DELETE'});sec.ekler=sec.ekler.filter(x=>x!==b.id);await belgeListesi(true);durumYaz('Belge silindi.')}
    catch(e){durumYaz('Silinemedi: '+e.message,true)}
   });
  }catch(e){if(k.isConnected)k.innerHTML='<div class="rk-bos rk-hata">Belgeler alınamadı: '+esc(e.message)+'</div>'}
 }
 // Dosyanın gerçek türü ilk baytlardan belirlenir (uzantı yanlış olabilir); sunucu da aynı denetimi yapar.
 const sihirli=b=>b[0]===0xFF&&b[1]===0xD8&&b[2]===0xFF?'image/jpeg':b[0]===0x89&&b[1]===0x50&&b[2]===0x4E&&b[3]===0x47?'image/png':
  b[0]===0x52&&b[1]===0x49&&b[2]===0x46&&b[3]===0x46&&b[8]===0x57&&b[9]===0x45?'image/webp':b[0]===0x25&&b[1]===0x50&&b[2]===0x44&&b[3]===0x46?'application/pdf':null;
 async function belgeYukle(e){
  const f=e.target.files[0];e.target.value='';if(!f)return;
  const sinir=st.sunucuDurum&&st.sunucuDurum.sinir?st.sunucuDurum.sinir.belge:6291456;
  // JSON gövdesi 8 MB ile sınırlı; base64 dörtte bir büyütür
  if(f.size>Math.min(sinir,5.95*1048576)){durumYaz('Dosya çok büyük ('+boyutYaz(f.size)+'); en çok '+boyutYaz(sinir)+' yüklenebilir.',true);return}
  const dugme=$('rk_bsec');dugme.disabled=true;
  try{
   durumYaz('Belge okunuyor…');
   const bayt=new Uint8Array(await f.arrayBuffer()),tur=sihirli(bayt);
   if(!tur)throw Error('Yalnız PDF, JPG ya da PNG yüklenebilir.');
   let sayfa=null;
   if(tur==='application/pdf'){
    // sayfa sayısı burada sayılır (sunucu PDF açmaz); açılamayan PDF rapora da eklenemeyeceği için yüklenmez
    try{const belge=await pdfAc(bayt.slice());sayfa=belge.numPages;belge.destroy&&belge.destroy()}
    catch(x){throw Error('PDF açılamadı (şifreli ya da bozuk olabilir).')}
   }
   durumYaz('Belge yükleniyor…');
   const veri=await veriAdresi(new Blob([bayt],{type:tur}));
   const ad=($('rk_bad').value.trim()||f.name.replace(/\.[a-z0-9]{2,5}$/i,'')).slice(0,160)||'Belge';
   const b=await j('yukle/rapor-ek/belge',{method:'POST',body:JSON.stringify({ad,tur:$('rk_btur').value,veri,sayfa})});
   if(sec.ekler.length<EK_ADET)sec.ekler.push(b.id);
   if($('rk_bad'))$('rk_bad').value='';
   await belgeListesi(true);
   durumYaz('«'+b.ad+'» yüklendi'+(sayfa>SAYFA_SINIR?'; '+sayfa+' sayfanın ilk '+SAYFA_SINIR+' sayfası rapora eklenir.':'.'));
  }catch(x){durumYaz('Yüklenemedi: '+x.message,true)}
  finally{if(dugme.isConnected)dugme.disabled=false}
 }

 // ---------- danışman yönetimi ----------
 async function danismanGorunumu(duzenle){
  gorunum='danisman';$('rk_bas').textContent='Danışmanlar';$('rk_dg').hidden=true;durumYaz('');
  gov.innerHTML='<div class=rk-sat style="margin-bottom:10px"><button type=button class="dgm kucuk ikinci" id=rk_geri>‹ Rapor seçeneklerine dön</button><button type=button class="dgm kucuk" id=rk_dyeni>Yeni danışman</button></div><div id=rk_dliste><div class=rk-bos>Yükleniyor…</div></div><div id=rk_dform></div>';
  $('rk_geri').onclick=()=>secenekGorunumu('rk_dyonet');
  $('rk_dyeni').onclick=()=>form(null);
  let L=[];
  try{L=await danismanlar(true)}catch(e){if($('rk_dliste'))$('rk_dliste').innerHTML='<div class="rk-bos rk-hata">Liste alınamadı: '+esc(e.message)+'</div>';return}
  const k=$('rk_dliste');if(!k)return;
  k.innerHTML=L.length?'<ul class=rk-liste>'+L.map(d=>'<li>'+(d.foto?'<img class=rk-foto alt="" src="api/danisman/'+d.id+'/foto?t='+encodeURIComponent(d.guncelleme||'')+'">':'<span class=rk-foto></span>')+
   '<div class=rk-ic><b>'+esc(d.ad)+'</b><small>'+esc([d.unvan,d.firma].filter(Boolean).join(' · ')||'—')+'</small><small>'+esc([d.telefon,d.eposta,d.yetkiNo&&'Yetki belgesi no '+d.yetkiNo].filter(Boolean).join(' · '))+'</small></div>'+
   '<div class=rk-ld><button type=button class="dgm kucuk ikinci" data-duz='+d.id+'>Düzenle</button><button type=button class="dgm kucuk ikinci" data-sil='+d.id+' aria-label="'+esc(d.ad)+' kaydını sil">Sil</button></div></li>').join('')+'</ul>'
   :'<div class=rk-bos>Kayıtlı danışman yok. “Yeni danışman” ile ekleyin.</div>';
  k.querySelectorAll('[data-duz]').forEach(b=>b.onclick=()=>form(L.find(x=>x.id===+b.dataset.duz)));
  k.querySelectorAll('[data-sil]').forEach(b=>b.onclick=async()=>{
   const d=L.find(x=>x.id===+b.dataset.sil);if(!d||!confirm('«'+d.ad+'» danışman kaydı silinsin mi?'))return;
   try{await j('danisman/'+d.id,{method:'DELETE'});if(sec.danismanId===d.id)sec.danismanId=0;durumYaz('Danışman silindi.');danismanGorunumu()}
   catch(e){durumYaz('Silinemedi: '+e.message,true)}
  });
  if(duzenle!==undefined)form(duzenle);else if(!L.length)form(null);else $('rk_dyeni').focus();

  function form(d){
   const f=$('rk_dform');if(!f)return;const v=d||{};
   const alan=(id,ad,deger,tur,ek)=>'<div><label class=e for=rk_f_'+id+'>'+ad+'</label><input type='+(tur||'text')+' id=rk_f_'+id+' value="'+esc(deger||'')+'" '+(ek||'')+'></div>';
   f.innerHTML='<form class=rk-form novalidate><h3>'+(d?'Danışmanı düzenle':'Yeni danışman')+'</h3>'+
    '<div class=sat>'+alan('ad','Ad soyad *',v.ad,'text','maxlength=120 required autocomplete=name')+alan('unvan','Unvan',v.unvan,'text','maxlength=120 placeholder="örn. Gayrimenkul Danışmanı"')+'</div>'+
    '<div class=sat>'+alan('firma','Firma',v.firma,'text','maxlength=160 autocomplete=organization')+alan('yetki','Taşınmaz ticareti yetki belgesi no',v.yetkiNo,'text','maxlength=40')+'</div>'+
    '<div class=sat>'+alan('tel','Telefon',v.telefon,'tel','maxlength=40 autocomplete=tel')+alan('eposta','E-posta',v.eposta,'email','maxlength=160 autocomplete=email')+'</div>'+
    alan('web','Web',v.web,'text','maxlength=160 placeholder="ornek.com.tr"')+
    '<label class=e for=rk_f_foto>Fotoğraf (isteğe bağlı; JPG ya da PNG)</label><div class=rk-fs>'+(v.foto?'<img class=rk-foto alt="" src="api/danisman/'+v.id+'/foto?t='+encodeURIComponent(v.guncelleme||'')+'">':'')+
    '<input type=file id=rk_f_foto accept="image/jpeg,image/png,image/webp">'+(v.foto?'<label style="display:flex;gap:6px;align-items:center"><input type=checkbox id=rk_f_fsil> Fotoğrafı kaldır</label>':'')+'</div>'+
    '<div class=not>Bu bilgiler yalnız rapora eklenmek üzere sunucuda saklanır.</div>'+
    '<div class=rk-fs style="margin-top:12px"><button type=submit class="dgm kucuk" id=rk_f_kaydet>Kaydet</button><button type=button class="dgm kucuk ikinci" id=rk_f_vazgec>Vazgeç</button></div></form>';
   $('rk_f_vazgec').onclick=()=>{f.innerHTML='';$('rk_dyeni').focus()};
   f.querySelector('form').onsubmit=async e=>{
    e.preventDefault();const kd=$('rk_f_kaydet');
    const govde={ad:$('rk_f_ad').value,unvan:$('rk_f_unvan').value,firma:$('rk_f_firma').value,telefon:$('rk_f_tel').value,eposta:$('rk_f_eposta').value,web:$('rk_f_web').value,yetkiNo:$('rk_f_yetki').value};
    if(!govde.ad.trim()){durumYaz('Ad soyad zorunlu.',true);$('rk_f_ad').focus();return}
    kd.disabled=true;durumYaz('Kaydediliyor…');
    try{
     const dosya=$('rk_f_foto').files[0],fsil=$('rk_f_fsil')&&$('rk_f_fsil').checked;
     // fotoğraf tarayıcıda küçültülür (kartta 19 mm basılır); sunucuya küçük bir JPEG gider
     let foto=null;if(dosya){try{foto=await kucult(dosya,480,.86)}catch(x){throw Error('Fotoğraf okunamadı; JPG ya da PNG seçin.')}}
     const k=d?await j('danisman/'+d.id,{method:'PUT',body:JSON.stringify(govde)}):await j('danisman',{method:'POST',body:JSON.stringify(govde)});
     if(foto)await j('yukle/rapor-ek/foto',{method:'POST',body:JSON.stringify({id:k.id,veri:foto})});
     else if(fsil)await j('danisman/'+k.id+'/foto',{method:'DELETE'});
     if(!d)sec.danismanId=k.id;
     durumYaz('«'+k.ad+'» kaydedildi.');danismanGorunumu();
    }catch(x){durumYaz('Kaydedilemedi: '+x.message,true);if(kd.isConnected)kd.disabled=false}
   };
   $('rk_f_ad').focus();
  }
 }

 // ---------- üret ----------
 // A.rapor pencere açtığı için tıklama işleyicisinin içinde, beklemeden çağrılır.
 function uret(tur){
  if(mesgul)return;
  const pdf=tur==='pdf'&&!!A.sunucu&&st.pdfVar!==false;
  const s={dil:sec.dil,boyut:sec.boyut,danismanId:sec.danismanId,ekler:sec.ekler.slice(),cikti:pdf?'pdf':'onizle'};
  secenekYaz(s);st.uyari=[];
  st.ilerle=mt=>{if(mesgul)durumYaz(mt)};
  mesgul=true;bPdf.disabled=bOn.disabled=true;gov.querySelectorAll('input,select,button').forEach(x=>{x.disabled=true});
  durumYaz('Rapor verileri toplanıyor…');
  const is=pdf?A.raporPdf(p,bPdf,s):A.rapor(p,s);
  Promise.resolve(is).catch(e=>{st.uyari.push('Rapor hazırlanamadı: '+(e&&e.message||e))}).then(()=>{
   mesgul=false;st.ilerle=null;bPdf.disabled=bOn.disabled=false;
   if(!m.isConnected||m.style.display==='none')return;
   if(!st.uyari.length){kapat();return}
   // uyarı varsa pencere açık kalır: kullanıcı neyin eksik kaldığını görür
   secenekGorunumu();
   durum.classList.remove('rk-hata');
   durum.innerHTML=(pdf?'PDF hazırlandı':'Önizleme açıldı')+'; dikkat edilecekler:<ul>'+st.uyari.map(u=>'<li>'+esc(u)+'</li>').join('')+'</ul>';
  });
 }
 bPdf.onclick=()=>uret('pdf');bOn.onclick=()=>uret('onizle');
 $('rk_kapat').onclick=kapat;
 m.onmousedown=e=>{if(e.target===m)kapat()};
 document.addEventListener('keydown',tus,true);document.addEventListener('focusin',odakTut,true);
 m.style.display='grid';durumYaz('');
 secenekGorunumu();
 // sunucu yetenekleri: PDF motoru ve makine çevirisi (pencere beklemeden açılır, notlar gelince güncellenir)
 if(A.sunucu){
  fetch('api/rapor/pdf-durum',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(d=>{if(d){st.pdfVar=!!(d.chrome&&d.puppeteer);if(gorunum==='secenek')pdfNotu()}}).catch(()=>{});
  j('rapor-ek/durum').then(d=>{st.sunucuDurum=d;if(gorunum==='secenek')dilNotu()}).catch(()=>{});
 }
};
})();
