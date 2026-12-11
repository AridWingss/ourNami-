import {
  AI_UNIT_COST_ASSUMPTIONS,
  COIN_EARN_RULES,
  DAILY_GOAL_PRESETS,
  GAMIFICATION_CONFIG_VERSION,
  MONTHLY_MILESTONE_DEFAULTS,
  STREAK_CONFIG,
  SUBSCRIPTION_PLANS,
  WEEKLY_GOAL_PRESETS,
} from '../config/gamificationConfig';
import {
  AiQuotaCheckResult,
  AiUsageKind,
  AiUsageLedger,
  BillingInterval,
  FeatureEntitlementKey,
  LearnerGamificationState,
  LevelUpEvent,
  MasteryEvidenceRecord,
  RevisionScheduleItem,
  SubscriptionState,
  SubscriptionTierId,
  XpCalculationInput,
} from '../types/gamification';
import { LearnerProfile } from '../types/nami';
import {
  createInitialMasteryState,
  recordMasteryEvidence,
  updateRevisionScheduleItem,
} from './masteryEngine';
import {
  applyAchievementUnlocks,
  applyCoinTransaction,
  getIsoWeekKey,
  getLocalDateKey,
  getLocalMonthKey,
  getWeeklyGoalProgress,
  recomputeQuestProgress,
  recordQualifyingStreakActivity,
  resolveSafeTimezone,
  syncStreakStatus,
} from './progressionEngine';
import { applyXpTransaction, calculateLevelProgress } from './xpEconomyEngine';

/* ==================== SUBSCRIPTION ENTITLEMENTS & LIFECYCLE ==================== */

export function createInitialSubscriptionState(
  nowIso: string = new Date().toISOString()
): SubscriptionState {
  return {
    tier: 'free',
    status: 'active',
    billingInterval: 'monthly',
    provider: 'none',
    currentPeriodStartIso: nowIso,
    currentPeriodEndIso: null,
    cancelAtPeriodEnd: false,
    trialEndsAtIso: null,
    lastVerifiedAtIso: nowIso,
    events: [
      {
        id: `sub_init_${Date.now()}`,
        eventType: 'initialized',
        fromTier: 'free',
        toTier: 'free',
        statusAfter: 'active',
        billingInterval: 'monthly',
        note: 'Initialized on Nami Free tier with full core learning access.',
        occurredAtIso: nowIso,
      },
    ],
  };
}

/**
 * Resolves the learner's effective entitlement tier based on lifecycle status & period timestamps.
 * Expired, refunded, or past_due subscriptions gracefully return 'free' without losing any learning data.
 */
export function resolveEffectiveTier(
  subscription: SubscriptionState,
  nowIso: string = new Date().toISOString()
): SubscriptionTierId {
  if (subscription.tier === 'free') return 'free';

  const nowMs = Date.parse(nowIso) || Date.now();

  if (
    subscription.status === 'expired' ||
    subscription.status === 'refunded' ||
    subscription.status === 'past_due'
  ) {
    return 'free';
  }

  if (subscription.status === 'trialing') {
    if (
      subscription.trialEndsAtIso &&
      Date.parse(subscription.trialEndsAtIso) < nowMs
    ) {
      return 'free';
    }
    return subscription.tier;
  }

  if (subscription.status === 'canceled') {
    // Canceled subscriptions keep access until currentPeriodEndIso, then gracefully revert to Free
    if (
      subscription.currentPeriodEndIso &&
      Date.parse(subscription.currentPeriodEndIso) > nowMs
    ) {
      return subscription.tier;
    }
    return 'free';
  }

  // Active subscription: verify period has not lapsed if period end is set
  if (
    subscription.currentPeriodEndIso &&
    Date.parse(subscription.currentPeriodEndIso) < nowMs
  ) {
    return 'free';
  }

  return subscription.tier;
}

export function hasEntitlement(
  subscription: SubscriptionState,
  feature: FeatureEntitlementKey,
  nowIso: string = new Date().toISOString()
): boolean {
  const effectiveTier = resolveEffectiveTier(subscription, nowIso);
  return SUBSCRIPTION_PLANS[effectiveTier].entitlements.includes(feature);
}

export type SubscriptionLifecycleAction =
  | {
      type: 'start_trial';
      targetTier: 'plus' | 'pro';
      trialDays?: number;
      billingInterval?: BillingInterval;
    }
  | {
      type: 'change_plan';
      targetTier: SubscriptionTierId;
      billingInterval: BillingInterval;
      provider?: SubscriptionState['provider'];
    }
  | { type: 'mark_past_due' }
  | { type: 'cancel'; immediate?: boolean }
  | { type: 'expire' }
  | { type: 'refund' }
  | { type: 'restore'; targetTier?: 'plus' | 'pro'; billingInterval?: BillingInterval };

