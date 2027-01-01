import crypto from 'crypto';
import { Router } from 'express';
import { rateLimit, requireCooperativeAccess, writeAuditLog } from '../auth.ts';
import { isValidNepalMobile, normalizeNepalPhone, sendAkashSms } from '../akash-sms.ts';
import {
  extractCooperativeDocumentOcrWithGemini,
  extractProductFromImageWithGemini,
  generateCoopBusinessInsightsWithGemini,
  generateProductWithGemini,
  GeminiAssistantError,
  getGeminiModel,
  isGeminiConfigured,
  planCoopCopilotWithGemini,
  prefillDashboardDraftWithGemini,
  prefillStoreBuilderWithGemini,
  type CopilotActionType,
  type CopilotPlannedActionRaw,
} from '../gemini.ts';
import {
  createSupabaseAuthUser,
  parseJsonField,
  requireSupabaseAdmin,
} from '../supabase-admin.ts';
import { resolveDocumentAccessUrl, uploadBase64ToSupabaseStorage } from '../storage.ts';
import { notifySuperAdmins } from '../services/notifications.ts';
import { validateNewPassword } from '../services/password-policy.ts';
import { isCoopLiveStatus, isValidOrgType } from '../../shared/organization-types.ts';
import { ensureEarlyAccessTrial } from '../services/early-access.ts';
import {
  buildMemberRecord,
  extractProducerMeta,
  isSafeMemberPhotoUrl,
  listCoopMembers,
  mutateCoopMembers,
} from '../services/coop-members.ts';
import {
  checkStoreSlugAvailability,
  recordStoreSlugRedirect,
} from '../services/store-slugs.ts';
import {
  buildNewSocialContributionRecord,
  computeSocialImpactSummary,
  listAllSocialContributions,
  mutateSocialContributions,
  validateSocialContributionInput,
} from '../services/social-contributions.ts';
import { getCooperativeInsights, parseInsightsDays } from '../services/insights.ts';

export const coopDashboardRouter = Router();

const NEPAL_OFFSET_MS = 345 * 60 * 1000; // Asia/Kathmandu UTC+05:45
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STAFF_PERMISSION_KEYS = [
  'manage_products',
  'manage_orders',
  'manage_inventory',
  'manage_store',
  'manage_staff',
  'view_reports',
  'manage_settings',
] as const;

function isSafeMediaUrl(val: string): boolean {
  const t = val.trim();
  if (!t) return false;
  if (t.startsWith('/') && !t.startsWith('//')) return true;
  if (t.startsWith('https://')) return true;
  if (t.startsWith('http://localhost') || t.startsWith('http://127.0.0.1')) return true;
  return false;
}

function isSubActive(sub: Record<string, unknown> | null): boolean {
  return Boolean(
    sub &&
      ['trial', 'active'].includes(String(sub.status)) &&
      new Date(String(sub.ends_at)).getTime() >= Date.now()
  );
}

function toNepalDateStr(input: string | number | Date): string {
  const ts = typeof input === 'number' ? input : new Date(input).getTime();
  return new Date(ts + NEPAL_OFFSET_MS).toISOString().slice(0, 10);
}

function sanitizeAiDetails(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const cleanArr = (v: unknown) =>
    Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 15) : [];
  const cleanSpecs = Array.isArray(obj.known_specifications)
    ? obj.known_specifications
        .map((s) => {
          const item = s as Record<string, unknown>;
          return { label: String(item?.label ?? '').trim(), value: String(item?.value ?? '').trim() };
        })
        .filter((s) => s.label && s.value)
        .slice(0, 15)
    : [];
  const cleanRecipes = Array.isArray(obj.recipe_suggestions)
    ? obj.recipe_suggestions
        .map((r) => {
          const item = r as Record<string, unknown>;
          return {
            title: String(item?.title ?? '').trim(),
            ingredients: cleanArr(item?.ingredients),
            steps: cleanArr(item?.steps),
          };
        })
        .filter((r) => r.title && (r.ingredients.length > 0 || r.steps.length > 0))
        .slice(0, 4)
    : [];

  return {
    product_type_detected: String(obj.product_type_detected ?? '').trim(),
    highlights: cleanArr(obj.highlights),
    known_specifications: cleanSpecs,
    ingredients_or_materials: cleanArr(obj.ingredients_or_materials),
    uses_and_benefits: cleanArr(obj.uses_and_benefits),
    preparation_or_usage: String(obj.preparation_or_usage ?? '').trim(),
    recipe_suggestions: cleanRecipes,
    storage_instructions: String(obj.storage_instructions ?? '').trim(),
    handling_instructions: String(obj.handling_instructions ?? '').trim(),
    safety_precautions: String(obj.safety_precautions ?? '').trim(),
    packaging_suggestions: String(obj.packaging_suggestions ?? '').trim(),
    needs_confirmation: cleanArr(obj.needs_confirmation),
  };
}

async function getCoopAndSub(coopId: string) {
  const sb = requireSupabaseAdmin();
  const [coopRes, subRes] = await Promise.all([
    sb.from('cooperatives').select('*').eq('id', coopId).single(),
    sb
      .from('subscriptions')
      .select('*, subscription_plans (code, name_ne, name_en, max_products, max_staff, max_storage_mb, features_json)')
      .eq('cooperative_id', coopId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  let sub: Record<string, unknown> | null = null;
  if (subRes.data) {
    const plan = (Array.isArray(subRes.data.subscription_plans)
      ? subRes.data.subscription_plans[0]
      : subRes.data.subscription_plans) as Record<string, unknown> | null;
    const { subscription_plans: _sp, ...rest } = subRes.data as Record<string, unknown>;
    sub = {
      ...rest,
      plan_code: plan?.code ?? null,
      plan_name_ne: plan?.name_ne ?? null,
      plan_name_en: plan?.name_en ?? null,
      max_products: plan?.max_products ?? 15,
      max_staff: plan?.max_staff ?? 2,
      max_storage_mb: plan?.max_storage_mb ?? 200,
      features_json: plan?.features_json ?? {},
    };
  }

  return { coop: coopRes.data as Record<string, unknown>, sub };
}

// 1. Overview & Analytics
coopDashboardRouter.get('/overview', requireCooperativeAccess(), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();

  const [{ coop, sub }, allOrdersRes, allProductsRes, storeRes, docsCountRes] = await Promise.all([
    getCoopAndSub(coopId),
    sb
      .from('orders')
      .select('id, order_number, customer_name, total_npr, status, created_at')
      .eq('cooperative_id', coopId)
      .order('created_at', { ascending: false }),
    sb
      .from('products')
      .select('id, sku, name_ne, name_en, status, stock_quantity, low_stock_threshold')
      .eq('cooperative_id', coopId)
      .is('deleted_at', null)
      .order('stock_quantity', { ascending: true }),
    sb
      .from('stores')
      .select('logo_url, banner_url, store_name_ne, store_name_en, is_published')
      .eq('cooperative_id', coopId)
      .maybeSingle(),
    sb
      .from('cooperative_documents')
      .select('*', { count: 'exact', head: true })
      .eq('cooperative_id', coopId),
  ]);

  const allOrders = (allOrdersRes.data || []) as Array<{
    id: string;
    order_number: string;
    customer_name: string;
    total_npr: number;
    status: string;
    created_at: string;
  }>;
  const allProducts = (allProductsRes.data || []) as Array<Record<string, unknown>>;

  const nowMs = Date.now();
  const todayStr = toNepalDateStr(nowMs);
  const currentMonthStr = todayStr.slice(0, 7);

  // Build full 14-day Nepal-timezone calendar series (oldest -> newest)
  const dayBuckets = new Map<string, { day: string; revenue: number; order_count: number }>();
  const dayOrder: string[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const dayStr = toNepalDateStr(nowMs - offset * 24 * 60 * 60 * 1000);
    dayOrder.push(dayStr);
    dayBuckets.set(dayStr, { day: dayStr, revenue: 0, order_count: 0 });
  }

  let totalSales = 0;
  let todaySales = 0;
  let monthlySales = 0;
  let pendingOrders = 0;
  let last14DaysRevenue = 0;
  let last14DaysOrders = 0;
  let olderOrdersCount = 0;

  for (const ord of allOrders) {
    const isExcluded = ord.status === 'cancelled' || ord.status === 'refunded';
    const amount = isExcluded ? 0 : Number(ord.total_npr || 0);
    const ordDay = toNepalDateStr(ord.created_at);

    if (!isExcluded) {
      totalSales += amount;
      if (ordDay === todayStr) todaySales += amount;
      if (ordDay.startsWith(currentMonthStr)) monthlySales += amount;
    }
    if (ord.status === 'pending') {
      pendingOrders += 1;
    }

    const bucket = dayBuckets.get(ordDay);
    if (bucket) {
      bucket.order_count += 1;
      bucket.revenue = Number((bucket.revenue + amount).toFixed(2));
      last14DaysOrders += 1;
      last14DaysRevenue = Number((last14DaysRevenue + amount).toFixed(2));
    } else {
      olderOrdersCount += 1;
    }
  }

  const dailySales = dayOrder.map((d) => dayBuckets.get(d)!);
  const lowStockItems = allProducts
    .filter((p) => Number(p.stock_quantity) <= Number(p.low_stock_threshold))
    .slice(0, 10);

  res.json({
    cooperative: coop,
    store: storeRes.data || null,
    subscription: sub,
    metrics: {
      total_sales: Number(totalSales.toFixed(2)),
      today_sales: Number(todaySales.toFixed(2)),
      monthly_sales: Number(monthlySales.toFixed(2)),
      total_orders: allOrders.length,
      pending_orders: pendingOrders,
    },
    productStats: {
      total_products: allProducts.length,
      published_products: allProducts.filter((p) => p.status === 'published').length,
      low_stock_count: allProducts.filter((p) => Number(p.stock_quantity) <= Number(p.low_stock_threshold)).length,
    },
    lowStockItems,
    dailySales,
    salesMeta: {
      last14DaysRevenue,
      last14DaysOrders,
      olderOrdersCount,
    },
    documentsCount: docsCountRes.count || 0,
    recentOrders: allOrders.slice(0, 8),
  });
});

function sanitizeHttpUrl(raw?: unknown): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().slice(0, 400);
  } catch {
    return null;
  }
}

coopDashboardRouter.patch('/organization-profile', requireCooperativeAccess('manage_settings'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const b = req.body || {};

  const safeWebsiteUrl = b.websiteUrl !== undefined ? sanitizeHttpUrl(b.websiteUrl) : undefined;
  if (b.websiteUrl !== undefined && String(b.websiteUrl || '').trim() && !safeWebsiteUrl) {
    return res.status(400).json({ error: 'मान्य वेबसाइट URL (https://...) प्रविष्ट गर्नुहोस्।' });
  }
  const safeFacebookUrl = b.facebookUrl !== undefined ? sanitizeHttpUrl(b.facebookUrl) : undefined;
  if (b.facebookUrl !== undefined && String(b.facebookUrl || '').trim() && !safeFacebookUrl) {
    return res.status(400).json({ error: 'मान्य फेसबुक पेज URL (https://...) प्रविष्ट गर्नुहोस्।' });
  }

  const patch: Record<string, unknown> = {};
  if (b.cooperativeType !== undefined) {
    const candidateType = String(b.cooperativeType || '').trim();
    if (!isValidOrgType(candidateType)) {
      return res.status(400).json({ error: 'अमान्य संस्था / समूह प्रकार चयन गरिएको छ।' });
    }
    patch.cooperative_type = candidateType;
  }
  if (b.province !== undefined) {
    patch.province = String(b.province || '').trim().slice(0, 120);
  }
  if (b.district !== undefined) {
    patch.district = String(b.district || '').trim().slice(0, 120);
  }
  if (b.municipality !== undefined) {
    patch.municipality = String(b.municipality || '').trim().slice(0, 160);
  }
  if (b.wardNumber !== undefined) {
    patch.ward_number = String(b.wardNumber || '').trim().slice(0, 20);
  }
  if (b.toleAddress !== undefined) {
    patch.tole_address = String(b.toleAddress || '').trim().slice(0, 200);
  }

  if (b.websiteUrl !== undefined) patch.website_url = safeWebsiteUrl;
  if (b.facebookUrl !== undefined) patch.facebook_url = safeFacebookUrl;
  if (b.whatsappNumber !== undefined) patch.whatsapp_number = String(b.whatsappNumber || '').trim().slice(0, 40) || null;
  if (b.productionCapacity !== undefined) patch.production_capacity = String(b.productionCapacity || '').trim().slice(0, 300) || null;
  if (b.productsSummary !== undefined) patch.products_summary = String(b.productsSummary || '').trim().slice(0, 600) || null;
  if (b.authorizedRepName !== undefined) {
    patch.authorized_rep_name = String(b.authorizedRepName || '').trim().slice(0, 120);
  }
  if (b.authorizedRepDesignation !== undefined) {
    patch.authorized_rep_designation = String(b.authorizedRepDesignation || '').trim().slice(0, 120);
  }
  if (b.nameNe !== undefined && String(b.nameNe).trim()) {
    patch.name_ne = String(b.nameNe).trim().slice(0, 180);
  }
  if (b.nameEn !== undefined && String(b.nameEn).trim()) {
    patch.name_en = String(b.nameEn).trim().slice(0, 180);
  }
  if (b.contactEmail !== undefined) {
    const cleanEmail = String(b.contactEmail || '').trim().toLowerCase();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'मान्य इमेल ठेगाना प्रविष्ट गर्नुहोस्।' });
    }
    patch.contact_email = cleanEmail || null;
  }

  if (b.registrationNumber !== undefined) {
    const cleanRegNo = String(b.registrationNumber || '').trim().slice(0, 80);
    if (cleanRegNo) {
      const { data: dup } = await sb
        .from('cooperatives')
        .select('id')
        .eq('registration_number', cleanRegNo)
        .neq('id', coopId)
        .limit(1)
        .maybeSingle();
      if (dup) {
        return res.status(400).json({ error: 'यो दर्ता नम्बर पहिले नै अर्को संस्थामा दर्ता भइसकेको छ।' });
      }
      patch.registration_number = cleanRegNo;
    } else {
      patch.registration_number = null;
    }
  }
  if (b.registrationAuthority !== undefined) {
    patch.registration_authority = String(b.registrationAuthority || '').trim().slice(0, 160) || null;
  }
  if (b.registrationDateAd !== undefined) {
    const rawAd = String(b.registrationDateAd || '').trim();
    if (rawAd && !/^\d{4}-\d{2}-\d{2}$/.test(rawAd)) {
      return res.status(400).json({ error: 'दर्ता मिति (AD) YYYY-MM-DD ढाँचामा हुनुपर्छ।' });
    }
    patch.registration_date_ad = rawAd || null;
  }
  if (b.registrationDateBs !== undefined) {
    patch.registration_date_bs = String(b.registrationDateBs || '').trim().slice(0, 40) || null;
  }
  if (b.panVatNumber !== undefined) {
    patch.pan_vat_number = String(b.panVatNumber || '').trim().slice(0, 40) || null;
  }

  let requestedNewSlug: string | null = null;
  if (b.slug !== undefined) {
    const check = await checkStoreSlugAvailability(sb, b.slug, coopId);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }
    requestedNewSlug = check.slug;
    patch.slug = check.slug;
  }

  const hasNewPassword = b.newPassword !== undefined && String(b.newPassword).length > 0;
  if (hasNewPassword) {
    const rawPass = String(b.newPassword);
    const passCheck = validateNewPassword(rawPass);
    if (!passCheck.valid) {
      return res.status(400).json({ error: passCheck.error });
    }
    const { error: passErr } = await sb.auth.admin.updateUserById(req.authUser!.id, {
      password: rawPass,
    });
    if (passErr) {
      return res.status(400).json({ error: 'पासवर्ड अद्यावधिक गर्न सकिएन।' });
    }
  }

  if (Object.keys(patch).length === 0 && !hasNewPassword) {
    return res.status(400).json({ error: 'अद्यावधिक गर्नको लागि कुनै विवरण प्राप्त भएन।' });
  }

  if (Object.keys(patch).length > 0) {
    const { data: existingCoop } = await sb
      .from('cooperatives')
      .select('slug, cooperative_type, province, district, municipality, ward_number, tole_address, authorized_rep_name, org_metadata_json, owner_user_id')
      .eq('id', coopId)
      .single();
    const previousSlug = String(existingCoop?.slug || '').trim();

    const prevMeta = parseJsonField<Record<string, unknown>>(existingCoop?.org_metadata_json, {});
    const effType = String(patch.cooperative_type ?? existingCoop?.cooperative_type ?? '');
    const effProv = String(patch.province ?? existingCoop?.province ?? '').trim();
    const effDist = String(patch.district ?? existingCoop?.district ?? '').trim();
    const effMuni = String(patch.municipality ?? existingCoop?.municipality ?? '').trim();
    const effWard = String(patch.ward_number ?? existingCoop?.ward_number ?? '').trim();
    const effTole = String(patch.tole_address ?? existingCoop?.tole_address ?? '').trim();
    const effRep = String(patch.authorized_rep_name ?? existingCoop?.authorized_rep_name ?? '').trim();

    const nextMeta: Record<string, unknown> = {
      ...prevMeta,
      ...(b.cooperativeType !== undefined ? { categoryConfirmed: true } : {}),
      coreProfileCompleted: Boolean(effProv && effDist && effMuni && effRep && effType),
    };
    if (b.cooperativeType !== undefined) {
      if (effType === 'home_based_producer') {
        nextMeta.sellerSubType = 'home_based_producer';
      } else {
        delete nextMeta.sellerSubType;
      }
    }
    patch.org_metadata_json = nextMeta;

    let { data: updated, error } = await sb
      .from('cooperatives')
      .update(patch)
      .eq('id', coopId)
      .select('*')
      .single();

    if (
      error &&
      error.code === '23514' &&
      patch.cooperative_type === 'home_based_producer'
    ) {
      const retry = await sb
        .from('cooperatives')
        .update({
          ...patch,
          cooperative_type: 'agro_farm_individual',
          org_metadata_json: { ...nextMeta, sellerSubType: 'home_based_producer' },
        })
        .eq('id', coopId)
        .select('*')
        .single();
      updated = retry.data;
      error = retry.error;
    }

    if (error) {
      return res.status(400).json({ error: 'संस्था प्रोफाइल अद्यावधिक गर्न सकिएन।' });
    }

    if (requestedNewSlug && previousSlug && requestedNewSlug !== previousSlug) {
      await recordStoreSlugRedirect(sb, previousSlug, requestedNewSlug);
    }

    if (effMuni && effDist) {
      const muniWard = effWard ? `${effMuni}-${effWard}` : effMuni;
      const addrStr = [muniWard, effDist].filter(Boolean).join(', ');
      const pickupStr = [effTole, muniWard, effDist].filter(Boolean).join(', ');
      const { data: currStore } = await sb.from('stores').select('address_text').eq('cooperative_id', coopId).maybeSingle();
      if (!currStore?.address_text || b.municipality !== undefined || b.district !== undefined) {
        await sb.from('stores').update({ address_text: addrStr }).eq('cooperative_id', coopId);
        await sb
          .from('delivery_configs')
          .update({
            delivery_areas_json: [effDist, 'काठमाडौँ उपत्यका'],
            pickup_address_ne: pickupStr,
          })
          .eq('cooperative_id', coopId);
      }
    }

    if (patch.authorized_rep_name && existingCoop?.owner_user_id) {
      await sb
        .from('profiles')
        .update({ full_name: String(patch.authorized_rep_name) })
        .eq('id', existingCoop.owner_user_id);
    }

    return res.json({ ok: true, cooperative: updated, passwordUpdated: hasNewPassword });
  }

  const { data: currentCoop } = await sb.from('cooperatives').select('*').eq('id', coopId).single();
  res.json({ ok: true, cooperative: currentCoop, passwordUpdated: hasNewPassword });
});

