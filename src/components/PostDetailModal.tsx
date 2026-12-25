import { useEffect, useState } from 'react';
import {
  X,
  Heart,
  Bookmark,
  Share2,
  Send,
  Trash2,
  Pencil,
  Gamepad2,
  Eye,
  MessageCircle,
  Check,
  BadgeCheck,
  ArrowLeft,
  ArrowRight,
  Download,
  Flag,
  FolderPlus,
  EyeOff,
  Ban,
  Reply,
} from 'lucide-react';
import { api } from '../api';
import { FounderBadge } from './FounderBadge';
import { formatRelativeTime, getTranslations } from '../i18n';
import type { CommentItem, CurrentUser, Language, PostItem } from '../types';
import { downloadImageNatively, shareTextNatively } from '../utils/platform';
import { Avatar } from './Avatar';

interface PostDetailModalProps {
  postId: string | null;
  lang: Language;
  currentUser: CurrentUser | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onPostMutated: (post: PostItem) => void;
  onPostDeleted: (postId: string) => void;
  onEditPost: (post: PostItem) => void;
  onSelectGame: (gameId: string) => void;
  onSelectAuthor: (userId: string) => void;
  onSearchTag: (tag: string) => void;
  onOpenCollections?: (postId: string) => void;
  onReportPost?: (post: PostItem) => void;
  onHidePost?: (postId: string) => void;
  onBlockUser?: (userId: string) => void;
  onNotify: (msg: string) => void;
}

