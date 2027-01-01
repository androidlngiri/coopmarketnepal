import crypto from 'crypto';
import { Router } from 'express';
import { requireAuth, writeAuditLog } from '../auth.ts';
import { sendAkashSms } from '../akash-sms.ts';
import { isGeminiConfigured, structureB2bRfqWithGemini } from '../gemini.ts';
import { broadcastB2BUpdate } from '../realtime.ts';
import { resolveDocumentAccessUrl, uploadBase64ToSupabaseStorage } from '../storage.ts';
import { requireSupabaseAdmin } from '../supabase-admin.ts';
import { isCoopLiveStatus } from '../../shared/organization-types.ts';
import {
  computePoolTotals,
  generatePoolNumber,
  listGroupOrderPools,
  sanitizePoolForViewer,
  saveGroupOrderPools,
  type GroupOrderPledge,
  type GroupOrderPool,
  type GroupOrderStatus,
  type GroupQualityGrade,
} from '../services/group-orders.ts';

export const b2bRouter = Router();

b2bRouter.use(requireAuth);

function generateRefNumber(prefix: string): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

function getParticipantSide(
  user: NonNullable<Express.Request['authUser']>,
  record: { buyer_user_id: string; cooperative_id: string },
  preferredScope?: string
): 'buyer' | 'seller' | null {
  const isBuyer = record.buyer_user_id === user.id;
  const isSeller = Boolean(user.cooperative_id && user.cooperative_id === record.cooperative_id);
  if (preferredScope === 'seller' && isSeller) return 'seller';
  if (preferredScope === 'buyer' && isBuyer) return 'buyer';
  if (isSeller && !isBuyer) return 'seller';
  if (isBuyer) return 'buyer';
  if (isSeller) return 'seller';
  return null;
}

async function resolveAttachmentSignedUrl(rawUrl: unknown): Promise<string | null> {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  if (!rawUrl.startsWith('storage://')) return rawUrl;
  return resolveDocumentAccessUrl(rawUrl);
}

// ---------------------------------------------------------------------------
// 1. Quotations (Request for Quotation - RFQ)
// ---------------------------------------------------------------------------
b2bRouter.get('/quotations', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const scope = req.query.scope === 'seller' && user.cooperative_id ? 'seller' : 'buyer';

    let query = sb
      .from('quotations')
      .select(
        `*,
         cooperatives (id, slug, name_ne, name_en, cooperative_type, district, province, contact_phone, whatsapp_number),
         buyer:buyer_user_id (id, full_name, full_name_ne, phone, email),
         products (id, slug, name_ne, name_en, price_npr, unit_label_ne, unit_label_en, listing_type),
         quotation_responses (*)`
      )
      .order('created_at', { ascending: false })
      .limit(100);

    if (scope === 'seller' && user.cooperative_id) {
      query = query.eq('cooperative_id', user.cooperative_id);
    } else {
      query = query.eq('buyer_user_id', user.id);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const quotations = (data || []).map((q: Record<string, unknown>) => {
      const coop = Array.isArray(q.cooperatives) ? q.cooperatives[0] : q.cooperatives;
      const buyer = Array.isArray(q.buyer) ? q.buyer[0] : q.buyer;
      const product = Array.isArray(q.products) ? q.products[0] : q.products;
      const responses = ((q.quotation_responses as Array<Record<string, unknown>>) || []).sort(
        (a, b) => new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime()
      );
      const { cooperatives: _c, buyer: _b, products: _p, quotation_responses: _qr, ...rest } = q;
      return {
        ...rest,
        cooperative: coop || null,
        buyer: buyer || null,
        product: product || null,
        responses,
      };
    });

    res.json({ quotations, scope });
  } catch (err) {
    console.error('[GET /b2b/quotations] Error:', err);
    res.status(500).json({ error: 'कोटेशन सूची लोड गर्न असफल भयो।' });
  }
});

b2bRouter.post('/quotations', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const b = req.body || {};

    const cooperativeId = String(b.cooperativeId || '').trim();
    const title = String(b.title || '').trim();
    const requestedQty = Number(b.requestedQty);
    if (!cooperativeId || !title || !Number.isFinite(requestedQty) || requestedQty <= 0) {
      return res.status(400).json({ error: 'संस्था, शीर्षक र आवश्यक परिमाण अनिवार्य छ।' });
    }

    const { data: coop } = await sb
      .from('cooperatives')
      .select('id, name_ne, name_en, status')
      .eq('id', cooperativeId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!coop || !isCoopLiveStatus(String(coop.status || ''))) {
      return res.status(404).json({ error: 'सक्रिय संस्था फेला परेन।' });
    }

    const quoteNumber = generateRefNumber('RFQ');
    const targetPrice =
      b.targetUnitPriceNpr !== undefined && b.targetUnitPriceNpr !== '' && Number(b.targetUnitPriceNpr) >= 0
        ? Number(b.targetUnitPriceNpr)
        : null;

    const { data: created, error } = await sb
      .from('quotations')
      .insert({
        quote_number: quoteNumber,
        buyer_user_id: user.id,
        cooperative_id: cooperativeId,
        product_id: b.productId ? String(b.productId) : null,
        title: title.slice(0, 200),
        requested_qty: requestedQty,
        unit_label: String(b.unitLabel || 'kg').slice(0, 40),
        target_unit_price_npr: targetPrice,
        quality_requirements: b.qualityRequirements ? String(b.qualityRequirements).trim().slice(0, 800) : null,
        delivery_province: b.deliveryProvince ? String(b.deliveryProvince).trim().slice(0, 100) : null,
        delivery_district: b.deliveryDistrict ? String(b.deliveryDistrict).trim().slice(0, 100) : null,
        delivery_address: b.deliveryAddress ? String(b.deliveryAddress).trim().slice(0, 300) : null,
        expected_delivery_date: b.expectedDeliveryDate ? String(b.expectedDeliveryDate).slice(0, 10) : null,
        buyer_notes: b.buyerNotes ? String(b.buyerNotes).trim().slice(0, 800) : null,
        status: 'requested',
      })
      .select('*')
      .single();

    if (error || !created) return res.status(400).json({ error: error?.message || 'कोटेशन अनुरोध पठाउन सकिएन।' });

    await sb.from('notifications').insert({
      cooperative_id: cooperativeId,
      type: 'b2b_quotation_requested',
      title_ne: `नयाँ कोटेशन अनुरोध (${quoteNumber})`,
      title_en: `New Quotation Request (${quoteNumber})`,
      body_ne: `${user.full_name} बाट ${title} (${requestedQty} ${b.unitLabel || 'kg'}) को कोटेशन माग गरिएको छ।`,
      body_en: `${user.full_name} requested a quotation for ${title} (${requestedQty}).`,
      action_url: '/cooperative?tab=b2b',
    });

    broadcastB2BUpdate({
      buyerUserId: user.id,
      cooperativeId,
      event: 'quotation:update',
      payload: { quotationId: created.id, status: created.status },
    });

    res.status(201).json({ quotation: created });
  } catch (err) {
    console.error('[POST /b2b/quotations] Error:', err);
    res.status(500).json({ error: 'कोटेशन अनुरोध पठाउन असफल भयो।' });
  }
});

b2bRouter.post('/quotations/:id/respond', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    if (!user.cooperative_id) {
      return res.status(403).json({ error: 'संस्था खाता मात्र कोटेशन पठाउन योग्य छ।' });
    }

    const { data: quotation } = await sb
      .from('quotations')
      .select('*')
      .eq('id', req.params.id)
      .eq('cooperative_id', user.cooperative_id)
      .maybeSingle();

    if (!quotation) return res.status(404).json({ error: 'कोटेशन अनुरोध फेला परेन।' });
    if (['accepted', 'rejected', 'converted'].includes(String(quotation.status))) {
      return res.status(400).json({ error: 'यो कोटेशन पहिले नै निर्णय भइसकेको छ।' });
    }

    const b = req.body || {};
    const unitPrice = Number(b.unitPriceNpr);
    const offeredQty = Number(b.offeredQty || quotation.requested_qty);
    const transportCost = Math.max(0, Number(b.transportationCostNpr || 0));
    const validityDays = Math.max(1, Math.floor(Number(b.validityDays || 15)));
    const deliverySchedule = String(b.deliverySchedule || '').trim();

    if (!Number.isFinite(unitPrice) || unitPrice <= 0 || !Number.isFinite(offeredQty) || offeredQty <= 0 || !deliverySchedule) {
      return res.status(400).json({ error: 'दरभाउ, परिमाण र डेलिभरी तालिका अनिवार्य छ।' });
    }

    const totalEstimated = Number((unitPrice * offeredQty + transportCost).toFixed(2));
    const isRevised = quotation.status === 'quoted' || quotation.status === 'revised';

    const { data: respRow, error: respErr } = await sb
      .from('quotation_responses')
      .insert({
        quotation_id: quotation.id,
        cooperative_id: user.cooperative_id,
        responder_user_id: user.id,
        unit_price_npr: unitPrice,
        offered_qty: offeredQty,
        transportation_cost_npr: transportCost,
        total_estimated_npr: totalEstimated,
        delivery_schedule: deliverySchedule.slice(0, 250),
        payment_terms: b.paymentTerms ? String(b.paymentTerms).trim().slice(0, 250) : null,
        validity_days: validityDays,
        commercial_terms: b.commercialTerms ? String(b.commercialTerms).trim().slice(0, 800) : null,
        notes: b.notes ? String(b.notes).trim().slice(0, 800) : null,
        status: isRevised ? 'revised' : 'submitted',
      })
      .select('*')
      .single();

    if (respErr || !respRow) return res.status(400).json({ error: respErr?.message || 'कोटेशन जवाफ बचत गर्न सकिएन।' });

    await sb
      .from('quotations')
      .update({ status: isRevised ? 'revised' : 'quoted' })
      .eq('id', quotation.id);

    await sb.from('notifications').insert({
      recipient_user_id: quotation.buyer_user_id,
      type: 'b2b_quotation_quoted',
      title_ne: `कोटेशन प्राप्त भयो (${quotation.quote_number})`,
      title_en: `Quotation Received (${quotation.quote_number})`,
      body_ne: `तपाईंको "${quotation.title}" अनुरोधमा प्रति एकाइ रु. ${unitPrice} कोटेशन प्राप्त भएको छ।`,
      body_en: `You received a quote at NPR ${unitPrice} per unit for "${quotation.title}".`,
      action_url: '/account?tab=b2b',
    });

    broadcastB2BUpdate({
      buyerUserId: String(quotation.buyer_user_id),
      cooperativeId: user.cooperative_id,
      event: 'quotation:update',
      payload: { quotationId: quotation.id, response: respRow },
    });

    res.status(201).json({ response: respRow });
  } catch (err) {
    console.error('[POST /b2b/quotations/:id/respond] Error:', err);
    res.status(500).json({ error: 'कोटेशन पठाउन असफल भयो।' });
  }
});

