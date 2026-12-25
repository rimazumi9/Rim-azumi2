import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import {
  getDb,
  saveDb,
  hashToken,
  createId,
  sanitizeUsername,
  verifyPassword,
  type StoredUser,
  type UserRole,
} from './db';

export const SESSION_COOKIE_NAME = 'rim_azumi_session';
export const OAUTH_NONCE_COOKIE_NAME = 'rim_azumi_oauth_nonce';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_HANDOFF_TTL_MS = 60 * 1000;

export type OAuthProvider = 'google' | 'facebook' | 'x';
export type OAuthPlatform = 'web' | 'android';

interface PendingOAuthState {
  provider: OAuthProvider;
  platform: OAuthPlatform;
  nonceHash: string;
  codeVerifier?: string;
  redirectBase: string;
  expiresAt: number;
}

interface PendingOAuthHandoff {
  userId: string;
  provider: OAuthProvider;
  expiresAt: number;
}

const globalForOAuth = globalThis as typeof globalThis & {
  __rimAzumiOAuthStates?: Map<string, PendingOAuthState>;
  __rimAzumiOAuthHandoffs?: Map<string, PendingOAuthHandoff>;
};

const oauthStates = globalForOAuth.__rimAzumiOAuthStates ?? new Map<string, PendingOAuthState>();
globalForOAuth.__rimAzumiOAuthStates = oauthStates;

const oauthHandoffs = globalForOAuth.__rimAzumiOAuthHandoffs ?? new Map<string, PendingOAuthHandoff>();
globalForOAuth.__rimAzumiOAuthHandoffs = oauthHandoffs;

function pruneOAuthMaps() {
  const now = Date.now();
  for (const [k, v] of oauthStates.entries()) {
    if (v.expiresAt < now) oauthStates.delete(k);
  }
  if (oauthStates.size > 500) {
    const oldestKey = oauthStates.keys().next().value;
    if (oldestKey) oauthStates.delete(oldestKey);
  }
  for (const [k, v] of oauthHandoffs.entries()) {
    if (v.expiresAt < now) oauthHandoffs.delete(k);
  }
  if (oauthHandoffs.size > 200) {
    const oldestKey = oauthHandoffs.keys().next().value;
    if (oldestKey) oauthHandoffs.delete(oldestKey);
  }
}

export function getAppUrl(req?: Request): string {
  const raw = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (raw && raw !== 'MY_APP_URL') return raw;
  if (req) {
    const fwdProto = ((req.headers['x-forwarded-proto'] as string) || '').split(',')[0].trim();
    const fwdHost = ((req.headers['x-forwarded-host'] as string) || req.headers.host || '').split(',')[0].trim();
    if (fwdHost && !fwdHost.startsWith('localhost') && !fwdHost.startsWith('127.0.0.1')) {
      return `${fwdProto || 'https'}://${fwdHost}`;
    }
    if (fwdHost) {
      return `${fwdProto || 'http'}://${fwdHost}`;
    }
  }
  return 'http://localhost:3000';
}

export function isHttpsOrigin(url: string): boolean {
  return url.startsWith('https://');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export function setSessionCookie(res: Response, token: string, req?: Request): void {
  const secure = isHttpsOrigin(getAppUrl(req));
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response, req?: Request): void {
  const secure = isHttpsOrigin(getAppUrl(req));
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
  });
}

export function describeDeviceFromUserAgent(uaRaw: string): string {
  const ua = uaRaw || '';
  if (/RIMAzumiAndroid|wv\)/i.test(ua)) return 'RIM AZUMI Android App';
  if (/Android/i.test(ua)) {
    const m = ua.match(/Android\s+([\d.]+)/i);
    return `Android ${m ? m[1] : ''} Browser`.trim();
  }
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS Safari / Web';
  if (/Windows/i.test(ua)) return 'Windows Browser';
  if (/Macintosh|Mac OS/i.test(ua)) return 'macOS Browser';
  if (/Linux/i.test(ua)) return 'Linux Browser';
  return 'Web / Mobile Browser';
}

