import crypto from 'crypto';
import { Router } from 'express';
import { rateLimit } from '../auth.ts';
import {
  answerProductQuestionWithGemini,
  GeminiAssistantError,
  isGeminiConfigured,
  parseSmartSearchIntentWithGemini,
  type SmartSearchIntent,
} from '../gemini.ts';
import { getSupabaseAdminClient, parseJsonField, type requireSupabaseAdmin } from '../supabase-admin.ts';
import {
  analyzeSmartQuery,
  findTypoSuggestion,
  scoreSmartMatch,
  scoreSmartMatchDetailed,
} from '../../shared/smart-search.ts';
import {
  extractProducerMeta,
  listCoopMembers,
  toPublicMember,
} from '../services/coop-members.ts';
import { resolveStoreSlugRedirect } from '../services/store-slugs.ts';
import { LIVE_COOP_STATUSES, isCoopLiveStatus } from '../../shared/organization-types.ts';
import { matchesSocialIdentifier } from '../../shared/social-impact.ts';
import {
  computeSocialImpactSummary,
  enrichWithCooperativeInfo,
  filterSocialContributions,
  listAllSocialContributions,
} from '../services/social-contributions.ts';
import {
  isLikelyBotUserAgent,
  recordAnalyticsEvent,
  shouldRecordDeduped,
  validateTrackPayload,
} from '../services/analytics.ts';

const AI_INTENT_CACHE_TTL_MS = 30 * 60 * 1000;
const AI_INTENT_CACHE_MAX = 250;
const aiIntentCache = new Map<string, { intent: SmartSearchIntent; expiresAt: number }>();

function getCachedAiIntent(key: string): SmartSearchIntent | null {
  const hit = aiIntentCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    aiIntentCache.delete(key);
    return null;
  }
  return hit.intent;
}

function setCachedAiIntent(key: string, intent: SmartSearchIntent): void {
  if (aiIntentCache.size >= AI_INTENT_CACHE_MAX) {
    const oldestKey = aiIntentCache.keys().next().value;
    if (oldestKey) aiIntentCache.delete(oldestKey);
  }
  aiIntentCache.set(key, { intent, expiresAt: Date.now() + AI_INTENT_CACHE_TTL_MS });
}

export const publicRouter = Router();

const DEFAULT_HERO_PLACEHOLDER = '/images/hero-nepal-cooperative.jpg';

function resolveStoreLogo(storeLogo: unknown, coopLogo: unknown): string | null {
  const s = typeof storeLogo === 'string' ? storeLogo.trim() : '';
  const c = typeof coopLogo === 'string' ? coopLogo.trim() : '';
  if (s && s !== DEFAULT_HERO_PLACEHOLDER) return s;
  if (c && c !== DEFAULT_HERO_PLACEHOLDER) return c;
  return s || c || null;
}

function pickPrimaryImage(images: Array<{ image_url: string; is_primary?: boolean; sort_order?: number }> | null | undefined): string | null {
  if (!images || images.length === 0) return null;
  const sorted = [...images].sort((a, b) => {
    if (Boolean(b.is_primary) !== Boolean(a.is_primary)) return b.is_primary ? 1 : -1;
    return Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
  });
  return sorted[0]?.image_url ?? null;
}

function flattenProductRow(p: Record<string, unknown>): Record<string, unknown> {
  const coop = (Array.isArray(p.cooperatives) ? p.cooperatives[0] : p.cooperatives) as Record<string, unknown> | null;
  const storesRel = coop?.stores;
  const store = (Array.isArray(storesRel) ? storesRel[0] : storesRel) as Record<string, unknown> | null;
  const cat = (Array.isArray(p.global_categories) ? p.global_categories[0] : p.global_categories) as Record<
    string,
    unknown
  > | null;
  const imgs = p.product_images as Array<{ image_url: string; is_primary?: boolean; sort_order?: number }> | undefined;

  const { cooperatives: _c, global_categories: _gc, product_images: _pi, ...rest } = p;
  return {
    ...rest,
    ai_details_json: parseJsonField(p.ai_details_json, {}),
    seo_keywords_json: parseJsonField(p.seo_keywords_json, []),
    image_url: pickPrimaryImage(imgs),
    cooperative_slug: coop?.slug ?? null,
    cooperative_name_ne: coop?.name_ne ?? null,
    cooperative_name_en: coop?.name_en ?? null,
    cooperative_type: coop?.cooperative_type ?? null,
    cooperative_district: coop?.district ?? null,
    cooperative_province: coop?.province ?? null,
    cooperative_municipality: coop?.municipality ?? null,
    cooperative_phone: coop?.contact_phone ?? null,
    cooperative_email: coop?.contact_email ?? null,
    cooperative_whatsapp: coop?.whatsapp_number ?? null,
    cooperative_facebook: coop?.facebook_url ?? null,
    cooperative_website: coop?.website_url ?? null,
    cooperative_capacity: coop?.production_capacity ?? null,
    registration_number: coop?.registration_number ?? null,
    cooperative_status: coop?.status ?? null,
    org_metadata_json: parseJsonField(coop?.org_metadata_json, {}),
    store_name_ne: store?.store_name_ne ?? null,
    store_name_en: store?.store_name_en ?? null,
    store_logo_url: resolveStoreLogo(store?.logo_url, coop?.logo_url),
    primary_color: store?.primary_color ?? null,
    category_name_ne: cat?.name_ne ?? null,
    category_name_en: cat?.name_en ?? null,
    category_slug: cat?.slug ?? null,
  };
}

async function getActiveSubscribedCoopIds(sb: ReturnType<typeof requireSupabaseAdmin>): Promise<string[]> {
  const { data } = await sb
    .from('subscriptions')
    .select('cooperative_id')
    .in('status', ['trial', 'active'])
    .gt('ends_at', new Date().toISOString());
  return Array.from(new Set((data || []).map((r: { cooperative_id: string }) => String(r.cooperative_id))));
}

const PUBLIC_CACHE_TTL_MS = 60 * 1000;
let marketplaceCache: { payload: Record<string, unknown>; expiresAt: number } | null = null;
let supportContactsCache: { payload: { supportPhone: string; supportWhatsapp: string; codOtpThresholdNpr: number }; expiresAt: number } | null = null;

