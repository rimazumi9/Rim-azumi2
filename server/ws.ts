import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { getDb, saveDb } from './db';
import { getUserByToken, parseCookies, SESSION_COOKIE_NAME } from './auth';

interface AuthedSocket extends WebSocket {
  userId?: string;
  isAlive?: boolean;
}

const clients = new Map<string, Set<AuthedSocket>>();
let wss: WebSocketServer | null = null;

function registerSocket(userId: string, ws: AuthedSocket) {
  ws.userId = userId;
  let set = clients.get(userId);
  if (!set) {
    set = new Set();
    clients.set(userId, set);
  }
  set.add(ws);
}

function unregisterSocket(ws: AuthedSocket) {
  if (!ws.userId) return;
  const set = clients.get(ws.userId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) {
    clients.delete(ws.userId);
  }
}

export function isUserOnline(userId: string): boolean {
  const set = clients.get(userId);
  return Boolean(set && set.size > 0);
}

export function emitToUser(userId: string, payload: Record<string, unknown>): boolean {
  const set = clients.get(userId);
  if (!set || set.size === 0) return false;
  const raw = JSON.stringify(payload);
  let sent = false;
  for (const sock of set) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(raw);
      sent = true;
    }
  }
  return sent;
}

export function attachWebSocketServer(server: HttpServer) {
  if (wss) return wss;
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket: AuthedSocket, req) => {
    socket.isAlive = true;

    // Attempt cookie auth immediately on upgrade
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME];
    const cookieUser = getUserByToken(cookieToken);
    if (cookieUser) {
      registerSocket(cookieUser.id, socket);
      socket.send(JSON.stringify({ type: 'auth:ok', userId: cookieUser.id }));
    }

    socket.on('pong', () => {
      socket.isAlive = true;
    });

    socket.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf-8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      if (type === 'ping') {
        socket.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        return;
      }

      if (type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : '';
        const user = getUserByToken(token);
        if (!user) {
          socket.send(JSON.stringify({ type: 'auth:error', error: 'Invalid session' }));
          return;
        }
        unregisterSocket(socket);
        registerSocket(user.id, socket);
        socket.send(JSON.stringify({ type: 'auth:ok', userId: user.id }));
        // Mark any undelivered messages addressed to this user as delivered
        const db = getDb();
        let updated = false;
        const nowIso = new Date().toISOString();
        const deliveredByConv = new Map<string, { senderId: string; ids: string[] }>();
        for (const m of db.messages) {
          if (m.recipientId === user.id && m.status === 'sent') {
            m.status = 'delivered';
            m.deliveredAt = nowIso;
            updated = true;
            const entry = deliveredByConv.get(m.conversationId) || { senderId: m.senderId, ids: [] };
            entry.ids.push(m.id);
            deliveredByConv.set(m.conversationId, entry);
          }
        }
        if (updated) {
          saveDb(db);
          for (const [conversationId, info] of deliveredByConv.entries()) {
            emitToUser(info.senderId, {
              type: 'dm:delivered',
              conversationId,
              messageIds: info.ids,
              deliveredAt: nowIso,
            });
          }
        }
        return;
      }

      if (!socket.userId) {
        socket.send(JSON.stringify({ type: 'auth:required' }));
        return;
      }

      if (type === 'dm:typing') {
        const conversationId = typeof msg.conversationId === 'string' ? msg.conversationId : '';
        const isTyping = Boolean(msg.isTyping);
        const db = getDb();
        const conv = db.conversations.find(
          (c) => c.id === conversationId && c.participantIds.includes(socket.userId!)
        );
        if (!conv) return;
        const otherId = conv.participantIds.find((id) => id !== socket.userId);
        if (!otherId) return;
        emitToUser(otherId, {
          type: 'dm:typing',
          conversationId,
          userId: socket.userId,
          isTyping,
        });
      }
    });

    socket.on('close', () => {
      unregisterSocket(socket);
    });

    socket.on('error', () => {
      unregisterSocket(socket);
    });
  });

  const heartbeat = setInterval(() => {
    if (!wss) return;
    for (const raw of wss.clients) {
      const sock = raw as AuthedSocket;
      if (sock.isAlive === false) {
        unregisterSocket(sock);
        sock.terminate();
        continue;
      }
      sock.isAlive = false;
      sock.ping();
    }
  }, 30_000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  return wss;
}
