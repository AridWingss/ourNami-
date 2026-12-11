import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { LearnerProfile } from '../types/nami';
import {
  BadgeActionTarget,
  BadgeCategory,
  EvaluatedBadge,
  evaluateAllBadges,
  getBadgeSummaryStats,
  getNextClosestBadges,
} from '../engine/badgeEngine';
import { BadgeEmblem } from './BadgeEmblem';
import { CheckCircle2, ArrowRight, X, Sparkles } from 'lucide-react';

interface BadgesShowcaseProps {
  profile: LearnerProfile;
  onNavigateAction?: (target: BadgeActionTarget) => void;
}

type BadgeFilter = 'all' | 'unlocked' | BadgeCategory;

const FILTER_OPTIONS: Array<{ id: BadgeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'unlocked', label: 'Earned' },
  { id: 'streak', label: 'Streak' },
  { id: 'mastery', label: 'Mastery' },
  { id: 'conversation', label: 'Conversation' },
  { id: 'fluency', label: 'Fluency' },
];

const CATEGORY_LABELS: Record<BadgeCategory, string> = {
  streak: 'Streak',
  mastery: 'Mastery',
  conversation: 'Conversation',
  fluency: 'Fluency',
};

const TIER_LABELS: Record<EvaluatedBadge['tier'], string> = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
  platinum: 'Platinum',
};

function formatUnlockDate(iso?: string): string {
  if (!iso) return 'Earned';
  try {
    const dt = new Date(iso);
    return `Earned ${dt.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    })}`;
  } catch {
    return 'Earned';
  }
}

