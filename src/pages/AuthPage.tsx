import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  ShieldAlert,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/utils';
import { validateNewPassword } from '../lib/password-policy';
import { Input } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { toast } from 'sonner';

const ROLE_LABELS: Record<string, { ne: string; en: string }> = {
  buyer: { ne: 'क्रेता / ग्राहक', en: 'Buyer / Shopper' },
  cooperative_admin: { ne: 'सहकारी / उत्पादक प्रशासक', en: 'Organization / Producer Admin' },
  cooperative_staff: { ne: 'संस्था कर्मचारी', en: 'Organization Staff' },
  super_admin: { ne: 'सुपर एडमिन', en: 'Super Admin' },
};

function getRedirectReason(path: string | null, lang: 'ne' | 'en'): string | null {
  if (!path) return null;
  if (path.startsWith('/register-cooperative')) {
    return lang === 'ne'
      ? 'संस्था वा समूह दर्ता जारी राख्न पहिले लगइन गर्नुहोस्।'
      : 'Sign in to continue upgrading or registering your organization.';
  }
  if (path.startsWith('/cooperative')) {
    return lang === 'ne'
      ? 'आफ्नो विक्रेता ड्यासबोर्ड खोल्न कृपया लगइन गर्नुहोस्।'
      : 'Sign in to access your seller dashboard.';
  }
  if (path.startsWith('/checkout')) {
    return lang === 'ne'
      ? 'अर्डर पूरा गर्न लगइन गर्नुहोस् — वा खाता नखोली अतिथि चेकआउटबाट किन्न सकिन्छ।'
      : 'Sign in to continue checkout, or proceed with Guest Checkout.';
  }
  if (path.startsWith('/account')) {
    return lang === 'ne'
      ? 'आफ्नो खाता र अर्डर इतिहास हेर्न लगइन गर्नुहोस्।'
      : 'Sign in to view your account and order history.';
  }
  if (path.startsWith('/super-admin')) {
    return lang === 'ne'
      ? 'एडमिन प्यानल खोल्न लगइन गर्नुहोस्।'
      : 'Sign in to access the Super Admin panel.';
  }
  return lang === 'ne'
    ? 'जारी राख्न कृपया पहिले लगइन गर्नुहोस्।'
    : 'Please sign in to continue.';
}

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  minLength?: number;
  required?: boolean;
  placeholder?: string;
  lang: 'ne' | 'en';
  hint?: string;
  rightSlot?: React.ReactNode;
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  minLength,
  required = true,
  placeholder,
  lang,
  hint,
  rightSlot,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-[13px] font-medium text-[#18181B]">
          {label}
        </label>
        {rightSlot}
      </div>
      <div className="relative">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          required={required}
          minLength={minLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="pr-10 h-10"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={
            visible
              ? lang === 'ne'
                ? 'पासवर्ड लुकाउनुहोस्'
                : 'Hide password'
              : lang === 'ne'
              ? 'पासवर्ड देखाउनुहोस्'
              : 'Show password'
          }
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#4B5563] hover:text-[#18181B] p-1 cursor-pointer"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {hint && <p className="text-xs text-[#4B5563]">{hint}</p>}
    </div>
  );
}

