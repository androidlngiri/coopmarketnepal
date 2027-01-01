export type OrgCategoryGroup = 'cooperative' | 'producer_group' | 'enterprise_farm';

export interface OrganizationTypeDef {
  value: string;
  ne: string;
  en: string;
  group: OrgCategoryGroup;
  /** True for formal entities where registration number & authority are standard */
  requiresFormalReg: boolean;
  /** True for legacy values kept in DB & directory compatibility but optionally hidden from primary selector if superseded */
  isLegacy?: boolean;
  regNoLabelNe: string;
  regNoLabelEn: string;
  regNoPlaceholder: string;
  regAuthorityLabelNe: string;
  regAuthorityLabelEn: string;
  regAuthorityPlaceholderNe: string;
  regAuthorityPlaceholderEn: string;
  regDateLabelNe: string;
  regDateLabelEn: string;
  repTitleNe: string;
  repTitleEn: string;
}

export const PRIMARY_ORG_TYPES: OrganizationTypeDef[] = [
  {
    value: 'producer_cooperative',
    ne: 'उत्पादक सहकारी',
    en: 'Producer Cooperatives',
    group: 'cooperative',
    requiresFormalReg: true,
    regNoLabelNe: 'सहकारी दर्ता नं.',
    regNoLabelEn: 'Cooperative Reg. No.',
    regNoPlaceholder: 'उदा: COOP-2075-112',
    regAuthorityLabelNe: 'दर्ता गर्ने निकाय',
    regAuthorityLabelEn: 'Registration Authority',
    regAuthorityPlaceholderNe: 'सहकारी विभाग / प्रदेश / स्थानीय तह',
    regAuthorityPlaceholderEn: 'Department / Province / Municipality Cooperative Office',
    regDateLabelNe: 'दर्ता मिति (ई.सं.)',
    regDateLabelEn: 'Registration Date (AD)',
    repTitleNe: 'अध्यक्ष / प्रबन्धक',
    repTitleEn: 'Chairperson / Manager',
  },
  {
    value: 'marketing_cooperative',
    ne: 'बजारीकरण सहकारी',
    en: 'Marketing Cooperatives',
    group: 'cooperative',
    requiresFormalReg: true,
    regNoLabelNe: 'सहकारी दर्ता नं.',
    regNoLabelEn: 'Cooperative Reg. No.',
    regNoPlaceholder: 'उदा: MKT-COOP-2078-45',
    regAuthorityLabelNe: 'दर्ता गर्ने निकाय',
    regAuthorityLabelEn: 'Registration Authority',
    regAuthorityPlaceholderNe: 'सहकारी विभाग / स्थानीय तह सहकारी शाखा',
    regAuthorityPlaceholderEn: 'Cooperative Division / Local Level',
    regDateLabelNe: 'दर्ता मिति (ई.सं.)',
    regDateLabelEn: 'Registration Date (AD)',
    repTitleNe: 'अध्यक्ष / बजार प्रबन्धक',
    repTitleEn: 'Chairperson / Marketing Manager',
  },
  {
    value: 'agriculture',
    ne: 'कृषि सहकारी',
    en: 'Agricultural Cooperatives',
    group: 'cooperative',
    requiresFormalReg: true,
    regNoLabelNe: 'सहकारी दर्ता नं.',
    regNoLabelEn: 'Cooperative Reg. No.',
    regNoPlaceholder: 'उदा: AGRI-2072-089',
    regAuthorityLabelNe: 'दर्ता गर्ने निकाय',
    regAuthorityLabelEn: 'Registration Authority',
    regAuthorityPlaceholderNe: 'डिभिजन सहकारी / गाउँपालिका / नगरपालिका',
    regAuthorityPlaceholderEn: 'Division Cooperative / Municipality',
    regDateLabelNe: 'दर्ता मिति (ई.सं.)',
    regDateLabelEn: 'Registration Date (AD)',
    repTitleNe: 'अध्यक्ष / व्यवस्थापक',
    repTitleEn: 'Chairperson / Manager',
  },
  {
    value: 'multipurpose',
    ne: 'बहुउद्देश्यीय सहकारी',
    en: 'Multipurpose Cooperatives',
    group: 'cooperative',
    requiresFormalReg: true,
    regNoLabelNe: 'सहकारी दर्ता नं.',
    regNoLabelEn: 'Cooperative Reg. No.',
    regNoPlaceholder: 'उदा: MP-2070-221',
    regAuthorityLabelNe: 'दर्ता गर्ने निकाय',
    regAuthorityLabelEn: 'Registration Authority',
    regAuthorityPlaceholderNe: 'सहकारी विभाग / स्थानीय तह',
    regAuthorityPlaceholderEn: 'Department of Cooperatives / Local Level',
    regDateLabelNe: 'दर्ता मिति (ई.सं.)',
    regDateLabelEn: 'Registration Date (AD)',
    repTitleNe: 'अध्यक्ष / कार्यकारी प्रमुख',
    repTitleEn: 'Chairperson / CEO',
  },
  {
    value: 'farmers_group',
    ne: 'कृषक समूह',
    en: "Farmers' Groups",
    group: 'producer_group',
    requiresFormalReg: false,
    regNoLabelNe: 'समूह दर्ता / वडा सूचीकरण नं. (ऐच्छिक)',
    regNoLabelEn: 'Group / Ward Listing No. (Optional)',
    regNoPlaceholder: 'उदा: FG-WARD-04-2080',
    regAuthorityLabelNe: 'सम्बद्ध वडा / कृषि ज्ञान केन्द्र (ऐच्छिक)',
    regAuthorityLabelEn: 'Affiliated Ward / Agro Knowledge Center (Optional)',
    regAuthorityPlaceholderNe: 'वडा कार्यालय / कृषि शाखा',
    regAuthorityPlaceholderEn: 'Ward Office / Agriculture Section',
    regDateLabelNe: 'गठन / दर्ता मिति (ऐच्छिक)',
    regDateLabelEn: 'Formation Date (Optional)',
    repTitleNe: 'समूह अध्यक्ष / संयोजक',
    repTitleEn: 'Group Chair / Coordinator',
  },
  {
    value: 'womens_producer_group',
    ne: 'महिला उत्पादक समूह',
    en: "Women's Producer Groups",
    group: 'producer_group',
    requiresFormalReg: false,
    regNoLabelNe: 'समूह दर्ता / सूचीकरण नं. (ऐच्छिक)',
    regNoLabelEn: 'Group Listing No. (Optional)',
    regNoPlaceholder: 'उदा: WPG-2079-018',
    regAuthorityLabelNe: 'दर्ता / प्रवर्द्धक निकाय (ऐच्छिक)',
    regAuthorityLabelEn: 'Listing / Supporting Authority (Optional)',
    regAuthorityPlaceholderNe: 'नगरपालिका महिला शाखा / वडा कार्यालय',
    regAuthorityPlaceholderEn: 'Municipality Women Cell / Ward Office',
    regDateLabelNe: 'गठन मिति (ऐच्छिक)',
    regDateLabelEn: 'Formation Date (Optional)',
    repTitleNe: 'अध्यक्ष / सचिव',
    repTitleEn: 'President / Secretary',
  },
  {
    value: 'womens_entrepreneur_group',
    ne: 'महिला उद्यमी समूह',
    en: "Women's Entrepreneur Groups",
    group: 'producer_group',
    requiresFormalReg: false,
    regNoLabelNe: 'समूह / उद्योग दर्ता नं. (ऐच्छिक)',
    regNoLabelEn: 'Group / Enterprise Reg. No. (Optional)',
    regNoPlaceholder: 'उदा: WEG-2080-055',
    regAuthorityLabelNe: 'दर्ता निकाय (ऐच्छिक)',
    regAuthorityLabelEn: 'Registering Body (Optional)',
    regAuthorityPlaceholderNe: 'स्थानीय तह / घरेलु कार्यालय / महिला महासंघ',
    regAuthorityPlaceholderEn: 'Municipality / Cottage Industry Office',
    regDateLabelNe: 'स्थापना मिति (ऐच्छिक)',
    regDateLabelEn: 'Established Date (Optional)',
    repTitleNe: 'संस्थापक / संयोजक',
    repTitleEn: 'Founder / Coordinator',
  },
  {
    value: 'seed_producer_group',
    ne: 'बीउ उत्पादक समूह',
    en: 'Seed Producer Groups',
    group: 'producer_group',
    requiresFormalReg: false,
    regNoLabelNe: 'समूह / बीउ गुणस्तर दर्ता नं. (ऐच्छिक)',
    regNoLabelEn: 'Seed Group / SQCC Reg. No. (Optional)',
    regNoPlaceholder: 'उदा: SPG-2079-103',
    regAuthorityLabelNe: 'मान्यता / दर्ता निकाय (ऐच्छिक)',
    regAuthorityLabelEn: 'Certification / Local Authority (Optional)',
    regAuthorityPlaceholderNe: 'बीउ बिजन गुणस्तर नियन्त्रण / कृषि शाखा',
    regAuthorityPlaceholderEn: 'SQCC / Municipal Agriculture Desk',
    regDateLabelNe: 'स्थापना मिति (ऐच्छिक)',
    regDateLabelEn: 'Formation Date (Optional)',
    repTitleNe: 'अध्यक्ष / बीउ प्राविधिक',
    repTitleEn: 'Chair / Seed Technician',
  },
  {
    value: 'dairy_producer_group',
    ne: 'दुग्ध उत्पादक समूह',
    en: 'Dairy Producer Groups',
    group: 'producer_group',
    requiresFormalReg: false,
    regNoLabelNe: 'समूह / दुग्ध संघ सूचीकरण नं. (ऐच्छिक)',
    regNoLabelEn: 'Dairy Group / Chilling Center Reg. No. (Optional)',
    regNoPlaceholder: 'उदा: DPG-2078-071',
    regAuthorityLabelNe: 'सम्बद्ध निकाय (ऐच्छिक)',
    regAuthorityLabelEn: 'Affiliated Body (Optional)',
    regAuthorityPlaceholderNe: 'पशु सेवा शाखा / दुग्ध सहकारी संघ',
    regAuthorityPlaceholderEn: 'Livestock Desk / Dairy Union',
    regDateLabelNe: 'गठन मिति (ऐच्छिक)',
    regDateLabelEn: 'Formation Date (Optional)',
    repTitleNe: 'अध्यक्ष / चिस्यान केन्द्र प्रमुख',
    repTitleEn: 'Chair / Collection Center Head',
  },
  {
    value: 'fruits_veg_producer_group',
    ne: 'फलफूल तथा तरकारी उत्पादक समूह',
    en: 'Fruits and Vegetable Producer Groups',
    group: 'producer_group',
    requiresFormalReg: false,
    regNoLabelNe: 'समूह / कृषि पकेट दर्ता नं. (ऐच्छिक)',
    regNoLabelEn: 'Producer Group / Pocket Reg. No. (Optional)',
    regNoPlaceholder: 'उदा: FVG-2080-029',
    regAuthorityLabelNe: 'दर्ता / पकेट निकाय (ऐच्छिक)',
    regAuthorityLabelEn: 'Registering Office / Agro Pocket (Optional)',
    regAuthorityPlaceholderNe: 'कृषि ज्ञान केन्द्र / स्थानीय तह',
    regAuthorityPlaceholderEn: 'Agro Knowledge Center / Local Level',
    regDateLabelNe: 'गठन मिति (ऐच्छिक)',
    regDateLabelEn: 'Formation Date (Optional)',
    repTitleNe: 'संयोजक / अगुवा किसान',
    repTitleEn: 'Coordinator / Lead Farmer',
  },
  {
    value: 'local_manufacturer',
    ne: 'स्थानीय वस्तु उत्पादक',
    en: 'Local Product Manufacturers',
    group: 'enterprise_farm',
    requiresFormalReg: false,
    regNoLabelNe: 'उद्योग / व्यवसाय दर्ता नं. (ऐच्छिक)',
    regNoLabelEn: 'Business / Industry Reg. No. (Optional)',
    regNoPlaceholder: 'उदा: LPM-2077-409',
    regAuthorityLabelNe: 'दर्ता कार्यालय (ऐच्छिक)',
    regAuthorityLabelEn: 'Registration Office (Optional)',
    regAuthorityPlaceholderNe: 'स्थानीय तह / घरेलु तथा साना उद्योग कार्यालय',
    regAuthorityPlaceholderEn: 'Municipality / Industry Registration Office',
    regDateLabelNe: 'दर्ता मिति (ऐच्छिक)',
    regDateLabelEn: 'Registration Date (Optional)',
    repTitleNe: 'प्रोप्राइटर / उत्पादक',
    repTitleEn: 'Proprietor / Manufacturer',
  },
  {
    value: 'cottage_small_industry',
    ne: 'घरेलु तथा साना उद्योग',
    en: 'Cottage and Small Industries',
    group: 'enterprise_farm',
    requiresFormalReg: true,
    regNoLabelNe: 'घरेलु / उद्योग दर्ता नं.',
    regNoLabelEn: 'Cottage Industry Reg. No.',
    regNoPlaceholder: 'उदा: CSI-2076-812',
    regAuthorityLabelNe: 'उद्योग दर्ता कार्यालय',
    regAuthorityLabelEn: 'Industry Registration Office',
    regAuthorityPlaceholderNe: 'घरेलु तथा साना उद्योग कार्यालय / स्थानीय तह',
    regAuthorityPlaceholderEn: 'Cottage & Small Industry Office / Municipality',
    regDateLabelNe: 'उद्योग दर्ता मिति (ई.सं.)',
    regDateLabelEn: 'Industry Reg. Date (AD)',
    repTitleNe: 'सञ्चालक / उद्योगपति',
    repTitleEn: 'Director / Proprietor',
  },
  {
    value: 'agro_farm_individual',
    ne: 'कृषि फर्म तथा व्यक्तिगत उत्पादक',
    en: 'Agricultural Farms and Individual Producers',
    group: 'enterprise_farm',
    requiresFormalReg: false,
    regNoLabelNe: 'फर्म दर्ता / किसान सूचीकरण नं. (ऐच्छिक)',
    regNoLabelEn: 'Farm Reg. / Farmer ID No. (Optional)',
    regNoPlaceholder: 'उदा: FARM-2080-118',
    regAuthorityLabelNe: 'फर्म दर्ता निकाय (ऐच्छिक)',
    regAuthorityLabelEn: 'Farm Registration Office (Optional)',
    regAuthorityPlaceholderNe: 'स्थानीय तह कृषि शाखा / घरेलु कार्यालय',
    regAuthorityPlaceholderEn: 'Local Agro Office / Cottage Registry',
    regDateLabelNe: 'स्थापना मिति (ऐच्छिक)',
    regDateLabelEn: 'Established Date (Optional)',
    repTitleNe: 'फर्म सञ्चालक / व्यक्तिगत उत्पादक',
    repTitleEn: 'Farm Owner / Individual Producer',
  },
  {
    value: 'home_based_producer',
    ne: 'घरेलु तथा व्यक्तिगत उत्पादक (घरैबाट)',
    en: 'Home-Based & Individual Producer',
    group: 'enterprise_farm',
    requiresFormalReg: false,
    regNoLabelNe: 'दर्ता / किसान कार्ड नं. (ऐच्छिक)',
    regNoLabelEn: 'Registration / Farmer ID (Optional)',
    regNoPlaceholder: 'उदा: घरैबाट उत्पादन हुँदै (ऐच्छिक)',
    regAuthorityLabelNe: 'सम्बद्ध निकाय (ऐच्छिक)',
    regAuthorityLabelEn: 'Affiliated Office (Optional)',
    regAuthorityPlaceholderNe: 'स्थानीय तह / वडा कार्यालय (भएमा मात्र)',
    regAuthorityPlaceholderEn: 'Local Ward / Municipality (if any)',
    regDateLabelNe: 'सुरुवात मिति (ऐच्छिक)',
    regDateLabelEn: 'Started Date (Optional)',
    repTitleNe: 'व्यक्तिगत उत्पादक / आफ्नै नाम',
    repTitleEn: 'Home Producer / Owner',
  },
  {
    value: 'product_collector_marketing_group',
    ne: 'वस्तु संकलक तथा बजारीकरण समूह',
    en: 'Product Collectors and Marketing Groups',
    group: 'producer_group',
    requiresFormalReg: false,
    regNoLabelNe: 'संकलन केन्द्र / व्यापार दर्ता नं. (ऐच्छिक)',
    regNoLabelEn: 'Collector / Trade Reg. No. (Optional)',
    regNoPlaceholder: 'उदा: PCM-2081-014',
    regAuthorityLabelNe: 'सम्बद्ध निकाय (ऐच्छिक)',
    regAuthorityLabelEn: 'Affiliated Authority (Optional)',
    regAuthorityPlaceholderNe: 'स्थानीय तह / कृषि बजार समिति',
    regAuthorityPlaceholderEn: 'Municipality / Agro Market Committee',
    regDateLabelNe: 'सञ्चालन मिति (ऐच्छिक)',
    regDateLabelEn: 'Operating Since (Optional)',
    repTitleNe: 'संकलन प्रमुख / बजार संयोजक',
    repTitleEn: 'Collection Lead / Marketing Coordinator',
  },
  {
    value: 'other',
    ne: 'अन्य उत्पादक तथा व्यावसायिक समूह',
    en: 'Other Producer and Business Groups',
    group: 'enterprise_farm',
    requiresFormalReg: false,
    regNoLabelNe: 'दर्ता / पहिचान नं. (ऐच्छिक)',
    regNoLabelEn: 'Registration / Reference No. (Optional)',
    regNoPlaceholder: 'उदा: ORG-2080-009',
    regAuthorityLabelNe: 'सम्बन्धित निकाय (ऐच्छिक)',
    regAuthorityLabelEn: 'Relevant Authority (Optional)',
    regAuthorityPlaceholderNe: 'कम्पनी रजिस्ट्रार / स्थानीय तह / संस्था',
    regAuthorityPlaceholderEn: 'OCR / Local Government / Association',
    regDateLabelNe: 'दर्ता / स्थापना मिति (ऐच्छिक)',
    regDateLabelEn: 'Registration Date (Optional)',
    repTitleNe: 'सम्पर्क व्यक्ति / प्रतिनिधि',
    repTitleEn: 'Contact Person / Representative',
  },
];

