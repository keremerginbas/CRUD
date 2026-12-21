// Geliştirme / test için sahte ama gerçekçi veri üretir (üretim verisi içermez):
//   node scripts/test-veri.mjs <klasör>
// Oluşturur:  <klasör>/veri.db   → veri.xresoftware.com.tr biçiminde kaynak ilan veritabanı (ilanlar, fiyat_gecmisi, telefonlar)
//             <klasör>/t.sqlite  → uygulama veritabanı: mahalle_merkez dolu, emsal tablosu gerçek aktarım koduyla doldurulmuş
// Sonra sunucu:  SQLITE_PATH=<klasör>/t.sqlite VERI_DB_PATH=<klasör>/veri.db APP_PASSWORD=testtesttest1234 PORT=39xx XRE_GOREVLER=false node server/index.mjs
// Mahalle adları gerçek, merkez koordinatları YAKLAŞIKTIR; fiyatlar uydurmadır. Sonuç her çalıştırmada aynıdır (sabit tohum).
import fs from 'node:fs';
import path from 'node:path';

const dir=path.resolve(process.argv[2]||'');
if(!process.argv[2]){console.error('Kullanım: node scripts/test-veri.mjs <klasör>');process.exit(1)}
fs.mkdirSync(dir,{recursive:true});
for(const f of ['veri.db','t.sqlite','t.sqlite-wal','t.sqlite-shm'])fs.rmSync(path.join(dir,f),{force:true});

// sabit tohumlu rastgele (mulberry32) + log-normal
let s=20261221;const rnd=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const norm=()=>Math.sqrt(-2*Math.log(1-rnd()))*Math.cos(2*Math.PI*rnd()),logn=(sig)=>Math.exp(norm()*sig);
const sec=a=>a[Math.floor(rnd()*a.length)];

// il, ilçe, [mahalle, lat, lng, kenar?], konut m², arsa m² (0: arsa ilanı yok), arsa yalnız kenar mahallelerde mi
const ILCELER=[
 ['Ankara','Çankaya',[['Yukarı Bahçelievler',39.9240,32.8270],['Emek',39.9180,32.8120],['Kızılay',39.9205,32.8540],['Çukurambar',39.9060,32.8100],['Oran',39.8530,32.8330],['Ümitköy',39.8950,32.7050],['Beytepe',39.8700,32.7400,1],['Alacaatlı',39.8590,32.6800,1],['Yaşamkent',39.8630,32.6500,1],['Dodurga',39.8400,32.6300,1],['Yakupabdal',39.7400,32.9500,1]],90000,9000,true],
 ['Ankara','Etimesgut',[['Bağlıca',39.8960,32.6500],['Eryaman',39.9700,32.6300],['Elvan',39.9500,32.6200],['Yapracık',39.8700,32.5700,1],['Ahimesut',39.9480,32.6850],['Piyade',39.9400,32.6700],['Şeker',39.9450,32.6600]],55000,16000,false],
 ['Ankara','Yenimahalle',[['Kardelen',39.9700,32.7200],['Demetevler',39.9650,32.7900],['Yuva',40.0000,32.6900,1],['Karşıyaka',39.9800,32.8200],['İvedik',39.9900,32.7500],['Çamlıca',39.9500,32.7400]],60000,14000,false],
 ['Ankara','Gölbaşı',[['Bahçelievler',39.7900,32.8050],['Karşıyaka',39.8000,32.8100],['İncek',39.8300,32.7300],['Tulumtaş',39.8200,32.7600,1],['Oğulbey',39.7000,32.8400,1],['Hacılar',39.7500,32.7800,1],['Karaoğlan',39.6500,32.8300,1]],50000,6000,false],
 ['İstanbul','Kadıköy',[['Caferağa',40.9870,29.0260],['Fenerbahçe',40.9700,29.0400],['Göztepe',40.9780,29.0620],['Suadiye',40.9620,29.0830],['Kozyatağı',40.9730,29.0950],['Erenköy',40.9730,29.0760],['Feneryolu',40.9800,29.0500],['Acıbadem',41.0030,29.0450]],190000,0,false],
 ['İstanbul','Başakşehir',[['Bahçeşehir 1. Kısım',41.0630,28.6830],['Bahçeşehir 2. Kısım',41.0700,28.6700],['Kayabaşı',41.1150,28.7600],['Başak',41.0950,28.8000],['Güvercintepe',41.1000,28.7800],['Altınşehir',41.0600,28.7650],['Şamlar',41.1300,28.7400,1]],95000,30000,false],
 ['İstanbul','Silivri',[['Selimpaşa',41.0570,28.3750],['Ortaköy',41.0800,28.3300],['Gümüşyaka',41.0450,28.1000],['Kavaklı',41.0780,28.4200],['Alibey',41.0780,28.2500],['Büyükçavuşlu',41.1400,28.2200,1],['Seymen',41.1000,28.2700,1]],55000,7000,false],
 ['İzmir','Bornova',[['Kazımdirik',38.4580,27.2150],['Evka 3',38.4700,27.2400],['Erzene',38.4620,27.2200],['Özkanlar',38.4480,27.2000],['Altındağ',38.4350,27.1950],['Atatürk',38.4500,27.2300],['Yakaköy',38.5000,27.2800,1],['Kavaklıdere',38.5200,27.3500,1]],80000,20000,true],
 ['İzmir','Urla',[['Kalabak',38.3500,26.7700],['İskele',38.3600,26.7700],['Zeytinalanı',38.3700,26.7200],['Özbek',38.3900,26.6600],['Kuşçular',38.3200,26.7900,1],['Bademler',38.2700,26.8200,1],['Yağcılar',38.2900,26.6500,1],['Balıklıova',38.4200,26.5800,1]],110000,22000,false],
 ['Muğla','Bodrum',[['Yeniköy',37.0400,27.4200],['Bitez',37.0400,27.3800],['Gümbet',37.0300,27.4050],['Konacık',37.0600,27.3900],['Turgutreis',37.0100,27.2600],['Yalıkavak',37.1050,27.2900],['Gündoğan',37.1300,27.3500],['Göltürkbükü',37.1300,27.3900],['Torba',37.0850,27.4600],['Mumcular',37.1200,27.6400,1]],220000,45000,false],
 ['Antalya','Alanya',[['Mahmutlar',36.4900,32.1000],['Oba',36.5400,32.0400],['Kestel',36.5100,32.0700],['Tosmur',36.5300,32.0500],['Cikcilli',36.5600,32.0300],['Kargıcak',36.4700,32.1300],['Avsallar',36.6200,31.7700],['Konaklı',36.5800,31.8700],['Demirtaş',36.4300,32.2000,1]],85000,20000,false],
 ['Bursa','Nilüfer',[['Görükle',40.2250,28.8400],['Özlüce',40.2300,28.9000],['Beşevler',40.2000,28.9700],['İhsaniye',40.2100,28.9600],['Balat',40.2600,28.9400],['Çalı',40.1800,28.9000,1],['Kayapa',40.1900,28.8300,1],['Hasanağa',40.1900,28.7600,1],['Ataevler',40.1950,28.9500]],70000,14000,false],
];
const AYLAR=['2026-09','2026-10','2026-11','2026-12'];

