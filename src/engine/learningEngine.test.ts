import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialProfile,
  detectReusedExpressions,
  recordTurnEvidence,
  selectContextualReviewItems,
  evaluateContextualRetrieval,
  computeAcquisitionSummary,
  analyzeConnectedSpeech,
  sanitizeJapaneseForSpeech,
  scrambleTilesAntiCheat,
  verifySpokenOrTypedRecall,
  calculateLessonRewards,
  getLearnerLevelInfo,
  getSimpleUnitChatStarter,
  buildUnitVocabularyChatResponse,
  getVoiceDiscoveryBridgesForUnit,
  NAMI_ULTIMATE_VOICE,
  NAMI_UNIVERSAL_VOICE_PRESETS,
  extractJapaneseMorae,
  synthesizeUniversalNamiWavBase64,
  matchSpokenInputToNamiVocab,
  KANA_SOUND_CHART,
  PRACTICE_SENTENCE_CHALLENGES,
  enqueueMissedStepForReview,
  UNIT_SENTENCE_FORMATION_DECK,
  getSentenceFormationDeckForUnit,
  evaluateSentenceFormationAttempt,
  getEnrichedUnitStepsForSession,
  GRAMMAR_CONTEXT_CARDS,
  getGrammarContextCardById,
  getGrammarContextCardsForUnit,
  shouldAutoSpeakSentencePrompt,
  getAutoSpeakTextForPlayableStep,
  buildSentenceDrillQueueForUnit,
} from './learningEngine';
import {
  CEFR_JLPT_CURRICULUM_OUTLINE,
  PRESET_AI_PIPELINE_LESSONS,
  A1_PILOT_CURRICULUM_LESSONS,
  reviewJapaneseSentence,
  validateJapaneseLessonQuality,
  convertStructuredLessonToPlayableUnit,
  evaluateOpenEndedJapaneseResponse,
  computeConfigurableSrsIntervalHours,
  getAdaptiveCurriculumRecommendation,
} from './contentPipeline';
import { JAPANESE_UNITS } from '../data/languageCatalog';

test('Practice Hub essentials: Kana Sound Chart, Sentence Builder challenges, and smart Mistake Re-Queueing', () => {
  // 1. Kana chart covers both Hiragana and Katakana linked to unit words
  assert.ok(KANA_SOUND_CHART.length >= 16);
  assert.ok(KANA_SOUND_CHART.some((k) => k.script === 'hiragana' && k.kana === 'こ'));
  assert.ok(KANA_SOUND_CHART.some((k) => k.script === 'katakana' && k.kana === 'コ'));

  // 2. Sentence builder challenges cover Units 1-10 and have non-empty tiles & solution orders
  assert.ok(PRACTICE_SENTENCE_CHALLENGES.length >= 10);
  for (const ch of PRACTICE_SENTENCE_CHALLENGES) {
    assert.ok(ch.tiles.length >= ch.correctTileIds.length);
    assert.ok(ch.targetJapanese.length > 0);
  }

  // 3. enqueueMissedStepForReview appends a missed step once at the end of the lesson queue
  const baseSteps = JAPANESE_UNITS[0].steps;
  const missedStep = baseSteps[1];
  const firstEnqueue = enqueueMissedStepForReview(baseSteps, missedStep, []);
  assert.equal(firstEnqueue.updatedQueue.length, baseSteps.length + 1);
  assert.equal(
    firstEnqueue.updatedQueue[firstEnqueue.updatedQueue.length - 1].id,
    `${missedStep.id}-retry`
  );

  // Calling again for the same missed step does not duplicate it infinitely
  const secondEnqueue = enqueueMissedStepForReview(
    firstEnqueue.updatedQueue,
    missedStep,
    firstEnqueue.updatedRequeuedIds
  );
  assert.equal(secondEnqueue.updatedQueue.length, firstEnqueue.updatedQueue.length);
});

