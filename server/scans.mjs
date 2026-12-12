// Saha taraması (Gaussian splat) dosyaları: parsele bağlı yükleme, listeleme, sunma, hizalama ve silme.
// Dosyalar SCAN_DIR (varsayılan ./data/scans) altında durur; dizin kaydı scans.json'dadır.
// Büyük dosyalar küçük parçalarla gelir (Nginx/Passenger gövde sınırlarına takılmamak için).
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const EXT=new Set(['ply','splat','ksplat','spz']);
// Nginx'in gövde sınırına takılmamak için varsayılan 4 MB (SCAN_CHUNK_MB ile değiştirilebilir, en çok 16).
const CHUNK_MAX=Math.min(16,Math.max(1,Number(process.env.SCAN_CHUNK_MB||4)))*1024*1024;

export function installScans(app){
 const dir=path.resolve(process.env.SCAN_DIR||'./data/scans');
 const maxFile=Number(process.env.SCAN_MAX_MB||600)*1024*1024;
 const maxTotal=Number(process.env.SCAN_MAX_TOTAL_GB||5)*1024*1024*1024;
 fs.mkdirSync(dir,{recursive:true});
 const idxPath=path.join(dir,'scans.json');
 let idx=[];try{idx=JSON.parse(fs.readFileSync(idxPath,'utf8'))}catch{idx=[]}
 const save=()=>{fs.writeFileSync(idxPath+'.tmp',JSON.stringify(idx,null,1));fs.renameSync(idxPath+'.tmp',idxPath)};
 const find=id=>/^[a-f0-9]{16}$/.test(id)?idx.find(s=>s.id===id):null;
 const file=s=>path.join(dir,s.id+'.'+s.ext);
 const part=s=>path.join(dir,s.id+'.part');
 const used=()=>idx.reduce((t,s)=>t+(s.size||0),0);
 const pub=s=>({id:s.id,parcel:s.parcel,name:s.name,ext:s.ext,size:s.size,created:s.created,done:Boolean(s.done),align:s.align||null});
 const num=(v,lo,hi,def)=>{const n=Number(v);return Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):def};

 // yarım kalmış (24 saatten eski) yüklemeleri temizle
 const now=Date.now();idx=idx.filter(s=>{if(!s.done&&now-s.created>864e5){fs.rmSync(part(s),{force:true});return false}return true});save();

 app.get('/api/scans',(req,res)=>{
  const parcel=String(req.query.parcel||'');
  res.json({items:idx.filter(s=>s.done&&(!parcel||s.parcel===parcel)).map(pub),usedBytes:used(),maxFileBytes:maxFile,maxTotalBytes:maxTotal});
 });
 app.post('/api/scans/start',(req,res)=>{
  const parcel=String(req.body?.parcel||'').slice(0,200),name=String(req.body?.name||'').slice(0,160),size=Number(req.body?.size);
  const ext=(name.match(/\.([a-z0-9]+)$/i)||[])[1]?.toLowerCase();
  if(!parcel)return res.status(400).json({error:'Parsel kimliği eksik.'});
  if(!EXT.has(ext))return res.status(400).json({error:'Desteklenen dosyalar: .ply, .splat, .ksplat, .spz'});
  if(!Number.isFinite(size)||size<=0)return res.status(400).json({error:'Dosya boyutu geçersiz.'});
  if(size>maxFile)return res.status(413).json({error:'Dosya çok büyük (en çok '+Math.round(maxFile/1048576)+' MB). SuperSplat ile sıkıştırıp tekrar deneyin.'});
  if(used()+size>maxTotal)return res.status(507).json({error:'Tarama depolama sınırı dolu. Eski taramaları silin.'});
  const s={id:crypto.randomBytes(8).toString('hex'),parcel,name:path.basename(name),ext,size,received:0,created:Date.now(),done:false,align:null};
  fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(part(s),Buffer.alloc(0));idx.push(s);save();
  res.json({id:s.id,chunkBytes:CHUNK_MAX});
 });
 app.put('/api/scans/:id/chunk',express.raw({type:'application/octet-stream',limit:CHUNK_MAX}),(req,res)=>{
  const s=find(req.params.id);if(!s||s.done)return res.status(404).json({error:'Yükleme bulunamadı.'});
  const off=Number(req.query.offset),buf=req.body;
  if(!Buffer.isBuffer(buf)||!buf.length)return res.status(400).json({error:'Boş parça.'});
  const have=fs.statSync(part(s)).size;
  if(off+buf.length<=have)return res.json({received:have}); // aynı parça tekrar geldi
  if(off!==have)return res.status(409).json({error:'Parça sırası bozuk.',received:have});
  if(have+buf.length>s.size)return res.status(400).json({error:'Bildirilen boyut aşıldı.'});
  fs.appendFileSync(part(s),buf);s.received=have+buf.length;
  res.json({received:s.received});
 });
 app.post('/api/scans/:id/finish',(req,res)=>{
  const s=find(req.params.id);if(!s)return res.status(404).json({error:'Yükleme bulunamadı.'});
  if(s.done)return res.json(pub(s));
  const have=fs.statSync(part(s)).size;
  if(have!==s.size)return res.status(400).json({error:'Dosya eksik yüklendi ('+have+' / '+s.size+' bayt).'});
  fs.renameSync(part(s),file(s));s.done=true;delete s.received;save();
  res.json(pub(s));
 });
 app.get('/api/scans/:id/file',(req,res)=>{
  const s=find(req.params.id);if(!s||!s.done)return res.status(404).json({error:'Tarama bulunamadı.'});
  res.setHeader('Cache-Control','private, max-age=86400');
  res.sendFile(file(s),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'inline; filename="'+s.id+'.'+s.ext+'"'}});
 });
 // hizalama: yerel metre (doğu, kuzey, yukarı), yön/eğim/yatış derece, ölçek
 app.post('/api/scans/:id/align',(req,res)=>{
  const s=find(req.params.id);if(!s||!s.done)return res.status(404).json({error:'Tarama bulunamadı.'});
  const a=req.body||{};
  s.align={x:num(a.x,-5000,5000,0),y:num(a.y,-5000,5000,0),z:num(a.z,-500,500,0),yaw:num(a.yaw,-360,360,0),pitch:num(a.pitch,-360,360,0),roll:num(a.roll,-360,360,0),scale:num(a.scale,.001,1000,1),flip:Boolean(a.flip)};
  save();res.json(pub(s));
 });
 app.delete('/api/scans/:id',(req,res)=>{
  const s=find(req.params.id);if(!s)return res.status(404).json({error:'Tarama bulunamadı.'});
  fs.rmSync(file(s),{force:true});fs.rmSync(part(s),{force:true});idx=idx.filter(x=>x!==s);save();
  res.json({ok:true});
 });
}
