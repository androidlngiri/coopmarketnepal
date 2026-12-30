-- Migration: 0013_cooperative_members_portal_columns.sql
-- Purpose: Extend 0010_cooperative_members.sql with member self-upload portal columns
-- and uniqueness indexes for future migration from platform_settings JSON to SQL rows.
-- Safe & idempotent (ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS).
-- NOTE: The live app currently uses CAS-protected platform_settings JSON writes so it
-- works with zero downtime without requiring manual DDL execution.

ALTER TABLE public.cooperative_members
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'none'
    CHECK (account_status IN ('none', 'pending', 'active', 'rejected')),
  ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS idx_coop_members_unique_user
  ON public.cooperative_members(cooperative_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_coop_members_unique_phone
  ON public.cooperative_members(cooperative_id, phone)
  WHERE phone IS NOT NULL AND phone <> '';

CREATE INDEX IF NOT EXISTS idx_coop_members_account_status
  ON public.cooperative_members(cooperative_id, account_status);
