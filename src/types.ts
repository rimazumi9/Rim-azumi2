export type Language =
  | 'ar'
  | 'en'
  | 'ja'
  | 'fr'
  | 'es'
  | 'de'
  | 'pt'
  | 'ko'
  | 'zh'
  | 'tr'
  | 'ru'
  | 'hi';

export interface LanguageOption {
  code: Language;
  nativeName: string;
  englishName: string;
  dir: 'rtl' | 'ltr';
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', dir: 'rtl' },
  { code: 'en', nativeName: 'English', englishName: 'English', dir: 'ltr' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', dir: 'ltr' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', dir: 'ltr' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', dir: 'ltr' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr' },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', dir: 'ltr' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', dir: 'ltr' },
  { code: 'zh', nativeName: '中文', englishName: 'Chinese', dir: 'ltr' },
  { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', dir: 'ltr' },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', dir: 'ltr' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', dir: 'ltr' },
];

export type FeedMode = 'forYou' | 'following' | 'explore';
export type ThemeMode = 'light' | 'dark' | 'system';
export type GlassIntensity = 'subtle' | 'standard' | 'rich';
export type FontPreset = 'default' | 'royal' | 'mystic' | 'dreamy';
export type UserRole = 'user' | 'moderator' | 'admin';
export type MessageStatus = 'sent' | 'delivered' | 'read';
export type ReportStatus = 'pending' | 'reviewed' | 'resolved' | 'dismissed';
export type VerificationStatus = 'pending' | 'approved' | 'rejected';

export interface FontPresetOption {
  id: FontPreset;
  labelEn: string;
  labelAr: string;
  labelJa: string;
  sampleEn: string;
  sampleAr: string;
}

export const FONT_PRESETS: FontPresetOption[] = [
  { id: 'default', labelEn: 'RIM Default', labelAr: 'الافتراضي', labelJa: 'デフォルト', sampleEn: 'RIM AZUMI', sampleAr: 'ريم أزومي' },
  { id: 'royal', labelEn: 'Royal Fantasy', labelAr: 'فانتازيا ملكي', labelJa: 'ロイヤル', sampleEn: 'RIM AZUMI', sampleAr: 'ريم أزومي' },
  { id: 'mystic', labelEn: 'Mystic Serif', labelAr: 'سحري كلاسيكي', labelJa: 'ミスティック', sampleEn: 'RIM AZUMI', sampleAr: 'ريم أزومي' },
  { id: 'dreamy', labelEn: 'Dreamy Soft', labelAr: 'حالم ناعم', labelJa: 'ドリーミー', sampleEn: 'RIM AZUMI', sampleAr: 'ريم أزومي' },
];

export interface NotificationSettings {
  likes: boolean;
  comments: boolean;
  follows: boolean;
  messages?: boolean;
  mentions?: boolean;
  replies?: boolean;
}

export interface PrivacySettings {
  privateSaves: boolean;
  showActivity: boolean;
  allowMessages?: 'everyone' | 'following' | 'none';
}

export interface UserSettings {
  language: Language;
  theme: ThemeMode;
  glassIntensity: GlassIntensity;
  fontStyle?: FontPreset;
  notifications: NotificationSettings;
  privacy: PrivacySettings;
}

export interface PublicUser {
  id: string;
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string;
  provider: 'email' | 'google' | 'facebook' | 'x';
  role?: UserRole;
  verified?: boolean;
  verifiedPermanent?: boolean;
  isFounder?: boolean;
  founderTitle?: 'FOUNDER';
  founderActivatedAt?: string;
  banned?: boolean;
  banReason?: string;
  isOnline?: boolean;
  email?: string;
  createdAt: string;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  isFollowing?: boolean;
  isBlockedByMe?: boolean;
  isPrivateSaves?: boolean;
  allowMessages?: 'everyone' | 'following' | 'none';
}

export interface CurrentUser extends PublicUser {
  email: string;
  settings: UserSettings;
  unreadNotificationsCount: number;
  unreadMessagesCount?: number;
}

