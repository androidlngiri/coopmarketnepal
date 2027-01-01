import crypto from 'crypto';
import { Router } from 'express';
import { requireSuperAdmin, writeAuditLog } from '../auth.ts';
import { isAkashSmsConfigured, sendAkashSms } from '../akash-sms.ts';
import {
  GeminiAssistantError,
  draftSupportReplyWithGemini,
  generateAdminOpsDigestWithGemini,
  generateNepaliOutreachEmailWithGemini,
  getGeminiModel,
  isGeminiConfigured,
  reviewCooperativeApplicationWithGemini,
} from '../gemini.ts';
import { isEmailConfigured } from '../services/email.ts';
import { updateCooperativeStoreSlug } from '../services/store-slugs.ts';
import {
  computeSocialImpactSummary,
  enrichWithCooperativeInfo,
  listAllSocialContributions,
  mutateSocialContributions,
} from '../services/social-contributions.ts';
import {
  parseJsonField,
  requireSupabaseAdmin,
  verifySupabaseConnection,
  verifySupabaseUserPassword,
} from '../supabase-admin.ts';
import { resolveDocumentAccessUrl } from '../storage.ts';
import {
  createVerifiedBackupSnapshot,
  executeSafeCleanup,
  previewCleanupTargets,
  restoreFromBackup,
  runMaintenanceScan,
  type CleanupMode,
  type TargetRef,
} from '../services/maintenance.ts';
import { scoreSmartMatch } from '../../shared/smart-search.ts';
import { getSuperAdminInsights, parseInsightsDays } from '../services/insights.ts';

export const adminRouter = Router();

adminRouter.use(requireSuperAdmin);

adminRouter.get('/overview', async (_req, res) => {
  const sb = requireSupabaseAdmin();

  const [metricsRes, auditsRes] = await Promise.all([
    sb.rpc('get_admin_overview_metrics'),
    sb
      .from('audit_logs')
      .select('*, profiles:actor_user_id (full_name)')
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const metrics = (metricsRes.data || {}) as Record<string, unknown>;
  const recentAudits = (auditsRes.data || []).map((al: Record<string, unknown>) => {
    const prof = (Array.isArray(al.profiles) ? al.profiles[0] : al.profiles) as { full_name?: string } | null;
    const { profiles: _p, ...rest } = al;
    return {
      ...rest,
      actor_name: prof?.full_name ?? null,
    };
  });

  res.json({
    coopCounts: metrics.coopCounts || {},
    subCounts: metrics.subCounts || {},
    marketplaceStats: metrics.marketplaceStats || {},
    mrrNpr: Number(metrics.mrrNpr || 0),
    recentAudits,
    smsConfigured: isAkashSmsConfigured(),
  });
});

// Cooperatives Administration
adminRouter.get('/cooperatives', async (_req, res) => {
  const sb = requireSupabaseAdmin();

  const { data: coops } = await sb
    .from('cooperatives')
    .select(
      `*,
       profiles:owner_user_id (full_name, email, phone),
       stores (store_name_ne, store_name_en, is_published),
       subscriptions (id, status, ends_at, created_at, subscription_plans (id, name_ne, name_en)),
       cooperative_documents (*),
       cooperative_status_history (*)`
    )
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  const enriched = await Promise.all(
    (coops || []).map(async (c: Record<string, unknown>) => {
      const owner = (Array.isArray(c.profiles) ? c.profiles[0] : c.profiles) as Record<string, unknown> | null;
      const store = (Array.isArray(c.stores) ? c.stores[0] : c.stores) as Record<string, unknown> | null;
      const subs = ((c.subscriptions as Array<Record<string, unknown>>) || []).sort(
        (a, b) => new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime()
      );
      const latestSub = subs[0];
      const latestPlan = latestSub
        ? ((Array.isArray(latestSub.subscription_plans)
            ? latestSub.subscription_plans[0]
            : latestSub.subscription_plans) as Record<string, unknown> | null)
        : null;

      const rawDocs = (c.cooperative_documents as Array<Record<string, unknown>>) || [];
      const documents = await Promise.all(
        rawDocs.map(async (d) => ({
          ...d,
          file_url: await resolveDocumentAccessUrl(String(d.file_url || '')),
        }))
      );
      const history = ((c.cooperative_status_history as Array<Record<string, unknown>>) || []).sort(
        (a, b) => new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime()
      );

      const {
        profiles: _p,
        stores: _st,
        subscriptions: _su,
        cooperative_documents: _cd,
        cooperative_status_history: _ch,
        ...rest
      } = c;

      return {
        ...rest,
        owner_name: owner?.full_name ?? null,
        owner_email: owner?.email ?? null,
        owner_phone: owner?.phone ?? null,
        store_name_ne: store?.store_name_ne ?? null,
        store_name_en: store?.store_name_en ?? null,
        is_published: store?.is_published ?? false,
        subscription_id: latestSub?.id ?? null,
        subscription_status: latestSub?.status ?? null,
        subscription_ends_at: latestSub?.ends_at ?? null,
        plan_id: latestPlan?.id ?? null,
        plan_name_ne: latestPlan?.name_ne ?? null,
        plan_name_en: latestPlan?.name_en ?? null,
        documents,
        history,
      };
    })
  );

  enriched.sort((a: Record<string, unknown>, b: Record<string, unknown>) => {
    const aPend = a.status === 'pending_review' ? 0 : 1;
    const bPend = b.status === 'pending_review' ? 0 : 1;
    return aPend - bPend;
  });

  res.json({ cooperatives: enriched });
});

adminRouter.post('/cooperatives/:id/decision', async (req, res) => {
  const { status, reason, planId, trialDays } = req.body || {};
  const allowed = ['approved', 'rejected', 'suspended', 'inactive'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: 'अमान्य स्थिति।' });
  }

  const sb = requireSupabaseAdmin();

  if (status === 'approved') {
    const { data: targetCoop } = await sb
      .from('cooperatives')
      .select('province, district, municipality, authorized_rep_name')
      .eq('id', req.params.id)
      .maybeSingle();

    if (!targetCoop) {
      return res.status(404).json({ error: 'संस्था फेला परेन।' });
    }
    if (
      !String(targetCoop.province || '').trim() ||
      !String(targetCoop.district || '').trim() ||
      !String(targetCoop.municipality || '').trim() ||
      !String(targetCoop.authorized_rep_name || '').trim()
    ) {
      return res.status(400).json({
        error:
          'संस्था स्वीकृत गर्नुअघि संस्थाले ड्यासबोर्डबाट संस्थाको वर्ग, प्रदेश, जिल्ला, पालिका र सम्पर्क व्यक्तिको विवरण पूरा गरेको हुनुपर्छ।',
      });
    }
  }

  const { data, error } = await sb.rpc('approve_or_reject_cooperative', {
    p_cooperative_id: req.params.id,
    p_decision: status,
    p_reason: reason || null,
    p_plan_id: planId || null,
    p_duration_days: Number(trialDays || 0),
    p_actor_user_id: req.authUser!.id,
  });

  if (error) {
    return res.status(error.message.includes('फेला परेन') ? 404 : 400).json({ error: error.message });
  }

  const coopInfo = (data || {}) as { contact_phone?: string; name_ne?: string; name_en?: string };
  const cleanCoopEn = String(coopInfo.name_en || coopInfo.name_ne || 'Cooperative').trim();
  const cleanCoopNe = String(coopInfo.name_ne || coopInfo.name_en || 'सहकारी').trim();

  await sb.from('notifications').insert({
    cooperative_id: req.params.id,
    type: `cooperative_${status}`,
    title_ne: status === 'approved' ? 'बधाई छ! सहकारी स्वीकृत भयो' : 'सहकारी खाता स्थिति अद्यावधिक',
    title_en: status === 'approved' ? 'Congratulations! Cooperative Approved' : 'Cooperative Status Updated',
    body_ne:
      status === 'approved'
        ? `तपाईंको सहकारी "${cleanCoopNe}" स्वीकृत भएको छ। अब उत्पादन र पसल प्रकाशित गर्न सक्नुहुन्छ।`
        : `तपाईंको सहकारी स्थिति "${status}" मा अद्यावधिक गरिएको छ।${reason ? ` कारण: ${reason}` : ''}`,
    body_en:
      status === 'approved'
        ? `"${cleanCoopEn}" is approved! You can now publish your store and products.`
        : `Your cooperative status was updated to "${status}".${reason ? ` Reason: ${reason}` : ''}`,
    action_url: '/cooperative?tab=overview',
  });

  if (coopInfo.contact_phone) {
    await sendAkashSms({
      to: coopInfo.contact_phone,
      text:
        status === 'approved'
          ? `Congrats! ${cleanCoopEn} is approved & live on Sahakari Bazar Nepal.`
          : `Sahakari Bazar Nepal: ${cleanCoopEn} status updated to ${status}.`,
      purpose: 'cooperative_decision',
      cooperativeId: req.params.id,
    });
  }

  res.json({ ok: true });
});

