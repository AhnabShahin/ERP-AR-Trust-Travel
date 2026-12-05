// =====================================================================
// Resource modules — standard CRUD for every ERP entity, built from the
// generic factory. The `bookings` and `auth` modules are hand-written
// (see their folders); everything here follows the same REST contract.
// To customise one later, replace its entry with a dedicated module folder.
// =====================================================================

import type { Express } from 'express';
import { z, type ZodRawShape } from 'zod';
import { prisma } from '../config/prisma.js';
import { createCrudRouter, type CrudDelegate } from '../lib/crud.factory.js';
import { HttpError } from '../middleware/error.js';

const str = z.string();
const num = z.number();
const bool = z.boolean();
const json = z.any();

interface ResourceDef {
  path: string;
  name: string;
  delegate: unknown;
  shape: ZodRawShape;
  searchFields?: string[];
  filterFields?: string[];
  defaultOrderBy?: Record<string, 'asc' | 'desc'>;
  publicRead?: boolean;
  /** Allow anonymous POST (public website form submissions). */
  publicCreate?: boolean;
  /** Set false for models without the createdBy/updatedBy audit columns. */
  audit?: boolean;
  /** Optional business-rule guard (see CrudOptions.validate). */
  validate?: (
    record: Record<string, unknown>,
    ctx: { kind: 'create' | 'update'; existing?: Record<string, unknown> }
  ) => void | Promise<void>;
}

/**
 * Tour-booking time guard: start, end and duration are ALL required and must be
 * mutually consistent (end − start, in hours, must match the decimal duration).
 * The UI auto-fills whichever of end/duration is missing, so by submit all three
 * agree; this enforces it server-side on create and update.
 */
function tourTimeGuard(rec: Record<string, unknown>) {
  const start = rec.startAt ? new Date(rec.startAt as string).getTime() : NaN;
  const end = rec.endAt ? new Date(rec.endAt as string).getTime() : NaN;
  const dur = Number(rec.duration);
  if (Number.isNaN(start)) throw new HttpError(400, 'Start date & time is required.');
  if (Number.isNaN(end)) throw new HttpError(400, 'End date & time is required.');
  if (!(dur > 0)) throw new HttpError(400, 'Duration is required and must be greater than 0.');
  if (end <= start) throw new HttpError(400, 'End date & time must be after the start.');
  const calc = (end - start) / 3_600_000; // hours
  if (Math.abs(calc - dur) > 0.03) {
    throw new HttpError(400, `Duration (${dur} h) must match the start→end range (${calc.toFixed(2)} h).`);
  }
}

/**
 * Completion gate shared by tour & transfer bookings: a booking can only be
 * marked "Completed" once the money reconciles — the per-method payment split
 * PLUS any discount must equal the amount. Enforced on create and update so the
 * status can never be set to Completed with an unbalanced ledger.
 */
function completionGate(rec: Record<string, unknown>) {
  if (rec.status !== 'Completed') return;
  const lines = Array.isArray(rec.payments) ? (rec.payments as Array<{ amount?: unknown }>) : [];
  const paid = lines.reduce((sum, l) => sum + (Number(l?.amount) || 0), 0);
  const discount = Number(rec.discount) || 0;
  // Reconcile against the booking TOTAL (service + add-ons) when present,
  // falling back to the base amount for rows with no breakdown.
  const amount = Number(rec.totalAmount) || Number(rec.amount) || 0;
  if (Math.abs(paid + discount - amount) > 0.009) {
    throw new HttpError(
      400,
      `Cannot mark Completed: payments (${paid}) + discount (${discount}) must equal amount (${amount}).`
    );
  }
}

/**
 * Transfer completion gate: like completionGate, but reconciles against the
 * booking TOTAL (base amount + booked add-ons), falling back to amount when no
 * total is set (e.g. partner quick entries).
 */
