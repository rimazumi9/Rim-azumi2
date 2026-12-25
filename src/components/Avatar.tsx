import { useState } from 'react';

const GRADIENTS = [
  'from-[#7bc4f9] to-[#f4b6c9]',
  'from-[#93b7f5] to-[#d9c2f7]',
  'from-[#8bd3dd] to-[#98c1f8]',
  'from-[#f7b8cc] to-[#a7c5fb]',
];

function pickGradient(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return GRADIENTS[sum % GRADIENTS.length];
}

export function Avatar({
  src,
  name,
  size = 40,
  className = '',
}: {
  src?: string;
  name: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const initial = (name.trim().charAt(0) || 'R').toUpperCase();
  const showImage = Boolean(src) && !failed;

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative shrink-0 overflow-hidden rounded-full ring-1 ring-white/70 dark:ring-white/20 shadow-sm ${className}`}
    >
      {showImage ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${pickGradient(name)} font-semibold text-white select-none`}
          style={{ fontSize: Math.max(12, Math.round(size * 0.42)) }}
        >
          {initial}
        </div>
      )}
    </div>
  );
}
