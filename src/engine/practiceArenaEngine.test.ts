import test from 'node:test';
import assert from 'node:assert/strict';
import { JAPANESE_UNITS } from '../data/languageCatalog';
import { createInitialProfile } from './learningEngine';
import { createInitialLearnerIntelligence } from './learningIntelligenceEngine';
import {
  buildActiveRecallChoices,
  buildFirstSoundHint,
  evaluateActiveRecallInput,
  getEligibleStoryRemixes,
  getEligibleWordForgeChallenges,
  selectMemoryRescueWord,
  STORY_REMIX_CATALOG,
  WORD_FORGE_CATALOG,
} from './practiceArenaEngine';

const ALL_WORDS = JAPANESE_UNITS.flatMap((u) =>
  u.wordsTaught.map((w) => ({
    ...w,
    unitNumber: u.unitNumber,
    unitTitle: u.title,
  }))
);

test('Story Remix strictly gates to unlocked units and prioritizes earlier-unit recall for Unit 2+ learners', () => {
  const u1Stories = getEligibleStoryRemixes([1]);
  assert.ok(u1Stories.length >= 3, 'Unit 1 learner should have at least 3 starter stories');
  for (const s of u1Stories) {
    assert.equal(s.minUnitNumber, 1);
    assert.deepEqual(s.usedUnits, [1]);
  }

  const u4Stories = getEligibleStoryRemixes([1, 2, 3, 4]);
  assert.ok(u4Stories.length > u1Stories.length);
  for (const s of u4Stories) {
    assert.ok(s.minUnitNumber <= 4, `Scene ${s.id} leaked locked unit ${s.minUnitNumber}`);
    assert.ok(
      s.usedUnits.every((u) => u <= 4),
      `Scene ${s.id} referenced locked unit`
    );
  }
  // Top-ranked story for a Unit 4 learner must pull a word from an EARLIER unit (< 4)
  assert.ok(
    u4Stories[0].blankFromUnit < 4,
    `Expected top Story Remix for Unit 4 learner to recall an earlier unit word, got Unit ${u4Stories[0].blankFromUnit}`
  );
});

test('Word Forge guarantees zero-new-word unlocked gating and concise 3–5 block sentences across all 10 units', () => {
  assert.ok(WORD_FORGE_CATALOG.length >= 20);
  for (const item of WORD_FORGE_CATALOG) {
    assert.ok(
      item.correctBlockIds.length >= 3 && item.correctBlockIds.length <= 5,
      `Word Forge "${item.id}" has ${item.correctBlockIds.length} chunks; must stay within 3–5`
    );
  }

  const u1Forge = getEligibleWordForgeChallenges([1]);
  assert.ok(u1Forge.length >= 3);
  assert.ok(u1Forge.every((c) => c.minUnitNumber === 1));

  const u3Forge = getEligibleWordForgeChallenges([1, 2, 3]);
  assert.ok(u3Forge.every((c) => c.minUnitNumber <= 3));
  assert.ok(
    u3Forge[0].usedUnits.length >= 2,
    'Unit 3 learner should immediately receive cross-unit recombinations'
  );
});

test('Active Recall input matcher forgives Romaji macrons/long vowels and accepts Kana, while rejecting English', () => {
  assert.equal(
    evaluateActiveRecallInput({
      userInput: 'kohi',
      targetJapanese: 'コーヒー',
      targetRomaji: 'Kōhī',
    }).isCorrect,
    true
  );
  assert.equal(
    evaluateActiveRecallInput({
      userInput: 'koohii',
      targetJapanese: 'コーヒー',
      targetRomaji: 'Kōhī',
    }).isCorrect,
    true
  );
  assert.equal(
    evaluateActiveRecallInput({
      userInput: 'コーヒー',
      targetJapanese: 'コーヒー',
      targetRomaji: 'Kōhī',
    }).isCorrect,
    true
  );
  assert.equal(
    evaluateActiveRecallInput({
      userInput: 'arigatou',
      targetJapanese: 'ありがとう',
      targetRomaji: 'Arigatō',
    }).isCorrect,
    true
  );
  // English meaning must NOT pass as Japanese recall
  assert.equal(
    evaluateActiveRecallInput({
      userInput: 'coffee',
      targetJapanese: 'コーヒー',
      targetRomaji: 'Kōhī',
    }).isCorrect,
    false
  );
});

