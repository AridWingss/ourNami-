import test from 'node:test';
import assert from 'node:assert/strict';
import { JAPANESE_UNITS } from '../data/languageCatalog';
import {
  createInitialProfile,
  getEnrichedUnitStepsForSession,
} from './learningEngine';
import { buildAdaptiveOptionsForStep } from './adaptiveQuizEngine';
import {
  computeAdaptiveLearnerTier,
  normalizeSentenceKey,
  recordUnitMasteryTransition,
  validateZeroUnseenWordsInLesson,
} from './curriculumProgressionEngine';
import { finalizeUnitPerformance, createLessonPerformanceLedger, recordGradedStepSuccess } from './lessonPerformanceEngine';

test('ZERO UNSEEN WORDS INVARIANT: every single step across all 10 units only uses already-taught words', () => {
  const freshProfile = createInitialProfile();

  for (const unit of JAPANESE_UNITS) {
    const steps = getEnrichedUnitStepsForSession(unit, freshProfile);
    const audit = validateZeroUnseenWordsInLesson(unit, steps);
    assert.equal(
      audit.valid,
      true,
      `Unit ${unit.unitNumber} (${unit.title}) had unseen-word violations:\n${audit.violations
        .map((v) => `  step[${v.stepIndex}] ${v.stepId}: ${v.reason}`)
        .join('\n')}`
    );
  }
});

test('Unit 1 regression guard: after learning Hello and Water (steps 0..3), step 4 teaches Green Tea (おちゃ), NEVER "Water, please" before ください is learned', () => {
  const unit1 = JAPANESE_UNITS[0];
  const steps = getEnrichedUnitStepsForSession(unit1, createInitialProfile());

  assert.equal(steps[0].type, 'new_word');
  assert.equal(steps[0].targetJapanese, 'こんにちは');
  assert.equal(steps[2].type, 'new_word');
  assert.equal(steps[2].targetJapanese, 'みず');

  // Step index 4 (5th screen) MUST be Word 3 (おちゃ), NOT a sentence requiring unlearned ください!
  assert.equal(steps[4].type, 'new_word');
  assert.equal(steps[4].targetJapanese, 'おちゃ');

  // Word 4 (ください) must appear BEFORE the very first word_tiles sentence step!
  const kudasaiIntroIdx = steps.findIndex(
    (s) => s.type === 'new_word' && s.targetJapanese === 'ください'
  );
  const firstSentenceIdx = steps.findIndex((s) => s.type === 'word_tiles');
  assert.ok(kudasaiIntroIdx >= 0, 'Unit 1 must introduce ください');
  assert.ok(firstSentenceIdx > kudasaiIntroIdx, 'First sentence must come AFTER ください is introduced');
});

test('ZERO DUPLICATE SENTENCES & EASY -> MEDIUM -> HARD RAMP across all 10 units', () => {
  const tierRank = { easy: 0, medium: 1, hard: 2 } as const;
  const freshProfile = createInitialProfile();

  for (const unit of JAPANESE_UNITS) {
    const steps = getEnrichedUnitStepsForSession(unit, freshProfile);

    // 1. No two word_tiles steps repeat the exact same sentence target
    const sentenceSteps = steps.filter((s) => s.type === 'word_tiles');
    assert.equal(
      sentenceSteps.length,
      3,
      `Unit ${unit.unitNumber} should have 3 distinct sentence builders`
    );
    const uniqueSentenceKeys = new Set(
      sentenceSteps.map((s) => normalizeSentenceKey(s.targetJapanese))
    );
    assert.equal(
      uniqueSentenceKeys.size,
      sentenceSteps.length,
      `Unit ${unit.unitNumber} repeated a sentence target across word_tiles steps`
    );

    // 2. Difficulty tier ramps monotonically Easy -> Medium -> Hard (never regresses)
    let prevRank = 0;
    for (const step of steps) {
      const rank = tierRank[step.difficultyTier || 'easy'];
      assert.ok(
        rank >= prevRank,
        `Unit ${unit.unitNumber} step ${step.id} regressed difficulty (${step.difficultyTier} after rank ${prevRank})`
      );
      prevRank = rank;
    }

    // 3. Every EN->JP sentence step includes plausible known-word distractor tiles (more tiles than correctTileIds)
    const enToJpSteps = sentenceSteps.filter(
      (s) => (s.sentenceDirection || 'en_to_jp') === 'en_to_jp'
    );
    for (const s of enToJpSteps) {
      assert.ok(
        (s.wordTiles?.length || 0) > (s.correctTileIds?.length || 0),
        `Unit ${unit.unitNumber} step ${s.id} must include distractor tiles so user cannot blindly click every tile`
      );
    }

    // 4. Hard capstone sentence ALWAYS keeps Romaji visible so beginners can read Japanese in every condition
    const hardCapstone = sentenceSteps.find((s) => s.difficultyTier === 'hard');
    assert.ok(hardCapstone, `Unit ${unit.unitNumber} must have a Hard capstone sentence`);
    assert.equal(hardCapstone?.hideRomajiOnTiles, false);

    // 5. Every unit includes a 4-option randomized Grammar Particle Cloze step with Romaji sublabels
    const clozeStep = steps.find((s) => s.isParticleCloze);
    assert.ok(clozeStep, `Unit ${unit.unitNumber} must include a Particle Cloze step`);
    const clozeOptions = buildAdaptiveOptionsForStep(clozeStep!);
    assert.equal(clozeOptions.length, 4);
    assert.equal(clozeOptions.filter((o) => o.isCorrect).length, 1);
    assert.ok(
      clozeOptions.every((o) => o.label.length <= 2 && Boolean(o.sublabel)),
      `Particle cloze options must be authentic Japanese particles with Romaji sublabels`
    );
  }
});

