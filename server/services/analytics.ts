import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export const ANALYTICS_SETTINGS_KEY = 'platform_analytics_daily';
const NEPAL_OFFSET_MS = 5.75 * 60 * 60 * 1000;
const RETENTION_DAYS = 120;
const MAX_COOPS_PER_DAY = 500;
const MAX_PRODUCTS_PER_DAY = 800;
const MAX_SOCIAL_PER_DAY = 400;
const MAX_PAGES_PER_DAY = 40;
const DEDUPE_TTL_MS = 10 * 60 * 1000;
const DEDUPE_MAX_ENTRIES = 10000;

export type TrackEventType =
  | 'page_view'
  | 'store_view'
  | 'product_view'
  | 'social_impact_view'
  | 'share_click';

export type ShareChannel = 'facebook' | 'whatsapp' | 'viber' | 'copy' | 'qr' | 'direct';

export interface DailyTotals {
  page_view: number;
  store_view: number;
  product_view: number;
  social_impact_view: number;
  share_click: number;
}

export interface DailyCoopMetrics {
  store_view: number;
  product_view: number;
  social_impact_view: number;
  share_click: number;
}

export interface DailyItemMetrics {
  view: number;
  share: number;
}

export interface DailyAnalyticsBucket {
  totals: DailyTotals;
  coops: Record<string, DailyCoopMetrics>;
  products: Record<string, DailyItemMetrics>;
  social: Record<string, DailyItemMetrics>;
  channels: Record<ShareChannel, number>;
  pages: Record<string, number>;
}

export interface AnalyticsStoreData {
  version: number;
  tracking_started_at: string;
  days: Record<string, DailyAnalyticsBucket>;
}

export interface ValidatedTrackEvent {
  eventType: TrackEventType;
  cooperativeId?: string;
  productId?: string;
  socialId?: string;
  channel?: ShareChannel;
  path?: string;
}

const VALID_EVENT_TYPES = new Set<TrackEventType>([
  'page_view',
  'store_view',
  'product_view',
  'social_impact_view',
  'share_click',
]);