publicRouter.get('/marketplace', async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=120, stale-while-revalidate=600');
    if (marketplaceCache && Date.now() < marketplaceCache.expiresAt) {
      return res.json(marketplaceCache.payload);
    }
    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.json({
        categories: [],
        featuredCooperatives: [],
        featuredProducts: [],
        plans: [],
        branding: {},
        stats: {
          approved_cooperatives: 0,
          published_products: 0,
          covered_districts: 0,
        },
        unconfigured: true,
      });
    }
    const activeCoopIds = await getActiveSubscribedCoopIds(sb);

    const [catsRes, plansRes, brandingRes] = await Promise.all([
      sb.from('global_categories').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      sb.from('subscription_plans').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      sb.from('platform_settings').select('value_json').eq('key', 'branding').maybeSingle(),
    ]);

    const plans = (plansRes.data || []).map((p: Record<string, unknown>) => ({
      ...p,
      features: parseJsonField(p.features_json, {}),
    }));
    const branding = brandingRes.data ? parseJsonField(brandingRes.data.value_json, {}) : {};

    if (activeCoopIds.length === 0) {
      return res.json({
        categories: catsRes.data || [],
        featuredCooperatives: [],
        featuredProducts: [],
        plans,
        branding,
        stats: {
          approved_cooperatives: 0,
          published_products: 0,
          covered_districts: 0,
        },
      });
    }

    const [coopsRes, prodsRes, approvedCoopsRes, publishedCountRes] = await Promise.all([
      sb
        .from('cooperatives')
        .select(
          `id, slug, name_ne, name_en, cooperative_type, registration_number, org_metadata_json, province, district, municipality, logo_url, is_featured, status, created_at,
           stores!inner (store_name_ne, store_name_en, tagline_ne, tagline_en, logo_url, banner_url, primary_color, is_published),
           products (id, status, is_prohibited)`
        )
        .in('id', activeCoopIds)
        .in('status', LIVE_COOP_STATUSES)
        .is('deleted_at', null)
        .eq('stores.is_published', true)
        .order('is_featured', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(12),
      sb
        .from('products')
        .select(
          `*,
           product_images (image_url, is_primary, sort_order),
           global_categories (name_ne, name_en, slug),
           cooperatives!inner (id, slug, name_ne, name_en, cooperative_type, registration_number, org_metadata_json, district, status, deleted_at, stores!inner (store_name_ne, store_name_en, logo_url, is_published))`
        )
        .in('cooperative_id', activeCoopIds)
        .eq('status', 'published')
        .is('deleted_at', null)
        .eq('is_prohibited', false)
        .in('cooperatives.status', LIVE_COOP_STATUSES)
        .is('cooperatives.deleted_at', null)
        .eq('cooperatives.stores.is_published', true)
        .order('is_platform_featured', { ascending: false })
        .order('is_featured', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(24),
      sb
        .from('cooperatives')
        .select('id, district')
        .in('id', activeCoopIds)
        .in('status', LIVE_COOP_STATUSES)
        .is('deleted_at', null),
      sb
        .from('products')
        .select('id, cooperatives!inner(status, deleted_at)', { count: 'exact', head: true })
        .in('cooperative_id', activeCoopIds)
        .eq('status', 'published')
        .is('deleted_at', null)
        .eq('is_prohibited', false)
        .in('cooperatives.status', LIVE_COOP_STATUSES)
        .is('cooperatives.deleted_at', null),
    ]);

    const featuredCooperatives = (coopsRes.data || []).map((c: Record<string, unknown>) => {
      const store = (Array.isArray(c.stores) ? c.stores[0] : c.stores) as Record<string, unknown>;
      const prods = (c.products as Array<{ status: string; is_prohibited: boolean }>) || [];
      return {
        id: c.id,
        slug: c.slug,
        name_ne: c.name_ne,
        name_en: c.name_en,
        cooperative_type: c.cooperative_type,
        registration_number: c.registration_number,
        org_metadata_json: parseJsonField(c.org_metadata_json, {}),
        province: c.province,
        district: c.district,
        municipality: c.municipality,
        logo_url: resolveStoreLogo(store?.logo_url, c.logo_url),
        is_featured: c.is_featured,
        status: c.status,
        store_name_ne: store?.store_name_ne,
        store_name_en: store?.store_name_en,
        tagline_ne: store?.tagline_ne,
        tagline_en: store?.tagline_en,
        banner_url: store?.banner_url,
        primary_color: store?.primary_color,
        product_count: prods.filter((p) => p.status === 'published' && !p.is_prohibited).length,
      };
    });

    const featuredProducts = (prodsRes.data || []).map((p) => flattenProductRow(p as Record<string, unknown>));
    const allApprovedDistricts = approvedCoopsRes.data || [];
    const activeDistricts = Array.from(
      new Set(
        allApprovedDistricts
          .map((d: { district: string }) => String(d.district || '').trim())
          .filter(Boolean)
      )
    ).sort((a, b) => a.localeCompare(b, 'ne'));
    const coveredDistricts = activeDistricts.length;

    const payload = {
      categories: catsRes.data || [],
      featuredCooperatives,
      featuredProducts,
      activeDistricts,
      plans,
      branding,
      stats: {
        approved_cooperatives: allApprovedDistricts.length,
        published_products: publishedCountRes.count || 0,
        covered_districts: coveredDistricts,
      },
    };
    marketplaceCache = { payload, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
    res.json(payload);
  } catch (err) {
    console.error('[GET /marketplace] Error:', err);
    res.status(500).json({ error: 'बजार विवरण लोड गर्न असफल भयो।' });
  }
});

publicRouter.get('/cooperatives', async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.json({ cooperatives: [], unconfigured: true });
    }
    const { q, province, district, type } = req.query;
    const activeCoopIds = await getActiveSubscribedCoopIds(sb);
    if (activeCoopIds.length === 0) {
      return res.json({ cooperatives: [] });
    }

    let query = sb
      .from('cooperatives')
      .select(
        `id, slug, name_ne, name_en, cooperative_type, province, district, municipality, ward_number, tole_address,
         contact_phone, contact_email, whatsapp_number, website_url, facebook_url, production_capacity, products_summary,
         authorized_rep_name, authorized_rep_designation, org_metadata_json,
         logo_url, is_featured, status, registration_number, approved_at,
         stores!inner (store_name_ne, store_name_en, tagline_ne, tagline_en, logo_url, banner_url, primary_color, is_published),
         products (id, status, is_prohibited)`
      )
      .in('id', activeCoopIds)
      .in('status', LIVE_COOP_STATUSES)
      .is('deleted_at', null)
      .eq('stores.is_published', true)
      .order('is_featured', { ascending: false })
      .order('name_en', { ascending: true });

    if (province && String(province).trim()) query = query.eq('province', String(province).trim());
    if (district && String(district).trim()) query = query.eq('district', String(district).trim());
    if (type && String(type).trim()) query = query.eq('cooperative_type', String(type).trim());

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const searchRaw = q ? String(q).trim() : '';
    const analysis = searchRaw ? analyzeSmartQuery(searchRaw) : null;
    const mappedCoops = (data || []).map((c: Record<string, unknown>) => {
      const store = (Array.isArray(c.stores) ? c.stores[0] : c.stores) as Record<string, unknown>;
      const prods = (c.products as Array<{ status: string; is_prohibited: boolean }>) || [];
      return {
        id: c.id,
        slug: c.slug,
        name_ne: c.name_ne,
        name_en: c.name_en,
        cooperative_type: c.cooperative_type,
        province: c.province,
        district: c.district,
        municipality: c.municipality,
        ward_number: c.ward_number,
        tole_address: c.tole_address,
        contact_phone: c.contact_phone,
        contact_email: c.contact_email,
        whatsapp_number: c.whatsapp_number,
        website_url: c.website_url,
        facebook_url: c.facebook_url,
        production_capacity: c.production_capacity,
        products_summary: c.products_summary,
        authorized_rep_name: c.authorized_rep_name,
        authorized_rep_designation: c.authorized_rep_designation,
        org_metadata_json: parseJsonField(c.org_metadata_json, {}),
        logo_url: resolveStoreLogo(store?.logo_url, c.logo_url),
        is_featured: c.is_featured,
        status: c.status,
        registration_number: c.registration_number,
        approved_at: c.approved_at,
        store_name_ne: store?.store_name_ne,
        store_name_en: store?.store_name_en,
        tagline_ne: store?.tagline_ne,
        tagline_en: store?.tagline_en,
        banner_url: store?.banner_url,
        primary_color: store?.primary_color,
        product_count: prods.filter((p) => p.status === 'published' && !p.is_prohibited).length,
      };
    });

    const cooperatives = analysis
      ? mappedCoops
          .map((c) => ({
            coop: c,
            score: scoreSmartMatch(analysis, [
              { text: String(c.name_ne || ''), weight: 1.4 },
              { text: String(c.name_en || ''), weight: 1.4 },
              { text: String(c.store_name_ne || ''), weight: 1.3 },
              { text: String(c.store_name_en || ''), weight: 1.3 },
              { text: String(c.district || ''), weight: 1.3 },
              { text: String(c.municipality || ''), weight: 1.0 },
              { text: String(c.products_summary || ''), weight: 1.2 },
              { text: String(c.production_capacity || ''), weight: 0.8 },
              { text: String(c.authorized_rep_name || ''), weight: 0.9 },
            ]),
          }))
          .filter((entry) => entry.score > 0)
          .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            return Number(Boolean(b.coop.is_featured)) - Number(Boolean(a.coop.is_featured));
          })
          .map((entry) => entry.coop)
      : mappedCoops;

    const suggestion = analysis
      ? findTypoSuggestion(
          searchRaw,
          mappedCoops.flatMap((c) => [
            String(c.name_en || ''),
            String(c.name_ne || ''),
            String(c.store_name_en || ''),
            String(c.district || ''),
            String(c.products_summary || ''),
          ])
        )
      : null;

    res.json({ cooperatives, suggestion });
  } catch (err) {
    console.error('[GET /cooperatives] Error:', err);
    res.status(500).json({ error: 'सहकारी सूची लोड गर्न असफल भयो।' });
  }
});

