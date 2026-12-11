/**
 * NAMI Complete Gamification, Progression, Mastery & Subscription Type System
 */

export type XpActivityType =
  | 'lesson'
  | 'vocabulary_practice'
  | 'grammar_exercise'
  | 'listening_exercise'
  | 'sentence_formation'
  | 'contextual_challenge'
  | 'speaking_exercise'
  | 'conversation'
  | 'revision_session'
  | 'daily_goal_bonus';

export type PerformanceQuality =
  | 'incomplete'
  | 'weak'
  | 'satisfactory'
  | 'strong'
  | 'excellent';

export type ExerciseDifficulty =
  | 'easy'
  | 'normal'
  | 'challenging'
  | 'advanced';

export interface XpCalculationInput {
  activityType: XpActivityType;
  quality: PerformanceQuality;
  difficulty: ExerciseDifficulty;
  /** Unique exercise/item key for anti-farming repeat detection (e.g. "unit-1:step-2") */
  exerciseKey: string;
  /** Unique client/server idempotency key to prevent duplicate XP awards */
  idempotencyKey: string;
  /** Optional unit or scenario reference */
  sourceRef?: string;
  /** Whether this activity counts toward streaks & goals (always false for bonus/passive views) */
  isQualifyingLearningActivity?: boolean;
  /** Timestamp ISO string (defaults to now) */
  occurredAtIso?: string;
}

export interface XpTransaction {
  id: string;
  idempotencyKey: string;
  activityType: XpActivityType;
  exerciseKey: string;
  sourceRef?: string;
  baseXp: number;
  quality: PerformanceQuality;
  qualityMultiplier: number;
  difficulty: ExerciseDifficulty;
  difficultyMultiplier: number;
  repeatCountPrior: number;
  repeatMultiplier: number;
  finalXp: number;
  isQualifyingLearningActivity: boolean;
  occurredAtIso: string;
  localDateKey: string;
  serverVerified?: boolean;
  receiptSignature?: string;
}

export interface LevelProgressSnapshot {
  level: number;
  maxLevel: number;
  rankTitle: string;
  totalXp: number;
  currentLevelFloorXp: number;
  nextLevelThresholdXp: number;
  xpIntoCurrentLevel: number;
  xpNeededForNextLevel: number;
  xpRemainingToNextLevel: number;
  progressPercent: number;
  isMaxLevel: boolean;
}

export interface LevelUpEvent {
  previousLevel: number;
  newLevel: number;
  levelsGained: number;
  rankTitle: string;
  totalXp: number;
  occurredAtIso: string;
}

/* ==================== INDEPENDENT 8-SKILL MASTERY ==================== */

export type MasterySkillId =
  | 'vocabulary'
  | 'grammar'
  | 'listening'
  | 'reading'
  | 'sentence_formation'
  | 'speaking'
  | 'writing'
  | 'conversation';

export type MasteryBand =
  | 'insufficient_evidence'
  | 'introduced'
  | 'developing'
  | 'practicing'
  | 'strong'
  | 'mastered';

export interface MasteryEvidenceRecord {
  id: string;
  skillId: MasterySkillId;
  /** Component key specific to the skill formula (e.g. 'recognition', 'activeRecall', 'wordOrder') */
  componentKey: string;
  /** Normalized performance score 0..100 */
  score: number;
  /** Whether hints/scaffolds were used */
  assisted: boolean;
  /** True if tested after >= 24h retention gap */
  isDelayedRecall?: boolean;
  /** Related word/pattern/scenario ID */
  itemId?: string;
  occurredAtIso: string;
}

export interface SkillComponentBreakdown {
  key: string;
  label: string;
  weight: number;
  score: number;
  evidenceCount: number;
  independentCount: number;
}

export interface SkillMasterySummary {
  skillId: MasterySkillId;
  label: string;
  japaneseLabel: string;
  romajiLabel: string;
  score: number | null; // null when insufficient evidence
  band: MasteryBand;
  bandLabel: string;
  hasEnoughEvidence: boolean;
  totalEvidenceCount: number;
  minEvidenceRequired: number;
  independentEvidenceCount: number;
  assistedEvidenceCount: number;
  confidencePercent: number; // 0..100
  components: SkillComponentBreakdown[];
  lastUpdatedIso: string | null;
}

export interface EightSkillMasteryState {
  evidenceLog: MasteryEvidenceRecord[];
  summaries: Record<MasterySkillId, SkillMasterySummary>;
  overallDemonstratedScore: number | null;
  skillsWithEvidenceCount: number;
}

/* ==================== SPACED REPETITION REVISION ==================== */

export interface RevisionScheduleItem {
  itemId: string;
  label: string;
  japanese: string;
  romaji: string;
  english: string;
  itemType: 'vocabulary' | 'grammar' | 'sentence_pattern' | 'expression';
  firstExposedAtIso: string;
  lastReviewedAtIso: string;
  nextDueAtIso: string;
  intervalIndex: number; // Index into [0, 1, 3, 7, 14, 30, 60]
  intervalDays: number;
  successCount: number;
  errorCount: number;
  consecutiveSuccesses: number;
  recallConfidence: number; // 0..100
  lastRecallDelayed: boolean;
}

