import { getFirebaseAuthHeaders } from '../firebase';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { JapaneseUnit } from '../data/languageCatalog';
import { LearnerProfile } from '../types/nami';
import {
  LearnerSentenceKnowledgeProfile,
  OriginalExpressionEvaluation,
  SentenceActivityType,
  StructuredContextualChallenge,
} from '../types/sentenceFormation';
import {
  computeKnowledgeProgressSummary,
  createInitialSentenceKnowledge,
  deriveKnownKnowledgeSnapshot,
  recordChallengeOutcome,
  selectNextAdaptiveChallenge,
} from '../engine/sentenceFormationEngine';
import { DISCOVERY_VOCABULARY_CATALOG } from '../engine/sentenceFormationCatalog';
import { evaluateOriginalJapaneseSentenceDeterministic } from '../engine/sentenceFormationValidator';
import {
  annotateSentenceForBeginner,
  BeginnerWordBridgeToken,
  buildGuidedExpressionBricks,
  buildSentenceRomaji,
  formatTextForBeginnerMode,
  getConnectedLessonWords,
} from '../engine/beginnerBridgeHelpers';
import {
  annotateInlineJapaneseWithRomaji,
  containsJapanese,
  japaneseToRomaji,
} from '../engine/romajiHelper';
import {
  loadSentenceKnowledge,
  saveSentenceKnowledge,
} from '../services/sentenceKnowledgeService';
import { VisualSceneIllustration } from './VisualSceneIllustration';
import { KnowledgeProgressDrawer } from './KnowledgeProgressDrawer';
import { NamiMascot } from './NamiMascot';
import { InteractiveSentenceFeedback } from './InteractiveSentenceFeedback';
import { JAPANESE_UNITS } from '../data/languageCatalog';
import {
  evaluateSentenceFormationAttempt,
  SentenceDrillDirection,
  shouldAutoSpeakSentencePrompt,
} from '../engine/learningEngine';
import { shuffleTilesTrulyRandom } from '../engine/adaptiveQuizEngine';
import { getEligibleWordForgeChallenges } from '../engine/practiceArenaEngine';
import {
  ArrowRight,
  Layers,
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  HelpCircle,
  Lightbulb,
  Link2,
  Loader2,
  Mic,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Turtle,
  Volume2,
  Wand2,
} from 'lucide-react';
import {
  AdaptiveActivityType,
  AiLanguageEvaluationResult,
  LanguageSkillId,
  LearnerIntelligenceProfile,
  LearningEventInput,
  MistakeCategory,
  ThreeLevelFeedback,
} from '../types/learningIntelligence';
import { extractKnowledgeIdsFromSentence } from '../engine/knowledgeGraph';

interface SentenceDrillsStudioProps {
  profile: LearnerProfile;
  learnerIntelligence?: LearnerIntelligenceProfile;
  userId?: string;
  activeUnit?: JapaneseUnit;
  autoSpeak: boolean;
  isRecording: boolean;
  labSpokenSuccess?: boolean;
  onSelectUnit?: (unit: JapaneseUnit) => void;
  onListen: (text: string, slow?: boolean) => void | Promise<void>;
  onToggleRecording: (expectedText: string, gentleReply: string) => void;
  onRecordLearningEvent?: (input: LearningEventInput) => ThreeLevelFeedback;
  onEarnXp: (xpDelta: number) => void;
  onBackToLesson: () => void;
}

const ACTIVITY_META: Record<
  SentenceActivityType,
  {
    stepTag: string;
    title: string;
    subtitle: string;
    accentText: string;
  }
> = {
  contextual_discovery: {
    stepTag: 'Step 1 · Spot 1 New Word',
    title: 'Connect With Words You Know',
    subtitle: 'Every other word is from your lessons — tap any word to hear it',
    accentText: 'text-indigo-600',
  },
  visual_discovery: {
    stepTag: 'Step 1 · Picture Clue',
    title: 'Spot the New Word From the Picture',
    subtitle: 'Use the scene + your lesson words to guess the missing meaning',
    accentText: 'text-sky-700',
  },
  usage_recognition: {
    stepTag: 'Step 2 · Real-Life Sense',
    title: 'When Do People Say This?',
    subtitle: 'See how this word sounds natural in everyday Japanese',
    accentText: 'text-amber-700',
  },
  sentence_construction: {
    stepTag: 'Step 2 · Build It Yourself',
    title: 'Snap the Words Together',
    subtitle: 'Combine your new word with words you already learned',
    accentText: 'text-emerald-700',
  },
  contextual_recall: {
    stepTag: 'Quick Refresh · New Scene',
    title: 'Spot Your Word in a Fresh Moment',
    subtitle: 'Same word you met earlier, paired with a different lesson word',
    accentText: 'text-indigo-700',
  },
  independent_expression: {
    stepTag: 'Step 3 · Make Your Own',
    title: 'Create Your Own Japanese Sentence',
    subtitle: 'Tap blocks below (no Japanese keyboard needed!) or type in Romaji',
    accentText: 'text-rose-700',
  },
};

