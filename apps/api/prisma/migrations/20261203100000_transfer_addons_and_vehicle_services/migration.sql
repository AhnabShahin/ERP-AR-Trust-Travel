-- Rename fleet_vehicles -> vehicle_services (preserves the existing rows).
RENAME TABLE `fleet_vehicles` TO `vehicle_services`;

-- Transfer bookings: pickup/drop-off locations + add-on / total amounts.
ALTER TABLE `transfer_bookings`
  ADD COLUMN `pickupLocation` VARCHAR(191) NULL,
  ADD COLUMN `dropoffLocation` VARCHAR(191) NULL,
  ADD COLUMN `addonsAmount` DOUBLE NOT NULL DEFAULT 0,
  ADD COLUMN `totalAmount` DOUBLE NOT NULL DEFAULT 0;

-- Catalogue add-ons offered against a vehicle service.
CREATE TABLE `vehicle_service_addons` (
    `id` VARCHAR(191) NOT NULL,
    `vehicleServiceId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `amount` DOUBLE NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `createdBy` VARCHAR(191) NULL,
    `createdByName` VARCHAR(191) NULL,
    `updatedBy` VARCHAR(191) NULL,
    `updatedByName` VARCHAR(191) NULL,

    INDEX `vehicle_service_addons_vehicleServiceId_idx`(`vehicleServiceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Booked add-on lines for a transfer booking.
CREATE TABLE `transfer_addon_bookings` (
    `id` VARCHAR(191) NOT NULL,
    `transferBookingId` VARCHAR(191) NOT NULL,
    `vehicleServiceAddonId` VARCHAR(191) NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `amount` DOUBLE NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `createdBy` VARCHAR(191) NULL,
    `createdByName` VARCHAR(191) NULL,
    `updatedBy` VARCHAR(191) NULL,
    `updatedByName` VARCHAR(191) NULL,

    INDEX `transfer_addon_bookings_transferBookingId_idx`(`transferBookingId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