b2bRouter.post('/quotations/:id/decide', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const { decision, responseId, convertToBulkOrder, deliveryProvince, deliveryDistrict, deliveryAddress } = req.body || {};

    if (!['accept', 'reject'].includes(String(decision))) {
      return res.status(400).json({ error: 'अमान्य निर्णय।' });
    }

    const { data: quotation } = await sb
      .from('quotations')
      .select('*')
      .eq('id', req.params.id)
      .eq('buyer_user_id', user.id)
      .maybeSingle();

    if (!quotation) return res.status(404).json({ error: 'कोटेशन फेला परेन।' });

    let chosenResponse: Record<string, unknown> | null = null;
    if (decision === 'accept') {
      const respQuery = sb.from('quotation_responses').select('*').eq('quotation_id', quotation.id);
      const { data: respList } = await respQuery.order('created_at', { ascending: false });
      chosenResponse =
        (respList || []).find((r: Record<string, unknown>) => String(r.id) === String(responseId)) ||
        (respList || [])[0] ||
        null;

      if (!chosenResponse) {
        return res.status(400).json({ error: 'स्वीकार गर्नको लागि विक्रेता कोटेशन उपलब्ध छैन।' });
      }

      await sb
        .from('quotation_responses')
        .update({ status: 'accepted' })
        .eq('id', chosenResponse.id);
    } else if (responseId) {
      await sb.from('quotation_responses').update({ status: 'rejected' }).eq('id', String(responseId));
    }

    let createdBulkOrder: Record<string, unknown> | null = null;
    let nextStatus = decision === 'accept' ? 'accepted' : 'rejected';

    if (decision === 'accept' && convertToBulkOrder && chosenResponse) {
      const bulkNum = generateRefNumber('BULK');
      const qty = Number(chosenResponse.offered_qty || quotation.requested_qty);
      const price = Number(chosenResponse.unit_price_npr);
      const transport = Number(chosenResponse.transportation_cost_npr || 0);
      const totalNpr = Number((qty * price + transport).toFixed(2));

      const { data: bo, error: boErr } = await sb
        .from('bulk_orders')
        .insert({
          bulk_order_number: bulkNum,
          buyer_user_id: user.id,
          cooperative_id: quotation.cooperative_id,
          product_id: quotation.product_id,
          quotation_id: quotation.id,
          item_title: quotation.title,
          quantity: qty,
          unit_label: quotation.unit_label,
          proposed_unit_price_npr: price,
          agreed_unit_price_npr: price,
          transport_cost_npr: transport,
          total_npr: totalNpr,
          quality_requirements: quotation.quality_requirements,
          delivery_province: String(deliveryProvince || quotation.delivery_province || 'बागमती प्रदेश'),
          delivery_district: String(deliveryDistrict || quotation.delivery_district || 'काठमाडौँ'),
          delivery_address: String(deliveryAddress || quotation.delivery_address || 'सहमत डेलिभरी ठेगाना'),
          expected_delivery_date: quotation.expected_delivery_date,
          buyer_contact_name: user.full_name,
          buyer_contact_phone: user.phone,
          status: 'accepted',
        })
        .select('*')
        .single();

      if (!boErr && bo) {
        createdBulkOrder = bo;
        nextStatus = 'converted';
        await sb.from('bulk_order_proposals').insert({
          bulk_order_id: bo.id,
          actor_user_id: user.id,
          actor_side: 'buyer',
          proposed_qty: qty,
          proposed_unit_price_npr: price,
          proposed_transport_cost_npr: transport,
          proposed_delivery_date: quotation.expected_delivery_date,
          message: `कोटेशन ${quotation.quote_number} स्वीकार गरी थोक अर्डरमा रूपान्तरण गरियो।`,
          decision: 'accepted',
        });
      }
    }

    await sb
      .from('quotations')
      .update({
        status: nextStatus,
        accepted_response_id: chosenResponse ? chosenResponse.id : null,
      })
      .eq('id', quotation.id);

    await sb.from('notifications').insert({
      cooperative_id: quotation.cooperative_id,
      type: 'b2b_quotation_decided',
      title_ne: `कोटेशन ${decision === 'accept' ? 'स्वीकृत' : 'अस्वीकृत'} (${quotation.quote_number})`,
      title_en: `Quotation ${decision === 'accept' ? 'Accepted' : 'Rejected'} (${quotation.quote_number})`,
      body_ne: `क्रेताले कोटेशन ${quotation.quote_number} ${decision === 'accept' ? 'स्वीकार' : 'अस्वीकार'} गर्नुभएको छ।`,
      body_en: `Buyer ${decision === 'accept' ? 'accepted' : 'rejected'} quotation ${quotation.quote_number}.`,
      action_url: '/cooperative?tab=b2b',
    });

    broadcastB2BUpdate({
      buyerUserId: user.id,
      cooperativeId: String(quotation.cooperative_id),
      event: 'quotation:update',
      payload: { quotationId: quotation.id, status: nextStatus, bulkOrder: createdBulkOrder },
    });

    res.json({ ok: true, status: nextStatus, bulkOrder: createdBulkOrder });
  } catch (err) {
    console.error('[POST /b2b/quotations/:id/decide] Error:', err);
    res.status(500).json({ error: 'कोटेशन निर्णय प्रक्रिया असफल भयो।' });
  }
});

// ---------------------------------------------------------------------------
// 2. Bulk Orders & Revised Proposals
// ---------------------------------------------------------------------------
b2bRouter.get('/bulk-orders', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const scope = req.query.scope === 'seller' && user.cooperative_id ? 'seller' : 'buyer';

    let query = sb
      .from('bulk_orders')
      .select(
        `*,
         cooperatives (id, slug, name_ne, name_en, cooperative_type, district, province, contact_phone, whatsapp_number),
         buyer:buyer_user_id (id, full_name, full_name_ne, phone, email),
         products (id, slug, name_ne, name_en, unit_label_ne, unit_label_en),
         bulk_order_proposals (*)`
      )
      .order('created_at', { ascending: false })
      .limit(100);

    if (scope === 'seller' && user.cooperative_id) {
      query = query.eq('cooperative_id', user.cooperative_id);
    } else {
      query = query.eq('buyer_user_id', user.id);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const bulkOrders = (data || []).map((bo: Record<string, unknown>) => {
      const coop = Array.isArray(bo.cooperatives) ? bo.cooperatives[0] : bo.cooperatives;
      const buyer = Array.isArray(bo.buyer) ? bo.buyer[0] : bo.buyer;
      const product = Array.isArray(bo.products) ? bo.products[0] : bo.products;
      const proposals = ((bo.bulk_order_proposals as Array<Record<string, unknown>>) || []).sort(
        (a, b) => new Date(String(a.created_at)).getTime() - new Date(String(b.created_at)).getTime()
      );
      const { cooperatives: _c, buyer: _b, products: _p, bulk_order_proposals: _pr, ...rest } = bo;
      return {
        ...rest,
        cooperative: coop || null,
        buyer: buyer || null,
        product: product || null,
        proposals,
      };
    });

    res.json({ bulkOrders, scope });
  } catch (err) {
    console.error('[GET /b2b/bulk-orders] Error:', err);
    res.status(500).json({ error: 'थोक अर्डर सूची लोड गर्न असफल भयो।' });
  }
});

b2bRouter.post('/bulk-orders', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const b = req.body || {};

    const cooperativeId = String(b.cooperativeId || '').trim();
    const itemTitle = String(b.itemTitle || '').trim();
    const quantity = Number(b.quantity);
    const proposedUnitPrice = Number(b.proposedUnitPriceNpr || 0);
    const transportCost = Math.max(0, Number(b.transportCostNpr || 0));
    const deliveryProvince = String(b.deliveryProvince || '').trim();
    const deliveryDistrict = String(b.deliveryDistrict || '').trim();
    const deliveryAddress = String(b.deliveryAddress || '').trim();

    if (
      !cooperativeId ||
      !itemTitle ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      !deliveryProvince ||
      !deliveryDistrict ||
      !deliveryAddress
    ) {
      return res.status(400).json({ error: 'संस्था, वस्तु नाम, परिमाण र डेलिभरी ठेगाना अनिवार्य छ।' });
    }

    const { data: coop } = await sb
      .from('cooperatives')
      .select('id, name_ne, name_en, contact_phone, status')
      .eq('id', cooperativeId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!coop || !isCoopLiveStatus(String(coop.status || ''))) {
      return res.status(404).json({ error: 'सक्रिय संस्था फेला परेन।' });
    }

    const bulkNumber = generateRefNumber('BULK');
    const totalNpr = Number((quantity * proposedUnitPrice + transportCost).toFixed(2));

    const { data: created, error } = await sb
      .from('bulk_orders')
      .insert({
        bulk_order_number: bulkNumber,
        buyer_user_id: user.id,
        cooperative_id: cooperativeId,
        product_id: b.productId ? String(b.productId) : null,
        item_title: itemTitle.slice(0, 200),
        quantity,
        unit_label: String(b.unitLabel || 'kg').slice(0, 40),
        proposed_unit_price_npr: proposedUnitPrice,
        transport_cost_npr: transportCost,
        total_npr: totalNpr,
        quality_requirements: b.qualityRequirements ? String(b.qualityRequirements).trim().slice(0, 800) : null,
        delivery_province: deliveryProvince.slice(0, 100),
        delivery_district: deliveryDistrict.slice(0, 100),
        delivery_address: deliveryAddress.slice(0, 300),
        expected_delivery_date: b.expectedDeliveryDate ? String(b.expectedDeliveryDate).slice(0, 10) : null,
        buyer_contact_name: String(b.buyerContactName || user.full_name).trim().slice(0, 120),
        buyer_contact_phone: String(b.buyerContactPhone || user.phone || '').trim().slice(0, 30) || null,
        status: 'pending',
      })
      .select('*')
      .single();

    if (error || !created) return res.status(400).json({ error: error?.message || 'थोक अर्डर सिर्जना गर्न सकिएन।' });

    await sb.from('bulk_order_proposals').insert({
      bulk_order_id: created.id,
      actor_user_id: user.id,
      actor_side: 'buyer',
      proposed_qty: quantity,
      proposed_unit_price_npr: proposedUnitPrice,
      proposed_transport_cost_npr: transportCost,
      proposed_delivery_date: b.expectedDeliveryDate ? String(b.expectedDeliveryDate).slice(0, 10) : null,
      quality_notes: b.qualityRequirements ? String(b.qualityRequirements).trim().slice(0, 500) : null,
      message: b.message ? String(b.message).trim().slice(0, 500) : 'Initial bulk order request',
      decision: 'submitted',
    });

    await sb.from('notifications').insert({
      cooperative_id: cooperativeId,
      type: 'b2b_bulk_order_new',
      title_ne: `नयाँ थोक अर्डर (${bulkNumber})`,
      title_en: `New Bulk Order (${bulkNumber})`,
      body_ne: `${user.full_name} बाट ${itemTitle} (${quantity} ${b.unitLabel || 'kg'}) को थोक अर्डर प्राप्त भयो।`,
      body_en: `New bulk order for ${itemTitle} (${quantity}) received.`,
      action_url: '/cooperative?tab=b2b',
    });

    if (coop.contact_phone) {
      await sendAkashSms({
        to: String(coop.contact_phone),
        text: `Sahakari Bazar Nepal B2B: New Bulk Order ${bulkNumber} (${quantity} units) received. Review at sahakaribazar.com/cooperative`,
        purpose: 'b2b_bulk_order_alert',
        cooperativeId,
      });
    }

    broadcastB2BUpdate({
      buyerUserId: user.id,
      cooperativeId,
      event: 'bulk_order:update',
      payload: { bulkOrderId: created.id, status: 'pending' },
    });

    res.status(201).json({ bulkOrder: created });
  } catch (err) {
    console.error('[POST /b2b/bulk-orders] Error:', err);
    res.status(500).json({ error: 'थोक अर्डर पठाउन असफल भयो।' });
  }
});

