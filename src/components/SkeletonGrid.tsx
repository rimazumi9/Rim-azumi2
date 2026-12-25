export function SkeletonGrid({
  count = 6,
  variant = 'feed',
}: {
  count?: number;
  variant?: 'feed' | 'masonry';
}) {
  const ratios = [1.28, 0.86, 1.44, 1.02, 1.32, 0.94, 1.18, 1.5];
  const items = Array.from({ length: count }, (_, idx) => ratios[idx % ratios.length]);

  return (
    <div className={variant === 'masonry' ? 'masonry-columns' : 'home-feed-grid'} aria-busy="true">
      {items.map((ratio, idx) => (
        <div
          key={idx}
          className="masonry-item liquid-glass overflow-hidden rounded-[26px] p-2.5 animate-fade-up"
          style={{ animationDelay: `${Math.min(idx, 5) * 45}ms` }}
        >
          <div className="mb-2.5 flex items-center gap-2.5 px-1">
            <div className="liquid-shimmer h-8 w-8 shrink-0 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <div className="liquid-shimmer h-2.5 w-24 rounded-full" />
              <div className="liquid-shimmer h-2 w-14 rounded-full" />
            </div>
          </div>
          <div
            className="liquid-shimmer w-full rounded-[18px]"
            style={{ aspectRatio: `${1 / ratio}` }}
          />
          <div className="mt-2.5 flex items-center gap-3 px-1.5 pb-1">
            <div className="liquid-shimmer h-3 w-10 rounded-full" />
            <div className="liquid-shimmer h-3 w-10 rounded-full" />
            <div className="liquid-shimmer h-3 w-8 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
