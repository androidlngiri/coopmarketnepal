import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { adStringToBsString, formatDateBS, formatNPR, toNepaliDigits } from '../../lib/bs-date';
import type { Lang } from '../../lib/i18n';
import { Button } from '../ui/button';

export interface DailySalesPoint {
  day: string;
  revenue: number;
  order_count: number;
}

export interface SalesTrendMeta {
  last14DaysRevenue?: number;
  last14DaysOrders?: number;
  olderOrdersCount?: number;
}

interface CoopSalesTrendChartProps {
  dailySales: DailySalesPoint[];
  salesMeta?: SalesTrendMeta;
  loading?: boolean;
  lang: Lang;
  onOpenReports?: () => void;
  onOpenProducts?: () => void;
}

type MetricView = 'both' | 'revenue' | 'orders';

interface ChartDatum {
  day: string;
  axisLabel: string;
  fullDateLabel: string;
  revenue: number;
  order_count: number;
}

function formatCompactRevenue(value: number, lang: Lang): string {
  const num = Number(value || 0);
  if (num >= 100000) {
    const lakhs = (num / 100000).toFixed(num % 100000 === 0 ? 0 : 1);
    return lang === 'ne' ? `रु. ${toNepaliDigits(lakhs)}L` : `${lakhs}L`;
  }
  if (num >= 1000) {
    const k = (num / 1000).toFixed(num % 1000 === 0 ? 0 : 1);
    return lang === 'ne' ? `रु. ${toNepaliDigits(k)}k` : `${k}k`;
  }
  return lang === 'ne' ? `रु. ${toNepaliDigits(Math.round(num))}` : `${Math.round(num)}`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartDatum }>;
  lang: Lang;
}