b2bRouter.post('/bulk-orders/:id/propose', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const b = req.body || {};

    const { data: bo } = await sb.from('bulk_orders').select('*').eq('id', req.params.id).maybeSingle();
    if (!bo) return res.status(404).json({ error: 'थोक अर्डर फेला परेन।' });

    const side = getParticipantSide(user, { buyer_user_id: bo.buyer_user_id, cooperative_id: bo.cooperative_id }, b.actorSide);
    if (!side) return res.status(403).json({ error: 'यो थोक अर्डरमा परिमार्जन गर्ने अनुमति छैन।' });

    if (['rejected', 'cancelled', 'delivered'].includes(String(bo.status))) {
      return res.status(400).json({ error: 'यो थोक अर्डरको परिमार्जन चरण समाप्त भइसकेको छ।' });
    }

    const qty = Number(b.proposedQty ?? bo.quantity);
    const unitPrice = Number(b.proposedUnitPriceNpr ?? bo.proposed_unit_price_npr);
    const transportCost = Math.max(0, Number(b.proposedTransportCostNpr ?? bo.transport_cost_npr));
    const expectedDate = b.proposedDeliveryDate ? String(b.proposedDeliveryDate).slice(0, 10) : bo.expected_delivery_date;

    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
      return res.status(400).json({ error: 'मान्य परिमाण र दर प्रविष्ट गर्नुहोस्।' });
    }

    const nextStatus = side === 'seller' ? 'seller_revised' : 'buyer_revised';
    const nextTotal = Number((qty * unitPrice + transportCost).toFixed(2));

    await Promise.all([
      sb
        .from('bulk_orders')
        .update({
          quantity: qty,
          proposed_unit_price_npr: unitPrice,
          transport_cost_npr: transportCost,
          total_npr: nextTotal,
          expected_delivery_date: expectedDate,
          status: nextStatus,
        })
        .eq('id', bo.id),
      sb.from('bulk_order_proposals').insert({
        bulk_order_id: bo.id,
        actor_user_id: user.id,
        actor_side: side,
        proposed_qty: qty,
        proposed_unit_price_npr: unitPrice,
        proposed_transport_cost_npr: transportCost,
        proposed_delivery_date: expectedDate,
        quality_notes: b.qualityNotes ? String(b.qualityNotes).trim().slice(0, 500) : null,
        message: b.message ? String(b.message).trim().slice(0, 500) : null,
        decision: 'revised',
      }),
    ]);

    if (side === 'seller') {
      await sb.from('notifications').insert({
        recipient_user_id: bo.buyer_user_id,
        type: 'b2b_bulk_order_revised',
        title_ne: `थोक अर्डर संशोधित प्रस्ताव (${bo.bulk_order_number})`,
        title_en: `Revised Bulk Order Proposal (${bo.bulk_order_number})`,
        body_ne: `विक्रेताले रु. ${unitPrice} प्रति एकाइ दरमा परिमार्जित प्रस्ताव पठाउनुभएको छ।`,
        body_en: `Seller proposed a revised rate of NPR ${unitPrice}/unit for ${bo.bulk_order_number}.`,
        action_url: '/account?tab=b2b',
      });
    } else {
      await sb.from('notifications').insert({
        cooperative_id: bo.cooperative_id,
        type: 'b2b_bulk_order_revised',
        title_ne: `क्रेताबाट थोक अर्डर संशोधन (${bo.bulk_order_number})`,
        title_en: `Buyer Revised Bulk Proposal (${bo.bulk_order_number})`,
        body_ne: `क्रेताले थोक अर्डर ${bo.bulk_order_number} को नयाँ प्रस्ताव पठाउनुभएको छ।`,
        body_en: `Buyer sent a revised proposal for ${bo.bulk_order_number}.`,
        action_url: '/cooperative?tab=b2b',
      });
    }

    broadcastB2BUpdate({
      buyerUserId: String(bo.buyer_user_id),
      cooperativeId: String(bo.cooperative_id),
      event: 'bulk_order:update',
      payload: { bulkOrderId: bo.id, status: nextStatus },
    });

    res.json({ ok: true, status: nextStatus, totalNpr: nextTotal });
  } catch (err) {
    console.error('[POST /b2b/bulk-orders/:id/propose] Error:', err);
    res.status(500).json({ error: 'परिमार्जित प्रस्ताव पठाउन असफल भयो।' });
  }
});

b2bRouter.post('/bulk-orders/:id/status', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const b = req.body || {};
    const status = String(b.status || '');
    const allowed = ['accepted', 'rejected', 'in_production', 'dispatched', 'delivered', 'cancelled'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: 'अमान्य थोक अर्डर स्थिति।' });
    }

    const { data: bo } = await sb.from('bulk_orders').select('*').eq('id', req.params.id).maybeSingle();
    if (!bo) return res.status(404).json({ error: 'थोक अर्डर फेला परेन।' });

    const side = getParticipantSide(user, { buyer_user_id: bo.buyer_user_id, cooperative_id: bo.cooperative_id }, b.actorSide);
    if (!side) return res.status(403).json({ error: 'अनुमति छैन।' });

    if (['in_production', 'dispatched', 'delivered', 'rejected'].includes(status) && side !== 'seller') {
      return res.status(403).json({ error: 'यो स्थिति विक्रेताले मात्र अद्यावधिक गर्न सक्छन्।' });
    }
    if (status === 'cancelled' && ['dispatched', 'delivered'].includes(String(bo.status))) {
      return res.status(400).json({ error: 'पठाइसकेको अर्डर रद्द गर्न मिल्दैन।' });
    }

    const patch: Record<string, unknown> = { status };
    if (status === 'accepted') {
      const agreedRate = Number(bo.proposed_unit_price_npr || 0);
      patch.agreed_unit_price_npr = agreedRate;
      patch.total_npr = Number((Number(bo.quantity) * agreedRate + Number(bo.transport_cost_npr || 0)).toFixed(2));
    }
    if (b.trackingReference !== undefined) {
      patch.tracking_reference = String(b.trackingReference || '').trim().slice(0, 120) || null;
    }
    if (b.deliveryTrackingNotes !== undefined) {
      patch.delivery_tracking_notes = String(b.deliveryTrackingNotes || '').trim().slice(0, 400) || null;
    }

    await Promise.all([
      sb.from('bulk_orders').update(patch).eq('id', bo.id),
      sb.from('bulk_order_proposals').insert({
        bulk_order_id: bo.id,
        actor_user_id: user.id,
        actor_side: side,
        proposed_qty: bo.quantity,
        proposed_unit_price_npr: bo.proposed_unit_price_npr,
        proposed_transport_cost_npr: bo.transport_cost_npr,
        proposed_delivery_date: bo.expected_delivery_date,
        message: b.note ? String(b.note).trim().slice(0, 400) : `Status updated to ${status}`,
        decision: status === 'accepted' ? 'accepted' : status === 'rejected' ? 'rejected' : 'status_update',
      }),
    ]);

    if (side === 'seller') {
      await sb.from('notifications').insert({
        recipient_user_id: bo.buyer_user_id,
        type: 'b2b_bulk_order_status',
        title_ne: `थोक अर्डर ${bo.bulk_order_number}: ${status}`,
        title_en: `Bulk Order ${bo.bulk_order_number}: ${status}`,
        body_ne: `तपाईंको थोक अर्डर "${bo.item_title}" स्थिति "${status}" मा अद्यावधिक भएको छ।`,
        body_en: `Your bulk order "${bo.item_title}" status is now ${status}.`,
        action_url: '/account?tab=b2b',
      });
      if (bo.buyer_contact_phone) {
        await sendAkashSms({
          to: String(bo.buyer_contact_phone),
          text: `Sahakari Bazar Nepal B2B: Bulk Order ${bo.bulk_order_number} is now ${status}.`,
          purpose: 'b2b_bulk_status_update',
          cooperativeId: bo.cooperative_id,
        });
      }
    } else {
      await sb.from('notifications').insert({
        cooperative_id: bo.cooperative_id,
        type: 'b2b_bulk_order_status',
        title_ne: `थोक अर्डर ${bo.bulk_order_number}: ${status}`,
        title_en: `Bulk Order ${bo.bulk_order_number}: ${status}`,
        body_ne: `क्रेताले थोक अर्डर ${bo.bulk_order_number} लाई "${status}" गर्नुभएको छ।`,
        body_en: `Buyer updated bulk order ${bo.bulk_order_number} to ${status}.`,
        action_url: '/cooperative?tab=b2b',
      });
    }

    broadcastB2BUpdate({
      buyerUserId: String(bo.buyer_user_id),
      cooperativeId: String(bo.cooperative_id),
      event: 'bulk_order:update',
      payload: { bulkOrderId: bo.id, status },
    });

    res.json({ ok: true, status });
  } catch (err) {
    console.error('[POST /b2b/bulk-orders/:id/status] Error:', err);
    res.status(500).json({ error: 'थोक अर्डर स्थिति अद्यावधिक गर्न असफल भयो।' });
  }
});

