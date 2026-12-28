import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Printer,
  RotateCcw,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '../context/AppContext';
import { apiFetch, safeExternalUrl } from '../lib/utils';
import { formatDateBS, formatNPR, toNepaliDigits } from '../lib/bs-date';
import { labelFor, STATUS_LABELS } from '../lib/i18n';
import { Input, Textarea } from '../components/ui/input';
import { Button } from '../components/ui/button';

interface TrackedOrderPayload {
  order: {
    order_number: string;
    invoice_number: string;
    status: string;
    payment_method: string;
    payment_status: string;
    customer_name: string;
    customer_phone: string;
    delivery_mode: string;
    delivery_district: string;
    delivery_address: string;
    subtotal_npr: number;
    discount_npr: number;
    delivery_fee_npr: number;
    total_npr: number;
    store_name_ne: string;
    store_name_en: string;
    cooperative_name_ne: string;
    cooperative_name_en: string;
    cooperative_slug?: string | null;
    cooperative_phone: string;
    cooperative_pan_vat?: string | null;
    cooperative_address?: string | null;
    created_at: string;
  };
  items: Array<{
    id: string;
    product_slug?: string | null;
    product_name_ne: string;
    product_name_en: string;
    sku: string;
    unit_label: string;
    unit_price_npr: number;
    quantity: number;
    line_total_npr: number;
  }>;
  history: Array<{ id: string; to_status: string; note: string; created_at: string }>;
  courier?: {
    name: string;
    trackingNumber: string;
    trackingUrl: string | null;
    updatedAt?: string;
  } | null;
}

