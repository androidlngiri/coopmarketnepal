import { useEffect, useState } from 'react';
import { Store } from 'lucide-react';
import { cn } from '../lib/utils';

export const DEFAULT_HERO_FALLBACK_IMAGE = '/images/hero-nepal-cooperative.jpg';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  variant?: 'product' | 'store' | 'banner' | 'default';
  compact?: boolean;
  lang?: 'ne' | 'en';
}

function BrandedCrestMark({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={compact ? 'w-7 h-7' : 'w-11 h-11'}
      aria-hidden="true"
    >
      <rect x="4" y="4" width="56" height="56" rx="14" fill="#0F6B46" />
      <rect x="8" y="8" width="48" height="48" rx="10" fill="none" stroke="#F0B44C" strokeWidth="1.5" strokeOpacity="0.72" />
      <path d="M16 40 L26 24 L33 34 L39 26 L48 40 Z" fill="#F4F7F5" fillOpacity="0.96" />
      <circle cx="43" cy="20" r="3.5" fill="#F0B44C" />
      <path d="M16 44 H48" stroke="#F0B44C" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function SafeImage({
  src,
  alt,
  className,
  fallbackLabel,
  variant = 'default',
  compact = false,
  lang = 'ne',
}: SafeImageProps) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  const effectiveSrc =
    variant === 'store' && src === DEFAULT_HERO_FALLBACK_IMAGE ? '' : (src || '').trim();

  if (!effectiveSrc || errored) {
    if (variant === 'product') {
      if (compact) {
        return (
          <div
            className={cn(
              'relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#EDF5F0] via-[#F4F7F5] to-[#E8F1EE] text-[#0C2A1E] select-none',
              className
            )}
            aria-label={alt}
          >
            <div className="absolute inset-x-0 top-0 h-1 bg-[#0F6B46]" />
            <BrandedCrestMark compact />
          </div>
        );
      }

      return (
        <div
          className={cn(
            'relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#EDF5F0] via-[#F6FAF8] to-[#EBF2FA] text-[#0C2A1E] p-4 text-center select-none',
            className
          )}
          aria-label={alt}
        >
          {/* Cooperative tricolor identity bar */}
          <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#0F6B46] via-[#1D4E89] to-[#C27D0E]" />
          <div
            className="absolute inset-0 opacity-[0.045] pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(#0F6B46 1px, transparent 1px), radial-gradient(#1D4E89 1px, transparent 1px)',
              backgroundSize: '18px 18px',
              backgroundPosition: '0 0, 9px 9px',
            }}
          />

          <div className="relative z-10 flex flex-col items-center max-w-[88%]">
            <BrandedCrestMark />
            <p className="mt-2 font-display text-sm sm:text-base font-bold tracking-tight text-[#0C2E22] leading-tight">
              {lang === 'ne' ? 'सहकारी बजार नेपाल' : 'Sahakari Bazar Nepal'}
            </p>
            <p className="mt-0.5 text-xs font-semibold tracking-wider text-[#0F6B46]">
              {lang === 'ne' ? 'सहकारी, उत्पादक तथा किसान उत्पादन' : 'Verified Producer & Cooperative Goods'}
            </p>
            {fallbackLabel && (
              <p className="mt-2 px-2.5 py-0.5 rounded bg-white/90 border border-[#D2DFD7] text-xs font-medium text-[#284035] line-clamp-1">
                {fallbackLabel}
              </p>
            )}
          </div>
        </div>
      );
    }

    if (variant === 'store') {
      return (
        <div
          className={cn(
            'relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#EDF5F0] to-[#E2ECE6] text-[#0C2A1E] p-2 text-center select-none',
            className
          )}
          aria-label={alt}
        >
          <BrandedCrestMark compact={compact} />
          {!compact && fallbackLabel && (
            <span className="mt-1 text-xs font-semibold text-[#284035] line-clamp-1">{fallbackLabel}</span>
          )}
        </div>
      );
    }

    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center bg-gradient-to-br from-[#E8EFEA] to-[#D2DFD7] text-[#284035] p-4 text-center',
          className
        )}
        aria-label={alt}
      >
        <Store className="w-7 h-7 mb-1.5 opacity-60" />
        {fallbackLabel && <span className="text-xs font-medium line-clamp-2">{fallbackLabel}</span>}
      </div>
    );
  }

  return (
    <img
      src={effectiveSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onError={() => setErrored(true)}
      className={cn('object-cover', className)}
    />
  );
}
