import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACHIEVEMENT_CATALOG,
  COSMETIC_CATALOG,
  SUBSCRIPTION_PLANS,
  XP_BASE_VALUES,
} from '../config/gamificationConfig';
import {
  applyXpTransaction,
  calculateActivityXp,
  calculateLevelProgress,
  detectLevelUp,
  getCumulativeXpForLevel,
  getRepeatMultiplier,
  getXpRequiredForNextLevel,
} from './xpEconomyEngine';
import {
  evaluateAllSkillsMastery,
  evaluateSkillMastery,
  getDueRevisionItems,
  updateRevisionScheduleItem,
} from './masteryEngine';
import {
  applyCoinTransaction,
  buildWeeklyLeaderboard,
  claimQuestReward,
  computeAdaptiveGoalRecommendation,
  getCalendarDayDiff,
  getLocalDateKey,
  purchaseCosmeticItem,
  recordQualifyingStreakActivity,
  syncStreakStatus,
} from './progressionEngine';
import {
  checkAiQuota,
  computeGamificationAnalytics,
  createInitialAiUsageLedger,
  createInitialGamificationState,
  createInitialSubscriptionState,
  hasEntitlement,
  recordAiUsage,
  recordGamifiedLearningActivity,
  resetAiUsagePeriodsIfNeeded,
  resolveEffectiveTier,
  transitionSubscriptionLifecycle,
} from './subscriptionEngine';
import { createInitialProfile } from './learningEngine';
import { MasteryEvidenceRecord } from '../types/gamification';

/* ==================== 1. XP ECONOMY & ANTI-FARMING ==================== */

test('XP Economy applies exact base values, quality & difficulty multipliers, and rounding', () => {
  assert.equal(XP_BASE_VALUES.lesson, 10);
  assert.equal(XP_BASE_VALUES.vocabulary_practice, 5);
  assert.equal(XP_BASE_VALUES.grammar_exercise, 8);
  assert.equal(XP_BASE_VALUES.listening_exercise, 10);
  assert.equal(XP_BASE_VALUES.sentence_formation, 12);
  assert.equal(XP_BASE_VALUES.contextual_challenge, 15);
  assert.equal(XP_BASE_VALUES.speaking_exercise, 15);
  assert.equal(XP_BASE_VALUES.conversation, 20);
  assert.equal(XP_BASE_VALUES.revision_session, 8);
  assert.equal(XP_BASE_VALUES.daily_goal_bonus, 10);

  // Incomplete always yields 0 XP
  assert.equal(
    calculateActivityXp({
      activityType: 'sentence_formation',
      quality: 'incomplete',
      difficulty: 'advanced',
    }).finalXp,
    0
  );

  // Sentence Formation (12) * excellent (1.1) * challenging (1.2) = 15.84 -> 16
  assert.equal(
    calculateActivityXp({
      activityType: 'sentence_formation',
      quality: 'excellent',
      difficulty: 'challenging',
    }).finalXp,
    16
  );

  // Conversation (20) * strong (1.0) * advanced (1.4) = 28
  assert.equal(
    calculateActivityXp({
      activityType: 'conversation',
      quality: 'strong',
      difficulty: 'advanced',
    }).finalXp,
    28
  );

  // Vocabulary practice (5) * weak (0.5) * easy (0.8) = 2
  assert.equal(
    calculateActivityXp({
      activityType: 'vocabulary_practice',
      quality: 'weak',
      difficulty: 'easy',
    }).finalXp,
    2
  );
});

