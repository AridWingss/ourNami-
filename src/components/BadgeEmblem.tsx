import React from 'react';
import {
  Flame,
  Sparkles,
  BookOpen,
  Layers,
  MessageCircle,
  Trophy,
  Compass,
  Award,
  Lock,
} from 'lucide-react';
import { BadgeIconKey, BadgeTier } from '../engine/badgeEngine';

interface BadgeEmblemProps {
  iconKey: BadgeIconKey;
  tier: BadgeTier;
  sealKanji: string;
  isUnlocked: boolean;
  size?: 'sm' | 'md' | 'lg';
}

const TIER_STYLES: Record<
  BadgeTier,
  {
    outerBg: string;
    ringStroke: string;
    innerBg: string;
    iconColor: string;
    kanjiColor: string;
  }
> = {
  bronze: {
    outerBg: 'bg-amber-100/90',
    ringStroke: '#B45309',
    innerBg: 'bg-gradient-to-br from-amber-50 to-orange-100',
    iconColor: 'text-amber-800',
    kanjiColor: 'text-amber-900',
  },
  silver: {
    outerBg: 'bg-slate-200/90',
    ringStroke: '#475569',
    innerBg: 'bg-gradient-to-br from-slate-50 to-slate-200',
    iconColor: 'text-slate-800',
    kanjiColor: 'text-slate-900',
  },
  gold: {
    outerBg: 'bg-amber-200/90',
    ringStroke: '#D97706',
    innerBg: 'bg-gradient-to-br from-amber-100 via-yellow-50 to-amber-200',
    iconColor: 'text-amber-700',
    kanjiColor: 'text-amber-950',
  },
  platinum: {
    outerBg: 'bg-indigo-100',
    ringStroke: '#4F46E5',
    innerBg: 'bg-gradient-to-br from-indigo-50 via-white to-indigo-100',
    iconColor: 'text-indigo-700',
    kanjiColor: 'text-indigo-950',
  },
};

const SIZE_MAP = {
  sm: { box: 'w-11 h-11', icon: 'w-4 h-4', kanji: 'text-[10px]' },
  md: { box: 'w-14 h-14', icon: 'w-5 h-5', kanji: 'text-[11px]' },
  lg: { box: 'w-20 h-20', icon: 'w-7 h-7', kanji: 'text-xs' },
};

function renderIcon(iconKey: BadgeIconKey, className: string) {
  switch (iconKey) {
    case 'spark':
      return <Sparkles className={className} />;
    case 'flame_bronze':
    case 'flame_gold':
      return <Flame className={className} />;
    case 'words_silver':
    case 'words_platinum':
      return <BookOpen className={className} />;
    case 'sentences':
      return <Layers className={className} />;
    case 'torii':
      return <Compass className={className} />;
    case 'conversation':
      return <MessageCircle className={className} />;
    case 'scholar':
      return <Trophy className={className} />;
    default:
      return <Award className={className} />;
  }
}

export const BadgeEmblem: React.FC<BadgeEmblemProps> = ({
  iconKey,
  tier,
  sealKanji,
  isUnlocked,
  size = 'md',
}) => {
  const styles = TIER_STYLES[tier];
  const dims = SIZE_MAP[size];

  if (!isUnlocked) {
    return (
      <div
        aria-hidden="true"
        className={`${dims.box} relative rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 select-none`}
      >
        <svg
          viewBox="0 0 64 64"
          className="absolute inset-0 w-full h-full opacity-35"
          fill="none"
        >
          <polygon
            points="32,5 55,18 55,46 32,59 9,46 9,18"
            stroke="#94A3B8"
            strokeWidth="1.75"
            strokeDasharray="3 3"
          />
        </svg>
        <div className="relative z-10 text-slate-400">
          {renderIcon(iconKey, dims.icon)}
        </div>
        <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400 shadow-2xs">
          <Lock className="w-2.5 h-2.5" />
        </span>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dims.box} relative rounded-2xl ${styles.innerBg} flex items-center justify-center shrink-0 shadow-xs select-none`}
    >
      {/* Kamon-inspired geometric octagon crest frame */}
      <svg
        viewBox="0 0 64 64"
        className="absolute inset-0 w-full h-full"
        fill="none"
      >
        <polygon
          points="32,4 56,18 56,46 32,60 8,46 8,18"
          stroke={styles.ringStroke}
          strokeWidth="2.2"
          fill="none"
          opacity="0.75"
        />
        <polygon
          points="32,9 51,20 51,44 32,55 13,44 13,20"
          stroke={styles.ringStroke}
          strokeWidth="1"
          fill="none"
          opacity="0.3"
        />
      </svg>

      <div className={`relative z-10 ${styles.iconColor}`}>
        {renderIcon(iconKey, dims.icon)}
      </div>

      {/* Hanko-style Kanji stamp corner */}
      <span
        className={`absolute -bottom-1 -right-1 min-w-[20px] h-5 px-1 rounded-md bg-white border border-slate-200 flex items-center justify-center font-display font-extrabold leading-none shadow-2xs ${dims.kanji} ${styles.kanjiColor}`}
      >
        {sealKanji}
      </span>
    </div>
  );
};
