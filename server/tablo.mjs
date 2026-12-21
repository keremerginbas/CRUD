// Ortak veritabanı ve dosya yardımcıları (yeni modüller bunları kullanır).
// Üretim SQLite (node:sqlite) ile çalışır; MySQL (DATABASE_URL) isteğe bağlıdır. İki lehçe farkı burada toplanır.
import fs from 'node:fs';
import path from 'node:path';

export const simdi=()=>new Date().toISOString();

// Tablo/indeks kurulumu. ifadeler: 'CREATE TABLE IF NOT EXISTS …' / 'CREATE INDEX IF NOT EXISTS …' dizisi; öğe {sqlite, mysql} nesnesi de olabilir.
// İki lehçede de çalışması için kurallar:
//  - kimlik sütunu: id INTEGER PRIMARY KEY AUTOINCREMENT (MySQL'de INT AUTO_INCREMENT PRIMARY KEY'e çevrilir)
//  - indekslenen / UNIQUE sütunlar: VARCHAR(n) (n ≤ 191); uzun metin: TEXT; sayı: INTEGER / REAL
//  - zaman damgaları VARCHAR(40) ISO metin olarak kodda yazılır (simdi()); DEFAULT CURRENT_TIMESTAMP kullanmayın
// Hata olursa günlüğe yazılır, uygulama çökmez.
export async function tabloKur(pool,databaseMode,ifadeler){
 for(const oge of ifadeler){
  let sql=typeof oge==='string'?oge:oge[databaseMode]||oge.sqlite;
  if(!sql)continue;
  try{
   if(databaseMode==='mysql'&&typeof oge==='string'){
    sql=sql.replace(/INTEGER PRIMARY KEY AUTOINCREMENT/gi,'INT AUTO_INCREMENT PRIMARY KEY');
    if(/^\s*CREATE (UNIQUE )?INDEX IF NOT EXISTS/i.test(sql)){
     // MySQL'de "CREATE INDEX IF NOT EXISTS" yok: dene, "Duplicate key name" hatasını yut.
     try{await pool.query(sql.replace(/IF NOT EXISTS\s+/i,''))}catch(e){if(!/Duplicate key name|already exists/i.test(e.message))throw e}
     continue;
    }
   }
   await pool.query(sql);
  }catch(e){console.error('[TABLO]',e.message,'\n  →',sql.slice(0,140))}
 }
}

// Sütun ekleme (varsa sessizce geçer): eski kurulumları yükseltmek için.
export async function sutunEkle(pool,tablo,tanim){try{await pool.query(`ALTER TABLE ${tablo} ADD COLUMN ${tanim}`)}catch{}}

// UPSERT cümlesi: anahtar sütun(lar) çakışırsa diğer sütunlar güncellenir.
// upsertSql('sqlite','t',['a','b','c'],['a']) → INSERT INTO t(a,b,c) VALUES(?,?,?) ON CONFLICT(a) DO UPDATE SET b=excluded.b,c=excluded.c
export function upsertSql(databaseMode,tablo,sutunlar,anahtarlar){
 const diger=sutunlar.filter(c=>!anahtarlar.includes(c));
 const bas=`INSERT INTO ${tablo}(${sutunlar.join(',')}) VALUES(${sutunlar.map(()=>'?').join(',')}) `;
 if(databaseMode==='mysql')return bas+(diger.length?`ON DUPLICATE KEY UPDATE ${diger.map(c=>`${c}=VALUES(${c})`).join(',')}`:`ON DUPLICATE KEY UPDATE ${anahtarlar[0]}=${anahtarlar[0]}`);
 return bas+(diger.length?`ON CONFLICT(${anahtarlar.join(',')}) DO UPDATE SET ${diger.map(c=>`${c}=excluded.${c}`).join(',')}`:`ON CONFLICT(${anahtarlar.join(',')}) DO NOTHING`);
}

// Çok satırlı yazımlar için işlem (SQLite'ta tek fsync). MySQL'de havuz bağlantıları ayrı olduğundan işlem açılmaz, f doğrudan çalışır.
export async function islem(pool,databaseMode,f){
 if(databaseMode!=='sqlite')return f();
 await pool.execute('BEGIN');
 try{const r=await f();await pool.execute('COMMIT');return r}
 catch(e){try{await pool.execute('ROLLBACK')}catch{}throw e}
}

// Kalıcı veri klasörü (yüklenen görseller, indirilen belgeler, önbellekler). Depoya girmez (data/ .gitignore'da).
export function veriDizini(...alt){
 const d=path.resolve(process.env.XRE_DATA_DIR||'./data',...alt);
 fs.mkdirSync(d,{recursive:true});return d;
}

// JSON alanları güvenli oku/yaz.
export const jsonOku=(v,varsayilan=null)=>{if(v==null||v==='')return varsayilan;if(typeof v==='object')return v;try{return JSON.parse(v)}catch{return varsayilan}};
export const jsonYaz=v=>v==null?null:JSON.stringify(v);

// Türkçe ad anahtarı (il/ilçe/mahalle eşleştirme): market.mjs placeKey ile aynı kural, boşluksuz sürümü de verir.
export {placeKey} from './market.mjs';
import {placeKey as yerKey} from './market.mjs';

// Parselin modüller arası ortak anahtarı (tarayıcıdaki A.parselAnahtar ile aynı): "il|ilçe|mahalle|ada|parsel".
// Adlar placeKey ile sadeleştirilir; eksik alan varsa null döner (eksik anahtarla kayıt açılmaz).
export function parselAnahtar({il,ilce,mahalle,ada,parsel}={}){
 const a=[yerKey(il),yerKey(ilce),yerKey(mahalle),String(ada??'').trim(),String(parsel??'').trim()];
 return a.every(Boolean)?a.join('|'):null;
}
