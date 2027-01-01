import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Download,
  Eye,
  HeartHandshake,
  Lightbulb,
  Loader2,
  Package,
  RefreshCw,
  Share2,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react';
import { adStringToBsString, formatDateBS, formatNPR, toNepaliDigits } from '../../lib/bs-date';
import { apiFetch } from '../../lib/utils';
import type { Lang } from '../../lib/i18n';
import { Button } from '../ui/button';

type RangeDays = 7 | 30 | 90;
type ChartMode = 'sales' | 'views';

interface SellerRecommendation {
  id: string;
  priority: 'high' | 'medium' | 'low';
  title_ne: string;
  title_en: string;
  detail_ne: string;
  detail_en: string;
  action_tab: 'orders' | 'inventory' | 'products' | 'social_impact' | 'store_builder' | 'share';
  action_label_ne: string;
  action_label_en: string;
}

export interface SellerInsightsResponse {
  rangeDays: RangeDays;
  periodStart: string;
  periodEnd: string;
  trackingStartedAt: string;
  kpis: {
    storeViews: number;
    productViews: number;
    socialViews: number;
    totalViews: number;
    viewsDeltaPct: number | null;
    shareClicks: number;
    orders: number;
    ordersDeltaPct: number | null;
    revenue: number;
    revenueDeltaPct: number | null;
    allTimeRevenue: number;
    allTimeOrders: number;
    avgOrderValue: number;
    conversionRate: number | null;
    uniqueCustomers: number;
    repeatCustomers: number;
    pendingOrders: number;
  };
  dailySeries: Array<{
    day: string;
    revenue: number;
    orders: number;
    store_views: number;
    product_views: number;
    social_views: number;
    share_clicks: number;
  }>;
  topProducts: Array<{
    id: string;
    sku: string;
    name_ne: string;
    name_en: string;
    status: string;
    price_npr: number;
    stock_quantity: number;
    low_stock_threshold: number;
    has_image: boolean;
    has_description: boolean;
    views: number;
    shares: number;
    units_sold: number;
    revenue: number;
    conversion_rate: number | null;
  }>;
  orderStatusBreakdown: Array<{ status: string; count: number }>;
  paymentMethodBreakdown: Array<{ method: string; count: number; amount: number }>;
  shareChannels: Record<string, number>;
  inventoryHealth: {
    total: number;
    published: number;
    draft: number;
    outOfStock: number;
    lowStock: number;
    missingImage: number;
    missingDescription: number;
  };
  socialImpact: {
    totalActivities: number;
    publishedActivities: number;
    totalBeneficiaries: number;
    totalViews: number;
    totalShares: number;
    items: Array<{ id: string; title: string; views: number; shares: number; beneficiaries_count: number }>;
  };
  b2b: {
    quotations: number;
    bulkOrders: number;
    negotiations: number;
    bulkGrossNpr: number;
  };
  recommendations: SellerRecommendation[];
}

const ORDER_STATUS_LABEL: Record<string, { ne: string; en: string; color: string }> = {
  pending: { ne: 'प्रतीक्षारत', en: 'Pending', color: '#DDA638' },
  confirmed: { ne: 'स्वीकृत', en: 'Confirmed', color: '#1D4E89' },
  processing: { ne: 'तयार हुँदै', en: 'Processing', color: '#6366F1' },
  ready_for_dispatch: { ne: 'पठाउन तयार', en: 'Ready', color: '#0284C7' },
  shipped: { ne: 'पठाइयो', en: 'Shipped', color: '#0EA5E9' },
  delivered: { ne: 'पुर्‍याइयो', en: 'Delivered', color: '#0F6B46' },
  cancelled: { ne: 'रद्द', en: 'Cancelled', color: '#DC2626' },
  returned: { ne: 'फिर्ता', en: 'Returned', color: '#9A3412' },
  refunded: { ne: 'रकम फिर्ता', en: 'Refunded', color: '#64748B' },
};

const PAYMENT_LABEL: Record<string, { ne: string; en: string }> = {
  cod: { ne: 'डेलिभरीमा नगद (COD)', en: 'Cash on Delivery' },
  qr_manual: { ne: 'QR भुक्तानी', en: 'QR Payment' },
  bank_transfer: { ne: 'बैंक ट्रान्सफर', en: 'Bank Transfer' },
  fonepay: { ne: 'Fonepay', en: 'Fonepay' },
  nepalpay_qr: { ne: 'NepalPay QR', en: 'NepalPay QR' },
  connectips: { ne: 'ConnectIPS', en: 'ConnectIPS' },
};