test('createInitialProfile defaults to Japanese (ja) with gamification & unit progression state', () => {
  const defaultProfile = createInitialProfile();
  assert.equal(defaultProfile.targetLanguage, 'ja');
  assert.equal(defaultProfile.hasCompletedOnboarding, true);
  assert.equal(defaultProfile.hearts, 5);
  assert.deepEqual(defaultProfile.unlockedUnitIds, ['unit-1-basics']);
  assert.ok(defaultProfile.expressions.length >= 5);
  assert.equal(JAPANESE_UNITS.length, 10);
  assert.ok(JAPANESE_UNITS[0].wordsTaught.length >= 4);
  assert.equal(JAPANESE_UNITS[0].steps[0].type, 'new_word');
  // Pure teaching card has no giveaway options on the same screen
  assert.equal(Boolean(JAPANESE_UNITS[0].steps[0].options?.length), false);
});

test('cumulative Japanese curriculum: teaches 1 word at a time, practices each word before short connected phrases, and reuses earlier units', () => {
  for (let i = 0; i < JAPANESE_UNITS.length; i++) {
    const unit = JAPANESE_UNITS[i];
    assert.equal(unit.steps.length, 11, `Unit ${unit.unitNumber} should have 11 smooth steps`);
    assert.ok(unit.connectsWithSummary.length > 5);
    if (i > 0) {
      assert.ok(
        unit.connectedUnitNumbers.length >= 1,
        `Unit ${unit.unitNumber} must connect to previous units`
      );
      const reusesEarlierUnit = unit.steps.some(
        (s) =>
          s.wordTiles?.some((t) => t.fromUnit && t.fromUnit < unit.unitNumber) ||
          s.matchPairs?.some((m) => m.fromUnit && m.fromUnit < unit.unitNumber) ||
          s.wordBreakdown?.some((wb) => wb.fromUnit && wb.fromUnit < unit.unitNumber)
      );
      assert.equal(
        reusesEarlierUnit,
        true,
        `Unit ${unit.unitNumber} must reuse words from earlier units`
      );
    }
    for (let sIdx = 0; sIdx < unit.steps.length; sIdx++) {
      const step = unit.steps[sIdx];
      assert.ok(step.audioText.length > 0, `Step ${step.id} must have audioText for instant voice`);
      if (step.type === 'new_word') {
        assert.ok(step.newWordCard, `Step ${step.id} must have a single newWordCard`);
        assert.equal(
          step.wordBreakdown?.length,
          1,
          `Step ${step.id} must teach ONE single word at a time`
        );
        const nextStep = unit.steps[sIdx + 1];
        assert.equal(
          nextStep?.type,
          'recall_pick',
          `New word step ${step.id} must be immediately followed by a recall_pick quiz for that word`
        );
      }
      if (step.type === 'word_tiles') {
        assert.ok(
          (step.correctTileIds?.length || 0) >= 3 &&
            (step.correctTileIds?.length || 0) <= 6,
          `Sentence step ${step.id} must be a grammatically complete 3-6 tile sentence including particles`
        );
      }
    }
  }
});

test('anti-cheat: recall_pick quiz steps never leak the answer in option sublabels before checking', () => {
  for (const unit of JAPANESE_UNITS) {
    for (const step of unit.steps) {
      if (step.type === 'recall_pick' && step.options) {
        for (const opt of step.options) {
          // If the prompt asks for an English word (e.g. "Water"), no option label/sublabel may contain the English prompt
          const promptLower = step.englishPrompt.toLowerCase();
          const combinedVisible = `${opt.label} ${opt.sublabel || ''}`.toLowerCase();
          if (!/[\u3040-\u30ff\u4e00-\u9faf]/.test(step.englishPrompt)) {
            assert.ok(
              !combinedVisible.includes(promptLower),
              `Step ${step.id} leaked English prompt "${step.englishPrompt}" in option "${combinedVisible}"`
            );
          }
        }
      }
    }
  }
});

test('sanitizeJapaneseForSpeech strips parenthetical English/Romaji notes so TTS speaks pure Japanese', () => {
  const cleaned = sanitizeJapaneseForSpeech('こんにちは (Konnichiwa) — みずをください (Water please)');
  assert.ok(cleaned.includes('こんにちは'));
  assert.ok(cleaned.includes('みずをください'));
  assert.ok(!cleaned.includes('Konnichiwa'));
  assert.ok(!cleaned.includes('Water'));
});

