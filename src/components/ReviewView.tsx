import React, { useState, useMemo, useEffect, useRef } from 'react';
import { LearnerProfile, LearningMode } from '../types/nami';
import { JAPANESE_UNITS } from '../data/languageCatalog';
import { KANA_SOUND_CHART } from '../engine/learningEngine';
import { AdaptiveWordItem } from '../engine/adaptiveQuizEngine';
import {
  buildActiveRecallChoices,
  buildFirstSoundHint,
  evaluateActiveRecallInput,
  RescueChoiceOption,
} from '../engine/practiceArenaEngine';
import {
  buildMasterySprintDeck,
  buildSpeedMatchBoard,
  computeLearnedMasterySummary,
  computeWordMasteryStage,
  getHardFirstStoryRemixes,
  rankUnlockedWordsHardFirst,
  RankedMasteryWord,
  SpeedMatchPair,
  WordMasteryStage,
} from '../engine/practiceMasteryEngine';
import { MasterySprintArena } from './practice/MasterySprintArena';
import { SpeedMatchArena } from './practice/SpeedMatchArena';
import { WordMasteryVault } from './practice/WordMasteryVault';
import { speakTargetText } from '../utils/audioController';
import {
  Volume2,
  Turtle,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Heart,
  Zap,
  MessageSquare,
  BookOpen,
  Lightbulb,
  LayoutGrid,
  Target,
  RotateCcw,
} from 'lucide-react';
import {
  AdaptiveAttentionTarget,
  LearnerIntelligenceProfile,
  LearningEventInput,
  ThreeLevelFeedback,
} from '../types/learningIntelligence';

export type PracticeTabMode =
  | 'sprint'
  | 'match'
  | 'story'
  | 'kana'
  | 'forge'
  | 'rescue'
  | 'quiz'
  | 'listen';

type ActiveHubTab = 'sprint' | 'match' | 'story' | 'kana';

interface ReviewViewProps {
  profile: LearnerProfile;
  learnerIntelligence?: LearnerIntelligenceProfile;
  initialPracticeTab?: PracticeTabMode | 'build';
  onUpdateProfile: (updated: LearnerProfile) => void;
  onRecordLearningEvent?: (input: LearningEventInput) => ThreeLevelFeedback;
  onLaunchAdaptiveTarget?: (target: AdaptiveAttentionTarget) => void;
  onStartSessionWithMode: (mode: LearningMode) => void;
}

