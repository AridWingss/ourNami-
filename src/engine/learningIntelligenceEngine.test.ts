import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_LANGUAGE_SKILL_IDS,
  buildThreeLevelFeedback,
  computeHonestMasteryStatus,
  computeRealLearningOutcomes,
  computeRetrievability,
  createInitialLearnerIntelligence,
  getEffectiveRetrievability,
  prioritizeLearningAttention,
  recordLearningInteraction,
  selectNextAdaptiveActivity,
} from './learningIntelligenceEngine';
import {
  extractKnowledgeIdsFromSentence,
  getConnectedSentencesForKnownWords,
  getRelatedConfusables,
} from './knowledgeGraph';

const DAY_MS = 24 * 60 * 60 * 1000;

test('Honest initial state never fabricates ability or durable mastery', () => {
  const initial = createInitialLearnerIntelligence({
    targetLanguage: 'ja',
    masteredWordIds: ['w-konnichiwa', 'w-mizu'],
  });

  // All 9 separate skills exist and start at 0 evidence / 0 ability
  assert.equal(ALL_LANGUAGE_SKILL_IDS.length, 9);
  for (const skillId of ALL_LANGUAGE_SKILL_IDS) {
    assert.equal(initial.skills[skillId].evidenceCount, 0);
    assert.equal(initial.skills[skillId].estimatedAbility, 0);
  }

  // Hydrated words start strictly as fragile (never durable_mastery without evidence)
  assert.equal(initial.knowledgeMemory['w-mizu'].masteryStatus, 'fragile');
  assert.equal(initial.knowledgeMemory['w-mizu'].production.attempts, 0);
});

test('1 MCQ recognition NEVER awards durable_mastery and NEVER inflates sentence_construction or independent_expression', () => {
  const t0 = 1_700_000_000_000;
  let state = createInitialLearnerIntelligence({ targetLanguage: 'ja' }, t0);

  const res = recordLearningInteraction(state, {
    section: 'learning',
    knowledgeIds: ['w-mizu'],
    primarySkill: 'vocabulary',
    secondarySkills: ['reading'],
    exerciseType: 'meaning_recognition',
    learnerResponse: 'water',
    expectedResponse: 'みず',
    outcome: 'correct',
    isIndependent: true,
    hintUsed: false,
    timestamp: t0,
    contextId: 'u1-quiz-water',
  });
  state = res.nextState;

  const water = state.knowledgeMemory['w-mizu'];
  assert.notEqual(water.masteryStatus, 'durable_mastery');
  assert.notEqual(water.masteryStatus, 'reliable');
  assert.equal(water.recognition.attempts, 1);
  assert.equal(water.production.attempts, 0);

  // Strict 9-skill separation: vocabulary updated, production skills untouched!
  assert.ok(state.skills.vocabulary.evidenceCount === 1);
  assert.equal(state.skills.sentence_construction.evidenceCount, 0);
  assert.equal(state.skills.sentence_construction.estimatedAbility, 0);
  assert.equal(state.skills.independent_expression.evidenceCount, 0);
  assert.equal(state.skills.listening.evidenceCount, 0);
});

