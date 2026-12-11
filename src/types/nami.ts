export type SupportedLanguageCode = 'ja' | 'es' | 'fr' | 'de' | 'it' | 'pt' | 'ko';
export type FamiliarLanguageCode = 'en' | 'es' | 'fr' | 'de' | 'pt' | 'ja';

export type ExperienceStage =
  | 'complete_beginner'
  | 'some_familiarity'
  | 'conversational_foundation'
  | 'natural_refinement';

export type CorrectionPreference = 'minimal' | 'balanced' | 'detailed';

export type LearningMode = 'guided' | 'conversation' | 'listening' | 'review' | 'retrieval';

export type MicInteractionState =
  | 'ready'
  | 'requesting_permission'
  | 'recording'
  | 'processing'
  | 'nami_responding'
  | 'audio_playback'
  | 'interrupted'
  | 'connection_error'
  | 'mic_error'
  | 'retry';

export type AcquisitionStage =
  | 'encountered'
  | 'recognised'
  | 'reused_in_context'
  | 'spontaneous';

export interface ExpressionRecord {
  id: string;
  phrase: string;
  meaning: string;
  literalNote?: string;
  soundPatternNote: string;
  registerNote: string;
  exampleTarget: string;
  exampleMeaning: string;
  languageCode: SupportedLanguageCode;
  stage: AcquisitionStage;
  encounterCount: number;
  reuseCount: number;
  lastEncounteredAt: number;
  nextReviewAt: number;
  topicTag: string;
}

export interface PatternNoticeRecord {
  id: string;
  patternTitle: string;
  observation: string;
  learnerSaid?: string;
  naturalModel: string;
  languageCode: SupportedLanguageCode;
  needsPractice: boolean;
  occurrences: number;
  lastSeenAt: number;
}

export interface ConnectedSpeechSegment {
  text: string;
  phoneticGuide: string;
  boundaryNote?: string;
  isStressed?: boolean;
}

export interface ScenarioModule {
  id: string;
  title: string;
  subtitle: string;
  mode: LearningMode;
  topic: string;
  settingDescription: string;
  imageUrl: string;
  complexity: ExperienceStage;
  registerVariation: string;
  openingPromptTarget: string;
  openingPromptMeaning: string;
  openingConnectedSpeech: string;
  suggestedSituationAction: string;
  helpfulHintTarget: string;
  helpfulHintMeaning: string;
  keyExpressions: Array<{
    phrase: string;
    meaning: string;
    soundPatternNote: string;
    registerNote: string;
    exampleTarget: string;
    exampleMeaning: string;
  }>;
  dialogueStoryLines?: Array<{
    speaker: string;
    targetText: string;
    meaningText: string;
    rhythmNote: string;
  }>;
}

export interface ConversationTurn {
  id: string;
  role: 'nami' | 'learner';
  timestamp: number;
  targetText: string;
  meaningSupport?: string;
  rawSpeechTranscript?: string;
  intendedMeaningNote?: string;
  connectedSpeechNote?: string;
  reformulation?: string;
  noticingExplanation?: string;
  reusedExpressions?: string[];
  introducedExpressions?: Array<{
    phrase: string;
    meaning: string;
    soundPatternNote: string;
  }>;
  inputModality?: 'voice' | 'text';
}

export interface SessionLog {
  id: string;
  dateIso: string;
  languageCode: SupportedLanguageCode;
  mode: LearningMode;
  scenarioTitle: string;
  turnsCompleted: number;
  expressionsEncountered: number;
  expressionsReused: number;
  durationMinutes: number;
  xpEarned?: number;
  accuracyPercent?: number;
}

export interface LearnerProfile {
  hasCompletedOnboarding: boolean;
  familiarLanguage: FamiliarLanguageCode;
  targetLanguage: SupportedLanguageCode;
  experienceStage: ExperienceStage;
  learningGoals: string[];
  preferredSessionMinutes: number;
  interests: string[];
  correctionPreference: CorrectionPreference;
  inputComplexityScore: number;
  // Gamification & Mastery Progression
  totalXp: number;
  dailyXp: number;
  dailyGoalXp: number;
  streakDays: number;
  lastActiveDate?: string;
  hearts: number;
  maxHearts: number;
  completedUnitIds: string[];
  unlockedUnitIds: string[];
  masteredWordIds: string[];
  activeUnitId?: string;
  unitStepProgress?: Record<string, number>;
  expressions: ExpressionRecord[];
  patterns: PatternNoticeRecord[];
  sessionLogs: SessionLog[];
  listeningCompletedIds: string[];
  // Milestone Badges & Engagement Tracking
  unlockedBadgeIds?: string[];
  badgeUnlockedAt?: Record<string, string>;
  sentenceDrillsCompleted?: number;
  completedScenarioIds?: string[];
  conversationTurnsCompleted?: number;
}

export interface AuthUserSummary {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  isGuest?: boolean;
}

