import React, { useEffect, useState } from 'react';
import { BadgeCheck, Clock, Gamepad2, Hash, Search, Trash2, Users, X } from 'lucide-react';
import { api } from '../api';
import { FounderBadge } from './FounderBadge';
import type { Language, PostItem, SearchResults } from '../types';
import {
  addSearchHistory,
  clearSearchHistory,
  getSearchHistory,
  removeSearchHistoryItem,
} from '../utils/platform';

interface SmartSearchModalProps {
  open: boolean;
  language: Language;
  onClose: () => void;
  onSelectPost: (post: PostItem) => void;
  onSelectGame: (gameId: string) => void;
  onSelectHashtag: (tag: string) => void;
  onSelectUser: (userId: string) => void;
}

export const SmartSearchModal: React.FC<SmartSearchModalProps> = ({
  open,
  language,
  onClose,
  onSelectPost,
  onSelectGame,
  onSelectHashtag,
  onSelectUser,
}) => {
  const isAr = language === 'ar';
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setHistory(getSearchHistory());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setLoading(true);
      api
        .smartSearch(query)
        .then((res) => setResults(res))
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, query]);

  if (!open) return null;

  const commitHistory = (term: string) => {
    if (term.trim()) {
      setHistory(addSearchHistory(term.trim()));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#f4eeff]/92 backdrop-blur-2xl dark:bg-[#140f24]/95">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-hidden px-3 pt-4 pb-6">
        <div className="mb-3 flex items-center gap-2">
          <div className="liquid-glass-bar flex flex-1 items-center gap-2 rounded-full px-3.5 py-2.5">
            <Search className="h-4.5 w-4.5 shrink-0 text-[#8f5cf6]" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query.trim()) commitHistory(query);
              }}
              placeholder={
                isAr
                  ? 'ابحث عن لاعبين، ألعاب، #هاشتاغ أو صور...'
                  : 'Search players, games, #hashtags, or screenshots...'
              }
              className="min-w-0 flex-1 bg-transparent text-sm text-[#1c1630] placeholder-[#7d719c] focus:outline-none dark:text-white dark:placeholder-[#9e92be]"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="text-[#7d719c] hover:text-[#1c1630]">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/70 px-4 py-2.5 text-xs font-bold text-[#2b2147] dark:bg-white/10 dark:text-white"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto pb-6">
          {/* Search History */}
          {!query && history.length > 0 && (
            <section>
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#615680] dark:text-[#c0b5dc]">
                  <Clock className="h-3.5 w-3.5" />
                  {isAr ? 'عمليات البحث الأخيرة' : 'Recent searches'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    clearSearchHistory();
                    setHistory([]);
                  }}
                  className="flex items-center gap-1 text-[11px] font-semibold text-rose-500"
                >
                  <Trash2 className="h-3 w-3" />
                  {isAr ? 'مسح الكل' : 'Clear all'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {history.map((term) => (
                  <div
                    key={term}
                    className="flex items-center gap-1 rounded-full bg-white/70 px-3 py-1.5 text-xs font-semibold text-[#2b2147] dark:bg-white/10 dark:text-white"
                  >
                    <button type="button" onClick={() => setQuery(term)}>
                      {term}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistory(removeSearchHistoryItem(term))}
                      className="text-[#8a7ead] hover:text-rose-500"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {loading && !results && (
            <p className="py-10 text-center text-xs text-[#6d628c] dark:text-[#b8acd8]">
              {isAr ? 'جارٍ البحث...' : 'Searching...'}
            </p>
          )}

          {/* Hashtags */}
          {results && results.hashtags.length > 0 && (
            <section>
              <h3 className="mb-2 flex items-center gap-1.5 px-1 text-xs font-bold text-[#615680] dark:text-[#c0b5dc]">
                <Hash className="h-3.5 w-3.5 text-[#f04fa6]" />
                {isAr ? 'الهاشتاغات الرائجة' : 'Hashtags'}
              </h3>
              <div className="flex flex-wrap gap-2">
                {results.hashtags.map((h) => (
                  <button
                    key={h.tag}
                    type="button"
                    onClick={() => {
                      commitHistory(`#${h.tag}`);
                      onSelectHashtag(h.tag);
                      onClose();
                    }}
                    className="flex items-center gap-1.5 rounded-full bg-white/75 px-3.5 py-1.5 text-xs font-bold text-[#6f42c1] shadow-sm transition hover:bg-[#f04fa6] hover:text-white dark:bg-white/10 dark:text-[#e1caff]"
                  >
                    <span>#{h.tag}</span>
                    <span className="opacity-70">{h.postsCount}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Games */}
          {results && results.games.length > 0 && (
            <section>
              <h3 className="mb-2 flex items-center gap-1.5 px-1 text-xs font-bold text-[#615680] dark:text-[#c0b5dc]">
                <Gamepad2 className="h-3.5 w-3.5 text-[#8f5cf6]" />
                {isAr ? 'الألعاب' : 'Games'}
              </h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {results.games.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      commitHistory(isAr ? g.nameAr : g.name);
                      onSelectGame(g.id);
                      onClose();
                    }}
                    className="liquid-glass-card flex items-center gap-2.5 rounded-2xl p-2 text-start"
                  >
                    <img src={g.coverUrl} alt={g.name} className="h-10 w-10 rounded-xl object-cover" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#1c1630] dark:text-white">
                        {isAr ? g.nameAr : g.name}
                      </p>
                      <p className="text-[10px] text-[#766a95] dark:text-[#b2a7d1]">{g.postsCount}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Users & Most Active */}
          {results && results.users.length > 0 && (
            <section>
              <h3 className="mb-2 flex items-center gap-1.5 px-1 text-xs font-bold text-[#615680] dark:text-[#c0b5dc]">
                <Users className="h-3.5 w-3.5 text-[#f04fa6]" />
                {query ? (isAr ? 'الحسابات' : 'Accounts') : isAr ? 'أكثر الحسابات نشاطاً' : 'Most active accounts'}
              </h3>
              <div className="space-y-1.5">
                {results.users.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      commitHistory(`@${u.username}`);
                      onSelectUser(u.id);
                      onClose();
                    }}
                    className="liquid-glass-card flex w-full items-center gap-3 rounded-2xl p-2.5 text-start"
                  >
                    {u.avatarUrl ? (
                      <img src={u.avatarUrl} alt={u.displayName} className="h-10 w-10 rounded-full object-cover" />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#f04fa6] to-[#8f5cf6] text-xs font-bold text-white">
                        {u.displayName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-sm font-bold text-[#1c1630] dark:text-white">
                          {u.displayName}
                        </span>
                        {u.verified && <BadgeCheck className="h-4 w-4 shrink-0 fill-[#f04fa6] text-white" />}
                        {u.isFounder && <FounderBadge compact label={u.founderTitle || 'FOUNDER'} />}
                      </div>
                      <p className="text-[11px] text-[#73688f] dark:text-[#b2a7d1]">
                        @{u.username} · {u.followersCount} {isAr ? 'متابع' : 'followers'}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Posts / Images */}
          {results && results.posts.length > 0 && (
            <section>
              <h3 className="mb-2 px-1 text-xs font-bold text-[#615680] dark:text-[#c0b5dc]">
                {isAr ? 'المنشورات والصور' : 'Posts & images'}
              </h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {results.posts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      commitHistory(query || p.title);
                      onSelectPost(p);
                      onClose();
                    }}
                    className="group overflow-hidden rounded-2xl bg-white/65 text-start shadow-sm dark:bg-white/8"
                  >
                    <img
                      src={p.imageUrl}
                      alt={p.title}
                      className="aspect-[4/5] w-full object-cover transition group-hover:scale-105"
                    />
                    <p className="truncate px-2 py-1.5 text-xs font-bold text-[#1c1630] dark:text-white">
                      {p.title}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {results &&
            query &&
            results.posts.length === 0 &&
            results.users.length === 0 &&
            results.games.length === 0 &&
            results.hashtags.length === 0 && (
              <div className="py-12 text-center text-sm text-[#6d628c] dark:text-[#b8acd8]">
                {isAr ? 'لا توجد نتائج مطابقة لبحثك.' : 'No matching results found.'}
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
