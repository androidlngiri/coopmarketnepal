import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  isValidSocialCategory,
  parseSocialNumber,
  resolveDisplaySocialCategory,
  type PublicSocialContribution,
  type SocialContributionCategory,
  type SocialContributionRecord,
  type SocialContributionStatus,
  type SocialImpactSummary,
} from '../../shared/social-impact.ts';

const REGISTRY_KEY = 'social_contributions_registry';
const MAX_ENTRIES_SOFT = 5000;
const MAX_PHOTOS = 3;

export interface SocialContributionInput {
  title: string;
  category: SocialContributionCategory;
  activity_date: string;
  province: string;
  district: string;
  municipality: string;
  ward_number?: string | null;
  venue?: string | null;
  event_time?: string | null;
  description: string;
  beneficiaries_count?: number | null;
  estimated_amount_npr?: number | null;
  volunteer_count?: number | null;
  photos?: string[];
  poster_banner_url?: string | null;
  poster_cache_url?: string | null;
  poster_cache_hash?: string | null;
  reference_url?: string | null;
  status?: 'published' | 'draft';
  self_declared_confirmed?: boolean;
}

export interface SocialImpactFilters {
  province?: string;
  district?: string;
  municipality?: string;
  category?: string;
  year?: string;
  q?: string;
  cooperative_id?: string;
  include_non_published?: boolean;
  status?: string;
  page?: number;
  limit?: number;
}

function nextMonotonicTimestamp(previousIso?: string | null): string {
  const now = Date.now();
  const prev = previousIso ? Date.parse(previousIso) : 0;
  const target = Number.isFinite(prev) && prev >= now ? prev + 1 : now;
  return new Date(target).toISOString();
}

export function isSafePublicUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function cleanText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, maxLen);
}

function cleanOptionalInt(raw: unknown, max: number): number | null {
  return parseSocialNumber(raw, { integer: true, max });
}

function cleanOptionalAmount(raw: unknown, max: number): number | null {
  return parseSocialNumber(raw, { max });
}

function cleanPhotos(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const url = String(item ?? '').trim();
    if (!url || !isSafePublicUrl(url)) continue;
    if (!out.includes(url)) out.push(url.slice(0, 600));
    if (out.length >= MAX_PHOTOS) break;
  }
  return out;
}

