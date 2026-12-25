import { useState } from 'react';
import { Gamepad2, Search, Plus, ArrowLeft, ArrowRight, Pin } from 'lucide-react';
import { getTranslations } from '../i18n';
import type { GameCategory, Language } from '../types';

function GameTile({
  game,
  lang,
  onSelect,
}: {
  game: GameCategory;
  lang: Language;
  onSelect: (gameId: string) => void;
}) {
  const [failed, setFailed] = useState(false);
  const displayName = lang === 'ar' ? game.nameAr || game.name : game.name;

  return (
    <button
      type="button"
      onClick={() => onSelect(game.id)}
      className="group liquid-glass relative flex w-full flex-col items-center justify-between overflow-hidden rounded-[26px] p-3 text-center transition-all duration-200 hover:-translate-y-1 active:scale-[0.97]"
    >
      <div
        className="absolute inset-0 opacity-35"
        style={{ background: `linear-gradient(145deg, ${game.accentFrom}, ${game.accentTo})` }}
      />

      <div className="relative z-10 aspect-square w-full overflow-hidden rounded-[22px] shadow-[0_10px_24px_rgba(74,40,136,0.18)] ring-1 ring-white/75">
        {game.coverUrl && !failed ? (
          <img
            src={game.coverUrl}
            alt={displayName}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-contain transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div
            className="flex h-full w-full flex-col items-center justify-center p-3 text-white"
            style={{ background: `linear-gradient(145deg, ${game.accentFrom}, ${game.accentTo})` }}
          >
            <Gamepad2 className="h-10 w-10 text-white drop-shadow" />
          </div>
        )}
      </div>

      <div className="relative z-10 mt-2.5 flex w-full flex-col items-center px-1">
        <span className="truncate max-w-full text-[15px] font-extrabold tracking-tight text-[#1e1633] dark:text-white">
          {displayName}
        </span>
      </div>
    </button>
  );
}

export function ExploreView({
  games,
  lang,
  onSelectGame,
  onOpenAddGame,
  onOpenPinterest,
  onBack,
}: {
  games: GameCategory[];
  lang: Language;
  onSelectGame: (gameId: string) => void;
  onOpenAddGame: () => void;
  onOpenPinterest?: () => void;
  onBack?: () => void;
}) {
  const t = getTranslations(lang);
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const filtered = query.trim()
    ? games.filter((g) =>
        `${g.name} ${g.nameAr} ${g.genre} ${g.genreAr}`.toLowerCase().includes(query.trim().toLowerCase())
      )
    : games;

  return (
    <section className="animate-page-enter space-y-4">
      {/* Reference Centered Top Bar: <   Games   Search */}
      <div className="flex items-center justify-between gap-3 pt-1">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label={t.back}
            className="liquid-glass-subtle flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#2b2042] dark:text-white transition-transform active:scale-95"
          >
            {lang === 'ar' ? <ArrowRight className="h-5 w-5" /> : <ArrowLeft className="h-5 w-5" />}
          </button>
        ) : (
          <div className="w-10" />
        )}

        <h1 className="text-[20px] font-extrabold tracking-tight text-[#1e1633] dark:text-white">
          {t.gamesDirectory}
        </h1>

        <button
          type="button"
          onClick={() => setShowSearch((v) => !v)}
          aria-label={t.searchPlaceholder}
          className="liquid-glass-subtle flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#2b2042] dark:text-white transition-transform active:scale-95"
        >
          <Search className="h-4.5 w-4.5" />
        </button>
      </div>

      {showSearch && (
        <div className="animate-fade-up relative">
          <Search className="pointer-events-none absolute top-1/2 start-4 h-4 w-4 -translate-y-1/2 text-violet-400" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="liquid-input w-full rounded-full py-2.5 ps-10 pe-4 text-sm"
          />
        </div>
      )}

      {/* RIM PINTEREST Entry Banner */}
      {onOpenPinterest && (
        <button
          type="button"
          onClick={onOpenPinterest}
          className="group liquid-glass animate-fade-up flex w-full items-center justify-between gap-3 rounded-[26px] border border-[#f04fa6]/25 bg-gradient-to-r from-[#f04fa6]/12 via-[#c084fc]/14 to-[#65b8ff]/12 p-4 text-start transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.985]"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] bg-gradient-to-br from-[#f04fa6] via-[#b85cff] to-[#7c3aed] text-white shadow-[0_8px_20px_rgba(240,79,166,0.3)] transition-transform group-hover:scale-105">
              <Pin className="h-5.5 w-5.5" />
            </span>
            <div className="min-w-0">
              <p dir="ltr" className="font-display truncate text-sm font-extrabold tracking-wide text-[#1e1633] dark:text-white text-start">
                RIM PINTEREST
              </p>
              <p className="mt-0.5 truncate text-xs text-[#6c618a] dark:text-violet-200/85">
                {lang === 'ar'
                  ? 'ابحث في Pinterest الرسمي واحفظ الأفكار داخل مجموعاتك'
                  : 'Search official Pinterest & save ideas to collections'}
              </p>
            </div>
          </div>
          <span className="liquid-glass-subtle flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#f04fa6]">
            {lang === 'ar' ? <ArrowLeft className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
          </span>
        </button>
      )}

      {/* 2-Column Reference Square-Tall Grid matching screen 4 */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
        {filtered.map((game) => (
          <GameTile key={game.id} game={game} lang={lang} onSelect={onSelectGame} />
        ))}

        {/* "Others" / Add New Game tile matching bottom-right tile of reference screen 4 */}
        <button
          type="button"
          onClick={onOpenAddGame}
          className="group liquid-glass relative flex aspect-[4/4.3] w-full flex-col items-center justify-center gap-2.5 overflow-hidden rounded-[26px] p-4 text-center transition-all duration-200 hover:-translate-y-1 active:scale-[0.97]"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-[22px] bg-gradient-to-br from-[#f472b6]/22 via-[#c084fc]/22 to-[#7cc4ff]/25 text-[#3f335c] dark:text-violet-200 transition-transform group-hover:scale-105">
            <Gamepad2 className="h-9 w-9" />
          </div>
          <span className="text-[16px] font-extrabold text-[#2b2042] dark:text-white">
            {t.othersTile}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#f04fa6] to-[#9c7dff] px-3 py-1 text-[10.5px] font-bold text-white shadow-sm">
            <Plus className="h-3 w-3" />
            {t.addNewGame}
          </span>
        </button>
      </div>
    </section>
  );
}
