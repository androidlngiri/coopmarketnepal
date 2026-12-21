import { useEffect, useState } from 'react';
import { Loader2, MessageSquare, PackageCheck, Quote, Scale, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/utils';
import { NEPAL_PROVINCES } from '../../lib/bs-date';
import { Input, Select, Textarea } from '../ui/input';
import { Button } from '../ui/button';
import { toast } from 'sonner';

export type B2BActionMode = 'quotation' | 'bulk_order' | 'negotiation' | 'chat';

interface B2BQuickActionModalProps {
  open: boolean;
  initialMode: B2BActionMode;
  cooperativeId: string;
  cooperativeNameNe: string;
  cooperativeNameEn: string;
  productId?: string;
  productTitleNe?: string;
  productTitleEn?: string;
  defaultUnitPriceNpr?: number;
  defaultMoq?: number;
  defaultUnitLabel?: string;
  onClose: () => void;
}

export function B2BQuickActionModal({
  open,
  initialMode,
  cooperativeId,
  cooperativeNameNe,
  cooperativeNameEn,
  productId,
  productTitleNe,
  productTitleEn,
  defaultUnitPriceNpr = 0,
  defaultMoq = 10,
  defaultUnitLabel = 'kg',
  onClose,
}: B2BQuickActionModalProps) {
  const { lang, user, navigate } = useApp();
  const [mode, setMode] = useState<B2BActionMode>(initialMode);
  const [submitting, setSubmitting] = useState(false);

  const defaultTitle =
    (lang === 'ne' ? productTitleNe : productTitleEn) ||
    (lang === 'ne' ? `${cooperativeNameNe} थोक/सेवा माग` : `${cooperativeNameEn} Supply Inquiry`);

  const [title, setTitle] = useState(defaultTitle);
  const [qty, setQty] = useState(String(Math.max(1, defaultMoq || 10)));
  const [unitLabel, setUnitLabel] = useState(defaultUnitLabel || 'kg');
  const [unitPrice, setUnitPrice] = useState(defaultUnitPriceNpr > 0 ? String(defaultUnitPriceNpr) : '');
  const [qualityRequirements, setQualityRequirements] = useState('');
  const [province, setProvince] = useState('बागमती प्रदेश');
  const [district, setDistrict] = useState('काठमाडौँ');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [commercialTerms, setCommercialTerms] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setTitle(
      (lang === 'ne' ? productTitleNe : productTitleEn) ||
        (lang === 'ne' ? `${cooperativeNameNe} थोक/सेवा माग` : `${cooperativeNameEn} Supply Inquiry`)
    );
    setQty(String(Math.max(1, defaultMoq || 10)));
    setUnitLabel(defaultUnitLabel || 'kg');
    setUnitPrice(defaultUnitPriceNpr > 0 ? String(defaultUnitPriceNpr) : '');
    if (user) {
      apiFetch<{
        addresses: Array<{ province: string; district: string; municipality: string; street_address: string }>;
      }>('/api/buyer/addresses').then((res) => {
        if (!res.ok || !res.data.addresses?.length) return;
        const a = res.data.addresses[0];
        if (a.province && NEPAL_PROVINCES[a.province]) setProvince(a.province);
        if (a.district) setDistrict(a.district);
        const fullAddr = [a.street_address, a.municipality].filter(Boolean).join(', ');
        if (fullAddr) setDeliveryAddress((prev) => prev || fullAddr);
      });
    }
  }, [open, initialMode, productTitleNe, productTitleEn, cooperativeNameNe, cooperativeNameEn, defaultMoq, defaultUnitLabel, defaultUnitPriceNpr, lang, user]);

  if (!open) return null;

  const districts = NEPAL_PROVINCES[province]?.districts || [];
  const targetAccountTab = user?.cooperative_id ? '/cooperative?tab=b2b' : '/account?tab=b2b';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onClose();
      navigate(`/login?redirect=${encodeURIComponent(window.location.pathname)}`);
      return;
    }

    setSubmitting(true);

    if (mode === 'quotation') {
      const res = await apiFetch('/api/b2b/quotations', {
        method: 'POST',
        body: JSON.stringify({
          cooperativeId,
          productId,
          title,
          requestedQty: Number(qty),
          unitLabel,
          targetUnitPriceNpr: unitPrice ? Number(unitPrice) : undefined,
          qualityRequirements,
          deliveryProvince: province,
          deliveryDistrict: district,
          deliveryAddress,
          expectedDeliveryDate: expectedDate || undefined,
          buyerNotes: message,
        }),
      });
      setSubmitting(false);
      if (!res.ok) {
        toast.error(res.error || 'कोटेशन अनुरोध पठाउन सकिएन।');
        return;
      }
      toast.success(lang === 'ne' ? 'कोटेशन अनुरोध (RFQ) पठाइयो!' : 'Quotation request submitted!');
      onClose();
      navigate(targetAccountTab);
      return;
    }

    if (mode === 'bulk_order') {
      const res = await apiFetch('/api/b2b/bulk-orders', {
        method: 'POST',
        body: JSON.stringify({
          cooperativeId,
          productId,
          itemTitle: title,
          quantity: Number(qty),
          unitLabel,
          proposedUnitPriceNpr: Number(unitPrice || 0),
          qualityRequirements,
          deliveryProvince: province,
          deliveryDistrict: district,
          deliveryAddress,
          expectedDeliveryDate: expectedDate || undefined,
          message,
        }),
      });
      setSubmitting(false);
      if (!res.ok) {
        toast.error(res.error || 'थोक अर्डर पठाउन सकिएन।');
        return;
      }
      toast.success(lang === 'ne' ? 'थोक अर्डर अनुरोध पठाइयो!' : 'Bulk order submitted!');
      onClose();
      navigate(targetAccountTab);
      return;
    }

    if (mode === 'negotiation') {
      const res = await apiFetch('/api/b2b/negotiations', {
        method: 'POST',
        body: JSON.stringify({
          cooperativeId,
          productId,
          subject: title,
          offeredUnitPriceNpr: Number(unitPrice || defaultUnitPriceNpr || 1),
          initialPriceNpr: defaultUnitPriceNpr || Number(unitPrice || 1),
          quantity: Number(qty),
          unitLabel,
          commercialTerms,
          deliveryTerms: deliveryAddress ? `${district}: ${deliveryAddress}` : district,
          message,
        }),
      });
      setSubmitting(false);
      if (!res.ok) {
        toast.error(res.error || 'वार्ता सुरु गर्न सकिएन।');
        return;
      }
      toast.success(lang === 'ne' ? 'प्रत्यक्ष मूल्य वार्ता सुरु गरियो!' : 'Direct negotiation started!');
      onClose();
      navigate(targetAccountTab);
      return;
    }

    // 1:1 Direct Chat
    const convRes = await apiFetch<{ conversation: { id: string } }>('/api/b2b/conversations', {
      method: 'POST',
      body: JSON.stringify({
        cooperativeId,
        productId,
        subject: title,
      }),
    });
    if (!convRes.ok || !convRes.data.conversation?.id) {
      setSubmitting(false);
      toast.error(convRes.error || 'संवाद सुरु गर्न सकिएन।');
      return;
    }
    if (message.trim()) {
      await apiFetch(`/api/b2b/conversations/${convRes.data.conversation.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          messageText: message.trim(),
          linkedProductId: productId,
        }),
      });
    }
    setSubmitting(false);
    toast.success(lang === 'ne' ? '१:१ प्रत्यक्ष संवाद खुल्यो!' : '1:1 Conversation opened!');
    onClose();
    navigate(targetAccountTab);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-2xl bg-white border border-[#D2DFD7] rounded-xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#D2DFD7] bg-[#F4F7F5] flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0C2A1E]">
              {lang === 'ne' ? cooperativeNameNe : cooperativeNameEn}
            </h2>
            <p className="text-xs text-[#284035]">
              {lang === 'ne' ? 'राष्ट्रिय B2B व्यापार, कोटेशन, थोक अर्डर र १:१ वार्ता' : 'B2B Bulk Order, Quotation, Negotiation & 1:1 Chat'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg hover:bg-[#D2DFD7]/60 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#E8EFEA] rounded-lg">
            {[
              { id: 'quotation', ne: 'कोटेशन (RFQ)', en: 'Request Quote', icon: Quote },
              { id: 'bulk_order', ne: 'थोक अर्डर', en: 'Bulk Order', icon: PackageCheck },
              { id: 'negotiation', ne: 'मूल्य वार्ता', en: 'Negotiate', icon: Scale },
              { id: 'chat', ne: '१:१ च्याट', en: '1:1 Chat', icon: MessageSquare },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id as B2BActionMode)}
                  className={`py-2 px-2.5 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    mode === item.id ? 'bg-white text-[#0C2A1E] shadow-sm' : 'text-[#284035] hover:text-[#0C2A1E]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{lang === 'ne' ? item.ne : item.en}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {!user && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {lang === 'ne'
                ? 'थोक अर्डर, कोटेशन, वार्ता र १:१ च्याटको लागि खाता लगइन आवश्यक छ।'
                : 'Please sign in to submit B2B requests, track revisions, and chat directly with suppliers.'}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">
              {lang === 'ne' ? 'विषय / वस्तु वा सेवाको नाम *' : 'Item / Service Subject *'}
            </label>
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          {mode !== 'chat' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ne' ? 'आवश्यक परिमाण *' : 'Quantity *'}
                </label>
                <Input type="number" min="1" step="0.01" required value={qty} onChange={(e) => setQty(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'एकाइ *' : 'Unit *'}</label>
                <Input required value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} placeholder="kg / liter / pcs" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {mode === 'quotation'
                    ? lang === 'ne'
                      ? 'अनुमानित लक्ष्य दर (ऐच्छिक)'
                      : 'Target Rate NPR (Optional)'
                    : lang === 'ne'
                    ? 'प्रस्तावित दर (रु./एकाइ) *'
                    : 'Proposed Rate NPR/Unit *'}
                </label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  required={mode !== 'quotation'}
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                />
              </div>
            </div>
          )}

          {(mode === 'quotation' || mode === 'bulk_order') && (
            <>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ne' ? 'गुणस्तर तथा प्याकेजिङ आवश्यकता' : 'Quality & Packaging Specifications'}
                </label>
                <Textarea
                  value={qualityRequirements}
                  onChange={(e) => setQualityRequirements(e.target.value)}
                  placeholder={lang === 'ne' ? 'जस्तै: ग्रेड A, ५० केजी जुट बोरा प्याकिङ, अर्ग्यानिक' : 'e.g. Grade A, Moisture < 12%, 50kg sack'}
                  className="min-h-[60px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {lang === 'ne' ? 'डेलिभरी प्रदेश' : 'Delivery Province'}
                    {mode === 'bulk_order' ? ' *' : ''}
                  </label>
                  <Select
                    value={province}
                    onChange={(e) => {
                      const p = e.target.value;
                      setProvince(p);
                      setDistrict(NEPAL_PROVINCES[p]?.districts[0] || '');
                    }}
                  >
                    {Object.entries(NEPAL_PROVINCES).map(([k, p]) => (
                      <option key={k} value={k}>
                        {lang === 'ne' ? p.ne : p.en}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {lang === 'ne' ? 'डेलिभरी जिल्ला' : 'Delivery District'}
                    {mode === 'bulk_order' ? ' *' : ''}
                  </label>
                  <Select value={district} onChange={(e) => setDistrict(e.target.value)}>
                    {districts.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {lang === 'ne' ? 'अपेक्षित डेलिभरी मिति' : 'Expected Date'}
                  </label>
                  <Input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ne' ? 'विस्तृत डेलिभरी ठेगाना' : 'Detailed Delivery Location'}
                  {mode === 'bulk_order' ? ' *' : ''}
                </label>
                <Input
                  required={mode === 'bulk_order'}
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder={lang === 'ne' ? 'उदा: कालिमाटी कृषि बजार, काठमाडौँ' : 'e.g. Kalimati Agro Market, Kathmandu'}
                />
              </div>
            </>
          )}

          {mode === 'negotiation' && (
            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? 'व्यावसायिक तथा भुक्तानी सर्तहरू' : 'Commercial, Payment & Transport Terms'}
              </label>
              <Input
                value={commercialTerms}
                onChange={(e) => setCommercialTerms(e.target.value)}
                placeholder={lang === 'ne' ? 'उदा: ५०% अग्रिम, ५०% डेलिभरीमा / विक्रेता ढुवानी' : 'e.g. 50% advance, 50% on delivery / Seller freight'}
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">
              {mode === 'chat'
                ? lang === 'ne'
                  ? 'प्रारम्भिक सन्देश *'
                  : 'Initial Message *'
                : lang === 'ne'
                ? 'अतिरिक्त सन्देश / नोट'
                : 'Additional Notes'}
            </label>
            <Textarea
              required={mode === 'chat'}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={lang === 'ne' ? 'सप्लायरलाई पठाउने सन्देश...' : 'Write your message to the supplier...'}
              className="min-h-[75px]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#D2DFD7]">
            <Button type="button" variant="outline" onClick={onClose}>
              {lang === 'ne' ? 'रद्द' : 'Cancel'}
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {!user
                ? lang === 'ne'
                  ? 'लगइन गरी जारी राख्नुहोस्'
                  : 'Sign In to Submit'
                : mode === 'quotation'
                ? lang === 'ne'
                  ? 'कोटेशन माग पठाउनुहोस्'
                  : 'Submit RFQ'
                : mode === 'bulk_order'
                ? lang === 'ne'
                  ? 'थोक अर्डर पठाउनुहोस्'
                  : 'Place Bulk Order'
                : mode === 'negotiation'
                ? lang === 'ne'
                  ? 'वार्ता सुरु गर्नुहोस्'
                  : 'Start Negotiation'
                : lang === 'ne'
                ? 'च्याट खोल्नुहोस्'
                : 'Open 1:1 Chat'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
