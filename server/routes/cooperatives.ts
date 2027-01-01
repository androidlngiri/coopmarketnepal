import crypto from 'crypto';
import { Router } from 'express';
import { consumeRateLimit, createSession, rateLimit, requireAuth, writeAuditLog } from '../auth.ts';
import { consumeOtpRecord, isValidNepalMobile, issueOtp, normalizeNepalPhone, verifyOtpCode } from '../akash-sms.ts';
import { createSupabaseAuthUser, requireSupabaseAdmin, verifySupabaseUserPassword } from '../supabase-admin.ts';
import { resolveDocumentAccessUrl, uploadBase64ToSupabaseStorage } from '../storage.ts';
import {
  extractCooperativeDocumentOcrWithGemini,
  GeminiAssistantError,
  isGeminiConfigured,
  prefillCooperativeRegistrationWithGemini,
  resolveBilingualOrgNames,
  translateOrganizationNameWithGemini,
} from '../gemini.ts';
import { notifySuperAdmins } from '../services/notifications.ts';
import { validateNewPassword } from '../services/password-policy.ts';
import { pickUniqueCleanStoreSlug } from '../services/store-slugs.ts';
import { ensureEarlyAccessTrial } from '../services/early-access.ts';
import { getOrgTypeDef, isValidOrgType } from '../../shared/organization-types.ts';

export const cooperativesRouter = Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

cooperativesRouter.post('/ai-prefill', rateLimit('coop_ai_prefill', 15, 10 * 60 * 1000), async (req, res) => {
  const hint = String(req.body?.hint || '').trim();
  const language: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';
  const meaningfulChars = hint.replace(/[\s\p{P}]/gu, '');
  if (meaningfulChars.length < 3 || hint.length > 500) {
    return res.status(400).json({
      error:
        language === 'ne'
          ? 'कृपया कम्तीमा ३ अक्षरमा सहकारीको नाम र स्थान (जस्तै: सगरमाथा कृषि सहकारी, इलाम) लेख्नुहोस्।'
          : 'Please describe your cooperative in at least 3 characters (e.g. Sagarmatha Agro Coop, Ilam).',
    });
  }

  if (!req.authUser) {
    const [anonIpOk, globalOk] = await Promise.all([
      consumeRateLimit('coop_ai_prefill_anon', req.ip || 'unknown', 6, 15 * 60 * 1000),
      consumeRateLimit('coop_ai_prefill_global', 'platform', 60, 60 * 60 * 1000),
    ]);
    if (!anonIpOk || !globalOk) {
      return res.status(429).json({
        error:
          language === 'ne'
            ? 'अत्यधिक AI अनुरोध। कृपया केही समयपछि पुनः प्रयास गर्नुहोस् वा फारम सिधै भर्नुहोस्।'
            : 'Too many AI prefill requests. Please try again later or fill the form directly.',
      });
    }
  }

  if (!isGeminiConfigured()) {
    return res.status(503).json({
      error:
        language === 'ne'
          ? 'AI प्रिफिल सेवा हाल कन्फिगर गरिएको छैन। कृपया फारम म्यानुअल रूपमा भर्नुहोस्।'
          : 'AI prefill is currently unconfigured. Please fill fields manually.',
    });
  }
  try {
    const prefill = await prefillCooperativeRegistrationWithGemini({ hint, language });
    res.json({ prefill });
  } catch (err) {
    if (err instanceof GeminiAssistantError) {
      return res.status(err.httpStatus).json({ error: err.message, code: err.code });
    }
    return res.status(502).json({ error: 'AI प्रिफिल असफल भयो।' });
  }
});

