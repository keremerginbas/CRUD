// Döviz, altın, enflasyon ve konut fiyat endeksi.
// Bir gayrimenkul yatırımının ABD doları, euro, gram altın ve enflasyon karşısındaki yerini; ilin ve bölgenin uzun dönem
// konut fiyat düzeyini verir. Okuma yalnız yerel depodan (bellek + tablo) yapılır: hiçbir kullanıcı isteği dış kaynağa gitmez.
//
// Kaynak seçimi (hukuki gerekçe): www.tcmb.gov.tr içeriğinin ticari amaçla kullanımı TCMB'nin yazılı iznine bağlıdır; EVDS
// kullanım şartları ise kaynak gösterilerek (ticari üründe de) kullanıma izin verir, yeter ki veri ek ücret olarak yansıtılmasın.
// Bu yüzden bütün seriler EVDS'den alınır; www.tcmb.gov.tr'ye (kur XML arşivi, TÜFE sayfası) istek atılmaz.
//   USD, EUR      TP.DK.USD.A.YTL / TP.DK.EUR.A.YTL  gösterge niteliğindeki döviz alış kuru; aylık ortalama (TÜİK'in tanımı)
//   gram altın    TP.ALTINPIYASA.KAP02               Borsa İstanbul kapanış fiyatı TL/kg; işlem olmayan (0) günler atılır
//   TÜFE          TP.TUKFIY2025.GENEL                TÜİK genel endeksi, 2025=100
//   KFE           TP.KFE.*                           TCMB Konut Fiyat Endeksi, Türkiye + 19 bölge
//   birim fiyat   TP.BIRIMFIYAT.*                    il bazında ortanca konut m² değeri, çeyreklik
// EVDS'ye iki yoldan gidilir: EVDS_API_KEY tanımlıysa resmî web servis (başlıkta "key"), değilse EVDS sitesinin herkese açık
// arayüz ucu. Arayüz ucu belgelenmemiştir; değişirse depo son iyi değerlerle çalışmayı sürdürür ve durum sayfası hatayı gösterir.
// Yedekler yalnız EVDS yanıt vermediğinde: kur için ECB referans kuru, TÜFE için TÜİK bülteni. Yedekten gelen aylar işaretlenir.
import fs from 'node:fs';
import {tabloKur,upsertSql,simdi,placeKey} from './tablo.mjs';
import {gorevKaydet,gorevCalistir} from './gorev.mjs';

const UA='Mozilla/5.0 (compatible; XRE-Parsel-Sorgu/1.0)';
const EVDS='https://evds3.tcmb.gov.tr/igmevdsms-dis';
const ECB='https://data-api.ecb.europa.eu/service/data/EXR/M.TRY+USD.EUR.SP00.A?format=csvdata&detail=dataonly';
const TUIK='https://veriportali.tuik.gov.tr/api/tr/press';
const TOHUM_DOSYA=new URL('./veri/kur-tohum.json',import.meta.url);

const ILK_AY='2005-01';     // TÜFE (2025=100) serisi ve yeni TL bu ayda başlar; öncesi için reel karşılaştırma yapılamaz
const ISTEK_BUTCESI=8;      // bir güncelleme çalışmasında en çok dış istek
const ARALIK_MS=1500;       // aynı ana makineye iki istek arasında en az bekleme
const DENEME_SAAT=20;       // bir kaynak (başarılı ya da başarısız) en erken bu kadar saat sonra yeniden denenir
const PENCERE_AY=29;        // günlük serilerde en çok geriye gidilecek ay (resmî serviste istek başına 1000 gözlem sınırı var)

const CEKIRDEK=['usd','eur','altin_gram_tl_bist','tufe'];
const KFE_KODLARI=['TR','TR10','TR51','TR31','TR21','TR22','TR32','TR33','TR41','TR42','TR52','TR61','TR62','TR63','TR7','TR8','TR9','TRA','TRB','TRC'];
const BOLGELER={
 TR:'Türkiye',TR10:'TR10 (İstanbul)',TR51:'TR51 (Ankara)',TR31:'TR31 (İzmir)',TR21:'TR21 (Edirne, Kırklareli, Tekirdağ)',
 TR22:'TR22 (Balıkesir, Çanakkale)',TR32:'TR32 (Aydın, Denizli, Muğla)',TR33:'TR33 (Afyonkarahisar, Kütahya, Manisa, Uşak)',
 TR41:'TR41 (Bursa, Eskişehir, Bilecik)',TR42:'TR42 (Bolu, Kocaeli, Sakarya, Yalova, Düzce)',TR52:'TR52 (Konya, Karaman)',
 TR61:'TR61 (Antalya, Burdur, Isparta)',TR62:'TR62 (Adana, Mersin)',TR63:'TR63 (Hatay, Kahramanmaraş, Osmaniye)',
 TR7:'TR7 (Nevşehir, Niğde, Kırıkkale, Kırşehir, Aksaray, Kayseri, Sivas, Yozgat)',
 TR8:'TR8 (Zonguldak, Karabük, Bartın, Kastamonu, Çankırı, Sinop, Samsun, Tokat, Çorum, Amasya)',
 TR9:'TR9 (Trabzon, Ordu, Giresun, Rize, Artvin, Gümüşhane)',TRA:'TRA (Erzurum, Erzincan, Bayburt, Ağrı, Kars, Iğdır, Ardahan)',
 TRB:'TRB (Malatya, Elazığ, Bingöl, Tunceli, Van, Muş, Bitlis, Hakkari)',
 TRC:'TRC (Gaziantep, Adıyaman, Kilis, Şanlıurfa, Diyarbakır, Mardin, Batman, Şırnak, Siirt)',
};
// il → [KFE bölge kodu, birim fiyat seri eki]. Ekler EVDS'de düzensizdir (IST, ANK, AFYON, ANTEP, MARAS, URFA…): addan üretilmez.
const ILLER={
 'Adana':['TR62','ADANA'],'Adıyaman':['TRC','ADIYAMAN'],'Afyonkarahisar':['TR33','AFYON'],'Ağrı':['TRA','AGRI'],'Aksaray':['TR7','AKSARAY'],
 'Amasya':['TR8','AMASYA'],'Ankara':['TR51','ANK'],'Antalya':['TR61','ANTALYA'],'Ardahan':['TRA','ARDAHAN'],'Artvin':['TR9','ARTVIN'],
 'Aydın':['TR32','AYDIN'],'Balıkesir':['TR22','BALIKESIR'],'Bartın':['TR8','BARTIN'],'Batman':['TRC','BATMAN'],'Bayburt':['TRA','BAYBURT'],
 'Bilecik':['TR41','BILECIK'],'Bingöl':['TRB','BINGOL'],'Bitlis':['TRB','BITLIS'],'Bolu':['TR42','BOLU'],'Burdur':['TR61','BURDUR'],
 'Bursa':['TR41','BURSA'],'Çanakkale':['TR22','CANAKKALE'],'Çankırı':['TR8','CANKIRI'],'Çorum':['TR8','CORUM'],'Denizli':['TR32','DENIZLI'],
 'Diyarbakır':['TRC','DIYARBAKIR'],'Düzce':['TR42','DUZCE'],'Edirne':['TR21','EDIRNE'],'Elazığ':['TRB','ELAZIG'],'Erzincan':['TRA','ERZINCAN'],
 'Erzurum':['TRA','ERZURUM'],'Eskişehir':['TR41','ESKISEHIR'],'Gaziantep':['TRC','ANTEP'],'Giresun':['TR9','GIRESUN'],'Gümüşhane':['TR9','GUMUSHANE'],
 'Hakkari':['TRB','HAKKARI'],'Hatay':['TR63','HATAY'],'Iğdır':['TRA','IGDIR'],'Isparta':['TR61','ISPARTA'],'İstanbul':['TR10','IST'],
 'İzmir':['TR31','IZM'],'Kahramanmaraş':['TR63','MARAS'],'Karabük':['TR8','KARABUK'],'Karaman':['TR52','KARAMAN'],'Kars':['TRA','KARS'],
 'Kastamonu':['TR8','KASTAMONU'],'Kayseri':['TR7','KAYSERI'],'Kırıkkale':['TR7','KIRIKKALE'],'Kırklareli':['TR21','KIRKLARELI'],
 'Kırşehir':['TR7','KIRSEHIR'],'Kilis':['TRC','KILIS'],'Kocaeli':['TR42','KOCAELI'],'Konya':['TR52','KONYA'],'Kütahya':['TR33','KUTAHYA'],
 'Malatya':['TRB','MALATYA'],'Manisa':['TR33','MANISA'],'Mardin':['TRC','MARDIN'],'Mersin':['TR62','MERSIN'],'Muğla':['TR32','MUGLA'],
 'Muş':['TRB','MUS'],'Nevşehir':['TR7','NEVSEHIR'],'Niğde':['TR7','NIGDE'],'Ordu':['TR9','ORDU'],'Osmaniye':['TR63','OSMANIYE'],'Rize':['TR9','RIZE'],
 'Sakarya':['TR42','SAKARYA'],'Samsun':['TR8','SAMSUN'],'Siirt':['TRC','SIIRT'],'Sinop':['TR8','SINOP'],'Sivas':['TR7','SIVAS'],
 'Şanlıurfa':['TRC','URFA'],'Şırnak':['TRC','SIRNAK'],'Tekirdağ':['TR21','TEKIRDAG'],'Tokat':['TR8','TOKAT'],'Trabzon':['TR9','TRABZON'],
 'Tunceli':['TRB','TUNCELI'],'Uşak':['TR33','USAK'],'Van':['TRB','VAN'],'Yalova':['TR42','YALOVA'],'Yozgat':['TR7','YOZGAT'],
 'Zonguldak':['TR8','ZONGULDAK'],
};
const TURKIYE={ad:'Türkiye',kfe:'TR',bf:'TR'};
const IL_DIZIN=new Map(Object.entries(ILLER).map(([ad,[kfe,bf]])=>[placeKey(ad),{ad,kfe,bf}]));
for(const [takma,ad] of [['afyon','Afyonkarahisar'],['icel','Mersin'],['urfa','Şanlıurfa'],['antep','Gaziantep'],['maras','Kahramanmaraş'],['k maras','Kahramanmaraş'],['izmit','Kocaeli'],['adapazari','Sakarya'],['antakya','Hatay']])IL_DIZIN.set(takma,IL_DIZIN.get(placeKey(ad)));
for(const t of ['turkiye','turkiye geneli','tr'])IL_DIZIN.set(t,TURKIYE);
function ilBul(il){
 if(typeof il!=='string'||!il.trim()||il.length>60)return null;
 return IL_DIZIN.get(placeKey(il))||null;
}