export function PostDetailModal({
  postId,
  lang,
  currentUser,
  onClose,
  onRequireAuth,
  onPostMutated,
  onPostDeleted,
  onEditPost,
  onSelectGame,
  onSelectAuthor,
  onSearchTag,
  onOpenCollections,
  onReportPost,
  onHidePost,
  onBlockUser,
  onNotify,
}: PostDetailModalProps) {
  const isAr = lang === 'ar';
  const t = getTranslations(lang);
  const [post, setPost] = useState<PostItem | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [sendingComment, setSendingComment] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (!postId) {
      setPost(null);
      setComments([]);
      setReplyTo(null);
      return;
    }
    setLoading(true);
    setConfirmingDelete(false);
    setImgFailed(false);
    setReplyTo(null);
    api
      .getPostDetail(postId)
      .then((res) => {
        setPost(res.post);
        setComments(res.comments);
        onPostMutated(res.post);
      })
      .catch(() => setPost(null))
      .finally(() => setLoading(false));
  }, [postId]);

  if (!postId) return null;

  const isOwner = Boolean(currentUser && post && currentUser.id === post.authorId);

  const handleLike = async () => {
    if (!post) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      const res = await api.toggleLike(post.id);
      const updated = { ...post, likedByMe: res.liked, likesCount: res.likesCount };
      setPost(updated);
      onPostMutated(updated);
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleSave = async () => {
    if (!post) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      const res = await api.toggleSave(post.id);
      const updated = { ...post, savedByMe: res.saved, savesCount: res.savesCount };
      setPost(updated);
      onPostMutated(updated);
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleFollow = async () => {
    if (!post) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      const res = await api.toggleFollow(post.author.id);
      const updated = {
        ...post,
        author: { ...post.author, isFollowing: res.following, followersCount: res.followersCount },
      };
      setPost(updated);
      onPostMutated(updated);
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleShare = async () => {
    if (!post) return;
    const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    await shareTextNatively(post.title, shareUrl);
    setCopied(true);
    onNotify(t.copiedLink);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = async () => {
    if (!post || downloading) return;
    setDownloading(true);
    try {
      const ok = await downloadImageNatively(post.imageUrl, post.title || `rim_azumi_${post.id}`);
      onNotify(ok ? t.imageSaved : t.downloadFailed);
    } finally {
      setDownloading(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || !commentText.trim()) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setSendingComment(true);
    try {
      const res = await api.addComment(post.id, commentText.trim(), replyTo?.id);
      setComments((prev) => [...prev, res.comment]);
      const updated = { ...post, commentsCount: res.commentsCount };
      setPost(updated);
      onPostMutated(updated);
      setCommentText('');
      setReplyTo(null);
    } catch (err) {
      onNotify((err as Error).message);
    } finally {
      setSendingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!post) return;
    try {
      const res = await api.deleteComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      const updated = { ...post, commentsCount: res.commentsCount };
      setPost(updated);
      onPostMutated(updated);
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleDeletePost = async () => {
    if (!post) return;
    try {
      await api.deletePost(post.id);
      onNotify(t.postDeleted);
      onPostDeleted(post.id);
      onClose();
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const gameLabel = post ? (lang === 'ar' ? post.game.nameAr || post.game.name : post.game.name) : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-[#23183c]/50 p-0 backdrop-blur-md sm:items-center sm:p-5"
      onClick={onClose}
    >
      <div
        className="animate-fade-up liquid-glass-strong relative flex h-[100dvh] w-full max-w-5xl flex-col overflow-hidden rounded-none border-0 sm:h-auto sm:max-h-[92vh] sm:rounded-[32px] sm:border lg:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Floating back & share controls matching reference screen 6 */}
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="absolute top-4 start-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/65 bg-white/35 text-white backdrop-blur-xl shadow-md transition-transform active:scale-95 lg:hidden"
        >
          {lang === 'ar' ? <ArrowRight className="h-5 w-5" /> : <ArrowLeft className="h-5 w-5" />}
        </button>

        {post && (
          <div className="absolute top-4 end-4 z-20 flex items-center gap-2 lg:hidden">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownload()}
              aria-label={t.download}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/65 bg-white/35 text-white backdrop-blur-xl shadow-md transition-transform active:scale-95 disabled:opacity-60"
            >
              <Download className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label={t.share}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/65 bg-white/35 text-white backdrop-blur-xl shadow-md transition-transform active:scale-95"
            >
              {copied ? <Check className="h-4.5 w-4.5" /> : <Share2 className="h-4.5 w-4.5" />}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="absolute top-3.5 end-3.5 z-20 hidden lg:flex h-10 w-10 items-center justify-center rounded-full border border-white/80 bg-white/75 text-[#2b2042] backdrop-blur-xl shadow-sm transition-transform active:scale-95 dark:bg-[#1f1734]/75 dark:text-white"
        >
          <X className="h-5 w-5" />
        </button>

        {loading || !post ? (
          <div className="flex min-h-[340px] w-full items-center justify-center text-sm text-[#6c618a] dark:text-violet-200">
            {t.loading}
          </div>
        ) : (
          <>
            {/* Media Frame (~46% height on mobile matching reference screen 6) */}
            <div className="relative flex w-full shrink-0 items-center justify-center bg-[#1e1532]/15 dark:bg-black/35 h-[46dvh] sm:h-auto sm:max-h-[45vh] lg:h-auto lg:w-[55%] lg:max-h-[90vh] overflow-hidden">
              {!imgFailed ? (
                <img
                  src={post.imageUrl}
                  alt={post.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover sm:object-contain lg:max-h-[90vh]"
                />
              ) : (
                <div
                  className="flex h-72 w-full flex-col items-center justify-center text-white"
                  style={{ background: `linear-gradient(135deg, ${post.game.accentFrom}, ${post.game.accentTo})` }}
                >
                  <Gamepad2 className="h-12 w-12" />
                  <span className="mt-2 font-semibold">{gameLabel}</span>
                </div>
              )}
            </div>

            {/* Overlapping Rounded Frosted Lavender Sheet matching reference screen 6 */}
            <div className="relative z-10 -mt-6 flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[28px] border-t border-white/80 bg-gradient-to-b from-white/82 via-[#f6f1ff]/90 to-[#f0e8ff]/95 shadow-[0_-12px_32px_rgba(92,58,164,0.16)] backdrop-blur-2xl sm:mt-0 sm:rounded-none sm:border-t-0 dark:from-[#1f1734]/90 dark:to-[#171128]/95">
              <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
                {/* Author Row */}
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectAuthor(post.author.id);
                      onClose();
                    }}
                    className="flex min-w-0 items-center gap-2.5 text-start"
                  >
                    <Avatar src={post.author.avatarUrl} name={post.author.displayName} size={42} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-sm font-bold text-[#1e1633] dark:text-white">
                          {post.author.displayName}
                        </span>
                        {post.author.verified && (
                          <BadgeCheck className="h-4 w-4 shrink-0 fill-[#f04fa6] text-white dark:text-[#1f1734]" />
                        )}
                        {post.author.isFounder && (
                          <FounderBadge compact label={post.author.founderTitle || 'FOUNDER'} />
                        )}
                      </div>
                      <p className="text-[11px] text-[#7a6f99] dark:text-violet-200/75">
                        {formatRelativeTime(post.createdAt, lang)} ·{' '}
                        <span className="inline-flex items-center gap-0.5 tabular-nums">
                          <Eye className="inline h-3 w-3" /> {post.viewsCount}
                        </span>
                      </p>
                    </div>
                  </button>

                  {!isOwner ? (
                    <button
                      type="button"
                      onClick={() => void handleFollow()}
                      className={`min-h-[36px] shrink-0 rounded-full px-4 text-xs font-bold transition-all active:scale-95 ${
                        post.author.isFollowing
                          ? 'liquid-glass-subtle text-[#2b2042] dark:text-white'
                          : 'bg-white/95 text-[#2b2042] border border-white shadow-sm hover:bg-white dark:bg-violet-500/25 dark:text-white'
                      }`}
                    >
                      {post.author.isFollowing ? t.following : t.follow}
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEditPost(post);
                        }}
                        aria-label={t.edit}
                        className="liquid-glass-subtle flex h-9 w-9 items-center justify-center rounded-full text-[#4c3f6b] dark:text-violet-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(true)}
                        aria-label={t.delete}
                        className="liquid-glass-subtle flex h-9 w-9 items-center justify-center rounded-full text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {confirmingDelete && (
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-rose-400/35 bg-rose-500/12 px-4 py-2.5 text-xs">
                    <span className="font-semibold text-rose-700 dark:text-rose-200">{t.confirmDeletePost}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button type="button" onClick={() => setConfirmingDelete(false)} className="px-2.5 py-1 font-medium">
                        {t.cancel}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePost()}
                        className="rounded-full bg-rose-500 px-3 py-1 font-bold text-white"
                      >
                        {t.delete}
                      </button>
                    </div>
                  </div>
                )}

                <h2 className="mt-4 text-lg font-extrabold text-[#1e1633] dark:text-white leading-snug">
                  {post.title}
                </h2>
                {post.description && (
                  <p className="mt-1.5 text-sm leading-relaxed text-[#5c5079] dark:text-violet-100/85">
                    {post.description}
                  </p>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectGame(post.game.id);
                      onClose();
                    }}
                    className="rounded-full bg-violet-100/90 dark:bg-violet-500/25 px-3 py-1 text-xs font-bold text-[#6d28d9] dark:text-violet-200"
                  >
                    {gameLabel}
                  </button>
                  {post.hashtags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        onSearchTag(tag);
                        onClose();
                      }}
                      dir="ltr"
                      className="text-xs font-semibold text-[#7c3aed] dark:text-pink-300 hover:underline"
                    >
                      #{tag}
                    </button>
                  ))}
                </div>

                {/* Action Strip matching reference */}
                <div className="mt-4 flex items-center justify-between border-y border-violet-200/70 dark:border-white/10 py-3 text-sm font-bold text-[#3f335c] dark:text-violet-100 tabular-nums">
                  <button
                    type="button"
                    onClick={() => void handleLike()}
                    className="inline-flex items-center gap-1.5 transition-transform active:scale-90"
                  >
                    <Heart
                      className={`h-5 w-5 ${
                        post.likedByMe ? 'fill-[#f04fa6] text-[#f04fa6]' : 'fill-[#f04fa6]/15 text-[#f04fa6]'
                      }`}
                    />
                    {post.likesCount}
                  </button>

                  <span className="inline-flex items-center gap-1.5">
                    <MessageCircle className="h-5 w-5 text-[#6c618a] dark:text-violet-200" />
                    {comments.length}
                  </span>

                  <button
                    type="button"
                    onClick={() => void handleSave()}
                    className="inline-flex items-center gap-1.5 transition-transform active:scale-90"
                  >
                    <Bookmark
                      className={`h-5 w-5 ${
                        post.savedByMe ? 'fill-[#8b5cf6] text-[#8b5cf6]' : 'text-[#6c618a] dark:text-violet-200'
                      }`}
                    />
                    {post.savesCount}
                  </button>

                  <button
                    type="button"
                    disabled={downloading}
                    onClick={() => void handleDownload()}
                    aria-label={t.download}
                    className="liquid-pill-active inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-transform active:scale-95 disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{downloading ? t.downloading : t.download}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleShare()}
                    aria-label={t.share}
                    className="inline-flex items-center gap-1 text-[#6c618a] dark:text-violet-200 transition-transform active:scale-90"
                  >
                    {copied ? <Check className="h-5 w-5 text-emerald-500" /> : <Share2 className="h-5 w-5" />}
                  </button>
                </div>

                {/* Quick Collections & Safety Strip */}
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {onOpenCollections && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onRequireAuth();
                          return;
                        }
                        onOpenCollections(post.id);
                      }}
                      className="liquid-glass-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-[#4c3f6b] dark:text-violet-100"
                    >
                      <FolderPlus className="h-3.5 w-3.5 text-[#8b5cf6]" />
                      {isAr ? 'حفظ في مجموعة' : 'Save to Collection'}
                    </button>
                  )}
                  {!isOwner && onReportPost && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onRequireAuth();
                          return;
                        }
                        onReportPost(post);
                      }}
                      className="liquid-glass-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-[#6c618a] dark:text-violet-200"
                    >
                      <Flag className="h-3.5 w-3.5 text-amber-500" />
                      {isAr ? 'إبلاغ' : 'Report'}
                    </button>
                  )}
                  {!isOwner && onHidePost && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onRequireAuth();
                          return;
                        }
                        onHidePost(post.id);
                        onClose();
                      }}
                      className="liquid-glass-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-[#6c618a] dark:text-violet-200"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      {isAr ? 'إخفاء' : 'Hide'}
                    </button>
                  )}
                  {!isOwner && onBlockUser && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onRequireAuth();
                          return;
                        }
                        onBlockUser(post.author.id);
                        onClose();
                      }}
                      className="liquid-glass-subtle inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-300"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      {isAr ? 'حظر' : 'Block'}
                    </button>
                  )}
                </div>

                {/* Comments */}
                <div className="mt-4">
                  <h3 className="text-sm font-bold text-[#1e1633] dark:text-white tabular-nums">
                    {t.comments} ({comments.length})
                  </h3>

                  {comments.length === 0 ? (
                    <p className="py-5 text-center text-xs text-[#7a6f99] dark:text-violet-200/70">{t.noComments}</p>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {comments.map((cmt) => {
                        const isReply = Boolean(cmt.parentId);
                        const parentComment = isReply ? comments.find((p) => p.id === cmt.parentId) : null;
                        return (
                          <div key={cmt.id} className={`flex items-start gap-2.5 ${isReply ? 'ms-8' : ''}`}>
                            <Avatar src={cmt.author.avatarUrl} name={cmt.author.displayName} size={isReply ? 26 : 32} />
                            <div className="min-w-0 flex-1 rounded-2xl border border-white/80 bg-white/70 dark:border-white/10 dark:bg-white/6 px-3.5 py-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1 truncate text-xs font-bold text-[#1e1633] dark:text-white">
                                  {cmt.author.displayName}
                                  {cmt.author.verified && (
                                    <BadgeCheck className="h-3.5 w-3.5 shrink-0 fill-[#f04fa6] text-white dark:text-[#1f1734]" />
                                  )}
                                  {cmt.author.isFounder && (
                                    <FounderBadge compact label={cmt.author.founderTitle || 'FOUNDER'} />
                                  )}
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10.5px] text-[#8478a6] dark:text-violet-200/65">
                                    {formatRelativeTime(cmt.createdAt, lang)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyTo(cmt);
                                      setCommentText((prev) =>
                                        prev.includes(`@${cmt.author.username}`) ? prev : `@${cmt.author.username} `
                                      );
                                    }}
                                    aria-label={isAr ? 'رد' : 'Reply'}
                                    className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-[#7c3aed] dark:text-violet-300"
                                  >
                                    <Reply className="h-3 w-3" />
                                  </button>
                                  {(currentUser?.id === cmt.authorId || isOwner) && (
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteComment(cmt.id)}
                                      aria-label={t.delete}
                                      className="text-slate-400 hover:text-rose-500"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                              {parentComment && (
                                <p className="mt-0.5 text-[10px] font-semibold text-[#7c3aed] dark:text-violet-300">
                                  {isAr ? 'رد على' : 'Replying to'} @{parentComment.author.username}
                                </p>
                              )}
                              <p className="mt-1 text-xs leading-relaxed text-[#4c3f6b] dark:text-violet-100/90 break-words">
                                {cmt.content.split(/(\s+)/).map((tok, idx) => {
                                  if (tok.startsWith('#') && tok.length > 1) {
                                    const cleanTag = tok.slice(1).replace(/[^\p{L}\p{N}_]/gu, '');
                                    return (
                                      <button
                                        key={idx}
                                        type="button"
                                        dir="ltr"
                                        onClick={() => {
                                          onSearchTag(cleanTag);
                                          onClose();
                                        }}
                                        className="font-semibold text-[#f04fa6] hover:underline"
                                      >
                                        {tok}
                                      </button>
                                    );
                                  }
                                  if (tok.startsWith('@') && tok.length > 1) {
                                    return (
                                      <span key={idx} dir="ltr" className="font-semibold text-[#7c3aed] dark:text-violet-300">
                                        {tok}
                                      </span>
                                    );
                                  }
                                  return <span key={idx}>{tok}</span>;
                                })}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Sticky Comment Composer matching reference bottom bar */}
              <div className="border-t border-white/75 dark:border-white/10 bg-white/60 dark:bg-[#1f1734]/75 backdrop-blur-2xl">
                {replyTo && (
                  <div className="flex items-center justify-between gap-2 px-4 pt-2 text-[11px] font-semibold text-[#7c3aed] dark:text-violet-200">
                    <span>
                      {isAr ? 'رد على تعليق' : 'Replying to'} @{replyTo.author.username}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTo(null)}
                      className="rounded-full p-0.5 hover:bg-white/60 dark:hover:bg-white/10"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <form
                  onSubmit={(e) => void handleAddComment(e)}
                  className="flex items-center gap-2 px-4 py-3 pb-safe"
                >
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={
                      replyTo
                        ? isAr
                          ? `اكتب رداً على @${replyTo.author.username}...`
                          : `Reply to @${replyTo.author.username}...`
                        : t.addCommentPlaceholder
                    }
                    className="liquid-input flex-1 rounded-full px-4 py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={sendingComment || !commentText.trim()}
                    aria-label={t.send}
                    className="liquid-pill-active flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-45 transition-transform active:scale-90"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
