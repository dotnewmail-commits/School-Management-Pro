import { VoucherTemplateId } from '../types';

export interface VoucherTemplateMeta {
  id: VoucherTemplateId;
  name: string;
  regionTag: string;
  description: string;
  headerBg: string;
  headerText: string;
  borderColor: string;
  accentBg: string;
  accentText: string;
  badgeBg: string;
  badgeText: string;
  tableStripe: string;
  totalBg: string;
  totalText: string;
}

export const VOUCHER_TEMPLATES: VoucherTemplateMeta[] = [
  {
    id: 'classic',
    name: 'Classic Pakistani School (Current)',
    regionTag: 'Pakistani Traditional',
    description: 'Original black-bordered bank challan with classic uppercase header and compact ledger grid.',
    headerBg: '#ffffff',
    headerText: '#000000',
    borderColor: '#000000',
    accentBg: '#000000',
    accentText: '#ffffff',
    badgeBg: '#000000',
    badgeText: '#ffffff',
    tableStripe: '#ffffff',
    totalBg: '#f1f5f9',
    totalText: '#000000',
  },
  {
    id: 'beacon_modern',
    name: 'Modern Private School (Navy)',
    regionTag: 'Pakistani Modern',
    description: 'Beaconhouse / Roots-inspired navy header banner, rounded copy pill, and striped fee rows.',
    headerBg: '#1e3a8a',
    headerText: '#ffffff',
    borderColor: '#1e3a8a',
    accentBg: '#eff6ff',
    accentText: '#1e3a8a',
    badgeBg: '#1d4ed8',
    badgeText: '#ffffff',
    tableStripe: '#f8fafc',
    totalBg: '#dbeafe',
    totalText: '#1e3a8a',
  },
  {
    id: 'islamic_emerald',
    name: 'Crescent Heritage (Emerald)',
    regionTag: 'Pakistani Heritage',
    description: 'Deep emerald-green crest banner with amber due-date highlight and structured bank strip.',
    headerBg: '#065f46',
    headerText: '#ffffff',
    borderColor: '#065f46',
    accentBg: '#ecfdf5',
    accentText: '#065f46',
    badgeBg: '#047857',
    badgeText: '#ffffff',
    tableStripe: '#f0fdf4',
    totalBg: '#d1fae5',
    totalText: '#064e3b',
  },
  {
    id: 'british_international',
    name: 'British / Cambridge Invoice',
    regionTag: 'International Style',
    description: 'Minimalist charcoal-slate international school tuition invoice with clean structured grid.',
    headerBg: '#0f172a',
    headerText: '#ffffff',
    borderColor: '#334155',
    accentBg: '#f1f5f9',
    accentText: '#0f172a',
    badgeBg: '#334155',
    badgeText: '#ffffff',
    tableStripe: '#f8fafc',
    totalBg: '#e2e8f0',
    totalText: '#0f172a',
  },
  {
    id: 'ib_royal',
    name: 'IB Royal Academy (Maroon)',
    regionTag: 'International Crest',
    description: 'Deep royal maroon academic header with formal term badge and double-accent summary.',
    headerBg: '#7f1d1d',
    headerText: '#ffffff',
    borderColor: '#7f1d1d',
    accentBg: '#fef2f2',
    accentText: '#7f1d1d',
    badgeBg: '#991b1b',
    badgeText: '#ffffff',
    tableStripe: '#fffbfb',
    totalBg: '#fee2e2',
    totalText: '#7f1d1d',
  },
];

export function getVoucherTemplate(id?: string): VoucherTemplateMeta {
  return VOUCHER_TEMPLATES.find((t) => t.id === id) || VOUCHER_TEMPLATES[0];
}
