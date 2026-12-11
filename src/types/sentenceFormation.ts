export type WordAcquisitionState =
  | 'encountered'
  | 'recognised'
  | 'contextually_understood'
  | 'receptively_understood'
  | 'productively_used';

export type SentenceActivityType =
  | 'contextual_discovery'
  | 'visual_discovery'
  | 'usage_recognition'
  | 'sentence_construction'
  | 'contextual_recall'
  | 'independent_expression';

export type AdaptiveProficiencyTier = 'beginner' | 'developing' | 'advanced';

export type VisualSceneKind =
  | 'cold_drink'
  | 'hot_drink'
  | 'red_fruit'
  | 'green_tea_cup'
  | 'size_compare'
  | 'taste_sweet'
  | 'taste_spicy'
  | 'cafe_table'
  | 'station_platform'
  | 'weather_rain'
  | 'weather_sunny'
  | 'book_reading'
  | 'cat_pet'
  | 'quiet_park'
  | 'fast_train'
  | 'happy_friend'
  | 'fresh_flower'
  | 'ocean_view'
  | 'mountain_trail'
  | 'morning_walk';

export interface VisualSceneSpec {
  kind: VisualSceneKind;
  primaryLabel: string;
  contrastLabel?: string;
  accentTone: 'sky' | 'amber' | 'rose' | 'emerald' | 'indigo' | 'violet';
  captionJp: string;
  captionEn: string;
}

export interface FuriganaSegment {
  text: string;
  reading?: string;
  isTarget?: boolean;
  isParticle?: boolean;
}

export interface ChallengeOptionItem {
  id: string;
  label: string;
  detail?: string;
  isCorrect: boolean;
}

export interface ConstructionTileItem {
  id: string;
  jp: string;
  reading?: string;
  romaji: string;
  en: string;
  isTarget?: boolean;
  isParticle?: boolean;
}

export interface AdditionalExampleItem {
  japanese: string;
  segments?: FuriganaSegment[];
  romaji: string;
  translation: string;
  contextNote: string;
}

export interface ValidationCheckItem {
  checkId:
    | 'word_eligibility'
    | 'single_new_word'
    | 'all_other_words_familiar'
    | 'grammar_understood'
    | 'natural_japanese'
    | 'sufficient_context'
    | 'accurate_explanation'
    | 'difficulty_match'
    | 'non_repetitive'
    | 'useful_vocabulary';
  passed: boolean;
  message: string;
}

export interface ChallengeValidationReport {
  valid: boolean;
  score: number;
  checks: ValidationCheckItem[];
  failedCheckIds: ValidationCheckItem['checkId'][];
}

export interface StructuredContextualChallenge {
  challengeId: string;
  contextId: string;
  activityType: SentenceActivityType;
  targetWordId: string;
  targetVocabulary: string;
  reading: string;
  romaji: string;
  meaning: string;
  partOfSpeech: 'adjective' | 'noun' | 'verb' | 'adverb' | 'expression';
  familiarVocabularyUsed: string[];
  familiarGrammarUsed: string[];
  exampleSentenceJp: string;
  sentenceSegments: FuriganaSegment[];
  translation: string;
  contextDescription: string;
  visualScene: VisualSceneSpec;
  audioText: string;
  discoveryQuestion: string;
  options?: ChallengeOptionItem[];
  constructionTiles?: ConstructionTileItem[];
  correctTileIds?: string[];
  expressionPrompt?: {
    situation: string;
    starterChips: Array<{ jp: string; romaji: string; en: string }>;
    sampleNaturalSentence: string;
    sampleRomaji: string;
    sampleTranslation: string;
  };
  optionalHint: string;
  explanation: string;
  naturalUsageNote: string;
  additionalExample: AdditionalExampleItem;
  applicationMiniPrompt?: {
    question: string;
    targetSentenceJp: string;
    targetRomaji: string;
    translation: string;
  };
  difficulty: AdaptiveProficiencyTier;
  validationStatus: 'validated' | 'rejected';
  validationReport?: ChallengeValidationReport;
  source: 'curated_validated' | 'gemini_validated';
}

export interface LearnerWordHistoryRecord {
  wordId: string;
  japanese: string;
  reading: string;
  romaji: string;
  meaning: string;
  stage: WordAcquisitionState;
  encounters: number;
  recognitionHits: number;
  contextualHits: number;
  receptiveHits: number;
  productiveUses: number;
  mistakeCount: number;
  hintCount: number;
  seenContextIds: string[];
  lastSeenAt: number;
  nextReviewAt: number;
}

export interface OriginalSentenceEntry {
  id: string;
  japanese: string;
  targetWordId: string;
  targetWord: string;
  feedbackSummary: string;
  naturalModel: string;
  createdAt: number;
}

export interface LearnerSentenceKnowledgeProfile {
  adaptiveLevel: AdaptiveProficiencyTier;
  wordHistory: Record<string, LearnerWordHistoryRecord>;
  knownGrammarIds: string[];
  familiarStructures: string[];
  recentChallengeIds: string[];
  recentActivityTypes: SentenceActivityType[];
  independentSentencesCompleted: number;
  sentenceConstructionsCompleted: number;
  contextualUnderstandingScore: number;
  retentionScore: number;
  totalAttempts: number;
  originalSentencesLog: OriginalSentenceEntry[];
  updatedAtMs: number;
}

export interface KnowledgeProgressSummary {
  adaptiveLevel: AdaptiveProficiencyTier;
  adaptiveLevelLabel: string;
  wordsDiscovered: number;
  wordsRecognised: number;
  wordsContextuallyUnderstood: number;
  wordsReceptivelyUnderstood: number;
  wordsProductivelyUsed: number;
  sentenceConstructionsCompleted: number;
  independentSentencesCompleted: number;
  contextualUnderstandingScore: number;
  retentionScore: number;
  dueForRevisitCount: number;
  needsProductionCount: number;
}

export interface OriginalExpressionEvaluation {
  isMeaningful: boolean;
  usedTargetWord: boolean;
  naturalnessScore: number;
  praiseNote: string;
  gentleCoachingTip: string;
  naturalModelJp: string;
  naturalModelRomaji: string;
  naturalModelEn: string;
  source: 'gemini' | 'deterministic';
}