test('scrambleTilesAntiCheat deterministically scrambles tiles so they never match solution order', () => {
  const tiles = [
    { id: 't1', jp: 'こんにちは' },
    { id: 't2', jp: 'みずを' },
    { id: 't3', jp: 'ください' },
    { id: 't4', jp: 'おちゃを' },
  ];
  const scrambled = scrambleTilesAntiCheat(tiles, ['t1', 't2', 't3']);
  assert.equal(scrambled.length, 4);
  const firstThreeIds = scrambled.slice(0, 3).map((t) => t.id);
  assert.notDeepEqual(firstThreeIds, ['t1', 't2', 't3']);
});

test('verifySpokenOrTypedRecall blocks sub-second empty clicks and validates Romaji/Japanese recall', () => {
  const silentAttempt = verifySpokenOrTypedRecall({
    userTranscript: 'こんにちは',
    recordingDurationMs: 250, // too short (< 800ms anti-cheat threshold)
    expectedJapanese: 'こんにちは、みずをください',
    expectedRomaji: 'Konnichiwa, mizu o kudasai',
    acceptableKeywords: ['こんにちは', 'みず', 'ください', 'konnichiwa', 'mizu', 'kudasai'],
    isVoiceRecording: true,
  });
  assert.equal(silentAttempt.passed, false);

  const validTypedRecall = verifySpokenOrTypedRecall({
    userTranscript: 'Konnichiwa mizu o kudasai',
    recordingDurationMs: 0,
    expectedJapanese: 'こんにちは、みずをください',
    expectedRomaji: 'Konnichiwa, mizu o kudasai',
    acceptableKeywords: ['こんにちは', 'みず', 'ください', 'konnichiwa', 'mizu', 'kudasai'],
    isVoiceRecording: false,
  });
  assert.equal(validTypedRecall.passed, true);
  assert.equal(validTypedRecall.similarityScore, 1);
});

test('calculateLessonRewards and getLearnerLevelInfo compute XP bonuses and level progression', () => {
  const rewards = calculateLessonRewards({
    unitBaseXp: 50,
    totalSteps: 8,
    firstTryCorrectCount: 8,
    maxCombo: 5,
    previousTotalXp: 0,
  });
  assert.equal(rewards.accuracyPercent, 100);
  assert.ok(rewards.totalXpEarned > 50);

  const levelInfo = getLearnerLevelInfo(150);
  assert.ok(levelInfo.level >= 2);
  assert.ok(levelInfo.title.length > 0);
});

test('createInitialProfile also supports Spanish (es) learner profile with starter expressions', () => {
  const profile = createInitialProfile({
    targetLanguage: 'es',
    familiarLanguage: 'en',
    experienceStage: 'some_familiarity',
    hasCompletedOnboarding: true,
  });

  assert.equal(profile.targetLanguage, 'es');
  assert.equal(profile.inputComplexityScore, 2);
  assert.ok(profile.expressions.length >= 3);
  assert.ok(profile.patterns.length >= 1);
});

test('detectReusedExpressions identifies natural reuse of Japanese and Spanish expressions', () => {
  const jaProfile = createInitialProfile({ targetLanguage: 'ja' });
  const jaReused = detectReusedExpressions(
    'こんにちは！みずをください',
    jaProfile.expressions,
    'ja'
  );
  assert.ok(jaReused.length >= 1, 'Should detect Japanese expression');

  const esProfile = createInitialProfile({ targetLanguage: 'es' });
  const esReused = detectReusedExpressions(
    'Hola, hoy me apetece un café con leche para tomar aquí en la terraza',
    esProfile.expressions,
    'es'
  );
  assert.ok(esReused.length >= 2, 'Should detect both "Me apetece..." and "Para tomar aquí"');
});