publicRouter.get('/stores/:slug', async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.status(404).json({ error: 'सहकारी पसल फेला परेन।' });
    }
    const preview = req.query.preview === '1';

    let { data: coop } = await sb
      .from('cooperatives')
      .select('*')
      .eq('slug', req.params.slug)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();

    let redirectedToSlug: string | null = null;
    if (!coop) {
      const targetSlug = await resolveStoreSlugRedirect(sb, req.params.slug);
      if (targetSlug) {
        const { data: redirectedCoop } = await sb
          .from('cooperatives')
          .select('*')
          .eq('slug', targetSlug)
          .is('deleted_at', null)
          .limit(1)
          .maybeSingle();
        if (redirectedCoop) {
          coop = redirectedCoop;
          redirectedToSlug = String(redirectedCoop.slug);
        }
      }
    }

    if (!coop) {
      return res.status(404).json({ error: 'सहकारी पसल फेला परेन।' });
    }

    const isOwnerOrAdmin =
      req.authUser?.role === 'super_admin' ||
      (req.authUser?.cooperative_id && req.authUser.cooperative_id === coop.id);

    if (!isCoopLiveStatus(String(coop.status || '')) && !(preview && isOwnerOrAdmin)) {
      return res.status(404).json({ error: 'यो सहकारी पसल हाल सार्वजनिक गरिएको छैन।' });
    }

    const { data: activeSub } = await sb
      .from('subscriptions')
      .select('id, status, ends_at')
      .eq('cooperative_id', coop.id)
      .in('status', ['trial', 'active'])
      .gt('ends_at', new Date().toISOString())
      .limit(1)
      .maybeSingle();

    let latestSubInfo: { status?: string; ends_at?: string } | null = activeSub;
    if (!activeSub) {
      if (!isOwnerOrAdmin) {
        return res.status(404).json({ error: 'यो सहकारी पसलको सदस्यता अवधि हाल निष्क्रिय छ।' });
      }
      const { data: lastSub } = await sb
        .from('subscriptions')
        .select('status, ends_at')
        .eq('cooperative_id', coop.id)
        .order('ends_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      latestSubInfo = lastSub || null;
    }

    const { data: store } = await sb
      .from('stores')
      .select('*')
      .eq('cooperative_id', coop.id)
      .maybeSingle();

    if (!store || (!store.is_published && !(preview && isOwnerOrAdmin))) {
      return res.status(404).json({ error: 'पसल प्रकाशित गरिएको छैन।' });
    }

    const [catsRes, delivRes, prodsRes] = await Promise.all([
      sb
        .from('cooperative_categories')
        .select('*')
        .eq('cooperative_id', coop.id)
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      sb.from('delivery_configs').select('*').eq('cooperative_id', coop.id).maybeSingle(),
      sb
        .from('products')
        .select('*, product_images (image_url, is_primary, sort_order), global_categories (name_ne, name_en, slug)')
        .eq('cooperative_id', coop.id)
        .eq('status', 'published')
        .is('deleted_at', null)
        .eq('is_prohibited', false)
        .order('is_featured', { ascending: false })
        .order('created_at', { ascending: false }),
    ]);

    let activeStore: Record<string, unknown> = store;
    if (preview && isOwnerOrAdmin && store.draft_config_json) {
      const draft = parseJsonField<Record<string, unknown> | null>(store.draft_config_json, null);
      if (draft) activeStore = { ...store, ...draft };
    }

    const products = (prodsRes.data || []).map((p: Record<string, unknown>) => ({
      ...flattenProductRow(p),
      cooperative_slug: coop.slug,
      cooperative_name_ne: coop.name_ne,
      cooperative_name_en: coop.name_en,
      cooperative_type: coop.cooperative_type,
      registration_number: coop.registration_number,
      org_metadata_json: parseJsonField(coop.org_metadata_json, {}),
      store_name_ne: activeStore.store_name_ne,
      store_name_en: activeStore.store_name_en,
    }));

    const resolvedLogo = resolveStoreLogo(activeStore.logo_url, coop.logo_url);

    const rawMembers = await listCoopMembers(sb, String(coop.id));
    const publicMembers = rawMembers.map((m) => toPublicMember(m)).filter(Boolean);
    const enrichedProducts = products.map((p: Record<string, unknown>) => {
      const meta = extractProducerMeta(p.ai_details_json);
      return {
        ...p,
        producer_type: meta.type,
        producer_member_id: meta.member_id,
      };
    });

    res.json({
      ...(redirectedToSlug ? { redirected_to_slug: redirectedToSlug } : {}),
      cooperative: {
        id: coop.id,
        slug: coop.slug,
        name_ne: coop.name_ne,
        name_en: coop.name_en,
        registration_number: coop.registration_number,
        registration_authority: coop.registration_authority,
        registration_date_bs: coop.registration_date_bs,
        cooperative_type: coop.cooperative_type,
        province: coop.province,
        district: coop.district,
        municipality: coop.municipality,
        ward_number: coop.ward_number,
        tole_address: coop.tole_address,
        contact_phone: coop.contact_phone,
        contact_email: coop.contact_email,
        whatsapp_number: coop.whatsapp_number,
        website_url: coop.website_url,
        facebook_url: coop.facebook_url,
        production_capacity: coop.production_capacity,
        products_summary: coop.products_summary,
        authorized_rep_name: coop.authorized_rep_name,
        authorized_rep_designation: coop.authorized_rep_designation,
        org_metadata_json: parseJsonField(coop.org_metadata_json, {}),
        logo_url: resolvedLogo,
        status: coop.status,
      },
      store: {
        ...activeStore,
        logo_url: resolvedLogo,
        sections: parseJsonField(activeStore.sections ?? activeStore.sections_json, []),
        socialLinks: parseJsonField(activeStore.socialLinks ?? activeStore.social_links_json, {}),
      },
      coopCategories: catsRes.data || [],
      members: publicMembers,
      deliveryConfig: delivRes.data
        ? {
            ...delivRes.data,
            delivery_areas: parseJsonField(delivRes.data.delivery_areas_json, []),
          }
        : null,
      products: enrichedProducts,
      subscriptionActive: Boolean(activeSub),
      subscriptionStatus: latestSubInfo?.status ?? null,
      subscriptionEndsAt: latestSubInfo?.ends_at ?? null,
    });
  } catch (err) {
    console.error('[GET /stores/:slug] Error:', err);
    res.status(500).json({ error: 'सहकारी पसल लोड गर्न असफल भयो।' });
  }
});

