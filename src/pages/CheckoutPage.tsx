import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Copy, MapPin, Printer, ShieldCheck, Truck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { formatNPR, getMunicipalitiesForDistrict, NEPAL_PROVINCES, toNepaliDigits } from '../lib/bs-date';
import { Input, Select, Textarea } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { toast } from 'sonner';

interface ValidatedGroup {
  cooperative: {
    id: string;
    slug: string;
    store_name_ne: string;
    store_name_en: string;
  };
  deliveryConfig?: {
    pickup_enabled: number;
    pickup_address_ne?: string;
    bank_payment_instructions_ne?: string;
    free_delivery_threshold_npr?: number;
  };
  items: Array<{
    product: { id: string; slug?: string | null; name_ne: string; name_en: string; unit_label_ne: string };
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  promoCode: string | null;
  promoApplied?: boolean;
  promoError?: string | null;
  deliveryMode: 'delivery' | 'pickup';
}

interface CreatedOrderSummary {
  id: string;
  orderNumber: string;
  invoiceNumber: string;
  guestAccessToken: string;
  cooperativeNameNe: string;
  cooperativeNameEn: string;
  totalNpr: number;
  paymentMethod: string;
}

interface SavedAddress {
  id: string;
  label: string;
  recipient_name: string;
  phone: string;
  province: string;
  district: string;
  municipality: string;
  ward_number: string;
  street_address: string;
}

export function CheckoutPage() {
  const { lang, cart, clearCart, user, navigate, refreshSession } = useApp();
  const [groups, setGroups] = useState<ValidatedGroup[]>([]);
  const [grandTotal, setGrandTotal] = useState(0);
  const [coopOptions, setCoopOptions] = useState<
    Record<string, { deliveryMode: 'delivery' | 'pickup'; promoCode: string }>
  >({});
  const [validating, setValidating] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);