export const SentenceDrillsStudio: React.FC<SentenceDrillsStudioProps> = ({
  profile,
  learnerIntelligence,
  userId = 'guest',
  autoSpeak,
  isRecording,
  labSpokenSuccess,
  onListen,
  onToggleRecording,
  onRecordLearningEvent,
  onEarnXp,
  onBackToLesson,
}) => {
  const challengeStartedAtRef = useRef<number>(Date.now());
  const initialFallback = useMemo(
    () => createInitialSentenceKnowledge(profile),
    [profile]
  );

  const [knowledge, setKnowledge] =
    useState<LearnerSentenceKnowledgeProfile>(initialFallback);
  const [isKnowledgeLoaded, setIsKnowledgeLoaded] = useState(false);

  const [studioMode, setStudioMode] = useState<'core_remix' | 'discovery'>(
    'core_remix'
  );
  const [focusFilter, setFocusFilter] = useState<SentenceActivityType | 'auto'>(
    'auto'
  );
  const [challenge, setChallenge] = useState<StructuredContextualChallenge>(() =>
    selectNextAdaptiveChallenge(profile, initialFallback)
  );

  // Slow-Run Core Remix (0 New Words) state — strictly gated to unlocked units
  const unlockedUnitNumbers = useMemo(() => {
    const unlockedIds = profile.unlockedUnitIds || ['unit-1-basics'];
    const nums = JAPANESE_UNITS.filter((u) => unlockedIds.includes(u.id)).map(
      (u) => u.unitNumber
    );
    return nums.length > 0 ? nums : [1];
  }, [profile.unlockedUnitIds]);

  const coreRemixDeck = useMemo(
    () => getEligibleWordForgeChallenges(unlockedUnitNumbers),
    [unlockedUnitNumbers]
  );
  const [coreIndex, setCoreIndex] = useState<number>(0);
  const [coreShuffleNonce, setCoreShuffleNonce] = useState<number>(0);
  const [coreDirectionMode, setCoreDirectionMode] = useState<
    'mixed' | SentenceDrillDirection
  >('mixed');
  const [coreSelectedTileIds, setCoreSelectedTileIds] = useState<string[]>([]);
  const [coreStatus, setCoreStatus] = useState<'idle' | 'correct' | 'wrong'>(
    'idle'
  );

  const currentCoreChallenge =
    coreRemixDeck[coreIndex % Math.max(1, coreRemixDeck.length)];
  const activeCoreDirection: SentenceDrillDirection =
    coreDirectionMode === 'mixed'
      ? coreIndex % 2 === 0
        ? 'en_to_jp'
        : 'jp_to_en'
      : coreDirectionMode;

  const coreScrambledJapaneseTiles = useMemo(() => {
    void coreShuffleNonce;
    return shuffleTilesTrulyRandom(
      currentCoreChallenge.blocks,
      currentCoreChallenge.correctBlockIds
    );
  }, [currentCoreChallenge, coreShuffleNonce]);

  const coreScrambledEnglishTiles = useMemo(() => {
    void coreShuffleNonce;
    return shuffleTilesTrulyRandom(
      currentCoreChallenge.englishTiles,
      currentCoreChallenge.correctEnglishTileIds
    );
  }, [currentCoreChallenge, coreShuffleNonce]);

  const coreEvaluation = useMemo(() => {
    if (coreStatus === 'idle') return null;
    return evaluateSentenceFormationAttempt(
      currentCoreChallenge,
      coreSelectedTileIds,
      activeCoreDirection
    );
  }, [coreStatus, currentCoreChallenge, coreSelectedTileIds, activeCoreDirection]);

  const handleToggleCoreTile = (tileId: string) => {
    if (coreStatus !== 'idle') return;
    const isRemoving = coreSelectedTileIds.includes(tileId);
    if (!isRemoving && activeCoreDirection === 'en_to_jp') {
      const tile = currentCoreChallenge.blocks.find((t) => t.id === tileId);
      if (tile) onListen(tile.jp, false);
    }
    setCoreSelectedTileIds((prev) =>
      prev.includes(tileId)
        ? prev.filter((id) => id !== tileId)
        : [...prev, tileId]
    );
  };

  const handleCheckCoreRemix = () => {
    if (coreStatus !== 'idle') return;
    const evalRes = evaluateSentenceFormationAttempt(
      currentCoreChallenge,
      coreSelectedTileIds,
      activeCoreDirection
    );
    const builtText =
      activeCoreDirection === 'en_to_jp'
        ? coreSelectedTileIds
            .map(
              (id) =>
                currentCoreChallenge.blocks.find((b) => b.id === id)?.jp || ''
            )
            .join('')
        : coreSelectedTileIds
            .map(
              (id) =>
                currentCoreChallenge.englishTiles.find((e) => e.id === id)
                  ?.text || ''
            )
            .join(' ');

    const knowledgeIds = extractKnowledgeIdsFromSentence(
      currentCoreChallenge.targetJapanese
    );
    onRecordLearningEvent?.({
      section: 'sentence_formation',
      knowledgeIds:
        knowledgeIds.length > 0 ? knowledgeIds : [currentCoreChallenge.id],
      primarySkill:
        activeCoreDirection === 'en_to_jp'
          ? 'sentence_construction'
          : 'reading',
      secondarySkills: ['grammar', 'vocabulary'],
      exerciseType: 'sentence_reconstruction',
      difficulty: 'easy',
      learnerResponse: builtText,
      expectedResponse: currentCoreChallenge.targetJapanese,
      outcome: evalRes.isCorrect ? 'correct' : 'incorrect',
      hintUsed: false,
      isIndependent: true,
      responseTimeMs: Math.max(0, Date.now() - challengeStartedAtRef.current),
      contextId: `sf-core-remix-${currentCoreChallenge.id}`,
    });

    onListen(currentCoreChallenge.targetJapanese, false);

    if (evalRes.isCorrect) {
      setCoreStatus('correct');
      onEarnXp(15);
      setEarnedXpToast('+15 XP');
      setTimeout(() => setEarnedXpToast(null), 1500);
    } else {
      setCoreStatus('wrong');
    }
  };

  const handleNextCoreRemix = () => {
    challengeStartedAtRef.current = Date.now();
    setCoreSelectedTileIds([]);
    setCoreStatus('idle');
    setCoreIndex((i) => i + 1);
  };

  // Beginner-first default: Easy Reading (Hiragana + Romaji, zero Kanji wall!)
  const [showKanji, setShowKanji] = useState(false);
  const [showKnowledgeDrawer, setShowKnowledgeDrawer] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [activeTokenTip, setActiveTokenTip] = useState<string | null>(null);

  // Interactive states per activity
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [selectedTileIds, setSelectedTileIds] = useState<string[]>([]);
  const [expressionInput, setExpressionInput] = useState('');
  const [isEvaluatingExpression, setIsEvaluatingExpression] = useState(false);
  const [expressionEval, setExpressionEval] =
    useState<OriginalExpressionEvaluation | null>(null);

  const [outcomeState, setOutcomeState] = useState<
    'idle' | 'correct' | 'gentle_retry' | 'revealed'
  >('idle');
  const [earnedXpToast, setEarnedXpToast] = useState<string | null>(null);

  // Gemini Fresh Challenge state
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiStatusNote, setAiStatusNote] = useState<string | null>(null);

  const profileRef = useRef(profile);
  profileRef.current = profile;

  useEffect(() => {
    let active = true;
    const fallback = createInitialSentenceKnowledge(profileRef.current);
    loadSentenceKnowledge(userId, profileRef.current, fallback).then((loaded) => {
      if (!active) return;
      setKnowledge(loaded);
      setChallenge(selectNextAdaptiveChallenge(profileRef.current, loaded));
      setIsKnowledgeLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (
      labSpokenSuccess &&
      challenge.activityType === 'independent_expression' &&
      outcomeState === 'idle'
    ) {
      const spokenSample = formatTextForBeginnerMode(
        challenge.expressionPrompt?.sampleNaturalSentence ||
          challenge.exampleSentenceJp,
        showKanji
      );
      setExpressionInput((prev) => (prev.trim() ? prev : spokenSample));
    }
  }, [
    labSpokenSuccess,
    challenge.activityType,
    challenge.expressionPrompt?.sampleNaturalSentence,
    challenge.exampleSentenceJp,
    outcomeState,
    showKanji,
  ]);

  useEffect(() => {
    if (!isKnowledgeLoaded || !autoSpeak) return;
    if (studioMode === 'core_remix') {
      if (
        coreStatus === 'idle' &&
        shouldAutoSpeakSentencePrompt(activeCoreDirection)
      ) {
        onListen(currentCoreChallenge.targetJapanese, false);
      }
      return;
    }
    if (
      challenge.activityType === 'contextual_discovery' ||
      challenge.activityType === 'visual_discovery' ||
      challenge.activityType === 'contextual_recall'
    ) {
      onListen(challenge.audioText, false);
    }
  }, [
    challenge.challengeId,
    isKnowledgeLoaded,
    studioMode,
    coreIndex,
    activeCoreDirection,
    coreStatus,
  ]);

  const progressSummary = useMemo(
    () => computeKnowledgeProgressSummary(profile, knowledge),
    [profile, knowledge]
  );

  const connectedLessonWords = useMemo(
    () => getConnectedLessonWords(profile),
    [profile]
  );

  const bridgeTokens = useMemo(
    () => annotateSentenceForBeginner(challenge.sentenceSegments, challenge),
    [challenge]
  );

  const fullSentenceRomaji = useMemo(
    () => buildSentenceRomaji(bridgeTokens),
    [bridgeTokens]
  );

  const guidedExpressionBricks = useMemo(
    () => buildGuidedExpressionBricks(challenge, profile, showKanji),
    [challenge, profile, showKanji]
  );

  const activityMeta = ACTIVITY_META[challenge.activityType];
  const displayTargetWord = showKanji
    ? challenge.targetVocabulary
    : challenge.reading;

  const resetInteractionState = () => {
    challengeStartedAtRef.current = Date.now();
    setSelectedOptionId(null);
    setSelectedTileIds([]);
    setExpressionInput('');
    setExpressionEval(null);
    setOutcomeState('idle');
    setShowHint(false);
    setActiveTokenTip(null);
    setAiStatusNote(null);
  };

  const persistOutcome = (
    nextOutcome: {
      isCorrect: boolean;
      revealedWithoutGuessing?: boolean;
      originalSentenceSubmitted?: string;
      originalFeedbackSummary?: string;
      naturalModel?: string;
      learnerResponseText?: string;
      aiErrorCategories?: MistakeCategory[];
      isPartialOutcome?: boolean;
    },
    uiOutcome: 'correct' | 'gentle_retry' | 'revealed'
  ) => {
    const { updatedKnowledge, xpEarned } = recordChallengeOutcome(
      profile,
      knowledge,
      challenge,
      {
        ...nextOutcome,
        usedHint: showHint,
      }
    );
    setKnowledge(updatedKnowledge);
    setOutcomeState(uiOutcome);
    saveSentenceKnowledge(userId, updatedKnowledge);

    // Emit unified LearningEvent into the single shared Learner Intelligence
    const activitySkillMap: Record<
      SentenceActivityType,
      {
        primary: LanguageSkillId;
        secondary: LanguageSkillId[];
        exerciseType: AdaptiveActivityType;
      }
    > = {
      contextual_discovery: {
        primary: 'contextual_understanding',
        secondary: ['vocabulary', 'reading'],
        exerciseType: 'contextual_vocabulary_usage',
      },
      visual_discovery: {
        primary: 'contextual_understanding',
        secondary: ['vocabulary'],
        exerciseType: 'contextual_vocabulary_usage',
      },
      usage_recognition: {
        primary: 'contextual_understanding',
        secondary: ['grammar', 'vocabulary'],
        exerciseType: 'contextual_vocabulary_usage',
      },
      sentence_construction: {
        primary: 'sentence_construction',
        secondary: ['grammar', 'vocabulary'],
        exerciseType: 'sentence_reconstruction',
      },
      contextual_recall: {
        primary: 'vocabulary',
        secondary: ['contextual_understanding'],
        exerciseType: 'delayed_reassessment',
      },
      independent_expression: {
        primary: 'independent_expression',
        secondary: ['sentence_construction', 'grammar'],
        exerciseType: 'independent_expression',
      },
    };
    const mapped = activitySkillMap[challenge.activityType];
    const sentenceIds = Array.from(
      new Set([
        challenge.targetWordId,
        ...extractKnowledgeIdsFromSentence(challenge.exampleSentenceJp).slice(0, 4),
      ])
    );

    onRecordLearningEvent?.({
      section: 'sentence_formation',
      knowledgeIds: sentenceIds,
      itemLabels: {
        [challenge.targetWordId]: {
          label: challenge.reading || challenge.targetVocabulary,
          romaji: challenge.romaji,
          meaning: challenge.meaning,
          kind: 'vocabulary',
        },
      },
      primarySkill: mapped.primary,
      secondarySkills: mapped.secondary,
      exerciseType: mapped.exerciseType,
      difficulty:
        challenge.difficulty === 'advanced'
          ? 'hard'
          : challenge.difficulty === 'developing'
          ? 'medium'
          : 'easy',
      learnerResponse:
        nextOutcome.learnerResponseText ||
        nextOutcome.originalSentenceSubmitted ||
        (nextOutcome.isCorrect ? challenge.targetVocabulary : ''),
      expectedResponse:
        challenge.activityType === 'sentence_construction' ||
        challenge.activityType === 'independent_expression'
          ? challenge.exampleSentenceJp
          : challenge.reading || challenge.targetVocabulary,
      outcome: nextOutcome.isCorrect
        ? 'correct'
        : nextOutcome.isPartialOutcome
        ? 'partial'
        : 'incorrect',
      mistakeCategories: nextOutcome.aiErrorCategories,
      hintUsed: showHint || Boolean(nextOutcome.revealedWithoutGuessing),
      isIndependent: !showHint && !nextOutcome.revealedWithoutGuessing,
      responseTimeMs: Math.max(0, Date.now() - challengeStartedAtRef.current),
      contextId: challenge.contextId || challenge.challengeId,
    });

    if (xpEarned > 0) {
      onEarnXp(xpEarned);
      setEarnedXpToast(`+${xpEarned} XP`);
      setTimeout(() => setEarnedXpToast(null), 1600);
    }
  };

  const handleTapBridgeToken = (token: BeginnerWordBridgeToken) => {
    if (token.isPunctuation) return;
    onListen(token.displayKana || token.text, false);
    if (token.particleTip) {
      setActiveTokenTip(token.particleTip);
    } else if (token.isTarget) {
      setActiveTokenTip(
        outcomeState === 'idle'
          ? `New word: "${token.displayKana}" (${token.romaji}) — look at the picture & familiar words around it!`
          : `"${token.displayKana}" (${token.romaji}) means "${token.english}".`
      );
    } else {
      setActiveTokenTip(
        `From ${token.sourceLabel}: "${token.displayKana}" (${token.romaji}) = "${token.english}".`
      );
    }
  };

  const handleSelectOption = (optionId: string) => {
    if (outcomeState !== 'idle' || !challenge.options) return;
    const picked = challenge.options.find((o) => o.id === optionId);
    if (!picked) return;
    setSelectedOptionId(optionId);
    if (picked.isCorrect) {
      onListen(challenge.audioText, false);
      persistOutcome({ isCorrect: true }, 'correct');
    } else {
      persistOutcome({ isCorrect: false }, 'gentle_retry');
    }
  };

  const handleRevealWithoutGuessing = () => {
    if (outcomeState !== 'idle') return;
    onListen(challenge.audioText, true);
    persistOutcome(
      { isCorrect: false, revealedWithoutGuessing: true },
      'revealed'
    );
  };

  const handleToggleTile = (tileId: string) => {
    if (outcomeState !== 'idle') return;
    if (selectedTileIds.includes(tileId)) {
      setSelectedTileIds((prev) => prev.filter((id) => id !== tileId));
    } else {
      const tile = challenge.constructionTiles?.find((t) => t.id === tileId);
      if (tile) onListen(tile.reading || tile.jp, false);
      setSelectedTileIds((prev) => [...prev, tileId]);
    }
  };

  const handleCheckConstruction = () => {
    if (
      outcomeState !== 'idle' ||
      !challenge.correctTileIds ||
      !challenge.constructionTiles
    ) {
      return;
    }
    const builtText = selectedTileIds
      .map((id) => challenge.constructionTiles?.find((t) => t.id === id)?.jp || '')
      .join('');
    const targetClean = challenge.exampleSentenceJp.replace(/[。！？!?]/g, '');
    const exactMatch =
      selectedTileIds.join('|') === challenge.correctTileIds.join('|') ||
      builtText === targetClean;

    if (exactMatch) {
      onListen(challenge.audioText, false);
      persistOutcome({ isCorrect: true }, 'correct');
    } else {
      persistOutcome({ isCorrect: false }, 'gentle_retry');
    }
  };

  const handleSubmitOriginalExpression = async () => {
    const trimmed = expressionInput.trim();
    if (!trimmed || isEvaluatingExpression || outcomeState !== 'idle') return;

    setIsEvaluatingExpression(true);
    const snapshot = deriveKnownKnowledgeSnapshot(profile, knowledge);
    const knownWords = Array.from(snapshot.knownWords);

    let evaluation: OriginalExpressionEvaluation;
    let aiErrorCategories: MistakeCategory[] = [];
    let isPartialOutcome = false;

    const sampleModelJp =
      challenge.expressionPrompt?.sampleNaturalSentence ||
      challenge.exampleSentenceJp;
    const sampleModelRomaji =
      challenge.expressionPrompt?.sampleRomaji || challenge.romaji;
    const sampleModelEn =
      challenge.expressionPrompt?.sampleTranslation || challenge.translation;

    const hasRecurringPattern = Boolean(
      learnerIntelligence &&
        Object.values(learnerIntelligence.mistakePatterns).some(
          (p) =>
            !p.reassessmentPassed &&
            (p.stage === 'hypothesis' || p.stage === 'supported_diagnosis') &&
            p.knowledgeIds.includes(challenge.targetWordId)
        )
    );

    try {
      const response = await fetch('/api/nami/evaluate-language', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getFirebaseAuthHeaders()) },
        body: JSON.stringify({
          learnerResponse: trimmed,
          expectedResponse: sampleModelJp,
          expectedMeaning: sampleModelEn,
          contextPrompt:
            challenge.expressionPrompt?.situation || challenge.contextDescription,
          knownWords,
          targetKnowledgeIds: [challenge.targetWordId],
          isRecurringError: hasRecurringPattern,
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          evaluation?: AiLanguageEvaluationResult;
        };
        if (data.evaluation) {
          const aiEval = data.evaluation;
          aiErrorCategories = aiEval.errorCategories || [];
          const accepted =
            aiEval.verdict === 'correct' ||
            aiEval.verdict === 'correct_alternative';
          isPartialOutcome =
            aiEval.verdict === 'partial' ||
            aiEval.verdict === 'unnatural_but_understandable';
          const detCheck = evaluateOriginalJapaneseSentenceDeterministic({
            learnerInput: trimmed,
            targetJapanese: challenge.targetVocabulary,
            targetReading: challenge.reading,
            targetRomaji: challenge.romaji,
            sampleNaturalSentence: sampleModelJp,
            sampleRomaji: sampleModelRomaji,
            sampleTranslation: sampleModelEn,
            knownWords,
          });
          evaluation = {
            isMeaningful: accepted || isPartialOutcome,
            usedTargetWord: accepted || detCheck.usedTargetWord,
            naturalnessScore: accepted
              ? Math.max(85, Math.round(aiEval.confidence * 100))
              : isPartialOutcome
              ? 68
              : 45,
            praiseNote:
              aiEval.verdict === 'correct_alternative'
                ? `Natural alternative accepted! ${aiEval.level1Correction}`
                : aiEval.level1Correction,
            gentleCoachingTip: `${aiEval.level2Explanation} ${
              !accepted ? aiEval.level3RetryPrompt : ''
            }`.trim(),
            naturalModelJp: aiEval.acceptedOrCorrectedJapanese || sampleModelJp,
            naturalModelRomaji:
              aiEval.acceptedOrCorrectedRomaji || sampleModelRomaji,
            naturalModelEn: sampleModelEn,
            source: aiEval.source === 'gemini' ? 'gemini' : 'deterministic',
          };
        } else {
          evaluation = evaluateOriginalJapaneseSentenceDeterministic({
            learnerInput: trimmed,
            targetJapanese: challenge.targetVocabulary,
            targetReading: challenge.reading,
            targetRomaji: challenge.romaji,
            sampleNaturalSentence: sampleModelJp,
            sampleRomaji: sampleModelRomaji,
            sampleTranslation: sampleModelEn,
            knownWords,
          });
        }
      } else {
        evaluation = evaluateOriginalJapaneseSentenceDeterministic({
          learnerInput: trimmed,
          targetJapanese: challenge.targetVocabulary,
          targetReading: challenge.reading,
          targetRomaji: challenge.romaji,
          sampleNaturalSentence: sampleModelJp,
          sampleRomaji: sampleModelRomaji,
          sampleTranslation: sampleModelEn,
          knownWords,
        });
      }
    } catch {
      evaluation = evaluateOriginalJapaneseSentenceDeterministic({
        learnerInput: trimmed,
        targetJapanese: challenge.targetVocabulary,
        targetReading: challenge.reading,
        targetRomaji: challenge.romaji,
        sampleNaturalSentence: sampleModelJp,
        sampleRomaji: sampleModelRomaji,
        sampleTranslation: sampleModelEn,
        knownWords,
      });
    } finally {
      setIsEvaluatingExpression(false);
    }

    setExpressionEval(evaluation);
    onListen(evaluation.naturalModelJp, false);
    persistOutcome(
      {
        isCorrect: evaluation.isMeaningful && evaluation.usedTargetWord,
        originalSentenceSubmitted: trimmed,
        originalFeedbackSummary: evaluation.praiseNote,
        naturalModel: evaluation.naturalModelJp,
        learnerResponseText: trimmed,
        aiErrorCategories,
        isPartialOutcome,
      },
      evaluation.isMeaningful && evaluation.usedTargetWord
        ? 'correct'
        : 'gentle_retry'
    );
  };

  const handleAdvanceChallenge = (
    nextFilter: SentenceActivityType | 'auto' = focusFilter
  ) => {
    const next = selectNextAdaptiveChallenge(profile, knowledge, {
      preferredActivity: nextFilter === 'auto' ? undefined : nextFilter,
      excludeChallengeId: challenge.challengeId,
    });
    setChallenge(next);
    resetInteractionState();
  };

  const handleSwitchFocus = (nextFilter: SentenceActivityType | 'auto') => {
    setFocusFilter(nextFilter);
    handleAdvanceChallenge(nextFilter);
  };

  const handleGenerateFreshAiChallenge = async () => {
    if (isGeneratingAi) return;
    setIsGeneratingAi(true);
    setAiStatusNote(null);

    const snapshot = deriveKnownKnowledgeSnapshot(profile, knowledge);
    const eligibleWords = DISCOVERY_VOCABULARY_CATALOG.filter(
      (entry) =>
        entry.requiredKnownWords.every((w) => snapshot.knownWords.has(w)) &&
        entry.requiredGrammarIds.every((g) => snapshot.knownGrammarIds.has(g))
    );
    const chosenEntry =
      eligibleWords.find((e) => e.wordId !== challenge.targetWordId) ||
      eligibleWords[0] ||
      DISCOVERY_VOCABULARY_CATALOG[0];

    try {
      const response = await fetch('/api/nami/sentence-formation/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getFirebaseAuthHeaders()) },
        body: JSON.stringify({
          knownWords: Array.from(snapshot.knownWords),
          knownGrammarIds: Array.from(snapshot.knownGrammarIds),
          familiarStructures: snapshot.familiarStructures,
          adaptiveLevel: snapshot.adaptiveLevel,
          activityType:
            focusFilter === 'usage_recognition' ||
            focusFilter === 'contextual_recall' ||
            focusFilter === 'visual_discovery'
              ? focusFilter
              : 'contextual_discovery',
          recentChallengeIds: [
            challenge.challengeId,
            ...(knowledge.recentChallengeIds || []),
          ],
          targetWord: {
            wordId: chosenEntry.wordId,
            japanese: chosenEntry.japanese,
            reading: chosenEntry.reading,
            romaji: chosenEntry.romaji,
            meaning: chosenEntry.meaning,
            partOfSpeech: chosenEntry.partOfSpeech,
            visualKind: chosenEntry.contexts[0]?.visualScene.kind,
          },
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          challenge?: StructuredContextualChallenge;
        };
        if (data.challenge) {
          setChallenge(data.challenge);
          resetInteractionState();
          setAiStatusNote('Created a fresh scene using words you already know.');
          return;
        }
      }

      const errPayload = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      setAiStatusNote(
        errPayload.error ||
          'Loaded your next guided beginner challenge.'
      );
      handleAdvanceChallenge(focusFilter);
    } catch {
      setAiStatusNote('Loaded your next guided beginner challenge.');
      handleAdvanceChallenge(focusFilter);
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const showRevealPanel = outcomeState !== 'idle';
  const showVisualSceneProminently =
    challenge.activityType === 'visual_discovery' ||
    challenge.activityType === 'contextual_discovery' ||
    challenge.activityType === 'contextual_recall';

  const isDiscoveryStep =
    challenge.activityType === 'contextual_discovery' ||
    challenge.activityType === 'visual_discovery';

  const nextActionLabel =
    focusFilter === 'auto' && isDiscoveryStep
      ? `Now Build a Sentence with ${displayTargetWord}`
      : 'Next Step';

  // Live preview of tiles built by the learner during Sentence Construction
  const liveBuiltRomaji = useMemo(() => {
    if (!challenge.constructionTiles || selectedTileIds.length === 0) return '';
    return selectedTileIds
      .map(
        (id) =>
          challenge.constructionTiles?.find((t) => t.id === id)?.romaji || ''
      )
      .filter(Boolean)
      .join(' ');
  }, [challenge.constructionTiles, selectedTileIds]);

  const liveBuiltEnglish = useMemo(() => {
    if (!challenge.constructionTiles || selectedTileIds.length === 0) return '';
    return selectedTileIds
      .map(
        (id) => challenge.constructionTiles?.find((t) => t.id === id)?.en || ''
      )
      .filter((en) => en && en !== '(object)' && en !== '(topic)')
      .join(' + ');
  }, [challenge.constructionTiles, selectedTileIds]);

  return (
    <div
      data-testid="sentence-formation-studio"
      className="space-y-3.5 pb-6 animate-app-tab"
    >
      {/* 0. SLOW-RUN STUDIO MODE SWITCHER: CORE REMIX (0 NEW WORDS) VS GENTLE +1 WORD */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Sentence studio mode"
          className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-200/80"
        >
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'core_remix'}
            data-testid="sf-mode-core-remix"
            onClick={() => {
              setStudioMode('core_remix');
              challengeStartedAtRef.current = Date.now();
            }}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all ${
              studioMode === 'core_remix'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Core Remix (0 New Words)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === 'discovery'}
            data-testid="sf-mode-discovery"
            onClick={() => {
              setStudioMode('discovery');
              challengeStartedAtRef.current = Date.now();
            }}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all ${
              studioMode === 'discovery'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Gentle +1 Word</span>
          </button>
        </div>

        {earnedXpToast && (
          <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-mono-tabular text-xs font-extrabold animate-pop-in">
            {earnedXpToast}
          </span>
        )}
      </div>

      {/* CORE REMIX ARENA (Short 3-5 chunk sentences strictly from learned units, 0 new words) */}
      {studioMode === 'core_remix' && currentCoreChallenge && (
        <section
          key={`core-remix-${coreIndex}-${activeCoreDirection}`}
          data-testid="sf-core-remix-arena"
          className="rounded-3xl bg-white border border-slate-200/80 shadow-[0_8px_28px_-12px_rgba(15,23,42,0.08)] p-5 sm:p-6 space-y-5 animate-pop-in"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <div className="text-xs font-extrabold text-indigo-600">
                {currentCoreChallenge.recombinationLabel}
              </div>
              <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                Short Sentence Practice · No Surprise Vocabulary
              </h2>
            </div>

            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              {(
                [
                  { id: 'mixed', label: 'Mix' },
                  { id: 'en_to_jp', label: 'EN → JP' },
                  { id: 'jp_to_en', label: 'JP → EN' },
                ] as const
              ).map((dir) => (
                <button
                  key={dir.id}
                  type="button"
                  onClick={() => {
                    setCoreDirectionMode(dir.id);
                    setCoreSelectedTileIds([]);
                    setCoreStatus('idle');
                  }}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-extrabold whitespace-nowrap cursor-pointer ${
                    coreDirectionMode === dir.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {dir.label}
                </button>
              ))}
            </div>
          </div>

          {activeCoreDirection === 'en_to_jp' ? (
            <div className="rounded-3xl bg-indigo-50/75 border-2 border-indigo-200/80 p-5 space-y-1">
              <div className="text-xs font-mono-tabular uppercase tracking-wider font-extrabold text-indigo-600">
                Build in Japanese ({currentCoreChallenge.correctBlockIds.length}{' '}
                short chunks)
              </div>
              <div className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                “{currentCoreChallenge.englishPrompt}”
              </div>
            </div>
          ) : (
            <div className="rounded-3xl bg-indigo-50/75 border-2 border-indigo-200/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-mono-tabular uppercase tracking-wider font-extrabold text-indigo-600">
                  Read &amp; translate to English
                </div>
                <div className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                  {currentCoreChallenge.targetJapanese}
                </div>
                <div className="text-sm font-mono-tabular font-bold text-indigo-700">
                  {currentCoreChallenge.targetRomaji}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onListen(currentCoreChallenge.targetJapanese, false)
                  }
                  className="btn-3d min-h-[40px] px-3.5 py-1.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Listen</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onListen(currentCoreChallenge.targetJapanese, true)
                  }
                  aria-label="Listen slow"
                  className="btn-3d min-h-[40px] px-3 py-1.5 rounded-2xl bg-white hover:bg-amber-50 border-2 border-indigo-200 border-b-3 text-amber-600 inline-flex items-center justify-center cursor-pointer"
                >
                  <Turtle className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Answer Tray */}
          <div className="min-h-[68px] p-3.5 rounded-2xl bg-slate-50 border-2 border-dashed border-slate-300 flex flex-wrap items-center gap-2">
            {coreSelectedTileIds.length === 0 ? (
              <span className="text-xs text-slate-400 font-medium">
                {activeCoreDirection === 'en_to_jp'
                  ? 'Tap the Japanese tiles below in order...'
                  : 'Tap the English words below in order...'}
              </span>
            ) : activeCoreDirection === 'en_to_jp' ? (
              coreSelectedTileIds.map((id) => {
                const tile = currentCoreChallenge.blocks.find(
                  (t) => t.id === id
                );
                if (!tile) return null;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => handleToggleCoreTile(tile.id)}
                    className="animate-pop-spring tactile-press min-h-[46px] px-4 py-2 rounded-xl bg-indigo-600 border-b-4 border-indigo-800 text-white font-bold text-sm flex flex-col items-center cursor-pointer"
                  >
                    <span>{tile.jp}</span>
                    <span className="text-[10px] font-mono-tabular text-indigo-200">
                      {tile.romaji}
                    </span>
                  </button>
                );
              })
            ) : (
              coreSelectedTileIds.map((id) => {
                const tile = currentCoreChallenge.englishTiles.find(
                  (t) => t.id === id
                );
                if (!tile) return null;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => handleToggleCoreTile(tile.id)}
                    className="animate-pop-spring tactile-press min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 border-b-4 border-indigo-800 text-white font-extrabold text-sm cursor-pointer"
                  >
                    {tile.text}
                  </button>
                );
              })
            )}
          </div>

          {/* Tile Bank */}
          <div className="flex flex-wrap gap-2">
            {activeCoreDirection === 'en_to_jp'
              ? coreScrambledJapaneseTiles.map((tile) => {
                  const isUsed = coreSelectedTileIds.includes(tile.id);
                  const isParticle =
                    tile.role === 'particle' || tile.role === 'connector';
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={isUsed || coreStatus !== 'idle'}
                      onClick={() => handleToggleCoreTile(tile.id)}
                      className={`tactile-press min-h-[50px] px-4 py-2 rounded-2xl border-2 border-b-4 font-bold text-sm flex flex-col items-center ${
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
                          isUsed ? 'text-transparent' : 'text-indigo-700'
                        }`}
                      >
                        {tile.romaji}
                      </span>
                    </button>
                  );
                })
              : coreScrambledEnglishTiles.map((tile) => {
                  const isUsed = coreSelectedTileIds.includes(tile.id);
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={isUsed || coreStatus !== 'idle'}
                      onClick={() => handleToggleCoreTile(tile.id)}
                      className={`tactile-press min-h-[46px] px-4 py-2 rounded-2xl border-2 border-b-4 font-extrabold text-sm ${
                        isUsed
                          ? 'border-slate-200 bg-slate-100 text-transparent select-none cursor-default'
                          : 'border-slate-200 bg-white hover:border-indigo-400 text-slate-900 cursor-pointer'
                      }`}
                    >
                      {tile.text}
                    </button>
                  );
                })}
          </div>

          {coreEvaluation && (
            <InteractiveSentenceFeedback
              evaluation={coreEvaluation}
              targetJapanese={currentCoreChallenge.targetJapanese}
              targetRomaji={currentCoreChallenge.targetRomaji}
              englishPrompt={currentCoreChallenge.englishPrompt}
              onListen={onListen}
              onRetry={() => {
                setCoreStatus('idle');
                setCoreSelectedTileIds([]);
                setCoreShuffleNonce((n) => n + 1);
              }}
              showGrammarCard={true}
            />
          )}

          <div className="pt-1 flex items-center justify-between gap-3">
            {coreStatus === 'idle' ? (
              <>
                {coreSelectedTileIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setCoreSelectedTileIds([])}
                    className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Clear
                  </button>
                ) : (
                  <span className="text-xs text-slate-400 font-semibold">
                    {(coreIndex % coreRemixDeck.length) + 1} of{' '}
                    {coreRemixDeck.length} core remixes
                  </span>
                )}
                <button
                  type="button"
                  data-testid="sf-core-check-btn"
                  disabled={coreSelectedTileIds.length === 0}
                  onClick={handleCheckCoreRemix}
                  className="tactile-press min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-xs sm:text-sm cursor-pointer whitespace-nowrap"
                >
                  Check Sentence
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setCoreStatus('idle');
                    setCoreSelectedTileIds([]);
                    setCoreShuffleNonce((n) => n + 1);
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Try Again</span>
                </button>
                <button
                  type="button"
                  data-testid="sf-core-next-btn"
                  onClick={handleNextCoreRemix}
                  className="tactile-press min-h-[42px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <span>Next Core Remix</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* 1. GENTLE +1 WORD DISCOVERY STUDIO */}
      {studioMode === 'discovery' && (
      <>
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Clean Single-Row Segmented Practice Mode Switcher (never wraps into 2 rows on mobile) */}
          <div
            role="tablist"
            aria-label="Practice mode"
            className="flex w-full sm:w-auto items-center gap-1 p-1 rounded-2xl bg-slate-200/75 overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'auto', label: 'Guided Flow' },
                { id: 'contextual_discovery', label: '1 New Word' },
                { id: 'sentence_construction', label: 'Build Sentence' },
                { id: 'independent_expression', label: 'Make Your Own' },
              ] as Array<{ id: SentenceActivityType | 'auto'; label: string }>
            ).map((item) => {
              const active = focusFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`activity-filter-${item.id}`}
                  onClick={() => handleSwitchFocus(item.id)}
                  className={`min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Quiet Right Utility Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {earnedXpToast && (
              <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-mono-tabular text-xs font-extrabold animate-pop-in">
                {earnedXpToast}
              </span>
            )}

            <button
              type="button"
              data-testid="toggle-furigana-btn"
              onClick={() => setShowKanji((prev) => !prev)}
              className={`min-h-[36px] px-3 py-1 rounded-xl border text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                !showKanji
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-white border-slate-200 text-indigo-700 hover:bg-slate-50'
              }`}
            >
              {showKanji ? 'Kanji + Romaji' : 'Hiragana + Romaji'}
            </button>

            <button
              type="button"
              data-testid="toggle-knowledge-map-btn"
              onClick={() => setShowKnowledgeDrawer((prev) => !prev)}
              className={`min-h-[36px] px-3 py-1 rounded-xl border text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                showKnowledgeDrawer
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>My Words ({progressSummary.wordsDiscovered})</span>
            </button>

            <button
              type="button"
              data-testid="generate-ai-challenge-btn"
              disabled={isGeneratingAi}
              onClick={handleGenerateFreshAiChallenge}
              className="min-h-[36px] px-3 py-1 rounded-xl bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-indigo-700 text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 transition-colors"
            >
              {isGeneratingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wand2 className="w-3.5 h-3.5" />
              )}
              <span>AI Scene</span>
            </button>
          </div>
        </div>

        {/* Quiet Single-Line Lesson Bridge Bar (Unboxed, Tap to Hear) */}
        <div
          data-testid="connected-lesson-words-strip"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
        >
          <span className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
            <Link2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>From lessons:</span>
          </span>
          {connectedLessonWords.slice(0, 6).map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => onListen(w.japanese, false)}
              className="px-2 py-0.5 rounded-lg bg-white hover:bg-emerald-50/70 border border-slate-200/80 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Volume2 className="w-3 h-3 text-emerald-600 shrink-0" />
              <span className="font-bold">{w.japanese}</span>
              <span className="text-slate-400">{w.romaji.toLowerCase()}</span>
              <span className="text-emerald-700 font-bold">
                = {w.english.toLowerCase()}
              </span>
            </button>
          ))}
        </div>

        {aiStatusNote && (
          <div className="rounded-xl bg-indigo-50 border border-indigo-200/80 px-3.5 py-2 text-xs font-semibold text-indigo-800 flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>{aiStatusNote}</span>
          </div>
        )}
      </div>

      {/* Expandable Knowledge Progress Drawer */}
      {showKnowledgeDrawer && (
        <KnowledgeProgressDrawer
          summary={progressSummary}
          knowledge={knowledge}
          onClose={() => setShowKnowledgeDrawer(false)}
        />
      )}

      {/* 2. CALM, SINGLE-ELEVATION MAIN STUDIO CANVAS */}
      <section
        key={challenge.challengeId}
        data-testid="active-sentence-challenge"
        className="rounded-3xl bg-white border border-slate-200/80 shadow-[0_8px_28px_-12px_rgba(15,23,42,0.08)] overflow-hidden animate-pop-in"
      >
        {/* Clean Editorial Card Header (Zero Loud Gradients) */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className={`text-xs font-bold ${activityMeta.accentText}`}>
              {activityMeta.stepTag}
            </div>
            <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
              {activityMeta.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onListen(challenge.audioText, false)}
              className="btn-3d min-h-[38px] px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 border-b-3 border-indigo-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Hear Sentence</span>
            </button>
            <button
              type="button"
              onClick={() => onListen(challenge.audioText, true)}
              className="tactile-press min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Turtle className="w-3.5 h-3.5 text-amber-600" />
              <span>Slow</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {/* ============================================================= */}
          {/* DISCOVERY / VISUAL / USAGE / RECALL — BALANCED 2-COL DESKTOP  */}
          {/* ============================================================= */}
          {challenge.activityType !== 'sentence_construction' &&
            challenge.activityType !== 'independent_expression' && (
              <div
                className={
                  showVisualSceneProminently
                    ? 'grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-5 lg:gap-6 items-start'
                    : 'space-y-4'
                }
              >
                {/* Left Column: Situation Context + Visual Clue Figure */}
                <div className="space-y-3">
                  {showVisualSceneProminently && (
                    <VisualSceneIllustration
                      scene={challenge.visualScene}
                      displayCaptionJp={formatTextForBeginnerMode(
                        challenge.visualScene.captionJp,
                        showKanji
                      )}
                      layout="card"
                      highlightContrast={
                        challenge.activityType === 'visual_discovery'
                      }
                    />
                  )}
                  <p className="text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
                    {challenge.contextDescription}
                  </p>
                </div>

                {/* Right Column: Hero Word Bridge + Question + 2x2 Options */}
                <div className="space-y-4 min-w-0">
                  <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-3.5 sm:p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                      <span className="font-semibold text-slate-500">
                        Tap any word to hear it · Green = from your lessons
                      </span>
                      <span className="font-mono-tabular text-indigo-700 font-bold">
                        {fullSentenceRomaji}
                      </span>
                    </div>

                    {/* Interactive Word Cards Connecting the Dots */}
                    <div
                      data-testid="challenge-sentence-jp"
                      className="flex flex-wrap items-stretch justify-center gap-1.5 sm:gap-2"
                    >
                      {bridgeTokens
                        .filter((t) => !t.isPunctuation)
                        .map((token, idx, visibleTokens) => {
                          const shownJp = showKanji
                            ? token.displayKanji
                            : token.displayKana;
                          const showKanjiFurigana =
                            showKanji && token.displayKanji !== token.displayKana;

                          const cardTone = token.isTarget
                            ? showRevealPanel
                              ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-100'
                              : 'bg-amber-50 border-amber-400 ring-2 ring-amber-100'
                            : token.isParticle
                              ? 'bg-indigo-50/70 border-indigo-200'
                              : 'bg-white border-emerald-200 hover:border-emerald-400';

                          return (
                            <React.Fragment key={`${token.text}-${idx}`}>
                              <button
                                type="button"
                                data-testid={`word-bridge-card-${idx}`}
                                onClick={() => handleTapBridgeToken(token)}
                                className={`btn-3d min-w-[74px] sm:min-w-[86px] px-2.5 sm:px-3 py-2 rounded-2xl border-2 border-b-4 text-center flex flex-col items-center justify-between gap-1 cursor-pointer transition-all ${cardTone}`}
                              >
                                <span
                                  className={`text-[10px] font-bold inline-flex items-center gap-0.5 whitespace-nowrap ${
                                    token.isTarget
                                      ? showRevealPanel
                                        ? 'text-emerald-800'
                                        : 'text-amber-800'
                                      : token.isParticle
                                        ? 'text-indigo-700'
                                        : 'text-emerald-700'
                                  }`}
                                >
                                  {!token.isTarget && !token.isParticle && (
                                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                                  )}
                                  <span>{token.sourceLabel}</span>
                                </span>

                                <div className="font-display text-lg sm:text-xl font-extrabold text-slate-900 leading-tight whitespace-nowrap">
                                  {showKanjiFurigana ? (
                                    <ruby>
                                      {token.displayKanji}
                                      <rt className="text-[10px] font-bold text-slate-500">
                                        {token.displayKana}
                                      </rt>
                                    </ruby>
                                  ) : (
                                    shownJp
                                  )}
                                </div>

                                <div className="text-[11px] font-bold text-indigo-700 whitespace-nowrap">
                                  {token.romaji}
                                </div>

                                <div
                                  className={`text-[11px] font-extrabold px-2 py-0.5 rounded-lg w-full whitespace-nowrap ${
                                    token.isTarget
                                      ? showRevealPanel
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-amber-500 text-white'
                                      : token.isParticle
                                        ? 'text-indigo-700 bg-white/90'
                                        : 'text-slate-700 bg-slate-100/90'
                                  }`}
                                >
                                  {token.isTarget && !showRevealPanel
                                    ? '? ? ?'
                                    : token.english}
                                </div>
                              </button>

                              {idx < visibleTokens.length - 1 && (
                                <span
                                  aria-hidden="true"
                                  className="hidden sm:inline-flex self-center text-slate-300 font-bold text-sm select-none"
                                >
                                  +
                                </span>
                              )}
                            </React.Fragment>
                          );
                        })}
                    </div>

                    {activeTokenTip && (
                      <div className="rounded-xl bg-white border border-indigo-200/80 px-3 py-2 text-xs font-semibold text-indigo-900 flex items-center gap-2 animate-pop-in">
                        <Volume2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span>{activeTokenTip}</span>
                      </div>
                    )}
                  </div>

                  {/* Question + Gentle Hint & Non-Compulsory Reveal */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 break-keep">
                      {annotateInlineJapaneseWithRomaji(
                        formatTextForBeginnerMode(
                          challenge.discoveryQuestion,
                          showKanji
                        )
                      )}
                    </h3>

                    {outcomeState === 'idle' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          data-testid="challenge-hint-btn"
                          onClick={() => setShowHint((prev) => !prev)}
                          className="min-h-[36px] px-3 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/90 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
                          <span>{showHint ? 'Hide Clue' : 'Clue'}</span>
                        </button>

                        <button
                          type="button"
                          data-testid="challenge-reveal-btn"
                          onClick={handleRevealWithoutGuessing}
                          className="min-h-[36px] px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Show Me</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {showHint && outcomeState === 'idle' && (
                    <div
                      data-testid="challenge-hint-box"
                      className="rounded-2xl bg-amber-50/90 border border-amber-200 px-4 py-2.5 text-xs sm:text-sm font-medium text-amber-950 flex items-start gap-2 animate-pop-in"
                    >
                      <HelpCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        {annotateInlineJapaneseWithRomaji(
                          formatTextForBeginnerMode(
                            challenge.optionalHint,
                            showKanji
                          )
                        )}
                      </span>
                    </div>
                  )}

                  {/* Tactile Answer Cards (Always Show Romaji for Japanese Options) */}
                  {challenge.options && challenge.options.length > 0 && (
                    <div
                      className={`grid gap-2.5 ${
                        challenge.options.length === 3
                          ? 'grid-cols-1'
                          : 'grid-cols-1 sm:grid-cols-2'
                      }`}
                    >
                      {challenge.options.map((opt) => {
                        const isSelected = selectedOptionId === opt.id;
                        const revealCorrect = showRevealPanel && opt.isCorrect;
                        const revealWrongPick =
                          showRevealPanel && isSelected && !opt.isCorrect;
                        const formattedLabel = formatTextForBeginnerMode(
                          opt.label,
                          showKanji
                        );
                        const optionRomaji = containsJapanese(formattedLabel)
                          ? japaneseToRomaji(formattedLabel)
                          : '';

                        let cardStyle =
                          'bg-white border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/35 text-slate-900';
                        if (revealCorrect) {
                          cardStyle =
                            'bg-emerald-50 border-emerald-500 text-emerald-950 ring-2 ring-emerald-100';
                        } else if (revealWrongPick) {
                          cardStyle =
                            'bg-amber-50 border-amber-400 text-amber-950';
                        } else if (showRevealPanel) {
                          cardStyle =
                            'bg-slate-50 border-slate-200/70 text-slate-400';
                        }

                        return (
                          <div
                            key={opt.id}
                            className={`btn-3d min-h-[58px] rounded-2xl border-2 border-b-4 transition-all flex items-center justify-between gap-1 ${cardStyle}`}
                          >
                            <button
                              type="button"
                              data-testid={`discovery-option-${opt.id}`}
                              data-correct={opt.isCorrect ? 'true' : 'false'}
                              disabled={showRevealPanel}
                              onClick={() => handleSelectOption(opt.id)}
                              className="flex-1 min-w-0 text-left px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default focus:outline-none"
                            >
                              <div className="space-y-0.5 min-w-0">
                                <div className="font-display text-sm sm:text-base font-extrabold leading-snug">
                                  {formattedLabel}
                                </div>
                                {optionRomaji && (
                                  <div
                                    data-testid={`discovery-option-romaji-${opt.id}`}
                                    className="text-xs font-mono-tabular font-bold text-indigo-700"
                                  >
                                    {optionRomaji}
                                  </div>
                                )}
                                {opt.detail && (
                                  <div className="text-xs font-medium opacity-75">
                                    {annotateInlineJapaneseWithRomaji(
                                      formatTextForBeginnerMode(
                                        opt.detail,
                                        showKanji
                                      )
                                    )}
                                  </div>
                                )}
                              </div>
                              {revealCorrect && (
                                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                              )}
                            </button>

                            {optionRomaji && (
                              <button
                                type="button"
                                data-testid={`discovery-option-listen-${opt.id}`}
                                aria-label={`Listen to ${formattedLabel}`}
                                title="Listen without selecting"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onListen(formattedLabel, false);
                                }}
                                className="shrink-0 mr-3 p-1 rounded-md text-indigo-500 hover:text-indigo-700 hover:bg-indigo-50 active:scale-95 transition-colors cursor-pointer"
                              >
                                <Volume2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

          {/* Prompt + Hint Header strictly for Build Sentence / Make Your Own */}
          {(challenge.activityType === 'sentence_construction' ||
            challenge.activityType === 'independent_expression') && (
            <div className="space-y-2.5">
              <p className="text-xs sm:text-sm font-medium text-slate-600">
                {challenge.contextDescription}
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900 break-keep">
                  {annotateInlineJapaneseWithRomaji(
                    formatTextForBeginnerMode(
                      challenge.discoveryQuestion,
                      showKanji
                    )
                  )}
                </h3>

                {outcomeState === 'idle' && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid="challenge-hint-btn"
                      onClick={() => setShowHint((prev) => !prev)}
                      className="min-h-[36px] px-3 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/90 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
                      <span>{showHint ? 'Hide Clue' : 'Clue'}</span>
                    </button>

                    {challenge.activityType !== 'independent_expression' && (
                      <button
                        type="button"
                        data-testid="challenge-reveal-btn"
                        onClick={handleRevealWithoutGuessing}
                        className="min-h-[36px] px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Show Me</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {showHint && outcomeState === 'idle' && (
                <div
                  data-testid="challenge-hint-box"
                  className="rounded-2xl bg-amber-50/90 border border-amber-200 px-4 py-2.5 text-xs sm:text-sm font-medium text-amber-950 flex items-start gap-2 animate-pop-in"
                >
                  <HelpCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    {annotateInlineJapaneseWithRomaji(
                      formatTextForBeginnerMode(
                        challenge.optionalHint,
                        showKanji
                      )
                    )}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* ============================================================= */}
          {/* INTERACTION D: BEGINNER SENTENCE CONSTRUCTION (KANA + ROMAJI) */}
          {/* ============================================================= */}
          {challenge.activityType === 'sentence_construction' &&
            challenge.constructionTiles && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-emerald-50/80 border-2 border-emerald-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                      Build This Meaning in Japanese
                    </div>
                    <div className="font-display text-lg sm:text-xl font-extrabold text-slate-900">
                      “{challenge.translation}”
                    </div>
                  </div>
                  <div className="text-xs font-extrabold text-amber-950 bg-amber-100 border border-amber-300 px-3 py-1.5 rounded-xl">
                    New word: {displayTargetWord} ({challenge.romaji}) ={' '}
                    {challenge.meaning.split('(')[0].trim()}
                  </div>
                </div>

                {/* Constructed Sentence Tray with Live Romaji & English Preview */}
                <div
                  data-testid="construction-tray"
                  className="min-h-[82px] rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center gap-2 min-h-[42px]">
                    {selectedTileIds.length === 0 ? (
                      <span className="text-xs sm:text-sm font-semibold text-slate-400">
                        Tap the blocks below in order — each tap speaks aloud!
                      </span>
                    ) : (
                      selectedTileIds.map((id) => {
                        const tile = challenge.constructionTiles?.find(
                          (t) => t.id === id
                        );
                        if (!tile) return null;
                        const labelJp = showKanji
                          ? tile.jp
                          : tile.reading || tile.jp;
                        return (
                          <button
                            key={`tray-${id}`}
                            type="button"
                            disabled={showRevealPanel}
                            onClick={() => handleToggleTile(id)}
                            className={`px-3.5 py-2 rounded-xl border-2 text-left transition-all cursor-pointer ${
                              tile.isTarget
                                ? 'bg-amber-100 border-amber-400 text-amber-950'
                                : 'bg-white border-indigo-300 text-slate-900 shadow-xs'
                            }`}
                          >
                            <div className="font-display text-base font-extrabold leading-none">
                              {labelJp}
                            </div>
                            <div className="text-[11px] font-bold text-indigo-700 mt-0.5">
                              {tile.romaji}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {selectedTileIds.length > 0 && (
                    <div className="pt-1.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-indigo-700">
                        Sound: {liveBuiltRomaji}
                      </span>
                      <span className="font-semibold text-slate-600">
                        Meaning: {liveBuiltEnglish}
                      </span>
                    </div>
                  )}
                </div>

                {/* Beginner Word Bank: Pure Kana + Romaji + English on EVERY Block */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {challenge.constructionTiles.map((tile) => {
                    const used = selectedTileIds.includes(tile.id);
                    const labelJp = showKanji
                      ? tile.jp
                      : tile.reading || tile.jp;
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        data-testid={`construction-tile-${tile.id}`}
                        disabled={used || showRevealPanel}
                        onClick={() => handleToggleTile(tile.id)}
                        className={`btn-3d min-h-[72px] px-3.5 py-2.5 rounded-2xl border-2 border-b-4 text-center flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                          used
                            ? 'opacity-30 bg-slate-100 border-slate-200 cursor-default'
                            : tile.isTarget
                              ? 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-950'
                              : tile.isParticle
                                ? 'bg-indigo-50/70 hover:bg-indigo-100 border-indigo-200 text-indigo-950'
                                : 'bg-white hover:bg-emerald-50 border-slate-200 hover:border-emerald-300 text-slate-900'
                        }`}
                      >
                        <div className="font-display text-lg font-extrabold leading-tight">
                          {labelJp}
                        </div>
                        <div className="text-xs font-extrabold text-indigo-700">
                          {tile.romaji}
                        </div>
                        <div className="text-[11px] font-bold text-slate-500">
                          {tile.en === '(object)'
                            ? 'links item'
                            : tile.en === '(topic)'
                              ? 'topic'
                              : tile.en}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {outcomeState === 'idle' && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      data-testid="check-construction-btn"
                      disabled={selectedTileIds.length === 0}
                      onClick={handleCheckConstruction}
                      className="btn-3d min-h-[48px] px-6 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-sm cursor-pointer disabled:opacity-40"
                    >
                      Check My Sentence
                    </button>
                    {selectedTileIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedTileIds([])}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Start Over</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

          {/* ============================================================= */}
          {/* INTERACTION F: ZERO-KEYBOARD 3-STEP SENTENCE CREATOR          */}
          {/* ============================================================= */}
          {challenge.activityType === 'independent_expression' &&
            challenge.expressionPrompt && (
              <div className="space-y-4">
                <VisualSceneIllustration
                  scene={challenge.visualScene}
                  displayCaptionJp={formatTextForBeginnerMode(
                    challenge.visualScene.captionJp,
                    showKanji
                  )}
                  compact
                />

                {/* 3-Step Visual Tap Builder (Zero Japanese Keyboard Needed!) */}
                <div className="rounded-2xl bg-rose-50/60 border border-rose-200 p-4 space-y-3">
                  <div className="text-xs font-extrabold text-rose-900">
                    Tap 1 block from each row to create your own real sentence (or type in Romaji below):
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800">
                        1. New Word
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {guidedExpressionBricks.newWordBricks.map((b) => (
                          <button
                            key={b.jp}
                            type="button"
                            disabled={showRevealPanel}
                            onClick={() => {
                              onListen(b.kana, false);
                              setExpressionInput((prev) => `${prev}${b.jp}`);
                            }}
                            className="btn-3d min-h-[46px] px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 border-2 border-amber-300 text-left cursor-pointer disabled:opacity-50"
                          >
                            <div className="font-display text-sm font-extrabold text-amber-950">
                              {b.jp}
                            </div>
                            <div className="text-[11px] font-bold text-amber-900">
                              {b.romaji} · {b.en}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                        2. Lesson Word
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {guidedExpressionBricks.lessonWordBricks.map((b) => (
                          <button
                            key={b.jp}
                            type="button"
                            disabled={showRevealPanel}
                            onClick={() => {
                              onListen(b.kana, false);
                              setExpressionInput((prev) => `${prev}${b.jp}`);
                            }}
                            className="btn-3d min-h-[46px] px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 border-2 border-emerald-200 text-left cursor-pointer disabled:opacity-50"
                          >
                            <div className="font-display text-sm font-extrabold text-slate-900">
                              {b.jp}
                            </div>
                            <div className="text-[11px] font-bold text-emerald-800">
                              {b.romaji} · {b.en}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-800">
                        3. Polite Ending
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {guidedExpressionBricks.endingBricks.map((b) => (
                          <button
                            key={b.jp}
                            type="button"
                            disabled={showRevealPanel}
                            onClick={() => {
                              onListen(b.kana, false);
                              setExpressionInput((prev) => `${prev}${b.jp}`);
                            }}
                            className="btn-3d min-h-[46px] px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border-2 border-indigo-200 text-left cursor-pointer disabled:opacity-50"
                          >
                            <div className="font-display text-sm font-extrabold text-indigo-950">
                              {b.jp}
                            </div>
                            <div className="text-[11px] font-bold text-indigo-800">
                              {b.romaji} · {b.en}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    data-testid="independent-expression-input"
                    value={expressionInput}
                    disabled={showRevealPanel}
                    onChange={(e) => setExpressionInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleSubmitOriginalExpression();
                      }
                    }}
                    placeholder={`Tap blocks above or type "${challenge.romaji} mizu o kudasai"`}
                    className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl border-2 border-slate-300 focus:border-rose-500 focus:outline-none text-sm sm:text-base font-bold text-slate-900 bg-white"
                  />

                  <div className="flex items-center gap-2">
                    {expressionInput && !showRevealPanel && (
                      <button
                        type="button"
                        onClick={() => setExpressionInput('')}
                        aria-label="Clear sentence"
                        className="min-h-[48px] px-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={showRevealPanel}
                      onClick={() =>
                        onToggleRecording(
                          challenge.expressionPrompt?.sampleNaturalSentence ||
                            challenge.exampleSentenceJp,
                          'Great speaking! Let’s check your original sentence.'
                        )
                      }
                      aria-label={isRecording ? 'Stop speaking' : 'Speak sentence'}
                      className={`min-h-[48px] px-4 rounded-2xl border-2 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                        isRecording
                          ? 'bg-red-500 border-red-600 text-white animate-pulse'
                          : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                      }`}
                    >
                      {isRecording ? (
                        <Square className="w-4 h-4" />
                      ) : (
                        <Mic className="w-4 h-4" />
                      )}
                      <span>{isRecording ? 'Stop' : 'Speak'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="submit-expression-btn"
                      disabled={
                        !expressionInput.trim() ||
                        isEvaluatingExpression ||
                        showRevealPanel
                      }
                      onClick={handleSubmitOriginalExpression}
                      className="btn-3d min-h-[48px] px-5 rounded-2xl bg-rose-600 hover:bg-rose-500 border-b-4 border-rose-800 text-white font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-40"
                    >
                      {isEvaluatingExpression ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>Check</span>
                    </button>
                  </div>
                </div>

                {containsJapanese(expressionInput) && (
                  <div className="text-xs font-mono-tabular font-bold text-indigo-700 px-1">
                    Reading: {japaneseToRomaji(expressionInput)}
                  </div>
                )}

                {expressionEval && (
                  <div
                    data-testid="expression-evaluation-card"
                    className="rounded-2xl bg-emerald-50 border-2 border-emerald-200 p-4 space-y-2 animate-pop-in"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm sm:text-base font-extrabold text-emerald-950">
                        {formatTextForBeginnerMode(
                          expressionEval.praiseNote,
                          showKanji
                        )}
                      </span>
                      <span className="font-mono-tabular text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-200/80 text-emerald-950 shrink-0">
                        {expressionEval.naturalnessScore}% natural
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm font-semibold text-emerald-900">
                      {formatTextForBeginnerMode(
                        expressionEval.gentleCoachingTip,
                        showKanji
                      )}
                    </p>
                    <div className="pt-2 border-t border-emerald-200/80 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-700">
                          Natural Example
                        </div>
                        <div className="font-display text-base font-extrabold text-slate-900">
                          {formatTextForBeginnerMode(
                            expressionEval.naturalModelJp,
                            showKanji
                          )}
                        </div>
                        <div className="text-xs text-slate-600">
                          {expressionEval.naturalModelRomaji} —{' '}
                          {expressionEval.naturalModelEn}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onListen(expressionEval.naturalModelJp, false)}
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-white border border-emerald-300 text-emerald-700 flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

          {/* ============================================================= */}
          {/* CRYSTAL-CLEAR BEGINNER REVEAL + CONNECTED 2ND EXAMPLE         */}
          {/* ============================================================= */}
          {showRevealPanel && (
            <div
              data-testid="challenge-reveal-panel"
              className={`rounded-2xl border-2 p-4 sm:p-5 space-y-4 animate-pop-in ${
                outcomeState === 'correct'
                  ? 'bg-emerald-50/80 border-emerald-300'
                  : 'bg-indigo-50/75 border-indigo-200'
              }`}
            >
              <div className="flex items-start gap-3">
                <NamiMascot
                  mood={outcomeState === 'correct' ? 'celebrate' : 'happy'}
                  size="sm"
                />
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                    {outcomeState === 'correct'
                      ? 'You connected the dots!'
                      : outcomeState === 'revealed'
                        ? 'Here is how it connects — zero penalty'
                        : 'Nice try — now look how easy this is'}
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                      {displayTargetWord}
                    </span>
                    <span className="text-sm font-extrabold text-indigo-700">
                      ({challenge.romaji})
                    </span>
                    <span className="text-sm sm:text-base font-extrabold text-emerald-800">
                      = {challenge.meaning}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-slate-700 leading-relaxed">
                    {annotateInlineJapaneseWithRomaji(
                      formatTextForBeginnerMode(
                        challenge.explanation,
                        showKanji
                      )
                    )}
                  </p>
                </div>
              </div>

              {/* Full Sentence Equation Recap */}
              <div className="rounded-xl bg-white/90 border border-emerald-200 px-3.5 py-2.5 space-y-0.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                  Full Sentence Connected
                </div>
                <div className="font-display text-base font-extrabold text-slate-900">
                  {formatTextForBeginnerMode(
                    challenge.exampleSentenceJp,
                    showKanji
                  )}{' '}
                  <span className="text-sm font-bold text-indigo-700">
                    ({fullSentenceRomaji})
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-600">
                  = “{challenge.translation}”
                </div>
              </div>

              {/* Natural Usage Note */}
              <div className="rounded-xl bg-white/85 border border-slate-200 px-3.5 py-2.5 text-xs sm:text-sm text-slate-700">
                <span className="font-extrabold text-indigo-700">
                  How to use it:{' '}
                </span>
                {annotateInlineJapaneseWithRomaji(
                  formatTextForBeginnerMode(
                    challenge.naturalUsageNote,
                    showKanji
                  )
                )}
              </div>

              {/* Second Familiar Example (Swapping in another lesson word!) */}
              <div className="rounded-xl bg-white border border-slate-200 p-3.5 flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Swap in Another Word From Your Lessons
                  </div>
                  <div className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                    {formatTextForBeginnerMode(
                      challenge.additionalExample.japanese,
                      showKanji
                    )}
                  </div>
                  <div className="text-xs font-bold text-indigo-700">
                    {challenge.additionalExample.romaji}
                  </div>
                  <div className="text-xs font-semibold text-slate-600">
                    = “{challenge.additionalExample.translation}”
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onListen(challenge.additionalExample.japanese, false)
                  }
                  aria-label="Listen to second example"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>

              {/* Primary Next Action */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {outcomeState === 'gentle_retry' &&
                challenge.activityType === 'sentence_construction' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTileIds([]);
                      setOutcomeState('idle');
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-white border-2 border-slate-300 text-slate-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Try Building Again</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onBackToLesson}
                    className="min-h-[44px] px-3 py-2 text-xs font-extrabold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Back to Lessons
                  </button>
                )}

                <button
                  type="button"
                  data-testid="next-adaptive-challenge-btn"
                  onClick={() => handleAdvanceChallenge(focusFilter)}
                  className="btn-3d min-h-[48px] px-6 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>{nextActionLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
      </>
      )}
    </div>
  );
};