// 2. Store Builder & Settings
coopDashboardRouter.get('/store', requireCooperativeAccess(), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const [storeRes, coopRes] = await Promise.all([
    sb.from('stores').select('*').eq('cooperative_id', coopId).single(),
    sb.from('cooperatives').select('slug, status').eq('id', coopId).single(),
  ]);

  const store = storeRes.data as Record<string, unknown>;
  res.json({
    cooperative: coopRes.data,
    store: {
      ...store,
      sections: parseJsonField(store?.sections_json, []),
      socialLinks: parseJsonField(store?.social_links_json, {}),
      draftConfig: store?.draft_config_json ? parseJsonField(store.draft_config_json, null) : null,
    },
  });
});

coopDashboardRouter.put('/store', requireCooperativeAccess('manage_store'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const [{ coop, sub }, existingStoreRes] = await Promise.all([
    getCoopAndSub(coopId),
    sb.from('stores').select('logo_url, banner_url, draft_config_json').eq('cooperative_id', coopId).maybeSingle(),
  ]);
  const existingStore = existingStoreRes.data as Record<string, unknown> | null;
  const existingDraft = parseJsonField<Record<string, unknown> | null>(existingStore?.draft_config_json, null);
  const body = req.body || {};

  if (typeof body.logo_url === 'string' && body.logo_url.trim() && !isSafeMediaUrl(body.logo_url)) {
    return res.status(400).json({ error: 'अमान्य लोगो छवि URL। कृपया https वा अपलोड प्रयोग गर्नुहोस्।' });
  }
  if (typeof body.banner_url === 'string' && body.banner_url.trim() && !isSafeMediaUrl(body.banner_url)) {
    return res.status(400).json({ error: 'अमान्य ब्यानर छवि URL। कृपया https वा अपलोड प्रयोग गर्नुहोस्।' });
  }

  let logoUrl =
    (typeof body.logo_url === 'string' && body.logo_url.trim()) ||
    (typeof existingDraft?.logo_url === 'string' && existingDraft.logo_url.trim()) ||
    (typeof existingStore?.logo_url === 'string' && existingStore.logo_url.trim()) ||
    (typeof coop?.logo_url === 'string' && coop.logo_url.trim()) ||
    '';
  let bannerUrl =
    (typeof body.banner_url === 'string' && body.banner_url.trim()) ||
    (typeof existingDraft?.banner_url === 'string' && existingDraft.banner_url.trim()) ||
    (typeof existingStore?.banner_url === 'string' && existingStore.banner_url.trim()) ||
    '';
  try {
    if (body.logoBase64 && String(body.logoBase64).startsWith('data:')) {
      logoUrl = (
        await uploadBase64ToSupabaseStorage({
          dataUrl: String(body.logoBase64),
          bucket: 'cooperative-logos',
          folder: coopId,
        })
      ).url;
    }
    if (body.bannerBase64 && String(body.bannerBase64).startsWith('data:')) {
      bannerUrl = (
        await uploadBase64ToSupabaseStorage({
          dataUrl: String(body.bannerBase64),
          bucket: 'store-banners',
          folder: coopId,
        })
      ).url;
    }
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'छवि अपलोड त्रुटि।' });
  }

  const publishRequested = Boolean(body.publish);
  if (publishRequested && !isCoopLiveStatus(String(coop.status || ''))) {
    return res.status(403).json({
      error:
        coop.status === 'pending_otp'
          ? 'पसल प्रकाशित गर्नुअघि कृपया मोबाइल OTP प्रमाणित गर्नुहोस्।'
          : 'तपाईंको खाता हाल निलम्बित वा रोकिएको अवस्थामा छ। कृपया सहायतामा सम्पर्क गर्नुहोस्।',
    });
  }
  if (publishRequested && !isSubActive(sub)) {
    const ensured = coop.status === 'pending_review' ? await ensureEarlyAccessTrial(sb, coopId) : false;
    if (!ensured) {
      return res.status(403).json({
        error: 'पसल प्रकाशित गर्न सक्रिय सदस्यता योजना आवश्यक छ।',
      });
    }
  }

  const allowedThemes = ['himalayan_stone', 'ilam_emerald', 'palpa_crimson', 'mustang_slate'];
  const allowedFonts = ['noto_jakarta', 'serif_editorial', 'modern_outfit'];
  const themeKey = allowedThemes.includes(body.theme_key) ? body.theme_key : 'himalayan_stone';
  const fontKey = allowedFonts.includes(body.font_key) ? body.font_key : 'noto_jakarta';

  const sanitizedSections = Array.isArray(body.sections)
    ? body.sections.map((s: Record<string, unknown>) => ({
        id: String(s.id || crypto.randomUUID()),
        type: String(s.type || 'featured_products'),
        visible: Boolean(s.visible),
        title_ne: String(s.title_ne || ''),
        title_en: String(s.title_en || ''),
      }))
    : [];

  const updatePayload = {
    store_name_ne: String(body.store_name_ne || ''),
    store_name_en: String(body.store_name_en || ''),
    tagline_ne: String(body.tagline_ne || ''),
    tagline_en: String(body.tagline_en || ''),
    theme_key: themeKey,
    primary_color: /^#[0-9A-Fa-f]{6}$/.test(String(body.primary_color || '')) ? body.primary_color : '#0F6B46',
    accent_color: /^#[0-9A-Fa-f]{6}$/.test(String(body.accent_color || '')) ? body.accent_color : '#15803D',
    font_key: fontKey,
    logo_url: logoUrl || '/images/hero-nepal-cooperative.jpg',
    banner_url: bannerUrl || '/images/hero-nepal-cooperative.jpg',
    intro_ne: String(body.intro_ne || ''),
    intro_en: String(body.intro_en || ''),
    mission_ne: String(body.mission_ne || ''),
    mission_en: String(body.mission_en || ''),
    vision_ne: String(body.vision_ne || ''),
    vision_en: String(body.vision_en || ''),
    notice_ne: String(body.notice_ne || ''),
    notice_en: String(body.notice_en || ''),
    footer_text_ne: String(body.footer_text_ne || ''),
    footer_text_en: String(body.footer_text_en || ''),
    contact_phone: String(body.contact_phone || ''),
    contact_email: String(body.contact_email || ''),
    address_text: String(body.address_text || ''),
    custom_domain: body.custom_domain ? String(body.custom_domain).trim().toLowerCase() : null,
    social_links_json: body.socialLinks || {},
    sections_json: sanitizedSections,
  };

  if (publishRequested) {
    const { error } = await sb
      .from('stores')
      .update({
        ...updatePayload,
        draft_config_json: null,
        is_published: true,
        published_at: new Date().toISOString(),
      })
      .eq('cooperative_id', coopId);
    if (error) {
      console.error('[PUT /store publish] Error:', error.message);
      return res.status(400).json({ error: 'पसल विवरण प्रकाशित गर्न सकिएन।' });
    }

    if (updatePayload.logo_url && updatePayload.logo_url !== '/images/hero-nepal-cooperative.jpg') {
      await sb.from('cooperatives').update({ logo_url: updatePayload.logo_url }).eq('id', coopId);
    }
  } else {
    const { error } = await sb
      .from('stores')
      .update({
        draft_config_json: {
          ...updatePayload,
          sections: sanitizedSections,
          socialLinks: body.socialLinks || {},
        },
      })
      .eq('cooperative_id', coopId);
    if (error) {
      console.error('[PUT /store draft] Error:', error.message);
      return res.status(400).json({ error: 'पसल मस्यौदा सुरक्षित गर्न सकिएन।' });
    }
  }

  await writeAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: req.authUser!.role,
    cooperativeId: coopId,
    action: publishRequested ? 'store_published' : 'store_draft_saved',
    entityType: 'store',
    entityId: coopId,
    ipAddress: req.ip,
  });

  res.json({
    ok: true,
    published: publishRequested,
    logo_url: updatePayload.logo_url,
    banner_url: updatePayload.banner_url,
  });
});

coopDashboardRouter.post(
  '/store/ai-prefill',
  rateLimit('coop_store_ai', 15, 10 * 60 * 1000),
  requireCooperativeAccess('manage_store'),
  async (req, res) => {
    const coopId = req.cooperativeId!;
    const language: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';
    const hint = String(req.body?.hint || '').trim();
    if (!isGeminiConfigured()) {
      return res.status(503).json({
        error:
          language === 'ne'
            ? 'AI सेवा हाल कन्फिगर गरिएको छैन। कृपया म्यानुअल रूपमा भर्नुहोस्।'
            : 'AI service is currently unconfigured.',
      });
    }
    try {
      const { coop } = await getCoopAndSub(coopId);
      const prefill = await prefillStoreBuilderWithGemini({
        coopNameNe: String(coop?.name_ne || ''),
        coopNameEn: String(coop?.name_en || ''),
        district: String(coop?.district || ''),
        cooperativeType: String(coop?.cooperative_type || 'multipurpose'),
        hint: hint || undefined,
        language,
      });
      res.json({ prefill });
    } catch (err) {
      if (err instanceof GeminiAssistantError) {
        return res.status(err.httpStatus).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({ error: 'AI स्टोर विवरण तयार पार्न सकिएन।' });
    }
  }
);

coopDashboardRouter.post(
  '/ai-quick-fill',
  rateLimit('coop_quick_ai', 20, 10 * 60 * 1000),
  requireCooperativeAccess(),
  async (req, res) => {
    const coopId = req.cooperativeId!;
    const kind = req.body?.kind;
    if (!['promotion', 'delivery', 'support'].includes(kind)) {
      return res.status(400).json({ error: 'Invalid AI quick-fill kind.' });
    }
    const language: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';
    const hint = String(req.body?.hint || '').trim();
    if (!isGeminiConfigured()) {
      return res.status(503).json({
        error:
          language === 'ne'
            ? 'AI सेवा हाल कन्फिगर गरिएको छैन। कृपया म्यानुअल रूपमा भर्नुहोस्।'
            : 'AI service is currently unconfigured.',
      });
    }
    try {
      const { coop } = await getCoopAndSub(coopId);
      const draft = await prefillDashboardDraftWithGemini({
        kind,
        hint: hint || undefined,
        coopName: language === 'ne' ? String(coop?.name_ne || '') : String(coop?.name_en || ''),
        district: String(coop?.district || ''),
        language,
      });
      res.json({ draft });
    } catch (err) {
      if (err instanceof GeminiAssistantError) {
        return res.status(err.httpStatus).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({ error: 'AI ड्राफ्ट तयार पार्न सकिएन।' });
    }
  }
);

// 3. Cooperative Categories
coopDashboardRouter.get('/categories', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const [globalRes, coopRes] = await Promise.all([
    sb.from('global_categories').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
    sb
      .from('cooperative_categories')
      .select('*')
      .eq('cooperative_id', req.cooperativeId!)
      .order('sort_order', { ascending: true }),
  ]);
  res.json({ globalCategories: globalRes.data || [], coopCategories: coopRes.data || [] });
});

coopDashboardRouter.post('/categories', requireCooperativeAccess('manage_products'), async (req, res) => {
  const { nameNe, nameEn } = req.body || {};
  if (!nameNe || !nameEn) return res.status(400).json({ error: 'नेपाली र अंग्रेजी वर्ग नाम आवश्यक छ।' });
  const sb = requireSupabaseAdmin();
  const slug =
    String(nameEn)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `cat-${Date.now()}`;

  const { data, error } = await sb
    .from('cooperative_categories')
    .insert({
      cooperative_id: req.cooperativeId!,
      slug: `${slug}-${crypto.randomBytes(2).toString('hex')}`,
      name_ne: nameNe,
      name_en: nameEn,
    })
    .select('id')
    .single();

  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({ id: data.id });
});

coopDashboardRouter.delete('/categories/:id', requireCooperativeAccess('manage_products'), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { error } = await sb
    .from('cooperative_categories')
    .delete()
    .eq('id', req.params.id)
    .eq('cooperative_id', req.cooperativeId!);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ ok: true });
});

// 4. Products, Rich Content, Inventory & AI Product Assistant
coopDashboardRouter.get('/products/ai-quota', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: quota, error } = await sb.rpc('get_coop_ai_quota', {
    p_cooperative_id: req.cooperativeId!,
    p_daily_limit: 2,
  });
  if (error) return res.status(500).json({ error: error.message });
  res.json({
    quota,
    geminiConfigured: isGeminiConfigured(),
    model: getGeminiModel(),
    timezone: 'Asia/Kathmandu',
  });
});

coopDashboardRouter.get('/products/ai-history', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data, error } = await sb
    .from('ai_product_generations')
    .select(
      'id, product_id, mode, product_name_input, language, generation_date_ktm, model, status, counts_toward_quota, generated_payload_json, error_message, prompt_tokens, output_tokens, created_at, completed_at'
    )
    .eq('cooperative_id', req.cooperativeId!)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ history: data || [] });
});

coopDashboardRouter.post(
  '/products/ai-generate',
  rateLimit('coop_ai_generate', 12, 60 * 1000),
  requireCooperativeAccess('manage_products'),
  async (req, res) => {
    const coopId = req.cooperativeId!;
    const sb = requireSupabaseAdmin();
    const b = req.body || {};

    const productName = String(b.productName || '').trim();
    if (productName.length < 2 || productName.length > 200) {
      return res.status(400).json({ error: 'उत्पादनको नाम कम्तीमा २ अक्षरको प्रविष्ट गर्नुहोस्।' });
    }

    const language: 'ne' | 'en' = b.language === 'en' ? 'en' : 'ne';
    const mode: 'create' | 'edit' = b.mode === 'edit' ? 'edit' : 'create';
    const productId = b.productId ? String(b.productId).trim() : null;

    if (productId) {
      const { data: ownedProd } = await sb
        .from('products')
        .select('id')
        .eq('id', productId)
        .eq('cooperative_id', coopId)
        .maybeSingle();
      if (!ownedProd) {
        return res.status(404).json({ error: 'सम्बन्धित उत्पादन फेला परेन।' });
      }
    }

    if (!isGeminiConfigured()) {
      const { data: quota } = await sb.rpc('get_coop_ai_quota', {
        p_cooperative_id: coopId,
        p_daily_limit: 2,
      });
      return res.status(503).json({
        error: 'AI सेवा हाल कन्फिगर गरिएको छैन। कृपया म्यानुअल रूपमा उत्पादन विवरण भरेर सुरक्षित गर्नुहोस्।',
        code: 'AI_UNCONFIGURED',
        quota,
        manualFallback: true,
      });
    }

    const [coopRes, catsRes] = await Promise.all([
      sb.from('cooperatives').select('name_ne, name_en, cooperative_type, district').eq('id', coopId).single(),
      sb.from('global_categories').select('id, slug, name_ne, name_en').eq('is_active', true).order('sort_order', { ascending: true }),
    ]);

    const model = getGeminiModel();
    const { data: reservation, error: resErr } = await sb.rpc('reserve_coop_ai_generation', {
      p_cooperative_id: coopId,
      p_user_id: req.authUser!.id,
      p_product_id: productId,
      p_mode: mode,
      p_product_name: productName,
      p_language: language,
      p_model: model,
      p_daily_limit: 2,
    });

    if (resErr) {
      return res.status(500).json({ error: resErr.message || 'कोटा जाँच असफल।', manualFallback: true });
    }

    const reserveObj = (reservation || {}) as {
      allowed?: boolean;
      generationId?: string;
      used?: number;
      limit?: number;
      remaining?: number;
      dateKtm?: string;
    };

    if (!reserveObj.allowed || !reserveObj.generationId) {
      return res.status(429).json({
        error: `तपाईंको सहकारीको आजको निःशुल्क AI सीमा (${reserveObj.limit ?? 2} पटक / दिन, नेपाल समय) पूरा भइसकेको छ। भोलि पुनः प्रयास गर्नुहोस् वा म्यानुअल रूपमा विवरण प्रविष्ट गर्नुहोस्।`,
        code: 'DAILY_QUOTA_REACHED',
        quota: reserveObj,
        manualFallback: true,
      });
    }

    const generationId = reserveObj.generationId;
    const globalCategories = (catsRes.data || []) as Array<{
      id: string;
      slug: string;
      name_ne: string;
      name_en: string;
    }>;

    try {
      const coopData = (coopRes.data || {}) as Record<string, unknown>;
      const result = await generateProductWithGemini({
        productName,
        language,
        cooperativeName: String(coopData.name_ne || coopData.name_en || ''),
        cooperativeType: String(coopData.cooperative_type || ''),
        cooperativeDistrict: String(coopData.district || ''),
        existingNotes: b.existingNotes ? String(b.existingNotes).slice(0, 800) : undefined,
        knownSpecs: b.knownSpecs ? String(b.knownSpecs).slice(0, 600) : undefined,
        unitHint: b.unitHint ? String(b.unitHint).slice(0, 60) : undefined,
        globalCategories,
      });

      const matchedCat = globalCategories.find((c) => c.slug === result.data.suggested_category_slug);
      const { data: completedQuota } = await sb.rpc('complete_coop_ai_generation', {
        p_generation_id: generationId,
        p_status: 'completed',
        p_payload: result.data,
        p_error_message: null,
        p_prompt_tokens: result.promptTokens,
        p_output_tokens: result.outputTokens,
      });

      await writeAuditLog({
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.role,
        cooperativeId: coopId,
        action: 'ai_product_generated',
        entityType: 'ai_product_generation',
        entityId: generationId,
        metadata: { productName, language, model: result.model, mode },
        ipAddress: req.ip,
      });

      return res.json({
        generationId,
        generated: result.data,
        suggestedCategoryId: matchedCat?.id ?? '',
        model: result.model,
        quota: completedQuota || reserveObj,
      });
    } catch (err) {
      const isGeminiErr = err instanceof GeminiAssistantError;
      const errMsg = isGeminiErr ? err.message : 'AI उत्पादन विवरण सिर्जना असफल भयो।';
      const errCode = isGeminiErr ? err.code : 'AI_FAILED';
      const httpStatus = isGeminiErr ? err.httpStatus : 502;

      const { data: releasedQuota } = await sb.rpc('complete_coop_ai_generation', {
        p_generation_id: generationId,
        p_status: 'failed',
        p_payload: null,
        p_error_message: errMsg,
      });

      return res.status(httpStatus).json({
        error: errMsg,
        code: errCode,
        quota: releasedQuota,
        manualFallback: true,
      });
    }
  }
);

coopDashboardRouter.get('/products', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: rawProducts } = await sb
    .from('products')
    .select('*, product_images (image_url, is_primary), global_categories (name_ne, name_en)')
    .eq('cooperative_id', req.cooperativeId!)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  const products = (rawProducts || []).map((p: Record<string, unknown>) => {
    const imgs = (p.product_images as Array<{ image_url: string; is_primary?: boolean }>) || [];
    const cat = (Array.isArray(p.global_categories) ? p.global_categories[0] : p.global_categories) as Record<
      string,
      unknown
    > | null;
    const { product_images: _pi, global_categories: _gc, ...rest } = p;
    const aiDetails = parseJsonField(p.ai_details_json, {});
    const producerMeta = extractProducerMeta(aiDetails);
    return {
      ...rest,
      ai_details_json: aiDetails,
      seo_keywords_json: parseJsonField(p.seo_keywords_json, []),
      producer_type: producerMeta.type,
      producer_member_id: producerMeta.member_id,
      image_url: imgs.find((i) => i.is_primary)?.image_url || imgs[0]?.image_url || null,
      category_name_ne: cat?.name_ne ?? null,
      category_name_en: cat?.name_en ?? null,
    };
  });

  res.json({ products });
});

