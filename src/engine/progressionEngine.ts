import {
  ACHIEVEMENT_CATALOG,
  COIN_EARN_RULES,
  COSMETIC_CATALOG,
  DAILY_GOAL_PRESETS,
  STREAK_CONFIG,
  WEEKLY_GOAL_PRESETS,
} from '../config/gamificationConfig';
import {
  AchievementProgressRecord,
  AdaptiveGoalRecommendation,
  CoinTransaction,
  CoinWalletState,
  DailyActivityRecord,
  DailyGoalTier,
  GoalState,
  LeaderboardEntry,
  LeaderboardViewMode,
  LearnerGamificationState,
  QuestRecord,
  StreakState,
  WeeklyGoalTier,
  XpTransaction,
} from '../types/gamification';
import { calculateLevelProgress } from './xpEconomyEngine';

/* ==================== TIMEZONE & DST-SAFE CALENDAR HELPERS ==================== */

export function resolveSafeTimezone(tz?: string): string {
  const candidate = (tz || '').trim();
  if (candidate) {
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: candidate }).format(new Date());
      return candidate;
    } catch {
      // fall through
    }
  }
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected) return detected;
  } catch {
    // ignore
  }
  return STREAK_CONFIG.defaultTimezone;
}

/**
 * Formats an instant as YYYY-MM-DD strictly in the learner's configured IANA timezone.
 */
export function getLocalDateKey(
  dateInput: Date | string | number = new Date(),
  timezone: string = STREAK_CONFIG.defaultTimezone
): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const safeTz = resolveSafeTimezone(timezone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

export function getLocalMonthKey(dateKey: string): string {
  return dateKey.slice(0, 7); // YYYY-MM
}

/**
 * Computes exact whole calendar-day difference between two YYYY-MM-DD local dates.
 * Uses UTC noon arithmetic so 23-hour spring-forward and 25-hour fall-back DST shifts
 * NEVER introduce off-by-one errors.
 */
export function getCalendarDayDiff(fromDateKey: string, toDateKey: string): number {
  const [fy, fm, fd] = fromDateKey.split('-').map(Number);
  const [ty, tm, td] = toDateKey.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  const fromUtcNoon = Date.UTC(fy, fm - 1, fd, 12, 0, 0);
  const toUtcNoon = Date.UTC(ty, tm - 1, td, 12, 0, 0);
  return Math.round((toUtcNoon - fromUtcNoon) / (24 * 60 * 60 * 1000));
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * ISO Week Key (Monday-based consistent weekly boundary): YYYY-Www
 */
export function getIsoWeekKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const dayNum = dt.getUTCDay() || 7; // Mon=1..Sun=7
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1, 12, 0, 0));
  const weekNo = Math.ceil(
    ((dt.getTime() - yearStart.getTime()) / (24 * 60 * 60 * 1000) + 1) / 7
  );
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Returns the 7 dateKeys (Mon..Sun) belonging to the same ISO week as `dateKey`.
 */
export function getWeekDateKeys(dateKey: string): string[] {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const dayNum = dt.getUTCDay() || 7; // Mon=1..Sun=7
  const monday = shiftDateKey(dateKey, -(dayNum - 1));
  return Array.from({ length: 7 }, (_, i) => shiftDateKey(monday, i));
}

/* ==================== STREAK ENGINE ==================== */

export function syncStreakStatus(
  streak: StreakState,
  todayDateKey: string
): StreakState {
  if (!streak.lastQualifyingDateKey) {
    return streak;
  }
  const diff = getCalendarDayDiff(streak.lastQualifyingDateKey, todayDateKey);
  if (diff <= 1) {
    return streak;
  }
  // If gap is exactly 2 days and a freeze was already applied for yesterday, keep streak alive
  const yesterdayKey = shiftDateKey(todayDateKey, -1);
  if (diff === 2 && streak.frozenDateKeys.includes(yesterdayKey)) {
    return streak;
  }
  // If gap is 2 days and learner has a free streak freeze, keep streak eligible until they practice or break
  if (diff === 2 && streak.freezesAvailable > 0) {
    return streak;
  }
  // Otherwise streak has reset to 0 (longestStreakDays is preserved!)
  if (streak.currentStreakDays === 0) return streak;
  return {
    ...streak,
    currentStreakDays: 0,
  };
}

