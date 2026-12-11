import React from 'react';
import { BadgeDefinition } from '../engine/badgeEngine';
import { BadgeEmblem } from './BadgeEmblem';
import { CelebrationBurst } from './CelebrationBurst';
import { NamiMascot } from './NamiMascot';
import { Award, ArrowRight, Sparkles } from 'lucide-react';

interface BadgeUnlockModalProps {
  badge: BadgeDefinition | null;
  remainingCount: number;
  onDismiss: () => void;
  onViewAllBadges: () => void;
}

export const BadgeUnlockModal: React.FC<BadgeUnlockModalProps> = ({
  badge,
  remainingCount,
  onDismiss,
  onViewAllBadges,
}) => {
  if (!badge) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="badge-unlock-heading"
      data-testid="badge-unlock-modal"
      className="animate-backdrop-in fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onDismiss}
    >
      <div
        className="relative overflow-hidden animate-sheet-up sm:animate-pop-spring bg-white rounded-t-3xl sm:rounded-3xl border-t-2 sm:border-2 border-emerald-400 max-w-sm w-full p-6 sm:p-7 pb-safe shadow-2xl text-center space-y-4 sm:space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 mx-auto -mt-2"
          aria-hidden="true"
        />

        <div className="space-y-2.5">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-700">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span>Milestone Badge Unlocked</span>
          </div>

          <div className="relative flex items-center justify-center pt-2 pb-1">
            {/* Soft Warm Golden Halo Behind Emblem */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute w-32 h-32 rounded-full bg-amber-300/25 blur-xl"
            />
            <CelebrationBurst active />
            <div className="relative z-10">
              <BadgeEmblem
                iconKey={badge.iconKey}
                tier={badge.tier}
                sealKanji={badge.sealKanji}
                isUnlocked={true}
                size="lg"
              />
            </div>
            <div className="absolute right-4 sm:right-6 bottom-0 z-20">
              <NamiMascot mood="celebrate" size="sm" />
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <h2
            id="badge-unlock-heading"
            className="font-display text-2xl font-extrabold text-slate-900"
          >
            {badge.title}
          </h2>
          <div className="text-sm font-bold text-indigo-700">
            {badge.japaneseTitle}
            {badge.romajiTitle && (
              <span className="ml-1.5 font-mono-tabular text-xs font-semibold text-indigo-500">
                ({badge.romajiTitle})
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed pt-1">
            {badge.description}
          </p>
        </div>

        <div className="py-2.5 px-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono-tabular text-sm font-extrabold">
          +{badge.xpBonus} XP Milestone Bonus Earned
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
          <button
            type="button"
            data-testid="badge-unlock-dismiss-btn"
            onClick={onDismiss}
            className="btn-3d btn-shimmer min-h-[46px] w-full sm:flex-1 px-5 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-sm cursor-pointer"
          >
            {remainingCount > 0 ? `Next Badge (${remainingCount})` : 'Awesome!'}
          </button>

          <button
            type="button"
            data-testid="badge-unlock-view-all-btn"
            onClick={onViewAllBadges}
            className="btn-3d min-h-[46px] w-full sm:w-auto px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 border-b-3 border-slate-300 text-slate-800 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Award className="w-4 h-4 text-indigo-600" />
            <span>View Badges</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
