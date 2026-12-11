import React from 'react';

export type NamiMascotMood = 'wave' | 'happy' | 'listen' | 'celebrate';

interface NamiMascotProps {
  mood?: NamiMascotMood;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * NamiMascot — Expressive, flat-geometric Japanese wave-spirit companion.
 * Crafted as pure inline SVG with compositor-only CSS motion (zero external asset risk).
 */
export const NamiMascot: React.FC<NamiMascotProps> = ({
  mood = 'wave',
  size = 'md',
  className = '',
}) => {
  const sizeClass =
    size === 'sm'
      ? 'w-12 h-12'
      : size === 'lg'
      ? 'w-24 h-24'
      : 'w-[76px] h-[76px]';

  const motionClass =
    mood === 'celebrate'
      ? 'animate-mascot-cheer'
      : mood === 'listen'
      ? 'animate-mascot-pulse'
      : 'animate-float-gentle';

  return (
    <div
      aria-hidden="true"
      className={`relative inline-flex items-center justify-center select-none ${sizeClass} ${motionClass} ${className}`}
    >
      <svg
        viewBox="0 0 96 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full drop-shadow-[0_6px_12px_rgba(79,70,229,0.22)]"
      >
        {/* Soft ambient shadow base */}
        <ellipse cx="48" cy="88" rx="26" ry="4.5" fill="#C7D2FE" opacity="0.6" />

        {/* Listening sound arcs */}
        {mood === 'listen' && (
          <>
            <path
              d="M12 40C8 46 8 54 12 60"
              stroke="#10B981"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.8"
            />
            <path
              d="M84 40C88 46 88 54 84 60"
              stroke="#10B981"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.8"
            />
          </>
        )}

        {/* Celebration sparkles */}
        {mood === 'celebrate' && (
          <>
            <path
              d="M16 20L18 14L20 20L26 22L20 24L18 30L16 24L10 22L16 20Z"
              fill="#F59E0B"
            />
            <path
              d="M78 16L79.5 11.5L81 16L85.5 17.5L81 19L79.5 23.5L78 19L73.5 17.5L78 16Z"
              fill="#10B981"
            />
          </>
        )}

        {/* Stylized Japanese Wave Crest Body (Hokusai-inspired modern blob) */}
        <path
          d="M20 55C20 34 32 20 51 20C64 20 75 26 78 36C72 34 67 36 65 40C73 41 79 48 79 58C79 73 66 82 48 82C30 82 20 72 20 55Z"
          fill="#4F46E5"
        />

        {/* Inner crest highlight (3D ceramic sheen) */}
        <path
          d="M27 46C29 33 38 26 51 26C59 26 65 28 69 32C62 31 55 33 50 37C41 37 33 41 27 46Z"
          fill="#6366F1"
        />

        {/* Iconic mint wave curl foam tuft on top */}
        <path
          d="M36 24C41 16 53 14 63 18C57 19 52 22 49 26C45 24 40 24 36 24Z"
          fill="#34D399"
        />

        {/* Cream soft belly patch */}
        <path
          d="M31 63C31 55 38 50 48 50C58 50 65 55 65 63C65 72 58 77 48 77C38 77 31 72 31 63Z"
          fill="#EEF2FF"
        />

        {/* Delicate wave ribbon across belly */}
        <path
          d="M36 66C40 62.5 44 62.5 48 65.5C52 68.5 56 68.5 60 65"
          stroke="#10B981"
          strokeWidth="2.8"
          strokeLinecap="round"
        />

        {/* Rosy cheeks */}
        <ellipse cx="33" cy="52" rx="4.5" ry="2.8" fill="#FDA4AF" opacity="0.85" />
        <ellipse cx="63" cy="52" rx="4.5" ry="2.8" fill="#FDA4AF" opacity="0.85" />

        {/* Expressive Eyes */}
        {mood === 'celebrate' || mood === 'happy' ? (
          <>
            <path
              d="M34 45C36 41.5 40 41.5 42 45"
              stroke="#FFFFFF"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
            <path
              d="M54 45C56 41.5 60 41.5 62 45"
              stroke="#FFFFFF"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          </>
        ) : (
          <g className="animate-mascot-blink">
            <circle cx="38" cy="44" r="4" fill="#FFFFFF" />
            <circle cx="39" cy="43.5" r="2" fill="#1E1B4B" />
            <circle cx="37.2" cy="42.2" r="0.9" fill="#FFFFFF" />

            <circle cx="58" cy="44" r="4" fill="#FFFFFF" />
            <circle cx="59" cy="43.5" r="2" fill="#1E1B4B" />
            <circle cx="57.2" cy="42.2" r="0.9" fill="#FFFFFF" />
          </g>
        )}

        {/* Warm smile */}
        {mood === 'celebrate' ? (
          <path
            d="M43 51C45 55.5 51 55.5 53 51Z"
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d="M44 51.5C46 54 50 54 52 51.5"
            stroke="#FFFFFF"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        )}

        {/* Little waving fin on right when greeting or celebrating */}
        <path
          d={
            mood === 'celebrate'
              ? 'M74 44C82 36 86 30 82 26C78 23 73 29 70 36'
              : 'M75 56C83 51 87 46 84 42C81 39 76 44 73 50'
          }
          fill="#4F46E5"
          stroke="#4338CA"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
};