/* ==================== GOALS & STREAKS ==================== */

export type DailyGoalTier = 'relaxed' | 'regular' | 'intensive';
export type WeeklyGoalTier = 'starter' | 'regular' | 'advanced';

export interface DailyActivityRecord {
  dateKey: string; // YYYY-MM-DD in learner's local timezone
  xpEarned: number;
  qualifyingActivities: number;
  dailyGoalTarget: number;
  dailyGoalMet: boolean;
  dailyGoalBonusAwarded: boolean;
  freezeUsed?: boolean;
}

export interface AdaptiveGoalRecommendation {
  recommendedDailyTier: DailyGoalTier;
  recommendedDailyXp: number;
  reason: string;
  recent14DayMedianXp: number;
  activeDaysInLast14: number;
}

export interface GoalState {
  dailyTier: DailyGoalTier;
  dailyXpTarget: number;
  weeklyTier: WeeklyGoalTier;
  weeklyXpTarget: number;
  monthlyActiveDaysTarget: number;
  monthlyXpTarget: number;
  monthlyUnitsTarget: number;
  currentWeekKey: string; // YYYY-Www
  weeklyGoalBonusClaimedWeeks: string[];
  monthlyMilestoneClaimedMonths: string[];
  dailyHistory: Record<string, DailyActivityRecord>; // dateKey -> record
}

export interface StreakState {
  timezone: string; // IANA timezone e.g. 'Asia/Kolkata', 'America/Los_Angeles'
  currentStreakDays: number;
  longestStreakDays: number;
  lastQualifyingDateKey: string; // YYYY-MM-DD or ''
  freezesAvailable: number;
  maxFreezes: number;
  frozenDateKeys: string[];
  unlockedMilestones: number[]; // subset of [3, 7, 14, 30, 60, 100, 365]
  totalActiveDays: number;
}

/* ==================== ACHIEVEMENTS & QUESTS ==================== */

export type AchievementCategory =
  | 'consistency'
  | 'vocabulary'
  | 'grammar'
  | 'listening'
  | 'reading'
  | 'sentence_formation'
  | 'speaking'
  | 'communication'
  | 'curriculum'
  | 'mastery';

export type AchievementRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface AchievementDefinition {
  id: string;
  category: AchievementCategory;
  rarity: AchievementRarity;
  title: string;
  japaneseTitle: string;
  romajiTitle: string;
  description: string;
  howToEarn: string;
  target: number;
  unitLabel: string;
  xpReward: number;
  coinReward: number;
}

export interface AchievementProgressRecord {
  id: string;
  category: AchievementCategory;
  rarity: AchievementRarity;
  title: string;
  japaneseTitle: string;
  romajiTitle: string;
  description: string;
  howToEarn: string;
  current: number;
  target: number;
  unitLabel: string;
  percent: number;
  xpReward: number;
  coinReward: number;
  unlocked: boolean;
  unlockedAtIso?: string;
}

export type QuestCadence = 'daily' | 'weekly' | 'special';

export type QuestMetricKey =
  | 'qualifying_activities'
  | 'daily_xp'
  | 'sentence_formation_count'
  | 'listening_count'
  | 'revision_count'
  | 'unique_exercises'
  | 'weekly_active_days'
  | 'weekly_xp'
  | 'conversation_count'
  | 'units_completed';

export interface QuestRecord {
  id: string;
  cadence: QuestCadence;
  periodKey: string; // YYYY-MM-DD for daily, YYYY-Www for weekly, 'lifetime' for special
  title: string;
  description: string;
  metricKey: QuestMetricKey;
  progress: number;
  target: number;
  xpReward: number;
  coinReward: number;
  requiresUniqueExercises: boolean;
  completed: boolean;
  rewardClaimed: boolean;
  completedAtIso?: string;
  claimedAtIso?: string;
}

/* ==================== NAMI COINS & COSMETICS ==================== */

export type CosmeticSlot = 'avatar_frame' | 'profile_theme' | 'celebration_effect';

export interface CosmeticItem {
  id: string;
  slot: CosmeticSlot;
  name: string;
  japaneseName: string;
  romajiName: string;
  description: string;
  costCoins: number;
  previewAccent: string;
}

export interface CoinTransaction {
  id: string;
  idempotencyKey: string;
  type: 'earn' | 'spend';
  amount: number;
  reason: string;
  sourceId?: string;
  balanceAfter: number;
  occurredAtIso: string;
}

export interface CoinWalletState {
  balance: number;
  lifetimeEarned: number;
  lifetimeSpent: number;
  ownedCosmeticIds: string[];
  equippedCosmetics: Partial<Record<CosmeticSlot, string>>;
  transactions: CoinTransaction[];
}

/* ==================== LEADERBOARD ==================== */