export function TrackOrderPage() {
  const { lang, navigate } = useApp();
  const params = new URLSearchParams(window.location.search);
  const paymentCallbackStatus = params.get('payment') || '';

  const [orderNumber, setOrderNumber] = useState(params.get('orderNumber') || '');
  const [token, setToken] = useState(params.get('token') || '');
  const [data, setData] = useState<TrackedOrderPayload | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Cancel & Return/Dispute inline state
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [disputeType, setDisputeType] = useState<'return' | 'dispute'>('return');
  const [disputeMsg, setDisputeMsg] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);
  const [disputeTicketRef, setDisputeTicketRef] = useState('');

  const performLookup = async (num = orderNumber, tok = token) => {
    if (!num.trim() || !tok.trim()) return;
    setLoading(true);
    setError('');
    const res = await apiFetch<TrackedOrderPayload>(
      `/api/orders/track?orderNumber=${encodeURIComponent(num.trim())}&token=${encodeURIComponent(tok.trim())}`
    );
    setLoading(false);
    if (res.ok) setData(res.data);
    else {
      setData(null);
      setError(res.error || 'अर्डर फेला परेन।');
    }
  };

  useEffect(() => {
    if (params.get('orderNumber') && params.get('token')) {
      performLookup(params.get('orderNumber')!, params.get('token')!);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelfCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setCancelling(true);
    const res = await apiFetch('/api/orders/cancel', {
      method: 'POST',
      body: JSON.stringify({
        orderNumber: data.order.order_number,
        token: token.trim(),
        reason: cancelReason.trim(),
      }),
    });
    setCancelling(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'अर्डर रद्द गर्न सकिएन।' : 'Could not cancel order.'));
      return;
    }
    toast.success(lang === 'ne' ? 'तपाईंको अर्डर रद्द गरियो।' : 'Order cancelled successfully.');
    setShowCancelForm(false);
    setCancelReason('');
    performLookup(data.order.order_number, token.trim());
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setSubmittingDispute(true);
    const res = await apiFetch<{ ok: boolean; ticketRef: string }>('/api/orders/dispute', {
      method: 'POST',
      body: JSON.stringify({
        orderNumber: data.order.order_number,
        token: token.trim(),
        requestType: disputeType,
        message: disputeMsg.trim(),
      }),
    });
    setSubmittingDispute(false);
    if (!res.ok) {
      toast.error(res.error || (lang === 'ne' ? 'अनुरोध पठाउन सकिएन।' : 'Could not submit request.'));
      return;
    }
    setDisputeTicketRef(res.data.ticketRef);
    setDisputeMsg('');
    setShowDisputeForm(false);
    toast.success(
      lang === 'ne'
        ? `तपाईंको अनुरोध दर्ता भयो (सन्दर्भ: ${res.data.ticketRef})।`
        : `Request submitted (Ref: ${res.data.ticketRef}).`
    );
  };

  const safeTrackingHref = data?.courier?.trackingUrl ? safeExternalUrl(data.courier.trackingUrl) : null;
  const canSelfCancel = data?.order.status === 'pending';
  const canDispute =
    data &&
    ['confirmed', 'processing', 'ready_for_dispatch', 'shipped', 'delivered', 'returned'].includes(data.order.status);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="space-y-2 border-b border-[#E5E7EB] pb-4 print:hidden">
        <h1 className="font-display text-3xl font-bold text-[#18181B]">
          {lang === 'ne' ? 'सुरक्षित अर्डर ट्र्याकिङ र बिल' : 'Secure Order Tracking & Tax Invoice'}
        </h1>
        <p className="text-sm text-[#1F2937]">
          {lang === 'ne'
            ? 'अर्डर नम्बर र सुरक्षा टोकन प्रविष्ट गरी प्रत्यक्ष स्थिति, कुरियर जानकारी, बिल प्रिन्ट, रद्द वा फिर्ता अनुरोध गर्नुहोस्।'
            : 'Enter your Order Number and access token to track status, view courier info, print invoice, cancel, or request a return.'}
        </p>
      </div>

      {paymentCallbackStatus === 'success' && (
        <div className="p-4 rounded-xl bg-[#EAF4EE] border border-[#0F6B46]/40 text-sm text-[#0F6B46] flex items-center gap-2 print:hidden">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>
            {lang === 'ne'
              ? 'तपाईंको अनलाइन भुक्तानी सफलतापूर्वक प्रमाणित भयो!'
              : 'Your online payment has been verified successfully!'}
          </span>
        </div>
      )}
      {paymentCallbackStatus && paymentCallbackStatus !== 'success' && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-center gap-2 print:hidden">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>
            {lang === 'ne'
              ? 'अनलाइन भुक्तानी पूरा वा प्रमाणित भएन। कृपया पुनः प्रयास गर्नुहोस् वा विक्रेतासँग सम्पर्क गर्नुहोस्।'
              : 'Online payment was not completed or verified. Please retry or contact the seller.'}
          </span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          performLookup();
        }}
        className="bg-white border border-[#E5E7EB] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 print:hidden"
      >
        <Input
          required
          value={orderNumber}
          onChange={(e) => setOrderNumber(e.target.value)}
          placeholder="SB-2026-XXXXXX"
          className="font-mono"
        />
        <Input
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={lang === 'ne' ? 'सुरक्षा टोकन' : 'Access Token'}
          className="font-mono"
        />
        <div className="flex gap-2">
          <Button type="submit" disabled={loading} className="flex-1">
            <Search className="w-4 h-4" />
            {loading ? (lang === 'ne' ? 'खोज्दै...' : 'Searching...') : lang === 'ne' ? 'ट्र्याक गर्नुहोस्' : 'Track Order'}
          </Button>
          {(orderNumber || token || data || error) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setOrderNumber('');
                setToken('');
                setData(null);
                setError('');
              }}
            >
              {lang === 'ne' ? 'खाली' : 'Clear'}
            </Button>
          )}
        </div>
      </form>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-sm text-[#B91C1C] space-y-3 print:hidden">
          <p>{error}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="bg-white text-[#18181B]" onClick={() => navigate('/marketplace')}>
              {lang === 'ne' ? 'बजार हेर्नुहोस्' : 'Browse Marketplace'}
            </Button>
            <Button size="sm" variant="outline" className="bg-white text-[#18181B]" onClick={() => navigate('/cooperatives')}>
              {lang === 'ne' ? 'विक्रेता सम्पर्क' : 'Contact Sellers'}
            </Button>
          </div>
        </div>
      )}

      {data && (
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-6 print:border-0 print:p-0">
          {/* Printable Invoice Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B46]">
                {data.order.cooperative_pan_vat
                  ? lang === 'ne'
                    ? 'कर बीजक / बिक्री बिल (PAN/VAT Invoice)'
                    : 'Tax Invoice / Order Receipt'
                  : lang === 'ne'
                  ? 'बिक्री रसिद / अर्डर बिल (Order Receipt)'
                  : 'Order Receipt'}
              </p>
              {data.order.cooperative_slug ? (
                <button
                  type="button"
                  onClick={() => navigate(`/store/${data.order.cooperative_slug}`)}
                  className="text-xl font-bold text-[#18181B] hover:text-[#0F6B46] hover:underline text-left cursor-pointer block print:no-underline"
                >
                  {lang === 'ne' ? data.order.store_name_ne : data.order.store_name_en}
                </button>
              ) : (
                <h2 className="text-xl font-bold text-[#18181B]">
                  {lang === 'ne' ? data.order.store_name_ne : data.order.store_name_en}
                </h2>
              )}
              {data.order.cooperative_pan_vat && (
                <p className="text-xs font-mono font-semibold text-[#18181B]">
                  PAN/VAT: {data.order.cooperative_pan_vat}
                </p>
              )}
              {data.order.cooperative_address && (
                <p className="text-xs text-[#4B5563]">{data.order.cooperative_address}</p>
              )}
            </div>

            <div className="text-right space-y-1">
              <p className="text-xs font-mono text-[#18181B] font-semibold">
                {data.order.invoice_number}
              </p>
              <p className="text-xs font-mono text-[#4B5563]">
                {data.order.order_number}
              </p>
              <p className="text-xs text-[#1F2937]">{formatDateBS(data.order.created_at, lang)}</p>
              <p className="text-sm font-bold text-[#0F6B46]">{labelFor(STATUS_LABELS, data.order.status, lang)}</p>
              <p className="text-xs text-[#1F2937]">
                {lang === 'ne' ? 'भुक्तानी:' : 'Payment:'} {data.order.payment_method.toUpperCase()} ·{' '}
                {labelFor(STATUS_LABELS, data.order.payment_status, lang)}
              </p>
              <Button size="sm" variant="outline" className="print:hidden mt-1" onClick={() => window.print()}>
                <Printer className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'PAN/VAT बिल प्रिन्ट' : 'Print Invoice'}
              </Button>
            </div>
          </div>

          {/* Courier & Parcel Tracking Card */}
          {data.courier && (data.courier.name || data.courier.trackingNumber || safeTrackingHref) && (
            <div className="p-4 rounded-xl bg-[#EBF2FA] border border-[#1D4E89]/25 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Truck className="w-5 h-5 text-[#1D4E89] shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm space-y-0.5">
                  <p className="font-bold text-[#18181B]">
                    {lang === 'ne' ? 'कुरियर / पार्सल ट्र्याकिङ' : 'Courier & Parcel Tracking'}
                  </p>
                  <p className="text-[#1F2937]">
                    {data.courier.name ? <span className="font-medium">{data.courier.name}</span> : null}
                    {data.courier.name && data.courier.trackingNumber ? ' · ' : null}
                    {data.courier.trackingNumber ? (
                      <span className="font-mono font-semibold">{data.courier.trackingNumber}</span>
                    ) : null}
                  </p>
                </div>
              </div>
              {safeTrackingHref && (
                <a
                  href={safeTrackingHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D4E89] hover:bg-[#163D6B] text-white text-xs font-semibold print:hidden"
                >
                  <span>{lang === 'ne' ? 'पार्सल ट्र्याक गर्नुहोस्' : 'Track Parcel'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[#1F2937]">
            <div>
              <p className="font-semibold text-[#18181B] mb-1">{lang === 'ne' ? 'क्रेता विवरण' : 'Customer'}</p>
              <p className="font-medium">{data.order.customer_name}</p>
              <a
                href={`tel:${data.order.customer_phone}`}
                className="tabular-nums hover:text-[#0F6B46] hover:underline inline-block"
              >
                {data.order.customer_phone}
              </a>
              <p>
                {data.order.delivery_mode === 'pickup' ? (
                  lang === 'ne' ? 'पसलबाट पिकअप' : 'Store Pickup'
                ) : (
                  <>
                    {data.order.delivery_address}, {data.order.delivery_district}
                  </>
                )}
              </p>
            </div>
            <div>
              <p className="font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? 'विक्रेता संस्था सम्पर्क' : 'Seller Organization Contact'}
              </p>
              <p className="font-medium">{lang === 'ne' ? data.order.cooperative_name_ne : data.order.cooperative_name_en}</p>
              <a
                href={`tel:${data.order.cooperative_phone}`}
                className="tabular-nums text-[#0F6B46] hover:underline inline-block"
              >
                {data.order.cooperative_phone}
              </a>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-left text-xs text-[#4B5563]">
                  <th className="py-2">{lang === 'ne' ? 'विवरण / उत्पादन' : 'Item / Product'}</th>
                  <th className="py-2 text-right">{lang === 'ne' ? 'दर' : 'Rate'}</th>
                  <th className="py-2 text-right">{lang === 'ne' ? 'परिमाण' : 'Qty'}</th>
                  <th className="py-2 text-right">{lang === 'ne' ? 'रकम' : 'Amount'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6]">
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5">
                      {item.product_slug ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/product/${item.product_slug}`)}
                          className="font-medium text-[#18181B] hover:text-[#0F6B46] hover:underline text-left cursor-pointer print:no-underline"
                        >
                          {lang === 'ne' ? item.product_name_ne : item.product_name_en}
                        </button>
                      ) : (
                        <p className="font-medium text-[#18181B]">
                          {lang === 'ne' ? item.product_name_ne : item.product_name_en}
                        </p>
                      )}
                      <p className="text-xs font-mono text-[#4B5563]">{item.sku}</p>
                    </td>
                    <td className="py-2.5 text-right tabular-nums">{formatNPR(item.unit_price_npr, lang)}</td>
                    <td className="py-2.5 text-right tabular-nums">
                      {lang === 'ne' ? toNepaliDigits(item.quantity) : item.quantity}
                    </td>
                    <td className="py-2.5 text-right font-medium tabular-nums">
                      {formatNPR(item.line_total_npr, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-[#E5E7EB] pt-4 space-y-1 text-sm tabular-nums max-w-xs ml-auto">
            <div className="flex justify-between text-[#1F2937]">
              <span>{lang === 'ne' ? 'उप-जम्मा' : 'Subtotal'}</span>
              <span>{formatNPR(data.order.subtotal_npr, lang)}</span>
            </div>
            {data.order.discount_npr > 0 && (
              <div className="flex justify-between text-[#0F6B46]">
                <span>{lang === 'ne' ? 'छुट' : 'Discount'}</span>
                <span>-{formatNPR(data.order.discount_npr, lang)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#1F2937]">
              <span>{lang === 'ne' ? 'डेलिभरी' : 'Delivery'}</span>
              <span>{formatNPR(data.order.delivery_fee_npr, lang)}</span>
            </div>
            <div className="flex justify-between font-bold text-base text-[#18181B] pt-1 border-t border-[#E5E7EB]">
              <span>{lang === 'ne' ? 'कुल जम्मा' : 'Grand Total'}</span>
              <span>{formatNPR(data.order.total_npr, lang)}</span>
            </div>
          </div>

          <div className="hidden print:flex justify-between pt-10 text-xs text-[#4B5563] border-t border-[#E5E7EB]">
            <span>{lang === 'ne' ? 'क्रेताको हस्ताक्षर: ___________________' : 'Buyer Signature: ___________________'}</span>
            <span>{lang === 'ne' ? 'विक्रेताको हस्ताक्षर / छाप: ___________________' : 'Authorized Signature / Stamp: ___________________'}</span>
          </div>

          {/* Buyer Self-Cancel & Return / Dispute Actions */}
          {(canSelfCancel || canDispute) && (
            <div className="border-t border-[#E5E7EB] pt-4 space-y-3 print:hidden">
              <div className="flex flex-wrap gap-2">
                {canSelfCancel && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-red-200 text-[#B91C1C] hover:bg-red-50"
                    onClick={() => {
                      setShowCancelForm((v) => !v);
                      setShowDisputeForm(false);
                    }}
                  >
                    <XCircle className="w-4 h-4" />
                    {lang === 'ne' ? 'अर्डर रद्द गर्नुहोस्' : 'Cancel Order'}
                  </Button>
                )}
                {canDispute && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setShowDisputeForm((v) => !v);
                      setShowCancelForm(false);
                    }}
                  >
                    <RotateCcw className="w-4 h-4" />
                    {lang === 'ne' ? 'फिर्ता / उजुरी अनुरोध' : 'Request Return / Dispute'}
                  </Button>
                )}
              </div>

              {disputeTicketRef && (
                <div className="p-3 rounded-lg bg-[#EAF4EE] border border-[#0F6B46]/30 text-xs text-[#0F6B46]">
                  {lang === 'ne'
                    ? `तपाईंको फिर्ता/उजुरी अनुरोध सुरक्षित रूपमा दर्ता भयो। सन्दर्भ नम्बर: ${disputeTicketRef}`
                    : `Your return/dispute request has been registered. Reference ID: ${disputeTicketRef}`}
                </div>
              )}

              {showCancelForm && canSelfCancel && (
                <form onSubmit={handleSelfCancel} className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3">
                  <p className="text-xs font-semibold text-[#B91C1C]">
                    {lang === 'ne'
                      ? 'अर्डर प्रशोधन सुरु नहुँदै रद्द गर्न सकिन्छ।'
                      : 'You can cancel this order before the seller starts processing it.'}
                  </p>
                  <Input
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder={lang === 'ne' ? 'रद्द गर्ने कारण (ऐच्छिक)' : 'Reason for cancellation (optional)'}
                  />
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" disabled={cancelling} className="bg-[#B91C1C] hover:bg-[#991B1B] text-white">
                      {cancelling
                        ? lang === 'ne' ? 'रद्द हुँदैछ...' : 'Cancelling...'
                        : lang === 'ne' ? 'अर्डर रद्द पुष्टि गर्नुहोस्' : 'Confirm Cancel'}
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => setShowCancelForm(false)}>
                      {lang === 'ne' ? 'बन्द' : 'Close'}
                    </Button>
                  </div>
                </form>
              )}

              {showDisputeForm && canDispute && (
                <form onSubmit={handleSubmitDispute} className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E5E7EB] space-y-3">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setDisputeType('return')}
                      className={`px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                        disputeType === 'return' ? 'border-[#0F6B46] bg-[#EAF4EE] text-[#0F6B46]' : 'border-[#E5E7EB] bg-white text-[#1F2937]'
                      }`}
                    >
                      {lang === 'ne' ? 'सामान फिर्ता / रकम फिर्ता' : 'Return / Refund'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisputeType('dispute')}
                      className={`px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                        disputeType === 'dispute' ? 'border-[#0F6B46] bg-[#EAF4EE] text-[#0F6B46]' : 'border-[#E5E7EB] bg-white text-[#1F2937]'
                      }`}
                    >
                      {lang === 'ne' ? 'उजुरी / विवाद' : 'Order Dispute'}
                    </button>
                  </div>
                  <Textarea
                    required
                    minLength={10}
                    maxLength={1200}
                    rows={3}
                    value={disputeMsg}
                    onChange={(e) => setDisputeMsg(e.target.value)}
                    placeholder={
                      lang === 'ne'
                        ? 'सामानको समस्या, क्षति, फरक वस्तु वा फिर्ताको कारण स्पष्ट लेख्नुहोस्...'
                        : 'Describe the issue, damage, missing item, or reason for return...'
                    }
                  />
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" disabled={submittingDispute}>
                      {submittingDispute
                        ? lang === 'ne' ? 'पठाउँदै...' : 'Submitting...'
                        : lang === 'ne' ? 'अनुरोध पठाउनुहोस्' : 'Submit Request'}
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => setShowDisputeForm(false)}>
                      {lang === 'ne' ? 'रद्द' : 'Cancel'}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div className="border-t border-[#E5E7EB] pt-4 space-y-2 print:hidden">
            <h3 className="text-xs font-semibold text-[#18181B]">
              {lang === 'ne' ? 'अर्डर प्रगति विवरण' : 'Status Timeline'}
            </h3>
            <div className="space-y-1.5 text-xs">
              {data.history.map((h) => (
                <div key={h.id} className="flex justify-between gap-2 text-[#1F2937]">
                  <div>
                    <span className="font-medium text-[#18181B]">{labelFor(STATUS_LABELS, h.to_status, lang)}</span>
                    {h.note && <span className="text-[#4B5563] ml-2">— {h.note}</span>}
                  </div>
                  <span className="tabular-nums shrink-0">{formatDateBS(h.created_at, lang)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
