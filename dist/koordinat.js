/* ITRF96 (GRS80) Transversal Merkatör koordinatları, köşe listesi ve DXF / NCN / CSV dışa aktarma.
   3° dilim: k0=1, DOM 27..45; 6° dilim (UTM): k0=0,9996, DOM 27/33/39/45. Y = sağa (doğu), X = yukarı (kuzey), Netcad düzeni.
   Dönüşüm: Krüger serisi (4. derece), dilim içinde mm altı doğruluk. Ortak nesne: window.A.tm, A.koordAc */
(function(){
const A=window.A,$=A.$,esc=A.esc,T=window.turf;
const GRS80={a:6378137,f:1/298.257222101};
// enlem/boylam (derece) -> {y: doğu, x: kuzey} metre
A.tm=(lat,lon,dom,k0=1,fe=500000)=>{
 const {a,f}=GRS80,n=f/(2-f),n2=n*n,n3=n2*n,n4=n3*n;
 const AA=a/(1+n)*(1+n2/4+n4/64);
 const al=[n/2-2*n2/3+5*n3/16+41*n4/180,13*n2/48-3*n3/5+557*n4/1440,61*n3/240-103*n4/140,49561*n4/161280];
 const phi=lat*Math.PI/180,dl=(lon-dom)*Math.PI/180,e=2*Math.sqrt(n)/(1+n);
 const t=Math.sinh(Math.atanh(Math.sin(phi))-e*Math.atanh(e*Math.sin(phi)));
 const xi=Math.atan2(t,Math.cos(dl)),eta=Math.atanh(Math.sin(dl)/Math.sqrt(1+t*t));
 let E=eta,N=xi;for(let j=1;j<=4;j++){E+=al[j-1]*Math.cos(2*j*xi)*Math.sinh(2*j*eta);N+=al[j-1]*Math.sin(2*j*xi)*Math.cosh(2*j*eta)}
 return {y:fe+k0*AA*E,x:k0*AA*N};
};
A.domBul=(lon,dilim=3)=>dilim==6?Math.min(45,Math.max(27,Math.round((lon-27)/6)*6+27)):Math.min(45,Math.max(27,Math.round(lon/3)*3));
const acik=r=>r.length>1&&r[0][0]==r[r.length-1][0]&&r[0][1]==r[r.length-1][1]?r.slice(0,-1):r;
const halka=f=>{const g=f.geometry;if(g.type=='Polygon')return g.coordinates[0];let b=null,ba=0;g.coordinates.forEach(p=>{const ar=T.area(T.polygon([p[0]]));if(ar>ba){ba=ar;b=p[0]}});return b};
// köşeler: saat yönünde, en kuzeydeki noktadan başlar
function koseler(p,dom,dilim){
 const k0=dilim==6?.9996:1;let r=acik(halka(p.f)).map(c=>({lon:c[0],lat:c[1],...A.tm(c[1],c[0],dom,k0)}));
 let s=0;for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length];s+=(b.y-a.y)*(b.x+a.x)}
 if(s<0)r.reverse(); // Y-X düzleminde saat yönü
 let i0=0;r.forEach((c,i)=>{if(c.x>r[i0].x)i0=i});r=r.slice(i0).concat(r.slice(0,i0));
 r.forEach((c,i)=>{const d=r[(i+1)%r.length];c.no=i+1;c.kenar=Math.hypot(d.y-c.y,d.x-c.x)});
 return r;
}
const alanYX=r=>{let s=0;for(let i=0;i<r.length;i++){const a=r[i],b=r[(i+1)%r.length];s+=a.y*b.x-b.y*a.x}return Math.abs(s)/2};
const f3=v=>v.toFixed(3),f2=v=>v.toFixed(2),tr2=v=>v.toLocaleString('tr',{minimumFractionDigits:2,maximumFractionDigits:2});
// ---------- dosyalar ----------
// DXF R12 metni ANSI_1254'te yazılır (Netcad ve AutoCAD Türkçe karakterleri doğru okur)
const CP1254={'Ğ':0xD0,'ğ':0xF0,'İ':0xDD,'ı':0xFD,'Ş':0xDE,'ş':0xFE,'Ç':0xC7,'ç':0xE7,'Ö':0xD6,'ö':0xF6,'Ü':0xDC,'ü':0xFC,'²':0xB2,'·':0xB7,'°':0xB0};
const cp1254=s=>{const b=new Uint8Array(s.length);for(let i=0;i<s.length;i++){const ch=s[i],c=s.charCodeAt(i);b[i]=c<128?c:(CP1254[ch]||0x3F)}return b};
function indir(ad,tur,veri){const u=URL.createObjectURL(new Blob([veri],{type:tur}));const a=document.createElement('a');a.href=u;a.download=ad;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)}
function dxf(p,r,dom,dilim){
 const k0=dilim==6?.9996:1,L=[];const g=(k,v)=>L.push(String(k),String(v));
 const katman=[['PARSEL',1],['NOKTA',7],['NOKTA_NO',2],['KENAR',3],['YAZI',4],['CEKME',3],['YAPI',5]];
 g(0,'SECTION');g(2,'HEADER');g(9,'$ACADVER');g(1,'AC1009');g(9,'$DWGCODEPAGE');g(3,'ANSI_1254');g(9,'$INSUNITS');g(70,6);g(0,'ENDSEC');
 g(0,'SECTION');g(2,'TABLES');g(0,'TABLE');g(2,'LAYER');g(70,katman.length);
 katman.forEach(([ad,renk])=>{g(0,'LAYER');g(2,ad);g(70,0);g(62,renk);g(6,'CONTINUOUS')});g(0,'ENDTAB');g(0,'ENDSEC');
 g(0,'SECTION');g(2,'ENTITIES');
 const cizgi=(kat,pts,kapali)=>{g(0,'POLYLINE');g(8,kat);g(66,1);g(70,kapali?1:0);g(10,0);g(20,0);g(30,0);pts.forEach(c=>{g(0,'VERTEX');g(8,kat);g(10,f3(c.y));g(20,f3(c.x));g(30,0)});g(0,'SEQEND');g(8,kat)};
 const yazi=(kat,y,x,h,s,aci=0)=>{g(0,'TEXT');g(8,kat);g(10,f3(y));g(20,f3(x));g(30,0);g(40,h);g(1,s);if(aci)g(50,aci.toFixed(2))};
 const olc=Math.max(.4,Math.min(2.5,Math.sqrt(alanYX(r))/40));
 cizgi('PARSEL',r,true);
 r.forEach((c,i)=>{g(0,'POINT');g(8,'NOKTA');g(10,f3(c.y));g(20,f3(c.x));g(30,0);yazi('NOKTA_NO',c.y+olc*.4,c.x+olc*.4,olc,String(c.no));
  const d=r[(i+1)%r.length];let aci=Math.atan2(d.x-c.x,d.y-c.y)*180/Math.PI;if(aci>90)aci-=180;if(aci<-90)aci+=180;
  yazi('KENAR',(c.y+d.y)/2,(c.x+d.x)/2,olc*.8,f2(c.kenar),aci)});
 const cx=r.reduce((s,c)=>s+c.y,0)/r.length,cy=r.reduce((s,c)=>s+c.x,0)/r.length;
 yazi('YAZI',cx-olc*4,cy+olc,olc*1.4,(p.q.adaNo||'')+'/'+(p.q.parselNo||''));
 yazi('YAZI',cx-olc*4,cy-olc*1.2,olc,tr2(alanYX(r))+' m²');
 // önerilen yapı ve çekme sınırı (Yapılaşma hesabı varsa)
 const s=A.yapi&&A.yapi.sonuc&&A.yapi.sonuc.id==p.id?A.yapi.sonuc:null;
 const ekle=(kat,f)=>{if(!f||!f.geometry)return;const polys=f.geometry.type=='MultiPolygon'?f.geometry.coordinates:[f.geometry.coordinates];polys.forEach(po=>cizgi(kat,acik(po[0]).map(c=>A.tm(c[1],c[0],dom,k0)),true))};
 if(s){ekle('CEKME',s.yer);ekle('YAPI',s.oturum)}
 g(0,'ENDSEC');g(0,'EOF');
 return cp1254(L.join('\r\n')+'\r\n');
}
const ncn=r=>r.map(c=>c.no+' '+f3(c.y)+' '+f3(c.x)+' 0.000').join('\r\n')+'\r\n';
const csv=(r,dom,dilim)=>'Nokta;Y (Saga);X (Yukari);Enlem;Boylam;Kenar (m)\r\n'+r.map(c=>c.no+';'+f3(c.y)+';'+f3(c.x)+';'+c.lat.toFixed(8)+';'+c.lon.toFixed(8)+';'+f2(c.kenar)).join('\r\n')+'\r\n'+'# ITRF96 '+dilim+' derece, DOM '+dom+'\r\n';
// rapor için tablo
A.koordTablo=p=>{const dom=A.domBul(p.lng,3),r=koseler(p,dom,3);
 return {dom,html:'<table><tr><td><b>Nokta</b></td><td><b>Y (sağa)</b></td><td><b>X (yukarı)</b></td><td><b>Kenar</b></td></tr>'+r.map(c=>'<tr><td>'+c.no+'</td><td>'+f3(c.y)+'</td><td>'+f3(c.x)+'</td><td>'+f2(c.kenar)+' m</td></tr>').join('')+'</table>'}};
