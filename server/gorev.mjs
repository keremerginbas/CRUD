// Arka plan görevleri: düzenli çalışan işler (Resmî Gazete taraması, portföy kontrolü, kur güncelleme…) tek yerden yönetilir.
// - Aynı görev üst üste binmez; hata sunucuyu düşürmez; son durum /api/gorev/durum ile izlenir; elle tetiklenebilir.
// - XRE_GOREVLER=false ile tüm zamanlanmış görevler kapatılır (test / geliştirme).
const gorevler=new Map();
const acik=()=>process.env.XRE_GOREVLER!=='false';

// gorevKaydet('ad',{aciklama, aralikDk, ilkGecikmeSn, saat:'03:30' (isteğe bağlı: günde bir, yerel saat), calistir: async(ctx)=>ozet})
export function gorevKaydet(ad,{aciklama='',aralikDk=0,ilkGecikmeSn=60,saat=null,calistir}){
 const g={ad,aciklama,aralikDk,saat,calistir,calisiyor:false,son:null,sonSure_ms:null,sonHata:null,sonOzet:null,sayac:0,sonraki:null,zamanlayici:null};
 gorevler.set(ad,g);
 if(!acik())return g;
 const planla=ms=>{clearTimeout(g.zamanlayici);g.sonraki=new Date(Date.now()+ms).toISOString();g.zamanlayici=setTimeout(async()=>{await gorevCalistir(ad).catch(()=>{});planla(sonrakiMs(g))},ms);g.zamanlayici.unref?.()};
 planla(saat?Math.min(saateKadarMs(saat),Math.max(ilkGecikmeSn*1000,saateKadarMs(saat))):ilkGecikmeSn*1000);
 return g;
}
function saateKadarMs(saat){const [h,m]=String(saat).split(':').map(Number),s=new Date(),hedef=new Date(s);hedef.setHours(h||0,m||0,0,0);if(hedef<=s)hedef.setDate(hedef.getDate()+1);return hedef-s}
function sonrakiMs(g){return g.saat?saateKadarMs(g.saat):Math.max(1,g.aralikDk)*60000}

export async function gorevCalistir(ad,parametre){
 const g=gorevler.get(ad);if(!g)throw Error('Görev yok: '+ad);
 if(g.calisiyor)return {atlandi:true,neden:'zaten çalışıyor'};
 g.calisiyor=true;g.sonHata=null;const t0=Date.now();
 try{g.sonOzet=await g.calistir(parametre||{})??null;return g.sonOzet}
 catch(e){g.sonHata=e.message;console.error('[GÖREV '+ad+']',e.message);throw e}
 finally{g.calisiyor=false;g.son=new Date().toISOString();g.sonSure_ms=Date.now()-t0;g.sayac++}
}
export function gorevDurum(){
 return [...gorevler.values()].map(g=>({ad:g.ad,aciklama:g.aciklama,aralikDk:g.aralikDk||null,saat:g.saat,calisiyor:g.calisiyor,son:g.son,sonSure_ms:g.sonSure_ms,sonHata:g.sonHata,sonOzet:g.sonOzet,calismaSayisi:g.sayac,sonraki:acik()?g.sonraki:null}));
}
export function installGorev(app){
 app.get('/api/gorev/durum',(_req,res)=>res.json({zamanlama:acik(),gorevler:gorevDurum()}));
 app.post('/api/gorev/calistir/:ad',(req,res)=>{
  const ad=String(req.params.ad);if(!gorevler.has(ad))return res.status(404).json({error:'Görev bulunamadı.'});
  if(gorevler.get(ad).calisiyor)return res.json({ok:true,baslatildi:false,neden:'zaten çalışıyor'});
  gorevCalistir(ad,req.body||{}).catch(()=>{});res.json({ok:true,baslatildi:true});
 });
}