export const BadgesShowcase: React.FC<BadgesShowcaseProps> = ({
  profile,
  onNavigateAction,
}) => {
  const [activeFilter, setActiveFilter] = useState<BadgeFilter>('all');
  const [selectedBadge, setSelectedBadge] = useState<EvaluatedBadge | null>(
    null
  );

  useEffect(() => {
    if (!selectedBadge) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedBadge(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedBadge]);

  const allBadges = useMemo(() => evaluateAllBadges(profile), [profile]);
  const summary = useMemo(() => getBadgeSummaryStats(profile), [profile]);
  const nextMilestone = useMemo(
    () => getNextClosestBadges(profile, 1)[0] || null,
    [profile]
  );

  const filteredBadges = useMemo(() => {
    if (activeFilter === 'all') return allBadges;
    if (activeFilter === 'unlocked') {
      return allBadges.filter((b) => b.isUnlocked);
    }
    return allBadges.filter((b) => b.category === activeFilter);
  }, [allBadges, activeFilter]);

  return (
    <section
      data-testid="badges-showcase"
      aria-label="Milestone Badges"
      className="scroll-mt-20 space-y-5"
    >
      {/* Open Section Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
            Milestone Badges
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Celebrate streaks, mastered vocabulary, and real Japanese conversations.
          </p>
        </div>

        <div className="flex items-center gap-5 shrink-0">
          <div>
            <div
              data-testid="badges-earned-counter"
              className="text-lg sm:text-xl font-extrabold font-mono-tabular text-slate-900 leading-none"
            >
              {summary.unlockedCount} / {summary.totalCount}
            </div>
            <div className="text-xs font-semibold text-slate-500 mt-0.5">
              Earned
            </div>
          </div>

          <div className="h-7 w-px bg-slate-200" aria-hidden="true" />

          <div>
            <div className="text-lg sm:text-xl font-extrabold font-mono-tabular text-emerald-700 leading-none">
              +{summary.bonusXpEarned} XP
            </div>
            <div className="text-xs font-semibold text-slate-500 mt-0.5">
              Bonus XP
            </div>
          </div>
        </div>
      </div>

      {/* Next Closest Milestone Spotlight */}
      {nextMilestone && (
        <div
          data-testid="next-milestone-spotlight"
          className="p-4 sm:p-5 rounded-3xl bg-indigo-50/75 border-2 border-indigo-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <div className="shrink-0">
              <BadgeEmblem
                iconKey={nextMilestone.iconKey}
                tier={nextMilestone.tier}
                sealKanji={nextMilestone.sealKanji}
                isUnlocked={false}
                size="sm"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-600">
                Up Next · +{nextMilestone.xpBonus} XP
              </div>
              <div className="font-display text-base font-extrabold text-slate-900">
                {nextMilestone.title}{' '}
                <span className="text-sm font-bold text-indigo-700">
                  ({nextMilestone.japaneseTitle})
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="flex-1 max-w-[200px] h-2.5 rounded-full bg-indigo-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${Math.max(8, nextMilestone.percent)}%` }}
                  />
                </div>
                <span className="text-xs font-mono-tabular font-extrabold text-slate-700 shrink-0">
                  {nextMilestone.current}/{nextMilestone.target} {nextMilestone.unitLabel}
                </span>
              </div>
            </div>
          </div>

          {onNavigateAction && (
            <button
              type="button"
              onClick={() => onNavigateAction(nextMilestone.actionTarget)}
              className="btn-3d min-h-[44px] px-5 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>{nextMilestone.actionLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Segmented Category Filter Bar */}
      <div
        role="tablist"
        aria-label="Filter badges by category"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0"
      >
        {FILTER_OPTIONS.map((opt) => {
          const isActive = activeFilter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`badge-filter-${opt.id}`}
              onClick={() => setActiveFilter(opt.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white border-2 border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Spacious Readable Badge Cards on All Devices */}
      {filteredBadges.length === 0 ? (
        <div className="p-8 rounded-3xl bg-slate-50 border-2 border-dashed border-slate-300 text-center space-y-2.5">
          <div className="font-display text-base font-extrabold text-slate-800">
            No earned badges yet — your first one is one quiz away!
          </div>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            Complete a single Word Quiz card or Unit 1 step to unlock First Words Spark.
          </p>
          {onNavigateAction && (
            <button
              type="button"
              onClick={() => onNavigateAction('review')}
              className="btn-3d mt-1 min-h-[44px] px-5 py-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Earn Your First Badge</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredBadges.map((badge) => (
            <button
              key={badge.id}
              type="button"
              data-testid={`badge-card-${badge.id}`}
              onClick={() => setSelectedBadge(badge)}
              className={`btn-3d w-full text-left p-4 rounded-3xl border-2 border-b-4 transition-colors cursor-pointer flex flex-col justify-between gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                badge.isUnlocked
                  ? 'bg-white border-emerald-400 border-b-emerald-500'
                  : 'bg-white border-slate-200 border-b-slate-300 hover:border-indigo-300'
              }`}
            >
              <div className="flex items-start gap-3.5 w-full">
                <div className="shrink-0">
                  <BadgeEmblem
                    iconKey={badge.iconKey}
                    tier={badge.tier}
                    sealKanji={badge.sealKanji}
                    isUnlocked={badge.isUnlocked}
                    size="md"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-[11px] font-bold text-slate-500">
                    {CATEGORY_LABELS[badge.category]} · {TIER_LABELS[badge.tier]} · +{badge.xpBonus} XP
                  </div>
                  <h3 className="font-display text-base font-extrabold text-slate-900 leading-snug">
                    {badge.title}
                  </h3>
                  <div className="text-xs font-bold text-indigo-700">
                    {badge.japaneseTitle}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                {badge.description}
              </p>

              {/* Progress / Unlocked Footer */}
              <div className="w-full space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs">
                  {badge.isUnlocked ? (
                    <span className="font-extrabold text-emerald-700 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatUnlockDate(badge.unlockedAt)}</span>
                    </span>
                  ) : (
                    <span className="font-semibold text-slate-500">
                      Progress
                    </span>
                  )}
                  <span className="font-mono-tabular font-extrabold text-slate-700">
                    {badge.current}/{badge.target} {badge.unitLabel}
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      badge.isUnlocked ? 'bg-emerald-500' : 'bg-indigo-600'
                    }`}
                    style={{
                      width: `${
                        badge.isUnlocked ? 100 : Math.max(5, badge.percent)
                      }%`,
                    }}
                  />
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Badge Detail Inspection Sheet (Native Bottom Sheet on mobile, centered dialog on desktop) */}
      {selectedBadge &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="badge-detail-title"
            data-testid="badge-detail-modal"
            className="animate-backdrop-in fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setSelectedBadge(null)}
          >
            <div
              className="animate-sheet-up sm:animate-pop-spring bg-white rounded-t-3xl sm:rounded-3xl border-t-2 sm:border-2 border-slate-200 max-w-md w-full p-5 sm:p-6 pb-safe shadow-2xl space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Mobile Drag Handle */}
              <div
                className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 mx-auto -mt-1"
                aria-hidden="true"
              />

              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <BadgeEmblem
                    iconKey={selectedBadge.iconKey}
                    tier={selectedBadge.tier}
                    sealKanji={selectedBadge.sealKanji}
                    isUnlocked={selectedBadge.isUnlocked}
                    size="lg"
                  />
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-slate-500">
                      {CATEGORY_LABELS[selectedBadge.category]} ·{' '}
                      {TIER_LABELS[selectedBadge.tier]} · +{selectedBadge.xpBonus} XP
                    </div>
                    <h3
                      id="badge-detail-title"
                      className="font-display text-xl font-extrabold text-slate-900"
                    >
                      {selectedBadge.title}
                    </h3>
                    <div className="text-sm font-bold text-indigo-700">
                      {selectedBadge.japaneseTitle}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="Close badge details"
                  onClick={() => setSelectedBadge(null)}
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-sm text-slate-700 leading-relaxed">
                  {selectedBadge.description}
                </p>
                <p className="text-xs text-slate-500">
                  <span className="font-bold text-slate-700">How to earn: </span>
                  {selectedBadge.howToEarn}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span
                    className={
                      selectedBadge.isUnlocked
                        ? 'text-emerald-700'
                        : 'text-slate-600'
                    }
                  >
                    {selectedBadge.isUnlocked
                      ? formatUnlockDate(selectedBadge.unlockedAt)
                      : 'Current Progress'}
                  </span>
                  <span className="font-mono-tabular text-slate-900">
                    {selectedBadge.current} / {selectedBadge.target}{' '}
                    {selectedBadge.unitLabel} ({selectedBadge.percent}%)
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      selectedBadge.isUnlocked ? 'bg-emerald-500' : 'bg-indigo-600'
                    }`}
                    style={{
                      width: `${
                        selectedBadge.isUnlocked
                          ? 100
                          : Math.max(4, selectedBadge.percent)
                      }%`,
                    }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1 pb-2 sm:pb-0">
                <button
                  type="button"
                  onClick={() => setSelectedBadge(null)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs cursor-pointer"
                >
                  Close
                </button>
                {!selectedBadge.isUnlocked && onNavigateAction && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedBadge.actionTarget;
                      setSelectedBadge(null);
                      onNavigateAction(target);
                    }}
                    className="btn-3d min-h-[44px] px-5 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{selectedBadge.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};
