-- ============================================================================
-- Sahakari Bazar (सहकारी बजार) — Migration 0008:
-- P0 Security & Reliability Hardening
--   1. Persistent Distributed API Rate Limiting (Vercel serverless safe)
--   2. Scoped Idempotency Lookup in place_multi_coop_checkout (blocks guest token leak)
--   3. Strict Order Status State Machine in update_coop_order_status (blocks infinite restock)
--   4. Single-Execution Guard in verify_subscription_payment (blocks double-verify)
-- ============================================================================

-- 1. Persistent Distributed Rate Limiting Table & Atomic Check Function
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limits_bucket_created
  ON public.api_rate_limits(bucket_key, created_at DESC);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "api_rate_limits_admin_read" ON public.api_rate_limits;
CREATE POLICY "api_rate_limits_admin_read" ON public.api_rate_limits FOR SELECT
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.check_api_rate_limit(
  p_bucket_key TEXT,
  p_max_requests INTEGER,
  p_window_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cutoff TIMESTAMPTZ := NOW() - make_interval(secs => GREATEST(1, p_window_seconds));
  v_count INTEGER;
BEGIN
  DELETE FROM public.api_rate_limits
  WHERE bucket_key = p_bucket_key
    AND created_at < v_cutoff;

  SELECT COUNT(*)::INT INTO v_count
  FROM public.api_rate_limits
  WHERE bucket_key = p_bucket_key
    AND created_at >= v_cutoff;

  IF v_count >= p_max_requests THEN
    RETURN jsonb_build_object('allowed', FALSE, 'count', v_count, 'limit', p_max_requests);
  END IF;

  INSERT INTO public.api_rate_limits (bucket_key) VALUES (p_bucket_key);

  RETURN jsonb_build_object('allowed', TRUE, 'count', v_count + 1, 'limit', p_max_requests);
END;
$$;

-- 2. Scoped Idempotency Lookup & Mandatory Non-COD Reference in Checkout RPC
CREATE OR REPLACE FUNCTION public.place_multi_coop_checkout(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_idem_key TEXT := NULLIF(LEFT(COALESCE(p_payload->>'idempotencyKey', ''), 64), '');
  v_existing JSONB;
  v_checkout_group_id UUID := gen_random_uuid();
  v_buyer_user_id UUID := NULLIF(p_payload->>'buyerUserId', '')::UUID;
  v_customer_name TEXT := BTRIM(COALESCE(p_payload->>'customerName', ''));
  v_customer_phone TEXT := BTRIM(COALESCE(p_payload->>'customerPhone', ''));
  v_customer_email TEXT := NULLIF(BTRIM(COALESCE(p_payload->>'customerEmail', '')), '');
  v_province TEXT := NULLIF(p_payload->>'deliveryProvince', '');
  v_district TEXT := NULLIF(p_payload->>'deliveryDistrict', '');
  v_municipality TEXT := NULLIF(p_payload->>'deliveryMunicipality', '');
  v_ward TEXT := NULLIF(p_payload->>'deliveryWard', '');
  v_address TEXT := NULLIF(p_payload->>'deliveryAddress', '');
  v_note TEXT := NULLIF(p_payload->>'deliveryNote', '');
  v_payment_method TEXT := COALESCE(p_payload->>'paymentMethod', 'cod');
  v_payment_ref TEXT := NULLIF(BTRIM(COALESCE(p_payload->>'paymentReference', '')), '');
  v_initial_payment_status TEXT;
  v_coop_rec RECORD;
  v_item JSONB;
  v_prod RECORD;
  v_deliv RECORD;
  v_promo RECORD;
  v_sub_id UUID;
  v_qty INTEGER;
  v_unit_price NUMERIC(12, 2);
  v_line_total NUMERIC(12, 2);
  v_subtotal NUMERIC(12, 2);
  v_discount NUMERIC(12, 2);
  v_after_discount NUMERIC(12, 2);
  v_delivery_fee NUMERIC(12, 2);
  v_total NUMERIC(12, 2);
  v_promo_code TEXT;
  v_delivery_mode TEXT;
  v_order_id UUID;
  v_suffix TEXT;
  v_order_number TEXT;
  v_invoice_number TEXT;
  v_guest_token TEXT;
  v_new_qty INTEGER;
  v_created_orders JSONB := '[]'::jsonb;
BEGIN
  -- Scope idempotency strictly to the same buyer_user_id / customer_phone so a guessed key cannot leak another buyer's guest_access_token
  IF v_idem_key IS NOT NULL THEN
    SELECT jsonb_agg(jsonb_build_object(
      'checkout_group_id', checkout_group_id,
      'order_number', order_number,
      'guest_access_token', guest_access_token,
      'total_npr', total_npr,
      'cooperative_id', cooperative_id
    )) INTO v_existing
    FROM public.orders
    WHERE idempotency_key = v_idem_key
      AND buyer_user_id IS NOT DISTINCT FROM v_buyer_user_id
      AND customer_phone = v_customer_phone;

    IF v_existing IS NOT NULL AND jsonb_array_length(v_existing) > 0 THEN
      RETURN jsonb_build_object('duplicatePrevented', TRUE, 'orders', v_existing);
    END IF;
  END IF;

  IF p_payload->'groups' IS NULL OR jsonb_array_length(p_payload->'groups') = 0 THEN
    RAISE EXCEPTION 'कार्ट खाली छ।';
  END IF;

  IF v_payment_method <> 'cod' AND (v_payment_ref IS NULL OR LENGTH(v_payment_ref) < 4) THEN
    RAISE EXCEPTION 'अनलाइन/बैंक भुक्तानीका लागि मान्य ट्रान्जेक्सन रिफरेन्स आवश्यक छ।';
  END IF;

  v_initial_payment_status := CASE
    WHEN v_payment_method <> 'cod' AND v_payment_ref IS NOT NULL THEN 'submitted'
    ELSE 'pending'
  END;

  FOR v_coop_rec IN
    SELECT
      (g->>'cooperativeId')::UUID AS cooperative_id,
      COALESCE(g->>'deliveryMode', 'delivery') AS delivery_mode,
      NULLIF(UPPER(BTRIM(COALESCE(g->>'promoCode', ''))), '') AS promo_code,
      g->'items' AS items
    FROM jsonb_array_elements(p_payload->'groups') AS g
  LOOP
    SELECT c.id, c.status, c.deleted_at, c.name_ne, c.name_en, s.store_name_ne, s.store_name_en, s.is_published
    INTO v_prod
    FROM public.cooperatives c
    JOIN public.stores s ON s.cooperative_id = c.id
    WHERE c.id = v_coop_rec.cooperative_id;

    IF NOT FOUND OR v_prod.deleted_at IS NOT NULL OR v_prod.status <> 'approved' OR NOT v_prod.is_published THEN
      RAISE EXCEPTION 'सहकारी पसल स्वीकृत वा प्रकाशित छैन।';
    END IF;

    SELECT id INTO v_sub_id
    FROM public.subscriptions
    WHERE cooperative_id = v_coop_rec.cooperative_id
      AND status IN ('trial', 'active')
      AND ends_at > NOW()
    LIMIT 1;

    IF v_sub_id IS NULL THEN
      RAISE EXCEPTION '% को सदस्यता अवधि सक्रिय छैन।', v_prod.name_ne;
    END IF;

    SELECT * INTO v_deliv FROM public.delivery_configs WHERE cooperative_id = v_coop_rec.cooperative_id;

    v_delivery_mode := CASE
      WHEN v_coop_rec.delivery_mode = 'pickup' AND COALESCE(v_deliv.pickup_enabled, FALSE) THEN 'pickup'
      ELSE 'delivery'
    END;

    IF v_delivery_mode = 'delivery' AND (v_province IS NULL OR v_district IS NULL OR v_address IS NULL) THEN
      RAISE EXCEPTION 'डेलिभरीको लागि प्रदेश, जिल्ला र ठेगाना आवश्यक छ।';
    END IF;

    v_order_id := gen_random_uuid();
    v_suffix := UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', '') FROM 1 FOR 6));
    v_order_number := 'SB-' || EXTRACT(YEAR FROM TIMEZONE('Asia/Kathmandu', NOW()))::INT || '-' || v_suffix;
    v_invoice_number := 'INV-' || EXTRACT(YEAR FROM TIMEZONE('Asia/Kathmandu', NOW()))::INT || '-' || v_suffix;
    v_guest_token := ENCODE(extensions.gen_random_bytes(24), 'hex');
    v_subtotal := 0;

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_coop_rec.items)
    LOOP
      v_qty := FLOOR((v_item->>'quantity')::NUMERIC)::INT;
      IF v_qty < 1 OR v_qty > 500 THEN
        RAISE EXCEPTION 'अमान्य उत्पादन परिमाण।';
      END IF;

      SELECT id, cooperative_id, sku, name_ne, name_en, unit_label_ne, price_npr, discount_price_npr,
             stock_quantity, low_stock_threshold, status, is_prohibited, deleted_at
      INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'productId')::UUID
        AND cooperative_id = v_coop_rec.cooperative_id
      FOR UPDATE;

      IF NOT FOUND OR v_prod.deleted_at IS NOT NULL OR v_prod.status <> 'published' OR v_prod.is_prohibited THEN
        RAISE EXCEPTION 'उत्पादन हाल उपलब्ध छैन।';
      END IF;

      IF v_prod.stock_quantity < v_qty THEN
        RAISE EXCEPTION '"%" को स्टक अपुग छ (उपलब्ध: %)।', v_prod.name_ne, v_prod.stock_quantity;
      END IF;

      v_unit_price := CASE
        WHEN v_prod.discount_price_npr IS NOT NULL AND v_prod.discount_price_npr > 0 AND v_prod.discount_price_npr < v_prod.price_npr
          THEN v_prod.discount_price_npr
        ELSE v_prod.price_npr
      END;
      v_line_total := ROUND(v_unit_price * v_qty, 2);
      v_subtotal := ROUND(v_subtotal + v_line_total, 2);
    END LOOP;

    IF COALESCE(v_deliv.minimum_order_npr, 0) > 0 AND v_subtotal < v_deliv.minimum_order_npr THEN
      RAISE EXCEPTION 'न्यूनतम अर्डर रकम रु. % छ।', v_deliv.minimum_order_npr;
    END IF;

    v_discount := 0;
    v_promo_code := NULL;
    IF v_coop_rec.promo_code IS NOT NULL THEN
      SELECT * INTO v_promo
      FROM public.promotions
      WHERE cooperative_id = v_coop_rec.cooperative_id
        AND UPPER(code) = v_coop_rec.promo_code
        AND is_active = TRUE
        AND starts_at <= NOW()
        AND ends_at >= NOW()
        AND (max_uses IS NULL OR used_count < max_uses)
      FOR UPDATE;

      IF FOUND AND v_subtotal >= v_promo.min_order_npr THEN
        v_promo_code := v_coop_rec.promo_code;
        v_discount := CASE
          WHEN v_promo.discount_type = 'percentage' THEN ROUND((v_subtotal * LEAST(100, v_promo.discount_value)) / 100.0, 2)
          ELSE LEAST(v_subtotal, v_promo.discount_value)
        END;
        UPDATE public.promotions SET used_count = used_count + 1 WHERE id = v_promo.id;
      END IF;
    END IF;

    v_after_discount := GREATEST(0, v_subtotal - v_discount);
    IF v_delivery_mode = 'pickup' THEN
      v_delivery_fee := 0;
    ELSIF COALESCE(v_deliv.free_delivery_threshold_npr, 0) > 0 AND v_after_discount >= v_deliv.free_delivery_threshold_npr THEN
      v_delivery_fee := 0;
    ELSE
      v_delivery_fee := COALESCE(v_deliv.default_fee_npr, 0);
    END IF;
    v_total := ROUND(v_after_discount + v_delivery_fee, 2);

    INSERT INTO public.orders (
      id, checkout_group_id, order_number, invoice_number, cooperative_id,
      buyer_user_id, is_guest, guest_access_token, idempotency_key,
      customer_name, customer_phone, customer_email,
      delivery_mode, delivery_province, delivery_district, delivery_municipality,
      delivery_ward, delivery_address, delivery_note,
      subtotal_npr, discount_npr, delivery_fee_npr, total_npr, promo_code,
      status, payment_method, payment_status
    ) VALUES (
      v_order_id, v_checkout_group_id, v_order_number, v_invoice_number, v_coop_rec.cooperative_id,
      v_buyer_user_id, (v_buyer_user_id IS NULL), v_guest_token, v_idem_key,
      v_customer_name, v_customer_phone, v_customer_email,
      v_delivery_mode, v_province, v_district, v_municipality,
      v_ward, v_address, v_note,
      v_subtotal, v_discount, v_delivery_fee, v_total, v_promo_code,
      'pending', v_payment_method, v_initial_payment_status
    );

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_coop_rec.items)
    LOOP
      v_qty := FLOOR((v_item->>'quantity')::NUMERIC)::INT;
      SELECT id, sku, name_ne, name_en, unit_label_ne, price_npr, discount_price_npr,
             stock_quantity, low_stock_threshold
      INTO v_prod
      FROM public.products
      WHERE id = (v_item->>'productId')::UUID;

      v_unit_price := CASE
        WHEN v_prod.discount_price_npr IS NOT NULL AND v_prod.discount_price_npr > 0 AND v_prod.discount_price_npr < v_prod.price_npr
          THEN v_prod.discount_price_npr
        ELSE v_prod.price_npr
      END;
      v_line_total := ROUND(v_unit_price * v_qty, 2);
      v_new_qty := v_prod.stock_quantity - v_qty;

      UPDATE public.products
      SET stock_quantity = v_new_qty,
          availability_status = CASE WHEN v_new_qty = 0 THEN 'out_of_stock' ELSE 'in_stock' END,
          updated_at = NOW()
      WHERE id = v_prod.id;

      INSERT INTO public.order_items (
        order_id, cooperative_id, product_id, product_name_ne, product_name_en,
        sku, unit_label, unit_price_npr, quantity, line_total_npr
      ) VALUES (
        v_order_id, v_coop_rec.cooperative_id, v_prod.id, v_prod.name_ne, v_prod.name_en,
        v_prod.sku, v_prod.unit_label_ne, v_unit_price, v_qty, v_line_total
      );

      INSERT INTO public.inventory_movements (
        cooperative_id, product_id, movement_type, quantity_delta,
        previous_quantity, new_quantity, reference_id, note, created_by
      ) VALUES (
        v_coop_rec.cooperative_id, v_prod.id, 'order_deduction', -v_qty,
        v_prod.stock_quantity, v_new_qty, v_order_number, 'Order ' || v_order_number, v_buyer_user_id
      );

      IF v_new_qty <= v_prod.low_stock_threshold THEN
        INSERT INTO public.notifications (
          cooperative_id, type, title_ne, title_en, body_ne, body_en, action_url
        ) VALUES (
          v_coop_rec.cooperative_id, 'low_stock',
          'कम स्टक चेतावनी', 'Low Stock Alert',
          v_prod.name_ne || ' को मौज्दात ' || v_new_qty || ' मात्र बाँकी छ।',
          v_prod.name_en || ' is down to ' || v_new_qty || ' units.',
          '/cooperative'
        );
      END IF;
    END LOOP;

    INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
    VALUES (v_order_id, NULL, 'pending', 'Order placed', v_buyer_user_id);

    INSERT INTO public.payments (order_id, cooperative_id, method, amount_npr, status, transaction_reference)
    VALUES (v_order_id, v_coop_rec.cooperative_id, v_payment_method, v_total, v_initial_payment_status, v_payment_ref);

    SELECT store_name_ne, store_name_en INTO v_prod
    FROM public.stores WHERE cooperative_id = v_coop_rec.cooperative_id;

    INSERT INTO public.notifications (
      cooperative_id, type, title_ne, title_en, body_ne, body_en, action_url
    ) VALUES (
      v_coop_rec.cooperative_id, 'new_order',
      'नयाँ अर्डर प्राप्त भयो', 'New Order Received',
      'अर्डर ' || v_order_number || ' — रु. ' || v_total || ' (' || v_customer_name || ')',
      'Order ' || v_order_number || ' — NPR ' || v_total || ' from ' || v_customer_name,
      '/cooperative'
    );

    v_created_orders := v_created_orders || jsonb_build_array(jsonb_build_object(
      'id', v_order_id,
      'orderNumber', v_order_number,
      'invoiceNumber', v_invoice_number,
      'guestAccessToken', v_guest_token,
      'cooperativeNameNe', v_prod.store_name_ne,
      'cooperativeNameEn', v_prod.store_name_en,
      'totalNpr', v_total,
      'paymentMethod', v_payment_method
    ));
  END LOOP;

  RETURN jsonb_build_object('duplicatePrevented', FALSE, 'orders', v_created_orders);
