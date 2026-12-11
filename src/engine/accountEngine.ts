import {
  ExperienceStage,
  FamiliarLanguageCode,
  LearnerProfile,
  SupportedLanguageCode,
} from '../types/nami';

const ALLOWED_FAMILIAR_LANGS = new Set<FamiliarLanguageCode>([
  'en',
  'es',
  'fr',
  'de',
  'pt',
  'ja',
]);

const ALLOWED_TARGET_LANGS = new Set<SupportedLanguageCode>([
  'ja',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'ko',
]);

const ALLOWED_STAGES = new Set<ExperienceStage>([
  'complete_beginner',
  'some_familiarity',
  'conversational_foundation',
  'natural_refinement',
]);

const ALLOWED_CORRECTION = new Set(['minimal', 'balanced', 'detailed']);

const DATE_KEY_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

const STAGE_UNIT_UNLOCKS: Record<ExperienceStage, string[]> = {
  complete_beginner: ['unit-1-basics'],
  some_familiarity: ['unit-1-basics', 'unit-2-cafe'],
  conversational_foundation: ['unit-1-basics', 'unit-2-cafe', 'unit-3-pointing'],
  natural_refinement: [
    'unit-1-basics',
    'unit-2-cafe',
    'unit-3-pointing',
    'unit-4-places',
  ],
};

const STAGE_COMPLEXITY: Record<ExperienceStage, number> = {
  complete_beginner: 1,
  some_familiarity: 2,
  conversational_foundation: 3,
  natural_refinement: 4,
};

/**
 * Returns local calendar date key in YYYY-MM-DD format.
 */
export function getLocalDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Computes whole-calendar-day difference between two YYYY-MM-DD keys (toKey - fromKey).
 */
