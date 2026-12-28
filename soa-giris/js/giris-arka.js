// SOA CRM giriş ekranı: kaydırdıkça iç içe fotoğrafların içine dalan sahne (WebGL 2) ve üstünde giriş kutusu.
// Sahne motoru sağlanan "infinity zoom" tasarımından uyarlanmıştır. Giriş formuna ve uygulamanın dosyalarına
// dokunmaz: form ekrana gelince sahneyi arkasına kurar, form gidince her şeyi (ekran kartı belleği dahil) bırakır.
import { BASE } from './cekirdek.js';

const ISKELET=`<canvas class="dl-fall" aria-hidden="true"></canvas><div class="dl-shade"></div>
<div class="dl-brand dl-in"><img src="${BASE}/img/marka/logo-acik.png" alt="SOA Holding" onerror="this.outerHTML='<b>SOA</b><small>HOLDING</small>'"></div>
<div class="dl-head dl-in" aria-hidden="true"><div class="dl-chap"><i></i><span class="dl-chapT"></span></div><p class="dl-title"></p></div>
<div class="dl-cards dl-in"><button type="button" class="dl-card dl-c1" aria-label="Sıradaki mekâna ilerle"><div class="dl-th"><img class="dl-thumb" alt=""></div><div class="dl-c1m"><em>Sıradaki</em><b class="dl-c1t"></b><span class="dl-c1s"></span></div><i class="dl-go"><svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 2l3 3-3 3"/></svg></i></button>
<div class="dl-card dl-c2"><div class="dl-alt">0<small>m</small></div><span>deniz seviyesinden</span></div></div>
<div class="dl-ruler dl-in" aria-hidden="true"><div class="dl-ax"></div><div class="dl-mark"></div></div>
<div class="dl-hint" aria-hidden="true"><div class="dl-m"></div>Dalmak için kaydırın</div>`;

