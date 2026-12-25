import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ExternalLink,
  FolderPlus,
  Info,
  Link2,
  Pin,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type {
  CollectionItem,
  CurrentUser,
  ExternalLinkItem,
  Language,
  PinterestSearchResponse,
} from '../types';
import { openExternalUrlNatively } from '../utils/platform';

interface RimPinterestViewProps {
  lang: Language;
  currentUser: CurrentUser | null;
  onBack: () => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
}

const DEFAULT_PRESETS = [
  { id: 'minecraft', label: 'Minecraft', query: 'Minecraft builds shaders aesthetic' },
  { id: 'free-fire', label: 'Free Fire', query: 'Free Fire gaming wallpaper aesthetic' },
  { id: 'roblox', label: 'Roblox', query: 'Roblox avatar outfits room aesthetic' },
  { id: 'pubg-mobile', label: 'PUBG Mobile', query: 'PUBG Mobile gaming aesthetic wallpaper' },
  { id: 'genshin-impact', label: 'Genshin Impact', query: 'Genshin Impact scenery art aesthetic' },
  { id: 'fortnite', label: 'Fortnite', query: 'Fortnite creative skins wallpaper' },
  { id: 'call-of-duty', label: 'Call of Duty', query: 'Call of Duty Mobile wallpaper aesthetic' },
];