export function diffCalendarDays(fromKey: string, toKey: string): number {
  if (!DATE_KEY_PATTERN.test(fromKey) || !DATE_KEY_PATTERN.test(toKey)) {
    return 0;
  }
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

/**
 * Normalizes daily XP and streak when a learner opens NAMI on a new calendar day.
 * - Same day: keeps dailyXp and streakDays intact.
 * - Yesterday (gap === 1): resets dailyXp to 0 while keeping streakDays alive so today's first action increments it.
 * - Missed >= 2 days: resets dailyXp to 0 and streakDays to 0 until today's activity starts a fresh 1-day streak.
 */
export function syncDailyStreakAndXp(
  profile: LearnerProfile,
  now: Date = new Date()
): LearnerProfile {
  const today = getLocalDateKey(now);
  const lastActive = profile.lastActiveDate || '';

  if (!lastActive || !DATE_KEY_PATTERN.test(lastActive)) {
    return {
      ...profile,
      lastActiveDate: '',
    };
  }

  const gap = diffCalendarDays(lastActive, today);
  if (gap <= 0) {
    return profile;
  }

  if (gap === 1) {
    return {
      ...profile,
      dailyXp: 0,
    };
  }

  return {
    ...profile,
    dailyXp: 0,
    streakDays: 0,
  };
}

/**
 * Updates streakDays, dailyXp, and lastActiveDate whenever a learner performs meaningful activity
 * (earns XP, masters a word, completes a drill/unit/scenario).
 */
export function recordLearningActivityDate(
  previousProfile: LearnerProfile,
  nextProfile: LearnerProfile,
  now: Date = new Date()
): LearnerProfile {
  const today = getLocalDateKey(now);
  const xpDelta = Math.max(
    0,
    (nextProfile.totalXp || 0) - (previousProfile.totalXp || 0)
  );
  const didLearnActivity =
    xpDelta > 0 ||
    (nextProfile.masteredWordIds?.length || 0) >
      (previousProfile.masteredWordIds?.length || 0) ||
    (nextProfile.completedUnitIds?.length || 0) >
      (previousProfile.completedUnitIds?.length || 0) ||
    (nextProfile.completedScenarioIds?.length || 0) >
      (previousProfile.completedScenarioIds?.length || 0) ||
    (nextProfile.sentenceDrillsCompleted || 0) >
      (previousProfile.sentenceDrillsCompleted || 0) ||
    (nextProfile.conversationTurnsCompleted || 0) >
      (previousProfile.conversationTurnsCompleted || 0);

  if (!didLearnActivity) {
    return syncDailyStreakAndXp(nextProfile, now);
  }

  const prevDate = previousProfile.lastActiveDate || '';
  if (!prevDate || !DATE_KEY_PATTERN.test(prevDate)) {
    return {
      ...nextProfile,
      streakDays: Math.max(1, nextProfile.streakDays || 1),
      dailyXp: Math.max(xpDelta, nextProfile.dailyXp || xpDelta),
      lastActiveDate: today,
    };
  }

  const gap = diffCalendarDays(prevDate, today);
  if (gap <= 0) {
    return {
      ...nextProfile,
      streakDays: Math.max(1, previousProfile.streakDays || 1),
      lastActiveDate: today,
    };
  }

  if (gap === 1) {
    return {
      ...nextProfile,
      streakDays: Math.max(1, previousProfile.streakDays || 0) + 1,
      dailyXp: xpDelta,
      lastActiveDate: today,
    };
  }

  // Missed at least one full calendar day -> start fresh 1-day streak today
  return {
    ...nextProfile,
    streakDays: 1,
    dailyXp: xpDelta,
    lastActiveDate: today,
  };
}

/**
 * Applies onboarding or settings placement stage to a profile without erasing existing progress.
 */
export function applyPlacementStageToProfile(
  profile: LearnerProfile,
  options: {
    familiarLanguage: FamiliarLanguageCode;
    experienceStage: ExperienceStage;
    dailyGoalXp: number;
    targetLanguage?: SupportedLanguageCode;
  }
): LearnerProfile {
  const stageUnlocks =
    STAGE_UNIT_UNLOCKS[options.experienceStage] || ['unit-1-basics'];
  const mergedUnlocked = Array.from(
    new Set([...(profile.unlockedUnitIds || ['unit-1-basics']), ...stageUnlocks])
  );
  const clampedGoal = Math.min(
    500,
    Math.max(10, Math.round(options.dailyGoalXp || 50))
  );

  return {
    ...profile,
    hasCompletedOnboarding: true,
    familiarLanguage: options.familiarLanguage,
    targetLanguage: options.targetLanguage || 'ja',
    experienceStage: options.experienceStage,
    dailyGoalXp: clampedGoal,
    inputComplexityScore: STAGE_COMPLEXITY[options.experienceStage] || 1,
    unlockedUnitIds: mergedUnlocked,
    activeUnitId: profile.activeUnitId || mergedUnlocked[0] || 'unit-1-basics',
  };
}

/**
 * Builds a strictly user-scoped localStorage key so different users on the same browser never collide.
 */
export function getScopedStorageKey(userId: string): string {
  const safeId = (userId || 'guest').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return `nami_jp_profile_v4_${safeId || 'guest'}`;
}

function clampNumber(val: unknown, fallback: number, min: number, max: number): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, num));
}

function cleanString(val: unknown, fallback: string, maxLen: number): string {
  const str = typeof val === 'string' ? val : fallback;
  return str.slice(0, maxLen);
}

function cleanStringArray(arr: unknown, maxItems: number, maxItemLen = 128): string[] {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(
      arr
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.slice(0, maxItemLen))
    )
  ).slice(0, maxItems);
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Sanitizes and bounds a LearnerProfile to match firebase-blueprint.json & firestore.rules verbatim.
 * Strips all undefined fields and guarantees volumetric boundaries before any Firestore write.
 */