// ---------- pencere ----------
A.koordAc=p=>{
 let m=$('koordM');if(!m){m=document.createElement('div');m.id='koordM';m.className='modalA';m.innerHTML='<div class=ik><header><h2 id=ko_bas></h2><button id=ko_kapat title=Kapat>×</button></header><div id=ko_gov class=gov></div></div>';document.body.appendChild(m);
  $('ko_kapat').onclick=()=>m.style.display='none';m.addEventListener('click',e=>{if(e.target==m)m.style.display='none'})}
 m.style.display='grid';$('ko_bas').textContent='Koordinatlar · '+p.baslik;
 const st={dilim:3,dom:A.domBul(p.lng,3)};
 const ciz=()=>{const r=koseler(p,st.dom,st.dilim),ad=(p.q.adaNo||'')+'_'+(p.q.parselNo||'');
  const doms=st.dilim==6?[27,33,39,45]:[27,30,33,36,39,42,45];
  $('ko_gov').innerHTML='<div class=sat><div><label class=e>Dilim</label><select id=ko_dilim><option value=3'+(st.dilim==3?' selected':'')+'>3° (TM, kadastro)</option><option value=6'+(st.dilim==6?' selected':'')+'>6° (UTM)</option></select></div>'+
   '<div><label class=e>Dilim orta meridyeni (DOM)</label><select id=ko_dom>'+doms.map(d=>'<option'+(d==st.dom?' selected':'')+'>'+d+'</option>').join('')+'</select></div></div>'+
   '<div class=not>ITRF96 (GRS80) · '+st.dilim+'° · DOM '+st.dom+' · Y sağa, X yukarı (Netcad düzeni). Parsel için önerilen DOM: '+A.domBul(p.lng,st.dilim)+'.</div>'+
   '<table class="k ko"><tr><th>Nokta</th><th>Y (sağa)</th><th>X (yukarı)</th><th>Kenar</th></tr>'+r.map(c=>'<tr><td>'+c.no+'</td><td>'+f3(c.y)+'</td><td>'+f3(c.x)+'</td><td>'+f2(c.kenar)+' m</td></tr>').join('')+'</table>'+
   '<div class=not>Alan (koordinatlardan): <b>'+tr2(alanYX(r))+' m²</b>'+(p.tk>0?' · tapuda '+p.tk.toLocaleString('tr')+' m²':'')+'. Koordinatlar TKGM parsel sorgusu geometrisinden hesaplanır; aplikasyon ve resmî işlemler için lisanslı harita mühendisi ölçümü esastır.</div>'+
   '<div class=dg style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px"><button class=dgm id=ko_dxf>DXF indir</button><button class="dgm ikinci" id=ko_ncn>NCN (Netcad nokta)</button><button class="dgm ikinci" id=ko_csv>CSV</button><button class="dgm ikinci" id=ko_kop>Tabloyu kopyala</button></div>'+
   '<div class=not style="margin-top:6px">DXF katmanları: PARSEL, NOKTA, NOKTA_NO, KENAR, YAZI'+(A.yapi&&A.yapi.sonuc&&A.yapi.sonuc.id==p.id?', CEKME (çekme sınırı), YAPI (önerilen taban)':'')+'.</div>';
  $('ko_dilim').onchange=e=>{st.dilim=+e.target.value;st.dom=A.domBul(p.lng,st.dilim);ciz()};
  $('ko_dom').onchange=e=>{st.dom=+e.target.value;ciz()};
  const dosya=ad+'_ITRF96_'+st.dilim+'d_DOM'+st.dom;
  $('ko_dxf').onclick=()=>indir(dosya+'.dxf','application/dxf',dxf(p,r,st.dom,st.dilim));
  $('ko_ncn').onclick=()=>indir(dosya+'.ncn','text/plain',ncn(r));
  $('ko_csv').onclick=()=>indir(dosya+'.csv','text/csv;charset=utf-8','﻿'+csv(r,st.dom,st.dilim));
  $('ko_kop').onclick=e=>{const t='Nokta\tY\tX\tKenar\n'+r.map(c=>c.no+'\t'+f3(c.y)+'\t'+f3(c.x)+'\t'+f2(c.kenar)).join('\n');navigator.clipboard&&navigator.clipboard.writeText(t).catch(()=>{});e.target.textContent='Kopyalandı'};
 };
 ciz();
};
A._koordTest={koseler,dxf,ncn,alanYX};
})();
