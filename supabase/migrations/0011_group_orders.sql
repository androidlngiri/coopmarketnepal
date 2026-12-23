-- Migration: 0011_group_orders.sql
-- Purpose: Optional normalized SQL schema for Group Demand Pools (सामूहिक अर्डर).
-- NOTE: The live app stores Group Demand Pools in `platform_settings`
-- (key = 'b2b_group_orders') and automatically generates real individual
-- rows in `public.bulk_orders` when a cooperative pledge is approved, so it
-- works immediately without manual SQL execution.

CREATE TABLE IF NOT EXISTS public.group_order_pools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_number text UNIQUE NOT NULL,
  created_by_user_id uuid NOT NULL,
  buyer_user_id uuid NOT NULL,
  item_title text NOT NULL,
  ampis_code text,
  target_qty numeric(12,2) NOT NULL CHECK (target_qty > 0),
  unit_label text NOT NULL DEFAULT 'के.जी.',
  max_unit_price_npr numeric(12,2),
  quality_grade_required text NOT NULL DEFAULT 'any',
  delivery_province text NOT NULL,
  delivery_district text NOT NULL,
  delivery_address text NOT NULL,
  deadline_date date,
  expected_delivery_date date,
  notes text,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.group_order_pledges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id uuid NOT NULL REFERENCES public.group_order_pools(id) ON DELETE CASCADE,
  cooperative_id uuid NOT NULL REFERENCES public.cooperatives(id) ON DELETE CASCADE,
  offered_qty numeric(12,2) NOT NULL CHECK (offered_qty > 0),
  offered_unit_price_npr numeric(12,2) NOT NULL CHECK (offered_unit_price_npr > 0),
  quality_grade text NOT NULL DEFAULT 'standard',
  ready_date date,
  note text,
  status text NOT NULL DEFAULT 'pending',
  bulk_order_id uuid REFERENCES public.bulk_orders(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
