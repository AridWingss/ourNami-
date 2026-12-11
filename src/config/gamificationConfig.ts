import {
  AchievementDefinition,
  CosmeticItem,
  DailyGoalTier,
  ExerciseDifficulty,
  MasterySkillId,
  PerformanceQuality,
  SubscriptionPlanConfig,
  SubscriptionTierId,
  WeeklyGoalTier,
  XpActivityType,
} from '../types/gamification';

/**
 * Central Economy, Progression, Mastery, Rewards & Subscription Configuration.
 * Every numeric value, multiplier, tier price, and AI quota is configurable here —
 * never hardcoded across UI components.
 */

export const GAMIFICATION_CONFIG_VERSION = 1;

export const XP_BASE_VALUES: Record<XpActivityType, number> = {
  lesson: 10,
  vocabulary_practice: 5,
  grammar_exercise: 8,
  listening_exercise: 10,
  sentence_formation: 12,
  contextual_challenge: 15,
  speaking_exercise: 15,
  conversation: 20,
  revision_session: 8,
  daily_goal_bonus: 10,
};

export const QUALITY_MULTIPLIERS: Record<PerformanceQuality, number> = {
  incomplete: 0,
  weak: 0.5,
  satisfactory: 0.75,
  strong: 1.0,
  excellent: 1.1,
};

export const DIFFICULTY_MULTIPLIERS: Record<ExerciseDifficulty, number> = {
  easy: 0.8,
  normal: 1.0,
  challenging: 1.2,
  advanced: 1.4,
};

/**
 * Anti-farming repeat scaling:
 * 1st completion = 100%, 2nd = 50%, 3rd = 25%, 4th+ = 10%
 */
export const REPEAT_MULTIPLIER_LADDER = [1.0, 0.5, 0.25, 0.1] as const;

export const LEVEL_CONFIG = {
  minLevel: 1,
  maxLevel: 100,
  baseXpForLevel2: 100,
  incrementPerLevel: 25,
} as const;

export const LEVEL_RANK_BANDS: Array<{
  minLevel: number;
  maxLevel: number;
  title: string;
  japanese: string;
  romaji: string;
}> = [
  { minLevel: 1, maxLevel: 4, title: 'Curious Ripple', japanese: 'さざなみ', romaji: 'Sazanami' },
  { minLevel: 5, maxLevel: 9, title: 'Steady Current', japanese: 'ながれ', romaji: 'Nagare' },
  { minLevel: 10, maxLevel: 19, title: 'Rising Tide', japanese: 'しおみち', romaji: 'Shiomichi' },
  { minLevel: 20, maxLevel: 34, title: 'Harbor Navigator', japanese: 'こうかいし', romaji: 'Kōkaishi' },
  { minLevel: 35, maxLevel: 49, title: 'Clear Horizon', japanese: 'すいへいせん', romaji: 'Suiheisen' },
  { minLevel: 50, maxLevel: 74, title: 'Deep Ocean Guide', japanese: 'うみのあんない', romaji: 'Umi no annai' },
  { minLevel: 75, maxLevel: 99, title: 'Grand Wave Voyager', japanese: 'おおなみ', romaji: 'Ōnami' },
  { minLevel: 100, maxLevel: 100, title: 'Nami Centurion', japanese: 'ひゃくのなみ', romaji: 'Hyaku no nami' },
];

export const DAILY_GOAL_PRESETS: Record<
  DailyGoalTier,
  { tier: DailyGoalTier; label: string; xpTarget: number; description: string }
> = {
  relaxed: {
    tier: 'relaxed',
    label: 'Relaxed',
    xpTarget: 20,
    description: 'About 5 minutes a day — gentle, sustainable momentum.',
  },
  regular: {
    tier: 'regular',
    label: 'Regular',
    xpTarget: 40,
    description: '10–15 minutes a day — steady vocabulary and sentence growth.',
  },
  intensive: {
    tier: 'intensive',
    label: 'Intensive',
    xpTarget: 60,
    description: '20+ minutes a day — deeper recall, listening, and expression.',
  },
};

