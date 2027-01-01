import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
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
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Building2,
  Download,
  Eye,
  HeartHandshake,
  Loader2,
  MapPin,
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
type TrendMode = 'commerce' | 'traffic';

interface AdminInsightsResponse {
  rangeDays: RangeDays;
  periodStart: string;
  periodEnd: string;
  trackingStartedAt: string;
  kpis: {
    revenue: number;
    revenueDeltaPct: number | null;
    orders: number;
    ordersDeltaPct: number | null;
    avgOrderValue: number;
    newCoops: number;
    newCoopsDeltaPct: number | null;
    newProducts: number;
    newBuyers: number;
    totalViews: number;
    viewsDeltaPct: number | null;
    pageViews: number;
    storeViews: number;
    productViews: number;
    socialViews: number;
    shareClicks: number;
    viewToOrderRate: number | null;
  };
  totals: {
    coops: number;
    approvedCoops: number;
    pendingCoops: number;
    selfDeclaredCoops: number;
    products: number;
    publishedProducts: number;
    orders: number;
    guestOrders: number;
    gmvNpr: number;
    buyers: number;
    socialActivities: number;
    socialBeneficiaries: number;
    socialAmountNpr: number;
  };
  b2b: {
    quotations: number;
    bulkOrders: number;
    negotiations: number;
    conversations: number;
    bulkGrossNpr: number;
  };
  dailySeries: Array<{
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
  }>;
  topCooperatives: Array<{
    id: string;
    slug: string;
    name_ne: string;
    name_en: string;
    district: string;
    status: string;
    orders: number;
    revenue: number;
    store_views: number;
    product_views: number;
    share_clicks: number;
  }>;
  topProducts: Array<{
    id: string;
    sku: string;
    name_ne: string;
    name_en: string;
    cooperative_name_ne: string;
    cooperative_name_en: string;
    units_sold: number;
    revenue: number;
    views: number;
    shares: number;
  }>;
  byProvince: Array<{ name: string; coops: number; orders: number; revenue: number }>;
  byDistrict: Array<{ name: string; coops: number; orders: number; revenue: number }>;
  byCategory: Array<{ id: string; name_ne: string; name_en: string; products: number; units_sold: number; revenue: number }>;
  orderStatusBreakdown: Array<{ status: string; count: number }>;
  paymentMethodBreakdown: Array<{ method: string; count: number; amount: number }>;
  shareChannels: Record<string, number>;
  topPages: Array<{ path: string; views: number }>;
  topSocialPosts: Array<{
    id: string;
    title: string;
    category: string;
    district: string;
    cooperative_name_ne: string;
    cooperative_name_en: string;
    views: number;
    shares: number;
    beneficiaries_count: number;
  }>;
}

const CHART_COLORS = ['#0F6B46', '#1D4E89', '#DDA638', '#91B85A', '#0C2E22', '#64748B', '#B45309'];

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

const CHANNEL_LABEL: Record<string, { ne: string; en: string; color: string }> = {
  facebook: { ne: 'Facebook', en: 'Facebook', color: '#1877F2' },
  whatsapp: { ne: 'WhatsApp', en: 'WhatsApp', color: '#16A34A' },
  viber: { ne: 'Viber', en: 'Viber', color: '#7360F2' },
  copy: { ne: 'लिङ्क कपी', en: 'Link Copy', color: '#0F6B46' },
  qr: { ne: 'QR कार्ड', en: 'QR Card', color: '#0C2E22' },
  direct: { ne: 'अन्य / प्रत्यक्ष', en: 'Other / Direct', color: '#64748B' },
};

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

function csvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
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

