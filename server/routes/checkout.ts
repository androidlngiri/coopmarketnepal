import crypto from 'crypto';
import { Router } from 'express';
import { rateLimit, requireAuth } from '../auth.ts';
import { isValidNepalMobile, normalizeNepalPhone, sendAkashSms, verifyOtpCode } from '../akash-sms.ts';
import { requireSupabaseAdmin } from '../supabase-admin.ts';
import { isCoopLiveStatus } from '../../shared/organization-types.ts';

export const checkoutRouter = Router();

interface CartItemInput {
  productId: string;
  quantity: number;
}

interface CoopCheckoutOption {
  deliveryMode?: 'delivery' | 'pickup';
  promoCode?: string;
}

async function buildValidatedGroups(
  items: CartItemInput[],
  coopOptions: Record<string, CoopCheckoutOption> = {}
) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('कार्ट खाली छ।');
  }

  const sb = requireSupabaseAdmin();
  const productIds = Array.from(new Set(items.map((i) => String(i.productId)).filter(Boolean)));
  if (productIds.length === 0) {
    throw new Error('कार्ट खाली छ।');
  }

  const { data: rawProducts, error: prodErr } = await sb
    .from('products')
    .select(
      `*,
       product_images (image_url, is_primary, sort_order),
       cooperatives!inner (id, name_ne, name_en, slug, status, deleted_at, stores!inner (store_name_ne, store_name_en, is_published))`
    )
    .is('deleted_at', null)
    .in('id', productIds);

  if (prodErr) throw new Error(prodErr.message);

  const productMap = new Map<string, Record<string, unknown>>();
  for (const raw of rawProducts || []) {
    productMap.set(String(raw.id), raw as Record<string, unknown>);
  }

  const byCoop = new Map<
    string,
    {
      cooperative: Record<string, unknown>;
      deliveryConfig: Record<string, unknown> | undefined;
      items: Array<{
        product: Record<string, unknown>;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
      }>;
      subtotal: number;
      discount: number;
      deliveryFee: number;
      total: number;
      promoCode: string | null;
      promoApplied: boolean;
      promoError: string | null;
      deliveryMode: 'delivery' | 'pickup';
    }
  >();

  for (const item of items) {
    const qty = Math.floor(Number(item.quantity));
    if (!item.productId || qty < 1 || qty > 500) {
      throw new Error('अमान्य उत्पादन परिमाण।');
    }

    const raw = productMap.get(String(item.productId));
    if (!raw) {
      throw new Error('कार्टमा रहेको एउटा उत्पादन फेला परेन।');
    }

    const coop = (Array.isArray(raw.cooperatives) ? raw.cooperatives[0] : raw.cooperatives) as Record<string, unknown>;
    const store = (Array.isArray(coop?.stores) ? coop.stores[0] : coop?.stores) as Record<string, unknown>;
    const imgs = (raw.product_images as Array<{ image_url: string; is_primary?: boolean }>) || [];
    const primaryImg = imgs.find((i) => i.is_primary)?.image_url || imgs[0]?.image_url || null;

    if (!isCoopLiveStatus(String(coop.status || '')) || coop.deleted_at || !store?.is_published) {
      throw new Error(`यो पसल हाल उपलब्ध वा प्रकाशित छैन (${coop.name_ne})।`);
    }
    if (raw.status !== 'published' || raw.is_prohibited || raw.availability_status === 'discontinued') {
      throw new Error(`उत्पादन हाल उपलब्ध छैन (${raw.name_ne})।`);
    }
    if (raw.availability_status === 'out_of_stock' || Number(raw.stock_quantity) < qty) {
      throw new Error(`"${raw.name_ne}" को स्टक अपुग छ (उपलब्ध: ${raw.stock_quantity})।`);
    }

    const coopId = String(coop.id);
    if (!byCoop.has(coopId)) {
      const [{ data: activeSub }, { data: deliveryConfig }] = await Promise.all([
        sb
          .from('subscriptions')
          .select('id')
          .eq('cooperative_id', coopId)
          .in('status', ['trial', 'active'])
          .gt('ends_at', new Date().toISOString())
          .limit(1)
          .maybeSingle(),
        sb.from('delivery_configs').select('*').eq('cooperative_id', coopId).maybeSingle(),
      ]);

      if (!activeSub) {
        throw new Error(`${coop.name_ne} को सदस्यता अवधि सक्रिय छैन।`);
      }

      const opt = coopOptions[coopId] || {};
      byCoop.set(coopId, {
        cooperative: {
          id: coopId,
          slug: coop.slug,
          name_ne: coop.name_ne,
          name_en: coop.name_en,
          store_name_ne: store.store_name_ne,
          store_name_en: store.store_name_en,
        },
        deliveryConfig: deliveryConfig || undefined,
        items: [],
        subtotal: 0,
        discount: 0,
        deliveryFee: 0,
        total: 0,
        promoCode: opt.promoCode ? String(opt.promoCode).trim().toUpperCase() : null,
        promoApplied: false,
        promoError: null,
        deliveryMode: opt.deliveryMode === 'pickup' && deliveryConfig?.pickup_enabled ? 'pickup' : 'delivery',
      });
    }

    const unitPrice =
      raw.discount_price_npr !== null &&
      Number(raw.discount_price_npr) > 0 &&
      Number(raw.discount_price_npr) < Number(raw.price_npr)
        ? Number(raw.discount_price_npr)
        : Number(raw.price_npr);
    const lineTotal = Number((unitPrice * qty).toFixed(2));

    const { cooperatives: _coops, product_images: _imgs, ...productRest } = raw;
    const productSummary: Record<string, unknown> = { ...productRest, image_url: primaryImg };

    const group = byCoop.get(coopId)!;
    group.items.push({ product: productSummary, quantity: qty, unitPrice, lineTotal });
    group.subtotal = Number((group.subtotal + lineTotal).toFixed(2));
  }

  const groups = Array.from(byCoop.values());
  const nowIso = new Date().toISOString();

  for (const g of groups) {
    const minOrder = Number(g.deliveryConfig?.minimum_order_npr || 0);
    if (minOrder > 0 && g.subtotal < minOrder) {
      throw new Error(`${g.cooperative.store_name_ne} को न्यूनतम अर्डर रकम रु. ${minOrder} छ।`);
    }

    if (g.promoCode) {
      const { data: promos } = await sb
        .from('promotions')
        .select('*')
        .eq('cooperative_id', g.cooperative.id)
        .eq('is_active', true)
        .lte('starts_at', nowIso)
        .gte('ends_at', nowIso);

      const promo = (promos || []).find(
        (p: Record<string, unknown>) =>
          String(p.code).toUpperCase() === g.promoCode &&
          (p.max_uses === null || Number(p.used_count) < Number(p.max_uses))
      ) as
        | { discount_type: 'percentage' | 'flat'; discount_value: number; min_order_npr: number }
        | undefined;

      if (promo) {
        if (g.subtotal >= Number(promo.min_order_npr)) {
          const pct = Math.min(100, Math.max(0, Number(promo.discount_value)));
          g.discount =
            promo.discount_type === 'percentage'
              ? Number(((g.subtotal * pct) / 100).toFixed(2))
              : Math.min(g.subtotal, Math.max(0, Number(promo.discount_value)));
          g.promoApplied = true;
        } else {
          g.promoError = `कूपन "${g.promoCode}" का लागि न्यूनतम अर्डर रु. ${promo.min_order_npr} आवश्यक छ।`;
          g.promoCode = null;
        }
      } else {
        g.promoError = `कूपन "${g.promoCode}" मान्य छैन वा म्याद सकिएको छ।`;
        g.promoCode = null;
      }
    }

    const afterDiscount = Math.max(0, g.subtotal - g.discount);
    if (g.deliveryMode === 'pickup') {
      g.deliveryFee = 0;
    } else {
      const threshold = Number(g.deliveryConfig?.free_delivery_threshold_npr || 0);
      const defaultFee = Number(g.deliveryConfig?.default_fee_npr || 0);
      g.deliveryFee = threshold > 0 && afterDiscount >= threshold ? 0 : defaultFee;
    }

    g.total = Number((afterDiscount + g.deliveryFee).toFixed(2));
  }

  return groups;
}

