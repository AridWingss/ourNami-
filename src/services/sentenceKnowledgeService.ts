import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { LearnerProfile } from '../types/nami';
import {
  AdaptiveProficiencyTier,
  LearnerSentenceKnowledgeProfile,
  LearnerWordHistoryRecord,
  OriginalSentenceEntry,
  SentenceActivityType,
  WordAcquisitionState,
} from '../types/sentenceFormation';

const LOCAL_STORAGE_PREFIX = 'nami_jp_sentence_knowledge_v1_';

const VALID_STAGES: WordAcquisitionState[] = [
  'encountered',
  'recognised',
  'contextually_understood',
  'receptively_understood',
  'productively_used',
];

const VALID_ACTIVITY_TYPES: SentenceActivityType[] = [
  'contextual_discovery',
  'visual_discovery',
  'usage_recognition',
  'sentence_construction',
  'contextual_recall',
  'independent_expression',
];

const VALID_TIERS: AdaptiveProficiencyTier[] = [
  'beginner',
  'developing',
  'advanced',
];

function getStorageKey(uid: string): string {
  const safeUid = (uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${LOCAL_STORAGE_PREFIX}${safeUid}`;
}

function getKnowledgeDocPath(uid: string): string {
  return `users/${uid}/learning/sentence_knowledge`;
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function sanitizeStringList(arr: unknown, maxLen: number, maxItemLen = 120): string[] {
  if (!Array.isArray(arr)) return [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxItemLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
    if (unique.length >= maxLen) break;
  }
  return unique;
}

function sanitizeWordHistoryRecord(
  wordId: string,
  raw: Partial<LearnerWordHistoryRecord> | undefined
): LearnerWordHistoryRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const safeId = (raw.wordId || wordId || '').trim().slice(0, 64);
  const japanese = typeof raw.japanese === 'string' ? raw.japanese.trim().slice(0, 48) : '';
  if (!safeId || !japanese) return null;

  const stage: WordAcquisitionState = VALID_STAGES.includes(
    raw.stage as WordAcquisitionState
  )
    ? (raw.stage as WordAcquisitionState)
    : 'encountered';

  return {
    wordId: safeId,
    japanese,
    reading: typeof raw.reading === 'string' ? raw.reading.trim().slice(0, 64) : japanese,
    romaji: typeof raw.romaji === 'string' ? raw.romaji.trim().slice(0, 80) : '',
    meaning: typeof raw.meaning === 'string' ? raw.meaning.trim().slice(0, 96) : '',
    stage,
    encounters: clampNumber(raw.encounters, 0, 10000, 1),
    recognitionHits: clampNumber(raw.recognitionHits, 0, 10000, 0),
    contextualHits: clampNumber(raw.contextualHits, 0, 10000, 0),
    receptiveHits: clampNumber(raw.receptiveHits, 0, 10000, 0),
    productiveUses: clampNumber(raw.productiveUses, 0, 10000, 0),
    mistakeCount: clampNumber(raw.mistakeCount, 0, 10000, 0),
    hintCount: clampNumber(raw.hintCount, 0, 10000, 0),
    seenContextIds: sanitizeStringList(raw.seenContextIds, 20, 64),
    lastSeenAt: clampNumber(raw.lastSeenAt, 0, 9999999999999, Date.now()),
    nextReviewAt: clampNumber(raw.nextReviewAt, 0, 9999999999999, Date.now()),
  };
}

function sanitizeOriginalSentenceLog(arr: unknown): OriginalSentenceEntry[] {
  if (!Array.isArray(arr)) return [];
  const results: OriginalSentenceEntry[] = [];
  for (const raw of arr.slice(0, 30)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<OriginalSentenceEntry>;
    const japanese = typeof item.japanese === 'string' ? item.japanese.trim().slice(0, 200) : '';
    if (!japanese) continue;
    results.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 64) : `orig-${Date.now()}-${results.length}`,
      japanese,
      targetWordId: typeof item.targetWordId === 'string' ? item.targetWordId.trim().slice(0, 64) : '',
      targetWord: typeof item.targetWord === 'string' ? item.targetWord.trim().slice(0, 48) : '',
      feedbackSummary:
        typeof item.feedbackSummary === 'string'
          ? item.feedbackSummary.trim().slice(0, 240)
          : '',
      naturalModel:
        typeof item.naturalModel === 'string'
          ? item.naturalModel.trim().slice(0, 200)
          : japanese,
      createdAt: clampNumber(item.createdAt, 0, 9999999999999, Date.now()),
    });
  }
  return results;
}

export interface SanitizedSentenceKnowledgeDoc extends LearnerSentenceKnowledgeProfile {
  userId: string;
}

/**
 * Produces a strictly bounded payload synchronized verbatim with
 * firebase-blueprint.json (SentenceKnowledgeDoc) and firestore.rules.
 */
export function sanitizeSentenceKnowledgePayload(
  knowledge: LearnerSentenceKnowledgeProfile,
  userId: string
): SanitizedSentenceKnowledgeDoc {
  const sanitizedHistory: Record<string, LearnerWordHistoryRecord> = {};
  const entries = Object.entries(knowledge.wordHistory || {}).slice(0, 250);
  for (const [key, val] of entries) {
    const clean = sanitizeWordHistoryRecord(key, val);
    if (clean) {
      sanitizedHistory[clean.wordId] = clean;
    }
  }

  const recentActivityTypes = (knowledge.recentActivityTypes || [])
    .filter((t): t is SentenceActivityType => VALID_ACTIVITY_TYPES.includes(t))
    .slice(0, 20);

  return {
    userId: (userId || 'guest').slice(0, 128),
    adaptiveLevel: VALID_TIERS.includes(knowledge.adaptiveLevel)
      ? knowledge.adaptiveLevel
      : 'beginner',
    wordHistory: sanitizedHistory,
    knownGrammarIds: sanitizeStringList(knowledge.knownGrammarIds, 100, 64),
    familiarStructures: sanitizeStringList(knowledge.familiarStructures, 100, 96),
    recentChallengeIds: sanitizeStringList(knowledge.recentChallengeIds, 40, 80),
    recentActivityTypes,
    independentSentencesCompleted: clampNumber(
      knowledge.independentSentencesCompleted,
      0,
      100000,
      0
    ),
    sentenceConstructionsCompleted: clampNumber(
      knowledge.sentenceConstructionsCompleted,
      0,
      100000,
      0
    ),
    contextualUnderstandingScore: clampNumber(
      knowledge.contextualUnderstandingScore,
      0,
      100,
      0
    ),
    retentionScore: clampNumber(knowledge.retentionScore, 0, 100, 0),
    totalAttempts: clampNumber(knowledge.totalAttempts, 0, 500000, 0),
    originalSentencesLog: sanitizeOriginalSentenceLog(knowledge.originalSentencesLog),
    updatedAtMs: clampNumber(knowledge.updatedAtMs, 0, 9999999999999, Date.now()),
  };
}

export function hydrateSentenceKnowledge(
  raw: Record<string, unknown> | null | undefined,
  fallback: LearnerSentenceKnowledgeProfile
): LearnerSentenceKnowledgeProfile {
  if (!raw || typeof raw !== 'object') return fallback;
  const merged: LearnerSentenceKnowledgeProfile = {
    adaptiveLevel: VALID_TIERS.includes(raw.adaptiveLevel as AdaptiveProficiencyTier)
      ? (raw.adaptiveLevel as AdaptiveProficiencyTier)
      : fallback.adaptiveLevel,
    wordHistory:
      raw.wordHistory && typeof raw.wordHistory === 'object'
        ? (raw.wordHistory as Record<string, LearnerWordHistoryRecord>)
        : fallback.wordHistory,
    knownGrammarIds: Array.isArray(raw.knownGrammarIds)
      ? sanitizeStringList(raw.knownGrammarIds, 100, 64)
      : fallback.knownGrammarIds,
    familiarStructures: Array.isArray(raw.familiarStructures)
      ? sanitizeStringList(raw.familiarStructures, 100, 96)
      : fallback.familiarStructures,
    recentChallengeIds: Array.isArray(raw.recentChallengeIds)
      ? sanitizeStringList(raw.recentChallengeIds, 40, 80)
      : fallback.recentChallengeIds,
    recentActivityTypes: Array.isArray(raw.recentActivityTypes)
      ? (raw.recentActivityTypes as SentenceActivityType[]).filter((t) =>
          VALID_ACTIVITY_TYPES.includes(t)
        )
      : fallback.recentActivityTypes,
    independentSentencesCompleted: clampNumber(
      raw.independentSentencesCompleted,
      0,
      100000,
      fallback.independentSentencesCompleted
    ),
    sentenceConstructionsCompleted: clampNumber(
      raw.sentenceConstructionsCompleted,
      0,
      100000,
      fallback.sentenceConstructionsCompleted
    ),
    contextualUnderstandingScore: clampNumber(
      raw.contextualUnderstandingScore,
      0,
      100,
      fallback.contextualUnderstandingScore
    ),
    retentionScore: clampNumber(
      raw.retentionScore,
      0,
      100,
      fallback.retentionScore
    ),
    totalAttempts: clampNumber(raw.totalAttempts, 0, 500000, fallback.totalAttempts),
    originalSentencesLog: sanitizeOriginalSentenceLog(raw.originalSentencesLog),
    updatedAtMs: clampNumber(raw.updatedAtMs, 0, 9999999999999, fallback.updatedAtMs),
  };

  const sanitized = sanitizeSentenceKnowledgePayload(merged, 'hydrate');
  const { userId: _drop, ...cleanProfile } = sanitized;
  return cleanProfile;
}

export function loadLocalSentenceKnowledge(
  uid: string,
  fallback: LearnerSentenceKnowledgeProfile
): LearnerSentenceKnowledgeProfile {
  try {
    const rawStr = window.localStorage.getItem(getStorageKey(uid));
    if (!rawStr) return fallback;
    const parsed = JSON.parse(rawStr) as Record<string, unknown>;
    return hydrateSentenceKnowledge(parsed, fallback);
  } catch {
    return fallback;
  }
}

export function saveLocalSentenceKnowledge(
  uid: string,
  knowledge: LearnerSentenceKnowledgeProfile
): void {
  try {
    const sanitized = sanitizeSentenceKnowledgePayload(knowledge, uid);
    const { userId: _drop, ...clean } = sanitized;
    window.localStorage.setItem(getStorageKey(uid), JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function isCloudSyncEligible(uid: string | null | undefined): uid is string {
  return Boolean(uid && uid !== 'guest' && /^[a-zA-Z0-9_-]{4,128}$/.test(uid));
}

/**
 * Loads persisted learner sentence knowledge from Firestore (for signed-in users)
 * with seamless user-scoped localStorage cache fallback.
 */
export async function loadSentenceKnowledge(
  uid: string | null | undefined,
  _profile: LearnerProfile,
  initialFallback: LearnerSentenceKnowledgeProfile
): Promise<LearnerSentenceKnowledgeProfile> {
  const effectiveUid = uid || 'guest';
  const localCached = loadLocalSentenceKnowledge(effectiveUid, initialFallback);

  if (!isCloudSyncEligible(uid)) {
    return localCached;
  }

  const docPath = getKnowledgeDocPath(uid);
  const docRef = doc(db, 'users', uid, 'learning', 'sentence_knowledge');

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const cloudKnowledge = hydrateSentenceKnowledge(
        snap.data() as Record<string, unknown>,
        initialFallback
      );
      // Merge newest state if local cache has newer updates from an offline/fast refresh
      const chosen =
        localCached.updatedAtMs > cloudKnowledge.updatedAtMs &&
        localCached.totalAttempts > cloudKnowledge.totalAttempts
          ? localCached
          : cloudKnowledge;
      saveLocalSentenceKnowledge(uid, chosen);
      return chosen;
    }

    // Document does not exist yet — create it cleanly when parent /users/{uid} exists
    const sanitized = sanitizeSentenceKnowledgePayload(localCached, uid);
    await setDoc(docRef, {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return localCached;
  } catch (error) {
    // Log structured Firestore diagnostic without crashing the studio if offline
    try {
      handleFirestoreError(error, OperationType.GET, docPath);
    } catch (diagErr) {
      console.warn('Sentence knowledge cloud sync deferred to local cache:', diagErr);
    }
    return localCached;
  }
}

/**
 * Persists learner sentence knowledge to user-scoped localStorage immediately
 * and syncs to Firestore /users/{uid}/learning/sentence_knowledge for authenticated users.
 */
export async function saveSentenceKnowledge(
  uid: string | null | undefined,
  knowledge: LearnerSentenceKnowledgeProfile
): Promise<void> {
  const effectiveUid = uid || 'guest';
  saveLocalSentenceKnowledge(effectiveUid, knowledge);

  if (!isCloudSyncEligible(uid)) {
    return;
  }

  const docPath = getKnowledgeDocPath(uid);
  const docRef = doc(db, 'users', uid, 'learning', 'sentence_knowledge');
  const sanitized = sanitizeSentenceKnowledgePayload(knowledge, uid);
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
      console.warn('Sentence knowledge cloud save warning:', diagErr);
    }
  }
}
