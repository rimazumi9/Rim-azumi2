import { localApi } from './localStore';
import {
  clearNativeSessionToken,
  getNativeSessionToken,
  isAndroidNativeApp,
  saveNativeSessionToken,
} from './utils/platform';
import type {
  ActivityLogItem,
  AdminStats,
  AdminStatus,
  BackupFileInfo,
  CollectionItem,
  CommentItem,
  ConversationItem,
  CurrentUser,
  FeedMode,
  FounderStatus,
  GameCategory,
  HashtagStat,
  MessageItem,
  NotificationItem,
  OAuthProviderStatus,
  PostItem,
  PublicUser,
  ReportItem,
  ReportStatus,
  SearchResults,
  SessionInfo,
  UserRole,
  UserSettings,
  VerificationRequestItem,
  VerificationStatus,
} from './types';

let memoryToken: string | null = isAndroidNativeApp() ? getNativeSessionToken() : null;
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function isStandaloneEmbeddedApp(): boolean {
  if (API_BASE_URL) return false;
  if (typeof window === 'undefined') return false;
  return (
    window.location.hostname === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:'
  );
}

export function setSessionToken(token: string | null) {
  memoryToken = token;
  if (isAndroidNativeApp()) {
    if (token) {
      saveNativeSessionToken(token);
    } else {
      clearNativeSessionToken();
    }
  }
}

