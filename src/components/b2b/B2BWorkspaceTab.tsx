import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  MessageSquare,
  PackageCheck,
  Quote,
  Receipt,
  Scale,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/utils';
import { formatDateBS, formatNPR, toNepaliDigits } from '../../lib/bs-date';
import { labelFor, STATUS_LABELS } from '../../lib/i18n';
import { useB2BRealtime } from '../../lib/b2b-realtime';
import { B2BChatPanel } from './B2BChatPanel';
import { GroupOrdersPanel } from './GroupOrdersPanel';
import { Input, Textarea } from '../ui/input';
import { Button } from '../ui/button';
import { toast } from 'sonner';

interface B2BWorkspaceTabProps {
  scope: 'buyer' | 'seller';
}

interface QuotationItem {
  id: string;
  quote_number: string;
  title: string;
  requested_qty: number;
  unit_label: string;
  target_unit_price_npr: number | null;
  quality_requirements: string | null;
  delivery_province: string | null;
  delivery_district: string | null;
  delivery_address: string | null;
  expected_delivery_date: string | null;
  status: string;
  created_at: string;
  cooperative?: { id: string; name_ne: string; name_en: string; district?: string } | null;
  buyer?: { id: string; full_name: string; phone?: string | null } | null;
  responses: Array<{
    id: string;
    unit_price_npr: number;
    offered_qty: number;
    transportation_cost_npr: number;
    total_estimated_npr: number;
    delivery_schedule: string;
    payment_terms: string | null;
    commercial_terms: string | null;
    validity_days: number;
    status: string;
    created_at: string;
  }>;
}

interface BulkOrderItem {
  id: string;
  bulk_order_number: string;
  item_title: string;
  quantity: number;
  unit_label: string;
  proposed_unit_price_npr: number;
  agreed_unit_price_npr: number | null;
  transport_cost_npr: number;
  total_npr: number;
  quality_requirements: string | null;
  delivery_province: string;
  delivery_district: string;
  delivery_address: string;
  expected_delivery_date: string | null;
  tracking_reference: string | null;
  delivery_tracking_notes: string | null;
  status: string;
  created_at: string;
  cooperative?: { id: string; name_ne: string; name_en: string; district?: string } | null;
  buyer?: { id: string; full_name: string; phone?: string | null } | null;
  proposals: Array<{
    id: string;
    actor_side: 'buyer' | 'seller';
    proposed_qty: number;
    proposed_unit_price_npr: number;
    proposed_transport_cost_npr: number;
    proposed_delivery_date: string | null;
    message: string | null;
    decision: string;
    created_at: string;
  }>;
}

interface NegotiationItem {
  id: string;
  negotiation_number: string;
  subject: string;
  unit_label: string;
  initial_price_npr: number;
  current_price_npr: number;
  agreed_price_npr: number | null;
  quantity: number;
  agreed_quantity: number | null;
  commercial_terms: string | null;
  agreed_commercial_terms: string | null;
  last_offer_by: string;
  status: string;
  created_at: string;
  cooperative?: { id: string; name_ne: string; name_en: string } | null;
  buyer?: { id: string; full_name: string; phone?: string | null } | null;
  offers: Array<{
    id: string;
    sender_side: 'buyer' | 'seller';
    offered_unit_price_npr: number;
    offered_quantity: number;
    delivery_terms: string | null;
    payment_terms: string | null;
    transport_terms: string | null;
    message: string | null;
    offer_status: string;
    created_at: string;
  }>;
}

interface TransactionEntry {
  id: string;
  kind: 'retail_order' | 'bulk_order' | 'quotation' | 'negotiation';
  reference: string;
  title: string;
  counterparty_ne: string;
  counterparty_en: string;
  amount_npr: number | null;
  status: string;
  created_at: string;
}

type SubTab = 'quotations' | 'bulk_orders' | 'group_orders' | 'negotiations' | 'chat' | 'transactions';

