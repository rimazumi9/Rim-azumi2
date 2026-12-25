import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Home,
  Search,
  Plus,
  Bell,
  User as UserIcon,
  X,
  ArrowRight,
  ArrowLeft,
  Flame,
  Clock,
  Gamepad2,
  LayoutGrid,
  MessageCircle,
  Hash,
} from 'lucide-react';
import { api, getSessionToken } from './api';
import { getLanguageDir, getTranslations } from './i18n';
import {
  shareTextNatively,
  showBrowserOrNativeNotification,
} from './utils/platform';
import { realtimeClient } from './utils/realtime';
import {
  SUPPORTED_LANGUAGES,
  type CollectionItem,
  type CurrentUser,
  type FeedMode,
  type FontPreset,
  type GameCategory,
  type GlassIntensity,
  type Language,
  type NotificationItem,
  type PostItem,
  type PublicUser,
  type TabId,
  type ThemeMode,
} from './types';
import { BrandLogoMark } from './components/BrandMark';
import { Avatar } from './components/Avatar';
import { LaunchScreen } from './components/LaunchScreen';
import { AuthModal } from './components/AuthModal';
import { MasonryPostCard } from './components/MasonryPostCard';
import { PostDetailModal } from './components/PostDetailModal';
import { ExploreView } from './components/ExploreView';
import { AddGameModal } from './components/AddGameModal';
import { PublishModal } from './components/PublishModal';
import { NotificationsView } from './components/NotificationsView';
import { ProfileView } from './components/ProfileView';
import { SettingsModal } from './components/SettingsModal';
import { MessagesView } from './components/MessagesView';
import { SmartSearchModal } from './components/SmartSearchModal';
import { HashtagView } from './components/HashtagView';
import { CollectionsModal } from './components/CollectionsModal';
import { ReportModal } from './components/ReportModal';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { SkeletonGrid } from './components/SkeletonGrid';

const PREF_KEY = 'rim_azumi_ui_prefs_v1';

function isValidFontPreset(value: unknown): value is FontPreset {
  return value === 'default' || value === 'royal' || value === 'mystic' || value === 'dreamy';
}

function readUiPrefs(): { lang: Language; theme: ThemeMode; glass: GlassIntensity; font: FontPreset } {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<{
        lang: Language;
        theme: ThemeMode;
        glass: GlassIntensity;
        font: FontPreset;
      }>;
      const validLang = SUPPORTED_LANGUAGES.some((opt) => opt.code === p.lang) ? (p.lang as Language) : 'ar';
      const validTheme: ThemeMode = p.theme === 'dark' || p.theme === 'system' ? p.theme : 'light';
      return {
        lang: validLang,
        theme: validTheme,
        glass: p.glass === 'subtle' || p.glass === 'rich' ? p.glass : 'standard',
        font: isValidFontPreset(p.font) ? p.font : 'default',
      };
    }
  } catch {
    // ignore
  }
  return { lang: 'ar', theme: 'light', glass: 'standard', font: 'default' };
}