publicRouter.get('/products', async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.json({ products: [], unconfigured: true });
    }
    const { q, category, cooperativeId, district, discounted, sort, listingType, orgType, maxMoq, b2bOnly } = req.query;
    const activeCoopIds = await getActiveSubscribedCoopIds(sb);
    if (activeCoopIds.length === 0) {
      return res.json({ products: [] });
    }

    const catSlug = category && String(category).trim();
    let globalCatId: string | null = null;
    if (catSlug) {
      const { data: catRow } = await sb
        .from('global_categories')
        .select('id')
        .eq('slug', catSlug)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();
      if (!catRow) {
        return res.json({ products: [] });
      }
      globalCatId = String(catRow.id);
    }

    let query = sb
      .from('products')
      .select(
        `*,
         product_images (image_url, is_primary, sort_order),
         global_categories (name_ne, name_en, slug),
         cooperatives!inner (id, slug, name_ne, name_en, cooperative_type, registration_number, org_metadata_json, province, district, municipality, contact_phone, whatsapp_number, facebook_url, website_url, production_capacity, logo_url, status, deleted_at, stores!inner (store_name_ne, store_name_en, logo_url, is_published))`
      )
      .in('cooperative_id', activeCoopIds)
      .eq('status', 'published')
      .is('deleted_at', null)
      .eq('is_prohibited', false)
      .in('cooperatives.status', LIVE_COOP_STATUSES)
      .is('cooperatives.deleted_at', null)
      .eq('cooperatives.stores.is_published', true);

    if (cooperativeId && String(cooperativeId).trim()) {
      query = query.eq('cooperative_id', String(cooperativeId).trim());
    }
    if (district && String(district).trim()) {
      query = query.eq('cooperatives.district', String(district).trim());
    }
    if (orgType && String(orgType).trim()) {
      query = query.eq('cooperatives.cooperative_type', String(orgType).trim());
    }
    if (listingType && ['product', 'service'].includes(String(listingType))) {
      query = query.eq('listing_type', String(listingType));
    }
    if (b2bOnly === '1') {
      query = query.eq('b2b_enabled', true);
    }
    if (globalCatId) {
      query = query.eq('global_category_id', globalCatId);
    }
    if (discounted === '1') {
      query = query.not('discount_price_npr', 'is', null);
    }

    const { data, error } = await query
      .order('is_platform_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(250);
    if (error) throw new Error(error.message);

    const searchRaw = q ? String(q).trim() : '';
    const analysis = searchRaw ? analyzeSmartQuery(searchRaw) : null;
    const maxMoqNum = maxMoq ? Number(maxMoq) : null;

    const allFlattened = (data || []).map((p) => flattenProductRow(p as Record<string, unknown>));
    const scoredProducts = allFlattened
      .map((p) => {
        if (discounted === '1') {
          if (
            p.discount_price_npr === null ||
            Number(p.discount_price_npr) <= 0 ||
            Number(p.discount_price_npr) >= Number(p.price_npr)
          ) {
            return null;
          }
        }
        if (maxMoqNum && Number.isFinite(maxMoqNum) && Number(p.min_order_qty || 1) > maxMoqNum) {
          return null;
        }
        if (!analysis) {
          return { product: p, score: 0 };
        }
        const match = scoreSmartMatchDetailed(analysis, [
          { text: String(p.name_ne || ''), weight: 1.6 },
          { text: String(p.name_en || ''), weight: 1.6 },
          { text: String(p.short_description_ne || ''), weight: 1.1 },
          { text: String(p.short_description_en || ''), weight: 1.1 },
          { text: String(p.description_ne || ''), weight: 0.8 },
          { text: String(p.description_en || ''), weight: 0.8 },
          { text: String(p.cooperative_name_ne || ''), weight: 1.1 },
          { text: String(p.cooperative_name_en || ''), weight: 1.1 },
          { text: String(p.cooperative_district || ''), weight: 1.25 },
          { text: String(p.category_name_ne || ''), weight: 1.2 },
          { text: String(p.category_name_en || ''), weight: 1.2 },
          { text: String(p.production_location || ''), weight: 1.0 },
          { text: String(p.supply_capacity || ''), weight: 0.7 },
          { text: String(p.sku || ''), weight: 1.0 },
          {
            text: Array.isArray(p.seo_keywords_json) ? (p.seo_keywords_json as string[]).join(' ') : '',
            weight: 1.2,
          },
        ]);
        if (match.score <= 0) return null;
        return { product: p, score: match.score };
      })
      .filter((entry): entry is { product: Record<string, unknown>; score: number } => Boolean(entry));

    const effectivePrice = (p: Record<string, unknown>) =>
      p.discount_price_npr !== null &&
      Number(p.discount_price_npr) > 0 &&
      Number(p.discount_price_npr) < Number(p.price_npr)
        ? Number(p.discount_price_npr)
        : Number(p.price_npr);

    if (sort === 'price_asc') {
      scoredProducts.sort((a, b) => effectivePrice(a.product) - effectivePrice(b.product));
    } else if (sort === 'price_desc') {
      scoredProducts.sort((a, b) => effectivePrice(b.product) - effectivePrice(a.product));
    } else if (sort === 'newest') {
      scoredProducts.sort(
        (a, b) => new Date(String(b.product.created_at)).getTime() - new Date(String(a.product.created_at)).getTime()
      );
    } else {
      scoredProducts.sort((a, b) => {
        if (analysis && b.score !== a.score) return b.score - a.score;
        if (Boolean(b.product.is_platform_featured) !== Boolean(a.product.is_platform_featured)) {
          return b.product.is_platform_featured ? 1 : -1;
        }
        return new Date(String(b.product.created_at)).getTime() - new Date(String(a.product.created_at)).getTime();
      });
    }

    const suggestion = analysis
      ? findTypoSuggestion(
          searchRaw,
          allFlattened.flatMap((p) => [
            String(p.name_en || ''),
            String(p.name_ne || ''),
            String(p.cooperative_district || ''),
            String(p.category_name_en || ''),
          ])
        )
      : null;

    const products = scoredProducts.slice(0, 60).map((entry) => entry.product);
    res.json({ products, suggestion });
  } catch (err) {
    console.error('[GET /products] Error:', err);
    res.status(500).json({ error: 'उत्पादन सूची लोड गर्न असफल भयो।' });
  }
});

// Side-by-side comparison of up to 4 products & suppliers
publicRouter.get('/products/compare', async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.json({ items: [] });
    }
    const rawIds = String(req.query.ids || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    if (rawIds.length === 0) {
      return res.json({ items: [] });
    }

    const { data: rawProducts } = await sb
      .from('products')
      .select(
        `*,
         product_images (image_url, is_primary, sort_order),
         global_categories (name_ne, name_en, slug),
         cooperatives!inner (id, slug, name_ne, name_en, cooperative_type, registration_number, org_metadata_json, province, district, municipality, contact_phone, contact_email, whatsapp_number, website_url, facebook_url, production_capacity, status, deleted_at,
           stores!inner (store_name_ne, store_name_en, logo_url, primary_color, is_published))`
      )
      .in('id', rawIds)
      .eq('status', 'published')
      .is('deleted_at', null)
      .eq('is_prohibited', false)
      .in('cooperatives.status', LIVE_COOP_STATUSES)
      .is('cooperatives.deleted_at', null)
      .eq('cooperatives.stores.is_published', true);

    const coopIds = Array.from(new Set((rawProducts || []).map((p: Record<string, unknown>) => String(p.cooperative_id))));
    const { data: deliveryRows } = coopIds.length
      ? await sb.from('delivery_configs').select('*').in('cooperative_id', coopIds)
      : { data: [] };

    const delivMap = new Map<string, Record<string, unknown>>();
    for (const d of deliveryRows || []) {
      delivMap.set(String(d.cooperative_id), {
        ...d,
        delivery_areas: parseJsonField(d.delivery_areas_json, []),
      });
    }

    const items = (rawProducts || []).map((p: Record<string, unknown>) => ({
      ...flattenProductRow(p),
      deliveryConfig: delivMap.get(String(p.cooperative_id)) || null,
    }));

    res.json({ items });
  } catch (err) {
    console.error('[GET /products/compare] Error:', err);
    res.status(500).json({ error: 'तुलना विवरण लोड गर्न असफल भयो।' });
  }
});

