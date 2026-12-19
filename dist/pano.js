/* Pano (Vireo adım 3): uygulama açılınca ve logo / "Pano" düğmesiyle gelen özet ekranı.
   Veriler: yerel kayıtlar (sorgulanan parseller, notlar, rapor sayısı) + sunucu (ilan arşivi, belediyeler, sistem durumu). */
(function(){
const A=window.A,$=A.$,esc=A.esc;
const sy=n=>n==null||!isFinite(n)?'—':Number(n).toLocaleString('tr');
const kutu=document.createElement('section');kutu.id='pano';kutu.setAttribute('aria-label','Pano');
document.getElementById('harita').appendChild(kutu);
const KAT={konut:['Konut','#5f633a'],isyeri:['İş yeri','#c9971a'],arsa:['Arsa','#2f6db3'],diger:['Diğer','#9aa08d']};
const zaman=t=>{if(!t)return '—';const d=(Date.now()-new Date(t))/6e4;return d<1?'az önce':d<60?Math.round(d)+' dk önce':d<1440?Math.round(d/60)+' saat önce':new Date(t).toLocaleDateString('tr')};
const j=y=>fetch('api/'+y,{credentials:'same-origin'}).then(r=>r.ok?r.json():null).catch(()=>null);
let veri={};

function kpi(ik,bas,deger,alt,renk){return '<div class=pn-kpi style="--k:'+(renk||'#5f633a')+'"><div class=pn-ik>'+ik+'</div><div><div class=pn-kb>'+bas+'</div><div class=pn-kd>'+deger+'</div><div class=pn-ka>'+(alt||'')+'</div></div></div>'}
function ciz(){
 const pk=A.parselKayit?A.parselKayit():[],notlar=A.not?Object.values(A.not.hepsi()).filter(x=>x.n||x.d).length:0;
 let rapor=0;try{rapor=+localStorage.getItem('xre_rapor_say')||0}catch(e){}
 const v=veri.veri||{},bl=veri.bel||{},h=veri.health||{},pdf=veri.pdf||{},tha=veri.tha;
 const aktif=v.emsalTablosu?+v.emsalTablosu.aktif:null;
 const kat=(v.kategoriler||[]).filter(k=>KAT[k.category]);const top=kat.reduce((s,k)=>s+ +k.n,0)||1;
 const belSay=(bl.belediyeler||[]).length;
 const saat=new Date().getHours(),selam=saat<6?'İyi geceler':saat<12?'Günaydın':saat<18?'İyi günler':'İyi akşamlar';
 kutu.innerHTML='<div class=pn-ic>'+
  '<header class=pn-ust><div><div class=pn-yol>XRE · Parsel Sorgu</div><h1>'+selam+'</h1><p>'+new Date().toLocaleDateString('tr',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+' · bugün hangi parsele bakıyoruz?</p></div>'+
  '<button class="dgm ikinci" id=pn_kapat>Haritaya geç →</button></header>'+
  '<form class=pn-ara id=pn_ara autocomplete=off><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg><input id=pn_q placeholder="Mahalle ada/parsel (ör. Bodrum Yeniköy 1100/1) ya da il, ilçe, mahalle"><button class=dgm>Ara</button></form>'+
  '<div class=pn-kpis>'+
   kpi('📍','Sorgulanan parsel',sy(pk.length),'bu tarayıcıda')+
   kpi('🏷️','İlan arşivi',sy(aktif),v.son?'son aktarım '+zaman(v.son):'veri.xresoftware.com.tr','#c9971a')+
   kpi('🏛️','Bağlı belediye',belSay?sy(belSay)+' + 2':'—','e-İmar / KEOS · Çankaya, İBB','#2f6db3')+
   kpi('📄','Hazırlanan rapor',sy(rapor),'PDF · bu tarayıcıda','#8e44ad')+
   kpi('📝','Not',sy(notlar),'parsel ve THA notları','#1e8449')+
  '</div>'+
  '<div class=pn-izgara>'+
   '<div class="pn-kart pn-genis"><div class=pn-kbas><h2>Son sorgulanan parseller</h2><button class="dgm kucuk ikinci" data-git=ara>Yeni sorgu</button></div>'+
    (pk.length?'<ul class="liste pn-liste">'+pk.slice(0,6).map((f,i)=>{const q=f.properties||{};return '<li data-i='+i+'><span class=pn-pi>'+esc(String(q.adaNo||'')+'/'+String(q.parselNo||''))+'</span><div style="flex:1"><b>'+esc(q.mahalleAd||'')+'</b><small>'+esc([q.ilAd,q.ilceAd].filter(Boolean).join(' / '))+(q.nitelik?' · '+esc(q.nitelik):'')+'</small></div><span class=pn-ok>›</span></li>'}).join('')+'</ul>':'<div class=pn-bos>Henüz parsel sorgulanmadı. Yukarıdaki arama kutusuna ada/parsel yazarak başlayın.</div>')+'</div>'+
   '<div class=pn-kart><div class=pn-kbas><h2>İlan arşivi</h2><span class=pn-rozet>'+sy(aktif)+' aktif</span></div>'+
    (kat.length?'<div class=pn-cubuk>'+kat.map(k=>'<span style="width:'+(100*k.n/top).toFixed(1)+'%;background:'+KAT[k.category][1]+'"></span>').join('')+'</div><ul class=pn-lej>'+kat.map(k=>'<li><i style="background:'+KAT[k.category][1]+'"></i>'+KAT[k.category][0]+'<b>'+sy(k.n)+'</b></li>').join('')+'</ul>':'<div class=pn-bos>Arşiv bilgisi alınamadı.</div>')+
    ((v.ilceler||[]).length?'<h3>En çok ilan olan ilçeler</h3><ol class=pn-ilce>'+v.ilceler.slice(0,6).map(x=>'<li><span>'+esc(x.district)+' <small>'+esc(x.city)+'</small></span><b>'+sy(x.n)+'</b></li>').join('')+'</ol>':'')+'</div>'+
   '<div class=pn-kart><div class=pn-kbas><h2>Sistem durumu</h2></div><ul class=pn-durum>'+
    [['Sunucu',A.sunucu?'bağlı':A.sunucuVar===false?'bağlı değil':'bağlanıyor',!!A.sunucu],
     ['Yapay zekâ analizi',h.aiConfigured?'hazır':'anahtar yok',!!h.aiConfigured],
     ['PDF motoru',pdf.chrome&&pdf.puppeteer?'hazır (sunucu)':'önizleme ile',!!(pdf.chrome&&pdf.puppeteer)],
     ['İlan aktarımı',v.etkin?(v.calisiyor?'çalışıyor':'her '+Math.round((v.aralik_dk||180)/60)+' saatte bir'):'kapalı',!!v.etkin],
     ['THA verisi',tha==null?'—':tha.locked===false||tha.kilitli===false?'açık':'şifreli',tha!=null],
     ['Belediye e-İmar / KEOS',belSay?belSay+' belediye':'—',belSay>0]].map(([a,b,ok])=>'<li><i class="'+(ok?'yes':'no')+'"></i><span>'+a+'</span><b>'+esc(b)+'</b></li>').join('')+'</ul></div>'+
   '<div class=pn-kart><div class=pn-kbas><h2>Hızlı işlemler</h2></div><div class=pn-hizli>'+
    [['ara','🔎','Parsel sorgula'],['tha','🌾','THA alanları'],['kat','🗺️','Katmanlar ve uydu'],['not','📝','Notlarım'],['hak','🏛️','Bağlı belediyeler']].map(([t,i,ad])=>'<button data-git='+t+'><span>'+i+'</span>'+ad+'</button>').join('')+'</div></div>'+
  '</div></div>';
 $('pn_kapat').onclick=kapat;
 kutu.querySelectorAll('[data-git]').forEach(b=>b.onclick=()=>{kapat();A.panel(b.dataset.git)});
 kutu.querySelectorAll('.pn-liste li').forEach(li=>li.onclick=()=>{const f=pk[+li.dataset.i];kapat();A.parselGoster(f,true)});
 $('pn_ara').onsubmit=e=>{e.preventDefault();const q=$('pn_q').value.trim();kapat();const h=$('hq');if(h&&q){h.value=q;h.focus();h.dispatchEvent(new Event('input',{bubbles:true}))}};
}
async function yukle(){if(!A.sunucu)return;const [v,bel,health,pdf,tha]=await Promise.all([j('veri/durum'),A.belediyeListe?A.belediyeListe().catch(()=>null):j('belediye/liste'),j('health'),j('rapor/pdf-durum'),j('xre16/tha/status')]);veri={veri:v,bel,health,pdf,tha};if(acik())ciz()}
const acik=()=>document.body.classList.contains('pano-acik');
function ac(){document.body.classList.add('pano-acik');document.querySelectorAll('#ray button').forEach(b=>b.classList.remove('on'));$('rpano')&&$('rpano').classList.add('on');ciz();yukle()}
function kapat(){document.body.classList.remove('pano-acik');$('rpano')&&$('rpano').classList.remove('on');setTimeout(()=>A.map&&A.map.invalidateSize(),60)}
A.pano={ac,kapat};
// menü: Pano düğmesi + logo
const pb=$('rpano');if(pb)pb.addEventListener('click',e=>{e.stopPropagation();acik()?kapat():ac()});
const lg=document.querySelector('#ray .logo');if(lg){lg.style.cursor='pointer';lg.addEventListener('click',ac)}
// başka bir menü öğesine ya da parsele geçince pano kapanır
document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('#ray button[data-t]');if(t&&acik())kapat()},true);
if(A.parselDinle)A.parselDinle(p=>{if(p&&acik())kapat()});
// oturumda ilk açılışta pano görünür
let goster=true;try{goster=!sessionStorage.getItem('xre_pano_goruldu');sessionStorage.setItem('xre_pano_goruldu','1')}catch(e){}
if(goster)ac();
(A.sunucuHazir||Promise.resolve()).then(()=>{if(acik())yukle()});
})();
