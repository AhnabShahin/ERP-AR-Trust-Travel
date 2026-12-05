'use client';

// =====================================================================
// Tour Booking — a dedicated, self-contained booking console backed by the
// `/api/tour-bookings` resource (its OWN table `tour_bookings`, separate from
// the unified bookings engine). List + filters + pagination live on the main
// screen; Add / Edit opens a FULL-PAGE form (not a modal).
//
// Dropdowns (hotel, tour type, driver, currency, desk) are loaded here and
// support inline "+ Add new": a name-only create that posts to the relevant
// resource and auto-selects the new row immediately. Currency is stored as a
// plain code string on the booking (no FK). "Completed" is gated — payments +
// discount must equal the amount (enforced here AND on the server).
// =====================================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin, Plus, Pencil, Trash2, Save, Loader2, X, Search, ArrowLeft,
  Check, Hotel as HotelIcon, Car, Tag, Wallet, Building2, AlertTriangle, UserRound, Share2, ReceiptText,
} from 'lucide-react';
import { api } from '../../../lib/api';
import { useRealtimeRefresh } from '../../../lib/realtime';
import { useApp } from '../../context/AppContext';
import { getServiceTypeForCategory } from '../../config/appDefaults';
import {
  TOUR_BOOKING_STATUSES,
  type TourBooking,
  type TourBookingStatus,
  type TourPaymentLine,
  type TourServiceAddon,
} from '../../types';

// Fixed payment methods (mirrors the unified Booking paymentMethod union).
const PAYMENT_METHODS = ['Cash', 'POS Card', 'Payment Link', 'Prepaid OTA', 'Website Online Gateway'] as const;

// Auto-generate an invoice for a freshly created booking row and link it back.
// Best-effort — a failure never blocks the booking itself.
export async function autoInvoiceForBooking(
  path: 'tour-bookings' | 'transfer-bookings',
  rowId: string,
  b: { pnr?: string; name?: string; phone?: string; email?: string; itemName?: string; pax?: number; amount?: number; currency?: string; method?: string }
) {
  const amount = Number(b.amount) || 0;
  if (!rowId || amount <= 0) return;
  const today = new Date().toISOString().slice(0, 10);
  const pax = b.pax && b.pax > 0 ? b.pax : 1;
  try {
    const inv = await api.post<{ id: string; invoiceNumber: string }>('/api/invoices', {
      customerName: b.name || 'Guest', customerPhone: b.phone, customerEmail: b.email,
      invoiceDate: today, currency: b.currency || 'QAR',
      items: [{ name: b.itemName || 'Booking', description: b.pnr ? `Ref ${b.pnr}` : undefined, qty: pax, unit: 'pax', unitCost: Math.round((amount / pax) * 100) / 100, vatPercent: 0 }],
      source: 'Booking', bookingPnr: b.pnr, notes: `Auto-generated on booking${b.pnr ? ` ${b.pnr}` : ''}.`,
    });
    await api.post(`/api/invoices/${inv.id}/payments`, { date: today, method: b.method || 'Cash', amount, note: 'Collected at booking' }).catch(() => {});
    await api.patch(`/api/${path}/${rowId}`, { invoiceId: inv.id }).catch(() => {});
  } catch {
    /* invoicing is best-effort */
  }
}

const PAGE_SIZE = 10;

// ---- small option shapes for the dropdowns ------------------------------
interface CustomerOpt { id: string; name: string }
interface HotelOpt { id: string; name: string }
interface TypeOpt { id: string; name: string }
interface DriverOpt { id: string; name: string }
interface CurrencyOpt { code: string; name: string }
interface DeskOpt { id: string; deskCode: string; deskName: string }
interface PlatformOpt { id: string; name: string }

// datetime <-> <input type="datetime-local"> helpers.
const toLocalInput = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (local: string) => (local ? new Date(local).toISOString() : '');

const fmtDateTime = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
};

const paidTotal = (payments?: TourPaymentLine[]) =>
  (payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);

// Duration is stored as decimal hours (2.5). Split / format as "H:MM hr".
const durParts = (dec?: number) => {
  if (dec == null || Number.isNaN(dec)) return { h: 0, m: 0 };
  const h = Math.floor(dec);
  const m = Math.round((dec - h) * 60);
  return m === 60 ? { h: h + 1, m: 0 } : { h, m };
};
const fmtDuration = (dec?: number) => {
  if (dec == null || Number.isNaN(dec)) return '';
  const { h, m } = durParts(dec);
  return `${h}:${String(m).padStart(2, '0')} hr`;
};

// Booking source types (plain-text codes stored in bookingSource).
const SRC_TYPES = [
  { value: 'airport', label: 'Airport' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'online-platform', label: 'Online platform' },
  { value: 'self-website', label: 'Self Website' },
] as const;
const srcTypeLabel = (v?: string) => SRC_TYPES.find((s) => s.value === v)?.label || '';
// Booking-source display label — the chosen source's name, whatever its type.
const srcLabel = (r: TourBooking) => r.srcName || '';

const STATUS_STYLE: Record<TourBookingStatus, string> = {
  Pending: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  Confirmed: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  'On Trip': 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  Completed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  Cancelled: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
};

const blankForm = (): Partial<TourBooking> => ({
  customerId: '',
  customerName: '',
  refName: '',
  startAt: '',
  endAt: '',
  hotelId: '',
  hotelName: '',
  totalPax: 1,
  serviceKind: 'Tour Service',
  packageId: '',
  packageName: '',
  tourTypeId: '',
  tourType: '',
  duration: undefined,
  amount: 0,
  currency: 'QAR',
  payments: [],
  discount: 0,
  driverId: '',
  driverName: '',
  bookingSource: '',
  srcId: '',
  srcName: '',
  status: 'Pending',
  notes: '',
});