publicRouter.get('/products/:slug', async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.status(404).json({ error: 'उत्पादन फेला परेन।' });
    }

    const { data: rawProduct } = await sb
      .from('products')
      .select(
        `*,
         product_images (*),
         global_categories (name_ne, name_en, slug),
         cooperatives!inner (id, slug, name_ne, name_en, cooperative_type, registration_number, org_metadata_json, district, province, municipality, contact_phone, contact_email, whatsapp_number, facebook_url, website_url, production_capacity, status, deleted_at,
           stores!inner (store_name_ne, store_name_en, logo_url, primary_color, is_published))`
      )
      .eq('slug', req.params.slug)
      .eq('status', 'published')
      .is('deleted_at', null)
      .eq('is_prohibited', false)
      .in('cooperatives.status', LIVE_COOP_STATUSES)
      .is('cooperatives.deleted_at', null)
      .eq('cooperatives.stores.is_published', true)
      .limit(1)
      .maybeSingle();

    if (!rawProduct) {
      return res.status(404).json({ error: 'उत्पादन फेला परेन।' });
    }

    const { data: activeSub } = await sb
      .from('subscriptions')
      .select('id')
      .eq('cooperative_id', rawProduct.cooperative_id)
      .in('status', ['trial', 'active'])
      .gt('ends_at', new Date().toISOString())
      .limit(1)
      .maybeSingle();

    if (!activeSub) {
      return res.status(404).json({ error: 'यो उत्पादनको सहकारी पसल हाल सक्रिय छैन।' });
    }

    const images = ((rawProduct.product_images as Array<Record<string, unknown>>) || []).sort((a, b) => {
      if (Boolean(b.is_primary) !== Boolean(a.is_primary)) return b.is_primary ? 1 : -1;
      return Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
    });
    const product = flattenProductRow(rawProduct as Record<string, unknown>);
    const producerMeta = extractProducerMeta(rawProduct.ai_details_json);

    const [delivRes, relatedRes, members] = await Promise.all([
      sb.from('delivery_configs').select('*').eq('cooperative_id', product.cooperative_id).maybeSingle(),
      sb
        .from('products')
        .select('*, product_images (image_url, is_primary, sort_order), cooperatives!inner (slug, deleted_at, stores!inner (store_name_ne, store_name_en, is_published))')
        .eq('cooperative_id', product.cooperative_id)
        .neq('id', product.id)
        .eq('status', 'published')
        .is('deleted_at', null)
        .eq('is_prohibited', false)
        .is('cooperatives.deleted_at', null)
        .eq('cooperatives.stores.is_published', true)
        .limit(4),
      producerMeta.type === 'member' && producerMeta.member_id
        ? listCoopMembers(sb, String(product.cooperative_id))
        : Promise.resolve([]),
    ]);

    const foundMember =
      producerMeta.type === 'member' && producerMeta.member_id
        ? members.find((m) => m.id === producerMeta.member_id && m.is_active) || null
        : null;
    const publicMember = toPublicMember(foundMember);

    // Strip internal producer_meta from public ai_details_json
    const publicAiDetails = { ...((product.ai_details_json as Record<string, unknown>) || {}) };
    delete publicAiDetails.producer_meta;

    const related = (relatedRes.data || []).map((r) => flattenProductRow(r as Record<string, unknown>));

    res.json({
      product: {
        ...product,
        ai_details_json: publicAiDetails,
        producer_type: publicMember ? 'member' : 'cooperative',
        producer_member: publicMember,
      },
      images,
      deliveryConfig: delivRes.data
        ? { ...delivRes.data, delivery_areas: parseJsonField(delivRes.data.delivery_areas_json, []) }
        : null,
      related,
    });
  } catch (err) {
    console.error('[GET /products/:slug] Error:', err);
    res.status(500).json({ error: 'उत्पादन विवरण लोड गर्न असफल भयो।' });
  }
});

publicRouter.get('/legal/:doc', async (req, res) => {
  const allowed = ['about', 'faq', 'terms', 'privacy'];
  const doc = String(req.params.doc || '');
  if (!allowed.includes(doc)) {
    return res.status(404).json({ error: 'Document not found' });
  }
  const sb = getSupabaseAdminClient();
  if (!sb) {
    return res.json({ doc, custom: null });
  }
  const { data } = await sb.from('platform_settings').select('value_json').eq('key', `legal_${doc}`).maybeSingle();
  res.json({ doc, custom: data ? parseJsonField(data.value_json, null) : null });
});

