import type { IncomingMessage } from 'http';
import type http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { hashSessionToken } from './auth.ts';
import { getSupabaseAdminClient } from './supabase-admin.ts';

interface SocketClientMeta {
  userId: string;
  role: string;
  cooperativeId: string | null;
  rooms: Set<string>;
}

const clients = new Map<WebSocket, SocketClientMeta>();
const roomIndex = new Map<string, Set<WebSocket>>();

function joinRoom(ws: WebSocket, room: string) {
  const meta = clients.get(ws);
  if (!meta) return;
  meta.rooms.add(room);
  let set = roomIndex.get(room);
  if (!set) {
    set = new Set();
    roomIndex.set(room, set);
  }
  set.add(ws);
}

function leaveAllRooms(ws: WebSocket) {
  const meta = clients.get(ws);
  if (!meta) return;
  for (const room of meta.rooms) {
    const set = roomIndex.get(room);
    if (set) {
      set.delete(ws);
      if (set.size === 0) roomIndex.delete(room);
    }
  }
  meta.rooms.clear();
}

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) result[key] = val;
  }
  return result;
}

async function authenticateWsRequest(req: IncomingMessage): Promise<{
  userId: string;
  role: string;
  cooperativeId: string | null;
} | null> {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies.sahakari_session;
  if (!rawToken) return null;

  const sb = getSupabaseAdminClient();
  if (!sb) return null;

  try {
    const tokenHash = hashSessionToken(rawToken);
    const { data: sess } = await sb
      .from('sessions')
      .select('expires_at, profiles:user_id (id, role, is_active)')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (!sess || !sess.profiles) return null;
    if (new Date(String(sess.expires_at)).getTime() < Date.now()) return null;

    const prof = (Array.isArray(sess.profiles) ? sess.profiles[0] : sess.profiles) as {
      id: string;
      role: string;
      is_active: boolean;
    };
    if (!prof || !prof.is_active) return null;

    let cooperativeId: string | null = null;
    if (prof.role === 'cooperative_admin' || prof.role === 'cooperative_staff') {
      const { data: owned } = await sb
        .from('cooperatives')
        .select('id')
        .eq('owner_user_id', prof.id)
        .limit(1)
        .maybeSingle();
      if (owned?.id) {
        cooperativeId = owned.id;
      } else {
        const { data: staff } = await sb
          .from('cooperative_staff')
          .select('cooperative_id')
          .eq('user_id', prof.id)
          .eq('is_active', true)
          .limit(1)
          .maybeSingle();
        cooperativeId = staff?.cooperative_id ?? null;
      }
    }

    return { userId: prof.id, role: prof.role, cooperativeId };
  } catch {
    return null;
  }
}

async function canSubscribeRoom(meta: SocketClientMeta, room: string): Promise<boolean> {
  if (room === `user:${meta.userId}`) return true;
  if (meta.cooperativeId && room === `coop:${meta.cooperativeId}`) return true;
  if (meta.role === 'super_admin' && room.startsWith('admin:')) return true;

  const sb = getSupabaseAdminClient();
  if (!sb) return false;

  if (room.startsWith('conversation:')) {
    const convId = room.slice('conversation:'.length);
    const { data: conv } = await sb
      .from('b2b_conversations')
      .select('buyer_user_id, cooperative_id')
      .eq('id', convId)
      .maybeSingle();
    if (!conv) return false;
    return conv.buyer_user_id === meta.userId || (Boolean(meta.cooperativeId) && conv.cooperative_id === meta.cooperativeId) || meta.role === 'super_admin';
  }

  if (room.startsWith('negotiation:')) {
    const negId = room.slice('negotiation:'.length);
    const { data: neg } = await sb
      .from('negotiations')
      .select('buyer_user_id, cooperative_id')
      .eq('id', negId)
      .maybeSingle();
    if (!neg) return false;
    return neg.buyer_user_id === meta.userId || (Boolean(meta.cooperativeId) && neg.cooperative_id === meta.cooperativeId) || meta.role === 'super_admin';
  }

  return false;
}

export function initRealtimeServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', async (req, socket, head) => {
    const urlPath = (req.url || '').split('?')[0];
    if (urlPath !== '/ws') {
      return;
    }

    const auth = await authenticateWsRequest(req);
    if (!auth) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const meta: SocketClientMeta = {
        userId: auth.userId,
        role: auth.role,
        cooperativeId: auth.cooperativeId,
        rooms: new Set(),
      };
      clients.set(ws, meta);
      joinRoom(ws, `user:${auth.userId}`);
      if (auth.cooperativeId) {
        joinRoom(ws, `coop:${auth.cooperativeId}`);
      }

      ws.send(JSON.stringify({ event: 'connected', payload: { userId: auth.userId, cooperativeId: auth.cooperativeId } }));

      ws.on('message', async (raw) => {
        try {
          const parsed = JSON.parse(String(raw)) as { action?: string; room?: string };
          if (parsed.action === 'ping') {
            ws.send(JSON.stringify({ event: 'pong' }));
            return;
          }
          if (parsed.action === 'subscribe' && typeof parsed.room === 'string') {
            const allowed = await canSubscribeRoom(meta, parsed.room);
            if (allowed) {
              joinRoom(ws, parsed.room);
              ws.send(JSON.stringify({ event: 'subscribed', payload: { room: parsed.room } }));
            }
          } else if (parsed.action === 'unsubscribe' && typeof parsed.room === 'string') {
            meta.rooms.delete(parsed.room);
            roomIndex.get(parsed.room)?.delete(ws);
          }
        } catch {
          // Ignore malformed WS frames
        }
      });

      ws.on('close', () => {
        leaveAllRooms(ws);
        clients.delete(ws);
      });
    });
  });

  return wss;
}

export function broadcastToRoom(room: string, event: string, payload: unknown): void {
  const members = roomIndex.get(room);
  if (!members || members.size === 0) return;
  const serialized = JSON.stringify({ event, room, payload });
  for (const ws of members) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(serialized);
      } catch {
        // Non-blocking send failure
      }
    }
  }
}

export function broadcastB2BUpdate(params: {
  buyerUserId: string;
  cooperativeId: string;
  conversationId?: string;
  negotiationId?: string;
  event: string;
  payload: unknown;
}): void {
  broadcastToRoom(`user:${params.buyerUserId}`, params.event, params.payload);
  broadcastToRoom(`coop:${params.cooperativeId}`, params.event, params.payload);
  if (params.conversationId) {
    broadcastToRoom(`conversation:${params.conversationId}`, params.event, params.payload);
  }
  if (params.negotiationId) {
    broadcastToRoom(`negotiation:${params.negotiationId}`, params.event, params.payload);
  }
}