test('Anti-farming repeat scaling reduces XP on identical repeats while idempotency blocks duplicates', () => {
  assert.equal(getRepeatMultiplier(0), 1.0);
  assert.equal(getRepeatMultiplier(1), 0.5);
  assert.equal(getRepeatMultiplier(2), 0.25);
  assert.equal(getRepeatMultiplier(3), 0.1);
  assert.equal(getRepeatMultiplier(15), 0.1);

  let totalXp = 0;
  let repeatLog: Record<string, { count: number; lastDateKey: string }> = {};
  let keys: string[] = [];
  let txs: any[] = [];

  // 1st completion of lesson:10 -> 10 XP
  const r1 = applyXpTransaction({
    currentTotalXp: totalXp,
    exerciseRepeatLog: repeatLog,
    processedIdempotencyKeys: keys,
    existingTransactions: txs,
    input: {
      activityType: 'lesson',
      quality: 'strong',
      difficulty: 'normal',
      exerciseKey: 'unit-1:step-1',
      idempotencyKey: 'tx-1',
    },
    localDateKey: '2026-04-01',
  });
  assert.equal(r1.duplicate, false);
  assert.equal(r1.transaction?.finalXp, 10);
  totalXp = r1.nextTotalXp;
  repeatLog = r1.nextExerciseRepeatLog;
  keys = r1.nextProcessedIdempotencyKeys;
  txs = r1.nextTransactions;

  // Duplicate idempotencyKey -> 0 extra XP
  const rDup = applyXpTransaction({
    currentTotalXp: totalXp,
    exerciseRepeatLog: repeatLog,
    processedIdempotencyKeys: keys,
    existingTransactions: txs,
    input: {
      activityType: 'lesson',
      quality: 'strong',
      difficulty: 'normal',
      exerciseKey: 'unit-1:step-1',
      idempotencyKey: 'tx-1',
    },
    localDateKey: '2026-04-01',
  });
  assert.equal(rDup.duplicate, true);
  assert.equal(rDup.nextTotalXp, 10);

  // 2nd completion of same exercise -> 50% (5 XP)
  const r2 = applyXpTransaction({
    currentTotalXp: totalXp,
    exerciseRepeatLog: repeatLog,
    processedIdempotencyKeys: keys,
    existingTransactions: txs,
    input: {
      activityType: 'lesson',
      quality: 'strong',
      difficulty: 'normal',
      exerciseKey: 'unit-1:step-1',
      idempotencyKey: 'tx-2',
    },
    localDateKey: '2026-04-01',
  });
  assert.equal(r2.transaction?.finalXp, 5);

  // Distinct exercise earns full 100% XP independently
  const rOther = applyXpTransaction({
    currentTotalXp: r2.nextTotalXp,
    exerciseRepeatLog: r2.nextExerciseRepeatLog,
    processedIdempotencyKeys: r2.nextProcessedIdempotencyKeys,
    existingTransactions: r2.nextTransactions,
    input: {
      activityType: 'lesson',
      quality: 'strong',
      difficulty: 'normal',
      exerciseKey: 'unit-1:step-2',
      idempotencyKey: 'tx-3',
    },
    localDateKey: '2026-04-01',
  });
  assert.equal(rOther.transaction?.finalXp, 10);
});

/* ==================== 2. 100-LEVEL PROGRESSION MATH ==================== */

test('100-level progression follows exact formula nextLevelXp(L)=100+25*(L-1) and handles multi-level jumps', () => {
  assert.equal(getXpRequiredForNextLevel(1), 100);
  assert.equal(getXpRequiredForNextLevel(2), 125);
  assert.equal(getXpRequiredForNextLevel(3), 150);
  assert.equal(getXpRequiredForNextLevel(99), 2550);
  assert.equal(getXpRequiredForNextLevel(100), 0);

  assert.equal(getCumulativeXpForLevel(1), 0);
  assert.equal(getCumulativeXpForLevel(2), 100);
  assert.equal(getCumulativeXpForLevel(3), 225);
  assert.equal(getCumulativeXpForLevel(4), 375);
  assert.equal(getCumulativeXpForLevel(5), 550);
  assert.equal(getCumulativeXpForLevel(10), 1800);
  assert.equal(getCumulativeXpForLevel(100), 131175);

  // Multi-level jump L1 (0 XP) -> L5 (560 XP)
  const jump = detectLevelUp(0, 560);
  assert.ok(jump);
  assert.equal(jump.previousLevel, 1);
  assert.equal(jump.newLevel, 5);
  assert.equal(jump.levelsGained, 4);

  // Max level cap at 100
  const maxSnap = calculateLevelProgress(999999);
  assert.equal(maxSnap.level, 100);
  assert.equal(maxSnap.isMaxLevel, true);
  assert.equal(maxSnap.progressPercent, 100);
});

/* ==================== 3. INDEPENDENT 8-SKILL MASTERY FORMULAS ==================== */

