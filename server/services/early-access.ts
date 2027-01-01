import type { SupabaseClient } from '@supabase/supabase-js';

const DEFAULT_EARLY_ACCESS_DAYS = 90;

/**
 * Ensures an OTP-verified (pending_review) or approved cooperative has an active
 * Early Access trial subscription so it can immediately publish its store & products
 * without waiting for manual Super Admin pre-approval.
 * Existing active/trial subscriptions are never modified.
 */
export async function ensureEarlyAccessTrial(
  sb: SupabaseClient,
  cooperativeId: string,
  days = DEFAULT_EARLY_ACCESS_DAYS
): Promise<boolean> {
  try {
    const nowIso = new Date().toISOString();
    const { data: existing } = await sb
      .from('subscriptions')
      .select('id')
      .eq('cooperative_id', cooperativeId)
      .in('status', ['trial', 'active'])
      .gt('ends_at', nowIso)
      .limit(1)
      .maybeSingle();

    if (existing) return true;

    const { data: plan } = await sb
      .from('subscription_plans')
      .select('id, trial_days')
      .eq('is_active', true)
      .order('price_npr', { ascending: true })
      .order('sort_order', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!plan?.id) return false;

    const effectiveDays = Math.max(days, Number(plan.trial_days || 0) || DEFAULT_EARLY_ACCESS_DAYS);
    const endsAt = new Date(Date.now() + effectiveDays * 24 * 60 * 60 * 1000).toISOString();

    const { error } = await sb.from('subscriptions').insert({
      cooperative_id: cooperativeId,
      plan_id: plan.id,
      status: 'trial',
      starts_at: nowIso,
      ends_at: endsAt,
    });

    if (error) {
      console.warn('[ensureEarlyAccessTrial] insert failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[ensureEarlyAccessTrial] unexpected error:', err);
    return false;
  }
}
