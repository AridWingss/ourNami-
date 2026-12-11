import {
  MASTERY_SKILL_DEFINITIONS,
  MASTERY_THRESHOLDS,
  SRS_INTERVAL_LADDER_DAYS,
} from '../config/gamificationConfig';
import {
  EightSkillMasteryState,
  MasteryBand,
  MasteryEvidenceRecord,
  MasterySkillId,
  RevisionScheduleItem,
  SkillComponentBreakdown,
  SkillMasterySummary,
} from '../types/gamification';

export const ALL_MASTERY_SKILL_IDS: MasterySkillId[] = [
  'vocabulary',
  'grammar',
  'listening',
  'reading',
  'sentence_formation',
  'speaking',
  'writing',
  'conversation',
];

export function classifyMasteryBand(
  score: number | null,
  hasEnoughEvidence: boolean
): { band: MasteryBand; label: string } {
  if (!hasEnoughEvidence || score === null) {
    return { band: 'insufficient_evidence', label: 'Not enough evidence' };
  }
  if (score >= MASTERY_THRESHOLDS.masteredMin) {
    return { band: 'mastered', label: 'Mastered' };
  }
  if (score > MASTERY_THRESHOLDS.practicingMax) {
    return { band: 'strong', label: 'Strong' };
  }
  if (score > MASTERY_THRESHOLDS.developingMax) {
    return { band: 'practicing', label: 'Practicing' };
  }
  if (score > MASTERY_THRESHOLDS.introducedMax) {
    return { band: 'developing', label: 'Developing' };
  }
  return { band: 'introduced', label: 'Introduced' };
}

/**
 * Evaluates a single skill's independent mastery score using its exact Part 4 weighted formula.
 * Strictly separates assisted vs independent performance and returns null + "Not enough evidence"
 * until minimum evidence requirements are met.
 */