END;
$$;

-- 3. Strict Order Status State Machine (prevents infinite stock inflation)
CREATE OR REPLACE FUNCTION public.update_coop_order_status(
  p_cooperative_id UUID,
  p_order_id UUID,
  p_status TEXT,
  p_payment_status TEXT,
  p_note TEXT,
  p_actor_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_item RECORD;
  v_prod RECORD;
  v_new_qty INTEGER;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND cooperative_id = p_cooperative_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'अर्डर फेला परेन।';
  END IF;

  IF p_status IS NOT NULL AND p_status <> '' AND p_status <> v_order.status THEN
    IF v_order.status IN ('cancelled', 'returned', 'refunded') THEN
      IF NOT (v_order.status = 'returned' AND p_status = 'refunded') THEN
        RAISE EXCEPTION 'रद्द वा फिर्ता भइसकेको अर्डरको स्थिति पुनः सक्रिय गर्न मिल्दैन।';
      END IF;
    END IF;

    IF v_order.status = 'delivered' AND p_status = 'cancelled' THEN
      RAISE EXCEPTION 'डेलिभरी भइसकेको अर्डर रद्द गर्न मिल्दैन। फिर्ता (Returned) प्रयोग गर्नुहोस्।';
    END IF;

    UPDATE public.orders
    SET status = p_status, updated_at = NOW()
    WHERE id = v_order.id AND cooperative_id = p_cooperative_id;

    INSERT INTO public.order_status_history (order_id, from_status, to_status, note, changed_by)
    VALUES (v_order.id, v_order.status, p_status, NULLIF(p_note, ''), p_actor_user_id);

    IF p_status IN ('cancelled', 'returned') AND v_order.status NOT IN ('cancelled', 'returned', 'refunded') THEN
      FOR v_item IN
        SELECT product_id, quantity FROM public.order_items
        WHERE order_id = v_order.id AND cooperative_id = p_cooperative_id
      LOOP
        SELECT stock_quantity INTO v_prod
        FROM public.products WHERE id = v_item.product_id FOR UPDATE;

        v_new_qty := v_prod.stock_quantity + v_item.quantity;
        UPDATE public.products
        SET stock_quantity = v_new_qty, availability_status = 'in_stock', updated_at = NOW()
        WHERE id = v_item.product_id;

        INSERT INTO public.inventory_movements (
          cooperative_id, product_id, movement_type, quantity_delta,
          previous_quantity, new_quantity, reference_id, note, created_by
        ) VALUES (
          p_cooperative_id, v_item.product_id, 'order_restock', v_item.quantity,
          v_prod.stock_quantity, v_new_qty, v_order.order_number,
          'Restocked on order ' || p_status, p_actor_user_id
        );
      END LOOP;
    END IF;
  END IF;

  IF p_payment_status IS NOT NULL AND p_payment_status IN ('pending', 'submitted', 'verified', 'failed', 'refunded') THEN
    UPDATE public.orders
    SET payment_status = p_payment_status, updated_at = NOW()
    WHERE id = v_order.id AND cooperative_id = p_cooperative_id;

    UPDATE public.payments
    SET status = p_payment_status, verified_by = p_actor_user_id, verified_at = NOW()
    WHERE order_id = v_order.id AND cooperative_id = p_cooperative_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'order_number', v_order.order_number,
    'customer_phone', v_order.customer_phone
  );
