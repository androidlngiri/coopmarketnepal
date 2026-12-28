import crypto from 'crypto';
import { Router, type Request } from 'express';
import { rateLimit } from '../auth.ts';
import { requireSupabaseAdmin } from '../supabase-admin.ts';

export const paymentsRouter = Router();

export interface GatewayAvailability {
  esewa: boolean;
  khalti: boolean;
  fonepay: boolean;
}

export function getGatewayAvailability(): GatewayAvailability {
  return {
    esewa: Boolean(process.env.ESEWA_PRODUCT_CODE && process.env.ESEWA_SECRET_KEY),
    khalti: Boolean(process.env.KHALTI_SECRET_KEY),
    fonepay: Boolean(process.env.FONEPAY_MERCHANT_CODE && process.env.FONEPAY_SECRET_KEY),
  };
}

function resolvePublicOrigin(req: Request): string {
  const configured = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/+$/, '');
  const host = req.get('x-forwarded-host') || req.get('host');
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  if (host) return `${proto}://${host}`;
  return 'https://sahakaribazar.com';
}

function safeEqualHexOrB64(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

async function authorizeOrderAccess(
  req: Request,
  orderNumber: string,
  accessToken?: string
) {
  const sb = requireSupabaseAdmin();
  const { data: order } = await sb
    .from('orders')
    .select('id, order_number, invoice_number, cooperative_id, buyer_user_id, guest_access_token, total_npr, payment_status, status, customer_name, customer_phone, customer_email')
    .eq('order_number', orderNumber.trim())
    .limit(1)
    .maybeSingle();

  if (!order) return null;

  const isOwner = Boolean(req.authUser && order.buyer_user_id && String(order.buyer_user_id) === req.authUser.id);
  const hasValidToken = Boolean(
    accessToken &&
      order.guest_access_token &&
      safeEqualHexOrB64(String(accessToken).trim(), String(order.guest_access_token))
  );

  if (!isOwner && !hasValidToken) return null;
  return order;
}

async function markOrderPaymentVerified(params: {
  orderId: string;
  cooperativeId: string;
  method: string;
  amountNpr: number;
  transactionReference: string;
  gatewayPayload: Record<string, unknown>;
}) {
  const sb = requireSupabaseAdmin();
  const nowIso = new Date().toISOString();

  await sb
    .from('orders')
    .update({
      payment_method: params.method,
      payment_status: 'verified',
      updated_at: nowIso,
    })
    .eq('id', params.orderId);

  const { data: existingPay } = await sb
    .from('payments')
    .select('id')
    .eq('order_id', params.orderId)
    .limit(1)
    .maybeSingle();

  if (existingPay?.id) {
    await sb
      .from('payments')
      .update({
        method: params.method,
        amount_npr: params.amountNpr,
        status: 'verified',
        transaction_reference: params.transactionReference,
        gateway_payload_json: params.gatewayPayload,
        verified_at: nowIso,
      })
      .eq('id', existingPay.id);
  } else {
    await sb.from('payments').insert({
      order_id: params.orderId,
      cooperative_id: params.cooperativeId,
      method: params.method,
      amount_npr: params.amountNpr,
      status: 'verified',
      transaction_reference: params.transactionReference,
      gateway_payload_json: params.gatewayPayload,
      verified_at: nowIso,
    });
  }
}

// Public: check which automated payment gateways are configured (never returns secrets)
paymentsRouter.get('/gateways', (_req, res) => {
  const gateways = getGatewayAvailability();
  res.json({
    gateways,
    manualMethods: ['cod', 'qr_manual', 'bank_transfer'],
  });
});

// eSewa ePay v2 Initiate (returns signed form action + fields for auto-submit)
paymentsRouter.post('/esewa/initiate', rateLimit('pay_esewa_init', 15, 5 * 60 * 1000), async (req, res) => {
  const productCode = process.env.ESEWA_PRODUCT_CODE || '';
  const secretKey = process.env.ESEWA_SECRET_KEY || '';
  if (!productCode || !secretKey) {
    return res.status(503).json({
      error: 'eSewa अनलाइन गेटवे हाल सेटअप गरिएको छैन। कृपया म्यानुअल QR वा बैंक ट्रान्सफर प्रयोग गर्नुहोस्।',
      code: 'GATEWAY_NOT_CONFIGURED',
    });
  }

  const { orderNumber, token } = req.body || {};
  if (!orderNumber) return res.status(400).json({ error: 'अर्डर नम्बर आवश्यक छ।' });

  const order = await authorizeOrderAccess(req, String(orderNumber), token ? String(token) : undefined);
  if (!order) return res.status(404).json({ error: 'अर्डर फेला परेन वा पहुँच अनुमति छैन।' });
  if (order.payment_status === 'verified') return res.status(400).json({ error: 'यो अर्डरको भुक्तानी पहिल्यै प्रमाणित भइसकेको छ।' });

  const origin = resolvePublicOrigin(req);
  const baseUrl = (process.env.ESEWA_BASE_URL || 'https://epay.esewa.com.np').replace(/\/+$/, '');
  const totalAmount = Number(order.total_npr).toFixed(2);
  const transactionUuid = `${order.order_number}-${Date.now()}`;
  const signedFieldNames = 'total_amount,transaction_uuid,product_code';
  const signMessage = `total_amount=${totalAmount},transaction_uuid=${transactionUuid},product_code=${productCode}`;
  const signature = crypto.createHmac('sha256', secretKey).update(signMessage).digest('base64');

  const callbackQuery = `orderNumber=${encodeURIComponent(String(order.order_number))}${order.guest_access_token ? `&token=${encodeURIComponent(String(order.guest_access_token))}` : ''}`;

  res.json({
    gateway: 'esewa',
    actionUrl: `${baseUrl}/api/epay/main/v2/form`,
    fields: {
      amount: totalAmount,
      tax_amount: '0',
      total_amount: totalAmount,
      transaction_uuid: transactionUuid,
      product_code: productCode,
      product_service_charge: '0',
      product_delivery_charge: '0',
      success_url: `${origin}/api/payments/esewa/callback?${callbackQuery}`,
      failure_url: `${origin}/track-order?${callbackQuery}&payment=failed`,
      signed_field_names: signedFieldNames,
      signature,
    },
  });
});

// eSewa ePay v2 Callback (server-side HMAC + status check)
paymentsRouter.get('/esewa/callback', async (req, res) => {
  const origin = resolvePublicOrigin(req);
  const orderNumber = String(req.query.orderNumber || '').trim();
  const token = String(req.query.token || '').trim();
  const encodedData = String(req.query.data || '').trim();
  const redirectBase = `${origin}/track-order?orderNumber=${encodeURIComponent(orderNumber)}${token ? `&token=${encodeURIComponent(token)}` : ''}`;

  const productCode = process.env.ESEWA_PRODUCT_CODE || '';
  const secretKey = process.env.ESEWA_SECRET_KEY || '';
  if (!productCode || !secretKey || !encodedData || !orderNumber) {
    return res.redirect(`${redirectBase}&payment=failed`);
  }

  try {
    const decoded = JSON.parse(Buffer.from(encodedData, 'base64').toString('utf-8')) as Record<string, unknown>;
    const signedFields = String(decoded.signed_field_names || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const sigMsg = signedFields.map((k) => `${k}=${String(decoded[k] ?? '')}`).join(',');
    const expectedSig = crypto.createHmac('sha256', secretKey).update(sigMsg).digest('base64');
    if (!decoded.signature || !safeEqualHexOrB64(String(decoded.signature), expectedSig)) {
      return res.redirect(`${redirectBase}&payment=invalid_signature`);
    }

    const sb = requireSupabaseAdmin();
    const { data: order } = await sb
      .from('orders')
      .select('id, order_number, cooperative_id, total_npr, payment_status')
      .eq('order_number', orderNumber)
      .maybeSingle();
    if (!order) return res.redirect(`${redirectBase}&payment=failed`);

    const txUuid = String(decoded.transaction_uuid || '');
    const statusUrl = (process.env.ESEWA_STATUS_URL || 'https://epay.esewa.com.np/api/epay/transaction/status/').replace(/\/+$/, '');
    const checkResp = await fetch(
      `${statusUrl}/?product_code=${encodeURIComponent(productCode)}&total_amount=${encodeURIComponent(Number(order.total_npr).toFixed(2))}&transaction_uuid=${encodeURIComponent(txUuid)}`
    );
    const checkJson = (await checkResp.json().catch(() => ({}))) as Record<string, unknown>;
    const verifiedStatus = String(checkJson.status || '').toUpperCase();

    if (verifiedStatus !== 'COMPLETE') {
      return res.redirect(`${redirectBase}&payment=pending`);
    }

    await markOrderPaymentVerified({
      orderId: String(order.id),
      cooperativeId: String(order.cooperative_id),
      method: 'esewa',
      amountNpr: Number(order.total_npr),
      transactionReference: String(checkJson.ref_id || decoded.transaction_code || txUuid),
      gatewayPayload: { decoded, statusCheck: checkJson },
    });

    return res.redirect(`${redirectBase}&payment=success`);
  } catch (err) {
    console.error('[eSewa callback] Error:', err);
    return res.redirect(`${redirectBase}&payment=failed`);
  }
});

// Khalti ePayment v2 Initiate
paymentsRouter.post('/khalti/initiate', rateLimit('pay_khalti_init', 15, 5 * 60 * 1000), async (req, res) => {
  const secretKey = process.env.KHALTI_SECRET_KEY || '';
  if (!secretKey) {
    return res.status(503).json({
      error: 'Khalti अनलाइन गेटवे हाल सेटअप गरिएको छैन। कृपया म्यानुअल QR वा बैंक ट्रान्सफर प्रयोग गर्नुहोस्।',
      code: 'GATEWAY_NOT_CONFIGURED',
    });
  }

  const { orderNumber, token } = req.body || {};
  if (!orderNumber) return res.status(400).json({ error: 'अर्डर नम्बर आवश्यक छ।' });

  const order = await authorizeOrderAccess(req, String(orderNumber), token ? String(token) : undefined);
  if (!order) return res.status(404).json({ error: 'अर्डर फेला परेन वा पहुँच अनुमति छैन।' });
  if (order.payment_status === 'verified') return res.status(400).json({ error: 'यो अर्डरको भुक्तानी पहिल्यै प्रमाणित भइसकेको छ।' });

  const origin = resolvePublicOrigin(req);
  const baseUrl = (process.env.KHALTI_BASE_URL || 'https://khalti.com/api/v2').replace(/\/+$/, '');
  const callbackQuery = `orderNumber=${encodeURIComponent(String(order.order_number))}${order.guest_access_token ? `&token=${encodeURIComponent(String(order.guest_access_token))}` : ''}`;

  try {
    const resp = await fetch(`${baseUrl}/epayment/initiate/`, {
      method: 'POST',
      headers: {
        Authorization: `Key ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        return_url: `${origin}/api/payments/khalti/callback?${callbackQuery}`,
        website_url: origin,
        amount: Math.round(Number(order.total_npr) * 100), // paisa
        purchase_order_id: String(order.order_number),
        purchase_order_name: `Sahakari Bazar Order ${String(order.order_number)}`,
        customer_info: {
          name: String(order.customer_name || 'Customer'),
          email: String(order.customer_email || 'buyer@sahakaribazar.com'),
          phone: String(order.customer_phone || ''),
        },
      }),
    });
    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok || !data.payment_url) {
      return res.status(502).json({ error: 'Khalti भुक्तानी सुरु गर्न सकिएन।' });
    }
    res.json({
      gateway: 'khalti',
      paymentUrl: String(data.payment_url),
      pidx: String(data.pidx || ''),
    });
  } catch (err) {
    console.error('[Khalti initiate] Error:', err);
    res.status(502).json({ error: 'Khalti सेवासँग जडान हुन सकेन।' });
  }
});

// Khalti ePayment v2 Callback (server-side lookup verification)
paymentsRouter.get('/khalti/callback', async (req, res) => {
  const origin = resolvePublicOrigin(req);
  const orderNumber = String(req.query.orderNumber || '').trim();
  const token = String(req.query.token || '').trim();
  const pidx = String(req.query.pidx || '').trim();
  const redirectBase = `${origin}/track-order?orderNumber=${encodeURIComponent(orderNumber)}${token ? `&token=${encodeURIComponent(token)}` : ''}`;

  const secretKey = process.env.KHALTI_SECRET_KEY || '';
  if (!secretKey || !pidx || !orderNumber) {
    return res.redirect(`${redirectBase}&payment=failed`);
  }

  try {
    const baseUrl = (process.env.KHALTI_BASE_URL || 'https://khalti.com/api/v2').replace(/\/+$/, '');
    const lookupResp = await fetch(`${baseUrl}/epayment/lookup/`, {
      method: 'POST',
      headers: {
        Authorization: `Key ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ pidx }),
    });
    const lookup = (await lookupResp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!lookupResp.ok || String(lookup.status) !== 'Completed') {
      return res.redirect(`${redirectBase}&payment=failed`);
    }

    const sb = requireSupabaseAdmin();
    const { data: order } = await sb
      .from('orders')
      .select('id, order_number, cooperative_id, total_npr')
      .eq('order_number', orderNumber)
      .maybeSingle();
    if (!order) return res.redirect(`${redirectBase}&payment=failed`);

    const paidPaisa = Number(lookup.total_amount || 0);
    const expectedPaisa = Math.round(Number(order.total_npr) * 100);
    if (paidPaisa < expectedPaisa) {
      return res.redirect(`${redirectBase}&payment=amount_mismatch`);
    }

    await markOrderPaymentVerified({
      orderId: String(order.id),
      cooperativeId: String(order.cooperative_id),
      method: 'khalti',
      amountNpr: Number(order.total_npr),
      transactionReference: String(lookup.transaction_id || pidx),
      gatewayPayload: lookup,
    });

    return res.redirect(`${redirectBase}&payment=success`);
  } catch (err) {
    console.error('[Khalti callback] Error:', err);
    return res.redirect(`${redirectBase}&payment=failed`);
  }
});

// Fonepay Merchant Checkout Initiate (HMAC-SHA512 signed)
paymentsRouter.post('/fonepay/initiate', rateLimit('pay_fonepay_init', 15, 5 * 60 * 1000), async (req, res) => {
  const merchantCode = process.env.FONEPAY_MERCHANT_CODE || '';
  const secretKey = process.env.FONEPAY_SECRET_KEY || '';
  if (!merchantCode || !secretKey) {
    return res.status(503).json({
      error: 'Fonepay अनलाइन गेटवे हाल सेटअप गरिएको छैन। कृपया म्यानुअल QR वा बैंक ट्रान्सफर प्रयोग गर्नुहोस्।',
      code: 'GATEWAY_NOT_CONFIGURED',
    });
  }

  const { orderNumber, token } = req.body || {};
  if (!orderNumber) return res.status(400).json({ error: 'अर्डर नम्बर आवश्यक छ।' });

  const order = await authorizeOrderAccess(req, String(orderNumber), token ? String(token) : undefined);
  if (!order) return res.status(404).json({ error: 'अर्डर फेला परेन वा पहुँच अनुमति छैन।' });
  if (order.payment_status === 'verified') return res.status(400).json({ error: 'यो अर्डरको भुक्तानी पहिल्यै प्रमाणित भइसकेको छ।' });

  const origin = resolvePublicOrigin(req);
  const baseUrl = (process.env.FONEPAY_BASE_URL || 'https://clientapi.fonepay.com').replace(/\/+$/, '');
  const now = new Date();
  const dt = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}/${now.getFullYear()}`;
  const amt = Number(order.total_npr).toFixed(2);
  const prn = String(order.order_number);
  const callbackQuery = `orderNumber=${encodeURIComponent(prn)}${order.guest_access_token ? `&token=${encodeURIComponent(String(order.guest_access_token))}` : ''}`;
  const ru = `${origin}/api/payments/fonepay/callback?${callbackQuery}`;
  const r1 = `Order ${prn}`;
  const r2 = 'Sahakari Bazar Nepal';
  const signString = `${merchantCode},P,${prn},${amt},NPR,${dt},${r1},${r2},${ru}`;
  const dv = crypto.createHmac('sha512', secretKey).update(signString).digest('hex');

  const redirectUrl = `${baseUrl}/api/merchantRequest?PID=${encodeURIComponent(merchantCode)}&MD=P&AMT=${encodeURIComponent(amt)}&CRN=NPR&DT=${encodeURIComponent(dt)}&R1=${encodeURIComponent(r1)}&R2=${encodeURIComponent(r2)}&DV=${encodeURIComponent(dv)}&RU=${encodeURIComponent(ru)}&PRN=${encodeURIComponent(prn)}`;

  res.json({ gateway: 'fonepay', paymentUrl: redirectUrl });
});

paymentsRouter.get('/fonepay/callback', async (req, res) => {
  const origin = resolvePublicOrigin(req);
  const orderNumber = String(req.query.orderNumber || req.query.PRN || '').trim();
  const token = String(req.query.token || '').trim();
  const redirectBase = `${origin}/track-order?orderNumber=${encodeURIComponent(orderNumber)}${token ? `&token=${encodeURIComponent(token)}` : ''}`;

  const merchantCode = process.env.FONEPAY_MERCHANT_CODE || '';
  const secretKey = process.env.FONEPAY_SECRET_KEY || '';
  if (!merchantCode || !secretKey || !orderNumber) {
    return res.redirect(`${redirectBase}&payment=failed`);
  }

  try {
    const prn = String(req.query.PRN || orderNumber);
    const pid = String(req.query.PID || merchantCode);
    const ps = String(req.query.PS || 'false');
    const rc = String(req.query.RC || '');
    const uid = String(req.query.UID || '');
    const bc = String(req.query.BC || '');
    const ini = String(req.query.INI || '');
    const pAmt = String(req.query.P_AMT || '');
    const rAmt = String(req.query.R_AMT || '');
    const dv = String(req.query.DV || '');

    const verifyStr = `${prn},${pid},${ps},${rc},${uid},${bc},${ini},${pAmt},${rAmt}`;
    const expectedDv = crypto.createHmac('sha512', secretKey).update(verifyStr).digest('hex');

    if (!dv || !safeEqualHexOrB64(dv.toLowerCase(), expectedDv.toLowerCase()) || ps !== 'true') {
      return res.redirect(`${redirectBase}&payment=failed`);
    }

    const sb = requireSupabaseAdmin();
    const { data: order } = await sb
      .from('orders')
      .select('id, order_number, cooperative_id, total_npr')
      .eq('order_number', orderNumber)
      .maybeSingle();
    if (!order) return res.redirect(`${redirectBase}&payment=failed`);

    await markOrderPaymentVerified({
      orderId: String(order.id),
      cooperativeId: String(order.cooperative_id),
      method: 'fonepay',
      amountNpr: Number(order.total_npr),
      transactionReference: uid || prn,
      gatewayPayload: req.query as Record<string, unknown>,
    });

    return res.redirect(`${redirectBase}&payment=success`);
  } catch (err) {
    console.error('[Fonepay callback] Error:', err);
    return res.redirect(`${redirectBase}&payment=failed`);
  }
});
