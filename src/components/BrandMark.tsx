export function BrandLogoMark({ size = 34 }: { size?: number }) {
  return (
    <span
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[30%] bg-white shadow-[0_4px_14px_rgba(255,46,95,0.2)] ring-1 ring-[#ff2e5f]/15"
    >
      <img
        src="/assets/rim-azumi-icon-192.png"
        alt="RIM AZUMI"
        width={size}
        height={size}
        draggable={false}
        className="h-full w-full object-contain select-none"
      />
    </span>
  );
}
