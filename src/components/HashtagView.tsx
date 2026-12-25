import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Flame, Hash, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { Language, PostItem } from '../types';
import { MasonryPostCard } from './MasonryPostCard';

interface HashtagViewProps {
  tag: string;
  language: Language;
  onBack: () => void;
  onSelectPost: (post: PostItem) => void;
  onToggleLike: (post: PostItem) => void;
  onToggleSave: (post: PostItem) => void;
  onSelectAuthor: (userId: string) => void;
  onSelectGame: (gameId: string) => void;
  onSelectHashtag?: (tag: string) => void;
}

export const HashtagView: React.FC<HashtagViewProps> = ({
  tag,
  language,
  onBack,
  onSelectPost,
  onToggleLike,
  onToggleSave,
  onSelectAuthor,
  onSelectGame,
}) => {
  const isAr = language === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const [sort, setSort] = useState<'trending' | 'latest'>('trending');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getPosts({ tag, sort })
      .then((res) => setPosts(res.posts))
      .catch(() => setPosts([]))
      .finally(() => setLoading(false));
  }, [tag, sort]);

  return (
    <div className="mx-auto max-w-4xl px-3 pt-3 pb-24">
      <div className="liquid-glass-card mb-4 flex items-center justify-between gap-3 rounded-[24px] p-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/70 text-[#2b2147] dark:bg-white/10 dark:text-white"
          >
            <BackIcon className="h-5 w-5" />
          </button>
          <div>
            <div className="flex items-center gap-1">
              <Hash className="h-5 w-5 text-[#f04fa6]" />
              <h2 className="text-xl font-black text-[#1c1630] dark:text-white">{tag.replace(/^#+/, '')}</h2>
            </div>
            <p className="text-xs text-[#6d628c] dark:text-[#b8acd8]">
              {posts.length} {isAr ? 'منشور' : 'posts'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 rounded-full bg-white/55 p-1 dark:bg-white/10">
          <button
            type="button"
            onClick={() => setSort('trending')}
            className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              sort === 'trending'
                ? 'bg-gradient-to-r from-[#f04fa6] to-[#8f5cf6] text-white'
                : 'text-[#5b5079] dark:text-[#c7bce6]'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            {isAr ? 'رائج' : 'Trending'}
          </button>
          <button
            type="button"
            onClick={() => setSort('latest')}
            className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              sort === 'latest'
                ? 'bg-gradient-to-r from-[#f04fa6] to-[#8f5cf6] text-white'
                : 'text-[#5b5079] dark:text-[#c7bce6]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isAr ? 'الأحدث' : 'Latest'}
          </button>
        </div>
      </div>

      {loading ? (
        <p className="py-12 text-center text-sm text-[#6d628c] dark:text-[#b8acd8]">
          {isAr ? 'جارٍ التحميل...' : 'Loading...'}
        </p>
      ) : posts.length === 0 ? (
        <div className="liquid-glass-card rounded-[24px] p-10 text-center text-sm text-[#6d628c] dark:text-[#b8acd8]">
          {isAr ? 'لا توجد منشورات لهذا الهاشتاغ بعد.' : 'No posts found for this hashtag yet.'}
        </div>
      ) : (
        <div className="columns-2 gap-3 space-y-3 sm:columns-3">
          {posts.map((post) => (
            <div key={post.id} className="break-inside-avoid">
              <MasonryPostCard
                post={post}
                lang={language}
                onOpen={onSelectPost}
                onToggleLike={onToggleLike}
                onToggleSave={onToggleSave}
                onSelectAuthor={onSelectAuthor}
                onSelectGame={onSelectGame}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
