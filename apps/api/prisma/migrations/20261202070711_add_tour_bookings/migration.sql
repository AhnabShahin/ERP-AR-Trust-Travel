-- DropIndex
DROP INDEX `airport_desks_locationId_fkey` ON `airport_desks`;

-- CreateTable
CREATE TABLE `tour_bookings` (
    `id` VARCHAR(191) NOT NULL,
    `refName` VARCHAR(191) NOT NULL,
    `startAt` DATETIME(3) NOT NULL,
    `endAt` DATETIME(3) NOT NULL,
    `hotelId` VARCHAR(191) NULL,
    `hotelName` VARCHAR(191) NOT NULL,
    `totalPax` INTEGER NOT NULL DEFAULT 1,
    `tourTypeId` VARCHAR(191) NULL,
    `tourType` VARCHAR(191) NOT NULL,
    `duration` VARCHAR(191) NULL,
    `amount` DOUBLE NOT NULL DEFAULT 0,
    `currency` VARCHAR(191) NOT NULL DEFAULT 'QAR',
    `payments` JSON NULL,
    `discount` DOUBLE NOT NULL DEFAULT 0,
    `driverId` VARCHAR(191) NULL,
    `driverName` VARCHAR(191) NULL,
    `deskId` VARCHAR(191) NULL,
    `deskCode` VARCHAR(191) NULL,
    `deskName` VARCHAR(191) NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'Pending',
    `notes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `createdBy` VARCHAR(191) NULL,
    `createdByName` VARCHAR(191) NULL,
    `updatedBy` VARCHAR(191) NULL,
    `updatedByName` VARCHAR(191) NULL,

    INDEX `tour_bookings_status_idx`(`status`),
    INDEX `tour_bookings_deskCode_idx`(`deskCode`),
    INDEX `tour_bookings_currency_idx`(`currency`),
    INDEX `tour_bookings_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `staff_ledger_entries` ADD CONSTRAINT `staff_ledger_entries_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `airport_desks` ADD CONSTRAINT `airport_desks_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
