import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type UserRole = 'user' | 'moderator' | 'admin';
export type ThemeMode = 'light' | 'dark' | 'system';
export type MessageStatus = 'sent' | 'delivered' | 'read';
export type ReportStatus = 'pending' | 'reviewed' | 'resolved' | 'dismissed';
export type VerificationStatus = 'pending' | 'approved' | 'rejected';

export interface StoredUser {
  id: string;
  email: string;
  passwordHash: string | null;
  provider: 'email' | 'google' | 'facebook' | 'x';
  providerSubject?: string;
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string;
  role: UserRole;
  verified: boolean;
  verifiedPermanent?: boolean;
  emailVerified?: boolean;
  emailVerifiedAt?: string;
  isFounder?: boolean;
  founderTitle?: 'FOUNDER';
  founderActivatedAt?: string;
  banned: boolean;
  banReason?: string;
  createdAt: string;
  settings: {
    language: 'ar' | 'en' | 'ja' | 'fr' | 'es' | 'de' | 'pt' | 'ko' | 'zh' | 'tr' | 'ru' | 'hi';
    theme: ThemeMode;
    glassIntensity: 'subtle' | 'standard' | 'rich';
    notifications: {
      likes: boolean;
      comments: boolean;
      follows: boolean;
      messages: boolean;
      mentions: boolean;
      replies: boolean;
    };
    privacy: {
      privateSaves: boolean;
      showActivity: boolean;
      allowMessages: 'everyone' | 'following' | 'none';
    };
  };
}

export interface StoredSession {
  id: string;
  tokenHash: string;
  userId: string;
  deviceName: string;
  userAgent: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: number;
}

