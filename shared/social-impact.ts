export type SocialContributionCategory =
  | 'blood_donation'
  | 'health_camp'
  | 'health_blood' // Legacy combined category kept for backward compatibility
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
  isLegacy?: boolean;
}

export const SOCIAL_CONTRIBUTION_CATEGORIES: SocialCategoryDef[] = [
  {
    value: 'blood_donation',
    ne: 'रक्तदान कार्यक्रम',
    en: 'Blood Donation Program',
    shortNe: 'रक्तदान',
    shortEn: 'Blood Donation',
    color: '#B91C1C',
    bg: '#FEF2F2',
    border: '#FECACA',
  },
  {
    value: 'health_camp',
    ne: 'स्वास्थ्य शिविर / उपचार सहयोग',
    en: 'Health Camp & Medical Aid',
    shortNe: 'स्वास्थ्य शिविर',
    shortEn: 'Health Camp',
    color: '#0F766E',
    bg: '#F0FDFA',
    border: '#99F6E4',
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

const LEGACY_HEALTH_BLOOD_DEF: SocialCategoryDef = {
  value: 'health_blood',
  ne: 'रक्तदान तथा स्वास्थ्य शिविर',
  en: 'Blood Donation & Health Camp',
  shortNe: 'स्वास्थ्य/रक्तदान',
  shortEn: 'Health & Blood',
  color: '#B91C1C',
  bg: '#FEF2F2',
  border: '#FECACA',
  isLegacy: true,
};

export const ALL_SOCIAL_CATEGORIES: SocialCategoryDef[] = [
  ...SOCIAL_CONTRIBUTION_CATEGORIES,
  LEGACY_HEALTH_BLOOD_DEF,
];

export const SOCIAL_CATEGORY_MAP: Record<SocialContributionCategory, SocialCategoryDef> =
  ALL_SOCIAL_CATEGORIES.reduce((acc, item) => {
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

/**
 * Resolves the accurate display category without mislabeling blood-donation-only
 * legacy entries as "Health Camp" (or health-camp-only entries as "Blood Donation").
 */
export function resolveDisplaySocialCategory(
  category: string,
  title?: string | null
): SocialCategoryDef {
  if (category === 'health_blood' && title) {
    const t = title.toLowerCase();
    const hasBlood = /रक्त|blood|donation/.test(t);
    const hasHealth = /स्वास्थ्य|शिविर|उपचार|आँखा|दाँत|health|camp|medical|clinic/.test(t);
    if (hasBlood && !hasHealth) return SOCIAL_CATEGORY_MAP.blood_donation;
    if (hasHealth && !hasBlood) return SOCIAL_CATEGORY_MAP.health_camp;
  }
  return getSocialCategoryDef(category);
}

/**
 * Produces a short, clean share code (8 chars for UUIDs) for URLs like /si/978d34f0.
 */
export function getSocialShareCode(id: string): string {
  const clean = String(id || '').trim().toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(clean)) {
    return clean.slice(0, 8);
  }
  return clean;
}

/**
 * Matches either a full record ID (backward compatible) or a short share prefix (min 6 hex/alnum chars).
 */
export function matchesSocialIdentifier(recordId: string, rawCode: string): boolean {
  const id = String(recordId || '').trim().toLowerCase();
  const code = String(rawCode || '').trim().toLowerCase();
  if (!id || !code) return false;
  if (id === code) return true;
  if (code.length >= 6 && /^[0-9a-f]+$/.test(code) && id.startsWith(code)) return true;
  return false;
}

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

/**
 * Converts Devanagari digits (०-९) into standard ASCII digits (0-9).
 */
export function normalizeDigitsToAscii(raw: unknown): string {
  return String(raw ?? '').replace(/[०-९]/g, (ch) => {
    const idx = DEVANAGARI_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

function toDevanagariDigitsLocal(raw: number | string): string {
  return String(raw).replace(/\d/g, (d) => DEVANAGARI_DIGITS[Number(d)] ?? d);
}

/**
 * Filters a text input value while preserving both Devanagari (०-९) and ASCII (0-9) digits,
 * optional commas, and (when allowDecimal=true) a single decimal point.
 */
export function sanitizeSocialNumberInput(raw: string, allowDecimal = false): string {
  const cleaned = allowDecimal
    ? raw.replace(/[^0-9०-९.,]/g, '').replace(/^\.+/, '')
    : raw.replace(/[^0-9०-९,]/g, '');
  if (!allowDecimal) return cleaned;
  const firstDot = cleaned.indexOf('.');
  if (firstDot === -1) return cleaned;
  return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
}

/**
 * Safely parses numbers written in Nepali (०-९) or English (0-9) digits, ignoring commas/spaces.
 */
export function parseSocialNumber(
  raw: unknown,
  options: { integer?: boolean; max?: number } = {}
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return null;
    const val = options.integer ? Math.floor(raw) : Math.round(raw * 100) / 100;
    return options.max !== undefined ? Math.min(val, options.max) : val;
  }
  const normalized = normalizeDigitsToAscii(raw)
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  const val = options.integer ? Math.floor(parsed) : Math.round(parsed * 100) / 100;
  return options.max !== undefined ? Math.min(val, options.max) : val;
}

/**
 * Instant zero-token Nepali/English description template builder based on organizer + title + category + schedule + location.
 */
export function buildSocialContributionTemplate(input: {
  organizerName?: string;
  title?: string;
  category: SocialContributionCategory | string;
  district?: string;
  municipality?: string;
  venue?: string;
  eventTime?: string;
  activityDate?: string;
  activityDateLabel?: string;
  beneficiariesCount?: number | null;
  volunteerCount?: number | null;
  estimatedAmountNpr?: number | null;
  lang?: 'ne' | 'en';
}): string {
  const lang = input.lang === 'en' ? 'en' : 'ne';
  const organizer = String(input.organizerName || '').trim();
  const title = String(input.title || '').trim();
  const venue = String(input.venue || '').trim();
  const eventTime = String(input.eventTime || '').trim();
  const dateLabel = String(input.activityDateLabel || '').trim();
  const locBase = [input.municipality, input.district].filter(Boolean).join(', ');
  const loc = [venue, locBase].filter(Boolean).join(', ');
  const resolvedCat = resolveDisplaySocialCategory(input.category, title).value;
  const ben = input.beneficiariesCount && input.beneficiariesCount > 0 ? input.beneficiariesCount : null;
  const vol = input.volunteerCount && input.volunteerCount > 0 ? input.volunteerCount : null;
  const todayIso = new Date().toISOString().slice(0, 10);
  const rawDate = String(input.activityDate || '').trim();
  const isUpcoming = Boolean(/^\d{4}-\d{2}-\d{2}$/.test(rawDate) && rawDate > todayIso);

  if (lang === 'en') {
    const headline = title || getSocialCategoryDef(resolvedCat).en;
    const orgPrefix = organizer ? `${organizer} is organizing ` : 'Organizing ';
    const orgPastPrefix = organizer ? `Organized by ${organizer}, ` : '';
    const whereText = loc ? ` at ${loc}` : '';
    const whenParts: string[] = [];
    if (dateLabel) whenParts.push(`on ${dateLabel}`);
    if (eventTime) whenParts.push(`(${eventTime})`);
    const whenText = whenParts.length ? ` ${whenParts.join(' ')}` : '';
    const impactBits: string[] = [];
    if (ben) {
      impactBits.push(
        isUpcoming
          ? `expected to benefit approximately ${ben} participants`
          : `benefiting approximately ${ben} participants`
      );
    }
    if (vol) impactBits.push(`with active support from ${vol} volunteers`);
    const impact = impactBits.length ? `, ${impactBits.join(' and ')}` : '';
    if (isUpcoming) {
      return `${orgPrefix}“${headline}”${whereText}${whenText}${impact}. Guided by the cooperative principle of concern for community, we warmly invite members and locals to participate.`;
    }
    return `${orgPastPrefix}“${headline}” was successfully held${whereText}${whenText}${impact}. Guided by the cooperative principle of concern for community, this initiative aimed to strengthen local well-being, solidarity, and mutual support.`;
  }

  const orgNe = organizer ? `${organizer}को आयोजनामा ` : '';
  const locNe = loc ? `${loc}मा ` : '';
  const whenPartsNe: string[] = [];
  if (dateLabel) whenPartsNe.push(`${dateLabel} गते`);
  if (eventTime) whenPartsNe.push(eventTime);
  const whenNe = whenPartsNe.length > 0 ? `आगामी ${whenPartsNe.join(', ')} ` : '';
  const whenPastNe = whenPartsNe.length > 0 ? `${whenPartsNe.join(', ')} ` : '';
  const heading = title ? `“${title}”` : getSocialCategoryDef(resolvedCat).ne;

  const statsParts: string[] = [];
  if (ben) {
    statsParts.push(
      isUpcoming
        ? `करिब ${toDevanagariDigitsLocal(ben)} जना प्रत्यक्ष लाभान्वित हुने अपेक्षा छ`
        : `करिब ${toDevanagariDigitsLocal(ben)} जनाले प्रत्यक्ष लाभ लिए`
    );
  }
  if (vol) {
    statsParts.push(
      isUpcoming
        ? `${toDevanagariDigitsLocal(vol)} जना स्वयंसेवक परिचालित हुनेछन्`
        : `${toDevanagariDigitsLocal(vol)} जना स्वयंसेवकको सक्रिय सहभागिता रह्यो`
    );
  }
  const statsText = statsParts.length > 0 ? ` कार्यक्रममा ${statsParts.join(' र ')}।` : '';

  if (isUpcoming) {
    const purposeByCat: Record<string, string> = {
      blood_donation: 'मानवीय सेवा र जीवनरक्षाका लागि रगतको अभाव न्यूनीकरण गर्ने उद्देश्यले आयोजित यस कार्यक्रममा सम्पूर्ण सदस्य, दाता तथा स्थानीय समुदायलाई उपस्थितिका लागि हार्दिक अनुरोध गर्दछौँ।',
      health_camp: 'स्थानीय समुदायको स्वास्थ्य सेवामा पहुँच बढाउने उद्देश्यले आयोजित यस कार्यक्रममा सम्पूर्ण सदस्य तथा स्थानीयवासीलाई सहभागी भई लाभ लिन अनुरोध गर्दछौँ।',
      education_scholarship: 'विद्यार्थीहरूको उज्ज्वल भविष्य र शैक्षिक प्रोत्साहनका लागि आयोजित यस कार्यक्रममा सबैको सद्भाव र सहभागिताको अपेक्षा गरिएको छ।',
      disaster_relief: 'प्रभावित परिवारहरूको तत्काल आवश्यकतालाई मध्यनजर गर्दै सहयोग र राहत वितरण गरिने यस मानवीय पहलमा सबैको साथको अपेक्षा गर्दछौँ।',
      environment_cleanliness: 'सफा, हराभरा र दिगो समाज निर्माण गर्ने उद्देश्यले आयोजित यस कार्यक्रममा सक्रिय सहभागिताका लागि हार्दिक आमन्त्रण गर्दछौँ।',
      skill_empowerment: 'सहभागीहरूको सीप, उद्यमशीलता र आत्मनिर्भरता प्रवर्द्धन गर्ने उद्देश्यले आयोजित यस कार्यक्रममा इच्छुक सबैलाई सहभागी हुन अनुरोध गर्दछौँ।',
      community_infrastructure: 'समुदायको साझा आवश्यकतालाई सम्बोधन गर्ने यस पहलमा स्थानीयवासीको सद्भाव र सहभागिताको अपेक्षा गरिएको छ।',
    };
    const closing =
      purposeByCat[resolvedCat] ||
      'समुदायप्रति चासोको सातौँ सहकारी सिद्धान्तअनुरूप आयोजित यस कार्यक्रममा सम्पूर्ण सदस्य तथा स्थानीय समुदायलाई हार्दिक आमन्त्रण गर्दछौँ।';
    return `${orgNe}${whenNe}${locNe}${heading} आयोजना गरिने भएको छ।${statsText} ${closing}`;
  }

  const bodyByCat: Record<string, string> = {
    blood_donation: `${orgNe}${whenPastNe}${locNe}सामाजिक उत्तरदायित्वअन्तर्गत ${heading} भव्य रूपमा सम्पन्न भएको छ। मानवीय सेवा र जीवनरक्षाका लागि रगतको अभाव न्यूनीकरण गर्ने उद्देश्यले आयोजित यस कार्यक्रममा दाता, सदस्य तथा स्थानीय समुदायको उत्साहजनक सहभागिता रह्यो।${statsText}`,
    health_camp: `${orgNe}${whenPastNe}${locNe}स्थानीय समुदायको स्वास्थ्य सेवामा पहुँच बढाउने उद्देश्यले ${heading} सफलतापूर्वक सम्पन्न भएको छ। कार्यक्रममार्फत निःशुल्क स्वास्थ्य परीक्षण, परामर्श तथा आवश्यक सहयोग प्रदान गरियो।${statsText}`,
    education_scholarship: `${orgNe}${whenPastNe}${locNe}गुणस्तरीय शिक्षामा पहुँच अभिवृद्धि गर्ने उद्देश्यले ${heading} सम्पन्न भएको छ। विद्यार्थीहरूको उज्ज्वल भविष्य र शैक्षिक प्रोत्साहनका लागि संस्थाले यो पहल अघि बढाएको हो।${statsText}`,
    disaster_relief: `${orgNe}${whenPastNe}${locNe}आपत्‌विपत्को समयमा समुदायको साथ दिने उद्देश्यले ${heading} सञ्चालन गरियो। प्रभावित परिवारहरूको तत्काल आवश्यकतालाई मध्यनजर गर्दै आवश्यक सहयोग र राहत सामग्री वितरण गरिएको हो।${statsText}`,
    environment_cleanliness: `${orgNe}${whenPastNe}${locNe}सफा, हराभरा र दिगो समाज निर्माण गर्ने उद्देश्यले ${heading} उत्साहपूर्वक सम्पन्न भएको छ। वातावरण संरक्षण र जनचेतना अभिवृद्धिमा यस कार्यक्रमले सकारात्मक योगदान पुर्‍याएको छ।${statsText}`,
    skill_empowerment: `${orgNe}${whenPastNe}${locNe}स्थानीय क्षमता विकास र आत्मनिर्भरता प्रवर्द्धन गर्न ${heading} सम्पन्न भएको छ। सहभागीहरूको सीप, उद्यमशीलता र आर्थिक सशक्तीकरणमा टेवा पुग्ने विश्वास लिएका छौं।${statsText}`,
    community_infrastructure: `${orgNe}${whenPastNe}${locNe}समुदायको साझा आवश्यकतालाई सम्बोधन गर्दै ${heading} सफलतापूर्वक सम्पन्न भएको छ। यस पहलबाट स्थानीय बासिन्दाहरूको दैनिक जीवनयापन तथा सामुदायिक सेवामा प्रत्यक्ष सहजता थपिएको छ।${statsText}`,
  };

  return (
    bodyByCat[resolvedCat] ||
    `${orgNe}${whenPastNe}${locNe}समुदायप्रति चासोको सातौँ सहकारी सिद्धान्तअनुरूप ${heading} सफलतापूर्वक सम्पन्न भएको छ। यस पहलले स्थानीय एकता, सेवा र सामाजिक विकासमा सकारात्मक योगदान पुर्‍याएको छ।${statsText}`
  );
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
  venue?: string | null;
  event_time?: string | null;
  description: string;
  beneficiaries_count: number | null;
  estimated_amount_npr: number | null;
  volunteer_count: number | null;
  photos: string[];
  poster_banner_url?: string | null;
  poster_cache_url?: string | null;
  poster_cache_hash?: string | null;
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