function sahne(kok,yeniden){
const ac=new AbortController();
/* -----------------------------------------------------------------------------------------------------
   One endless dive through a ring of square photographs. Every picture holds the next one, at half size,
   exactly in its middle: the middle half of picture k IS picture k+1 (and the last one holds the first).
   Position T is a real number of pictures. At T = k + f picture k is shown enlarged 2^f, with k+1 (half
   that size) and k+2 (a quarter) laid over its middle. When k ticks over nothing changes on screen: the
   stack just starts one picture later.
----------------------------------------------------------------------------------------------------- */
const $=s=>kok.querySelector(s.replace(/#/g,'.dl-'));
const REC=false;
const SIDE={lo:512,md:1024,hi:2048};
const FRAMES=[
  {"ad": "Açık Deniz", "alt_yazi": "Ufukta şehir", "alt": 3, "w": [0.59, 1.0, 0.0, 0.8]},
  {"ad": "Körfez", "alt_yazi": "Gün batımında şehir silueti", "alt": 14, "w": [0.675, 1.0, 0.0, 0.8]},
  {"ad": "Sahil", "alt_yazi": "Nehir kıyısı yürüyüşü", "alt": 46, "w": [0.835, 1.0, 0.0, 0.8]},
  {"ad": "Kule", "alt_yazi": "Gökyüzünde evler", "alt": 150},
  {"ad": "Zirve", "alt_yazi": "Çatı terası", "alt": 234},
  {"ad": "Sonsuzluk Havuzu", "alt_yazi": "Şehrin üstünde yüzmek", "alt": 212, "w": [0.735, 0.24, 1.05, 1.0]},
  {"ad": "Havuz Köşkü", "alt_yazi": "Sürgülü cam cephe", "alt": 212},
  {"ad": "Gökyüzü Salonu", "alt_yazi": "İki cepheli oturma alanı", "alt": 212},
  {"ad": "Traverten Geçit", "alt_yazi": "Salondan yemek odasına", "alt": 212},
  {"ad": "Yemek Odası", "alt_yazi": "On iki kişilik masa", "alt": 212},
  {"ad": "Bronz Kapılar", "alt_yazi": "Yemek odasından galeriye", "alt": 212},
  {"ad": "Galeri", "alt_yazi": "Sanat koridoru", "alt": 212},
  {"ad": "Kütüphane Kapısı", "alt_yazi": "Bronz kenarlı taş", "alt": 212},
  {"ad": "Kütüphane", "alt_yazi": "Ceviz raflar", "alt": 212},
  {"ad": "Süit Kapısı", "alt_yazi": "Kütüphaneden süite", "alt": 212},
  {"ad": "Ana Süit", "alt_yazi": "Batıya bakan yatak odası", "alt": 212},
  {"ad": "Balkon", "alt_yazi": "Vadiye açılan kapı", "alt": 212},
  {"ad": "Vadi", "alt_yazi": "Nehrin ötesindeki tepeler", "alt": 204},
  {"ad": "Tepeler", "alt_yazi": "Bağlar ve selviler", "alt": 168},
  {"ad": "Tepedeki Malikâne", "alt_yazi": "Selvili yol", "alt": 96},
  {"ad": "Villa", "alt_yazi": "Taş, meşe ve zeytin", "alt": 44},
  {"ad": "Giriş Kapısı", "alt_yazi": "Ardına kadar açık meşe", "alt": 42},
  {"ad": "Giriş Holü", "alt_yazi": "Kireçtaşı ve demir", "alt": 42},
  {"ad": "Avlu Kapısı", "alt_yazi": "Holden avluya", "alt": 42},
  {"ad": "Avlu", "alt_yazi": "Yansıma havuzu", "alt": 42},
  {"ad": "Revak", "alt_yazi": "Yasemin ve fener ışığı", "alt": 42},
  {"ad": "Bahçe Salonu", "alt_yazi": "Tonozlu tavan", "alt": 42},
  {"ad": "Bahçe Kapıları", "alt_yazi": "Çelik ve cam", "alt": 42},
  {"ad": "Teras Bahçe", "alt_yazi": "Suya inen basamaklar", "alt": 30},
  {"ad": "İskele", "alt_yazi": "Fener ışığında ahşap", "alt": 4},
  {"ad": "Su Köşkü", "alt_yazi": "Suyun üstünde cam", "alt": 3},
  {"ad": "Köşk Salonu", "alt_yazi": "Ahşap ve keten", "alt": 3},
  {"ad": "Deniz Penceresi", "alt_yazi": "Ufka açılan pencere", "alt": 3}];
const CHAPS=[{"c": "T", "from": 0, "to": 16, "label": "01 · Kule", "head": "Gökyüzüne|Dalın"}, {"c": "H", "from": 17, "to": 20, "label": "02 · Tepeler", "head": "Işığı|Takip Edin"}, {"c": "V", "from": 21, "to": 27, "label": "03 · Villa", "head": "Her Kapı|Açık"}, {"c": "S", "from": 28, "to": 32, "label": "04 · Kıyı", "head": "Suya|Varın"}];
const START=4.1;
const N=FRAMES.length,wrap=k=>((k%N)+N)%N;
const src=(f,t)=>`${BASE}/img/dalis/${FRAMES.indexOf(f)+1}-${SIDE[t]}.png`;

/* ---------------- the pictures on the GPU ---------------- */
const cv=$('#fall');
const gl=cv.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'high-performance',preserveDrawingBuffer:false});
const VS=`#version 300 es
layout(location=0) in vec2 a;uniform vec2 uView;out vec2 vQ;
void main(){vec2 c=a*2.-1.;vQ=c*uView;gl_Position=vec4(c,0.,1.);}`;
/* One pass over the screen: every pixel is taken from the one picture that shows there (two only inside a soft edge),
   so the cost does not grow with the number of pictures stacked. */
const FS=`#version 300 es
precision highp float;
uniform sampler2D uA0,uB0,uA1,uB1,uA2,uB2;
uniform vec3 uOn,uMix,uLod,uLodA,uTexel,uCrisp;uniform vec2 uFeather;uniform float uScale,uTime;uniform vec4 uW0,uW1,uW2;
in vec2 vQ;out vec4 o;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
vec3 pic(in sampler2D A,in sampler2D B,vec2 p,float mixv,float lod,float lodA,float texel,float crisp,vec4 w){
  vec2 uv=p;float glint=0.;
  if(w.w>0.){               // still water breathes a little: only in this picture's own ring, dying away toward both of its edges
    vec2 c=abs(p-.5)*2.;float rho=max(c.x,c.y);
    float dy=p.y-w.x,hw=w.y+w.z*max(dy,0.);
    float m=w.w*smoothstep(.53,.62,rho)*(1.-smoothstep(.82,.95,rho))*smoothstep(.004,.05,dy)*smoothstep(0.,.025,hw-abs(p.x-.5));
    if(m>0.){float k=vnoise(p*11.+uTime*.05);
      uv.x+=m*.0007*sin(p.y*380.+uTime*1.7+k*9.);uv.y+=m*.0003*sin(p.x*150.-uTime*1.2+k*6.);
      glint=m*.03*sin(p.y*260.-uTime*2.1+k*12.);}
  }
  vec3 s=textureLod(B,uv,lod).rgb;
  if(crisp>0.){             // a picture that is shown larger than its file gets its edges firmed up, never past its neighbours
    vec2 d=vec2(texel,0.);
    vec3 a=textureLod(B,uv+d.xy,lod).rgb,b=textureLod(B,uv-d.xy,lod).rgb,c=textureLod(B,uv+d.yx,lod).rgb,e=textureLod(B,uv-d.yx,lod).rgb;
    vec3 lo=min(s,min(min(a,b),min(c,e))),hi=max(s,max(max(a,b),max(c,e)));
    s=clamp(s+crisp*(s-(a+b+c+e)*.25),lo,hi);
  }
  if(mixv<1.)s=mix(textureLod(A,uv,lodA).rgb,s,mixv);
  return s*(1.+glint);
}
void main(){
  vec2 q=vec2(vQ.x,-vQ.y)/uScale;                 // where this pixel lies in the outermost picture (0 = its middle)
  vec2 uv0=q+.5,uv1=q*2.+.5,uv2=q*4.+.5;
  float e1=min(min(uv1.x,1.-uv1.x),min(uv1.y,1.-uv1.y)),e2=min(min(uv2.x,1.-uv2.x),min(uv2.y,1.-uv2.y));
  float a1=uOn.y*(uFeather.x>0.?smoothstep(0.,uFeather.x,e1):step(0.,e1));
  float a2=uOn.z*smoothstep(0.,uFeather.y,e2);
  vec3 col=vec3(.051,.078,.125);
  if(a2<1.){
    if(a1<1.&&uOn.x>0.)col=pic(uA0,uB0,uv0,uMix.x,uLod.x,uLodA.x,uTexel.x,uCrisp.x,uW0);
    if(a1>0.){vec3 c1=pic(uA1,uB1,uv1,uMix.y,uLod.y,uLodA.y,uTexel.y,uCrisp.y,uW1);col=a1<1.?mix(col,c1,a1):c1;}
  }
  if(a2>0.){vec3 c2=pic(uA2,uB2,uv2,uMix.z,uLod.z,uLodA.z,uTexel.z,uCrisp.z,uW2);col=a2<1.?mix(col,c2,a2):c2;}
  o=vec4(col,1.);
}`;
let prog,U={},tier='hi';
function glInit(){
  const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x));return x};
  prog=gl.createProgram();gl.attachShader(prog,sh(gl.VERTEX_SHADER,VS));gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(prog));
  for(const n of['uView','uA0','uB0','uA1','uB1','uA2','uB2','uOn','uMix','uLod','uLodA','uTexel','uCrisp','uFeather','uScale','uTime','uW0','uW1','uW2'])U[n]=gl.getUniformLocation(prog,n);
  gl.useProgram(prog);['uA0','uB0','uA1','uB1','uA2','uB2'].forEach((n,i)=>gl.uniform1i(U[n],i));
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
}
async function bitmap(url){
  const r=await fetch(url,{signal:ac.signal});if(!r.ok)throw new Error(r.status+' '+url);const b=new Blob([await r.arrayBuffer()],{type:'image/webp'});   // dosyalar .png adıyla duran webp
  try{return await createImageBitmap(b,{colorSpaceConversion:'none'})}catch(e){return createImageBitmap(b)}
}
function texParams(){
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
}
function upload(bmp){                       // a small picture goes to the graphics card in one go
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,bmp);gl.generateMipmap(gl.TEXTURE_2D);texParams();
  const px=bmp.width;bmp.close&&bmp.close();return{t,px};
}
/* A large picture would hold up several frames if it were handed over at once. It goes a strip at a time instead, a few
   milliseconds every frame, and is only shown once it is complete: the dive never waits for a picture. */