test('7D durable mastery requires multi-dimensional independent evidence + FSRS stability, and honestly decays over elapsed time', () => {
  const t0 = 1_700_000_000_000;
  let state = createInitialLearnerIntelligence({ targetLanguage: 'ja' }, t0);

  // Day 0: recognition + listening
  state = recordLearningInteraction(state, {
    section: 'learning',
    knowledgeIds: ['w-mizu'],
    primarySkill: 'vocabulary',
    exerciseType: 'meaning_recognition',
    learnerResponse: 'みず',
    expectedResponse: 'みず',
    outcome: 'correct',
    isIndependent: true,
    timestamp: t0,
    contextId: 'u1-water-rec',
  }).nextState;

  state = recordLearningInteraction(state, {
    section: 'listening',
    knowledgeIds: ['w-mizu'],
    primarySkill: 'listening',
    exerciseType: 'listening_based_recall',
    learnerResponse: 'みず',
    expectedResponse: 'みず',
    outcome: 'correct',
    isIndependent: true,
    timestamp: t0 + DAY_MS,
    contextId: 'practice-listen-water',
  }).nextState;

  // Day 3: independent sentence production in new context
  state = recordLearningInteraction(state, {
    section: 'sentence_formation',
    knowledgeIds: ['w-mizu'],
    primarySkill: 'sentence_construction',
    exerciseType: 'sentence_creation',
    learnerResponse: 'みずをください',
    expectedResponse: 'みずをください',
    outcome: 'correct',
    isIndependent: true,
    timestamp: t0 + 3 * DAY_MS,
    contextId: 'sf-cafe-water',
  }).nextState;

  // Day 6: delayed independent recall in conversation context
  state = recordLearningInteraction(state, {
    section: 'conversation',
    knowledgeIds: ['w-mizu'],
    primarySkill: 'conversation',
    exerciseType: 'conversation_application',
    learnerResponse: 'みずをください',
    expectedResponse: 'みずをください',
    outcome: 'correct',
    isIndependent: true,
    timestamp: t0 + 6 * DAY_MS,
    contextId: 'conv-cafe-order',
  }).nextState;

  const water = state.knowledgeMemory['w-mizu'];
  assert.equal(
    computeHonestMasteryStatus(water, t0 + 6 * DAY_MS),
    'durable_mastery'
  );
  assert.ok(water.retention.stabilityDays >= 4.0);
  assert.ok(water.appliedContextIds.length >= 2);

  // Fast-forward 90 days with no review -> retrievability drops and mastery honestly decays!
  const farFuture = t0 + 96 * DAY_MS;
  const decayedR = getEffectiveRetrievability(water, farFuture);
  assert.ok(decayedR < 0.7);
  assert.notEqual(
    computeHonestMasteryStatus(water, farFuture),
    'durable_mastery'
  );
});

test('Mistake Intelligence strictly separates observed (1) -> hypothesis (2 / cross-section) -> supported_diagnosis (3+ multi-format) -> resolved', () => {
  const t0 = 1_700_000_000_000;
  let state = createInitialLearnerIntelligence({ targetLanguage: 'ja' }, t0);

  // 1st particle slip in Learning -> strictly "observed" with noisePossible = true
  const r1 = recordLearningInteraction(state, {
    section: 'learning',
    knowledgeIds: ['w-mizu', 'particle-o'],
    primarySkill: 'grammar',
    exerciseType: 'particle_practice',
    learnerResponse: 'みずはください',
    expectedResponse: 'みずをください',
    outcome: 'incorrect',
    timestamp: t0,
    contextId: 'u1-particle-1',
  });
  state = r1.nextState;
  assert.equal(state.mistakePatterns['particle_error'].stage, 'observed');
  assert.equal(state.mistakePatterns['particle_error'].noisePossible, true);

  // 2nd particle slip in Sentence Formation -> promotes to "hypothesis" (cross-section)
  const r2 = recordLearningInteraction(state, {
    section: 'sentence_formation',
    knowledgeIds: ['w-ocha', 'particle-o'],
    primarySkill: 'sentence_construction',
    exerciseType: 'sentence_reconstruction',
    learnerResponse: 'おちゃください',
    expectedResponse: 'おちゃをください',
    outcome: 'incorrect',
    timestamp: t0 + 60_000,
    contextId: 'sf-tea-2',
  });
  state = r2.nextState;
  assert.equal(state.mistakePatterns['particle_error'].stage, 'hypothesis');
  assert.equal(r2.feedback.isRecurringPattern, true);

  // 3rd particle slip across another format -> promotes to "supported_diagnosis"
  const r3 = recordLearningInteraction(state, {
    section: 'practice',
    knowledgeIds: ['w-kohi', 'particle-o'],
    primarySkill: 'grammar',
    exerciseType: 'error_correction',
    learnerResponse: 'コーヒーがください',
    expectedResponse: 'コーヒーをください',
    outcome: 'incorrect',
    timestamp: t0 + 120_000,
    contextId: 'practice-coffee-3',
  });
  state = r3.nextState;
  assert.equal(
    state.mistakePatterns['particle_error'].stage,
    'supported_diagnosis'
  );
  assert.equal(state.mistakePatterns['particle_error'].noisePossible, false);

  // Verification activity must be DIFFERENT from the last failed format
  const verificationType =
    state.mistakePatterns['particle_error'].verificationActivityType;
  assert.notEqual(verificationType, 'error_correction');

  // Subsequent independent success in verification activity resolves the diagnosis!
  const r4 = recordLearningInteraction(state, {
    section: 'practice',
    knowledgeIds: ['w-mizu', 'particle-o'],
    primarySkill: 'grammar',
    exerciseType: verificationType,
    learnerResponse: 'みずをください',
    expectedResponse: 'みずをください',
    outcome: 'correct',
    isIndependent: true,
    hintUsed: false,
    timestamp: t0 + 180_000,
    contextId: 'verify-particle-pass',
  });
  state = r4.nextState;
  assert.equal(state.mistakePatterns['particle_error'].reassessmentPassed, true);
  assert.equal(r4.event.improvedAfterPreviousError, true);

  const outcomes = computeRealLearningOutcomes(state, t0 + 180_000);
  assert.equal(outcomes.recurringMistakesResolved, 1);
  assert.equal(outcomes.activeSupportedDiagnoses, 0);
});

