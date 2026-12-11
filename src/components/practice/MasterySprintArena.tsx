import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  XCircle,
  ArrowRight,
  Volume2,
  Turtle,
  Lightbulb,
  LayoutGrid,
  Eye,
  RotateCcw,
  Flame,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  MasterySprintCard,
  RankedMasteryWord,
  WordMasteryStage,
} from '../../engine/practiceMasteryEngine';
import {
  evaluateActiveRecallInput,
  RescueChoiceOption,
} from '../../engine/practiceArenaEngine';
import { speakTargetText } from '../../utils/audioController';

export interface SprintResultEntry {
  wordId: string;
  japanese: string;
  romaji: string;
  english: string;
  tier: 'hard' | 'core' | 'easy';
  wasCorrect: boolean;
  wasIndependent: boolean;
  newStage: WordMasteryStage;
}

interface MasterySprintArenaProps {
  deck: MasterySprintCard[];
  deckKey: string;
  onRecordWordAttempt: (params: {
    rankedWord: RankedMasteryWord;
    isCorrect: boolean;
    usedHelp: boolean;
    learnerResponse: string;
    contextId: string;
    mode: 'sentence_recall' | 'audio_sentence';
    responseTimeMs: number;
  }) => WordMasteryStage;
  onStartNextSprint: (excludeWordIds: string[]) => void;
  onSwitchToMatch: () => void;
}

const MASTERY_STAGE_LABELS: Record<WordMasteryStage, string> = {
  0: 'Needs recall',
  1: 'Building',
  2: 'Almost mastered',
  3: 'Mastered',
};

