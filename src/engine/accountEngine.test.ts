import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createInitialProfile } from './learningEngine';
import { applyNewBadgeUnlocks } from './badgeEngine';
import {
  getLocalDateKey,
  syncDailyStreakAndXp,
  recordLearningActivityDate,
  applyPlacementStageToProfile,
  getScopedStorageKey,
  sanitizeLearnerProfilePayload,
} from './accountEngine';

test('getLocalDateKey formats YYYY-MM-DD cleanly', () => {
  const key = getLocalDateKey(new Date(2026, 11, 4, 9, 30, 0));
  assert.equal(key, '2026-12-04');
});

test('Streak increments across 7 consecutive calendar days and unlocks First Week Streak', () => {
  let profile = createInitialProfile({ targetLanguage: 'ja' });
  profile = { ...profile, streakDays: 0, dailyXp: 0, totalXp: 0, lastActiveDate: '' };

  for (let day = 1; day <= 7; day++) {
    const date = new Date(2026, 11, day, 10, 0, 0);
    const updated = recordLearningActivityDate(
      profile,
      {
        ...profile,
        totalXp: profile.totalXp + 15,
        dailyXp: profile.dailyXp + 15,
      },
      date
    );
    assert.equal(updated.streakDays, day);
    assert.equal(updated.dailyXp, 15);
    assert.equal(updated.lastActiveDate, `2026-12-0${day}`);
    profile = updated;
  }

  const badgeResult = applyNewBadgeUnlocks(profile);
  const unlockedIds = badgeResult.newlyUnlocked.map((b) => b.id);
  assert.ok(unlockedIds.includes('streak-3-days'));
  assert.ok(unlockedIds.includes('first-week-streak'));
});

test('syncDailyStreakAndXp resets dailyXp on next day and resets missed streaks after 2+ days', () => {
  const base = {
    ...createInitialProfile({ targetLanguage: 'ja' }),
    streakDays: 4,
    dailyXp: 45,
    totalXp: 200,
    lastActiveDate: '2026-12-01',
  };

  // Next morning (Dec 2): dailyXp resets to 0, streak remains alive at 4 awaiting today's lesson
  const nextDay = syncDailyStreakAndXp(base, new Date(2026, 11, 2, 8, 0, 0));
  assert.equal(nextDay.dailyXp, 0);
  assert.equal(nextDay.streakDays, 4);

  // Missed Dec 2 and opened on Dec 3: streak resets to 0 and dailyXp to 0
  const missedDay = syncDailyStreakAndXp(base, new Date(2026, 11, 3, 8, 0, 0));
  assert.equal(missedDay.dailyXp, 0);
  assert.equal(missedDay.streakDays, 0);

  // Completing an activity on Dec 3 starts a fresh 1-day streak
  const restarted = recordLearningActivityDate(
    base,
    { ...base, totalXp: 215, dailyXp: 15 },
    new Date(2026, 11, 3, 9, 0, 0)
  );
  assert.equal(restarted.streakDays, 1);
  assert.equal(restarted.dailyXp, 15);
  assert.equal(restarted.lastActiveDate, '2026-12-03');
});

test('applyPlacementStageToProfile unlocks appropriate starting units without wiping progress', () => {
  const fresh = createInitialProfile({ targetLanguage: 'ja', hasCompletedOnboarding: false });
  const placed = applyPlacementStageToProfile(fresh, {
    familiarLanguage: 'en',
    experienceStage: 'conversational_foundation',
    dailyGoalXp: 100,
  });

  assert.equal(placed.hasCompletedOnboarding, true);
  assert.equal(placed.dailyGoalXp, 100);
  assert.equal(placed.inputComplexityScore, 3);
  assert.ok(placed.unlockedUnitIds.includes('unit-1-basics'));
  assert.ok(placed.unlockedUnitIds.includes('unit-2-cafe'));
  assert.ok(placed.unlockedUnitIds.includes('unit-3-pointing'));
});

test('Scoped storage keys strictly isolate independent users', () => {
  const keyA = getScopedStorageKey('uid_alice_123');
  const keyB = getScopedStorageKey('uid_bob_456');
  const keyGuest = getScopedStorageKey('guest');
  assert.notEqual(keyA, keyB);
  assert.notEqual(keyA, keyGuest);
  assert.notEqual(keyB, keyGuest);
});

test('sanitizeLearnerProfilePayload matches every required key in firebase-blueprint.json and enforces bounds', () => {
  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
  );
  const requiredKeys: string[] = blueprint.entities.LearnerProfileDoc.required.filter(
    (k: string) => k !== 'createdAt' && k !== 'updatedAt'
  );

  const dirtyProfile = {
    ...createInitialProfile({ targetLanguage: 'ja' }),
    totalXp: 999999999,
    dailyGoalXp: 9999,
    masteredWordIds: Array.from({ length: 600 }, (_, i) => `w-${i}`),
    lastActiveDate: 'invalid-date',
  };

  const payload = sanitizeLearnerProfilePayload(dirtyProfile, 'user_test_uid_1');
  for (const key of requiredKeys) {
    assert.ok(key in payload, `Sanitized payload missing required key: ${key}`);
  }
  assert.equal(payload.userId, 'user_test_uid_1');
  assert.equal(payload.totalXp, 10_000_000);
  assert.equal(payload.dailyGoalXp, 500);
  assert.equal((payload.masteredWordIds as string[]).length, 500);
  assert.equal(payload.lastActiveDate, '');
});