// Hybrid Smart Search: Layer 1 (free, instant bilingual/Romanized/typo matching) first;
// Layer 2 (cached Gemini AI fallback) only when < 3 matches or natural-language/price sentence.
publicRouter.get('/search/smart', rateLimit('public_smart_search', 45, 5 * 60 * 1000), async (req, res) => {
  try {
    const rawQuery = String(req.query.q || '').trim();
    const language: 'ne' | 'en' = req.query.lang === 'en' ? 'en' : 'ne';
    if (rawQuery.length < 2) {
      return res.json({ products: [], cooperatives: [], intent: null, aiUsed: false, suggestion: null, correctedFrom: null });
    }

    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.json({ products: [], cooperatives: [], intent: null, aiUsed: false, suggestion: null, correctedFrom: null, unconfigured: true });
    }

    const activeCoopIds = await getActiveSubscribedCoopIds(sb);
    if (activeCoopIds.length === 0) {
      return res.json({ products: [], cooperatives: [], intent: null, aiUsed: false, suggestion: null, correctedFrom: null });
    }

    const [catsRes, prodsRes, coopsRes] = await Promise.all([
      sb.from('global_categories').select('id, slug, name_ne, name_en').eq('is_active', true),
      sb
        .from('products')
        .select(
          `*,
           product_images (image_url, is_primary, sort_order),
           global_categories (name_ne, name_en, slug),
           cooperatives!inner (id, slug, name_ne, name_en, district, logo_url, status, deleted_at, stores!inner (store_name_ne, store_name_en, logo_url, is_published))`
        )
        .in('cooperative_id', activeCoopIds)
        .eq('status', 'published')
        .is('deleted_at', null)
        .eq('is_prohibited', false)
        .in('cooperatives.status', LIVE_COOP_STATUSES)
        .is('cooperatives.deleted_at', null)
        .eq('cooperatives.stores.is_published', true)
        .limit(200),
      sb
        .from('cooperatives')
        .select(
          `id, slug, name_ne, name_en, cooperative_type, province, district, municipality, products_summary, logo_url, is_featured, status,
           stores!inner (store_name_ne, store_name_en, tagline_ne, tagline_en, logo_url, is_published),
           products (id, status, is_prohibited)`
        )
        .in('id', activeCoopIds)
        .in('status', LIVE_COOP_STATUSES)
        .is('deleted_at', null)
        .eq('stores.is_published', true)
        .limit(100),
    ]);

    const categories = (catsRes.data || []) as Array<{ id: string; slug: string; name_ne: string; name_en: string }>;
    const allProducts = (prodsRes.data || []).map((p) => flattenProductRow(p as Record<string, unknown>));
    const allCoops = (coopsRes.data || []).map((c: Record<string, unknown>) => {
      const store = (Array.isArray(c.stores) ? c.stores[0] : c.stores) as Record<string, unknown>;
      const prods = (c.products as Array<{ status: string; is_prohibited: boolean }>) || [];
      return {
        id: c.id,
        slug: c.slug,
        name_ne: c.name_ne,
        name_en: c.name_en,
        district: c.district,
        municipality: c.municipality,
        products_summary: c.products_summary,
        logo_url: resolveStoreLogo(store?.logo_url, c.logo_url),
        store_name_ne: store?.store_name_ne,
        store_name_en: store?.store_name_en,
        product_count: prods.filter((p) => p.status === 'published' && !p.is_prohibited).length,
      };
    });

    const analysis = analyzeSmartQuery(rawQuery);
    const productFields = (p: Record<string, unknown>) => [
      { text: String(p.name_ne || ''), weight: 1.6 },
      { text: String(p.name_en || ''), weight: 1.6 },
      { text: String(p.short_description_ne || ''), weight: 1.1 },
      { text: String(p.short_description_en || ''), weight: 1.1 },
      { text: String(p.description_ne || ''), weight: 0.8 },
      { text: String(p.description_en || ''), weight: 0.8 },
      { text: String(p.cooperative_name_ne || ''), weight: 1.1 },
      { text: String(p.cooperative_name_en || ''), weight: 1.1 },
      { text: String(p.cooperative_district || ''), weight: 1.25 },
      { text: String(p.category_name_ne || ''), weight: 1.2 },
      { text: String(p.category_name_en || ''), weight: 1.2 },
      { text: String(p.sku || ''), weight: 1.0 },
      {
        text: Array.isArray(p.seo_keywords_json) ? (p.seo_keywords_json as string[]).join(' ') : '',
        weight: 1.2,
      },
    ];
    const coopFields = (c: (typeof allCoops)[number]) => [
      { text: String(c.name_ne || ''), weight: 1.4 },
      { text: String(c.name_en || ''), weight: 1.4 },
      { text: String(c.store_name_ne || ''), weight: 1.3 },
      { text: String(c.store_name_en || ''), weight: 1.3 },
      { text: String(c.district || ''), weight: 1.3 },
      { text: String(c.municipality || ''), weight: 0.9 },
      { text: String(c.products_summary || ''), weight: 1.2 },
    ];

    // Layer 1: instant local bilingual + synonym + fuzzy-typo matching
    const layer1Products = allProducts
      .map((p) => ({ product: p, match: scoreSmartMatchDetailed(analysis, productFields(p)) }))
      .filter((item) => item.match.score > 0)
      .sort((a, b) => b.match.score - a.match.score);

    const layer1Coops = allCoops
      .map((c) => ({ coop: c, score: scoreSmartMatch(analysis, coopFields(c)) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    // Layer 2: Gemini AI only when Layer 1 finds < 3 products OR query is natural-language/price sentence
    let intent: SmartSearchIntent | null = null;
    let aiUsed = false;
    const needsAiFallback =
      isGeminiConfigured() &&
      rawQuery.length >= 3 &&
      rawQuery.length <= 120 &&
      (layer1Products.length < 3 || analysis.isNaturalLanguage);

    if (needsAiFallback) {
      const cacheKey = `${language}:${analysis.normalized}`;
      const cached = getCachedAiIntent(cacheKey);
      if (cached) {
        intent = cached;
        aiUsed = true;
      } else {
        try {
          intent = await parseSmartSearchIntentWithGemini({ query: rawQuery, language, categories });
          setCachedAiIntent(cacheKey, intent);
          aiUsed = true;
        } catch {
          // Fallback silently to Layer 1 so typing remains fast and never fails
          intent = null;
        }
      }
    }

    const effectivePrice = (p: Record<string, unknown>) =>
      p.discount_price_npr !== null &&
      Number(p.discount_price_npr) > 0 &&
      Number(p.discount_price_npr) < Number(p.price_npr)
        ? Number(p.discount_price_npr)
        : Number(p.price_npr);

    let matchedProducts: Record<string, unknown>[];
    let matchedCoops: typeof allCoops;

    if (intent) {
      const aiKeywords = Array.from(
        new Set(
          [...(intent.keywords || []), intent.districtHint || '']
            .map((k) => k.trim())
            .filter((k) => k.length >= 2)
        )
      );
      const aiAnalyses = aiKeywords.map((kw) => analyzeSmartQuery(kw));

      matchedProducts = allProducts
        .map((p) => {
          if (intent?.maxPriceNpr && effectivePrice(p) > intent.maxPriceNpr) return null;
          if (intent?.discountedOnly) {
            const hasDisc =
              p.discount_price_npr !== null &&
              Number(p.discount_price_npr) > 0 &&
              Number(p.discount_price_npr) < Number(p.price_npr);
            if (!hasDisc) return null;
          }
          const fields = productFields(p);
          let score = scoreSmartMatch(analysis, fields);
          for (const kwAnalysis of aiAnalyses) {
            const kwScore = scoreSmartMatch(kwAnalysis, fields);
            if (kwScore > 0) score += Math.round(kwScore * 0.55);
          }
          if (intent?.categorySlug && p.category_slug === intent.categorySlug) score += 25;
          if (
            intent?.districtHint &&
            scoreSmartMatch(intent.districtHint, [String(p.cooperative_district || '')]) > 0
          ) {
            score += 20;
          }
          if (score <= 0) return null;
          return { product: p, score };
        })
        .filter((item): item is { product: Record<string, unknown>; score: number } => Boolean(item))
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map((item) => item.product);

      matchedCoops = allCoops
        .map((c) => {
          const fields = coopFields(c);
          let score = scoreSmartMatch(analysis, fields);
          for (const kwAnalysis of aiAnalyses) {
            const kwScore = scoreSmartMatch(kwAnalysis, fields);
            if (kwScore > 0) score += Math.round(kwScore * 0.55);
          }
          if (score <= 0) return null;
          return { coop: c, score };
        })
        .filter((item): item is { coop: (typeof allCoops)[number]; score: number } => Boolean(item))
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
        .map((item) => item.coop);
    } else {
      matchedProducts = layer1Products.slice(0, 6).map((item) => item.product);
      matchedCoops = layer1Coops.slice(0, 4).map((item) => item.coop);
    }

    const suggestion = findTypoSuggestion(rawQuery, [
      ...allProducts.flatMap((p) => [
        String(p.name_en || ''),
        String(p.name_ne || ''),
        String(p.cooperative_district || ''),
        String(p.category_name_en || ''),
      ]),
      ...allCoops.flatMap((c) => [String(c.name_en || ''), String(c.name_ne || ''), String(c.district || '')]),
    ]);

    res.json({
      products: matchedProducts,
      cooperatives: matchedCoops,
      intent,
      aiUsed,
      suggestion,
      correctedFrom: suggestion ? rawQuery : null,
    });
  } catch (err) {
    console.error('[GET /search/smart] Error:', err);
    res.status(500).json({ error: 'खोज लोड गर्न असफल भयो।' });
  }
});

// Grounded Product Q&A on ProductDetailPage
publicRouter.post('/products/:slug/ask', rateLimit('public_product_qa', 12, 10 * 60 * 1000), async (req, res) => {
  const question = String(req.body?.question || '').trim();
  const language: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';
  if (question.length < 3 || question.length > 300) {
    return res.status(400).json({
      error: language === 'ne' ? 'कृपया कम्तीमा ३ अक्षरको प्रश्न लेख्नुहोस्।' : 'Please enter a question (3-300 chars).',
    });
  }

  if (!isGeminiConfigured()) {
    return res.status(503).json({
      error:
        language === 'ne'
          ? 'AI प्रश्न-उत्तर सेवा हाल उपलब्ध छैन। कृपया सहकारीलाई सिधै सम्पर्क गर्नुहोस्।'
          : 'AI product Q&A is currently unconfigured.',
    });
  }

  const sb = getSupabaseAdminClient();
  if (!sb) {
    return res.status(404).json({ error: 'उत्पादन फेला परेन।' });
  }

  const { data: rawProduct } = await sb
    .from('products')
    .select(
      `id, cooperative_id, name_ne, name_en, short_description_ne, short_description_en, description_ne, description_en,
       price_npr, discount_price_npr, unit_label_ne, unit_label_en, stock_quantity, availability_status,
       origin_district, producer_name, ai_details_json,
       cooperatives!inner (name_ne, name_en, district, province, status, deleted_at, stores!inner (store_name_ne, store_name_en, is_published))`
    )
    .eq('slug', req.params.slug)
    .eq('status', 'published')
    .is('deleted_at', null)
    .eq('is_prohibited', false)
    .in('cooperatives.status', LIVE_COOP_STATUSES)
    .is('cooperatives.deleted_at', null)
    .eq('cooperatives.stores.is_published', true)
    .limit(1)
    .maybeSingle();

  if (!rawProduct) {
    return res.status(404).json({ error: 'उत्पादन फेला परेन।' });
  }

  const { data: delivery } = await sb
    .from('delivery_configs')
    .select('default_fee_npr, free_delivery_threshold_npr, minimum_order_npr, pickup_enabled, pickup_address_ne, delivery_areas_json, delivery_instructions_ne')
    .eq('cooperative_id', rawProduct.cooperative_id)
    .maybeSingle();

  const coop = (Array.isArray(rawProduct.cooperatives) ? rawProduct.cooperatives[0] : rawProduct.cooperatives) as Record<string, unknown> | null;
  const facts = {
    name_ne: rawProduct.name_ne,
    name_en: rawProduct.name_en,
    cooperative: coop ? { name_ne: coop.name_ne, name_en: coop.name_en, district: coop.district, province: coop.province } : null,
    price_npr: rawProduct.price_npr,
    discount_price_npr: rawProduct.discount_price_npr,
    unit: language === 'ne' ? rawProduct.unit_label_ne : rawProduct.unit_label_en,
    stock_quantity: rawProduct.stock_quantity,
    availability_status: rawProduct.availability_status,
    origin_district: rawProduct.origin_district,
    producer_name: rawProduct.producer_name,
    short_description: language === 'ne' ? rawProduct.short_description_ne : rawProduct.short_description_en,
    description: language === 'ne' ? rawProduct.description_ne : rawProduct.description_en,
    details: parseJsonField(rawProduct.ai_details_json, {}),
    delivery: delivery
      ? {
          default_fee_npr: delivery.default_fee_npr,
          free_delivery_threshold_npr: delivery.free_delivery_threshold_npr,
          minimum_order_npr: delivery.minimum_order_npr,
          pickup_enabled: delivery.pickup_enabled,
          pickup_address_ne: delivery.pickup_address_ne,
          delivery_areas: parseJsonField(delivery.delivery_areas_json, []),
          delivery_instructions_ne: delivery.delivery_instructions_ne,
        }
      : null,
  };

  try {
    const result = await answerProductQuestionWithGemini({ question, language, productFacts: facts });
    res.json(result);
  } catch (err) {
    if (err instanceof GeminiAssistantError) {
      return res.status(err.httpStatus).json({ error: err.message, code: err.code });
    }
    res.status(502).json({ error: 'AI उत्तर तयार पार्न सकिएन।' });
  }
});

// Cart Delivery Threshold Preview for Free-Delivery Progress Bar
publicRouter.post('/cart-delivery-preview', async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.cooperativeIds) ? req.body.cooperativeIds : [];
    const coopIds = Array.from(new Set(rawIds.map((id: unknown) => String(id || '').trim()).filter(Boolean))).slice(0, 15);
    if (coopIds.length === 0) {
      return res.json({ deliveryByCoop: {} });
    }
    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.json({ deliveryByCoop: {} });
    }
    const { data } = await sb
      .from('delivery_configs')
      .select('cooperative_id, default_fee_npr, free_delivery_threshold_npr, minimum_order_npr')
      .in('cooperative_id', coopIds);

    const deliveryByCoop: Record<
      string,
      { default_fee_npr: number; free_delivery_threshold_npr: number; minimum_order_npr: number }
    > = {};
    for (const row of data || []) {
      deliveryByCoop[String(row.cooperative_id)] = {
        default_fee_npr: Number(row.default_fee_npr || 0),
        free_delivery_threshold_npr: Number(row.free_delivery_threshold_npr || 0),
        minimum_order_npr: Number(row.minimum_order_npr || 0),
      };
    }
    res.json({ deliveryByCoop });
  } catch {
    res.json({ deliveryByCoop: {} });
  }
});

