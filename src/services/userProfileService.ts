import { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { LearnerProfile } from '../types/nami';
import { createInitialProfile } from '../engine/learningEngine';
import {
  sanitizeLearnerProfilePayload,
  syncDailyStreakAndXp,
} from '../engine/accountEngine';

function getUserDocPath(uid: string): string {
  return `users/${uid}`;
}

function getProfileDocPath(uid: string): string {
  return `users/${uid}/learning/profile`;
}

function hydrateFirestoreProfile(
  data: Record<string, unknown>
): LearnerProfile {
  const base = createInitialProfile({
    targetLanguage: 'ja',
    familiarLanguage: 'en',
    experienceStage: 'complete_beginner',
    hasCompletedOnboarding: false,
  });

  const merged: LearnerProfile = {
    ...base,
    hasCompletedOnboarding:
      typeof data.hasCompletedOnboarding === 'boolean'
        ? data.hasCompletedOnboarding
        : false,
    familiarLanguage:
      (data.familiarLanguage as LearnerProfile['familiarLanguage']) ||
      base.familiarLanguage,
    targetLanguage:
      (data.targetLanguage as LearnerProfile['targetLanguage']) ||
      base.targetLanguage,
    experienceStage:
      (data.experienceStage as LearnerProfile['experienceStage']) ||
      base.experienceStage,
    learningGoals: Array.isArray(data.learningGoals)
      ? (data.learningGoals as string[])
      : base.learningGoals,
    preferredSessionMinutes:
      typeof data.preferredSessionMinutes === 'number'
        ? data.preferredSessionMinutes
        : base.preferredSessionMinutes,
    interests: Array.isArray(data.interests)
      ? (data.interests as string[])
      : base.interests,
    correctionPreference:
      (data.correctionPreference as LearnerProfile['correctionPreference']) ||
      base.correctionPreference,
    inputComplexityScore:
      typeof data.inputComplexityScore === 'number'
        ? data.inputComplexityScore
        : base.inputComplexityScore,
    totalXp: typeof data.totalXp === 'number' ? data.totalXp : 0,
    dailyXp: typeof data.dailyXp === 'number' ? data.dailyXp : 0,
    dailyGoalXp: typeof data.dailyGoalXp === 'number' ? data.dailyGoalXp : 50,
    streakDays: typeof data.streakDays === 'number' ? data.streakDays : 0,
    lastActiveDate:
      typeof data.lastActiveDate === 'string' ? data.lastActiveDate : '',
    hearts: typeof data.hearts === 'number' ? data.hearts : 5,
    maxHearts: typeof data.maxHearts === 'number' ? data.maxHearts : 5,
    completedUnitIds: Array.isArray(data.completedUnitIds)
      ? (data.completedUnitIds as string[])
      : [],
    unlockedUnitIds:
      Array.isArray(data.unlockedUnitIds) && data.unlockedUnitIds.length > 0
        ? (data.unlockedUnitIds as string[])
        : ['unit-1-basics'],
    masteredWordIds: Array.isArray(data.masteredWordIds)
      ? (data.masteredWordIds as string[])
      : [],
    activeUnitId:
      typeof data.activeUnitId === 'string' && data.activeUnitId
        ? data.activeUnitId
        : 'unit-1-basics',
    unitStepProgress:
      data.unitStepProgress && typeof data.unitStepProgress === 'object'
        ? (data.unitStepProgress as Record<string, number>)
        : {},
    expressions: Array.isArray(data.expressions)
      ? (data.expressions as LearnerProfile['expressions'])
      : base.expressions,
    patterns: Array.isArray(data.patterns)
      ? (data.patterns as LearnerProfile['patterns'])
      : base.patterns,
    sessionLogs: Array.isArray(data.sessionLogs)
      ? (data.sessionLogs as LearnerProfile['sessionLogs'])
      : [],
    listeningCompletedIds: Array.isArray(data.listeningCompletedIds)
      ? (data.listeningCompletedIds as string[])
      : [],
    unlockedBadgeIds: Array.isArray(data.unlockedBadgeIds)
      ? (data.unlockedBadgeIds as string[])
      : [],
    badgeUnlockedAt:
      data.badgeUnlockedAt && typeof data.badgeUnlockedAt === 'object'
        ? (data.badgeUnlockedAt as Record<string, string>)
        : {},
    sentenceDrillsCompleted:
      typeof data.sentenceDrillsCompleted === 'number'
        ? data.sentenceDrillsCompleted
        : 0,
    completedScenarioIds: Array.isArray(data.completedScenarioIds)
      ? (data.completedScenarioIds as string[])
      : [],
    conversationTurnsCompleted:
      typeof data.conversationTurnsCompleted === 'number'
        ? data.conversationTurnsCompleted
        : 0,
  };

  return syncDailyStreakAndXp(merged);
}

/**
 * Loads an existing authenticated user's profile from Firestore, or atomically initializes
 * both /users/{uid} and /users/{uid}/learning/profile for a brand-new user.
 */
export async function ensureUserAccountAndLoadProfile(
  user: User,
  optionalGuestSeed?: LearnerProfile | null
): Promise<{ profile: LearnerProfile; isNewAccount: boolean }> {
  const uid = user.uid;
  const userPath = getUserDocPath(uid);
  const profilePath = getProfileDocPath(uid);
  const userRef = doc(db, 'users', uid);
  const profileRef = doc(db, 'users', uid, 'learning', 'profile');

  const safeDisplayName = (
    user.displayName ||
    user.email?.split('@')[0] ||
    'NAMI Learner'
  ).slice(0, 80);
  const safeEmail = (user.email || 'learner@nami.local').slice(0, 160);
  const safePhotoURL = (user.photoURL || '').slice(0, 500);

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (userSnap.exists()) {
    // Refresh identity metadata if changed in Google profile
    const existingAccount = userSnap.data();
    if (
      existingAccount.displayName !== safeDisplayName ||
      existingAccount.email !== safeEmail ||
      existingAccount.photoURL !== safePhotoURL
    ) {
      try {
        await updateDoc(userRef, {
          displayName: safeDisplayName,
          email: safeEmail,
          photoURL: safePhotoURL,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    }

    let profileSnap;
    try {
      profileSnap = await getDoc(profileRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, profilePath);
    }

    if (profileSnap.exists()) {
      return {
        profile: hydrateFirestoreProfile(profileSnap.data()),
        isNewAccount: false,
      };
    }

    // Edge case: account doc existed without profile doc -> create profile doc cleanly
    const freshProfile: LearnerProfile = {
      ...createInitialProfile({
        hasCompletedOnboarding: false,
        targetLanguage: 'ja',
        familiarLanguage: 'en',
        experienceStage: 'complete_beginner',
      }),
      streakDays: 0,
      lastActiveDate: '',
      sessionLogs: [],
    };
    const sanitized = sanitizeLearnerProfilePayload(freshProfile, uid);
    try {
      const batch = writeBatch(db);
      batch.set(profileRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, profilePath);
    }

    return { profile: freshProfile, isNewAccount: true };
  }

  // Brand-new account: optionally carry forward earned guest session XP into this new account
  const hasEarnedGuestProgress =
    optionalGuestSeed &&
    ((optionalGuestSeed.totalXp || 0) > 0 ||
      (optionalGuestSeed.masteredWordIds?.length || 0) > 0 ||
      (optionalGuestSeed.completedUnitIds?.length || 0) > 0);

  const initialProfile: LearnerProfile = hasEarnedGuestProgress
    ? {
        ...optionalGuestSeed,
        hasCompletedOnboarding: Boolean(optionalGuestSeed.hasCompletedOnboarding),
      }
    : {
        ...createInitialProfile({
          hasCompletedOnboarding: false,
          targetLanguage: 'ja',
          familiarLanguage: 'en',
          experienceStage: 'complete_beginner',
        }),
        streakDays: 0,
        lastActiveDate: '',
        sessionLogs: [],
      };

  const sanitized = sanitizeLearnerProfilePayload(initialProfile, uid);

  try {
    const batch = writeBatch(db);
    batch.set(userRef, {
      uid,
      displayName: safeDisplayName,
      email: safeEmail,
      photoURL: safePhotoURL,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(profileRef, {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, profilePath);
  }

  return { profile: initialProfile, isNewAccount: true };
}

/**
 * Persists an authenticated user's updated LearnerProfile to Firestore.
 */
export async function saveUserLearningProfile(
  uid: string,
  profile: LearnerProfile
): Promise<void> {
  const profilePath = getProfileDocPath(uid);
  const profileRef = doc(db, 'users', uid, 'learning', 'profile');
  const sanitized = sanitizeLearnerProfilePayload(profile, uid);
  // Remove immutable userId from update diff payload (Firestore keeps existing userId intact)
  const { userId: _omitUserId, ...mutableFields } = sanitized;

  try {
    await updateDoc(profileRef, {
      ...mutableFields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }
}

/**
 * Subscribes to live updates of the signed-in user's own learning profile document.
 */
export function subscribeUserLearningProfile(
  uid: string,
  onProfileUpdate: (profile: LearnerProfile) => void
): Unsubscribe {
  const profilePath = getProfileDocPath(uid);
  const profileRef = doc(db, 'users', uid, 'learning', 'profile');

  return onSnapshot(
    profileRef,
    (snapshot) => {
      if (snapshot.exists()) {
        onProfileUpdate(hydrateFirestoreProfile(snapshot.data()));
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, profilePath);
    }
  );
}
