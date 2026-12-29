import { Router } from 'express';
import {
  consumeRateLimit,
  createSession,
  destroySession,
  rateLimit,
  requireAuth,
  writeAuditLog,
} from '../auth.ts';
import { isAkashSmsConfigured, isValidNepalMobile, issueOtp, normalizeNepalPhone, verifyOtpCode } from '../akash-sms.ts';
import {
  createSupabaseAuthUser,
  getSupabaseAdminClient,
  requireSupabaseAdmin,
  verifySupabaseUserPassword,
} from '../supabase-admin.ts';
import { notifySuperAdmins } from '../services/notifications.ts';
import { validateNewPassword } from '../services/password-policy.ts';

export const authRouter = Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function findProfileByIdentifier(
  sb: ReturnType<typeof requireSupabaseAdmin>,
  rawIdentifier: string,
  columns = '*'
): Promise<Record<string, unknown> | null> {
  const rawId = rawIdentifier.trim();
  if (!rawId || rawId.length > 160) return null;

  if (rawId.includes('@')) {
    const cleanEmail = rawId.toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) return null;
    const { data } = await sb.from('profiles').select(columns).eq('email', cleanEmail).limit(1).maybeSingle();
    return (data as unknown as Record<string, unknown> | null) ?? null;
  }

  const normalizedPhone = normalizeNepalPhone(rawId);
  if (isValidNepalMobile(normalizedPhone)) {
    const { data } = await sb.from('profiles').select(columns).eq('phone', normalizedPhone).limit(1).maybeSingle();
    return (data as unknown as Record<string, unknown> | null) ?? null;
  }

  return null;
}

authRouter.get('/bootstrap-status', async (_req, res) => {
  try {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      return res.json({
        hasSuperAdmin: false,
        smsConfigured: isAkashSmsConfigured(),
        supabaseConfigured: false,
      });
    }
    const { count } = await sb
      .from('platform_administrators')
      .select('*', { count: 'exact', head: true })
      .eq('is_active', true);

    res.json({
      hasSuperAdmin: (count || 0) > 0,
      smsConfigured: isAkashSmsConfigured(),
      supabaseConfigured: true,
    });
  } catch (err) {
    console.error('[bootstrap-status] Error:', err);
    res.status(500).json({ error: 'डेटाबेस जडान जाँच गर्न असफल भयो।' });
  }
});

