import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'menu' | 'footer';
  className?: string;
}

export function PWAInstallButton({ variant = 'header', className = '' }: PWAInstallButtonProps) {
  const { lang } = useApp();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const canShow = isInstallable || isIOS;
  if (!canShow) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const label = isInstallable
    ? lang === 'ne'
      ? 'एप इन्स्टल'
      : 'Install App'
    : lang === 'ne'
    ? 'मोबाइल एप'
    : 'Add App';

  const buttonClasses =
    variant === 'menu'
      ? `flex w-full items-center justify-center gap-2 px-3 py-3 rounded-lg text-[15px] font-semibold bg-[#E8F4EE] text-[#0F6B46] border border-[#B6DCC9] hover:bg-[#D1EADF] transition-colors cursor-pointer ${className}`
      : variant === 'footer'
      ? `inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#0F6B46] text-white hover:bg-[#158A5B] border border-[#1E9E6A]/40 transition-colors cursor-pointer ${className}`
      : `hidden sm:inline-flex h-9 px-3 rounded-lg border border-[#B6DCC9] bg-[#E8F4EE] text-[#0F6B46] hover:bg-[#D1EADF] transition-colors items-center gap-1.5 text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${className}`;

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClasses}>
        {isInstallable ? <Download className="w-4 h-4 shrink-0" /> : <Smartphone className="w-4 h-4 shrink-0" />}
        <span>{label}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50 p-4"
          onClick={() => setShowIOSGuide(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-[#E5E7EB] p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-[#18181B]">
                  {lang === 'ne' ? 'iPhone / iPad मा एप थप्नुहोस्' : 'Install on iPhone / iPad'}
                </h3>
                <p className="text-sm text-[#1F2937]">
                  {lang === 'ne'
                    ? 'छिटो र सहज मोबाइल प्रयोगका लागि होम स्क्रिनमा राख्नुहोस्।'
                    : 'Add Common Marketplace to your home screen for fast app-like access.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F3F4F6] cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-[#18181B] bg-[#FAFAFA] border border-[#E5E7EB] rounded-xl p-4">
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#0F6B46] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  १
                </span>
                <span>
                  {lang === 'ne' ? (
                    <>
                      Safari को तल रहेको <strong className="inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5 inline text-[#1D4E89]" /></strong> बटनमा ट्याप गर्नुहोस्।
                    </>
                  ) : (
                    <>
                      Tap the <strong className="inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5 inline text-[#1D4E89]" /></strong> button in Safari&apos;s toolbar.
                    </>
                  )}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-[#0F6B46] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  २
                </span>
                <span>
                  {lang === 'ne' ? (
                    <>
                      तल स्क्रोल गरेर <strong>Add to Home Screen</strong> छान्नुहोस् र <strong>Add</strong> थिच्नुहोस्।
                    </>
                  ) : (
                    <>
                      Scroll down, tap <strong>Add to Home Screen</strong>, then confirm <strong>Add</strong>.
                    </>
                  )}
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 rounded-lg bg-[#0F6B46] text-white text-sm font-semibold hover:bg-[#0B5235] transition-colors cursor-pointer"
            >
              {lang === 'ne' ? 'बुझियो' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