const CHART_COLORS = ['#0F6B46', '#1D4E89', '#DDA638', '#91B85A', '#0C2E22', '#64748B'];

function fmtNum(n: number, lang: Lang): string {
  const s = Math.round(Number(n || 0)).toLocaleString('en-IN');
  return lang === 'ne' ? toNepaliDigits(s) : s;
}

function compactNum(v: number, lang: Lang): string {
  const num = Number(v || 0);
  if (num >= 100000) {
    const l = (num / 100000).toFixed(num % 100000 === 0 ? 0 : 1);
    return lang === 'ne' ? `${toNepaliDigits(l)}L` : `${l}L`;
  }
  if (num >= 1000) {
    const k = (num / 1000).toFixed(num % 1000 === 0 ? 0 : 1);
    return lang === 'ne' ? `${toNepaliDigits(k)}k` : `${k}k`;
  }
  return lang === 'ne' ? toNepaliDigits(Math.round(num)) : String(Math.round(num));
}

function DeltaBadge({ pct, lang }: { pct: number | null; lang: Lang }) {
  if (pct === null || pct === undefined) return null;
  const positive = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded tabular-nums ${
        positive ? 'bg-[#ECFDF5] text-[#065F46]' : 'bg-[#FEF2F2] text-[#991B1B]'
      }`}
    >
      {positive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {lang === 'ne' ? `${toNepaliDigits(Math.abs(pct))}%` : `${Math.abs(pct)}%`}
    </span>
  );
}

export function SellerInsightsPanel({
  lang,
  onNavigateTab,
  onOpenShare,
}: {
  lang: Lang;
  onNavigateTab?: (tab: 'orders' | 'inventory' | 'products' | 'social_impact' | 'store_builder') => void;
  onOpenShare?: () => void;
}) {
  const [days, setDays] = useState<RangeDays>(30);
  const [chartMode, setChartMode] = useState<ChartMode>('sales');
  const [data, setData] = useState<SellerInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadInsights = useCallback(async (selectedDays: RangeDays) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<SellerInsightsResponse>(`/api/coop-dashboard/insights?days=${selectedDays}`);
      if (res.ok) setData(res.data);
      else setError(res.error || (lang === 'ne' ? 'इनसाइट्स लोड गर्न सकिएन।' : 'Failed to load seller insights.'));
    } finally {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    loadInsights(days);
  }, [days, loadInsights]);

  const chartSeries = useMemo(() => {
    if (!data) return [];
    return data.dailySeries.map((d) => {
      const bsIso = adStringToBsString(d.day, false);
      const axis = bsIso ? bsIso.slice(5) : d.day.slice(5);
      return {
        ...d,
        axisLabel: lang === 'ne' ? toNepaliDigits(axis) : axis,
        fullDate: formatDateBS(d.day, lang),
      };
    });
  }, [data, lang]);

  const healthBars = useMemo(() => {
    if (!data) return [];
    const h = data.inventoryHealth;
    const denom = Math.max(1, h.published);
    const inStockHealthy = Math.max(0, h.published - h.outOfStock - h.lowStock);
    const withImage = Math.max(0, h.published - h.missingImage);
    const withDesc = Math.max(0, h.published - h.missingDescription);
    return [
      {
        label: lang === 'ne' ? 'पर्याप्त मौज्दात भएका उत्पादन' : 'Healthy Stock',
        count: `${fmtNum(inStockHealthy, lang)}/${fmtNum(h.published, lang)}`,
        pct: h.published > 0 ? Math.round((inStockHealthy / denom) * 100) : 0,
        color: '#0F6B46',
      },
      {
        label: lang === 'ne' ? 'फोटो राखिएका उत्पादन' : 'With Photos',
        count: `${fmtNum(withImage, lang)}/${fmtNum(h.published, lang)}`,
        pct: h.published > 0 ? Math.round((withImage / denom) * 100) : 0,
        color: '#1D4E89',
      },
      {
        label: lang === 'ne' ? 'पूरा विवरण भएका उत्पादन' : 'Complete Descriptions',
        count: `${fmtNum(withDesc, lang)}/${fmtNum(h.published, lang)}`,
        pct: h.published > 0 ? Math.round((withDesc / denom) * 100) : 0,
        color: '#DDA638',
      },
    ];
  }, [data, lang]);

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-[#4B5563]">
        <Loader2 className="w-4 h-4 animate-spin text-[#0F6B46]" />
        {lang === 'ne' ? 'तपाईंको पसलको प्रदर्शन लोड हुँदैछ...' : 'Loading shop performance insights...'}
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 text-sm text-[#991B1B] space-y-3">
        <p>{error}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => loadInsights(days)}>
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
          {lang === 'ne' ? 'फेरि प्रयास गर्नुहोस्' : 'Retry'}
        </Button>
      </div>
    );
  }

  if (!data) return null;

  const repeatPct =
    data.kpis.uniqueCustomers > 0
      ? Math.round((data.kpis.repeatCustomers / data.kpis.uniqueCustomers) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#0C2E22] text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DDA638]">
            <BarChart3 className="w-3.5 h-3.5" />
            {lang === 'ne' ? 'पसल प्रदर्शन र विश्लेषण' : 'Shop Performance & Analytics'}
          </div>
          <h2 className="text-xl font-bold text-white">
            {lang === 'ne' ? 'इनसाइट्स तथा बिक्री प्रतिवेदन' : 'Insights & Sales Reports'}
          </h2>
          <p className="text-xs text-white/80">
            {formatDateBS(data.periodStart, lang)} — {formatDateBS(data.periodEnd, lang)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-white/10 border border-white/15 rounded-lg p-1 gap-1">
            {([7, 30, 90] as RangeDays[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  days === d ? 'bg-[#DDA638] text-[#0C2E22]' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                {lang === 'ne' ? `${toNepaliDigits(d)} दिन` : `${d}d`}
              </button>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => loadInsights(days)}
            disabled={loading}
            className="bg-white/10 border-white/25 text-white hover:bg-white/20 hover:text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <a
            href="/api/coop-dashboard/reports/export.csv"
            className="h-8 px-3.5 rounded-lg bg-white text-[#0C2E22] hover:bg-[#F3F4F6] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {lang === 'ne' ? 'CSV डाउनलोड' : 'Export CSV'}
          </a>
        </div>
      </div>

      {/* Fresh tracking note */}
      {data.kpis.totalViews === 0 && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 text-xs text-[#92400E] flex items-start gap-2.5">
          <Eye className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
          <p>
            {lang === 'ne'
              ? `लाइभ पसल/उत्पादन भ्यु ट्र्याकिङ (${formatDateBS(data.trackingStartedAt, lang)} बाट) सक्रिय भएको छ। पुराना अर्डर र बिक्री तथ्याङ्क तुरुन्तै तल देखाइएको छ; ग्राहकले तपाईंको पसल र उत्पादन हेर्दै जाँदा भ्यु संख्या स्वतः बढ्नेछ।`
              : `Live view tracking started on ${data.trackingStartedAt}. Historical orders and sales appear immediately below; views will grow as shoppers visit your store and products.`}
          </p>
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#4B5563]">
            <span className="font-medium">{lang === 'ne' ? `बिक्री (${toNepaliDigits(days)} दिन)` : `Revenue (${days}d)`}</span>
            <TrendingUp className="w-4 h-4 text-[#0F6B46]" />
          </div>
          <p className="text-xl font-bold text-[#18181B] tabular-nums">{formatNPR(data.kpis.revenue, lang)}</p>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#4B5563]">
            <span className="tabular-nums">
              {lang === 'ne' ? `जम्मा: ${formatNPR(data.kpis.allTimeRevenue, lang)}` : `All-time: ${formatNPR(data.kpis.allTimeRevenue, lang)}`}
            </span>
            <DeltaBadge pct={data.kpis.revenueDeltaPct} lang={lang} />
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#4B5563]">
            <span className="font-medium">{lang === 'ne' ? `अर्डर (${toNepaliDigits(days)} दिन)` : `Orders (${days}d)`}</span>
            <ShoppingBag className="w-4 h-4 text-[#1D4E89]" />
          </div>
          <p className="text-2xl font-bold text-[#18181B] tabular-nums">{fmtNum(data.kpis.orders, lang)}</p>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#4B5563]">
            <span className="tabular-nums">
              {lang === 'ne' ? `औसत: ${formatNPR(data.kpis.avgOrderValue, lang)}` : `Avg: ${formatNPR(data.kpis.avgOrderValue, lang)}`}
            </span>
            <DeltaBadge pct={data.kpis.ordersDeltaPct} lang={lang} />
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#4B5563]">
            <span className="font-medium">{lang === 'ne' ? 'पसल र उत्पादन भ्यु' : 'Store & Product Views'}</span>
            <Eye className="w-4 h-4 text-[#0F6B46]" />
          </div>
          <p className="text-2xl font-bold text-[#18181B] tabular-nums">
            {fmtNum(data.kpis.storeViews + data.kpis.productViews, lang)}
          </p>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#4B5563]">
            <span className="tabular-nums">
              {lang === 'ne'
                ? `पसल ${fmtNum(data.kpis.storeViews, lang)} · उत्पादन ${fmtNum(data.kpis.productViews, lang)}`
                : `Store ${fmtNum(data.kpis.storeViews, lang)} · Item ${fmtNum(data.kpis.productViews, lang)}`}
            </span>
            <DeltaBadge pct={data.kpis.viewsDeltaPct} lang={lang} />
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#4B5563]">
            <span className="font-medium">{lang === 'ne' ? 'ग्राहक र रूपान्तरण' : 'Buyers & Conversion'}</span>
            <Users className="w-4 h-4 text-[#DDA638]" />
          </div>
          <p className="text-2xl font-bold text-[#18181B] tabular-nums">{fmtNum(data.kpis.uniqueCustomers, lang)}</p>
          <div className="text-[11px] text-[#4B5563] tabular-nums">
            {data.kpis.conversionRate !== null
              ? lang === 'ne'
                ? `कन्भर्सन: ${toNepaliDigits(data.kpis.conversionRate)}% · दोहोरो: ${toNepaliDigits(repeatPct)}%`
                : `Conv: ${data.kpis.conversionRate}% · Repeat: ${repeatPct}%`
              : lang === 'ne'
              ? `दोहोरो ग्राहक: ${fmtNum(data.kpis.repeatCustomers, lang)} (${toNepaliDigits(repeatPct)}%)`
              : `Repeat buyers: ${fmtNum(data.kpis.repeatCustomers, lang)} (${repeatPct}%)`}
          </div>
        </div>
      </div>

      {/* Actionable Recommendations */}
      {data.recommendations.length > 0 && (
        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-[#DDA638]" />
            <h3 className="text-sm font-bold text-[#18181B]">
              {lang === 'ne' ? 'बिक्री र पहुँच बढाउन सुझावहरू' : 'Actionable Growth Suggestions'}
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.recommendations.slice(0, 4).map((rec) => {
              const badgeCls =
                rec.priority === 'high'
                  ? 'border-[#FECACA] bg-[#FEF2F2]'
                  : rec.priority === 'medium'
                  ? 'border-[#FDE68A] bg-[#FFFBEB]'
                  : 'border-[#E5E7EB] bg-[#F9FAFB]';
              return (
                <div key={rec.id} className={`border rounded-xl p-3.5 flex flex-col justify-between gap-2.5 ${badgeCls}`}>
                  <div className="space-y-1">
                    <div className="flex items-start gap-2">
                      {rec.priority === 'high' ? (
                        <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#0F6B46] shrink-0 mt-0.5" />
                      )}
                      <p className="text-xs font-bold text-[#18181B]">{lang === 'ne' ? rec.title_ne : rec.title_en}</p>
                    </div>
                    <p className="text-xs text-[#374151] pl-6">{lang === 'ne' ? rec.detail_ne : rec.detail_en}</p>
                  </div>
                  <div className="pl-6">
                    <button
                      type="button"
                      onClick={() => {
                        if (rec.action_tab === 'share') {
                          onOpenShare?.();
                        } else {
                          onNavigateTab?.(rec.action_tab);
                        }
                      }}
                      className="text-xs font-semibold text-[#0F6B46] hover:underline cursor-pointer"
                    >
                      {lang === 'ne' ? rec.action_label_ne : rec.action_label_en} →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Trend Chart */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#18181B]">
              {chartMode === 'sales'
                ? lang === 'ne'
                  ? 'दैनिक बिक्री र अर्डर ग्राफ'
                  : 'Daily Sales & Orders Trend'
                : lang === 'ne'
                ? 'दैनिक भ्यु र सेयर ग्राफ'
                : 'Daily Views & Shares Trend'}
            </h3>
            <p className="text-xs text-[#4B5563]">
              {lang === 'ne'
                ? `पछिल्लो ${toNepaliDigits(days)} दिनको वास्तविक प्रवृत्ति (नेपाल समय)`
                : `Real performance across the last ${days} days (Nepal Time)`}
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-lg">
            <button
              type="button"
              onClick={() => setChartMode('sales')}
              className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                chartMode === 'sales' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#4B5563] hover:text-[#18181B]'
              }`}
            >
              {lang === 'ne' ? 'बिक्री र अर्डर' : 'Sales & Orders'}
            </button>
            <button
              type="button"
              onClick={() => setChartMode('views')}
              className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                chartMode === 'views' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#4B5563] hover:text-[#18181B]'
              }`}
            >
              {lang === 'ne' ? 'भ्यु र सेयर' : 'Views & Shares'}
            </button>
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chartMode === 'sales' ? (
              <AreaChart data={chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="selRevGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F6B46" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0F6B46" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#F3F4F6" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="axisLabel" tick={{ fontSize: 11, fill: '#4B5563' }} axisLine={{ stroke: '#E5E7EB' }} tickLine={false} minTickGap={18} />
                <YAxis yAxisId="rev" width={54} tickFormatter={(v) => compactNum(Number(v), lang)} tick={{ fontSize: 11, fill: '#4B5563' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="ord" orientation="right" width={32} allowDecimals={false} tickFormatter={(v) => (lang === 'ne' ? toNepaliDigits(v) : String(v))} tick={{ fontSize: 11, fill: '#1D4E89' }} axisLine={false} tickLine={false} />
                <Tooltip
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate || ''}
                  formatter={(v, name) =>
                    name === 'revenue'
                      ? [formatNPR(Number(v || 0), lang), lang === 'ne' ? 'बिक्री' : 'Revenue']
                      : [fmtNum(Number(v || 0), lang), lang === 'ne' ? 'अर्डर' : 'Orders']
                  }
                />
                <Area yAxisId="rev" type="monotone" dataKey="revenue" stroke="#0F6B46" strokeWidth={2.5} fill="url(#selRevGrad)" />
                <Area yAxisId="ord" type="monotone" dataKey="orders" stroke="#1D4E89" strokeWidth={2} fill="transparent" strokeDasharray="4 3" />
              </AreaChart>
            ) : (
              <AreaChart data={chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="selViewGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1D4E89" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#1D4E89" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#F3F4F6" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="axisLabel" tick={{ fontSize: 11, fill: '#4B5563' }} axisLine={{ stroke: '#E5E7EB' }} tickLine={false} minTickGap={18} />
                <YAxis allowDecimals={false} width={40} tickFormatter={(v) => compactNum(Number(v), lang)} tick={{ fontSize: 11, fill: '#4B5563' }} axisLine={false} tickLine={false} />
                <Tooltip
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate || ''}
                  formatter={(v, name) => {
                    const labels: Record<string, string> = {
                      store_views: lang === 'ne' ? 'पसल भ्यु' : 'Store Views',
                      product_views: lang === 'ne' ? 'उत्पादन भ्यु' : 'Product Views',
                      social_views: lang === 'ne' ? 'सामाजिक भ्यु' : 'Social Views',
                      share_clicks: lang === 'ne' ? 'सेयर क्लिक' : 'Shares',
                    };
                    return [fmtNum(Number(v || 0), lang), labels[String(name)] || String(name)];
                  }}
                />
                <Area type="monotone" dataKey="store_views" stroke="#0F6B46" strokeWidth={2} fill="transparent" />
                <Area type="monotone" dataKey="product_views" stroke="#1D4E89" strokeWidth={2.5} fill="url(#selViewGrad)" />
                <Area type="monotone" dataKey="social_views" stroke="#DDA638" strokeWidth={2} fill="transparent" />
                <Area type="monotone" dataKey="share_clicks" stroke="#91B85A" strokeWidth={2} fill="transparent" strokeDasharray="4 3" />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      </section>

      {/* Catalog Health + Order Status + Social/B2B Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-1.5">
            <Package className="w-4 h-4 text-[#0F6B46]" />
            <h3 className="text-sm font-bold text-[#18181B]">
              {lang === 'ne' ? 'उत्पादन तथा मौज्दात स्वास्थ्य' : 'Catalog & Stock Health'}
            </h3>
          </div>
          <div className="space-y-3">
            {healthBars.map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#374151]">{bar.label}</span>
                  <span className="tabular-nums font-semibold text-[#18181B]">{bar.count}</span>
                </div>
                <div className="h-2 rounded-full bg-[#F3F4F6] overflow-hidden">
                  <div className="h-full rounded-full transition-all" style={{ width: `${bar.pct}%`, backgroundColor: bar.color }} />
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#F3F4F6] text-xs">
            <div className="rounded-lg bg-[#FEF2F2] px-3 py-2">
              <p className="text-[#991B1B] text-[11px]">{lang === 'ne' ? 'सकिएको' : 'Out of Stock'}</p>
              <p className="font-bold text-[#991B1B] text-base tabular-nums">{fmtNum(data.inventoryHealth.outOfStock, lang)}</p>
            </div>
            <div className="rounded-lg bg-[#FFFBEB] px-3 py-2">
              <p className="text-[#92400E] text-[11px]">{lang === 'ne' ? 'कम मौज्दात' : 'Low Stock'}</p>
              <p className="font-bold text-[#92400E] text-base tabular-nums">{fmtNum(data.inventoryHealth.lowStock, lang)}</p>
            </div>
          </div>
        </section>

        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#18181B]">
            {lang === 'ne' ? 'अर्डर र भुक्तानी स्थिति' : 'Order & Payment Breakdown'}
          </h3>
          {data.orderStatusBreakdown.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-8 text-center">
              {lang === 'ne' ? 'यस अवधिमा अर्डर आएको छैन।' : 'No orders in this period yet.'}
            </p>
          ) : (
            <>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.orderStatusBreakdown} dataKey="count" nameKey="status" innerRadius={42} outerRadius={68} paddingAngle={2}>
                      {data.orderStatusBreakdown.map((entry, idx) => (
                        <Cell
                          key={entry.status}
                          fill={ORDER_STATUS_LABEL[entry.status]?.color || CHART_COLORS[idx % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val, name) => [
                        fmtNum(Number(val || 0), lang),
                        ORDER_STATUS_LABEL[String(name)]?.[lang] || String(name),
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1 text-xs">
                {data.paymentMethodBreakdown.map((pm) => (
                  <div key={pm.method} className="flex items-center justify-between gap-2">
                    <span className="text-[#374151]">{PAYMENT_LABEL[pm.method]?.[lang] || pm.method}</span>
                    <span className="font-semibold tabular-nums">
                      {fmtNum(pm.count, lang)} · {formatNPR(pm.amount, lang)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#18181B]">
              <HeartHandshake className="w-4 h-4 text-[#0F6B46]" />
              {lang === 'ne' ? 'सामाजिक योगदान पहुँच' : 'Social Impact Reach'}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-[#ECFDF5] px-3 py-2">
                <p className="text-[#065F46] text-[11px]">{lang === 'ne' ? 'कार्यक्रम भ्यु' : 'Impact Views'}</p>
                <p className="font-bold text-[#065F46] text-base tabular-nums">{fmtNum(data.socialImpact.totalViews, lang)}</p>
              </div>
              <div className="rounded-lg bg-[#F3F4F6] px-3 py-2">
                <p className="text-[#374151] text-[11px]">{lang === 'ne' ? 'लाभान्वित' : 'Beneficiaries'}</p>
                <p className="font-bold text-[#18181B] text-base tabular-nums">{fmtNum(data.socialImpact.totalBeneficiaries, lang)}</p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#F3F4F6] space-y-2">
            <div className="flex items-center gap-1.5 text-sm font-bold text-[#18181B]">
              <Briefcase className="w-4 h-4 text-[#1D4E89]" />
              {lang === 'ne' ? 'थोक / B2B सारांश' : 'Wholesale / B2B Summary'}
            </div>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-[#4B5563]">{lang === 'ne' ? 'थोक अर्डर मूल्य' : 'Bulk Orders Value'}</span>
                <span className="font-bold text-[#0F6B46] tabular-nums">{formatNPR(data.b2b.bulkGrossNpr, lang)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4B5563]">{lang === 'ne' ? 'प्राप्त RFQ / कोटेशन' : 'Quotations (RFQ)'}</span>
                <span className="font-semibold tabular-nums">{fmtNum(data.b2b.quotations, lang)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4B5563]">{lang === 'ne' ? 'मूल्य वार्ता' : 'Negotiations'}</span>
                <span className="font-semibold tabular-nums">{fmtNum(data.b2b.negotiations, lang)}</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#F3F4F6] flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#374151]">
              <Share2 className="w-3.5 h-3.5 text-[#0F6B46]" />
              {lang === 'ne' ? 'कुल सेयर क्लिक' : 'Total Share Clicks'}
            </span>
            <span className="font-bold text-[#18181B] tabular-nums">{fmtNum(data.kpis.shareClicks, lang)}</span>
          </div>
        </section>
      </div>

      {/* Product Performance Table */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3 overflow-x-auto">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#18181B]">
            {lang === 'ne' ? 'उत्पादन अनुसार प्रदर्शन (भ्यु, बिक्री र मौज्दात)' : 'Product Performance (Views, Sales & Stock)'}
          </h3>
          <span className="text-xs text-[#4B5563]">
            {lang === 'ne' ? `शीर्ष ${toNepaliDigits(data.topProducts.length)} उत्पादन` : `Top ${data.topProducts.length} items`}
          </span>
        </div>
        {data.topProducts.length === 0 ? (
          <p className="text-xs text-[#6B7280] py-6 text-center">
            {lang === 'ne' ? 'अहिलेसम्म उत्पादन थपिएको छैन।' : 'No products added yet.'}
          </p>
        ) : (
          <table className="w-full text-xs min-w-[620px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563]">
                <th className="py-2 pr-2">{lang === 'ne' ? 'उत्पादन' : 'Product'}</th>
                <th className="py-2 px-2 text-right">{lang === 'ne' ? 'भ्यु' : 'Views'}</th>
                <th className="py-2 px-2 text-right">{lang === 'ne' ? 'बिक्री एकाइ' : 'Units'}</th>
                <th className="py-2 px-2 text-right">{lang === 'ne' ? 'कन्भर्सन' : 'Conv.'}</th>
                <th className="py-2 px-2 text-right">{lang === 'ne' ? 'मौज्दात' : 'Stock'}</th>
                <th className="py-2 pl-2 text-right">{lang === 'ne' ? 'आम्दानी' : 'Revenue'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6]">
              {data.topProducts.map((p) => {
                const isLow = p.status === 'published' && p.stock_quantity > 0 && p.stock_quantity <= p.low_stock_threshold;
                const isOut = p.status === 'published' && p.stock_quantity <= 0;
                return (
                  <tr key={p.id} className="hover:bg-[#F9FAFB]">
                    <td className="py-2.5 pr-2">
                      <p className="font-semibold text-[#18181B]">{lang === 'ne' ? p.name_ne : p.name_en || p.name_ne}</p>
                      <p className="text-[11px] font-mono text-[#6B7280]">
                        {p.sku} · {formatNPR(p.price_npr, lang)}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#1D4E89] font-medium">
                      {fmtNum(p.views, lang)}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">{fmtNum(p.units_sold, lang)}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#4B5563]">
                      {p.conversion_rate !== null
                        ? lang === 'ne'
                          ? `${toNepaliDigits(p.conversion_rate)}%`
                          : `${p.conversion_rate}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <span
                        className={`inline-block px-2 py-0.5 rounded font-semibold ${
                          isOut
                            ? 'bg-[#FEF2F2] text-[#991B1B]'
                            : isLow
                            ? 'bg-[#FFFBEB] text-[#92400E]'
                            : 'bg-[#ECFDF5] text-[#065F46]'
                        }`}
                      >
                        {fmtNum(p.stock_quantity, lang)}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right tabular-nums font-bold text-[#0F6B46]">
                      {formatNPR(p.revenue, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
