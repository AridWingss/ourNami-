import React from 'react';
import { VisualSceneSpec } from '../types/sentenceFormation';
import { containsJapanese, japaneseToRomaji } from '../engine/romajiHelper';

interface VisualSceneIllustrationProps {
  scene: VisualSceneSpec;
  displayCaptionJp?: string;
  compact?: boolean;
  highlightContrast?: boolean;
  layout?: 'row' | 'card';
}

const TONE_BACKGROUNDS: Record<
  VisualSceneSpec['accentTone'],
  { surface: string; border: string; caption: string; label: string }
> = {
  sky: {
    surface: 'bg-sky-50/60',
    border: 'border-sky-200/70',
    caption: 'text-slate-900',
    label: 'text-sky-700',
  },
  amber: {
    surface: 'bg-amber-50/60',
    border: 'border-amber-200/70',
    caption: 'text-slate-900',
    label: 'text-amber-700',
  },
  rose: {
    surface: 'bg-rose-50/60',
    border: 'border-rose-200/70',
    caption: 'text-slate-900',
    label: 'text-rose-700',
  },
  emerald: {
    surface: 'bg-emerald-50/60',
    border: 'border-emerald-200/70',
    caption: 'text-slate-900',
    label: 'text-emerald-700',
  },
  indigo: {
    surface: 'bg-indigo-50/60',
    border: 'border-indigo-200/70',
    caption: 'text-slate-900',
    label: 'text-indigo-700',
  },
  violet: {
    surface: 'bg-violet-50/60',
    border: 'border-violet-200/70',
    caption: 'text-slate-900',
    label: 'text-violet-700',
  },
};

