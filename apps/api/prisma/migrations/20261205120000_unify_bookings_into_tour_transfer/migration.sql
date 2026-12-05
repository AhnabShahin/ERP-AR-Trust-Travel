-- Consolidate all bookings into tour_bookings + transfer_bookings.
-- Extend both tables with the operational / unified-booking columns that
-- previously lived only on the `bookings` table, plus the Service-vs-Package
-- classifier (`serviceKind`) and the catalogue link (`packageId`).

-- ---- tour_bookings ---------------------------------------------------------
ALTER TABLE `tour_bookings`
  ADD COLUMN `serviceKind` VARCHAR(191) NULL DEFAULT 'Tour Service',
  ADD COLUMN `packageId` VARCHAR(191) NULL,
  ADD COLUMN `packageName` VARCHAR(191) NULL,
  ADD COLUMN `pnr` VARCHAR(191) NULL,
  ADD COLUMN `passengerPhone` VARCHAR(191) NULL,
  ADD COLUMN `passengerEmail` VARCHAR(191) NULL,
  ADD COLUMN `nationality` VARCHAR(191) NULL,
  ADD COLUMN `flightNumber` VARCHAR(191) NULL,
  ADD COLUMN `paymentMethod` VARCHAR(191) NULL,
  ADD COLUMN `qrStatus` VARCHAR(191) NULL DEFAULT 'pending',
  ADD COLUMN `qrCodeUrl` TEXT NULL,
  ADD COLUMN `voucherSent` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `vehicleId` VARCHAR(191) NULL,
  ADD COLUMN `vehicleName` VARCHAR(191) NULL,
  ADD COLUMN `vehiclePlate` VARCHAR(191) NULL,
  ADD COLUMN `guideId` VARCHAR(191) NULL,
  ADD COLUMN `guideName` VARCHAR(191) NULL,
  ADD COLUMN `source` VARCHAR(191) NULL DEFAULT 'Agent Desk',
  ADD COLUMN `leadType` VARCHAR(191) NULL,
  ADD COLUMN `deskId` VARCHAR(191) NULL,
  ADD COLUMN `deskCode` VARCHAR(191) NULL,
  ADD COLUMN `invoiceId` VARCHAR(191) NULL;

CREATE UNIQUE INDEX `tour_bookings_pnr_key` ON `tour_bookings`(`pnr`);
CREATE INDEX `tour_bookings_source_idx` ON `tour_bookings`(`source`);
CREATE INDEX `tour_bookings_qrStatus_idx` ON `tour_bookings`(`qrStatus`);

-- ---- transfer_bookings -----------------------------------------------------
ALTER TABLE `transfer_bookings`
  ADD COLUMN `serviceKind` VARCHAR(191) NULL DEFAULT 'Transfer Service',
  ADD COLUMN `pnr` VARCHAR(191) NULL,
  ADD COLUMN `passengerEmail` VARCHAR(191) NULL,
  ADD COLUMN `nationality` VARCHAR(191) NULL,
  ADD COLUMN `paymentMethod` VARCHAR(191) NULL,
  ADD COLUMN `qrStatus` VARCHAR(191) NULL DEFAULT 'pending',
  ADD COLUMN `qrCodeUrl` TEXT NULL,
  ADD COLUMN `voucherSent` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `guideId` VARCHAR(191) NULL,
  ADD COLUMN `guideName` VARCHAR(191) NULL,
  ADD COLUMN `vehiclePlate` VARCHAR(191) NULL,
  ADD COLUMN `source` VARCHAR(191) NULL DEFAULT 'Agent Desk',
  ADD COLUMN `leadType` VARCHAR(191) NULL DEFAULT 'fleet',
  ADD COLUMN `deskId` VARCHAR(191) NULL,
  ADD COLUMN `deskCode` VARCHAR(191) NULL,
  ADD COLUMN `invoiceId` VARCHAR(191) NULL;

CREATE UNIQUE INDEX `transfer_bookings_pnr_key` ON `transfer_bookings`(`pnr`);
CREATE INDEX `transfer_bookings_source_idx` ON `transfer_bookings`(`source`);
CREATE INDEX `transfer_bookings_qrStatus_idx` ON `transfer_bookings`(`qrStatus`);