export const WEEKLY_GOAL_PRESETS: Record<
  WeeklyGoalTier,
  { tier: WeeklyGoalTier; label: string; xpTarget: number; description: string }
> = {
  starter: {
    tier: 'starter',
    label: 'Starter',
    xpTarget: 150,
    description: 'Consistent weekly habit without pressure.',
  },
  regular: {
    tier: 'regular',
    label: 'Regular',
    xpTarget: 300,
    description: 'Balanced weekly progression across lessons & practice.',
  },
  advanced: {
    tier: 'advanced',
    label: 'Advanced',
    xpTarget: 450,
    description: 'Dedicated weekly training across all skills.',
  },
};

export const MONTHLY_MILESTONE_DEFAULTS = {
  activeDaysTarget: 15,
  xpTarget: 1200,
  unitsTarget: 2,
  bonusXp: 50,
  bonusCoins: 25,
} as const;

export const STREAK_CONFIG = {
  milestones: [3, 7, 14, 30, 60, 100, 365] as const,
  initialFreezes: 1,
  maxFreezes: 2,
  /** Earn 1 free streak freeze for every 7-day consistency milestone (never sold for cash) */
  freezeEarnIntervalDays: 7,
  defaultTimezone: 'Asia/Kolkata',
} as const;

/**
 * Independent 8-Skill Mastery Formula Weights & Evidence Gates (Part 4)
 */
export interface SkillFormulaDefinition {
  skillId: MasterySkillId;
  label: string;
  japaneseLabel: string;
  romajiLabel: string;
  minEvidenceRequired: number;
  components: Array<{
    key: string;
    label: string;
    weight: number;
  }>;
}

export const MASTERY_SKILL_DEFINITIONS: Record<
  MasterySkillId,
  SkillFormulaDefinition