const jobs=[],pool={};
/* Making a large texture is itself a pause (the card clears it first), so large textures are never thrown away: a picture
   that is let go hands its texture to the next one, and a few are made in advance while the loader is still up. */
function bigTex(px){
  const a=pool[px];if(a&&a.length)return a.pop();
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texStorage2D(gl.TEXTURE_2D,Math.floor(Math.log2(px))+1,gl.RGBA8,px,px);texParams();return t;
}
function recycle(d){const a=pool[d.px]||(pool[d.px]=[]);if(a.length<(d.keep||3))a.push(d.t);else gl.deleteTexture(d.t)}
function prewarm(px,n){
  const z=new Uint8Array(4),made=[];
  for(let i=0;i<n;i++){const t=bigTex(px);gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,z);gl.texSubImage2D(gl.TEXTURE_2D,1,0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,z);made.push(t)}
  for(const t of made)recycle({t,px,keep:n});
}
function enqueue(p,tok,bmp){const px=bmp.width;jobs.push({p,tok,bmp,t:bigTex(px),px,y:0})}
let fbR=null,fbD=null;
function pump(ms,units=99){
  const t0=performance.now();let n=0;
  while(jobs.length){
    const j=jobs[0];
    if(j.p.tok!==j.tok){recycle(j);j.bmp&&j.bmp.close&&j.bmp.close();jobs.shift();continue}      // no longer wanted
    gl.bindTexture(gl.TEXTURE_2D,j.t);
    if(j.y<j.px){                              // 1) the picture itself, a strip of rows at a time
      const h=Math.min(j.px>2048?128:256,j.px-j.y);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS,j.y);gl.texSubImage2D(gl.TEXTURE_2D,0,0,j.y,j.px,h,gl.RGBA,gl.UNSIGNED_BYTE,j.bmp);gl.pixelStorei(gl.UNPACK_SKIP_ROWS,0);
      j.y+=h;if(j.y>=j.px){j.bmp.close&&j.bmp.close();j.bmp=null;j.m=0;break}
      if(++n>=units||performance.now()-t0>ms)break;continue;
    }
    if(j.px>2048&&j.m<4){                      // 2) its half-size version, in four bands (the costly part of the smaller versions)
      if(!fbR){fbR=gl.createFramebuffer();fbD=gl.createFramebuffer()}
      const half=j.px>>1,rows=half>>2,y0=j.m*rows;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,fbR);gl.framebufferTexture2D(gl.READ_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,j.t,0);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fbD);gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,j.t,1);
      gl.blitFramebuffer(0,y0*2,j.px,(y0+rows)*2,0,y0,half,y0+rows,gl.COLOR_BUFFER_BIT,gl.LINEAR);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
      j.m++;break;
    }
    if(j.px>2048){gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_BASE_LEVEL,1);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_BASE_LEVEL,0)}
    else gl.generateMipmap(gl.TEXTURE_2D);     // 3) the rest of the smaller versions, then the picture may be shown
    jobs.shift();j.p.hi={t:j.t,px:j.px,big:1};j.p.hiS=2;arrived(j.p);break;
  }
}
/* every picture keeps up to three versions: a small one that is always there (512 px), a medium one while it is
   anywhere near (1024 px) and a sharp one while it is on screen or about to be (2048 or 4096 px, by screen size).
   "cur" is what is shown; a better version that arrives fades in over it ("nxt") and then takes its place. */