END;
$$;

-- 4. Single-Execution Guard on Subscription Payment Verification
CREATE OR REPLACE FUNCTION public.verify_subscription_payment(
  p_payment_id UUID,
  p_decision TEXT,
  p_actor_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment RECORD;
  v_status TEXT;
  v_days INTEGER;
BEGIN
  IF p_decision NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'अमान्य प्रमाणीकरण निर्णय।';
  END IF;

  SELECT * INTO v_payment FROM public.subscription_payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'भुक्तानी फेला परेन।';
  END IF;

  IF v_payment.status <> 'pending' THEN
    RAISE EXCEPTION 'यो भुक्तानी पहिले नै "%" को रूपमा प्रक्रिया भइसकेको छ।', v_payment.status;
  END IF;

  v_status := p_decision;

  UPDATE public.subscription_payments
  SET status = v_status, verified_by = p_actor_user_id, verified_at = NOW()
  WHERE id = v_payment.id;

  IF v_status = 'verified' THEN
    v_days := CASE WHEN v_payment.billing_cycle = 'annual' THEN 365 ELSE 30 END;
    UPDATE public.subscriptions
    SET status = 'cancelled', updated_at = NOW()
    WHERE cooperative_id = v_payment.cooperative_id AND status IN ('trial', 'active');

    INSERT INTO public.subscriptions (cooperative_id, plan_id, billing_cycle, status, starts_at, ends_at, assigned_by)
    VALUES (v_payment.cooperative_id, v_payment.plan_id, v_payment.billing_cycle, 'active', NOW(), NOW() + make_interval(days => v_days), p_actor_user_id);
  END IF;

  RETURN jsonb_build_object('ok', TRUE);
END;
$$;
