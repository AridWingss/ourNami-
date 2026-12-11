import { SupportedLanguageCode } from './nami';

export type AppLearningSection =
  | 'learning'
  | 'sentence_formation'
  | 'practice'
  | 'listening'
  | 'reading'
  | 'speaking'
  | 'conversation'
  | 'revision';

export type LanguageSkillId =
  | 'vocabulary'
  | 'grammar'
  | 'reading'
  | 'listening'
  | 'sentence_construction'
  | 'speaking'
  | 'independent_expression'
  | 'conversation'
  | 'contextual_understanding';

export type KnowledgeItemKind =
  | 'vocabulary'
  | 'expression'
  | 'particle'
  | 'grammar_rule'
  | 'sentence_pattern';

export type MemoryDimensionKey =
  | 'recognition'
  | 'recall'
  | 'listening'
  | 'understanding'
  | 'production'
  | 'application';

export type HonestMasteryStatus =
  | 'unseen'
  | 'fragile'
  | 'developing'
  | 'reliable'
  | 'durable_mastery';

export type MistakeCategory =
  | 'vocabulary_knowledge'
  | 'vocabulary_recall'
  | 'incorrect_word_meaning'
  | 'grammar_misunderstanding'
  | 'particle_error'
  | 'word_order_error'
  | 'incorrect_verb_form'
  | 'missing_sentence_element'
  | 'unnecessary_sentence_element'
  | 'sentence_construction_difficulty'
  | 'listening_comprehension_error'
  | 'pronunciation_difficulty'
  | 'reading_comprehension_error'
  | 'contextual_usage_error'
  | 'independent_production_gap'
  | 'similar_expression_confusion';

export type DiagnosisConfidenceStage =
  | 'observed'
  | 'hypothesis'
  | 'supported_diagnosis';

export type AdaptiveActivityType =
  | 'independent_vocabulary_recall'
  | 'meaning_recognition'
  | 'listening_based_recall'
  | 'sentence_reconstruction'
  | 'sentence_creation'
  | 'grammar_application'
  | 'particle_practice'
  | 'error_correction'
  | 'contextual_vocabulary_usage'
  | 'reading_comprehension'
  | 'listening_comprehension'
  | 'guided_expression'
  | 'independent_expression'
  | 'conversation_application'
  | 'mixed_skill_retrieval'
  | 'delayed_reassessment';

export type AssistanceLevel = 'full_scaffold' | 'light_hint' | 'independent';

export type ExerciseDifficultyTier = 'easy' | 'medium' | 'hard';

export interface DimensionEvidence {
  score: number; // 0-100 estimated score for this specific dimension
  attempts: number;
  successes: number;
  independentSuccesses: number;
  lastTestedAt: number;
}

export interface FsrsRetentionState {
  stabilityDays: number; // Memory stability in days (higher = slower forgetting)
  difficulty: number; // 1.0 (easy) to 10.0 (hard)
  retrievability: number; // 0.0 to 1.0 estimated recall probability right now
  lapses: number; // Repeated forgetting count
  reps: number; // Total retention reviews
  lastSuccessAt: number;
  nextReviewAt: number;
}

/**
 * 7-Dimensional Knowledge Item Memory Model:
 * Recognition, Recall, Listening, Understanding, Production, Application, and Retention.
 */
export interface KnowledgeItemMemory {
  itemId: string;
  label: string;
  romaji: string;
  meaning: string;
  kind: KnowledgeItemKind;
  recognition: DimensionEvidence;
  recall: DimensionEvidence;
  listening: DimensionEvidence;
  understanding: DimensionEvidence;
  production: DimensionEvidence;
  application: DimensionEvidence;
  retention: FsrsRetentionState;
  appliedContextIds: string[];
  mistakeCount: number;
  hintCount: number;
  masteryStatus: HonestMasteryStatus;
  firstSeenAt: number;
  lastSeenAt: number;
}

export type SkillTrend = 'improving' | 'steady' | 'needs_care';

/**
 * Separate Language Skill Profile (one of 9 distinct non-interchangeable abilities).
 */
export interface LanguageSkillProfile {
  skillId: LanguageSkillId;
  estimatedAbility: number; // 0-100 (honest estimate; starts at 0 until observed)
  confidence: number; // 0.0 to 1.0 based on sample size & format variety
  evidenceCount: number;
  recentOutcomes: number[]; // Last 10 graded scores (0, 0.5, or 1)
  recentAccuracy: number; // 0-100 rolling recent accuracy
  independentAttempts: number;
  independentSuccesses: number;
  retentionStrength: number; // 0-100 derived from related items' stability
  lastPracticedAt: number;
  trend: SkillTrend;
}

export type InteractionOutcome = 'correct' | 'partial' | 'incorrect';

/**
 * Meaningful Learning Event recorded across all NAMI sections.
 */