coopDashboardRouter.post('/products', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const { coop, sub } = await getCoopAndSub(coopId);
  const b = req.body || {};

  if (!b.nameNe || !b.nameEn || !b.sku || b.priceNpr === undefined) {
    return res.status(400).json({ error: 'उत्पादन नाम, SKU र मूल्य आवश्यक छन्।' });
  }

  const priceNpr = Number(b.priceNpr);
  if (!Number.isFinite(priceNpr) || priceNpr <= 0 || priceNpr > 10_000_000) {
    return res.status(400).json({ error: 'मान्य मूल्य (रु. १ देखि १,००,००,००० सम्म) प्रविष्ट गर्नुहोस्।' });
  }

  const hasDiscount = b.discountPriceNpr !== undefined && b.discountPriceNpr !== null && b.discountPriceNpr !== '';
  const discountPriceNpr = hasDiscount ? Number(b.discountPriceNpr) : null;
  if (discountPriceNpr !== null && (!Number.isFinite(discountPriceNpr) || discountPriceNpr <= 0 || discountPriceNpr >= priceNpr)) {
    return res.status(400).json({ error: 'छुट मूल्य वास्तविक मूल्यभन्दा कम र शून्यभन्दा बढी हुनुपर्छ।' });
  }

  const rawStock = b.stockQuantity !== undefined && b.stockQuantity !== '' ? Number(b.stockQuantity) : 0;
  if (!Number.isFinite(rawStock) || rawStock < 0 || rawStock > 1_000_000) {
    return res.status(400).json({ error: 'अमान्य स्टक परिमाण।' });
  }
  const lowThresh = b.lowStockThreshold !== undefined && b.lowStockThreshold !== '' ? Number(b.lowStockThreshold) : 5;
  if (!Number.isFinite(lowThresh) || lowThresh < 0) {
    return res.status(400).json({ error: 'कम स्टक चेतावनी सीमा ० वा सोभन्दा बढी हुनुपर्छ।' });
  }

  const desiredStatus = b.status === 'published' ? 'published' : 'draft';
  if (desiredStatus === 'published') {
    if (!isCoopLiveStatus(String(coop.status || ''))) {
      return res.status(403).json({
        error:
          coop.status === 'pending_otp'
            ? 'उत्पादन प्रकाशित गर्नुअघि कृपया मोबाइल OTP प्रमाणित गर्नुहोस्। पहिले मस्यौदा (Draft) सुरक्षित गर्नुहोस्।'
            : 'खाता निलम्बित वा रोकिएको हुनाले उत्पादन प्रकाशित गर्न मिल्दैन।',
      });
    }
    if (!isSubActive(sub)) {
      const ensured = coop.status === 'pending_review' ? await ensureEarlyAccessTrial(sb, coopId) : false;
      if (!ensured) {
        return res.status(403).json({ error: 'उत्पादन प्रकाशित गर्न सक्रिय सदस्यता योजना आवश्यक छ।' });
      }
    }
  }

  const { count: currentCount } = await sb
    .from('products')
    .select('*', { count: 'exact', head: true })
    .eq('cooperative_id', coopId)
    .is('deleted_at', null)
    .neq('status', 'archived');

  const maxProducts = Number(sub?.max_products || 15);
  if ((currentCount || 0) >= maxProducts) {
    return res.status(403).json({ error: `तपाईंको योजनाको अधिकतम उत्पादन सीमा (${maxProducts}) पूरा भएको छ।` });
  }

  let imageUrl: string | null = b.imageUrl ? String(b.imageUrl).trim() : null;
  if (imageUrl && (!b.imageBase64 || !String(b.imageBase64).startsWith('data:')) && !isSafeMediaUrl(imageUrl)) {
    return res.status(400).json({ error: 'अमान्य छवि URL। कृपया https वा फाइल अपलोड प्रयोग गर्नुहोस्।' });
  }
  if (b.imageBase64 && String(b.imageBase64).startsWith('data:')) {
    try {
      imageUrl = (
        await uploadBase64ToSupabaseStorage({
          dataUrl: String(b.imageBase64),
          bucket: 'product-images',
          folder: coopId,
        })
      ).url;
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'छवि अपलोड असफल।' });
    }
  }

  const slugBase =
    String(b.nameEn)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'product';
  const slug = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;
  const stockQty = Math.max(0, Math.floor(rawStock));
  const seoKeywords = Array.isArray(b.seoKeywords)
    ? b.seoKeywords.map((k: unknown) => String(k ?? '').trim()).filter(Boolean).slice(0, 15)
    : [];

  let resolvedProducerType: 'cooperative' | 'member' = b.producerType === 'member' ? 'member' : 'cooperative';
  let resolvedMemberId: string | null = null;
  let resolvedProducerName: string | null = b.producerName || null;
  if (resolvedProducerType === 'member') {
    const memberIdInput = String(b.producerMemberId || '').trim();
    if (!memberIdInput) {
      return res.status(400).json({ error: 'कृपया सदस्य छान्नुहोस् वा नयाँ सदस्य थप्नुहोस्।' });
    }
    const members = await listCoopMembers(sb, coopId);
    const found = members.find((m) => m.id === memberIdInput && m.is_active);
    if (!found) {
      return res.status(400).json({ error: 'चयन गरिएको सदस्य फेला परेन।' });
    }
    resolvedMemberId = found.id;
    resolvedProducerName = found.name_ne || found.name_en || resolvedProducerName;
  }
  const mergedAiDetails = {
    ...sanitizeAiDetails(b.aiDetails),
    producer_meta: { type: resolvedProducerType, member_id: resolvedMemberId },
  };

  const { data: prod, error: prodErr } = await sb
    .from('products')
    .insert({
      cooperative_id: coopId,
      global_category_id: b.globalCategoryId || null,
      coop_category_id: b.coopCategoryId || null,
      slug,
      sku: String(b.sku).trim().toUpperCase(),
      name_ne: String(b.nameNe).trim(),
      name_en: String(b.nameEn).trim(),
      short_description_ne: b.shortDescriptionNe || null,
      short_description_en: b.shortDescriptionEn || null,
      description_ne: b.descriptionNe || '',
      description_en: b.descriptionEn || '',
      ai_details_json: mergedAiDetails,
      seo_title_ne: b.seoTitleNe || null,
      seo_title_en: b.seoTitleEn || null,
      seo_meta_description_ne: b.seoMetaDescriptionNe || null,
      seo_meta_description_en: b.seoMetaDescriptionEn || null,
      seo_keywords_json: seoKeywords,
      ai_assisted: Boolean(b.aiAssisted),
      price_npr: priceNpr,
      discount_price_npr: discountPriceNpr,
      unit_label_ne: b.unitLabelNe || 'के.जी.',
      unit_label_en: b.unitLabelEn || 'kg',
      stock_quantity: stockQty,
      low_stock_threshold: Math.max(0, Math.floor(lowThresh)),
      availability_status: stockQty > 0 ? 'in_stock' : 'out_of_stock',
      origin_district: b.originDistrict || null,
      producer_name: resolvedProducerName,
      listing_type: b.listingType === 'service' ? 'service' : 'product',
      min_order_qty: Math.max(1, Math.floor(Number(b.minOrderQty || 1) || 1)),
      supply_capacity: b.supplyCapacity ? String(b.supplyCapacity).trim().slice(0, 200) : null,
      production_location: b.productionLocation ? String(b.productionLocation).trim().slice(0, 200) : null,
      b2b_enabled: b.b2bEnabled === undefined ? true : Boolean(b.b2bEnabled),
      is_featured: Boolean(b.isFeatured),
      status: desiredStatus,
    })
    .select('id, slug')
    .single();

  if (prodErr || !prod) {
    return res.status(400).json({
      error: prodErr?.code === '23505' ? 'यो SKU पहिले नै प्रयोग भइसकेको छ।' : 'उत्पादन थप्न सकिएन।',
    });
  }

  await Promise.all([
    imageUrl
      ? sb.from('product_images').insert({
          product_id: prod.id,
          cooperative_id: coopId,
          image_url: imageUrl,
          alt_text: String(b.nameEn),
          is_primary: true,
        })
      : Promise.resolve(),
    sb.from('inventory_movements').insert({
      cooperative_id: coopId,
      product_id: prod.id,
      movement_type: 'initial',
      quantity_delta: stockQty,
      previous_quantity: 0,
      new_quantity: stockQty,
      note: 'प्रारम्भिक स्टक',
      created_by: req.authUser!.id,
    }),
    b.aiGenerationId
      ? sb
          .from('ai_product_generations')
          .update({ product_id: prod.id })
          .eq('id', String(b.aiGenerationId))
          .eq('cooperative_id', coopId)
      : Promise.resolve(),
  ]);

  res.status(201).json({ id: prod.id, slug: prod.slug });
});

coopDashboardRouter.patch('/products/:id', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();

  const { data: existing } = await sb
    .from('products')
    .select('*')
    .eq('id', req.params.id)
    .eq('cooperative_id', coopId)
    .maybeSingle();
  if (!existing) return res.status(404).json({ error: 'उत्पादन फेला परेन।' });

  const b = req.body || {};
  const { coop, sub } = await getCoopAndSub(coopId);

  if (b.status === 'published') {
    if (!isCoopLiveStatus(String(coop.status || ''))) {
      return res.status(403).json({
        error:
          coop.status === 'pending_otp'
            ? 'उत्पादन प्रकाशित गर्नुअघि मोबाइल OTP प्रमाणित गर्नुहोस्।'
            : 'खाता रोकिएको हुनाले उत्पादन प्रकाशित गर्न मिल्दैन।',
      });
    }
    if (!isSubActive(sub)) {
      const ensured = coop.status === 'pending_review' ? await ensureEarlyAccessTrial(sb, coopId) : false;
      if (!ensured) {
        return res.status(403).json({ error: 'उत्पादन प्रकाशित गर्न सक्रिय सदस्यता योजना आवश्यक छ।' });
      }
    }
  }

  const effectivePrice = b.priceNpr !== undefined ? Number(b.priceNpr) : Number(existing.price_npr);
  if (b.priceNpr !== undefined && (!Number.isFinite(effectivePrice) || effectivePrice <= 0 || effectivePrice > 10_000_000)) {
    return res.status(400).json({ error: 'मान्य मूल्य (रु. १ देखि १,००,००,००० सम्म) प्रविष्ट गर्नुहोस्।' });
  }

  if (b.discountPriceNpr !== undefined) {
    const dp = b.discountPriceNpr === null || b.discountPriceNpr === '' ? null : Number(b.discountPriceNpr);
    if (dp !== null && (!Number.isFinite(dp) || dp <= 0 || dp >= effectivePrice)) {
      return res.status(400).json({ error: 'छुट मूल्य वास्तविक मूल्यभन्दा कम र शून्यभन्दा बढी हुनुपर्छ।' });
    }
  } else if (
    b.priceNpr !== undefined &&
    existing.discount_price_npr !== null &&
    Number(existing.discount_price_npr) >= effectivePrice
  ) {
    return res.status(400).json({ error: 'नयाँ मूल्य हालको छुट मूल्यभन्दा बढी हुनुपर्छ (वा पहिले छुट हटाउनुहोस्)।' });
  }

  const allowedAvailability = ['in_stock', 'out_of_stock', 'preorder', 'discontinued'];
  const allowedStatus = ['draft', 'published', 'archived'];

  const updatePayload: Record<string, unknown> = {};
  if (b.nameNe !== undefined) updatePayload.name_ne = String(b.nameNe).trim();
  if (b.nameEn !== undefined) updatePayload.name_en = String(b.nameEn).trim();
  if (b.sku !== undefined && String(b.sku).trim()) updatePayload.sku = String(b.sku).trim().toUpperCase();
  if (b.shortDescriptionNe !== undefined) updatePayload.short_description_ne = b.shortDescriptionNe;
  if (b.shortDescriptionEn !== undefined) updatePayload.short_description_en = b.shortDescriptionEn;
  if (b.descriptionNe !== undefined) updatePayload.description_ne = b.descriptionNe;
  if (b.descriptionEn !== undefined) updatePayload.description_en = b.descriptionEn;
  const existingAiDetails = (parseJsonField(existing.ai_details_json, {}) || {}) as Record<string, unknown>;
  const existingProducerMeta = extractProducerMeta(existingAiDetails);
  let nextProducerMeta = existingProducerMeta;
  let aiDetailsChanged = false;

  if (b.producerType !== undefined || b.producerMemberId !== undefined) {
    const requestedType: 'cooperative' | 'member' =
      b.producerType === 'member'
        ? 'member'
        : b.producerType === 'cooperative'
        ? 'cooperative'
        : existingProducerMeta.type;
    if (requestedType === 'member') {
      const targetMemberId = String(b.producerMemberId ?? existingProducerMeta.member_id ?? '').trim();
      if (!targetMemberId) {
        return res.status(400).json({ error: 'कृपया सदस्य छान्नुहोस् वा नयाँ सदस्य थप्नुहोस्।' });
      }
      const members = await listCoopMembers(sb, coopId);
      const found = members.find((m) => m.id === targetMemberId && m.is_active);
      if (!found) {
        return res.status(400).json({ error: 'चयन गरिएको सदस्य फेला परेन।' });
      }
      nextProducerMeta = { type: 'member', member_id: found.id };
      updatePayload.producer_name = found.name_ne || found.name_en || b.producerName || existing.producer_name;
    } else {
      nextProducerMeta = { type: 'cooperative', member_id: null };
      if (b.producerName !== undefined) {
        updatePayload.producer_name = b.producerName || null;
      } else if (existingProducerMeta.type === 'member') {
        updatePayload.producer_name = String(coop.name_ne || coop.name_en || '') || null;
      }
    }
    aiDetailsChanged = true;
  }

  if (b.aiDetails !== undefined || aiDetailsChanged) {
    const baseDetails =
      b.aiDetails !== undefined ? sanitizeAiDetails(b.aiDetails) : { ...existingAiDetails };
    updatePayload.ai_details_json = { ...baseDetails, producer_meta: nextProducerMeta };
  }
  if (b.seoTitleNe !== undefined) updatePayload.seo_title_ne = b.seoTitleNe;
  if (b.seoTitleEn !== undefined) updatePayload.seo_title_en = b.seoTitleEn;
  if (b.seoMetaDescriptionNe !== undefined) updatePayload.seo_meta_description_ne = b.seoMetaDescriptionNe;
  if (b.seoMetaDescriptionEn !== undefined) updatePayload.seo_meta_description_en = b.seoMetaDescriptionEn;
  if (b.seoKeywords !== undefined) {
    updatePayload.seo_keywords_json = Array.isArray(b.seoKeywords)
      ? b.seoKeywords.map((k: unknown) => String(k ?? '').trim()).filter(Boolean).slice(0, 15)
      : [];
  }
  if (b.aiAssisted !== undefined) updatePayload.ai_assisted = Boolean(b.aiAssisted);
  if (b.priceNpr !== undefined) updatePayload.price_npr = effectivePrice;
  if (b.discountPriceNpr !== undefined) {
    updatePayload.discount_price_npr =
      b.discountPriceNpr === null || b.discountPriceNpr === '' ? null : Number(b.discountPriceNpr);
  }
  if (b.unitLabelNe !== undefined) updatePayload.unit_label_ne = b.unitLabelNe;
  if (b.unitLabelEn !== undefined) updatePayload.unit_label_en = b.unitLabelEn;
  if (b.globalCategoryId !== undefined) updatePayload.global_category_id = b.globalCategoryId || null;
  if (b.coopCategoryId !== undefined) updatePayload.coop_category_id = b.coopCategoryId || null;
  if (b.originDistrict !== undefined) updatePayload.origin_district = b.originDistrict || null;
  if (b.producerName !== undefined && nextProducerMeta.type === 'cooperative') {
    updatePayload.producer_name = b.producerName || null;
  }
  if (b.listingType !== undefined && ['product', 'service'].includes(String(b.listingType))) {
    updatePayload.listing_type = b.listingType;
  }
  if (b.minOrderQty !== undefined) {
    const moq = Number(b.minOrderQty);
    if (!Number.isFinite(moq) || moq < 1) {
      return res.status(400).json({ error: 'न्यूनतम अर्डर परिमाण (MOQ) कम्तीमा १ हुनुपर्छ।' });
    }
    updatePayload.min_order_qty = Math.floor(moq);
  }
  if (b.supplyCapacity !== undefined) {
    updatePayload.supply_capacity = b.supplyCapacity ? String(b.supplyCapacity).trim().slice(0, 200) : null;
  }
  if (b.productionLocation !== undefined) {
    updatePayload.production_location = b.productionLocation ? String(b.productionLocation).trim().slice(0, 200) : null;
  }
  if (b.b2bEnabled !== undefined) {
    updatePayload.b2b_enabled = Boolean(b.b2bEnabled);
  }
  if (b.lowStockThreshold !== undefined) {
    const lowThresh = Number(b.lowStockThreshold);
    if (!Number.isFinite(lowThresh) || lowThresh < 0) {
      return res.status(400).json({ error: 'कम स्टक चेतावनी सीमा ० वा सोभन्दा बढी हुनुपर्छ।' });
    }
    updatePayload.low_stock_threshold = Math.floor(lowThresh);
  }
  if (b.availabilityStatus !== undefined && allowedAvailability.includes(String(b.availabilityStatus))) {
    updatePayload.availability_status = b.availabilityStatus;
  }
  if (b.isFeatured !== undefined) updatePayload.is_featured = Boolean(b.isFeatured);
  if (b.status !== undefined && allowedStatus.includes(String(b.status))) updatePayload.status = b.status;

  if (b.imageBase64 && String(b.imageBase64).startsWith('data:')) {
    try {
      const uploaded = await uploadBase64ToSupabaseStorage({
        dataUrl: String(b.imageBase64),
        bucket: 'product-images',
        folder: coopId,
      });
      await sb.from('product_images').update({ is_primary: false }).eq('product_id', req.params.id);
      await sb.from('product_images').insert({
        product_id: req.params.id,
        cooperative_id: coopId,
        image_url: uploaded.url,
        alt_text: String(b.nameEn || existing.name_en || ''),
        is_primary: true,
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'छवि अपलोड असफल।' });
    }
  }

  const { error: updateErr } = await sb
    .from('products')
    .update(updatePayload)
    .eq('id', req.params.id)
    .eq('cooperative_id', coopId);

  if (updateErr) {
    console.error('[PATCH /products/:id] Error:', updateErr.message);
    return res.status(400).json({
      error: updateErr.code === '23505' ? 'यो SKU पहिले नै प्रयोग भइसकेको छ।' : 'उत्पादन अद्यावधिक गर्न सकिएन।',
    });
  }

  if (b.aiGenerationId) {
    await sb
      .from('ai_product_generations')
      .update({ product_id: req.params.id })
      .eq('id', String(b.aiGenerationId))
      .eq('cooperative_id', coopId);
  }

  res.json({ ok: true });
});

coopDashboardRouter.delete('/products/:id', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();

  const { data: existing } = await sb
    .from('products')
    .select('id, name_ne, sku')
    .eq('id', req.params.id)
    .eq('cooperative_id', coopId)
    .maybeSingle();

  if (!existing) {
    return res.status(404).json({ error: 'उत्पादन फेला परेन।' });
  }

  const { count: orderItemCount } = await sb
    .from('order_items')
    .select('*', { count: 'exact', head: true })
    .eq('product_id', req.params.id);

  if ((orderItemCount || 0) > 0) {
    const { error } = await sb
      .from('products')
      .update({ status: 'archived', availability_status: 'discontinued' })
      .eq('id', req.params.id)
      .eq('cooperative_id', coopId);
    if (error) return res.status(400).json({ error: error.message });

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      cooperativeId: coopId,
      action: 'product_archived',
      entityType: 'product',
      entityId: req.params.id,
      metadata: { sku: existing.sku, reason: 'existing_orders_present' },
      ipAddress: req.ip,
    });

    return res.json({
      ok: true,
      mode: 'archived',
      message: 'यो उत्पादनमा अर्डर इतिहास रहेकोले स्थायी रूपमा मेटाइएन, आर्काइभ गरिएको छ।',
    });
  }

  await Promise.all([
    sb.from('product_images').delete().eq('product_id', req.params.id).eq('cooperative_id', coopId),
    sb.from('inventory_movements').delete().eq('product_id', req.params.id).eq('cooperative_id', coopId),
    sb.from('wishlists').delete().eq('product_id', req.params.id),
  ]);

  const { error: delErr } = await sb
    .from('products')
    .delete()
    .eq('id', req.params.id)
    .eq('cooperative_id', coopId);
  if (delErr) return res.status(400).json({ error: delErr.message });

  await writeAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: req.authUser!.role,
    cooperativeId: coopId,
    action: 'product_deleted',
    entityType: 'product',
    entityId: req.params.id,
    metadata: { sku: existing.sku, name_ne: existing.name_ne },
    ipAddress: req.ip,
  });

  res.json({ ok: true, mode: 'deleted', message: 'उत्पादन सफलतापूर्वक हटाइयो।' });
});