export function transitionSubscriptionLifecycle(
  current: SubscriptionState,
  action: SubscriptionLifecycleAction,
  nowIso: string = new Date().toISOString()
): SubscriptionState {
  const nowMs = Date.parse(nowIso) || Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;

  const pushEvent = (
    eventType: SubscriptionState['events'][number]['eventType'],
    toTier: SubscriptionTierId,
    statusAfter: SubscriptionState['status'],
    billingInterval: BillingInterval,
    note: string
  ) =>
    [
      {
        id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        eventType,
        fromTier: current.tier,
        toTier,
        statusAfter,
        billingInterval,
        note,
        occurredAtIso: nowIso,
      },
      ...current.events,
    ].slice(0, 40);

  switch (action.type) {
    case 'start_trial': {
      const days = Math.max(1, Math.min(30, action.trialDays ?? 7));
      const interval = action.billingInterval ?? 'monthly';
      const trialEnd = new Date(nowMs + days * DAY_MS).toISOString();
      return {
        ...current,
        tier: action.targetTier,
        status: 'trialing',
        billingInterval: interval,
        provider: 'sandbox_test_gateway',
        currentPeriodStartIso: nowIso,
        currentPeriodEndIso: trialEnd,
        trialEndsAtIso: trialEnd,
        cancelAtPeriodEnd: false,
        lastVerifiedAtIso: nowIso,
        events: pushEvent(
          'trial_started',
          action.targetTier,
          'trialing',
          interval,
          `Started ${days}-day ${SUBSCRIPTION_PLANS[action.targetTier].name} trial.`
        ),
      };
    }

    case 'change_plan': {
      const rank: Record<SubscriptionTierId, number> = { free: 0, plus: 1, pro: 2 };
      const isUpgrade = rank[action.targetTier] > rank[current.tier];
      const periodDays = action.billingInterval === 'annual' ? 365 : 30;
      const periodEnd =
        action.targetTier === 'free'
          ? null
          : new Date(nowMs + periodDays * DAY_MS).toISOString();
      return {
        ...current,
        tier: action.targetTier,
        status: 'active',
        billingInterval: action.billingInterval,
        provider:
          action.targetTier === 'free'
            ? 'none'
            : action.provider || 'sandbox_test_gateway',
        currentPeriodStartIso: nowIso,
        currentPeriodEndIso: periodEnd,
        trialEndsAtIso: null,
        cancelAtPeriodEnd: false,
        lastVerifiedAtIso: nowIso,
        events: pushEvent(
          isUpgrade ? 'upgraded' : 'downgraded',
          action.targetTier,
          'active',
          action.billingInterval,
          `Plan switched to ${SUBSCRIPTION_PLANS[action.targetTier].name} (${action.billingInterval}).`
        ),
      };
    }

    case 'mark_past_due':
      return {
        ...current,
        status: 'past_due',
        lastVerifiedAtIso: nowIso,
        events: pushEvent(
          'payment_past_due',
          current.tier,
          'past_due',
          current.billingInterval,
          'Payment marked past due — core Free learning remains unlocked.'
        ),
      };

    case 'cancel':
      return {
        ...current,
        status: 'canceled',
        cancelAtPeriodEnd: !action.immediate,
        currentPeriodEndIso: action.immediate
          ? nowIso
          : current.currentPeriodEndIso,
        lastVerifiedAtIso: nowIso,
        events: pushEvent(
          'canceled',
          current.tier,
          'canceled',
          current.billingInterval,
          action.immediate
            ? 'Subscription canceled immediately; reverted to Nami Free.'
            : 'Subscription canceled at period end; benefits continue until renewal date.'
        ),
      };

    case 'expire':
      return {
        ...current,
        status: 'expired',
        currentPeriodEndIso: nowIso,
        cancelAtPeriodEnd: false,
        lastVerifiedAtIso: nowIso,
        events: pushEvent(
          'expired',
          'free',
          'expired',
          current.billingInterval,
          'Subscription expired; all progress preserved on Nami Free.'
        ),
      };

    case 'refund':
      return {
        ...current,
        status: 'refunded',
        currentPeriodEndIso: nowIso,
        cancelAtPeriodEnd: false,
        lastVerifiedAtIso: nowIso,
        events: pushEvent(
          'refunded',
          'free',
          'refunded',
          current.billingInterval,
          'Subscription refunded; paid entitlements revoked immediately while preserving progress.'
        ),
      };

    case 'restore': {
      const targetTier =
        action.targetTier || (current.tier === 'free' ? 'plus' : current.tier);
      const interval = action.billingInterval || current.billingInterval;
      const periodDays = interval === 'annual' ? 365 : 30;
      return {
        ...current,
        tier: targetTier,
        status: 'active',
        billingInterval: interval,
        provider:
          current.provider === 'none' ? 'sandbox_test_gateway' : current.provider,
        currentPeriodStartIso: nowIso,
        currentPeriodEndIso: new Date(nowMs + periodDays * DAY_MS).toISOString(),
        cancelAtPeriodEnd: false,
        lastVerifiedAtIso: nowIso,
        events: pushEvent(
          'restored',
          targetTier,
          'active',
          interval,
          `Restored ${SUBSCRIPTION_PLANS[targetTier].name} entitlements.`
        ),
      };
    }
  }
}

