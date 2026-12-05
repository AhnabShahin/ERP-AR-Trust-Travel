export interface ServiceItem {
  id: string;
  slug: string;
  title: string;
  titleAr: string;
  badge: string;
  iconName: 'Plane' | 'Building2' | 'FileCheck2' | 'ShieldCheck' | 'Award' | 'Compass';
  shortDescription: string;
  heroImage: string;
  startingPriceQAR: number;
  rateType: string;
  overview: string;
  overviewAr?: string;
  highlights: string[];
  inclusions: string[];
  whyChooseUs: Array<{ title: string; desc: string }>;
  processSteps: Array<{ step: string; title: string; desc: string }>;
  faqs: Array<{ q: string; a: string }>;
  inquiryConfig: {
    serviceTypeLabel: string;
    options: string[];
    defaultOption: string;
    dateLabel: string;
    paxLabel: string;
    notesPrompt: string;
  };
}

export const SERVICES_CATALOG: ServiceItem[] = [];

export function getServiceBySlug(slug: string): ServiceItem | undefined {
  const clean = slug.toLowerCase().replace(/^\/+|\/+$/g, '').trim();
  return SERVICES_CATALOG.find(
    (s) => s.slug === clean || s.id === clean || s.slug.includes(clean)
  );
}
