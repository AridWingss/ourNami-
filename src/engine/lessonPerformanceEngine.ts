import { PlayableStep } from '../data/languageCatalog';
import { getLearnerLevelInfo } from './learningEngine';

export interface LessonPerformanceLedger {
  startingTotalXp: number;
  stepXpEarned: number;
  gradedStepIds: string[];
  firstTryCorrectIds: string[];
  missedStepIds: string[];
  repairedStepIds: string[];
  maxCombo: number;
  currentCombo: number;
}

export interface CompletedUnitPerformance {
  stepXpEarned: number;
  comboBonusXp: number;
  accuracyBonusXp: number;
  unitClearBonusXp: number;
  completionBonusXp: number;
  totalUnitXpEarned: number;
  startingTotalXp: number;
  endingTotalXp: number;
  gradedTotal: number;
  firstTryCorrectCount: number;
  mistakesCount: number;
  repairedCount: number;
  accuracyPercent: number;
  maxCombo: number;
  previousLevel: number;
  newLevel: number;
  leveledUp: boolean;
  levelTitle: string;
  currentLevelXp: number;
  nextLevelXp: number;
  levelProgressPercent: number;
}

/**
 * Strips any `-retry` suffix so a Mistake Repair step maps back to its original challenge step.
 */
export function normalizeBaseStepId(stepId: string): string {
  return stepId.replace(/-retry$/, '');
}

/**
 * Returns true for steps that actually test the learner (accuracy-graded),
 * excluding pure discovery `new_word` cards (which cannot be missed).
 */
export function isGradedLessonStep(step: Pick<PlayableStep, 'type' | 'options'>): boolean {
  if (step.type === 'new_word') {
    return Boolean(step.options && step.options.length > 0);
  }
  return true;
}

export function createLessonPerformanceLedger(
  startingTotalXp: number
): LessonPerformanceLedger {
  return {
    startingTotalXp: Math.max(0, Math.round(startingTotalXp)),
    stepXpEarned: 0,
    gradedStepIds: [],
    firstTryCorrectIds: [],
    missedStepIds: [],
    repairedStepIds: [],
    maxCombo: 0,
    currentCombo: 0,
  };
}

/**
 * Records XP earned from a non-graded discovery card (`new_word`) without inflating accuracy.
 */
export function recordDiscoveryCardXp(
  ledger: LessonPerformanceLedger,
  earnedXp: number
): LessonPerformanceLedger {
  return {
    ...ledger,
    stepXpEarned: ledger.stepXpEarned + Math.max(0, earnedXp),
  };
}

/**
 * Records a mistake on a graded step (wrong MCQ, wrong sentence order, wrong match pair, etc.).
 * Ensures the step can no longer count as first-try correct, while resetting combo streak.
 */
export function recordGradedStepMistake(
  ledger: LessonPerformanceLedger,
  stepId: string
): LessonPerformanceLedger {
  const baseId = normalizeBaseStepId(stepId);
  const gradedStepIds = ledger.gradedStepIds.includes(baseId)
    ? ledger.gradedStepIds
    : [...ledger.gradedStepIds, baseId];
  const missedStepIds = ledger.missedStepIds.includes(baseId)
    ? ledger.missedStepIds
    : [...ledger.missedStepIds, baseId];

  return {
    ...ledger,
    gradedStepIds,
    missedStepIds,
    currentCombo: 0,
  };
}

/**
 * Records a successful completion of a graded step (`recall_pick`, `listen`, `match_pairs`, `word_tiles`, `speak_mic`).
 * Awards first-try credit ONLY if the step was never missed, and tracks Mistake Repair when a missed step is solved!
 */