/* ==================== AI USAGE ACCOUNTING & QUOTAS ==================== */

export function createInitialAiUsageLedger(
  dayKey: string,
  nowIso: string = new Date().toISOString()
): AiUsageLedger {
  return {
    dayKey,
    monthKey: getLocalMonthKey(dayKey),
    dailyTextInteractions: 0,
    monthlyTextInteractions: 0,
    dailyVoiceInteractions: 0,
    monthlyVoiceInteractions: 0,
    monthlySttSeconds: 0,
    monthlyAudioSeconds: 0,
    estimatedMonthlyCostInr: 0,
    estimatedMonthlyCostUsd: 0,
    totalLifetimeRequests: 0,
    lastUpdatedIso: nowIso,
  };
}

export function resetAiUsagePeriodsIfNeeded(
  ledger: AiUsageLedger,
  dayKey: string,
  nowIso: string = new Date().toISOString()
): AiUsageLedger {
  const monthKey = getLocalMonthKey(dayKey);
  if (ledger.dayKey === dayKey && ledger.monthKey === monthKey) {
    return ledger;
  }
  const monthChanged = ledger.monthKey !== monthKey;
  return {
    ...ledger,
    dayKey,
    monthKey,
    dailyTextInteractions: 0,
    dailyVoiceInteractions: 0,
    monthlyTextInteractions: monthChanged ? 0 : ledger.monthlyTextInteractions,
    monthlyVoiceInteractions: monthChanged ? 0 : ledger.monthlyVoiceInteractions,
    monthlySttSeconds: monthChanged ? 0 : ledger.monthlySttSeconds,
    monthlyAudioSeconds: monthChanged ? 0 : ledger.monthlyAudioSeconds,
    estimatedMonthlyCostInr: monthChanged ? 0 : ledger.estimatedMonthlyCostInr,
    estimatedMonthlyCostUsd: monthChanged ? 0 : ledger.estimatedMonthlyCostUsd,
    lastUpdatedIso: nowIso,
  };
}

export function checkAiQuota(params: {
  subscription: SubscriptionState;
  ledger: AiUsageLedger;
  kind: AiUsageKind;
  amount?: number;
  dayKey: string;
  nowIso?: string;
}): AiQuotaCheckResult {
  const nowIso = params.nowIso || new Date().toISOString();
  const effectiveTier = resolveEffectiveTier(params.subscription, nowIso);
  const plan = SUBSCRIPTION_PLANS[effectiveTier];
  const synced = resetAiUsagePeriodsIfNeeded(params.ledger, params.dayKey, nowIso);
  const delta = Math.max(1, params.amount ?? 1);

  if (params.kind === 'text_interaction') {
    const remDaily = Math.max(
      0,
      plan.aiAllowances.dailyTextInteractions - synced.dailyTextInteractions
    );
    const remMonthly = Math.max(
      0,
      plan.aiAllowances.monthlyTextInteractions - synced.monthlyTextInteractions
    );
    const allowed = remDaily >= delta && remMonthly >= delta;
    return {
      allowed,
      effectiveTier,
      kind: params.kind,
      remainingDaily: remDaily,
      remainingMonthly: remMonthly,
      limitDaily: plan.aiAllowances.dailyTextInteractions,
      limitMonthly: plan.aiAllowances.monthlyTextInteractions,
      reason: allowed
        ? undefined
        : remDaily < delta
        ? `Daily AI text allowance (${plan.aiAllowances.dailyTextInteractions}) reached. All lessons, practice drills, and sentence remixing remain fully open!`
        : `Monthly AI text allowance (${plan.aiAllowances.monthlyTextInteractions}) reached. All non-AI learning stays available.`,
      nonAiLearningAvailable: true,
    };
  }

  if (params.kind === 'voice_interaction') {
    const remDaily = Math.max(
      0,
      plan.aiAllowances.dailyVoiceInteractions - synced.dailyVoiceInteractions
    );
    const remMonthly = Math.max(
      0,
      plan.aiAllowances.monthlyVoiceInteractions - synced.monthlyVoiceInteractions
    );
    const allowed = remDaily >= delta && remMonthly >= delta;
    return {
      allowed,
      effectiveTier,
      kind: params.kind,
      remainingDaily: remDaily,
      remainingMonthly: remMonthly,
      limitDaily: plan.aiAllowances.dailyVoiceInteractions,
      limitMonthly: plan.aiAllowances.monthlyVoiceInteractions,
      reason: allowed
        ? undefined
        : `AI voice allowance reached for ${plan.name}. You can keep practicing with built-in audio pronunciation and non-AI exercises right away.`,
      nonAiLearningAvailable: true,
    };
  }

  if (params.kind === 'stt_seconds') {
    const limitSec = plan.aiAllowances.monthlySttMinutes * 60;
    const remMonthly = Math.max(0, limitSec - synced.monthlySttSeconds);
    const allowed = remMonthly >= delta;
    return {
      allowed,
      effectiveTier,
      kind: params.kind,
      remainingDaily: null,
      remainingMonthly: remMonthly,
      limitDaily: null,
      limitMonthly: limitSec,
      reason: allowed
        ? undefined
        : `Monthly speech-to-text allowance (${plan.aiAllowances.monthlySttMinutes} min) reached. Text and tap practice remain unlimited.`,
      nonAiLearningAvailable: true,
    };
  }

  // audio_seconds
  const limitAudioSec = plan.aiAllowances.monthlyAudioMinutes * 60;
  const remMonthly = Math.max(0, limitAudioSec - synced.monthlyAudioSeconds);
  const allowed = remMonthly >= delta;
  return {
    allowed,
    effectiveTier,
    kind: params.kind,
    remainingDaily: null,
    remainingMonthly: remMonthly,
    limitDaily: null,
    limitMonthly: limitAudioSec,
    reason: allowed
      ? undefined
      : `Monthly AI audio allowance (${plan.aiAllowances.monthlyAudioMinutes} min) reached. Local voice pronunciation stays available.`,
    nonAiLearningAvailable: true,
  };
}

