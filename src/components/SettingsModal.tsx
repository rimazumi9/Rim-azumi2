import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Camera,
  Sun,
  Moon,
  Shield,
  Bell,
  Globe,
  Type,
  KeyRound,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  ArrowRight,
  User as UserIcon,
  Info,
  HelpCircle,
  Image as ImageIcon,
  BadgeCheck,
  Crown,
  Ban,
  Laptop,
  LogOut,
  Monitor,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api';
import { getTranslations } from '../i18n';
import {
  compressImageForUpload,
  MAX_IMAGE_UPLOAD_BYTES,
  openAppSettingsNatively,
  readPermissionsStatus,
  requestCameraPermissionNatively,
  requestMediaPermissionsNatively,
  requestNotificationPermissionNatively,
  type AppPermissionsSnapshot,
  type RealPermissionState,
} from '../utils/platform';
import {
  FONT_PRESETS,
  SUPPORTED_LANGUAGES,
  type CurrentUser,
  type FontPreset,
  type FounderStatus,
  type GlassIntensity,
  type Language,
  type PublicUser,
  type SessionInfo,
  type ThemeMode,
  type VerificationRequestItem,
} from '../types';
import { Avatar } from './Avatar';
import { FounderBadge } from './FounderBadge';

interface SettingsModalProps {
  open: boolean;
  lang: Language;
  theme: ThemeMode;
  glassIntensity: GlassIntensity;
  fontStyle: FontPreset;
  currentUser: CurrentUser | null;
  onClose: () => void;
  onLanguageChange: (lang: Language) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onGlassChange: (intensity: GlassIntensity) => void;
  onFontStyleChange: (font: FontPreset) => void;
  onUserUpdated: (user: CurrentUser) => void;
  onSignedOut: () => void;
  onOpenAdmin?: () => void;
  onNotify: (msg: string) => void;
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full min-h-[46px] items-center justify-between gap-4 px-4 py-2 text-start"
    >
      <span className="text-sm text-[#2b2042] dark:text-violet-100">{label}</span>
      <span
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-gradient-to-r from-[#f04fa6] to-[#9c7dff]' : 'bg-violet-200/80 dark:bg-white/15'
        }`}
      >
        <span
          className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
            checked ? 'start-[22px]' : 'start-0.5'
          }`}
        />
      </span>
    </button>
  );
}

