import crypto from 'crypto';
import { getSessionSecret } from './auth.ts';
import { requireSupabaseAdmin } from './supabase-admin.ts';

export interface SmsSendResult {
  configured: boolean;
  sent: boolean;
  status: 'sent' | 'failed' | 'unconfigured';
  message: string;
  providerResponse?: string;
}

const AKASH_API_URL = (
  process.env.AAKASH_SMS_ENDPOINT ||
  process.env.AKASH_SMS_API_URL ||
  'https://sms.aakashsms.com/sms/v3/send'
).trim();

function getAkashAuthToken(): string {
  return (
    process.env.AAKASH_SMS_AUTH_TOKEN ||
    process.env.AKASH_SMS_API_KEY ||
    ''
  ).trim();
}

export function isAkashSmsConfigured(): boolean {
  const key = getAkashAuthToken();
  return Boolean(key && key !== 'your-akash-sms-auth-token' && key !== 'your-aakash-sms-auth-token' && key !== 'MY_AKASH_SMS_KEY');
}

export function normalizeNepalPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('977') && digits.length === 13) {
    return digits.slice(3);
  }
  return digits;
}

export function isValidNepalMobile(phone: string): boolean {
  const normalized = normalizeNepalPhone(phone);
  return /^9[678]\d{8}$/.test(normalized);
}

export function formatSingleSegmentSms(rawText: string, maxLen = 158): string {
  // GSM-7 single SMS allows 160 ASCII/basic chars (Unicode drops limit to 70).
  // Normalize smart quotes/dashes and strip non-ASCII so every SMS stays within 1 SMS count.
  const ascii = String(rawText || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (ascii.length <= maxLen) return ascii;
  return `${ascii.slice(0, Math.max(0, maxLen - 3)).trimEnd()}...`;
}

export function sanitizeAlertSmsText(rawText: string, maxLen = 158): string {
  // Prevent Aakash SMS admin content review holds caused by emails, URLs, or dot-adjacent tokens.
  const cleaned = String(rawText || '')
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, '')
    .replace(/\bhttps?:\/\/\S+/gi, '')
    .replace(/\bwww\.\S+/gi, '')
    .replace(/\./g, ' ');
  return formatSingleSegmentSms(cleaned, maxLen);
}

function isHeldForReviewResponse(
  parsed: { error?: boolean; message?: string; data?: Record<string, unknown> } | null,
  rawText: string
): boolean {
  const msg = String(parsed?.message || '');
  const data = parsed?.data && typeof parsed.data === 'object' ? parsed.data : null;
  if (data && (data.url_review_batch_id || Number(data.pending_count || 0) > 0)) {
    return true;
  }
  return /admin content review|submitted for .*review|pending approval/i.test(msg || rawText);
}

export type OtpPurpose = 'coop_registration' | 'login' | 'guest_checkout' | 'phone_change';
export type OtpCodeScope = 'default' | 'password_reset';