test('Mastery enforces minimum evidence gate and computes exact Part 4 weighted formulas', () => {
  // Insufficient evidence (< 3 observations) -> null + "Not enough evidence"
  const sparse = evaluateSkillMastery('vocabulary', [
    {
      id: '1',
      skillId: 'vocabulary',
      componentKey: 'recognition',
      score: 100,
      assisted: false,
      occurredAtIso: '2026-04-01T10:00:00Z',
    },
  ]);
  assert.equal(sparse.hasEnoughEvidence, false);
  assert.equal(sparse.score, null);
  assert.equal(sparse.bandLabel, 'Not enough evidence');

  // Exact Vocabulary Formula: 0.15*80 + 0.25*90 + 0.25*70 + 0.25*60 + 0.10*100 = 12 + 22.5 + 17.5 + 15 + 10 = 77
  const vocabEvidence: MasteryEvidenceRecord[] = [
    { id: 'v1', skillId: 'vocabulary', componentKey: 'recognition', score: 80, assisted: false, occurredAtIso: '2026-04-01T10:00:00Z' },
    { id: 'v2', skillId: 'vocabulary', componentKey: 'active_recall', score: 90, assisted: false, occurredAtIso: '2026-04-01T10:01:00Z' },
    { id: 'v3', skillId: 'vocabulary', componentKey: 'contextual_usage', score: 70, assisted: false, occurredAtIso: '2026-04-01T10:02:00Z' },
    { id: 'v4', skillId: 'vocabulary', componentKey: 'delayed_retention', score: 60, assisted: false, occurredAtIso: '2026-04-02T10:03:00Z' },
    { id: 'v5', skillId: 'vocabulary', componentKey: 'listening_recognition', score: 100, assisted: false, occurredAtIso: '2026-04-02T10:04:00Z' },
  ];
  const vocabSummary = evaluateSkillMastery('vocabulary', vocabEvidence);
  assert.equal(vocabSummary.hasEnoughEvidence, true);
  assert.equal(vocabSummary.score, 77);
  assert.equal(vocabSummary.band, 'strong');

  // Exact Sentence Formation Formula: 0.15*100 + 0.20*90 + 0.20*80 + 0.15*100 + 0.20*95 + 0.10*90 = 15+18+16+15+19+9 = 92 (Mastered)
  const sfEvidence: MasteryEvidenceRecord[] = [
    { id: 's1', skillId: 'sentence_formation', componentKey: 'word_selection', score: 100, assisted: false, occurredAtIso: '2026-04-01T10:00:00Z' },
    { id: 's2', skillId: 'sentence_formation', componentKey: 'word_order', score: 90, assisted: false, occurredAtIso: '2026-04-01T10:01:00Z' },
    { id: 's3', skillId: 'sentence_formation', componentKey: 'grammar_accuracy', score: 80, assisted: false, occurredAtIso: '2026-04-01T10:02:00Z' },
    { id: 's4', skillId: 'sentence_formation', componentKey: 'meaning_accuracy', score: 100, assisted: false, occurredAtIso: '2026-04-01T10:03:00Z' },
    { id: 's5', skillId: 'sentence_formation', componentKey: 'independent_formation', score: 95, assisted: false, occurredAtIso: '2026-04-01T10:04:00Z' },
    { id: 's6', skillId: 'sentence_formation', componentKey: 'contextual_appropriateness', score: 90, assisted: false, occurredAtIso: '2026-04-01T10:05:00Z' },
  ];
  const sfSummary = evaluateSkillMastery('sentence_formation', sfEvidence);
  assert.equal(sfSummary.score, 92);
  assert.equal(sfSummary.band, 'mastered');

  // Assisted-only evidence can NEVER exceed Developing (59)
  const assistedOnly = evaluateSkillMastery('listening', [
    { id: 'l1', skillId: 'listening', componentKey: 'word_recognition', score: 100, assisted: true, occurredAtIso: '2026-04-01T10:00:00Z' },
    { id: 'l2', skillId: 'listening', componentKey: 'phrase_comprehension', score: 100, assisted: true, occurredAtIso: '2026-04-01T10:01:00Z' },
    { id: 'l3', skillId: 'listening', componentKey: 'sentence_comprehension', score: 100, assisted: true, occurredAtIso: '2026-04-01T10:02:00Z' },
    { id: 'l4', skillId: 'listening', componentKey: 'meaning_interpretation', score: 100, assisted: true, occurredAtIso: '2026-04-01T10:03:00Z' },
    { id: 'l5', skillId: 'listening', componentKey: 'delayed_recognition', score: 100, assisted: true, occurredAtIso: '2026-04-01T10:04:00Z' },
  ]);
  assert.ok((assistedOnly.score ?? 100) <= 59);
  assert.equal(assistedOnly.band, 'developing');

  const all8 = evaluateAllSkillsMastery([...vocabEvidence, ...sfEvidence]);
  assert.equal(Object.keys(all8.summaries).length, 8);
  assert.equal(all8.skillsWithEvidenceCount, 2);
});

