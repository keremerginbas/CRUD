/* Arz–talep ve fiyat hareketi: uygulamanın kendi ilan arşivinden (sunucu: api/arztalep) mahalle / ilçe düzeyinde stok,
   yeni ve kalkan ilan akışı, yayın süresi, fiyat indirimi ve medyan m² ilan fiyatı.
   Değer paneline bölüm, PDF raporuna tablo, yapay zekâ analizine küçük veri ekler.
   Bütün sayılar sunucuda satırlardan hesaplanır; burada yalnız gösterilir. Hesaplanamayan gösterge "—" yazılır ve nedeni
   belirtilir. Fiyatlar ilan (istenen) fiyatıdır; "kalkan" ilan satılmış sayılmaz. */
(function(){
const A=window.A;
if(!A||!A.panelEk||!A.raporBolum||!A.aiEkVeri)return;
const esc=A.esc;
const BASLIK='Arz–talep ve fiyat hareketi';
const KATLAR=['arsa','konut','isyeri'],KAT={arsa:'Arsa',konut:'Konut',isyeri:'İş yeri'},KAT_KUCUK={arsa:'arsa',konut:'konut',isyeri:'iş yeri'};
// Değer paneli parselin kendi değerini arsa emsallerinden hesaplar (parsel = arsa); konut ve iş yeri bağlamdır.
// Burada da aynı kural: önce arsa. İlçede arsa ilanı yoksa, sunucudaki analizde olduğu gibi konut gösterilir.
const BIRINCIL='arsa',YEDEK='konut';
const KAYNAK='XRE ilan arşivi (uygulamanın kendi ilan taramaları)';

// ---------- biçimler ----------
const sayi=(n,b)=>n==null||!isFinite(n)?'—':Number(n).toLocaleString('tr',{maximumFractionDigits:b||0});
const yuzde=n=>n==null||!isFinite(n)?'—':'%'+Number(n).toLocaleString('tr',{maximumFractionDigits:1});
const isaretliYuzde=n=>n==null||!isFinite(n)?'—':(n>0?'+':n<0?'−':'')+'%'+Math.abs(n).toLocaleString('tr',{maximumFractionDigits:1});
const tarihParca=s=>/^(\d{4})-(\d{2})-(\d{2})/.exec(s||'');
const tarih=s=>{const m=tarihParca(s);return m?m[3]+'.'+m[2]+'.'+m[1]:'—'};
const gunAy=s=>{const m=tarihParca(s);return m?m[3]+'.'+m[2]:''};
const ilkBuyuk=s=>s?s.charAt(0).toLocaleUpperCase('tr')+s.slice(1):'';
const kapsamAd=r=>r.kapsam==='mahalle'?r.mahalle+' mahallesi':r.ilce+' ilçesi';
const nedenBul=(r,ad)=>{const h=(r.hesaplanamayan||[]).find(x=>x.gosterge===ad);return h?h.neden:''};

// ---------- sunucu çağrısı (konum + kategori başına önbellek) ----------
// Aynı mahalledeki bütün parseller aynı yanıtı kullanır; panel, rapor ve analiz tek isteği paylaşır.
const OMUR=15*60e3,sozler=new Map();
const al=yol=>fetch('api/'+yol,{credentials:'same-origin'}).then(async r=>{const d=await r.json().catch(()=>null);if(!r.ok||!d)throw Error(d&&(d.error||d.reason)||('HTTP '+r.status));return d});
const yer=p=>p&&(p.q||p.properties)||{};
A.arzTalep=(p,kategori)=>{
 const q=yer(p);
 if(!q.ilAd||!q.ilceAd||!KAT[kategori])return Promise.resolve({available:false,reason:'Parselin il / ilçe bilgisi yok.'});
 const k=[A.yerAnahtar(q.ilAd),A.yerAnahtar(q.ilceAd),A.yerAnahtar(q.mahalleAd),kategori].join('|'),h=sozler.get(k);
 if(h&&Date.now()-h.t<OMUR)return h.soz;
 const soz=(async()=>{
  if(A.sunucuHazir)await A.sunucuHazir;
  if(!A.sunucu)return {available:false,sessiz:true,reason:'Sunucu bağlantısı yok.'};
  try{return await al('arztalep?'+new URLSearchParams({il:q.ilAd,ilce:q.ilceAd,mahalle:q.mahalleAd||'',kategori}))}
  catch(e){sozler.delete(k);return {available:false,hata:true,reason:'Arz–talep verisi alınamadı.'}} // hata önbelleğe alınmaz
 })();
 if(sozler.size>150)sozler.clear();
 sozler.set(k,{t:Date.now(),soz});
 return soz;
};
// Parselin türü için gösterilecek kategori: arsa; arsa ilanı yoksa konut. Dönüş {kat, r, yedek}.
async function birincil(p){
 const r=await A.arzTalep(p,BIRINCIL);
 if(r.available||r.hata||r.sessiz)return {kat:BIRINCIL,r,yedek:false};
 const k=await A.arzTalep(p,YEDEK);
 return k.available?{kat:YEDEK,r:k,yedek:true}:{kat:BIRINCIL,r,yedek:false};
}

// ---------- panel: stil ----------
if(!document.getElementById('at-stil')){
 const s=document.createElement('style');s.id='at-stil';
 s.textContent='.at-t td small{display:block;color:var(--x-soluk);font-size:11px;font-weight:400;line-height:1.4;white-space:normal}'+
  '.at-t td:last-child{font-variant-numeric:tabular-nums}'+
  '.at-grf{position:relative;margin:12px 0 2px}.at-grf svg{display:block;width:100%;height:auto;font-family:inherit}'+
  '.at-grf .at-hit{fill:transparent}.at-grf .at-hit:hover{fill:rgba(95,99,58,.08)}'+
  '.at-ipucu{position:absolute;top:0;pointer-events:none;background:#fff;border:1px solid var(--x-ince2);border-radius:8px;box-shadow:var(--x-golge-sm);padding:5px 9px;font-size:11.5px;line-height:1.45;color:var(--x-metin);white-space:nowrap;z-index:2}'+
  '.at-ipucu b{color:var(--x-baslik);font-weight:700}'+
  '.at-lej{display:flex;flex-wrap:wrap;gap:3px 14px;font-size:11.5px;color:var(--x-soluk);margin:4px 0 2px}'+
  '.at-lej i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px}'+
  '.at-uy{margin:10px 0 6px}.at-uy ul{margin:0;padding-left:16px}.at-uy li{margin:3px 0;line-height:1.45}'+
  '.at-ac{border-top:1px solid var(--x-ince)}.at-ac summary{cursor:pointer;font:600 12.5px var(--yazi);color:var(--x-metin);padding:7px 0;margin:0}'+
  '.at-ac p{margin:5px 0 8px;font-size:12px;line-height:1.5;color:var(--x-soluk)}.at-ac p b{color:var(--x-metin);font-weight:600}'+
  '.at-m{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums;margin:2px 0 8px}'+
  '.at-m th{font:600 10.5px var(--yazi);color:var(--x-soluk);text-align:right;padding:4px;border-bottom:1px solid var(--x-ince);white-space:nowrap}'+
  '.at-m td{text-align:right;padding:4px;border-bottom:1px solid #eff1ea;color:var(--x-metin)}'+
  '.at-m th:first-child,.at-m td:first-child{text-align:left}.at-m tr.at-bu td{font-weight:700;color:var(--x-baslik)}'+
  '.at-kaynak{margin-top:8px}';
 document.head.appendChild(s);
}

// ---------- panel: haftalık akış grafiği ----------
// Yeni ilan taban çizgisinin üstünde, yayından kalkan altında, aynı ölçekle. Yön kimliği de taşır: iki dizi yalnız
// renkle ayrılmaz (zeytin tonu tek başına ayırt edici renk sayılmayacak kadar soluk). Değerler ayrıca tabloda verilir.
const RENK={yeni:'#5f633a',kalkan:'#b88a17'};
function grafikHtml(seri){
 const yeniVar=seri.some(h=>h.yeni!=null),kalkanVar=seri.some(h=>h.kalkan!=null);
 const ust=Math.max(0,...seri.map(h=>h.yeni||0)),alt=Math.max(0,...seri.map(h=>h.kalkan||0));
 if(seri.length<2||(!ust&&!alt))return '';
 const W=320,H=124,SOL=26,SAG=6,UST=10,ALT=20,plotH=H-UST-ALT,birim=plotH/(ust+alt),y0=UST+ust*birim;
 const bant=(W-SOL-SAG)/seri.length,en=Math.max(4,Math.min(12,bant*.5)),f=v=>v.toFixed(1);
 // veri ucu yuvarlak, taban düz
 const cubuk=(x,h,yukari)=>{const r=Math.min(2,h,en/2),y=yukari?y0-h:y0+h,s=yukari?1:-1;
  return 'M'+f(x)+' '+f(y0)+'V'+f(y+s*r)+'Q'+f(x)+' '+f(y)+' '+f(x+r)+' '+f(y)+'H'+f(x+en-r)+'Q'+f(x+en)+' '+f(y)+' '+f(x+en)+' '+f(y+s*r)+'V'+f(y0)+'Z'};
 let g='<line x1="'+SOL+'" x2="'+(W-SAG)+'" y1="'+UST+'" y2="'+UST+'" stroke="#e6e8e0"/>'+
  (alt?'<line x1="'+SOL+'" x2="'+(W-SAG)+'" y1="'+(H-ALT)+'" y2="'+(H-ALT)+'" stroke="#e6e8e0"/>':'');
 seri.forEach((h,i)=>{const x=SOL+i*bant+(bant-en)/2;
  if(h.yeni)g+='<path d="'+cubuk(x,h.yeni*birim,true)+'" fill="'+RENK.yeni+'"/>';
  if(h.kalkan)g+='<path d="'+cubuk(x,h.kalkan*birim,false)+'" fill="'+RENK.kalkan+'"/>'});
 g+='<line x1="'+SOL+'" x2="'+(W-SAG)+'" y1="'+f(y0)+'" y2="'+f(y0)+'" stroke="#b9bdaa"/>';
 const yazi=(x,y,t,cap)=>'<text x="'+f(x)+'" y="'+f(y)+'" font-size="10" fill="#6b7262"'+(cap?' text-anchor="'+cap+'"':'')+'>'+t+'</text>';
 if(ust)g+=yazi(SOL-5,UST+3.5,sayi(ust),'end');
 // 0 etiketi uç etiketlerle üst üste binecekse yazılmaz
 if(y0-UST>11&&H-ALT-y0>11||!ust||!alt)g+=yazi(SOL-5,y0+3.5,'0','end');
 if(alt)g+=yazi(SOL-5,H-ALT+3.5,sayi(alt),'end');
 g+=yazi(SOL,H-5,gunAy(seri[0].bas))+yazi(W-SAG,H-5,tarih(seri[seri.length-1].bit),'end');
 seri.forEach((h,i)=>{g+='<rect class="at-hit" fill="transparent" data-i="'+i+'" x="'+f(SOL+i*bant)+'" y="'+UST+'" width="'+f(bant)+'" height="'+plotH+'"/>'});
 const top=(ad)=>seri.reduce((t,h)=>t+(h[ad]||0),0);
 const anlatim='Haftalık ilan akışı, '+tarih(seri[0].bas)+' – '+tarih(seri[seri.length-1].bit)+': '+(yeniVar?top('yeni')+' yeni ilan':'yeni ilan sayısı yok')+', '+(kalkanVar?top('kalkan')+' yayından kalkan ilan':'kalkan ilan sayısı yok')+'.';
 return '<div class="at-grf"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(anlatim)+'">'+g+'</svg><div class="at-ipucu" hidden></div></div>'+
  '<div class="at-lej">'+(yeniVar?'<span><i style="background:'+RENK.yeni+'"></i>Yeni ilan (yukarı)</span>':'')+(kalkanVar?'<span><i style="background:'+RENK.kalkan+'"></i>Yayından kalkan (aşağı)</span>':'')+
  '<span>hafta hafta, aynı ölçek'+(kalkanVar?'':' · kalkan ilan sayısı bu kaynakta yok')+'</span></div>';
}
const haftaTablo=seri=>'<table class="at-m"><tr><th>Hafta</th><th>Yeni ilan</th><th>Yayından kalkan</th></tr>'+
 seri.map(h=>'<tr><td>'+gunAy(h.bas)+' – '+tarih(h.bit)+'</td><td>'+(h.yeni==null?'—':h.yeni)+'</td><td>'+(h.kalkan==null?'—':h.kalkan)+'</td></tr>').join('')+'</table>';

// ---------- panel: gövde ----------
// Baskı etiketinin hangi göstergelerden çıktığı tek satırda (kuralın kendisi yardım bölümünde)
function oyOzeti(r){
 const o=(r.baskiAyrinti&&r.baskiAyrinti.oylar)||[],AD={stokAy:'stok süresi',akis:'kalkan ÷ yeni',fiyatDusenOran:'fiyat indirimi'};
 return o.map(x=>(AD[x.gosterge]||x.gosterge)+': '+(x.oy==null?'oy yok':x.oy>0?'satıcı':x.oy<0?'alıcı':'nötr')).join(' · ');
}
function govdeHtml(r,kat,st){
 if(!r.available)return '<div class="not">'+esc(r.reason||'Arz–talep verisi alınamadı.')+'</div>';
 const kucuk=m=>m?'<small>'+m+'</small>':'',yok=ad=>'—'+kucuk(esc(nedenBul(r,ad)));
 const sat=(ad,deger)=>'<tr><td>'+ad+'</td><td>'+deger+'</td></tr>';
 const P=r.akisPencereGun,ayda=r.kalkan90!=null&&P?r.kalkan90/(P/30):null;
 let h='<div class="not">'+(st.yedek?'Bu ilçede satılık arsa ilanı yok; konut gösteriliyor. ':'')+esc(kapsamAd(r))+' · satılık '+KAT_KUCUK[kat]+' · arşiv '+tarih(r.veriAraligi.ilk)+' – '+tarih(r.veriAraligi.son)+' ('+sayi(r.pencereGun)+' gün)</div>';
 h+='<table class="k at-t">'+
  sat('Piyasa baskısı',r.baski?'<b>'+esc(ilkBuyuk(r.baski))+'</b>'+kucuk('güven: '+esc(r.guven)+' · '+esc(oyOzeti(r))):'Etiket verilmedi'+kucuk(esc(nedenBul(r,'baski'))+' · güven: '+esc(r.guven)))+
  sat('Aktif ilan','<b>'+sayi(r.aktif)+'</b>')+
  sat('Yeni ilan',r.yeni30==null&&r.yeni90==null?yok('yeni90'):(r.yeni30==null?'—':sayi(r.yeni30))+' / '+(r.yeni90==null?'—':sayi(r.yeni90))+kucuk('son 30 gün / son 90 gün'))+
  sat('Yayından kalkan',r.kalkan90==null?yok('kalkan90'):sayi(r.kalkan90)+kucuk('son 90 gün · satış anlamına gelmez'))+
  sat('Stok süresi',r.stokAy==null?yok('stokAy'):'<b>'+sayi(r.stokAy,1)+' ay</b>'+kucuk(sayi(r.aktif)+' aktif ÷ ayda '+sayi(ayda,1)+' kalkan'))+
  sat('Medyan yayın süresi',r.medyanYayinGun==null?yok('medyanYayinGun'):sayi(r.medyanYayinGun)+' gün'+kucuk('aktif ilanlar'))+
  sat('Fiyatı düşen ilan',r.fiyatDusenOran==null?yok('fiyatDusenOran'):yuzde(r.fiyatDusenOran*100)+kucuk(sayi(r.fiyatiDusen)+' / '+sayi(r.aktif)+' aktif ilan · son 90 gün'+(r.ortDususYuzde!=null?' · ortalama düşüş '+yuzde(r.ortDususYuzde):'')))+
  sat('Medyan m² fiyatı',r.m2Medyan==null?yok('m2Medyan'):'<b>'+sayi(r.m2Medyan)+' TL</b>'+kucuk(sayi(r.ornek.aktif)+' ilan · ilan fiyatı'))+
  sat('90 gün önce',r.m2Medyan90Once==null?yok('m2Medyan90Once'):sayi(r.m2Medyan90Once)+' TL'+kucuk('değişim '+isaretliYuzde(r.m2DegisimYuzde)+' · enflasyondan arındırılmamış'))+
  '</table>';
 const g=grafikHtml(r.seri||[]);
 if(g)h+=g+'<details class="at-ac" data-ac="hafta"'+(st.acik.hafta?' open':'')+'><summary>Haftalık sayılar (tablo)</summary>'+haftaTablo(r.seri)+'</details>';
 h+='<div class="uyari-k at-uy"><ul>'+(r.uyarilar||[]).map(u=>'<li>'+esc(u)+'</li>').join('')+'</ul></div>';
 h+='<details class="at-ac" data-ac="mahalle"'+(st.acik.mahalle?' open':'')+'><summary>İlçedeki mahalleler (stok süresine göre)</summary><div class="at-ml"><div class="not">Açınca yüklenir.</div></div></details>';
 if((r.tanimlar||[]).length)h+='<details class="at-ac" data-ac="yardim"'+(st.acik.yardim?' open':'')+'><summary>Göstergeler nasıl hesaplanır?</summary>'+r.tanimlar.map(t=>'<p><b>'+esc(t.ad)+':</b> '+esc(t.tanim)+'</p>').join('')+'</details>';
 h+='<div class="not at-kaynak">Kaynak: '+KAYNAK+' · son gözlem '+tarih(r.veriAraligi.son)+(r.kaynak!=='veri.db'?' · yalnız emsal tablosu':'')+(r.hesap&&r.hesap.zaman?' · hesaplandı '+tarih(r.hesap.zaman.slice(0,10)):'')+'</div>';
 return h;
}
async function mahalleListe(kap,p,kat,r){
 kap.innerHTML='<div class="not">İlçedeki mahalleler okunuyor…</div>';
 let s;try{s=await al('arztalep/sirala?'+new URLSearchParams({il:yer(p).ilAd,ilce:yer(p).ilceAd,kategori:kat,limit:'60'}))}catch(e){s=null}
 if(!kap.isConnected)return;
 if(!s||!s.available){kap.innerHTML='<div class="not">'+esc(s&&s.reason||'Mahalle listesi alınamadı.')+'</div>';return}
 if(!s.mahalleler.length){kap.innerHTML='<div class="not">En az '+sayi(s.enAzIlan)+' aktif ilanı olan mahalle yok.</div>';return}
 const bu=A.yerAnahtar(r.kapsam==='mahalle'?r.mahalle:yer(p).mahalleAd);
 kap.innerHTML='<table class="at-m"><tr><th>Mahalle</th><th>Aktif</th><th>Stok (ay)</th><th>TL/m²</th><th>Baskı</th></tr>'+
  s.mahalleler.map(m=>'<tr'+(A.yerAnahtar(m.mahalle)===bu?' class="at-bu"':'')+'><td>'+esc(m.mahalle)+'</td><td>'+sayi(m.aktif)+'</td><td>'+sayi(m.stokAy,1)+'</td><td>'+sayi(m.m2Medyan)+'</td><td>'+(m.baski?esc(m.baski.replace(' lehine','')):'—')+'</td></tr>').join('')+'</table>'+
  '<div class="not">En az '+sayi(s.enAzIlan)+' aktif satılık '+KAT_KUCUK[kat]+' ilanı olan '+sayi(s.uygunMahalle)+' mahalle (ilçede ilanı olan '+sayi(s.toplamMahalle)+' mahalleden). Kısa stok süresi, ilanların daha hızlı yayından kalktığını gösterir.</div>';
}

// ---------- panel: çizim ----------
const st={pid:null,kat:BIRINCIL,elle:false,yedek:false,acik:{}};
function iskelet(kutu,govde){
 kutu.innerHTML='<h3>'+BASLIK+'</h3><div class="yillar" role="group" aria-label="İlan türü">'+
  KATLAR.map(k=>'<button type="button" data-k="'+k+'"'+(k===st.kat?' class="on" aria-pressed="true"':' aria-pressed="false"')+'>'+KAT[k]+'</button>').join('')+'</div><div class="at-govde">'+govde+'</div>';
}
function bagla(kutu,p,r){
 kutu.querySelectorAll('.yillar button').forEach(b=>b.onclick=()=>{if(b.dataset.k===st.kat)return;Object.assign(st,{kat:b.dataset.k,elle:true,yedek:false});ciz(kutu,p)});
 if(!r||!r.available)return;
 kutu.querySelectorAll('details[data-ac]').forEach(d=>{
  const ad=d.dataset.ac,yukle=()=>{if(ad==='mahalle'&&d.open&&!d.dataset.yuklu){d.dataset.yuklu='1';mahalleListe(d.querySelector('.at-ml'),p,st.kat,r)}};
  d.addEventListener('toggle',()=>{st.acik[ad]=d.open;yukle()});yukle();
 });
 // grafik: fare haftanın üstüne gelince o haftanın sayıları
 const grf=kutu.querySelector('.at-grf'),ip=grf&&grf.querySelector('.at-ipucu');
 if(!grf)return;
 grf.addEventListener('pointermove',e=>{
  const hit=e.target.closest&&e.target.closest('.at-hit');if(!hit){ip.hidden=true;return}
  const h=r.seri[+hit.dataset.i];if(!h)return;
  ip.textContent='';
  const b=document.createElement('b');b.textContent=gunAy(h.bas)+' – '+tarih(h.bit);ip.appendChild(b);
  ip.appendChild(document.createElement('br'));
  ip.appendChild(document.createTextNode((h.yeni==null?'yeni ilan: —':h.yeni+' yeni ilan')+' · '+(h.kalkan==null?'kalkan: —':h.kalkan+' yayından kalkan')));
  ip.hidden=false;
  const kap=grf.getBoundingClientRect(),x=e.clientX-kap.left;
  ip.style.left=Math.max(0,Math.min(kap.width-ip.offsetWidth,x-ip.offsetWidth/2))+'px';
 });
 grf.addEventListener('pointerleave',()=>{ip.hidden=true});
}
async function ciz(kutu,p){
 if(!p||!yer(p).ilAd||!yer(p).ilceAd||A.sunucuVar===false){kutu.innerHTML='';return}
 if(st.pid!==p.id)Object.assign(st,{pid:p.id,kat:BIRINCIL,elle:false,yedek:false,acik:{}});
 const imza=p.id+'|'+st.kat;kutu.dataset.at=imza;
 iskelet(kutu,'<div class="not">İlan arşivi okunuyor…</div>');bagla(kutu,p,null);
 const r=await A.arzTalep(p,st.kat);
 // yanıt gelene kadar panel kapanmış, parsel ya da kategori değişmiş olabilir
 if(!kutu.isConnected||kutu.dataset.at!==imza)return;
 if(r.sessiz){kutu.innerHTML='';return}
 if(!r.available&&!r.hata&&!st.elle&&st.kat===BIRINCIL){
  const k=await A.arzTalep(p,YEDEK);
  if(!kutu.isConnected||kutu.dataset.at!==imza)return;
  if(k.available){Object.assign(st,{kat:YEDEK,yedek:true});return ciz(kutu,p)}
 }
 iskelet(kutu,govdeHtml(r,st.kat,st));bagla(kutu,p,r);
}
A.panelEk('deger','arztalep',ciz,60);
// parsel değişince açık Değer panelindeki bölüm yenilenir
A.parselDinle&&A.parselDinle(p=>{const k=document.querySelector('#pgov > .pnl-ek[data-ek="arztalep"]');if(k)ciz(k,p)});

// ---------- rapor bölümü ----------
// Üç tür yan yana (değerleme tablosundaki sıra): okur arsa piyasasını konut ve iş yeriyle birlikte görür.
// Özet raporda yalnız parselin türü. Grafik yok; rapor durağandır, tablo yeter.
A.raporBolum('arztalep',async(p,secenek)=>{
 const ozet=secenek&&secenek.boyut==='ozet';
 let katlar=KATLAR,R;
 if(ozet){const b=await birincil(p);katlar=[b.kat];R=[b.r]}else R=await Promise.all(KATLAR.map(k=>A.arzTalep(p,k)));
 if(!R.some(r=>r.available))return '';
 const hucre=f=>R.map(r=>'<td>'+(r.available?f(r):'—')+'</td>').join('');
 const sat=(ad,f)=>'<tr><td>'+ad+'</td>'+hucre(f)+'</tr>';
 const v=(x,f)=>x==null?'—':f(x);
 let h='<section class=bolum><h2>'+BASLIK+'</h2>'+
  '<table class=c4><tr><th>Satılık ilanlar</th>'+katlar.map(k=>'<th>'+KAT[k]+'</th>').join('')+'</tr>'+
  '<tr><td>Kapsam</td>'+R.map(r=>'<td>'+(r.available?esc(kapsamAd(r)):'ilan yok')+'</td>').join('')+'</tr>'+
  sat('Arşiv penceresi',r=>gunAy(r.veriAraligi.ilk)+' – '+tarih(r.veriAraligi.son)+' ('+sayi(r.pencereGun)+' gün)')+
  sat('Aktif ilan',r=>'<b>'+sayi(r.aktif)+'</b>')+
  sat('Yeni ilan (son 30 / 90 gün)',r=>v(r.yeni30,sayi)+' / '+v(r.yeni90,sayi))+
  sat('Yayından kalkan (son 90 gün)',r=>v(r.kalkan90,sayi))+
  sat('Stok süresi',r=>v(r.stokAy,x=>'<b>'+sayi(x,1)+' ay</b>'))+
  sat('Medyan yayın süresi (aktif ilanlar)',r=>v(r.medyanYayinGun,x=>sayi(x)+' gün'))+
  sat('Fiyatı düşen ilan oranı (son 90 gün)',r=>v(r.fiyatDusenOran,x=>yuzde(x*100)))+
  sat('Ortalama fiyat düşüşü',r=>v(r.ortDususYuzde,yuzde))+
  sat('Medyan ilan fiyatı',r=>v(r.m2Medyan,x=>'<b>'+sayi(x)+' TL/m²</b>'))+
  sat('90 gün önceki medyan',r=>v(r.m2Medyan90Once,x=>sayi(x)+' TL/m²'))+
  sat('90 günlük değişim (nominal)',r=>v(r.m2DegisimYuzde,isaretliYuzde))+
  sat('Piyasa baskısı (kural tabanlı)',r=>r.baski?'<b>'+esc(ilkBuyuk(r.baski))+'</b>':'etiket verilmedi')+
  sat('Güven',r=>esc(r.guven))+'</table>';
 // tanımlar: rapor okuru yardım bölümünü açamaz, kısa tanım tablonun altına yazılır
 h+='<p class=kaynak style="color:#566360">Stok süresi = aktif ilan ÷ aylık yayından kalkan ilan (mevcut stokun bu hızla kaç ayda eriyeceği). Fiyatı düşen ilan = fiyat geçmişine göre son 90 günde net fiyatı inmiş aktif ilan. '+
  'Piyasa baskısı üç göstergenin oyudur: stok süresi (≤ 3 ay satıcı, ≥ 8 ay alıcı), kalkan ÷ yeni ilan (≥ 1,15 satıcı, ≤ 0,70 alıcı), fiyatı düşen ilan oranı (≥ %15 alıcı); en az iki oy aynı yönde değilse “dengeli”, veri yetersizse etiket verilmez. “—” hesaplanamayan göstergedir.</p>';
 // uyarılar: türler arasında yinelenenler bir kez yazılır
 const uyari=[...new Set(R.filter(r=>r.available).flatMap(r=>r.uyarilar||[]))].slice(0,ozet?4:9);
 if(uyari.length)h+='<p class=kaynak style="color:#566360">'+uyari.map(esc).join(' ')+'</p>';
 const ilk=R.find(r=>r.available);
 h+='<p class=kaynak>Kaynak: '+KAYNAK+'; son gözlem '+tarih(ilk.veriAraligi.son)+(ilk.hesap&&ilk.hesap.zaman?', hesaplama '+tarih(ilk.hesap.zaman.slice(0,10)):'')+
  '. İlan verisine dayanan göstergelerdir; tapu satış istatistiği ya da değerleme raporu yerine geçmez.</p></section>';
 return h;
},65);

// ---------- yapay zekâ verisi ----------
// Parselin türü (arsa) ve bitmiş ürünün piyasası (konut) gider. Oranlar yüzde olarak verilir ki model 0–1 değeri yanlış okumasın.
A.aiEkVeri('arzTalep',async p=>{
 const [a,k]=await Promise.all([A.arzTalep(p,'arsa'),A.arzTalep(p,'konut')]);
 const ozet=r=>!r.available?null:{kapsam:kapsamAd(r),arsivPenceresi:r.veriAraligi.ilk+' – '+r.veriAraligi.son+' ('+r.pencereGun+' gün)',
  aktifIlan:r.aktif,yeniIlan_son30Gun:r.yeni30,yeniIlan_son90Gun:r.yeni90,yayindanKalkan_son90Gun:r.kalkan90,stokSuresi_ay:r.stokAy,
  medyanYayinSuresi_gun:r.medyanYayinGun,fiyatiDusenIlan_yuzde:r.fiyatDusenOran==null?null:Math.round(r.fiyatDusenOran*1000)/10,ortalamaFiyatDususu_yuzde:r.ortDususYuzde,
  medyanIlanFiyati_TL_m2:r.m2Medyan,medyan90GunOnce_TL_m2:r.m2Medyan90Once,degisim90Gun_yuzde_nominal:r.m2DegisimYuzde,
  piyasaBaskisi:r.baski,guven:r.guven,
  // iki genel uyarı aşağıda "tanim" içinde zaten var; burada yalnız bu kapsama özgü olanlar
  uyarilar:(r.uyarilar||[]).filter(u=>!/^(Fiyatlar ilan|"Yayından kalkan")/.test(u)).slice(0,5)};
 const arsa=ozet(a),konut=ozet(k);
 if(!arsa&&!konut)return null;
 return {kaynak:KAYNAK+'; son gözlem '+((a.available?a:k).veriAraligi.son),
  tanim:'Fiyatlar ilan (istenen) fiyatıdır, satış fiyatı değildir. "Yayından kalkan" ilan satılmış sayılmaz. Stok süresi = aktif ilan ÷ aylık kalkan ilan. '+
   'piyasaBaskisi kural tabanlıdır (stok süresi, kalkan ÷ yeni ilan, fiyatı düşen ilan oranı); null ise veri etiket için yetersizdir. null göstergeler hesaplanamamıştır; tahmin yürütülmemelidir.',
  arsa,konut};
});
})();
