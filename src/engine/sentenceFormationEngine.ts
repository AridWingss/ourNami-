import { JAPANESE_UNITS } from '../data/languageCatalog';
import { LearnerProfile } from '../types/nami';
import {
  AdaptiveProficiencyTier,
  ChallengeOptionItem,
  ConstructionTileItem,
  KnowledgeProgressSummary,
  LearnerSentenceKnowledgeProfile,
  LearnerWordHistoryRecord,
  OriginalSentenceEntry,
  SentenceActivityType,
  StructuredContextualChallenge,
  WordAcquisitionState,
} from '../types/sentenceFormation';
import {
  DISCOVERY_VOCABULARY_CATALOG,
  DISCOVERY_WORD_BY_ID,
  DiscoveryContextVariant,
  DiscoveryVocabularyEntry,
  NAMI_GRAMMAR_CATALOG,
} from './sentenceFormationCatalog';
import {
  KnownKnowledgeSnapshot,
  validateContextualChallenge,
} from './sentenceFormationValidator';

const STAGE_RANK: Record<WordAcquisitionState, number> = {
  encountered: 1,
  recognised: 2,
  contextually_understood: 3,
  receptively_understood: 4,
  productively_used: 5,
};

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

function shuffleArray<T>(items: T[], randomFn: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Derives baseline grammar IDs and familiar structures from the learner's
 * existing Learning section curriculum progression (never resets or mutates Learning).
 */
export function deriveCurriculumGrammarAndStructures(profile: LearnerProfile): {
  knownGrammarIds: string[];
  familiarStructures: string[];
} {
  const completedSet = new Set(profile.completedUnitIds || []);
  const masteredSet = new Set(profile.masteredWordIds || []);
  const knownGrammarIds = new Set<string>(['greeting', 'o_kudasai']);
  const familiarStructures = new Set<string>(['こんにちは！', '[Item] を ください']);

  for (const unit of JAPANESE_UNITS) {
    const unitCompleted = completedSet.has(unit.id);
    const unitWordsMastered = unit.wordsTaught.filter((w) =>
      masteredSet.has(w.id)
    ).length;
    const hasUnitFoundation =
      unitCompleted ||
      (unit.wordsTaught.length > 0 && unitWordsMastered >= Math.ceil(unit.wordsTaught.length * 0.6));

    if (hasUnitFoundation) {
      for (const rule of NAMI_GRAMMAR_CATALOG) {
        if (rule.unlockedByUnitId === unit.id) {
          knownGrammarIds.add(rule.id);
          familiarStructures.add(rule.pattern);
        }
      }
    }
  }

  return {
    knownGrammarIds: Array.from(knownGrammarIds),
    familiarStructures: Array.from(familiarStructures),
  };
}

export function createInitialSentenceKnowledge(
  profile: LearnerProfile
): LearnerSentenceKnowledgeProfile {
  const { knownGrammarIds, familiarStructures } =
    deriveCurriculumGrammarAndStructures(profile);

  return {
    adaptiveLevel: 'beginner',
    wordHistory: {},
    knownGrammarIds,
    familiarStructures,
    recentChallengeIds: [],
    recentActivityTypes: [],
    independentSentencesCompleted: 0,
    sentenceConstructionsCompleted: 0,
    contextualUnderstandingScore: 0,
    retentionScore: 0,
    totalAttempts: 0,
    originalSentencesLog: [],
    updatedAtMs: Date.now(),
  };
}

/**
 * Computes an honest adaptive difficulty tier driven strictly by actual
 * contextual understanding, retention, and productive sentence construction —
 * NEVER simply by total attempts completed.
 */
export function computeAdaptiveLevel(
  profile: LearnerProfile,
  knowledge: LearnerSentenceKnowledgeProfile
): AdaptiveProficiencyTier {
  const records = Object.values(knowledge.wordHistory || {});
  const contextuallyUnderstoodCount = records.filter(
    (r) => STAGE_RANK[r.stage] >= STAGE_RANK.contextually_understood
  ).length;
  const productivelyUsedCount = records.filter(
    (r) => r.stage === 'productively_used'
  ).length;
  const completedUnits = (profile.completedUnitIds || []).length;

  const canReachAdvanced =
    completedUnits >= 7 &&
    productivelyUsedCount >= 4 &&
    knowledge.independentSentencesCompleted >= 3 &&
    knowledge.contextualUnderstandingScore >= 78 &&
    knowledge.retentionScore >= 72;

  if (canReachAdvanced) {
    return 'advanced';
  }

  const canReachDeveloping =
    (completedUnits >= 3 &&
      (contextuallyUnderstoodCount >= 2 ||
        knowledge.sentenceConstructionsCompleted >= 2 ||
        (profile.masteredWordIds?.length || 0) >= 12) &&
      (knowledge.totalAttempts === 0 ||
        knowledge.contextualUnderstandingScore >= 55)) ||
    (contextuallyUnderstoodCount >= 3 &&
      knowledge.contextualUnderstandingScore >= 65 &&
      knowledge.retentionScore >= 55);

  if (canReachDeveloping) {
    return 'developing';
  }

  return 'beginner';
}

/**
 * Builds an exact snapshot of every Japanese word and grammar pattern
 * currently known by this specific learner across Learning + Sentence Formation.
 */
export function deriveKnownKnowledgeSnapshot(
  profile: LearnerProfile,
  knowledge: LearnerSentenceKnowledgeProfile
): KnownKnowledgeSnapshot {
  const knownWords = new Set<string>([
    // Gentle Unit 1 starter anchor so even brand-new learners can immediately
    // experience 1-new-word discovery (e.g. 冷たいみずをください) without dead-ends
    'こんにちは',
    'みず',
    'おちゃ',
    'ください',
  ]);

  const completedSet = new Set(profile.completedUnitIds || []);
  const masteredSet = new Set(profile.masteredWordIds || []);

  for (const unit of JAPANESE_UNITS) {
    const unitDone = completedSet.has(unit.id);
    for (const word of unit.wordsTaught) {
      if (unitDone || masteredSet.has(word.id)) {
        knownWords.add(word.japanese);
      }
    }
  }

  // Also include curriculum expressions that have achieved contextual reuse or spontaneity
  for (const expr of profile.expressions || []) {
    if (
      (expr.stage === 'reused_in_context' || expr.stage === 'spontaneous') &&
      expr.phrase
    ) {
      const jpPart = expr.phrase.split('(')[0]?.trim();
      if (jpPart) knownWords.add(jpPart);
    }
  }

  const masteredProductiveWordIds = new Set<string>();
  const discoveredWordIds = new Set<string>();

  for (const record of Object.values(knowledge.wordHistory || {})) {
    discoveredWordIds.add(record.wordId);
    if (STAGE_RANK[record.stage] >= STAGE_RANK.contextually_understood) {
      knownWords.add(record.japanese);
      if (record.reading) knownWords.add(record.reading);
    }
    if (record.stage === 'productively_used') {
      masteredProductiveWordIds.add(record.wordId);
    }
  }

  const curriculumGrammar = deriveCurriculumGrammarAndStructures(profile);
  const knownGrammarIds = new Set<string>([
    ...curriculumGrammar.knownGrammarIds,
    ...(knowledge.knownGrammarIds || []),
  ]);

  const familiarStructures = Array.from(
    new Set([
      ...curriculumGrammar.familiarStructures,
      ...(knowledge.familiarStructures || []),
    ])
  );

  const adaptiveLevel = computeAdaptiveLevel(profile, knowledge);

  return {
    knownWords,
    knownGrammarIds,
    familiarStructures,
    adaptiveLevel,
    masteredProductiveWordIds,
    discoveredWordIds,
  };
}

function buildChallengeFromCatalog(
  entry: DiscoveryVocabularyEntry,
  variant: DiscoveryContextVariant,
  activityType: SentenceActivityType,
  snapshot: KnownKnowledgeSnapshot,
  recentChallengeIds: string[],
  randomFn: () => number = Math.random
): StructuredContextualChallenge | null {
  const challengeId = `${entry.wordId}__${variant.contextId}__${activityType}`;

  let options: ChallengeOptionItem[] | undefined;
  let constructionTiles: ConstructionTileItem[] | undefined;
  let correctTileIds: string[] | undefined;
  let discoveryQuestion = variant.discoveryQuestion;

  if (activityType === 'contextual_discovery' || activityType === 'visual_discovery') {
    options = shuffleArray(variant.discoveryOptions, randomFn);
  } else if (activityType === 'contextual_recall') {
    discoveryQuestion = `You met ${entry.japanese} (${entry.reading}) before — in this new situation, what does it express?`;
    options = shuffleArray(variant.discoveryOptions, randomFn);
  } else if (activityType === 'usage_recognition') {
    discoveryQuestion = variant.usageQuestion;
    options = shuffleArray(variant.usageOptions, randomFn);
  } else if (activityType === 'sentence_construction') {
    discoveryQuestion = variant.constructionPrompt;
    constructionTiles = shuffleArray(variant.constructionTiles, randomFn);
    correctTileIds = [...variant.correctTileIds];
  } else if (activityType === 'independent_expression') {
    discoveryQuestion = variant.expressionPrompt.situation;
  }

  const challenge: StructuredContextualChallenge = {
    challengeId,
    contextId: variant.contextId,
    activityType,
    targetWordId: entry.wordId,
    targetVocabulary: entry.japanese,
    reading: entry.reading,
    romaji: entry.romaji,
    meaning: entry.meaning,
    partOfSpeech: entry.partOfSpeech,
    familiarVocabularyUsed: [...variant.familiarVocabularyUsed],
    familiarGrammarUsed: [...variant.familiarGrammarUsed],
    exampleSentenceJp: variant.exampleSentenceJp,
    sentenceSegments: variant.sentenceSegments.map((seg) => ({ ...seg })),
    translation: variant.translation,
    contextDescription: variant.situation,
    visualScene: { ...variant.visualScene },
    audioText: variant.exampleSentenceJp,
    discoveryQuestion,
    options,
    constructionTiles,
    correctTileIds,
    expressionPrompt:
      activityType === 'independent_expression'
        ? {
            ...variant.expressionPrompt,
            starterChips: variant.expressionPrompt.starterChips.map((c) => ({ ...c })),
          }
        : undefined,
    optionalHint: variant.optionalHint,
    explanation: variant.explanation,
    naturalUsageNote: entry.naturalUsageNote,
    additionalExample: {
      ...variant.additionalExample,
      segments: variant.additionalExample.segments?.map((s) => ({ ...s })),
    },
    difficulty: entry.difficulty,
    validationStatus: 'validated',
    source: 'curated_validated',
  };

  const report = validateContextualChallenge(challenge, snapshot, recentChallengeIds);
  if (!report.valid) {
    return null;
  }

  return {
    ...challenge,
    validationStatus: 'validated',
    validationReport: report,
  };
}

function pickDistinctContextVariant(
  entry: DiscoveryVocabularyEntry,
  seenContextIds: string[] = []
): DiscoveryContextVariant {
  const unseen = entry.contexts.find((c) => !seenContextIds.includes(c.contextId));
  if (unseen) return unseen;
  // Rotate away from the most recently seen context
  const lastSeen = seenContextIds[seenContextIds.length - 1];
  const rotated = entry.contexts.find((c) => c.contextId !== lastSeen);
  return rotated || entry.contexts[0];
}

function isEntryEligibleForSnapshot(
  entry: DiscoveryVocabularyEntry,
  snapshot: KnownKnowledgeSnapshot
): boolean {
  if (
    snapshot.adaptiveLevel === 'beginner' &&
    entry.difficulty !== 'beginner'
  ) {
    return false;
  }
  if (
    snapshot.adaptiveLevel === 'developing' &&
    entry.difficulty === 'advanced'
  ) {
    return false;
  }
  const hasAllWords = entry.requiredKnownWords.every((w) =>
    snapshot.knownWords.has(w)
  );
  const hasAllGrammar = entry.requiredGrammarIds.every((g) =>
    snapshot.knownGrammarIds.has(g)
  );
  return hasAllWords && hasAllGrammar;
}

export interface AdaptiveSelectionOptions {
  preferredActivity?: SentenceActivityType;
  now?: number;
  randomFn?: () => number;
  excludeChallengeId?: string;
}

/**
 * Selects the next dynamically adapted, 10-point-validated challenge
 * without any unit-wise progression. Mixes:
 *  - Spaced Revisiting (misunderstood / due words in a NEW context)
 *  - Production Gap Bridging (sentence construction / independent expression)
 *  - Contextual Usage Strengthening (usage recognition)
 *  - 1-New-Word Discovery (contextual_discovery / visual_discovery)
 */
export function selectNextAdaptiveChallenge(
  profile: LearnerProfile,
  knowledge: LearnerSentenceKnowledgeProfile,
  options: AdaptiveSelectionOptions = {}
): StructuredContextualChallenge {
  const now = options.now ?? Date.now();
  const randomFn = options.randomFn ?? Math.random;
  const snapshot = deriveKnownKnowledgeSnapshot(profile, knowledge);
  const recentIds = [
    ...(options.excludeChallengeId ? [options.excludeChallengeId] : []),
    ...(knowledge.recentChallengeIds || []),
  ];
  const lastActivity = knowledge.recentActivityTypes?.[0];
  const historyRecords = Object.values(knowledge.wordHistory || {});

  const eligibleEntries = DISCOVERY_VOCABULARY_CATALOG.filter((entry) =>
    isEntryEligibleForSnapshot(entry, snapshot)
  );

  // Candidate queue built in adaptive priority order
  const candidates: Array<{
    entry: DiscoveryVocabularyEntry;
    variant: DiscoveryContextVariant;
    activity: SentenceActivityType;
  }> = [];

  // Optional explicit user activity focus (still respects learner eligibility & validation!)
  if (options.preferredActivity) {
    const pref = options.preferredActivity;
    const isDiscoveryPref =
      pref === 'contextual_discovery' || pref === 'visual_discovery';

    const pool = isDiscoveryPref
      ? eligibleEntries.filter((e) => !snapshot.masteredProductiveWordIds.has(e.wordId))
      : [
          ...historyRecords
            .map((r) => DISCOVERY_WORD_BY_ID[r.wordId])
            .filter((e): e is DiscoveryVocabularyEntry => Boolean(e) && isEntryEligibleForSnapshot(e, snapshot)),
          ...eligibleEntries,
        ];

    for (const entry of pool) {
      const rec = knowledge.wordHistory[entry.wordId];
      const variant = pickDistinctContextVariant(entry, rec?.seenContextIds);
      candidates.push({ entry, variant, activity: pref });
    }
  }

  // PRIORITY 1: Production Gap Bridging (Recognition-heavy learners who recognise words
  // but have not used them in sentence construction or original expression)
  const needsProductionRecords = historyRecords
    .filter(
      (r) =>
        STAGE_RANK[r.stage] >= STAGE_RANK.recognised &&
        r.productiveUses === 0 &&
        Boolean(DISCOVERY_WORD_BY_ID[r.wordId])
    )
    .sort((a, b) => STAGE_RANK[b.stage] - STAGE_RANK[a.stage]);

  const recognisedCount = historyRecords.filter(
    (r) => STAGE_RANK[r.stage] >= STAGE_RANK.recognised
  ).length;
  const totalProductiveDone =
    knowledge.sentenceConstructionsCompleted +
    knowledge.independentSentencesCompleted;
  const isRecognitionHeavy =
    needsProductionRecords.length >= 2 &&
    totalProductiveDone < Math.max(1, Math.floor(recognisedCount * 0.6));

  if (isRecognitionHeavy) {
    for (const rec of needsProductionRecords) {
      const entry = DISCOVERY_WORD_BY_ID[rec.wordId];
      if (!entry || !isEntryEligibleForSnapshot(entry, snapshot)) continue;
      const variant = pickDistinctContextVariant(entry, rec.seenContextIds);
      const preferredProductionActivity: SentenceActivityType =
        STAGE_RANK[rec.stage] >= STAGE_RANK.contextually_understood &&
        lastActivity !== 'independent_expression'
          ? 'independent_expression'
          : 'sentence_construction';
      candidates.push({ entry, variant, activity: preferredProductionActivity });
      candidates.push({
        entry,
        variant,
        activity:
          preferredProductionActivity === 'independent_expression'
            ? 'sentence_construction'
            : 'independent_expression',
      });
    }
  }

  // PRIORITY 2: Spaced Revisiting for misunderstood / due words in a NEW context
  const dueOrMistakeRecords = historyRecords
    .filter((r) => {
      const isDue = r.nextReviewAt > 0 && now >= r.nextReviewAt;
      const hasMistakes = r.mistakeCount >= 1 && r.stage !== 'productively_used';
      return (isDue || hasMistakes) && Boolean(DISCOVERY_WORD_BY_ID[r.wordId]);
    })
    .sort((a, b) => {
      // Highest priority: frequent mistakes, then most overdue
      if (b.mistakeCount !== a.mistakeCount) return b.mistakeCount - a.mistakeCount;
      return a.nextReviewAt - b.nextReviewAt;
    });

  for (const rec of dueOrMistakeRecords) {
    const entry = DISCOVERY_WORD_BY_ID[rec.wordId];
    if (!entry || !isEntryEligibleForSnapshot(entry, snapshot)) continue;
    const variant = pickDistinctContextVariant(entry, rec.seenContextIds);

    let revisitActivity: SentenceActivityType;
    if (rec.mistakeCount >= 1 || knowledge.contextualUnderstandingScore < 68) {
      revisitActivity =
        lastActivity === 'usage_recognition'
          ? 'contextual_recall'
          : 'usage_recognition';
    } else if (rec.productiveUses === 0) {
      revisitActivity =
        lastActivity === 'sentence_construction'
          ? 'independent_expression'
          : 'sentence_construction';
    } else {
      revisitActivity = 'contextual_recall';
    }
    candidates.push({ entry, variant, activity: revisitActivity });
  }

  // PRIORITY 3: Natural immediate "Discover -> Build" bridge for freshly discovered words
  // Especially for absolute beginners: right after spotting a new word's meaning,
  // immediately let them snap it together with a familiar lesson word!
  if (
    needsProductionRecords.length >= 1 &&
    (lastActivity === 'contextual_discovery' || lastActivity === 'visual_discovery')
  ) {
    const mostRecentDiscovered = [...needsProductionRecords].sort(
      (a, b) => b.lastSeenAt - a.lastSeenAt
    )[0];
    const entry = DISCOVERY_WORD_BY_ID[mostRecentDiscovered.wordId];
    if (entry && isEntryEligibleForSnapshot(entry, snapshot)) {
      const variant = pickDistinctContextVariant(
        entry,
        mostRecentDiscovered.seenContextIds
      );
      candidates.push({
        entry,
        variant,
        activity: 'sentence_construction',
      });
      candidates.push({
        entry,
        variant,
        activity: 'usage_recognition',
      });
    }
  }

  // PRIORITY 3.5 (Slow-Run Consolidation): Before piling on yet another brand-new word,
  // reinforce existing discovered words that have not reached productive mastery yet.
  if (needsProductionRecords.length >= 2) {
    const oldestUnmastered = [...needsProductionRecords].sort(
      (a, b) => a.lastSeenAt - b.lastSeenAt
    );
    for (const rec of oldestUnmastered) {
      const entry = DISCOVERY_WORD_BY_ID[rec.wordId];
      if (!entry || !isEntryEligibleForSnapshot(entry, snapshot)) continue;
      const variant = pickDistinctContextVariant(entry, rec.seenContextIds);
      const consolidateOrder: SentenceActivityType[] =
        lastActivity === 'sentence_construction'
          ? ['contextual_recall', 'usage_recognition', 'sentence_construction']
          : ['sentence_construction', 'contextual_recall', 'usage_recognition'];
      for (const act of consolidateOrder) {
        candidates.push({ entry, variant, activity: act });
      }
    }
  }

  // PRIORITY 4: Fresh 1-New-Word Contextual / Visual Discovery
  const undiscoveredEligible = eligibleEntries.filter(
    (entry) => !knowledge.wordHistory[entry.wordId]
  );

  for (const entry of undiscoveredEligible) {
    const discoveryActivity: SentenceActivityType =
      entry.supportsVisualDiscovery && lastActivity !== 'visual_discovery'
        ? historyRecords.length % 2 === 1
          ? 'visual_discovery'
          : 'contextual_discovery'
        : 'contextual_discovery';
    const altActivity: SentenceActivityType =
      discoveryActivity === 'visual_discovery'
        ? 'contextual_discovery'
        : 'visual_discovery';
    candidates.push({
      entry,
      variant: entry.contexts[0],
      activity: discoveryActivity,
    });
    candidates.push({
      entry,
      variant: entry.contexts[0],
      activity: altActivity,
    });
  }

  // PRIORITY 5: Varied active reinforcement across discovered words
  for (const entry of eligibleEntries) {
    const rec = knowledge.wordHistory[entry.wordId];
    const variant = pickDistinctContextVariant(entry, rec?.seenContextIds);
    const activities: SentenceActivityType[] = [
      'usage_recognition',
      'sentence_construction',
      'contextual_recall',
      'independent_expression',
    ];
    for (const act of activities) {
      if (act === lastActivity) continue;
      candidates.push({ entry, variant, activity: act });
    }
  }

  // Run every candidate through the strict 10-point validator
  for (const item of candidates) {
    const validated = buildChallengeFromCatalog(
      item.entry,
      item.variant,
      item.activity,
      snapshot,
      recentIds,
      randomFn
    );
    if (validated) {
      return validated;
    }
  }

  // Relax only recentChallengeIds if learner cycled through all eligible variants in one session
  for (const item of candidates) {
    const validated = buildChallengeFromCatalog(
      item.entry,
      item.variant,
      item.activity,
      snapshot,
      [],
      randomFn
    );
    if (validated) {
      return validated;
    }
  }

  // Guaranteed safe beginner fallback (Unit 1 foundation, always passes 10/10 validation)
  const safeEntry = DISCOVERY_VOCABULARY_CATALOG[0];
  const fallbackChallenge = buildChallengeFromCatalog(
    safeEntry,
    safeEntry.contexts[0],
    'contextual_discovery',
    snapshot,
    [],
    randomFn
  );
  if (!fallbackChallenge) {
    throw new Error('Failed to build validated contextual challenge.');
  }
  return fallbackChallenge;
}

export interface ChallengeOutcomeInput {
  isCorrect: boolean;
  usedHint?: boolean;
  revealedWithoutGuessing?: boolean;
  originalSentenceSubmitted?: string;
  originalFeedbackSummary?: string;
  naturalModel?: string;
  now?: number;
}

function advanceWordStage(
  record: LearnerWordHistoryRecord,
  activityType: SentenceActivityType,
  outcome: ChallengeOutcomeInput
): WordAcquisitionState {
  // Never penalize or downgrade harshly; simply avoid premature promotion
  if (outcome.revealedWithoutGuessing || !outcome.isCorrect) {
    return record.stage;
  }

  const currentRank = STAGE_RANK[record.stage];
  let nextStage: WordAcquisitionState = record.stage;

  if (
    activityType === 'contextual_discovery' ||
    activityType === 'visual_discovery'
  ) {
    // First accurate discovery promotes encountered -> recognised (NEVER straight to mastery)
    if (currentRank < STAGE_RANK.recognised) {
      nextStage = 'recognised';
    } else if (
      currentRank === STAGE_RANK.recognised &&
      !outcome.usedHint &&
      record.seenContextIds.length >= 2
    ) {
      nextStage = 'contextually_understood';
    }
  } else if (activityType === 'usage_recognition') {
    if (currentRank < STAGE_RANK.contextually_understood) {
      nextStage = 'contextually_understood';
    } else if (
      currentRank === STAGE_RANK.contextually_understood &&
      record.seenContextIds.length >= 2 &&
      record.contextualHits >= 2
    ) {
      nextStage = 'receptively_understood';
    }
  } else if (activityType === 'contextual_recall') {
    if (currentRank < STAGE_RANK.contextually_understood) {
      nextStage = 'contextually_understood';
    } else if (
      currentRank < STAGE_RANK.receptively_understood &&
      (record.seenContextIds.length >= 2 || record.receptiveHits >= 2)
    ) {
      nextStage = 'receptively_understood';
    }
  } else if (
    activityType === 'sentence_construction' ||
    activityType === 'independent_expression'
  ) {
    // Productive mastery requires both prior grounding (or >= 2 encounters) AND productive use
    const hasGrounding =
      record.contextualHits + record.receptiveHits >= 1 ||
      record.recognitionHits >= 1 ||
      record.encounters >= 2;

    if (hasGrounding && record.productiveUses >= 1) {
      nextStage = 'productively_used';
    } else if (currentRank < STAGE_RANK.contextually_understood) {
      nextStage = 'contextually_understood';
    }
  }

  return nextStage;
}

function computeNextReviewDelayMs(
  stage: WordAcquisitionState,
  isCorrect: boolean,
  revealedWithoutGuessing: boolean
): number {
  if (revealedWithoutGuessing) return 3 * MINUTE_MS;
  if (!isCorrect) return 2 * MINUTE_MS;
  switch (stage) {
    case 'encountered':
      return 5 * MINUTE_MS;
    case 'recognised':
      return 15 * MINUTE_MS;
    case 'contextually_understood':
      return 4 * HOUR_MS;
    case 'receptively_understood':
      return 24 * HOUR_MS;
    case 'productively_used':
      return 72 * HOUR_MS;
  }
}

/**
 * Records a learner's attempt cleanly into their separated knowledge profile,
 * updating 5-stage mastery, spaced review schedule, contextual/retention metrics,
 * and adaptive proficiency tier.
 */
export function recordChallengeOutcome(
  profile: LearnerProfile,
  knowledge: LearnerSentenceKnowledgeProfile,
  challenge: StructuredContextualChallenge,
  outcome: ChallengeOutcomeInput
): { updatedKnowledge: LearnerSentenceKnowledgeProfile; xpEarned: number } {
  const now = outcome.now ?? Date.now();
  const prevRecord = knowledge.wordHistory[challenge.targetWordId];

  const seenContextIds = Array.from(
    new Set([...(prevRecord?.seenContextIds || []), challenge.contextId])
  ).slice(-12);

  const isProductiveActivity =
    challenge.activityType === 'sentence_construction' ||
    challenge.activityType === 'independent_expression';
  const isContextualActivity =
    challenge.activityType === 'usage_recognition' ||
    challenge.activityType === 'contextual_recall';

  const draftRecord: LearnerWordHistoryRecord = {
    wordId: challenge.targetWordId,
    japanese: challenge.targetVocabulary,
    reading: challenge.reading,
    romaji: challenge.romaji,
    meaning: challenge.meaning,
    stage: prevRecord?.stage || 'encountered',
    encounters: (prevRecord?.encounters || 0) + 1,
    recognitionHits:
      (prevRecord?.recognitionHits || 0) +
      (outcome.isCorrect &&
      !outcome.revealedWithoutGuessing &&
      (challenge.activityType === 'contextual_discovery' ||
        challenge.activityType === 'visual_discovery')
        ? 1
        : 0),
    contextualHits:
      (prevRecord?.contextualHits || 0) +
      (outcome.isCorrect && isContextualActivity ? 1 : 0),
    receptiveHits:
      (prevRecord?.receptiveHits || 0) +
      (outcome.isCorrect && challenge.activityType === 'contextual_recall' ? 1 : 0),
    productiveUses:
      (prevRecord?.productiveUses || 0) +
      (outcome.isCorrect && isProductiveActivity ? 1 : 0),
    mistakeCount:
      (prevRecord?.mistakeCount || 0) +
      (!outcome.isCorrect && !outcome.revealedWithoutGuessing ? 1 : 0),
    hintCount: (prevRecord?.hintCount || 0) + (outcome.usedHint ? 1 : 0),
    seenContextIds,
    lastSeenAt: now,
    nextReviewAt: now,
  };

  draftRecord.stage = advanceWordStage(
    draftRecord,
    challenge.activityType,
    outcome
  );
  draftRecord.nextReviewAt =
    now +
    computeNextReviewDelayMs(
      draftRecord.stage,
      outcome.isCorrect,
      Boolean(outcome.revealedWithoutGuessing)
    );

  const nextWordHistory: Record<string, LearnerWordHistoryRecord> = {
    ...knowledge.wordHistory,
    [challenge.targetWordId]: draftRecord,
  };

  const allRecords = Object.values(nextWordHistory);
  const totalSuccessHits = allRecords.reduce(
    (sum, r) =>
      sum + r.recognitionHits + r.contextualHits + r.receptiveHits + r.productiveUses,
    0
  );
  const totalMistakes = allRecords.reduce((sum, r) => sum + r.mistakeCount, 0);
  const contextualUnderstandingScore =
    totalSuccessHits + totalMistakes > 0
      ? Math.round((totalSuccessHits / (totalSuccessHits + totalMistakes)) * 100)
      : knowledge.contextualUnderstandingScore;

  const retainedCount = allRecords.filter(
    (r) => STAGE_RANK[r.stage] >= STAGE_RANK.contextually_understood
  ).length;
  const retentionScore =
    allRecords.length > 0
      ? Math.round(
          ((retainedCount +
            allRecords.filter((r) => r.productiveUses > 0).length * 0.5) /
            Math.max(1, allRecords.length)) *
            100
        )
      : 0;

  let originalSentencesLog = [...(knowledge.originalSentencesLog || [])];
  if (
    challenge.activityType === 'independent_expression' &&
    outcome.originalSentenceSubmitted?.trim()
  ) {
    const newEntry: OriginalSentenceEntry = {
      id: `orig-${now}`,
      japanese: outcome.originalSentenceSubmitted.trim().slice(0, 200),
      targetWordId: challenge.targetWordId,
      targetWord: challenge.targetVocabulary,
      feedbackSummary: (outcome.originalFeedbackSummary || '').slice(0, 240),
      naturalModel: (
        outcome.naturalModel || challenge.exampleSentenceJp
      ).slice(0, 200),
      createdAt: now,
    };
    originalSentencesLog = [newEntry, ...originalSentencesLog].slice(0, 30);
  }

  const curriculumGrammar = deriveCurriculumGrammarAndStructures(profile);
  const draftKnowledge: LearnerSentenceKnowledgeProfile = {
    ...knowledge,
    wordHistory: nextWordHistory,
    knownGrammarIds: Array.from(
      new Set([
        ...curriculumGrammar.knownGrammarIds,
        ...(knowledge.knownGrammarIds || []),
      ])
    ),
    familiarStructures: Array.from(
      new Set([
        ...curriculumGrammar.familiarStructures,
        ...(knowledge.familiarStructures || []),
      ])
    ),
    recentChallengeIds: [
      challenge.challengeId,
      ...(knowledge.recentChallengeIds || []).filter(
        (id) => id !== challenge.challengeId
      ),
    ].slice(0, 40),
    recentActivityTypes: [
      challenge.activityType,
      ...(knowledge.recentActivityTypes || []),
    ].slice(0, 20),
    sentenceConstructionsCompleted:
      knowledge.sentenceConstructionsCompleted +
      (outcome.isCorrect && challenge.activityType === 'sentence_construction'
        ? 1
        : 0),
    independentSentencesCompleted:
      knowledge.independentSentencesCompleted +
      (outcome.isCorrect && challenge.activityType === 'independent_expression'
        ? 1
        : 0),
    contextualUnderstandingScore: Math.max(
      0,
      Math.min(100, contextualUnderstandingScore)
    ),
    retentionScore: Math.max(0, Math.min(100, retentionScore)),
    totalAttempts: (knowledge.totalAttempts || 0) + 1,
    originalSentencesLog,
    updatedAtMs: now,
  };

  draftKnowledge.adaptiveLevel = computeAdaptiveLevel(profile, draftKnowledge);

  const xpEarned = outcome.revealedWithoutGuessing
    ? 5
    : outcome.isCorrect
      ? isProductiveActivity
        ? 15
        : 10
      : 4;

  return {
    updatedKnowledge: draftKnowledge,
    xpEarned,
  };
}

export function computeKnowledgeProgressSummary(
  profile: LearnerProfile,
  knowledge: LearnerSentenceKnowledgeProfile,
  now: number = Date.now()
): KnowledgeProgressSummary {
  const records = Object.values(knowledge.wordHistory || {});
  const adaptiveLevel = computeAdaptiveLevel(profile, knowledge);
  const adaptiveLevelLabel =
    adaptiveLevel === 'advanced'
      ? 'Independent Expression'
      : adaptiveLevel === 'developing'
        ? 'Developing Context'
        : 'Guided Discovery';

  const wordsDiscovered = records.length;
  const wordsRecognised = records.filter(
    (r) => STAGE_RANK[r.stage] >= STAGE_RANK.recognised
  ).length;
  const wordsContextuallyUnderstood = records.filter(
    (r) => STAGE_RANK[r.stage] >= STAGE_RANK.contextually_understood
  ).length;
  const wordsReceptivelyUnderstood = records.filter(
    (r) => STAGE_RANK[r.stage] >= STAGE_RANK.receptively_understood
  ).length;
  const wordsProductivelyUsed = records.filter(
    (r) => r.stage === 'productively_used'
  ).length;

  const dueForRevisitCount = records.filter(
    (r) => (r.nextReviewAt > 0 && now >= r.nextReviewAt) || r.mistakeCount >= 1
  ).length;
  const needsProductionCount = records.filter(
    (r) => STAGE_RANK[r.stage] >= STAGE_RANK.recognised && r.productiveUses === 0
  ).length;

  return {
    adaptiveLevel,
    adaptiveLevelLabel,
    wordsDiscovered,
    wordsRecognised,
    wordsContextuallyUnderstood,
    wordsReceptivelyUnderstood,
    wordsProductivelyUsed,
    sentenceConstructionsCompleted: knowledge.sentenceConstructionsCompleted || 0,
    independentSentencesCompleted: knowledge.independentSentencesCompleted || 0,
    contextualUnderstandingScore: knowledge.contextualUnderstandingScore || 0,
    retentionScore: knowledge.retentionScore || 0,
    dueForRevisitCount,
    needsProductionCount,
  };
}
