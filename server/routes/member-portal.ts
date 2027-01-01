import crypto from 'crypto';
import { Router } from 'express';
import { rateLimit, requireAuth, requireCooperativeAccess } from '../auth.ts';
import {
  consumeOtpRecord,
  issueOtp,
  isValidNepalMobile,
  normalizeNepalPhone,
  verifyOtpCode,
} from '../akash-sms.ts';
import { uploadBase64ToSupabaseStorage } from '../storage.ts';
import { getSupabaseAdminClient, parseJsonField, requireSupabaseAdmin } from '../supabase-admin.ts';
import { extractProductFromImageWithGemini, GeminiAssistantError, isGeminiConfigured } from '../gemini.ts';
import { isCoopLiveStatus } from '../../shared/organization-types.ts';
import { ensureEarlyAccessTrial } from '../services/early-access.ts';
import {
  buildMemberRecord,
  extractMemberSubmission,
  extractProducerMeta,
  getMemberInvite,
  listCoopMembers,
  listUserMemberLinks,
  memberInviteKey,
  mutateCoopMembers,
  normalizeCustomInviteSlug,
  resolveCoopIdByInviteCode,
  rotateMemberInvite,
  setCustomMemberInviteSlug,
  upsertUserMemberLink,
} from '../services/coop-members.ts';

export const memberPortalRouter = Router();
export const coopMemberPortalAdminRouter = Router();

function isSafeImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return url.startsWith('/') && !url.startsWith('//');
  }
}

async function isCoopSubActive(sb: ReturnType<typeof requireSupabaseAdmin>, coopId: string): Promise<{ active: boolean; maxProducts: number }> {
  const { data: sub } = await sb
    .from('subscriptions')
    .select('status, ends_at, subscription_plans (max_products)')
    .eq('cooperative_id', coopId)
    .in('status', ['trial', 'active'])
    .order('ends_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!sub) return { active: false, maxProducts: 15 };
  const planRel = Array.isArray(sub.subscription_plans) ? sub.subscription_plans[0] : sub.subscription_plans;
  const maxProducts = Number((planRel as { max_products?: number } | null)?.max_products || 15);
  const active = new Date(String(sub.ends_at)).getTime() > Date.now();
  return { active, maxProducts };
}

// ---------- PUBLIC INVITE PREVIEW (NO PRIVATE DATA) ----------
memberPortalRouter.get('/invite/:code', rateLimit('member_invite_preview', 30, 5 * 60 * 1000), async (req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) return res.status(503).json({ error: 'सेवा हाल उपलब्ध छैन।' });
    const resolved = await resolveCoopIdByInviteCode(sb, String(req.params.code || ''));
    if (!resolved) {
      return res.status(404).json({ error: 'यो आमन्त्रण लिङ्क अमान्य वा निष्क्रिय छ।' });
    }
    const { data: coop } = await sb
      .from('cooperatives')
      .select('id, slug, name_ne, name_en, cooperative_type, district, province, logo_url, status, stores (store_name_ne, store_name_en, logo_url)')
      .eq('id', resolved.cooperativeId)
      .is('deleted_at', null)
      .maybeSingle();
    if (!coop || !isCoopLiveStatus(String(coop.status || ''))) {
      return res.status(404).json({ error: 'सम्बन्धित सहकारी हाल सक्रिय छैन।' });
    }
    const store = (Array.isArray(coop.stores) ? coop.stores[0] : coop.stores) as Record<string, unknown> | null;
    res.json({
      cooperative: {
        id: coop.id,
        slug: coop.slug,
        name_ne: store?.store_name_ne || coop.name_ne,
        name_en: store?.store_name_en || coop.name_en,
        cooperative_type: coop.cooperative_type,
        district: coop.district,
        province: coop.province,
        logo_url: (store?.logo_url as string) || coop.logo_url || null,
      },
      requireJoinApproval: resolved.invite.require_join_approval,
      requireOtpVerification: resolved.invite.require_otp_verification,
    });
  } catch (err) {
    console.error('[GET /member-portal/invite/:code] Error:', err);
    res.status(500).json({ error: 'विवरण लोड गर्न सकिएन।' });
  }
});

// ---------- SEND OTP FOR MEMBER INVITE JOIN ----------
memberPortalRouter.post('/join/send-otp', requireAuth, rateLimit('member_join_otp', 6, 15 * 60 * 1000), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const code = String(req.body?.code || '').trim();
    const rawPhone = String(req.body?.phone || '').trim();
    const normalizedPhone = normalizeNepalPhone(rawPhone);

    const resolved = await resolveCoopIdByInviteCode(sb, code);
    if (!resolved) {
      return res.status(404).json({ error: 'यो आमन्त्रण लिङ्क अमान्य वा बन्द गरिएको छ।' });
    }
    if (!isValidNepalMobile(normalizedPhone)) {
      return res.status(400).json({ error: 'कृपया मान्य १०-अङ्कको नेपाली मोबाइल नम्बर (97/98...) प्रविष्ट गर्नुहोस्।' });
    }

    const authUser = req.authUser!;
    const accountPhoneNorm = authUser.phone ? normalizeNepalPhone(authUser.phone) : '';
    if (authUser.phone_verified_at && accountPhoneNorm && accountPhoneNorm === normalizedPhone) {
      return res.json({
        ok: true,
        alreadyVerified: true,
        smsSent: false,
        smsConfigured: true,
        expiresInSeconds: 0,
        cooldownSeconds: 0,
      });
    }

    const result = await issueOtp({
      phone: normalizedPhone,
      purpose: 'phone_change',
      ipAddress: req.ip,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 429).json({
        error: result.error || 'OTP पठाउन सकिएन। कृपया केही समयपछि पुनः प्रयास गर्नुहोस्।',
        cooldownSeconds: result.cooldownSeconds,
      });
    }
    res.json({
      ok: true,
      smsSent: result.smsSent,
      smsConfigured: result.smsConfigured,
      expiresInSeconds: result.expiresInSeconds,
      cooldownSeconds: result.cooldownSeconds ?? 90,
      ...(result.localOtpNotice ? { localOtpNotice: result.localOtpNotice } : {}),
    });
  } catch (err) {
    console.error('[POST /member-portal/join/send-otp] Error:', err);
    res.status(500).json({ error: 'OTP पठाउन सकिएन।' });
  }
});

