// =====================================================================
// App defaults — functional configuration (NOT demo data). These are the
// fallbacks the app needs before the live settings/currency APIs hydrate:
// the category → service-type mapping, default exchange rates, a neutral
// (zeroed) shift drawer, and a minimal currency list for the public switcher.
// No fake bookings / drivers / hotels / users live here.
// =====================================================================

import type { CurrencyItem, ExchangeRates, ServiceMainType, ShiftDrawer } from '../types';

export const INITIAL_RATES: ExchangeRates = {
  USD: 3.64, // Qatar Central Bank fixed peg
  EUR: 3.96,
  GBP: 4.74,
  SAR: 0.99,
  lastUpdated: 'Qatar Central Bank (QCB)',
};

export const DEFAULT_SERVICE_TYPE_CATEGORIES: Record<ServiceMainType, string[]> = {
  'Tour Service': [
    'Desert Safari',
    'City Tour',
    'Cultural',
    'Private Luxury',
    'Dhow Marina Cruise',
    'Luxury Yacht & Marine',
    'Extreme Dune Bashing',
  ],
  'Tour Package': [
    'Holiday Package',
    'Multi-Day Tour',
    'Family Adventure Package',
    'Luxury Stopover Package',
  ],
  'Transfer Service': [
    'Airport Transit',
    'VIP Driver',
    'Transit Express',
    'Airport Limousine',
  ],
};

export const INITIAL_CATEGORY_SERVICE_MAP: Record<string, ServiceMainType> = {
  'Desert Safari': 'Tour Service',
  'City Tour': 'Tour Service',
  'Cultural': 'Tour Service',
  'Private Luxury': 'Tour Service',
  'Dhow Marina Cruise': 'Tour Service',
  'Luxury Yacht & Marine': 'Tour Service',
  'Extreme Dune Bashing': 'Tour Service',
  'Holiday Package': 'Tour Package',
  'Multi-Day Tour': 'Tour Package',
  'Family Adventure Package': 'Tour Package',
  'Luxury Stopover Package': 'Tour Package',
  'Airport Transit': 'Transfer Service',
  'VIP Driver': 'Transfer Service',
  'Transit Express': 'Transfer Service',
  'Airport Limousine': 'Transfer Service',
};

export const getServiceTypeForCategory = (category: string, isMultiDay?: boolean): ServiceMainType => {
  if (isMultiDay || category === 'Holiday Package' || category.toLowerCase().includes('package')) {
    return 'Tour Package';
  }
  const cat = category.toLowerCase();
  const transferKeywords = ['airport transit', 'vip driver', 'transit express', 'transfer', 'driver', 'limousine'];
  if (transferKeywords.some((k) => cat.includes(k))) {
    return 'Transfer Service';
  }
  return 'Tour Service';
};

export const INITIAL_PACKAGE_CATEGORIES: string[] = [
  'Desert Safari',
  'City Tour',
  'Cultural',
  'Private Luxury',
  'Dhow Marina Cruise',
  'Luxury Yacht & Marine',
  'Extreme Dune Bashing',
  'Holiday Package',
  'Multi-Day Tour',
  'Family Adventure Package',
  'Airport Transit',
  'VIP Driver',
  'Transit Express',
  'Airport Limousine',
];

// Neutral shift drawer — a zeroed shape used only until the live settings API
// provides the real drawer. No demo cash balances.
export const INITIAL_SHIFT_DRAWER: ShiftDrawer = {
  counterId: '',
  counterName: '',
  counterNameAr: '',
  agentName: '',
  shiftStartTime: '',
  shiftEndTime: '',
  openingCash: { QAR: 0, USD: 0, EUR: 0, GBP: 0 },
  currentCashDrawer: { QAR: 0, USD: 0, EUR: 0, GBP: 0 },
  systemExpected: { QAR: 0, USD: 0, EUR: 0, GBP: 0 },
  posCardTotalQAR: 0,
  paymentLinkTotalQAR: 0,
  transactionsCount: 0,
  status: 'Active',
};

// Minimal currency list for the public website switcher before the live
// /api/currencies catalog loads. Pegs only — no bank accounts or vault balances.
export const INITIAL_CURRENCIES: CurrencyItem[] = [
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'ر.ق', rateToQAR: 1.0, isPegged: true, bankAccount: '', cashVaultBalance: 0 },
  { code: 'USD', name: 'US Dollar', symbol: '$', rateToQAR: 3.64, isPegged: true, bankAccount: '', cashVaultBalance: 0 },
  { code: 'EUR', name: 'Euro', symbol: '€', rateToQAR: 3.96, isPegged: false, bankAccount: '', cashVaultBalance: 0 },
  { code: 'GBP', name: 'British Pound', symbol: '£', rateToQAR: 4.74, isPegged: false, bankAccount: '', cashVaultBalance: 0 },
];