// ---------------------------------------------------------------------------
// 3. Direct Negotiations & Counteroffers
// ---------------------------------------------------------------------------
b2bRouter.get('/negotiations', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const scope = req.query.scope === 'seller' && user.cooperative_id ? 'seller' : 'buyer';

    let query = sb
      .from('negotiations')
      .select(
        `*,
         cooperatives (id, slug, name_ne, name_en, cooperative_type, district, province, contact_phone),
         buyer:buyer_user_id (id, full_name, full_name_ne, phone, email),
         products (id, slug, name_ne, name_en, price_npr, unit_label_ne, unit_label_en),
         negotiation_offers (*)`
      )
      .order('updated_at', { ascending: false })
      .limit(100);

    if (scope === 'seller' && user.cooperative_id) {
      query = query.eq('cooperative_id', user.cooperative_id);
    } else {
      query = query.eq('buyer_user_id', user.id);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const negotiations = (data || []).map((n: Record<string, unknown>) => {
      const coop = Array.isArray(n.cooperatives) ? n.cooperatives[0] : n.cooperatives;
      const buyer = Array.isArray(n.buyer) ? n.buyer[0] : n.buyer;
      const product = Array.isArray(n.products) ? n.products[0] : n.products;
      const offers = ((n.negotiation_offers as Array<Record<string, unknown>>) || []).sort(
        (a, b) => new Date(String(a.created_at)).getTime() - new Date(String(b.created_at)).getTime()
      );
      const { cooperatives: _c, buyer: _b, products: _p, negotiation_offers: _no, ...rest } = n;
      return {
        ...rest,
        cooperative: coop || null,
        buyer: buyer || null,
        product: product || null,
        offers,
      };
    });

    res.json({ negotiations, scope });
  } catch (err) {
    console.error('[GET /b2b/negotiations] Error:', err);
    res.status(500).json({ error: 'मोलमोलाइ विवरण लोड गर्न असफल भयो।' });
  }
});

b2bRouter.post('/negotiations', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const b = req.body || {};

    const cooperativeId = String(b.cooperativeId || '').trim();
    const subject = String(b.subject || '').trim();
    const offeredUnitPrice = Number(b.offeredUnitPriceNpr);
    const quantity = Number(b.quantity);
    const initialPrice = Number(b.initialPriceNpr || offeredUnitPrice);

    if (!cooperativeId || !subject || !Number.isFinite(offeredUnitPrice) || offeredUnitPrice <= 0 || !Number.isFinite(quantity) || quantity <= 0) {
      return res.status(400).json({ error: 'संस्था, विषय, प्रस्तावित दर र परिमाण अनिवार्य छ।' });
    }

    const negNumber = generateRefNumber('NEG');
    const { data: created, error } = await sb
      .from('negotiations')
      .insert({
        negotiation_number: negNumber,
        buyer_user_id: user.id,
        cooperative_id: cooperativeId,
        product_id: b.productId ? String(b.productId) : null,
        quotation_id: b.quotationId ? String(b.quotationId) : null,
        subject: subject.slice(0, 200),
        unit_label: String(b.unitLabel || 'kg').slice(0, 40),
        initial_price_npr: initialPrice,
        current_price_npr: offeredUnitPrice,
        quantity,
        commercial_terms: b.commercialTerms ? String(b.commercialTerms).trim().slice(0, 600) : null,
        last_offer_by: 'buyer',
        status: 'open',
      })
      .select('*')
      .single();

    if (error || !created) return res.status(400).json({ error: error?.message || 'वार्ता सुरु गर्न सकिएन।' });

    await sb.from('negotiation_offers').insert({
      negotiation_id: created.id,
      sender_user_id: user.id,
      sender_side: 'buyer',
      offered_unit_price_npr: offeredUnitPrice,
      offered_quantity: quantity,
      delivery_terms: b.deliveryTerms ? String(b.deliveryTerms).trim().slice(0, 300) : null,
      payment_terms: b.paymentTerms ? String(b.paymentTerms).trim().slice(0, 300) : null,
      transport_terms: b.transportTerms ? String(b.transportTerms).trim().slice(0, 300) : null,
      message: b.message ? String(b.message).trim().slice(0, 500) : null,
      offer_status: 'pending',
    });

    await sb.from('notifications').insert({
      cooperative_id: cooperativeId,
      type: 'b2b_negotiation_new',
      title_ne: `नयाँ दरभाउ तथा सर्त वार्ता (${negNumber})`,
      title_en: `New Price & Terms Negotiation (${negNumber})`,
      body_ne: `${user.full_name} ले ${subject} (${quantity} ${b.unitLabel || 'kg'} @ रु. ${offeredUnitPrice}) मा वार्ता सुरु गर्नुभएको छ।`,
      body_en: `${user.full_name} started negotiation on ${subject} at NPR ${offeredUnitPrice}.`,
      action_url: '/cooperative?tab=b2b',
    });

    broadcastB2BUpdate({
      buyerUserId: user.id,
      cooperativeId,
      negotiationId: created.id,
      event: 'negotiation:offer',
      payload: { negotiationId: created.id, status: 'open' },
    });

    res.status(201).json({ negotiation: created });
  } catch (err) {
    console.error('[POST /b2b/negotiations] Error:', err);
    res.status(500).json({ error: 'वार्ता सुरु गर्न असफल भयो।' });
  }
});

b2bRouter.post('/negotiations/:id/offer', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const b = req.body || {};

    const { data: neg } = await sb.from('negotiations').select('*').eq('id', req.params.id).maybeSingle();
    if (!neg) return res.status(404).json({ error: 'वार्ता फेला परेन।' });

    const side = getParticipantSide(user, { buyer_user_id: neg.buyer_user_id, cooperative_id: neg.cooperative_id }, b.senderSide);
    if (!side) return res.status(403).json({ error: 'यो वार्तामा सहभागी हुने अनुमति छैन।' });
    if (['agreed', 'rejected', 'closed'].includes(String(neg.status))) {
      return res.status(400).json({ error: 'यो वार्ता पहिले नै समाप्त भइसकेको छ।' });
    }

    const offeredUnitPrice = Number(b.offeredUnitPriceNpr);
    const offeredQty = Number(b.offeredQuantity ?? neg.quantity);
    if (!Number.isFinite(offeredUnitPrice) || offeredUnitPrice <= 0 || !Number.isFinite(offeredQty) || offeredQty <= 0) {
      return res.status(400).json({ error: 'मान्य मूल्य र परिमाण प्रविष्ट गर्नुहोस्।' });
    }

    const termsSummary = [b.deliveryTerms, b.paymentTerms, b.transportTerms].filter(Boolean).join(' | ');

    const [{ data: offerRow }] = await Promise.all([
      sb
        .from('negotiation_offers')
        .insert({
          negotiation_id: neg.id,
          sender_user_id: user.id,
          sender_side: side,
          offered_unit_price_npr: offeredUnitPrice,
          offered_quantity: offeredQty,
          delivery_terms: b.deliveryTerms ? String(b.deliveryTerms).trim().slice(0, 300) : null,
          payment_terms: b.paymentTerms ? String(b.paymentTerms).trim().slice(0, 300) : null,
          transport_terms: b.transportTerms ? String(b.transportTerms).trim().slice(0, 300) : null,
          message: b.message ? String(b.message).trim().slice(0, 500) : null,
          offer_status: 'pending',
        })
        .select('*')
        .single(),
      sb
        .from('negotiation_offers')
        .update({ offer_status: 'countered' })
        .eq('negotiation_id', neg.id)
        .eq('offer_status', 'pending'),
      sb
        .from('negotiations')
        .update({
          current_price_npr: offeredUnitPrice,
          quantity: offeredQty,
          ...(termsSummary ? { commercial_terms: termsSummary.slice(0, 600) } : {}),
          last_offer_by: side,
          status: 'countered',
        })
        .eq('id', neg.id),
    ]);

    if (side === 'seller') {
      await sb.from('notifications').insert({
        recipient_user_id: neg.buyer_user_id,
        type: 'b2b_negotiation_counter',
        title_ne: `काउन्टर प्रस्ताव (${neg.negotiation_number})`,
        title_en: `Counteroffer Received (${neg.negotiation_number})`,
        body_ne: `विक्रेताले प्रति एकाइ रु. ${offeredUnitPrice} मा नयाँ प्रस्ताव पठाउनुभएको छ।`,
        body_en: `Seller sent a counteroffer of NPR ${offeredUnitPrice}/unit.`,
        action_url: '/account?tab=b2b',
      });
    } else {
      await sb.from('notifications').insert({
        cooperative_id: neg.cooperative_id,
        type: 'b2b_negotiation_counter',
        title_ne: `क्रेताको काउन्टर प्रस्ताव (${neg.negotiation_number})`,
        title_en: `Buyer Counteroffer (${neg.negotiation_number})`,
        body_ne: `क्रेताले प्रति एकाइ रु. ${offeredUnitPrice} मा नयाँ प्रस्ताव पठाउनुभएको छ।`,
        body_en: `Buyer sent a counteroffer of NPR ${offeredUnitPrice}/unit.`,
        action_url: '/cooperative?tab=b2b',
      });
    }

    broadcastB2BUpdate({
      buyerUserId: String(neg.buyer_user_id),
      cooperativeId: String(neg.cooperative_id),
      negotiationId: neg.id,
      event: 'negotiation:offer',
      payload: { negotiationId: neg.id, offer: offerRow, status: 'countered' },
    });

    res.status(201).json({ offer: offerRow });
  } catch (err) {
    console.error('[POST /b2b/negotiations/:id/offer] Error:', err);
    res.status(500).json({ error: 'प्रस्ताव पठाउन असफल भयो।' });
  }
});

