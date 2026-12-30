import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseJsonField } from '../supabase-admin.ts';

export interface CoopMemberPrivate {
  id: string;
  cooperative_id: string;
  member_code: string | null;
  name_ne: string;
  name_en: string;
  ward_or_village: string | null;
  district: string | null;
  phone: string | null; // PRIVATE: never return on public endpoints
  bio_ne: string | null;
  bio_en: string | null;
  photo_url: string | null;
  is_active: boolean;
  user_id?: string | null; // PRIVATE: linked account for self-upload portal
  account_status?: 'none' | 'pending' | 'active' | 'rejected'; // PRIVATE
  phone_verified_at?: string | null; // PRIVATE
  created_at: string;
  updated_at: string;
}

export interface CoopMemberPublic {
  id: string;
  name_ne: string;
  name_en: string;
  ward_or_village: string | null;
  district: string | null;
  bio_ne: string | null;
  bio_en: string | null;
  photo_url: string | null;
}

export interface ProductProducerMeta {
  type: 'cooperative' | 'member';
  member_id: string | null;
}

export interface MemberSubmissionMeta {
  status: 'pending_approval' | 'approved' | 'rejected';
  submitted_by_user_id: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  rejection_reason: string | null;
}

export interface MemberInviteConfig {
  cooperative_id: string;
  code: string;
  code_hash: string;
  enabled: boolean;
  is_custom?: boolean;
  require_join_approval: boolean;
  require_otp_verification: boolean;
  created_at: string;
  updated_at: string;
}

export interface MemberLinkEntry {
  cooperative_id: string;
  member_id: string;
  status: 'pending' | 'active' | 'rejected';
  joined_at: string;
  updated_at: string;
}

const KEY_PREFIX = 'coop_members:';
const INVITE_PREFIX = 'member_invite:';
const INVITE_TOKEN_PREFIX = 'member_invite_tok:';
const USER_LINKS_PREFIX = 'member_links:';

export function membersSettingKey(cooperativeId: string): string {
  return `${KEY_PREFIX}${cooperativeId}`;
}

export function memberInviteKey(cooperativeId: string): string {
  return `${INVITE_PREFIX}${cooperativeId}`;
}

export function hashInviteCode(code: string): string {
  return crypto.createHash('sha256').update(String(code || '').trim()).digest('hex');
}

export function memberInviteTokenKey(codeHash: string): string {
  return `${INVITE_TOKEN_PREFIX}${codeHash}`;
}

