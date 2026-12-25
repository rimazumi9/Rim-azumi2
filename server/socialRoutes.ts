import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import {
  getDb,
  saveDb,
  createId,
  hashPassword,
  verifyPassword,
  hashToken,
  createBackup,
  listBackups,
  restoreBackup,
  logActivity,
  type StoredConversation,
  type StoredMessage,
  type StoredCollection,
  type UserRole,
  type ReportStatus,
  type VerificationStatus,
} from './db';
import {
  requireAuth,
  requireRole,
  optionalAuth,
  createSession,
  setSessionCookie,
  listUserSessions,
  revokeSessionById,
  revokeAllUserSessions,
  consumeAndroidHandoffCode,
  isAdminEnvConfigured,
  verifyAdminPasscode,
  type AuthedRequest,
} from './auth';
import { emitToUser, isUserOnline } from './ws';
import {
  buildPublicUser,
  buildCurrentUser,
  buildGameDto,
  buildPostDto,
  createNotification,
  createRateLimiter,
  getBlockedUserIds,
  getHiddenPostIds,
  isBlockedBetween,
  isSafeExternalUrl,
  isSafeImageUrl,
} from './helpers';

const recoveryLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 6, keyPrefix: 'recovery' });
const messageLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 40, keyPrefix: 'dm' });
const reportLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 12, keyPrefix: 'report' });
const founderLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5, keyPrefix: 'founder_activate' });

function getFounderConfig() {
  const db = getDb();
  const envHash = (process.env.FOUNDER_ACTIVATION_CODE_HASH || '').trim();
  const dbHash = (db.founderActivation?.codeHash || '').trim();
  const activeHash = envHash || dbHash || null;
  const boundUserId = (process.env.FOUNDER_BOUND_USER_ID || db.founderActivation?.boundUserId || '').trim() || undefined;
  const boundEmail = (process.env.FOUNDER_BOUND_EMAIL || db.founderActivation?.boundEmail || '').trim().toLowerCase() || undefined;
  const existingFounder = db.users.find((u) => Boolean(u.isFounder));
  const alreadyActivated = Boolean(
    db.founderActivation?.used ||
    db.founderActivation?.activatedUserId ||
    existingFounder
  );
  return { activeHash, boundUserId, boundEmail, alreadyActivated, existingFounder };
}

function isUserEligibleForFounder(user: { id: string; email: string }): boolean {
  const { activeHash, boundUserId, boundEmail, alreadyActivated } = getFounderConfig();
  if (alreadyActivated || !activeHash) return false;
  if (boundUserId && user.id !== boundUserId) return false;
  if (boundEmail && user.email.toLowerCase() !== boundEmail) return false;
  return true;
}

