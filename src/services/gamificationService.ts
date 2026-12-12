import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, getFirebaseAuthHeaders, handleFirestoreError, OperationType } from '../firebase';
import {
  AiUsageLedger,
  LeaderboardEntry,
  LeaderboardViewMode,
  LearnerGamificationState,
  SubscriptionState,
  XpCalculationInput,
} from '../types/gamification';
import { LearnerProfile } from '../types/nami';
import {
  createInitialGamificationState,
  SubscriptionLifecycleAction,
} from '../engine/subscriptionEngine';
import {
  getIsoWeekKey,
  getLocalDateKey,
  recomputeQuestProgress,
  syncStreakStatus,
} from '../engine/progressionEngine';
import { calculateLevelProgress } from '../engine/xpEconomyEngine';

const LOCAL_STORAGE_PREFIX = 'nami_gamification_v1_';

function getLocalStorageKey(uid: string): string {
  return `${LOCAL_STORAGE_PREFIX}${uid || 'guest'}`;
}

function getGamificationDocPath(uid: string): string {
  return `users/${uid}/learning/gamification`;
}

function sanitizeGamificationForFirestore(
  uid: string,
  state: LearnerGamificationState
) {
  // Keep every collection strictly within Firestore rule bounds
  const repeatEntries = Object.entries(state.exerciseRepeatLog || {}).slice(0, 280);
  const revisionEntries = Object.entries(state.revisionItems || {}).slice(0, 280);
  const achievementEntries = Object.entries(state.achievementUnlockedAt || {}).slice(0, 95);

  return {
    userId: uid,
    version: Math.max(1, Math.min(100, state.version || 1)),
    totalXp: Math.max(0, Math.min(10000000, Math.round(state.totalXp || 0))),
    level: Math.max(1, Math.min(100, Math.round(state.level || 1))),
    exerciseRepeatLog: Object.fromEntries(repeatEntries),
    xpTransactions: (state.xpTransactions || []).slice(0, 120),
    processedIdempotencyKeys: (state.processedIdempotencyKeys || []).slice(-200),
    mastery: state.mastery,
    revisionItems: Object.fromEntries(revisionEntries),
    goals: state.goals,
    streak: state.streak,
    unlockedAchievementIds: (state.unlockedAchievementIds || []).slice(0, 100),
    achievementUnlockedAt: Object.fromEntries(achievementEntries),
    quests: (state.quests || []).slice(0, 30),
    wallet: {
      ...state.wallet,
      transactions: (state.wallet?.transactions || []).slice(0, 100),
    },
    leaderboardPrefs: state.leaderboardPrefs,
    subscription: {
      ...state.subscription,
      events: (state.subscription?.events || []).slice(0, 40),
    },
    aiUsage: state.aiUsage,
    activityCounts: state.activityCounts,
    updatedAtMs: state.updatedAtMs || Date.now(),
  };
}

function hydrateGamificationState(
  raw: Partial<LearnerGamificationState>,
  profile?: LearnerProfile | null
): LearnerGamificationState {
  const base = createInitialGamificationState(profile);
  const totalXp = Math.max(
    base.totalXp,
    typeof raw.totalXp === 'number' ? raw.totalXp : 0
  );
  const timezone = raw.streak?.timezone || base.streak.timezone;
  const todayKey = getLocalDateKey(new Date(), timezone);

  const merged: LearnerGamificationState = {
    ...base,
    ...raw,
    totalXp,
    level: calculateLevelProgress(totalXp).level,
    exerciseRepeatLog: raw.exerciseRepeatLog || base.exerciseRepeatLog,
    xpTransactions: Array.isArray(raw.xpTransactions)
      ? raw.xpTransactions
      : base.xpTransactions,
    processedIdempotencyKeys: Array.isArray(raw.processedIdempotencyKeys)
      ? raw.processedIdempotencyKeys
      : base.processedIdempotencyKeys,
    mastery: raw.mastery?.summaries ? raw.mastery : base.mastery,
    revisionItems: raw.revisionItems || base.revisionItems,
    goals: {
      ...base.goals,
      ...(raw.goals || {}),
      dailyHistory: {
        ...base.goals.dailyHistory,
        ...(raw.goals?.dailyHistory || {}),
      },
    },
    streak: syncStreakStatus(
      {
        ...base.streak,
        ...(raw.streak || {}),
        timezone,
      },
      todayKey
    ),
    unlockedAchievementIds: Array.isArray(raw.unlockedAchievementIds)
      ? raw.unlockedAchievementIds
      : base.unlockedAchievementIds,
    achievementUnlockedAt:
      raw.achievementUnlockedAt || base.achievementUnlockedAt,
    quests: Array.isArray(raw.quests) ? raw.quests : base.quests,
    wallet: {
      ...base.wallet,
      ...(raw.wallet || {}),
    },
    leaderboardPrefs: {
      ...base.leaderboardPrefs,
      ...(raw.leaderboardPrefs || {}),
    },
    subscription: {
      ...base.subscription,
      ...(raw.subscription || {}),
    },
    aiUsage: {
      ...base.aiUsage,
      ...(raw.aiUsage || {}),
    },
    activityCounts: {
      ...base.activityCounts,
      ...(raw.activityCounts || {}),
    },
    updatedAtMs:
      typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : Date.now(),
  };

  merged.quests = recomputeQuestProgress(merged, todayKey);
  return merged;
}

