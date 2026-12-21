// Sunucuda PDF: tarayıcının hazırladığı rapor HTML'i ekransız Chromium ile A4 PDF'e basılır.
// Güvenlik: rapor JavaScript'i kapalı; yalnız izinli harita sunucularına (Esri) gidilir, uygulamanın kendi dosyaları
// (yazı tipi, THA/parsel karoları) ağdan değil diskten verilir; başka her istek engellenir (iç ağa erişim olmaz).
// Aynı anda tek rapor basılır; Chromium ilk istekte açılır, 5 dk boşta kalınca kapanır.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {thaDosya} from './tha-kaynak.mjs';

const DIST=fileURLToPath(new URL('../dist/',import.meta.url));
const IZINLI=new Set(['server.arcgisonline.com','wayback.maptiles.arcgis.com','services.arcgisonline.com']);
const ADAYLAR=[process.env.CHROME_PATH,'/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/opt/pw-browsers/chromium'].filter(Boolean);
let tarayici=null,kapatZaman=null,kuyruk=Promise.resolve();

function chromeYolu(){
 for(const a of ADAYLAR){try{const st=fs.statSync(a);if(st.isFile())return a;
  if(st.isDirectory()){const ic=fs.readdirSync(a).map(d=>path.join(a,d,'chrome-linux','chrome')).find(f=>fs.existsSync(f));if(ic)return ic}}catch{}}
 return null;
}
export function pdfDurum(){return {chrome:chromeYolu(),puppeteer:(()=>{try{return !!import.meta.resolve('puppeteer-core')}catch{return false}})()}}

async function ac(){
 if(tarayici?.connected)return tarayici;
 const yol=chromeYolu();if(!yol)throw Object.assign(Error('Sunucuda Chromium yok (apt install chromium)'),{kod:503});
 let pp;try{pp=(await import('puppeteer-core')).default}catch{throw Object.assign(Error('puppeteer-core kurulu değil (npm install)'),{kod:503})}
 tarayici=await pp.launch({executablePath:yol,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--font-render-hinting=none']});
 return tarayici;
}
function zamanla(){clearTimeout(kapatZaman);kapatZaman=setTimeout(async()=>{try{await tarayici?.close()}catch{}tarayici=null},300000);kapatZaman.unref?.()}

const TUR={'.woff2':'font/woff2','.png':'image/png','.json':'application/json','.jpg':'image/jpeg','.svg':'image/svg+xml'};
async function bas(html,uygKok){
 const b=await ac(),sayfa=await b.newPage();
 try{
  await sayfa.setJavaScriptEnabled(false);
  await sayfa.setRequestInterception(true);
  sayfa.on('request',async istek=>{
   try{
    const u=new URL(istek.url());if(process.env.PDF_DEBUG)console.log('[PDF istek]',u.href.slice(0,120));
    if(u.protocol==='data:'||u.protocol==='about:')return istek.continue();
    // uygulamanın kendi dosyaları: diskten (oturum çerezi gerekmez, ağa çıkılmaz)
    const yol=uygKok&&u.href.startsWith(uygKok)?u.pathname.slice(new URL(uygKok).pathname.length):null;
    if(yol!=null){
     if(yol.startsWith('api/tha-katman/')){const s=await thaDosya(decodeURIComponent(yol.slice(15)));return s.durum===200?istek.respond({status:200,contentType:s.tur,body:s.govde}):istek.respond({status:404,body:''})}
     if(/^lib\/fonts\/[\w.-]+\.woff2$/.test(yol)){const f=path.join(DIST,yol);return fs.existsSync(f)?istek.respond({status:200,contentType:'font/woff2',headers:{'Access-Control-Allow-Origin':'*'},body:fs.readFileSync(f)}):istek.respond({status:404,body:''})}
     if(/^img\/[\w.-]+\.(png|jpg)$/.test(yol)){const f=path.join(DIST,yol);return fs.existsSync(f)?istek.respond({status:200,contentType:yol.endsWith('.png')?'image/png':'image/jpeg',body:fs.readFileSync(f)}):istek.respond({status:404,body:''})}
     return istek.respond({status:404,body:''});
    }
    if(u.protocol==='https:'&&IZINLI.has(u.hostname))return istek.continue();
    return istek.abort('blockedbyclient');
   }catch{try{await istek.abort()}catch{}}
  });
  await sayfa.setContent(html,{waitUntil:'networkidle0',timeout:60000}).catch(()=>{}); // karo gecikse de basılır
  await sayfa.evaluate(()=>document.fonts&&document.fonts.ready).catch(()=>{});
  return await sayfa.pdf({format:'A4',printBackground:true,preferCSSPageSize:false,
   margin:{top:'0',bottom:'11mm',left:'0',right:'0'},displayHeaderFooter:true,headerTemplate:'<span></span>',
   footerTemplate:'<div style="width:100%;font-size:8px;color:#7b8885;padding:0 13mm;display:flex;justify-content:space-between;font-family:Arial,sans-serif"><span>XRE · xresoftware.com.tr · Bilgilendirme amaçlıdır; resmî belge yerine geçmez.</span><span>Sayfa <span class=pageNumber></span> / <span class=totalPages></span></span></div>'});
 }finally{try{await sayfa.close()}catch{}zamanla()}
}

// Rapordaki tüm görsel ve yazı tipi adresleri sunucuda indirilip data: olarak gömülür; Chromium ağa hiç çıkmaz
// (sunucu ağı/vekil ayarı ya da Chrome sürümü yüzünden görsel kırılmaz). İzin dışı adresler boş kalır.
const gomOnb=new Map();
async function gomulu(u,kok){
 if(gomOnb.has(u))return gomOnb.get(u);
 let sonuc=null;
 try{
  const x=new URL(u);
  if(kok&&u.startsWith(kok)){
   const yol=decodeURIComponent(x.pathname.slice(new URL(kok).pathname.length));
   if(yol.startsWith('api/tha-katman/')){const r=await thaDosya(yol.slice(15));if(r.durum===200)sonuc={tur:r.tur,govde:r.govde}}
   else if(/^(img\/[\w.-]+\.(png|jpg)|lib\/fonts\/[\w.-]+\.woff2)$/.test(yol)){const f=path.join(DIST,yol);if(fs.existsSync(f))sonuc={tur:TUR[path.extname(f)]||'application/octet-stream',govde:fs.readFileSync(f)}}
  }else if(x.protocol==='https:'&&IZINLI.has(x.hostname)){
   const r=await fetch(u,{signal:AbortSignal.timeout(15000),headers:{'User-Agent':'XRE-Parsel-Sorgu/1.0 (rapor)'}});
   if(r.ok){const b=Buffer.from(await r.arrayBuffer());if(b.length<4e6)sonuc={tur:(r.headers.get('content-type')||'image/jpeg').split(';')[0],govde:b}}
  }
 }catch{}
 const d=sonuc?'data:'+sonuc.tur+';base64,'+sonuc.govde.toString('base64'):null;
 if(gomOnb.size>3000)gomOnb.clear();gomOnb.set(u,d);return d;
}
async function gom(html,kok){
 const adr=[...new Set([...html.matchAll(/(?:src=["']|url\(["']?)(https?:\/\/[^"')\s]+)/g)].map(m=>m[1].replace(/&amp;/g,'&')))];
 let i=0,tamam=0,hata=0;const harita=new Map();
 await Promise.all(Array.from({length:8},async()=>{while(i<adr.length){const u=adr[i++];const d=await gomulu(u,kok);harita.set(u,d);d?tamam++:hata++}}));
 const bos='data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
 const out=html.replace(/(src=["']|url\(["']?)(https?:\/\/[^"')\s]+)/g,(m,on,u)=>on+(harita.get(u.replace(/&amp;/g,'&'))||(on.startsWith('url')?'about:blank':bos)));
 if(hata)console.error('[PDF] görsel gömme:',tamam,'tamam,',hata,'alınamadı');
 return out;
}

