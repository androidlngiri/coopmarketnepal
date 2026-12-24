-- ============================================================================
-- Migration 0012: Support Home-Based & Individual Producers (home_based_producer)
-- ============================================================================
-- Safely expands the cooperatives_cooperative_type_check constraint to allow
-- 'home_based_producer' alongside all existing cooperative, group, and farm types.

ALTER TABLE public.cooperatives
  DROP CONSTRAINT IF EXISTS cooperatives_cooperative_type_check;

ALTER TABLE public.cooperatives
  ADD CONSTRAINT cooperatives_cooperative_type_check CHECK (
    cooperative_type IN (
      'producer_cooperative',
      'marketing_cooperative',
      'agriculture',
      'multipurpose',
      'farmers_group',
      'womens_producer_group',
      'womens_entrepreneur_group',
      'seed_producer_group',
      'dairy',
      'dairy_producer_group',
      'fruits_veg_producer_group',
      'local_manufacturer',
      'cottage_small_industry',
      'agro_farm_individual',
      'home_based_producer',
      'product_collector_marketing_group',
      'handicraft',
      'consumer',
      'savings_credit_producer',
      'other'
    )
  );
