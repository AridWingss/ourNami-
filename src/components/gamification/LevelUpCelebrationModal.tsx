import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, ArrowRight, X } from 'lucide-react';
import { LevelUpEvent } from '../../types/gamification';
import { getRankTitleForLevel } from '../../engine/xpEconomyEngine';
import { NamiMascot } from '../NamiMascot';

interface LevelUpCelebrationModalProps {
  event: LevelUpEvent | null;
  celebrationEffectId?: string;
  onDismiss: () => void;
  onViewProgress: () => void;
}

export const LevelUpCelebrationModal: React.FC<LevelUpCelebrationModalProps> = ({
  event,
  celebrationEffectId,
  onDismiss,
  onViewProgress,
}) => {
  useEffect(() => {
    if (!event) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [event, onDismiss]);

  if (!event || typeof document === 'undefined') return null;

  const rank = getRankTitleForLevel(event.newLevel);
  const isLanternGlow = celebrationEffectId === 'effect-lantern-glow';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Level ${event.newLevel} reached`}
      data-testid="level-up-celebration-modal"
      className="animate-backdrop-in fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onDismiss}
    >
      <div
        className="animate-pop-spring bg-white rounded-3xl border-2 border-slate-200 max-w-md w-full overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`relative px-6 pt-7 pb-6 text-white text-center space-y-3 ${
            isLanternGlow
              ? 'bg-gradient-to-br from-amber-500 to-orange-600'
              : 'bg-gradient-to-br from-indigo-600 to-sky-600'
          }`}
        >
          <button
            type="button"
            aria-label="Close level up celebration"
            onClick={onDismiss}
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex justify-center">
            <NamiMascot mood="happy" size="md" />
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white/90">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {event.levelsGained > 1
                ? `${event.levelsGained} Levels Gained`
                : 'Level Up'}
            </span>
          </div>

          <h2 className="font-display text-3xl font-extrabold tracking-tight">
            Level {event.newLevel}
          </h2>

          <p className="text-sm font-bold text-white/90">
            {rank.title} · {rank.japanese}{' '}
            <span className="text-white/80 font-semibold">({rank.romaji})</span>
          </p>
        </div>

        <div className="p-6 space-y-4">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-600">
            <span>Activity Progression</span>
            <span className="font-mono-tabular text-indigo-700 font-extrabold">
              Lv. {event.previousLevel} → Lv. {event.newLevel} ({event.totalXp} XP)
            </span>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed text-center">
            Consistent study builds momentum. Check your 8-Skill Mastery tab to
            track your independent Japanese ability separately from XP.
          </p>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onViewProgress}
              className="btn-3d flex-1 min-h-[44px] px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>View Mastery Hub</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="btn-3d min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 border-b-4 border-slate-300 text-slate-800 text-sm font-extrabold cursor-pointer"
            >
              Continue
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