// ---------- AUTHENTICATED MEMBER JOIN ----------
memberPortalRouter.post('/join', requireAuth, rateLimit('member_join', 10, 15 * 60 * 1000), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const code = String(req.body?.code || '').trim();
    const resolved = await resolveCoopIdByInviteCode(sb, code);
    if (!resolved) {
      return res.status(404).json({ error: 'यो आमन्त्रण लिङ्क अमान्य वा बन्द गरिएको छ।' });
    }
    const coopId = resolved.cooperativeId;
    const { data: coop } = await sb
      .from('cooperatives')
      .select('id, owner_user_id, district, name_ne, name_en, status')
      .eq('id', coopId)
      .is('deleted_at', null)
      .maybeSingle();
    if (!coop || !isCoopLiveStatus(String(coop.status || ''))) {
      return res.status(404).json({ error: 'सम्बन्धित सहकारी हाल सक्रिय छैन।' });
    }

    const nameNe = String(req.body?.nameNe || req.body?.fullName || user.full_name_ne || user.full_name || '').trim().slice(0, 120);
    const nameEn = String(req.body?.nameEn || user.full_name || nameNe).trim().slice(0, 120);
    const wardOrVillage = String(req.body?.wardOrVillage || '').trim().slice(0, 120);
    const bioNe = String(req.body?.bioNe || '').trim().slice(0, 220);
    const rawPhone = String(req.body?.phone || user.phone || '').trim().slice(0, 25);
    const normalizedPhone = normalizeNepalPhone(rawPhone);
    const otpCode = String(req.body?.otpCode || '').trim();

    if (!nameNe) {
      return res.status(400).json({ error: 'कृपया आफ्नो पूरा नाम प्रविष्ट गर्नुहोस्।' });
    }

    const userPhoneNorm = user.phone ? normalizeNepalPhone(user.phone) : '';
    const alreadyVerifiedMatch = Boolean(
      user.phone_verified_at && normalizedPhone && userPhoneNorm && normalizedPhone === userPhoneNorm
    );

    let verifiedAt: string | null = alreadyVerifiedMatch ? String(user.phone_verified_at) : null;
    if (resolved.invite.require_otp_verification && !alreadyVerifiedMatch) {
      if (!isValidNepalMobile(normalizedPhone)) {
        return res.status(400).json({ error: 'OTP प्रमाणीकरणको लागि मान्य नेपाली मोबाइल नम्बर आवश्यक छ।' });
      }
      if (!/^\d{6}$/.test(otpCode)) {
        return res.status(400).json({ error: 'कृपया ६-अङ्कको OTP कोड प्रविष्ट गर्नुहोस्।' });
      }
      const otpCheck = await verifyOtpCode({
        phone: normalizedPhone,
        purpose: 'phone_change',
        code: otpCode,
        consume: false,
      });
      if (!otpCheck.valid) {
        return res.status(400).json({ error: otpCheck.error || 'गलत वा म्याद सकिएको OTP कोड।' });
      }
      await consumeOtpRecord(otpCheck.otpRecordId);
      verifiedAt = new Date().toISOString();
      // Persist verification on user profile when not yet verified so future flows skip re-verification
      if (!user.phone_verified_at) {
        await sb
          .from('profiles')
          .update({
            phone_verified_at: verifiedAt,
            ...(user.phone ? {} : { phone: normalizedPhone }),
          })
          .eq('id', user.id);
      }
    }

    const phone = isValidNepalMobile(normalizedPhone) ? normalizedPhone : rawPhone;

    const now = new Date().toISOString();
    const nextAccountStatus: 'pending' | 'active' = resolved.invite.require_join_approval ? 'pending' : 'active';

    const joinOutcome = await mutateCoopMembers(sb, coopId, (members) => {
      const existingIdx = members.findIndex((m) => m.user_id && m.user_id === user.id);
      const existing = existingIdx >= 0 ? members[existingIdx] : null;
      if (existing && existing.account_status === 'active') {
        return { result: { alreadyMember: true, member: existing } };
      }
      if (existing) {
        const updated = {
          ...existing,
          name_ne: nameNe,
          name_en: nameEn,
          ward_or_village: wardOrVillage || existing.ward_or_village,
          phone: phone || existing.phone,
          bio_ne: bioNe || existing.bio_ne,
          account_status: nextAccountStatus,
          is_active: nextAccountStatus === 'active',
          phone_verified_at: verifiedAt || existing.phone_verified_at || null,
          updated_at: now,
        };
        members[existingIdx] = updated;
        return { next: members, result: { alreadyMember: false, member: updated } };
      }
      const created = buildMemberRecord(
        coopId,
        {
          nameNe,
          nameEn,
          wardOrVillage,
          district: coop.district,
          phone,
          bioNe,
          isActive: nextAccountStatus === 'active',
          user_id: user.id,
          account_status: nextAccountStatus,
          phone_verified_at: verifiedAt,
        },
        coop.district
      );
      members.push(created);
      return { next: members, result: { alreadyMember: false, member: created } };
    });

    const targetMember = joinOutcome.member;
    if (joinOutcome.alreadyMember) {
      await upsertUserMemberLink(sb, user.id, {
        cooperative_id: coopId,
        member_id: targetMember.id,
        status: 'active',
        joined_at: targetMember.created_at,
        updated_at: now,
      });
      return res.json({ ok: true, status: 'active', memberId: targetMember.id, alreadyMember: true });
    }

    await upsertUserMemberLink(sb, user.id, {
      cooperative_id: coopId,
      member_id: targetMember.id,
      status: nextAccountStatus,
      joined_at: targetMember.created_at,
      updated_at: now,
    });

    if (coop.owner_user_id) {
      await sb.from('notifications').insert({
        recipient_user_id: coop.owner_user_id,
        type: 'member_join_request',
        title_ne: nextAccountStatus === 'pending' ? `नयाँ सदस्य अनुरोध: ${nameNe}` : `नयाँ सदस्य जोडियो: ${nameNe}`,
        title_en: nextAccountStatus === 'pending' ? `New Member Request: ${nameEn}` : `New Member Joined: ${nameEn}`,
        body_ne:
          nextAccountStatus === 'pending'
            ? `${nameNe} ले आमन्त्रण लिङ्कमार्फत तपाईंको सहकारीमा उत्पादन अपलोड गर्न अनुरोध गर्नुभएको छ।`
            : `${nameNe} तपाईंको सहकारीमा स्व-अपलोड सदस्यको रूपमा जोडिनुभएको छ।`,
        body_en:
          nextAccountStatus === 'pending'
            ? `${nameEn} requested member self-upload access via your invite link.`
            : `${nameEn} joined your cooperative as a self-upload member.`,
        action_url: '/cooperative?tab=members',
      });
    }

    res.status(201).json({ ok: true, status: nextAccountStatus, memberId: targetMember.id });
  } catch (err) {
    console.error('[POST /member-portal/join] Error:', err);
    res.status(500).json({ error: 'सहकारीमा जोडिन सकिएन।' });
  }
});

