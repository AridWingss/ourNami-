import { getFirebaseAuthHeaders } from '../firebase';
import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Volume2,
  VolumeX,
  Turtle,
  Mic,
  Square,
  Sparkles,
  CheckCircle2,
  XCircle,
  ArrowRight,
  RotateCcw,
  MessageSquare,
  Gamepad2,
  ArrowLeft,
  Trophy,
  Heart,
  Flame,
  Keyboard,
  Link2,
  Layers,
  Headphones,
} from 'lucide-react';
import {
  LearnerProfile,
  LearningMode,
  ScenarioModule,
} from '../types/nami';
import {
  JAPANESE_UNITS,
  JapaneseUnit,
  PlayableStep,
} from '../data/languageCatalog';
import {
  recordTurnEvidence,
  verifySpokenOrTypedRecall,
  getVoiceDiscoveryBridgesForUnit,
  VoiceDiscoveryBridge,
  enqueueMissedStepForReview,
  getEnrichedUnitStepsForSession,
  getSentenceFormationDeckForUnit,
  getAutoSpeakTextForPlayableStep,
  getGrammarContextCardById,
  getPrimaryGrammarContextIdForUnit,
  SentenceFormationEvaluation,
} from '../engine/learningEngine';
import {
  annotateInlineJapaneseWithRomaji,
  containsJapanese,
  japaneseToRomaji,
} from '../engine/romajiHelper';
import {
  CompletedUnitPerformance,
  LessonPerformanceLedger,
  createLessonPerformanceLedger,
  finalizeUnitPerformance,
  recordDiscoveryCardXp,
  recordGradedStepMistake,
  recordGradedStepSuccess,
} from '../engine/lessonPerformanceEngine';
import {
  computeAdaptiveLearnerTier,
  recordUnitMasteryTransition,
} from '../engine/curriculumProgressionEngine';
import {
  buildAdaptiveOptionsForStep,
  buildContrastiveWrongFeedback,
  shuffleMatchPairsDerangement,
  shuffleTilesTrulyRandom,
} from '../engine/adaptiveQuizEngine';
import {
  speakTargetText,
  stopActiveAudioPlayback,
  prefetchUnitAudioTexts,
  startMicrophoneRecording,
  ActiveRecordingSession,
  subscribeNamiVoiceState,
  getNamiVoiceBroadcastState,
} from '../utils/audioController';
import { InteractiveSentenceFeedback } from './InteractiveSentenceFeedback';
import { SentenceDrillsStudio } from './SentenceDrillsStudio';
import { NamiMascot } from './NamiMascot';
import { CelebrationBurst } from './CelebrationBurst';
import { AudioWaveBars, AnimatedNumber } from './MotionPrimitives';
import {
  LearnerIntelligenceProfile,
  LearningEventInput,
  ThreeLevelFeedback,
} from '../types/learningIntelligence';
import { extractKnowledgeIdsFromSentence } from '../engine/knowledgeGraph';

interface SessionStudioViewProps {
  profile: LearnerProfile;
  learnerIntelligence?: LearnerIntelligenceProfile;
  userId?: string;
  initialMode?: LearningMode;
  initialScenario?: ScenarioModule;
  initialUnitId?: string;
  customUnit?: JapaneseUnit;
  onUpdateProfile: (profile: LearnerProfile) => void;
  onRecordLearningEvent?: (input: LearningEventInput) => ThreeLevelFeedback;
  onBackHome: () => void;
}

const DEFAULT_MIC_BARS = [
  0.18, 0.28, 0.42, 0.3, 0.52, 0.65, 0.48, 0.35, 0.55, 0.38, 0.25, 0.18,
];

function getAutoSpeakTextForStep(step: PlayableStep): string | null {
  return getAutoSpeakTextForPlayableStep(step);
}

/**
 * Maps each playable step to one of the 5 progressive learning stages:
 * 1. Learn Words -> 2. Practice -> 3. Form Sentences -> 4. Connect -> 5. Speak
 */
function getStepPhaseIndex(step: PlayableStep): number {
  if (!step) return 0;
  if (step.type === 'new_word') return 0;
  if (step.type === 'recall_pick' || step.type === 'match_pairs') return 1;
  if (step.type === 'word_tiles') {
    return step.sentenceDirection === 'jp_to_en' ||
      step.stageBadge.includes('CONNECT') ||
      step.stageBadge.includes('TRANSLATE')
      ? 3
      : 2;
  }
  if (step.type === 'speak_mic') return 4;
  return 0;
}

const LEARNING_FLOW_PHASES = [
  { label: '1. Learn Word' },
  { label: '2. Practice' },
  { label: '3. Form Sentence' },
  { label: '4. Connect' },
  { label: '5. Speak' },
];