/**
 * Records a qualifying learning activity on `localDateKey`.
 * Passive views or reward claims MUST NOT call this function.
 */
export function recordQualifyingStreakActivity(
  streak: StreakState,
  localDateKey: string
): {
  nextStreak: StreakState;
  usedFreezeForDate: string | null;
  newMilestones: number[];
  earnedFreeFreeze: boolean;
} {
  // Duplicate-day protection: never double-count the same calendar date
  if (streak.lastQualifyingDateKey === localDateKey) {
    return {
      nextStreak: streak,
      usedFreezeForDate: null,
      newMilestones: [],
      earnedFreeFreeze: false,
    };
  }

  let nextCurrent = 1;
  let freezesAvailable = streak.freezesAvailable;
  const frozenDateKeys = [...streak.frozenDateKeys];
  let usedFreezeForDate: string | null = null;

  if (streak.lastQualifyingDateKey) {
    const diff = getCalendarDayDiff(streak.lastQualifyingDateKey, localDateKey);
    if (diff < 0) {
      // Out-of-order historical timestamp older than latest qualifying day: do not corrupt streak
      return {
        nextStreak: streak,
        usedFreezeForDate: null,
        newMilestones: [],
        earnedFreeFreeze: false,
      };
    } else if (diff === 1) {
      nextCurrent = Math.max(1, streak.currentStreakDays) + 1;
    } else if (diff === 2 && freezesAvailable > 0) {
      // Optional non-monetized freeze bridges 1 missed day cleanly
      const missedDay = shiftDateKey(localDateKey, -1);
      freezesAvailable -= 1;
      if (!frozenDateKeys.includes(missedDay)) {
        frozenDateKeys.push(missedDay);
      }
      usedFreezeForDate = missedDay;
      nextCurrent = Math.max(1, streak.currentStreakDays) + 1;
    } else {
      // Missed 2+ days (or no freeze available) -> fresh streak starts at 1
      nextCurrent = 1;
    }
  }

  // Earn 1 free streak freeze every 7-day consistency cycle up to maxFreezes
  let earnedFreeFreeze = false;
  if (
    nextCurrent > 0 &&
    nextCurrent % STREAK_CONFIG.freezeEarnIntervalDays === 0 &&
    freezesAvailable < streak.maxFreezes
  ) {
    freezesAvailable += 1;
    earnedFreeFreeze = true;
  }

  const newMilestones = STREAK_CONFIG.milestones.filter(
    (m) => nextCurrent >= m && !streak.unlockedMilestones.includes(m)
  );
  const unlockedMilestones = Array.from(
    new Set([...streak.unlockedMilestones, ...newMilestones])
  ).sort((a, b) => a - b);

  return {
    nextStreak: {
      ...streak,
      currentStreakDays: nextCurrent,
      longestStreakDays: Math.max(streak.longestStreakDays, nextCurrent),
      lastQualifyingDateKey: localDateKey,
      freezesAvailable,
      frozenDateKeys: frozenDateKeys.slice(-30),
      unlockedMilestones,
      totalActiveDays: streak.totalActiveDays + 1,
    },
    usedFreezeForDate,
    newMilestones,
    earnedFreeFreeze,
  };
}

/* ==================== ADAPTIVE GOALS ENGINE ==================== */