const KAYNAK_AD={
 'evds-kur':'TCMB EVDS — döviz alış kurları (günlük)','evds-altin':'TCMB EVDS — Borsa İstanbul altın kapanış fiyatı',
 'evds-tufe':'TCMB EVDS — TÜİK TÜFE (2025=100)','evds-kfe':'TCMB EVDS — Konut Fiyat Endeksi','evds-birimfiyat':'TCMB EVDS — konut birim fiyatları',
 'ecb-kur':'ECB referans kuru (yedek)','tuik-tufe':'TÜİK TÜFE bülteni (yedek)','tohum':'Tohum dosyası (server/veri/kur-tohum.json)',
};
const SERI_KAYNAK={
 usd:'TCMB EVDS — gösterge niteliğindeki döviz alış kuru (ABD doları), aylık ortalama',
 eur:'TCMB EVDS — gösterge niteliğindeki döviz alış kuru (euro), aylık ortalama',
 altinGram:'Borsa İstanbul Kıymetli Madenler Piyasası kapanış fiyatı (has altın, TL/gr), aylık ortalama — TCMB EVDS üzerinden',
 tufe:'TÜİK Tüketici Fiyat Endeksi (2025=100) — TCMB EVDS üzerinden',
 kfeTR:'TCMB Konut Fiyat Endeksi, Türkiye — EVDS',
};
const KONUT_UYARI='Konut kredisi için hazırlanan değerleme (ekspertiz) raporlarındaki konutların ortanca m² değeridir; arsa ya da tarla fiyatı değildir, ilan ya da satış fiyatı da değildir. İl geneli için tek değerdir; ilçe ve mahalle ayrımı yoktur.';

// ---------- tarih ve sayı yardımcıları ----------
const p2=n=>String(n).padStart(2,'0');
const AY_RE=/^(19|20)\d{2}-(0[1-9]|1[0-2])$/;
// Türkiye yıl boyu UTC+3'tür; "bugün" İstanbul takvimiyle alınır ki sunucunun saat dilimi ay sınırını kaydırmasın.
const bugunTR=()=>new Date(Date.now()+3*3600e3).toISOString().slice(0,10);
const ayNo=ay=>Number(ay.slice(0,4))*12+Number(ay.slice(5,7))-1;
const ayAd=no=>Math.floor(no/12)+'-'+p2(no%12+1);
const ayEkle=(ay,n)=>ayAd(ayNo(ay)+n);
const ceyrekNo=c=>Number(c.slice(0,4))*4+Number(c.slice(6))-1;
const ceyrekAd=no=>Math.floor(no/4)+'-Q'+(no%4+1);
const ceyrekAylari=c=>{const ilk=(Number(c.slice(6))-1)*3+1;return [0,1,2].map(i=>c.slice(0,4)+'-'+p2(ilk+i))};
const trTarih=iso=>iso.split('-').reverse().join('-');   // EVDS tarihleri gg-aa-yyyy ister
const yuvarla=(x,n=2)=>x==null||!Number.isFinite(x)?null:Math.round(x*10**n)/10**n;
const yuzde=oran=>yuvarla((oran-1)*100,2);
const ortalama=a=>a.reduce((x,y)=>x+y,0)/a.length;
const sayi=v=>{
 if(v==null||v===''||v==='ND')return null;
 const n=typeof v==='number'?v:Number(String(v).replace(',','.'));
 return Number.isFinite(n)?n:null;
};
const hata=(mesaj,kod)=>Object.assign(Error(mesaj),{kod});
// EVDS "Tarih" alanı: aylık '2026-11' (resmî serviste '2026-1' olabilir), çeyreklik '2026-3Ç' ya da '2026-Q3', günlük '18-12-2026'.
function evdsDonem(t){
 t=String(t==null?'':t).trim().normalize('NFC');
 let m;
 if((m=/^(\d{4})-(\d{1,2})$/.exec(t)))return m[1]+'-'+p2(m[2]);
 if((m=/^(\d{4})-(?:Q([1-4])|([1-4])Ç)$/.exec(t)))return m[1]+'-Q'+(m[2]||m[3]);
 if((m=/^(\d{2})-(\d{2})-(\d{4})$/.exec(t)))return m[3]+'-'+m[2]+'-'+m[1];
 return null;
}

// ---------- depo: bellek + tablo ----------
// Veri küçüktür (≈ 11 bin sayı): tamamı bellekte tutulur, okumalar tabloya gitmez. Tablo kalıcı kopyadır.
const depo={
 seri:new Map(),      // seri adı → Map(dönem → {d: değer, g: geçici (0|1), k: kaynak, t: yazım zamanı})
 gunluk:new Map(),    // 'YYYY-MM-DD' → [usdAlış, usdSatış, eurAlış, eurSatış]  (son ~400 gün)
 kaynak:new Map(),    // kaynak adı → {son_deneme, son_basari, son_hata, son_donem, ardisik_hata}
 tohum:null,          // {uretim, sonAy}
 surum:0,             // her yazımda artar; türetilmiş özetlerin önbelleği buna bakar
 yazim:Promise.resolve(), // tohumun tabloya yazımı (arka planda sürer)
};
let db=null;          // {pool, mode}; installKur çağrılmadıysa null: işlevler yalnız tohum dosyasıyla çalışır
let kurulum=null;     // kurulum sözü; okuma işlevleri bunu bekler
let tohumBellekte=false;

const seriAl=ad=>{let m=depo.seri.get(ad);if(!m){m=new Map();depo.seri.set(ad,m)}return m};
const kayit=(seri,donem)=>{const m=depo.seri.get(seri);return m?m.get(donem)||null:null};
const deger=(seri,donem)=>{const e=kayit(seri,donem);return e?e.d:null};
// Bitmemiş ayın geçici ortalaması karşılaştırmalara girmez.
const kesin=(seri,donem)=>{const e=kayit(seri,donem);return e&&!e.g?e.d:null};
const siraOnbellek=new Map();
function sirali(seri){
 const o=siraOnbellek.get(seri);
 if(o&&o.surum===depo.surum)return o.liste;
 const m=depo.seri.get(seri),liste=m?[...m.keys()].sort():[];
 siraOnbellek.set(seri,{surum:depo.surum,liste});
 return liste;
}
function bellegeKoy(satirlar,zaman){
 for(const s of satirlar)seriAl(s.seri).set(s.donem,{d:s.deger,g:s.gecici?1:0,k:s.kaynak,t:zaman});
 depo.surum++;
}
// Çok satırlı tek INSERT: ayrı BEGIN/COMMIT açılmaz. Bağlantı bütün modüllerce paylaşıldığı için, başka bir modülün
// açık işlemiyle iç içe BEGIN hatasına düşmemek (ve onun işlemini geri almamak) için her parça tek cümledir.
async function cokluYaz(tablo,sutunlar,anahtarlar,satirlar){
 if(!db||!satirlar.length)return;
 const tek=upsertSql(db.mode,tablo,sutunlar,anahtarlar),grup='('+sutunlar.map(()=>'?').join(',')+')';
 for(let i=0;i<satirlar.length;i+=100){
  const parca=satirlar.slice(i,i+100);
  await db.pool.execute(tek.replace(' VALUES'+grup,' VALUES'+parca.map(()=>grup).join(',')),parca.flat());
  // SQLite çağrı süresince olay döngüsünü tutar: büyük yazımlarda araya nefes payı konur
  if((i/100)%4===3)await new Promise(r=>setTimeout(r,20));
 }
}
const SERI_SUTUN=['seri','donem','deger','gecici','kaynak','guncelleme'];
const tabloyaYaz=(satirlar,zaman)=>cokluYaz('piyasa_seri',SERI_SUTUN,['seri','donem'],satirlar.map(s=>[s.seri,s.donem,s.deger,s.gecici?1:0,s.kaynak,zaman]));
// Güncelleme yazımı: yalnız değişen satırlar tabloya gider; bellek ancak tablo yazımı başarılıysa değişir.
// Boş değer hiç yazılmaz: kaynak bir dönemi boş döndürürse eldeki son iyi değer korunur.
async function seriYaz(satirlar){
 const zaman=simdi(),degisen=satirlar.filter(s=>{
  if(!Number.isFinite(s.deger))return false;
  const e=kayit(s.seri,s.donem);
  return !e||e.d!==s.deger||e.g!==(s.gecici?1:0)||e.k!==s.kaynak;
 });
 if(!degisen.length)return 0;
 await tabloyaYaz(degisen,zaman);
 bellegeKoy(degisen,zaman);
 return degisen.length;
}
async function gunlukYaz(gunler){
 const zaman=simdi(),degisen=gunler.filter(g=>{const e=depo.gunluk.get(g.tarih);return !e||e[0]!==g.usdA||e[1]!==g.usdS||e[2]!==g.eurA||e[3]!==g.eurS});
 // EVDS'de tarih kurun geçerli olduğu gündür (bülten bir önceki iş günü 15:30'da ilan edilir); bülten numarası EVDS'de yoktur.
 await cokluYaz('kur_gunluk',['tarih','gecerlilik','usd_alis','usd_satis','eur_alis','eur_satis','bulten_no','durum','kaynak','guncelleme'],['tarih'],
  degisen.map(g=>[g.tarih,g.tarih,g.usdA,g.usdS,g.eurA,g.eurS,null,'var','evds',zaman]));
 for(const g of degisen)depo.gunluk.set(g.tarih,[g.usdA,g.usdS,g.eurA,g.eurS]);
 if(depo.gunluk.size>420){const eski=[...depo.gunluk.keys()].sort().slice(0,depo.gunluk.size-400);for(const k of eski)depo.gunluk.delete(k)}
 return degisen.length;
}
const kaynakDurum=ad=>depo.kaynak.get(ad)||{son_deneme:null,son_basari:null,son_hata:null,son_donem:null,ardisik_hata:0};
async function kaynakYaz(ad,k){
 depo.kaynak.set(ad,k);depo.surum++;
 if(!db)return;
 try{await db.pool.execute(upsertSql(db.mode,'piyasa_kaynak',['kaynak','son_deneme','son_basari','son_hata','son_donem','ardisik_hata'],['kaynak']),[ad,k.son_deneme,k.son_basari,k.son_hata,k.son_donem,k.ardisik_hata||0])}
 catch(e){console.error('[KUR] kaynak durumu yazılamadı:',e.message)}
}