const {DatabaseSync}=await import('node:sqlite');
const v=new DatabaseSync(path.join(dir,'veri.db'));
v.exec(`CREATE TABLE ilanlar(kaynak,ilan_no,kategori,tur,baslik,fiyat,para_birimi,m2,m2_fiyat,il,ilce,mahalle,kimden,ad_soyad,ilan_tarihi,aciklama,url,fotolar,ozellikler,tel_sayisi,yayin_durumu,ilk_gorulme,son_gorulme,son_bilgisayar,arama,islem);
CREATE TABLE fiyat_gecmisi(ilan_no,eski,yeni,zaman);
CREATE TABLE telefonlar(ilan_no,numara,tur);
CREATE TABLE yuklemeler(id INTEGER PRIMARY KEY AUTOINCREMENT,zaman,kaynak,bilgisayar,dosya_adi,yeni,guncellendi,ayni,hatali,sure_ms);`);
const ekle=v.prepare('INSERT INTO ilanlar VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
const fg=v.prepare('INSERT INTO fiyat_gecmisi VALUES(?,?,?,?)'),tel=v.prepare('INSERT INTO telefonlar VALUES(?,?,?)');
let no=1200000000,say={Konut:0,'İşyeri':0,Arsa:0,kiralik:0,dusus:0};
v.exec('BEGIN');
for(const [il,ilce,mahalleler,konutM2,arsaM2,arsaYalnizKenar] of ILCELER){
 for(const [mah,lat,lng,kenar] of mahalleler){
  const carpan=logn(.22)*(kenar?.7:1.05); // mahalle fiyat düzeyi
  const adet={Konut:kenar?70:260,'İşyeri':kenar?12:60,Arsa:arsaM2&&(!arsaYalnizKenar||kenar)?(kenar?90:22):0};
  for(const [kat,n] of Object.entries(adet)){
   for(let i=0;i<Math.round(n*(.8+rnd()*.4));i++){
    const ay=sec(AYLAR),ayIdx=AYLAR.indexOf(ay),gun=String(1+Math.floor(rnd()*27)).padStart(2,'0');
    const kiralik=kat!=='Arsa'&&rnd()<.2,firsat=rnd()<.06;
    const taban=(kat==='Arsa'?arsaM2:kat==='İşyeri'?konutM2*1.3:konutM2)*carpan*(1+.02*ayIdx);
    let m2=kat==='Arsa'?Math.round(250*logn(.9)+120):kat==='İşyeri'?Math.round(60*logn(.7)+25):Math.round(sec([55,75,90,110,125,140,165,200])*(.9+rnd()*.2));
    let m2f=taban*logn(.2)*(firsat?.62:1);
    let fiyat=Math.round(m2*m2f/1000)*1000;if(kiralik)fiyat=Math.round(fiyat/230/100)*100;
    const ilanNo=String(++no),ada=String(100+Math.floor(rnd()*2400)),parsel=String(1+Math.floor(rnd()*60));
    const oz=kat==='Arsa'?{'İlan No':ilanNo,'İmar Durumu':sec(['Konut','Konut','Ticari','Tarla','Villa','Bağ & Bahçe','Belirtilmemiş']),'Ada No':rnd()<.85?ada:'','Parsel No':rnd()<.85?parsel:'','Kaks (Emsal)':rnd()<.15?sec(['0.30','0.60','1.00','1.50']):'','Tapu Durumu':sec(['Müstakil Parsel','Hisseli Tapu','Müstakil Parsel'])}
     :{'İlan No':ilanNo,'Oda Sayısı':sec(['1+1','2+1','3+1','4+1']),'Bina Yaşı':String(Math.floor(rnd()*35)),'Tapu Durumu':sec(['Kat Mülkiyetli','Kat İrtifaklı'])};
    const tur=kat==='Arsa'?sec([null,null,null,'Tarla','Bağ & Bahçe','Arazi']):null;
    const pasif=rnd()<.04;
    ekle.run('sahibinden',ilanNo,kat,tur,`${mah} ${kat==='Arsa'?m2+' m² '+(firsat?'ACİL ':'')+'satılık arsa':kiralik?'kiralık '+kat.toLocaleLowerCase('tr'):'satılık '+kat.toLocaleLowerCase('tr')+' '+m2+' m²'}`,
     fiyat,'TRY',String(m2),Math.round(fiyat/m2),il,ilce,mah+' Mah.',sec(['Sahibinden','Emlak Ofisinden']),'TEST KİŞİ (okunmamalı)',`${ay}-${gun}`,'test açıklaması',
     `https://www.sahibinden.com/ilan/test-${ilanNo}/detay`,'[]',JSON.stringify(oz),1,pasif?'pasif':'aktif',`${ay}-${gun} 10:00:00`,'2026-12-20 09:00:00','PC1','test',kiralik?'Kiralık':'Satılık');
    tel.run(ilanNo,'0000000000','cep');
    say[kat]++;if(kiralik)say.kiralik++;
    if(!kiralik&&rnd()<.035){const eski=Math.round(fiyat*(1.06+rnd()*.14)/1000)*1000;fg.run(ilanNo,eski,fiyat,'2026-12-'+String(1+Math.floor(rnd()*19)).padStart(2,'0')+' 12:00:00');say.dusus++}
   }
  }
 }
}
v.exec('COMMIT');v.close();

// uygulama veritabanı: mahalle merkezleri + gerçek aktarım koduyla emsal tablosu
process.env.SQLITE_PATH=path.join(dir,'t.sqlite');process.env.VERI_DB_PATH=path.join(dir,'veri.db');process.env.XRE_GOREVLER='false';
const {pool,databaseMode}=await import('../server/db.mjs');
await import('../server/merkez.mjs');
const {upsertSql,islem,simdi,placeKey}=await import('../server/tablo.mjs');
const sql=upsertSql(databaseMode,'mahalle_merkez',['il_key','ilce_key','mahalle_key','il','ilce','mahalle','lat','lng','guncelleme'],['il_key','ilce_key','mahalle_key']);
let mm=0;await islem(pool,databaseMode,async()=>{for(const [il,ilce,mahalleler] of ILCELER)for(const [mah,lat,lng] of mahalleler){await pool.execute(sql,[placeKey(il),placeKey(ilce),placeKey(mah),il,ilce,mah,lat,lng,simdi()]);mm++}});
const {installVeri}=await import('../server/veri.mjs');
const sahte={get(){},post(){}};
const COLS=['source','listing_id','title','price','currency','area','city','district','neighborhood','city_key','district_key','neighborhood_key','category','url','imar','kaks','tapu','ada_parsel','listing_status','captured_at'];
const d=await installVeri(sahte,{pool,databaseMode,columns:COLS}).senkron();
const [[t]]=await pool.query('SELECT COUNT(*) AS n FROM comparables');
console.log(JSON.stringify({klasor:dir,kaynakIlan:say,mahalleMerkez:mm,aktarim:{okunan:d.okunan,aktarilan:d.aktarilan,atlanan:d.atlanan,hata:d.hata},emsalSatir:t.n}));
process.exit(0);
