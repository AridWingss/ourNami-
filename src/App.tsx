/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Unsubscribe } from 'firebase/firestore';
import {
  AuthUserSummary,
  LearnerProfile,
  LearningMode,
  ScenarioModule,
  SupportedLanguageCode,
} from './types/nami';
import {
  JAPANESE_UNITS,
  JapaneseUnit,
  getScenariosForLanguage,
  getStarterExpressions,
  getStarterPatterns,
} from './data/languageCatalog';
import {
  clearLearnerProfileData,
  clearScopedLearnerProfile,
  createFreshLearnerProfile,
  loadScopedLearnerProfile,
  peekGuestPreviewProfile,
  saveScopedLearnerProfile,
} from './utils/storage';
import {
  auth,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import {
  ensureUserAccountAndLoadProfile,
  saveUserLearningProfile,
  subscribeUserLearningProfile,
} from './services/userProfileService';
import { recordLearningActivityDate } from './engine/accountEngine';
import {
  TopNav,
  DesktopSidebarNav,
  MobileBottomNav,
  MainTab,
} from './components/TopNav';
import { AuthWelcomeScreen } from './components/AuthWelcomeScreen';
import { FirstRunOnboarding } from './components/FirstRunOnboarding';
import { OnboardingModal } from './components/OnboardingModal';
import { HomeView } from './components/HomeView';
import { SessionStudioView } from './components/SessionStudioView';
import { ExploreView } from './components/ExploreView';
import { ReviewView } from './components/ReviewView';
import { ProgressView } from './components/ProgressView';
import { NamiVoiceListenDock } from './components/NamiVoiceListenDock';
import { BadgeUnlockModal } from './components/BadgeUnlockModal';
import {
  BadgeActionTarget,
  BadgeDefinition,
  applyNewBadgeUnlocks,
} from './engine/badgeEngine';
import { speakTargetText } from './utils/audioController';
import { Loader2 } from 'lucide-react';
import {
  AdaptiveAttentionTarget,
  LearnerIntelligenceProfile,
  LearningEventInput,
  ThreeLevelFeedback,
} from './types/learningIntelligence';
import {
  createInitialLearnerIntelligence,
  recordLearningInteraction,
} from './engine/learningIntelligenceEngine';
import {
  loadLearnerIntelligence,
  saveLearnerIntelligence,
} from './services/learningIntelligenceService';
import {
  DailyGoalTier,
  ExerciseDifficulty,
  LearnerGamificationState,
  LevelUpEvent,
  MasteryEvidenceRecord,
  PerformanceQuality,
  WeeklyGoalTier,
  XpActivityType,
} from './types/gamification';
import {
  createInitialGamificationState,
  recordGamifiedLearningActivity,
  SubscriptionLifecycleAction,
  transitionSubscriptionLifecycle,
} from './engine/subscriptionEngine';
import {
  claimQuestReward,
  equipCosmeticItem,
  getLocalDateKey,
  purchaseCosmeticItem,
  setDailyGoalTier,
  setWeeklyGoalTier,
} from './engine/progressionEngine';
import { calculateLevelProgress } from './engine/xpEconomyEngine';
import {
  clearLocalGamificationState,
  loadLearnerGamification,
  saveLearnerGamification,
  syncSubscriptionLifecycleWithServer,
  validateXpWithServer,
} from './services/gamificationService';
import { LevelUpCelebrationModal } from './components/gamification/LevelUpCelebrationModal';

const GUEST_SESSION_FLAG = 'nami_guest_preview_active';

function readAutoStartParam(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (readAutoStartParam()) return true;
    try {
      return window.sessionStorage.getItem(GUEST_SESSION_FLAG) === '1';
    } catch {
      return false;
    }
  });

  const [profile, setProfile] = useState<LearnerProfile>(() =>
    createFreshLearnerProfile(false)
  );
  const profileRef = useRef<LearnerProfile>(profile);
  profileRef.current = profile;

  const [learnerIntelligence, setLearnerIntelligence] =
    useState<LearnerIntelligenceProfile>(() =>
      createInitialLearnerIntelligence(profile)
    );
  const learnerIntelligenceRef = useRef<LearnerIntelligenceProfile>(
    learnerIntelligence
  );
  learnerIntelligenceRef.current = learnerIntelligence;

  const [gamification, setGamification] = useState<LearnerGamificationState>(() =>
    createInitialGamificationState(profile)
  );
  const gamificationRef = useRef<LearnerGamificationState>(gamification);
  gamificationRef.current = gamification;

  const [levelUpModalEvent, setLevelUpModalEvent] = useState<LevelUpEvent | null>(
    null
  );

  const [practiceInitialTab, setPracticeInitialTab] = useState<
    'story' | 'forge' | 'rescue' | 'quiz' | 'listen' | 'build' | 'kana' | undefined
  >(undefined);

  const unsubscribeProfileRef = useRef<Unsubscribe | null>(null);

  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [sessionMode, setSessionMode] = useState<LearningMode>('guided');
  const [sessionScenario, setSessionScenario] = useState<
    ScenarioModule | undefined
  >(undefined);
  const [sessionUnitId, setSessionUnitId] = useState<string | undefined>(
    undefined
  );
  const [sessionCustomUnit, setSessionCustomUnit] = useState<
    JapaneseUnit | undefined
  >(undefined);
  const [isPreferencesOpen, setIsPreferencesOpen] = useState<boolean>(false);
  const [isListenDockOpen, setIsListenDockOpen] = useState<boolean>(false);
  const [badgeCelebrationQueue, setBadgeCelebrationQueue] = useState<
    BadgeDefinition[]
  >([]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      // Tear down any previous user's Firestore listener immediately
      if (unsubscribeProfileRef.current) {
        unsubscribeProfileRef.current();
        unsubscribeProfileRef.current = null;
      }

      if (firebaseUser) {
        setIsLoadingProfile(true);
        setAuthError(null);
        setSyncWarning(null);
        const summary: AuthUserSummary = {
          uid: firebaseUser.uid,
          displayName:
            firebaseUser.displayName ||
            firebaseUser.email?.split('@')[0] ||
            'NAMI Learner',
          email: firebaseUser.email || '',
          photoURL: firebaseUser.photoURL || '',
          isGuest: false,
        };
        setAuthUser(summary);
        setIsGuestMode(false);
        try {
          window.sessionStorage.removeItem(GUEST_SESSION_FLAG);
        } catch {
          // Ignore
        }

        try {
          const guestSeed = peekGuestPreviewProfile();
          const { profile: cloudProfile, isNewAccount } =
            await ensureUserAccountAndLoadProfile(firebaseUser, guestSeed);

          if (isNewAccount && guestSeed) {
            clearScopedLearnerProfile('guest');
          }

          profileRef.current = cloudProfile;
          setProfile(cloudProfile);
          saveScopedLearnerProfile(firebaseUser.uid, cloudProfile);

          loadLearnerIntelligence(firebaseUser.uid, cloudProfile)
            .then((loadedIntel) => {
              learnerIntelligenceRef.current = loadedIntel;
              setLearnerIntelligence(loadedIntel);
            })
            .catch(() => null);

          loadLearnerGamification(firebaseUser.uid, cloudProfile)
            .then((loadedGam) => {
              gamificationRef.current = loadedGam;
              setGamification(loadedGam);
            })
            .catch(() => null);

          // Subscribe to live multi-tab / multi-device updates for this authenticated user only
          unsubscribeProfileRef.current = subscribeUserLearningProfile(
            firebaseUser.uid,
            (liveProfile) => {
              profileRef.current = liveProfile;
              setProfile(liveProfile);
              saveScopedLearnerProfile(firebaseUser.uid, liveProfile);
            }
          );
        } catch (err) {
          console.error('Failed to load cloud profile:', err);
          const fallback = loadScopedLearnerProfile(firebaseUser.uid, false);
          profileRef.current = fallback;
          setProfile(fallback);
          setSyncWarning(
            'Cloud sync encountered a temporary issue. Your progress is safely cached on this device.'
          );
        } finally {
          setIsLoadingProfile(false);
          setAuthReady(true);
        }
      } else {
        setAuthUser(null);
        setBadgeCelebrationQueue([]);
        setIsPreferencesOpen(false);

        const autoStart = readAutoStartParam();
        let guestActive = autoStart;
        if (!guestActive) {
          try {
            guestActive =
              window.sessionStorage.getItem(GUEST_SESSION_FLAG) === '1';
          } catch {
            guestActive = false;
          }
        }

        if (guestActive) {
          const guestProfile = loadScopedLearnerProfile('guest', autoStart);
          profileRef.current = guestProfile;
          setProfile(guestProfile);
          setIsGuestMode(true);
          loadLearnerIntelligence('guest', guestProfile)
            .then((loadedIntel) => {
              learnerIntelligenceRef.current = loadedIntel;
              setLearnerIntelligence(loadedIntel);
            })
            .catch(() => null);
          loadLearnerGamification('guest', guestProfile)
            .then((loadedGam) => {
              gamificationRef.current = loadedGam;
              setGamification(loadedGam);
            })
            .catch(() => null);
        } else {
          const blank = createFreshLearnerProfile(false);
          profileRef.current = blank;
          setProfile(blank);
          const freshIntel = createInitialLearnerIntelligence(blank);
          learnerIntelligenceRef.current = freshIntel;
          setLearnerIntelligence(freshIntel);
          const freshGam = createInitialGamificationState(blank);
          gamificationRef.current = freshGam;
          setGamification(freshGam);
          setIsGuestMode(false);
        }

        setIsLoadingProfile(false);
        setAuthReady(true);
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfileRef.current) {
        unsubscribeProfileRef.current();
        unsubscribeProfileRef.current = null;
      }
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Sign-in was cancelled. Click Continue with Google to try again.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Your browser blocked the sign-in popup. Please allow popups for this site and try again.'
        );
      } else {
        setAuthError(
          'Could not complete Google Sign-In right now. Please try again or use Guest Preview.'
        );
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleContinueAsGuest = () => {
    setAuthError(null);
    try {
      window.sessionStorage.setItem(GUEST_SESSION_FLAG, '1');
    } catch {
      // Ignore
    }
    const guestProfile = loadScopedLearnerProfile('guest', false);
    profileRef.current = guestProfile;
    setProfile(guestProfile);
    loadLearnerIntelligence('guest', guestProfile)
      .then((loadedIntel) => {
        learnerIntelligenceRef.current = loadedIntel;
        setLearnerIntelligence(loadedIntel);
      })
      .catch(() => null);
    loadLearnerGamification('guest', guestProfile)
      .then((loadedGam) => {
        gamificationRef.current = loadedGam;
        setGamification(loadedGam);
      })
      .catch(() => null);
    setIsGuestMode(true);
    setActiveTab('home');
  };

  const handleSignOut = async () => {
    if (unsubscribeProfileRef.current) {
      unsubscribeProfileRef.current();
      unsubscribeProfileRef.current = null;
    }

    const previousUid = authUser?.uid;
    if (previousUid) {
      clearScopedLearnerProfile(previousUid);
    }

    try {
      window.sessionStorage.removeItem(GUEST_SESSION_FLAG);
    } catch {
      // Ignore
    }

    const blank = createFreshLearnerProfile(false);
    profileRef.current = blank;
    setProfile(blank);
    const freshIntel = createInitialLearnerIntelligence(blank);
    learnerIntelligenceRef.current = freshIntel;
    setLearnerIntelligence(freshIntel);
    setAuthUser(null);
    setIsGuestMode(false);
    setBadgeCelebrationQueue([]);
    setIsPreferencesOpen(false);
    setSyncWarning(null);
    setActiveTab('home');

    try {
      await signOutUser();
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  const handleUpdateProfile = (updated: LearnerProfile) => {
    const dateSynced = recordLearningActivityDate(profileRef.current, updated);
    const { updatedProfile, newlyUnlocked } = applyNewBadgeUnlocks(dateSynced);

    profileRef.current = updatedProfile;
    setProfile(updatedProfile);
    setIsPreferencesOpen(false);

    const activeUid = authUser && !authUser.isGuest ? authUser.uid : 'guest';
    saveScopedLearnerProfile(activeUid, updatedProfile);

    if (authUser && !authUser.isGuest) {
      saveUserLearningProfile(authUser.uid, updatedProfile)
        .then(() => setSyncWarning(null))
        .catch((err) => {
          console.error('Cloud save error:', err);
          setSyncWarning(
            'Unable to reach cloud storage right now — progress is saved locally and will retry on your next step.'
          );
        });
    }

    if (newlyUnlocked.length > 0) {
      setBadgeCelebrationQueue((prev) => {
        const existingIds = new Set(prev.map((b) => b.id));
        const uniqueNew = newlyUnlocked.filter((b) => !existingIds.has(b.id));
        return [...prev, ...uniqueNew];
      });
    }
  };

  const handleCompleteOnboarding = (
    updated: LearnerProfile,
    launchFirstLesson: boolean
  ) => {
    handleUpdateProfile(updated);
    if (launchFirstLesson) {
      const startUnitId = updated.activeUnitId || 'unit-1-basics';
      handleStartSession('guided', undefined, startUnitId);
    } else {
      setActiveTab('home');
    }
  };

  const handleBadgeActionNavigate = (target: BadgeActionTarget) => {
    if (target === 'session') {
      handleStartSession('retrieval');
    } else if (target === 'explore') {
      setActiveTab('explore');
    } else if (target === 'review') {
      setActiveTab('review');
    } else {
      setActiveTab('home');
    }
  };

  const handleSwitchTargetLanguage = (lang: SupportedLanguageCode) => {
    const hasLangExpressions = profile.expressions.some(
      (e) => e.languageCode === lang
    );
    const updated: LearnerProfile = {
      ...profile,
      targetLanguage: lang,
      expressions: hasLangExpressions
        ? profile.expressions
        : [...profile.expressions, ...getStarterExpressions(lang)],
      patterns: profile.patterns.some((p) => p.languageCode === lang)
        ? profile.patterns
        : [...profile.patterns, ...getStarterPatterns(lang)],
    };
    handleUpdateProfile(updated);
  };

  const handleStartSession = (
    mode: LearningMode = 'guided',
    scenario?: ScenarioModule,
    unitId?: string,
    customUnit?: JapaneseUnit
  ) => {
    const currentProf = profileRef.current;
    const scenarios = getScenariosForLanguage(currentProf.targetLanguage);
    const chosenUnit =
      customUnit ||
      JAPANESE_UNITS.find((u) => u.id === unitId) ||
      JAPANESE_UNITS.find((u) => u.scenario.id === scenario?.id) ||
      JAPANESE_UNITS.find(
        (u) =>
          (currentProf.unlockedUnitIds || ['unit-1-basics']).includes(u.id) &&
          !(currentProf.completedUnitIds || []).includes(u.id)
      ) ||
      JAPANESE_UNITS[0];

    const savedStepIdx = currentProf.unitStepProgress?.[chosenUnit.id] || 0;
    const activeStep =
      chosenUnit.steps[
        Math.min(savedStepIdx, Math.max(0, chosenUnit.steps.length - 1))
      ] || chosenUnit.steps[0];

    const initialAudio =
      mode === 'conversation'
        ? null
        : activeStep?.audioText || chosenUnit.wordsTaught[0]?.japanese;

    if (initialAudio) {
      speakTargetText({
        text: initialAudio,
        languageCode: 'ja',
        rate: 1.0,
      });
    }

    setSessionMode(mode);
    setSessionScenario(scenario || chosenUnit.scenario || scenarios[0]);
    setSessionUnitId(chosenUnit.id);
    setSessionCustomUnit(customUnit);
    setActiveTab('session');
  };

  const persistGamificationState = (next: LearnerGamificationState) => {
    gamificationRef.current = next;
    setGamification(next);
    const activeUid = authUser && !authUser.isGuest ? authUser.uid : 'guest';
    saveLearnerGamification(activeUid, next).catch(() => null);
  };

  const handleRecordLearningEvent = (
    input: LearningEventInput
  ): ThreeLevelFeedback => {
    const { nextState, feedback } = recordLearningInteraction(
      learnerIntelligenceRef.current,
      input
    );
    learnerIntelligenceRef.current = nextState;
    setLearnerIntelligence(nextState);
    const activeUid = authUser && !authUser.isGuest ? authUser.uid : 'guest';
    saveLearnerIntelligence(activeUid, nextState).catch(() => null);

    // Bridge every learning interaction into the unified XP, 100-Level, 8-Skill Mastery,
    // SRS Revision, Goals, Local-Calendar Streak, Quests, Achievements & Nami Coins engine.
    const nowIso = new Date().toISOString();
    const isCorrect = input.outcome === 'correct';
    const isPartial = input.outcome === 'partial';
    const isAssisted = Boolean(input.hintUsed) || input.isIndependent === false;

    const xpActivityType: XpActivityType =
      input.section === 'sentence_formation'
        ? input.exerciseType === 'independent_expression'
          ? 'contextual_challenge'
          : 'sentence_formation'
        : input.section === 'conversation' || input.primarySkill === 'conversation'
        ? 'conversation'
        : input.primarySkill === 'listening'
        ? 'listening_exercise'
        : input.primarySkill === 'speaking'
        ? 'speaking_exercise'
        : input.primarySkill === 'grammar'
        ? 'grammar_exercise'
        : input.section === 'practice' || input.section === 'revision'
        ? 'revision_session'
        : input.primarySkill === 'vocabulary'
        ? 'vocabulary_practice'
        : 'lesson';

    const quality: PerformanceQuality = isCorrect
      ? isAssisted
        ? 'satisfactory'
        : input.responseTimeMs && input.responseTimeMs < 4500
        ? 'excellent'
        : 'strong'
      : isPartial
      ? 'satisfactory'
      : 'weak';

    const difficulty: ExerciseDifficulty =
      input.exerciseType === 'independent_expression' ||
      input.section === 'conversation'
        ? 'advanced'
        : input.difficulty === 'hard' ||
          input.section === 'sentence_formation' ||
          input.primarySkill === 'sentence_construction' ||
          input.primarySkill === 'grammar'
        ? 'challenging'
        : input.difficulty === 'easy' ||
          input.exerciseType === 'meaning_recognition'
        ? 'easy'
        : 'normal';

    const primaryItemId = input.knowledgeIds[0];
    const masteryEvidence: Omit<MasteryEvidenceRecord, 'id'>[] = [];
    const baseScore = isCorrect
      ? isAssisted
        ? 78
        : 95
      : isPartial
      ? 62
      : 35;

    if (
      input.primarySkill === 'vocabulary' ||
      input.primarySkill === 'contextual_understanding' ||
      input.section === 'practice'
    ) {
      masteryEvidence.push({
        skillId: 'vocabulary',
        componentKey:
          input.exerciseType === 'meaning_recognition'
            ? 'recognition'
            : input.section === 'sentence_formation' ||
              input.exerciseType === 'contextual_vocabulary_usage'
            ? 'contextual_usage'
            : input.exerciseType === 'delayed_reassessment'
            ? 'delayed_retention'
            : input.exerciseType === 'listening_based_recall'
            ? 'listening_recognition'
            : 'active_recall',
        score: baseScore,
        assisted: isAssisted,
        itemId: primaryItemId,
        occurredAtIso: nowIso,
      });
    }
    if (
      input.primarySkill === 'grammar' ||
      input.section === 'sentence_formation'
    ) {
      masteryEvidence.push({
        skillId: 'grammar',
        componentKey:
          input.exerciseType === 'independent_expression'
            ? 'independent_production'
            : input.exerciseType === 'error_correction'
            ? 'error_identification'
            : input.exerciseType === 'particle_practice'
            ? 'rule_application'
            : 'sentence_application',
        score: baseScore,
        assisted: isAssisted,
        itemId: primaryItemId,
        occurredAtIso: nowIso,
      });
    }
    if (
      input.section === 'sentence_formation' ||
      input.primarySkill === 'sentence_construction' ||
      input.primarySkill === 'independent_expression'
    ) {
      masteryEvidence.push({
        skillId: 'sentence_formation',
        componentKey:
          input.exerciseType === 'independent_expression' ||
          input.exerciseType === 'sentence_creation'
            ? 'independent_formation'
            : 'word_order',
        score: baseScore,
        assisted: isAssisted,
        itemId: primaryItemId,
        occurredAtIso: nowIso,
      });
    }
    if (input.primarySkill === 'listening') {
      masteryEvidence.push({
        skillId: 'listening',
        componentKey:
          input.exerciseType === 'delayed_reassessment'
            ? 'delayed_recognition'
            : 'word_recognition',
        score: baseScore,
        assisted: isAssisted,
        itemId: primaryItemId,
        occurredAtIso: nowIso,
      });
    }
    if (input.primarySkill === 'speaking') {
      masteryEvidence.push({
        skillId: 'speaking',
        componentKey: 'comprehensibility',
        score: baseScore,
        assisted: isAssisted,
        itemId: primaryItemId,
        occurredAtIso: nowIso,
      });
    }
    if (
      input.section === 'conversation' ||
      input.primarySkill === 'conversation'
    ) {
      masteryEvidence.push({
        skillId: 'conversation',
        componentKey: 'natural_response',
        score: baseScore,
        assisted: isAssisted,
        itemId: primaryItemId,
        occurredAtIso: nowIso,
      });
    }
    if (masteryEvidence.length === 0) {
      masteryEvidence.push({
        skillId: 'reading',
        componentKey: 'phrase_meaning',
        score: baseScore,
        assisted: isAssisted,
        itemId: primaryItemId,
        occurredAtIso: nowIso,
      });
    }

    const exerciseKey = `${input.section}:${input.exerciseType}:${primaryItemId || input.contextId || 'general'}`;
    const idempotencyKey = `evt:${exerciseKey}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`;
    const primaryMeta = primaryItemId
      ? input.itemLabels?.[primaryItemId]
      : undefined;

    const gamRes = recordGamifiedLearningActivity(gamificationRef.current, {
      xpInput: {
        activityType: xpActivityType,
        quality,
        difficulty,
        exerciseKey,
        idempotencyKey,
        sourceRef: input.contextId || input.section,
        occurredAtIso: nowIso,
      },
      masteryEvidence,
      revisionUpdate:
        primaryItemId && (primaryMeta?.label || input.expectedResponse)
          ? {
              itemId: primaryItemId,
              label: primaryMeta?.meaning || primaryMeta?.label || input.expectedResponse,
              japanese: primaryMeta?.label || input.expectedResponse,
              romaji: primaryMeta?.romaji || '',
              english: primaryMeta?.meaning || '',
              itemType:
                input.section === 'sentence_formation'
                  ? 'sentence_pattern'
                  : 'vocabulary',
              success: isCorrect,
              assisted: isAssisted,
            }
          : undefined,
      masteredWordsCount: profileRef.current.masteredWordIds?.length || 0,
      unitsCompletedCount: profileRef.current.completedUnitIds?.length || 0,
      nowIso,
    });

    persistGamificationState(gamRes.nextState);
    if (gamRes.levelUp) {
      setLevelUpModalEvent(gamRes.levelUp);
    }

    // Fire-and-forget authoritative server XP verification
    validateXpWithServer({
      userId: activeUid,
      input: {
        activityType: xpActivityType,
        quality,
        difficulty,
        exerciseKey,
        idempotencyKey,
        occurredAtIso: nowIso,
      },
      localDateKey: getLocalDateKey(nowIso, gamRes.nextState.streak.timezone),
    }).catch(() => null);

    return feedback;
  };

  const handleChangeDailyGoal = (tier: DailyGoalTier) => {
    const nextGoals = setDailyGoalTier(gamificationRef.current.goals, tier);
    const nextGam: LearnerGamificationState = {
      ...gamificationRef.current,
      goals: nextGoals,
      updatedAtMs: Date.now(),
    };
    persistGamificationState(nextGam);
    handleUpdateProfile({
      ...profileRef.current,
      dailyGoalXp: nextGoals.dailyXpTarget,
    });
  };

  const handleChangeWeeklyGoal = (tier: WeeklyGoalTier) => {
    const nextGam: LearnerGamificationState = {
      ...gamificationRef.current,
      goals: setWeeklyGoalTier(gamificationRef.current.goals, tier),
      updatedAtMs: Date.now(),
    };
    persistGamificationState(nextGam);
  };

  const handleClaimQuest = (questId: string) => {
    const res = claimQuestReward(gamificationRef.current, questId);
    if (!res.claimed) return;
    persistGamificationState(res.nextState);
    if (res.xpAwarded > 0) {
      handleUpdateProfile({
        ...profileRef.current,
        totalXp: Math.max(
          (profileRef.current.totalXp || 0) + res.xpAwarded,
          res.nextState.totalXp
        ),
        dailyXp: (profileRef.current.dailyXp || 0) + res.xpAwarded,
      });
    }
  };

  const handlePurchaseCosmetic = (cosmeticId: string) => {
    const res = purchaseCosmeticItem(gamificationRef.current.wallet, cosmeticId);
    if (!res.purchased) return;
    persistGamificationState({
      ...gamificationRef.current,
      wallet: res.wallet,
      updatedAtMs: Date.now(),
    });
  };

  const handleEquipCosmetic = (cosmeticId: string) => {
    const nextWallet = equipCosmeticItem(
      gamificationRef.current.wallet,
      cosmeticId
    );
    persistGamificationState({
      ...gamificationRef.current,
      wallet: nextWallet,
      updatedAtMs: Date.now(),
    });
  };

  const handleToggleLeaderboardOptIn = (optedIn: boolean) => {
    persistGamificationState({
      ...gamificationRef.current,
      leaderboardPrefs: {
        ...gamificationRef.current.leaderboardPrefs,
        optedIn,
      },
      updatedAtMs: Date.now(),
    });
  };

  const handleSubscriptionAction = async (
    action: SubscriptionLifecycleAction
  ) => {
    const activeUid = authUser && !authUser.isGuest ? authUser.uid : 'guest';
    const serverRes = await syncSubscriptionLifecycleWithServer({
      userId: activeUid,
      action,
      currentSubscription: gamificationRef.current.subscription,
    });
    const nextSub = serverRes?.subscription
      ? serverRes.subscription
      : transitionSubscriptionLifecycle(
          gamificationRef.current.subscription,
          action
        );
    persistGamificationState({
      ...gamificationRef.current,
      subscription: nextSub,
      updatedAtMs: Date.now(),
    });
  };

  const handleLaunchAdaptiveTarget = (target: AdaptiveAttentionTarget) => {
    const updatedIntel: LearnerIntelligenceProfile = {
      ...learnerIntelligenceRef.current,
      lastAdaptiveFocusId: target.id,
      lastAdaptiveFocusAt: Date.now(),
      updatedAtMs: Date.now(),
    };
    learnerIntelligenceRef.current = updatedIntel;
    setLearnerIntelligence(updatedIntel);
    const activeUid = authUser && !authUser.isGuest ? authUser.uid : 'guest';
    saveLearnerIntelligence(activeUid, updatedIntel).catch(() => null);

    switch (target.targetDestination) {
      case 'lesson_unit':
        handleStartSession('guided', undefined, target.unitId);
        break;
      case 'sentence_formation':
        handleStartSession('retrieval');
        break;
      case 'practice_listen':
        setPracticeInitialTab('listen');
        setActiveTab('review');
        break;
      case 'practice_build':
        setPracticeInitialTab('forge');
        setActiveTab('review');
        break;
      case 'practice_quiz':
        setPracticeInitialTab('quiz');
        setActiveTab('review');
        break;
      case 'conversation':
        setActiveTab('explore');
        break;
      default:
        setActiveTab('review');
        break;
    }
  };

  const handleClearData = () => {
    const activeUid = authUser && !authUser.isGuest ? authUser.uid : 'guest';
    const fresh = clearLearnerProfileData(activeUid, true);
    const resetProfile: LearnerProfile = {
      ...fresh,
      familiarLanguage: profile.familiarLanguage,
      dailyGoalXp: profile.dailyGoalXp,
    };
    profileRef.current = resetProfile;
    setProfile(resetProfile);
    saveScopedLearnerProfile(activeUid, resetProfile);
    const freshIntel = createInitialLearnerIntelligence(resetProfile);
    learnerIntelligenceRef.current = freshIntel;
    setLearnerIntelligence(freshIntel);
    saveLearnerIntelligence(activeUid, freshIntel).catch(() => null);
    clearLocalGamificationState(activeUid);
    const freshGam = createInitialGamificationState(resetProfile);
    persistGamificationState(freshGam);
    if (authUser && !authUser.isGuest) {
      saveUserLearningProfile(authUser.uid, resetProfile).catch((err) => {
        console.error('Failed to sync reset profile:', err);
      });
    }
    setBadgeCelebrationQueue([]);
    setLevelUpModalEvent(null);
    setIsPreferencesOpen(false);
    setActiveTab('home');
  };

  // Gate 1: Initial Auth & Cloud Profile Hydration
  if (!authReady || isLoadingProfile) {
    return (
      <div className="min-h-screen bg-[#F6F7FB] flex flex-col items-center justify-center gap-3 p-6 text-slate-700">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
        <p className="font-display text-base font-bold text-slate-900">
          Loading your NAMI workspace…
        </p>
      </div>
    );
  }

  // Gate 2: Unauthenticated Visitor -> Welcome & Sign-In Screen
  if (!authUser && !isGuestMode) {
    return (
      <AuthWelcomeScreen
        onSignInWithGoogle={handleGoogleSignIn}
        onContinueAsGuest={handleContinueAsGuest}
        authError={authError}
        isSigningIn={isSigningIn}
      />
    );
  }

  // Gate 3: Brand-New User -> Guided 3-Step First-Run Onboarding
  if (!profile.hasCompletedOnboarding) {
    return (
      <FirstRunOnboarding
        profile={profile}
        userDisplayName={authUser?.displayName}
        onCompleteOnboarding={handleCompleteOnboarding}
      />
    );
  }

  const activeUserSummary: AuthUserSummary = authUser || {
    uid: 'guest',
    displayName: 'Guest Preview',
    email: '',
    photoURL: '',
    isGuest: true,
  };

  const effectiveTotalXp = Math.max(profile.totalXp || 0, gamification.totalXp || 0);
  const navStats = {
    streakDays: Math.max(
      profile.streakDays ?? 0,
      gamification.streak.currentStreakDays
    ),
    totalXp: effectiveTotalXp,
    coins: gamification.wallet.balance,
    level: calculateLevelProgress(effectiveTotalXp).level,
  };

  return (
    <div className="min-h-[100dvh] bg-[#F6F7FB] text-[#0F172A] flex flex-col md:flex-row">
      {/* Desktop Left Sidebar Navigation (Duolingo / Busuu flagship pattern) */}
      <DesktopSidebarNav
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenListenMic={() => setIsListenDockOpen(true)}
        authUser={activeUserSummary}
        onRequestSignIn={handleGoogleSignIn}
        onPrimaryAction={() => handleStartSession('guided')}
        primaryActionLabel="Start Lesson"
        stats={navStats}
      />

      {/* Right Main Column (Mobile Top Status Bar + Open Scrollable Content) */}
      <div className="flex-1 min-w-0 flex flex-col min-h-[100dvh]">
        <TopNav
          activeTab={activeTab}
          onSelectTab={(tab) => setActiveTab(tab)}
          onOpenListenMic={() => setIsListenDockOpen(true)}
          authUser={activeUserSummary}
          onRequestSignIn={handleGoogleSignIn}
          onPrimaryAction={() => handleStartSession('guided')}
          primaryActionLabel="Start Lesson"
          stats={navStats}
        />

        {syncWarning && (
          <div
            role="status"
            className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-xs font-semibold text-amber-900"
          >
            {syncWarning}
          </div>
        )}

        <main
          className={`flex-1 w-full min-w-0 ${
            activeTab === 'session' ? '' : 'pb-24 md:pb-12'
          }`}
        >
          {activeTab === 'home' && (
            <div key="tab-home" className="animate-app-tab w-full min-w-0">
              <HomeView
                profile={profile}
                learnerIntelligence={learnerIntelligence}
                gamification={gamification}
                authUser={activeUserSummary}
                onRequestSignIn={handleGoogleSignIn}
                onStartSession={handleStartSession}
                onLaunchAdaptiveTarget={handleLaunchAdaptiveTarget}
                onChangeTargetLanguage={handleSwitchTargetLanguage}
                onOpenPreferences={() => setIsPreferencesOpen(true)}
                onNavigateTab={(tab) => setActiveTab(tab)}
                onOpenPracticeMode={(mode) => {
                  setPracticeInitialTab(mode);
                  setActiveTab('review');
                }}
              />
            </div>
          )}

          {activeTab === 'session' && (
            <div key="tab-session" className="animate-app-tab w-full min-w-0">
              <SessionStudioView
                profile={profile}
                learnerIntelligence={learnerIntelligence}
                userId={authUser?.uid || 'guest'}
                initialMode={sessionMode}
                initialScenario={sessionScenario}
                initialUnitId={sessionUnitId}
                customUnit={sessionCustomUnit}
                onUpdateProfile={handleUpdateProfile}
                onRecordLearningEvent={handleRecordLearningEvent}
                onBackHome={() => setActiveTab('home')}
              />
            </div>
          )}

          {activeTab === 'explore' && (
            <div key="tab-explore" className="animate-app-tab w-full min-w-0">
              <ExploreView
                profile={profile}
                onUpdateProfile={handleUpdateProfile}
                onRecordLearningEvent={handleRecordLearningEvent}
                onStartScenario={(mode, sc, customUnit) =>
                  handleStartSession(mode, sc, customUnit?.id, customUnit)
                }
              />
            </div>
          )}

          {activeTab === 'review' && (
            <div key="tab-review" className="animate-app-tab w-full min-w-0">
              <ReviewView
                profile={profile}
                learnerIntelligence={learnerIntelligence}
                initialPracticeTab={practiceInitialTab}
                onUpdateProfile={handleUpdateProfile}
                onRecordLearningEvent={handleRecordLearningEvent}
                onLaunchAdaptiveTarget={handleLaunchAdaptiveTarget}
                onStartSessionWithMode={(mode) => handleStartSession(mode)}
              />
            </div>
          )}

          {activeTab === 'progress' && (
            <div key="tab-progress" className="animate-app-tab w-full min-w-0">
              <ProgressView
                profile={profile}
                learnerIntelligence={learnerIntelligence}
                gamification={gamification}
                authUser={activeUserSummary}
                onOpenPreferences={() => setIsPreferencesOpen(true)}
                onClearAllData={handleClearData}
                onSignOut={handleSignOut}
                onSignIn={handleGoogleSignIn}
                onNavigateAction={handleBadgeActionNavigate}
                onLaunchAdaptiveTarget={handleLaunchAdaptiveTarget}
                onChangeDailyGoal={handleChangeDailyGoal}
                onChangeWeeklyGoal={handleChangeWeeklyGoal}
                onClaimQuest={handleClaimQuest}
                onPurchaseCosmetic={handlePurchaseCosmetic}
                onEquipCosmetic={handleEquipCosmetic}
                onToggleLeaderboardOptIn={handleToggleLeaderboardOptIn}
                onSubscriptionAction={handleSubscriptionAction}
              />
            </div>
          )}
        </main>
      </div>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
      />

      <OnboardingModal
        profile={profile}
        isOpen={isPreferencesOpen}
        onSaveProfile={handleUpdateProfile}
        onClose={() => setIsPreferencesOpen(false)}
      />

      <NamiVoiceListenDock
        isOpen={isListenDockOpen}
        onClose={() => setIsListenDockOpen(false)}
        onPracticeWordInUnit={(unitId) => {
          handleStartSession('guided', undefined, unitId);
        }}
        onAwardListenXp={(xpDelta, wordId) => {
          const currentProf = profileRef.current;
          const updatedMastered = Array.from(
            new Set([...(currentProf.masteredWordIds || []), wordId])
          );
          handleUpdateProfile({
            ...currentProf,
            totalXp: (currentProf.totalXp || 0) + xpDelta,
            dailyXp: (currentProf.dailyXp || 0) + xpDelta,
            masteredWordIds: updatedMastered,
          });
        }}
      />
      <BadgeUnlockModal
        badge={badgeCelebrationQueue[0] || null}
        remainingCount={Math.max(0, badgeCelebrationQueue.length - 1)}
        onDismiss={() => setBadgeCelebrationQueue((prev) => prev.slice(1))}
        onViewAllBadges={() => {
          setBadgeCelebrationQueue([]);
          setActiveTab('progress');
        }}
      />
      <LevelUpCelebrationModal
        event={levelUpModalEvent}
        celebrationEffectId={
          gamification.wallet.equippedCosmetics.celebration_effect
        }
        onDismiss={() => setLevelUpModalEvent(null)}
        onViewProgress={() => {
          setLevelUpModalEvent(null);
          setActiveTab('progress');
        }}
      />
    </div>
  );
}
