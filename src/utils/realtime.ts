import type { MessageItem, NotificationItem, PublicUser } from '../types';

export type RealtimeEvent =
  | { type: 'auth:ok'; userId: string }
  | { type: 'dm:new'; conversationId: string; message: MessageItem; sender: PublicUser }
  | { type: 'dm:sent'; conversationId: string; message: MessageItem }
  | { type: 'dm:delivered'; conversationId: string; messageIds: string[]; deliveredAt: string }
  | { type: 'dm:read'; conversationId: string; messageIds: string[]; readAt: string }
  | { type: 'dm:typing'; conversationId: string; userId: string; isTyping: boolean }
  | { type: 'notif:new'; notification: NotificationItem; unreadCount: number };

type Listener = (event: RealtimeEvent) => void;

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

function getWsUrl(): string | null {
  if (typeof window === 'undefined') return null;
  if (API_BASE_URL) {
    try {
      const u = new URL(API_BASE_URL);
      const proto = u.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${u.host}/ws`;
    } catch {
      return null;
    }
  }
  if (window.location.hostname === 'appassets.androidplatform.net' || window.location.protocol === 'file:') {
    return null;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

class RealtimeClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private token: string | null = null;
  private active = false;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private attempts = 0;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  connect(token?: string | null) {
    this.token = token ?? this.token;
    this.active = true;
    const url = getWsUrl();
    if (!url) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN && this.token) {
        this.ws.send(JSON.stringify({ type: 'auth', token: this.token }));
      }
      return;
    }
    this.openSocket(url);
  }

  private openSocket(url: string) {
    if (!this.active) return;
    try {
      const sock = new WebSocket(url);
      this.ws = sock;

      sock.onopen = () => {
        this.attempts = 0;
        if (this.token) {
          sock.send(JSON.stringify({ type: 'auth', token: this.token }));
        }
        this.startPing();
      };

      sock.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as RealtimeEvent;
          if (!parsed || typeof parsed.type !== 'string') return;
          for (const listener of this.listeners) {
            listener(parsed);
          }
        } catch {
          // ignore invalid frame
        }
      };

      sock.onclose = () => {
        this.stopPing();
        this.ws = null;
        if (!this.active) return;
        const delay = Math.min(15000, 1000 * Math.pow(1.6, this.attempts++));
        this.reconnectTimer = window.setTimeout(() => this.openSocket(url), delay);
      };

      sock.onerror = () => {
        sock.close();
      };
    } catch {
      // ignore socket creation errors in restricted WebViews
    }
  }

  sendTyping(conversationId: string, isTyping: boolean) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'dm:typing', conversationId, isTyping }));
    }
  }

  disconnect() {
    this.active = false;
    this.token = null;
    this.stopPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private startPing() {
    this.stopPing();
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25000);
  }

  private stopPing() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}

export const realtimeClient = new RealtimeClient();