export function userMemberLinksKey(userId: string): string {
  return `${USER_LINKS_PREFIX}${userId}`;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function isSafeMemberPhotoUrl(val: string | null | undefined): boolean {
  if (!val) return false;
  const t = val.trim();
  if (!t) return false;
  if (t.startsWith('/') && !t.startsWith('//')) return true;
  if (t.startsWith('https://')) return true;
  if (t.startsWith('http://localhost') || t.startsWith('http://127.0.0.1')) return true;
  return false;
}

/**
 * Strips ALL private member attributes (phone, member_code, user_id, account_status)
 * before sending producer info to public storefront or product pages.
 */
export function toPublicMember(m: CoopMemberPrivate | null | undefined): CoopMemberPublic | null {
  if (!m || !m.is_active) return null;
  return {
    id: m.id,
    name_ne: m.name_ne,
    name_en: m.name_en,
    ward_or_village: m.ward_or_village || null,
    district: m.district || null,
    bio_ne: m.bio_ne || null,
    bio_en: m.bio_en || null,
    photo_url: isSafeMemberPhotoUrl(m.photo_url) ? m.photo_url : null,
  };
}

export function extractProducerMeta(aiDetailsJson: unknown): ProductProducerMeta {
  const obj = (parseJsonField(aiDetailsJson, {}) || {}) as Record<string, unknown>;
  const meta = obj.producer_meta as Record<string, unknown> | undefined;
  if (meta && meta.type === 'member' && typeof meta.member_id === 'string' && meta.member_id.trim()) {
    return { type: 'member', member_id: meta.member_id.trim() };
  }
  return { type: 'cooperative', member_id: null };
}

export function extractMemberSubmission(aiDetailsJson: unknown): MemberSubmissionMeta | null {
  const obj = (parseJsonField(aiDetailsJson, {}) || {}) as Record<string, unknown>;
  const sub = obj.member_submission as Record<string, unknown> | undefined;
  if (!sub || typeof sub !== 'object') return null;
  const status = String(sub.status || '');
  if (status !== 'pending_approval' && status !== 'approved' && status !== 'rejected') return null;
  return {
    status,
    submitted_by_user_id: sub.submitted_by_user_id ? String(sub.submitted_by_user_id) : null,
    submitted_at: sub.submitted_at ? String(sub.submitted_at) : null,
    reviewed_at: sub.reviewed_at ? String(sub.reviewed_at) : null,
    reviewed_by: sub.reviewed_by ? String(sub.reviewed_by) : null,
    rejection_reason: sub.rejection_reason ? String(sub.rejection_reason).slice(0, 400) : null,
  };
}

function parseMembersRows(cooperativeId: string, valueJson: unknown): CoopMemberPrivate[] {
  if (!valueJson) return [];
  const parsed = parseJsonField<{ members?: unknown[] }>(valueJson, {});
  const rawList = Array.isArray(parsed?.members) ? parsed.members : [];
  return rawList
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && (x as Record<string, unknown>).id))
    .map((m) => {
      const rawAcc = String(m.account_status || 'none');
      const account_status: 'none' | 'pending' | 'active' | 'rejected' =
        rawAcc === 'pending' || rawAcc === 'active' || rawAcc === 'rejected' ? rawAcc : 'none';
      return {
        id: String(m.id),
        cooperative_id: cooperativeId,
        member_code: m.member_code ? String(m.member_code).trim() : null,
        name_ne: String(m.name_ne || m.name_en || '').trim(),
        name_en: String(m.name_en || m.name_ne || '').trim(),
        ward_or_village: m.ward_or_village ? String(m.ward_or_village).trim() : null,
        district: m.district ? String(m.district).trim() : null,
        phone: m.phone ? String(m.phone).trim() : null,
        bio_ne: m.bio_ne ? String(m.bio_ne).trim() : null,
        bio_en: m.bio_en ? String(m.bio_en).trim() : null,
        photo_url: m.photo_url ? String(m.photo_url).trim() : null,
        is_active: m.is_active === undefined ? true : Boolean(m.is_active),
        user_id: m.user_id ? String(m.user_id).trim() : null,
        account_status,
        phone_verified_at: m.phone_verified_at ? String(m.phone_verified_at) : null,
        created_at: String(m.created_at || new Date().toISOString()),
        updated_at: String(m.updated_at || new Date().toISOString()),
      };
    })
    .filter((m) => Boolean(m.name_ne || m.name_en));
}

function nextMonotonicTimestamp(prevIso: string | null | undefined): string {
  const prevMs = prevIso ? Date.parse(prevIso) : 0;
  const nowMs = Date.now();
  return new Date(Math.max(nowMs, Number.isFinite(prevMs) ? prevMs + 1 : 0)).toISOString();
}

export async function listCoopMembers(
  sb: SupabaseClient,
  cooperativeId: string
): Promise<CoopMemberPrivate[]> {
  const { data } = await sb
    .from('platform_settings')
    .select('value_json')
    .eq('key', membersSettingKey(cooperativeId))
    .maybeSingle();
  return parseMembersRows(cooperativeId, data?.value_json);
}

export async function saveCoopMembers(
  sb: SupabaseClient,
  cooperativeId: string,
  members: CoopMemberPrivate[]
): Promise<void> {
  const key = membersSettingKey(cooperativeId);
  const ts = new Date().toISOString();
  const { error } = await sb.from('platform_settings').upsert(
    {
      key,
      value_json: { members, updated_at: ts },
      updated_at: ts,
    },
    { onConflict: 'key' }
  );
  if (error) {
    throw new Error(error.message || 'सदस्य विवरण सुरक्षित गर्न सकिएन।');
  }
}

/**
 * Optimistic Compare-And-Swap mutation for coop_members JSON list.
 * Retries safely when two members join or an admin updates simultaneously.
 */