// Public Support Contacts & COD OTP Threshold (backed by platform_settings -> branding)
publicRouter.get('/support-contacts', async (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=180, stale-while-revalidate=600');
  if (supportContactsCache && Date.now() < supportContactsCache.expiresAt) {
    return res.json(supportContactsCache.payload);
  }
  const fallbackThreshold = Number(process.env.COD_OTP_THRESHOLD_NPR || 10000);
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.json({ supportPhone: '', supportWhatsapp: '', codOtpThresholdNpr: fallbackThreshold });
    }
    const { data } = await sb.from('platform_settings').select('value_json').eq('key', 'branding').maybeSingle();
    const branding = (data ? parseJsonField(data.value_json, {}) : {}) as Record<string, unknown>;
    const rawThreshold = Number(branding.cod_otp_threshold_npr);
    const codOtpThresholdNpr =
      Number.isFinite(rawThreshold) && rawThreshold >= 0 ? rawThreshold : fallbackThreshold;
    const payload = {
      supportPhone: typeof branding.support_phone === 'string' ? branding.support_phone.trim() : '',
      supportWhatsapp: typeof branding.support_whatsapp === 'string' ? branding.support_whatsapp.trim() : '',
      codOtpThresholdNpr,
    };
    supportContactsCache = { payload, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
    res.json(payload);
  } catch {
    res.json({ supportPhone: '', supportWhatsapp: '', codOtpThresholdNpr: fallbackThreshold });
  }
});

interface StoredProductReview {
  id: string;
  orderId: string;
  authorName: string;
  rating: number;
  comment: string;
  verifiedPurchase: true;
  createdAt: string;
}

function timingSafeEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// Verified Buyer Product Reviews (GET)
publicRouter.get('/products/:slug/reviews', async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) return res.json({ reviews: [], count: 0, averageRating: 0 });
    const slug = String(req.params.slug || '').trim();
    const { data: prod } = await sb
      .from('products')
      .select('id')
      .eq('slug', slug)
      .is('deleted_at', null)
      .maybeSingle();
    if (!prod) return res.status(404).json({ error: 'उत्पादन फेला परेन।' });

    const { data: row } = await sb
      .from('platform_settings')
      .select('value_json')
      .eq('key', `reviews:${String(prod.id)}`)
      .maybeSingle();
    const parsed = row ? parseJsonField(row.value_json, []) : [];
    const list = (Array.isArray(parsed) ? parsed : []) as StoredProductReview[];
    const publicReviews = list.map((r) => ({
      id: r.id,
      authorName: r.authorName,
      rating: r.rating,
      comment: r.comment,
      verifiedPurchase: true,
      createdAt: r.createdAt,
    }));
    const count = publicReviews.length;
    const averageRating =
      count > 0 ? Number((publicReviews.reduce((s, r) => s + Number(r.rating || 0), 0) / count).toFixed(1)) : 0;

    res.json({ reviews: publicReviews, count, averageRating });
  } catch (err) {
    console.error('[GET /products/:slug/reviews] Error:', err);
    res.json({ reviews: [], count: 0, averageRating: 0 });
  }
});

