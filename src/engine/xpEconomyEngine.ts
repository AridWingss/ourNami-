import {
  DIFFICULTY_MULTIPLIERS,
  LEVEL_CONFIG,
  LEVEL_RANK_BANDS,
  QUALITY_MULTIPLIERS,
  REPEAT_MULTIPLIER_LADDER,
  XP_BASE_VALUES,
} from '../config/gamificationConfig';
import {
  ExerciseDifficulty,
  LevelProgressSnapshot,
  LevelUpEvent,
  PerformanceQuality,
  XpActivityType,
  XpCalculationInput,
  XpTransaction,
} from '../types/gamification';

/**
 * Exact XP required to advance from level L to level L+1:
 *   nextLevelXp(L) = 100 + 25 * (L - 1)
 * L1->L2 = 100, L2->L3 = 125, L3->L4 = 150, ...
 */
export function getXpRequiredForNextLevel(level: number): number {
  const clamped = Math.max(
    LEVEL_CONFIG.minLevel,
    Math.min(LEVEL_CONFIG.maxLevel, Math.floor(level))
  );
  if (clamped >= LEVEL_CONFIG.maxLevel) return 0;
  return (
    LEVEL_CONFIG.baseXpForLevel2 +
    LEVEL_CONFIG.incrementPerLevel * (clamped - 1)
  );
}

/**
 * Exact cumulative XP threshold to REACH level N (1 <= N <= 100):
 *   cumulativeXp(N) = sum_{L=1}^{N-1} (100 + 25*(L-1))
 *                   = 100*(N-1) + 25*(N-1)*(N-2)/2
 * Checkpoints:
 *   L1=0, L2=100, L3=225, L5=550, L10=2025? Wait:
 *   Let's verify:
 *     L1: 0
 *     L2: 100
 *     L3: 100 + 125 = 225
 *     L4: 225 + 150 = 375
 *     L5: 375 + 175 = 550
 *     L10: 100*9 + 25*9*8/2 = 900 + 900 = 1800
 *     L100: 100*99 + 25*99*98/2 = 9900 + 121275 = 131175
 */
export function getCumulativeXpForLevel(level: number): number {
  const n = Math.max(
    LEVEL_CONFIG.minLevel,
    Math.min(LEVEL_CONFIG.maxLevel, Math.floor(level))
  );
  if (n <= 1) return 0;
  return (
    LEVEL_CONFIG.baseXpForLevel2 * (n - 1) +
    (LEVEL_CONFIG.incrementPerLevel * (n - 1) * (n - 2)) / 2
  );
}

export function getRankTitleForLevel(level: number): {
  title: string;
  japanese: string;
  romaji: string;
} {
  const clamped = Math.max(
    LEVEL_CONFIG.minLevel,
    Math.min(LEVEL_CONFIG.maxLevel, Math.floor(level))
  );
  const band =
    LEVEL_RANK_BANDS.find(
      (b) => clamped >= b.minLevel && clamped <= b.maxLevel
    ) || LEVEL_RANK_BANDS[0];
  return {
    title: band.title,
    japanese: band.japanese,
    romaji: band.romaji,
  };
}

/**
 * Resolves exact 1..100 learner level progress from cumulative XP.
 * Handles multi-level jumps cleanly and never decreases on mistakes.
 */