export function TourBookingView() {
  const { currentUser, currentRole, packages, categoryServiceMap } = useApp();
  const canManage = currentRole !== 'customer'; // all roles that see this tab can CRUD

  // Catalogue items (tour_packages) for the chosen kind, so picking one carries
  // its name, price, currency & duration straight into the booking form.
  const catalogueFor = (kind: string) =>
    (packages || []).filter((p) => {
      const st = (p as { serviceType?: string }).serviceType || categoryServiceMap[p.category] || getServiceTypeForCategory(p.category, (p as { isMultiDay?: boolean }).isMultiDay);
      return kind === 'Tour Package' ? st === 'Tour Package' : st === 'Tour Service';
    });

  const [screen, setScreen] = useState<'list' | 'form'>('list');

  // ---- list state -------------------------------------------------------
  const [rows, setRows] = useState<TourBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [search, setSearch] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fCurrency, setFCurrency] = useState('');
  const [fType, setFType] = useState('');
  const [fDesk, setFDesk] = useState('');
  const [fFrom, setFFrom] = useState('');
  const [fTo, setFTo] = useState('');
  const [page, setPage] = useState(1);

  // ---- dropdown sources (loaded here, extended on inline create) --------
  const [customers, setCustomers] = useState<CustomerOpt[]>([]);
  const [hotels, setHotels] = useState<HotelOpt[]>([]);
  const [types, setTypes] = useState<TypeOpt[]>([]);
  const [drivers, setDrivers] = useState<DriverOpt[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyOpt[]>([]);
  const [desks, setDesks] = useState<DeskOpt[]>([]);
  const [platforms, setPlatforms] = useState<PlatformOpt[]>([]);

  // ---- form state -------------------------------------------------------
  const [form, setForm] = useState<Partial<TourBooking>>(blankForm());
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  // Add-ons for the selected tour service (tour_service_addons) + selection.
  const [tourAddons, setTourAddons] = useState<TourServiceAddon[]>([]);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);

  const loadAddonsForPackage = async (packageId?: string): Promise<TourServiceAddon[]> => {
    if (!packageId) { setTourAddons([]); return []; }
    try {
      const data = await api.get<TourServiceAddon[]>(`/api/tour-service-addons?tourPackageId=${encodeURIComponent(packageId)}&take=200`);
      const list = Array.isArray(data) ? data : [];
      setTourAddons(list);
      return list;
    } catch { setTourAddons([]); return []; }
  };
  const toggleAddon = (id: string, on: boolean) =>
    setSelectedAddonIds((ids) => (on ? [...ids.filter((x) => x !== id), id] : ids.filter((x) => x !== id)));

  const loadList = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.get<TourBooking[]>('/api/tour-bookings?take=200');
      setRows(Array.isArray(data) ? data : []);
    } catch {
      if (!silent) setMsg('Failed to load tour bookings.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const loadDropdowns = async () => {
    const [us, hv, sc, dr, cur, dk, pl] = await Promise.all([
      api.get<Array<{ id: string; name: string; role: string }>>('/api/users?take=500').catch(() => []),
      api.get<Array<{ id: string; name: string }>>('/api/hotel-vendors?take=200').catch(() => []),
      api.get<Array<{ id: string; name: string; serviceType?: string }>>('/api/service-categories?take=200').catch(() => []),
      api.get<Array<{ id: string; name: string }>>('/api/drivers?take=200').catch(() => []),
      api.get<Array<{ code: string; name: string }>>('/api/currencies?take=200').catch(() => []),
      api.get<Array<{ id: string; deskCode: string; deskName: string }>>('/api/airport-desks?take=200').catch(() => []),
      api.get<Array<{ id: string; name: string; type: string }>>('/api/platforms?take=200').catch(() => []),
    ]);
    setCustomers((us || []).filter((u) => u.role === 'customer').map((u) => ({ id: u.id, name: u.name })));
    setHotels((hv || []).map((h) => ({ id: h.id, name: h.name })));
    setTypes((sc || []).filter((s) => (s.serviceType || '').toLowerCase().includes('tour service')).map((s) => ({ id: s.id, name: s.name })));
    setDrivers((dr || []).map((d) => ({ id: d.id, name: d.name })));
    setCurrencies((cur || []).map((c) => ({ code: c.code, name: c.name })));
    setDesks((dk || []).map((d) => ({ id: d.id, deskCode: d.deskCode, deskName: d.deskName })));
    // Online Platforms → only the "tour" tab list.
    setPlatforms((pl || []).filter((p) => p.type === 'tour').map((p) => ({ id: p.id, name: p.name })));
  };

  useEffect(() => {
    void loadList();
    void loadDropdowns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live cross-tab/browser refresh when any of the related collections change.
  useRealtimeRefresh(['tour-bookings', 'users', 'hotel-vendors', 'service-categories', 'drivers', 'currencies', 'airport-desks', 'platforms'], () => {
    void loadList(true);
    void loadDropdowns();
  });

  // ---- filtering + pagination ------------------------------------------
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromMs = fFrom ? new Date(fFrom).getTime() : null;
    const toMs = fTo ? new Date(fTo).getTime() + 86_399_000 : null; // include the whole day
    return rows.filter((r) => {
      if (fStatus && r.status !== fStatus) return false;
      if (fCurrency && r.currency !== fCurrency) return false;
      if (fType && r.tourType !== fType) return false;
      if (fDesk && srcLabel(r) !== fDesk) return false;
      if (fromMs || toMs) {
        const t = new Date(r.startAt).getTime();
        if (fromMs && t < fromMs) return false;
        if (toMs && t > toMs) return false;
      }
      if (q) {
        const hay = `${r.refName} ${r.hotelName} ${r.tourType} ${r.driverName || ''} ${r.srcName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, fStatus, fCurrency, fType, fDesk, fFrom, fTo]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pageRows = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);
  useEffect(() => { setPage(1); }, [search, fStatus, fCurrency, fType, fDesk, fFrom, fTo]);

  // ---- open form --------------------------------------------------------
  const openNew = () => {
    const f = blankForm();
    // Default the desk to the current user's assigned desk when known.
    const cu = currentUser as unknown as { deskId?: string; deskCode?: string; assignedDeskId?: string; assignedDeskName?: string } | null;
    const mine = desks.find((d) => d.id === (cu?.deskId || cu?.assignedDeskId));
    if (mine) { f.bookingSource = 'airport'; f.srcId = mine.id; f.srcName = mine.deskCode; }
    setForm(f);
    setTourAddons([]); setSelectedAddonIds([]);
    setFormErr('');
    setScreen('form');
  };
  const openEdit = async (r: TourBooking) => {
    setForm({ ...r, payments: r.payments || [] });
    setFormErr('');
    setScreen('form');
    // Load the add-on catalogue for this booking's tour service and preselect
    // whatever add-ons were already booked against it.
    setTourAddons([]); setSelectedAddonIds([]);
    if (r.packageId && r.serviceKind !== 'Custom') {
      const catalogue = await loadAddonsForPackage(r.packageId);
      try {
        const booked = await api.get<Array<{ tourServiceAddonId?: string; name: string }>>(`/api/tour-service-addon-bookings?tourBookingId=${encodeURIComponent(r.id)}&take=200`);
        const ids = (Array.isArray(booked) ? booked : [])
          .map((b) => b.tourServiceAddonId || catalogue.find((c) => c.name === b.name)?.id)
          .filter((x): x is string => Boolean(x));
        setSelectedAddonIds(ids);
      } catch { /* no booked add-ons */ }
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this tour booking? This cannot be undone.')) return;
    try { await api.delete(`/api/tour-bookings/${id}`); await loadList(); }
    catch (e) { setMsg(`Delete failed: ${(e as Error).message}`); }
  };

  // ---- start / end / duration: keep all three consistent ---------------
  // From + End given -> duration auto-fills. From + Duration given -> end
  // auto-fills. Handlers set only the derived field so there's no feedback loop.
  const HOUR_MS = 3_600_000;
  const onStartChange = (local: string) => {
    const startAt = fromLocalInput(local);
    setForm((f) => {
      const next: Partial<TourBooking> = { ...f, startAt };
      if (startAt) {
        if (typeof f.duration === 'number' && f.duration > 0) {
          next.endAt = new Date(new Date(startAt).getTime() + f.duration * HOUR_MS).toISOString();
        } else if (f.endAt) {
          const d = (new Date(f.endAt).getTime() - new Date(startAt).getTime()) / HOUR_MS;
          if (d > 0) next.duration = Number(d.toFixed(4));
        }
      }
      return next;
    });
  };
  const onEndChange = (local: string) => {
    const endAt = fromLocalInput(local);
    setForm((f) => {
      const next: Partial<TourBooking> = { ...f, endAt };
      if (endAt && f.startAt) {
        const d = (new Date(endAt).getTime() - new Date(f.startAt).getTime()) / HOUR_MS;
        if (d > 0) next.duration = Number(d.toFixed(4));
      }
      return next;
    });
  };
  const onDurationChange = (dec?: number) => {
    setForm((f) => {
      const next: Partial<TourBooking> = { ...f, duration: dec };
      if (typeof dec === 'number' && dec > 0 && f.startAt) {
        next.endAt = new Date(new Date(f.startAt).getTime() + dec * HOUR_MS).toISOString();
      }
      return next;
    });
  };

  // ---- payment helpers (multi-method split) -----------------------------
  const payFor = (method: string) => (form.payments || []).find((p) => p.method === method);
  const togglePay = (method: string, on: boolean) => {
    setForm((f) => {
      const list = (f.payments || []).filter((p) => p.method !== method);
      if (on) list.push({ method, amount: 0 });
      return { ...f, payments: list };
    });
  };
  const setPayAmount = (method: string, amount: number) => {
    setForm((f) => ({
      ...f,
      payments: (f.payments || []).map((p) => (p.method === method ? { ...p, amount } : p)),
    }));
  };

  const formPaid = paidTotal(form.payments);
  const formDiscount = Number(form.discount) || 0;
  const formAmount = Number(form.amount) || 0;
  // Add-on roll-up: total = base service amount + selected add-ons.
  const selectedAddons = tourAddons.filter((a) => selectedAddonIds.includes(a.id));
  const addonsAmount = selectedAddons.reduce((s, a) => s + (Number(a.amount) || 0), 0);
  const formTotal = formAmount + addonsAmount;
  const balanced = Math.abs(formPaid + formDiscount - formTotal) < 0.009;
  const remaining = formTotal - formPaid - formDiscount;

  // ---- save -------------------------------------------------------------
  const save = async () => {
    setFormErr('');
    if (!form.refName?.trim()) return setFormErr('Reference name is required.');
    if (!form.startAt) return setFormErr('Start date & time is required.');
    if (!form.endAt) return setFormErr('End date & time is required.');
    if (new Date(form.endAt).getTime() < new Date(form.startAt).getTime()) return setFormErr('End time must be after start time.');
    if (!(typeof form.duration === 'number' && form.duration > 0)) return setFormErr('Duration is required (set the end time or the duration).');
    if (!form.hotelName?.trim()) return setFormErr('Hotel is required.');
    if (!form.tourType?.trim()) return setFormErr('Tour type is required.');
    if (!form.totalPax || form.totalPax < 1) return setFormErr('Total pax must be at least 1.');
    if (!form.amount || form.amount <= 0) return setFormErr('Amount must be greater than 0.');
    if (!form.currency) return setFormErr('Currency is required.');
    if (form.status === 'Completed' && !balanced) {
      return setFormErr('Cannot mark Completed — payments + discount must equal the amount.');
    }

    const payload = {
      customerId: form.customerId || undefined,
      customerName: form.customerName?.trim() || undefined,
      refName: form.refName.trim(),
      startAt: fromLocalInput(toLocalInput(form.startAt)) || form.startAt,
      endAt: fromLocalInput(toLocalInput(form.endAt)) || form.endAt,
      hotelId: form.hotelId || undefined,
      hotelName: form.hotelName.trim(),
      totalPax: Number(form.totalPax),
      serviceKind: form.serviceKind || 'Tour Service',
      packageId: form.packageId || undefined,
      packageName: form.packageName || undefined,
      tourTypeId: form.tourTypeId || undefined,
      tourType: form.tourType.trim(),
      duration: typeof form.duration === 'number' && form.duration > 0 ? form.duration : undefined,
      amount: Number(form.amount),
      serviceAmount: Number(form.amount),
      addonsAmount,
      totalAmount: formTotal,
      currency: form.currency,
      payments: (form.payments || []).filter((p) => p.method),
      discount: Number(form.discount) || 0,
      driverId: form.driverId || undefined,
      driverName: form.driverName?.trim() || undefined,
      bookingSource: form.bookingSource || undefined,
      srcId: form.bookingSource ? (form.srcId || undefined) : undefined,
      srcName: form.bookingSource ? (form.srcName || undefined) : undefined,
      status: form.status || 'Pending',
      notes: form.notes?.trim() || undefined,
    };

    setSaving(true);
    try {
      let bookingId = form.id;
      let createdPnr: string | undefined;
      if (form.id) {
        await api.patch(`/api/tour-bookings/${form.id}`, payload);
      } else {
        const created = await api.post<{ id: string; pnr?: string }>('/api/tour-bookings', payload);
        bookingId = created.id;
        createdPnr = created.pnr;
      }
      // Reconcile booked add-on lines: replace all existing with the current
      // selection (one tour_service_addon_bookings row per selected add-on).
      if (bookingId) {
        try {
          const existing = await api.get<Array<{ id: string }>>(`/api/tour-service-addon-bookings?tourBookingId=${encodeURIComponent(bookingId)}&take=200`);
          for (const ex of Array.isArray(existing) ? existing : []) {
            await api.delete(`/api/tour-service-addon-bookings/${ex.id}`);
          }
        } catch { /* best-effort cleanup */ }
        for (const a of selectedAddons) {
          await api.post('/api/tour-service-addon-bookings', {
            tourBookingId: bookingId, tourServiceAddonId: a.id,
            name: a.name, description: a.description || undefined, amount: Number(a.amount) || 0,
          });
        }
      }
      // Auto-generate an invoice on create (total collected recorded as paid).
      if (!form.id && bookingId) {
        await autoInvoiceForBooking('tour-bookings', bookingId, {
          pnr: createdPnr, name: payload.customerName || payload.refName,
          phone: form.passengerPhone, email: form.passengerEmail,
          itemName: payload.packageName || payload.tourType, pax: payload.totalPax,
          amount: formTotal, currency: payload.currency, method: form.paymentMethod,
        });
      }
      await loadList();
      setScreen('list');
    } catch (e) {
      setFormErr(`Save failed: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  // ---- inline create handlers ------------------------------------------
  // Customers are User accounts (role=customer). A name-only quick-add
  // auto-generates a unique username/email so the agent only types the name.
  // Account creation is admin-gated server-side; non-admins get a clear error.
  const createCustomer = async (name: string) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 20) || 'customer';
    const rand = Math.random().toString(36).slice(2, 7);
    const created = await api.post<{ id: string; name: string }>('/api/users', {
      name,
      username: `${slug}.${rand}`,
      email: `${slug}.${rand}@tourbooking.local`,
      role: 'customer',
    });
    setCustomers((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, customerId: created.id, customerName: created.name }));
  };
  const createHotel = async (name: string) => {
    const created = await api.post<{ id: string; name: string }>('/api/hotel-vendors', {
      name, locationZone: '', starRating: 0, contactPerson: '', contactPhone: '', contactEmail: '',
      address: '', commissionRate: 0, desks: [], roomOptions: [], contractStatus: 'Active',
      amenities: [],
    });
    setHotels((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, hotelId: created.id, hotelName: created.name }));
  };
  // Inline-create a hotel used as the booking SOURCE (bookingSource = "hotel").
  const createSrcHotel = async (name: string) => {
    const created = await api.post<{ id: string; name: string }>('/api/hotel-vendors', {
      name, locationZone: '', starRating: 0, contactPerson: '', contactPhone: '', contactEmail: '',
      address: '', commissionRate: 0, desks: [], roomOptions: [], contractStatus: 'Active',
      amenities: [],
    });
    setHotels((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, srcId: created.id, srcName: created.name }));
  };
  // Inline-create an online (tour) platform as the booking SOURCE.
  const createSrcPlatform = async (name: string) => {
    const created = await api.post<{ id: string; name: string }>('/api/platforms', {
      name, type: 'tour', isActive: true, sortOrder: platforms.length,
    });
    setPlatforms((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, srcId: created.id, srcName: created.name }));
  };
  const createType = async (name: string) => {
    const created = await api.post<{ id: string; name: string }>('/api/service-categories', {
      name, serviceType: 'Tour Service',
    });
    setTypes((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, tourTypeId: created.id, tourType: created.name }));
  };
  const createDriver = async (name: string) => {
    const created = await api.post<{ id: string; name: string }>('/api/drivers', {
      name, phone: '', status: 'Available', location: '',
    });
    setDrivers((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, driverId: created.id, driverName: created.name }));
  };
  const createCurrency = async (raw: string) => {
    const code = raw.trim().toUpperCase();
    if (!code) return;
    const existing = currencies.find((c) => c.code === code);
    if (existing) { setForm((f) => ({ ...f, currency: code })); return; }
    const created = await api.post<{ code: string; name: string }>('/api/currencies', {
      code, name: code, symbol: code, rateToQAR: 1,
    });
    setCurrencies((p) => [{ code: created.code, name: created.name }, ...p]);
    setForm((f) => ({ ...f, currency: created.code }));
  };

  // =====================================================================
  // FORM SCREEN
  // =====================================================================
  if (screen === 'form') {
    return (
      <div className="space-y-5 pb-10">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setScreen('list')} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" title="Back to list">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-5 h-5 text-teal-500" /> {form.id ? 'Edit Tour Booking' : 'New Tour Booking'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Dedicated tour-service booking record.</p>
            </div>
          </div>
        </div>

        {formErr && (
          <div className="flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-200/60 dark:border-rose-500/20">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {formErr}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: core trip details */}
          <div className="lg:col-span-2 space-y-5">
            <Card title="Trip details" icon={<MapPin className="w-4 h-4 text-teal-500" />}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <AddSelect
                    label="Customer" icon={<UserRound className="w-3.5 h-3.5" />}
                    value={form.customerId || ''}
                    options={customers.map((c) => ({ value: c.id, label: c.name }))}
                    onSelect={(val) => { const c = customers.find((x) => x.id === val); setForm({ ...form, customerId: val, customerName: c?.name || '' }); }}
                    onCreate={createCustomer} addLabel="customer name"
                  />
                </div>
                <Text label="Reference *" value={form.refName || ''} onChange={(v) => setForm({ ...form, refName: v })} placeholder="e.g. Mr. Rahman family" />
                <Num label="Total pax *" value={form.totalPax ?? 1} min={1} step={1} onChange={(v) => setForm({ ...form, totalPax: Math.max(1, Math.floor(v)) })} />
                <DateTime label="From (date & time) *" value={toLocalInput(form.startAt)} onChange={onStartChange} />
                <DateTime label="To (date & time) *" value={toLocalInput(form.endAt)} onChange={onEndChange} />
                <AddSelect
                  label="Hotel *" icon={<HotelIcon className="w-3.5 h-3.5" />}
                  value={form.hotelId || ''}
                  options={hotels.map((h) => ({ value: h.id, label: h.name }))}
                  onSelect={(val) => { const h = hotels.find((x) => x.id === val); setForm({ ...form, hotelId: val, hotelName: h?.name || '' }); }}
                  onCreate={createHotel} addLabel="hotel name"
                />
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1.5"><Tag className="w-3.5 h-3.5" /> Service vs Package *</label>
                  <select
                    value={form.serviceKind || 'Tour Service'}
                    onChange={(e) => { setForm({ ...form, serviceKind: e.target.value as TourBooking['serviceKind'], packageId: '', packageName: '' }); setTourAddons([]); setSelectedAddonIds([]); }}
                    className={selCls}
                  >
                    <option value="Tour Service">Tour Service</option>
                    <option value="Tour Package">Tour Package</option>
                    <option value="Custom">Custom (no catalogue item)</option>
                  </select>
                </div>
                {form.serviceKind !== 'Custom' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {form.serviceKind === 'Tour Package' ? 'Pick package' : 'Pick tour service'}</label>
                    <select
                      value={form.packageId || ''}
                      onChange={(e) => {
                        const p = catalogueFor(form.serviceKind || 'Tour Service').find((x) => x.id === e.target.value);
                        if (!p) { setForm({ ...form, packageId: '', packageName: '' }); setTourAddons([]); setSelectedAddonIds([]); return; }
                        // Carry the catalogue item's details into the booking.
                        setForm({
                          ...form,
                          packageId: p.id,
                          packageName: p.name,
                          tourType: form.tourType || p.category || p.name,
                          amount: p.priceQAR || form.amount,
                          currency: (p as { priceCurrency?: string }).priceCurrency || form.currency,
                        });
                        setSelectedAddonIds([]);
                        void loadAddonsForPackage(p.id);
                      }}
                      className={selCls}
                    >
                      <option value="">— Select {form.serviceKind === 'Tour Package' ? 'package' : 'tour service'} —</option>
                      {catalogueFor(form.serviceKind || 'Tour Service').map((p) => (
                        <option key={p.id} value={p.id}>{p.name} · {(p as { priceCurrency?: string }).priceCurrency || 'QAR'} {p.priceQAR}</option>
                      ))}
                    </select>
                  </div>
                )}
                {form.serviceKind !== 'Custom' && form.packageId && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1.5"><Tag className="w-3.5 h-3.5" /> Tour service add-ons</label>
                    {tourAddons.length === 0 ? (
                      <p className="text-[11px] text-slate-400">No add-ons for this tour service.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {tourAddons.map((a) => {
                          const on = selectedAddonIds.includes(a.id);
                          return (
                            <label key={a.id} className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition ${on ? 'border-teal-400 bg-teal-50/60 dark:bg-teal-500/10' : 'border-slate-200 dark:border-slate-700'}`}>
                              <input type="checkbox" checked={on} onChange={(e) => toggleAddon(a.id, e.target.checked)} className="rounded text-teal-600" />
                              <span className="flex-1 min-w-0 text-xs text-slate-700 dark:text-slate-200 truncate">{a.name}{a.description ? <span className="text-slate-400"> · {a.description}</span> : null}</span>
                              <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">{(Number(a.amount) || 0).toFixed(2)} <span className="text-slate-400">{form.currency}</span></span>
                            </label>
                          );
                        })}
                        <div className="text-[11px] font-bold text-teal-600 dark:text-teal-400">Add-ons total: {addonsAmount.toFixed(2)} {form.currency} · Grand total: {formTotal.toFixed(2)} {form.currency}</div>
                      </div>
                    )}
                  </div>
                )}
                <AddSelect
                  label="Tour type *" icon={<Tag className="w-3.5 h-3.5" />}
                  value={form.tourTypeId || ''}
                  options={types.map((t) => ({ value: t.id, label: t.name }))}
                  onSelect={(val) => { const t = types.find((x) => x.id === val); setForm({ ...form, tourTypeId: val, tourType: t?.name || '' }); }}
                  onCreate={createType} addLabel="tour type"
                />
                <DurationPicker value={form.duration} onChange={onDurationChange} />
                <AddSelect
                  label="Driver" icon={<Car className="w-3.5 h-3.5" />}
                  value={form.driverId || ''}
                  options={drivers.map((d) => ({ value: d.id, label: d.name }))}
                  onSelect={(val) => { const d = drivers.find((x) => x.id === val); setForm({ ...form, driverId: val, driverName: d?.name || '' }); }}
                  onCreate={createDriver} addLabel="driver name"
                />
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" /> Booking source</label>
                  <select value={form.bookingSource || ''} onChange={(e) => setForm({ ...form, bookingSource: e.target.value, srcId: '', srcName: e.target.value === 'self-website' ? 'Self Website' : '' })} className={selCls}>
                    <option value="">— Select source —</option>
                    {SRC_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                  {form.bookingSource === 'self-website' && (
                    <p className="mt-1 text-[11px] text-slate-400">Self Website booking — no source id.</p>
                  )}
                </div>
                {form.bookingSource === 'airport' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" /> Agent desk</label>
                    <select value={form.srcId || ''} onChange={(e) => { const d = desks.find((x) => x.id === e.target.value); setForm({ ...form, srcId: e.target.value, srcName: d?.deskCode || '' }); }} className={selCls}>
                      <option value="">— Select desk —</option>
                      {desks.map((d) => <option key={d.id} value={d.id}>{d.deskCode} · {d.deskName}</option>)}
                    </select>
                  </div>
                )}
                {form.bookingSource === 'hotel' && (
                  <AddSelect
                    label="Source hotel" icon={<HotelIcon className="w-3.5 h-3.5" />}
                    value={form.srcId || ''}
                    options={hotels.map((h) => ({ value: h.id, label: h.name }))}
                    onSelect={(val) => { const h = hotels.find((x) => x.id === val); setForm({ ...form, srcId: val, srcName: h?.name || '' }); }}
                    onCreate={createSrcHotel} addLabel="hotel name"
                  />
                )}
                {form.bookingSource === 'online-platform' && (
                  <AddSelect
                    label="Online platform (tour)" icon={<Share2 className="w-3.5 h-3.5" />}
                    value={form.srcId || ''}
                    options={platforms.map((p) => ({ value: p.id, label: p.name }))}
                    onSelect={(val) => { const p = platforms.find((x) => x.id === val); setForm({ ...form, srcId: val, srcName: p?.name || '' }); }}
                    onCreate={createSrcPlatform} addLabel="platform name"
                  />
                )}
              </div>
            </Card>

            {/* Payments */}
            <Card title="Payments" icon={<Wallet className="w-4 h-4 text-teal-500" />}>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">Tick each method used and enter how much was paid on it. Payments + discount must equal the amount before a booking can be <b>Completed</b>.</p>
              <div className="space-y-2">
                {PAYMENT_METHODS.map((m) => {
                  const line = payFor(m);
                  const on = !!line;
                  return (
                    <div key={m} className={`flex items-center gap-3 p-2.5 rounded-xl border ${on ? 'border-teal-300 dark:border-teal-500/40 bg-teal-50/50 dark:bg-teal-500/5' : 'border-slate-200 dark:border-slate-700'}`}>
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 w-48 cursor-pointer">
                        <input type="checkbox" checked={on} onChange={(e) => togglePay(m, e.target.checked)} className="accent-teal-600" /> {m}
                      </label>
                      <input type="number" min={0} step="0.01" disabled={!on} value={on ? (line?.amount ?? 0) : ''} onChange={(e) => setPayAmount(m, Number(e.target.value))} placeholder="0.00"
                        className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white disabled:opacity-40 disabled:bg-slate-50 dark:disabled:bg-slate-900" />
                      <span className="text-[11px] font-mono text-slate-400 w-10">{form.currency}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          {/* Right: money + status summary */}
          <div className="space-y-5">
            <Card title="Amount & status" icon={<Wallet className="w-4 h-4 text-teal-500" />}>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <Num label="Amount *" value={form.amount ?? 0} min={0} step={0.01} onChange={(v) => setForm({ ...form, amount: Math.max(0, v) })} />
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Currency *</label>
                    <AddSelectInline
                      value={form.currency || ''}
                      options={currencies.map((c) => ({ value: c.code, label: `${c.code}` }))}
                      onSelect={(val) => setForm({ ...form, currency: val })}
                      onCreate={createCurrency} addLabel="code (e.g. BDT)"
                    />
                  </div>
                </div>
                <Num label="Discount" value={form.discount ?? 0} min={0} step={0.01} onChange={(v) => setForm({ ...form, discount: Math.max(0, v) })} />

                {/* reconciliation */}
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1.5">
                  <Row k="Amount" v={`${formAmount.toFixed(2)} ${form.currency}`} />
                  <Row k="Paid (all methods)" v={`${formPaid.toFixed(2)} ${form.currency}`} />
                  <Row k="Discount" v={`${formDiscount.toFixed(2)} ${form.currency}`} />
                  <div className="border-t border-slate-200 dark:border-slate-700 my-1" />
                  <div className={`flex items-center justify-between font-bold ${balanced ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    <span>{balanced ? 'Balanced' : 'Remaining'}</span>
                    <span>{balanced ? <Check className="w-4 h-4" /> : `${remaining.toFixed(2)} ${form.currency}`}</span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Status</label>
                  <select value={form.status || 'Pending'} onChange={(e) => setForm({ ...form, status: e.target.value as TourBookingStatus })} className={selCls}>
                    {TOUR_BOOKING_STATUSES.map((s) => (
                      <option key={s} value={s} disabled={s === 'Completed' && !balanced}>
                        {s}{s === 'Completed' && !balanced ? ' (balance first)' : ''}
                      </option>
                    ))}
                  </select>
                  {!balanced && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">Balance the payments to allow “Completed”.</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Notes</label>
                  <textarea value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
                </div>
              </div>
            </Card>

            <div className="flex items-center gap-2">
              <button onClick={save} disabled={saving} className="flex-1 px-4 py-2.5 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-40 flex items-center justify-center gap-1.5">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {form.id ? 'Update booking' : 'Create booking'}
              </button>
              <button onClick={() => setScreen('list')} className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">Cancel</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =====================================================================
  // LIST SCREEN
  // =====================================================================
  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <MapPin className="w-5 h-5 text-teal-500" /> Tour Booking
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Dedicated tour-service bookings — {filtered.length} record{filtered.length === 1 ? '' : 's'}.</p>
        </div>
        {canManage && (
          <button onClick={openNew} className="px-4 py-2 rounded-xl text-xs font-bold bg-teal-600 hover:bg-teal-500 text-white flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> New tour booking
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ref, hotel, driver, desk…" className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
          </div>
          <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={selCls}>
            <option value="">All status</option>
            {TOUR_BOOKING_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={fType} onChange={(e) => setFType(e.target.value)} className={selCls}>
            <option value="">All tour types</option>
            {Array.from(new Set(rows.map((r) => r.tourType).filter(Boolean))).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={fCurrency} onChange={(e) => setFCurrency(e.target.value)} className={selCls}>
            <option value="">All currencies</option>
            {Array.from(new Set(rows.map((r) => r.currency).filter(Boolean))).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={fDesk} onChange={(e) => setFDesk(e.target.value)} className={selCls}>
            <option value="">All sources</option>
            {Array.from(new Set(rows.map((r) => srcLabel(r)).filter(Boolean))).map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <div className="flex items-center gap-1.5 lg:col-span-2">
            <input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} className={`${selCls} flex-1`} title="From date" />
            <span className="text-slate-400 text-xs">–</span>
            <input type="date" value={fTo} onChange={(e) => setFTo(e.target.value)} className={`${selCls} flex-1`} title="To date" />
          </div>
          {(search || fStatus || fType || fCurrency || fDesk || fFrom || fTo) && (
            <button onClick={() => { setSearch(''); setFStatus(''); setFType(''); setFCurrency(''); setFDesk(''); setFFrom(''); setFTo(''); }} className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">Clear</button>
          )}
        </div>
      </div>

      {msg && <div className="text-xs font-medium px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">{msg}</div>}

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <div className="py-20 flex justify-center text-slate-400"><Loader2 className="w-6 h-6 animate-spin" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-100 dark:border-slate-800">
                  <th className="px-4 py-3 font-semibold">Reference</th>
                  <th className="px-4 py-3 font-semibold">Schedule</th>
                  <th className="px-4 py-3 font-semibold">Hotel</th>
                  <th className="px-4 py-3 font-semibold">Tour type</th>
                  <th className="px-4 py-3 font-semibold text-center">Pax</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold text-right">Paid</th>
                  <th className="px-4 py-3 font-semibold">Source</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-center">Invoice</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r) => {
                  const paid = paidTotal(r.payments) + (Number(r.discount) || 0);
                  const settled = Math.abs(paid - (Number(r.amount) || 0)) < 0.009;
                  return (
                    <tr key={r.id} className="border-b border-slate-50 dark:border-slate-800/60 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">{r.refName}</div>
                        {r.customerName && <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.customerName}</div>}
                        {r.driverName && <div className="text-[11px] text-slate-400">Driver: {r.driverName}</div>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div>{fmtDateTime(r.startAt)}</div>
                        <div className="text-[11px] text-slate-400">→ {fmtDateTime(r.endAt)}{r.duration ? ` · ${fmtDuration(r.duration)}` : ''}</div>
                      </td>
                      <td className="px-4 py-3">{r.hotelName || '—'}</td>
                      <td className="px-4 py-3">{r.tourType || '—'}</td>
                      <td className="px-4 py-3 text-center font-mono">{r.totalPax}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{(Number(r.amount) || 0).toFixed(2)} <span className="text-slate-400">{r.currency}</span></td>
                      <td className="px-4 py-3 text-right font-mono">
                        <span className={settled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>{paid.toFixed(2)}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {srcLabel(r) ? (
                          <div>
                            <span>{srcLabel(r)}</span>
                            <div className="text-[10px] uppercase tracking-wide text-slate-400">{srcTypeLabel(r.bookingSource)}</div>
                          </div>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${STATUS_STYLE[r.status] || ''}`}>{r.status}</span></td>
                      <td className="px-4 py-3 text-center">
                        {r.invoiceId ? (
                          <a href={`/dashboard/invoices/${r.invoiceId}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-50 dark:bg-teal-500/10 text-teal-600 dark:text-teal-300 hover:bg-teal-100 text-[11px] font-semibold" title="View invoice"><ReceiptText className="w-3.5 h-3.5" /> View</a>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button onClick={() => openEdit(r)} className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-600 hover:bg-amber-100" title="Edit"><Pencil className="w-3.5 h-3.5" /></button>
                          {canManage && <button onClick={() => remove(r.id)} className="p-1.5 rounded-lg bg-red-50 dark:bg-red-500/10 text-red-600 hover:bg-red-100" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {pageRows.length === 0 && (
                  <tr><td colSpan={11} className="px-4 py-12 text-center text-sm text-slate-500">No tour bookings{rows.length ? ' match these filters' : ' yet'}.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {filtered.length > PAGE_SIZE && (
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Page {pageSafe} of {totalPages} · {filtered.length} records</span>
          <div className="flex items-center gap-1.5">
            <button disabled={pageSafe <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 font-semibold">Prev</button>
            <button disabled={pageSafe >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 font-semibold">Next</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- shared field + layout primitives -----------------------------------
const selCls = 'w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white';

function Card({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-white">{icon} {title}</div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function Text({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{label}</label>
      <input type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={selCls} />
    </div>
  );
}

// Open the native picker when the field is clicked anywhere (not just the icon).
const openPicker = (e: React.MouseEvent<HTMLInputElement>) => {
  const el = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
  try { el.showPicker?.(); } catch { /* unsupported or already open */ }
};

// Number input backed by a string so a default 0 shows as an empty field
// (placeholder "0") instead of a sticky leading zero like "012".
function Num({ label, value, onChange, min, step }: { label: string; value: number; onChange: (v: number) => void; min?: number; step?: number }) {
  const [text, setText] = useState(value ? String(value) : '');
  useEffect(() => {
    const parsed = text === '' ? 0 : Number(text);
    if (parsed !== value) setText(value ? String(value) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{label}</label>
      <input type="number" value={text} placeholder="0" min={min} step={step ?? 1}
        onChange={(e) => { setText(e.target.value); onChange(e.target.value === '' ? 0 : Number(e.target.value)); }} className={selCls} />
    </div>
  );
}

function DateTime({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{label}</label>
      <input type="datetime-local" value={value} onClick={openPicker} onChange={(e) => onChange(e.target.value)} className={`${selCls} cursor-pointer`} />
    </div>
  );
}

/**
 * Duration picker: an hours input (any non-negative number) + a 0–59 minute
 * select. Emits decimal hours (2 h 30 m -> 2.5) and shows an "H:MM hr" preview.
 */
function DurationPicker({ value, onChange }: { value?: number; onChange: (v: number | undefined) => void }) {
  const init = durParts(value);
  const [h, setH] = useState<string>(value == null ? '' : String(init.h));
  const [m, setM] = useState<number>(init.m);

  // Resync when the value changes from outside (e.g. opening an existing row).
  useEffect(() => {
    const p = durParts(value);
    setH(value == null ? '' : String(p.h));
    setM(p.m);
  }, [value]);

  const emit = (hs: string, ms: number) => {
    const hn = hs === '' ? 0 : Math.max(0, Math.floor(Number(hs) || 0));
    if (hs === '' && ms === 0) { onChange(undefined); return; }
    onChange(Number((hn + ms / 60).toFixed(4)));
  };

  const preview = (h !== '' || m > 0) ? `${h === '' ? 0 : Math.max(0, Math.floor(Number(h) || 0))}:${String(m).padStart(2, '0')} hr` : '—';

  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Duration *</label>
      <div className="flex items-center gap-1.5">
        <input type="number" min={0} step={1} value={h} placeholder="hr"
          onChange={(e) => { setH(e.target.value); emit(e.target.value, m); }}
          className={`${selCls} w-16 text-center`} title="Hours" />
        <span className="text-slate-400 font-bold">:</span>
        <select value={m} onChange={(e) => { const ms = Number(e.target.value); setM(ms); emit(h, ms); }} className={`${selCls} w-20`} title="Minutes (0–59)">
          {Array.from({ length: 60 }, (_, i) => i).map((i) => <option key={i} value={i}>{String(i).padStart(2, '0')}</option>)}
        </select>
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap ml-1">= {preview}</span>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex items-center justify-between text-slate-600 dark:text-slate-300"><span>{k}</span><span className="font-mono font-semibold text-slate-800 dark:text-white">{v}</span></div>;
}

/**
 * Select with a labelled header + an inline "+ Add new" row that reveals a tiny
 * text field; submitting it calls onCreate(name) which creates the record and
 * auto-selects it. Used for hotel / tour type / driver.
 */
function AddSelect({ label, icon, value, options, onSelect, onCreate, addLabel }: {
  label: string; icon?: React.ReactNode; value: string;
  options: Array<{ value: string; label: string }>;
  onSelect: (value: string) => void; onCreate: (name: string) => Promise<void>; addLabel: string;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1.5">{icon} {label}</label>
      <AddSelectInline value={value} options={options} onSelect={onSelect} onCreate={onCreate} addLabel={addLabel} placeholder="— Select —" />
    </div>
  );
}

function AddSelectInline({ value, options, onSelect, onCreate, addLabel, placeholder }: {
  value: string; options: Array<{ value: string; label: string }>;
  onSelect: (value: string) => void; onCreate: (name: string) => Promise<void>; addLabel: string; placeholder?: string;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (adding) inputRef.current?.focus(); }, [adding]);

  const submit = async () => {
    const name = text.trim();
    if (!name) return;
    setBusy(true); setErr('');
    try { await onCreate(name); setText(''); setAdding(false); }
    catch (e) { setErr((e as Error).message || 'Create failed'); }
    finally { setBusy(false); }
  };

  return (
    <div>
      {!adding ? (
        <div className="flex items-center gap-1.5">
          <select value={value} onChange={(e) => onSelect(e.target.value)} className={`${selCls} flex-1`}>
            <option value="">{placeholder ?? '— Select —'}</option>
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button type="button" onClick={() => setAdding(true)} title={`Add new ${addLabel}`} className="shrink-0 p-2 rounded-lg border border-teal-200 dark:border-teal-500/30 text-teal-600 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/10">
            <Plus className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div>
          <div className="flex items-center gap-1.5">
            <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } if (e.key === 'Escape') { setAdding(false); setText(''); } }}
              placeholder={`New ${addLabel}`} className={`${selCls} flex-1`} />
            <button type="button" onClick={() => void submit()} disabled={busy || !text.trim()} className="shrink-0 p-2 rounded-lg bg-teal-600 text-white disabled:opacity-40" title="Create & select">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            </button>
            <button type="button" onClick={() => { setAdding(false); setText(''); setErr(''); }} className="shrink-0 p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500" title="Cancel">
              <X className="w-4 h-4" />
            </button>
          </div>
          {err && <p className="text-[11px] text-rose-500 mt-1">{err}</p>}
        </div>
      )}
    </div>
  );
}