export function computeAdaptiveGoalRecommendation(
  dailyHistory: Record<string, DailyActivityRecord>,
  todayDateKey: string
): AdaptiveGoalRecommendation {
  const windowDates = Array.from({ length: 14 }, (_, i) =>
    shiftDateKey(todayDateKey, -i)
  );
  const activeXpValues: number[] = [];
  for (const key of windowDates) {
    const rec = dailyHistory[key];
    if (rec && rec.qualifyingActivities > 0 && rec.xpEarned > 0) {
      activeXpValues.push(rec.xpEarned);
    }
  }

  const activeDaysInLast14 = activeXpValues.length;
  if (activeDaysInLast14 < 3) {
    return {
      recommendedDailyTier: 'regular',
      recommendedDailyXp: DAILY_GOAL_PRESETS.regular.xpTarget,
      reason:
        'Build a few days of steady study first — Regular (40 XP/day) gives a balanced pace.',
      recent14DayMedianXp: activeXpValues.length
        ? activeXpValues[Math.floor(activeXpValues.length / 2)]
        : 0,
      activeDaysInLast14,
    };
  }

  // Median is naturally resistant to single-day binge outliers!
  const sorted = [...activeXpValues].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianXp =
    sorted.length % 2 === 0
      ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
      : sorted[mid];

  if (medianXp >= 55 && activeDaysInLast14 >= 6) {
    return {
      recommendedDailyTier: 'intensive',
      recommendedDailyXp: DAILY_GOAL_PRESETS.intensive.xpTarget,
      reason: `Your 14-day typical session pace is ${medianXp} XP across ${activeDaysInLast14} active days — Intensive (60 XP) fits your rhythm.`,
      recent14DayMedianXp: medianXp,
      activeDaysInLast14,
    };
  }

  if (medianXp < 28 || activeDaysInLast14 <= 4) {
    return {
      recommendedDailyTier: 'relaxed',
      recommendedDailyXp: DAILY_GOAL_PRESETS.relaxed.xpTarget,
      reason: `Keep consistency stress-free — Relaxed (20 XP) matches your recent ${medianXp} XP typical day so you stay motivated.`,
      recent14DayMedianXp: medianXp,
      activeDaysInLast14,
    };
  }

  return {
    recommendedDailyTier: 'regular',
    recommendedDailyXp: DAILY_GOAL_PRESETS.regular.xpTarget,
    reason: `Your typical 14-day pace is ${medianXp} XP/day — Regular (40 XP) keeps you steadily moving forward.`,
    recent14DayMedianXp: medianXp,
    activeDaysInLast14,
  };
}

export function getWeeklyGoalProgress(
  goals: GoalState,
  todayDateKey: string
): {
  weekKey: string;
  xpEarned: number;
  xpTarget: number;
  activeDays: number;
  percent: number;
  completed: boolean;
} {
  const weekKey = getIsoWeekKey(todayDateKey);
  const weekDates = getWeekDateKeys(todayDateKey);
  let xpEarned = 0;
  let activeDays = 0;
  for (const key of weekDates) {
    const rec = goals.dailyHistory[key];
    if (rec) {
      xpEarned += rec.xpEarned;
      if (rec.qualifyingActivities > 0) activeDays += 1;
    }
  }
  const xpTarget = goals.weeklyXpTarget || WEEKLY_GOAL_PRESETS.regular.xpTarget;
  const percent = Math.min(100, Math.round((xpEarned / Math.max(1, xpTarget)) * 100));
  return {
    weekKey,
    xpEarned,
    xpTarget,
    activeDays,
    percent,
    completed: xpEarned >= xpTarget,
  };
}

export function getMonthlyMilestoneProgress(
  goals: GoalState,
  todayDateKey: string,
  unitsCompletedTotal: number
): {
  monthKey: string;
  activeDays: number;
  activeDaysTarget: number;
  xpEarned: number;
  xpTarget: number;
  unitsCompleted: number;
  unitsTarget: number;
  percent: number;
  completed: boolean;
} {
  const monthKey = getLocalMonthKey(todayDateKey);
  let activeDays = 0;
  let xpEarned = 0;
  for (const [dateKey, rec] of Object.entries(goals.dailyHistory)) {
    if (dateKey.startsWith(monthKey)) {
      xpEarned += rec.xpEarned;
      if (rec.qualifyingActivities > 0) activeDays += 1;
    }
  }
  const daysRatio = Math.min(1, activeDays / Math.max(1, goals.monthlyActiveDaysTarget));
  const xpRatio = Math.min(1, xpEarned / Math.max(1, goals.monthlyXpTarget));
  const percent = Math.round(((daysRatio + xpRatio) / 2) * 100);
  return {
    monthKey,
    activeDays,
    activeDaysTarget: goals.monthlyActiveDaysTarget,
    xpEarned,
    xpTarget: goals.monthlyXpTarget,
    unitsCompleted: unitsCompletedTotal,
    unitsTarget: goals.monthlyUnitsTarget,
    percent,
    completed:
      activeDays >= goals.monthlyActiveDaysTarget &&
      xpEarned >= goals.monthlyXpTarget,
  };
}