async function getEffectiveCodOtpThreshold(sb: ReturnType<typeof requireSupabaseAdmin>): Promise<number> {
  const fallback = Number(process.env.COD_OTP_THRESHOLD_NPR || 10000);
  try {
    const { data } = await sb.from('platform_settings').select('value_json').eq('key', 'branding').maybeSingle();
    const raw = data?.value_json as Record<string, unknown> | string | null;
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const val = Number(obj?.cod_otp_threshold_npr);
    return Number.isFinite(val) && val >= 0 ? val : fallback;
  } catch {
    return fallback;
  }
}

checkoutRouter.post('/validate-cart', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const [groups, codOtpThresholdNpr] = await Promise.all([
      buildValidatedGroups(req.body?.items || [], req.body?.coopOptions || {}),
      getEffectiveCodOtpThreshold(sb),
    ]);
    const grandTotal = groups.reduce((acc, g) => acc + g.total, 0);
    res.json({ groups, grandTotal, codOtpThresholdNpr });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'कार्ट प्रमाणीकरण असफल।' });
  }
});

checkoutRouter.post('/place-order', rateLimit('place_order', 10, 5 * 60 * 1000), async (req, res) => {
  const {
    items,
    coopOptions,
    customerName,
    customerPhone,
    customerEmail,
    deliveryProvince,
    deliveryDistrict,
    deliveryMunicipality,
    deliveryWard,
    deliveryAddress,
    deliveryNote,
    paymentMethod,
    paymentReference,
    otpCode,
    idempotencyKey,
  } = req.body || {};

  if (!customerName || !customerPhone) {
    return res.status(400).json({ error: 'ग्राहकको नाम र मोबाइल नम्बर आवश्यक छ।' });
  }

  const normalizedPhone = normalizeNepalPhone(String(customerPhone));
  if (!isValidNepalMobile(normalizedPhone)) {
    return res.status(400).json({ error: 'मान्य नेपाली मोबाइल नम्बर प्रविष्ट गर्नुहोस्।' });
  }

  const allowedMethods = ['cod', 'bank_transfer', 'qr_manual', 'fonepay', 'nepalpay_qr', 'connectips'];
  if (!allowedMethods.includes(paymentMethod)) {
    return res.status(400).json({ error: 'अमान्य भुक्तानी विधि।' });
  }

  const cleanPaymentRef = paymentReference ? String(paymentReference).trim() : '';
  if (paymentMethod !== 'cod' && cleanPaymentRef.length < 4) {
    return res.status(400).json({
      error: 'बैंक वा QR भुक्तानीका लागि कम्तीमा ४ अक्षरको ट्रान्जेक्सन रिफरेन्स नम्बर आवश्यक छ।',
    });
  }

  const rawIdem = idempotencyKey ? String(idempotencyKey).trim() : '';
  if (rawIdem && rawIdem.length < 16) {
    return res.status(400).json({ error: 'अमान्य अर्डर अनुरोध कुञ्जी।' });
  }

  const authUser = req.authUser || null;
  const hasVerifiedSessionPhone = Boolean(
    authUser &&
      authUser.phone_verified_at &&
      authUser.phone &&
      normalizeNepalPhone(authUser.phone) === normalizedPhone
  );

  const sb = requireSupabaseAdmin();
  const COD_OTP_THRESHOLD_NPR = await getEffectiveCodOtpThreshold(sb);

  try {
    const groups = await buildValidatedGroups(items, coopOptions);
    const grandTotal = groups.reduce((acc, g) => acc + Number(g.total || 0), 0);

    for (const g of groups) {
      if (g.deliveryMode === 'delivery' && (!deliveryProvince || !deliveryDistrict || !deliveryAddress)) {
        return res.status(400).json({ error: 'डेलिभरीको लागि प्रदेश, जिल्ला र ठेगाना आवश्यक छ।' });
      }
    }

    // Cost-saving & frictionless QR/guest checkout:
    // Require SMS OTP only for high-value unverified COD orders (> NPR 10,000)
    const requiresOtp = !hasVerifiedSessionPhone && paymentMethod === 'cod' && grandTotal > COD_OTP_THRESHOLD_NPR;

    if (requiresOtp) {
      if (!otpCode) {
        return res.status(400).json({
          error: `रु. ${COD_OTP_THRESHOLD_NPR} भन्दा बढीको COD अर्डर पुष्टि गर्न मोबाइल OTP प्रमाणीकरण आवश्यक छ।`,
          code: 'OTP_REQUIRED',
        });
      }
      const otpCheck = await verifyOtpCode({
        phone: normalizedPhone,
        purpose: 'guest_checkout',
        code: String(otpCode),
      });
      if (!otpCheck.valid) {
        return res.status(400).json({ error: otpCheck.error || 'गलत OTP कोड।' });
      }

      // Stamp verified phone onto logged-in account if empty or matching so future checkouts are 1-click
      if (authUser && (!authUser.phone || normalizeNepalPhone(authUser.phone) === normalizedPhone)) {
        const { data: phoneTaken } = await sb
          .from('profiles')
          .select('id')
          .eq('phone', normalizedPhone)
          .neq('id', authUser.id)
          .limit(1)
          .maybeSingle();

        if (!phoneTaken) {
          await sb
            .from('profiles')
            .update({
              phone: normalizedPhone,
              phone_verified_at: new Date().toISOString(),
            })
            .eq('id', authUser.id);
        }
      }
    }

    const scopedIdempotencyKey = rawIdem
      ? crypto
          .createHash('sha256')
          .update(`${authUser?.id || normalizedPhone}:${rawIdem}`)
          .digest('hex')
          .slice(0, 48)
      : null;

    const payload = {
      idempotencyKey: scopedIdempotencyKey,
      buyerUserId: authUser?.id ?? null,
      customerName: String(customerName).trim(),
      customerPhone: normalizedPhone,
      customerEmail: customerEmail ? String(customerEmail).trim() : null,
      deliveryProvince: deliveryProvince || null,
      deliveryDistrict: deliveryDistrict || null,
      deliveryMunicipality: deliveryMunicipality || null,
      deliveryWard: deliveryWard || null,
      deliveryAddress: deliveryAddress || null,
      deliveryNote: deliveryNote || null,
      paymentMethod,
      paymentReference: cleanPaymentRef || null,
      groups: groups.map((g) => ({
        cooperativeId: g.cooperative.id,
        deliveryMode: g.deliveryMode,
        promoCode: g.promoCode,
        items: g.items.map((line) => ({
          productId: line.product.id,
          quantity: line.quantity,
        })),
      })),
    };

    const { data: rpcResult, error: rpcErr } = await sb.rpc('place_multi_coop_checkout', {
      p_payload: payload,
    });

    if (rpcErr) {
      console.error('[place-order] RPC error:', rpcErr.message);
      const safeUserMsg = /[\u0900-\u097F]/.test(rpcErr.message || '')
        ? rpcErr.message
        : 'अर्डर प्रक्रिया असफल भयो। कृपया पुनः प्रयास गर्नुहोस्।';
      return res.status(400).json({ error: safeUserMsg });
    }

    const result = rpcResult as {
      duplicatePrevented?: boolean;
      orders?: Array<{
        orderNumber?: string;
        totalNpr?: number;
      }>;
    };

    if (result.duplicatePrevented) {
      return res.json({ duplicatePrevented: true, orders: result.orders || [] });
    }

    const createdOrders = result.orders || [];
    // Send paid order confirmation SMS only when explicitly enabled to keep SMS costs minimal
    if (process.env.ENABLE_ORDER_CONFIRMATION_SMS === 'true') {
      const orderListText = createdOrders.map((o) => `${o.orderNumber} (Rs.${o.totalNpr})`).join(', ');
      await sendAkashSms({
        to: normalizedPhone,
        text: `Sahakari Bazar Nepal: Order confirmed (${orderListText}). Thank you!`,
        purpose: 'order_confirmation',
      });
    }

    res.status(201).json({
      orders: createdOrders,
      phoneVerifiedUpdated: requiresOtp && Boolean(authUser),
      otpRequiredForOrder: requiresOtp,
    });
  } catch (err) {
    console.error('[place-order] Error:', err);
    const msg = err instanceof Error ? err.message : '';
    const safeMsg = /[\u0900-\u097F]/.test(msg) ? msg : 'अर्डर प्रक्रिया असफल भयो।';
    res.status(400).json({ error: safeMsg });
  }
});

function safeCourierUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function parseCourierFromHistory(history: Array<{ note?: string | null; to_status?: string; created_at?: string }>) {
  let courier: { name: string; trackingNumber: string; trackingUrl: string | null; updatedAt?: string } | null = null;
  for (const h of history) {
    const rawNote = String(h.note || '');
    const marker = '[COURIER_JSON]';
    const idx = rawNote.indexOf(marker);
    if (idx !== -1) {
      try {
        const parsed = JSON.parse(rawNote.slice(idx + marker.length).trim()) as Record<string, unknown>;
        const name = String(parsed.courierName || '').trim();
        const trackingNumber = String(parsed.trackingNumber || '').trim();
        const trackingUrl = safeCourierUrl(parsed.trackingUrl);
        if (name || trackingNumber || trackingUrl) {
          courier = { name, trackingNumber, trackingUrl, updatedAt: h.created_at };
        }
      } catch {
        // ignore malformed marker
      }
    }
  }
  return courier;
}

function safeTokenEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// Secure Guest Order Tracking (requires unguessable guestAccessToken)
checkoutRouter.get('/track', async (req, res) => {
  const { orderNumber, token } = req.query;
  if (!orderNumber || !token) {
    return res.status(400).json({ error: 'अर्डर नम्बर र सुरक्षा टोकन आवश्यक छ।' });
  }

  const sb = requireSupabaseAdmin();
  const { data: rawOrder } = await sb
    .from('orders')
    .select(
      `*,
       cooperatives!inner (name_ne, name_en, slug, contact_phone, pan_vat_number, province, district, municipality, ward_number, tole_address, stores!inner (store_name_ne, store_name_en))`
    )
    .eq('order_number', String(orderNumber).trim())
    .eq('guest_access_token', String(token).trim())
    .limit(1)
    .maybeSingle();

  if (!rawOrder) {
    return res.status(404).json({ error: 'अर्डर फेला परेन वा सुरक्षा टोकन मिलेन।' });
  }

  const coop = (Array.isArray(rawOrder.cooperatives) ? rawOrder.cooperatives[0] : rawOrder.cooperatives) as Record<
    string,
    unknown
  >;
  const store = (Array.isArray(coop?.stores) ? coop.stores[0] : coop?.stores) as Record<string, unknown>;
  const { cooperatives: _c, ...orderRest } = rawOrder as Record<string, unknown>;
  const sellerAddress = [coop?.tole_address, coop?.ward_number ? `वडा ${coop.ward_number}` : '', coop?.municipality, coop?.district, coop?.province]
    .filter(Boolean)
    .join(', ');
  const order = {
    ...orderRest,
    cooperative_name_ne: coop?.name_ne,
    cooperative_name_en: coop?.name_en,
    cooperative_slug: coop?.slug,
    cooperative_phone: coop?.contact_phone,
    cooperative_pan_vat: coop?.pan_vat_number || null,
    cooperative_address: sellerAddress || null,
    store_name_ne: store?.store_name_ne,
    store_name_en: store?.store_name_en,
  };

  const [itemsRes, histRes] = await Promise.all([
    sb.from('order_items').select('*, products (slug)').eq('order_id', rawOrder.id),
    sb.from('order_status_history').select('*').eq('order_id', rawOrder.id).order('created_at', { ascending: true }),
  ]);

  const history = (histRes.data || []) as Array<{ id: string; to_status: string; note: string; created_at: string }>;
  const courier = parseCourierFromHistory(history);
  const cleanHistory = history.map((h) => ({
    ...h,
    note: String(h.note || '').includes('[COURIER_JSON]') ? String(h.note).split('[COURIER_JSON]')[0].trim() : h.note,
  }));

  const items = (itemsRes.data || []).map((it: Record<string, unknown>) => {
    const prod = (Array.isArray(it.products) ? it.products[0] : it.products) as Record<string, unknown> | null;
    const { products: _p, ...rest } = it;
    return {
      ...rest,
      product_slug: typeof prod?.slug === 'string' ? prod.slug : null,
    };
  });

  res.json({ order, items, history: cleanHistory, courier });
});

