import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseJsonField } from '../supabase-admin.ts';

export const STORE_SLUG_REDIRECTS_KEY = 'store_slug_redirects';

const RESERVED_STORE_SLUGS = new Set([
  'admin',
  'super-admin',
  'api',
  'auth',
  'login',
  'logout',
  'signup',
  'register',
  'register-cooperative',
  'account',
  'checkout',
  'cart',
  'orders',
  'track-order',
  'marketplace',
  'cooperatives',
  'cooperative',
  'business',
  'b2b',
  'about',
  'faq',
  'terms',
  'privacy',
  'contact',
  'support',
  'help',
  'store',
  'stores',
  'product',
  'products',
  'member-portal',
  'member-join',
  'robots',
  'sitemap',
  'llms',
  'static',
  'assets',
  'images',
]);

export function normalizeStoreSlug(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function validateStoreSlug(raw: unknown):
  | { valid: true; slug: string }
  | { valid: false; error: string } {
  const slug = normalizeStoreSlug(raw);
  if (slug.length < 3) {
    return {
      valid: false,
      error: 'पसल URL Slug कम्तीमा ३ अक्षर (a-z, 0-9, -) हुनुपर्छ।',
    };
  }
  if (RESERVED_STORE_SLUGS.has(slug)) {
    return {
      valid: false,
      error: 'यो पसल URL नाम प्रणालीद्वारा आरक्षित छ। कृपया अर्को नाम छान्नुहोस्।',
    };
  }
  return { valid: true, slug };
}

export async function pickUniqueCleanStoreSlug(
  sb: SupabaseClient,
  rawBase: string
): Promise<string> {
  let base = normalizeStoreSlug(rawBase);
  if (base.length < 3 || RESERVED_STORE_SLUGS.has(base)) {
    base = `store-${base.replace(/^-+|-+$/g, '') || 'nepal'}`.slice(0, 40);
  }

  const candidates = [
    base,
    ...Array.from({ length: 18 }, (_, i) => `${base.slice(0, 43)}-${i + 2}`),
  ];

  const { data: existingRows } = await sb
    .from('cooperatives')
    .select('slug')
    .in('slug', candidates);

  const taken = new Set(
    (existingRows || []).map((r) => String((r as { slug?: string }).slug || '').toLowerCase())
  );

  for (const candidate of candidates) {
    if (!taken.has(candidate) && !RESERVED_STORE_SLUGS.has(candidate)) {
      return candidate;
    }
  }

  return `${base.slice(0, 40)}-${crypto.randomBytes(2).toString('hex')}`;
}

export async function getStoreSlugRedirects(
  sb: SupabaseClient
): Promise<Record<string, string>> {
  const { data } = await sb
    .from('platform_settings')
    .select('value_json')
    .eq('key', STORE_SLUG_REDIRECTS_KEY)
    .maybeSingle();

  const parsed = parseJsonField<Record<string, unknown>>(data?.value_json, {});
  const out: Record<string, string> = {};
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    for (const [k, v] of Object.entries(parsed)) {
      const from = normalizeStoreSlug(k);
      const to = normalizeStoreSlug(v);
      if (from && to && from !== to) {
        out[from] = to;
      }
    }
  }
  return out;
}

export async function resolveStoreSlugRedirect(
  sb: SupabaseClient,
  slug: string
): Promise<string | null> {
  const clean = normalizeStoreSlug(slug);
  if (!clean) return null;
  const map = await getStoreSlugRedirects(sb);
  let target = map[clean];
  if (!target) return null;

  const seen = new Set<string>([clean]);
  let hops = 0;
  while (target && map[target] && !seen.has(target) && hops < 5) {
    seen.add(target);
    target = map[target];
    hops += 1;
  }
  return target && target !== clean ? target : null;
}

export async function recordStoreSlugRedirect(
  sb: SupabaseClient,
  oldSlug: string,
  newSlug: string
): Promise<void> {
  const from = normalizeStoreSlug(oldSlug);
  const to = normalizeStoreSlug(newSlug);
  if (!from || !to || from === to) return;

  const map = await getStoreSlugRedirects(sb);
  // Remove any stale redirect pointing out from the new canonical slug to prevent loops
  delete map[to];
  // Flatten existing chains pointing to oldSlug directly to newSlug
  for (const [k, v] of Object.entries(map)) {
    if (v === from) {
      map[k] = to;
    }
  }
  map[from] = to;

  await sb.from('platform_settings').upsert(
    {
      key: STORE_SLUG_REDIRECTS_KEY,
      value_json: map,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );
}

export async function checkStoreSlugAvailability(
  sb: SupabaseClient,
  rawSlug: unknown,
  excludeCoopId?: string
): Promise<{ ok: true; slug: string } | { ok: false; status: number; error: string }> {
  const validated = validateStoreSlug(rawSlug);
  if (!validated.valid) {
    return { ok: false, status: 400, error: validated.error };
  }

  let q = sb.from('cooperatives').select('id').eq('slug', validated.slug).limit(1);
  if (excludeCoopId) {
    q = q.neq('id', excludeCoopId);
  }
  const { data: dup } = await q.maybeSingle();
  if (dup) {
    return {
      ok: false,
      status: 409,
      error: 'यो पसल URL Slug पहिले नै अर्को संस्थाले प्रयोग गरिरहेको छ। कृपया अर्को नाम छान्नुहोस्।',
    };
  }
  return { ok: true, slug: validated.slug };
}

export async function updateCooperativeStoreSlug(
  sb: SupabaseClient,
  coopId: string,
  rawSlug: unknown
): Promise<
  | { ok: true; oldSlug: string; newSlug: string; redirected: boolean }
  | { ok: false; status: number; error: string }
> {
  const { data: coop, error: fetchErr } = await sb
    .from('cooperatives')
    .select('id, slug')
    .eq('id', coopId)
    .is('deleted_at', null)
    .maybeSingle();

  if (fetchErr) return { ok: false, status: 500, error: fetchErr.message };
  if (!coop) return { ok: false, status: 404, error: 'सहकारी फेला परेन।' };

  const oldSlug = String(coop.slug || '').trim();
  const availability = await checkStoreSlugAvailability(sb, rawSlug, coopId);
  if (!availability.ok) return availability;

  const newSlug = availability.slug;
  if (newSlug === oldSlug) {
    return { ok: true, oldSlug, newSlug, redirected: false };
  }

  const { error: updErr } = await sb
    .from('cooperatives')
    .update({ slug: newSlug, updated_at: new Date().toISOString() })
    .eq('id', coopId);

  if (updErr) {
    return {
      ok: false,
      status: updErr.code === '23505' ? 409 : 500,
      error:
        updErr.code === '23505'
          ? 'यो पसल URL Slug पहिले नै प्रयोगमा छ।'
          : updErr.message,
    };
  }

  if (oldSlug) {
    await recordStoreSlugRedirect(sb, oldSlug, newSlug);
  }
  return { ok: true, oldSlug, newSlug, redirected: Boolean(oldSlug) };
}