> = {
  vocabulary: {
    skillId: 'vocabulary',
    label: 'Vocabulary',
    japaneseLabel: 'ごい',
    romajiLabel: 'Goi',
    minEvidenceRequired: 3,
    components: [
      { key: 'recognition', label: 'Recognition', weight: 0.15 },
      { key: 'active_recall', label: 'Active Recall', weight: 0.25 },
      { key: 'contextual_usage', label: 'Contextual Usage', weight: 0.25 },
      { key: 'delayed_retention', label: 'Delayed Retention', weight: 0.25 },
      { key: 'listening_recognition', label: 'Listening Recognition', weight: 0.10 },
    ],
  },
  grammar: {
    skillId: 'grammar',
    label: 'Grammar',
    japaneseLabel: 'ぶんぽう',
    romajiLabel: 'Bunpō',
    minEvidenceRequired: 3,
    components: [
      { key: 'concept_understanding', label: 'Concept Understanding', weight: 0.15 },
      { key: 'rule_application', label: 'Rule Application', weight: 0.20 },
      { key: 'error_identification', label: 'Error Identification', weight: 0.15 },
      { key: 'sentence_application', label: 'Sentence Application', weight: 0.25 },
      { key: 'independent_production', label: 'Independent Production', weight: 0.15 },
      { key: 'delayed_retention', label: 'Delayed Retention', weight: 0.10 },
    ],
  },
  sentence_formation: {
    skillId: 'sentence_formation',
    label: 'Sentence Formation',
    japaneseLabel: 'ぶんづくり',
    romajiLabel: 'Bunzukuri',
    minEvidenceRequired: 3,
    components: [
      { key: 'word_selection', label: 'Word Selection', weight: 0.15 },
      { key: 'word_order', label: 'Word Order', weight: 0.20 },
      { key: 'grammar_accuracy', label: 'Grammar Accuracy', weight: 0.20 },
      { key: 'meaning_accuracy', label: 'Meaning Accuracy', weight: 0.15 },
      { key: 'independent_formation', label: 'Independent Formation', weight: 0.20 },
      { key: 'contextual_appropriateness', label: 'Contextual Appropriateness', weight: 0.10 },
    ],
  },
  listening: {
    skillId: 'listening',
    label: 'Listening',
    japaneseLabel: 'ちょうかい',
    romajiLabel: 'Chōkai',
    minEvidenceRequired: 3,
    components: [
      { key: 'word_recognition', label: 'Word Recognition', weight: 0.20 },
      { key: 'phrase_comprehension', label: 'Phrase Comprehension', weight: 0.20 },
      { key: 'sentence_comprehension', label: 'Sentence Comprehension', weight: 0.25 },
      { key: 'meaning_interpretation', label: 'Meaning Interpretation', weight: 0.20 },
      { key: 'delayed_recognition', label: 'Delayed Recognition', weight: 0.15 },
    ],
  },
  speaking: {
    skillId: 'speaking',
    label: 'Speaking',
    japaneseLabel: 'かいわはつわ',
    romajiLabel: 'Hatsuwa',
    minEvidenceRequired: 3,
    components: [
      { key: 'comprehensibility', label: 'Comprehensibility', weight: 0.25 },
      { key: 'grammar_control', label: 'Grammar Control', weight: 0.15 },
      { key: 'vocabulary_usage', label: 'Vocabulary Usage', weight: 0.15 },
      { key: 'fluency_flow', label: 'Fluency Flow', weight: 0.20 },
      { key: 'contextual_appropriateness', label: 'Contextual Appropriateness', weight: 0.15 },
      { key: 'independent_response', label: 'Independent Response', weight: 0.10 },
    ],
  },
  reading: {
    skillId: 'reading',
    label: 'Reading',
    japaneseLabel: 'どっかい',
    romajiLabel: 'Dokkai',
    minEvidenceRequired: 3,
    components: [
      { key: 'script_decoding', label: 'Kana & Word Decoding', weight: 0.25 },
      { key: 'phrase_meaning', label: 'Phrase Comprehension', weight: 0.25 },
      { key: 'sentence_meaning', label: 'Sentence Comprehension', weight: 0.30 },
      { key: 'delayed_reading', label: 'Delayed Reading Recall', weight: 0.20 },
    ],
  },
  writing: {
    skillId: 'writing',
    label: 'Writing',
    japaneseLabel: 'さくぶん',
    romajiLabel: 'Sakubun',
    minEvidenceRequired: 3,
    components: [
      { key: 'orthography_accuracy', label: 'Kana & Romaji Accuracy', weight: 0.25 },
      { key: 'structure_control', label: 'Sentence Structure', weight: 0.30 },
      { key: 'independent_expression', label: 'Independent Expression', weight: 0.30 },
      { key: 'contextual_fit', label: 'Contextual Clarity', weight: 0.15 },
    ],
  },
  conversation: {
    skillId: 'conversation',
    label: 'Conversation',
    japaneseLabel: 'じっせんかいわ',
    romajiLabel: 'Jissen kaiwa',
    minEvidenceRequired: 3,
    components: [
      { key: 'turn_comprehension', label: 'Turn Comprehension', weight: 0.25 },
      { key: 'natural_response', label: 'Natural Response', weight: 0.25 },
      { key: 'politeness_register', label: 'Politeness & Context', weight: 0.20 },
      { key: 'independent_exchange', label: 'Unassisted Exchange', weight: 0.30 },
    ],
  },
};

export const MASTERY_THRESHOLDS = {
  introducedMax: 39,
  developingMax: 59,
  practicingMax: 74,
  strongMax: 89,
  masteredMin: 90,
  /** Assisted attempts are softly weighted so independent ability drives high mastery */
  assistedWeightFactor: 0.72,
  independentWeightFactor: 1.0,
} as const;

