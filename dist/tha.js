/* THA kilidi (ana sayfa): sunucudaki V16 THA koruması etkinse THA verisi ve karoları yalnız şifre girildikten sonra
   (15 dakikalık izinle) /api/xre16/tha/files/ üzerinden açılır. Şifre sunucuda doğrulanır; tarayıcıda saklanmaz. */
(function(){
const A=window.A,$=A.$,esc=A.esc,P='api/xre16/tha';
const st={kilitli:null,bitis:0,zaman:null};
const THA_KATMAN=ad=>/^THA /.test(ad);
const korumali=u=>/(^|\/)tiles\/(deg|deg_512|deg_1024|z17_deg|z17_onc|z17_paf)\//.test(u)||/data\/(bos_tha|tha_ekim)\.json/.test(u);
const kok=()=>AYAR.THA||'./';
// karo adreslerini kilit durumuna göre değiştir
function karolar(acik){
 Object.entries(A.katmanlar||{}).forEach(([ad,g])=>{if(!THA_KATMAN(ad))return;g.l.forEach(l=>{if(!l.setUrl||!l._url)return;
  const u=l._orjUrl||(l._orjUrl=l._url);if(!korumali(u))return;l.setUrl(acik?P+'/files/'+u.replace(/^(\.\/|https?:\/\/[^/]+\/)?/,'').replace(/^.*?(tiles\/)/,'$1'):u)})});
}
// THA veri yükleyicisi: açıkken korumalı uçtan
const eskiVeri=A.thaVeri;
A.thaVeri=()=>{
 if(st.kilitli===false){
  const al=f=>fetch(P+'/files/data/'+f,{credentials:'same-origin'}).then(r=>{if(r.status==403){kilitle();throw Error('THA kilidi kapandı, şifreyi yeniden girin.')}if(!r.ok)throw Error('THA verisi '+r.status);return r.json()});
  if(!A.veri.thaK)A.veri.thaK=Promise.all([al('bos_tha.json'),al('tha_ekim.json').catch(()=>({}))]).then(([D,E])=>{if(!A.G){A.G={};D.forEach((r,i)=>{const k=Math.floor(r[0]*20)+'_'+Math.floor(r[1]*20);(A.G[k]=A.G[k]||[]).push(i)})}return{D,E}}).catch(e=>{delete A.veri.thaK;throw e});
  return A.veri.thaK;
 }
 return eskiVeri();
};
function ac(kalan){
 st.kilitli=false;st.bitis=Date.now()+kalan;karolar(true);
 clearTimeout(st.zaman);st.zaman=setTimeout(kilitle,Math.max(1000,kalan));
 Object.entries(A.katmanlar||{}).forEach(([ad,g])=>{if(THA_KATMAN(ad)&&g.on)g.l.forEach(l=>l.redraw&&l.redraw())});
}
function kilitle(){
 if(st.kilitli===null)return;st.kilitli=true;karolar(false);delete A.veri.thaK;A.G=null;clearTimeout(st.zaman);
 if(document.querySelector('#ray button[data-t=tha].on'))A.panel('tha');
}
async function durum(){
 try{const r=await fetch(P+'/status',{credentials:'same-origin'});
  if(r.status==404){st.kilitli=null;return}       // V16 kurulu değil: THA eskisi gibi açık
  const d=await r.json().catch(()=>({}));if(d.remaining>0)ac(d.remaining);else{st.kilitli=true;karolar(false)}
 }catch(e){}
}
// sunucu.js bu dosyadan sonra yüklenir: tüm betikler hazır olunca bağlantıyı bekle
addEventListener('load',()=>(A.sunucuHazir||Promise.resolve()).then(()=>A.sunucuVar&&durum()));
// THA paneli: kilitliyse şifre ekranı
const eskiPanel=A.PNL.tha;
A.PNL.tha=async el=>{
 if(st.kilitli===null&&A.sunucuVar){el.innerHTML='<div class=not>THA erişimi denetleniyor…</div>';await durum()}
 if(st.kilitli!==true){try{return await eskiPanel(el)}catch(e){el.innerHTML='<div class=hata>THA verisi yüklenemedi ('+esc(e.message)+').</div>';return}}
 el.innerHTML='<div class=tha-kilit><div class=tk-ikon>🔒</div><h3>THA alanları şifreli</h3><div class=not>Tescil harici alanlar yalnız yetkili kullanıcılara açıktır. Yönetici şifresini girin; erişim 15 dakika açık kalır.</div>'+
  '<form id=tk_form autocomplete=off><input type=password id=tk_sifre placeholder="THA şifresi" autocomplete=off required maxlength=128><button class="dgm tam" style="margin-top:8px">Aç</button></form><div id=tk_d class=hata style="margin-top:6px"></div></div>';
 setTimeout(()=>$('tk_sifre')&&$('tk_sifre').focus(),50);
 $('tk_form').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;$('tk_d').textContent='';
  try{const r=await fetch(P+'/unlock',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-XRE-THA':'16'},body:JSON.stringify({password:$('tk_sifre').value})});
   const d=await r.json().catch(()=>({}));
   if(r.ok&&d.remaining>0){ac(d.remaining);A.durum('THA erişimi 15 dakika açık');A.panel('tha')}
   else{$('tk_d').textContent=r.status==429?(d.error||'Çok fazla deneme. Biraz sonra tekrar deneyin.'):r.status==503?'Sunucuda THA şifresi tanımlı değil.':'Şifre hatalı.';b.disabled=false;$('tk_sifre').select()}
  }catch(x){$('tk_d').textContent='Sunucuya ulaşılamadı.';b.disabled=false}};
};
// kilitliyken THA katmanı açılmak istenirse şifre ekranına yönlendir
const eskiKatAc=A.katAc;
A.katAc=(ad,v)=>{if(v&&THA_KATMAN(ad)&&st.kilitli===true){A.panel('tha');return}eskiKatAc(ad,v)};
A.thaKilit={durum:()=>({...st}),kilitle:async()=>{try{await fetch(P+'/lock',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-XRE-THA':'16'},body:'{}'})}catch(e){}kilitle()}};
})();
