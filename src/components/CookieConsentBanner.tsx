import { useEffect, useState } from 'react';
import { Cookie } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Button } from './ui/button';

const CONSENT_STORAGE_KEY = 'sahakari_cookie_consent_v1';
type ConsentValue = 'all' | 'essential';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __sahakariGaLoaded?: boolean;
  }
}

function loadOptionalAnalytics() {
  const tagId = (import.meta.env.VITE_GA_MEASUREMENT_ID || '').trim();
  if (!tagId || !/^(G|GTM)-[A-Z0-9]+$/i.test(tagId) || window.__sahakariGaLoaded) return;
  window.__sahakariGaLoaded = true;
  const isGtm = tagId.toUpperCase().startsWith('GTM-');
  const script = document.createElement('script');
  script.async = true;
  script.src = isGtm
    ? `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tagId)}`
    : `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tagId)}`;
  document.head.appendChild(script);
  window.dataLayer = window.dataLayer || [];
  if (isGtm) {
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
  } else {
    window.gtag = (...args: unknown[]) => {
      window.dataLayer?.push(args);
    };
    window.gtag('js', new Date());
    window.gtag('config', tagId, { anonymize_ip: true });
  }
}

export function CookieConsentBanner() {
  const { lang, navigate } = useApp();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CONSENT_STORAGE_KEY) as ConsentValue | null;
      if (saved === 'all') {
        loadOptionalAnalytics();
        setVisible(false);
      } else if (saved === 'essential') {
        setVisible(false);
      } else {
        setVisible(true);
      }
    } catch {
      setVisible(false);
    }
  }, []);

  const handleChoice = (choice: ConsentValue) => {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, choice);
    } catch {
      // ignore storage errors in restricted browsing modes
    }
    if (choice === 'all') {
      loadOptionalAnalytics();
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label={lang === 'ne' ? 'कुकी तथा गोपनीयता सूचना' : 'Cookie and privacy notice'}
      className="fixed bottom-[76px] md:bottom-4 inset-x-3 md:left-auto md:right-4 md:max-w-md z-40 rounded-xl border border-[#D1D5DB] bg-white/95 backdrop-blur shadow-lg p-4 text-[#18181B]"
    >
      <div className="flex items-start gap-2.5">
        <Cookie className="w-5 h-5 text-[#0F6B46] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-2.5 text-xs sm:text-[13px] leading-relaxed text-[#1F2937]">
          <p>
            {lang === 'ne'
              ? 'यो वेबसाइट सहज रूपमा चलाउन, कार्ट र भाषा सम्झिन अत्यावश्यक कुकी/स्टोरेज प्रयोग गर्छौं। '
              : 'We use essential cookies and browser storage to keep your cart, login, and language preferences working. '}
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                navigate('/privacy');
              }}
              className="font-semibold text-[#0F6B46] underline underline-offset-2 hover:text-[#0B5235]"
            >
              {lang === 'ne' ? 'गोपनीयता नीति' : 'Privacy Policy'}
            </a>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => handleChoice('all')}>
              {lang === 'ne' ? 'स्वीकार्नुहोस्' : 'Accept All'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleChoice('essential')}>
              {lang === 'ne' ? 'अत्यावश्यक मात्र' : 'Essential Only'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
