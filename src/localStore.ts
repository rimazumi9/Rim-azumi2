import type {
  CollectionItem,
  CommentItem,
  CurrentUser,
  FeedMode,
  GameCategory,
  HashtagStat,
  NotificationItem,
  NotificationType,
  OAuthProviderStatus,
  PostItem,
  PublicUser,
  ReportItem,
  SearchResults,
  UserSettings,
} from './types';

interface LocalUser {
  id: string;
  email: string;
  passwordSalt: string | null;
  passwordDigest: string | null;
  provider: 'email' | 'google' | 'facebook' | 'x';
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string;
  createdAt: string;
  settings: UserSettings;
}

interface LocalGame {
  id: string;
  slug: string;
  name: string;
  nameAr: string;
  genre: string;
  genreAr: string;
  description: string;
  descriptionAr: string;
  coverUrl: string;
  accentFrom: string;
  accentTo: string;
  createdBy: string;
  createdAt: string;
}

interface LocalPost {
  id: string;
  authorId: string;
  gameId: string;
  title: string;
  description: string;
  imageUrl: string;
  aspectRatio: number;
  hashtags: string[];
  viewsCount: number;
  createdAt: string;
  updatedAt: string;
}

interface LocalComment {
  id: string;
  postId: string;
  authorId: string;
  parentId?: string;
  content: string;
  createdAt: string;
}

interface LocalDatabase {
  version: number;
  activeUserId: string | null;
  users: LocalUser[];
  games: LocalGame[];
  posts: LocalPost[];
  comments: LocalComment[];
  likes: { userId: string; postId: string; createdAt: string }[];
  saves: { userId: string; postId: string; createdAt: string }[];
  follows: { followerId: string; followingId: string; createdAt: string }[];
  blocks?: { blockerId: string; blockedId: string; createdAt: string }[];
  hiddenPosts?: { userId: string; postId: string; createdAt: string }[];
  collections?: CollectionItem[];
  reports?: ReportItem[];
  notifications: {
    id: string;
    recipientId: string;
    actorId: string;
    type: NotificationType;
    postId?: string;
    conversationId?: string;
    commentPreview?: string;
    read: boolean;
    createdAt: string;
  }[];
}

const STORAGE_KEY = 'rim_azumi_standalone_db_v2';
const LEGACY_STORAGE_KEY = 'rim_azumi_standalone_db_v1';

const OFFICIAL_GAME_ICONS: Record<string, string> = {
  minecraft: '/src/assets/game-icons/minecraft.png',
  'free-fire': '/src/assets/game-icons/free-fire.png',
  'pubg-mobile': '/src/assets/game-icons/pubg-mobile.png',
  'genshin-impact': '/src/assets/game-icons/genshin-impact.png',
  roblox: '/src/assets/game-icons/roblox.png',
  fortnite: '/src/assets/game-icons/fortnite.png',
  'call-of-duty': '/src/assets/game-icons/call-of-duty.jpg',
};

const DEMO_EMAIL_SUFFIX = '@creators.rimazumi.local';

function isDemoUser(user: LocalUser): boolean {
  return (
    user.email.toLowerCase().endsWith(DEMO_EMAIL_SUFFIX) ||
    user.id === 'creator_luna' ||
    user.id === 'creator_reem' ||
    user.id === 'creator_omar' ||
    user.id === 'creator_sara'
  );
}

const DEFAULT_SETTINGS: UserSettings = {
  language: 'ar',
  theme: 'system',
  glassIntensity: 'standard',
  notifications: { likes: true, comments: true, follows: true, messages: true, mentions: true, replies: true },
  privacy: { privateSaves: false, showActivity: true, allowMessages: 'everyone' },
};

function createId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

function slugifyGameId(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || createId('game');
}

function sanitizeUsername(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
  return clean || `gamer_${Math.random().toString(36).slice(2, 7)}`;
}

