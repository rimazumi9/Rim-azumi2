import type { Request, Response, NextFunction } from 'express';
import {
  getDb,
  createId,
  type StoredUser,
  type StoredGame,
  type StoredPost,
  type StoredNotification,
} from './db';
import { emitToUser, isUserOnline } from './ws';

export function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/uploads/') || url.startsWith('/src/assets/game-icons/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeExternalUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isBlockedBetween(userA: string | undefined, userB: string | undefined): boolean {
  if (!userA || !userB || userA === userB) return false;
  const db = getDb();
  return db.blocks.some(
    (b) =>
      (b.blockerId === userA && b.blockedId === userB) ||
      (b.blockerId === userB && b.blockedId === userA)
  );
}

export function getBlockedUserIds(viewerId: string | undefined): Set<string> {
  if (!viewerId) return new Set();
  const db = getDb();
  const ids = new Set<string>();
  for (const b of db.blocks) {
    if (b.blockerId === viewerId) ids.add(b.blockedId);
    if (b.blockedId === viewerId) ids.add(b.blockerId);
  }
  return ids;
}

export function getHiddenPostIds(viewerId: string | undefined): Set<string> {
  if (!viewerId) return new Set();
  const db = getDb();
  return new Set(db.hiddenPosts.filter((h) => h.userId === viewerId).map((h) => h.postId));
}

export function buildPublicUser(user: StoredUser, viewerId?: string) {
  const db = getDb();
  const followersCount = db.follows.filter((f) => f.followingId === user.id).length;
  const followingCount = db.follows.filter((f) => f.followerId === user.id).length;
  const postsCount = db.posts.filter((p) => p.authorId === user.id).length;
  const isFollowing = viewerId ? db.follows.some((f) => f.followerId === viewerId && f.followingId === user.id) : false;
  const isBlockedByMe = viewerId ? db.blocks.some((b) => b.blockerId === viewerId && b.blockedId === user.id) : false;
  return {
    id: user.id,
    displayName: user.displayName,
    username: user.username,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    provider: user.provider,
    role: user.role || 'user',
    verified: Boolean(user.verified || user.verifiedPermanent || user.isFounder),
    verifiedPermanent: Boolean(user.verifiedPermanent || user.isFounder),
    isFounder: Boolean(user.isFounder),
    founderTitle: user.isFounder ? (user.founderTitle || 'FOUNDER') : undefined,
    founderActivatedAt: user.isFounder ? user.founderActivatedAt : undefined,
    banned: Boolean(user.banned),
    isOnline: isUserOnline(user.id),
    createdAt: user.createdAt,
    followersCount,
    followingCount,
    postsCount,
    isFollowing,
    isBlockedByMe,
    isPrivateSaves: user.settings.privacy.privateSaves,
    allowMessages: user.settings.privacy.allowMessages || 'everyone',
  };
}

export function buildCurrentUser(user: StoredUser) {
  const db = getDb();
  const unreadNotificationsCount = db.notifications.filter((n) => n.recipientId === user.id && !n.read).length;
  const unreadMessagesCount = db.messages.filter((m) => m.recipientId === user.id && m.status !== 'read').length;
  return {
    ...buildPublicUser(user, user.id),
    email: user.email,
    settings: user.settings,
    unreadNotificationsCount,
    unreadMessagesCount,
  };
}

export function buildGameDto(game: StoredGame) {
  const db = getDb();
  const postsCount = db.posts.filter((p) => p.gameId === game.id).length;
  return {
    ...game,
    postsCount,
  };
}

export function buildPostDto(post: StoredPost, viewerId?: string) {
  const db = getDb();
  const author = db.users.find((u) => u.id === post.authorId);
  const game = db.games.find((g) => g.id === post.gameId);
  if (!author || !game) return null;
  if (author.banned && viewerId !== author.id) return null;
  const likesCount = db.likes.filter((l) => l.postId === post.id).length;
  const savesCount = db.saves.filter((s) => s.postId === post.id).length;
  const commentsCount = db.comments.filter((c) => c.postId === post.id).length;
  const likedByMe = viewerId ? db.likes.some((l) => l.postId === post.id && l.userId === viewerId) : false;
  const savedByMe = viewerId ? db.saves.some((s) => s.postId === post.id && s.userId === viewerId) : false;
  return {
    ...post,
    likesCount,
    savesCount,
    commentsCount,
    likedByMe,
    savedByMe,
    author: buildPublicUser(author, viewerId),
    game: buildGameDto(game),
  };
}