  const [customerName, setCustomerName] = useState(user?.full_name || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [province, setProvince] = useState('बागमती प्रदेश');
  const [district, setDistrict] = useState('काठमाडौँ');
  const [municipality, setMunicipality] = useState('');
  const [ward, setWard] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [paymentReference, setPaymentReference] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpNotice, setOtpNotice] = useState('');
  const [placing, setPlacing] = useState(false);
  const submittingRef = useRef(false);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; phone?: string; address?: string }>({});
  const [confirmedOrders, setConfirmedOrders] = useState<CreatedOrderSummary[] | null>(null);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = window.setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [otpCooldown]);

  const idempotencyKey = useMemo(() => `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`, []);
  const allDistrictEntries = useMemo(() => {
    const rows: Array<{ district: string; province: string }> = [];
    for (const [provKey, provObj] of Object.entries(NEPAL_PROVINCES)) {
      for (const dist of provObj.districts) {
        rows.push({ district: dist, province: provKey });
      }
    }
    return rows;
  }, []);

  const normalizeLocalPhone = (v: string) => v.replace(/\D/g, '').replace(/^977(?=\d{10}$)/, '');
  const isVerifiedBuyerPhone = Boolean(
    user?.phone_verified_at &&
      user.phone &&
      normalizeLocalPhone(customerPhone) === normalizeLocalPhone(user.phone)
  );
  const [codOtpThresholdNpr, setCodOtpThresholdNpr] = useState(10000);
  const [gateways, setGateways] = useState<{ esewa: boolean; khalti: boolean; fonepay: boolean }>({
    esewa: false,
    khalti: false,
    fonepay: false,
  });
  const [launchingGateway, setLaunchingGateway] = useState<string | null>(null);
  const needsOtp = !isVerifiedBuyerPhone && paymentMethod === 'cod' && grandTotal > codOtpThresholdNpr;

  useEffect(() => {
    apiFetch<{ gateways: { esewa: boolean; khalti: boolean; fonepay: boolean } }>('/api/payments/gateways').then((res) => {
      if (res.ok && res.data.gateways) setGateways(res.data.gateways);
    });
  }, []);

  const launchOnlineGateway = async (
    gateway: 'esewa' | 'khalti' | 'fonepay',
    ord: { orderNumber: string; guestAccessToken: string }
  ) => {
    setLaunchingGateway(`${gateway}:${ord.orderNumber}`);
    try {
      const res = await apiFetch<{
        actionUrl?: string;
        fields?: Record<string, string>;
        paymentUrl?: string;
      }>(`/api/payments/${gateway}/initiate`, {
        method: 'POST',
        body: JSON.stringify({ orderNumber: ord.orderNumber, token: ord.guestAccessToken }),
      });
      if (!res.ok) {
        toast.error(res.error || (lang === 'ne' ? 'भुक्तानी गेटवे सुरु गर्न सकिएन।' : 'Could not start payment gateway.'));
        return;
      }
      if (res.data.actionUrl && res.data.fields && /^https?:\/\//i.test(res.data.actionUrl)) {
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = res.data.actionUrl;
        for (const [k, v] of Object.entries(res.data.fields)) {
          const inp = document.createElement('input');
          inp.type = 'hidden';
          inp.name = k;
          inp.value = String(v);
          form.appendChild(inp);
        }
        document.body.appendChild(form);
        form.submit();
      } else if (res.data.paymentUrl && /^https?:\/\//i.test(res.data.paymentUrl)) {
        window.location.href = res.data.paymentUrl;
      }
    } finally {
      setLaunchingGateway(null);
    }
  };

  // Restore last guest checkout details from localStorage for lowest typing
  useEffect(() => {
    if (user) return;
    try {
      const raw = window.localStorage.getItem('guest_checkout_address_v1');
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<{
        customerName: string;
        customerPhone: string;
        customerEmail: string;
        province: string;
        district: string;
        municipality: string;
        ward: string;
        address: string;
      }>;
      if (saved.customerName) setCustomerName((v) => v || saved.customerName || '');
      if (saved.customerPhone) setCustomerPhone((v) => v || saved.customerPhone || '');
      if (saved.customerEmail) setCustomerEmail((v) => v || saved.customerEmail || '');
      if (saved.province && NEPAL_PROVINCES[saved.province]) setProvince(saved.province);
      if (saved.district) setDistrict(saved.district);
      if (saved.municipality) setMunicipality((v) => v || saved.municipality || '');
      if (saved.ward) setWard((v) => v || saved.ward || '');
      if (saved.address) setAddress((v) => v || saved.address || '');
    } catch {
      // Ignore storage errors
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      if (!customerName && user.full_name) setCustomerName(user.full_name);
      if (!customerPhone && user.phone) setCustomerPhone(user.phone);
      if (!customerEmail && user.email) setCustomerEmail(user.email);
      apiFetch<{ addresses: SavedAddress[] }>('/api/buyer/addresses').then((res) => {
        if (res.ok) {
          const list = res.data.addresses || [];
          setSavedAddresses(list);
          // Auto-fill the first (default) saved address if street address is still blank
          if (list.length > 0 && !address) {
            const a = list[0];
            if (NEPAL_PROVINCES[a.province]) setProvince(a.province);
            setDistrict(a.district);
            setMunicipality(a.municipality);
            setWard(a.ward_number);
            setAddress(a.street_address);
            if (!customerName && a.recipient_name) setCustomerName(a.recipient_name);
            if (!customerPhone && a.phone) setCustomerPhone(a.phone);
          }
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const applySavedAddress = (a: SavedAddress) => {
    setCustomerName(a.recipient_name || customerName);
    setCustomerPhone(a.phone || customerPhone);
    if (NEPAL_PROVINCES[a.province]) {
      setProvince(a.province);
    }
    setDistrict(a.district);
    setMunicipality(a.municipality);
    setWard(a.ward_number);
    setAddress(a.street_address);
    toast.success(lang === 'ne' ? `"${a.label}" ठेगाना भरियो।` : `Filled "${a.label}" address.`);
  };

  const revalidate = async (nextOptions = coopOptions) => {
    if (cart.length === 0) return;
    setValidating(true);
    setValidationError('');
    const res = await apiFetch<{ groups: ValidatedGroup[]; grandTotal: number; codOtpThresholdNpr?: number }>('/api/checkout/validate-cart', {
      method: 'POST',
      body: JSON.stringify({
        items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
        coopOptions: nextOptions,
      }),
    });
    setValidating(false);
    if (res.ok) {
      setGroups(res.data.groups);
      setGrandTotal(res.data.grandTotal);
      if (typeof res.data.codOtpThresholdNpr === 'number') {
        setCodOtpThresholdNpr(res.data.codOtpThresholdNpr);
      }
    } else {
      setValidationError(res.error || 'कार्ट प्रमाणीकरण असफल भयो।');
    }
  };

  useEffect(() => {
    revalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.length]);

  const sendCheckoutOtp = async () => {
    if (!customerPhone.trim()) {
      toast.error(lang === 'ne' ? 'पहिले मोबाइल नम्बर प्रविष्ट गर्नुहोस्।' : 'Enter mobile number first.');
      return;
    }
    setOtpSending(true);
    setOtpNotice('');
    const res = await apiFetch<{
      smsSent?: boolean;
      cooldownSeconds?: number;
      localOtpNotice?: string;
      error?: string;
    }>('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone: customerPhone, purpose: 'guest_checkout' }),
    });
    setOtpSending(false);
    if (!res.ok) {
      if (res.data?.cooldownSeconds) setOtpCooldown(Number(res.data.cooldownSeconds));
      toast.error(res.error || (lang === 'ne' ? 'OTP पठाउन सकिएन।' : 'Failed to send OTP.'));
      return;
    }
    if (res.data.localOtpNotice) {
      setOtpNotice(res.data.localOtpNotice);
      setOtpCooldown(60);
      return;
    }
    if (!res.data.smsSent) {
      toast.error(
        res.data.error ||
          (lang === 'ne'
            ? 'SMS डेलिभरी हुन सकेन। कृपया केही समयपछि पुनः प्रयास गर्नुहोस्।'
            : 'SMS could not be delivered. Please try again later.')
      );
      return;
    }
    setOtpCooldown(60);
    toast.success(lang === 'ne' ? 'OTP पठाइयो।' : 'OTP sent.');
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { name?: string; phone?: string; address?: string } = {};
    if (customerName.trim().length < 2) {
      nextErrors.name = lang === 'ne' ? 'कृपया तपाईंको पूरा नाम लेख्नुहोस्।' : 'Please enter your full name.';
    }
    const cleanPhone = normalizeLocalPhone(customerPhone);
    if (!/^9[678]\d{8}$/.test(cleanPhone)) {
      nextErrors.phone =
        lang === 'ne'
          ? 'कृपया १० अंकको सही नेपाली मोबाइल नम्बर लेख्नुहोस् (जस्तै: 98XXXXXXXX)।'
          : 'Please enter a valid 10-digit Nepali mobile number (e.g., 98XXXXXXXX).';
    }
    if (address.trim().length < 3) {
      nextErrors.address =
        lang === 'ne'
          ? 'कृपया डेलिभरी टोल, चोक वा नजिकको चिनारी लेख्नुहोस्।'
          : 'Please enter your street or landmark address.';
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast.error(
        lang === 'ne'
          ? 'कृपया रातो चिन्ह लगाइएका ठेगाना विवरण सच्याउनुहोस्।'
          : 'Please fix the highlighted address fields.'
      );
      return;
    }
    if (needsOtp && !otpCode.trim()) {
      toast.error(
        lang === 'ne'
          ? 'अर्डर पुष्टि गर्न पहिले मोबाइल OTP कोड पठाएर प्रविष्ट गर्नुहोस्।'
          : 'Please send and enter the mobile OTP code to verify your order.'
      );
      return;
    }
    if (paymentMethod !== 'cod' && paymentReference.trim().length < 4) {
      toast.error(
        lang === 'ne'
          ? 'बैंक वा QR भुक्तानीका लागि कम्तीमा ४ अक्षरको ट्रान्जेक्सन रिफरेन्स नम्बर लेख्नुहोस्।'
          : 'Please enter a valid payment reference / voucher ID (min 4 chars).'
      );
      return;
    }
    if (submittingRef.current) return;
    submittingRef.current = true;
    setPlacing(true);
    try {
      const res = await apiFetch<{ orders: CreatedOrderSummary[]; phoneVerifiedUpdated?: boolean }>(
        '/api/checkout/place-order',
        {
          method: 'POST',
          body: JSON.stringify({
            items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
            coopOptions,
            customerName: customerName.trim().normalize('NFC'),
            customerPhone: cleanPhone,
            customerEmail: customerEmail.trim(),
            deliveryProvince: province,
            deliveryDistrict: district.trim().normalize('NFC'),
            deliveryMunicipality: municipality,
            deliveryWard: ward.trim(),
            deliveryAddress: address.trim().normalize('NFC'),
            deliveryNote: note.trim().normalize('NFC'),
            paymentMethod,
            paymentReference: paymentReference.trim(),
            otpCode: needsOtp ? otpCode.trim() : undefined,
            idempotencyKey,
          }),
        }
      );
      if (!res.ok) {
        toast.error(res.error || 'अर्डर पेश गर्न सकिएन।');
        return;
      }
      if (res.data.phoneVerifiedUpdated) {
        refreshSession().catch(() => undefined);
      }
      try {
        window.localStorage.setItem(
          'guest_checkout_address_v1',
          JSON.stringify({
            customerName,
            customerPhone: cleanPhone,
            customerEmail,
            province,
            district,
            municipality,
            ward,
            address,
          })
        );
      } catch {
        // Ignore storage errors
      }
      setConfirmedOrders(res.data.orders);
      clearCart();
      toast.success(lang === 'ne' ? 'अर्डर सफलतापूर्वक पुष्टि भयो!' : 'Orders confirmed!');
    } finally {
      submittingRef.current = false;
      setPlacing(false);
    }
  };

  if (confirmedOrders) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-[#0F6B46]">
              <CheckCircle2 className="w-7 h-7" />
              <div>
                <h1 className="font-display text-2xl font-bold text-[#18181B]">
                  {lang === 'ne' ? 'तपाईंको अर्डर पुष्टि भयो!' : 'Order Confirmed!'}
                </h1>
                <p className="text-xs text-[#1F2937]">
                  {lang === 'ne'
                    ? `प्रत्येक विक्रेता संस्था/समूहको लागि छुट्टाछुट्टै ${toNepaliDigits(confirmedOrders.length)} अर्डर सिर्जना गरिएको छ।`
                    : `${confirmedOrders.length} organization/producer order(s) created from your cart.`}
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" />
              {lang === 'ne' ? 'प्रिन्ट' : 'Print'}
            </Button>
          </div>

          <div className="space-y-3">
            {confirmedOrders.map((o) => (
              <div key={o.id} className="p-4 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/cooperatives?q=${encodeURIComponent(
                            (lang === 'ne' ? o.cooperativeNameNe : o.cooperativeNameEn) ||
                              o.cooperativeNameNe ||
                              o.cooperativeNameEn
                          )}`
                        )
                      }
                      className="font-semibold text-sm text-[#18181B] hover:text-[#0F6B46] hover:underline cursor-pointer text-left block"
                    >
                      {lang === 'ne' ? o.cooperativeNameNe : o.cooperativeNameEn}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/track-order?orderNumber=${o.orderNumber}&token=${o.guestAccessToken}`)}
                      className="text-xs font-mono text-[#1F2937] hover:text-[#0F6B46] hover:underline cursor-pointer block"
                    >
                      {o.orderNumber} · {o.invoiceNumber}
                    </button>
                  </div>
                  <span className="font-bold text-sm text-[#18181B] tabular-nums">{formatNPR(o.totalNpr, lang)}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E7EB] text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[#4B5563] truncate max-w-[200px]">
                      Token: {o.guestAccessToken}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(o.guestAccessToken);
                        toast.success(lang === 'ne' ? 'टोकन कपी भयो।' : 'Token copied.');
                      }}
                      className="text-[#18181B] hover:text-[#0F6B46] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      {lang === 'ne' ? 'कपी' : 'Copy'}
                    </button>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate(`/track-order?orderNumber=${o.orderNumber}&token=${o.guestAccessToken}`)}
                  >
                    {lang === 'ne' ? 'अर्डर र बिल ट्र्याक गर्नुहोस्' : 'Track Order & Invoice'}
                  </Button>
                </div>
                {(gateways.esewa || gateways.khalti || gateways.fonepay) && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E5E7EB]">
                    {gateways.esewa && (
                      <Button
                        size="sm"
                        disabled={Boolean(launchingGateway)}
                        onClick={() => launchOnlineGateway('esewa', o)}
                        className="bg-[#60BB46] hover:bg-[#52A13B] text-white"
                      >
                        {launchingGateway === `esewa:${o.orderNumber}` ? '...' : 'eSewa बाट तिर्नुहोस्'}
                      </Button>
                    )}
                    {gateways.khalti && (
                      <Button
                        size="sm"
                        disabled={Boolean(launchingGateway)}
                        onClick={() => launchOnlineGateway('khalti', o)}
                        className="bg-[#5C2D91] hover:bg-[#4B2378] text-white"
                      >
                        {launchingGateway === `khalti:${o.orderNumber}` ? '...' : 'Khalti बाट तिर्नुहोस्'}
                      </Button>
                    )}
                    {gateways.fonepay && (
                      <Button
                        size="sm"
                        disabled={Boolean(launchingGateway)}
                        onClick={() => launchOnlineGateway('fonepay', o)}
                        className="bg-[#D71920] hover:bg-[#B7151B] text-white"
                      >
                        {launchingGateway === `fonepay:${o.orderNumber}` ? '...' : 'Fonepay बाट तिर्नुहोस्'}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {!user && (
            <div className="p-4 rounded-xl bg-[#EAF4EE] border border-[#C6DCCE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-[#18181B]">
                  {lang === 'ne'
                    ? 'अर्डर सुरक्षित राख्न र पछि सजिलै ट्र्याक गर्न खाता बनाउनुहोस् (ऐच्छिक)'
                    : 'Save your details & track future orders with an optional account'}
                </p>
                <p className="text-xs text-[#1F2937]">
                  {lang === 'ne'
                    ? 'अहिले अतिथि रूपमै अर्डर पक्का भइसकेको छ—खाता बनाउँदा अर्को पटक ठेगाना दोहोर्याउनु पर्दैन।'
                    : 'Your guest order is already confirmed. Creating an account just saves your address for next time.'}
                </p>
              </div>
              <Button variant="outline" size="sm" className="bg-white shrink-0" onClick={() => navigate('/login')}>
                {lang === 'ne' ? 'खाता खोल्नुहोस् / लगइन' : 'Create Account'}
              </Button>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <Button onClick={() => navigate('/marketplace')}>
              {lang === 'ne' ? 'बजारमा फर्कनुहोस्' : 'Continue Shopping'}
            </Button>
            {user && (
              <Button variant="outline" onClick={() => navigate('/account')}>
                {lang === 'ne' ? 'मेरो अर्डरहरू हेर्नुहोस्' : 'View My Orders'}
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#18181B]">
          {lang === 'ne' ? 'तपाईंको कार्ट खाली छ' : 'Your Cart is Empty'}
        </h1>
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={() => navigate('/marketplace')}>
            {lang === 'ne' ? 'उत्पादनहरू हेर्नुहोस्' : 'Explore Marketplace'}
          </Button>
          <Button variant="outline" onClick={() => navigate('/track-order')}>
            {lang === 'ne' ? 'अर्डर ट्र्याक गर्नुहोस्' : 'Track an Order'}
          </Button>
        </div>
      </div>
    );
  }

  const addressComplete = Boolean(customerName.trim().length >= 2 && /^9[678]\d{8}$/.test(normalizeLocalPhone(customerPhone)) && address.trim().length >= 3);
  const deliveryReady = groups.length > 0 && !validating;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="space-y-4 mb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B]">
          {lang === 'ne' ? 'छिटो अतिथि चेकआउट (Guest Checkout)' : 'Fast Guest Checkout'}
        </h1>
        {/* 3-Step Visual Progress Indicator */}
        <ol className="grid grid-cols-3 gap-2 sm:gap-3 text-xs sm:text-sm" aria-label={lang === 'ne' ? 'चेकआउट चरणहरू' : 'Checkout steps'}>
          {[
            { num: '१', numEn: '1', labelNe: 'ठेगाना', labelEn: 'Address', done: addressComplete },
            { num: '२', numEn: '2', labelNe: 'डेलिभरी', labelEn: 'Delivery', done: addressComplete && deliveryReady },
            { num: '३', numEn: '3', labelNe: 'भुक्तानी', labelEn: 'Payment', done: addressComplete && deliveryReady && (paymentMethod === 'cod' || paymentReference.trim().length >= 4) },
          ].map((step) => (
            <li
              key={step.numEn}
              className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border font-semibold transition-colors ${
                step.done
                  ? 'bg-[#EAF4EE] border-[#0F6B46] text-[#0F6B46]'
                  : 'bg-white border-[#E5E7EB] text-[#1F2937]'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-xs flex items-center justify-center shrink-0 ${
                  step.done ? 'bg-[#0F6B46] text-white' : 'bg-[#F3F4F6] text-[#18181B]'
                }`}
              >
                {lang === 'ne' ? step.num : step.numEn}
              </span>
              <span className="truncate">{lang === 'ne' ? step.labelNe : step.labelEn}</span>
            </li>
          ))}
        </ol>
      </div>

      {validationError && (
        <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-[#B91C1C]">
          {validationError}
        </div>
      )}

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Buyer & Delivery Details */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4">
            <h2 className="font-semibold text-base text-[#18181B]">
              {lang === 'ne' ? '१. ग्राहक तथा डेलिभरी ठेगाना' : '1. Buyer & Delivery Details'}
            </h2>
            <p className="text-xs text-[#1F2937]">
              {lang === 'ne'
                ? 'दर्ता अनिवार्य छैन — अतिथिको रूपमा सीधै अर्डर गर्न सक्नुहुन्छ।'
                : 'Guest checkout supported — no registration required.'}
            </p>

            {savedAddresses.length > 0 && (
              <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB] space-y-2">
                <p className="text-xs font-medium text-[#18181B] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#0F6B46]" />
                  {lang === 'ne' ? 'सुरक्षित ठेगानाबाट भर्नुहोस्:' : 'Quick-fill from saved addresses:'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {savedAddresses.map((a) => (
                    <Button key={a.id} type="button" size="sm" variant="outline" onClick={() => applySavedAddress(a)}>
                      {a.label} · {a.district}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'पूरा नाम *' : 'Full Name *'}</label>
                <Input
                  required
                  autoComplete="name"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (fieldErrors.name) setFieldErrors((f) => ({ ...f, name: undefined }));
                  }}
                />
                {fieldErrors.name && <p className="text-xs text-[#B91C1C] mt-1">{fieldErrors.name}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ne' ? 'मोबाइल नम्बर (98XXXXXXXX) *' : 'Mobile Number *'}
                </label>
                <Input
                  required
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  maxLength={14}
                  value={customerPhone}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value);
                    if (fieldErrors.phone) setFieldErrors((f) => ({ ...f, phone: undefined }));
                  }}
                  placeholder="98XXXXXXXX"
                />
                {fieldErrors.phone && <p className="text-xs text-[#B91C1C] mt-1">{fieldErrors.phone}</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'जिल्ला खोजेर छान्नुहोस् *' : 'District (Autocomplete) *'}</label>
                <Input
                  list="nepal-district-datalist"
                  required
                  value={district}
                  placeholder={lang === 'ne' ? 'जस्तै: काठमाडौँ, इलाम, कास्की...' : 'Type district name...'}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDistrict(val);
                    const matched = allDistrictEntries.find((item) => item.district === val.trim());
                    if (matched) {
                      setProvince(matched.province);
                      const munList = getMunicipalitiesForDistrict(matched.district);
                      if (munList.length > 0) setMunicipality(munList[0]);
                    }
                  }}
                />
                <datalist id="nepal-district-datalist">
                  {allDistrictEntries.map((item) => (
                    <option key={`${item.province}-${item.district}`} value={item.district} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'प्रदेश *' : 'Province *'}</label>
                <Select
                  value={province}
                  onChange={(e) => {
                    const p = e.target.value;
                    setProvince(p);
                    const nextDists = NEPAL_PROVINCES[p]?.districts || [];
                    if (nextDists.length > 0 && !nextDists.includes(district)) {
                      const firstDist = nextDists[0];
                      setDistrict(firstDist);
                      const munList = getMunicipalitiesForDistrict(firstDist);
                      setMunicipality(munList[0] || '');
                    }
                  }}
                >
                  {Object.entries(NEPAL_PROVINCES).map(([k, p]) => (
                    <option key={k} value={k}>
                      {lang === 'ne' ? p.ne : p.en}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'ne' ? 'नगरपालिका / गा.पा. *' : 'Municipality *'}
                </label>
                <Select value={municipality} onChange={(e) => setMunicipality(e.target.value)}>
                  {getMunicipalitiesForDistrict(district).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'वडा नं.' : 'Ward'}</label>
                <Input inputMode="numeric" value={ward} onChange={(e) => setWard(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{lang === 'ne' ? 'इमेल (ऐच्छिक)' : 'Email (Optional)'}</label>
                <Input type="email" autoComplete="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? 'विस्तृत ठेगाना (टोल/चोक) *' : 'Street / Landmark Address *'}
              </label>
              <Input
                required
                autoComplete="street-address"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  if (fieldErrors.address) setFieldErrors((f) => ({ ...f, address: undefined }));
                }}
              />
              {fieldErrors.address && <p className="text-xs text-[#B91C1C] mt-1">{fieldErrors.address}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                {lang === 'ne' ? 'डेलिभरी निर्देशन (ऐच्छिक)' : 'Delivery Note (Optional)'}
              </label>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
            </div>

            {/* Mobile OTP Verification (only for high-value unverified COD orders > NPR 10,000) */}
            <div className="pt-3 border-t border-[#E5E7EB] space-y-2.5">
              {isVerifiedBuyerPhone ? (
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0F6B46] bg-green-50 border border-green-200 px-3 py-2 rounded-lg">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ne'
                      ? `प्रमाणित मोबाइल नम्बर (${user?.phone}) — अतिरिक्त OTP आवश्यक छैन`
                      : `Verified mobile number (${user?.phone}) — ready for 1-click checkout`}
                  </span>
                </div>
              ) : !needsOtp ? (
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0F6B46] bg-[#E8F4EE] border border-[#B6DCC9] px-3 py-2 rounded-lg">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ne'
                      ? 'छिटो गेस्ट चेकआउट — यो अर्डरमा OTP आवश्यक छैन (QR/सामान्य अर्डर)।'
                      : 'Express guest checkout — no OTP needed for this order.'}
                  </span>
                </div>
              ) : (
                <div className="space-y-2 p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E5E7EB]">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#18181B]">
                    <ShieldCheck className="w-4 h-4 text-[#0F6B46] shrink-0" />
                    <span>
                      {lang === 'ne'
                        ? `रु. ${toNepaliDigits(codOtpThresholdNpr)} भन्दा बढीको COD अर्डरको लागि मोबाइल OTP प्रमाणीकरण *`
                        : `Mobile OTP Verification * (Required for COD orders over NPR ${codOtpThresholdNpr})`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="6-digit OTP"
                      className="max-w-[160px] font-mono bg-white"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={otpSending || otpCooldown > 0}
                      onClick={sendCheckoutOtp}
                    >
                      {otpSending
                        ? lang === 'ne'
                          ? 'पठाउँदै...'
                          : 'Sending...'
                        : otpCooldown > 0
                        ? lang === 'ne'
                          ? `पुनः (${otpCooldown}s)`
                          : `Resend (${otpCooldown}s)`
                        : lang === 'ne'
                        ? 'OTP पठाउनुहोस्'
                        : 'Send OTP'}
                    </Button>
                  </div>
                  <p className="text-xs text-[#1F2937]">
                    {lang === 'ne'
                      ? 'एक पटक प्रमाणित भएपछि लगइन खाताबाट भविष्यका अर्डरहरूमा पुनः OTP पर्दैन।'
                      : 'Once verified on a signed-in account, future orders with the same number skip OTP.'}
                  </p>
                  {otpNotice && <p className="text-xs text-[#0F6B46] font-mono">{otpNotice}</p>}
                </div>
              )}
            </div>
          </div>

          {/* Payment Method */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4">
            <h2 className="font-semibold text-base text-[#18181B]">
              {lang === 'ne' ? '२. भुक्तानी विधि छान्नुहोस्' : '2. Payment Method'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'cod',
                  ne: 'डेलिभरीमा नगद (COD)',
                  en: 'Cash on Delivery',
                  hintNe: 'सामान हात परेपछि नगद तिर्नुहोस्',
                  hintEn: 'Pay cash on delivery',
                },
                {
                  id: 'qr_manual',
                  ne: 'QR भुक्तानी (म्यानुअल)',
                  en: 'Manual QR Payment',
                  hintNe: 'eSewa / Khalti / मोबाइल बैंकिङबाट',
                  hintEn: 'Via eSewa / Khalti / Mobile Banking',
                },
                {
                  id: 'bank_transfer',
                  ne: 'बैंक ट्रान्सफर (म्यानुअल)',
                  en: 'Manual Bank Transfer',
                  hintNe: 'बैंक / ConnectIPS बाट भौचर आईडीसहित',
                  hintEn: 'Bank / ConnectIPS with voucher ID',
                },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                    paymentMethod === m.id
                      ? 'border-[#0F6B46] bg-[#E8F4EE]/70 text-[#18181B]'
                      : 'border-[#E5E7EB] bg-white text-[#1F2937] hover:bg-[#FAFAFA]'
                  }`}
                >
                  <span className="block text-xs font-semibold">{lang === 'ne' ? m.ne : m.en}</span>
                  <span className="block text-[13px] text-[#4B5563] mt-0.5">{lang === 'ne' ? m.hintNe : m.hintEn}</span>
                </button>
              ))}
            </div>

            {(paymentMethod === 'bank_transfer' || paymentMethod === 'qr_manual') && (
              <div className="space-y-2 pt-2">
                <label className="block text-xs font-medium">
                  {lang === 'ne'
                    ? 'भुक्तानी भौचर / ट्रान्जेक्सन रिफरेन्स नम्बर * (विक्रेता संस्थाले सर्भरबाट प्रमाणित गर्नेछ)'
                    : 'Payment Reference / Voucher ID * (verified server-side by seller organization)'}
                </label>
                <Input
                  required
                  minLength={4}
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="TXN-2083-XXXX"
                />
              </div>
            )}
          </div>
        </div>

        {/* Right: Multi-Cooperative Order Splitting Summary */}
        <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-24">
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-base text-[#18181B]">
                {lang === 'ne' ? 'विक्रेता अनुसार अर्डर विभाजन' : 'Order Split by Seller Organization'}
              </h2>
              <span className="text-xs text-[#1F2937] tabular-nums">
                {lang === 'ne' ? `${toNepaliDigits(groups.length)} अर्डर` : `${groups.length} order(s)`}
              </span>
            </div>

            {validating ? (
              <div className="h-32 bg-[#F3F4F6] rounded-lg animate-pulse" />
            ) : (
              <div className="space-y-5">
                {groups.map((g) => {
                  const opt = coopOptions[g.cooperative.id] || { deliveryMode: 'delivery', promoCode: '' };
                  return (
                    <div key={g.cooperative.id} className="p-4 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] space-y-3">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => navigate(`/store/${g.cooperative.slug}`)}
                          className="font-semibold text-sm text-[#18181B] hover:text-[#0F6B46] hover:underline cursor-pointer text-left"
                        >
                          {lang === 'ne' ? g.cooperative.store_name_ne : g.cooperative.store_name_en}
                        </button>
                        {g.deliveryConfig?.pickup_enabled ? (
                          <select
                            value={opt.deliveryMode}
                            onChange={(e) => {
                              const next = {
                                ...coopOptions,
                                [g.cooperative.id]: { ...opt, deliveryMode: e.target.value as 'delivery' | 'pickup' },
                              };
                              setCoopOptions(next);
                              revalidate(next);
                            }}
                            className="text-xs border border-[#E5E7EB] rounded px-2 py-1 bg-white"
                          >
                            <option value="delivery">{lang === 'ne' ? 'डेलिभरी' : 'Delivery'}</option>
                            <option value="pickup">{lang === 'ne' ? 'पसलबाट पिकअप' : 'Store Pickup'}</option>
                          </select>
                        ) : (
                          <span className="text-xs text-[#1F2937] inline-flex items-center gap-1">
                            <Truck className="w-3.5 h-3.5" /> {lang === 'ne' ? 'डेलिभरी' : 'Delivery'}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5 text-xs">
                        {g.items.map((item) => (
                          <div key={item.product.id} className="flex justify-between gap-2">
                            {item.product.slug ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/product/${item.product.slug}`)}
                                className="text-[#1F2937] hover:text-[#0F6B46] hover:underline text-left cursor-pointer"
                              >
                                {lang === 'ne' ? item.product.name_ne : item.product.name_en} ×{' '}
                                {lang === 'ne' ? toNepaliDigits(item.quantity) : item.quantity}
                              </button>
                            ) : (
                              <span className="text-[#1F2937]">
                                {lang === 'ne' ? item.product.name_ne : item.product.name_en} ×{' '}
                                {lang === 'ne' ? toNepaliDigits(item.quantity) : item.quantity}
                              </span>
                            )}
                            <span className="tabular-nums font-medium">{formatNPR(item.lineTotal, lang)}</span>
                          </div>
                        ))}
                      </div>

                      {/* Coupon per cooperative */}
                      <div className="space-y-1 pt-1">
                        <div className="flex gap-2">
                          <Input
                            value={opt.promoCode}
                            onChange={(e) =>
                              setCoopOptions({
                                ...coopOptions,
                                [g.cooperative.id]: { ...opt, promoCode: e.target.value },
                              })
                            }
                            placeholder={lang === 'ne' ? 'कूपन कोड' : 'Promo code'}
                            className="h-8 text-xs"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={validating}
                            onClick={() => revalidate(coopOptions)}
                          >
                            {lang === 'ne' ? 'लागू' : 'Apply'}
                          </Button>
                        </div>
                        {g.promoApplied && g.promoCode && (
                          <p className="text-xs text-[#0F6B46] font-medium">
                            {lang === 'ne' ? `कूपन "${g.promoCode}" लागू भयो।` : `Promo "${g.promoCode}" applied.`}
                          </p>
                        )}
                        {g.promoError && <p className="text-xs text-[#DC2626]">{g.promoError}</p>}
                      </div>

                      {paymentMethod === 'bank_transfer' && g.deliveryConfig?.bank_payment_instructions_ne && (
                        <p className="text-xs text-[#1F2937] bg-white p-2 rounded border border-[#E5E7EB]">
                          {g.deliveryConfig.bank_payment_instructions_ne}
                        </p>
                      )}

                      <div className="pt-2 border-t border-[#E5E7EB] space-y-1 text-xs tabular-nums">
                        <div className="flex justify-between text-[#1F2937]">
                          <span>{lang === 'ne' ? 'उप-जम्मा' : 'Subtotal'}</span>
                          <span>{formatNPR(g.subtotal, lang)}</span>
                        </div>
                        {g.discount > 0 && (
                          <div className="flex justify-between text-[#0F6B46]">
                            <span>{lang === 'ne' ? 'छुट' : 'Discount'}</span>
                            <span>-{formatNPR(g.discount, lang)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-[#1F2937]">
                          <span>{lang === 'ne' ? 'डेलिभरी शुल्क' : 'Delivery Fee'}</span>
                          <span>{g.deliveryFee === 0 ? (lang === 'ne' ? 'निःशुल्क' : 'Free') : formatNPR(g.deliveryFee, lang)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-[#18181B] pt-1">
                          <span>{lang === 'ne' ? 'पसल जम्मा' : 'Order Total'}</span>
                          <span>{formatNPR(g.total, lang)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-3 border-t border-[#E5E7EB] flex items-center justify-between">
              <span className="text-sm font-semibold text-[#18181B]">{lang === 'ne' ? 'कुल जम्मा' : 'Grand Total'}</span>
              <span className="text-xl font-bold text-[#0F6B46] tabular-nums">{formatNPR(grandTotal, lang)}</span>
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={placing || validating || !!validationError}>
              {placing
                ? lang === 'ne'
                  ? 'अर्डर प्रक्रिया हुँदैछ...'
                  : 'Placing Order...'
                : lang === 'ne'
                ? 'अर्डर पुष्टि गर्नुहोस्'
                : 'Confirm & Place Order'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