export async function mutateCoopMembers<T>(
  sb: SupabaseClient,
  cooperativeId: string,
  mutator: (current: CoopMemberPrivate[]) => { next?: CoopMemberPrivate[]; result: T } | Promise<{ next?: CoopMemberPrivate[]; result: T }>,
  maxAttempts = 6
): Promise<T> {
  const key = membersSettingKey(cooperativeId);
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const { data, error: readErr } = await sb
      .from('platform_settings')
      .select('value_json, updated_at')
      .eq('key', key)
      .maybeSingle();
    if (readErr) {
      throw new Error(readErr.message || 'सदस्य विवरण पढ्न सकिएन।');
    }

    const current = parseMembersRows(cooperativeId, data?.value_json);
    const working = current.map((m) => ({ ...m }));
    const outcome = await mutator(working);

    if (!outcome.next) {
      return outcome.result;
    }

    const nextTs = nextMonotonicTimestamp(data?.updated_at ? String(data.updated_at) : null);
    const payload = { members: outcome.next, updated_at: nextTs };

    if (!data) {
      const { error: insErr } = await sb
        .from('platform_settings')
        .insert({ key, value_json: payload, updated_at: nextTs });
      if (!insErr) return outcome.result;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 20 + Math.floor(Math.random() * 60)));
        continue;
      }
      throw new Error(insErr.message || 'सदस्य विवरण सुरक्षित गर्न सकिएन।');
    }

    const { data: updated, error: updErr } = await sb
      .from('platform_settings')
      .update({ value_json: payload, updated_at: nextTs })
      .eq('key', key)
      .eq('updated_at', String(data.updated_at))
      .select('key')
      .maybeSingle();

    if (updErr) {
      throw new Error(updErr.message || 'सदस्य विवरण सुरक्षित गर्न सकिएन।');
    }
    if (updated) {
      return outcome.result;
    }

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 25 + Math.floor(Math.random() * 75)));
    }
  }
  throw new Error('एकै समयमा धेरै अनुरोध आयो। कृपया एक क्षणपछि पुनः प्रयास गर्नुहोस्।');
}

export async function getMemberInvite(
  sb: SupabaseClient,
  cooperativeId: string
): Promise<MemberInviteConfig | null> {
  const { data } = await sb
    .from('platform_settings')
    .select('value_json')
    .eq('key', memberInviteKey(cooperativeId))
    .maybeSingle();
  if (!data?.value_json) return null;
  const parsed = parseJsonField<Partial<MemberInviteConfig>>(data.value_json, {});
  if (!parsed?.code || !parsed?.code_hash) return null;
  return {
    cooperative_id: cooperativeId,
    code: String(parsed.code),
    code_hash: String(parsed.code_hash),
    enabled: parsed.enabled !== false,
    is_custom: Boolean(parsed.is_custom),
    require_join_approval: parsed.is_custom ? true : parsed.require_join_approval !== false,
    require_otp_verification: parsed.require_otp_verification !== false,
    created_at: String(parsed.created_at || new Date().toISOString()),
    updated_at: String(parsed.updated_at || new Date().toISOString()),
  };
}

export async function rotateMemberInvite(
  sb: SupabaseClient,
  cooperativeId: string,
  options?: { enabled?: boolean; requireJoinApproval?: boolean; requireOtpVerification?: boolean }
): Promise<MemberInviteConfig> {
  const existing = await getMemberInvite(sb, cooperativeId);
  if (existing?.code_hash) {
    await sb.from('platform_settings').delete().eq('key', memberInviteTokenKey(existing.code_hash));
  }
  const code = crypto.randomBytes(20).toString('base64url');
  const code_hash = hashInviteCode(code);
  const now = new Date().toISOString();
  const next: MemberInviteConfig = {
    cooperative_id: cooperativeId,
    code,
    code_hash,
    enabled: options?.enabled ?? existing?.enabled ?? true,
    is_custom: false,
    require_join_approval: options?.requireJoinApproval ?? existing?.require_join_approval ?? true,
    require_otp_verification: options?.requireOtpVerification ?? existing?.require_otp_verification ?? true,
    created_at: existing?.created_at || now,
    updated_at: now,
  };
  await sb.from('platform_settings').upsert(
    [
      { key: memberInviteKey(cooperativeId), value_json: next, updated_at: now },
      { key: memberInviteTokenKey(code_hash), value_json: { cooperative_id: cooperativeId, created_at: now }, updated_at: now },
    ],
    { onConflict: 'key' }
  );
  return next;
}

const RESERVED_INVITE_SLUGS = new Set([
  'admin', 'super-admin', 'login', 'logout', 'signup', 'register', 'auth', 'api',
  'marketplace', 'cooperatives', 'business', 'checkout', 'account', 'member-portal',
  'member-join', 'store', 'product', 'about', 'faq', 'terms', 'privacy', 'support',
  'help', 'coop', 'cooperative', 'sahakari', 'sahakaribazar', 'official', 'system',
  'test', 'demo', 'null', 'undefined', 'home', 'search', 'track-order',
]);