export const SRS_INTERVAL_LADDER_DAYS = [0, 1, 3, 7, 14, 30, 60] as const;

/* ==================== NAMI COINS & COSMETIC REWARDS ==================== */

export const COIN_EARN_RULES = {
  dailyGoalComplete: 5,
  weeklyGoalComplete: 20,
  monthlyMilestone: 25,
  specialQuest: 10,
  dailyQuest: 5,
  weeklyQuest: 15,
  achievementByRarity: {
    common: 5,
    rare: 15,
    epic: 25,
    legendary: 30,
  },
} as const;

export const COSMETIC_CATALOG: CosmeticItem[] = [
  {
    id: 'frame-indigo-wave',
    slot: 'avatar_frame',
    name: 'Indigo Wave Ring',
    japaneseName: 'あいなみフレーム',
    romajiName: 'Ai-nami furēmu',
    description: 'Deep seigaiha indigo border around your learner avatar.',
    costCoins: 15,
    previewAccent: '#4F46E5',
  },
  {
    id: 'frame-sakura-bloom',
    slot: 'avatar_frame',
    name: 'Sakura Petal Ring',
    japaneseName: 'さくらフレーム',
    romajiName: 'Sakura furēmu',
    description: 'Soft spring blossom trim celebrating steady study habits.',
    costCoins: 30,
    previewAccent: '#F43F5E',
  },
  {
    id: 'frame-gold-kintsugi',
    slot: 'avatar_frame',
    name: 'Kintsugi Gold Seal',
    japaneseName: 'きんつぎフレーム',
    romajiName: 'Kintsugi furēmu',
    description: 'Honors mistakes turned into lasting Japanese strength.',
    costCoins: 50,
    previewAccent: '#D97706',
  },
  {
    id: 'theme-kyoto-mist',
    slot: 'profile_theme',
    name: 'Kyoto Morning Mist',
    japaneseName: 'きょうとのあさ',
    romajiName: 'Kyōto no asa',
    description: 'Calm slate-and-emerald accent header for your profile hub.',
    costCoins: 25,
    previewAccent: '#059669',
  },
  {
    id: 'theme-tokyo-dusk',
    slot: 'profile_theme',
    name: 'Tokyo Twilight Indigo',
    japaneseName: 'とうきょうのゆうぐれ',
    romajiName: 'Tōkyō no yūgure',
    description: 'Crisp indigo-violet profile banner inspired by evening lanterns.',
    costCoins: 40,
    previewAccent: '#4338CA',
  },
  {
    id: 'effect-wave-spark',
    slot: 'celebration_effect',
    name: 'Seigaiha Spark Burst',
    japaneseName: 'なみのはなび',
    romajiName: 'Nami no hanabi',
    description: 'Playful geometric wave burst on level-up celebrations.',
    costCoins: 20,
    previewAccent: '#0EA5E9',
  },
  {
    id: 'effect-lantern-glow',
    slot: 'celebration_effect',
    name: 'Festival Lantern Glow',
    japaneseName: 'まつりのあかり',
    romajiName: 'Matsuri no akari',
    description: 'Warm amber glow animation when you hit a new milestone.',
    costCoins: 35,
    previewAccent: '#F59E0B',
  },
];