export function extractMentions(text: string): string[] {
  const found = new Set<string>();
  const re = /@([a-zA-Z0-9_]{3,24})/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    found.add(match[1].toLowerCase());
  }
  return Array.from(found).slice(0, 10);
}

export function extractHashtagsFromText(text: string): string[] {
  const found = new Set<string>();
  const re = /#([\p{L}\p{N}_]{2,28})/gu;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    found.add(match[1].trim());
  }
  return Array.from(found).slice(0, 10);
}

export function createNotification(params: {
  recipientId: string;
  actorId: string;
  type: StoredNotification['type'];
  postId?: string;
  conversationId?: string;
  commentPreview?: string;
}) {
  if (params.recipientId === params.actorId && params.type !== 'verification') return;
  const db = getDb();
  const recipient = db.users.find((u) => u.id === params.recipientId);
  const actor = db.users.find((u) => u.id === params.actorId);
  if (!recipient || !actor) return;

  if (params.type !== 'verification' && isBlockedBetween(params.recipientId, params.actorId)) {
    return;
  }

  const prefs = recipient.settings.notifications;
  if (params.type === 'like' && !prefs.likes) return;
  if (params.type === 'save' && !prefs.likes) return;
  if (params.type === 'comment' && !prefs.comments) return;
  if (params.type === 'reply' && prefs.replies === false) return;
  if (params.type === 'follow' && !prefs.follows) return;
  if (params.type === 'message' && prefs.messages === false) return;
  if (params.type === 'mention' && prefs.mentions === false) return;

  const notif: StoredNotification = {
    id: createId('notif'),
    recipientId: params.recipientId,
    actorId: params.actorId,
    type: params.type,
    postId: params.postId,
    conversationId: params.conversationId,
    commentPreview: params.commentPreview?.slice(0, 100),
    read: false,
    createdAt: new Date().toISOString(),
  };

  db.notifications.unshift(notif);
  if (db.notifications.length > 1000) {
    db.notifications = db.notifications.slice(0, 1000);
  }

  const post = params.postId ? db.posts.find((p) => p.id === params.postId) : undefined;
  emitToUser(params.recipientId, {
    type: 'notif:new',
    notification: {
      ...notif,
      actor: buildPublicUser(actor, params.recipientId),
      postTitle: post?.title,
      postImageUrl: post?.imageUrl,
    },
    unreadCount: db.notifications.filter((n) => n.recipientId === params.recipientId && !n.read).length,
  });
}

export function notifyMentions(params: {
  text: string;
  actorId: string;
  postId?: string;
  excludeUserIds?: Set<string>;
}) {
  const mentions = extractMentions(params.text);
  if (mentions.length === 0) return;
  const db = getDb();
  for (const uname of mentions) {
    const target = db.users.find((u) => u.username.toLowerCase() === uname && !u.banned);
    if (!target) continue;
    if (target.id === params.actorId) continue;
    if (params.excludeUserIds?.has(target.id)) continue;
    createNotification({
      recipientId: target.id,
      actorId: params.actorId,
      type: 'mention',
      postId: params.postId,
      commentPreview: params.text.slice(0, 90),
    });
  }
}

// Sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(options: { windowMs: number; max: number; keyPrefix: string }) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      ((req.headers['x-forwarded-for'] as string) || '').split(',')[0].trim() ||
      req.socket.remoteAddress ||
      'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const prev = rateBuckets.get(key) || [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= options.max) {
      res.status(429).json({ error: 'Too many requests. Please slow down and try again shortly.' });
      return;
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (!v.some((ts) => ts > cutoff)) rateBuckets.delete(k);
      }
    }
    next();
  };
}