export function loadLocalGamificationState(
  uid: string,
  profile?: LearnerProfile | null
): LearnerGamificationState {
  if (typeof window === 'undefined') {
    return createInitialGamificationState(profile);
  }
  try {
    const raw = window.localStorage.getItem(getLocalStorageKey(uid));
    if (!raw) return createInitialGamificationState(profile);
    return hydrateGamificationState(JSON.parse(raw), profile);
  } catch {
    return createInitialGamificationState(profile);
  }
}

export function saveLocalGamificationState(
  uid: string,
  state: LearnerGamificationState
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getLocalStorageKey(uid), JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export function clearLocalGamificationState(uid: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getLocalStorageKey(uid));
  } catch {
    // Ignore
  }
}

/**
 * Loads the learner's gamification state from Firestore (for signed-in accounts)
 * or localStorage (for guest previews), smoothly preserving all existing progress.
 */
export async function loadLearnerGamification(
  uid: string,
  profile?: LearnerProfile | null
): Promise<LearnerGamificationState> {
  const localFallback = loadLocalGamificationState(uid, profile);
  if (!uid || uid === 'guest') {
    return localFallback;
  }

  const docPath = getGamificationDocPath(uid);
  const ref = doc(db, 'users', uid, 'learning', 'gamification');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const hydrated = hydrateGamificationState(
        snap.data() as Partial<LearnerGamificationState>,
        profile
      );
      saveLocalGamificationState(uid, hydrated);
      return hydrated;
    }
    // First time migrating existing user to gamification doc -> initialize cleanly
    const payload = sanitizeGamificationForFirestore(uid, localFallback);
    await setDoc(ref, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return localFallback;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.GET, docPath);
    } catch {
      // Return resilient local state if offline or rules temporarily unreachable
    }
    return localFallback;
  }
}

/**
 * Persists LearnerGamificationState to localStorage immediately and syncs to Firestore for cloud accounts.
 */
export async function saveLearnerGamification(
  uid: string,
  state: LearnerGamificationState
): Promise<void> {
  saveLocalGamificationState(uid, state);
  if (!uid || uid === 'guest') return;

  const docPath = getGamificationDocPath(uid);
  const ref = doc(db, 'users', uid, 'learning', 'gamification');
  const payload = sanitizeGamificationForFirestore(uid, state);
  const { userId: _omitUid, ...mutableFields } = payload;

  try {
    await updateDoc(ref, {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // If doc does not yet exist, create it cleanly
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (createErr) {
      try {
        handleFirestoreError(createErr, OperationType.WRITE, docPath);
      } catch {
        // Already cached locally
      }
    }
  }
}

/* ==================== SERVER-SIDE VALIDATION & API HELPERS ==================== */

export async function validateXpWithServer(params: {
  userId: string;
  input: XpCalculationInput;
  localDateKey: string;
}): Promise<{
  verified: boolean;
  finalXp?: number;
  receiptSignature?: string;
} | null> {
  try {
    const res = await fetch('/api/gamification/xp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await getFirebaseAuthHeaders()) },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      verified: Boolean(data.verified),
      finalXp: typeof data.finalXp === 'number' ? data.finalXp : undefined,
      receiptSignature: data.receiptSignature,
    };
  } catch {
    return null;
  }
}

export async function syncSubscriptionLifecycleWithServer(params: {
  userId: string;
  action: SubscriptionLifecycleAction;
  currentSubscription: SubscriptionState;
}): Promise<{
  subscription: SubscriptionState;
  providerMode: string;
} | null> {
  try {
    const res = await fetch('/api/subscription/lifecycle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await getFirebaseAuthHeaders()) },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchServerAiUsageStatus(
  userId: string,
  dayKey: string
): Promise<{
  aiUsage: AiUsageLedger;
  subscription: SubscriptionState;
} | null> {
  try {
    const res = await fetch(
      `/api/ai-usage/status?userId=${encodeURIComponent(userId)}&dayKey=${encodeURIComponent(dayKey)}`,
      { headers: await getFirebaseAuthHeaders() }
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function syncLeaderboardWithServer(params: {
  userId: string;
  displayName: string;
  optedIn: boolean;
  weeklyXp: number;
  activeDaysThisWeek: number;
  currentStreak: number;
  level: number;
  avatarFrameId?: string;
  todayDateKey: string;
  viewMode: LeaderboardViewMode;
}): Promise<{
  weekKey: string;
  entries: LeaderboardEntry[];
} | null> {
  try {
    const weekKey = getIsoWeekKey(params.todayDateKey);
    const res = await fetch('/api/leaderboard/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await getFirebaseAuthHeaders()) },
      body: JSON.stringify({ ...params, weekKey }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