export function recordAiUsage(params: {
  ledger: AiUsageLedger;
  kind: AiUsageKind;
  amount?: number;
  dayKey: string;
  nowIso?: string;
}): AiUsageLedger {
  const nowIso = params.nowIso || new Date().toISOString();
  const synced = resetAiUsagePeriodsIfNeeded(params.ledger, params.dayKey, nowIso);
  const delta = Math.max(0, params.amount ?? 1);
  if (delta <= 0) return synced;

  let addedCostUsd = 0;
  let next = { ...synced, lastUpdatedIso: nowIso };

  if (params.kind === 'text_interaction') {
    next.dailyTextInteractions += delta;
    next.monthlyTextInteractions += delta;
    next.totalLifetimeRequests += delta;
    addedCostUsd = delta * AI_UNIT_COST_ASSUMPTIONS.textInteractionCostUsd;
  } else if (params.kind === 'voice_interaction') {
    next.dailyVoiceInteractions += delta;
    next.monthlyVoiceInteractions += delta;
    next.totalLifetimeRequests += delta;
    addedCostUsd = delta * AI_UNIT_COST_ASSUMPTIONS.voiceInteractionCostUsd;
  } else if (params.kind === 'stt_seconds') {
    next.monthlySttSeconds += delta;
    next.totalLifetimeRequests += 1;
    addedCostUsd = (delta / 60) * AI_UNIT_COST_ASSUMPTIONS.sttPerMinuteCostUsd;
  } else {
    next.monthlyAudioSeconds += delta;
    next.totalLifetimeRequests += 1;
    addedCostUsd = (delta / 60) * AI_UNIT_COST_ASSUMPTIONS.audioPerMinuteCostUsd;
  }

  const nextUsd = Number((next.estimatedMonthlyCostUsd + addedCostUsd).toFixed(4));
  const nextInr = Number((nextUsd * AI_UNIT_COST_ASSUMPTIONS.inrPerUsd).toFixed(2));
  next.estimatedMonthlyCostUsd = nextUsd;
  next.estimatedMonthlyCostInr = nextInr;
  return next;
}

/* ==================== UNIFIED INITIALIZATION & ORCHESTRATION ==================== */