/* ==================== 4. SPACED REPETITION INTERVALS ==================== */

test('Spaced repetition advances on delayed independent recall and shortens on failure', () => {
  const day0 = '2026-04-01T09:00:00Z';
  const item1 = updateRevisionScheduleItem({
    itemId: 'w-mizu',
    label: 'water',
    japanese: 'みず',
    romaji: 'mizu',
    english: 'water',
    itemType: 'vocabulary',
    success: true,
    assisted: false,
    nowIso: day0,
  });
  assert.equal(item1.intervalDays, 1);

  // Delayed independent recall after 2 days -> extends to 3 days
  const item2 = updateRevisionScheduleItem({
    existing: item1,
    itemId: 'w-mizu',
    label: 'water',
    japanese: 'みず',
    romaji: 'mizu',
    english: 'water',
    itemType: 'vocabulary',
    success: true,
    assisted: false,
    nowIso: '2026-04-03T10:00:00Z',
  });
  assert.equal(item2.intervalDays, 3);
  assert.equal(item2.lastRecallDelayed, true);

  // Failed recall immediately shortens interval to 0 days (due today)
  const item3 = updateRevisionScheduleItem({
    existing: item2,
    itemId: 'w-mizu',
    label: 'water',
    japanese: 'みず',
    romaji: 'mizu',
    english: 'water',
    itemType: 'vocabulary',
    success: false,
    nowIso: '2026-04-06T12:00:00Z',
  });
  assert.equal(item3.intervalDays, 0);
  const due = getDueRevisionItems({ 'w-mizu': item3 }, '2026-04-06T12:05:00Z');
  assert.equal(due.length, 1);
});

/* ==================== 5. TIMEZONE, DST STREAKS & OUTLIER-PROOF ADAPTIVE GOALS ==================== */

test('Local-calendar streaks handle timezones, DST transitions, freezes, and duplicate-day protection', () => {
  // Same UTC instant is different local calendar dates in Los Angeles vs Tokyo/Kolkata
  const instant = '2026-04-02T01:30:00Z';
  assert.equal(getLocalDateKey(instant, 'America/Los_Angeles'), '2026-04-01');
  assert.equal(getLocalDateKey(instant, 'Asia/Kolkata'), '2026-04-02');

  // US DST Spring-Forward (2026-03-08 is a 23h day) & Fall-Back (2026-11-01 is a 25h day)
  assert.equal(getCalendarDayDiff('2026-03-07', '2026-03-08'), 1);
  assert.equal(getCalendarDayDiff('2026-03-08', '2026-03-09'), 1);
  assert.equal(getCalendarDayDiff('2026-11-01', '2026-11-02'), 1);

  let streak = {
    timezone: 'America/Los_Angeles',
    currentStreakDays: 0,
    longestStreakDays: 0,
    lastQualifyingDateKey: '',
    freezesAvailable: 1,
    maxFreezes: 2,
    frozenDateKeys: [] as string[],
    unlockedMilestones: [] as number[],
    totalActiveDays: 0,
  };

  // Day 1
  streak = recordQualifyingStreakActivity(streak, '2026-03-07').nextStreak;
  assert.equal(streak.currentStreakDays, 1);
  // Duplicate same-day activity -> no double count
  streak = recordQualifyingStreakActivity(streak, '2026-03-07').nextStreak;
  assert.equal(streak.currentStreakDays, 1);
  // Day 2 across DST spring-forward
  streak = recordQualifyingStreakActivity(streak, '2026-03-08').nextStreak;
  assert.equal(streak.currentStreakDays, 2);
  // Skip 2026-03-09 (1 missed day) -> uses 1 free freeze automatically on 2026-03-10!
  const freezeRes = recordQualifyingStreakActivity(streak, '2026-03-10');
  assert.equal(freezeRes.usedFreezeForDate, '2026-03-09');
  assert.equal(freezeRes.nextStreak.currentStreakDays, 3);
  assert.equal(freezeRes.nextStreak.freezesAvailable, 0);
  assert.ok(freezeRes.newMilestones.includes(3));

  // Missing 2 days with 0 freezes resets current streak but keeps longestStreakDays=3
  const syncedAfterGap = syncStreakStatus(freezeRes.nextStreak, '2026-03-13');
  assert.equal(syncedAfterGap.currentStreakDays, 0);
  assert.equal(syncedAfterGap.longestStreakDays, 3);
});

