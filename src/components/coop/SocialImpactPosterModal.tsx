import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Loader2, RefreshCw, RotateCcw, Share2, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { trackPlatformEvent } from '../../lib/analytics';
import {
  getSocialShareCode,
  resolveDisplaySocialCategory,
  type PublicSocialContribution,
  type SocialContributionCategory,
} from '../../../shared/social-impact';
import { formatDateBS, toNepaliDigits } from '../../lib/bs-date';
import { useBodyScrollLock } from '../../lib/scroll-lock';
import { Button } from '../ui/button';

type PosterTheme = 'emerald' | 'gold';

interface Props {
  open: boolean;
  onClose: () => void;
  lang: 'ne' | 'en';
  item: PublicSocialContribution;
  mode?: 'organizer' | 'viewer';
  onPosterCached?: (id: string, posterDataUrl: string, posterHash: string) => void;
}

// Client-side memory cache so reopening the modal or switching themes back never re-renders unnecessarily
const posterMemoryCache = new Map<string, string>();

function computePosterHash(parts: Array<string | number | null | undefined>): string {
  const raw = parts.map((p) => String(p ?? '')).join('|');
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `p_${(h2 >>> 0).toString(36)}_${(h1 >>> 0).toString(36)}`;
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

/**
 * Draws the exact Sahakari Bazar Concept 02 vector logo directly on Canvas
 * (zero CORS issues, zero network requests, razor-sharp at 1080px).
 */
function drawConcept02Mark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  variant: 'light' | 'dark'
) {
  const scale = size / 200;
  const frameColor = variant === 'dark' ? '#FFFFFF' : '#155D43';
  const goldColor = '#DDA638';
  const leafColor = '#91B85A';

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Outer woven frame
  ctx.beginPath();
  ctx.moveTo(31, 77);
  ctx.quadraticCurveTo(31, 39, 69, 39);
  ctx.lineTo(131, 39);
  ctx.quadraticCurveTo(169, 39, 169, 77);
  ctx.lineTo(169, 123);
  ctx.quadraticCurveTo(169, 161, 131, 161);
  ctx.lineTo(69, 161);
  ctx.quadraticCurveTo(31, 161, 31, 123);
  ctx.closePath();
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Horizontal golden pathway
  ctx.beginPath();
  ctx.moveTo(48, 100);
  ctx.lineTo(152, 100);
  ctx.strokeStyle = goldColor;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Vertical fresh leaf pathway
  ctx.beginPath();
  ctx.moveTo(100, 48);
  ctx.lineTo(100, 152);
  ctx.strokeStyle = leafColor;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Left leaf / seed
  ctx.beginPath();
  ctx.moveTo(100, 119);
  ctx.bezierCurveTo(75, 108, 74, 82, 89, 69);
  ctx.bezierCurveTo(105, 81, 112, 100, 100, 119);
  ctx.closePath();
  ctx.fillStyle = frameColor;
  ctx.fill();

  // Right golden leaf / seed
  ctx.beginPath();
  ctx.moveTo(101, 119);
  ctx.bezierCurveTo(99, 94, 114, 76, 134, 76);
  ctx.bezierCurveTo(137, 99, 123, 116, 101, 119);
  ctx.closePath();
  ctx.fillStyle = goldColor;
  ctx.fill();

  // Stem
  ctx.beginPath();
  ctx.moveTo(100, 119);
  ctx.quadraticCurveTo(100, 132, 100, 143);
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Four connection points
  const drawDot = (cx: number, cy: number, color: string) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  drawDot(31, 100, goldColor);
  drawDot(169, 100, goldColor);
  drawDot(100, 39, leafColor);
  drawDot(100, 161, leafColor);

  ctx.restore();
}

