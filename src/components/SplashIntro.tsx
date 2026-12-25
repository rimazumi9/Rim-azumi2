import { useEffect, useState } from 'react';
import { BrandCrownIcon } from './BrandMark';
import type { Language } from '../types';
import { getTranslations } from '../i18n';

export function SplashIntro({ lang, onDone }: { lang: Language; onDone: () => void }) {
  const [exiting, setExiting] = useState(false);
  const t = getTranslations(lang);

  useEffect(() => {
    const exitTimer = window.setTimeout(() => setExiting(true), 2150);
    const doneTimer = window.setTimeout(onDone, 2650);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onDone]);

  const handleSkip = () => {
    setExiting(true);
    window.setTimeout(onDone, 360);
  };

  return (
    <div
      className={`fixed inset-0 z-[100] flex min-h-[100dvh] flex-col items-center justify-between overflow-hidden px-6 pb-12 pt-safe transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        exiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
      role="dialog"
      aria-label="RIM AZUMI"
    >
      {/* Pure CSS luminous pastel aurora backdrop (zero demo image assets) */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 22% 18%, rgba(255, 198, 232, 0.95) 0%, rgba(255, 198, 232, 0) 52%), radial-gradient(circle at 82% 24%, rgba(164, 212, 255, 0.92) 0%, rgba(164, 212, 255, 0) 55%), radial-gradient(circle at 50% 82%, rgba(154, 96, 232, 0.95) 0%, rgba(114, 78, 212, 0.96) 58%, rgba(92, 62, 184, 1) 100%), linear-gradient(180deg, #9d8df4 0%, #dca3f2 46%, #8e63dc 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -start-16 h-72 w-72 rounded-full bg-white/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/3 -end-20 h-80 w-80 rounded-full bg-pink-200/45 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-10 start-1/4 h-64 w-64 rounded-full bg-sky-200/35 blur-3xl"
      />

      {/* Top Skip */}
      <div className="relative z-10 flex w-full max-w-md justify-end pt-3">
        <button
          type="button"
          onClick={handleSkip}
          className="rounded-full border border-white/55 bg-white/25 px-4 py-1.5 text-xs font-semibold text-white backdrop-blur-xl transition-transform hover:bg-white/40 active:scale-95"
        >
          {t.skipIntro}
        </button>
      </div>

      {/* Luminous Floating Crown Emblem */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center text-center">
        <div className="animate-glass-float flex flex-col items-center">
          <div className="mb-5 flex h-28 w-28 items-center justify-center rounded-full border border-white/65 bg-white/22 shadow-[0_20px_50px_rgba(92,48,162,0.34),inset_0_2px_18px_rgba(255,255,255,0.5)] backdrop-blur-2xl">
            <div className="drop-shadow-[0_6px_18px_rgba(255,200,92,0.75)]">
              <BrandCrownIcon size={64} golden />
            </div>
          </div>

          <h1
            dir="ltr"
            className="font-display text-[54px] font-extrabold leading-[0.95] tracking-[0.06em] text-white drop-shadow-[0_6px_26px_rgba(116,58,196,0.55)]"
          >
            RIM
            <span className="block bg-gradient-to-b from-white via-[#ffe8f6] to-[#e7d8ff] bg-clip-text text-transparent">
              AZUMI
            </span>
          </h1>

          <p className="mt-3 text-[15px] font-semibold tracking-wide text-white/95 drop-shadow-[0_2px_10px_rgba(92,48,162,0.45)]">
            {t.splashTagline}
          </p>

          <div className="animate-twinkle mt-5 flex justify-center text-white drop-shadow-[0_0_16px_rgba(255,255,255,0.95)]">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 1L14.4 9.6L23 12L14.4 14.4L12 23L9.6 14.4L1 12L9.6 9.6L12 1Z" />
            </svg>
          </div>
        </div>
      </div>

      {/* Glowing Liquid Progress Bar */}
      <div className="relative z-10 w-full max-w-[260px] pb-safe">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/32 p-0.5 backdrop-blur-md shadow-[0_4px_18px_rgba(116,58,196,0.3)]">
          <div className="animate-progress-fill h-full w-full rounded-full bg-gradient-to-r from-[#ff77bf] via-white to-[#ffd6f2] shadow-[0_0_16px_rgba(255,255,255,0.95)]" />
        </div>
      </div>
    </div>
  );
}
