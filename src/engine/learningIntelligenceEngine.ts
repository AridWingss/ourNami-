import { JAPANESE_UNITS } from '../data/languageCatalog';
import { LearnerProfile } from '../types/nami';
import {
  AdaptiveActivityType,
  AdaptiveAttentionTarget,
  AppLearningSection,
  AssistanceLevel,
  DimensionEvidence,
  ExerciseDifficultyTier,
  FsrsRetentionState,
  HonestMasteryStatus,
  InteractionOutcome,
  KnowledgeItemKind,
  KnowledgeItemMemory,
  LanguageSkillId,
  LanguageSkillProfile,
  LearnerIntelligenceProfile,
  LearningEvent,
  LearningEventInput,
  MemoryDimensionKey,
  MistakeCategory,
  MistakePatternRecord,
  RealLearningOutcomes,
  SkillTrend,
  ThreeLevelFeedback,
} from '../types/learningIntelligence';
import {
  extractKnowledgeIdsFromSentence,
  getKnowledgeGraphNode,
  getRelatedConfusables,
  resolveKnowledgeIdFromJapanese,
} from './knowledgeGraph';
import { japaneseToRomaji } from './romajiHelper';

export const LEARNING_INTELLIGENCE_VERSION = 1;
export const MAX_RECENT_LEARNING_EVENTS = 120;
const DAY_MS = 24 * 60 * 60 * 1000;

export const ALL_LANGUAGE_SKILL_IDS: readonly LanguageSkillId[] = [
  'vocabulary',
  'grammar',
  'reading',
  'listening',
  'sentence_construction',
  'speaking',
  'independent_expression',
  'conversation',
  'contextual_understanding',
] as const;

export interface SkillDisplayMeta {
  skillId: LanguageSkillId;
  label: string;
  shortLabel: string;
  description: string;
  practiceDestination: AdaptiveAttentionTarget['targetDestination'];
}

const SKILL_DISPLAY_META: Record<LanguageSkillId, SkillDisplayMeta> = {
  vocabulary: {
    skillId: 'vocabulary',
    label: 'Vocabulary Recall',
    shortLabel: 'Vocabulary',
    description: 'Recognizing and actively recalling Japanese words without hints.',
    practiceDestination: 'practice_quiz',
  },
  grammar: {
    skillId: 'grammar',
    label: 'Grammar & Particles',
    shortLabel: 'Grammar',
    description: 'Applying particles (o, wa, ga, ka, de, ni) and polite forms accurately.',
    practiceDestination: 'practice_build',
  },
  reading: {
    skillId: 'reading',
    label: 'Reading Comprehension',
    shortLabel: 'Reading',
    description: 'Understanding Japanese phrases and short lines in context.',
    practiceDestination: 'lesson_unit',
  },
  listening: {
    skillId: 'listening',
    label: 'Listening Comprehension',
    shortLabel: 'Listening',
    description: 'Catching spoken Japanese words and meaning from audio alone.',
    practiceDestination: 'practice_listen',
  },
  sentence_construction: {
    skillId: 'sentence_construction',
    label: 'Sentence Construction',
    shortLabel: 'Sentences',
    description: 'Putting known words and particles into natural Japanese word order.',
    practiceDestination: 'practice_build',
  },
  speaking: {
    skillId: 'speaking',
    label: 'Speaking & Pronunciation',
    shortLabel: 'Speaking',
    description: 'Saying Japanese phrases aloud clearly and comfortably.',
    practiceDestination: 'lesson_unit',
  },
  independent_expression: {
    skillId: 'independent_expression',
    label: 'Independent Expression',
    shortLabel: 'Expression',
    description: 'Building your own Japanese phrases without step-by-step scaffolding.',
    practiceDestination: 'sentence_formation',
  },
  conversation: {
    skillId: 'conversation',
    label: 'Conversation Flow',
    shortLabel: 'Conversation',
    description: 'Responding appropriately in real-world Japanese exchanges.',
    practiceDestination: 'conversation',
  },
  contextual_understanding: {
    skillId: 'contextual_understanding',
    label: 'Contextual Understanding',
    shortLabel: 'Context',
    description: 'Figuring out new words and natural usage from everyday situations.',
    practiceDestination: 'sentence_formation',
  },
};