const P=FRAMES.map(f=>({f,lo:null,md:null,hi:null,mdS:0,hiS:0,tok:0,cur:null,nxt:null,fade:1}));
function arrived(p){
  const best=p.hi||p.md||p.lo;if(!best||best===p.cur||best===p.nxt)return;
  if(!p.cur){p.cur=best;p.nxt=null;p.fade=1;return}
  if(p.nxt)p.cur=p.nxt;p.nxt=best;p.fade=REC?1:0;if(REC){p.cur=best;p.nxt=null}
}
function drop(p,k){if(!p[k])return;const d=p[k];p[k]=null;if(p.cur===d||p.nxt===d){p.cur=p.hi||p.md||p.lo;p.nxt=null;p.fade=1}if(d.big)recycle(d);else gl.deleteTexture(d.t)}
let loading=0,mdLoading=0;const FAST=1.4;
function want(T,dir){
  const base=Math.floor(T),big=tier==='xl',near=big?3:6;
  const offs=dir>=0?[0,1,2,3,-1]:[0,1,2,-1,3];if(!big)offs.push(dir>=0?4:-2);if(REC)offs.push(4,5,-2);
  for(let i=0;i<N;i++){                                   // let go of what is far behind or far ahead
    let d=Math.abs(i-wrap(base));d=Math.min(d,N-d);const p=P[i];
    if(p.hiS===2&&d>near+(REC?3:0)){drop(p,'hi');p.hiS=0;p.tok++}
    else if(p.hiS===1&&d>near+1+(REC?3:0)){p.hiS=0;p.tok++}                  // still on its way but already far behind: let it go
    if(p.mdS===2&&d>13){drop(p,'md');p.mdS=0}
  }
  // while the dive is rushing past, no sharp pictures are started (nobody could see them): the medium ones carry the view
  if(REC||Math.abs(rate)<FAST)for(const o of offs){
    if(loading>=3||jobs.length>=2)break;const p=P[wrap(base+o)];if(p.hiS)continue;
    p.hiS=1;const tok=++p.tok;loading++;const t=tier;
    bitmap(src(p.f,t)).then(b=>{if(t!==tier||p.tok!==tok||p.hiS!==1){b.close&&b.close();return}
      if(b.width<=1024){p.hi=upload(b);p.hiS=2;arrived(p)}else enqueue(p,tok,b)}).catch(()=>{if(p.tok===tok)p.hiS=0}).finally(()=>{loading--});
  }
  if(tier==='md'||mdLoading||(loading>1&&Math.abs(rate)<FAST))return;            // the medium versions come one at a time, nearest first
  for(let j=0;j<=9;j++)for(const o of(j?[dir>=0?j:-j,dir>=0?-j:j]:[0])){
    if(Math.abs(o)>(o*dir>=0?9:5))continue;const p=P[wrap(base+o)];if(p.mdS||p.hiS===2)continue;
    p.mdS=1;mdLoading=1;bitmap(src(p.f,'md')).then(b=>{if(p.mdS!==1){b.close&&b.close();return}p.md=upload(b);p.mdS=2;arrived(p)}).catch(()=>{p.mdS=0}).finally(()=>{mdLoading=0});return;
  }
}
let W=0,H=0,dpr=1,cw=2,ch=2;
const STILL=matchMedia('(prefers-reduced-motion:reduce)').matches,FEATHER=.03,sstep=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
const lodOf=(px,s)=>Math.max(0,Math.log2(px/s)-.5);
function draw(T,dt){
  const k=Math.floor(T),f=T-k,side=Math.max(cw,ch);
  gl.viewport(0,0,cw,ch);gl.useProgram(prog);
  const on=[0,0,0],mix=[1,1,1],lod=[0,0,0],lodA=[0,0,0],texel=[0,0,0],crisp=[0,0,0];
  for(let i=0;i<3;i++){
    const p=P[wrap(k+i)];let cur=p.cur;
    if(cur&&p.nxt){p.fade=Math.min(1,p.fade+dt/.45);if(p.fade>=1){p.cur=cur=p.nxt;p.nxt=null}}
    const top=(p.nxt||cur),s=Math.pow(2,f-i)*side;            // s: how many screen pixels this picture spans
    if(cur){on[i]=1;mix[i]=p.nxt?p.fade:1;lod[i]=lodOf(top.px,s);lodA[i]=lodOf(cur.px,s);texel[i]=1/top.px;crisp[i]=Math.max(0,Math.min(1.4,(s/top.px-.7)*1.5))}
    gl.activeTexture(gl.TEXTURE0+i*2);gl.bindTexture(gl.TEXTURE_2D,cur?cur.t:null);
    gl.activeTexture(gl.TEXTURE1+i*2);gl.bindTexture(gl.TEXTURE_2D,top?top.t:null);
    const w=STILL?null:p.f.w;gl.uniform4f(U['uW'+i],w?w[0]:0,w?w[1]:0,w?w[2]:0,w?w[3]:0);
  }
  gl.uniform2f(U.uView,cw/side*.5,ch/side*.5);gl.uniform1f(U.uScale,Math.pow(2,f));gl.uniform1f(U.uTime,(performance.now()/1000)%3600);
  gl.uniform3fv(U.uOn,on);gl.uniform3fv(U.uMix,mix);gl.uniform3fv(U.uLod,lod);gl.uniform3fv(U.uLodA,lodA);gl.uniform3fv(U.uTexel,texel);gl.uniform3fv(U.uCrisp,crisp);
  // the soft edge of the picture that is about to fill the screen closes as it arrives, so the handover is exact
  gl.uniform2f(U.uFeather,FEATHER*(1-sstep(.72,1,f)),FEATHER);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
}
function setTier(px){
  const t=px>1100?'hi':'md';if(t===tier)return;tier=t;
  for(const p of P){if(p.hi){drop(p,'hi')}p.hiS=0;p.tok++}
  for(const k in pool)if(+k!==SIDE[tier]){pool[k].forEach(x=>gl.deleteTexture(x));delete pool[k]}
}
function resize(){
  W=innerWidth;H=innerHeight;dpr=Math.min(devicePixelRatio||1,2);
  while(W*H*dpr*dpr>9.5e6&&dpr>1)dpr-=.25;
  cw=Math.max(2,Math.round(W*dpr));ch=Math.max(2,Math.round(H*dpr));
  if(cv.width!==cw||cv.height!==ch){cv.width=cw;cv.height=ch}
  setTier(Math.max(cw,ch));buildRuler();
}