const VALID_CHANNELS = new Set<ShareChannel>([
  'facebook',
  'whatsapp',
  'viber',
  'copy',
  'qr',
  'direct',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_SOCIAL_ID_RE = /^[0-9a-f-]{6,64}$/i;
const BOT_UA_RE =
  /bot|crawler|spider|preview|facebookexternalhit|facebot|whatsapp|telegrambot|slackbot|discordbot|linkedinbot|twitterbot|headlesschrome|lighthouse|pingdom|uptimerobot|curl|wget|python-requests/i;

const dedupeMap = new Map<string, number>();

export function toNepalDayStr(input: string | number | Date = Date.now()): string {
  const ts = typeof input === 'number' ? input : new Date(input).getTime();
  if (!Number.isFinite(ts)) return new Date(Date.now() + NEPAL_OFFSET_MS).toISOString().slice(0, 10);
  return new Date(ts + NEPAL_OFFSET_MS).toISOString().slice(0, 10);
}

export function buildDayRange(days: number, nowMs = Date.now()): string[] {
  const clamped = Math.max(1, Math.min(90, Math.round(days)));
  const out: string[] = [];
  for (let offset = clamped - 1; offset >= 0; offset -= 1) {
    out.push(toNepalDayStr(nowMs - offset * 24 * 60 * 60 * 1000));
  }
  return out;
}

export function isLikelyBotUserAgent(ua: string | undefined): boolean {
  if (!ua) return false;
  return BOT_UA_RE.test(ua);
}

function emptyTotals(): DailyTotals {
  return {
    page_view: 0,
    store_view: 0,
    product_view: 0,
    social_impact_view: 0,
    share_click: 0,
  };
}

function emptyChannels(): Record<ShareChannel, number> {
  return {
    facebook: 0,
    whatsapp: 0,
    viber: 0,
    copy: 0,
    qr: 0,
    direct: 0,
  };
}

export function emptyDailyBucket(): DailyAnalyticsBucket {
  return {
    totals: emptyTotals(),
    coops: {},
    products: {},
    social: {},
    channels: emptyChannels(),
    pages: {},
  };
}

function sanitizePath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().split('?')[0].split('#')[0];
  if (!trimmed.startsWith('/')) return undefined;
  const clean = trimmed.replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 80);
  if (!clean) return '/';
  // Collapse dynamic UUID / code segments to keep cardinality bounded
  if (/^\/store\//i.test(clean)) return '/store/:slug';
  if (/^\/product\//i.test(clean)) return '/product/:slug';
  if (/^\/si\//i.test(clean)) return '/si/:code';
  if (/^\/social-impact\//i.test(clean)) return '/social-impact/:id';
  return clean.toLowerCase();
}

export function validateTrackPayload(body: unknown): ValidatedTrackEvent | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const eventType = String(b.eventType ?? '').trim() as TrackEventType;
  if (!VALID_EVENT_TYPES.has(eventType)) return null;

  const cooperativeId =
    typeof b.cooperativeId === 'string' && UUID_RE.test(b.cooperativeId.trim())
      ? b.cooperativeId.trim().toLowerCase()
      : undefined;

  const productId =
    typeof b.productId === 'string' && UUID_RE.test(b.productId.trim())
      ? b.productId.trim().toLowerCase()
      : undefined;

  const socialId =
    typeof b.socialId === 'string' && SAFE_SOCIAL_ID_RE.test(b.socialId.trim())
      ? b.socialId.trim().toLowerCase()
      : undefined;

  const rawChannel = typeof b.channel === 'string' ? b.channel.trim().toLowerCase() : '';
  const channel = VALID_CHANNELS.has(rawChannel as ShareChannel)
    ? (rawChannel as ShareChannel)
    : undefined;

  const path = sanitizePath(b.path);

  if (eventType === 'store_view' && !cooperativeId) return null;
  if (eventType === 'product_view' && !productId) return null;
  if (eventType === 'social_impact_view' && !socialId) return null;

  return {
    eventType,
    cooperativeId,
    productId,
    socialId,
    channel,
    path,
  };
}

export function shouldRecordDeduped(
  visitorSeed: string,
  event: ValidatedTrackEvent,
  nowMs = Date.now()
): boolean {
  // Periodic pruning when map grows large
  if (dedupeMap.size > DEDUPE_MAX_ENTRIES) {
    for (const [k, exp] of dedupeMap.entries()) {
      if (exp <= nowMs) dedupeMap.delete(k);
    }
    if (dedupeMap.size > DEDUPE_MAX_ENTRIES) {
      dedupeMap.clear();
    }
  }

  const target = event.productId || event.socialId || event.cooperativeId || event.path || 'global';
  const rawKey = `${visitorSeed}|${event.eventType}|${target}|${event.channel || ''}`;
  const key = crypto.createHash('sha256').update(rawKey).digest('hex').slice(0, 24);
  const existingExp = dedupeMap.get(key);
  if (existingExp && existingExp > nowMs) return false;
  dedupeMap.set(key, nowMs + DEDUPE_TTL_MS);
  return true;
}

function nextMonotonicTimestamp(previousIso?: string | null): string {
  const now = Date.now();
  const prev = previousIso ? Date.parse(previousIso) : 0;
  const target = Number.isFinite(prev) && prev >= now ? prev + 1 : now;
  return new Date(target).toISOString();
}

function parseStore(raw: unknown): AnalyticsStoreData {
  const today = toNepalDayStr();
  if (!raw || typeof raw !== 'object') {
    return { version: 1, tracking_started_at: today, days: {} };
  }
  const obj = raw as Partial<AnalyticsStoreData>;
  const rawDays = obj.days && typeof obj.days === 'object' ? obj.days : {};
  const days: Record<string, DailyAnalyticsBucket> = {};
  for (const [dayKey, val] of Object.entries(rawDays)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey) || !val || typeof val !== 'object') continue;
    const b = val as Partial<DailyAnalyticsBucket>;
    const bucket = emptyDailyBucket();
    if (b.totals && typeof b.totals === 'object') {
      for (const k of Object.keys(bucket.totals) as TrackEventType[]) {
        bucket.totals[k] = Math.max(0, Number(b.totals[k] || 0));
      }
    }
    if (b.coops && typeof b.coops === 'object') {
      for (const [id, m] of Object.entries(b.coops)) {
        if (!m || typeof m !== 'object') continue;
        bucket.coops[id] = {
          store_view: Math.max(0, Number((m as DailyCoopMetrics).store_view || 0)),
          product_view: Math.max(0, Number((m as DailyCoopMetrics).product_view || 0)),
          social_impact_view: Math.max(0, Number((m as DailyCoopMetrics).social_impact_view || 0)),
          share_click: Math.max(0, Number((m as DailyCoopMetrics).share_click || 0)),
        };
      }
    }
    if (b.products && typeof b.products === 'object') {
      for (const [id, m] of Object.entries(b.products)) {
        if (!m || typeof m !== 'object') continue;
        bucket.products[id] = {
          view: Math.max(0, Number((m as DailyItemMetrics).view || 0)),
          share: Math.max(0, Number((m as DailyItemMetrics).share || 0)),
        };
      }
    }
    if (b.social && typeof b.social === 'object') {
      for (const [id, m] of Object.entries(b.social)) {
        if (!m || typeof m !== 'object') continue;
        bucket.social[id] = {
          view: Math.max(0, Number((m as DailyItemMetrics).view || 0)),
          share: Math.max(0, Number((m as DailyItemMetrics).share || 0)),
        };
      }
    }
    if (b.channels && typeof b.channels === 'object') {
      for (const k of Object.keys(bucket.channels) as ShareChannel[]) {
        bucket.channels[k] = Math.max(0, Number(b.channels[k] || 0));
      }
    }
    if (b.pages && typeof b.pages === 'object') {
      for (const [p, cnt] of Object.entries(b.pages)) {
        bucket.pages[p] = Math.max(0, Number(cnt || 0));
      }
    }
    days[dayKey] = bucket;
  }

  return {
    version: 1,
    tracking_started_at:
      typeof obj.tracking_started_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.tracking_started_at)
        ? obj.tracking_started_at
        : Object.keys(days).sort()[0] || today,
    days,
  };
}

