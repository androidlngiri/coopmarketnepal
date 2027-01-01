export type ClientTrackEventType =
  | 'page_view'
  | 'store_view'
  | 'product_view'
  | 'social_impact_view'
  | 'share_click';

export type ClientShareChannel = 'facebook' | 'whatsapp' | 'viber' | 'copy' | 'qr' | 'direct';

export interface TrackEventPayload {
  eventType: ClientTrackEventType;
  cooperativeId?: string;
  productId?: string;
  socialId?: string;
  channel?: ClientShareChannel;
  path?: string;
}

const SESSION_DEDUPE_MS = 5 * 60 * 1000;
const STORAGE_PREFIX = 'sb_trk_';

function shouldSendClientEvent(payload: TrackEventPayload): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const target = payload.productId || payload.socialId || payload.cooperativeId || payload.path || 'global';
    const key = `${STORAGE_PREFIX}${payload.eventType}_${target}_${payload.channel || ''}`;
    const lastTs = Number(window.sessionStorage.getItem(key) || 0);
    const now = Date.now();
    if (lastTs && now - lastTs < SESSION_DEDUPE_MS) {
      return false;
    }
    window.sessionStorage.setItem(key, String(now));
    return true;
  } catch {
    return true;
  }
}

export function trackPlatformEvent(payload: TrackEventPayload): void {
  try {
    if (typeof window === 'undefined') return;
    if (!shouldSendClientEvent(payload)) return;

    const body = JSON.stringify({
      eventType: payload.eventType,
      cooperativeId: payload.cooperativeId || undefined,
      productId: payload.productId || undefined,
      socialId: payload.socialId || undefined,
      channel: payload.channel || undefined,
      path: payload.path || window.location.pathname,
    });

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/public/track', blob);
      if (sent) return;
    }

    fetch('/api/public/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Non-blocking best-effort analytics beacon
  }
}