adminRouter.patch('/cooperatives/:id/featured', async (req, res) => {
  const sb = requireSupabaseAdmin();
  await sb.from('cooperatives').update({ is_featured: Boolean(req.body?.isFeatured) }).eq('id', req.params.id);
  res.json({ ok: true });
});

adminRouter.patch('/cooperatives/:id/slug', async (req, res) => {
  const sb = requireSupabaseAdmin();
  const result = await updateCooperativeStoreSlug(sb, req.params.id, req.body?.slug);
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  await writeAuditLog({
    actorUserId: req.authUser!.id,
    cooperativeId: req.params.id,
    action: 'cooperative_slug_updated',
    entityType: 'cooperative',
    entityId: req.params.id,
    metadata: { oldSlug: result.oldSlug, newSlug: result.newSlug, redirected: result.redirected },
  });
  res.json({ ok: true, oldSlug: result.oldSlug, slug: result.newSlug, redirected: result.redirected });
});

adminRouter.post('/cooperatives/:id/ai-review', async (req, res) => {
  const language: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';
  if (!isGeminiConfigured()) {
    return res.status(503).json({
      error: language === 'ne' ? 'AI सेवा कन्फिगर गरिएको छैन।' : 'Gemini API is not configured.',
    });
  }
  const sb = requireSupabaseAdmin();
  const { data: coop } = await sb
    .from('cooperatives')
    .select('*, cooperative_documents (document_type, file_name, verified_status)')
    .eq('id', req.params.id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!coop) {
    return res.status(404).json({ error: 'सहकारी फेला परेन।' });
  }

  try {
    const result = await reviewCooperativeApplicationWithGemini({
      language,
      applicationData: {
        name_ne: coop.name_ne,
        name_en: coop.name_en,
        registration_number: coop.registration_number,
        registration_authority: coop.registration_authority,
        registration_date_ad: coop.registration_date_ad,
        registration_date_bs: coop.registration_date_bs,
        cooperative_type: coop.cooperative_type,
        pan_vat_number: coop.pan_vat_number,
        province: coop.province,
        district: coop.district,
        municipality: coop.municipality,
        ward_number: coop.ward_number,
        tole_address: coop.tole_address,
        contact_phone: coop.contact_phone,
        contact_email: coop.contact_email,
        authorized_rep_name: coop.authorized_rep_name,
        authorized_rep_designation: coop.authorized_rep_designation,
        status: coop.status,
        otp_verified: Boolean(coop.otp_verified_at),
        documents: coop.cooperative_documents || [],
      },
    });
    res.json(result);
  } catch (err) {
    if (err instanceof GeminiAssistantError) {
      return res.status(err.httpStatus).json({ error: err.message, code: err.code });
    }
    res.status(502).json({ error: 'AI आवेदन समीक्षा असफल भयो।' });
  }
});

adminRouter.post('/cooperatives/:id/assign-subscription', async (req, res) => {
  const { planId, billingCycle, extendDays } = req.body || {};
  const sb = requireSupabaseAdmin();
  const { error } = await sb.rpc('assign_coop_subscription', {
    p_cooperative_id: req.params.id,
    p_plan_id: planId,
    p_billing_cycle: billingCycle || 'monthly',
    p_duration_days: Number(extendDays || 0),
    p_actor_user_id: req.authUser!.id,
  });
  if (error) {
    return res.status(404).json({ error: error.message });
  }
  res.json({ ok: true });
});

// Subscription Plans & Payments
adminRouter.get('/plans', async (_req, res) => {
  const sb = requireSupabaseAdmin();
  const [plansRes, paysRes] = await Promise.all([
    sb.from('subscription_plans').select('*').order('sort_order', { ascending: true }),
    sb
      .from('subscription_payments')
      .select('*, cooperatives (name_ne, name_en), subscription_plans (name_ne, name_en)')
      .order('created_at', { ascending: false }),
  ]);

  const payments = (paysRes.data || []).map((sp: Record<string, unknown>) => {
    const coop = (Array.isArray(sp.cooperatives) ? sp.cooperatives[0] : sp.cooperatives) as Record<string, unknown> | null;
    const plan = (Array.isArray(sp.subscription_plans)
      ? sp.subscription_plans[0]
      : sp.subscription_plans) as Record<string, unknown> | null;
    const { cooperatives: _c, subscription_plans: _pl, ...rest } = sp;
    return {
      ...rest,
      cooperative_name_ne: coop?.name_ne ?? null,
      cooperative_name_en: coop?.name_en ?? null,
      plan_name_ne: plan?.name_ne ?? null,
      plan_name_en: plan?.name_en ?? null,
    };
  });

  res.json({ plans: plansRes.data || [], payments });
});

adminRouter.post('/plans', async (req, res) => {
  const b = req.body || {};
  const code = String(b.code || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const nameNe = String(b.nameNe || '').trim();
  const nameEn = String(b.nameEn || '').trim();
  if (!code || !nameNe || !nameEn) {
    return res.status(400).json({ error: 'योजना कोड र नेपाली/अंग्रेजी नाम आवश्यक छ।' });
  }
  const monthlyPrice = Number(b.monthlyPriceNpr ?? 0);
  const annualPrice = Number(b.annualPriceNpr ?? 0);
  const discountPercent = Number(b.discountPercent ?? 0);
  const trialDays = Number(b.trialDays ?? 0);
  const maxProducts = Number(b.maxProducts ?? 25);
  const maxStaff = Number(b.maxStaff ?? 3);
  const maxStorageMb = Number(b.maxStorageMb ?? 500);
  const sortOrder = Number(b.sortOrder ?? 10);
  if (
    !Number.isFinite(monthlyPrice) || monthlyPrice < 0 ||
    !Number.isFinite(annualPrice) || annualPrice < 0 ||
    !Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100 ||
    !Number.isFinite(trialDays) || trialDays < 0 ||
    !Number.isFinite(maxProducts) || maxProducts < 1 ||
    !Number.isFinite(maxStaff) || maxStaff < 1 ||
    !Number.isFinite(maxStorageMb) || maxStorageMb < 50 ||
    !Number.isFinite(sortOrder)
  ) {
    return res.status(400).json({
      error: 'योजनाको मूल्य (≥0), छुट (0–100%), उत्पादन/कर्मचारी (≥1) र स्टोरेज (≥50 MB) मान्य संख्या हुनुपर्छ।',
    });
  }
  const sb = requireSupabaseAdmin();
  const { data, error } = await sb
    .from('subscription_plans')
    .insert({
      code,
      name_ne: nameNe,
      name_en: nameEn,
      description_ne: String(b.descriptionNe || '').trim(),
      description_en: String(b.descriptionEn || '').trim(),
      monthly_price_npr: monthlyPrice,
      annual_price_npr: annualPrice,
      discount_percent: discountPercent,
      trial_days: Math.floor(trialDays),
      max_products: Math.floor(maxProducts),
      max_staff: Math.floor(maxStaff),
      max_storage_mb: Math.floor(maxStorageMb),
      features_json: b.features || {},
      is_active: b.isActive !== false,
      sort_order: Math.floor(sortOrder),
    })
    .select('*')
    .single();

  if (error) {
    console.error('[admin/plans POST] error:', error.message);
    if (error.code === '23505') {
      return res.status(409).json({ error: 'यो योजना कोड पहिले नै प्रयोग भइसकेको छ।' });
    }
    return res.status(400).json({ error: error.message || 'योजना सुरक्षित गर्न सकिएन।' });
  }

  await writeAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: 'super_admin',
    action: 'subscription_plan_created',
    entityType: 'subscription_plan',
    entityId: String(data.id),
    metadata: { code, name_en: nameEn, monthly_price_npr: monthlyPrice },
  });

  res.status(201).json({ id: data.id, plan: data });
});

