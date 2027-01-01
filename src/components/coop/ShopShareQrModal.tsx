import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Facebook,
  MessageCircle,
  Printer,
  QrCode,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Button } from '../ui/button';
import { toast } from 'sonner';

interface ShopShareQrModalProps {
  open: boolean;
  onClose: () => void;
  lang: 'ne' | 'en';
  slug: string;
  storeNameNe: string;
  storeNameEn: string;
  taglineNe?: string;
  taglineEn?: string;
  district?: string;
  contactPhone?: string;
  logoUrl?: string;
  primaryColor?: string;
  isSubscriptionActive?: boolean;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length >= maxLines - 1) {
        const rest = words.slice(i).join(' ');
        current = rest.length > 55 ? `${rest.slice(0, 52)}...` : rest;
        break;
      }
      current = words[i];
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function ShopShareQrModal({
  open,
  onClose,
  lang,
  slug,
  storeNameNe,
  storeNameEn,
  taglineNe = '',
  taglineEn = '',
  district = '',
  contactPhone = '',
  logoUrl = '',
  primaryColor = '#0F6B46',
  isSubscriptionActive = true,
}: ShopShareQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [captionStyle, setCaptionStyle] = useState<'facebook' | 'whatsapp' | 'tiktok'>('facebook');
  const [downloading, setDownloading] = useState<'poster' | 'social' | null>(null);
  const posterRef = useRef<HTMLDivElement | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://sahakaribazar.com';
  const shareUrl = `${origin}/store/${encodeURIComponent(slug)}`;
  const qrUrl = `${shareUrl}?src=qr`;
  const displayTitle = lang === 'ne' ? storeNameNe || storeNameEn : storeNameEn || storeNameNe;
  const displayTagline =
    (lang === 'ne' ? taglineNe || taglineEn : taglineEn || taglineNe) ||
    (lang === 'ne'
      ? 'शुद्ध स्थानीय तथा अर्ग्यानिक उत्पादनहरू सिधै हाम्रो डिजिटल पसलबाट अर्डर गर्नुहोस्!'
      : 'Order fresh, authentic local products directly from our digital storefront!');

  const districtTag = district ? ` (${district})` : '';
  const districtHash = district ? ` #${district.replace(/\s+/g, '')}` : '';
  const phoneLine = contactPhone
    ? lang === 'ne'
      ? `\n📞 सम्पर्क / WhatsApp: ${contactPhone}`
      : `\n📞 Call / WhatsApp: ${contactPhone}`
    : '';

  const captionTemplates: Record<'facebook' | 'whatsapp' | 'tiktok', string> = {
    facebook:
      lang === 'ne'
        ? `🌿 ${displayTitle}${districtTag} अब सहकारी बजार नेपालमा!\n\n${displayTagline}\n\n✅ खाता नखोली नै सजिलै अनलाइन (Guest) अर्डर गर्न सकिन्छ।${phoneLine}\n🛒 अहिले पसल हेर्नुहोस्:\n${shareUrl}\n\n#SahakariBazarNepal #LocalNepal #MadeInNepal${districtHash}`
        : `🌿 ${displayTitle}${districtTag} is now live on Sahakari Bazar Nepal!\n\n${displayTagline}\n\n✅ Order easily online — guest checkout supported.${phoneLine}\n🛒 Visit our storefront:\n${shareUrl}\n\n#SahakariBazarNepal #LocalNepal #MadeInNepal${districtHash}`,
    whatsapp:
      lang === 'ne'
        ? `नमस्ते! ${displayTitle}${districtTag} को अनलाइन पसल यहाँ छ: ${shareUrl}\n${displayTagline}${contactPhone ? `\n📞 ${contactPhone}` : ''}`
        : `Hello! Check out ${displayTitle}${districtTag} online: ${shareUrl}\n${displayTagline}${contactPhone ? `\n📞 ${contactPhone}` : ''}`,
    tiktok:
      lang === 'ne'
        ? `हाम्रै गाउँठाउँ र मेहनतको शुद्ध स्वाद — ${displayTitle}${districtTag} ✨\n${displayTagline}\nसिधै अर्डर गर्न लिङ्क बायो/कमेन्टमा छ:\n${shareUrl}\n\n#NepaliProduct #VocalForLocal #SahakariBazarNepal #MadeInNepal${districtHash}`
        : `Pure local craftsmanship from ${displayTitle}${districtTag} ✨\n${displayTagline}\nOrder directly here:\n${shareUrl}\n\n#NepaliProduct #SupportLocal #SahakariBazarNepal #MadeInNepal${districtHash}`,
  };

  const activeCaption = captionTemplates[captionStyle];
  const shareText = activeCaption.replace(`\n${shareUrl}`, '').replace(shareUrl, '').trim();

  useEffect(() => {
    if (!open || !slug) return;
    QRCode.toDataURL(qrUrl, {
      width: 600,
      margin: 2,
      color: { dark: '#0C2E22', light: '#FFFFFF' },
      errorCorrectionLevel: 'H',
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [open, slug, qrUrl]);

  if (!open) return null;

  const generateBrandedCanvas = async (format: 'poster' | 'social'): Promise<HTMLCanvasElement | null> => {
    if (!qrDataUrl) return null;
    const isPoster = format === 'poster';
    const W = isPoster ? 1200 : 1080;
    const H = isPoster ? 1680 : 1080;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Background
    ctx.fillStyle = '#FAFAFA';
    ctx.fillRect(0, 0, W, H);

    // Subtle accent header
    const grad = ctx.createLinearGradient(0, 0, W, isPoster ? 320 : 210);
    grad.addColorStop(0, '#0C2E22');
    grad.addColorStop(1, primaryColor || '#0F6B46');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, isPoster ? 300 : 200);

    // Gold tri-stripe bottom accent of header
    ctx.fillStyle = '#C27D0E';
    ctx.fillRect(0, isPoster ? 300 : 200, W, 10);

    // Brand top label
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = `600 ${isPoster ? 28 : 24}px "Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('सहकारी बजार नेपाल · SAHAKARI BAZAR NEPAL', W / 2, isPoster ? 72 : 56);

    // Store Name inside header
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${isPoster ? 56 : 46}px "Noto Serif Devanagari", "Plus Jakarta Sans", sans-serif`;
    const nameLines = wrapText(ctx, displayTitle, W - 120, 2);
    nameLines.forEach((line, idx) => {
      ctx.fillText(line, W / 2, (isPoster ? 150 : 118) + idx * (isPoster ? 68 : 54));
    });

    // Main white card
    const cardPad = isPoster ? 72 : 56;
    const cardTop = isPoster ? 350 : 245;
    const cardH = H - cardTop - (isPoster ? 130 : 95);
    ctx.save();
    ctx.shadowColor = 'rgba(12,42,30,0.12)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, cardPad, cardTop, W - cardPad * 2, cardH, 36);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, cardPad, cardTop, W - cardPad * 2, cardH, 36);
    ctx.stroke();

    // Load images
    const [qrImg, logoImg] = await Promise.all([
      loadImage(qrDataUrl),
      logoUrl && !logoUrl.startsWith('/images/hero-') ? loadImage(logoUrl) : Promise.resolve(null),
    ]);

    if (isPoster) {
      let y = cardTop + 56;
      if (logoImg) {
        const size = 120;
        ctx.save();
        drawRoundedRect(ctx, W / 2 - size / 2, y, size, size, 24);
        ctx.clip();
        ctx.drawImage(logoImg, W / 2 - size / 2, y, size, size);
        ctx.restore();
        y += size + 28;
      }

      // Location + Verified badge line
      ctx.fillStyle = primaryColor || '#0F6B46';
      ctx.font = '600 28px "Noto Sans Devanagari", sans-serif';
      ctx.fillText(
        `✓ प्रमाणित डिजिटल पसल${district ? ` · ${district}` : ''}`,
        W / 2,
        y + 20
      );
      y += 66;

      // Tagline
      ctx.fillStyle = '#1F2937';
      ctx.font = '500 28px "Noto Sans Devanagari", sans-serif';
      wrapText(ctx, displayTagline, W - cardPad * 2 - 110, 2).forEach((ln, i) => {
        ctx.fillText(ln, W / 2, y + i * 40);
      });
      y += 108;

      // QR Frame
      const qrSize = 560;
      const qrX = W / 2 - qrSize / 2;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = primaryColor || '#0F6B46';
      ctx.lineWidth = 8;
      drawRoundedRect(ctx, qrX - 24, y - 24, qrSize + 48, qrSize + 48, 32);
      ctx.fill();
      ctx.stroke();
      if (qrImg) ctx.drawImage(qrImg, qrX, y, qrSize, qrSize);
      y += qrSize + 72;

      // Scan CTA
      ctx.fillStyle = '#0C2E22';
      ctx.font = '700 42px "Noto Sans Devanagari", sans-serif';
      ctx.fillText('QR स्क्यान गरी सिधै अर्डर गर्नुहोस्!', W / 2, y);
      y += 48;
      ctx.fillStyle = '#4B5563';
      ctx.font = '500 28px "Noto Sans Devanagari", sans-serif';
      ctx.fillText('Scan with any Phone Camera · Guest Checkout Available', W / 2, y);
      y += 58;

      if (contactPhone) {
        ctx.fillStyle = primaryColor || '#0F6B46';
        ctx.font = '700 32px "JetBrains Mono", sans-serif';
        ctx.fillText(`📞 ${contactPhone}`, W / 2, y);
        y += 44;
      }

      ctx.fillStyle = '#4B5563';
      ctx.font = '500 22px "JetBrains Mono", sans-serif';
      ctx.fillText(shareUrl.replace(/^https?:\/\//, ''), W / 2, cardTop + cardH - 34);
    } else {
      // 1080x1080 Social Share Card layout (side-by-side)
      const leftX = cardPad + 56;
      const contentY = cardTop + 72;
      ctx.textAlign = 'left';

      if (logoImg) {
        const s = 104;
        ctx.save();
        drawRoundedRect(ctx, leftX, contentY, s, s, 22);
        ctx.clip();
        ctx.drawImage(logoImg, leftX, contentY, s, s);
        ctx.restore();
      }

      ctx.fillStyle = primaryColor || '#0F6B46';
      ctx.font = '700 26px "Noto Sans Devanagari", sans-serif';
      ctx.fillText(
        `✓ प्रमाणित पसल${district ? ` · ${district}` : ''}`,
        leftX,
        contentY + (logoImg ? 156 : 36)
      );

      ctx.fillStyle = '#18181B';
      ctx.font = '600 30px "Noto Sans Devanagari", sans-serif';
      wrapText(ctx, displayTagline, 470, 4).forEach((ln, i) => {
        ctx.fillText(ln, leftX, contentY + (logoImg ? 222 : 104) + i * 44);
      });

      ctx.fillStyle = '#0F6B46';
      ctx.font = '700 28px "Noto Sans Devanagari", sans-serif';
      ctx.fillText('🛒 गेस्ट अर्डर र डेलिभरी उपलब्ध', leftX, cardTop + cardH - 130);

      if (contactPhone) {
        ctx.fillStyle = '#1F2937';
        ctx.font = '600 26px "JetBrains Mono", sans-serif';
        ctx.fillText(`📞 ${contactPhone}`, leftX, cardTop + cardH - 80);
      }

      // QR on right
      const qrSize = 350;
      const qrX = W - cardPad - qrSize - 56;
      const qrY = cardTop + 120;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = primaryColor || '#0F6B46';
      ctx.lineWidth = 6;
      drawRoundedRect(ctx, qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 26);
      ctx.fill();
      ctx.stroke();
      if (qrImg) ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#0C2E22';
      ctx.font = '700 24px "Noto Sans Devanagari", sans-serif';
      ctx.fillText('स्क्यान गरी पसल खोल्नुहोस्', qrX + qrSize / 2, qrY + qrSize + 52);
    }

    // Footer bar
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4B5563';
    ctx.font = `600 ${isPoster ? 24 : 22}px "Noto Sans Devanagari", sans-serif`;
    ctx.fillText(
      'सहकारी बजार नेपाल (sahakaribazar.com) · स्थानीय उत्पादन, प्रत्यक्ष विश्वास',
      W / 2,
      H - (isPoster ? 56 : 40)
    );

    return canvas;
  };

  const handleDownload = async (format: 'poster' | 'social') => {
    setDownloading(format);
    try {
      const canvas = await generateBrandedCanvas(format);
      if (!canvas) {
        toast.error(lang === 'ne' ? 'QR तयार हुन बाँकी छ।' : 'QR is still generating.');
        return;
      }
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}-${format === 'poster' ? 'qr-poster' : 'social-card'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success(
        lang === 'ne'
          ? format === 'poster'
            ? 'प्रिन्ट गर्न मिल्ने QR पोस्टर डाउनलोड भयो!'
            : 'सोसल मिडिया सेयर कार्ड डाउनलोड भयो!'
          : format === 'poster'
          ? 'Printable QR poster downloaded!'
          : 'Social share card downloaded!'
      );
    } finally {
      setDownloading(null);
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        const canvas = await generateBrandedCanvas('social');
        if (canvas && navigator.canShare) {
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
          if (blob) {
            const file = new File([blob], `${slug}-share.png`, { type: 'image/png' });
            if (navigator.canShare({ files: [file] })) {
              await navigator.share({ title: displayTitle, text: `${shareText}\n${shareUrl}`, files: [file] });
              return;
            }
          }
        }
        await navigator.share({ title: displayTitle, text: shareText, url: shareUrl });
        return;
      } catch {
        // User cancelled or share failed; fall back to copy
      }
    }
    await handleCopy();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success(lang === 'ne' ? 'पसलको लिंक कपी भयो!' : 'Store link copied!');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(lang === 'ne' ? 'लिंक कपी गर्न सकिएन।' : 'Could not copy link.');
    }
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(activeCaption);
      setCopiedCaption(true);
      toast.success(
        lang === 'ne'
          ? 'पोस्ट क्याप्सन कपी भयो — अब Facebook, WhatsApp वा TikTok मा पेस्ट गर्नुहोस्!'
          : 'Caption copied — paste it into Facebook, WhatsApp, or TikTok!'
      );
      window.setTimeout(() => setCopiedCaption(false), 2200);
    } catch {
      toast.error(lang === 'ne' ? 'क्याप्सन कपी गर्न सकिएन।' : 'Could not copy caption.');
    }
  };

  const handlePrintPoster = async () => {
    const canvas = await generateBrandedCanvas('poster');
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return;
    }
    const safePrintTitle = displayTitle.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    doc.open();
    doc.write(`<!doctype html><html><head><title>${safePrintTitle} QR Poster</title><style>
      @page { margin: 8mm; }
      body { margin: 0; display: flex; justify-content: center; align-items: center; min-height: 100vh; background: #fff; }
      img { max-width: 100%; max-height: 98vh; object-fit: contain; }
    </style></head><body><img src="${dataUrl}" alt="${safePrintTitle} QR Code" onload="window.print();" /></body></html>`);
    doc.close();
    window.setTimeout(() => {
      if (document.body.contains(iframe)) document.body.removeChild(iframe);
    }, 3000);
  };

  const waShareHref = `https://wa.me/?text=${encodeURIComponent(activeCaption)}`;
  const fbShareHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-xl bg-white sm:rounded-2xl rounded-t-2xl border border-[#E5E7EB] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-4 text-white flex items-center justify-between gap-3"
          style={{ background: `linear-gradient(135deg, #0C2E22 0%, ${primaryColor} 100%)` }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-base truncate text-white">
                {lang === 'ne' ? 'पसल सेयर र QR पोस्टर' : 'Share Shop & Printable QR'}
              </h2>
              <p className="text-xs text-white truncate">{displayTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {!isSubscriptionActive && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                {lang === 'ne'
                  ? 'सदस्यता अवधि समाप्त भएको छ। नवीकरण नगरेसम्म यो सेयर लिङ्क वा QR बाहिरी ग्राहकमा खुल्दैन।'
                  : 'Your subscription has expired. Shared links and QR codes will remain hidden from customers until renewed.'}
              </span>
            </div>
          )}
          {/* Live Branded Poster Preview */}
          <div
            ref={posterRef}
            className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-4 flex flex-col sm:flex-row items-center gap-4"
          >
            <div className="bg-white p-2.5 rounded-xl border-2 shrink-0 shadow-sm" style={{ borderColor: primaryColor }}>
              {qrDataUrl ? (
                <img src={qrDataUrl} alt={`${displayTitle} QR Code`} className="w-36 h-36 sm:w-40 sm:h-40 object-contain" />
              ) : (
                <div className="w-36 h-36 sm:w-40 sm:h-40 bg-[#F3F4F6] animate-pulse rounded-lg" />
              )}
            </div>
            <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
              <span
                className="inline-flex items-center gap-1 text-[13px] font-bold px-2 py-0.5 rounded bg-white border"
                style={{ color: primaryColor, borderColor: `${primaryColor}40` }}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'प्रमाणित पसल · सहकारी बजार' : 'Verified Store · Sahakari Bazar'}
              </span>
              <h3 className="font-bold text-base text-[#18181B] leading-snug">{displayTitle}</h3>
              <p className="text-xs text-[#1F2937] line-clamp-2">{displayTagline}</p>
              <p className="text-[13px] font-semibold text-[#0F6B46]">
                {lang === 'ne'
                  ? 'मोबाइल क्यामेराले स्क्यान गरी सिधै गेस्ट अर्डर गर्न सकिन्छ।'
                  : 'Scan with phone camera for instant guest checkout.'}
              </p>
            </div>
          </div>

          {/* Share Buttons */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#18181B]">
              {lang === 'ne' ? 'सोसल मिडियामा सेयर गर्नुहोस्:' : 'Share on Social Media:'}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <Button type="button" size="sm" onClick={handleNativeShare} className="w-full">
                <Share2 className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'सेयर' : 'Share'}
              </Button>
              <a
                href={waShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-[#B6DCC9] bg-[#E8F4EE] text-[#0F6B46] text-xs font-semibold hover:bg-[#D1EADF] transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              <a
                href={`viber://forward?text=${encodeURIComponent(activeCaption)}`}
                onClick={() => {
                  navigator.clipboard?.writeText(activeCaption).catch(() => {});
                  toast.info(lang === 'ne' ? 'Viber खुल्दैछ — सन्देश कपी गरियो।' : 'Opening Viber — caption copied.');
                }}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-[#DDD6FE] bg-[#F5F3FF] text-[#5E4BD8] text-xs font-semibold hover:bg-[#EDE9FE] transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Viber
              </a>
              <a
                href={fbShareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4E89] text-xs font-semibold hover:bg-[#DBEAFE] transition-colors whitespace-nowrap"
              >
                <Facebook className="w-3.5 h-3.5" />
                Facebook
              </a>
              <Button type="button" size="sm" variant="outline" onClick={handleCopy} className="w-full col-span-2 sm:col-span-1">
                {copied ? <Check className="w-3.5 h-3.5 text-[#0F6B46]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? (lang === 'ne' ? 'कपी भयो' : 'Copied') : lang === 'ne' ? 'लिंक कपी' : 'Copy Link'}
              </Button>
            </div>
          </div>

          {/* Copyable Direct Link */}
          <div className="flex items-center gap-2 bg-[#FAFAFA] border border-[#E5E7EB] rounded-lg px-3 py-2 text-xs font-mono text-[#1F2937]">
            <span className="truncate flex-1">{shareUrl}</span>
            <button type="button" onClick={handleCopy} className="text-[#0F6B46] font-semibold shrink-0 cursor-pointer">
              {lang === 'ne' ? 'कपी' : 'Copy'}
            </button>
          </div>

          {/* 1-Click Ready Social Caption Generator */}
          <div className="space-y-2.5 pt-2 border-t border-[#F3F4F6]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#18181B]">
                {lang === 'ne' ? 'तयारी पोस्ट क्याप्सन (१-क्लिक कपी):' : 'Ready-to-Post Caption (1-Click Copy):'}
              </p>
              <div className="inline-flex rounded-lg border border-[#E5E7EB] overflow-hidden text-[13px]">
                {(
                  [
                    { id: 'facebook', label: 'Facebook' },
                    { id: 'whatsapp', label: 'WhatsApp' },
                    { id: 'tiktok', label: 'TikTok' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCaptionStyle(t.id)}
                    className={`px-2.5 py-1 font-medium cursor-pointer transition-colors ${
                      captionStyle === t.id
                        ? 'bg-[#0C2E22] text-white'
                        : 'bg-white text-[#1F2937] hover:bg-[#FAFAFA]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              readOnly
              value={activeCaption}
              rows={4}
              aria-label={lang === 'ne' ? 'तयारी सोसल मिडिया क्याप्सन' : 'Ready social media caption'}
              className="w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 text-xs text-[#18181B] leading-relaxed resize-none focus:outline-none"
            />
            <div className="flex justify-end">
              <Button type="button" size="sm" variant="outline" onClick={handleCopyCaption}>
                {copiedCaption ? <Check className="w-3.5 h-3.5 text-[#0F6B46]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCaption
                  ? lang === 'ne'
                    ? 'क्याप्सन कपी भयो!'
                    : 'Caption Copied!'
                  : lang === 'ne'
                  ? 'क्याप्सन कपी गर्नुहोस्'
                  : 'Copy Caption'}
              </Button>
            </div>
          </div>

          {/* Download & Print QR Actions */}
          <div className="space-y-2.5 pt-2 border-t border-[#F3F4F6]">
            <p className="text-xs font-semibold text-[#18181B]">
              {lang === 'ne' ? 'ब्रान्डेड कार्ड र प्रिन्ट पोस्टर:' : 'Branded Share Card & Counter Poster:'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={downloading !== null || !qrDataUrl}
                onClick={() => handleDownload('social')}
              >
                <Download className="w-3.5 h-3.5" />
                {downloading === 'social'
                  ? lang === 'ne'
                    ? 'बनाउँदै...'
                    : 'Saving...'
                  : lang === 'ne'
                  ? 'सोसल कार्ड PNG'
                  : 'Social Card PNG'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={downloading !== null || !qrDataUrl}
                onClick={() => handleDownload('poster')}
              >
                <Download className="w-3.5 h-3.5" />
                {downloading === 'poster'
                  ? lang === 'ne'
                    ? 'बनाउँदै...'
                    : 'Saving...'
                  : lang === 'ne'
                  ? 'QR पोस्टर PNG'
                  : 'QR Poster PNG'}
              </Button>
              <Button type="button" size="sm" variant="secondary" disabled={!qrDataUrl} onClick={handlePrintPoster}>
                <Printer className="w-3.5 h-3.5" />
                {lang === 'ne' ? 'QR प्रिन्ट गर्नुहोस्' : 'Print QR Poster'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
