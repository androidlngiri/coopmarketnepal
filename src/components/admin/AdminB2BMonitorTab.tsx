import { useEffect, useState } from 'react';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/utils';
import { formatDateBS, formatNPR, toNepaliDigits } from '../../lib/bs-date';
import { labelFor, STATUS_LABELS } from '../../lib/i18n';
import { Button } from '../ui/button';
import { toast } from 'sonner';
import { GroupOrdersPanel } from '../b2b/GroupOrdersPanel';

interface AdminB2BOverview {
  metrics: {
    totalQuotations: number;
    totalBulkOrders: number;
    totalNegotiations: number;
    totalConversations: number;
    bulkGrossNpr: number;
  };
  quotations: Array<Record<string, unknown>>;
  bulkOrders: Array<Record<string, unknown>>;
  negotiations: Array<Record<string, unknown>>;
  conversations: Array<Record<string, unknown>>;
  recentRetailOrders: Array<Record<string, unknown>>;
}

export function AdminB2BMonitorTab() {
  const { lang } = useApp();
  const [data, setData] = useState<AdminB2BOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'quotations' | 'bulk' | 'group_orders' | 'negotiations' | 'chats' | 'retail'>('quotations');

  const load = async () => {
    setLoading(true);
    const res = await apiFetch<AdminB2BOverview>('/api/admin/b2b/overview');
    setLoading(false);
    if (res.ok) setData(res.data);
    else toast.error(res.error || 'Failed to load B2B overview');
  };

  useEffect(() => {
    load();
  }, []);

  const exportCsv = () => {
    if (!data) return;
    const rows: string[][] = [['Type', 'Reference', 'Organization', 'Buyer', 'Amount_NPR', 'Status', 'Date']];
    for (const q of data.quotations) {
      rows.push([
        'quotation',
        String(q.quote_number || ''),
        String(q.cooperative_name_en || q.cooperative_name_ne || ''),
        String(q.buyer_name || ''),
        String(q.target_unit_price_npr || ''),
        String(q.status || ''),
        String(q.created_at || ''),
      ]);
    }
    for (const b of data.bulkOrders) {
      rows.push([
        'bulk_order',
        String(b.bulk_order_number || ''),
        String(b.cooperative_name_en || b.cooperative_name_ne || ''),
        String(b.buyer_name || ''),
        String(b.total_npr || ''),
        String(b.status || ''),
        String(b.created_at || ''),
      ]);
    }
    for (const n of data.negotiations) {
      rows.push([
        'negotiation',
        String(n.negotiation_number || ''),
        String(n.cooperative_name_en || n.cooperative_name_ne || ''),
        String(n.buyer_name || ''),
        String(n.agreed_unit_price_npr || n.current_offer_npr || ''),
        String(n.status || ''),
        String(n.created_at || ''),
      ]);
    }
    for (const o of data.recentRetailOrders) {
      rows.push([
        'retail_order',
        String(o.order_number || ''),
        String(o.cooperative_name_en || o.cooperative_name_ne || ''),
        String(o.customer_name || ''),
        String(o.total_npr || ''),
        String(o.status || ''),
        String(o.created_at || ''),
      ]);
    }
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `national-b2b-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-10 text-center text-xs text-[#1F2937]">
        <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
        <span>{lang === 'ne' ? 'राष्ट्रिय B2B विवरण लोड हुँदैछ...' : 'Loading B2B activity...'}</span>
      </div>
    );
  }

  const m = data?.metrics || {
    totalQuotations: 0,
    totalBulkOrders: 0,
    totalNegotiations: 0,
    totalConversations: 0,
    bulkGrossNpr: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E5E7EB] rounded-xl p-5">
        <div>
          <h2 className="font-display text-xl font-bold text-[#18181B]">
            {lang === 'ne' ? 'राष्ट्रिय B2B व्यापार, वार्ता र कारोबार अनुगमन' : 'National B2B Transactions & Trade Monitor'}
          </h2>
          <p className="text-xs text-[#1F2937]">
            {lang === 'ne'
              ? 'कोटेशन (RFQ), थोक अर्डर, मूल्य वार्ता, १:१ संवाद र खुद्रा कारोबारको एकीकृत अनुगमन।'
              : 'Consolidated monitoring across Quotations, Bulk Orders, Direct Negotiations, 1:1 Chat, and Retail Orders.'}
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={load} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {lang === 'ne' ? 'ताजा गर्नुहोस्' : 'Refresh'}
          </Button>
          <Button type="button" size="sm" onClick={exportCsv}>
            <Download className="w-3.5 h-3.5" />
            {lang === 'ne' ? 'CSV निर्यात' : 'Export CSV'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { ne: 'कोटेशन (RFQ)', en: 'Quotations', val: lang === 'ne' ? toNepaliDigits(m.totalQuotations) : m.totalQuotations },
          { ne: 'थोक अर्डर', en: 'Bulk Orders', val: lang === 'ne' ? toNepaliDigits(m.totalBulkOrders) : m.totalBulkOrders },
          { ne: 'मूल्य वार्ता', en: 'Negotiations', val: lang === 'ne' ? toNepaliDigits(m.totalNegotiations) : m.totalNegotiations },
          { ne: '१:१ संवाद', en: '1:1 Chats', val: lang === 'ne' ? toNepaliDigits(m.totalConversations) : m.totalConversations },
          { ne: 'थोक कारोबार रकम', en: 'Bulk Volume', val: formatNPR(m.bulkGrossNpr, lang) },
        ].map((card) => (
          <div key={card.en} className="bg-white border border-[#E5E7EB] rounded-xl p-4">
            <p className="text-xs text-[#1F2937]">{lang === 'ne' ? card.ne : card.en}</p>
            <p className="text-lg font-bold text-[#18181B] tabular-nums mt-1">{card.val}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-2 border-b border-[#E5E7EB] overflow-x-auto">
        {[
          { id: 'quotations', ne: 'कोटेशन', en: 'Quotations', count: data?.quotations.length || 0 },
          { id: 'bulk', ne: 'थोक अर्डर', en: 'Bulk Orders', count: data?.bulkOrders.length || 0 },
          { id: 'group_orders', ne: 'सामूहिक अर्डर', en: 'Group Orders', count: null },
          { id: 'negotiations', ne: 'वार्ता', en: 'Negotiations', count: data?.negotiations.length || 0 },
          { id: 'chats', ne: '१:१ च्याट', en: '1:1 Chats', count: data?.conversations.length || 0 },
          { id: 'retail', ne: 'खुद्रा लेजर', en: 'Retail Orders', count: data?.recentRetailOrders.length || 0 },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-4 py-2 text-xs font-medium border-b-2 whitespace-nowrap cursor-pointer ${
              subTab === t.id ? 'border-[#0F6B46] text-[#18181B]' : 'border-transparent text-[#1F2937]'
            }`}
          >
            {lang === 'ne' ? t.ne : t.en}
            {t.count !== null ? ` (${lang === 'ne' ? toNepaliDigits(t.count) : t.count})` : ''}
          </button>
        ))}
      </div>

      {subTab === 'group_orders' ? (
        <GroupOrdersPanel scope="admin" onOrderCreated={load} />
      ) : (
      <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-x-auto">
        {subTab === 'quotations' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563] bg-[#FAFAFA]">
                <th className="p-3">RFQ #</th>
                <th className="p-3">{lang === 'ne' ? 'संस्था' : 'Organization'}</th>
                <th className="p-3">{lang === 'ne' ? 'क्रेता' : 'Buyer'}</th>
                <th className="p-3">{lang === 'ne' ? 'विषय र परिमाण' : 'Item & Qty'}</th>
                <th className="p-3">{lang === 'ne' ? 'स्थिति' : 'Status'}</th>
                <th className="p-3 text-right">{lang === 'ne' ? 'मिति' : 'Date'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6]">
              {(data?.quotations || []).map((q) => (
                <tr key={String(q.id)}>
                  <td className="p-3 font-mono">{String(q.quote_number)}</td>
                  <td className="p-3 font-medium">{lang === 'ne' ? String(q.cooperative_name_ne || '') : String(q.cooperative_name_en || '')}</td>
                  <td className="p-3">{String(q.buyer_name || '-')}</td>
                  <td className="p-3">
                    {String(q.title)} ({String(q.requested_qty)} {String(q.unit_label || '')})
                  </td>
                  <td className="p-3 font-semibold text-[#0F6B46]">{labelFor(STATUS_LABELS, String(q.status), lang)}</td>
                  <td className="p-3 text-right tabular-nums text-[#4B5563]">{formatDateBS(String(q.created_at), lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {subTab === 'bulk' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563] bg-[#FAFAFA]">
                <th className="p-3">BULK #</th>
                <th className="p-3">{lang === 'ne' ? 'संस्था' : 'Organization'}</th>
                <th className="p-3">{lang === 'ne' ? 'क्रेता' : 'Buyer'}</th>
                <th className="p-3">{lang === 'ne' ? 'वस्तु र परिमाण' : 'Item & Qty'}</th>
                <th className="p-3 text-right">{lang === 'ne' ? 'रकम' : 'Total'}</th>
                <th className="p-3">{lang === 'ne' ? 'स्थिति' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6]">
              {(data?.bulkOrders || []).map((b) => (
                <tr key={String(b.id)}>
                  <td className="p-3 font-mono">{String(b.bulk_order_number)}</td>
                  <td className="p-3 font-medium">{lang === 'ne' ? String(b.cooperative_name_ne || '') : String(b.cooperative_name_en || '')}</td>
                  <td className="p-3">{String(b.buyer_name || '-')}</td>
                  <td className="p-3">
                    {String(b.item_title)} ({String(b.quantity)} {String(b.unit_label || '')})
                  </td>
                  <td className="p-3 text-right tabular-nums font-semibold">{formatNPR(Number(b.total_npr || 0), lang)}</td>
                  <td className="p-3 font-semibold text-[#0F6B46]">{labelFor(STATUS_LABELS, String(b.status), lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {subTab === 'negotiations' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563] bg-[#FAFAFA]">
                <th className="p-3">NEG #</th>
                <th className="p-3">{lang === 'ne' ? 'संस्था' : 'Organization'}</th>
                <th className="p-3">{lang === 'ne' ? 'क्रेता' : 'Buyer'}</th>
                <th className="p-3">{lang === 'ne' ? 'विषय' : 'Subject'}</th>
                <th className="p-3 text-right">{lang === 'ne' ? 'सहमति / हालको दर' : 'Rate'}</th>
                <th className="p-3">{lang === 'ne' ? 'स्थिति' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6]">
              {(data?.negotiations || []).map((n) => (
                <tr key={String(n.id)}>
                  <td className="p-3 font-mono">{String(n.negotiation_number)}</td>
                  <td className="p-3 font-medium">{lang === 'ne' ? String(n.cooperative_name_ne || '') : String(n.cooperative_name_en || '')}</td>
                  <td className="p-3">{String(n.buyer_name || '-')}</td>
                  <td className="p-3">{String(n.subject)}</td>
                  <td className="p-3 text-right tabular-nums font-semibold">
                    {formatNPR(Number(n.agreed_unit_price_npr || n.current_offer_npr || 0), lang)}
                  </td>
                  <td className="p-3 font-semibold text-[#0F6B46]">{labelFor(STATUS_LABELS, String(n.status), lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {subTab === 'chats' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563] bg-[#FAFAFA]">
                <th className="p-3">{lang === 'ne' ? 'संस्था' : 'Organization'}</th>
                <th className="p-3">{lang === 'ne' ? 'क्रेता' : 'Buyer'}</th>
                <th className="p-3">{lang === 'ne' ? 'विषय' : 'Subject'}</th>
                <th className="p-3 text-right">{lang === 'ne' ? 'अन्तिम सन्देश' : 'Last Activity'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6]">
              {(data?.conversations || []).map((c) => (
                <tr key={String(c.id)}>
                  <td className="p-3 font-medium">{lang === 'ne' ? String(c.cooperative_name_ne || '') : String(c.cooperative_name_en || '')}</td>
                  <td className="p-3">{String(c.buyer_name || '-')}</td>
                  <td className="p-3">{String(c.subject || '-')}</td>
                  <td className="p-3 text-right tabular-nums text-[#4B5563]">{formatDateBS(String(c.last_message_at), lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {subTab === 'retail' && (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-left text-[#4B5563] bg-[#FAFAFA]">
                <th className="p-3">Order #</th>
                <th className="p-3">{lang === 'ne' ? 'संस्था' : 'Organization'}</th>
                <th className="p-3">{lang === 'ne' ? 'ग्राहक' : 'Customer'}</th>
                <th className="p-3 text-right">{lang === 'ne' ? 'जम्मा रकम' : 'Total'}</th>
                <th className="p-3">{lang === 'ne' ? 'स्थिति' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6]">
              {(data?.recentRetailOrders || []).map((o) => (
                <tr key={String(o.id)}>
                  <td className="p-3 font-mono">{String(o.order_number)}</td>
                  <td className="p-3 font-medium">{lang === 'ne' ? String(o.cooperative_name_ne || '') : String(o.cooperative_name_en || '')}</td>
                  <td className="p-3">{String(o.customer_name || '-')}</td>
                  <td className="p-3 text-right tabular-nums font-semibold">{formatNPR(Number(o.total_npr || 0), lang)}</td>
                  <td className="p-3">{labelFor(STATUS_LABELS, String(o.status), lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      )}
    </div>
  );
}