export function installPdf(app,{basePath}){
 app.post('/api/rapor/pdf',async(req,res)=>{
  const html=String(req.body?.html||''),ad=String(req.body?.ad||'XRE_Parsel_Raporu').replace(/[^\w.-]+/g,'_').slice(0,80);
  if(html.length<200||html.length>2e7||!/^<!DOCTYPE html>/i.test(html))return res.status(400).json({error:html.length>2e7?'Rapor çok büyük (ekleri azaltın).':'Geçersiz rapor.'});
  // sunucu baskısında tarayıcı altlığı ve düğme gizlenir; sayfa numaralı altlığı Chromium yazar
  const h=html.replace('</head>','<style>table.sayfa>tfoot{display:none}.no{display:none}html,body{background:#fff}table.sayfa{box-shadow:none;margin:0 auto}</style></head>');
  // rapordaki uygulama adresi (yazı tipi, karolar): istemcinin gördüğü kök; ağdan değil diskten verilir
  let kok=null;try{const k=new URL(String(req.body?.kok||''));if(/^https?:$/.test(k.protocol))kok=k.origin+k.pathname.replace(/[^/]*$/,'')}catch{}
  const is=kuyruk.then(async()=>bas(await gom(h,kok),kok));kuyruk=is.catch(()=>{});
  try{const pdf=await is;res.set({'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+ad+'.pdf"','Cache-Control':'no-store'}).send(Buffer.from(pdf))}
  catch(e){console.error('[PDF]',e.message);res.status(e.kod||500).json({error:e.message})}
 });
 app.get('/api/rapor/pdf-durum',(_req,res)=>res.json(pdfDurum()));
}
