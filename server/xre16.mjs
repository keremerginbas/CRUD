// XRE V16. Keep the application session and the THA grant distinct.
import {randomBytes,createHash,timingSafeEqual,scrypt} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
import {posix} from 'node:path';
import {fileURLToPath} from 'node:url';
const derive=promisify(scrypt);
const forms=/^data\/(bos_tha|tha_ekim)\.json$/;
const tiles=/^tiles\/(deg|deg_512|deg_1024|z17_deg|z17_onc|z17_paf)\/\d{1,2}\/\d{1,8}\/\d{1,8}\.png$/;
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const cookie=(req,key)=>(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(key+'='))?.slice(key.length+1)||'';
const hash=x=>createHash('sha256').update(x).digest('hex');
export function register16(app,basePath,auth){
 const grants=new Map(),fails=new Map(),life=900000,P='/api/xre16/tha';
 const secret=new URL('./xre16-private/lock.json',import.meta.url);
 const no=res=>res.status(403).json({error:'THA erişimi kilitli.'});
 const ticket=req=>{
  try{return hash(cookie(req,'xre_session')+'|'+cookie(req,'xre_tha16')+'|'+hash(readFileSync(secret,'utf8')))}catch{return ''}
 };
 const left=req=>auth.enabled&&cookie(req,'xre_session')&&cookie(req,'xre_tha16')?Math.max(0,(grants.get(ticket(req))||0)-Date.now()):0;
 const expire=()=>{for(const [key,end] of grants)if(end<=Date.now())grants.delete(key);
  for(const [key,o] of fails)if(o.until<=Date.now())fails.delete(key)};
 const write=(res,val)=>res.cookie('xre_tha16',val,{maxAge:val?life:0,httpOnly:true,sameSite:'strict',secure:true,path:(basePath||'')+P});
 // Deny legacy static paths, even with an additional prefix or escaped separators.
 app.use((req,res,next)=>{
  let path;try{path=posix.normalize('/'+decodeURIComponent(req.path).replaceAll('\\','/')).toLowerCase()}catch{return res.sendStatus(400)}
  if(req.path.startsWith(P+'/'))res.set('Cache-Control','private, no-store');
  if((/\/(?:bos_tha|tha_ekim)\.json(?:$|\/)/.test(path)||/\/tiles\/(?:deg[^/]*|z17_(?:deg|onc|paf))(?:\/|$)/.test(path))&&
    !(req.path.startsWith(P+'/files/')&&req.path===path)){res.set('Cache-Control','private, no-store');return no(res)}
  next()
 });
 app.use(P,(req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  if(!auth.enabled||!cookie(req,'xre_session'))return no(res);
  if(req.method==='POST'&&(!req.is('application/json')||req.get('X-XRE-THA')!=='16'||(req.get('Sec-Fetch-Site')&&req.get('Sec-Fetch-Site')!=='same-origin')))return no(res);
  next()
 });
 app.get(P+'/status',(req,res)=>res.json({remaining:left(req)}));
 app.post(P+'/lock',(req,res)=>{grants.delete(ticket(req));write(res,'');res.json({remaining:0})});
 let busy=0;
 app.post(P+'/unlock',async(req,res)=>{
  expire();
  const ip=req.ip||req.socket.remoteAddress||'-',k=hash(cookie(req,'xre_session'));
  if(busy>=4||fails.size>=8192||[k,ip].some(i=>fails.get(i)?.count>=5))return res.status(429).json({error:'Deneme sınırı doldu. Daha sonra tekrar deneyin.'});
  const password=req.body?.password;
  if(typeof password!=='string'||!password||password.length>128)return no(res);
  for(const i of [k,ip]){const f=fails.get(i)||{until:Date.now()+life,count:0};f.count++;fails.set(i,f)}
  busy++;
  try{
   const raw=readFileSync(secret,'utf8'),{salt,digest}=JSON.parse(raw);
   const key=await derive(password,Buffer.from(salt,'hex'),32,{N:16384,r:8,p:1});
   if(!timingSafeEqual(key,Buffer.from(digest,'hex'))||readFileSync(secret,'utf8')!==raw)return no(res);
   fails.delete(k);fails.delete(ip);grants.delete(ticket(req));
   const token=randomBytes(32).toString('hex');
   if(grants.size>=2048)grants.delete(grants.keys().next().value);
   grants.set(hash(cookie(req,'xre_session')+'|'+token+'|'+hash(raw)),Date.now()+life);
   write(res,token);res.json({remaining:life})
  }catch{res.status(503).json({error:'THA yetkilendirmesi hazır değil.'})}finally{busy--}
 });
 app.use(P+'/files',async(req,res)=>{
  if(!left(req)||!['GET','HEAD'].includes(req.method))return no(res);
  const file=req.path.slice(1);
  if(!forms.test(file)&&!tiles.test(file))return res.sendStatus(404);
  const remote=(process.env.THA_BASE_URL||'').trim();
  if(!remote||remote==='./'||remote===basePath+'/'||remote==='/'){
   return res.sendFile(file,{root,dotfiles:'deny',cacheControl:false},err=>{
    if(err&&!res.headersSent)res.sendStatus(err.statusCode===404?404:503)
   })
  }
  try{
   const base=new URL(remote);
   if(base.protocol!=='https:'||base.search||base.hash||base.username||base.password)throw Error();
   if(!base.pathname.endsWith('/'))base.pathname+='/';
   const rr=await fetch(new URL(file,base),{signal:AbortSignal.timeout(25000),redirect:'error'});
   if(!rr.ok)return res.sendStatus(rr.status===404?404:502);
   const bytes=Buffer.from(await rr.arrayBuffer());
   if(forms.test(file))JSON.parse(bytes.toString('utf8'));
   else if(bytes.readUInt32BE(0)!==0x89504e47)throw Error();
   if(!left(req))return no(res);
   res.type(forms.test(file)?'application/json':'image/png').send(bytes)
  }catch{res.sendStatus(502)}
 });
 app.use(P,(_req,res)=>res.sendStatus(404))
}