export function createSession(userId: string, req?: Request, customDeviceName?: string): string {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const userAgent = typeof req?.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 220) : '';
  const deviceName = customDeviceName?.slice(0, 80) || describeDeviceFromUserAgent(userAgent);
  db.sessions = db.sessions.filter((s) => s.expiresAt > now);
  db.sessions.push({
    id: createId('ses'),
    tokenHash,
    userId,
    deviceName,
    userAgent,
    createdAt: nowIso,
    lastActiveAt: nowIso,
    expiresAt: now + SESSION_TTL_MS,
  });
  saveDb(db);
  return rawToken;
}

export function deleteSession(rawToken: string | undefined): void {
  if (!rawToken) return;
  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const prevLen = db.sessions.length;
  db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
  if (db.sessions.length !== prevLen) saveDb(db);
}

export function listUserSessions(userId: string, currentToken?: string) {
  const db = getDb();
  const now = Date.now();
  const currentHash = currentToken ? hashToken(currentToken) : '';
  return db.sessions
    .filter((s) => s.userId === userId && s.expiresAt > now)
    .sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime())
    .map((s) => ({
      id: s.id,
      deviceName: s.deviceName,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastActiveAt: s.lastActiveAt,
      isCurrent: Boolean(currentHash && s.tokenHash === currentHash),
    }));
}

export function revokeSessionById(userId: string, sessionId: string): boolean {
  const db = getDb();
  const prevLen = db.sessions.length;
  db.sessions = db.sessions.filter((s) => !(s.userId === userId && s.id === sessionId));
  if (db.sessions.length !== prevLen) {
    saveDb(db);
    return true;
  }
  return false;
}

export function revokeAllUserSessions(userId: string, exceptToken?: string): number {
  const db = getDb();
  const keepHash = exceptToken ? hashToken(exceptToken) : '';
  const prevLen = db.sessions.length;
  db.sessions = db.sessions.filter((s) => {
    if (s.userId !== userId) return true;
    if (keepHash && s.tokenHash === keepHash) return true;
    return false;
  });
  const removed = prevLen - db.sessions.length;
  if (removed > 0) saveDb(db);
  return removed;
}

export function extractTokenFromRequest(req: Request): { token?: string; fromCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return { token: t, fromCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) return { token: cookieToken, fromCookie: true };
  return { fromCookie: false };
}

export function getUserByToken(token: string | undefined): StoredUser | null {
  if (!token) return null;
  const db = getDb();
  const tokenHash = hashToken(token);
  const now = Date.now();
  const session = db.sessions.find((s) => s.tokenHash === tokenHash && s.expiresAt > now);
  if (!session) return null;
  const user = db.users.find((u) => u.id === session.userId) ?? null;
  if (!user || user.banned) return null;
  return user;
}

export function getAuthenticatedUser(req: Request): { user: StoredUser | null; fromCookie: boolean; token?: string } {
  const { token, fromCookie } = extractTokenFromRequest(req);
  if (!token) return { user: null, fromCookie: false };
  const db = getDb();
  const tokenHash = hashToken(token);
  const now = Date.now();
  const session = db.sessions.find((s) => s.tokenHash === tokenHash && s.expiresAt > now);
  if (!session) return { user: null, fromCookie };
  const user = db.users.find((u) => u.id === session.userId) ?? null;
  if (!user || user.banned) return { user: null, fromCookie };
  // Update lastActiveAt lazily (at most every 5 minutes to avoid excessive disk writes)
  if (now - new Date(session.lastActiveAt).getTime() > 5 * 60 * 1000) {
    session.lastActiveAt = new Date(now).toISOString();
    saveDb(db);
  }
  return { user, fromCookie, token };
}

export interface AuthedRequest extends Request {
  user?: StoredUser;
  authFromCookie?: boolean;
  authToken?: string;
}

