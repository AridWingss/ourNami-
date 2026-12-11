import { LearnerProfile } from '../types/nami';

export type BadgeCategory = 'streak' | 'mastery' | 'conversation' | 'fluency';
export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'platinum';

export type BadgeIconKey =
  | 'spark'
  | 'flame_bronze'
  | 'flame_gold'
  | 'words_silver'
  | 'words_platinum'
  | 'sentences'
  | 'torii'
  | 'conversation'
  | 'scholar';

export type BadgeActionTarget = 'home' | 'review' | 'explore' | 'session';

export interface BadgeProgressSnapshot {
  current: number;
  target: number;
  unitLabel: string;
}

export interface BadgeDefinition {
  id: string;
  title: string;
  japaneseTitle: string;
  romajiTitle: string;
  sealKanji: string;
  category: BadgeCategory;
  tier: BadgeTier;
  iconKey: BadgeIconKey;
  description: string;
  howToEarn: string;
  xpBonus: number;
  actionTarget: BadgeActionTarget;
  actionLabel: string;
  evaluate: (profile: LearnerProfile) => BadgeProgressSnapshot;
}

export interface EvaluatedBadge extends BadgeDefinition {
  current: number;
  target: number;
  unitLabel: string;
  percent: number;
  isUnlocked: boolean;
  unlockedAt?: string;
}

/**
 * Counts unique words and mastered/reused expressions for vocabulary mastery badges.
 */
export function countMasteredVocabulary(profile: LearnerProfile): number {
  const masteredWordCount = new Set(profile.masteredWordIds || []).size;
  const seedPrefix = `${profile.targetLanguage}-exp-0-`;
  const masteredExpressionCount = (profile.expressions || []).filter((exp) => {
    if (exp.id.startsWith(seedPrefix) && exp.stage !== 'spontaneous') {
      return false;
    }
    return (
      exp.stage === 'reused_in_context' ||
      exp.stage === 'spontaneous' ||
      exp.reuseCount > 0
    );
  }).length;
  return masteredWordCount + masteredExpressionCount;
}

/**
 * Counts completed real-life Japanese conversation scenarios.
 */
export function countCompletedConversations(profile: LearnerProfile): number {
  const scenarioCount = new Set(profile.completedScenarioIds || []).size;
  const conversationSessions = (profile.sessionLogs || []).filter(
    (log) => log.mode === 'conversation' && log.turnsCompleted >= 2
  ).length;
  return Math.max(scenarioCount, conversationSessions);
}