test('Adaptive goal recommendation uses 14-day median and ignores outlier binge days', () => {
  const history: Record<string, any> = {
    '2026-04-01': { dateKey: '2026-04-01', xpEarned: 20, qualifyingActivities: 2, dailyGoalTarget: 40, dailyGoalMet: false, dailyGoalBonusAwarded: false },
    '2026-04-02': { dateKey: '2026-04-02', xpEarned: 22, qualifyingActivities: 2, dailyGoalTarget: 40, dailyGoalMet: false, dailyGoalBonusAwarded: false },
    '2026-04-03': { dateKey: '2026-04-03', xpEarned: 18, qualifyingActivities: 1, dailyGoalTarget: 40, dailyGoalMet: false, dailyGoalBonusAwarded: false },
    '2026-04-04': { dateKey: '2026-04-04', xpEarned: 24, qualifyingActivities: 2, dailyGoalTarget: 40, dailyGoalMet: false, dailyGoalBonusAwarded: false },
    // Huge single-day binge outlier
    '2026-04-05': { dateKey: '2026-04-05', xpEarned: 480, qualifyingActivities: 20, dailyGoalTarget: 40, dailyGoalMet: true, dailyGoalBonusAwarded: true },
  };
  const rec = computeAdaptiveGoalRecommendation(history, '2026-04-06');
  assert.equal(rec.recommendedDailyTier, 'relaxed');
  assert.equal(rec.recent14DayMedianXp, 22);
});

/* ==================== 6. ACHIEVEMENTS, QUESTS, COINS & LEADERBOARD ==================== */

test('All 10 achievement categories exist; coins enforce non-negative balance & cosmetic-only shop', () => {
  const categories = new Set(ACHIEVEMENT_CATALOG.map((a) => a.category));
  assert.equal(categories.size, 10);
  assert.ok(COSMETIC_CATALOG.every((c) => ['avatar_frame', 'profile_theme', 'celebration_effect'].includes(c.slot)));

  const emptyWallet = createInitialGamificationState().wallet;
  const failBuy = purchaseCosmeticItem(emptyWallet, 'frame-indigo-wave');
  assert.equal(failBuy.purchased, false);

  const earn1 = applyCoinTransaction(emptyWallet, {
    idempotencyKey: 'earn-1',
    type: 'earn',
    amount: 20,
    reason: 'Weekly goal',
  });
  // Duplicate earn idempotency check
  const earnDup = applyCoinTransaction(earn1.wallet, {
    idempotencyKey: 'earn-1',
    type: 'earn',
    amount: 20,
    reason: 'Weekly goal',
  });
  assert.equal(earnDup.duplicate, true);
  assert.equal(earnDup.wallet.balance, 20);

  const buyOk = purchaseCosmeticItem(earn1.wallet, 'frame-indigo-wave');
  assert.equal(buyOk.purchased, true);
  assert.equal(buyOk.wallet.balance, 5);
  assert.equal(buyOk.wallet.equippedCosmetics.avatar_frame, 'frame-indigo-wave');
});

test('Leaderboard respects opt-out and protects user privacy (no emails)', () => {
  const state = createInitialGamificationState();
  const optedInBoard = buildWeeklyLeaderboard({
    state,
    userId: 'u-1',
    displayName: 'taro@example.com',
    todayDateKey: '2026-04-01',
    peerEntries: [],
    viewMode: 'weekly_xp',
  });
  assert.equal(optedInBoard.entries.length, 1);
  assert.equal(optedInBoard.entries[0].displayName, 'taro'); // Email domain stripped!

  const optedOutState = {
    ...state,
    leaderboardPrefs: { ...state.leaderboardPrefs, optedIn: false },
  };
  const optedOutBoard = buildWeeklyLeaderboard({
    state: optedOutState,
    userId: 'u-1',
    displayName: 'Taro',
    todayDateKey: '2026-04-01',
    peerEntries: [],
    viewMode: 'weekly_xp',
  });
  assert.equal(optedOutBoard.entries.length, 0);
  assert.equal(optedOutBoard.currentUserRank, null);
});