export function getAdaptiveSkillDisplayMeta(
  skillId: LanguageSkillId
): SkillDisplayMeta {
  return SKILL_DISPLAY_META[skillId];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function emptyDimension(): DimensionEvidence {
  return {
    score: 0,
    attempts: 0,
    successes: 0,
    independentSuccesses: 0,
    lastTestedAt: 0,
  };
}

function createInitialFsrsState(nowMs: number): FsrsRetentionState {
  return {
    stabilityDays: 1.0,
    difficulty: 5.0,
    retrievability: 1.0,
    lapses: 0,
    reps: 0,
    lastSuccessAt: 0,
    nextReviewAt: nowMs + DAY_MS,
  };
}

function createInitialSkillProfile(skillId: LanguageSkillId): LanguageSkillProfile {
  return {
    skillId,
    estimatedAbility: 0,
    confidence: 0,
    evidenceCount: 0,
    recentOutcomes: [],
    recentAccuracy: 0,
    independentAttempts: 0,
    independentSuccesses: 0,
    retentionStrength: 0,
    lastPracticedAt: 0,
    trend: 'steady',
  };
}

export function createInitialKnowledgeItemMemory(
  itemId: string,
  meta?: { label: string; romaji: string; meaning: string; kind?: KnowledgeItemKind },
  nowMs = Date.now()
): KnowledgeItemMemory {
  const graphNode = getKnowledgeGraphNode(itemId);
  const label = meta?.label || graphNode?.label || itemId;
  const romaji = meta?.romaji || graphNode?.romaji || japaneseToRomaji(label);
  const meaning = meta?.meaning || graphNode?.meaning || '';
  const kind: KnowledgeItemKind = meta?.kind || graphNode?.kind || 'vocabulary';

  return {
    itemId,
    label,
    romaji,
    meaning,
    kind,
    recognition: emptyDimension(),
    recall: emptyDimension(),
    listening: emptyDimension(),
    understanding: emptyDimension(),
    production: emptyDimension(),
    application: emptyDimension(),
    retention: createInitialFsrsState(nowMs),
    appliedContextIds: [],
    mistakeCount: 0,
    hintCount: 0,
    masteryStatus: 'unseen',
    firstSeenAt: nowMs,
    lastSeenAt: nowMs,
  };
}

/**
 * Creates a clean, honest initial LearnerIntelligenceProfile.
 * Never invents mastery or fake skill percentages; optionally hydrates previously seen
 * unit vocabulary from `profile.masteredWordIds` strictly as `fragile` (receptive only).
 */
export function createInitialLearnerIntelligence(
  profile?: Partial<LearnerProfile> | null,
  nowMs = Date.now()
): LearnerIntelligenceProfile {
  const skills = {} as Record<LanguageSkillId, LanguageSkillProfile>;
  for (const skillId of ALL_LANGUAGE_SKILL_IDS) {
    skills[skillId] = createInitialSkillProfile(skillId);
  }

  const knowledgeMemory: Record<string, KnowledgeItemMemory> = {};
  const priorWordIds = profile?.masteredWordIds || [];
  for (const wordId of priorWordIds) {
    const node = getKnowledgeGraphNode(wordId);
    if (!node) continue;
    const item = createInitialKnowledgeItemMemory(
      wordId,
      {
        label: node.label,
        romaji: node.romaji,
        meaning: node.meaning,
        kind: node.kind,
      },
      nowMs
    );
    // Honest hydration: prior lesson completion means the learner has seen/recognized the word,
    // NOT that they have durable mastery or independent production yet.
    item.recognition = {
      score: 45,
      attempts: 1,
      successes: 1,
      independentSuccesses: 0,
      lastTestedAt: nowMs,
    };
    item.retention = {
      stabilityDays: 1.5,
      difficulty: 5.0,
      retrievability: 0.9,
      lapses: 0,
      reps: 1,
      lastSuccessAt: nowMs,
      nextReviewAt: nowMs + Math.round(1.5 * DAY_MS),
    };
    item.masteryStatus = 'fragile';
    knowledgeMemory[wordId] = item;
  }

  return {
    version: LEARNING_INTELLIGENCE_VERSION,
    languageCode: profile?.targetLanguage || 'ja',
    knowledgeMemory,
    skills,
    mistakePatterns: {},
    recentEvents: [],
    totalEventsRecorded: 0,
    lastAdaptiveFocusId: '',
    lastAdaptiveFocusAt: 0,
    updatedAtMs: nowMs,
  };
}

// ============================================================================
// FSRS-INSPIRED MEMORY, RECALL & RETENTION ENGINE
// ============================================================================

/**
 * FSRS power forgetting curve: R(t, S) = (1 + t / (9 * S))^-1
 * When elapsedDays === 0, retrievability is 1.0.
 * When elapsedDays === S, retrievability is 0.9 (90%).
 */
export function computeRetrievability(
  stabilityDays: number,
  elapsedDays: number
): number {
  const safeS = Math.max(0.25, stabilityDays);
  const safeT = Math.max(0, elapsedDays);
  const r = Math.pow(1 + safeT / (9 * safeS), -1);
  return Math.round(clamp(r, 0, 1) * 1000) / 1000;
}

export function getEffectiveRetrievability(
  item: KnowledgeItemMemory,
  nowMs = Date.now()
): number {
  const anchor = item.retention.lastSuccessAt || item.lastSeenAt;
  if (!anchor) return 0;
  const elapsedDays = Math.max(0, (nowMs - anchor) / DAY_MS);
  return computeRetrievability(item.retention.stabilityDays, elapsedDays);
}

export function updateFsrsRetention(
  current: FsrsRetentionState,
  params: {
    outcome: InteractionOutcome;
    hintUsed: boolean;
    isIndependent: boolean;
    nowMs: number;
  }
): FsrsRetentionState {
  const { outcome, hintUsed, isIndependent, nowMs } = params;
  const anchor = current.lastSuccessAt || nowMs;
  const elapsedDays = Math.max(0, (nowMs - anchor) / DAY_MS);
  const currentR = computeRetrievability(current.stabilityDays, elapsedDays);

  let nextStability = current.stabilityDays;
  let nextDifficulty = current.difficulty;
  let nextLapses = current.lapses;
  let nextLastSuccessAt = current.lastSuccessAt;

  if (outcome === 'correct') {
    // Spacing bonus: successfully recalling when retrievability has dipped strengthens memory more
    const spacingBonus = 1 + (1 - currentR) * 1.45;
    const difficultyFactor = clamp(1.35 - (current.difficulty - 1) * 0.08, 0.55, 1.35);

    if (isIndependent && !hintUsed) {
      const growth = Math.max(1.35, 1.55 * spacingBonus * difficultyFactor);
      nextStability = clamp(
        current.reps === 0 ? 1.8 : current.stabilityDays * growth,
        0.8,
        180
      );
      nextDifficulty = clamp(current.difficulty - 0.35, 1.0, 10.0);
    } else {
      // Hint or heavy scaffold gives a smaller stability lift so hints never fake durable memory
      const assistedGrowth = Math.max(1.1, 1.2 * difficultyFactor);
      nextStability = clamp(
        current.reps === 0 ? 1.1 : current.stabilityDays * assistedGrowth,
        0.6,
        60
      );
      nextDifficulty = clamp(current.difficulty + 0.05, 1.0, 10.0);
    }
    nextLastSuccessAt = nowMs;
  } else if (outcome === 'partial') {
    nextStability = clamp(current.stabilityDays * 0.85, 0.5, 45);
    nextDifficulty = clamp(current.difficulty + 0.25, 1.0, 10.0);
    nextLastSuccessAt = current.lastSuccessAt || nowMs;
  } else {
    // Incorrect: memory lapse resets stability downward and schedules timely re-check
    nextLapses = current.lapses + 1;
    nextStability = clamp(current.stabilityDays * 0.42, 0.4, 21);
    nextDifficulty = clamp(current.difficulty + 0.65, 1.0, 10.0);
  }

  // Schedule next review when retrievability is expected to reach ~0.85 (t ≈ 1.588 * S)
  const intervalDays =
    outcome === 'incorrect'
      ? Math.max(0.35, nextStability * 0.6)
      : Math.max(0.75, nextStability * 1.45);

  const nextRetrievability =
    outcome === 'incorrect'
      ? Math.min(0.45, currentR)
      : outcome === 'partial'
      ? clamp(Math.max(0.55, currentR), 0, 0.85)
      : 1.0;

  return {
    stabilityDays: Math.round(nextStability * 100) / 100,
    difficulty: Math.round(nextDifficulty * 100) / 100,
    retrievability: Math.round(nextRetrievability * 1000) / 1000,
    lapses: nextLapses,
    reps: current.reps + 1,
    lastSuccessAt: nextLastSuccessAt,
    nextReviewAt: Math.round(nowMs + intervalDays * DAY_MS),
  };
}

/**
 * Computes honest mastery status for a KnowledgeItemMemory at `nowMs`.
 * Strictly requires multi-dimensional evidence + retention stability for `durable_mastery`.
 * Can legitimately decay if unmaintained over time.
 */
export function computeHonestMasteryStatus(
  item: KnowledgeItemMemory,
  nowMs = Date.now()
): HonestMasteryStatus {
  const totalAttempts =
    item.recognition.attempts +
    item.recall.attempts +
    item.listening.attempts +
    item.understanding.attempts +
    item.production.attempts +
    item.application.attempts;

  if (totalAttempts === 0) return 'unseen';

  const liveR = getEffectiveRetrievability(item, nowMs);
  const receptiveScore = Math.max(
    item.recognition.score,
    item.listening.score,
    item.understanding.score
  );
  const activeScore = Math.max(
    item.recall.score,
    item.production.score,
    item.application.score
  );
  const totalIndependentSuccesses =
    item.recognition.independentSuccesses +
    item.recall.independentSuccesses +
    item.listening.independentSuccesses +
    item.understanding.independentSuccesses +
    item.production.independentSuccesses +
    item.application.independentSuccesses;

  const hasProductiveEvidence =
    item.production.independentSuccesses >= 1 ||
    item.application.independentSuccesses >= 1 ||
    item.recall.independentSuccesses >= 2;

  const distinctContexts = item.appliedContextIds.length;

  // Durable Mastery requires receptive + active/productive + multi-context + FSRS stability + live retrievability
  if (
    receptiveScore >= 78 &&
    activeScore >= 75 &&
    hasProductiveEvidence &&
    item.retention.stabilityDays >= 4.0 &&
    liveR >= 0.7 &&
    (distinctContexts >= 2 || totalIndependentSuccesses >= 4)
  ) {
    return 'durable_mastery';
  }

  // Reliable requires both receptive AND active recall/production with live retention
  if (
    receptiveScore >= 68 &&
    activeScore >= 60 &&
    totalIndependentSuccesses >= 2 &&
    liveR >= 0.55
  ) {
    return 'reliable';
  }

  // Developing requires meaningful evidence across at least 2 attempts with passing score
  if (
    (receptiveScore >= 60 || activeScore >= 50) &&
    totalAttempts >= 2 &&
    liveR >= 0.4
  ) {
    return 'developing';
  }

  return 'fragile';
}

// ============================================================================
// DIMENSION MAPPING & SKILL SEPARATION
// ============================================================================

function getDimensionsForExercise(
  exerciseType: AdaptiveActivityType,
  primarySkill: LanguageSkillId
): MemoryDimensionKey[] {
  switch (exerciseType) {
    case 'meaning_recognition':
      return ['recognition'];
    case 'independent_vocabulary_recall':
    case 'delayed_reassessment':
      return ['recall', 'recognition'];
    case 'listening_based_recall':
    case 'listening_comprehension':
      return ['listening', 'recognition'];
    case 'reading_comprehension':
      return ['recognition', 'understanding'];
    case 'contextual_vocabulary_usage':
      return ['understanding', 'application'];
    case 'grammar_application':
    case 'particle_practice':
    case 'error_correction':
      return ['understanding', 'production'];
    case 'sentence_reconstruction':
      return ['understanding', 'production'];
    case 'sentence_creation':
    case 'guided_expression':
    case 'independent_expression':
      return ['production', 'application', 'recall'];
    case 'conversation_application':
      return ['production', 'application', 'listening'];
    case 'mixed_skill_retrieval':
      return primarySkill === 'listening'
        ? ['listening', 'recall']
        : ['recall', 'production'];
    default:
      return ['recognition'];
  }
}

function outcomeNumericValue(
  outcome: InteractionOutcome,
  hintUsed: boolean,
  isIndependent: boolean
): number {
  if (outcome === 'correct') {
    if (isIndependent && !hintUsed) return 1.0;
    if (hintUsed) return 0.72;
    return 0.85;
  }
  if (outcome === 'partial') return 0.5;
  return 0.0;
}

function updateDimensionEvidence(
  current: DimensionEvidence,
  params: {
    outcome: InteractionOutcome;
    hintUsed: boolean;
    isIndependent: boolean;
    nowMs: number;
  }
): DimensionEvidence {
  const { outcome, hintUsed, isIndependent, nowMs } = params;
  const val = outcomeNumericValue(outcome, hintUsed, isIndependent) * 100;
  const nextAttempts = current.attempts + 1;
  // Faster adaptation early, smoother stability once observed many times
  const alpha = current.attempts === 0 ? 0.65 : current.attempts < 4 ? 0.42 : 0.28;
  const baseline = current.attempts === 0 ? (outcome === 'correct' ? 50 : 20) : current.score;
  const nextScore = Math.round(clamp(baseline * (1 - alpha) + val * alpha, 0, 100));

  return {
    score: nextScore,
    attempts: nextAttempts,
    successes: current.successes + (outcome === 'correct' ? 1 : 0),
    independentSuccesses:
      current.independentSuccesses +
      (outcome === 'correct' && isIndependent && !hintUsed ? 1 : 0),
    lastTestedAt: nowMs,
  };
}

function updateSkillProfile(
  current: LanguageSkillProfile,
  params: {
    outcome: InteractionOutcome;
    hintUsed: boolean;
    isIndependent: boolean;
    weight: number; // 1.0 for primary skill, 0.35 for secondary skill
    nowMs: number;
  }
): LanguageSkillProfile {
  const { outcome, hintUsed, isIndependent, weight, nowMs } = params;
  const scoreUnit = outcomeNumericValue(outcome, hintUsed, isIndependent);
  const nextOutcomes = [...current.recentOutcomes, scoreUnit].slice(-10);
  const recentAccuracy = Math.round(
    (nextOutcomes.reduce((sum, v) => sum + v, 0) / nextOutcomes.length) * 100
  );

  const nextEvidenceCount = current.evidenceCount + 1;
  const nextIndAttempts =
    current.independentAttempts + (isIndependent ? 1 : 0);
  const nextIndSuccesses =
    current.independentSuccesses +
    (isIndependent && !hintUsed && outcome === 'correct' ? 1 : 0);

  // Estimate ability conservatively when sample size is small (Bayesian shrinkage toward 45)
  const effectiveAlpha = clamp(0.32 * weight, 0.12, 0.45);
  const rawEstimate =
    current.evidenceCount === 0
      ? Math.round(scoreUnit * 72 + 12)
      : Math.round(
          current.estimatedAbility * (1 - effectiveAlpha) +
            scoreUnit * 100 * effectiveAlpha
        );

  const independencePenalty =
    nextIndAttempts >= 3 && nextIndSuccesses / nextIndAttempts < 0.4 ? 6 : 0;

  const estimatedAbility = Math.round(
    clamp(rawEstimate - independencePenalty, 0, 100)
  );
  const confidence = Math.round(
    clamp(1 - Math.exp(-nextEvidenceCount / 7), 0, 0.98) * 100
  ) / 100;

  let trend: SkillTrend = 'steady';
  if (nextOutcomes.length >= 4) {
    const mid = Math.floor(nextOutcomes.length / 2);
    const earlier =
      nextOutcomes.slice(0, mid).reduce((s, v) => s + v, 0) / mid;
    const recent =
      nextOutcomes.slice(mid).reduce((s, v) => s + v, 0) /
      (nextOutcomes.length - mid);
    if (recent - earlier >= 0.14) trend = 'improving';
    else if (earlier - recent >= 0.14 || recent < 0.45) trend = 'needs_care';
  } else if (recentAccuracy < 50 && nextEvidenceCount >= 2) {
    trend = 'needs_care';
  }

  return {
    ...current,
    estimatedAbility,
    confidence,
    evidenceCount: nextEvidenceCount,
    recentOutcomes: nextOutcomes,
    recentAccuracy,
    independentAttempts: nextIndAttempts,
    independentSuccesses: nextIndSuccesses,
    lastPracticedAt: nowMs,
    trend,
  };
}

// ============================================================================
// 16-CATEGORY MISTAKE INTELLIGENCE & 3-TIER CERTAINTY MODEL
// ============================================================================

const CORE_PARTICLES = ['を', 'は', 'が', 'か', 'と', 'で', 'に', 'へ'];
const POLITE_VERB_MARKERS = ['ます', 'ました', 'ません', 'ください', 'です', 'でした'];

function normalizeJp(text: string): string {
  return (text || '').trim().replace(/[。、？！?!.\s　]/g, '');
}

/**
 * Classifies mistakes into one or more of the 16 MistakeCategory values.
 * Combines explicit signal categories with linguistic & learner-history diagnostics
 * (e.g., recognizing a word in quizzes yet struggling to produce it independently).
 */
export function classifyMistakeFromInteraction(
  input: LearningEventInput,
  state: LearnerIntelligenceProfile
): MistakeCategory[] {
  if (input.outcome === 'correct' && !input.hintUsed) {
    return [];
  }

  const detected = new Set<MistakeCategory>(input.mistakeCategories || []);

  // Even on correct-with-hint in production, check for independent production gap
  const isProductionTask =
    input.primarySkill === 'sentence_construction' ||
    input.primarySkill === 'independent_expression' ||
    input.primarySkill === 'conversation' ||
    input.exerciseType === 'sentence_creation' ||
    input.exerciseType === 'sentence_reconstruction' ||
    input.exerciseType === 'independent_expression';

  const hasStrongRecognitionOnItems = input.knowledgeIds.some((id) => {
    const mem = state.knowledgeMemory[id];
    return mem && mem.recognition.score >= 68 && mem.recognition.attempts >= 1;
  });

  if (
    isProductionTask &&
    hasStrongRecognitionOnItems &&
    (input.outcome !== 'correct' || input.hintUsed)
  ) {
    detected.add('independent_production_gap');
  }

  if (input.outcome === 'correct') {
    return Array.from(detected);
  }

  const learner = normalizeJp(input.learnerResponse);
  const expected = normalizeJp(input.expectedResponse);

  // 1. Check particle errors (missing or swapped Japanese particle)
  const expectedParticles = CORE_PARTICLES.filter((p) => expected.includes(p));
  const learnerParticles = CORE_PARTICLES.filter((p) => learner.includes(p));
  if (
    input.exerciseType === 'particle_practice' ||
    (expectedParticles.length > 0 &&
      expectedParticles.some((p) => !learnerParticles.includes(p)))
  ) {
    detected.add('particle_error');
  }

  // 2. Check word order error (contains major expected pieces, just in different order)
  if (expected.length >= 4 && learner.length >= 4 && learner !== expected) {
    const expectedChars = expected.split('').sort().join('');
    const learnerChars = learner.split('').sort().join('');
    if (expectedChars === learnerChars) {
      detected.add('word_order_error');
    } else if (learner.length + 2 < expected.length) {
      detected.add('missing_sentence_element');
    } else if (learner.length > expected.length + 3) {
      detected.add('unnecessary_sentence_element');
    }
  }

  // 3. Check polite/verb form endings
  const expectedVerbEnd = POLITE_VERB_MARKERS.find((m) => expected.endsWith(m));
  if (expectedVerbEnd && learner.length >= 2 && !learner.endsWith(expectedVerbEnd)) {
    const hasWrongVerbEnd = POLITE_VERB_MARKERS.some(
      (m) => m !== expectedVerbEnd && learner.endsWith(m)
    );
    if (hasWrongVerbEnd) {
      detected.add('incorrect_verb_form');
    }
  }

  // 4. Check similar/confusable expression confusion via Knowledge Graph
  const learnerNodeId = resolveKnowledgeIdFromJapanese(learner);
  if (learnerNodeId) {
    for (const targetId of input.knowledgeIds) {
      const confusables = getRelatedConfusables(targetId);
      if (confusables.some((c) => c.id === learnerNodeId)) {
        detected.add('similar_expression_confusion');
      }
    }
  }

  // 5. Modality- and skill-specific defaults when nothing narrower matched
  if (detected.size === 0) {
    switch (input.primarySkill) {
      case 'listening':
        detected.add('listening_comprehension_error');
        break;
      case 'speaking':
        detected.add('pronunciation_difficulty');
        break;
      case 'reading':
        detected.add('reading_comprehension_error');
        break;
      case 'grammar':
        detected.add('grammar_misunderstanding');
        break;
      case 'sentence_construction':
        detected.add('sentence_construction_difficulty');
        break;
      case 'independent_expression':
      case 'conversation':
        detected.add('independent_production_gap');
        break;
      case 'contextual_understanding':
        detected.add('contextual_usage_error');
        break;
      case 'vocabulary':
      default:
        detected.add(
          input.exerciseType === 'independent_vocabulary_recall' ||
            input.exerciseType === 'delayed_reassessment'
            ? 'vocabulary_recall'
            : hasStrongRecognitionOnItems
            ? 'vocabulary_recall'
            : 'incorrect_word_meaning'
        );
        break;
    }
  }

  return Array.from(detected);
}

function chooseVerificationActivity(
  category: MistakeCategory,
  currentFormat: AdaptiveActivityType
): AdaptiveActivityType {
  // Always pick a DIFFERENT format from the one where the error happened so verification is honest!
  const candidates: Record<MistakeCategory, AdaptiveActivityType[]> = {
    particle_error: ['particle_practice', 'sentence_reconstruction', 'error_correction'],
    word_order_error: ['sentence_reconstruction', 'sentence_creation', 'guided_expression'],
    grammar_misunderstanding: ['grammar_application', 'error_correction', 'sentence_reconstruction'],
    incorrect_verb_form: ['grammar_application', 'sentence_creation', 'error_correction'],
    missing_sentence_element: ['sentence_reconstruction', 'guided_expression', 'error_correction'],
    unnecessary_sentence_element: ['error_correction', 'sentence_reconstruction'],
    sentence_construction_difficulty: ['sentence_reconstruction', 'guided_expression', 'sentence_creation'],
    independent_production_gap: ['guided_expression', 'sentence_creation', 'independent_expression'],
    listening_comprehension_error: ['listening_based_recall', 'listening_comprehension', 'mixed_skill_retrieval'],
    pronunciation_difficulty: ['listening_based_recall', 'guided_expression'],
    reading_comprehension_error: ['reading_comprehension', 'contextual_vocabulary_usage'],
    contextual_usage_error: ['contextual_vocabulary_usage', 'sentence_creation'],
    similar_expression_confusion: ['contextual_vocabulary_usage', 'meaning_recognition', 'independent_vocabulary_recall'],
    vocabulary_recall: ['independent_vocabulary_recall', 'listening_based_recall', 'delayed_reassessment'],
    vocabulary_knowledge: ['meaning_recognition', 'contextual_vocabulary_usage', 'independent_vocabulary_recall'],
    incorrect_word_meaning: ['contextual_vocabulary_usage', 'listening_based_recall', 'meaning_recognition'],
  };

  const options = candidates[category] || ['mixed_skill_retrieval'];
  return options.find((opt) => opt !== currentFormat) || options[0];
}

function describeSuspectedCause(category: MistakeCategory): string {
  switch (category) {
    case 'particle_error':
      return 'Particle choice (like を o, は wa, or が ga) is not yet automatic in context.';
    case 'word_order_error':
      return 'Japanese word order places the request or verb at the end, which differs from English.';
    case 'missing_sentence_element':
      return 'A connecting particle or polite ending was left out while building the sentence.';
    case 'unnecessary_sentence_element':
      return 'An extra word or particle was included that is not needed in natural Japanese.';
    case 'incorrect_verb_form':
      return 'The polite verb or request ending needs a quick refresher in context.';
    case 'independent_production_gap':
      return 'You recognize these words well, and now your brain is building the bridge to produce them without prompts.';
    case 'similar_expression_confusion':
      return 'Two related Japanese words are blending together — contrasting them in clear situations helps separate them.';
    case 'listening_comprehension_error':
      return 'Spoken Japanese sounded faster or blended together without visual cues.';
    case 'pronunciation_difficulty':
      return 'The spoken rhythm or vowel sounds need another calm repeat-after-Nami pass.';
    case 'reading_comprehension_error':
      return 'Connecting the Japanese phrase directly to its meaning took extra effort.';
    case 'contextual_usage_error':
      return 'The word is familiar, but how it behaves inside a real situation is still settling in.';
    case 'vocabulary_recall':
      return 'Memory for this word is fading slightly when asked to recall it actively.';
    case 'grammar_misunderstanding':
      return 'The underlying grammar rule needs a simpler example before independent use.';
    case 'sentence_construction_difficulty':
      return 'Combining multiple familiar words into one sentence is still developing.';
    case 'vocabulary_knowledge':
    case 'incorrect_word_meaning':
    default:
      return 'The meaning link for this word is still fresh and benefits from another contextual sighting.';
  }
}

// ============================================================================
// 3-LEVEL INTELLIGENT FEEDBACK ENGINE (ALWAYS WITH ROMAJI)
// ============================================================================

export function buildThreeLevelFeedback(params: {
  learnerResponse: string;
  expectedResponse: string;
  expectedRomaji?: string;
  expectedMeaning?: string;
  mistakeCategories: MistakeCategory[];
  isRecurringPattern: boolean;
  outcome: InteractionOutcome;
}): ThreeLevelFeedback {
  const {
    expectedResponse,
    expectedRomaji,
    expectedMeaning,
    mistakeCategories,
    isRecurringPattern,
    outcome,
  } = params;

  const romaji = expectedRomaji || japaneseToRomaji(expectedResponse);
  const primaryCategory = mistakeCategories[0];

  if (outcome === 'correct') {
    return {
      level1Correction: `${expectedResponse} (${romaji})${
        expectedMeaning ? ` — "${expectedMeaning}"` : ''
      }`,
      level2Explanation:
        'Clean and natural Japanese! Using it actively strengthens long-term memory.',
      level3RetryPrompt: 'Keep going — try using this phrase in a new situation next.',
      isRecurringPattern: false,
    };
  }

  // Level 1: Clear, gentle correction with Romaji
  const level1Correction = `Natural Japanese: ${expectedResponse} (${romaji})${
    expectedMeaning ? ` — "${expectedMeaning}"` : ''
  }`;

  // Level 2: Simple explanation (deeper conceptual guidance when recurring!)
  let level2Explanation =
    'Take a quick look at each piece together — Japanese builds meaning step by step.';

  switch (primaryCategory) {
    case 'particle_error':
      level2Explanation = isRecurringPattern
        ? 'Recurring pattern noticed: particles follow the word they mark. Think of を (o) as pointing to what you want, は (wa) as naming the topic, and が (ga) as highlighting what you like.'
        : 'Particles sit right after the word they mark — for example, を (o) marks the item you are asking for.';
      break;
    case 'word_order_error':
      level2Explanation = isRecurringPattern
        ? 'Recurring pattern noticed: in Japanese, the action or polite request (like ください kudasai / です desu) always lands at the very end of the sentence.'
        : 'In Japanese, put the item or topic first and finish with the verb or polite request at the end.';
      break;
    case 'missing_sentence_element':
      level2Explanation = isRecurringPattern
        ? 'Recurring pattern noticed: check for the small glue word (particle) or polite ending (です desu / ください kudasai) before submitting.'
        : 'A small connecting word or polite ending completes the Japanese phrase cleanly.';
      break;
    case 'independent_production_gap':
      level2Explanation = isRecurringPattern
        ? 'You already recognize these words well! Moving from recognition to making sentences takes a few guided tries — say the Romaji aloud as you build it.'
        : 'Recognizing a word and producing it are two different muscles — this guided practice bridges the gap.';
      break;
    case 'similar_expression_confusion':
      level2Explanation = isRecurringPattern
        ? 'Recurring pattern noticed: two similar words crossed wires. Anchor this one to its exact sound and everyday situation.'
        : 'Watch out — this word looks or sounds close to another familiar Japanese word.';
      break;
    case 'listening_comprehension_error':
      level2Explanation = isRecurringPattern
        ? 'Listen once more to the rhythm of each syllable while following the Romaji — your ear will lock onto the sound pattern.'
        : 'Replay the audio slowly and match each sound chunk to the Romaji.';
      break;
    case 'contextual_usage_error':
      level2Explanation = isRecurringPattern
        ? 'Focus on the familiar words around the new word — they act like clues showing how it fits naturally.'
        : 'Look at how the familiar words around it frame the meaning in this scene.';
      break;
    default:
      level2Explanation = isRecurringPattern
        ? `This item popped up again — say "${romaji}" once aloud and picture its meaning before moving on.`
        : `Connect the sound "${romaji}" directly with "${expectedMeaning || 'its meaning'}".`;
      break;
  }

  // Level 3: Guided retry opportunity
  const level3RetryPrompt = isRecurringPattern
    ? `Try building or saying "${expectedResponse}" (${romaji}) once more without peeking at hints — we'll revisit it lightly soon to lock it in.`
    : `Tap listen once and try "${expectedResponse}" (${romaji}) again to strengthen recall.`;

  return {
    level1Correction,
    level2Explanation,
    level3RetryPrompt,
    isRecurringPattern,
    mistakeCategory: primaryCategory,
  };
}

// ============================================================================
// CORE SHARED LEARNING EVENT RECORDER
// ============================================================================

export function recordLearningInteraction(
  currentState: LearnerIntelligenceProfile,
  input: LearningEventInput
): {
  nextState: LearnerIntelligenceProfile;
  event: LearningEvent;
  feedback: ThreeLevelFeedback;
} {
  const nowMs = input.timestamp ?? Date.now();
  const hintUsed = Boolean(input.hintUsed);
  const isIndependent =
    input.isIndependent !== undefined ? input.isIndependent : !hintUsed;
  const attempts = Math.max(1, input.attempts ?? 1);
  const difficulty: ExerciseDifficultyTier = input.difficulty || 'medium';

  // Ensure knowledgeIds are populated (fall back to extracting from expectedResponse)
  const resolvedKnowledgeIds =
    input.knowledgeIds.length > 0
      ? Array.from(new Set(input.knowledgeIds))
      : extractKnowledgeIdsFromSentence(input.expectedResponse).slice(0, 4);

  const mistakeCategories = classifyMistakeFromInteraction(
    { ...input, knowledgeIds: resolvedKnowledgeIds, hintUsed, isIndependent },
    currentState
  );

  // Clone mutable maps cleanly (pure function — never mutates currentState)
  const nextKnowledgeMemory: Record<string, KnowledgeItemMemory> = {
    ...currentState.knowledgeMemory,
  };
  const nextSkills: Record<LanguageSkillId, LanguageSkillProfile> = {
    ...currentState.skills,
  };
  const nextMistakePatterns: Record<string, MistakePatternRecord> = {
    ...currentState.mistakePatterns,
  };

  // 1. Update 7-Dimensional Knowledge Item Memory + FSRS Retention
  const targetDimensions = getDimensionsForExercise(
    input.exerciseType,
    input.primarySkill
  );

  for (const itemId of resolvedKnowledgeIds) {
    const existing =
      nextKnowledgeMemory[itemId] ||
      createInitialKnowledgeItemMemory(itemId, input.itemLabels?.[itemId], nowMs);

    const updatedItem: KnowledgeItemMemory = {
      ...existing,
      lastSeenAt: nowMs,
      mistakeCount:
        existing.mistakeCount + (input.outcome !== 'correct' ? 1 : 0),
      hintCount: existing.hintCount + (hintUsed ? 1 : 0),
    };

    for (const dim of targetDimensions) {
      updatedItem[dim] = updateDimensionEvidence(existing[dim], {
        outcome: input.outcome,
        hintUsed,
        isIndependent,
        nowMs,
      });
    }

    if (
      input.outcome === 'correct' &&
      input.contextId &&
      !updatedItem.appliedContextIds.includes(input.contextId)
    ) {
      updatedItem.appliedContextIds = [
        ...updatedItem.appliedContextIds,
        input.contextId,
      ].slice(-12);
    }

    updatedItem.retention = updateFsrsRetention(existing.retention, {
      outcome: input.outcome,
      hintUsed,
      isIndependent,
      nowMs,
    });

    updatedItem.masteryStatus = computeHonestMasteryStatus(updatedItem, nowMs);
    nextKnowledgeMemory[itemId] = updatedItem;
  }

  // 2. Update Strictly Separated 9 Language Skill Profiles
  const primarySkill = input.primarySkill;
  nextSkills[primarySkill] = updateSkillProfile(
    nextSkills[primarySkill] || createInitialSkillProfile(primarySkill),
    {
      outcome: input.outcome,
      hintUsed,
      isIndependent,
      weight: 1.0,
      nowMs,
    }
  );

  const secondarySkills = Array.from(
    new Set((input.secondarySkills || []).filter((s) => s !== primarySkill))
  );
  for (const secSkill of secondarySkills) {
    nextSkills[secSkill] = updateSkillProfile(
      nextSkills[secSkill] || createInitialSkillProfile(secSkill),
      {
        outcome: input.outcome,
        hintUsed,
        isIndependent,
        weight: 0.35,
        nowMs,
      }
    );
  }

  // Recompute retentionStrength per skill based on items that feed into that skill
  const allItems = Object.values(nextKnowledgeMemory);
  if (allItems.length > 0) {
    for (const skillId of ALL_LANGUAGE_SKILL_IDS) {
      const relevant = allItems.filter((item) => {
        const node = getKnowledgeGraphNode(item.itemId);
        return node ? node.dependentSkills.includes(skillId) : skillId === 'vocabulary';
      });
      if (relevant.length > 0) {
        const avgR =
          relevant.reduce((s, it) => s + getEffectiveRetrievability(it, nowMs), 0) /
          relevant.length;
        nextSkills[skillId] = {
          ...nextSkills[skillId],
          retentionStrength: Math.round(avgR * 100),
        };
      }
    }
  }

  // 3. Update Mistake Intelligence (Observed -> Hypothesis -> Supported Diagnosis -> Resolved)
  let improvedAfterPreviousError = false;
  let isRecurringPattern = false;

  if (mistakeCategories.length > 0) {
    for (const category of mistakeCategories) {
      const focusKey =
        category === 'particle_error' ||
        category === 'word_order_error' ||
        category === 'independent_production_gap' ||
        category === 'listening_comprehension_error'
          ? category
          : `${category}:${resolvedKnowledgeIds[0] || primarySkill}`;

      const prev = nextMistakePatterns[focusKey];
      const occurrences = (prev?.occurrences || 0) + 1;
      const sectionsSeen = Array.from(
        new Set<AppLearningSection>([
          ...(prev?.sectionsSeen || []),
          input.section,
        ])
      );
      const formatsSeen = Array.from(
        new Set<AdaptiveActivityType>([
          ...(prev?.formatsSeen || []),
          input.exerciseType,
        ])
      );
      const mergedKnowledgeIds = Array.from(
        new Set([...(prev?.knowledgeIds || []), ...resolvedKnowledgeIds])
      ).slice(0, 8);
      const mergedSkills = Array.from(
        new Set<LanguageSkillId>([
          ...(prev?.relatedSkillIds || []),
          primarySkill,
          ...secondarySkills,
        ])
      ).slice(0, 4);

      // Strict 3-tier certainty progression
      let stage: MistakePatternRecord['stage'] = 'observed';
      let noisePossible = true;

      if (
        (occurrences >= 3 && (formatsSeen.length >= 2 || sectionsSeen.length >= 2)) ||
        occurrences >= 4
      ) {
        stage = 'supported_diagnosis';
        noisePossible = false;
      } else if (occurrences >= 2 || sectionsSeen.length >= 2) {
        stage = 'hypothesis';
        noisePossible = true;
      }

      if (stage === 'hypothesis' || stage === 'supported_diagnosis') {
        isRecurringPattern = true;
      }

      nextMistakePatterns[focusKey] = {
        id: focusKey,
        category,
        knowledgeIds: mergedKnowledgeIds,
        relatedSkillIds: mergedSkills,
        stage,
        occurrences,
        sectionsSeen,
        formatsSeen,
        suspectedCause: describeSuspectedCause(category),
        verificationActivityType: chooseVerificationActivity(
          category,
          input.exerciseType
        ),
        resolvedCount: prev?.reassessmentPassed ? 0 : prev?.resolvedCount || 0,
        reassessmentPassed: false,
        noisePossible,
        firstSeenAt: prev?.firstSeenAt || nowMs,
        lastSeenAt: nowMs,
      };
    }
  } else if (input.outcome === 'correct' && isIndependent && !hintUsed) {
    // Check whether this independent success resolves or improves any active mistake pattern
    for (const [patternId, pattern] of Object.entries(nextMistakePatterns)) {
      if (pattern.reassessmentPassed) continue;
      const overlapsKnowledge =
        resolvedKnowledgeIds.length > 0 &&
        pattern.knowledgeIds.some((id) => resolvedKnowledgeIds.includes(id));
      const overlapsSkill = pattern.relatedSkillIds.includes(primarySkill);
      const matchesVerification =
        pattern.verificationActivityType === input.exerciseType;

      if (overlapsKnowledge || (overlapsSkill && matchesVerification)) {
        improvedAfterPreviousError = true;
        const nextResolvedCount = pattern.resolvedCount + 1;
        const passedReassessment =
          nextResolvedCount >= 2 ||
          (matchesVerification && nextResolvedCount >= 1);

        nextMistakePatterns[patternId] = {
          ...pattern,
          resolvedCount: nextResolvedCount,
          reassessmentPassed: passedReassessment,
          lastSeenAt: nowMs,
        };
      }
    }
  }

  // 4. Build 3-Level Feedback
  const firstMeta = resolvedKnowledgeIds[0]
    ? nextKnowledgeMemory[resolvedKnowledgeIds[0]]
    : undefined;
  const feedback = buildThreeLevelFeedback({
    learnerResponse: input.learnerResponse,
    expectedResponse: input.expectedResponse,
    expectedRomaji:
      input.expectedResponse === firstMeta?.label
        ? firstMeta.romaji
        : japaneseToRomaji(input.expectedResponse),
    expectedMeaning:
      input.expectedResponse === firstMeta?.label ? firstMeta.meaning : undefined,
    mistakeCategories,
    isRecurringPattern,
    outcome: input.outcome,
  });

  // 5. Record Bounded Meaningful Learning Event
  const event: LearningEvent = {
    id: `ev-${nowMs.toString(36)}-${(currentState.totalEventsRecorded + 1).toString(36)}`,
    section: input.section,
    knowledgeIds: resolvedKnowledgeIds,
    primarySkill,
    secondarySkills,
    exerciseType: input.exerciseType,
    difficulty,
    learnerResponse: input.learnerResponse.slice(0, 180),
    expectedResponse: input.expectedResponse.slice(0, 180),
    outcome: input.outcome,
    mistakeCategories,
    attempts,
    hintUsed,
    isIndependent,
    responseTimeMs:
      typeof input.responseTimeMs === 'number' && input.responseTimeMs >= 0
        ? Math.min(300000, Math.round(input.responseTimeMs))
        : undefined,
    timestamp: nowMs,
    contextId: input.contextId.slice(0, 120),
    feedbackLevel: isRecurringPattern ? 3 : input.outcome === 'correct' ? 1 : 2,
    improvedAfterPreviousError,
  };

  const nextRecentEvents = [event, ...currentState.recentEvents].slice(
    0,
    MAX_RECENT_LEARNING_EVENTS
  );

  const nextState: LearnerIntelligenceProfile = {
    ...currentState,
    knowledgeMemory: nextKnowledgeMemory,
    skills: nextSkills,
    mistakePatterns: nextMistakePatterns,
    recentEvents: nextRecentEvents,
    totalEventsRecorded: currentState.totalEventsRecorded + 1,
    updatedAtMs: nowMs,
  };

  return { nextState, event, feedback };
}

// ============================================================================
// ADAPTIVE ATTENTION ENGINE & ADAPTIVE ACTIVITY ENGINE
// ============================================================================

function computeDifficultyAndAssistance(
  skill: LanguageSkillProfile | undefined
): {
  difficultyLevel: ExerciseDifficultyTier;
  assistanceLevel: AssistanceLevel;
} {
  if (!skill || skill.evidenceCount < 2 || skill.estimatedAbility < 45) {
    return { difficultyLevel: 'easy', assistanceLevel: 'full_scaffold' };
  }
  if (skill.estimatedAbility < 74 || skill.recentAccuracy < 72) {
    return { difficultyLevel: 'medium', assistanceLevel: 'light_hint' };
  }
  return { difficultyLevel: 'hard', assistanceLevel: 'independent' };
}

function destinationForActivity(
  activity: AdaptiveActivityType
): AdaptiveAttentionTarget['targetDestination'] {
  switch (activity) {
    case 'listening_based_recall':
    case 'listening_comprehension':
      return 'practice_listen';
    case 'sentence_reconstruction':
    case 'particle_practice':
    case 'grammar_application':
    case 'error_correction':
      return 'practice_build';
    case 'sentence_creation':
    case 'contextual_vocabulary_usage':
    case 'guided_expression':
    case 'independent_expression':
      return 'sentence_formation';
    case 'conversation_application':
      return 'conversation';
    case 'reading_comprehension':
      return 'lesson_unit';
    case 'meaning_recognition':
    case 'independent_vocabulary_recall':
    case 'delayed_reassessment':
    case 'mixed_skill_retrieval':
    default:
      return 'practice_quiz';
  }
}

/**
 * Adaptive Attention Engine:
 * Ranks what deserves the learner's attention next across blocking weaknesses,
 * recognition-vs-production gaps, fading FSRS memory, hypothesis verification,
 * skill balance, and new growth — with variety protection so it never over-drills.
 */
export function prioritizeLearningAttention(
  state: LearnerIntelligenceProfile,
  profile?: Partial<LearnerProfile> | null,
  nowMs = Date.now()
): AdaptiveAttentionTarget[] {
  const candidates: AdaptiveAttentionTarget[] = [];
  const items = Object.values(state.knowledgeMemory);
  const completedUnitIds = new Set(profile?.completedUnitIds || []);
  const nextUnit =
    JAPANESE_UNITS.find((u) => !completedUnitIds.has(u.id)) || JAPANESE_UNITS[0];

  const recentCooldownMs = 8 * 60 * 1000;
  const applyVarietyGuard = (id: string, rawScore: number): number => {
    if (
      state.lastAdaptiveFocusId === id &&
      nowMs - state.lastAdaptiveFocusAt < recentCooldownMs
    ) {
      return Math.max(20, rawScore - 26);
    }
    return rawScore;
  };

  // 1. BLOCKING WEAKNESSES: Unresolved supported diagnoses
  const activeSupported = Object.values(state.mistakePatterns)
    .filter((p) => p.stage === 'supported_diagnosis' && !p.reassessmentPassed)
    .sort((a, b) => b.occurrences - a.occurrences);

  if (activeSupported.length > 0) {
    const top = activeSupported[0];
    const focusSkill = top.relatedSkillIds[0] || 'grammar';
    const { difficultyLevel, assistanceLevel } = computeDifficultyAndAssistance(
      state.skills[focusSkill]
    );
    const id = `blocking:${top.id}`;
    const focusWord = top.knowledgeIds[0]
      ? state.knowledgeMemory[top.knowledgeIds[0]]
      : undefined;

    candidates.push({
      id,
      reasonType: 'blocking_weakness',
      priorityScore: applyVarietyGuard(id, 94),
      focusSkill,
      focusKnowledgeIds: top.knowledgeIds.slice(0, 4),
      mistakePatternId: top.id,
      recommendedActivity: top.verificationActivityType,
      targetDestination: destinationForActivity(top.verificationActivityType),
      difficultyLevel,
      assistanceLevel,
      headline:
        top.category === 'particle_error'
          ? 'Lock in Japanese particles'
          : top.category === 'word_order_error'
          ? 'Build natural Japanese word order'
          : focusWord
          ? `Strengthen "${focusWord.label}" (${focusWord.romaji})`
          : `Strengthen ${getAdaptiveSkillDisplayMeta(focusSkill).shortLabel}`,
      plainReason: top.suspectedCause,
      ctaLabel: 'Practice this now',
      focusWordId: top.knowledgeIds[0],
    });
  }

  // 2. RECOGNITION-VS-PRODUCTION GAP:
  // Learner recognizes words well in quizzes, but struggles or hasn't built sentences with them
  const recognizedNotProduced = items.filter(
    (it) =>
      it.kind === 'vocabulary' &&
      it.recognition.score >= 65 &&
      it.production.score < 50
  );
  const vocabAbility = state.skills.vocabulary?.estimatedAbility || 0;
  const sentenceAbility = state.skills.sentence_construction?.estimatedAbility || 0;
  const expressionAbility = state.skills.independent_expression?.estimatedAbility || 0;
  const hasSkillGap =
    state.skills.vocabulary.evidenceCount >= 3 &&
    vocabAbility >= 60 &&
    vocabAbility - Math.max(sentenceAbility, expressionAbility) >= 18;

  if (recognizedNotProduced.length >= 2 || hasSkillGap) {
    const gapIds = recognizedNotProduced.slice(0, 4).map((i) => i.itemId);
    const sampleLabels = recognizedNotProduced
      .slice(0, 2)
      .map((i) => `${i.label} (${i.romaji})`)
      .join(' & ');
    const targetSkill: LanguageSkillId =
      sentenceAbility <= expressionAbility
        ? 'sentence_construction'
        : 'independent_expression';
    const { difficultyLevel, assistanceLevel } = computeDifficultyAndAssistance(
      state.skills[targetSkill]
    );
    const id = 'gap:recognition_to_production';
    const activity: AdaptiveActivityType =
      targetSkill === 'sentence_construction'
        ? 'sentence_reconstruction'
        : 'guided_expression';

    candidates.push({
      id,
      reasonType: 'recognition_production_gap',
      priorityScore: applyVarietyGuard(
        id,
        recognizedNotProduced.length >= 3 || hasSkillGap ? 88 : 78
      ),
      focusSkill: targetSkill,
      focusKnowledgeIds: gapIds,
      recommendedActivity: activity,
      targetDestination:
        targetSkill === 'sentence_construction'
          ? 'practice_build'
          : 'sentence_formation',
      difficultyLevel,
      assistanceLevel,
      headline: 'Turn recognized words into sentences',
      plainReason: sampleLabels
        ? `You recognize words like ${sampleLabels} well — using them in short sentences builds real fluency.`
        : 'Your vocabulary recognition is ahead of sentence building. A short sentence practice bridges that gap.',
      ctaLabel: 'Build sentences',
      focusWordId: gapIds[0],
    });
  }

  // 3. FADING MEMORY (FSRS RETRIEVABILITY < 0.72):
  const fadingItems = items
    .map((item) => ({
      item,
      retrievability: getEffectiveRetrievability(item, nowMs),
    }))
    .filter(
      ({ item, retrievability }) =>
        item.masteryStatus !== 'unseen' &&
        (retrievability < 0.72 || item.retention.nextReviewAt <= nowMs)
    )
    .sort((a, b) => a.retrievability - b.retrievability);

  if (fadingItems.length > 0) {
    const topFading = fadingItems.slice(0, 4);
    const lead = topFading[0].item;
    const id = `fading:${lead.itemId}`;
    // Choose modality-appropriate recall (audio listening if listening is weak, else active recall)
    const activity: AdaptiveActivityType =
      lead.listening.attempts === 0 || lead.listening.score < lead.recall.score
        ? 'listening_based_recall'
        : lead.production.attempts === 0
        ? 'sentence_reconstruction'
        : 'delayed_reassessment';

    const urgencyBoost = topFading[0].retrievability < 0.5 ? 90 : 82;
    candidates.push({
      id,
      reasonType: 'fading_retention',
      priorityScore: applyVarietyGuard(id, urgencyBoost),
      focusSkill:
        activity === 'listening_based_recall'
          ? 'listening'
          : activity === 'sentence_reconstruction'
          ? 'sentence_construction'
          : 'vocabulary',
      focusKnowledgeIds: topFading.map((f) => f.item.itemId),
      recommendedActivity: activity,
      targetDestination: destinationForActivity(activity),
      difficultyLevel: topFading[0].retrievability < 0.5 ? 'easy' : 'medium',
      assistanceLevel:
        topFading[0].retrievability < 0.5 ? 'light_hint' : 'independent',
      headline: `Refresh "${lead.label}" (${lead.romaji}) before it fades`,
      plainReason: `${topFading.length} learned ${
        topFading.length === 1 ? 'item is' : 'items are'
      } due for a quick memory check right at the ideal recall window.`,
      ctaLabel: 'Quick recall check',
      focusWordId: lead.itemId,
    });
  }

  // 4. HYPOTHESIS VERIFICATION (confirm or clear a suspected mistake in a DIFFERENT format)
  const hypotheses = Object.values(state.mistakePatterns)
    .filter((p) => p.stage === 'hypothesis' && !p.reassessmentPassed)
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt);

  if (hypotheses.length > 0) {
    const hyp = hypotheses[0];
    const focusSkill = hyp.relatedSkillIds[0] || 'grammar';
    const { difficultyLevel, assistanceLevel } = computeDifficultyAndAssistance(
      state.skills[focusSkill]
    );
    const id = `verify:${hyp.id}`;

    candidates.push({
      id,
      reasonType: 'hypothesis_verification',
      priorityScore: applyVarietyGuard(id, 74),
      focusSkill,
      focusKnowledgeIds: hyp.knowledgeIds.slice(0, 4),
      mistakePatternId: hyp.id,
      recommendedActivity: hyp.verificationActivityType,
      targetDestination: destinationForActivity(hyp.verificationActivityType),
      difficultyLevel,
      assistanceLevel,
      headline: `Double-check ${getAdaptiveSkillDisplayMeta(focusSkill).shortLabel} in a new format`,
      plainReason:
        'A small slip appeared twice — one quick try in a different activity confirms whether it is already solid.',
      ctaLabel: 'Try quick check',
      focusWordId: hyp.knowledgeIds[0],
    });
  }

  // 5. SKILL BALANCE (when learner has practiced lessons, encourage under-exercised listening/conversation)
  if (state.totalEventsRecorded >= 4) {
    const balanceSkills: LanguageSkillId[] = [
      'listening',
      'sentence_construction',
      'contextual_understanding',
      'conversation',
    ];
    const underPracticed = balanceSkills
      .map((skillId) => state.skills[skillId])
      .sort((a, b) => a.evidenceCount - b.evidenceCount)[0];

    if (
      underPracticed &&
      underPracticed.evidenceCount < Math.max(2, Math.floor(state.totalEventsRecorded / 4))
    ) {
      const meta = getAdaptiveSkillDisplayMeta(underPracticed.skillId);
      const id = `balance:${underPracticed.skillId}`;
      const activity: AdaptiveActivityType =
        underPracticed.skillId === 'listening'
          ? 'listening_comprehension'
          : underPracticed.skillId === 'conversation'
          ? 'conversation_application'
          : underPracticed.skillId === 'contextual_understanding'
          ? 'contextual_vocabulary_usage'
          : 'sentence_reconstruction';

      candidates.push({
        id,
        reasonType: 'skill_balance',
        priorityScore: applyVarietyGuard(id, 66),
        focusSkill: underPracticed.skillId,
        focusKnowledgeIds: items.slice(0, 4).map((i) => i.itemId),
        recommendedActivity: activity,
        targetDestination: meta.practiceDestination,
        difficultyLevel: 'easy',
        assistanceLevel: 'light_hint',
        headline: `Warm up your ${meta.shortLabel.toLowerCase()}`,
        plainReason: `${meta.label} has less practice than your other skills — a 2-minute session keeps your abilities balanced.`,
        ctaLabel: `Try ${meta.shortLabel}`,
      });
    }
  }

  // 6. NEW GROWTH (Next Curriculum Unit)
  const growthId = `growth:${nextUnit.id}`;
  candidates.push({
    id: growthId,
    reasonType: 'new_growth',
    priorityScore: applyVarietyGuard(
      growthId,
      state.totalEventsRecorded < 3 && fadingItems.length === 0 ? 86 : 62
    ),
    focusSkill: 'vocabulary',
    focusKnowledgeIds: nextUnit.wordsTaught.map((w) => w.id),
    recommendedActivity: 'reading_comprehension',
    targetDestination: 'lesson_unit',
    difficultyLevel: nextUnit.unitNumber <= 2 ? 'easy' : 'medium',
    assistanceLevel: nextUnit.unitNumber <= 2 ? 'full_scaffold' : 'light_hint',
    headline: `Continue Unit ${nextUnit.unitNumber}: ${nextUnit.title}`,
    plainReason:
      state.totalEventsRecorded < 3
        ? 'Start with short, clear phrases with Romaji and audio so Nami can adapt to your pace.'
        : 'Your recent recall looks steady — you are ready to add fresh phrases in your next unit.',
    ctaLabel: `Open Unit ${nextUnit.unitNumber}`,
    unitId: nextUnit.id,
  });

  return candidates.sort((a, b) => b.priorityScore - a.priorityScore);
}

