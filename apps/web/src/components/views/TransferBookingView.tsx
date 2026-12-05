'use client';

// =====================================================================
// Transfer Booking — airport/hotel pick-up & drop-off transfers, backed by the
// `/api/transfer-bookings` resource (its OWN table `transfer_bookings`). Three
// screens: a list (filters + pagination), a full Add/Edit form (full page, not
// a modal), and a lightweight "Partner entry" quick form that inserts a row
// with only source + date + amount + currency (the rest null).
//
// endAt is NOT user-editable — it is auto-stamped with the completion time when
// the status becomes "Completed" and shown read-only. Currency is stored as a
// plain code. "Completed" is gated: payments + discount must equal the amount
// (enforced here AND by the server).
// =====================================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Car, Plus, Pencil, Trash2, Save, Loader2, X, Search, ArrowLeft, Check, ReceiptText,
  Hotel as HotelIcon, Tag, Wallet, Building2, AlertTriangle, UserRound, Share2,
  Plane, Users as UsersIcon,
} from 'lucide-react';
import { api } from '../../../lib/api';
import { useRealtimeRefresh } from '../../../lib/realtime';
import { useApp } from '../../context/AppContext';
import { autoInvoiceForBooking } from './TourBookingView';
import {
  TRANSFER_BOOKING_STATUSES,
  type TransferBooking,
  type TransferBookingStatus,
  type TourPaymentLine,
  type VehicleServiceAddon,
} from '../../types';

const PAYMENT_METHODS = ['Cash', 'POS Card', 'Payment Link', 'Prepaid OTA', 'Website Online Gateway'] as const;
const PAGE_SIZE = 10;

// Booking source types. For transfers the online channel is a "Transfer partner"
// (Online Platforms, type = airport-transfer).
const SRC_TYPES = [
  { value: 'airport', label: 'Airport' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'online-platform', label: 'Transfer partner' },
  { value: 'self-website', label: 'Self Website' },
] as const;
const srcTypeLabel = (v?: string) => SRC_TYPES.find((s) => s.value === v)?.label || '';
const srcLabel = (r: TransferBooking) => r.srcName || '';

interface Opt { id: string; name: string }
interface CurrencyOpt { code: string; name: string }
interface DeskOpt { id: string; deskCode: string; deskName: string }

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
const paidTotal = (payments?: TourPaymentLine[]) => (payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);

const STATUS_STYLE: Record<TransferBookingStatus, string> = {
  Pending: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  Confirmed: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  'On Trip': 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  Completed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  Cancelled: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
};

const blankForm = (): Partial<TransferBooking> => ({
  customerId: '', customerName: '', refNo: '', startAt: '', endAt: '',
  pickupLocation: '', dropoffLocation: '',
  transferTypeId: '', transferType: '', flightNo: '', passportNo: '',
  hotelId: '', hotelName: '', phone: '', pax: 1, luggage: 0,
  vehicleId: '', vehicleName: '', driverId: '', driverName: '',
  bookingSource: '', srcId: '', srcName: '',
  amount: 0, addonsAmount: 0, totalAmount: 0, currency: 'QAR', payments: [], discount: 0, status: 'Pending', notes: '',
});

