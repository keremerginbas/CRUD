const num=s=>/^\d{1,10}$/.test(String(s??'').trim())?String(Number(s)):'';
const norm=s=>String(s??'').trim().toLocaleUpperCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9]+/g,' ').trim();
const mah=s=>norm(s).replace(/ (?:MAH|MAHALLESI|KOYU)$/,'');
const place=t=>[norm(t?.province),norm(t?.district),mah(t?.neighborhood)];
const same=(t,r)=>place(t).every((v,k)=>v&&v===place(r)[k]);
const matches=(t,r)=>same(t,r)&&num(t.block)!==''&&num(t.block)===num(r.block)&&num(t.parcel)!==''&&num(t.parcel)===num(r.parcel);
import {existsSync} from 'node:fs';
const ibbTowns=[[1103,"Adalar"],[2048,"Arnavutköy"],[2049,"Ataşehir"],[2003,"Avcılar"],[2004,"Bağcılar"],[2005,"Bahçelievler"],[1166,"Bakırköy"],[2050,"Başakşehir"],[1886,"Bayrampaşa"],[1183,"Beşiktaş"],[1185,"Beykoz"],[2051,"Beylikdüzü"],[1186,"Beyoğlu"],[1782,"Büyükçekmece"],[1237,"Çatalca"],[2052,"Çekmeköy"],[2016,"Esenler"],[2053,"Esenyurt"],[1325,"Eyüpsultan"],[1327,"Fatih"],[1336,"Gaziosmanpaşa"],[2010,"Güngören"],[1421,"Kadıköy"],[1810,"Kağıthane"],[1449,"Kartal"],[1823,"Küçükçekmece"],[2012,"Maltepe"],[1835,"Pendik"],[2054,"Sancaktepe"],[1604,"Sarıyer"],[1659,"Şile"],[1622,"Silivri"],[1663,"Şişli"],[2014,"Sultanbeyli"],[2055,"Sultangazi"],[2015,"Tuzla"],[1852,"Ümraniye"],[1708,"Üsküdar"],[1739,"Zeytinburnu"]];
export function check13(payload,p){
 return !!p&&matches(payload,p);
}
export function register13(app,pool){
 const ibbSite='https://eplan.ibb.istanbul/',canSite='https://imardurumu.cankaya.bel.tr/';
 const safeText=t=>typeof t==='string'&&t.trim()&&t.length<=150;
 const memo=new Map(),running=new Map();
 let ibbAfter=0,hold=0;
 function fail(note,status=502){throw Object.assign(new Error(note),{status,publicNote:note})}
 async function load(key,fn){
  const m=memo.get(key);
  if(m&&m.until>Date.now())return m.value;
  if(running.has(key))return running.get(key);
  if(running.size>=6)fail('Sorgu yoğun. Kısa süre sonra yeniden deneyin.',429);
  const job=(async()=>{const value=await fn();if(memo.size>=350)memo.delete(memo.keys().next().value);
    memo.set(key,{value,until:Date.now()+180000});return value})();
  running.set(key,job);try{return await job}finally{running.delete(key)}
 }
 async function read(url,opts,service){
  const r=await fetch(url,{...opts,signal:AbortSignal.timeout(10000),redirect:'error'});
  if(r.status===429||r.status===403){if(service==='İBB')hold=Date.now()+60000;fail(service+' erişimi sınırladı. Daha sonra deneyin.',429)}
  if(!r.ok)fail(service+' yanıt vermedi (HTTP '+r.status+').');
  const txt=await r.text();if(!txt||txt.length>8e6)fail(service+' yanıtı okunamadı.');
  return txt;
 }
 async function ibb(path,body){
  if(hold>Date.now())fail('İBB geçici olarak sorgu kabul etmiyor.',429);
  if(ibbAfter>Date.now()+4500)fail('İBB sorgusu yoğun. Daha sonra tekrar deneyin.',429);
  const start=Math.max(Date.now(),ibbAfter);ibbAfter=start+1450;
  if(start>Date.now())await new Promise(done=>setTimeout(done,start-Date.now()));
  if(hold>Date.now())fail('İBB sorgu sınırı. Daha sonra tekrar deneyin.',429);
  const text=await read(ibbSite+'uWxvrTpLQ/backend/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)},'İBB');
  try{return JSON.parse(text)}catch{fail('İBB yanıtı okunamadı.')}
 }
 function istanbul(d,ada,parsel){return load('i/'+d[0]+'/'+ada+'/'+parsel,async()=>{
  const j=await ibb('getbyadaparsel',{ilce:String(d[0]),ada,parsel});
  if(!Array.isArray(j?.features))fail('İBB parsel listesi alınamadı.');
  const items=[];
  for(const f of j.features){
   const q=f.attributes;
   if(!q||num(q.ADA)!==ada||num(q.PARSEL)!==parsel||!safeText(q.TAPUMAHADI)||!num(q.OBJECTID)||q.ILCE_TEXT&&norm(q.ILCE_TEXT)!==norm(d[1]))fail('İBB yanıtı aranan kayıtla uyuşmuyor.');
   if(!items.some(x=>x.oid===String(q.OBJECTID)))items.push({province:'İstanbul',district:d[1],neighborhood:q.TAPUMAHADI,oid:String(q.OBJECTID),source:'İBB'});
  }
  return items;
 })}
 function docIBB(d,ada,parsel,it){return load('ip/'+d[0]+'/'+ada+'/'+parsel+'/'+it.oid+'/'+mah(it.neighborhood),async()=>{
  const j=await ibb('getparsel',{objectId:+it.oid});
  const q=j.parcel?.[0]?.attributes;
  if(j.parcel?.length!==1||!q||String(q.OBJECTID)!==it.oid||num(q.ADA)!==ada||num(q.PARSEL)!==parsel||norm(q.ILCE_TEXT)!==norm(d[1])||mah(q.TAPUMAHADI)!==mah(it.neighborhood))fail('İBB belgesi ile tapu mahallesi, ilçe veya numaralar eşleşmedi.',409);
  const list=(arr,key)=>[...new Set((Array.isArray(arr)?arr:[]).map(x=>x?.attributes?.[key]).filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim().slice(0,260)))].slice(0,40);
  const url=ibbSite+'sorgu/plandurumu?planid='+it.oid;
  const rings=j.parcel[0].geometry?.rings;
  let geometry=null;
  // Sadece tek kapalı halka ve İstanbul sınırlarına uyan Web Mercator koordinatları.
  if(Array.isArray(rings)&&rings.length===1&&Array.isArray(rings[0])&&rings[0].length>=4&&rings[0].length<=30000&&rings[0].every(pt=>Array.isArray(pt)&&pt.slice(0,2).every(Number.isFinite)&&pt.length>=2)){
   const r=rings[0].map(([x,y])=>[x*180/20037508.342789244,180/Math.PI*Math.atan(Math.sinh(y/6378137))]);
   if(r.every(([x,y])=>x>27.8&&x<30.1&&y>40.65&&y<41.7)&&r[0][0]===r.at(-1)[0]&&r[0][1]===r.at(-1)[1])geometry={type:'Polygon',coordinates:[r]};
  }
  return {url,geometry,block:ada,parcel:parsel,...it,area:Number(q.TAPUALAN)||null,admin:q.MAHALLE_ADI,functions:list(j.functions,'LEJAND_ADI'),plans:[...new Set([...list(j.plans,'PLAN_ADI'),...list(j.functions,'PLAN_ADI')])],incomplete:!Array.isArray(j.functions)||!Array.isArray(j.plans)};
 })}
 const decode=s=>s.replace(/&#(x[0-9a-f]+|\d+);/gi,(_,x)=>String.fromCodePoint(x[0].toLowerCase()==='x'?parseInt(x.slice(1),16):Number(x))).replace(/&nbsp;/g,' ');
 function cankaya(ada,parsel){return load('c/'+ada+'/'+parsel,async()=>{
  const html=decode(await read(canSite+'Home/ParselleriGetir',{method:'POST',body:new URLSearchParams({mahalleid:'0',ada,parsel})},'Çankaya'));
  const items=[];
  for(const chunk of html.split(/Tapu\s*Mahalle\s*:\s*<\/span>/i).slice(1)){
   const m=chunk.match(/^\s*([^<]+)<[\s\S]*?Ada\s*\/\s*Parsel:\s*<\/span>\s*(\d+)\s*\/\s*(\d+)\s*<[\s\S]*?ParselBelgeGetir\(\s*['"]([a-f0-9-]{36})['"]/i);
   if(!m||num(m[2])!==ada||num(m[3])!==parsel||!safeText(m[1].trim()))fail('Çankaya sonuçları güvenilir biçimde okunamadı.');
   if(items.some(i=>i.id===m[4]))continue;
   const amount=chunk.match(/Alan:\s*<\/span>\s*([0-9]+(?:[.,][0-9]+)?)\s*</i);
   items.push({province:'Ankara',district:'Çankaya',neighborhood:m[1].trim(),id:m[4],area:amount?Number(amount[1].replace(',','.')):null,source:'Çankaya Bld.'});
  }
  if(!items.length&&!norm(html).includes('IMAR DURUMU BULUNAMADI'))fail('Belediye beklenen biçimde yanıt vermedi. Sonuç bilinmiyor.');
  return items;
 })}
 function docCan(ada,parsel,it){return load('cp/'+it.id+'/'+ada+'/'+parsel+'/'+mah(it.neighborhood),async()=>{
  const url=canSite+'ImarBelgesi?id='+it.id,doc=await read(url,{},'Çankaya');
  const base={url,...it,block:ada,parcel:parsel};
  if(norm(decode(doc)).includes('FONKSIYON BILGISI BULUNAMAMISTIR'))return {...base,empty:true};
  const match=/(?:var|const|let)\s+aijson\s*=\s*\[/i.exec(doc);
  let rows=[],depth=0,str=false;
  if(match)for(let i=match.index+match[0].length-1;i<doc.length;i++){
   const c=doc[i];
   if(str&&c==='\\'){i++;continue}
   if(c==='"')str=!str;
   if(!str&&c==='[')depth++;
   if(!str&&c===']'&&--depth===0){rows=JSON.parse(doc.slice(match.index+match[0].length-1,i+1));break}
  }
  if(!Array.isArray(rows)||!rows.length||!rows.every(x=>num(x.AdaNo)===ada&&num(x.ParselNo)===parsel&&String(x.ParselGuid).toLowerCase()===it.id.toLowerCase()&&mah(x.TapuMahalleAd)===mah(it.neighborhood)))return {error:'Belediye belgesi seçilen tapu kaydıyla doğrulanamadı.'};
  return {...base,rows:rows.map(x=>[x.TapuMahalleAd,x.IdariMahalleAd,x.TamAd,x.InsaatNizam,x.Taks,x.Kaks,x.KatAdedi,x.OnBahce,x.YanBahce,x.ArkaBahce,x.Yencok,x.KesisimOraniYuzde])};
 })}
 async function abList(path){
  return load('ab/'+path,async()=>{
   const raw=await read('https://basvuru.ankara.bel.tr/api/tkgm/'+path,{},'ABB');
   const data=JSON.parse(raw);
   if(!Array.isArray(data.features))fail('ABB yer listesi alınamadı.');
   return data.features.map(f=>f.properties).filter(v=>v&&safeText(v.text)&&num(v.id));
  })
 }
 async function abReport(ilce,mahalle,ada,parsel){
  if(!ilce||!mahalle)fail('ABB için ilçe ve tapu mahallesi gerekiyor.',400);
  const city=(await abList('ilceListe')).filter(x=>norm(x.text)===norm(ilce));
  if(city.length!==1)fail('ABB ilçe adı eşleşmedi.',409);
  const loc=(await abList('mahalleListe/'+city[0].id)).filter(x=>mah(x.text)===mah(mahalle));
  if(loc.length!==1)fail('ABB kayıtlarında tek bir tapu mahallesi eşleşmedi.',409);
  const path=loc[0].id+'/'+ada+'/'+parsel;
  return load('abr/'+path,async()=>{
   const feature=JSON.parse(await read('https://basvuru.ankara.bel.tr/api/tkgm/parsel/'+path,{},'ABB'));
   const q=feature?.properties;
   if(!q||norm(q.ilAd)!=='ANKARA'||norm(q.ilceAd)!==norm(ilce)||mah(q.mahalleAd)!==mah(mahalle)||num(q.mahalleId)!==num(loc[0].id)||num(q.adaNo)!==ada||num(q.parselNo)!==parsel)fail('ABB parsel ve mahalle bilgilerini doğrulamadı.',409);
   return {province:q.ilAd,district:q.ilceAd,neighborhood:q.mahalleAd,block:ada,parcel:parsel,url:'https://eimar.ankara.bel.tr/report/'+path};
  })
 }
 async function archive(a,p){
  const items=[],warnings=[];
  const local='./data/xre13-index.sqlite';
  let coverage=null;
  if(existsSync(local)){
   let db;
   try{
    const {DatabaseSync}=await import('node:sqlite');db=new DatabaseSync(local,{readOnly:true});
    coverage=db.prepare('SELECT * FROM coverage').get();
    for(const r of db.prepare('SELECT province,district,neighborhood FROM places WHERE a=? AND p=?').all(+a,+p))items.push({...r,source:'İçe aktarılan dizin'});
   }catch{warnings.push('Ek dizin okunamadı.')}finally{db?.close()}
  }
  try{
   const padded=n=>Array.from({length:11-n.length},(_,i)=>n.padStart(n.length+i,'0'));
   const aa=padded(a),pp=padded(p),marks=list=>list.map(()=>'?').join(',');
   const [rows]=await pool.execute('SELECT id,province,district,neighborhood,area_m2 FROM parcels WHERE block_no IN ('+marks(aa)+') AND parcel_no IN ('+marks(pp)+') AND geometry IS NOT NULL ORDER BY province,district,neighborhood',[...aa,...pp]);
   for(const r of rows)items.push({...r,source:'XRE arşivi',archive:r.id,area:r.area_m2});
  }catch{warnings.push('XRE parsel arşivi okunamadı.')}
  try{
   const [rows]=await pool.execute("SELECT DISTINCT city,district,neighborhood,ada_parsel FROM comparables WHERE ada_parsel LIKE ? AND neighborhood IS NOT NULL",['%'+a+'%'+p+'%']);
   for(const r of rows){
    const m=String(r.ada_parsel).trim().match(/^(\d{1,10})\s*[\/-]\s*(\d{1,10})$/);
    if(m&&num(m[1])===a&&num(m[2])===p&&[r.city,r.district,r.neighborhood].every(safeText))items.push({province:r.city,district:r.district,neighborhood:r.neighborhood,source:'İlan ipucu'});
   }
  }catch{warnings.push('İlan dizini okunamadı.')}
  return {items,coverage,warnings};
 }
 app.get('/api/xre13/:mode',async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const {ada:a,parsel:p,ilce,mahalle,oid}=req.query,mode=req.params.mode;
  if(mode==='ready')return res.json({version:13});
  if(!['index','ibb','cankaya','abb'].includes(mode)||![a,p].every(x=>typeof x==='string'&&num(x))||[ilce,mahalle,oid].some(x=>x!==undefined&&!safeText(x)))return res.status(400).json({error:'Sorgu bilgilerini kontrol edin.'});
  const ada=num(a),parsel=num(p),istanbulMode=mode==='ibb';
  try{
   if(mode==='index')return res.json(await archive(ada,parsel));
   if(mode==='abb')return res.json(await abReport(ilce,mahalle,ada,parsel));
   const d=ibbTowns.find(t=>norm(t[1])===norm(ilce));
   if(istanbulMode&&!d||!istanbulMode&&ilce&&norm(ilce)!=='CANKAYA')fail('İlçe eşleşmedi.',400);
   const items=istanbulMode?await istanbul(d,ada,parsel):await cankaya(ada,parsel);
   if(!mahalle)return res.json({items});
   const chosen=items.filter(i=>mah(i.neighborhood)===mah(mahalle)&&(!oid||(i.oid||i.id)===oid));
   if(chosen.length!==1)return res.json({items,error:!items.length?'Belediye bu numaralar için kayıt döndürmedi.':!chosen.length?'Belediyede tapu mahallesi veya kayıt numarası eşleşmedi.':'Aynı mahallede birden fazla belediye kaydı var. Belgeyi belediye ekranında kontrol edin.'});
   const info=istanbulMode?await docIBB(d,ada,parsel,chosen[0]):await docCan(ada,parsel,chosen[0]);
   return res.json({items,...info});
  }catch(e){return res.status(e.publicNote?e.status:502).json({error:e.publicNote||(e.name==='TimeoutError'?'Belediye zamanında yanıt vermedi.':'Belediye verisine erişilemedi. Daha sonra yeniden deneyin.')})}
 });
}