export function selectNextAdaptiveActivity(
  state: LearnerIntelligenceProfile,
  profile?: Partial<LearnerProfile> | null,
  nowMs = Date.now()
): AdaptiveAttentionTarget {
  const ranked = prioritizeLearningAttention(state, profile, nowMs);
  return ranked[0];
}

/**
 * Returns word IDs ordered by FSRS retention urgency + mistake priority for Smart Practice queues.
 */
export function rankVocabularyForAdaptiveReview(
  state: LearnerIntelligenceProfile,
  candidateWordIds: readonly string[],
  nowMs = Date.now()
): string[] {
  return [...candidateWordIds].sort((a, b) => {
    const memA = state.knowledgeMemory[a];
    const memB = state.knowledgeMemory[b];
    const scoreItem = (mem: KnowledgeItemMemory | undefined): number => {
      if (!mem) return 45; // Unseen words get moderate priority
      const liveR = getEffectiveRetrievability(mem, nowMs);
      const retentionUrgency = (1 - liveR) * 60;
      const mistakeBoost = Math.min(25, mem.mistakeCount * 8);
      const productionGapBoost =
        mem.recognition.score >= 65 && mem.production.score < 50 ? 15 : 0;
      return retentionUrgency + mistakeBoost + productionGapBoost;
    };
    return scoreItem(memB) - scoreItem(memA);
  });
}