function renderSceneArtwork(scene: VisualSceneSpec): React.ReactNode {
  switch (scene.kind) {
    case 'cold_drink':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="coldWaterGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7dd3fc" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
          </defs>
          <rect x="64" y="20" width="52" height="72" rx="10" fill="#e0f2fe" stroke="#0369a1" strokeWidth="3" />
          <path d="M68 42 L112 42 L109 86 Q108 89 104 89 L76 89 Q72 89 71 86 Z" fill="url(#coldWaterGrad)" />
          <rect x="74" y="47" width="14" height="14" rx="3" fill="#ffffff" fillOpacity="0.88" stroke="#38bdf8" strokeWidth="1.5" transform="rotate(-10 81 54)" />
          <rect x="92" y="54" width="13" height="13" rx="3" fill="#ffffff" fillOpacity="0.88" stroke="#38bdf8" strokeWidth="1.5" transform="rotate(14 98 60)" />
          <path d="M40 34 L40 50 M33 42 L47 42 M35 37 L45 47 M45 37 L35 47" stroke="#0284c7" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M138 30 L138 46 M131 38 L145 38 M133 33 L143 43 M143 33 L133 43" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="52" cy="70" r="3" fill="#38bdf8" />
          <circle cx="132" cy="68" r="2.6" fill="#0ea5e9" />
        </svg>
      );

    case 'hot_drink':
    case 'green_tea_cup':
    case 'cafe_table':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <path d="M72 34 Q67 24 73 16" fill="none" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
          <path d="M90 32 Q85 20 91 12" fill="none" stroke="#ea580c" strokeWidth="3" strokeLinecap="round" />
          <path d="M108 34 Q103 24 109 16" fill="none" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
          <rect x="58" y="42" width="60" height="48" rx="14" fill="#ffffff" stroke="#b45309" strokeWidth="3" />
          <path d="M118 52 C133 52 133 78 118 78" fill="none" stroke="#b45309" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="88" cy="48" rx="23" ry="6" fill={scene.kind === 'green_tea_cup' ? '#4ade80' : '#d97706'} />
          <ellipse cx="88" cy="95" rx="44" ry="6" fill="#fde68a" />
        </svg>
      );

    case 'size_compare':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <rect x="24" y="20" width="64" height="72" rx="12" fill="#e0e7ff" stroke="#4338ca" strokeWidth="3" />
          <rect x="44" y="54" width="24" height="38" rx="4" fill="#818cf8" />
          <circle cx="56" cy="38" r="7" fill="#ffffff" />
          <rect x="114" y="58" width="38" height="34" rx="9" fill="#f1f5f9" stroke="#64748b" strokeWidth="2.5" />
          <rect x="128" y="74" width="10" height="18" rx="2" fill="#94a3b8" />
          <path d="M95 55 L107 55" stroke="#94a3b8" strokeWidth="2.5" strokeDasharray="3 3" />
        </svg>
      );

    case 'red_fruit':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <path d="M90 30 C92 18 100 14 106 14" fill="none" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M93 26 C106 16 116 24 104 34 C98 37 94 33 93 26 Z" fill="#22c55e" />
          <path d="M90 34 C72 28 54 44 58 68 C62 88 78 96 90 92 C102 96 118 88 122 68 C126 44 108 28 90 34 Z" fill="#ef4444" stroke="#b91c1c" strokeWidth="3" />
          <ellipse cx="76" cy="52" rx="7" ry="12" fill="#ffffff" fillOpacity="0.35" transform="rotate(-18 76 52)" />
        </svg>
      );

    case 'taste_sweet':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <ellipse cx="90" cy="90" rx="52" ry="9" fill="#fce7f3" />
          <path d="M52 84 L128 84 L122 50 L58 50 Z" fill="#fef3c7" stroke="#db2777" strokeWidth="2.8" />
          <path d="M56 54 Q66 64 76 54 Q86 64 96 54 Q106 64 116 54 Q122 60 124 54 L122 44 L58 44 Z" fill="#f472b6" />
          <circle cx="90" cy="36" r="10" fill="#ef4444" stroke="#991b1b" strokeWidth="2" />
          <path d="M90 26 Q94 18 101 18" fill="none" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );

    case 'taste_spicy':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <path d="M56 76 C68 92 108 92 126 66 C134 54 128 42 118 46 C106 52 98 66 78 66 C66 66 52 66 56 76 Z" fill="#ef4444" stroke="#991b1b" strokeWidth="3" />
          <path d="M121 46 C125 36 132 32 138 34" fill="none" stroke="#16a34a" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M74 44 C70 30 82 22 80 12 C92 18 96 30 88 44 Z" fill="#f97316" />
          <path d="M100 38 C98 28 106 22 105 15 C114 20 116 28 110 38 Z" fill="#facc15" />
        </svg>
      );

    case 'station_platform':
    case 'fast_train':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <rect x="22" y="34" width="136" height="44" rx="18" fill="#ffffff" stroke="#1d4ed8" strokeWidth="3" />
          <path d="M26 58 L154 58" stroke="#2563eb" strokeWidth="6" />
          <rect x="44" y="42" width="20" height="12" rx="3" fill="#bae6fd" />
          <rect x="72" y="42" width="20" height="12" rx="3" fill="#bae6fd" />
          <rect x="100" y="42" width="20" height="12" rx="3" fill="#bae6fd" />
          <rect x="128" y="42" width="18" height="12" rx="6" fill="#93c5fd" />
          <line x1="18" y1="88" x2="162" y2="88" stroke="#64748b" strokeWidth="3" strokeLinecap="round" />
          <line x1="20" y1="24" x2="54" y2="24" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="30" y1="16" x2="72" y2="16" stroke="#818cf8" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );

    case 'quiet_park':
    case 'mountain_trail':
    case 'morning_walk':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <rect x="16" y="76" width="148" height="20" rx="8" fill="#dcfce7" />
          <circle cx="52" cy="48" r="22" fill="#4ade80" stroke="#15803d" strokeWidth="2.5" />
          <rect x="48" y="66" width="8" height="18" rx="2" fill="#92400e" />
          <rect x="88" y="62" width="54" height="8" rx="3" fill="#b45309" />
          <rect x="94" y="70" width="6" height="14" fill="#78350f" />
          <rect x="130" y="70" width="6" height="14" fill="#78350f" />
          <circle cx="136" cy="28" r="10" fill="#fde047" />
        </svg>
      );

    case 'cat_pet':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <path d="M62 42 L56 20 L76 32 Z" fill="#fdba74" stroke="#c2410c" strokeWidth="2.5" />
          <path d="M118 42 L124 20 L104 32 Z" fill="#fdba74" stroke="#c2410c" strokeWidth="2.5" />
          <ellipse cx="90" cy="60" rx="36" ry="30" fill="#fed7aa" stroke="#c2410c" strokeWidth="3" />
          <circle cx="77" cy="56" r="4" fill="#1e293b" />
          <circle cx="103" cy="56" r="4" fill="#1e293b" />
          <polygon points="90,62 85,68 95,68" fill="#fb7185" />
          <path d="M84 73 Q90 78 96 73" fill="none" stroke="#7c2d12" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="48" y1="62" x2="66" y2="64" stroke="#9a3412" strokeWidth="2" />
          <line x1="114" y1="64" x2="132" y2="62" stroke="#9a3412" strokeWidth="2" />
        </svg>
      );

    case 'book_reading':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <path d="M36 28 Q63 22 90 32 L90 86 Q63 76 36 82 Z" fill="#ffffff" stroke="#4f46e5" strokeWidth="3" />
          <path d="M144 28 Q117 22 90 32 L90 86 Q117 76 144 82 Z" fill="#eef2ff" stroke="#4f46e5" strokeWidth="3" />
          <line x1="48" y1="44" x2="78" y2="44" stroke="#818cf8" strokeWidth="3" strokeLinecap="round" />
          <line x1="48" y1="56" x2="76" y2="56" stroke="#c7d2fe" strokeWidth="3" strokeLinecap="round" />
          <line x1="102" y1="44" x2="132" y2="44" stroke="#818cf8" strokeWidth="3" strokeLinecap="round" />
          <line x1="102" y1="56" x2="128" y2="56" stroke="#c7d2fe" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'fresh_flower':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <line x1="90" y1="54" x2="90" y2="96" stroke="#16a34a" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="76" cy="78" rx="12" ry="6" fill="#4ade80" transform="rotate(-25 76 78)" />
          <ellipse cx="104" cy="74" rx="12" ry="6" fill="#4ade80" transform="rotate(25 104 74)" />
          <circle cx="90" cy="30" r="12" fill="#f472b6" />
          <circle cx="106" cy="42" r="12" fill="#f472b6" />
          <circle cx="98" cy="58" r="12" fill="#f472b6" />
          <circle cx="82" cy="58" r="12" fill="#f472b6" />
          <circle cx="74" cy="42" r="12" fill="#f472b6" />
          <circle cx="90" cy="45" r="10" fill="#fde047" stroke="#eab308" strokeWidth="2" />
        </svg>
      );

    case 'weather_rain':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <path d="M54 58 H128 C138 58 144 50 144 42 C144 33 137 26 127 26 C123 16 112 12 102 16 C94 12 80 16 76 26 C64 26 54 34 54 44 C54 52 58 58 54 58 Z" fill="#cbd5e1" stroke="#475569" strokeWidth="2.8" />
          <line x1="68" y1="68" x2="62" y2="86" stroke="#0284c7" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="90" y1="68" x2="84" y2="90" stroke="#0284c7" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="112" y1="68" x2="106" y2="86" stroke="#0284c7" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );

    case 'weather_sunny':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <circle cx="90" cy="54" r="22" fill="#fde047" stroke="#f59e0b" strokeWidth="3" />
          <line x1="90" y1="16" x2="90" y2="25" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="90" y1="83" x2="90" y2="92" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="52" y1="54" x2="61" y2="54" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="119" y1="54" x2="128" y2="54" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="64" y1="28" x2="70" y2="34" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="110" y1="74" x2="116" y2="80" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="116" y1="28" x2="110" y2="34" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="70" y1="74" x2="64" y2="80" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );

    case 'ocean_view':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <circle cx="132" cy="30" r="13" fill="#fde047" />
          <path d="M16 64 Q42 50 68 64 T120 64 T164 64 L164 96 L16 96 Z" fill="#38bdf8" />
          <path d="M16 78 Q42 66 68 78 T120 78 T164 78 L164 96 L16 96 Z" fill="#0284c7" />
        </svg>
      );

    case 'happy_friend':
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <circle cx="90" cy="56" r="32" fill="#fef3c7" stroke="#d97706" strokeWidth="3" />
          <circle cx="78" cy="50" r="3.8" fill="#1e293b" />
          <circle cx="102" cy="50" r="3.8" fill="#1e293b" />
          <path d="M75 64 Q90 78 105 64" fill="none" stroke="#d97706" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="68" cy="60" r="5" fill="#fda4af" fillOpacity="0.65" />
          <circle cx="112" cy="60" r="5" fill="#fda4af" fillOpacity="0.65" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 180 110" className="w-full h-full" aria-hidden="true">
          <rect x="28" y="24" width="124" height="66" rx="16" fill="#eef2ff" stroke="#6366f1" strokeWidth="3" />
          <circle cx="64" cy="56" r="14" fill="#c7d2fe" />
          <rect x="88" y="46" width="46" height="8" rx="4" fill="#818cf8" />
          <rect x="88" y="60" width="32" height="8" rx="4" fill="#a5b4fc" />
        </svg>
      );
  }
}