export function verifyCsrfForCookieMutation(req: Request, res: Response): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  const customHeader = req.headers['x-requested-with'];
  if (customHeader === 'rim-azumi') return true;
  const origin = req.headers.origin;
  const appUrl = getAppUrl(req);
  if (origin) {
    try {
      const originHost = new URL(origin).origin;
      const expectedOrigin = new URL(appUrl).origin;
      if (originHost === expectedOrigin) return true;
      const fwdHost = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
      if (fwdHost && new URL(origin).host === fwdHost) return true;
    } catch {
      res.status(403).json({ error: 'Invalid Origin header' });
      return false;
    }
  }
  res.status(403).json({ error: 'Cross-origin request rejected' });
  return false;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const { user, fromCookie, token } = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (fromCookie && !verifyCsrfForCookieMutation(req, res)) {
    return;
  }
  req.user = user;
  req.authFromCookie = fromCookie;
  req.authToken = token;
  next();
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      if (!req.user || !allowedRoles.includes(req.user.role)) {
        res.status(403).json({ error: 'Forbidden: insufficient permissions.' });
        return;
      }
      next();
    });
  };
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const { user, fromCookie, token } = getAuthenticatedUser(req);
  if (user) {
    req.user = user;
    req.authFromCookie = fromCookie;
    req.authToken = token;
  }
  next();
}

