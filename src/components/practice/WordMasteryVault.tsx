import React, { useState, useMemo } from 'react';
import { Volume2, Turtle, Play, CheckCircle2 } from 'lucide-react';
import {
  RankedMasteryWord,
  WordMasteryStage,
} from '../../engine/practiceMasteryEngine';
import { speakTargetText } from '../../utils/audioController';

type VaultFilter =
  | 'needs_mastery'
  | 'hard'
  | 'mastered'
  | 'all_learned'
  | 'all_curriculum';

interface WordMasteryVaultProps {
  rankedLearnedWords: RankedMasteryWord[];
  allCurriculumRankedWords: RankedMasteryWord[];
  onDrillWordNow: (wordId: string) => void;
}

const STAGE_META: Record<
  WordMasteryStage,
  { label: string; textClass: string }
> = {
  0: { label: 'Needs recall', textClass: 'text-rose-700' },
  1: { label: 'Building', textClass: 'text-amber-700' },
  2: { label: '1 step left', textClass: 'text-indigo-700' },
  3: { label: 'Mastered', textClass: 'text-emerald-700' },
};

export const WordMasteryVault: React.FC<WordMasteryVaultProps> = ({
  rankedLearnedWords,
  allCurriculumRankedWords,
  onDrillWordNow,
}) => {
  const [filter, setFilter] = useState<VaultFilter>('needs_mastery');

  const counts = useMemo(() => {
    const needsMastery = rankedLearnedWords.filter((w) => !w.isMastered).length;
    const hard = rankedLearnedWords.filter((w) => w.tier === 'hard').length;
    const mastered = rankedLearnedWords.filter((w) => w.isMastered).length;
    return {
      needsMastery,
      hard,
      mastered,
      allLearned: rankedLearnedWords.length,
      allCurriculum: allCurriculumRankedWords.length,
    };
  }, [rankedLearnedWords, allCurriculumRankedWords]);

  const visibleWords = useMemo(() => {
    if (filter === 'needs_mastery') {
      const remaining = rankedLearnedWords.filter((w) => !w.isMastered);
      return remaining.length > 0 ? remaining : rankedLearnedWords;
    }
    if (filter === 'hard') {
      return rankedLearnedWords.filter((w) => w.tier === 'hard');
    }
    if (filter === 'mastered') {
      return rankedLearnedWords.filter((w) => w.isMastered);
    }
    if (filter === 'all_learned') {
      return rankedLearnedWords;
    }
    return allCurriculumRankedWords;
  }, [filter, rankedLearnedWords, allCurriculumRankedWords]);

  const filterButtons: { id: VaultFilter; label: string }[] = [
    { id: 'needs_mastery', label: `Needs Mastery (${counts.needsMastery})` },
    { id: 'hard', label: `Hard Words (${counts.hard})` },
    { id: 'mastered', label: `Mastered (${counts.mastered})` },
    { id: 'all_learned', label: `All Learned (${counts.allLearned})` },
    { id: 'all_curriculum', label: `Full Deck (${counts.allCurriculum})` },
  ];

  return (
    <section
      data-testid="word-mastery-vault"
      className="space-y-4 pt-2"
      aria-label="Learned Word Mastery Vault"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
            Word Mastery Vault
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Sorted hardest sentence words first. Tap any word to hear it, or hit{' '}
            <span className="font-bold text-slate-700">Drill</span> to master it
            right away.
          </p>
        </div>
      </div>

      {/* Clean Interactive Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
        {filterButtons.map((btn) => {
          const isActive = filter === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              data-testid={`vault-filter-${btn.id}`}
              onClick={() => setFilter(btn.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {/* Empty State when filtering Mastered with 0 mastered */}
      {visibleWords.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-2">
          <div className="font-display font-extrabold text-base text-slate-900">
            No mastered words yet
          </div>
          <p className="text-xs text-slate-500">
            Complete a 5-round Mastery Sprint above to turn your hardest words
            green.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visibleWords.map((item) => {
            const { word, sentenceCue, tier, masteryStage, isMastered } = item;
            const stageMeta = STAGE_META[masteryStage];
            const isUnlocked = rankedLearnedWords.some(
              (r) => r.word.id === word.id
            );

            return (
              <div
                key={word.id}
                data-testid={`vault-card-${word.id}`}
                className={`rounded-2xl bg-white border p-4 flex flex-col justify-between gap-3 transition-colors ${
                  isMastered
                    ? 'border-emerald-200 hover:border-emerald-300'
                    : tier === 'hard'
                    ? 'border-indigo-200/90 hover:border-indigo-300'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {/* Top Metadata + Audio Controls (Unboxed text, zero pills) */}
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-mono-tabular font-bold text-slate-500 whitespace-nowrap">
                    <span>Unit {word.unitNumber}</span>
                    <span className="mx-1 text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={
                        tier === 'hard'
                          ? 'text-indigo-700 font-extrabold'
                          : 'text-slate-500'
                      }
                    >
                      {tier === 'hard'
                        ? 'Hard'
                        : tier === 'core'
                        ? 'Core'
                        : 'Easy'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        speakTargetText({
                          text: word.japanese,
                          languageCode: 'ja',
                          rate: 0.7,
                          forceReplay: true,
                        })
                      }
                      aria-label={`Listen slowly to ${word.japanese}`}
                      title="Slow pronunciation"
                      className="w-6 h-6 rounded-md hover:bg-amber-50 text-amber-600 flex items-center justify-center cursor-pointer"
                    >
                      <Turtle className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        speakTargetText({
                          text: word.japanese,
                          languageCode: 'ja',
                          rate: 1.0,
                          forceReplay: true,
                        })
                      }
                      aria-label={`Listen to ${word.japanese}`}
                      title="Natural pronunciation"
                      className="w-6 h-6 rounded-md hover:bg-indigo-50 text-indigo-600 flex items-center justify-center cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Word + Always-On Romaji + Meaning + Real Sentence Cue */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="font-display text-xl font-extrabold text-slate-900 leading-tight">
                      {word.japanese}
                    </div>
                    <div className="text-xs font-bold text-slate-700 text-right">
                      {word.english}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular font-bold text-indigo-600">
                      {word.romaji}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400">
                      {item.roleTag}
                    </span>
                  </div>
                  <div className="pt-1 border-t border-slate-100 text-[11px] text-slate-600 leading-snug">
                    <span className="font-bold text-slate-800">
                      {sentenceCue.fullSentenceJp}
                    </span>{' '}
                    <span className="font-mono-tabular text-indigo-600">
                      ({sentenceCue.fullSentenceRomaji})
                    </span>
                  </div>
                </div>

                {/* Mastery Meter + Instant Drill Button */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="flex items-center gap-1"
                      aria-label={`Mastery ${masteryStage} of 3`}
                    >
                      {[1, 2, 3].map((step) => (
                        <span
                          key={step}
                          className={`w-3.5 h-1.5 rounded-full ${
                            masteryStage >= step
                              ? 'bg-emerald-500'
                              : 'bg-slate-200'
                          }`}
                        />
                      ))}
                    </div>
                    <span
                      className={`text-[11px] font-extrabold truncate inline-flex items-center gap-1 ${stageMeta.textClass}`}
                    >
                      {isMastered && (
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                      )}
                      <span>{stageMeta.label}</span>
                    </span>
                  </div>

                  {isUnlocked ? (
                    <button
                      type="button"
                      data-testid={`vault-drill-${word.id}`}
                      onClick={() => onDrillWordNow(word.id)}
                      className="min-h-[32px] px-3 py-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Drill</span>
                    </button>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap">
                      Locked
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