// ---------- MEMBER SELF-UPLOAD PORTAL ----------
memberPortalRouter.get('/me', requireAuth, async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const links = await listUserMemberLinks(sb, user.id);
    if (links.length === 0) {
      return res.json({ memberships: [] });
    }

    const coopIds = Array.from(new Set(links.map((l) => l.cooperative_id)));
    const { data: coops } = await sb
      .from('cooperatives')
      .select('id, slug, name_ne, name_en, district, province, status, stores (store_name_ne, store_name_en, logo_url)')
      .in('id', coopIds)
      .is('deleted_at', null);

    const coopMap = new Map<string, Record<string, unknown>>();
    for (const c of coops || []) coopMap.set(String(c.id), c as Record<string, unknown>);

    const memberships = [];
    for (const link of links) {
      const coop = coopMap.get(link.cooperative_id);
      if (!coop) continue;
      const members = await listCoopMembers(sb, link.cooperative_id);
      const me = members.find((m) => m.id === link.member_id && m.user_id === user.id);
      if (!me) continue;
      const store = (Array.isArray(coop.stores) ? coop.stores[0] : coop.stores) as Record<string, unknown> | null;
      memberships.push({
        cooperativeId: link.cooperative_id,
        cooperativeSlug: String(coop.slug || ''),
        cooperativeNameNe: String(store?.store_name_ne || coop.name_ne || ''),
        cooperativeNameEn: String(store?.store_name_en || coop.name_en || ''),
        district: coop.district ? String(coop.district) : null,
        logoUrl: (store?.logo_url as string) || null,
        memberId: me.id,
        memberNameNe: me.name_ne,
        memberNameEn: me.name_en,
        status: me.account_status === 'active' && me.is_active ? 'active' : me.account_status || 'pending',
        storeUrl: `/store/${String(coop.slug || '')}?member=${encodeURIComponent(me.id)}`,
      });
    }

    res.json({ memberships });
  } catch (err) {
    console.error('[GET /member-portal/me] Error:', err);
    res.status(500).json({ error: 'सदस्य प्रोफाइल लोड गर्न सकिएन।' });
  }
});

memberPortalRouter.get('/categories', requireAuth, async (_req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const { data } = await sb
      .from('global_categories')
      .select('id, slug, name_ne, name_en')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });
    res.json({ categories: data || [] });
  } catch {
    res.json({ categories: [] });
  }
});

memberPortalRouter.post(
  '/ai-draft-from-image',
  requireAuth,
  rateLimit('member_ai_photo_draft', 8, 15 * 60 * 1000),
  async (req, res) => {
    try {
      if (!isGeminiConfigured()) {
        return res.status(503).json({ error: 'AI सेवा हाल उपलब्ध छैन। कृपया विवरण हातैले भर्नुहोस्।' });
      }
      const sb = requireSupabaseAdmin();
      const user = req.authUser!;
      const imageDataUrl = String(req.body?.imageBase64 || '').trim();
      const hint = String(req.body?.hint || '').trim().slice(0, 200);
      const language: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';
      if (!imageDataUrl.startsWith('data:image/')) {
        return res.status(400).json({ error: 'कृपया पहिले उत्पादनको तस्बिर छान्नुहोस्।' });
      }

      const links = await listUserMemberLinks(sb, user.id);
      const activeLink = links.find((l) => l.status === 'active');
      if (!activeLink) {
        return res.status(403).json({ error: 'सक्रिय सहकारी सदस्यता आवश्यक छ।' });
      }

      const [coopRes, catsRes] = await Promise.all([
        sb
          .from('cooperatives')
          .select('name_ne, name_en, district')
          .eq('id', activeLink.cooperative_id)
          .maybeSingle(),
        sb.from('global_categories').select('id, slug, name_ne, name_en').eq('is_active', true),
      ]);

      const globalCategories = (catsRes.data || []) as Array<{
        id: string;
        slug: string;
        name_ne: string;
        name_en: string;
      }>;
      const result = await extractProductFromImageWithGemini({
        imageDataUrl,
        language,
        cooperativeName: String(coopRes.data?.name_ne || coopRes.data?.name_en || ''),
        cooperativeDistrict: String(coopRes.data?.district || ''),
        hint: hint || undefined,
        globalCategories,
      });

      const d = result.data;
      const matchedCat = globalCategories.find((c) => c.slug === d.suggested_category_slug);
      res.json({
        draft: {
          nameNe: d.refined_name_ne || d.refined_name_en || '',
          nameEn: d.refined_name_en || d.refined_name_ne || '',
          unitLabelNe: d.unit_label_ne || d.unit_label_en || 'के.जी.',
          descriptionNe: d.short_description_ne || d.detailed_description_ne || '',
          globalCategoryId: matchedCat?.id || '',
          needsConfirmation: Array.isArray(d.needs_confirmation) ? d.needs_confirmation : [],
        },
        model: result.model,
      });
    } catch (err) {
      if (err instanceof GeminiAssistantError) {
        return res.status(err.httpStatus || 400).json({ error: err.message });
      }
      console.error('[POST /member-portal/ai-draft-from-image] Error:', err);
      res.status(500).json({ error: 'तस्बिरबाट विवरण तयार गर्न सकिएन। कृपया हातैले भर्नुहोस्।' });
    }
  }
);