async function digestPassword(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(input);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Safe deterministic fallback for older Android WebViews without crypto.subtle
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

function createSeedDatabase(): LocalDatabase {
  const baseDate = '2026-01-01T00:00:00.000Z';

  const games: LocalGame[] = [
    {
      id: 'minecraft',
      slug: 'minecraft',
      name: 'Minecraft',
      nameAr: 'ماين كرافت',
      genre: 'Sandbox',
      genreAr: 'بناء وإبداع',
      description: 'Floating castles, cherry blossom sanctuaries, shaders, and survival masterpieces.',
      descriptionAr: 'قلاع عائمة، غابات أزهار الكرز، لقطات شيدر وإبداعات البناء الحر.',
      coverUrl: OFFICIAL_GAME_ICONS.minecraft,
      accentFrom: '#7CC6FE',
      accentTo: '#F6B8CC',
      createdBy: 'system',
      createdAt: baseDate,
    },
    {
      id: 'free-fire',
      slug: 'free-fire',
      name: 'Free Fire',
      nameAr: 'فري فاير',
      genre: 'Action Shooter',
      genreAr: 'أكشن وقتال',
      description: 'Rooftop arenas, twilight reflections, character aesthetics, and highlights.',
      descriptionAr: 'ساحات قتال عالية، انعكاسات الغروب وأجمل لقطات السكواد.',
      coverUrl: OFFICIAL_GAME_ICONS['free-fire'],
      accentFrom: '#F59BB8',
      accentTo: '#79B8F3',
      createdBy: 'system',
      createdAt: baseDate,
    },
    {
      id: 'pubg-mobile',
      slug: 'pubg-mobile',
      name: 'PUBG Mobile',
      nameAr: 'ببجي موبايل',
      genre: 'Battle Royale',
      genreAr: 'باتل رويال',
      description: 'Coastal overlooks, tactical angles, golden-hour drops, and clutch moments.',
      descriptionAr: 'إطلالات ساحلية، زوايا تكتيكية، لقطات الهبوط والانتصارات الحاسمة.',
      coverUrl: OFFICIAL_GAME_ICONS['pubg-mobile'],
      accentFrom: '#94B8E8',
      accentTo: '#E8C5B0',
      createdBy: 'system',
      createdAt: baseDate,
    },
    {
      id: 'genshin-impact',
      slug: 'genshin-impact',
      name: 'Genshin Impact',
      nameAr: 'جينشن إمباكت',
      genre: 'Open-World RPG',
      genreAr: 'عالم مفتوح',
      description: 'Dreamy landscapes, floating ruins, golden sunsets, and fantasy vistas.',
      descriptionAr: 'مناظر خيالية، أطلال طائرة، غروب ذهبي ولقطات استكشاف ساحرة.',
      coverUrl: OFFICIAL_GAME_ICONS['genshin-impact'],
      accentFrom: '#6EB5FF',
      accentTo: '#FFD1E1',
      createdBy: 'system',
      createdAt: baseDate,
    },
    {
      id: 'roblox',
      slug: 'roblox',
      name: 'Roblox',
      nameAr: 'روبلوكس',
      genre: 'Social Sandbox',
      genreAr: 'عوالم وتصميم',
      description: 'Pastel skybridges, modern city showcases, and cozy roleplay spaces.',
      descriptionAr: 'جسور زجاجية، مدن باستيل حديثة وعوالم مصممة بذوق راقٍ.',
      coverUrl: OFFICIAL_GAME_ICONS.roblox,
      accentFrom: '#89CFF0',
      accentTo: '#F7C6D9',
      createdBy: 'system',
      createdAt: baseDate,
    },
    {
      id: 'fortnite',
      slug: 'fortnite',
      name: 'Fortnite',
      nameAr: 'فورت نايت',
      genre: 'Battle Royale',
      genreAr: 'باتل رويال',
      description: 'Sky islands, creative builds, turquoise lagoons, and vibrant scenes.',
      descriptionAr: 'جزر معلقة، خرائط إبداعية، بحيرات فيروزية ولقطات ملونة.',
      coverUrl: OFFICIAL_GAME_ICONS.fortnite,
      accentFrom: '#49B8F6',
      accentTo: '#F9A9BA',
      createdBy: 'system',
      createdAt: baseDate,
    },
    {
      id: 'call-of-duty',
      slug: 'call-of-duty',
      name: 'Call of Duty',
      nameAr: 'كول أوف ديوتي',
      genre: 'Tactical FPS',
      genreAr: 'تصويب تكتيكي',
      description: 'Sleek tactical maps, crisp weapon showcases, and ranked highlights.',
      descriptionAr: 'خرائط تكتيكية احترافية، استعراض أسلحة ولقطات الرانك.',
      coverUrl: OFFICIAL_GAME_ICONS['call-of-duty'],
      accentFrom: '#8FA3C8',
      accentTo: '#C7D3E8',
      createdBy: 'system',
      createdAt: baseDate,
    },
  ];

  return {
    version: 3,
    activeUserId: null,
    users: [],
    games,
    posts: [],
    comments: [],
    likes: [],
    saves: [],
    follows: [],
    blocks: [],
    hiddenPosts: [],
    collections: [],
    reports: [],
    notifications: [],
  };
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

let cachedDb: LocalDatabase | null = null;

function migrateLegacyDb(db: LocalDatabase): boolean {
  let migrated = false;
  const demoUserIds = new Set((db.users || []).filter(isDemoUser).map((u) => u.id));
  if (demoUserIds.size > 0) {
    db.users = (db.users || []).filter((u) => !demoUserIds.has(u.id));
    if (db.activeUserId && demoUserIds.has(db.activeUserId)) {
      db.activeUserId = null;
    }
    const removedPostIds = new Set((db.posts || []).filter((p) => demoUserIds.has(p.authorId)).map((p) => p.id));
    db.posts = (db.posts || []).filter((p) => !demoUserIds.has(p.authorId));
    db.comments = (db.comments || []).filter(
      (c) => !demoUserIds.has(c.authorId) && !removedPostIds.has(c.postId)
    );
    db.likes = (db.likes || []).filter(
      (l) => !demoUserIds.has(l.userId) && !removedPostIds.has(l.postId)
    );
    db.saves = (db.saves || []).filter(
      (s) => !demoUserIds.has(s.userId) && !removedPostIds.has(s.postId)
    );
    db.follows = (db.follows || []).filter(
      (f) => !demoUserIds.has(f.followerId) && !demoUserIds.has(f.followingId)
    );
    db.notifications = (db.notifications || []).filter(
      (n) =>
        !demoUserIds.has(n.recipientId) &&
        !demoUserIds.has(n.actorId) &&
        (!n.postId || !removedPostIds.has(n.postId))
    );
    migrated = true;
  }

  const beforePosts = (db.posts || []).length;
  db.posts = (db.posts || []).filter((p) => !p.imageUrl?.startsWith('/src/assets/images/'));
  if (db.posts.length !== beforePosts) migrated = true;

  for (const g of db.games || []) {
    const officialIcon = OFFICIAL_GAME_ICONS[g.id] || OFFICIAL_GAME_ICONS[g.slug];
    if (officialIcon && g.coverUrl !== officialIcon) {
      g.coverUrl = officialIcon;
      migrated = true;
    }
    if (demoUserIds.has(g.createdBy)) {
      g.createdBy = 'system';
      migrated = true;
    }
  }

  const seedGames = createSeedDatabase().games;
  if (!Array.isArray(db.games)) db.games = [];
  for (const sg of seedGames) {
    if (!db.games.some((g) => g.id === sg.id)) {
      db.games.push(sg);
      migrated = true;
    }
  }

  if (!Array.isArray(db.blocks)) {
    db.blocks = [];
    migrated = true;
  }
  if (!Array.isArray(db.hiddenPosts)) {
    db.hiddenPosts = [];
    migrated = true;
  }
  if (!Array.isArray(db.collections)) {
    db.collections = [];
    migrated = true;
  }
  if (!Array.isArray(db.reports)) {
    db.reports = [];
    migrated = true;
  }

  if ((db.version || 1) < 3) {
    db.version = 3;
    migrated = true;
  }
  return migrated;
}

function getDb(): LocalDatabase {
  if (cachedDb) return cachedDb;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) || window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDatabase;
      const migrated = migrateLegacyDb(parsed);
      cachedDb = parsed;
      if (migrated || !window.localStorage.getItem(STORAGE_KEY)) {
        saveDb(cachedDb);
      }
      return cachedDb;
    }
  } catch {
    // ignore corrupt localStorage
  }
  cachedDb = createSeedDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