cooperativesRouter.post('/ai-document-ocr', rateLimit('coop_ai_ocr', 10, 10 * 60 * 1000), async (req, res) => {
  const language: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';
  const imageDataUrl = String(req.body?.imageDataUrl || '');

  if (!imageDataUrl.startsWith('data:image/')) {
    return res.status(400).json({
      error:
        language === 'ne'
          ? 'कृपया दर्ता प्रमाणपत्र वा PAN कार्डको PNG/JPG/WebP फोटो अपलोड गर्नुहोस्।'
          : 'Please upload a PNG/JPG/WebP image of your certificate or PAN card.',
    });
  }

  if (!req.authUser) {
    const [anonOk, globalOk] = await Promise.all([
      consumeRateLimit('coop_ai_ocr_anon', req.ip || 'unknown', 4, 15 * 60 * 1000),
      consumeRateLimit('coop_ai_ocr_global', 'platform', 40, 60 * 60 * 1000),
    ]);
    if (!anonOk || !globalOk) {
      return res.status(429).json({
        error:
          language === 'ne'
            ? 'अत्यधिक कागजात स्क्यान अनुरोध। कृपया केही समयपछि प्रयास गर्नुहोस्।'
            : 'Too many document scan requests. Please try again shortly.',
      });
    }
  }

  if (!isGeminiConfigured()) {
    return res.status(503).json({
      error:
        language === 'ne'
          ? 'AI कागजात स्क्यान सेवा हाल कन्फिगर गरिएको छैन। कृपया म्यानुअल रूपमा विवरण भर्नुहोस्।'
          : 'AI document OCR is currently unconfigured. Please fill fields manually.',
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
});

function slugify(input: string): string {
  return String(input || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

cooperativesRouter.post('/translate-name', rateLimit('coop_translate_name', 45, 10 * 60 * 1000), async (req, res) => {
  const rawName = String(req.body?.name || '').trim();
  const cooperativeType = req.body?.cooperativeType ? String(req.body.cooperativeType) : undefined;
  const district = req.body?.district ? String(req.body.district) : undefined;

  if (rawName.length < 2 || rawName.length > 160) {
    return res.status(400).json({ error: 'संस्थाको नाम कम्तीमा २ अक्षरको प्रविष्ट गर्नुहोस्।' });
  }

  const translation = await translateOrganizationNameWithGemini({
    name: rawName,
    cooperativeType,
    district,
  });
  res.json({ translation });
});

cooperativesRouter.post('/register', rateLimit('coop_reg', 10, 15 * 60 * 1000), async (req, res) => {
  const sb = requireSupabaseAdmin();
  const body = req.body || {};
  if (typeof body.hpField === 'string' && body.hpField.trim().length > 0) {
    return res.status(400).json({ error: 'अमान्य अनुरोध।' });
  }
  const {
    primaryName,
    nameNe,
    nameEn,
    registrationNumber,
    registrationAuthority,
    registrationDateAd,
    registrationDateBs,
    cooperativeType,
    panVatNumber,
    province,
    district,
    municipality,
    wardNumber,
    toleAddress,
    contactEmail,
    contactPhone,
    whatsappNumber,
    websiteUrl,
    facebookUrl,
    productionCapacity,
    productsSummary,
    orgMetadata,
    authorizedRepName,
    authorizedRepDesignation,
    requestedStoreName,
    requestedSlug,
    password,
    logoBase64,
    documentBase64,
    documentFileName,
    otpCode,
  } = body;

  const hasExplicitType = Boolean(cooperativeType && isValidOrgType(String(cooperativeType)));
  const validCoopType = hasExplicitType ? String(cooperativeType) : 'other';
  const orgDef = getOrgTypeDef(validCoopType);

  const hasOrgName = Boolean(String(primaryName || nameNe || nameEn || '').trim());
  const cleanProvince = String(province || '').trim();
  const cleanDistrict = String(district || '').trim();
  const cleanMunicipality = String(municipality || '').trim();
  const cleanWardNumber = String(wardNumber || '').trim();
  const cleanToleAddress = String(toleAddress || '').trim();
  const cleanRepName = String(authorizedRepName || '').trim();
  const cleanRepDesignation = String(authorizedRepDesignation || '').trim() || (cleanRepName ? orgDef.repTitleNe : '');
  const explicitPasswordStr = password ? String(password) : '';
  const hasExplicitPassword = explicitPasswordStr.length > 0;

  if (!hasOrgName || !contactPhone) {
    return res.status(400).json({
      error: 'कृपया संस्था / समूहको नाम र मोबाइल नम्बर प्रविष्ट गर्नुहोस्।',
    });
  }

  if (hasExplicitPassword) {
    const passCheck = validateNewPassword(explicitPasswordStr);
    if (!passCheck.valid) {
      return res.status(400).json({ error: passCheck.error });
    }
  }

  if (!req.authUser && (!otpCode || String(otpCode).trim().length < 4)) {
    return res.status(400).json({
      error: 'कृपया मोबाइल नम्बरमा प्राप्त ६-अंकको OTP कोड प्रविष्ट गरी प्रमाणित गर्नुहोस्।',
    });
  }

  const resolvedNames = await resolveBilingualOrgNames({
    primaryName: primaryName ? String(primaryName) : undefined,
    nameNe: nameNe ? String(nameNe) : undefined,
    nameEn: nameEn ? String(nameEn) : undefined,
    requestedStoreName: requestedStoreName ? String(requestedStoreName) : undefined,
    requestedSlug: requestedSlug ? String(requestedSlug) : undefined,
    cooperativeType: validCoopType,
    district: cleanDistrict || undefined,
  });

  const cleanRegNo = registrationNumber ? String(registrationNumber).trim() : null;
  const cleanRegAuth = registrationAuthority ? String(registrationAuthority).trim() : null;
  const cleanRegDateAd = registrationDateAd ? String(registrationDateAd).trim() : null;

  const safeWebsiteUrl = sanitizeHttpUrl(websiteUrl);
  if (websiteUrl && String(websiteUrl).trim() && !safeWebsiteUrl) {
    return res.status(400).json({ error: 'मान्य वेबसाइट URL (https://...) प्रविष्ट गर्नुहोस्।' });
  }
  const safeFacebookUrl = sanitizeHttpUrl(facebookUrl);
  if (facebookUrl && String(facebookUrl).trim() && !safeFacebookUrl) {
    return res.status(400).json({ error: 'मान्य फेसबुक पेज URL (https://...) प्रविष्ट गर्नुहोस्।' });
  }

  const normalizedWhatsapp = whatsappNumber ? normalizeNepalPhone(String(whatsappNumber)) : null;

  const normalizedPhone = normalizeNepalPhone(String(contactPhone));
  if (!isValidNepalMobile(normalizedPhone)) {
    return res.status(400).json({ error: 'मान्य नेपाली मोबाइल नम्बर प्रविष्ट गर्नुहोस् (९८/९७ बाट सुरु हुने १० अंक)।' });
  }
  const cleanEmail = contactEmail ? String(contactEmail).trim().toLowerCase() : null;
  if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
    return res.status(400).json({ error: 'मान्य इमेल ठेगाना प्रविष्ट गर्नुहोस्।' });
  }
  const baseSlug = slugify(String(resolvedNames.requestedSlug || resolvedNames.nameEn)) || `org-${Date.now()}`;
  const uniqueSlug = await pickUniqueCleanStoreSlug(sb, baseSlug);

  const authUser = req.authUser || null;
  if (!authUser) {
    const globalOk = await consumeRateLimit('coop_reg_global', 'platform', 30, 60 * 60 * 1000);
    if (!globalOk) {
      return res.status(429).json({ error: 'अत्यधिक दर्ता अनुरोध। कृपया केही समयपछि पुनः प्रयास गर्नुहोस्।' });
    }
  }
  const isUpgradingBuyer = Boolean(authUser);

  if (authUser && authUser.role !== 'buyer') {
    return res.status(403).json({
      error:
        'तपाईंको लगइन खाता पहिले नै सहकारी वा एडमिन भूमिकामा आबद्ध छ। अर्को सहकारी दर्ता गर्न पहिले बाहिर निस्कनुहोस् (Sign Out)।',
      code: 'ALREADY_HAS_ROLE',
    });
  }

  // Pre-check duplicate registration number only when provided
  if (cleanRegNo) {
    const { data: dupReg } = await sb
      .from('cooperatives')
      .select('id')
      .eq('registration_number', cleanRegNo)
      .limit(1)
      .maybeSingle();

    if (dupReg) {
      return res.status(400).json({
        error: 'यो दर्ता नम्बर पहिले नै अर्को संस्थामा दर्ता भइसकेको छ।',
        code: 'DUPLICATE_REG_NUMBER',
      });
    }
  }

  // Pre-check duplicate phone or email across profiles
  let phoneConflictQuery = sb.from('profiles').select('id').eq('phone', normalizedPhone).limit(1);
  if (authUser) {
    phoneConflictQuery = phoneConflictQuery.neq('id', authUser.id);
  }
  const { data: phoneConflict } = await phoneConflictQuery.maybeSingle();

  let emailConflict: { id: string } | null = null;
  if (cleanEmail) {
    let emailConflictQuery = sb.from('profiles').select('id').ilike('email', cleanEmail).limit(1);
    if (authUser) {
      emailConflictQuery = emailConflictQuery.neq('id', authUser.id);
    }
    const { data } = await emailConflictQuery.maybeSingle();
    emailConflict = data;
  }

  if (phoneConflict || emailConflict) {
    if (authUser) {
      return res.status(400).json({
        error: 'तपाईंले प्रविष्ट गर्नुभएको मोबाइल नम्बर वा इमेल अर्को खातामा दर्ता भइसकेको छ।',
        code: 'DUPLICATE_CONTACT',
      });
    }
    return res.status(409).json({
      error:
        'यो मोबाइल नम्बर वा इमेल पहिले नै खातामा दर्ता भइसकेको छ। यदि तपाईंले पहिले क्रेता (Buyer) खाता खोल्नुभएको हो भने, पहिले सोही खातामा लगइन गरी यही पेजबाट सहकारी/संस्था खातामा स्तरोन्नति (Upgrade) गर्न सक्नुहुन्छ।',
      code: 'EXISTING_ACCOUNT_LOGIN_TO_UPGRADE',
    });
  }

  let previousBuyerProfile: {
    full_name: string;
    full_name_ne: string | null;
    email: string | null;
    phone: string | null;
    phone_verified_at: string | null;
  } | null = null;

  let initialStatus: 'pending_otp' | 'pending_review' = 'pending_otp';
  let otpVerifiedAt: string | null = null;
  let pendingOtpRecordId: string | null = null;

  if (authUser) {
    const [{ data: existingOwned }, { data: existingStaff }, { data: currentProfile }] = await Promise.all([
      sb.from('cooperatives').select('id').eq('owner_user_id', authUser.id).limit(1).maybeSingle(),
      sb.from('cooperative_staff').select('id').eq('user_id', authUser.id).eq('is_active', true).limit(1).maybeSingle(),
      sb
        .from('profiles')
        .select('full_name, full_name_ne, email, phone, role, phone_verified_at')
        .eq('id', authUser.id)
        .maybeSingle(),
    ]);

    if (existingOwned || existingStaff || !currentProfile || currentProfile.role !== 'buyer') {
      return res.status(403).json({
        error: 'तपाईंको खाता पहिले नै अर्को सहकारी संस्थासँग आबद्ध छ।',
        code: 'ALREADY_HAS_COOPERATIVE',
      });
    }

    let verifiedBuyerIdentity = false;
    if (otpCode && String(otpCode).trim().length >= 4) {
      const otpCheck = await verifyOtpCode({
        phone: normalizedPhone,
        purpose: 'coop_registration',
        code: String(otpCode),
        consume: false,
      });
      if (!otpCheck.valid) {
        return res.status(400).json({ error: otpCheck.error || 'गलत OTP कोड।' });
      }
      pendingOtpRecordId = otpCheck.otpRecordId ?? null;
      verifiedBuyerIdentity = true;
      initialStatus = 'pending_review';
      otpVerifiedAt = new Date().toISOString();
    } else if (hasExplicitPassword) {
      const passwordValid = await verifySupabaseUserPassword(authUser.id, String(password));
      if (passwordValid) {
        verifiedBuyerIdentity = true;
        if (currentProfile.phone && currentProfile.phone === normalizedPhone && currentProfile.phone_verified_at) {
          initialStatus = 'pending_review';
          otpVerifiedAt = currentProfile.phone_verified_at;
        }
      }
    }

    if (!verifiedBuyerIdentity) {
      return res.status(403).json({
        error: 'कृपया मोबाइल OTP कोड प्रमाणित गर्नुहोस् (वा खाता पासवर्ड पुष्टि गर्नुहोस्)।',
        code: 'OTP_OR_PASSWORD_REQUIRED',
      });
    }

    previousBuyerProfile = {
      full_name: currentProfile.full_name,
      full_name_ne: currentProfile.full_name_ne,
      email: currentProfile.email,
      phone: currentProfile.phone,
      phone_verified_at: currentProfile.phone_verified_at,
    };
  } else if (otpCode) {
    const otpCheck = await verifyOtpCode({
      phone: normalizedPhone,
      purpose: 'coop_registration',
      code: String(otpCode),
      consume: false,
    });
    if (!otpCheck.valid) {
      return res.status(400).json({ error: otpCheck.error || 'गलत OTP कोड।' });
    }
    pendingOtpRecordId = otpCheck.otpRecordId ?? null;
    initialStatus = 'pending_review';
    otpVerifiedAt = new Date().toISOString();
  }

  let savedLogoUrl: string | null = null;
  let savedDoc: { url: string; size: number } | null = null;
  try {
    if (logoBase64 && String(logoBase64).startsWith('data:')) {
      savedLogoUrl = (
        await uploadBase64ToSupabaseStorage({
          dataUrl: String(logoBase64),
          bucket: 'cooperative-logos',
          folder: uniqueSlug,
          allowPdf: false,
        })
      ).url;
    }
    if (documentBase64 && String(documentBase64).startsWith('data:')) {
      savedDoc = await uploadBase64ToSupabaseStorage({
        dataUrl: String(documentBase64),
        bucket: 'cooperative-documents',
        folder: uniqueSlug,
        allowPdf: true,
      });
    }
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'फाइल अपलोड असफल।' });
  }

  let userId: string | null = null;
  let coopId: string | null = null;

  const fallbackProfileNameEn = cleanRepName || resolvedNames.nameEn || resolvedNames.nameNe;
  const fallbackProfileNameNe = cleanRepName || resolvedNames.nameNe || resolvedNames.nameEn;
  const effectiveSignupPassword = hasExplicitPassword
    ? String(password)
    : crypto.randomBytes(24).toString('base64url');

  const mergedOrgMetadata = {
    ...(orgMetadata && typeof orgMetadata === 'object' ? orgMetadata : {}),
    onboardingFlow: 'name_phone_otp',
    categoryConfirmed: hasExplicitType,
    coreProfileCompleted: Boolean(hasExplicitType && cleanProvince && cleanDistrict && cleanMunicipality && cleanRepName),
  };

  try {
    if (isUpgradingBuyer && authUser && previousBuyerProfile) {
      userId = authUser.id;
      const nextPhone = normalizedPhone || previousBuyerProfile.phone;
      const nextEmail = previousBuyerProfile.email || cleanEmail;
      const upgradedFullName = cleanRepName || previousBuyerProfile.full_name || fallbackProfileNameEn;
      const upgradedFullNameNe = cleanRepName || previousBuyerProfile.full_name_ne || fallbackProfileNameNe;

      const { error: upgradeProfErr } = await sb
        .from('profiles')
        .update({
          role: 'cooperative_admin',
          full_name: upgradedFullName,
          full_name_ne: upgradedFullNameNe,
          phone: nextPhone,
          email: nextEmail,
          ...(otpVerifiedAt ? { phone_verified_at: otpVerifiedAt } : {}),
        })
        .eq('id', userId)
        .eq('role', 'buyer');

      if (upgradeProfErr) {
        throw new Error(upgradeProfErr.code === '23505' ? 'DUPLICATE_USER' : upgradeProfErr.message);
      }

      await sb.auth.admin.updateUserById(userId, {
        user_metadata: {
          full_name: upgradedFullName,
          role: 'cooperative_admin',
        },
        ...(otpVerifiedAt ? { phone_confirm: true } : {}),
        ...(hasExplicitPassword && otpVerifiedAt ? { password: String(password) } : {}),
      });
    } else {
      const createdUser = await createSupabaseAuthUser({
        email: cleanEmail,
        phone: normalizedPhone,
        password: effectiveSignupPassword,
        fullName: fallbackProfileNameEn,
        fullNameNe: fallbackProfileNameNe,
        role: 'cooperative_admin',
        phoneVerifiedAt: otpVerifiedAt,
      });
      userId = createdUser.id;
    }

    let insertPayload: Record<string, unknown> = {
      owner_user_id: userId,
      slug: uniqueSlug,
      name_ne: resolvedNames.nameNe,
      name_en: resolvedNames.nameEn,
      registration_number: cleanRegNo,
      registration_authority: cleanRegAuth,
      registration_date_ad: cleanRegDateAd,
      registration_date_bs: registrationDateBs ? String(registrationDateBs).trim() : null,
      cooperative_type: validCoopType,
      pan_vat_number: panVatNumber ? String(panVatNumber).trim() : null,
      province: cleanProvince,
      district: cleanDistrict,
      municipality: cleanMunicipality,
      ward_number: cleanWardNumber,
      tole_address: cleanToleAddress,
      contact_email: cleanEmail,
      contact_phone: normalizedPhone,
      whatsapp_number: normalizedWhatsapp || normalizedPhone,
      website_url: safeWebsiteUrl,
      facebook_url: safeFacebookUrl,
      production_capacity: productionCapacity ? String(productionCapacity).trim().slice(0, 300) : null,
      products_summary: productsSummary ? String(productsSummary).trim().slice(0, 600) : null,
      org_metadata_json:
        validCoopType === 'home_based_producer'
          ? { ...mergedOrgMetadata, sellerSubType: 'home_based_producer' }
          : mergedOrgMetadata,
      authorized_rep_name: cleanRepName,
      authorized_rep_designation: cleanRepDesignation,
      logo_url: savedLogoUrl,
      requested_store_name: resolvedNames.requestedStoreName,
      status: initialStatus,
      otp_verified_at: otpVerifiedAt,
    };

    let { data: coopRow, error: coopErr } = await sb
      .from('cooperatives')
      .insert(insertPayload)
      .select('*')
      .single();

    if (
      coopErr &&
      coopErr.code === '23514' &&
      validCoopType === 'home_based_producer'
    ) {
      insertPayload = {
        ...insertPayload,
        cooperative_type: 'agro_farm_individual',
        org_metadata_json: { ...mergedOrgMetadata, sellerSubType: 'home_based_producer' },
      };
      const retry = await sb.from('cooperatives').insert(insertPayload).select('*').single();
      coopRow = retry.data;
      coopErr = retry.error;
    }

    if (coopErr || !coopRow) {
      throw new Error(coopErr?.code === '23505' ? 'DUPLICATE_REG_NUMBER' : coopErr?.message || 'Coop insert failed');
    }
    coopId = coopRow.id;

    if (savedDoc) {
      await sb.from('cooperative_documents').insert({
        cooperative_id: coopId,
        document_type: 'registration_certificate',
        file_name: String(documentFileName || 'registration-certificate'),
        file_url: savedDoc.url,
        file_size_bytes: savedDoc.size,
        verified_status: 'pending',
      });
    }

    await sb.from('cooperative_status_history').insert({
      cooperative_id: coopId,
      from_status: null,
      to_status: initialStatus,
      reason: isUpgradingBuyer
        ? initialStatus === 'pending_review'
          ? 'Upgraded from buyer account & OTP verified'
          : 'Upgraded from buyer account awaiting OTP verification'
        : initialStatus === 'pending_review'
        ? 'OTP verified during fast onboarding'
        : 'Registered awaiting OTP verification',
      changed_by: userId,
    });

    const defaultSections = [
      { id: 'hero', type: 'hero', visible: true, title_ne: 'हाम्रा उत्पादनहरू', title_en: 'Our Products' },
      { id: 'featured_products', type: 'featured_products', visible: true, title_ne: 'विशेष उत्पादनहरू', title_en: 'Featured Products' },
      { id: 'about', type: 'about', visible: true, title_ne: 'हाम्रो परिचय', title_en: 'About Us' },
      { id: 'notice', type: 'notice', visible: true, title_ne: 'सूचना', title_en: 'Notices' },
    ];

    const muniWard = cleanMunicipality
      ? cleanWardNumber
        ? `${cleanMunicipality}-${cleanWardNumber}`
        : cleanMunicipality
      : '';
    const storeAddressText = [muniWard, cleanDistrict].filter(Boolean).join(', ');
    const pickupAddressText = [cleanToleAddress, muniWard, cleanDistrict].filter(Boolean).join(', ');

    await sb.from('stores').insert({
      cooperative_id: coopId,
      store_name_ne: resolvedNames.requestedStoreName || resolvedNames.nameNe,
      store_name_en: resolvedNames.nameEn,
      logo_url: savedLogoUrl || '/images/hero-nepal-cooperative.jpg',
      banner_url: '/images/hero-nepal-cooperative.jpg',
      contact_phone: normalizedPhone,
      contact_email: cleanEmail,
      address_text: storeAddressText,
      sections_json: defaultSections,
      is_published: false,
    });

    await sb.from('delivery_configs').insert({
      cooperative_id: coopId,
      delivery_areas_json: cleanDistrict ? [cleanDistrict, 'काठमाडौँ उपत्यका'] : ['काठमाडौँ उपत्यका'],
      default_fee_npr: 120,
      free_delivery_threshold_npr: 2500,
      minimum_order_npr: 300,
      pickup_enabled: true,
      pickup_address_ne: pickupAddressText,
    });

    if (initialStatus === 'pending_review' && coopId) {
      await ensureEarlyAccessTrial(sb, coopId);
    }

    const cleanCoopNameNe = resolvedNames.nameNe;
    const cleanCoopNameEn = resolvedNames.nameEn;
    const districtSuffix = cleanDistrict ? ` (${cleanDistrict})` : '';
    await notifySuperAdmins({
      type: initialStatus === 'pending_review' ? 'coop_pending_review' : 'coop_registered',
      titleNe:
        initialStatus === 'pending_review'
          ? 'नयाँ स्व-घोषित संस्था दर्ता (पोस्ट-रिव्यू)'
          : 'नयाँ संस्था दर्ता (OTP बाँकी)',
      titleEn:
        initialStatus === 'pending_review'
          ? 'New Self-Listed Organization (Post-Review)'
          : 'New Organization Registered (OTP Pending)',
      bodyNe: `${cleanCoopNameNe}${districtSuffix} दर्ता भएको छ${initialStatus === 'pending_review' ? ' — तुरुन्त लाइभयोग्य (स्व-घोषित), कागजात जाँच बाँकी।' : ' (मोबाइल OTP प्रतीक्षारत)।'}`,
      bodyEn: `${cleanCoopNameEn}${districtSuffix} registered (${initialStatus === 'pending_review' ? 'self-listed, post-review pending' : 'OTP pending'}).`,
      actionUrl: '/super-admin?tab=cooperatives',
      smsText: `Sahakari Bazar Nepal Alert: New Organization ${cleanCoopNameEn.replace(/\./g, ' ').replace(/\s+/g, ' ').trim()} (${normalizedPhone}) registered`,
      smsPurpose: 'admin_alert_coop_registered',
      cooperativeId: coopId,
    });

    await writeAuditLog({
      actorUserId: userId,
      actorRole: 'cooperative_admin',
      cooperativeId: coopId,
      action: isUpgradingBuyer ? 'buyer_upgraded_to_cooperative' : 'cooperative_registered',
      entityType: 'cooperative',
      entityId: coopId,
      metadata: {
        status: initialStatus,
        registrationNumber: cleanRegNo,
        upgradedFromBuyer: isUpgradingBuyer,
        onboardingFlow: 'name_phone_otp',
      },
      ipAddress: req.ip,
    });

    let otpResult = null;
    if (initialStatus === 'pending_otp') {
      otpResult = await issueOtp({
        phone: normalizedPhone,
        purpose: 'coop_registration',
        ipAddress: req.ip,
      });
    }

    if (pendingOtpRecordId) {
      await consumeOtpRecord(pendingOtpRecordId);
    }

    await createSession(userId, req, res);
    res.status(201).json({ cooperative: coopRow, otpResult, upgradedFromBuyer: isUpgradingBuyer });
  } catch (err) {
    if (userId && !coopId) {
      if (isUpgradingBuyer && previousBuyerProfile) {
        await sb
          .from('profiles')
          .update({
            role: 'buyer',
            full_name: previousBuyerProfile.full_name,
            full_name_ne: previousBuyerProfile.full_name_ne,
            phone: previousBuyerProfile.phone,
            email: previousBuyerProfile.email,
            phone_verified_at: previousBuyerProfile.phone_verified_at,
          })
          .eq('id', userId);
        await sb.auth.admin.updateUserById(userId, {
          user_metadata: {
            full_name: previousBuyerProfile.full_name,
            role: 'buyer',
          },
        });
      } else {
        await sb.auth.admin.deleteUser(userId);
      }
    }
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'DUPLICATE_REG_NUMBER') {
      return res.status(400).json({
        error: 'यो सहकारी दर्ता नम्बर पहिले नै अर्को सहकारीमा दर्ता भइसकेको छ।',
        code: 'DUPLICATE_REG_NUMBER',
      });
    }
    if (msg === 'DUPLICATE_USER' || msg === 'DUPLICATE' || msg.includes('duplicate')) {
      return res.status(isUpgradingBuyer ? 400 : 409).json({
        error: isUpgradingBuyer
          ? 'यो मोबाइल नम्बर वा इमेल अर्को खातामा दर्ता भइसकेको छ।'
          : 'यो मोबाइल नम्बर वा इमेल पहिले नै खातामा दर्ता भइसकेको छ। यदि तपाईंले पहिले क्रेता (Buyer) खाता खोल्नुभएको हो भने, पहिले सोही खातामा लगइन गरी यही पेजबाट सहकारी खातामा स्तरोन्नति (Upgrade) गर्न सक्नुहुन्छ।',
        code: isUpgradingBuyer ? 'DUPLICATE_CONTACT' : 'EXISTING_ACCOUNT_LOGIN_TO_UPGRADE',
      });
    }
    return res.status(500).json({ error: 'सहकारी दर्ता प्रक्रियामा त्रुटि भयो।' });
  }
});

cooperativesRouter.post('/verify-otp', requireAuth, async (req, res) => {
  const { code } = req.body || {};
  if (!code) {
    return res.status(400).json({ error: 'OTP कोड आवश्यक छ।' });
  }

  const sb = requireSupabaseAdmin();
  const { data: coop } = await sb
    .from('cooperatives')
    .select('id, contact_phone, status, name_ne, name_en, district')
    .eq('owner_user_id', req.authUser!.id)
    .limit(1)
    .maybeSingle();

  if (!coop) {
    return res.status(404).json({ error: 'सहकारी फेला परेन।' });
  }

  const check = await verifyOtpCode({
    phone: coop.contact_phone,
    purpose: 'coop_registration',
    code: String(code),
  });
  if (!check.valid) {
    return res.status(400).json({ error: check.error });
  }

  const nowIso = new Date().toISOString();
  await Promise.all([
    sb.from('cooperatives').update({ status: 'pending_review', otp_verified_at: nowIso }).eq('id', coop.id),
    sb.from('profiles').update({ phone_verified_at: nowIso }).eq('id', req.authUser!.id),
    sb.from('cooperative_status_history').insert({
      cooperative_id: coop.id,
      from_status: coop.status,
      to_status: 'pending_review',
      reason: 'Mobile OTP verified — self-listed instant-live enabled',
      changed_by: req.authUser!.id,
    }),
  ]);

  await ensureEarlyAccessTrial(sb, String(coop.id));

  await notifySuperAdmins({
    type: 'coop_pending_review',
    titleNe: 'OTP प्रमाणित — स्व-घोषित पसल लाइभयोग्य',
    titleEn: 'OTP Verified — Self-Listed Store Ready to Go Live',
    bodyNe: `${coop.name_ne} (${coop.district}) ले मोबाइल OTP प्रमाणित गर्यो। अब संस्थाले तुरुन्त पसल/उत्पादन लाइभ गर्न सक्छ (कागजात जाँच बाँकी)।`,
    bodyEn: `${coop.name_en} (${coop.district}) verified OTP and can now publish as self-listed pending optional document verification.`,
    actionUrl: '/super-admin?tab=cooperatives',
    cooperativeId: coop.id,
  });

  res.json({ ok: true, status: 'pending_review', instantLiveEnabled: true });
});

cooperativesRouter.get('/my-status', requireAuth, async (req, res) => {
  if (!req.authUser?.cooperative_id) {
    return res.json({ cooperative: null });
  }
  const sb = requireSupabaseAdmin();
  const [coopRes, histRes, docsRes] = await Promise.all([
    sb.from('cooperatives').select('*').eq('id', req.authUser.cooperative_id).maybeSingle(),
    sb
      .from('cooperative_status_history')
      .select('*')
      .eq('cooperative_id', req.authUser.cooperative_id)
      .order('created_at', { ascending: false }),
    sb.from('cooperative_documents').select('*').eq('cooperative_id', req.authUser.cooperative_id),
  ]);

  const documents = await Promise.all(
    (docsRes.data || []).map(async (d: Record<string, unknown>) => ({
      ...d,
      file_url: await resolveDocumentAccessUrl(String(d.file_url || '')),
    }))
  );

  res.json({
    cooperative: coopRes.data,
    history: histRes.data || [],
    documents,
  });
});
