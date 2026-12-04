import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT 'Gayrimenkul Danışmanı',
  role TEXT NOT NULL DEFAULT 'danisman' CHECK (role IN ('admin','broker','asistan','danisman')),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone TEXT NOT NULL,              -- danışmanın gerçek cep numarası (müşteri görmez)
  forward_phone TEXT,               -- gelen çağrıların yönlendirileceği numara
  extension TEXT,                   -- santraldeki dahili numara
  voice_announcement INTEGER NOT NULL DEFAULT 1, -- danışmana "müşteri arıyor" fısıltı anonsu
  recording_broker INTEGER NOT NULL DEFAULT 0,    -- broker bu danışmanın kayıtlarını dinleyebilir
  recording_assistant INTEGER NOT NULL DEFAULT 0, -- asistan bu danışmanın kayıtlarını dinleyebilir
  work_start TEXT NOT NULL DEFAULT '09:00',
  work_end TEXT NOT NULL DEFAULT '19:00',
  saturday_enabled INTEGER NOT NULL DEFAULT 1,
  saturday_start TEXT NOT NULL DEFAULT '10:00',
  saturday_end TEXT NOT NULL DEFAULT '17:00',
  sunday_enabled INTEGER NOT NULL DEFAULT 0,
  sunday_start TEXT NOT NULL DEFAULT '10:00',
  sunday_end TEXT NOT NULL DEFAULT '17:00',
  push_token TEXT,
  department TEXT,
  sip_secret TEXT,
  specialties TEXT,                 -- uzmanlık: konut,ticari,arazi (virgülle)                  -- tarayıcı telefonu (WebRTC) şifresi; kullanıcı adı u<id>
  bitrix_user_id INTEGER,            -- Bitrix24'teki kullanıcı kimliği (CRM'e arama yazmak için)
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Santraldeki numaralar: danışmanın dijital (maske) numarası, ilan takip numarası veya 444 karşılama hattı
CREATE TABLE IF NOT EXISTS numbers (
  did TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('personal','listing','hunt')),
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  label TEXT NOT NULL,
  trunk TEXT                        -- numaranın bağlı olduğu operatör bağlantısı (santraldeki trunk adı; boşsa varsayılan)
);

-- Geri arama randevuları: danışmana panelde önce (remind_before dk) ve zamanında hatırlatılır
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  due_at TEXT NOT NULL,              -- UTC "YYYY-MM-DD HH:MM:SS"
  remind_before INTEGER NOT NULL DEFAULT 60,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS appointments_user ON appointments(user_id, status, due_at);

-- İlan portalı: asistan, kayıtsız müşterinin sorduğu ilanı seçip aramayı ilanın danışmanına aktarır
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY,
  ref TEXT NOT NULL,                 -- ilan no (sahibinden, hepsiemlak vb.)
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('konut','ticari','arazi')),
  district TEXT,
  price INTEGER,
  url TEXT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Gönderilen SMS'ler (firmanın cevabıyla)