function SalesTooltipContent({ active, payload, lang }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;

  return (
    <div className="bg-white border border-[#E5E7EB] rounded-lg shadow-md px-3.5 py-2.5 text-xs space-y-1.5 min-w-[180px]">
      <div className="border-b border-[#F3F4F6] pb-1.5">
        <p className="font-semibold text-[#18181B]">{point.fullDateLabel}</p>
        <p className="text-xs font-mono text-[#4B5563] tabular-nums">{point.day}</p>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-[#1F2937]">
          <span className="w-2.5 h-0.5 bg-[#0F6B46] inline-block" aria-hidden="true" />
          {lang === 'ne' ? 'दैनिक बिक्री' : 'Revenue'}
        </span>
        <span className="font-semibold text-[#18181B] tabular-nums">{formatNPR(point.revenue, lang)}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-[#1F2937]">
          <span className="w-2.5 h-0.5 bg-[#1D4E89] inline-block" aria-hidden="true" />
          {lang === 'ne' ? 'अर्डर संख्या' : 'Orders'}
        </span>
        <span className="font-semibold text-[#1D4E89] tabular-nums">
          {lang === 'ne' ? toNepaliDigits(point.order_count) : point.order_count}
        </span>
      </div>
    </div>
  );
}

export function CoopSalesTrendChart({
  dailySales,
  salesMeta,
  loading = false,
  lang,
  onOpenReports,
  onOpenProducts,
}: CoopSalesTrendChartProps) {
  const [metricView, setMetricView] = useState<MetricView>('both');

  const prefersReducedMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const chartData = useMemo<ChartDatum[]>(() => {
    return dailySales.map((d) => {
      const bsIso = adStringToBsString(d.day, false);
      const axisLabel = bsIso ? bsIso.slice(5) : d.day.slice(5);
      return {
        day: d.day,
        axisLabel: lang === 'ne' ? toNepaliDigits(axisLabel) : axisLabel,
        fullDateLabel: formatDateBS(d.day, lang),
        revenue: Number(d.revenue || 0),
        order_count: Number(d.order_count || 0),
      };
    });
  }, [dailySales, lang]);

  const totalRevenue14d = useMemo(
    () => salesMeta?.last14DaysRevenue ?? dailySales.reduce((acc, item) => acc + Number(item.revenue || 0), 0),
    [dailySales, salesMeta?.last14DaysRevenue]
  );

  const totalOrders14d = useMemo(
    () => salesMeta?.last14DaysOrders ?? dailySales.reduce((acc, item) => acc + Number(item.order_count || 0), 0),
    [dailySales, salesMeta?.last14DaysOrders]
  );

  const avgOrderValue = totalOrders14d > 0 ? totalRevenue14d / totalOrders14d : 0;

  if (loading) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4" aria-busy="true">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="h-4 w-48 rounded bg-[#F3F4F6] animate-pulse" />
            <div className="h-3 w-64 rounded bg-[#F3F4F6] animate-pulse" />
          </div>
          <div className="h-8 w-44 rounded-lg bg-[#F3F4F6] animate-pulse" />
        </div>
        <div className="h-64 w-full rounded-lg bg-[#FAFAFA] animate-pulse" />
      </div>
    );
  }

  return (
    <section
      className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4"
      aria-label={lang === 'ne' ? 'पछिल्लो १४ दिनको अर्डर र बिक्री ट्रेन्ड' : '14-Day Orders and Revenue Trend'}
    >
      {/* Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-sm text-[#18181B]">
            {lang === 'ne' ? 'पछिल्लो १४ दिनको अर्डर र बिक्री ट्रेन्ड' : '14-Day Orders & Revenue Trend'}
          </h2>
          <p className="text-xs text-[#4B5563]">
            {lang === 'ne'
              ? 'नेपाल समय (Asia/Kathmandu) अनुसार दैनिक अर्डर संख्या र कुल कारोबार'
              : 'Daily order count and revenue performance in Nepal Time (Asia/Kathmandu)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Interactive Metric Filter */}
          <div
            className="inline-flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-lg"
            role="group"
            aria-label={lang === 'ne' ? 'चार्ट दृश्य छान्नुहोस्' : 'Select chart series'}
          >
            {(
              [
                { id: 'both', ne: 'दुवै', en: 'Both' },
                { id: 'revenue', ne: 'बिक्री', en: 'Revenue' },
                { id: 'orders', ne: 'अर्डर', en: 'Orders' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetricView(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  metricView === opt.id
                    ? 'bg-white text-[#18181B] shadow-sm'
                    : 'text-[#1F2937] hover:text-[#18181B]'
                }`}
              >
                {lang === 'ne' ? opt.ne : opt.en}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inline KPI Strip + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 pb-2 border-b border-[#F3F4F6] text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 tabular-nums">
          <div>
            <span className="text-[#4B5563] mr-1.5">{lang === 'ne' ? '१४ दिनको बिक्री:' : '14d Revenue:'}</span>
            <span className="font-bold text-[#0F6B46]">{formatNPR(totalRevenue14d, lang)}</span>
          </div>
          <div>
            <span className="text-[#4B5563] mr-1.5">{lang === 'ne' ? 'जम्मा अर्डर:' : 'Orders:'}</span>
            <span className="font-bold text-[#1D4E89]">
              {lang === 'ne' ? toNepaliDigits(totalOrders14d) : totalOrders14d}
            </span>
          </div>
          {totalOrders14d > 0 && (
            <div>
              <span className="text-[#4B5563] mr-1.5">{lang === 'ne' ? 'औसत अर्डर:' : 'Avg Order:'}</span>
              <span className="font-semibold text-[#18181B]">{formatNPR(avgOrderValue, lang)}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-4 text-xs text-[#1F2937]">
          {metricView !== 'orders' && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3 h-0.5 bg-[#0F6B46] inline-block" aria-hidden="true" />
              {lang === 'ne' ? 'दैनिक बिक्री (रु.)' : 'Revenue (NPR)'}
            </span>
          )}
          {metricView !== 'revenue' && (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3 h-0.5 bg-[#1D4E89] inline-block" aria-hidden="true" />
              {lang === 'ne' ? 'दैनिक अर्डर संख्या' : 'Daily Orders'}
            </span>
          )}
        </div>
      </div>

      {/* Recharts Line Chart */}
      {chartData.length === 0 ? (
        <div className="py-10 text-center space-y-2">
          <p className="text-xs text-[#4B5563]">
            {lang === 'ne' ? 'अहिलेसम्म बिक्री डाटा उपलब्ध छैन।' : 'No sales timeline available yet.'}
          </p>
        </div>
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#F3F4F6" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="axisLabel"
                tick={{ fontSize: 11, fill: '#4B5563' }}
                axisLine={{ stroke: '#E5E7EB' }}
                tickLine={false}
                minTickGap={16}
              />
              {metricView !== 'orders' && (
                <YAxis
                  yAxisId="revenue"
                  orientation="left"
                  width={56}
                  tickFormatter={(val) => formatCompactRevenue(Number(val), lang)}
                  tick={{ fontSize: 11, fill: '#4B5563' }}
                  axisLine={false}
                  tickLine={false}
                />
              )}
              {metricView !== 'revenue' && (
                <YAxis
                  yAxisId="orders"
                  orientation={metricView === 'orders' ? 'left' : 'right'}
                  width={36}
                  allowDecimals={false}
                  tickFormatter={(val) => (lang === 'ne' ? toNepaliDigits(val) : String(val))}
                  tick={{ fontSize: 11, fill: '#1D4E89' }}
                  axisLine={false}
                  tickLine={false}
                />
              )}
              <Tooltip
                content={<SalesTooltipContent lang={lang} />}
                cursor={{ stroke: '#D1D5DB', strokeWidth: 1, strokeDasharray: '4 4' }}
              />
              {metricView !== 'orders' && (
                <Line
                  yAxisId="revenue"
                  type="monotone"
                  dataKey="revenue"
                  name={lang === 'ne' ? 'दैनिक बिक्री' : 'Revenue'}
                  stroke="#0F6B46"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: '#0F6B46', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: '#0F6B46', stroke: '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={!prefersReducedMotion}
                />
              )}
              {metricView !== 'revenue' && (
                <Line
                  yAxisId="orders"
                  type="monotone"
                  dataKey="order_count"
                  name={lang === 'ne' ? 'अर्डर संख्या' : 'Orders'}
                  stroke="#1D4E89"
                  strokeWidth={2.25}
                  strokeDasharray={metricView === 'both' ? '5 3' : undefined}
                  dot={{ r: 2.5, fill: '#1D4E89', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: '#1D4E89', stroke: '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={!prefersReducedMotion}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Empty activity notice */}
      {totalOrders14d === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#1F2937] bg-[#FAFAFA] border border-[#E5E7EB] rounded-lg px-3 py-2">
          <span>
            {(salesMeta?.olderOrdersCount || 0) > 0
              ? lang === 'ne'
                ? `पछिल्लो १४ दिनमा नयाँ अर्डर छैन (पहिलेका ${toNepaliDigits(salesMeta?.olderOrdersCount || 0)} अर्डरहरू बिक्री प्रतिवेदन ट्याबमा उपलब्ध छन्)।`
                : `No orders in the past 14 days (${salesMeta?.olderOrdersCount} older order(s) are available in Sales Reports).`
              : lang === 'ne'
              ? 'अहिलेसम्म ग्राहकबाट अर्डर आएको छैन — उत्पादन प्रकाशित भएपछि यहाँ दैनिक अर्डर र बिक्री ग्राफ देखिनेछ।'
              : 'No customer orders placed yet — daily order counts and revenue trends will populate automatically as orders arrive.'}
          </span>
          {(salesMeta?.olderOrdersCount || 0) > 0 && onOpenReports ? (
            <Button type="button" size="sm" variant="outline" onClick={onOpenReports}>
              {lang === 'ne' ? 'प्रतिवेदन हेर्नुहोस्' : 'View Reports'}
            </Button>
          ) : onOpenProducts ? (
            <Button type="button" size="sm" variant="outline" onClick={onOpenProducts}>
              {lang === 'ne' ? 'उत्पादन थप्नुहोस्' : 'Manage Products'}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