/* ==================== 7. SUBSCRIPTIONS & AI USAGE QUOTAS ==================== */

test('Subscription lifecycle handles trials, upgrades, downgrades, past_due, canceled, expired, refunded & restore', () => {
  const t0 = '2026-04-01T10:00:00Z';
  let sub = createInitialSubscriptionState(t0);
  assert.equal(resolveEffectiveTier(sub, t0), 'free');
  assert.equal(hasEntitlement(sub, 'core_lessons', t0), true);
  assert.equal(hasEntitlement(sub, 'ai_voice_tutor', t0), false);

  // Start 7-day Pro trial
  sub = transitionSubscriptionLifecycle(sub, { type: 'start_trial', targetTier: 'pro', trialDays: 7 }, t0);
  assert.equal(resolveEffectiveTier(sub, '2026-04-05T10:00:00Z'), 'pro');
  assert.equal(hasEntitlement(sub, 'priority_ai_voice', '2026-04-05T10:00:00Z'), true);
  // After trial expires -> gracefully reverts to free
  assert.equal(resolveEffectiveTier(sub, '2026-04-12T10:00:00Z'), 'free');

  // Upgrade to Plus annual
  sub = transitionSubscriptionLifecycle(sub, { type: 'change_plan', targetTier: 'plus', billingInterval: 'annual' }, t0);
  assert.equal(resolveEffectiveTier(sub, t0), 'plus');
  assert.equal(hasEntitlement(sub, 'deep_mastery_analytics', t0), true);

  // Cancel at period end -> keeps Plus until period ends, then reverts to Free
  sub = transitionSubscriptionLifecycle(sub, { type: 'cancel', immediate: false }, t0);
  assert.equal(resolveEffectiveTier(sub, '2026-05-01T10:00:00Z'), 'plus');
  assert.equal(resolveEffectiveTier(sub, '2027-06-01T10:00:00Z'), 'free');

  // Past due -> paid entitlements suspended, core Free preserved
  sub = transitionSubscriptionLifecycle(sub, { type: 'mark_past_due' }, t0);
  assert.equal(resolveEffectiveTier(sub, t0), 'free');
  assert.equal(hasEntitlement(sub, 'core_lessons', t0), true);

  // Restore -> regains Plus
  sub = transitionSubscriptionLifecycle(sub, { type: 'restore', targetTier: 'plus' }, t0);
  assert.equal(resolveEffectiveTier(sub, t0), 'plus');

  // Refund -> immediately revokes paid entitlements
  sub = transitionSubscriptionLifecycle(sub, { type: 'refund' }, t0);
  assert.equal(resolveEffectiveTier(sub, t0), 'free');
});

test('AI usage accounting enforces daily/monthly quotas, resets periods, and preserves non-AI learning', () => {
  const freeSub = createInitialSubscriptionState('2026-04-01T08:00:00Z');
  let ledger = createInitialAiUsageLedger('2026-04-01', '2026-04-01T08:00:00Z');

  // Exhaust Free daily text quota (10)
  const limit = SUBSCRIPTION_PLANS.free.aiAllowances.dailyTextInteractions;
  for (let i = 0; i < limit; i++) {
    const check = checkAiQuota({ subscription: freeSub, ledger, kind: 'text_interaction', dayKey: '2026-04-01' });
    assert.equal(check.allowed, true);
    ledger = recordAiUsage({ ledger, kind: 'text_interaction', amount: 1, dayKey: '2026-04-01' });
  }

  const blocked = checkAiQuota({ subscription: freeSub, ledger, kind: 'text_interaction', dayKey: '2026-04-01' });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.nonAiLearningAvailable, true);
  assert.ok(ledger.estimatedMonthlyCostInr > 0);

  // Next day resets daily counter while retaining monthly counter
  const nextDayLedger = resetAiUsagePeriodsIfNeeded(ledger, '2026-04-02');
  assert.equal(nextDayLedger.dailyTextInteractions, 0);
  assert.equal(nextDayLedger.monthlyTextInteractions, limit);

  // Next month resets monthly counter and cost
  const nextMonthLedger = resetAiUsagePeriodsIfNeeded(ledger, '2026-05-01');
  assert.equal(nextMonthLedger.monthlyTextInteractions, 0);
  assert.equal(nextMonthLedger.estimatedMonthlyCostInr, 0);
});