adminRouter.patch('/plans/:id', async (req, res) => {
  const planId = String(req.params.id || '').trim();
  if (!planId) return res.status(400).json({ error: 'योजना ID आवश्यक छ।' });

  const sb = requireSupabaseAdmin();
  const { data: existing } = await sb
    .from('subscription_plans')
    .select('*')
    .eq('id', planId)
    .maybeSingle();

  if (!existing) {
    return res.status(404).json({ error: 'सदस्यता योजना फेला परेन।' });
  }

  const b = req.body || {};
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (b.nameNe !== undefined) {
    const v = String(b.nameNe).trim();
    if (!v) return res.status(400).json({ error: 'नेपाली नाम खाली हुन सक्दैन।' });
    updates.name_ne = v;
  }
  if (b.nameEn !== undefined) {
    const v = String(b.nameEn).trim();
    if (!v) return res.status(400).json({ error: 'अंग्रेजी नाम खाली हुन सक्दैन।' });
    updates.name_en = v;
  }
  if (b.descriptionNe !== undefined) updates.description_ne = String(b.descriptionNe).trim();
  if (b.descriptionEn !== undefined) updates.description_en = String(b.descriptionEn).trim();
  if (b.isActive !== undefined) updates.is_active = Boolean(b.isActive);

  if (b.monthlyPriceNpr !== undefined) {
    const n = Number(b.monthlyPriceNpr);
    if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: 'मासिक मूल्य ० वा सोभन्दा बढी हुनुपर्छ।' });
    updates.monthly_price_npr = n;
  }
  if (b.annualPriceNpr !== undefined) {
    const n = Number(b.annualPriceNpr);
    if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: 'वार्षिक मूल्य ० वा सोभन्दा बढी हुनुपर्छ।' });
    updates.annual_price_npr = n;
  }
  if (b.discountPercent !== undefined) {
    const n = Number(b.discountPercent);
    if (!Number.isFinite(n) || n < 0 || n > 100) return res.status(400).json({ error: 'छुट प्रतिशत ० देखि १०० भित्र हुनुपर्छ।' });
    updates.discount_percent = n;
  }
  if (b.trialDays !== undefined) {
    const n = Number(b.trialDays);
    if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: 'परीक्षण दिन ० वा सोभन्दा बढी हुनुपर्छ।' });
    updates.trial_days = Math.floor(n);
  }
  if (b.maxProducts !== undefined) {
    const n = Number(b.maxProducts);
    if (!Number.isFinite(n) || n < 1) return res.status(400).json({ error: 'अधिकतम उत्पादन कम्तीमा १ हुनुपर्छ।' });
    updates.max_products = Math.floor(n);
  }
  if (b.maxStaff !== undefined) {
    const n = Number(b.maxStaff);
    if (!Number.isFinite(n) || n < 1) return res.status(400).json({ error: 'अधिकतम कर्मचारी कम्तीमा १ हुनुपर्छ।' });
    updates.max_staff = Math.floor(n);
  }
  if (b.maxStorageMb !== undefined) {
    const n = Number(b.maxStorageMb);
    if (!Number.isFinite(n) || n < 50) return res.status(400).json({ error: 'स्टोरेज सीमा कम्तीमा 50 MB हुनुपर्छ।' });
    updates.max_storage_mb = Math.floor(n);
  }
  if (b.sortOrder !== undefined) {
    const n = Number(b.sortOrder);
    if (!Number.isFinite(n)) return res.status(400).json({ error: 'क्रम संख्या मान्य हुनुपर्छ।' });
    updates.sort_order = Math.floor(n);
  }
  if (b.features !== undefined && typeof b.features === 'object' && b.features !== null) {
    updates.features_json = b.features;
  }

  const { data: updated, error } = await sb
    .from('subscription_plans')
    .update(updates)
    .eq('id', planId)
    .select('*')
    .single();

  if (error) {
    console.error('[admin/plans PATCH] error:', error.message);
    return res.status(400).json({ error: error.message || 'योजना अद्यावधिक गर्न सकिएन।' });
  }

  await writeAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: 'super_admin',
    action: 'subscription_plan_updated',
    entityType: 'subscription_plan',
    entityId: planId,
    metadata: updates,
  });

  res.json({ ok: true, plan: updated });
});

adminRouter.delete('/plans/:id', async (req, res) => {
  const planId = String(req.params.id || '').trim();
  if (!planId) return res.status(400).json({ error: 'योजना ID आवश्यक छ।' });

  const sb = requireSupabaseAdmin();
  const [{ data: existing }, subCountRes, payCountRes] = await Promise.all([
    sb.from('subscription_plans').select('id, code, name_en').eq('id', planId).maybeSingle(),
    sb.from('subscriptions').select('id', { count: 'exact', head: true }).eq('plan_id', planId),
    sb.from('subscription_payments').select('id', { count: 'exact', head: true }).eq('plan_id', planId),
  ]);

  if (!existing) {
    return res.status(404).json({ error: 'सदस्यता योजना फेला परेन।' });
  }

  const inUseCount = (subCountRes.count || 0) + (payCountRes.count || 0);
  if (inUseCount > 0) {
    return res.status(409).json({
      error: `यो योजना ${inUseCount} वटा सदस्यता वा भुक्तानी रेकर्डमा प्रयोग भएको छ। हटाउनुको सट्टा यसलाई "निष्क्रिय" (Inactive) बनाउनुहोस्।`,
    });
  }

  const { error } = await sb.from('subscription_plans').delete().eq('id', planId);
  if (error) {
    console.error('[admin/plans DELETE] error:', error.message);
    return res.status(400).json({ error: error.message || 'योजना हटाउन सकिएन।' });
  }

  await writeAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: 'super_admin',
    action: 'subscription_plan_deleted',
    entityType: 'subscription_plan',
    entityId: planId,
    metadata: { code: existing.code, name_en: existing.name_en },
  });

  res.json({ ok: true });
});

adminRouter.post('/subscription-payments/:id/verify', async (req, res) => {
  const { decision } = req.body || {};
  if (decision !== 'verified' && decision !== 'rejected') {
    return res.status(400).json({ error: 'अमान्य निर्णय (verified वा rejected आवश्यक छ)।' });
  }

  const sb = requireSupabaseAdmin();
  const { data: existingPay } = await sb
    .from('subscription_payments')
    .select('id, status')
    .eq('id', req.params.id)
    .maybeSingle();

  if (!existingPay) {
    return res.status(404).json({ error: 'भुक्तानी रेकर्ड फेला परेन।' });
  }
  if (existingPay.status !== 'pending') {
    return res.status(409).json({ error: `यो भुक्तानी पहिले नै "${existingPay.status}" भइसकेको छ।` });
  }

  const { error } = await sb.rpc('verify_subscription_payment', {
    p_payment_id: req.params.id,
    p_decision: decision,
    p_actor_user_id: req.authUser!.id,
  });
  if (error) {
    console.error('[verify_subscription_payment] RPC error:', error.message);
    return res.status(error.message.includes('फेला परेन') ? 404 : 409).json({
      error: /[\u0900-\u097F]/.test(error.message || '') ? error.message : 'भुक्तानी प्रमाणीकरण असफल भयो।',
    });
  }
  res.json({ ok: true });
});

// Platform Settings, Global Categories & Read-Only Product Monitoring
adminRouter.get('/marketplace-controls', async (_req, res) => {
  const sb = requireSupabaseAdmin();
  const [catsRes, prodsRes, brandRes] = await Promise.all([
    sb.from('global_categories').select('*').order('sort_order', { ascending: true }),
    sb
      .from('products')
      .select('*, cooperatives (name_ne, name_en, slug), global_categories (name_ne, name_en), product_images (image_url, is_primary)')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(200),
    sb.from('platform_settings').select('value_json').eq('key', 'branding').maybeSingle(),
  ]);

  const products = (prodsRes.data || []).map((p: Record<string, unknown>) => {
    const coop = (Array.isArray(p.cooperatives) ? p.cooperatives[0] : p.cooperatives) as Record<string, unknown> | null;
    const cat = (Array.isArray(p.global_categories) ? p.global_categories[0] : p.global_categories) as Record<string, unknown> | null;
    const imgs = (p.product_images as Array<{ image_url: string; is_primary?: boolean }>) || [];
    const { cooperatives: _c, global_categories: _gc, product_images: _pi, ...rest } = p;
    return {
      ...rest,
      ai_details_json: parseJsonField(p.ai_details_json, {}),
      seo_keywords_json: parseJsonField(p.seo_keywords_json, []),
      cooperative_name_ne: coop?.name_ne ?? null,
      cooperative_name_en: coop?.name_en ?? null,
      cooperative_slug: coop?.slug ?? null,
      category_name_ne: cat?.name_ne ?? null,
      category_name_en: cat?.name_en ?? null,
      image_url: imgs.find((i) => i.is_primary)?.image_url || imgs[0]?.image_url || null,
    };
  });

  res.json({
    categories: catsRes.data || [],
    products,
    branding: brandRes.data ? parseJsonField(brandRes.data.value_json, {}) : {},
  });
});

adminRouter.post('/categories', async (req, res) => {
  const { nameNe, nameEn, slug, descriptionNe, descriptionEn } = req.body || {};
  if (!nameNe || !nameEn) return res.status(400).json({ error: 'नेपाली र अंग्रेजी नाम आवश्यक छ।' });
  const sb = requireSupabaseAdmin();
  const safeSlug =
    slug ||
    String(nameEn)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const { data, error } = await sb
    .from('global_categories')
    .insert({
      slug: `${safeSlug}-${Math.random().toString(16).slice(2, 6)}`,
      name_ne: nameNe,
      name_en: nameEn,
      description_ne: descriptionNe || '',
      description_en: descriptionEn || '',
    })
    .select('id')
    .single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({ id: data.id });
});

adminRouter.patch('/categories/:id/toggle', async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: existing } = await sb
    .from('global_categories')
    .select('id, is_active')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!existing) return res.status(404).json({ error: 'वर्ग फेला परेन।' });
  const { error } = await sb
    .from('global_categories')
    .update({ is_active: !existing.is_active })
    .eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ ok: true, is_active: !existing.is_active });
});