export const LEGACY_ORG_TYPES: OrganizationTypeDef[] = [
  {
    value: 'dairy',
    ne: 'दुग्ध सहकारी',
    en: 'Dairy Cooperative',
    group: 'cooperative',
    requiresFormalReg: true,
    isLegacy: true,
    regNoLabelNe: 'सहकारी दर्ता नं.',
    regNoLabelEn: 'Cooperative Reg. No.',
    regNoPlaceholder: 'उदा: DAIRY-2074-032',
    regAuthorityLabelNe: 'दर्ता गर्ने निकाय',
    regAuthorityLabelEn: 'Registration Authority',
    regAuthorityPlaceholderNe: 'सहकारी विभाग / स्थानीय तह',
    regAuthorityPlaceholderEn: 'Department of Cooperatives / Municipality',
    regDateLabelNe: 'दर्ता मिति (ई.सं.)',
    regDateLabelEn: 'Registration Date (AD)',
    repTitleNe: 'अध्यक्ष / व्यवस्थापक',
    repTitleEn: 'Chairperson / Manager',
  },
  {
    value: 'handicraft',
    ne: 'हस्तकला तथा घरेलु उत्पादक',
    en: 'Handicraft & Artisans',
    group: 'enterprise_farm',
    requiresFormalReg: false,
    isLegacy: true,
    regNoLabelNe: 'दर्ता नं. (ऐच्छिक)',
    regNoLabelEn: 'Registration No. (Optional)',
    regNoPlaceholder: 'उदा: HC-2075-091',
    regAuthorityLabelNe: 'दर्ता कार्यालय',
    regAuthorityLabelEn: 'Registration Office',
    regAuthorityPlaceholderNe: 'घरेलु तथा साना उद्योग / स्थानीय तह',
    regAuthorityPlaceholderEn: 'Cottage Industry / Municipality',
    regDateLabelNe: 'दर्ता मिति (ई.सं.)',
    regDateLabelEn: 'Registration Date (AD)',
    repTitleNe: 'प्रमुख / कलाकार प्रतिनिधि',
    repTitleEn: 'Lead / Artisan Representative',
  },
  {
    value: 'consumer',
    ne: 'उपभोक्ता सहकारी',
    en: 'Consumer Cooperative',
    group: 'cooperative',
    requiresFormalReg: true,
    isLegacy: true,
    regNoLabelNe: 'सहकारी दर्ता नं.',
    regNoLabelEn: 'Cooperative Reg. No.',
    regNoPlaceholder: 'उदा: CON-2076-144',
    regAuthorityLabelNe: 'दर्ता गर्ने निकाय',
    regAuthorityLabelEn: 'Registration Authority',
    regAuthorityPlaceholderNe: 'सहकारी विभाग / स्थानीय तह',
    regAuthorityPlaceholderEn: 'Department of Cooperatives / Municipality',
    regDateLabelNe: 'दर्ता मिति (ई.सं.)',
    regDateLabelEn: 'Registration Date (AD)',
    repTitleNe: 'अध्यक्ष / प्रबन्धक',
    repTitleEn: 'Chairperson / Manager',
  },
  {
    value: 'savings_credit_producer',
    ne: 'बचत तथा उत्पादक सहकारी',
    en: 'Savings & Producer Cooperative',
    group: 'cooperative',
    requiresFormalReg: true,
    isLegacy: true,
    regNoLabelNe: 'सहकारी दर्ता नं.',
    regNoLabelEn: 'Cooperative Reg. No.',
    regNoPlaceholder: 'उदा: SCP-2071-502',
    regAuthorityLabelNe: 'दर्ता गर्ने निकाय',
    regAuthorityLabelEn: 'Registration Authority',
    regAuthorityPlaceholderNe: 'सहकारी विभाग / स्थानीय तह',
    regAuthorityPlaceholderEn: 'Department of Cooperatives / Municipality',
    regDateLabelNe: 'दर्ता मिति (ई.सं.)',
    regDateLabelEn: 'Registration Date (AD)',
    repTitleNe: 'अध्यक्ष / व्यवस्थापक',
    repTitleEn: 'Chairperson / Manager',
  },
];

