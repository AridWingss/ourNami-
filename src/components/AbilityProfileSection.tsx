import React, { useMemo } from 'react';
import { LearnerProfile } from '../types/nami';
import {
  AdaptiveAttentionTarget,
  LearnerIntelligenceProfile,
} from '../types/learningIntelligence';
import {
  ALL_LANGUAGE_SKILL_IDS,
  computeRealLearningOutcomes,
  getAdaptiveSkillDisplayMeta,
  selectNextAdaptiveActivity,
} from '../engine/learningIntelligenceEngine';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Compass,
  Layers,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

interface AbilityProfileSectionProps {
  profile: LearnerProfile;
  intelligence: LearnerIntelligenceProfile;
  onLaunchAdaptiveTarget?: (target: AdaptiveAttentionTarget) => void;
}

export const AbilityProfileSection: React.FC<AbilityProfileSectionProps> = ({
  profile,
  intelligence,
  onLaunchAdaptiveTarget,
}) => {
  const outcomes = useMemo(
    () => computeRealLearningOutcomes(intelligence),
    [intelligence]
  );

  const topRecommendation = useMemo(
    () => selectNextAdaptiveActivity(intelligence, profile),
    [intelligence, profile]
  );

  const activePatterns = useMemo(
    () =>
      Object.values(intelligence.mistakePatterns)
        .filter(
          (p) =>
            !p.reassessmentPassed &&
            (p.stage === 'supported_diagnosis' || p.stage === 'hypothesis')
        )
        .sort((a, b) => b.occurrences - a.occurrences)
        .slice(0, 3),
    [intelligence.mistakePatterns]
  );

  const seenItemsCount = Object.values(intelligence.knowledgeMemory).filter(
    (item) => item.masteryStatus !== 'unseen'
  ).length;

  return (
    <section
      data-testid="ability-profile-section"
      aria-label="Ability Profile and Memory Insights"
      className="space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-indigo-600">
            <Brain className="w-4 h-4" />
            <span>Adaptive Learning Intelligence</span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
            Ability Profile &amp; Memory Insights
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Built from your real practice across Lessons, Sentence Formation, Practice, and Conversation. Skills only fill in as you test them.
          </p>
        </div>

        <div className="text-xs font-mono-tabular font-bold text-slate-500 shrink-0">
          {outcomes.totalMeaningfulEvents} observed{' '}
          {outcomes.totalMeaningfulEvents === 1 ? 'check' : 'checks'}
        </div>
      </div>

      {/* Real Learning Outcomes Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border-2 border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Durable Memory</span>
          </div>
          <div className="font-mono-tabular text-2xl font-extrabold text-slate-900">
            {outcomes.durableMasteryCount}
            {seenItemsCount > 0 && (
              <span className="text-sm text-slate-400">/{seenItemsCount}</span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 leading-snug">
            {seenItemsCount > 0
              ? 'Held across recall, production & time'
              : 'Builds across recall & time'}
          </p>
        </div>

        <div className="bg-white border-2 border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            <Layers className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>Own Production</span>
          </div>
          <div className="font-mono-tabular text-2xl font-extrabold text-slate-900">
            {intelligence.skills.sentence_construction.evidenceCount +
              intelligence.skills.independent_expression.evidenceCount +
              intelligence.skills.conversation.evidenceCount >
            0
              ? `${outcomes.independentProductionRate}%`
              : '—'}
          </div>
          <p className="text-[11px] text-slate-500 leading-snug">
            {intelligence.skills.sentence_construction.evidenceCount +
              intelligence.skills.independent_expression.evidenceCount +
              intelligence.skills.conversation.evidenceCount >
            0
              ? 'Built without hints'
              : 'Not tested yet'}
          </p>
        </div>

        <div className="bg-white border-2 border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span>Patterns Fixed</span>
          </div>
          <div className="font-mono-tabular text-2xl font-extrabold text-slate-900">
            {outcomes.recurringMistakesResolved}
          </div>
          <p className="text-[11px] text-slate-500 leading-snug">
            {outcomes.activeSupportedDiagnoses > 0
              ? `${outcomes.activeSupportedDiagnoses} active focus area`
              : 'Verified in fresh checks'}
          </p>
        </div>

        <div className="bg-white border-2 border-slate-200 rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            <TrendingUp className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>Context Transfer</span>
          </div>
          <div className="font-mono-tabular text-2xl font-extrabold text-slate-900">
            {outcomes.contextualTransferCount}
          </div>
          <p className="text-[11px] text-slate-500 leading-snug">
            Items used in 2+ situations
          </p>
        </div>
      </div>

      {/* Calm Next Adaptive Focus Card */}
      {topRecommendation && (
        <div
          data-testid="ability-recommended-focus"
          className="rounded-3xl bg-indigo-50/80 border-2 border-indigo-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-700">
              <Compass className="w-3.5 h-3.5" />
              <span>Recommended Next Focus</span>
            </div>
            <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
              {topRecommendation.headline}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {topRecommendation.plainReason}
            </p>
          </div>
          {onLaunchAdaptiveTarget && (
            <button
              type="button"
              data-testid="ability-launch-focus-btn"
              onClick={() => onLaunchAdaptiveTarget(topRecommendation)}
              className="btn-3d min-h-[44px] px-4 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>{topRecommendation.ctaLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* 9 Distinct Language Abilities (Observed vs Estimated — Zero Fake Fluency) */}
      <div className="bg-white border-2 border-slate-200 rounded-3xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-extrabold text-slate-900">
              9 Language Abilities
            </h3>
            <p className="text-xs text-slate-500">
              Tracked separately so recognizing words never hides where speaking or sentence building needs practice.
            </p>
          </div>
          {outcomes.recognitionProductionGapDetected && (
            <span className="text-[11px] font-extrabold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-xl">
              Recognition ahead of sentence building
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {ALL_LANGUAGE_SKILL_IDS.map((skillId) => {
            const skill = intelligence.skills[skillId];
            const meta = getAdaptiveSkillDisplayMeta(skillId);
            const hasEvidence = skill && skill.evidenceCount > 0;
            const ability = hasEvidence ? skill.estimatedAbility : 0;

            const barColor = !hasEvidence
              ? 'bg-slate-200'
              : ability >= 75
              ? 'bg-emerald-500'
              : ability >= 50
              ? 'bg-indigo-500'
              : 'bg-amber-500';

            const statusText = !hasEvidence
              ? 'Not tested yet'
              : skill.trend === 'improving'
              ? 'Improving'
              : skill.trend === 'needs_care'
              ? 'Needs practice'
              : `${skill.recentAccuracy}% recent`;

            return (
              <div
                key={skillId}
                data-testid={`skill-card-${skillId}`}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate">
                      {meta.label}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500">
                      {hasEvidence
                        ? `${skill.evidenceCount} observed · ${statusText}`
                        : statusText}
                    </div>
                  </div>
                  <span className="font-mono-tabular text-xs font-extrabold text-slate-700 shrink-0">
                    {hasEvidence ? `${ability}%` : '—'}
                  </span>
                </div>

                <div className="h-2 rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                    style={{ width: hasEvidence ? `${Math.max(8, ability)}%` : '0%' }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Calm Focus Patterns (Distinguishing Working Hypotheses from Supported Patterns) */}
        {activePatterns.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
              <span>Patterns Nami Is Watching With You</span>
            </div>
            <div className="space-y-2">
              {activePatterns.map((pat) => (
                <div
                  key={pat.id}
                  className="rounded-2xl bg-slate-50 border border-slate-200/90 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                      <span className="capitalize">
                        {pat.category.replace(/_/g, ' ')}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${
                          pat.stage === 'supported_diagnosis'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {pat.stage === 'supported_diagnosis'
                          ? `Confirmed across ${pat.occurrences} checks`
                          : 'Checking in another format'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {pat.suspectedCause}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