// Buyer Self-Cancel (only while status is 'pending'; signed-in owner OR guest orderNumber+token)
checkoutRouter.post('/cancel', rateLimit('buyer_cancel_order', 10, 10 * 60 * 1000), async (req, res) => {
  const orderNumber = String(req.body?.orderNumber || '').trim();
  const token = String(req.body?.token || '').trim();
  const reason = String(req.body?.reason || '').trim().slice(0, 300);
  if (!orderNumber) return res.status(400).json({ error: 'अर्डर नम्बर आवश्यक छ।' });

  const sb = requireSupabaseAdmin();
  const { data: ord } = await sb
    .from('orders')
    .select('id, order_number, cooperative_id, buyer_user_id, guest_access_token, status')
    .eq('order_number', orderNumber)
    .limit(1)
    .maybeSingle();

  if (!ord) return res.status(404).json({ error: 'अर्डर फेला परेन।' });

  const isOwner = Boolean(req.authUser && ord.buyer_user_id && String(ord.buyer_user_id) === req.authUser.id);
  const hasValidToken = Boolean(token && ord.guest_access_token && safeTokenEquals(token, String(ord.guest_access_token)));
  if (!isOwner && !hasValidToken) {
    return res.status(403).json({ error: 'यो अर्डर रद्द गर्ने अनुमति छैन।' });
  }
  if (String(ord.status) !== 'pending') {
    return res.status(400).json({
      error: 'प्रशोधन सुरु भइसकेको वा पठाइएको अर्डर आफैं रद्द गर्न मिल्दैन। कृपया विक्रेतासँग सम्पर्क वा उजुरी अनुरोध पठाउनुहोस्।',
    });
  }

  const noteText = reason ? `क्रेताद्वारा रद्द: ${reason}` : 'क्रेताद्वारा स्वयं रद्द गरिएको।';
  const { error: rpcErr } = await sb.rpc('update_coop_order_status', {
    p_cooperative_id: ord.cooperative_id,
    p_order_id: ord.id,
    p_status: 'cancelled',
    p_payment_status: null,
    p_note: noteText,
    p_actor_user_id: req.authUser?.id || null,
  });

  if (rpcErr) {
    const nowIso = new Date().toISOString();
    const { error: updErr } = await sb.from('orders').update({ status: 'cancelled', updated_at: nowIso }).eq('id', ord.id);
    if (updErr) return res.status(500).json({ error: 'अर्डर रद्द गर्न सकिएन।' });
    await sb.from('order_status_history').insert({
      order_id: ord.id,
      from_status: 'pending',
      to_status: 'cancelled',
      note: noteText,
      changed_by: req.authUser?.id || null,
    });
  }

  const { data: coopOwner } = await sb
    .from('cooperatives')
    .select('owner_user_id')
    .eq('id', ord.cooperative_id)
    .maybeSingle();
  if (coopOwner?.owner_user_id) {
    await sb.from('notifications').insert({
      recipient_user_id: coopOwner.owner_user_id,
      type: 'order_cancelled_by_buyer',
      title_ne: `अर्डर ${ord.order_number} क्रेताद्वारा रद्द`,
      title_en: `Order ${ord.order_number} Cancelled by Buyer`,
      body_ne: noteText,
      body_en: reason ? `Cancelled by buyer: ${reason}` : 'Cancelled by buyer while pending.',
      action_url: '/cooperative?tab=orders',
    });
  }

  res.json({ ok: true, status: 'cancelled' });
});

