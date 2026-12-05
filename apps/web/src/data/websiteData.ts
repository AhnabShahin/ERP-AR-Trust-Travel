import { FleetVehicle, TourPackage } from '../types';
import {
  mercedesVClass,
  toyotaLandCruiser,
  kiaK5,
  bestuneB70,
  hyundaiStaria,
  kiaCarnival,
  toyotaVeloz,
  mitsubishiXpander,
  toyotaCoaster,
  luxuryCoachBus,
  kiaCarens,
  changanSedan,
} from '../assets/cars';

export type { FleetVehicle };

export interface WebsiteTour {
  id: string;
  title: string;
  titleAr?: string;
  category: 'Desert Safari' | 'City Tour' | 'Airport Transit' | 'Sea Tour' | 'Private Luxury';
  duration: string;
  groupSize: string;
  rating: number;
  reviewCount: number;
  priceQAR: number;
  badge?: string;
  image: string;
  description: string;
  includes: string[];
  departure: string;
}

export function getSyncedFleet(customFleet?: FleetVehicle[]): FleetVehicle[] {
  // DB-driven: empty fleet table → no vehicles shown on the website.
  if (customFleet && customFleet.length > 0) {
    return customFleet.filter((v) => v.showOnWebsite !== false);
  }
  return [];
}

export interface MultiDayPackage {
  id: string;
  title: string;
  days: number;
  nights: number;
  priceQAR: number;
  tagline: string;
  highlights: string[];
  included: string[];
  excluded: string[];
  badge?: string;
  image: string;
}

export interface ReviewItem {
  id: string;
  author: string;
  country: string;
  rating: number;
  date: string;
  tour: string;
  comment: string;
  avatar: string;
}

export const WEBSITE_TOURS: WebsiteTour[] = [];

export const WEBSITE_FLEET: FleetVehicle[] = [];

export const MULTI_DAY_PACKAGES: MultiDayPackage[] = [];

export const CUSTOMER_REVIEWS: ReviewItem[] = [];

export const CORE_SERVICES = [];

export interface ExperienceItem {
  id: string;
  title: string;
  titleAr?: string;
  category: string;
  priceQAR: number;
  duration?: string;
  image: string;
  badge?: string;
  rateType?: string;
  description?: string;
  includes?: string[];
  type: 'tour' | 'fleet' | 'package' | 'service';
}

/**
 * Synchronize website tours with dynamic packages from AppContext (Dashboard Catalog).
 * Any edits made in the Dashboard are immediately reflected on the frontend.
 */
export function getSyncedWebsiteTours(packages?: TourPackage[]): WebsiteTour[] {
  // DB-driven: the website shows exactly what the database holds. An empty /
  // unseeded catalogue yields an empty list (run `npm run db:seed` for demo
  // data). WEBSITE_TOURS is only used to enrich matching rows (images, etc.).
  if (!packages || packages.length === 0) return [];

  // Filter packages that are tours (not multi-day holiday packages)
  const tourPkgs = packages.filter((p) => !p.isMultiDay && p.category !== 'Holiday Package');

  if (tourPkgs.length === 0) return [];

  return tourPkgs.map((p) => {
    const staticMatch = WEBSITE_TOURS.find(
      (st) => st.id === p.id || st.title.toLowerCase() === p.name.toLowerCase()
    );

    const catMap: Record<string, WebsiteTour['category']> = {
      'City Tour': 'City Tour',
      'Desert Safari': 'Desert Safari',
      'Airport Transit': 'Airport Transit',
      'Private Luxury': 'Private Luxury',
      'Sea Tour': 'Sea Tour',
    };

    return {
      id: p.id,
      title: p.name,
      titleAr: p.nameAr,
      category: (catMap[p.category] || staticMatch?.category || 'City Tour') as WebsiteTour['category'],
      duration: p.duration || staticMatch?.duration || '4 Hours',
      groupSize: p.groupSize || staticMatch?.groupSize || '1 - 10 Guests',
      rating: p.rating ?? staticMatch?.rating ?? 4.9,
      reviewCount: p.reviewCount ?? staticMatch?.reviewCount ?? 120,
      priceQAR: p.priceQAR,
      badge: p.badge || staticMatch?.badge,
      image:
        p.image ||
        staticMatch?.image ||
        'https://artrusttravel.com/wp-content/uploads/2026/01/Half-Day-City-Tour-With-Dhow-Boat-Cruise-Adventure-1000x1000.jpg',
      description: p.description || staticMatch?.description || '',
      includes: p.includes && p.includes.length > 0 ? p.includes : staticMatch?.includes || [],
      departure: p.departure || staticMatch?.departure || 'Daily departures',
    };
  });
}

/**
 * Synchronize holiday packages with dynamic packages from AppContext (Dashboard Catalog).
 */