export function setDailyGoalTier(
  goals: GoalState,
  tier: DailyGoalTier
): GoalState {
  const preset = DAILY_GOAL_PRESETS[tier];
  return {
    ...goals,
    dailyTier: preset.tier,
    dailyXpTarget: preset.xpTarget,
  };
}

export function setWeeklyGoalTier(
  goals: GoalState,
  tier: WeeklyGoalTier
): GoalState {
  const preset = WEEKLY_GOAL_PRESETS[tier];
  return {
    ...goals,
    weeklyTier: preset.tier,
    weeklyXpTarget: preset.xpTarget,
  };
}

/* ==================== NAMI COINS COSMETIC WALLET ==================== */

export function applyCoinTransaction(
  wallet: CoinWalletState,
  params: {
    idempotencyKey: string;
    type: 'earn' | 'spend';
    amount: number;
    reason: string;
    sourceId?: string;
    nowIso?: string;
  }
): {
  wallet: CoinWalletState;
  duplicate: boolean;
  insufficientFunds: boolean;
  transaction: CoinTransaction | null;
} {
  const existing = wallet.transactions.find(
    (t) => t.idempotencyKey === params.idempotencyKey
  );
  if (existing) {
    return {
      wallet,
      duplicate: true,
      insufficientFunds: false,
      transaction: existing,
    };
  }

  const amount = Math.max(0, Math.round(params.amount));
  if (amount <= 0) {
    return {
      wallet,
      duplicate: false,
      insufficientFunds: false,
      transaction: null,
    };
  }

  if (params.type === 'spend' && wallet.balance < amount) {
    return {
      wallet,
      duplicate: false,
      insufficientFunds: true,
      transaction: null,
    };
  }

  const balanceAfter =
    params.type === 'earn' ? wallet.balance + amount : wallet.balance - amount;
  const tx: CoinTransaction = {
    id: `coin_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    idempotencyKey: params.idempotencyKey,
    type: params.type,
    amount,
    reason: params.reason,
    sourceId: params.sourceId,
    balanceAfter,
    occurredAtIso: params.nowIso || new Date().toISOString(),
  };

  return {
    wallet: {
      ...wallet,
      balance: balanceAfter,
      lifetimeEarned:
        wallet.lifetimeEarned + (params.type === 'earn' ? amount : 0),
      lifetimeSpent:
        wallet.lifetimeSpent + (params.type === 'spend' ? amount : 0),
      transactions: [tx, ...wallet.transactions].slice(0, 100),
    },
    duplicate: false,
    insufficientFunds: false,
    transaction: tx,
  };
}

export function purchaseCosmeticItem(
  wallet: CoinWalletState,
  cosmeticId: string,
  nowIso: string = new Date().toISOString()
): {
  wallet: CoinWalletState;
  purchased: boolean;
  error?: string;
} {
  const item = COSMETIC_CATALOG.find((c) => c.id === cosmeticId);
  if (!item) {
    return { wallet, purchased: false, error: 'Cosmetic item not found.' };
  }
  if (wallet.ownedCosmeticIds.includes(cosmeticId)) {
    return { wallet, purchased: false, error: 'Already owned.' };
  }
  const spendRes = applyCoinTransaction(wallet, {
    idempotencyKey: `cosmetic_buy:${cosmeticId}`,
    type: 'spend',
    amount: item.costCoins,
    reason: `Unlocked cosmetic: ${item.name}`,
    sourceId: cosmeticId,
    nowIso,
  });
  if (spendRes.insufficientFunds) {
    return { wallet, purchased: false, error: 'Not enough Nami Coins yet.' };
  }
  return {
    wallet: {
      ...spendRes.wallet,
      ownedCosmeticIds: [...spendRes.wallet.ownedCosmeticIds, cosmeticId],
      equippedCosmetics: {
        ...spendRes.wallet.equippedCosmetics,
        [item.slot]: cosmeticId,
      },
    },
    purchased: true,
  };
}

export function equipCosmeticItem(
  wallet: CoinWalletState,
  cosmeticId: string
): CoinWalletState {
  const item = COSMETIC_CATALOG.find((c) => c.id === cosmeticId);
  if (!item || !wallet.ownedCosmeticIds.includes(cosmeticId)) {
    return wallet;
  }
  return {
    ...wallet,
    equippedCosmetics: {
      ...wallet.equippedCosmetics,
      [item.slot]: cosmeticId,
    },
  };
}

/* ==================== 10-CATEGORY ACHIEVEMENTS ENGINE ==================== */

export function evaluateAllAchievements(
  state: LearnerGamificationState,
  masteredWordsCount: number
): AchievementProgressRecord[] {
  const unlockedSet = new Set(state.unlockedAchievementIds);
  const strongSkillsCount = Object.values(state.mastery.summaries).filter(
    (s) => s.hasEnoughEvidence && s.score !== null && s.score >= 75
  ).length;
  const masteredSkillsCount = Object.values(state.mastery.summaries).filter(
    (s) => s.hasEnoughEvidence && s.score !== null && s.score >= 90
  ).length;

  return ACHIEVEMENT_CATALOG.map((def) => {
    let current = 0;
    switch (def.id) {
      case 'ach-consistency-3':
      case 'ach-consistency-14':
        current = Math.max(
          state.streak.currentStreakDays,
          state.streak.longestStreakDays
        );
        break;
      case 'ach-vocab-10':
      case 'ach-vocab-30':
        current = masteredWordsCount;
        break;
      case 'ach-grammar-5':
        current = state.activityCounts.grammarCompleted;
        break;
      case 'ach-listening-5':
        current = state.activityCounts.listeningCompleted;
        break;
      case 'ach-reading-5':
        current = state.activityCounts.readingCompleted;
        break;
      case 'ach-sentence-5':
      case 'ach-sentence-20':
        current = state.activityCounts.sentenceFormationCompleted;
        break;
      case 'ach-speaking-3':
        current = state.activityCounts.speakingCompleted;
        break;
      case 'ach-communication-3':
        current = state.activityCounts.conversationsCompleted;
        break;
      case 'ach-curriculum-1':
      case 'ach-curriculum-5':
        current = state.activityCounts.unitsCompleted;
        break;
      case 'ach-mastery-strong-1':
        current = strongSkillsCount;
        break;
      case 'ach-mastery-mastered-3':
        current = masteredSkillsCount;
        break;
      default:
        current = 0;
    }

    const unlocked = unlockedSet.has(def.id) || current >= def.target;
    const clampedCurrent = unlocked
      ? Math.max(current, def.target)
      : Math.min(current, def.target);
    const percent = unlocked
      ? 100
      : Math.min(99, Math.round((clampedCurrent / Math.max(1, def.target)) * 100));

    return {
      ...def,
      current: clampedCurrent,
      percent,
      unlocked,
      unlockedAtIso: state.achievementUnlockedAt[def.id],
    };
  });
}

export function applyAchievementUnlocks(
  state: LearnerGamificationState,
  masteredWordsCount: number,
  nowIso: string = new Date().toISOString()
): {
  nextState: LearnerGamificationState;
  newlyUnlocked: AchievementProgressRecord[];
} {
  const evaluated = evaluateAllAchievements(state, masteredWordsCount);
  const alreadyUnlocked = new Set(state.unlockedAchievementIds);
  const newlyUnlocked = evaluated.filter(
    (a) => a.unlocked && !alreadyUnlocked.has(a.id)
  );

  if (newlyUnlocked.length === 0) {
    return { nextState: state, newlyUnlocked: [] };
  }

  let nextWallet = state.wallet;
  let bonusXp = 0;
  const nextUnlockedIds = [...state.unlockedAchievementIds];
  const nextUnlockedAt = { ...state.achievementUnlockedAt };

  for (const ach of newlyUnlocked) {
    nextUnlockedIds.push(ach.id);
    nextUnlockedAt[ach.id] = nowIso;
    bonusXp += ach.xpReward;
    const coinRes = applyCoinTransaction(nextWallet, {
      idempotencyKey: `achievement_coin:${ach.id}`,
      type: 'earn',
      amount: ach.coinReward,
      reason: `Achievement unlocked: ${ach.title}`,
      sourceId: ach.id,
      nowIso,
    });
    nextWallet = coinRes.wallet;
  }

  const nextTotalXp = state.totalXp + bonusXp;
  const levelInfo = calculateLevelProgress(nextTotalXp);

  return {
    nextState: {
      ...state,
      totalXp: nextTotalXp,
      level: levelInfo.level,
      unlockedAchievementIds: Array.from(new Set(nextUnlockedIds)),
      achievementUnlockedAt: nextUnlockedAt,
      wallet: nextWallet,
    },
    newlyUnlocked,
  };
}

/* ==================== DYNAMIC QUEST & MISSION ENGINE ==================== */

export function ensurePeriodQuests(
  existingQuests: QuestRecord[],
  todayDateKey: string,
  weekKey: string,
  dailyXpTarget: number
): QuestRecord[] {
  const byId = new Map(existingQuests.map((q) => [q.id, q]));

  const requiredQuests: QuestRecord[] = [
    // Daily Quests (all 100% completable on Free tier; unique-exercise guard prevents trivial repeat farming)
    {
      id: `daily-xp:${todayDateKey}`,
      cadence: 'daily',
      periodKey: todayDateKey,
      title: `Earn ${dailyXpTarget} XP today`,
      description: 'Complete lessons, practice drills, or sentence building to hit your daily goal.',
      metricKey: 'daily_xp',
      progress: 0,
      target: dailyXpTarget,
      xpReward: 10,
      coinReward: COIN_EARN_RULES.dailyQuest,
      requiresUniqueExercises: false,
      completed: false,
      rewardClaimed: false,
    },
    {
      id: `daily-unique:${todayDateKey}`,
      cadence: 'daily',
      periodKey: todayDateKey,
      title: 'Complete 3 distinct exercises',
      description: 'Practice 3 different words, steps, or sentences today (repeats do not double-count).',
      metricKey: 'unique_exercises',
      progress: 0,
      target: 3,
      xpReward: 12,
      coinReward: COIN_EARN_RULES.dailyQuest,
      requiresUniqueExercises: true,
      completed: false,
      rewardClaimed: false,
    },
    {
      id: `daily-sentence:${todayDateKey}`,
      cadence: 'daily',
      periodKey: todayDateKey,
      title: 'Build 2 Japanese sentences',
      description: 'Connect words you know into complete sentences in Sentence Formation.',
      metricKey: 'sentence_formation_count',
      progress: 0,
      target: 2,
      xpReward: 15,
      coinReward: COIN_EARN_RULES.dailyQuest,
      requiresUniqueExercises: true,
      completed: false,
      rewardClaimed: false,
    },
    // Weekly Quests
    {
      id: `weekly-days:${weekKey}`,
      cadence: 'weekly',
      periodKey: weekKey,
      title: 'Study on 4 days this week',
      description: 'Short, steady sessions across the week build durable memory.',
      metricKey: 'weekly_active_days',
      progress: 0,
      target: 4,
      xpReward: 30,
      coinReward: COIN_EARN_RULES.weeklyQuest,
      requiresUniqueExercises: false,
      completed: false,
      rewardClaimed: false,
    },
    {
      id: `weekly-revision:${weekKey}`,
      cadence: 'weekly',
      periodKey: weekKey,
      title: 'Complete 5 revision or listening drills',
      description: 'Strengthen older units with spaced revision and listening practice.',
      metricKey: 'revision_count',
      progress: 0,
      target: 5,
      xpReward: 25,
      coinReward: COIN_EARN_RULES.weeklyQuest,
      requiresUniqueExercises: true,
      completed: false,
      rewardClaimed: false,
    },
    // Special Milestone Quest
    {
      id: 'special-first-unit',
      cadence: 'special',
      periodKey: 'lifetime',
      title: 'Finish Your First Unit',
      description: 'Complete Unit 1 from start to finish and claim a special Nami Coin bonus.',
      metricKey: 'units_completed',
      progress: 0,
      target: 1,
      xpReward: 25,
      coinReward: COIN_EARN_RULES.specialQuest,
      requiresUniqueExercises: false,
      completed: false,
      rewardClaimed: false,
    },
  ];

  // Keep active daily (today), active weekly (current week), and special quests
  return requiredQuests.map((template) => {
    const existing = byId.get(template.id);
    if (!existing) return template;
    return {
      ...template,
      progress: existing.progress,
      completed: existing.completed,
      rewardClaimed: existing.rewardClaimed,
      completedAtIso: existing.completedAtIso,
      claimedAtIso: existing.claimedAtIso,
    };
  });
}

export function recomputeQuestProgress(
  state: LearnerGamificationState,
  todayDateKey: string,
  nowIso: string = new Date().toISOString()
): QuestRecord[] {
  const weekKey = getIsoWeekKey(todayDateKey);
  const weekDateSet = new Set(getWeekDateKeys(todayDateKey));
  const quests = ensurePeriodQuests(
    state.quests,
    todayDateKey,
    weekKey,
    state.goals.dailyXpTarget
  );

  const todayTx = state.xpTransactions.filter(
    (t) => t.localDateKey === todayDateKey && t.isQualifyingLearningActivity
  );
  const weekTx = state.xpTransactions.filter(
    (t) => weekDateSet.has(t.localDateKey) && t.isQualifyingLearningActivity
  );

  const uniqueTodayExercises = new Set(todayTx.map((t) => t.exerciseKey)).size;
  const uniqueTodaySentences = new Set(
    todayTx
      .filter(
        (t) =>
          t.activityType === 'sentence_formation' ||
          t.activityType === 'contextual_challenge'
      )
      .map((t) => t.exerciseKey)
  ).size;
  const uniqueWeekRevisions = new Set(
    weekTx
      .filter(
        (t) =>
          t.activityType === 'revision_session' ||
          t.activityType === 'listening_exercise' ||
          t.activityType === 'vocabulary_practice'
      )
      .map((t) => t.exerciseKey)
  ).size;

  const todayXp = state.goals.dailyHistory[todayDateKey]?.xpEarned || 0;
  const weeklyStats = getWeeklyGoalProgress(state.goals, todayDateKey);

  return quests.map((q) => {
    let progress = q.progress;
    switch (q.metricKey) {
      case 'daily_xp':
        progress = todayXp;
        break;
      case 'unique_exercises':
        progress = uniqueTodayExercises;
        break;
      case 'sentence_formation_count':
        progress = uniqueTodaySentences;
        break;
      case 'weekly_active_days':
        progress = weeklyStats.activeDays;
        break;
      case 'weekly_xp':
        progress = weeklyStats.xpEarned;
        break;
      case 'revision_count':
        progress = uniqueWeekRevisions;
        break;
      case 'units_completed':
        progress = state.activityCounts.unitsCompleted;
        break;
      default:
        break;
    }

    const completed = q.completed || progress >= q.target;
    return {
      ...q,
      progress: Math.min(q.target, progress),
      completed,
      completedAtIso: completed ? q.completedAtIso || nowIso : undefined,
    };
  });
}

export function claimQuestReward(
  state: LearnerGamificationState,
  questId: string,
  nowIso: string = new Date().toISOString()
): {
  nextState: LearnerGamificationState;
  claimed: boolean;
  xpAwarded: number;
  coinsAwarded: number;
} {
  const targetQuest = state.quests.find((q) => q.id === questId);
  if (!targetQuest || !targetQuest.completed || targetQuest.rewardClaimed) {
    return { nextState: state, claimed: false, xpAwarded: 0, coinsAwarded: 0 };
  }

  const coinRes = applyCoinTransaction(state.wallet, {
    idempotencyKey: `quest_claim:${questId}`,
    type: 'earn',
    amount: targetQuest.coinReward,
    reason: `Quest completed: ${targetQuest.title}`,
    sourceId: questId,
    nowIso,
  });

  const nextTotalXp = state.totalXp + targetQuest.xpReward;
  const nextLevel = calculateLevelProgress(nextTotalXp).level;
  const nextQuests = state.quests.map((q) =>
    q.id === questId ? { ...q, rewardClaimed: true, claimedAtIso: nowIso } : q
  );

  return {
    nextState: {
      ...state,
      totalXp: nextTotalXp,
      level: nextLevel,
      quests: nextQuests,
      wallet: coinRes.wallet,
    },
    claimed: true,
    xpAwarded: targetQuest.xpReward,
    coinsAwarded: targetQuest.coinReward,
  };
}

/* ==================== VALIDATED OPTIONAL WEEKLY LEADERBOARD ==================== */

export function computeValidatedWeeklyXp(
  transactions: XpTransaction[],
  todayDateKey: string
): number {
  const weekSet = new Set(getWeekDateKeys(todayDateKey));
  return transactions
    .filter((tx) => weekSet.has(tx.localDateKey) && tx.finalXp > 0)
    .reduce((sum, tx) => sum + tx.finalXp, 0);
}

/**
 * Builds privacy-safe, opt-out-respecting weekly leaderboard sorted by view mode.
 * Weekly XP comes strictly from validated XP transactions inside the current ISO week.
 */
export function buildWeeklyLeaderboard(params: {
  state: LearnerGamificationState;
  userId: string;
  displayName: string;
  todayDateKey: string;
  peerEntries: LeaderboardEntry[];
  viewMode: LeaderboardViewMode;
}): {
  weekKey: string;
  entries: LeaderboardEntry[];
  currentUserRank: number | null;
} {
  const weekKey = getIsoWeekKey(params.todayDateKey);
  const weeklyStats = getWeeklyGoalProgress(params.state.goals, params.todayDateKey);
  const validatedWeeklyXp = Math.max(
    computeValidatedWeeklyXp(params.state.xpTransactions, params.todayDateKey),
    weeklyStats.xpEarned
  );

  const safeName = (
    params.state.leaderboardPrefs.displayNameOverride ||
    params.displayName ||
    'Nami Learner'
  )
    .replace(/@.*/, '') // never expose emails
    .trim()
    .slice(0, 28);

  const initials = safeName
    .split(/\s+/)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'NL';

  const sanitizedPeers = params.peerEntries
    .filter((p) => p.userId !== params.userId)
    .map((p) => ({
      ...p,
      displayName: p.displayName.replace(/@.*/, '').trim().slice(0, 28),
      isCurrentUser: false,
      isFriend:
        p.isFriend || params.state.leaderboardPrefs.friendIds.includes(p.userId),
    }));

  const allEntries: LeaderboardEntry[] = [...sanitizedPeers];

  if (params.state.leaderboardPrefs.optedIn) {
    allEntries.push({
      userId: params.userId,
      displayName: safeName,
      initials,
      avatarFrameId: params.state.wallet.equippedCosmetics.avatar_frame,
      weeklyXp: validatedWeeklyXp,
      activeDaysThisWeek: weeklyStats.activeDays,
      currentStreak: params.state.streak.currentStreakDays,
      level: calculateLevelProgress(params.state.totalXp).level,
      isCurrentUser: true,
      isFriend: false,
    });
  }

  const filtered =
    params.viewMode === 'friends'
      ? allEntries.filter((e) => e.isCurrentUser || e.isFriend)
      : allEntries;

  filtered.sort((a, b) => {
    if (params.viewMode === 'consistency') {
      if (b.activeDaysThisWeek !== a.activeDaysThisWeek) {
        return b.activeDaysThisWeek - a.activeDaysThisWeek;
      }
      if (b.currentStreak !== a.currentStreak) {
        return b.currentStreak - a.currentStreak;
      }
      return b.weeklyXp - a.weeklyXp;
    }
    if (b.weeklyXp !== a.weeklyXp) return b.weeklyXp - a.weeklyXp;
    return b.activeDaysThisWeek - a.activeDaysThisWeek;
  });

  const idx = filtered.findIndex((e) => e.isCurrentUser);
  return {
    weekKey,
    entries: filtered,
    currentUserRank: idx >= 0 ? idx + 1 : null,
  };
}