function saveDb(db: LocalDatabase): void {
  cachedDb = db;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // quota exceeded on very large offline image uploads; keep in-memory copy
  }
}

function getActiveUser(db: LocalDatabase): LocalUser | null {
  if (!db.activeUserId) return null;
  return db.users.find((u) => u.id === db.activeUserId) || null;
}

function requireActiveUser(db: LocalDatabase): LocalUser {
  const user = getActiveUser(db);
  if (!user) {
    const err = new Error('Please sign in to continue.') as Error & { status?: number };
    err.status = 401;
    throw err;
  }
  return user;
}

function buildPublicUser(db: LocalDatabase, user: LocalUser, viewerId?: string): PublicUser {
  return {
    id: user.id,
    displayName: user.displayName,
    username: user.username,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    provider: user.provider,
    createdAt: user.createdAt,
    followersCount: db.follows.filter((f) => f.followingId === user.id).length,
    followingCount: db.follows.filter((f) => f.followerId === user.id).length,
    postsCount: db.posts.filter((p) => p.authorId === user.id).length,
    isFollowing: viewerId ? db.follows.some((f) => f.followerId === viewerId && f.followingId === user.id) : false,
    isPrivateSaves: user.settings.privacy.privateSaves,
  };
}

function buildCurrentUser(db: LocalDatabase, user: LocalUser): CurrentUser {
  return {
    ...buildPublicUser(db, user, user.id),
    email: user.email,
    settings: user.settings,
    unreadNotificationsCount: db.notifications.filter((n) => n.recipientId === user.id && !n.read).length,
  };
}

function buildGameDto(db: LocalDatabase, game: LocalGame): GameCategory {
  return {
    ...game,
    postsCount: db.posts.filter((p) => p.gameId === game.id).length,
  };
}

function buildPostDto(db: LocalDatabase, post: LocalPost, viewerId?: string): PostItem | null {
  const author = db.users.find((u) => u.id === post.authorId);
  const game = db.games.find((g) => g.id === post.gameId);
  if (!author || !game) return null;
  return {
    ...post,
    likesCount: db.likes.filter((l) => l.postId === post.id).length,
    savesCount: db.saves.filter((s) => s.postId === post.id).length,
    commentsCount: db.comments.filter((c) => c.postId === post.id).length,
    likedByMe: viewerId ? db.likes.some((l) => l.postId === post.id && l.userId === viewerId) : false,
    savedByMe: viewerId ? db.saves.some((s) => s.postId === post.id && s.userId === viewerId) : false,
    author: buildPublicUser(db, author, viewerId),
    game: buildGameDto(db, game),
  };
}

