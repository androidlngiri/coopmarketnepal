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

const KEY_PREFIX = 'coop_members:';

export function membersSettingKey(cooperativeId: string): string {
  return `${KEY_PREFIX}${cooperativeId}`;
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
 * Strips ALL private member attributes (phone, member_code, internal flags)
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

export async function listCoopMembers(
  sb: SupabaseClient,
  cooperativeId: string
): Promise<CoopMemberPrivate[]> {
  const { data } = await sb
    .from('platform_settings')
    .select('value_json')
    .eq('key', membersSettingKey(cooperativeId))
    .maybeSingle();

  if (!data?.value_json) return [];
  const parsed = parseJsonField<{ members?: unknown[] }>(data.value_json, {});
  const rawList = Array.isArray(parsed?.members) ? parsed.members : [];
  return rawList
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && (x as Record<string, unknown>).id))
    .map((m) => ({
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
      created_at: String(m.created_at || new Date().toISOString()),
      updated_at: String(m.updated_at || new Date().toISOString()),
    }))
    .filter((m) => Boolean(m.name_ne || m.name_en));
}

export async function saveCoopMembers(
  sb: SupabaseClient,
  cooperativeId: string,
  members: CoopMemberPrivate[]
): Promise<void> {
  const key = membersSettingKey(cooperativeId);
  const { error } = await sb.from('platform_settings').upsert(
    {
      key,
      value_json: { members, updated_at: new Date().toISOString() },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );
  if (error) {
    throw new Error(error.message || 'सदस्य विवरण सुरक्षित गर्न सकिएन।');
  }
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
    created_at: now,
    updated_at: now,
  };
}
