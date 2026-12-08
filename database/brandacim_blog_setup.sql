-- Brandan blog tablo kurulumu ve başlangıç içerikleri
-- Bu dosya Hayal Host cPanel > phpMyAdmin veya MySQL terminal üzerinden güvenle tekrar çalıştırılabilir.

CREATE TABLE IF NOT EXISTS `blogposts` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(256) NOT NULL,
  `title` VARCHAR(512) NOT NULL,
  `excerpt` TEXT NOT NULL,
  `content` TEXT NULL,
  `date` VARCHAR(10) NOT NULL,
  `readTime` VARCHAR(32) NULL,
  `author` VARCHAR(128) NULL,
  `category` VARCHAR(128) NULL,
  `tags` JSON NULL,
  `imageUrl` TEXT NULL,
  `isPublished` BOOLEAN NOT NULL DEFAULT TRUE,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `blogposts_slug_unique` (`slug`),
  KEY `blogposts_isPublished_idx` (`isPublished`),
  KEY `blogposts_createdAt_idx` (`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `blogposts` (`slug`, `title`, `excerpt`, `content`, `date`, `readTime`, `author`, `category`, `tags`, `isPublished`) VALUES
('branda-olcusu-nasil-alinir', 'Branda Ölçüsü Nasıl Alınır? Hatalı Siparişi Önleyen Pratik Rehber', 'Genişlik, yükseklik, pay bırakma, kuşgözü aralığı ve montaj yönü gibi detaylarla doğru ölçü almanın püf noktaları.', 'Doğru branda ölçüsü almak için kapatılacak alanın net genişlik ve yükseklik değerleri ayrı ayrı ölçülmeli, montaj payı ve bağlantı noktaları önceden belirlenmelidir. Brandan tasarım akışı, ölçüleri üretime uygun hale getirerek sipariş sürecini sadeleştirir.', '2026-04-29', '5 dk', 'Brandan', 'Ölçü Alma', JSON_ARRAY('Ölçü Alma', 'Montaj', 'SEO Rehberi'), TRUE),
('pvc-mi-seffaf-branda-mi', 'PVC Branda mı Şeffaf Branda mı? Kullanım Alanına Göre Seçim', 'Depo, kafe, balkon, kamyon ve reklam uygulamalarında hangi branda türünün daha verimli olduğunu karşılaştırdık.', 'PVC branda daha yüksek kapatıcılık ve dayanım sunarken, şeffaf branda ışık geçirgenliği isteyen kafe, balkon ve teras alanlarında öne çıkar. Seçim yapılırken kullanım alanı, rüzgâr yükü, görünürlük ihtiyacı ve montaj detayı birlikte değerlendirilmelidir.', '2026-04-29', '6 dk', 'Brandan', 'Ürün Seçimi', JSON_ARRAY('PVC Branda', 'Şeffaf Branda', 'Ürün Seçimi'), TRUE),
('branda-bakimi-ve-temizligi', 'Branda Bakımı ve Temizliği: Kullanım Ömrünü Uzatan 7 Öneri', 'Brandanın renk, dikiş, kaynak ve yüzey kalitesini korumak için uygulanabilecek basit bakım önerileri.', 'Brandaların kullanım ömrünü uzatmak için düzenli temizlik, keskin kimyasallardan kaçınma, bağlantı noktalarını kontrol etme ve yüzeyi uzun süre katlı veya ıslak bırakmama gibi temel bakım adımları uygulanmalıdır.', '2026-04-29', '4 dk', 'Brandan', 'Bakım', JSON_ARRAY('Bakım', 'Temizlik', 'Dayanıklılık'), TRUE),
('online-branda-tasarimi-ve-paytr-odeme', 'Online Branda Tasarımı ve Güvenli Ödeme Süreci Nasıl Çalışır?', 'Brandan editöründe ölçü, renk ve yazı seçimini tamamlayıp PayTR altyapısıyla siparişe geçmenin temel adımları.', 'Brandan üzerinde kullanıcı, ürün tipini seçer, ölçülerini girer, renk ve yazı detaylarını belirler. Sepete eklenen tasarım, ödeme adımında PayTR güvenli ödeme altyapısı üzerinden işleme alınır ve sipariş numarasıyla takip edilebilir.', '2026-04-29', '5 dk', 'Brandan', 'Online Sipariş', JSON_ARRAY('Online Sipariş', 'PayTR', 'Brandan'), TRUE)
ON DUPLICATE KEY UPDATE
  `title` = VALUES(`title`),
  `excerpt` = VALUES(`excerpt`),
  `content` = VALUES(`content`),
  `date` = VALUES(`date`),
  `readTime` = VALUES(`readTime`),
  `author` = VALUES(`author`),
  `category` = VALUES(`category`),
  `tags` = VALUES(`tags`),
  `isPublished` = VALUES(`isPublished`),
  `updatedAt` = CURRENT_TIMESTAMP;
