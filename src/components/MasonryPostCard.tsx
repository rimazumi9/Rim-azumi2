import { useState } from 'react';
import {
  Heart,
  Bookmark,
  MessageCircle,
  Share2,
  Gamepad2,
  BadgeCheck,
  MoreHorizontal,
} from 'lucide-react';
import { formatRelativeTime, getTranslations } from '../i18n';
import type { Language, PostItem } from '../types';
import { Avatar } from './Avatar';
import { FounderBadge } from './FounderBadge';

interface MasonryPostCardProps {
  post: PostItem;
  lang: Language;
  compact?: boolean;
  featured?: boolean;
  gridTile?: boolean;
  isOwnPost?: boolean;
  onOpen: (post: PostItem) => void;
  onToggleLike: (post: PostItem) => void;
  onToggleSave: (post: PostItem) => void;
  onToggleFollow?: (userId: string) => void;
  onSelectGame: (gameId: string) => void;
  onSelectAuthor: (userId: string) => void;
  onShare?: (post: PostItem) => void;
}

export function MasonryPostCard({
  post,
  lang,
  compact = false,
  featured = false,
  gridTile = false,
  isOwnPost = false,
  onOpen,
  onToggleLike,
  onToggleSave,
  onToggleFollow,
  onSelectGame,
  onSelectAuthor,
  onShare,
}: MasonryPostCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [heartPop, setHeartPop] = useState(false);
  const [savePop, setSavePop] = useState(false);
  const t = getTranslations(lang);
  const gameName = lang === 'ar' ? post.game.nameAr || post.game.name : post.game.name;

  const handleLikeClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setHeartPop(true);
    window.setTimeout(() => setHeartPop(false), 320);
    onToggleLike(post);
  };

  const handleSaveClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSavePop(true);
    window.setTimeout(() => setSavePop(false), 320);
    onToggleSave(post);
  };

  const handleShareClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onShare?.(post);
  };

  const handleFollowClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleFollow?.(post.author.id);
  };

  // Profile 3-column tight photo grid tile (matches reference screen 8)
  if (gridTile) {
    return (
      <button
        type="button"
        onClick={() => onOpen(post)}
        className="group relative aspect-square w-full overflow-hidden rounded-[16px] border border-white/75 dark:border-white/12 bg-violet-100/70 dark:bg-violet-950/50 shadow-[0_6px_18px_rgba(124,92,200,0.12)] transition-transform duration-200 active:scale-[0.96]"
      >
        {!imgFailed ? (
          <img
            src={post.imageUrl}
            alt={post.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center text-white"
            style={{ background: `linear-gradient(135deg, ${post.game.accentFrom}, ${post.game.accentTo})` }}
          >
            <Gamepad2 className="h-6 w-6" />
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 rounded-[16px] ring-1 ring-inset ring-white/40" />
      </button>
    );
  }

  // Game Category Featured Hero Post (matches bottom-left screen 5 first post)
  if (featured) {
    return (
      <article
        onClick={() => onOpen(post)}
        className="group cursor-pointer liquid-glass overflow-hidden rounded-[26px] p-2 transition-all duration-200"
      >
        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[20px] bg-violet-100/70 dark:bg-violet-950/50">
          {!imgFailed ? (
            <img
              src={post.imageUrl}
              alt={post.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div
              className="flex h-full w-full flex-col items-center justify-center p-4 text-white"
              style={{ background: `linear-gradient(135deg, ${post.game.accentFrom}, ${post.game.accentTo})` }}
            >
              <Gamepad2 className="h-10 w-10" />
              <span className="mt-2 text-xs font-semibold">{gameName}</span>
            </div>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between px-2 pb-1 text-[13px] font-bold text-[#2b2042] dark:text-violet-100 tabular-nums">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleLikeClick}
              aria-label="Like"
              className="inline-flex min-h-[30px] items-center gap-1.5 transition-transform active:scale-90"
            >
              <Heart
                className={`h-5 w-5 ${
                  post.likedByMe
                    ? 'fill-[#f04fa6] text-[#f04fa6]'
                    : 'fill-[#f04fa6]/25 text-[#f04fa6]'
                } ${heartPop ? 'animate-pop-heart' : ''}`}
              />
              <span>{post.likesCount}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(post);
              }}
              aria-label="Comments"
              className="inline-flex min-h-[30px] items-center gap-1.5 text-[#3f335c] dark:text-violet-200"
            >
              <MessageCircle className="h-5 w-5" />
              <span>{post.commentsCount}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveClick}
              aria-label="Save"
              className="inline-flex min-h-[30px] items-center text-[#3f335c] dark:text-violet-200 transition-transform active:scale-90"
            >
              <Bookmark
                className={`h-5 w-5 ${
                  post.savedByMe ? 'fill-[#8b5cf6] text-[#8b5cf6]' : ''
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(post);
            }}
            aria-label="More"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#5f537e] dark:text-violet-200 hover:bg-white/60"
          >
            <MoreHorizontal className="h-4.5 w-4.5" />
          </button>
        </div>
      </article>
    );
  }

  // Compact 2-Column Game Grid Tile (matches bottom-left screen 5 bottom row)
  if (compact) {
    return (
      <article
        onClick={() => onOpen(post)}
        className="group cursor-pointer"
      >
        <div className="liquid-glass overflow-hidden rounded-[22px] p-1.5 transition-all duration-200 hover:-translate-y-0.5">
          <div className="relative aspect-[4/4.2] w-full overflow-hidden rounded-[17px] bg-violet-100/70 dark:bg-violet-950/50">
            {!imgFailed ? (
              <img
                src={post.imageUrl}
                alt={post.title}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
              />
            ) : (
              <div
                className="flex h-full w-full flex-col items-center justify-center p-3 text-white"
                style={{ background: `linear-gradient(135deg, ${post.game.accentFrom}, ${post.game.accentTo})` }}
              >
                <Gamepad2 className="h-7 w-7" />
              </div>
            )}
          </div>
          <div className="flex items-center justify-between px-1.5 pb-0.5 pt-1.5 text-[11px] text-[#4c3f6b] dark:text-violet-100 tabular-nums">
            <button
              type="button"
              onClick={handleLikeClick}
              className="inline-flex items-center gap-1 font-semibold"
            >
              <Heart
                className={`h-3.5 w-3.5 ${
                  post.likedByMe ? 'fill-[#f04fa6] text-[#f04fa6]' : 'text-[#f04fa6]'
                } ${heartPop ? 'animate-pop-heart' : ''}`}
              />
              {post.likesCount}
            </button>
            <span className="inline-flex items-center gap-1 text-[#6c618a] dark:text-violet-200/75">
              <MessageCircle className="h-3.5 w-3.5" />
              {post.commentsCount}
            </span>
            <button
              type="button"
              onClick={handleSaveClick}
              aria-label="Save"
              className="transition-transform active:scale-90"
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${
                  post.savedByMe ? 'fill-[#9c7dff] text-[#9c7dff]' : 'text-[#6c618a] dark:text-violet-200/80'
                }`}
              />
            </button>
          </div>
        </div>
      </article>
    );
  }

  // Primary Home Feed Editorial Card (single-column full-width on mobile matching screen 3; Masonry on md+)
  return (
    <article
      className="masonry-item group cursor-pointer"
      onClick={() => onOpen(post)}
    >
      <div className="liquid-glass overflow-hidden rounded-[26px] p-2.5 md:p-2 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(124,92,200,0.18)]">
        {/* Reference Author Row with Follow Pill + More */}
        <div className="flex items-center justify-between gap-2 px-1 pb-2.5 pt-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectAuthor(post.author.id);
            }}
            className="flex min-w-0 items-center gap-2.5 text-start"
          >
            <Avatar src={post.author.avatarUrl} name={post.author.displayName} size={36} className="md:hidden" />
            <Avatar src={post.author.avatarUrl} name={post.author.displayName} size={28} className="hidden md:flex" />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1">
                <span className="truncate text-[13.5px] md:text-[12px] font-bold text-[#1e1633] dark:text-white">
                  {post.author.displayName}
                </span>
                {post.author.verified && (
                  <BadgeCheck className="h-4 w-4 md:h-3.5 md:w-3.5 shrink-0 fill-[#f04fa6] text-white dark:text-[#1f1734]" />
                )}
                {post.author.isFounder && <FounderBadge compact label={post.author.founderTitle || 'FOUNDER'} />}
              </div>
              <span className="block text-[11px] md:text-[10px] font-medium text-[#7a6f99] dark:text-violet-200/70">
                {formatRelativeTime(post.createdAt, lang)}
              </span>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1">
            {onToggleFollow && !isOwnPost ? (
              <button
                type="button"
                onClick={handleFollowClick}
                className={`min-h-[30px] rounded-full px-3.5 text-[11.5px] font-bold transition-all active:scale-95 ${
                  post.author.isFollowing
                    ? 'bg-white/60 dark:bg-white/10 text-[#6c618a] dark:text-violet-200 border border-white/80 dark:border-white/15'
                    : 'bg-white/92 dark:bg-violet-500/25 text-[#2b2042] dark:text-white border border-white shadow-[0_3px_10px_rgba(124,92,200,0.12)]'
                }`}
              >
                {post.author.isFollowing ? t.following : t.follow}
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectGame(post.game.id);
                }}
                className="max-w-[82px] shrink-0 truncate rounded-full bg-white/75 dark:bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-[#7c3aed] dark:text-violet-200 border border-white/80 dark:border-white/15"
              >
                {gameName}
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(post);
              }}
              aria-label="More"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#5f537e] dark:text-violet-200/80 md:hidden"
            >
              <MoreHorizontal className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Full-bleed Rounded Media Frame */}
        <div className="relative aspect-[16/10.5] w-full overflow-hidden rounded-[18px] bg-violet-100/70 dark:bg-violet-950/50 md:hidden">
          {!imgFailed && !imgLoaded && <div className="liquid-shimmer absolute inset-0" />}
          {!imgFailed ? (
            <img
              src={post.imageUrl}
              alt={post.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgFailed(true)}
              className={`img-fade-in h-full w-full object-cover group-hover:scale-[1.03] ${imgLoaded ? 'is-loaded' : ''}`}
            />
          ) : (
            <div
              className="flex h-full w-full flex-col items-center justify-center p-4 text-center text-white"
              style={{
                background: `linear-gradient(135deg, ${post.game.accentFrom}, ${post.game.accentTo})`,
              }}
            >
              <Gamepad2 className="h-9 w-9 opacity-90" />
              <span className="mt-2 text-xs font-semibold">{gameName}</span>
            </div>
          )}
        </div>

        {/* Desktop/Tablet Natural Masonry Media Frame */}
        <div
          className="relative hidden md:block w-full overflow-hidden rounded-[18px] bg-violet-100/70 dark:bg-violet-950/50"
          style={{ aspectRatio: `${1 / Math.max(0.66, Math.min(1.62, post.aspectRatio || 1.2))}` }}
        >
          {!imgFailed && !imgLoaded && <div className="liquid-shimmer absolute inset-0" />}
          {!imgFailed ? (
            <img
              src={post.imageUrl}
              alt={post.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgFailed(true)}
              className={`img-fade-in h-full w-full object-cover group-hover:scale-[1.03] ${imgLoaded ? 'is-loaded' : ''}`}
            />
          ) : (
            <div
              className="flex h-full w-full flex-col items-center justify-center p-4 text-center text-white"
              style={{
                background: `linear-gradient(135deg, ${post.game.accentFrom}, ${post.game.accentTo})`,
              }}
            >
              <Gamepad2 className="h-8 w-8 opacity-90" />
              <span className="mt-2 text-xs font-semibold">{gameName}</span>
            </div>
          )}
        </div>

        {/* Desktop title (mobile keeps ultra-clean editorial bar matching screen 3) */}
        <h3 className="hidden md:block mt-2.5 truncate px-1.5 text-[12.5px] font-semibold text-[#1e1633] dark:text-white">
          {post.title}
        </h3>

        {/* Reference Social Action Strip */}
        <div className="mt-2 md:mt-1.5 flex items-center justify-between px-1.5 pb-0.5 md:pb-1 text-[12.5px] md:text-[11.5px] font-bold md:font-semibold text-[#3f335c] dark:text-violet-100 tabular-nums">
          <div className="flex items-center gap-4 md:gap-3">
            <button
              type="button"
              onClick={handleLikeClick}
              aria-label="Like"
              className="inline-flex min-h-[30px] items-center gap-1.5 transition-transform active:scale-90"
            >
              <Heart
                className={`h-[19px] w-[19px] md:h-4 md:w-4 ${
                  post.likedByMe
                    ? 'fill-[#f04fa6] text-[#f04fa6]'
                    : 'fill-[#f04fa6]/25 text-[#f04fa6]'
                } ${heartPop ? 'animate-pop-heart' : ''}`}
              />
              <span>{post.likesCount}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(post);
              }}
              aria-label="Comments"
              className="inline-flex min-h-[30px] items-center gap-1.5 text-[#3f335c] dark:text-violet-200/85"
            >
              <MessageCircle className="h-[19px] w-[19px] md:h-4 md:w-4" />
              <span>{post.commentsCount}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveClick}
              aria-label="Save"
              className="inline-flex min-h-[30px] items-center gap-1 transition-transform active:scale-90"
            >
              <Bookmark
                className={`h-[19px] w-[19px] md:h-4 md:w-4 ${
                  post.savedByMe
                    ? 'fill-[#8b5cf6] text-[#8b5cf6]'
                    : 'text-[#3f335c] dark:text-violet-200/85'
                } ${savePop ? 'animate-pop-save' : ''}`}
              />
              <span className="md:hidden">{post.savesCount}</span>
            </button>

            {onShare && (
              <button
                type="button"
                onClick={handleShareClick}
                aria-label="Share"
                className="inline-flex md:hidden min-h-[30px] items-center text-[#3f335c] dark:text-violet-200/85 transition-transform active:scale-90"
              >
                <Share2 className="h-[17px] w-[17px]" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onShare && (
              <button
                type="button"
                onClick={handleShareClick}
                aria-label="Share"
                className="hidden md:inline-flex min-h-[28px] items-center text-[#5f537e] dark:text-violet-200/85 transition-transform active:scale-90"
              >
                <Share2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(post);
              }}
              aria-label="More"
              className="flex md:hidden h-7 w-7 items-center justify-center rounded-full text-[#5f537e] dark:text-violet-200/80"
            >
              <MoreHorizontal className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
