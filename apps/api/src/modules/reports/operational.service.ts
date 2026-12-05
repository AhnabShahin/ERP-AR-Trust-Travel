// =====================================================================
// Operational reports — row-level, filterable, exportable reports for the
// Tour and Transfer booking tables. Filtering is done SERVER-SIDE (Prisma
// where clause) so the client only ever receives the already-filtered rows
// and the aggregated totals. The same column definition drives the JSON
// payload, the CSV export and the XLSX workbook so the three stay in sync.
// =====================================================================

import ExcelJS from 'exceljs';
import { prisma } from '../../config/prisma.js';

export type ReportKind = 'tour' | 'transfer';

export interface ReportFilters {
  from?: string; // yyyy-mm-dd (inclusive)
  to?: string; // yyyy-mm-dd (inclusive)
  status?: string;
  currency?: string;
  /** Tour: tourType; Transfer: transferType. */
  type?: string;
  /** Partner / booking source display name (contains match on srcName). */
  partner?: string;
  /** Driver name (contains match). */
  driver?: string;
  /** Free-text search across the kind's searchable text columns. */
  q?: string;
}

/** A single output column: machine key, human header and (optional) xlsx width. */
interface Column {
  key: string;
  header: string;
  width?: number;
}

const round2 = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100;

const pad = (n: number) => String(n).padStart(2, '0');