export const BADGE_CATALOG: BadgeDefinition[] = [
  {
    id: 'first-words-spark',
    title: 'First Words Spark',
    japaneseTitle: 'はじめの一歩',
    romajiTitle: 'Hajime no ippo',
    sealKanji: '歩',
    category: 'mastery',
    tier: 'bronze',
    iconKey: 'spark',
    description: 'Master your first Japanese word or earn your first 10 XP.',
    howToEarn: 'Complete any quiz card, lesson step, or sentence drill.',
    xpBonus: 15,
    actionTarget: 'review',
    actionLabel: 'Quick Word Quiz',
    evaluate: (profile) => ({
      current: Math.min(
        1,
        (profile.masteredWordIds?.length || 0) > 0 || (profile.totalXp || 0) >= 10
          ? 1
          : 0
      ),
      target: 1,
      unitLabel: 'milestone',
    }),
  },
  {
    id: 'streak-3-days',
    title: '3-Day Momentum',
    japaneseTitle: '三日坊主卒業',
    romajiTitle: 'Mikka bōzu sotsugyō',
    sealKanji: '火',
    category: 'streak',
    tier: 'bronze',
    iconKey: 'flame_bronze',
    description: 'Keep your Japanese habit alive for 3 consecutive days.',
    howToEarn: 'Practice at least one lesson or drill 3 days in a row.',
    xpBonus: 25,
    actionTarget: 'home',
    actionLabel: 'Continue Path',
    evaluate: (profile) => ({
      current: Math.max(0, profile.streakDays || 0),
      target: 3,
      unitLabel: 'days',
    }),
  },
  {
    id: 'first-week-streak',
    title: 'First Week Streak',
    japaneseTitle: '七日連続',
    romajiTitle: 'Nanoka renzoku',
    sealKanji: '七',
    category: 'streak',
    tier: 'gold',
    iconKey: 'flame_gold',
    description: 'Practice Japanese for 7 straight days without missing a beat.',
    howToEarn: 'Reach a 7-day learning streak across lessons, drills, or quizzes.',
    xpBonus: 75,
    actionTarget: 'home',
    actionLabel: 'Build Streak',
    evaluate: (profile) => ({
      current: Math.max(0, profile.streakDays || 0),
      target: 7,
      unitLabel: 'days',
    }),
  },
  {
    id: 'word-collector-12',
    title: 'Word Collector',
    japaneseTitle: '言葉あつめ',
    romajiTitle: 'Kotoba atsume',
    sealKanji: '語',
    category: 'mastery',
    tier: 'silver',
    iconKey: 'words_silver',
    description: 'Master 12 essential Japanese words across your units.',
    howToEarn: 'Learn and quiz words in Lessons or the Practice Hub.',
    xpBonus: 40,
    actionTarget: 'review',
    actionLabel: 'Practice Words',
    evaluate: (profile) => ({
      current: countMasteredVocabulary(profile),
      target: 12,
      unitLabel: 'words',
    }),
  },
  {
    id: 'words-mastered-100',
    title: '100 Words Mastered',
    japaneseTitle: '百語達人',
    romajiTitle: 'Hyakugo tatsujin',
    sealKanji: '百',
    category: 'mastery',
    tier: 'platinum',
    iconKey: 'words_platinum',
    description: 'Build a strong foundation by mastering 100 Japanese words & expressions.',
    howToEarn: 'Keep mastering unit words, practice quizzes, and contextual expressions.',
    xpBonus: 150,
    actionTarget: 'review',
    actionLabel: 'Grow Vocabulary',
    evaluate: (profile) => ({
      current: countMasteredVocabulary(profile),
      target: 100,
      unitLabel: 'words',
    }),
  },
  {
    id: 'sentence-architect',
    title: 'Sentence Architect',
    japaneseTitle: '文の達人',
    romajiTitle: 'Bun no tatsujin',
    sealKanji: '文',
    category: 'fluency',
    tier: 'silver',
    iconKey: 'sentences',
    description: 'Complete 5 bidirectional Japanese sentence drills.',
    howToEarn: 'Form Japanese sentences and translate to English in Sentence Drills.',
    xpBonus: 45,
    actionTarget: 'session',
    actionLabel: 'Sentence Drills',
    evaluate: (profile) => ({
      current: Math.max(0, profile.sentenceDrillsCompleted || 0),
      target: 5,
      unitLabel: 'drills',
    }),
  },
  {
    id: 'first-unit-complete',
    title: 'Tokyo Starter',
    japaneseTitle: '初級クリア',
    romajiTitle: 'Shokyū kuria',
    sealKanji: '初',
    category: 'fluency',
    tier: 'bronze',
    iconKey: 'torii',
    description: 'Finish your first complete Japanese learning unit.',
    howToEarn: 'Complete all steps in Unit 1: First Words.',
    xpBonus: 35,
    actionTarget: 'home',
    actionLabel: 'Play Unit 1',
    evaluate: (profile) => ({
      current: (profile.completedUnitIds || []).length,
      target: 1,
      unitLabel: 'unit',
    }),
  },
  {
    id: 'conversation-pro',
    title: 'Conversation Pro',
    japaneseTitle: '会話のプロ',
    romajiTitle: 'Kaiwa no puro',
    sealKanji: '話',
    category: 'conversation',
    tier: 'gold',
    iconKey: 'conversation',
    description: 'Navigate 3 real-life Japanese situational conversations with confidence.',
    howToEarn: 'Complete 3 interactive roleplay stories in the Scenarios tab.',
    xpBonus: 80,
    actionTarget: 'explore',
    actionLabel: 'Open Scenarios',
    evaluate: (profile) => ({
      current: countCompletedConversations(profile),
      target: 3,
      unitLabel: 'scenarios',
    }),
  },
  {
    id: 'xp-scholar-500',
    title: '500 XP Scholar',
    japaneseTitle: '努力の証',
    romajiTitle: 'Doryoku no akashi',
    sealKanji: '学',
    category: 'fluency',
    tier: 'gold',
    iconKey: 'scholar',
    description: 'Accumulate 500 total XP across lessons, drills, and scenarios.',
    howToEarn: 'Keep earning XP from lessons, practice quizzes, and daily streaks.',
    xpBonus: 60,
    actionTarget: 'home',
    actionLabel: 'Earn XP',
    evaluate: (profile) => ({
      current: Math.max(0, profile.totalXp || 0),
      target: 500,
      unitLabel: 'XP',
    }),
  },
];