export function validateSocialContributionInput(
  body: Record<string, unknown>,
  options: { requireDeclaration?: boolean; isUpdate?: boolean } = {}
): { ok: true; data: Partial<SocialContributionInput> } | { ok: false; error: string } {
  const isUpdate = Boolean(options.isUpdate);
  const data: Partial<SocialContributionInput> = {};

  if (!isUpdate || body.title !== undefined) {
    const title = cleanText(body.title, 160);
    if (title.length < 3) {
      return { ok: false, error: 'कार्यक्रमको शीर्षक कम्तीमा ३ अक्षरको हुनुपर्छ।' };
    }
    data.title = title;
  }

  if (!isUpdate || body.category !== undefined) {
    const category = String(body.category ?? '').trim();
    if (!isValidSocialCategory(category)) {
      return { ok: false, error: 'कृपया मान्य योगदान श्रेणी छान्नुहोस्।' };
    }
    data.category = category;
  }

  if (!isUpdate || body.activity_date !== undefined) {
    const activityDate = String(body.activity_date ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(activityDate)) {
      return { ok: false, error: 'कृपया मान्य मिति (YYYY-MM-DD) छान्नुहोस्।' };
    }
    data.activity_date = activityDate;
  }

  if (!isUpdate || body.province !== undefined) {
    const province = cleanText(body.province, 80);
    if (!province) return { ok: false, error: 'कृपया प्रदेश छान्नुहोस्।' };
    data.province = province;
  }

  if (!isUpdate || body.district !== undefined) {
    const district = cleanText(body.district, 80);
    if (!district) return { ok: false, error: 'कृपया जिल्ला छान्नुहोस्।' };
    data.district = district;
  }

  if (!isUpdate || body.municipality !== undefined) {
    const municipality = cleanText(body.municipality, 120);
    if (!municipality) return { ok: false, error: 'कृपया पालिकाको नाम लेख्नुहोस्।' };
    data.municipality = municipality;
  }

  if (body.ward_number !== undefined) {
    const ward = cleanText(body.ward_number, 20);
    data.ward_number = ward || null;
  }

  if (body.venue !== undefined) {
    const venue = cleanText(body.venue, 160);
    data.venue = venue || null;
  }

  if (body.event_time !== undefined) {
    const eventTime = cleanText(body.event_time, 120);
    data.event_time = eventTime || null;
  }

  if (!isUpdate || body.description !== undefined) {
    const description = cleanText(body.description, 2500);
    if (description.length < 10) {
      return { ok: false, error: 'कृपया योगदानको संक्षिप्त विवरण (कम्तीमा १० अक्षर) लेख्नुहोस्।' };
    }
    data.description = description;
  }

  if (body.beneficiaries_count !== undefined) {
    data.beneficiaries_count = cleanOptionalInt(body.beneficiaries_count, 10_000_000);
  }

  if (body.estimated_amount_npr !== undefined) {
    data.estimated_amount_npr = cleanOptionalAmount(body.estimated_amount_npr, 10_000_000_000);
  }

  if (body.volunteer_count !== undefined) {
    data.volunteer_count = cleanOptionalInt(body.volunteer_count, 1_000_000);
  }

  if (body.photos !== undefined) {
    data.photos = cleanPhotos(body.photos);
  }

  if (body.poster_banner_url !== undefined) {
    const bannerUrl = cleanText(body.poster_banner_url, 600);
    if (bannerUrl && !isSafePublicUrl(bannerUrl)) {
      return { ok: false, error: 'कृपया मान्य ब्यानर तस्बिर लिङ्क मात्र राख्नुहोस्।' };
    }
    data.poster_banner_url = bannerUrl || null;
  }

  if (body.reference_url !== undefined) {
    const refUrl = cleanText(body.reference_url, 500);
    if (refUrl && !isSafePublicUrl(refUrl)) {
      return { ok: false, error: 'कृपया मान्य लिङ्क (https://...) मात्र राख्नुहोस्।' };
    }
    data.reference_url = refUrl || null;
  }

  if (!isUpdate || body.status !== undefined) {
    const st = String(body.status ?? 'published').trim();
    data.status = st === 'draft' ? 'draft' : 'published';
  }

  const wantsPublish = data.status === 'published' && options.requireDeclaration;
  if (wantsPublish && body.self_declared_confirmed !== true) {
    return {
      ok: false,
      error: 'प्रकाशन गर्नुअघि स्व-घोषणा र गोपनीयता सहमति चेकबक्समा चिन्ह लगाउनुहोस्।',
    };
  }

  return { ok: true, data };
}

function parseEntries(raw: unknown): SocialContributionRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const arr = (raw as { items?: unknown }).items;
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((item): item is SocialContributionRecord => Boolean(item && typeof item === 'object' && (item as SocialContributionRecord).id))
    .map((item) => ({
      id: String(item.id),
      cooperative_id: String(item.cooperative_id || ''),
      title: String(item.title || ''),
      category: isValidSocialCategory(String(item.category || '')) ? (item.category as SocialContributionCategory) : 'other',
      activity_date: String(item.activity_date || ''),
      province: String(item.province || ''),
      district: String(item.district || ''),
      municipality: String(item.municipality || ''),
      ward_number: item.ward_number ? String(item.ward_number) : null,
      venue: item.venue ? String(item.venue) : null,
      event_time: item.event_time ? String(item.event_time) : null,
      description: String(item.description || ''),
      beneficiaries_count: item.beneficiaries_count == null ? null : Number(item.beneficiaries_count),
      estimated_amount_npr: item.estimated_amount_npr == null ? null : Number(item.estimated_amount_npr),
      volunteer_count: item.volunteer_count == null ? null : Number(item.volunteer_count),
      photos: cleanPhotos(item.photos),
      poster_banner_url: item.poster_banner_url && isSafePublicUrl(String(item.poster_banner_url)) ? String(item.poster_banner_url) : null,
      poster_cache_url: item.poster_cache_url && isSafePublicUrl(String(item.poster_cache_url)) ? String(item.poster_cache_url) : null,
      poster_cache_hash: item.poster_cache_hash ? String(item.poster_cache_hash).slice(0, 120) : null,
      reference_url: item.reference_url ? String(item.reference_url) : null,
      status: (['published', 'draft', 'hidden_by_admin'].includes(String(item.status))
        ? item.status
        : 'published') as SocialContributionStatus,
      is_self_declared: true,
      declared_at: item.declared_at ? String(item.declared_at) : null,
      hidden_reason: item.hidden_reason ? String(item.hidden_reason) : null,
      created_by: item.created_by ? String(item.created_by) : null,
      created_at: String(item.created_at || new Date().toISOString()),
      updated_at: String(item.updated_at || new Date().toISOString()),
    }));
}