/** yyyy-mm-dd of a Date, in UTC (bookings are stored as UTC datetimes). */
function dateStr(v: Date | null | undefined): string {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** HH:MM (24h) of a Date in UTC. */
function timeStr(v: Date | null | undefined): string {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Decimal hours -> "2:30" (h:mm); empty for falsy. */
function durationStr(hours: unknown): string {
  const h = Number(hours);
  if (!(h > 0)) return '';
  const whole = Math.floor(h);
  const mins = Math.round((h - whole) * 60);
  return `${whole}:${pad(mins)}`;
}

/** First payment method recorded, falling back to the paymentMethod column. */
function methodOf(row: { paymentMethod?: string | null; payments?: unknown }): string {
  if (Array.isArray(row.payments) && row.payments.length) {
    const methods = (row.payments as Array<{ method?: string }>)
      .map((p) => p?.method)
      .filter((m): m is string => !!m);
    if (methods.length) return [...new Set(methods)].join(', ');
  }
  return row.paymentMethod || '';
}

// ---- Column definitions (shared by table / CSV / XLSX) --------------------

const TOUR_COLUMNS: Column[] = [
  { key: 'date', header: 'Date', width: 12 },
  { key: 'startTime', header: 'Start Time', width: 11 },
  { key: 'endTime', header: 'End Time', width: 11 },
  { key: 'hotel', header: 'Hotel', width: 26 },
  { key: 'reference', header: 'Reference', width: 18 },
  { key: 'customer', header: 'Customer', width: 20 },
  { key: 'pax', header: 'Pax', width: 6 },
  { key: 'tourType', header: 'Tour Type', width: 18 },
  { key: 'duration', header: 'Duration', width: 10 },
  { key: 'driver', header: 'Driver', width: 16 },
  { key: 'fare', header: 'Fare', width: 12 },
  { key: 'currency', header: 'Currency', width: 9 },
  { key: 'paymentMethod', header: 'Payment Method', width: 16 },
  { key: 'source', header: 'Source', width: 16 },
  { key: 'status', header: 'Status', width: 12 },
  { key: 'pnr', header: 'PNR', width: 14 },
];

const TRANSFER_COLUMNS: Column[] = [
  { key: 'date', header: 'Date', width: 12 },
  { key: 'time', header: 'Time', width: 9 },
  { key: 'service', header: 'Service', width: 18 },
  { key: 'flight', header: 'Flight', width: 11 },
  { key: 'hotel', header: 'Hotel / Location', width: 26 },
  { key: 'name', header: 'Name', width: 20 },
  { key: 'number', header: 'Number', width: 16 },
  { key: 'pax', header: 'Pax', width: 6 },
  { key: 'luggage', header: 'Lug', width: 6 },
  { key: 'vehicle', header: 'Vehicle', width: 14 },
  { key: 'partner', header: 'Partner', width: 16 },
  { key: 'driver', header: 'Driver', width: 16 },
  { key: 'refNo', header: 'Ref No', width: 14 },
  { key: 'fare', header: 'Fare', width: 12 },
  { key: 'currency', header: 'Currency', width: 9 },
  { key: 'paymentMethod', header: 'Payment Method', width: 16 },
  { key: 'status', header: 'Status', width: 12 },
  { key: 'pnr', header: 'PNR', width: 14 },
];

export function columnsFor(kind: ReportKind): Column[] {
  return kind === 'tour' ? TOUR_COLUMNS : TRANSFER_COLUMNS;
}

// ---- Query + row mapping --------------------------------------------------

/** Build the Prisma `where` from the filters (server-side filtering). */
function buildWhere(kind: ReportKind, f: ReportFilters): Record<string, unknown> {
  const where: Record<string, unknown> = {};

  // Date range on the service date (startAt).
  if (f.from || f.to) {
    const startAt: Record<string, Date> = {};
    if (f.from) startAt.gte = new Date(`${f.from}T00:00:00.000Z`);
    if (f.to) startAt.lte = new Date(`${f.to}T23:59:59.999Z`);
    where.startAt = startAt;
  }

  if (f.status) where.status = f.status;
  if (f.currency) where.currency = f.currency;
  if (f.partner) where.srcName = { contains: f.partner };
  if (f.driver) where.driverName = { contains: f.driver };
  if (f.type) where[kind === 'tour' ? 'tourType' : 'transferType'] = { contains: f.type };

  if (f.q) {
    const fields =
      kind === 'tour'
        ? ['refName', 'hotelName', 'tourType', 'driverName', 'srcName', 'pnr', 'customerName', 'packageName']
        : ['refNo', 'hotelName', 'transferType', 'driverName', 'srcName', 'flightNo', 'customerName', 'pnr', 'phone', 'pickupLocation', 'dropoffLocation'];
    where.OR = fields.map((field) => ({ [field]: { contains: f.q } }));
  }

  return where;
}

type OutRow = Record<string, string | number>;

function mapTour(b: Record<string, unknown>): OutRow {
  const fare = round2((b.totalAmount as number) || (b.amount as number));
  return {
    date: dateStr(b.startAt as Date),
    startTime: timeStr(b.startAt as Date),
    endTime: timeStr(b.endAt as Date),
    hotel: (b.hotelName as string) || '',
    reference: (b.refName as string) || '',
    customer: (b.customerName as string) || '',
    pax: (b.totalPax as number) || 0,
    tourType: (b.tourType as string) || '',
    duration: durationStr(b.duration),
    driver: (b.driverName as string) || '',
    fare,
    currency: (b.currency as string) || '',
    paymentMethod: methodOf(b),
    source: (b.srcName as string) || (b.source as string) || '',
    status: (b.status as string) || '',
    pnr: (b.pnr as string) || '',
  };
}

function mapTransfer(b: Record<string, unknown>): OutRow {
  const fare = round2((b.totalAmount as number) || (b.amount as number));
  const hotel =
    (b.hotelName as string) ||
    [b.pickupLocation, b.dropoffLocation].filter(Boolean).join(' → ') ||
    '';
  return {
    date: dateStr(b.startAt as Date),
    time: timeStr(b.startAt as Date),
    service: (b.transferType as string) || '',
    flight: (b.flightNo as string) || '',
    hotel,
    name: (b.customerName as string) || '',
    number: (b.phone as string) || '',
    pax: (b.pax as number) || 0,
    luggage: (b.luggage as number) || 0,
    vehicle: (b.vehicleName as string) || '',
    partner: (b.srcName as string) || '',
    driver: (b.driverName as string) || '',
    refNo: (b.refNo as string) || '',
    fare,
    currency: (b.currency as string) || '',
    paymentMethod: methodOf(b),
    status: (b.status as string) || '',
    pnr: (b.pnr as string) || '',
  };
}

export interface ReportResult {
  kind: ReportKind;
  columns: Column[];
  rows: OutRow[];
  totals: {
    count: number;
    fareByCurrency: Array<{ currency: string; amount: number }>;
  };
  filters: ReportFilters;
  generatedAt: string;
}

/** Fetch + filter + map rows (server-side). Shared by all export formats. */
export async function buildReport(kind: ReportKind, f: ReportFilters): Promise<ReportResult> {
  const where = buildWhere(kind, f);
  const rows =
    kind === 'tour'
      ? (await prisma.tourBooking.findMany({ where, orderBy: { startAt: 'desc' } })).map((b) =>
          mapTour(b as unknown as Record<string, unknown>)
        )
      : (await prisma.transferBooking.findMany({ where, orderBy: { startAt: 'desc' } })).map((b) =>
          mapTransfer(b as unknown as Record<string, unknown>)
        );

  // Totals: fare summed per currency (the report mixes currencies).
  const byCur = new Map<string, number>();
  for (const r of rows) {
    const cur = String(r.currency || '—');
    byCur.set(cur, round2((byCur.get(cur) || 0) + Number(r.fare || 0)));
  }

  return {
    kind,
    columns: columnsFor(kind),
    rows,
    totals: {
      count: rows.length,
      fareByCurrency: [...byCur.entries()].map(([currency, amount]) => ({ currency, amount })),
    },
    filters: f,
    generatedAt: new Date().toISOString(),
  };
}

// ---- Exports --------------------------------------------------------------

const TITLE: Record<ReportKind, string> = {
  tour: 'Tour Bookings Report',
  transfer: 'Transfer Bookings Report',
};

/** CSV (UTF-8 with BOM so Excel renders Arabic correctly). */
export function toCsv(result: ReportResult): string {
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [];
  lines.push(result.columns.map((c) => esc(c.header)).join(','));
  for (const row of result.rows) {
    lines.push(result.columns.map((c) => esc(row[c.key])).join(','));
  }
  // Totals footer.
  lines.push('');
  lines.push(`Total records,${result.totals.count}`);
  for (const t of result.totals.fareByCurrency) {
    lines.push(`Total fare (${t.currency}),${t.amount}`);
  }
  return `﻿${lines.join('\r\n')}`;
}

/** Real .xlsx workbook (streamed as a Buffer). Handles Arabic/Unicode. */
export async function toXlsx(result: ReportResult): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AR Trust Travel ERP';
  wb.created = new Date();
  const ws = wb.addWorksheet(TITLE[result.kind], {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  const colCount = result.columns.length;
  const lastCol = ws.getColumn(colCount).letter;

  // Title row.
  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = TITLE[result.kind];
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF0F766E' } };
  titleCell.alignment = { vertical: 'middle' };
  ws.getRow(1).height = 22;

  // Sub-title: filters + generated time.
  const f = result.filters;
  const range = f.from || f.to ? `${f.from || '…'} → ${f.to || '…'}` : 'All dates';
  const bits = [`Range: ${range}`];
  if (f.status) bits.push(`Status: ${f.status}`);
  if (f.currency) bits.push(`Currency: ${f.currency}`);
  if (f.type) bits.push(`Type: ${f.type}`);
  if (f.partner) bits.push(`Partner: ${f.partner}`);
  if (f.driver) bits.push(`Driver: ${f.driver}`);
  if (f.q) bits.push(`Search: ${f.q}`);
  bits.push(`Records: ${result.totals.count}`);
  ws.mergeCells(2, 1, 2, colCount);
  const subCell = ws.getCell(2, 1);
  subCell.value = bits.join('   ·   ');
  subCell.font = { size: 9, color: { argb: 'FF64748B' } };

  // Header row (row 3).
  const headerRow = ws.getRow(3);
  result.columns.forEach((c, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } } };
    ws.getColumn(i + 1).width = c.width ?? 14;
  });
  headerRow.height = 18;

  // Data rows.
  for (const row of result.rows) {
    const values = result.columns.map((c) => {
      const v = row[c.key];
      return v === '' || v === undefined ? null : v;
    });
    const r = ws.addRow(values);
    r.font = { size: 10 };
    // Right-align numeric money / counts.
    result.columns.forEach((c, i) => {
      if (['fare', 'pax', 'luggage'].includes(c.key)) {
        r.getCell(i + 1).alignment = { horizontal: 'right' };
        if (c.key === 'fare') r.getCell(i + 1).numFmt = '#,##0.00';
      }
    });
  }

  // Totals row.
  const totalText = result.totals.fareByCurrency
    .map((t) => `${t.currency} ${t.amount.toLocaleString()}`)
    .join('  |  ');
  const totalRow = ws.addRow([]);
  const tc = totalRow.getCell(1);
  ws.mergeCells(totalRow.number, 1, totalRow.number, colCount);
  tc.value = `Total records: ${result.totals.count}      Total fare: ${totalText || '—'}`;
  tc.font = { bold: true, size: 10, color: { argb: 'FF0F766E' } };

  // Auto-filter over the header + data.
  ws.autoFilter = { from: 'A3', to: `${lastCol}${3 + result.rows.length}` };

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

/** Safe file-name stem for a download, e.g. ar-trust-tour-report-2026-12-06. */
export function fileStem(kind: ReportKind): string {
  return `ar-trust-${kind}-report-${new Date().toISOString().slice(0, 10)}`;
}