test('Contrasting learners receive genuinely different adaptive learning paths', () => {
  const t0 = 1_700_000_000_000;

  // LEARNER A: Strong vocabulary recognition, weak/untested sentence construction
  let learnerA = createInitialLearnerIntelligence({ targetLanguage: 'ja' }, t0);
  for (const word of [
    { id: 'w-mizu', jp: 'みず' },
    { id: 'w-ocha', jp: 'おちゃ' },
    { id: 'w-kudasai', jp: 'ください' },
    { id: 'w-konnichiwa', jp: 'こんにちは' },
  ]) {
    learnerA = recordLearningInteraction(learnerA, {
      section: 'learning',
      knowledgeIds: [word.id],
      primarySkill: 'vocabulary',
      exerciseType: 'meaning_recognition',
      learnerResponse: word.jp,
      expectedResponse: word.jp,
      outcome: 'correct',
      isIndependent: true,
      timestamp: t0,
      contextId: `u1-${word.id}`,
    }).nextState;
    learnerA = recordLearningInteraction(learnerA, {
      section: 'practice',
      knowledgeIds: [word.id],
      primarySkill: 'vocabulary',
      exerciseType: 'meaning_recognition',
      learnerResponse: word.jp,
      expectedResponse: word.jp,
      outcome: 'correct',
      isIndependent: true,
      timestamp: t0 + 10_000,
      contextId: `p1-${word.id}`,
    }).nextState;
  }

  const nextForA = selectNextAdaptiveActivity(learnerA, null, t0 + 20_000);
  assert.equal(nextForA.reasonType, 'recognition_production_gap');
  assert.ok(
    nextForA.targetDestination === 'practice_build' ||
      nextForA.targetDestination === 'sentence_formation'
  );

  // LEARNER B: Practiced both words & sentences cleanly, then returned 12 days later with fading memory
  let learnerB = createInitialLearnerIntelligence({ targetLanguage: 'ja' }, t0);
  learnerB = recordLearningInteraction(learnerB, {
    section: 'sentence_formation',
    knowledgeIds: ['w-mizu', 'w-kudasai'],
    primarySkill: 'sentence_construction',
    exerciseType: 'sentence_creation',
    learnerResponse: 'みずをください',
    expectedResponse: 'みずをください',
    outcome: 'correct',
    isIndependent: true,
    timestamp: t0,
    contextId: 'sf-b-1',
  }).nextState;
  learnerB = recordLearningInteraction(learnerB, {
    section: 'practice',
    knowledgeIds: ['w-mizu'],
    primarySkill: 'vocabulary',
    exerciseType: 'independent_vocabulary_recall',
    learnerResponse: 'みず',
    expectedResponse: 'みず',
    outcome: 'correct',
    isIndependent: true,
    timestamp: t0 + 1000,
    contextId: 'rec-b-1',
  }).nextState;

  const twelveDaysLater = t0 + 12 * DAY_MS;
  const nextForB = selectNextAdaptiveActivity(learnerB, null, twelveDaysLater);
  assert.equal(nextForB.reasonType, 'fading_retention');
  assert.ok(nextForB.focusKnowledgeIds.includes('w-mizu'));

  // Verify the two learners get completely different adaptive guidance!
  assert.notEqual(nextForA.reasonType, nextForB.reasonType);
});