function buildHashtagStats(viewerId?: string) {
  const db = getDb();
  const blocked = getBlockedUserIds(viewerId);
  const hidden = getHiddenPostIds(viewerId);
  const map = new Map<string, { tag: string; count: number; score: number; sampleImageUrl: string; gameIds: Set<string> }>();

  for (const post of db.posts) {
    if (blocked.has(post.authorId) || hidden.has(post.id)) continue;
    const author = db.users.find((u) => u.id === post.authorId);
    if (!author || author.banned) continue;
    const likes = db.likes.filter((l) => l.postId === post.id).length;
    const saves = db.saves.filter((s) => s.postId === post.id).length;
    const postScore = 1 + likes * 2 + saves * 2.5 + post.viewsCount * 0.01;
    for (const rawTag of post.hashtags || []) {
      const clean = rawTag.replace(/^#+/, '').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.score += postScore;
        existing.gameIds.add(post.gameId);
      } else {
        map.set(key, {
          tag: clean,
          count: 1,
          score: postScore,
          sampleImageUrl: post.imageUrl,
          gameIds: new Set([post.gameId]),
        });
      }
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.score - a.score)
    .map((x) => ({
      tag: x.tag,
      postsCount: x.count,
      sampleImageUrl: x.sampleImageUrl,
      gameIds: Array.from(x.gameIds),
    }));
}

const DEFAULT_GAME_HASHTAGS: Record<string, string[]> = {
  minecraft: ['Minecraft', 'Shaders', 'Build', 'Survival', 'Aesthetic', 'Castle'],
  'free-fire': ['FreeFire', 'Booyah', 'Squad', 'Clutch', 'Headshot', 'FF'],
  'pubg-mobile': ['PUBGMobile', 'ChickenDinner', 'Sniper', 'Erangel', 'Squad'],
  'genshin-impact': ['GenshinImpact', 'Teyvat', 'Photography', 'Scenery', 'Anime'],
  roblox: ['Roblox', 'Showcase', 'Build', 'Aesthetic', 'Roleplay'],
  fortnite: ['Fortnite', 'VictoryRoyale', 'Creative', 'Skins', 'Screenshot'],
  'call-of-duty': ['CallOfDuty', 'CODM', 'Ranked', 'Sniper', 'Highlight'],
};

function buildConversationDto(conv: StoredConversation, viewerId: string) {
  const db = getDb();
  const otherId = conv.participantIds.find((id) => id !== viewerId) || viewerId;
  const otherUser = db.users.find((u) => u.id === otherId);
  if (!otherUser) return null;
  const convMessages = db.messages
    .filter((m) => m.conversationId === conv.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const lastMessage = convMessages[0] || null;
  const unreadCount = convMessages.filter((m) => m.recipientId === viewerId && m.status !== 'read').length;
  return {
    id: conv.id,
    participant: buildPublicUser(otherUser, viewerId),
    lastMessage,
    lastMessageAt: conv.lastMessageAt,
    unreadCount,
    isBlockedByMe: db.blocks.some((b) => b.blockerId === viewerId && b.blockedId === otherId),
    isBlockedEitherWay: isBlockedBetween(viewerId, otherId),
    createdAt: conv.createdAt,
  };
}

export function registerSocialRoutes(app: Express) {
  // --- Android OAuth One-Time Handoff Exchange ---
  app.post('/api/auth/oauth/exchange', (req: Request, res: Response) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const consumed = consumeAndroidHandoffCode(code);
    if (!consumed) {
      res.status(401).json({ error: 'Invalid or expired OAuth handoff code.' });
      return;
    }
    const token = createSession(consumed.user.id, req, 'RIM AZUMI Android App');
    setSessionCookie(res, token, req);
    res.json({ user: buildCurrentUser(consumed.user), token, provider: consumed.provider });
  });

  // --- Sessions & Devices Management ---
  app.get('/api/auth/sessions', requireAuth, (req: AuthedRequest, res: Response) => {
    const sessions = listUserSessions(req.user!.id, req.authToken);
    res.json({ sessions });
  });

  app.delete('/api/auth/sessions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const ok = revokeSessionById(req.user!.id, req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/logout-all', requireAuth, (req: AuthedRequest, res: Response) => {
    const keepCurrent = Boolean(req.body?.keepCurrent);
    const removed = revokeAllUserSessions(req.user!.id, keepCurrent ? req.authToken : undefined);
    res.json({ ok: true, removed });
  });

  // --- Account Recovery (Single-Use Expiring Code) ---
  app.post('/api/auth/recovery/request', recoveryLimiter, (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email && !u.banned);
    if (user) {
      const code = crypto.randomInt(100000, 999999).toString();
      const now = Date.now();
      db.passwordResets = db.passwordResets.filter((r) => r.expiresAt > now && r.userId !== user.id);
      db.passwordResets.push({
        id: createId('rst'),
        userId: user.id,
        codeHash: hashToken(code),
        expiresAt: now + 15 * 60 * 1000,
        createdAt: new Date(now).toISOString(),
      });
      saveDb(db);
      // Since SMTP email delivery is not configured in this standalone server, log only on server console
      console.info(`[RIM AZUMI Recovery] One-time code issued for ${user.id} (${email}): ${code}`);
    }
    res.json({
      ok: true,
      message: 'If this account exists, a 15-minute recovery code has been issued on the server.',
      deliveryMode: process.env.SMTP_HOST ? 'email' : 'server_log',
    });
  });

  app.post('/api/auth/recovery/confirm', recoveryLimiter, (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!email || !code || newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'Valid email, recovery code, and new password (8+ chars) are required.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email && !u.banned);
    if (!user) {
      res.status(400).json({ error: 'Invalid or expired recovery code.' });
      return;
    }
    const now = Date.now();
    const codeHash = hashToken(code);
    const reset = db.passwordResets.find(
      (r) => r.userId === user.id && !r.usedAt && r.expiresAt > now && r.codeHash === codeHash
    );
    if (!reset) {
      res.status(400).json({ error: 'Invalid or expired recovery code.' });
      return;
    }
    reset.usedAt = new Date(now).toISOString();
    user.passwordHash = hashPassword(newPassword);
    // Revoke all old sessions after password reset
    db.sessions = db.sessions.filter((s) => s.userId !== user.id);
    logActivity({ actorId: user.id, action: 'password_recovered' });
    saveDb(db);
    res.json({ ok: true });
  });

  // --- Direct Messages ---
  app.get('/api/conversations', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const userId = req.user!.id;
    const convs = db.conversations
      .filter((c) => c.participantIds.includes(userId))
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
      .map((c) => buildConversationDto(c, userId))
      .filter(Boolean);
    res.json({ conversations: convs });
  });

  app.post('/api/conversations', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const recipientId = typeof req.body?.recipientId === 'string' ? req.body.recipientId.trim() : '';
    if (!recipientId || recipientId === userId) {
      res.status(400).json({ error: 'Valid recipient user is required.' });
      return;
    }
    const db = getDb();
    const recipient = db.users.find((u) => u.id === recipientId && !u.banned);
    if (!recipient) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (isBlockedBetween(userId, recipientId)) {
      res.status(403).json({ error: 'Cannot message this user due to block settings.' });
      return;
    }
    let conv = db.conversations.find(
      (c) => c.participantIds.includes(userId) && c.participantIds.includes(recipientId)
    );
    if (!conv) {
      const nowIso = new Date().toISOString();
      conv = {
        id: createId('cnv'),
        participantIds: [userId, recipientId],
        lastMessageAt: nowIso,
        createdAt: nowIso,
      };
      db.conversations.unshift(conv);
      saveDb(db);
    }
    res.json({ conversation: buildConversationDto(conv, userId) });
  });

  app.get('/api/conversations/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const userId = req.user!.id;
    const conv = db.conversations.find((c) => c.id === req.params.id && c.participantIds.includes(userId));
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const messages = db.messages
      .filter((m) => m.conversationId === conv.id)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    res.json({
      conversation: buildConversationDto(conv, userId),
      messages,
    });
  });

  app.post('/api/conversations/:id/messages', requireAuth, messageLimiter, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const senderId = req.user!.id;
    const conv = db.conversations.find((c) => c.id === req.params.id && c.participantIds.includes(senderId));
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const recipientId = conv.participantIds.find((id) => id !== senderId);
    if (!recipientId) {
      res.status(400).json({ error: 'Invalid conversation.' });
      return;
    }
    const recipient = db.users.find((u) => u.id === recipientId && !u.banned);
    if (!recipient) {
      res.status(404).json({ error: 'Recipient not available.' });
      return;
    }
    if (isBlockedBetween(senderId, recipientId)) {
      res.status(403).json({ error: 'Messaging is blocked between these accounts.' });
      return;
    }
    const allow = recipient.settings.privacy.allowMessages || 'everyone';
    if (allow === 'none') {
      res.status(403).json({ error: 'This user does not accept direct messages.' });
      return;
    }
    if (
      allow === 'following' &&
      !db.follows.some((f) => f.followerId === recipientId && f.followingId === senderId)
    ) {
      res.status(403).json({ error: 'This user only accepts messages from accounts they follow.' });
      return;
    }

    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2000) : '';
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    if (!text && !imageUrl) {
      res.status(400).json({ error: 'Message text or image is required.' });
      return;
    }
    if (imageUrl && !isSafeImageUrl(imageUrl)) {
      res.status(400).json({ error: 'Invalid image URL.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const delivered = isUserOnline(recipientId);
    const message: StoredMessage = {
      id: createId('msg'),
      conversationId: conv.id,
      senderId,
      recipientId,
      text,
      imageUrl: imageUrl || undefined,
      status: delivered ? 'delivered' : 'sent',
      createdAt: nowIso,
      deliveredAt: delivered ? nowIso : undefined,
    };
    db.messages.push(message);
    conv.lastMessageAt = nowIso;

    createNotification({
      recipientId,
      actorId: senderId,
      type: 'message',
      conversationId: conv.id,
      commentPreview: text || '📷 صورة',
    });

    saveDb(db);

    const payload = {
      type: 'dm:new',
      conversationId: conv.id,
      message,
      sender: buildPublicUser(req.user!, recipientId),
    };
    emitToUser(recipientId, payload);
    emitToUser(senderId, { type: 'dm:sent', conversationId: conv.id, message });

    res.status(201).json({ message });
  });

  app.post('/api/conversations/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const userId = req.user!.id;
    const conv = db.conversations.find((c) => c.id === req.params.id && c.participantIds.includes(userId));
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const readIds: string[] = [];
    for (const m of db.messages) {
      if (m.conversationId === conv.id && m.recipientId === userId && m.status !== 'read') {
        m.status = 'read';
        if (!m.deliveredAt) m.deliveredAt = nowIso;
        m.readAt = nowIso;
        readIds.push(m.id);
      }
    }
    for (const n of db.notifications) {
      if (n.recipientId === userId && n.type === 'message' && n.conversationId === conv.id && !n.read) {
        n.read = true;
      }
    }
    if (readIds.length > 0) {
      saveDb(db);
      const otherId = conv.participantIds.find((id) => id !== userId);
      if (otherId) {
        emitToUser(otherId, {
          type: 'dm:read',
          conversationId: conv.id,
          messageIds: readIds,
          readAt: nowIso,
        });
      }
    }
    res.json({ ok: true, readIds });
  });

  // --- Blocking & Hiding Posts ---
  app.get('/api/blocks', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const userId = req.user!.id;
    const blockedUsers = db.blocks
      .filter((b) => b.blockerId === userId)
      .map((b) => db.users.find((u) => u.id === b.blockedId))
      .filter((u): u is NonNullable<typeof u> => Boolean(u))
      .map((u) => buildPublicUser(u, userId));
    res.json({ users: blockedUsers });
  });

  app.post('/api/users/:id/block', requireAuth, (req: AuthedRequest, res: Response) => {
    const blockerId = req.user!.id;
    const blockedId = req.params.id;
    if (blockedId === blockerId) {
      res.status(400).json({ error: 'You cannot block yourself.' });
      return;
    }
    const db = getDb();
    const target = db.users.find((u) => u.id === blockedId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const idx = db.blocks.findIndex((b) => b.blockerId === blockerId && b.blockedId === blockedId);
    let blocked = false;
    if (idx >= 0) {
      db.blocks.splice(idx, 1);
    } else {
      db.blocks.push({ blockerId, blockedId, createdAt: new Date().toISOString() });
      // Also remove follow links in both directions on block
      db.follows = db.follows.filter(
        (f) =>
          !(f.followerId === blockerId && f.followingId === blockedId) &&
          !(f.followerId === blockedId && f.followingId === blockerId)
      );
      blocked = true;
    }
    saveDb(db);
    res.json({ blocked });
  });

  app.post('/api/posts/:id/hide', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const postId = req.params.id;
    const db = getDb();
    if (!db.posts.some((p) => p.id === postId)) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const idx = db.hiddenPosts.findIndex((h) => h.userId === userId && h.postId === postId);
    let hidden = false;
    if (idx >= 0) {
      db.hiddenPosts.splice(idx, 1);
    } else {
      db.hiddenPosts.push({ userId, postId, createdAt: new Date().toISOString() });
      hidden = true;
    }
    saveDb(db);
    res.json({ hidden });
  });

  // --- Reporting ---
  app.post('/api/reports', requireAuth, reportLimiter, (req: AuthedRequest, res: Response) => {
    const targetType = req.body?.targetType === 'user' ? 'user' : 'post';
    const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId.trim() : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 80) : '';
    const details = typeof req.body?.details === 'string' ? req.body.details.trim().slice(0, 500) : '';
    if (!targetId || !reason) {
      res.status(400).json({ error: 'Target and reason are required.' });
      return;
    }
    const db = getDb();
    if (targetType === 'post' && !db.posts.some((p) => p.id === targetId)) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    if (targetType === 'user' && !db.users.some((u) => u.id === targetId)) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const report = {
      id: createId('rpt'),
      reporterId: req.user!.id,
      targetType: targetType as 'post' | 'user',
      targetId,
      reason,
      details,
      status: 'pending' as ReportStatus,
      createdAt: new Date().toISOString(),
    };
    db.reports.unshift(report);
    logActivity({
      actorId: req.user!.id,
      action: 'report_submitted',
      targetType,
      targetId,
      meta: reason,
    });
    saveDb(db);
    res.status(201).json({ report });
  });

  // --- Collections (Named Boards) ---
  app.get('/api/collections', optionalAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const viewerId = req.user?.id;
    const ownerId = typeof req.query.ownerId === 'string' ? req.query.ownerId.trim() : viewerId || '';
    if (!ownerId) {
      res.json({ collections: [] });
      return;
    }
    const isOwner = ownerId === viewerId;
    const cols = db.collections
      .filter((c) => c.ownerId === ownerId && (isOwner || !c.isPrivate))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map((c) => {
        const previewPosts = c.postIds
          .map((pid) => db.posts.find((p) => p.id === pid))
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
          .slice(0, 4)
          .map((p) => buildPostDto(p, viewerId))
          .filter(Boolean);
        return {
          ...c,
          postsCount: c.postIds.filter((pid) => db.posts.some((p) => p.id === pid)).length,
          previewImages: previewPosts.map((p) => p!.imageUrl),
        };
      });
    res.json({ collections: cols });
  });

  app.post('/api/collections', requireAuth, (req: AuthedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 200) : '';
    const isPrivate = Boolean(req.body?.isPrivate);
    const initialPostId = typeof req.body?.postId === 'string' ? req.body.postId.trim() : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'Collection name must be at least 2 characters.' });
      return;
    }
    const db = getDb();
    const postIds = initialPostId && db.posts.some((p) => p.id === initialPostId) ? [initialPostId] : [];
    const nowIso = new Date().toISOString();
    const col: StoredCollection = {
      id: createId('col'),
      ownerId: req.user!.id,
      name,
      description,
      isPrivate,
      postIds,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.collections.unshift(col);
    saveDb(db);
    res.status(201).json({
      collection: {
        ...col,
        postsCount: col.postIds.length,
        previewImages: postIds
          .map((pid) => db.posts.find((p) => p.id === pid)?.imageUrl)
          .filter((x): x is string => Boolean(x)),
      },
    });
  });

  app.patch('/api/collections/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const col = db.collections.find((c) => c.id === req.params.id);
    if (!col) {
      res.status(404).json({ error: 'Collection not found.' });
      return;
    }
    if (col.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Only the owner can edit this collection.' });
      return;
    }
    if (typeof req.body?.name === 'string') {
      const name = req.body.name.trim().slice(0, 60);
      if (name.length < 2) {
        res.status(400).json({ error: 'Collection name must be at least 2 characters.' });
        return;
      }
      col.name = name;
    }
    if (typeof req.body?.description === 'string') {
      col.description = req.body.description.trim().slice(0, 200);
    }
    if (typeof req.body?.isPrivate === 'boolean') {
      col.isPrivate = req.body.isPrivate;
    }
    col.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({
      collection: {
        ...col,
        postsCount: col.postIds.filter((pid) => db.posts.some((p) => p.id === pid)).length,
      },
    });
  });

  app.delete('/api/collections/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const idx = db.collections.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Collection not found.' });
      return;
    }
    if (db.collections[idx].ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Only the owner can delete this collection.' });
      return;
    }
    db.collections.splice(idx, 1);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/collections/:id/posts', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const col = db.collections.find((c) => c.id === req.params.id);
    if (!col) {
      res.status(404).json({ error: 'Collection not found.' });
      return;
    }
    if (col.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Only the owner can modify this collection.' });
      return;
    }
    const postId = typeof req.body?.postId === 'string' ? req.body.postId.trim() : '';
    if (!db.posts.some((p) => p.id === postId)) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const existsIdx = col.postIds.indexOf(postId);
    let added = false;
    if (existsIdx >= 0) {
      col.postIds.splice(existsIdx, 1);
    } else {
      col.postIds.unshift(postId);
      added = true;
    }
    col.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ added, postIds: col.postIds, postsCount: col.postIds.length });
  });

  const isAllowedPinterestUrl = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      return (
        host === 'pinterest.com' ||
        host.endsWith('.pinterest.com') ||
        host === 'pin.it'
      );
    } catch {
      return false;
    }
  };

  app.post('/api/collections/:id/links', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const col = db.collections.find((c) => c.id === req.params.id);
    if (!col) {
      res.status(404).json({ error: 'Collection not found.' });
      return;
    }
    if (col.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Only the owner can modify this collection.' });
      return;
    }
    const url = typeof req.body?.url === 'string' ? req.body.url.trim().slice(0, 500) : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 240) : '';
    if (!url || !isAllowedPinterestUrl(url)) {
      res.status(400).json({ error: 'Please enter a valid https:// Pinterest URL (pinterest.com or pin.it).' });
      return;
    }
    if (title.length < 2) {
      res.status(400).json({ error: 'Please enter a short title (2+ characters).' });
      return;
    }
    if (!Array.isArray(col.externalLinks)) col.externalLinks = [];
    if (col.externalLinks.some((l) => l.url === url)) {
      res.status(409).json({ error: 'This Pinterest link is already saved in this collection.' });
      return;
    }
    const link = {
      id: createId('lnk'),
      url,
      title,
      note: note || undefined,
      source: 'pinterest' as const,
      createdAt: new Date().toISOString(),
    };
    col.externalLinks.unshift(link);
    col.updatedAt = new Date().toISOString();
    saveDb(db);
    res.status(201).json({ link, externalLinks: col.externalLinks });
  });

  app.delete('/api/collections/:id/links/:linkId', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const col = db.collections.find((c) => c.id === req.params.id);
    if (!col) {
      res.status(404).json({ error: 'Collection not found.' });
      return;
    }
    if (col.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Only the owner can modify this collection.' });
      return;
    }
    const links = Array.isArray(col.externalLinks) ? col.externalLinks : [];
    const next = links.filter((l) => l.id !== req.params.linkId);
    if (next.length === links.length) {
      res.status(404).json({ error: 'Saved link not found.' });
      return;
    }
    col.externalLinks = next;
    col.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json({ ok: true, externalLinks: col.externalLinks });
  });

  // --- RIM PINTEREST (Official API v5 when configured + compliant official search links fallback) ---
  const PINTEREST_PRESETS = [
    { id: 'minecraft', label: 'Minecraft', query: 'Minecraft builds shaders aesthetic' },
    { id: 'free-fire', label: 'Free Fire', query: 'Free Fire gaming wallpaper aesthetic' },
    { id: 'roblox', label: 'Roblox', query: 'Roblox avatar outfits room aesthetic' },
    { id: 'pubg-mobile', label: 'PUBG Mobile', query: 'PUBG Mobile gaming aesthetic wallpaper' },
    { id: 'genshin-impact', label: 'Genshin Impact', query: 'Genshin Impact scenery art aesthetic' },
    { id: 'fortnite', label: 'Fortnite', query: 'Fortnite creative skins wallpaper' },
    { id: 'call-of-duty', label: 'Call of Duty', query: 'Call of Duty Mobile wallpaper aesthetic' },
  ];

  app.get('/api/pinterest/search', optionalAuth, async (req: AuthedRequest, res: Response) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const effectiveQ = rawQ || 'gaming aesthetic wallpaper';
    const officialSearchUrl = `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(effectiveQ)}`;
    const categories = PINTEREST_PRESETS.map((c) => ({
      ...c,
      url: `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(c.query)}`,
    }));

    const accessToken = (process.env.PINTEREST_ACCESS_TOKEN || '').trim();
    if (!accessToken) {
      res.json({
        mode: 'official_search_links',
        configured: false,
        query: rawQ,
        officialSearchUrl,
        pins: [],
        categories,
        notice:
          'Official Pinterest API v5 restricts /v5/search/pins to an authorized account\'s own Pins (not unrestricted public search). Open official Pinterest search directly or save pin links into your RIM AZUMI Collections.',
      });
      return;
    }

    try {
      const apiUrl = new URL('https://api.pinterest.com/v5/search/pins');
      apiUrl.searchParams.set('query', effectiveQ);
      apiUrl.searchParams.set('page_size', '24');
      const apiRes = await fetch(apiUrl.toString(), {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!apiRes.ok) {
        console.warn(`[Pinterest API] status=${apiRes.status}`);
        res.json({
          mode: 'official_search_links',
          configured: true,
          query: rawQ,
          officialSearchUrl,
          pins: [],
          categories,
          notice: 'Pinterest API v5 returned an error for this token. Use official Pinterest search below.',
        });
        return;
      }
      const data = (await apiRes.json()) as {
        items?: Array<{
          id?: string;
          title?: string;
          description?: string;
          link?: string;
          media?: { images?: Record<string, { url?: string }> };
        }>;
      };
      const pins = (data.items || [])
        .map((item) => {
          const images = item.media?.images || {};
          const imageUrl =
            images['600x']?.url ||
            images['400x300']?.url ||
            images.originals?.url ||
            '';
          if (!item.id || !imageUrl || !imageUrl.startsWith('https://')) return null;
          const pinLink =
            item.link && item.link.startsWith('https://')
              ? item.link
              : `https://www.pinterest.com/pin/${encodeURIComponent(item.id)}/`;
          return {
            id: String(item.id),
            title: String(item.title || item.description || 'Pinterest Pin').slice(0, 100),
            description: String(item.description || '').slice(0, 200),
            imageUrl,
            link: pinLink,
            source: 'pinterest_api_v5' as const,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      res.json({
        mode: 'api_v5',
        configured: true,
        query: rawQ,
        officialSearchUrl,
        pins,
        categories,
        notice:
          'Showing results returned by the official Pinterest API v5 for the connected account (pins:read scope).',
      });
    } catch (err) {
      console.warn('[Pinterest API] request failed:', (err as Error).message);
      res.json({
        mode: 'official_search_links',
        configured: true,
        query: rawQ,
        officialSearchUrl,
        pins: [],
        categories,
        notice: 'Could not reach Pinterest API v5 right now. Use official Pinterest search below.',
      });
    }
  });

  app.get('/api/collections/:id', optionalAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const viewerId = req.user?.id;
    const col = db.collections.find((c) => c.id === req.params.id);
    if (!col) {
      res.status(404).json({ error: 'Collection not found.' });
      return;
    }
    if (col.isPrivate && col.ownerId !== viewerId) {
      res.status(403).json({ error: 'This collection is private.' });
      return;
    }
    const posts = col.postIds
      .map((pid) => db.posts.find((p) => p.id === pid))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((p) => buildPostDto(p, viewerId))
      .filter(Boolean);
    res.json({ collection: { ...col, postsCount: posts.length }, posts });
  });

  // --- Hashtags ---
  app.get('/api/hashtags/trending', optionalAuth, (req: AuthedRequest, res: Response) => {
    res.json({ hashtags: buildHashtagStats(req.user?.id).slice(0, 30) });
  });

  app.get('/api/hashtags/suggest', optionalAuth, (req: AuthedRequest, res: Response) => {
    const gameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.replace(/^#+/, '').trim().toLowerCase() : '';
    const stats = buildHashtagStats(req.user?.id);
    const pool = new Map<string, string>();
    for (const s of stats) {
      if (!gameId || s.gameIds.includes(gameId)) {
        pool.set(s.tag.toLowerCase(), s.tag);
      }
    }
    for (const t of DEFAULT_GAME_HASHTAGS[gameId] || ['Gaming', 'Screenshot', 'Highlight', 'Pro', 'Aesthetic']) {
      if (!pool.has(t.toLowerCase())) pool.set(t.toLowerCase(), t);
    }
    const suggestions = Array.from(pool.values())
      .filter((t) => (!q ? true : t.toLowerCase().includes(q)))
      .slice(0, 12);
    res.json({ suggestions });
  });

  // --- Smart Unified Search ---
  app.get('/api/search', optionalAuth, (req: AuthedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const cleanTagQ = q.replace(/^#+/, '');
    const db = getDb();
    const viewerId = req.user?.id;
    const blocked = getBlockedUserIds(viewerId);
    const hidden = getHiddenPostIds(viewerId);

    const activeUsers = db.users
      .filter((u) => !u.banned && !blocked.has(u.id))
      .map((u) => buildPublicUser(u, viewerId))
      .sort((a, b) => b.postsCount * 3 + b.followersCount * 2 - (a.postsCount * 3 + a.followersCount * 2))
      .slice(0, 10);

    if (!q) {
      res.json({
        query: '',
        users: activeUsers.slice(0, 6),
        games: db.games.map(buildGameDto).slice(0, 8),
        posts: [],
        hashtags: buildHashtagStats(viewerId).slice(0, 12),
        activeUsers,
      });
      return;
    }

    const users = db.users
      .filter(
        (u) =>
          !u.banned &&
          !blocked.has(u.id) &&
          (u.displayName.toLowerCase().includes(q) ||
            u.username.toLowerCase().includes(cleanTagQ) ||
            u.bio.toLowerCase().includes(q))
      )
      .map((u) => buildPublicUser(u, viewerId))
      .slice(0, 20);

    const games = db.games
      .filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.nameAr.toLowerCase().includes(q) ||
          g.genre.toLowerCase().includes(q) ||
          g.genreAr.toLowerCase().includes(q)
      )
      .map(buildGameDto)
      .slice(0, 12);

    const posts = db.posts
      .filter((p) => {
        if (blocked.has(p.authorId) || hidden.has(p.id)) return false;
        const game = db.games.find((g) => g.id === p.gameId);
        const author = db.users.find((u) => u.id === p.authorId);
        if (!author || author.banned) return false;
        const hay = [
          p.title,
          p.description,
          p.hashtags.join(' '),
          game?.name || '',
          game?.nameAr || '',
          author.displayName,
          author.username,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q) || (cleanTagQ && p.hashtags.some((t) => t.toLowerCase().includes(cleanTagQ)));
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((p) => buildPostDto(p, viewerId))
      .filter(Boolean)
      .slice(0, 40);

    const hashtags = buildHashtagStats(viewerId)
      .filter((h) => h.tag.toLowerCase().includes(cleanTagQ))
      .slice(0, 16);

    res.json({
      query: q,
      users,
      games,
      posts,
      hashtags,
      activeUsers,
    });
  });

  // --- Founder Activation (Single-Use, Server-Verified, Account-Bound) ---
  app.get('/api/founder/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.user!;
    const { alreadyActivated } = getFounderConfig();
    const isCurrentUserFounder = Boolean(user.isFounder);
    res.json({
      canShowActivation: !isCurrentUserFounder && !alreadyActivated && isUserEligibleForFounder(user),
      alreadyActivated,
      isCurrentUserFounder,
      founderTitle: isCurrentUserFounder ? (user.founderTitle || 'FOUNDER') : undefined,
      activatedAt: isCurrentUserFounder ? user.founderActivatedAt : undefined,
    });
  });

  app.post('/api/founder/activate', requireAuth, founderLimiter, (req: AuthedRequest, res: Response) => {
    const rawCode = typeof req.body?.code === 'string' ? req.body.code : '';
    const normalizedCode = rawCode.trim().replace(/\s+/g, '').toUpperCase();
    if (normalizedCode.length < 8 || normalizedCode.length > 128) {
      res.status(400).json({ error: 'Invalid Founder Activation Code.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.id === req.user!.id);
    if (!user || user.banned) {
      res.status(403).json({ error: 'Account is not eligible for activation.' });
      return;
    }

    const { activeHash, boundUserId, boundEmail, alreadyActivated } = getFounderConfig();
    if (alreadyActivated || user.isFounder) {
      res.status(409).json({ error: 'Founder activation has already been claimed.' });
      return;
    }
    if (!activeHash) {
      res.status(403).json({ error: 'Founder activation is not available.' });
      return;
    }
    if (boundUserId && user.id !== boundUserId) {
      res.status(403).json({ error: 'This activation code is bound to a different account.' });
      return;
    }
    if (boundEmail && user.email.toLowerCase() !== boundEmail) {
      res.status(403).json({ error: 'This activation code is bound to a different account.' });
      return;
    }

    if (!verifyPassword(normalizedCode, activeHash)) {
      logActivity({
        actorId: user.id,
        action: 'founder_activation_failed',
        targetType: 'user',
        targetId: user.id,
      });
      saveDb(db);
      res.status(403).json({ error: 'Invalid Founder Activation Code.' });
      return;
    }

    // Atomically mark consumed, destroy stored hash, and bind permanently to this account
    const now = new Date().toISOString();
    db.founderActivation = {
      codeHash: null,
      used: true,
      createdAt: db.founderActivation?.createdAt || now,
      activatedUserId: user.id,
      activatedUsername: user.username,
      activatedEmail: user.email,
      activatedAt: now,
      boundUserId: user.id,
      boundEmail: user.email.toLowerCase(),
    };

    user.isFounder = true;
    user.founderTitle = 'FOUNDER';
    user.founderActivatedAt = now;
    user.verified = true;
    user.verifiedPermanent = true;

    // Resolve any open verification requests for this user automatically
    for (const vr of db.verificationRequests) {
      if (vr.userId === user.id && vr.status === 'pending') {
        vr.status = 'approved';
        vr.reviewedBy = user.id;
        vr.reviewedAt = now;
        vr.actionNote = 'FOUNDER activation';
      }
    }

    createNotification({
      recipientId: user.id,
      actorId: user.id,
      type: 'verification',
      commentPreview: 'تم تفعيل عضوية FOUNDER والتوثيق المجاني الدائم لحسابك',
    });

    logActivity({
      actorId: user.id,
      action: 'founder_activated',
      targetType: 'user',
      targetId: user.id,
    });

    saveDb(db);

    res.json({
      ok: true,
      user: buildCurrentUser(user),
      status: {
        canShowActivation: false,
        alreadyActivated: true,
        isCurrentUserFounder: true,
        founderTitle: 'FOUNDER' as const,
        activatedAt: now,
      },
    });
  });

  // --- Verification Requests ---
  app.get('/api/verification/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const request = db.verificationRequests.find((v) => v.userId === req.user!.id) || null;
    const isFounder = Boolean(req.user!.isFounder);
    res.json({
      verified: Boolean(req.user!.verified || req.user!.verifiedPermanent || isFounder),
      verifiedPermanent: Boolean(req.user!.verifiedPermanent || isFounder),
      isFounder,
      founderTitle: isFounder ? (req.user!.founderTitle || 'FOUNDER') : undefined,
      request,
    });
  });

  app.post('/api/verification/request', requireAuth, (req: AuthedRequest, res: Response) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 400) : '';
    const socialProofUrl = typeof req.body?.socialProofUrl === 'string' ? req.body.socialProofUrl.trim().slice(0, 300) : '';
    if (reason.length < 10) {
      res.status(400).json({ error: 'Please explain why your account should be verified (10+ characters).' });
      return;
    }
    if (socialProofUrl && !isSafeExternalUrl(socialProofUrl)) {
      res.status(400).json({ error: 'Please enter a valid https:// proof URL.' });
      return;
    }
    const db = getDb();
    if (req.user!.verified || req.user!.verifiedPermanent || req.user!.isFounder) {
      res.status(400).json({ error: 'Your account is already verified.' });
      return;
    }
    const existingPending = db.verificationRequests.find(
      (v) => v.userId === req.user!.id && v.status === 'pending'
    );
    if (existingPending) {
      res.status(409).json({ error: 'You already have a pending verification request.' });
      return;
    }
    const vr = {
      id: createId('ver'),
      userId: req.user!.id,
      reason,
      socialProofUrl,
      status: 'pending' as VerificationStatus,
      createdAt: new Date().toISOString(),
    };
    db.verificationRequests.unshift(vr);
    logActivity({ actorId: req.user!.id, action: 'verification_requested', targetType: 'user', targetId: req.user!.id });
    saveDb(db);
    res.status(201).json({ request: vr });
  });

  // --- Admin Bootstrap Status & One-Time Claim ---
  app.get('/api/admin/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const hasAdmin = db.users.some((u) => u.role === 'admin');
    const envConfigured = isAdminEnvConfigured();
    res.json({
      role: req.user!.role,
      canAccess: req.user!.role === 'admin' || req.user!.role === 'moderator',
      setupNeeded: !hasAdmin,
      envPasscodeRequired: envConfigured,
    });
  });

  app.post('/api/admin/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const hasAdmin = db.users.some((u) => u.role === 'admin');
    if (hasAdmin) {
      res.status(403).json({ error: 'Admin account is already initialized.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (isAdminEnvConfigured()) {
      if (!verifyAdminPasscode(passcode)) {
        res.status(403).json({ error: 'Invalid admin passcode.' });
        return;
      }
    } else {
      if (passcode.length < 8) {
        res.status(400).json({ error: 'Choose an admin passcode of at least 8 characters.' });
        return;
      }
      db.adminMeta.setupClaimed = true;
      db.adminMeta.passwordHash = hashPassword(passcode);
    }

    const user = db.users.find((u) => u.id === req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    user.role = 'admin';
    logActivity({ actorId: user.id, action: 'admin_claimed' });
    saveDb(db);
    res.json({ ok: true, user: buildCurrentUser(user) });
  });

  // --- Admin Dashboard (Server-Side RBAC Protected) ---
  const staffOnly = requireRole(['admin', 'moderator']);
  const adminOnly = requireRole(['admin']);

  app.get('/api/admin/stats', staffOnly, (_req: AuthedRequest, res: Response) => {
    const db = getDb();
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    res.json({
      stats: {
        usersTotal: db.users.length,
        usersNew24h: db.users.filter((u) => new Date(u.createdAt).getTime() >= dayAgo).length,
        usersNew7d: db.users.filter((u) => new Date(u.createdAt).getTime() >= weekAgo).length,
        verifiedUsers: db.users.filter((u) => u.verified).length,
        bannedUsers: db.users.filter((u) => u.banned).length,
        postsTotal: db.posts.length,
        postsNew24h: db.posts.filter((p) => new Date(p.createdAt).getTime() >= dayAgo).length,
        commentsTotal: db.comments.length,
        messagesTotal: db.messages.length,
        pendingReports: db.reports.filter((r) => r.status === 'pending').length,
        pendingVerifications: db.verificationRequests.filter((v) => v.status === 'pending').length,
        backupsCount: listBackups().length,
      },
    });
  });

  app.get('/api/admin/users', staffOnly, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const users = db.users
      .filter(
        (u) =>
          !q ||
          u.displayName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((u) => ({
        ...buildPublicUser(u, req.user!.id),
        email: req.user!.role === 'admin' ? u.email : undefined,
        banReason: u.banReason,
      }));
    res.json({ users });
  });

  app.patch('/api/admin/users/:id', staffOnly, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (typeof req.body?.role === 'string') {
      if (req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Only admins can change user roles.' });
        return;
      }
      const nextRole = req.body.role as UserRole;
      if (nextRole !== 'user' && nextRole !== 'moderator' && nextRole !== 'admin') {
        res.status(400).json({ error: 'Invalid role.' });
        return;
      }
      if (target.id === req.user!.id && nextRole !== 'admin') {
        res.status(400).json({ error: 'You cannot demote yourself.' });
        return;
      }
      target.role = nextRole;
      logActivity({
        actorId: req.user!.id,
        action: 'user_role_updated',
        targetType: 'user',
        targetId: target.id,
        meta: nextRole,
      });
    }

    if (typeof req.body?.verified === 'boolean') {
      if (!req.body.verified && (target.verifiedPermanent || target.isFounder)) {
        res.status(403).json({ error: 'Founder verification is permanent and cannot be revoked.' });
        return;
      }
      target.verified = req.body.verified;
      if (target.verified) {
        createNotification({
          recipientId: target.id,
          actorId: req.user!.id,
          type: 'verification',
          commentPreview: 'تم توثيق حسابك بنجاح',
        });
      }
      logActivity({
        actorId: req.user!.id,
        action: target.verified ? 'user_verified' : 'user_unverified',
        targetType: 'user',
        targetId: target.id,
      });
    }

    if (typeof req.body?.banned === 'boolean') {
      if (target.id === req.user!.id) {
        res.status(400).json({ error: 'You cannot ban yourself.' });
        return;
      }
      if (target.isFounder && req.body.banned) {
        res.status(403).json({ error: 'The Founder account cannot be banned.' });
        return;
      }
      if (target.role === 'admin' && req.user!.role !== 'admin') {
        res.status(403).json({ error: 'Cannot ban an admin.' });
        return;
      }
      target.banned = req.body.banned;
      target.banReason = typeof req.body?.banReason === 'string' ? req.body.banReason.trim().slice(0, 200) : undefined;
      if (target.banned) {
        db.sessions = db.sessions.filter((s) => s.userId !== target.id);
      }
      logActivity({
        actorId: req.user!.id,
        action: target.banned ? 'user_banned' : 'user_unbanned',
        targetType: 'user',
        targetId: target.id,
        meta: target.banReason,
      });
    }

    saveDb(db);
    res.json({ user: buildPublicUser(target, req.user!.id) });
  });

  app.get('/api/admin/reports', staffOnly, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const reports = db.reports.map((r) => {
      const reporter = db.users.find((u) => u.id === r.reporterId);
      const targetPost = r.targetType === 'post' ? db.posts.find((p) => p.id === r.targetId) : undefined;
      const targetUser = r.targetType === 'user' ? db.users.find((u) => u.id === r.targetId) : undefined;
      return {
        ...r,
        reporter: reporter ? buildPublicUser(reporter, req.user!.id) : null,
        targetPostTitle: targetPost?.title,
        targetPostImageUrl: targetPost?.imageUrl,
        targetUsername: targetUser?.username,
        targetDisplayName: targetUser?.displayName,
      };
    });
    res.json({ reports });
  });

  app.patch('/api/admin/reports/:id', staffOnly, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    const status = req.body?.status as ReportStatus;
    if (!['pending', 'reviewed', 'resolved', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'Invalid report status.' });
      return;
    }
    report.status = status;
    report.reviewedBy = req.user!.id;
    report.reviewedAt = new Date().toISOString();
    report.actionNote = typeof req.body?.actionNote === 'string' ? req.body.actionNote.trim().slice(0, 200) : undefined;
    logActivity({
      actorId: req.user!.id,
      action: `report_${status}`,
      targetType: report.targetType,
      targetId: report.targetId,
      meta: report.actionNote,
    });
    saveDb(db);
    res.json({ report });
  });

  app.delete('/api/admin/posts/:id', staffOnly, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const idx = db.posts.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const post = db.posts[idx];
    db.posts.splice(idx, 1);
    db.comments = db.comments.filter((c) => c.postId !== post.id);
    db.likes = db.likes.filter((l) => l.postId !== post.id);
    db.saves = db.saves.filter((s) => s.postId !== post.id);
    db.notifications = db.notifications.filter((n) => n.postId !== post.id);
    db.hiddenPosts = db.hiddenPosts.filter((h) => h.postId !== post.id);
    for (const col of db.collections) {
      col.postIds = col.postIds.filter((pid) => pid !== post.id);
    }
    logActivity({
      actorId: req.user!.id,
      action: 'post_deleted_by_staff',
      targetType: 'post',
      targetId: post.id,
      meta: post.title,
    });
    saveDb(db);
    res.json({ ok: true });
  });

  app.get('/api/admin/verifications', staffOnly, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const requests = db.verificationRequests.map((v) => {
      const user = db.users.find((u) => u.id === v.userId);
      return {
        ...v,
        user: user ? buildPublicUser(user, req.user!.id) : null,
      };
    });
    res.json({ requests });
  });

  app.patch('/api/admin/verifications/:id', staffOnly, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const vr = db.verificationRequests.find((v) => v.id === req.params.id);
    if (!vr) {
      res.status(404).json({ error: 'Verification request not found.' });
      return;
    }
    const status = req.body?.status as VerificationStatus;
    if (status !== 'approved' && status !== 'rejected') {
      res.status(400).json({ error: 'Invalid verification decision.' });
      return;
    }
    vr.status = status;
    vr.reviewedBy = req.user!.id;
    vr.reviewedAt = new Date().toISOString();
    vr.actionNote = typeof req.body?.actionNote === 'string' ? req.body.actionNote.trim().slice(0, 200) : undefined;
    const targetUser = db.users.find((u) => u.id === vr.userId);
    if (targetUser) {
      if (status === 'approved') {
        targetUser.verified = true;
      }
      createNotification({
        recipientId: targetUser.id,
        actorId: req.user!.id,
        type: 'verification',
        commentPreview:
          status === 'approved' ? 'تمت الموافقة على توثيق حسابك!' : vr.actionNote || 'تم رفض طلب التوثيق حالياً',
      });
    }
    logActivity({
      actorId: req.user!.id,
      action: `verification_${status}`,
      targetType: 'user',
      targetId: vr.userId,
    });
    saveDb(db);
    res.json({ request: vr });
  });

  app.get('/api/admin/activity', staffOnly, (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const logs = db.activityLogs.slice(0, 120).map((l) => {
      const actor = db.users.find((u) => u.id === l.actorId);
      return {
        ...l,
        actorUsername: actor?.username || 'system',
        actorDisplayName: actor?.displayName || 'System',
      };
    });
    res.json({ logs });
  });

  // --- Backups & Restore (Admin Only) ---
  app.get('/api/admin/backups', adminOnly, (_req: AuthedRequest, res: Response) => {
    res.json({ backups: listBackups() });
  });

  app.post('/api/admin/backups', adminOnly, (req: AuthedRequest, res: Response) => {
    const info = createBackup('manual');
    logActivity({ actorId: req.user!.id, action: 'backup_created', meta: info.fileName });
    saveDb(getDb());
    res.status(201).json({ backup: info, backups: listBackups() });
  });

  app.post('/api/admin/backups/restore', adminOnly, (req: AuthedRequest, res: Response) => {
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
    try {
      const info = restoreBackup(fileName);
      logActivity({ actorId: req.user!.id, action: 'backup_restored', meta: info.fileName });
      saveDb(getDb());
      res.json({ ok: true, restored: info, backups: listBackups() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed.' });
    }
  });
}