// Buyer Return / Refund / Dispute Request (creates real support_tickets + support_messages rows)
checkoutRouter.post('/dispute', rateLimit('buyer_dispute', 8, 15 * 60 * 1000), async (req, res) => {
  const orderNumber = String(req.body?.orderNumber || '').trim();
  const token = String(req.body?.token || '').trim();
  const requestType = req.body?.requestType === 'return' ? 'order_return' : 'order_dispute';
  const message = String(req.body?.message || '').trim().slice(0, 1200);
  if (!orderNumber) return res.status(400).json({ error: 'अर्डर नम्बर आवश्यक छ।' });
  if (message.length < 10) {
    return res.status(400).json({ error: 'कृपया कम्तीमा १० अक्षरमा समस्या वा फिर्ताको कारण उल्लेख गर्नुहोस्।' });
  }

  const sb = requireSupabaseAdmin();
  const { data: ord } = await sb
    .from('orders')
    .select('id, order_number, cooperative_id, buyer_user_id, guest_access_token, customer_name, customer_phone, status, total_npr')
    .eq('order_number', orderNumber)
    .limit(1)
    .maybeSingle();
  if (!ord) return res.status(404).json({ error: 'अर्डर फेला परेन।' });

  const isOwner = Boolean(req.authUser && ord.buyer_user_id && String(ord.buyer_user_id) === req.authUser.id);
  const hasValidToken = Boolean(token && ord.guest_access_token && safeTokenEquals(token, String(ord.guest_access_token)));
  if (!isOwner && !hasValidToken) {
    return res.status(403).json({ error: 'यो अर्डरमा उजुरी वा फिर्ता अनुरोध पठाउने अनुमति छैन।' });
  }

  const subjectLabel =
    requestType === 'order_return'
      ? `फिर्ता अनुरोध (Return): ${ord.order_number}`
      : `अर्डर उजुरी / विवाद (Dispute): ${ord.order_number}`;

  const { data: ticket, error: ticketErr } = await sb
    .from('support_tickets')
    .insert({
      cooperative_id: ord.cooperative_id,
      user_id: req.authUser?.id || null,
      subject: subjectLabel,
      category: requestType,
      priority: requestType === 'order_dispute' ? 'high' : 'normal',
      status: 'open',
    })
    .select('id')
    .single();

  if (ticketErr || !ticket) {
    console.error('[POST /orders/dispute] Error:', ticketErr?.message);
    return res.status(500).json({ error: 'अनुरोध दर्ता गर्न सकिएन।' });
  }

  const bodyText = `अर्डर: ${ord.order_number} (रु. ${ord.total_npr}, स्थिति: ${ord.status})\nक्रेता: ${ord.customer_name} (${ord.customer_phone})\nविवरण:\n${message}`;
  await sb.from('support_messages').insert({
    ticket_id: ticket.id,
    sender_user_id: req.authUser?.id || null,
    sender_role: 'buyer',
    message: bodyText,
  });

  const { data: coopOwner } = await sb
    .from('cooperatives')
    .select('owner_user_id')
    .eq('id', ord.cooperative_id)
    .maybeSingle();
  if (coopOwner?.owner_user_id) {
    await sb.from('notifications').insert({
      recipient_user_id: coopOwner.owner_user_id,
      type: 'order_dispute_opened',
      title_ne: subjectLabel,
      title_en: subjectLabel,
      body_ne: message.slice(0, 140),
      body_en: message.slice(0, 140),
      action_url: '/cooperative?tab=support',
    });
  }

  res.status(201).json({
    ok: true,
    ticketId: String(ticket.id),
    ticketRef: String(ticket.id).slice(0, 8).toUpperCase(),
  });
});