function writeUiPrefs(prefs: { lang: Language; theme: ThemeMode; glass: GlassIntensity; font: FontPreset }) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export default function App() {
  const initialPrefs = readUiPrefs();
  const [lang, setLang] = useState<Language>(initialPrefs.lang);
  const [theme, setTheme] = useState<ThemeMode>(initialPrefs.theme);
  const [glassIntensity, setGlassIntensity] = useState<GlassIntensity>(initialPrefs.glass);
  const [fontStyle, setFontStyle] = useState<FontPreset>(initialPrefs.font);

  const [showLaunch, setShowLaunch] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [feedMode, setFeedMode] = useState<FeedMode>('forYou');
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);

  const [games, setGames] = useState<GameCategory[]>([]);
  const [selectedGameId, setSelectedGameId] = useState<string>('all');
  const [gameSubFilter, setGameSubFilter] = useState<'all' | 'screenshots' | 'builds' | 'art'>('all');
  const [sortMode, setSortMode] = useState<'latest' | 'trending'>('trending');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<PublicUser[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);

  const [viewingUserId, setViewingUserId] = useState<string | null>(null);
  const [dmInitialUserId, setDmInitialUserId] = useState<string | null>(null);
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [profileData, setProfileData] = useState<{
    profile: PublicUser | null;
    posts: PostItem[];
    savedPosts: PostItem[];
    likedPosts: PostItem[];
    collections: CollectionItem[];
    loading: boolean;
  }>({ profile: null, posts: [], savedPosts: [], likedPosts: [], collections: [], loading: false });

  // Modals
  const [authOpen, setAuthOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<PostItem | null>(null);
  const [addGameOpen, setAddGameOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [detailPostId, setDetailPostId] = useState<string | null>(null);
  const [smartSearchOpen, setSmartSearchOpen] = useState(false);
  const [collectionsModal, setCollectionsModal] = useState<{ open: boolean; postId?: string }>({ open: false });
  const [reportTarget, setReportTarget] = useState<{
    open: boolean;
    targetType: 'post' | 'user';
    targetId: string;
    targetLabel?: string;
  }>({ open: false, targetType: 'post', targetId: '' });
  const [adminOpen, setAdminOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const bootedRef = useRef(false);

  const t = getTranslations(lang);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = getLanguageDir(lang);
    root.setAttribute('data-glass', glassIntensity);
    root.setAttribute('data-font', fontStyle);
    writeUiPrefs({ lang, theme, glass: glassIntensity, font: fontStyle });

    const applyTheme = () => {
      const prefersDark =
        typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
      root.classList.toggle('dark', theme === 'dark' || (theme === 'system' && prefersDark));
    };
    applyTheme();

    if (theme === 'system' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => applyTheme();
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    return undefined;
  }, [lang, theme, glassIntensity, fontStyle]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadGames = useCallback(async () => {
    try {
      const res = await api.getGames();
      setGames(res.games);
    } catch {
      // ignore
    }
  }, []);

  const loadPosts = useCallback(async () => {
    setLoadingPosts(true);
    try {
      const subQuery =
        selectedGameId !== 'all' && gameSubFilter !== 'all'
          ? gameSubFilter === 'builds'
            ? 'build'
            : gameSubFilter === 'art'
            ? 'pastel'
            : ''
          : '';
      const effectiveQ = [debouncedQuery, subQuery].filter(Boolean).join(' ');
      const res = await api.getPosts({
        gameId: selectedGameId,
        q: effectiveQ,
        sort: feedMode === 'explore' ? 'trending' : sortMode,
        feed: selectedGameId === 'all' ? feedMode : 'forYou',
      });
      setPosts(res.posts);
    } catch {
      setPosts([]);
    } finally {
      setLoadingPosts(false);
    }
  }, [selectedGameId, gameSubFilter, debouncedQuery, sortMode, feedMode]);

  const loadSuggestedUsers = useCallback(async () => {
    try {
      const res = await api.getSuggestedUsers();
      setSuggestedUsers(res.users);
    } catch {
      setSuggestedUsers([]);
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    if (!currentUser) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore
    }
  }, [currentUser]);

  const loadProfile = useCallback(async (targetId: string) => {
    setProfileData((prev) => ({ ...prev, loading: true }));
    try {
      const res = await api.getUserProfile(targetId);
      setProfileData({
        profile: res.profile,
        posts: res.posts,
        savedPosts: res.savedPosts,
        likedPosts: res.likedPosts || [],
        collections: res.collections || [],
        loading: false,
      });
    } catch {
      setProfileData({ profile: null, posts: [], savedPosts: [], likedPosts: [], collections: [], loading: false });
    }
  }, []);

  const formatOAuthError = useCallback((code: string) => {
    const isAr = lang === 'ar';
    switch (code.trim().toLowerCase()) {
      case 'access_denied':
        return isAr ? 'تم إلغاء تسجيل الدخول.' : 'Sign-in was cancelled.';
      case 'session_expired':
        return isAr ? 'انتهت مهلة جلسة تسجيل الدخول. يرجى المحاولة مرة أخرى.' : 'Sign-in session expired. Please try again.';
      case 'provider_not_configured':
        return isAr ? 'مزوّد تسجيل الدخول غير مُعدّ على الخادم بعد.' : 'This sign-in provider is not configured on the server yet.';
      case 'token_exchange_failed':
        return isAr ? 'تعذّر التحقق من رمز المصادقة مع المزوّد. حاول مرة أخرى.' : 'Could not exchange the sign-in token with the provider. Please try again.';
      case 'profile_failed':
        return isAr ? 'تعذّر جلب بيانات حسابك من المزوّد.' : 'Could not retrieve your account profile from the provider.';
      case 'account_suspended':
        return isAr ? 'تم تعليق هذا الحساب.' : 'This account has been suspended.';
      case 'missing_code_or_state':
        return isAr ? 'بيانات العودة من تسجيل الدخول غير مكتملة. حاول مرة أخرى.' : 'Incomplete sign-in callback data. Please try again.';
      case 'unexpected_error':
        return isAr ? 'حدث خطأ غير متوقع أثناء تسجيل الدخول.' : 'An unexpected error occurred during sign-in.';
      default:
        return isAr ? `تعذّر إتمام تسجيل الدخول: ${code}` : `Sign-in failed: ${code}`;
    }
  }, [lang]);

  const handleOAuthHandoff = useCallback(
    async (code: string, errorMsg: string) => {
      if (errorMsg) {
        notify(formatOAuthError(errorMsg));
        return;
      }
      if (!code) return;
      try {
        const res = await api.exchangeOAuthCode(code);
        setCurrentUser(res.user);
        setUnreadCount(res.user.unreadNotificationsCount || 0);
        setUnreadMessagesCount(res.user.unreadMessagesCount || 0);
        if (isValidFontPreset(res.user.settings?.fontStyle)) {
          setFontStyle(res.user.settings.fontStyle);
        }
        setAuthOpen(false);
        setActiveTab('home');
        notify(lang === 'ar' ? 'تم تسجيل الدخول بنجاح!' : 'Signed in successfully!');
        void loadPosts();
        void loadNotifications();
        void loadSuggestedUsers();
      } catch (err) {
        notify((err as Error).message || (lang === 'ar' ? 'رمز تسجيل الدخول غير صالح أو منتهي.' : 'OAuth code invalid or expired.'));
      }
    },
    [lang, notify, formatOAuthError, loadPosts, loadNotifications, loadSuggestedUsers]
  );

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    void loadGames();
    api
      .me()
      .then(({ user }) => {
        if (user) {
          setCurrentUser(user);
          setUnreadCount(user.unreadNotificationsCount);
          setUnreadMessagesCount(user.unreadMessagesCount || 0);
          if (isValidFontPreset(user.settings?.fontStyle)) {
            setFontStyle(user.settings.fontStyle);
          }
        }
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    const linkedPost = params.get('post');
    if (linkedPost) setDetailPostId(linkedPost);

    const oauthFlag = params.get('oauth');
    const oauthCode = params.get('oauth_code');
    const oauthError = params.get('oauth_error');
    if (oauthCode || oauthError || oauthFlag === 'ok') {
      params.delete('oauth');
      params.delete('oauth_code');
      params.delete('oauth_provider');
      params.delete('oauth_error');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
      if (oauthFlag === 'ok' && !oauthCode && !oauthError) {
        api
          .me()
          .then(({ user }) => {
            if (user) {
              setCurrentUser(user);
              setUnreadCount(user.unreadNotificationsCount);
              setUnreadMessagesCount(user.unreadMessagesCount || 0);
              notify(lang === 'ar' ? `مرحباً ${user.displayName}!` : `Welcome, ${user.displayName}!`);
            }
          })
          .catch(() => {});
      } else {
        void handleOAuthHandoff(oauthCode || '', oauthError || '');
      }
    }
  }, [loadGames, handleOAuthHandoff, lang, notify]);

  // Listen for native Android Chrome Custom Tab OAuth events
  useEffect(() => {
    const onNativeOAuth = (event: Event) => {
      const detail = (event as CustomEvent<{ code?: string; provider?: string; error?: string }>).detail || {};
      void handleOAuthHandoff(detail.code || '', detail.error || '');
    };
    window.addEventListener('rimazumi-oauth', onNativeOAuth);
    return () => window.removeEventListener('rimazumi-oauth', onNativeOAuth);
  }, [handleOAuthHandoff]);

  // Real-time WebSocket connection for DMs & push notifications
  useEffect(() => {
    if (!currentUser) {
      realtimeClient.disconnect();
      return;
    }
    realtimeClient.connect(getSessionToken());
    const unsub = realtimeClient.subscribe((ev) => {
      if (ev.type === 'notif:new') {
        setNotifications((prev) => [ev.notification, ...prev.filter((n) => n.id !== ev.notification.id)]);
        setUnreadCount(ev.unreadCount);
        const label = ev.notification.actor?.displayName || 'RIM AZUMI';
        const body =
          ev.notification.commentPreview ||
          (lang === 'ar' ? 'لديك إشعار جديد' : 'You have a new notification');
        notify(`${label}: ${body}`);
        showBrowserOrNativeNotification(label, body);
      } else if (ev.type === 'dm:new') {
        if (activeTab !== 'messages') {
          setUnreadMessagesCount((c) => c + 1);
          const senderName = ev.sender?.displayName || 'RIM AZUMI';
          const body = ev.message.text || (lang === 'ar' ? 'أرسل لك صورة' : 'Sent you an image');
          notify(`${senderName}: ${body}`);
          showBrowserOrNativeNotification(senderName, body);
        }
      }
    });
    return () => {
      unsub();
    };
  }, [currentUser?.id, activeTab, lang, notify]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  useEffect(() => {
    void loadNotifications();
    void loadSuggestedUsers();
  }, [loadNotifications, loadSuggestedUsers]);

  useEffect(() => {
    if (activeTab !== 'profile') return;
    const targetId = viewingUserId || currentUser?.id;
    if (targetId) {
      void loadProfile(targetId);
    }
  }, [activeTab, viewingUserId, currentUser?.id, loadProfile]);

  const handleLanguageChange = (next: Language) => {
    setLang(next);
    if (currentUser) {
      api
        .updateMe({ settings: { ...currentUser.settings, language: next } })
        .then(({ user }) => setCurrentUser(user))
        .catch(() => {});
    }
  };

  const handleThemeChange = (next: ThemeMode) => {
    setTheme(next);
    if (currentUser) {
      api
        .updateMe({ settings: { ...currentUser.settings, theme: next } })
        .then(({ user }) => setCurrentUser(user))
        .catch(() => {});
    }
  };

  const handleGlassChange = (next: GlassIntensity) => {
    setGlassIntensity(next);
    if (currentUser) {
      api
        .updateMe({ settings: { ...currentUser.settings, glassIntensity: next } })
        .then(({ user }) => setCurrentUser(user))
        .catch(() => {});
    }
  };

  const handleFontStyleChange = (next: FontPreset) => {
    setFontStyle(next);
    if (currentUser) {
      api
        .updateMe({ settings: { ...currentUser.settings, fontStyle: next } })
        .then(({ user }) => setCurrentUser(user))
        .catch(() => {});
    }
  };

  const syncPostInLists = useCallback((updated: PostItem) => {
    setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setProfileData((prev) => ({
      ...prev,
      posts: prev.posts.map((p) => (p.id === updated.id ? updated : p)),
      savedPosts: prev.savedPosts.map((p) => (p.id === updated.id ? updated : p)),
      likedPosts: prev.likedPosts.map((p) => (p.id === updated.id ? updated : p)),
    }));
  }, []);

  const handleToggleLike = async (post: PostItem) => {
    if (!currentUser) {
      setAuthOpen(true);
      return;
    }
    try {
      const res = await api.toggleLike(post.id);
      syncPostInLists({ ...post, likedByMe: res.liked, likesCount: res.likesCount });
      if (activeTab === 'profile' && (!viewingUserId || viewingUserId === currentUser.id)) {
        void loadProfile(currentUser.id);
      }
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleToggleSave = async (post: PostItem) => {
    if (!currentUser) {
      setAuthOpen(true);
      return;
    }
    try {
      const res = await api.toggleSave(post.id);
      syncPostInLists({ ...post, savedByMe: res.saved, savesCount: res.savesCount });
      if (activeTab === 'profile' && (!viewingUserId || viewingUserId === currentUser.id)) {
        void loadProfile(currentUser.id);
      }
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleSharePost = async (post: PostItem) => {
    const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    await shareTextNatively(post.title, shareUrl);
    notify(t.copiedLink);
  };

  const handleToggleFollowProfile = async (userId: string) => {
    if (!currentUser) {
      setAuthOpen(true);
      return;
    }
    try {
      const res = await api.toggleFollow(userId);
      setProfileData((prev) =>
        prev.profile && prev.profile.id === userId
          ? {
              ...prev,
              profile: {
                ...prev.profile,
                isFollowing: res.following,
                followersCount: res.followersCount,
              },
            }
          : prev
      );
      setPosts((prev) =>
        prev.map((p) =>
          p.author.id === userId
            ? { ...p, author: { ...p.author, isFollowing: res.following, followersCount: res.followersCount } }
            : p
        )
      );
      setSuggestedUsers((prev) =>
        prev.map((u) =>
          u.id === userId ? { ...u, isFollowing: res.following, followersCount: res.followersCount } : u
        )
      );
      if (feedMode === 'following') {
        void loadPosts();
      }
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const openGameSection = (gameId: string) => {
    setSelectedGameId(gameId);
    setGameSubFilter('all');
    setActiveTab('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAuthorProfile = (userId: string) => {
    if (currentUser && userId === currentUser.id) {
      setViewingUserId(null);
    } else {
      setViewingUserId(userId);
    }
    setActiveTab('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePublishClick = () => {
    if (!currentUser) {
      setAuthOpen(true);
      return;
    }
    setEditingPost(null);
    setPublishOpen(true);
  };

  const handlePostSaved = (savedPost: PostItem, isEdit: boolean) => {
    notify(isEdit ? t.savedSuccess : t.postPublished);
    void loadGames();
    if (!isEdit) {
      setSelectedGameId(savedPost.gameId);
      setGameSubFilter('all');
      setSortMode('latest');
      setActiveTab('home');
      setPosts((prev) => [savedPost, ...prev.filter((p) => p.id !== savedPost.id)]);
    } else {
      syncPostInLists(savedPost);
    }
    if (currentUser && activeTab === 'profile') {
      void loadProfile(viewingUserId || currentUser.id);
    }
  };

  const handlePostDeleted = (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    setProfileData((prev) => ({
      ...prev,
      posts: prev.posts.filter((p) => p.id !== postId),
      savedPosts: prev.savedPosts.filter((p) => p.id !== postId),
      likedPosts: prev.likedPosts.filter((p) => p.id !== postId),
    }));
    void loadGames();
  };

  const handleMarkNotificationRead = async (id: string) => {
    try {
      await api.markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleBlockUser = async (userId: string) => {
    if (!currentUser) {
      setAuthOpen(true);
      return;
    }
    try {
      const res = await api.toggleBlock(userId);
      notify(
        res.blocked
          ? lang === 'ar'
            ? 'تم حظر المستخدم'
            : 'User blocked'
          : lang === 'ar'
          ? 'تم إلغاء حظر المستخدم'
          : 'User unblocked'
      );
      if (res.blocked) {
        setPosts((prev) => prev.filter((p) => p.author.id !== userId));
      } else {
        void loadPosts();
      }
      if (activeTab === 'profile' && viewingUserId === userId) {
        void loadProfile(userId);
      }
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleHidePost = async (postId: string) => {
    if (!currentUser) {
      setAuthOpen(true);
      return;
    }
    try {
      const res = await api.toggleHidePost(postId);
      if (res.hidden) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      }
      notify(
        res.hidden
          ? lang === 'ar'
            ? 'تم إخفاء المنشور'
            : 'Post hidden'
          : lang === 'ar'
          ? 'تم إظهار المنشور'
          : 'Post unhidden'
      );
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const openHashtag = (tag: string) => {
    const clean = tag.replace(/^#+/, '').trim();
    if (!clean) return;
    setActiveHashtag(clean);
    setSelectedGameId('all');
    setActiveTab('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openMessageWithUser = (userId: string) => {
    if (!currentUser) {
      setAuthOpen(true);
      return;
    }
    setActiveHashtag(null);
    setDmInitialUserId(userId);
    setActiveTab('messages');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectedGame = selectedGameId !== 'all' ? games.find((g) => g.id === selectedGameId) : null;

  const hideMobileGlobalHeader =
    activeTab === 'explore' ||
    activeTab === 'profile' ||
    activeTab === 'messages' ||
    (activeTab === 'home' && (Boolean(selectedGame) || Boolean(activeHashtag)));

  return (
    <div className="relative min-h-[100dvh] text-[#1e1633] dark:text-[#f7f4ff]">
      <div className="ambient-canvas" />

      {showLaunch && <LaunchScreen onDone={() => setShowLaunch(false)} />}

      {/* Floating Toast */}
      {toast && (
        <div className="pointer-events-none fixed top-20 inset-x-0 z-[90] flex justify-center px-4">
          <div className="animate-toast-in liquid-glass-strong rounded-full px-5 py-2.5 text-xs font-bold text-[#1e1633] dark:text-white shadow-lg">
            {toast}
          </div>
        </div>
      )}

      {/* Top Glass Header matching reference screen 3 (hidden on mobile sub-screens so each screen owns its full-height portrait top bar) */}
      <header
        className={`sticky top-0 z-30 border-b border-white/55 dark:border-white/8 bg-white/38 dark:bg-[#140e24]/55 backdrop-blur-2xl pt-safe ${
          hideMobileGlobalHeader ? 'hidden lg:block' : ''
        }`}
      >
        <div className="mx-auto flex h-13 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:h-16">
          {/* Brand */}
          <button
            type="button"
            onClick={() => {
              setSelectedGameId('all');
              setActiveHashtag(null);
              setGameSubFilter('all');
              setSearchQuery('');
              setActiveTab('home');
            }}
            className="flex shrink-0 items-center gap-2 whitespace-nowrap"
          >
            <BrandLogoMark size={30} />
            <span
              dir="ltr"
              className="font-display text-[17.5px] font-extrabold tracking-[0.06em] text-[#2b2042] dark:text-white"
            >
              RIM AZUMI
            </span>
          </button>

          {/* Desktop 3-zone Nav */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold text-[#5c5079] dark:text-violet-200/80">
            <button
              type="button"
              onClick={() => {
                setActiveHashtag(null);
                setActiveTab('home');
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                activeTab === 'home' && !activeHashtag
                  ? 'text-[#f04fa6] border-b-2 border-[#f04fa6]'
                  : 'hover:text-[#1e1633] dark:hover:text-white'
              }`}
            >
              {t.navHome}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveHashtag(null);
                setActiveTab('explore');
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                activeTab === 'explore'
                  ? 'text-[#f04fa6] border-b-2 border-[#f04fa6]'
                  : 'hover:text-[#1e1633] dark:hover:text-white'
              }`}
            >
              {t.navExplore}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveHashtag(null);
                setActiveTab('messages');
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors tabular-nums ${
                activeTab === 'messages'
                  ? 'text-[#f04fa6] border-b-2 border-[#f04fa6]'
                  : 'hover:text-[#1e1633] dark:hover:text-white'
              }`}
            >
              {lang === 'ar' ? 'الرسائل' : 'Messages'}
              {unreadMessagesCount > 0 ? ` (${unreadMessagesCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveHashtag(null);
                setActiveTab('notifications');
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors tabular-nums ${
                activeTab === 'notifications'
                  ? 'text-[#f04fa6] border-b-2 border-[#f04fa6]'
                  : 'hover:text-[#1e1633] dark:hover:text-white'
              }`}
            >
              {t.navNotifications}
              {unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveHashtag(null);
                setViewingUserId(null);
                setActiveTab('profile');
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                activeTab === 'profile'
                  ? 'text-[#f04fa6] border-b-2 border-[#f04fa6]'
                  : 'hover:text-[#1e1633] dark:hover:text-white'
              }`}
            >
              {t.navProfile}
            </button>
          </nav>

          {/* Right Header Controls — exact Bell icon with red dot on mobile matching screen 3 */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handlePublishClick}
              className="hidden lg:inline-flex liquid-btn-primary min-h-[40px] items-center gap-1.5 rounded-full px-5 text-xs font-bold whitespace-nowrap"
            >
              <Plus className="h-4 w-4 stroke-[2.6]" />
              {t.navPublish}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              aria-label={t.navNotifications}
              className="lg:hidden relative liquid-glass-subtle flex h-10 w-10 items-center justify-center rounded-full text-[#2b2042] dark:text-white transition-transform active:scale-95"
            >
              <Bell className="h-5 w-5 icon-fantasy-secondary" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 end-1.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#1f1734]" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className={`mx-auto max-w-7xl px-3.5 pb-28 sm:px-6 lg:pb-14 lg:pt-6 ${hideMobileGlobalHeader ? 'pt-safe lg:pt-6' : 'pt-3'}`}>
        {activeTab === 'home' && activeHashtag ? (
          <HashtagView
            tag={activeHashtag}
            language={lang}
            onBack={() => setActiveHashtag(null)}
            onSelectPost={(p) => setDetailPostId(p.id)}
            onToggleLike={(p) => void handleToggleLike(p)}
            onToggleSave={(p) => void handleToggleSave(p)}
            onSelectAuthor={openAuthorProfile}
            onSelectGame={(gid) => {
              setActiveHashtag(null);
              openGameSection(gid);
            }}
            onSelectHashtag={openHashtag}
          />
        ) : activeTab === 'home' && (
          <div className="animate-page-enter space-y-3.5">
            {/* Reference Rounded Frosted Search Bar + Chips (hidden on mobile Game Category page to match screen 5) */}
            <div className={selectedGame ? 'hidden lg:block space-y-3.5' : 'space-y-3'}>
              <div className="flex items-center gap-2 md:justify-between">
                <div className="relative flex-1 md:max-w-lg">
                  <Search className="pointer-events-none absolute top-1/2 start-4 h-4.5 w-4.5 -translate-y-1/2 text-[#7a6f99]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    className="liquid-input w-full rounded-full py-2.5 ps-11 pe-20 text-sm backdrop-blur-xl"
                  />
                  <div className="absolute top-1/2 end-2 flex -translate-y-1/2 items-center gap-1">
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label={t.close}
                        className="rounded-full p-1 text-[#7a6f99] hover:text-[#1e1633]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSmartSearchOpen(true)}
                      aria-label={lang === 'ar' ? 'بحث ذكي' : 'Smart Search'}
                      className="rounded-full bg-violet-100/90 p-1.5 text-[#7c3aed] transition hover:bg-violet-200/80 dark:bg-violet-500/25 dark:text-violet-200"
                    >
                      <Hash className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Compact sort toggle on desktop; subtle icon button on mobile */}
                <button
                  type="button"
                  onClick={() => setSortMode((m) => (m === 'trending' ? 'latest' : 'trending'))}
                  aria-label={sortMode === 'trending' ? t.trending : t.latest}
                  className="md:hidden liquid-glass-subtle flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#f04fa6] transition-transform active:scale-95"
                >
                  {sortMode === 'trending' ? <Flame className="h-4.5 w-4.5" /> : <Clock className="h-4.5 w-4.5" />}
                </button>

                <div className="hidden md:flex items-center gap-2.5">
                  <div className="inline-flex rounded-full bg-white/55 dark:bg-white/10 p-1 backdrop-blur-xl border border-white/75 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => setSortMode('trending')}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 text-xs font-bold whitespace-nowrap transition-all ${
                        sortMode === 'trending' ? 'liquid-pill-active' : 'text-[#5c5079] dark:text-violet-200'
                      }`}
                    >
                      <Flame className="h-3.5 w-3.5" />
                      {t.trending}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSortMode('latest')}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 text-xs font-bold whitespace-nowrap transition-all ${
                        sortMode === 'latest' ? 'liquid-pill-active' : 'text-[#5c5079] dark:text-violet-200'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {t.latest}
                    </button>
                  </div>

                  {!currentUser && (
                    <button
                      type="button"
                      onClick={() => setAuthOpen(true)}
                      className="liquid-glass-subtle inline-flex min-h-[38px] items-center rounded-full px-4 text-xs font-bold text-[#2b2042] dark:text-white whitespace-nowrap"
                    >
                      {t.signIn}
                    </button>
                  )}
                </div>
              </div>

              {/* Pinterest-style Feed Switcher (For You · Following · Explore) */}
              <div className="inline-flex w-full sm:w-auto items-center justify-center rounded-full border border-white/75 bg-white/55 p-1 backdrop-blur-xl dark:border-white/10 dark:bg-white/10">
                {(
                  [
                    { id: 'forYou', label: t.feedForYou },
                    { id: 'following', label: t.feedFollowing },
                    { id: 'explore', label: t.feedExplore },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setFeedMode(tab.id);
                      setSelectedGameId('all');
                      if (tab.id === 'explore') setSortMode('trending');
                    }}
                    className={`flex-1 sm:flex-none min-h-[34px] rounded-full px-4 text-xs font-bold whitespace-nowrap transition-all active:scale-95 ${
                      feedMode === tab.id ? 'liquid-pill-active' : 'text-[#5c5079] dark:text-violet-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Reference Horizontal Game Pill Selector + Games Grid Shortcut */}
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGameId('all');
                    setGameSubFilter('all');
                  }}
                  className={`min-h-[34px] shrink-0 rounded-full px-4 text-xs font-bold whitespace-nowrap transition-all active:scale-95 ${
                    selectedGameId === 'all'
                      ? 'liquid-pill-active'
                      : 'liquid-glass-subtle text-[#3f335c] dark:text-violet-100'
                  }`}
                >
                  {t.allGames}
                </button>

                {games.map((g) => {
                  const label = lang === 'ar' ? g.nameAr || g.name : g.name;
                  const active = selectedGameId === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setSelectedGameId(g.id);
                        setGameSubFilter('all');
                      }}
                      className={`min-h-[34px] shrink-0 rounded-full px-4 text-xs font-bold whitespace-nowrap transition-all active:scale-95 ${
                        active
                          ? 'liquid-pill-active'
                          : 'liquid-glass-subtle text-[#3f335c] dark:text-violet-100'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setActiveTab('explore')}
                  aria-label={t.gamesDirectory}
                  className="liquid-glass-subtle flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#3f335c] dark:text-violet-100 transition-transform active:scale-95"
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Reference Dedicated Game Section Header (matches bottom-left screen 5 literally) */}
            {selectedGame && (
              <div className="animate-fade-up space-y-3.5">
                <div className="flex items-center justify-between pt-1 lg:hidden">
                  <button
                    type="button"
                    onClick={() => setSelectedGameId('all')}
                    aria-label={t.back}
                    className="liquid-glass-subtle flex h-10 w-10 items-center justify-center rounded-full text-[#2b2042] dark:text-white transition-transform active:scale-95"
                  >
                    {lang === 'ar' ? <ArrowRight className="h-5 w-5" /> : <ArrowLeft className="h-5 w-5" />}
                  </button>
                  <div className="w-10" />
                </div>

                <div className="flex items-center justify-between gap-3.5 lg:liquid-glass lg:rounded-[26px] lg:p-5">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className="h-14 w-14 shrink-0 overflow-hidden rounded-[18px] shadow-md ring-2 ring-white/85"
                      style={{ background: `linear-gradient(135deg, ${selectedGame.accentFrom}, ${selectedGame.accentTo})` }}
                    >
                      {selectedGame.coverUrl ? (
                        <img
                          src={selectedGame.coverUrl}
                          alt={selectedGame.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-white">
                          <Gamepad2 className="h-6 w-6" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <h1 className="truncate text-[20px] font-extrabold text-[#1e1633] dark:text-white">
                        {lang === 'ar' ? selectedGame.nameAr || selectedGame.name : selectedGame.name}
                      </h1>
                      <p className="text-xs font-medium text-[#6c618a] dark:text-violet-200/75 tabular-nums">
                        {selectedGame.postsCount} {t.gamePostsCount} · {lang === 'ar' ? selectedGame.genreAr : selectedGame.genre}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedGameId('all')}
                      className="hidden lg:inline-flex liquid-glass-subtle min-h-[36px] items-center gap-1 rounded-full px-3.5 text-xs font-bold text-[#3f335c] dark:text-white"
                    >
                      {lang === 'ar' ? <ArrowRight className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
                      {t.allGames}
                    </button>
                    <button
                      type="button"
                      onClick={handlePublishClick}
                      className="bg-white/92 dark:bg-violet-500/25 border border-white dark:border-white/15 inline-flex min-h-[36px] items-center gap-1 rounded-full px-4 text-xs font-bold text-[#2b2042] dark:text-white shadow-sm transition-transform active:scale-95"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t.navPublish}
                    </button>
                  </div>
                </div>

                {/* Game Sub-filter tabs (All · Screenshots · Builds · Art) */}
                <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
                  {(['all', 'screenshots', 'builds', 'art'] as const).map((sub) => {
                    const label =
                      sub === 'all'
                        ? t.subAll
                        : sub === 'screenshots'
                        ? t.subScreenshots
                        : sub === 'builds'
                        ? t.subBuilds
                        : t.subArt;
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => setGameSubFilter(sub)}
                        className={`min-h-[34px] shrink-0 rounded-full px-4 text-xs font-bold transition-all active:scale-95 ${
                          gameSubFilter === sub
                            ? 'liquid-pill-active'
                            : 'liquid-glass-subtle text-[#3f335c] dark:text-violet-200'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Posts Feed: Game Category (1 featured hero + 2-col grid) OR Home (single-col editorial mobile, Masonry desktop) */}
            {loadingPosts ? (
              <SkeletonGrid count={6} variant="feed" />
            ) : posts.length === 0 ? (
              <div className="liquid-glass rounded-[30px] px-6 py-12 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-[22px] bg-gradient-to-br from-[#f472b6]/20 via-[#c084fc]/20 to-[#7cc4ff]/25 text-[#c026d3] dark:text-pink-300 shadow-inner">
                  <Gamepad2 className="h-8 w-8" />
                </div>
                <h2 className="mt-4 text-lg font-extrabold text-[#1e1633] dark:text-white">
                  {feedMode === 'following' && selectedGameId === 'all'
                    ? !currentUser
                      ? t.signInPromptTitle
                      : t.followingEmptyTitle
                    : debouncedQuery || selectedGameId !== 'all'
                    ? t.emptyPostsTitle
                    : t.beFirstTitle}
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-[#6c618a] dark:text-violet-200/80">
                  {feedMode === 'following' && selectedGameId === 'all'
                    ? !currentUser
                      ? t.signInToFollowFeed
                      : t.followingEmptyBody
                    : debouncedQuery || selectedGameId !== 'all'
                    ? t.emptyPostsBody
                    : t.beFirstBody}
                </p>

                {feedMode === 'following' && !currentUser ? (
                  <button
                    type="button"
                    onClick={() => setAuthOpen(true)}
                    className="liquid-btn-primary mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-full px-6 text-sm font-bold"
                  >
                    {t.goSignIn}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePublishClick}
                    className="liquid-btn-primary mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-full px-6 text-sm font-bold"
                  >
                    <Plus className="h-4 w-4" />
                    {t.publishFirst}
                  </button>
                )}

                {feedMode === 'following' && suggestedUsers.length > 0 && (
                  <div className="mt-8 border-t border-white/60 pt-6 dark:border-white/10">
                    <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wide text-[#6c618a] dark:text-violet-200/80">
                      {t.suggestedCreators}
                    </h3>
                    <div className="mx-auto grid max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {suggestedUsers.map((creator) => (
                        <div
                          key={creator.id}
                          className="liquid-glass-subtle flex items-center justify-between gap-2.5 rounded-2xl p-3 text-start"
                        >
                          <button
                            type="button"
                            onClick={() => openAuthorProfile(creator.id)}
                            className="flex min-w-0 items-center gap-2.5"
                          >
                            <Avatar src={creator.avatarUrl} name={creator.displayName} size={38} />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-[#1e1633] dark:text-white">
                                {creator.displayName}
                              </p>
                              <p dir="ltr" className="truncate text-[11px] text-[#7a6f99] text-start">
                                @{creator.username}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleFollowProfile(creator.id)}
                            className={`min-h-[32px] shrink-0 rounded-full px-3.5 text-[11px] font-bold transition-all active:scale-95 ${
                              creator.isFollowing
                                ? 'liquid-glass-subtle text-[#2b2042] dark:text-white'
                                : 'liquid-pill-active'
                            }`}
                          >
                            {creator.isFollowing ? t.following : t.follow}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : selectedGame ? (
              <div className="space-y-3.5">
                {/* Featured First Post matching bottom-left screen 5 */}
                <MasonryPostCard
                  post={posts[0]}
                  lang={lang}
                  featured
                  isOwnPost={currentUser?.id === posts[0].author.id}
                  onOpen={(p) => setDetailPostId(p.id)}
                  onToggleLike={(p) => void handleToggleLike(p)}
                  onToggleSave={(p) => void handleToggleSave(p)}
                  onToggleFollow={(uid) => void handleToggleFollowProfile(uid)}
                  onSelectGame={openGameSection}
                  onSelectAuthor={openAuthorProfile}
                  onShare={(p) => void handleSharePost(p)}
                />

                {/* Remaining Posts in 2-Column Grid on mobile */}
                {posts.length > 1 && (
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 md:gap-4">
                    {posts.slice(1).map((post) => (
                      <MasonryPostCard
                        key={post.id}
                        post={post}
                        lang={lang}
                        compact
                        isOwnPost={currentUser?.id === post.author.id}
                        onOpen={(p) => setDetailPostId(p.id)}
                        onToggleLike={(p) => void handleToggleLike(p)}
                        onToggleSave={(p) => void handleToggleSave(p)}
                        onSelectGame={openGameSection}
                        onSelectAuthor={openAuthorProfile}
                        onShare={(p) => void handleSharePost(p)}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="home-feed-grid">
                {posts.map((post) => (
                  <MasonryPostCard
                    key={post.id}
                    post={post}
                    lang={lang}
                    isOwnPost={currentUser?.id === post.author.id}
                    onOpen={(p) => setDetailPostId(p.id)}
                    onToggleLike={(p) => void handleToggleLike(p)}
                    onToggleSave={(p) => void handleToggleSave(p)}
                    onToggleFollow={(uid) => void handleToggleFollowProfile(uid)}
                    onSelectGame={openGameSection}
                    onSelectAuthor={openAuthorProfile}
                    onShare={(p) => void handleSharePost(p)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'explore' && (
          <ExploreView
            games={games}
            lang={lang}
            onBack={() => setActiveTab('home')}
            onSelectGame={openGameSection}
            onOpenAddGame={() => {
              if (!currentUser) {
                setAuthOpen(true);
                return;
              }
              setAddGameOpen(true);
            }}
          />
        )}

        {activeTab === 'messages' && (
          <MessagesView
            language={lang}
            currentUser={currentUser}
            initialUserId={dmInitialUserId}
            onClearInitialUser={() => setDmInitialUserId(null)}
            onRequireAuth={() => setAuthOpen(true)}
            onOpenProfile={openAuthorProfile}
            onUnreadChange={setUnreadMessagesCount}
            onToast={notify}
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationsView
            lang={lang}
            signedIn={Boolean(currentUser)}
            items={notifications}
            onRequireAuth={() => setAuthOpen(true)}
            onMarkRead={(id) => void handleMarkNotificationRead(id)}
            onMarkAllRead={() => void handleMarkAllRead()}
            onOpenPost={(id) => setDetailPostId(id)}
            onOpenUser={openAuthorProfile}
            onOpenConversation={(_convId, actorId) => openMessageWithUser(actorId)}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            lang={lang}
            currentUser={currentUser}
            profile={profileData.profile}
            posts={profileData.posts}
            savedPosts={profileData.savedPosts}
            likedPosts={profileData.likedPosts}
            collections={profileData.collections}
            loading={profileData.loading}
            isViewingOther={Boolean(viewingUserId && viewingUserId !== currentUser?.id)}
            onBackToOwn={() => {
              setViewingUserId(null);
              setActiveTab('home');
            }}
            onRequireAuth={() => setAuthOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onToggleFollow={(uid) => void handleToggleFollowProfile(uid)}
            onMessageUser={openMessageWithUser}
            onBlockUser={(uid) => void handleBlockUser(uid)}
            onReportUser={(u) =>
              setReportTarget({
                open: true,
                targetType: 'user',
                targetId: u.id,
                targetLabel: `@${u.username}`,
              })
            }
            onOpenCollections={() => setCollectionsModal({ open: true })}
            onOpenPost={(p) => setDetailPostId(p.id)}
            onToggleLike={(p) => void handleToggleLike(p)}
            onToggleSave={(p) => void handleToggleSave(p)}
            onSelectGame={openGameSection}
            onSelectAuthor={openAuthorProfile}
          />
        )}
      </main>

      {/* Reference Floating Bottom Liquid Glass Pill Bar with Big Gradient (+) FAB */}
      <nav
        aria-label="Primary Navigation"
        className="fixed bottom-3 inset-x-3 z-40 mx-auto max-w-md lg:hidden"
      >
        <div className="liquid-glass-strong grid grid-cols-5 items-center rounded-[32px] px-2 py-1.5 pb-safe">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex min-h-[46px] flex-col items-center justify-center rounded-2xl transition-all active:scale-90 ${
              activeTab === 'home' ? 'text-[#f04fa6]' : 'text-[#5f537e] dark:text-violet-200/75'
            }`}
          >
            <Home className={`h-5 w-5 ${activeTab === 'home' ? 'fill-[#f04fa6]' : ''}`} />
            <span className="mt-0.5 text-[10px] font-bold">{t.navHome}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('explore')}
            className={`flex min-h-[46px] flex-col items-center justify-center rounded-2xl transition-all active:scale-90 ${
              activeTab === 'explore' ? 'text-[#f04fa6]' : 'text-[#5f537e] dark:text-violet-200/75'
            }`}
          >
            <Search className={`h-5 w-5 ${activeTab === 'explore' ? 'stroke-[2.6]' : ''}`} />
            <span className="mt-0.5 text-[10px] font-bold">{t.navExplore}</span>
          </button>

          {/* Big Luminous Gradient (+) Button matching reference */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={handlePublishClick}
              aria-label={t.navPublish}
              className="fab-gradient-glow -mt-5 flex h-14 w-14 items-center justify-center rounded-full text-white transition-transform hover:scale-105 active:scale-90"
            >
              <Plus className="h-7 w-7 stroke-[2.8] drop-shadow-sm" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveHashtag(null);
              setActiveTab('messages');
            }}
            className={`relative flex min-h-[46px] flex-col items-center justify-center rounded-2xl transition-all active:scale-90 ${
              activeTab === 'messages' ? 'text-[#f04fa6]' : 'text-[#5f537e] dark:text-violet-200/75'
            }`}
          >
            <div className="relative">
              <MessageCircle className={`h-5 w-5 ${activeTab === 'messages' ? 'fill-[#f04fa6]/25 stroke-[2.4]' : ''}`} />
              {unreadMessagesCount > 0 && (
                <span className="absolute -top-1.5 -end-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#f04fa6] px-1 text-[9px] font-extrabold text-white tabular-nums ring-2 ring-white dark:ring-[#1f1734]">
                  {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                </span>
              )}
            </div>
            <span className="mt-0.5 text-[10px] font-bold">{lang === 'ar' ? 'الرسائل' : 'Messages'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewingUserId(null);
              setActiveTab('profile');
            }}
            className={`flex min-h-[46px] flex-col items-center justify-center rounded-2xl transition-all active:scale-90 ${
              activeTab === 'profile' ? 'text-[#f04fa6]' : 'text-[#5f537e] dark:text-violet-200/75'
            }`}
          >
            {currentUser ? (
              <div className={`rounded-full ${activeTab === 'profile' ? 'ring-2 ring-[#f04fa6]' : ''}`}>
                <Avatar src={currentUser.avatarUrl} name={currentUser.displayName} size={23} />
              </div>
            ) : (
              <UserIcon className={`h-5 w-5 ${activeTab === 'profile' ? 'fill-[#f04fa6]' : ''}`} />
            )}
            <span className="mt-0.5 text-[10px] font-bold">{t.navProfile}</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      <AuthModal
        open={authOpen}
        lang={lang}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setUnreadCount(user.unreadNotificationsCount);
          setUnreadMessagesCount(user.unreadMessagesCount || 0);
          if (isValidFontPreset(user.settings?.fontStyle)) {
            setFontStyle(user.settings.fontStyle);
          }
          setViewingUserId(null);
          setActiveTab('home');
          void loadPosts();
          void loadNotifications();
          void loadSuggestedUsers();
        }}
      />

      <PublishModal
        open={publishOpen}
        lang={lang}
        games={games}
        editingPost={editingPost}
        defaultGameId={selectedGameId}
        onClose={() => {
          setPublishOpen(false);
          setEditingPost(null);
        }}
        onSaved={handlePostSaved}
      />

      <AddGameModal
        open={addGameOpen}
        lang={lang}
        onClose={() => setAddGameOpen(false)}
        onCreated={(game) => {
          setGames((prev) => [game, ...prev]);
          notify(t.gameCreated);
          openGameSection(game.id);
        }}
      />

      <PostDetailModal
        postId={detailPostId}
        lang={lang}
        currentUser={currentUser}
        onClose={() => setDetailPostId(null)}
        onRequireAuth={() => setAuthOpen(true)}
        onPostMutated={syncPostInLists}
        onPostDeleted={handlePostDeleted}
        onEditPost={(post) => {
          setEditingPost(post);
          setPublishOpen(true);
        }}
        onSelectGame={openGameSection}
        onSelectAuthor={openAuthorProfile}
        onSearchTag={openHashtag}
        onOpenCollections={(postId) => setCollectionsModal({ open: true, postId })}
        onReportPost={(post) =>
          setReportTarget({
            open: true,
            targetType: 'post',
            targetId: post.id,
            targetLabel: post.title,
          })
        }
        onHidePost={(pid) => void handleHidePost(pid)}
        onBlockUser={(uid) => void handleBlockUser(uid)}
        onNotify={notify}
      />

      <SettingsModal
        open={settingsOpen}
        lang={lang}
        theme={theme}
        glassIntensity={glassIntensity}
        fontStyle={fontStyle}
        currentUser={currentUser}
        onClose={() => setSettingsOpen(false)}
        onLanguageChange={handleLanguageChange}
        onThemeChange={handleThemeChange}
        onGlassChange={handleGlassChange}
        onFontStyleChange={handleFontStyleChange}
        onUserUpdated={(user) => {
          setCurrentUser(user);
          setProfileData((prev) =>
            prev.profile && prev.profile.id === user.id ? { ...prev, profile: user } : prev
          );
        }}
        onSignedOut={() => {
          setCurrentUser(null);
          setNotifications([]);
          setUnreadCount(0);
          setUnreadMessagesCount(0);
          setViewingUserId(null);
          setActiveHashtag(null);
          setActiveTab('home');
          void loadPosts();
        }}
        onOpenAdmin={() => setAdminOpen(true)}
        onNotify={notify}
      />

      <SmartSearchModal
        open={smartSearchOpen}
        language={lang}
        onClose={() => setSmartSearchOpen(false)}
        onSelectPost={(p) => setDetailPostId(p.id)}
        onSelectGame={(gid) => openGameSection(gid)}
        onSelectHashtag={openHashtag}
        onSelectUser={openAuthorProfile}
      />

      <CollectionsModal
        open={collectionsModal.open}
        language={lang}
        postId={collectionsModal.postId}
        onClose={() => {
          setCollectionsModal({ open: false });
          if (currentUser && activeTab === 'profile') {
            void loadProfile(viewingUserId || currentUser.id);
          }
        }}
        onToast={notify}
      />

      <ReportModal
        open={reportTarget.open}
        language={lang}
        targetType={reportTarget.targetType}
        targetId={reportTarget.targetId}
        targetLabel={reportTarget.targetLabel}
        onClose={() => setReportTarget((prev) => ({ ...prev, open: false }))}
        onToast={notify}
      />

      <AdminDashboardModal
        open={adminOpen}
        language={lang}
        currentUser={currentUser}
        onClose={() => setAdminOpen(false)}
        onUserUpdated={(user) => setCurrentUser(user)}
        onToast={notify}
      />
    </div>
  );
}