coopDashboardRouter.post('/products/:id/adjust-stock', requireCooperativeAccess('manage_inventory'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const { delta, movementType, note } = req.body || {};
  const qtyDelta = Math.floor(Number(delta));
  if (!qtyDelta) return res.status(400).json({ error: 'मान्य परिमाण परिवर्तन प्रविष्ट गर्नुहोस्।' });

  const sb = requireSupabaseAdmin();
  const { data, error } = await sb.rpc('adjust_product_stock', {
    p_cooperative_id: coopId,
    p_product_id: req.params.id,
    p_delta: qtyDelta,
    p_movement_type: movementType || 'adjustment',
    p_note: note || 'Manual adjustment',
    p_actor_user_id: req.authUser!.id,
  });

  if (error) {
    return res.status(error.message.includes('फेला परेन') ? 404 : 400).json({ error: error.message });
  }
  res.json(data);
});

coopDashboardRouter.get('/inventory-movements', requireCooperativeAccess('manage_inventory'), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data } = await sb
    .from('inventory_movements')
    .select('*, products (name_ne, name_en, sku)')
    .eq('cooperative_id', req.cooperativeId!)
    .order('created_at', { ascending: false })
    .limit(100);

  const movements = (data || []).map((m: Record<string, unknown>) => {
    const prod = (Array.isArray(m.products) ? m.products[0] : m.products) as Record<string, unknown> | null;
    const { products: _p, ...rest } = m;
    return {
      ...rest,
      name_ne: prod?.name_ne ?? null,
      name_en: prod?.name_en ?? null,
      sku: prod?.sku ?? null,
    };
  });

  res.json({ movements });
});

// 5. Orders & Payments (Tenant-Scoped)
coopDashboardRouter.get('/orders', requireCooperativeAccess('manage_orders'), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const status = req.query.status ? String(req.query.status) : '';

  let query = sb
    .from('orders')
    .select('*, order_items (*), payments (*)')
    .eq('cooperative_id', req.cooperativeId!)
    .order('created_at', { ascending: false })
    .limit(100);

  if (status) {
    query = query.eq('status', status);
  }

  const { data: orders } = await query;
  const enriched = (orders || []).map((o: Record<string, unknown>) => {
    const { order_items: items, payments, ...rest } = o;
    const payArr = (payments as Array<Record<string, unknown>>) || [];
    return {
      ...rest,
      items: items || [],
      payment: payArr[0] || null,
    };
  });

  res.json({ orders: enriched });
});

