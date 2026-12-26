import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function resolveStoreDisplayName(
  item: {
    store_name_ne?: string | null;
    store_name_en?: string | null;
    display_name_ne?: string | null;
    org_metadata_json?: Record<string, unknown> | null;
  },
  lang: 'ne' | 'en'
): string {
  const neMeta =
    typeof item.org_metadata_json?.display_name_ne === 'string'
      ? item.org_metadata_json.display_name_ne.normalize('NFC').trim()
      : typeof item.org_metadata_json?.displayNameNe === 'string'
      ? item.org_metadata_json.displayNameNe.normalize('NFC').trim()
      : '';
  const neExplicit = (item.display_name_ne || '').normalize('NFC').trim();
  const neStore = (item.store_name_ne || '').normalize('NFC').trim();
  const enStore = (item.store_name_en || '').normalize('NFC').trim();

  if (lang === 'ne') {
    if (neExplicit) return neExplicit;
    if (neMeta) return neMeta;
    return neStore || enStore;
  }
  return enStore || neStore;
}

export function safeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(candidate);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function normalizeNepalPhoneDigits(raw?: string | null): string {
  if (!raw) return '';
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00977')) digits = digits.slice(5);
  else if (digits.startsWith('977') && digits.length > 10) digits = digits.slice(3);
  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 11) {
    digits = digits.slice(1);
  }
  return digits;
}

export function toNepalWhatsAppUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00977')) return `https://wa.me/${digits.slice(2)}`;
  if (digits.startsWith('977') && digits.length >= 11) return `https://wa.me/${digits}`;
  const local = normalizeNepalPhoneDigits(raw);
  if (!local || local.length < 7) return null;
  return `https://wa.me/977${local}`;
}

export function toNepalViberUrl(raw?: string | null): string | null {
  const local = normalizeNepalPhoneDigits(raw);
  if (!local || local.length < 7) return null;
  return `viber://chat?number=%2B977${local}`;
}

export function safeDecodeSlug(raw: string): string {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: T; error?: string }> {
  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  let data: unknown = {};
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  const errMsg =
    typeof data === 'object' && data !== null && 'error' in data
      ? String((data as { error: unknown }).error)
      : undefined;

  return {
    ok: res.ok,
    status: res.status,
    data: data as T,
    error: !res.ok ? errMsg || 'अनुरोध असफल भयो।' : undefined,
  };
}