export function normalizeCustomInviteSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function setCustomMemberInviteSlug(
  sb: SupabaseClient,
  cooperativeId: string,
  rawSlug: string
): Promise<{ ok: true; invite: MemberInviteConfig } | { ok: false; status: number; error: string }> {
  const slug = normalizeCustomInviteSlug(rawSlug);
  if (slug.length < 4 || slug.length > 40 || !/^[a-z0-9][a-z0-9-]{2,38}[a-z0-9]$/.test(slug)) {
    return {
      ok: false,
      status: 400,
      error: 'कृपया अङ्ग्रेजी अक्षर (a-z), अङ्क (0-9) र ड्यास (-) मात्र प्रयोग गरी ४ देखि ४० अक्षरको नाम राख्नुहोस्।',
    };
  }
  if (RESERVED_INVITE_SLUGS.has(slug)) {
    return {
      ok: false,
      status: 400,
      error: 'यो नाम प्रणालीका लागि सुरक्षित राखिएको छ। कृपया अर्को नाम छान्नुहोस्।',
    };
  }

  const newHash = hashInviteCode(slug);
  const existing = await getMemberInvite(sb, cooperativeId);
  const { data: tokRow } = await sb
    .from('platform_settings')
    .select('value_json')
    .eq('key', memberInviteTokenKey(newHash))
    .maybeSingle();

  if (tokRow?.value_json) {
    const parsed = parseJsonField<{ cooperative_id?: string }>(tokRow.value_json, {});
    if (parsed?.cooperative_id && String(parsed.cooperative_id) !== cooperativeId) {
      return {
        ok: false,
        status: 409,
        error: 'यो नाम अर्को संस्थाले लिइसकेको छ। कृपया अलि फरक नाम राख्नुहोस् (जस्तै: नामको पछाडि जिल्ला वा वर्ष)।',
      };
    }
  }

  if (existing?.code_hash && existing.code_hash !== newHash) {
    await sb.from('platform_settings').delete().eq('key', memberInviteTokenKey(existing.code_hash));
  }

  const now = new Date().toISOString();
  const next: MemberInviteConfig = {
    cooperative_id: cooperativeId,
    code: slug,
    code_hash: newHash,
    enabled: existing?.enabled ?? true,
    is_custom: true,
    require_join_approval: true, // Always required on human-readable links
    require_otp_verification: existing?.require_otp_verification ?? true,
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  await sb.from('platform_settings').upsert(
    [
      { key: memberInviteKey(cooperativeId), value_json: next, updated_at: now },
      { key: memberInviteTokenKey(newHash), value_json: { cooperative_id: cooperativeId, created_at: now }, updated_at: now },
    ],
    { onConflict: 'key' }
  );
  return { ok: true, invite: next };
}

export async function resolveCoopIdByInviteCode(
  sb: SupabaseClient,
  code: string
): Promise<{ cooperativeId: string; invite: MemberInviteConfig } | null> {
  const trimmed = String(code || '').trim();
  if (!trimmed || trimmed.length < 4 || trimmed.length > 80) return null;

  const candidates = [trimmed];
  const lower = trimmed.toLowerCase();
  if (lower !== trimmed) candidates.push(lower);

  for (const cand of candidates) {
    const codeHash = hashInviteCode(cand);
    const { data } = await sb
      .from('platform_settings')
      .select('value_json')
      .eq('key', memberInviteTokenKey(codeHash))
      .maybeSingle();
    const parsed = data?.value_json ? parseJsonField<{ cooperative_id?: string }>(data.value_json, {}) : {};
    const coopId = parsed?.cooperative_id ? String(parsed.cooperative_id) : '';
    if (!coopId) continue;
    const invite = await getMemberInvite(sb, coopId);
    if (invite && invite.enabled && timingSafeEqualStr(invite.code_hash, codeHash)) {
      return { cooperativeId: coopId, invite };
    }
  }
  return null;
}

export async function listUserMemberLinks(
  sb: SupabaseClient,
  userId: string
): Promise<MemberLinkEntry[]> {
  const { data } = await sb
    .from('platform_settings')
    .select('value_json')
    .eq('key', userMemberLinksKey(userId))
    .maybeSingle();
  if (!data?.value_json) return [];
  const parsed = parseJsonField<{ memberships?: MemberLinkEntry[] }>(data.value_json, {});
  return Array.isArray(parsed?.memberships)
    ? parsed.memberships.filter((x) => x && x.cooperative_id && x.member_id)
    : [];
}

async function mutateUserMemberLinks(
  sb: SupabaseClient,
  userId: string,
  mutator: (current: MemberLinkEntry[]) => MemberLinkEntry[],
  maxAttempts = 5
): Promise<void> {
  const key = userMemberLinksKey(userId);
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const { data } = await sb
      .from('platform_settings')
      .select('value_json, updated_at')
      .eq('key', key)
      .maybeSingle();
    const parsed = data?.value_json ? parseJsonField<{ memberships?: MemberLinkEntry[] }>(data.value_json, {}) : {};
    const current = Array.isArray(parsed?.memberships)
      ? parsed.memberships.filter((x) => x && x.cooperative_id && x.member_id)
      : [];
    const next = mutator([...current]);
    const nextTs = nextMonotonicTimestamp(data?.updated_at ? String(data.updated_at) : null);
    const payload = { memberships: next, updated_at: nextTs };

    if (!data) {
      const { error: insErr } = await sb
        .from('platform_settings')
        .insert({ key, value_json: payload, updated_at: nextTs });
      if (!insErr) return;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 20 + Math.floor(Math.random() * 50)));
        continue;
      }
      throw new Error(insErr.message || 'सदस्यता लिङ्क सुरक्षित गर्न सकिएन।');
    }

    const { data: updated, error: updErr } = await sb
      .from('platform_settings')
      .update({ value_json: payload, updated_at: nextTs })
      .eq('key', key)
      .eq('updated_at', String(data.updated_at))
      .select('key')
      .maybeSingle();
    if (updErr) throw new Error(updErr.message || 'सदस्यता लिङ्क सुरक्षित गर्न सकिएन।');
    if (updated) return;
    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 20 + Math.floor(Math.random() * 50)));
    }
  }
}

