/*
  Warnings:

  - You are about to drop the column `srcDeskCode` on the `tour_bookings` table. All the data in the column will be lost.
  - You are about to drop the column `srcDeskId` on the `tour_bookings` table. All the data in the column will be lost.
  - You are about to drop the column `srcDeskName` on the `tour_bookings` table. All the data in the column will be lost.
  - You are about to drop the column `srcHotelId` on the `tour_bookings` table. All the data in the column will be lost.
  - You are about to drop the column `srcHotelName` on the `tour_bookings` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX `airport_desks_locationId_fkey` ON `airport_desks`;

-- DropIndex
DROP INDEX `tour_bookings_srcDeskCode_idx` ON `tour_bookings`;

-- AlterTable
ALTER TABLE `tour_bookings` DROP COLUMN `srcDeskCode`,
    DROP COLUMN `srcDeskId`,
    DROP COLUMN `srcDeskName`,
    DROP COLUMN `srcHotelId`,
    DROP COLUMN `srcHotelName`,
    ADD COLUMN `srcId` VARCHAR(191) NULL,
    ADD COLUMN `srcName` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `tour_bookings_bookingSource_idx` ON `tour_bookings`(`bookingSource`);

-- AddForeignKey
ALTER TABLE `staff_ledger_entries` ADD CONSTRAINT `staff_ledger_entries_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `airport_desks` ADD CONSTRAINT `airport_desks_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