export function getSyncedHolidayPackages(packages?: TourPackage[]): MultiDayPackage[] {
  // DB-driven: empty catalogue → no holiday packages shown.
  if (!packages || packages.length === 0) return [];

  const holidayPkgs = packages.filter((p) => p.isMultiDay || p.category === 'Holiday Package');

  if (holidayPkgs.length === 0) return [];

  return holidayPkgs.map((p) => {
    const staticMatch = MULTI_DAY_PACKAGES.find(
      (sp) => sp.id === p.id || sp.title.toLowerCase() === p.name.toLowerCase()
    );
    return {
      id: p.id,
      title: p.name,
      days: p.days || staticMatch?.days || 3,
      nights: p.nights || staticMatch?.nights || 2,
      priceQAR: p.priceQAR,
      tagline: p.description || staticMatch?.tagline || '',
      highlights:
        p.highlights && p.highlights.length > 0
          ? p.highlights
          : staticMatch?.highlights || [
              'Day 1: Airport VIP reception & Doha city orientation',
              'Day 2: Full-day desert safari or cultural excursion',
            ],
      included:
        p.includes && p.includes.length > 0
          ? p.includes
          : staticMatch?.included || ['Luxury Hotel Stay', 'Private Airport Transfers', 'Daily Breakfast'],
      excluded:
        p.excluded && p.excluded.length > 0
          ? p.excluded
          : staticMatch?.excluded || ['International Airfare', 'Personal Expenses'],
      badge: p.badge || staticMatch?.badge,
      image:
        p.image ||
        staticMatch?.image ||
        'https://artrusttravel.com/wp-content/uploads/2026/01/Doha-Desert-Safari_-Dune-Bashing-Inland-Sea-Adventure-2-1000x1000.jpg',
    };
  });
}

export function getAllExperienceItems(
  customPackages?: TourPackage[],
  customFleet?: FleetVehicle[]
): ExperienceItem[] {
  const dynamicTours = getSyncedWebsiteTours(customPackages);
  const dynamicPkgs = getSyncedHolidayPackages(customPackages);

  const tours: ExperienceItem[] = dynamicTours.map((t) => ({
    id: t.id,
    title: t.title,
    titleAr: t.titleAr,
    category: t.category,
    priceQAR: t.priceQAR,
    duration: t.duration,
    image: t.image,
    badge: t.badge,
    rateType: 'per person',
    description: t.description,
    includes: t.includes,
    type: 'tour',
  }));

  const dynamicFleet = getSyncedFleet(customFleet);
  const fleet: ExperienceItem[] = dynamicFleet.map((f) => ({
    id: f.id,
    title: f.name,
    category: f.category,
    priceQAR: f.priceQAR,
    duration: `${f.passengers} Passengers • ${f.luggage} Luggage`,
    image: f.image,
    badge: f.idealFor,
    rateType: f.rateType,
    description: `Private driver service in Qatar with ${f.name}. Includes airport meet & greet and fuel.`,
    includes: f.features,
    type: 'fleet',
  }));

  const pkgs: ExperienceItem[] = dynamicPkgs.map((p) => ({
    id: p.id,
    title: p.title,
    category: 'Holiday Package',
    priceQAR: p.priceQAR,
    duration: `${p.days} Days / ${p.nights} Nights`,
    image: p.image,
    badge: p.badge,
    rateType: 'complete package',
    description: p.tagline,
    includes: p.included,
    type: 'package',
  }));

  const svcs: ExperienceItem[] = CORE_SERVICES.map((s) => ({
    id: s.id,
    title: s.title,
    titleAr: s.titleAr,
    category: 'Travel Service',
    priceQAR: 200,
    duration: 'Custom Request',
    image: 'https://artrusttravel.com/wp-content/uploads/al_opt_content/IMAGE/artrusttravel.com/wp-content/uploads/2026/02/AR-Trust-Travel-Hero-Slider-2.webp.bv.webp',
    badge: 'Concierge Assistance',
    rateType: 'starting from',
    description: s.description,
    includes: s.benefits,
    type: 'service',
  }));

  return [...tours, ...fleet, ...pkgs, ...svcs];
}

export function findExperienceItem(
  idOrTitle?: string,
  customPackages?: TourPackage[],
  customFleet?: FleetVehicle[]
): ExperienceItem {
  const all = getAllExperienceItems(customPackages, customFleet);
  if (!idOrTitle) return all[1] || all[0];
  const exact = all.find((item) => item.id === idOrTitle);
  if (exact) return exact;
  const byTitle = all.find((item) => item.title.toLowerCase().includes(idOrTitle.toLowerCase()));
  if (byTitle) return byTitle;
  return all[1] || all[0];
}

