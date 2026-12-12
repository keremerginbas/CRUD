/* Saha taraması: telefon/drone videosundan üretilmiş Gaussian splat dosyasını (.ply/.splat/.ksplat/.spz)
   parselin 3B sahnesine oturtur. Görüntüleyici (@mkkellogg/gaussian-splats-3d) ilk kullanımda yüklenir.
   Dosya iki yoldan gelir: bilgisayardan (yalnız bu tarayıcıda, yükleme yok) ya da sunucudan (parsele kayıtlı).
   Hizalama: doğu/kuzey/yükseklik (m), yön/eğim/yatış (°), ölçek, ters çevirme; parsel başına saklanır. */
import * as THREE from './lib/three.module.js';
const A=window.A,$=A.$,esc=A.esc,D=Math.PI/180;
const BOS={x:0,y:0,z:0,yaw:0,pitch:0,roll:0,scale:1,flip:true};
const SURGU=[['x','Doğu',-150,150,.1,'m'],['y','Kuzey',-150,150,.1,'m'],['z','Yükseklik',-50,50,.05,'m'],['yaw','Yön',-180,180,.5,'°'],['pitch','Eğim',-45,45,.1,'°'],['roll','Yatış',-45,45,.1,'°']];
let GS=null;
const st={p:null,dv:null,grp:null,ic:null,kaynak:null,url:null,hiz:{...BOS},liste:[],zeminGizli:false,kutleGizli:false,yukleniyor:false,boyut:null,saat:0};
const kutu=$('ucb_tara'),dugme=$('ucb_tara_b');
const MB=b=>(b/1048576).toLocaleString('tr',{maximumFractionDigits:b<1e7?1:0})+' MB';
const sayi=(v,b=2)=>(+v).toLocaleString('tr',{maximumFractionDigits:b});
const uzanti=ad=>((ad||'').match(/\.([a-z0-9]+)$/i)||[])[1]?.toLowerCase();
const bekle=ms=>new Promise(r=>setTimeout(r,ms));
async function j(yol,o){const r=await fetch('api/'+yol,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},o));
 let d=null;try{d=await r.json()}catch(e){}if(!r.ok)throw Error((d&&d.error)||('Sunucu hatası '+r.status));return d}
function durum(h,hata){const e=$('tr_durum');if(e){e.innerHTML=h||'';e.classList.toggle('hata',!!hata)}}
// ---------- yerel hizalama kaydı (bilgisayardan açılan dosyalar için) ----------
const yerelKey=()=>st.p&&st.kaynak?st.p.id+'|'+st.kaynak.name+'|'+st.kaynak.size:null;
const yerelOku=()=>{try{return JSON.parse(localStorage.getItem('ta_tarama_hiz')||'{}')}catch(e){return{}}};
function yerelYaz(){const k=yerelKey();if(!k)return;const t=yerelOku();t[k]=st.hiz;localStorage.setItem('ta_tarama_hiz',JSON.stringify(t))}
// ---------- dönüşüm ----------
// yerel eksenler: x doğu, y kuzey, z yukarı → three: (x, z, -y). Yön saat yönünde pozitif (pusula gibi).
function uygula(){
 if(!st.grp)return;const h=st.hiz;
 st.grp.position.set(h.x,h.z,-h.y);st.grp.rotation.set(h.pitch*D,-h.yaw*D,h.roll*D,'YXZ');st.grp.scale.setScalar(h.scale);
 st.ic.rotation.set(h.flip?Math.PI:0,0,0);st.grp.updateMatrixWorld(true);
 const v=st.dv&&st.dv.viewer;if(v&&v.splatMesh&&v.splatMesh.getSplatCount()>0)v.runSplatSort(true).catch(()=>{});
}
// örnek splat merkezlerinden dünya koordinatında yüzdelikler
function olc(){
 const m=st.dv&&st.dv.viewer&&st.dv.viewer.splatMesh;if(!m)return null;const n=m.getSplatCount();if(!n)return null;
 st.grp.updateMatrixWorld(true);const adim=Math.max(1,Math.floor(n/30000)),v=new THREE.Vector3(),xs=[],ys=[],zs=[];
 for(let i=0;i<n;i+=adim){m.getSplatCenter(i,v,true);v.applyMatrix4(m.matrixWorld);if(Number.isFinite(v.x+v.y+v.z)){xs.push(v.x);ys.push(v.y);zs.push(v.z)}}
 const q=(a,p)=>{a.sort((x,y)=>x-y);return a[Math.min(a.length-1,Math.floor(a.length*p))]};
 return{n,mx:q(xs,.5),my:q(ys,.5),mz:q(zs,.5),y02:q(ys,.02),gx:q(xs,.97)-q(xs,.03),gz:q(zs,.97)-q(zs,.03),gy:q(ys,.97)-q(ys,.03)};
}
function ortala(){const o=olc();if(!o)return;st.hiz.x-=o.mx;st.hiz.y+=o.mz;uygula();formYaz()}
function yereOturt(){const o=olc();if(!o)return;st.hiz.z-=o.y02-.05;uygula();formYaz()}
function boyutYaz(){const o=olc();const e=$('tr_boyut');if(!e||!o)return;
 const p=st.p,bb=p&&window.turf?turf.bbox(p.f):null;let pb='';
 if(bb){const a=A.yerel(p.lat,p.lng),[x1,y1]=a.xy(bb[0],bb[1]),[x2,y2]=a.xy(bb[2],bb[3]);pb=' · parsel ≈ '+sayi(x2-x1,0)+' × '+sayi(y2-y1,0)+' m'}
 e.textContent=sayi(o.n,0)+' nokta · tarama ≈ '+sayi(o.gx,1)+' × '+sayi(o.gz,1)+' × '+sayi(o.gy,1)+' m'+pb}
