import { useState } from 'react';
import { Bell, Heart, Bookmark, MessageCircle, UserPlus, CheckCheck, AtSign, Reply, Mail, BadgeCheck } from 'lucide-react';
import { formatRelativeTime, getTranslations } from '../i18n';
import type { Language, NotificationItem } from '../types';
import { Avatar } from './Avatar';

interface NotificationsViewProps {
  lang: Language;
  signedIn: boolean;
  items: NotificationItem[];
  onRequireAuth: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpenPost: (postId: string) => void;
  onOpenUser: (userId: string) => void;
  onOpenConversation?: (conversationId: string, actorId: string) => void;
}

export function NotificationsView({
  lang,
  signedIn,
  items,
  onRequireAuth,
  onMarkRead,
  onMarkAllRead,
  onOpenPost,
  onOpenUser,
  onOpenConversation,
}: NotificationsViewProps) {
  const t = getTranslations(lang);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  if (!signedIn) {
    return (
      <div className="animate-page-enter liquid-glass mx-auto mt-10 max-w-md rounded-[32px] p-8 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-[#f472b6]/25 via-[#c084fc]/25 to-[#7cc4ff]/25 text-[#d946ef] dark:text-pink-300">
          <Bell className="h-7 w-7" />
        </div>
        <h2 className="mt-4 text-lg font-extrabold text-[#1e1633] dark:text-white">{t.signInPromptTitle}</h2>
        <p className="mt-2 text-sm text-[#6c618a] dark:text-violet-200/80">{t.signInPromptBody}</p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="liquid-btn-primary mt-5 inline-flex min-h-[48px] items-center justify-center rounded-full px-6 text-sm font-bold"
        >
          {t.goSignIn}
        </button>
      </div>
    );
  }

  const visible = filter === 'unread' ? items.filter((n) => !n.read) : items;
  const unreadCount = items.filter((n) => !n.read).length;

  const isAr = lang === 'ar';

  const getIcon = (type: NotificationItem['type']) => {
    if (type === 'like') return <Heart className="h-3.5 w-3.5 text-[#f04fa6] fill-current" />;
    if (type === 'save') return <Bookmark className="h-3.5 w-3.5 text-[#8b5cf6] fill-current" />;
    if (type === 'comment') return <MessageCircle className="h-3.5 w-3.5 text-[#6366f1]" />;
    if (type === 'reply') return <Reply className="h-3.5 w-3.5 text-[#8b5cf6]" />;
    if (type === 'message') return <Mail className="h-3.5 w-3.5 text-[#f04fa6]" />;
    if (type === 'mention') return <AtSign className="h-3.5 w-3.5 text-[#0ea5e9]" />;
    if (type === 'verification') return <BadgeCheck className="h-3.5 w-3.5 text-[#f04fa6] fill-pink-100" />;
    return <UserPlus className="h-3.5 w-3.5 text-[#0ea5e9]" />;
  };

  const getActionText = (type: NotificationItem['type']) => {
    if (type === 'like') return t.notifLiked;
    if (type === 'save') return t.notifSaved;
    if (type === 'comment') return t.notifCommented;
    if (type === 'reply') return isAr ? 'ردّ على تعليقك' : 'replied to your comment';
    if (type === 'message') return isAr ? 'أرسل لك رسالة خاصة' : 'sent you a direct message';
    if (type === 'mention') return isAr ? 'أشار إلى حسابك' : 'mentioned you';
    if (type === 'verification') return isAr ? 'تم تحديث حالة توثيق حسابك' : 'updated your account verification status';
    return t.notifFollowed;
  };

  return (
    <section className="animate-page-enter mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight text-[#1e1633] dark:text-white">
          {t.notificationsTitle}
        </h1>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="liquid-glass-subtle inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-4 text-xs font-bold text-[#c026d3] dark:text-pink-300"
          >
            <CheckCheck className="h-4 w-4" />
            {t.markAllRead}
          </button>
        )}
      </div>

      <div className="inline-flex rounded-full bg-white/55 dark:bg-white/10 p-1 border border-white/75 dark:border-white/10">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`min-h-[36px] rounded-full px-4 text-xs font-bold transition-all ${
            filter === 'all' ? 'liquid-pill-active' : 'text-[#6c618a] dark:text-violet-200'
          }`}
        >
          {t.allTab}
        </button>
        <button
          type="button"
          onClick={() => setFilter('unread')}
          className={`min-h-[36px] rounded-full px-4 text-xs font-bold tabular-nums transition-all ${
            filter === 'unread' ? 'liquid-pill-active' : 'text-[#6c618a] dark:text-violet-200'
          }`}
        >
          {t.unreadTab} ({unreadCount})
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="liquid-glass rounded-[28px] py-14 text-center">
          <Bell className="mx-auto h-8 w-8 text-violet-400" />
          <p className="mt-3 text-sm text-[#6c618a] dark:text-violet-200/75">{t.noNotifications}</p>
        </div>
      ) : (
        <div className="liquid-glass divide-y divide-white/65 dark:divide-white/8 overflow-hidden rounded-[28px]">
          {visible.map((notif) => (
            <button
              key={notif.id}
              type="button"
              onClick={() => {
                if (!notif.read) onMarkRead(notif.id);
                if (notif.type === 'message' && onOpenConversation) {
                  onOpenConversation(notif.conversationId || '', notif.actor.id);
                } else if (notif.postId) {
                  onOpenPost(notif.postId);
                } else {
                  onOpenUser(notif.actor.id);
                }
              }}
              className={`flex w-full items-center gap-3.5 px-4 py-3.5 text-start transition-colors hover:bg-white/50 dark:hover:bg-white/5 ${
                !notif.read ? 'bg-[#fce7f3]/45 dark:bg-pink-500/10' : ''
              }`}
            >
              <div className="relative shrink-0">
                <Avatar src={notif.actor.avatarUrl} name={notif.actor.displayName} size={44} />
                <span className="absolute -bottom-0.5 -end-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white dark:bg-[#1f1734] shadow-sm">
                  {getIcon(notif.type)}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm text-[#1e1633] dark:text-white leading-snug">
                  <span className="font-bold">{notif.actor.displayName}</span>{' '}
                  <span className="text-[#5c5079] dark:text-violet-200/85">{getActionText(notif.type)}</span>
                </p>
                {notif.commentPreview && (
                  <p className="mt-0.5 truncate text-xs text-[#7a6f99] dark:text-violet-200/70">
                    “{notif.commentPreview}”
                  </p>
                )}
                <p className="mt-1 text-[11px] text-[#8c81aa]">{formatRelativeTime(notif.createdAt, lang)}</p>
              </div>

              {notif.postImageUrl && (
                <img
                  src={notif.postImageUrl}
                  alt={notif.postTitle || ''}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-2xl object-cover border border-white/80"
                />
              )}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