export function calculateLevelProgress(totalXpRaw: number): LevelProgressSnapshot {
  const totalXp = Math.max(0, Math.floor(Number.isFinite(totalXpRaw) ? totalXpRaw : 0));

  let level = 1;
  while (
    level < LEVEL_CONFIG.maxLevel &&
    totalXp >= getCumulativeXpForLevel(level + 1)
  ) {
    level += 1;
  }

  const isMaxLevel = level >= LEVEL_CONFIG.maxLevel;
  const currentLevelFloorXp = getCumulativeXpForLevel(level);
  const nextLevelThresholdXp = isMaxLevel
    ? currentLevelFloorXp
    : getCumulativeXpForLevel(level + 1);
  const xpNeededForNextLevel = isMaxLevel
    ? 0
    : nextLevelThresholdXp - currentLevelFloorXp;
  const xpIntoCurrentLevel = Math.max(0, totalXp - currentLevelFloorXp);
  const xpRemainingToNextLevel = isMaxLevel
    ? 0
    : Math.max(0, nextLevelThresholdXp - totalXp);
  const progressPercent = isMaxLevel
    ? 100
    : Math.min(
        100,
        Math.max(
          0,
          Math.round((xpIntoCurrentLevel / Math.max(1, xpNeededForNextLevel)) * 100)
        )
      );

  const rank = getRankTitleForLevel(level);

  return {
    level,
    maxLevel: LEVEL_CONFIG.maxLevel,
    rankTitle: rank.title,
    totalXp,
    currentLevelFloorXp,
    nextLevelThresholdXp,
    xpIntoCurrentLevel,
    xpNeededForNextLevel,
    xpRemainingToNextLevel,
    progressPercent,
    isMaxLevel,
  };
}

export function detectLevelUp(
  previousTotalXp: number,
  nextTotalXp: number,
  occurredAtIso: string = new Date().toISOString()
): LevelUpEvent | null {
  const prev = calculateLevelProgress(previousTotalXp);
  const next = calculateLevelProgress(nextTotalXp);
  if (next.level <= prev.level) return null;
  return {
    previousLevel: prev.level,
    newLevel: next.level,
    levelsGained: next.level - prev.level,
    rankTitle: next.rankTitle,
    totalXp: next.totalXp,
    occurredAtIso,
  };
}

/**
 * Returns the anti-farming repeat multiplier for an exercise based on prior completions.
 * 0 prior -> 1.0, 1 prior -> 0.5, 2 prior -> 0.25, 3+ prior -> 0.1
 */
export function getRepeatMultiplier(priorCompletions: number): number {
  const safePrior = Math.max(0, Math.floor(priorCompletions));
  const idx = Math.min(safePrior, REPEAT_MULTIPLIER_LADDER.length - 1);
  return REPEAT_MULTIPLIER_LADDER[idx];
}

/**
 * Computes activity XP using the exact formula:
 *   Final XP = round(Base XP × Quality Multiplier × Difficulty Multiplier × Repeat Multiplier)
 * Guarantees non-negative whole XP and 0 for incomplete attempts.
 */
export function calculateActivityXp(params: {
  activityType: XpActivityType;
  quality: PerformanceQuality;
  difficulty: ExerciseDifficulty;
  priorCompletions?: number;
}): {
  baseXp: number;
  qualityMultiplier: number;
  difficultyMultiplier: number;
  repeatMultiplier: number;
  finalXp: number;
} {
  const baseXp = XP_BASE_VALUES[params.activityType] ?? 0;
  const qualityMultiplier = QUALITY_MULTIPLIERS[params.quality] ?? 0;
  const difficultyMultiplier = DIFFICULTY_MULTIPLIERS[params.difficulty] ?? 1.0;

  // Daily goal bonuses are one-time per day (controlled by dailyGoalBonusAwarded) and never repeat-penalized
  const repeatMultiplier =
    params.activityType === 'daily_goal_bonus'
      ? 1.0
      : getRepeatMultiplier(params.priorCompletions ?? 0);

  if (qualityMultiplier <= 0 || baseXp <= 0) {
    return {
      baseXp,
      qualityMultiplier,
      difficultyMultiplier,
      repeatMultiplier,
      finalXp: 0,
    };
  }

  const raw = baseXp * qualityMultiplier * difficultyMultiplier * repeatMultiplier;
  const finalXp = Math.max(0, Math.round(raw));

  return {
    baseXp,
    qualityMultiplier,
    difficultyMultiplier,
    repeatMultiplier,
    finalXp,
  };
}