export const MasterySprintArena: React.FC<MasterySprintArenaProps> = ({
  deck,
  deckKey,
  onRecordWordAttempt,
  onStartNextSprint,
  onSwitchToMatch,
}) => {
  const [queue, setQueue] = useState<MasterySprintCard[]>(deck);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [typedInput, setTypedInput] = useState<string>('');
  const [showHint, setShowHint] = useState<boolean>(false);
  const [showChoices, setShowChoices] = useState<boolean>(false);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [feedbackLine, setFeedbackLine] = useState<string>('');
  const [upgradedStage, setUpgradedStage] = useState<WordMasteryStage | null>(
    null
  );
  const [sprintCombo, setSprintCombo] = useState<number>(0);
  const [bestCombo, setBestCombo] = useState<number>(0);
  const [results, setResults] = useState<SprintResultEntry[]>([]);
  const [isComplete, setIsComplete] = useState<boolean>(false);

  const startedAtRef = useRef<number>(Date.now());
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Reset cleanly whenever a brand-new sprint deck is generated (e.g., Next 5 Hard Words or Drill Now)
  useEffect(() => {
    setQueue(deck);
    setCurrentIdx(0);
    setTypedInput('');
    setShowHint(false);
    setShowChoices(false);
    setSelectedChoiceId(null);
    setStatus('idle');
    setFeedbackLine('');
    setUpgradedStage(null);
    setSprintCombo(0);
    setBestCombo(0);
    setResults([]);
    setIsComplete(false);
    startedAtRef.current = Date.now();
  }, [deckKey, deck]);

  const card = queue[currentIdx];

  // Auto-focus recall input cleanly on idle sentence cards (never stealing focus on mobile unexpectedly)
  useEffect(() => {
    if (!isComplete && status === 'idle' && !showChoices && card) {
      startedAtRef.current = Date.now();
    }
  }, [currentIdx, isComplete, status, showChoices, card]);

  if (!card && !isComplete) {
    return (
      <div className="py-10 text-center text-sm text-slate-500">
        Unlock Unit 1 to start your Hard-First Mastery Sprint.
      </div>
    );
  }

  const finalizeAttempt = (params: {
    isCorrect: boolean;
    usedHelp: boolean;
    learnerResponse: string;
  }) => {
    if (!card || status !== 'idle') return;
    const responseTimeMs = Math.max(0, Date.now() - startedAtRef.current);
    const mode =
      card.kind === 'audio_sentence' ? 'audio_sentence' : 'sentence_recall';

    const newStage = onRecordWordAttempt({
      rankedWord: card.rankedWord,
      isCorrect: params.isCorrect,
      usedHelp: params.usedHelp,
      learnerResponse: params.learnerResponse,
      contextId: `mastery-sprint-${card.id}`,
      mode,
      responseTimeMs,
    });

    setUpgradedStage(newStage);

    if (params.isCorrect) {
      const nextCombo = sprintCombo + 1;
      setSprintCombo(nextCombo);
      setBestCombo((prev) => Math.max(prev, nextCombo));
      setStatus('correct');
      setFeedbackLine(
        params.usedHelp
          ? `Nice! ${card.rankedWord.word.japanese} (${card.rankedWord.word.romaji}) completes the sentence.`
          : `Nailed from memory! ${card.rankedWord.word.japanese} (${card.rankedWord.word.romaji}) = ${card.rankedWord.word.english}.`
      );
      speakTargetText({
        text: card.rankedWord.sentenceCue.fullSentenceJp,
        languageCode: 'ja',
        rate: 1.0,
        forceReplay: true,
      });
    } else {
      setSprintCombo(0);
      setStatus('wrong');
      setFeedbackLine(
        `Target: ${card.rankedWord.word.japanese} (${card.rankedWord.word.romaji}) = “${card.rankedWord.word.english}”. We’ll bring it back at the end of this sprint.`
      );
      speakTargetText({
        text: card.rankedWord.word.japanese,
        languageCode: 'ja',
        rate: 0.85,
        forceReplay: true,
      });
      // Append one repair pass at the end of the sprint (capped at 7 total turns) so missed hard words actually stick!
      setQueue((prev) => {
        if (prev.length >= 7) return prev;
        return [
          ...prev,
          {
            ...card,
            id: `${card.id}-repair-${prev.length}`,
            roundNumber: prev.length + 1,
            totalRounds: prev.length + 1,
            kind: 'sentence_recall',
          },
        ];
      });
    }

    setResults((prev) => [
      ...prev,
      {
        wordId: card.rankedWord.word.id,
        japanese: card.rankedWord.word.japanese,
        romaji: card.rankedWord.word.romaji,
        english: card.rankedWord.word.english,
        tier: card.rankedWord.tier,
        wasCorrect: params.isCorrect,
        wasIndependent: params.isCorrect && !params.usedHelp,
        newStage,
      },
    ]);
  };

  const handleSubmitTyped = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!card || status !== 'idle') return;
    const trimmed = typedInput.trim();
    if (!trimmed) return;
    const check = evaluateActiveRecallInput({
      userInput: trimmed,
      targetJapanese: card.rankedWord.word.japanese,
      targetRomaji: card.rankedWord.word.romaji,
    });
    finalizeAttempt({
      isCorrect: check.isCorrect,
      usedHelp: showHint,
      learnerResponse: trimmed,
    });
  };

  const handlePickChoice = (opt: RescueChoiceOption) => {
    if (!card || status !== 'idle') return;
    setSelectedChoiceId(opt.id);
    finalizeAttempt({
      isCorrect: opt.isCorrect,
      usedHelp: true,
      learnerResponse: `${opt.japanese} (${opt.romaji})`,
    });
  };

  const handleReveal = () => {
    if (!card || status !== 'idle') return;
    finalizeAttempt({
      isCorrect: false,
      usedHelp: true,
      learnerResponse: 'revealed',
    });
  };

  const handleNextCard = () => {
    if (currentIdx + 1 >= queue.length) {
      setIsComplete(true);
      return;
    }
    setCurrentIdx((prev) => prev + 1);
    setTypedInput('');
    setShowHint(false);
    setShowChoices(false);
    setSelectedChoiceId(null);
    setStatus('idle');
    setFeedbackLine('');
    setUpgradedStage(null);
    startedAtRef.current = Date.now();
  };

  // ============================================================================
  // SPRINT COMPLETE SUMMARY SCREEN
  // ============================================================================
  if (isComplete) {
    const totalAttempts = results.length;
    const correctCount = results.filter((r) => r.wasCorrect).length;
    const accuracyPct =
      totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 100) : 100;
    const independentCount = results.filter((r) => r.wasIndependent).length;

    // Deduplicate words practiced to show final mastery outcome for each word
    const uniqueWordSummary = Array.from(
      results
        .reduce((acc, entry) => {
          acc.set(entry.wordId, entry);
          return acc;
        }, new Map<string, SprintResultEntry>())
        .values()
    );
    const newlyMasteredCount = uniqueWordSummary.filter(
      (w) => w.newStage === 3
    ).length;

    return (
      <div
        data-testid="sprint-complete-summary"
        className="animate-step-enter space-y-6 py-2"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="space-y-1">
            <div className="text-xs font-mono-tabular font-extrabold uppercase tracking-wide text-emerald-700">
              Mastery Sprint Complete
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              {accuracyPct >= 80
                ? 'Sharp recall under pressure!'
                : 'Solid memory reps logged!'}
            </h2>
            <p className="text-sm text-slate-600">
              {independentCount > 0
                ? `You pulled ${independentCount} word${independentCount === 1 ? '' : 's'} straight from memory inside real sentences.`
                : 'Every missed hard word is queued to resurface until it feels effortless.'}
            </p>
          </div>
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <Trophy className="w-7 h-7 text-emerald-600" />
          </div>
        </div>

        {/* Clean 3-Stat Row (tabular numerals, no nested pill clutter) */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4">
            <div className="text-xs font-semibold text-slate-500">Accuracy</div>
            <div className="font-display font-mono-tabular text-2xl font-extrabold text-slate-900 mt-1">
              {accuracyPct}%
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4">
            <div className="text-xs font-semibold text-slate-500">
              Mastered Now
            </div>
            <div className="font-display font-mono-tabular text-2xl font-extrabold text-emerald-700 mt-1">
              {newlyMasteredCount}/{uniqueWordSummary.length}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4">
            <div className="text-xs font-semibold text-slate-500">
              Best Combo
            </div>
            <div className="font-display font-mono-tabular text-2xl font-extrabold text-indigo-700 mt-1">
              {bestCombo}x
            </div>
          </div>
        </div>

        {/* Words Practiced Breakdown */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
            Words drilled this run
          </div>
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {uniqueWordSummary.map((item) => (
              <div
                key={item.wordId}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    aria-label={`Listen to ${item.japanese}`}
                    onClick={() =>
                      speakTargetText({
                        text: item.japanese,
                        languageCode: 'ja',
                        rate: 1.0,
                        forceReplay: true,
                      })
                    }
                    className="w-7 h-7 rounded-lg text-indigo-500 hover:text-indigo-700 hover:bg-indigo-50 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="font-display font-extrabold text-base text-slate-900">
                        {item.japanese}
                      </span>
                      <span className="text-xs font-mono-tabular font-bold text-indigo-600">
                        {item.romaji}
                      </span>
                      <span className="text-xs text-slate-500">
                        · {item.english}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div
                    className="flex items-center gap-1"
                    aria-label={`Mastery level ${item.newStage} of 3`}
                  >
                    {[1, 2, 3].map((step) => (
                      <span
                        key={step}
                        className={`w-3.5 h-1.5 rounded-full ${
                          item.newStage >= step
                            ? 'bg-emerald-500'
                            : 'bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                  <span
                    className={`text-xs font-extrabold ${
                      item.newStage === 3
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {MASTERY_STAGE_LABELS[item.newStage]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={onSwitchToMatch}
            className="btn-3d min-h-[48px] px-5 py-2.5 rounded-2xl bg-white hover:bg-slate-50 border-2 border-slate-200 border-b-4 text-slate-800 font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-4 h-4 text-amber-500" />
            <span>Play Speed Match</span>
          </button>
          <button
            type="button"
            data-testid="sprint-next-batch-btn"
            onClick={() =>
              onStartNextSprint(uniqueWordSummary.map((w) => w.wordId))
            }
            className="btn-3d min-h-[48px] px-6 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <span>Next 5 Hard Words</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // ============================================================================
  // ACTIVE SPRINT CARD (Sentence Gap Recall & Audio-in-Sentence Recall)
  // ============================================================================
  const { rankedWord } = card;
  const { sentenceCue, word } = rankedWord;
  const displayedStage = upgradedStage ?? rankedWord.masteryStage;
  const isAudioRound = card.kind === 'audio_sentence';

  return (
    <div
      key={card.id}
      data-testid="mastery-sprint-card"
      className="animate-step-enter space-y-5"
    >
      {/* Top 5-Step Progress Rail + Live Combo */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1 flex items-center gap-1.5">
          {queue.map((qItem, idx) => {
            const isPast = idx < currentIdx;
            const isCurrent = idx === currentIdx;
            const pastResult = results[idx];
            return (
              <div
                key={qItem.id}
                className={`h-2 flex-1 rounded-full transition-colors ${
                  isPast
                    ? pastResult?.wasCorrect
                      ? 'bg-emerald-500'
                      : 'bg-amber-400'
                    : isCurrent
                    ? 'bg-indigo-600'
                    : 'bg-slate-200'
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-3 shrink-0 text-xs font-mono-tabular font-extrabold">
          {sprintCombo >= 2 && (
            <span className="inline-flex items-center gap-1 text-amber-600">
              <Flame className="w-3.5 h-3.5" />
              <span>{sprintCombo}x</span>
            </span>
          )}
          <span className="text-slate-500">
            {currentIdx + 1} / {queue.length}
          </span>
        </div>
      </div>

      {/* Unboxed Metadata Row (Zero-Pill Discipline) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 font-bold text-slate-600">
          <span
            className={
              rankedWord.isStruggling || rankedWord.isFading
                ? 'text-rose-700 font-extrabold'
                : rankedWord.tier === 'hard'
                ? 'text-indigo-700 font-extrabold'
                : 'text-slate-700 font-extrabold'
            }
          >
            {rankedWord.priorityReason}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span>{rankedWord.roleTag}</span>
          {isAudioRound && (
            <>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-emerald-700 font-extrabold">
                Listening Recall
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            {[1, 2, 3].map((bar) => (
              <span
                key={bar}
                className={`w-4 h-1.5 rounded-full transition-colors ${
                  displayedStage >= bar ? 'bg-emerald-500' : 'bg-slate-200'
                }`}
              />
            ))}
          </div>
          <span className="font-mono-tabular font-bold text-slate-500">
            {displayedStage}/3
          </span>
        </div>
      </div>

      {/* Main Sentence Stage (Clean Recessed Canvas — Zero Nested Box Clutter) */}
      <div className="surface-recessed rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-indigo-600">
              {isAudioRound
                ? 'Listen to the full sentence and recall the highlighted word'
                : 'Complete this real Japanese sentence from memory'}
            </div>
            <div className="font-display text-lg sm:text-xl font-extrabold text-slate-900">
              “{sentenceCue.fullSentenceEnglish}”
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                speakTargetText({
                  text: isAudioRound
                    ? sentenceCue.fullSentenceJp
                    : word.japanese,
                  languageCode: 'ja',
                  rate: 1.0,
                  forceReplay: true,
                })
              }
              aria-label={
                isAudioRound
                  ? 'Listen to full Japanese sentence'
                  : 'Hear target pronunciation hint'
              }
              className="tactile-press min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Volume2 className="w-4 h-4" />
              <span>{isAudioRound ? 'Play Sentence' : 'Hear Word'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                speakTargetText({
                  text: isAudioRound
                    ? sentenceCue.fullSentenceJp
                    : word.japanese,
                  languageCode: 'ja',
                  rate: 0.68,
                  forceReplay: true,
                })
              }
              aria-label="Listen slowly"
              title="Slow audio"
              className="tactile-press min-h-[40px] px-3 py-2 rounded-xl bg-white hover:bg-amber-50 border border-slate-200/90 text-amber-600 inline-flex items-center justify-center cursor-pointer"
            >
              <Turtle className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Visual Sentence Line with Always-On Romaji — Clean Typographic Divider, No Inner Card */}
        <div className="py-4 border-y border-slate-200/75 flex flex-wrap items-center gap-x-3 gap-y-3">
          {sentenceCue.beforeBlankJp && (
            <div className="flex flex-col">
              <span className="font-jp font-bold text-2xl sm:text-[26px] text-slate-900">
                {sentenceCue.beforeBlankJp}
              </span>
              <span className="text-xs font-mono-tabular font-semibold text-indigo-600">
                {sentenceCue.beforeBlankRomaji}
              </span>
            </div>
          )}

          {/* Target Hard Word Slot */}
          <div
            data-testid="sprint-blank-slot"
            className={`px-4 py-2 rounded-xl border-2 transition-colors ${
              status === 'correct'
                ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                : status === 'wrong'
                ? 'border-rose-400 bg-rose-50 text-rose-900'
                : 'border-dashed border-indigo-400 bg-white text-indigo-800'
            }`}
          >
            {status !== 'idle' ? (
              <div className="flex flex-col">
                <span className="font-jp font-bold text-2xl sm:text-[26px]">
                  {word.japanese}
                </span>
                <span className="text-xs font-mono-tabular font-bold">
                  {word.romaji}
                </span>
              </div>
            ) : (
              <div className="flex flex-col items-center min-w-[110px]">
                <span className="font-display font-extrabold text-base sm:text-lg">
                  {word.english}
                </span>
                <span className="text-[11px] font-semibold text-indigo-600">
                  {showHint ? card.maskedPattern : 'Type or pick below'}
                </span>
              </div>
            )}
          </div>

          {sentenceCue.afterBlankJp && (
            <div className="flex flex-col">
              <span className="font-jp font-bold text-2xl sm:text-[26px] text-slate-900">
                {sentenceCue.afterBlankJp}
              </span>
              {sentenceCue.afterBlankRomaji &&
                sentenceCue.afterBlankRomaji !== '.' &&
                sentenceCue.afterBlankRomaji !== '!' && (
                  <span className="text-xs font-mono-tabular font-semibold text-indigo-600">
                    {sentenceCue.afterBlankRomaji}
                  </span>
                )}
            </div>
          )}
        </div>

        {/* Hint Box (1st Sound + Sentence Usage Tip) */}
        {showHint && status === 'idle' && (
          <div className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 space-y-1">
            <div className="font-mono-tabular">
              1st-Sound Cue: {card.maskedPattern}
            </div>
            <div className="font-medium text-amber-800">
              {sentenceCue.usageTip}
            </div>
          </div>
        )}

        {/* Active Recall Controls (Type Romaji/Kana OR 4 Choices Lifeline) */}
        {status === 'idle' && (
          <div className="space-y-3">
            {!showChoices ? (
              <form
                onSubmit={handleSubmitTyped}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  ref={inputRef}
                  type="text"
                  data-testid="sprint-recall-input"
                  value={typedInput}
                  onChange={(e) => setTypedInput(e.target.value)}
                  placeholder={`Type Romaji or Kana for “${word.english}”...`}
                  autoComplete="off"
                  autoCapitalize="none"
                  className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-white border-2 border-slate-200 focus:border-indigo-500 focus:outline-none font-semibold text-slate-900 text-sm sm:text-base"
                />
                <button
                  type="submit"
                  data-testid="sprint-check-btn"
                  disabled={!typedInput.trim()}
                  className={`btn-3d min-h-[48px] px-6 py-2.5 rounded-2xl font-extrabold text-sm whitespace-nowrap transition-colors ${
                    typedInput.trim()
                      ? 'bg-[#00C48C] hover:bg-emerald-500 border-b-4 border-emerald-700 text-white cursor-pointer'
                      : 'bg-slate-200 border-b-4 border-slate-300 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  Check Recall
                </button>
              </form>
            ) : (
              <div
                data-testid="sprint-choices-grid"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                {card.choices.map((opt, idx) => (
                  <div
                    key={opt.id}
                    className={`btn-3d min-h-[60px] rounded-2xl border-2 border-b-4 flex items-center justify-between gap-1 bg-white transition-colors ${
                      selectedChoiceId === opt.id
                        ? 'border-indigo-500 border-b-indigo-700 bg-indigo-50'
                        : 'border-slate-200 border-b-slate-300 hover:border-indigo-300'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`sprint-choice-${idx}`}
                      onClick={() => handlePickChoice(opt)}
                      className="flex-1 min-w-0 px-4 py-3 text-left cursor-pointer focus:outline-none"
                    >
                      <div className="font-display font-extrabold text-base text-slate-900">
                        {opt.japanese}
                      </div>
                      <div className="text-xs font-mono-tabular font-semibold text-indigo-600">
                        {opt.romaji}
                      </div>
                    </button>
                    <button
                      type="button"
                      data-testid={`sprint-choice-listen-${idx}`}
                      aria-label={`Listen to ${opt.japanese}`}
                      title="Listen without selecting"
                      onClick={(e) => {
                        e.stopPropagation();
                        speakTargetText({
                          text: opt.japanese,
                          languageCode: 'ja',
                          rate: 1.0,
                          forceReplay: true,
                        });
                      }}
                      className="shrink-0 mr-2.5 w-6 h-6 rounded-md text-indigo-400 hover:text-indigo-700 hover:bg-indigo-50 flex items-center justify-center cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Lifelines Strip */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {!showHint && (
                <button
                  type="button"
                  data-testid="sprint-hint-btn"
                  onClick={() => setShowHint(true)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-amber-50 border border-slate-200 text-xs font-extrabold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                  <span>1st-Sound Hint</span>
                </button>
              )}

              <button
                type="button"
                data-testid="sprint-toggle-choices-btn"
                onClick={() => setShowChoices((prev) => !prev)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 border border-slate-200 text-xs font-extrabold text-indigo-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>
                  {showChoices ? 'Type from Memory' : 'Need 4 Choices'}
                </span>
              </button>

              <button
                type="button"
                data-testid="sprint-reveal-btn"
                onClick={handleReveal}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-500 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Reveal & Drill Again</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Result Banner + Instant Next */}
      {status !== 'idle' && (
        <div
          data-testid="sprint-feedback-banner"
          className={`animate-tray-up rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            status === 'correct'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 font-extrabold text-sm">
              {status === 'correct' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
              )}
              <span>{feedbackLine}</span>
            </div>
            <div className="text-xs font-semibold text-slate-700 pl-7">
              {sentenceCue.fullSentenceJp}{' '}
              <span className="font-mono-tabular text-indigo-700">
                ({sentenceCue.fullSentenceRomaji})
              </span>{' '}
              — {sentenceCue.usageTip}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                speakTargetText({
                  text: sentenceCue.fullSentenceJp,
                  languageCode: 'ja',
                  rate: 1.0,
                  forceReplay: true,
                })
              }
              aria-label="Replay full sentence"
              className="btn-3d min-h-[44px] px-3.5 py-2 rounded-2xl bg-white border-2 border-slate-200 border-b-4 text-indigo-600 inline-flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="sprint-next-btn"
              onClick={handleNextCard}
              className="btn-3d min-h-[44px] px-5 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>
                {currentIdx + 1 >= queue.length
                  ? 'See Sprint Results'
                  : 'Next Word'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