export function SessionStudioView({
  profile,
  learnerIntelligence,
  userId = 'guest',
  initialMode = 'guided',
  initialScenario,
  initialUnitId,
  customUnit,
  onUpdateProfile,
  onRecordLearningEvent,
  onBackHome,
}: SessionStudioViewProps) {
  const stepStartedAtRef = useRef<number>(Date.now());
  const usedStepHintRef = useRef<boolean>(false);
  const initialUnit =
    customUnit ||
    JAPANESE_UNITS.find((u) => u.id === initialUnitId) ||
    JAPANESE_UNITS.find((u) => u.scenario.id === initialScenario?.id) ||
    JAPANESE_UNITS.find((u) => u.id === profile.activeUnitId) ||
    JAPANESE_UNITS[0];

  const initialEnrichedSteps = useMemo(
    () => getEnrichedUnitStepsForSession(initialUnit, profile),
    // Initialize queue once per unit entry so mid-session XP updates never reshuffle the active step queue
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialUnit]
  );

  const savedStartStep = useMemo(() => {
    const saved = profile.unitStepProgress?.[initialUnit.id] ?? 0;
    return saved >= 0 && saved < initialEnrichedSteps.length ? saved : 0;
  }, [initialUnit.id, initialEnrichedSteps.length, profile.unitStepProgress]);

  const [activeUnit, setActiveUnit] = useState<JapaneseUnit>(initialUnit);
  const [playStyle, setPlayStyle] = useState<
    'lesson' | 'sentence_lab' | 'ai_chat'
  >(
    initialMode === 'conversation'
      ? 'ai_chat'
      : initialMode === 'retrieval'
      ? 'sentence_lab'
      : 'lesson'
  );
  const [autoSpeak, setAutoSpeak] = useState<boolean>(true);
  const [isAudioSpeaking, setIsAudioSpeaking] = useState<boolean>(
    () => getNamiVoiceBroadcastState().isSpeaking
  );

  useEffect(() => {
    return subscribeNamiVoiceState((nextState) => {
      setIsAudioSpeaking(nextState.isSpeaking);
    });
  }, []);

  // Dynamic lesson step queue (enriched with mid-lesson, Listen & Recall, & end-of-lesson Sentence Formation steps)
  const [stepQueue, setStepQueue] = useState<PlayableStep[]>(
    () => initialEnrichedSteps
  );
  const [shuffleNonce, setShuffleNonce] = useState<number>(0);
  const [stepIndex, setStepIndex] = useState<number>(savedStartStep);

  // Selection & answer state
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [selectedTileIds, setSelectedTileIds] = useState<string[]>([]);
  const [spokenTranscript, setSpokenTranscript] = useState<string>('');
  const [recordingElapsedMs, setRecordingElapsedMs] = useState<number>(0);
  const [useMemoryTypeFallback, setUseMemoryTypeFallback] =
    useState<boolean>(false);
  const [typedRecallInput, setTypedRecallInput] = useState<string>('');
  const [noticeText, setNoticeText] = useState<string | null>(null);

  // Match-Pairs state
  const [selectedEnglishPairId, setSelectedEnglishPairId] = useState<
    string | null
  >(null);
  const [selectedJapanesePairId, setSelectedJapanesePairId] = useState<
    string | null
  >(null);
  const [matchedPairIds, setMatchedPairIds] = useState<string[]>([]);
  const [wrongPairFlash, setWrongPairFlash] = useState<boolean>(false);

  // Gamification & XP state
  const [checkStatus, setCheckStatus] = useState<'idle' | 'correct' | 'wrong'>(
    'idle'
  );
  const [feedbackMessage, setFeedbackMessage] = useState<string>('');
  const [sessionXp, setSessionXp] = useState<number>(0);
  const [xpBurstLabel, setXpBurstLabel] = useState<string | null>(null);
  const [comboStreak, setComboStreak] = useState<number>(0);
  const [hearts, setHearts] = useState<number>(
    Math.max(1, profile.hearts ?? 5)
  );
  const [mistakeStepIds, setMistakeStepIds] = useState<string[]>([]);
  const [isUnitComplete, setIsUnitComplete] = useState<boolean>(false);
  const [completedPerformance, setCompletedPerformance] =
    useState<CompletedUnitPerformance | null>(null);
  const performanceLedgerRef = useRef<LessonPerformanceLedger>(
    createLessonPerformanceLedger(profile.totalXp || 0)
  );

  const [isSessionMasteryReplay, setIsSessionMasteryReplay] = useState<boolean>(
    () => computeAdaptiveLearnerTier(profile, initialUnit).isMasteryReplay
  );

  const resetUnitSessionState = (
    nextUnit: JapaneseUnit,
    startingXpSnapshot: number
  ) => {
    setActiveUnit(nextUnit);
    setStepQueue(getEnrichedUnitStepsForSession(nextUnit, profile));
    setIsSessionMasteryReplay(
      computeAdaptiveLearnerTier(profile, nextUnit).isMasteryReplay
    );
    setStepIndex(0);
    setIsUnitComplete(false);
    setCompletedPerformance(null);
    performanceLedgerRef.current =
      createLessonPerformanceLedger(startingXpSnapshot);
    setSessionXp(0);
    setComboStreak(0);
    setMistakeStepIds([]);
    setLabSpokenSuccess(false);
  };

  // Sentence Drills speaking feedback state
  const [labSpokenSuccess, setLabSpokenSuccess] = useState<boolean>(false);
  const labSpeakContextRef = useRef<{ expected: string; reply: string }>({
    expected: '',
    reply: '',
  });

  // Audio recording + Live Volume Visualizer state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [micVolume, setMicVolume] = useState<number>(0);
  const [micBars, setMicBars] = useState<number[]>(DEFAULT_MIC_BARS);

  const recorderRef = useRef<ActiveRecordingSession | null>(null);
  const recordingStartRef = useRef<number>(0);

  const currentStep: PlayableStep =
    stepQueue[stepIndex] || activeUnit.steps[0];
  const currentPhaseIdx = getStepPhaseIndex(currentStep);

  // Unit Sentence Formation Deck (for prefetching & unit completion showcase)
  const unitSentenceDeck = useMemo(
    () => getSentenceFormationDeckForUnit(activeUnit.unitNumber),
    [activeUnit.unitNumber]
  );

  // Contextual bridges for current unit
  const voiceBridges = useMemo<VoiceDiscoveryBridge[]>(() => {
    return getVoiceDiscoveryBridgesForUnit(activeUnit.unitNumber);
  }, [activeUnit.unitNumber]);

  const currentVoiceBridge: VoiceDiscoveryBridge = voiceBridges[0];

  // Background-prefetch current unit's audio when unit changes
  useEffect(() => {
    const unitTexts = [
      ...activeUnit.wordsTaught.map((w) => w.japanese),
      ...activeUnit.steps.map((s) => s.audioText),
      ...unitSentenceDeck.map((c) => c.targetJapanese),
    ];
    prefetchUnitAudioTexts(unitTexts, 'ja');
  }, [activeUnit, unitSentenceDeck]);

  const triggerXpBurst = (label: string) => {
    setXpBurstLabel(label);
    setTimeout(() => {
      setXpBurstLabel((curr) => (curr === label ? null : curr));
    }, 1200);
  };

  /**
   * Persist step progress, XP, hearts, and mastered words immediately so the user never loses progress!
   */
  const persistStepProgress = (params: {
    xpDelta?: number;
    nextStepIdx?: number;
    newWordId?: string;
    nextHearts?: number;
    sentenceDrillDelta?: number;
  }) => {
    const addedXp = params.xpDelta ?? 0;
    const updatedMastered = params.newWordId
      ? Array.from(
          new Set([...(profile.masteredWordIds || []), params.newWordId])
        )
      : profile.masteredWordIds || [];
    const targetStepIdx =
      typeof params.nextStepIdx === 'number' ? params.nextStepIdx : stepIndex;

    onUpdateProfile({
      ...profile,
      totalXp: (profile.totalXp || 0) + addedXp,
      dailyXp: (profile.dailyXp || 0) + addedXp,
      hearts: params.nextHearts ?? hearts,
      activeUnitId: activeUnit.id,
      masteredWordIds: updatedMastered,
      sentenceDrillsCompleted:
        (profile.sentenceDrillsCompleted || 0) +
        (params.sentenceDrillDelta ?? 0),
      unitStepProgress: {
        ...(profile.unitStepProgress || {}),
        [activeUnit.id]: targetStepIdx,
      },
    });
  };

  const isListeningRecallStep =
    currentStep.type === 'recall_pick' &&
    (currentStep.stageBadge.toUpperCase().includes('LISTEN') ||
      currentStep.id.includes('listen'));
  const isMistakeRepairStep = currentStep.id.endsWith('-retry');

  // Active cognitive learning phase for the clean 5-stage progress strip
  const activeCognitivePhase: 'Learn' | 'Recall' | 'Listen' | 'Build' | 'Speak' =
    currentStep.type === 'new_word'
      ? 'Learn'
      : isListeningRecallStep
      ? 'Listen'
      : currentStep.type === 'word_tiles'
      ? 'Build'
      : currentStep.type === 'speak_mic'
      ? 'Speak'
      : 'Recall';

  // Truly randomized, semantically coherent MCQ options (re-shuffled every step & retry)
  const scrambledOptions = useMemo(() => {
    if (currentStep.type !== 'recall_pick') return [];
    void shuffleNonce;
    void stepIndex;
    return buildAdaptiveOptionsForStep(currentStep);
  }, [currentStep, stepIndex, shuffleNonce]);

  // Truly randomized word tiles (supports both EN -> JP Japanese tiles and JP -> EN English tiles)
  const scrambledWordTiles = useMemo(() => {
    if (!currentStep.wordTiles || !currentStep.correctTileIds) {
      return currentStep.wordTiles || [];
    }
    void shuffleNonce;
    void stepIndex;
    return shuffleTilesTrulyRandom(
      currentStep.wordTiles,
      currentStep.correctTileIds
    );
  }, [currentStep, stepIndex, shuffleNonce]);

  const scrambledEnglishLessonTiles = useMemo(() => {
    if (!currentStep.englishTiles || !currentStep.correctEnglishTileIds) {
      return currentStep.englishTiles || [];
    }
    void shuffleNonce;
    void stepIndex;
    return shuffleTilesTrulyRandom(
      currentStep.englishTiles,
      currentStep.correctEnglishTileIds
    );
  }, [currentStep, stepIndex, shuffleNonce]);

  // Truly randomized right-column derangement for match_pairs (never aligned across from its own match)
  const scrambledMatchJapanese = useMemo(() => {
    if (!currentStep.matchPairs) return [];
    void shuffleNonce;
    void stepIndex;
    return shuffleMatchPairsDerangement(currentStep.matchPairs);
  }, [currentStep, stepIndex, shuffleNonce]);

  const lastAutoSpokenStepKeyRef = useRef<string>('');

  // Reset step state and auto-play Japanese audio strictly ONCE per step arrival
  useEffect(() => {
    if (playStyle === 'lesson' && currentStep && !isUnitComplete) {
      setSelectedOptionId(null);
      setSelectedTileIds([]);
      setSpokenTranscript('');
      setRecordingElapsedMs(0);
      setUseMemoryTypeFallback(false);
      setTypedRecallInput('');
      setNoticeText(null);
      setSelectedEnglishPairId(null);
      setSelectedJapanesePairId(null);
      setMatchedPairIds([]);
      setWrongPairFlash(false);
      setCheckStatus('idle');
      setFeedbackMessage('');

      const arrivalKey = `${activeUnit.id}:${stepIndex}:${currentStep.id}:${playStyle}`;
      if (autoSpeak && lastAutoSpokenStepKeyRef.current !== arrivalKey) {
        lastAutoSpokenStepKeyRef.current = arrivalKey;
        const autoText = getAutoSpeakTextForStep(currentStep);
        if (autoText) {
          speakTargetText({
            text: autoText,
            languageCode: 'ja',
            rate: 1.0,
          });
        }
      }
    } else {
      lastAutoSpokenStepKeyRef.current = '';
      stopActiveAudioPlayback();
    }
  }, [
    stepIndex,
    activeUnit.id,
    playStyle,
    isUnitComplete,
    currentStep?.id,
    autoSpeak,
  ]);

  const handleListen = async (text: string, slow = false) => {
    await speakTargetText({
      text,
      languageCode: 'ja',
      rate: slow ? 0.75 : 1.0,
      forceReplay: true,
    });
  };

  // 1-Click Option Tap for recall_pick: immediately checks and never blocks the user from continuing!
  const handleSelectOptionOneClick = (optId: string) => {
    if (checkStatus !== 'idle') return;
    setSelectedOptionId(optId);
    setNoticeText(null);

    const chosen = scrambledOptions.find((o) => o.id === optId);
    if (!chosen) return;
    const correctOption = scrambledOptions.find((o) => o.isCorrect);

    const toSpeak = currentStep.isParticleCloze
      ? chosen.isCorrect
        ? currentStep.audioText || currentStep.targetJapanese
        : null
      : chosen.audioPreview ||
        (/[\u3040-\u30ff\u4e00-\u9faf]/.test(chosen.label)
          ? chosen.label
          : currentStep.audioText || currentStep.targetJapanese);

    if (toSpeak) {
      speakTargetText({
        text: toSpeak,
        languageCode: 'ja',
        rate: 1.0,
        forceReplay: true,
      });
    }

    const matchedIds = extractKnowledgeIdsFromSentence(
      currentStep.targetJapanese || currentStep.audioText || ''
    );
    const intelFeedback = onRecordLearningEvent?.({
      section: 'learning',
      knowledgeIds:
        matchedIds.length > 0
          ? matchedIds
          : currentStep.newWordCard?.id
          ? [currentStep.newWordCard.id]
          : [currentStep.id],
      primarySkill: currentStep.isParticleCloze ? 'grammar' : 'vocabulary',
      secondarySkills: currentStep.isParticleCloze
        ? ['sentence_construction']
        : ['reading'],
      exerciseType: currentStep.isParticleCloze
        ? 'particle_practice'
        : 'meaning_recognition',
      difficulty: currentStep.difficultyTier || 'easy',
      learnerResponse: chosen.label,
      expectedResponse:
        currentStep.isParticleCloze && correctOption
          ? correctOption.label
          : currentStep.targetJapanese,
      outcome: chosen.isCorrect ? 'correct' : 'incorrect',
      hintUsed: false,
      isIndependent: true,
      responseTimeMs: Math.max(0, Date.now() - stepStartedAtRef.current),
      contextId: `lesson-${activeUnit.id}-${currentStep.id}`,
    });

    if (chosen.isCorrect) {
      setCheckStatus('correct');
      const nextCombo = comboStreak + 1;
      setComboStreak(nextCombo);
      const stepBonus = nextCombo >= 3 ? 10 : nextCombo >= 2 ? 5 : 0;
      const earned = 15 + stepBonus;
      const refilledHearts =
        nextCombo >= 3 && hearts < 5 ? Math.min(5, hearts + 1) : hearts;
      if (refilledHearts !== hearts) {
        setHearts(refilledHearts);
      }
      performanceLedgerRef.current = recordGradedStepSuccess(
        performanceLedgerRef.current,
        {
          stepId: currentStep.id,
          earnedXp: earned,
          countsForCombo: true,
        }
      );
      setSessionXp(performanceLedgerRef.current.stepXpEarned);
      triggerXpBurst(
        nextCombo >= 2 ? `+${earned} XP (${nextCombo}x!)` : `+${earned} XP`
      );
      setFeedbackMessage(currentStep.tipNote);
      persistStepProgress({
        xpDelta: earned,
        nextHearts: refilledHearts,
        nextStepIdx: Math.min(stepQueue.length - 1, stepIndex + 1),
      });
    } else {
      setCheckStatus('wrong');
      setComboStreak(0);
      performanceLedgerRef.current = recordGradedStepMistake(
        performanceLedgerRef.current,
        currentStep.id
      );
      const nextHearts = Math.max(1, hearts - 1);
      setHearts(nextHearts);
      const contrastive = correctOption
        ? buildContrastiveWrongFeedback({
            chosenOption: chosen,
            correctOption,
          })
        : currentStep.tipNote;
      setFeedbackMessage(
        intelFeedback?.isRecurringPattern
          ? `${contrastive} · ${intelFeedback.level2Explanation}`
          : contrastive
      );
      const { updatedQueue, updatedRequeuedIds } = enqueueMissedStepForReview(
        stepQueue,
        currentStep,
        mistakeStepIds
      );
      setStepQueue(updatedQueue);
      setMistakeStepIds(updatedRequeuedIds);
      persistStepProgress({
        nextHearts,
        nextStepIdx: Math.min(updatedQueue.length - 1, stepIndex + 1),
      });
    }
  };

  const isReverseSentenceStep =
    currentStep.type === 'word_tiles' &&
    currentStep.sentenceDirection === 'jp_to_en' &&
    Boolean(currentStep.englishTiles?.length);

  const handleToggleTile = (tileId: string) => {
    if (checkStatus !== 'idle') return;
    if (!isReverseSentenceStep) {
      const tile = currentStep.wordTiles?.find((t) => t.id === tileId);
      if (tile && !selectedTileIds.includes(tileId)) {
        speakTargetText({
          text: tile.jp,
          languageCode: 'ja',
          rate: 1.0,
          forceReplay: true,
        });
      }
    }
    setSelectedTileIds((prev) =>
      prev.includes(tileId)
        ? prev.filter((id) => id !== tileId)
        : [...prev, tileId]
    );
  };

  // Helpful 1-click nudge for in-lesson sentence formation (supports both EN->JP and JP->EN)
  const handleFillNextLessonTileHint = () => {
    if (checkStatus !== 'idle') return;
    const targetIds = isReverseSentenceStep
      ? currentStep.correctEnglishTileIds
      : currentStep.correctTileIds;
    if (!targetIds || targetIds.length === 0) return;

    let matchCount = 0;
    while (
      matchCount < selectedTileIds.length &&
      matchCount < targetIds.length &&
      selectedTileIds[matchCount] === targetIds[matchCount]
    ) {
      matchCount++;
    }
    const nextCorrectId = targetIds[matchCount];
    if (!nextCorrectId) return;
    const nextPrefix = [...targetIds.slice(0, matchCount), nextCorrectId];
    usedStepHintRef.current = true;
    setSelectedTileIds(nextPrefix);
    if (!isReverseSentenceStep) {
      const tile = currentStep.wordTiles?.find((t) => t.id === nextCorrectId);
      if (tile) {
        handleListen(tile.jp, false);
      }
    }
  };

  // Match Pairs handler
  const handleSelectMatchCard = (side: 'en' | 'jp', pairId: string) => {
    if (checkStatus !== 'idle' || matchedPairIds.includes(pairId)) return;

    if (side === 'jp') {
      const pair = currentStep.matchPairs?.find((p) => p.id === pairId);
      if (pair) {
        speakTargetText({
          text: pair.japanese,
          languageCode: 'ja',
          rate: 1.0,
          forceReplay: true,
        });
      }
    }

    const nextEn = side === 'en' ? pairId : selectedEnglishPairId;
    const nextJp = side === 'jp' ? pairId : selectedJapanesePairId;

    if (side === 'en') setSelectedEnglishPairId(pairId);
    if (side === 'jp') setSelectedJapanesePairId(pairId);

    if (nextEn && nextJp) {
      if (nextEn === nextJp) {
        const matchedItem = currentStep.matchPairs?.find(
          (p) => p.id === nextEn
        );
        if (matchedItem && side === 'en') {
          speakTargetText({
            text: matchedItem.japanese,
            languageCode: 'ja',
            rate: 1.0,
            forceReplay: true,
          });
        }

        const updatedMatched = [...matchedPairIds, nextEn];
        setMatchedPairIds(updatedMatched);
        setSelectedEnglishPairId(null);
        setSelectedJapanesePairId(null);
        setNoticeText(null);

        if (
          currentStep.matchPairs &&
          updatedMatched.length === currentStep.matchPairs.length
        ) {
          setCheckStatus('correct');
          const nextCombo = comboStreak + 1;
          setComboStreak(nextCombo);
          const earned = 15 + (nextCombo >= 2 ? 5 : 0);
          performanceLedgerRef.current = recordGradedStepSuccess(
            performanceLedgerRef.current,
            {
              stepId: currentStep.id,
              earnedXp: earned,
              countsForCombo: true,
            }
          );
          setSessionXp(performanceLedgerRef.current.stepXpEarned);
          triggerXpBurst(
            nextCombo >= 2 ? `+${earned} XP (${nextCombo}x!)` : `+${earned} XP`
          );
          setFeedbackMessage(currentStep.tipNote);
          const pairKnowledgeIds = (currentStep.matchPairs || [])
            .flatMap((p) => extractKnowledgeIdsFromSentence(p.japanese))
            .slice(0, 6);
          onRecordLearningEvent?.({
            section: 'learning',
            knowledgeIds:
              pairKnowledgeIds.length > 0 ? pairKnowledgeIds : [currentStep.id],
            primarySkill: 'vocabulary',
            secondarySkills: ['reading'],
            exerciseType: 'meaning_recognition',
            difficulty: currentStep.difficultyTier || 'easy',
            learnerResponse: 'matched_all_pairs',
            expectedResponse: currentStep.targetJapanese,
            outcome: 'correct',
            hintUsed: false,
            isIndependent: true,
            responseTimeMs: Math.max(0, Date.now() - stepStartedAtRef.current),
            contextId: `lesson-match-${activeUnit.id}-${currentStep.id}`,
          });
          persistStepProgress({
            xpDelta: earned,
            nextStepIdx: Math.min(stepQueue.length - 1, stepIndex + 1),
          });
        }
      } else {
        setWrongPairFlash(true);
        const nextHearts = Math.max(1, hearts - 1);
        setHearts(nextHearts);
        setComboStreak(0);
        performanceLedgerRef.current = recordGradedStepMistake(
          performanceLedgerRef.current,
          currentStep.id
        );
        const missedPair = currentStep.matchPairs?.find((p) => p.id === nextEn);
        onRecordLearningEvent?.({
          section: 'learning',
          knowledgeIds: missedPair
            ? extractKnowledgeIdsFromSentence(missedPair.japanese)
            : [currentStep.id],
          primarySkill: 'vocabulary',
          secondarySkills: ['reading'],
          exerciseType: 'meaning_recognition',
          difficulty: currentStep.difficultyTier || 'easy',
          learnerResponse: nextJp,
          expectedResponse: missedPair?.japanese || currentStep.targetJapanese,
          outcome: 'incorrect',
          hintUsed: false,
          isIndependent: true,
          responseTimeMs: Math.max(0, Date.now() - stepStartedAtRef.current),
          contextId: `lesson-match-${activeUnit.id}-${currentStep.id}`,
        });
        setNoticeText('Not a match — try another pair!');
        persistStepProgress({ nextHearts });
        setTimeout(() => {
          setSelectedEnglishPairId(null);
          setSelectedJapanesePairId(null);
          setWrongPairFlash(false);
        }, 500);
      }
    }
  };

  // Single-Word Discovery Card completion (awards discovery XP without inflating graded accuracy)
  const handleCompleteNewWordStudy = () => {
    const wordId = currentStep.newWordCard?.id;
    performanceLedgerRef.current = recordDiscoveryCardXp(
      performanceLedgerRef.current,
      10
    );
    setSessionXp(performanceLedgerRef.current.stepXpEarned);
    triggerXpBurst('+10 XP');
    persistStepProgress({
      xpDelta: 10,
      newWordId: wordId,
      nextStepIdx: Math.min(stepQueue.length - 1, stepIndex + 1),
    });
    handleNextStep();
  };

  /**
   * Forgiving completion for Speaking / Typed Recall so the user is NEVER stopped
   */
  const completeSpeakingStepForgiving = (
    transcriptText: string,
    durationMs: number,
    isVoice: boolean
  ) => {
    const verification = verifySpokenOrTypedRecall({
      userTranscript: transcriptText,
      expectedJapanese: currentStep.targetJapanese,
      expectedRomaji: currentStep.targetRomaji,
      acceptableKeywords: currentStep.acceptableKeywords || [],
      recordingDurationMs: durationMs,
      isVoiceRecording: isVoice,
    });

    setCheckStatus('correct');
    const earned = verification.passed ? 15 : 10;
    if (verification.passed) {
      const nextCombo = comboStreak + 1;
      setComboStreak(nextCombo);
      performanceLedgerRef.current = recordGradedStepSuccess(
        performanceLedgerRef.current,
        {
          stepId: currentStep.id,
          earnedXp: earned,
          countsForCombo: true,
        }
      );
    } else {
      setComboStreak(0);
      performanceLedgerRef.current = recordGradedStepMistake(
        performanceLedgerRef.current,
        currentStep.id
      );
      performanceLedgerRef.current = recordGradedStepSuccess(
        performanceLedgerRef.current,
        {
          stepId: currentStep.id,
          earnedXp: earned,
          countsForCombo: false,
        }
      );
    }
    setSessionXp(performanceLedgerRef.current.stepXpEarned);
    triggerXpBurst(`+${earned} XP`);
    setFeedbackMessage(
      verification.passed
        ? currentStep.tipNote
        : `No worries! Model: ${currentStep.targetJapanese} (${currentStep.targetRomaji}) — keep going!`
    );
    const spokenKnowledgeIds = extractKnowledgeIdsFromSentence(
      currentStep.targetJapanese
    );
    onRecordLearningEvent?.({
      section: 'speaking',
      knowledgeIds:
        spokenKnowledgeIds.length > 0 ? spokenKnowledgeIds : [currentStep.id],
      primarySkill: isVoice ? 'speaking' : 'independent_expression',
      secondarySkills: ['vocabulary', 'sentence_construction'],
      exerciseType: 'guided_expression',
      difficulty: currentStep.difficultyTier || 'medium',
      learnerResponse: transcriptText || '',
      expectedResponse: currentStep.targetJapanese,
      outcome: verification.passed ? 'correct' : 'partial',
      hintUsed: false,
      isIndependent: true,
      responseTimeMs: Math.max(0, Date.now() - stepStartedAtRef.current),
      contextId: `lesson-speak-${activeUnit.id}-${currentStep.id}`,
    });
    persistStepProgress({
      xpDelta: earned,
      nextStepIdx: Math.min(stepQueue.length - 1, stepIndex + 1),
    });

    if (autoSpeak) {
      speakTargetText({
        text: currentStep.audioText || currentStep.targetJapanese,
        languageCode: 'ja',
        rate: 1.0,
        forceReplay: true,
      });
    }
  };

  const handleCheckAnswer = () => {
    if (!currentStep || checkStatus !== 'idle') return;
    setNoticeText(null);

    if (
      currentStep.type === 'new_word' &&
      (!currentStep.options || currentStep.options.length === 0)
    ) {
      handleCompleteNewWordStudy();
      return;
    }

    if (currentStep.type === 'recall_pick' && selectedOptionId) {
      handleSelectOptionOneClick(selectedOptionId);
      return;
    }

    if (currentStep.type === 'speak_mic') {
      const candidate = useMemoryTypeFallback
        ? typedRecallInput
        : spokenTranscript || currentStep.targetJapanese;
      completeSpeakingStepForgiving(
        candidate,
        recordingElapsedMs || 1200,
        !useMemoryTypeFallback
      );
      return;
    }

    let isCorrect = false;

    if (currentStep.type === 'match_pairs') {
      isCorrect =
        Boolean(currentStep.matchPairs) &&
        matchedPairIds.length === currentStep.matchPairs!.length;
    } else if (currentStep.type === 'word_tiles') {
      const targetIds = isReverseSentenceStep
        ? currentStep.correctEnglishTileIds || []
        : currentStep.correctTileIds || [];
      isCorrect =
        selectedTileIds.length === targetIds.length &&
        selectedTileIds.every((id, idx) => id === targetIds[idx]);
    }

    const tileBuiltResponse = isReverseSentenceStep
      ? selectedTileIds
          .map(
            (id) =>
              currentStep.englishTiles?.find((t) => t.id === id)?.text || ''
          )
          .join(' ')
      : selectedTileIds
          .map(
            (id) => currentStep.wordTiles?.find((t) => t.id === id)?.jp || ''
          )
          .join('');
    const tileKnowledgeIds = extractKnowledgeIdsFromSentence(
      currentStep.targetJapanese
    );
    const tileFeedback =
      currentStep.type === 'word_tiles'
        ? onRecordLearningEvent?.({
            section: 'learning',
            knowledgeIds:
              tileKnowledgeIds.length > 0
                ? tileKnowledgeIds
                : [currentStep.id],
            primarySkill: isReverseSentenceStep
              ? 'reading'
              : 'sentence_construction',
            secondarySkills: ['grammar', 'vocabulary'],
            exerciseType: 'sentence_reconstruction',
            difficulty: currentStep.difficultyTier || 'medium',
            learnerResponse: tileBuiltResponse,
            expectedResponse: currentStep.targetJapanese,
            outcome: isCorrect ? 'correct' : 'incorrect',
            hintUsed: usedStepHintRef.current,
            isIndependent: !usedStepHintRef.current,
            responseTimeMs: Math.max(0, Date.now() - stepStartedAtRef.current),
            contextId: `lesson-tiles-${activeUnit.id}-${currentStep.id}`,
          })
        : undefined;

    if (isCorrect) {
      setCheckStatus('correct');
      const nextCombo = comboStreak + 1;
      setComboStreak(nextCombo);
      const stepBonus = nextCombo >= 3 ? 10 : nextCombo >= 2 ? 5 : 0;
      const earned = 15 + stepBonus;
      performanceLedgerRef.current = recordGradedStepSuccess(
        performanceLedgerRef.current,
        {
          stepId: currentStep.id,
          earnedXp: earned,
          countsForCombo: true,
        }
      );
      setSessionXp(performanceLedgerRef.current.stepXpEarned);
      triggerXpBurst(
        nextCombo >= 2 ? `+${earned} XP (${nextCombo}x!)` : `+${earned} XP`
      );

      setFeedbackMessage(currentStep.tipNote);
      persistStepProgress({
        xpDelta: earned,
        nextStepIdx: Math.min(stepQueue.length - 1, stepIndex + 1),
      });

      if (autoSpeak) {
        speakTargetText({
          text: currentStep.audioText || currentStep.targetJapanese,
          languageCode: 'ja',
          rate: 1.0,
          forceReplay: true,
        });
      }
    } else {
      setCheckStatus('wrong');
      setComboStreak(0);
      performanceLedgerRef.current = recordGradedStepMistake(
        performanceLedgerRef.current,
        currentStep.id
      );
      const nextHearts = Math.max(1, hearts - 1);
      setHearts(nextHearts);
      setFeedbackMessage(
        tileFeedback?.isRecurringPattern
          ? `${currentStep.tipNote} · ${tileFeedback.level2Explanation}`
          : currentStep.tipNote
      );
      const { updatedQueue, updatedRequeuedIds } = enqueueMissedStepForReview(
        stepQueue,
        currentStep,
        mistakeStepIds
      );
      setStepQueue(updatedQueue);
      setMistakeStepIds(updatedRequeuedIds);
      persistStepProgress({
        nextHearts,
        nextStepIdx: Math.min(updatedQueue.length - 1, stepIndex + 1),
      });
    }
  };

  const handleNextStep = () => {
    stepStartedAtRef.current = Date.now();
    usedStepHintRef.current = false;
    if (stepIndex + 1 < stepQueue.length) {
      const nextIdx = stepIndex + 1;
      const nextStep = stepQueue[nextIdx];
      if (autoSpeak && nextStep) {
        const nextAutoText = getAutoSpeakTextForStep(nextStep);
        if (nextAutoText) {
          speakTargetText({
            text: nextAutoText,
            languageCode: 'ja',
            rate: 1.0,
          });
        }
      }
      setStepIndex(nextIdx);
    } else {
      // Unit Complete! Finalize exact reconciled XP, Accuracy, and Level snapshot once.
      const perf = finalizeUnitPerformance({
        ledger: performanceLedgerRef.current,
        unitClearBonusXp: 20,
      });
      setCompletedPerformance(perf);
      setSessionXp(perf.totalUnitXpEarned);
      setIsUnitComplete(true);

      const currentCompleted = profile.completedUnitIds || [];
      const updatedCompleted = currentCompleted.includes(activeUnit.id)
        ? currentCompleted
        : [...currentCompleted, activeUnit.id];

      const currentUnitIdx = JAPANESE_UNITS.findIndex(
        (u) => u.id === activeUnit.id
      );
      const nextUnit = JAPANESE_UNITS[currentUnitIdx + 1];
      const currentUnlocked = profile.unlockedUnitIds?.length
        ? profile.unlockedUnitIds
        : ['unit-1-basics'];
      const updatedUnlocked =
        nextUnit && !currentUnlocked.includes(nextUnit.id)
          ? [...currentUnlocked, nextUnit.id]
          : currentUnlocked;

      const currentWords = profile.masteredWordIds || [];
      const unitWordIds = activeUnit.wordsTaught.map((w) => w.id);
      const updatedMasteredWords = Array.from(
        new Set([...currentWords, ...unitWordIds])
      );

      const { updatedProfile } = recordTurnEvidence(profile, {
        learnerText: activeUnit.wordsTaught.map((w) => w.japanese).join(' '),
        comprehensionSignal: 'fluent',
        xpDelta: 0,
        newExpressions: activeUnit.wordsTaught.map((w) => ({
          phrase: `${w.japanese} (${w.romaji})`,
          meaning: w.english,
          soundPatternNote: w.syllableBreakdown,
        })),
      });

      const masteryUpdate = recordUnitMasteryTransition(profile, {
        unit: activeUnit,
        performance: perf,
      });

      onUpdateProfile({
        ...updatedProfile,
        totalXp: perf.endingTotalXp,
        dailyXp: (profile.dailyXp || 0) + perf.completionBonusXp,
        inputComplexityScore: masteryUpdate.inputComplexityScore,
        sessionLogs: masteryUpdate.sessionLogs,
        hearts,
        activeUnitId: nextUnit ? nextUnit.id : activeUnit.id,
        completedUnitIds: updatedCompleted,
        unlockedUnitIds: updatedUnlocked,
        masteredWordIds: updatedMasteredWords,
        unitStepProgress: {
          ...(profile.unitStepProgress || {}),
          [activeUnit.id]: 0,
        },
      });
    }
  };

  // Interactive Sentence Feedback model for in-lesson word_tiles steps after checking
  const lessonSentenceEvaluation: SentenceFormationEvaluation | null =
    useMemo(() => {
      if (currentStep.type !== 'word_tiles' || checkStatus === 'idle') {
        return null;
      }
      const direction = isReverseSentenceStep ? 'jp_to_en' : 'en_to_jp';
      const grammarContext = getGrammarContextCardById(
        currentStep.grammarContextId ||
          getPrimaryGrammarContextIdForUnit(activeUnit.unitNumber)
      );

      const expectedJpTiles = (currentStep.correctTileIds || [])
        .map((id) => currentStep.wordTiles?.find((t) => t.id === id))
        .filter((t): t is NonNullable<typeof t> => Boolean(t));

      const formedAnswer = isReverseSentenceStep
        ? selectedTileIds
            .map(
              (id) => currentStep.englishTiles?.find((t) => t.id === id)?.text
            )
            .filter(Boolean)
            .join(' ')
        : selectedTileIds
            .map((id) => currentStep.wordTiles?.find((t) => t.id === id)?.jp)
            .filter(Boolean)
            .join(' ');

      const expectedAnswer = isReverseSentenceStep
        ? currentStep.englishPrompt
        : currentStep.targetJapanese;

      return {
        isCorrect: checkStatus === 'correct',
        direction,
        formedJapanese: currentStep.targetJapanese,
        formedRomaji: currentStep.targetRomaji,
        formedAnswer,
        expectedAnswer,
        feedback: currentStep.tipNote,
        grammarCoachTip:
          currentStep.connectionNote || grammarContext.plainNote,
        missingTokens: [],
        tokenBreakdown: expectedJpTiles.map((t, idx) => {
          const isParticle = ['を', 'は', 'が', 'と', 'か'].includes(t.jp);
          return {
            id: `${t.id}-${idx}`,
            jp: t.jp,
            romaji: t.romaji,
            en: t.hintEnglish || t.romaji,
            roleLabel: isParticle ? 'Connector' : 'Word',
            isParticle,
            wasMatched: checkStatus === 'correct',
          };
        }),
        grammarContext,
      };
    }, [
      currentStep,
      checkStatus,
      isReverseSentenceStep,
      selectedTileIds,
      activeUnit.unitNumber,
    ]);

  const isPureTeachCard =
    currentStep.type === 'new_word' &&
    (!currentStep.options || currentStep.options.length === 0);

  const canCheck = isPureTeachCard
    ? true
    : currentStep.type === 'recall_pick'
    ? Boolean(selectedOptionId)
    : currentStep.type === 'match_pairs'
    ? Boolean(
        currentStep.matchPairs &&
          matchedPairIds.length === currentStep.matchPairs.length
      )
    : currentStep.type === 'word_tiles'
    ? selectedTileIds.length > 0
    : currentStep.type === 'speak_mic'
    ? true
    : false;

  // Keyboard shortcuts (1-4 to pick option, Enter to check/continue)
  useEffect(() => {
    if (playStyle !== 'lesson' || isUnitComplete) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (
        checkStatus === 'idle' &&
        currentStep.type === 'recall_pick' &&
        scrambledOptions.length > 0
      ) {
        const num = Number(e.key);
        if (num >= 1 && num <= scrambledOptions.length) {
          e.preventDefault();
          const chosen = scrambledOptions[num - 1];
          if (chosen) {
            handleSelectOptionOneClick(chosen.id);
          }
        }
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        if (isPureTeachCard) {
          handleCompleteNewWordStudy();
        } else if (checkStatus === 'idle' && canCheck) {
          handleCheckAnswer();
        } else if (checkStatus !== 'idle') {
          handleNextStep();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleToggleRecording = async (
    overrideExpected?: string,
    overrideReply?: string
  ) => {
    if (overrideExpected) {
      labSpeakContextRef.current = {
        expected: overrideExpected,
        reply: overrideReply || overrideExpected,
      };
    }

    if (isRecording) {
      setIsRecording(false);
      setMicVolume(0);
      setMicBars(DEFAULT_MIC_BARS);
      const elapsed = Date.now() - recordingStartRef.current;
      setRecordingElapsedMs(elapsed);

      const fallbackPhrase =
        playStyle === 'sentence_lab'
          ? labSpeakContextRef.current.expected ||
            unitSentenceDeck[0]?.targetJapanese ||
            'みずをください'
          : currentStep.targetJapanese || 'こんにちは！みずをください';

      const replyAudio =
        labSpeakContextRef.current.reply ||
        unitSentenceDeck[0]?.realLifeReply.japanese ||
        'はい、どうぞ！';

      if (recorderRef.current) {
        setIsTranscribing(true);
        try {
          const captured = await recorderRef.current.stop();
          recorderRef.current = null;
          setRecordingElapsedMs(captured.durationMs);

          let recognizedText =
            captured.speechTranscript?.trim() || fallbackPhrase;

          if (
            !captured.speechTranscript &&
            !captured.usedVirtualStream &&
            captured.base64Audio &&
            captured.base64Audio.length > 20
          ) {
            try {
              const controller = new AbortController();
              const timer = window.setTimeout(() => controller.abort(), 1200);
              const res = await fetch('/api/nami/transcribe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await getFirebaseAuthHeaders()) },
                body: JSON.stringify({
                  base64Audio: captured.base64Audio,
                  mimeType: captured.mimeType,
                  targetLanguageName: 'Japanese',
                  expectedHint: fallbackPhrase,
                }),
                signal: controller.signal,
              });
              window.clearTimeout(timer);
              if (res.ok) {
                const data = await res.json();
                const transcript = (data.transcript || '').trim();
                if (transcript) {
                  recognizedText = transcript;
                }
              }
            } catch {
              recognizedText = fallbackPhrase;
            }
          }

          if (playStyle === 'sentence_lab') {
            setLabSpokenSuccess(true);
            setSessionXp((prev) => prev + 10);
            triggerXpBurst('+10 XP');
            handleListen(replyAudio, false);
          } else {
            setSpokenTranscript(recognizedText);
            completeSpeakingStepForgiving(
              recognizedText,
              captured.durationMs,
              true
            );
          }
        } catch {
          if (playStyle === 'sentence_lab') {
            setLabSpokenSuccess(true);
            handleListen(replyAudio, false);
          } else {
            setSpokenTranscript(fallbackPhrase);
            completeSpeakingStepForgiving(fallbackPhrase, elapsed, true);
          }
        } finally {
          setIsTranscribing(false);
        }
      }
      return;
    }

    setNoticeText(null);
    recordingStartRef.current = Date.now();
    setRecordingElapsedMs(0);

    try {
      const session = await startMicrophoneRecording({
        onVolumeChange: (snapshot) => {
          setMicVolume(snapshot.volume);
          setMicBars(snapshot.bars);
        },
      });
      recorderRef.current = session;
      setIsRecording(true);
    } catch {
      if (playStyle === 'lesson') {
        setUseMemoryTypeFallback(true);
      } else if (playStyle === 'sentence_lab') {
        setLabSpokenSuccess(true);
        handleListen(
          labSpeakContextRef.current.reply || 'はい、どうぞ！',
          false
        );
      }
    }
  };

  const progressPct = Math.round(
    ((stepIndex + (checkStatus !== 'idle' ? 1 : 0)) / stepQueue.length) * 100
  );

  const matchedVoiceBridge = voiceBridges.find(
    (b) => b.targetWord.japanese === currentStep.newWordCard?.japanese
  );

  const activeWordContextualBridge = useMemo(() => {
    if (matchedVoiceBridge) return matchedVoiceBridge;
    const nw = currentStep.newWordCard;
    if (nw) {
      const tipMatch = nw.memoryTip.match(/^(.+?)\s*\((.+)\)$/);
      const jpPhrase = tipMatch ? tipMatch[1].trim() : `${nw.japanese}です`;
      const enPhrase = tipMatch ? tipMatch[2].trim() : `It is ${nw.english}`;
      return {
        ...currentVoiceBridge,
        spokenBridge: {
          japanese: jpPhrase,
          romaji: nw.romaji,
          english: enPhrase,
        },
      };
    }
    return currentVoiceBridge;
  }, [matchedVoiceBridge, currentStep.newWordCard, currentVoiceBridge]);

  return (
    <div className="min-h-[100dvh] bg-[#F6F7FB] text-[#0F172A] flex flex-col">
      {/* Clean Sticky Top Progress & Mode Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/75 pt-safe">
        <div
          className={`${
            playStyle === 'sentence_lab' ? 'max-w-4xl' : 'max-w-3xl'
          } mx-auto px-4 sm:px-6 py-2.5 space-y-2 transition-[max-width] duration-200`}
        >
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Back to path"
              className="tactile-press w-10 h-10 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            {/* Chunky Rounded Progress Track with Animated Specular Sheen */}
            {playStyle === 'lesson' && !isUnitComplete ? (
              <div className="flex-1 h-4 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-300 ease-out relative overflow-hidden"
                  style={{ width: `${Math.max(8, progressPct)}%` }}
                >
                  <div className="absolute inset-x-2 top-1 h-1 rounded-full bg-white/30" />
                  <div className="animate-progress-sheen pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                </div>
              </div>
            ) : (
              <div className="flex-1 font-display text-base font-extrabold text-slate-800 truncate">
                {playStyle === 'sentence_lab'
                  ? 'Adaptive Sentence Discovery'
                  : `Unit ${activeUnit.unitNumber}: ${activeUnit.title}`}
              </div>
            )}

            {/* Clean Unboxed Status Metrics */}
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setAutoSpeak((v) => !v)}
                aria-label={autoSpeak ? 'Mute auto voice' : 'Enable auto voice'}
                className={`tactile-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                  autoSpeak
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                {autoSpeak ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>

              {comboStreak >= 2 && (
                <div className="animate-pop-spring flex items-center gap-0.5 text-amber-500 font-mono-tabular text-sm font-extrabold">
                  <Flame className="w-4 h-4 fill-amber-500 animate-flame-flicker" />
                  <span>{comboStreak}x</span>
                </div>
              )}

              <div className="relative">
                <span
                  key={`xp-${sessionXp}`}
                  className="animate-pop-spring text-xs sm:text-sm font-mono-tabular font-extrabold text-emerald-600 whitespace-nowrap"
                >
                  +<AnimatedNumber value={sessionXp} /> XP
                </span>

                {xpBurstLabel && (
                  <div
                    key={xpBurstLabel}
                    className="animate-xp-burst pointer-events-none absolute right-0 top-6 z-40 px-2.5 py-1 rounded-xl bg-emerald-500 text-slate-950 font-mono-tabular font-extrabold text-xs shadow-md whitespace-nowrap"
                  >
                    {xpBurstLabel}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Unified Segmented Mode Switcher: Lesson | Sentences | Roleplay */}
          <div className="flex items-center justify-center">
            <div
              role="tablist"
              aria-label="Study mode"
              className="inline-flex items-center p-1 rounded-2xl bg-slate-100/90 border border-slate-200/75 gap-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={playStyle === 'lesson'}
                onClick={() => setPlayStyle('lesson')}
                className={`min-h-[34px] px-3.5 sm:px-4 py-1 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                  playStyle === 'lesson'
                    ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Gamepad2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    playStyle === 'lesson' ? 'text-indigo-600' : 'text-slate-400'
                  }`}
                />
                <span>Lesson</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={playStyle === 'sentence_lab'}
                data-testid="tab-sentence-formation"
                onClick={() => setPlayStyle('sentence_lab')}
                className={`min-h-[34px] px-3.5 sm:px-4 py-1 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                  playStyle === 'sentence_lab'
                    ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Layers
                  className={`w-3.5 h-3.5 shrink-0 ${
                    playStyle === 'sentence_lab'
                      ? 'text-amber-600'
                      : 'text-slate-400'
                  }`}
                />
                <span>Sentences</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={playStyle === 'ai_chat'}
                onClick={() => setPlayStyle('ai_chat')}
                className={`min-h-[34px] px-3.5 sm:px-4 py-1 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                  playStyle === 'ai_chat'
                    ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <MessageSquare
                  className={`w-3.5 h-3.5 shrink-0 ${
                    playStyle === 'ai_chat'
                      ? 'text-emerald-600'
                      : 'text-slate-400'
                  }`}
                />
                <span>Roleplay</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Open Focus Area — adapts width cleanly to Sentence Discovery's 2-column studio */}
      <div
        className={`flex-1 w-full mx-auto px-4 sm:px-6 flex flex-col ${
          playStyle === 'sentence_lab'
            ? 'max-w-4xl py-4 sm:py-5'
            : 'max-w-2xl py-5 sm:py-8'
        }`}
      >
      {/* FOCUS-DRIVEN WORD, SENTENCE FORMATION & SPEAKING LESSON STAGE */}
      {playStyle === 'lesson' && !isUnitComplete && (
        <div className="flex-1 flex flex-col justify-between gap-6">
          <div className="flex-1 flex flex-col justify-center">
            {/* Clean 5-Stage Cognitive Phase Strip (unboxed, zero pill clutter) */}
            <div
              data-testid="lesson-cognitive-phase-strip"
              className="mb-4 flex items-center justify-center gap-2 text-[11px] sm:text-xs tracking-wide"
            >
              {(['Learn', 'Recall', 'Listen', 'Build', 'Speak'] as const).map(
                (phase, idx) => {
                  const isActive = activeCognitivePhase === phase;
                  return (
                    <span key={phase} className="inline-flex items-center gap-2">
                      <span
                        className={
                          isActive
                            ? 'text-indigo-700 font-extrabold underline decoration-2 decoration-indigo-400 underline-offset-4'
                            : 'text-slate-400 font-semibold'
                        }
                      >
                        {phase}
                      </span>
                      {idx < 4 && (
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                      )}
                    </span>
                  );
                }
              )}
            </div>

            <div
              key={`${activeUnit.id}-step-${stepIndex}`}
              className={`animate-step-enter space-y-5 ${
                checkStatus === 'wrong' || wrongPairFlash ? 'animate-shake' : ''
              }`}
            >
              {/* 1. CURRENT WORD + CONTEXTUAL SENTENCE PREVIEW (new_word) */}
              {currentStep.type === 'new_word' && currentStep.newWordCard && (
                <div
                  data-testid="focused-word-prompt-card"
                  className="space-y-4"
                >
                  {/* Elevated Focal New-Word Card */}
                  <div
                    onClick={() => handleListen(currentStep.audioText, false)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        handleListen(currentStep.audioText, false);
                      }
                    }}
                    className="tactile-press surface-card relative overflow-hidden rounded-3xl p-8 sm:p-11 text-center cursor-pointer space-y-3.5"
                  >
                    <div className="text-xs font-semibold text-indigo-600">
                      {currentStep.stageBadge} · Easy
                    </div>

                    <div className="font-jp text-4xl sm:text-5xl font-bold tracking-tight text-slate-900">
                      {currentStep.newWordCard.japanese}
                    </div>

                    <div className="text-lg sm:text-2xl font-bold text-indigo-600">
                      {currentStep.newWordCard.romaji}
                    </div>

                    {currentStep.newWordCard.syllableBreakdown && (
                      <div className="text-xs sm:text-sm font-mono-tabular font-medium tracking-wider text-slate-500">
                        {currentStep.newWordCard.syllableBreakdown}
                      </div>
                    )}

                    <div className="pt-1 text-xl sm:text-2xl font-extrabold text-slate-800">
                      “{currentStep.newWordCard.english}”
                    </div>

                    {currentStep.connectionNote && (
                      <p className="text-xs sm:text-sm font-medium text-slate-600 max-w-md mx-auto pt-0.5 leading-relaxed">
                        {currentStep.connectionNote}
                      </p>
                    )}

                    <div
                      className="pt-4 flex items-center justify-center gap-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          handleListen(currentStep.audioText, false)
                        }
                        className="tactile-press min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm flex items-center gap-2 cursor-pointer shadow-xs"
                      >
                        {isAudioSpeaking ? (
                          <AudioWaveBars active barClassName="bg-emerald-300" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                        <span>{isAudioSpeaking ? 'Playing' : 'Listen'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleListen(currentStep.audioText, true)
                        }
                        className="tactile-press min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/90 text-slate-700 font-bold text-sm flex items-center gap-1.5 cursor-pointer"
                      >
                        <Turtle className="w-4 h-4 text-amber-500" />
                        <span>Slow</span>
                      </button>
                    </div>
                  </div>

                  {/* Only show multi-word sentence preview once learner has prior unit context or reached Word 4 (avoids unseen-word confusion!) */}
                  {activeWordContextualBridge &&
                    (activeUnit.unitNumber > 1 || stepIndex >= 6) && (
                      <button
                        type="button"
                        onClick={() =>
                          handleListen(
                            activeWordContextualBridge.spokenBridge.japanese,
                            false
                          )
                        }
                        className="tactile-press w-full p-3 sm:p-4 rounded-2xl bg-indigo-50/70 hover:bg-indigo-100/70 border border-indigo-200 flex items-center justify-between gap-3 cursor-pointer text-left transition-colors"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1">
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Use it in a real sentence</span>
                          </div>
                          <div className="text-sm sm:text-lg font-extrabold text-slate-900">
                            “{activeWordContextualBridge.spokenBridge.japanese}”
                          </div>
                          <div className="text-xs font-semibold text-slate-600">
                            {activeWordContextualBridge.spokenBridge.romaji} — “
                            {activeWordContextualBridge.spokenBridge.english}”
                          </div>
                        </div>
                        <Volume2 className="w-4 h-4 text-indigo-600 shrink-0" />
                      </button>
                    )}
                </div>
              )}

              {/* CONTEXTUAL PROMPT FOR PRACTICE & SENTENCE STEPS */}
              {currentStep.type !== 'new_word' && (
                <div className="space-y-1 text-center">
                  <div
                    data-testid="step-difficulty-kicker"
                    className={`font-mono-tabular text-[11px] font-extrabold uppercase tracking-widest ${
                      isMistakeRepairStep
                        ? 'text-amber-700'
                        : currentStep.isParticleCloze
                        ? 'text-amber-700'
                        : isListeningRecallStep
                        ? 'text-teal-700'
                        : currentStep.difficultyTier === 'hard'
                        ? 'text-rose-700'
                        : 'text-indigo-600'
                    }`}
                  >
                    {isMistakeRepairStep
                      ? `Mistake Repair · ${currentStep.stageBadge}`
                      : `${currentStep.stageBadge} · ${
                          currentStep.difficultyTier === 'hard'
                            ? 'Hard'
                            : currentStep.difficultyTier === 'medium'
                            ? 'Medium'
                            : 'Easy'
                        }`}
                    {isSessionMasteryReplay &&
                      !isMistakeRepairStep && (
                        <span className="text-slate-400"> · Mastery Replay</span>
                      )}
                  </div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                    {annotateInlineJapaneseWithRomaji(currentStep.instruction)}
                  </h2>
                </div>
              )}

              {currentStep.type !== 'new_word' &&
                currentStep.type !== 'match_pairs' &&
                isListeningRecallStep && (
                  <div
                    data-testid="listen-recall-prompt-card"
                    className="rounded-3xl bg-teal-50/80 border-2 border-teal-200/90 text-slate-900 p-6 sm:p-7 flex flex-col items-center text-center gap-3.5"
                  >
                    {checkStatus === 'idle' ? (
                      <>
                        <div className="w-12 h-12 rounded-2xl bg-teal-600 text-white flex items-center justify-center shadow-sm">
                          {isAudioSpeaking ? (
                            <AudioWaveBars active barClassName="bg-white" />
                          ) : (
                            <Headphones className="w-6 h-6" />
                          )}
                        </div>
                        <p className="text-sm font-bold text-teal-900">
                          Tap to listen, then pick what you heard
                        </p>
                      </>
                    ) : (
                      <div className="space-y-1">
                        <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                          {currentStep.targetJapanese}
                        </div>
                        <div className="text-sm font-mono-tabular text-teal-700 font-bold">
                          {currentStep.targetRomaji} · “{currentStep.englishPrompt}”
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleListen(currentStep.audioText, false)
                        }
                        className="btn-3d min-h-[44px] px-5 py-2.5 rounded-2xl bg-teal-600 hover:bg-teal-500 border-b-4 border-teal-800 text-white font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                      >
                        {isAudioSpeaking ? (
                          <AudioWaveBars active barClassName="bg-emerald-200" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                        <span>{isAudioSpeaking ? 'Playing' : 'Play Audio'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleListen(currentStep.audioText, true)
                        }
                        aria-label="Listen slow"
                        className="btn-3d min-h-[44px] px-4 py-2.5 rounded-2xl bg-white hover:bg-amber-50 border-2 border-teal-200 border-b-3 text-amber-700 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Turtle className="w-4 h-4" />
                        <span>Slow</span>
                      </button>
                    </div>
                  </div>
                )}

              {currentStep.type !== 'new_word' &&
                currentStep.type !== 'match_pairs' &&
                !isListeningRecallStep && (
                  <div
                    onClick={() => {
                      const promptHasJapanese =
                        /[\u3040-\u30ff\u4e00-\u9faf]/.test(
                          currentStep.englishPrompt
                        );
                      if (
                        isReverseSentenceStep ||
                        promptHasJapanese ||
                        (currentStep.type === 'speak_mic' &&
                          !useMemoryTypeFallback) ||
                        checkStatus !== 'idle'
                      ) {
                        handleListen(currentStep.audioText, false);
                      }
                    }}
                    className={`rounded-3xl bg-indigo-50/75 border-2 border-indigo-200/80 text-slate-900 p-5 sm:p-6 flex items-center justify-between gap-3 ${
                      isReverseSentenceStep ||
                      /[\u3040-\u30ff\u4e00-\u9faf]/.test(
                        currentStep.englishPrompt
                      ) ||
                      (currentStep.type === 'speak_mic' &&
                        !useMemoryTypeFallback) ||
                      checkStatus !== 'idle'
                        ? 'cursor-pointer'
                        : ''
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      {currentStep.isParticleCloze &&
                      currentStep.clozeDisplaySentence ? (
                        <div
                          data-testid="particle-cloze-prompt-card"
                          className="space-y-1.5"
                        >
                          <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 flex flex-wrap items-center gap-1.5">
                            {currentStep.clozeDisplaySentence
                              .split('[ ___ ]')
                              .map((part, pIdx, arr) => (
                                <span
                                  key={`cloze-part-${pIdx}`}
                                  className="inline-flex items-center gap-1.5"
                                >
                                  <span>{part.trim()}</span>
                                  {pIdx < arr.length - 1 && (
                                    <span
                                      className={`inline-flex items-center justify-center min-w-[44px] px-2.5 py-0.5 rounded-xl border-2 font-mono-tabular text-xl sm:text-2xl ${
                                        checkStatus === 'correct'
                                          ? 'border-emerald-500 bg-emerald-100 text-emerald-900'
                                          : 'border-dashed border-amber-400 bg-amber-50 text-amber-800'
                                      }`}
                                    >
                                      {checkStatus !== 'idle'
                                        ? scrambledOptions.find(
                                            (o) => o.isCorrect
                                          )?.label || '___'
                                        : '___'}
                                    </span>
                                  )}
                                </span>
                              ))}
                          </div>
                          <div
                            data-testid="particle-cloze-romaji"
                            className="text-sm font-mono-tabular font-bold text-indigo-700"
                          >
                            {checkStatus !== 'idle'
                              ? currentStep.targetRomaji
                              : japaneseToRomaji(
                                  currentStep.clozeDisplaySentence
                                )}
                          </div>
                          <div className="text-sm font-semibold text-slate-600">
                            “{currentStep.englishPrompt}”
                          </div>
                        </div>
                      ) : isReverseSentenceStep ? (
                        <>
                          <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                            {currentStep.targetJapanese}
                          </div>
                          <div className="text-sm font-mono-tabular text-indigo-700 font-bold">
                            {currentStep.targetRomaji}
                          </div>
                        </>
                      ) : currentStep.type === 'recall_pick' ||
                        currentStep.type === 'word_tiles' ||
                        (currentStep.type === 'speak_mic' &&
                          useMemoryTypeFallback &&
                          checkStatus === 'idle') ? (
                        <>
                          <div className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                            {currentStep.englishPrompt}
                          </div>
                          {containsJapanese(currentStep.englishPrompt) && (
                            <div
                              data-testid="quiz-prompt-romaji"
                              className="text-sm font-mono-tabular font-bold text-indigo-700"
                            >
                              {currentStep.targetRomaji ||
                                japaneseToRomaji(currentStep.englishPrompt)}
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                            {currentStep.targetJapanese}
                          </div>
                          <div className="text-sm font-mono-tabular text-indigo-700 font-bold">
                            {currentStep.targetRomaji}
                          </div>
                          <div className="text-xs sm:text-sm text-slate-600">
                            “{currentStep.englishPrompt}”
                          </div>
                        </>
                      )}
                    </div>

                    {(isReverseSentenceStep ||
                      /[\u3040-\u30ff\u4e00-\u9faf]/.test(
                        currentStep.englishPrompt
                      ) ||
                      (currentStep.type === 'speak_mic' &&
                        !useMemoryTypeFallback) ||
                      checkStatus !== 'idle') && (
                      <div
                        className="flex items-center gap-2 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            handleListen(currentStep.audioText, false)
                          }
                          className="btn-3d min-h-[42px] px-4 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {isAudioSpeaking ? (
                            <AudioWaveBars active barClassName="bg-emerald-300" />
                          ) : (
                            <Volume2 className="w-4 h-4" />
                          )}
                          <span>{isAudioSpeaking ? 'Playing' : 'Listen'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleListen(currentStep.audioText, true)
                          }
                          aria-label="Listen slow"
                          className="btn-3d min-h-[42px] px-3 py-2 rounded-2xl bg-white hover:bg-amber-50 border-2 border-indigo-200 border-b-3 text-amber-600 font-bold text-xs inline-flex items-center justify-center cursor-pointer"
                        >
                          <Turtle className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

              {/* 2. 1-CLICK QUIZ OPTIONS (recall_pick — 2x2 grid on mobile for zero scroll) */}
              {currentStep.type === 'recall_pick' &&
                scrambledOptions.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 sm:gap-3">
                    {scrambledOptions.map((opt, idx) => {
                      const isSelected = selectedOptionId === opt.id;
                      const showPostCheckState = checkStatus !== 'idle';
                      const isJapaneseOption = containsJapanese(opt.label);
                      const listenAudioText = isJapaneseOption
                        ? opt.audioPreview || opt.label
                        : showPostCheckState
                        ? opt.audioPreview || ''
                        : '';
                      const staggerClass =
                        idx === 0
                          ? 'animate-stagger-1'
                          : idx === 1
                          ? 'animate-stagger-2'
                          : idx === 2
                          ? 'animate-stagger-3'
                          : 'animate-stagger-4';
                      return (
                        <div
                          key={opt.id}
                          data-testid={`lesson-option-card-${idx}`}
                          className={`btn-3d min-h-[58px] sm:min-h-[64px] w-full rounded-2xl border-2 border-b-4 flex items-center justify-between gap-1 ${
                            showPostCheckState && opt.isCorrect
                              ? 'animate-success-pop border-emerald-500 bg-emerald-50 text-emerald-950'
                              : showPostCheckState &&
                                isSelected &&
                                !opt.isCorrect
                              ? 'border-rose-400 bg-rose-50 text-rose-950'
                              : isSelected
                              ? 'border-indigo-600 bg-indigo-50'
                              : `${staggerClass} border-slate-200 hover:border-indigo-300 bg-white`
                          }`}
                        >
                          <button
                            type="button"
                            data-testid={`lesson-option-answer-${idx}`}
                            disabled={checkStatus !== 'idle'}
                            onClick={() => handleSelectOptionOneClick(opt.id)}
                            className="flex-1 min-w-0 text-left p-2.5 sm:p-4 flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default focus:outline-none"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`w-7 h-7 rounded-lg font-mono-tabular text-xs font-extrabold flex items-center justify-center border shrink-0 ${
                                  showPostCheckState && opt.isCorrect
                                    ? 'bg-emerald-500 text-slate-950 border-emerald-600'
                                    : isSelected
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <div className="font-extrabold text-base sm:text-lg text-slate-900">
                                  {opt.label}
                                </div>
                                {(opt.sublabel || isJapaneseOption) && (
                                  <div className="text-xs text-indigo-700 font-mono-tabular font-semibold">
                                    {opt.sublabel || japaneseToRomaji(opt.label)}
                                  </div>
                                )}
                                {showPostCheckState && opt.revealAfterCheck && (
                                  <div className="text-xs font-bold text-emerald-700 mt-0.5">
                                    {annotateInlineJapaneseWithRomaji(
                                      opt.revealAfterCheck
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {showPostCheckState && opt.isCorrect && (
                              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                            )}
                          </button>

                          {listenAudioText && (
                            <button
                              type="button"
                              data-testid={`lesson-option-listen-${idx}`}
                              aria-label={`Listen to ${opt.label}`}
                              title="Listen without selecting"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleListen(listenAudioText, false);
                              }}
                              className="shrink-0 mr-2 sm:mr-3 p-1 rounded-md text-indigo-500 hover:text-indigo-700 hover:bg-indigo-50 active:scale-95 transition-colors cursor-pointer"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

              {/* 3. MATCH PAIRS BOARD */}
              {currentStep.type === 'match_pairs' &&
                currentStep.matchPairs && (
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                    <div className="space-y-2">
                      {currentStep.matchPairs.map((pair) => {
                        const isMatched = matchedPairIds.includes(pair.id);
                        const isSelected = selectedEnglishPairId === pair.id;
                        return (
                          <button
                            key={`en-${pair.id}`}
                            type="button"
                            disabled={isMatched}
                            onClick={() =>
                              handleSelectMatchCard('en', pair.id)
                            }
                            className={`tactile-press min-h-[56px] w-full p-3 sm:p-3.5 rounded-2xl border-2 border-b-4 text-left font-bold text-xs sm:text-sm ${
                              isMatched
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 opacity-60 cursor-default'
                                : isSelected
                                ? wrongPairFlash
                                  ? 'border-rose-500 bg-rose-50 text-rose-900'
                                  : 'border-indigo-600 bg-indigo-50 text-indigo-950'
                                : 'border-slate-200 hover:border-indigo-300 bg-white text-slate-900 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span>{pair.english}</span>
                              {isMatched && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-2">
                      {scrambledMatchJapanese.map((pair) => {
                        const isMatched = matchedPairIds.includes(pair.id);
                        const isSelected = selectedJapanesePairId === pair.id;
                        return (
                          <div
                            key={`jp-${pair.id}`}
                            className={`tactile-press min-h-[56px] w-full rounded-2xl border-2 border-b-4 flex items-center justify-between gap-1 ${
                              isMatched
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 opacity-60'
                                : isSelected
                                ? wrongPairFlash
                                  ? 'border-rose-500 bg-rose-50 text-rose-900'
                                  : 'border-indigo-600 bg-indigo-50 text-indigo-950'
                                : 'border-slate-200 hover:border-indigo-300 bg-white text-slate-900'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={isMatched}
                              onClick={() =>
                                handleSelectMatchCard('jp', pair.id)
                              }
                              className="flex-1 min-w-0 p-2.5 sm:p-3 text-left cursor-pointer disabled:cursor-default focus:outline-none"
                            >
                              <div className="font-bold text-xs sm:text-sm text-indigo-950 truncate">
                                {pair.japanese}
                              </div>
                              <div className="text-[11px] font-mono-tabular text-slate-500 truncate">
                                {pair.romaji}
                              </div>
                            </button>
                            <button
                              type="button"
                              data-testid={`match-jp-listen-${pair.id}`}
                              aria-label={`Listen to ${pair.japanese}`}
                              title="Listen without selecting"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleListen(pair.japanese, false);
                              }}
                              className="shrink-0 mr-2 p-1 rounded-md text-indigo-500 hover:text-indigo-700 hover:bg-indigo-50 active:scale-95 transition-colors cursor-pointer"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

              {/* 4. SIMPLE BIDIRECTIONAL SENTENCE BUILDER (EN -> JP & JP -> EN) */}
              {currentStep.type === 'word_tiles' &&
                (currentStep.wordTiles || currentStep.englishTiles) && (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-500">
                        {isReverseSentenceStep
                          ? 'Your English translation'
                          : 'Your Japanese sentence'}
                      </span>
                      {checkStatus === 'idle' && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={handleFillNextLessonTileHint}
                            className="text-xs font-extrabold text-indigo-600 hover:text-indigo-800 cursor-pointer flex items-center gap-1"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Hint</span>
                          </button>
                          {selectedTileIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelectedTileIds([])}
                              className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Assembled Sentence Tray */}
                    <div className="min-h-[76px] p-3.5 rounded-2xl bg-slate-50 border-2 border-dashed border-slate-300 flex flex-wrap items-center gap-2">
                      {selectedTileIds.length === 0 ? (
                        <span className="text-xs text-slate-400 font-medium">
                          {isReverseSentenceStep
                            ? 'Tap the English words below in order...'
                            : 'Tap the Japanese tiles below in order...'}
                        </span>
                      ) : isReverseSentenceStep ? (
                        selectedTileIds.map((id) => {
                          const tile = currentStep.englishTiles?.find(
                            (t) => t.id === id
                          );
                          if (!tile) return null;
                          return (
                            <button
                              key={tile.id}
                              type="button"
                              onClick={() => handleToggleTile(tile.id)}
                              className="animate-pop-spring tactile-press min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 border-b-4 border-indigo-800 text-white font-extrabold text-sm cursor-pointer"
                            >
                              {tile.text}
                            </button>
                          );
                        })
                      ) : (
                        selectedTileIds.map((id) => {
                          const tile = currentStep.wordTiles?.find(
                            (t) => t.id === id
                          );
                          if (!tile) return null;
                          return (
                            <button
                              key={tile.id}
                              type="button"
                              onClick={() => handleToggleTile(tile.id)}
                              className="animate-pop-spring tactile-press min-h-[48px] px-4 py-2 rounded-xl bg-indigo-600 border-b-4 border-indigo-800 text-white font-bold text-sm flex flex-col items-center justify-center cursor-pointer"
                            >
                              <span className="text-base">{tile.jp}</span>
                              <span className="text-[10px] font-mono-tabular text-indigo-200">
                                {tile.romaji || japaneseToRomaji(tile.jp)}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {/* Available Tiles */}
                    <div className="flex flex-wrap gap-2">
                      {isReverseSentenceStep
                        ? scrambledEnglishLessonTiles.map((tile) => {
                            const isUsed = selectedTileIds.includes(tile.id);
                            return (
                              <button
                                key={tile.id}
                                type="button"
                                disabled={isUsed || checkStatus !== 'idle'}
                                onClick={() => handleToggleTile(tile.id)}
                                className={`tactile-press min-h-[46px] px-4 py-2 rounded-2xl border-2 border-b-4 font-extrabold text-sm ${
                                  isUsed
                                    ? 'border-slate-200 bg-slate-100 text-transparent select-none cursor-default'
                                    : 'border-slate-200 bg-white hover:border-indigo-400 text-slate-900 cursor-pointer'
                                }`}
                              >
                                {tile.text}
                              </button>
                            );
                          })
                        : scrambledWordTiles.map((tile) => {
                            const isUsed = selectedTileIds.includes(tile.id);
                            const isParticle = [
                              'を',
                              'は',
                              'が',
                              'と',
                              'か',
                              'で',
                              'へ',
                              'の',
                              'も',
                            ].includes(tile.jp);
                            return (
                              <button
                                key={tile.id}
                                type="button"
                                disabled={isUsed || checkStatus !== 'idle'}
                                onClick={() => handleToggleTile(tile.id)}
                                className={`tactile-press min-h-[54px] px-4 py-2 rounded-2xl border-2 border-b-4 font-bold text-sm flex flex-col items-center justify-center ${
                                  isUsed
                                    ? 'border-slate-200 bg-slate-100 text-transparent select-none cursor-default'
                                    : isParticle
                                    ? 'border-amber-300 bg-amber-50/70 hover:border-amber-400 text-slate-900 cursor-pointer'
                                    : 'border-slate-200 bg-white hover:border-indigo-400 text-slate-900 cursor-pointer'
                                }`}
                              >
                                <span className="text-base">{tile.jp}</span>
                                <span
                                  className={`text-[11px] font-mono-tabular ${
                                    isUsed
                                      ? 'text-transparent'
                                      : 'text-indigo-700'
                                  }`}
                                >
                                  {tile.romaji || japaneseToRomaji(tile.jp)}
                                </span>
                              </button>
                            );
                          })}
                    </div>

                    {/* Interactive Sentence Feedback & Grammar Context Card AFTER Checking */}
                    {lessonSentenceEvaluation && (
                      <InteractiveSentenceFeedback
                        evaluation={lessonSentenceEvaluation}
                        targetJapanese={currentStep.targetJapanese}
                        targetRomaji={currentStep.targetRomaji}
                        englishPrompt={currentStep.englishPrompt}
                        onListen={handleListen}
                        onRetry={() => {
                          setCheckStatus('idle');
                          setSelectedTileIds([]);
                          setNoticeText(null);
                          setShuffleNonce((n) => n + 1);
                        }}
                        showGrammarCard={true}
                      />
                    )}
                  </div>
                )}

              {/* 5. SPEAK OUT LOUD WITH REACTIVE MIC WAVEFORM (speak_mic) */}
              {currentStep.type === 'speak_mic' && (
                <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center space-y-4">
                  {!useMemoryTypeFallback ? (
                    <>
                      {/* Mic Button with Volume-Reactive Rings */}
                      <div className="relative flex items-center justify-center py-2">
                        {isRecording && (
                          <>
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute w-24 h-24 rounded-full bg-rose-500/20 transition-transform duration-75"
                              style={{
                                transform: `scale(${(
                                  1 +
                                  micVolume * 0.55
                                ).toFixed(2)})`,
                              }}
                            />
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute w-20 h-20 rounded-full bg-rose-500/30 transition-transform duration-75"
                              style={{
                                transform: `scale(${(
                                  1 +
                                  micVolume * 0.32
                                ).toFixed(2)})`,
                              }}
                            />
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => handleToggleRecording()}
                          disabled={isTranscribing}
                          aria-label={
                            isRecording ? 'Stop recording' : 'Start speaking'
                          }
                          className={`relative z-10 tactile-press w-18 h-18 rounded-full flex items-center justify-center shadow-md cursor-pointer transition-colors ${
                            isRecording
                              ? 'bg-rose-600 text-white'
                              : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                          }`}
                        >
                          {isRecording ? (
                            <Square className="w-7 h-7" />
                          ) : (
                            <Mic className="w-7 h-7" />
                          )}
                        </button>
                      </div>

                      {/* Clean Label-Free Reactive Waveform */}
                      {isRecording && (
                        <div
                          data-testid="mic-volume-visualizer"
                          className="w-full max-w-[220px] px-4 py-2.5 rounded-2xl bg-slate-900 flex items-end justify-center gap-1.5 h-12"
                        >
                          {micBars.map((bar, idx) => (
                            <span
                              key={idx}
                              className="w-2 rounded-full bg-gradient-to-t from-emerald-400 via-teal-300 to-amber-300 transition-all duration-75"
                              style={{
                                height: `${Math.max(
                                  18,
                                  Math.round(bar * 100)
                                )}%`,
                              }}
                            />
                          ))}
                        </div>
                      )}

                      <p className="font-bold text-xs sm:text-sm text-slate-700">
                        {isRecording
                          ? 'Speak now — tap to finish'
                          : isTranscribing
                          ? 'Listening...'
                          : 'Tap the mic and say the full sentence aloud'}
                      </p>

                      {spokenTranscript && (
                        <div className="animate-pop-spring px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>“{spokenTranscript}”</span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setUseMemoryTypeFallback(true);
                            setNoticeText(null);
                          }}
                          className="min-h-[34px] text-xs font-semibold text-slate-500 hover:text-indigo-600 underline cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <Keyboard className="w-3.5 h-3.5" />
                          <span>Type instead</span>
                        </button>

                        {checkStatus === 'idle' && (
                          <button
                            type="button"
                            onClick={() =>
                              completeSpeakingStepForgiving(
                                currentStep.targetJapanese,
                                1200,
                                false
                              )
                            }
                            className="min-h-[34px] text-xs font-bold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                          >
                            Continue →
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="w-full max-w-md space-y-2.5 text-left">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-indigo-700">
                          Type in Romaji:
                        </span>
                        <button
                          type="button"
                          onClick={() => setUseMemoryTypeFallback(false)}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Use Mic
                        </button>
                      </div>
                      <input
                        type="text"
                        value={typedRecallInput}
                        onChange={(e) => setTypedRecallInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCheckAnswer();
                        }}
                        placeholder={`e.g. ${currentStep.targetRomaji.toLowerCase()}`}
                        className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-indigo-600 focus:outline-none text-sm font-mono-tabular bg-white"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {noticeText && (
              <div className="animate-pop-spring p-3 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold text-center">
                {noticeText}
              </div>
            )}

            {/* Elevated Slide-Up Action & Feedback Dock */}
            <div
              key={`tray-${checkStatus}`}
              className={`animate-tray-up mt-4 p-4 sm:p-5 rounded-3xl transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 ${
                checkStatus === 'correct'
                  ? 'bg-emerald-50 border-2 border-emerald-200 text-emerald-950'
                  : checkStatus === 'wrong'
                  ? 'bg-rose-50 border-2 border-rose-200 text-rose-950'
                  : 'bg-white border border-slate-200/85 shadow-[0_6px_20px_-8px_rgba(15,23,42,0.08)]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {checkStatus === 'correct' && (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                )}
                {checkStatus === 'wrong' && (
                  <XCircle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="text-xs sm:text-sm space-y-0.5">
                  {checkStatus === 'idle' ? (
                    <span className="text-slate-600 font-semibold">
                      {currentStep.type === 'new_word'
                        ? 'Listen to the word & example, then tap Got It!'
                        : currentStep.type === 'word_tiles'
                        ? isReverseSentenceStep
                          ? 'Tap the English words in order'
                          : 'Tap the Japanese tiles in order'
                        : 'Tap an answer above'}
                    </span>
                  ) : lessonSentenceEvaluation ? (
                    <span className="font-extrabold">
                      {checkStatus === 'correct'
                        ? 'Awesome! Tap any word above to inspect it, or continue.'
                        : 'Check the highlighted words above, then retry or continue.'}
                    </span>
                  ) : (
                    <>
                      <div className="font-extrabold text-sm sm:text-base">
                        {checkStatus === 'correct'
                          ? `Great! ${currentStep.targetJapanese} (${currentStep.targetRomaji})`
                          : `${currentStep.targetJapanese} (${currentStep.targetRomaji}) — ${
                              scrambledOptions.find((o) => o.isCorrect)
                                ?.english || currentStep.englishPrompt
                            }`}
                      </div>
                      {feedbackMessage && (
                        <div
                          data-testid="lesson-feedback-message"
                          className="text-xs opacity-90"
                        >
                          {annotateInlineJapaneseWithRomaji(feedbackMessage)}
                        </div>
                      )}
                      {checkStatus === 'wrong' && !isMistakeRepairStep && (
                        <div className="text-[11px] font-bold text-rose-700/80 pt-0.5">
                          Queued for Mistake Repair at the end of this lesson.
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                {checkStatus === 'wrong' && (
                  <button
                    type="button"
                    onClick={() => {
                      setCheckStatus('idle');
                      setSelectedOptionId(null);
                      setSelectedTileIds([]);
                      setNoticeText(null);
                      setShuffleNonce((n) => n + 1);
                    }}
                    className="btn-3d min-h-[48px] px-4 py-2.5 rounded-2xl bg-white border-2 border-rose-200 border-b-4 text-rose-700 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Retry</span>
                  </button>
                )}

                {isPureTeachCard ? (
                  <button
                    type="button"
                    onClick={handleCompleteNewWordStudy}
                    className="btn-3d btn-shimmer min-h-[50px] w-full sm:w-auto px-7 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Got It!</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : checkStatus === 'idle' ? (
                  currentStep.type !== 'recall_pick' &&
                  currentStep.type !== 'match_pairs' ? (
                    <button
                      type="button"
                      disabled={!canCheck}
                      onClick={handleCheckAnswer}
                      className="btn-3d min-h-[50px] w-full sm:w-auto px-7 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 disabled:border-b-0 disabled:opacity-40 text-slate-950 font-extrabold text-sm cursor-pointer"
                    >
                      {currentStep.type === 'speak_mic' &&
                      !useMemoryTypeFallback &&
                      !spokenTranscript
                        ? 'Continue →'
                        : 'Check'}
                    </button>
                  ) : null
                ) : (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className={`btn-3d min-h-[50px] flex-1 sm:flex-initial px-7 py-3 rounded-2xl border-b-4 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer ${
                      checkStatus === 'correct'
                        ? 'btn-shimmer bg-emerald-500 hover:bg-emerald-400 border-emerald-700 text-slate-950'
                        : 'bg-rose-500 hover:bg-rose-400 border-rose-700 text-white'
                    }`}
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* UNIT COMPLETION SCREEN WITH EXACT PERFORMANCE METRICS & SENTENCE SHOWCASE */}
      {playStyle === 'lesson' && isUnitComplete && completedPerformance && (
        <div
          data-testid="unit-completion-summary"
          className="relative overflow-hidden animate-pop-spring bg-white rounded-3xl border-2 border-emerald-400 p-5 sm:p-7 shadow-lg space-y-5 text-center"
        >
          <div className="space-y-2">
            <div className="relative inline-flex items-center justify-center mx-auto">
              <CelebrationBurst active />
              <NamiMascot mood="celebrate" size="lg" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              {activeUnit.title} Complete!
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
              {completedPerformance.leveledUp
                ? `Level Up! You advanced from Lv.${completedPerformance.previousLevel} to Lv.${completedPerformance.newLevel} (${completedPerformance.levelTitle}).`
                : 'Now form, connect, and speak grammatically complete Japanese sentences using the words you learned!'}
            </p>
          </div>

          {/* Exact Reconciled Performance Metrics */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 sm:p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                XP Earned
              </div>
              <div
                data-testid="completion-xp-earned"
                className="text-xl sm:text-2xl font-extrabold font-mono-tabular text-indigo-950"
              >
                +{completedPerformance.totalUnitXpEarned}
              </div>
              <div className="text-[11px] font-mono-tabular font-semibold text-indigo-700/80">
                {completedPerformance.stepXpEarned} step +{' '}
                {completedPerformance.completionBonusXp} bonus
              </div>
            </div>

            <div className="p-3 sm:p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-0.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Accuracy
              </div>
              <div
                data-testid="completion-accuracy"
                className="text-xl sm:text-2xl font-extrabold font-mono-tabular text-emerald-950"
              >
                {completedPerformance.accuracyPercent}%
              </div>
              <div className="text-[11px] font-mono-tabular font-semibold text-emerald-800/80">
                {completedPerformance.firstTryCorrectCount}/
                {completedPerformance.gradedTotal} first try
              </div>
            </div>

            <div className="p-3 sm:p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-0.5">
              <div
                data-testid="completion-level"
                className="text-[10px] font-bold uppercase tracking-wider text-amber-800"
              >
                Level {completedPerformance.newLevel}
              </div>
              <div
                data-testid="completion-total-xp"
                className="text-xl sm:text-2xl font-extrabold font-mono-tabular text-amber-950"
              >
                {completedPerformance.endingTotalXp} XP
              </div>
              <div className="text-[11px] font-semibold text-amber-800/80 truncate">
                {completedPerformance.levelTitle}
              </div>
            </div>
          </div>

          {/* Level Mastery Progress Bar & Clean Session Breakdown */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 sm:p-4 text-left space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-slate-800">
                Level {completedPerformance.newLevel} ·{' '}
                {completedPerformance.levelTitle}
              </span>
              <span className="font-mono-tabular font-bold text-slate-600">
                {completedPerformance.currentLevelXp}/
                {completedPerformance.nextLevelXp} XP to Lv.
                {completedPerformance.newLevel + 1}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-500 ease-out"
                style={{
                  width: `${Math.max(
                    6,
                    completedPerformance.levelProgressPercent
                  )}%`,
                }}
              />
            </div>
            <div className="text-[11px] font-semibold text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span>
                {activeUnit.wordsTaught.length} words mastered ·{' '}
                {completedPerformance.maxCombo}x best streak
                {completedPerformance.repairedCount > 0
                  ? ` · ${completedPerformance.repairedCount} mistake${
                      completedPerformance.repairedCount === 1 ? '' : 's'
                    } repaired`
                  : ''}
              </span>
              <span className="font-mono-tabular text-slate-600">
                Unit +{completedPerformance.unitClearBonusXp} · Streak +
                {completedPerformance.comboBonusXp} · Accuracy +
                {completedPerformance.accuracyBonusXp}
              </span>
            </div>
          </div>

          {/* Grammatically Correct Sentences You Can Now Form & Speak */}
          <div className="p-4 rounded-2xl bg-slate-900 text-white text-left space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Layers className="w-4 h-4" />
                <span>Sentences You Can Now Form &amp; Connect</span>
              </div>
              <span className="text-[11px] text-emerald-300 font-bold">
                Tap to Hear
              </span>
            </div>

            <div className="space-y-2">
              {unitSentenceDeck.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleListen(ch.targetJapanese, false)}
                  className="w-full p-3 rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-sm sm:text-base font-extrabold text-white">
                      {ch.targetJapanese}
                    </div>
                    <div className="text-xs text-slate-300">
                      {ch.targetRomaji} — “{ch.englishPrompt}”
                    </div>
                  </div>
                  <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              data-testid="launch-post-unit-sentence-lab-btn"
              onClick={() => {
                setPlayStyle('sentence_lab');
              }}
              className="tactile-press min-h-[48px] w-full sm:w-auto px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              <span>Practice Sentence Drills (EN ↔ JP)</span>
            </button>

            {JAPANESE_UNITS.findIndex((u) => u.id === activeUnit.id) + 1 <
              JAPANESE_UNITS.length && (
              <button
                type="button"
                data-testid="completion-next-unit-btn"
                onClick={() => {
                  const nextIdx =
                    JAPANESE_UNITS.findIndex((u) => u.id === activeUnit.id) + 1;
                  const nextU = JAPANESE_UNITS[nextIdx];
                  if (nextU) {
                    resetUnitSessionState(
                      nextU,
                      completedPerformance.endingTotalXp
                    );
                  }
                }}
                className="tactile-press min-h-[48px] w-full sm:w-auto px-6 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Next Unit</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* ADAPTIVE CONTEXTUAL VOCABULARY DISCOVERY & SENTENCE FORMATION STUDIO */}
      {playStyle === 'sentence_lab' && (
        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar md:overflow-visible">
          <SentenceDrillsStudio
            profile={profile}
            learnerIntelligence={learnerIntelligence}
            userId={userId}
            activeUnit={activeUnit}
            autoSpeak={autoSpeak}
            isRecording={isRecording}
            labSpokenSuccess={labSpokenSuccess}
            onSelectUnit={(u) => {
              resetUnitSessionState(u, profile.totalXp || 0);
            }}
            onListen={handleListen}
            onToggleRecording={(expected, reply) =>
              handleToggleRecording(expected, reply)
            }
            onRecordLearningEvent={onRecordLearningEvent}
            onEarnXp={(xpDelta) => {
              performanceLedgerRef.current = {
                ...performanceLedgerRef.current,
                startingTotalXp:
                  performanceLedgerRef.current.startingTotalXp + xpDelta,
              };
              setSessionXp((prev) => prev + xpDelta);
              triggerXpBurst(`+${xpDelta} XP`);
              persistStepProgress({ xpDelta, sentenceDrillDelta: 1 });
            }}
            onBackToLesson={() => setPlayStyle('lesson')}
          />
        </div>
      )}

      {/* VOICE CHAT — COMING SOON */}
      {playStyle === 'ai_chat' && (
        <div
          data-testid="voice-chat-coming-soon"
          className="bg-white rounded-3xl border-2 border-slate-200 p-8 sm:p-12 shadow-xs text-center space-y-5"
        >
          <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
            <Mic className="w-8 h-8" />
          </div>

          <div className="space-y-2 max-w-md mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-100 text-amber-900 font-mono-tabular text-xs font-extrabold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Coming Soon</span>
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              Voice Chat — Coming Soon
            </h2>

            <p className="text-sm text-slate-600 leading-relaxed">
              Live open-ended voice chat is currently being rebuilt. In the meantime, practice forming and speaking full sentences in the Sentence Formation Lab or step into real-life Japanese situations in the Scenarios tab.
            </p>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setPlayStyle('sentence_lab')}
              className="tactile-press min-h-[48px] px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-sm flex items-center gap-2 cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              <span>Open Sentence Formation Lab</span>
            </button>

            <button
              type="button"
              onClick={() => setPlayStyle('lesson')}
              className="tactile-press min-h-[48px] px-6 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-sm flex items-center gap-2 cursor-pointer"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Back to Lesson</span>
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
