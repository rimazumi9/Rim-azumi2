export function BrandCrownIcon({ size = 34, golden = false }: { size?: number; golden?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 36" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={golden ? 'rim-crown-gold' : 'rim-crown-white'} x1="4" y1="2" x2="44" y2="34" gradientUnits="userSpaceOnUse">
          {golden ? (
            <>
              <stop offset="0%" stopColor="#FFE694" />
              <stop offset="52%" stopColor="#F5BD60" />
              <stop offset="100%" stopColor="#E692A8" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#E9DCFF" />
            </>
          )}
        </linearGradient>
      </defs>
      <path
        d="M6 27L3 10L15 17L24 5L33 17L45 10L42 27C41.7 29.2 39.8 31 37.5 31H10.5C8.2 31 6.3 29.2 6 27Z"
        fill={`url(#${golden ? 'rim-crown-gold' : 'rim-crown-white'})`}
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="4.2" r="2.6" fill={golden ? '#FFF2C2' : '#FFFFFF'} />
      <circle cx="3.2" cy="9.2" r="2" fill={golden ? '#FFD2F0' : '#FFFFFF'} />
      <circle cx="44.8" cy="9.2" r="2" fill={golden ? '#CDEEFF' : '#FFFFFF'} />
    </svg>
  );
}

export function BrandLogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id="rim-azumi-orb" x1="2" y1="2" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF5EB3" />
          <stop offset="52%" stopColor="#C973F5" />
          <stop offset="100%" stopColor="#72BFFF" />
        </linearGradient>
        <linearGradient id="rim-azumi-edge" x1="4" y1="2" x2="30" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(255,255,255,0.95)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.22)" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="13" fill="url(#rim-azumi-orb)" />
      <rect x="2.75" y="2.75" width="34.5" height="34.5" rx="12.25" stroke="url(#rim-azumi-edge)" strokeWidth="1.5" />
      <path
        d="M11 26.2L9.5 16L16.2 20L20 13L23.8 20L30.5 16L29 26.2C28.8 27.3 27.9 28 26.8 28H13.2C12.1 28 11.2 27.3 11 26.2Z"
        fill="white"
        fillOpacity="0.96"
      />
      <circle cx="20" cy="11.5" r="1.5" fill="white" />
    </svg>
  );
}