export function evaluateAllBadges(profile: LearnerProfile): EvaluatedBadge[] {
  const unlockedSet = new Set(profile.unlockedBadgeIds || []);
  const unlockedTimestamps = profile.badgeUnlockedAt || {};

  return BADGE_CATALOG.map((badge) => {
    const progress = badge.evaluate(profile);
    const metCondition = progress.current >= progress.target;
    const isUnlocked = unlockedSet.has(badge.id) || metCondition;
    const clampedCurrent = isUnlocked
      ? Math.max(progress.current, progress.target)
      : Math.min(progress.current, progress.target);
    const percent = isUnlocked
      ? 100
      : Math.min(99, Math.round((clampedCurrent / Math.max(1, progress.target)) * 100));

    return {
      ...badge,
      current: clampedCurrent,
      target: progress.target,
      unitLabel: progress.unitLabel,
      percent,
      isUnlocked,
      unlockedAt: unlockedTimestamps[badge.id],
    };
  });
}

export function detectNewlyUnlockedBadges(
  profile: LearnerProfile
): BadgeDefinition[] {
  const alreadyUnlocked = new Set(profile.unlockedBadgeIds || []);
  return BADGE_CATALOG.filter((badge) => {
    if (alreadyUnlocked.has(badge.id)) return false;
    const progress = badge.evaluate(profile);
    return progress.current >= progress.target;
  });
}

/**
 * Idempotently unlocks all newly qualified badges, stamps their unlock date,
 * and adds each badge's XP bonus to totalXp and dailyXp.
 */
export function applyNewBadgeUnlocks(
  profile: LearnerProfile,
  nowIso: string = new Date().toISOString()
): { updatedProfile: LearnerProfile; newlyUnlocked: BadgeDefinition[] } {
  const newlyUnlocked = detectNewlyUnlockedBadges(profile);
  if (newlyUnlocked.length === 0) {
    return { updatedProfile: profile, newlyUnlocked: [] };
  }

  const nextUnlockedIds = Array.from(
    new Set([
      ...(profile.unlockedBadgeIds || []),
      ...newlyUnlocked.map((b) => b.id),
    ])
  );

  const nextUnlockedAt: Record<string, string> = {
    ...(profile.badgeUnlockedAt || {}),
  };
  let bonusXpTotal = 0;
  for (const badge of newlyUnlocked) {
    if (!nextUnlockedAt[badge.id]) {
      nextUnlockedAt[badge.id] = nowIso;
    }
    bonusXpTotal += badge.xpBonus;
  }

  const updatedProfile: LearnerProfile = {
    ...profile,
    unlockedBadgeIds: nextUnlockedIds,
    badgeUnlockedAt: nextUnlockedAt,
    totalXp: (profile.totalXp || 0) + bonusXpTotal,
    dailyXp: (profile.dailyXp || 0) + bonusXpTotal,
  };

  // Re-check once in case the bonus XP crossed an XP milestone (e.g. 500 XP Scholar)
  const cascadeUnlocked = detectNewlyUnlockedBadges(updatedProfile);
  if (cascadeUnlocked.length > 0) {
    const finalRes = applyNewBadgeUnlocks(updatedProfile, nowIso);
    return {
      updatedProfile: finalRes.updatedProfile,
      newlyUnlocked: [...newlyUnlocked, ...finalRes.newlyUnlocked],
    };
  }

  return { updatedProfile, newlyUnlocked };
}

/**
 * Returns the top locked badges closest to completion so the learner always sees
 * a motivating next milestone.
 */
export function getNextClosestBadges(
  profile: LearnerProfile,
  limit = 2
): EvaluatedBadge[] {
  const featuredOrder = [
    'first-words-spark',
    'first-week-streak',
    'conversation-pro',
    'words-mastered-100',
    'sentence-architect',
  ];

  const locked = evaluateAllBadges(profile).filter((b) => !b.isUnlocked);
  locked.sort((a, b) => {
    if (b.percent !== a.percent) return b.percent - a.percent;
    const aFeat = featuredOrder.indexOf(a.id);
    const bFeat = featuredOrder.indexOf(b.id);
    const aRank = aFeat === -1 ? 99 : aFeat;
    const bRank = bFeat === -1 ? 99 : bFeat;
    return aRank - bRank;
  });

  return locked.slice(0, limit);
}

export function getBadgeSummaryStats(profile: LearnerProfile): {
  unlockedCount: number;
  totalCount: number;
  completionPercent: number;
  bonusXpEarned: number;
} {
  const evaluated = evaluateAllBadges(profile);
  const unlocked = evaluated.filter((b) => b.isUnlocked);
  return {
    unlockedCount: unlocked.length,
    totalCount: evaluated.length,
    completionPercent: Math.round(
      (unlocked.length / Math.max(1, evaluated.length)) * 100
    ),
    bonusXpEarned: unlocked.reduce((acc, b) => acc + b.xpBonus, 0),
  };
}
