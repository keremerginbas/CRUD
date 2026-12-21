#!/usr/bin/env node
// Kur / altın / TÜFE / konut endeksi kaynaklarının sınaması. Tek başına çalışır; sunucuya ve veritabanına dokunmaz.
//   node scripts/sina-kur.mjs
// Sunucunun kullandığı okuyucularla (server/kur.mjs) her kaynağa bir kez gider (TÜİK iki istek: liste + bülten),
// kaynak başına tek satır yazar: TAMAM / HATA ve son veri noktası.
// Çıkış kodu: birincil kaynaklardan (TCMB EVDS) biri başarısızsa 1, değilse 0. Yedekler (ECB, TÜİK) yalnız bilgi içindir.
// EVDS_API_KEY tanımlıysa (ortamda ya da .env içinde) önce resmî web servis denenir; hangi yoldan gidildiği son satırda yazar.
// Vekil sunucu arkasındaki bir makinede: NODE_USE_ENV_PROXY=1 node scripts/sina-kur.mjs
import {kurKaynak as K} from '../server/kur.mjs';
try{await import('dotenv/config')}catch{}

const ctx=K.yeniBaglam(12);
const bugun=new Date(Date.now()+3*3600e3).toISOString().slice(0,10),buAy=bugun.slice(0,7);
const ayEkle=(ay,n)=>{const no=Number(ay.slice(0,4))*12+Number(ay.slice(5,7))-1+n;return Math.floor(no/12)+'-'+String(no%12+1).padStart(2,'0')};
const pencere=ayEkle(buAy,-2)+'-01',oncekiAy=ayEkle(buAy,-1);
const tr=(x,n=2)=>Number(x).toLocaleString('tr-TR',{minimumFractionDigits:n,maximumFractionDigits:n});
const gun=iso=>iso.split('-').reverse().join('.');
const sonuc={birincil:{tamam:0,hata:0},yedek:{tamam:0,hata:0}};
const olcut={};   // kaynaklar arası kaba tutarlılık için

async function sina(ad,tur,calistir){
 const t0=Date.now();
 try{
  const ayrinti=await calistir();
  sonuc[tur].tamam++;
  console.log('TAMAM  '+ad.padEnd(40)+ayrinti+'  ['+((Date.now()-t0)/1000).toFixed(1)+' sn]');
 }catch(e){
  sonuc[tur].hata++;
  console.log('HATA   '+ad.padEnd(40)+String(e&&e.message||e));
 }
}

await sina('TCMB EVDS döviz alış kuru (günlük)','birincil',async()=>{
 const g=await K.cekKurGunluk(ctx,pencere,bugun);
 if(!g.length)throw Error('dolu gün yok');
 const son=g[g.length-1],ay=K.aylikOrtalama(g,x=>x.usdA).get(oncekiAy),ayEur=K.aylikOrtalama(g,x=>x.eurA).get(oncekiAy);
 if(ay){olcut.usd=ay.ort;olcut.eur=ayEur.ort}
 return gun(son.tarih)+': USD '+tr(son.usdA,4)+' · EUR '+tr(son.eurA,4)+(ay?' | '+oncekiAy+' ortalaması USD '+tr(ay.ort,4)+' ('+ay.gun+' gün)':' | '+oncekiAy+' için gün yok');
});

await sina('TCMB EVDS altın (BİST kapanış, TL/kg)','birincil',async()=>{
 const g=await K.cekAltinGunluk(ctx,pencere,bugun);
 if(!g.length)throw Error('dolu gün yok');
 const son=g[g.length-1],ay=K.aylikOrtalama(g,x=>x.tlKg/1000).get(oncekiAy);
 return gun(son.tarih)+': '+tr(son.tlKg/1000)+' TL/gr'+(ay?' | '+oncekiAy+' ortalaması '+tr(ay.ort)+' TL/gr ('+ay.gun+' gün)':' | '+oncekiAy+' için gün yok');
});

