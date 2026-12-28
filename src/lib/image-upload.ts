const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export async function optimizeImageFileToDataUrl(
  file: File,
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    preservePng?: boolean;
  }
): Promise<string> {
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new Error('कृपया PNG, JPG वा WEBP ढाँचाको फोटो छान्नुहोस्। (Please upload a PNG, JPG, or WEBP image.)');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('फोटो १५ MB भन्दा सानो हुनुपर्छ। (Image must be smaller than 15 MB.)');
  }

  const maxWidth = options?.maxWidth ?? 1200;
  const maxHeight = options?.maxHeight ?? 1200;
  const quality = options?.quality ?? 0.82;
  const preservePng = Boolean(options?.preservePng && file.type === 'image/png');

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('छवि फाइल पढ्न सकिएन। कृपया अर्को फोटो छान्नुहोस्।'));
      el.src = objectUrl;
    });

    const ratio = Math.min(1, maxWidth / Math.max(1, img.width), maxHeight / Math.max(1, img.height));
    const targetW = Math.max(1, Math.round(img.width * ratio));
    const targetH = Math.max(1, Math.round(img.height * ratio));

    // Only bypass re-encoding when the file is already small WebP within dimension limits
    if (ratio === 1 && file.type === 'image/webp' && file.size <= 180 * 1024) {
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('फाइल पढ्न सकिएन।'));
        reader.readAsDataURL(file);
      });
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('ब्राउजरमा छवि प्रशोधन गर्न सकिएन।');
    }

    if (!preservePng) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP for dramatically smaller uploads (supports transparency for logos too)
    let dataUrl = '';
    if (preservePng && file.size <= 180 * 1024) {
      dataUrl = canvas.toDataURL('image/png');
    } else {
      const webpUrl = canvas.toDataURL('image/webp', quality);
      if (webpUrl.startsWith('data:image/webp')) {
        dataUrl = webpUrl;
      } else {
        dataUrl = canvas.toDataURL(preservePng ? 'image/png' : 'image/jpeg', quality);
      }
    }

    // If result is still very large, re-encode more aggressively to stay light on slow mobile networks
    if (dataUrl.length > 650_000) {
      const compressedWebp = canvas.toDataURL('image/webp', 0.72);
      if (compressedWebp.startsWith('data:image/webp') && compressedWebp.length < dataUrl.length) {
        dataUrl = compressedWebp;
      } else if (dataUrl.length > 2_000_000) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      }
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