export function RimPinterestView({
  lang,
  currentUser,
  onBack,
  onRequireAuth,
  onNotify,
}: RimPinterestViewProps) {
  const isAr = lang === 'ar';
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PinterestSearchResponse | null>(null);

  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [selectedColId, setSelectedColId] = useState<string>('');
  const [pinUrl, setPinUrl] = useState('');
  const [pinTitle, setPinTitle] = useState('');
  const [pinNote, setPinNote] = useState('');
  const [savingLink, setSavingLink] = useState(false);
  const [newColName, setNewColName] = useState('');

  const openExternal = (url: string) => {
    if (!url.startsWith('https://')) return;
    if (!openExternalUrlNatively(url)) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const runSearch = useCallback(async (q: string) => {
    setLoading(true);
    setActiveQuery(q.trim());
    try {
      const res = await api.searchPinterest(q.trim());
      setResult(res);
    } catch {
      setResult({
        mode: 'official_search_links',
        configured: false,
        query: q.trim(),
        officialSearchUrl: `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(
          q.trim() || 'gaming aesthetic'
        )}`,
        pins: [],
        categories: DEFAULT_PRESETS.map((c) => ({
          ...c,
          url: `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(c.query)}`,
        })),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCollections = useCallback(async () => {
    if (!currentUser) {
      setCollections([]);
      return;
    }
    try {
      const res = await api.getCollections();
      setCollections(res.collections);
      if (!selectedColId && res.collections.length > 0) {
        setSelectedColId(res.collections[0].id);
      }
    } catch {
      setCollections([]);
    }
  }, [currentUser, selectedColId]);

  useEffect(() => {
    void runSearch('');
  }, [runSearch]);

  useEffect(() => {
    void loadCollections();
  }, [loadCollections]);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query);
  };

  const handleSaveBookmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    let targetColId = selectedColId;
    if (!targetColId) {
      const fallbackName = newColName.trim() || (isAr ? 'أفكار بينترست' : 'Pinterest Ideas');
      setSavingLink(true);
      try {
        const created = await api.createCollection({ name: fallbackName, isPrivate: false });
        targetColId = created.collection.id;
        setNewColName('');
        setSelectedColId(targetColId);
      } catch (err) {
        setSavingLink(false);
        onNotify((err as Error).message);
        return;
      }
    }

    setSavingLink(true);
    try {
      await api.addCollectionExternalLink(targetColId, {
        url: pinUrl.trim(),
        title: pinTitle.trim(),
        note: pinNote.trim() || undefined,
      });
      setPinUrl('');
      setPinTitle('');
      setPinNote('');
      await loadCollections();
      onNotify(
        isAr
          ? 'تم حفظ رابط Pinterest داخل مجموعتك!'
          : 'Pinterest link saved to your collection!'
      );
    } catch (err) {
      onNotify((err as Error).message);
    } finally {
      setSavingLink(false);
    }
  };

  const handleRemoveLink = async (collectionId: string, linkId: string) => {
    try {
      await api.removeCollectionExternalLink(collectionId, linkId);
      await loadCollections();
      onNotify(isAr ? 'تم حذف الرابط المحفوظ' : 'Bookmark removed');
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const handleSaveApiPin = async (pin: { title: string; description: string; link: string }) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    let targetColId = selectedColId || collections[0]?.id;
    try {
      if (!targetColId) {
        const created = await api.createCollection({
          name: isAr ? 'أفكار بينترست' : 'Pinterest Ideas',
          isPrivate: false,
        });
        targetColId = created.collection.id;
        setSelectedColId(targetColId);
      }
      await api.addCollectionExternalLink(targetColId, {
        url: pin.link,
        title: pin.title || 'Pinterest Pin',
        note: pin.description?.slice(0, 180) || undefined,
      });
      await loadCollections();
      onNotify(isAr ? 'تم حفظ الفكرة في مجموعتك' : 'Saved to your collection');
    } catch (err) {
      onNotify((err as Error).message);
    }
  };

  const savedLinks: Array<ExternalLinkItem & { collectionId: string; collectionName: string }> =
    collections.flatMap((col) =>
      (col.externalLinks || []).map((l) => ({
        ...l,
        collectionId: col.id,
        collectionName: col.name,
      }))
    );

  const categories = result?.categories || DEFAULT_PRESETS.map((c) => ({
    ...c,
    url: `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(c.query)}`,
  }));

  const currentSearchUrl =
    result?.officialSearchUrl ||
    `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(activeQuery || 'gaming aesthetic')}`;

  return (
    <section className="animate-page-enter space-y-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onBack}
          aria-label={isAr ? 'رجوع' : 'Back'}
          className="liquid-glass-subtle flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#2b2042] dark:text-white transition-transform active:scale-95"
        >
          {isAr ? <ArrowRight className="h-5 w-5" /> : <ArrowLeft className="h-5 w-5" />}
        </button>

        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#f04fa6] via-[#c06cf2] to-[#7c3aed] text-white shadow-md">
            <Pin className="h-4 w-4" />
          </span>
          <h1
            dir="ltr"
            className="font-display text-[19px] font-extrabold tracking-wide text-[#1e1633] dark:text-white"
          >
            RIM PINTEREST
          </h1>
        </div>

        <button
          type="button"
          onClick={() => openExternal(currentSearchUrl)}
          aria-label={isAr ? 'فتح في Pinterest' : 'Open on Pinterest'}
          className="liquid-glass-subtle flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#f04fa6] transition-transform active:scale-95"
        >
          <ExternalLink className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Hero Search Card */}
      <div className="liquid-glass rounded-[28px] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-[#1e1633] dark:text-white">
              {isAr ? 'ابحث عن أفكار وصور الألعاب عبر Pinterest الرسمي' : 'Discover gaming ideas on official Pinterest'}
            </h2>
            <p className="mt-0.5 text-xs text-[#6c618a] dark:text-violet-200/80">
              {isAr
                ? 'بحث رسمي متوافق تماماً مع سياسة Pinterest مع حفظ الروابط داخل مجموعاتك في RIM AZUMI.'
                : 'Compliant official Pinterest search with source attribution and saving to RIM AZUMI Collections.'}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10.5px] font-bold ${
              result?.mode === 'api_v5'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-violet-500/12 text-[#6d28d9] dark:text-violet-200'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            {result?.mode === 'api_v5'
              ? isAr
                ? 'متصل بـ Pinterest API v5'
                : 'Pinterest API v5'
              : isAr
              ? 'بحث رسمي مباشر'
              : 'Official Search Mode'}
          </span>
        </div>

        <form onSubmit={handleSubmitSearch} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 start-4 h-4 w-4 -translate-y-1/2 text-[#7a6f99]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isAr ? 'مثال: Minecraft builds, Free Fire, Roblox...' : 'e.g. Minecraft builds, Free Fire, Roblox...'
              }
              className="liquid-input w-full rounded-full py-2.5 ps-11 pe-4 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="liquid-btn-primary min-h-[42px] shrink-0 rounded-full px-5 text-xs font-bold whitespace-nowrap"
          >
            {loading ? '...' : isAr ? 'بحث' : 'Search'}
          </button>
        </form>

        {/* Game Keyword Chips */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setQuery(cat.label);
                void runSearch(cat.query);
              }}
              className={`min-h-[34px] shrink-0 rounded-full px-4 text-xs font-bold whitespace-nowrap transition-all active:scale-95 ${
                activeQuery.toLowerCase().includes(cat.label.toLowerCase())
                  ? 'liquid-pill-active'
                  : 'liquid-glass-subtle text-[#3f335c] dark:text-violet-100'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Direct Official Pinterest Launch CTA */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#f04fa6]/20 bg-gradient-to-r from-[#f04fa6]/10 via-[#9c7dff]/10 to-[#65b8ff]/10 p-3">
          <div className="flex min-w-0 items-center gap-2.5 text-xs text-[#3f335c] dark:text-violet-100">
            <Info className="h-4 w-4 shrink-0 text-[#f04fa6]" />
            <p className="leading-relaxed">
              {result?.mode === 'api_v5'
                ? isAr
                  ? 'يتم عرض الدبابيس المُرجَعة من حساب Pinterest المربوط رسمياً عبر API v5 فقط.'
                  : 'Showing Pins returned from the connected Pinterest account via official API v5.'
                : isAr
                ? 'لا يتيح Pinterest API v5 بحثاً عاماً مفتوحاً بدون صلاحية رسمية، لذلك لا نقوم بالسحب غير المصرح به أو عرض صور وهمية. يمكنك فتح البحث الرسمي مباشرةً وحفظ أي رابط يعجبك هنا.'
                : 'Pinterest API v5 does not allow unrestricted public search without approved OAuth access, so we never scrape or show fake results. Open official search directly and bookmark links here.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openExternal(currentSearchUrl)}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#f04fa6] to-[#8f5cf6] px-4 text-xs font-bold text-white shadow-md transition-transform active:scale-95"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {isAr ? 'فتح نتائج Pinterest الرسمية' : 'Open Official Pinterest'}
          </button>
        </div>
      </div>

      {/* Authorized Pinterest API v5 Pins Masonry Grid (if configured and returned) */}
      {loading ? (
        <div className="masonry-columns">
          {[1.3, 0.9, 1.4, 1.0].map((ratio, idx) => (
            <div
              key={idx}
              className="masonry-item liquid-glass overflow-hidden rounded-[22px] p-2"
            >
              <div className="liquid-shimmer w-full rounded-[16px]" style={{ aspectRatio: `${1 / ratio}` }} />
              <div className="liquid-shimmer mt-2 h-3 w-3/4 rounded-full" />
            </div>
          ))}
        </div>
      ) : result && result.pins.length > 0 ? (
        <div className="space-y-2.5">
          <h3 className="px-1 text-sm font-extrabold text-[#1e1633] dark:text-white">
            {isAr ? 'نتائج Pinterest API الرسمية' : 'Official Pinterest API Results'}
          </h3>
          <div className="masonry-columns">
            {result.pins.map((pin) => (
              <article
                key={pin.id}
                className="masonry-item liquid-glass overflow-hidden rounded-[24px] p-2 transition-transform hover:-translate-y-0.5"
              >
                <button
                  type="button"
                  onClick={() => openExternal(pin.link)}
                  className="block w-full overflow-hidden rounded-[18px]"
                >
                  <img
                    src={pin.imageUrl}
                    alt={pin.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full object-cover"
                  />
                </button>
                <div className="space-y-2 px-1.5 pb-1 pt-2">
                  <p className="line-clamp-2 text-xs font-bold text-[#1e1633] dark:text-white">{pin.title}</p>
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-semibold text-[#f04fa6]">Pinterest</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleSaveApiPin(pin)}
                        className="rounded-full bg-violet-100 p-1.5 text-[#6d28d9] transition active:scale-90 dark:bg-violet-500/25 dark:text-violet-100"
                        aria-label={isAr ? 'حفظ' : 'Save'}
                      >
                        <Bookmark className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openExternal(pin.link)}
                        className="rounded-full bg-pink-100 p-1.5 text-[#be185d] transition active:scale-90 dark:bg-pink-500/25 dark:text-pink-100"
                        aria-label={isAr ? 'فتح المصدر' : 'Open source'}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      {/* Quick Explore Grid of Official Pinterest Game Categories */}
      <div className="space-y-2.5">
        <h3 className="px-1 text-sm font-extrabold text-[#1e1633] dark:text-white">
          {isAr ? 'بحث سريع حسب اللعبة' : 'Quick Search by Game'}
        </h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {categories.map((cat, idx) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => openExternal(cat.url)}
              className="group liquid-glass animate-fade-up flex flex-col items-start justify-between gap-3 rounded-[24px] p-4 text-start transition-all hover:-translate-y-0.5 active:scale-[0.97]"
              style={{ animationDelay: `${Math.min(idx, 6) * 40}ms` }}
            >
              <div className="flex w-full items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#f04fa6]/20 via-[#c084fc]/25 to-[#65b8ff]/25 text-[#7c3aed] dark:text-pink-200">
                  <Pin className="h-4.5 w-4.5" />
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-[#8c81aa] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-[#1e1633] dark:text-white">{cat.label}</p>
                <p className="mt-0.5 text-[10.5px] font-medium text-[#7a6f99] dark:text-violet-200/75">
                  {isAr ? 'المصدر: Pinterest.com' : 'Source: Pinterest.com'}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Save Pinterest Pin Link into RIM AZUMI Collection */}
      <div className="liquid-glass rounded-[28px] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <FolderPlus className="h-4.5 w-4.5 text-[#f04fa6]" />
          <h3 className="text-sm font-extrabold text-[#1e1633] dark:text-white">
            {isAr ? 'حفظ فكرة Pinterest داخل مجموعاتك' : 'Save a Pinterest Idea to Collections'}
          </h3>
        </div>

        <form onSubmit={(e) => void handleSaveBookmark(e)} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <input
            type="url"
            dir="ltr"
            required
            value={pinUrl}
            onChange={(e) => setPinUrl(e.target.value)}
            placeholder="https://www.pinterest.com/pin/..."
            className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-xs text-start sm:col-span-2"
          />
          <input
            type="text"
            required
            maxLength={100}
            value={pinTitle}
            onChange={(e) => setPinTitle(e.target.value)}
            placeholder={isAr ? 'عنوان الفكرة (مثال: قلعة ماين كرافت وردية)' : 'Idea title (e.g. Pink Minecraft Castle)'}
            className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
          />
          {collections.length > 0 ? (
            <select
              value={selectedColId}
              onChange={(e) => setSelectedColId(e.target.value)}
              className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id} className="text-slate-900">
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              maxLength={60}
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder={isAr ? 'اسم مجموعة جديدة (اختياري)' : 'New collection name (optional)'}
              className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-xs"
            />
          )}
          <input
            type="text"
            maxLength={200}
            value={pinNote}
            onChange={(e) => setPinNote(e.target.value)}
            placeholder={isAr ? 'ملاحظة قصيرة (اختياري)' : 'Short note (optional)'}
            className="liquid-input w-full rounded-2xl px-3.5 py-2.5 text-xs sm:col-span-2"
          />
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={savingLink}
              className="liquid-btn-primary inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-5 text-xs font-bold disabled:opacity-60"
            >
              <Bookmark className="h-3.5 w-3.5" />
              {savingLink
                ? '...'
                : currentUser
                ? isAr
                  ? 'حفظ الرابط'
                  : 'Save Bookmark'
                : isAr
                ? 'سجّل دخولك للحفظ'
                : 'Sign in to save'}
            </button>
          </div>
        </form>
      </div>

      {/* Saved Pinterest Bookmarks Masonry Grid */}
      {savedLinks.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="px-1 text-sm font-extrabold text-[#1e1633] dark:text-white">
            {isAr ? `روابط Pinterest المحفوظة (${savedLinks.length})` : `Saved Pinterest Links (${savedLinks.length})`}
          </h3>
          <div className="masonry-columns">
            {savedLinks.map((item) => (
              <article
                key={`${item.collectionId}-${item.id}`}
                className="masonry-item liquid-glass animate-fade-up space-y-2.5 rounded-[24px] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-pink-500/12 px-2.5 py-1 text-[10px] font-bold text-[#be185d] dark:text-pink-200">
                    <Link2 className="h-3 w-3" />
                    Pinterest
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRemoveLink(item.collectionId, item.id)}
                    aria-label={isAr ? 'حذف' : 'Delete'}
                    className="rounded-full p-1 text-[#8c81aa] hover:bg-rose-500/15 hover:text-rose-600 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-sm font-extrabold text-[#1e1633] dark:text-white leading-snug">
                  {item.title}
                </p>
                {item.note && (
                  <p className="text-xs leading-relaxed text-[#6c618a] dark:text-violet-200/80">
                    {item.note}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1 text-[10.5px]">
                  <span className="truncate font-semibold text-[#7c3aed] dark:text-violet-300">
                    {item.collectionName}
                  </span>
                  <button
                    type="button"
                    onClick={() => openExternal(item.url)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/80 dark:bg-white/10 px-3 py-1 font-bold text-[#2b2042] dark:text-white transition active:scale-95"
                  >
                    <ExternalLink className="h-3 w-3 text-[#f04fa6]" />
                    {isAr ? 'فتح المصدر' : 'Open'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
