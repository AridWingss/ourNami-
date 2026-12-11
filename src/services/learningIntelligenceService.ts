import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { LearnerProfile, SupportedLanguageCode } from '../types/nami';
import {
  KnowledgeItemMemory,
  LanguageSkillId,
  LanguageSkillProfile,
  LearnerIntelligenceProfile,
  LearningEvent,
  MistakePatternRecord,
} from '../types/learningIntelligence';
import {
  ALL_LANGUAGE_SKILL_IDS,
  createInitialLearnerIntelligence,
  LEARNING_INTELLIGENCE_VERSION,
  MAX_RECENT_LEARNING_EVENTS,
} from '../engine/learningIntelligenceEngine';

const LOCAL_STORAGE_PREFIX = 'nami_jp_learner_intelligence_v1_';

const VALID_LANGUAGES: SupportedLanguageCode[] = [
  'ja',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'ko',
];

function getStorageKey(uid: string): string {
  const safeUid = (uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${LOCAL_STORAGE_PREFIX}${safeUid}`;
}

function getIntelligenceDocPath(uid: string): string {
  return `users/${uid}/learning/intelligence`;
}

function clampNumber(
  val: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function clampInt(
  val: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  return Math.round(clampNumber(val, min, max, fallback));
}

function isCloudSyncEligible(uid: string | null | undefined): uid is string {
  return Boolean(uid && uid !== 'guest' && /^[a-zA-Z0-9_-]{4,128}$/.test(uid));
}

export interface SanitizedLearnerIntelligenceDoc extends LearnerIntelligenceProfile {
  userId: string;
}

/**
 * Produces a strictly bounded payload synchronized verbatim with
 * firebase-blueprint.json (LearnerIntelligenceDoc) and firestore.rules.
 */
export function sanitizeLearnerIntelligencePayload(
  intelligence: LearnerIntelligenceProfile,
  userId: string
): SanitizedLearnerIntelligenceDoc {
  const fallback = createInitialLearnerIntelligence(
    { targetLanguage: intelligence.languageCode || 'ja' },
    Date.now()
  );

  // Bounded knowledgeMemory map (max 400 entries)
  const sanitizedMemory: Record<string, KnowledgeItemMemory> = {};
  const memEntries = Object.entries(intelligence.knowledgeMemory || {}).slice(0, 400);
  for (const [key, item] of memEntries) {
    if (!item || typeof item !== 'object') continue;
    const safeKey = key.trim().slice(0, 80);
    if (!safeKey) continue;
    sanitizedMemory[safeKey] = {
      ...item,
      itemId: (item.itemId || safeKey).slice(0, 80),
      label: String(item.label || safeKey).slice(0, 80),
      romaji: String(item.romaji || '').slice(0, 100),
      meaning: String(item.meaning || '').slice(0, 140),
      appliedContextIds: Array.isArray(item.appliedContextIds)
        ? item.appliedContextIds.filter((c) => typeof c === 'string').slice(0, 16)
        : [],
      mistakeCount: clampInt(item.mistakeCount, 0, 100000, 0),
      hintCount: clampInt(item.hintCount, 0, 100000, 0),
    };
  }

  // Strictly all 9 language skills
  const sanitizedSkills = {} as Record<LanguageSkillId, LanguageSkillProfile>;
  for (const skillId of ALL_LANGUAGE_SKILL_IDS) {
    const rawSkill = intelligence.skills?.[skillId] || fallback.skills[skillId];
    sanitizedSkills[skillId] = {
      skillId,
      estimatedAbility: clampInt(rawSkill.estimatedAbility, 0, 100, 0),
      confidence: Math.round(clampNumber(rawSkill.confidence, 0, 1, 0) * 100) / 100,
      evidenceCount: clampInt(rawSkill.evidenceCount, 0, 500000, 0),
      recentOutcomes: Array.isArray(rawSkill.recentOutcomes)
        ? rawSkill.recentOutcomes
            .map((n) => clampNumber(n, 0, 1, 0))
            .slice(-10)
        : [],
      recentAccuracy: clampInt(rawSkill.recentAccuracy, 0, 100, 0),
      independentAttempts: clampInt(rawSkill.independentAttempts, 0, 500000, 0),
      independentSuccesses: clampInt(rawSkill.independentSuccesses, 0, 500000, 0),
      retentionStrength: clampInt(rawSkill.retentionStrength, 0, 100, 0),
      lastPracticedAt: clampInt(rawSkill.lastPracticedAt, 0, 9999999999999, 0),
      trend:
        rawSkill.trend === 'improving' || rawSkill.trend === 'needs_care'
          ? rawSkill.trend
          : 'steady',
    };
  }

  // Bounded mistakePatterns map (max 150 entries)
  const sanitizedPatterns: Record<string, MistakePatternRecord> = {};
  const patEntries = Object.entries(intelligence.mistakePatterns || {}).slice(0, 150);
  for (const [key, pat] of patEntries) {
    if (!pat || typeof pat !== 'object') continue;
    const safeKey = key.trim().slice(0, 100);
    if (!safeKey) continue;
    sanitizedPatterns[safeKey] = {
      ...pat,
      id: (pat.id || safeKey).slice(0, 100),
      knowledgeIds: Array.isArray(pat.knowledgeIds)
        ? pat.knowledgeIds.filter((s) => typeof s === 'string').slice(0, 10)
        : [],
      relatedSkillIds: Array.isArray(pat.relatedSkillIds)
        ? pat.relatedSkillIds.slice(0, 5)
        : [],
      sectionsSeen: Array.isArray(pat.sectionsSeen)
        ? pat.sectionsSeen.slice(0, 10)
        : [],
      formatsSeen: Array.isArray(pat.formatsSeen)
        ? pat.formatsSeen.slice(0, 12)
        : [],
      suspectedCause: String(pat.suspectedCause || '').slice(0, 240),
      occurrences: clampInt(pat.occurrences, 0, 100000, 1),
      resolvedCount: clampInt(pat.resolvedCount, 0, 100000, 0),
    };
  }

  // Bounded recentEvents list (max 120)
  const sanitizedEvents: LearningEvent[] = Array.isArray(intelligence.recentEvents)
    ? intelligence.recentEvents
        .filter((e): e is LearningEvent => Boolean(e && typeof e === 'object' && e.id))
        .slice(0, MAX_RECENT_LEARNING_EVENTS)
        .map((e) => {
          const cleanEvent: LearningEvent = {
            id: String(e.id).slice(0, 80),
            section: e.section,
            knowledgeIds: Array.isArray(e.knowledgeIds)
              ? e.knowledgeIds.filter((k) => typeof k === 'string').slice(0, 8)
              : [],
            primarySkill: e.primarySkill,
            secondarySkills: Array.isArray(e.secondarySkills)
              ? e.secondarySkills.slice(0, 4)
              : [],
            exerciseType: e.exerciseType,
            difficulty: e.difficulty || 'medium',
            learnerResponse: String(e.learnerResponse || '').slice(0, 180),
            expectedResponse: String(e.expectedResponse || '').slice(0, 180),
            outcome: e.outcome,
            mistakeCategories: Array.isArray(e.mistakeCategories)
              ? e.mistakeCategories.slice(0, 6)
              : [],
            attempts: clampInt(e.attempts, 1, 100, 1),
            hintUsed: Boolean(e.hintUsed),
            isIndependent: Boolean(e.isIndependent),
            timestamp: clampInt(e.timestamp, 0, 9999999999999, Date.now()),
            contextId: String(e.contextId || '').slice(0, 120),
            feedbackLevel: e.feedbackLevel === 3 ? 3 : e.feedbackLevel === 2 ? 2 : 1,
            improvedAfterPreviousError: Boolean(e.improvedAfterPreviousError),
          };
          // Firestore rejects undefined values
          if (typeof e.responseTimeMs === 'number' && Number.isFinite(e.responseTimeMs)) {
            cleanEvent.responseTimeMs = clampInt(e.responseTimeMs, 0, 300000, 0);
          }
          return cleanEvent;
        })
    : [];

  return {
    userId: (userId || 'guest').slice(0, 128),
    version: clampInt(
      intelligence.version,
      1,
      100,
      LEARNING_INTELLIGENCE_VERSION
    ),
    languageCode: VALID_LANGUAGES.includes(intelligence.languageCode)
      ? intelligence.languageCode
      : 'ja',
    knowledgeMemory: sanitizedMemory,
    skills: sanitizedSkills,
    mistakePatterns: sanitizedPatterns,
    recentEvents: sanitizedEvents,
    totalEventsRecorded: clampInt(intelligence.totalEventsRecorded, 0, 5000000, 0),
    lastAdaptiveFocusId: String(intelligence.lastAdaptiveFocusId || '').slice(0, 128),
    lastAdaptiveFocusAt: clampInt(
      intelligence.lastAdaptiveFocusAt,
      0,
      9999999999999,
      0
    ),
    updatedAtMs: clampInt(intelligence.updatedAtMs, 0, 9999999999999, Date.now()),
  };
}

export function hydrateLearnerIntelligence(
  raw: Record<string, unknown> | null | undefined,
  fallback: LearnerIntelligenceProfile
): LearnerIntelligenceProfile {
  if (!raw || typeof raw !== 'object') return fallback;
  const candidate: LearnerIntelligenceProfile = {
    version: clampInt(raw.version, 1, 100, fallback.version),
    languageCode: VALID_LANGUAGES.includes(raw.languageCode as SupportedLanguageCode)
      ? (raw.languageCode as SupportedLanguageCode)
      : fallback.languageCode,
    knowledgeMemory:
      raw.knowledgeMemory && typeof raw.knowledgeMemory === 'object'
        ? (raw.knowledgeMemory as Record<string, KnowledgeItemMemory>)
        : fallback.knowledgeMemory,
    skills:
      raw.skills && typeof raw.skills === 'object'
        ? (raw.skills as Record<LanguageSkillId, LanguageSkillProfile>)
        : fallback.skills,
    mistakePatterns:
      raw.mistakePatterns && typeof raw.mistakePatterns === 'object'
        ? (raw.mistakePatterns as Record<string, MistakePatternRecord>)
        : fallback.mistakePatterns,
    recentEvents: Array.isArray(raw.recentEvents)
      ? (raw.recentEvents as LearningEvent[])
      : fallback.recentEvents,
    totalEventsRecorded: clampInt(
      raw.totalEventsRecorded,
      0,
      5000000,
      fallback.totalEventsRecorded
    ),
    lastAdaptiveFocusId:
      typeof raw.lastAdaptiveFocusId === 'string'
        ? raw.lastAdaptiveFocusId
        : fallback.lastAdaptiveFocusId,
    lastAdaptiveFocusAt: clampInt(
      raw.lastAdaptiveFocusAt,
      0,
      9999999999999,
      fallback.lastAdaptiveFocusAt
    ),
    updatedAtMs: clampInt(raw.updatedAtMs, 0, 9999999999999, fallback.updatedAtMs),
  };

  const sanitized = sanitizeLearnerIntelligencePayload(candidate, 'hydrate');
  const { userId: _drop, ...clean } = sanitized;
  return clean;
}

export function loadLocalLearnerIntelligence(
  uid: string,
  fallback: LearnerIntelligenceProfile
): LearnerIntelligenceProfile {
  try {
    const rawStr = window.localStorage.getItem(getStorageKey(uid));
    if (!rawStr) return fallback;
    const parsed = JSON.parse(rawStr) as Record<string, unknown>;
    return hydrateLearnerIntelligence(parsed, fallback);
  } catch {
    return fallback;
  }
}

export function saveLocalLearnerIntelligence(
  uid: string,
  intelligence: LearnerIntelligenceProfile
): void {
  try {
    const sanitized = sanitizeLearnerIntelligencePayload(intelligence, uid);
    const { userId: _drop, ...clean } = sanitized;
    window.localStorage.setItem(getStorageKey(uid), JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

/**
 * Loads the single shared LearnerIntelligenceProfile from Firestore (signed-in)
 * with seamless user-scoped localStorage cache fallback.
 */
export async function loadLearnerIntelligence(
  uid: string | null | undefined,
  profile: LearnerProfile
): Promise<LearnerIntelligenceProfile> {
  const initialFallback = createInitialLearnerIntelligence(profile);
  const effectiveUid = uid || 'guest';
  const localCached = loadLocalLearnerIntelligence(effectiveUid, initialFallback);

  if (!isCloudSyncEligible(uid)) {
    return localCached;
  }

  const docPath = getIntelligenceDocPath(uid);
  const docRef = doc(db, 'users', uid, 'learning', 'intelligence');

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const cloudState = hydrateLearnerIntelligence(
        snap.data() as Record<string, unknown>,
        initialFallback
      );
      const chosen =
        localCached.updatedAtMs > cloudState.updatedAtMs &&
        localCached.totalEventsRecorded > cloudState.totalEventsRecorded
          ? localCached
          : cloudState;
      saveLocalLearnerIntelligence(uid, chosen);
      return chosen;
    }

    const sanitized = sanitizeLearnerIntelligencePayload(localCached, uid);
    await setDoc(docRef, {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return localCached;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.GET, docPath);
    } catch (diagErr) {
      console.warn('Learner intelligence cloud sync deferred to local cache:', diagErr);
    }
    return localCached;
  }
}

/**
 * Persists the shared LearnerIntelligenceProfile to localStorage immediately
 * and syncs to Firestore /users/{uid}/learning/intelligence for authenticated users.
 */
export async function saveLearnerIntelligence(
  uid: string | null | undefined,
  intelligence: LearnerIntelligenceProfile
): Promise<void> {
  const effectiveUid = uid || 'guest';
  saveLocalLearnerIntelligence(effectiveUid, intelligence);

  if (!isCloudSyncEligible(uid)) {
    return;
  }

  const docPath = getIntelligenceDocPath(uid);
  const docRef = doc(db, 'users', uid, 'learning', 'intelligence');
  const sanitized = sanitizeLearnerIntelligencePayload(intelligence, uid);
  const { userId: _immutableUserId, ...mutableFields } = sanitized;

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    } catch (diagErr) {
      console.warn('Learner intelligence cloud save warning:', diagErr);
    }
  }
}
