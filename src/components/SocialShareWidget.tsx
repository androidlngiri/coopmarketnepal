import { useState } from 'react';
import { Check, Copy, QrCode, Share2 } from 'lucide-react';
import { SafeImage } from './SafeImage';
import { toast } from 'sonner';
import { trackPlatformEvent, type ClientShareChannel } from '../lib/analytics';

type SharePlatform = 'facebook' | 'whatsapp' | 'viber';

export interface SocialShareWidgetProps {
  id?: string;
  lang: 'ne' | 'en';
  kind: 'product' | 'store';
  url: string;
  title: string;
  description?: string;
  imageUrl?: string | null;
  metaLine?: string;
  accentColor?: string;
  onOpenQr?: () => void;
  cooperativeId?: string;
  productId?: string;
  socialId?: string;
}

function FacebookIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M13.5 22v-8.2h2.75l.41-3.2H13.5V8.56c0-.93.26-1.56 1.59-1.56h1.7V4.14A22.7 22.7 0 0 0 14.32 4c-2.45 0-4.12 1.5-4.12 4.24v2.36H7.44v3.2H10.2V22h3.3Z" />
    </svg>
  );
}

function WhatsAppIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.04 2C6.52 2 2.04 6.48 2.04 12c0 1.76.46 3.48 1.33 4.99L2 22l5.15-1.35A9.96 9.96 0 0 0 12.04 22c5.52 0 10-4.48 10-10S17.56 2 12.04 2Zm0 18.2c-1.56 0-3.09-.42-4.43-1.21l-.32-.19-3.05.8.81-2.97-.21-.33a8.18 8.18 0 0 1-1.26-4.3c0-4.54 3.69-8.22 8.23-8.22 4.53 0 8.22 3.68 8.22 8.22 0 4.54-3.69 8.2-8.22 8.2Zm4.51-6.15c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.56.12-.17.25-.64.8-.79.96-.15.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.15.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.42h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.57.12.17 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.46-.6 1.67-1.18.21-.58.21-1.08.15-1.18-.06-.1-.23-.16-.48-.28Z" />
    </svg>
  );
}

function ViberIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M11.88 2C7.17 2 3.36 4.76 3.04 9.57c-.19 2.86.6 5.26 2.51 6.72v3.35c0 .44.52.68.86.4l2.74-2.29c.88.18 1.8.27 2.74.27 4.71 0 8.53-2.76 8.85-7.57C21.06 5.64 17.02 2 11.88 2Zm.2 12.15c-.86 0-1.69-.1-2.48-.28l-.41-.09-2.2 1.84v-1.97l-.34-.24c-1.56-1.1-2.16-3.03-2-5.41.25-3.68 3.1-5.86 7.23-5.86 4.27 0 7.13 2.55 6.91 6.24-.22 3.68-3.08 5.77-6.71 5.77Zm2.87-4.03a.45.45 0 0 1-.45-.45c0-.95-.77-1.72-1.72-1.72a.45.45 0 1 1 0-.9c1.45 0 2.62 1.17 2.62 2.62a.45.45 0 0 1-.45.45Zm-1.56.14a.45.45 0 0 1-.45-.45c0-.39-.32-.71-.71-.71a.45.45 0 1 1 0-.9c.89 0 1.61.72 1.61 1.61a.45.45 0 0 1-.45.45Zm1.74 1.67c-.4-.31-.85-.57-1.3-.78-.25-.12-.56-.04-.71.19l-.26.38c-.11.16-.31.22-.49.14-.69-.31-1.34-.8-1.85-1.39-.34-.39-.63-.82-.85-1.28-.08-.17-.02-.38.14-.49l.34-.23c.23-.15.32-.45.21-.7-.21-.46-.47-.91-.78-1.3-.18-.23-.51-.29-.76-.13l-.45.29c-.41.26-.63.74-.54 1.22.25 1.32 1.07 2.67 2.13 3.74 1.07 1.07 2.41 1.88 3.74 2.13.48.09.96-.13 1.22-.54l.29-.45c.16-.25.1-.58-.13-.76Z" />
    </svg>
  );
}