/* ---------------- the dive ---------------- */
const CRUISE=matchMedia('(prefers-reduced-motion:reduce)').matches?0:.085,MAX=3.2;let T=START,rate=0,heading=1,resting=false,last=0;
function push(d){rate=Math.max(-MAX,Math.min(MAX,rate+d));if(Math.abs(rate)>.06)heading=Math.sign(rate);resting=false;kok.classList.add('moved')}
kok.addEventListener('wheel',e=>{if(e.ctrlKey)return;e.preventDefault();const u=e.deltaMode===1?32:e.deltaMode===2?H:1;push(Math.max(-240,Math.min(240,e.deltaY*u))*.0022)},{passive:false,signal:ac.signal});
let drag=null;
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);drag={y:e.clientY};cv.classList.add('drag')});
cv.addEventListener('pointermove',e=>{if(!drag)return;push((drag.y-e.clientY)*.008);drag.y=e.clientY});
const letGo=()=>{drag=null;cv.classList.remove('drag')};cv.addEventListener('pointerup',letGo);cv.addEventListener('pointercancel',letGo);
addEventListener('keydown',e=>{if(e.target.closest&&e.target.closest('input,button,a,textarea'))return;const k=e.key;if([' ','ArrowUp','ArrowDown','PageUp','PageDown'].includes(k))e.preventDefault();
  if(k===' '){resting=!resting;rate=0}if(k==='ArrowDown'||k==='PageDown')push(.9);if(k==='ArrowUp'||k==='PageUp')push(-.9)},{signal:ac.signal});