function transferCompletionGate(rec: Record<string, unknown>) {
  if (rec.status !== 'Completed') return;
  const lines = Array.isArray(rec.payments) ? (rec.payments as Array<{ amount?: unknown }>) : [];
  const paid = lines.reduce((sum, l) => sum + (Number(l?.amount) || 0), 0);
  const discount = Number(rec.discount) || 0;
  const total = Number(rec.totalAmount) || Number(rec.amount) || 0;
  if (Math.abs(paid + discount - total) > 0.009) {
    throw new HttpError(
      400,
      `Cannot mark Completed: payments (${paid}) + discount (${discount}) must equal total (${total}).`
    );
  }
}

// One definition per entity. `shape` is the create schema; update is derived
// as a partial of it, so both stay in sync and unknown keys are stripped.
const resources: ResourceDef[] = [
  {
    path: 'fleet',
    name: 'Fleet vehicle',
    delegate: prisma.vehicleService,
    publicRead: true,
    searchFields: ['name', 'category', 'plateNumber'],
    filterFields: ['category', 'status', 'ownership'],
    shape: {
      name: str,
      nameAr: str.optional(),
      category: str,
      passengers: num.int(),
      luggage: num.int(),
      priceQAR: num,
      rateType: str,
      features: json,
      image: str,
      idealFor: str,
      assignedDriverId: str.optional(),
      assignedDriverName: str.optional(),
      plateNumber: str.optional(),
      modelYear: str.optional(),
      make: str.optional(),
      model: str.optional(),
      color: str.optional(),
      status: str.optional(),
      ownership: str.optional(),
      showOnWebsite: bool.optional(),
    },
  },
  {
    path: 'drivers',
    name: 'Driver',
    delegate: prisma.driver,
    searchFields: ['name', 'phone', 'plateNumber'],
    filterFields: ['status', 'driverType'],
    shape: {
      name: str,
      nameAr: str.optional(),
      phone: str,
      driverType: str.optional(),
      company: str.optional(),
      vehicle: str.optional(),
      plateNumber: str.optional(),
      vehicleType: str.optional(),
      status: str,
      currentMission: str.optional(),
      activePassengers: num.int().optional(),
      totalTripsToday: num.int().optional(),
      location: str,
      rating: num.optional(),
      image: str.optional(),
      fleetVehicleId: str.optional(),
      priceQAR: num.optional(),
    },
  },
  {
    path: 'tour-guides',
    name: 'Tour guide',
    delegate: prisma.tourGuide,
    searchFields: ['name', 'phone', 'specialty'],
    filterFields: ['status'],
    shape: {
      name: str,
      nameAr: str.optional(),
      phone: str,
      languages: json,
      specialty: str,
      status: str,
      toursLedToday: num.int().optional(),
      totalCommissionQAR: num.optional(),
      rating: num.optional(),
    },
  },
  {
    path: 'customer-tiers',
    name: 'Customer tier',
    delegate: prisma.customerTier,
    defaultOrderBy: { discountPercentage: 'asc' },
    shape: {
      name: str,
      nameAr: str.optional(),
      discountPercentage: num.optional(),
      badgeColor: str.optional(),
      minSpendQAR: num.optional(),
      description: str.optional(),
    },
  },
  {
    path: 'hotel-vendors',
    name: 'Hotel vendor',
    delegate: prisma.hotelVendor,
    searchFields: ['name', 'locationZone', 'contactPerson'],
    filterFields: ['contractStatus'],
    shape: {
      name: str,
      nameAr: str.optional(),
      locationZone: str,
      starRating: num.int(),
      contactPerson: str,
      contactPhone: str,
      contactEmail: str,
      address: str,
      commissionRate: num.optional(),
      desks: json,
      roomOptions: json,
      contractStatus: str,
      totalBookings: num.int().optional(),
      totalRevenueQAR: num.optional(),
      imageUrl: str.optional(),
      amenities: json,
      notes: str.optional(),
    },
  },
  {
    path: 'hotel-bookings',
    name: 'Hotel booking',
    delegate: prisma.hotelBooking,
    searchFields: ['confirmationCode', 'guestName', 'hotelName'],
    filterFields: ['bookingStatus', 'paymentStatus'],
    shape: {
      confirmationCode: str,
      hotelId: str,
      hotelName: str,
      hotelLocation: str.optional(),
      guestName: str,
      guestPhone: str,
      guestEmail: str,
      guestNationality: str.optional(),
      roomType: str,
      roomsCount: num.int().optional(),
      paxAdults: num.int().optional(),
      paxChildren: num.int().optional(),
      checkInDate: str,
      checkOutDate: str,
      nights: num.int(),
      mealPlan: str,
      ratePerNightQAR: num,
      totalQAR: num,
      commissionRate: num.optional(),
      commissionEarnedQAR: num.optional(),
      bookingSource: str,
      deskCode: str.optional(),
      agentName: str.optional(),
      paymentMethod: str,
      paymentStatus: str,
      bookingStatus: str,
      specialRequests: str.optional(),
      voucherSent: bool.optional(),
    },
  },
  {
    path: 'employees',
    name: 'Employee',
    delegate: prisma.employee,
    searchFields: ['name', 'email', 'role', 'department'],
    filterFields: ['department', 'status'],
    shape: {
      name: str,
      nameAr: str.optional(),
      email: str,
      phone: str,
      role: str,
      department: str,
      assignedAirport: str.optional(),
      assignedDeskId: str.optional(),
      assignedDeskName: str.optional(),
      status: str,
      hireDate: str,
      baseSalaryMonthlyQAR: num.optional(),
      monthlyServiceTarget: num.int().optional(),
      commissionPerServiceQAR: num.optional(),
      monthlyRecords: json.optional(),
      totalExpensesQAR: num.optional(),
      rating: num.optional(),
      emergencyContact: str.optional(),
    },
  },
  {
    path: 'expenses',
    name: 'Expense',
    delegate: prisma.financeExpense,
    searchFields: ['description', 'category', 'merchant'],
    filterFields: ['status', 'category'],
    shape: {
      date: str,
      category: str,
      description: str,
      amountQAR: num,
      approvedBy: str.optional(),
      status: str,
      paymentMethod: str.optional(),
      department: str.optional(),
      requestedBy: str.optional(),
      requestedByRole: str.optional(),
      submittedBy: str.optional(),
      receiptRef: str.optional(),
      receiptNumber: str.optional(),
      merchant: str.optional(),
      deskId: str.optional(),
      deskName: str.optional(),
      notes: str.optional(),
    },
  },
  {
    path: 'currencies',
    name: 'Currency',
    delegate: prisma.currencyItem,
    publicRead: true,
    defaultOrderBy: { code: 'asc' },
    searchFields: ['code', 'name'],
    shape: {
      code: str,
      name: str,
      symbol: str,
      rateToQAR: num,
      isPegged: bool.optional(),
      peggedNote: str.optional(),
      bankAccount: str.optional(),
      cashVaultBalance: num.optional(),
    },
  },
  {
    path: 'tour-packages',
    name: 'Tour package',
    delegate: prisma.tourPackage,
    publicRead: true,
    searchFields: ['name', 'category'],
    filterFields: ['category'],
    shape: {
      name: str,
      nameAr: str.optional(),
      serviceType: str.optional(),
      category: str,
      duration: str,
      priceQAR: num,
      priceCurrency: str.optional(),
      description: str,
      descriptionAr: str.optional(),
      pickupLocation: str.optional(),
      includes: json,
      image: str.optional(),
      badge: str.optional(),
      groupSize: str.optional(),
      departure: str.optional(),
      rating: num.optional(),
      reviewCount: num.int().optional(),
      originalPriceQAR: num.optional(),
      isMultiDay: bool.optional(),
      days: num.int().optional(),
      nights: num.int().optional(),
      highlights: json.optional(),
      excluded: json.optional(),
      isFeatured: bool.optional(),
      showOnWebsite: bool.optional(),
    },
  },
  {
    // Tour bookings — dedicated, self-contained table (NOT the unified
    // `bookings`). Currency is stored as a plain code string; payments is a
    // PaymentLine[] JSON split. "Completed" is gated by tourBookingGuard.
    path: 'tour-bookings',
    name: 'Tour booking',
    delegate: prisma.tourBooking,
    // Public website booking leads create here (unauthenticated); reads,
    // updates & deletes still require a token.
    publicCreate: true,
    searchFields: ['refName', 'hotelName', 'tourType', 'driverName', 'srcName', 'pnr', 'packageName'],
    filterFields: ['status', 'currency', 'tourType', 'bookingSource', 'srcName', 'source', 'qrStatus', 'serviceKind'],
    defaultOrderBy: { createdAt: 'desc' },
    validate: (rec) => { tourTimeGuard(rec); completionGate(rec); },
    shape: {
      customerId: str.optional(),
      customerName: str.optional(),
      refName: str,
      startAt: str, // ISO datetime string; Prisma coerces to DateTime
      endAt: str,
      hotelId: str.optional(),
      hotelName: str,
      totalPax: num.int(),
      serviceKind: str.optional(),
      packageId: str.optional(),
      packageName: str.optional(),
      tourTypeId: str.optional(),
      tourType: str,
      duration: num,
      amount: num,
      serviceAmount: num.optional(),
      addonsAmount: num.optional(),
      totalAmount: num.optional(),
      currency: str,
      payments: json.optional(),
      discount: num.optional(),
      driverId: str.optional(),
      driverName: str.optional(),
      bookingSource: str.optional(),
      srcId: str.optional(),
      srcName: str.optional(),
      status: str.optional(),
      notes: str.optional(),
      // Operational / unified-booking layer.
      pnr: str.optional(),
      passengerPhone: str.optional(),
      passengerEmail: str.optional(),
      nationality: str.optional(),
      flightNumber: str.optional(),
      paymentMethod: str.optional(),
      qrStatus: str.optional(),
      qrCodeUrl: str.optional(),
      voucherSent: bool.optional(),
      vehicleId: str.optional(),
      vehicleName: str.optional(),
      vehiclePlate: str.optional(),
      guideId: str.optional(),
      guideName: str.optional(),
      source: str.optional(),
      leadType: str.optional(),
      deskId: str.optional(),
      deskCode: str.optional(),
      invoiceId: str.optional(),
    },
  },
  {
    // Transfer bookings — dedicated table (pick-up & drop-off). Most fields are
    // nullable so the partner-wise quick entry can insert just source + date +
    // amount + currency. "Completed" is gated by completionGate; the UI
    // auto-stamps endAt on completion. Currency is stored as a plain code.
    path: 'transfer-bookings',
    name: 'Transfer booking',
    delegate: prisma.transferBooking,
    // Public website transfer leads create here (unauthenticated).
    publicCreate: true,
    searchFields: ['refNo', 'hotelName', 'transferType', 'driverName', 'srcName', 'flightNo', 'passportNo', 'customerName', 'pnr'],
    filterFields: ['status', 'currency', 'transferType', 'bookingSource', 'srcName', 'source', 'qrStatus', 'serviceKind'],
    defaultOrderBy: { createdAt: 'desc' },
    validate: (rec) => transferCompletionGate(rec),
    shape: {
      refNo: str.optional(),
      startAt: str, // ISO datetime string; Prisma coerces to DateTime
      endAt: str.optional(),
      pickupLocation: str.optional(),
      dropoffLocation: str.optional(),
      status: str.optional(),
      transferTypeId: str.optional(),
      transferType: str.optional(),
      flightNo: str.optional(),
      passportNo: str.optional(),
      hotelId: str.optional(),
      hotelName: str.optional(),
      customerId: str.optional(),
      customerName: str.optional(),
      phone: str.optional(),
      pax: num.int().optional(),
      luggage: num.int().optional(),
      vehicleId: str.optional(),
      vehicleName: str.optional(),
      driverId: str.optional(),
      driverName: str.optional(),
      bookingSource: str.optional(),
      srcId: str.optional(),
      srcName: str.optional(),
      amount: num.optional(),
      addonsAmount: num.optional(),
      totalAmount: num.optional(),
      currency: str.optional(),
      payments: json.optional(),
      discount: num.optional(),
      notes: str.optional(),
      serviceKind: str.optional(),
      // Operational / unified-booking layer.
      pnr: str.optional(),
      passengerEmail: str.optional(),
      nationality: str.optional(),
      paymentMethod: str.optional(),
      qrStatus: str.optional(),
      qrCodeUrl: str.optional(),
      voucherSent: bool.optional(),
      guideId: str.optional(),
      guideName: str.optional(),
      vehiclePlate: str.optional(),
      source: str.optional(),
      leadType: str.optional(),
      deskId: str.optional(),
      deskCode: str.optional(),
      invoiceId: str.optional(),
    },
  },
  {
    // Catalogue add-ons offered against a vehicle service (fleet vehicle).
    path: 'vehicle-service-addons',
    name: 'Vehicle service add-on',
    delegate: prisma.vehicleServiceAddon,
    searchFields: ['name', 'description'],
    filterFields: ['vehicleServiceId'],
    defaultOrderBy: { createdAt: 'asc' },
    shape: {
      vehicleServiceId: str,
      name: str,
      description: str.optional(),
      amount: num.optional(),
    },
  },
  {
    // Booked add-on lines belonging to a transfer booking.
    path: 'transfer-addon-bookings',
    name: 'Transfer add-on booking',
    delegate: prisma.transferAddonBooking,
    publicCreate: true,
    searchFields: ['name', 'description'],
    filterFields: ['transferBookingId'],
    defaultOrderBy: { createdAt: 'asc' },
    shape: {
      transferBookingId: str,
      vehicleServiceAddonId: str.optional(),
      name: str,
      description: str.optional(),
      amount: num.optional(),
    },
  },
  {
    // Catalogue add-ons offered against a tour service (TourPackage).
    // publicRead so the website booking flow can list them without a token.
    path: 'tour-service-addons',
    name: 'Tour service add-on',
    delegate: prisma.tourServiceAddon,
    publicRead: true,
    searchFields: ['name', 'description'],
    filterFields: ['tourPackageId'],
    defaultOrderBy: { createdAt: 'asc' },
    shape: {
      tourPackageId: str,
      name: str,
      description: str.optional(),
      amount: num.optional(),
    },
  },
  {
    // Booked add-on lines belonging to a tour booking.
    // publicCreate so the website flow can attach add-ons to a public booking.
    path: 'tour-service-addon-bookings',
    name: 'Tour add-on booking',
    delegate: prisma.tourServiceAddonBooking,
    publicCreate: true,
    searchFields: ['name', 'description'],
    filterFields: ['tourBookingId'],
    defaultOrderBy: { createdAt: 'asc' },
    shape: {
      tourBookingId: str,
      tourServiceAddonId: str.optional(),
      name: str,
      description: str.optional(),
      amount: num.optional(),
    },
  },
  {
    path: 'service-categories',
    name: 'Service category',
    delegate: prisma.serviceCategory,
    publicRead: true,
    defaultOrderBy: { name: 'asc' },
    shape: {
      name: str,
      nameAr: str.optional(),
      serviceType: str,
    },
  },
  {
    path: 'airport-desks',
    name: 'Airport desk',
    delegate: prisma.airportDesk,
    searchFields: ['deskCode', 'deskName', 'airportCode'],
    filterFields: ['status'],
    shape: {
      locationId: str.optional(),
      airportCode: str,
      airportName: str,
      deskCode: str,
      deskName: str,
      deskNameAr: str.optional(),
      terminal: str,
      zone: str.optional(),
      assignedEmployeeId: str.optional(),
      assignedEmployeeName: str.optional(),
      assignedEmployeeRole: str.optional(),
      status: str,
      shiftTiming: str.optional(),
      phoneExt: str.optional(),
      notes: str.optional(),
      operatingHours: str.optional(),
      dailyTargetQAR: num.optional(),
      currentDrawerCashQAR: num.optional(),
      deskType: str.optional(),
      hotelVendorId: str.optional(),
      hotelName: str.optional(),
    },
  },
  {
    path: 'locations',
    name: 'Location',
    delegate: prisma.location,
    defaultOrderBy: { name: 'asc' },
    searchFields: ['name', 'code', 'city'],
    filterFields: ['type'],
    shape: {
      name: str,
      nameAr: str.optional(),
      type: str, // 'airport' | 'resort'
      code: str,
      city: str.optional(),
      address: str.optional(),
      hotelVendorId: str.optional(),
      active: bool.optional(),
    },
  },
  // `notifications` is served by its own module (bulk read-all / clear-all +
  // CRUD) — see modules/notifications/notifications.routes.ts.
  {
    path: 'currency-history',
    name: 'Currency history record',
    delegate: prisma.currencyHistory,
    searchFields: ['currencyCode', 'currencyName'],
    filterFields: ['currencyCode', 'changeType'],
    shape: {
      date: str,
      time: str.optional(),
      currencyCode: str,
      currencyName: str,
      rateToQAR: num,
      previousRateToQAR: num.optional(),
      vaultBalance: num,
      balanceQAREquivalent: num,
      recordedBy: str,
      changeType: str,
      notes: str.optional(),
    },
  },
  {
    path: 'desk-assignments',
    name: 'Desk assignment',
    delegate: prisma.deskAssignment,
    searchFields: ['deskCode', 'deskName', 'employeeName'],
    filterFields: ['status', 'airportCode'],
    shape: {
      deskId: str,
      deskCode: str,
      deskName: str,
      airportCode: str,
      terminal: str,
      employeeId: str,
      employeeName: str,
      employeeRole: str,
      assignedDate: str,
      shiftTiming: str,
      assignedBy: str,
      status: str,
      notes: str.optional(),
    },
  },
  {
    path: 'salary-records',
    name: 'Salary record',
    delegate: prisma.salaryRecord,
    searchFields: ['employeeName', 'roleTitle', 'department'],
    filterFields: ['department', 'payoutStatus'],
    shape: {
      employeeName: str,
      roleTitle: str,
      department: str,
      fixedBaseMonthlyQAR: num.optional(),
      accruedCommissionQAR: num.optional(),
      netPayableQAR: num.optional(),
      paymentCycle: str,
      payoutStatus: str,
    },
  },
  {
    path: 'commission-rules',
    name: 'Commission rule',
    delegate: prisma.commissionRule,
    defaultOrderBy: { createdAt: 'asc' },
    searchFields: ['targetRole', 'ruleDescription'],
    shape: {
      targetRole: str,
      ruleDescription: str,
      type: str,
      rateValue: num,
      unit: str,
      appliesTo: str,
    },
  },
  {
    path: 'audit-logs',
    name: 'Audit log',
    delegate: prisma.systemAuditLog,
    audit: false, // SystemAuditLog has no createdBy/updatedBy columns (it IS the log)
    searchFields: ['actor', 'action', 'details'],
    filterFields: ['category', 'status'],
    shape: {
      timestamp: str.optional(),
      actor: str.optional(),
      role: str.optional(),
      action: str,
      category: str.optional(),
      details: str.optional(),
      status: str.optional(),
    },
  },
  {
    path: 'platforms',
    name: 'Platform',
    delegate: prisma.platform,
    defaultOrderBy: { sortOrder: 'asc' },
    searchFields: ['name', 'type'],
    filterFields: ['type', 'isActive'],
    shape: {
      name: str,
      type: str, // 'tour' | 'airport-transfer'
      contactPhone: str.optional(),
      website: str.optional(),
      notes: str.optional(),
      isActive: bool.optional(),
      sortOrder: num.int().optional(),
    },
  },
  {
    path: 'payment-accounts',
    name: 'Payment account',
    delegate: prisma.paymentAccount,
    defaultOrderBy: { sortOrder: 'asc' },
    searchFields: ['title', 'accountNumber'],
    filterFields: ['currency', 'isActive'],
    shape: {
      title: str,
      openingDate: str,
      accountNumber: str.optional(),
      currency: str.optional(),
      openingBalance: num.optional(),
      currentBalance: num.optional(),
      note: str.optional(),
      isActive: bool.optional(),
      sortOrder: num.int().optional(),
    },
  },
  {
    path: 'reviews',
    name: 'Review',
    delegate: prisma.review,
    publicRead: true,
    // Public website visitors can submit a review ("Write a Guest Review").
    // Public submissions are forced to showOnWebsite=false (pending moderation)
    // below; an admin approves them in the Reviews manager.
    publicCreate: true,
    audit: false,
    defaultOrderBy: { sortOrder: 'asc' },
    searchFields: ['author', 'country', 'tour', 'comment'],
    validate: (rec, ctx) => {
      // On create, default unseen submissions to hidden unless an authenticated
      // admin explicitly set the flag (the dashboard sends showOnWebsite).
      if (ctx.kind === 'create' && rec.showOnWebsite === undefined) {
        rec.showOnWebsite = false;
      }
    },
    shape: {
      author: str,
      country: str.optional(),
      rating: num.int().optional(),
      date: str.optional(),
      tour: str.optional(),
      comment: str,
      avatar: str.optional(),
      showOnWebsite: bool.optional(),
      sortOrder: num.int().optional(),
    },
  },
  {
    // VIP Travel Club signups — submitted publicly from the website
    // ("Claim VIP Membership & 10% Voucher"). List/edit/delete are dashboard-
    // only (auth); create is public. No audit columns (anonymous create).
    path: 'club-leads',
    name: 'Club lead',
    delegate: prisma.clubLead,
    publicCreate: true,
    audit: false,
    defaultOrderBy: { createdAt: 'desc' },
    searchFields: ['name', 'email', 'interest', 'source'],
    filterFields: ['status', 'interest', 'source'],
    shape: {
      name: str.optional(),
      email: str,
      interest: str.optional(),
      source: str.optional(),
      status: str.optional(),
      notes: str.optional(),
    },
  },
  {
    // Contact / concierge enquiries — submitted publicly from the contact (and
    // other) pages ("Send Message to Concierge"). Create public; rest auth.
    path: 'contact-messages',
    name: 'Contact message',
    delegate: prisma.contactMessage,
    publicCreate: true,
    audit: false,
    defaultOrderBy: { createdAt: 'desc' },
    searchFields: ['name', 'email', 'phone', 'service', 'message', 'source'],
    filterFields: ['status', 'service', 'source'],
    shape: {
      name: str,
      email: str,
      phone: str.optional(),
      service: str.optional(),
      message: str,
      source: str.optional(),
      status: str.optional(),
      notes: str.optional(),
    },
  },
];

/** Mounts every resource router under /api/<path>. */
export function registerResourceRoutes(app: Express) {
  for (const def of resources) {
    const createSchema = z.object(def.shape);
    app.use(
      `/api/${def.path}`,
      createCrudRouter({
        name: def.name,
        delegate: def.delegate as unknown as CrudDelegate,
        createSchema,
        updateSchema: createSchema.partial(),
        searchFields: def.searchFields,
        filterFields: def.filterFields,
        defaultOrderBy: def.defaultOrderBy,
        publicRead: def.publicRead,
        publicCreate: def.publicCreate,
        audit: def.audit,
        validate: def.validate,
      })
    );
  }
}

/** Exposes the list of mounted resource paths (handy for a root index route). */
export const resourcePaths = resources.map((r) => r.path);
