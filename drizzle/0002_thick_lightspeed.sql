ALTER TABLE `orders` MODIFY COLUMN `status` enum('pending','paid','confirmed','production','preparing','shipped','delivered','cancelled') NOT NULL DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE `orders` ADD `trackingNumber` varchar(128);--> statement-breakpoint
ALTER TABLE `orders` ADD `paymentStatus` enum('pending','paid','failed') DEFAULT 'pending' NOT NULL;