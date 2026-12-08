-- Brandan Aralık 2026 güncellemesi
-- phpMyAdmin veya MySQL terminalinden bir kez çalıştırın; tekrar çalıştırmak zarar vermez.

CREATE TABLE IF NOT EXISTS `contactMessages` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(128) NOT NULL,
  `phone` VARCHAR(32) NOT NULL,
  `email` VARCHAR(320) NULL,
  `message` TEXT NOT NULL,
  `isRead` BOOLEAN NOT NULL DEFAULT FALSE,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `contactMessages_createdAt_idx` (`createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `aiUsage` (
  `day` VARCHAR(10) NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `count` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`day`, `kind`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Ödeme tarihi yalnızca ödeme alındığında yazılmalı. Bazı kurulumlarda bu sütun
-- her güncellemede kendiliğinden bugünün tarihini alıyordu; bu satır onu kapatır.
ALTER TABLE `orders` MODIFY `paidAt` TIMESTAMP NULL DEFAULT NULL;
