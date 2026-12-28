import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Home,
  Info,
  Loader2,
  LogIn,
  Pencil,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { Input } from '../components/ui/input';
import { NepaliInput } from '../components/ui/nepali-input';
import { Button } from '../components/ui/button';
import { toast } from 'sonner';

interface NameTranslationResponse {
  translation: {
    name_ne: string;
    name_en: string;
    requested_store_name: string;
    suggested_slug: string;
    sourceScript: 'devanagari' | 'latin' | 'mixed';
    aiTranslated: boolean;
  };
}

export function RegisterCooperativePage() {
  const { lang, user, logout, navigate, refreshSession } = useApp();
  const [submitting, setSubmitting] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpNotice, setOtpNotice] = useState('');
  const [duplicateUpgradePrompt, setDuplicateUpgradePrompt] = useState<string | null>(null);

  const [translatingName, setTranslatingName] = useState(false);
  const [customNamesEdited, setCustomNamesEdited] = useState(false);
  const [showEditNames, setShowEditNames] = useState(false);
  const lastTranslatedSeedRef = useRef('');
  const otpInputRef = useRef<HTMLInputElement | null>(null);

  const isBuyerUpgrade = user?.role === 'buyer';
  const isExistingCoopOrAdmin = Boolean(user && user.role !== 'buyer');

  const [form, setForm] = useState({
    primaryName: '',
    nameNe: '',
    nameEn: '',
    requestedStoreName: '',
    requestedSlug: '',
    contactPhone: '',
    otpCode: '',
    hpField: '',
    cooperativeType: '' as '' | 'producer_cooperative' | 'farmers_group' | 'home_based_producer',
  });

  useEffect(() => {
    if (user?.role === 'buyer') {
      setDuplicateUpgradePrompt(null);
      setForm((prev) => ({
        ...prev,
        contactPhone: prev.contactPhone || user.phone || '',
      }));
    }
  }, [user]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = window.setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [otpCooldown]);

  const translatePrimaryName = async (seed: string, force = false) => {
    const clean = seed.trim();
    if (clean.length < 2) return null;
    if (!force && clean === lastTranslatedSeedRef.current && form.nameNe && form.nameEn) {
      return {
        name_ne: form.nameNe,
        name_en: form.nameEn,
        requested_store_name: form.requestedStoreName || clean,
        suggested_slug: form.requestedSlug,
      };
    }

    setTranslatingName(true);
    const res = await apiFetch<NameTranslationResponse>('/api/cooperatives/translate-name', {
      method: 'POST',
      body: JSON.stringify({ name: clean }),
    });
    setTranslatingName(false);

    if (!res.ok || !res.data?.translation) return null;

    const t = res.data.translation;
    lastTranslatedSeedRef.current = clean;
    setForm((prev) => ({
      ...prev,
      nameNe: customNamesEdited && prev.nameNe ? prev.nameNe : t.name_ne,
      nameEn: customNamesEdited && prev.nameEn ? prev.nameEn : t.name_en,
      requestedStoreName: prev.requestedStoreName || t.requested_store_name || clean,
      requestedSlug: prev.requestedSlug || t.suggested_slug,
    }));
    return t;
  };

  useEffect(() => {
    const clean = form.primaryName.trim();
    if (clean.length < 3 || customNamesEdited) return;
    if (clean === lastTranslatedSeedRef.current && form.nameNe && form.nameEn) return;

    const handle = window.setTimeout(() => {
      void translatePrimaryName(clean);
    }, 550);

    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.primaryName, customNamesEdited]);

  const handleSendOtp = async () => {
    if (!form.contactPhone.trim()) {
      toast.error(lang === 'ne' ? 'कृपया पहिले मोबाइल नम्बर प्रविष्ट गर्नुहोस्।' : 'Please enter your mobile number first.');
      return;
    }
    setOtpSending(true);
    setOtpNotice('');
    const res = await apiFetch<{
      ok: boolean;
      smsConfigured: boolean;
      smsSent: boolean;
      cooldownSeconds?: number;
      localOtpNotice?: string;
      error?: string;
    }>('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone: form.contactPhone.trim(), purpose: 'coop_registration' }),
    });
    setOtpSending(false);
    if (!res.ok) {
      if (res.data?.cooldownSeconds) setOtpCooldown(Number(res.data.cooldownSeconds));
      toast.error(res.error || (lang === 'ne' ? 'OTP पठाउन सकिएन।' : 'Failed to send OTP.'));
      return;
    }
    if (res.data.localOtpNotice) {
      setOtpSent(true);
      setOtpCooldown(60);
      setOtpNotice(res.data.localOtpNotice);
      window.setTimeout(() => otpInputRef.current?.focus(), 80);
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
    setOtpSent(true);
    setOtpCooldown(60);
    window.setTimeout(() => otpInputRef.current?.focus(), 80);
    toast.success(lang === 'ne' ? 'Akash SMS मार्फत ६-अंकको OTP पठाइयो।' : '6-digit OTP sent via Akash SMS.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.primaryName.trim();
    if (cleanName.length < 2) {
      toast.error(
        lang === 'ne' ? 'कृपया संस्था, सहकारी वा समूहको नाम प्रविष्ट गर्नुहोस्।' : 'Please enter your organization or group name.'
      );
      return;
    }
    if (!form.contactPhone.trim()) {
      toast.error(lang === 'ne' ? 'कृपया मोबाइल नम्बर प्रविष्ट गर्नुहोस्।' : 'Please enter your mobile number.');
      return;
    }
    if (!otpSent && form.otpCode.trim().length < 4) {
      toast.error(
        lang === 'ne'
          ? 'पहिले "OTP पठाउनुहोस्" बटन थिचेर मोबाइलमा आएको ६-अंकको कोड राख्नुहोस्।'
          : 'Click "Send OTP" first, then enter the 6-digit code sent to your mobile.'
      );
      return;
    }
    if (!form.otpCode.trim() || form.otpCode.trim().length < 4) {
      toast.error(
        lang === 'ne'
          ? 'कृपया ६-अंकको OTP कोड प्रविष्ट गर्नुहोस्।'
          : 'Please enter the 6-digit mobile OTP code.'
      );
      return;
    }

    setDuplicateUpgradePrompt(null);
    setSubmitting(true);

    let resolvedNe = form.nameNe.trim();
    let resolvedEn = form.nameEn.trim();
    let resolvedStore = form.requestedStoreName.trim() || cleanName;
    let resolvedSlug = form.requestedSlug.trim();

    if (!customNamesEdited && (!resolvedNe || !resolvedEn || cleanName !== lastTranslatedSeedRef.current)) {
      const t = await translatePrimaryName(cleanName);
      if (t) {
        resolvedNe = t.name_ne;
        resolvedEn = t.name_en;
        resolvedStore = resolvedStore || t.requested_store_name;
        resolvedSlug = resolvedSlug || t.suggested_slug;
      }
    }

    const res = await apiFetch<{
      cooperative?: { id: string; status: string };
      upgradedFromBuyer?: boolean;
      code?: string;
    }>('/api/cooperatives/register', {
      method: 'POST',
      body: JSON.stringify({
        primaryName: cleanName,
        nameNe: resolvedNe || undefined,
        nameEn: resolvedEn || undefined,
        requestedStoreName: resolvedStore,
        requestedSlug: resolvedSlug || undefined,
        contactPhone: form.contactPhone.trim(),
        otpCode: form.otpCode.trim(),
        cooperativeType: form.cooperativeType || undefined,
        upgradeExistingAccount: isBuyerUpgrade,
        hpField: form.hpField,
      }),
    });

    setSubmitting(false);

    if (!res.ok) {
      if (res.data?.code === 'EXISTING_ACCOUNT_LOGIN_TO_UPGRADE') {
        setDuplicateUpgradePrompt(
          res.error ||
            (lang === 'ne'
              ? 'यो मोबाइल नम्बर पहिले नै खातामा दर्ता भइसकेको छ।'
              : 'This mobile number is already registered.')
        );
      }
      toast.error(res.error || (lang === 'ne' ? 'दर्ता असफल भयो।' : 'Registration failed.'));
      return;
    }

    await refreshSession();
    toast.success(
      res.data.upgradedFromBuyer
        ? lang === 'ne'
          ? 'तपाईंको खाता अपग्रेड भयो! अब ड्यासबोर्ड चेकलिस्टबाट संस्थाको वर्ग, ठेगाना, लोगो र उत्पादन पूरा गर्नुहोस्।'
          : 'Account upgraded! Complete your category, address, logo, and products in the dashboard checklist.'
        : lang === 'ne'
        ? 'बधाई छ! मोबाइल OTP प्रमाणित भई तपाईंको पसल खुल्यो — अब ड्यासबोर्ड चेकलिस्टबाट बाँकी विवरण पूरा गर्नुहोस्।'
        : 'Store created and OTP verified! Complete your remaining profile details from the dashboard checklist.'
    );
    navigate('/cooperative');
  };

  if (isExistingCoopOrAdmin && user) {
    const dashboardPath = user.role === 'super_admin' ? '/super-admin' : '/cooperative';
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2.5 text-[#18181B]">
            <Info className="w-5 h-5 text-[#0F6B46] shrink-0" />
            <h1 className="font-display text-xl sm:text-2xl font-bold">
              {lang === 'ne'
                ? 'तपाईंको संस्था / समूह वा एडमिन खाता पहिले नै सक्रिय छ'
                : 'Your Organization or Admin Account Is Already Active'}
            </h1>
          </div>
          <p className="text-sm text-[#1F2937] leading-relaxed">
            {lang === 'ne'
              ? `तपाईं हाल ${user.email || user.phone} बाट लगइन हुनुहुन्छ। एउटै खाताबाट अर्को छुट्टै संस्था वा समूह दर्ता गर्न मिल्दैन। तपाईं सिधै आफ्नो ड्यासबोर्डमा जान सक्नुहुन्छ, वा अर्को नयाँ संस्था दर्ता गर्न पहिले बाहिर निस्कन सक्नुहुन्छ।`
              : `You are currently signed in as ${user.email || user.phone}. A single account cannot register a second organization. Open your dashboard below, or sign out first to register another organization.`}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button type="button" onClick={() => navigate(dashboardPath)}>
              {lang === 'ne' ? 'मेरो ड्यासबोर्डमा जानुहोस्' : 'Go to My Dashboard'}
            </Button>
            <Button type="button" variant="outline" onClick={() => navigate('/marketplace')}>
              {lang === 'ne' ? 'बजार हेर्नुहोस्' : 'Browse Marketplace'}
            </Button>
            <Button type="button" variant="outline" onClick={logout}>
              {lang === 'ne' ? 'नयाँ संस्था दर्ता गर्न बाहिर निस्कनुहोस्' : 'Sign Out to Register Another'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      {/* Header */}
      <div className="space-y-1.5 border-b border-[#E5E7EB] pb-4">
        <p className="text-xs font-semibold text-[#0F6B46]">
          {lang === 'ne'
            ? 'सहकारी, समूह तथा घरैका उत्पादक अनबोर्डिङ'
            : 'Cooperatives, Groups & Home-Based Producers'}
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B]">
          {lang === 'ne' ? 'नाम र मोबाइल OTP बाट तुरुन्त पसल खोल्नुहोस्' : 'Open Your Shop With Name & Mobile OTP'}
        </h1>
        <p className="text-xs sm:text-sm text-[#1F2937]">
          {lang === 'ne'
            ? 'ठूलो सहकारी होस्, कृषक/महिला समूह होस् वा घरैबाट अचार, मह, कपडा वा साना सामग्री बनाउने उद्यमी — सिर्फ नाम र मोबाइल नम्बर प्रमाणित गरेर आजै सुरु गर्नुहोस्।'
            : 'Whether you run a cooperative, a community group, or make products from home — just enter your name and verify mobile OTP to start today.'}
        </p>
      </div>

      {/* Buyer Upgrade Banner */}
      {isBuyerUpgrade && (
        <div className="p-4 rounded-xl border border-[#0F6B46]/30 bg-[#0F6B46]/5 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0F6B46]">
            <Store className="w-4 h-4 shrink-0" />
            <span>
              {lang === 'ne'
                ? 'क्रेता खाताबाट सिधै विक्रेता संस्था खातामा स्तरोन्नति'
                : 'Upgrade Signed-In Buyer Account to Organization Seller'}
            </span>
          </div>
          <p className="text-xs text-[#1F2937] leading-relaxed">
            {lang === 'ne'
              ? `तपाईं हाल ${user.phone || user.email} बाट लगइन हुनुहुन्छ। संस्थाको नाम लेखी तल मोबाइल OTP प्रमाणित गर्नुभएमा यही खाता स्वतः संस्था प्रशासकमा स्तरोन्नति हुनेछ।`
              : `You are signed in as ${user.phone || user.email}. Enter your organization name and verify OTP below to upgrade immediately.`}
          </p>
        </div>
      )}

      {/* Ultra-Fast Single Screen Form */}
      <form onSubmit={handleSubmit} className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-7 space-y-6">
        {/* 0. Quick 3-option Seller Category Selector */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-1">
            <p className="text-xs font-semibold text-[#18181B]">
              {lang === 'ne' ? 'तपाईं कसको रूपमा बेच्दै हुनुहुन्छ? (ऐच्छिक)' : 'Who are you selling as? (Optional)'}
            </p>
            <p className="text-[13px] text-[#4B5563]">
              {lang === 'ne' ? 'पछि १५ वर्गमध्ये बदल्न मिल्छ' : 'Can pick from 15 types later'}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                {
                  value: 'home_based_producer',
                  icon: Home,
                  ne: 'घरैको / व्यक्तिगत',
                  en: 'Home / Individual',
                  hintNe: 'दर्ता बिना सुरु',
                  hintEn: 'No reg needed',
                },
                {
                  value: 'farmers_group',
                  icon: Users,
                  ne: 'कृषक / महिला समूह',
                  en: 'Community Group',
                  hintNe: 'समूहगत उत्पादन',
                  hintEn: 'Group selling',
                },
                {
                  value: 'producer_cooperative',
                  icon: Building2,
                  ne: 'सहकारी / संस्था',
                  en: 'Cooperative / Org',
                  hintNe: 'दर्ता भएको संस्था',
                  hintEn: 'Registered entity',
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = form.cooperativeType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      cooperativeType: prev.cooperativeType === opt.value ? '' : opt.value,
                    }))
                  }
                  className={`flex items-center sm:flex-col sm:text-center gap-2.5 sm:gap-1 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0C2E22] text-white border-[#0C2E22]'
                      : 'bg-[#FAFAFA] text-[#18181B] border-[#E5E7EB] hover:border-[#0F6B46]'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#F0B44C]' : 'text-[#0F6B46]'}`} />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-tight">{lang === 'ne' ? opt.ne : opt.en}</p>
                    <p className={`text-[13px] leading-tight mt-0.5 ${active ? 'text-white' : 'text-[#4B5563]'}`}>
                      {lang === 'ne' ? opt.hintNe : opt.hintEn}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
          {form.cooperativeType === 'home_based_producer' && (
            <p className="text-[13px] text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA] rounded-lg px-3 py-1.5">
              {lang === 'ne'
                ? 'घरैबाट सुरु गर्दा दर्ता नम्बर वा PAN अनिवार्य छैन — पछि व्यवसाय बढेपछि यही खाताबाट स्तरोन्नति गर्न सकिन्छ।'
                : 'No registration or PAN is required to start from home — upgrade on the same account whenever your business grows.'}
            </p>
          )}
        </div>

        {/* 1. Organization / Producer Name + Auto-Translation */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-[#18181B]">
            {form.cooperativeType === 'home_based_producer'
              ? lang === 'ne'
                ? '१. तपाईंको नाम वा घरेलु पसलको नाम *'
                : '1. Your Name or Home Shop Name *'
              : lang === 'ne'
              ? '१. संस्था, समूह वा उत्पादकको नाम *'
              : '1. Organization, Group or Producer Name *'}
          </label>
          <NepaliInput
            required
            defaultAutoNepali={false}
            value={form.primaryName}
            onValueChange={(val) => setForm((prev) => ({ ...prev, primaryName: val }))}
            placeholder={
              form.cooperativeType === 'home_based_producer'
                ? lang === 'ne'
                  ? 'उदा: लक्ष्मी गिरी अचार घर वा Laxmi Homemade Pickles'
                  : 'e.g. Laxmi Homemade Pickles or Gita Kitchen'
                : lang === 'ne'
                ? 'उदा: सगरमाथा कृषि सहकारी वा लक्ष्मी अचार घर'
                : 'e.g. Sagarmatha Agro Coop or Laxmi Homemade'
            }
          />

          {(translatingName || form.nameNe || form.nameEn) && (
            <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2.5 space-y-2">
              <div className="flex items-start justify-between gap-2 text-xs">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  {translatingName ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F6B46] shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0F6B46] shrink-0 mt-0.5" />
                  )}
                  <div className="text-[#1F2937] break-words leading-relaxed min-w-0">
                    {translatingName ? (
                      <span>
                        {lang === 'ne'
                          ? 'नेपाली र English नाम स्वतः तयार हुँदैछ...'
                          : 'Preparing Nepali & English names...'}
                      </span>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:gap-x-3 gap-y-0.5">
                        <span>
                          <strong className="text-[#18181B]">{lang === 'ne' ? 'नेपाली:' : 'NE:'}</strong>{' '}
                          {form.nameNe || '—'}
                        </span>
                        <span>
                          <strong className="text-[#18181B]">EN:</strong> {form.nameEn || '—'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEditNames((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E5E7EB] bg-white text-xs font-semibold text-[#18181B] hover:border-[#0F6B46] hover:text-[#0F6B46] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  {showEditNames
                    ? lang === 'ne'
                      ? 'बन्द'
                      : 'Done'
                    : lang === 'ne'
                    ? 'सच्याउनुहोस्'
                    : 'Edit'}
                </button>
              </div>

              {showEditNames && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-[#E5E7EB]">
                  <div>
                    <label className="block text-xs text-[#1F2937] mb-1">
                      {lang === 'ne' ? 'नेपाली नाम' : 'Nepali Name'}
                    </label>
                    <NepaliInput
                      defaultAutoNepali={true}
                      showHelper={false}
                      value={form.nameNe}
                      onValueChange={(val) => {
                        setCustomNamesEdited(true);
                        setForm((prev) => ({ ...prev, nameNe: val }));
                      }}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#1F2937] mb-1">
                      {lang === 'ne' ? 'English Name' : 'English Name'}
                    </label>
                    <Input
                      value={form.nameEn}
                      onChange={(e) => {
                        setCustomNamesEdited(true);
                        setForm((prev) => ({ ...prev, nameEn: e.target.value }));
                      }}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. Mobile Number + SMS OTP */}
        <div className="p-4 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#18181B]">
              <ShieldCheck className="w-4 h-4 text-[#0F6B46]" />
              <span>
                {lang === 'ne' ? '२. मोबाइल नम्बर र SMS OTP प्रमाणीकरण *' : '2. Mobile Number & SMS OTP Verification *'}
              </span>
            </div>
            {otpSent && (
              <span className="text-xs font-medium text-[#0F6B46]">
                {lang === 'ne' ? 'OTP पठाइयो' : 'OTP Sent'}
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <Input
              required
              type="tel"
              inputMode="tel"
              value={form.contactPhone}
              onChange={(e) => {
                setOtpSent(false);
                setOtpNotice('');
                setForm((prev) => ({ ...prev, contactPhone: e.target.value }));
              }}
              placeholder="98XXXXXXXX"
              className="flex-1 bg-white tabular-nums"
            />
            <Button
              type="button"
              variant="outline"
              disabled={otpSending || otpCooldown > 0 || !form.contactPhone.trim()}
              onClick={() => void handleSendOtp()}
              className="whitespace-nowrap shrink-0 bg-white"
            >
              {otpSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              {otpSending
                ? lang === 'ne'
                  ? 'पठाउँदै...'
                  : 'Sending...'
                : otpCooldown > 0
                ? lang === 'ne'
                  ? `पुनः पठाउनुहोस् (${otpCooldown}s)`
                  : `Resend (${otpCooldown}s)`
                : lang === 'ne'
                ? 'OTP पठाउनुहोस्'
                : 'Send OTP'}
            </Button>
          </div>

          {otpNotice && (
            <p className="text-xs text-[#0F6B46] font-mono bg-white border border-[#E5E7EB] rounded-lg px-2.5 py-1.5">
              {otpNotice}
            </p>
          )}

          {otpSent || form.otpCode.length > 0 ? (
            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                {lang === 'ne' ? '६-अंकको OTP कोड प्रविष्ट गर्नुहोस् *' : 'Enter 6-Digit OTP Code *'}
              </label>
              <Input
                ref={otpInputRef}
                required
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={form.otpCode}
                onChange={(e) => setForm((prev) => ({ ...prev, otpCode: e.target.value.replace(/[^0-9]/g, '') }))}
                placeholder="123456"
                className="max-w-xs bg-white font-mono tabular-nums tracking-widest text-base"
              />
            </div>
          ) : (
            <p className="text-[13px] text-[#4B5563]">
              {lang === 'ne'
                ? 'माथि मोबाइल नम्बर लेखेर "OTP पठाउनुहोस्" थिचेपछि ६-अंकको कोड राख्ने बक्स खुल्नेछ।'
                : 'Enter your mobile number and tap "Send OTP" above to reveal the 6-digit code field.'}
            </p>
          )}
          {/* Off-screen honeypot field for automated bot protection */}
          <div aria-hidden="true" className="hidden">
            <label htmlFor="coop-hp-field">Website</label>
            <input
              id="coop-hp-field"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={form.hpField}
              onChange={(e) => setForm((prev) => ({ ...prev, hpField: e.target.value }))}
            />
          </div>
        </div>

        {duplicateUpgradePrompt && !isBuyerUpgrade && (
          <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {lang === 'ne'
                    ? 'यो मोबाइल नम्बर पहिले नै क्रेता खातामा दर्ता भइसकेको छ?'
                    : 'Already Registered This Phone as a Buyer?'}
                </p>
                <p className="text-amber-800 leading-relaxed">{duplicateUpgradePrompt}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pl-6">
              <Button type="button" size="sm" onClick={() => navigate('/login?redirect=/register-cooperative')}>
                <LogIn className="w-3.5 h-3.5" />
                {lang === 'ne'
                  ? 'लगइन गरेर यही खाता विक्रेता संस्थामा अपग्रेड गर्नुहोस्'
                  : 'Sign In & Upgrade Existing Account'}
              </Button>
            </div>
          </div>
        )}

        {/* What happens next */}
        <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3.5 py-2.5 text-xs text-[#1F2937] leading-relaxed">
          <span className="font-semibold text-[#18181B]">
            {lang === 'ne' ? 'यसपछिको सजिलो चरण:' : 'Simple steps right after signup:'}
          </span>{' '}
          {lang === 'ne'
            ? '१. ठेगाना र सम्पर्क व्यक्ति  •  २. दर्ता / कागजात (होम सेलरका लागि ऐच्छिक)  •  ३. पहिलो उत्पादन'
            : '1. Address & Contact Person  •  2. Registration / Docs (Optional for home sellers)  •  3. First Product'}
        </div>

        <div className="rounded-lg border border-[#0F6B46]/25 bg-[#0F6B46]/5 px-3.5 py-2.5 text-xs text-[#1F2937] leading-relaxed">
          <span className="font-semibold text-[#0F6B46]">
            {lang === 'ne' ? 'प्रारम्भिक निःशुल्क पहुँच:' : 'Free Early Access:'}
          </span>{' '}
          {lang === 'ne'
            ? 'अहिले दर्ता र प्रयोग पूर्णतः निःशुल्क छ। भविष्यमा शुल्क लागू भएमा ३० दिनअगाडि सूचना दिइनेछ।'
            : 'Registration and core use are free right now. At least 30 days notice will be given before any future fee.'}
        </div>

        <Button
          type="submit"
          disabled={submitting || isExistingCoopOrAdmin}
          className="w-full whitespace-nowrap"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          {submitting
            ? lang === 'ne'
              ? 'खाता खुल्दैछ...'
              : 'Creating Store...'
            : isBuyerUpgrade
            ? lang === 'ne'
              ? 'प्रमाणित गरी खाता अपग्रेड गर्नुहोस्'
              : 'Verify & Upgrade Account'
            : lang === 'ne'
            ? 'प्रमाणित गरी ड्यासबोर्ड खोल्नुहोस्'
            : 'Verify & Open Dashboard'}
        </Button>

        <p className="text-center text-xs text-[#1F2937]">
          {lang === 'ne' ? 'पहिले नै संस्था खाता छ?' : 'Already have an organization account?'}{' '}
          <button
            type="button"
            onClick={() => navigate('/login?redirect=/register-cooperative')}
            className="font-semibold text-[#0F6B46] hover:underline cursor-pointer"
          >
            {lang === 'ne' ? 'मोबाइल OTP बाट लगइन गर्नुहोस्' : 'Sign in with Mobile OTP'}
          </button>
        </p>
      </form>
    </div>
  );
}