export type LeaderboardViewMode = 'weekly_xp' | 'consistency' | 'friends';

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  initials: string;
  avatarFrameId?: string;
  weeklyXp: number;
  activeDaysThisWeek: number;
  currentStreak: number;
  level: number;
  isCurrentUser?: boolean;
  isFriend?: boolean;
}

export interface LeaderboardPreferences {
  optedIn: boolean;
  displayNameOverride: string;
  friendIds: string[];
}

/* ==================== SUBSCRIPTIONS & AI USAGE ==================== */

export type SubscriptionTierId = 'free' | 'plus' | 'pro';
export type BillingInterval = 'monthly' | 'annual';
export type SubscriptionStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'expired'
  | 'refunded';

export type FeatureEntitlementKey =
  | 'core_lessons'
  | 'basic_practice'
  | 'sentence_formation'
  | 'spaced_repetition'
  | 'basic_gamification'
  | 'expanded_ai_text'
  | 'ai_voice_tutor'
  | 'advanced_pronunciation_feedback'
  | 'deep_mastery_analytics'
  | 'unlimited_scenario_replays'
  | 'priority_ai_voice';

export interface SubscriptionPlanConfig {
  id: SubscriptionTierId;
  name: string;
  tagline: string;
  badge?: string;
  currency: 'INR';
  monthlyPriceInr: number;
  annualPriceInr: number;
  annualSavingsPercent: number;
  aiAllowances: {
    dailyTextInteractions: number;
    monthlyTextInteractions: number;
    dailyVoiceInteractions: number;
    monthlyVoiceInteractions: number;
    monthlySttMinutes: number;
    monthlyAudioMinutes: number;
  };
  entitlements: FeatureEntitlementKey[];
  highlights: string[];
}

export interface SubscriptionEventLog {
  id: string;
  eventType:
    | 'initialized'
    | 'upgraded'
    | 'downgraded'
    | 'trial_started'
    | 'payment_past_due'
    | 'canceled'
    | 'expired'
    | 'refunded'
    | 'restored';
  fromTier: SubscriptionTierId;
  toTier: SubscriptionTierId;
  statusAfter: SubscriptionStatus;
  billingInterval: BillingInterval;
  note: string;
  occurredAtIso: string;
}

export interface SubscriptionState {
  tier: SubscriptionTierId;
  status: SubscriptionStatus;
  billingInterval: BillingInterval;
  provider: 'none' | 'sandbox_test_gateway' | 'razorpay' | 'stripe';
  currentPeriodStartIso: string;
  currentPeriodEndIso: string | null;
  cancelAtPeriodEnd: boolean;
  trialEndsAtIso: string | null;
  lastVerifiedAtIso: string;
  entitlementSignature?: string;
  events: SubscriptionEventLog[];
}

export type AiUsageKind = 'text_interaction' | 'voice_interaction' | 'stt_seconds' | 'audio_seconds';

export interface AiUsageLedger {
  dayKey: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  dailyTextInteractions: number;
  monthlyTextInteractions: number;
  dailyVoiceInteractions: number;
  monthlyVoiceInteractions: number;
  monthlySttSeconds: number;
  monthlyAudioSeconds: number;
  estimatedMonthlyCostInr: number;
  estimatedMonthlyCostUsd: number;
  totalLifetimeRequests: number;
  lastUpdatedIso: string;
}

export interface AiQuotaCheckResult {
  allowed: boolean;
  effectiveTier: SubscriptionTierId;
  kind: AiUsageKind;
  remainingDaily: number | null;
  remainingMonthly: number;
  limitDaily: number | null;
  limitMonthly: number;
  reason?: string;
  nonAiLearningAvailable: true;
}

/* ==================== UNIFIED LEARNER GAMIFICATION STATE ==================== */

export interface LearnerGamificationState {
  version: number;
  totalXp: number;
  /** Map of exerciseKey -> { count, lastCompletedDateKey } for anti-farming repeat scaling */
  exerciseRepeatLog: Record<string, { count: number; lastDateKey: string }>;
  xpTransactions: XpTransaction[];
  processedIdempotencyKeys: string[];
  level: number;
  lastLevelUpEvent: LevelUpEvent | null;
  mastery: EightSkillMasteryState;
  revisionItems: Record<string, RevisionScheduleItem>;
  goals: GoalState;
  streak: StreakState;
  unlockedAchievementIds: string[];
  achievementUnlockedAt: Record<string, string>;
  quests: QuestRecord[];
  wallet: CoinWalletState;
  leaderboardPrefs: LeaderboardPreferences;
  subscription: SubscriptionState;
  aiUsage: AiUsageLedger;
  activityCounts: {
    lessonsCompleted: number;
    vocabPracticeCompleted: number;
    grammarCompleted: number;
    listeningCompleted: number;
    readingCompleted: number;
    sentenceFormationCompleted: number;
    speakingCompleted: number;
    conversationsCompleted: number;
    revisionsCompleted: number;
    unitsCompleted: number;
  };
  updatedAtMs: number;
}