test('recordTurnEvidence advances expression stage, logs reformulations, and adapts input complexity', () => {
  const profile = createInitialProfile({ targetLanguage: 'es' });
  const initialCount = profile.expressions.length;

  const { updatedProfile, reusedPhrases } = recordTurnEvidence(profile, {
    learnerText: 'Hoy me apetece algo tranquilo en la terraza',
    comprehensionSignal: 'fluent',
    newExpressions: [
      {
        phrase: 'dar un paseo',
        meaning: 'to go for a walk / stroll',
        soundPatternNote: '[dá-rum-pa-sé-o]',
      },
    ],
    reformulation: 'Ayer di un paseo por el centro.',
    noticingExplanation: 'Use "di" for a completed walk yesterday.',
  });

  assert.ok(reusedPhrases.some((p) => p.toLowerCase().includes('apetece')));
  assert.equal(updatedProfile.expressions.length, initialCount + 1);
  assert.ok(updatedProfile.inputComplexityScore > profile.inputComplexityScore);
  assert.equal(updatedProfile.patterns[0].naturalModel, 'Ayer di un paseo por el centro.');
});

test('selectContextualReviewItems prioritizes due items and lower acquisition stages', () => {
  const profile = createInitialProfile({ targetLanguage: 'ja' });
  const items = selectContextualReviewItems(profile, Date.now(), 4);
  assert.equal(items.length, 4);
  assert.ok(items[0].languageCode === 'ja');
});

test('evaluateContextualRetrieval distinguishes natural contextual use from short/empty input', () => {
  const profile = createInitialProfile({ targetLanguage: 'es' });
  const targetExp = profile.expressions.find((e) => e.phrase.includes('apetece'))!;

  const naturalResult = evaluateContextualRetrieval(
    'Esta mañana me apetece tomar un té caliente.',
    targetExp
  );
  assert.equal(naturalResult.outcome, 'natural_use');

  const emptyResult = evaluateContextualRetrieval('', targetExp);
  assert.equal(emptyResult.outcome, 'needs_hint');
});

test('computeAcquisitionSummary calculates honest qualitative summary without fake fluency percentages', () => {
  const profile = createInitialProfile({ targetLanguage: 'ja' });
  const summary = computeAcquisitionSummary(profile);

  assert.ok(summary.totalEncountered >= 5);
  assert.ok(summary.totalConversationTurns > 0);
  assert.ok(!summary.qualitativeStageSummary.includes('%'));
});

test('analyzeConnectedSpeech segments sentence into rhythm groups and detects vowel linking', () => {
  const segments = analyzeConnectedSpeech('Me apetece ir a este café', 'es');
  assert.ok(segments.length >= 2);
  assert.ok(segments.some((s) => s.boundaryNote?.includes('Vowel linking')));
});

test('forgiving input & unit-vocabulary conversation: never stops learner on imperfect input and chats using only unit + previous unit words', () => {
  const imperfectAttempt = verifySpokenOrTypedRecall({
    userTranscript: 'mizu kudasai typo',
    recordingDurationMs: 400,
    expectedJapanese: 'こんにちは、みずをください',
    expectedRomaji: 'Konnichiwa, mizu o kudasai',
    acceptableKeywords: ['こんにちは', 'みず', 'ください'],
    isVoiceRecording: true,
  });
  assert.equal(
    imperfectAttempt.canContinue,
    true,
    'Even when STT or user input is imperfect, canContinue must be true so the learner is never stopped'
  );

  // Unit 1 Voice Chat starts with a crisp greeting ("こんにちは！") and single-word talkable suggestions
  const u1Starter = getSimpleUnitChatStarter(1);
  assert.equal(u1Starter.tutorReply, 'こんにちは！');
  assert.ok(u1Starter.suggestedFollowUps.some((f) => f.japanese === 'こんにちは'));
  assert.ok(u1Starter.suggestedFollowUps.some((f) => f.japanese === 'みず'));

  // Saying "こんにちは" (or "hello") gets a natural "こんにちは！" reply and bridges to "みず"
  const helloTurn = buildUnitVocabularyChatResponse({
    unitNumber: 1,
    learnerInput: 'こんにちは',
    turnCount: 1,
    activeBridgeIndex: 0,
  });
  assert.ok(helloTurn.tutorReply.startsWith('こんにちは！'));
  assert.ok(helloTurn.tutorReply.includes('みず'));
  assert.equal(helloTurn.learnedWordId, 'w-konnichiwa');
  assert.equal(helloTurn.nextBridgeIndex, 1);

  // Saying "みず" unlocks w-mizu and bridges to "おちゃ"
  const u1Turn = buildUnitVocabularyChatResponse({
    unitNumber: 1,
    learnerInput: 'uhh water mizu',
    turnCount: 2,
    activeBridgeIndex: 1,
  });
  assert.ok(u1Turn.tutorReply.includes('みず'));
  assert.ok(u1Turn.tutorReply.includes('おちゃ'));
  assert.equal(u1Turn.learnedWordId, 'w-mizu');
  assert.equal(u1Turn.nextBridgeIndex, 2);

  // Unit 2 Voice Word-Bridge connects Unit 1's ください with Unit 2's コーヒー
  const u2Bridges = getVoiceDiscoveryBridgesForUnit(2);
  assert.equal(u2Bridges.length, 4);
  assert.equal(u2Bridges[0].knownAnchor.japanese, 'ください');
  assert.equal(u2Bridges[0].targetWord.japanese, 'コーヒー');
  assert.equal(u2Bridges[0].spokenBridge.japanese, 'コーヒーをください');

  const u2Turn = buildUnitVocabularyChatResponse({
    unitNumber: 2,
    learnerInput: 'コーヒー',
    turnCount: 2,
    activeBridgeIndex: 0,
  });
  assert.ok(u2Turn.tutorReply.includes('コーヒー'));
  assert.ok(u2Turn.tutorReply.includes('パン'));
  assert.equal(u2Turn.learnedWordId, 'w-kohi');
  assert.equal(u2Turn.nextBridgeIndex, 1);
});