export const ALL_ORG_TYPES: OrganizationTypeDef[] = [...PRIMARY_ORG_TYPES, ...LEGACY_ORG_TYPES];

export const ALL_ORG_TYPE_VALUES = ALL_ORG_TYPES.map((t) => t.value);

export const ORG_TYPE_MAP: Record<string, OrganizationTypeDef> = Object.fromEntries(
  ALL_ORG_TYPES.map((t) => [t.value, t])
);

export function getOrgTypeDef(value?: string | null): OrganizationTypeDef {
  if (value && ORG_TYPE_MAP[value]) return ORG_TYPE_MAP[value];
  return ORG_TYPE_MAP.other;
}

export function isValidOrgType(value?: string | null): boolean {
  return Boolean(value && ORG_TYPE_MAP[value]);
}

export type TrustBadgeTier = 'verified_org' | 'community_group' | 'home_producer';

export interface TrustBadgeInfo {
  tier: TrustBadgeTier;
  labelNe: string;
  labelEn: string;
  shortNe: string;
  shortEn: string;
  className: string;
}

export function isHomeProducerType(value?: string | null): boolean {
  return value === 'home_based_producer' || value === 'agro_farm_individual';
}

export function isHomeProducerRecord(org?: {
  cooperative_type?: string | null;
  org_metadata_json?: Record<string, unknown> | null;
} | null): boolean {
  if (!org) return false;
  if (org.cooperative_type === 'home_based_producer') return true;
  const subType = org.org_metadata_json && typeof org.org_metadata_json === 'object'
    ? String(org.org_metadata_json.sellerSubType || '')
    : '';
  if (subType === 'home_based_producer') return true;
  return org.cooperative_type === 'agro_farm_individual';
}