export function getSessionToken(): string | null {
  if (!memoryToken && isAndroidNativeApp()) {
    memoryToken = getNativeSessionToken();
  }
  return memoryToken;
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'rim-azumi',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const activeToken = getSessionToken();
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }
  const url = path.startsWith('http://') || path.startsWith('https://') ? path : `${API_BASE_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = {};
    }
  }
  if (!res.ok) {
    const err = new Error((json.error as string) || `Request failed (${res.status})`) as Error & {
      status?: number;
      payload?: Record<string, unknown>;
    };
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json as T;
}

function offlineFeatureError(label: string) {
  const err = new Error(`${label} requires a connected backend server URL.`) as Error & { status?: number };
  err.status = 501;
  return err;
}

export const api = {
  getProviders: () =>
    isStandaloneEmbeddedApp() ? localApi.getProviders() : apiFetch<OAuthProviderStatus>('/api/auth/providers'),
  getOAuthUrl: (provider: 'google' | 'facebook' | 'x', platform: 'web' | 'android' = 'web') =>
    isStandaloneEmbeddedApp()
      ? localApi.getOAuthUrl()
      : apiFetch<{ url: string }>(`/api/auth/oauth/${provider}/url?platform=${platform}`),
  exchangeOAuthCode: async (code: string) => {
    const res = await apiFetch<{ user: CurrentUser; token: string; provider: string }>('/api/auth/oauth/exchange', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    setSessionToken(res.token);
    return res;
  },
  me: async () => {
    if (isStandaloneEmbeddedApp()) return localApi.me();
    try {
      return await apiFetch<{ user: CurrentUser | null }>('/api/auth/me');
    } catch (err) {
      const e = err as Error & { status?: number };
      if (e.status === 401) {
        setSessionToken(null);
      }
      throw err;
    }
  },
  register: async (body: { email: string; password: string; displayName: string; username?: string }) => {
    if (isStandaloneEmbeddedApp()) {
      const res = await localApi.register(body);
      setSessionToken(res.token);
      return res;
    }
    const res = await apiFetch<{ user: CurrentUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    setSessionToken(res.token);
    return res;
  },
  requestRegisterCode: (body: { email: string; password: string; displayName: string; username?: string }) =>
    isStandaloneEmbeddedApp()
      ? Promise.reject(offlineFeatureError('Email verification'))
      : apiFetch<{
          ok: true;
          verificationRequired: true;
          expiresInSeconds: number;
          resendCooldownSeconds: number;
        }>('/api/auth/register/request-code', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
  resendRegisterCode: (email: string) =>
    isStandaloneEmbeddedApp()
      ? Promise.reject(offlineFeatureError('Email verification'))
      : apiFetch<{ ok: true; expiresInSeconds: number; resendCooldownSeconds: number }>(
          '/api/auth/register/resend-code',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          }
        ),
  verifyRegisterCode: async (body: { email: string; code: string }) => {
    if (isStandaloneEmbeddedApp()) {
      return Promise.reject(offlineFeatureError('Email verification'));
    }
    const res = await apiFetch<{ user: CurrentUser; token: string }>('/api/auth/register/verify-code', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    setSessionToken(res.token);
    return res;
  },
  login: async (body: { email: string; password: string }) => {
    if (isStandaloneEmbeddedApp()) {
      const res = await localApi.login(body);
      setSessionToken(res.token);
      return res;
    }
    const res = await apiFetch<{ user: CurrentUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    setSessionToken(res.token);
    return res;
  },
  logout: async () => {
    if (isStandaloneEmbeddedApp()) {
      await localApi.logout();
      setSessionToken(null);
      return;
    }
    try {
      await apiFetch<{ ok: true }>('/api/auth/logout', { method: 'POST' });
    } finally {
      setSessionToken(null);
    }
  },
  requestRecovery: (email: string) =>
    isStandaloneEmbeddedApp()
      ? Promise.reject(offlineFeatureError('Account recovery'))
      : apiFetch<{ ok: true; message: string; deliveryMode: string }>('/api/auth/recovery/request', {
          method: 'POST',
          body: JSON.stringify({ email }),
        }),
  confirmRecovery: (body: { email: string; code: string; newPassword: string }) =>
    isStandaloneEmbeddedApp()
      ? Promise.reject(offlineFeatureError('Account recovery'))
      : apiFetch<{ ok: true }>('/api/auth/recovery/confirm', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
  getSessions: () =>
    isStandaloneEmbeddedApp()
      ? Promise.resolve({
          sessions: [
            {
              id: 'local_current',
              deviceName: 'This Device (Offline Mode)',
              userAgent: navigator.userAgent,
              createdAt: new Date().toISOString(),
              lastActiveAt: new Date().toISOString(),
              isCurrent: true,
            },
          ] as SessionInfo[],
        })
      : apiFetch<{ sessions: SessionInfo[] }>('/api/auth/sessions'),
  revokeSession: (id: string) =>
    isStandaloneEmbeddedApp()
      ? Promise.resolve({ ok: true as const })
      : apiFetch<{ ok: true }>(`/api/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  logoutAllSessions: (keepCurrent = true) =>
    isStandaloneEmbeddedApp()
      ? Promise.resolve({ ok: true as const, removed: 0 })
      : apiFetch<{ ok: true; removed: number }>('/api/auth/logout-all', {
          method: 'POST',
          body: JSON.stringify({ keepCurrent }),
        }),

  updateMe: (body: {
    displayName?: string;
    username?: string;
    bio?: string;
    avatarUrl?: string;
    settings?: Partial<UserSettings>;
  }) =>
    isStandaloneEmbeddedApp()
      ? localApi.updateMe(body)
      : apiFetch<{ user: CurrentUser }>('/api/users/me', {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    isStandaloneEmbeddedApp()
      ? localApi.changePassword(body)
      : apiFetch<{ ok: true }>('/api/users/me/password', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
  deleteAccount: async () => {
    if (isStandaloneEmbeddedApp()) {
      const res = await localApi.deleteAccount();
      setSessionToken(null);
      return res;
    }
    const res = await apiFetch<{ ok: true }>('/api/users/me', { method: 'DELETE' });
    setSessionToken(null);
    return res;
  },
  getSuggestedUsers: () =>
    isStandaloneEmbeddedApp()
      ? localApi.getSuggestedUsers()
      : apiFetch<{ users: PublicUser[] }>('/api/users/suggested'),
  getUserProfile: (id: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.getUserProfile(id)
      : apiFetch<{
          profile: PublicUser;
          posts: PostItem[];
          savedPosts: PostItem[];
          likedPosts: PostItem[];
          collections?: CollectionItem[];
        }>(`/api/users/${encodeURIComponent(id)}`),
  toggleFollow: (userId: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.toggleFollow(userId)
      : apiFetch<{ following: boolean; followersCount: number }>(`/api/users/${encodeURIComponent(userId)}/follow`, {
          method: 'POST',
        }),
  getBlockedUsers: () =>
    isStandaloneEmbeddedApp()
      ? localApi.getBlockedUsers()
      : apiFetch<{ users: PublicUser[] }>('/api/blocks'),
  toggleBlock: (userId: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.toggleBlock(userId)
      : apiFetch<{ blocked: boolean }>(`/api/users/${encodeURIComponent(userId)}/block`, { method: 'POST' }),
  toggleHidePost: (postId: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.toggleHidePost(postId)
      : apiFetch<{ hidden: boolean }>(`/api/posts/${encodeURIComponent(postId)}/hide`, { method: 'POST' }),
  submitReport: (body: { targetType: 'post' | 'user'; targetId: string; reason: string; details?: string }) =>
    isStandaloneEmbeddedApp()
      ? localApi.submitReport(body)
      : apiFetch<{ report: ReportItem }>('/api/reports', {
          method: 'POST',
          body: JSON.stringify(body),
        }),

  getGames: () => (isStandaloneEmbeddedApp() ? localApi.getGames() : apiFetch<{ games: GameCategory[] }>('/api/games')),
  createGame: (body: {
    name: string;
    nameAr?: string;
    genre?: string;
    genreAr?: string;
    description?: string;
    descriptionAr?: string;
    coverUrl?: string;
    accentFrom?: string;
    accentTo?: string;
  }) =>
    isStandaloneEmbeddedApp()
      ? localApi.createGame(body)
      : apiFetch<{ game: GameCategory }>('/api/games', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
  uploadImage: (dataUrl: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.uploadImage(dataUrl)
      : apiFetch<{ url: string }>('/api/uploads', {
          method: 'POST',
          body: JSON.stringify({ dataUrl }),
        }),
  getPosts: (params: {
    gameId?: string;
    q?: string;
    tag?: string;
    sort?: 'latest' | 'trending';
    authorId?: string;
    feed?: FeedMode;
  }) => {
    if (isStandaloneEmbeddedApp()) return localApi.getPosts(params);
    const qs = new URLSearchParams();
    if (params.gameId && params.gameId !== 'all') qs.set('gameId', params.gameId);
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.tag?.trim()) qs.set('tag', params.tag.replace(/^#+/, '').trim());
    if (params.sort) qs.set('sort', params.sort);
    if (params.authorId) qs.set('authorId', params.authorId);
    if (params.feed) qs.set('feed', params.feed);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{ posts: PostItem[] }>(`/api/posts${suffix}`);
  },
  getPostDetail: (id: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.getPostDetail(id)
      : apiFetch<{ post: PostItem; comments: CommentItem[] }>(`/api/posts/${encodeURIComponent(id)}`),
  createPost: (body: {
    gameId: string;
    title: string;
    description: string;
    imageUrl: string;
    aspectRatio: number;
    hashtags: string[];
  }) =>
    isStandaloneEmbeddedApp()
      ? localApi.createPost(body)
      : apiFetch<{ post: PostItem }>('/api/posts', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
  updatePost: (
    id: string,
    body: { gameId?: string; title?: string; description?: string; hashtags?: string[] }
  ) =>
    isStandaloneEmbeddedApp()
      ? localApi.updatePost(id, body)
      : apiFetch<{ post: PostItem }>(`/api/posts/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
  deletePost: (id: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.deletePost(id)
      : apiFetch<{ ok: true }>(`/api/posts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  toggleLike: (postId: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.toggleLike(postId)
      : apiFetch<{ liked: boolean; likesCount: number }>(`/api/posts/${encodeURIComponent(postId)}/like`, {
          method: 'POST',
        }),
  toggleSave: (postId: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.toggleSave(postId)
      : apiFetch<{ saved: boolean; savesCount: number }>(`/api/posts/${encodeURIComponent(postId)}/save`, {
          method: 'POST',
        }),
  addComment: (postId: string, content: string, parentId?: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.addComment(postId, content, parentId)
      : apiFetch<{ comment: CommentItem; commentsCount: number }>(`/api/posts/${encodeURIComponent(postId)}/comments`, {
          method: 'POST',
          body: JSON.stringify({ content, parentId }),
        }),
  deleteComment: (commentId: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.deleteComment(commentId)
      : apiFetch<{ ok: true; commentsCount: number }>(`/api/comments/${encodeURIComponent(commentId)}`, {
          method: 'DELETE',
        }),

  // Collections
  getCollections: (ownerId?: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.getCollections(ownerId)
      : apiFetch<{ collections: CollectionItem[] }>(
          ownerId ? `/api/collections?ownerId=${encodeURIComponent(ownerId)}` : '/api/collections'
        ),
  getCollectionDetail: (id: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.getCollectionDetail(id)
      : apiFetch<{ collection: CollectionItem; posts: PostItem[] }>(`/api/collections/${encodeURIComponent(id)}`),
  createCollection: (body: { name: string; description?: string; isPrivate?: boolean; postId?: string }) =>
    isStandaloneEmbeddedApp()
      ? localApi.createCollection(body)
      : apiFetch<{ collection: CollectionItem }>('/api/collections', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
  updateCollection: (id: string, body: { name?: string; description?: string; isPrivate?: boolean }) =>
    isStandaloneEmbeddedApp()
      ? localApi.updateCollection(id, body)
      : apiFetch<{ collection: CollectionItem }>(`/api/collections/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
  deleteCollection: (id: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.deleteCollection(id)
      : apiFetch<{ ok: true }>(`/api/collections/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  toggleCollectionPost: (collectionId: string, postId: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.toggleCollectionPost(collectionId, postId)
      : apiFetch<{ added: boolean; postIds: string[]; postsCount: number }>(
          `/api/collections/${encodeURIComponent(collectionId)}/posts`,
          { method: 'POST', body: JSON.stringify({ postId }) }
        ),

  // Hashtags & Smart Search
  getTrendingHashtags: () =>
    isStandaloneEmbeddedApp()
      ? localApi.getTrendingHashtags()
      : apiFetch<{ hashtags: HashtagStat[] }>('/api/hashtags/trending'),
  suggestHashtags: (gameId: string, q = '') =>
    isStandaloneEmbeddedApp()
      ? localApi.suggestHashtags(gameId, q)
      : apiFetch<{ suggestions: string[] }>(
          `/api/hashtags/suggest?gameId=${encodeURIComponent(gameId)}&q=${encodeURIComponent(q)}`
        ),
  smartSearch: (q: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.smartSearch(q)
      : apiFetch<SearchResults>(`/api/search?q=${encodeURIComponent(q)}`),

  // Direct Messages
  getConversations: () =>
    isStandaloneEmbeddedApp()
      ? Promise.resolve({ conversations: [] as ConversationItem[] })
      : apiFetch<{ conversations: ConversationItem[] }>('/api/conversations'),
  createOrGetConversation: (recipientId: string) =>
    isStandaloneEmbeddedApp()
      ? Promise.reject(offlineFeatureError('Direct Messages'))
      : apiFetch<{ conversation: ConversationItem }>('/api/conversations', {
          method: 'POST',
          body: JSON.stringify({ recipientId }),
        }),
  getMessages: (conversationId: string) =>
    isStandaloneEmbeddedApp()
      ? Promise.reject(offlineFeatureError('Direct Messages'))
      : apiFetch<{ conversation: ConversationItem; messages: MessageItem[] }>(
          `/api/conversations/${encodeURIComponent(conversationId)}/messages`
        ),
  sendMessage: (conversationId: string, body: { text?: string; imageUrl?: string }) =>
    isStandaloneEmbeddedApp()
      ? Promise.reject(offlineFeatureError('Direct Messages'))
      : apiFetch<{ message: MessageItem }>(
          `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
          { method: 'POST', body: JSON.stringify(body) }
        ),
  markConversationRead: (conversationId: string) =>
    isStandaloneEmbeddedApp()
      ? Promise.resolve({ ok: true as const, readIds: [] as string[] })
      : apiFetch<{ ok: true; readIds: string[] }>(
          `/api/conversations/${encodeURIComponent(conversationId)}/read`,
          { method: 'POST' }
        ),

  // Notifications
  getNotifications: () =>
    isStandaloneEmbeddedApp()
      ? localApi.getNotifications()
      : apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>('/api/notifications'),
  markNotificationRead: (id: string) =>
    isStandaloneEmbeddedApp()
      ? localApi.markNotificationRead(id)
      : apiFetch<{ ok: true }>(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    isStandaloneEmbeddedApp()
      ? localApi.markAllNotificationsRead()
      : apiFetch<{ ok: true }>('/api/notifications/read-all', { method: 'POST' }),

  // Verification & Founder Activation
  getMyVerification: () =>
    isStandaloneEmbeddedApp()
      ? Promise.resolve({
          verified: false,
          verifiedPermanent: false,
          isFounder: false,
          request: null as VerificationRequestItem | null,
        })
      : apiFetch<{
          verified: boolean;
          verifiedPermanent?: boolean;
          isFounder?: boolean;
          founderTitle?: 'FOUNDER';
          request: VerificationRequestItem | null;
        }>('/api/verification/me'),
  submitVerificationRequest: (body: { reason: string; socialProofUrl?: string }) =>
    isStandaloneEmbeddedApp()
      ? Promise.reject(offlineFeatureError('Account verification'))
      : apiFetch<{ request: VerificationRequestItem }>('/api/verification/request', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
  getFounderStatus: () =>
    isStandaloneEmbeddedApp()
      ? Promise.resolve({
          canShowActivation: false,
          alreadyActivated: true,
          isCurrentUserFounder: false,
        } as FounderStatus)
      : apiFetch<FounderStatus>('/api/founder/status'),
  activateFounderCode: (code: string) =>
    isStandaloneEmbeddedApp()
      ? Promise.reject(offlineFeatureError('Founder activation'))
      : apiFetch<{ ok: true; user: CurrentUser; status: FounderStatus }>('/api/founder/activate', {
          method: 'POST',
          body: JSON.stringify({ code }),
        }),

  // Admin & RBAC
  getAdminStatus: () =>
    isStandaloneEmbeddedApp()
      ? Promise.resolve({ role: 'user', canAccess: false, setupNeeded: false, envPasscodeRequired: false } as AdminStatus)
      : apiFetch<AdminStatus>('/api/admin/status'),
  claimAdmin: (passcode: string) =>
    apiFetch<{ ok: true; user: CurrentUser }>('/api/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),
  getAdminStats: () => apiFetch<{ stats: AdminStats }>('/api/admin/stats'),
  getAdminUsers: (q = '') => apiFetch<{ users: PublicUser[] }>(`/api/admin/users?q=${encodeURIComponent(q)}`),
  updateAdminUser: (id: string, body: { role?: UserRole; verified?: boolean; banned?: boolean; banReason?: string }) =>
    apiFetch<{ user: PublicUser }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getAdminReports: () => apiFetch<{ reports: ReportItem[] }>('/api/admin/reports'),
  updateAdminReport: (id: string, body: { status: ReportStatus; actionNote?: string }) =>
    apiFetch<{ report: ReportItem }>(`/api/admin/reports/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteAdminPost: (id: string) =>
    apiFetch<{ ok: true }>(`/api/admin/posts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getAdminVerifications: () => apiFetch<{ requests: VerificationRequestItem[] }>('/api/admin/verifications'),
  updateAdminVerification: (id: string, body: { status: VerificationStatus; actionNote?: string }) =>
    apiFetch<{ request: VerificationRequestItem }>(`/api/admin/verifications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getAdminActivity: () => apiFetch<{ logs: ActivityLogItem[] }>('/api/admin/activity'),
  getAdminBackups: () => apiFetch<{ backups: BackupFileInfo[] }>('/api/admin/backups'),
  createAdminBackup: () =>
    apiFetch<{ backup: BackupFileInfo; backups: BackupFileInfo[] }>('/api/admin/backups', { method: 'POST' }),
  restoreAdminBackup: (fileName: string) =>
    apiFetch<{ ok: true; restored: BackupFileInfo; backups: BackupFileInfo[] }>('/api/admin/backups/restore', {
      method: 'POST',
      body: JSON.stringify({ fileName }),
    }),
};