memberPortalRouter.get('/products', requireAuth, async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const links = await listUserMemberLinks(sb, user.id);
    const activeLinks = links.filter((l) => l.status === 'active');
    if (activeLinks.length === 0) {
      return res.json({ products: [] });
    }

    const filterCoopId = String(req.query.cooperativeId || '').trim();
    const scopedLinks = filterCoopId ? activeLinks.filter((l) => l.cooperative_id === filterCoopId) : activeLinks;
    if (scopedLinks.length === 0) {
      return res.json({ products: [] });
    }

    const coopIds = scopedLinks.map((l) => l.cooperative_id);
    const myMemberByCoop = new Map<string, string>();
    for (const l of scopedLinks) myMemberByCoop.set(l.cooperative_id, l.member_id);

    const { data: rows } = await sb
      .from('products')
      .select(
        'id, cooperative_id, slug, sku, name_ne, name_en, description_ne, description_en, price_npr, discount_price_npr, unit_label_ne, unit_label_en, stock_quantity, global_category_id, status, ai_details_json, created_at, updated_at, product_images (image_url, is_primary), global_categories (name_ne, name_en)'
      )
      .in('cooperative_id', coopIds)
      .is('deleted_at', null)
      .neq('status', 'archived')
      .order('created_at', { ascending: false });

    const mine = (rows || [])
      .filter((p) => {
        const meta = extractProducerMeta(p.ai_details_json);
        return meta.type === 'member' && meta.member_id === myMemberByCoop.get(String(p.cooperative_id));
      })
      .map((p) => {
        const imgs = (p.product_images as Array<{ image_url: string; is_primary?: boolean }>) || [];
        const cat = (Array.isArray(p.global_categories) ? p.global_categories[0] : p.global_categories) as Record<string, unknown> | null;
        const submission = extractMemberSubmission(p.ai_details_json);
        return {
          id: p.id,
          cooperative_id: p.cooperative_id,
          slug: p.slug,
          sku: p.sku,
          name_ne: p.name_ne,
          name_en: p.name_en,
          description_ne: p.description_ne,
          description_en: p.description_en,
          price_npr: p.price_npr,
          discount_price_npr: p.discount_price_npr,
          unit_label_ne: p.unit_label_ne,
          unit_label_en: p.unit_label_en,
          stock_quantity: p.stock_quantity,
          global_category_id: p.global_category_id,
          status: p.status,
          submission_status: p.status === 'published' ? 'approved' : submission?.status || 'pending_approval',
          rejection_reason: submission?.rejection_reason || null,
          submitted_at: submission?.submitted_at || p.created_at,
          image_url: imgs.find((i) => i.is_primary)?.image_url || imgs[0]?.image_url || null,
          category_name_ne: cat?.name_ne ?? null,
          category_name_en: cat?.name_en ?? null,
        };
      });

    res.json({ products: mine });
  } catch (err) {
    console.error('[GET /member-portal/products] Error:', err);
    res.status(500).json({ error: 'उत्पादन सूची लोड गर्न सकिएन।' });
  }
});