function drawCategoryArtworkBanner(
  ctx: CanvasRenderingContext2D,
  category: SocialContributionCategory,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string
) {
  const styles: Record<string, { c1: string; c2: string; accent: string; sub: string }> = {
    blood_donation: { c1: '#991B1B', c2: '#DC2626', accent: '#FCA5A5', sub: 'रक्तदान · जीवनदान' },
    health_camp: { c1: '#0F766E', c2: '#14B8A6', accent: '#99F6E4', sub: 'स्वस्थ समुदाय · साझा सेवा' },
    education_scholarship: { c1: '#1E3A8A', c2: '#2563EB', accent: '#BFDBFE', sub: 'शिक्षा · उज्ज्वल भविष्य' },
    disaster_relief: { c1: '#9A3412', c2: '#EA580C', accent: '#FED7AA', sub: 'एकता · मानवीय सहयोग' },
    environment_cleanliness: { c1: '#0C2E22', c2: '#155D43', accent: '#91B85A', sub: 'स्वच्छ · हरियो समाज' },
    skill_empowerment: { c1: '#4C1D95', c2: '#7C3AED', accent: '#DDD6FE', sub: 'सीप · आत्मनिर्भरता' },
    community_infrastructure: { c1: '#78350F', c2: '#B45309', accent: '#FDE68A', sub: 'साझा पूर्वाधार · विकास' },
    other: { c1: '#0C2E22', c2: '#155D43', accent: '#DDA638', sub: 'समुदायप्रति चासो' },
  };
  const st = styles[category] || styles.other;

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.clip();

  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, st.c1);
  grad.addColorStop(1, st.c2);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Subtle decorative circles
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = st.accent;
  ctx.beginPath();
  ctx.arc(x + w - 80, y + 40, 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 90, y + h + 30, 150, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Category-specific geometric emblem on the right
  ctx.save();
  ctx.translate(x + w - 125, y + h / 2);
  if (category === 'blood_donation') {
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.bezierCurveTo(46, -12, 52, 22, 48, 34);
    ctx.arc(0, 22, 48, 0.25, Math.PI - 0.25);
    ctx.bezierCurveTo(-52, 22, -46, -12, 0, -64);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.stroke();
    // Heartbeat line inside droplet
    ctx.beginPath();
    ctx.moveTo(-34, 18);
    ctx.lineTo(-14, 18);
    ctx.lineTo(-4, -2);
    ctx.lineTo(8, 34);
    ctx.lineTo(18, 12);
    ctx.lineTo(34, 18);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else if (category === 'health_camp') {
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    drawRoundedRect(ctx, -56, -56, 112, 112, 28);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, -14, -38, 28, 76, 6);
    ctx.fill();
    drawRoundedRect(ctx, -38, -14, 76, 28, 6);
    ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();
    drawConcept02Mark(ctx, -44, -44, 88, 'dark');
  }
  ctx.restore();

  // Text on left side of dynamic banner
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '600 22px "Noto Sans Devanagari", "Inter", sans-serif';
  ctx.fillText(st.sub, x + 44, y + h / 2 - 28);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 40px "Noto Sans Devanagari", "Inter", sans-serif';
  ctx.fillText(label, x + 44, y + h / 2 + 20);

  ctx.restore();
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

export function SocialImpactPosterModal({
  open,
  onClose,
  lang,
  item,
  mode = 'viewer',
  onPosterCached,
}: Props) {
  const isOrganizer = mode === 'organizer';
  useBodyScrollLock(open);

  const [theme, setTheme] = useState<PosterTheme>('emerald');
  const [rendering, setRendering] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [cacheHit, setCacheHit] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [editableCaption, setEditableCaption] = useState('');
  const [captionDirty, setCaptionDirty] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cachedUploadSentRef = useRef<Set<string>>(new Set());

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://sahakaribazar.com';
  const shortCode = getSocialShareCode(item.id);
  const shareUrl = `${origin}/si/${encodeURIComponent(shortCode)}`;
  const qrUrl = `${shareUrl}?src=qr`;

  const orgName =
    lang === 'ne'
      ? item.cooperative_name_ne || item.cooperative_name_en
      : item.cooperative_name_en || item.cooperative_name_ne;
  const cat = resolveDisplaySocialCategory(item.category, item.title);
  const dateLabel = formatDateBS(item.activity_date, lang);
  const baseLocationLabel = `${item.municipality}${item.ward_number ? `-${lang === 'ne' ? toNepaliDigits(item.ward_number) : item.ward_number}` : ''}, ${item.district}`;
  const locationLabel = item.venue ? `${item.venue}, ${baseLocationLabel}` : baseLocationLabel;
  const timeLabel = item.event_time ? item.event_time.trim() : '';
  const bannerSource = item.poster_banner_url || item.photos?.[0] || null;

  const posterHash = useMemo(
    () =>
      computePosterHash([
        'v3',
        item.id,
        item.title,
        cat.value,
        item.activity_date,
        timeLabel,
        locationLabel,
        item.beneficiaries_count,
        item.estimated_amount_npr,
        item.volunteer_count,
        bannerSource,
        item.cooperative_logo_url,
        theme,
        lang,
      ]),
    [bannerSource, cat.value, item, lang, locationLabel, theme, timeLabel]
  );

  // Clean default caption without "स्व-घोषित"
  const defaultFacebookCaption = useMemo(() => {
    const lines: string[] = [];
    if (lang === 'ne') {
      lines.push(`🤝 ${item.title}`);
      lines.push(`आयोजक: ${orgName}`);
      lines.push('');
      lines.push(item.description.slice(0, 500) + (item.description.length > 500 ? '…' : ''));
      lines.push('');
      lines.push(`📅 मिति: ${dateLabel}`);
      if (timeLabel) lines.push(`⏰ समय: ${timeLabel}`);
      lines.push(`📍 स्थान: ${locationLabel}`);
      if (item.beneficiaries_count && item.beneficiaries_count > 0) {
        lines.push(`👥 अनुमानित लाभान्वित: ${toNepaliDigits(item.beneficiaries_count)} जना`);
      }
      if (item.estimated_amount_npr && item.estimated_amount_npr > 0) {
        lines.push(`💰 अनुमानित योगदान: ${formatNprPlain(item.estimated_amount_npr, 'ne')}`);
      }
      lines.push('');
      lines.push(`विस्तृत विवरण: ${shareUrl}`);
      lines.push('');
      lines.push('#SahakariBazarNepal #सामाजिकयोगदान #समुदायप्रतिचासो #नेपालीसहकारी');
    } else {
      lines.push(`🤝 ${item.title}`);
      lines.push(`Organizer: ${orgName}`);
      lines.push('');
      lines.push(item.description.slice(0, 500) + (item.description.length > 500 ? '…' : ''));
      lines.push('');
      lines.push(`📅 Date: ${dateLabel}`);
      if (timeLabel) lines.push(`⏰ Time: ${timeLabel}`);
      lines.push(`📍 Location: ${locationLabel}`);
      if (item.beneficiaries_count && item.beneficiaries_count > 0) {
        lines.push(`👥 Est. Beneficiaries: ${item.beneficiaries_count}`);
      }
      if (item.estimated_amount_npr && item.estimated_amount_npr > 0) {
        lines.push(`💰 Estimated Value: ${formatNprPlain(item.estimated_amount_npr, 'en')}`);
      }
      lines.push('');
      lines.push(`Full record: ${shareUrl}`);
      lines.push('');
      lines.push('#SahakariBazarNepal #SocialImpact #ConcernForCommunity #NepalCooperatives');
    }
    return lines.join('\n');
  }, [dateLabel, item, lang, locationLabel, orgName, shareUrl, timeLabel]);

  useEffect(() => {
    setCaptionDirty(false);
    setEditableCaption(defaultFacebookCaption);
  }, [item.id, defaultFacebookCaption]);

  const renderPoster = useCallback(
    async (forceRegenerate = false) => {
      // 1) Smart server-cached URL reuse (zero redraw / zero token / instant)
      if (
        !forceRegenerate &&
        item.poster_cache_hash === posterHash &&
        item.poster_cache_url
      ) {
        setPreviewUrl(item.poster_cache_url);
        setCacheHit(true);
        return;
      }

      // 2) Smart client-side memory cache reuse
      if (!forceRegenerate && posterMemoryCache.has(posterHash)) {
        setPreviewUrl(posterMemoryCache.get(posterHash) || '');
        setCacheHit(true);
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      setRendering(true);
      setCacheHit(false);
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
                bgTop: '#F4F8F2',
                bgBottom: '#FFFFFF',
                accent: '#155D43',
                accentDark: '#0C2E22',
                gold: '#DDA638',
                footerBg: '#0C2E22',
                footerText: '#FFFFFF',
                footerSub: '#CFE3D9',
              }
            : {
                bgTop: '#FFFBEB',
                bgBottom: '#FFFFFF',
                accent: '#B45309',
                accentDark: '#78350F',
                gold: '#155D43',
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

        // Top Brand Accent Ribbon (Concept 02 colors)
        const barGrad = ctx.createLinearGradient(0, 0, W, 0);
        barGrad.addColorStop(0, '#155D43');
        barGrad.addColorStop(0.5, '#91B85A');
        barGrad.addColorStop(1, '#DDA638');
        ctx.fillStyle = barGrad;
        ctx.fillRect(0, 0, W, 14);

        const [qrDataUrl, bannerImg, logoImg] = await Promise.all([
          QRCode.toDataURL(qrUrl, {
            width: 240,
            margin: 1,
            color: { dark: '#0C2E22', light: '#FFFFFF' },
          }),
          loadSafeImage(bannerSource),
          loadSafeImage(item.cooperative_logo_url || null),
        ]);
        const qrImg = await loadSafeImage(qrDataUrl);

        // Header: Org logo (or Concept 02 platform logo fallback — NEVER a plain first letter)
        const pad = 64;
        let y = 50;
        const logoSize = 86;
        drawRoundedRect(ctx, pad, y, logoSize, logoSize, 20);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#DCE5DF';
        ctx.lineWidth = 2;
        ctx.stroke();

        if (logoImg) {
          ctx.save();
          drawRoundedRect(ctx, pad + 4, y + 4, logoSize - 8, logoSize - 8, 16);
          ctx.clip();
          drawCoverImage(ctx, logoImg, pad + 4, y + 4, logoSize - 8, logoSize - 8);
          ctx.restore();
        } else {
          drawConcept02Mark(ctx, pad + 8, y + 8, logoSize - 16, 'light');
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
          lang === 'ne'
            ? 'सहकारीको सातौँ सिद्धान्त — समुदायप्रति चासो'
            : '7th Cooperative Principle — Concern for Community',
          pad + logoSize + 24,
          y + (orgLines.length === 1 ? 56 : 78)
        );

        y += logoSize + 34;

        // Category pill + clean "सामाजिक योगदान अभिलेख" tag (NO "स्व-घोषित" on poster banner)
        ctx.font = 'bold 22px "Noto Sans Devanagari", "Inter", sans-serif';
        const catText = lang === 'ne' ? cat.ne : cat.en;
        const catW = ctx.measureText(catText).width + 38;
        drawRoundedRect(ctx, pad, y, catW, 44, 22);
        ctx.fillStyle = cat.bg;
        ctx.fill();
        ctx.strokeStyle = cat.border;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = cat.color;
        ctx.textBaseline = 'middle';
        ctx.fillText(catText, pad + 19, y + 23);

        const tagText = lang === 'ne' ? 'सामाजिक योगदान अभिलेख' : 'Community Impact Record';
        const tagW = ctx.measureText(tagText).width + 34;
        if (pad + catW + 14 + tagW <= W - pad) {
          drawRoundedRect(ctx, pad + catW + 14, y, tagW, 44, 22);
          ctx.fillStyle = '#EEF5F0';
          ctx.fill();
          ctx.strokeStyle = '#CFE0D5';
          ctx.stroke();
          ctx.fillStyle = '#155D43';
          ctx.fillText(tagText, pad + catW + 31, y + 23);
        }

        y += 66;

        // Banner Layer: custom poster_banner_url > event photo > crisp dynamic category vector artwork
        const hasPhoto = Boolean(bannerImg);
        if (hasPhoto && bannerImg) {
          const photoH = 340;
          ctx.save();
          drawRoundedRect(ctx, pad, y, W - pad * 2, photoH, 24);
          ctx.clip();
          drawCoverImage(ctx, bannerImg, pad, y, W - pad * 2, photoH);
          ctx.restore();
          y += photoH + 34;
        } else {
          const bandH = 220;
          drawCategoryArtworkBanner(
            ctx,
            cat.value,
            pad,
            y,
            W - pad * 2,
            bandH,
            lang === 'ne' ? cat.ne : cat.en
          );
          y += bandH + 36;
        }

        // Title
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#18181B';
        ctx.font = hasPhoto
          ? 'bold 42px "Noto Sans Devanagari", "Inter", sans-serif'
          : 'bold 46px "Noto Sans Devanagari", "Inter", sans-serif';
        const titleLines = wrapText(ctx, item.title, W - pad * 2, hasPhoto ? 2 : 2);
        const titleStep = hasPhoto ? 52 : 58;
        titleLines.forEach((line, i) => {
          ctx.fillText(line, pad, y + i * titleStep);
        });
        y += titleLines.length * titleStep + 16;

        // Meta line (Date + optional Time + Venue/Location, neatly wrapped)
        ctx.fillStyle = '#374151';
        ctx.font = '600 22px "Noto Sans Devanagari", "Inter", sans-serif';
        const metaText = timeLabel
          ? `📅 ${dateLabel}   ⏰ ${timeLabel}   ·   📍 ${locationLabel}`
          : `📅 ${dateLabel}   ·   📍 ${locationLabel}`;
        const metaLines = wrapText(ctx, metaText, W - pad * 2, 2);
        metaLines.forEach((line, i) => {
          ctx.fillText(line, pad, y + i * 30);
        });
        y += metaLines.length * 30 + 14;

        // Short description when dynamic vector banner is used (plenty of space)
        if (!hasPhoto) {
          ctx.fillStyle = '#4B5563';
          ctx.font = '25px "Noto Sans Devanagari", "Inter", sans-serif';
          const dLines = wrapText(ctx, item.description, W - pad * 2, 2);
          dLines.forEach((line, i) => {
            ctx.fillText(line, pad, y + i * 36);
          });
          y += dLines.length * 36 + 22;
        }

        // Impact metrics strip (clean wording, no "स्व-घोषित")
        const metrics: Array<{ label: string; value: string }> = [];
        if (item.beneficiaries_count && item.beneficiaries_count > 0) {
          metrics.push({
            label: lang === 'ne' ? 'अनुमानित लाभान्वित' : 'Beneficiaries',
            value: lang === 'ne' ? `${toNepaliDigits(item.beneficiaries_count)}+` : `${item.beneficiaries_count}+`,
          });
        }
        if (item.estimated_amount_npr && item.estimated_amount_npr > 0) {
          metrics.push({
            label: lang === 'ne' ? 'अनुमानित योगदान' : 'Estimated Value',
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
            ctx.strokeStyle = '#DCE5DF';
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

        // Clean Footer Band with Sahakari Bazar Concept 02 Logo + Wordmark + QR
        const footerH = 162;
        const footerY = H - footerH;
        ctx.fillStyle = palette.footerBg;
        ctx.fillRect(0, footerY, W, footerH);

        // Brand stripe above footer
        ctx.fillStyle = '#DDA638';
        ctx.fillRect(0, footerY, W, 6);

        // Platform logo emblem in footer
        const fLogoSize = 86;
        drawConcept02Mark(ctx, pad, footerY + 38, fLogoSize, 'dark');

        const textX = pad + fLogoSize + 20;
        ctx.fillStyle = palette.footerSub;
        ctx.font = '600 19px "Noto Sans Devanagari", "Inter", sans-serif';
        ctx.textBaseline = 'top';
        ctx.fillText(
          lang === 'ne' ? 'डिजिटल अभिलेख साझेदार' : 'Digital Record Partner',
          textX,
          footerY + 34
        );

        ctx.fillStyle = palette.footerText;
        ctx.font = 'bold 36px "Noto Sans Devanagari", "Inter", sans-serif';
        ctx.fillText(
          lang === 'ne' ? 'सहकारी बजार नेपाल' : 'Sahakari Bazar Nepal',
          textX,
          footerY + 60
        );

        ctx.fillStyle = '#DDA638';
        ctx.font = 'bold 22px "Inter", sans-serif';
        ctx.fillText('sahakaribazar.com/social-impact', textX, footerY + 108);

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
          const dataUrl = canvas.toDataURL('image/png');
          posterMemoryCache.set(posterHash, dataUrl);
          setPreviewUrl(dataUrl);
          if (isOrganizer && onPosterCached && !cachedUploadSentRef.current.has(posterHash)) {
            cachedUploadSentRef.current.add(posterHash);
            onPosterCached(item.id, dataUrl, posterHash);
          }
        } catch {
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
    },
    [bannerSource, cat, dateLabel, isOrganizer, item, lang, locationLabel, onPosterCached, orgName, posterHash, qrUrl, theme, timeLabel]
  );

  useEffect(() => {
    if (open) {
      renderPoster(false);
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
    trackPlatformEvent({
      eventType: 'share_click',
      channel: 'copy',
      cooperativeId: item.cooperative_id || undefined,
      socialId: item.id,
    });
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
    trackPlatformEvent({
      eventType: 'share_click',
      channel: 'facebook',
      cooperativeId: item.cooperative_id || undefined,
      socialId: item.id,
    });
    window.open(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto overscroll-contain"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto overscroll-contain shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-5 py-3.5 flex items-center justify-between gap-2 z-10">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#155D43]" />
            <h2 className="text-base sm:text-lg font-bold text-[#18181B]">
              {isOrganizer
                ? lang === 'ne'
                  ? 'फेसबुक पोस्टर र सेयर कार्ड'
                  : 'Branded Facebook Poster & Share Card'
                : lang === 'ne'
                ? 'कार्यक्रम पोस्टर र सेयर लिङ्क'
                : 'Program Poster & Share Link'}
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
            {isOrganizer && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-[#4B5563]">
                    {lang === 'ne' ? 'टेम्प्लेट:' : 'Style:'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTheme('emerald')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                      theme === 'emerald'
                        ? 'bg-[#155D43] text-white border-[#155D43]'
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
                <button
                  type="button"
                  disabled={rendering}
                  onClick={() => renderPoster(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#155D43] hover:underline cursor-pointer disabled:opacity-50"
                  title={lang === 'ne' ? 'पुनः तयार गर्नुहोस्' : 'Regenerate poster'}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${rendering ? 'animate-spin' : ''}`} />
                  <span>{lang === 'ne' ? 'पुनः बनाउनुहोस्' : 'Regenerate'}</span>
                </button>
              </div>
            )}

            <div className="rounded-xl border border-[#E5E7EB] overflow-hidden bg-[#F8FAF9] aspect-square flex items-center justify-center relative">
              <canvas ref={canvasRef} className="hidden" />
              {rendering && (
                <div className="absolute inset-0 bg-white/80 flex items-center justify-center z-10">
                  <Loader2 className="w-7 h-7 animate-spin text-[#155D43]" />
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

            {isOrganizer && cacheHit && (
              <p className="text-[11px] text-[#155D43] font-medium">
                {lang === 'ne'
                  ? '✓ पहिले नै तयार पोस्टर पुनः प्रयोग गरिएको (अतिरिक्त खर्च ०)।'
                  : '✓ Reused cached poster (zero extra cost).'}
              </p>
            )}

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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-semibold text-[#18181B]">
                  {isOrganizer
                    ? lang === 'ne'
                      ? 'फेसबुक क्याप्सन (सम्पादन गर्न मिल्ने)'
                      : 'Facebook Caption (Editable)'
                    : lang === 'ne'
                    ? 'कार्यक्रम सेयर सन्देश'
                    : 'Share Message'}
                </label>
                <div className="flex items-center gap-3">
                  {isOrganizer && captionDirty && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditableCaption(defaultFacebookCaption);
                        setCaptionDirty(false);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#6B7280] hover:text-[#18181B] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {lang === 'ne' ? 'मूल फर्काउनुहोस्' : 'Reset'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => copyText(isOrganizer ? editableCaption : defaultFacebookCaption, 'caption')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#155D43] hover:underline cursor-pointer"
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
              </div>
              {isOrganizer ? (
                <textarea
                  value={editableCaption}
                  onChange={(e) => {
                    setEditableCaption(e.target.value);
                    setCaptionDirty(true);
                  }}
                  rows={10}
                  className="w-full rounded-xl border border-[#D1D5DB] bg-white p-3 text-xs sm:text-sm text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#155D43]/30 focus:border-[#155D43]"
                />
              ) : (
                <textarea
                  readOnly
                  value={defaultFacebookCaption}
                  rows={9}
                  className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs sm:text-sm text-[#1F2937] focus:outline-none"
                />
              )}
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
                onClick={() => copyText(isOrganizer ? editableCaption : defaultFacebookCaption, 'caption')}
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