function normalizeToHubTab(tab?: PracticeTabMode | 'build'): ActiveHubTab {
  if (!tab) return 'sprint';
  if (tab === 'match') return 'match';
  if (tab === 'story') return 'story';
  if (tab === 'kana') return 'kana';
  // Legacy modes ('quiz', 'rescue', 'listen', 'forge', 'build', 'sprint') route straight into Hard-First Mastery Sprint
  return 'sprint';
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  profile,
  learnerIntelligence,
  initialPracticeTab,
  onUpdateProfile,
  onRecordLearningEvent,
  onStartSessionWithMode,
}) => {
  const arenaTopRef = useRef<HTMLDivElement | null>(null);
  const storyStartedAtRef = useRef<number>(Date.now());

  const allVocabWords: AdaptiveWordItem[] = useMemo(
    () =>
      JAPANESE_UNITS.flatMap((u) =>
        u.wordsTaught.map((w) => ({
          ...w,
          unitNumber: u.unitNumber,
          unitTitle: u.title,
        }))
      ),
    []
  );

  const unlockedUnitNumbers = useMemo(() => {
    const unlockedIds = profile.unlockedUnitIds || ['unit-1-basics'];
    const nums = JAPANESE_UNITS.filter((u) => unlockedIds.includes(u.id)).map(
      (u) => u.unitNumber
    );
    return nums.length > 0 ? nums : [1];
  }, [profile.unlockedUnitIds]);

  const [activeTab, setActiveTab] = useState<ActiveHubTab>(() =>
    normalizeToHubTab(initialPracticeTab)
  );

  useEffect(() => {
    if (initialPracticeTab) {
      setActiveTab(normalizeToHubTab(initialPracticeTab));
    }
  }, [initialPracticeTab]);

  // Live session recall telemetry so mastery bars update instantaneously
  const [practiceStreak, setPracticeStreak] = useState<number>(0);
  const [xpToast, setXpToast] = useState<string | null>(null);
  const [sessionHits, setSessionHits] = useState<Record<string, number>>({});
  const [sessionMisses, setSessionMisses] = useState<Record<string, number>>(
    {}
  );

  // Hard-First Mastery Rankings for Unlocked Words & Full 40-Word Curriculum
  const rankedLearnedWords = useMemo(
    () =>
      rankUnlockedWordsHardFirst({
        allWords: allVocabWords,
        unlockedUnitNumbers,
        masteredWordIds: profile.masteredWordIds || [],
        intelligence: learnerIntelligence,
        sessionHits,
        sessionMisses,
      }),
    [
      allVocabWords,
      unlockedUnitNumbers,
      profile.masteredWordIds,
      learnerIntelligence,
      sessionHits,
      sessionMisses,
    ]
  );

  const allCurriculumRankedWords = useMemo(
    () =>
      rankUnlockedWordsHardFirst({
        allWords: allVocabWords,
        unlockedUnitNumbers: JAPANESE_UNITS.map((u) => u.unitNumber),
        masteredWordIds: profile.masteredWordIds || [],
        intelligence: learnerIntelligence,
        sessionHits,
        sessionMisses,
      }),
    [
      allVocabWords,
      profile.masteredWordIds,
      learnerIntelligence,
      sessionHits,
      sessionMisses,
    ]
  );

  const masterySummary = useMemo(
    () => computeLearnedMasterySummary(rankedLearnedWords),
    [rankedLearnedWords]
  );

  // Shared XP, Heart Refill (every 3 streak), and Persistent Mastery Upgrade Helper
  const commitPracticeProgress = (params: {
    xpDelta: number;
    promoteWordId?: string;
    incrementStreak: boolean;
  }) => {
    const nextStreak = params.incrementStreak ? practiceStreak + 1 : 0;
    setPracticeStreak(nextStreak);

    const refillHeart =
      params.incrementStreak &&
      nextStreak > 0 &&
      nextStreak % 3 === 0 &&
      (profile.hearts ?? 5) < 5;
    const nextHearts = refillHeart
      ? Math.min(5, (profile.hearts ?? 5) + 1)
      : profile.hearts ?? 5;

    if (params.xpDelta > 0) {
      const toastText = refillHeart
        ? `+${params.xpDelta} XP · +1 Heart!`
        : nextStreak >= 2
        ? `+${params.xpDelta} XP · ${nextStreak}x`
        : `+${params.xpDelta} XP`;
      setXpToast(toastText);
      setTimeout(() => setXpToast(null), 1400);
    }

    const updatedMastered = params.promoteWordId
      ? Array.from(
          new Set([...(profile.masteredWordIds || []), params.promoteWordId])
        )
      : profile.masteredWordIds || [];

    onUpdateProfile({
      ...profile,
      totalXp: (profile.totalXp || 0) + params.xpDelta,
      dailyXp: (profile.dailyXp || 0) + params.xpDelta,
      hearts: nextHearts,
      masteredWordIds: updatedMastered,
    });
  };

  // ============================================================================
  // TAB 1: HARD-FIRST MASTERY SPRINT (5-Round Active Recall Circuit)
  // ============================================================================
  const [sprintSeed, setSprintSeed] = useState<number>(1);
  const [pinnedFocusWordId, setPinnedFocusWordId] = useState<string | null>(
    null
  );
  const [sprintExcludeIds, setSprintExcludeIds] = useState<string[]>([]);

  // Freeze each 5-round sprint deck until user finishes or launches a new sprint / Drill Now
  const sprintDeck = useMemo(
    () =>
      buildMasterySprintDeck({
        rankedWords: rankedLearnedWords,
        unlockedUnitNumbers,
        focusWordId: pinnedFocusWordId,
        deckSize: 5,
        excludeWordIds: sprintExcludeIds,
      }),
    // Intentionally rebuild ONLY when sprintSeed, pinnedFocusWordId, or unlocked units change
    // so mid-sprint mastery updates never yank the current card out from under the learner!
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sprintSeed, pinnedFocusWordId, unlockedUnitNumbers.join(',')]
  );

  const handleSprintWordAttempt = (params: {
    rankedWord: RankedMasteryWord;
    isCorrect: boolean;
    usedHelp: boolean;
    learnerResponse: string;
    contextId: string;
    mode: 'sentence_recall' | 'audio_sentence';
    responseTimeMs: number;
  }): WordMasteryStage => {
    const word = params.rankedWord.word;

    onRecordLearningEvent?.({
      section: 'practice',
      knowledgeIds: [word.id],
      itemLabels: {
        [word.id]: {
          label: word.japanese,
          romaji: word.romaji,
          meaning: word.english,
          kind: 'vocabulary',
        },
      },
      primarySkill:
        params.mode === 'audio_sentence'
          ? 'listening'
          : 'contextual_understanding',
      secondarySkills: ['vocabulary', 'sentence_construction'],
      exerciseType: params.usedHelp
        ? 'contextual_vocabulary_usage'
        : 'independent_vocabulary_recall',
      difficulty:
        params.rankedWord.tier === 'hard'
          ? 'hard'
          : params.rankedWord.tier === 'core'
          ? 'medium'
          : 'easy',
      learnerResponse: params.learnerResponse,
      expectedResponse: word.japanese,
      outcome: params.isCorrect ? 'correct' : 'incorrect',
      hintUsed: params.usedHelp,
      isIndependent: params.isCorrect && !params.usedHelp,
      responseTimeMs: params.responseTimeMs,
      contextId: params.contextId,
    });

    const nextHits = {
      ...sessionHits,
      [word.id]:
        (sessionHits[word.id] || 0) +
        (params.isCorrect ? (params.usedHelp ? 1 : 2) : 0),
    };
    const nextMisses = {
      ...sessionMisses,
      [word.id]: (sessionMisses[word.id] || 0) + (params.isCorrect ? 0 : 1),
    };

    if (params.isCorrect) {
      setSessionHits(nextHits);
      const computedStage = computeWordMasteryStage({
        wordId: word.id,
        masteredWordIds: profile.masteredWordIds || [],
        intelligence: learnerIntelligence,
        sessionHits: nextHits,
        sessionMisses: nextMisses,
      });

      const shouldPromoteToMastered =
        !params.usedHelp || computedStage >= 3;
      const finalStage: WordMasteryStage = shouldPromoteToMastered
        ? 3
        : computedStage;

      commitPracticeProgress({
        xpDelta: params.usedHelp ? 10 : 20,
        promoteWordId: shouldPromoteToMastered ? word.id : undefined,
        incrementStreak: true,
      });
      return finalStage;
    } else {
      setSessionMisses(nextMisses);
      commitPracticeProgress({
        xpDelta: 0,
        incrementStreak: false,
      });
      return computeWordMasteryStage({
        wordId: word.id,
        masteredWordIds: profile.masteredWordIds || [],
        intelligence: learnerIntelligence,
        sessionHits: nextHits,
        sessionMisses: nextMisses,
      });
    }
  };

  const handleStartNextSprint = (excludeIds: string[]) => {
    setPinnedFocusWordId(null);
    setSprintExcludeIds(excludeIds);
    setSprintSeed((s) => s + 1);
  };

  const handleDrillWordNow = (wordId: string) => {
    setActiveTab('sprint');
    setPinnedFocusWordId(wordId);
    setSprintExcludeIds([]);
    setSprintSeed((s) => s + 1);
    arenaTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ============================================================================
  // TAB 2: HARD-WORD SPEED MATCH (Fun 4-Pair Tactile Board)
  // ============================================================================
  const [matchSeed, setMatchSeed] = useState<number>(1);
  const [matchPrevIds, setMatchPrevIds] = useState<string[]>([]);

  const speedMatchBoard = useMemo(
    () =>
      buildSpeedMatchBoard({
        rankedWords: rankedLearnedWords,
        previousBoardWordIds: matchPrevIds,
        boardSize: 4,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matchSeed, unlockedUnitNumbers.join(',')]
  );

  const handleSpeedMatchPairResult = (params: {
    pair: SpeedMatchPair;
    isCorrect: boolean;
    responseTimeMs: number;
  }) => {
    onRecordLearningEvent?.({
      section: 'practice',
      knowledgeIds: [params.pair.wordId],
      itemLabels: {
        [params.pair.wordId]: {
          label: params.pair.japanese,
          romaji: params.pair.romaji,
          meaning: params.pair.english,
          kind: 'vocabulary',
        },
      },
      primarySkill: 'vocabulary',
      secondarySkills: ['reading'],
      exerciseType: 'meaning_recognition',
      difficulty: params.pair.tier === 'hard' ? 'medium' : 'easy',
      learnerResponse: params.pair.english,
      expectedResponse: params.pair.japanese,
      outcome: params.isCorrect ? 'correct' : 'incorrect',
      hintUsed: false,
      isIndependent: params.isCorrect,
      responseTimeMs: params.responseTimeMs,
      contextId: `speed-match-${speedMatchBoard.id}`,
    });

    if (params.isCorrect) {
      setSessionHits((prev) => ({
        ...prev,
        [params.pair.wordId]: (prev[params.pair.wordId] || 0) + 1,
      }));
    } else {
      setSessionMisses((prev) => ({
        ...prev,
        [params.pair.wordId]: (prev[params.pair.wordId] || 0) + 1,
      }));
    }
  };

  const handleSpeedMatchCleared = (params: {
    wordIds: string[];
    mistakes: number;
    elapsedSec: number;
  }) => {
    const bonusXp = params.mistakes === 0 ? 25 : 15;
    // Honest mastery rule: Speed Match strengthens recall (+1 hit -> Building / 2/3),
    // and only seals full Mastery if the learner has already proven the word 2+ times!
    const newlyReady = params.wordIds.filter(
      (id) => (sessionHits[id] || 0) >= 2 && params.mistakes === 0
    );
    const updatedMastered = Array.from(
      new Set([...(profile.masteredWordIds || []), ...newlyReady])
    );

    const nextStreak = practiceStreak + 1;
    setPracticeStreak(nextStreak);
    const refillHeart = nextStreak % 3 === 0 && (profile.hearts ?? 5) < 5;
    const nextHearts = refillHeart
      ? Math.min(5, (profile.hearts ?? 5) + 1)
      : profile.hearts ?? 5;

    setXpToast(
      refillHeart ? `+${bonusXp} XP · +1 Heart!` : `+${bonusXp} XP Board Clear!`
    );
    setTimeout(() => setXpToast(null), 1500);

    onUpdateProfile({
      ...profile,
      totalXp: (profile.totalXp || 0) + bonusXp,
      dailyXp: (profile.dailyXp || 0) + bonusXp,
      hearts: nextHearts,
      masteredWordIds: updatedMastered,
    });
  };

  // ============================================================================
  // TAB 3: TOKYO STORIES (Hard-Word-First 2-Turn Conversation Cloze)
  // ============================================================================
  const eligibleStories = useMemo(
    () =>
      getHardFirstStoryRemixes({
        unlockedUnitNumbers,
        masteredWordIds: profile.masteredWordIds || [],
      }),
    [unlockedUnitNumbers, profile.masteredWordIds]
  );

  const [storyIndex, setStoryIndex] = useState<number>(0);
  const [storyInput, setStoryInput] = useState<string>('');
  const [storyShowHint, setStoryShowHint] = useState<boolean>(false);
  const [storyShowChoices, setStoryShowChoices] = useState<boolean>(false);
  const [storyStatus, setStoryStatus] = useState<'idle' | 'correct' | 'wrong'>(
    'idle'
  );
  const [storyFeedback, setStoryFeedback] = useState<string>('');

  const currentStory =
    eligibleStories[storyIndex % Math.max(1, eligibleStories.length)];

  const storyChoices: RescueChoiceOption[] = useMemo(() => {
    if (!currentStory) return [];
    return buildActiveRecallChoices({
      targetWordId: currentStory.blankWordId,
      preferredDistractorIds: currentStory.distractorWordIds,
      unlockedUnitNumbers,
    });
  }, [currentStory, unlockedUnitNumbers]);

  const storyHint = useMemo(() => {
    if (!currentStory) return { hintSyllable: '', maskedPattern: '' };
    const matched = allVocabWords.find(
      (w) => w.id === currentStory.blankWordId
    );
    return buildFirstSoundHint({
      romaji: currentStory.blankRomaji,
      syllableBreakdown: matched?.syllableBreakdown,
    });
  }, [currentStory, allVocabWords]);

  const resetStoryTurn = () => {
    setStoryInput('');
    setStoryShowHint(false);
    setStoryShowChoices(false);
    setStoryStatus('idle');
    setStoryFeedback('');
    storyStartedAtRef.current = Date.now();
  };

  const completeStoryAttempt = (params: {
    isCorrect: boolean;
    learnerResponse: string;
    usedHelp: boolean;
  }) => {
    if (!currentStory || storyStatus !== 'idle') return;
    const responseTimeMs = Math.max(0, Date.now() - storyStartedAtRef.current);

    onRecordLearningEvent?.({
      section: 'practice',
      knowledgeIds: [currentStory.blankWordId],
      itemLabels: {
        [currentStory.blankWordId]: {
          label: currentStory.blankJapanese,
          romaji: currentStory.blankRomaji,
          meaning: currentStory.blankEnglish,
          kind: 'vocabulary',
        },
      },
      primarySkill: 'contextual_understanding',
      secondarySkills: ['vocabulary', 'sentence_construction'],
      exerciseType: params.usedHelp
        ? 'contextual_vocabulary_usage'
        : 'independent_vocabulary_recall',
      difficulty: params.usedHelp ? 'easy' : 'medium',
      learnerResponse: params.learnerResponse,
      expectedResponse: currentStory.blankJapanese,
      outcome: params.isCorrect ? 'correct' : 'incorrect',
      hintUsed: params.usedHelp,
      isIndependent: params.isCorrect && !params.usedHelp,
      responseTimeMs,
      contextId: `story-remix-${currentStory.id}`,
    });

    if (params.isCorrect) {
      setStoryStatus('correct');
      setStoryFeedback(
        params.usedHelp
          ? `Nice! ${currentStory.blankJapanese} (${currentStory.blankRomaji}) fits naturally here.`
          : `Recalled from memory! ${currentStory.blankJapanese} (${currentStory.blankRomaji}) = ${currentStory.blankEnglish}.`
      );
      setSessionHits((prev) => ({
        ...prev,
        [currentStory.blankWordId]:
          (prev[currentStory.blankWordId] || 0) + (params.usedHelp ? 1 : 2),
      }));
      speakTargetText({
        text: currentStory.fullReplyJapanese,
        languageCode: 'ja',
        rate: 1.0,
        forceReplay: true,
      });
      commitPracticeProgress({
        xpDelta: params.usedHelp ? 10 : 18,
        promoteWordId: currentStory.blankWordId,
        incrementStreak: true,
      });
    } else {
      setStoryStatus('wrong');
      setStoryFeedback(
        `Target word: ${currentStory.blankJapanese} (${currentStory.blankRomaji}) = “${currentStory.blankEnglish}”.`
      );
      setSessionMisses((prev) => ({
        ...prev,
        [currentStory.blankWordId]:
          (prev[currentStory.blankWordId] || 0) + 1,
      }));
      commitPracticeProgress({ xpDelta: 0, incrementStreak: false });
    }
  };

  // ============================================================================
  // TAB 4: INTERACTIVE KANA SOUND CHART
  // ============================================================================
  const [activeKanaId, setActiveKanaId] = useState<string>(
    KANA_SOUND_CHART[0]?.id || 'a'
  );
  const activeKanaItem =
    KANA_SOUND_CHART.find((k) => k.id === activeKanaId) || KANA_SOUND_CHART[0];

  const hubTabs: {
    id: ActiveHubTab;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'sprint',
      label: 'Mastery Sprint',
      icon: <Target className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'match',
      label: 'Speed Match',
      icon: <Zap className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'story',
      label: 'Tokyo Stories',
      icon: <MessageSquare className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'kana',
      label: 'Kana Chart',
      icon: <BookOpen className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div
      ref={arenaTopRef}
      className="max-w-4xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6"
    >
      {/* Top Mastery Header — One Crisp Focal Goal, Zero Pill Clutter */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-semibold text-indigo-600">
            Hard-first recall &amp; mastery
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Practice Hub
          </h1>
          <p className="text-sm text-slate-500 max-w-xl">
            Drill your hardest sentence-building words first until every learned
            word is mastered.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onStartSessionWithMode('guided')}
            className="tactile-press min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
          >
            <span>Play Lesson</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Learned Words Mastery Mission Bar (Clean Single-Elevation Strip) */}
      <section
        data-testid="practice-mastery-strip"
        className="surface-card rounded-2xl px-5 py-4 space-y-2.5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="font-display font-extrabold text-base text-slate-900">
              Learned Words Mastery
            </span>
            <span className="text-xs text-slate-500 font-medium">
              {masterySummary.hardRemainingCount > 0
                ? `${masterySummary.hardRemainingCount} hard sentence word${masterySummary.hardRemainingCount === 1 ? '' : 's'} left to master`
                : masterySummary.remainingCount > 0
                ? `${masterySummary.remainingCount} word${masterySummary.remainingCount === 1 ? '' : 's'} left to reach 100%`
                : 'All unlocked words mastered — keep them sharp!'}
            </span>
          </div>
          <div className="font-mono-tabular text-sm font-extrabold text-indigo-700">
            {masterySummary.masteredCount} / {masterySummary.totalLearnedWords}{' '}
            <span className="text-slate-400 font-semibold">
              ({masterySummary.masteryPercent}%)
            </span>
          </div>
        </div>

        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{
              width: `${Math.max(
                masterySummary.masteryPercent,
                masterySummary.masteredCount > 0 ? 6 : 0
              )}%`,
            }}
          />
        </div>
      </section>

      {/* Main Practice Arena Card */}
      <section className="surface-card rounded-3xl p-5 sm:p-7 space-y-5">
        {/* Clean 4-Tab Bar + Non-Punitive Combo Streak Indicator */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div
            role="tablist"
            aria-label="Practice modes"
            className="grid grid-cols-2 sm:flex sm:items-center gap-1 p-1 rounded-2xl bg-slate-100/90"
          >
            {hubTabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`practice-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-indigo-700 shadow-xs ring-1 ring-slate-900/5'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            {xpToast && (
              <span className="text-xs font-mono-tabular font-extrabold text-emerald-700">
                {xpToast}
              </span>
            )}
            <div
              className="flex items-center gap-1.5 text-xs font-mono-tabular font-bold text-slate-500"
              title="Consecutive recall streak"
              aria-label={`Current practice combo ${practiceStreak}`}
            >
              <Zap className="w-3.5 h-3.5 text-emerald-500" />
              <span>{practiceStreak} streak</span>
            </div>
          </div>
        </div>

        {/* MODE 1: HARD-FIRST MASTERY SPRINT (Default) */}
        {activeTab === 'sprint' && (
          <MasterySprintArena
            deck={sprintDeck}
            deckKey={`${sprintSeed}-${pinnedFocusWordId || 'auto'}`}
            onRecordWordAttempt={handleSprintWordAttempt}
            onStartNextSprint={handleStartNextSprint}
            onSwitchToMatch={() => setActiveTab('match')}
          />
        )}

        {/* MODE 2: HARD-WORD SPEED MATCH */}
        {activeTab === 'match' && (
          <SpeedMatchArena
            board={speedMatchBoard}
            onPairResult={handleSpeedMatchPairResult}
            onBoardCleared={handleSpeedMatchCleared}
            onNextBoard={(prevIds) => {
              setMatchPrevIds(prevIds);
              setMatchSeed((s) => s + 1);
            }}
          />
        )}

        {/* MODE 3: TOKYO STORIES (Hard-Word-First 2-Turn Cloze) */}
        {activeTab === 'story' && currentStory && (
          <div
            data-testid="tokyo-stories-arena"
            className="animate-step-enter space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-bold text-slate-700">
                {currentStory.sceneTitle}{' '}
                <span className="text-slate-400 font-semibold">
                  · {currentStory.settingTag}
                </span>
              </div>
              <div className="font-mono-tabular font-extrabold text-indigo-600">
                Recall from Unit {currentStory.blankFromUnit} · Scene{' '}
                {(storyIndex % eligibleStories.length) + 1}/
                {eligibleStories.length}
              </div>
            </div>

            {/* Speaker Turn */}
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[11px] font-mono-tabular font-extrabold uppercase tracking-wide text-slate-500">
                  {currentStory.speakerName} · {currentStory.speakerRole}
                </div>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  {currentStory.speakerJapanese}
                </div>
                <div className="text-xs font-mono-tabular font-bold text-indigo-600">
                  {currentStory.speakerRomaji}
                </div>
                <div className="text-xs text-slate-600">
                  “{currentStory.speakerEnglish}”
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    speakTargetText({
                      text: currentStory.speakerJapanese,
                      languageCode: 'ja',
                      rate: 1.0,
                      forceReplay: true,
                    })
                  }
                  className="btn-3d min-h-[42px] px-4 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Listen</span>
                </button>
                <button
                  type="button"
                  aria-label="Listen slowly"
                  onClick={() =>
                    speakTargetText({
                      text: currentStory.speakerJapanese,
                      languageCode: 'ja',
                      rate: 0.68,
                      forceReplay: true,
                    })
                  }
                  className="btn-3d min-h-[42px] px-3 py-2 rounded-2xl bg-white hover:bg-amber-50 border-2 border-slate-200 border-b-4 text-amber-600 inline-flex items-center justify-center cursor-pointer"
                >
                  <Turtle className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Learner Reply Turn */}
            <div className="rounded-3xl bg-indigo-50/60 border border-indigo-200/80 p-5 space-y-4">
              <div className="space-y-0.5">
                <div className="text-xs font-mono-tabular font-extrabold uppercase tracking-wide text-indigo-700">
                  Your Reply · Recall “{currentStory.blankEnglish}” (Unit{' '}
                  {currentStory.blankFromUnit})
                </div>
                <p className="text-sm font-bold text-slate-900">
                  Goal: {currentStory.learnerGoalEnglish}
                </p>
              </div>

              <div className="rounded-2xl bg-white border border-indigo-100 p-4 flex flex-wrap items-center gap-2.5">
                {currentStory.replyBeforeBlank && (
                  <div className="flex flex-col">
                    <span className="font-display font-extrabold text-xl text-slate-900">
                      {currentStory.replyBeforeBlank.jp}
                    </span>
                    <span className="text-xs font-mono-tabular font-semibold text-indigo-600">
                      {currentStory.replyBeforeBlank.romaji}
                    </span>
                  </div>
                )}

                <div
                  className={`px-3.5 py-2 rounded-xl border-2 ${
                    storyStatus === 'correct'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                      : storyStatus === 'wrong'
                      ? 'border-rose-400 bg-rose-50 text-rose-900'
                      : 'border-dashed border-indigo-400 bg-indigo-50/70 text-indigo-800'
                  }`}
                >
                  {storyStatus !== 'idle' ? (
                    <div className="flex flex-col">
                      <span className="font-display font-extrabold text-xl">
                        {currentStory.blankJapanese}
                      </span>
                      <span className="text-xs font-mono-tabular font-bold">
                        {currentStory.blankRomaji}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center">
                      <span className="font-display font-extrabold text-base">
                        [ {currentStory.blankEnglish} ]
                      </span>
                      <span className="text-[11px] font-semibold text-indigo-600">
                        {storyShowHint
                          ? storyHint.maskedPattern
                          : 'Recall in Japanese'}
                      </span>
                    </div>
                  )}
                </div>

                {currentStory.replyAfterBlank && (
                  <div className="flex flex-col">
                    <span className="font-display font-extrabold text-xl text-slate-900">
                      {currentStory.replyAfterBlank.jp}
                    </span>
                    <span className="text-xs font-mono-tabular font-semibold text-indigo-600">
                      {currentStory.replyAfterBlank.romaji}
                    </span>
                  </div>
                )}
              </div>

              {storyStatus === 'idle' && (
                <div className="space-y-3">
                  {!storyShowChoices ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = storyInput.trim();
                        if (!trimmed) return;
                        const res = evaluateActiveRecallInput({
                          userInput: trimmed,
                          targetJapanese: currentStory.blankJapanese,
                          targetRomaji: currentStory.blankRomaji,
                        });
                        completeStoryAttempt({
                          isCorrect: res.isCorrect,
                          learnerResponse: trimmed,
                          usedHelp: storyShowHint,
                        });
                      }}
                      className="flex flex-col sm:flex-row gap-2.5"
                    >
                      <input
                        type="text"
                        value={storyInput}
                        onChange={(e) => setStoryInput(e.target.value)}
                        placeholder={`Type Romaji or Kana for "${currentStory.blankEnglish}"...`}
                        className="flex-1 min-h-[46px] px-4 py-2 rounded-2xl bg-white border-2 border-slate-200 focus:border-indigo-500 focus:outline-none font-semibold text-slate-900 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={!storyInput.trim()}
                        className={`btn-3d min-h-[46px] px-5 py-2 rounded-2xl font-extrabold text-sm whitespace-nowrap ${
                          storyInput.trim()
                            ? 'bg-[#00C48C] hover:bg-emerald-500 border-b-4 border-emerald-700 text-white cursor-pointer'
                            : 'bg-slate-200 border-b-4 border-slate-300 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        Check Recall
                      </button>
                    </form>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {storyChoices.map((opt) => (
                        <div
                          key={opt.id}
                          className="btn-3d min-h-[58px] rounded-2xl border-2 border-b-4 border-slate-200 border-b-slate-300 hover:border-indigo-300 bg-white flex items-center justify-between gap-1"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              completeStoryAttempt({
                                isCorrect: opt.isCorrect,
                                learnerResponse: `${opt.japanese} (${opt.romaji})`,
                                usedHelp: true,
                              })
                            }
                            className="flex-1 min-w-0 px-4 py-2.5 text-left cursor-pointer focus:outline-none"
                          >
                            <div className="font-display font-extrabold text-base text-slate-900">
                              {opt.japanese}
                            </div>
                            <div className="text-xs font-mono-tabular font-semibold text-indigo-600">
                              {opt.romaji}
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Listen to ${opt.japanese}`}
                            title="Listen without selecting"
                            onClick={(e) => {
                              e.stopPropagation();
                              speakTargetText({
                                text: opt.japanese,
                                languageCode: 'ja',
                                rate: 1.0,
                                forceReplay: true,
                              });
                            }}
                            className="shrink-0 mr-2.5 w-6 h-6 rounded-md text-indigo-400 hover:text-indigo-700 hover:bg-indigo-50 flex items-center justify-center cursor-pointer"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {!storyShowHint && (
                      <button
                        type="button"
                        onClick={() => setStoryShowHint(true)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-amber-50 border border-slate-200 text-xs font-extrabold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                        <span>1st-Sound Hint</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setStoryShowChoices((v) => !v)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 border border-slate-200 text-xs font-extrabold text-indigo-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>
                        {storyShowChoices
                          ? 'Type from Memory'
                          : 'Show 4 Choices'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {storyStatus !== 'idle' && (
              <div
                className={`animate-tray-up rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  storyStatus === 'correct'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-rose-50 border-rose-200 text-rose-950'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 font-extrabold text-sm">
                    {storyStatus === 'correct' ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                    )}
                    <span>{storyFeedback}</span>
                  </div>
                  <div className="text-xs text-slate-700 pl-7">
                    <span className="font-bold">
                      {currentStory.speakerName}:
                    </span>{' '}
                    {currentStory.reactionJapanese}{' '}
                    <span className="font-mono-tabular text-indigo-700">
                      ({currentStory.reactionRomaji})
                    </span>{' '}
                    — “{currentStory.reactionEnglish}”
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label="Replay full reply"
                    onClick={() =>
                      speakTargetText({
                        text: currentStory.fullReplyJapanese,
                        languageCode: 'ja',
                        rate: 1.0,
                        forceReplay: true,
                      })
                    }
                    className="btn-3d min-h-[44px] px-3.5 py-2 rounded-2xl bg-white border-2 border-slate-200 border-b-4 text-indigo-600 inline-flex items-center justify-center cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStoryIndex((i) => i + 1);
                      resetStoryTurn();
                    }}
                    className="btn-3d min-h-[44px] px-5 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <span>Next Story</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MODE 4: INTERACTIVE KANA SOUND CHART */}
        {activeTab === 'kana' && (
          <div className="animate-step-enter space-y-5">
            <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200/80 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <button
                  type="button"
                  onClick={() =>
                    speakTargetText({
                      text: activeKanaItem.kana,
                      languageCode: 'ja',
                      rate: 1.0,
                      forceReplay: true,
                    })
                  }
                  className="btn-3d w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-display text-2xl sm:text-3xl font-extrabold flex items-center justify-center cursor-pointer shrink-0"
                >
                  {activeKanaItem.kana}
                </button>
                <div className="min-w-0">
                  <div className="text-xs font-mono-tabular uppercase text-indigo-600 font-extrabold">
                    “{activeKanaItem.romaji}” · {activeKanaItem.rowLabel}
                  </div>
                  <div className="font-display text-base sm:text-lg font-extrabold text-slate-900 mt-0.5">
                    {activeKanaItem.exampleWord} ({activeKanaItem.exampleRomaji})
                    — “{activeKanaItem.exampleEnglish}”
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  speakTargetText({
                    text: `${activeKanaItem.kana}、${activeKanaItem.exampleWord}`,
                    languageCode: 'ja',
                    rate: 1.0,
                    forceReplay: true,
                  })
                }
                className="btn-3d min-h-[42px] px-4 py-2 rounded-2xl bg-[#00C48C] hover:bg-emerald-500 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Volume2 className="w-4 h-4" />
                <span>Hear Sound + Word</span>
              </button>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
              {KANA_SOUND_CHART.map((item) => {
                const isSelected = item.id === activeKanaItem.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveKanaId(item.id);
                      speakTargetText({
                        text: item.kana,
                        languageCode: 'ja',
                        rate: 1.0,
                        forceReplay: true,
                      });
                    }}
                    className={`btn-3d p-3 rounded-2xl border-2 border-b-4 text-center cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-indigo-600 border-b-indigo-800 bg-indigo-50 text-indigo-950'
                        : 'border-slate-200 border-b-slate-300 hover:border-indigo-300 bg-white text-slate-900'
                    }`}
                  >
                    <div className="font-display text-2xl font-extrabold leading-tight">
                      {item.kana}
                    </div>
                    <div className="text-xs font-mono-tabular font-bold text-indigo-600">
                      {item.romaji}
                    </div>
                    <div className="hidden sm:block text-[10px] text-slate-500 truncate mt-0.5">
                      {item.exampleWord}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Interactive Word Mastery Vault — Master Every Learned Word */}
      <WordMasteryVault
        rankedLearnedWords={rankedLearnedWords}
        allCurriculumRankedWords={allCurriculumRankedWords}
        onDrillWordNow={handleDrillWordNow}
      />
    </div>
  );
};
