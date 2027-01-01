import type { SupabaseClient } from '@supabase/supabase-js';
import { isHomeProducerRecord } from '../../shared/organization-types.ts';
import {
  buildDayRange,
  readAnalyticsStore,
  toNepalDayStr,
  type ShareChannel,
} from './analytics.ts';
import { computeSocialImpactSummary, listAllSocialContributions } from './social-contributions.ts';

export type InsightsRangeDays = 7 | 30 | 90;

export function parseInsightsDays(raw: unknown): InsightsRangeDays {
  const n = Number(raw);
  if (n === 7) return 7;
  if (n === 90) return 90;
  return 30;
}

function pctDelta(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current > 0 ? 100 : 0;
  }
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function isExcludedOrderStatus(status: unknown): boolean {
  const s = String(status || '').toLowerCase();
  return s === 'cancelled' || s === 'refunded' || s === 'returned';
}

function roundMoney(v: number): number {
  return Number(v.toFixed(2));
}

function emptyChannels(): Record<ShareChannel, number> {
  return { facebook: 0, whatsapp: 0, viber: 0, copy: 0, qr: 0, direct: 0 };
}

export async function getSuperAdminInsights(sb: SupabaseClient, days: InsightsRangeDays) {
  const nowMs = Date.now();
  const currentDays = buildDayRange(days, nowMs);
  const currentDaySet = new Set(currentDays);
  const prevDays = buildDayRange(days, nowMs - days * 24 * 60 * 60 * 1000);
  const prevDaySet = new Set(prevDays);
  const periodStart = currentDays[0];
  const periodEnd = currentDays[currentDays.length - 1];

  const [
    analytics,
    coopsRes,
    productsRes,
    ordersRes,
    orderItemsRes,
    profilesRes,
    categoriesRes,
    quotesRes,
    bulkRes,
    negsRes,
    convsRes,
    socialItems,
  ] = await Promise.all([
    readAnalyticsStore(sb),
    sb
      .from('cooperatives')
      .select('id, slug, name_ne, name_en, cooperative_type, status, province, district, created_at, org_metadata_json')
      .is('deleted_at', null),
    sb
      .from('products')
      .select('id, cooperative_id, global_category_id, sku, name_ne, name_en, price_npr, status, stock_quantity, low_stock_threshold, created_at')
      .is('deleted_at', null),
    sb
      .from('orders')
      .select('id, cooperative_id, total_npr, status, payment_method, payment_status, delivery_district, is_guest, created_at'),
    sb
      .from('order_items')
      .select('order_id, cooperative_id, product_id, product_name_ne, product_name_en, sku, quantity, line_total_npr'),
    sb.from('profiles').select('id, role, is_active, created_at'),
    sb.from('global_categories').select('id, name_ne, name_en'),
    sb.from('quotations').select('id, status, created_at'),
    sb.from('bulk_orders').select('id, status, total_npr, created_at'),
    sb.from('negotiations').select('id, status, created_at'),
    sb.from('b2b_conversations').select('id'),
    listAllSocialContributions(sb),
  ]);

  const coops = (coopsRes.data || []) as Array<Record<string, unknown>>;
  const products = (productsRes.data || []) as Array<Record<string, unknown>>;
  const orders = (ordersRes.data || []) as Array<Record<string, unknown>>;
  const orderItems = (orderItemsRes.data || []) as Array<Record<string, unknown>>;
  const profiles = (profilesRes.data || []) as Array<Record<string, unknown>>;
  const categories = (categoriesRes.data || []) as Array<Record<string, unknown>>;
  const quotes = (quotesRes.data || []) as Array<Record<string, unknown>>;
  const bulkOrders = (bulkRes.data || []) as Array<Record<string, unknown>>;
  const negs = (negsRes.data || []) as Array<Record<string, unknown>>;
  const convs = (convsRes.data || []) as Array<Record<string, unknown>>;

  const coopById = new Map<string, Record<string, unknown>>();
  for (const c of coops) coopById.set(String(c.id), c);

  const productById = new Map<string, Record<string, unknown>>();
  for (const p of products) productById.set(String(p.id), p);

  const catById = new Map<string, { name_ne: string; name_en: string }>();
  for (const cat of categories) {
    catById.set(String(cat.id), {
      name_ne: String(cat.name_ne || ''),
      name_en: String(cat.name_en || ''),
    });
  }

  const orderById = new Map<string, Record<string, unknown>>();
  for (const o of orders) orderById.set(String(o.id), o);

  // Build daily series map
  const seriesMap = new Map<
    string,
    {
      day: string;
      orders: number;
      revenue: number;
      new_coops: number;
      new_products: number;
      page_views: number;
      store_views: number;
      product_views: number;
      social_views: number;
      share_clicks: number;
    }
  >();
  for (const d of currentDays) {
    const b = analytics.days[d];
    seriesMap.set(d, {
      day: d,
      orders: 0,
      revenue: 0,
      new_coops: 0,
      new_products: 0,
      page_views: Number(b?.totals.page_view || 0),
      store_views: Number(b?.totals.store_view || 0),
      product_views: Number(b?.totals.product_view || 0),
      social_views: Number(b?.totals.social_impact_view || 0),
      share_clicks: Number(b?.totals.share_click || 0),
    });
  }

  // Aggregate analytics across current & previous windows
  let pageViews = 0;
  let storeViews = 0;
  let productViews = 0;
  let socialViews = 0;
  let shareClicks = 0;
  let prevTotalViews = 0;
  const shareChannels = emptyChannels();
  const pageCountMap = new Map<string, number>();
  const coopViewsMap = new Map<string, { store_view: number; product_view: number; social_impact_view: number; share_click: number }>();
  const productViewsMap = new Map<string, { view: number; share: number }>();
  const socialViewsMap = new Map<string, { view: number; share: number }>();

  for (const d of currentDays) {
    const b = analytics.days[d];
    if (!b) continue;
    pageViews += Number(b.totals.page_view || 0);
    storeViews += Number(b.totals.store_view || 0);
    productViews += Number(b.totals.product_view || 0);
    socialViews += Number(b.totals.social_impact_view || 0);
    shareClicks += Number(b.totals.share_click || 0);

    for (const ch of Object.keys(shareChannels) as ShareChannel[]) {
      shareChannels[ch] += Number(b.channels[ch] || 0);
    }
    for (const [p, cnt] of Object.entries(b.pages || {})) {
      pageCountMap.set(p, (pageCountMap.get(p) || 0) + Number(cnt || 0));
    }
    for (const [cid, m] of Object.entries(b.coops || {})) {
      const prev = coopViewsMap.get(cid) || { store_view: 0, product_view: 0, social_impact_view: 0, share_click: 0 };
      prev.store_view += Number(m.store_view || 0);
      prev.product_view += Number(m.product_view || 0);
      prev.social_impact_view += Number(m.social_impact_view || 0);
      prev.share_click += Number(m.share_click || 0);
      coopViewsMap.set(cid, prev);
    }
    for (const [pid, m] of Object.entries(b.products || {})) {
      const prev = productViewsMap.get(pid) || { view: 0, share: 0 };
      prev.view += Number(m.view || 0);
      prev.share += Number(m.share || 0);
      productViewsMap.set(pid, prev);
    }
    for (const [sid, m] of Object.entries(b.social || {})) {
      const prev = socialViewsMap.get(sid) || { view: 0, share: 0 };
      prev.view += Number(m.view || 0);
      prev.share += Number(m.share || 0);
      socialViewsMap.set(sid, prev);
    }
  }

  for (const d of prevDays) {
    const b = analytics.days[d];
    if (!b) continue;
    prevTotalViews +=
      Number(b.totals.page_view || 0) +
      Number(b.totals.store_view || 0) +
      Number(b.totals.product_view || 0) +
      Number(b.totals.social_impact_view || 0);
  }

  const totalViews = pageViews + storeViews + productViews + socialViews;

  // Cooperatives stats
  let newCoops = 0;
  let prevNewCoops = 0;
  let approvedCoops = 0;
  let pendingCoops = 0;
  let selfDeclaredCoops = 0;
  const provinceMap = new Map<string, { name: string; coops: number; orders: number; revenue: number }>();
  const districtMap = new Map<string, { name: string; coops: number; orders: number; revenue: number }>();

  for (const c of coops) {
    const status = String(c.status || '').toLowerCase();
    if (status === 'approved') approvedCoops += 1;
    else if (status === 'pending') pendingCoops += 1;
    if (isHomeProducerRecord(c)) selfDeclaredCoops += 1;

    const cDay = toNepalDayStr(String(c.created_at || ''));
    if (currentDaySet.has(cDay)) {
      newCoops += 1;
      const s = seriesMap.get(cDay);
      if (s) s.new_coops += 1;
    } else if (prevDaySet.has(cDay)) {
      prevNewCoops += 1;
    }

    const prov = String(c.province || '').trim() || 'अन्य / अनिर्दिष्ट';
    const pRow = provinceMap.get(prov) || { name: prov, coops: 0, orders: 0, revenue: 0 };
    pRow.coops += 1;
    provinceMap.set(prov, pRow);

    const dist = String(c.district || '').trim() || 'अन्य / अनिर्दिष्ट';
    const dRow = districtMap.get(dist) || { name: dist, coops: 0, orders: 0, revenue: 0 };
    dRow.coops += 1;
    districtMap.set(dist, dRow);
  }

  // Products stats
  let newProducts = 0;
  let publishedProducts = 0;
  const categoryStats = new Map<string, { id: string; name_ne: string; name_en: string; products: number; units_sold: number; revenue: number }>();
  for (const p of products) {
    if (p.status === 'published') publishedProducts += 1;
    const pDay = toNepalDayStr(String(p.created_at || ''));
    if (currentDaySet.has(pDay)) {
      newProducts += 1;
      const s = seriesMap.get(pDay);
      if (s) s.new_products += 1;
    }
    const catId = String(p.global_category_id || 'uncategorized');
    const meta = catById.get(catId) || { name_ne: 'अन्य श्रेणी', name_en: 'Uncategorized' };
    const row = categoryStats.get(catId) || { id: catId, name_ne: meta.name_ne, name_en: meta.name_en, products: 0, units_sold: 0, revenue: 0 };
    if (p.status === 'published') row.products += 1;
    categoryStats.set(catId, row);
  }

  // Buyers stats
  let totalBuyers = 0;
  let newBuyers = 0;
  for (const prof of profiles) {
    if (String(prof.role || '') === 'buyer') {
      totalBuyers += 1;
      const uDay = toNepalDayStr(String(prof.created_at || ''));
      if (currentDaySet.has(uDay)) newBuyers += 1;
    }
  }

  // Orders stats
  let totalGmv = 0;
  let periodOrders = 0;
  let periodRevenue = 0;
  let prevPeriodOrders = 0;
  let prevPeriodRevenue = 0;
  let guestOrders = 0;
  const orderStatusMap = new Map<string, number>();
  const paymentMethodMap = new Map<string, { method: string; count: number; amount: number }>();
  const coopPerfMap = new Map<string, { orders: number; revenue: number }>();

  for (const o of orders) {
    const excluded = isExcludedOrderStatus(o.status);
    const amount = excluded ? 0 : Number(o.total_npr || 0);
    const oDay = toNepalDayStr(String(o.created_at || ''));
    const status = String(o.status || 'pending');
    const method = String(o.payment_method || 'cod');
    const cid = String(o.cooperative_id || '');

    totalGmv += amount;
    if (o.is_guest) guestOrders += 1;

    if (currentDaySet.has(oDay)) {
      periodOrders += 1;
      periodRevenue += amount;
      const s = seriesMap.get(oDay);
      if (s) {
        s.orders += 1;
        s.revenue = roundMoney(s.revenue + amount);
      }

      orderStatusMap.set(status, (orderStatusMap.get(status) || 0) + 1);
      const pm = paymentMethodMap.get(method) || { method, count: 0, amount: 0 };
      pm.count += 1;
      pm.amount = roundMoney(pm.amount + amount);
      paymentMethodMap.set(method, pm);

      if (cid) {
        const cp = coopPerfMap.get(cid) || { orders: 0, revenue: 0 };
        cp.orders += 1;
        cp.revenue = roundMoney(cp.revenue + amount);
        coopPerfMap.set(cid, cp);

        const c = coopById.get(cid);
        const prov = String(c?.province || '').trim() || 'अन्य / अनिर्दिष्ट';
        const pr = provinceMap.get(prov) || { name: prov, coops: 0, orders: 0, revenue: 0 };
        pr.orders += 1;
        pr.revenue = roundMoney(pr.revenue + amount);
        provinceMap.set(prov, pr);

        const dist = String(o.delivery_district || c?.district || '').trim() || 'अन्य / अनिर्दिष्ट';
        const dr = districtMap.get(dist) || { name: dist, coops: 0, orders: 0, revenue: 0 };
        dr.orders += 1;
        dr.revenue = roundMoney(dr.revenue + amount);
        districtMap.set(dist, dr);
      }
    } else if (prevDaySet.has(oDay)) {
      prevPeriodOrders += 1;
      prevPeriodRevenue += amount;
    }
  }

  // Order items for top products & category sales (within selected period)
  const productPerfMap = new Map<string, { sku: string; name_ne: string; name_en: string; coop_id: string; units: number; revenue: number }>();
  for (const oi of orderItems) {
    const parent = orderById.get(String(oi.order_id || ''));
    if (!parent) continue;
    const oDay = toNepalDayStr(String(parent.created_at || ''));
    if (!currentDaySet.has(oDay) || isExcludedOrderStatus(parent.status)) continue;

    const pid = String(oi.product_id || '');
    const qty = Number(oi.quantity || 0);
    const rev = Number(oi.line_total_npr || 0);
    const prev = productPerfMap.get(pid) || {
      sku: String(oi.sku || ''),
      name_ne: String(oi.product_name_ne || ''),
      name_en: String(oi.product_name_en || ''),
      coop_id: String(oi.cooperative_id || ''),
      units: 0,
      revenue: 0,
    };
    prev.units += qty;
    prev.revenue = roundMoney(prev.revenue + rev);
    productPerfMap.set(pid, prev);

    const pMeta = productById.get(pid);
    const catId = String(pMeta?.global_category_id || 'uncategorized');
    const cRow = categoryStats.get(catId);
    if (cRow) {
      cRow.units_sold += qty;
      cRow.revenue = roundMoney(cRow.revenue + rev);
    }
  }

  // Merge Top Cooperatives (orders/revenue + views)
  const coopIds = new Set<string>([...coopPerfMap.keys(), ...coopViewsMap.keys()]);
  const topCooperatives = Array.from(coopIds)
    .map((cid) => {
      const c = coopById.get(cid);
      if (!c) return null;
      const perf = coopPerfMap.get(cid) || { orders: 0, revenue: 0 };
      const views = coopViewsMap.get(cid) || { store_view: 0, product_view: 0, social_impact_view: 0, share_click: 0 };
      return {
        id: cid,
        slug: String(c.slug || ''),
        name_ne: String(c.name_ne || ''),
        name_en: String(c.name_en || ''),
        district: String(c.district || ''),
        status: String(c.status || ''),
        orders: perf.orders,
        revenue: perf.revenue,
        store_views: views.store_view,
        product_views: views.product_view,
        share_clicks: views.share_click,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => b.revenue - a.revenue || b.orders - a.orders || b.store_views + b.product_views - (a.store_views + a.product_views))
    .slice(0, 10);

  // Merge Top Products
  const prodIds = new Set<string>([...productPerfMap.keys(), ...productViewsMap.keys()]);
  const topProducts = Array.from(prodIds)
    .map((pid) => {
      const perf = productPerfMap.get(pid);
      const pMeta = productById.get(pid);
      const views = productViewsMap.get(pid) || { view: 0, share: 0 };
      const cid = perf?.coop_id || String(pMeta?.cooperative_id || '');
      const coop = coopById.get(cid);
      return {
        id: pid,
        sku: perf?.sku || String(pMeta?.sku || ''),
        name_ne: perf?.name_ne || String(pMeta?.name_ne || ''),
        name_en: perf?.name_en || String(pMeta?.name_en || ''),
        cooperative_name_ne: String(coop?.name_ne || ''),
        cooperative_name_en: String(coop?.name_en || ''),
        units_sold: perf?.units || 0,
        revenue: perf?.revenue || 0,
        views: views.view,
        shares: views.share,
      };
    })
    .filter((x) => x.name_ne || x.name_en)
    .sort((a, b) => b.revenue - a.revenue || b.views - a.views || b.units_sold - a.units_sold)
    .slice(0, 10);

  // Social impact summary
  const publishedSocial = socialItems.filter((s) => s.status === 'published');
  const socialSummary = computeSocialImpactSummary(publishedSocial);
  const topSocialPosts = publishedSocial
    .map((item) => {
      const shortCode = item.id.slice(0, 8).toLowerCase();
      const vFull = socialViewsMap.get(item.id.toLowerCase()) || { view: 0, share: 0 };
      const vShort = socialViewsMap.get(shortCode) || { view: 0, share: 0 };
      const coop = coopById.get(item.cooperative_id);
      return {
        id: item.id,
        title: item.title,
        category: item.category,
        district: item.district,
        cooperative_name_ne: String(coop?.name_ne || ''),
        cooperative_name_en: String(coop?.name_en || ''),
        views: vFull.view + vShort.view,
        shares: vFull.share + vShort.share,
        beneficiaries_count: Number(item.beneficiaries_count || 0),
      };
    })
    .sort((a, b) => b.views + b.shares - (a.views + a.shares) || b.beneficiaries_count - a.beneficiaries_count)
    .slice(0, 6);

  // B2B summary
  const bulkGrossNpr = bulkOrders
    .filter((b) => !['rejected', 'cancelled'].includes(String(b.status || '').toLowerCase()))
    .reduce((acc, b) => acc + Number(b.total_npr || 0), 0);

  const avgOrderValue = periodOrders > 0 ? roundMoney(periodRevenue / periodOrders) : 0;
  const viewToOrderRate =
    productViews > 0 ? Number(((periodOrders / productViews) * 100).toFixed(1)) : null;

  return {
    rangeDays: days,
    periodStart,
    periodEnd,
    trackingStartedAt: analytics.tracking_started_at,
    kpis: {
      revenue: roundMoney(periodRevenue),
      revenueDeltaPct: pctDelta(periodRevenue, prevPeriodRevenue),
      orders: periodOrders,
      ordersDeltaPct: pctDelta(periodOrders, prevPeriodOrders),
      avgOrderValue,
      newCoops,
      newCoopsDeltaPct: pctDelta(newCoops, prevNewCoops),
      newProducts,
      newBuyers,
      totalViews,
      viewsDeltaPct: prevTotalViews > 0 ? pctDelta(totalViews, prevTotalViews) : null,
      pageViews,
      storeViews,
      productViews,
      socialViews,
      shareClicks,
      viewToOrderRate,
    },
    totals: {
      coops: coops.length,
      approvedCoops,
      pendingCoops,
      selfDeclaredCoops,
      products: products.length,
      publishedProducts,
      orders: orders.length,
      guestOrders,
      gmvNpr: roundMoney(totalGmv),
      buyers: totalBuyers,
      socialActivities: socialSummary.total_activities,
      socialBeneficiaries: socialSummary.total_beneficiaries,
      socialAmountNpr: socialSummary.total_estimated_amount_npr,
    },
    b2b: {
      quotations: quotes.length,
      bulkOrders: bulkOrders.length,
      negotiations: negs.length,
      conversations: convs.length,
      bulkGrossNpr: roundMoney(bulkGrossNpr),
    },
    dailySeries: currentDays.map((d) => seriesMap.get(d)!),
    topCooperatives,
    topProducts,
    byProvince: Array.from(provinceMap.values()).sort((a, b) => b.revenue - a.revenue || b.coops - a.coops).slice(0, 8),
    byDistrict: Array.from(districtMap.values()).sort((a, b) => b.revenue - a.revenue || b.coops - a.coops).slice(0, 10),
    byCategory: Array.from(categoryStats.values()).sort((a, b) => b.revenue - a.revenue || b.products - a.products).slice(0, 10),
    orderStatusBreakdown: Array.from(orderStatusMap.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count),
    paymentMethodBreakdown: Array.from(paymentMethodMap.values()).sort((a, b) => b.amount - a.amount || b.count - a.count),
    shareChannels,
    topPages: Array.from(pageCountMap.entries())
      .map(([path, views]) => ({ path, views }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 10),
    topSocialPosts,
  };
}

export async function getCooperativeInsights(
  sb: SupabaseClient,
  coopId: string,
  days: InsightsRangeDays
) {
  const nowMs = Date.now();
  const currentDays = buildDayRange(days, nowMs);
  const currentDaySet = new Set(currentDays);
  const prevDays = buildDayRange(days, nowMs - days * 24 * 60 * 60 * 1000);
  const prevDaySet = new Set(prevDays);
  const periodStart = currentDays[0];
  const periodEnd = currentDays[currentDays.length - 1];

  const [
    analytics,
    storeRes,
    productsRes,
    productImagesRes,
    ordersRes,
    orderItemsRes,
    quotesRes,
    bulkRes,
    negsRes,
    socialItems,
  ] = await Promise.all([
    readAnalyticsStore(sb),
    sb
      .from('stores')
      .select('is_published, logo_url, banner_url, store_name_ne, store_name_en')
      .eq('cooperative_id', coopId)
      .maybeSingle(),
    sb
      .from('products')
      .select('id, sku, name_ne, name_en, description_ne, description_en, price_npr, discount_price_npr, status, stock_quantity, low_stock_threshold, created_at')
      .eq('cooperative_id', coopId)
      .is('deleted_at', null),
    sb
      .from('product_images')
      .select('product_id')
      .eq('cooperative_id', coopId),
    sb
      .from('orders')
      .select('id, customer_phone, customer_name, total_npr, status, payment_method, payment_status, delivery_district, created_at')
      .eq('cooperative_id', coopId),
    sb
      .from('order_items')
      .select('order_id, product_id, product_name_ne, product_name_en, sku, quantity, line_total_npr')
      .eq('cooperative_id', coopId),
    sb.from('quotations').select('id, status').eq('cooperative_id', coopId),
    sb.from('bulk_orders').select('id, status, total_npr').eq('cooperative_id', coopId),
    sb.from('negotiations').select('id, status').eq('cooperative_id', coopId),
    listAllSocialContributions(sb),
  ]);

  const store = storeRes.data as Record<string, unknown> | null;
  const products = (productsRes.data || []) as Array<Record<string, unknown>>;
  const orders = (ordersRes.data || []) as Array<Record<string, unknown>>;
  const orderItems = (orderItemsRes.data || []) as Array<Record<string, unknown>>;
  const quotes = (quotesRes.data || []) as Array<Record<string, unknown>>;
  const bulkOrders = (bulkRes.data || []) as Array<Record<string, unknown>>;
  const negs = (negsRes.data || []) as Array<Record<string, unknown>>;
  const mySocial = socialItems.filter((s) => s.cooperative_id === coopId);
  const mySocialPublished = mySocial.filter((s) => s.status === 'published');

  const hasImageSet = new Set<string>();
  for (const img of (productImagesRes.data || []) as Array<{ product_id: string }>) {
    if (img.product_id) hasImageSet.add(String(img.product_id));
  }

  const orderById = new Map<string, Record<string, unknown>>();
  for (const o of orders) orderById.set(String(o.id), o);

  // Daily series
  const seriesMap = new Map<
    string,
    {
      day: string;
      revenue: number;
      orders: number;
      store_views: number;
      product_views: number;
      social_views: number;
      share_clicks: number;
    }
  >();

  let storeViews = 0;
  let productViews = 0;
  let socialViews = 0;
  let shareClicks = 0;
  let prevTotalViews = 0;
  const productViewsMap = new Map<string, { view: number; share: number }>();
  const socialViewsMap = new Map<string, { view: number; share: number }>();
  const shareChannels = emptyChannels();

  const myProductIdSet = new Set(products.map((p) => String(p.id).toLowerCase()));
  const mySocialKeySet = new Set<string>();
  for (const s of mySocial) {
    mySocialKeySet.add(s.id.toLowerCase());
    mySocialKeySet.add(s.id.slice(0, 8).toLowerCase());
  }

  for (const d of currentDays) {
    const b = analytics.days[d];
    const cm = b?.coops[coopId.toLowerCase()];
    const sv = Number(cm?.store_view || 0);
    const pv = Number(cm?.product_view || 0);
    const socv = Number(cm?.social_impact_view || 0);
    const sc = Number(cm?.share_click || 0);

    storeViews += sv;
    productViews += pv;
    socialViews += socv;
    shareClicks += sc;

    seriesMap.set(d, {
      day: d,
      revenue: 0,
      orders: 0,
      store_views: sv,
      product_views: pv,
      social_views: socv,
      share_clicks: sc,
    });

    if (b) {
      for (const [pid, m] of Object.entries(b.products || {})) {
        if (!myProductIdSet.has(pid.toLowerCase())) continue;
        const prev = productViewsMap.get(pid.toLowerCase()) || { view: 0, share: 0 };
        prev.view += Number(m.view || 0);
        prev.share += Number(m.share || 0);
        productViewsMap.set(pid.toLowerCase(), prev);
      }
      for (const [sid, m] of Object.entries(b.social || {})) {
        if (!mySocialKeySet.has(sid.toLowerCase())) continue;
        const prev = socialViewsMap.get(sid.toLowerCase()) || { view: 0, share: 0 };
        prev.view += Number(m.view || 0);
        prev.share += Number(m.share || 0);
        socialViewsMap.set(sid.toLowerCase(), prev);
      }
      // Approximate seller share channels only if this coop had shares that day
      if (sc > 0) {
        const dayChannelTotal = Object.values(b.channels || {}).reduce((acc, v) => acc + Number(v || 0), 0);
        if (dayChannelTotal > 0 && dayChannelTotal === sc) {
          for (const ch of Object.keys(shareChannels) as ShareChannel[]) {
            shareChannels[ch] += Number(b.channels[ch] || 0);
          }
        } else {
          shareChannels.direct += sc;
        }
      }
    }
  }

  for (const d of prevDays) {
    const cm = analytics.days[d]?.coops[coopId.toLowerCase()];
    if (!cm) continue;
    prevTotalViews += Number(cm.store_view || 0) + Number(cm.product_view || 0) + Number(cm.social_impact_view || 0);
  }

  // Orders & customers
  let periodOrders = 0;
  let periodRevenue = 0;
  let prevPeriodOrders = 0;
  let prevPeriodRevenue = 0;
  let pendingOrders = 0;
  const orderStatusMap = new Map<string, number>();
  const paymentMethodMap = new Map<string, { method: string; count: number; amount: number }>();
  const customerOrderCounts = new Map<string, number>();
  const allTimeRevenue = orders
    .filter((o) => !isExcludedOrderStatus(o.status))
    .reduce((acc, o) => acc + Number(o.total_npr || 0), 0);

  for (const o of orders) {
    const excluded = isExcludedOrderStatus(o.status);
    const amount = excluded ? 0 : Number(o.total_npr || 0);
    const oDay = toNepalDayStr(String(o.created_at || ''));
    const status = String(o.status || 'pending');
    const method = String(o.payment_method || 'cod');
    const phoneKey = String(o.customer_phone || o.customer_name || '').trim().toLowerCase();

    if (status === 'pending') pendingOrders += 1;
    if (phoneKey) {
      customerOrderCounts.set(phoneKey, (customerOrderCounts.get(phoneKey) || 0) + 1);
    }

    if (currentDaySet.has(oDay)) {
      periodOrders += 1;
      periodRevenue += amount;
      const s = seriesMap.get(oDay);
      if (s) {
        s.orders += 1;
        s.revenue = roundMoney(s.revenue + amount);
      }
      orderStatusMap.set(status, (orderStatusMap.get(status) || 0) + 1);
      const pm = paymentMethodMap.get(method) || { method, count: 0, amount: 0 };
      pm.count += 1;
      pm.amount = roundMoney(pm.amount + amount);
      paymentMethodMap.set(method, pm);
    } else if (prevDaySet.has(oDay)) {
      prevPeriodOrders += 1;
      prevPeriodRevenue += amount;
    }
  }

  const uniqueCustomers = customerOrderCounts.size;
  const repeatCustomers = Array.from(customerOrderCounts.values()).filter((cnt) => cnt >= 2).length;

  // Order items per product in period
  const productSalesMap = new Map<string, { units: number; revenue: number }>();
  for (const oi of orderItems) {
    const parent = orderById.get(String(oi.order_id || ''));
    if (!parent) continue;
    const oDay = toNepalDayStr(String(parent.created_at || ''));
    if (!currentDaySet.has(oDay) || isExcludedOrderStatus(parent.status)) continue;
    const pid = String(oi.product_id || '').toLowerCase();
    const prev = productSalesMap.get(pid) || { units: 0, revenue: 0 };
    prev.units += Number(oi.quantity || 0);
    prev.revenue = roundMoney(prev.revenue + Number(oi.line_total_npr || 0));
    productSalesMap.set(pid, prev);
  }

  // Product performance + catalog health
  let publishedCount = 0;
  let draftCount = 0;
  let outOfStockCount = 0;
  let lowStockCount = 0;
  let missingImageCount = 0;
  let missingDescriptionCount = 0;

  const productPerf = products.map((p) => {
    const pid = String(p.id);
    const pidLower = pid.toLowerCase();
    const stock = Number(p.stock_quantity || 0);
    const threshold = Number(p.low_stock_threshold || 5);
    const status = String(p.status || 'draft');
    const hasImage = hasImageSet.has(pid);
    const hasDesc = Boolean(String(p.description_ne || p.description_en || '').trim().length >= 20);
    const sales = productSalesMap.get(pidLower) || { units: 0, revenue: 0 };
    const views = productViewsMap.get(pidLower) || { view: 0, share: 0 };

    if (status === 'published') publishedCount += 1;
    if (status === 'draft') draftCount += 1;
    if (status === 'published' && stock <= 0) outOfStockCount += 1;
    else if (status === 'published' && stock <= threshold) lowStockCount += 1;
    if (status === 'published' && !hasImage) missingImageCount += 1;
    if (status === 'published' && !hasDesc) missingDescriptionCount += 1;

    return {
      id: pid,
      sku: String(p.sku || ''),
      name_ne: String(p.name_ne || ''),
      name_en: String(p.name_en || ''),
      status,
      price_npr: Number(p.discount_price_npr || p.price_npr || 0),
      stock_quantity: stock,
      low_stock_threshold: threshold,
      has_image: hasImage,
      has_description: hasDesc,
      views: views.view,
      shares: views.share,
      units_sold: sales.units,
      revenue: sales.revenue,
      conversion_rate: views.view > 0 ? Number(((sales.units / views.view) * 100).toFixed(1)) : null,
    };
  });

  productPerf.sort((a, b) => b.revenue - a.revenue || b.views - a.views || b.units_sold - a.units_sold);

  // Social impact reach
  const socialSummary = computeSocialImpactSummary(mySocialPublished);
  const socialItemsPerf = mySocialPublished
    .map((s) => {
      const vFull = socialViewsMap.get(s.id.toLowerCase()) || { view: 0, share: 0 };
      const vShort = socialViewsMap.get(s.id.slice(0, 8).toLowerCase()) || { view: 0, share: 0 };
      return {
        id: s.id,
        title: s.title,
        views: vFull.view + vShort.view,
        shares: vFull.share + vShort.share,
        beneficiaries_count: Number(s.beneficiaries_count || 0),
      };
    })
    .sort((a, b) => b.views + b.shares - (a.views + a.shares));

  // Actionable real-data recommendations
  const recommendations: Array<{
    id: string;
    priority: 'high' | 'medium' | 'low';
    title_ne: string;
    title_en: string;
    detail_ne: string;
    detail_en: string;
    action_tab: 'orders' | 'inventory' | 'products' | 'social_impact' | 'store_builder' | 'share';
    action_label_ne: string;
    action_label_en: string;
  }> = [];

  if (pendingOrders > 0) {
    recommendations.push({
      id: 'pending_orders',
      priority: 'high',
      title_ne: `${pendingOrders} वटा अर्डर स्वीकृतिको पर्खाइमा छन्`,
      title_en: `${pendingOrders} order(s) awaiting confirmation`,
      detail_ne: 'छिटो अर्डर स्वीकार गर्दा ग्राहकको विश्वास र दोहोरो खरिद दर बढ्छ।',
      detail_en: 'Confirming orders quickly improves buyer trust and repeat purchases.',
      action_tab: 'orders',
      action_label_ne: 'अर्डर हेर्नुहोस्',
      action_label_en: 'Review Orders',
    });
  }
  if (outOfStockCount > 0 || lowStockCount > 0) {
    recommendations.push({
      id: 'stock_alert',
      priority: outOfStockCount > 0 ? 'high' : 'medium',
      title_ne: `मौज्दात चेतावनी: ${outOfStockCount} सकिएको, ${lowStockCount} कम मौज्दात`,
      title_en: `Stock Alert: ${outOfStockCount} out of stock, ${lowStockCount} low`,
      detail_ne: 'बिक्री नरोकियोस् भनेर कम भएका उत्पादनको मौज्दात तुरुन्तै अद्यावधिक गर्नुहोस्।',
      detail_en: 'Restock low or depleted items to avoid losing incoming sales.',
      action_tab: 'inventory',
      action_label_ne: 'मौज्दात थप्नुहोस्',
      action_label_en: 'Manage Inventory',
    });
  }
  const viewedNoOrders = productPerf.filter((p) => p.status === 'published' && p.views >= 3 && p.units_sold === 0);
  if (viewedNoOrders.length > 0) {
    recommendations.push({
      id: 'views_no_orders',
      priority: 'medium',
      title_ne: `${viewedNoOrders.length} वटा उत्पादन हेरिएको छ तर अर्डर आएको छैन`,
      title_en: `${viewedNoOrders.length} product(s) got views without orders`,
      detail_ne: 'यस्ता उत्पादनको फोटो, मूल्य, वा विवरण अझ आकर्षक बनाउने विचार गर्नुहोस्।',
      detail_en: 'Consider refining photos, pricing, or descriptions on these items.',
      action_tab: 'products',
      action_label_ne: 'उत्पादन सुधार गर्नुहोस्',
      action_label_en: 'Edit Products',
    });
  }
  if (missingImageCount > 0 || missingDescriptionCount > 0) {
    recommendations.push({
      id: 'catalog_completeness',
      priority: 'medium',
      title_ne: `उत्पादन विवरण अधुरो छ (${missingImageCount} फोटोविहीन, ${missingDescriptionCount} छोटो विवरण)`,
      title_en: `Incomplete listings (${missingImageCount} missing image, ${missingDescriptionCount} short desc)`,
      detail_ne: 'स्पष्ट फोटो र विस्तृत विवरण भएका उत्पादनहरूमा ग्राहकको रुचि धेरै हुन्छ।',
      detail_en: 'Listings with clear photos and full descriptions convert significantly better.',
      action_tab: 'products',
      action_label_ne: 'फोटो र विवरण थप्नुहोस्',
      action_label_en: 'Update Listings',
    });
  }
  if (draftCount > 0) {
    recommendations.push({
      id: 'draft_products',
      priority: 'low',
      title_ne: `${draftCount} वटा उत्पादन ड्राफ्ट अवस्थामा छन्`,
      title_en: `${draftCount} draft product(s) ready to publish`,
      detail_ne: 'तयार उत्पादन प्रकाशित गरी बजारमा देखाउनुहोस्।',
      detail_en: 'Publish finished products so shoppers can discover and order them.',
      action_tab: 'products',
      action_label_ne: 'प्रकाशित गर्नुहोस्',
      action_label_en: 'Open Products',
    });
  }
  if (mySocialPublished.length === 0) {
    recommendations.push({
      id: 'social_trust',
      priority: 'low',
      title_ne: 'सामाजिक योगदान अभिलेख थप्नुहोस्',
      title_en: 'Add a community social impact activity',
      detail_ne: 'रक्तदान, स्वास्थ्य शिविर वा तालिम जस्ता कार्य साझा गर्दा संस्थाको विश्वसनीयता बढ्छ।',
      detail_en: 'Sharing community programs strengthens buyer confidence in your cooperative.',
      action_tab: 'social_impact',
      action_label_ne: 'योगदान थप्नुहोस्',
      action_label_en: 'Add Impact Post',
    });
  }
  if (Boolean(store?.is_published) && shareClicks === 0) {
    recommendations.push({
      id: 'share_store',
      priority: 'low',
      title_ne: 'पसलको QR वा लिङ्क फेसबुक/व्हाट्सएपमा सेयर गर्नुहोस्',
      title_en: 'Share your storefront QR/link on social media',
      detail_ne: 'नयाँ ग्राहक ल्याउन पसलको डिजिटल कार्ड र लिङ्क नियमित सेयर गर्नुहोस्।',
      detail_en: 'Share your shop link and QR card regularly to bring more visitors.',
      action_tab: 'share',
      action_label_ne: 'QR र सेयर कार्ड खोल्नुहोस्',
      action_label_en: 'Open Share & QR',
    });
  }

  const bulkGrossNpr = bulkOrders
    .filter((b) => !['rejected', 'cancelled'].includes(String(b.status || '').toLowerCase()))
    .reduce((acc, b) => acc + Number(b.total_npr || 0), 0);

  const totalViews = storeViews + productViews + socialViews;
  const avgOrderValue = periodOrders > 0 ? roundMoney(periodRevenue / periodOrders) : 0;
  const conversionRate =
    storeViews + productViews > 0
      ? Number(((periodOrders / (storeViews + productViews)) * 100).toFixed(1))
      : null;

  return {
    rangeDays: days,
    periodStart,
    periodEnd,
    trackingStartedAt: analytics.tracking_started_at,
    kpis: {
      storeViews,
      productViews,
      socialViews,
      totalViews,
      viewsDeltaPct: prevTotalViews > 0 ? pctDelta(totalViews, prevTotalViews) : null,
      shareClicks,
      orders: periodOrders,
      ordersDeltaPct: pctDelta(periodOrders, prevPeriodOrders),
      revenue: roundMoney(periodRevenue),
      revenueDeltaPct: pctDelta(periodRevenue, prevPeriodRevenue),
      allTimeRevenue: roundMoney(allTimeRevenue),
      allTimeOrders: orders.length,
      avgOrderValue,
      conversionRate,
      uniqueCustomers,
      repeatCustomers,
      pendingOrders,
    },
    dailySeries: currentDays.map((d) => seriesMap.get(d)!),
    topProducts: productPerf.slice(0, 15),
    orderStatusBreakdown: Array.from(orderStatusMap.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count),
    paymentMethodBreakdown: Array.from(paymentMethodMap.values()).sort((a, b) => b.amount - a.amount || b.count - a.count),
    shareChannels,
    inventoryHealth: {
      total: products.length,
      published: publishedCount,
      draft: draftCount,
      outOfStock: outOfStockCount,
      lowStock: lowStockCount,
      missingImage: missingImageCount,
      missingDescription: missingDescriptionCount,
    },
    socialImpact: {
      totalActivities: mySocial.length,
      publishedActivities: mySocialPublished.length,
      totalBeneficiaries: socialSummary.total_beneficiaries,
      totalViews: socialViews,
      totalShares: socialItemsPerf.reduce((acc, s) => acc + s.shares, 0),
      items: socialItemsPerf.slice(0, 5),
    },
    b2b: {
      quotations: quotes.length,
      bulkOrders: bulkOrders.length,
      negotiations: negs.length,
      bulkGrossNpr: roundMoney(bulkGrossNpr),
    },
    recommendations,
  };
}