test('Memory Rescue respects unlocked units, surfaces fading FSRS words, and builds helpful 1st-sound hints & 4 choices', () => {
  const profile = createInitialProfile();
  profile.unlockedUnitIds = ['unit-1-basics', 'unit-2-cafe'];
  const intel = createInitialLearnerIntelligence(profile);
  // Simulate w-ocha fading in memory
  const now = Date.now();
  intel.knowledgeMemory['w-ocha'] = {
    itemId: 'w-ocha',
    label: 'おちゃ',
    romaji: 'Ocha',
    meaning: 'Green tea',
    kind: 'vocabulary',
    recognition: { score: 50, attempts: 2, successes: 1, independentSuccesses: 1, lastTestedAt: now - 86_400_000 * 3 },
    recall: { score: 0, attempts: 2, successes: 0, independentSuccesses: 0, lastTestedAt: now - 86_400_000 * 3 },
    listening: { score: 0, attempts: 0, successes: 0, independentSuccesses: 0, lastTestedAt: 0 },
    understanding: { score: 0, attempts: 1, successes: 0, independentSuccesses: 0, lastTestedAt: now - 86_400_000 * 3 },
    production: { score: 0, attempts: 0, successes: 0, independentSuccesses: 0, lastTestedAt: 0 },
    application: { score: 0, attempts: 0, successes: 0, independentSuccesses: 0, lastTestedAt: 0 },
    retention: {
      stabilityDays: 0.4,
      difficulty: 7.0,
      retrievability: 0.35,
      lapses: 2,
      reps: 1,
      lastSuccessAt: now - 86_400_000 * 3,
      nextReviewAt: now - 10_000,
    },
    appliedContextIds: ['u1'],
    mistakeCount: 2,
    hintCount: 1,
    masteryStatus: 'fragile',
    firstSeenAt: now - 86_400_000 * 5,
    lastSeenAt: now - 86_400_000 * 3,
  };

  const rescue = selectMemoryRescueWord({
    allWords: ALL_WORDS,
    unlockedUnitNumbers: [1, 2],
    intelligence: intel,
    masteredWordIds: [],
    previousWordId: 'w-mizu',
    rng: () => 0,
  });

  assert.ok([1, 2].includes(rescue.fromUnit));
  assert.notEqual(rescue.word.id, 'w-mizu');
  assert.equal(rescue.word.id, 'w-ocha');
  assert.equal(rescue.isFading, true);

  const hint = buildFirstSoundHint({
    romaji: 'Kudasai',
    syllableBreakdown: 'ku · da · sa · i',
  });
  assert.equal(hint.hintSyllable, 'Ku...');
  assert.ok(hint.maskedPattern.includes('4 beats'));

  const choices = buildActiveRecallChoices({
    targetWordId: 'w-ocha',
    unlockedUnitNumbers: [1, 2],
    rng: () => 0.3,
  });
  assert.equal(choices.length, 4);
  assert.equal(choices.filter((c) => c.isCorrect).length, 1);
  assert.equal(new Set(choices.map((c) => c.wordId)).size, 4);
});

test('Every Story Remix blankWordId maps to a real curriculum word from <= minUnitNumber', () => {
  const byId = new Map(ALL_WORDS.map((w) => [w.id, w]));
  for (const scene of STORY_REMIX_CATALOG) {
    const word = byId.get(scene.blankWordId);
    assert.ok(word, `Story ${scene.id} references unknown word ${scene.blankWordId}`);
    assert.equal(word!.unitNumber, scene.blankFromUnit);
    assert.ok(
      scene.blankFromUnit <= scene.minUnitNumber,
      `Story ${scene.id} asks for Unit ${scene.blankFromUnit} word inside a Unit ${scene.minUnitNumber} scene`
    );
  }
});