// Registered Buyer Account Router (mounted at /api/buyer and /api/checkout/buyer for compatibility)
export const buyerRouter = Router();

buyerRouter.get('/orders', requireAuth, async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: orders, error } = await sb
    .from('orders')
    .select(
      `*,
       cooperatives (id, slug, stores (store_name_ne, store_name_en)),
       order_items (*, products (slug, stock_quantity, availability_status, status, product_images (image_url, is_primary)))`
    )
    .eq('buyer_user_id', req.authUser!.id)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[buyer/orders] Error:', error.message);
    return res.status(500).json({ error: 'अर्डर सूची लोड गर्न असफल भयो।' });
  }

  const enriched = (orders || []).map((o: Record<string, unknown>) => {
    const coop = (Array.isArray(o.cooperatives) ? o.cooperatives[0] : o.cooperatives) as Record<string, unknown> | null;
    const store = (Array.isArray(coop?.stores) ? coop.stores[0] : coop?.stores) as Record<string, unknown> | null;
    const rawItems = (o.order_items as Array<Record<string, unknown>>) || [];
    const items = rawItems.map((it) => {
      const prod = (Array.isArray(it.products) ? it.products[0] : it.products) as Record<string, unknown> | null;
      const imgs = (prod?.product_images as Array<{ image_url: string; is_primary?: boolean }>) || [];
      const { products: _p, ...itRest } = it;
      return {
        ...itRest,
        cooperative_id: o.cooperative_id,
        cooperative_slug: coop?.slug ?? null,
        store_name_ne: store?.store_name_ne ?? null,
        store_name_en: store?.store_name_en ?? null,
        product_slug: prod?.slug ?? null,
        stock_quantity: prod?.stock_quantity ?? 0,
        availability_status: prod?.availability_status ?? 'out_of_stock',
        product_status: prod?.status ?? 'draft',
        image_url: imgs.find((i) => i.is_primary)?.image_url || imgs[0]?.image_url || null,
      };
    });
    const { cooperatives: _c, order_items: _items, ...rest } = o;
    return {
      ...rest,
      cooperative_slug: coop?.slug ?? null,
      store_name_ne: store?.store_name_ne ?? null,
      store_name_en: store?.store_name_en ?? null,
      items,
    };
  });

  res.json({ orders: enriched });
});