export interface StoredGame {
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

export interface StoredPost {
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

export interface StoredComment {
  id: string;
  postId: string;
  authorId: string;
  parentId?: string;
  content: string;
  createdAt: string;
}

export interface StoredLike {
  userId: string;
  postId: string;
  createdAt: string;
}

export interface StoredSave {
  userId: string;
  postId: string;
  createdAt: string;
}

export interface StoredFollow {
  followerId: string;
  followingId: string;
  createdAt: string;
}

export interface StoredNotification {
  id: string;
  recipientId: string;
  actorId: string;
  type: 'like' | 'save' | 'comment' | 'reply' | 'follow' | 'message' | 'mention' | 'verification';
  postId?: string;
  conversationId?: string;
  commentPreview?: string;
  read: boolean;
  createdAt: string;
}

export interface StoredConversation {
  id: string;
  participantIds: [string, string];
  lastMessageAt: string;
  createdAt: string;
}

export interface StoredMessage {
  id: string;
  conversationId: string;
  senderId: string;
  recipientId: string;
  text: string;
  imageUrl?: string;
  status: MessageStatus;
  createdAt: string;
  deliveredAt?: string;
  readAt?: string;
}

export interface StoredBlock {
  blockerId: string;
  blockedId: string;
  createdAt: string;
}

export interface StoredHiddenPost {
  userId: string;
  postId: string;
  createdAt: string;
}

export interface StoredExternalLink {
  id: string;
  url: string;
  title: string;
  note?: string;
  source: 'pinterest';
  createdAt: string;
}

export interface StoredCollection {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  isPrivate: boolean;
  postIds: string[];
  externalLinks?: StoredExternalLink[];
  createdAt: string;
  updatedAt: string;
}

export interface StoredReport {
  id: string;
  reporterId: string;
  targetType: 'post' | 'user';
  targetId: string;
  reason: string;
  details: string;
  status: ReportStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  actionNote?: string;
  createdAt: string;
}

export interface StoredVerificationRequest {
  id: string;
  userId: string;
  reason: string;
  socialProofUrl: string;
  status: VerificationStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  actionNote?: string;
  createdAt: string;
}

export interface StoredPasswordReset {
  id: string;
  userId: string;
  codeHash: string;
  expiresAt: number;
  usedAt?: string;
  createdAt: string;
}

export interface StoredPendingSignup {
  id: string;
  email: string;
  displayName: string;
  username: string;
  passwordHash: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
  maxAttempts: number;
  resendAvailableAt: number;
  usedAt?: string;
  createdAt: string;
}

export interface StoredActivityLog {
  id: string;
  actorId: string;
  action: string;
  targetType?: string;
  targetId?: string;
  meta?: string;
  createdAt: string;
}

export interface StoredAdminMeta {
  setupClaimed: boolean;
  passwordHash: string | null;
}

export interface StoredFounderActivation {
  codeHash: string | null;
  used: boolean;
  createdAt?: string;
  activatedUserId?: string;
  activatedUsername?: string;
  activatedEmail?: string;
  activatedAt?: string;
  boundUserId?: string;
  boundEmail?: string;
}

export interface DatabaseSchema {
  version: number;
  users: StoredUser[];
  sessions: StoredSession[];
  games: StoredGame[];
  posts: StoredPost[];
  comments: StoredComment[];
  likes: StoredLike[];
  saves: StoredSave[];
  follows: StoredFollow[];
  notifications: StoredNotification[];
  conversations: StoredConversation[];
  messages: StoredMessage[];
  blocks: StoredBlock[];
  hiddenPosts: StoredHiddenPost[];
  collections: StoredCollection[];
  reports: StoredReport[];
  verificationRequests: StoredVerificationRequest[];
  passwordResets: StoredPasswordReset[];
  pendingSignups: StoredPendingSignup[];
  activityLogs: StoredActivityLog[];
  adminMeta: StoredAdminMeta;
  founderActivation: StoredFounderActivation;
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const DB_PATH = path.resolve(DATA_DIR, 'rim-azumi-db.json');
const MAX_BACKUPS = 15;

export const OFFICIAL_GAME_ICONS: Record<string, string> = {
  minecraft: '/src/assets/game-icons/minecraft.png',
  'free-fire': '/src/assets/game-icons/free-fire.png',
  'pubg-mobile': '/src/assets/game-icons/pubg-mobile.png',
  'genshin-impact': '/src/assets/game-icons/genshin-impact.png',
  roblox: '/src/assets/game-icons/roblox.png',
  fortnite: '/src/assets/game-icons/fortnite.png',
  'call-of-duty': '/src/assets/game-icons/call-of-duty.jpg',
};

const DEMO_EMAIL_SUFFIX = '@creators.rimazumi.local';

function isDemoUser(user: StoredUser): boolean {
  return (
    user.email.toLowerCase().endsWith(DEMO_EMAIL_SUFFIX) ||
    user.id === 'creator_luna' ||
    user.id === 'creator_reem' ||
    user.id === 'creator_omar' ||
    user.id === 'creator_sara'
  );
}

function createSeedDatabase(): DatabaseSchema {
  const baseDate = '2026-01-01T00:00:00.000Z';

  const games: StoredGame[] = [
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
    version: 4,
    users: [],
    sessions: [],
    games,
    posts: [],
    comments: [],
    likes: [],
    saves: [],
    follows: [],
    notifications: [],
    conversations: [],
    messages: [],
    blocks: [],
    hiddenPosts: [],
    collections: [],
    reports: [],
    verificationRequests: [],
    passwordResets: [],
    pendingSignups: [],
    activityLogs: [],
    adminMeta: {
      setupClaimed: false,
      passwordHash: null,
    },
    founderActivation: {
      codeHash: null,
      used: false,
    },
  };
}

let cachedDb: DatabaseSchema | null = null;

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

function normalizeDatabase(parsed: DatabaseSchema): { db: DatabaseSchema; migrated: boolean } {
  let migrated = false;

  // Safely strip demo creator accounts and their seeded records while preserving all real user data
  const demoUserIds = new Set(parsed.users.filter(isDemoUser).map((u) => u.id));
  if (demoUserIds.size > 0) {
    parsed.users = parsed.users.filter((u) => !demoUserIds.has(u.id));
    const removedPostIds = new Set(parsed.posts.filter((p) => demoUserIds.has(p.authorId)).map((p) => p.id));
    parsed.posts = parsed.posts.filter((p) => !demoUserIds.has(p.authorId));
    parsed.comments = (parsed.comments || []).filter(
      (c) => !demoUserIds.has(c.authorId) && !removedPostIds.has(c.postId)
    );
    parsed.likes = (parsed.likes || []).filter(
      (l) => !demoUserIds.has(l.userId) && !removedPostIds.has(l.postId)
    );
    parsed.saves = (parsed.saves || []).filter(
      (s) => !demoUserIds.has(s.userId) && !removedPostIds.has(s.postId)
    );
    parsed.follows = (parsed.follows || []).filter(
      (f) => !demoUserIds.has(f.followerId) && !demoUserIds.has(f.followingId)
    );
    parsed.notifications = (parsed.notifications || []).filter(
      (n) =>
        !demoUserIds.has(n.recipientId) &&
        !demoUserIds.has(n.actorId) &&
        (!n.postId || !removedPostIds.has(n.postId))
    );
    migrated = true;
  }

  // Remove any lingering orphan posts pointing to deleted bundled demo images
  const beforePosts = parsed.posts.length;
  parsed.posts = parsed.posts.filter((p) => !p.imageUrl?.startsWith('/src/assets/images/'));
  if (parsed.posts.length !== beforePosts) migrated = true;

  // Upgrade built-in games to official Google Play icons
  for (const g of parsed.games) {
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

  // Ensure all built-in games exist
  const seedGames = createSeedDatabase().games;
  for (const sg of seedGames) {
    if (!parsed.games.some((g) => g.id === sg.id)) {
      parsed.games.push(sg);
      migrated = true;
    }
  }

  // Additive v3 user field defaults (never deletes or alters real user data)
  for (const u of parsed.users) {
    if (!u.role) {
      u.role = 'user';
      migrated = true;
    }
    if (typeof u.verified !== 'boolean') {
      u.verified = false;
      migrated = true;
    }
    if (u.isFounder || u.verifiedPermanent) {
      if (!u.verified) {
        u.verified = true;
        migrated = true;
      }
      if (!u.verifiedPermanent) {
        u.verifiedPermanent = true;
        migrated = true;
      }
      if (u.isFounder && !u.founderTitle) {
        u.founderTitle = 'FOUNDER';
        migrated = true;
      }
    }
    if (typeof u.banned !== 'boolean') {
      u.banned = false;
      migrated = true;
    }
    if (!u.settings.notifications) {
      u.settings.notifications = {
        likes: true,
        comments: true,
        follows: true,
        messages: true,
        mentions: true,
        replies: true,
      };
      migrated = true;
    } else {
      if (typeof u.settings.notifications.messages !== 'boolean') {
        u.settings.notifications.messages = true;
        migrated = true;
      }
      if (typeof u.settings.notifications.mentions !== 'boolean') {
        u.settings.notifications.mentions = true;
        migrated = true;
      }
      if (typeof u.settings.notifications.replies !== 'boolean') {
        u.settings.notifications.replies = true;
        migrated = true;
      }
    }
    if (!u.settings.privacy) {
      u.settings.privacy = { privateSaves: false, showActivity: true, allowMessages: 'everyone' };
      migrated = true;
    } else if (!u.settings.privacy.allowMessages) {
      u.settings.privacy.allowMessages = 'everyone';
      migrated = true;
    }
  }

  // Additive v3 session metadata defaults
  parsed.sessions = parsed.sessions || [];
  for (const s of parsed.sessions) {
    if (!s.id) {
      s.id = createId('ses');
      migrated = true;
    }
    if (!s.deviceName) {
      s.deviceName = 'Web / Mobile Browser';
      migrated = true;
    }
    if (!s.userAgent) {
      s.userAgent = '';
      migrated = true;
    }
    if (!s.lastActiveAt) {
      s.lastActiveAt = s.createdAt || new Date().toISOString();
      migrated = true;
    }
  }

  // Additive v3 collections
  const ensureArray = <K extends keyof DatabaseSchema>(key: K) => {
    if (!Array.isArray(parsed[key])) {
      (parsed as unknown as Record<string, unknown>)[key as string] = [];
      migrated = true;
    }
  };
  ensureArray('comments');
  ensureArray('likes');
  ensureArray('saves');
  ensureArray('follows');
  ensureArray('notifications');
  ensureArray('conversations');
  ensureArray('messages');
  ensureArray('blocks');
  ensureArray('hiddenPosts');
  ensureArray('collections');
  ensureArray('reports');
  ensureArray('verificationRequests');
  ensureArray('passwordResets');
  ensureArray('pendingSignups');
  ensureArray('activityLogs');

  if (!parsed.adminMeta || typeof parsed.adminMeta !== 'object') {
    parsed.adminMeta = { setupClaimed: false, passwordHash: null };
    migrated = true;
  }

  if (!parsed.founderActivation || typeof parsed.founderActivation !== 'object') {
    parsed.founderActivation = { codeHash: null, used: false };
    migrated = true;
  } else {
    if (typeof parsed.founderActivation.used !== 'boolean') {
      parsed.founderActivation.used = Boolean(parsed.founderActivation.activatedUserId);
      migrated = true;
    }
    if (parsed.founderActivation.codeHash !== null && typeof parsed.founderActivation.codeHash !== 'string') {
      parsed.founderActivation.codeHash = null;
      migrated = true;
    }
  }

  if ((parsed.version || 1) < 4) {
    parsed.version = 4;
    migrated = true;
  }

  return { db: parsed, migrated };
}

export function getDb(): DatabaseSchema {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseSchema;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.posts) && Array.isArray(parsed.games)) {
        const { db, migrated } = normalizeDatabase(parsed);
        cachedDb = db;
        if (migrated) saveDb(cachedDb);
        return cachedDb;
      }
    } catch (err) {
      console.error('Failed to read DB file, recreating:', err);
    }
  }
  cachedDb = createSeedDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: DatabaseSchema = getDb()): void {
  ensureDirs();
  const tmpPath = `${DB_PATH}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function logActivity(params: {
  actorId: string;
  action: string;
  targetType?: string;
  targetId?: string;
  meta?: string;
}): void {
  const db = getDb();
  db.activityLogs.unshift({
    id: createId('log'),
    actorId: params.actorId,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    meta: params.meta?.slice(0, 200),
    createdAt: new Date().toISOString(),
  });
  if (db.activityLogs.length > 500) {
    db.activityLogs = db.activityLogs.slice(0, 500);
  }
}

export interface BackupFileInfo {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  usersCount: number;
  postsCount: number;
  messagesCount: number;
}

export function createBackup(reason = 'manual'): BackupFileInfo {
  ensureDirs();
  const db = getDb();
  const safeReason = reason.replace(/[^a-z0-9_-]/gi, '').slice(0, 16) || 'manual';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `rim-azumi-backup-${stamp}-${safeReason}.json`;
  const targetPath = path.resolve(BACKUPS_DIR, fileName);
  if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Invalid backup path');
  }
  const payload = JSON.stringify(db, null, 2);
  const tmpPath = `${targetPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, payload, 'utf-8');
  fs.renameSync(tmpPath, targetPath);

  // Retain only MAX_BACKUPS newest files
  const entries = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => /^rim-azumi-backup-[a-zA-Z0-9_-]+\.json$/.test(f))
    .map((f) => {
      const full = path.resolve(BACKUPS_DIR, f);
      return { f, mtime: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);
  for (const old of entries.slice(MAX_BACKUPS)) {
    const oldPath = path.resolve(BACKUPS_DIR, old.f);
    if (oldPath.startsWith(BACKUPS_DIR + path.sep) && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  return {
    fileName,
    sizeBytes: Buffer.byteLength(payload, 'utf-8'),
    createdAt: new Date().toISOString(),
    usersCount: db.users.length,
    postsCount: db.posts.length,
    messagesCount: db.messages.length,
  };
}

export function listBackups(): BackupFileInfo[] {
  ensureDirs();
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => /^rim-azumi-backup-[a-zA-Z0-9_-]+\.json$/.test(f))
    .map((fileName) => {
      const full = path.resolve(BACKUPS_DIR, fileName);
      if (!full.startsWith(BACKUPS_DIR + path.sep)) return null;
      try {
        const stat = fs.statSync(full);
        const parsed = JSON.parse(fs.readFileSync(full, 'utf-8')) as Partial<DatabaseSchema>;
        return {
          fileName,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
          usersCount: Array.isArray(parsed.users) ? parsed.users.length : 0,
          postsCount: Array.isArray(parsed.posts) ? parsed.posts.length : 0,
          messagesCount: Array.isArray(parsed.messages) ? parsed.messages.length : 0,
        };
      } catch {
        return null;
      }
    })
    .filter((x): x is BackupFileInfo => Boolean(x))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return files;
}

export function restoreBackup(fileName: string): BackupFileInfo {
  ensureDirs();
  const safeName = path.basename(fileName || '');
  if (!/^rim-azumi-backup-[a-zA-Z0-9_-]+\.json$/.test(safeName)) {
    throw new Error('INVALID_BACKUP_NAME');
  }
  const sourcePath = path.resolve(BACKUPS_DIR, safeName);
  if (!sourcePath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(sourcePath)) {
    throw new Error('BACKUP_NOT_FOUND');
  }
  const raw = fs.readFileSync(sourcePath, 'utf-8');
  const parsed = JSON.parse(raw) as DatabaseSchema;
  if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.games) || !Array.isArray(parsed.posts)) {
    throw new Error('CORRUPT_BACKUP');
  }
  // Always snapshot current DB before restoring so nothing is ever lost irreversibly
  createBackup('pre-restore');
  const { db } = normalizeDatabase(parsed);
  cachedDb = db;
  saveDb(cachedDb);
  const stat = fs.statSync(sourcePath);
  return {
    fileName: safeName,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString(),
    usersCount: db.users.length,
    postsCount: db.posts.length,
    messagesCount: db.messages.length,
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function slugifyGameId(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (base.length >= 2) return base.slice(0, 40);
  return `game-${crypto.randomBytes(4).toString('hex')}`;
}

export function sanitizeUsername(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
  return cleaned.length >= 3 ? cleaned : `player_${crypto.randomBytes(3).toString('hex')}`;
}
