import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMasterySprintDeck,
  buildSpeedMatchBoard,
  computeLearnedMasterySummary,
  computeWordMasteryStage,
  getAllCurriculumWords,
  getHardFirstStoryRemixes,
  getWordDifficultyTier,
  rankUnlockedWordsHardFirst,
  WORD_SENTENCE_CUES,
} from './practiceMasteryEngine';
import { createInitialLearnerIntelligence } from './learningIntelligenceEngine';

test('Every one of the 40 curriculum words has a valid sentence-context cue with Japanese, Romaji, English, and role', () => {
  const allWords = getAllCurriculumWords();
  assert.equal(allWords.length, 40);

  for (const w of allWords) {
    const cue = WORD_SENTENCE_CUES[w.id];
    assert.ok(cue, `Missing sentence cue for ${w.id} (${w.japanese})`);
    assert.ok(cue.fullSentenceJp.length > 0, `Empty fullSentenceJp for ${w.id}`);
    assert.ok(
      cue.fullSentenceRomaji.length > 0,
      `Empty fullSentenceRomaji for ${w.id}`
    );
    assert.ok(
      cue.fullSentenceEnglish.length > 0,
      `Empty fullSentenceEnglish for ${w.id}`
    );
    assert.ok(cue.roleTag.length > 0, `Empty roleTag for ${w.id}`);
    assert.ok(cue.usageTip.length > 0, `Empty usageTip for ${w.id}`);
    assert.ok(
      cue.fullSentenceJp.includes(w.japanese),
      `Sentence "${cue.fullSentenceJp}" must include target word "${w.japanese}"`
    );
  }
});

test('Hard-First ranking puts hard sentence words ahead of core and easy loanwords, and struggling/fading words at the very top', () => {
  const allWords = getAllCurriculumWords();

  // Unit 1 & 2 unlocked: kudasai (hard) and arigato (hard) MUST rank ahead of mizu/ocha/hai (core) and konnichiwa/kohi/pan (easy)
  const rankedU1U2 = rankUnlockedWordsHardFirst({
    allWords,
    unlockedUnitNumbers: [1, 2],
    masteredWordIds: [],
  });

  assert.equal(rankedU1U2.length, 8);
  assert.equal(rankedU1U2[0].tier, 'hard');
  assert.equal(rankedU1U2[1].tier, 'hard');
  assert.equal(rankedU1U2[0].word.id, 'w-kudasai'); // Earlier unit hard word gets spiral priority!
  assert.equal(rankedU1U2[1].word.id, 'w-arigato');

  // Easy loanwords/greetings sit at the back of the unmastered queue
  const lastThreeIds = rankedU1U2.slice(-3).map((r) => r.word.id);
  assert.ok(lastThreeIds.includes('w-konnichiwa'));
  assert.ok(lastThreeIds.includes('w-kohi'));
  assert.ok(lastThreeIds.includes('w-pan'));

  // Now simulate a fading FSRS word (w-ocha) and a missed word (w-mizu) -> struggling/fading jump to #1 and #2!
  const intel = createInitialLearnerIntelligence();
  const now = Date.now();
  intel.knowledgeMemory['w-ocha'] = {
    itemId: 'w-ocha',
    kind: 'vocabulary',
    label: 'おちゃ',
    romaji: 'Ocha',
    meaning: 'Green tea',
    masteryStatus: 'fragile',
    recognition: { score: 60, attempts: 2, successes: 1, independentSuccesses: 0, lastTestedAt: now },
    recall: { score: 30, attempts: 2, successes: 0, independentSuccesses: 0, lastTestedAt: now },
    listening: { score: 50, attempts: 1, successes: 1, independentSuccesses: 0, lastTestedAt: now },
    understanding: { score: 40, attempts: 1, successes: 0, independentSuccesses: 0, lastTestedAt: now },
    production: { score: 30, attempts: 1, successes: 0, independentSuccesses: 0, lastTestedAt: now },
    application: { score: 20, attempts: 1, successes: 0, independentSuccesses: 0, lastTestedAt: now },
    retention: {
      stabilityDays: 1,
      difficulty: 7,
      retrievability: 0.38,
      lapses: 2,
      reps: 2,
      lastSuccessAt: now - 86400_000 * 3,
      nextReviewAt: now - 1000,
    },
    appliedContextIds: ['unit-1'],
    mistakeCount: 2,
    hintCount: 1,
    firstSeenAt: now - 86400_000 * 5,
    lastSeenAt: now - 86400_000 * 3,
  };

  const rankedWithTrouble = rankUnlockedWordsHardFirst({
    allWords,
    unlockedUnitNumbers: [1, 2],
    masteredWordIds: [],
    intelligence: intel,
    sessionMisses: { 'w-mizu': 2 },
  });

  const topTwoIds = rankedWithTrouble.slice(0, 2).map((r) => r.word.id);
  assert.ok(topTwoIds.includes('w-mizu'), 'Missed word must jump to top');
  assert.ok(topTwoIds.includes('w-ocha'), 'Fading/fragile word must jump to top');
});