export async function upsertUserMemberLink(
  sb: SupabaseClient,
  userId: string,
  entry: MemberLinkEntry
): Promise<void> {
  await mutateUserMemberLinks(sb, userId, (links) => {
    const idx = links.findIndex((l) => l.cooperative_id === entry.cooperative_id);
    if (idx >= 0) links[idx] = entry;
    else links.push(entry);
    return links;
  });
}

export async function removeUserMemberLink(
  sb: SupabaseClient,
  userId: string,
  cooperativeId: string
): Promise<void> {
  await mutateUserMemberLinks(sb, userId, (links) => links.filter((l) => l.cooperative_id !== cooperativeId));
}

export function buildMemberRecord(
  cooperativeId: string,
  input: Record<string, unknown>,
  defaultDistrict?: string | null
): CoopMemberPrivate {
  const now = new Date().toISOString();
  const nameNe = String(input.nameNe ?? input.name_ne ?? input.name ?? '').trim().slice(0, 120);
  const nameEn = String(input.nameEn ?? input.name_en ?? nameNe).trim().slice(0, 120);
  const bioNe = String(input.bioNe ?? input.bio_ne ?? input.bio ?? '').trim().slice(0, 220) || null;
  const bioEn = String(input.bioEn ?? input.bio_en ?? bioNe ?? '').trim().slice(0, 220) || null;
  const rawPhoto = String(input.photoUrl ?? input.photo_url ?? '').trim();

  return {
    id: crypto.randomUUID(),
    cooperative_id: cooperativeId,
    member_code: String(input.memberCode ?? input.member_code ?? '').trim().slice(0, 40) || null,
    name_ne: nameNe || nameEn,
    name_en: nameEn || nameNe,
    ward_or_village: String(input.wardOrVillage ?? input.ward_or_village ?? input.address ?? '').trim().slice(0, 120) || null,
    district: String(input.district ?? defaultDistrict ?? '').trim().slice(0, 60) || null,
    phone: String(input.phone ?? '').trim().slice(0, 25) || null,
    bio_ne: bioNe,
    bio_en: bioEn,
    photo_url: isSafeMemberPhotoUrl(rawPhoto) ? rawPhoto : null,
    is_active: input.isActive === undefined ? true : Boolean(input.isActive),
    user_id: input.user_id ? String(input.user_id).trim() : null,
    account_status:
      input.account_status === 'pending' || input.account_status === 'active' || input.account_status === 'rejected'
        ? input.account_status
        : 'none',
    phone_verified_at: input.phone_verified_at ? String(input.phone_verified_at) : null,
    created_at: now,
    updated_at: now,
  };
}