await sina('TCMB EVDS TÜFE (TÜİK, 2025=100)','birincil',async()=>{
 const v=await K.cekTufe(ctx),aylar=[...v.keys()].sort();
 if(aylar.length<240)throw Error('seri kısa: '+aylar.length+' ay');
 const y2025=aylar.filter(a=>a.startsWith('2025-')).map(a=>v.get(a)),ort=y2025.reduce((x,y)=>x+y,0)/(y2025.length||1),son=aylar[aylar.length-1];
 if(y2025.length!==12||Math.abs(ort-100)>0.5)throw Error('2025 ortalaması 100 değil ('+tr(ort)+')');
 const yil=v.get(ayEkle(son,-12));
 return son+': '+tr(v.get(son))+(yil?' (yıllık %'+tr((v.get(son)/yil-1)*100)+')':'')+' | '+aylar[0]+' → '+son+', '+aylar.length+' ay';
});

await sina('TCMB EVDS Konut Fiyat Endeksi','birincil',async()=>{
 const v=await K.cekKfe(ctx),aylar=[...v.keys()].sort();
 if(aylar.length<190)throw Error('seri kısa: '+aylar.length+' ay');
 const son=aylar[aylar.length-1],s=v.get(son),yil=v.get(ayEkle(son,-12));
 if(!(s.TR>0))throw Error(son+' için Türkiye değeri yok');
 return son+': Türkiye '+tr(s.TR)+(yil&&yil.TR?' (yıllık %'+tr((s.TR/yil.TR-1)*100)+')':'')+' | '+Object.keys(s).length+'/'+K.KFE_KODLARI.length+' seri dolu, '+aylar.length+' ay';
});

await sina('TCMB EVDS konut birim fiyatı (il)','birincil',async()=>{
 const v=await K.cekBirimFiyat(ctx),d=[...v.keys()].sort();
 if(d.length<60)throw Error('seri kısa: '+d.length+' çeyrek');
 const son=d[d.length-1],s=v.get(son);
 if(!(s.TR>0))throw Error(son+' için Türkiye değeri yok');
 return son+': Türkiye '+tr(s.TR,1)+' TL/m² · İstanbul '+(s.IST?tr(s.IST,1):'—')+' | '+(Object.keys(s).length-1)+'/81 il dolu, '+d.length+' çeyrek';
});

await sina('ECB referans kuru (yedek)','yedek',async()=>{
 const v=await K.cekEcbKur(ctx,ayEkle(buAy,-3)),aylar=[...v.keys()].sort();
 if(!aylar.length)throw Error('ay yok');
 const son=aylar[aylar.length-1],k=v.get(son);
 const fark=son===oncekiAy&&olcut.usd?' | TCMB alış ortalamasına göre fark USD %'+tr((k.usd/olcut.usd-1)*100)+' · EUR %'+tr((k.eur/olcut.eur-1)*100):'';
 return son+' ortalaması: USD '+tr(k.usd,4)+' · EUR '+tr(k.eur,4)+fark;
});

await sina('TÜİK TÜFE bülteni (yedek)','yedek',async()=>{
 const b=await K.cekTuikTufe(ctx);
 return b.donem+' ('+b.ay+'): aylık %'+tr(b.aylikYuzde)+(b.yillikYuzde!=null?' · yıllık %'+tr(b.yillikYuzde):'');
});

const anahtar=Boolean((process.env.EVDS_API_KEY||'').trim());
console.log('\nEVDS erişim yolu: '+(ctx.evdsYol||'kurulamadı')+(anahtar?(ctx.resmiHata?' — resmî web servis yanıtı kullanılamadı ('+ctx.resmiHata+'); arayüz ucuna dönüldü':' (EVDS_API_KEY ile)'):' (EVDS_API_KEY tanımlı değil)'));
console.log('Birincil: '+sonuc.birincil.tamam+' tamam, '+sonuc.birincil.hata+' hata · Yedek: '+sonuc.yedek.tamam+' tamam, '+sonuc.yedek.hata+' hata · toplam '+ctx.istek+' istek');
process.exit(sonuc.birincil.hata?1:0);