$('#c1').addEventListener('click',()=>push(1.5));

/* ---------------- the page around it ---------------- */
const chapOf=i=>CHAPS.findIndex(c=>c.from<=c.to?(i>=c.from&&i<=c.to):(i>=c.from||i<=c.to));
const lines=h=>h.split('|').map(l=>`<span class="dl-ln"><span>${l}</span></span>`).join('');
let shownChap=-1,shownNext=-1,tok=0;const title=$('#title');
function setChapter(c){
  if(c===shownChap||c<0)return;const first=shownChap<0;shownChap=c;const ch=CHAPS[c],my=++tok;
  if(first){$('#chapT').textContent=ch.label;title.innerHTML=lines(ch.head);return}
  title.classList.add('out');$('#chap').style.opacity=0;
  setTimeout(()=>{if(my!==tok)return;$('#chapT').textContent=ch.label;$('#chap').style.opacity='';title.innerHTML=lines(ch.head);
    title.classList.remove('out');title.classList.add('pre');void title.offsetWidth;title.classList.remove('pre')},820);
}
function setNext(i){
  if(i===shownNext)return;shownNext=i;const f=FRAMES[i],els=kok.querySelectorAll('.dl-c1 b,.dl-c1 span');
  $('#thumb').src=src(f,'lo');els.forEach(e=>e.style.opacity=0);
  setTimeout(()=>{if(shownNext!==i||!$('#c1t'))return;$('#c1t').textContent=f.ad;$('#c1s').textContent=f.alt_yazi;els.forEach(e=>e.style.opacity=1)},230);
}
const AMAX=240;let altShown=-1,rulerH=0;
const altitude=()=>{const k=Math.floor(T),f=T-k,a=FRAMES[wrap(k)].alt,b=FRAMES[wrap(k+1)].alt,t=f*f*(3-2*f);return a+(b-a)*t};
function buildRuler(){
  const r=$('#ruler');r.querySelectorAll('.dl-tk,.dl-lb').forEach(e=>e.remove());rulerH=r.clientHeight;
  for(let v=0;v<=AMAX;v+=10){const y=(1-v/AMAX)*rulerH,major=v%60===0;const t=document.createElement('i');t.className='dl-tk';t.style.cssText=`top:${y}px;width:${major?14:v%30===0?8:4}px;opacity:${major?1:.6}`;r.appendChild(t);
    if(major){const l=document.createElement('span');l.className='dl-lb';l.style.top=y+'px';l.textContent=v+' m';r.appendChild(l)}}
}
function ui(dt){
  const a=altitude();altShown=altShown<0?a:altShown+(a-altShown)*Math.min(1,dt*6);
  const shown=Math.round(altShown);if(ui.a!==shown){ui.a=shown;$('#alt').firstChild.nodeValue=shown.toLocaleString('tr-TR')}
  $('#mark').style.top=((1-Math.max(0,Math.min(AMAX,altShown))/AMAX)*rulerH).toFixed(1)+'px';
  // the big line changes only when the dive is clearly inside another chapter, a few times in the whole ring
  const ca=chapOf(wrap(Math.floor(T+.42))),cb=chapOf(wrap(Math.floor(T+.58)));if(ca===cb)setChapter(ca);
  setNext(wrap(Math.floor(T+.5)+1));
}