buyerRouter.get('/addresses', requireAuth, async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: addresses, error } = await sb
    .from('buyer_addresses')
    .select('*')
    .eq('user_id', req.authUser!.id)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) {
    console.error('[buyer/addresses] Error:', error.message);
    return res.status(500).json({ error: 'ठेगाना सूची लोड गर्न असफल भयो।' });
  }
  res.json({ addresses: addresses || [] });
});

buyerRouter.post('/addresses', requireAuth, async (req, res) => {
  const { label, recipientName, phone, province, district, municipality, wardNumber, streetAddress } = req.body || {};
  if (!recipientName || !phone || !province || !district || !municipality || !wardNumber || !streetAddress) {
    return res.status(400).json({ error: 'ठेगानाका सबै विवरण आवश्यक छन्।' });
  }
  const normalized = normalizeNepalPhone(String(phone));
  if (!isValidNepalMobile(normalized)) {
    return res.status(400).json({ error: 'मान्य नेपाली मोबाइल नम्बर प्रविष्ट गर्नुहोस्।' });
  }
  const sb = requireSupabaseAdmin();
  const { data, error } = await sb
    .from('buyer_addresses')
    .insert({
      user_id: req.authUser!.id,
      label: label || 'Home',
      recipient_name: String(recipientName).trim(),
      phone: normalized,
      province,
      district,
      municipality,
      ward_number: wardNumber,
      street_address: String(streetAddress).trim(),
    })
    .select('id')
    .single();
  if (error) {
    console.error('[buyer/addresses POST] Error:', error.message);
    return res.status(400).json({ error: 'ठेगाना सुरक्षित गर्न सकिएन।' });
  }
  res.status(201).json({ id: data.id });
});