export async function sendAkashSms(params: {
  to: string;
  text: string;
  purpose: string;
  cooperativeId?: string | null;
}): Promise<SmsSendResult & { heldForReview?: boolean }> {
  const sb = requireSupabaseAdmin();
  const normalizedPhone = normalizeNepalPhone(params.to);
  const authToken = getAkashAuthToken();
  const smsText = String(params.purpose || '').startsWith('admin_alert_')
    ? sanitizeAlertSmsText(params.text)
    : formatSingleSegmentSms(params.text);

  if (!isValidNepalMobile(normalizedPhone)) {
    return {
      configured: isAkashSmsConfigured(),
      sent: false,
      status: 'failed',
      message: 'Invalid Nepal mobile number.',
    };
  }

  if (!isAkashSmsConfigured() || !authToken) {
    await sb.from('sms_logs').insert({
      cooperative_id: params.cooperativeId ?? null,
      recipient_phone: normalizedPhone,
      purpose: params.purpose,
      provider: 'akash_sms',
      status: 'unconfigured',
      provider_response: `UNCONFIGURED | 1-SMS(${smsText.length}): ${smsText}`,
    });

    return {
      configured: false,
      sent: false,
      status: 'unconfigured',
      message: 'Akash SMS Auth Token is not configured on the server.',
    };
  }

  try {
    const formBody = new URLSearchParams({
      auth_token: authToken,
      to: normalizedPhone,
      text: smsText,
    });

    const response = await fetch(AKASH_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: formBody.toString(),
      signal: AbortSignal.timeout(12000),
    });

    const responseText = await response.text();
    let parsed: { error?: boolean; message?: string; data?: Record<string, unknown> } | null = null;
    try {
      parsed = JSON.parse(responseText) as { error?: boolean; message?: string; data?: Record<string, unknown> };
    } catch {
      parsed = null;
    }

    const heldForReview = isHeldForReviewResponse(parsed, responseText);
    const ok = response.ok && !heldForReview && (!parsed || parsed.error === false);

    await sb.from('sms_logs').insert({
      cooperative_id: params.cooperativeId ?? null,
      recipient_phone: normalizedPhone,
      purpose: params.purpose,
      provider: 'akash_sms',
      status: ok ? 'sent' : 'failed',
      provider_response: heldForReview
        ? `HELD_FOR_REVIEW | ${responseText.slice(0, 960)}`
        : responseText.slice(0, 1000),
    });

    return {
      configured: true,
      sent: ok,
      heldForReview,
      status: ok ? 'sent' : 'failed',
      message: ok
        ? parsed?.message || 'SMS dispatched via Akash SMS v3.'
        : heldForReview
        ? 'Aakash SMS placed this message under admin content review instead of sending immediately.'
        : parsed?.message || 'Akash SMS gateway rejected the request.',
      providerResponse: responseText,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Network error';
    await sb.from('sms_logs').insert({
      cooperative_id: params.cooperativeId ?? null,
      recipient_phone: normalizedPhone,
      purpose: params.purpose,
      provider: 'akash_sms',
      status: 'failed',
      provider_response: errMsg,
    });

    return {
      configured: true,
      sent: false,
      status: 'failed',
      message: `Akash SMS error: ${errMsg}`,
    };
  }
}

export function hashOtp(phone: string, code: string, scope: OtpCodeScope = 'default'): string {
  const normalized = normalizeNepalPhone(phone);
  const digest = crypto
    .createHmac('sha256', getSessionSecret())
    .update(scope === 'password_reset' ? `reset:${normalized}:${code}` : `${normalized}:${code}`)
    .digest('hex');
  return scope === 'password_reset' ? `reset:${digest}` : digest;
}

