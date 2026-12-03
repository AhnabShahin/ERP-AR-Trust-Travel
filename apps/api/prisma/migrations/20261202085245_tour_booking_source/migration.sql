/*
  Warnings:

  - You are about to drop the column `deskCode` on the `tour_bookings` table. All the data in the column will be lost.
  - You are about to drop the column `deskId` on the `tour_bookings` table. All the data in the column will be lost.
  - You are about to drop the column `deskName` on the `tour_bookings` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX `airport_desks_locationId_fkey` ON `airport_desks`;

-- DropIndex
DROP INDEX `tour_bookings_deskCode_idx` ON `tour_bookings`;

-- AlterTable
ALTER TABLE `tour_bookings` DROP COLUMN `deskCode`,
    DROP COLUMN `deskId`,
    DROP COLUMN `deskName`,
    ADD COLUMN `bookingSource` VARCHAR(191) NULL,
    ADD COLUMN `srcDeskCode` VARCHAR(191) NULL,
    ADD COLUMN `srcDeskId` VARCHAR(191) NULL,
    ADD COLUMN `srcDeskName` VARCHAR(191) NULL,
    ADD COLUMN `srcHotelId` VARCHAR(191) NULL,
    ADD COLUMN `srcHotelName` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `tour_bookings_srcDeskCode_idx` ON `tour_bookings`(`srcDeskCode`);

-- AddForeignKey
ALTER TABLE `staff_ledger_entries` ADD CONSTRAINT `staff_ledger_entries_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `airport_desks` ADD CONSTRAINT `airport_desks_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