test('Single Locked NAMI Ultimate Voice & In-Built Listen Mic: deletes all extra presets and locks one voice across the app', () => {
  // Verify only ONE voice exists in the entire app
  assert.equal(Object.keys(NAMI_UNIVERSAL_VOICE_PRESETS).length, 1);
  assert.equal(NAMI_ULTIMATE_VOICE.id, 'nami_ultimate');
  assert.equal(NAMI_UNIVERSAL_VOICE_PRESETS.nami_ultimate.id, 'nami_ultimate');

  // Verify Romaji or English strings passed to sanitizeJapaneseForSpeech resolve to pure Japanese Kana
  assert.equal(sanitizeJapaneseForSpeech('Konnichiwa'), 'こんにちは');
  assert.equal(sanitizeJapaneseForSpeech('Mizu'), 'みず');

  const morae = extractJapaneseMorae('こんにちは');
  assert.equal(morae.length, 5);
  assert.equal(morae[0].vowel, 'o');
  assert.equal(morae[1].vowel, 'n');
  assert.equal(morae[2].vowel, 'i');

  const wavBase64 = synthesizeUniversalNamiWavBase64('こんにちは！みずをください', {
    rate: 1.0,
    preset: 'nami_ultimate',
  });
  assert.ok(wavBase64.startsWith('UklGR'), 'Should produce a valid RIFF WAV header');
  assert.ok(wavBase64.length > 1000, 'Should produce non-empty 24kHz PCM audio frames');

  // Match spoken Japanese, Romaji, or English from the In-Built Listen Mic
  const matchJa = matchSpokenInputToNamiVocab('こんにちは');
  assert.equal(matchJa.matchedWord.japanese, 'こんにちは');
  assert.ok(matchJa.confidenceNote.includes('こんにちは'));

  const matchRomaji = matchSpokenInputToNamiVocab('mizu');
  assert.equal(matchRomaji.matchedWord.japanese, 'みず');
  assert.ok(matchRomaji.connectedPhraseJapanese.includes('みず'));

  const matchEnglish = matchSpokenInputToNamiVocab('coffee please');
  assert.equal(matchEnglish.matchedWord.japanese, 'コーヒー');
  assert.ok(matchEnglish.connectedPhraseJapanese.includes('コーヒー'));
});