// ---------- tohum ----------
// Tohum dosyası: aylık / çeyreklik diziler bir başlangıç dönemiyle hizalıdır (boş = null).
function tohumOku(){
 const t=JSON.parse(fs.readFileSync(TOHUM_DOSYA,'utf8')),satirlar=[];
 const ekle=(seri,donem,v,gecici,kaynak='evds')=>{if(Number.isFinite(v))satirlar.push({seri,donem,deger:v,gecici:gecici?1:0,kaynak})};
 // 2005-2008'de Borsa İstanbul TL kapanışı seyrektir; 10 günden az kapanışı olan aylar USD/ons kapanışından türetilmiştir.
 const turetilmis=new Set(t.altinTuretilmisAylar||[]);
 for(const [ad,dizi] of Object.entries(t.aylik.seriler))dizi.forEach((v,i)=>{
  const ay=ayEkle(t.aylik.bas,i);
  ekle(ad,ay,v,false,ad==='altin_gram_tl_bist'&&turetilmis.has(ay)?'evds-ons':'evds');
 });
 for(const [kod,dizi] of Object.entries(t.kfe.seriler))dizi.forEach((v,i)=>ekle('kfe:'+kod,ayEkle(t.kfe.bas,i),v));
 const c0=ceyrekNo(t.birimfiyat.bas);
 for(const [ek,dizi] of Object.entries(t.birimfiyat.seriler))dizi.forEach((v,i)=>ekle('birimfiyat:TP.BIRIMFIYAT.'+ek,ceyrekAd(c0+i),v));
 if(t.gecici&&AY_RE.test(t.gecici.ay))for(const ad of CEKIRDEK)ekle(ad,t.gecici.ay,t.gecici[ad],true);
 const gunler=(t.gunluk||[]).map(g=>({tarih:g[0],usdA:g[1],usdS:g[2],eurA:g[3],eurS:g[4]}));
 return {uretim:t.uretim,sonAy:t.sonAy,satirlar,gunler};
}
// installKur çağrılmadan (veritabanı olmadan) bir okuma işlevi kullanılırsa: yalnız tohumla çalış.
function tohumBellege(){
 tohumBellekte=true;
 try{
  const t=tohumOku();
  bellegeKoy(t.satirlar,t.uretim);
  for(const g of t.gunler)depo.gunluk.set(g.tarih,[g.usdA,g.usdS,g.eurA,g.eurS]);
  depo.tohum={uretim:t.uretim,sonAy:t.sonAy};
 }catch(e){console.error('[KUR] tohum dosyası okunamadı:',e.message)}
}
const hazirOl=()=>{if(kurulum)return kurulum;if(!tohumBellekte)tohumBellege();return Promise.resolve()};

async function kur(pool,mode){
 await tabloKur(pool,mode,[
  // Günlük kurlar. EVDS kaynağında tarih = kurun geçerli olduğu gün; gecerlilik aynı değeri taşır.
  'CREATE TABLE IF NOT EXISTS kur_gunluk(id INTEGER PRIMARY KEY AUTOINCREMENT,tarih VARCHAR(10) NOT NULL,gecerlilik VARCHAR(10),usd_alis REAL,usd_satis REAL,eur_alis REAL,eur_satis REAL,bulten_no VARCHAR(20),durum VARCHAR(8) NOT NULL,kaynak VARCHAR(20),guncelleme VARCHAR(40),UNIQUE(tarih))',
  'CREATE INDEX IF NOT EXISTS idx_kur_gunluk_gecerlilik ON kur_gunluk(gecerlilik)',
  // Dönemsel seriler. donem 'YYYY-MM' ya da 'YYYY-Qn'; seri: usd, eur, altin_gram_tl_bist, tufe, kfe:TR10, birimfiyat:TP.BIRIMFIYAT.IST
  'CREATE TABLE IF NOT EXISTS piyasa_seri(id INTEGER PRIMARY KEY AUTOINCREMENT,seri VARCHAR(64) NOT NULL,donem VARCHAR(10) NOT NULL,deger REAL,gecici INTEGER DEFAULT 0,kaynak VARCHAR(40),guncelleme VARCHAR(40),UNIQUE(seri,donem))',
  'CREATE INDEX IF NOT EXISTS idx_piyasa_seri_donem ON piyasa_seri(donem)',
  'CREATE TABLE IF NOT EXISTS piyasa_kaynak(id INTEGER PRIMARY KEY AUTOINCREMENT,kaynak VARCHAR(40) NOT NULL,son_deneme VARCHAR(40),son_basari VARCHAR(40),son_hata TEXT,son_donem VARCHAR(10),ardisik_hata INTEGER DEFAULT 0,UNIQUE(kaynak))',
 ]);
 db={pool,mode};
 depo.seri.clear();depo.gunluk.clear();depo.kaynak.clear();
 try{
  const [satirlar]=await pool.query('SELECT seri,donem,deger,gecici,kaynak,guncelleme FROM piyasa_seri');
  for(const r of satirlar)if(r.deger!=null)seriAl(r.seri).set(r.donem,{d:Number(r.deger),g:r.gecici?1:0,k:r.kaynak,t:r.guncelleme});
  const [kaynaklar]=await pool.query('SELECT kaynak,son_deneme,son_basari,son_hata,son_donem,ardisik_hata FROM piyasa_kaynak');
  for(const r of kaynaklar)depo.kaynak.set(r.kaynak,{son_deneme:r.son_deneme,son_basari:r.son_basari,son_hata:r.son_hata,son_donem:r.son_donem,ardisik_hata:r.ardisik_hata||0});
  const esik=new Date(Date.now()-400*86400e3).toISOString().slice(0,10);
  const [gunler]=await pool.query("SELECT tarih,usd_alis,usd_satis,eur_alis,eur_satis FROM kur_gunluk WHERE durum='var' AND tarih>=? ORDER BY tarih",[esik]);
  for(const r of gunler)depo.gunluk.set(r.tarih,[r.usd_alis,r.usd_satis,r.eur_alis,r.eur_satis]);
 }catch(e){console.error('[KUR] tablo okunamadı, tohum dosyasıyla devam ediliyor:',e.message)}
 depo.surum++;
 // Tohum: tabloda olmayan dönemler ile tohumdan ESKİ yazılmış dönemler tohumdaki değeri alır. Her açılışta bellekte
 // karşılaştırılır (ucuzdur); böylece yarım kalmış bir ilk yükleme ya da yeni tohumla gelen sürüm kendiliğinden tamamlanır.
 let tohum=null;
 try{tohum=tohumOku()}catch(e){console.error('[KUR] tohum dosyası okunamadı:',e.message)}
 if(tohum){
  depo.tohum={uretim:tohum.uretim,sonAy:tohum.sonAy};
  const eksik=tohum.satirlar.filter(s=>{const e=kayit(s.seri,s.donem);return !e||(String(e.t||'')<tohum.uretim&&(e.d!==s.deger||e.g!==s.gecici))});
  const eksikGun=tohum.gunler.filter(g=>!depo.gunluk.has(g.tarih));
  bellegeKoy(eksik,tohum.uretim);
  for(const g of eksikGun)depo.gunluk.set(g.tarih,[g.usdA,g.usdS,g.eurA,g.eurS]);
  if(eksik.length||eksikGun.length||kaynakDurum('tohum').son_basari!==tohum.uretim){
   depo.yazim=(async()=>{
    await tabloyaYaz(eksik,tohum.uretim);
    await cokluYaz('kur_gunluk',['tarih','gecerlilik','usd_alis','usd_satis','eur_alis','eur_satis','bulten_no','durum','kaynak','guncelleme'],['tarih'],
     eksikGun.map(g=>[g.tarih,g.tarih,g.usdA,g.usdS,g.eurA,g.eurS,null,'var','evds',tohum.uretim]));
    await kaynakYaz('tohum',{son_deneme:simdi(),son_basari:tohum.uretim,son_hata:null,son_donem:tohum.sonAy||null,ardisik_hata:0});
    if(eksik.length)console.log('[KUR] tohum yüklendi: '+eksik.length+' satır ('+tohum.uretim.slice(0,10)+')');
   })().catch(e=>console.error('[KUR] tohum tabloya yazılamadı (bellekte kullanılıyor):',e.message));
  }
 }
}

// ---------- özet (türetilmiş, önbellekli) ----------
let ozetOnbellek=null;
function ozetAl(){
 if(ozetOnbellek&&ozetOnbellek.surum===depo.surum)return ozetOnbellek;
 // sonAy: USD, EUR ve TÜFE'nin kesin değeri olan son ay (karşılaştırmaların varsayılan bitişi). Gram altın ve KFE olağan
 // durumda aynı ayda doludur; kaynağı gecikirse kendi son ayına göre hesaplanır, sonAy'ı geride tutmaz.
 const tufeAylar=sirali('tufe');
 let sonAy=null;
 for(let i=tufeAylar.length-1;i>=0&&!sonAy;i--)if(['usd','eur','tufe'].every(s=>kesin(s,tufeAylar[i])!=null))sonAy=tufeAylar[i];
 let ilkAy=null;
 for(const s of CEKIRDEK){const ilk=sirali(s)[0];if(ilk&&(!ilkAy||ilk<ilkAy))ilkAy=ilk}
 // içinde bulunulan (bitmemiş) ayın geçici değerleri
 let gecici=null;
 const usdAylar=sirali('usd'),sonUsd=usdAylar[usdAylar.length-1];
 if(sonUsd&&sonAy&&sonUsd>sonAy&&kayit('usd',sonUsd).g)gecici={ay:sonUsd,usd:deger('usd',sonUsd),eur:deger('eur',sonUsd),altinGram:deger('altin_gram_tl_bist',sonUsd)};
 // guncelleme: birincil kaynakla (EVDS) son başarılı eşitleme; hiç eşitlenmediyse tohumun üretim zamanı.
 // Yedek kaynakların "yeni veri yok" yanıtı güncellik izlenimi vermesin diye sayılmaz.
 let guncelleme=depo.tohum?depo.tohum.uretim:null;
 for(const [ad,k] of depo.kaynak)if(ad.startsWith('evds-')&&k.son_basari&&(!guncelleme||k.son_basari>guncelleme))guncelleme=k.son_basari;
 const sonGun=[...depo.gunluk.keys()].sort().pop(),g=sonGun?depo.gunluk.get(sonGun):null;
 ozetOnbellek={surum:depo.surum,sonAy,ilkAy,gecici,guncelleme,
  guncel:g?{tarih:sonGun,usd:g[0],eur:g[2],kaynak:'TCMB EVDS — gösterge niteliğindeki döviz alış kuru'}:null};
 return ozetOnbellek;
}
// Satır kaynakları: 'evds' (olağan), 'evds-ons' (altın: USD/ons kapanışından türetilmiş eski ay), 'ecb' ve 'tuik' (yedek).
const yedekMi=e=>e.k==='ecb'||e.k==='tuik';
// Bir aylık seride yedek kaynaktan (ECB, TÜİK bülteni) gelen aylar: kaynak metnine not düşülür.
function yedekNotu(seri,ad){
 const m=depo.seri.get(seri);if(!m)return '';
 const aylar=[...m].filter(([,e])=>yedekMi(e)).map(([a])=>a).sort();
 return aylar.length?' ('+aylar[0]+(aylar.length>1?'–'+aylar[aylar.length-1]:'')+': '+ad+', EVDS erişilemediği için yedek)':'';
}
// Endeksin baz yılı veriden okunur (12 aylık ortalaması 100 olan yıl): etiket, kaynak bazı değiştirse de doğru kalır.
function bazYili(seri){
 const yillar={};
 for(const a of sirali(seri))(yillar[a.slice(0,4)]||(yillar[a.slice(0,4)]=[])).push(deger(seri,a));
 for(const [y,v] of Object.entries(yillar))if(v.length===12&&Math.abs(ortalama(v)-100)<0.5)return y;
 return null;
}
const ceyrekTufe=c=>{const v=ceyrekAylari(c).map(a=>kesin('tufe',a));return v.some(x=>x==null)?null:ortalama(v)};
const sonKesinAy=seri=>{const a=sirali(seri);for(let i=a.length-1;i>=0;i--)if(!kayit(seri,a[i]).g)return a[i];return null};