export function isStrictlyHomeBased(org?: {
  cooperative_type?: string | null;
  org_metadata_json?: Record<string, unknown> | null;
} | null): boolean {
  if (!org) return false;
  if (org.cooperative_type === 'home_based_producer') return true;
  const subType = org.org_metadata_json && typeof org.org_metadata_json === 'object'
    ? String(org.org_metadata_json.sellerSubType || '')
    : '';
  return subType === 'home_based_producer';
}

export const LIVE_COOP_STATUSES = ['approved', 'pending_review'] as const;

export function isCoopLiveStatus(status?: string | null): boolean {
  return status === 'approved' || status === 'pending_review';
}

export function isCoopVerifiedStatus(status?: string | null): boolean {
  return status === 'approved';
}

export interface ProducerOwnershipLabels {
  promptNe: string;
  promptEn: string;
  ownLabelNe: string;
  ownLabelEn: string;
  ownShortNe: string;
  ownShortEn: string;
  memberLabelNe: string;
  memberLabelEn: string;
  memberShortNe: string;
  memberShortEn: string;
  showMemberOption: boolean;
  memberSectionNe: string;
  memberSectionEn: string;
  memberNamePlaceholderNe: string;
  memberNamePlaceholderEn: string;
}

export function getProducerOwnershipLabels(org?: {
  cooperative_type?: string | null;
  org_metadata_json?: Record<string, unknown> | null;
} | null): ProducerOwnershipLabels {
  const type = org?.cooperative_type || 'other';
  const def = getOrgTypeDef(type);

  if (isStrictlyHomeBased(org)) {
    return {
      promptNe: 'यो उत्पादन कसको हो? (ऐच्छिक)',
      promptEn: 'Who produced this? (Optional)',
      ownLabelNe: 'मेरो व्यक्तिगत उत्पादन',
      ownLabelEn: 'My Personal Product',
      ownShortNe: 'मेरो व्यक्तिगत',
      ownShortEn: 'Personal',
      memberLabelNe: 'परिवार / सहयोगीको उत्पादन',
      memberLabelEn: 'Family / Helper Product',
      memberShortNe: 'परिवार / सहयोगी',
      memberShortEn: 'Family / Helper',
      showMemberOption: false,
      memberSectionNe: 'सहयोगी / उत्पादक विवरण (ऐच्छिक)',
      memberSectionEn: 'Producer Details (Optional)',
      memberNamePlaceholderNe: 'उत्पादकको नाम',
      memberNamePlaceholderEn: 'Producer name',
    };
  }

  if (def.group === 'cooperative') {
    return {
      promptNe: 'यो उत्पादन कसको हो? (ऐच्छिक)',
      promptEn: 'Who produced this? (Optional)',
      ownLabelNe: 'सहकारीको आफ्नै उत्पादन',
      ownLabelEn: 'Cooperative Product',
      ownShortNe: 'सहकारीको आफ्नै',
      ownShortEn: 'Cooperative',
      memberLabelNe: 'सदस्यको उत्पादन',
      memberLabelEn: 'Member Product',
      memberShortNe: 'सदस्यको उत्पादन',
      memberShortEn: 'Member Product',
      showMemberOption: true,
      memberSectionNe: 'सदस्य / उत्पादक छान्नुहोस् वा नाम लेख्नुहोस्',
      memberSectionEn: 'Select Member / Producer',
      memberNamePlaceholderNe: 'सदस्यको नाम लेख्नुहोस्',
      memberNamePlaceholderEn: 'Enter member name',
    };
  }

  if (def.group === 'producer_group') {
    return {
      promptNe: 'यो उत्पादन कसको हो? (ऐच्छिक)',
      promptEn: 'Who produced this? (Optional)',
      ownLabelNe: 'समूह / संस्थाको आफ्नै उत्पादन',
      ownLabelEn: 'Group / Org Product',
      ownShortNe: 'समूह / संस्थाको',
      ownShortEn: 'Group / Org',
      memberLabelNe: 'सदस्यको उत्पादन',
      memberLabelEn: 'Member Product',
      memberShortNe: 'सदस्यको उत्पादन',
      memberShortEn: 'Member Product',
      showMemberOption: true,
      memberSectionNe: 'समूह सदस्यको नाम छान्नुहोस् वा लेख्नुहोस्',
      memberSectionEn: 'Select Group Member',
      memberNamePlaceholderNe: 'सदस्यको नाम लेख्नुहोस्',
      memberNamePlaceholderEn: 'Enter member name',
    };
  }

  // enterprise_farm, cottage industry, company, individual commercial farm
  return {
    promptNe: 'यो उत्पादन कसको हो? (ऐच्छिक)',
    promptEn: 'Who produced this? (Optional)',
    ownLabelNe: 'संस्था / फर्मको आफ्नै उत्पादन',
    ownLabelEn: 'Organization / Farm Product',
    ownShortNe: 'संस्था / फर्मको',
    ownShortEn: 'Org / Farm',
    memberLabelNe: 'साझेदार / व्यक्तिगत उत्पादक',
    memberLabelEn: 'Partner / Individual Producer',
    memberShortNe: 'व्यक्तिगत उत्पादक',
    memberShortEn: 'Individual Producer',
    showMemberOption: true,
    memberSectionNe: 'साझेदार / व्यक्तिगत उत्पादक छान्नुहोस् वा नाम लेख्नुहोस्',
    memberSectionEn: 'Select Partner / Producer',
    memberNamePlaceholderNe: 'उत्पादकको नाम लेख्नुहोस्',
    memberNamePlaceholderEn: 'Enter producer name',
  };
}