test('CEFR (A1-C2) & JLPT (N5-N1) AI Content Pipeline: 5-Lesson A1 Pilot Course, 15-Point QA, Duplicate Detection, Rubric Evaluation, & Configurable SRS', () => {
  // 1. Curriculum covers A1/N5, A2/N4, B1/N3, B2/N2
  assert.equal(CEFR_JLPT_CURRICULUM_OUTLINE.length, 4);
  assert.deepEqual(
    CEFR_JLPT_CURRICULUM_OUTLINE.map((t) => `${t.level}/${t.jlpt}`),
    ['A1/N5', 'A2/N4', 'B1/N3', 'B2/N2']
  );

  // 2. Verify all 5 A1 Pilot Course lessons exist, build progressively with prerequisites, and pass 15-point QA
  assert.equal(A1_PILOT_CURRICULUM_LESSONS.length, 5);
  for (let i = 0; i < A1_PILOT_CURRICULUM_LESSONS.length; i++) {
    const pilot = A1_PILOT_CURRICULUM_LESSONS[i].lesson;
    assert.equal(pilot.status, 'approved');
    assert.ok(pilot.vocabulary.length >= 4);
    assert.ok(pilot.grammar.length >= 1);
    assert.ok(pilot.dialogue.length >= 2);
    assert.ok(pilot.reading, `Pilot lesson ${pilot.lesson_id} must include a reading passage`);
    assert.ok(pilot.listening, `Pilot lesson ${pilot.lesson_id} must include a listening activity`);
    assert.ok(pilot.exercises.length >= 2);
    if (i > 0) {
      assert.ok(
        (pilot.prerequisites?.length || 0) >= 1,
        `Pilot lesson ${i + 1} must specify prerequisites from earlier pilot lessons`
      );
    }
    const qa = validateJapaneseLessonQuality(pilot);
    assert.equal(qa.passedMasteryGate, true, `Pilot lesson ${pilot.title} must pass QA`);
    assert.equal(qa.recommendedStatus, 'approved');
  }

  // 3. Japanese Linguistic QC reviewer catches particle errors (わ instead of は, お instead of を, え instead of へ)
  const qcBad = reviewJapaneseSentence('私わボブです。水おください。東京えいきます。');
  assert.equal(qcBad.isCorrect, false);
  assert.equal(qcBad.corrected, '私はボブです。水をください。東京へいきます。');
  assert.ok(qcBad.explanation.includes('は'));

  const qcGood = reviewJapaneseSentence('すみません、お会計をお願いします。');
  assert.equal(qcGood.isCorrect, true);

  // 4. Invalid / duplicate content is flagged with needs_revision and blocked from silent approval
  const baseLesson = A1_PILOT_CURRICULUM_LESSONS[0].lesson;
  const flawedLesson = {
    ...baseLesson,
    lesson_id: 'FLAWED_TEST_01',
    vocabulary: [
      ...baseLesson.vocabulary,
      baseLesson.vocabulary[0], // duplicate vocabulary item
    ],
  };
  const flawedEval = validateJapaneseLessonQuality(flawedLesson, [baseLesson]);
  assert.equal(flawedEval.passedMasteryGate, false);
  assert.equal(flawedEval.recommendedStatus, 'needs_revision');
  assert.equal(flawedEval.needsHumanReview, true);

  // 5. Open-ended response evaluator grades learner Japanese with rubric feedback
  const rubricPass = evaluateOpenEndedJapaneseResponse({
    learnerResponse: 'はじめまして、わたしはボブです。よろしく！',
    expectedKeywords: ['はじめまして', 'わたし', 'よろしく'],
    modelAnswer: 'はじめまして、わたしはボブです。よろしく！',
  });
  assert.equal(rubricPass.passed, true);
  assert.equal(rubricPass.scoreOutOf5, 5);

  // 6. Configurable Spaced Repetition & Adaptive Curriculum Recommendation
  const intensiveHours = computeConfigurableSrsIntervalHours({
    scheduleProfile: 'intensive',
    consecutiveCorrect: 2,
    wasCorrect: true,
    recallDifficulty: 'good',
  });
  const relaxedHours = computeConfigurableSrsIntervalHours({
    scheduleProfile: 'relaxed',
    consecutiveCorrect: 2,
    wasCorrect: true,
    recallDifficulty: 'good',
  });
  assert.ok(relaxedHours > intensiveHours);

  const profile = createInitialProfile();
  const recommendation = getAdaptiveCurriculumRecommendation(profile);
  assert.ok(recommendation.recommendedLessonId.length > 0);
  assert.equal(recommendation.prerequisiteStatus, 'ready');

  // 7. Convert structured lesson JSON into a full 11-step playable JapaneseUnit
  const playableUnit = convertStructuredLessonToPlayableUnit(
    PRESET_AI_PIPELINE_LESSONS[0].lesson,
    90
  );
  assert.equal(playableUnit.steps.length, 11);
  assert.equal(playableUnit.wordsTaught.length, 4);
  assert.equal(playableUnit.steps[0].type, 'new_word');
  assert.equal(playableUnit.steps[1].type, 'recall_pick');
});