// ---------- dışa açık işlevler ----------
// Aylık hizalı diziler; değer olmayan ay null'dır. Varsayılan olarak diziler sonAy'da biter (USD, EUR, TÜFE dolu; gram altın
// olağan durumda dolu; kfeTR bir ay geriden gelebilir). {gecici:true} verilirse içinde bulunulan ayın geçici ortalaması da
// sona eklenir (o ayda tufe ve kfeTR null'dır).
export async function kurSeri({baslangic,gecici=false}={}){
 await hazirOl();
 const o=ozetAl();
 const bos={guncelleme:o.guncelleme,sonAy:null,aylar:[],usd:[],eur:[],altinGram:[],tufe:[],kfeTR:[],kaynak:{...SERI_KAYNAK}};
 if(!o.sonAy||!o.ilkAy)return bos;
 let bas=typeof baslangic==='string'&&AY_RE.test(baslangic)?baslangic:o.ilkAy;
 if(bas<o.ilkAy)bas=o.ilkAy;
 const son=gecici&&o.gecici?o.gecici.ay:o.sonAy;
 const aylar=[];
 for(let n=ayNo(bas);n<=ayNo(son);n++)aylar.push(ayAd(n));
 const al=seri=>aylar.map(a=>a>o.sonAy?deger(seri,a):kesin(seri,a));
 const baz=bazYili('kfe:TR');
 return {
  guncelleme:o.guncelleme,sonAy:o.sonAy,aylar,
  usd:al('usd'),eur:al('eur'),altinGram:al('altin_gram_tl_bist'),tufe:al('tufe'),kfeTR:al('kfe:TR'),
  kaynak:{
   usd:SERI_KAYNAK.usd+yedekNotu('usd','ECB referans kuru'),
   eur:SERI_KAYNAK.eur+yedekNotu('eur','ECB referans kuru'),
   altinGram:SERI_KAYNAK.altinGram,
   tufe:SERI_KAYNAK.tufe+yedekNotu('tufe','TÜİK bülteninden zincirleme'),
   kfeTR:SERI_KAYNAK.kfeTR+(baz?' ('+baz+'=100)':''),
  },
  gecici:o.gecici,guncel:o.guncel,
 };
}

// "tutar TL, baslangic ayının ortalama fiyatıyla araca çevrildi; bitis ayının ortalamasıyla yeniden TL'ye çevrildi."
// reel = TÜFE ile arındırılmış. 'kfe' satırı: aynı tutar Türkiye konut fiyat endeksini izleseydi.
// il verilirse o ilin KFE bölgesi de 'kfeBolge' koduyla eklenir.
export async function yatirimKarsilastir({baslangic,bitis,tutar,il}={}){
 await hazirOl();
 const o=ozetAl();
 if(!o.sonAy)return {available:false,reason:'Kur ve enflasyon verisi alınamadı.'};
 if(typeof baslangic!=='string'||!AY_RE.test(baslangic))return {available:false,reason:'Alış tarihi YYYY-AA biçiminde olmalı.'};
 if(bitis==null||bitis==='')bitis=o.sonAy;
 if(typeof bitis!=='string'||!AY_RE.test(bitis))return {available:false,reason:'Bitiş tarihi YYYY-AA biçiminde olmalı.'};
 const t=typeof tutar==='number'?tutar:typeof tutar==='string'&&tutar.trim()?Number(tutar):NaN;
 if(!Number.isFinite(t)||t<=0||t>1e15)return {available:false,reason:'Alış bedeli pozitif bir sayı olmalı.'};
 if(baslangic<ILK_AY)return {available:false,reason:'Karşılaştırma '+ILK_AY+' ve sonrası için yapılabilir: TÜFE (2025=100) serisi ve yeni TL bu ayda başlar.'};
 if(bitis>o.sonAy)return {available:false,reason:'Bitiş ayı en geç '+o.sonAy+' olabilir (TÜFE verisinin son ayı).'};
 if(baslangic>=bitis)return {available:false,reason:'Alış tarihi '+bitis+' ayından önce olmalı.'};
 const tufe0=kesin('tufe',baslangic),tufe1=kesin('tufe',bitis);
 if(tufe0==null||tufe1==null)return {available:false,reason:'Bu dönem için TÜFE verisi eksik.'};

 const uyarilar=[
  'Aylık ortalama değerlerle hesaplanır; alım-satım makası, komisyon, vergi ile kira ve faiz geliri hesaba katılmaz.',
  'Geçmiş dönem karşılaştırmasıdır; yatırım tavsiyesi değildir.',
 ];
 const satir=(kod,ad,seri,birim,not,sonu=bitis)=>{
  const x0=kesin(seri,baslangic),x1=kesin(seri,sonu);
  if(x0==null||x1==null)return {kod,ad,bugunkuDeger:null,nominalYuzde:null,reelYuzde:null,not:(x0==null?baslangic:sonu)+' için veri yok. '+not,birim,miktar:null,baslangicFiyat:x0,bitisFiyat:x1,bitis:sonu};
  const oran=x1/x0,enflasyon=kesin('tufe',sonu)/tufe0;
  return {kod,ad,bugunkuDeger:yuvarla(t*oran,2),nominalYuzde:yuzde(oran),reelYuzde:yuzde(oran/enflasyon),not,
   birim,miktar:birim==='endeks'?null:yuvarla(t/x0,2),baslangicFiyat:x0,bitisFiyat:x1,bitis:sonu};
 };
 // Verisi bitiş ayına yetişmeyebilen seriler: KFE referans ayından yaklaşık 15 gün sonra yayımlanır; altın, kaynağı yanıt
 // vermezse geride kalır. Bitiş ayında kesin değer yoksa satır serinin son kesin ayına kadar hesaplanır (reel oran da o ayın
 // TÜFE'siyle) ve notunda söylenir; üç aydan fazla gerideyse satır boş bırakılır.
 const gecikmeliSatir=(kod,ad,seri,birim,temel)=>{
  const ilk=sirali(seri)[0],son=sonKesinAy(seri);
  const bos=neden=>({kod,ad,bugunkuDeger:null,nominalYuzde:null,reelYuzde:null,not:neden+' '+temel,birim,miktar:null,baslangicFiyat:null,bitisFiyat:null,bitis});
  if(!ilk||!son)return bos('Bu seri için veri alınamadı.');
  if(baslangic<ilk)return bos('Bu seri '+ilk+' ayında başlar; daha eski alış tarihi için hesaplanamaz.');
  if(son<=baslangic||ayNo(bitis)-ayNo(son)>3)return bos('Bu serinin son verisi '+son+'; bu dönem için hesaplanamaz.');
  const sonu=son<bitis?son:bitis;
  return satir(kod,ad,seri,birim,(sonu!==bitis?'Bu serinin son verisi '+sonu+'; değer ve oranlar o aya göredir. ':'')+temel,sonu);
 };
 const kurNotu='TCMB gösterge niteliğindeki döviz alış kuru, aylık ortalama.';
 const kfeNotu='TCMB Konut Fiyat Endeksi; konut değerleme raporlarına dayanır, satış ya da ilan fiyatı değildir ve arsayı kapsamaz.';
 const altinNotu='Borsa İstanbul Kıymetli Madenler Piyasası kapanış fiyatı (has altın), aylık ortalama.'+
  ((kayit('altin_gram_tl_bist',baslangic)||{}).k==='evds-ons'?' '+baslangic+' ayında TL kapanışı seyrek olduğu için değer Borsa İstanbul USD/ons kapanışı ve aylık ortalama kurdan türetilmiştir.':'');
 const araclar=[
  satir('usd','ABD doları','usd','USD',kurNotu),
  satir('eur','Euro','eur','EUR',kurNotu),
  gecikmeliSatir('altin','Gram altın','altin_gram_tl_bist','gr',altinNotu),
  gecikmeliSatir('kfe','Konut fiyat endeksi (Türkiye)','kfe:TR','endeks',kfeNotu),
 ];
 const ilKaydi=il==null||il===''?null:ilBul(il);
 if(ilKaydi&&ilKaydi.kfe!=='TR')araclar.push(gecikmeliSatir('kfeBolge','Konut fiyat endeksi — '+BOLGELER[ilKaydi.kfe],'kfe:'+ilKaydi.kfe,'endeks',kfeNotu));
 for(const [seri,ad] of [['usd','ABD doları kuru'],['eur','Euro kuru'],['tufe','TÜFE']])for(const ay of [baslangic,bitis]){
  const e=kayit(seri,ay);
  if(e&&e.k==='ecb')uyarilar.push(ay+' '+ad+' ECB referans kurundan alınmıştır (EVDS erişilemedi); TCMB alış kurundan ortalama %0,3 kadar sapabilir.');
  if(e&&e.k==='tuik')uyarilar.push(ay+' '+ad+' değeri TÜİK bültenindeki aylık değişimle zincirlenmiştir (EVDS erişilemedi).');
 }
 const enflasyon=tufe1/tufe0;
 return {
  available:true,baslangic,bitis,tutar:t,sureAy:ayNo(bitis)-ayNo(baslangic),
  enflasyonYuzde:yuzde(enflasyon),enflasyonKarsiligi:yuvarla(t*enflasyon,2),
  araclar,
  kaynak:['TCMB EVDS (döviz alış kurları, Konut Fiyat Endeksi)','TÜİK (TÜFE, 2025=100)','Borsa İstanbul (altın kapanış fiyatı)'],
  uyarilar,sonAy:o.sonAy,guncelleme:o.guncelleme,
 };
}

