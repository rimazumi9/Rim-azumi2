import { Crown } from 'lucide-react';

interface FounderBadgeProps {
  compact?: boolean;
  label?: string;
}

export function FounderBadge({ compact = false, label = 'FOUNDER' }: FounderBadgeProps) {
  if (compact) {
    return (
      <span
        title="FOUNDER"
        className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-gradient-to-r from-[#f04fa6] via-[#c45ef7] to-[#7c3aed] px-1.5 py-[1px] text-[9px] font-extrabold tracking-wider text-white shadow-[0_2px_8px_rgba(240,79,166,0.32)] ring-1 ring-white/60 dark:ring-white/25"
      >
        <Crown className="h-2.5 w-2.5 fill-white/90 text-white" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#f04fa6] via-[#b85cff] to-[#7c3aed] px-3 py-1 text-[11px] font-extrabold tracking-[0.12em] text-white shadow-[0_6px_18px_rgba(240,79,166,0.32),0_2px_8px_rgba(124,58,237,0.28)] ring-1 ring-white/70 dark:ring-white/25">
      <Crown className="h-3.5 w-3.5 fill-white/90 text-white" />
      <span>{label}</span>
    </span>
  );
}