// Verified Buyer Product Reviews (POST — requires a real delivered order for this product)
publicRouter.post('/products/:slug/reviews', rateLimit('post_review', 10, 10 * 60 * 1000), async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) return res.status(503).json({ error: 'डाटाबेस जडान उपलब्ध छैन।' });
    const slug = String(req.params.slug || '').trim();
    const ratingNum = Math.floor(Number(req.body?.rating));
    const comment = String(req.body?.comment || '').trim().slice(0, 800);
    const authorNameInput = String(req.body?.authorName || '').trim().slice(0, 80);
    const orderNumber = String(req.body?.orderNumber || '').trim();
    const accessToken = String(req.body?.token || '').trim();

    if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      return res.status(400).json({ error: 'कृपया १ देखि ५ सम्मको रेटिङ छान्नुहोस्।' });
    }
    if (comment.length < 5) {
      return res.status(400).json({ error: 'कृपया कम्तीमा ५ अक्षरको समीक्षा लेख्नुहोस्।' });
    }

    const { data: prod } = await sb
      .from('products')
      .select('id')
      .eq('slug', slug)
      .is('deleted_at', null)
      .maybeSingle();
    if (!prod) return res.status(404).json({ error: 'उत्पादन फेला परेन।' });
    const productId = String(prod.id);

    let verifiedOrder: { id: string; customer_name: string } | null = null;

    if (orderNumber && accessToken) {
      const { data: guestOrder } = await sb
        .from('orders')
        .select('id, status, customer_name, guest_access_token, order_items!inner(product_id)')
        .eq('order_number', orderNumber)
        .eq('order_items.product_id', productId)
        .limit(1)
        .maybeSingle();

      if (
        guestOrder &&
        guestOrder.status === 'delivered' &&
        guestOrder.guest_access_token &&
        timingSafeEquals(accessToken, String(guestOrder.guest_access_token))
      ) {
        verifiedOrder = { id: String(guestOrder.id), customer_name: String(guestOrder.customer_name || 'क्रेता') };
      }
    } else if (req.authUser) {
      const { data: buyerOrders } = await sb
        .from('orders')
        .select('id, status, customer_name, order_items!inner(product_id)')
        .eq('buyer_user_id', req.authUser.id)
        .eq('status', 'delivered')
        .eq('order_items.product_id', productId)
        .order('created_at', { ascending: false })
        .limit(5);

      if (buyerOrders && buyerOrders.length > 0) {
        verifiedOrder = {
          id: String(buyerOrders[0].id),
          customer_name: String(buyerOrders[0].customer_name || req.authUser.full_name || 'क्रेता'),
        };
      }
    }

    if (!verifiedOrder) {
      return res.status(403).json({
        error:
          'प्रमाणित समीक्षा केवल डेलिभरी भइसकेको अर्डर भएका खरिदकर्ताले मात्र लेख्न सक्छन् (लगइन वा अर्डर नम्बर र सुरक्षा टोकन प्रविष्ट गर्नुहोस्)।',
      });
    }

    const settingsKey = `reviews:${productId}`;
    const { data: existingRow } = await sb
      .from('platform_settings')
      .select('value_json')
      .eq('key', settingsKey)
      .maybeSingle();
    const parsed = existingRow ? parseJsonField(existingRow.value_json, []) : [];
    const current = (Array.isArray(parsed) ? parsed : []) as StoredProductReview[];

    if (current.some((r) => r.orderId === verifiedOrder!.id)) {
      return res.status(409).json({ error: 'यस अर्डरबाट यो उत्पादनको समीक्षा पहिल्यै पेश गरिसक्नुभएको छ।' });
    }

    const newReview: StoredProductReview = {
      id: crypto.randomUUID(),
      orderId: verifiedOrder.id,
      authorName: authorNameInput || verifiedOrder.customer_name,
      rating: ratingNum,
      comment,
      verifiedPurchase: true,
      createdAt: new Date().toISOString(),
    };

    const nextList = [newReview, ...current].slice(0, 200);
    const { error: upsertErr } = await sb.from('platform_settings').upsert(
      {
        key: settingsKey,
        value_json: nextList,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
    if (upsertErr) return res.status(500).json({ error: 'समीक्षा सुरक्षित गर्न सकिएन।' });

    res.status(201).json({
      ok: true,
      review: {
        id: newReview.id,
        authorName: newReview.authorName,
        rating: newReview.rating,
        comment: newReview.comment,
        verifiedPurchase: true,
        createdAt: newReview.createdAt,
      },
    });
  } catch (err) {
    console.error('[POST /products/:slug/reviews] Error:', err);
    res.status(500).json({ error: 'समीक्षा पेश गर्दा त्रुटि भयो।' });
  }
});

// ============================================================
// Public Social Impact Registry (Self-Announced / स्व-घोषित)
// ============================================================

publicRouter.get('/social-impact', async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.json({
        items: [],
        total: 0,
        page: 1,
        limit: 24,
        summary: {
          total_activities: 0,
          participating_cooperatives: 0,
          total_beneficiaries: 0,
          total_estimated_amount_npr: 0,
          total_volunteers: 0,
        },
        facets: { years: [], provinces: [], districts: [] },
      });
    }

    const province = typeof req.query.province === 'string' ? req.query.province.trim() : '';
    const district = typeof req.query.district === 'string' ? req.query.district.trim() : '';
    const municipality = typeof req.query.municipality === 'string' ? req.query.municipality.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const year = typeof req.query.year === 'string' ? req.query.year.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(48, Math.max(6, Number.parseInt(String(req.query.limit || '24'), 10) || 24));

    const all = await listAllSocialContributions(sb);
    const { filtered, years, provinces, districts } = filterSocialContributions(all, {
      province: province || undefined,
      district: district || undefined,
      municipality: municipality || undefined,
      category: category || undefined,
      year: year || undefined,
      q: q || undefined,
      include_non_published: false,
    });

    const summary = computeSocialImpactSummary(filtered);
    const offset = (page - 1) * limit;
    const pageSlice = filtered.slice(offset, offset + limit);
    const enriched = await enrichWithCooperativeInfo(sb, pageSlice);

    res.json({
      items: enriched,
      total: filtered.length,
      page,
      limit,
      summary,
      facets: { years, provinces, districts },
    });
  } catch (err) {
    console.error('[GET /public/social-impact] Error:', err);
    res.status(500).json({ error: 'सामाजिक योगदान विवरण लोड गर्न सकिएन।' });
  }
});

publicRouter.get('/social-impact/:id', async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) return res.status(404).json({ error: 'विवरण फेला परेन।' });
    const itemId = String(req.params.id || '').trim();
    const all = await listAllSocialContributions(sb);
    const hit = all.find((i) => matchesSocialIdentifier(i.id, itemId) && i.status === 'published');
    if (!hit) return res.status(404).json({ error: 'सामाजिक योगदान विवरण फेला परेन।' });
    const [enriched] = await enrichWithCooperativeInfo(sb, [hit]);
    res.json({ item: enriched });
  } catch (err) {
    console.error('[GET /public/social-impact/:id] Error:', err);
    res.status(500).json({ error: 'विवरण लोड गर्न सकिएन।' });
  }
});

publicRouter.get('/cooperatives/:slug/social-impact', async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) return res.json({ items: [], summary: computeSocialImpactSummary([]) });
    const rawSlug = String(req.params.slug || '').trim().toLowerCase();
    let { data: coop } = await sb
      .from('cooperatives')
      .select('id, slug')
      .eq('slug', rawSlug)
      .is('deleted_at', null)
      .maybeSingle();

    if (!coop) {
      const redirected = await resolveStoreSlugRedirect(sb, rawSlug);
      if (redirected) {
        const res2 = await sb
          .from('cooperatives')
          .select('id, slug')
          .eq('slug', redirected)
          .is('deleted_at', null)
          .maybeSingle();
        coop = res2.data;
      }
    }

    if (!coop) {
      return res.json({ items: [], summary: computeSocialImpactSummary([]) });
    }

    const all = await listAllSocialContributions(sb);
    const items = all.filter((i) => i.cooperative_id === String(coop.id) && i.status === 'published');
    const enriched = await enrichWithCooperativeInfo(sb, items);
    res.json({
      items: enriched,
      summary: computeSocialImpactSummary(items),
    });
  } catch (err) {
    console.error('[GET /public/cooperatives/:slug/social-impact] Error:', err);
    res.status(500).json({ error: 'सामाजिक योगदान विवरण लोड गर्न सकिएन।' });
  }
});

publicRouter.post('/track', rateLimit('public_analytics_track', 60, 60 * 1000), async (req, res) => {
  try {
    const validated = validateTrackPayload(req.body);
    if (!validated) {
      return res.status(400).json({ error: 'Invalid tracking event' });
    }

    const ua = String(req.headers['user-agent'] || '');
    if (isLikelyBotUserAgent(ua)) {
      return res.status(204).end();
    }

    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const visitorSeed = `${forwarded || req.ip || 'anon'}|${ua.slice(0, 64)}`;
    if (!shouldRecordDeduped(visitorSeed, validated)) {
      return res.status(204).end();
    }

    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.status(204).end();
    }

    await recordAnalyticsEvent(sb, validated);
    return res.status(204).end();
  } catch (err) {
    console.error('[POST /api/public/track] Error:', err);
    return res.status(204).end();
  }
});
