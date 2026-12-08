import 'dotenv/config';
import mysql from 'mysql2/promise';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  console.error('DATABASE_URL tanımlı değil. Lütfen .env dosyasına MySQL bağlantı adresini ekleyin.');
  process.exit(1);
}

const blogPosts = [
  {
    slug: 'branda-olcusu-nasil-alinir',
    title: 'Branda Ölçüsü Nasıl Alınır? Hatalı Siparişi Önleyen Pratik Rehber',
    excerpt: 'Genişlik, yükseklik, pay bırakma, kuşgözü aralığı ve montaj yönü gibi detaylarla doğru ölçü almanın püf noktaları.',
    content: 'Doğru branda ölçüsü almak için kapatılacak alanın net genişlik ve yükseklik değerleri ayrı ayrı ölçülmeli, montaj payı ve bağlantı noktaları önceden belirlenmelidir. Brandan tasarım akışı, ölçüleri üretime uygun hale getirerek sipariş sürecini sadeleştirir.',
    date: '2026-04-29',
    readTime: '5 dk',
    author: 'Brandan',
    category: 'Ölçü Alma',
    tags: ['Ölçü Alma', 'Montaj', 'SEO Rehberi'],
    isPublished: true,
  },
  {
    slug: 'pvc-mi-seffaf-branda-mi',
    title: 'PVC Branda mı Şeffaf Branda mı? Kullanım Alanına Göre Seçim',
    excerpt: 'Depo, kafe, balkon, kamyon ve reklam uygulamalarında hangi branda türünün daha verimli olduğunu karşılaştırdık.',
    content: 'PVC branda daha yüksek kapatıcılık ve dayanım sunarken, şeffaf branda ışık geçirgenliği isteyen kafe, balkon ve teras alanlarında öne çıkar. Seçim yapılırken kullanım alanı, rüzgâr yükü, görünürlük ihtiyacı ve montaj detayı birlikte değerlendirilmelidir.',
    date: '2026-04-29',
    readTime: '6 dk',
    author: 'Brandan',
    category: 'Ürün Seçimi',
    tags: ['PVC Branda', 'Şeffaf Branda', 'Ürün Seçimi'],
    isPublished: true,
  },
  {
    slug: 'branda-bakimi-ve-temizligi',
    title: 'Branda Bakımı ve Temizliği: Kullanım Ömrünü Uzatan 7 Öneri',
    excerpt: 'Brandanın renk, dikiş, kaynak ve yüzey kalitesini korumak için uygulanabilecek basit bakım önerileri.',
    content: 'Brandaların kullanım ömrünü uzatmak için düzenli temizlik, keskin kimyasallardan kaçınma, bağlantı noktalarını kontrol etme ve yüzeyi uzun süre katlı veya ıslak bırakmama gibi temel bakım adımları uygulanmalıdır.',
    date: '2026-04-29',
    readTime: '4 dk',
    author: 'Brandan',
    category: 'Bakım',
    tags: ['Bakım', 'Temizlik', 'Dayanıklılık'],
    isPublished: true,
  },
  {
    slug: 'online-branda-tasarimi-ve-paytr-odeme',
    title: 'Online Branda Tasarımı ve Güvenli Ödeme Süreci Nasıl Çalışır?',
    excerpt: 'Brandan editöründe ölçü, renk ve yazı seçimini tamamlayıp PayTR altyapısıyla siparişe geçmenin temel adımları.',
    content: 'Brandan üzerinde kullanıcı, ürün tipini seçer, ölçülerini girer, renk ve yazı detaylarını belirler. Sepete eklenen tasarım, ödeme adımında PayTR güvenli ödeme altyapısı üzerinden işleme alınır ve sipariş numarasıyla takip edilebilir.',
    date: '2026-04-29',
    readTime: '5 dk',
    author: 'Brandan',
    category: 'Online Sipariş',
    tags: ['Online Sipariş', 'PayTR', 'Brandan'],
    isPublished: true,
  },
];

const createTableSql = `
CREATE TABLE IF NOT EXISTS blogposts (
  id INT NOT NULL AUTO_INCREMENT,
  slug VARCHAR(256) NOT NULL,
  title VARCHAR(512) NOT NULL,
  excerpt TEXT NOT NULL,
  content TEXT NULL,
  date VARCHAR(10) NOT NULL,
  readTime VARCHAR(32) NULL,
  author VARCHAR(128) NULL,
  category VARCHAR(128) NULL,
  tags JSON NULL,
  imageUrl TEXT NULL,
  isPublished BOOLEAN NOT NULL DEFAULT TRUE,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY blogposts_slug_unique (slug),
  KEY blogposts_isPublished_idx (isPublished),
  KEY blogposts_createdAt_idx (createdAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;

const upsertSql = `
INSERT INTO blogposts
(slug, title, excerpt, content, date, readTime, author, category, tags, imageUrl, isPublished)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?)
ON DUPLICATE KEY UPDATE
  title = VALUES(title),
  excerpt = VALUES(excerpt),
  content = VALUES(content),
  date = VALUES(date),
  readTime = VALUES(readTime),
  author = VALUES(author),
  category = VALUES(category),
  tags = VALUES(tags),
  imageUrl = VALUES(imageUrl),
  isPublished = VALUES(isPublished),
  updatedAt = CURRENT_TIMESTAMP;
`;

let connection;
try {
  connection = await mysql.createConnection(databaseUrl);
} catch (error) {
  const url = new URL(databaseUrl);
  const safeTarget = `${url.hostname}${url.port ? `:${url.port}` : ''}/${url.pathname.replace(/^\//, '')}`;
  console.error(`Blog veritabanına bağlanılamadı: ${safeTarget}`);
  console.error('MySQL servisi çalışıyor mu, host/port doğru mu ve Hayal Host IP erişimi açık mı kontrol edin.');
  console.error(`Teknik hata kodu: ${error?.code || error?.message || 'UNKNOWN'}`);
  process.exit(1);
}

try {
  await connection.execute(createTableSql);

  for (const post of blogPosts) {
    await connection.execute(upsertSql, [
      post.slug,
      post.title,
      post.excerpt,
      post.content,
      post.date,
      post.readTime,
      post.author,
      post.category,
      JSON.stringify(post.tags),
      post.imageUrl ?? null,
      post.isPublished,
    ]);
  }

  const [rows] = await connection.query('SELECT COUNT(*) AS count FROM blogposts WHERE isPublished = TRUE');
  console.log(`Blog veritabanı kurulumu tamamlandı. Yayındaki yazı sayısı: ${rows[0].count}`);
} finally {
  if (connection) await connection.end();
}