export interface LearningEvent {
  id: string;
  section: AppLearningSection;
  knowledgeIds: string[];
  primarySkill: LanguageSkillId;
  secondarySkills: LanguageSkillId[];
  exerciseType: AdaptiveActivityType;
  difficulty: ExerciseDifficultyTier;
  learnerResponse: string;
  expectedResponse: string;
  outcome: InteractionOutcome;
  mistakeCategories: MistakeCategory[];
  attempts: number;
  hintUsed: boolean;
  isIndependent: boolean;
  responseTimeMs?: number;
  timestamp: number;
  contextId: string;
  feedbackLevel: 1 | 2 | 3;
  improvedAfterPreviousError: boolean;
}

/**
 * Input shape emitted by UI views whenever a meaningful learning interaction finishes.
 */
export interface LearningEventInput {
  section: AppLearningSection;
  knowledgeIds: string[];
  itemLabels?: Record<string, { label: string; romaji: string; meaning: string; kind?: KnowledgeItemKind }>;
  primarySkill: LanguageSkillId;
  secondarySkills?: LanguageSkillId[];
  exerciseType: AdaptiveActivityType;
  difficulty?: ExerciseDifficultyTier;
  learnerResponse: string;
  expectedResponse: string;
  outcome: InteractionOutcome;
  mistakeCategories?: MistakeCategory[];
  attempts?: number;
  hintUsed?: boolean;
  isIndependent?: boolean;
  responseTimeMs?: number;
  timestamp?: number;
  contextId: string;
}

/**
 * Mistake Intelligence Pattern Record:
 * Tracks observed mistakes -> hypotheses -> supported diagnoses -> resolution.
 */
export interface MistakePatternRecord {
  id: string;
  category: MistakeCategory;
  knowledgeIds: string[];
  relatedSkillIds: LanguageSkillId[];
  stage: DiagnosisConfidenceStage;
  occurrences: number;
  sectionsSeen: AppLearningSection[];
  formatsSeen: AdaptiveActivityType[];
  suspectedCause: string;
  verificationActivityType: AdaptiveActivityType;
  resolvedCount: number;
  reassessmentPassed: boolean;
  noisePossible: boolean;
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface AdaptiveAttentionTarget {
  id: string;
  reasonType:
    | 'blocking_weakness'
    | 'recognition_production_gap'
    | 'fading_retention'
    | 'hypothesis_verification'
    | 'skill_balance'
    | 'new_growth';
  priorityScore: number; // 0-100
  focusSkill: LanguageSkillId;
  focusKnowledgeIds: string[];
  mistakePatternId?: string;
  recommendedActivity: AdaptiveActivityType;
  targetDestination:
    | 'lesson_unit'
    | 'sentence_formation'
    | 'practice_quiz'
    | 'practice_listen'
    | 'practice_build'
    | 'conversation';
  difficultyLevel: ExerciseDifficultyTier;
  assistanceLevel: AssistanceLevel;
  headline: string;
  plainReason: string;
  ctaLabel: string;
  unitId?: string;
  focusWordId?: string;
}

export interface ThreeLevelFeedback {
  level1Correction: string;
  level2Explanation: string;
  level3RetryPrompt: string;
  isRecurringPattern: boolean;
  mistakeCategory?: MistakeCategory;
}

export type AiEvaluationVerdict =
  | 'correct'
  | 'correct_alternative'
  | 'partial'
  | 'grammar_error'
  | 'vocabulary_error'
  | 'contextual_error'
  | 'unnatural_but_understandable'
  | 'needs_clarification';

export interface AiLanguageEvaluationResult {
  verdict: AiEvaluationVerdict;
  acceptedOrCorrectedJapanese: string;
  acceptedOrCorrectedRomaji: string;
  errorCategories: MistakeCategory[];
  explanation: string;
  level1Correction: string;
  level2Explanation: string;
  level3RetryPrompt: string;
  skillsTested: LanguageSkillId[];
  knowledgeItems: string[];
  confidence: number; // 0.0 to 1.0
  isUncertain: boolean;
  requiresReview: boolean;
  source: 'gemini' | 'deterministic';
}

export interface RealLearningOutcomes {
  totalMeaningfulEvents: number;
  durableMasteryCount: number;
  reliableOrBetterCount: number;
  fadingItemsCount: number;
  independentProductionRate: number; // 0-100 across production events
  longTermRetentionRate: number; // 0-100 average retrievability across seen items
  recurringMistakesResolved: number;
  activeSupportedDiagnoses: number;
  contextualTransferCount: number; // Items successfully applied in >= 2 distinct contexts
  recognitionProductionGapDetected: boolean;
  strongestSkill: LanguageSkillId | null;
  focusSkill: LanguageSkillId | null;
}

/**
 * Single Shared Learner Intelligence State persisted in Firestore & localStorage.
 */
export interface LearnerIntelligenceProfile {
  version: number;
  languageCode: SupportedLanguageCode;
  knowledgeMemory: Record<string, KnowledgeItemMemory>;
  skills: Record<LanguageSkillId, LanguageSkillProfile>;
  mistakePatterns: Record<string, MistakePatternRecord>;
  recentEvents: LearningEvent[]; // Bounded rolling window (max 120)
  totalEventsRecorded: number;
  lastAdaptiveFocusId: string;
  lastAdaptiveFocusAt: number;
  updatedAtMs: number;
}
