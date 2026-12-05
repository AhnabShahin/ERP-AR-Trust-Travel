import React, { useState, useEffect } from 'react';
import {
  X,
  Plane,
  Package,
  Car,
  User,
  Phone,
  Mail,
  Calendar,
  Clock,
  Plus,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PaymentLine } from '../../types';
import { getServiceTypeForCategory } from '../../config/appDefaults';

// The five reservation kinds the agent chooses first.
type BookingKind = 'package' | 'tour-service' | 'transfer-service' | 'custom-tour' | 'custom-transfer';
const BOOKING_KINDS: { id: BookingKind; label: string; hint: string }[] = [
  { id: 'package', label: 'Package Booking', hint: 'Multi-day holiday package' },
  { id: 'tour-service', label: 'Tour Service Booking', hint: 'Day tour / safari / activity' },
  { id: 'transfer-service', label: 'Transfer Service Booking', hint: 'Airport / city transfer' },
  { id: 'custom-tour', label: 'Custom Tour Booking', hint: 'Free-form tour (no catalogue item)' },
  { id: 'custom-transfer', label: 'Custom Transfer Booking', hint: 'Free-form transfer' },
];

export const NewBookingModal: React.FC = () => {
  const {
    packages,
    categoryServiceMap,
    closeModal,
    addBooking,
    drivers,
    fleetVehicles,
    flights,
    currencies,
    language,
    t,
  } = useApp();

  const currencyCodes: string[] = (currencies.length
    ? [...currencies].sort((a, b) => (a.code === 'QAR' ? -1 : b.code === 'QAR' ? 1 : a.code.localeCompare(b.code)))
    : [{ code: 'QAR' }]
  ).map((c) => c.code);
  const PAYMENT_METHODS = ['POS Card', 'Cash', 'Cash + Card', 'Payment Link', 'Prepaid OTA'];

  const [passengerName, setPassengerName] = useState('');
  const [passengerPhone, setPassengerPhone] = useState('+974 ');
  const [passengerEmail, setPassengerEmail] = useState('');
  const [nationality, setNationality] = useState('United Kingdom');
  const [passportNumber, setPassportNumber] = useState('');
  const [selectedPackageId, setSelectedPackageId] = useState(packages[0]?.id || 'pkg-1');
  const [paxCount, setPaxCount] = useState(2);
  // Multi-currency settlement. The first line is prefilled from the selected
  // service's own price & currency (× pax); the agent can change the amount,
  // switch currency, or add more lines (e.g. 60 GBP cash + 15 USD cash).
  const [payments, setPayments] = useState<PaymentLine[]>([
    { amount: 0, currency: 'QAR', method: 'POS Card' },
  ]);
  // True once the agent has hand-edited a payment line, so auto-prefill from the
  // service no longer overwrites their input.
  const [paymentsTouched, setPaymentsTouched] = useState(false);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const availableDrivers = drivers.filter((d) => d.status === 'Available' || d.status === 'Standby');
  const availableVehicles = fleetVehicles.filter((v) => (v.status || 'Available') === 'Available' || (v.status || 'Available') === 'Reserved');
  const [bookingDate, setBookingDate] = useState('2026-10-15');
  const [bookingTime, setBookingTime] = useState('14:30');
  const [notes, setNotes] = useState('Agent Desk Counter walk-in passenger');
  const [bookingKind, setBookingKind] = useState<BookingKind>('tour-service');
  const [customName, setCustomName] = useState('');

  const isCustom = bookingKind === 'custom-tour' || bookingKind === 'custom-transfer';

  // The catalogue service-type label a booking kind maps to.
  const kindToCatalogueType = (k: BookingKind): string =>
    k === 'package' ? 'Tour Package' : k === 'transfer-service' ? 'Transfer Service' : 'Tour Service';

  // Service-type of a catalogue package (explicit field, then category map).
  const pkgServiceType = (p: (typeof packages)[number]): string =>
    (p as { serviceType?: string }).serviceType ||
    categoryServiceMap[p.category] ||
    getServiceTypeForCategory(p.category, (p as { isMultiDay?: boolean }).isMultiDay);

  // Catalogue items shown for the chosen kind (empty for custom kinds).
  const filteredPackages = isCustom
    ? []
    : packages.filter((p) => pkgServiceType(p) === kindToCatalogueType(bookingKind));

  const selectedPkg = (!isCustom && (filteredPackages.find((p) => p.id === selectedPackageId) || filteredPackages[0])) || {
    id: 'pkg-fallback',
    name: customName || 'Custom Service',
    nameAr: '',
    priceQAR: 0,
    duration: '',
    category: '',
  };
  const selectedDriver = drivers.find((d) => d.id === selectedDriverId);
  const selectedVehicle = fleetVehicles.find((v) => v.id === selectedVehicleId);
  const flightObj = flights[0];

  // Map the chosen booking kind to the stored booking serviceType.
  const bookingServiceType: 'tour-service' | 'tour-package' | 'transfer' =
    bookingKind === 'package'
      ? 'tour-package'
      : bookingKind === 'transfer-service' || bookingKind === 'custom-transfer'
      ? 'transfer'
      : 'tour-service';

  // The service's own base price & currency, scaled by pax.
  const baseCurrency = (selectedPkg as { priceCurrency?: string }).priceCurrency || 'QAR';
  const baseAmount = (selectedPkg.priceQAR || 0) * paxCount;

  // Prefill the first payment line from the selected service (amount × pax and
  // its currency) until the agent edits the payment lines themselves.
  useEffect(() => {
    if (paymentsTouched) return;
    setPayments([{ amount: baseAmount, currency: baseCurrency, method: 'POS Card' }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPackageId, paxCount, baseAmount, baseCurrency, paymentsTouched]);

  const updateLine = (idx: number, patch: Partial<PaymentLine>) => {
    setPaymentsTouched(true);
    setPayments((lines) => lines.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };
  const addLine = () => {
    setPaymentsTouched(true);
    setPayments((lines) => [...lines, { amount: 0, currency: baseCurrency, method: 'Cash' }]);
  };
  const removeLine = (idx: number) => {
    setPaymentsTouched(true);
    setPayments((lines) => (lines.length > 1 ? lines.filter((_, i) => i !== idx) : lines));
  };

  // Totals grouped by currency (different currencies are never summed together).
  const totalsByCurrency = payments.reduce<Record<string, number>>((acc, l) => {
    const cur = l.currency || 'QAR';
    acc[cur] = (acc[cur] || 0) + (Number(l.amount) || 0);
    return acc;
  }, {});

  // Primary line mirrors onto the legacy booking fields for back-compat.
  const primaryLine = payments[0] || { amount: baseAmount, currency: baseCurrency, method: 'POS Card' };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passengerName.trim()) return;

    const pnr = `ART-QA-${Math.floor(1000 + Math.random() * 9000)}`;

    addBooking({
      pnr,
      passengerName,
      passengerPhone,
      passengerEmail: passengerEmail || `${passengerName.toLowerCase().replace(/\s+/g, '.')}@traveler.com`,
      nationality,
      passportNumber,
      flightNumber: flightObj.flightNumber,
      arrivalAirport: 'Hamad Int’l Airport (DOH)',
      arrivalTime: flightObj.estimatedArrival,
      terminalGate: `Gate ${flightObj.gate} / Belt ${flightObj.carousel}`,
      pickupBay: 'Pickup Bay 3',
      packageId: isCustom ? '' : selectedPkg.id,
      packageName: isCustom ? (customName || 'Custom Service') : selectedPkg.name,
      packageNameAr: selectedPkg.nameAr,
      paxCount,
      totalQAR: Number(primaryLine.amount) || 0,
      paymentCurrency: primaryLine.currency as never,
      paymentMethod: primaryLine.method as never,
      payments: payments.map((l) => ({ ...l, amount: Number(l.amount) || 0 })),
      driverId: selectedDriver?.id,
      driverName: selectedDriver?.name,
      driverPhone: selectedDriver?.phone,
      vehicleId: selectedVehicle?.id,
      vehicleName: selectedVehicle?.name,
      vehiclePlate: selectedVehicle?.plateNumber,
      serviceType: bookingServiceType,
      leadType: bookingServiceType === 'transfer' ? 'fleet' : bookingServiceType === 'tour-package' ? 'package' : 'tour',
      tripStatus: 'Scheduled',
      qrStatus: 'checked-in',
      qrCodeUrl: `https://artrust.qa/voucher/${pnr}`,
      voucherSent: false,
      bookingDate,
      bookingTime,
      notes,
      source: 'Agent Desk',
    });

    closeModal();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <Plane className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {language === 'ar' ? 'إنشاء حجز مكتب وكيل / استلام وفود' : 'New Agent Desk Reservation & Driver'}
              </h3>
              <p className="text-[12px] text-slate-500 font-mono">
                Agent Desk Station · Doha, Qatar
              </p>
            </div>
          </div>
          <button
            onClick={closeModal}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Content */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Booking Type Chooser */}
          <div className="space-y-2">
            <h4 className="text-[12px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-emerald-500" />
              <span>Booking Type</span>
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {BOOKING_KINDS.map((k) => {
                const active = bookingKind === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => { setBookingKind(k.id); setSelectedPackageId(''); setPaymentsTouched(false); }}
                    className={`text-left p-2.5 rounded-xl border transition-all ${
                      active
                        ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30 shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="font-bold text-slate-900 dark:text-white leading-tight">{k.label}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{k.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Passenger Information */}
          <div className="space-y-3">
            <h4 className="text-[12px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-blue-500" />
              <span>Passenger & Contact Information</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Full Name (as on Passport) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Captain James Vance"
                  value={passengerName}
                  onChange={(e) => setPassengerName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  WhatsApp / Mobile Number *
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3" />
                  <input
                    type="tel"
                    required
                    placeholder="+974 5500 0000"
                    value={passengerPhone}
                    onChange={(e) => setPassengerPhone(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none rtl:pl-3 rtl:pr-9"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Passenger Email (Optional)
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3" />
                  <input
                    type="email"
                    placeholder="passenger@airline.com"
                    value={passengerEmail}
                    onChange={(e) => setPassengerEmail(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none rtl:pl-3 rtl:pr-9"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Nationality / Passport Origin
                </label>
                <input
                  type="text"
                  value={nationality}
                  onChange={(e) => setNationality(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Package Selection */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h4 className="text-[12px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-emerald-500" />
              <span>Package Selection</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Passport Number
                </label>
                <input
                  type="text"
                  value={passportNumber}
                  onChange={(e) => setPassportNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. A1234567"
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none font-mono placeholder:text-slate-400 placeholder:font-sans"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Number of Passengers (PAX)
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 6].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setPaxCount(num)}
                      className={`flex-1 py-1.5 rounded-lg border font-mono font-bold transition-all ${
                        paxCount === num
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-blue-500" />
                  <span>Tour / Service Booking Date *</span>
                </label>
                <input
                  type="date"
                  required
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono font-medium focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  <span>Scheduled Pickup Time *</span>
                </label>
                <input
                  type="time"
                  required
                  value={bookingTime}
                  onChange={(e) => setBookingTime(e.target.value)}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono font-bold focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                />
              </div>
            </div>

            {isCustom ? (
              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  {bookingKind === 'custom-transfer' ? 'Custom Transfer Description *' : 'Custom Tour Description *'}
                </label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={bookingKind === 'custom-transfer' ? 'e.g. Private night transfer HIA → Lusail' : 'e.g. Bespoke private desert experience'}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-400">Enter the collected amount in the payment lines below.</p>
              </div>
            ) : (
            <div>
              <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                Select {kindToCatalogueType(bookingKind)}
              </label>
              {filteredPackages.length === 0 && (
                <p className="text-[12px] text-amber-600 dark:text-amber-400 mb-1">No catalogue items for this type — use a Custom booking instead.</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                {filteredPackages.map((pkg) => {
                  const isSelected = selectedPkg.id === pkg.id;
                  return (
                    <div
                      key={pkg.id}
                      onClick={() => setSelectedPackageId(pkg.id)}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-all ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="font-semibold text-slate-900 dark:text-white leading-tight">
                          {pkg.name}
                        </span>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                          {(pkg as { priceCurrency?: string }).priceCurrency || 'QAR'} {pkg.priceQAR}
                        </span>
                      </div>
                      <span className="mt-1 inline-block text-[11px] text-slate-400 font-mono">
                        {pkg.duration} · {pkg.category}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            )}
          </div>

          {/* Driver & Payment Settlement */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h4 className="text-[12px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Car className="w-3.5 h-3.5 text-blue-500" />
              <span>Driver Allocation & Multi-Currency Tender</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                    Assign Driver <span className="text-slate-400 font-normal">(available only — optional)</span>
                  </label>
                  <select
                    value={selectedDriverId}
                    onChange={(e) => setSelectedDriverId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                  >
                    <option value="">— No driver (assign later) —</option>
                    {availableDrivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}{d.driverType === 'third-party' ? ' (3rd-party)' : ''} · {d.status}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                    Assign Vehicle <span className="text-slate-400 font-normal">(available only — optional)</span>
                  </label>
                  <select
                    value={selectedVehicleId}
                    onChange={(e) => setSelectedVehicleId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                  >
                    <option value="">— No vehicle —</option>
                    {availableVehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}{v.plateNumber ? ` · ${v.plateNumber}` : ''} · {v.status || 'Available'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-300 font-medium mb-1">
                  Payment Lines
                  <span className="text-slate-400 font-normal"> — prefilled from service ({baseCurrency} {baseAmount.toLocaleString()})</span>
                </label>
                <div className="space-y-2">
                  {payments.map((line, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={line.amount}
                        onChange={(e) => updateLine(idx, { amount: Number(e.target.value) })}
                        placeholder="Amount"
                        className="w-24 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 font-mono font-bold text-slate-900 dark:text-white focus:outline-none"
                      />
                      <select
                        value={line.currency}
                        onChange={(e) => updateLine(idx, { currency: e.target.value })}
                        className="w-20 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-2 font-mono font-bold text-slate-900 dark:text-white focus:outline-none"
                      >
                        {currencyCodes.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <select
                        value={line.method}
                        onChange={(e) => updateLine(idx, { method: e.target.value })}
                        className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-2 text-slate-900 dark:text-white focus:outline-none"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => removeLine(idx)}
                        disabled={payments.length <= 1}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 disabled:cursor-not-allowed transition-colors shrink-0"
                        title="Remove this payment line"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={addLine}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 hover:text-blue-600 hover:border-blue-400 text-[12px] font-bold transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add another payment line</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Settlement Summary — totals grouped per currency (never summed across). */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
              <div className="flex items-center justify-between">
                <span className="text-[12px] text-slate-500 font-medium">Total Collected (by currency):</span>
                <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5">
                  {Object.entries(totalsByCurrency).map(([cur, amt]) => (
                    <span key={cur} className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {amt.toLocaleString()} {cur}
                    </span>
                  ))}
                </div>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Different currencies are listed separately — no exchange rate is applied.
              </p>
            </div>
          </div>

          {/* Form Actions */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={closeModal}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold shadow-md shadow-emerald-600/20 active:scale-95"
            >
              Issue QR Boarding Pass & Confirm
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