export function B2BWorkspaceTab({ scope }: B2BWorkspaceTabProps) {
  const { lang, user } = useApp();
  const [subTab, setSubTab] = useState<SubTab>('quotations');
  const [loading, setLoading] = useState(true);

  const [quotations, setQuotations] = useState<QuotationItem[]>([]);
  const [bulkOrders, setBulkOrders] = useState<BulkOrderItem[]>([]);
  const [negotiations, setNegotiations] = useState<NegotiationItem[]>([]);
  const [transactions, setTransactions] = useState<TransactionEntry[]>([]);
  const [txSummary, setTxSummary] = useState({ retailCount: 0, bulkCount: 0, quotationCount: 0, negotiationCount: 0 });
  const [txFilter, setTxFilter] = useState<'all' | 'retail_order' | 'bulk_order' | 'quotation' | 'negotiation'>('all');

  // Inline action states
  const [quoteRespondId, setQuoteRespondId] = useState<string | null>(null);
  const [quoteForm, setQuoteForm] = useState({
    unitPriceNpr: '',
    offeredQty: '',
    transportationCostNpr: '0',
    deliverySchedule: '',
    paymentTerms: '',
    commercialTerms: '',
    validityDays: '15',
  });

  const [bulkProposeId, setBulkProposeId] = useState<string | null>(null);
  const [bulkProposeForm, setBulkProposeForm] = useState({
    proposedQty: '',
    proposedUnitPriceNpr: '',
    proposedTransportCostNpr: '0',
    proposedDeliveryDate: '',
    message: '',
  });

  const [negOfferId, setNegOfferId] = useState<string | null>(null);
  const [negOfferForm, setNegOfferForm] = useState({
    offeredUnitPriceNpr: '',
    offeredQuantity: '',
    deliveryTerms: '',
    paymentTerms: '',
    transportTerms: '',
    message: '',
  });

  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [qRes, bRes, nRes, tRes] = await Promise.all([
      apiFetch<{ quotations: QuotationItem[] }>(`/api/b2b/quotations?scope=${scope}`),
      apiFetch<{ bulkOrders: BulkOrderItem[] }>(`/api/b2b/bulk-orders?scope=${scope}`),
      apiFetch<{ negotiations: NegotiationItem[] }>(`/api/b2b/negotiations?scope=${scope}`),
      apiFetch<{
        transactions: TransactionEntry[];
        summary: { retailCount: number; bulkCount: number; quotationCount: number; negotiationCount: number };
      }>(`/api/b2b/transactions?scope=${scope}`),
    ]);
    if (qRes.ok) setQuotations(qRes.data.quotations || []);
    if (bRes.ok) setBulkOrders(bRes.data.bulkOrders || []);
    if (nRes.ok) setNegotiations(nRes.data.negotiations || []);
    if (tRes.ok) {
      setTransactions(tRes.data.transactions || []);
      if (tRes.data.summary) setTxSummary(tRes.data.summary);
    }
    setLoading(false);
  }, [scope]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const rooms = [
    user?.id ? `user:${user.id}` : '',
    user?.cooperative_id ? `coop:${user.cooperative_id}` : '',
  ].filter(Boolean);

  useB2BRealtime({
    enabled: Boolean(user),
    rooms,
    pollMs: 8000,
    onEvent: () => {
      loadAll();
    },
    onFallbackTick: () => {
      loadAll();
    },
  });

  // --- Quotation Handlers ---
  const handleSubmitQuoteResponse = async (e: React.FormEvent, quotationId: string) => {
    e.preventDefault();
    setBusyId(quotationId);
    const res = await apiFetch(`/api/b2b/quotations/${quotationId}/respond`, {
      method: 'POST',
      body: JSON.stringify(quoteForm),
    });
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error || 'कोटेशन पठाउन सकिएन।');
      return;
    }
    toast.success(lang === 'ne' ? 'कोटेशन दरभाउ पठाइयो!' : 'Quotation sent!');
    setQuoteRespondId(null);
    loadAll();
  };

  const handleQuotationDecision = async (quotationId: string, decision: 'accept' | 'reject', convertToBulkOrder = false, responseId?: string) => {
    setBusyId(quotationId);
    const res = await apiFetch<{ bulkOrder?: unknown }>(`/api/b2b/quotations/${quotationId}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, convertToBulkOrder, responseId }),
    });
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error || 'निर्णय सुरक्षित गर्न सकिएन।');
      return;
    }
    toast.success(
      convertToBulkOrder
        ? lang === 'ne'
          ? 'कोटेशन स्वीकार गरी थोक अर्डरमा रूपान्तरण गरियो!'
          : 'Quotation accepted & converted to Bulk Order!'
        : lang === 'ne'
        ? 'कोटेशन अद्यावधिक भयो।'
        : 'Quotation updated.'
    );
    loadAll();
  };

  // --- Bulk Order Handlers ---
  const handleSubmitBulkProposal = async (e: React.FormEvent, bulkOrderId: string) => {
    e.preventDefault();
    setBusyId(bulkOrderId);
    const res = await apiFetch(`/api/b2b/bulk-orders/${bulkOrderId}/propose`, {
      method: 'POST',
      body: JSON.stringify({ ...bulkProposeForm, actorSide: scope }),
    });
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error || 'संशोधित प्रस्ताव पठाउन सकिएन।');
      return;
    }
    toast.success(lang === 'ne' ? 'परिमार्जित प्रस्ताव पठाइयो!' : 'Revised proposal submitted!');
    setBulkProposeId(null);
    loadAll();
  };

  const handleBulkStatus = async (bulkOrderId: string, status: string) => {
    setBusyId(bulkOrderId);
    const res = await apiFetch(`/api/b2b/bulk-orders/${bulkOrderId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, actorSide: scope }),
    });
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error || 'स्थिति अद्यावधिक असफल।');
      return;
    }
    toast.success(lang === 'ne' ? 'थोक अर्डर स्थिति अद्यावधिक भयो।' : 'Bulk order updated.');
    loadAll();
  };

  // --- Negotiation Handlers ---
  const handleSendCounterOffer = async (e: React.FormEvent, negId: string) => {
    e.preventDefault();
    setBusyId(negId);
    const res = await apiFetch(`/api/b2b/negotiations/${negId}/offer`, {
      method: 'POST',
      body: JSON.stringify({ ...negOfferForm, senderSide: scope }),
    });
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error || 'काउन्टर प्रस्ताव पठाउन सकिएन।');
      return;
    }
    toast.success(lang === 'ne' ? 'नयाँ प्रस्ताव पठाइयो!' : 'Counteroffer sent!');
    setNegOfferId(null);
    loadAll();
  };

  const handleNegDecision = async (negId: string, decision: 'accept' | 'reject' | 'close', convertToBulkOrder = false) => {
    setBusyId(negId);
    const res = await apiFetch(`/api/b2b/negotiations/${negId}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, convertToBulkOrder, actorSide: scope }),
    });
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error || 'वार्ता निर्णय असफल भयो।');
      return;
    }
    toast.success(
      convertToBulkOrder
        ? lang === 'ne'
          ? 'वार्ता सहमति भई थोक अर्डर बन्यो!'
          : 'Agreed and converted to Bulk Order!'
        : lang === 'ne'
        ? 'वार्ता स्थिति अद्यावधिक भयो।'
        : 'Negotiation updated.'
    );
    loadAll();
  };

  // --- CSV Export for Integrated Transactions ---
  const exportTransactionsCsv = () => {
    const filtered = txFilter === 'all' ? transactions : transactions.filter((t) => t.kind === txFilter);
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Reference', 'Type', 'Title', 'Counterparty', 'Amount_NPR', 'Status', 'Created_At'];
    const rows = filtered.map((r) => [
      r.reference,
      r.kind,
      r.title,
      lang === 'ne' ? r.counterparty_ne : r.counterparty_en,
      r.amount_npr ?? '',
      r.status,
      r.created_at,
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((row) => row.map(escape).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `b2b-transactions-${scope}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleTx = txFilter === 'all' ? transactions : transactions.filter((t) => t.kind === txFilter);

  return (
    <div className="space-y-6">
      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-[#F3F4F6] rounded-lg w-fit">
        {[
          { id: 'quotations', ne: 'कोटेशन (RFQ)', en: 'Quotations', count: quotations.length, icon: Quote },
          { id: 'bulk_orders', ne: 'थोक अर्डर', en: 'Bulk Orders', count: bulkOrders.length, icon: PackageCheck },
          { id: 'group_orders', ne: 'सामूहिक अर्डर', en: 'Group Orders', count: null, icon: Users },
          { id: 'negotiations', ne: 'मूल्य वार्ता', en: 'Negotiations', count: negotiations.length, icon: Scale },
          { id: 'chat', ne: '१:१ प्रत्यक्ष संवाद', en: '1:1 Live Chat', count: null, icon: MessageSquare },
          { id: 'transactions', ne: 'एकीकृत कारोबार खाता', en: 'Transactions Ledger', count: transactions.length, icon: Receipt },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id as SubTab)}
              className={`px-3 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                subTab === item.id ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#1F2937] hover:text-[#18181B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>
                {lang === 'ne' ? item.ne : item.en}
                {item.count !== null ? ` (${lang === 'ne' ? toNepaliDigits(item.count) : item.count})` : ''}
              </span>
            </button>
          );
        })}
      </div>

      {loading && subTab !== 'chat' && subTab !== 'group_orders' ? (
        <div className="h-40 rounded-xl bg-[#F3F4F6] animate-pulse" />
      ) : null}

      {/* 0. Group Demand Pool (सामूहिक अर्डर) */}
      {subTab === 'group_orders' && (
        <GroupOrdersPanel scope={scope} onOrderCreated={loadAll} />
      )}

      {/* 1. Quotations */}
      {subTab === 'quotations' && !loading && (
        <div className="space-y-4">
          {quotations.length === 0 ? (
            <div className="p-10 text-center bg-white border border-[#E5E7EB] rounded-xl text-sm text-[#1F2937]">
              {lang === 'ne'
                ? 'अहिलेसम्म कुनै कोटेशन अनुरोध वा जवाफ छैन।'
                : 'No B2B quotations yet.'}
            </div>
          ) : (
            quotations.map((q) => {
              const latestResp = q.responses[0];
              const isOpenForm = quoteRespondId === q.id;
              return (
                <div key={q.id} className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[#4B5563]">
                        <span className="font-mono">{q.quote_number}</span>
                        <span>·</span>
                        <span>{formatDateBS(q.created_at, lang)}</span>
                        <span>·</span>
                        <span className="font-semibold text-[#0F6B46]">
                          {labelFor(STATUS_LABELS, q.status, lang)}
                        </span>
                      </div>
                      <h3 className="font-semibold text-base text-[#18181B] mt-1">{q.title}</h3>
                      <p className="text-xs text-[#1F2937] mt-0.5 tabular-nums">
                        {scope === 'seller'
                          ? `${lang === 'ne' ? 'क्रेता:' : 'Buyer:'} ${q.buyer?.full_name || 'Buyer'}`
                          : `${lang === 'ne' ? 'संस्था:' : 'Supplier:'} ${lang === 'ne' ? q.cooperative?.name_ne : q.cooperative?.name_en}`}
                        {' · '}
                        {lang === 'ne' ? 'परिमाण:' : 'Qty:'} {lang === 'ne' ? toNepaliDigits(q.requested_qty) : q.requested_qty} {q.unit_label}
                        {q.target_unit_price_npr ? ` · Target: ${formatNPR(q.target_unit_price_npr, lang)}` : ''}
                      </p>
                      {q.quality_requirements && (
                        <p className="text-xs text-[#1F2937] mt-1">
                          {lang === 'ne' ? 'गुणस्तर सर्त:' : 'Specs:'} {q.quality_requirements}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {scope === 'seller' && !['accepted', 'rejected', 'converted'].includes(q.status) && (
                        <Button
                          size="sm"
                          onClick={() => {
                            setQuoteRespondId(isOpenForm ? null : q.id);
                            setQuoteForm({
                              unitPriceNpr: String(q.target_unit_price_npr || latestResp?.unit_price_npr || ''),
                              offeredQty: String(q.requested_qty),
                              transportationCostNpr: String(latestResp?.transportation_cost_npr ?? '0'),
                              deliverySchedule: latestResp?.delivery_schedule || '',
                              paymentTerms: latestResp?.payment_terms || '',
                              commercialTerms: latestResp?.commercial_terms || '',
                              validityDays: String(latestResp?.validity_days || '15'),
                            });
                          }}
                        >
                          {latestResp
                            ? lang === 'ne'
                              ? 'संशोधित कोटेशन पठाउनुहोस्'
                              : 'Send Revised Quote'
                            : lang === 'ne'
                            ? 'कोटेशन दरभाउ पठाउनुहोस्'
                            : 'Submit Quote'}
                        </Button>
                      )}

                      {scope === 'buyer' && ['quoted', 'revised'].includes(q.status) && latestResp && (
                        <>
                          <Button
                            size="sm"
                            disabled={busyId === q.id}
                            onClick={() => handleQuotationDecision(q.id, 'accept', true, latestResp.id)}
                          >
                            {busyId === q.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                            {lang === 'ne' ? 'स्वीकार गरी थोक अर्डर बनाउनुहोस्' : 'Accept & Convert to Bulk Order'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === q.id}
                            onClick={() => handleQuotationDecision(q.id, 'reject', false, latestResp.id)}
                          >
                            <XCircle className="w-3.5 h-3.5 text-[#DC2626]" />
                            {lang === 'ne' ? 'अस्वीकार' : 'Reject'}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {q.responses.length > 0 && (
                    <div className="overflow-x-auto border-t border-[#E5E7EB] pt-3">
                      <table className="w-full text-xs text-left">
                        <thead className="text-[#4B5563] border-b border-[#F3F4F6]">
                          <tr>
                            <th className="py-1.5 pr-3">{lang === 'ne' ? 'प्रति एकाइ दर' : 'Unit Rate'}</th>
                            <th className="py-1.5 pr-3">{lang === 'ne' ? 'परिमाण' : 'Offered Qty'}</th>
                            <th className="py-1.5 pr-3">{lang === 'ne' ? 'ढुवानी खर्च' : 'Transport'}</th>
                            <th className="py-1.5 pr-3">{lang === 'ne' ? 'कुल अनुमानित' : 'Total Est.'}</th>
                            <th className="py-1.5 pr-3">{lang === 'ne' ? 'डेलिभरी तालिका' : 'Schedule'}</th>
                            <th className="py-1.5">{lang === 'ne' ? 'स्थिति' : 'Status'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F3F4F6] tabular-nums">
                          {q.responses.map((resp) => (
                            <tr key={resp.id}>
                              <td className="py-2 pr-3 font-semibold text-[#18181B]">{formatNPR(resp.unit_price_npr, lang)}</td>
                              <td className="py-2 pr-3">{lang === 'ne' ? toNepaliDigits(resp.offered_qty) : resp.offered_qty} {q.unit_label}</td>
                              <td className="py-2 pr-3">{formatNPR(resp.transportation_cost_npr, lang)}</td>
                              <td className="py-2 pr-3 font-semibold text-[#0F6B46]">{formatNPR(resp.total_estimated_npr, lang)}</td>
                              <td className="py-2 pr-3 text-[#1F2937]">{resp.delivery_schedule}</td>
                              <td className="py-2 text-[#0F6B46]">{labelFor(STATUS_LABELS, resp.status, lang)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {isOpenForm && (
                    <form onSubmit={(e) => handleSubmitQuoteResponse(e, q.id)} className="p-4 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] space-y-3">
                      <p className="text-xs font-semibold text-[#18181B]">
                        {lang === 'ne' ? 'विक्रेता कोटेशन विवरण भर्नुहोस्' : 'Submit Seller Quotation Terms'}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <Input
                          type="number"
                          required
                          step="0.01"
                          placeholder={lang === 'ne' ? 'प्रति एकाइ दर (रु.) *' : 'Unit Price NPR *'}
                          value={quoteForm.unitPriceNpr}
                          onChange={(e) => setQuoteForm({ ...quoteForm, unitPriceNpr: e.target.value })}
                        />
                        <Input
                          type="number"
                          required
                          step="0.01"
                          placeholder={lang === 'ne' ? 'उपलब्ध परिमाण *' : 'Offered Qty *'}
                          value={quoteForm.offeredQty}
                          onChange={(e) => setQuoteForm({ ...quoteForm, offeredQty: e.target.value })}
                        />
                        <Input
                          type="number"
                          min="0"
                          placeholder={lang === 'ne' ? 'ढुवानी खर्च (रु.)' : 'Transport NPR'}
                          value={quoteForm.transportationCostNpr}
                          onChange={(e) => setQuoteForm({ ...quoteForm, transportationCostNpr: e.target.value })}
                        />
                        <Input
                          required
                          placeholder={lang === 'ne' ? 'डेलिभरी समय (जस्तै: ७ दिन) *' : 'Delivery Schedule *'}
                          value={quoteForm.deliverySchedule}
                          onChange={(e) => setQuoteForm({ ...quoteForm, deliverySchedule: e.target.value })}
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                          placeholder={lang === 'ne' ? 'भुक्तानी सर्त' : 'Payment Terms'}
                          value={quoteForm.paymentTerms}
                          onChange={(e) => setQuoteForm({ ...quoteForm, paymentTerms: e.target.value })}
                        />
                        <Input
                          placeholder={lang === 'ne' ? 'व्यावसायिक / गुणस्तर सर्त' : 'Commercial Terms'}
                          value={quoteForm.commercialTerms}
                          onChange={(e) => setQuoteForm({ ...quoteForm, commercialTerms: e.target.value })}
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => setQuoteRespondId(null)}>
                          {lang === 'ne' ? 'बन्द' : 'Cancel'}
                        </Button>
                        <Button type="submit" size="sm" disabled={busyId === q.id}>
                          {lang === 'ne' ? 'कोटेशन पठाउनुहोस्' : 'Submit Quote'}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 2. Bulk Orders */}
      {subTab === 'bulk_orders' && !loading && (
        <div className="space-y-4">
          {bulkOrders.length === 0 ? (
            <div className="p-10 text-center bg-white border border-[#E5E7EB] rounded-xl text-sm text-[#1F2937]">
              {lang === 'ne' ? 'अहिलेसम्म कुनै थोक अर्डर छैन।' : 'No bulk orders yet.'}
            </div>
          ) : (
            bulkOrders.map((bo) => {
              const isProposing = bulkProposeId === bo.id;
              return (
                <div key={bo.id} className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                        <span className="font-mono">{bo.bulk_order_number}</span>
                        <span>·</span>
                        <span>{formatDateBS(bo.created_at, lang)}</span>
                        <span>·</span>
                        <span className="font-semibold text-[#0F6B46]">{labelFor(STATUS_LABELS, bo.status, lang)}</span>
                      </div>
                      <h3 className="font-semibold text-base text-[#18181B] mt-1">{bo.item_title}</h3>
                      <p className="text-xs text-[#1F2937] tabular-nums mt-0.5">
                        {scope === 'seller'
                          ? `${lang === 'ne' ? 'क्रेता:' : 'Buyer:'} ${bo.buyer?.full_name || 'Buyer'}`
                          : `${lang === 'ne' ? 'संस्था:' : 'Supplier:'} ${lang === 'ne' ? bo.cooperative?.name_ne : bo.cooperative?.name_en}`}
                        {' · '}
                        {lang === 'ne' ? toNepaliDigits(bo.quantity) : bo.quantity} {bo.unit_label} @{' '}
                        {formatNPR(bo.agreed_unit_price_npr ?? bo.proposed_unit_price_npr, lang)} ={' '}
                        <strong className="text-[#18181B]">{formatNPR(bo.total_npr, lang)}</strong>
                      </p>
                      <p className="text-xs text-[#4B5563] mt-1">
                        {lang === 'ne' ? 'डेलिभरी:' : 'Delivery:'} {bo.delivery_address}, {bo.delivery_district}
                        {bo.expected_delivery_date ? ` · ${bo.expected_delivery_date}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {!['rejected', 'cancelled', 'delivered'].includes(bo.status) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setBulkProposeId(isProposing ? null : bo.id);
                            setBulkProposeForm({
                              proposedQty: String(bo.quantity),
                              proposedUnitPriceNpr: String(bo.proposed_unit_price_npr),
                              proposedTransportCostNpr: String(bo.transport_cost_npr || 0),
                              proposedDeliveryDate: bo.expected_delivery_date || '',
                              message: '',
                            });
                          }}
                        >
                          {lang === 'ne' ? 'संशोधित प्रस्ताव' : 'Revise Proposal'}
                        </Button>
                      )}

                      {scope === 'seller' && ['pending', 'buyer_revised'].includes(bo.status) && (
                        <>
                          <Button size="sm" disabled={busyId === bo.id} onClick={() => handleBulkStatus(bo.id, 'accepted')}>
                            {lang === 'ne' ? 'स्वीकार गर्नुहोस्' : 'Accept Order'}
                          </Button>
                          <Button size="sm" variant="outline" disabled={busyId === bo.id} onClick={() => handleBulkStatus(bo.id, 'rejected')}>
                            {lang === 'ne' ? 'अस्वीकार' : 'Reject'}
                          </Button>
                        </>
                      )}

                      {scope === 'buyer' && bo.status === 'seller_revised' && (
                        <Button size="sm" disabled={busyId === bo.id} onClick={() => handleBulkStatus(bo.id, 'accepted')}>
                          {lang === 'ne' ? 'संशोधित प्रस्ताव स्वीकार' : 'Accept Revision'}
                        </Button>
                      )}

                      {scope === 'seller' && bo.status === 'accepted' && (
                        <Button size="sm" disabled={busyId === bo.id} onClick={() => handleBulkStatus(bo.id, 'in_production')}>
                          {lang === 'ne' ? 'उत्पादन/तयारी सुरु' : 'Mark In Production'}
                        </Button>
                      )}
                      {scope === 'seller' && bo.status === 'in_production' && (
                        <Button size="sm" disabled={busyId === bo.id} onClick={() => handleBulkStatus(bo.id, 'dispatched')}>
                          {lang === 'ne' ? 'ढुवानी पठाइयो' : 'Mark Dispatched'}
                        </Button>
                      )}
                      {scope === 'seller' && bo.status === 'dispatched' && (
                        <Button size="sm" disabled={busyId === bo.id} onClick={() => handleBulkStatus(bo.id, 'delivered')}>
                          {lang === 'ne' ? 'डेलिभरी सम्पन्न' : 'Mark Delivered'}
                        </Button>
                      )}
                    </div>
                  </div>

                  {bo.proposals.length > 0 && (
                    <div className="border-t border-[#E5E7EB] pt-3 space-y-1.5 text-xs">
                      <p className="font-semibold text-[#18181B]">
                        {lang === 'ne' ? 'प्रस्ताव तथा स्थिति इतिहास' : 'Proposal & Status History'}
                      </p>
                      <div className="space-y-1">
                        {bo.proposals.map((p) => (
                          <div key={p.id} className="flex flex-wrap justify-between gap-2 text-[#1F2937] tabular-nums">
                            <span>
                              <strong className="text-[#18181B]">{p.actor_side === 'seller' ? (lang === 'ne' ? 'विक्रेता' : 'Seller') : (lang === 'ne' ? 'क्रेता' : 'Buyer')}</strong>
                              {' · '}
                              {lang === 'ne' ? toNepaliDigits(p.proposed_qty) : p.proposed_qty} {bo.unit_label} @{' '}
                              {formatNPR(p.proposed_unit_price_npr, lang)}
                              {p.message ? ` — ${p.message}` : ''}
                            </span>
                            <span className="text-xs text-[#4B5563]">{formatDateBS(p.created_at, lang)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {isProposing && (
                    <form onSubmit={(e) => handleSubmitBulkProposal(e, bo.id)} className="p-4 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <Input
                          type="number"
                          required
                          step="0.01"
                          placeholder={lang === 'ne' ? 'परिमाण' : 'Quantity'}
                          value={bulkProposeForm.proposedQty}
                          onChange={(e) => setBulkProposeForm({ ...bulkProposeForm, proposedQty: e.target.value })}
                        />
                        <Input
                          type="number"
                          required
                          step="0.01"
                          placeholder={lang === 'ne' ? 'प्रति एकाइ दर' : 'Unit Price'}
                          value={bulkProposeForm.proposedUnitPriceNpr}
                          onChange={(e) => setBulkProposeForm({ ...bulkProposeForm, proposedUnitPriceNpr: e.target.value })}
                        />
                        <Input
                          type="number"
                          min="0"
                          placeholder={lang === 'ne' ? 'ढुवानी खर्च' : 'Transport Cost'}
                          value={bulkProposeForm.proposedTransportCostNpr}
                          onChange={(e) => setBulkProposeForm({ ...bulkProposeForm, proposedTransportCostNpr: e.target.value })}
                        />
                        <Input
                          type="date"
                          value={bulkProposeForm.proposedDeliveryDate}
                          onChange={(e) => setBulkProposeForm({ ...bulkProposeForm, proposedDeliveryDate: e.target.value })}
                        />
                      </div>
                      <Textarea
                        placeholder={lang === 'ne' ? 'परिमार्जन कारण वा टिप्पणी' : 'Reason for revised proposal'}
                        value={bulkProposeForm.message}
                        onChange={(e) => setBulkProposeForm({ ...bulkProposeForm, message: e.target.value })}
                        className="min-h-[55px]"
                      />
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => setBulkProposeId(null)}>
                          {lang === 'ne' ? 'बन्द' : 'Cancel'}
                        </Button>
                        <Button type="submit" size="sm" disabled={busyId === bo.id}>
                          {lang === 'ne' ? 'प्रस्ताव पठाउनुहोस्' : 'Send Revision'}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 3. Direct Negotiations */}
      {subTab === 'negotiations' && !loading && (
        <div className="space-y-4">
          {negotiations.length === 0 ? (
            <div className="p-10 text-center bg-white border border-[#E5E7EB] rounded-xl text-sm text-[#1F2937]">
              {lang === 'ne' ? 'अहिलेसम्म कुनै प्रत्यक्ष मूल्य वार्ता छैन।' : 'No active negotiations yet.'}
            </div>
          ) : (
            negotiations.map((n) => {
              const canAcceptLatest = n.last_offer_by !== scope && ['open', 'countered'].includes(n.status);
              const isOffering = negOfferId === n.id;
              return (
                <div key={n.id} className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                        <span className="font-mono">{n.negotiation_number}</span>
                        <span>·</span>
                        <span className="font-semibold text-[#0F6B46]">{labelFor(STATUS_LABELS, n.status, lang)}</span>
                      </div>
                      <h3 className="font-semibold text-base text-[#18181B] mt-1">{n.subject}</h3>
                      <p className="text-xs text-[#1F2937] tabular-nums mt-0.5">
                        {scope === 'seller'
                          ? `${lang === 'ne' ? 'क्रेता:' : 'Buyer:'} ${n.buyer?.full_name || 'Buyer'}`
                          : `${lang === 'ne' ? 'संस्था:' : 'Supplier:'} ${lang === 'ne' ? n.cooperative?.name_ne : n.cooperative?.name_en}`}
                        {' · '}
                        {lang === 'ne' ? 'हालको दर:' : 'Current Offer:'} <strong>{formatNPR(n.agreed_price_npr ?? n.current_price_npr, lang)}</strong> / {n.unit_label}
                        {' · '}
                        {lang === 'ne' ? 'परिमाण:' : 'Qty:'} {lang === 'ne' ? toNepaliDigits(n.agreed_quantity ?? n.quantity) : n.agreed_quantity ?? n.quantity}
                      </p>
                      {(n.agreed_commercial_terms || n.commercial_terms) && (
                        <p className="text-xs text-[#4B5563] mt-1">
                          {lang === 'ne' ? 'सर्तहरू:' : 'Terms:'} {n.agreed_commercial_terms || n.commercial_terms}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {['open', 'countered'].includes(n.status) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setNegOfferId(isOffering ? null : n.id);
                            setNegOfferForm({
                              offeredUnitPriceNpr: String(n.current_price_npr),
                              offeredQuantity: String(n.quantity),
                              deliveryTerms: '',
                              paymentTerms: '',
                              transportTerms: '',
                              message: '',
                            });
                          }}
                        >
                          {lang === 'ne' ? 'काउन्टर प्रस्ताव' : 'Counteroffer'}
                        </Button>
                      )}
                      {canAcceptLatest && (
                        <>
                          <Button size="sm" disabled={busyId === n.id} onClick={() => handleNegDecision(n.id, 'accept', true)}>
                            {lang === 'ne' ? 'स्वीकार गरी थोक अर्डर बनाउनुहोस्' : 'Agree & Convert to Bulk Order'}
                          </Button>
                          <Button size="sm" variant="outline" disabled={busyId === n.id} onClick={() => handleNegDecision(n.id, 'reject', false)}>
                            {lang === 'ne' ? 'अस्वीकार' : 'Reject'}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {n.offers.length > 0 && (
                    <div className="border-t border-[#E5E7EB] pt-3 space-y-1.5 text-xs">
                      {n.offers.map((o) => (
                        <div key={o.id} className="flex flex-wrap justify-between gap-2 text-[#1F2937] tabular-nums">
                          <span>
                            <strong className="text-[#18181B]">{o.sender_side === 'seller' ? (lang === 'ne' ? 'विक्रेता' : 'Seller') : (lang === 'ne' ? 'क्रेता' : 'Buyer')}</strong>
                            {' · '}
                            {formatNPR(o.offered_unit_price_npr, lang)} × {lang === 'ne' ? toNepaliDigits(o.offered_quantity) : o.offered_quantity} {n.unit_label}
                            {o.message ? ` — ${o.message}` : ''}
                          </span>
                          <span className="text-xs text-[#4B5563]">{formatDateBS(o.created_at, lang)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {isOffering && (
                    <form onSubmit={(e) => handleSendCounterOffer(e, n.id)} className="p-4 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <Input
                          type="number"
                          required
                          step="0.01"
                          placeholder={lang === 'ne' ? 'नयाँ प्रस्तावित दर (रु.) *' : 'Counter Rate NPR *'}
                          value={negOfferForm.offeredUnitPriceNpr}
                          onChange={(e) => setNegOfferForm({ ...negOfferForm, offeredUnitPriceNpr: e.target.value })}
                        />
                        <Input
                          type="number"
                          required
                          step="0.01"
                          placeholder={lang === 'ne' ? 'परिमाण *' : 'Quantity *'}
                          value={negOfferForm.offeredQuantity}
                          onChange={(e) => setNegOfferForm({ ...negOfferForm, offeredQuantity: e.target.value })}
                        />
                        <Input
                          placeholder={lang === 'ne' ? 'भुक्तानी सर्त' : 'Payment Terms'}
                          value={negOfferForm.paymentTerms}
                          onChange={(e) => setNegOfferForm({ ...negOfferForm, paymentTerms: e.target.value })}
                        />
                      </div>
                      <Textarea
                        placeholder={lang === 'ne' ? 'सन्देश वा डेलिभरी सर्त' : 'Notes or delivery terms'}
                        value={negOfferForm.message}
                        onChange={(e) => setNegOfferForm({ ...negOfferForm, message: e.target.value })}
                        className="min-h-[55px]"
                      />
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => setNegOfferId(null)}>
                          {lang === 'ne' ? 'बन्द' : 'Cancel'}
                        </Button>
                        <Button type="submit" size="sm" disabled={busyId === n.id}>
                          {lang === 'ne' ? 'प्रस्ताव पठाउनुहोस्' : 'Send Counteroffer'}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 4. 1:1 Direct Chat */}
      {subTab === 'chat' && <B2BChatPanel scope={scope} />}

      {/* 5. Integrated Transactions Ledger */}
      {subTab === 'transactions' && !loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#E5E7EB] rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#E5E7EB] tabular-nums">
            <div className="p-4">
              <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'खुद्रा अर्डर' : 'Retail Orders'}</p>
              <p className="text-xl font-bold text-[#18181B] mt-0.5">
                {lang === 'ne' ? toNepaliDigits(txSummary.retailCount) : txSummary.retailCount}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'थोक अर्डर' : 'Bulk Orders'}</p>
              <p className="text-xl font-bold text-[#18181B] mt-0.5">
                {lang === 'ne' ? toNepaliDigits(txSummary.bulkCount) : txSummary.bulkCount}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'कोटेशन' : 'Quotations'}</p>
              <p className="text-xl font-bold text-[#18181B] mt-0.5">
                {lang === 'ne' ? toNepaliDigits(txSummary.quotationCount) : txSummary.quotationCount}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-[#1F2937]">{lang === 'ne' ? 'मूल्य वार्ता' : 'Negotiations'}</p>
              <p className="text-xl font-bold text-[#18181B] mt-0.5">
                {lang === 'ne' ? toNepaliDigits(txSummary.negotiationCount) : txSummary.negotiationCount}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', ne: 'सबै', en: 'All' },
                { id: 'retail_order', ne: 'खुद्रा', en: 'Retail' },
                { id: 'bulk_order', ne: 'थोक', en: 'Bulk' },
                { id: 'quotation', ne: 'कोटेशन', en: 'Quotations' },
                { id: 'negotiation', ne: 'वार्ता', en: 'Negotiations' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTxFilter(f.id as typeof txFilter)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                    txFilter === f.id ? 'bg-[#0C2E22] text-white border-[#18181B]' : 'bg-white text-[#1F2937] border-[#E5E7EB]'
                  }`}
                >
                  {lang === 'ne' ? f.ne : f.en}
                </button>
              ))}
            </div>

            <Button type="button" size="sm" variant="outline" onClick={exportTransactionsCsv}>
              <Download className="w-3.5 h-3.5" />
              {lang === 'ne' ? 'CSV निर्यात (Export CSV)' : 'Export Ledger CSV'}
            </Button>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAFAFA] border-b border-[#E5E7EB] text-[#1F2937]">
                <tr>
                  <th className="p-3">{lang === 'ne' ? 'रिफरेन्स नं.' : 'Reference'}</th>
                  <th className="p-3">{lang === 'ne' ? 'प्रकार' : 'Channel'}</th>
                  <th className="p-3">{lang === 'ne' ? 'विवरण' : 'Summary'}</th>
                  <th className="p-3">{lang === 'ne' ? 'साझेदार' : 'Counterparty'}</th>
                  <th className="p-3 text-right">{lang === 'ne' ? 'रकम (रु.)' : 'Amount'}</th>
                  <th className="p-3">{lang === 'ne' ? 'स्थिति' : 'Status'}</th>
                  <th className="p-3">{lang === 'ne' ? 'मिति' : 'Date'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] tabular-nums">
                {visibleTx.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-[#1F2937]">
                      {lang === 'ne' ? 'कारोबार रेकर्ड फेला परेन।' : 'No matching transactions found.'}
                    </td>
                  </tr>
                ) : (
                  visibleTx.map((row) => (
                    <tr key={`${row.kind}-${row.id}`} className="hover:bg-[#FAFAFA]">
                      <td className="p-3 font-mono text-[#18181B]">{row.reference}</td>
                      <td className="p-3 text-[#1F2937]">{row.kind}</td>
                      <td className="p-3 font-medium text-[#18181B] max-w-[240px] truncate">{row.title}</td>
                      <td className="p-3 text-[#1F2937]">{lang === 'ne' ? row.counterparty_ne : row.counterparty_en}</td>
                      <td className="p-3 text-right font-semibold text-[#18181B]">
                        {row.amount_npr !== null ? formatNPR(row.amount_npr, lang) : '—'}
                      </td>
                      <td className="p-3 text-[#0F6B46] font-medium">{labelFor(STATUS_LABELS, row.status, lang)}</td>
                      <td className="p-3 text-[#4B5563]">{formatDateBS(row.created_at, lang)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