test('Grammatical Sentence Formation, Connection & Communication Engine: all 10 units have 3 progressive grammatically complete sentences with particles and real-life replies', () => {
  assert.equal(UNIT_SENTENCE_FORMATION_DECK.length, 30);

  for (let unitNum = 1; unitNum <= 10; unitNum++) {
    const unitDeck = getSentenceFormationDeckForUnit(unitNum);
    assert.equal(unitDeck.length, 3, `Unit ${unitNum} must have 3 progressive sentence formation challenges`);

    for (const ch of unitDeck) {
      assert.ok(ch.grammarFormula.length > 5);
      assert.ok(ch.grammarExplanation.length > 10);
      assert.ok(ch.realLifeReply.japanese.length > 0);
      // Every sentence formation challenge includes grammatical particles or connectors (を, は, が, と, か, です)
      assert.ok(
        ch.blocks.some((b) => b.role === 'particle' || b.role === 'connector' || b.role === 'copula'),
        `Challenge ${ch.id} must teach grammatical particles/connectors`
      );

      // Evaluating the exact correctBlockIds succeeds
      const passEval = evaluateSentenceFormationAttempt(ch, ch.correctBlockIds);
      assert.equal(passEval.isCorrect, true, `Challenge ${ch.id} should pass with correctBlockIds`);

      // Evaluating an incomplete block sequence without particles provides specific particle coaching
      const wrongEval = evaluateSentenceFormationAttempt(ch, [ch.correctBlockIds[0]]);
      assert.equal(wrongEval.isCorrect, false);
      assert.ok(wrongEval.grammarCoachTip.length > 10);
    }
  }

  // Enriched session steps weave sentence formation, audio-only Listen & Recall, Particle Cloze, and capstone synthesis AFTER all 4 unit words are introduced
  const enrichedUnit1 = getEnrichedUnitStepsForSession(JAPANESE_UNITS[0]);
  assert.equal(enrichedUnit1.length, 15);
  const sentenceTileSteps = enrichedUnit1.filter((s) => s.type === 'word_tiles');
  assert.equal(sentenceTileSteps.length, 3);
  const listenSteps = enrichedUnit1.filter((s) =>
    s.stageBadge.toUpperCase().includes('LISTEN')
  );
  assert.equal(listenSteps.length, 1);
});

