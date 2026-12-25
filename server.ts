import 'dotenv/config';
import crypto from 'crypto';
import http from 'http';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  getDb,
  saveDb,
  hashPassword,
  verifyPassword,
  createId,
  slugifyGameId,
  sanitizeUsername,
  createBackup,
  logActivity,
  UPLOADS_DIR,
  type StoredUser,
  type StoredGame,
  type StoredPost,
} from './server/db';
import {
  requireAuth,
  optionalAuth,
  createSession,
  deleteSession,
  setSessionCookie,
  clearSessionCookie,
  getAppUrl,
  buildOAuthAuthUrl,
  getOAuthProvidersStatus,
  handleOAuthCallback,
  verifyCsrfForCookieMutation,
  type AuthedRequest,
  type OAuthProvider,
  type OAuthPlatform,
} from './server/auth';
import { attachWebSocketServer } from './server/ws';
import {
  isSafeImageUrl,
  buildPublicUser,
  buildCurrentUser,
  buildGameDto,
  buildPostDto,
  createNotification,
  notifyMentions,
  extractHashtagsFromText,
  getBlockedUserIds,
  getHiddenPostIds,
  createRateLimiter,
} from './server/helpers';
import {
  isEmailProviderConfigured,
  sendVerificationEmail,
  sendExistingAccountNotice,
} from './server/email';
import { registerSocialRoutes } from './server/socialRoutes';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '30mb' }));

// Strict CORS allowlist so the embedded Android APK (appassets.androidplatform.net) can call the HTTPS API
const ANDROID_EMBEDDED_ORIGIN = 'https://appassets.androidplatform.net';
app.use('/api', (req: Request, res: Response, next) => {
  const origin = req.headers.origin;
  if (origin) {
    let allowedOrigin = '';
    try {
      allowedOrigin = new URL(getAppUrl(req)).origin;
    } catch {
      allowedOrigin = '';
    }
    if (origin === ANDROID_EMBEDDED_ORIGIN || (allowedOrigin && origin === allowedOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      res.setHeader('Vary', 'Origin');
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Initialize DB immediately
getDb();

// Rate limiters
const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30, keyPrefix: 'auth' });
const otpRequestLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 8, keyPrefix: 'otp_req' });
const otpVerifyLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 15, keyPrefix: 'otp_ver' });
const commentLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 25, keyPrefix: 'comment' });

const ALLOWED_IMAGE_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function detectImageTypeFromBuffer(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  const gifSig = buf.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') return 'image/gif';
  return null;
}

// Serve uploaded images safely with path confinement
app.get('/uploads/:filename', (req: Request, res: Response) => {
  const filename = path.basename(req.params.filename || '');
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif)$/.test(filename)) {
    res.status(400).end();
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
});