export function SettingsModal({
  open,
  lang,
  theme,
  glassIntensity,
  fontStyle,
  currentUser,
  onClose,
  onLanguageChange,
  onThemeChange,
  onGlassChange,
  onFontStyleChange,
  onUserUpdated,
  onSignedOut,
  onOpenAdmin,
  onNotify,
}: SettingsModalProps) {
  const isAr = lang === 'ar';
  const t = getTranslations(lang);
  const ChevronIcon = lang === 'ar' ? ChevronLeft : ChevronRight;
  const avatarFileRef = useRef<HTMLInputElement | null>(null);

  const [expanded, setExpanded] = useState<
    'none' | 'account' | 'privacy' | 'notifications' | 'sessions' | 'blocks' | 'verification'
  >('none');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<PublicUser[]>([]);
  const [verificationState, setVerificationState] = useState<{
    verified: boolean;
    verifiedPermanent?: boolean;
    isFounder?: boolean;
    founderTitle?: 'FOUNDER';
    request: VerificationRequestItem | null;
  } | null>(null);
  const [founderStatus, setFounderStatus] = useState<FounderStatus | null>(null);
  const [founderCode, setFounderCode] = useState('');
  const [activatingFounder, setActivatingFounder] = useState(false);
  const [verifyReason, setVerifyReason] = useState('');
  const [verifyProofUrl, setVerifyProofUrl] = useState('');
  const [submittingVerify, setSubmittingVerify] = useState(false);
  const [permStatus, setPermStatus] = useState<AppPermissionsSnapshot>({
    photos: 'unknown',
    camera: 'unknown',
    notifications: 'unknown',
    isNative: false,
  });

  useEffect(() => {
    if (!open) return;
    let active = true;
    const syncPerms = () => {
      void readPermissionsStatus().then((snap) => {
        if (active) setPermStatus(snap);
      });
    };
    syncPerms();
    const onNativePerms = (e: Event) => {
      const detail = (e as CustomEvent<Partial<AppPermissionsSnapshot>>).detail;
      if (detail && active) {
        setPermStatus((prev) => ({
          photos: detail.photos || prev.photos,
          camera: detail.camera || prev.camera,
          notifications: detail.notifications || prev.notifications,
          isNative: Boolean(detail.isNative ?? prev.isNative),
          apiLevel: typeof detail.apiLevel === 'number' ? detail.apiLevel : prev.apiLevel,
        }));
      } else {
        syncPerms();
      }
    };
    window.addEventListener('rimazumi-permissions', onNativePerms);
    return () => {
      active = false;
      window.removeEventListener('rimazumi-permissions', onNativePerms);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDelete(false);
    setShowPasswordForm(false);
    setExpanded('none');
    setFounderCode('');
  }, [open, currentUser?.id]);

  useEffect(() => {
    if (!open || !currentUser) return;
    setDisplayName(currentUser.displayName);
    setUsername(currentUser.username);
    setBio(currentUser.bio);
    setAvatarUrl(currentUser.avatarUrl);
  }, [open, currentUser]);

  useEffect(() => {
    if (!open || !currentUser) {
      setFounderStatus(null);
      return;
    }
    api.getFounderStatus().then(setFounderStatus).catch(() => setFounderStatus(null));
  }, [open, currentUser?.id]);

  useEffect(() => {
    if (!open || !currentUser) return;
    if (expanded === 'sessions') {
      api.getSessions().then((r) => setSessions(r.sessions)).catch(() => {});
    } else if (expanded === 'blocks') {
      api.getBlockedUsers().then((r) => setBlockedUsers(r.users)).catch(() => {});
    } else if (expanded === 'verification') {
      api.getMyVerification().then(setVerificationState).catch(() => {});
      api.getFounderStatus().then(setFounderStatus).catch(() => {});
    }
  }, [open, currentUser?.id, expanded]);

  if (!open) return null;

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file || !currentUser) return;
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      setError(t.imageHint);
      return;
    }
    setUploadingAvatar(true);
    setError('');
    try {
      const { dataUrl } = await compressImageForUpload(file, 1024, 0.94);
      const res = await api.uploadImage(dataUrl);
      setAvatarUrl(res.url);
      const { user } = await api.updateMe({ avatarUrl: res.url });
      onUserUpdated(user);
      onNotify(t.savedSuccess);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSavingProfile(true);
    setError('');
    try {
      const { user } = await api.updateMe({ displayName, username, bio, avatarUrl });
      onUserUpdated(user);
      onNotify(t.savedSuccess);
      setExpanded('none');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdateSettings = async (patch: Parameters<typeof api.updateMe>[0]['settings']) => {
    if (!currentUser || !patch) return;
    try {
      const { user } = await api.updateMe({ settings: patch });
      onUserUpdated(user);
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setShowPasswordForm(false);
      onNotify(t.passwordUpdated);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSignOut = async () => {
    await api.logout();
    onSignedOut();
    onClose();
  };

  const handleDeleteAccount = async () => {
    try {
      await api.deleteAccount();
      onSignedOut();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleRevokeSession = async (id: string) => {
    try {
      await api.revokeSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      onNotify(isAr ? 'تم إنهاء الجلسة' : 'Session revoked');
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleLogoutOthers = async () => {
    try {
      const res = await api.logoutAllSessions(true);
      setSessions((prev) => prev.filter((s) => s.isCurrent));
      onNotify(
        isAr ? `تم إنهاء ${res.removed} جلسة أخرى` : `Logged out ${res.removed} other session(s)`
      );
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleUnblock = async (userId: string) => {
    try {
      await api.toggleBlock(userId);
      setBlockedUsers((prev) => prev.filter((u) => u.id !== userId));
      onNotify(isAr ? 'تم إلغاء الحظر' : 'User unblocked');
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyReason.trim().length < 10) {
      setError(isAr ? 'يرجى كتابة سبب واضح (10 أحرف على الأقل).' : 'Please provide a clear reason (10+ characters).');
      return;
    }
    setSubmittingVerify(true);
    setError('');
    try {
      const res = await api.submitVerificationRequest({
        reason: verifyReason.trim(),
        socialProofUrl: verifyProofUrl.trim() || undefined,
      });
      setVerificationState({ verified: Boolean(currentUser?.verified), request: res.request });
      setVerifyReason('');
      setVerifyProofUrl('');
      onNotify(isAr ? 'تم إرسال طلب التوثيق للمراجعة' : 'Verification request submitted');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmittingVerify(false);
    }
  };

  const handleActivateFounder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = founderCode.trim();
    if (!cleaned) return;
    setActivatingFounder(true);
    setError('');
    try {
      const res = await api.activateFounderCode(cleaned);
      setFounderCode('');
      setFounderStatus(res.status);
      setVerificationState({
        verified: true,
        verifiedPermanent: true,
        isFounder: true,
        founderTitle: 'FOUNDER',
        request: verificationState?.request || null,
      });
      onUserUpdated(res.user);
      onNotify(
        isAr
          ? 'تم تفعيل لقب FOUNDER والتوثيق المجاني الدائم بنجاح!'
          : 'FOUNDER title and permanent verification activated!'
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActivatingFounder(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-[#23183c]/45 p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-fade-up liquid-glass-strong relative flex h-[100dvh] w-full max-w-lg flex-col overflow-y-auto rounded-none border-0 bg-gradient-to-b from-[#f3edff]/96 via-[#f8eefc]/96 to-[#edf3ff]/96 dark:from-[#1f1734]/95 dark:to-[#171128]/98 sm:h-auto sm:max-h-[93vh] sm:rounded-[32px] sm:border pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar matching reference screen 9: <  Settings */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3.5 pt-safe backdrop-blur-xl bg-white/50 dark:bg-[#1f1734]/65 border-b border-white/65 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            aria-label={t.back}
            className="liquid-glass-subtle flex h-10 w-10 items-center justify-center rounded-full text-[#2b2042] dark:text-white transition-transform active:scale-95"
          >
            {lang === 'ar' ? <ArrowRight className="h-5 w-5" /> : <ArrowLeft className="h-5 w-5" />}
          </button>
          <h2 className="text-[18px] font-extrabold text-[#1e1633] dark:text-white">{t.settingsTitle}</h2>
          <div className="w-10" />
        </div>

        <div className="space-y-4 p-5">
          {error && (
            <p className="rounded-2xl bg-rose-500/14 border border-rose-400/30 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {error}
            </p>
          )}

          {/* Top User Summary Card matching reference */}
          {currentUser && (
            <button
              type="button"
              onClick={() => setExpanded(expanded === 'account' ? 'none' : 'account')}
              className="liquid-glass flex w-full items-center gap-3.5 rounded-[24px] p-3.5 text-start transition-transform active:scale-[0.99]"
            >
              <Avatar src={avatarUrl} name={currentUser.displayName} size={52} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-extrabold text-[#1e1633] dark:text-white">
                  {currentUser.displayName}
                </p>
                <p dir="ltr" className="truncate text-xs text-[#7a6f99] dark:text-violet-200/75 text-start">
                  @{currentUser.username}
                </p>
              </div>
              <ChevronIcon className="h-4.5 w-4.5 text-[#7a6f99]" />
            </button>
          )}

          {/* Primary Grouped Settings Card */}
          <div className="liquid-glass divide-y divide-white/65 dark:divide-white/8 overflow-hidden rounded-[26px]">
            {currentUser && (
              <>
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === 'account' ? 'none' : 'account')}
                  className="flex w-full min-h-[52px] items-center justify-between gap-3 px-4 text-sm font-semibold text-[#2b2042] dark:text-white"
                >
                  <span className="inline-flex items-center gap-3">
                    <UserIcon className="h-4.5 w-4.5 text-[#6c618a] dark:text-violet-300" />
                    {t.sectionAccount}
                  </span>
                  <ChevronIcon className="h-4 w-4 text-[#8c81aa]" />
                </button>

                {expanded === 'account' && (
                  <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3 bg-white/40 dark:bg-white/5 p-4">
                    <div className="flex items-center gap-3">
                      <Avatar src={avatarUrl} name={displayName || currentUser.displayName} size={56} />
                      <div>
                        <input
                          ref={avatarFileRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          onClick={() => avatarFileRef.current?.click()}
                          className="liquid-glass-strong inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-[#2b2042] dark:text-white"
                        >
                          <Camera className="h-3.5 w-3.5 text-[#f04fa6]" />
                          {uploadingAvatar ? t.uploading : t.changeAvatar}
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder={t.displayName}
                      className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-sm"
                    />
                    <input
                      type="text"
                      required
                      dir="ltr"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={t.username}
                      className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-sm text-start"
                    />
                    <textarea
                      rows={2}
                      maxLength={240}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder={t.bioPlaceholder}
                      className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-sm resize-none"
                    />
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="liquid-pill-active rounded-full px-5 py-2 text-xs font-bold"
                    >
                      {savingProfile ? t.loading : t.saveChanges}
                    </button>
                  </form>
                )}

                <button
                  type="button"
                  onClick={() => setExpanded(expanded === 'privacy' ? 'none' : 'privacy')}
                  className="flex w-full min-h-[52px] items-center justify-between gap-3 px-4 text-sm font-semibold text-[#2b2042] dark:text-white"
                >
                  <span className="inline-flex items-center gap-3">
                    <Shield className="h-4.5 w-4.5 text-[#6c618a] dark:text-violet-300" />
                    {t.sectionPrivacy}
                  </span>
                  <ChevronIcon className="h-4 w-4 text-[#8c81aa]" />
                </button>

                {expanded === 'privacy' && (
                  <div className="divide-y divide-white/55 dark:divide-white/8 bg-white/40 dark:bg-white/5">
                    <ToggleRow
                      label={t.privateSavesLabel}
                      checked={currentUser.settings.privacy.privateSaves}
                      onChange={(next) =>
                        void handleUpdateSettings({
                          privacy: { ...currentUser.settings.privacy, privateSaves: next },
                        })
                      }
                    />
                    <ToggleRow
                      label={t.showActivityLabel}
                      checked={currentUser.settings.privacy.showActivity}
                      onChange={(next) =>
                        void handleUpdateSettings({
                          privacy: { ...currentUser.settings.privacy, showActivity: next },
                        })
                      }
                    />
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="text-sm text-[#2b2042] dark:text-violet-100">
                        {isAr ? 'من يمكنه مراسلتك؟' : 'Who can message you?'}
                      </span>
                      <select
                        value={currentUser.settings.privacy.allowMessages || 'everyone'}
                        onChange={(e) =>
                          void handleUpdateSettings({
                            privacy: {
                              ...currentUser.settings.privacy,
                              allowMessages: e.target.value as 'everyone' | 'following' | 'none',
                            },
                          })
                        }
                        className="rounded-full border border-white/80 bg-white/80 px-3 py-1.5 text-xs font-bold text-[#2b2042] dark:border-white/15 dark:bg-white/10 dark:text-white"
                      >
                        <option value="everyone" className="text-slate-900">
                          {isAr ? 'الجميع' : 'Everyone'}
                        </option>
                        <option value="following" className="text-slate-900">
                          {isAr ? 'من أتابعهم فقط' : 'Following only'}
                        </option>
                        <option value="none" className="text-slate-900">
                          {isAr ? 'لا أحد' : 'No one'}
                        </option>
                      </select>
                    </div>
                    <div className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setShowPasswordForm((v) => !v)}
                        className="inline-flex items-center gap-2 text-xs font-bold text-[#7c3aed] dark:text-violet-300"
                      >
                        <KeyRound className="h-4 w-4" />
                        {t.changePassword}
                      </button>
                      {showPasswordForm && (
                        <form onSubmit={(e) => void handleChangePassword(e)} className="mt-2.5 space-y-2">
                          <input
                            type="password"
                            required={currentUser.provider === 'email'}
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            placeholder={t.currentPassword}
                            dir="ltr"
                            className="liquid-input w-full rounded-xl px-3.5 py-2 text-sm text-start"
                          />
                          <input
                            type="password"
                            required
                            minLength={8}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder={t.newPassword}
                            dir="ltr"
                            className="liquid-input w-full rounded-xl px-3.5 py-2 text-sm text-start"
                          />
                          <button type="submit" className="liquid-pill-active rounded-full px-4 py-1.5 text-xs font-bold">
                            {t.saveChanges}
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setExpanded(expanded === 'notifications' ? 'none' : 'notifications')}
                  className="flex w-full min-h-[52px] items-center justify-between gap-3 px-4 text-sm font-semibold text-[#2b2042] dark:text-white"
                >
                  <span className="inline-flex items-center gap-3">
                    <Bell className="h-4.5 w-4.5 text-[#6c618a] dark:text-violet-300" />
                    {t.sectionNotifications}
                  </span>
                  <ChevronIcon className="h-4 w-4 text-[#8c81aa]" />
                </button>

                {expanded === 'notifications' && (
                  <div className="divide-y divide-white/55 dark:divide-white/8 bg-white/40 dark:bg-white/5">
                    <ToggleRow
                      label={t.notifLikesToggle}
                      checked={currentUser.settings.notifications.likes}
                      onChange={(next) =>
                        void handleUpdateSettings({
                          notifications: { ...currentUser.settings.notifications, likes: next },
                        })
                      }
                    />
                    <ToggleRow
                      label={t.notifCommentsToggle}
                      checked={currentUser.settings.notifications.comments}
                      onChange={(next) =>
                        void handleUpdateSettings({
                          notifications: { ...currentUser.settings.notifications, comments: next },
                        })
                      }
                    />
                    <ToggleRow
                      label={t.notifFollowsToggle}
                      checked={currentUser.settings.notifications.follows}
                      onChange={(next) =>
                        void handleUpdateSettings({
                          notifications: { ...currentUser.settings.notifications, follows: next },
                        })
                      }
                    />
                    <ToggleRow
                      label={isAr ? 'الرسائل الخاصة' : 'Direct messages'}
                      checked={currentUser.settings.notifications.messages !== false}
                      onChange={(next) =>
                        void handleUpdateSettings({
                          notifications: { ...currentUser.settings.notifications, messages: next },
                        })
                      }
                    />
                    <ToggleRow
                      label={isAr ? 'الردود على تعليقاتي' : 'Replies to my comments'}
                      checked={currentUser.settings.notifications.replies !== false}
                      onChange={(next) =>
                        void handleUpdateSettings({
                          notifications: { ...currentUser.settings.notifications, replies: next },
                        })
                      }
                    />
                    <ToggleRow
                      label={isAr ? 'الإشارات (@mention)' : 'Mentions (@username)'}
                      checked={currentUser.settings.notifications.mentions !== false}
                      onChange={(next) =>
                        void handleUpdateSettings({
                          notifications: { ...currentUser.settings.notifications, mentions: next },
                        })
                      }
                    />
                  </div>
                )}

                {/* Verification Request */}
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === 'verification' ? 'none' : 'verification')}
                  className="flex w-full min-h-[52px] items-center justify-between gap-3 px-4 text-sm font-semibold text-[#2b2042] dark:text-white"
                >
                  <span className="inline-flex items-center gap-3">
                    <BadgeCheck className="h-4.5 w-4.5 text-[#f04fa6]" />
                    {isAr ? 'توثيق الحساب' : 'Account Verification'}
                  </span>
                  <ChevronIcon className="h-4 w-4 text-[#8c81aa]" />
                </button>
                {expanded === 'verification' && (
                  <div className="space-y-3 bg-white/40 dark:bg-white/5 p-4 text-xs">
                    {currentUser.isFounder || founderStatus?.isCurrentUserFounder ? (
                      <div className="space-y-2 rounded-2xl border border-[#f04fa6]/35 bg-gradient-to-br from-[#f04fa6]/12 via-[#a855f7]/10 to-[#7c3aed]/12 p-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <FounderBadge label={currentUser.founderTitle || 'FOUNDER'} />
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300">
                            <BadgeCheck className="h-4 w-4 fill-[#f04fa6] text-white" />
                            {isAr ? 'توثيق مجاني دائم' : 'Permanent Verification'}
                          </span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-[#4f426d] dark:text-violet-100/85">
                          {isAr
                            ? 'حسابك مفعّل رسمياً بلقب FOUNDER والتوثيق الدائم المرتبط بمعرّف حسابك.'
                            : 'Your account holds the permanent FOUNDER badge and lifetime verification.'}
                        </p>
                      </div>
                    ) : currentUser.verified || verificationState?.verified ? (
                      <p className="font-bold text-emerald-600 dark:text-emerald-300">
                        {isAr ? 'حسابك موثّق بالفعل بشارة التوثيق.' : 'Your account is already verified.'}
                      </p>
                    ) : verificationState?.request?.status === 'pending' ? (
                      <p className="font-semibold text-amber-700 dark:text-amber-300">
                        {isAr ? 'طلب التوثيق الخاص بك قيد المراجعة حالياً.' : 'Your verification request is pending review.'}
                      </p>
                    ) : (
                      <form onSubmit={(e) => void handleSubmitVerification(e)} className="space-y-2.5">
                        {verificationState?.request?.status === 'rejected' && (
                          <p className="text-rose-600 dark:text-rose-300">
                            {isAr ? 'تم رفض الطلب السابق. يمكنك التقديم مرة أخرى.' : 'Previous request was rejected. You may submit again.'}
                          </p>
                        )}
                        <textarea
                          rows={2}
                          required
                          minLength={10}
                          value={verifyReason}
                          onChange={(e) => setVerifyReason(e.target.value)}
                          placeholder={isAr ? 'لماذا ترغب في توثيق حسابك؟' : 'Why should this account be verified?'}
                          className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-xs resize-none"
                        />
                        <input
                          type="url"
                          dir="ltr"
                          value={verifyProofUrl}
                          onChange={(e) => setVerifyProofUrl(e.target.value)}
                          placeholder={isAr ? 'رابط إثبات خارجي (اختياري)' : 'Social proof URL (optional)'}
                          className="liquid-input w-full rounded-2xl px-3.5 py-2 text-xs text-start"
                        />
                        <button
                          type="submit"
                          disabled={submittingVerify}
                          className="liquid-pill-active rounded-full px-5 py-2 text-xs font-bold disabled:opacity-60"
                        >
                          {submittingVerify ? '...' : isAr ? 'إرسال طلب التوثيق' : 'Submit Request'}
                        </button>
                      </form>
                    )}

                    {/* Single-use Founder Activation Code — completely hidden once redeemed or ineligible */}
                    {founderStatus?.canShowActivation && !currentUser.isFounder && (
                      <form
                        onSubmit={(e) => void handleActivateFounder(e)}
                        className="mt-3 space-y-2.5 rounded-2xl border border-[#c084fc]/35 bg-gradient-to-br from-[#f04fa6]/10 via-[#9c7dff]/10 to-white/50 dark:to-white/5 p-3.5"
                      >
                        <div className="flex items-center gap-2 text-xs font-extrabold text-[#2b2042] dark:text-white">
                          <Crown className="h-4 w-4 text-[#f04fa6]" />
                          <span>{isAr ? 'تفعيل كود المؤسس' : 'Founder Activation'}</span>
                        </div>
                        <input
                          type="password"
                          dir="ltr"
                          required
                          autoComplete="off"
                          value={founderCode}
                          onChange={(e) => setFounderCode(e.target.value)}
                          placeholder="RAZ-FND-XXXX-XXXX-XXXX-XXXX"
                          className="liquid-input w-full rounded-2xl px-3.5 py-2 text-xs font-mono tracking-wider text-start"
                        />
                        <button
                          type="submit"
                          disabled={activatingFounder || !founderCode.trim()}
                          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#f04fa6] via-[#b85cff] to-[#7c3aed] px-5 py-2 text-xs font-bold text-white shadow-[0_6px_16px_rgba(240,79,166,0.28)] transition-transform active:scale-95 disabled:opacity-55"
                        >
                          <Crown className="h-3.5 w-3.5" />
                          {activatingFounder
                            ? '...'
                            : isAr
                              ? 'تفعيل عضوية المؤسس'
                              : 'Activate Founder'}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* Active Sessions & Devices */}
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === 'sessions' ? 'none' : 'sessions')}
                  className="flex w-full min-h-[52px] items-center justify-between gap-3 px-4 text-sm font-semibold text-[#2b2042] dark:text-white"
                >
                  <span className="inline-flex items-center gap-3">
                    <Laptop className="h-4.5 w-4.5 text-[#7c3aed] dark:text-violet-300" />
                    {isAr ? 'الأجهزة والجلسات النشطة' : 'Active Sessions & Devices'}
                  </span>
                  <ChevronIcon className="h-4 w-4 text-[#8c81aa]" />
                </button>
                {expanded === 'sessions' && (
                  <div className="space-y-2.5 bg-white/40 dark:bg-white/5 p-4 text-xs">
                    {sessions.length === 0 ? (
                      <p className="text-[#7a6f99]">{isAr ? 'جارٍ التحميل...' : 'Loading...'}</p>
                    ) : (
                      sessions.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-2 rounded-2xl bg-white/70 dark:bg-white/8 px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#1e1633] dark:text-white">
                              {s.deviceName}{' '}
                              {s.isCurrent && (
                                <span className="text-[10px] text-emerald-600 dark:text-emerald-300">
                                  ({isAr ? 'الحالي' : 'Current'})
                                </span>
                              )}
                            </p>
                            <p className="truncate text-[10px] text-[#7a6f99]">
                              {new Date(s.lastActiveAt).toLocaleString()}
                            </p>
                          </div>
                          {!s.isCurrent && (
                            <button
                              type="button"
                              onClick={() => void handleRevokeSession(s.id)}
                              className="shrink-0 rounded-full bg-rose-500/15 px-3 py-1 text-[10.5px] font-bold text-rose-600 dark:text-rose-300"
                            >
                              {isAr ? 'إنهاء' : 'Revoke'}
                            </button>
                          )}
                        </div>
                      ))
                    )}
                    {sessions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => void handleLogoutOthers()}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-rose-500/12 py-2 text-xs font-bold text-rose-600 dark:text-rose-300"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        {isAr ? 'تسجيل الخروج من جميع الأجهزة الأخرى' : 'Log out all other devices'}
                      </button>
                    )}
                  </div>
                )}

                {/* Blocked Users */}
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === 'blocks' ? 'none' : 'blocks')}
                  className="flex w-full min-h-[52px] items-center justify-between gap-3 px-4 text-sm font-semibold text-[#2b2042] dark:text-white"
                >
                  <span className="inline-flex items-center gap-3">
                    <Ban className="h-4.5 w-4.5 text-rose-500" />
                    {isAr ? 'المستخدمون المحظورون' : 'Blocked Users'}
                  </span>
                  <ChevronIcon className="h-4 w-4 text-[#8c81aa]" />
                </button>
                {expanded === 'blocks' && (
                  <div className="space-y-2 bg-white/40 dark:bg-white/5 p-4 text-xs">
                    {blockedUsers.length === 0 ? (
                      <p className="text-[#7a6f99]">
                        {isAr ? 'لا يوجد مستخدمون محظورون.' : 'No blocked users.'}
                      </p>
                    ) : (
                      blockedUsers.map((u) => (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-2 rounded-2xl bg-white/70 dark:bg-white/8 px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Avatar src={u.avatarUrl} name={u.displayName} size={30} />
                            <span className="truncate font-bold text-[#1e1633] dark:text-white">
                              @{u.username}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleUnblock(u.id)}
                            className="shrink-0 rounded-full bg-violet-100 px-3 py-1 font-bold text-[#6d28d9] dark:bg-violet-500/25 dark:text-violet-100"
                          >
                            {isAr ? 'إلغاء الحظر' : 'Unblock'}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}

            {/* Appearance Row (Light / Dark / System) */}
            <div className="flex items-center justify-between gap-2 px-4 py-3">
              <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#2b2042] dark:text-white shrink-0">
                {theme === 'dark' ? (
                  <Moon className="h-4.5 w-4.5 text-violet-300" />
                ) : theme === 'system' ? (
                  <Monitor className="h-4.5 w-4.5 text-sky-500" />
                ) : (
                  <Sun className="h-4.5 w-4.5 text-[#f04fa6]" />
                )}
                {t.themeLabel}
              </span>
              <div className="inline-flex rounded-full bg-white/65 dark:bg-white/10 p-0.5 border border-white/75 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => onThemeChange('light')}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-all ${
                    theme === 'light' ? 'liquid-pill-active' : 'text-[#6c618a] dark:text-violet-200'
                  }`}
                >
                  {t.themeLight}
                </button>
                <button
                  type="button"
                  onClick={() => onThemeChange('dark')}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-all ${
                    theme === 'dark' ? 'liquid-pill-active' : 'text-[#6c618a] dark:text-violet-200'
                  }`}
                >
                  {t.themeDark}
                </button>
                <button
                  type="button"
                  onClick={() => onThemeChange('system')}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-all ${
                    theme === 'system' ? 'liquid-pill-active' : 'text-[#6c618a] dark:text-violet-200'
                  }`}
                >
                  {isAr ? 'النظام' : 'System'}
                </button>
              </div>
            </div>

            {/* Glass Intensity Row */}
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm font-semibold text-[#2b2042] dark:text-white">{t.glassLabel}</span>
              <div className="inline-flex rounded-full bg-white/65 dark:bg-white/10 p-0.5 border border-white/75 dark:border-white/10">
                {(['subtle', 'standard', 'rich'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onGlassChange(lvl)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-all ${
                      glassIntensity === lvl ? 'liquid-pill-active' : 'text-[#6c618a] dark:text-violet-200'
                    }`}
                  >
                    {lvl === 'subtle' ? t.glassSubtle : lvl === 'standard' ? t.glassStandard : t.glassRich}
                  </button>
                ))}
              </div>
            </div>

            {/* Fantasy Font Style Row */}
            <div className="px-4 py-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#2b2042] dark:text-white">
                  <Type className="h-4.5 w-4.5 icon-fantasy-primary" />
                  {lang === 'ar' ? 'نمط الخط' : lang === 'ja' ? 'フォントスタイル' : 'Font Style'}
                </span>
                <span className="text-xs font-bold text-[#ff2e5f] dark:text-[#ff7a98]">
                  {(() => {
                    const active = FONT_PRESETS.find((f) => f.id === fontStyle) || FONT_PRESETS[0];
                    return lang === 'ar' ? active.labelAr : lang === 'ja' ? active.labelJa : active.labelEn;
                  })()}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {FONT_PRESETS.map((preset) => {
                  const selected = fontStyle === preset.id;
                  const sampleFamily =
                    preset.id === 'royal'
                      ? "'Cinzel', 'Amiri', 'Noto Serif JP', serif"
                      : preset.id === 'mystic'
                      ? "'Cormorant Garamond', 'El Messiri', 'Noto Serif JP', serif"
                      : preset.id === 'dreamy'
                      ? "'Quicksand', 'Cairo', 'M PLUS Rounded 1c', sans-serif"
                      : "'Plus Jakarta Sans', 'IBM Plex Sans Arabic', 'Noto Sans JP', sans-serif";
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onFontStyleChange(preset.id)}
                      className={`flex flex-col items-start rounded-2xl px-3 py-2 text-start transition-all active:scale-95 ${
                        selected
                          ? 'border border-[#ff2e5f]/50 bg-gradient-to-br from-[#ff2e5f]/15 via-[#c084fc]/15 to-[#7c3aed]/12 shadow-sm'
                          : 'border border-white/75 bg-white/55 hover:bg-white/85 dark:border-white/10 dark:bg-white/8'
                      }`}
                    >
                      <span
                        className={`text-[13px] font-bold leading-snug ${
                          selected ? 'text-[#ff2e5f] dark:text-[#ff92ab]' : 'text-[#2b2042] dark:text-white'
                        }`}
                        style={{ fontFamily: sampleFamily }}
                      >
                        {lang === 'ar' ? preset.sampleAr : preset.sampleEn}
                      </span>
                      <span className="mt-0.5 text-[10.5px] font-semibold text-[#7a6f99] dark:text-violet-200/75">
                        {lang === 'ar' ? preset.labelAr : lang === 'ja' ? preset.labelJa : preset.labelEn}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Language Row — 12 Global Languages */}
            <div className="px-4 py-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#2b2042] dark:text-white">
                  <Globe className="h-4.5 w-4.5 text-[#6c618a] dark:text-violet-300" />
                  {t.languageLabel}
                </span>
                <span className="text-xs font-bold text-[#7c3aed] dark:text-violet-200">
                  {SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.nativeName}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {SUPPORTED_LANGUAGES.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => onLanguageChange(opt.code)}
                    dir={opt.dir}
                    className={`min-h-[34px] rounded-full px-2 text-xs font-bold transition-all active:scale-95 ${
                      lang === opt.code
                        ? 'liquid-pill-active shadow-sm'
                        : 'border border-white/75 bg-white/55 text-[#4c3f6b] hover:bg-white/85 dark:border-white/10 dark:bg-white/8 dark:text-violet-100'
                    }`}
                  >
                    {opt.nativeName}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Minimal Android Permissions Card (No Location) — strictly reflects REAL OS/browser permission state */}
          <div className="liquid-glass rounded-[26px] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#1e1633] dark:text-white">{t.permissionsTitle}</h3>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#7a6f99] dark:text-violet-200/75">
                  {t.permissionsHint}
                </p>
              </div>
              {permStatus.isNative && (
                <button
                  type="button"
                  onClick={() => openAppSettingsNatively()}
                  className="shrink-0 rounded-full border border-violet-300/60 bg-white/75 px-2.5 py-1 text-[10px] font-bold text-[#6d28d9] transition active:scale-95 dark:border-white/15 dark:bg-white/10 dark:text-violet-200"
                >
                  {isAr ? 'إعدادات النظام' : 'System Settings'}
                </button>
              )}
            </div>
            {(
              [
                {
                  key: 'photos',
                  icon: <ImageIcon className="h-4 w-4 text-[#7c3aed]" />,
                  label: t.permPhotos,
                  state: permStatus.photos,
                  request: () => {
                    requestMediaPermissionsNatively();
                    window.setTimeout(() => void readPermissionsStatus().then(setPermStatus), 600);
                  },
                  accent: 'bg-violet-100 text-[#6d28d9] dark:bg-violet-500/25 dark:text-violet-100',
                },
                {
                  key: 'camera',
                  icon: <Camera className="h-4 w-4 text-[#f04fa6]" />,
                  label: t.permCamera,
                  state: permStatus.camera,
                  request: () => {
                    requestCameraPermissionNatively();
                    window.setTimeout(() => void readPermissionsStatus().then(setPermStatus), 600);
                  },
                  accent: 'bg-pink-100 text-[#be185d] dark:bg-pink-500/25 dark:text-pink-100',
                },
                {
                  key: 'notifications',
                  icon: <Bell className="h-4 w-4 text-sky-500" />,
                  label: t.permNotifications,
                  state: permStatus.notifications,
                  request: () => {
                    requestNotificationPermissionNatively();
                    window.setTimeout(() => void readPermissionsStatus().then(setPermStatus), 600);
                  },
                  accent: 'bg-sky-100 text-sky-700 dark:bg-sky-500/25 dark:text-sky-100',
                },
              ] as {
                key: string;
                icon: ReactNode;
                label: string;
                state: RealPermissionState;
                request: () => void;
                accent: string;
              }[]
            ).map((row) => (
              <div
                key={row.key}
                className="flex items-center justify-between gap-2 rounded-2xl bg-white/50 dark:bg-white/6 px-3 py-2"
              >
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#2b2042] dark:text-white">
                    {row.icon}
                    {row.label}
                  </span>
                  <span
                    className={`mt-0.5 block text-[10px] font-bold ${
                      row.state === 'granted'
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : row.state === 'partial'
                        ? 'text-amber-600 dark:text-amber-300'
                        : row.state === 'denied'
                        ? 'text-rose-600 dark:text-rose-300'
                        : 'text-[#8c81aa]'
                    }`}
                  >
                    {row.state === 'granted'
                      ? isAr
                        ? 'ممنوحة فعلياً'
                        : 'Granted'
                      : row.state === 'partial'
                      ? isAr
                        ? 'وصول جزئي للصور المحددة'
                        : 'Selected photos only'
                      : row.state === 'denied'
                      ? isAr
                        ? 'غير ممنوحة'
                        : 'Not granted'
                      : isAr
                      ? 'يُطلب عند الاستخدام'
                      : 'Requested when needed'}
                  </span>
                </div>
                {row.state === 'granted' ? (
                  <span className="shrink-0 rounded-full bg-emerald-500/15 px-3 py-1 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                    {isAr ? 'مفعّلة' : 'Active'}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (row.state === 'denied' && permStatus.isNative && row.key === 'photos') {
                        requestMediaPermissionsNatively();
                        return;
                      }
                      row.request();
                    }}
                    className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition active:scale-95 ${row.accent}`}
                  >
                    {row.state === 'partial' ? (isAr ? 'إدارة' : 'Manage') : t.permGrant}
                  </button>
                )}
              </div>
            ))}
            {permStatus.isNative && (
              <p className="text-[10px] leading-relaxed text-[#7a6f99] dark:text-violet-200/70">
                {isAr
                  ? 'في Android 13 و14+ يُستخدم منتقي الصور الآمن تلقائياً دون الحاجة لصلاحية الوصول الكامل لكل المعرض.'
                  : 'On Android 13/14+, the system Photo Picker is used automatically without requiring full library access.'}
              </p>
            )}
          </div>

          {/* Secondary Card: Admin Dashboard & About App */}
          <div className="liquid-glass divide-y divide-white/65 dark:divide-white/8 overflow-hidden rounded-[26px]">
            {currentUser && onOpenAdmin && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
                className="flex w-full min-h-[50px] items-center justify-between gap-3 px-4 text-sm font-semibold text-[#7c3aed] dark:text-violet-200"
              >
                <span className="inline-flex items-center gap-3">
                  <ShieldAlert className="h-4.5 w-4.5 icon-fantasy-secondary" />
                  {isAr ? 'لوحة الإدارة والإشراف' : 'Admin & Moderation Dashboard'}
                </span>
                <ChevronIcon className="h-4 w-4 text-[#8c81aa]" />
              </button>
            )}
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-[#2b2042] dark:text-white">
              <span className="inline-flex items-center gap-3">
                <Info className="h-4.5 w-4.5 icon-fantasy-muted" />
                {t.aboutApp}
              </span>
              <span dir="ltr" className="text-xs font-medium text-[#7a6f99]">RIM AZUMI</span>
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-[#2b2042] dark:text-white">
              <span className="inline-flex items-center gap-3">
                <HelpCircle className="h-4.5 w-4.5 text-[#6c618a] dark:text-violet-300" />
                {t.helpSupport}
              </span>
              <span className="text-xs font-medium text-[#7a6f99]">24/7</span>
            </div>
          </div>

          {/* Reference Soft-Pink Pill Buttons: Log Out & Delete Account */}
          {currentUser && (
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex min-h-[48px] w-full items-center justify-center rounded-full border border-pink-200/90 bg-gradient-to-r from-[#fce7f3]/90 to-[#f3e8ff]/90 dark:border-pink-400/25 dark:from-pink-500/20 dark:to-violet-500/20 text-sm font-bold text-[#db2777] dark:text-pink-200 shadow-sm transition-transform active:scale-[0.985]"
              >
                {t.signOut}
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-full border border-rose-200/90 bg-gradient-to-r from-[#ffe4e6]/90 to-[#fce7f3]/90 dark:border-rose-400/25 dark:from-rose-500/20 dark:to-pink-500/20 text-sm font-bold text-[#e11d48] dark:text-rose-200 shadow-sm transition-transform active:scale-[0.985]"
                >
                  {t.deleteAccount}
                </button>
              ) : (
                <div className="rounded-[24px] border border-rose-300/60 bg-rose-500/12 p-4 text-center space-y-2.5">
                  <p className="text-xs font-semibold text-rose-700 dark:text-rose-200">{t.confirmDeleteAccount}</p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDeleteAccount()}
                      className="rounded-full bg-rose-600 px-5 py-2 text-xs font-bold text-white"
                    >
                      {t.confirm}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="liquid-glass-subtle rounded-full px-5 py-2 text-xs font-semibold text-[#2b2042] dark:text-white"
                    >
                      {t.cancel}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