export function createInitialGamificationState(
  existingProfile?: LearnerProfile | null,
  timezoneInput?: string,
  nowIso: string = new Date().toISOString()
): LearnerGamificationState {
  const timezone = resolveSafeTimezone(timezoneInput);
  const todayKey = getLocalDateKey(nowIso, timezone);
  const weekKey = getIsoWeekKey(todayKey);

  // Smoothly preserve any existing learner progress without resetting!
  const seededXp = Math.max(0, existingProfile?.totalXp || 0);
  const seededStreak = Math.max(0, existingProfile?.streakDays || 0);
  const seededUnits = existingProfile?.completedUnitIds?.length || 0;
  const seededSentences = existingProfile?.sentenceDrillsCompleted || 0;
  const seededConversations = existingProfile?.completedScenarioIds?.length || 0;
  const seededDailyGoal =
    existingProfile?.dailyGoalXp && existingProfile.dailyGoalXp <= 25
      ? DAILY_GOAL_PRESETS.relaxed
      : existingProfile?.dailyGoalXp && existingProfile.dailyGoalXp >= 55
      ? DAILY_GOAL_PRESETS.intensive
      : DAILY_GOAL_PRESETS.regular;

  const dailyHistory: LearnerGamificationState['goals']['dailyHistory'] = {};
  if ((existingProfile?.dailyXp || 0) > 0) {
    dailyHistory[todayKey] = {
      dateKey: todayKey,
      xpEarned: existingProfile?.dailyXp || 0,
      qualifyingActivities: 1,
      dailyGoalTarget: seededDailyGoal.xpTarget,
      dailyGoalMet: (existingProfile?.dailyXp || 0) >= seededDailyGoal.xpTarget,
      dailyGoalBonusAwarded:
        (existingProfile?.dailyXp || 0) >= seededDailyGoal.xpTarget,
    };
  }

  const levelInfo = calculateLevelProgress(seededXp);

  const initial: LearnerGamificationState = {
    version: GAMIFICATION_CONFIG_VERSION,
    totalXp: seededXp,
    exerciseRepeatLog: {},
    xpTransactions: [],
    processedIdempotencyKeys: [],
    level: levelInfo.level,
    lastLevelUpEvent: null,
    mastery: createInitialMasteryState(),
    revisionItems: {},
    goals: {
      dailyTier: seededDailyGoal.tier,
      dailyXpTarget: seededDailyGoal.xpTarget,
      weeklyTier: WEEKLY_GOAL_PRESETS.regular.tier,
      weeklyXpTarget: WEEKLY_GOAL_PRESETS.regular.xpTarget,
      monthlyActiveDaysTarget: MONTHLY_MILESTONE_DEFAULTS.activeDaysTarget,
      monthlyXpTarget: MONTHLY_MILESTONE_DEFAULTS.xpTarget,
      monthlyUnitsTarget: MONTHLY_MILESTONE_DEFAULTS.unitsTarget,
      currentWeekKey: weekKey,
      weeklyGoalBonusClaimedWeeks: [],
      monthlyMilestoneClaimedMonths: [],
      dailyHistory,
    },
    streak: {
      timezone,
      currentStreakDays: seededStreak,
      longestStreakDays: seededStreak,
      lastQualifyingDateKey: existingProfile?.lastActiveDate || '',
      freezesAvailable: STREAK_CONFIG.initialFreezes,
      maxFreezes: STREAK_CONFIG.maxFreezes,
      frozenDateKeys: [],
      unlockedMilestones: STREAK_CONFIG.milestones.filter(
        (m) => seededStreak >= m
      ),
      totalActiveDays: seededStreak,
    },
    unlockedAchievementIds: [],
    achievementUnlockedAt: {},
    quests: [],
    wallet: {
      balance: 0,
      lifetimeEarned: 0,
      lifetimeSpent: 0,
      ownedCosmeticIds: [],
      equippedCosmetics: {},
      transactions: [],
    },
    leaderboardPrefs: {
      optedIn: true,
      displayNameOverride: '',
      friendIds: [],
    },
    subscription: createInitialSubscriptionState(nowIso),
    aiUsage: createInitialAiUsageLedger(todayKey, nowIso),
    activityCounts: {
      lessonsCompleted: seededUnits,
      vocabPracticeCompleted: 0,
      grammarCompleted: 0,
      listeningCompleted: existingProfile?.listeningCompletedIds?.length || 0,
      readingCompleted: 0,
      sentenceFormationCompleted: seededSentences,
      speakingCompleted: 0,
      conversationsCompleted: seededConversations,
      revisionsCompleted: 0,
      unitsCompleted: seededUnits,
    },
    updatedAtMs: Date.parse(nowIso) || Date.now(),
  };

  initial.quests = recomputeQuestProgress(initial, todayKey, nowIso);
  return initial;
}

/**
 * Single connected pipeline for recording ANY learning activity across NAMI:
 * XP + anti-farming + 100-level check + Daily/Weekly goals + local-calendar streak
 * + 8-skill mastery evidence + SRS revision + Quests + 10-category Achievements + Nami Coins.
 */