// Upload image endpoint (authenticated, up to 20 MB)
app.post('/api/uploads', requireAuth, (req: AuthedRequest, res: Response) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Invalid image format. Allowed: JPEG, PNG, WEBP, GIF.' });
    return;
  }
  const declaredMime = match[1];
  const base64Body = match[2];
  const buf = Buffer.from(base64Body, 'base64');
  if (buf.length === 0 || buf.length > 20 * 1024 * 1024) {
    res.status(400).json({ error: 'Image size must be between 1 byte and 20 MB.' });
    return;
  }
  const detectedMime = detectImageTypeFromBuffer(buf);
  if (!detectedMime || !ALLOWED_IMAGE_EXT[detectedMime] || detectedMime !== declaredMime) {
    res.status(400).json({ error: 'Uploaded file does not match a valid image header.' });
    return;
  }
  const ext = ALLOWED_IMAGE_EXT[detectedMime];
  const filename = `${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload path.' });
    return;
  }
  fs.writeFileSync(targetPath, buf);
  res.status(201).json({ url: `/uploads/${filename}` });
});

// --- Auth & OAuth ---
app.get('/api/auth/providers', (req: Request, res: Response) => {
  res.json({
    ...getOAuthProvidersStatus(req),
    emailVerification: isEmailProviderConfigured(),
  });
});

app.get('/api/auth/oauth/:provider/url', (req: Request, res: Response) => {
  const provider = req.params.provider as OAuthProvider;
  if (provider !== 'google' && provider !== 'facebook' && provider !== 'x') {
    res.status(400).json({ error: 'Unsupported OAuth provider' });
    return;
  }
  const platform: OAuthPlatform = req.query.platform === 'android' ? 'android' : 'web';
  const result = buildOAuthAuthUrl(provider, req, res, platform);
  if (result.error === 'PROVIDER_NOT_CONFIGURED') {
    const status = getOAuthProvidersStatus(req);
    res.status(501).json({
      error: 'PROVIDER_NOT_CONFIGURED',
      provider,
      callbackUrl: status.callbackUrl,
      androidCallbackUrl: status.androidCallbackUrl,
    });
    return;
  }
  res.json({ url: result.url });
});

app.get(['/auth/callback', '/auth/callback/'], (req: Request, res: Response) => {
  void handleOAuthCallback(req, res);
});

app.get('/api/auth/me', optionalAuth, (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    res.json({ user: null });
    return;
  }
  res.json({ user: buildCurrentUser(req.user) });
});

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

// Step 1: Request 6-digit email verification OTP (does NOT create user yet)
app.post('/api/auth/register/request-code', otpRequestLimiter, async (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
  const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }
  if (displayName.length < 2 || displayName.length > 48) {
    res.status(400).json({ error: 'Display name must be between 2 and 48 characters.' });
    return;
  }

  if (!isEmailProviderConfigured()) {
    res.status(501).json({
      error: 'EMAIL_PROVIDER_NOT_CONFIGURED',
      message: 'Email verification delivery is not configured on the server. Set RESEND_API_KEY and EMAIL_FROM in Secrets.',
    });
    return;
  }

  const db = getDb();
  const now = Date.now();
  // Prune stale pending signups older than 1 hour
  db.pendingSignups = db.pendingSignups.filter((p) => !p.usedAt && p.expiresAt + 50 * 60 * 1000 > now);

  const existingPending = db.pendingSignups.find((p) => p.email === email && !p.usedAt);
  if (existingPending && existingPending.resendAvailableAt > now) {
    const retryAfterSeconds = Math.ceil((existingPending.resendAvailableAt - now) / 1000);
    res.status(429).json({
      error: 'RESEND_COOLDOWN',
      retryAfterSeconds,
      message: `Please wait ${retryAfterSeconds}s before requesting another code.`,
    });
    return;
  }

  // Anti-enumeration: never reveal whether this email already has an account
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    void sendExistingAccountNotice({ to: email });
    res.json({
      ok: true,
      verificationRequired: true,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      resendCooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
    });
    return;
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  const sendResult = await sendVerificationEmail({
    to: email,
    code,
    displayName,
    expiresMinutes: 10,
  });
  if (!sendResult.ok) {
    const codeStatus = sendResult.error === 'EMAIL_PROVIDER_NOT_CONFIGURED' ? 501 : 500;
    res.status(codeStatus).json({
      error: sendResult.error,
      message:
        sendResult.error === 'EMAIL_PROVIDER_NOT_CONFIGURED'
          ? 'Email verification delivery is not configured on the server.'
          : 'Failed to send verification email. Please verify your email address and try again.',
    });
    return;
  }

  const cleanedUsername = sanitizeUsername(rawUsername || email.split('@')[0] || 'player');
  db.pendingSignups = db.pendingSignups.filter((p) => p.email !== email);
  db.pendingSignups.push({
    id: createId('pnd'),
    email,
    displayName,
    username: cleanedUsername,
    passwordHash: hashPassword(password),
    codeHash: hashPassword(code),
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
    resendAvailableAt: now + OTP_COOLDOWN_MS,
    createdAt: new Date(now).toISOString(),
  });
  saveDb(db);

  res.json({
    ok: true,
    verificationRequired: true,
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    resendCooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
  });
});

// Step 2: Resend a fresh 6-digit OTP (enforces cooldown & anti-enumeration)
app.post('/api/auth/register/resend-code', otpRequestLimiter, async (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (!isEmailProviderConfigured()) {
    res.status(501).json({
      error: 'EMAIL_PROVIDER_NOT_CONFIGURED',
      message: 'Email verification delivery is not configured on the server.',
    });
    return;
  }

  const db = getDb();
  const now = Date.now();
  const pending = db.pendingSignups.find((p) => p.email === email && !p.usedAt);
  if (!pending || db.users.some((u) => u.email.toLowerCase() === email)) {
    res.json({
      ok: true,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      resendCooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
    });
    return;
  }

  if (pending.resendAvailableAt > now) {
    const retryAfterSeconds = Math.ceil((pending.resendAvailableAt - now) / 1000);
    res.status(429).json({
      error: 'RESEND_COOLDOWN',
      retryAfterSeconds,
      message: `Please wait ${retryAfterSeconds}s before resending.`,
    });
    return;
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  const sendResult = await sendVerificationEmail({
    to: email,
    code,
    displayName: pending.displayName,
    expiresMinutes: 10,
  });
  if (!sendResult.ok) {
    res.status(500).json({
      error: sendResult.error,
      message: 'Failed to resend verification email. Please try again shortly.',
    });
    return;
  }

  pending.codeHash = hashPassword(code);
  pending.expiresAt = now + OTP_TTL_MS;
  pending.attempts = 0;
  pending.resendAvailableAt = now + OTP_COOLDOWN_MS;
  saveDb(db);

  res.json({
    ok: true,
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    resendCooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
  });
});

// Step 3: Verify 6-digit OTP and ONLY THEN create & sign in the account
app.post('/api/auth/register/verify-code', otpVerifyLimiter, (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().replace(/\s+/g, '') : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) {
    res.status(400).json({
      error: 'INVALID_VERIFICATION_CODE',
      message: 'Please enter a valid 6-digit verification code.',
    });
    return;
  }

  const db = getDb();
  const now = Date.now();
  const pending = db.pendingSignups.find((p) => p.email === email && !p.usedAt);
  if (!pending) {
    res.status(400).json({
      error: 'INVALID_VERIFICATION_CODE',
      message: 'Invalid or expired verification code.',
    });
    return;
  }

  if (pending.expiresAt < now) {
    pending.usedAt = new Date(now).toISOString();
    pending.codeHash = '';
    pending.passwordHash = '';
    saveDb(db);
    res.status(400).json({
      error: 'VERIFICATION_CODE_EXPIRED',
      message: 'This verification code has expired. Please request a new one.',
    });
    return;
  }

  if (pending.attempts >= pending.maxAttempts) {
    pending.usedAt = new Date(now).toISOString();
    pending.codeHash = '';
    pending.passwordHash = '';
    saveDb(db);
    res.status(429).json({
      error: 'TOO_MANY_ATTEMPTS',
      message: 'Too many invalid attempts. Please request a new verification code.',
    });
    return;
  }

  if (!verifyPassword(code, pending.codeHash)) {
    pending.attempts += 1;
    const attemptsLeft = Math.max(0, pending.maxAttempts - pending.attempts);
    if (attemptsLeft === 0) {
      pending.usedAt = new Date(now).toISOString();
      pending.codeHash = '';
      pending.passwordHash = '';
    }
    saveDb(db);
    res.status(attemptsLeft === 0 ? 429 : 400).json({
      error: attemptsLeft === 0 ? 'TOO_MANY_ATTEMPTS' : 'INVALID_VERIFICATION_CODE',
      attemptsLeft,
      message:
        attemptsLeft === 0
          ? 'Too many invalid attempts. Please request a new verification code.'
          : 'Incorrect verification code.',
    });
    return;
  }

  // Single-use consumption: grab credentials then wipe pending record immediately
  const passwordHash = pending.passwordHash;
  const displayName = pending.displayName;
  const baseUsername = pending.username;
  pending.usedAt = new Date(now).toISOString();
  pending.codeHash = '';
  pending.passwordHash = '';

  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    saveDb(db);
    res.status(400).json({
      error: 'REGISTRATION_UNAVAILABLE',
      message: 'Unable to complete registration. Please sign in or recover your password.',
    });
    return;
  }

  let candidate = baseUsername;
  let suffix = 1;
  while (db.users.some((u) => u.username.toLowerCase() === candidate.toLowerCase())) {
    candidate = `${baseUsername.slice(0, 18)}${suffix++}`;
  }

  const nowIso = new Date(now).toISOString();
  const user: StoredUser = {
    id: createId('usr'),
    email,
    passwordHash,
    provider: 'email',
    displayName,
    username: candidate,
    bio: '',
    avatarUrl: '',
    role: 'user',
    verified: false,
    emailVerified: true,
    emailVerifiedAt: nowIso,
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
  logActivity({ actorId: user.id, action: 'user_registered', meta: user.username });
  logActivity({ actorId: user.id, action: 'email_verified', targetType: 'user', targetId: user.id });
  saveDb(db);

  const token = createSession(user.id, req);
  setSessionCookie(res, token, req);
  res.status(201).json({ user: buildCurrentUser(user), token });
});

// Block direct unverified registration so API callers cannot bypass email verification
app.post('/api/auth/register', authLimiter, (_req: Request, res: Response) => {
  res.status(403).json({
    error: 'EMAIL_VERIFICATION_REQUIRED',
    message: 'Email verification is required before creating an account.',
  });
});

app.post('/api/auth/login', authLimiter, (req: Request, res: Response) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (user.banned) {
    res.status(403).json({ error: user.banReason ? `Account suspended: ${user.banReason}` : 'Account suspended.' });
    return;
  }
  const token = createSession(user.id, req);
  setSessionCookie(res, token, req);
  res.json({ user: buildCurrentUser(user), token });
});

app.post('/api/auth/logout', optionalAuth, (req: AuthedRequest, res: Response) => {
  if (req.authFromCookie && !verifyCsrfForCookieMutation(req, res)) return;
  deleteSession(req.authToken);
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

// Register social, DM, search, hashtag, collection, verification, session, recovery & admin routes
registerSocialRoutes(app);

// --- Profile & Settings ---
app.patch('/api/users/me', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user!.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  if (typeof req.body?.displayName === 'string') {
    const trimmed = req.body.displayName.trim();
    if (trimmed.length < 2 || trimmed.length > 48) {
      res.status(400).json({ error: 'Display name must be between 2 and 48 characters.' });
      return;
    }
    user.displayName = trimmed;
  }

  if (typeof req.body?.username === 'string') {
    const clean = sanitizeUsername(req.body.username);
    const taken = db.users.some((u) => u.id !== user.id && u.username.toLowerCase() === clean.toLowerCase());
    if (taken) {
      res.status(409).json({ error: 'Username is already taken.' });
      return;
    }
    user.username = clean;
  }

  if (typeof req.body?.bio === 'string') {
    user.bio = req.body.bio.trim().slice(0, 240);
  }

  if (typeof req.body?.avatarUrl === 'string') {
    if (!isSafeImageUrl(req.body.avatarUrl)) {
      res.status(400).json({ error: 'Invalid avatar URL.' });
      return;
    }
    user.avatarUrl = req.body.avatarUrl.trim();
  }

  if (req.body?.settings && typeof req.body.settings === 'object') {
    const s = req.body.settings;
    const allowedLanguages = new Set(['ar', 'en', 'ja', 'fr', 'es', 'de', 'pt', 'ko', 'zh', 'tr', 'ru', 'hi']);
    if (typeof s.language === 'string' && allowedLanguages.has(s.language)) {
      user.settings.language = s.language as StoredUser['settings']['language'];
    }
    if (s.theme === 'light' || s.theme === 'dark' || s.theme === 'system') {
      user.settings.theme = s.theme;
    }
    if (s.glassIntensity === 'subtle' || s.glassIntensity === 'standard' || s.glassIntensity === 'rich') {
      user.settings.glassIntensity = s.glassIntensity;
    }
    if (s.fontStyle === 'default' || s.fontStyle === 'royal' || s.fontStyle === 'mystic' || s.fontStyle === 'dreamy') {
      user.settings.fontStyle = s.fontStyle;
    }
    if (s.notifications && typeof s.notifications === 'object') {
      if (typeof s.notifications.likes === 'boolean') user.settings.notifications.likes = s.notifications.likes;
      if (typeof s.notifications.comments === 'boolean') user.settings.notifications.comments = s.notifications.comments;
      if (typeof s.notifications.follows === 'boolean') user.settings.notifications.follows = s.notifications.follows;
      if (typeof s.notifications.messages === 'boolean') user.settings.notifications.messages = s.notifications.messages;
      if (typeof s.notifications.mentions === 'boolean') user.settings.notifications.mentions = s.notifications.mentions;
      if (typeof s.notifications.replies === 'boolean') user.settings.notifications.replies = s.notifications.replies;
    }
    if (s.privacy && typeof s.privacy === 'object') {
      if (typeof s.privacy.privateSaves === 'boolean') user.settings.privacy.privateSaves = s.privacy.privateSaves;
      if (typeof s.privacy.showActivity === 'boolean') user.settings.privacy.showActivity = s.privacy.showActivity;
      if (
        s.privacy.allowMessages === 'everyone' ||
        s.privacy.allowMessages === 'following' ||
        s.privacy.allowMessages === 'none'
      ) {
        user.settings.privacy.allowMessages = s.privacy.allowMessages;
      }
    }
  }

  saveDb(db);
  res.json({ user: buildCurrentUser(user) });
});

app.post('/api/users/me/password', requireAuth, (req: AuthedRequest, res: Response) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user!.id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  if (user.passwordHash && !verifyPassword(currentPassword, user.passwordHash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  user.passwordHash = hashPassword(newPassword);
  logActivity({ actorId: user.id, action: 'password_changed' });
  saveDb(db);
  res.json({ ok: true });
});

app.delete('/api/users/me', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const userId = req.user!.id;
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const ownedPostIds = new Set(db.posts.filter((p) => p.authorId === userId).map((p) => p.id));

  db.posts = db.posts.filter((p) => p.authorId !== userId);
  db.comments = db.comments.filter((c) => c.authorId !== userId && !ownedPostIds.has(c.postId));
  db.likes = db.likes.filter((l) => l.userId !== userId && !ownedPostIds.has(l.postId));
  db.saves = db.saves.filter((s) => s.userId !== userId && !ownedPostIds.has(s.postId));
  db.follows = db.follows.filter((f) => f.followerId !== userId && f.followingId !== userId);
  db.notifications = db.notifications.filter((n) => n.recipientId !== userId && n.actorId !== userId);
  db.conversations = db.conversations.filter((c) => !c.participantIds.includes(userId));
  db.messages = db.messages.filter((m) => m.senderId !== userId && m.recipientId !== userId);
  db.blocks = db.blocks.filter((b) => b.blockerId !== userId && b.blockedId !== userId);
  db.hiddenPosts = db.hiddenPosts.filter((h) => h.userId !== userId && !ownedPostIds.has(h.postId));
  db.collections = db.collections.filter((c) => c.ownerId !== userId);
  db.verificationRequests = db.verificationRequests.filter((v) => v.userId !== userId);
  db.sessions = db.sessions.filter((s) => s.userId !== userId);
  db.users = db.users.filter((u) => u.id !== userId);
  saveDb(db);

  clearSessionCookie(res, req);
  res.json({ ok: true });
});

app.get('/api/users/suggested', optionalAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const viewerId = req.user?.id;
  const blocked = getBlockedUserIds(viewerId);
  const users = db.users
    .filter((u) => u.id !== viewerId && !u.banned && !blocked.has(u.id))
    .map((u) => buildPublicUser(u, viewerId))
    .sort((a, b) => b.followersCount * 2 + b.postsCount - (a.followersCount * 2 + a.postsCount))
    .slice(0, 20);
  res.json({ users });
});

app.get('/api/users/:id', optionalAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const target = db.users.find((u) => u.id === req.params.id || u.username === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const viewerId = req.user?.id;
  const hidden = getHiddenPostIds(viewerId);
  const posts = db.posts
    .filter((p) => p.authorId === target.id && !hidden.has(p.id))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((p) => buildPostDto(p, viewerId))
    .filter(Boolean);

  let savedPosts: ReturnType<typeof buildPostDto>[] = [];
  if (viewerId === target.id || !target.settings.privacy.privateSaves) {
    const savedIds = db.saves
      .filter((s) => s.userId === target.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((s) => s.postId);
    savedPosts = savedIds
      .map((id) => db.posts.find((p) => p.id === id))
      .filter((p): p is StoredPost => Boolean(p))
      .map((p) => buildPostDto(p, viewerId))
      .filter(Boolean);
  }

  let likedPosts: ReturnType<typeof buildPostDto>[] = [];
  if (viewerId === target.id || !target.settings.privacy.privateSaves) {
    const likedIds = db.likes
      .filter((l) => l.userId === target.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((l) => l.postId);
    likedPosts = likedIds
      .map((id) => db.posts.find((p) => p.id === id))
      .filter((p): p is StoredPost => Boolean(p))
      .map((p) => buildPostDto(p, viewerId))
      .filter(Boolean);
  }

  const collections = db.collections
    .filter((c) => c.ownerId === target.id && (viewerId === target.id || !c.isPrivate))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map((c) => {
      const previewImages = c.postIds
        .map((pid) => db.posts.find((p) => p.id === pid)?.imageUrl)
        .filter((x): x is string => Boolean(x))
        .slice(0, 4);
      return {
        ...c,
        postsCount: c.postIds.filter((pid) => db.posts.some((p) => p.id === pid)).length,
        previewImages,
      };
    });

  res.json({
    profile: buildPublicUser(target, viewerId),
    posts,
    savedPosts,
    likedPosts,
    collections,
  });
});

app.post('/api/users/:id/follow', requireAuth, (req: AuthedRequest, res: Response) => {
  const targetId = req.params.id;
  const actorId = req.user!.id;
  if (targetId === actorId) {
    res.status(400).json({ error: 'You cannot follow yourself.' });
    return;
  }
  const db = getDb();
  const target = db.users.find((u) => u.id === targetId && !u.banned);
  if (!target) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const existingIdx = db.follows.findIndex((f) => f.followerId === actorId && f.followingId === targetId);
  let following = false;
  if (existingIdx >= 0) {
    db.follows.splice(existingIdx, 1);
  } else {
    db.follows.push({ followerId: actorId, followingId: targetId, createdAt: new Date().toISOString() });
    following = true;
    createNotification({ recipientId: targetId, actorId, type: 'follow' });
  }
  saveDb(db);
  res.json({
    following,
    followersCount: db.follows.filter((f) => f.followingId === targetId).length,
  });
});

// --- Games ---
app.get('/api/games', (_req: Request, res: Response) => {
  const db = getDb();
  const games = db.games.map(buildGameDto).sort((a, b) => b.postsCount - a.postsCount);
  res.json({ games });
});

app.get('/api/games/:id', (req: Request, res: Response) => {
  const db = getDb();
  const game = db.games.find((g) => g.id === req.params.id || g.slug === req.params.id);
  if (!game) {
    res.status(404).json({ error: 'Game not found' });
    return;
  }
  res.json({ game: buildGameDto(game) });
});

app.post('/api/games', requireAuth, (req: AuthedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 48) : '';
  const nameAr = typeof req.body?.nameAr === 'string' ? req.body.nameAr.trim().slice(0, 48) : name;
  const genre = typeof req.body?.genre === 'string' ? req.body.genre.trim().slice(0, 32) : 'Gaming';
  const genreAr = typeof req.body?.genreAr === 'string' ? req.body.genreAr.trim().slice(0, 32) : genre;
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 200) : '';
  const descriptionAr =
    typeof req.body?.descriptionAr === 'string' ? req.body.descriptionAr.trim().slice(0, 200) : description;
  const coverUrl = typeof req.body?.coverUrl === 'string' ? req.body.coverUrl.trim() : '';
  const accentFrom =
    typeof req.body?.accentFrom === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.accentFrom)
      ? req.body.accentFrom
      : '#7CC6FE';
  const accentTo =
    typeof req.body?.accentTo === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.accentTo)
      ? req.body.accentTo
      : '#F6B8CC';

  if (name.length < 2) {
    res.status(400).json({ error: 'Game name must be at least 2 characters.' });
    return;
  }
  if (!isSafeImageUrl(coverUrl)) {
    res.status(400).json({ error: 'Invalid cover URL.' });
    return;
  }

  const db = getDb();
  const slug = slugifyGameId(name);
  if (db.games.some((g) => g.slug === slug || g.name.toLowerCase() === name.toLowerCase())) {
    res.status(409).json({ error: 'A game section with this name already exists.' });
    return;
  }

  const game: StoredGame = {
    id: slug,
    slug,
    name,
    nameAr: nameAr || name,
    genre,
    genreAr: genreAr || genre,
    description: description || `Dedicated screenshots and moments for ${name}.`,
    descriptionAr: descriptionAr || `قسم مستقل للقطات وصور لعبة ${nameAr || name}.`,
    coverUrl,
    accentFrom,
    accentTo,
    createdBy: req.user!.id,
    createdAt: new Date().toISOString(),
  };

  db.games.push(game);
  saveDb(db);
  res.status(201).json({ game: buildGameDto(game) });
});

// --- Posts ---
app.get('/api/posts', optionalAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const viewerId = req.user?.id;
  const blocked = getBlockedUserIds(viewerId);
  const hidden = getHiddenPostIds(viewerId);
  const gameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
  const tag = typeof req.query.tag === 'string' ? req.query.tag.replace(/^#+/, '').trim().toLowerCase() : '';
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const sort = req.query.sort === 'trending' ? 'trending' : 'latest';
  const authorId = typeof req.query.authorId === 'string' ? req.query.authorId.trim() : '';
  const feed = typeof req.query.feed === 'string' ? req.query.feed.trim() : 'forYou';

  let list = db.posts.filter((p) => !blocked.has(p.authorId) && !hidden.has(p.id));
  if (feed === 'following') {
    if (!viewerId) {
      res.json({ posts: [] });
      return;
    }
    const followingIds = new Set(db.follows.filter((f) => f.followerId === viewerId).map((f) => f.followingId));
    list = list.filter((p) => followingIds.has(p.authorId));
  }
  if (gameId && gameId !== 'all') {
    list = list.filter((p) => p.gameId === gameId);
  }
  if (tag) {
    list = list.filter((p) => p.hashtags.some((h) => h.replace(/^#+/, '').toLowerCase() === tag));
  }
  if (authorId) {
    list = list.filter((p) => p.authorId === authorId);
  }
  if (search) {
    list = list.filter((p) => {
      const game = db.games.find((g) => g.id === p.gameId);
      const author = db.users.find((u) => u.id === p.authorId);
      const haystack = [
        p.title,
        p.description,
        p.hashtags.join(' '),
        game?.name || '',
        game?.nameAr || '',
        author?.displayName || '',
        author?.username || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(search);
    });
  }

  const enriched = list.map((p) => buildPostDto(p, viewerId)).filter((p): p is NonNullable<typeof p> => Boolean(p));

  if (sort === 'trending') {
    enriched.sort((a, b) => {
      const scoreA = a.likesCount * 4 + a.savesCount * 5 + a.commentsCount * 3 + a.viewsCount * 0.02;
      const scoreB = b.likesCount * 4 + b.savesCount * 5 + b.commentsCount * 3 + b.viewsCount * 0.02;
      return scoreB - scoreA;
    });
  } else {
    enriched.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  res.json({ posts: enriched });
});

app.get('/api/posts/:id', optionalAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  post.viewsCount += 1;
  saveDb(db);
  const viewerId = req.user?.id;
  const blocked = getBlockedUserIds(viewerId);
  const comments = db.comments
    .filter((c) => c.postId === post.id && !blocked.has(c.authorId))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .map((c) => {
      const author = db.users.find((u) => u.id === c.authorId);
      if (!author || author.banned) return null;
      return {
        ...c,
        author: buildPublicUser(author, viewerId),
      };
    })
    .filter(Boolean);

  res.json({
    post: buildPostDto(post, viewerId),
    comments,
  });
});

app.post('/api/posts', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const gameId = typeof req.body?.gameId === 'string' ? req.body.gameId.trim() : '';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 600) : '';
  const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
  const rawRatio = Number(req.body?.aspectRatio);
  const aspectRatio = Number.isFinite(rawRatio) ? Math.max(0.55, Math.min(1.85, rawRatio)) : 1.2;
  const rawTags: unknown[] = Array.isArray(req.body?.hashtags) ? req.body.hashtags : [];
  const mergedTags = new Set<string>();
  for (const t of rawTags) {
    if (typeof t === 'string') {
      const clean = t.replace(/^#+/, '').trim().slice(0, 28);
      if (clean) mergedTags.add(clean);
    }
  }
  for (const t of extractHashtagsFromText(`${title} ${description}`)) {
    mergedTags.add(t);
  }
  const hashtags = Array.from(mergedTags).slice(0, 12);

  if (!db.games.some((g) => g.id === gameId)) {
    res.status(400).json({ error: 'Please select a valid game section.' });
    return;
  }
  if (title.length < 2) {
    res.status(400).json({ error: 'Title must be at least 2 characters.' });
    return;
  }
  if (!imageUrl || !isSafeImageUrl(imageUrl)) {
    res.status(400).json({ error: 'Please upload a valid screenshot image.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const post: StoredPost = {
    id: createId('post'),
    authorId: req.user!.id,
    gameId,
    title,
    description,
    imageUrl,
    aspectRatio,
    hashtags,
    viewsCount: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.posts.unshift(post);
  notifyMentions({ text: `${title} ${description}`, actorId: req.user!.id, postId: post.id });
  saveDb(db);

  res.status(201).json({ post: buildPostDto(post, req.user!.id) });
});

app.patch('/api/posts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  if (post.authorId !== req.user!.id) {
    res.status(403).json({ error: 'Only the author can edit this post.' });
    return;
  }

  if (typeof req.body?.title === 'string') {
    const t = req.body.title.trim().slice(0, 100);
    if (t.length < 2) {
      res.status(400).json({ error: 'Title must be at least 2 characters.' });
      return;
    }
    post.title = t;
  }
  if (typeof req.body?.description === 'string') {
    post.description = req.body.description.trim().slice(0, 600);
  }
  if (typeof req.body?.gameId === 'string') {
    const gId = req.body.gameId.trim();
    if (!db.games.some((g) => g.id === gId)) {
      res.status(400).json({ error: 'Selected game section does not exist.' });
      return;
    }
    post.gameId = gId;
  }
  if (Array.isArray(req.body?.hashtags)) {
    const incomingTags: unknown[] = req.body.hashtags;
    post.hashtags = incomingTags
      .filter((t): t is string => typeof t === 'string')
      .map((t: string) => t.replace(/^#+/, '').trim().slice(0, 28))
      .filter(Boolean)
      .slice(0, 12);
  }
  post.updatedAt = new Date().toISOString();
  saveDb(db);
  res.json({ post: buildPostDto(post, req.user!.id) });
});

app.delete('/api/posts/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const idx = db.posts.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  const post = db.posts[idx];
  const isStaff = req.user!.role === 'admin' || req.user!.role === 'moderator';
  if (post.authorId !== req.user!.id && !isStaff) {
    res.status(403).json({ error: 'Only the author can delete this post.' });
    return;
  }
  db.posts.splice(idx, 1);
  db.comments = db.comments.filter((c) => c.postId !== post.id);
  db.likes = db.likes.filter((l) => l.postId !== post.id);
  db.saves = db.saves.filter((s) => s.postId !== post.id);
  db.notifications = db.notifications.filter((n) => n.postId !== post.id);
  db.hiddenPosts = db.hiddenPosts.filter((h) => h.postId !== post.id);
  for (const col of db.collections) {
    col.postIds = col.postIds.filter((pid) => pid !== post.id);
  }
  saveDb(db);
  res.json({ ok: true });
});

// Likes & Saves
app.post('/api/posts/:id/like', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  const userId = req.user!.id;
  const idx = db.likes.findIndex((l) => l.postId === post.id && l.userId === userId);
  let liked = false;
  if (idx >= 0) {
    db.likes.splice(idx, 1);
  } else {
    db.likes.push({ userId, postId: post.id, createdAt: new Date().toISOString() });
    liked = true;
    createNotification({ recipientId: post.authorId, actorId: userId, type: 'like', postId: post.id });
  }
  saveDb(db);
  res.json({
    liked,
    likesCount: db.likes.filter((l) => l.postId === post.id).length,
  });
});

app.post('/api/posts/:id/save', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  const userId = req.user!.id;
  const idx = db.saves.findIndex((s) => s.postId === post.id && s.userId === userId);
  let saved = false;
  if (idx >= 0) {
    db.saves.splice(idx, 1);
  } else {
    db.saves.push({ userId, postId: post.id, createdAt: new Date().toISOString() });
    saved = true;
    createNotification({ recipientId: post.authorId, actorId: userId, type: 'save', postId: post.id });
  }
  saveDb(db);
  res.json({
    saved,
    savesCount: db.saves.filter((s) => s.postId === post.id).length,
  });
});

// Comments (with replies & @mentions)
app.post('/api/posts/:id/comments', requireAuth, commentLimiter, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found' });
    return;
  }
  const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 400) : '';
  const parentId = typeof req.body?.parentId === 'string' ? req.body.parentId.trim() : '';
  if (!content) {
    res.status(400).json({ error: 'Comment cannot be empty.' });
    return;
  }
  const parentComment = parentId ? db.comments.find((c) => c.id === parentId && c.postId === post.id) : undefined;
  const comment = {
    id: createId('cmt'),
    postId: post.id,
    authorId: req.user!.id,
    parentId: parentComment?.id,
    content,
    createdAt: new Date().toISOString(),
  };
  db.comments.push(comment);

  const alreadyNotified = new Set<string>();
  if (parentComment && parentComment.authorId !== req.user!.id) {
    createNotification({
      recipientId: parentComment.authorId,
      actorId: req.user!.id,
      type: 'reply',
      postId: post.id,
      commentPreview: content,
    });
    alreadyNotified.add(parentComment.authorId);
  }
  if (!alreadyNotified.has(post.authorId)) {
    createNotification({
      recipientId: post.authorId,
      actorId: req.user!.id,
      type: 'comment',
      postId: post.id,
      commentPreview: content,
    });
    alreadyNotified.add(post.authorId);
  }
  notifyMentions({
    text: content,
    actorId: req.user!.id,
    postId: post.id,
    excludeUserIds: alreadyNotified,
  });

  saveDb(db);
  res.status(201).json({
    comment: {
      ...comment,
      author: buildPublicUser(req.user!, req.user!.id),
    },
    commentsCount: db.comments.filter((c) => c.postId === post.id).length,
  });
});

app.delete('/api/comments/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const idx = db.comments.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Comment not found' });
    return;
  }
  const comment = db.comments[idx];
  const post = db.posts.find((p) => p.id === comment.postId);
  const isStaff = req.user!.role === 'admin' || req.user!.role === 'moderator';
  if (comment.authorId !== req.user!.id && post?.authorId !== req.user!.id && !isStaff) {
    res.status(403).json({ error: 'Not allowed to delete this comment.' });
    return;
  }
  db.comments.splice(idx, 1);
  saveDb(db);
  res.json({ ok: true, commentsCount: db.comments.filter((c) => c.postId === comment.postId).length });
});

// Notifications
app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const userId = req.user!.id;
  const items = db.notifications
    .filter((n) => n.recipientId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 100)
    .map((n) => {
      const actor = db.users.find((u) => u.id === n.actorId);
      if (!actor) return null;
      const post = n.postId ? db.posts.find((p) => p.id === n.postId) : undefined;
      return {
        ...n,
        actor: buildPublicUser(actor, userId),
        postTitle: post?.title,
        postImageUrl: post?.imageUrl,
      };
    })
    .filter(Boolean);
  res.json({
    notifications: items,
    unreadCount: db.notifications.filter((n) => n.recipientId === userId && !n.read).length,
  });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const userId = req.user!.id;
  for (const n of db.notifications) {
    if (n.recipientId === userId) n.read = true;
  }
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const userId = req.user!.id;
  const notif = db.notifications.find((n) => n.id === req.params.id && n.recipientId === userId);
  if (!notif) {
    res.status(404).json({ error: 'Notification not found' });
    return;
  }
  notif.read = true;
  saveDb(db);
  res.json({ ok: true });
});

// Mount Vite in dev, static dist in prod
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  attachWebSocketServer(server);

  // Schedule periodic JSON database backup every 6 hours
  const backupInterval = setInterval(() => {
    try {
      createBackup('scheduled');
    } catch (err) {
      console.error('Scheduled backup failed:', err);
    }
  }, 6 * 60 * 60 * 1000);
  if (typeof backupInterval.unref === 'function') backupInterval.unref();

  server.listen(port, '0.0.0.0', () => {
    console.log(`RIM AZUMI server listening on http://localhost:${port}`);
  });
}

void startServer();