export function SocialShareWidget({
  id = 'social-share-widget',
  lang,
  kind,
  url,
  title,
  description = '',
  imageUrl,
  metaLine = '',
  accentColor = '#0F6B46',
  onOpenQr,
  cooperativeId,
  productId,
  socialId,
}: SocialShareWidgetProps) {
  const trackShare = (channel: ClientShareChannel) => {
    trackPlatformEvent({
      eventType: 'share_click',
      channel,
      cooperativeId,
      productId,
      socialId,
    });
  };
  const [previewPlatform, setPreviewPlatform] = useState<SharePlatform>('whatsapp');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  const safeUrl = url || (typeof window !== 'undefined' ? window.location.href : 'https://sahakaribazar.com');
  let displayHost = 'sahakaribazar.com';
  try {
    displayHost = new URL(safeUrl).hostname.replace(/^www\./, '');
  } catch {
    displayHost = 'sahakaribazar.com';
  }

  const cleanTitle = String(title || '').trim();
  const cleanDescription =
    String(description || '').replace(/\s+/g, ' ').trim().slice(0, 145) ||
    (lang === 'ne'
      ? 'सहकारी बजार नेपालमा प्रत्यक्ष र भरपर्दो स्थानीय उत्पादन तथा सेवा।'
      : 'Authentic local cooperative products and services on Sahakari Bazar Nepal.');

  const shareIntro =
    kind === 'product'
      ? lang === 'ne'
        ? `${cleanTitle}${metaLine ? ` · ${metaLine}` : ''}\nसहकारी बजार नेपालमा हेर्नुहोस्:`
        : `${cleanTitle}${metaLine ? ` · ${metaLine}` : ''}\nView on Sahakari Bazar Nepal:`
      : lang === 'ne'
      ? `${cleanTitle}${metaLine ? ` · ${metaLine}` : ''}\nसहकारी बजार नेपालको डिजिटल पसल हेर्नुहोस्:`
      : `${cleanTitle}${metaLine ? ` · ${metaLine}` : ''}\nVisit this storefront on Sahakari Bazar Nepal:`;

  const shareMessage = `${shareIntro}\n${safeUrl}`;
  const facebookHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(safeUrl)}&quote=${encodeURIComponent(shareIntro)}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
  const viberHref = `viber://forward?text=${encodeURIComponent(shareMessage)}`;

  const handleCopyLink = async () => {
    trackShare('copy');
    try {
      await navigator.clipboard.writeText(safeUrl);
      setCopiedLink(true);
      toast.success(lang === 'ne' ? 'लिङ्क कपी भयो!' : 'Link copied!');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error(lang === 'ne' ? 'लिङ्क कपी गर्न सकिएन।' : 'Could not copy link.');
    }
  };

  const handleCopyMessage = async () => {
    trackShare('copy');
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopiedMsg(true);
      toast.success(lang === 'ne' ? 'सेयर सन्देश कपी भयो!' : 'Share message copied!');
      window.setTimeout(() => setCopiedMsg(false), 2000);
    } catch {
      toast.error(lang === 'ne' ? 'सन्देश कपी गर्न सकिएन।' : 'Could not copy message.');
    }
  };

  const handleViberClick = () => {
    trackShare('viber');
    navigator.clipboard?.writeText(shareMessage).catch(() => {});
    toast.info(
      lang === 'ne'
        ? 'Viber खुल्दैछ — सन्देश कपी पनि गरियो।'
        : 'Opening Viber — share message also copied.'
    );
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: cleanTitle,
          text: shareIntro,
          url: safeUrl,
        });
        return;
      } catch {
        // User cancelled or native share unavailable; fall back to copying link.
      }
    }
    await handleCopyLink();
  };

  const heading =
    kind === 'product'
      ? lang === 'ne'
        ? 'यो उत्पादन साथी र समूहमा सेयर गर्नुहोस्'
        : 'Share this product'
      : lang === 'ne'
      ? 'यो पसल फेसबुक, ह्वाट्सएप र भाइबरमा सेयर गर्नुहोस्'
      : 'Share this storefront';

  const subtitle =
    lang === 'ne'
      ? 'प्रत्यक्ष लिङ्क सेयर गर्नुहोस् र तल प्रिभ्यु हेर्नुहोस्।'
      : 'Send directly with a rich link preview card.';

  return (
    <section
      id={id}
      aria-label={heading}
      className="bg-white border border-[#E5E7EB] rounded-xl p-5 sm:p-6"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Direct Share Actions */}
        <div className="lg:col-span-7 space-y-4">
          <div className="space-y-1">
            <h2 className="font-semibold text-base text-[#18181B]">{heading}</h2>
            <p className="text-xs text-[#4B5563]">{subtitle}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <a
              href={facebookHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackShare('facebook')}
              aria-label={lang === 'ne' ? 'फेसबुकमा सेयर गर्नुहोस्' : 'Share on Facebook'}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#1877F2] hover:bg-[#1465CE] text-white text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1877F2] focus-visible:ring-offset-2"
            >
              <FacebookIcon className="w-4 h-4 shrink-0" />
              <span>{lang === 'ne' ? 'फेसबुक' : 'Facebook'}</span>
            </a>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackShare('whatsapp')}
              aria-label={lang === 'ne' ? 'ह्वाट्सएपमा सेयर गर्नुहोस्' : 'Share on WhatsApp'}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#128C7E] hover:bg-[#0E7468] text-white text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#128C7E] focus-visible:ring-offset-2"
            >
              <WhatsAppIcon className="w-4 h-4 shrink-0" />
              <span>{lang === 'ne' ? 'ह्वाट्सएप' : 'WhatsApp'}</span>
            </a>

            <a
              href={viberHref}
              onClick={handleViberClick}
              aria-label={lang === 'ne' ? 'भाइबरमा सेयर गर्नुहोस्' : 'Share on Viber'}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#7360F2] hover:bg-[#5E4BD8] text-white text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7360F2] focus-visible:ring-offset-2"
            >
              <ViberIcon className="w-4 h-4 shrink-0" />
              <span>{lang === 'ne' ? 'भाइबर' : 'Viber'}</span>
            </a>
          </div>

          {/* Direct Link Row + Utility Controls */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <div className="flex-1 min-w-[200px] flex items-center gap-2 px-3 min-h-[40px] rounded-lg bg-[#FAFAFA] border border-[#E5E7EB]">
              <span className="text-xs font-mono text-[#374151] truncate flex-1">{safeUrl}</span>
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F6B46] hover:text-[#0C5738] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:underline"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? (lang === 'ne' ? 'कपी भयो' : 'Copied') : lang === 'ne' ? 'लिङ्क कपी' : 'Copy Link'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#FAFAFA] text-[#18181B] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" style={{ color: accentColor }} />
              <span>{lang === 'ne' ? 'अन्य एप' : 'More Apps'}</span>
            </button>

            {onOpenQr && (
              <button
                type="button"
                onClick={() => {
                  trackShare('qr');
                  onOpenQr();
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#FAFAFA] text-[#18181B] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" style={{ color: accentColor }} />
                <span>{lang === 'ne' ? 'QR पोस्टर' : 'QR Poster'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Interactive Link Preview Card */}
        <div className="lg:col-span-5 space-y-3 lg:border-l lg:border-[#F3F4F6] lg:pl-6">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#18181B]">
              {lang === 'ne' ? 'सेयर प्रिभ्यु' : 'Link Preview'}
            </span>
            <div
              role="tablist"
              aria-label={lang === 'ne' ? 'सेयर प्रिभ्यु माध्यम' : 'Share preview platform'}
              className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#F3F4F6]"
            >
              {(
                [
                  { id: 'whatsapp', label: 'WhatsApp' },
                  { id: 'facebook', label: 'Facebook' },
                  { id: 'viber', label: 'Viber' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={previewPlatform === tab.id}
                  onClick={() => setPreviewPlatform(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    previewPlatform === tab.id
                      ? 'bg-white text-[#18181B] shadow-sm'
                      : 'text-[#4B5563] hover:text-[#18181B]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Authentic Platform-Tinted Preview Surface (single level, hairline border) */}
          <div
            className={`rounded-xl overflow-hidden border transition-colors ${
              previewPlatform === 'whatsapp'
                ? 'border-[#D1E7DC] bg-[#F1F8F4]'
                : previewPlatform === 'viber'
                ? 'border-[#DDD6FE] bg-[#F6F4FF]'
                : 'border-[#E5E7EB] bg-[#FAFAFA]'
            }`}
          >
            {previewPlatform === 'facebook' ? (
              <div>
                <div className="aspect-[16/9] w-full bg-[#F3F4F6] overflow-hidden">
                  <SafeImage
                    src={imageUrl || ''}
                    alt={cleanTitle}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3 space-y-1 bg-[#F8FAFC] border-t border-[#E5E7EB]">
                  <p className="text-[11px] font-medium text-[#6B7280] tracking-wide truncate">
                    {displayHost}
                  </p>
                  <p className="text-sm font-semibold text-[#18181B] leading-snug line-clamp-1">
                    {cleanTitle}
                  </p>
                  <p className="text-xs text-[#4B5563] line-clamp-2 leading-relaxed">
                    {cleanDescription}
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-3 space-y-2">
                <div className="flex gap-3 items-stretch bg-white rounded-lg p-2 border border-black/5">
                  <div className="w-16 h-16 rounded-md overflow-hidden bg-[#F3F4F6] shrink-0">
                    <SafeImage
                      src={imageUrl || ''}
                      alt={cleanTitle}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 flex flex-col justify-center space-y-0.5">
                    <p className="text-xs font-semibold text-[#18181B] line-clamp-1">{cleanTitle}</p>
                    <p className="text-[11px] text-[#4B5563] line-clamp-2 leading-snug">
                      {cleanDescription}
                    </p>
                    <p className="text-[11px] font-mono text-[#6B7280] truncate">{displayHost}</p>
                  </div>
                </div>
                <div className="flex items-start justify-between gap-2 text-[11px] text-[#1F2937] leading-relaxed">
                  <p className="line-clamp-2 flex-1">{shareIntro}</p>
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 cursor-pointer pt-0.5"
                    style={{ color: previewPlatform === 'viber' ? '#5E4BD8' : '#0F6B46' }}
                  >
                    {copiedMsg ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedMsg ? (lang === 'ne' ? 'कपी भयो' : 'Copied') : lang === 'ne' ? 'सन्देश कपी' : 'Copy text'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