b2bRouter.post('/negotiations/:id/decide', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const { decision, convertToBulkOrder, deliveryProvince, deliveryDistrict, deliveryAddress, actorSide } = req.body || {};

    if (!['accept', 'reject', 'close'].includes(String(decision))) {
      return res.status(400).json({ error: 'अमान्य निर्णय।' });
    }

    const { data: neg } = await sb.from('negotiations').select('*').eq('id', req.params.id).maybeSingle();
    if (!neg) return res.status(404).json({ error: 'वार्ता फेला परेन।' });

    const side = getParticipantSide(user, { buyer_user_id: neg.buyer_user_id, cooperative_id: neg.cooperative_id }, actorSide);
    if (!side) return res.status(403).json({ error: 'अनुमति छैन।' });

    const { data: offers } = await sb
      .from('negotiation_offers')
      .select('*')
      .eq('negotiation_id', neg.id)
      .order('created_at', { ascending: false });
    const latestOffer = (offers || [])[0] as Record<string, unknown> | undefined;

    if (decision === 'accept') {
      const agreedPrice = Number(latestOffer?.offered_unit_price_npr ?? neg.current_price_npr);
      const agreedQty = Number(latestOffer?.offered_quantity ?? neg.quantity);
      const agreedTerms =
        [latestOffer?.delivery_terms, latestOffer?.payment_terms, latestOffer?.transport_terms].filter(Boolean).join(' | ') ||
        neg.commercial_terms ||
        null;

      if (latestOffer?.id) {
        await sb.from('negotiation_offers').update({ offer_status: 'accepted' }).eq('id', latestOffer.id);
      }

      await sb
        .from('negotiations')
        .update({
          status: 'agreed',
          agreed_price_npr: agreedPrice,
          agreed_quantity: agreedQty,
          agreed_commercial_terms: agreedTerms,
          agreed_at: new Date().toISOString(),
        })
        .eq('id', neg.id);

      let bulkOrder: Record<string, unknown> | null = null;
      if (convertToBulkOrder) {
        const bulkNum = generateRefNumber('BULK');
        const totalNpr = Number((agreedPrice * agreedQty).toFixed(2));
        const { data: bo } = await sb
          .from('bulk_orders')
          .insert({
            bulk_order_number: bulkNum,
            buyer_user_id: neg.buyer_user_id,
            cooperative_id: neg.cooperative_id,
            product_id: neg.product_id,
            quotation_id: neg.quotation_id,
            negotiation_id: neg.id,
            item_title: neg.subject,
            quantity: agreedQty,
            unit_label: neg.unit_label,
            proposed_unit_price_npr: agreedPrice,
            agreed_unit_price_npr: agreedPrice,
            transport_cost_npr: 0,
            total_npr: totalNpr,
            quality_requirements: agreedTerms,
            delivery_province: String(deliveryProvince || 'बागमती प्रदेश'),
            delivery_district: String(deliveryDistrict || 'काठमाडौँ'),
            delivery_address: String(deliveryAddress || 'सहमत डेलिभरी ठेगाना'),
            buyer_contact_name: user.full_name,
            buyer_contact_phone: user.phone,
            status: 'accepted',
          })
          .select('*')
          .single();
        if (bo) bulkOrder = bo;
      }

      broadcastB2BUpdate({
        buyerUserId: String(neg.buyer_user_id),
        cooperativeId: String(neg.cooperative_id),
        negotiationId: neg.id,
        event: 'negotiation:offer',
        payload: { negotiationId: neg.id, status: 'agreed', bulkOrder },
      });

      return res.json({ ok: true, status: 'agreed', bulkOrder });
    }

    const nextStatus = decision === 'reject' ? 'rejected' : 'closed';
    if (latestOffer?.id && decision === 'reject') {
      await sb.from('negotiation_offers').update({ offer_status: 'rejected' }).eq('id', latestOffer.id);
    }
    await sb.from('negotiations').update({ status: nextStatus }).eq('id', neg.id);

    broadcastB2BUpdate({
      buyerUserId: String(neg.buyer_user_id),
      cooperativeId: String(neg.cooperative_id),
      negotiationId: neg.id,
      event: 'negotiation:offer',
      payload: { negotiationId: neg.id, status: nextStatus },
    });

    res.json({ ok: true, status: nextStatus });
  } catch (err) {
    console.error('[POST /b2b/negotiations/:id/decide] Error:', err);
    res.status(500).json({ error: 'निर्णय सुरक्षित गर्न असफल भयो।' });
  }
});

// ---------------------------------------------------------------------------
// 4. One-to-One Buyer-Seller Chat & File/Document Attachments
// ---------------------------------------------------------------------------
b2bRouter.get('/conversations', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const scope = req.query.scope === 'seller' && user.cooperative_id ? 'seller' : 'buyer';

    let query = sb
      .from('b2b_conversations')
      .select(
        `*,
         cooperatives (id, slug, name_ne, name_en, cooperative_type, district, contact_phone, whatsapp_number, logo_url),
         buyer:buyer_user_id (id, full_name, full_name_ne, phone, email),
         products (id, slug, name_ne, name_en, price_npr, unit_label_ne, unit_label_en)`
      )
      .order('last_message_at', { ascending: false })
      .limit(80);

    if (scope === 'seller' && user.cooperative_id) {
      query = query.eq('cooperative_id', user.cooperative_id);
    } else {
      query = query.eq('buyer_user_id', user.id);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });

    const conversations = (data || []).map((c: Record<string, unknown>) => {
      const coop = Array.isArray(c.cooperatives) ? c.cooperatives[0] : c.cooperatives;
      const buyer = Array.isArray(c.buyer) ? c.buyer[0] : c.buyer;
      const product = Array.isArray(c.products) ? c.products[0] : c.products;
      const { cooperatives: _c, buyer: _b, products: _p, ...rest } = c;
      return {
        ...rest,
        cooperative: coop || null,
        buyer: buyer || null,
        product: product || null,
      };
    });

    res.json({ conversations, scope });
  } catch (err) {
    console.error('[GET /b2b/conversations] Error:', err);
    res.status(500).json({ error: 'संवाद सूची लोड गर्न असफल भयो।' });
  }
});

b2bRouter.post('/conversations', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const b = req.body || {};

    let cooperativeId = String(b.cooperativeId || '').trim();
    let buyerUserId = String(b.buyerUserId || user.id).trim();

    if (user.cooperative_id && b.buyerUserId && (!cooperativeId || cooperativeId === user.cooperative_id)) {
      cooperativeId = user.cooperative_id;
    } else {
      buyerUserId = user.id;
    }

    if (!cooperativeId || !buyerUserId) {
      return res.status(400).json({ error: 'संस्था र प्रयोगकर्ता आवश्यक छ।' });
    }

    // Reuse existing thread matching buyer + coop (+ same product if specified)
    let findQuery = sb
      .from('b2b_conversations')
      .select('*')
      .eq('buyer_user_id', buyerUserId)
      .eq('cooperative_id', cooperativeId);

    if (b.productId) {
      findQuery = findQuery.eq('product_id', String(b.productId));
    }

    const { data: existing } = await findQuery.order('last_message_at', { ascending: false }).limit(1).maybeSingle();
    if (existing) {
      return res.json({ conversation: existing, created: false });
    }

    const { data: created, error } = await sb
      .from('b2b_conversations')
      .insert({
        buyer_user_id: buyerUserId,
        cooperative_id: cooperativeId,
        product_id: b.productId ? String(b.productId) : null,
        quotation_id: b.quotationId ? String(b.quotationId) : null,
        negotiation_id: b.negotiationId ? String(b.negotiationId) : null,
        bulk_order_id: b.bulkOrderId ? String(b.bulkOrderId) : null,
        subject: String(b.subject || 'Direct B2B Inquiry').trim().slice(0, 200),
      })
      .select('*')
      .single();

    if (error || !created) return res.status(400).json({ error: error?.message || 'संवाद सुरु गर्न सकिएन।' });
    res.status(201).json({ conversation: created, created: true });
  } catch (err) {
    console.error('[POST /b2b/conversations] Error:', err);
    res.status(500).json({ error: 'संवाद सिर्जना गर्न असफल भयो।' });
  }
});

b2bRouter.get('/conversations/:id/messages', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const scopeHint = typeof req.query.scope === 'string' ? req.query.scope : undefined;

    const { data: conv } = await sb
      .from('b2b_conversations')
      .select('*')
      .eq('id', req.params.id)
      .maybeSingle();

    if (!conv) return res.status(404).json({ error: 'संवाद फेला परेन।' });

    const side = getParticipantSide(
      user,
      { buyer_user_id: conv.buyer_user_id, cooperative_id: conv.cooperative_id },
      scopeHint
    );
    if (!side && user.role !== 'super_admin') {
      return res.status(403).json({ error: 'यो संवाद हेर्ने अनुमति छैन।' });
    }

    const { data: rows, error } = await sb
      .from('b2b_messages')
      .select(
        `*,
         sender:sender_user_id (id, full_name, full_name_ne),
         linked_product:linked_product_id (id, slug, name_ne, name_en, price_npr, unit_label_ne, unit_label_en)`
      )
      .eq('conversation_id', conv.id)
      .order('created_at', { ascending: true })
      .limit(200);

    if (error) return res.status(500).json({ error: error.message });

    // Mark opposite side messages as read
    if (side) {
      const oppositeSide = side === 'buyer' ? 'seller' : 'buyer';
      const nowIso = new Date().toISOString();
      await Promise.all([
        sb
          .from('b2b_messages')
          .update({ is_read: true, read_at: nowIso })
          .eq('conversation_id', conv.id)
          .eq('sender_side', oppositeSide)
          .eq('is_read', false),
        sb
          .from('b2b_conversations')
          .update(side === 'buyer' ? { buyer_unread_count: 0 } : { seller_unread_count: 0 })
          .eq('id', conv.id),
      ]);
    }

    const messages = await Promise.all(
      (rows || []).map(async (m: Record<string, unknown>) => {
        const sender = Array.isArray(m.sender) ? m.sender[0] : m.sender;
        const linkedProd = Array.isArray(m.linked_product) ? m.linked_product[0] : m.linked_product;
        const { sender: _s, linked_product: _lp, ...rest } = m;
        return {
          ...rest,
          attachment_signed_url: await resolveAttachmentSignedUrl(m.attachment_url),
          sender: sender || null,
          linked_product: linkedProd || null,
        };
      })
    );

    res.json({ conversation: conv, messages });
  } catch (err) {
    console.error('[GET /b2b/conversations/:id/messages] Error:', err);
    res.status(500).json({ error: 'सन्देशहरू लोड गर्न असफल भयो।' });
  }
});