export async function issueOtp(params: {
  phone: string;
  purpose: OtpPurpose;
  codeScope?: OtpCodeScope;
  ipAddress?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  statusCode?: number;
  heldForReview?: boolean;
  cooldownSeconds?: number;
  smsConfigured: boolean;
  smsSent: boolean;
  localOtpNotice?: string;
  expiresInSeconds: number;
}> {
  const sb = requireSupabaseAdmin();
  const phone = normalizeNepalPhone(params.phone);
  const scope: OtpCodeScope = params.codeScope === 'password_reset' ? 'password_reset' : 'default';

  if (!isValidNepalMobile(phone)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'अमान्य नेपाली मोबाइल नम्बर (९८/९७/९६ बाट सुरु हुने १० अंक आवश्यक)।',
      smsConfigured: isAkashSmsConfigured(),
      smsSent: false,
      expiresInSeconds: 0,
    };
  }

  // Resend cooldown: 90 seconds (scoped so password_reset and login don't block each other's flow)
  const { data: recentRows } = await sb
    .from('otp_verifications')
    .select('created_at, code_hash')
    .eq('phone', phone)
    .eq('purpose', params.purpose)
    .order('created_at', { ascending: false })
    .limit(10);

  const matchingRecent = (recentRows || []).find((r) =>
    scope === 'password_reset'
      ? String(r.code_hash || '').startsWith('reset:')
      : !String(r.code_hash || '').startsWith('reset:')
  );

  if (matchingRecent) {
    const elapsedSec = (Date.now() - new Date(String(matchingRecent.created_at)).getTime()) / 1000;
    if (elapsedSec < 90) {
      return {
        ok: false,
        statusCode: 429,
        error: `कृपया ${Math.ceil(90 - elapsedSec)} सेकेन्ड पर्खनुहोस्।`,
        cooldownSeconds: Math.ceil(90 - elapsedSec),
        smsConfigured: isAkashSmsConfigured(),
        smsSent: false,
        expiresInSeconds: 0,
      };
    }
  }

  // Hourly rate limit: max 3 OTPs per phone per hour (protects SMS tokens)
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: hourlyCount } = await sb
    .from('otp_verifications')
    .select('*', { count: 'exact', head: true })
    .eq('phone', phone)
    .gt('created_at', oneHourAgo);

  if ((hourlyCount || 0) >= 3) {
    return {
      ok: false,
      statusCode: 429,
      error: 'अत्यधिक OTP अनुरोध। कृपया १ घण्टापछि पुनः प्रयास गर्नुहोस्।',
      smsConfigured: isAkashSmsConfigured(),
      smsSent: false,
      expiresInSeconds: 0,
    };
  }

  // Daily rate limit: max 5 OTPs per phone per 24 hours (prevents slow token drain)
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: dailyCount } = await sb
    .from('otp_verifications')
    .select('*', { count: 'exact', head: true })
    .eq('phone', phone)
    .gt('created_at', oneDayAgo);

  if ((dailyCount || 0) >= 5) {
    return {
      ok: false,
      statusCode: 429,
      error: 'आजको OTP सीमा (५ पटक) पूरा भएको छ। कृपया पासवर्ड प्रयोग गर्नुहोस् वा भोलि प्रयास गर्नुहोस्।',
      smsConfigured: isAkashSmsConfigured(),
      smsSent: false,
      expiresInSeconds: 0,
    };
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = hashOtp(phone, code, scope);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  const { data: insertedOtp, error: insertErr } = await sb
    .from('otp_verifications')
    .insert({
      phone,
      purpose: params.purpose,
      code_hash: codeHash,
      attempts: 0,
      max_attempts: 5,
      expires_at: expiresAt,
      ip_address: params.ipAddress ?? null,
    })
    .select('id')
    .single();

  if (insertErr || !insertedOtp) {
    return {
      ok: false,
      statusCode: 500,
      error: 'OTP सिर्जना गर्न सकिएन। कृपया पुनः प्रयास गर्नुहोस्।',
      smsConfigured: isAkashSmsConfigured(),
      smsSent: false,
      expiresInSeconds: 0,
    };
  }

  // Keep GSM-7 single segment and avoid dot-adjacent words that can look like URLs to spam filters
  const smsText = `Sahakari Bazar Nepal OTP: ${code} valid for 5 minutes Do not share`;
  const smsResult = await sendAkashSms({
    to: phone,
    text: smsText,
    purpose: scope === 'password_reset' ? 'password_reset' : params.purpose,
  });

  const isLocalDev = process.env.NODE_ENV !== 'production' && !process.env.VERCEL;

  if (!smsResult.configured && !isLocalDev) {
    await sb.from('otp_verifications').delete().eq('id', insertedOtp.id);
    return {
      ok: false,
      statusCode: 503,
      error: 'SMS सेवा अस्थायी रूपमा उपलब्ध छैन। कृपया केही समयपछि पुनः प्रयास गर्नुहोस्।',
      smsConfigured: false,
      smsSent: false,
      expiresInSeconds: 0,
    };
  }

  if (smsResult.configured && !smsResult.sent) {
    // Delete unsent OTP record so the user isn't locked in a 60s cooldown or penalized on hourly quota
    await sb.from('otp_verifications').delete().eq('id', insertedOtp.id);
    return {
      ok: false,
      statusCode: 502,
      heldForReview: smsResult.heldForReview,
      error: smsResult.heldForReview
        ? 'Aakash SMS ले यो सन्देश तत्काल नपठाई content review मा रोकेको छ। कृपया Aakash SMS सहायतामा OTP template स्वीकृत गराउनुहोस् वा केही समयपछि प्रयास गर्नुहोस्।'
        : 'SMS पठाउन सकिएन। कृपया केही समयपछि पुनः प्रयास गर्नुहोस्।',
      smsConfigured: true,
      smsSent: false,
      expiresInSeconds: 0,
    };
  }

  return {
    ok: true,
    smsConfigured: smsResult.configured,
    smsSent: smsResult.sent,
    cooldownSeconds: 90,
    expiresInSeconds: 300,
    ...(!smsResult.configured && isLocalDev
      ? {
          localOtpNotice: `Akash SMS Auth Token सेट गरिएको छैन। स्थानीय परीक्षण OTP: ${code}`,
        }
      : {}),
  };
}