export function TransferBookingView() {
  const { currentUser, currentRole } = useApp();
  const canManage = currentRole !== 'customer';

  const [screen, setScreen] = useState<'list' | 'form' | 'partner'>('list');

  // list state
  const [rows, setRows] = useState<TransferBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [search, setSearch] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fCurrency, setFCurrency] = useState('');
  const [fType, setFType] = useState('');
  const [fSrc, setFSrc] = useState('');
  const [fFrom, setFFrom] = useState('');
  const [fTo, setFTo] = useState('');
  const [page, setPage] = useState(1);

  // dropdown sources
  const [customers, setCustomers] = useState<Opt[]>([]);
  const [types, setTypes] = useState<Opt[]>([]);
  const [hotels, setHotels] = useState<Opt[]>([]);
  const [drivers, setDrivers] = useState<Opt[]>([]);
  const [vehicles, setVehicles] = useState<Opt[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyOpt[]>([]);
  const [desks, setDesks] = useState<DeskOpt[]>([]);
  const [partners, setPartners] = useState<Opt[]>([]);

  // form state
  const [form, setForm] = useState<Partial<TransferBooking>>(blankForm());
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  // Add-ons: catalogue for the chosen vehicle + the ids selected on this booking.
  const [addons, setAddons] = useState<VehicleServiceAddon[]>([]);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);

  // partner quick-entry state (date is date-only; a 00:00 time is added on save)
  const [pForm, setPForm] = useState<{ srcId: string; srcName: string; date: string; amount: number; currency: string; status: TransferBookingStatus; payments: TourPaymentLine[] }>(
    { srcId: '', srcName: '', date: '', amount: 0, currency: 'QAR', status: 'Pending', payments: [] }
  );
  const [pSaving, setPSaving] = useState(false);
  const [pErr, setPErr] = useState('');

  const loadList = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.get<TransferBooking[]>('/api/transfer-bookings?take=200');
      setRows(Array.isArray(data) ? data : []);
    } catch {
      if (!silent) setMsg('Failed to load transfer bookings.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const loadDropdowns = async () => {
    const [us, sc, hv, dr, cur, dk, fl, pl] = await Promise.all([
      api.get<Array<{ id: string; name: string; role: string }>>('/api/users?take=500').catch(() => []),
      api.get<Array<{ id: string; name: string; serviceType?: string }>>('/api/service-categories?take=200').catch(() => []),
      api.get<Array<{ id: string; name: string }>>('/api/hotel-vendors?take=200').catch(() => []),
      api.get<Array<{ id: string; name: string }>>('/api/drivers?take=200').catch(() => []),
      api.get<Array<{ code: string; name: string }>>('/api/currencies?take=200').catch(() => []),
      api.get<Array<{ id: string; deskCode: string; deskName: string }>>('/api/airport-desks?take=200').catch(() => []),
      api.get<Array<{ id: string; name: string }>>('/api/fleet?take=200').catch(() => []),
      api.get<Array<{ id: string; name: string; type: string }>>('/api/platforms?take=200').catch(() => []),
    ]);
    setCustomers((us || []).filter((u) => u.role === 'customer').map((u) => ({ id: u.id, name: u.name })));
    setTypes((sc || []).filter((s) => (s.serviceType || '').toLowerCase().includes('transfer service')).map((s) => ({ id: s.id, name: s.name })));
    setHotels((hv || []).map((h) => ({ id: h.id, name: h.name })));
    setDrivers((dr || []).map((d) => ({ id: d.id, name: d.name })));
    setCurrencies((cur || []).map((c) => ({ code: c.code, name: c.name })));
    setDesks((dk || []).map((d) => ({ id: d.id, deskCode: d.deskCode, deskName: d.deskName })));
    setVehicles((fl || []).map((v) => ({ id: v.id, name: v.name })));
    // Online Platforms → only the "airport-transfer" (transfer partner) list.
    setPartners((pl || []).filter((p) => p.type === 'airport-transfer').map((p) => ({ id: p.id, name: p.name })));
  };

  useEffect(() => {
    void loadList();
    void loadDropdowns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useRealtimeRefresh(
    ['transfer-bookings', 'users', 'service-categories', 'hotel-vendors', 'drivers', 'currencies', 'airport-desks', 'fleet', 'platforms'],
    () => { void loadList(true); void loadDropdowns(); }
  );

  // filtering + pagination
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromMs = fFrom ? new Date(fFrom).getTime() : null;
    const toMs = fTo ? new Date(fTo).getTime() + 86_399_000 : null;
    return rows.filter((r) => {
      if (fStatus && r.status !== fStatus) return false;
      if (fCurrency && (r.currency || '') !== fCurrency) return false;
      if (fType && (r.transferType || '') !== fType) return false;
      if (fSrc && srcLabel(r) !== fSrc) return false;
      if (fromMs || toMs) {
        const t = new Date(r.startAt).getTime();
        if (fromMs && t < fromMs) return false;
        if (toMs && t > toMs) return false;
      }
      if (q) {
        const hay = `${r.refNo || ''} ${r.hotelName || ''} ${r.transferType || ''} ${r.driverName || ''} ${r.srcName || ''} ${r.flightNo || ''} ${r.customerName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, fStatus, fCurrency, fType, fSrc, fFrom, fTo]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);
  const pageRows = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);
  useEffect(() => { setPage(1); }, [search, fStatus, fCurrency, fType, fSrc, fFrom, fTo]);

  // open screens
  const openNew = () => {
    const f = blankForm();
    const cu = currentUser as unknown as { deskId?: string; deskCode?: string; assignedDeskId?: string } | null;
    const mine = desks.find((d) => d.id === (cu?.deskId || cu?.assignedDeskId));
    if (mine) { f.bookingSource = 'airport'; f.srcId = mine.id; f.srcName = mine.deskCode; }
    setAddons([]); setSelectedAddonIds([]);
    setForm(f); setFormErr(''); setScreen('form');
  };
  const openEdit = async (r: TransferBooking) => {
    setForm({ ...r, payments: r.payments || [] }); setFormErr(''); setScreen('form');
    // Load the vehicle's add-on catalogue, then preselect the ones already booked.
    const catalogue = await loadAddonsForVehicle(r.vehicleId);
    try {
      const booked = await api.get<Array<{ vehicleServiceAddonId?: string }>>(`/api/transfer-addon-bookings?transferBookingId=${encodeURIComponent(r.id)}&take=200`);
      const ids = (Array.isArray(booked) ? booked : [])
        .map((b) => b.vehicleServiceAddonId || '')
        .filter((id) => id && catalogue.some((a) => a.id === id));
      setSelectedAddonIds(ids);
    } catch { setSelectedAddonIds([]); }
  };
  const openPartner = () => { setPForm({ srcId: '', srcName: '', date: '', amount: 0, currency: 'QAR', status: 'Pending', payments: [] }); setPErr(''); setScreen('partner'); };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this transfer booking? This cannot be undone.')) return;
    try { await api.delete(`/api/transfer-bookings/${id}`); await loadList(); }
    catch (e) { setMsg(`Delete failed: ${(e as Error).message}`); }
  };

  // payment helpers
  const payFor = (method: string) => (form.payments || []).find((p) => p.method === method);
  const togglePay = (method: string, on: boolean) => setForm((f) => {
    const list = (f.payments || []).filter((p) => p.method !== method);
    if (on) list.push({ method, amount: 0 });
    return { ...f, payments: list };
  });
  const setPayAmount = (method: string, amount: number) => setForm((f) => ({
    ...f, payments: (f.payments || []).map((p) => (p.method === method ? { ...p, amount } : p)),
  }));

  // Add-on selection + money roll-up: total = base amount + selected add-ons.
  const selectedAddons = addons.filter((a) => selectedAddonIds.includes(a.id));
  const addonsAmount = selectedAddons.reduce((s, a) => s + (Number(a.amount) || 0), 0);
  const formPaid = paidTotal(form.payments);
  const formDiscount = Number(form.discount) || 0;
  const formAmount = Number(form.amount) || 0;
  const formTotal = formAmount + addonsAmount;
  const balanced = Math.abs(formPaid + formDiscount - formTotal) < 0.009;
  const remaining = formTotal - formPaid - formDiscount;

  const toggleAddon = (id: string, on: boolean) =>
    setSelectedAddonIds((ids) => (on ? [...ids.filter((x) => x !== id), id] : ids.filter((x) => x !== id)));

  // Load the add-on catalogue for a vehicle (empty when none selected).
  const loadAddonsForVehicle = async (vehicleId?: string): Promise<VehicleServiceAddon[]> => {
    if (!vehicleId) { setAddons([]); return []; }
    try {
      const data = await api.get<VehicleServiceAddon[]>(`/api/vehicle-service-addons?vehicleServiceId=${encodeURIComponent(vehicleId)}&take=200`);
      const list = Array.isArray(data) ? data : [];
      setAddons(list);
      return list;
    } catch { setAddons([]); return []; }
  };

  const onVehicleChange = (vehicleId: string) => {
    const v = vehicles.find((x) => x.id === vehicleId);
    setForm((f) => ({ ...f, vehicleId, vehicleName: v?.name || '' }));
    setSelectedAddonIds([]);
    void loadAddonsForVehicle(vehicleId);
  };

  // Status change — Completed auto-stamps endAt (read-only), else clears it.
  const onStatusChange = (v: TransferBookingStatus) => {
    setForm((f) => ({
      ...f, status: v,
      endAt: v === 'Completed' ? (f.endAt || new Date().toISOString()) : '',
    }));
  };

  const save = async () => {
    setFormErr('');
    if (!form.startAt) return setFormErr('Pickup date & time is required.');
    if (!form.amount || form.amount <= 0) return setFormErr('Amount must be greater than 0.');
    if (!form.currency) return setFormErr('Currency is required.');
    if (form.status === 'Completed' && !balanced) return setFormErr('Cannot mark Completed — payments + discount must equal the total (amount + add-ons).');

    const payload = {
      customerId: form.customerId || undefined,
      customerName: form.customerName?.trim() || undefined,
      refNo: form.refNo?.trim() || undefined,
      startAt: form.startAt,
      endAt: form.status === 'Completed' ? (form.endAt || new Date().toISOString()) : undefined,
      pickupLocation: form.pickupLocation?.trim() || undefined,
      dropoffLocation: form.dropoffLocation?.trim() || undefined,
      transferTypeId: form.transferTypeId || undefined,
      transferType: form.transferType?.trim() || undefined,
      flightNo: form.flightNo?.trim() || undefined,
      passportNo: form.passportNo?.trim() || undefined,
      hotelId: form.hotelId || undefined,
      hotelName: form.hotelName?.trim() || undefined,
      phone: form.phone?.trim() || undefined,
      pax: typeof form.pax === 'number' && form.pax > 0 ? form.pax : undefined,
      luggage: typeof form.luggage === 'number' && form.luggage >= 0 ? form.luggage : undefined,
      vehicleId: form.vehicleId || undefined,
      vehicleName: form.vehicleName?.trim() || undefined,
      driverId: form.driverId || undefined,
      driverName: form.driverName?.trim() || undefined,
      bookingSource: form.bookingSource || undefined,
      srcId: form.bookingSource ? (form.srcId || undefined) : undefined,
      srcName: form.bookingSource ? (form.srcName || undefined) : undefined,
      amount: Number(form.amount),
      addonsAmount: addonsAmount,
      totalAmount: formTotal,
      currency: form.currency,
      payments: (form.payments || []).filter((p) => p.method),
      discount: Number(form.discount) || 0,
      status: form.status || 'Pending',
      notes: form.notes?.trim() || undefined,
    };
    setSaving(true);
    try {
      // 1) Save the booking (create or update) and get its id.
      let bookingId = form.id;
      if (form.id) {
        await api.patch(`/api/transfer-bookings/${form.id}`, payload);
      } else {
        const created = await api.post<{ id: string }>('/api/transfer-bookings', payload);
        bookingId = created.id;
      }
      // 2) Reconcile add-on bookings: replace all existing with the current
      //    selection (one transfer_addon_bookings row per selected add-on).
      if (bookingId) {
        try {
          const existing = await api.get<Array<{ id: string }>>(`/api/transfer-addon-bookings?transferBookingId=${encodeURIComponent(bookingId)}&take=200`);
          for (const ex of Array.isArray(existing) ? existing : []) {
            await api.delete(`/api/transfer-addon-bookings/${ex.id}`);
          }
        } catch { /* best-effort cleanup */ }
        for (const a of selectedAddons) {
          await api.post('/api/transfer-addon-bookings', {
            transferBookingId: bookingId,
            vehicleServiceAddonId: a.id,
            name: a.name,
            description: a.description || undefined,
            amount: Number(a.amount) || 0,
          });
        }
      }
      // 3) Auto-generate an invoice on create (collected amount recorded paid).
      if (!form.id && bookingId) {
        await autoInvoiceForBooking('transfer-bookings', bookingId, {
          pnr: form.refNo, name: payload.customerName, phone: form.phone, email: form.passengerEmail,
          itemName: payload.transferType || 'Transfer', pax: payload.pax,
          amount: payload.totalAmount || payload.amount, currency: payload.currency, method: form.paymentMethod,
        });
      }
      await loadList();
      setScreen('list');
    } catch (e) { setFormErr(`Save failed: ${(e as Error).message}`); }
    finally { setSaving(false); }
  };

  // partner quick-entry: payment helpers + balance (mirrors the full form).
  const pPayFor = (m: string) => (pForm.payments || []).find((p) => p.method === m);
  const pTogglePay = (m: string, on: boolean) => setPForm((f) => {
    const list = (f.payments || []).filter((p) => p.method !== m);
    if (on) list.push({ method: m, amount: 0 });
    return { ...f, payments: list };
  });
  const pSetPayAmount = (m: string, amount: number) => setPForm((f) => ({
    ...f, payments: (f.payments || []).map((p) => (p.method === m ? { ...p, amount } : p)),
  }));
  const pPaid = paidTotal(pForm.payments);
  const pBalanced = Math.abs(pPaid - (Number(pForm.amount) || 0)) < 0.009;

  // partner quick-entry save — partner + date (00:00) + amount + currency,
  // plus optional status & payments. The rest of the booking stays null.
  const savePartner = async () => {
    setPErr('');
    if (!pForm.srcId) return setPErr('Select a transfer partner.');
    if (!pForm.date) return setPErr('Date is required.');
    if (!pForm.amount || pForm.amount <= 0) return setPErr('Amount must be greater than 0.');
    if (!pForm.currency) return setPErr('Currency is required.');
    if (pForm.status === 'Completed' && !pBalanced) return setPErr('Cannot mark Completed — payments must equal the amount.');
    setPSaving(true);
    try {
      await api.post('/api/transfer-bookings', {
        bookingSource: 'online-platform', srcId: pForm.srcId, srcName: pForm.srcName,
        startAt: new Date(`${pForm.date}T00:00:00`).toISOString(),
        amount: Number(pForm.amount), addonsAmount: 0, totalAmount: Number(pForm.amount),
        currency: pForm.currency,
        status: pForm.status, payments: (pForm.payments || []).filter((p) => p.method),
      });
      await loadList();
      setScreen('list');
    } catch (e) { setPErr(`Save failed: ${(e as Error).message}`); }
    finally { setPSaving(false); }
  };

  // ---- inline create handlers ------------------------------------------
  const createCustomer = async (name: string) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 20) || 'customer';
    const rand = Math.random().toString(36).slice(2, 7);
    const created = await api.post<{ id: string; name: string }>('/api/users', {
      name, username: `${slug}.${rand}`, email: `${slug}.${rand}@tourbooking.local`, role: 'customer',
    });
    setCustomers((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, customerId: created.id, customerName: created.name }));
  };
  const createType = async (name: string) => {
    const created = await api.post<{ id: string; name: string }>('/api/service-categories', { name, serviceType: 'Transfer Service' });
    setTypes((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, transferTypeId: created.id, transferType: created.name }));
  };
  const hotelPayload = (name: string) => ({
    name, locationZone: '', starRating: 0, contactPerson: '', contactPhone: '', contactEmail: '',
    address: '', commissionRate: 0, desks: [], roomOptions: [], contractStatus: 'Active', amenities: [],
  });
  const createHotel = async (name: string) => {
    const created = await api.post<{ id: string; name: string }>('/api/hotel-vendors', hotelPayload(name));
    setHotels((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, hotelId: created.id, hotelName: created.name }));
  };
  const createSrcHotel = async (name: string) => {
    const created = await api.post<{ id: string; name: string }>('/api/hotel-vendors', hotelPayload(name));
    setHotels((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, srcId: created.id, srcName: created.name }));
  };
  const createDriver = async (name: string) => {
    const created = await api.post<{ id: string; name: string }>('/api/drivers', { name, phone: '', status: 'Available', location: '' });
    setDrivers((p) => [{ id: created.id, name: created.name }, ...p]);
    setForm((f) => ({ ...f, driverId: created.id, driverName: created.name }));
  };
  const createCurrency = async (raw: string, target: 'form' | 'partner' = 'form') => {
    const code = raw.trim().toUpperCase();
    if (!code) return;
    const existing = currencies.find((c) => c.code === code);
    if (!existing) {
      const created = await api.post<{ code: string; name: string }>('/api/currencies', { code, name: code, symbol: code, rateToQAR: 1 });
      setCurrencies((p) => [{ code: created.code, name: created.name }, ...p]);
    }
    if (target === 'partner') setPForm((f) => ({ ...f, currency: code }));
    else setForm((f) => ({ ...f, currency: code }));
  };
  // Transfer partner = Online Platforms, type airport-transfer.
  const createPartner = async (name: string, target: 'form' | 'partner' = 'form') => {
    const created = await api.post<{ id: string; name: string }>('/api/platforms', { name, type: 'airport-transfer', isActive: true, sortOrder: partners.length });
    setPartners((p) => [{ id: created.id, name: created.name }, ...p]);
    if (target === 'partner') setPForm((f) => ({ ...f, srcId: created.id, srcName: created.name }));
    else setForm((f) => ({ ...f, srcId: created.id, srcName: created.name }));
  };

  // =====================================================================
  // PARTNER QUICK-ENTRY SCREEN
  // =====================================================================
  if (screen === 'partner') {
    return (
      <div className="space-y-5 pb-10 max-w-5xl">
        <div className="flex items-center gap-3">
          <button onClick={() => setScreen('list')} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><ArrowLeft className="w-4 h-4" /></button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2"><Share2 className="w-5 h-5 text-sky-500" /> Partner Entry</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Quick transfer entry by partner — partner, date, amount, currency & payments.</p>
          </div>
        </div>
        {pErr && <div className="flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-200/60 dark:border-rose-500/20"><AlertTriangle className="w-4 h-4 shrink-0" /> {pErr}</div>}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <Card title="Transfer partner entry" icon={<Share2 className="w-4 h-4 text-sky-500" />}>
            <div className="space-y-4">
              <AddSelect
                label="Transfer partner *" icon={<Share2 className="w-3.5 h-3.5" />}
                value={pForm.srcId}
                options={partners.map((p) => ({ value: p.id, label: p.name }))}
                onSelect={(val) => { const p = partners.find((x) => x.id === val); setPForm({ ...pForm, srcId: val, srcName: p?.name || '' }); }}
                onCreate={(name) => createPartner(name, 'partner')} addLabel="partner name"
              />
              <DateField label="Date *" value={pForm.date} onChange={(v) => setPForm({ ...pForm, date: v })} />
              <div className="grid grid-cols-2 gap-3">
                <Num label="Amount *" value={pForm.amount} min={0} step={0.01} onChange={(v) => setPForm({ ...pForm, amount: Math.max(0, v) })} />
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Currency *</label>
                  <AddSelectInline
                    value={pForm.currency}
                    options={currencies.map((c) => ({ value: c.code, label: c.code }))}
                    onSelect={(val) => setPForm({ ...pForm, currency: val })}
                    onCreate={(name) => createCurrency(name, 'partner')} addLabel="code (e.g. BDT)"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Status</label>
                <select value={pForm.status} onChange={(e) => setPForm({ ...pForm, status: e.target.value as TransferBookingStatus })} className={selCls}>
                  {TRANSFER_BOOKING_STATUSES.map((s) => (
                    <option key={s} value={s} disabled={s === 'Completed' && !pBalanced}>{s}{s === 'Completed' && !pBalanced ? ' (balance first)' : ''}</option>
                  ))}
                </select>
              </div>
            </div>
          </Card>
          <Card title="Payments" icon={<Wallet className="w-4 h-4 text-sky-500" />}>
            <div className="space-y-2">
              {PAYMENT_METHODS.map((m) => {
                const line = pPayFor(m); const on = !!line;
                return (
                  <div key={m} className={`flex items-center gap-3 p-2.5 rounded-xl border ${on ? 'border-sky-300 dark:border-sky-500/40 bg-sky-50/50 dark:bg-sky-500/5' : 'border-slate-200 dark:border-slate-700'}`}>
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 w-44 cursor-pointer">
                      <input type="checkbox" checked={on} onChange={(e) => pTogglePay(m, e.target.checked)} className="accent-sky-600" /> {m}
                    </label>
                    <input type="number" min={0} step="0.01" disabled={!on} value={on ? (line?.amount ?? 0) : ''} onChange={(e) => pSetPayAmount(m, Number(e.target.value))} placeholder="0.00"
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white disabled:opacity-40 disabled:bg-slate-50 dark:disabled:bg-slate-900" />
                    <span className="text-[11px] font-mono text-slate-400 w-10">{pForm.currency}</span>
                  </div>
                );
              })}
            </div>
            <div className={`mt-3 text-[11px] font-bold ${pBalanced ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              Paid {pPaid.toFixed(2)} / {(Number(pForm.amount) || 0).toFixed(2)} {pForm.currency}
            </div>
          </Card>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={savePartner} disabled={pSaving} className="px-4 py-2.5 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-40 flex items-center gap-1.5">
            {pSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Add partner entry
          </button>
          <button onClick={() => setScreen('list')} className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">Cancel</button>
        </div>
      </div>
    );
  }

  // =====================================================================
  // FULL FORM SCREEN
  // =====================================================================
  if (screen === 'form') {
    return (
      <div className="space-y-5 pb-10">
        <div className="flex items-center gap-3">
          <button onClick={() => setScreen('list')} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><ArrowLeft className="w-4 h-4" /></button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2"><Car className="w-5 h-5 text-sky-500" /> {form.id ? 'Edit Transfer Booking' : 'New Transfer Booking'}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Pick-up &amp; drop-off transfer record.</p>
          </div>
        </div>

        {formErr && <div className="flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-200/60 dark:border-rose-500/20"><AlertTriangle className="w-4 h-4 shrink-0" /> {formErr}</div>}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-5">
            <Card title="Transfer details" icon={<Car className="w-4 h-4 text-sky-500" />}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <AddSelect label="Customer" icon={<UserRound className="w-3.5 h-3.5" />} value={form.customerId || ''}
                    options={customers.map((c) => ({ value: c.id, label: c.name }))}
                    onSelect={(val) => { const c = customers.find((x) => x.id === val); setForm({ ...form, customerId: val, customerName: c?.name || '' }); }}
                    onCreate={createCustomer} addLabel="customer name" />
                </div>
                <Text label="Reference no" value={form.refNo || ''} onChange={(v) => setForm({ ...form, refNo: v })} placeholder="e.g. TRF-10294" />
                <DateTime label="Pickup date & time *" value={toLocalInput(form.startAt)} onChange={(v) => setForm({ ...form, startAt: fromLocalInput(v) })} />
                <Text label="Pickup location" value={form.pickupLocation || ''} onChange={(v) => setForm({ ...form, pickupLocation: v })} placeholder="e.g. HIA Terminal 1" />
                <Text label="Drop-off location" value={form.dropoffLocation || ''} onChange={(v) => setForm({ ...form, dropoffLocation: v })} placeholder="e.g. Marsa Malaz Hotel" />
                <AddSelect label="Transfer type" icon={<Tag className="w-3.5 h-3.5" />} value={form.transferTypeId || ''}
                  options={types.map((t) => ({ value: t.id, label: t.name }))}
                  onSelect={(val) => { const t = types.find((x) => x.id === val); setForm({ ...form, transferTypeId: val, transferType: t?.name || '' }); }}
                  onCreate={createType} addLabel="transfer type" />
                <AddSelect label="Hotel" icon={<HotelIcon className="w-3.5 h-3.5" />} value={form.hotelId || ''}
                  options={hotels.map((h) => ({ value: h.id, label: h.name }))}
                  onSelect={(val) => { const h = hotels.find((x) => x.id === val); setForm({ ...form, hotelId: val, hotelName: h?.name || '' }); }}
                  onCreate={createHotel} addLabel="hotel name" />
                <Text label="Flight no" value={form.flightNo || ''} onChange={(v) => setForm({ ...form, flightNo: v })} placeholder="e.g. QR 702" />
                <Text label="Passport no" value={form.passportNo || ''} onChange={(v) => setForm({ ...form, passportNo: v })} />
                <Text label="Contact number" value={form.phone || ''} onChange={(v) => setForm({ ...form, phone: v })} placeholder="e.g. +974 …" />
                <Num label="Pax" value={form.pax ?? 1} min={1} step={1} onChange={(v) => setForm({ ...form, pax: Math.max(1, Math.floor(v)) })} />
                <Num label="Luggage" value={form.luggage ?? 0} min={0} step={1} onChange={(v) => setForm({ ...form, luggage: Math.max(0, Math.floor(v)) })} />
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1.5"><UsersIcon className="w-3.5 h-3.5" /> Vehicle service</label>
                  <select value={form.vehicleId || ''} onChange={(e) => onVehicleChange(e.target.value)} className={selCls}>
                    <option value="">— Select vehicle service —</option>
                    {vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                  </select>
                </div>
                <AddSelect label="Driver" icon={<UserRound className="w-3.5 h-3.5" />} value={form.driverId || ''}
                  options={drivers.map((d) => ({ value: d.id, label: d.name }))}
                  onSelect={(val) => { const d = drivers.find((x) => x.id === val); setForm({ ...form, driverId: val, driverName: d?.name || '' }); }}
                  onCreate={createDriver} addLabel="driver name" />

                {/* Booking source */}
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
                  <AddSelect label="Source hotel" icon={<HotelIcon className="w-3.5 h-3.5" />} value={form.srcId || ''}
                    options={hotels.map((h) => ({ value: h.id, label: h.name }))}
                    onSelect={(val) => { const h = hotels.find((x) => x.id === val); setForm({ ...form, srcId: val, srcName: h?.name || '' }); }}
                    onCreate={createSrcHotel} addLabel="hotel name" />
                )}
                {form.bookingSource === 'online-platform' && (
                  <AddSelect label="Transfer partner" icon={<Share2 className="w-3.5 h-3.5" />} value={form.srcId || ''}
                    options={partners.map((p) => ({ value: p.id, label: p.name }))}
                    onSelect={(val) => { const p = partners.find((x) => x.id === val); setForm({ ...form, srcId: val, srcName: p?.name || '' }); }}
                    onCreate={(name) => createPartner(name, 'form')} addLabel="partner name" />
                )}
              </div>
            </Card>

            {form.vehicleId && (
              <Card title="Vehicle service add-ons" icon={<Plus className="w-4 h-4 text-sky-500" />}>
                {addons.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">No add-ons configured for this vehicle service. Add them from Fleet &amp; Field Ops.</p>
                ) : (
                  <>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">Select none, one or more add-ons — each is booked against this transfer and added to the total.</p>
                    <div className="space-y-2">
                      {addons.map((a) => {
                        const on = selectedAddonIds.includes(a.id);
                        return (
                          <label key={a.id} className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer ${on ? 'border-sky-300 dark:border-sky-500/40 bg-sky-50/50 dark:bg-sky-500/5' : 'border-slate-200 dark:border-slate-700'}`}>
                            <input type="checkbox" checked={on} onChange={(e) => toggleAddon(a.id, e.target.checked)} className="accent-sky-600" />
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">{a.name}</div>
                              {a.description && <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{a.description}</div>}
                            </div>
                            <div className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">{(Number(a.amount) || 0).toFixed(2)} <span className="text-slate-400">{form.currency}</span></div>
                          </label>
                        );
                      })}
                    </div>
                    <div className="mt-2 text-[11px] font-bold text-sky-600 dark:text-sky-400">Add-ons total: {addonsAmount.toFixed(2)} {form.currency}</div>
                  </>
                )}
              </Card>
            )}

            <Card title="Payments" icon={<Wallet className="w-4 h-4 text-sky-500" />}>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">Tick each method used and enter how much was paid. Payments + discount must equal the <b>total</b> (amount + add-ons) before a booking can be <b>Completed</b>.</p>
              <div className="space-y-2">
                {PAYMENT_METHODS.map((m) => {
                  const line = payFor(m); const on = !!line;
                  return (
                    <div key={m} className={`flex items-center gap-3 p-2.5 rounded-xl border ${on ? 'border-sky-300 dark:border-sky-500/40 bg-sky-50/50 dark:bg-sky-500/5' : 'border-slate-200 dark:border-slate-700'}`}>
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 w-48 cursor-pointer">
                        <input type="checkbox" checked={on} onChange={(e) => togglePay(m, e.target.checked)} className="accent-sky-600" /> {m}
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

          <div className="space-y-5">
            <Card title="Amount & status" icon={<Wallet className="w-4 h-4 text-sky-500" />}>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <Num label="Amount *" value={form.amount ?? 0} min={0} step={0.01} onChange={(v) => setForm({ ...form, amount: Math.max(0, v) })} />
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Currency *</label>
                    <AddSelectInline value={form.currency || ''} options={currencies.map((c) => ({ value: c.code, label: c.code }))}
                      onSelect={(val) => setForm({ ...form, currency: val })} onCreate={(name) => createCurrency(name, 'form')} addLabel="code (e.g. BDT)" />
                  </div>
                </div>
                <Num label="Discount" value={form.discount ?? 0} min={0} step={0.01} onChange={(v) => setForm({ ...form, discount: Math.max(0, v) })} />

                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1.5">
                  <Row k="Amount (base)" v={`${formAmount.toFixed(2)} ${form.currency}`} />
                  {addonsAmount > 0 && <Row k="Add-ons" v={`${addonsAmount.toFixed(2)} ${form.currency}`} />}
                  <Row k="Total" v={`${formTotal.toFixed(2)} ${form.currency}`} />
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
                  <select value={form.status || 'Pending'} onChange={(e) => onStatusChange(e.target.value as TransferBookingStatus)} className={selCls}>
                    {TRANSFER_BOOKING_STATUSES.map((s) => (
                      <option key={s} value={s} disabled={s === 'Completed' && !balanced}>{s}{s === 'Completed' && !balanced ? ' (balance first)' : ''}</option>
                    ))}
                  </select>
                  {!balanced && <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1">Balance the payments to allow “Completed”.</p>}
                </div>

                {/* End time — read-only, auto-stamped on completion. */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">End time (auto on completion)</label>
                  <div className="w-full px-3 py-2 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                    {form.endAt ? fmtDateTime(form.endAt) : 'Sets automatically when marked Completed'}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Notes</label>
                  <textarea value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
                </div>
              </div>
            </Card>

            <div className="flex items-center gap-2">
              <button onClick={save} disabled={saving} className="flex-1 px-4 py-2.5 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-40 flex items-center justify-center gap-1.5">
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
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2"><Car className="w-5 h-5 text-sky-500" /> Transfer (Pickup &amp; Dropoff)</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Airport &amp; hotel transfer bookings — {filtered.length} record{filtered.length === 1 ? '' : 's'}.</p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2">
            <button onClick={openPartner} className="px-4 py-2 rounded-xl text-xs font-bold border border-sky-200 dark:border-sky-500/30 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/10 flex items-center gap-1.5"><Share2 className="w-4 h-4" /> Partner entry</button>
            <button onClick={openNew} className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white flex items-center gap-1.5"><Plus className="w-4 h-4" /> New transfer</button>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ref, hotel, flight, partner…" className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white" />
          </div>
          <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={selCls}>
            <option value="">All status</option>
            {TRANSFER_BOOKING_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={fType} onChange={(e) => setFType(e.target.value)} className={selCls}>
            <option value="">All transfer types</option>
            {Array.from(new Set(rows.map((r) => r.transferType || '').filter(Boolean))).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={fCurrency} onChange={(e) => setFCurrency(e.target.value)} className={selCls}>
            <option value="">All currencies</option>
            {Array.from(new Set(rows.map((r) => r.currency || '').filter(Boolean))).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={fSrc} onChange={(e) => setFSrc(e.target.value)} className={selCls}>
            <option value="">All sources</option>
            {Array.from(new Set(rows.map((r) => srcLabel(r)).filter(Boolean))).map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <div className="flex items-center gap-1.5 lg:col-span-2">
            <input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} className={`${selCls} flex-1`} title="From date" />
            <span className="text-slate-400 text-xs">–</span>
            <input type="date" value={fTo} onChange={(e) => setFTo(e.target.value)} className={`${selCls} flex-1`} title="To date" />
          </div>
          {(search || fStatus || fType || fCurrency || fSrc || fFrom || fTo) && (
            <button onClick={() => { setSearch(''); setFStatus(''); setFType(''); setFCurrency(''); setFSrc(''); setFFrom(''); setFTo(''); }} className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">Clear</button>
          )}
        </div>
      </div>

      {msg && <div className="text-xs font-medium px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">{msg}</div>}

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <div className="py-20 flex justify-center text-slate-400"><Loader2 className="w-6 h-6 animate-spin" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-100 dark:border-slate-800">
                  <th className="px-4 py-3 font-semibold">Reference</th>
                  <th className="px-4 py-3 font-semibold">Pickup</th>
                  <th className="px-4 py-3 font-semibold">Type / Flight</th>
                  <th className="px-4 py-3 font-semibold">Hotel</th>
                  <th className="px-4 py-3 font-semibold text-center">Pax/Lug</th>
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
                  const rowTotal = Number(r.totalAmount) || Number(r.amount) || 0;
                  const paid = paidTotal(r.payments) + (Number(r.discount) || 0);
                  const settled = Math.abs(paid - rowTotal) < 0.009;
                  return (
                    <tr key={r.id} className="border-b border-slate-50 dark:border-slate-800/60 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">{r.refNo || '—'}</div>
                        {r.customerName && <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.customerName}</div>}
                        {r.driverName && <div className="text-[11px] text-slate-400">Driver: {r.driverName}</div>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div>{fmtDateTime(r.startAt)}</div>
                        {r.endAt && <div className="text-[11px] text-emerald-500">done {fmtDateTime(r.endAt)}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div>{r.transferType || '—'}</div>
                        {r.flightNo && <div className="text-[11px] text-slate-400 flex items-center gap-1"><Plane className="w-3 h-3" /> {r.flightNo}</div>}
                      </td>
                      <td className="px-4 py-3">{r.hotelName || '—'}</td>
                      <td className="px-4 py-3 text-center font-mono">{r.pax ?? '—'}{typeof r.luggage === 'number' ? <span className="text-slate-400"> / {r.luggage}</span> : ''}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">{rowTotal.toFixed(2)} <span className="text-slate-400">{r.currency}</span>{(Number(r.addonsAmount) || 0) > 0 && <div className="text-[10px] text-slate-400 font-normal">incl. {(Number(r.addonsAmount) || 0).toFixed(2)} add-ons</div>}</td>
                      <td className="px-4 py-3 text-right font-mono"><span className={settled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>{paid.toFixed(2)}</span></td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {srcLabel(r) ? (
                          <div><span>{srcLabel(r)}</span><div className="text-[10px] uppercase tracking-wide text-slate-400">{srcTypeLabel(r.bookingSource)}</div></div>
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
                {pageRows.length === 0 && <tr><td colSpan={11} className="px-4 py-12 text-center text-sm text-slate-500">No transfer bookings{rows.length ? ' match these filters' : ' yet'}.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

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
// Open the native date/time picker when the field is clicked anywhere (not just
// the calendar icon). showPicker needs a user gesture, which a click provides.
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
// Date-only field (click anywhere opens the picker). Used by the partner entry.
function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{label}</label>
      <input type="date" value={value} onClick={openPicker} onChange={(e) => onChange(e.target.value)} className={`${selCls} cursor-pointer`} />
    </div>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex items-center justify-between text-slate-600 dark:text-slate-300"><span>{k}</span><span className="font-mono font-semibold text-slate-800 dark:text-white">{v}</span></div>;
}

function AddSelect({ label, icon, value, options, onSelect, onCreate, addLabel }: {
  label: string; icon?: React.ReactNode; value: string; options: Array<{ value: string; label: string }>;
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
          <button type="button" onClick={() => setAdding(true)} title={`Add new ${addLabel}`} className="shrink-0 p-2 rounded-lg border border-sky-200 dark:border-sky-500/30 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-500/10"><Plus className="w-4 h-4" /></button>
        </div>
      ) : (
        <div>
          <div className="flex items-center gap-1.5">
            <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit(); } if (e.key === 'Escape') { setAdding(false); setText(''); } }} placeholder={`New ${addLabel}`} className={`${selCls} flex-1`} />
            <button type="button" onClick={() => void submit()} disabled={busy || !text.trim()} className="shrink-0 p-2 rounded-lg bg-sky-600 text-white disabled:opacity-40" title="Create & select">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}</button>
            <button type="button" onClick={() => { setAdding(false); setText(''); setErr(''); }} className="shrink-0 p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500" title="Cancel"><X className="w-4 h-4" /></button>
          </div>
          {err && <p className="text-[11px] text-rose-500 mt-1">{err}</p>}
        </div>
      )}
    </div>
  );
}
