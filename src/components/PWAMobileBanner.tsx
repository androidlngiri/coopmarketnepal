import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

const DISMISS_KEY = 'pwa_mobile_banner_dismissed_v1';

export function PWAMobileBanner() {
  const { lang, currentPath } = useApp();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const pathname = currentPath.split('?')[0];
  if (
    isInstalled ||
    dismissed ||
    (!isInstallable && !isIOS) ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/super-admin')
  ) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <>
      <div className="md:hidden fixed bottom-[72px] left-3 right-3 z-30 rounded-2xl bg-[#0C2E22] text-white border border-[#1E9E6A]/40 shadow-[0_10px_28px_rgba(12,42,30,0.28)] px-3.5 py-2.5 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#0F6B46] flex items-center justify-center shrink-0">
          {isInstallable ? <Download className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold leading-tight truncate">
            {lang === 'ne' ? 'साझा बजार मोबाइल एप' : 'Install Common Marketplace'}
          </p>
          <p className="text-[11px] text-white/80 leading-tight truncate">
            {lang === 'ne' ? 'छिटो अर्डर र होम स्क्रिन एक्सेस' : 'Faster orders right from your home screen'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => (isInstallable ? void install() : setShowIOSGuide(true))}
          className="px-3 py-1.5 rounded-lg bg-white text-[#0C2E22] text-xs font-bold shrink-0 hover:bg-[#E8F4EE] transition-colors cursor-pointer"
        >
          {lang === 'ne' ? 'इन्स्टल' : 'Install'}
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss"
          className="p-1 rounded-md text-white/70 hover:text-white cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-4"
          onClick={() => setShowIOSGuide(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-[#D2DFD7] p-5 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-[#0C2A1E]">
                {lang === 'ne' ? 'iPhone मा एप थप्नुहोस्' : 'Install on iPhone / iPad'}
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 rounded-lg text-[#496257] hover:bg-[#E8EFEA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#284035] leading-relaxed">
              {lang === 'ne' ? (
                <>
                  १. तल Safari को <strong className="inline-flex items-center gap-0.5">Share <Share className="w-3.5 h-3.5 inline text-[#1D4E89]" /></strong> बटनमा ट्याप गर्नुहोस्।
                  <br />२. <strong>Add to Home Screen</strong> छान्नुहोस् र <strong>Add</strong> थिच्नुहोस्।
                </>
              ) : (
                <>
                  1. Tap <strong className="inline-flex items-center gap-0.5">Share <Share className="w-3.5 h-3.5 inline text-[#1D4E89]" /></strong> in Safari.
                  <br />2. Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2 rounded-lg bg-[#0F6B46] text-white text-xs font-semibold cursor-pointer"
            >
              {lang === 'ne' ? 'बुझियो' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
