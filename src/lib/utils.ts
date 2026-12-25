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