authRouter.post('/bootstrap-admin', rateLimit('bootstrap', 5, 15 * 60 * 1000), async (req, res) => {
  const { fullName, email, phone, password, bootstrapSecret } = req.body || {};
  const sb = requireSupabaseAdmin();

  const { count: existingAdmins } = await sb
    .from('platform_administrators')
    .select('*', { count: 'exact', head: true })
    .eq('is_active', true);

  const envSecret = process.env.SUPER_ADMIN_BOOTSTRAP_SECRET?.trim();
  if ((existingAdmins || 0) > 0) {
    if (!envSecret || bootstrapSecret !== envSecret) {
      return res.status(403).json({
        error: 'प्लेटफर्म सुपर एडमिन पहिले नै सेटअप भइसकेको छ।',
      });
    }
  } else if (envSecret && bootstrapSecret !== envSecret) {
    return res.status(403).json({ error: 'अमान्य बुटस्ट्र्याप गोप्य कुञ्जी।' });
  }

  if (!fullName || !email || !password) {
    return res.status(400).json({
      error: 'पूरा नाम, इमेल र कम्तीमा ८ अक्षरको बलियो पासवर्ड आवश्यक छ।',
    });
  }
  const adminPassCheck = validateNewPassword(password);
  if (!adminPassCheck.valid) {
    return res.status(400).json({ error: adminPassCheck.error });
  }

  const normalizedPhone = phone ? normalizeNepalPhone(String(phone)) : null;

  let userId: string;
  try {
    const created = await createSupabaseAuthUser({
      email: String(email).trim().toLowerCase(),
      phone: normalizedPhone,
      password: String(password),
      fullName: String(fullName).trim(),
      fullNameNe: String(fullName).trim(),
      role: 'super_admin',
      phoneVerifiedAt: new Date().toISOString(),
    });
    userId = created.id;

    const { error: adminErr } = await sb.from('platform_administrators').insert({
      user_id: userId,
      title: 'Platform Super Administrator',
      is_active: true,
    });
    if (adminErr) {
      await sb.auth.admin.deleteUser(userId);
      throw new Error(adminErr.message);
    }

    await writeAuditLog({
      actorUserId: userId,
      actorRole: 'super_admin',
      action: 'super_admin_provisioned',
      entityType: 'user',
      entityId: userId,
      ipAddress: req.ip,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return res.status(400).json({
      error: msg === 'DUPLICATE_USER' ? 'यो इमेल वा फोन पहिले नै दर्ता छ।' : 'सुपर एडमिन सिर्जना गर्न सकिएन।',
    });
  }

  await createSession(userId, req, res);
  const { data: user } = await sb
    .from('profiles')
    .select('id, full_name, full_name_ne, email, phone, role, preferred_language')
    .eq('id', userId)
    .single();

  res.status(201).json({ user });
});

authRouter.post('/otp/request', rateLimit('otp_req', 5, 10 * 60 * 1000), async (req, res) => {
  const { phone, purpose } = req.body || {};
  const allowedPurposes = ['coop_registration', 'login', 'guest_checkout', 'phone_change'];
  if (!phone || !allowedPurposes.includes(purpose)) {
    return res.status(400).json({ error: 'मान्य मोबाइल नम्बर र उद्देश्य आवश्यक छ।' });
  }

  // Save SMS tokens: for login OTP, never send an SMS if no active account matches that mobile number.
  // Return a uniform response to prevent phone-number enumeration.
  if (purpose === 'login') {
    const normalizedPhone = normalizeNepalPhone(String(phone));
    if (!isValidNepalMobile(normalizedPhone)) {
      return res.status(400).json({ error: 'अमान्य नेपाली मोबाइल नम्बर (९८/९७/९६ बाट सुरु हुने १० अंक आवश्यक)।' });
    }
    const sb = requireSupabaseAdmin();
    const { data: matchedUser } = await sb
      .from('profiles')
      .select('id, is_active')
      .eq('phone', normalizedPhone)
      .limit(1)
      .maybeSingle();

    if (!matchedUser || !matchedUser.is_active) {
      return res.json({
        ok: true,
        genericNotice: true,
        smsSent: false,
        cooldownSeconds: 90,
        expiresInSeconds: 300,
      });
    }
  }

  const result = await issueOtp({
    phone: String(phone),
    purpose,
    ipAddress: req.ip,
  });
  if (!result.ok) {
    return res.status(result.statusCode || 400).json(result);
  }
  res.json(result);
});

authRouter.post('/otp/verify', rateLimit('otp_ver', 12, 10 * 60 * 1000), async (req, res) => {
  const { phone, purpose, code } = req.body || {};
  if (!phone || !purpose || !code) {
    return res.status(400).json({ error: 'मोबाइल नम्बर र OTP कोड आवश्यक छ।' });
  }
  const check = await verifyOtpCode({ phone: String(phone), purpose, code: String(code) });
  if (!check.valid) {
    return res.status(400).json({ verified: false, error: check.error });
  }
  res.json({ verified: true });
});

authRouter.post('/register-buyer', rateLimit('reg_buyer', 10, 15 * 60 * 1000), async (req, res) => {
  const { fullName, email, phone, password, hpField } = req.body || {};
  if (typeof hpField === 'string' && hpField.trim().length > 0) {
    return res.status(400).json({ error: 'अमान्य अनुरोध।' });
  }
  if (!fullName || String(fullName).trim().length < 2 || !password || (!email && !phone)) {
    return res.status(400).json({ error: 'नाम, इमेल वा फोन र कम्तीमा ८ अक्षरको बलियो पासवर्ड आवश्यक छ।' });
  }
  const buyerPassCheck = validateNewPassword(password);
  if (!buyerPassCheck.valid) {
    return res.status(400).json({ error: buyerPassCheck.error });
  }

  const normalizedPhone = phone ? normalizeNepalPhone(String(phone)) : null;
  if (phone && !isValidNepalMobile(normalizedPhone || '')) {
    return res.status(400).json({ error: 'मान्य नेपाली मोबाइल नम्बर प्रविष्ट गर्नुहोस् (९८/९७ बाट सुरु हुने १० अंक)।' });
  }

  const cleanEmail = email ? String(email).trim().toLowerCase() : null;
  if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
    return res.status(400).json({ error: 'मान्य इमेल ठेगाना प्रविष्ट गर्नुहोस्।' });
  }

  const globalAllowed = await consumeRateLimit('reg_buyer_global', 'platform', 60, 60 * 60 * 1000);
  if (!globalAllowed) {
    return res.status(429).json({ error: 'अत्यधिक दर्ता अनुरोध। कृपया केही समयपछि पुनः प्रयास गर्नुहोस्।' });
  }

  const sb = requireSupabaseAdmin();

  let userId: string;
  try {
    const created = await createSupabaseAuthUser({
      email: cleanEmail,
      phone: normalizedPhone,
      password: String(password),
      fullName: String(fullName).trim(),
      fullNameNe: String(fullName).trim(),
      role: 'buyer',
    });
    userId = created.id;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return res.status(400).json({
      error: msg === 'DUPLICATE_USER' ? 'यो इमेल वा मोबाइल नम्बर पहिले नै प्रयोगमा छ।' : 'खाता दर्ता असफल भयो।',
    });
  }

  await createSession(userId, req, res);
  const { data: user } = await sb
    .from('profiles')
    .select('id, full_name, full_name_ne, email, phone, phone_verified_at, role, preferred_language')
    .eq('id', userId)
    .single();

  const cleanName = String(fullName).trim();
  const contact = normalizedPhone || cleanEmail || 'New Buyer';
  await notifySuperAdmins({
    type: 'new_buyer_registered',
    titleNe: 'नयाँ क्रेता खाता दर्ता',
    titleEn: 'New Buyer Registered',
    bodyNe: `${cleanName} (${contact}) ले क्रेता खाता खोल्नुभएको छ।`,
    bodyEn: `${cleanName} (${contact}) created a new buyer account.`,
    actionUrl: '/super-admin?tab=users',
  });

  res.status(201).json({ user });
});

authRouter.post('/login', rateLimit('login', 15, 10 * 60 * 1000), async (req, res) => {
  const { identifier, password, otpCode, mode } = req.body || {};
  if (!identifier) {
    return res.status(400).json({ error: 'इमेल वा मोबाइल नम्बर प्रविष्ट गर्नुहोस्।' });
  }

  const sb = requireSupabaseAdmin();
  const rawId = String(identifier).trim();
  const user = await findProfileByIdentifier(sb, rawId, '*');

  const logAttempt = async (success: boolean, reason?: string) => {
    await sb.from('login_activities').insert({
      user_id: user ? String(user.id) : null,
      identifier: rawId,
      success,
      ip_address: req.ip || null,
      user_agent: req.get('user-agent')?.slice(0, 200) || null,
      failure_reason: reason ?? null,
    });
  };

  if (!user || !user.is_active) {
    await logAttempt(false, 'user_not_found_or_inactive');
    return res.status(401).json({ error: 'गलत इमेल/फोन वा पासवर्ड।' });
  }

  const currentIp = req.ip || null;
  const currentUa = req.get('user-agent')?.slice(0, 200) || null;

  if (mode === 'otp') {
    if (!user.phone || !otpCode) {
      return res.status(400).json({ error: 'OTP लगइनका लागि दर्ता भएको मोबाइल नम्बर र कोड आवश्यक छ।' });
    }
    const otpCheck = await verifyOtpCode({
      phone: String(user.phone),
      purpose: 'login',
      code: String(otpCode),
    });
    if (!otpCheck.valid) {
      await logAttempt(false, 'invalid_otp');
      return res.status(401).json({ error: otpCheck.error || 'गलत OTP कोड।' });
    }
  } else {
    // Per-account failed password lockout (0 SMS cost): block after 8 failures in the last 15 min
    const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { data: recentLogs } = await sb
      .from('login_activities')
      .select('success, created_at, failure_reason')
      .eq('user_id', String(user.id))
      .gt('created_at', fifteenMinAgo)
      .order('created_at', { ascending: false })
      .limit(20);

    let consecutivePasswordFailures = 0;
    for (const row of recentLogs || []) {
      if (row.success) break;
      if (row.failure_reason === 'invalid_password') {
        consecutivePasswordFailures += 1;
      }
    }
    if (consecutivePasswordFailures >= 8) {
      await logAttempt(false, 'account_locked_password');
      return res.status(429).json({
        error: 'धेरै पटक गलत पासवर्ड हालिएकोले सुरक्षा कारणले पासवर्ड लगइन १५ मिनेटका लागि अस्थायी रूपमा रोकिएको छ। कृपया केही समयपछि वा OTP बाट प्रयास गर्नुहोस्।',
      });
    }

    if (!password || !(await verifySupabaseUserPassword(String(user.id), String(password)))) {
      await logAttempt(false, 'invalid_password');
      return res.status(401).json({ error: 'गलत इमेल/फोन वा पासवर्ड।' });
    }
  }

  // Zero-SMS in-app new-device login alert for cooperative admins, staff, and super admins
  if (
    user.role === 'cooperative_admin' ||
    user.role === 'cooperative_staff' ||
    user.role === 'super_admin'
  ) {
    try {
      const { data: prevLogins } = await sb
        .from('login_activities')
        .select('ip_address, user_agent')
        .eq('user_id', String(user.id))
        .eq('success', true)
        .order('created_at', { ascending: false })
        .limit(10);

      if (prevLogins && prevLogins.length > 0) {
        const recognized = prevLogins.some(
          (row) => row.ip_address === currentIp && row.user_agent === currentUa
        );
        if (!recognized) {
          await sb.from('notifications').insert({
            recipient_user_id: String(user.id),
            type: 'security_new_device_login',
            title_ne: 'नयाँ डिभाइसबाट लगइन भयो',
            title_en: 'New Device Sign-In Detected',
            body_ne: `तपाईंको खातामा नयाँ डिभाइस वा स्थान (${currentIp || 'अज्ञात IP'}) बाट लगइन भएको छ। यदि यो तपाईं होइन भने तुरुन्त पासवर्ड परिवर्तन गर्नुहोस्।`,
            body_en: `Your account was signed in from a new device or IP (${currentIp || 'unknown'}). Change your password if this was not you.`,
            action_url: user.role === 'super_admin' ? '/super-admin' : '/cooperative',
          });
        }
      }
    } catch {
      // Non-blocking security alert safeguard
    }
  }

  await logAttempt(true);
  await createSession(String(user.id), req, res);

  let cooperative: Record<string, unknown> | null = null;
  if (user.role === 'cooperative_admin' || user.role === 'cooperative_staff') {
    const { data: owned } = await sb
      .from('cooperatives')
      .select('id, slug, name_ne, name_en, status, logo_url')
      .eq('owner_user_id', String(user.id))
      .limit(1)
      .maybeSingle();

    if (owned) {
      cooperative = owned;
    } else {
      const { data: staff } = await sb
        .from('cooperative_staff')
        .select('cooperatives:cooperative_id (id, slug, name_ne, name_en, status, logo_url)')
        .eq('user_id', String(user.id))
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();
      if (staff?.cooperatives) {
        cooperative = (Array.isArray(staff.cooperatives) ? staff.cooperatives[0] : staff.cooperatives) as Record<
          string,
          unknown
        >;
      }
    }
  }

  res.json({
    user: {
      id: user.id,
      full_name: user.full_name,
      full_name_ne: user.full_name_ne,
      email: user.email,
      phone: user.phone,
      phone_verified_at: user.phone_verified_at ?? null,
      role: user.role,
      preferred_language: user.preferred_language,
    },
    cooperative,
  });
});

authRouter.post('/password-reset/request', rateLimit('pwd_reset_req', 8, 10 * 60 * 1000), async (req, res) => {
  const { identifier } = req.body || {};
  if (!identifier || !String(identifier).trim()) {
    return res.status(400).json({ error: 'कृपया दर्ता भएको इमेल वा मोबाइल नम्बर प्रविष्ट गर्नुहोस्।' });
  }

  const sb = requireSupabaseAdmin();
  const rawId = String(identifier).trim();
  const user = await findProfileByIdentifier(sb, rawId, 'id, email, phone, role, is_active');

  // Uniform generic response to prevent account/phone/role enumeration.
  // Also block SMS-OTP reset for super_admin to prevent SIM-swap privilege takeover.
  if (!user || !user.is_active || !user.phone || user.role === 'super_admin') {
    if (user && user.role === 'super_admin') {
      await writeAuditLog({
        actorUserId: String(user.id),
        actorRole: 'super_admin',
        action: 'super_admin_otp_reset_blocked',
        entityType: 'user',
        entityId: String(user.id),
        ipAddress: req.ip,
      });
    }
    return res.json({
      ok: true,
      genericNotice: true,
      expiresInSeconds: 300,
    });
  }

  const otpRes = await issueOtp({
    phone: String(user.phone),
    purpose: 'login',
    codeScope: 'password_reset',
    ipAddress: req.ip,
  });

  if (!otpRes.ok) {
    return res.status(otpRes.statusCode || 429).json({
      error: otpRes.error || 'OTP पठाउन सकिएन। कृपया केही बेरपछि पुनः प्रयास गर्नुहोस्।',
      cooldownSeconds: otpRes.cooldownSeconds,
      heldForReview: otpRes.heldForReview,
      smsSent: false,
    });
  }

  res.json({
    ok: true,
    genericNotice: true,
    smsConfigured: otpRes.smsConfigured,
    smsSent: otpRes.smsSent,
    expiresInSeconds: otpRes.expiresInSeconds,
    ...(otpRes.localOtpNotice ? { localOtpNotice: otpRes.localOtpNotice } : {}),
  });
});

authRouter.post('/password-reset/confirm', rateLimit('pwd_reset_conf', 10, 10 * 60 * 1000), async (req, res) => {
  const { identifier, otpCode, newPassword, bootstrapSecret } = req.body || {};
  if (!identifier || !otpCode || !newPassword) {
    return res.status(400).json({ error: 'इमेल/फोन, OTP कोड र नयाँ पासवर्ड सबै आवश्यक छन्।' });
  }

  const resetPassCheck = validateNewPassword(newPassword);
  if (!resetPassCheck.valid) {
    return res.status(400).json({ error: resetPassCheck.error });
  }

  const sb = requireSupabaseAdmin();
  const rawId = String(identifier).trim();
  const user = await findProfileByIdentifier(sb, rawId, '*');

  if (!user || !user.is_active || !user.phone) {
    return res.status(400).json({ error: 'अमान्य अनुरोध वा OTP कोड।' });
  }

  if (user.role === 'super_admin') {
    const envSecret = process.env.SUPER_ADMIN_BOOTSTRAP_SECRET?.trim();
    if (!envSecret || bootstrapSecret !== envSecret) {
      return res.status(403).json({
        error: 'सुपर एडमिन खाताको पासवर्ड सुरक्षा कारणले SMS OTP बाट रिसेट गर्न मिल्दैन। कृपया प्रशासक कन्सोलबाट पुनःस्थापना गर्नुहोस्।',
      });
    }
  }

  const otpCheck = await verifyOtpCode({
    phone: String(user.phone),
    purpose: 'login',
    codeScope: 'password_reset',
    code: String(otpCode),
  });

  if (!otpCheck.valid) {
    return res.status(400).json({ error: otpCheck.error || 'गलत वा म्याद समाप्त OTP कोड।' });
  }

  const { error: authUpdateErr } = await sb.auth.admin.updateUserById(String(user.id), {
    password: String(newPassword),
    phone_confirm: true,
  });

  if (authUpdateErr) {
    return res.status(500).json({ error: 'पासवर्ड अद्यावधिक गर्न असफल भयो।' });
  }

  const verifiedAt = user.phone_verified_at || new Date().toISOString();
  await Promise.all([
    sb
      .from('profiles')
      .update({
        phone_verified_at: verifiedAt,
      })
      .eq('id', String(user.id)),
    sb.from('sessions').delete().eq('user_id', String(user.id)),
  ]);

  await writeAuditLog({
    actorUserId: String(user.id),
    actorRole: String(user.role),
    action: 'password_reset_via_otp',
    entityType: 'user',
    entityId: String(user.id),
    ipAddress: req.ip,
  });

  await createSession(String(user.id), req, res);

  let cooperative: Record<string, unknown> | null = null;
  if (user.role === 'cooperative_admin' || user.role === 'cooperative_staff') {
    const { data: owned } = await sb
      .from('cooperatives')
      .select('id, slug, name_ne, name_en, status, logo_url')
      .eq('owner_user_id', String(user.id))
      .limit(1)
      .maybeSingle();
    if (owned) cooperative = owned;
  }

  res.json({
    ok: true,
    user: {
      id: user.id,
      full_name: user.full_name,
      full_name_ne: user.full_name_ne,
      email: user.email,
      phone: user.phone,
      phone_verified_at: verifiedAt,
      role: user.role,
      preferred_language: user.preferred_language,
    },
    cooperative,
  });
});

authRouter.post('/logout', async (req, res) => {
  await destroySession(req, res);
  res.json({ ok: true });
});

authRouter.get('/me', async (req, res) => {
  const sb = getSupabaseAdminClient();
  if (!req.authUser || !sb) {
    return res.json({ user: null, cooperative: null, unreadNotifications: 0 });
  }
  let cooperative = null;
  if (req.authUser.cooperative_id) {
    const { data } = await sb
      .from('cooperatives')
      .select('id, slug, name_ne, name_en, status, logo_url, province, district')
      .eq('id', req.authUser.cooperative_id)
      .maybeSingle();
    cooperative = data;
  }

  let notifQuery = sb
    .from('notifications')
    .select('*', { count: 'exact', head: true })
    .eq('is_read', false);

  if (req.authUser.cooperative_id) {
    notifQuery = notifQuery.or(`recipient_user_id.eq.${req.authUser.id},cooperative_id.eq.${req.authUser.cooperative_id}`);
  } else {
    notifQuery = notifQuery.eq('recipient_user_id', req.authUser.id);
  }
  const { count } = await notifQuery;

  res.json({
    user: req.authUser,
    cooperative,
    unreadNotifications: count || 0,
  });
});

authRouter.patch('/language', requireAuth, async (req, res) => {
  const sb = requireSupabaseAdmin();
  const lang = req.body?.language === 'en' ? 'en' : 'ne';
  await sb.from('profiles').update({ preferred_language: lang }).eq('id', req.authUser!.id);
  res.json({ language: lang });
});