/* ==================== 10-CATEGORY ACHIEVEMENTS CATALOG ==================== */

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  // 1. Consistency
  {
    id: 'ach-consistency-3',
    category: 'consistency',
    rarity: 'common',
    title: 'Three-Day Spark',
    japaneseTitle: 'みっかぼし',
    romajiTitle: 'Mikkaboshi',
    description: 'Complete qualifying Japanese practice on 3 consecutive local days.',
    howToEarn: 'Build a 3-day streak with any lesson, practice, or sentence activity.',
    target: 3,
    unitLabel: 'days',
    xpReward: 15,
    coinReward: 5,
  },
  {
    id: 'ach-consistency-14',
    category: 'consistency',
    rarity: 'rare',
    title: 'Fortnight Flow',
    japaneseTitle: 'にしゅうかん',
    romajiTitle: 'Nishūkan',
    description: 'Maintain a 14-day local-calendar study streak.',
    howToEarn: 'Complete at least one qualifying learning session for 14 days.',
    target: 14,
    unitLabel: 'days',
    xpReward: 40,
    coinReward: 15,
  },
  // 2. Vocabulary
  {
    id: 'ach-vocab-10',
    category: 'vocabulary',
    rarity: 'common',
    title: 'First Ten Words',
    japaneseTitle: 'ことばのはじめ',
    romajiTitle: 'Kotoba no hajime',
    description: 'Build active familiarity with 10 Japanese words.',
    howToEarn: 'Learn and recall 10 words across units or the Practice Hub.',
    target: 10,
    unitLabel: 'words',
    xpReward: 15,
    coinReward: 5,
  },
  {
    id: 'ach-vocab-30',
    category: 'vocabulary',
    rarity: 'rare',
    title: 'Everyday Lexicon',
    japaneseTitle: 'まいにちのごい',
    romajiTitle: 'Mainichi no goi',
    description: 'Master 30 essential Japanese words with Romaji and audio.',
    howToEarn: 'Reach 30 mastered words across lessons and spaced revision.',
    target: 30,
    unitLabel: 'words',
    xpReward: 35,
    coinReward: 15,
  },
  // 3. Grammar
  {
    id: 'ach-grammar-5',
    category: 'grammar',
    rarity: 'common',
    title: 'Particle Pathfinder',
    japaneseTitle: 'じょしのみち',
    romajiTitle: 'Joshi no michi',
    description: 'Complete 5 grammar-focused exercises or sentence structure checks.',
    howToEarn: 'Practice particles like は (wa), を (o), and です (desu) 5 times.',
    target: 5,
    unitLabel: 'exercises',
    xpReward: 20,
    coinReward: 10,
  },
  // 4. Listening
  {
    id: 'ach-listening-5',
    category: 'listening',
    rarity: 'common',
    title: 'Attentive Ear',
    japaneseTitle: 'ききとりのみみ',
    romajiTitle: 'Kikitori no mimi',
    description: 'Complete 5 Japanese listening comprehension exercises.',
    howToEarn: 'Finish 5 listening prompts in lessons or the Practice Hub.',
    target: 5,
    unitLabel: 'sessions',
    xpReward: 20,
    coinReward: 10,
  },
  // 5. Reading
  {
    id: 'ach-reading-5',
    category: 'reading',
    rarity: 'common',
    title: 'Kana Explorer',
    japaneseTitle: 'よみとりのたび',
    romajiTitle: 'Yomitori no tabi',
    description: 'Complete 5 reading & Romaji-assisted decoding activities.',
    howToEarn: 'Complete 5 reading/word-decoding rounds across units or Kana review.',
    target: 5,
    unitLabel: 'activities',
    xpReward: 20,
    coinReward: 10,
  },
  // 6. Sentence Formation
  {
    id: 'ach-sentence-5',
    category: 'sentence_formation',
    rarity: 'rare',
    title: 'Sentence Weaver',
    japaneseTitle: 'ぶんをつむぐ',
    romajiTitle: 'Bun o tsumugu',
    description: 'Form 5 complete Japanese sentences using words you already know.',
    howToEarn: 'Finish 5 Sentence Formation challenges (Core Remix or Gentle +1).',
    target: 5,
    unitLabel: 'sentences',
    xpReward: 30,
    coinReward: 15,
  },
  {
    id: 'ach-sentence-20',
    category: 'sentence_formation',
    rarity: 'epic',
    title: 'Expression Builder',
    japaneseTitle: 'ひょうげんのたくみ',
    romajiTitle: 'Hyōgen no takumi',
    description: 'Construct 20 meaningful Japanese sentences independently.',
    howToEarn: 'Complete 20 Sentence Formation exercises across your units.',
    target: 20,
    unitLabel: 'sentences',
    xpReward: 50,
    coinReward: 25,
  },
  // 7. Speaking
  {
    id: 'ach-speaking-3',
    category: 'speaking',
    rarity: 'rare',
    title: 'First Voice Out Loud',
    japaneseTitle: 'こえをだして',
    romajiTitle: 'Koe o dashite',
    description: 'Complete 3 spoken Japanese practice exercises.',
    howToEarn: 'Practice speaking Japanese phrases in lessons or the Voice Studio.',
    target: 3,
    unitLabel: 'sessions',
    xpReward: 25,
    coinReward: 15,
  },
  // 8. Communication
  {
    id: 'ach-communication-3',
    category: 'communication',
    rarity: 'epic',
    title: 'Tokyo Conversationalist',
    japaneseTitle: 'かいわのつばさ',
    romajiTitle: 'Kaiwa no tsubasa',
    description: 'Complete 3 real-life Japanese conversation scenarios.',
    howToEarn: 'Complete 3 interactive Tokyo Roleplay conversations.',
    target: 3,
    unitLabel: 'conversations',
    xpReward: 45,
    coinReward: 25,
  },
  // 9. Curriculum
  {
    id: 'ach-curriculum-1',
    category: 'curriculum',
    rarity: 'common',
    title: 'Unit 1 Graduate',
    japaneseTitle: 'しょきゅうくりあ',
    romajiTitle: 'Shokyū kuria',
    description: 'Finish your very first slow-run Japanese unit.',
    howToEarn: 'Complete all steps in Unit 1: First Words.',
    target: 1,
    unitLabel: 'unit',
    xpReward: 25,
    coinReward: 10,
  },
  {
    id: 'ach-curriculum-5',
    category: 'curriculum',
    rarity: 'epic',
    title: 'Halfway Voyager',
    japaneseTitle: 'はんぶんのたび',
    romajiTitle: 'Hanbun no tabi',
    description: 'Complete 5 full Japanese curriculum units.',
    howToEarn: 'Complete 5 units along the Nami learning path.',
    target: 5,
    unitLabel: 'units',
    xpReward: 60,
    coinReward: 25,
  },
  // 10. Mastery
  {
    id: 'ach-mastery-strong-1',
    category: 'mastery',
    rarity: 'rare',
    title: 'Demonstrated Strength',
    japaneseTitle: 'じつりょくのあかし',
    romajiTitle: 'Jitsuryoku no akashi',
    description: 'Reach Strong (75%+) demonstrated mastery in any of the 8 core skills.',
    howToEarn: 'Earn consistent independent mastery evidence to reach 75%+ in any skill.',
    target: 1,
    unitLabel: 'skill at 75%+',
    xpReward: 40,
    coinReward: 15,
  },
  {
    id: 'ach-mastery-mastered-3',
    category: 'mastery',
    rarity: 'legendary',
    title: 'True Nami Mastery',
    japaneseTitle: 'しんのたつじん',
    romajiTitle: 'Shin no tatsujin',
    description: 'Reach Mastered (90%+) demonstrated ability in 3 separate language skills.',
    howToEarn: 'Achieve 90%+ independent mastery across 3 distinct skills.',
    target: 3,
    unitLabel: 'skills at 90%+',
    xpReward: 100,
    coinReward: 30,
  },
];