export interface GameCategory {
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
  postsCount: number;
  createdBy: string;
  createdAt: string;
}

export interface PostItem {
  id: string;
  authorId: string;
  gameId: string;
  title: string;
  description: string;
  imageUrl: string;
  aspectRatio: number; // height / width ratio for clean masonry reservations
  hashtags: string[];
  likesCount: number;
  savesCount: number;
  commentsCount: number;
  viewsCount: number;
  createdAt: string;
  updatedAt: string;
  author: PublicUser;
  game: GameCategory;
  likedByMe: boolean;
  savedByMe: boolean;
}

export interface CommentItem {
  id: string;
  postId: string;
  authorId: string;
  parentId?: string;
  content: string;
  createdAt: string;
  author: PublicUser;
}

export type NotificationType =
  | 'like'
  | 'save'
  | 'comment'
  | 'reply'
  | 'follow'
  | 'message'
  | 'mention'
  | 'verification';

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId: string;
  type: NotificationType;
  postId?: string;
  conversationId?: string;
  commentPreview?: string;
  read: boolean;
  createdAt: string;
  actor: PublicUser;
  postTitle?: string;
  postImageUrl?: string;
}

export interface MessageItem {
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

export interface ConversationItem {
  id: string;
  participant: PublicUser;
  lastMessage: MessageItem | null;
  lastMessageAt: string;
  unreadCount: number;
  isBlockedByMe: boolean;
  isBlockedEitherWay: boolean;
  createdAt: string;
}

export interface CollectionItem {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  isPrivate: boolean;
  postIds: string[];
  postsCount: number;
  previewImages?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface HashtagStat {
  tag: string;
  postsCount: number;
  sampleImageUrl: string;
  gameIds: string[];
}

export interface SearchResults {
  query: string;
  users: PublicUser[];
  games: GameCategory[];
  posts: PostItem[];
  hashtags: HashtagStat[];
  activeUsers: PublicUser[];
}

export interface SessionInfo {
  id: string;
  deviceName: string;
  userAgent: string;
  createdAt: string;
  lastActiveAt: string;
  isCurrent: boolean;
}

export interface ReportItem {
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
  reporter?: PublicUser | null;
  targetPostTitle?: string;
  targetPostImageUrl?: string;
  targetUsername?: string;
  targetDisplayName?: string;
}

export interface VerificationRequestItem {
  id: string;
  userId: string;
  reason: string;
  socialProofUrl: string;
  status: VerificationStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  actionNote?: string;
  createdAt: string;
  user?: PublicUser | null;
}

export interface ActivityLogItem {
  id: string;
  actorId: string;
  actorUsername: string;
  actorDisplayName: string;
  action: string;
  targetType?: string;
  targetId?: string;
  meta?: string;
  createdAt: string;
}

export interface BackupFileInfo {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  usersCount: number;
  postsCount: number;
  messagesCount: number;
}

export interface AdminStats {
  usersTotal: number;
  usersNew24h: number;
  usersNew7d: number;
  verifiedUsers: number;
  bannedUsers: number;
  postsTotal: number;
  postsNew24h: number;
  commentsTotal: number;
  messagesTotal: number;
  pendingReports: number;
  pendingVerifications: number;
  backupsCount: number;
}

export interface AdminStatus {
  role: UserRole;
  canAccess: boolean;
  setupNeeded: boolean;
  envPasscodeRequired: boolean;
}

export interface FounderStatus {
  canShowActivation: boolean;
  alreadyActivated: boolean;
  isCurrentUserFounder: boolean;
  founderTitle?: 'FOUNDER';
  activatedAt?: string;
}

export interface OAuthProviderStatus {
  google: boolean;
  facebook: boolean;
  x: boolean;
  emailVerification?: boolean;
  callbackUrl: string;
  androidCallbackUrl?: string;
}

export type TabId = 'home' | 'explore' | 'messages' | 'notifications' | 'profile';
