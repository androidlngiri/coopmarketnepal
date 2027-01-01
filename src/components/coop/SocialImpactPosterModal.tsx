import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Loader2, Share2, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { getSocialCategoryDef, type PublicSocialContribution } from '../../../shared/social-impact';
import { formatDateBS, toNepaliDigits } from '../../lib/bs-date';
import { Button } from '../ui/button';

type PosterTheme = 'emerald' | 'gold';

interface Props {
  open: boolean;
  onClose: () => void;
  lang: 'ne' | 'en';
  item: PublicSocialContribution;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) {
        const last = lines[lines.length - 1] || '';
        lines[lines.length - 1] = last.length > 3 ? `${last.slice(0, -1)}…` : last;
        return lines;
      }
      current = word;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function loadSafeImage(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    const timeout = setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timeout);
      resolve(null);
    };
    img.src = url;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function formatNprPlain(amount: number, lang: 'ne' | 'en'): string {
  const formatted = Math.round(amount).toLocaleString('en-IN');
  return lang === 'ne' ? `रू. ${toNepaliDigits(formatted)}` : `NPR ${formatted}`;
}

export function SocialImpactPosterModal({ open, onClose, lang, item }: Props) {
  const [theme, setTheme] = useState<PosterTheme>('emerald');
  const [rendering, setRendering] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://sahakaribazar.com';
  const shareUrl = `${origin}/social-impact/${encodeURIComponent(item.id)}`;
  const qrUrl = `${shareUrl}?src=poster_qr`;

  const orgName =
    lang === 'ne'
      ? item.cooperative_name_ne || item.cooperative_name_en
      : item.cooperative_name_en || item.cooperative_name_ne;
  const cat = getSocialCategoryDef(item.category);
  const dateLabel = formatDateBS(item.activity_date, lang);
  const locationLabel = `${item.municipality}${item.ward_number ? `-${lang === 'ne' ? toNepaliDigits(item.ward_number) : item.ward_number}` : ''}, ${item.district}`;

  const facebookCaption = useMemo(() => {
    const lines: string[] = [];
    if (lang === 'ne') {
      lines.push(`🤝 ${item.title}`);
      lines.push(`${orgName}`);
      lines.push('');
      lines.push(item.description.slice(0, 260) + (item.description.length > 260 ? '…' : ''));
      lines.push('');
      lines.push(`📅 मिति: ${dateLabel}`);
      lines.push(`📍 स्थान: ${locationLabel}`);
      if (item.beneficiaries_count && item.beneficiaries_count > 0) {
        lines.push(`👥 अनुमानित लाभान्वित: ${toNepaliDigits(item.beneficiaries_count)} जना`);
      }
      if (item.estimated_amount_npr && item.estimated_amount_npr > 0) {
        lines.push(`💰 स्व-घोषित योगदान: ${formatNprPlain(item.estimated_amount_npr, 'ne')}`);
      }
      lines.push('');
      lines.push(`विस्तृत विवरण (स्व-घोषित अभिलेख): ${shareUrl}`);
      lines.push('');
      lines.push('#SahakariBazarNepal #सामाजिकयोगदान #समुदायप्रतिचासो #नेपालीसहकारी');
    } else {
      lines.push(`🤝 ${item.title}`);
      lines.push(`${orgName}`);
      lines.push('');
      lines.push(item.description.slice(0, 260) + (item.description.length > 260 ? '…' : ''));
      lines.push('');
      lines.push(`📅 Date: ${dateLabel}`);
      lines.push(`📍 Location: ${locationLabel}`);
      if (item.beneficiaries_count && item.beneficiaries_count > 0) {
        lines.push(`👥 Est. Beneficiaries: ${item.beneficiaries_count}`);
      }
      if (item.estimated_amount_npr && item.estimated_amount_npr > 0) {
        lines.push(`💰 Self-Reported Value: ${formatNprPlain(item.estimated_amount_npr, 'en')}`);
      }
      lines.push('');
      lines.push(`Full record (Self-Reported): ${shareUrl}`);
      lines.push('');
      lines.push('#SahakariBazarNepal #SocialImpact #ConcernForCommunity #NepalCooperatives');
    }
    return lines.join('\n');
  }, [dateLabel, item, lang, locationLabel, orgName, shareUrl]);

  const renderPoster = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRendering(true);
    try {
      const W = 1080;
      const H = 1080;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const palette =
        theme === 'emerald'
          ? {
              bgTop: '#F4FAF7',
              bgBottom: '#FFFFFF',
              accent: '#0F6B46',
              accentDark: '#0C2E22',
              gold: '#D97706',
              footerBg: '#0C2E22',
              footerText: '#FFFFFF',
              footerSub: '#CFE3D9',
            }
          : {
              bgTop: '#FFFBEB',
              bgBottom: '#FFFFFF',
              accent: '#B45309',
              accentDark: '#78350F',
              gold: '#0F6B46',
              footerBg: '#78350F',
              footerText: '#FFFFFF',
              footerSub: '#FDE68A',
            };

      // Background
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, palette.bgTop);
      grad.addColorStop(1, palette.bgBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Top accent ribbon
      const barGrad = ctx.createLinearGradient(0, 0, W, 0);
      barGrad.addColorStop(0, '#0F6B46');
      barGrad.addColorStop(0.5, '#C27D0E');
      barGrad.addColorStop(1, '#1D4E89');
      ctx.fillStyle = barGrad;
      ctx.fillRect(0, 0, W, 14);

      const [qrDataUrl, photoImg, logoImg] = await Promise.all([
        QRCode.toDataURL(qrUrl, {
          width: 240,
          margin: 1,
          color: { dark: '#0C2E22', light: '#FFFFFF' },
        }),
        loadSafeImage(item.photos?.[0] || null),
        loadSafeImage(item.cooperative_logo_url || null),
      ]);
      const qrImg = await loadSafeImage(qrDataUrl);

      // Header: Org logo + name (80% focus on coop)
      const pad = 64;
      let y = 52;
      const logoSize = 84;
      drawRoundedRect(ctx, pad, y, logoSize, logoSize, 20);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#D1D5DB';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (logoImg) {
        ctx.save();
        drawRoundedRect(ctx, pad + 4, y + 4, logoSize - 8, logoSize - 8, 16);
        ctx.clip();
        drawCoverImage(ctx, logoImg, pad + 4, y + 4, logoSize - 8, logoSize - 8);
        ctx.restore();
      } else {
        ctx.fillStyle = palette.accent;
        ctx.font = 'bold 40px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((orgName || 'स').slice(0, 1), pad + logoSize / 2, y + logoSize / 2 + 2);
      }

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = palette.accentDark;
      ctx.font = 'bold 34px "Noto Sans Devanagari", "Inter", sans-serif';
      const orgLines = wrapText(ctx, orgName, W - pad * 2 - logoSize - 24, 2);
      orgLines.forEach((line, i) => {
        ctx.fillText(line, pad + logoSize + 24, y + (orgLines.length === 1 ? 14 : 4) + i * 38);
      });
      ctx.fillStyle = '#4B5563';
      ctx.font = '600 21px "Noto Sans Devanagari", "Inter", sans-serif';
      ctx.fillText(
        lang === 'ne' ? 'सहकारीको सातौँ सिद्धान्त — समुदायप्रति चासो' : '7th Cooperative Principle — Concern for Community',
        pad + logoSize + 24,
        y + (orgLines.length === 1 ? 56 : 78)
      );

      y += logoSize + 36;

      // Category + Self-reported pills
      ctx.font = 'bold 22px "Noto Sans Devanagari", "Inter", sans-serif';
      const catText = lang === 'ne' ? cat.shortNe : cat.shortEn;
      const catW = ctx.measureText(catText).width + 36;
      drawRoundedRect(ctx, pad, y, catW, 42, 21);
      ctx.fillStyle = cat.bg;
      ctx.fill();
      ctx.strokeStyle = cat.border;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = cat.color;
      ctx.textBaseline = 'middle';
      ctx.fillText(catText, pad + 18, y + 22);

      const selfText = lang === 'ne' ? 'स्व-घोषित अभिलेख' : 'Self-Reported';
      const selfW = ctx.measureText(selfText).width + 32;
      drawRoundedRect(ctx, pad + catW + 14, y, selfW, 42, 21);
      ctx.fillStyle = '#F3F4F6';
      ctx.fill();
      ctx.strokeStyle = '#D1D5DB';
      ctx.stroke();
      ctx.fillStyle = '#374151';
      ctx.fillText(selfText, pad + catW + 30, y + 22);

      y += 64;

      // Activity Photo (if available)
      const hasPhoto = Boolean(photoImg);
      if (hasPhoto && photoImg) {
        const photoH = 340;
        ctx.save();
        drawRoundedRect(ctx, pad, y, W - pad * 2, photoH, 24);
        ctx.clip();
        drawCoverImage(ctx, photoImg, pad, y, W - pad * 2, photoH);
        ctx.restore();
        y += photoH + 34;
      } else {
        // Decorative summary band when no photo
        const bandH = 120;
        drawRoundedRect(ctx, pad, y, W - pad * 2, bandH, 24);
        ctx.fillStyle = cat.bg;
        ctx.fill();
        ctx.strokeStyle = cat.border;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = cat.color;
        ctx.textAlign = 'center';
        ctx.font = 'bold 34px "Noto Sans Devanagari", "Inter", sans-serif';
        ctx.fillText(lang === 'ne' ? cat.ne : cat.en, W / 2, y + bandH / 2 + 2);
        ctx.textAlign = 'left';
        y += bandH + 40;
      }

      // Title
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#18181B';
      ctx.font = hasPhoto
        ? 'bold 42px "Noto Sans Devanagari", "Inter", sans-serif'
        : 'bold 50px "Noto Sans Devanagari", "Inter", sans-serif';
      const titleLines = wrapText(ctx, item.title, W - pad * 2, hasPhoto ? 2 : 3);
      const titleStep = hasPhoto ? 52 : 62;
      titleLines.forEach((line, i) => {
        ctx.fillText(line, pad, y + i * titleStep);
      });
      y += titleLines.length * titleStep + 18;

      // Meta line (Date + Location)
      ctx.fillStyle = '#374151';
      ctx.font = '600 24px "Noto Sans Devanagari", "Inter", sans-serif';
      ctx.fillText(`📅 ${dateLabel}    ·    📍 ${locationLabel}`, pad, y);
      y += 46;

      // Short description when there's extra room
      if (!hasPhoto) {
        ctx.fillStyle = '#4B5563';
        ctx.font = '26px "Noto Sans Devanagari", "Inter", sans-serif';
        const dLines = wrapText(ctx, item.description, W - pad * 2, 3);
        dLines.forEach((line, i) => {
          ctx.fillText(line, pad, y + i * 38);
        });
        y += dLines.length * 38 + 26;
      }

      // Impact metrics strip
      const metrics: Array<{ label: string; value: string }> = [];
      if (item.beneficiaries_count && item.beneficiaries_count > 0) {
        metrics.push({
          label: lang === 'ne' ? 'अनुमानित लाभान्वित' : 'Beneficiaries',
          value: lang === 'ne' ? `${toNepaliDigits(item.beneficiaries_count)}+` : `${item.beneficiaries_count}+`,
        });
      }
      if (item.estimated_amount_npr && item.estimated_amount_npr > 0) {
        metrics.push({
          label: lang === 'ne' ? 'स्व-घोषित योगदान' : 'Self-Reported Value',
          value: formatNprPlain(item.estimated_amount_npr, lang),
        });
      }
      if (item.volunteer_count && item.volunteer_count > 0) {
        metrics.push({
          label: lang === 'ne' ? 'स्वयंसेवक सहभागिता' : 'Volunteers',
          value: lang === 'ne' ? toNepaliDigits(item.volunteer_count) : String(item.volunteer_count),
        });
      }

      if (metrics.length > 0) {
        const footerTop = H - 178;
        const stripY = Math.min(y + 6, footerTop - 112);
        const gap = 16;
        const boxW = (W - pad * 2 - gap * (metrics.length - 1)) / metrics.length;
        metrics.forEach((m, idx) => {
          const bx = pad + idx * (boxW + gap);
          drawRoundedRect(ctx, bx, stripY, boxW, 92, 16);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#E5E7EB';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = '#4B5563';
          ctx.font = '600 18px "Noto Sans Devanagari", "Inter", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(m.label, bx + boxW / 2, stripY + 18);

          ctx.fillStyle = palette.accent;
          ctx.font = 'bold 30px "Noto Sans Devanagari", "Inter", sans-serif';
          ctx.fillText(m.value, bx + boxW / 2, stripY + 46);
        });
        ctx.textAlign = 'left';
      }

      // Clean 20% Footer Band — Sahakari Bazar Nepal branding + QR
      const footerH = 162;
      const footerY = H - footerH;
      ctx.fillStyle = palette.footerBg;
      ctx.fillRect(0, footerY, W, footerH);

      // Brand stripe above footer
      ctx.fillStyle = '#F0B44C';
      ctx.fillRect(0, footerY, W, 6);

      ctx.fillStyle = palette.footerSub;
      ctx.font = '600 20px "Noto Sans Devanagari", "Inter", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(
        lang === 'ne' ? 'डिजिटल अभिलेख साझेदार' : 'Digital Record Partner',
        pad,
        footerY + 34
      );

      ctx.fillStyle = palette.footerText;
      ctx.font = 'bold 34px "Noto Sans Devanagari", "Inter", sans-serif';
      ctx.fillText(
        lang === 'ne' ? 'सहकारी बजार नेपाल' : 'Sahakari Bazar Nepal',
        pad,
        footerY + 62
      );

      ctx.fillStyle = '#F0B44C';
      ctx.font = 'bold 24px "Inter", sans-serif';
      ctx.fillText('sahakaribazar.com/social-impact', pad, footerY + 108);

      // QR Code box on right
      const qrSize = 114;
      const qrX = W - pad - qrSize - 10;
      const qrY = footerY + 26;
      drawRoundedRect(ctx, qrX - 8, qrY - 8, qrSize + 16, qrSize + 16, 14);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      if (qrImg) {
        ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
      }

      try {
        setPreviewUrl(canvas.toDataURL('image/png'));
      } catch {
        // Fallback if any external image tainted canvas
        setPreviewUrl('');
        toast.error(
          lang === 'ne'
            ? 'तस्बिर सुरक्षा कारणले डाउनलोड गर्न सकिएन। कृपया लिङ्क सेयर प्रयोग गर्नुहोस्।'
            : 'Image security blocked PNG export. Please use Share Link instead.'
        );
      }
    } finally {
      setRendering(false);
    }
  }, [cat, dateLabel, item, lang, locationLabel, orgName, qrUrl, theme]);

  useEffect(() => {
    if (open) {
      renderPoster();
    }
  }, [open, renderPoster]);

  if (!open) return null;

  const downloadPoster = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = `sahakaribazar-social-impact-${item.id.slice(0, 8)}.png`;
    a.click();
    toast.success(
      lang === 'ne'
        ? 'फेसबुक पोस्टर डाउनलोड भयो। अब क्याप्सन कपि गरेर पोस्ट गर्नुहोस्।'
        : 'Poster downloaded! Copy the caption and post on Facebook.'
    );
  };

  const copyText = async (text: string, which: 'caption' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'caption') {
        setCopiedCaption(true);
        setTimeout(() => setCopiedCaption(false), 2000);
        toast.success(lang === 'ne' ? 'फेसबुक क्याप्सन कपि भयो।' : 'Caption copied.');
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
        toast.success(lang === 'ne' ? 'सेयर लिङ्क कपि भयो।' : 'Share link copied.');
      }
    } catch {
      toast.error(lang === 'ne' ? 'कपि गर्न सकिएन।' : 'Failed to copy.');
    }
  };

  const openFacebookShare = () => {
    window.open(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-5 py-3.5 flex items-center justify-between gap-2 z-10">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#0F6B46]" />
            <h2 className="text-base sm:text-lg font-bold text-[#18181B]">
              {lang === 'ne' ? 'फेसबुक पोस्टर र सेयर कार्ड' : 'Branded Facebook Poster & Share Card'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#F3F4F6] text-[#4B5563] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: Poster Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#4B5563]">
                {lang === 'ne' ? 'टेम्प्लेट छान्नुहोस्:' : 'Choose style:'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTheme('emerald')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                    theme === 'emerald'
                      ? 'bg-[#0F6B46] text-white border-[#0F6B46]'
                      : 'bg-white text-[#1F2937] border-[#E5E7EB]'
                  }`}
                >
                  {lang === 'ne' ? 'हरियो सहकारी' : 'Emerald'}
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('gold')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                    theme === 'gold'
                      ? 'bg-[#B45309] text-white border-[#B45309]'
                      : 'bg-white text-[#1F2937] border-[#E5E7EB]'
                  }`}
                >
                  {lang === 'ne' ? 'सुनौलो गौरव' : 'Gold'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] overflow-hidden bg-[#F8FAF9] aspect-square flex items-center justify-center relative">
              <canvas ref={canvasRef} className="hidden" />
              {rendering && (
                <div className="absolute inset-0 bg-white/80 flex items-center justify-center z-10">
                  <Loader2 className="w-7 h-7 animate-spin text-[#0F6B46]" />
                </div>
              )}
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt={item.title}
                  className="w-full h-full object-contain"
                />
              )}
            </div>

            <Button
              type="button"
              disabled={!previewUrl || rendering}
              onClick={downloadPoster}
              className="w-full"
            >
              <Download className="w-4 h-4" />
              {lang === 'ne' ? 'फेसबुक पोस्टर डाउनलोड गर्नुहोस् (PNG)' : 'Download Facebook Poster (PNG)'}
            </Button>
          </div>

          {/* Right: Caption & Share Controls */}
          <div className="space-y-4">
            <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-3.5 text-xs text-[#0C2E22] space-y-1">
              <p className="font-bold">
                {lang === 'ne' ? 'फेसबुकमा राम्रो रिच पाउने सजिलो तरिका:' : 'Best way to post on Facebook:'}
              </p>
              <p>
                {lang === 'ne'
                  ? '१) माथिको PNG पोस्टर डाउनलोड गर्नुहोस् → २) तलको क्याप्सन कपि गर्नुहोस् → ३) आफ्नो फेसबुक पेजमा फोटो पोस्ट गर्दा पेस्ट गर्नुहोस्।'
                  : '1) Download the PNG poster → 2) Copy the ready caption below → 3) Upload the poster to your Facebook page and paste.'}
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-[#18181B]">
                  {lang === 'ne' ? 'रेडिमेड फेसबुक क्याप्सन' : 'Ready Facebook Caption'}
                </label>
                <button
                  type="button"
                  onClick={() => copyText(facebookCaption, 'caption')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F6B46] hover:underline cursor-pointer"
                >
                  {copiedCaption ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedCaption
                    ? lang === 'ne'
                      ? 'कपि भयो'
                      : 'Copied'
                    : lang === 'ne'
                    ? 'क्याप्सन कपि'
                    : 'Copy Caption'}
                </button>
              </div>
              <textarea
                readOnly
                value={facebookCaption}
                rows={9}
                className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs sm:text-sm text-[#1F2937] focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold text-[#18181B]">
                {lang === 'ne' ? 'यो कार्यक्रमको छुट्टै सेयर लिङ्क' : 'Direct Share Link'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="flex-1 h-9 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-xs text-[#374151] min-w-0"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => copyText(shareUrl, 'link')}
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {lang === 'ne' ? 'कपि' : 'Copy'}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={openFacebookShare}
                className="border-[#1877F2]/30 text-[#1877F2] hover:bg-[#EFF6FF]"
              >
                <Share2 className="w-4 h-4" />
                {lang === 'ne' ? 'फेसबुक लिङ्क सेयर' : 'Share Link on FB'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => copyText(facebookCaption, 'caption')}
              >
                <Copy className="w-4 h-4" />
                {lang === 'ne' ? 'क्याप्सन कपि' : 'Copy Caption'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