/**
 * Applies an idempotent XP transaction against a learner's XP ledger & repeat log.
 * Duplicate idempotencyKeys return duplicate=true with zero balance change.
 */
export function applyXpTransaction(params: {
  currentTotalXp: number;
  exerciseRepeatLog: Record<string, { count: number; lastDateKey: string }>;
  processedIdempotencyKeys: string[];
  existingTransactions: XpTransaction[];
  input: XpCalculationInput;
  localDateKey: string;
}): {
  duplicate: boolean;
  transaction: XpTransaction | null;
  nextTotalXp: number;
  nextExerciseRepeatLog: Record<string, { count: number; lastDateKey: string }>;
  nextProcessedIdempotencyKeys: string[];
  nextTransactions: XpTransaction[];
  levelUp: LevelUpEvent | null;
} {
  const idempotencyKey = params.input.idempotencyKey.trim();
  if (!idempotencyKey) {
    throw new Error('XP transaction requires a non-empty idempotencyKey.');
  }

  if (params.processedIdempotencyKeys.includes(idempotencyKey)) {
    return {
      duplicate: true,
      transaction:
        params.existingTransactions.find(
          (tx) => tx.idempotencyKey === idempotencyKey
        ) || null,
      nextTotalXp: params.currentTotalXp,
      nextExerciseRepeatLog: params.exerciseRepeatLog,
      nextProcessedIdempotencyKeys: params.processedIdempotencyKeys,
      nextTransactions: params.existingTransactions,
      levelUp: null,
    };
  }

  const exerciseKey = params.input.exerciseKey.trim() || params.input.activityType;
  const priorRecord = params.exerciseRepeatLog[exerciseKey];
  const priorCount = priorRecord ? priorRecord.count : 0;

  const calc = calculateActivityXp({
    activityType: params.input.activityType,
    quality: params.input.quality,
    difficulty: params.input.difficulty,
    priorCompletions: priorCount,
  });

  const occurredAtIso = params.input.occurredAtIso || new Date().toISOString();
  const isQualifying =
    params.input.isQualifyingLearningActivity ??
    (params.input.activityType !== 'daily_goal_bonus' &&
      params.input.quality !== 'incomplete');

  const tx: XpTransaction = {
    id: `xp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    idempotencyKey,
    activityType: params.input.activityType,
    exerciseKey,
    sourceRef: params.input.sourceRef,
    baseXp: calc.baseXp,
    quality: params.input.quality,
    qualityMultiplier: calc.qualityMultiplier,
    difficulty: params.input.difficulty,
    difficultyMultiplier: calc.difficultyMultiplier,
    repeatCountPrior: priorCount,
    repeatMultiplier: calc.repeatMultiplier,
    finalXp: calc.finalXp,
    isQualifyingLearningActivity: isQualifying,
    occurredAtIso,
    localDateKey: params.localDateKey,
  };

  // Never subtract XP
  const nextTotalXp = Math.max(0, params.currentTotalXp + calc.finalXp);
  const nextRepeatLog = { ...params.exerciseRepeatLog };
  if (params.input.activityType !== 'daily_goal_bonus' && params.input.quality !== 'incomplete') {
    nextRepeatLog[exerciseKey] = {
      count: priorCount + 1,
      lastDateKey: params.localDateKey,
    };
  }

  // Keep bounded audit buffers (last 200 idempotency keys & 120 transactions)
  const nextProcessedKeys = [...params.processedIdempotencyKeys, idempotencyKey].slice(-200);
  const nextTransactions = [tx, ...params.existingTransactions].slice(0, 120);
  const levelUp = detectLevelUp(params.currentTotalXp, nextTotalXp, occurredAtIso);

  return {
    duplicate: false,
    transaction: tx,
    nextTotalXp,
    nextExerciseRepeatLog: nextRepeatLog,
    nextProcessedIdempotencyKeys: nextProcessedKeys,
    nextTransactions,
    levelUp,
  };
}