b2bRouter.post('/conversations/:id/messages', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const b = req.body || {};

    const { data: conv } = await sb
      .from('b2b_conversations')
      .select('*')
      .eq('id', req.params.id)
      .maybeSingle();

    if (!conv) return res.status(404).json({ error: 'संवाद फेला परेन।' });

    const side = getParticipantSide(
      user,
      { buyer_user_id: conv.buyer_user_id, cooperative_id: conv.cooperative_id },
      b.senderSide
    );
    if (!side) return res.status(403).json({ error: 'यो संवादमा सन्देश पठाउने अनुमति छैन।' });

    const messageText = String(b.messageText || '').trim().slice(0, 2000);
    const hasAttachment = Boolean(b.attachmentBase64 && String(b.attachmentBase64).startsWith('data:'));
    const linkedProductId = b.linkedProductId ? String(b.linkedProductId) : null;

    if (!messageText && !hasAttachment && !linkedProductId) {
      return res.status(400).json({ error: 'सन्देश, फाइल वा उत्पादन कार्ड आवश्यक छ।' });
    }

    let attachmentUrl: string | null = null;
    let attachmentMime: string | null = null;
    let attachmentSize: number | null = null;
    let attachmentName: string | null = b.attachmentName ? String(b.attachmentName).trim().slice(0, 180) : null;
    let messageType: 'text' | 'image' | 'document' | 'product_card' = linkedProductId ? 'product_card' : 'text';

    if (hasAttachment) {
      try {
        const uploaded = await uploadBase64ToSupabaseStorage({
          dataUrl: String(b.attachmentBase64),
          bucket: 'b2b-chat-attachments',
          folder: conv.id,
          allowDocuments: true,
        });
        attachmentUrl = uploaded.url;
        attachmentMime = uploaded.mime;
        attachmentSize = uploaded.size;
        messageType = uploaded.mime.startsWith('image/') ? 'image' : 'document';
      } catch (err) {
        return res.status(400).json({ error: err instanceof Error ? err.message : 'फाइल अपलोड असफल भयो।' });
      }
    }

    const { data: inserted, error } = await sb
      .from('b2b_messages')
      .insert({
        conversation_id: conv.id,
        sender_user_id: user.id,
        sender_side: side,
        message_type: messageType,
        message_text: messageText,
        attachment_url: attachmentUrl,
        attachment_name: attachmentName,
        attachment_mime: attachmentMime,
        attachment_size_bytes: attachmentSize,
        linked_product_id: linkedProductId,
      })
      .select(
        `*,
         sender:sender_user_id (id, full_name, full_name_ne),
         linked_product:linked_product_id (id, slug, name_ne, name_en, price_npr, unit_label_ne, unit_label_en)`
      )
      .single();

    if (error || !inserted) return res.status(400).json({ error: error?.message || 'सन्देश पठाउन सकिएन।' });

    const preview =
      messageText ||
      (attachmentName ? `[File: ${attachmentName}]` : linkedProductId ? '[Product Shared]' : '[Message]');

    const convPatch: Record<string, unknown> = {
      last_message_preview: preview.slice(0, 140),
      last_message_at: new Date().toISOString(),
    };
    if (side === 'buyer') {
      convPatch.seller_unread_count = Number(conv.seller_unread_count || 0) + 1;
    } else {
      convPatch.buyer_unread_count = Number(conv.buyer_unread_count || 0) + 1;
    }

    await sb.from('b2b_conversations').update(convPatch).eq('id', conv.id);

    const enrichedMessage = {
      ...inserted,
      attachment_signed_url: await resolveAttachmentSignedUrl(inserted.attachment_url),
      sender: Array.isArray(inserted.sender) ? inserted.sender[0] : inserted.sender,
      linked_product: Array.isArray(inserted.linked_product) ? inserted.linked_product[0] : inserted.linked_product,
    };

    if (side === 'buyer') {
      await sb.from('notifications').insert({
        cooperative_id: conv.cooperative_id,
        type: 'b2b_chat_message',
        title_ne: `नयाँ १:१ सन्देश (${user.full_name})`,
        title_en: `New 1:1 Message from ${user.full_name}`,
        body_ne: preview.slice(0, 120),
        body_en: preview.slice(0, 120),
        action_url: '/cooperative?tab=b2b',
      });
    } else {
      await sb.from('notifications').insert({
        recipient_user_id: conv.buyer_user_id,
        type: 'b2b_chat_message',
        title_ne: 'विक्रेताबाट नयाँ सन्देश',
        title_en: 'New Message from Seller',
        body_ne: preview.slice(0, 120),
        body_en: preview.slice(0, 120),
        action_url: '/account?tab=b2b',
      });
    }

    broadcastB2BUpdate({
      buyerUserId: String(conv.buyer_user_id),
      cooperativeId: String(conv.cooperative_id),
      conversationId: String(conv.id),
      event: 'chat:message',
      payload: { conversationId: conv.id, message: enrichedMessage },
    });

    res.status(201).json({ message: enrichedMessage });
  } catch (err) {
    console.error('[POST /b2b/conversations/:id/messages] Error:', err);
    res.status(500).json({ error: 'सन्देश पठाउन असफल भयो।' });
  }
});

// ---------------------------------------------------------------------------
// 5. Integrated Transactions Ledger (Retail + Bulk + Quotations + Negotiations)
// ---------------------------------------------------------------------------
b2bRouter.get('/transactions', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const scope = req.query.scope === 'seller' && user.cooperative_id ? 'seller' : 'buyer';
    const filterCol = scope === 'seller' && user.cooperative_id ? 'cooperative_id' : 'buyer_user_id';
    const filterVal = scope === 'seller' && user.cooperative_id ? user.cooperative_id : user.id;

    const [retailRes, bulkRes, quoteRes, negRes] = await Promise.all([
      sb
        .from('orders')
        .select('id, order_number, total_npr, status, payment_status, payment_method, created_at, customer_name, cooperatives (name_ne, name_en)')
        .eq(filterCol, filterVal)
        .order('created_at', { ascending: false })
        .limit(60),
      sb
        .from('bulk_orders')
        .select('id, bulk_order_number, item_title, quantity, unit_label, total_npr, status, expected_delivery_date, created_at, cooperatives (name_ne, name_en), buyer:buyer_user_id (full_name)')
        .eq(filterCol, filterVal)
        .order('created_at', { ascending: false })
        .limit(60),
      sb
        .from('quotations')
        .select('id, quote_number, title, requested_qty, unit_label, status, created_at, cooperatives (name_ne, name_en), buyer:buyer_user_id (full_name)')
        .eq(filterCol, filterVal)
        .order('created_at', { ascending: false })
        .limit(60),
      sb
        .from('negotiations')
        .select('id, negotiation_number, subject, current_price_npr, agreed_price_npr, quantity, unit_label, status, created_at, cooperatives (name_ne, name_en), buyer:buyer_user_id (full_name)')
        .eq(filterCol, filterVal)
        .order('created_at', { ascending: false })
        .limit(60),
    ]);

    const entries: Array<{
      id: string;
      kind: 'retail_order' | 'bulk_order' | 'quotation' | 'negotiation';
      reference: string;
      title: string;
      counterparty_ne: string;
      counterparty_en: string;
      amount_npr: number | null;
      status: string;
      created_at: string;
    }> = [];

    for (const o of retailRes.data || []) {
      const coop = (Array.isArray(o.cooperatives) ? o.cooperatives[0] : o.cooperatives) as { name_ne?: string; name_en?: string } | null;
      entries.push({
        id: String(o.id),
        kind: 'retail_order',
        reference: String(o.order_number),
        title: scope === 'seller' ? `Retail Order (${o.customer_name})` : 'Marketplace Retail Order',
        counterparty_ne: scope === 'seller' ? String(o.customer_name || 'Buyer') : String(coop?.name_ne || 'Cooperative'),
        counterparty_en: scope === 'seller' ? String(o.customer_name || 'Buyer') : String(coop?.name_en || 'Cooperative'),
        amount_npr: Number(o.total_npr || 0),
        status: String(o.status),
        created_at: String(o.created_at),
      });
    }

    for (const b of bulkRes.data || []) {
      const coop = (Array.isArray(b.cooperatives) ? b.cooperatives[0] : b.cooperatives) as { name_ne?: string; name_en?: string } | null;
      const buyer = (Array.isArray(b.buyer) ? b.buyer[0] : b.buyer) as { full_name?: string } | null;
      entries.push({
        id: String(b.id),
        kind: 'bulk_order',
        reference: String(b.bulk_order_number),
        title: `${b.item_title} (${b.quantity} ${b.unit_label})`,
        counterparty_ne: scope === 'seller' ? String(buyer?.full_name || 'Buyer') : String(coop?.name_ne || 'Organization'),
        counterparty_en: scope === 'seller' ? String(buyer?.full_name || 'Buyer') : String(coop?.name_en || 'Organization'),
        amount_npr: Number(b.total_npr || 0),
        status: String(b.status),
        created_at: String(b.created_at),
      });
    }

    for (const q of quoteRes.data || []) {
      const coop = (Array.isArray(q.cooperatives) ? q.cooperatives[0] : q.cooperatives) as { name_ne?: string; name_en?: string } | null;
      const buyer = (Array.isArray(q.buyer) ? q.buyer[0] : q.buyer) as { full_name?: string } | null;
      entries.push({
        id: String(q.id),
        kind: 'quotation',
        reference: String(q.quote_number),
        title: `${q.title} (${q.requested_qty} ${q.unit_label})`,
        counterparty_ne: scope === 'seller' ? String(buyer?.full_name || 'Buyer') : String(coop?.name_ne || 'Organization'),
        counterparty_en: scope === 'seller' ? String(buyer?.full_name || 'Buyer') : String(coop?.name_en || 'Organization'),
        amount_npr: null,
        status: String(q.status),
        created_at: String(q.created_at),
      });
    }

    for (const n of negRes.data || []) {
      const coop = (Array.isArray(n.cooperatives) ? n.cooperatives[0] : n.cooperatives) as { name_ne?: string; name_en?: string } | null;
      const buyer = (Array.isArray(n.buyer) ? n.buyer[0] : n.buyer) as { full_name?: string } | null;
      const unitRate = Number(n.agreed_price_npr ?? n.current_price_npr ?? 0);
      entries.push({
        id: String(n.id),
        kind: 'negotiation',
        reference: String(n.negotiation_number),
        title: `${n.subject} (${n.quantity} ${n.unit_label})`,
        counterparty_ne: scope === 'seller' ? String(buyer?.full_name || 'Buyer') : String(coop?.name_ne || 'Organization'),
        counterparty_en: scope === 'seller' ? String(buyer?.full_name || 'Buyer') : String(coop?.name_en || 'Organization'),
        amount_npr: Number((unitRate * Number(n.quantity || 1)).toFixed(2)),
        status: String(n.status),
        created_at: String(n.created_at),
      });
    }

    entries.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    res.json({
      transactions: entries,
      summary: {
        retailCount: (retailRes.data || []).length,
        bulkCount: (bulkRes.data || []).length,
        quotationCount: (quoteRes.data || []).length,
        negotiationCount: (negRes.data || []).length,
      },
      scope,
    });
  } catch (err) {
    console.error('[GET /b2b/transactions] Error:', err);
    res.status(500).json({ error: 'एकीकृत कारोबार इतिहास लोड गर्न असफल भयो।' });
  }
});

