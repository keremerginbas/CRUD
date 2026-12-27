// Belediye kent bilgi sistemleri (Netcad NetGIS / KEOS) üzerinden parselin imar bilgisini çeker.
// Herkese açık KEOS sayfasının kullandığı servisler kullanılır: sayfa açılır (oturum çerezi + SessionId),
// tablolar keşfedilir, parsel TKGM mahalle kimliği + ada + parsel ile bulunur, imar planı katmanları
// parsel geometrisiyle kesiştirilir. İstekler parsel başına ve önbellekli yapılır; toplu indirme yapılmaz.
import {placeKey} from './market.mjs';
import {readFileSync} from 'node:fs';

const UA='Mozilla/5.0 (compatible; XRE-Parsel-Sorgu/1.0; parsel imar sorgusu)';
const T_ISTEK=25000;
// Bilinen KEOS adresleri (ilçe anahtarı → kök). Listede olmayan ilçeler için yaygın adres kalıpları denenir.
export const KEOS_BILINEN={
 'ankara|etimesgut':'https://keos.etimesgut.bel.tr',
 'mersin|mezitli':'https://keos.mezitli.bel.tr',
 'kocaeli|darica':'https://keos.darica.bel.tr',
 'ankara|polatli':'https://keos.polatli.bel.tr',
 'bursa|nilufer':'https://webgis.nilufer.bel.tr',
 'istanbul|beylikduzu':'https://webgis.beylikduzu.bel.tr'
};
const WS_ADAY=['EIMAR6','IMAR6','EIMAR','IMAR','KEOS6','KEOS','REHBER6','REHBER','KENTREHBERI'];
const asc=s=>placeKey(s).replace(/\s+/g,'');
const xmlEsc=s=>String(s).replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
const unesc=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');

const siteCache=new Map();   // kök → {ok, ws, sid, cookie, tables, until}
const yokCache=new Map();    // ilçe → zaman (bulunamadı)
const parselCache=new Map(); // anahtar → {data, until}

