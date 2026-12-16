// THA / parsel karoları ve veri dosyaları: önce dist/ içindeki yerel kopya, yoksa uzak kaynak
// (THA_BASE_URL, varsayılan harita.vakifbarter.com) THA_USER/THA_PASS ile (HTTP Basic) sunucudan çekilir.
// Kullanıcı adı ve şifre tarayıcıya hiç gitmez. Çekilen dosyalar diskte önbelleğe alınır.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const DIST=fileURLToPath(new URL('../dist/',import.meta.url));
const VARSAYILAN='https://harita.vakifbarter.com/';
// Uygulama girişi yeterli olan (THA şifresi istemeyen) dosyalar.
const ACIK_VERI=/^data\/(idler|cdp_wms|eimar|mahalle\/index|mahalle\/\d{1,4})\.json$/;
const ACIK_LOGO=/^xre-logo\.png$/;
const ACIK_KARO=/^tiles\/(p_line|idari|tkgm_512|tkgm_1024|z17_parsel|z17_parsel_1024)\/\d{1,2}\/\d{1,8}\/\d{1,8}\.png$/;
const yok=new Map();// uzakta olmayan karolar (çoğu boş alan): tekrar sorulmasın
const YOK_OMUR=6*3600e3;

export function thaAyar(){
 const kul=(process.env.THA_USER||'').trim(),sif=process.env.THA_PASS||'';
 let kok=(process.env.THA_BASE_URL||'').trim();
 if((!kok||kok==='./'||kok==='/')&&kul)kok=VARSAYILAN;
 if(kok&&!/^https:\/\//.test(kok))kok='';
 if(kok&&!kok.endsWith('/'))kok+='/';
 return {kok,yetki:kul?'Basic '+Buffer.from(kul+':'+sif).toString('base64'):''};
}
const onbellekDizini=()=>path.resolve(process.env.THA_CACHE_DIR||'./data/tha-onbellek');
const tur=f=>f.endsWith('.json')?'application/json':'image/png';

// {durum, govde, tur} döner. durum: 200 | 404 | 502
export async function thaDosya(dosya){
 if(dosya.includes('..'))return {durum:404};
 const yerel=path.join(DIST,dosya);
 if(fs.existsSync(yerel))return {durum:200,govde:fs.readFileSync(yerel),tur:tur(dosya)};
 const {kok,yetki}=thaAyar();if(!kok)return {durum:404};
 const ob=path.join(onbellekDizini(),dosya),omur=dosya.endsWith('.json')?86400e3:30*86400e3;
 try{const s=fs.statSync(ob);if(Date.now()-s.mtimeMs<omur)return {durum:200,govde:fs.readFileSync(ob),tur:tur(dosya)}}catch{}
 const y=yok.get(dosya);if(y&&Date.now()-y<YOK_OMUR)return {durum:404};
 try{
  const r=await fetch(new URL(dosya,kok),{headers:yetki?{Authorization:yetki,'User-Agent':'XRE-Parsel-Sorgu/1.0'}:{'User-Agent':'XRE-Parsel-Sorgu/1.0'},signal:AbortSignal.timeout(25000),redirect:'error'});
  if(r.status===404||r.status===204){if(yok.size>50000)yok.clear();yok.set(dosya,Date.now());return {durum:404}}
  if(!r.ok){if(r.status===401||r.status===403)console.error('[THA KAYNAK] yetki reddedildi',r.status);return {durum:502}}
  const govde=Buffer.from(await r.arrayBuffer());
  if(dosya.endsWith('.json'))JSON.parse(govde.toString('utf8'));
  else if(govde.length<8||govde.readUInt32BE(0)!==0x89504e47)return {durum:502};
  try{fs.mkdirSync(path.dirname(ob),{recursive:true});fs.writeFileSync(ob+'.tmp',govde);fs.renameSync(ob+'.tmp',ob)}catch{}
  return {durum:200,govde,tur:tur(dosya)};
 }catch(e){return {durum:502}}
}

// Girişli kullanıcıya açık katmanlar: /api/tha-katman/<dosya>
export function installThaKatman(app){
 app.get(/^\/api\/tha-katman\/(.+)$/,async(req,res)=>{
  const dosya=req.params[0];
  if(!ACIK_VERI.test(dosya)&&!ACIK_KARO.test(dosya)&&!ACIK_LOGO.test(dosya))return res.sendStatus(404);
  const s=await thaDosya(dosya);
  if(s.durum!==200)return res.sendStatus(s.durum);
  res.set('Cache-Control',dosya.endsWith('.png')?'private, max-age=604800':'private, max-age=3600').type(s.tur).send(s.govde);
 });
 // Yönetim kontrolü: kaynak ayarlı mı, giriş kabul ediliyor mu (şifre gösterilmez).
 app.get('/api/tha-katman-durum',async(_req,res)=>{
  const {kok,yetki}=thaAyar();
  if(!kok)return res.json({kaynak:null,yetkili:Boolean(yetki),not:'THA_BASE_URL / THA_USER ayarlı değil'});
  let deneme=null;try{const r=await fetch(new URL('data/idler.json',kok),{method:'HEAD',headers:yetki?{Authorization:yetki}:{},signal:AbortSignal.timeout(15000)});deneme=r.status}catch(e){deneme='hata'}
  res.json({kaynak:new URL(kok).host,yetkili:Boolean(yetki),deneme});
 });
}
