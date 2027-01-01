-- Migration: 0014_social_contributions.sql
-- Purpose: Self-announced (स्व-घोषित) Cooperative Social Contribution Registry (Phase 1)
-- Safe & idempotent.
-- NOTE: The live app uses CAS-protected platform_settings JSON writes
-- (key = 'social_contributions_registry') so Phase 1 runs immediately with zero downtime
-- even before manual DDL execution.

CREATE TABLE IF NOT EXISTS public.social_contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cooperative_id uuid NOT NULL REFERENCES public.cooperatives(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  category text NOT NULL CHECK (
    category IN (
      'health_blood',
      'education_scholarship',
      'disaster_relief',
      'environment_cleanliness',
      'skill_empowerment',
      'community_infrastructure',
      'other'
    )
  ),
  activity_date date NOT NULL,
  province text NOT NULL,
  district text NOT NULL,
  municipality text NOT NULL,
  ward_number text,
  description text NOT NULL CHECK (char_length(description) BETWEEN 10 AND 2500),
  beneficiaries_count integer CHECK (beneficiaries_count IS NULL OR beneficiaries_count >= 0),
  estimated_amount_npr numeric(14, 2) CHECK (estimated_amount_npr IS NULL OR estimated_amount_npr >= 0),
  volunteer_count integer CHECK (volunteer_count IS NULL OR volunteer_count >= 0),
  photos jsonb NOT NULL DEFAULT '[]'::jsonb,
  reference_url text,
  status text NOT NULL DEFAULT 'published'
    CHECK (status IN ('published', 'draft', 'hidden_by_admin')),
  is_self_declared boolean NOT NULL DEFAULT true,
  declared_at timestamptz,
  hidden_reason text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_social_contributions_coop_status
  ON public.social_contributions(cooperative_id, status, activity_date DESC);

CREATE INDEX IF NOT EXISTS idx_social_contributions_public_filter
  ON public.social_contributions(status, province, district, category, activity_date DESC);

ALTER TABLE public.social_contributions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS social_contributions_public_read ON public.social_contributions;
CREATE POLICY social_contributions_public_read
  ON public.social_contributions
  FOR SELECT
  USING (status = 'published');

DROP POLICY IF EXISTS social_contributions_coop_manage ON public.social_contributions;
CREATE POLICY social_contributions_coop_manage
  ON public.social_contributions
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.cooperatives c
      WHERE c.id = cooperative_id AND c.owner_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.cooperative_staff cs
      WHERE cs.cooperative_id = cooperative_id AND cs.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.cooperatives c
      WHERE c.id = cooperative_id AND c.owner_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.cooperative_staff cs
      WHERE cs.cooperative_id = cooperative_id AND cs.user_id = auth.uid()
    )
  );
