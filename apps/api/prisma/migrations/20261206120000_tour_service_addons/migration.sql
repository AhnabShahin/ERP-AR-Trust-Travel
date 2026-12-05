-- Tour service add-ons (catalogue) + booked add-on lines, mirroring the
-- vehicle_service_addons / transfer_addon_bookings pattern. Plus tour_bookings
-- money breakdown columns (serviceAmount / addonsAmount / totalAmount).

-- ---- tour_bookings money breakdown -----------------------------------------
ALTER TABLE `tour_bookings`
  ADD COLUMN `serviceAmount` DOUBLE NOT NULL DEFAULT 0,
  ADD COLUMN `addonsAmount` DOUBLE NOT NULL DEFAULT 0,
  ADD COLUMN `totalAmount` DOUBLE NOT NULL DEFAULT 0;

-- Backfill existing rows: service/total default to the current amount.
UPDATE `tour_bookings` SET `serviceAmount` = `amount`, `totalAmount` = `amount`;

-- ---- catalogue add-ons offered against a tour service ----------------------
CREATE TABLE `tour_service_addons` (
    `id` VARCHAR(191) NOT NULL,
    `tourPackageId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `amount` DOUBLE NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `createdBy` VARCHAR(191) NULL,
    `createdByName` VARCHAR(191) NULL,
    `updatedBy` VARCHAR(191) NULL,
    `updatedByName` VARCHAR(191) NULL,

    INDEX `tour_service_addons_tourPackageId_idx`(`tourPackageId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---- booked add-on lines for a tour booking --------------------------------
CREATE TABLE `tour_service_addon_bookings` (
    `id` VARCHAR(191) NOT NULL,
    `tourBookingId` VARCHAR(191) NOT NULL,
    `tourServiceAddonId` VARCHAR(191) NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `amount` DOUBLE NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `createdBy` VARCHAR(191) NULL,
    `createdByName` VARCHAR(191) NULL,
    `updatedBy` VARCHAR(191) NULL,
    `updatedByName` VARCHAR(191) NULL,

    INDEX `tour_service_addon_bookings_tourBookingId_idx`(`tourBookingId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
