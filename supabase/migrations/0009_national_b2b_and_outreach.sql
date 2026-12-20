-- ============================================================================
-- National Common Marketplace for Cooperatives, Producers, Farmers and Groups
-- Migration 0009: Organization Categories Expansion, Super Admin Outreach,
--                 B2B Quotations, Bulk Orders, Direct Negotiations & 1:1 Chat
-- ============================================================================

-- 1. Expand Cooperatives/Organizations Table & Allow Informal Groups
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
      'product_collector_marketing_group',
      'handicraft',
      'consumer',
      'savings_credit_producer',
      'other'
    )
  );

-- Allow optional formal registration info for informal groups / individual farmers
ALTER TABLE public.cooperatives
  ALTER COLUMN registration_number DROP NOT NULL,
  ALTER COLUMN registration_authority DROP NOT NULL,
  ALTER COLUMN registration_date_ad DROP NOT NULL;

-- Ensure empty-string registration_number won't collide; normalize NULL instead
ALTER TABLE public.cooperatives
  ADD COLUMN IF NOT EXISTS website_url TEXT,
  ADD COLUMN IF NOT EXISTS facebook_url TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_number TEXT,
  ADD COLUMN IF NOT EXISTS production_capacity TEXT,
  ADD COLUMN IF NOT EXISTS products_summary TEXT,
  ADD COLUMN IF NOT EXISTS org_metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_cooperatives_type_district_status
  ON public.cooperatives(cooperative_type, district, status);

-- 2. Expand Products & Services Table for National B2B Listings
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS listing_type TEXT NOT NULL DEFAULT 'product',
  ADD COLUMN IF NOT EXISTS min_order_qty INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS supply_capacity TEXT,
  ADD COLUMN IF NOT EXISTS production_location TEXT,
  ADD COLUMN IF NOT EXISTS b2b_enabled BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_listing_type_check;
ALTER TABLE public.products
  ADD CONSTRAINT products_listing_type_check CHECK (listing_type IN ('product', 'service'));

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_min_order_qty_check;
ALTER TABLE public.products
  ADD CONSTRAINT products_min_order_qty_check CHECK (min_order_qty >= 1);

CREATE INDEX IF NOT EXISTS idx_products_b2b_listing
  ON public.products(listing_type, b2b_enabled, status, deleted_at);

-- 3. Private Storage Bucket for 1:1 B2B Chat Attachments
INSERT INTO storage.buckets (id, name, public)
VALUES ('b2b-chat-attachments', 'b2b-chat-attachments', FALSE)
ON CONFLICT (id) DO NOTHING;