export function recordGradedStepSuccess(
  ledger: LessonPerformanceLedger,
  params: {
    stepId: string;
    earnedXp: number;
    countsForCombo?: boolean;
  }
): LessonPerformanceLedger {
  const { stepId, earnedXp, countsForCombo = true } = params;
  const baseId = normalizeBaseStepId(stepId);
  const wasMissed = ledger.missedStepIds.includes(baseId);

  const gradedStepIds = ledger.gradedStepIds.includes(baseId)
    ? ledger.gradedStepIds
    : [...ledger.gradedStepIds, baseId];

  const firstTryCorrectIds =
    !wasMissed && !ledger.firstTryCorrectIds.includes(baseId)
      ? [...ledger.firstTryCorrectIds, baseId]
      : ledger.firstTryCorrectIds;

  const repairedStepIds =
    wasMissed && !ledger.repairedStepIds.includes(baseId)
      ? [...ledger.repairedStepIds, baseId]
      : ledger.repairedStepIds;

  const nextCombo = countsForCombo ? ledger.currentCombo + 1 : ledger.currentCombo;
  const nextMaxCombo = Math.max(ledger.maxCombo, nextCombo);

  return {
    ...ledger,
    stepXpEarned: ledger.stepXpEarned + Math.max(0, earnedXp),
    gradedStepIds,
    firstTryCorrectIds,
    repairedStepIds,
    currentCombo: nextCombo,
    maxCombo: nextMaxCombo,
  };
}

/**
 * Computes the exact, reconciled unit completion performance snapshot.
 * Guarantees:
 *   - accuracyPercent === Math.round((firstTryCorrectCount / gradedTotal) * 100)
 *   - totalUnitXpEarned === stepXpEarned + completionBonusXp
 *   - endingTotalXp === startingTotalXp + totalUnitXpEarned (zero double counting!)
 *   - newLevel & levelProgressPercent computed directly from endingTotalXp
 */
export function finalizeUnitPerformance(params: {
  ledger: LessonPerformanceLedger;
  unitClearBonusXp?: number;
}): CompletedUnitPerformance {
  const { ledger, unitClearBonusXp = 20 } = params;

  const gradedTotal = ledger.gradedStepIds.length;
  const firstTryCorrectCount = ledger.firstTryCorrectIds.length;
  const mistakesCount = ledger.missedStepIds.length;
  const repairedCount = ledger.repairedStepIds.length;

  const accuracyPercent =
    gradedTotal > 0
      ? Math.min(100, Math.round((firstTryCorrectCount / gradedTotal) * 100))
      : 100;

  const comboBonusXp = Math.min(25, ledger.maxCombo * 3);
  const accuracyBonusXp =
    accuracyPercent === 100 ? 20 : accuracyPercent >= 80 ? 10 : 0;
  const cleanUnitClearBonus = Math.max(0, Math.round(unitClearBonusXp));

  const completionBonusXp = comboBonusXp + accuracyBonusXp + cleanUnitClearBonus;
  const totalUnitXpEarned = ledger.stepXpEarned + completionBonusXp;

  const startingTotalXp = ledger.startingTotalXp;
  const endingTotalXp = startingTotalXp + totalUnitXpEarned;

  const prevLevelInfo = getLearnerLevelInfo(startingTotalXp);
  const nextLevelInfo = getLearnerLevelInfo(endingTotalXp);

  return {
    stepXpEarned: ledger.stepXpEarned,
    comboBonusXp,
    accuracyBonusXp,
    unitClearBonusXp: cleanUnitClearBonus,
    completionBonusXp,
    totalUnitXpEarned,
    startingTotalXp,
    endingTotalXp,
    gradedTotal,
    firstTryCorrectCount,
    mistakesCount,
    repairedCount,
    accuracyPercent,
    maxCombo: ledger.maxCombo,
    previousLevel: prevLevelInfo.level,
    newLevel: nextLevelInfo.level,
    leveledUp: nextLevelInfo.level > prevLevelInfo.level,
    levelTitle: nextLevelInfo.title,
    currentLevelXp: nextLevelInfo.currentLevelXp,
    nextLevelXp: nextLevelInfo.nextLevelXp,
    levelProgressPercent: nextLevelInfo.progressPercent,
  };
}