export function applyEventToStore(
  store: AnalyticsStoreData,
  event: ValidatedTrackEvent,
  dayKey = toNepalDayStr()
): AnalyticsStoreData {
  if (!store.days[dayKey]) {
    store.days[dayKey] = emptyDailyBucket();
  }
  const bucket = store.days[dayKey];
  bucket.totals[event.eventType] = (bucket.totals[event.eventType] || 0) + 1;

  if (event.cooperativeId) {
    if (bucket.coops[event.cooperativeId] || Object.keys(bucket.coops).length < MAX_COOPS_PER_DAY) {
      const c =
        bucket.coops[event.cooperativeId] ||
        (bucket.coops[event.cooperativeId] = {
          store_view: 0,
          product_view: 0,
          social_impact_view: 0,
          share_click: 0,
        });
      if (event.eventType === 'store_view') c.store_view += 1;
      else if (event.eventType === 'product_view') c.product_view += 1;
      else if (event.eventType === 'social_impact_view') c.social_impact_view += 1;
      else if (event.eventType === 'share_click') c.share_click += 1;
    }
  }

  if (event.productId) {
    if (bucket.products[event.productId] || Object.keys(bucket.products).length < MAX_PRODUCTS_PER_DAY) {
      const p = bucket.products[event.productId] || (bucket.products[event.productId] = { view: 0, share: 0 });
      if (event.eventType === 'product_view') p.view += 1;
      else if (event.eventType === 'share_click') p.share += 1;
    }
  }

  if (event.socialId) {
    if (bucket.social[event.socialId] || Object.keys(bucket.social).length < MAX_SOCIAL_PER_DAY) {
      const s = bucket.social[event.socialId] || (bucket.social[event.socialId] = { view: 0, share: 0 });
      if (event.eventType === 'social_impact_view') s.view += 1;
      else if (event.eventType === 'share_click') s.share += 1;
    }
  }

  if (event.eventType === 'share_click') {
    const ch: ShareChannel = event.channel || 'direct';
    bucket.channels[ch] = (bucket.channels[ch] || 0) + 1;
  }

  if (event.eventType === 'page_view' && event.path) {
    if (bucket.pages[event.path] !== undefined || Object.keys(bucket.pages).length < MAX_PAGES_PER_DAY) {
      bucket.pages[event.path] = (bucket.pages[event.path] || 0) + 1;
    }
  }

  // Prune days older than RETENTION_DAYS
  const allDays = Object.keys(store.days).sort();
  if (allDays.length > RETENTION_DAYS) {
    const dropCount = allDays.length - RETENTION_DAYS;
    for (let i = 0; i < dropCount; i += 1) {
      delete store.days[allDays[i]];
    }
  }

  return store;
}

export async function readAnalyticsStore(sb: SupabaseClient): Promise<AnalyticsStoreData> {
  const { data } = await sb
    .from('platform_settings')
    .select('value_json')
    .eq('key', ANALYTICS_SETTINGS_KEY)
    .maybeSingle();
  return parseStore(data?.value_json);
}

export async function recordAnalyticsEvent(
  sb: SupabaseClient,
  event: ValidatedTrackEvent,
  maxAttempts = 4
): Promise<boolean> {
  const dayKey = toNepalDayStr();
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const { data, error: readErr } = await sb
      .from('platform_settings')
      .select('value_json, updated_at')
      .eq('key', ANALYTICS_SETTINGS_KEY)
      .maybeSingle();

    if (readErr) return false;

    const store = parseStore(data?.value_json);
    applyEventToStore(store, event, dayKey);
    const nextTs = nextMonotonicTimestamp(data?.updated_at ? String(data.updated_at) : null);

    if (!data) {
      const { error: insErr } = await sb
        .from('platform_settings')
        .insert({ key: ANALYTICS_SETTINGS_KEY, value_json: store, updated_at: nextTs });
      if (!insErr) return true;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 15 + Math.floor(Math.random() * 50)));
        continue;
      }
      return false;
    }

    const { data: updated, error: updErr } = await sb
      .from('platform_settings')
      .update({ value_json: store, updated_at: nextTs })
      .eq('key', ANALYTICS_SETTINGS_KEY)
      .eq('updated_at', String(data.updated_at))
      .select('key')
      .maybeSingle();

    if (updErr) return false;
    if (updated) return true;

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 15 + Math.floor(Math.random() * 50)));
    }
  }
  return false;
}