export async function listAllSocialContributions(sb: SupabaseClient): Promise<SocialContributionRecord[]> {
  const { data } = await sb
    .from('platform_settings')
    .select('value_json')
    .eq('key', REGISTRY_KEY)
    .maybeSingle();
  return parseEntries(data?.value_json).sort((a, b) => {
    const cmp = (b.activity_date || '').localeCompare(a.activity_date || '');
    if (cmp !== 0) return cmp;
    return (b.created_at || '').localeCompare(a.created_at || '');
  });
}

export async function mutateSocialContributions<T>(
  sb: SupabaseClient,
  mutator: (
    current: SocialContributionRecord[]
  ) => { next?: SocialContributionRecord[]; result: T } | Promise<{ next?: SocialContributionRecord[]; result: T }>,
  maxAttempts = 6
): Promise<T> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const { data, error: readErr } = await sb
      .from('platform_settings')
      .select('value_json, updated_at')
      .eq('key', REGISTRY_KEY)
      .maybeSingle();
    if (readErr) {
      throw new Error(readErr.message || 'सामाजिक योगदान अभिलेख पढ्न सकिएन।');
    }

    const current = parseEntries(data?.value_json);
    const working = current.map((item) => ({ ...item, photos: [...item.photos] }));
    const outcome = await mutator(working);

    if (!outcome.next) {
      return outcome.result;
    }

    if (outcome.next.length > MAX_ENTRIES_SOFT) {
      throw new Error('अभिलेख सीमा पूरा भएको छ। कृपया एडमिनसँग सम्पर्क गर्नुहोस्।');
    }

    const nextTs = nextMonotonicTimestamp(data?.updated_at ? String(data.updated_at) : null);
    const payload = { items: outcome.next, updated_at: nextTs };

    if (!data) {
      const { error: insErr } = await sb
        .from('platform_settings')
        .insert({ key: REGISTRY_KEY, value_json: payload, updated_at: nextTs });
      if (!insErr) return outcome.result;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 20 + Math.floor(Math.random() * 60)));
        continue;
      }
      throw new Error(insErr.message || 'सामाजिक योगदान सुरक्षित गर्न सकिएन।');
    }

    const { data: updated, error: updErr } = await sb
      .from('platform_settings')
      .update({ value_json: payload, updated_at: nextTs })
      .eq('key', REGISTRY_KEY)
      .eq('updated_at', String(data.updated_at))
      .select('key')
      .maybeSingle();

    if (updErr) {
      throw new Error(updErr.message || 'सामाजिक योगदान सुरक्षित गर्न सकिएन।');
    }
    if (updated) return outcome.result;

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 20 + Math.floor(Math.random() * 60)));
    }
  }
  throw new Error('एकैसाथ धेरै अनुरोध आयो, कृपया फेरि प्रयास गर्नुहोस्।');
}

export function computeSocialImpactSummary(items: SocialContributionRecord[]): SocialImpactSummary {
  const coops = new Set<string>();
  let totalBeneficiaries = 0;
  let totalAmount = 0;
  let totalVolunteers = 0;

  for (const item of items) {
    if (item.cooperative_id) coops.add(item.cooperative_id);
    if (item.beneficiaries_count && item.beneficiaries_count > 0) {
      totalBeneficiaries += item.beneficiaries_count;
    }
    if (item.estimated_amount_npr && item.estimated_amount_npr > 0) {
      totalAmount += item.estimated_amount_npr;
    }
    if (item.volunteer_count && item.volunteer_count > 0) {
      totalVolunteers += item.volunteer_count;
    }
  }

  return {
    total_activities: items.length,
    participating_cooperatives: coops.size,
    total_beneficiaries: totalBeneficiaries,
    total_estimated_amount_npr: Math.round(totalAmount * 100) / 100,
    total_volunteers: totalVolunteers,
  };
}

