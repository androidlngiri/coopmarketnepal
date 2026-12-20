import { useEffect, useRef } from 'react';

interface UseB2BRealtimeOptions {
  enabled: boolean;
  rooms: string[];
  onEvent: (msg: { event: string; room?: string; payload?: unknown }) => void;
  onFallbackTick?: () => void;
  pollMs?: number;
}

export function useB2BRealtime({
  enabled,
  rooms,
  onEvent,
  onFallbackTick,
  pollMs = 6000,
}: UseB2BRealtimeOptions) {
  const onEventRef = useRef(onEvent);
  const onPollRef = useRef(onFallbackTick);
  onEventRef.current = onEvent;
  onPollRef.current = onFallbackTick;

  const roomsKey = Array.from(new Set(rooms.filter(Boolean))).sort().join('|');

  useEffect(() => {
    if (!enabled || !roomsKey) return;
    const roomList = roomsKey.split('|');

    let ws: WebSocket | null = null;
    let wsConnected = false;
    let closed = false;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;

    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        wsConnected = true;
        for (const room of roomList) {
          ws?.send(JSON.stringify({ action: 'subscribe', room }));
        }
      };
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data || '{}'));
          if (parsed && parsed.event && parsed.event !== 'subscribed') {
            onEventRef.current(parsed);
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };
      ws.onclose = () => {
        wsConnected = false;
      };
      ws.onerror = () => {
        wsConnected = false;
      };
    } catch {
      wsConnected = false;
    }

    // Fallback polling when running on stateless serverless deployments (e.g. Vercel) or while WS reconnects
    const timer = window.setInterval(() => {
      if (!closed && !wsConnected && onPollRef.current) {
        onPollRef.current();
      }
    }, pollMs);

    return () => {
      closed = true;
      window.clearInterval(timer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [enabled, roomsKey, pollMs]);
}
