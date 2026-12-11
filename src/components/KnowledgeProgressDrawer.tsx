import React from 'react';
import {
  KnowledgeProgressSummary,
  LearnerSentenceKnowledgeProfile,
  WordAcquisitionState,
} from '../types/sentenceFormation';
import { speakTargetText } from '../utils/audioController';
import { containsJapanese, japaneseToRomaji } from '../engine/romajiHelper';
import {
  BookOpen,
  CheckCircle2,
  Compass,
  PenTool,
  RefreshCw,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';

interface KnowledgeProgressDrawerProps {
  summary: KnowledgeProgressSummary;
  knowledge: LearnerSentenceKnowledgeProfile;
  embedded?: boolean;
  onClose?: () => void;
  onPracticeWord?: (wordId: string) => void;
}

const STAGE_META: Record<
  WordAcquisitionState,
  { label: string; color: string; bar: string }
> = {
  encountered: {
    label: 'Encountered',
    color: 'text-slate-700 bg-slate-100',
    bar: 'bg-slate-400',
  },
  recognised: {
    label: 'Recognised',
    color: 'text-sky-800 bg-sky-100',
    bar: 'bg-sky-500',
  },
  contextually_understood: {
    label: 'Understood in Context',
    color: 'text-indigo-800 bg-indigo-100',
    bar: 'bg-indigo-500',
  },
  receptively_understood: {
    label: 'Recalled Across Contexts',
    color: 'text-violet-800 bg-violet-100',
    bar: 'bg-violet-500',
  },
  productively_used: {
    label: 'Used Independently',
    color: 'text-emerald-800 bg-emerald-100',
    bar: 'bg-emerald-500',
  },
};

export const KnowledgeProgressDrawer: React.FC<KnowledgeProgressDrawerProps> = ({
  summary,
  knowledge,
  embedded = false,
  onClose,
}) => {
  const wordRecords = Object.values(knowledge.wordHistory || {}).sort(
    (a, b) => b.lastSeenAt - a.lastSeenAt
  );
  const totalDiscovered = Math.max(1, summary.wordsDiscovered);

  const funnelStages = [
    {
      label: 'Discovered',
      count: summary.wordsDiscovered,
      color: 'bg-sky-500',
    },
    {
      label: 'Recognised',
      count: summary.wordsRecognised,
      color: 'bg-indigo-500',
    },
    {
      label: 'Context Understood',
      count: summary.wordsContextuallyUnderstood,
      color: 'bg-violet-500',
    },
    {
      label: 'Used Independently',
      count: summary.wordsProductivelyUsed,
      color: 'bg-emerald-500',
    },
  ];

  return (
    <div
      data-testid="knowledge-progress-panel"
      className={`${
        embedded
          ? 'bg-white border border-slate-200/80 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)] rounded-3xl p-5 sm:p-6 space-y-5'
          : 'bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-lg space-y-5 animate-pop-in'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600">
            <Compass className="w-4 h-4" />
            <span>Adaptive Knowledge Profile</span>
          </div>
          <h3 className="font-display text-lg sm:text-xl font-extrabold text-slate-900">
            {summary.adaptiveLevelLabel}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500">
            Tracks real contextual understanding, recall, and independent sentence construction separately from lessons.
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close knowledge map"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 4 Key Meaningful Knowledge Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-slate-50/90 border border-slate-200/70 p-3.5 space-y-1">
          <div className="text-xs font-bold text-sky-700">Discovered</div>
          <div className="font-mono-tabular text-2xl font-extrabold text-slate-900">
            {summary.wordsDiscovered}
          </div>
          <div className="text-xs text-slate-500">
            {summary.wordsProductivelyUsed} used in sentences
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50/90 border border-slate-200/70 p-3.5 space-y-1">
          <div className="text-xs font-bold text-indigo-700">
            Context Accuracy
          </div>
          <div className="font-mono-tabular text-2xl font-extrabold text-slate-900">
            {summary.contextualUnderstandingScore}%
          </div>
          <div className="text-xs text-slate-500">Inference &amp; usage</div>
        </div>

        <div className="rounded-2xl bg-slate-50/90 border border-slate-200/70 p-3.5 space-y-1">
          <div className="text-xs font-bold text-emerald-700">
            Sentences Built
          </div>
          <div className="font-mono-tabular text-2xl font-extrabold text-slate-900">
            {summary.sentenceConstructionsCompleted +
              summary.independentSentencesCompleted}
          </div>
          <div className="text-xs text-slate-500">
            {summary.independentSentencesCompleted} original
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50/90 border border-slate-200/70 p-3.5 space-y-1">
          <div className="text-xs font-bold text-amber-700">Retention</div>
          <div className="font-mono-tabular text-2xl font-extrabold text-slate-900">
            {summary.retentionScore}%
          </div>
          <div className="text-xs text-slate-500">
            {summary.dueForRevisitCount > 0
              ? `${summary.dueForRevisitCount} ready to revisit`
              : 'Up to date'}
          </div>
        </div>
      </div>

      {/* 5-Stage Mastery Depth Bar */}
      <div className="space-y-2.5 pt-1">
        <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
          Vocabulary Depth Progression
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {funnelStages.map((stage) => {
            const pct =
              summary.wordsDiscovered === 0
                ? 0
                : Math.round((stage.count / totalDiscovered) * 100);
            return (
              <div key={stage.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>{stage.label}</span>
                  <span className="font-mono-tabular text-slate-900">
                    {stage.count}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${stage.color} transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Discovered Vocabulary Memory List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Discovered Words ({wordRecords.length})
          </span>
          {summary.needsProductionCount > 0 && (
            <span className="text-xs font-bold text-indigo-700 inline-flex items-center gap-1">
              <PenTool className="w-3.5 h-3.5" />
              {summary.needsProductionCount} ready to use in sentences
            </span>
          )}
        </div>

        {wordRecords.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs sm:text-sm text-slate-600 flex items-center gap-2.5">
            <BookOpen className="w-4 h-4 text-indigo-500 shrink-0" />
            <span>
              Complete your first contextual discovery challenge to start building your living vocabulary map.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
            {wordRecords.map((rec) => {
              const stageInfo = STAGE_META[rec.stage];
              return (
                <div
                  key={rec.wordId}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-1.5">
                      <span className="font-display text-base font-extrabold text-slate-900">
                        {rec.reading || rec.japanese}
                      </span>
                      <span className="text-xs font-mono-tabular font-bold text-indigo-700">
                        {japaneseToRomaji(rec.reading || rec.japanese)}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-700 truncate">
                      {rec.meaning}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] font-bold">
                      <span className={`px-2 py-0.5 rounded-md ${stageInfo.color}`}>
                        {stageInfo.label}
                      </span>
                      {rec.mistakeCount > 0 && rec.stage !== 'productively_used' && (
                        <span className="text-amber-700 inline-flex items-center gap-0.5">
                          <RefreshCw className="w-3 h-3" /> Revisit
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      speakTargetText({
                        text: rec.japanese,
                        languageCode: 'ja',
                        rate: 1.0,
                        forceReplay: true,
                      })
                    }
                    aria-label={`Listen to ${rec.japanese}`}
                    className="min-w-[40px] min-h-[40px] rounded-xl bg-white border border-slate-200 hover:bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Original Sentences Authored */}
      {knowledge.originalSentencesLog.length > 0 && (
        <div className="space-y-2 pt-1 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-700">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Your Original Japanese Sentences</span>
          </div>
          <div className="space-y-2">
            {knowledge.originalSentencesLog.slice(0, 3).map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-display text-sm font-extrabold text-slate-900 truncate">
                    {entry.japanese}
                  </div>
                  {containsJapanese(entry.japanese) && (
                    <div className="text-[11px] font-mono-tabular font-bold text-indigo-700 truncate">
                      {japaneseToRomaji(entry.japanese)}
                    </div>
                  )}
                  <div className="text-xs text-emerald-800 truncate">
                    {entry.feedbackSummary}
                  </div>
                </div>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