test('Anti-spoiler audio gating, Bidirectional Sentence Drills (EN <-> JP), Interactive Token Breakdown & Grammar Context Cards', () => {
  // 1. Anti-spoiler audio rule: NEVER auto-speak Japanese when prompt is English (en_to_jp); DO auto-speak for Japanese prompts (jp_to_en)
  assert.equal(shouldAutoSpeakSentencePrompt('en_to_jp'), false);
  assert.equal(shouldAutoSpeakSentencePrompt('jp_to_en'), true);

  // 2. Every unit's enriched steps include BOTH EN -> JP and JP -> EN sentence tasks, no "Grammar Blueprint" jargon, and zero audio spoiler on EN -> JP
  for (const unit of JAPANESE_UNITS) {
    const steps = getEnrichedUnitStepsForSession(unit);
    const enToJpSteps = steps.filter(
      (s) => s.type === 'word_tiles' && (s.sentenceDirection || 'en_to_jp') === 'en_to_jp'
    );
    const jpToEnSteps = steps.filter(
      (s) => s.type === 'word_tiles' && s.sentenceDirection === 'jp_to_en'
    );
    assert.ok(enToJpSteps.length >= 1, `Unit ${unit.unitNumber} must have EN -> JP sentence steps`);
    assert.ok(jpToEnSteps.length >= 1, `Unit ${unit.unitNumber} must have JP -> EN reverse sentence steps`);

    for (const s of enToJpSteps) {
      assert.equal(
        getAutoSpeakTextForPlayableStep(s),
        null,
        `EN -> JP step ${s.id} must NOT auto-speak Japanese answer`
      );
      assert.ok(
        !s.instruction.toLowerCase().includes('grammar blueprint'),
        `Step ${s.id} should not include intimidating Grammar Blueprint jargon`
      );
    }

    for (const s of jpToEnSteps) {
      assert.equal(
        getAutoSpeakTextForPlayableStep(s),
        s.audioText,
        `JP -> EN step ${s.id} MUST auto-speak Japanese prompt`
      );
      assert.ok((s.englishTiles?.length || 0) >= 2);
      assert.ok((s.correctEnglishTileIds?.length || 0) >= 2);
    }
  }

  // 3. Bidirectional drill queue builder creates 6 alternating drills for 'mixed' and 3 for single directions
  const mixedQueue = buildSentenceDrillQueueForUnit(1, 'mixed');
  assert.equal(mixedQueue.length, 6);
  assert.equal(mixedQueue[0].direction, 'en_to_jp');
  assert.equal(mixedQueue[1].direction, 'jp_to_en');
  assert.equal(mixedQueue[2].direction, 'en_to_jp');
  assert.equal(mixedQueue[3].direction, 'jp_to_en');

  const enOnlyQueue = buildSentenceDrillQueueForUnit(1, 'en_to_jp');
  assert.equal(enOnlyQueue.length, 3);
  assert.ok(enOnlyQueue.every((d) => d.direction === 'en_to_jp'));

  const jpOnlyQueue = buildSentenceDrillQueueForUnit(1, 'jp_to_en');
  assert.equal(jpOnlyQueue.length, 3);
  assert.ok(jpOnlyQueue.every((d) => d.direction === 'jp_to_en'));

  // 4. Bidirectional evaluation produces interactive tokenBreakdown and linked Grammar Context Card
  const u1Challenge = getSentenceFormationDeckForUnit(1)[0];
  const enToJpPass = evaluateSentenceFormationAttempt(
    u1Challenge,
    u1Challenge.correctBlockIds,
    'en_to_jp'
  );
  assert.equal(enToJpPass.isCorrect, true);
  assert.equal(enToJpPass.direction, 'en_to_jp');
  assert.equal(enToJpPass.tokenBreakdown.length, u1Challenge.correctBlockIds.length);
  assert.ok(enToJpPass.tokenBreakdown.every((t) => t.wasMatched === true));
  assert.ok(enToJpPass.grammarContext && enToJpPass.grammarContext.examples.length >= 2);

  const jpToEnPass = evaluateSentenceFormationAttempt(
    u1Challenge,
    u1Challenge.correctEnglishTileIds,
    'jp_to_en'
  );
  assert.equal(jpToEnPass.isCorrect, true);
  assert.equal(jpToEnPass.direction, 'jp_to_en');
  assert.equal(jpToEnPass.expectedAnswer, u1Challenge.englishPrompt);

  const jpToEnWrong = evaluateSentenceFormationAttempt(
    u1Challenge,
    [u1Challenge.correctEnglishTileIds[0]],
    'jp_to_en'
  );
  assert.equal(jpToEnWrong.isCorrect, false);
  assert.ok(jpToEnWrong.missingTokens.length >= 1);

  // 5. Grammar Context Cards cover every unit 1-10 with plain-English notes and examples
  assert.ok(GRAMMAR_CONTEXT_CARDS.length >= 10);
  for (let u = 1; u <= 10; u++) {
    const cards = getGrammarContextCardsForUnit(u);
    assert.ok(cards.length >= 1, `Unit ${u} must have at least one Grammar Context Card`);
    for (const card of cards) {
      assert.ok(getGrammarContextCardById(card.id));
      assert.ok(card.examples.length >= 2);
    }
  }
});