function loop(now){
  if(ac.signal.aborted)return;
  const dt=last?Math.min(.05,(now-last)/1000):0;last=now;
  const target=resting?0:CRUISE*heading;
  rate+=(target-rate)*(1-Math.exp(-dt*(Math.abs(rate)>Math.abs(target)?1.6:.8)));
  T+=rate*dt;
  want(T,heading);pump(dt>.011?2.4:1,dt>.011?2:1);draw(T,dt);ui(dt);requestAnimationFrame(loop);      // one strip a frame at 120 Hz, two at 60
}
const sharpReady=()=>[0,1,2].every(i=>P[wrap(Math.floor(T)+i)].hiS===2);
async function start(){
  glInit();resize();addEventListener('resize',resize,{signal:ac.signal});
  cv.addEventListener('webglcontextlost',e=>{e.preventDefault();kok.classList.remove('ready')});
  cv.addEventListener('webglcontextrestored',()=>{if(!ac.signal.aborted)yeniden()});
  want(T,1);
  // Giriş kutusu hiçbir şeyi beklemez. Sahne, açılış görüntüsünün küçük fotoğrafları gelince görünür; kalanlar arkadan iner.
  const kucuk=i=>{const p=P[wrap(i)];return bitmap(src(p.f,'lo')).then(b=>{if(ac.signal.aborted)return;p.lo=upload(b);arrived(p)})};
  const ilk=[4,5,6,3,7];await Promise.all(ilk.slice(0,3).map(kucuk));
  if(ac.signal.aborted)return;
  ui(0);draw(T,0);kok.classList.add('ready');
  requestAnimationFrame(t=>{last=t;loop(t)});
  const kalan=Array.from({length:N},(_,j)=>j+3).filter(j=>!ilk.slice(0,3).includes(wrap(j)));
  await Promise.all([0,1,2,3].map(async()=>{while(kalan.length&&!ac.signal.aborted)await kucuk(kalan.shift()).catch(()=>{})}));
}
kok.classList.add('dalis');
const gecersiz=()=>{if(!ac.signal.aborted)kok.classList.add('dl-duz')};      // WebGL yoksa ya da fotoğraflar inmezse: sabit fotoğraf
if(gl)start().catch(gecersiz);else gecersiz();
return()=>{ac.abort();const x=gl&&gl.getExtension('WEBGL_lose_context');x&&x.loseContext()};
}

