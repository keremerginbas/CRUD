/* Arayüz davranışları: metin kalabalığını azaltma (uzun açıklamalar özet + "devamı"), sürüklenebilir panel
   genişliği, telefonda aşağıdan açılan kart/panel, açıklama göster/gizle tercihi. Tüm paneller için geneldir:
   yeni eklenen içerik MutationObserver ile otomatik işlenir. */
(function(){
const A=window.A,$=A.$,map=A.map,kok=document.documentElement,LS='ta_arayuz';
const ayar=Object.assign({acik:false,panelW:360},JSON.parse(localStorage.getItem(LS)||'{}'));
const kaydet=()=>localStorage.setItem(LS,JSON.stringify(ayar));
kok.style.setProperty('--panel-w',ayar.panelW+'px');
document.body.classList.toggle('aciklama-acik',ayar.acik);
A.arayuz={aciklama:v=>{ayar.acik=v;kaydet();document.body.classList.toggle('aciklama-acik',v)},ayar};
// ---------- uzun açıklamaları kısalt ----------
const SINIR=120;
function kisalt(el){
 if(el.dataset.kisa||el.closest('table,.uyari-k,.k-sonuc,.k-beyan,#durum,.cv-risk,.dg-t'))return;
 const metin=el.textContent.trim();if(metin.length<=SINIR||el.querySelector('input,select,button,textarea,table,ul,ol'))return;
 el.dataset.kisa='1';el.classList.add('kisaltilmis');
 const b=document.createElement('button');b.type='button';b.className='devam';b.textContent='devamı';b.setAttribute('aria-expanded','false');
 b.onclick=e=>{e.stopPropagation();const ac=!el.classList.contains('acildi');el.classList.toggle('acildi',ac);b.textContent=ac?'kısalt':'devamı';b.setAttribute('aria-expanded',ac)};
 el.appendChild(b);
}
const tara=kap=>kap.querySelectorAll('.not,.uy,.nasil p').forEach(kisalt);
const gozlem=new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.nodeType==1){if(n.matches&&n.matches('.not,.uy'))kisalt(n);tara(n)}});
['pgov','kart','imarM','koordM'].forEach(id=>{const e=$(id);if(e){tara(e);gozlem.observe(e,{childList:true,subtree:true})}});
// modallar sonradan eklenebilir: gövdeyi de izle (yalnız doğrudan çocuklar)
new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.nodeType==1&&/^(imarM|koordM)$/.test(n.id)){tara(n);gozlem.observe(n,{childList:true,subtree:true})}}).observe(document.body,{childList:true});
// ---------- sürüklenebilir panel genişliği (masaüstü) ----------
const panel=$('panel');
if(panel){
 const tut=document.createElement('div');tut.id='panel_tut';tut.title='Paneli genişlet / daralt (çift tık: varsayılan)';panel.appendChild(tut);
 let bas=null;
 tut.addEventListener('pointerdown',e=>{bas={x:e.clientX,w:panel.getBoundingClientRect().width};tut.setPointerCapture(e.pointerId);document.body.classList.add('suruk')});
 tut.addEventListener('pointermove',e=>{if(!bas)return;const w=Math.round(Math.min(Math.max(bas.w+e.clientX-bas.x,280),Math.min(720,innerWidth*.6)));kok.style.setProperty('--panel-w',w+'px');ayar.panelW=w});
 const bit=()=>{if(!bas)return;bas=null;document.body.classList.remove('suruk');kaydet();map.invalidateSize()};
 tut.addEventListener('pointerup',bit);tut.addEventListener('pointercancel',bit);
 tut.addEventListener('dblclick',()=>{ayar.panelW=360;kok.style.setProperty('--panel-w','360px');kaydet();map.invalidateSize()});
}
// ---------- telefonda kart: tutamaçla küçült / büyüt ----------
const kart=$('kart'),mobil=matchMedia('(max-width:820px)');
if(kart){
 const sap=document.createElement('button');sap.type='button';sap.id='kart_sap';sap.setAttribute('aria-label','Kartı küçült ya da büyüt');kart.prepend(sap);
 sap.onclick=()=>kart.classList.toggle('dar');
 let y0=null;
 kart.addEventListener('touchstart',e=>{if(e.target==sap||e.target.closest('.bs'))y0=e.touches[0].clientY},{passive:true});
 kart.addEventListener('touchend',e=>{if(y0==null)return;const d=e.changedTouches[0].clientY-y0;y0=null;if(d>40)kart.classList.add('dar');else if(d<-40)kart.classList.remove('dar')},{passive:true});
 // kart içeriği yenilenince tutamaç korunur
 new MutationObserver(()=>{if(!kart.contains(sap))kart.prepend(sap)}).observe(kart,{childList:true});
}
// ---------- telefonda panel açılınca harita alanını yeniden ölç ----------
mobil.addEventListener('change',()=>setTimeout(()=>map.invalidateSize(),60));
// telefonda parsel seçilince paneli kapat, kart görünsün
A.parselDinle&&A.parselDinle(p=>{if(p&&matchMedia('(max-width:640px)').matches){$('app').classList.add('kapali');setTimeout(()=>map.invalidateSize(),60)}});
addEventListener('resize',()=>{clearTimeout(A._rz);A._rz=setTimeout(()=>map.invalidateSize(),120)});
// ---------- Bilgi panelinde açıklama tercihi ----------
const eski=A.PNL.hak;
A.PNL.hak=el=>{eski&&eski(el);el.insertAdjacentHTML('afterbegin','<label class=tercih><input type=checkbox id=ar_acik '+(ayar.acik?'checked':'')+'> Açıklamaları hep tam göster</label>');$('ar_acik').onchange=e=>A.arayuz.aciklama(e.target.checked)};
})();