// ---------------------------------------------------------------------------
// 6. Group Demand Pools (सामूहिक अर्डर — Phase 1)
// ---------------------------------------------------------------------------

const VALID_POOL_GRADES: GroupQualityGrade[] = ['any', 'grade_a', 'grade_b', 'organic', 'standard'];

b2bRouter.get('/group-orders', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const pools = await listGroupOrderPools(sb);

    const visible = pools.filter((pool) => {
      if (user.role === 'super_admin') return true;
      if (pool.created_by_user_id === user.id || pool.buyer_user_id === user.id) return true;
      if (user.cooperative_id) {
        if (pool.status === 'open' || pool.status === 'filled') return true;
        return pool.pledges.some((p) => p.cooperative_id === user.cooperative_id);
      }
      return false;
    });

    res.json({
      groupOrders: visible.map((p) =>
        sanitizePoolForViewer(p, {
          userId: user.id,
          role: user.role,
          cooperativeId: user.cooperative_id,
        })
      ),
    });
  } catch (err) {
    console.error('[GET /b2b/group-orders] Error:', err);
    res.status(500).json({ error: 'सामूहिक अर्डर सूची लोड गर्न असफल भयो।' });
  }
});

b2bRouter.post('/group-orders', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const b = req.body || {};

    const itemTitle = String(b.itemTitle || '').trim();
    const targetQty = Number(b.targetQty);
    const maxUnitPriceRaw = b.maxUnitPriceNpr !== undefined && b.maxUnitPriceNpr !== '' ? Number(b.maxUnitPriceNpr) : null;
    const deliveryProvince = String(b.deliveryProvince || '').trim();
    const deliveryDistrict = String(b.deliveryDistrict || '').trim();
    const deliveryAddress = String(b.deliveryAddress || '').trim();

    if (
      !itemTitle ||
      !Number.isFinite(targetQty) ||
      targetQty <= 0 ||
      targetQty > 1_000_000 ||
      !deliveryProvince ||
      !deliveryDistrict ||
      !deliveryAddress
    ) {
      return res.status(400).json({ error: 'वस्तुको नाम, जम्मा परिमाण र डेलिभरी ठेगाना अनिवार्य छ।' });
    }
    if (maxUnitPriceRaw !== null && (!Number.isFinite(maxUnitPriceRaw) || maxUnitPriceRaw <= 0)) {
      return res.status(400).json({ error: 'अमान्य अधिकतम प्रति एकाइ मूल्य।' });
    }

    const gradeRaw = String(b.qualityGradeRequired || 'any') as GroupQualityGrade;
    const qualityGradeRequired: GroupQualityGrade = VALID_POOL_GRADES.includes(gradeRaw) ? gradeRaw : 'any';
    const now = new Date().toISOString();

    const pool: GroupOrderPool = {
      id: crypto.randomUUID(),
      pool_number: generatePoolNumber(),
      created_by_user_id: user.id,
      created_by_role: user.role === 'super_admin' ? 'super_admin' : 'buyer',
      buyer_user_id: user.id,
      buyer_name: String(b.buyerName || user.full_name || 'Buyer').trim().slice(0, 120),
      buyer_contact_phone: String(b.buyerContactPhone || user.phone || '').trim().slice(0, 30) || null,
      item_title: itemTitle.slice(0, 180),
      ampis_code: b.ampisCode ? String(b.ampisCode).trim().slice(0, 40) : null,
      target_qty: Number(targetQty.toFixed(2)),
      unit_label: String(b.unitLabel || 'के.जी.').trim().slice(0, 40) || 'के.जी.',
      max_unit_price_npr: maxUnitPriceRaw ? Number(maxUnitPriceRaw.toFixed(2)) : null,
      quality_grade_required: qualityGradeRequired,
      delivery_province: deliveryProvince.slice(0, 100),
      delivery_district: deliveryDistrict.slice(0, 100),
      delivery_address: deliveryAddress.slice(0, 300),
      deadline_date: b.deadlineDate ? String(b.deadlineDate).slice(0, 10) : null,
      expected_delivery_date: b.expectedDeliveryDate ? String(b.expectedDeliveryDate).slice(0, 10) : null,
      notes: b.notes ? String(b.notes).trim().slice(0, 800) : null,
      status: 'open',
      pledges: [],
      created_at: now,
      updated_at: now,
    };

    const pools = await listGroupOrderPools(sb);
    pools.unshift(pool);
    await saveGroupOrderPools(sb, pools);

    res.status(201).json({
      groupOrder: sanitizePoolForViewer(pool, {
        userId: user.id,
        role: user.role,
        cooperativeId: user.cooperative_id,
      }),
    });
  } catch (err) {
    console.error('[POST /b2b/group-orders] Error:', err);
    res.status(500).json({ error: 'सामूहिक अर्डर माग सिर्जना गर्न सकिएन।' });
  }
});

b2bRouter.post('/group-orders/:id/pledge', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    if (!user.cooperative_id) {
      return res.status(403).json({ error: 'सहकारी खाताले मात्र हिस्सा (Pledge) दिन सक्छ।' });
    }

    const { data: coop } = await sb
      .from('cooperatives')
      .select('id, name_ne, name_en, district, status')
      .eq('id', user.cooperative_id)
      .is('deleted_at', null)
      .maybeSingle();
    if (!coop || coop.status !== 'approved') {
      return res.status(403).json({ error: 'स्वीकृत सहकारीले मात्र सामूहिक अर्डरमा सहभागी हुन सक्छ।' });
    }

    const pools = await listGroupOrderPools(sb);
    const pool = pools.find((p) => p.id === req.params.id);
    if (!pool) return res.status(404).json({ error: 'सामूहिक अर्डर फेला परेन।' });
    if (pool.status !== 'open' && pool.status !== 'filled') {
      return res.status(400).json({ error: 'यो सामूहिक अर्डर अब खुला छैन।' });
    }

    const b = req.body || {};
    const offeredQty = Number(b.offeredQty);
    const offeredUnitPrice = Number(b.offeredUnitPriceNpr);
    if (!Number.isFinite(offeredQty) || offeredQty <= 0 || offeredQty > pool.target_qty * 2) {
      return res.status(400).json({ error: 'मान्य परिमाण प्रविष्ट गर्नुहोस्।' });
    }
    if (!Number.isFinite(offeredUnitPrice) || offeredUnitPrice <= 0 || offeredUnitPrice > 10_000_000) {
      return res.status(400).json({ error: 'मान्य प्रति एकाइ दर प्रविष्ट गर्नुहोस्।' });
    }

    const gradeRaw = String(b.qualityGrade || 'standard') as GroupQualityGrade;
    const qualityGrade: GroupQualityGrade = VALID_POOL_GRADES.includes(gradeRaw) ? gradeRaw : 'standard';
    const now = new Date().toISOString();

    const existingIdx = pool.pledges.findIndex(
      (p) => p.cooperative_id === coop.id && (p.status === 'pending' || p.status === 'backup')
    );
    if (existingIdx >= 0) {
      pool.pledges[existingIdx] = {
        ...pool.pledges[existingIdx],
        offered_qty: Number(offeredQty.toFixed(2)),
        offered_unit_price_npr: Number(offeredUnitPrice.toFixed(2)),
        quality_grade: qualityGrade,
        ready_date: b.readyDate ? String(b.readyDate).slice(0, 10) : null,
        note: b.note ? String(b.note).trim().slice(0, 500) : null,
        updated_at: now,
      };
    } else {
      const pledge: GroupOrderPledge = {
        id: crypto.randomUUID(),
        cooperative_id: String(coop.id),
        cooperative_name_ne: String(coop.name_ne || coop.name_en || ''),
        cooperative_name_en: String(coop.name_en || coop.name_ne || ''),
        cooperative_district: coop.district ? String(coop.district) : null,
        pledged_by_user_id: user.id,
        offered_qty: Number(offeredQty.toFixed(2)),
        offered_unit_price_npr: Number(offeredUnitPrice.toFixed(2)),
        quality_grade: qualityGrade,
        ready_date: b.readyDate ? String(b.readyDate).slice(0, 10) : null,
        note: b.note ? String(b.note).trim().slice(0, 500) : null,
        status: 'pending',
        bulk_order_id: null,
        bulk_order_number: null,
        created_at: now,
        updated_at: now,
      };
      pool.pledges.unshift(pledge);
    }

    pool.updated_at = now;
    await saveGroupOrderPools(sb, pools);

    res.status(201).json({
      groupOrder: sanitizePoolForViewer(pool, {
        userId: user.id,
        role: user.role,
        cooperativeId: user.cooperative_id,
      }),
    });
  } catch (err) {
    console.error('[POST /b2b/group-orders/:id/pledge] Error:', err);
    res.status(500).json({ error: 'प्रस्ताव पठाउन सकिएन।' });
  }
});