export const VisualSceneIllustration: React.FC<VisualSceneIllustrationProps> = ({
  scene,
  displayCaptionJp,
  compact = false,
  highlightContrast = false,
  layout = 'row',
}) => {
  const tone = TONE_BACKGROUNDS[scene.accentTone] || TONE_BACKGROUNDS.indigo;
  const isCard = layout === 'card';

  return (
    <div
      className={`rounded-2xl border ${tone.border} ${tone.surface} ${
        isCard
          ? 'p-3.5 flex flex-row lg:flex-col items-center lg:items-stretch gap-3.5'
          : compact
            ? 'p-2.5 sm:p-3 flex flex-row items-center gap-3'
            : 'p-3.5 sm:p-4 flex flex-col sm:flex-row items-center gap-3.5'
      }`}
    >
      <div
        className={`${
          isCard
            ? 'w-28 h-18 lg:w-full lg:h-32'
            : compact
              ? 'w-28 h-16 sm:w-32 sm:h-18'
              : 'w-44 h-24'
        } shrink-0 rounded-xl bg-white/95 p-1.5 flex items-center justify-center`}
      >
        {renderSceneArtwork(scene)}
      </div>

      <div
        className={`flex-1 min-w-0 space-y-0.5 ${
          isCard
            ? 'text-left'
            : compact
              ? 'text-left'
              : 'text-center sm:text-left'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          <span className={tone.label}>{scene.primaryLabel}</span>
          {highlightContrast && scene.contrastLabel && (
            <>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-slate-500 font-semibold">
                vs. {scene.contrastLabel}
              </span>
            </>
          )}
        </div>

        <div
          className={`font-display text-sm sm:text-base font-extrabold leading-snug ${tone.caption}`}
        >
          {displayCaptionJp || scene.captionJp}
        </div>
        {containsJapanese(displayCaptionJp || scene.captionJp) && (
          <div
            data-testid="visual-scene-romaji"
            className="text-xs font-mono-tabular font-bold text-indigo-700 leading-snug"
          >
            {japaneseToRomaji(displayCaptionJp || scene.captionJp)}
          </div>
        )}
        <p className="text-xs font-medium text-slate-600 leading-snug">
          {scene.captionEn}
        </p>
      </div>
    </div>
  );
};