coopDashboardRouter.get('/orders/export.csv', requireCooperativeAccess('manage_orders'), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const status = req.query.status ? String(req.query.status).trim() : '';

  let query = sb
    .from('orders')
    .select(
      'order_number, invoice_number, customer_name, customer_phone, customer_email, delivery_address, delivery_district, subtotal_npr, discount_npr, delivery_fee_npr, total_npr, status, payment_method, payment_status, created_at, order_items (product_name_en, product_name_ne, quantity, unit_price_npr), payments (reference_number)'
    )
    .eq('cooperative_id', req.cooperativeId!)
    .order('created_at', { ascending: false })
    .limit(2000);

  if (status) {
    query = query.eq('status', status);
  }

  const { data: orders, error } = await query;
  if (error) {
    console.error('[GET /orders/export.csv] Error:', error.message);
    return res.status(500).json({ error: 'अर्डर CSV निर्यात गर्न असफल भयो।' });
  }

  const escapeCsv = (v: unknown) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    return `"${s.replace(/"/g, '""')}"`;
  };

  const headers = [
    'Order Number',
    'Invoice Number',
    'Order Date (UTC)',
    'Customer Name',
    'Customer Phone',
    'Customer Email',
    'Delivery Address',
    'District',
    'Items',
    'Subtotal NPR',
    'Discount NPR',
    'Delivery Fee NPR',
    'Total NPR',
    'Order Status',
    'Payment Method',
    'Payment Status',
    'Payment Reference',
  ];

  const rows = (orders || []).map((o: Record<string, unknown>) => {
    const items = (o.order_items as Array<Record<string, unknown>>) || [];
    const itemsSummary = items
      .map((it) => `${String(it.product_name_en || it.product_name_ne || '')} x${Number(it.quantity || 0)}`)
      .join('; ');
    const payments = (o.payments as Array<Record<string, unknown>>) || [];
    const refNumber = payments[0]?.reference_number ?? '';

    return [
      o.order_number,
      o.invoice_number,
      o.created_at,
      o.customer_name,
      o.customer_phone,
      o.customer_email || '',
      o.delivery_address || 'Store Pickup',
      o.delivery_district || '',
      itemsSummary,
      o.subtotal_npr,
      o.discount_npr,
      o.delivery_fee_npr,
      o.total_npr,
      o.status,
      o.payment_method,
      o.payment_status,
      refNumber,
    ]
      .map(escapeCsv)
      .join(',');
  });

  const suffix = status ? `-${status.replace(/[^a-z0-9_-]/gi, '')}` : '';
  const dateStamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="cooperative-orders${suffix}-${dateStamp}.csv"`);
  res.send('\uFEFF' + [headers.join(','), ...rows].join('\n'));
});

coopDashboardRouter.patch('/orders/:id/status', requireCooperativeAccess('manage_orders'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const { status, note, paymentStatus, courierName, trackingNumber, trackingUrl } = req.body || {};

  let safeTrackingUrl: string | null = null;
  if (typeof trackingUrl === 'string' && trackingUrl.trim()) {
    try {
      const parsed = new URL(trackingUrl.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return res.status(400).json({ error: 'ट्र्याकिङ लिङ्क https:// वा http:// बाट सुरु हुनुपर्छ।' });
      }
      safeTrackingUrl = parsed.toString();
    } catch {
      return res.status(400).json({ error: 'मान्य ट्र्याकिङ URL प्रविष्ट गर्नुहोस्।' });
    }
  }

  const cleanCourierName = typeof courierName === 'string' ? courierName.trim().slice(0, 80) : '';
  const cleanTrackingNo = typeof trackingNumber === 'string' ? trackingNumber.trim().slice(0, 80) : '';
  let composedNote: string | null = note ? String(note).trim() : null;
  if (cleanCourierName || cleanTrackingNo || safeTrackingUrl) {
    const markerJson = JSON.stringify({
      courierName: cleanCourierName,
      trackingNumber: cleanTrackingNo,
      trackingUrl: safeTrackingUrl,
    });
    composedNote = `${composedNote ? `${composedNote} ` : ''}[COURIER_JSON]${markerJson}`;
  }

  const allowedStatuses = [
    'pending',
    'confirmed',
    'processing',
    'ready_for_dispatch',
    'shipped',
    'delivered',
    'cancelled',
    'returned',
    'refunded',
  ];
  const validStatus = status && allowedStatuses.includes(status) ? status : null;
  const validPayStatus =
    paymentStatus && ['pending', 'submitted', 'verified', 'failed', 'refunded'].includes(paymentStatus)
      ? paymentStatus
      : null;

  const sb = requireSupabaseAdmin();
  const { data: existingOrder } = await sb
    .from('orders')
    .select('id, status')
    .eq('id', req.params.id)
    .eq('cooperative_id', coopId)
    .maybeSingle();

  if (!existingOrder) {
    return res.status(404).json({ error: 'अर्डर फेला परेन।' });
  }

  if (validStatus && validStatus !== existingOrder.status) {
    const currentStatus = String(existingOrder.status);
    if (['cancelled', 'refunded'].includes(currentStatus)) {
      return res.status(400).json({ error: 'रद्द वा फिर्ता भइसकेको अर्डरको स्थिति पुनः परिवर्तन गर्न मिल्दैन।' });
    }
    if (currentStatus === 'returned' && validStatus !== 'refunded') {
      return res.status(400).json({ error: 'फिर्ता भएको अर्डरलाई केवल फिर्ता भुक्तानी (refunded) मा मात्र बदल्न मिल्छ।' });
    }
    if (currentStatus === 'delivered' && validStatus === 'cancelled') {
      return res.status(400).json({ error: 'डेलिभरी भइसकेको अर्डर रद्द गर्न मिल्दैन।' });
    }
  }

  const statusChanged = Boolean(validStatus && validStatus !== existingOrder.status);

  const { data, error } = await sb.rpc('update_coop_order_status', {
    p_cooperative_id: coopId,
    p_order_id: req.params.id,
    p_status: validStatus,
    p_payment_status: validPayStatus,
    p_note: composedNote,
    p_actor_user_id: req.authUser!.id,
  });

  if (error) {
    console.error('[PATCH /orders/:id/status] RPC error:', error.message);
    const safeMsg = /[\u0900-\u097F]/.test(error.message || '')
      ? error.message
      : 'अर्डर स्थिति अद्यावधिक गर्न सकिएन।';
    return res.status(error.message.includes('फेला परेन') ? 404 : 400).json({ error: safeMsg });
  }

  const info = (data || {}) as { order_number?: string; customer_phone?: string };

  const orderStatusSmsLabels: Record<string, string> = {
    pending: 'Pending',
    confirmed: 'Confirmed',
    processing: 'Processing',
    ready_for_dispatch: 'Ready for Dispatch',
    shipped: 'Shipped',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    returned: 'Returned',
    refunded: 'Refunded',
  };

  if (statusChanged && validStatus) {
    const { data: orderRow } = await sb
      .from('orders')
      .select('buyer_user_id')
      .eq('id', req.params.id)
      .eq('cooperative_id', coopId)
      .maybeSingle();

    if (orderRow?.buyer_user_id) {
      await sb.from('notifications').insert({
        recipient_user_id: orderRow.buyer_user_id,
        type: 'order_status_update',
        title_ne: `अर्डर ${info.order_number || ''} स्थिति अद्यावधिक`,
        title_en: `Order ${info.order_number || ''} Status Update`,
        body_ne: `तपाईंको अर्डर स्थिति "${validStatus}" मा अद्यावधिक गरिएको छ।`,
        body_en: `Your order status is now "${orderStatusSmsLabels[validStatus] || validStatus}".`,
        action_url: '/account',
      });
    }
  }

  let smsStatus: string | null = null;
  if (statusChanged && validStatus && info.customer_phone) {
    const statusLabel = orderStatusSmsLabels[validStatus] || validStatus;
    const smsResult = await sendAkashSms({
      to: String(info.customer_phone),
      text: `Sahakari Bazar Nepal: Order ${info.order_number} is now ${statusLabel}. Track at sahakaribazar.com/track-order`,
      purpose: 'order_status_update',
      cooperativeId: coopId,
    });
    smsStatus = smsResult.status;
  }

  res.json({ ok: true, smsStatus });
});

// 6. Customers (derived strictly from cooperative's own orders)
coopDashboardRouter.get('/customers', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: orders } = await sb
    .from('orders')
    .select('customer_name, customer_phone, customer_email, delivery_district, total_npr, status, created_at')
    .eq('cooperative_id', req.cooperativeId!)
    .order('created_at', { ascending: false });

  const byPhone = new Map<
    string,
    {
      customer_name: string;
      customer_phone: string;
      customer_email: string | null;
      delivery_district: string | null;
      order_count: number;
      total_spent: number;
      last_order_at: string;
    }
  >();

  for (const o of orders || []) {
    const key = String(o.customer_phone);
    const prev = byPhone.get(key);
    const spent = !['cancelled', 'refunded'].includes(String(o.status)) ? Number(o.total_npr || 0) : 0;
    if (!prev) {
      byPhone.set(key, {
        customer_name: o.customer_name,
        customer_phone: key,
        customer_email: o.customer_email,
        delivery_district: o.delivery_district,
        order_count: 1,
        total_spent: spent,
        last_order_at: o.created_at,
      });
    } else {
      prev.order_count += 1;
      prev.total_spent = Number((prev.total_spent + spent).toFixed(2));
    }
  }

  res.json({ customers: Array.from(byPhone.values()) });
});

// 7. Reports, Insights & CSV Export
coopDashboardRouter.get('/insights', requireCooperativeAccess('view_reports'), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const days = parseInsightsDays(req.query.days);
    const data = await getCooperativeInsights(sb, req.cooperativeId!, days);
    res.json(data);
  } catch (err) {
    console.error('[GET /api/coop-dashboard/insights] Error:', err);
    res.status(500).json({ error: 'पसलको प्रदर्शन इनसाइट्स लोड गर्न सकिएन।' });
  }
});

coopDashboardRouter.get('/reports', requireCooperativeAccess('view_reports'), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data } = await sb.rpc('get_coop_reports', { p_cooperative_id: req.cooperativeId! });
  const r = (data || {}) as { monthly?: unknown[]; productWise?: unknown[] };
  res.json({ monthly: r.monthly || [], productWise: r.productWise || [] });
});

coopDashboardRouter.get('/reports/export.csv', requireCooperativeAccess('view_reports'), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: orders } = await sb
    .from('orders')
    .select(
      'order_number, invoice_number, customer_name, customer_phone, delivery_district, subtotal_npr, discount_npr, delivery_fee_npr, total_npr, status, payment_method, payment_status, created_at'
    )
    .eq('cooperative_id', req.cooperativeId!)
    .order('created_at', { ascending: false });

  const headers = [
    'Order Number',
    'Invoice',
    'Customer',
    'Phone',
    'District',
    'Subtotal NPR',
    'Discount NPR',
    'Delivery Fee NPR',
    'Total NPR',
    'Order Status',
    'Payment Method',
    'Payment Status',
    'Created At',
  ];

  const escapeCsv = (v: unknown) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = (orders || []).map((o: Record<string, unknown>) =>
    [
      o.order_number,
      o.invoice_number,
      o.customer_name,
      o.customer_phone,
      o.delivery_district,
      o.subtotal_npr,
      o.discount_npr,
      o.delivery_fee_npr,
      o.total_npr,
      o.status,
      o.payment_method,
      o.payment_status,
      o.created_at,
    ]
      .map(escapeCsv)
      .join(',')
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cooperative-sales-report.csv"');
  res.send('\uFEFF' + [headers.join(','), ...rows].join('\n'));
});

// 8. Promotions & Delivery Configs
coopDashboardRouter.get('/promotions', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: promotions } = await sb
    .from('promotions')
    .select('*')
    .eq('cooperative_id', req.cooperativeId!)
    .order('created_at', { ascending: false });
  res.json({ promotions: promotions || [] });
});

coopDashboardRouter.post('/promotions', requireCooperativeAccess('manage_settings'), async (req, res) => {
  const b = req.body || {};
  if (!b.code || !b.titleNe || b.discountValue === undefined) {
    return res.status(400).json({ error: 'कूपन कोड, शीर्षक र छुट मान आवश्यक छ।' });
  }

  const discountType = b.discountType === 'flat' ? 'flat' : 'percentage';
  const discountValue = Number(b.discountValue);
  if (!Number.isFinite(discountValue) || discountValue <= 0 || (discountType === 'percentage' && discountValue > 100)) {
    return res.status(400).json({
      error: discountType === 'percentage' ? 'प्रतिशत छुट १ देखि १०० भित्र हुनुपर्छ।' : 'छुट रकम शून्यभन्दा बढी हुनुपर्छ।',
    });
  }

  const minOrderNpr = Number(b.minOrderNpr || 0);
  if (!Number.isFinite(minOrderNpr) || minOrderNpr < 0) {
    return res.status(400).json({ error: 'न्यूनतम अर्डर रकम ० वा सोभन्दा बढी हुनुपर्छ।' });
  }

  const maxUses = b.maxUses !== undefined && b.maxUses !== null && b.maxUses !== '' ? Math.floor(Number(b.maxUses)) : null;
  if (maxUses !== null && (!Number.isFinite(maxUses) || maxUses < 1)) {
    return res.status(400).json({ error: 'अधिकतम प्रयोग संख्या कम्तीमा १ हुनुपर्छ।' });
  }

  const startsAtMs = b.startsAt ? new Date(b.startsAt).getTime() : Date.now();
  const endsAtMs = b.endsAt ? new Date(b.endsAt).getTime() : Date.now() + 30 * 24 * 60 * 60 * 1000;
  if (!Number.isFinite(startsAtMs) || !Number.isFinite(endsAtMs) || endsAtMs <= startsAtMs) {
    return res.status(400).json({ error: 'कूपन समाप्ति मिति सुरु मितिभन्दा पछि हुनुपर्छ।' });
  }

  const sb = requireSupabaseAdmin();
  const { data, error } = await sb
    .from('promotions')
    .insert({
      cooperative_id: req.cooperativeId!,
      code: String(b.code).trim().toUpperCase(),
      title_ne: String(b.titleNe).trim(),
      title_en: String(b.titleEn || b.titleNe).trim(),
      discount_type: discountType,
      discount_value: discountValue,
      min_order_npr: minOrderNpr,
      max_uses: maxUses,
      starts_at: new Date(startsAtMs).toISOString(),
      ends_at: new Date(endsAtMs).toISOString(),
    })
    .select('id')
    .single();

  if (error) return res.status(400).json({ error: 'यो कूपन कोड पहिले नै छ।' });
  res.status(201).json({ id: data.id });
});

coopDashboardRouter.delete('/promotions/:id', requireCooperativeAccess('manage_settings'), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { error } = await sb
    .from('promotions')
    .delete()
    .eq('id', req.params.id)
    .eq('cooperative_id', req.cooperativeId!);
  if (error) {
    console.error('[DELETE /promotions/:id] Error:', error.message);
    return res.status(400).json({ error: 'कूपन हटाउन सकिएन।' });
  }
  res.json({ ok: true });
});

coopDashboardRouter.get('/delivery', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: config } = await sb
    .from('delivery_configs')
    .select('*')
    .eq('cooperative_id', req.cooperativeId!)
    .maybeSingle();

  res.json({
    config: config
      ? { ...config, delivery_areas: parseJsonField(config.delivery_areas_json, []) }
      : null,
  });
});

coopDashboardRouter.put('/delivery', requireCooperativeAccess('manage_settings'), async (req, res) => {
  const b = req.body || {};
  const defaultFee = Number(b.default_fee_npr ?? 100);
  const freeThreshold = Number(b.free_delivery_threshold_npr ?? 2500);
  const minOrder = Number(b.minimum_order_npr ?? 0);
  if (
    !Number.isFinite(defaultFee) || defaultFee < 0 ||
    !Number.isFinite(freeThreshold) || freeThreshold < 0 ||
    !Number.isFinite(minOrder) || minOrder < 0
  ) {
    return res.status(400).json({ error: 'डेलिभरी शुल्क र न्यूनतम अर्डर रकम ० वा सोभन्दा बढी हुनुपर्छ।' });
  }

  const areas = Array.isArray(b.delivery_areas)
    ? b.delivery_areas
    : String(b.delivery_areas_text || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

  const sb = requireSupabaseAdmin();
  const { error } = await sb
    .from('delivery_configs')
    .update({
      delivery_areas_json: areas,
      default_fee_npr: defaultFee,
      free_delivery_threshold_npr: freeThreshold,
      minimum_order_npr: minOrder,
      pickup_enabled: Boolean(b.pickup_enabled),
      pickup_address_ne: b.pickup_address_ne || '',
      pickup_address_en: b.pickup_address_en || '',
      delivery_instructions_ne: b.delivery_instructions_ne || '',
      bank_payment_instructions_ne: b.bank_payment_instructions_ne || '',
    })
    .eq('cooperative_id', req.cooperativeId!);

  if (error) {
    console.error('[PUT /delivery] Error:', error.message);
    return res.status(400).json({ error: 'डेलिभरी सेटिङ अद्यावधिक गर्न सकिएन।' });
  }
  res.json({ ok: true });
});

// 9. Staff & Permissions
coopDashboardRouter.get('/staff', requireCooperativeAccess('manage_staff'), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data } = await sb
    .from('cooperative_staff')
    .select('*, profiles:user_id (full_name, email, phone)')
    .eq('cooperative_id', req.cooperativeId!)
    .order('created_at', { ascending: false });

  const staff = (data || []).map((s: Record<string, unknown>) => {
    const prof = (Array.isArray(s.profiles) ? s.profiles[0] : s.profiles) as Record<string, unknown> | null;
    const { profiles: _p, ...rest } = s;
    return {
      ...rest,
      full_name: prof?.full_name ?? null,
      email: prof?.email ?? null,
      phone: prof?.phone ?? null,
      permissions: parseJsonField(s.permissions_json, {}),
    };
  });

  res.json({ staff });
});

coopDashboardRouter.post('/staff', requireCooperativeAccess('manage_staff'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const { sub } = await getCoopAndSub(coopId);

  const { count: currentStaff } = await sb
    .from('cooperative_staff')
    .select('*', { count: 'exact', head: true })
    .eq('cooperative_id', coopId)
    .eq('is_active', true);

  const maxStaff = Number(sub?.max_staff || 2);
  if ((currentStaff || 0) >= maxStaff) {
    return res.status(403).json({ error: `सदस्यता योजनाको अधिकतम कर्मचारी सीमा (${maxStaff}) पूरा भयो।` });
  }

  const { fullName, email, phone, password, staffRole, permissions } = req.body || {};
  if (!fullName || !password || (!email && !phone)) {
    return res.status(400).json({ error: 'कर्मचारीको नाम, इमेल/फोन र कम्तीमा ८ अक्षरको बलियो पासवर्ड आवश्यक छ।' });
  }
  const staffPassCheck = validateNewPassword(password);
  if (!staffPassCheck.valid) {
    return res.status(400).json({ error: staffPassCheck.error });
  }

  const cleanEmail = email ? String(email).trim().toLowerCase() : null;
  if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
    return res.status(400).json({ error: 'मान्य इमेल ठेगाना प्रविष्ट गर्नुहोस्।' });
  }
  const normalizedPhone = phone ? normalizeNepalPhone(String(phone)) : null;
  if (phone && !isValidNepalMobile(normalizedPhone || '')) {
    return res.status(400).json({ error: 'मान्य नेपाली मोबाइल नम्बर प्रविष्ट गर्नुहोस्।' });
  }

  const allowedStaffRoles = ['manager', 'catalog_manager', 'order_manager', 'viewer'];
  const cleanStaffRole = allowedStaffRoles.includes(String(staffRole || '')) ? String(staffRole) : 'manager';
  const safePermissions: Record<string, boolean> = {};
  const rawPerms = permissions && typeof permissions === 'object' ? (permissions as Record<string, unknown>) : {};
  for (const k of STAFF_PERMISSION_KEYS) {
    safePermissions[k] = Boolean(rawPerms[k]);
  }

  let userId: string | null = null;
  try {
    const created = await createSupabaseAuthUser({
      email: cleanEmail,
      phone: normalizedPhone,
      password: String(password),
      fullName: String(fullName).trim(),
      fullNameNe: String(fullName).trim(),
      role: 'cooperative_staff',
    });
    userId = created.id;

    const { data: staffRow, error: staffErr } = await sb
      .from('cooperative_staff')
      .insert({
        cooperative_id: coopId,
        user_id: userId,
        staff_role: cleanStaffRole,
        permissions_json: safePermissions,
        invited_by: req.authUser!.id,
      })
      .select('id')
      .single();

    if (staffErr || !staffRow) {
      await sb.auth.admin.deleteUser(userId);
      console.error('[POST /staff] Error:', staffErr?.message);
      return res.status(400).json({ error: 'कर्मचारी थप्न सकिएन।' });
    }
    res.status(201).json({ id: staffRow.id });
  } catch (err) {
    if (userId) await sb.auth.admin.deleteUser(userId);
    const msg = err instanceof Error ? err.message : '';
    return res.status(400).json({
      error: msg === 'DUPLICATE_USER' ? 'यो इमेल वा फोन पहिले नै दर्ता छ।' : 'कर्मचारी थप्न सकिएन।',
    });
  }
});

coopDashboardRouter.delete('/staff/:id', requireCooperativeAccess('manage_staff'), async (req, res) => {
  const sb = requireSupabaseAdmin();
  await sb.from('cooperative_staff').delete().eq('id', req.params.id).eq('cooperative_id', req.cooperativeId!);
  res.json({ ok: true });
});

// ========================
// Cooperative Members / Producers Directory (private phone stored securely, public card strips phone)
// ========================

coopDashboardRouter.get('/members', requireCooperativeAccess(), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const [members, prodRes] = await Promise.all([
    listCoopMembers(sb, coopId),
    sb.from('products').select('id, ai_details_json').eq('cooperative_id', coopId).is('deleted_at', null),
  ]);

  const counts = new Map<string, number>();
  for (const p of prodRes.data || []) {
    const meta = extractProducerMeta(p.ai_details_json);
    if (meta.type === 'member' && meta.member_id) {
      counts.set(meta.member_id, (counts.get(meta.member_id) || 0) + 1);
    }
  }

  res.json({
    members: members
      .map((m) => ({ ...m, product_count: counts.get(m.id) || 0 }))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
  });
});

coopDashboardRouter.post('/members', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const b = req.body || {};

  const nameNe = String(b.nameNe ?? b.name_ne ?? b.name ?? '').trim();
  const nameEn = String(b.nameEn ?? b.name_en ?? nameNe).trim();
  if (!nameNe && !nameEn) {
    return res.status(400).json({ error: 'सदस्यको नाम अनिवार्य छ।' });
  }

  const { data: coopRow } = await sb.from('cooperatives').select('district').eq('id', coopId).maybeSingle();
  let photoUrl: string | null = b.photoUrl ? String(b.photoUrl).trim() : null;
  if (photoUrl && (!b.photoBase64 || !String(b.photoBase64).startsWith('data:')) && !isSafeMemberPhotoUrl(photoUrl)) {
    return res.status(400).json({ error: 'अमान्य फोटो URL।' });
  }
  if (b.photoBase64 && String(b.photoBase64).startsWith('data:')) {
    try {
      photoUrl = (
        await uploadBase64ToSupabaseStorage({
          dataUrl: String(b.photoBase64),
          bucket: 'product-images',
          folder: `${coopId}/members`,
        })
      ).url;
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'फोटो अपलोड असफल।' });
    }
  }

  const outcome = await mutateCoopMembers<{ limitHit: boolean; record: ReturnType<typeof buildMemberRecord> | null }>(
    sb,
    coopId,
    (members) => {
      if (members.length >= 1000) {
        return { result: { limitHit: true, record: null } };
      }
      const record = buildMemberRecord(coopId, { ...b, nameNe, nameEn, photoUrl }, coopRow?.district || null);
      members.unshift(record);
      return { next: members, result: { limitHit: false, record } };
    }
  );
  if (outcome.limitHit || !outcome.record) {
    return res.status(400).json({ error: 'अधिकतम १,००० सदस्य मात्र दर्ता गर्न सकिन्छ।' });
  }

  res.status(201).json({ member: { ...outcome.record, product_count: 0 } });
});

coopDashboardRouter.post('/members/import', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const rows = Array.isArray(req.body?.members) ? req.body.members : [];
  if (rows.length === 0) {
    return res.status(400).json({ error: 'आयात गर्न कम्तीमा १ सदस्यको विवरण चाहिन्छ।' });
  }
  if (rows.length > 500) {
    return res.status(400).json({ error: 'एकैपटकमा अधिकतम ५०० सदस्य मात्र आयात गर्न सकिन्छ।' });
  }

  const { data: coopRow } = await sb.from('cooperatives').select('district').eq('id', coopId).maybeSingle();
  const summary = await mutateCoopMembers(sb, coopId, (existing) => {
    const existingKeys = new Set(
      existing.map((m) => `${(m.name_ne || m.name_en).toLowerCase()}::${(m.phone || '').replace(/\D/g, '')}`)
    );

    let added = 0;
    let skipped = 0;
    const created = [];

    for (const raw of rows) {
      if (!raw || typeof raw !== 'object') {
        skipped++;
        continue;
      }
      const r = raw as Record<string, unknown>;
      const nameNe = String(r.nameNe ?? r.name_ne ?? r.name ?? '').trim();
      const nameEn = String(r.nameEn ?? r.name_en ?? nameNe).trim();
      if (!nameNe && !nameEn) {
        skipped++;
        continue;
      }
      const phoneDigits = String(r.phone || '').replace(/\D/g, '');
      const key = `${(nameNe || nameEn).toLowerCase()}::${phoneDigits}`;
      if (existingKeys.has(key) || existing.length + added >= 1000) {
        skipped++;
        continue;
      }
      const rec = buildMemberRecord(coopId, { ...r, nameNe, nameEn }, coopRow?.district || null);
      existingKeys.add(key);
      created.push(rec);
      added++;
    }

    if (created.length === 0) {
      return { result: { added, skipped, total: existing.length } };
    }
    return {
      next: [...created, ...existing],
      result: { added, skipped, total: existing.length + added },
    };
  });

  res.status(201).json(summary);
});

coopDashboardRouter.patch('/members/:id', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const members = await listCoopMembers(sb, coopId);
  const idx = members.findIndex((m) => m.id === req.params.id);
  if (idx < 0) return res.status(404).json({ error: 'सदस्य फेला परेन।' });

  const b = req.body || {};
  const current = members[idx];

  let nextPhoto = current.photo_url;
  if (b.photoUrl !== undefined) {
    const raw = String(b.photoUrl || '').trim();
    nextPhoto = raw && isSafeMemberPhotoUrl(raw) ? raw : null;
  }
  if (b.photoBase64 && String(b.photoBase64).startsWith('data:')) {
    try {
      nextPhoto = (
        await uploadBase64ToSupabaseStorage({
          dataUrl: String(b.photoBase64),
          bucket: 'product-images',
          folder: `${coopId}/members`,
        })
      ).url;
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'फोटो अपलोड असफल।' });
    }
  }

  const nextNameNe = b.nameNe !== undefined || b.name_ne !== undefined
    ? String(b.nameNe ?? b.name_ne ?? '').trim().slice(0, 120)
    : current.name_ne;
  const nextNameEn = b.nameEn !== undefined || b.name_en !== undefined
    ? String(b.nameEn ?? b.name_en ?? nextNameNe).trim().slice(0, 120)
    : current.name_en;
  if (!nextNameNe && !nextNameEn) {
    return res.status(400).json({ error: 'सदस्यको नाम खाली हुन सक्दैन।' });
  }

  const patchOutcome = await mutateCoopMembers(sb, coopId, (list) => {
    const targetIdx = list.findIndex((m) => m.id === req.params.id);
    if (targetIdx < 0) return { result: null };
    const cur = list[targetIdx];
    const nextRec = {
      ...cur,
      member_code:
        b.memberCode !== undefined || b.member_code !== undefined
          ? String(b.memberCode ?? b.member_code ?? '').trim().slice(0, 40) || null
          : cur.member_code,
      name_ne: nextNameNe || nextNameEn,
      name_en: nextNameEn || nextNameNe,
      ward_or_village:
        b.wardOrVillage !== undefined || b.ward_or_village !== undefined
          ? String(b.wardOrVillage ?? b.ward_or_village ?? '').trim().slice(0, 120) || null
          : cur.ward_or_village,
      district:
        b.district !== undefined ? String(b.district || '').trim().slice(0, 60) || null : cur.district,
      phone: b.phone !== undefined ? String(b.phone || '').trim().slice(0, 25) || null : cur.phone,
      bio_ne:
        b.bioNe !== undefined || b.bio_ne !== undefined
          ? String(b.bioNe ?? b.bio_ne ?? '').trim().slice(0, 220) || null
          : cur.bio_ne,
      bio_en:
        b.bioEn !== undefined || b.bio_en !== undefined
          ? String(b.bioEn ?? b.bio_en ?? '').trim().slice(0, 220) || null
          : cur.bio_en,
      photo_url: nextPhoto,
      is_active: b.isActive !== undefined ? Boolean(b.isActive) : cur.is_active,
      updated_at: new Date().toISOString(),
    };
    list[targetIdx] = nextRec;
    return { next: list, result: nextRec };
  });

  if (!patchOutcome) return res.status(404).json({ error: 'सदस्य फेला परेन।' });
  res.json({ member: patchOutcome });
});

coopDashboardRouter.delete('/members/:id', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const memberId = String(req.params.id);
  const members = await listCoopMembers(sb, coopId);
  const removed = members.find((m) => m.id === memberId);
  const nextMembers = members.filter((m) => m.id !== memberId);
  if (!removed || nextMembers.length === members.length) {
    return res.status(404).json({ error: 'सदस्य फेला परेन।' });
  }

  // Check ALL products (including archived/soft-deleted) and order_items to protect sales/audit history
  const { data: prodRows } = await sb
    .from('products')
    .select('id, ai_details_json')
    .eq('cooperative_id', coopId);

  const linkedProducts = (prodRows || []).filter((p) => {
    const meta = extractProducerMeta(p.ai_details_json);
    return meta.type === 'member' && meta.member_id === memberId;
  });

  let orderItemCount = 0;
  if (linkedProducts.length > 0) {
    const prodIds = linkedProducts.map((p) => String(p.id));
    const { count } = await sb
      .from('order_items')
      .select('*', { count: 'exact', head: true })
      .in('product_id', prodIds);
    orderItemCount = count || 0;
  }

  if (linkedProducts.length > 0 || orderItemCount > 0) {
    return res.status(409).json({
      error:
        orderItemCount > 0
          ? `यो सदस्यसँग ${linkedProducts.length} उत्पादन र ${orderItemCount} बिक्री/अर्डर इतिहास जोडिएको छ — स्थायी डिलिट गर्न मिल्दैन। कृपया 'निष्क्रिय (Deactivate)' गर्नुहोस्।`
          : `यो सदस्यसँग ${linkedProducts.length} उत्पादन जोडिएका छन् — इतिहास जोगाउन स्थायी डिलिटको सट्टा 'निष्क्रिय (Deactivate)' गर्नुहोस्।`,
      canDeactivate: true,
      productCount: linkedProducts.length,
      orderItemCount,
    });
  }

  const delOutcome = await mutateCoopMembers(sb, coopId, (list) => {
    const target = list.find((m) => m.id === memberId);
    if (!target) return { result: null };
    return { next: list.filter((m) => m.id !== memberId), result: target };
  });
  if (delOutcome?.user_id) {
    const { removeUserMemberLink } = await import('../services/coop-members.ts');
    await removeUserMemberLink(sb, delOutcome.user_id, coopId);
  }

  res.json({ ok: true, detachedProducts: 0 });
});

// 10. Subscription, Billing, Notifications, Documents & Support
coopDashboardRouter.get('/billing', requireCooperativeAccess(), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const [{ sub }, plansRes, paysRes] = await Promise.all([
    getCoopAndSub(coopId),
    sb.from('subscription_plans').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
    sb
      .from('subscription_payments')
      .select('*, subscription_plans (name_ne, name_en)')
      .eq('cooperative_id', coopId)
      .order('created_at', { ascending: false }),
  ]);

  const payments = (paysRes.data || []).map((sp: Record<string, unknown>) => {
    const plan = (Array.isArray(sp.subscription_plans)
      ? sp.subscription_plans[0]
      : sp.subscription_plans) as Record<string, unknown> | null;
    const { subscription_plans: _pl, ...rest } = sp;
    return {
      ...rest,
      plan_name_ne: plan?.name_ne ?? null,
      plan_name_en: plan?.name_en ?? null,
    };
  });

  res.json({ subscription: sub, plans: plansRes.data || [], payments });
});

coopDashboardRouter.post('/billing/submit-payment', requireCooperativeAccess(), async (req, res) => {
  const { planId, billingCycle, paymentMethod, referenceNumber, notes } = req.body || {};
  const cleanRef = referenceNumber ? String(referenceNumber).trim() : '';
  if (cleanRef.length < 4) {
    return res.status(400).json({ error: 'मान्य भुक्तानी भौचर वा ट्रान्जेक्सन रिफरेन्स नम्बर (कम्तीमा ४ अक्षर) प्रविष्ट गर्नुहोस्।' });
  }
  const sb = requireSupabaseAdmin();
  const { data: plan } = await sb
    .from('subscription_plans')
    .select('id, monthly_price_npr, annual_price_npr')
    .eq('id', planId)
    .maybeSingle();

  if (!plan) return res.status(404).json({ error: 'योजना फेला परेन।' });

  const amount = billingCycle === 'annual' ? Number(plan.annual_price_npr) : Number(plan.monthly_price_npr);
  const { data, error } = await sb
    .from('subscription_payments')
    .insert({
      cooperative_id: req.cooperativeId!,
      plan_id: plan.id,
      amount_npr: amount,
      billing_cycle: billingCycle === 'annual' ? 'annual' : 'monthly',
      payment_method: paymentMethod || 'bank_transfer',
      reference_number: cleanRef,
      status: 'pending',
      notes: notes || null,
    })
    .select('id')
    .single();

  if (error) {
    console.error('[POST /billing/submit-payment] Error:', error.message);
    return res.status(400).json({ error: 'भुक्तानी विवरण पेश गर्न सकिएन।' });
  }

  await notifySuperAdmins({
    type: 'subscription_payment_submitted',
    titleNe: 'नयाँ सदस्यता भुक्तानी प्रमाणीकरण अनुरोध',
    titleEn: 'New Subscription Payment Submitted',
    bodyNe: `रु. ${amount} बराबरको सदस्यता भुक्तानी भौचर प्रमाणित गर्न बाँकी छ।`,
    bodyEn: `NPR ${amount} subscription voucher awaiting review.`,
    actionUrl: '/super-admin?tab=plans',
    cooperativeId: req.cooperativeId!,
  });

  res.status(201).json({ id: data.id });
});

coopDashboardRouter.get('/notifications', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: notifications } = await sb
    .from('notifications')
    .select('*')
    .or(`cooperative_id.eq.${req.cooperativeId!},recipient_user_id.eq.${req.authUser!.id}`)
    .order('created_at', { ascending: false })
    .limit(40);
  res.json({ notifications: notifications || [] });
});

coopDashboardRouter.post('/notifications/read-all', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  await sb
    .from('notifications')
    .update({ is_read: true })
    .or(`cooperative_id.eq.${req.cooperativeId!},recipient_user_id.eq.${req.authUser!.id}`);
  res.json({ ok: true });
});

coopDashboardRouter.get('/documents', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data } = await sb
    .from('cooperative_documents')
    .select('*')
    .eq('cooperative_id', req.cooperativeId!)
    .order('created_at', { ascending: false });

  const documents = await Promise.all(
    (data || []).map(async (d: Record<string, unknown>) => ({
      ...d,
      file_url: await resolveDocumentAccessUrl(String(d.file_url || '')),
    }))
  );
  res.json({ documents });
});

coopDashboardRouter.post(
  '/documents',
  rateLimit('coop_doc_upload', 20, 15 * 60 * 1000),
  requireCooperativeAccess('manage_settings'),
  async (req, res) => {
    const coopId = req.cooperativeId!;
    const sb = requireSupabaseAdmin();
    const { documentType, fileName, fileBase64 } = req.body || {};

    const allowedTypes = ['registration_certificate', 'pan_vat_certificate', 'authorized_id', 'tax_clearance', 'other'];
    const docType = allowedTypes.includes(String(documentType)) ? String(documentType) : 'registration_certificate';

    if (!fileBase64 || !String(fileBase64).startsWith('data:')) {
      return res.status(400).json({ error: 'कृपया मान्य PNG, JPG, WebP वा PDF कागजात अपलोड गर्नुहोस्।' });
    }

    try {
      const uploaded = await uploadBase64ToSupabaseStorage({
        dataUrl: String(fileBase64),
        bucket: 'cooperative-documents',
        folder: coopId,
        allowPdf: true,
      });

      const cleanFileName = String(fileName || `${docType}`).trim().slice(0, 140) || docType;
      const { data: inserted, error } = await sb
        .from('cooperative_documents')
        .insert({
          cooperative_id: coopId,
          document_type: docType,
          file_name: cleanFileName,
          file_url: uploaded.url,
          file_size_bytes: uploaded.size,
          verified_status: 'pending',
        })
        .select('*')
        .single();

      if (error || !inserted) {
        return res.status(400).json({ error: error?.message || 'कागजात सुरक्षित गर्न सकिएन।' });
      }

      const signedUrl = await resolveDocumentAccessUrl(String(inserted.file_url || ''));
      await writeAuditLog({
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.role,
        cooperativeId: coopId,
        action: 'document_uploaded',
        entityType: 'cooperative_document',
        entityId: inserted.id,
        metadata: { documentType: docType, fileName: cleanFileName },
        ipAddress: req.ip,
      });

      res.status(201).json({
        document: {
          ...inserted,
          file_url: signedUrl,
        },
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'कागजात अपलोड असफल।' });
    }
  }
);

coopDashboardRouter.delete('/documents/:id', requireCooperativeAccess('manage_settings'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const { data: doc } = await sb
    .from('cooperative_documents')
    .select('id, verified_status')
    .eq('id', req.params.id)
    .eq('cooperative_id', coopId)
    .maybeSingle();

  if (!doc) {
    return res.status(404).json({ error: 'कागजात फेला परेन।' });
  }
  if (doc.verified_status === 'verified') {
    return res.status(403).json({ error: 'प्रमाणित भइसकेको कागजात हटाउन मिल्दैन।' });
  }

  const { error } = await sb
    .from('cooperative_documents')
    .delete()
    .eq('id', req.params.id)
    .eq('cooperative_id', coopId);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ ok: true });
});

coopDashboardRouter.post(
  '/documents/ocr',
  rateLimit('coop_dash_ocr', 12, 10 * 60 * 1000),
  requireCooperativeAccess('manage_settings'),
  async (req, res) => {
    const language: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';
    const imageDataUrl = String(req.body?.imageDataUrl || '');
    if (!imageDataUrl.startsWith('data:image/')) {
      return res.status(400).json({
        error:
          language === 'ne'
            ? 'फोटो (PNG/JPG/WebP) मात्र AI बाट स्क्यान गर्न मिल्छ।'
            : 'Only image files (PNG/JPG/WebP) can be scanned via AI OCR.',
      });
    }
    if (!isGeminiConfigured()) {
      return res.status(503).json({
        error:
          language === 'ne'
            ? 'AI स्क्यान सेवा हाल कन्फिगर गरिएको छैन। कृपया विवरण म्यानुअल रूपमा भर्नुहोस्।'
            : 'AI OCR is currently unconfigured.',
      });
    }
    try {
      const extracted = await extractCooperativeDocumentOcrWithGemini({ imageDataUrl, language });
      res.json({ extracted });
    } catch (err) {
      if (err instanceof GeminiAssistantError) {
        return res.status(err.httpStatus).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({ error: 'कागजात स्क्यान असफल भयो।' });
    }
  }
);

coopDashboardRouter.get('/support', requireCooperativeAccess(), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data } = await sb
    .from('support_tickets')
    .select('*, support_messages (*)')
    .eq('cooperative_id', req.cooperativeId!)
    .order('updated_at', { ascending: false });

  const tickets = (data || []).map((t: Record<string, unknown>) => {
    const msgs = ((t.support_messages as Array<Record<string, unknown>>) || []).sort(
      (a, b) => new Date(String(a.created_at)).getTime() - new Date(String(b.created_at)).getTime()
    );
    const { support_messages: _sm, ...rest } = t;
    return { ...rest, messages: msgs };
  });

  res.json({ tickets });
});

coopDashboardRouter.post('/support', requireCooperativeAccess(), async (req, res) => {
  const { subject, category, priority, message } = req.body || {};
  if (!subject || !message) return res.status(400).json({ error: 'विषय र सन्देश आवश्यक छ।' });
  const sb = requireSupabaseAdmin();

  const { data: ticket, error: ticketErr } = await sb
    .from('support_tickets')
    .insert({
      cooperative_id: req.cooperativeId!,
      user_id: req.authUser!.id,
      subject,
      category: category || 'general',
      priority: priority || 'normal',
      status: 'open',
    })
    .select('id')
    .single();

  if (ticketErr || !ticket) return res.status(400).json({ error: ticketErr?.message || 'टिकट सिर्जना असफल।' });

  await sb.from('support_messages').insert({
    ticket_id: ticket.id,
    sender_user_id: req.authUser!.id,
    sender_role: req.authUser!.role,
    message,
  });

  await notifySuperAdmins({
    type: 'support_ticket_opened',
    titleNe: 'नयाँ सहकारी सहायता टिकट',
    titleEn: 'New Cooperative Support Ticket',
    bodyNe: `विषय: ${String(subject).slice(0, 80)}`,
    bodyEn: `Subject: ${String(subject).slice(0, 80)}`,
    actionUrl: '/super-admin?tab=logs',
    cooperativeId: req.cooperativeId!,
  });

  res.status(201).json({ id: ticket.id });
});

coopDashboardRouter.post('/support/:id/reply', requireCooperativeAccess(), async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ error: 'सन्देश आवश्यक छ।' });
  const sb = requireSupabaseAdmin();

  const { data: ticket } = await sb
    .from('support_tickets')
    .select('id, status')
    .eq('id', req.params.id)
    .eq('cooperative_id', req.cooperativeId!)
    .maybeSingle();

  if (!ticket) return res.status(404).json({ error: 'सहायता टिकट फेला परेन।' });

  const { error: msgErr } = await sb.from('support_messages').insert({
    ticket_id: ticket.id,
    sender_user_id: req.authUser!.id,
    sender_role: req.authUser!.role,
    message,
  });
  if (msgErr) return res.status(400).json({ error: msgErr.message });

  await sb
    .from('support_tickets')
    .update({
      status: ticket.status === 'resolved' || ticket.status === 'closed' ? 'open' : ticket.status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', ticket.id);

  res.status(201).json({ ok: true });
});

// 11. Multimodal Product Photo Vision, Inline Bulk Quick-Update, AI Insights & Copilot
coopDashboardRouter.post(
  '/products/ai-vision',
  rateLimit('coop_ai_vision', 15, 60 * 60 * 1000),
  requireCooperativeAccess('manage_products'),
  async (req, res) => {
    const coopId = req.cooperativeId!;
    const b = req.body || {};
    const imageDataUrl = typeof b.imageDataUrl === 'string' ? b.imageDataUrl.trim() : '';
    const language: 'ne' | 'en' = b.language === 'en' ? 'en' : 'ne';
    const hint = typeof b.hint === 'string' ? b.hint.trim().slice(0, 500) : '';

    if (!imageDataUrl) {
      return res.status(400).json({
        error: language === 'ne' ? 'कृपया उत्पादनको फोटो अपलोड गर्नुहोस्।' : 'Please provide a product image.',
      });
    }

    if (!isGeminiConfigured()) {
      return res.status(503).json({
        error:
          language === 'ne'
            ? 'AI सेवा हाल कन्फिगर गरिएको छैन। कृपया म्यानुअल रूपमा विवरण भर्नुहोस्।'
            : 'AI service is currently unconfigured.',
        code: 'AI_UNCONFIGURED',
      });
    }

    const sb = requireSupabaseAdmin();
    const [coopRes, catsRes] = await Promise.all([
      sb.from('cooperatives').select('name_ne, name_en, district').eq('id', coopId).single(),
      sb
        .from('global_categories')
        .select('id, slug, name_ne, name_en')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
    ]);

    const globalCategories = (catsRes.data || []) as Array<{
      id: string;
      slug: string;
      name_ne: string;
      name_en: string;
    }>;

    try {
      const coopData = (coopRes.data || {}) as Record<string, unknown>;
      const result = await extractProductFromImageWithGemini({
        imageDataUrl,
        language,
        cooperativeName: String(coopData.name_ne || coopData.name_en || ''),
        cooperativeDistrict: String(coopData.district || ''),
        hint: hint || undefined,
        globalCategories,
      });

      const matchedCat = globalCategories.find((c) => c.slug === result.data.suggested_category_slug);

      await writeAuditLog({
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.role,
        cooperativeId: coopId,
        action: 'ai_product_vision_scanned',
        entityType: 'cooperative',
        entityId: coopId,
        metadata: { model: result.model, language },
        ipAddress: req.ip,
      });

      return res.json({
        generated: result.data,
        suggestedCategoryId: matchedCat?.id ?? '',
        model: result.model,
      });
    } catch (err) {
      if (err instanceof GeminiAssistantError) {
        return res.status(err.httpStatus).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({
        error: language === 'ne' ? 'फोटोबाट AI विवरण निकाल्न सकिएन।' : 'Failed to extract listing details from photo.',
      });
    }
  }
);

coopDashboardRouter.patch('/products/bulk-quick-update', requireCooperativeAccess(), async (req, res) => {
  const coopId = req.cooperativeId!;
  const updates = Array.isArray(req.body?.updates) ? req.body.updates.slice(0, 60) : [];
  if (updates.length === 0) {
    return res.status(400).json({ error: 'अद्यावधिक गर्न कम्तीमा एउटा उत्पादन चयन गर्नुहोस्।' });
  }

  const perms = req.authUser!.permissions || {};
  const wantsProductEdit = updates.some(
    (u: Record<string, unknown>) =>
      u.priceNpr !== undefined || u.discountPriceNpr !== undefined || u.status !== undefined
  );
  const wantsStockEdit = updates.some(
    (u: Record<string, unknown>) => u.stockDelta !== undefined && Math.floor(Number(u.stockDelta)) !== 0
  );

  if (wantsProductEdit && !perms.manage_products) {
    return res.status(403).json({ error: 'तपाईंसँग उत्पादन मूल्य वा स्थिति परिवर्तन गर्ने अनुमति छैन।' });
  }
  if (wantsStockEdit && !perms.manage_inventory) {
    return res.status(403).json({ error: 'तपाईंसँग स्टक समायोजन गर्ने अनुमति छैन।' });
  }

  const sb = requireSupabaseAdmin();
  const { coop, sub } = await getCoopAndSub(coopId);
  const wantsPublish = updates.some((u: Record<string, unknown>) => u.status === 'published');
  if (wantsPublish) {
    if (!isCoopLiveStatus(String(coop.status || ''))) {
      return res.status(403).json({
        error:
          coop.status === 'pending_otp'
            ? 'उत्पादन प्रकाशित गर्नुअघि मोबाइल OTP प्रमाणित गर्नुहोस्।'
            : 'खाता रोकिएको हुनाले उत्पादन प्रकाशित गर्न मिल्दैन।',
      });
    }
    if (!isSubActive(sub)) {
      const ensured = coop.status === 'pending_review' ? await ensureEarlyAccessTrial(sb, coopId) : false;
      if (!ensured) {
        return res.status(403).json({ error: 'उत्पादन प्रकाशित गर्न सक्रिय सदस्यता योजना आवश्यक छ।' });
      }
    }
  }

  const ids = updates.map((u: Record<string, unknown>) => String(u.id || '')).filter(Boolean);
  const { data: existingRows } = await sb
    .from('products')
    .select('id, price_npr, discount_price_npr, status')
    .eq('cooperative_id', coopId)
    .in('id', ids)
    .is('deleted_at', null);

  const byId = new Map<string, Record<string, unknown>>(
    (existingRows || []).map((r: Record<string, unknown>) => [String(r.id), r])
  );

  let updatedCount = 0;
  let stockAdjustedCount = 0;

  for (const raw of updates as Array<Record<string, unknown>>) {
    const prodId = String(raw.id || '').trim();
    const existing = byId.get(prodId);
    if (!existing) continue;

    const patch: Record<string, unknown> = {};
    const nextPrice =
      raw.priceNpr !== undefined ? Number(raw.priceNpr) : Number(existing.price_npr);
    if (raw.priceNpr !== undefined) {
      if (!Number.isFinite(nextPrice) || nextPrice <= 0 || nextPrice > 10_000_000) {
        return res.status(400).json({ error: 'मान्य मूल्य (रु. १ देखि १,००,००,००० सम्म) प्रविष्ट गर्नुहोस्।' });
      }
      patch.price_npr = Number(nextPrice.toFixed(2));
    }

    if (raw.discountPriceNpr !== undefined) {
      const dp =
        raw.discountPriceNpr === null || raw.discountPriceNpr === ''
          ? null
          : Number(raw.discountPriceNpr);
      if (dp !== null && (!Number.isFinite(dp) || dp <= 0 || dp >= nextPrice)) {
        return res.status(400).json({ error: 'छुट मूल्य वास्तविक मूल्यभन्दा कम र शून्यभन्दा बढी हुनुपर्छ।' });
      }
      patch.discount_price_npr = dp === null ? null : Number(dp.toFixed(2));
    } else if (
      raw.priceNpr !== undefined &&
      existing.discount_price_npr !== null &&
      Number(existing.discount_price_npr) >= nextPrice
    ) {
      patch.discount_price_npr = null;
    }

    if (
      raw.status !== undefined &&
      ['published', 'draft', 'archived'].includes(String(raw.status))
    ) {
      patch.status = String(raw.status);
    }

    if (Object.keys(patch).length > 0) {
      const { error: updErr } = await sb
        .from('products')
        .update(patch)
        .eq('id', prodId)
        .eq('cooperative_id', coopId);
      if (!updErr) updatedCount += 1;
    }

    if (raw.stockDelta !== undefined) {
      const delta = Math.floor(Number(raw.stockDelta));
      if (Number.isFinite(delta) && delta !== 0 && Math.abs(delta) <= 100_000) {
        const { error: stockErr } = await sb.rpc('adjust_product_stock', {
          p_cooperative_id: coopId,
          p_product_id: prodId,
          p_delta: delta,
          p_movement_type: 'adjustment',
          p_note: 'द्रुत तालिका सम्पादन (Quick Edit)',
          p_actor_user_id: req.authUser!.id,
        });
        if (!stockErr) stockAdjustedCount += 1;
      }
    }
  }

  await writeAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: req.authUser!.role,
    cooperativeId: coopId,
    action: 'products_bulk_quick_updated',
    entityType: 'product',
    metadata: { updatedCount, stockAdjustedCount },
    ipAddress: req.ip,
  });

  res.json({ ok: true, updatedCount, stockAdjustedCount });
});

coopDashboardRouter.post(
  '/overview/ai-insights',
  rateLimit('coop_ai_insights', 15, 60 * 60 * 1000),
  requireCooperativeAccess(),
  async (req, res) => {
    const coopId = req.cooperativeId!;
    const language: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';

    if (!isGeminiConfigured()) {
      return res.status(503).json({
        error:
          language === 'ne'
            ? 'AI सेवा हाल कन्फिगर गरिएको छैन।'
            : 'AI service is currently unconfigured.',
        code: 'AI_UNCONFIGURED',
      });
    }

    const sb = requireSupabaseAdmin();
    const { coop } = await getCoopAndSub(coopId);
    const [ordersRes, productsRes, promosRes] = await Promise.all([
      sb
        .from('orders')
        .select('total_npr, status, created_at')
        .eq('cooperative_id', coopId)
        .order('created_at', { ascending: false })
        .limit(400),
      sb
        .from('products')
        .select('name_ne, name_en, sku, price_npr, discount_price_npr, stock_quantity, low_stock_threshold, status')
        .eq('cooperative_id', coopId)
        .is('deleted_at', null)
        .limit(120),
      sb
        .from('promotions')
        .select('code, discount_type, discount_value, is_active, ends_at')
        .eq('cooperative_id', coopId),
    ]);

    const allOrders = (ordersRes.data || []) as Array<Record<string, unknown>>;
    const allProducts = (productsRes.data || []) as Array<Record<string, unknown>>;
    const todayStr = toNepalDateStr(Date.now());
    const start14dStr = toNepalDateStr(Date.now() - 13 * 24 * 60 * 60 * 1000);

    let todayRevenue = 0;
    let todayOrders = 0;
    let last14dRevenue = 0;
    let last14dOrders = 0;
    let pendingOrders = 0;

    for (const o of allOrders) {
      const st = String(o.status || '');
      const validRev = !['cancelled', 'refunded'].includes(st);
      const rev = validRev ? Number(o.total_npr || 0) : 0;
      const dt = toNepalDateStr(String(o.created_at));
      if (dt === todayStr) {
        todayOrders += 1;
        todayRevenue += rev;
      }
      if (dt >= start14dStr) {
        last14dOrders += 1;
        last14dRevenue += rev;
      }
      if (['pending', 'confirmed', 'processing'].includes(st)) {
        pendingOrders += 1;
      }
    }

    const lowStockItems = allProducts
      .filter((p) => Number(p.stock_quantity) <= Number(p.low_stock_threshold))
      .slice(0, 12)
      .map((p) => ({
        name_ne: p.name_ne,
        sku: p.sku,
        stock: p.stock_quantity,
        threshold: p.low_stock_threshold,
      }));

    try {
      const { insights, model } = await generateCoopBusinessInsightsWithGemini({
        language,
        metricsSnapshot: {
          cooperativeName: coop?.name_ne || coop?.name_en || '',
          todayDateNepal: todayStr,
          todayOrders,
          todayRevenueNpr: Number(todayRevenue.toFixed(2)),
          last14dOrders,
          last14dRevenueNpr: Number(last14dRevenue.toFixed(2)),
          pendingOrdersCount: pendingOrders,
          totalProducts: allProducts.length,
          publishedProducts: allProducts.filter((p) => p.status === 'published').length,
          discountedProducts: allProducts.filter((p) => p.discount_price_npr !== null).length,
          lowStockItems,
          activePromotions: (promosRes.data || []).filter((pr: Record<string, unknown>) => pr.is_active).length,
        },
      });
      return res.json({ insights, model });
    } catch (err) {
      if (err instanceof GeminiAssistantError) {
        return res.status(err.httpStatus).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({
        error: language === 'ne' ? 'AI विश्लेषण तयार गर्न सकिएन।' : 'Failed to generate store insights.',
      });
    }
  }
);

const COPILOT_ACTION_PERMISSIONS: Record<CopilotActionType, (typeof STAFF_PERMISSION_KEYS)[number]> = {
  update_product_price: 'manage_products',
  bulk_discount: 'manage_products',
  clear_bulk_discount: 'manage_products',
  set_low_stock_threshold: 'manage_products',
  update_product_status: 'manage_products',
  adjust_stock: 'manage_inventory',
  update_order_status: 'manage_orders',
  verify_order_payment: 'manage_orders',
  create_promotion: 'manage_settings',
  update_delivery_config: 'manage_settings',
  update_store_notice: 'manage_store',
};

coopDashboardRouter.post(
  '/copilot/plan',
  rateLimit('coop_copilot', 30, 10 * 60 * 1000),
  requireCooperativeAccess(),
  async (req, res) => {
    const coopId = req.cooperativeId!;
    const language: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';
    const message = String(req.body?.message || '').trim();
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];

    if (message.length < 2 || message.length > 1000) {
      return res.status(400).json({
        error: language === 'ne' ? 'कृपया कम्तीमा २ अक्षरको सन्देश लेख्नुहोस्।' : 'Please enter a valid message.',
      });
    }

    if (!isGeminiConfigured()) {
      return res.status(503).json({
        error:
          language === 'ne'
            ? 'AI कोपाइलट हाल कन्फिगर गरिएको छैन। कृपया म्यानुअल ट्याब प्रयोग गर्नुहोस्।'
            : 'AI Copilot is currently unconfigured.',
        code: 'AI_UNCONFIGURED',
      });
    }

    const sb = requireSupabaseAdmin();
    const [coopSub, productsRes, catsRes, ordersRes, promosRes, deliveryRes, storeRes] = await Promise.all([
      getCoopAndSub(coopId),
      sb
        .from('products')
        .select('id, name_ne, name_en, sku, price_npr, discount_price_npr, stock_quantity, low_stock_threshold, status, availability_status, coop_category_id')
        .eq('cooperative_id', coopId)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(120),
      sb
        .from('cooperative_categories')
        .select('id, name_ne, name_en')
        .eq('cooperative_id', coopId)
        .limit(30),
      sb
        .from('orders')
        .select('id, order_number, customer_name, customer_phone, total_npr, status, payment_status, payment_method, created_at')
        .eq('cooperative_id', coopId)
        .order('created_at', { ascending: false })
        .limit(35),
      sb
        .from('promotions')
        .select('id, code, title_ne, discount_type, discount_value, min_order_npr, is_active, ends_at')
        .eq('cooperative_id', coopId)
        .limit(25),
      sb
        .from('delivery_configs')
        .select('default_fee_npr, free_delivery_threshold_npr, minimum_order_npr, delivery_instructions_ne')
        .eq('cooperative_id', coopId)
        .maybeSingle(),
      sb
        .from('stores')
        .select('store_name_ne, store_name_en, notice_ne, notice_en, is_published')
        .eq('cooperative_id', coopId)
        .maybeSingle(),
    ]);

    const products = (productsRes.data || []) as Array<Record<string, unknown>>;
    const categories = (catsRes.data || []) as Array<Record<string, unknown>>;
    const orders = (ordersRes.data || []) as Array<Record<string, unknown>>;
    const promos = (promosRes.data || []) as Array<Record<string, unknown>>;
    const delivery = (deliveryRes.data || {}) as Record<string, unknown>;
    const store = (storeRes.data || {}) as Record<string, unknown>;

    const todayStr = toNepalDateStr(Date.now());
    const start14dStr = toNepalDateStr(Date.now() - 13 * 24 * 60 * 60 * 1000);
    let todayRevenue = 0;
    let todayOrders = 0;
    let last14dRevenue = 0;
    let last14dOrders = 0;
    let pendingOrders = 0;

    for (const o of orders) {
      const st = String(o.status || '');
      const validRev = !['cancelled', 'refunded'].includes(st);
      const rev = validRev ? Number(o.total_npr || 0) : 0;
      const dt = toNepalDateStr(String(o.created_at));
      if (dt === todayStr) {
        todayOrders += 1;
        todayRevenue += rev;
      }
      if (dt >= start14dStr) {
        last14dOrders += 1;
        last14dRevenue += rev;
      }
      if (['pending', 'confirmed', 'processing'].includes(st)) {
        pendingOrders += 1;
      }
    }

    const productById = new Map(products.map((p) => [String(p.id), p]));
    const categoryById = new Map(categories.map((c) => [String(c.id), c]));
    const orderById = new Map(orders.map((o) => [String(o.id), o]));
    const perms = req.authUser!.permissions || {};

    const history = rawHistory
      .map((h: Record<string, unknown>) => ({
        role: h.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        text: String(h.text || '').trim().slice(0, 600),
      }))
      .filter((h: { text: string }) => Boolean(h.text));

    try {
      const planned = await planCoopCopilotWithGemini({
        message,
        history,
        language,
        coopSnapshot: {
          cooperativeName: coopSub.coop?.name_ne || coopSub.coop?.name_en || '',
          cooperativeStatus: coopSub.coop?.status || 'pending',
          todayDateNepal: todayStr,
          metrics: {
            todayOrders,
            todayRevenueNpr: Number(todayRevenue.toFixed(2)),
            last14dOrders,
            last14dRevenueNpr: Number(last14dRevenue.toFixed(2)),
            pendingOrders,
          },
          userPermissions: perms,
          categories,
          products,
          recentOrders: orders,
          promotions: promos,
          deliveryConfig: delivery,
          store: {
            store_name_ne: store.store_name_ne || '',
            notice_ne: store.notice_ne || '',
            notice_en: store.notice_en || '',
            is_published: Boolean(store.is_published),
          },
        },
      });

      const validActions = planned.proposedActions
        .map((act: CopilotPlannedActionRaw, index: number) => {
          const actionType = act.actionType;
          if (!Object.prototype.hasOwnProperty.call(COPILOT_ACTION_PERMISSIONS, actionType)) {
            return null;
          }
          const permissionNeeded = COPILOT_ACTION_PERMISSIONS[actionType];
          const permitted = Boolean(perms[permissionNeeded]);
          let beforeValue = '';
          let afterValue = '';
          let targetCount: number | undefined;

          if (actionType === 'update_product_price' || actionType === 'set_low_stock_threshold' || actionType === 'update_product_status' || actionType === 'adjust_stock') {
            const p = act.productId ? productById.get(String(act.productId)) : null;
            if (!p) return null;
            if (actionType === 'update_product_price') {
              const oldPrice = Number(p.price_npr || 0);
              const oldDisc = p.discount_price_npr !== null && p.discount_price_npr !== undefined ? ` (छुट रु. ${p.discount_price_npr})` : '';
              beforeValue = `${p.name_ne}: रु. ${oldPrice}${oldDisc}`;
              const nextP = act.newPriceNpr !== undefined && Number(act.newPriceNpr) > 0 ? Number(act.newPriceNpr) : oldPrice;
              const nextD =
                act.newDiscountPriceNpr === null
                  ? 'छुट हटाइएको'
                  : act.newDiscountPriceNpr !== undefined && Number(act.newDiscountPriceNpr) > 0
                  ? `छुट रु. ${act.newDiscountPriceNpr}`
                  : '';
              afterValue = `रु. ${nextP}${nextD ? ` (${nextD})` : ''}`;
            } else if (actionType === 'adjust_stock') {
              const curr = Number(p.stock_quantity || 0);
              const delta = Math.floor(Number(act.stockDelta || 0));
              if (!delta || curr + delta < 0) return null;
              beforeValue = `${p.name_ne}: ${curr}`;
              afterValue = `${curr + delta} (${delta > 0 ? `+${delta}` : delta})`;
            } else if (actionType === 'set_low_stock_threshold') {
              beforeValue = `${p.name_ne}: सीमा ${p.low_stock_threshold}`;
              afterValue = `सीमा ${Math.max(0, Math.floor(Number(act.lowStockThreshold ?? 5)))}`;
            } else if (actionType === 'update_product_status') {
              beforeValue = `${p.name_ne}: ${p.status} / ${p.availability_status}`;
              afterValue = `${act.productStatus || p.status} / ${act.availabilityStatus || p.availability_status}`;
            }
          } else if (actionType === 'bulk_discount' || actionType === 'clear_bulk_discount') {
            const catId = act.categoryId ? String(act.categoryId) : '';
            if (catId && !categoryById.has(catId)) return null;
            const affected = products.filter(
              (p) => p.status !== 'archived' && (!catId || String(p.coop_category_id || '') === catId)
            );
            if (affected.length === 0) return null;
            targetCount = affected.length;
            const catLabel = catId ? String(categoryById.get(catId)?.name_ne || '') : 'सबै सक्रिय उत्पादन';
            if (actionType === 'bulk_discount') {
              const pct = Number(act.discountPercent || 0);
              if (!Number.isFinite(pct) || pct <= 0 || pct > 80) return null;
              beforeValue = `${catLabel} (${affected.length} वटा)`;
              afterValue = `${pct}% छुट लागू`;
            } else {
              beforeValue = `${catLabel} (${affected.length} वटा)`;
              afterValue = `सबै छुट मूल्य हटाइने`;
            }
          } else if (actionType === 'update_order_status' || actionType === 'verify_order_payment') {
            const ord = act.orderId ? orderById.get(String(act.orderId)) : null;
            if (!ord) return null;
            if (actionType === 'update_order_status') {
              const nextSt = String(act.orderStatus || '').trim();
              if (!nextSt || nextSt === String(ord.status)) return null;
              beforeValue = `${ord.order_number}: ${ord.status}`;
              afterValue = `${nextSt} (SMS पठाइने)`;
            } else {
              beforeValue = `${ord.order_number}: ${ord.payment_status}`;
              afterValue = `verified`;
            }
          } else if (actionType === 'create_promotion') {
            const code = String(act.promoCode || '').trim().toUpperCase();
            const val = Number(act.promoDiscountValue || 0);
            if (!code || val <= 0) return null;
            beforeValue = `नयाँ कूपन`;
            afterValue = `${code} (${act.promoDiscountType === 'flat' ? `रु. ${val}` : `${val}%`} छुट)`;
          } else if (actionType === 'update_delivery_config') {
            beforeValue = `शुल्क रु. ${delivery.default_fee_npr ?? 100}, निःशुल्क ≥ रु. ${delivery.free_delivery_threshold_npr ?? 2500}`;
            const nextFee = act.defaultFeeNpr ?? delivery.default_fee_npr ?? 100;
            const nextFree = act.freeDeliveryThresholdNpr ?? delivery.free_delivery_threshold_npr ?? 2500;
            afterValue = `शुल्क रु. ${nextFee}, निःशुल्क ≥ रु. ${nextFree}`;
          } else if (actionType === 'update_store_notice') {
            beforeValue = String(store.notice_ne || '(सूचना खाली)');
            afterValue = String(act.noticeNe || act.noticeEn || '');
          }

          return {
            id: `act_${index}_${Date.now()}`,
            ...act,
            permissionNeeded,
            permitted,
            beforeValue,
            afterValue,
            targetCount,
          };
        })
        .filter(Boolean);

      return res.json({
        reply: planned.reply,
        proposedActions: validActions,
        model: planned.model,
      });
    } catch (err) {
      if (err instanceof GeminiAssistantError) {
        return res.status(err.httpStatus).json({ error: err.message, code: err.code });
      }
      return res.status(502).json({
        error: language === 'ne' ? 'AI कोपाइलट प्रतिक्रिया तयार गर्न सकिएन।' : 'Copilot failed to respond.',
      });
    }
  }
);

coopDashboardRouter.post(
  '/copilot/execute',
  rateLimit('coop_copilot_exec', 30, 10 * 60 * 1000),
  requireCooperativeAccess(),
  async (req, res) => {
    const coopId = req.cooperativeId!;
    const actions = Array.isArray(req.body?.actions) ? req.body.actions.slice(0, 20) : [];
    if (actions.length === 0) {
      return res.status(400).json({ error: 'कार्यान्वयन गर्न कम्तीमा एउटा कार्य चयन गर्नुहोस्।' });
    }

    const perms = req.authUser!.permissions || {};
    const sb = requireSupabaseAdmin();
    const { coop, sub } = await getCoopAndSub(coopId);

    const results: Array<{ id?: string; actionType: string; ok: boolean; message: string }> = [];
    const affectedSet = new Set<string>();
    let smsSentCount = 0;

    const orderStatusSmsLabels: Record<string, string> = {
      pending: 'Pending',
      confirmed: 'Confirmed',
      processing: 'Processing',
      ready_for_dispatch: 'Ready for Dispatch',
      shipped: 'Shipped',
      delivered: 'Delivered',
      cancelled: 'Cancelled',
      returned: 'Returned',
      refunded: 'Refunded',
    };

    for (const act of actions as Array<CopilotPlannedActionRaw & { id?: string }>) {
      const actionType = act?.actionType;
      if (!actionType || !Object.prototype.hasOwnProperty.call(COPILOT_ACTION_PERMISSIONS, actionType)) {
        results.push({ id: act?.id, actionType: String(actionType || 'unknown'), ok: false, message: 'अमान्य कार्य प्रकार।' });
        continue;
      }

      const requiredPerm = COPILOT_ACTION_PERMISSIONS[actionType];
      if (!perms[requiredPerm]) {
        results.push({
          id: act.id,
          actionType,
          ok: false,
          message: `अनुमति छैन (${requiredPerm})।`,
        });
        continue;
      }

      try {
        if (actionType === 'update_product_price') {
          const { data: prod } = await sb
            .from('products')
            .select('id, price_npr, discount_price_npr')
            .eq('id', String(act.productId || ''))
            .eq('cooperative_id', coopId)
            .maybeSingle();
          if (!prod) {
            results.push({ id: act.id, actionType, ok: false, message: 'उत्पादन फेला परेन।' });
            continue;
          }
          const nextPrice =
            act.newPriceNpr !== undefined ? Number(act.newPriceNpr) : Number(prod.price_npr);
          if (!Number.isFinite(nextPrice) || nextPrice <= 0 || nextPrice > 10_000_000) {
            results.push({ id: act.id, actionType, ok: false, message: 'अमान्य मूल्य।' });
            continue;
          }
          const patch: Record<string, unknown> = { price_npr: Number(nextPrice.toFixed(2)) };
          if (act.newDiscountPriceNpr === null) {
            patch.discount_price_npr = null;
          } else if (act.newDiscountPriceNpr !== undefined) {
            const dp = Number(act.newDiscountPriceNpr);
            if (!Number.isFinite(dp) || dp <= 0 || dp >= nextPrice) {
              results.push({ id: act.id, actionType, ok: false, message: 'छुट मूल्य वास्तविक मूल्यभन्दा कम हुनुपर्छ।' });
              continue;
            }
            patch.discount_price_npr = Number(dp.toFixed(2));
          } else if (prod.discount_price_npr !== null && Number(prod.discount_price_npr) >= nextPrice) {
            patch.discount_price_npr = null;
          }
          const { error } = await sb.from('products').update(patch).eq('id', prod.id).eq('cooperative_id', coopId);
          if (error) throw new Error(error.message);
          affectedSet.add('products');
          results.push({ id: act.id, actionType, ok: true, message: 'मूल्य अद्यावधिक गरियो।' });
        } else if (actionType === 'bulk_discount' || actionType === 'clear_bulk_discount') {
          let query = sb
            .from('products')
            .select('id, price_npr')
            .eq('cooperative_id', coopId)
            .is('deleted_at', null)
            .neq('status', 'archived');
          if (act.categoryId) {
            query = query.eq('coop_category_id', String(act.categoryId));
          }
          const { data: targets } = await query;
          const rows = (targets || []) as Array<{ id: string; price_npr: number }>;
          if (rows.length === 0) {
            results.push({ id: act.id, actionType, ok: false, message: 'लक्षित उत्पादन फेला परेनन्।' });
            continue;
          }
          if (actionType === 'bulk_discount') {
            const pct = Number(act.discountPercent || 0);
            if (!Number.isFinite(pct) || pct <= 0 || pct > 80) {
              results.push({ id: act.id, actionType, ok: false, message: 'छुट १% देखि ८०% भित्र हुनुपर्छ।' });
              continue;
            }
            for (const row of rows) {
              const newDisc = Math.max(1, Math.round(Number(row.price_npr) * (1 - pct / 100)));
              if (newDisc < Number(row.price_npr)) {
                await sb
                  .from('products')
                  .update({ discount_price_npr: newDisc })
                  .eq('id', row.id)
                  .eq('cooperative_id', coopId);
              }
            }
            affectedSet.add('products');
            results.push({ id: act.id, actionType, ok: true, message: `${rows.length} उत्पादनमा ${pct}% छुट लागू गरियो।` });
          } else {
            let upd = sb
              .from('products')
              .update({ discount_price_npr: null })
              .eq('cooperative_id', coopId)
              .is('deleted_at', null)
              .neq('status', 'archived');
            if (act.categoryId) upd = upd.eq('coop_category_id', String(act.categoryId));
            await upd;
            affectedSet.add('products');
            results.push({ id: act.id, actionType, ok: true, message: `${rows.length} उत्पादनबाट छुट हटाइयो।` });
          }
        } else if (actionType === 'adjust_stock') {
          const delta = Math.floor(Number(act.stockDelta || 0));
          if (!delta || Math.abs(delta) > 100_000) {
            results.push({ id: act.id, actionType, ok: false, message: 'अमान्य स्टक परिमाण।' });
            continue;
          }
          const { error } = await sb.rpc('adjust_product_stock', {
            p_cooperative_id: coopId,
            p_product_id: String(act.productId || ''),
            p_delta: delta,
            p_movement_type: 'adjustment',
            p_note: String(act.stockNote || 'AI Copilot stock adjustment').slice(0, 200),
            p_actor_user_id: req.authUser!.id,
          });
          if (error) {
            results.push({ id: act.id, actionType, ok: false, message: error.message || 'स्टक समायोजन असफल।' });
            continue;
          }
          affectedSet.add('products');
          affectedSet.add('inventory');
          results.push({ id: act.id, actionType, ok: true, message: 'स्टक समायोजन गरियो।' });
        } else if (actionType === 'set_low_stock_threshold') {
          const thresh = Math.floor(Number(act.lowStockThreshold ?? 5));
          if (!Number.isFinite(thresh) || thresh < 0 || thresh > 10_000) {
            results.push({ id: act.id, actionType, ok: false, message: 'अमान्य सीमा।' });
            continue;
          }
          const { error } = await sb
            .from('products')
            .update({ low_stock_threshold: thresh })
            .eq('id', String(act.productId || ''))
            .eq('cooperative_id', coopId);
          if (error) throw new Error(error.message);
          affectedSet.add('products');
          affectedSet.add('overview');
          results.push({ id: act.id, actionType, ok: true, message: 'कम स्टक सीमा अद्यावधिक गरियो।' });
        } else if (actionType === 'update_product_status') {
          const patch: Record<string, unknown> = {};
          if (act.productStatus && ['published', 'draft', 'archived'].includes(act.productStatus)) {
            if (act.productStatus === 'published' && (!isCoopLiveStatus(String(coop.status || '')) || !isSubActive(sub))) {
              results.push({ id: act.id, actionType, ok: false, message: 'प्रकाशनको लागि मोबाइल प्रमाणित खाता र सक्रिय योजना आवश्यक छ।' });
              continue;
            }
            patch.status = act.productStatus;
          }
          if (act.availabilityStatus && ['in_stock', 'out_of_stock', 'preorder', 'discontinued'].includes(act.availabilityStatus)) {
            patch.availability_status = act.availabilityStatus;
          }
          if (act.isFeatured !== undefined) {
            patch.is_featured = Boolean(act.isFeatured);
          }
          if (Object.keys(patch).length === 0) {
            results.push({ id: act.id, actionType, ok: false, message: 'कुनै परिवर्तन भेटिएन।' });
            continue;
          }
          const { error } = await sb
            .from('products')
            .update(patch)
            .eq('id', String(act.productId || ''))
            .eq('cooperative_id', coopId);
          if (error) throw new Error(error.message);
          affectedSet.add('products');
          results.push({ id: act.id, actionType, ok: true, message: 'उत्पादन स्थिति अद्यावधिक गरियो।' });
        } else if (actionType === 'update_order_status' || actionType === 'verify_order_payment') {
          const orderId = String(act.orderId || '');
          const { data: existingOrder } = await sb
            .from('orders')
            .select('id, status, payment_status, buyer_user_id')
            .eq('id', orderId)
            .eq('cooperative_id', coopId)
            .maybeSingle();
          if (!existingOrder) {
            results.push({ id: act.id, actionType, ok: false, message: 'अर्डर फेला परेन।' });
            continue;
          }

          let nextStatus: string | null = null;
          let nextPayStatus: string | null = null;

          if (actionType === 'update_order_status') {
            const allowedStatuses = [
              'pending',
              'confirmed',
              'processing',
              'ready_for_dispatch',
              'shipped',
              'delivered',
              'cancelled',
              'returned',
              'refunded',
            ];
            const cand = String(act.orderStatus || '').trim();
            if (!allowedStatuses.includes(cand)) {
              results.push({ id: act.id, actionType, ok: false, message: 'अमान्य अर्डर स्थिति।' });
              continue;
            }
            const curr = String(existingOrder.status);
            if (cand !== curr) {
              if (['cancelled', 'refunded'].includes(curr)) {
                results.push({ id: act.id, actionType, ok: false, message: 'रद्द/फिर्ता अर्डर परिवर्तन गर्न मिल्दैन।' });
                continue;
              }
              if (curr === 'returned' && cand !== 'refunded') {
                results.push({ id: act.id, actionType, ok: false, message: 'फिर्ता अर्डर केवल refunded मा मात्र बदल्न मिल्छ।' });
                continue;
              }
              if (curr === 'delivered' && cand === 'cancelled') {
                results.push({ id: act.id, actionType, ok: false, message: 'डेलिभरी भइसकेको अर्डर रद्द गर्न मिल्दैन।' });
                continue;
              }
              nextStatus = cand;
            }
          } else {
            nextPayStatus = 'verified';
          }

          const { data: rpcData, error: rpcErr } = await sb.rpc('update_coop_order_status', {
            p_cooperative_id: coopId,
            p_order_id: orderId,
            p_status: nextStatus,
            p_payment_status: nextPayStatus,
            p_note: act.orderNote ? String(act.orderNote).slice(0, 200) : 'Updated via AI Copilot',
            p_actor_user_id: req.authUser!.id,
          });
          if (rpcErr) {
            results.push({ id: act.id, actionType, ok: false, message: rpcErr.message || 'अर्डर अद्यावधिक असफल।' });
            continue;
          }

          const info = (rpcData || {}) as { order_number?: string; customer_phone?: string };
          if (nextStatus && nextStatus !== existingOrder.status) {
            if (existingOrder.buyer_user_id) {
              await sb.from('notifications').insert({
                recipient_user_id: existingOrder.buyer_user_id,
                type: 'order_status_update',
                title_ne: `अर्डर ${info.order_number || ''} स्थिति अद्यावधिक`,
                title_en: `Order ${info.order_number || ''} Status Update`,
                body_ne: `तपाईंको अर्डर स्थिति "${nextStatus}" मा अद्यावधिक गरिएको छ।`,
                body_en: `Your order status is now "${orderStatusSmsLabels[nextStatus] || nextStatus}".`,
                action_url: '/account',
              });
            }
            if (info.customer_phone) {
              const smsRes = await sendAkashSms({
                to: String(info.customer_phone),
                text: `Sahakari Bazar Nepal: Order ${info.order_number} is now ${orderStatusSmsLabels[nextStatus] || nextStatus}. Track at sahakaribazar.com/track-order`,
                purpose: 'order_status_update',
                cooperativeId: coopId,
              });
              if (smsRes.status === 'sent') smsSentCount += 1;
            }
          }
          affectedSet.add('orders');
          affectedSet.add('overview');
          results.push({ id: act.id, actionType, ok: true, message: 'अर्डर अद्यावधिक गरियो।' });
        } else if (actionType === 'create_promotion') {
          const code = String(act.promoCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
          const discountType = act.promoDiscountType === 'flat' ? 'flat' : 'percentage';
          const val = Number(act.promoDiscountValue || 0);
          if (!code || val <= 0 || (discountType === 'percentage' && val > 100)) {
            results.push({ id: act.id, actionType, ok: false, message: 'अमान्य कूपन कोड वा छुट मान।' });
            continue;
          }
          const startsAt = new Date().toISOString();
          const endsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
          const { error } = await sb.from('promotions').insert({
            cooperative_id: coopId,
            code,
            title_ne: String(act.promoTitleNe || `${code} विशेष छुट`).trim(),
            title_en: String(act.promoTitleEn || `${code} Special Offer`).trim(),
            discount_type: discountType,
            discount_value: val,
            min_order_npr: Math.max(0, Number(act.promoMinOrderNpr || 0)),
            max_uses: null,
            starts_at: startsAt,
            ends_at: endsAt,
          });
          if (error) {
            results.push({ id: act.id, actionType, ok: false, message: 'यो कूपन कोड पहिले नै छ वा सिर्जना गर्न सकिएन।' });
            continue;
          }
          affectedSet.add('promotions');
          results.push({ id: act.id, actionType, ok: true, message: `कूपन ${code} सिर्जना गरियो।` });
        } else if (actionType === 'update_delivery_config') {
          const patch: Record<string, unknown> = {};
          if (act.defaultFeeNpr !== undefined && Number(act.defaultFeeNpr) >= 0) {
            patch.default_fee_npr = Number(act.defaultFeeNpr);
          }
          if (act.freeDeliveryThresholdNpr !== undefined && Number(act.freeDeliveryThresholdNpr) >= 0) {
            patch.free_delivery_threshold_npr = Number(act.freeDeliveryThresholdNpr);
          }
          if (act.minimumOrderNpr !== undefined && Number(act.minimumOrderNpr) >= 0) {
            patch.minimum_order_npr = Number(act.minimumOrderNpr);
          }
          if (act.deliveryInstructionsNe !== undefined) {
            patch.delivery_instructions_ne = String(act.deliveryInstructionsNe).trim().slice(0, 500);
          }
          const { error } = await sb.from('delivery_configs').update(patch).eq('cooperative_id', coopId);
          if (error) throw new Error(error.message);
          affectedSet.add('delivery');
          results.push({ id: act.id, actionType, ok: true, message: 'डेलिभरी सेटिङ अद्यावधिक गरियो।' });
        } else if (actionType === 'update_store_notice') {
          const noticeNe = String(act.noticeNe || '').trim().slice(0, 400);
          const noticeEn = String(act.noticeEn || act.noticeNe || '').trim().slice(0, 400);
          const { data: currStore } = await sb
            .from('stores')
            .select('draft_config_json')
            .eq('cooperative_id', coopId)
            .maybeSingle();
          const storePatch: Record<string, unknown> = {
            notice_ne: noticeNe,
            notice_en: noticeEn,
          };
          const existingDraft = parseJsonField<Record<string, unknown> | null>(currStore?.draft_config_json, null);
          if (existingDraft) {
            storePatch.draft_config_json = {
              ...existingDraft,
              notice_ne: noticeNe,
              notice_en: noticeEn,
            };
          }
          const { error } = await sb.from('stores').update(storePatch).eq('cooperative_id', coopId);
          if (error) throw new Error(error.message);
          affectedSet.add('store');
          results.push({ id: act.id, actionType, ok: true, message: 'पसल सूचना अद्यावधिक गरियो।' });
        }
      } catch (err) {
        results.push({
          id: act?.id,
          actionType,
          ok: false,
          message: err instanceof Error ? err.message : 'कार्यान्वयन असफल।',
        });
      }
    }

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      cooperativeId: coopId,
      action: 'copilot_actions_executed',
      entityType: 'cooperative',
      entityId: coopId,
      metadata: {
        total: actions.length,
        succeeded: results.filter((r) => r.ok).length,
        affectedAreas: Array.from(affectedSet),
      },
      ipAddress: req.ip,
    });

    res.json({
      ok: true,
      results,
      affectedAreas: Array.from(affectedSet),
      smsSentCount,
    });
  }
);

// ============================================================
// Cooperative Social Contributions (Self-Announced / स्व-घोषित)
// ============================================================

coopDashboardRouter.get('/social-contributions', requireCooperativeAccess(), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const coopId = req.authUser!.cooperative_id!;
    const all = await listAllSocialContributions(sb);
    const items = all.filter((i) => i.cooperative_id === coopId);
    const publishedItems = items.filter((i) => i.status === 'published');
    res.json({
      items,
      summary: computeSocialImpactSummary(publishedItems),
    });
  } catch (err) {
    console.error('[GET /coop/social-contributions] Error:', err);
    res.status(500).json({ error: 'सामाजिक योगदान अभिलेख लोड गर्न सकिएन।' });
  }
});

coopDashboardRouter.post('/social-contributions', requireCooperativeAccess(), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const coopId = req.authUser!.cooperative_id!;
    const body = (req.body || {}) as Record<string, unknown>;

    const validated = validateSocialContributionInput(body, {
      requireDeclaration: true,
      isUpdate: false,
    });
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error });
    }

    const uploadedPhotos: string[] = Array.isArray(validated.data.photos) ? [...validated.data.photos] : [];
    const base64List = Array.isArray(body.photosBase64) ? body.photosBase64.slice(0, 3) : [];
    for (const rawDataUrl of base64List) {
      const str = String(rawDataUrl ?? '');
      if (!str.startsWith('data:image/')) continue;
      if (uploadedPhotos.length >= 3) break;
      const uploaded = await uploadBase64ToSupabaseStorage({
        dataUrl: str,
        bucket: 'product-images',
        folder: `${coopId}/social`,
      });
      if (uploaded?.url) uploadedPhotos.push(uploaded.url);
    }

    let posterBannerUrl: string | null = validated.data.poster_banner_url ?? null;
    const rawBannerDataUrl = String(body.posterBannerBase64 ?? '');
    if (rawBannerDataUrl.startsWith('data:image/')) {
      const uploadedBanner = await uploadBase64ToSupabaseStorage({
        dataUrl: rawBannerDataUrl,
        bucket: 'product-images',
        folder: `${coopId}/social/banners`,
      });
      if (uploadedBanner?.url) posterBannerUrl = uploadedBanner.url;
    }

    const record = buildNewSocialContributionRecord(coopId, req.authUser!.id, {
      ...validated.data,
      photos: uploadedPhotos,
      poster_banner_url: posterBannerUrl,
    });

    await mutateSocialContributions(sb, (current) => ({
      next: [record, ...current],
      result: record.id,
    }));

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      cooperativeId: coopId,
      action: 'social_contribution_created',
      entityType: 'social_contribution',
      entityId: record.id,
      metadata: {
        category: record.category,
        status: record.status,
        title: record.title,
      },
      ipAddress: req.ip,
    });

    res.status(201).json({ ok: true, item: record });
  } catch (err) {
    console.error('[POST /coop/social-contributions] Error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'सामाजिक योगदान सुरक्षित गर्न सकिएन।' });
  }
});

// In-memory LRU-like cache for AI description drafts (prevents burning tokens on repeated clicks)
const socialAiDraftCache = new Map<string, { description: string; source: 'ai' | 'template'; ts: number }>();
const SOCIAL_AI_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

coopDashboardRouter.post('/social-contributions/ai-draft', requireCooperativeAccess(), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const coopId = req.authUser!.cooperative_id!;
    const b = (req.body || {}) as Record<string, unknown>;
    const title = String(b.title || '').trim().slice(0, 160);
    const category = String(b.category || 'other').trim();
    const district = String(b.district || '').trim().slice(0, 80);
    const municipality = String(b.municipality || '').trim().slice(0, 120);
    const venue = String(b.venue || '').trim().slice(0, 160);
    const eventTime = String(b.event_time || '').trim().slice(0, 120);
    const activityDate = String(b.activity_date || '').trim().slice(0, 20);
    const activityDateLabel = String(b.activity_date_label || '').trim().slice(0, 60);
    const { resolveDisplaySocialCategory, buildSocialContributionTemplate, parseSocialNumber } = await import('../../shared/social-impact.ts');
    const beneficiariesCount = parseSocialNumber(b.beneficiaries_count, { integer: true, max: 10_000_000 });
    const volunteerCount = parseSocialNumber(b.volunteer_count, { integer: true, max: 1_000_000 });
    const lang: 'ne' | 'en' = b.lang === 'en' ? 'en' : 'ne';

    if (title.length < 3) {
      return res.status(400).json({ error: 'पहिले कार्यक्रमको नाम (कम्तीमा ३ अक्षर) लेख्नुहोस्।' });
    }

    // Always resolve authoritative organizing cooperative name from DB (fallback to client hint)
    let organizerName = String(b.organizer_name || '').trim().slice(0, 160);
    try {
      const { data: coopRow } = await sb
        .from('cooperatives')
        .select('name_ne, name_en')
        .eq('id', coopId)
        .maybeSingle();
      if (coopRow) {
        const dbName = lang === 'en'
          ? String(coopRow.name_en || coopRow.name_ne || '').trim()
          : String(coopRow.name_ne || coopRow.name_en || '').trim();
        if (dbName) organizerName = dbName;
      }
    } catch {
      // Keep client-provided organizerName fallback
    }

    const isUpcoming = Boolean(
      /^\d{4}-\d{2}-\d{2}$/.test(activityDate) && activityDate > new Date().toISOString().slice(0, 10)
    );

    const resolvedCat = resolveDisplaySocialCategory(category, title);
    const forceRegenerate = Boolean(b.forceRegenerate);
    const cacheKey = `${lang}|${coopId}|${organizerName}|${resolvedCat.value}|${title.toLowerCase()}|${district}|${municipality}|${venue}|${eventTime}|${activityDate}|${beneficiariesCount ?? ''}|${volunteerCount ?? ''}`;

    if (!forceRegenerate) {
      const hit = socialAiDraftCache.get(cacheKey);
      if (hit && Date.now() - hit.ts < SOCIAL_AI_CACHE_TTL_MS) {
        return res.json({ ok: true, description: hit.description, source: hit.source, cached: true });
      }
    }

    const fallbackTemplate = buildSocialContributionTemplate({
      organizerName,
      title,
      category: resolvedCat.value,
      district,
      municipality,
      venue,
      eventTime,
      activityDate,
      activityDateLabel,
      beneficiariesCount,
      volunteerCount,
      lang,
    });

    if (!isGeminiConfigured()) {
      return res.json({ ok: true, description: fallbackTemplate, source: 'template', cached: false });
    }

    try {
      const { draftSocialContributionDescriptionWithGemini } = await import('../gemini.ts');
      const drafted = await draftSocialContributionDescriptionWithGemini({
        organizerName,
        title,
        categoryLabel: lang === 'en' ? resolvedCat.en : resolvedCat.ne,
        district,
        municipality,
        venue,
        eventTime,
        activityDate,
        activityDateLabel,
        isUpcoming,
        beneficiariesCount,
        volunteerCount,
        language: lang,
      });
      const finalText = drafted.description || fallbackTemplate;
      if (socialAiDraftCache.size > 300) {
        const oldestKey = socialAiDraftCache.keys().next().value;
        if (oldestKey) socialAiDraftCache.delete(oldestKey);
      }
      socialAiDraftCache.set(cacheKey, { description: finalText, source: drafted.description ? 'ai' : 'template', ts: Date.now() });
      return res.json({ ok: true, description: finalText, source: drafted.description ? 'ai' : 'template', cached: false });
    } catch (aiErr) {
      console.warn('[POST /coop/social-contributions/ai-draft] Falling back to template:', aiErr);
      return res.json({ ok: true, description: fallbackTemplate, source: 'template', cached: false });
    }
  } catch (err) {
    console.error('[POST /coop/social-contributions/ai-draft] Error:', err);
    res.status(500).json({ error: 'विवरण सुझाव तयार गर्न सकिएन।' });
  }
});

coopDashboardRouter.post('/social-contributions/:id/poster-cache', requireCooperativeAccess(), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const coopId = req.authUser!.cooperative_id!;
    const itemId = String(req.params.id || '').trim();
    const posterDataUrl = String(req.body?.posterDataUrl || '');
    const posterHash = String(req.body?.posterHash || '').trim().slice(0, 120);

    if (!posterHash || !posterDataUrl.startsWith('data:image/')) {
      return res.status(400).json({ error: 'अमान्य पोस्टर डेटा।' });
    }

    const existingList = await listAllSocialContributions(sb);
    const existing = existingList.find((i) => i.id === itemId && i.cooperative_id === coopId);
    if (!existing) {
      return res.status(404).json({ error: 'योगदान विवरण फेला परेन।' });
    }

    if (existing.poster_cache_hash === posterHash && existing.poster_cache_url) {
      return res.json({ ok: true, poster_cache_url: existing.poster_cache_url, poster_cache_hash: posterHash, reused: true });
    }

    const uploaded = await uploadBase64ToSupabaseStorage({
      dataUrl: posterDataUrl,
      bucket: 'product-images',
      folder: `${coopId}/social/posters`,
    });
    if (!uploaded?.url) {
      return res.status(500).json({ error: 'पोस्टर क्यास सुरक्षित गर्न सकिएन।' });
    }

    await mutateSocialContributions(sb, (current) => {
      const idx = current.findIndex((i) => i.id === itemId && i.cooperative_id === coopId);
      if (idx === -1) return { result: null };
      const next = [...current];
      next[idx] = {
        ...current[idx],
        poster_cache_url: uploaded.url,
        poster_cache_hash: posterHash,
      };
      return { next, result: uploaded.url };
    });

    res.json({ ok: true, poster_cache_url: uploaded.url, poster_cache_hash: posterHash, reused: false });
  } catch (err) {
    console.error('[POST /coop/social-contributions/:id/poster-cache] Error:', err);
    res.status(500).json({ error: 'पोस्टर क्यास सुरक्षित गर्न सकिएन।' });
  }
});

coopDashboardRouter.patch('/social-contributions/:id', requireCooperativeAccess(), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const coopId = req.authUser!.cooperative_id!;
    const itemId = String(req.params.id || '').trim();
    const body = (req.body || {}) as Record<string, unknown>;

    const existingList = await listAllSocialContributions(sb);
    const existing = existingList.find((i) => i.id === itemId && i.cooperative_id === coopId);
    if (!existing) {
      return res.status(404).json({ error: 'योगदान विवरण फेला परेन।' });
    }

    const nextStatusIntent =
      body.status !== undefined
        ? body.status === 'draft'
          ? 'draft'
          : 'published'
        : existing.status === 'published'
        ? 'published'
        : 'draft';

    const validated = validateSocialContributionInput(
      { ...body, status: nextStatusIntent },
      {
        requireDeclaration: nextStatusIntent === 'published' && existing.status !== 'published',
        isUpdate: true,
      }
    );
    if (!validated.ok) {
      return res.status(400).json({ error: validated.error });
    }

    const mergedPhotos: string[] = Array.isArray(validated.data.photos)
      ? [...validated.data.photos]
      : [...existing.photos];
    const base64List = Array.isArray(body.photosBase64) ? body.photosBase64.slice(0, 3) : [];
    for (const rawDataUrl of base64List) {
      const str = String(rawDataUrl ?? '');
      if (!str.startsWith('data:image/')) continue;
      if (mergedPhotos.length >= 3) break;
      const uploaded = await uploadBase64ToSupabaseStorage({
        dataUrl: str,
        bucket: 'product-images',
        folder: `${coopId}/social`,
      });
      if (uploaded?.url) mergedPhotos.push(uploaded.url);
    }

    let nextBannerUrl: string | null | undefined = validated.data.poster_banner_url;
    const rawBannerDataUrl = String(body.posterBannerBase64 ?? '');
    if (rawBannerDataUrl.startsWith('data:image/')) {
      const uploadedBanner = await uploadBase64ToSupabaseStorage({
        dataUrl: rawBannerDataUrl,
        bucket: 'product-images',
        folder: `${coopId}/social/banners`,
      });
      if (uploadedBanner?.url) nextBannerUrl = uploadedBanner.url;
    }

    const updatedItem = await mutateSocialContributions(sb, (current) => {
      const idx = current.findIndex((i) => i.id === itemId && i.cooperative_id === coopId);
      if (idx === -1) return { result: null };
      const cur = current[idx];
      const now = new Date().toISOString();
      const targetStatus: 'published' | 'draft' | 'hidden_by_admin' =
        cur.status === 'hidden_by_admin'
          ? 'hidden_by_admin'
          : validated.data.status === 'draft'
          ? 'draft'
          : 'published';
      const nextItem = {
        ...cur,
        ...validated.data,
        photos: mergedPhotos.slice(0, 3),
        poster_banner_url: nextBannerUrl !== undefined ? nextBannerUrl : cur.poster_banner_url ?? null,
        poster_cache_url: null, // Invalidate cached poster PNG when content changes
        poster_cache_hash: null,
        status: targetStatus,
        is_self_declared: true as const,
        declared_at:
          targetStatus === 'published' && !cur.declared_at ? now : cur.declared_at,
        updated_at: now,
      };
      const next = [...current];
      next[idx] = nextItem;
      return { next, result: nextItem };
    });

    if (!updatedItem) {
      return res.status(404).json({ error: 'योगदान विवरण फेला परेन।' });
    }

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      cooperativeId: coopId,
      action: 'social_contribution_updated',
      entityType: 'social_contribution',
      entityId: itemId,
      metadata: {
        status: updatedItem.status,
        title: updatedItem.title,
      },
      ipAddress: req.ip,
    });

    res.json({ ok: true, item: updatedItem });
  } catch (err) {
    console.error('[PATCH /coop/social-contributions/:id] Error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'सामाजिक योगदान अद्यावधिक गर्न सकिएन।' });
  }
});

coopDashboardRouter.delete('/social-contributions/:id', requireCooperativeAccess(), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const coopId = req.authUser!.cooperative_id!;
    const itemId = String(req.params.id || '').trim();

    const deleted = await mutateSocialContributions(sb, (current) => {
      const idx = current.findIndex((i) => i.id === itemId && i.cooperative_id === coopId);
      if (idx === -1) return { result: false };
      const next = current.filter((i) => !(i.id === itemId && i.cooperative_id === coopId));
      return { next, result: true };
    });

    if (!deleted) {
      return res.status(404).json({ error: 'योगदान विवरण फेला परेन।' });
    }

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      cooperativeId: coopId,
      action: 'social_contribution_deleted',
      entityType: 'social_contribution',
      entityId: itemId,
      metadata: {},
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /coop/social-contributions/:id] Error:', err);
    res.status(500).json({ error: 'सामाजिक योगदान हटाउन सकिएन।' });
  }
});