// İl bazında ortanca konut m² değeri (TCMB, çeyreklik). Reel değişim, çeyreğin üç ayının TÜFE ortalamasıyla hesaplanır.
export async function konutBirimFiyat(il){
 await hazirOl();
 const k=ilBul(il);
 if(!k)return {available:false,il:typeof il==='string'?il.slice(0,60):null,reason:typeof il==='string'&&il.trim()?'İl bulunamadı.':'İl adı gerekli.'};
 const seri='birimfiyat:TP.BIRIMFIYAT.'+k.bf,donemler=sirali(seri);
 const kaynak='TCMB — Konut Birim Fiyatları (EVDS, TP.BIRIMFIYAT.'+k.bf+'): değerlemesi yapılan konutların ortanca m² değeri, çeyreklik';
 if(!donemler.length)return {available:false,il:k.ad,reason:'Bu il için TCMB konut birim fiyatı yayımlanmıyor (değerleme sayısı yetersiz).',kaynak,uyari:KONUT_UYARI};
 const sonDonem=donemler[donemler.length-1],sonTufe=ceyrekTufe(sonDonem);
 const noktalar=donemler.map(d=>{
  const v=deger(seri,d),tf=ceyrekTufe(d);
  // reelTlM2: son çeyreğin fiyatlarıyla (TÜFE ile bugüne taşınmış) değer; grafikte enflasyondan arınmış seyri gösterir
  return {donem:d,tlM2:v,reelTlM2:sonTufe!=null&&tf!=null?yuvarla(v*sonTufe/tf,1):null};
 });
 const degisim=(s,d1,ceyrek)=>{
  const d0=ceyrekAd(ceyrekNo(d1)-ceyrek),v0=deger(s,d0),v1=deger(s,d1);
  if(v0==null||v1==null)return {nominal:null,reel:null};
  const t0=ceyrekTufe(d0),t1=ceyrekTufe(d1);
  return {nominal:yuzde(v1/v0),reel:t0!=null&&t1!=null?yuzde((v1/v0)/(t1/t0)):null};
 };
 const yil=degisim(seri,sonDonem,4),bes=degisim(seri,sonDonem,20);
 // Son altı yılın aynı çeyreği (rapor tablosu): yıldan yıla karşılaştırma mevsim etkisi taşımasın diye aynı çeyrek alınır.
 const yillar=[];
 for(let i=5;i>=0;i--){
  const d=ceyrekAd(ceyrekNo(sonDonem)-4*i),v=deger(seri,d);
  if(v==null)continue;
  const g=degisim(seri,d,4);
  yillar.push({donem:d,tlM2:v,yillikYuzde:g.nominal,reelYillikYuzde:g.reel});
 }
 // İlin serisi ülke serisinden geride kaldıysa (son çeyreklerde yeterli değerleme yok) açıkça söylenir.
 const TR_SERI='birimfiyat:TP.BIRIMFIYAT.TR',trDonemler=sirali(TR_SERI),trSon=trDonemler[trDonemler.length-1]||null;
 const geride=Boolean(trSon&&sonDonem<trSon);
 const sonuc={
  available:true,il:k.ad,seri:noktalar,son:{donem:sonDonem,tlM2:deger(seri,sonDonem)},
  yillikYuzde:yil.nominal,reelYillikYuzde:yil.reel,besYillikYuzde:bes.nominal,reelBesYillikYuzde:bes.reel,
  kaynak,uyari:KONUT_UYARI+(geride?' Bu ilin son verisi '+sonDonem+' dönemine aittir; sonraki dönemlerde yeterli değerleme olmadığı için yayımlanmamıştır.':''),
  yillar,guncelMi:!geride,
 };
 if(k.bf!=='TR'&&trSon){
  const g=degisim(TR_SERI,trSon,4);
  sonuc.turkiye={donem:trSon,tlM2:deger(TR_SERI,trSon),yillikYuzde:g.nominal,reelYillikYuzde:g.reel};
 }
 return sonuc;
}

// İlin bağlı olduğu KFE bölgesi (19 bölge; çoğu birden çok il). il verilmezse Türkiye geneli.
export async function kfeBolge(il){
 await hazirOl();
 const k=il==null||il===''?TURKIYE:ilBul(il);
 if(!k)return {available:false,reason:'İl bulunamadı.'};
 const seri='kfe:'+k.kfe,aylar=sirali(seri),baz=bazYili(seri)||bazYili('kfe:TR');
 const kaynak='TCMB Konut Fiyat Endeksi'+(baz?' ('+baz+'=100)':'')+' — EVDS, TP.KFE.'+k.kfe+'; konut değerleme raporlarına dayalı, kalite etkisinden arındırılmış endeks';
 if(!aylar.length)return {available:false,bolge:BOLGELER[k.kfe],kod:k.kfe,reason:'Konut fiyat endeksi verisi alınamadı.',kaynak};
 const sonAy=aylar[aylar.length-1];
 const degisim=(s,ay)=>{
  const a0=ayEkle(sonAy,-ay),v0=deger(s,a0),v1=deger(s,sonAy);
  if(v0==null||v1==null)return {nominal:null,reel:null};
  const t0=kesin('tufe',a0),t1=kesin('tufe',sonAy);
  return {nominal:yuzde(v1/v0),reel:t0!=null&&t1!=null?yuzde((v1/v0)/(t1/t0)):null};
 };
 const yil=degisim(seri,12),bes=degisim(seri,60),trYil=degisim('kfe:TR',12),trBes=degisim('kfe:TR',60);
 return {
  available:true,bolge:BOLGELER[k.kfe],kod:k.kfe,seri:aylar.map(a=>({ay:a,endeks:deger(seri,a)})),
  yillikYuzde:yil.nominal,reelYillikYuzde:yil.reel,kaynak,
  son:{ay:sonAy,endeks:deger(seri,sonAy)},besYillikYuzde:bes.nominal,reelBesYillikYuzde:bes.reel,
  iller:Object.entries(ILLER).filter(([,v])=>v[0]===k.kfe).map(([ad])=>ad),
  turkiye:k.kfe==='TR'?null:{yillikYuzde:trYil.nominal,reelYillikYuzde:trYil.reel,besYillikYuzde:trBes.nominal,reelBesYillikYuzde:trBes.reel},
 };
}

// Son günlük gösterge kur (EVDS'deki son geçerlilik günü). Aylık ortalama değildir; bilgi amaçlı gösterim içindir.
export async function guncelKur(){
 await hazirOl();
 return ozetAl().guncel;
}

// Son 12 ve 60 ayda araçların getirisi (TÜFE'ye göre reel dâhil): rapor ve yapay zekâ özeti için.
async function getiriOzeti(il){
 const o=ozetAl();
 if(!o.sonAy)return null;
 const donemler=[];
 for(const ay of [12,60]){
  const r=await yatirimKarsilastir({baslangic:ayEkle(o.sonAy,-ay),bitis:o.sonAy,tutar:100,il});
  if(r.available)donemler.push({ay,baslangic:r.baslangic,enflasyonYuzde:r.enflasyonYuzde,
   araclar:r.araclar.map(a=>({kod:a.kod,ad:a.ad,nominalYuzde:a.nominalYuzde,reelYuzde:a.reelYuzde,bitis:a.bitis}))});
 }
 return {bitis:o.sonAy,donemler};
}

