import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialProfile } from './learningEngine';
import { LearnerProfile } from '../types/nami';
import {
  BADGE_CATALOG,
  evaluateAllBadges,
  detectNewlyUnlockedBadges,
  applyNewBadgeUnlocks,
  getNextClosestBadges,
  getBadgeSummaryStats,
} from './badgeEngine';

function makeProfile(overrides: Partial<LearnerProfile> = {}): LearnerProfile {
  return {
    ...createInitialProfile({ targetLanguage: 'ja' }),
    expressions: [],
    totalXp: 0,
    dailyXp: 0,
    streakDays: 1,
    masteredWordIds: [],
    completedUnitIds: [],
    completedScenarioIds: [],
    sentenceDrillsCompleted: 0,
    unlockedBadgeIds: [],
    badgeUnlockedAt: {},
    ...overrides,
  };
}

test('BADGE_CATALOG includes First Week Streak, 100 Words Mastered, Conversation Pro, and balanced milestones', () => {
  const titles = BADGE_CATALOG.map((b) => b.title);
  assert.ok(titles.includes('First Week Streak'));
  assert.ok(titles.includes('100 Words Mastered'));
  assert.ok(titles.includes('Conversation Pro'));
  assert.ok(BADGE_CATALOG.length >= 8);

  for (const badge of BADGE_CATALOG) {
    assert.ok(badge.japaneseTitle.length > 0);
    assert.ok(badge.sealKanji.length === 1);
    assert.ok(badge.xpBonus > 0);
  }
});

test('Fresh beginner profile starts with 0 unlocked badges and honest progress bars', () => {
  const fresh = createInitialProfile({ targetLanguage: 'ja' });

  const evaluated = evaluateAllBadges(fresh);
  const unlocked = evaluated.filter((b) => b.isUnlocked);
  assert.equal(unlocked.length, 0);

  const weekStreak = evaluated.find((b) => b.id === 'first-week-streak')!;
  assert.equal(weekStreak.current, 1);
  assert.equal(weekStreak.target, 7);
  assert.equal(weekStreak.isUnlocked, false);

  const words100 = evaluated.find((b) => b.id === 'words-mastered-100')!;
  assert.equal(words100.current, 0);
  assert.equal(words100.target, 100);
  assert.equal(words100.isUnlocked, false);

  const convoPro = evaluated.find((b) => b.id === 'conversation-pro')!;
  assert.equal(convoPro.current, 0);
  assert.equal(convoPro.target, 3);
  assert.equal(convoPro.isUnlocked, false);
});

test('applyNewBadgeUnlocks unlocks First Words Spark idempotently without double-awarding XP', () => {
  const profile = makeProfile({
    totalXp: 10,
    dailyXp: 10,
    masteredWordIds: ['w-konnichiwa'],
  });

  const firstPass = applyNewBadgeUnlocks(profile, '2026-11-29T10:00:00.000Z');
  assert.equal(firstPass.newlyUnlocked.length, 1);
  assert.equal(firstPass.newlyUnlocked[0].id, 'first-words-spark');
  assert.equal(firstPass.updatedProfile.totalXp, 25); // 10 + 15 XP bonus
  assert.equal(
    firstPass.updatedProfile.badgeUnlockedAt?.['first-words-spark'],
    '2026-11-29T10:00:00.000Z'
  );

  // Calling again does not re-unlock or double-award XP
  const secondPass = applyNewBadgeUnlocks(firstPass.updatedProfile);
  assert.equal(secondPass.newlyUnlocked.length, 0);
  assert.equal(secondPass.updatedProfile.totalXp, 25);
});

test('First Week Streak, 100 Words Mastered, and Conversation Pro unlock accurately when milestones are reached', () => {
  const hundredWordIds = Array.from({ length: 100 }, (_, i) => `word-${i + 1}`);
  const veteranProfile = makeProfile({
    totalXp: 520,
    streakDays: 7,
    masteredWordIds: hundredWordIds,
    completedUnitIds: ['unit-1-basics'],
    completedScenarioIds: ['unit-1-basics', 'unit-2-cafe', 'unit-3-pointing'],
    sentenceDrillsCompleted: 6,
  });

  const newlyUnlocked = detectNewlyUnlockedBadges(veteranProfile);
  const unlockedIds = newlyUnlocked.map((b) => b.id);

  assert.ok(unlockedIds.includes('first-week-streak'));
  assert.ok(unlockedIds.includes('words-mastered-100'));
  assert.ok(unlockedIds.includes('conversation-pro'));
  assert.ok(unlockedIds.includes('sentence-architect'));
  assert.ok(unlockedIds.includes('first-unit-complete'));
  assert.ok(unlockedIds.includes('xp-scholar-500'));

  const applied = applyNewBadgeUnlocks(veteranProfile);
  const summary = getBadgeSummaryStats(applied.updatedProfile);
  assert.equal(summary.unlockedCount, BADGE_CATALOG.length);
  assert.equal(summary.completionPercent, 100);
  assert.ok(summary.bonusXpEarned > 400);
});

test('getNextClosestBadges ranks closest-to-completion locked badges first', () => {
  const midProfile = makeProfile({
    totalXp: 30,
    streakDays: 5, // 5/7 = 71% toward First Week Streak
    completedScenarioIds: ['unit-1-basics', 'unit-2-cafe'], // 2/3 = 67% toward Conversation Pro
    sentenceDrillsCompleted: 1, // 1/5 = 20%
    unlockedBadgeIds: ['first-words-spark', 'streak-3-days'],
  });

  const next = getNextClosestBadges(midProfile, 2);
  assert.equal(next.length, 2);
  assert.equal(next[0].id, 'first-week-streak');
  assert.equal(next[1].id, 'conversation-pro');
});
