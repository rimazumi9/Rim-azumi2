import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  BadgeCheck,
  Check,
  CheckCheck,
  ImagePlus,
  MessageCircle,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api, isStandaloneEmbeddedApp } from '../api';
import type { ConversationItem, CurrentUser, Language, MessageItem, PublicUser } from '../types';
import { compressImageForUpload, MAX_IMAGE_UPLOAD_BYTES } from '../utils/platform';
import { realtimeClient } from '../utils/realtime';
import { FounderBadge } from './FounderBadge';

interface MessagesViewProps {
  language: Language;
  currentUser: CurrentUser | null;
  initialUserId?: string | null;
  onClearInitialUser: () => void;
  onRequireAuth: () => void;
  onOpenProfile: (userId: string) => void;
  onUnreadChange: (count: number) => void;
  onToast: (msg: string) => void;
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  language,
  currentUser,
  initialUserId,
  onClearInitialUser,
  onRequireAuth,
  onOpenProfile,
  onUnreadChange,
  onToast,
}) => {
  const isAr = language === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const offline = isStandaloneEmbeddedApp();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<PublicUser[]>([]);
  const [activeConv, setActiveConv] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [text, setText] = useState('');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);

  const loadConversations = async () => {
    if (!currentUser || offline) return;
    try {
      const res = await api.getConversations();
      setConversations(res.conversations);
      const totalUnread = res.conversations.reduce((acc, c) => acc + c.unreadCount, 0);
      onUnreadChange(totalUnread);
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    if (!currentUser || offline) return;
    void loadConversations();
    api
      .getSuggestedUsers()
      .then((res) => setSuggestedUsers(res.users))
      .catch(() => {});
  }, [currentUser?.id, offline]);

  useEffect(() => {
    if (!initialUserId || !currentUser || offline) return;
    if (initialUserId === currentUser.id) {
      onClearInitialUser();
      return;
    }
    api
      .createOrGetConversation(initialUserId)
      .then((res) => {
        onClearInitialUser();
        void openConversation(res.conversation);
        void loadConversations();
      })
      .catch((err) => {
        onClearInitialUser();
        onToast(err instanceof Error ? err.message : isAr ? 'تعذر بدء المحادثة' : 'Could not start chat');
      });
  }, [initialUserId, currentUser?.id, offline]);

  const openConversation = async (conv: ConversationItem) => {
    setActiveConv(conv);
    setOtherTyping(false);
    setLoading(true);
    try {
      const res = await api.getMessages(conv.id);
      setActiveConv(res.conversation);
      setMessages(res.messages);
      if (res.conversation.unreadCount > 0) {
        await api.markConversationRead(conv.id);
        void loadConversations();
      }
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      onToast(err instanceof Error ? err.message : isAr ? 'تعذر تحميل الرسائل' : 'Failed to load messages');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const unsub = realtimeClient.subscribe((ev) => {
      if (ev.type === 'dm:new') {
        if (activeConv && ev.conversationId === activeConv.id) {
          setMessages((prev) => (prev.some((m) => m.id === ev.message.id) ? prev : [...prev, ev.message]));
          api.markConversationRead(activeConv.id).catch(() => {});
          setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
        }
        void loadConversations();
      } else if (ev.type === 'dm:sent') {
        if (activeConv && ev.conversationId === activeConv.id) {
          setMessages((prev) => (prev.some((m) => m.id === ev.message.id) ? prev : [...prev, ev.message]));
        }
        void loadConversations();
      } else if (ev.type === 'dm:delivered') {
        if (activeConv && ev.conversationId === activeConv.id) {
          const ids = new Set(ev.messageIds);
          setMessages((prev) =>
            prev.map((m) => (ids.has(m.id) && m.status === 'sent' ? { ...m, status: 'delivered', deliveredAt: ev.deliveredAt } : m))
          );
        }
      } else if (ev.type === 'dm:read') {
        if (activeConv && ev.conversationId === activeConv.id) {
          const ids = new Set(ev.messageIds);
          setMessages((prev) =>
            prev.map((m) => (ids.has(m.id) ? { ...m, status: 'read', readAt: ev.readAt } : m))
          );
        }
      } else if (ev.type === 'dm:typing') {
        if (activeConv && ev.conversationId === activeConv.id && ev.userId !== currentUser?.id) {
          setOtherTyping(ev.isTyping);
        }
      }
    });
    return unsub;
  }, [activeConv?.id, currentUser?.id]);

  const handleTyping = (val: string) => {
    setText(val);
    if (!activeConv) return;
    realtimeClient.sendTyping(activeConv.id, val.length > 0);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      realtimeClient.sendTyping(activeConv.id, false);
    }, 1800);
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      onToast(isAr ? 'الحد الأقصى لحجم الصورة 20 ميجابايت' : 'Maximum image size is 20 MB');
      return;
    }
    try {
      const { dataUrl } = await compressImageForUpload(file);
      setPendingImage(dataUrl);
    } catch {
      onToast(isAr ? 'تعذر قراءة الصورة' : 'Could not read image');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || sending) return;
    const cleanText = text.trim();
    if (!cleanText && !pendingImage) return;
    setSending(true);
    try {
      let imageUrl: string | undefined;
      if (pendingImage) {
        const up = await api.uploadImage(pendingImage);
        imageUrl = up.url;
      }
      const res = await api.sendMessage(activeConv.id, { text: cleanText, imageUrl });
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      setText('');
      setPendingImage(null);
      realtimeClient.sendTyping(activeConv.id, false);
      void loadConversations();
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err) {
      onToast(err instanceof Error ? err.message : isAr ? 'فشل إرسال الرسالة' : 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!activeConv) return;
    try {
      const res = await api.toggleBlock(activeConv.participant.id);
      setActiveConv((prev) =>
        prev ? { ...prev, isBlockedByMe: res.blocked, isBlockedEitherWay: res.blocked } : prev
      );
      onToast(
        res.blocked
          ? isAr
            ? 'تم حظر المستخدم'
            : 'User blocked'
          : isAr
            ? 'تم إلغاء الحظر'
            : 'User unblocked'
      );
      void loadConversations();
    } catch (err) {
      onToast(err instanceof Error ? err.message : isAr ? 'حدث خطأ' : 'Error');
    }
  };

  if (!currentUser) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 text-center">
        <div className="liquid-glass-card rounded-[28px] p-8">
          <MessageCircle className="mx-auto mb-3 h-10 w-10 text-[#d94d99]" />
          <h2 className="text-lg font-extrabold text-[#1c1630] dark:text-white">
            {isAr ? 'الرسائل الخاصة' : 'Direct Messages'}
          </h2>
          <p className="mt-2 text-sm text-[#5c527a] dark:text-[#c7bce6]">
            {isAr
              ? 'سجّل الدخول للتواصل مع اللاعبين وإرسال الصور فورياً.'
              : 'Sign in to chat with players and share screenshots instantly.'}
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-5 rounded-full bg-gradient-to-r from-[#f04fa6] to-[#8f5cf6] px-7 py-2.5 text-sm font-bold text-white shadow-lg"
          >
            {isAr ? 'تسجيل الدخول' : 'Sign In'}
          </button>
        </div>
      </div>
    );
  }

  if (offline) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 text-center">
        <div className="liquid-glass-card rounded-[28px] p-8">
          <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-[#8f5cf6]" />
          <h2 className="text-lg font-extrabold text-[#1c1630] dark:text-white">
            {isAr ? 'الرسائل المباشرة تحتاج اتصالاً بالخادم' : 'Live DMs require a connected server'}
          </h2>
          <p className="mt-2 text-sm text-[#5c527a] dark:text-[#c7bce6]">
            {isAr
              ? 'أنت حالياً في الوضع المحلي المستقل داخل التطبيق. ستعمل المحادثات الفورية تلقائياً عند ربط رابط الخادم.'
              : 'You are currently using standalone offline mode. Real-time messaging activates automatically when connected to your backend server.'}
          </p>
        </div>
      </div>
    );
  }

  if (activeConv) {
    return (
      <div className="mx-auto flex h-[calc(100dvh-132px)] max-w-2xl flex-col px-2 pt-2">
        <div className="liquid-glass-bar mb-2 flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveConv(null)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/60 text-[#2b2147] dark:bg-white/10 dark:text-white"
            >
              <BackIcon className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenProfile(activeConv.participant.id)}
              className="flex min-w-0 items-center gap-2.5 text-start"
            >
              {activeConv.participant.avatarUrl ? (
                <img
                  src={activeConv.participant.avatarUrl}
                  alt={activeConv.participant.displayName}
                  className="h-9 w-9 rounded-full object-cover ring-2 ring-white/80"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#f04fa6] to-[#8f5cf6] text-xs font-bold text-white">
                  {activeConv.participant.displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="truncate text-sm font-bold text-[#1c1630] dark:text-white">
                    {activeConv.participant.displayName}
                  </span>
                  {activeConv.participant.verified && (
                    <BadgeCheck className="h-4 w-4 shrink-0 fill-[#f04fa6] text-white" />
                  )}
                  {activeConv.participant.isFounder && (
                    <FounderBadge compact label={activeConv.participant.founderTitle || 'FOUNDER'} />
                  )}
                </div>
                <p className="text-[11px] text-[#6d628c] dark:text-[#b8acd8]">
                  {otherTyping
                    ? isAr
                      ? 'يكتب الآن...'
                      : 'Typing...'
                    : activeConv.participant.isOnline
                      ? isAr
                        ? 'متصل الآن'
                        : 'Online'
                      : `@${activeConv.participant.username}`}
                </p>
              </div>
            </button>
          </div>
          <button
            type="button"
            onClick={handleToggleBlock}
            title={activeConv.isBlockedByMe ? (isAr ? 'إلغاء الحظر' : 'Unblock') : isAr ? 'حظر المستخدم' : 'Block user'}
            className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              activeConv.isBlockedByMe
                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
            }`}
          >
            <Ban className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {activeConv.isBlockedByMe ? (isAr ? 'فك الحظر' : 'Unblock') : isAr ? 'حظر' : 'Block'}
            </span>
          </button>
        </div>

        <div className="liquid-glass-card flex-1 space-y-2.5 overflow-y-auto rounded-[24px] p-3">
          {loading ? (
            <p className="py-10 text-center text-xs text-[#6d628c] dark:text-[#b8acd8]">
              {isAr ? 'جارٍ التحميل...' : 'Loading...'}
            </p>
          ) : messages.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#6d628c] dark:text-[#b8acd8]">
              {isAr ? 'ابدأ المحادثة بإرسال رسالة أو صورة!' : 'Start the conversation with a message or image!'}
            </p>
          ) : (
            messages.map((m) => {
              const mine = m.senderId === currentUser.id;
              return (
                <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                      mine
                        ? 'bg-gradient-to-br from-[#f04fa6] to-[#8f5cf6] text-white'
                        : 'bg-white/80 text-[#1c1630] dark:bg-white/12 dark:text-white'
                    }`}
                  >
                    {m.imageUrl && (
                      <img
                        src={m.imageUrl}
                        alt=""
                        className="mb-1.5 max-h-64 w-full rounded-xl object-cover"
                      />
                    )}
                    {m.text && <p className="whitespace-pre-wrap break-words leading-relaxed">{m.text}</p>}
                    <div
                      className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                        mine ? 'text-white/80' : 'text-[#756a94] dark:text-[#afa4cc]'
                      }`}
                    >
                      <span>
                        {new Date(m.createdAt).toLocaleTimeString(isAr ? 'ar' : 'en', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {mine &&
                        (m.status === 'read' ? (
                          <CheckCheck className="h-3.5 w-3.5 text-sky-200" />
                        ) : m.status === 'delivered' ? (
                          <CheckCheck className="h-3.5 w-3.5 text-white/80" />
                        ) : (
                          <Check className="h-3.5 w-3.5 text-white/75" />
                        ))}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {activeConv.isBlockedEitherWay ? (
          <div className="mt-2 rounded-2xl bg-rose-500/15 px-4 py-3 text-center text-xs font-semibold text-rose-700 dark:text-rose-200">
            {isAr ? 'تم إيقاف المراسلة بسبب الحظر.' : 'Messaging is disabled because of a block.'}
          </div>
        ) : (
          <form onSubmit={handleSend} className="mt-2 space-y-2">
            {pendingImage && (
              <div className="relative inline-block">
                <img src={pendingImage} alt="" className="h-20 w-20 rounded-xl object-cover ring-2 ring-white/80" />
                <button
                  type="button"
                  onClick={() => setPendingImage(null)}
                  className="absolute -top-2 -end-2 flex h-6 w-6 items-center justify-center rounded-full bg-rose-500 text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <div className="liquid-glass-bar flex items-center gap-2 rounded-full px-2 py-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePickImage}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/60 text-[#7d52c4] dark:bg-white/10 dark:text-[#d8bfff]"
              >
                <ImagePlus className="h-4.5 w-4.5" />
              </button>
              <input
                type="text"
                value={text}
                onChange={(e) => handleTyping(e.target.value)}
                placeholder={isAr ? 'اكتب رسالة...' : 'Write a message...'}
                className="min-w-0 flex-1 bg-transparent px-2 text-sm text-[#1c1630] placeholder-[#7e729c] focus:outline-none dark:text-white dark:placeholder-[#9e92bd]"
              />
              <button
                type="submit"
                disabled={sending || (!text.trim() && !pendingImage)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-[#f04fa6] to-[#8f5cf6] text-white disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-3 pt-3 pb-24">
      <h2 className="mb-3 px-1 text-xl font-black text-[#1c1630] dark:text-white">
        {isAr ? 'الرسائل الخاصة' : 'Direct Messages'}
      </h2>

      {suggestedUsers.length > 0 && (
        <div className="mb-4">
          <p className="mb-2 px-1 text-xs font-bold text-[#6d628c] dark:text-[#b8acd8]">
            {isAr ? 'بدء محادثة جديدة' : 'Start a new chat'}
          </p>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {suggestedUsers.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={async () => {
                  try {
                    const res = await api.createOrGetConversation(u.id);
                    void openConversation(res.conversation);
                    void loadConversations();
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Error');
                  }
                }}
                className="flex shrink-0 flex-col items-center gap-1 rounded-2xl bg-white/55 px-3 py-2 text-center backdrop-blur-md transition hover:bg-white/75 dark:bg-white/8"
              >
                {u.avatarUrl ? (
                  <img src={u.avatarUrl} alt={u.displayName} className="h-11 w-11 rounded-full object-cover" />
                ) : (
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-[#f04fa6] to-[#8f5cf6] text-sm font-bold text-white">
                    {u.displayName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <span className="max-w-[72px] truncate text-[11px] font-semibold text-[#1c1630] dark:text-white">
                  {u.displayName}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {conversations.length === 0 ? (
        <div className="liquid-glass-card rounded-[26px] p-10 text-center">
          <MessageCircle className="mx-auto mb-2.5 h-9 w-9 text-[#c482e8]" />
          <p className="text-sm font-semibold text-[#4e446b] dark:text-[#d7cceb]">
            {isAr ? 'لا توجد محادثات بعد' : 'No conversations yet'}
          </p>
          <p className="mt-1 text-xs text-[#73688f] dark:text-[#aba0c9]">
            {isAr
              ? 'اختر لاعباً من المقترحين أو من صفحته الشخصية لبدء المحادثة.'
              : 'Pick a player above or from their profile to start chatting.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => openConversation(c)}
              className="liquid-glass-card flex w-full items-center gap-3 rounded-2xl p-3 text-start transition hover:scale-[1.01]"
            >
              <div className="relative shrink-0">
                {c.participant.avatarUrl ? (
                  <img
                    src={c.participant.avatarUrl}
                    alt={c.participant.displayName}
                    className="h-12 w-12 rounded-full object-cover ring-2 ring-white/70"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#f04fa6] to-[#8f5cf6] text-base font-bold text-white">
                    {c.participant.displayName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                {c.participant.isOnline && (
                  <span className="absolute bottom-0 end-0 h-3.5 w-3.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#1e1733]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1">
                    <span className="truncate text-sm font-bold text-[#1c1630] dark:text-white">
                      {c.participant.displayName}
                    </span>
                    {c.participant.verified && (
                      <BadgeCheck className="h-4 w-4 shrink-0 fill-[#f04fa6] text-white" />
                    )}
                    {c.participant.isFounder && (
                      <FounderBadge compact label={c.participant.founderTitle || 'FOUNDER'} />
                    )}
                  </div>
                  <span className="shrink-0 text-[10px] text-[#756a94] dark:text-[#afa4cc]">
                    {new Date(c.lastMessageAt).toLocaleTimeString(isAr ? 'ar' : 'en', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <p className="truncate text-xs text-[#645982] dark:text-[#c0b5dd]">
                    {c.lastMessage?.text || (c.lastMessage?.imageUrl ? (isAr ? '📷 صورة' : '📷 Image') : '')}
                  </p>
                  {c.unreadCount > 0 && (
                    <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#f04fa6] px-1.5 text-[10px] font-bold text-white">
                      {c.unreadCount}
                    </span>
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