/* ==================== SUBSCRIPTION TIERS & AI COST ASSUMPTIONS ==================== */

export const AI_UNIT_COST_ASSUMPTIONS = {
  inrPerUsd: 84,
  textInteractionCostUsd: 0.0018, // ~₹0.15 per structured Gemini text turn/evaluation
  voiceInteractionCostUsd: 0.0085, // ~₹0.71 per AI voice tutor turn
  sttPerMinuteCostUsd: 0.006, // ~₹0.50 per minute speech-to-text
  audioPerMinuteCostUsd: 0.004, // ~₹0.34 per minute generated audio
} as const;

export const SUBSCRIPTION_PLANS: Record<SubscriptionTierId, SubscriptionPlanConfig> = {
  free: {
    id: 'free',
    name: 'Nami Free',
    tagline: 'Complete foundational Japanese learning — forever free, no blocking hearts.',
    currency: 'INR',
    monthlyPriceInr: 0,
    annualPriceInr: 0,
    annualSavingsPercent: 0,
    aiAllowances: {
      dailyTextInteractions: 10,
      monthlyTextInteractions: 120,
      dailyVoiceInteractions: 3,
      monthlyVoiceInteractions: 30,
      monthlySttMinutes: 15,
      monthlyAudioMinutes: 30,
    },
    entitlements: [
      'core_lessons',
      'basic_practice',
      'sentence_formation',
      'spaced_repetition',
      'basic_gamification',
    ],
    highlights: [
      'All core Japanese units, Romaji support & audio pronunciation',
      'Full Practice Hub (Mastery Sprint, Speed Match, Word Vault)',
      'Sentence Formation (Core Remix & Gentle +1 Word)',
      '100-level progression, streaks, quests, badges & Nami Coins',
      '10 AI text evaluations & 3 AI voice exchanges per day',
    ],
  },
  plus: {
    id: 'plus',
    name: 'Nami Plus',
    tagline: 'Expanded AI sentence coaching, deeper mastery analytics & daily conversation practice.',
    badge: 'Most Popular',
    currency: 'INR',
    monthlyPriceInr: 169,
    annualPriceInr: 1299,
    annualSavingsPercent: 36,
    aiAllowances: {
      dailyTextInteractions: 60,
      monthlyTextInteractions: 1000,
      dailyVoiceInteractions: 15,
      monthlyVoiceInteractions: 250,
      monthlySttMinutes: 90,
      monthlyAudioMinutes: 180,
    },
    entitlements: [
      'core_lessons',
      'basic_practice',
      'sentence_formation',
      'spaced_repetition',
      'basic_gamification',
      'expanded_ai_text',
      'ai_voice_tutor',
      'deep_mastery_analytics',
      'unlimited_scenario_replays',
    ],
    highlights: [
      'Everything in Nami Free',
      '60 AI text evaluations & 15 AI voice tutor exchanges daily',
      '90 minutes/month speech transcription & spoken feedback',
      'Deep 8-skill mastery breakdowns & adaptive revision planning',
      'Unlimited Tokyo Roleplay scenario replays',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Nami Pro',
    tagline: 'High-allowance AI voice immersion, pronunciation coaching & full mastery intelligence.',
    badge: 'Best Value',
    currency: 'INR',
    monthlyPriceInr: 349,
    annualPriceInr: 2999,
    annualSavingsPercent: 28,
    aiAllowances: {
      dailyTextInteractions: 200,
      monthlyTextInteractions: 3500,
      dailyVoiceInteractions: 50,
      monthlyVoiceInteractions: 900,
      monthlySttMinutes: 300,
      monthlyAudioMinutes: 600,
    },
    entitlements: [
      'core_lessons',
      'basic_practice',
      'sentence_formation',
      'spaced_repetition',
      'basic_gamification',
      'expanded_ai_text',
      'ai_voice_tutor',
      'advanced_pronunciation_feedback',
      'deep_mastery_analytics',
      'unlimited_scenario_replays',
      'priority_ai_voice',
    ],
    highlights: [
      'Everything in Nami Plus',
      '200 AI text interactions & 50 AI voice exchanges per day',
      '300 minutes/month speech recognition & pronunciation feedback',
      'Priority AI voice tutor latency & full mastery diagnostics',
      'Transparent monthly AI allowance & usage ledger',
    ],
  },
};