adminRouter.get('/ai-usage', async (_req, res) => {
  const sb = requireSupabaseAdmin();
  const [statsRes, recentRes] = await Promise.all([
    sb.rpc('get_platform_ai_usage_stats'),
    sb
      .from('ai_product_generations')
      .select(
        'id, cooperative_id, mode, product_name_input, language, generation_date_ktm, model, status, counts_toward_quota, error_message, prompt_tokens, output_tokens, created_at, cooperatives (name_ne, name_en)'
      )
      .order('created_at', { ascending: false })
      .limit(40),
  ]);

  if (statsRes.error) {
    return res.status(500).json({ error: statsRes.error.message });
  }

  const recentGenerations = (recentRes.data || []).map((row: Record<string, unknown>) => {
    const coop = (Array.isArray(row.cooperatives) ? row.cooperatives[0] : row.cooperatives) as Record<
      string,
      unknown
    > | null;
    const { cooperatives: _c, ...rest } = row;
    return {
      ...rest,
      cooperative_name_ne: coop?.name_ne ?? null,
      cooperative_name_en: coop?.name_en ?? null,
    };
  });

  res.json({
    stats: statsRes.data || {},
    recentGenerations,
    geminiConfigured: isGeminiConfigured(),
    model: getGeminiModel(),
  });
});

adminRouter.all('/products*', (_req, res) => {
  return res.status(403).json({
    error: 'व्यक्तिगत उत्पादन व्यवस्थापन सम्बन्धित सहकारी पसलबाट मात्र गर्न मिल्छ (Super Admin has read-only product monitoring).',
  });
});

adminRouter.put('/settings/branding', async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { error } = await sb.from('platform_settings').upsert(
    {
      key: 'branding',
      value_json: req.body || {},
      updated_by: req.authUser!.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );
  if (error) return res.status(400).json({ error: error.message });
  res.json({ ok: true });
});

// Users, Support, Audit, Login & SMS Logs
adminRouter.get('/users', async (_req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: users } = await sb
    .from('profiles')
    .select('id, full_name, full_name_ne, email, phone, role, is_active, last_login_at, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  res.json({ users: users || [] });
});

adminRouter.patch('/users/:id/toggle-active', async (req, res) => {
  if (req.params.id === req.authUser!.id) {
    return res.status(400).json({ error: 'आफ्नै खाता निष्क्रिय गर्न मिल्दैन।' });
  }
  const sb = requireSupabaseAdmin();
  const { data: u } = await sb.from('profiles').select('is_active').eq('id', req.params.id).maybeSingle();
  if (!u) return res.status(404).json({ error: 'प्रयोगकर्ता फेला परेन।' });
  await sb.from('profiles').update({ is_active: !u.is_active }).eq('id', req.params.id);
  res.json({ ok: true });
});

adminRouter.get('/logs', async (_req, res) => {
  const sb = requireSupabaseAdmin();
  const [auditRes, loginRes, smsRes, ticketsRes] = await Promise.all([
    sb
      .from('audit_logs')
      .select('*, profiles:actor_user_id (full_name)')
      .order('created_at', { ascending: false })
      .limit(80),
    sb.from('login_activities').select('*').order('created_at', { ascending: false }).limit(60),
    sb.from('sms_logs').select('*').order('created_at', { ascending: false }).limit(60),
    sb
      .from('support_tickets')
      .select('*, cooperatives (name_ne, name_en), support_messages (*)')
      .order('updated_at', { ascending: false }),
  ]);

  const auditLogs = (auditRes.data || []).map((al: Record<string, unknown>) => {
    const prof = (Array.isArray(al.profiles) ? al.profiles[0] : al.profiles) as { full_name?: string } | null;
    const { profiles: _p, ...rest } = al;
    return { ...rest, actor_name: prof?.full_name ?? null };
  });

  const tickets = (ticketsRes.data || []).map((t: Record<string, unknown>) => {
    const coop = (Array.isArray(t.cooperatives) ? t.cooperatives[0] : t.cooperatives) as Record<string, unknown> | null;
    const msgs = ((t.support_messages as Array<Record<string, unknown>>) || []).sort(
      (a, b) => new Date(String(a.created_at)).getTime() - new Date(String(b.created_at)).getTime()
    );
    const { cooperatives: _c, support_messages: _sm, ...rest } = t;
    return {
      ...rest,
      cooperative_name_ne: coop?.name_ne ?? null,
      cooperative_name_en: coop?.name_en ?? null,
      messages: msgs,
    };
  });

  res.json({
    auditLogs,
    loginActivities: loginRes.data || [],
    smsLogs: smsRes.data || [],
    tickets,
    smsConfigured: isAkashSmsConfigured(),
  });
});

adminRouter.post('/tickets/:id/reply', async (req, res) => {
  const { message, status } = req.body || {};
  if (!message) return res.status(400).json({ error: 'सन्देश आवश्यक छ।' });
  const sb = requireSupabaseAdmin();

  await sb.from('support_messages').insert({
    ticket_id: req.params.id,
    sender_user_id: req.authUser!.id,
    sender_role: 'super_admin',
    message,
  });
  const { data: ticketRow } = await sb
    .from('support_tickets')
    .update({ status: status || 'in_progress', updated_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .select('cooperative_id, subject')
    .maybeSingle();

  if (ticketRow?.cooperative_id) {
    await sb.from('notifications').insert({
      cooperative_id: ticketRow.cooperative_id,
      type: 'support_reply',
      title_ne: 'सहायता टिकटमा सुपर एडमिनको जवाफ',
      title_en: 'New Reply on Support Ticket',
      body_ne: `विषय "${String(ticketRow.subject || '')}" मा जवाफ आएको छ।`,
      body_en: `Super Admin replied to "${String(ticketRow.subject || '')}".`,
      action_url: '/cooperative?tab=support',
    });
  }

  res.json({ ok: true });
});

adminRouter.post('/tickets/:id/ai-draft-reply', async (req, res) => {
  const sb = requireSupabaseAdmin();
  const lang: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';

  const { data: ticket, error: ticketErr } = await sb
    .from('support_tickets')
    .select('id, subject, status, cooperatives (name_ne, name_en), support_messages (sender_role, message, created_at)')
    .eq('id', req.params.id)
    .maybeSingle();

  if (ticketErr) return res.status(500).json({ error: ticketErr.message });
  if (!ticket) return res.status(404).json({ error: 'सहायता टिकट फेला परेन।' });

  const coop = (Array.isArray(ticket.cooperatives) ? ticket.cooperatives[0] : ticket.cooperatives) as {
    name_ne?: string;
    name_en?: string;
  } | null;
  const coopName = (lang === 'en' ? coop?.name_en || coop?.name_ne : coop?.name_ne || coop?.name_en) || '';
  const sortedMsgs = ((ticket.support_messages as Array<Record<string, unknown>>) || [])
    .sort((a, b) => new Date(String(a.created_at)).getTime() - new Date(String(b.created_at)).getTime())
    .slice(-12);

  const messagesSummary = sortedMsgs
    .map((m) => `${String(m.sender_role || 'user')}: ${String(m.message || '').trim()}`)
    .filter(Boolean)
    .join('\n');

  if (isGeminiConfigured()) {
    try {
      const draft = await draftSupportReplyWithGemini({
        subject: String(ticket.subject || ''),
        cooperativeName: coopName,
        messagesSummary,
        language: lang,
      });
      if (draft.reply) {
        return res.json({ ...draft, aiGenerated: true });
      }
    } catch {
      // Fall back gracefully to a safe polite response template
    }
  }

  const subjectLabel = String(ticket.subject || '').trim().slice(0, 80);
  const fallbackReply =
    lang === 'en'
      ? `Thank you for contacting Sahakari Bazar Nepal regarding "${subjectLabel}". Our team has received your ticket and is reviewing the details. Please reply here if you have any additional information to share.`
      : `सहकारी बजार नेपालमा "${subjectLabel}" विषयमा सम्पर्क गर्नुभएकोमा धन्यवाद। तपाईंको अनुरोध हाम्रो टिमले समीक्षा गरिरहेको छ। थप विवरण वा कागजात भए कृपया यही टिकटमा जवाफ दिनुहोला।`;

  return res.json({
    reply: fallbackReply,
    suggestedStatus: 'in_progress' as const,
    model: 'template-fallback',
    aiGenerated: false,
  });
});

adminRouter.get('/integrations-status', async (_req, res) => {
  const supabase = await verifySupabaseConnection();
  res.json({
    supabase,
    akashSms: {
      configured: isAkashSmsConfigured(),
      endpoint:
        process.env.AAKASH_SMS_ENDPOINT ||
        process.env.AKASH_SMS_API_URL ||
        'https://sms.aakashsms.com/sms/v3/send',
    },
    gemini: {
      configured: isGeminiConfigured(),
      model: getGeminiModel(),
    },
    email: {
      configured: isEmailConfigured(),
    },
  });
});

adminRouter.post('/test-sms', async (req, res) => {
  const { phone, message } = req.body || {};
  if (!phone) return res.status(400).json({ error: 'परीक्षण मोबाइल नम्बर आवश्यक छ।' });
  const result = await sendAkashSms({
    to: String(phone),
    text: String(message || 'Sahakari Bazar Nepal: Akash SMS connection test successful.'),
    purpose: 'admin_test_sms',
  });
  res.status(result.sent ? 200 : 400).json(result);
});

// System Data Cleanup & Maintenance Module (Super Admin only + Password Re-Auth for mutations)
adminRouter.get('/maintenance/scan', async (_req, res) => {
  try {
    const report = await runMaintenanceScan();
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Maintenance scan failed' });
  }
});

adminRouter.post('/maintenance/preview', async (req, res) => {
  try {
    const targets = Array.isArray(req.body?.targets) ? (req.body.targets as TargetRef[]) : [];
    const mode: CleanupMode = req.body?.mode === 'permanent_delete' ? 'permanent_delete' : 'soft_archive';
    if (targets.length === 0) {
      return res.status(400).json({ error: 'कम्तीमा १ रेकर्ड छान्नुहोस्।' });
    }
    if (targets.length > 500) {
      return res.status(400).json({ error: 'एक पटकमा अधिकतम ५०० रेकर्ड मात्र पूर्वावलोकन गर्न मिल्छ।' });
    }
    const preview = await previewCleanupTargets(targets, mode);
    res.json(preview);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Cleanup preview failed' });
  }
});

adminRouter.get('/maintenance/backups', async (_req, res) => {
  const sb = requireSupabaseAdmin();
  const { data, error } = await sb
    .from('cleanup_backups')
    .select(
      'id, backup_label, category, mode, table_counts_json, record_count, checksum_sha256, created_by, restored_at, restored_by, restore_notes, created_at, profiles:created_by (full_name)'
    )
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) return res.status(500).json({ error: error.message });

  const backups = (data || []).map((row: Record<string, unknown>) => {
    const prof = (Array.isArray(row.profiles) ? row.profiles[0] : row.profiles) as { full_name?: string } | null;
    const { profiles: _p, ...rest } = row;
    return {
      ...rest,
      created_by_name: prof?.full_name ?? null,
    };
  });

  res.json({ backups });
});

adminRouter.post('/maintenance/backup', async (req, res) => {
  try {
    const targets = Array.isArray(req.body?.targets) ? (req.body.targets as TargetRef[]) : [];
    const category = String(req.body?.category || 'manual_backup').slice(0, 64);
    const backupLabel =
      String(req.body?.backupLabel || '').trim() || `Manual Snapshot (${category}) — ${new Date().toISOString().slice(0, 16)}`;

    if (targets.length === 0) {
      return res.status(400).json({ error: 'ब्याकअप गर्न कम्तीमा १ रेकर्ड छान्नुहोस्।' });
    }
    if (targets.length > 500) {
      return res.status(400).json({ error: 'एक पटकमा अधिकतम ५०० रेकर्ड ब्याकअप गर्न मिल्छ।' });
    }

    const backup = await createVerifiedBackupSnapshot({
      targets,
      category,
      mode: 'manual_backup',
      backupLabel,
      adminUserId: req.authUser!.id,
    });

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: 'super_admin',
      action: 'maintenance_backup_created',
      entityType: 'cleanup_backup',
      entityId: String(backup.id),
      metadata: { category, recordCount: backup.record_count },
      ipAddress: req.ip,
    });

    res.status(201).json({ backup });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Backup failed' });
  }
});