export function AdminInsightsPanel({
  lang,
  onNavigateTab,
}: {
  lang: Lang;
  onNavigateTab?: (tab: 'cooperatives' | 'social_impact' | 'b2b' | 'marketplace') => void;
}) {
  const [days, setDays] = useState<RangeDays>(30);
  const [trendMode, setTrendMode] = useState<TrendMode>('commerce');
  const [data, setData] = useState<AdminInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadInsights = useCallback(async (selectedDays: RangeDays) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<AdminInsightsResponse>(`/api/admin/insights?days=${selectedDays}`);
      if (res.ok) {
        setData(res.data);
      } else {
        setError(res.error || (lang === 'ne' ? 'इनसाइट्स लोड गर्न सकिएन।' : 'Failed to load insights.'));
      }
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
        total_views: d.page_views + d.store_views + d.product_views + d.social_views,
      };
    });
  }, [data, lang]);

  const channelBars = useMemo(() => {
    if (!data) return [];
    const total = Object.values(data.shareChannels || {}).reduce((acc, v) => acc + Number(v || 0), 0);
    return Object.entries(data.shareChannels || {})
      .map(([key, count]) => ({
        key,
        count: Number(count || 0),
        pct: total > 0 ? Math.round((Number(count || 0) / total) * 100) : 0,
        meta: CHANNEL_LABEL[key] || { ne: key, en: key, color: '#64748B' },
      }))
      .sort((a, b) => b.count - a.count);
  }, [data]);

  const exportCsv = () => {
    if (!data) return;
    const headers = [
      'Date (AD)',
      'Orders',
      'Revenue (NPR)',
      'New Cooperatives',
      'New Products',
      'Page Views',
      'Store Views',
      'Product Views',
      'Social Impact Views',
      'Share Clicks',
    ];
    const rows = data.dailySeries.map((d) =>
      [
        d.day,
        d.orders,
        d.revenue,
        d.new_coops,
        d.new_products,
        d.page_views,
        d.store_views,
        d.product_views,
        d.social_views,
        d.share_clicks,
      ]
        .map(csvCell)
        .join(',')
    );
    const blob = new Blob(['\uFEFF' + [headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sahakari-bazar-platform-insights-${data.rangeDays}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-[#4B5563]">
        <Loader2 className="w-4 h-4 animate-spin text-[#0F6B46]" />
        {lang === 'ne' ? 'प्लेटफर्म इनसाइट्स लोड हुँदैछ...' : 'Loading platform insights...'}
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

  const totalShares = Object.values(data.shareChannels || {}).reduce((acc, v) => acc + Number(v || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#0C2E22] text-white rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DDA638]">
            <BarChart3 className="w-3.5 h-3.5" />
            {lang === 'ne' ? 'वास्तविक प्लेटफर्म विश्लेषण' : 'Live Platform Analytics'}
          </div>
          <h2 className="text-xl font-bold text-white">
            {lang === 'ne' ? 'प्लेटफर्म इनसाइट्स र प्रदर्शन' : 'Platform Insights & Performance'}
          </h2>
          <p className="text-xs text-white/80">
            {formatDateBS(data.periodStart, lang)} — {formatDateBS(data.periodEnd, lang)}
            {' · '}
            {lang === 'ne' ? 'नेपाल समय (Asia/Kathmandu)' : 'Nepal Time (Asia/Kathmandu)'}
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
          <Button
            type="button"
            size="sm"
            onClick={exportCsv}
            className="bg-white text-[#0C2E22] hover:bg-[#F3F4F6]"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" />
            {lang === 'ne' ? 'CSV' : 'CSV'}
          </Button>
        </div>
      </div>

      {/* Honest Fresh-Tracking Notice */}
      {data.kpis.totalViews === 0 && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 text-xs text-[#92400E] flex items-start gap-2.5">
          <Eye className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
          <p>
            {lang === 'ne'
              ? `लाइभ भ्यु तथा सेयर ट्र्याकिङ (${formatDateBS(data.trackingStartedAt, lang)} बाट) सक्रिय भएको छ। पुराना अर्डर, बिक्री, संस्था र उत्पादनका सबै तथ्याङ्क तुरुन्तै तल देखाइएको छ — आगन्तुकहरूले पसल, उत्पादन र सामाजिक योगदान हेर्दै जाँदा भ्यु ग्राफ स्वतः भरिँदै जानेछ।`
              : `Live view & share tracking is active (since ${data.trackingStartedAt}). Historical orders, GMV, organizations, and products appear immediately below — view counts populate automatically as visitors browse.`}
          </p>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#4B5563] font-medium">
              {lang === 'ne' ? `अवधिको कारोबार (${toNepaliDigits(days)} दिन)` : `Period GMV (${days}d)`}
            </span>
            <TrendingUp className="w-4 h-4 text-[#0F6B46]" />
          </div>
          <p className="text-xl font-bold text-[#18181B] tabular-nums">{formatNPR(data.kpis.revenue, lang)}</p>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#4B5563]">
            <span className="tabular-nums">
              {lang === 'ne' ? `जम्मा: ${formatNPR(data.totals.gmvNpr, lang)}` : `All-time: ${formatNPR(data.totals.gmvNpr, lang)}`}
            </span>
            <DeltaBadge pct={data.kpis.revenueDeltaPct} lang={lang} />
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#4B5563] font-medium">
              {lang === 'ne' ? `अर्डर संख्या (${toNepaliDigits(days)} दिन)` : `Orders (${days}d)`}
            </span>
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
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#4B5563] font-medium">
              {lang === 'ne' ? 'भ्यु र आगमन' : 'Tracked Views'}
            </span>
            <Eye className="w-4 h-4 text-[#0F6B46]" />
          </div>
          <p className="text-2xl font-bold text-[#18181B] tabular-nums">{fmtNum(data.kpis.totalViews, lang)}</p>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#4B5563]">
            <span className="tabular-nums">
              {lang === 'ne'
                ? `पसल ${fmtNum(data.kpis.storeViews, lang)} · उत्पादन ${fmtNum(data.kpis.productViews, lang)}`
                : `Shops ${fmtNum(data.kpis.storeViews, lang)} · Items ${fmtNum(data.kpis.productViews, lang)}`}
            </span>
            <DeltaBadge pct={data.kpis.viewsDeltaPct} lang={lang} />
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#4B5563] font-medium">
              {lang === 'ne' ? 'सेयर क्लिक र सामाजिक पहुँच' : 'Shares & Social Views'}
            </span>
            <Share2 className="w-4 h-4 text-[#DDA638]" />
          </div>
          <p className="text-2xl font-bold text-[#18181B] tabular-nums">{fmtNum(data.kpis.shareClicks, lang)}</p>
          <div className="text-[11px] text-[#4B5563] tabular-nums">
            {lang === 'ne'
              ? `सामाजिक योगदान भ्यु: ${fmtNum(data.kpis.socialViews, lang)}`
              : `Social impact views: ${fmtNum(data.kpis.socialViews, lang)}`}
          </div>
        </div>
      </div>

      {/* Secondary Snapshot Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab?.('cooperatives')}
          className="text-left bg-white border border-[#E5E7EB] rounded-xl p-3.5 hover:border-[#0F6B46]/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1.5 text-xs text-[#4B5563]">
            <Building2 className="w-3.5 h-3.5 text-[#0F6B46]" />
            {lang === 'ne' ? 'नयाँ संस्था/समूह' : 'New Organizations'}
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <span className="text-lg font-bold tabular-nums">{fmtNum(data.kpis.newCoops, lang)}</span>
            <span className="text-[11px] text-[#0F6B46] tabular-nums">
              {lang === 'ne' ? `कुल ${fmtNum(data.totals.coops, lang)}` : `of ${fmtNum(data.totals.coops, lang)}`}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('marketplace')}
          className="text-left bg-white border border-[#E5E7EB] rounded-xl p-3.5 hover:border-[#0F6B46]/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1.5 text-xs text-[#4B5563]">
            <Users className="w-3.5 h-3.5 text-[#1D4E89]" />
            {lang === 'ne' ? 'दर्ता क्रेता' : 'Registered Buyers'}
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <span className="text-lg font-bold tabular-nums">{fmtNum(data.totals.buyers, lang)}</span>
            <span className="text-[11px] text-[#1D4E89] tabular-nums">
              {lang === 'ne' ? `+${fmtNum(data.kpis.newBuyers, lang)} नयाँ` : `+${fmtNum(data.kpis.newBuyers, lang)} new`}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('b2b')}
          className="text-left bg-white border border-[#E5E7EB] rounded-xl p-3.5 hover:border-[#0F6B46]/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1.5 text-xs text-[#4B5563]">
            <Briefcase className="w-3.5 h-3.5 text-[#0C2E22]" />
            {lang === 'ne' ? 'थोक / B2B कारोबार' : 'B2B Gross Value'}
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <span className="text-base font-bold tabular-nums">{formatNPR(data.b2b.bulkGrossNpr, lang)}</span>
            <span className="text-[11px] text-[#4B5563] tabular-nums">
              {lang === 'ne' ? `${fmtNum(data.b2b.quotations, lang)} RFQ` : `${fmtNum(data.b2b.quotations, lang)} RFQs`}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('social_impact')}
          className="text-left bg-white border border-[#E5E7EB] rounded-xl p-3.5 hover:border-[#0F6B46]/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1.5 text-xs text-[#4B5563]">
            <HeartHandshake className="w-3.5 h-3.5 text-[#0F6B46]" />
            {lang === 'ne' ? 'सामाजिक लाभान्वित' : 'Social Beneficiaries'}
          </div>
          <div className="flex items-baseline justify-between gap-2 mt-1">
            <span className="text-lg font-bold tabular-nums">{fmtNum(data.totals.socialBeneficiaries, lang)}</span>
            <span className="text-[11px] text-[#0F6B46] tabular-nums">
              {lang === 'ne' ? `${fmtNum(data.totals.socialActivities, lang)} कार्यक्रम` : `${fmtNum(data.totals.socialActivities, lang)} events`}
            </span>
          </div>
        </button>
      </div>

      {/* Main Trend Chart */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#18181B]">
              {trendMode === 'commerce'
                ? lang === 'ne'
                  ? 'दैनिक कारोबार र अर्डर प्रवृत्ति'
                  : 'Daily GMV & Orders Trend'
                : lang === 'ne'
                ? 'दैनिक भ्यु र सेयर प्रवृत्ति'
                : 'Daily Traffic & Share Trend'}
            </h3>
            <p className="text-xs text-[#4B5563]">
              {lang === 'ne'
                ? 'विस्तृत दैनिक विवरण हेर्न ग्राफमा माउस लैजानुहोस्।'
                : 'Hover over the chart to inspect exact daily values.'}
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-lg">
            <button
              type="button"
              onClick={() => setTrendMode('commerce')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                trendMode === 'commerce' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#4B5563] hover:text-[#18181B]'
              }`}
            >
              {lang === 'ne' ? 'कारोबार र अर्डर' : 'GMV & Orders'}
            </button>
            <button
              type="button"
              onClick={() => setTrendMode('traffic')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                trendMode === 'traffic' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#4B5563] hover:text-[#18181B]'
              }`}
            >
              {lang === 'ne' ? 'भ्यु र सेयर' : 'Views & Shares'}
            </button>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {trendMode === 'commerce' ? (
              <AreaChart data={chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="admGmvGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F6B46" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0F6B46" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#F3F4F6" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="axisLabel" tick={{ fontSize: 11, fill: '#4B5563' }} axisLine={{ stroke: '#E5E7EB' }} tickLine={false} minTickGap={18} />
                <YAxis
                  yAxisId="rev"
                  width={56}
                  tickFormatter={(v) => compactNum(Number(v), lang)}
                  tick={{ fontSize: 11, fill: '#4B5563' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="ord"
                  orientation="right"
                  width={34}
                  allowDecimals={false}
                  tickFormatter={(v) => (lang === 'ne' ? toNepaliDigits(v) : String(v))}
                  tick={{ fontSize: 11, fill: '#1D4E89' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate || ''}
                  formatter={(value, name) => {
                    const n = Number(value || 0);
                    if (name === 'revenue') return [formatNPR(n, lang), lang === 'ne' ? 'कारोबार' : 'GMV'];
                    return [fmtNum(n, lang), lang === 'ne' ? 'अर्डर' : 'Orders'];
                  }}
                />
                <Area yAxisId="rev" type="monotone" dataKey="revenue" stroke="#0F6B46" strokeWidth={2.5} fill="url(#admGmvGrad)" />
                <Area yAxisId="ord" type="monotone" dataKey="orders" stroke="#1D4E89" strokeWidth={2} fill="transparent" strokeDasharray="4 3" />
              </AreaChart>
            ) : (
              <AreaChart data={chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="admViewGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1D4E89" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#1D4E89" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#F3F4F6" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="axisLabel" tick={{ fontSize: 11, fill: '#4B5563' }} axisLine={{ stroke: '#E5E7EB' }} tickLine={false} minTickGap={18} />
                <YAxis allowDecimals={false} width={44} tickFormatter={(v) => compactNum(Number(v), lang)} tick={{ fontSize: 11, fill: '#4B5563' }} axisLine={false} tickLine={false} />
                <Tooltip
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate || ''}
                  formatter={(value, name) => {
                    const n = Number(value || 0);
                    const map: Record<string, string> = {
                      store_views: lang === 'ne' ? 'पसल भ्यु' : 'Store Views',
                      product_views: lang === 'ne' ? 'उत्पादन भ्यु' : 'Product Views',
                      social_views: lang === 'ne' ? 'सामाजिक भ्यु' : 'Social Views',
                      share_clicks: lang === 'ne' ? 'सेयर क्लिक' : 'Share Clicks',
                    };
                    return [fmtNum(n, lang), map[String(name)] || String(name)];
                  }}
                />
                <Area type="monotone" dataKey="store_views" stroke="#0F6B46" strokeWidth={2} fill="transparent" />
                <Area type="monotone" dataKey="product_views" stroke="#1D4E89" strokeWidth={2.5} fill="url(#admViewGrad)" />
                <Area type="monotone" dataKey="social_views" stroke="#DDA638" strokeWidth={2} fill="transparent" />
                <Area type="monotone" dataKey="share_clicks" stroke="#91B85A" strokeWidth={2} fill="transparent" strokeDasharray="4 3" />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#374151] pt-1 border-t border-[#F3F4F6]">
          {trendMode === 'commerce' ? (
            <>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#0F6B46]" /> {lang === 'ne' ? 'दैनिक कारोबार (NPR)' : 'Daily GMV (NPR)'}</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#1D4E89]" /> {lang === 'ne' ? 'अर्डर संख्या' : 'Orders'}</span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#0F6B46]" /> {lang === 'ne' ? 'पसल भ्यु' : 'Store Views'}</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#1D4E89]" /> {lang === 'ne' ? 'उत्पादन भ्यु' : 'Product Views'}</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#DDA638]" /> {lang === 'ne' ? 'सामाजिक भ्यु' : 'Social Views'}</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-[#91B85A]" /> {lang === 'ne' ? 'सेयर क्लिक' : 'Share Clicks'}</span>
            </>
          )}
        </div>
      </section>

      {/* Order Status + Geography + Share Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#18181B]">
            {lang === 'ne' ? 'अर्डर स्थिति विभाजन' : 'Order Status Breakdown'}
          </h3>
          {data.orderStatusBreakdown.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-8 text-center">
              {lang === 'ne' ? 'यस अवधिमा अर्डर छैन।' : 'No orders in this period.'}
            </p>
          ) : (
            <>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.orderStatusBreakdown}
                      dataKey="count"
                      nameKey="status"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                    >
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
              <div className="space-y-1.5 text-xs">
                {data.orderStatusBreakdown.map((entry, idx) => {
                  const meta = ORDER_STATUS_LABEL[entry.status];
                  return (
                    <div key={entry.status} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-[#1F2937]">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta?.color || CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        {meta ? meta[lang] : entry.status}
                      </span>
                      <span className="font-semibold tabular-nums">{fmtNum(entry.count, lang)}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#0F6B46]" />
            <h3 className="text-sm font-bold text-[#18181B]">
              {lang === 'ne' ? 'शीर्ष जिल्लाहरू (संस्था र कारोबार)' : 'Top Districts'}
            </h3>
          </div>
          {data.byDistrict.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-8 text-center">
              {lang === 'ne' ? 'जिल्ला डाटा उपलब्ध छैन।' : 'No district data yet.'}
            </p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.byDistrict.slice(0, 7)} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 4 }}>
                  <CartesianGrid stroke="#F3F4F6" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10, fill: '#4B5563' }} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="name" width={82} tick={{ fontSize: 11, fill: '#1F2937' }} tickLine={false} axisLine={false} />
                  <Tooltip
                    formatter={(v, name) => [
                      name === 'revenue' ? formatNPR(Number(v || 0), lang) : fmtNum(Number(v || 0), lang),
                      name === 'revenue' ? (lang === 'ne' ? 'कारोबार' : 'GMV') : lang === 'ne' ? 'संस्था' : 'Orgs',
                    ]}
                  />
                  <Bar dataKey="coops" fill="#0F6B46" radius={[0, 4, 4, 0]} barSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#18181B]">
              {lang === 'ne' ? 'सेयर माध्यम र भुक्तानी' : 'Share Channels & Payments'}
            </h3>
            <span className="text-xs text-[#4B5563] tabular-nums">
              {fmtNum(totalShares, lang)} {lang === 'ne' ? 'क्लिक' : 'clicks'}
            </span>
          </div>
          <div className="space-y-2.5">
            {channelBars.map((ch) => (
              <div key={ch.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#1F2937] font-medium">{ch.meta[lang]}</span>
                  <span className="tabular-nums text-[#4B5563]">
                    {fmtNum(ch.count, lang)} ({lang === 'ne' ? `${toNepaliDigits(ch.pct)}%` : `${ch.pct}%`})
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#F3F4F6] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${ch.pct}%`, backgroundColor: ch.meta.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          {data.paymentMethodBreakdown.length > 0 && (
            <div className="pt-3 border-t border-[#F3F4F6] space-y-2">
              <p className="text-xs font-semibold text-[#374151]">
                {lang === 'ne' ? 'भुक्तानी माध्यम' : 'Payment Methods'}
              </p>
              {data.paymentMethodBreakdown.map((pm) => (
                <div key={pm.method} className="flex items-center justify-between text-xs">
                  <span className="text-[#1F2937]">{PAYMENT_LABEL[pm.method]?.[lang] || pm.method}</span>
                  <span className="font-semibold tabular-nums">
                    {fmtNum(pm.count, lang)} · {formatNPR(pm.amount, lang)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Top Cooperatives & Top Products */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#18181B]">
              {lang === 'ne' ? 'शीर्ष पसल / संस्थाहरू' : 'Top Cooperatives & Shops'}
            </h3>
            <span className="text-xs text-[#4B5563]">{lang === 'ne' ? 'कारोबार र भ्यु अनुसार' : 'By GMV & Views'}</span>
          </div>
          {data.topCooperatives.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-6 text-center">
              {lang === 'ne' ? 'यस अवधिमा पसल गतिविधि छैन।' : 'No shop activity in this period.'}
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563]">
                  <th className="py-2 pr-2">{lang === 'ne' ? 'संस्था / पसल' : 'Organization'}</th>
                  <th className="py-2 px-2 text-right">{lang === 'ne' ? 'भ्यु' : 'Views'}</th>
                  <th className="py-2 px-2 text-right">{lang === 'ne' ? 'अर्डर' : 'Orders'}</th>
                  <th className="py-2 pl-2 text-right">{lang === 'ne' ? 'कारोबार' : 'GMV'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {data.topCooperatives.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F9FAFB]">
                    <td className="py-2.5 pr-2">
                      <p className="font-semibold text-[#18181B]">{lang === 'ne' ? c.name_ne : c.name_en || c.name_ne}</p>
                      <p className="text-[11px] text-[#6B7280]">{c.district || '—'}</p>
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#1D4E89] font-medium">
                      {fmtNum(c.store_views + c.product_views, lang)}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">{fmtNum(c.orders, lang)}</td>
                    <td className="py-2.5 pl-2 text-right tabular-nums font-bold text-[#0F6B46]">
                      {formatNPR(c.revenue, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#18181B]">
              {lang === 'ne' ? 'शीर्ष उत्पादनहरू' : 'Top Products'}
            </h3>
            <span className="text-xs text-[#4B5563]">{lang === 'ne' ? 'बिक्री र भ्यु अनुसार' : 'By Sales & Views'}</span>
          </div>
          {data.topProducts.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-6 text-center">
              {lang === 'ne' ? 'यस अवधिमा उत्पादन बिक्री/भ्यु छैन।' : 'No product sales or views in this period.'}
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563]">
                  <th className="py-2 pr-2">{lang === 'ne' ? 'उत्पादन' : 'Product'}</th>
                  <th className="py-2 px-2 text-right">{lang === 'ne' ? 'भ्यु' : 'Views'}</th>
                  <th className="py-2 px-2 text-right">{lang === 'ne' ? 'एकाइ' : 'Units'}</th>
                  <th className="py-2 pl-2 text-right">{lang === 'ne' ? 'आम्दानी' : 'Revenue'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {data.topProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F9FAFB]">
                    <td className="py-2.5 pr-2">
                      <p className="font-semibold text-[#18181B]">{lang === 'ne' ? p.name_ne : p.name_en || p.name_ne}</p>
                      <p className="text-[11px] text-[#6B7280]">
                        {lang === 'ne' ? p.cooperative_name_ne : p.cooperative_name_en || p.cooperative_name_ne}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-[#1D4E89] font-medium">
                      {fmtNum(p.views, lang)}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">{fmtNum(p.units_sold, lang)}</td>
                    <td className="py-2.5 pl-2 text-right tabular-nums font-bold text-[#0F6B46]">
                      {formatNPR(p.revenue, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {/* Category Breakdown & Social Impact Posts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#18181B]">
            {lang === 'ne' ? 'श्रेणी अनुसार उत्पादन र बिक्री' : 'Category Performance'}
          </h3>
          {data.byCategory.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-6 text-center">
              {lang === 'ne' ? 'श्रेणी डाटा उपलब्ध छैन।' : 'No category data yet.'}
            </p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.byCategory.slice(0, 7).map((c) => ({
                    ...c,
                    label: (lang === 'ne' ? c.name_ne : c.name_en || c.name_ne).slice(0, 14),
                  }))}
                  margin={{ top: 6, right: 8, left: 0, bottom: 20 }}
                >
                  <CartesianGrid stroke="#F3F4F6" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#4B5563' }} angle={-18} textAnchor="end" interval={0} axisLine={{ stroke: '#E5E7EB' }} tickLine={false} />
                  <YAxis allowDecimals={false} width={38} tick={{ fontSize: 10, fill: '#4B5563' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val, name) => [
                      name === 'revenue' ? formatNPR(Number(val || 0), lang) : fmtNum(Number(val || 0), lang),
                      name === 'revenue' ? (lang === 'ne' ? 'बिक्री' : 'Revenue') : lang === 'ne' ? 'प्रकाशित उत्पादन' : 'Published Items',
                    ]}
                  />
                  <Bar dataKey="products" fill="#0F6B46" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#18181B]">
              {lang === 'ne' ? 'सामाजिक योगदान पहुँच' : 'Social Impact Reach'}
            </h3>
            <span className="text-xs text-[#0F6B46] font-semibold tabular-nums">
              {formatNPR(data.totals.socialAmountNpr, lang)}
            </span>
          </div>
          {data.topSocialPosts.length === 0 ? (
            <p className="text-xs text-[#6B7280] py-6 text-center">
              {lang === 'ne' ? 'हाल प्रकाशित सामाजिक योगदान छैन।' : 'No published social impact entries yet.'}
            </p>
          ) : (
            <div className="divide-y divide-[#F3F4F6] text-xs">
              {data.topSocialPosts.map((post) => (
                <div key={post.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#18181B] truncate">{post.title}</p>
                    <p className="text-[11px] text-[#6B7280] truncate">
                      {lang === 'ne' ? post.cooperative_name_ne : post.cooperative_name_en || post.cooperative_name_ne}
                      {post.district ? ` · ${post.district}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums space-y-0.5">
                    <p className="font-semibold text-[#1D4E89]">
                      {fmtNum(post.views, lang)} {lang === 'ne' ? 'भ्यु' : 'views'}
                    </p>
                    <p className="text-[11px] text-[#0F6B46]">
                      {fmtNum(post.beneficiaries_count, lang)} {lang === 'ne' ? 'लाभान्वित' : 'benef.'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