async function al(url,opt={}){
 const ac=new AbortController(),t=setTimeout(()=>ac.abort(),opt.timeout||T_ISTEK);
 try{return await fetch(url,{...opt,signal:ac.signal,redirect:'follow',headers:{'User-Agent':UA,...(opt.headers||{})}})}finally{clearTimeout(t)}
}
// KEOS sayfasını açıp oturum bilgilerini al
async function oturum(kok,ws){
 const r=await al(kok+'/keos/'+(ws?'?p='+encodeURIComponent(ws):''),{timeout:15000});
 if(!r.ok)throw Error('KEOS sayfası '+r.status);
 const html=await r.text();
 const m=html.match(/_startupParameters\s*=\s*(\{.*?\})\s*<\/script>/s);if(!m)throw Error('KEOS başlangıç bilgisi yok');
 let p;try{p=JSON.parse(m[1])}catch{throw Error('KEOS başlangıç bilgisi okunamadı')}
 const cookie=(r.headers.getSetCookie?.()||[]).map(c=>c.split(';')[0]).join('; ');
 const netgis=String(p.WebgisUrl||'').startsWith('http')?p.WebgisUrl:kok+'/Netgis7';
 return {sid:p.SessionId,ws:p.Workspace,netgis,cookie,kok};
}
async function runxml(o,ws,servis,data){
 const body=new URLSearchParams({WorkSpace:ws,ServiceName:servis,SessionId:o.sid,DataXML:data,ServiceDependency:''});
 const r=await al(o.netgis+'/ncwebgisservice.asmx/RunXML',{method:'POST',body,headers:{'Content-Type':'application/x-www-form-urlencoded; charset=UTF-8','X-Requested-With':'XMLHttpRequest',Referer:o.kok+'/keos/',Cookie:o.cookie}});
 if(!r.ok)throw Error('NetGIS '+r.status);
 const t=await r.text();const i=t.indexOf('>',t.indexOf('<string'));return unesc(t.slice(i+1,t.lastIndexOf('</string>')));
}
function tablolar(xml){
 return [...xml.matchAll(/<Table>([\s\S]*?)<\/Table>/g)].map(m=>{
  const name=(m[1].match(/<TableName>(.*?)<\/TableName>/)||[])[1]||'';
  return {name,layer:name.split('.').pop(),fields:[...new Set([...m[1].matchAll(/<FieldName>(.*?)<\/FieldName>/g)].map(x=>x[1].toLowerCase()))]};
 });
}
// Belediye kökünü bul, çalışma alanlarını gez, kullanılacak katmanları seç
async function site(kok){
 const c=siteCache.get(kok);if(c&&c.until>Date.now())return c;
 const base=await oturum(kok);
 const out={ok:false,kok,katman:{},until:Date.now()+6*3600e3};
 const wsler=[...new Set([base.ws,...WS_ADAY].filter(Boolean))];
 for(const ws of wsler){
  let o=base;
  try{
   if(ws!==base.ws)o=await oturum(kok,ws);
   const t=tablolar(await runxml(o,ws,'NCDD.NCDDSERVICES','<NETCADWEBSERVICES><NCDD><METHOD>GETTABLES</METHOD></NCDD></NETCADWEBSERVICES>'));
   if(!t.length)continue;
   const has=(tb,...f)=>f.every(x=>tb.fields.includes(x));
   for(const tb of t){
    const k=out.katman,ek=(tur,puan)=>{if(!k[tur]||k[tur].puan<puan)k[tur]={ws,o,layer:tb.layer,fields:tb.fields,puan}};
    if(has(tb,'ada','parsel')){let p=1;if(tb.fields.includes('mahalleref'))p+=2;['emsal','kaks','taks','insaat_nizami','tapualan','tapucinsaciklama'].forEach(f=>{if(tb.fields.includes(f))p+=1});ek('parsel',p)}
    if(tb.fields.some(f=>/fonksiyon/.test(f))&&tb.fields.some(f=>/kat_adedi|hmaks|emsal|kaks|taks/.test(f)))ek('plan',/1000/.test(tb.layer)?3:2);
    if(tb.fields.some(f=>/plannotu|plan_notu/.test(f)))ek('kisit',1);
    if(has(tb,'katadedi')||has(tb,'kat_adedi','daire_sayisi')||(tb.fields.includes('daire_sayisi')&&tb.fields.includes('parsel_id')))ek('yapi',1);
   }
  }catch(e){/* bu çalışma alanı yok ya da kapalı */}
 }
 out.ok=Boolean(out.katman.parsel);
 siteCache.set(kok,out);return out;
}
const kayitlar=xml=>[...xml.matchAll(/<(?:Record|gml:featureMember)[^>]*>([\s\S]*?)<\/(?:Record|gml:featureMember)>/g)].map(m=>{
 const d={};for(const x of m[1].matchAll(/<([a-zA-Z_][\w]*)>([^<]*)<\/\1>/g)){const k=x[1].toLowerCase();if(!(k in d))d[k]=x[2].trim()}
 const g=m[1].match(/<gml:coordinates[^>]*>([^<]*)<\/gml:coordinates>/);if(g)d.__koord=g[1].trim();
 const sr=m[1].match(/srsName="([^"]+)"/);if(sr)d.__srs=sr[1];
 return d;
});
const esit=(f,v)=>`<PropertyIsEqualTo regularExpressions="false"><PropertyName>${f}</PropertyName><Literal>${xmlEsc(v)}</Literal></PropertyIsEqualTo>`;
async function getinfo(K,filtre,geom=false,max=20){
 const q=`<GetInfo version="2.0"><LayerName>${K.layer}</LayerName><Filter><And>${filtre}</And></Filter><MaxRecordCount>${max}</MaxRecordCount></GetInfo>`;
 return kayitlar(await runxml(K.o,K.ws,geom?'CONMAN.GETINFOEX':'CONMAN.GETINFO',geom?`<GetInfoEx version="2.0">${q}</GetInfoEx>`:q));
}
const temiz=d=>Object.fromEntries(Object.entries(d).filter(([k,v])=>v&&v!=='-'&&!k.startsWith('__')&&!/^(m_|user_|nc_|geo_|upsert|objectid$|fid$|gml$|netcad_pl|sistemkayit|zeminid)/.test(k)));
const sayi=v=>{if(v==null||v==='')return null;const m=String(v).replace(',','.').match(/-?\d+(\.\d+)?/);return m?Number(m[0]):null};
const fonk=s=>String(s||'').replace(/^PL_/i,'').replace(/_/g,' ').toLocaleLowerCase('tr-TR').replace(/(^|\s)\S/g,c=>c.toLocaleUpperCase('tr-TR'));
// ---------- KEOS e-İmar modülü (/imardurumu): belediyenin imar durumu raporu ----------
// service/imarsvc.aspx?type=adaparsel → parsel kimliği; imar.aspx?parselid= → rapor (TAKS, KAKS, kat, nizam, çekmeler, plan).
export const EIMAR_BILINEN={'ankara|akyurt':'http://keos.akyurt.bel.tr/imardurumu'};
// Türkiye geneli doğrulanmış liste (scripts/keos-tara.mjs ile üretilir): ilçe → KEOS kökü / e-İmar kökü.
// Listede olmayan belediyeler için adres tahmini yapılmaz (BELEDIYE_PROBE=true ile açılabilir): yavaşlık ve yanlış eşleşme olmasın.
// Sunucu kendi kendini günceller: haftalık tarama (server/belediye-tara.mjs) sonucu veri klasörüne belediye-liste.json yazar;
// açılışta bu dosya depodaki listeden yeniyse o kullanılır. Böylece liste elle bakım istemez.
const listeOku=d=>{try{const j=JSON.parse(readFileSync(d,'utf8'));return Array.isArray(j.belediyeler)?j:null}catch{return null}};
const DATA_LISTE=(process.env.XRE_DATA_DIR||'./data')+'/belediye-liste.json';
const paket=listeOku(new URL('./keos-liste.json',import.meta.url))||{belediyeler:[]},calisan=listeOku(DATA_LISTE);
export const LISTE=calisan&&String(calisan.guncelleme||'')>=String(paket.guncelleme||'')?calisan:paket;
const LK=new Map(),LE=new Map();
function haritalariKur(){
 LK.clear();LE.clear();
 for(const b of LISTE.belediyeler||[]){const k=asc(b.il)+'|'+(b.ilce==='*'?'*':asc(b.ilce));if(b.keos&&!LK.has(k))LK.set(k,b.keos);if(b.eimar&&!LE.has(k))LE.set(k,b.eimar)}
 for(const [k,v] of Object.entries(KEOS_BILINEN))if(!LK.has(k))LK.set(k,v);
 for(const [k,v] of Object.entries(EIMAR_BILINEN))if(!LE.has(k))LE.set(k,v);
}
haritalariKur();
// Çalışırken yeni listeyi devreye alır (yeniden başlatma gerekmez).
export function listeYenile(yeni){
 for(const k of Object.keys(LISTE))delete LISTE[k];Object.assign(LISTE,yeni);haritalariKur();siteCache.clear();yokCache.clear();
}
export const listeDosyasi=DATA_LISTE;
const TAHMIN=process.env.BELEDIYE_PROBE==='true';
// ilçenin kendi kaydı yoksa büyükşehir/il belediyesinin sistemi (il|*) denenir; mahalle adı eşleşmezse sonuç verilmez
const ilYedek=(M,ik)=>M.has(ik)?M.get(ik):M.get(ik.split('|')[0]+'|*')||null;
const eimarYok=new Map(),eimarKok=new Map();
// Yeni e-İmar sürümleri her istekte aynı değerli svc_nonce çerezi + X-Service-Nonce başlığı ister (sayfanın kendi betiği de böyle yapar).
const NONCE='xre'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
async function metin(url,timeout=15000){
 const r=await al(url,{timeout,headers:{Cookie:'svc_nonce='+NONCE,'X-Service-Nonce':NONCE,'X-Requested-With':'XMLHttpRequest'}});if(!r.ok)throw Error('e-İmar '+r.status);
 const ct=(r.headers.get('content-type')||'').toLowerCase(),buf=Buffer.from(await r.arrayBuffer());
 const cs=/charset=(utf-?8)/.test(ct)?'utf-8':/charset=(iso-8859-9|windows-1254)/.test(ct)?'windows-1254':null;
 if(cs)return new TextDecoder(cs).decode(buf);
 const u=new TextDecoder('utf-8',{fatal:false}).decode(buf);return u.includes('�')?new TextDecoder('windows-1254').decode(buf):u;
}
async function eimarBul(ik,d){
 if(ilYedek(LE,ik))return ilYedek(LE,ik);
 if(!TAHMIN)return null;
 if(eimarKok.has(ik))return eimarKok.get(ik);
 if(eimarYok.get(ik)>Date.now())return null;
 const aday=[`https://keos.${d}.bel.tr/imardurumu`,`http://keos.${d}.bel.tr/imardurumu`,`https://eimar.${d}.bel.tr/imardurumu`,`http://eimar.${d}.bel.tr/imardurumu`,`https://webgis.${d}.bel.tr/imardurumu`,`https://kbs.${d}.bel.tr/imardurumu`,`https://www.${d}.bel.tr/imardurumu`];
 const sonuc=await Promise.all(aday.map(async k=>{try{const t=await metin(k+'/service/imarsvc.aspx?type=tapuMahalle',8000);return /^\s*\[/.test(t)&&/TAPU_MAH_ADI/.test(t)?k:null}catch{return null}}));
 const k=sonuc.find(Boolean)||null;
 if(k)eimarKok.set(ik,k);else eimarYok.set(ik,Date.now()+24*3600e3);
 return k;
}
const etiketTemiz=s=>s.replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n)).replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
function eimarRaporOku(html){
 const alan={};
 for(const m of html.matchAll(/divTableCellLabel[^>]*>([\s\S]*?)<\/div>\s*<div class="divTableCell divTableContent">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>\s*<\/div>/g)){
  const k=etiketTemiz(m[1]).replace(/\(\s*\d+\s*\)/g,'').replace(/\s+$/,'').toLocaleLowerCase('tr-TR');const v=etiketTemiz(m[2]);
  if(k&&!(k in alan))alan[k]=v;
 }
 const fonks=[...new Set([...html.matchAll(/class='fonksiyonalani'[\s\S]*?<span[^>]*>([^<]+)<\/span>/g)].map(m=>etiketTemiz(m[1])).filter(Boolean))];
 return {alan,fonks};
}
async function eimarSorgu(kok,{ada,parsel,mahalle}){
 const liste=JSON.parse(await metin(kok+'/service/imarsvc.aspx?type=adaparsel&adaparsel='+encodeURIComponent(ada+'/'+parsel)+'&tmahalle=&tamKelimeAra=1'));
 const tam=(Array.isArray(liste)?liste:[]).filter(x=>String(x.ADAPARSEL).replace(/\s/g,'')===ada+'/'+parsel);
 const esle=mahalle?tam.filter(x=>x.TAPU_MAH_ADI&&placeKey(x.TAPU_MAH_ADI)===placeKey(mahalle)):[];
 const sec=esle.length===1?esle[0]:tam.filter(x=>x.TAPU_MAH_ADI).length===1&&!mahalle?tam.find(x=>x.TAPU_MAH_ADI):null;
 if(!sec)return {bulundu:false,adaylar:tam.map(x=>x.TAPU_MAH_ADI).filter(Boolean)};
 const url=kok+'/imar.aspx?parselid='+sec.OBJECTID,html=await metin(url,20000),{alan,fonks}=eimarRaporOku(html);
 let notlar=[];try{const n=JSON.parse(await metin(kok+'/service/imarsvc.aspx?type=ozelnot&parselid='+sec.OBJECTID,10000));notlar=(Array.isArray(n)?n:[]).map(x=>x.SINIR_PLANNOTU).filter(Boolean).map(String).slice(0,6)}catch{}
 const g=k=>{const v=alan[k];return v&&v!=='-'?v:null};
 const pf=g('plan fonksiyonu'),planYok=/mevcut değil/i.test(pf||'');
 return {bulundu:true,url,alan,ozet:{planYok,
  fonksiyon:fonks[0]||(planYok?'İmar planı yok (1/1000 uygulama planı dışında)':null),digerFonksiyonlar:fonks.slice(1),kat:sayi(g('kat adedi')),nizam:g('inşaat nizamı'),taks:sayi(g('t.a.k.s.')),emsal:sayi(g('k.a.k.s (emsal)')??g('k.a.k.s.')??g('emsal')),
  hmax:sayi(g('bina yüksekliği')),onBahce:sayi(g('ön bahçe')),yanBahce:sayi(g('yan bahçe')),arkaBahce:sayi(g('arka bahçe')),binaDerinligi:sayi(g('bina derinliği')),
  planAdi:g("mer'i imar planı"),olcek:g('ölçeği'),meclisTarihi:g('ilçe bld.mec.kar.trh'),bsbTarihi:g('bşb mec.kar.trh'),kisitlama:g('kısıtlama'),sit:g('sit açıklama'),
  planNotlari:[...notlar,g('açıklama'),g('kısıtlama')&&('Kısıtlama: '+g('kısıtlama'))].filter(Boolean),pafta:g('pafta'),idariMahalle:g('idari mahalle'),adres:[g('cadde / sokak'),g('kapı no')&&('No '+g('kapı no'))].filter(Boolean).join(' '),yapi:[]}};
}
// Ana sorgu
export async function belediyeImar({province,district,mahalleId,mahalle,ada,parsel}){
 const ik=asc(province)+'|'+asc(district);
 const key=ik+'|'+(mahalleId||asc(mahalle))+'|'+ada+'/'+parsel;
 const pc=parselCache.get(key);if(pc&&pc.until>Date.now())return pc.data;
 // önce belediyenin e-İmar raporu (TAKS/KAKS dahil); sonra KEOS harita servisi (bina bilgisi)
 let eim=null;
 const keosP=belediyeKeos({province,district,mahalleId,mahalle,ada,parsel,ik,key}).catch(e=>({available:false,reason:e.message}));
 try{const ek=await eimarBul(ik,asc(district));if(ek){const r=await eimarSorgu(ek,{ada,parsel,mahalle});if(r.bulundu)eim={kok:ek,...r};else if(r.adaylar?.length)eim={kok:ek,bulundu:false,adaylar:r.adaylar}}}catch(e){console.error('[E-IMAR]',e.message)}
 if(eim?.bulundu){
  const out={available:true,kaynak:eim.url,belge:eim.url,saglayici:'Belediye e-İmar',sorgu:new Date().toISOString(),ozet:eim.ozet,eimar:eim.alan,parsel:{},plan:[],kisit:[],yapi:[]};
  try{const k=await Promise.race([keosP,new Promise(r=>setTimeout(()=>r(null),12000))]);if(k?.available){out.yapi=k.yapi;out.ozet.yapi=k.ozet.yapi;out.parsel=k.parsel;out.ozet.nitelik=k.ozet.nitelik}}catch{}
  parselCache.set(key,{data:out,until:Date.now()+7*24*3600e3});return out;
 }
 const k=await keosP;
 if(!k.available&&eim&&!eim.bulundu)k.reason='Belediye e-İmar\'da '+ada+'/'+parsel+' için tapu mahallesi eşleşmedi (kayıtlar: '+eim.adaylar.join(', ')+').';
 return k;
}
async function belediyeKeos({province,district,mahalleId,mahalle,ada,parsel,ik,key}){
 const d=asc(district),kokler=ilYedek(LK,ik)?[ilYedek(LK,ik)]:TAHMIN?[`https://keos.${d}.bel.tr`,`http://keos.${d}.bel.tr`,`https://webgis.${d}.bel.tr`,`https://kbs.${d}.bel.tr`]:[];
 if(!kokler.length)return {available:false,reason:'Bu belediyenin herkese açık e-İmar / KEOS servisi yok ya da henüz listede değil.'};
 if(!ilYedek(LK,ik)&&yokCache.get(ik)>Date.now())return {available:false,reason:'Bu belediyenin açık KEOS servisi bulunamadı.'};
 let S=null,hata='';
 for(const k of kokler){try{S=await site(k);if(S.ok)break}catch(e){hata=e.message;S=null}}
 if(!S?.ok){yokCache.set(ik,Date.now()+24*3600e3);return {available:false,reason:'Bu belediyenin açık KEOS servisi bulunamadı'+(hata?' ('+hata+')':'')+'.'}}
 const P=S.katman.parsel;
 let f=esit('ada',ada)+esit('parsel',parsel);
 if(mahalleId&&P.fields.includes('mahalleref'))f=esit('mahalleref',mahalleId)+f;
 let rec=await getinfo(P,f,true,5);
 if(!rec.length&&mahalle&&P.fields.includes('tapu_mah_adi')){const all=await getinfo(P,esit('ada',ada)+esit('parsel',parsel),true,20);rec=all.filter(r=>placeKey(r.tapu_mah_adi)===placeKey(mahalle))}
 if(!rec.length)return {available:false,kaynak:S.kok,reason:'Parsel belediye sisteminde bulunamadı.'};
 const pr=rec[0],out={available:true,kaynak:S.kok+'/keos/',sorgu:new Date().toISOString(),parsel:temiz(pr),plan:[],kisit:[],yapi:[]};
 // imar değerleri parsel tablosunda varsa
 const iz={emsal:sayi(pr.emsal)??sayi(pr.kaks),taks:sayi(pr.taks),nizam:pr.insaat_nizami||null,tapuAlan:sayi(pr.tapualan)??sayi(pr.tapuyuzolcumu)??sayi(pr.alan),nitelik:pr.tapucinsaciklama||null,subasman:sayi(pr.subasman_kotu)};
 // parsel geometrisi → plan ve kısıt katmanları
 if(pr.__koord){
  const coords=pr.__koord.split(/\s+/).map(x=>x.split(',').slice(0,2).join(',')).join(' ');
  const srs=pr.__srs||'EPSG:2321';
  const poly=`<gml:Polygon srsName="${srs}" xmlns:gml="http://www.opengis.net/gml"><outerBoundaryIs><LinearRing><coordinates decimal="." cs="," ts=" ">${coords}</coordinates></LinearRing></outerBoundaryIs></gml:Polygon>`;
  const kes=`<Intersects><PropertyName>Geometry</PropertyName>${poly}</Intersects>`;
  for(const tur of ['plan','kisit']){const K=S.katman[tur];if(!K)continue;try{out[tur]=(await getinfo(K,kes,false,15)).map(temiz)}catch(e){out[tur+'Hata']=e.message}}
 }
 if(S.katman.yapi&&pr.objectid&&S.katman.yapi.fields.includes('parsel_id')){try{out.yapi=(await getinfo(S.katman.yapi,esit('parsel_id',pr.objectid),false,20)).map(temiz)}catch{}}
 // plan fonksiyonundan özet: en büyük alanlı fonksiyon esas
 const pl=[...out.plan].sort((a,b)=>(sayi(b.fonksiyon_alan)||0)-(sayi(a.fonksiyon_alan)||0));
 const ana=pl[0]||{};
 out.ozet={
  fonksiyon:ana.fonksiyon_adi?fonk(ana.fonksiyon_adi):null,digerFonksiyonlar:pl.slice(1).map(x=>fonk(x.fonksiyon_adi)).filter(Boolean),
  emsal:iz.emsal??sayi(ana.emsal)??sayi(ana.maks_kaks),taks:iz.taks??sayi(ana.maks_taks),
  kat:sayi(ana.maks_kat_adedi)??sayi(ana.kat_adedi),hmax:/kat/i.test(ana.maks_hmaks||'')?null:(sayi(ana.maks_hmaks)??sayi(ana.maks_yukseklik)??sayi(ana.yukseklik)),
  nizam:iz.nizam||ana.insaat_nizami||null,onBahce:sayi(ana.on_bahce),yanBahce:sayi(ana.yan_bahce),arkaBahce:sayi(ana.arka_bahce),
  planAdi:ana.plan_adi||null,aciklama:ana.aciklama||null,tapuAlan:iz.tapuAlan,nitelik:iz.nitelik,subasman:iz.subasman,
  planNotlari:out.kisit.map(k=>[k.sinir_adi,k.sinir_plannotu].filter(Boolean).join(': ')).filter(Boolean).slice(0,6),
  yapi:out.yapi.slice(0,3).map(y=>({kat:sayi(y.katadedi),daire:sayi(y.daire_sayisi),insaat:sayi(y.insaat_alani),taban:sayi(y.tabanalani),ad:y.yapi_adi||y.site_adi||null}))
 };
 parselCache.set(key,{data:out,until:Date.now()+7*24*3600e3});
 if(parselCache.size>3000)parselCache.delete(parselCache.keys().next().value);
 return out;
}
export function installBelediye(app){
 // Desteklenen belediyeler (arama listesi için)
 app.get('/api/belediye/liste',(_req,res)=>{
  const m=new Map();
  for(const b of LISTE.belediyeler||[]){const k=asc(b.il)+'|'+(b.ilce==='*'?'*':asc(b.ilce));const x=m.get(k)||{il:b.il,ilce:b.ilce,keos:null,eimar:null,sinir:null,nokta:false};x.keos=x.keos||b.keos||null;x.eimar=x.eimar||b.eimar||null;x.sinir=x.sinir||b.sinir||null;x.nokta=x.nokta||Boolean(b.nokta);m.set(k,x)}
  res.set('Cache-Control','private, max-age=3600').json({guncelleme:LISTE.guncelleme||null,sinirTarama:LISTE.sinirTarama||null,belediyeler:[...m.values()].sort((a,b)=>a.il.localeCompare(b.il,'tr')||a.ilce.localeCompare(b.ilce,'tr'))});
 });
 app.post('/api/belediye/imar',async(req,res)=>{
  const b=req.body||{},s=(v,n=100)=>String(v??'').slice(0,n);
  const q={province:s(b.province),district:s(b.district),mahalle:s(b.neighborhood,150),mahalleId:/^\d{1,9}$/.test(String(b.mahalleId||''))?String(b.mahalleId):'',ada:s(b.block,20).replace(/\D/g,''),parsel:s(b.parcel,20).replace(/\D/g,'')};
  if(!q.province||!q.district||!q.ada||!q.parsel)return res.status(400).json({error:'İl, ilçe, ada ve parsel gerekli.'});
  try{res.json(await belediyeImar(q))}catch(e){console.error('[KEOS]',e.message);res.json({available:false,reason:'Belediye servisine ulaşılamadı ('+e.message+').'})}
 });
}
export const keosSiteDogrula=kok=>site(kok);
// belediye-parsel.mjs (parsel sınırı yedeği) aynı oturum, önbellek ve liste yardımcılarını kullanır.
export const _ic={site,siteCache,runxml,metin,al,eimarBul,eimarRaporOku,etiketTemiz,ilYedek,LK,LE,asc,xmlEsc,esit,sayi};
export const eimarMahalleDogrula=kok=>metin(kok+'/service/imarsvc.aspx?type=tapuMahalle',20000);
