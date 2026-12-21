-- Migration: 0010_cooperative_members.sql
-- Purpose: Normalized table schema for cooperative member/producer tagging.
-- NOTE: The live app currently stores private cooperative member lists in
-- `platform_settings` (key = 'coop_members:<coop_id>') and producer links inside
-- `products.ai_details_json->'producer_meta'` + `products.producer_name` so it
-- works immediately without requiring manual DDL execution.
-- Apply this migration later if moving to dedicated SQL tables & FK constraints.

CREATE TABLE IF NOT EXISTS public.cooperative_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cooperative_id uuid NOT NULL REFERENCES public.cooperatives(id) ON DELETE CASCADE,
  member_code text,
  name_ne text NOT NULL,
  name_en text,
  ward_or_village text,
  district text,
  phone text, -- Private: never expose on public endpoints
  bio_ne text,
  bio_en text,
  photo_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cooperative_members_coop_id
  ON public.cooperative_members(cooperative_id);

ALTER TABLE public.cooperative_members ENABLE ROW LEVEL SECURITY;

-- Service-role / backend API only (prevents leaking private member phone numbers)
DROP POLICY IF EXISTS "No direct anon access to cooperative_members" ON public.cooperative_members;
CREATE POLICY "No direct anon access to cooperative_members"
  ON public.cooperative_members
  FOR ALL
  USING (false)
  WITH CHECK (false);

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS producer_type text NOT NULL DEFAULT 'cooperative',
  ADD COLUMN IF NOT EXISTS producer_member_id uuid REFERENCES public.cooperative_members(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_products_producer_member_id
  ON public.products(producer_member_id)
  WHERE producer_member_id IS NOT NULL;