buyerRouter.patch('/addresses/:id', requireAuth, async (req, res) => {
  const { label, recipientName, phone, province, district, municipality, wardNumber, streetAddress } = req.body || {};
  if (!recipientName || !phone || !province || !district || !municipality || !wardNumber || !streetAddress) {
    return res.status(400).json({ error: 'ठेगानाका सबै विवरण आवश्यक छन्।' });
  }
  const normalized = normalizeNepalPhone(String(phone));
  if (!isValidNepalMobile(normalized)) {
    return res.status(400).json({ error: 'मान्य नेपाली मोबाइल नम्बर प्रविष्ट गर्नुहोस्।' });
  }
  const sb = requireSupabaseAdmin();
  const { data, error } = await sb
    .from('buyer_addresses')
    .update({
      label: String(label || 'Home').trim(),
      recipient_name: String(recipientName).trim(),
      phone: normalized,
      province: String(province).trim(),
      district: String(district).trim(),
      municipality: String(municipality).trim(),
      ward_number: String(wardNumber).trim(),
      street_address: String(streetAddress).trim(),
    })
    .eq('id', req.params.id)
    .eq('user_id', req.authUser!.id)
    .select('*')
    .maybeSingle();

  if (error) {
    console.error('[buyer/addresses PATCH] Error:', error.message);
    return res.status(400).json({ error: 'ठेगाना अद्यावधिक गर्न सकिएन।' });
  }
  if (!data) {
    return res.status(404).json({ error: 'ठेगाना फेला परेन।' });
  }
  res.json({ ok: true, address: data });
});

buyerRouter.delete('/addresses/:id', requireAuth, async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { error } = await sb
    .from('buyer_addresses')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.authUser!.id);
  if (error) {
    console.error('[buyer/addresses DELETE] Error:', error.message);
    return res.status(400).json({ error: 'ठेगाना हटाउन सकिएन।' });
  }
  res.json({ ok: true });
});

buyerRouter.get('/wishlist', requireAuth, async (req, res) => {
  const sb = requireSupabaseAdmin();
  const { data: rows, error } = await sb
    .from('wishlists')
    .select(
      `product_id,
       products!inner (
         *,
         product_images (image_url, is_primary),
         cooperatives!inner (slug, stores!inner (store_name_ne, store_name_en))
       )`
    )
    .eq('user_id', req.authUser!.id);

  if (error) {
    console.error('[buyer/wishlist] Error:', error.message);
    return res.status(500).json({ error: 'इच्छासूची लोड गर्न असफल भयो।' });
  }

  const items = (rows || []).map((r: Record<string, unknown>) => {
    const p = (Array.isArray(r.products) ? r.products[0] : r.products) as Record<string, unknown>;
    const imgs = (p.product_images as Array<{ image_url: string; is_primary?: boolean }>) || [];
    const coop = (Array.isArray(p.cooperatives) ? p.cooperatives[0] : p.cooperatives) as Record<string, unknown>;
    const store = (Array.isArray(coop?.stores) ? coop.stores[0] : coop?.stores) as Record<string, unknown>;
    const { product_images: _pi, cooperatives: _c, ...rest } = p;
    return {
      ...rest,
      image_url: imgs.find((i) => i.is_primary)?.image_url || imgs[0]?.image_url || null,
      cooperative_slug: coop?.slug,
      store_name_ne: store?.store_name_ne,
      store_name_en: store?.store_name_en,
    };
  });

  res.json({ items });
});

buyerRouter.post('/wishlist/toggle', requireAuth, async (req, res) => {
  const { productId } = req.body || {};
  if (!productId) return res.status(400).json({ error: 'उत्पादन ID आवश्यक छ।' });
  const sb = requireSupabaseAdmin();

  const { data: existing } = await sb
    .from('wishlists')
    .select('id')
    .eq('user_id', req.authUser!.id)
    .eq('product_id', productId)
    .maybeSingle();

  if (existing) {
    const { error } = await sb.from('wishlists').delete().eq('id', existing.id);
    if (error) {
      console.error('[buyer/wishlist delete] Error:', error.message);
      return res.status(400).json({ error: 'इच्छासूची अद्यावधिक गर्न सकिएन।' });
    }
    return res.json({ saved: false });
  }
  const { error } = await sb.from('wishlists').insert({ user_id: req.authUser!.id, product_id: productId });
  if (error) {
    console.error('[buyer/wishlist insert] Error:', error.message);
    return res.status(400).json({ error: 'इच्छासूचीमा थप्न सकिएन।' });
  }
  res.json({ saved: true });
});

checkoutRouter.use('/buyer', buyerRouter);