export async function consumeOtpRecord(otpRecordId: string | null | undefined): Promise<void> {
  if (!otpRecordId) return;
  const sb = requireSupabaseAdmin();
  await sb
    .from('otp_verifications')
    .update({ verified_at: new Date().toISOString() })
    .eq('id', otpRecordId)
    .is('verified_at', null);
}

export async function verifyOtpCode(params: {
  phone: string;
  purpose: OtpPurpose;
  code: string;
  codeScope?: OtpCodeScope;
  consume?: boolean;
}): Promise<{ valid: boolean; error?: string; otpRecordId?: string }> {
  const sb = requireSupabaseAdmin();
  const phone = normalizeNepalPhone(params.phone);
  const scope: OtpCodeScope = params.codeScope === 'password_reset' ? 'password_reset' : 'default';
  const shouldConsume = params.consume !== false;

  const { data: records } = await sb
    .from('otp_verifications')
    .select('id, code_hash, attempts, max_attempts, expires_at')
    .eq('phone', phone)
    .eq('purpose', params.purpose)
    .is('verified_at', null)
    .order('created_at', { ascending: false })
    .limit(10);

  const record = (records || []).find((r) =>
    scope === 'password_reset'
      ? String(r.code_hash || '').startsWith('reset:')
      : !String(r.code_hash || '').startsWith('reset:')
  );

  if (!record) {
    return { valid: false, error: 'मान्य OTP फेला परेन। कृपया नयाँ कोड पठाउनुहोस्।' };
  }

  if (new Date(String(record.expires_at)).getTime() < Date.now()) {
    return { valid: false, error: 'OTP कोडको म्याद समाप्त भएको छ।' };
  }

  if (Number(record.attempts) >= Number(record.max_attempts)) {
    return { valid: false, error: 'अधिकतम प्रयास सीमा नाघ्यो। कृपया नयाँ OTP अनुरोध गर्नुहोस्।' };
  }

  const expectedHash = hashOtp(phone, params.code.trim(), scope);
  const matches =
    expectedHash.length === String(record.code_hash).length &&
    crypto.timingSafeEqual(Buffer.from(expectedHash), Buffer.from(String(record.code_hash)));

  if (!matches) {
    await sb
      .from('otp_verifications')
      .update({ attempts: Number(record.attempts) + 1 })
      .eq('id', record.id);
    return { valid: false, error: 'गलत OTP कोड।' };
  }

  if (shouldConsume) {
    await consumeOtpRecord(String(record.id));
  }

  return { valid: true, otpRecordId: String(record.id) };
}