export function getTrustBadge(org?: {
  cooperative_type?: string | null;
  registration_number?: string | null;
  org_metadata_json?: Record<string, unknown> | null;
  status?: string | null;
} | null): TrustBadgeInfo {
  const type = org?.cooperative_type || 'other';
  const def = getOrgTypeDef(type);
  const hasFormalReg = Boolean(String(org?.registration_number || '').trim());
  const isSelfListed = org?.status === 'pending_review';

  if (isStrictlyHomeBased(org) || (type === 'agro_farm_individual' && !hasFormalReg)) {
    return {
      tier: 'home_producer',
      labelNe: isSelfListed ? 'घरैको उत्पादक · स्व-घोषित' : 'घरैको उत्पादक · फोन प्रमाणित',
      labelEn: isSelfListed ? 'Home Producer · Self-Listed' : 'Home Producer · Phone Verified',
      shortNe: isSelfListed ? 'स्व-घोषित · घरेलु' : 'घरमै बनाइएको',
      shortEn: isSelfListed ? 'Self-Listed' : 'Homemade',
      className: 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]',
    };
  }

  if (isSelfListed) {
    return {
      tier: 'community_group',
      labelNe: 'मोबाइल प्रमाणित · स्व-घोषित',
      labelEn: 'Phone Verified · Self-Listed',
      shortNe: 'स्व-घोषित बिक्रेता',
      shortEn: 'Self-Listed',
      className: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
    };
  }

  if (def.group === 'producer_group' && !hasFormalReg) {
    return {
      tier: 'community_group',
      labelNe: 'सक्रिय समूह',
      labelEn: 'Community Group',
      shortNe: 'सक्रिय समूह',
      shortEn: 'Active Group',
      className: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
    };
  }

  return {
    tier: 'verified_org',
    labelNe: 'प्रमाणित संस्था',
    labelEn: 'Verified Organization',
    shortNe: 'प्रमाणित संस्था',
    shortEn: 'Verified Org',
    className: 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]',
  };
}