export function evaluateSkillMastery(
  skillId: MasterySkillId,
  evidenceLog: MasteryEvidenceRecord[]
): SkillMasterySummary {
  const def = MASTERY_SKILL_DEFINITIONS[skillId];
  const skillRecords = evidenceLog.filter((r) => r.skillId === skillId);
  const totalEvidenceCount = skillRecords.length;
  const independentRecords = skillRecords.filter((r) => !r.assisted);
  const assistedRecords = skillRecords.filter((r) => r.assisted);
  const hasEnoughEvidence = totalEvidenceCount >= def.minEvidenceRequired;

  // Recency-weighted & independence-weighted average per formula component
  const components: SkillComponentBreakdown[] = def.components.map((comp) => {
    const compRecords = skillRecords
      .filter((r) => r.componentKey === comp.key)
      .slice(-15); // Keep recent 15 observations responsive

    if (compRecords.length === 0) {
      return {
        key: comp.key,
        label: comp.label,
        weight: comp.weight,
        score: 0,
        evidenceCount: 0,
        independentCount: 0,
      };
    }

    let weightedSum = 0;
    let totalWeight = 0;
    compRecords.forEach((rec, idx) => {
      // Slightly favor recent attempts (1.0 .. 1.45) and independent attempts over assisted
      const recencyFactor = 1 + (idx / Math.max(1, compRecords.length)) * 0.45;
      const independenceFactor = rec.assisted
        ? MASTERY_THRESHOLDS.assistedWeightFactor
        : MASTERY_THRESHOLDS.independentWeightFactor;
      const w = recencyFactor * independenceFactor;
      // Assisted attempts cap component contribution at 82 so 90+ Mastery requires independent proof
      const effectiveScore = rec.assisted
        ? Math.min(82, Math.max(0, Math.min(100, rec.score)))
        : Math.max(0, Math.min(100, rec.score));
      weightedSum += effectiveScore * w;
      totalWeight += w;
    });

    return {
      key: comp.key,
      label: comp.label,
      weight: comp.weight,
      score: Math.round(weightedSum / Math.max(0.001, totalWeight)),
      evidenceCount: compRecords.length,
      independentCount: compRecords.filter((r) => !r.assisted).length,
    };
  });

  // Exact weighted formula calculation:
  // If all formula components have observations, compute exact dot product sum(weight * score).
  // If only a subset of components have observations so far (yet totalEvidenceCount >= minEvidenceRequired),
  // compute exact weighted score over observed components while applying a coverage confidence cap
  // so partial evidence can never falsely claim "Mastered (90+)".
  let computedScore: number | null = null;
  if (hasEnoughEvidence) {
    const observedComponents = components.filter((c) => c.evidenceCount > 0);
    const observedWeightSum = observedComponents.reduce(
      (sum, c) => sum + c.weight,
      0
    );

    if (observedWeightSum >= 0.999) {
      // Exact full formula sum(w_i * s_i)
      const exactSum = components.reduce(
        (sum, c) => sum + c.weight * c.score,
        0
      );
      computedScore = Math.round(Math.max(0, Math.min(100, exactSum)));
    } else if (observedWeightSum > 0) {
      const normalizedPartial =
        observedComponents.reduce((sum, c) => sum + c.weight * c.score, 0) /
        observedWeightSum;
      // Coverage discipline: missing components limit max score proportionally so user cannot be "Mastered" on 1 component alone
      const maxAllowedForCoverage = Math.round(58 + observedWeightSum * 42);
      computedScore = Math.round(
        Math.max(0, Math.min(maxAllowedForCoverage, normalizedPartial))
      );
    }

    // Independence gate: if zero independent attempts exist, cannot exceed Developing (59)
    if (computedScore !== null && independentRecords.length === 0) {
      computedScore = Math.min(59, computedScore);
    }
  }

  // Confidence score (0..100) reflects sample size + component coverage + independent ratio
  const observedComponentsCount = components.filter(
    (c) => c.evidenceCount > 0
  ).length;
  const sampleFactor = Math.min(1, totalEvidenceCount / 12);
  const coverageFactor = observedComponentsCount / Math.max(1, components.length);
  const independenceRatio =
    totalEvidenceCount > 0
      ? independentRecords.length / totalEvidenceCount
      : 0;
  const confidencePercent =
    totalEvidenceCount === 0
      ? 0
      : Math.round(
          Math.min(
            100,
            (sampleFactor * 0.45 +
              coverageFactor * 0.35 +
              independenceRatio * 0.2) *
              100
          )
        );

  const { band, label: bandLabel } = classifyMasteryBand(
    computedScore,
    hasEnoughEvidence
  );

  const lastUpdatedIso =
    skillRecords.length > 0
      ? skillRecords[skillRecords.length - 1].occurredAtIso
      : null;

  return {
    skillId,
    label: def.label,
    japaneseLabel: def.japaneseLabel,
    romajiLabel: def.romajiLabel,
    score: computedScore,
    band,
    bandLabel,
    hasEnoughEvidence,
    totalEvidenceCount,
    minEvidenceRequired: def.minEvidenceRequired,
    independentEvidenceCount: independentRecords.length,
    assistedEvidenceCount: assistedRecords.length,
    confidencePercent,
    components,
    lastUpdatedIso,
  };
}

export function evaluateAllSkillsMastery(
  evidenceLog: MasteryEvidenceRecord[]
): EightSkillMasteryState {
  const summaries = {} as Record<MasterySkillId, SkillMasterySummary>;
  let sumScores = 0;
  let countWithEvidence = 0;

  for (const skillId of ALL_MASTERY_SKILL_IDS) {
    const summary = evaluateSkillMastery(skillId, evidenceLog);
    summaries[skillId] = summary;
    if (summary.hasEnoughEvidence && summary.score !== null) {
      sumScores += summary.score;
      countWithEvidence += 1;
    }
  }

  return {
    evidenceLog: evidenceLog.slice(-400),
    summaries,
    overallDemonstratedScore:
      countWithEvidence > 0 ? Math.round(sumScores / countWithEvidence) : null,
    skillsWithEvidenceCount: countWithEvidence,
  };
}

export function createInitialMasteryState(): EightSkillMasteryState {
  return evaluateAllSkillsMastery([]);
}