// ============================================================================
// REAL LEARNING OUTCOMES (HONEST PROGRESS & EVIDENCE METRICS)
// ============================================================================

export function computeRealLearningOutcomes(
  state: LearnerIntelligenceProfile,
  nowMs = Date.now()
): RealLearningOutcomes {
  const items = Object.values(state.knowledgeMemory);
  const seenItems = items.filter((i) => i.masteryStatus !== 'unseen');

  let durableMasteryCount = 0;
  let reliableOrBetterCount = 0;
  let fadingItemsCount = 0;
  let contextualTransferCount = 0;
  let retrievabilitySum = 0;

  for (const item of seenItems) {
    const liveStatus = computeHonestMasteryStatus(item, nowMs);
    const liveR = getEffectiveRetrievability(item, nowMs);
    retrievabilitySum += liveR;

    if (liveStatus === 'durable_mastery') {
      durableMasteryCount += 1;
      reliableOrBetterCount += 1;
    } else if (liveStatus === 'reliable') {
      reliableOrBetterCount += 1;
    }

    if (liveR < 0.72) {
      fadingItemsCount += 1;
    }

    if (item.appliedContextIds.length >= 2) {
      contextualTransferCount += 1;
    }
  }

  const productionEvents = state.recentEvents.filter(
    (e) =>
      e.primarySkill === 'sentence_construction' ||
      e.primarySkill === 'independent_expression' ||
      e.primarySkill === 'conversation' ||
      e.primarySkill === 'speaking'
  );
  const independentProductionSuccesses = productionEvents.filter(
    (e) => e.outcome === 'correct' && e.isIndependent && !e.hintUsed
  ).length;

  const independentProductionRate =
    productionEvents.length > 0
      ? Math.round((independentProductionSuccesses / productionEvents.length) * 100)
      : 0;

  const longTermRetentionRate =
    seenItems.length > 0
      ? Math.round((retrievabilitySum / seenItems.length) * 100)
      : 0;

  const patterns = Object.values(state.mistakePatterns);
  const recurringMistakesResolved = patterns.filter(
    (p) => p.reassessmentPassed && p.occurrences >= 2
  ).length;
  const activeSupportedDiagnoses = patterns.filter(
    (p) => p.stage === 'supported_diagnosis' && !p.reassessmentPassed
  ).length;

  const recognizedNotProduced = seenItems.filter(
    (it) => it.recognition.score >= 65 && it.production.score < 50
  ).length;
  const vocabAbility = state.skills.vocabulary?.estimatedAbility || 0;
  const sentenceAbility = state.skills.sentence_construction?.estimatedAbility || 0;
  const recognitionProductionGapDetected =
    recognizedNotProduced >= 2 ||
    (state.skills.vocabulary.evidenceCount >= 3 &&
      vocabAbility - sentenceAbility >= 20);

  const observedSkills = ALL_LANGUAGE_SKILL_IDS.map((id) => state.skills[id]).filter(
    (s) => s && s.evidenceCount >= 2
  );

  let strongestSkill: LanguageSkillId | null = null;
  let focusSkill: LanguageSkillId | null = null;

  if (observedSkills.length > 0) {
    const sorted = [...observedSkills].sort(
      (a, b) => b.estimatedAbility - a.estimatedAbility
    );
    strongestSkill = sorted[0].skillId;
    if (sorted.length >= 2) {
      focusSkill = sorted[sorted.length - 1].skillId;
    } else if (sorted[0].estimatedAbility < 65) {
      focusSkill = sorted[0].skillId;
    }
  }

  return {
    totalMeaningfulEvents: state.totalEventsRecorded,
    durableMasteryCount,
    reliableOrBetterCount,
    fadingItemsCount,
    independentProductionRate,
    longTermRetentionRate,
    recurringMistakesResolved,
    activeSupportedDiagnoses,
    contextualTransferCount,
    recognitionProductionGapDetected,
    strongestSkill,
    focusSkill,
  };
}