// zemin/komşu/kütle gizleme: ucb.js grupları yeniden kurabildiği için düzenli uygulanır
function gorunurluk(){const S=A.ucb&&A.ucb.sahne&&A.ucb.sahne();if(!S)return;
 const z=!(st.zeminGizli&&st.dv);if(S.ground)S.ground.visible=z;if(S.gBina)S.gBina.visible=z&&S.st.gosterKomsu;
 if(S.gKutle)S.gKutle.visible=!(st.kutleGizli&&st.dv)&&S.st.gosterKutle}
setInterval(()=>{if(st.dv||st.zeminGizli||st.kutleGizli)gorunurluk()},400);
// ---------- yükleme / kaldırma ----------
async function kaldir(){
 const dv=st.dv,grp=st.grp;st.dv=null;st.grp=null;st.ic=null;st.boyut=null;
 if(grp&&grp.parent)grp.parent.remove(grp);
 if(dv){try{await dv.dispose()}catch(e){}}
 if(st.url&&st.url.startsWith('blob:'))URL.revokeObjectURL(st.url);st.url=null;gorunurluk();
}
async function ac(kaynak,url,hiz){
 if(st.yukleniyor)return;st.yukleniyor=true;
 try{
  const S=A.ucb&&A.ucb.sahne&&A.ucb.sahne();if(!S||!S.scene)throw Error('Önce 3B görünümü açın.');
  if(S.st.mod=='earth'||S.st.mod=='gercek')S.mod('dis');
  if(!GS){durum('Görüntüleyici yükleniyor…');GS=await import('./lib/gaussian-splats-3d.module.js')}
  const F={ply:GS.SceneFormat.Ply,splat:GS.SceneFormat.Splat,ksplat:GS.SceneFormat.KSplat,spz:GS.SceneFormat.Spz}[uzanti(kaynak.name)];
  if(F==null)throw Error('Desteklenen dosyalar: .ply, .splat, .ksplat, .spz');
  await kaldir();st.kaynak=kaynak;st.url=url;
  st.hiz=Object.assign({...BOS},hiz||{});const yeniHiz=!hiz;
  st.grp=new THREE.Group();st.grp.name='saha-taramasi';st.ic=new THREE.Group();st.grp.add(st.ic);
  // paylaşımlı bellek ve GPU sıralama kapalı: ek sunucu başlığı (COOP/COEP) gerektirmez
  st.dv=new GS.DropInViewer({gpuAcceleratedSort:false,sharedMemoryForWorkers:false,integerBasedSort:true,dynamicScene:false,sceneRevealMode:GS.SceneRevealMode.Instant,sphericalHarmonicsDegree:0,logLevel:GS.LogLevel.None});
  st.ic.add(st.dv);S.scene.add(st.grp);uygula();
  durum('Tarama yükleniyor… '+MB(kaynak.size||0));
  await st.dv.addSplatScene(url,{format:F,showLoadingUI:false,progressiveLoad:false,splatAlphaRemovalThreshold:5,
   onProgress:(y,_e,asama)=>{if(asama===0||asama==null)durum('İndiriliyor %'+Math.round(y||0)+' · '+MB(kaynak.size||0));else durum('İşleniyor…')}});
  if(!st.dv)return;
  if(yeniHiz){ortala();yereOturt()}
  uygula();formYaz();boyutYaz();gorunurluk();
  ciz();durum('Açık: <b>'+esc(kaynak.name)+'</b>'+(kaynak.tip=='yerel'?' (bu bilgisayardan; sunucuda değil)':' (sunucuda kayıtlı)'));
 }catch(e){await kaldir();st.kaynak=null;ciz();durum('Tarama açılamadı: '+esc(e.message||String(e)),true)}
 finally{st.yukleniyor=false}
}
// ---------- sunucu ----------
async function listeYenile(){
 if(!A.sunucuVar||!st.p){st.liste=[];return}
 try{const r=await j('scans?parcel='+encodeURIComponent(st.p.id));st.liste=r.items||[];st.kota=r}catch(e){st.liste=[];st.listeHata=e.message}
}
async function sunucuyaKaydet(){
 const k=st.kaynak;if(!k||k.tip!='yerel'||!k.file)return;const f=k.file,b=$('tr_yukle');if(b)b.disabled=true;
 try{
  const s=await j('scans/start',{method:'POST',body:JSON.stringify({parcel:st.p.id,name:f.name,size:f.size})});
  let off=0,deneme=0;
  while(off<f.size){
   durum('Sunucuya yükleniyor %'+Math.floor(off/f.size*100)+' · '+MB(off)+' / '+MB(f.size));
   try{
    const r=await fetch('api/scans/'+s.id+'/chunk?offset='+off,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:f.slice(off,off+s.chunkBytes)});
    const x=await r.json().catch(()=>({}));
    if(r.status==413)throw Object.assign(Error('Sunucu parçayı çok büyük buldu (413). .env içinde SCAN_CHUNK_MB=1 yapın ya da Nginx client_max_body_size değerini artırın.'),{kalici:true});
    if(r.status==409&&x.received!=null){off=x.received;continue}
    if(!r.ok)throw Object.assign(Error(x.error||('Sunucu hatası '+r.status)),{kalici:r.status<500});
    off=x.received;deneme=0;
   }catch(e){if(e.kalici||++deneme>4)throw e;await bekle(1500*deneme)}
  }
  const t=await j('scans/'+s.id+'/finish',{method:'POST',body:'{}'});
  await j('scans/'+t.id+'/align',{method:'POST',body:JSON.stringify(st.hiz)});
  st.kaynak={tip:'sunucu',id:t.id,name:t.name,size:t.size};await listeYenile();ciz();
  durum('Kaydedildi: <b>'+esc(t.name)+'</b> bu parsele bağlandı; başka bilgisayardan da açılabilir.');
 }catch(e){durum('Yükleme başarısız: '+esc(e.message),true);if(b)b.disabled=false}
}
async function hizKaydet(){
 if(!st.kaynak)return;
 if(st.kaynak.tip=='sunucu'){try{await j('scans/'+st.kaynak.id+'/align',{method:'POST',body:JSON.stringify(st.hiz)});const x=st.liste.find(s=>s.id==st.kaynak.id);if(x)x.align={...st.hiz};durum('Hizalama sunucuya kaydedildi.')}catch(e){durum('Kaydedilemedi: '+esc(e.message),true)}}
 else{yerelYaz();durum('Hizalama bu tarayıcıya kaydedildi. Dosyayı herkesle paylaşmak için "Sunucuya kaydet".')}
}
// ---------- arayüz ----------
function formYaz(){
 SURGU.forEach(([k])=>{const r=$('tr_r_'+k),n=$('tr_n_'+k);if(r)r.value=st.hiz[k];if(n&&document.activeElement!==n)n.value=+(+st.hiz[k]).toFixed(3)});
 const lr=$('tr_r_scale'),ln=$('tr_n_scale');if(lr)lr.value=Math.log10(st.hiz.scale);if(ln&&document.activeElement!==ln)ln.value=+st.hiz.scale.toFixed(4);
 const fl=$('tr_flip');if(fl)fl.checked=!!st.hiz.flip;
}
function ciz(){
 if(kutu.hidden)return;const p=st.p,k=st.kaynak,sv=A.sunucuVar;
 let h='<div class=tr-bas><b>Saha taraması</b><button id=tr_kapat title=Kapat>×</button></div>';
 if(!p){kutu.innerHTML=h+'<div class=not>Önce bir parsel seçin.</div>';$('tr_kapat').onclick=kapat;return}
 h+='<div class=not>Telefon ya da drone videosundan üretilmiş <b>Gaussian splat</b> dosyasını (.ply, .splat, .ksplat, .spz) bu parselin 3B sahnesine oturtun.</div>';
 if(sv){h+='<div class=tr-alt>Bu parselin taramaları</div>'+(st.liste.length?'<ul class=tr-liste>'+st.liste.map(s=>'<li class="'+(k&&k.id==s.id?'on':'')+'"><div><b>'+esc(s.name)+'</b><small>'+MB(s.size)+' · '+new Date(s.created).toLocaleDateString('tr')+(s.align?' · hizalı':'')+'</small></div><button data-ac="'+s.id+'">Aç</button><button data-sil="'+s.id+'" title="Sil">Sil</button></li>').join('')+'</ul>':'<div class=not>Kayıtlı tarama yok.</div>')}
 h+='<label class="dgm tam tr-dosya">Bilgisayardan aç<input type=file id=tr_dosya accept=".ply,.splat,.ksplat,.spz" hidden></label><div id=tr_durum class=not></div>';
 if(k&&st.dv){
  h+='<div class=tr-alt>Hizalama</div><div id=tr_boyut class=not></div><div class=tr-surgu>'+
   SURGU.map(([key,ad,a,b,s,u])=>'<label>'+ad+'</label><input type=range id=tr_r_'+key+' min='+a+' max='+b+' step='+s+'><span><input type=number id=tr_n_'+key+' step='+s+'>'+u+'</span>').join('')+
   '<label>Ölçek</label><input type=range id=tr_r_scale min=-2 max=2 step=0.002><span><input type=number id=tr_n_scale step=0.01 min=0.001>×</span></div>'+
   '<div class=tr-dg><button id=tr_ortala title="Taramanın ortasını parselin ortasına getirir">Parsele ortala</button><button id=tr_yer title="Taramanın en alt noktalarını zemine indirir">Yere oturt</button><button id=tr_sifir>Sıfırla</button></div>'+
   '<label class=tr-cb><input type=checkbox id=tr_flip> Ters çevir (baş aşağı görünüyorsa)</label>'+
   '<label class=tr-cb><input type=checkbox id=tr_zemin '+(st.zeminGizli?'checked':'')+'> Uydu zeminini ve komşu binaları gizle</label>'+
   '<label class=tr-cb><input type=checkbox id=tr_kutle '+(st.kutleGizli?'checked':'')+'> Önerilen yapı kütlesini gizle</label>'+
   '<div class=tr-dg><button id=tr_kaydet class=dgm>Hizalamayı kaydet</button>'+(sv&&k.tip=='yerel'?'<button id=tr_yukle class=dgm>Sunucuya kaydet ('+MB(k.size)+')</button>':'')+'<button id=tr_kaldir class=ikinci>Taramayı kapat</button></div>'+
   '<div class=not>Kırmızı çizgi ve beyaz köşe direkleri parsel sınırıdır: önce Yön ile döndürüp köşeleri, sonra Ölçek ile bir kenar uzunluğunu eşleyin.</div>';
 }
 h+='<details class=tr-nasil><summary>Tarama nasıl çekilir?</summary><ol>'+
  '<li><b>Çekim:</b> Telefonla parselin çevresinde yavaşça yürüyerek 1–3 dk video çekin (iki tur: göz hizası ve kollar yukarıda). Drone varsa 30–40 m yükseklikten parselin etrafında dairesel uçuş yeterli. Güneşli ama sert gölgesiz saatler en iyisidir.</li>'+
  '<li><b>Üretim:</b> NVIDIA ekran kartlı bir Windows bilgisayarda OOOSplat (açık kaynak) ile videoyu splat dosyasına dönüştürün. Kurulumdan sonra Ayarlar → Gizlilik bölümünden kullanım verisi gönderimini kapatın.</li>'+
  '<li><b>Temizleme:</b> playcanvas.com/supersplat/editor adresinde dosyayı açın, gökyüzü ve uzaktaki gürültüyü silin, <b>Export → .ply</b> (ya da daha küçük olan sıkıştırılmış .ply / .splat) olarak kaydedin.</li>'+
  '<li><b>Yerleştirme:</b> Buradan dosyayı açın, Parsele ortala → Yön → Ölçek ile köşeleri eşleyin, Hizalamayı kaydet. Ekibin de görmesi için Sunucuya kaydet.</li></ol></details>';
 kutu.innerHTML=h;
 $('tr_kapat').onclick=kapat;
 $('tr_dosya').onchange=e=>{const f=e.target.files[0];if(!f)return;const kk={tip:'yerel',file:f,name:f.name,size:f.size};
  const anahtar=st.p.id+'|'+f.name+'|'+f.size;ac(kk,URL.createObjectURL(f),yerelOku()[anahtar])};
 kutu.querySelectorAll('[data-ac]').forEach(b=>b.onclick=()=>{const s=st.liste.find(x=>x.id==b.dataset.ac);if(s)ac({tip:'sunucu',id:s.id,name:s.name,size:s.size},'api/scans/'+s.id+'/file',s.align)});
 kutu.querySelectorAll('[data-sil]').forEach(b=>b.onclick=async()=>{const s=st.liste.find(x=>x.id==b.dataset.sil);if(!s||!confirm('"'+s.name+'" taraması sunucudan silinsin mi?'))return;
  try{await j('scans/'+s.id,{method:'DELETE'});if(st.kaynak&&st.kaynak.id==s.id){await kaldir();st.kaynak=null}await listeYenile();ciz();durum('Silindi.')}catch(e){durum('Silinemedi: '+esc(e.message),true)}});
 if(k&&st.dv){
  SURGU.forEach(([key])=>{$('tr_r_'+key).oninput=e=>{st.hiz[key]=+e.target.value;uygula();formYaz()};
   $('tr_n_'+key).onchange=e=>{const v=parseFloat(String(e.target.value).replace(',','.'));if(Number.isFinite(v)){st.hiz[key]=v;uygula()}formYaz()}});
  $('tr_r_scale').oninput=e=>{st.hiz.scale=+(10**+e.target.value).toFixed(4);uygula();formYaz();boyutYaz()};
  $('tr_n_scale').onchange=e=>{const v=parseFloat(String(e.target.value).replace(',','.'));if(v>0){st.hiz.scale=v;uygula()}formYaz();boyutYaz()};
  $('tr_flip').onchange=e=>{st.hiz.flip=e.target.checked;uygula();yereOturt();boyutYaz()};
  $('tr_zemin').onchange=e=>{st.zeminGizli=e.target.checked;gorunurluk()};
  $('tr_kutle').onchange=e=>{st.kutleGizli=e.target.checked;gorunurluk()};
  $('tr_ortala').onclick=ortala;$('tr_yer').onclick=yereOturt;
  $('tr_sifir').onclick=()=>{st.hiz={...BOS};uygula();ortala();yereOturt();boyutYaz()};
  $('tr_kaydet').onclick=hizKaydet;if($('tr_yukle'))$('tr_yukle').onclick=sunucuyaKaydet;
  $('tr_kaldir').onclick=async()=>{await kaldir();st.kaynak=null;ciz()};
  formYaz();boyutYaz();
 }
}
async function ac_panel(){
 kutu.hidden=false;dugme.classList.add('on');
 const S=A.ucb&&A.ucb.sahne&&A.ucb.sahne();if(S&&(S.st.mod=='earth'||S.st.mod=='gercek'))S.mod('dis');
 ciz();await listeYenile();ciz();
 if(st.kaynak&&st.dv)durum('Açık: <b>'+esc(st.kaynak.name)+'</b>');
}
function kapat(){kutu.hidden=true;dugme.classList.remove('on')}
dugme.onclick=()=>kutu.hidden?ac_panel():kapat();
// ucb.js kancaları
A.taramaParsel=async p=>{
 if(st.p&&p&&st.p.id===p.id){gorunurluk();return}
 st.p=p;await kaldir();st.kaynak=null;st.liste=[];
 if(!kutu.hidden){ciz();await listeYenile();ciz()}
};
A.taramaMod=m=>{if(m=='earth'||m=='gercek')kapat()};
A.tarama={durum:()=>({acik:!!st.dv,kaynak:st.kaynak&&{tip:st.kaynak.tip,name:st.kaynak.name,id:st.kaynak.id},hiz:{...st.hiz},olcu:olc(),liste:st.liste.length})};