export function isAdminEnvConfigured(): boolean {
  const pwd = (process.env.ADMIN_PASSWORD || '').trim();
  return pwd.length > 0;
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envPwd = (process.env.ADMIN_PASSWORD || '').trim();
  if (envPwd) {
    const a = Buffer.from(passcode, 'utf-8');
    const b = Buffer.from(envPwd, 'utf-8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  const db = getDb();
  if (db.adminMeta.setupClaimed && db.adminMeta.passwordHash) {
    return verifyPassword(passcode, db.adminMeta.passwordHash);
  }
  return false;
}

export function getOAuthConfig(provider: OAuthProvider) {
  if (provider === 'google') {
    return {
      clientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
      clientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
    };
  }
  if (provider === 'facebook') {
    return {
      clientId: (process.env.FACEBOOK_CLIENT_ID || process.env.FACEBOOK_APP_ID || '').trim(),
      clientSecret: (process.env.FACEBOOK_CLIENT_SECRET || process.env.FACEBOOK_APP_SECRET || '').trim(),
    };
  }
  return {
    clientId: (process.env.X_CLIENT_ID || process.env.TWITTER_CLIENT_ID || '').trim(),
    clientSecret: (process.env.X_CLIENT_SECRET || process.env.TWITTER_CLIENT_SECRET || '').trim(),
  };
}

function logOAuthFailure(provider: OAuthProvider, stage: string, status: number, errBody: unknown) {
  const rec = (errBody && typeof errBody === 'object' ? errBody : {}) as Record<string, unknown>;
  const code =
    typeof rec.error === 'string'
      ? rec.error.slice(0, 80)
      : rec.error && typeof rec.error === 'object' && typeof (rec.error as Record<string, unknown>).type === 'string'
      ? String((rec.error as Record<string, unknown>).type).slice(0, 80)
      : typeof rec.title === 'string'
      ? rec.title.slice(0, 80)
      : 'unknown';
  console.warn(`[OAuth] provider=${provider} stage=${stage} status=${status} error=${code}`);
}

export function getOAuthProvidersStatus(req?: Request) {
  const g = getOAuthConfig('google');
  const f = getOAuthConfig('facebook');
  const x = getOAuthConfig('x');
  return {
    google: Boolean(g.clientId && g.clientSecret),
    facebook: Boolean(f.clientId && f.clientSecret),
    x: Boolean(x.clientId && x.clientSecret),
    callbackUrl: `${getAppUrl(req)}/auth/callback`,
    androidCallbackUrl: 'rimazumi://oauth-callback',
  };
}

async function safeJson<T>(resp: globalThis.Response): Promise<T | null> {
  try {
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

function escapeCallbackHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sha256Base64Url(value: string): string {
  return crypto.createHash('sha256').update(value).digest('base64url');
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function buildOAuthAuthUrl(
  provider: OAuthProvider,
  req: Request,
  res: Response,
  platform: OAuthPlatform = 'web'
): { url?: string; error?: string } {
  const cfg = getOAuthConfig(provider);
  if (!cfg.clientId || !cfg.clientSecret) {
    return { error: 'PROVIDER_NOT_CONFIGURED' };
  }

  pruneOAuthMaps();
  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  const redirectBase = getAppUrl(req);
  const redirectUri = `${redirectBase}/auth/callback`;

  const entry: PendingOAuthState = {
    provider,
    platform,
    nonceHash: sha256Hex(nonce),
    redirectBase,
    expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
  };

  if (platform === 'web') {
    const secure = isHttpsOrigin(redirectBase);
    res.cookie(OAUTH_NONCE_COOKIE_NAME, nonce, {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      path: '/auth/callback',
      maxAge: OAUTH_STATE_TTL_MS,
    });
  }

  if (provider === 'google') {
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    entry.codeVerifier = codeVerifier;
    oauthStates.set(state, entry);
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: sha256Base64Url(codeVerifier),
      code_challenge_method: 'S256',
      access_type: 'online',
      prompt: 'select_account',
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` };
  }

  if (provider === 'facebook') {
    oauthStates.set(state, entry);
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'public_profile,email',
      state,
    });
    return { url: `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}` };
  }

  // X (Twitter) OAuth 2.0 with PKCE
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  entry.codeVerifier = codeVerifier;
  oauthStates.set(state, entry);
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'users.read tweet.read',
    state,
    code_challenge: sha256Base64Url(codeVerifier),
    code_challenge_method: 'S256',
  });
  return { url: `https://x.com/i/oauth2/authorize?${params.toString()}` };
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createAndroidHandoffCode(userId: string, provider: OAuthProvider): string {
  pruneOAuthMaps();
  const code = crypto.randomBytes(24).toString('base64url');
  oauthHandoffs.set(sha256Hex(code), {
    userId,
    provider,
    expiresAt: Date.now() + OAUTH_HANDOFF_TTL_MS,
  });
  return code;
}

export function consumeAndroidHandoffCode(code: string): { user: StoredUser; provider: OAuthProvider } | null {
  if (!code || code.length < 16) return null;
  pruneOAuthMaps();
  const key = sha256Hex(code);
  const entry = oauthHandoffs.get(key);
  oauthHandoffs.delete(key);
  if (!entry || entry.expiresAt < Date.now()) return null;
  const db = getDb();
  const user = db.users.find((u) => u.id === entry.userId);
  if (!user || user.banned) return null;
  return { user, provider: entry.provider };
}

function findOrCreateOAuthUser(profile: {
  provider: OAuthProvider;
  subject: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  emailVerified?: boolean;
}): StoredUser {
  const db = getDb();
  const normalizedEmail = profile.email.trim().toLowerCase();
  let user = db.users.find(
    (u) =>
      (u.provider === profile.provider && u.providerSubject === profile.subject) ||
      (profile.emailVerified && normalizedEmail && u.email.toLowerCase() === normalizedEmail)
  );
  if (user) {
    if (profile.avatarUrl && !user.avatarUrl) user.avatarUrl = profile.avatarUrl;
    if (profile.emailVerified && !user.emailVerified) {
      user.emailVerified = true;
      user.emailVerifiedAt = new Date().toISOString();
    }
    if (!user.providerSubject && user.provider === profile.provider) {
      user.providerSubject = profile.subject;
    }
    saveDb(db);
    return user;
  }

  let baseUsername = sanitizeUsername(profile.displayName || normalizedEmail.split('@')[0] || 'player');
  let candidate = baseUsername;
  let suffix = 1;
  while (db.users.some((u) => u.username.toLowerCase() === candidate.toLowerCase())) {
    candidate = `${baseUsername.slice(0, 18)}${suffix++}`;
  }

  const nowIso = new Date().toISOString();
  user = {
    id: createId('usr'),
    email: normalizedEmail || `${profile.provider}_${profile.subject}@oauth.rimazumi.local`,
    passwordHash: null,
    provider: profile.provider,
    providerSubject: profile.subject,
    displayName: profile.displayName.slice(0, 48) || candidate,
    username: candidate,
    bio: '',
    avatarUrl: profile.avatarUrl || '',
    role: 'user',
    verified: false,
    emailVerified: Boolean(profile.emailVerified),
    emailVerifiedAt: profile.emailVerified ? nowIso : undefined,
    banned: false,
    createdAt: nowIso,
    settings: {
      language: 'ar',
      theme: 'system',
      glassIntensity: 'standard',
      fontStyle: 'default',
      notifications: { likes: true, comments: true, follows: true, messages: true, mentions: true, replies: true },
      privacy: { privateSaves: false, showActivity: true, allowMessages: 'everyone' },
    },
  };
  db.users.push(user);
  saveDb(db);
  return user;
}

export async function handleOAuthCallback(req: Request, res: Response): Promise<void> {
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const oauthError = typeof req.query.error === 'string' ? req.query.error : '';

  const pending = state ? oauthStates.get(state) : undefined;
  const isAndroid = pending?.platform === 'android';

  const sendResponse = (
    ok: boolean,
    message: string,
    statusCode = 200,
    androidDeepLink?: string
  ) => {
    if (isAndroid && androidDeepLink) {
      res.status(200).type('html').send(`<!doctype html>
<html dir="rtl" lang="ar">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>RIM AZUMI</title>
    <meta http-equiv="refresh" content="0;url=${escapeCallbackHtml(androidDeepLink)}" />
  </head>
  <body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;background:linear-gradient(135deg,#efe9ff 0%,#fde8f4 100%);color:#1c1630;">
    <div style="max-width:340px;width:100%;padding:28px 22px;border-radius:28px;background:rgba(255,255,255,0.82);backdrop-filter:blur(20px);box-shadow:0 20px 50px rgba(99,70,180,0.18);">
      <h2 style="margin:0 0 10px;font-size:20px;">${ok ? 'تم تسجيل الدخول بنجاح' : 'تعذّر إكمال تسجيل الدخول'}</h2>
      <p style="margin:0 0 20px;font-size:14px;color:#5c527a;">${ok ? 'جارٍ إعادتك إلى تطبيق RIM AZUMI...' : 'اضغط للعودة إلى التطبيق والمحاولة مجدداً.'}</p>
      <a href="${escapeCallbackHtml(androidDeepLink)}" style="display:inline-block;padding:12px 26px;border-radius:999px;background:linear-gradient(90deg,#f04fa6,#9461fb);color:#fff;font-weight:700;text-decoration:none;">العودة إلى RIM AZUMI</a>
    </div>
    <script>
      window.location.href = ${JSON.stringify(androidDeepLink)};
    </script>
  </body>
</html>`);
      return;
    }

    const safeMsg = JSON.stringify(message).replace(/</g, '\\u003c');
    const safeProvider = JSON.stringify(pending?.provider || '').replace(/</g, '\\u003c');
    const safeDisplayMsg = ok ? '' : escapeCallbackHtml(message);
    const type = ok ? 'OAUTH_AUTH_SUCCESS' : 'OAUTH_AUTH_ERROR';
    const providerQuery = pending?.provider ? `&oauth_provider=${encodeURIComponent(pending.provider)}` : '';
    const fallbackUrl = ok ? '/?oauth=ok' : `/?oauth_error=${encodeURIComponent(message)}${providerQuery}`;
    res.status(statusCode).type('html').send(`<!doctype html>
<html dir="rtl" lang="ar">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>RIM AZUMI Auth</title>
  </head>
  <body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;background:linear-gradient(135deg,#efe9ff 0%,#fde8f4 100%);color:#1c1630;">
    <div style="max-width:360px;width:100%;padding:28px 22px;border-radius:28px;background:rgba(255,255,255,0.88);box-shadow:0 20px 50px rgba(99,70,180,0.18);">
      <h2 style="margin:0 0 10px;font-size:20px;">${ok ? 'تم تسجيل الدخول بنجاح' : 'تعذّر إكمال تسجيل الدخول'}</h2>
      <p style="margin:0 0 18px;font-size:14px;color:#5c527a;">${ok ? 'سيتم إغلاق هذه النافذة تلقائياً والعودة إلى التطبيق.' : safeDisplayMsg || 'يمكنك إغلاق هذه النافذة أو العودة إلى التطبيق.'}</p>
      <a href="${fallbackUrl}" style="display:inline-block;padding:11px 24px;border-radius:999px;background:linear-gradient(90deg,#f04fa6,#9461fb);color:#fff;font-weight:700;text-decoration:none;">العودة للتطبيق</a>
    </div>
    <script>
      (function () {
        var msg = { type: '${type}', message: ${safeMsg}, provider: ${safeProvider} };
        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(msg, window.location.origin);
          } catch (e) {}
          setTimeout(function () { window.close(); }, 300);
        } else {
          setTimeout(function () { window.location.href = ${JSON.stringify(fallbackUrl)}; }, 800);
        }
      })();
    </script>
  </body>
</html>`);
  };

  const redirectBase = pending?.redirectBase || getAppUrl(req);
  const secure = isHttpsOrigin(redirectBase);
  const cookies = parseCookies(req.headers.cookie);
  const nonceCookie = cookies[OAUTH_NONCE_COOKIE_NAME] || '';
  res.clearCookie(OAUTH_NONCE_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/auth/callback',
  });

  if (state) oauthStates.delete(state);

  if (oauthError) {
    const cleanErr = oauthError.slice(0, 80);
    if (pending) {
      logOAuthFailure(pending.provider, 'authorize_callback', 400, { error: cleanErr });
    }
    sendResponse(
      false,
      cleanErr,
      400,
      isAndroid ? `rimazumi://oauth-callback?error=${encodeURIComponent(cleanErr)}` : undefined
    );
    return;
  }
  if (!state || !code) {
    sendResponse(
      false,
      'missing_code_or_state',
      400,
      isAndroid ? 'rimazumi://oauth-callback?error=missing_code_or_state' : undefined
    );
    return;
  }

  if (!pending || pending.expiresAt < Date.now()) {
    sendResponse(
      false,
      'session_expired',
      400,
      isAndroid ? 'rimazumi://oauth-callback?error=session_expired' : undefined
    );
    return;
  }

  if (!isAndroid) {
    if (!nonceCookie || !timingSafeHexEqual(sha256Hex(nonceCookie), pending.nonceHash)) {
      sendResponse(false, 'invalid_csrf', 403);
      return;
    }
  }

  const cfg = getOAuthConfig(pending.provider);
  const redirectUri = `${redirectBase}/auth/callback`;
  if (!cfg.clientId || !cfg.clientSecret) {
    sendResponse(
      false,
      'provider_not_configured',
      400,
      isAndroid ? 'rimazumi://oauth-callback?error=provider_not_configured' : undefined
    );
    return;
  }

  try {
    let user: StoredUser;
    if (pending.provider === 'google') {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          code,
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
          code_verifier: pending.codeVerifier || '',
        }),
        signal: AbortSignal.timeout(12000),
      });
      const tokenJson = await safeJson<{ access_token?: string; error?: string }>(tokenRes);
      if (!tokenRes.ok || !tokenJson?.access_token) {
        logOAuthFailure('google', 'token_exchange', tokenRes.status, tokenJson);
        sendResponse(
          false,
          'token_exchange_failed',
          400,
          isAndroid ? 'rimazumi://oauth-callback?error=token_exchange_failed' : undefined
        );
        return;
      }
      const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(12000),
      });
      const profile = await safeJson<{
        sub?: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
        picture?: string;
        error?: string;
      }>(profileRes);
      if (!profileRes.ok || !profile?.sub) {
        logOAuthFailure('google', 'profile_lookup', profileRes.status, profile);
        sendResponse(
          false,
          'profile_failed',
          400,
          isAndroid ? 'rimazumi://oauth-callback?error=profile_failed' : undefined
        );
        return;
      }
      user = findOrCreateOAuthUser({
        provider: 'google',
        subject: profile.sub,
        email: profile.email || '',
        displayName: profile.name || 'Google Player',
        avatarUrl: profile.picture || '',
        emailVerified: Boolean(profile.email && profile.email_verified !== false),
      });
    } else if (pending.provider === 'facebook') {
      const params = new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: redirectUri,
        code,
      });
      const tokenRes = await fetch(`https://graph.facebook.com/v21.0/oauth/access_token?${params.toString()}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      });
      const tokenJson = await safeJson<{ access_token?: string; error?: unknown }>(tokenRes);
      if (!tokenRes.ok || !tokenJson?.access_token) {
        logOAuthFailure('facebook', 'token_exchange', tokenRes.status, tokenJson);
        sendResponse(
          false,
          'token_exchange_failed',
          400,
          isAndroid ? 'rimazumi://oauth-callback?error=token_exchange_failed' : undefined
        );
        return;
      }
      const profileParams = new URLSearchParams({
        fields: 'id,name,email,picture.type(large)',
      });
      const profileRes = await fetch(`https://graph.facebook.com/v21.0/me?${profileParams.toString()}`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${tokenJson.access_token}`,
        },
        signal: AbortSignal.timeout(12000),
      });
      const profile = await safeJson<{
        id?: string;
        name?: string;
        email?: string;
        picture?: { data?: { url?: string } };
        error?: unknown;
      }>(profileRes);
      if (!profileRes.ok || !profile?.id) {
        logOAuthFailure('facebook', 'profile_lookup', profileRes.status, profile);
        sendResponse(
          false,
          'profile_failed',
          400,
          isAndroid ? 'rimazumi://oauth-callback?error=profile_failed' : undefined
        );
        return;
      }
      user = findOrCreateOAuthUser({
        provider: 'facebook',
        subject: profile.id,
        email: profile.email || '',
        displayName: profile.name || 'Facebook Player',
        avatarUrl: profile.picture?.data?.url || '',
        emailVerified: Boolean(profile.email),
      });
    } else {
      const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
      const tokenRes = await fetch('https://api.x.com/2/oauth2/token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${basic}`,
        },
        body: new URLSearchParams({
          code,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri,
          code_verifier: pending.codeVerifier || '',
        }),
        signal: AbortSignal.timeout(12000),
      });
      const tokenJson = await safeJson<{ access_token?: string; error?: string }>(tokenRes);
      if (!tokenRes.ok || !tokenJson?.access_token) {
        logOAuthFailure('x', 'token_exchange', tokenRes.status, tokenJson);
        sendResponse(
          false,
          'token_exchange_failed',
          400,
          isAndroid ? 'rimazumi://oauth-callback?error=token_exchange_failed' : undefined
        );
        return;
      }
      const profileRes = await fetch('https://api.x.com/2/users/me?user.fields=profile_image_url,name,username', {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${tokenJson.access_token}`,
        },
        signal: AbortSignal.timeout(12000),
      });
      const profileBody = await safeJson<{
        data?: { id: string; name?: string; username?: string; profile_image_url?: string };
        title?: string;
      }>(profileRes);
      if (!profileRes.ok || !profileBody?.data?.id) {
        logOAuthFailure('x', 'profile_lookup', profileRes.status, profileBody);
        sendResponse(
          false,
          'profile_failed',
          400,
          isAndroid ? 'rimazumi://oauth-callback?error=profile_failed' : undefined
        );
        return;
      }
      const xAvatar = profileBody.data.profile_image_url
        ? profileBody.data.profile_image_url.replace('_normal.', '_400x400.')
        : '';
      user = findOrCreateOAuthUser({
        provider: 'x',
        subject: profileBody.data.id,
        email: '',
        displayName: profileBody.data.name || profileBody.data.username || 'X Player',
        avatarUrl: xAvatar,
        emailVerified: false,
      });
    }

    if (user.banned) {
      sendResponse(
        false,
        'account_suspended',
        403,
        isAndroid ? 'rimazumi://oauth-callback?error=account_suspended' : undefined
      );
      return;
    }

    if (isAndroid) {
      const handoffCode = createAndroidHandoffCode(user.id, pending.provider);
      sendResponse(
        true,
        'OK',
        200,
        `rimazumi://oauth-callback?code=${encodeURIComponent(handoffCode)}&provider=${encodeURIComponent(pending.provider)}`
      );
      return;
    }

    const sessionToken = createSession(user.id, req);
    setSessionCookie(res, sessionToken, req);
    sendResponse(true, 'OK', 200);
  } catch (err) {
    console.error('OAuth callback error:', err);
    sendResponse(
      false,
      'unexpected_error',
      500,
      isAndroid ? 'rimazumi://oauth-callback?error=unexpected_error' : undefined
    );
  }
}