-- 4. Super Admin Organization Outreach Logs
CREATE TABLE IF NOT EXISTS public.organization_outreach_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL DEFAULT gen_random_uuid(),
  cooperative_id UUID REFERENCES public.cooperatives(id) ON DELETE SET NULL,
  recipient_name TEXT NOT NULL,
  recipient_type TEXT,
  recipient_phone TEXT,
  recipient_whatsapp TEXT,
  recipient_email TEXT,
  recipient_facebook_url TEXT,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'messenger', 'phone')),
  language TEXT NOT NULL DEFAULT 'ne' CHECK (language IN ('ne', 'en')),
  subject TEXT,
  message_body TEXT NOT NULL,
  filters_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  delivery_status TEXT NOT NULL DEFAULT 'prepared'
    CHECK (delivery_status IN ('draft', 'prepared', 'opened', 'sent', 'delivered', 'failed')),
  status_notes TEXT,
  ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
  sent_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_outreach_logs_coop_created
  ON public.organization_outreach_logs(cooperative_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_outreach_logs_channel_status
  ON public.organization_outreach_logs(channel, delivery_status, created_at DESC);

DROP TRIGGER IF EXISTS trg_outreach_logs_updated_at ON public.organization_outreach_logs;
CREATE TRIGGER trg_outreach_logs_updated_at
  BEFORE UPDATE ON public.organization_outreach_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. B2B Quotations (Request for Quotation - RFQ)
CREATE TABLE IF NOT EXISTS public.quotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_number TEXT NOT NULL UNIQUE,
  buyer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cooperative_id UUID NOT NULL REFERENCES public.cooperatives(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  requested_qty NUMERIC(12, 2) NOT NULL CHECK (requested_qty > 0),
  unit_label TEXT NOT NULL DEFAULT 'kg',
  target_unit_price_npr NUMERIC(12, 2) CHECK (target_unit_price_npr IS NULL OR target_unit_price_npr >= 0),
  quality_requirements TEXT,
  delivery_province TEXT,
  delivery_district TEXT,
  delivery_address TEXT,
  expected_delivery_date DATE,
  buyer_notes TEXT,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'quoted', 'revised', 'accepted', 'rejected', 'expired', 'converted')),
  accepted_response_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.quotation_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id UUID NOT NULL REFERENCES public.quotations(id) ON DELETE CASCADE,
  cooperative_id UUID NOT NULL REFERENCES public.cooperatives(id) ON DELETE CASCADE,
  responder_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  unit_price_npr NUMERIC(12, 2) NOT NULL CHECK (unit_price_npr > 0),
  offered_qty NUMERIC(12, 2) NOT NULL CHECK (offered_qty > 0),
  transportation_cost_npr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (transportation_cost_npr >= 0),
  total_estimated_npr NUMERIC(14, 2) NOT NULL CHECK (total_estimated_npr >= 0),
  delivery_schedule TEXT NOT NULL,
  payment_terms TEXT,
  validity_days INTEGER NOT NULL DEFAULT 15 CHECK (validity_days >= 1),
  commercial_terms TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'revised', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quotations_buyer ON public.quotations(buyer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotations_coop ON public.quotations(cooperative_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotation_responses_quote ON public.quotation_responses(quotation_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_quotations_updated_at ON public.quotations;
CREATE TRIGGER trg_quotations_updated_at
  BEFORE UPDATE ON public.quotations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_quotation_responses_updated_at ON public.quotation_responses;
CREATE TRIGGER trg_quotation_responses_updated_at
  BEFORE UPDATE ON public.quotation_responses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Direct Buyer-Seller Negotiation Threads & Offer History
CREATE TABLE IF NOT EXISTS public.negotiations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  negotiation_number TEXT NOT NULL UNIQUE,
  buyer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cooperative_id UUID NOT NULL REFERENCES public.cooperatives(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  quotation_id UUID REFERENCES public.quotations(id) ON DELETE SET NULL,
  subject TEXT NOT NULL,
  unit_label TEXT NOT NULL DEFAULT 'kg',
  initial_price_npr NUMERIC(12, 2) NOT NULL CHECK (initial_price_npr >= 0),
  current_price_npr NUMERIC(12, 2) NOT NULL CHECK (current_price_npr >= 0),
  quantity NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
  commercial_terms TEXT,
  agreed_price_npr NUMERIC(12, 2),
  agreed_quantity NUMERIC(12, 2),
  agreed_commercial_terms TEXT,
  last_offer_by TEXT CHECK (last_offer_by IN ('buyer', 'seller')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'countered', 'agreed', 'rejected', 'closed')),
  agreed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.negotiation_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  negotiation_id UUID NOT NULL REFERENCES public.negotiations(id) ON DELETE CASCADE,
  sender_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_side TEXT NOT NULL CHECK (sender_side IN ('buyer', 'seller')),
  offered_unit_price_npr NUMERIC(12, 2) NOT NULL CHECK (offered_unit_price_npr > 0),
  offered_quantity NUMERIC(12, 2) NOT NULL CHECK (offered_quantity > 0),
  delivery_terms TEXT,
  payment_terms TEXT,
  transport_terms TEXT,
  message TEXT,
  offer_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (offer_status IN ('pending', 'countered', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_negotiations_buyer ON public.negotiations(buyer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_negotiations_coop ON public.negotiations(cooperative_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_negotiation_offers_thread ON public.negotiation_offers(negotiation_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_negotiations_updated_at ON public.negotiations;
CREATE TRIGGER trg_negotiations_updated_at
  BEFORE UPDATE ON public.negotiations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. B2B Bulk Orders & Revised Proposals
CREATE TABLE IF NOT EXISTS public.bulk_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bulk_order_number TEXT NOT NULL UNIQUE,
  buyer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cooperative_id UUID NOT NULL REFERENCES public.cooperatives(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  quotation_id UUID REFERENCES public.quotations(id) ON DELETE SET NULL,
  negotiation_id UUID REFERENCES public.negotiations(id) ON DELETE SET NULL,
  item_title TEXT NOT NULL,
  quantity NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
  unit_label TEXT NOT NULL DEFAULT 'kg',
  proposed_unit_price_npr NUMERIC(12, 2) NOT NULL CHECK (proposed_unit_price_npr >= 0),
  agreed_unit_price_npr NUMERIC(12, 2) CHECK (agreed_unit_price_npr IS NULL OR agreed_unit_price_npr >= 0),
  transport_cost_npr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (transport_cost_npr >= 0),
  total_npr NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_npr >= 0),
  quality_requirements TEXT,
  delivery_province TEXT NOT NULL,
  delivery_district TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  expected_delivery_date DATE,
  buyer_contact_name TEXT,
  buyer_contact_phone TEXT,
  tracking_reference TEXT,
  delivery_tracking_notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending',
      'seller_revised',
      'buyer_revised',
      'accepted',
      'rejected',
      'in_production',
      'dispatched',
      'delivered',
      'cancelled'
    )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bulk_order_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bulk_order_id UUID NOT NULL REFERENCES public.bulk_orders(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_side TEXT NOT NULL CHECK (actor_side IN ('buyer', 'seller')),
  proposed_qty NUMERIC(12, 2) NOT NULL CHECK (proposed_qty > 0),
  proposed_unit_price_npr NUMERIC(12, 2) NOT NULL CHECK (proposed_unit_price_npr >= 0),
  proposed_transport_cost_npr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (proposed_transport_cost_npr >= 0),
  proposed_delivery_date DATE,
  quality_notes TEXT,
  message TEXT,
  decision TEXT NOT NULL DEFAULT 'revised'
    CHECK (decision IN ('submitted', 'revised', 'accepted', 'rejected', 'status_update')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bulk_orders_buyer ON public.bulk_orders(buyer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bulk_orders_coop ON public.bulk_orders(cooperative_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bulk_order_proposals_order ON public.bulk_order_proposals(bulk_order_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_bulk_orders_updated_at ON public.bulk_orders;
CREATE TRIGGER trg_bulk_orders_updated_at
  BEFORE UPDATE ON public.bulk_orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. One-to-One Buyer-Seller Conversations & Messages
CREATE TABLE IF NOT EXISTS public.b2b_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cooperative_id UUID NOT NULL REFERENCES public.cooperatives(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  quotation_id UUID REFERENCES public.quotations(id) ON DELETE SET NULL,
  negotiation_id UUID REFERENCES public.negotiations(id) ON DELETE SET NULL,
  bulk_order_id UUID REFERENCES public.bulk_orders(id) ON DELETE SET NULL,
  subject TEXT NOT NULL DEFAULT 'Direct B2B Inquiry',
  last_message_preview TEXT,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  buyer_unread_count INTEGER NOT NULL DEFAULT 0,
  seller_unread_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.b2b_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.b2b_conversations(id) ON DELETE CASCADE,
  sender_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_side TEXT NOT NULL CHECK (sender_side IN ('buyer', 'seller')),
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'image', 'document', 'product_card', 'system')),
  message_text TEXT NOT NULL DEFAULT '',
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_mime TEXT,
  attachment_size_bytes INTEGER,
  linked_product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_b2b_conversations_buyer ON public.b2b_conversations(buyer_user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_b2b_conversations_coop ON public.b2b_conversations(cooperative_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_b2b_messages_conv ON public.b2b_messages(conversation_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_b2b_conversations_updated_at ON public.b2b_conversations;
CREATE TRIGGER trg_b2b_conversations_updated_at
  BEFORE UPDATE ON public.b2b_conversations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. Row Level Security (RLS) Policies for New Tables
ALTER TABLE public.organization_outreach_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quotation_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.negotiations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.negotiation_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bulk_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bulk_order_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.b2b_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.b2b_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "outreach_super_admin_all" ON public.organization_outreach_logs;
CREATE POLICY "outreach_super_admin_all" ON public.organization_outreach_logs
  FOR ALL USING (public.is_super_admin());

DROP POLICY IF EXISTS "quotations_participant_select" ON public.quotations;
CREATE POLICY "quotations_participant_select" ON public.quotations FOR SELECT
  USING (buyer_user_id = auth.uid() OR public.is_coop_member(cooperative_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "quotations_buyer_insert" ON public.quotations;
CREATE POLICY "quotations_buyer_insert" ON public.quotations FOR INSERT
  WITH CHECK (buyer_user_id = auth.uid());
DROP POLICY IF EXISTS "quotations_participant_update" ON public.quotations;
CREATE POLICY "quotations_participant_update" ON public.quotations FOR UPDATE
  USING (buyer_user_id = auth.uid() OR public.is_coop_member(cooperative_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "quote_resp_participant_select" ON public.quotation_responses;
CREATE POLICY "quote_resp_participant_select" ON public.quotation_responses FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.quotations q WHERE q.id = quotation_id AND q.buyer_user_id = auth.uid())
    OR public.is_coop_member(cooperative_id)
    OR public.is_super_admin()
  );
DROP POLICY IF EXISTS "quote_resp_coop_insert" ON public.quotation_responses;
CREATE POLICY "quote_resp_coop_insert" ON public.quotation_responses FOR INSERT
  WITH CHECK (public.is_coop_member(cooperative_id));

DROP POLICY IF EXISTS "negotiations_participant_select" ON public.negotiations;
CREATE POLICY "negotiations_participant_select" ON public.negotiations FOR SELECT
  USING (buyer_user_id = auth.uid() OR public.is_coop_member(cooperative_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "negotiations_buyer_insert" ON public.negotiations;
CREATE POLICY "negotiations_buyer_insert" ON public.negotiations FOR INSERT
  WITH CHECK (buyer_user_id = auth.uid() OR public.is_coop_member(cooperative_id));
DROP POLICY IF EXISTS "negotiations_participant_update" ON public.negotiations;
CREATE POLICY "negotiations_participant_update" ON public.negotiations FOR UPDATE
  USING (buyer_user_id = auth.uid() OR public.is_coop_member(cooperative_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "neg_offers_participant_select" ON public.negotiation_offers;
CREATE POLICY "neg_offers_participant_select" ON public.negotiation_offers FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.negotiations n
      WHERE n.id = negotiation_id
        AND (n.buyer_user_id = auth.uid() OR public.is_coop_member(n.cooperative_id) OR public.is_super_admin())
    )
  );
DROP POLICY IF EXISTS "neg_offers_participant_insert" ON public.negotiation_offers;
CREATE POLICY "neg_offers_participant_insert" ON public.negotiation_offers FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.negotiations n
      WHERE n.id = negotiation_id
        AND (n.buyer_user_id = auth.uid() OR public.is_coop_member(n.cooperative_id))
    )
  );

DROP POLICY IF EXISTS "bulk_orders_participant_select" ON public.bulk_orders;
CREATE POLICY "bulk_orders_participant_select" ON public.bulk_orders FOR SELECT
  USING (buyer_user_id = auth.uid() OR public.is_coop_member(cooperative_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "bulk_orders_buyer_insert" ON public.bulk_orders;
CREATE POLICY "bulk_orders_buyer_insert" ON public.bulk_orders FOR INSERT
  WITH CHECK (buyer_user_id = auth.uid());
DROP POLICY IF EXISTS "bulk_orders_participant_update" ON public.bulk_orders;
CREATE POLICY "bulk_orders_participant_update" ON public.bulk_orders FOR UPDATE
  USING (buyer_user_id = auth.uid() OR public.is_coop_member(cooperative_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "bulk_proposals_participant_select" ON public.bulk_order_proposals;
CREATE POLICY "bulk_proposals_participant_select" ON public.bulk_order_proposals FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.bulk_orders bo
      WHERE bo.id = bulk_order_id
        AND (bo.buyer_user_id = auth.uid() OR public.is_coop_member(bo.cooperative_id) OR public.is_super_admin())
    )
  );
DROP POLICY IF EXISTS "bulk_proposals_participant_insert" ON public.bulk_order_proposals;
CREATE POLICY "bulk_proposals_participant_insert" ON public.bulk_order_proposals FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bulk_orders bo
      WHERE bo.id = bulk_order_id
        AND (bo.buyer_user_id = auth.uid() OR public.is_coop_member(bo.cooperative_id))
    )
  );

DROP POLICY IF EXISTS "b2b_conv_participant_select" ON public.b2b_conversations;
CREATE POLICY "b2b_conv_participant_select" ON public.b2b_conversations FOR SELECT
  USING (buyer_user_id = auth.uid() OR public.is_coop_member(cooperative_id) OR public.is_super_admin());
DROP POLICY IF EXISTS "b2b_conv_participant_insert" ON public.b2b_conversations;
CREATE POLICY "b2b_conv_participant_insert" ON public.b2b_conversations FOR INSERT
  WITH CHECK (buyer_user_id = auth.uid() OR public.is_coop_member(cooperative_id));
DROP POLICY IF EXISTS "b2b_conv_participant_update" ON public.b2b_conversations;
CREATE POLICY "b2b_conv_participant_update" ON public.b2b_conversations FOR UPDATE
  USING (buyer_user_id = auth.uid() OR public.is_coop_member(cooperative_id) OR public.is_super_admin());

DROP POLICY IF EXISTS "b2b_msg_participant_select" ON public.b2b_messages;
CREATE POLICY "b2b_msg_participant_select" ON public.b2b_messages FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.b2b_conversations c
      WHERE c.id = conversation_id
        AND (c.buyer_user_id = auth.uid() OR public.is_coop_member(c.cooperative_id) OR public.is_super_admin())
    )
  );
DROP POLICY IF EXISTS "b2b_msg_participant_insert" ON public.b2b_messages;
CREATE POLICY "b2b_msg_participant_insert" ON public.b2b_messages FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.b2b_conversations c
      WHERE c.id = conversation_id
        AND (c.buyer_user_id = auth.uid() OR public.is_coop_member(c.cooperative_id))
    )
  );