adminRouter.get('/maintenance/backups/:id/download', async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data, error } = await sb
    .from('cleanup_backups')
    .select('*')
    .eq('id', req.params.id)
    .maybeSingle();

  if (error || !data) {
    return res.status(404).json({ error: 'ब्याकअप फाइल फेला परेन।' });
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="sahakari-backup-${req.params.id.slice(0, 8)}.json"`);
  res.send(
    JSON.stringify(
      {
        backupId: data.id,
        label: data.backup_label,
        category: data.category,
        mode: data.mode,
        checksumSha256: data.checksum_sha256,
        recordCount: data.record_count,
        tableCounts: data.table_counts_json,
        createdAt: data.created_at,
        snapshot: data.snapshot_json,
      },
      null,
      2
    )
  );
});

adminRouter.post('/maintenance/backups/:id/restore', async (req, res) => {
  try {
    const password = String(req.body?.password || '');
    const reason = String(req.body?.reason || '').trim();
    if (!password) {
      return res.status(400).json({ error: 'पुनःस्थापनाको लागि सुपर एडमिन पासवर्ड पुन: प्रविष्ट गर्नुहोस्।' });
    }
    const validPass = await verifySupabaseUserPassword(req.authUser!.id, password);
    if (!validPass) {
      return res.status(403).json({ error: 'सुपर एडमिन पासवर्ड मिलेन। पुनःस्थापना अस्वीकृत गरियो।' });
    }

    const result = await restoreFromBackup({
      backupId: req.params.id,
      adminUserId: req.authUser!.id,
      reason: reason || 'Super Admin backup recovery',
      ipAddress: req.ip,
    });

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: 'super_admin',
      action: 'maintenance_backup_restored',
      entityType: 'cleanup_backup',
      entityId: req.params.id,
      metadata: result,
      ipAddress: req.ip,
    });

    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed' });
  }
});

adminRouter.post('/maintenance/execute', async (req, res) => {
  try {
    const targets = Array.isArray(req.body?.targets) ? (req.body.targets as TargetRef[]) : [];
    const mode: CleanupMode = req.body?.mode === 'permanent_delete' ? 'permanent_delete' : 'soft_archive';
    const category = String(req.body?.category || 'data_cleanup').slice(0, 64);
    const reason = String(req.body?.reason || '').trim();
    const password = String(req.body?.password || '');
    const confirmPhrase = String(req.body?.confirmPhrase || '').trim().toUpperCase();

    if (targets.length === 0) {
      return res.status(400).json({ error: 'सफाई गर्न कम्तीमा १ रेकर्ड छान्नुहोस्।' });
    }
    if (targets.length > 500) {
      return res.status(400).json({ error: 'असीमित मेटाउने कार्य रोकिएको छ — एक पटकमा अधिकतम ५०० रेकर्ड मात्र।' });
    }
    if (reason.length < 5) {
      return res.status(400).json({ error: 'कम्तीमा ५ अक्षरको स्पष्ट सफाई कारण प्रविष्ट गर्नुहोस्।' });
    }
    if (confirmPhrase !== 'CONFIRM CLEANUP') {
      return res.status(400).json({ error: 'सफाई पुष्टि गर्न "CONFIRM CLEANUP" टाइप गर्नुहोस्।' });
    }
    if (!password) {
      return res.status(400).json({ error: 'उच्च-प्रभाव कार्यको लागि सुपर एडमिन पासवर्ड प्रमाणीकरण अनिवार्य छ।' });
    }

    const validPass = await verifySupabaseUserPassword(req.authUser!.id, password);
    if (!validPass) {
      return res.status(403).json({ error: 'सुपर एडमिन पासवर्ड मिलेन। डाटा सफाई रोकियो।' });
    }

    const result = await executeSafeCleanup({
      targets,
      mode,
      category,
      reason,
      adminUserId: req.authUser!.id,
      ipAddress: req.ip,
    });

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: 'super_admin',
      action: `maintenance_${mode}`,
      entityType: 'cleanup_audit_logs',
      entityId: String(result.backupId),
      metadata: {
        category,
        deletedCount: result.deletedCount,
        retainedCount: result.retainedCount,
        skippedCount: result.skippedCount,
        failedCount: result.failedCount,
      },
      ipAddress: req.ip,
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Cleanup execution failed' });
  }
});

adminRouter.get('/maintenance/history', async (_req, res) => {
  const sb = requireSupabaseAdmin();
  const { data, error } = await sb
    .from('cleanup_audit_logs')
    .select(
      '*, profiles:admin_user_id (full_name, email), cleanup_backups:backup_id (backup_label, checksum_sha256, record_count)'
    )
    .order('created_at', { ascending: false })
    .limit(120);

  if (error) return res.status(500).json({ error: error.message });

  const history = (data || []).map((row: Record<string, unknown>) => {
    const adminProf = (Array.isArray(row.profiles) ? row.profiles[0] : row.profiles) as { full_name?: string; email?: string } | null;
    const backup = (Array.isArray(row.cleanup_backups) ? row.cleanup_backups[0] : row.cleanup_backups) as {
      backup_label?: string;
      checksum_sha256?: string;
      record_count?: number;
    } | null;
    const { profiles: _p, cleanup_backups: _b, ...rest } = row;
    return {
      ...rest,
      admin_name: adminProf?.full_name ?? null,
      admin_email: adminProf?.email ?? null,
      backup_label: backup?.backup_label ?? null,
      backup_checksum: backup?.checksum_sha256 ?? null,
      backup_record_count: backup?.record_count ?? 0,
    };
  });

  res.json({ history });
});

// Super Admin Organization Outreach Console
adminRouter.get('/outreach/organizations', async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { type, province, district, status, q } = req.query;

  let query = sb
    .from('cooperatives')
    .select(
      `id, slug, name_ne, name_en, cooperative_type, province, district, municipality, ward_number, tole_address,
       contact_phone, contact_email, whatsapp_number, website_url, facebook_url, production_capacity, products_summary,
       authorized_rep_name, authorized_rep_designation, status, created_at,
       products (id, name_ne, name_en, listing_type, status)`
    )
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (type && String(type).trim()) query = query.eq('cooperative_type', String(type).trim());
  if (province && String(province).trim()) query = query.eq('province', String(province).trim());
  if (district && String(district).trim()) query = query.eq('district', String(district).trim());
  if (status && String(status).trim()) query = query.eq('status', String(status).trim());

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });

  const searchRaw = q ? String(q).trim() : '';
  const mappedOrgs = (data || []).map((org: Record<string, unknown>): Record<string, unknown> & { product_count: number; product_names: string[] } => {
    const prods = ((org.products as Array<Record<string, unknown>>) || []).filter((p) => p.status !== 'archived');
    const { products: _p, ...rest } = org;
    return {
      ...rest,
      product_count: prods.length,
      product_names: prods.map((p) => `${p.name_ne || ''} ${p.name_en || ''}`.trim()).filter(Boolean),
    };
  });

  const organizations = searchRaw
    ? mappedOrgs
        .map((org) => ({
          org,
          score: scoreSmartMatch(searchRaw, [
            { text: String(org.name_ne || ''), weight: 1.4 },
            { text: String(org.name_en || ''), weight: 1.4 },
            { text: String(org.district || ''), weight: 1.3 },
            { text: String(org.municipality || ''), weight: 1.0 },
            { text: String(org.products_summary || ''), weight: 1.2 },
            { text: String(org.production_capacity || ''), weight: 0.8 },
            { text: String(org.authorized_rep_name || ''), weight: 0.9 },
            ...(org.product_names || []).map((pn) => ({ text: pn, weight: 1.1 })),
          ]),
        }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.org)
    : mappedOrgs;

  res.json({ organizations });
});

adminRouter.post('/outreach/ai-draft', async (req, res) => {
  const { topic, purpose, recipientSummary, language } = req.body || {};
  const cleanTopic = String(topic || '').trim();
  if (!cleanTopic) {
    return res.status(400).json({ error: 'कृपया सन्देशको विषय वा निर्देशन लेख्नुहोस्।' });
  }
  const lang: 'ne' | 'en' = language === 'en' ? 'en' : 'ne';
  const cleanPurpose = String(purpose || 'marketplace_onboarding').trim();
  const cleanRecipient = String(recipientSummary || 'पञ्जीकृत सहकारी, उत्पादक तथा किसान समूहहरू').trim();

  if (isGeminiConfigured()) {
    try {
      const draft = await generateNepaliOutreachEmailWithGemini({
        topic: cleanTopic,
        purpose: cleanPurpose,
        recipientSummary: cleanRecipient,
        language: lang,
      });
      return res.json({ ...draft, aiGenerated: true });
    } catch {
      // Fall back gracefully to structured ready-to-send Nepali template
    }
  }

  const fallbackDraft =
    lang === 'en'
      ? {
          subject: `Sahakari Bazar Nepal Outreach: ${cleanTopic.slice(0, 80)}`,
          emailBody: `Dear ${cleanRecipient},\n\nGreetings from Sahakari Bazar Nepal (sahakaribazar.com).\n\nRegarding: ${cleanTopic}\n\nWe invite your organization to update your product catalog, production capacity, B2B bulk supply availability, and quotation readiness on our national platform.\n\nWarm regards,\nSahakari Bazar Nepal Team`,
          whatsappMessage: `Namaste ${cleanRecipient}! Greetings from Sahakari Bazar Nepal (sahakaribazar.com). ${cleanTopic} — please reply or update your store profile for national B2B buyers.`,
          model: 'template-fallback',
          aiGenerated: false,
        }
      : {
          subject: `सहकारी बजार नेपाल सूचना: ${cleanTopic.slice(0, 80)}`,
          emailBody: `आदरणीय ${cleanRecipient} ज्यू,\n\nसहकारी बजार नेपाल (sahakaribazar.com) को तर्फबाट हार्दिक नमस्कार।\n\nविषय: ${cleanTopic}\n\nतपाईंको संस्था/समूहको उत्पादन क्षमता, उपलब्ध वस्तु तथा सेवाहरू, थोक आपूर्ति दर र B2B कोटेशन विवरण सहकारी बजार नेपाल पोर्टलमा अद्यावधिक गरिदिनुहुन हार्दिक अनुरोध गर्दछौं। यसबाट देशभरका थोक खरिदकर्ता तथा साझेदार संस्थाहरूसँग प्रत्यक्ष कारोबार जोड्न सहज हुनेछ।\n\nकुनै सहयोग आवश्यक परेमा हामीलाई सिधै सम्पर्क गर्नुहोला।\n\nसधन्यवाद,\nसञ्चालन तथा समन्वय टिम\nसहकारी बजार नेपाल`,
          whatsappMessage: `नमस्कार ${cleanRecipient} ज्यू! सहकारी बजार नेपालबाट सन्देश: ${cleanTopic}। कृपया आफ्नो संस्थाको उत्पादन तथा थोक आपूर्ति विवरण अद्यावधिक गर्नुहोला।`,
          model: 'template-fallback',
          aiGenerated: false,
        };

  res.json(fallbackDraft);
});

adminRouter.post('/outreach/log', async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { organizationIds, channel, subject, messageBody, language, deliveryStatus, filtersSnapshot, aiGenerated } = req.body || {};
  const allowedChannels = ['email', 'whatsapp', 'messenger', 'phone'];
  const allowedStatuses = ['draft', 'prepared', 'opened', 'sent', 'delivered', 'failed'];

  const cleanChannel = allowedChannels.includes(String(channel)) ? String(channel) : 'email';
  const cleanStatus = allowedStatuses.includes(String(deliveryStatus)) ? String(deliveryStatus) : 'prepared';
  const cleanBody = String(messageBody || '').trim();
  const orgIds = Array.isArray(organizationIds) ? organizationIds.map((x: unknown) => String(x)).filter(Boolean).slice(0, 100) : [];

  if (!cleanBody || orgIds.length === 0) {
    return res.status(400).json({ error: 'कम्तीमा १ संस्था र सन्देश सामग्री आवश्यक छ।' });
  }

  const { data: orgs, error: orgErr } = await sb
    .from('cooperatives')
    .select('id, name_ne, name_en, cooperative_type, contact_phone, whatsapp_number, contact_email, facebook_url')
    .in('id', orgIds);

  if (orgErr || !orgs || orgs.length === 0) {
    return res.status(404).json({ error: 'चयन गरिएका संस्थाहरू फेला परेनन्।' });
  }

  const batchId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const rows = orgs.map((org: Record<string, unknown>) => ({
    batch_id: batchId,
    cooperative_id: org.id,
    recipient_name: String(org.name_ne || org.name_en || 'Organization'),
    recipient_type: org.cooperative_type ? String(org.cooperative_type) : null,
    recipient_phone: org.contact_phone ? String(org.contact_phone) : null,
    recipient_whatsapp: org.whatsapp_number ? String(org.whatsapp_number) : org.contact_phone ? String(org.contact_phone) : null,
    recipient_email: org.contact_email ? String(org.contact_email) : null,
    recipient_facebook_url: org.facebook_url ? String(org.facebook_url) : null,
    channel: cleanChannel,
    language: language === 'en' ? 'en' : 'ne',
    subject: subject ? String(subject).trim().slice(0, 300) : null,
    message_body: cleanBody,
    filters_json: filtersSnapshot && typeof filtersSnapshot === 'object' ? filtersSnapshot : {},
    delivery_status: cleanStatus,
    ai_generated: Boolean(aiGenerated),
    sent_by: req.authUser!.id,
    sent_at: ['sent', 'delivered', 'opened'].includes(cleanStatus) ? nowIso : null,
  }));

  const { data: inserted, error } = await sb.from('organization_outreach_logs').insert(rows).select('*');
  if (error) return res.status(400).json({ error: error.message });

  await writeAuditLog({
    actorUserId: req.authUser!.id,
    actorRole: 'super_admin',
    action: 'outreach_logged',
    entityType: 'organization_outreach_logs',
    entityId: batchId,
    metadata: { channel: cleanChannel, count: rows.length, status: cleanStatus },
    ipAddress: req.ip,
  });

  res.status(201).json({ ok: true, batchId, logs: inserted || [] });
});

adminRouter.patch('/outreach/log/:id/status', async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { deliveryStatus, statusNotes } = req.body || {};
  const allowedStatuses = ['draft', 'prepared', 'opened', 'sent', 'delivered', 'failed'];
  if (!allowedStatuses.includes(String(deliveryStatus || ''))) {
    return res.status(400).json({ error: 'अमान्य डेलिभरी स्थिति।' });
  }

  const patch: Record<string, unknown> = {
    delivery_status: String(deliveryStatus),
    status_notes: statusNotes ? String(statusNotes).trim().slice(0, 300) : null,
  };
  if (['sent', 'delivered', 'opened'].includes(String(deliveryStatus))) {
    patch.sent_at = new Date().toISOString();
  }

  const { data, error } = await sb
    .from('organization_outreach_logs')
    .update(patch)
    .eq('id', req.params.id)
    .select('*')
    .maybeSingle();

  if (error || !data) return res.status(404).json({ error: 'लग फेला परेन वा अद्यावधिक गर्न सकिएन।' });
  res.json({ ok: true, log: data });
});

adminRouter.get('/outreach/history', async (_req, res) => {
  const sb = requireSupabaseAdmin();
  const { data, error } = await sb
    .from('organization_outreach_logs')
    .select('*, profiles:sent_by (full_name)')
    .order('created_at', { ascending: false })
    .limit(120);

  if (error) return res.status(500).json({ error: error.message });

  const history = (data || []).map((row: Record<string, unknown>) => {
    const prof = (Array.isArray(row.profiles) ? row.profiles[0] : row.profiles) as { full_name?: string } | null;
    const { profiles: _p, ...rest } = row;
    return { ...rest, sender_name: prof?.full_name ?? null };
  });

  res.json({ history });
});

// Super Admin National B2B Transactions & Activity Overview
adminRouter.get('/b2b/overview', async (_req, res) => {
  const sb = requireSupabaseAdmin();

  const [quotesRes, bulkRes, negsRes, convsRes, retailRes] = await Promise.all([
    sb
      .from('quotations')
      .select('*, cooperatives (name_ne, name_en), buyer:buyer_user_id (full_name, phone), quotation_responses (*)')
      .order('created_at', { ascending: false })
      .limit(80),
    sb
      .from('bulk_orders')
      .select('*, cooperatives (name_ne, name_en), buyer:buyer_user_id (full_name, phone)')
      .order('created_at', { ascending: false })
      .limit(80),
    sb
      .from('negotiations')
      .select('*, cooperatives (name_ne, name_en), buyer:buyer_user_id (full_name, phone), negotiation_offers (*)')
      .order('created_at', { ascending: false })
      .limit(80),
    sb
      .from('b2b_conversations')
      .select('*, cooperatives (name_ne, name_en), buyer:buyer_user_id (full_name, phone)')
      .order('last_message_at', { ascending: false })
      .limit(60),
    sb
      .from('orders')
      .select('id, order_number, total_npr, status, payment_status, created_at, customer_name, cooperatives (name_ne, name_en)')
      .order('created_at', { ascending: false })
      .limit(60),
  ]);

  const mapPartner = (row: Record<string, unknown>) => {
    const coop = (Array.isArray(row.cooperatives) ? row.cooperatives[0] : row.cooperatives) as { name_ne?: string; name_en?: string } | null;
    const buyer = (Array.isArray(row.buyer) ? row.buyer[0] : row.buyer) as { full_name?: string; phone?: string } | null;
    const { cooperatives: _c, buyer: _b, ...rest } = row;
    return {
      ...rest,
      cooperative_name_ne: coop?.name_ne ?? null,
      cooperative_name_en: coop?.name_en ?? null,
      buyer_name: buyer?.full_name ?? null,
      buyer_phone: buyer?.phone ?? null,
    };
  };

  const quotations = (quotesRes.data || []).map((q: Record<string, unknown>) => mapPartner(q));
  const bulkOrders = (bulkRes.data || []).map((b: Record<string, unknown>) => mapPartner(b));
  const negotiations = (negsRes.data || []).map((n: Record<string, unknown>) => mapPartner(n));
  const conversations = (convsRes.data || []).map((c: Record<string, unknown>) => mapPartner(c));
  const recentRetailOrders = (retailRes.data || []).map((o: Record<string, unknown>) => {
    const coop = (Array.isArray(o.cooperatives) ? o.cooperatives[0] : o.cooperatives) as { name_ne?: string; name_en?: string } | null;
    const { cooperatives: _c, ...rest } = o;
    return { ...rest, cooperative_name_ne: coop?.name_ne ?? null, cooperative_name_en: coop?.name_en ?? null };
  });

  const bulkGrossNpr = bulkOrders
    .filter((b: Record<string, unknown>) => !['rejected', 'cancelled'].includes(String(b.status)))
    .reduce((acc: number, b: Record<string, unknown>) => acc + Number(b.total_npr || 0), 0);

  res.json({
    metrics: {
      totalQuotations: quotations.length,
      totalBulkOrders: bulkOrders.length,
      totalNegotiations: negotiations.length,
      totalConversations: conversations.length,
      bulkGrossNpr,
    },
    quotations,
    bulkOrders,
    negotiations,
    conversations,
    recentRetailOrders,
  });
});

async function computePlatformSeoAudit(sb: ReturnType<typeof requireSupabaseAdmin>) {
  const [prodsRes, storesRes] = await Promise.all([
    sb
      .from('products')
      .select('id, slug, name_ne, name_en, seo_title_ne, seo_title_en, seo_meta_description_ne, seo_meta_description_en, short_description_ne, description_ne, product_images(image_url, alt_text)')
      .eq('status', 'published')
      .is('deleted_at', null)
      .eq('is_prohibited', false)
      .limit(250),
    sb
      .from('cooperatives')
      .select('id, slug, name_ne, name_en, district, stores!inner(is_published, tagline_ne, tagline_en, intro_ne)')
      .eq('status', 'approved')
      .is('deleted_at', null)
      .limit(250),
  ]);

  const products = prodsRes.data || [];
  const coops = storesRes.data || [];

  const missingSeoTitle: Array<{ slug: string; name: string }> = [];
  const missingSeoDesc: Array<{ slug: string; name: string }> = [];
  const shortDesc: Array<{ slug: string; name: string }> = [];
  const missingImage: Array<{ slug: string; name: string }> = [];
  const missingEnglishName: Array<{ slug: string; name: string }> = [];

  for (const p of products) {
    const label = String(p.name_ne || p.name_en || p.slug);
    if (!String(p.seo_title_ne || '').trim() && !String(p.seo_title_en || '').trim()) {
      missingSeoTitle.push({ slug: String(p.slug), name: label });
    }
    if (!String(p.seo_meta_description_ne || '').trim() && !String(p.seo_meta_description_en || '').trim()) {
      missingSeoDesc.push({ slug: String(p.slug), name: label });
    }
    const descLen = String(p.description_ne || p.short_description_ne || '').trim().length;
    if (descLen < 40) {
      shortDesc.push({ slug: String(p.slug), name: label });
    }
    const imgs = (p.product_images as Array<{ image_url?: string }>) || [];
    if (imgs.length === 0) {
      missingImage.push({ slug: String(p.slug), name: label });
    }
    if (!String(p.name_en || '').trim() || String(p.name_en).trim() === String(p.name_ne || '').trim()) {
      missingEnglishName.push({ slug: String(p.slug), name: label });
    }
  }

  const publishedStores = coops.filter((c) => {
    const st = Array.isArray(c.stores) ? c.stores[0] : c.stores;
    return Boolean((st as { is_published?: boolean } | null)?.is_published);
  });
  const storesMissingTagline = publishedStores
    .filter((c) => {
      const st = (Array.isArray(c.stores) ? c.stores[0] : c.stores) as { tagline_ne?: string; tagline_en?: string; intro_ne?: string } | null;
      return !String(st?.tagline_ne || st?.tagline_en || st?.intro_ne || '').trim();
    })
    .map((c) => ({ slug: String(c.slug), name: String(c.name_ne || c.name_en || c.slug) }));

  return {
    totalPublishedProducts: products.length,
    totalPublishedStores: publishedStores.length,
    issues: {
      missingSeoTitleCount: missingSeoTitle.length,
      missingSeoDescCount: missingSeoDesc.length,
      shortDescCount: shortDesc.length,
      missingImageCount: missingImage.length,
      missingEnglishNameCount: missingEnglishName.length,
      storesMissingTaglineCount: storesMissingTagline.length,
    },
    samples: {
      missingSeoTitle: missingSeoTitle.slice(0, 6),
      missingSeoDesc: missingSeoDesc.slice(0, 6),
      shortDesc: shortDesc.slice(0, 6),
      missingImage: missingImage.slice(0, 6),
      storesMissingTagline: storesMissingTagline.slice(0, 6),
    },
  };
}

adminRouter.get('/seo-audit', async (_req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const audit = await computePlatformSeoAudit(sb);
    res.json(audit);
  } catch (err) {
    console.error('[GET /api/admin/seo-audit] Error:', err);
    res.status(500).json({ error: 'SEO अडिट लोड गर्न सकिएन।' });
  }
});

adminRouter.post('/ai-ops-digest', async (req, res) => {
  try {
    const lang: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';
    const sb = requireSupabaseAdmin();
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [seoAudit, smsLogsRes, pendingCoopsRes, pendingPaysRes, openTicketsRes] = await Promise.all([
      computePlatformSeoAudit(sb),
      sb
        .from('sms_logs')
        .select('status, purpose, provider_response')
        .gt('created_at', oneDayAgo)
        .limit(300),
      sb
        .from('cooperatives')
        .select('*', { count: 'exact', head: true })
        .in('status', ['pending_review', 'pending_otp'])
        .is('deleted_at', null),
      sb.from('subscription_payments').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      sb.from('support_tickets').select('*', { count: 'exact', head: true }).in('status', ['open', 'in_progress']),
    ]);

    const smsRows = smsLogsRes.data || [];
    const smsSent = smsRows.filter((r) => r.status === 'sent').length;
    const smsFailed = smsRows.filter((r) => r.status === 'failed').length;
    const smsHeld = smsRows.filter((r) => String(r.provider_response || '').includes('HELD_FOR_REVIEW')).length;
    const pendingCoops = pendingCoopsRes.count || 0;
    const pendingPays = pendingPaysRes.count || 0;
    const openTickets = openTicketsRes.count || 0;

    const fallback = {
      usedAi: false,
      model: 'rule-based',
      summary:
        lang === 'ne'
          ? `अहिले ${pendingCoops} सहकारी स्वीकृति, ${pendingPays} भुक्तानी र ${openTickets} टिकट बाँकी छन्। पछिल्लो २४ घण्टामा ${smsSent} SMS पठाइयो र ${smsFailed} असफल (${smsHeld} समीक्षामा) भए।`
          : `Currently ${pendingCoops} cooperative(s), ${pendingPays} payment(s), and ${openTickets} ticket(s) await action. Last 24h SMS: ${smsSent} sent, ${smsFailed} failed (${smsHeld} held).`,
      priorities: [
        pendingCoops > 0
          ? lang === 'ne'
            ? `${pendingCoops} सहकारी आवेदन समीक्षा गर्नुहोस्।`
            : `Review ${pendingCoops} pending cooperative application(s).`
          : null,
        pendingPays > 0
          ? lang === 'ne'
            ? `${pendingPays} सदस्यता भुक्तानी पुष्टि गर्नुहोस्।`
            : `Verify ${pendingPays} pending subscription payment(s).`
          : null,
        smsHeld > 0 || smsFailed > 0
          ? lang === 'ne'
            ? `लग्स ट्याबमा ${smsFailed} असफल / ${smsHeld} HELD_FOR_REVIEW SMS जाँच गर्नुहोस्।`
            : `Inspect ${smsFailed} failed / ${smsHeld} held SMS entries in Logs.`
          : null,
        seoAudit.issues.missingSeoTitleCount > 0 || seoAudit.issues.missingSeoDescCount > 0
          ? lang === 'ne'
            ? `${seoAudit.issues.missingSeoTitleCount} उत्पादनमा SEO शीर्षक र ${seoAudit.issues.missingSeoDescCount} मा SEO विवरण थप्नुहोस्।`
            : `Add SEO titles to ${seoAudit.issues.missingSeoTitleCount} and descriptions to ${seoAudit.issues.missingSeoDescCount} product(s).`
          : null,
      ].filter(Boolean) as string[],
      smsNote:
        lang === 'ne'
          ? `२४ घण्टा: ${smsSent} सफल, ${smsFailed} असफल, ${smsHeld} HELD_FOR_REVIEW।`
          : `Last 24h: ${smsSent} sent, ${smsFailed} failed, ${smsHeld} held for review.`,
      seoNote:
        lang === 'ne'
          ? `प्रकाशित ${seoAudit.totalPublishedProducts} उत्पादनमध्ये ${seoAudit.issues.shortDescCount} मा विवरण छोटो र ${seoAudit.issues.missingImageCount} मा तस्बिर छैन।`
          : `Out of ${seoAudit.totalPublishedProducts} published products, ${seoAudit.issues.shortDescCount} have short descriptions and ${seoAudit.issues.missingImageCount} lack images.`,
    };

    if (!isGeminiConfigured()) {
      return res.json({ digest: fallback, audit: seoAudit });
    }

    const metricsSummary = [
      `Pending cooperatives (review/OTP): ${pendingCoops}`,
      `Pending subscription payments: ${pendingPays}`,
      `Open support tickets: ${openTickets}`,
      `SMS last 24h: sent=${smsSent}, failed=${smsFailed}, held_for_review=${smsHeld}`,
      `SEO Audit: published_products=${seoAudit.totalPublishedProducts}, published_stores=${seoAudit.totalPublishedStores}`,
      `Missing SEO title: ${seoAudit.issues.missingSeoTitleCount}`,
      `Missing SEO meta description: ${seoAudit.issues.missingSeoDescCount}`,
      `Short description (<40 chars): ${seoAudit.issues.shortDescCount}`,
      `Missing product image: ${seoAudit.issues.missingImageCount}`,
      `Missing distinct English name: ${seoAudit.issues.missingEnglishNameCount}`,
      `Stores missing tagline/intro: ${seoAudit.issues.storesMissingTaglineCount}`,
    ].join('\n');

    try {
      const digest = await generateAdminOpsDigestWithGemini({ metricsSummary, language: lang });
      return res.json({ digest: { ...digest, usedAi: true }, audit: seoAudit });
    } catch {
      return res.json({ digest: fallback, audit: seoAudit });
    }
  } catch (err) {
    console.error('[POST /api/admin/ai-ops-digest] Error:', err);
    res.status(500).json({ error: 'AI सारांश तयार गर्न सकिएन।' });
  }
});

// ============================================================
// Super Admin Moderation for Self-Announced Social Contributions
// ============================================================

adminRouter.get('/social-contributions', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const all = await listAllSocialContributions(sb);
    const filtered = statusFilter ? all.filter((i) => i.status === statusFilter) : all;
    const enriched = await enrichWithCooperativeInfo(sb, filtered);
    res.json({
      items: enriched,
      summary: computeSocialImpactSummary(all.filter((i) => i.status === 'published')),
      counts: {
        all: all.length,
        published: all.filter((i) => i.status === 'published').length,
        draft: all.filter((i) => i.status === 'draft').length,
        hidden_by_admin: all.filter((i) => i.status === 'hidden_by_admin').length,
      },
    });
  } catch (err) {
    console.error('[GET /api/admin/social-contributions] Error:', err);
    res.status(500).json({ error: 'सामाजिक योगदान सूची लोड गर्न सकिएन।' });
  }
});

adminRouter.patch('/social-contributions/:id', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const itemId = String(req.params.id || '').trim();
    const action = String(req.body?.action || '').trim(); // 'hide' | 'restore'
    const reason = String(req.body?.reason || '').trim().slice(0, 300);

    if (action !== 'hide' && action !== 'restore') {
      return res.status(400).json({ error: 'मान्य कार्य (hide वा restore) छान्नुहोस्।' });
    }

    const updated = await mutateSocialContributions(sb, (current) => {
      const idx = current.findIndex((i) => i.id === itemId);
      if (idx === -1) return { result: null };
      const cur = current[idx];
      const now = new Date().toISOString();
      const nextItem = {
        ...cur,
        status: action === 'hide' ? ('hidden_by_admin' as const) : ('published' as const),
        hidden_reason: action === 'hide' ? reason || 'एडमिनद्वारा समीक्षाका लागि लुकाइएको।' : null,
        updated_at: now,
      };
      const next = [...current];
      next[idx] = nextItem;
      return { next, result: nextItem };
    });

    if (!updated) {
      return res.status(404).json({ error: 'योगदान विवरण फेला परेन।' });
    }

    await writeAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: req.authUser!.role,
      cooperativeId: updated.cooperative_id,
      action: action === 'hide' ? 'social_contribution_hidden' : 'social_contribution_restored',
      entityType: 'social_contribution',
      entityId: itemId,
      metadata: { reason: reason || null, title: updated.title },
      ipAddress: req.ip,
    });

    res.json({ ok: true, item: updated });
  } catch (err) {
    console.error('[PATCH /api/admin/social-contributions/:id] Error:', err);
    res.status(500).json({ error: 'स्थिति अद्यावधिक गर्न सकिएन।' });
  }
});

// Platform Insights & Analytics
adminRouter.get('/insights', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const days = parseInsightsDays(req.query.days);
    const data = await getSuperAdminInsights(sb, days);
    res.json(data);
  } catch (err) {
    console.error('[GET /api/admin/insights] Error:', err);
    res.status(500).json({ error: 'प्लेटफर्म इनसाइट्स लोड गर्न सकिएन।' });
  }
});