test('Mastery Sprint deck strictly gates unlocked units, pins Drill Now word to Round 1, and never repeats back-to-back', () => {
  const allWords = getAllCurriculumWords();
  const rankedU1 = rankUnlockedWordsHardFirst({
    allWords,
    unlockedUnitNumbers: [1],
    masteredWordIds: [],
  });

  const deck = buildMasterySprintDeck({
    rankedWords: rankedU1,
    unlockedUnitNumbers: [1],
    deckSize: 5,
    rng: () => 0.25,
  });

  assert.equal(deck.length, 5);
  assert.equal(
    deck[0].rankedWord.word.id,
    'w-kudasai',
    'Round 1 for Unit 1 must target hard sentence word ください (kudasai), not こんにちは'
  );

  for (let i = 0; i < deck.length; i++) {
    assert.equal(deck[i].rankedWord.word.unitNumber, 1);
    assert.equal(deck[i].choices.length, 4);
    assert.ok(deck[i].choices.some((c) => c.isCorrect));
    if (i > 0) {
      assert.notEqual(
        deck[i].rankedWord.word.id,
        deck[i - 1].rankedWord.word.id,
        'Sprint must never put the exact same word back-to-back'
      );
    }
  }

  // Test Drill Now focusWordId pinning
  const pinnedDeck = buildMasterySprintDeck({
    rankedWords: rankedU1,
    unlockedUnitNumbers: [1],
    focusWordId: 'w-ocha',
    deckSize: 5,
    rng: () => 0.5,
  });
  assert.equal(pinnedDeck[0].rankedWord.word.id, 'w-ocha');
});

test('Speed Match builds 4 hard-prioritized unlocked pairs with non-identical column order', () => {
  const allWords = getAllCurriculumWords();
  const rankedU1to4 = rankUnlockedWordsHardFirst({
    allWords,
    unlockedUnitNumbers: [1, 2, 3, 4],
    masteredWordIds: [],
  });

  const board = buildSpeedMatchBoard({
    rankedWords: rankedU1to4,
    boardSize: 4,
    rng: () => 0.99, // Even worst-case RNG must not produce identical alignment
  });

  assert.equal(board.leftItems.length, 4);
  assert.equal(board.rightItems.length, 4);
  assert.equal(board.hardCount, 4, 'All 4 cards on Units 1-4 board should be hard sentence words first');

  const isIdenticalOrder = board.leftItems.every(
    (item, idx) => item.wordId === board.rightItems[idx].wordId
  );
  assert.equal(isIdenticalOrder, false);
});

test('Mastery summary and word stage track 0->3 progression accurately up to 100% learned mastery', () => {
  const allWords = getAllCurriculumWords();
  const u1Ids = ['w-konnichiwa', 'w-mizu', 'w-ocha', 'w-kudasai'];

  const initialStage = computeWordMasteryStage({
    wordId: 'w-kudasai',
    masteredWordIds: [],
  });
  assert.equal(initialStage, 0);

  const afterOneHit = computeWordMasteryStage({
    wordId: 'w-kudasai',
    masteredWordIds: [],
    sessionHits: { 'w-kudasai': 1 },
  });
  assert.equal(afterOneHit, 2);

  const afterMastered = computeWordMasteryStage({
    wordId: 'w-kudasai',
    masteredWordIds: ['w-kudasai'],
  });
  assert.equal(afterMastered, 3);

  const rankedAllMastered = rankUnlockedWordsHardFirst({
    allWords,
    unlockedUnitNumbers: [1],
    masteredWordIds: u1Ids,
  });
  const summary = computeLearnedMasterySummary(rankedAllMastered);
  assert.equal(summary.totalLearnedWords, 4);
  assert.equal(summary.masteredCount, 4);
  assert.equal(summary.hardRemainingCount, 0);
  assert.equal(summary.masteryPercent, 100);
});

test('Hard-First Tokyo Stories sorts unmastered hard-word scenes ahead of easy/core scenes', () => {
  const stories = getHardFirstStoryRemixes({
    unlockedUnitNumbers: [1, 2, 3],
    masteredWordIds: [],
  });
  assert.ok(stories.length >= 3);
  assert.equal(
    getWordDifficultyTier(stories[0].blankWordId),
    'hard',
    'First Tokyo Story must test a hard sentence word first'
  );
});