export function sanitizeLearnerProfilePayload(
  profile: LearnerProfile,
  userId: string
): Record<string, unknown> {
  const familiarLanguage = ALLOWED_FAMILIAR_LANGS.has(profile.familiarLanguage)
    ? profile.familiarLanguage
    : 'en';
  const targetLanguage = ALLOWED_TARGET_LANGS.has(profile.targetLanguage)
    ? profile.targetLanguage
    : 'ja';
  const experienceStage = ALLOWED_STAGES.has(profile.experienceStage)
    ? profile.experienceStage
    : 'complete_beginner';
  const correctionPreference = ALLOWED_CORRECTION.has(profile.correctionPreference)
    ? profile.correctionPreference
    : 'balanced';

  const rawDate = typeof profile.lastActiveDate === 'string' ? profile.lastActiveDate : '';
  const lastActiveDate = DATE_KEY_PATTERN.test(rawDate) ? rawDate : '';

  const unitStepProgress: Record<string, number> = {};
  if (profile.unitStepProgress && typeof profile.unitStepProgress === 'object') {
    for (const [k, v] of Object.entries(profile.unitStepProgress).slice(0, 100)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        unitStepProgress[k.slice(0, 64)] = Math.min(1000, Math.floor(v));
      }
    }
  }

  const badgeUnlockedAt: Record<string, string> = {};
  if (profile.badgeUnlockedAt && typeof profile.badgeUnlockedAt === 'object') {
    for (const [k, v] of Object.entries(profile.badgeUnlockedAt).slice(0, 50)) {
      if (typeof v === 'string') {
        badgeUnlockedAt[k.slice(0, 64)] = v.slice(0, 64);
      }
    }
  }

  const expressions = Array.isArray(profile.expressions)
    ? stripUndefinedDeep(profile.expressions.slice(0, 200))
    : [];
  const patterns = Array.isArray(profile.patterns)
    ? stripUndefinedDeep(profile.patterns.slice(0, 100))
    : [];
  const sessionLogs = Array.isArray(profile.sessionLogs)
    ? stripUndefinedDeep(profile.sessionLogs.slice(0, 60))
    : [];

  return {
    userId: cleanString(userId, '', 128),
    hasCompletedOnboarding: Boolean(profile.hasCompletedOnboarding),
    familiarLanguage,
    targetLanguage,
    experienceStage,
    learningGoals: cleanStringArray(profile.learningGoals, 10),
    preferredSessionMinutes: clampNumber(profile.preferredSessionMinutes, 10, 1, 180),
    interests: cleanStringArray(profile.interests, 15),
    correctionPreference,
    inputComplexityScore: clampNumber(profile.inputComplexityScore, 1, 1, 10),
    totalXp: clampNumber(profile.totalXp, 0, 0, 10_000_000),
    dailyXp: clampNumber(profile.dailyXp, 0, 0, 100_000),
    dailyGoalXp: clampNumber(profile.dailyGoalXp, 50, 10, 500),
    streakDays: clampNumber(profile.streakDays, 0, 0, 10_000),
    lastActiveDate,
    hearts: clampNumber(profile.hearts, 5, 0, 10),
    maxHearts: clampNumber(profile.maxHearts, 5, 1, 10),
    completedUnitIds: cleanStringArray(profile.completedUnitIds, 100),
    unlockedUnitIds:
      cleanStringArray(profile.unlockedUnitIds, 100).length > 0
        ? cleanStringArray(profile.unlockedUnitIds, 100)
        : ['unit-1-basics'],
    masteredWordIds: cleanStringArray(profile.masteredWordIds, 500),
    activeUnitId: cleanString(profile.activeUnitId, 'unit-1-basics', 64),
    unitStepProgress,
    expressions,
    patterns,
    sessionLogs,
    listeningCompletedIds: cleanStringArray(profile.listeningCompletedIds, 200),
    unlockedBadgeIds: cleanStringArray(profile.unlockedBadgeIds, 50),
    badgeUnlockedAt,
    sentenceDrillsCompleted: clampNumber(profile.sentenceDrillsCompleted, 0, 0, 100_000),
    completedScenarioIds: cleanStringArray(profile.completedScenarioIds, 100),
    conversationTurnsCompleted: clampNumber(
      profile.conversationTurnsCompleted,
      0,
      0,
      100_000
    ),
  };
}
