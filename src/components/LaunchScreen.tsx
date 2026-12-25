import { useEffect, useState } from 'react';

interface LaunchScreenProps {
  onDone: () => void;
}

/**
 * Minimal Pinterest-style Launch Screen:
 * displays the official RIM AZUMI icon centered on a clean matching surface,
 * then gently fades into the app with zero delay, tagline, or skip button.
 */
export function LaunchScreen({ onDone }: LaunchScreenProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const holdMs = prefersReduced ? 220 : 520;
    const fadeMs = prefersReduced ? 100 : 300;

    const exitTimer = window.setTimeout(() => setExiting(true), holdMs);
    const doneTimer = window.setTimeout(onDone, holdMs + fadeMs);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div
      aria-label="RIM AZUMI"
      role="status"
      className={`fixed inset-0 z-[100] flex min-h-[100dvh] items-center justify-center bg-white dark:bg-[#120e1e] transition-opacity duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div
        className={`flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          exiting ? 'scale-105' : 'scale-100 animate-launch-icon'
        }`}
      >
        <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-[30px] bg-white dark:shadow-[0_18px_46px_rgba(255,46,95,0.22)]">
          <img
            src="/assets/rim-azumi-icon.png"
            alt="RIM AZUMI"
            draggable={false}
            className="h-28 w-28 object-contain select-none"
          />
        </div>
      </div>
    </div>
  );
}