// ---------- dış kaynak okuyucuları ----------
const sonIstek=new Map();   // ana makine → son istek zamanı
const yeniBaglam=(butce=ISTEK_BUTCESI)=>({istek:0,butce,zorla:false,ozet:{},evdsKapali:false,resmiKapali:false,resmiHata:null,evdsYol:null});
async function govdeOku(r,enCok){
 if(!r.body)return '';
 const parcalar=[];let toplam=0;
 for await(const p of r.body){
  toplam+=p.length;
  if(toplam>enCok){try{await r.body.cancel()}catch{}throw hata('yanıt beklenenden büyük','bicim')}
  parcalar.push(p);
 }
 return Buffer.concat(parcalar).toString('utf8');
}
// Bütün dış istekler buradan geçer: bütçe sayacı, ana makine başına bekleme, zaman aşımı, gövde boyu sınırı.
// Adresler sabittir (kullanıcı girdisinden adres üretilmez). Yeniden deneme yoktur: başarısız kaynak ertesi çalışmada denenir.
async function getir(ctx,url,{method='GET',headers={},body,sureMs=60000,enCokBayt=3e6}={}){
 if(ctx.istek>=ctx.butce)throw hata('istek bütçesi doldu','butce');
 const host=new URL(url).host,bekle=ARALIK_MS-(Date.now()-(sonIstek.get(host)||0));
 if(bekle>0)await new Promise(r=>setTimeout(r,bekle));
 ctx.istek++;
 try{
  const r=await fetch(url,{method,body,headers:{'User-Agent':UA,Accept:'*/*',...headers},signal:AbortSignal.timeout(sureMs)});
  return {status:r.status,metin:await govdeOku(r,enCokBayt)};
 }catch(e){
  if(e.kod)throw e;
  throw hata(host+': '+(e.name==='TimeoutError'?'zaman aşımı':'bağlantı kurulamadı')+(e.cause&&e.cause.code?' ('+e.cause.code+')':''),'ag');
 }finally{sonIstek.set(host,Date.now())}
}
function evdsYanit(r,seriler){
 // 400: seri kodu ya da gövde reddedildi (bu isteğe özgü); diğer durumlar ana makinenin kendisiyle ilgilidir
 if(r.status!==200)throw hata('EVDS HTTP '+r.status+(r.status===400?' (seri kodu ya da istek biçimi kabul edilmedi)':''),r.status===400?'seri':'ag');
 let j;
 try{j=JSON.parse(r.metin)}catch{throw hata('EVDS yanıtı JSON değil','bicim')}
 if(!j||!Array.isArray(j.items))throw hata('EVDS yanıtında "items" dizisi yok','bicim');
 const sonuc=new Map();
 for(const it of j.items){
  const donem=evdsDonem(it&&it.Tarih);
  if(!donem)continue;
  const satir={};
  // yanıtta seri kodunun noktaları alt çizgidir: TP.KFE.TR → TP_KFE_TR
  for(const kod of seriler)satir[kod]=sayi(it[kod.replace(/\./g,'_')]);
  sonuc.set(donem,satir);
 }
 return sonuc;
}
const coklu=(v,n)=>Array(n).fill(v).join('-');
// frekans: 1 günlük, 2 iş günü, 5 aylık, 6 üç aylık. bas / bit: 'YYYY-MM-DD'. Dönüş: Map(dönem → {SERİ_KODU: sayı|null}).
async function evdsCek(ctx,{seriler,bas,bit,frekans,agg='avg',ondalik=4}){
 const anahtar=(process.env.EVDS_API_KEY||'').trim();
 if(anahtar&&!ctx.resmiKapali){
  // Resmî web servisin anahtarlı yanıt biçimi geliştirme ortamında doğrulanamadı; beklenen biçimde değilse
  // çalışmanın kalanında arayüz ucuna dönülür (her kaynakta yeniden denenip istek harcanmaz).
  try{
   const yol=['series='+seriler.join('-'),'startDate='+trTarih(bas),'endDate='+trTarih(bit),'type=json','aggregationTypes='+coklu(agg,seriler.length),'formulas='+coklu(0,seriler.length),'frequency='+frekans].join('&');
   const v=evdsYanit(await getir(ctx,EVDS+'/'+yol,{headers:{key:anahtar,Accept:'application/json'}}),seriler);
   if(!v.size)throw hata('resmî servis boş yanıt verdi','bicim');
   ctx.evdsYol='resmî web servis';
   return v;
  }catch(e){
   if(e.kod==='butce')throw e;
   ctx.resmiKapali=true;ctx.resmiHata=e.message;
  }
 }
 // Arayüz ucu kısaltılmış gövdeleri 400 ile reddediyor: alanların tamamı gönderilir.
 const govde={type:'json',series:seriler.join('-'),aggregationTypes:coklu(agg,seriler.length),formulas:coklu(0,seriler.length),
  startDate:trTarih(bas),endDate:trTarih(bit),frequency:String(frekans),decimalSeperator:'.',decimal:String(ondalik),dateFormat:'0',lang:'tr',
  ozelFormuller:[],groupSeperator:false,isRaporSayfasi:true};
 const v=evdsYanit(await getir(ctx,EVDS+'/fe',{method:'POST',body:JSON.stringify(govde),headers:{'Content-Type':'application/json',Accept:'application/json'}}),seriler);
 ctx.evdsYol='herkese açık arayüz ucu';
 return v;
}
// Günlük USD / EUR döviz alış-satış kuru; yalnız kuru olan günler (hafta sonu ve tatiller EVDS'de boş satırdır).
async function cekKurGunluk(ctx,bas,bit){
 const S=['TP.DK.USD.A.YTL','TP.DK.USD.S.YTL','TP.DK.EUR.A.YTL','TP.DK.EUR.S.YTL'];
 const v=await evdsCek(ctx,{seriler:S,bas,bit,frekans:1,agg:'avg',ondalik:6});
 const gunler=[];
 for(const [tarih,s] of v)if(/^\d{4}-\d{2}-\d{2}$/.test(tarih)&&s[S[0]]!=null&&s[S[2]]!=null)gunler.push({tarih,usdA:s[S[0]],usdS:s[S[1]],eurA:s[S[2]],eurS:s[S[3]]});
 return gunler.sort((a,b)=>a.tarih<b.tarih?-1:1);
}
// Borsa İstanbul altın kapanış fiyatı TL/kg, iş günü verisi. İşlem olmayan günlerde EVDS 0 yazar ve kendi aylık
// ortalamasına bu sıfırları katar; bu yüzden günlük veri alınır, sıfır ve boş günler atılır, ortalama burada hesaplanır.
async function cekAltinGunluk(ctx,bas,bit,seri='TP.ALTINPIYASA.KAP02'){
 const v=await evdsCek(ctx,{seriler:[seri],bas,bit,frekans:2,agg:'last',ondalik:4});
 const gunler=[];
 for(const [tarih,s] of v)if(/^\d{4}-\d{2}-\d{2}$/.test(tarih)&&s[seri]>0)gunler.push({tarih,tlKg:s[seri]});
 return gunler.sort((a,b)=>a.tarih<b.tarih?-1:1);
}
async function cekTufe(ctx){
 const S='TP.TUKFIY2025.GENEL',v=await evdsCek(ctx,{seriler:[S],bas:ILK_AY+'-01',bit:bugunTR(),frekans:5,ondalik:4});
 const sonuc=new Map();
 for(const [ay,s] of v)if(AY_RE.test(ay)&&s[S]>0)sonuc.set(ay,s[S]);
 return sonuc;
}
async function cekKfe(ctx){
 const S=KFE_KODLARI.map(k=>'TP.KFE.'+k),v=await evdsCek(ctx,{seriler:S,bas:'2010-01-01',bit:bugunTR(),frekans:5,ondalik:2});
 const sonuc=new Map();
 for(const [ay,s] of v){
  if(!AY_RE.test(ay))continue;
  const satir={};
  for(const k of KFE_KODLARI)if(s['TP.KFE.'+k]>0)satir[k]=s['TP.KFE.'+k];
  if(Object.keys(satir).length)sonuc.set(ay,satir);
 }
 return sonuc;
}
async function cekBirimFiyat(ctx){
 const ekler=['TR',...Object.values(ILLER).map(v=>v[1])],S=ekler.map(e=>'TP.BIRIMFIYAT.'+e);
 const v=await evdsCek(ctx,{seriler:S,bas:'2010-01-01',bit:bugunTR(),frekans:6,ondalik:2});
 const sonuc=new Map();
 for(const [donem,s] of v){
  if(!/^\d{4}-Q[1-4]$/.test(donem))continue;
  const satir={};
  for(const e of ekler)if(s['TP.BIRIMFIYAT.'+e]>0)satir[e]=s['TP.BIRIMFIYAT.'+e];
  if(Object.keys(satir).length)sonuc.set(donem,satir);
 }
 return sonuc;
}
// ECB referans kuru, aylık ortalama: EUR/TRY doğrudan, USD/TRY çapraz (EUR/TRY ÷ EUR/USD). Ay bitince yayımlanır.
async function cekEcbKur(ctx,basAy){
 const r=await getir(ctx,ECB+'&startPeriod='+basAy,{headers:{Accept:'text/csv'},sureMs:90000});
 if(r.status!==200)throw hata('ECB HTTP '+r.status,'ag');
 const satirlar=r.metin.split(/\r?\n/).filter(Boolean),bas=(satirlar.shift()||'').split(',');
 const iPara=bas.indexOf('CURRENCY'),iAy=bas.indexOf('TIME_PERIOD'),iDeger=bas.indexOf('OBS_VALUE');
 if(iPara<0||iAy<0||iDeger<0)throw hata('ECB yanıtı beklenen sütunları içermiyor','bicim');
 const ham={};
 for(const s of satirlar){
  const h=s.split(','),v=sayi(h[iDeger]);
  if(AY_RE.test(h[iAy])&&v>0)(ham[h[iAy]]||(ham[h[iAy]]={}))[h[iPara]]=v;
 }
 const sonuc=new Map();
 for(const [ay,v] of Object.entries(ham))if(v.TRY&&v.USD)sonuc.set(ay,{usd:yuvarla(v.TRY/v.USD,6),eur:yuvarla(v.TRY,6)});
 return sonuc;
}
// TÜİK veri portalı: son TÜFE bülteninin dönemi ve aylık / yıllık değişimi. İki istek (liste + bülten).
const AY_ADLARI=['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
function tuikBultenAyristir(d){
 const metin=String(d&&d.content||'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ');
 const donem=/^(\S+)\s+(\d{4})$/.exec(String(d&&d.period||'').trim()),ayNoTr=donem?AY_ADLARI.indexOf(donem[1]):-1;
 const oku=m=>m?(/azal/i.test(m[2])?-1:1)*Number(m[1].replace(',','.')):null;
 return {
  ay:ayNoTr>=0?donem[2]+'-'+p2(ayNoTr+1):null,donem:String(d&&d.period||'').slice(0,30),
  aylikYuzde:oku(/bir önceki aya göre %\s*(-?\d+(?:,\d+)?)\s*(artış|azalış)/i.exec(metin)),
  yillikYuzde:oku(/bir önceki yılın aynı ayına göre %\s*(-?\d+(?:,\d+)?)\s*(artış|azalış)/i.exec(metin)),
 };
}
async function cekTuikTufe(ctx){
 const basliklar={Accept:'application/json, text/plain, */*','X-Requested-With':'XMLHttpRequest'};   // bu başlık olmadan portal 404 döner
 const l=await getir(ctx,TUIK,{headers:basliklar});
 if(l.status!==200)throw hata('TÜİK bülten listesi HTTP '+l.status,'ag');
 let liste;
 try{liste=JSON.parse(l.metin).data}catch{throw hata('TÜİK bülten listesi JSON değil','bicim')}
 // Bülten kimlikleri sıralı değildir; her seferinde başlıkla bulunur. Kimlik adrese gireceği için yalnız rakam kabul edilir.
 const bulten=Array.isArray(liste)?liste.find(x=>x&&x.title==='Tüketici Fiyat Endeksi'):null;
 if(!bulten||!/^\d{1,9}$/.test(String(bulten.id)))throw hata('TÜİK listesinde "Tüketici Fiyat Endeksi" bülteni yok','bicim');
 const r=await getir(ctx,TUIK+'/'+bulten.id,{headers:basliklar});
 if(r.status!==200)throw hata('TÜİK bülteni HTTP '+r.status,'ag');
 let veri;
 try{veri=JSON.parse(r.metin).data}catch{throw hata('TÜİK bülteni JSON değil','bicim')}
 const b=tuikBultenAyristir(veri);
 if(!b.ay||b.aylikYuzde==null)throw hata('TÜİK bülteninden dönem ya da aylık değişim okunamadı','bicim');
 return b;
}
// Günlük değerlerden aylık ortalama: Map(ay → {ort, gun}).
function aylikOrtalama(gunler,al){
 const aylar=new Map();
 for(const g of gunler){
  const v=al(g);
  if(!Number.isFinite(v))continue;
  const ay=g.tarih.slice(0,7),a=aylar.get(ay)||{toplam:0,gun:0};
  a.toplam+=v;a.gun++;aylar.set(ay,a);
 }
 for(const a of aylar.values())a.ort=a.toplam/a.gun;
 return aylar;
}
// Sınama betiği (scripts/sina-kur.mjs) ve tohum üretimi aynı okuyucuları kullanır.
export const kurKaynak={yeniBaglam,evdsCek,cekKurGunluk,cekAltinGunluk,cekTufe,cekKfe,cekBirimFiyat,cekEcbKur,cekTuikTufe,aylikOrtalama,ILLER,BOLGELER,KFE_KODLARI,ILK_AY};

// ---------- güncelleme görevi ----------
const saatGecti=(zaman,saat)=>!zaman||Date.now()-Date.parse(zaman)>=saat*3600e3;
// Günlük serilerin penceresi tam aylardan oluşur (aylık ortalama, ayın bütün günleri elde ise doğrudur): olağan durumda
// son iki tam ay + içinde bulunulan ay. Depoda eksik, geçici ya da yedekten doldurulmuş ay varsa pencere oraya kadar uzar.
function pencereBasi(seri,buAy){
 const m=depo.seri.get(seri),enEski=ayEkle(buAy,-PENCERE_AY);
 let bas=ayEkle(buAy,-2);
 for(let a=ayEkle(buAy,-3);a>=enEski&&a>=ILK_AY;a=ayEkle(a,-1)){
  const e=m&&m.get(a);
  if(!e||e.g||yedekMi(e))bas=a;
 }
 return bas;
}
// Beklenmeyen ölçek (birim, ondalık ayırıcı, para birimi değişikliği) depoya girmesin: pencereden önceki ayla kaba kıyas.
function olcekDenetle(seri,ilkAy,ort,ad){
 const onceki=kesin(seri,ayEkle(ilkAy,-1));
 if(onceki!=null&&(ort/onceki>2.5||ort/onceki<0.4))throw hata(ad+' değerleri beklenen aralıkta değil ('+ilkAy+': '+yuvarla(ort,4)+', önceki ay '+yuvarla(onceki,4)+')','deger');
}
async function guncelleKur(ctx,bugun){
 const buAy=bugun.slice(0,7),basAy=pencereBasi('usd',buAy);
 const gunler=await cekKurGunluk(ctx,basAy+'-01',bugun);
 if(!gunler.length)throw hata('EVDS kur yanıtında dolu gün yok','bicim');
 if(gunler.some(g=>!(g.usdA>0&&g.usdA<1e5&&g.eurA>0&&g.eurA<1e5)))throw hata('EVDS kur değerleri beklenen aralıkta değil','deger');
 const usd=aylikOrtalama(gunler,g=>g.usdA),eur=aylikOrtalama(gunler,g=>g.eurA),aylar=[...usd.keys()].sort();
 olcekDenetle('usd',aylar[0],usd.get(aylar[0]).ort,'USD kuru');
 const satirlar=[],atlanan=[];
 for(const ay of aylar){
  const gecici=ay>=buAy;
  // Bitmiş bir ayda bu kadar az iş günü olmaz: yanıt eksiktir, yarım ortalama yazılmaz.
  if(!gecici&&usd.get(ay).gun<15){atlanan.push(ay);continue}
  satirlar.push({seri:'usd',donem:ay,deger:yuvarla(usd.get(ay).ort,6),gecici,kaynak:'evds'},{seri:'eur',donem:ay,deger:yuvarla(eur.get(ay).ort,6),gecici,kaynak:'evds'});
 }
 await gunlukYaz(gunler);
 const yazilan=await seriYaz(satirlar),son=gunler[gunler.length-1];
 return {sonDonem:son.tarih,ozet:son.tarih+' USD '+son.usdA+' EUR '+son.eurA+'; '+aylar.length+' ay, '+yazilan+' değer yazıldı'+(atlanan.length?'; eksik gün nedeniyle atlandı: '+atlanan.join(', '):'')};
}
async function guncelleAltin(ctx,bugun){
 const buAy=bugun.slice(0,7),seri='altin_gram_tl_bist',basAy=pencereBasi(seri,buAy);
 const gunler=await cekAltinGunluk(ctx,basAy+'-01',bugun);
 if(!gunler.length)throw hata('EVDS altın yanıtında dolu gün yok','bicim');
 const ort=aylikOrtalama(gunler,g=>g.tlKg/1000),aylar=[...ort.keys()].sort();
 olcekDenetle(seri,aylar[0],ort.get(aylar[0]).ort,'Altın fiyatı');
 const satirlar=[],atlanan=[];
 for(const ay of aylar){
  const gecici=ay>=buAy;
  if(!gecici&&ort.get(ay).gun<12){atlanan.push(ay);continue}
  satirlar.push({seri,donem:ay,deger:yuvarla(ort.get(ay).ort,4),gecici,kaynak:'evds'});
 }
 const yazilan=await seriYaz(satirlar),son=gunler[gunler.length-1];
 return {sonDonem:son.tarih,ozet:son.tarih+' '+yuvarla(son.tlKg/1000,2)+' TL/gr; '+aylar.length+' ay, '+yazilan+' değer yazıldı'+(atlanan.length?'; eksik gün nedeniyle atlandı: '+atlanan.join(', '):'')};
}
// Tam geçmişi gelen seri. Eski dönemlerin çoğu kayıtlı değerden %2'den fazla ayrışıyorsa seri kökten değişmiştir (baz yılı,
// yöntem): eski satırlar silinir, yanıt olduğu gibi yazılır. İki bazın aynı seride karışması yüzde hesaplarını bozardı.
async function tamSeriYaz(seri,degerler){
 const donemler=[...degerler.keys()].sort(),eskiler=donemler.slice(0,-6);
 let karsilastirilan=0,farkli=0;
 for(const d of eskiler){
  const e=kayit(seri,d);
  if(!e)continue;
  karsilastirilan++;
  if(Math.abs(degerler.get(d)/e.d-1)>0.02)farkli++;
 }
 if(karsilastirilan>=12&&farkli/karsilastirilan>0.5){
  console.warn('[KUR] '+seri+' serisi kökten değişmiş (baz yılı ya da yöntem); baştan yazılıyor.');
  if(db)await db.pool.execute('DELETE FROM piyasa_seri WHERE seri=?',[seri]);
  depo.seri.delete(seri);depo.surum++;
 }
 return seriYaz(donemler.map(d=>({seri,donem:d,deger:degerler.get(d),gecici:0,kaynak:'evds'})));
}
async function guncelleTufe(ctx){
 const v=await cekTufe(ctx),aylar=[...v.keys()].sort();
 if(aylar.length<Math.max(240,sirali('tufe').filter(a=>!yedekMi(kayit('tufe',a))).length-2))throw hata('EVDS TÜFE yanıtı eksik ('+aylar.length+' ay)','bicim');
 const y2025=aylar.filter(a=>a.startsWith('2025-')).map(a=>v.get(a));
 if(y2025.length!==12||Math.abs(ortalama(y2025)-100)>0.5)throw hata('EVDS TÜFE serisi 2025=100 bazında görünmüyor','deger');
 const yazilan=await tamSeriYaz('tufe',v),son=aylar[aylar.length-1];
 return {sonDonem:son,ozet:son+' = '+v.get(son)+'; '+aylar.length+' ay, '+yazilan+' değer yazıldı'};
}
async function guncelleKfe(ctx){
 const v=await cekKfe(ctx),aylar=[...v.keys()].sort();
 if(aylar.length<Math.max(190,sirali('kfe:TR').length-2)||aylar.filter(a=>v.get(a).TR>0).length<aylar.length-2)throw hata('EVDS KFE yanıtı eksik ('+aylar.length+' ay)','bicim');
 let yazilan=0;
 for(const kod of KFE_KODLARI){
  const m=new Map();
  for(const a of aylar)if(v.get(a)[kod]>0)m.set(a,v.get(a)[kod]);
  if(m.size)yazilan+=await tamSeriYaz('kfe:'+kod,m);
 }
 const son=aylar[aylar.length-1];
 return {sonDonem:son,ozet:son+' TR = '+v.get(son).TR+'; '+aylar.length+' ay × '+KFE_KODLARI.length+' seri, '+yazilan+' değer yazıldı'};
}
async function guncelleBirimFiyat(ctx){
 const v=await cekBirimFiyat(ctx),donemler=[...v.keys()].sort();
 if(donemler.length<Math.max(60,sirali('birimfiyat:TP.BIRIMFIYAT.TR').length-1)||donemler.filter(d=>v.get(d).TR>0).length<donemler.length-1)throw hata('EVDS birim fiyat yanıtı eksik ('+donemler.length+' çeyrek)','bicim');
 let yazilan=0;
 for(const ek of ['TR',...Object.values(ILLER).map(x=>x[1])]){
  const m=new Map();
  for(const d of donemler)if(v.get(d)[ek]>0)m.set(d,v.get(d)[ek]);
  if(m.size)yazilan+=await tamSeriYaz('birimfiyat:TP.BIRIMFIYAT.'+ek,m);
 }
 const son=donemler[donemler.length-1];
 return {sonDonem:son,ozet:son+' TR = '+v.get(son).TR+' TL/m²; '+donemler.length+' çeyrek, '+Object.keys(v.get(son)).length+' seri dolu, '+yazilan+' değer yazıldı'};
}
// Yedek: EVDS kur vermediyse bitmiş ayların eksikleri ECB ortalamasıyla doldurulur. Satırlar 'ecb' kaynağıyla işaretlenir;
// EVDS geri geldiğinde pencere bu ayları da kapsar ve TCMB kuruyla yeniden yazar (aynı seride kaynak karışık kalmasın).
async function guncelleEcb(ctx,oncekiAy){
 const eksik=[];
 for(let a=oncekiAy;a>=ayEkle(oncekiAy,-PENCERE_AY)&&a>=ILK_AY;a=ayEkle(a,-1))if(kesin('usd',a)==null||kesin('eur',a)==null)eksik.push(a);
 if(!eksik.length)return {ozet:'eksik ay yok'};
 eksik.sort();
 const v=await cekEcbKur(ctx,eksik[0]),satirlar=[],dolan=[];
 for(const a of eksik){
  const k=v.get(a);
  if(!k)continue;
  if(!dolan.length)olcekDenetle('usd',a,k.usd,'ECB USD kuru');
  dolan.push(a);
  if(kesin('usd',a)==null)satirlar.push({seri:'usd',donem:a,deger:k.usd,gecici:0,kaynak:'ecb'});
  if(kesin('eur',a)==null)satirlar.push({seri:'eur',donem:a,deger:k.eur,gecici:0,kaynak:'ecb'});
 }
 const yazilan=await seriYaz(satirlar);
 return {sonDonem:dolan[dolan.length-1]||null,ozet:dolan.length?dolan.join(', ')+' ECB ortalamasıyla dolduruldu ('+yazilan+' değer)':'ECB eksik ayları henüz yayımlamamış'};
}
// Yedek: EVDS TÜFE vermediyse TÜİK bültenindeki aylık değişimle bir sonraki ay zincirlenir ('tuik' kaynağıyla işaretlenir).
async function guncelleTuik(ctx){
 const b=await cekTuikTufe(ctx),aylar=sirali('tufe'),son=aylar[aylar.length-1];
 if(!son)throw hata('zincirlenecek TÜFE değeri yok','deger');
 if(b.ay<=son)return {sonDonem:son,ozet:'yeni dönem yok (bülten '+b.ay+')'};
 if(b.ay!==ayEkle(son,1))throw hata('bülten dönemi ('+b.ay+') depodaki son aydan ('+son+') birden fazla ay ileride; zincirlenemedi','deger');
 if(Math.abs(b.aylikYuzde)>30)throw hata('bültendeki aylık değişim beklenen aralıkta değil','deger');
 const yazilan=await seriYaz([{seri:'tufe',donem:b.ay,deger:yuvarla(deger('tufe',son)*(1+b.aylikYuzde/100),4),gecici:0,kaynak:'tuik'}]);
 return {sonDonem:b.ay,ozet:b.ay+' aylık %'+b.aylikYuzde+' ile zincirlendi; '+yazilan+' değer yazıldı'};
}
// Bir kaynağı çalıştırır: vade, bütçe ve EVDS erişim durumu denetlenir; sonuç piyasa_kaynak tablosuna işlenir.
// Dönüş: true (başarılı), false (hata), null (atlandı).
async function adim(ctx,ad,vadesiGeldi,calistir){
 if(!ctx.zorla&&!vadesiGeldi){ctx.ozet[ad]='güncel, atlandı';return null}
 if(ctx.istek>=ctx.butce){ctx.ozet[ad]='atlandı: istek bütçesi doldu';return null}
 if(ad.startsWith('evds-')&&ctx.evdsKapali){
  // EVDS bu çalışmada yanıt vermedi: vadesi gelen diğer EVDS kaynakları da denenmiş sayılır. Yoksa art arda tetiklemeler
  // (yeniden başlatma, elle çalıştırma) yanıt vermeyen sunucuyu her seferinde bir sonraki kaynakla yoklardı.
  ctx.ozet[ad]='atlandı: EVDS bu çalışmada yanıt vermedi';
  await kaynakYaz(ad,{...kaynakDurum(ad),son_deneme:simdi(),son_hata:'EVDS yanıt vermediği için denenmedi'});
  return null;
 }
 const k={...kaynakDurum(ad),son_deneme:simdi()};
 try{
  const s=await calistir();
  Object.assign(k,{son_basari:simdi(),son_hata:null,ardisik_hata:0});
  if(s.sonDonem)k.son_donem=s.sonDonem;
  ctx.ozet[ad]='tamam: '+s.ozet;
  await kaynakYaz(ad,k);
  return true;
 }catch(e){
  if(e.kod==='butce'){ctx.ozet[ad]='atlandı: istek bütçesi doldu';return null}
  // ağ ya da biçim hatası EVDS'nin bütününü ilgilendirir: kalan EVDS kaynakları bu çalışmada denenmez
  if(ad.startsWith('evds-')&&(e.kod==='ag'||e.kod==='bicim'))ctx.evdsKapali=true;
  Object.assign(k,{son_hata:String(e.message||e).slice(0,300),ardisik_hata:(k.ardisik_hata||0)+1});
  if(k.ardisik_hata===3)console.warn('[KUR] '+ad+' üç kez üst üste alınamadı: '+k.son_hata);
  ctx.ozet[ad]='hata: '+k.son_hata;
  await kaynakYaz(ad,k);
  return false;
 }
}
let calisiyor=false;
async function guncelle({zorla=false}={}){
 if(calisiyor)return {atlandi:true,neden:'zaten çalışıyor'};
 calisiyor=true;
 try{
  await hazirOl();await depo.yazim;
  const ctx=yeniBaglam();ctx.zorla=zorla===true;
  const bugun=bugunTR(),buAy=bugun.slice(0,7),oncekiAy=ayEkle(buAy,-1),gun=Number(bugun.slice(8));
  const vade=ad=>saatGecti(kaynakDurum(ad).son_deneme,DENEME_SAAT);
  // Aylık kaynaklar: beklenen dönem eksikse her gün, tamsa haftada bir (revizyonlar için) sorulur.
  const haftalik=ad=>saatGecti(kaynakDurum(ad).son_basari,7*24);

  // Yedekler yalnız EVDS bu çalışmada yanıt vermediyse ve bitmiş ayın değeri hâlâ eksikse devreye girer.
  const kurDurum=await adim(ctx,'evds-kur',vade('evds-kur'),()=>guncelleKur(ctx,bugun));
  if((kurDurum===false||ctx.evdsKapali)&&(kesin('usd',oncekiAy)==null||kesin('eur',oncekiAy)==null))await adim(ctx,'ecb-kur',vade('ecb-kur'),()=>guncelleEcb(ctx,oncekiAy));

  // TÜFE ayın 3'ünde, KFE ayın ortasında yayımlanır; o günlerden önce yeni dönem beklenmez.
  // Depoda TÜİK bülteninden zincirlenmiş ay varsa resmî endeksle değiştirilene kadar EVDS her gün sorulur.
  const tufeBekleniyor=kesin('tufe',oncekiAy)==null&&gun>=3;
  const tufeZincirli=sirali('tufe').slice(-3).some(a=>yedekMi(kayit('tufe',a)));
  const tufeDurum=await adim(ctx,'evds-tufe',vade('evds-tufe')&&(tufeBekleniyor||tufeZincirli||haftalik('evds-tufe')),()=>guncelleTufe(ctx));
  if((tufeDurum===false||ctx.evdsKapali)&&tufeBekleniyor&&kesin('tufe',oncekiAy)==null)await adim(ctx,'tuik-tufe',vade('tuik-tufe'),()=>guncelleTuik(ctx));

  await adim(ctx,'evds-altin',vade('evds-altin'),()=>guncelleAltin(ctx,bugun));
  const kfeEksik=deger('kfe:TR',oncekiAy)==null&&gun>=10;
  await adim(ctx,'evds-kfe',vade('evds-kfe')&&(kfeEksik||haftalik('evds-kfe')),()=>guncelleKfe(ctx));
  await adim(ctx,'evds-birimfiyat',vade('evds-birimfiyat')&&haftalik('evds-birimfiyat'),()=>guncelleBirimFiyat(ctx));

  const o=ozetAl();
  return {istek:ctx.istek,evdsYolu:ctx.evdsYol,resmiServisHatasi:ctx.resmiHata||undefined,sonAy:o.sonAy,kaynaklar:ctx.ozet};
 }finally{calisiyor=false}
}

// ---------- kurulum ve yollar ----------
const tekMetin=v=>typeof v==='string'?v.trim():null;
export function installKur(app,{pool,databaseMode}={}){
 if(pool)kurulum=kur(pool,databaseMode||'sqlite').catch(e=>console.error('[KUR] kurulum hatası:',e.message));
 const sar=f=>async(req,res)=>{
  try{await f(req,res)}
  catch(e){console.error('[KUR]',e.message);if(!res.headersSent)res.status(500).json({error:'Kur ve endeks verisi okunamadı.'})}
 };

 app.get('/api/kur/durum',sar(async(_req,res)=>{
  await hazirOl();
  const o=ozetAl(),seriler={};
  for(const [ad,seri] of [['usd','usd'],['eur','eur'],['altinGram','altin_gram_tl_bist'],['tufe','tufe'],['kfeTR','kfe:TR'],['birimFiyatTR','birimfiyat:TP.BIRIMFIYAT.TR']]){
   const d=sirali(seri),m=depo.seri.get(seri);
   seriler[ad]={ilk:d[0]||null,son:d[d.length-1]||null,adet:d.length,yedekAy:m?[...m.values()].filter(yedekMi).length:0};
  }
  res.json({
   hazir:Boolean(o.sonAy),sonAy:o.sonAy,guncelleme:o.guncelleme,guncel:o.guncel,gecici:o.gecici,tohum:depo.tohum,
   evdsYolu:(process.env.EVDS_API_KEY||'').trim()?'resmî web servis (EVDS_API_KEY tanımlı; yanıt uygun değilse arayüz ucuna dönülür)':'herkese açık arayüz ucu (EVDS_API_KEY tanımlı değil)',
   istekButcesi:ISTEK_BUTCESI,
   kaynaklar:Object.keys(KAYNAK_AD).map(ad=>{const k=kaynakDurum(ad);return {kaynak:ad,ad:KAYNAK_AD[ad],tur:ad.startsWith('evds-')?'birincil':ad==='tohum'?'tohum':'yedek',
    sonDeneme:k.son_deneme,sonBasari:k.son_basari,sonHata:k.son_hata,sonDonem:k.son_donem,ardisikHata:k.ardisik_hata||0}}),
   seriler,seriSayisi:depo.seri.size,
   atif:'Kaynak: TCMB EVDS, TÜİK, Borsa İstanbul. Veriler yatırım tavsiyesi içermez.',
  });
 }));

 app.get('/api/kur/seri',sar(async(req,res)=>{
  const b=req.query.baslangic;
  if(b!==undefined&&(typeof b!=='string'||!AY_RE.test(b)))return res.status(400).json({error:'baslangic YYYY-AA biçiminde olmalı.'});
  res.json(await kurSeri({baslangic:b}));
 }));

 app.get('/api/kur/karsilastir',sar(async(req,res)=>{
  const baslangic=tekMetin(req.query.baslangic),tutar=tekMetin(req.query.tutar),bitis=req.query.bitis,il=req.query.il;
  if(!baslangic||!AY_RE.test(baslangic))return res.status(400).json({error:'baslangic YYYY-AA biçiminde olmalı.'});
  if(!tutar||!/^\d{1,15}(\.\d{1,4})?$/.test(tutar)||!(Number(tutar)>0))return res.status(400).json({error:'tutar pozitif bir sayı olmalı.'});
  if(bitis!==undefined&&(typeof bitis!=='string'||!AY_RE.test(bitis)))return res.status(400).json({error:'bitis YYYY-AA biçiminde olmalı.'});
  if(il!==undefined&&(typeof il!=='string'||il.length>60))return res.status(400).json({error:'il geçersiz.'});
  res.json(await yatirimKarsilastir({baslangic,bitis,tutar:Number(tutar),il}));
 }));

 app.get('/api/kur/bolge',sar(async(req,res)=>{
  const il=tekMetin(req.query.il);
  if(!il||il.length>60)return res.status(400).json({error:'il gerekli.'});
  await hazirOl();
  const k=ilBul(il);
  if(!k)return res.status(404).json({error:'İl bulunamadı.'});
  const o=ozetAl();
  res.json({il:k.ad,sonAy:o.sonAy,guncelleme:o.guncelleme,birimFiyat:await konutBirimFiyat(k.ad),kfe:await kfeBolge(k.ad),getiri:await getiriOzeti(k.ad),
   atif:'Kaynak: TCMB EVDS (döviz kurları, Konut Fiyat Endeksi, konut birim fiyatları), TÜİK (TÜFE), Borsa İstanbul (altın). Yatırım tavsiyesi değildir.'});
 }));

 // Kur 15:30'da ilan edilir; 16:10 hem o günün kurunu hem sabah yayımlanan TÜFE / KFE dönemlerini yakalar.
 gorevKaydet('kur-guncelle',{aciklama:'Döviz kuru, altın, TÜFE, konut fiyat endeksi ve konut birim fiyatı güncellemesi (TCMB EVDS; günde en çok '+ISTEK_BUTCESI+' istek)',saat:'16:10',calistir:p=>guncelle(p||{})});
 // Sunucu yeniden başladığında zamanlanmış saati beklemeden bir kez dener. Kaynak başına son deneme zamanı tabloda
 // tutulduğu için sık yeniden başlatmalar ek istek üretmez.
 if(process.env.XRE_GOREVLER!=='false'){
  const z=setTimeout(()=>gorevCalistir('kur-guncelle').catch(()=>{}),120e3);
  z.unref?.();
 }
}
