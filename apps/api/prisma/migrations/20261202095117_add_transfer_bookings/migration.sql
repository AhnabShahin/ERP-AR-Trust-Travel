-- DropIndex
DROP INDEX `airport_desks_locationId_fkey` ON `airport_desks`;

-- CreateTable
CREATE TABLE `transfer_bookings` (
    `id` VARCHAR(191) NOT NULL,
    `refNo` VARCHAR(191) NULL,
    `startAt` DATETIME(3) NOT NULL,
    `endAt` DATETIME(3) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'Pending',
    `transferTypeId` VARCHAR(191) NULL,
    `transferType` VARCHAR(191) NULL,
    `flightNo` VARCHAR(191) NULL,
    `passportNo` VARCHAR(191) NULL,
    `hotelId` VARCHAR(191) NULL,
    `hotelName` VARCHAR(191) NULL,
    `customerId` VARCHAR(191) NULL,
    `customerName` VARCHAR(191) NULL,
    `phone` VARCHAR(191) NULL,
    `pax` INTEGER NULL,
    `luggage` INTEGER NULL,
    `vehicleId` VARCHAR(191) NULL,
    `vehicleName` VARCHAR(191) NULL,
    `driverId` VARCHAR(191) NULL,
    `driverName` VARCHAR(191) NULL,
    `bookingSource` VARCHAR(191) NULL,
    `srcId` VARCHAR(191) NULL,
    `srcName` VARCHAR(191) NULL,
    `amount` DOUBLE NOT NULL DEFAULT 0,
    `currency` VARCHAR(191) NOT NULL DEFAULT 'QAR',
    `payments` JSON NULL,
    `discount` DOUBLE NOT NULL DEFAULT 0,
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `createdBy` VARCHAR(191) NULL,
    `createdByName` VARCHAR(191) NULL,
    `updatedBy` VARCHAR(191) NULL,
    `updatedByName` VARCHAR(191) NULL,

    INDEX `transfer_bookings_status_idx`(`status`),
    INDEX `transfer_bookings_bookingSource_idx`(`bookingSource`),
    INDEX `transfer_bookings_currency_idx`(`currency`),
    INDEX `transfer_bookings_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `staff_ledger_entries` ADD CONSTRAINT `staff_ledger_entries_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `airport_desks` ADD CONSTRAINT `airport_desks_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