export async function enrichWithCooperativeInfo(
  sb: SupabaseClient,
  items: SocialContributionRecord[]
): Promise<PublicSocialContribution[]> {
  const coopIds = Array.from(new Set(items.map((i) => i.cooperative_id).filter(Boolean)));
  const coopMap = new Map<
    string,
    {
      name_ne: string;
      name_en: string;
      slug: string;
      logo_url: string | null;
      cooperative_type: string | null;
    }
  >();

  if (coopIds.length > 0) {
    const { data } = await sb
      .from('cooperatives')
      .select('id, name_ne, name_en, slug, logo_url, cooperative_type, stores (logo_url)')
      .in('id', coopIds)
      .is('deleted_at', null);

    for (const c of (data || []) as Array<Record<string, unknown>>) {
      const storeRel = Array.isArray(c.stores) ? c.stores[0] : c.stores;
      const storeLogo = storeRel && typeof storeRel === 'object' ? (storeRel as Record<string, unknown>).logo_url : null;
      const logo = typeof storeLogo === 'string' && storeLogo.trim()
        ? storeLogo.trim()
        : typeof c.logo_url === 'string' && c.logo_url.trim()
        ? c.logo_url.trim()
        : null;
      coopMap.set(String(c.id), {
        name_ne: String(c.name_ne || c.name_en || ''),
        name_en: String(c.name_en || c.name_ne || ''),
        slug: String(c.slug || ''),
        logo_url: logo,
        cooperative_type: c.cooperative_type ? String(c.cooperative_type) : null,
      });
    }
  }

  return items.map((item) => {
    const c = coopMap.get(item.cooperative_id);
    return {
      ...item,
      cooperative_name_ne: c?.name_ne || 'सहकारी संस्था',
      cooperative_name_en: c?.name_en || 'Cooperative',
      cooperative_slug: c?.slug || '',
      cooperative_logo_url: c?.logo_url || null,
      cooperative_type: c?.cooperative_type || null,
    };
  });
}

export function filterSocialContributions(
  allItems: SocialContributionRecord[],
  filters: SocialImpactFilters
): {
  filtered: SocialContributionRecord[];
  years: string[];
  provinces: string[];
  districts: string[];
} {
  const baseItems = allItems.filter((item) => {
    if (filters.cooperative_id && item.cooperative_id !== filters.cooperative_id) return false;
    if (!filters.include_non_published && item.status !== 'published') return false;
    if (filters.status && item.status !== filters.status) return false;
    return true;
  });

  const years = Array.from(
    new Set(baseItems.map((i) => (i.activity_date || '').slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))
  ).sort((a, b) => b.localeCompare(a));

  const provinces = Array.from(new Set(baseItems.map((i) => i.province).filter(Boolean))).sort();
  const provinceScoped = filters.province
    ? baseItems.filter((i) => i.province === filters.province)
    : baseItems;
  const districts = Array.from(new Set(provinceScoped.map((i) => i.district).filter(Boolean))).sort();

  const qNorm = (filters.q || '').trim().toLowerCase();

  const filtered = baseItems.filter((item) => {
    if (filters.province && item.province !== filters.province) return false;
    if (filters.district && item.district !== filters.district) return false;
    if (filters.municipality && !item.municipality.toLowerCase().includes(filters.municipality.trim().toLowerCase())) {
      return false;
    }
    if (filters.category) {
      const resolvedCat = resolveDisplaySocialCategory(item.category, item.title).value;
      if (item.category !== filters.category && resolvedCat !== filters.category) return false;
    }
    if (filters.year && !(item.activity_date || '').startsWith(filters.year)) return false;
    if (qNorm) {
      const hay = `${item.title} ${item.description} ${item.province} ${item.district} ${item.municipality} ${item.venue || ''}`.toLowerCase();
      if (!hay.includes(qNorm)) return false;
    }
    return true;
  });

  return { filtered, years, provinces, districts };
}

export function buildNewSocialContributionRecord(
  cooperativeId: string,
  userId: string | null,
  data: Partial<SocialContributionInput>
): SocialContributionRecord {
  const now = new Date().toISOString();
  const status: SocialContributionStatus = data.status === 'draft' ? 'draft' : 'published';
  return {
    id: crypto.randomUUID(),
    cooperative_id: cooperativeId,
    title: data.title || '',
    category: data.category || 'other',
    activity_date: data.activity_date || now.slice(0, 10),
    province: data.province || '',
    district: data.district || '',
    municipality: data.municipality || '',
    ward_number: data.ward_number ?? null,
    venue: data.venue ?? null,
    event_time: data.event_time ?? null,
    description: data.description || '',
    beneficiaries_count: data.beneficiaries_count ?? null,
    estimated_amount_npr: data.estimated_amount_npr ?? null,
    volunteer_count: data.volunteer_count ?? null,
    photos: data.photos || [],
    poster_banner_url: data.poster_banner_url ?? null,
    poster_cache_url: data.poster_cache_url ?? null,
    poster_cache_hash: data.poster_cache_hash ?? null,
    reference_url: data.reference_url ?? null,
    status,
    is_self_declared: true,
    declared_at: status === 'published' ? now : null,
    hidden_reason: null,
    created_by: userId,
    created_at: now,
    updated_at: now,
  };
}