CREATE TABLE IF NOT EXISTS sms_log (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  phone TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent','failed')),
  response TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS sms_log_contact ON sms_log(contact_id, created_at);

-- Panelden değiştirilebilen ayarlar (ofis saatleri vb.)
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'ALICI' CHECK (type IN ('ALICI','SATICI')),
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS contacts_phone ON contacts(phone);

CREATE TABLE IF NOT EXISTS calls (
  id INTEGER PRIMARY KEY,
  provider_call_id TEXT UNIQUE,
  direction TEXT NOT NULL CHECK (direction IN ('inbound','outbound')),
  customer_phone TEXT NOT NULL,
  dialed_number TEXT,               -- müşterinin aradığı / müşteriye gösterilen numara (maske)
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'initiated',  -- initiated | ringing | answered | completed | missed | failed
  duration_sec INTEGER NOT NULL DEFAULT 0,
  recording_ref TEXT,
  bitrix_call_id TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT
);
CREATE INDEX IF NOT EXISTS calls_user ON calls(user_id, started_at);
CREATE INDEX IF NOT EXISTS calls_phone ON calls(customer_phone, started_at);

-- Portföy: ilanın fiyat geçmişi (her fiyat değişiminde bir satır; ilk fiyat da yazılır)
CREATE TABLE IF NOT EXISTS listing_prices (
  id INTEGER PRIMARY KEY,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  price INTEGER NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  changed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS listing_prices_listing ON listing_prices(listing_id, changed_at);

-- Potansiyel alıcılar: alıcının aradığı (bölge, tip, bütçe); ofis portföyü ve pazar ilanlarıyla eşleştirilir
CREATE TABLE IF NOT EXISTS buyers (
  id INTEGER PRIMARY KEY,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone TEXT,
  deal TEXT NOT NULL DEFAULT 'satilik' CHECK (deal IN ('satilik','kiralik')),
  category TEXT NOT NULL CHECK (category IN ('konut','ticari','arazi')),
  districts TEXT,                    -- virgüllü: "Çankaya,Gölbaşı" (boş = fark etmez)
  rooms TEXT,                        -- virgüllü: "2+1,3+1" (boş = fark etmez)
  price_min INTEGER, price_max INTEGER,
  area_min INTEGER, area_max INTEGER,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif','buldu','vazgecti')),
  next_follow_at TEXT,               -- sonraki takip (UTC)
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS buyers_owner ON buyers(owner_id, status);
-- Alıcıya gösterilen/elenen eşleşmeler (kind: 'listing' = ofis portföyü, 'market' = pazar ilanı)
CREATE TABLE IF NOT EXISTS buyer_matches (
  buyer_id INTEGER NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('listing','market')),
  target_id INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('paylasildi','ilgilendi','ilgilenmedi')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (buyer_id, kind, target_id)
);

-- Pazar ilanları: dışarıdan gelen piyasa verisi (İlan5 eklentisi aktarımı, CSV ya da elle).
-- Satıcının adı/telefonu TUTULMAZ (KVKK); yalnızca ilanın piyasa bilgisi.
CREATE TABLE IF NOT EXISTS market_listings (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL,              -- sahibinden | hepsiemlak | emlakjet | elle | csv ...
  source_ref TEXT NOT NULL,          -- kaynaktaki ilan no
  url TEXT,
  title TEXT NOT NULL,
  deal TEXT NOT NULL DEFAULT 'satilik' CHECK (deal IN ('satilik','kiralik')),
  category TEXT NOT NULL CHECK (category IN ('konut','ticari','arazi','diger')),
  seller_type TEXT NOT NULL DEFAULT 'bilinmiyor' CHECK (seller_type IN ('sahibinden','ofis','insaat','banka','bilinmiyor')),
  city TEXT, district TEXT, neighborhood TEXT,
  rooms TEXT, area INTEGER,
  price INTEGER, currency TEXT NOT NULL DEFAULT 'TRY',
  first_price INTEGER,               -- ilk görülen fiyat
  status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif','pasif')),
  first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  removed_at TEXT,                   -- yayından kalktığı an
  relisted_count INTEGER NOT NULL DEFAULT 0,
  details TEXT,                      -- JSON: imar, tapu vb. güvenli alanlar
  UNIQUE (source, source_ref)
);
CREATE INDEX IF NOT EXISTS market_place ON market_listings(category, deal, district, status);
CREATE TABLE IF NOT EXISTS market_prices (
  id INTEGER PRIMARY KEY,
  market_id INTEGER NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  price INTEGER NOT NULL,
  seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS market_prices_listing ON market_prices(market_id, seen_at);
-- Danışmanın pazar ilanı takibi: favori, not, hatırlatma
CREATE TABLE IF NOT EXISTS market_follows (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  market_id INTEGER NOT NULL REFERENCES market_listings(id) ON DELETE CASCADE,
  favorite INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  remind_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, market_id)
);

-- Portföy fotoğrafları: dosyalar diskte (media/listings/<file>), burada sırası tutulur (position 0 = kapak)
CREATE TABLE IF NOT EXISTS listing_photos (
  id INTEGER PRIMARY KEY,
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  file TEXT NOT NULL UNIQUE,          -- "<rastgele>.jpg"; küçük hali "<rastgele>.t.jpg"
  position INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS listing_photos_listing ON listing_photos(listing_id, position);

-- İlan paylaşım bağlantıları: alıcıya gönderilen, girişsiz açılan ilan sayfası (/p/<token>)
CREATE TABLE IF NOT EXISTS listing_shares (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,         -- tahmin edilemez rastgele değer
  listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,   -- paylaşan danışman (sayfada onun kartı görünür)
  buyer_id INTEGER REFERENCES buyers(id) ON DELETE SET NULL,
  note TEXT,                          -- danışmanın kendine notu (kime gönderdi); sayfada GÖRÜNMEZ
  views INTEGER NOT NULL DEFAULT 0,
  last_view_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS listing_shares_listing ON listing_shares(listing_id);
CREATE INDEX IF NOT EXISTS listing_shares_user ON listing_shares(user_id, created_at);

-- Fiyat belirleme raporları: hesap anındaki emsaller saklanır; müşteriye bağlantıyla verilir (/r/<token>)
CREATE TABLE IF NOT EXISTS valuation_reports (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,                -- ör. "Çayyolu 3+1 daire"
  client_name TEXT,                   -- raporun hazırlandığı kişi (isteğe bağlı)
  params TEXT NOT NULL,               -- JSON: kategori, işlem, ilçe, mahalle, m², oda
  result TEXT NOT NULL,               -- JSON: aralık ve emsallerin o anki hali
  note TEXT,                          -- danışman görüşü (raporda görünür)
  views INTEGER NOT NULL DEFAULT 0,
  last_view_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS valuation_reports_user ON valuation_reports(user_id, created_at);

-- Günüm: danışmanın o gün işaretlediği işler (item_key: 'call:12', 'appt:5', 'buyer:3' ...)
CREATE TABLE IF NOT EXISTS today_done (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,                 -- Türkiye saatiyle YYYY-MM-DD
  item_key TEXT NOT NULL,
  done_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, day, item_key)
);
`;

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

// Mevcut veritabanlarına sonradan eklenen sütunlar (CREATE TABLE IF NOT EXISTS bunları eklemez)
const ADDED_COLUMNS = [
  ['users', 'department', 'TEXT'],
  ['users', 'sip_secret', 'TEXT'],
  ['users', 'bitrix_user_id', 'INTEGER'],
  ['calls', 'bitrix_call_id', 'TEXT'],
  ['numbers', 'trunk', 'TEXT'],
  ['users', 'specialties', 'TEXT'],
  ['calls', 'listing_id', 'INTEGER'],
  ['users', 'status', "TEXT NOT NULL DEFAULT 'active'"], // active | pending (üye ol başvurusu, yönetici onaylar)
  ['users', 'reset_code', 'TEXT'], // şifremi unuttum: SMS kodunun özeti
  ['users', 'reset_expires', 'TEXT'],
  ['users', 'reset_attempts', 'INTEGER NOT NULL DEFAULT 0'],
  ['appointments', 'sms_reminded', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'call_via_mobile', 'INTEGER NOT NULL DEFAULT 0'],
  // Danışmanın arama sonrası işaretlediği sonuç (ilgileniyor, randevu, olumsuz...) ve kısa notu
  // Operatörün 'giden çağrı ön eki': aranan numaranın başına eklenir, operatör ön eke göre gösterilecek numarayı seçer
  ['numbers', 'dial_prefix', 'TEXT'],
  // Portföy alanları
  // Pazar ilanının küçük kapak görseli diskte mi (media/market/<id>.jpg); yalnızca ofis içi kullanım
  ['market_listings', 'thumb_at', 'TEXT'],
  // Dijital kartvizit (/k/<slug>): danışman açarsa girişsiz görünür; kişisel cep numarası ASLA gösterilmez
  ['users', 'card_enabled', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'card_slug', 'TEXT'],                              // adres parçası: "kaan-ince"
  ['users', 'card_title', 'TEXT'],                             // unvan satırı
  ['users', 'card_bio', 'TEXT'],
  ['users', 'card_whatsapp', 'TEXT'],                          // isteğe bağlı WhatsApp numarası (danışman kendi girer)
  ['users', 'card_photo', 'TEXT'],                             // media/cards/<file>
  ['listings', 'description', 'TEXT'],                         // paylaşım sayfasında görünen açıklama
  ['listings', 'deal', "TEXT NOT NULL DEFAULT 'satilik'"],   // satilik | kiralik
  ['listings', 'rooms', 'TEXT'],                              // "3+1"
  ['listings', 'area', 'INTEGER'],                            // m²
  ['listings', 'neighborhood', 'TEXT'],
  ['listings', 'published_at', 'TEXT'],                       // yayına çıkış (boşsa created_at)
  ['listings', 'closed_at', 'TEXT'],
  ['listings', 'close_reason', 'TEXT'],                       // satildi | kiralandi | cekildi
  ['calls', 'outcome', 'TEXT'],
  ['calls', 'outcome_note', 'TEXT'], // panelden aramada önce danışmanın cebi aranır
  // Uzmanlık bölgesi: JSON liste [{ city, district, neighborhood }]; danışman Pazar'da yalnızca bu bölgelerin ilanlarını görür
  ['users', 'regions', 'TEXT'],
];

function migrate(db) {
  for (const [table, column, type] of ADDED_COLUMNS) {
    const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
    if (!exists) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
  // Kart adresi tekil olsun (sütun eklendikten sonra)
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_card_slug ON users(card_slug) WHERE card_slug IS NOT NULL');
}