b2bRouter.post('/group-orders/:id/pledges/:pledgeId/withdraw', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    if (!user.cooperative_id) {
      return res.status(403).json({ error: 'अनुमति छैन।' });
    }
    const pools = await listGroupOrderPools(sb);
    const pool = pools.find((p) => p.id === req.params.id);
    if (!pool) return res.status(404).json({ error: 'सामूहिक अर्डर फेला परेन।' });

    const pledge = pool.pledges.find((p) => p.id === req.params.pledgeId && p.cooperative_id === user.cooperative_id);
    if (!pledge) return res.status(404).json({ error: 'प्रस्ताव फेला परेन।' });
    if (pledge.status !== 'pending' && pledge.status !== 'backup') {
      return res.status(400).json({ error: 'स्वीकृत भइसकेको प्रस्ताव फिर्ता गर्न मिल्दैन।' });
    }

    pledge.status = 'withdrawn';
    pledge.updated_at = new Date().toISOString();
    pool.updated_at = new Date().toISOString();
    await saveGroupOrderPools(sb, pools);

    res.json({ ok: true });
  } catch (err) {
    console.error('[POST /b2b/group-orders/:id/pledges/:pledgeId/withdraw] Error:', err);
    res.status(500).json({ error: 'प्रस्ताव फिर्ता गर्न सकिएन।' });
  }
});

b2bRouter.post('/group-orders/:id/pledges/:pledgeId/decide', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const decision = String(req.body?.decision || '');
    if (!['approved', 'backup', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'अमान्य निर्णय।' });
    }

    const pools = await listGroupOrderPools(sb);
    const pool = pools.find((p) => p.id === req.params.id);
    if (!pool) return res.status(404).json({ error: 'सामूहिक अर्डर फेला परेन।' });

    const canManage =
      user.role === 'super_admin' || pool.created_by_user_id === user.id || pool.buyer_user_id === user.id;
    if (!canManage) {
      return res.status(403).json({ error: 'यो निर्णय गर्ने अनुमति तपाईँलाई छैन।' });
    }

    const pledge = pool.pledges.find((p) => p.id === req.params.pledgeId);
    if (!pledge) return res.status(404).json({ error: 'प्रस्ताव फेला परेन।' });

    const now = new Date().toISOString();
    let createdBulkOrder: Record<string, unknown> | null = null;

    if (decision === 'approved' && !pledge.bulk_order_id) {
      // Automatically create a real individual Bulk Order so billing, delivery & chat stay crystal clear!
      const bulkNumber = generateRefNumber('BULK');
      const totalNpr = Number((pledge.offered_qty * pledge.offered_unit_price_npr).toFixed(2));
      const { data: created, error } = await sb
        .from('bulk_orders')
        .insert({
          bulk_order_number: bulkNumber,
          buyer_user_id: pool.buyer_user_id,
          cooperative_id: pledge.cooperative_id,
          product_id: null,
          item_title: `[${pool.pool_number}] ${pool.item_title}`.slice(0, 200),
          quantity: pledge.offered_qty,
          unit_label: pool.unit_label,
          proposed_unit_price_npr: pledge.offered_unit_price_npr,
          transport_cost_npr: 0,
          total_npr: totalNpr,
          quality_requirements: [
            pool.ampis_code ? `AMPIS: ${pool.ampis_code}` : '',
            `Grade: ${pledge.quality_grade}`,
            pool.notes || '',
          ]
            .filter(Boolean)
            .join(' | ')
            .slice(0, 800) || null,
          delivery_province: pool.delivery_province,
          delivery_district: pool.delivery_district,
          delivery_address: pool.delivery_address,
          expected_delivery_date: pledge.ready_date || pool.expected_delivery_date || null,
          buyer_contact_name: pool.buyer_name,
          buyer_contact_phone: pool.buyer_contact_phone,
          status: 'accepted',
        })
        .select('*')
        .single();

      if (error || !created) {
        return res.status(400).json({ error: error?.message || 'थोक अर्डर सिर्जना गर्न सकिएन।' });
      }

      createdBulkOrder = created;
      pledge.bulk_order_id = String(created.id);
      pledge.bulk_order_number = bulkNumber;

      await Promise.all([
        sb.from('bulk_order_proposals').insert({
          bulk_order_id: created.id,
          actor_user_id: user.id,
          actor_side: 'buyer',
          proposed_qty: pledge.offered_qty,
          proposed_unit_price_npr: pledge.offered_unit_price_npr,
          proposed_transport_cost_npr: 0,
          proposed_delivery_date: pledge.ready_date || pool.expected_delivery_date || null,
          quality_notes: pledge.quality_grade,
          message: `सामूहिक अर्डर ${pool.pool_number} बाट स्वीकृत हिस्सा (${pledge.offered_qty} ${pool.unit_label})।`,
          decision: 'accepted',
        }),
        sb.from('notifications').insert({
          cooperative_id: pledge.cooperative_id,
          type: 'b2b_bulk_order_new',
          title_ne: `सामूहिक अर्डर स्वीकृत (${bulkNumber})`,
          title_en: `Group Order Share Approved (${bulkNumber})`,
          body_ne: `${pool.pool_number}: ${pool.item_title} को ${pledge.offered_qty} ${pool.unit_label} हिस्सा स्वीकृत भई थोक अर्डर बन्यो।`,
          body_en: `Your share of ${pledge.offered_qty} ${pool.unit_label} for ${pool.item_title} was approved as ${bulkNumber}.`,
          action_url: '/cooperative?tab=b2b',
        }),
      ]);

      broadcastB2BUpdate({
        buyerUserId: pool.buyer_user_id,
        cooperativeId: pledge.cooperative_id,
        event: 'bulk_order:update',
        payload: { bulkOrderId: created.id, status: 'accepted' },
      });
    }

    pledge.status = decision as GroupOrderPledge['status'];
    pledge.updated_at = now;

    const totals = computePoolTotals(pool);
    if (totals.approved_qty >= pool.target_qty && pool.status === 'open') {
      pool.status = 'filled';
    } else if (totals.approved_qty < pool.target_qty && pool.status === 'filled') {
      pool.status = 'open';
    }
    pool.updated_at = now;

    await saveGroupOrderPools(sb, pools);

    res.json({
      ok: true,
      bulkOrder: createdBulkOrder,
      groupOrder: sanitizePoolForViewer(pool, {
        userId: user.id,
        role: user.role,
        cooperativeId: user.cooperative_id,
      }),
    });
  } catch (err) {
    console.error('[POST /b2b/group-orders/:id/pledges/:pledgeId/decide] Error:', err);
    res.status(500).json({ error: 'निर्णय सुरक्षित गर्न सकिएन।' });
  }
});

b2bRouter.patch('/group-orders/:id/status', async (req, res) => {
  try {
    const sb = requireSupabaseAdmin();
    const user = req.authUser!;
    const status = String(req.body?.status || '') as GroupOrderStatus;
    if (!['open', 'filled', 'closed', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'अमान्य स्थिति।' });
    }
    const pools = await listGroupOrderPools(sb);
    const pool = pools.find((p) => p.id === req.params.id);
    if (!pool) return res.status(404).json({ error: 'सामूहिक अर्डर फेला परेन।' });

    const canManage =
      user.role === 'super_admin' || pool.created_by_user_id === user.id || pool.buyer_user_id === user.id;
    if (!canManage) {
      return res.status(403).json({ error: 'अनुमति छैन।' });
    }

    pool.status = status;
    pool.updated_at = new Date().toISOString();
    await saveGroupOrderPools(sb, pools);

    res.json({
      groupOrder: sanitizePoolForViewer(pool, {
        userId: user.id,
        role: user.role,
        cooperativeId: user.cooperative_id,
      }),
    });
  } catch (err) {
    console.error('[PATCH /b2b/group-orders/:id/status] Error:', err);
    res.status(500).json({ error: 'स्थिति परिवर्तन गर्न सकिएन।' });
  }
});

b2bRouter.post('/ai-structure-rfq', async (req, res) => {
  const rawText = String(req.body?.rawText || '').trim();
  if (rawText.length < 4) {
    return res.status(400).json({ error: 'कृपया कोटेशन (RFQ) सन्देश लेख्नुहोस्।' });
  }
  if (rawText.length > 2500) {
    return res.status(400).json({ error: 'सन्देश २५०० अक्षरभन्दा छोटो हुनुपर्छ।' });
  }
  const lang: 'ne' | 'en' = req.body?.language === 'en' ? 'en' : 'ne';

  if (isGeminiConfigured()) {
    try {
      const structured = await structureB2bRfqWithGemini({ rawText, language: lang });
      return res.json({ ...structured, aiGenerated: true });
    } catch {
      // Fall back gracefully to deterministic extraction
    }
  }

  const qtyMatch = rawText.match(/(\d+(?:\.\d+)?)\s*(kg|kilo|क्विन्टल|quintal|केजी|लिटर|liter|ltr|pcs|पिस|बक्स|crate|बोरा|bag|प्याकेट|packet)?/i);
  const parsedQty = qtyMatch ? Number(qtyMatch[1]) : null;
  return res.json({
    itemSummary: rawText.slice(0, 180),
    quantity: parsedQty && Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : null,
    unit: qtyMatch?.[2] ? String(qtyMatch[2]).trim() : '',
    district: '',
    deliveryWindow: '',
    suggestedReplyNe:
      'तपाईंको थोक माग प्राप्त भयो। उपलब्ध परिमाण, मूल्य र डेलिभरी समय यकिन गरेर छिट्टै कोटेशन पठाउनेछौं।',
    suggestedReplyEn:
      'Thank you for your wholesale inquiry. We will confirm availability, pricing, and delivery schedule shortly.',
    model: 'template-fallback',
    aiGenerated: false,
  });
});

