export type SocialContributionCategory =
  | 'health_blood'
  | 'education_scholarship'
  | 'disaster_relief'
  | 'environment_cleanliness'
  | 'skill_empowerment'
  | 'community_infrastructure'
  | 'other';

export type SocialContributionStatus = 'published' | 'draft' | 'hidden_by_admin';

export interface SocialCategoryDef {
  value: SocialContributionCategory;
  ne: string;
  en: string;
  shortNe: string;
  shortEn: string;
  color: string;
  bg: string;
  border: string;
}

export const SOCIAL_CONTRIBUTION_CATEGORIES: SocialCategoryDef[] = [
  {
    value: 'health_blood',
    ne: 'रक्तदान तथा स्वास्थ्य शिविर',
    en: 'Blood Donation & Health Camp',
    shortNe: 'स्वास्थ्य/रक्तदान',
    shortEn: 'Health & Blood',
    color: '#B91C1C',
    bg: '#FEF2F2',
    border: '#FECACA',
  },
  {
    value: 'education_scholarship',
    ne: 'शिक्षा तथा छात्रवृत्ति',
    en: 'Education & Scholarships',
    shortNe: 'शिक्षा/छात्रवृत्ति',
    shortEn: 'Education',
    color: '#1D4E89',
    bg: '#EFF6FF',
    border: '#BFDBFE',
  },
  {
    value: 'disaster_relief',
    ne: 'विपद् राहत तथा मानवीय सहयोग',
    en: 'Disaster Relief & Humanitarian Aid',
    shortNe: 'विपद् राहत',
    shortEn: 'Relief',
    color: '#C2410C',
    bg: '#FFF7ED',
    border: '#FED7AA',
  },
  {
    value: 'environment_cleanliness',
    ne: 'सरसफाइ, वृक्षारोपण र वातावरण',
    en: 'Environment, Cleanliness & Tree Plantation',
    shortNe: 'वातावरण/सरसफाइ',
    shortEn: 'Environment',
    color: '#0F6B46',
    bg: '#ECFDF5',
    border: '#A7F3D0',
  },
  {
    value: 'skill_empowerment',
    ne: 'सीप तालिम, महिला र युवा सशक्तीकरण',
    en: 'Skills, Women & Youth Empowerment',
    shortNe: 'तालिम/सशक्तीकरण',
    shortEn: 'Empowerment',
    color: '#6D28D9',
    bg: '#F5F3FF',
    border: '#DDD6FE',
  },
  {
    value: 'community_infrastructure',
    ne: 'सामुदायिक पूर्वाधार तथा सेवा',
    en: 'Community Infrastructure & Services',
    shortNe: 'सामुदायिक पूर्वाधार',
    shortEn: 'Infrastructure',
    color: '#92400E',
    bg: '#FFFBEB',
    border: '#FDE68A',
  },
  {
    value: 'other',
    ne: 'अन्य सामाजिक योगदान',
    en: 'Other Social Contribution',
    shortNe: 'अन्य योगदान',
    shortEn: 'Other',
    color: '#374151',
    bg: '#F3F4F6',
    border: '#E5E7EB',
  },
];

export const SOCIAL_CATEGORY_MAP: Record<SocialContributionCategory, SocialCategoryDef> =
  SOCIAL_CONTRIBUTION_CATEGORIES.reduce((acc, item) => {
    acc[item.value] = item;
    return acc;
  }, {} as Record<SocialContributionCategory, SocialCategoryDef>);

export function isValidSocialCategory(value: string): value is SocialContributionCategory {
  return value in SOCIAL_CATEGORY_MAP;
}

export function getSocialCategoryDef(value: string): SocialCategoryDef {
  if (isValidSocialCategory(value)) return SOCIAL_CATEGORY_MAP[value];
  return SOCIAL_CATEGORY_MAP.other;
}

export interface SocialContributionRecord {
  id: string;
  cooperative_id: string;
  title: string;
  category: SocialContributionCategory;
  activity_date: string; // YYYY-MM-DD
  province: string;
  district: string;
  municipality: string;
  ward_number: string | null;
  description: string;
  beneficiaries_count: number | null;
  estimated_amount_npr: number | null;
  volunteer_count: number | null;
  photos: string[];
  reference_url: string | null;
  status: SocialContributionStatus;
  is_self_declared: true;
  declared_at: string | null;
  hidden_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicSocialContribution extends SocialContributionRecord {
  cooperative_name_ne: string;
  cooperative_name_en: string;
  cooperative_slug: string;
  cooperative_logo_url: string | null;
  cooperative_type: string | null;
}

export interface SocialImpactSummary {
  total_activities: number;
  participating_cooperatives: number;
  total_beneficiaries: number;
  total_estimated_amount_npr: number;
  total_volunteers: number;
}