export function recordGamifiedLearningActivity(
  state: LearnerGamificationState,
  params: {
    xpInput: XpCalculationInput;
    masteryEvidence?: Omit<MasteryEvidenceRecord, 'id'>[];
    revisionUpdate?: {
      itemId: string;
      label: string;
      japanese: string;
      romaji: string;
      english: string;
      itemType: RevisionScheduleItem['itemType'];
      success: boolean;
      assisted?: boolean;
    };
    masteredWordsCount?: number;
    unitsCompletedCount?: number;
    nowIso?: string;
  }
): {
  nextState: LearnerGamificationState;
  xpAwarded: number;
  dailyGoalJustCompleted: boolean;
  weeklyGoalJustCompleted: boolean;
  levelUp: LevelUpEvent | null;
  newlyUnlockedAchievementIds: string[];
  duplicate: boolean;
} {
  const nowIso = params.nowIso || params.xpInput.occurredAtIso || new Date().toISOString();
  const localDateKey = getLocalDateKey(nowIso, state.streak.timezone);
  const weekKey = getIsoWeekKey(localDateKey);

  // 1. Atomic idempotent XP transaction
  const xpRes = applyXpTransaction({
    currentTotalXp: state.totalXp,
    exerciseRepeatLog: state.exerciseRepeatLog,
    processedIdempotencyKeys: state.processedIdempotencyKeys,
    existingTransactions: state.xpTransactions,
    input: { ...params.xpInput, occurredAtIso: nowIso },
    localDateKey,
  });

  if (xpRes.duplicate) {
    return {
      nextState: state,
      xpAwarded: 0,
      dailyGoalJustCompleted: false,
      weeklyGoalJustCompleted: false,
      levelUp: null,
      newlyUnlockedAchievementIds: [],
      duplicate: true,
    };
  }

  let nextTotalXp = xpRes.nextTotalXp;
  let nextTransactions = xpRes.nextTransactions;
  let nextProcessedKeys = xpRes.nextProcessedIdempotencyKeys;
  let nextWallet = state.wallet;
  let nextLevelUp = xpRes.levelUp;

  // 2. Daily History & Daily Goal Bonus (10 bonus XP + 5 Nami Coins once per day)
  const prevDayRec = state.goals.dailyHistory[localDateKey] || {
    dateKey: localDateKey,
    xpEarned: 0,
    qualifyingActivities: 0,
    dailyGoalTarget: state.goals.dailyXpTarget,
    dailyGoalMet: false,
    dailyGoalBonusAwarded: false,
  };

  const isQualifying = Boolean(xpRes.transaction?.isQualifyingLearningActivity);
  let nextDayXp = prevDayRec.xpEarned + (xpRes.transaction?.finalXp || 0);
  const nextDayQualifying =
    prevDayRec.qualifyingActivities + (isQualifying ? 1 : 0);
  const dailyGoalMet = nextDayXp >= prevDayRec.dailyGoalTarget;
  let dailyGoalJustCompleted = false;
  let dailyBonusAwarded = prevDayRec.dailyGoalBonusAwarded;

  if (dailyGoalMet && !dailyBonusAwarded && isQualifying) {
    dailyGoalJustCompleted = true;
    dailyBonusAwarded = true;
    const bonusRes = applyXpTransaction({
      currentTotalXp: nextTotalXp,
      exerciseRepeatLog: xpRes.nextExerciseRepeatLog,
      processedIdempotencyKeys: nextProcessedKeys,
      existingTransactions: nextTransactions,
      input: {
        activityType: 'daily_goal_bonus',
        quality: 'strong',
        difficulty: 'normal',
        exerciseKey: `daily_goal_bonus:${localDateKey}`,
        idempotencyKey: `daily_goal_bonus:${localDateKey}`,
        isQualifyingLearningActivity: false,
        occurredAtIso: nowIso,
      },
      localDateKey,
    });
    nextTotalXp = bonusRes.nextTotalXp;
    nextTransactions = bonusRes.nextTransactions;
    nextProcessedKeys = bonusRes.nextProcessedIdempotencyKeys;
    nextDayXp += bonusRes.transaction?.finalXp || 0;
    if (bonusRes.levelUp) {
      nextLevelUp = nextLevelUp
        ? {
            ...bonusRes.levelUp,
            previousLevel: nextLevelUp.previousLevel,
            levelsGained: bonusRes.levelUp.newLevel - nextLevelUp.previousLevel,
          }
        : bonusRes.levelUp;
    }

    const coinRes = applyCoinTransaction(nextWallet, {
      idempotencyKey: `daily_goal_coin:${localDateKey}`,
      type: 'earn',
      amount: COIN_EARN_RULES.dailyGoalComplete,
      reason: `Completed daily goal (${prevDayRec.dailyGoalTarget} XP)`,
      sourceId: localDateKey,
      nowIso,
    });
    nextWallet = coinRes.wallet;
  }

  // Keep daily history bounded to last 90 days
  const nextDailyHistory: Record<string, typeof prevDayRec> = {
    ...state.goals.dailyHistory,
    [localDateKey]: {
      ...prevDayRec,
      xpEarned: nextDayXp,
      qualifyingActivities: nextDayQualifying,
      dailyGoalMet,
      dailyGoalBonusAwarded: dailyBonusAwarded,
    },
  };
  const sortedDates = Object.keys(nextDailyHistory).sort();
  if (sortedDates.length > 90) {
    for (const oldKey of sortedDates.slice(0, sortedDates.length - 90)) {
      delete nextDailyHistory[oldKey];
    }
  }

  let nextGoals = {
    ...state.goals,
    currentWeekKey: weekKey,
    dailyHistory: nextDailyHistory,
  };

  // 3. Weekly Goal Bonus (20 Nami Coins once per week)
  const weeklyStats = getWeeklyGoalProgress(nextGoals, localDateKey);
  let weeklyGoalJustCompleted = false;
  if (
    weeklyStats.completed &&
    !nextGoals.weeklyGoalBonusClaimedWeeks.includes(weekKey)
  ) {
    weeklyGoalJustCompleted = true;
    nextGoals = {
      ...nextGoals,
      weeklyGoalBonusClaimedWeeks: [
        ...nextGoals.weeklyGoalBonusClaimedWeeks,
        weekKey,
      ].slice(-20),
    };
    const weekCoinRes = applyCoinTransaction(nextWallet, {
      idempotencyKey: `weekly_goal_coin:${weekKey}`,
      type: 'earn',
      amount: COIN_EARN_RULES.weeklyGoalComplete,
      reason: `Completed weekly goal (${weeklyStats.xpTarget} XP)`,
      sourceId: weekKey,
      nowIso,
    });
    nextWallet = weekCoinRes.wallet;
  }

  // 4. Local-Calendar Streak (ONLY for qualifying learning activities)
  let nextStreak = syncStreakStatus(state.streak, localDateKey);
  if (isQualifying) {
    const streakRes = recordQualifyingStreakActivity(nextStreak, localDateKey);
    nextStreak = streakRes.nextStreak;
    if (streakRes.usedFreezeForDate) {
      const frozenRec = nextGoals.dailyHistory[streakRes.usedFreezeForDate];
      nextGoals.dailyHistory[streakRes.usedFreezeForDate] = {
        dateKey: streakRes.usedFreezeForDate,
        xpEarned: frozenRec?.xpEarned || 0,
        qualifyingActivities: frozenRec?.qualifyingActivities || 0,
        dailyGoalTarget: nextGoals.dailyXpTarget,
        dailyGoalMet: false,
        dailyGoalBonusAwarded: false,
        freezeUsed: true,
      };
    }
  }

  // 5. Independent 8-Skill Mastery Evidence
  const nextMastery = params.masteryEvidence?.length
    ? recordMasteryEvidence(state.mastery, params.masteryEvidence)
    : state.mastery;

  // 6. Spaced Repetition Revision Schedule
  let nextRevisionItems = state.revisionItems;
  if (params.revisionUpdate) {
    const updatedItem = updateRevisionScheduleItem({
      existing: state.revisionItems[params.revisionUpdate.itemId],
      ...params.revisionUpdate,
      nowIso,
    });
    nextRevisionItems = {
      ...state.revisionItems,
      [updatedItem.itemId]: updatedItem,
    };
  }

  // 7. Activity Counters
  const nextCounts = { ...state.activityCounts };
  if (isQualifying) {
    switch (params.xpInput.activityType) {
      case 'lesson':
        nextCounts.lessonsCompleted += 1;
        nextCounts.readingCompleted += 1;
        break;
      case 'vocabulary_practice':
        nextCounts.vocabPracticeCompleted += 1;
        nextCounts.readingCompleted += 1;
        break;
      case 'grammar_exercise':
        nextCounts.grammarCompleted += 1;
        break;
      case 'listening_exercise':
        nextCounts.listeningCompleted += 1;
        break;
      case 'sentence_formation':
      case 'contextual_challenge':
        nextCounts.sentenceFormationCompleted += 1;
        nextCounts.grammarCompleted += 1;
        break;
      case 'speaking_exercise':
        nextCounts.speakingCompleted += 1;
        break;
      case 'conversation':
        nextCounts.conversationsCompleted += 1;
        break;
      case 'revision_session':
        nextCounts.revisionsCompleted += 1;
        break;
      default:
        break;
    }
  }
  if (typeof params.unitsCompletedCount === 'number') {
    nextCounts.unitsCompleted = Math.max(
      nextCounts.unitsCompleted,
      params.unitsCompletedCount
    );
  }

  let assembled: LearnerGamificationState = {
    ...state,
    totalXp: nextTotalXp,
    exerciseRepeatLog: xpRes.nextExerciseRepeatLog,
    xpTransactions: nextTransactions,
    processedIdempotencyKeys: nextProcessedKeys,
    level: calculateLevelProgress(nextTotalXp).level,
    lastLevelUpEvent: nextLevelUp || state.lastLevelUpEvent,
    mastery: nextMastery,
    revisionItems: nextRevisionItems,
    goals: nextGoals,
    streak: nextStreak,
    wallet: nextWallet,
    activityCounts: nextCounts,
    updatedAtMs: Date.parse(nowIso) || Date.now(),
  };

  // 8. Recompute Quests
  assembled = {
    ...assembled,
    quests: recomputeQuestProgress(assembled, localDateKey, nowIso),
  };

  // 9. Idempotent 10-Category Achievements Unlock
  const achRes = applyAchievementUnlocks(
    assembled,
    params.masteredWordsCount ?? Object.keys(nextRevisionItems).length,
    nowIso
  );
  assembled = achRes.nextState;

  // Check if achievement bonus XP caused an additional level-up
  const postAchLevelUp =
    assembled.level > calculateLevelProgress(state.totalXp).level
      ? {
          previousLevel: calculateLevelProgress(state.totalXp).level,
          newLevel: assembled.level,
          levelsGained:
            assembled.level - calculateLevelProgress(state.totalXp).level,
          rankTitle: calculateLevelProgress(assembled.totalXp).rankTitle,
          totalXp: assembled.totalXp,
          occurredAtIso: nowIso,
        }
      : nextLevelUp;

  return {
    nextState: {
      ...assembled,
      lastLevelUpEvent: postAchLevelUp || assembled.lastLevelUpEvent,
    },
    xpAwarded: xpRes.transaction?.finalXp || 0,
    dailyGoalJustCompleted,
    weeklyGoalJustCompleted,
    levelUp: postAchLevelUp,
    newlyUnlockedAchievementIds: achRes.newlyUnlocked.map((a) => a.id),
    duplicate: false,
  };
}