memberPortalRouter.post('/products', requireAuth, rateLimit('member_upload_product', 20, 15 * 60 * 1000), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const b = req.body || {};
    const coopId = String(b.cooperativeId || '').trim();
    if (!coopId) return res.status(400).json({ error: 'कृपया सहकारी छान्नुहोस्।' });

    // Strict ownership verification: must be active linked member of this cooperative
    const members = await listCoopMembers(sb, coopId);
    const me = members.find((m) => m.user_id === user.id && m.account_status === 'active' && m.is_active);
    if (!me) {
      return res.status(403).json({ error: 'तपाईंलाई यस सहकारीमा उत्पादन अपलोड गर्ने अनुमति छैन।' });
    }

    const { data: coop } = await sb
      .from('cooperatives')
      .select('id, owner_user_id, district, name_ne, name_en, status')
      .eq('id', coopId)
      .is('deleted_at', null)
      .maybeSingle();
    if (!coop || !isCoopLiveStatus(String(coop.status || ''))) {
      return res.status(403).json({ error: 'सम्बन्धित सहकारी हाल सक्रिय छैन।' });
    }

    const nameNe = String(b.nameNe || '').trim().slice(0, 140);
    const nameEn = String(b.nameEn || nameNe).trim().slice(0, 140);
    const priceNpr = Number(b.priceNpr);
    const rawStock = b.stockQuantity !== undefined && b.stockQuantity !== '' ? Number(b.stockQuantity) : 0;

    if (!nameNe) return res.status(400).json({ error: 'उत्पादनको नाम आवश्यक छ।' });
    if (!Number.isFinite(priceNpr) || priceNpr <= 0 || priceNpr > 10_000_000) {
      return res.status(400).json({ error: 'मान्य मूल्य प्रविष्ट गर्नुहोस्।' });
    }
    if (!Number.isFinite(rawStock) || rawStock < 0 || rawStock > 1_000_000) {
      return res.status(400).json({ error: 'अमान्य स्टक परिमाण।' });
    }
    const hasDiscount = b.discountPriceNpr !== undefined && b.discountPriceNpr !== null && b.discountPriceNpr !== '';
    const discountPriceNpr = hasDiscount ? Number(b.discountPriceNpr) : null;
    if (discountPriceNpr !== null && (!Number.isFinite(discountPriceNpr) || discountPriceNpr <= 0 || discountPriceNpr >= priceNpr)) {
      return res.status(400).json({ error: 'छुट मूल्य वास्तविक मूल्यभन्दा कम हुनुपर्छ।' });
    }

    // Respect cooperative's plan product limit
    const { maxProducts } = await isCoopSubActive(sb, coopId);
    const { count: currentCount } = await sb
      .from('products')
      .select('*', { count: 'exact', head: true })
      .eq('cooperative_id', coopId)
      .is('deleted_at', null)
      .neq('status', 'archived');
    if ((currentCount || 0) >= maxProducts) {
      return res.status(403).json({ error: 'सहकारीको अधिकतम उत्पादन सीमा पूरा भएको छ। कृपया सहकारी एडमिनसँग सम्पर्क गर्नुहोस्।' });
    }

    let imageUrl: string | null = null;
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
        return res.status(400).json({ error: err instanceof Error ? err.message : 'फोटो अपलोड असफल भयो।' });
      }
    }

    const slugBase =
      nameEn
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'member-product';
    const slug = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;
    const sku = `MEM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const stockQty = Math.max(0, Math.floor(rawStock));
    const nowIso = new Date().toISOString();

    const aiDetails = {
      producer_meta: { type: 'member', member_id: me.id },
      member_submission: {
        status: 'pending_approval',
        submitted_by_user_id: user.id,
        submitted_at: nowIso,
        reviewed_at: null,
        reviewed_by: null,
        rejection_reason: null,
      },
    };

    const { data: prod, error: prodErr } = await sb
      .from('products')
      .insert({
        cooperative_id: coopId,
        global_category_id: b.globalCategoryId || null,
        slug,
        sku,
        name_ne: nameNe,
        name_en: nameEn,
        description_ne: String(b.descriptionNe || '').trim().slice(0, 1500),
        description_en: String(b.descriptionEn || b.descriptionNe || '').trim().slice(0, 1500),
        ai_details_json: aiDetails,
        seo_keywords_json: [],
        ai_assisted: false,
        price_npr: priceNpr,
        discount_price_npr: discountPriceNpr,
        unit_label_ne: String(b.unitLabelNe || 'के.जी.').trim().slice(0, 40),
        unit_label_en: String(b.unitLabelEn || 'kg').trim().slice(0, 40),
        stock_quantity: stockQty,
        low_stock_threshold: 5,
        availability_status: stockQty > 0 ? 'in_stock' : 'out_of_stock',
        origin_district: me.district || coop.district || null,
        producer_name: me.name_ne || me.name_en,
        listing_type: 'product',
        min_order_qty: 1,
        b2b_enabled: true,
        is_featured: false,
        status: 'draft', // STRICT: member submissions ALWAYS start as draft pending cooperative approval
      })
      .select('id, slug')
      .single();

    if (prodErr || !prod) {
      console.error('[POST /member-portal/products] Insert error:', prodErr?.message);
      return res.status(400).json({ error: 'उत्पादन पठाउन सकिएन।' });
    }

    if (imageUrl && isSafeImageUrl(imageUrl)) {
      await sb.from('product_images').insert({
        product_id: prod.id,
        cooperative_id: coopId,
        image_url: imageUrl,
        is_primary: true,
        sort_order: 0,
      });
    }

    if (coop.owner_user_id) {
      await sb.from('notifications').insert({
        recipient_user_id: coop.owner_user_id,
        type: 'member_product_submitted',
        title_ne: `नयाँ सदस्य उत्पादन स्वीकृति प्रतीक्षामा: ${nameNe}`,
        title_en: `Member Product Pending Approval: ${nameEn}`,
        body_ne: `${me.name_ne} ले "${nameNe}" (रु. ${priceNpr}) अनुमोदनका लागि पठाउनुभएको छ।`,
        body_en: `${me.name_en} submitted "${nameEn}" (NPR ${priceNpr}) for approval.`,
        action_url: '/cooperative?tab=members',
      });
    }

    res.status(201).json({ ok: true, id: prod.id, slug: prod.slug, status: 'pending_approval' });
  } catch (err) {
    console.error('[POST /member-portal/products] Error:', err);
    res.status(500).json({ error: 'उत्पादन पठाउन सकिएन।' });
  }
});

memberPortalRouter.patch('/products/:id', requireAuth, rateLimit('member_edit_product', 30, 15 * 60 * 1000), async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const productId = String(req.params.id);
    const b = req.body || {};

    const { data: prod } = await sb
      .from('products')
      .select('id, cooperative_id, status, price_npr, stock_quantity, ai_details_json')
      .eq('id', productId)
      .is('deleted_at', null)
      .maybeSingle();
    if (!prod) return res.status(404).json({ error: 'उत्पादन फेला परेन।' });

    const members = await listCoopMembers(sb, String(prod.cooperative_id));
    const me = members.find((m) => m.user_id === user.id && m.account_status === 'active' && m.is_active);
    const meta = extractProducerMeta(prod.ai_details_json);
    if (!me || meta.type !== 'member' || meta.member_id !== me.id) {
      return res.status(403).json({ error: 'तपाईंले केवल आफ्नै उत्पादन मात्र सम्पादन गर्न सक्नुहुन्छ।' });
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (b.nameNe !== undefined) {
      const v = String(b.nameNe).trim().slice(0, 140);
      if (!v) return res.status(400).json({ error: 'उत्पादनको नाम खाली हुन सक्दैन।' });
      updates.name_ne = v;
      if (b.nameEn === undefined) updates.name_en = v;
    }
    if (b.nameEn !== undefined) updates.name_en = String(b.nameEn).trim().slice(0, 140);
    if (b.descriptionNe !== undefined) updates.description_ne = String(b.descriptionNe).trim().slice(0, 1500);
    if (b.unitLabelNe !== undefined) updates.unit_label_ne = String(b.unitLabelNe).trim().slice(0, 40);
    if (b.globalCategoryId !== undefined) updates.global_category_id = b.globalCategoryId || null;

    const nextPrice = b.priceNpr !== undefined ? Number(b.priceNpr) : Number(prod.price_npr);
    if (b.priceNpr !== undefined) {
      if (!Number.isFinite(nextPrice) || nextPrice <= 0 || nextPrice > 10_000_000) {
        return res.status(400).json({ error: 'मान्य मूल्य प्रविष्ट गर्नुहोस्।' });
      }
      updates.price_npr = nextPrice;
    }
    if (b.discountPriceNpr !== undefined) {
      const hasDisc = b.discountPriceNpr !== null && b.discountPriceNpr !== '';
      const disc = hasDisc ? Number(b.discountPriceNpr) : null;
      if (disc !== null && (!Number.isFinite(disc) || disc <= 0 || disc >= nextPrice)) {
        return res.status(400).json({ error: 'छुट मूल्य वास्तविक मूल्यभन्दा कम हुनुपर्छ।' });
      }
      updates.discount_price_npr = disc;
    }
    if (b.stockQuantity !== undefined) {
      const st = Number(b.stockQuantity);
      if (!Number.isFinite(st) || st < 0 || st > 1_000_000) {
        return res.status(400).json({ error: 'अमान्य स्टक परिमाण।' });
      }
      const stockQty = Math.floor(st);
      updates.stock_quantity = stockQty;
      updates.availability_status = stockQty > 0 ? 'in_stock' : 'out_of_stock';
    }

    // If product is not yet published, keep it draft and send back for approval
    if (prod.status !== 'published') {
      const curAi = (parseJsonField(prod.ai_details_json, {}) || {}) as Record<string, unknown>;
      updates.status = 'draft';
      updates.ai_details_json = {
        ...curAi,
        producer_meta: { type: 'member', member_id: me.id },
        member_submission: {
          status: 'pending_approval',
          submitted_by_user_id: user.id,
          submitted_at: new Date().toISOString(),
          reviewed_at: null,
          reviewed_by: null,
          rejection_reason: null,
        },
      };
    }

    if (b.imageBase64 && String(b.imageBase64).startsWith('data:')) {
      try {
        const uploaded = await uploadBase64ToSupabaseStorage({
          dataUrl: String(b.imageBase64),
          bucket: 'product-images',
          folder: String(prod.cooperative_id),
        });
        if (isSafeImageUrl(uploaded.url)) {
          await sb.from('product_images').delete().eq('product_id', productId);
          await sb.from('product_images').insert({
            product_id: productId,
            cooperative_id: prod.cooperative_id,
            image_url: uploaded.url,
            is_primary: true,
            sort_order: 0,
          });
        }
      } catch (err) {
        return res.status(400).json({ error: err instanceof Error ? err.message : 'फोटो अपलोड असफल।' });
      }
    }

    await sb.from('products').update(updates).eq('id', productId).eq('cooperative_id', prod.cooperative_id);
    res.json({ ok: true, status: prod.status === 'published' ? 'published' : 'pending_approval' });
  } catch (err) {
    console.error('[PATCH /member-portal/products/:id] Error:', err);
    res.status(500).json({ error: 'उत्पादन अद्यावधिक गर्न सकिएन।' });
  }
});

memberPortalRouter.delete('/products/:id', requireAuth, async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const productId = String(req.params.id);

    const { data: prod } = await sb
      .from('products')
      .select('id, cooperative_id, status, ai_details_json')
      .eq('id', productId)
      .is('deleted_at', null)
      .maybeSingle();
    if (!prod) return res.status(404).json({ error: 'उत्पादन फेला परेन।' });

    const members = await listCoopMembers(sb, String(prod.cooperative_id));
    const me = members.find((m) => m.user_id === user.id && m.account_status === 'active' && m.is_active);
    const meta = extractProducerMeta(prod.ai_details_json);
    if (!me || meta.type !== 'member' || meta.member_id !== me.id) {
      return res.status(403).json({ error: 'यो उत्पादन हटाउने अनुमति छैन।' });
    }
    if (prod.status === 'published') {
      return res.status(400).json({ error: 'प्रकाशित भइसकेको उत्पादन हटाउन सहकारी एडमिनसँग सम्पर्क गर्नुहोस्।' });
    }

    await sb
      .from('products')
      .update({ status: 'archived', deleted_at: new Date().toISOString() })
      .eq('id', productId)
      .eq('cooperative_id', prod.cooperative_id);

    res.json({ ok: true });
  } catch (err) {
    console.error('[DELETE /member-portal/products/:id] Error:', err);
    res.status(500).json({ error: 'उत्पादन हटाउन सकिएन।' });
  }
});

// =========================================================================
// COOPERATIVE ADMIN ROUTES (mounted at /api/coop-dashboard)
// =========================================================================
coopMemberPortalAdminRouter.get('/members/invite', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  let [invite, coopRes] = await Promise.all([
    getMemberInvite(sb, coopId),
    sb.from('cooperatives').select('slug').eq('id', coopId).maybeSingle(),
  ]);
  if (!invite) {
    invite = await rotateMemberInvite(sb, coopId, {
      enabled: true,
      requireJoinApproval: true,
      requireOtpVerification: true,
    });
  }
  const suggestedSlug = normalizeCustomInviteSlug(String(coopRes.data?.slug || ''));
  res.json({
    enabled: invite.enabled,
    isCustom: Boolean(invite.is_custom),
    requireJoinApproval: invite.require_join_approval,
    requireOtpVerification: invite.require_otp_verification,
    code: invite.code,
    invitePath: `/member-join/${invite.code}`,
    suggestedSlug: suggestedSlug.length >= 4 && suggestedSlug.length <= 40 ? suggestedSlug : '',
  });
});

coopMemberPortalAdminRouter.post('/members/invite/rotate', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const [invite, coopRes] = await Promise.all([
    rotateMemberInvite(sb, coopId),
    sb.from('cooperatives').select('slug').eq('id', coopId).maybeSingle(),
  ]);
  const suggestedSlug = normalizeCustomInviteSlug(String(coopRes.data?.slug || ''));
  res.json({
    enabled: invite.enabled,
    isCustom: Boolean(invite.is_custom),
    requireJoinApproval: invite.require_join_approval,
    requireOtpVerification: invite.require_otp_verification,
    code: invite.code,
    invitePath: `/member-join/${invite.code}`,
    suggestedSlug: suggestedSlug.length >= 4 && suggestedSlug.length <= 40 ? suggestedSlug : '',
  });
});

coopMemberPortalAdminRouter.post('/members/invite/custom', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const result = await setCustomMemberInviteSlug(sb, coopId, String(req.body?.slug || ''));
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  const coopRes = await sb.from('cooperatives').select('slug').eq('id', coopId).maybeSingle();
  const suggestedSlug = normalizeCustomInviteSlug(String(coopRes.data?.slug || ''));
  const invite = result.invite;
  res.json({
    enabled: invite.enabled,
    isCustom: Boolean(invite.is_custom),
    requireJoinApproval: invite.require_join_approval,
    requireOtpVerification: invite.require_otp_verification,
    code: invite.code,
    invitePath: `/member-join/${invite.code}`,
    suggestedSlug: suggestedSlug.length >= 4 && suggestedSlug.length <= 40 ? suggestedSlug : '',
  });
});

coopMemberPortalAdminRouter.patch('/members/invite', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  let invite = await getMemberInvite(sb, coopId);
  if (!invite) {
    invite = await rotateMemberInvite(sb, coopId);
  }
  if (invite.is_custom && req.body?.requireJoinApproval === false) {
    return res.status(400).json({
      error: 'सजिलो/कस्टम लिङ्क प्रयोग गर्दा सुरक्षाका लागि एडमिन स्वीकृति अनिवार्य हुन्छ। पहिले रन्डम लिङ्कमा फर्कनुहोस्।',
    });
  }
  const next = {
    ...invite,
    enabled: req.body?.enabled !== undefined ? Boolean(req.body.enabled) : invite.enabled,
    require_join_approval: invite.is_custom
      ? true
      : req.body?.requireJoinApproval !== undefined
      ? Boolean(req.body.requireJoinApproval)
      : invite.require_join_approval,
    require_otp_verification:
      req.body?.requireOtpVerification !== undefined
        ? Boolean(req.body.requireOtpVerification)
        : invite.require_otp_verification,
    updated_at: new Date().toISOString(),
  };
  await sb.from('platform_settings').upsert(
    { key: memberInviteKey(coopId), value_json: next, updated_at: next.updated_at },
    { onConflict: 'key' }
  );
  const coopRes = await sb.from('cooperatives').select('slug').eq('id', coopId).maybeSingle();
  const suggestedSlug = normalizeCustomInviteSlug(String(coopRes.data?.slug || ''));
  res.json({
    enabled: next.enabled,
    isCustom: Boolean(next.is_custom),
    requireJoinApproval: next.require_join_approval,
    requireOtpVerification: next.require_otp_verification,
    code: next.code,
    invitePath: `/member-join/${next.code}`,
    suggestedSlug: suggestedSlug.length >= 4 && suggestedSlug.length <= 40 ? suggestedSlug : '',
  });
});

coopMemberPortalAdminRouter.post('/members/:id/approve-access', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const memberId = String(req.params.id);
  const now = new Date().toISOString();
  const approved = await mutateCoopMembers(sb, coopId, (members) => {
    const idx = members.findIndex((m) => m.id === memberId);
    if (idx < 0) return { result: null };
    const nextMember = { ...members[idx], account_status: 'active' as const, is_active: true, updated_at: now };
    members[idx] = nextMember;
    return { next: members, result: nextMember };
  });
  if (!approved) return res.status(404).json({ error: 'सदस्य फेला परेन।' });

  const userId = approved.user_id;
  if (userId) {
    await upsertUserMemberLink(sb, userId, {
      cooperative_id: coopId,
      member_id: memberId,
      status: 'active',
      joined_at: approved.created_at,
      updated_at: now,
    });
    await sb.from('notifications').insert({
      recipient_user_id: userId,
      type: 'member_access_approved',
      title_ne: 'सदस्य स्व-अपलोड अनुमति स्वीकृत भयो',
      title_en: 'Member Self-Upload Access Approved',
      body_ne: 'अब तपाईं सिधै सदस्य पोर्टलबाट आफ्नो उत्पादन अपलोड गर्न सक्नुहुन्छ।',
      body_en: 'You can now upload your products directly from the Member Portal.',
      action_url: '/member-portal',
    });
  }

  res.json({ ok: true, member: approved });
});

coopMemberPortalAdminRouter.post('/members/:id/reject-access', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const memberId = String(req.params.id);
  const now = new Date().toISOString();
  const rejected = await mutateCoopMembers(sb, coopId, (members) => {
    const idx = members.findIndex((m) => m.id === memberId);
    if (idx < 0) return { result: null };
    const nextMember = { ...members[idx], account_status: 'rejected' as const, is_active: false, updated_at: now };
    members[idx] = nextMember;
    return { next: members, result: nextMember };
  });
  if (!rejected) return res.status(404).json({ error: 'सदस्य फेला परेन।' });

  const userId = rejected.user_id;
  if (userId) {
    await upsertUserMemberLink(sb, userId, {
      cooperative_id: coopId,
      member_id: memberId,
      status: 'rejected',
      joined_at: rejected.created_at,
      updated_at: now,
    });
  }
  res.json({ ok: true, member: rejected });
});

coopMemberPortalAdminRouter.get('/member-submissions', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const [members, prodRes] = await Promise.all([
    listCoopMembers(sb, coopId),
    sb
      .from('products')
      .select(
        'id, slug, name_ne, name_en, price_npr, discount_price_npr, unit_label_ne, unit_label_en, stock_quantity, status, ai_details_json, created_at, product_images (image_url, is_primary), global_categories (name_ne, name_en)'
      )
      .eq('cooperative_id', coopId)
      .is('deleted_at', null)
      .neq('status', 'archived')
      .order('updated_at', { ascending: false }),
  ]);

  const memberMap = new Map(members.map((m) => [m.id, m]));
  const submissions = (prodRes.data || [])
    .map((p) => {
      const sub = extractMemberSubmission(p.ai_details_json);
      if (!sub) return null;
      const meta = extractProducerMeta(p.ai_details_json);
      const mem = meta.member_id ? memberMap.get(meta.member_id) : undefined;
      const imgs = (p.product_images as Array<{ image_url: string; is_primary?: boolean }>) || [];
      const cat = (Array.isArray(p.global_categories) ? p.global_categories[0] : p.global_categories) as Record<string, unknown> | null;
      return {
        id: p.id,
        slug: p.slug,
        name_ne: p.name_ne,
        name_en: p.name_en,
        price_npr: p.price_npr,
        discount_price_npr: p.discount_price_npr,
        unit_label_ne: p.unit_label_ne,
        unit_label_en: p.unit_label_en,
        stock_quantity: p.stock_quantity,
        product_status: p.status,
        submission_status: p.status === 'published' ? 'approved' : sub.status,
        rejection_reason: sub.rejection_reason,
        submitted_at: sub.submitted_at || p.created_at,
        member_id: meta.member_id,
        member_name_ne: mem?.name_ne || 'सदस्य',
        member_name_en: mem?.name_en || 'Member',
        image_url: imgs.find((i) => i.is_primary)?.image_url || imgs[0]?.image_url || null,
        category_name_ne: cat?.name_ne ?? null,
      };
    })
    .filter(Boolean);

  res.json({ submissions });
});

coopMemberPortalAdminRouter.post('/member-submissions/:productId/approve', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const productId = String(req.params.productId);

  const { data: coop } = await sb.from('cooperatives').select('id, status').eq('id', coopId).maybeSingle();
  if (!coop || !isCoopLiveStatus(String(coop.status || ''))) {
    return res.status(403).json({ error: 'खाता मोबाइल प्रमाणित / सक्रिय नभएसम्म उत्पादन प्रकाशित गर्न सकिँदैन।' });
  }
  let { active } = await isCoopSubActive(sb, coopId);
  if (!active && coop.status === 'pending_review') {
    await ensureEarlyAccessTrial(sb, coopId);
    ({ active } = await isCoopSubActive(sb, coopId));
  }
  if (!active) {
    return res.status(403).json({ error: 'उत्पादन प्रकाशित गर्न सक्रिय सदस्यता योजना आवश्यक छ।' });
  }

  const { data: prod } = await sb
    .from('products')
    .select('id, name_ne, name_en, ai_details_json')
    .eq('id', productId)
    .eq('cooperative_id', coopId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!prod) return res.status(404).json({ error: 'उत्पादन फेला परेन।' });

  const curAi = (parseJsonField(prod.ai_details_json, {}) || {}) as Record<string, unknown>;
  const existingSub = extractMemberSubmission(prod.ai_details_json);
  const nowIso = new Date().toISOString();

  await sb
    .from('products')
    .update({
      status: 'published',
      updated_at: nowIso,
      ai_details_json: {
        ...curAi,
        member_submission: {
          ...(existingSub || {}),
          status: 'approved',
          reviewed_at: nowIso,
          reviewed_by: req.authUser?.id || null,
          rejection_reason: null,
        },
      },
    })
    .eq('id', productId)
    .eq('cooperative_id', coopId);

  if (existingSub?.submitted_by_user_id) {
    await sb.from('notifications').insert({
      recipient_user_id: existingSub.submitted_by_user_id,
      type: 'member_product_approved',
      title_ne: `तपाईंको उत्पादन प्रकाशित भयो: ${prod.name_ne}`,
      title_en: `Your Product Is Live: ${prod.name_en}`,
      body_ne: `सहकारीले "${prod.name_ne}" स्वीकृत गरी अनलाइन पसलमा प्रकाशित गरिदिएको छ।`,
      body_en: `Your cooperative approved and published "${prod.name_en}".`,
      action_url: '/member-portal',
    });
  }

  res.json({ ok: true, status: 'published' });
});

coopMemberPortalAdminRouter.post('/member-submissions/:productId/reject', requireCooperativeAccess('manage_products'), async (req, res) => {
  const coopId = req.cooperativeId!;
  const sb = requireSupabaseAdmin();
  const productId = String(req.params.productId);
  const reason = String(req.body?.reason || '').trim().slice(0, 300);

  const { data: prod } = await sb
    .from('products')
    .select('id, name_ne, name_en, ai_details_json')
    .eq('id', productId)
    .eq('cooperative_id', coopId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!prod) return res.status(404).json({ error: 'उत्पादन फेला परेन।' });

  const curAi = (parseJsonField(prod.ai_details_json, {}) || {}) as Record<string, unknown>;
  const existingSub = extractMemberSubmission(prod.ai_details_json);
  const nowIso = new Date().toISOString();

  await sb
    .from('products')
    .update({
      status: 'draft',
      updated_at: nowIso,
      ai_details_json: {
        ...curAi,
        member_submission: {
          ...(existingSub || {}),
          status: 'rejected',
          reviewed_at: nowIso,
          reviewed_by: req.authUser?.id || null,
          rejection_reason: reason || 'कृपया विवरण र फोटो जाँचेर पुनः पठाउनुहोस्।',
        },
      },
    })
    .eq('id', productId)
    .eq('cooperative_id', coopId);

  if (existingSub?.submitted_by_user_id) {
    await sb.from('notifications').insert({
      recipient_user_id: existingSub.submitted_by_user_id,
      type: 'member_product_rejected',
      title_ne: `सुधार आवश्यक: ${prod.name_ne}`,
      title_en: `Revision Requested: ${prod.name_en}`,
      body_ne: reason || `सहकारीले "${prod.name_ne}" मा सुधार गरेर पुनः पठाउन अनुरोध गरेको छ।`,
      body_en: reason || `Your cooperative requested edits to "${prod.name_en}" before publishing.`,
      action_url: '/member-portal',
    });
  }

  res.json({ ok: true, status: 'rejected' });
});