/* ==================== 8. ALL 8 LEARNER PERSONAS END-TO-END ==================== */

test('Persona verification: existing saved user, mistake-prone learner, and repeat farmer behave accurately', () => {
  // Persona 2: Existing saved learner -> preserves XP, streak, units cleanly
  const existingProfile = {
    ...createInitialProfile({ hasCompletedOnboarding: true }),
    totalXp: 380,
    streakDays: 5,
    completedUnitIds: ['unit-1-basics', 'unit-2-food'],
    masteredWordIds: ['w1', 'w2', 'w3'],
  };
  const migrated = createInitialGamificationState(existingProfile, 'Asia/Kolkata', '2026-04-01T10:00:00Z');
  assert.equal(migrated.totalXp, 380);
  assert.equal(migrated.level, 4); // L4 threshold is 375
  assert.equal(migrated.streak.currentStreakDays, 5);
  assert.equal(migrated.activityCounts.unitsCompleted, 2);

  // Persona 7: Learner making frequent mistakes -> XP never decreases, never blocked
  let mistakeState = createInitialGamificationState(null, 'Asia/Kolkata', '2026-04-01T10:00:00Z');
  const m1 = recordGamifiedLearningActivity(mistakeState, {
    xpInput: {
      activityType: 'sentence_formation',
      quality: 'weak',
      difficulty: 'normal',
      exerciseKey: 'sf-1',
      idempotencyKey: 'm-1',
    },
    nowIso: '2026-04-01T10:05:00Z',
  });
  assert.ok(m1.xpAwarded > 0);
  assert.ok(m1.nextState.totalXp >= mistakeState.totalXp);

  // Persona 8: Repeat farmer repeating the same easy exercise 4 times -> diminishing XP & unique-exercise quest stays at 1/3!
  let farmer = createInitialGamificationState(null, 'Asia/Kolkata', '2026-04-01T10:00:00Z');
  const awards: number[] = [];
  for (let i = 0; i < 4; i++) {
    const step = recordGamifiedLearningActivity(farmer, {
      xpInput: {
        activityType: 'vocabulary_practice',
        quality: 'strong',
        difficulty: 'easy',
        exerciseKey: 'easy-word-konnichiwa',
        idempotencyKey: `farm-${i}`,
      },
      nowIso: `2026-04-01T10:0${i}:00Z`,
    });
    awards.push(step.xpAwarded);
    farmer = step.nextState;
  }
  // 5 * 1.0 * 0.8 = 4 -> 2 -> 1 -> 0
  assert.deepEqual(awards, [4, 2, 1, 0]);
  const uniqueQuest = farmer.quests.find((q) => q.metricKey === 'unique_exercises');
  assert.ok(uniqueQuest);
  assert.equal(uniqueQuest.progress, 1); // Repeated identical exercise only counts ONCE!
  assert.equal(uniqueQuest.completed, false);

  // Completing 3 distinct exercises completes the quest and allows idempotent reward claim
  for (const ex of ['distinct-2', 'distinct-3']) {
    farmer = recordGamifiedLearningActivity(farmer, {
      xpInput: {
        activityType: 'lesson',
        quality: 'strong',
        difficulty: 'normal',
        exerciseKey: ex,
        idempotencyKey: `distinct-${ex}`,
      },
      nowIso: '2026-04-01T10:20:00Z',
    }).nextState;
  }
  const doneQuest = farmer.quests.find((q) => q.metricKey === 'unique_exercises')!;
  assert.equal(doneQuest.completed, true);
  const claim1 = claimQuestReward(farmer, doneQuest.id);
  assert.equal(claim1.claimed, true);
  assert.ok(claim1.coinsAwarded > 0);
  // Double-claim prevented
  const claim2 = claimQuestReward(claim1.nextState, doneQuest.id);
  assert.equal(claim2.claimed, false);

  const analytics = computeGamificationAnalytics(claim1.nextState, '2026-04-01T10:25:00Z');
  assert.equal(analytics.businessAndAi.effectiveTier, 'free');
  assert.ok(analytics.engagement.activeDaysRecorded >= 1);
});