/* ==================== ANALYTICS AGGREGATOR (PART 13) ==================== */

export function computeGamificationAnalytics(
  state: LearnerGamificationState,
  nowIso: string = new Date().toISOString()
) {
  const todayKey = getLocalDateKey(nowIso, state.streak.timezone);
  const dailyRecords = Object.values(state.goals.dailyHistory);
  const totalDailyGoalsMet = dailyRecords.filter((d) => d.dailyGoalMet).length;
  const activeDaysRecorded = dailyRecords.filter(
    (d) => d.qualifyingActivities > 0
  ).length;
  const dailyGoalCompletionRate =
    activeDaysRecorded > 0
      ? Math.round((totalDailyGoalsMet / activeDaysRecorded) * 100)
      : 0;

  const questCompletionRate =
    state.quests.length > 0
      ? Math.round(
          (state.quests.filter((q) => q.completed).length / state.quests.length) *
            100
        )
      : 0;

  const revisionValues = Object.values(state.revisionItems);
  const delayedRecallItems = revisionValues.filter((i) => i.lastRecallDelayed);
  const avgRecallConfidence =
    revisionValues.length > 0
      ? Math.round(
          revisionValues.reduce((s, i) => s + i.recallConfidence, 0) /
            revisionValues.length
        )
      : null;

  const effectiveTier = resolveEffectiveTier(state.subscription, nowIso);
  const plan = SUBSCRIPTION_PLANS[effectiveTier];
  const aiSynced = resetAiUsagePeriodsIfNeeded(state.aiUsage, todayKey, nowIso);
  const monthlyPriceInr =
    state.subscription.billingInterval === 'annual'
      ? Math.round(plan.annualPriceInr / 12)
      : plan.monthlyPriceInr;
  const estimatedGrossMarginInr = Number(
    (monthlyPriceInr - aiSynced.estimatedMonthlyCostInr).toFixed(2)
  );

  return {
    engagement: {
      activeDaysRecorded,
      currentStreak: state.streak.currentStreakDays,
      longestStreak: state.streak.longestStreakDays,
      dailyGoalCompletionRate,
      questCompletionRate,
      totalTransactions: state.xpTransactions.length,
    },
    learningOutcomes: {
      overallDemonstratedMastery: state.mastery.overallDemonstratedScore,
      skillsWithEnoughEvidence: state.mastery.skillsWithEvidenceCount,
      trackedRevisionItems: revisionValues.length,
      delayedRecallVerifiedCount: delayedRecallItems.length,
      avgRecallConfidence,
      sentenceFormationCompleted: state.activityCounts.sentenceFormationCompleted,
      conversationsCompleted: state.activityCounts.conversationsCompleted,
    },
    businessAndAi: {
      effectiveTier,
      subscriptionStatus: state.subscription.status,
      monthlyRevenueEquivalentInr: monthlyPriceInr,
      monthlyAiTextUsed: aiSynced.monthlyTextInteractions,
      monthlyAiTextLimit: plan.aiAllowances.monthlyTextInteractions,
      monthlyAiVoiceUsed: aiSynced.monthlyVoiceInteractions,
      monthlyAiVoiceLimit: plan.aiAllowances.monthlyVoiceInteractions,
      monthlySttMinutesUsed: Number((aiSynced.monthlySttSeconds / 60).toFixed(1)),
      monthlySttMinutesLimit: plan.aiAllowances.monthlySttMinutes,
      estimatedMonthlyAiCostInr: aiSynced.estimatedMonthlyCostInr,
      estimatedMonthlyAiCostUsd: aiSynced.estimatedMonthlyCostUsd,
      estimatedGrossMarginInr,
    },
  };
}