test('Knowledge Graph links words, particles, confusables, and sentence prerequisites accurately', () => {
  const extracted = extractKnowledgeIdsFromSentence('みずをください');
  assert.ok(extracted.includes('w-mizu'));
  assert.ok(extracted.includes('particle-o'));
  assert.ok(extracted.includes('w-kudasai'));

  const confusables = getRelatedConfusables('w-mizu');
  assert.ok(confusables.some((c) => c.id === 'w-ocha'));

  const connected = getConnectedSentencesForKnownWords([
    'w-mizu',
    'particle-o',
    'w-kudasai',
  ]);
  assert.ok(connected.length >= 1);
  assert.ok(connected.some((s) => s.japanese.includes('みず')));
});

test('FSRS retrievability curve and 3-level feedback always include Romaji', () => {
  assert.equal(computeRetrievability(2, 0), 1);
  assert.ok(computeRetrievability(2, 2) <= 0.91 && computeRetrievability(2, 2) >= 0.89);
  assert.ok(computeRetrievability(2, 20) < 0.5);

  const feedback = buildThreeLevelFeedback({
    learnerResponse: 'みずください',
    expectedResponse: 'みずをください',
    expectedMeaning: 'Water, please',
    mistakeCategories: ['particle_error'],
    isRecurringPattern: true,
    outcome: 'incorrect',
  });
  assert.ok(feedback.level1Correction.toLowerCase().includes('mizu'));
  assert.ok(feedback.level2Explanation.includes('Recurring pattern'));
  assert.ok(feedback.level3RetryPrompt.toLowerCase().includes('mizu'));
});

test('Adaptive Attention variety guard lowers priority on just-practiced focus so learner is never over-drilled', () => {
  const t0 = 1_700_000_000_000;
  let state = createInitialLearnerIntelligence({ targetLanguage: 'ja' }, t0);
  // Create a supported diagnosis on particle_error
  for (let i = 0; i < 3; i++) {
    state = recordLearningInteraction(state, {
      section: i === 0 ? 'learning' : 'practice',
      knowledgeIds: ['w-mizu', 'particle-o'],
      primarySkill: 'grammar',
      exerciseType: i === 0 ? 'particle_practice' : 'sentence_reconstruction',
      learnerResponse: 'みずください',
      expectedResponse: 'みずをください',
      outcome: 'incorrect',
      timestamp: t0 + i * 1000,
      contextId: `ctx-${i}`,
    }).nextState;
  }

  const beforeCooldown = prioritizeLearningAttention(state, null, t0 + 5000);
  const topScoreBefore = beforeCooldown.find(
    (t) => t.id === 'blocking:particle_error'
  )!.priorityScore;

  const afterCooldown = prioritizeLearningAttention(
    {
      ...state,
      lastAdaptiveFocusId: 'blocking:particle_error',
      lastAdaptiveFocusAt: t0 + 4000,
    },
    null,
    t0 + 5000
  );
  const topScoreAfter = afterCooldown.find(
    (t) => t.id === 'blocking:particle_error'
  )!.priorityScore;

  assert.ok(topScoreAfter < topScoreBefore);
});