export function AuthPage() {
  const { lang, user, logout, navigate, refreshSession, currentPath } = useApp();
  const [tab, setTab] = useState<'login' | 'buyer' | 'setup_admin'>(() => {
    const tParam = new URLSearchParams(window.location.search).get('tab');
    return tParam === 'buyer' ? 'buyer' : 'login';
  });
  const [hasSuperAdmin, setHasSuperAdmin] = useState(true);
  const [loginMode, setLoginMode] = useState<'password' | 'otp' | 'reset'>('password');
  const [otpSending, setOtpSending] = useState(false);
  const [loginOtpSentTo, setLoginOtpSentTo] = useState('');
  const [resetOtpSent, setResetOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpNotice, setOtpNotice] = useState('');
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);

  const loginOtpRef = useRef<HTMLInputElement | null>(null);
  const resetOtpRef = useRef<HTMLInputElement | null>(null);

  const [loginForm, setLoginForm] = useState({ identifier: '', password: '', otpCode: '' });
  const [resetForm, setResetForm] = useState({ identifier: '', otpCode: '', newPassword: '', confirmPassword: '' });
  const [buyerForm, setBuyerForm] = useState({ fullName: '', email: '', phone: '', password: '', hpField: '' });
  const [adminForm, setAdminForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    bootstrapSecret: '',
  });

  useEffect(() => {
    apiFetch<{ hasSuperAdmin: boolean }>('/api/auth/bootstrap-status').then((res) => {
      if (res.ok) {
        setHasSuperAdmin(res.data.hasSuperAdmin);
      }
    });
  }, []);

  useEffect(() => {
    const tParam = new URLSearchParams(window.location.search).get('tab');
    if (tParam === 'buyer') setTab('buyer');
    else if (tParam === 'login') setTab('login');
  }, [currentPath]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = window.setTimeout(() => setOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [otpCooldown]);

  const switchTab = (next: 'login' | 'buyer' | 'setup_admin') => {
    setTab(next);
    setFormError('');
    setOtpNotice('');
    setLoginOtpSentTo('');
    setResetOtpSent(false);
  };

  const switchLoginMode = (next: 'password' | 'otp' | 'reset') => {
    setLoginMode(next);
    setFormError('');
    setOtpNotice('');
    setLoginOtpSentTo('');
    setResetOtpSent(false);
  };

  const redirectParam = new URLSearchParams(window.location.search).get('redirect') || '';
  const safeRedirect =
    redirectParam.startsWith('/') &&
    !redirectParam.startsWith('//') &&
    !redirectParam.startsWith('/\\') &&
    !redirectParam.startsWith('/login')
      ? redirectParam
      : null;

  if (user) {
    const dashboardPath =
      user.role === 'super_admin'
        ? '/super-admin'
        : user.role === 'cooperative_admin' || user.role === 'cooperative_staff'
        ? '/cooperative'
        : safeRedirect || '/account';
    const roleLabel = ROLE_LABELS[user.role]
      ? lang === 'ne'
        ? ROLE_LABELS[user.role].ne
        : ROLE_LABELS[user.role].en
      : user.role;

    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-4 text-center">
          <p className="text-[13px] font-semibold text-[#0F6B46]">
            {lang === 'ne' ? 'तपाईं पहिले नै लगइन हुनुहुन्छ' : 'You are currently signed in'}
          </p>
          <h1 className="font-display text-xl font-bold text-[#18181B]">{user.full_name}</h1>
          <p className="text-[13px] text-[#4B5563]">
            {user.email || user.phone} · <span className="font-medium text-[#18181B]">{roleLabel}</span>
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <Button className="flex-1" onClick={() => navigate(dashboardPath)}>
              {safeRedirect === '/register-cooperative' && user.role === 'buyer'
                ? lang === 'ne'
                  ? 'संस्था / समूह दर्तामा जानुहोस्'
                  : 'Continue to Registration'
                : lang === 'ne'
                ? 'ड्यासबोर्डमा जानुहोस्'
                : 'Go to Dashboard'}
            </Button>
            <Button variant="outline" className="flex-1" onClick={logout}>
              {lang === 'ne' ? 'बाहिर निस्कनुहोस्' : 'Sign Out'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const handleRequestOtp = async () => {
    setFormError('');
    const rawIdentifier = loginForm.identifier.trim();
    if (!rawIdentifier) {
      const msg = lang === 'ne' ? 'कृपया पहिले मोबाइल नम्बर प्रविष्ट गर्नुहोस्।' : 'Please enter your mobile number first.';
      setFormError(msg);
      return;
    }
    const normalizedDigits = rawIdentifier.replace(/\D/g, '').replace(/^977(?=\d{10}$)/, '');
    if (rawIdentifier.includes('@') || !/^9[678]\d{8}$/.test(normalizedDigits)) {
      const msg =
        lang === 'ne'
          ? 'OTP लगइनका लागि १०-अंकको नेपाली मोबाइल नम्बर (९८/९७/९६ बाट सुरु) प्रविष्ट गर्नुहोस्।'
          : 'Enter a valid 10-digit Nepal mobile number (starting with 98/97/96) for OTP login.';
      setFormError(msg);
      return;
    }
    setOtpSending(true);
    setOtpNotice('');
    const res = await apiFetch<{
      ok?: boolean;
      genericNotice?: boolean;
      smsSent?: boolean;
      cooldownSeconds?: number;
      localOtpNotice?: string;
      error?: string;
    }>('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone: normalizedDigits, purpose: 'login' }),
    });
    setOtpSending(false);
    if (!res.ok) {
      if (res.data?.cooldownSeconds) setOtpCooldown(Number(res.data.cooldownSeconds));
      const msg = res.error || (lang === 'ne' ? 'OTP पठाउन सकिएन।' : 'Failed to send OTP.');
      setFormError(msg);
      return;
    }
    const nextCooldown = Number(res.data.cooldownSeconds) || 90;
    if (res.data.localOtpNotice) {
      setLoginOtpSentTo(normalizedDigits);
      setOtpNotice(res.data.localOtpNotice);
      setOtpCooldown(nextCooldown);
      window.setTimeout(() => loginOtpRef.current?.focus(), 80);
      return;
    }
    if (res.data.genericNotice) {
      setLoginOtpSentTo(normalizedDigits);
      setOtpCooldown(nextCooldown);
      window.setTimeout(() => loginOtpRef.current?.focus(), 80);
      toast.success(
        lang === 'ne'
          ? 'यदि यो नम्बरमा सक्रिय खाता छ भने ६-अंकको OTP पठाइएको छ।'
          : 'If an active account matches this number, a 6-digit OTP has been sent.'
      );
      return;
    }
    if (!res.data.smsSent) {
      const msg =
        res.data.error ||
        (lang === 'ne'
          ? 'SMS डेलिभरी हुन सकेन। कृपया केही समयपछि पुनः प्रयास गर्नुहोस्।'
          : 'SMS could not be delivered. Please try again later.');
      setFormError(msg);
      return;
    }
    setLoginOtpSentTo(normalizedDigits);
    setOtpCooldown(nextCooldown);
    window.setTimeout(() => loginOtpRef.current?.focus(), 80);
    toast.success(lang === 'ne' ? '६-अंकको OTP पठाइयो।' : '6-digit OTP sent.');
  };

  const handleRequestResetOtp = async () => {
    setFormError('');
    if (!resetForm.identifier.trim()) {
      const msg =
        lang === 'ne'
          ? 'कृपया दर्ता भएको इमेल वा मोबाइल नम्बर प्रविष्ट गर्नुहोस्।'
          : 'Please enter your registered email or mobile number.';
      setFormError(msg);
      return;
    }
    setOtpSending(true);
    setOtpNotice('');
    setResetOtpSent(false);
    const res = await apiFetch<{
      genericNotice?: boolean;
      smsSent?: boolean;
      cooldownSeconds?: number;
      localOtpNotice?: string;
      error?: string;
    }>('/api/auth/password-reset/request', {
      method: 'POST',
      body: JSON.stringify({ identifier: resetForm.identifier.trim() }),
    });
    setOtpSending(false);
    if (!res.ok) {
      if (res.data?.cooldownSeconds) setOtpCooldown(Number(res.data.cooldownSeconds));
      const msg = res.error || (lang === 'ne' ? 'OTP पठाउन सकिएन।' : 'Failed to send OTP.');
      setFormError(msg);
      return;
    }
    const resetCooldown = Number(res.data.cooldownSeconds) || 90;
    if (res.data.localOtpNotice) {
      setResetOtpSent(true);
      setOtpNotice(res.data.localOtpNotice);
      setOtpCooldown(resetCooldown);
      window.setTimeout(() => resetOtpRef.current?.focus(), 80);
      return;
    }
    if (res.data.smsSent === false) {
      const msg =
        res.data.error ||
        (lang === 'ne'
          ? 'SMS डेलिभरी हुन सकेन। कृपया केही समयपछि पुनः प्रयास गर्नुहोस्।'
          : 'SMS could not be delivered. Please try again later.');
      setFormError(msg);
      return;
    }
    setResetOtpSent(true);
    setOtpCooldown(resetCooldown);
    window.setTimeout(() => resetOtpRef.current?.focus(), 80);
    toast.success(
      lang === 'ne'
        ? 'यदि खाता सक्रिय छ र मोबाइल नम्बर दर्ता छ भने ६-अंकको OTP पठाइएको छ।'
        : '6-digit OTP sent if account matches.'
    );
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!resetOtpSent && resetForm.otpCode.trim().length < 4) {
      setFormError(
        lang === 'ne'
          ? 'पहिले "OTP पठाउनुहोस्" थिचेर मोबाइलमा आएको ६-अंकको कोड राख्नुहोस्।'
          : 'Click "Send OTP" first, then enter the 6-digit code.'
      );
      return;
    }
    const resetPassError = validateNewPassword(resetForm.newPassword, lang);
    if (resetPassError) {
      setFormError(resetPassError);
      return;
    }
    if (resetForm.newPassword !== resetForm.confirmPassword) {
      setFormError(
        lang === 'ne' ? 'नयाँ पासवर्ड र पुष्टि पासवर्ड मिलेन।' : 'New password and confirmation do not match.'
      );
      return;
    }
    setLoading(true);
    const res = await apiFetch<{ user: { role: string } }>('/api/auth/password-reset/confirm', {
      method: 'POST',
      body: JSON.stringify({
        identifier: resetForm.identifier.trim(),
        otpCode: resetForm.otpCode.trim(),
        newPassword: resetForm.newPassword,
      }),
    });
    setLoading(false);
    if (!res.ok) {
      const msg = res.error || (lang === 'ne' ? 'पासवर्ड रिसेट असफल भयो।' : 'Password reset failed.');
      setFormError(msg);
      return;
    }
    await refreshSession();
    toast.success(lang === 'ne' ? 'पासवर्ड सफलतापूर्वक परिवर्तन गरी प्रवेश भयो!' : 'Password updated and signed in!');
    const role = res.data.user.role;
    if (safeRedirect && (role === 'buyer' || safeRedirect !== '/register-cooperative')) {
      navigate(safeRedirect);
    } else if (role === 'super_admin') {
      navigate('/super-admin');
    } else if (role === 'cooperative_admin' || role === 'cooperative_staff') {
      navigate('/cooperative');
    } else {
      navigate('/account');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (loginMode === 'otp' && !loginOtpSentTo && loginForm.otpCode.trim().length < 4) {
      setFormError(
        lang === 'ne'
          ? 'पहिले "OTP पठाउनुहोस्" थिचेर मोबाइलमा आएको ६-अंकको कोड राख्नुहोस्।'
          : 'Tap "Send OTP" first, then enter the 6-digit code.'
      );
      return;
    }
    setLoading(true);
    const res = await apiFetch<{ user: { role: string } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: loginForm.identifier.trim(),
        password: loginForm.password,
        otpCode: loginForm.otpCode.trim(),
        mode: loginMode,
      }),
    });
    setLoading(false);
    if (!res.ok) {
      const msg = res.error || (lang === 'ne' ? 'प्रवेश असफल भयो। कृपया विवरण जाँच गर्नुहोस्।' : 'Sign in failed. Please check your details.');
      setFormError(msg);
      return;
    }
    await refreshSession();
    toast.success(lang === 'ne' ? 'सफलतापूर्वक प्रवेश भयो।' : 'Signed in successfully.');
    const role = res.data.user.role;
    if (safeRedirect && (role === 'buyer' || safeRedirect !== '/register-cooperative')) {
      navigate(safeRedirect);
    } else if (role === 'super_admin') {
      navigate('/super-admin');
    } else if (role === 'cooperative_admin' || role === 'cooperative_staff') {
      navigate('/cooperative');
    } else {
      navigate('/account');
    }
  };

  const handleRegisterBuyer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const cleanName = buyerForm.fullName.trim();
    const cleanPhone = buyerForm.phone.trim();
    const cleanEmail = buyerForm.email.trim();
    if (cleanName.length < 2) {
      setFormError(lang === 'ne' ? 'कृपया पूरा नाम प्रविष्ट गर्नुहोस्।' : 'Please enter your full name.');
      return;
    }
    if (!cleanPhone && !cleanEmail) {
      setFormError(
        lang === 'ne'
          ? 'कृपया मोबाइल नम्बर वा इमेलमध्ये कम्तीमा एक प्रविष्ट गर्नुहोस्।'
          : 'Please enter at least a mobile number or an email address.'
      );
      return;
    }
    if (cleanPhone) {
      const digits = cleanPhone.replace(/\D/g, '').replace(/^977(?=\d{10}$)/, '');
      if (!/^9[678]\d{8}$/.test(digits)) {
        setFormError(
          lang === 'ne'
            ? 'कृपया मान्य १०-अंकको नेपाली मोबाइल नम्बर (९८/९७/९६ बाट सुरु) प्रविष्ट गर्नुहोस्।'
            : 'Enter a valid 10-digit Nepal mobile number (starting with 98/97/96).'
        );
        return;
      }
    }
    const buyerPassError = validateNewPassword(buyerForm.password, lang);
    if (buyerPassError) {
      setFormError(buyerPassError);
      return;
    }
    setLoading(true);
    const res = await apiFetch('/api/auth/register-buyer', {
      method: 'POST',
      body: JSON.stringify({
        ...buyerForm,
        fullName: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
      }),
    });
    setLoading(false);
    if (!res.ok) {
      const msg = res.error || (lang === 'ne' ? 'खाता खोल्न सकिएन।' : 'Could not create account.');
      setFormError(msg);
      return;
    }
    await refreshSession();
    toast.success(lang === 'ne' ? 'क्रेता खाता सिर्जना भयो!' : 'Buyer account created!');
    navigate(safeRedirect || '/account');
  };

  const handleProvisionAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const adminPassError = validateNewPassword(adminForm.password, lang);
    if (adminPassError) {
      setFormError(adminPassError);
      return;
    }
    setLoading(true);
    const res = await apiFetch('/api/auth/bootstrap-admin', {
      method: 'POST',
      body: JSON.stringify(adminForm),
    });
    setLoading(false);
    if (!res.ok) {
      const msg = res.error || (lang === 'ne' ? 'सुपर एडमिन सिर्जना असफल भयो।' : 'Failed to provision Super Admin.');
      setFormError(msg);
      return;
    }
    await refreshSession();
    toast.success(lang === 'ne' ? 'सुपर एडमिन खाता तयार भयो!' : 'Super Admin provisioned!');
    navigate('/super-admin');
  };

  const redirectReason = getRedirectReason(safeRedirect, lang);
  const resetPasswordsEntered = resetForm.newPassword.length > 0 && resetForm.confirmPassword.length > 0;
  const resetPasswordsMatch = resetPasswordsEntered && resetForm.newPassword === resetForm.confirmPassword;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      {!hasSuperAdmin && (
        <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              {lang === 'ne'
                ? 'प्रारम्भिक सुपर एडमिन सेटअप आवश्यक छ'
                : 'Initial Platform Super-Admin Setup Required'}
            </span>
          </div>
          <p className="text-[13px] text-amber-900">
            {lang === 'ne'
              ? 'सुरक्षाका लागि कुनै पूर्व-निर्धारित पासवर्ड राखिएको छैन। पहिलो प्लेटफर्म सञ्चालक खाता सिर्जना गर्नुहोस्।'
              : 'No hardcoded default credentials exist. Provision your initial Super-Admin account now.'}
          </p>
          <Button size="sm" variant="secondary" onClick={() => switchTab('setup_admin')}>
            {lang === 'ne' ? 'सुपर एडमिन खाता बनाउनुहोस्' : 'Provision Super Admin'}
          </Button>
        </div>
      )}

      {redirectReason && (
        <div className="p-3.5 rounded-xl border border-[#0F6B46]/30 bg-[#0F6B46]/5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#18181B]">
          <div className="flex items-center gap-2">
            <LogIn className="w-4 h-4 text-[#0F6B46] shrink-0" />
            <span>{redirectReason}</span>
          </div>
          {safeRedirect?.startsWith('/checkout') && (
            <button
              type="button"
              onClick={() => navigate('/checkout')}
              className="font-semibold text-[#0F6B46] hover:underline cursor-pointer whitespace-nowrap"
            >
              {lang === 'ne' ? 'अतिथि चेकआउटमा जानुहोस् →' : 'Guest Checkout →'}
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Onboarding Guide (Second on mobile so the Sign In form is immediately above the fold!) */}
        <div className="order-2 lg:order-1 lg:col-span-5 space-y-4">
          <div className="space-y-1">
            <p className="text-[13px] font-semibold text-[#0F6B46]">
              {lang === 'ne' ? 'सहकारी बजार नेपाल' : 'Sahakari Bazar Nepal'}
            </p>
            <h2 className="font-display text-2xl font-bold text-[#18181B]">
              {lang === 'ne' ? 'तपाईं कुन भूमिकामा आबद्ध हुन चाहनुहुन्छ?' : 'Choose your path'}
            </h2>
            <p className="text-[13px] text-[#4B5563] leading-relaxed">
              {lang === 'ne'
                ? 'क्रेता र विक्रेता दुवैका लागि सरल, सुरक्षित र छिटो पहुँच।'
                : 'Simple, secure access tailored for shoppers and local sellers.'}
            </p>
          </div>

          {/* Card 1: Buyer Info (No duplicate login/signup buttons!) */}
          <div
            className={`rounded-xl border p-5 space-y-2.5 bg-white transition-colors ${
              tab === 'buyer' ? 'border-[#0F6B46]' : 'border-[#E5E7EB]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0C2E22]/10 text-[#18181B] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#18181B]">
                  {lang === 'ne' ? '१. क्रेता / ग्राहक' : '1. Shopper / Buyer'}
                </h3>
                <p className="text-[13px] text-[#4B5563]">
                  {lang === 'ne' ? 'उत्पादन खरिद र अर्डर ट्र्याक गर्न' : 'Buy local products & track orders'}
                </p>
              </div>
            </div>
            <ul className="space-y-1.5 text-[13px] text-[#1F2937]">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#0F6B46] shrink-0 mt-0.5" />
                <span>
                  {lang === 'ne'
                    ? 'ठेगाना, अर्डर इतिहास र मनपर्ने सामान सुरक्षित राख्नुहोस्।'
                    : 'Save delivery addresses, order history, and wishlists.'}
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#0F6B46] shrink-0 mt-0.5" />
                <span>
                  {lang === 'ne'
                    ? 'खाता नखोली नै Guest Checkout बाट सिधै किन्न सकिन्छ।'
                    : 'You can also order via Guest Checkout without an account.'}
                </span>
              </li>
            </ul>
          </div>

          {/* Card 2: Seller CTA (Separate registration route) */}
          <div className="rounded-xl border border-[#0F6B46]/30 bg-[#FAFAFA] p-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0F6B46]/10 text-[#0F6B46] flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#18181B]">
                  {lang === 'ne' ? '२. सहकारी, किसान वा घरेलु उत्पादक' : '2. Cooperative, Farmer or Home Producer'}
                </h3>
                <p className="text-[13px] text-[#4B5563]">
                  {lang === 'ne' ? 'नाम र मोबाइल OTP बाट तुरुन्त पसल खोल्नुहोस्' : 'Open your shop with Name & Mobile OTP'}
                </p>
              </div>
            </div>
            <ul className="space-y-1.5 text-[13px] text-[#1F2937]">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#0F6B46] shrink-0 mt-0.5" />
                <span>
                  {lang === 'ne'
                    ? 'बिचौलिया बिना नेपालभर खुद्रा र थोक (B2B) बिक्री गर्नुहोस्।'
                    : 'Sell retail and B2B wholesale directly across Nepal.'}
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#0F6B46] shrink-0 mt-0.5" />
                <span>
                  {lang === 'ne'
                    ? 'घरमै उत्पादन गर्नेका लागि दर्ता नं. अनिवार्य छैन।'
                    : 'No registration number needed to start from home.'}
                </span>
              </li>
            </ul>
            <div className="pt-1">
              <Button type="button" size="sm" onClick={() => navigate('/register-cooperative')}>
                <Store className="w-3.5 h-3.5" />
                <span>{lang === 'ne' ? 'नयाँ पसल दर्ता गर्नुहोस्' : 'Register New Shop'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {/* Focused Sign In / Sign Up Form Card (First on mobile!) */}
        <div className="order-1 lg:order-2 lg:col-span-7 bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-8 space-y-5">
          {/* Accessible Tab Bar */}
          <div role="tablist" aria-label={lang === 'ne' ? 'प्रवेश र दर्ता' : 'Sign in and sign up'} className="flex gap-1.5 p-1 bg-[#F3F4F6] rounded-lg">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              onClick={() => switchTab('login')}
              className={`flex-1 py-2.5 px-2 text-[13px] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                tab === 'login' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#4B5563] hover:text-[#18181B]'
              }`}
            >
              {lang === 'ne' ? 'प्रवेश (लगइन)' : 'Sign In'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'buyer'}
              onClick={() => switchTab('buyer')}
              className={`flex-1 py-2.5 px-2 text-[13px] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                tab === 'buyer' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#4B5563] hover:text-[#18181B]'
              }`}
            >
              {lang === 'ne' ? 'नयाँ क्रेता दर्ता' : 'New Buyer'}
            </button>
            {!hasSuperAdmin && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'setup_admin'}
                onClick={() => switchTab('setup_admin')}
                className={`flex-1 py-2.5 px-2 text-[13px] font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  tab === 'setup_admin' ? 'bg-white text-[#18181B] shadow-sm' : 'text-[#4B5563]'
                }`}
              >
                {lang === 'ne' ? 'एडमिन सेटअप' : 'Admin Setup'}
              </button>
            )}
          </div>

          {/* Persistent Inline Error Banner */}
          {formError && (
            <div
              role="alert"
              className="p-3 rounded-lg border border-red-200 bg-red-50 flex items-start gap-2 text-[13px] text-[#991B1B]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* PASSWORD RESET */}
          {tab === 'login' && loginMode === 'reset' && (
            <form onSubmit={handleConfirmPasswordReset} className="space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <h1 className="font-display text-xl font-bold text-[#18181B]">
                  {lang === 'ne' ? 'पासवर्ड रिसेट गर्नुहोस्' : 'Reset Forgotten Password'}
                </h1>
                <button
                  type="button"
                  onClick={() => switchLoginMode('password')}
                  className="text-[13px] font-semibold text-[#0F6B46] hover:underline cursor-pointer shrink-0"
                >
                  {lang === 'ne' ? '← लगइनमा फर्कनुहोस्' : '← Back to Sign In'}
                </button>
              </div>
              <p className="text-[13px] text-[#4B5563]">
                {lang === 'ne'
                  ? 'दर्ता भएको इमेल वा मोबाइल नम्बर हाल्नुहोस्। दर्ता भएको मोबाइलमा ६-अंकको OTP आउनेछ।'
                  : 'Enter your registered email or mobile number. We will send a 6-digit SMS OTP to your registered mobile.'}
              </p>

              <div className="space-y-1.5">
                <label htmlFor="reset-identifier" className="block text-[13px] font-medium text-[#18181B]">
                  {lang === 'ne' ? 'दर्ता इमेल वा मोबाइल नम्बर *' : 'Registered Email or Mobile *'}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    id="reset-identifier"
                    required
                    autoComplete="username"
                    value={resetForm.identifier}
                    onChange={(e) => {
                      setResetOtpSent(false);
                      setOtpNotice('');
                      setResetForm({ ...resetForm, identifier: e.target.value });
                    }}
                    placeholder="email@coop.np / 98XXXXXXXX"
                    className="flex-1 h-10"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={otpSending || otpCooldown > 0}
                    onClick={handleRequestResetOtp}
                    className="whitespace-nowrap shrink-0 h-10"
                  >
                    {otpSending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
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
                {resetOtpSent && (
                  <p className="text-[13px] text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-3 py-1.5">
                    {lang === 'ne'
                      ? 'यदि खाता सक्रिय छ र मोबाइल नम्बर दर्ता छ भने ६-अंकको OTP पठाइएको छ।'
                      : 'If a matching active account has a registered mobile number, a 6-digit OTP has been sent.'}
                  </p>
                )}
                {otpNotice && (
                  <p className="text-xs text-[#0F6B46] font-mono bg-[#FAFAFA] border border-[#E5E7EB] rounded-lg px-2.5 py-1.5">
                    {otpNotice}
                  </p>
                )}
              </div>

              {(resetOtpSent || resetForm.otpCode.length > 0) && (
                <>
                  <div className="space-y-1">
                    <label htmlFor="reset-otp" className="block text-[13px] font-medium text-[#18181B]">
                      {lang === 'ne' ? '६-अंकको SMS OTP कोड *' : '6-Digit SMS OTP Code *'}
                    </label>
                    <Input
                      ref={resetOtpRef}
                      id="reset-otp"
                      required
                      maxLength={6}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={resetForm.otpCode}
                      onChange={(e) => setResetForm({ ...resetForm, otpCode: e.target.value.replace(/[^0-9]/g, '') })}
                      placeholder="123456"
                      className="font-mono tracking-widest text-base max-w-xs h-10"
                    />
                  </div>

                  <PasswordField
                    id="reset-new-password"
                    label={lang === 'ne' ? 'नयाँ पासवर्ड (कम्तीमा ८ अक्षर) *' : 'New Password (min 8 chars) *'}
                    value={resetForm.newPassword}
                    onChange={(v) => setResetForm({ ...resetForm, newPassword: v })}
                    autoComplete="new-password"
                    minLength={8}
                    hint={
                      lang === 'ne'
                        ? 'सजिला पासवर्ड (जस्तै 12345678 वा password) नराख्नुहोस्।'
                        : 'Avoid common passwords like 12345678 or password.'
                    }
                    lang={lang}
                  />

                  <PasswordField
                    id="reset-confirm-password"
                    label={lang === 'ne' ? 'नयाँ पासवर्ड पुनः लेख्नुहोस् *' : 'Confirm New Password *'}
                    value={resetForm.confirmPassword}
                    onChange={(v) => setResetForm({ ...resetForm, confirmPassword: v })}
                    autoComplete="new-password"
                    minLength={8}
                    lang={lang}
                    hint={
                      resetPasswordsEntered
                        ? resetPasswordsMatch
                          ? lang === 'ne'
                            ? '✓ दुवै पासवर्ड मिल्यो'
                            : '✓ Passwords match'
                          : lang === 'ne'
                          ? '× दुवै पासवर्ड मिलेको छैन'
                          : '× Passwords do not match'
                        : undefined
                    }
                  />
                </>
              )}

              <Button type="submit" className="w-full h-10" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {loading
                  ? lang === 'ne'
                    ? 'अद्यावधिक हुँदैछ...'
                    : 'Updating...'
                  : lang === 'ne'
                  ? 'नयाँ पासवर्ड सेट गरी प्रवेश गर्नुहोस्'
                  : 'Reset Password & Sign In'}
              </Button>
            </form>
          )}

          {/* SIGN IN (PASSWORD OR MOBILE OTP) */}
          {tab === 'login' && loginMode !== 'reset' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <h1 className="font-display text-xl font-bold text-[#18181B]">
                  {lang === 'ne' ? 'खातामा प्रवेश गर्नुहोस्' : 'Sign In to Sahakari Bazar Nepal'}
                </h1>
                <button
                  type="button"
                  onClick={() => switchLoginMode(loginMode === 'password' ? 'otp' : 'password')}
                  className="text-[13px] font-semibold text-[#0F6B46] hover:underline cursor-pointer"
                >
                  {loginMode === 'password'
                    ? lang === 'ne'
                      ? 'मोबाइल OTP बाट प्रवेश'
                      : 'Use Mobile OTP'
                    : lang === 'ne'
                    ? 'पासवर्डबाट प्रवेश'
                    : 'Use Password'}
                </button>
              </div>

              <div className="space-y-1">
                <label htmlFor="login-identifier" className="block text-[13px] font-medium text-[#18181B]">
                  {loginMode === 'otp'
                    ? lang === 'ne'
                      ? 'दर्ता भएको मोबाइल नम्बर *'
                      : 'Registered Mobile Number *'
                    : lang === 'ne'
                    ? 'इमेल वा मोबाइल नम्बर *'
                    : 'Email or Mobile Number *'}
                </label>
                <div className={loginMode === 'otp' ? 'flex flex-col sm:flex-row gap-2' : ''}>
                  <Input
                    id="login-identifier"
                    required
                    type={loginMode === 'otp' ? 'tel' : 'text'}
                    inputMode={loginMode === 'otp' ? 'tel' : undefined}
                    autoComplete={loginMode === 'otp' ? 'tel' : 'username'}
                    value={loginForm.identifier}
                    onChange={(e) => {
                      setLoginOtpSentTo('');
                      setOtpNotice('');
                      setFormError('');
                      setLoginForm({ ...loginForm, identifier: e.target.value });
                    }}
                    placeholder={loginMode === 'otp' ? '98XXXXXXXX' : 'email@coop.np / 98XXXXXXXX'}
                    className="flex-1 h-10"
                  />
                  {loginMode === 'otp' && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={otpSending || otpCooldown > 0}
                      onClick={handleRequestOtp}
                      className="whitespace-nowrap shrink-0 h-10"
                    >
                      {otpSending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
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
                  )}
                </div>
              </div>

              {loginMode === 'password' ? (
                <PasswordField
                  id="login-password"
                  label={lang === 'ne' ? 'पासवर्ड *' : 'Password *'}
                  value={loginForm.password}
                  onChange={(v) => setLoginForm({ ...loginForm, password: v })}
                  autoComplete="current-password"
                  lang={lang}
                  rightSlot={
                    <button
                      type="button"
                      onClick={() => {
                        setResetForm((prev) => ({ ...prev, identifier: prev.identifier || loginForm.identifier }));
                        switchLoginMode('reset');
                      }}
                      className="text-[13px] font-medium text-[#0F6B46] hover:underline cursor-pointer"
                    >
                      {lang === 'ne' ? 'पासवर्ड बिर्सनुभयो?' : 'Forgot password?'}
                    </button>
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {loginOtpSentTo && (
                    <p className="text-[13px] text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-3 py-1.5">
                      {lang === 'ne'
                        ? `यदि ${loginOtpSentTo} मा सक्रिय खाता छ भने ६-अंकको OTP पठाइएको छ।`
                        : `If an active account exists for ${loginOtpSentTo}, a 6-digit OTP has been sent.`}
                    </p>
                  )}
                  {otpNotice && (
                    <p className="text-xs text-[#0F6B46] font-mono bg-[#FAFAFA] border border-[#E5E7EB] rounded-lg px-2.5 py-1.5">
                      {otpNotice}
                    </p>
                  )}
                  {loginOtpSentTo || loginForm.otpCode.length > 0 ? (
                    <div className="space-y-1">
                      <label htmlFor="login-otp" className="block text-[13px] font-medium text-[#18181B]">
                        {lang === 'ne' ? '६-अंकको OTP कोड प्रविष्ट गर्नुहोस् *' : 'Enter 6-Digit OTP Code *'}
                      </label>
                      <Input
                        ref={loginOtpRef}
                        id="login-otp"
                        required
                        maxLength={6}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={loginForm.otpCode}
                        onChange={(e) =>
                          setLoginForm({ ...loginForm, otpCode: e.target.value.replace(/[^0-9]/g, '') })
                        }
                        placeholder="123456"
                        className="font-mono tracking-widest text-base max-w-xs h-10"
                      />
                    </div>
                  ) : (
                    <p className="text-[13px] text-[#4B5563]">
                      {lang === 'ne'
                        ? 'माथि मोबाइल नम्बर लेखेर "OTP पठाउनुहोस्" थिच्नुहोस्। दैनिक छिटो र नि:शुल्क लगइनका लागि ड्यासबोर्डबाट पासवर्ड सेट गर्नु राम्रो हुन्छ।'
                        : 'Enter your mobile number and tap "Send OTP" above. Setting a password in your dashboard enables faster future sign-ins.'}
                    </p>
                  )}
                </div>
              )}

              {loginMode === 'password' && (
                <p className="text-xs text-[#4B5563]">
                  {lang === 'ne'
                    ? 'OTP बाट दर्ता भएका सहकारी/सदस्यले पासवर्ड याद नभए माथिको "मोबाइल OTP बाट प्रवेश" प्रयोग गर्न सक्नुहुन्छ।'
                    : 'Registered via OTP? Tap "Use Mobile OTP" above to sign in anytime.'}
                </p>
              )}

              <Button type="submit" className="w-full h-10" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {loading
                  ? lang === 'ne'
                    ? 'प्रवेश हुँदैछ...'
                    : 'Signing in...'
                  : lang === 'ne'
                  ? 'प्रवेश गर्नुहोस्'
                  : 'Sign In'}
              </Button>

              <div className="pt-3 border-t border-[#E5E7EB] text-center text-[13px] text-[#4B5563]">
                {lang === 'ne'
                  ? 'आफ्नै अनलाइन पसल खोलेर सामान बेच्न चाहनुहुन्छ?'
                  : 'Want to open your own shop and sell online?'}{' '}
                <button
                  type="button"
                  onClick={() => navigate('/register-cooperative')}
                  className="text-[#0F6B46] font-semibold hover:underline cursor-pointer"
                >
                  {lang === 'ne' ? 'पसल दर्ता गर्नुहोस्' : 'Register Shop'}
                </button>
              </div>
            </form>
          )}

          {/* BUYER SIGN UP */}
          {tab === 'buyer' && (
            <form onSubmit={handleRegisterBuyer} className="space-y-4">
              <div className="space-y-1">
                <h1 className="font-display text-xl font-bold text-[#18181B]">
                  {lang === 'ne' ? 'ऐच्छिक क्रेता खाता खोल्नुहोस्' : 'Create Optional Buyer Account'}
                </h1>
                <p className="text-[13px] text-[#4B5563]">
                  {lang === 'ne'
                    ? 'मोबाइल नम्बर वा इमेलमध्ये कम्तीमा एक अनिवार्य छ।'
                    : 'Please provide at least a mobile number or an email address.'}
                </p>
              </div>

              <div className="space-y-1">
                <label htmlFor="buyer-name" className="block text-[13px] font-medium text-[#18181B]">
                  {lang === 'ne' ? 'पूरा नाम *' : 'Full Name *'}
                </label>
                <Input
                  id="buyer-name"
                  required
                  autoComplete="name"
                  value={buyerForm.fullName}
                  onChange={(e) => setBuyerForm({ ...buyerForm, fullName: e.target.value })}
                  className="h-10"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="buyer-phone" className="block text-[13px] font-medium text-[#18181B]">
                  {lang === 'ne' ? 'मोबाइल नम्बर' : 'Mobile Number'}
                </label>
                <Input
                  id="buyer-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={buyerForm.phone}
                  onChange={(e) => setBuyerForm({ ...buyerForm, phone: e.target.value })}
                  placeholder="98XXXXXXXX"
                  className="h-10 tabular-nums"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="buyer-email" className="block text-[13px] font-medium text-[#18181B]">
                  {lang === 'ne' ? 'इमेल (वैकल्पिक यदि मोबाइल राख्नुभयो भने)' : 'Email (optional if mobile entered)'}
                </label>
                <Input
                  id="buyer-email"
                  type="email"
                  autoComplete="email"
                  value={buyerForm.email}
                  onChange={(e) => setBuyerForm({ ...buyerForm, email: e.target.value })}
                  placeholder="name@example.com"
                  className="h-10"
                />
              </div>

              <PasswordField
                id="buyer-password"
                label={lang === 'ne' ? 'पासवर्ड *' : 'Password *'}
                value={buyerForm.password}
                onChange={(v) => setBuyerForm({ ...buyerForm, password: v })}
                autoComplete="new-password"
                minLength={8}
                hint={
                  lang === 'ne'
                    ? 'कम्तीमा ८ अक्षर (12345678 वा password जस्ता सजिला शब्द नराख्नुहोस्)।'
                    : 'Use at least 8 characters. Avoid common words or sequences.'
                }
                lang={lang}
              />

              {/* Off-screen honeypot field for automated bot protection */}
              <div aria-hidden="true" className="hidden">
                <label htmlFor="buyer-hp-field">Website</label>
                <input
                  id="buyer-hp-field"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={buyerForm.hpField}
                  onChange={(e) => setBuyerForm({ ...buyerForm, hpField: e.target.value })}
                />
              </div>

              <Button type="submit" className="w-full h-10" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {loading
                  ? lang === 'ne'
                    ? 'खाता खुल्दैछ...'
                    : 'Creating Account...'
                  : lang === 'ne'
                  ? 'खाता खोल्नुहोस्'
                  : 'Create Account'}
              </Button>

              <div className="space-y-2 pt-2 border-t border-[#E5E7EB] text-center text-xs text-[#4B5563]">
                <p>
                  {lang === 'ne' ? 'खाता खोलेर तपाईंले हाम्रो ' : 'By creating an account, you agree to our '}
                  <a
                    href="/terms"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/terms');
                    }}
                    className="text-[#0F6B46] font-medium hover:underline"
                  >
                    {lang === 'ne' ? 'प्रयोगका सर्तहरू' : 'Terms'}
                  </a>
                  {lang === 'ne' ? ' र ' : ' and '}
                  <a
                    href="/privacy"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('/privacy');
                    }}
                    className="text-[#0F6B46] font-medium hover:underline"
                  >
                    {lang === 'ne' ? 'गोपनीयता नीति' : 'Privacy Policy'}
                  </a>
                  {lang === 'ne' ? ' स्वीकार गर्नुहुन्छ।' : '.'}
                </p>
                <p>
                  <button
                    type="button"
                    onClick={() => navigate('/marketplace')}
                    className="text-[13px] font-semibold text-[#18181B] hover:text-[#0F6B46] hover:underline cursor-pointer"
                  >
                    {lang === 'ne' ? 'खाता नखोली सामान किन्न बजार जानुहोस् →' : 'Shop without an account →'}
                  </button>
                </p>
              </div>
            </form>
          )}

          {/* SUPER ADMIN BOOTSTRAP */}
          {tab === 'setup_admin' && (
            <form onSubmit={handleProvisionAdmin} className="space-y-4">
              <h1 className="font-display text-xl font-bold text-[#18181B]">
                {lang === 'ne' ? 'सुपर एडमिन प्रारम्भिक सेटअप' : 'Provision Platform Super Admin'}
              </h1>
              <div className="space-y-1">
                <label htmlFor="admin-name" className="block text-[13px] font-medium text-[#18181B]">
                  {lang === 'ne' ? 'पूरा नाम *' : 'Full Name *'}
                </label>
                <Input
                  id="admin-name"
                  required
                  autoComplete="name"
                  value={adminForm.fullName}
                  onChange={(e) => setAdminForm({ ...adminForm, fullName: e.target.value })}
                  className="h-10"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="admin-email" className="block text-[13px] font-medium text-[#18181B]">
                  {lang === 'ne' ? 'इमेल *' : 'Email *'}
                </label>
                <Input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={adminForm.email}
                  onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
                  className="h-10"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="admin-phone" className="block text-[13px] font-medium text-[#18181B]">
                  {lang === 'ne' ? 'मोबाइल नम्बर' : 'Mobile Number'}
                </label>
                <Input
                  id="admin-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={adminForm.phone}
                  onChange={(e) => setAdminForm({ ...adminForm, phone: e.target.value })}
                  placeholder="98XXXXXXXX"
                  className="h-10 tabular-nums"
                />
              </div>
              <PasswordField
                id="admin-password"
                label={lang === 'ne' ? 'सबल पासवर्ड (कम्तीमा ८ अक्षर) *' : 'Strong Password (min 8 chars) *'}
                value={adminForm.password}
                onChange={(v) => setAdminForm({ ...adminForm, password: v })}
                autoComplete="new-password"
                minLength={8}
                lang={lang}
              />
              <PasswordField
                id="admin-bootstrap-secret"
                label={lang === 'ne' ? 'सेटअप सिक्रेट कोड (सेट गरिएको भए)' : 'Setup Bootstrap Secret (if configured)'}
                value={adminForm.bootstrapSecret}
                onChange={(v) => setAdminForm({ ...adminForm, bootstrapSecret: v })}
                autoComplete="off"
                required={false}
                lang={lang}
              />
              <Button type="submit" className="w-full h-10" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {lang === 'ne' ? 'सुपर एडमिन सिर्जना गर्नुहोस्' : 'Create Super Admin'}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