let acik=null;
function kapat(){if(!acik)return;acik.dur();acik.parca.forEach(e=>e.remove());acik.giris.classList.remove('dalis','ready','moved','dl-duz');acik=null}
function ac_(giris){
  const t=document.createElement('template');t.innerHTML=ISKELET;const parca=[...t.content.children];giris.prepend(...parca);
  acik={giris,parca,dur:()=>{}};acik.dur=sahne(giris,()=>{kapat();ac_(giris)});
}
function bak(){
  const giris=document.getElementById('giris-form')?.closest('.giris');
  if(acik&&acik.giris!==giris)kapat();
  if(!giris||acik)return;
  acik={giris,parca:[],dur:()=>{}};
  let l=document.querySelector('link[data-stil="giris-arka"]');
  const kur=()=>{if(acik&&acik.giris===giris&&!acik.parca.length&&giris.isConnected)ac_(giris)};
  if(l)return kur();
  l=document.createElement('link');l.rel='stylesheet';l.href=BASE+'/css/giris-arka.css';l.dataset.stil='giris-arka';l.onload=kur;document.head.append(l);
}
let bekleyen=0;
new MutationObserver(()=>{if(!bekleyen)bekleyen=requestAnimationFrame(()=>{bekleyen=0;bak()})}).observe(document.body,{childList:true,subtree:true});
bak();
