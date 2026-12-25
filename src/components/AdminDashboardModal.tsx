import React, { useEffect, useState } from 'react';
import {
  Activity,
  BadgeCheck,
  Ban,
  BarChart3,
  DatabaseBackup,
  Flag,
  RotateCcw,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api';
import { FounderBadge } from './FounderBadge';
import type {
  ActivityLogItem,
  AdminStats,
  AdminStatus,
  BackupFileInfo,
  CurrentUser,
  Language,
  PublicUser,
  ReportItem,
  UserRole,
  VerificationRequestItem,
} from '../types';

interface AdminDashboardModalProps {
  open: boolean;
  language: Language;
  currentUser: CurrentUser | null;
  onClose: () => void;
  onUserUpdated: (user: CurrentUser) => void;
  onToast: (msg: string) => void;
}

type AdminTab = 'overview' | 'users' | 'reports' | 'verify' | 'activity' | 'backups';

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  open,
  language,
  currentUser,
  onClose,
  onUserUpdated,
  onToast,
}) => {
  const isAr = language === 'ar';
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [claimPasscode, setClaimPasscode] = useState('');
  const [tab, setTab] = useState<AdminTab>('overview');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [verifications, setVerifications] = useState<VerificationRequestItem[]>([]);
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [busy, setBusy] = useState(false);

  const loadStatus = async () => {
    try {
      const s = await api.getAdminStatus();
      setStatus(s);
      if (s.canAccess) {
        void loadTabData('overview', s.role);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error');
    }
  };

  const loadTabData = async (nextTab: AdminTab, role?: UserRole) => {
    setBusy(true);
    try {
      if (nextTab === 'overview') {
        const res = await api.getAdminStats();
        setStats(res.stats);
      } else if (nextTab === 'users') {
        const res = await api.getAdminUsers();
        setUsers(res.users);
      } else if (nextTab === 'reports') {
        const res = await api.getAdminReports();
        setReports(res.reports);
      } else if (nextTab === 'verify') {
        const res = await api.getAdminVerifications();
        setVerifications(res.requests);
      } else if (nextTab === 'activity') {
        const res = await api.getAdminActivity();
        setLogs(res.logs);
      } else if (nextTab === 'backups' && (role || status?.role) === 'admin') {
        const res = await api.getAdminBackups();
        setBackups(res.backups);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Permission denied');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (open && currentUser) {
      void loadStatus();
    }
  }, [open, currentUser?.id]);

  if (!open) return null;

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.claimAdmin(claimPasscode);
      onUserUpdated(res.user);
      setClaimPasscode('');
      onToast(isAr ? 'تم تفعيل حساب المدير بنجاح' : 'Admin access activated');
      await loadStatus();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#f4eeff]/95 backdrop-blur-2xl dark:bg-[#120d22]/96">
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col overflow-hidden px-3 pt-4 pb-6">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-[#f04fa6]" />
            <h2 className="text-lg font-black text-[#1c1630] dark:text-white">
              {isAr ? 'لوحة الإدارة والأمان' : 'Admin & Moderation'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/70 text-[#2b2147] dark:bg-white/10 dark:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {status?.setupNeeded && !status.canAccess ? (
          <form onSubmit={handleClaim} className="liquid-glass-card mx-auto mt-10 max-w-md space-y-3 rounded-[28px] p-6">
            <h3 className="text-base font-black text-[#1c1630] dark:text-white">
              {isAr ? 'إعداد حساب المدير الأول' : 'First-Run Admin Setup'}
            </h3>
            <p className="text-xs text-[#645982] dark:text-[#c7bce6]">
              {status.envPasscodeRequired
                ? isAr
                  ? 'أدخل رمز الإدارة المضبوط في إعدادات الخادم لتفعيل صلاحية المدير.'
                  : 'Enter the server ADMIN_PASSWORD to claim initial admin privileges.'
                : isAr
                  ? 'لا يوجد مدير مسجل بعد. اختر كلمة مرور إدارية قوية (8 أحرف على الأقل) لمرة واحدة لتفعيل حسابك كمدير.'
                  : 'No admin exists yet. Choose an 8+ character passcode to claim one-time initial admin access.'}
            </p>
            <input
              type="password"
              value={claimPasscode}
              onChange={(e) => setClaimPasscode(e.target.value)}
              placeholder={isAr ? 'رمز الإدارة (8+ أحرف)' : 'Admin passcode (8+ chars)'}
              className="w-full rounded-2xl bg-white/80 px-3.5 py-2.5 text-sm text-[#1c1630] focus:outline-none dark:bg-white/10 dark:text-white"
            />
            <button
              type="submit"
              className="w-full rounded-full bg-gradient-to-r from-[#f04fa6] to-[#8f5cf6] py-2.5 text-sm font-bold text-white"
            >
              {isAr ? 'تفعيل لوحة الإدارة' : 'Activate Admin Dashboard'}
            </button>
          </form>
        ) : !status?.canAccess ? (
          <div className="liquid-glass-card mx-auto mt-10 max-w-md rounded-[28px] p-8 text-center">
            <p className="text-sm font-bold text-[#1c1630] dark:text-white">
              {isAr ? 'ليس لديك صلاحية للوصول إلى لوحة الإدارة.' : 'You do not have permission to access this panel.'}
            </p>
          </div>
        ) : (
          <>
            <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { id: 'overview', label: isAr ? 'الإحصائيات' : 'Overview', icon: BarChart3 },
                  { id: 'users', label: isAr ? 'المستخدمون' : 'Users', icon: Users },
                  { id: 'reports', label: isAr ? 'البلاغات' : 'Reports', icon: Flag },
                  { id: 'verify', label: isAr ? 'التوثيق' : 'Verification', icon: BadgeCheck },
                  { id: 'activity', label: isAr ? 'السجل' : 'Activity', icon: Activity },
                  ...(status.role === 'admin'
                    ? [{ id: 'backups' as const, label: isAr ? 'النسخ الاحتياطي' : 'Backups', icon: DatabaseBackup }]
                    : []),
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      void loadTabData(item.id);
                    }}
                    className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                      tab === item.id
                        ? 'bg-gradient-to-r from-[#f04fa6] to-[#8f5cf6] text-white'
                        : 'bg-white/65 text-[#493e66] dark:bg-white/10 dark:text-[#dcd3f2]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto pb-6">
              {busy && (
                <p className="py-4 text-center text-xs text-[#6d628c]">{isAr ? 'جارٍ التحديث...' : 'Loading...'}</p>
              )}

              {tab === 'overview' && stats && (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    [isAr ? 'المستخدمون' : 'Users', stats.usersTotal],
                    [isAr ? 'تسجيلات 24س' : 'New (24h)', stats.usersNew24h],
                    [isAr ? 'المنشورات' : 'Posts', stats.postsTotal],
                    [isAr ? 'منشورات 24س' : 'Posts (24h)', stats.postsNew24h],
                    [isAr ? 'الموثقون' : 'Verified', stats.verifiedUsers],
                    [isAr ? 'المحظورون' : 'Suspended', stats.bannedUsers],
                    [isAr ? 'بلاغات معلّقة' : 'Pending Reports', stats.pendingReports],
                    [isAr ? 'طلبات توثيق' : 'Pending Verify', stats.pendingVerifications],
                    [isAr ? 'الرسائل' : 'Messages', stats.messagesTotal],
                    [isAr ? 'التعليقات' : 'Comments', stats.commentsTotal],
                    [isAr ? 'النسخ الاحتياطية' : 'Backups', stats.backupsCount],
                    [isAr ? 'تسجيلات 7 أيام' : 'New (7d)', stats.usersNew7d],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="liquid-glass-card rounded-2xl p-3.5">
                      <p className="text-[11px] font-semibold text-[#6d628c] dark:text-[#b8acd8]">{label}</p>
                      <p className="mt-1 text-2xl font-black text-[#1c1630] dark:text-white">{val}</p>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'users' &&
                users.map((u) => (
                  <div
                    key={u.id}
                    className="liquid-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#1c1630] dark:text-white">{u.displayName}</span>
                        {u.verified && <BadgeCheck className="h-4 w-4 fill-[#f04fa6] text-white" />}
                        {u.isFounder && <FounderBadge compact label={u.founderTitle || 'FOUNDER'} />}
                        <span className="rounded-full bg-[#8f5cf6]/15 px-2 py-0.5 text-[10px] font-bold text-[#6f42c1] dark:text-[#d8c2ff]">
                          {u.role}
                        </span>
                        {u.banned && (
                          <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-600">
                            {isAr ? 'موقوف' : 'Banned'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#73688f] dark:text-[#b2a7d1]">
                        @{u.username} {u.email ? `· ${u.email}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!u.verifiedPermanent && !u.isFounder ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.updateAdminUser(u.id, { verified: !u.verified });
                            void loadTabData('users');
                          }}
                          className="rounded-full bg-[#f04fa6]/15 px-3 py-1 text-[11px] font-bold text-[#c73486]"
                        >
                          {u.verified ? (isAr ? 'إلغاء توثيق' : 'Unverify') : isAr ? 'توثيق' : 'Verify'}
                        </button>
                      ) : (
                        <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          {isAr ? 'توثيق دائم' : 'Permanent'}
                        </span>
                      )}
                      {status.role === 'admin' && u.id !== currentUser?.id && (
                        <select
                          value={u.role || 'user'}
                          onChange={async (e) => {
                            await api.updateAdminUser(u.id, { role: e.target.value as UserRole });
                            void loadTabData('users');
                          }}
                          className="rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-bold text-[#1c1630] dark:bg-white/15 dark:text-white"
                        >
                          <option value="user">user</option>
                          <option value="moderator">moderator</option>
                          <option value="admin">admin</option>
                        </select>
                      )}
                      {u.id !== currentUser?.id && !u.isFounder && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.updateAdminUser(u.id, { banned: !u.banned });
                            void loadTabData('users');
                          }}
                          className="flex items-center gap-1 rounded-full bg-rose-500/15 px-3 py-1 text-[11px] font-bold text-rose-600"
                        >
                          <Ban className="h-3 w-3" />
                          {u.banned ? (isAr ? 'فك إيقاف' : 'Unban') : isAr ? 'إيقاف' : 'Ban'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}

              {tab === 'reports' &&
                (reports.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[#6d628c]">{isAr ? 'لا توجد بلاغات.' : 'No reports.'}</p>
                ) : (
                  reports.map((r) => (
                    <div key={r.id} className="liquid-glass-card space-y-2 rounded-2xl p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#1c1630] dark:text-white">
                          {r.targetType.toUpperCase()} · {r.reason}
                        </span>
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          {r.status}
                        </span>
                      </div>
                      {r.details && <p className="text-xs text-[#5d527d] dark:text-[#c7bce6]">{r.details}</p>}
                      <div className="flex flex-wrap gap-1.5">
                        {r.targetType === 'post' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await api.deleteAdminPost(r.targetId);
                              await api.updateAdminReport(r.id, { status: 'resolved', actionNote: 'Post deleted' });
                              onToast(isAr ? 'تم حذف المنشور المخالف' : 'Post deleted');
                              void loadTabData('reports');
                            }}
                            className="flex items-center gap-1 rounded-full bg-rose-500 px-3 py-1 text-[11px] font-bold text-white"
                          >
                            <Trash2 className="h-3 w-3" />
                            {isAr ? 'حذف المنشور' : 'Delete post'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await api.updateAdminReport(r.id, { status: 'resolved' });
                            void loadTabData('reports');
                          }}
                          className="rounded-full bg-emerald-500/20 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                        >
                          {isAr ? 'تم الحل' : 'Resolve'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.updateAdminReport(r.id, { status: 'dismissed' });
                            void loadTabData('reports');
                          }}
                          className="rounded-full bg-white/70 px-3 py-1 text-[11px] font-bold text-[#5d527d] dark:bg-white/10 dark:text-white"
                        >
                          {isAr ? 'تجاهل' : 'Dismiss'}
                        </button>
                      </div>
                    </div>
                  ))
                ))}

              {tab === 'verify' &&
                (verifications.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[#6d628c]">
                    {isAr ? 'لا توجد طلبات توثيق.' : 'No verification requests.'}
                  </p>
                ) : (
                  verifications.map((v) => (
                    <div key={v.id} className="liquid-glass-card space-y-2 rounded-2xl p-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-[#1c1630] dark:text-white">
                          {v.user?.displayName || v.userId} (@{v.user?.username})
                        </span>
                        <span className="rounded-full bg-[#8f5cf6]/15 px-2 py-0.5 text-[10px] font-bold text-[#6f42c1] dark:text-[#d8c2ff]">
                          {v.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#5d527d] dark:text-[#c7bce6]">{v.reason}</p>
                      {v.socialProofUrl && (
                        <a
                          href={v.socialProofUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block truncate text-xs font-semibold text-[#f04fa6] underline"
                        >
                          {v.socialProofUrl}
                        </a>
                      )}
                      {v.status === 'pending' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await api.updateAdminVerification(v.id, { status: 'approved' });
                              onToast(isAr ? 'تمت الموافقة والتوثيق' : 'Approved & verified');
                              void loadTabData('verify');
                            }}
                            className="rounded-full bg-emerald-500 px-3.5 py-1 text-xs font-bold text-white"
                          >
                            {isAr ? 'موافقة وتوثيق' : 'Approve'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.updateAdminVerification(v.id, { status: 'rejected' });
                              void loadTabData('verify');
                            }}
                            className="rounded-full bg-rose-500/20 px-3.5 py-1 text-xs font-bold text-rose-600"
                          >
                            {isAr ? 'رفض' : 'Reject'}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                ))}

              {tab === 'activity' &&
                logs.map((l) => (
                  <div key={l.id} className="liquid-glass-card flex items-center justify-between gap-2 rounded-2xl p-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1c1630] dark:text-white">
                        {l.actorDisplayName} · {l.action}
                      </p>
                      {l.meta && <p className="truncate text-[11px] text-[#73688f] dark:text-[#b2a7d1]">{l.meta}</p>}
                    </div>
                    <span className="shrink-0 text-[10px] text-[#7d719c]">
                      {new Date(l.createdAt).toLocaleString(isAr ? 'ar' : 'en')}
                    </span>
                  </div>
                ))}

              {tab === 'backups' && status.role === 'admin' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await api.createAdminBackup();
                      setBackups(res.backups);
                      onToast(isAr ? 'تم إنشاء نسخة احتياطية بنجاح' : 'Backup created');
                    }}
                    className="flex items-center gap-2 rounded-full bg-gradient-to-r from-[#f04fa6] to-[#8f5cf6] px-5 py-2.5 text-xs font-bold text-white shadow-md"
                  >
                    <DatabaseBackup className="h-4 w-4" />
                    {isAr ? 'إنشاء نسخة احتياطية الآن' : 'Create Backup Now'}
                  </button>
                  {backups.map((b) => (
                    <div key={b.fileName} className="liquid-glass-card flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#1c1630] dark:text-white">{b.fileName}</p>
                        <p className="text-[11px] text-[#73688f] dark:text-[#b2a7d1]">
                          {Math.round(b.sizeBytes / 1024)} KB · {b.usersCount} {isAr ? 'مستخدم' : 'users'} · {b.postsCount}{' '}
                          {isAr ? 'منشور' : 'posts'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.restoreAdminBackup(b.fileName);
                          onToast(isAr ? 'تمت استعادة النسخة الاحتياطية بنجاح' : 'Backup restored');
                          void loadTabData('backups');
                        }}
                        className="flex items-center gap-1 rounded-full bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {isAr ? 'استعادة' : 'Restore'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
