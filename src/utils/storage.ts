import { LearnerProfile } from '../types/nami';
import { createInitialProfile } from '../engine/learningEngine';
import {
  getScopedStorageKey,
  syncDailyStreakAndXp,
} from '../engine/accountEngine';

const LEGACY_STORAGE_KEY = 'nami_jp_profile_v3';

function hydrateParsedProfile(parsed: Partial<LearnerProfile>): LearnerProfile {
  const base = createInitialProfile({
    hasCompletedOnboarding: Boolean(parsed.hasCompletedOnboarding),
    targetLanguage: parsed.targetLanguage || 'ja',
    familiarLanguage: parsed.familiarLanguage || 'en',
    experienceStage: parsed.experienceStage || 'complete_beginner',
  });

  const hydrated: LearnerProfile = {
    ...base,
    ...parsed,
    hasCompletedOnboarding: Boolean(parsed.hasCompletedOnboarding),
    totalXp: typeof parsed.totalXp === 'number' ? parsed.totalXp : 0,
    dailyXp: typeof parsed.dailyXp === 'number' ? parsed.dailyXp : 0,
    dailyGoalXp: typeof parsed.dailyGoalXp === 'number' ? parsed.dailyGoalXp : 50,
    streakDays: typeof parsed.streakDays === 'number' ? parsed.streakDays : 0,
    lastActiveDate:
      typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
    hearts: typeof parsed.hearts === 'number' ? parsed.hearts : 5,
    maxHearts: typeof parsed.maxHearts === 'number' ? parsed.maxHearts : 5,
    completedUnitIds: Array.isArray(parsed.completedUnitIds)
      ? parsed.completedUnitIds
      : [],
    unlockedUnitIds:
      Array.isArray(parsed.unlockedUnitIds) && parsed.unlockedUnitIds.length > 0
        ? parsed.unlockedUnitIds
        : ['unit-1-basics'],
    masteredWordIds: Array.isArray(parsed.masteredWordIds)
      ? parsed.masteredWordIds
      : [],
    activeUnitId:
      typeof parsed.activeUnitId === 'string'
        ? parsed.activeUnitId
        : 'unit-1-basics',
    unitStepProgress:
      parsed.unitStepProgress && typeof parsed.unitStepProgress === 'object'
        ? parsed.unitStepProgress
        : {},
    unlockedBadgeIds: Array.isArray(parsed.unlockedBadgeIds)
      ? parsed.unlockedBadgeIds
      : [],
    badgeUnlockedAt:
      parsed.badgeUnlockedAt && typeof parsed.badgeUnlockedAt === 'object'
        ? parsed.badgeUnlockedAt
        : {},
    sentenceDrillsCompleted:
      typeof parsed.sentenceDrillsCompleted === 'number'
        ? parsed.sentenceDrillsCompleted
        : 0,
    completedScenarioIds: Array.isArray(parsed.completedScenarioIds)
      ? parsed.completedScenarioIds
      : [],
    conversationTurnsCompleted:
      typeof parsed.conversationTurnsCompleted === 'number'
        ? parsed.conversationTurnsCompleted
        : 0,
  };

  return syncDailyStreakAndXp(hydrated);
}

export function createFreshLearnerProfile(
  hasCompletedOnboarding = false
): LearnerProfile {
  return {
    ...createInitialProfile({
      hasCompletedOnboarding,
      targetLanguage: 'ja',
      familiarLanguage: 'en',
      experienceStage: 'complete_beginner',
    }),
    streakDays: 0,
    lastActiveDate: '',
    sessionLogs: [],
  };
}

/**
 * Loads a profile strictly scoped to a specific user ID (or 'guest' for local preview).
 * Never shares state across distinct users.
 */
export function loadScopedLearnerProfile(
  userId: string,
  defaultOnboardingComplete = false
): LearnerProfile {
  try {
    const key = getScopedStorageKey(userId);
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LearnerProfile>;
      if (parsed && parsed.targetLanguage && Array.isArray(parsed.expressions)) {
        return hydrateParsedProfile(parsed);
      }
    }
  } catch {
    // Ignore storage read errors in restricted environments
  }

  return createFreshLearnerProfile(defaultOnboardingComplete);
}

/**
 * Saves a profile strictly under a user-scoped key.
 */
export function saveScopedLearnerProfile(
  userId: string,
  profile: LearnerProfile
): void {
  try {
    const key = getScopedStorageKey(userId);
    window.localStorage.setItem(key, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

/**
 * Clears cached profile data for a specific user ID (and removes legacy un-scoped key).
 */
export function clearScopedLearnerProfile(userId: string): void {
  try {
    window.localStorage.removeItem(getScopedStorageKey(userId));
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Reads any guest preview profile without creating one.
 */
export function peekGuestPreviewProfile(): LearnerProfile | null {
  try {
    const raw = window.localStorage.getItem(getScopedStorageKey('guest'));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LearnerProfile>;
    if (parsed && parsed.targetLanguage && Array.isArray(parsed.expressions)) {
      return hydrateParsedProfile(parsed);
    }
  } catch {
    // Ignore
  }
  return null;
}

// Backwards-compatible guest helpers
export function loadLearnerProfile(): LearnerProfile {
  return loadScopedLearnerProfile('guest', false);
}

export function saveLearnerProfile(profile: LearnerProfile): void {
  saveScopedLearnerProfile('guest', profile);
}

export function clearLearnerProfileData(
  userId = 'guest',
  preserveOnboarding = true
): LearnerProfile {
  clearScopedLearnerProfile(userId);
  const fresh = createFreshLearnerProfile(preserveOnboarding);
  saveScopedLearnerProfile(userId, fresh);
  return fresh;
}