function addNotification(
  db: LocalDatabase,
  params: { recipientId: string; actorId: string; type: NotificationType; postId?: string; conversationId?: string; commentPreview?: string }
) {
  if (params.recipientId === params.actorId) return;
  const recipient = db.users.find((u) => u.id === params.recipientId);
  if (!recipient) return;
  db.notifications.unshift({
    id: createId('notif'),
    recipientId: params.recipientId,
    actorId: params.actorId,
    type: params.type,
    postId: params.postId,
    conversationId: params.conversationId,
    commentPreview: params.commentPreview?.slice(0, 90),
    read: false,
    createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 200) db.notifications = db.notifications.slice(0, 200);
}

export const localApi = {
  getProviders: async (): Promise<OAuthProviderStatus> => ({
    google: false,
    facebook: false,
    x: false,
    callbackUrl: '',
  }),

  getOAuthUrl: async (): Promise<{ url: string }> => {
    const err = new Error(
      'This APK build is running in standalone offline mode without a connected HTTPS server (RIM_AZUMI_API_BASE_URL). Sign in with email or rebuild the APK connected to your server.'
    ) as Error & { status?: number };
    err.status = 501;
    throw err;
  },

  me: async (): Promise<{ user: CurrentUser | null }> => {
    const db = getDb();
    const user = getActiveUser(db);
    return { user: user ? buildCurrentUser(db, user) : null };
  },

  register: async (body: { email: string; password: string; displayName: string; username?: string }) => {
    const db = getDb();
    const email = body.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
    if (body.password.length < 8) throw new Error('Password must be at least 8 characters long.');
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('An account with this email already exists.');
    }
    const baseUsername = sanitizeUsername(body.username || body.displayName || email.split('@')[0]);
    let username = baseUsername;
    let suffix = 1;
    while (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      username = `${baseUsername}${suffix++}`;
    }
    const salt = createId('salt');
    const digest = await digestPassword(body.password, salt);
    const user: LocalUser = {
      id: createId('usr'),
      email,
      passwordSalt: salt,
      passwordDigest: digest,
      provider: 'email',
      displayName: body.displayName.trim() || username,
      username,
      bio: '',
      avatarUrl: '',
      createdAt: new Date().toISOString(),
      settings: structuredCloneSafe(DEFAULT_SETTINGS),
    };
    db.users.push(user);
    db.activeUserId = user.id;
    saveDb(db);
    return { user: buildCurrentUser(db, user), token: `local_${user.id}` };
  },

  login: async (body: { email: string; password: string }) => {
    const db = getDb();
    const email = body.email.trim().toLowerCase();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !user.passwordSalt || !user.passwordDigest) {
      throw new Error('Invalid email or password.');
    }
    const digest = await digestPassword(body.password, user.passwordSalt);
    if (digest !== user.passwordDigest) {
      throw new Error('Invalid email or password.');
    }
    db.activeUserId = user.id;
    saveDb(db);
    return { user: buildCurrentUser(db, user), token: `local_${user.id}` };
  },

  logout: async () => {
    const db = getDb();
    db.activeUserId = null;
    saveDb(db);
    return { ok: true as const };
  },

  updateMe: async (body: {
    displayName?: string;
    username?: string;
    bio?: string;
    avatarUrl?: string;
    settings?: Partial<UserSettings>;
  }) => {
    const db = getDb();
    const user = requireActiveUser(db);
    if (typeof body.displayName === 'string' && body.displayName.trim()) {
      user.displayName = body.displayName.trim().slice(0, 48);
    }
    if (typeof body.username === 'string' && body.username.trim()) {
      const next = sanitizeUsername(body.username);
      if (db.users.some((u) => u.id !== user.id && u.username.toLowerCase() === next.toLowerCase())) {
        throw new Error('Username is already taken.');
      }
      user.username = next;
    }
    if (typeof body.bio === 'string') user.bio = body.bio.slice(0, 240);
    if (typeof body.avatarUrl === 'string') user.avatarUrl = body.avatarUrl;
    if (body.settings) {
      user.settings = {
        ...user.settings,
        ...body.settings,
        notifications: { ...user.settings.notifications, ...(body.settings.notifications || {}) },
        privacy: { ...user.settings.privacy, ...(body.settings.privacy || {}) },
      };
    }
    saveDb(db);
    return { user: buildCurrentUser(db, user) };
  },

  changePassword: async (body: { currentPassword: string; newPassword: string }) => {
    const db = getDb();
    const user = requireActiveUser(db);
    if (body.newPassword.length < 8) throw new Error('New password must be at least 8 characters long.');
    if (user.passwordSalt && user.passwordDigest) {
      const check = await digestPassword(body.currentPassword, user.passwordSalt);
      if (check !== user.passwordDigest) throw new Error('Current password is incorrect.');
    }
    const salt = createId('salt');
    user.passwordSalt = salt;
    user.passwordDigest = await digestPassword(body.newPassword, salt);
    saveDb(db);
    return { ok: true as const };
  },

  deleteAccount: async () => {
    const db = getDb();
    const user = requireActiveUser(db);
    db.posts = db.posts.filter((p) => p.authorId !== user.id);
    db.comments = db.comments.filter((c) => c.authorId !== user.id);
    db.likes = db.likes.filter((l) => l.userId !== user.id);
    db.saves = db.saves.filter((s) => s.userId !== user.id);
    db.follows = db.follows.filter((f) => f.followerId !== user.id && f.followingId !== user.id);
    db.notifications = db.notifications.filter((n) => n.recipientId !== user.id && n.actorId !== user.id);
    db.users = db.users.filter((u) => u.id !== user.id);
    db.activeUserId = null;
    saveDb(db);
    return { ok: true as const };
  },

  getSuggestedUsers: async (): Promise<{ users: PublicUser[] }> => {
    const db = getDb();
    const viewer = getActiveUser(db);
    const users = db.users
      .filter((u) => u.id !== viewer?.id)
      .map((u) => buildPublicUser(db, u, viewer?.id))
      .sort((a, b) => b.followersCount * 2 + b.postsCount - (a.followersCount * 2 + a.postsCount))
      .slice(0, 20);
    return { users };
  },

  getUserProfile: async (id: string) => {
    const db = getDb();
    const viewer = getActiveUser(db);
    const target = db.users.find((u) => u.id === id);
    if (!target) throw new Error('User not found.');
    const isMe = viewer?.id === target.id;
    const posts = db.posts
      .filter((p) => p.authorId === target.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => buildPostDto(db, p, viewer?.id))
      .filter((p): p is PostItem => p !== null);
    const savedIds = isMe || !target.settings.privacy.privateSaves ? db.saves.filter((s) => s.userId === target.id).map((s) => s.postId) : [];
    const savedPosts = savedIds
      .map((pid) => db.posts.find((p) => p.id === pid))
      .filter((p): p is LocalPost => Boolean(p))
      .map((p) => buildPostDto(db, p, viewer?.id))
      .filter((p): p is PostItem => p !== null);
    const likedIds = db.likes.filter((l) => l.userId === target.id).map((l) => l.postId);
    const likedPosts = likedIds
      .map((pid) => db.posts.find((p) => p.id === pid))
      .filter((p): p is LocalPost => Boolean(p))
      .map((p) => buildPostDto(db, p, viewer?.id))
      .filter((p): p is PostItem => p !== null);
    const collections = (db.collections || [])
      .filter((c) => c.ownerId === target.id && (isMe || !c.isPrivate))
      .map((c) => ({
        ...c,
        postsCount: c.postIds.length,
        previewImages: c.postIds
          .slice(0, 4)
          .map((pid) => db.posts.find((p) => p.id === pid)?.imageUrl)
          .filter((url): url is string => Boolean(url)),
      }));
    return { profile: buildPublicUser(db, target, viewer?.id), posts, savedPosts, likedPosts, collections };
  },

  toggleFollow: async (userId: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    if (me.id === userId) throw new Error('Cannot follow yourself.');
    const idx = db.follows.findIndex((f) => f.followerId === me.id && f.followingId === userId);
    let following = false;
    if (idx >= 0) {
      db.follows.splice(idx, 1);
    } else {
      db.follows.push({ followerId: me.id, followingId: userId, createdAt: new Date().toISOString() });
      following = true;
      addNotification(db, { recipientId: userId, actorId: me.id, type: 'follow' });
    }
    saveDb(db);
    return { following, followersCount: db.follows.filter((f) => f.followingId === userId).length };
  },

  getGames: async () => {
    const db = getDb();
    return { games: db.games.map((g) => buildGameDto(db, g)) };
  },

  createGame: async (body: {
    name: string;
    nameAr?: string;
    genre?: string;
    genreAr?: string;
    description?: string;
    descriptionAr?: string;
    coverUrl?: string;
    accentFrom?: string;
    accentTo?: string;
  }) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const slug = slugifyGameId(body.name);
    let id = slug;
    let i = 1;
    while (db.games.some((g) => g.id === id)) id = `${slug}-${i++}`;
    const game: LocalGame = {
      id,
      slug: id,
      name: body.name.trim(),
      nameAr: (body.nameAr || body.name).trim(),
      genre: (body.genre || 'Gaming').trim(),
      genreAr: (body.genreAr || body.genre || 'ألعاب').trim(),
      description: (body.description || '').trim(),
      descriptionAr: (body.descriptionAr || body.description || '').trim(),
      coverUrl: body.coverUrl || '',
      accentFrom: body.accentFrom || '#7CC6FE',
      accentTo: body.accentTo || '#F6B8CC',
      createdBy: me.id,
      createdAt: new Date().toISOString(),
    };
    db.games.push(game);
    saveDb(db);
    return { game: buildGameDto(db, game) };
  },

  uploadImage: async (dataUrl: string): Promise<{ url: string }> => {
    if (!dataUrl.startsWith('data:image/')) {
      throw new Error('Invalid image format.');
    }
    return { url: dataUrl };
  },

  getPosts: async (params: { gameId?: string; q?: string; tag?: string; sort?: 'latest' | 'trending'; authorId?: string; feed?: FeedMode }) => {
    const db = getDb();
    const viewer = getActiveUser(db);
    const blockedIds = new Set((db.blocks || []).filter((b) => b.blockerId === viewer?.id).map((b) => b.blockedId));
    const hiddenIds = new Set((db.hiddenPosts || []).filter((h) => h.userId === viewer?.id).map((h) => h.postId));
    let items = db.posts.filter((p) => !blockedIds.has(p.authorId) && !hiddenIds.has(p.id));
    if (params.feed === 'following') {
      if (!viewer) return { posts: [] };
      const followingIds = new Set(db.follows.filter((f) => f.followerId === viewer.id).map((f) => f.followingId));
      items = items.filter((p) => followingIds.has(p.authorId));
    }
    if (params.gameId && params.gameId !== 'all') {
      items = items.filter((p) => p.gameId === params.gameId);
    }
    if (params.tag?.trim()) {
      const cleanTag = params.tag.replace(/^#+/, '').trim().toLowerCase();
      items = items.filter((p) => p.hashtags.some((h) => h.replace(/^#+/, '').toLowerCase() === cleanTag));
    }
    if (params.authorId) {
      items = items.filter((p) => p.authorId === params.authorId);
    }
    if (params.q?.trim()) {
      const q = params.q.trim().toLowerCase().replace(/^#/, '');
      items = items.filter((p) => {
        const game = db.games.find((g) => g.id === p.gameId);
        const author = db.users.find((u) => u.id === p.authorId);
        return (
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.hashtags.some((h) => h.toLowerCase().includes(q)) ||
          (game?.name.toLowerCase().includes(q) ?? false) ||
          (game?.nameAr.toLowerCase().includes(q) ?? false) ||
          (author?.displayName.toLowerCase().includes(q) ?? false) ||
          (author?.username.toLowerCase().includes(q) ?? false)
        );
      });
    }
    const mapped = items
      .map((p) => buildPostDto(db, p, viewer?.id))
      .filter((p): p is PostItem => p !== null);
    if (params.sort === 'trending') {
      mapped.sort((a, b) => b.likesCount * 4 + b.savesCount * 5 + b.viewsCount * 0.05 - (a.likesCount * 4 + a.savesCount * 5 + a.viewsCount * 0.05));
    } else {
      mapped.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return { posts: mapped };
  },

  getPostDetail: async (id: string) => {
    const db = getDb();
    const viewer = getActiveUser(db);
    const post = db.posts.find((p) => p.id === id);
    if (!post) throw new Error('Post not found.');
    post.viewsCount += 1;
    saveDb(db);
    const dto = buildPostDto(db, post, viewer?.id);
    if (!dto) throw new Error('Post not found.');
    const comments: CommentItem[] = db.comments
      .filter((c) => c.postId === id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((c) => {
        const author = db.users.find((u) => u.id === c.authorId);
        if (!author) return null;
        return { ...c, author: buildPublicUser(db, author, viewer?.id) };
      })
      .filter((c): c is CommentItem => c !== null);
    return { post: dto, comments };
  },

  createPost: async (body: {
    gameId: string;
    title: string;
    description: string;
    imageUrl: string;
    aspectRatio: number;
    hashtags: string[];
  }) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const now = new Date().toISOString();
    const post: LocalPost = {
      id: createId('post'),
      authorId: me.id,
      gameId: body.gameId,
      title: body.title.trim(),
      description: body.description.trim(),
      imageUrl: body.imageUrl,
      aspectRatio: Math.max(0.6, Math.min(1.75, body.aspectRatio || 1.2)),
      hashtags: body.hashtags.map((h) => h.replace(/^#/, '').trim()).filter(Boolean).slice(0, 10),
      viewsCount: 1,
      createdAt: now,
      updatedAt: now,
    };
    db.posts.unshift(post);
    saveDb(db);
    return { post: buildPostDto(db, post, me.id)! };
  },

  updatePost: async (
    id: string,
    body: { gameId?: string; title?: string; description?: string; hashtags?: string[] }
  ) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const post = db.posts.find((p) => p.id === id);
    if (!post || post.authorId !== me.id) throw new Error('Not authorized to edit this post.');
    if (body.gameId) post.gameId = body.gameId;
    if (typeof body.title === 'string' && body.title.trim()) post.title = body.title.trim();
    if (typeof body.description === 'string') post.description = body.description.trim();
    if (Array.isArray(body.hashtags)) post.hashtags = body.hashtags.map((h) => h.replace(/^#/, '').trim()).filter(Boolean);
    post.updatedAt = new Date().toISOString();
    saveDb(db);
    return { post: buildPostDto(db, post, me.id)! };
  },

  deletePost: async (id: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const post = db.posts.find((p) => p.id === id);
    if (!post || post.authorId !== me.id) throw new Error('Not authorized to delete this post.');
    db.posts = db.posts.filter((p) => p.id !== id);
    db.comments = db.comments.filter((c) => c.postId !== id);
    db.likes = db.likes.filter((l) => l.postId !== id);
    db.saves = db.saves.filter((s) => s.postId !== id);
    saveDb(db);
    return { ok: true as const };
  },

  toggleLike: async (postId: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const post = db.posts.find((p) => p.id === postId);
    if (!post) throw new Error('Post not found.');
    const idx = db.likes.findIndex((l) => l.postId === postId && l.userId === me.id);
    let liked = false;
    if (idx >= 0) {
      db.likes.splice(idx, 1);
    } else {
      db.likes.push({ userId: me.id, postId, createdAt: new Date().toISOString() });
      liked = true;
      addNotification(db, { recipientId: post.authorId, actorId: me.id, type: 'like', postId });
    }
    saveDb(db);
    return { liked, likesCount: db.likes.filter((l) => l.postId === postId).length };
  },

  toggleSave: async (postId: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const post = db.posts.find((p) => p.id === postId);
    if (!post) throw new Error('Post not found.');
    const idx = db.saves.findIndex((s) => s.postId === postId && s.userId === me.id);
    let saved = false;
    if (idx >= 0) {
      db.saves.splice(idx, 1);
    } else {
      db.saves.push({ userId: me.id, postId, createdAt: new Date().toISOString() });
      saved = true;
      addNotification(db, { recipientId: post.authorId, actorId: me.id, type: 'save', postId });
    }
    saveDb(db);
    return { saved, savesCount: db.saves.filter((s) => s.postId === postId).length };
  },

  addComment: async (postId: string, content: string, parentId?: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const post = db.posts.find((p) => p.id === postId);
    if (!post) throw new Error('Post not found.');
    const parent = parentId ? db.comments.find((c) => c.id === parentId && c.postId === postId) : undefined;
    const comment: LocalComment = {
      id: createId('c'),
      postId,
      authorId: me.id,
      parentId: parent?.id,
      content: content.trim().slice(0, 600),
      createdAt: new Date().toISOString(),
    };
    db.comments.push(comment);
    if (parent && parent.authorId !== me.id) {
      addNotification(db, {
        recipientId: parent.authorId,
        actorId: me.id,
        type: 'reply',
        postId,
        commentPreview: comment.content,
      });
    }
    addNotification(db, {
      recipientId: post.authorId,
      actorId: me.id,
      type: 'comment',
      postId,
      commentPreview: comment.content,
    });
    saveDb(db);
    return {
      comment: { ...comment, author: buildPublicUser(db, me, me.id) },
      commentsCount: db.comments.filter((c) => c.postId === postId).length,
    };
  },

  deleteComment: async (commentId: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const c = db.comments.find((item) => item.id === commentId);
    if (!c) throw new Error('Comment not found.');
    const post = db.posts.find((p) => p.id === c.postId);
    if (c.authorId !== me.id && post?.authorId !== me.id) throw new Error('Not authorized.');
    db.comments = db.comments.filter((item) => item.id !== commentId);
    saveDb(db);
    return { ok: true as const, commentsCount: db.comments.filter((item) => item.postId === c.postId).length };
  },

  getNotifications: async () => {
    const db = getDb();
    const me = requireActiveUser(db);
    const notifications: NotificationItem[] = db.notifications
      .filter((n) => n.recipientId === me.id)
      .map((n) => {
        const actor = db.users.find((u) => u.id === n.actorId);
        if (!actor) return null;
        return {
          ...n,
          actor: buildPublicUser(db, actor, me.id),
        };
      })
      .filter((n): n is NotificationItem => n !== null);
    return {
      notifications,
      unreadCount: notifications.filter((n) => !n.read).length,
    };
  },

  markNotificationRead: async (id: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const item = db.notifications.find((n) => n.id === id && n.recipientId === me.id);
    if (item) item.read = true;
    saveDb(db);
    return { ok: true as const };
  },

  markAllNotificationsRead: async () => {
    const db = getDb();
    const me = requireActiveUser(db);
    db.notifications.forEach((n) => {
      if (n.recipientId === me.id) n.read = true;
    });
    saveDb(db);
    return { ok: true as const };
  },

  getBlockedUsers: async (): Promise<{ users: PublicUser[] }> => {
    const db = getDb();
    const me = requireActiveUser(db);
    const users = (db.blocks || [])
      .filter((b) => b.blockerId === me.id)
      .map((b) => db.users.find((u) => u.id === b.blockedId))
      .filter((u): u is LocalUser => Boolean(u))
      .map((u) => buildPublicUser(db, u, me.id));
    return { users };
  },

  toggleBlock: async (userId: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    if (!db.blocks) db.blocks = [];
    const idx = db.blocks.findIndex((b) => b.blockerId === me.id && b.blockedId === userId);
    let blocked = false;
    if (idx >= 0) db.blocks.splice(idx, 1);
    else {
      db.blocks.push({ blockerId: me.id, blockedId: userId, createdAt: new Date().toISOString() });
      blocked = true;
    }
    saveDb(db);
    return { blocked };
  },

  toggleHidePost: async (postId: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    if (!db.hiddenPosts) db.hiddenPosts = [];
    const idx = db.hiddenPosts.findIndex((h) => h.userId === me.id && h.postId === postId);
    let hidden = false;
    if (idx >= 0) db.hiddenPosts.splice(idx, 1);
    else {
      db.hiddenPosts.push({ userId: me.id, postId, createdAt: new Date().toISOString() });
      hidden = true;
    }
    saveDb(db);
    return { hidden };
  },

  submitReport: async (body: { targetType: 'post' | 'user'; targetId: string; reason: string; details?: string }) => {
    const db = getDb();
    const me = requireActiveUser(db);
    if (!db.reports) db.reports = [];
    const report: ReportItem = {
      id: createId('rpt'),
      reporterId: me.id,
      targetType: body.targetType,
      targetId: body.targetId,
      reason: body.reason,
      details: body.details || '',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    db.reports.unshift(report);
    saveDb(db);
    return { report };
  },

  getCollections: async (ownerId?: string): Promise<{ collections: CollectionItem[] }> => {
    const db = getDb();
    const viewer = getActiveUser(db);
    const targetOwner = ownerId || viewer?.id || '';
    const isOwner = targetOwner === viewer?.id;
    const collections = (db.collections || [])
      .filter((c) => c.ownerId === targetOwner && (isOwner || !c.isPrivate))
      .map((c) => ({
        ...c,
        postsCount: c.postIds.filter((pid) => db.posts.some((p) => p.id === pid)).length,
        previewImages: c.postIds
          .map((pid) => db.posts.find((p) => p.id === pid)?.imageUrl)
          .filter((x): x is string => Boolean(x))
          .slice(0, 4),
      }));
    return { collections };
  },

  getCollectionDetail: async (id: string) => {
    const db = getDb();
    const viewer = getActiveUser(db);
    const col = (db.collections || []).find((c) => c.id === id);
    if (!col) throw new Error('Collection not found.');
    const posts = col.postIds
      .map((pid) => db.posts.find((p) => p.id === pid))
      .filter((p): p is LocalPost => Boolean(p))
      .map((p) => buildPostDto(db, p, viewer?.id))
      .filter((p): p is PostItem => p !== null);
    return { collection: { ...col, postsCount: posts.length }, posts };
  },

  createCollection: async (body: { name: string; description?: string; isPrivate?: boolean; postId?: string }) => {
    const db = getDb();
    const me = requireActiveUser(db);
    if (!db.collections) db.collections = [];
    const now = new Date().toISOString();
    const postIds = body.postId ? [body.postId] : [];
    const collection: CollectionItem = {
      id: createId('col'),
      ownerId: me.id,
      name: body.name.trim(),
      description: (body.description || '').trim(),
      isPrivate: Boolean(body.isPrivate),
      postIds,
      postsCount: postIds.length,
      previewImages: postIds
        .map((pid) => db.posts.find((p) => p.id === pid)?.imageUrl)
        .filter((x): x is string => Boolean(x)),
      createdAt: now,
      updatedAt: now,
    };
    db.collections.unshift(collection);
    saveDb(db);
    return { collection };
  },

  updateCollection: async (id: string, body: { name?: string; description?: string; isPrivate?: boolean }) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const col = (db.collections || []).find((c) => c.id === id && c.ownerId === me.id);
    if (!col) throw new Error('Collection not found.');
    if (typeof body.name === 'string' && body.name.trim()) col.name = body.name.trim();
    if (typeof body.description === 'string') col.description = body.description.trim();
    if (typeof body.isPrivate === 'boolean') col.isPrivate = body.isPrivate;
    col.updatedAt = new Date().toISOString();
    saveDb(db);
    return { collection: { ...col, postsCount: col.postIds.length } };
  },

  deleteCollection: async (id: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    db.collections = (db.collections || []).filter((c) => !(c.id === id && c.ownerId === me.id));
    saveDb(db);
    return { ok: true as const };
  },

  toggleCollectionPost: async (collectionId: string, postId: string) => {
    const db = getDb();
    const me = requireActiveUser(db);
    const col = (db.collections || []).find((c) => c.id === collectionId && c.ownerId === me.id);
    if (!col) throw new Error('Collection not found.');
    const idx = col.postIds.indexOf(postId);
    let added = false;
    if (idx >= 0) col.postIds.splice(idx, 1);
    else {
      col.postIds.unshift(postId);
      added = true;
    }
    col.updatedAt = new Date().toISOString();
    saveDb(db);
    return { added, postIds: col.postIds, postsCount: col.postIds.length };
  },

  getTrendingHashtags: async (): Promise<{ hashtags: HashtagStat[] }> => {
    const db = getDb();
    const map = new Map<string, { tag: string; postsCount: number; sampleImageUrl: string; gameIds: Set<string> }>();
    for (const p of db.posts) {
      for (const raw of p.hashtags || []) {
        const clean = raw.replace(/^#+/, '').trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        const prev = map.get(key);
        if (prev) {
          prev.postsCount += 1;
          prev.gameIds.add(p.gameId);
        } else {
          map.set(key, { tag: clean, postsCount: 1, sampleImageUrl: p.imageUrl, gameIds: new Set([p.gameId]) });
        }
      }
    }
    return {
      hashtags: Array.from(map.values())
        .sort((a, b) => b.postsCount - a.postsCount)
        .map((x) => ({ tag: x.tag, postsCount: x.postsCount, sampleImageUrl: x.sampleImageUrl, gameIds: Array.from(x.gameIds) })),
    };
  },

  suggestHashtags: async (gameId: string, q = ''): Promise<{ suggestions: string[] }> => {
    const defaults: Record<string, string[]> = {
      minecraft: ['Minecraft', 'Shaders', 'Build', 'Survival', 'Aesthetic'],
      'free-fire': ['FreeFire', 'Booyah', 'Squad', 'Clutch', 'Headshot'],
      'pubg-mobile': ['PUBGMobile', 'ChickenDinner', 'Sniper', 'Erangel'],
      'genshin-impact': ['GenshinImpact', 'Teyvat', 'Photography', 'Scenery'],
      roblox: ['Roblox', 'Showcase', 'Build', 'Aesthetic'],
      fortnite: ['Fortnite', 'VictoryRoyale', 'Creative', 'Skins'],
      'call-of-duty': ['CallOfDuty', 'CODM', 'Ranked', 'Sniper'],
    };
    const pool = defaults[gameId] || ['Gaming', 'Screenshot', 'Highlight', 'Aesthetic'];
    const cleanQ = q.replace(/^#+/, '').trim().toLowerCase();
    return { suggestions: pool.filter((t) => (!cleanQ ? true : t.toLowerCase().includes(cleanQ))) };
  },

  smartSearch: async (q: string): Promise<SearchResults> => {
    const db = getDb();
    const viewer = getActiveUser(db);
    const clean = q.trim().toLowerCase();
    const tagQ = clean.replace(/^#+/, '');
    const activeUsers = db.users.map((u) => buildPublicUser(db, u, viewer?.id)).slice(0, 8);
    const hashtags = (await localApi.getTrendingHashtags()).hashtags.filter((h) =>
      !tagQ ? true : h.tag.toLowerCase().includes(tagQ)
    );
    if (!clean) {
      return {
        query: '',
        users: activeUsers,
        games: db.games.map((g) => buildGameDto(db, g)).slice(0, 8),
        posts: [],
        hashtags: hashtags.slice(0, 12),
        activeUsers,
      };
    }
    const users = db.users
      .filter((u) => u.displayName.toLowerCase().includes(clean) || u.username.toLowerCase().includes(tagQ))
      .map((u) => buildPublicUser(db, u, viewer?.id));
    const games = db.games
      .filter((g) => g.name.toLowerCase().includes(clean) || g.nameAr.toLowerCase().includes(clean))
      .map((g) => buildGameDto(db, g));
    const posts = (await localApi.getPosts({ q: clean })).posts;
    return { query: clean, users, games, posts, hashtags, activeUsers };
  },
};
