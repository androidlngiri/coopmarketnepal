import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseJsonField } from '../supabase-admin.ts';

export type GroupOrderStatus = 'open' | 'filled' | 'closed' | 'cancelled';
export type GroupPledgeStatus = 'pending' | 'approved' | 'backup' | 'rejected' | 'withdrawn';
export type GroupQualityGrade = 'any' | 'grade_a' | 'grade_b' | 'organic' | 'standard';

export interface GroupOrderPledge {
  id: string;
  cooperative_id: string;
  cooperative_name_ne: string;
  cooperative_name_en: string;
  cooperative_district: string | null;
  pledged_by_user_id: string;
  offered_qty: number;
  offered_unit_price_npr: number;
  quality_grade: GroupQualityGrade;
  ready_date: string | null;
  note: string | null;
  status: GroupPledgeStatus;
  bulk_order_id: string | null;
  bulk_order_number: string | null;
  created_at: string;
  updated_at: string;
}

export interface GroupOrderPool {
  id: string;
  pool_number: string;
  created_by_user_id: string;
  created_by_role: 'buyer' | 'super_admin';
  buyer_user_id: string;
  buyer_name: string;
  buyer_contact_phone: string | null; // Private: hidden until owner/admin/approved seller
  item_title: string;
  ampis_code: string | null;
  target_qty: number;
  unit_label: string;
  max_unit_price_npr: number | null;
  quality_grade_required: GroupQualityGrade;
  delivery_province: string;
  delivery_district: string;
  delivery_address: string; // Private street address: hidden until owner/admin/approved seller
  deadline_date: string | null;
  expected_delivery_date: string | null;
  notes: string | null;
  status: GroupOrderStatus;
  pledges: GroupOrderPledge[];
  created_at: string;
  updated_at: string;
}

const SETTINGS_KEY = 'b2b_group_orders';

export function generatePoolNumber(): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `GRP-${datePart}-${rand}`;
}

export async function listGroupOrderPools(sb: SupabaseClient): Promise<GroupOrderPool[]> {
  const { data } = await sb
    .from('platform_settings')
    .select('value_json')
    .eq('key', SETTINGS_KEY)
    .maybeSingle();

  if (!data?.value_json) return [];
  const parsed = parseJsonField<{ pools?: unknown[] }>(data.value_json, {});
  const list = Array.isArray(parsed?.pools) ? parsed.pools : [];
  return list
    .filter((x): x is GroupOrderPool => Boolean(x && typeof x === 'object' && (x as GroupOrderPool).id))
    .map((p) => ({
      ...p,
      pledges: Array.isArray(p.pledges) ? p.pledges : [],
    }))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export async function saveGroupOrderPools(sb: SupabaseClient, pools: GroupOrderPool[]): Promise<void> {
  const { error } = await sb.from('platform_settings').upsert(
    {
      key: SETTINGS_KEY,
      value_json: { pools, updated_at: new Date().toISOString() },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );
  if (error) {
    throw new Error(error.message || 'सामूहिक अर्डर विवरण सुरक्षित गर्न सकिएन।');
  }
}

export function computePoolTotals(pool: GroupOrderPool): {
  approved_qty: number;
  pending_qty: number;
  backup_qty: number;
  progress_pct: number;
  approved_coop_count: number;
  pledge_count: number;
} {
  let approved_qty = 0;
  let pending_qty = 0;
  let backup_qty = 0;
  const approvedCoops = new Set<string>();
  let activeCount = 0;

  for (const p of pool.pledges) {
    if (p.status === 'withdrawn' || p.status === 'rejected') continue;
    activeCount++;
    if (p.status === 'approved') {
      approved_qty += Number(p.offered_qty || 0);
      approvedCoops.add(p.cooperative_id);
    } else if (p.status === 'pending') {
      pending_qty += Number(p.offered_qty || 0);
    } else if (p.status === 'backup') {
      backup_qty += Number(p.offered_qty || 0);
    }
  }

  const target = Math.max(1, Number(pool.target_qty || 1));
  const progress_pct = Math.min(100, Math.round((approved_qty / target) * 100));
  return {
    approved_qty: Number(approved_qty.toFixed(2)),
    pending_qty: Number(pending_qty.toFixed(2)),
    backup_qty: Number(backup_qty.toFixed(2)),
    progress_pct,
    approved_coop_count: approvedCoops.size,
    pledge_count: activeCount,
  };
}

/**
 * Masks private buyer phone & exact street address from non-approved viewers,
 * and shows only the cooperative's own pledges when viewed by a seller.
 */
export function sanitizePoolForViewer(
  pool: GroupOrderPool,
  viewer: { userId: string; role: string; cooperativeId?: string | null }
) {
  const isAdmin = viewer.role === 'super_admin';
  const isOwner = pool.created_by_user_id === viewer.userId || pool.buyer_user_id === viewer.userId;
  const ownPledges = viewer.cooperativeId
    ? pool.pledges.filter((p) => p.cooperative_id === viewer.cooperativeId)
    : [];
  const isApprovedSeller = ownPledges.some((p) => p.status === 'approved');
  const canSeePrivateContact = isAdmin || isOwner || isApprovedSeller;

  return {
    id: pool.id,
    pool_number: pool.pool_number,
    created_by_role: pool.created_by_role,
    buyer_name: canSeePrivateContact ? pool.buyer_name : pool.created_by_role === 'super_admin' ? 'सहकारी बजार समन्वय' : 'प्रमाणित B2B खरिदकर्ता',
    buyer_contact_phone: canSeePrivateContact ? pool.buyer_contact_phone : null,
    item_title: pool.item_title,
    ampis_code: pool.ampis_code,
    target_qty: pool.target_qty,
    unit_label: pool.unit_label,
    max_unit_price_npr: pool.max_unit_price_npr,
    quality_grade_required: pool.quality_grade_required,
    delivery_province: pool.delivery_province,
    delivery_district: pool.delivery_district,
    delivery_address: canSeePrivateContact ? pool.delivery_address : null,
    deadline_date: pool.deadline_date,
    expected_delivery_date: pool.expected_delivery_date,
    notes: pool.notes,
    status: pool.status,
    created_at: pool.created_at,
    updated_at: pool.updated_at,
    can_manage: isAdmin || isOwner,
    totals: computePoolTotals(pool),
    pledges: isAdmin || isOwner ? pool.pledges : ownPledges,
  };
}