test('ADAPTIVE TRACKING & NO-REPEAT MASTERY REPLAY: skips passive word intros for mastered units and scales Easy/Medium/Hard', () => {
  const unit1 = JAPANESE_UNITS[0];

  // 1. Struggling beginner (<72% recent accuracy) -> Easy pace with Romaji cues kept ON
  const strugglingProfile = {
    ...createInitialProfile(),
    inputComplexityScore: 1,
    sessionLogs: [
      {
        id: 'log-1',
        dateIso: '2026-12-07',
        languageCode: 'ja' as const,
        mode: 'guided' as const,
        scenarioTitle: 'Unit 1',
        turnsCompleted: 10,
        expressionsEncountered: 4,
        expressionsReused: 6,
        durationMinutes: 4,
        accuracyPercent: 60,
      },
    ],
  };
  const easyAssessment = computeAdaptiveLearnerTier(strugglingProfile, unit1);
  assert.equal(easyAssessment.tier, 'easy');
  assert.equal(easyAssessment.hideRomajiOnHardSentences, false);
  assert.equal(easyAssessment.distractorTileCount, 1);

  // 2. Mastered Unit 1 replay -> Hard pace, skips passive new_word cards, Kana-first on all EN->JP sentences!
  const masteredProfile = {
    ...createInitialProfile(),
    completedUnitIds: ['unit-1-basics'],
    masteredWordIds: unit1.wordsTaught.map((w) => w.id),
    inputComplexityScore: 6,
  };
  const hardAssessment = computeAdaptiveLearnerTier(masteredProfile, unit1);
  assert.equal(hardAssessment.tier, 'hard');
  assert.equal(hardAssessment.isMasteryReplay, true);
  assert.equal(hardAssessment.skipMasteredDiscoveryCards, true);
  assert.equal(hardAssessment.hideRomajiOnMediumSentences, false);

  const replaySteps = getEnrichedUnitStepsForSession(unit1, masteredProfile);
  assert.equal(
    replaySteps.some((s) => s.type === 'new_word'),
    false,
    'Mastery Replay must skip passive discovery cards so mastered words are not repeated'
  );
  // Zero unseen words still holds on replay since unit1 words are already mastered
  const replayAudit = validateZeroUnseenWordsInLesson(
    unit1,
    replaySteps,
    unit1.wordsTaught.map((w) => w.japanese)
  );
  assert.equal(replayAudit.valid, true);

  // 3. recordUnitMasteryTransition increases inputComplexityScore on high accuracy & logs session
  let ledger = createLessonPerformanceLedger(0);
  ledger = recordGradedStepSuccess(ledger, { stepId: 's1', earnedXp: 15 });
  const perf = finalizeUnitPerformance({ ledger, unitClearBonusXp: 20 });
  const transition = recordUnitMasteryTransition(createInitialProfile(), {
    unit: unit1,
    performance: perf,
  });
  assert.ok(transition.inputComplexityScore > createInitialProfile().inputComplexityScore);
  assert.equal(transition.sessionLogs[0].accuracyPercent, 100);
  assert.equal(transition.sessionLogs[0].xpEarned, perf.totalUnitXpEarned);
});

test('SLOW-RUN SPIRAL & SIMPLIFIED SENTENCES: Units 2-10 open with earlier-unit spiral review and all sentences stay <= 5 correct chunks', () => {
  const freshProfile = createInitialProfile();

  for (const unit of JAPANESE_UNITS) {
    const steps = getEnrichedUnitStepsForSession(unit, freshProfile);

    if (unit.unitNumber >= 2) {
      assert.ok(
        steps[0].id.includes('spiral-warmup'),
        `Unit ${unit.unitNumber} should begin with a spiral-warmup step`
      );
      assert.equal(steps[0].type, 'recall_pick');
      const priorWords = JAPANESE_UNITS.filter(
        (u) => u.unitNumber < unit.unitNumber
      ).flatMap((u) => u.wordsTaught.map((w) => w.japanese));
      assert.ok(
        priorWords.includes(steps[0].targetJapanese),
        `Unit ${unit.unitNumber} spiral warm-up target (${steps[0].targetJapanese}) must come from an earlier unit`
      );
    }

    const enToJpSentences = steps.filter(
      (s) => s.type === 'word_tiles' && (s.sentenceDirection || 'en_to_jp') === 'en_to_jp'
    );
    for (const step of enToJpSentences) {
      const correctCount = step.correctTileIds?.length || 0;
      assert.ok(
        correctCount >= 3 && correctCount <= 5,
        `Unit ${unit.unitNumber} sentence "${step.targetJapanese}" has ${correctCount} chunks; expected concise 3–5 chunks`
      );
    }
  }
});

