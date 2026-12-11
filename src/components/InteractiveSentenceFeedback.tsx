import { useState } from 'react';
import {
  Volume2,
  Turtle,
  CheckCircle2,
  XCircle,
  RotateCcw,
  BookOpen,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  GrammarContextCardData,
  InteractiveTokenFeedback,
  SentenceFormationEvaluation,
} from '../engine/learningEngine';
import {
  annotateInlineJapaneseWithRomaji,
  containsJapanese,
  japaneseToRomaji,
} from '../engine/romajiHelper';

interface GrammarContextCardProps {
  card: GrammarContextCardData;
  onListen: (text: string, slow?: boolean) => void;
  defaultOpen?: boolean;
}

export function GrammarContextCard({
  card,
  onListen,
  defaultOpen = true,
}: GrammarContextCardProps) {
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);

  return (
    <div
      data-testid="grammar-context-card"
      className="rounded-2xl bg-white border border-slate-200 overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="min-w-[40px] px-2 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex flex-col items-center justify-center shrink-0">
            <span className="font-display text-sm font-extrabold leading-none">
              {card.highlightToken}
            </span>
            {containsJapanese(card.highlightToken) && (
              <span className="text-[10px] font-mono-tabular font-bold text-amber-700 leading-tight mt-0.5">
                {japaneseToRomaji(card.highlightToken)}
              </span>
            )}
          </span>
          <div className="min-w-0">
            <div className="text-xs text-slate-500 font-semibold flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>Grammar Context</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{card.situation}</span>
            </div>
            <div className="text-sm font-extrabold text-slate-900 truncate">
              {annotateInlineJapaneseWithRomaji(card.title)}
            </div>
          </div>
        </div>

        <span className="text-slate-400 shrink-0">
          {isOpen ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </span>
      </button>

      {isOpen && (
        <div className="px-4 pb-4 pt-1 border-t border-slate-100 space-y-3">
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            {annotateInlineJapaneseWithRomaji(card.plainNote)}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {card.examples.map((ex, idx) => (
              <button
                key={`${card.id}-ex-${idx}`}
                type="button"
                onClick={() => onListen(ex.japanese, false)}
                className="tactile-press p-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50/70 border border-slate-200 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-extrabold text-slate-900">
                    {ex.japanese}
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug">
                    {ex.romaji} · {ex.english}
                  </div>
                </div>
                <Volume2 className="w-4 h-4 text-indigo-600 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface InteractiveSentenceFeedbackProps {
  evaluation: SentenceFormationEvaluation;
  targetJapanese: string;
  targetRomaji: string;
  englishPrompt: string;
  onListen: (text: string, slow?: boolean) => void;
  onRetry?: () => void;
  showGrammarCard?: boolean;
}

export function InteractiveSentenceFeedback({
  evaluation,
  targetJapanese,
  targetRomaji,
  englishPrompt,
  onListen,
  onRetry,
  showGrammarCard = true,
}: InteractiveSentenceFeedbackProps) {
  const [activeToken, setActiveToken] =
    useState<InteractiveTokenFeedback | null>(null);

  const handleTapToken = (token: InteractiveTokenFeedback) => {
    setActiveToken(token);
    onListen(token.jp, false);
  };

  return (
    <div
      data-testid="interactive-sentence-feedback"
      className={`animate-view-enter rounded-2xl border p-4 sm:p-5 space-y-4 ${
        evaluation.isCorrect
          ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
          : 'bg-rose-50/70 border-rose-300 text-rose-950'
      }`}
    >
      {/* Top Result Row with Full-Sentence Audio (Safe: Only Revealed AFTER Checking!) */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          {evaluation.isCorrect ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5 min-w-0">
            <div className="font-extrabold text-sm sm:text-base">
              {evaluation.isCorrect ? 'Nice work!' : 'Almost there!'}
            </div>
            <div className="text-xs sm:text-sm font-semibold opacity-90">
              {evaluation.isCorrect
                ? `${targetJapanese} (${targetRomaji}) — “${englishPrompt}”`
                : annotateInlineJapaneseWithRomaji(evaluation.grammarCoachTip)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onListen(targetJapanese, false)}
            aria-label="Listen to full sentence"
            className="tactile-press min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Listen</span>
          </button>
          <button
            type="button"
            onClick={() => onListen(targetJapanese, true)}
            aria-label="Listen slowly"
            className="tactile-press min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Turtle className="w-3.5 h-3.5 text-amber-600" />
          </button>
          {!evaluation.isCorrect && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="tactile-press min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-rose-100 border border-rose-300 text-rose-800 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Try Again</span>
            </button>
          )}
        </div>
      </div>

      {/* Gentle Visual Comparison when incorrect */}
      {!evaluation.isCorrect && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded-xl bg-white/80 border border-rose-200">
            <div className="text-rose-700 font-bold">Your answer</div>
            <div className="text-sm font-extrabold text-slate-900 mt-0.5">
              {evaluation.formedAnswer || '—'}
            </div>
            {evaluation.formedAnswer &&
              containsJapanese(evaluation.formedAnswer) && (
                <div className="text-[11px] font-mono-tabular font-semibold text-rose-700 mt-0.5">
                  {japaneseToRomaji(evaluation.formedAnswer)}
                </div>
              )}
          </div>
          <div className="p-2.5 rounded-xl bg-white border border-emerald-300">
            <div className="text-emerald-700 font-bold">Natural answer</div>
            <div className="text-sm font-extrabold text-slate-900 mt-0.5">
              {evaluation.expectedAnswer}
            </div>
            {containsJapanese(evaluation.expectedAnswer) && (
              <div className="text-[11px] font-mono-tabular font-semibold text-indigo-700 mt-0.5">
                {targetRomaji || japaneseToRomaji(evaluation.expectedAnswer)}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Interactive Tap-Each-Word Breakdown */}
      {evaluation.tokenBreakdown.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-600">
            Tap any word below to hear it &amp; see what it does:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {evaluation.tokenBreakdown.map((token) => {
              const isSelected = activeToken?.id === token.id;
              return (
                <button
                  key={token.id}
                  type="button"
                  data-testid={`feedback-token-${token.jp}`}
                  onClick={() => handleTapToken(token)}
                  className={`tactile-press px-3 py-1.5 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-indigo-600 border-indigo-700 text-white shadow-2xs'
                      : token.isParticle
                      ? 'bg-amber-50 border-amber-300 hover:border-amber-400 text-amber-950'
                      : 'bg-white border-slate-200 hover:border-indigo-300 text-slate-900'
                  }`}
                >
                  <span className="text-sm font-extrabold">{token.jp}</span>
                  <span
                    className={`text-[11px] font-mono-tabular ${
                      isSelected ? 'text-indigo-100' : 'text-slate-500'
                    }`}
                  >
                    {token.romaji}
                  </span>
                </button>
              );
            })}
          </div>

          {activeToken && (
            <div
              data-testid="feedback-token-detail"
              className="px-3.5 py-2.5 rounded-xl bg-white border border-indigo-200 text-xs text-slate-800 flex items-center justify-between gap-2"
            >
              <div>
                <span className="font-extrabold text-indigo-700">
                  {activeToken.jp} ({activeToken.romaji})
                </span>
                <span className="mx-1.5 text-slate-400">·</span>
                <span className="font-bold text-slate-900">
                  {activeToken.en}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                {activeToken.roleLabel}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Bite-Sized Grammar Context Card (Shown AFTER Checking) */}
      {showGrammarCard && evaluation.grammarContext && (
        <GrammarContextCard
          card={evaluation.grammarContext}
          onListen={onListen}
          defaultOpen={true}
        />
      )}
    </div>
  );
}