export function recordMasteryEvidence(
  current: EightSkillMasteryState,
  records: Omit<MasteryEvidenceRecord, 'id'>[]
): EightSkillMasteryState {
  if (records.length === 0) return current;
  const stamped: MasteryEvidenceRecord[] = records.map((r, i) => ({
    ...r,
    id: `me_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
    score: Math.max(0, Math.min(100, Math.round(r.score))),
  }));
  return evaluateAllSkillsMastery([...current.evidenceLog, ...stamped].slice(-400));
}

/* ==================== SPACED REPETITION REVISION SCHEDULER ==================== */

const DAY_MS = 24 * 60 * 60 * 1000;

export function updateRevisionScheduleItem(params: {
  existing?: RevisionScheduleItem;
  itemId: string;
  label: string;
  japanese: string;
  romaji: string;
  english: string;
  itemType: RevisionScheduleItem['itemType'];
  success: boolean;
  assisted?: boolean;
  nowIso?: string;
}): RevisionScheduleItem {
  const nowIso = params.nowIso || new Date().toISOString();
  const nowMs = Date.parse(nowIso) || Date.now();
  const prev = params.existing;

  if (!prev) {
    // First exposure: immediate / 1-day review if successful, 0-day (same day) if missed
    const initialIdx = params.success && !params.assisted ? 1 : 0;
    const intervalDays = SRS_INTERVAL_LADDER_DAYS[initialIdx];
    return {
      itemId: params.itemId,
      label: params.label,
      japanese: params.japanese,
      romaji: params.romaji,
      english: params.english,
      itemType: params.itemType,
      firstExposedAtIso: nowIso,
      lastReviewedAtIso: nowIso,
      nextDueAtIso: new Date(nowMs + intervalDays * DAY_MS).toISOString(),
      intervalIndex: initialIdx,
      intervalDays,
      successCount: params.success ? 1 : 0,
      errorCount: params.success ? 0 : 1,
      consecutiveSuccesses: params.success ? 1 : 0,
      recallConfidence: params.success ? (params.assisted ? 45 : 62) : 22,
      lastRecallDelayed: false,
    };
  }

  const prevMs = Date.parse(prev.lastReviewedAtIso) || nowMs;
  const elapsedHours = Math.max(0, (nowMs - prevMs) / (60 * 60 * 1000));
  const isDelayedRecall = elapsedHours >= 20; // >= ~1 day elapsed

  let nextIdx = prev.intervalIndex;
  let nextConfidence = prev.recallConfidence;

  if (params.success) {
    if (params.assisted) {
      // Assisted recall keeps interval steady or advances conservatively by 1 only from 0
      nextIdx = prev.intervalIndex === 0 ? 1 : prev.intervalIndex;
      nextConfidence = Math.min(82, prev.recallConfidence + 6);
    } else if (isDelayedRecall) {
      // Strong delayed independent recall extends interval confidently
      nextIdx = Math.min(SRS_INTERVAL_LADDER_DAYS.length - 1, prev.intervalIndex + 1);
      nextConfidence = Math.min(100, prev.recallConfidence + 14);
    } else {
      // Same-day independent reinforcement nudges up from 0->1 or stabilizes
      nextIdx =
        prev.intervalIndex < 2
          ? Math.min(SRS_INTERVAL_LADDER_DAYS.length - 1, prev.intervalIndex + 1)
          : prev.intervalIndex;
      nextConfidence = Math.min(92, prev.recallConfidence + 8);
    }
  } else {
    // Missed recall dynamically shortens interval immediately
    nextIdx = Math.max(0, prev.intervalIndex >= 3 ? 1 : 0);
    nextConfidence = Math.max(10, prev.recallConfidence - 24);
  }

  const intervalDays = SRS_INTERVAL_LADDER_DAYS[nextIdx];
  return {
    ...prev,
    label: params.label || prev.label,
    japanese: params.japanese || prev.japanese,
    romaji: params.romaji || prev.romaji,
    english: params.english || prev.english,
    lastReviewedAtIso: nowIso,
    nextDueAtIso: new Date(nowMs + intervalDays * DAY_MS).toISOString(),
    intervalIndex: nextIdx,
    intervalDays,
    successCount: prev.successCount + (params.success ? 1 : 0),
    errorCount: prev.errorCount + (params.success ? 0 : 1),
    consecutiveSuccesses: params.success ? prev.consecutiveSuccesses + 1 : 0,
    recallConfidence: Math.round(nextConfidence),
    lastRecallDelayed: isDelayedRecall,
  };
}

/**
 * Returns items due for revision sorted by urgency (overdue + lowest confidence first).
 */
export function getDueRevisionItems(
  items: Record<string, RevisionScheduleItem>,
  nowIso: string = new Date().toISOString()
): RevisionScheduleItem[] {
  const nowMs = Date.parse(nowIso) || Date.now();
  return Object.values(items)
    .filter((item) => (Date.parse(item.nextDueAtIso) || 0) <= nowMs)
    .sort((a, b) => {
      if (a.recallConfidence !== b.recallConfidence) {
        return a.recallConfidence - b.recallConfidence;
      }
      return (Date.parse(a.nextDueAtIso) || 0) - (Date.parse(b.nextDueAtIso) || 0);
    });
}
