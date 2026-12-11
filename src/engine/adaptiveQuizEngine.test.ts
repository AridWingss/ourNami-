import test from 'node:test';
import assert from 'node:assert/strict';
import { JAPANESE_UNITS } from '../data/languageCatalog';
import {
  buildAdaptiveOptionsForStep,
  buildContrastiveWrongFeedback,
  buildSmartRandomizedMcq,
  buildUnitListeningRecallStep,
  computeWordMemoryStrength,
  findLexiconEntry,
  selectNextAdaptivePracticeWord,
  shuffleMatchPairsDerangement,
  shuffleTilesTrulyRandom,
  AdaptiveWordItem,
} from './adaptiveQuizEngine';
import {
  getAutoSpeakTextForPlayableStep,
  getEnrichedUnitStepsForSession,
} from './learningEngine';

test('buildSmartRandomizedMcq distributes correct answer across all 4 slots instead of pinning index 3', () => {
  const slotHits = [0, 0, 0, 0];
  const trials = 240;

  for (let i = 0; i < trials; i++) {
    const options = buildSmartRandomizedMcq({
      targetJapanese: 'こんにちは',
      targetRomaji: 'Konnichiwa',
      targetEnglish: 'Hello',
      askInJapanese: false,
      idPrefix: `trial-${i}`,
    });
    assert.equal(options.length, 4);
    const correctIndex = options.findIndex((o) => o.isCorrect);
    assert.ok(correctIndex >= 0 && correctIndex <= 3);
    slotHits[correctIndex]++;
  }

  // With uniform 25% distribution over 240 trials (expected 60 each), every slot must be well populated
  for (let slot = 0; slot < 4; slot++) {
    assert.ok(
      slotHits[slot] >= 25,
      `Expected slot ${slot} to receive at least 25/240 hits, got ${slotHits[slot]} (${slotHits.join(', ')})`
    );
  }
});

test('buildSmartRandomizedMcq generates plausible same-category distractors for every curriculum word (EN <-> JP)', () => {
  for (const unit of JAPANESE_UNITS) {
    for (const word of unit.wordsTaught) {
      const targetEntry = findLexiconEntry(word.japanese, word.english);
      assert.ok(
        targetEntry,
        `Curriculum word ${word.japanese} (${word.english}) must exist in SEMANTIC_LEXICON`
      );

      for (const askInJapanese of [false, true]) {
        const opts = buildSmartRandomizedMcq({
          targetJapanese: word.japanese,
          targetRomaji: word.romaji,
          targetEnglish: word.english,
          askInJapanese,
          idPrefix: `${word.id}-${askInJapanese ? 'jp' : 'en'}`,
        });

        assert.equal(opts.length, 4, `${word.id} must produce 4 options`);
        assert.equal(
          opts.filter((o) => o.isCorrect).length,
          1,
          `${word.id} must have exactly 1 correct option`
        );

        const uniqueLabels = new Set(opts.map((o) => o.label.trim().toLowerCase()));
        assert.equal(
          uniqueLabels.size,
          4,
          `${word.id} must have 4 distinct option labels`
        );

        // Greetings must NEVER get food/drink distractors!
        if (targetEntry.category === 'greeting') {
          for (const opt of opts) {
            assert.notEqual(opt.category, 'drink');
            assert.notEqual(opt.category, 'food');
            assert.equal(opt.category, 'greeting');
          }
        }

        // Drinks must ONLY get drink distractors
        if (targetEntry.category === 'drink') {
          for (const opt of opts) {
            assert.equal(opt.category, 'drink');
          }
        }
      }
    }
  }
});

test('EN -> JP Hiragana drink prompt prioritizes same-script Hiragana distractors over obvious Katakana loanwords', () => {
  const opts = buildSmartRandomizedMcq({
    targetJapanese: 'みず',
    targetRomaji: 'Mizu',
    targetEnglish: 'Water',
    askInJapanese: true,
  });

  assert.equal(opts.length, 4);
  // All 4 options should be Hiragana drinks (みず, おちゃ, こうちゃ, ぎゅうにゅう, おさけ), zero Katakana giveaway
  for (const opt of opts) {
    const hasKatakana = /[\u30a0-\u30ff]/.test(opt.japanese);
    assert.equal(
      hasKatakana,
      false,
      `Expected Hiragana drink distractor for みず, got Katakana ${opt.japanese}`
    );
  }
});

test('buildAdaptiveOptionsForStep covers every recall_pick & LISTEN & RECALL step across all 6 units', () => {
  for (const unit of JAPANESE_UNITS) {
    const steps = getEnrichedUnitStepsForSession(unit);
    const listenStep = steps.find((s) =>
      s.stageBadge.toUpperCase().includes('LISTEN')
    );
    assert.ok(listenStep, `Unit ${unit.unitNumber} must include a LISTEN & RECALL step`);
    assert.equal(
      getAutoSpeakTextForPlayableStep(listenStep),
      listenStep.audioText,
      `LISTEN & RECALL step in Unit ${unit.unitNumber} must auto-speak`
    );

    const recallSteps = steps.filter((s) => s.type === 'recall_pick');
    assert.ok(recallSteps.length >= 4);

    for (const step of recallSteps) {
      const options = buildAdaptiveOptionsForStep(step);
      assert.equal(options.length, 4, `Step ${step.id} must have 4 options`);
      assert.equal(
        options.filter((o) => o.isCorrect).length,
        1,
        `Step ${step.id} must have 1 correct option`
      );
      // Anti-cheat: sublabel must never leak the English meaning before checking
      for (const opt of options) {
        if (opt.sublabel) {
          assert.notEqual(
            opt.sublabel.trim().toLowerCase(),
            opt.english.trim().toLowerCase()
          );
        }
      }
    }
  }
});

test('buildContrastiveWrongFeedback explicitly contrasts chosen distractor against target answer', () => {
  const options = buildSmartRandomizedMcq({
    targetJapanese: 'こんにちは',
    targetRomaji: 'Konnichiwa',
    targetEnglish: 'Hello',
    askInJapanese: false,
  });
  const correctOption = options.find((o) => o.isCorrect)!;
  const wrongOption = options.find((o) => !o.isCorrect)!;

  const feedback = buildContrastiveWrongFeedback({ chosenOption: wrongOption, correctOption });
  assert.ok(feedback.includes(wrongOption.japanese));
  assert.ok(feedback.includes(wrongOption.english));
  assert.ok(feedback.includes(correctOption.japanese));
  assert.ok(feedback.includes(correctOption.english));
});

test('shuffleMatchPairsDerangement never aligns a card across from its match and varies across runs', () => {
  const pairs = [
    { id: 'p1', jp: 'こんにちは' },
    { id: 'p2', jp: 'みず' },
    { id: 'p3', jp: 'おちゃ' },
    { id: 'p4', jp: 'コーヒー' },
  ];

  const seenOrders = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const shuffled = shuffleMatchPairsDerangement(pairs);
    assert.equal(shuffled.length, pairs.length);
    for (let idx = 0; idx < pairs.length; idx++) {
      assert.notEqual(
        shuffled[idx].id,
        pairs[idx].id,
        `Derangement fixed point at index ${idx}`
      );
    }
    seenOrders.add(shuffled.map((p) => p.id).join(','));
  }

  assert.ok(
    seenOrders.size >= 3,
    `Expected varied derangement orders, only saw ${seenOrders.size}`
  );
});

test('shuffleTilesTrulyRandom never starts in pre-solved order and varies across runs', () => {
  const tiles = [
    { id: 't1', jp: 'みず' },
    { id: 't2', jp: 'を' },
    { id: 't3', jp: 'ください' },
    { id: 't4', jp: 'おちゃ' },
  ];
  const correctIds = ['t1', 't2', 't3'];

  const seenOrders = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const shuffled = shuffleTilesTrulyRandom(tiles, correctIds);
    const prefix = shuffled.slice(0, 3).map((t) => t.id).join(',');
    assert.notEqual(prefix, 't1,t2,t3');
    seenOrders.add(shuffled.map((t) => t.id).join(','));
  }

  assert.ok(
    seenOrders.size >= 4,
    `Expected varied tile shuffles, only saw ${seenOrders.size}`
  );
});

test('selectNextAdaptivePracticeWord prioritizes missed & unlocked words and never repeats back-to-back', () => {
  const allWords: AdaptiveWordItem[] = JAPANESE_UNITS.flatMap((u) =>
    u.wordsTaught.map((w) => ({
      id: w.id,
      english: w.english,
      japanese: w.japanese,
      romaji: w.romaji,
      unitNumber: u.unitNumber,
      unitTitle: u.title,
    }))
  );

  // 1. Missed word takes top priority (unless it was just shown as previousWordId)
  const missedId = allWords[1].id;
  const pickMissed = selectNextAdaptivePracticeWord({
    allWords,
    unlockedUnitNumbers: [1],
    masteredWordIds: [],
    sessionCorrectCounts: {},
    sessionMissCounts: { [missedId]: 2 },
    previousWordId: allWords[0].id,
    focusMode: 'smart',
  });
  assert.equal(pickMissed.id, missedId);

  // 2. Never repeats previousWordId even if it's the only missed word
  const pickNextAfterMissed = selectNextAdaptivePracticeWord({
    allWords,
    unlockedUnitNumbers: [1],
    masteredWordIds: [],
    sessionCorrectCounts: {},
    sessionMissCounts: { [missedId]: 2 },
    previousWordId: missedId,
    focusMode: 'smart',
  });
  assert.notEqual(pickNextAfterMissed.id, missedId);
  assert.equal(pickNextAfterMissed.unitNumber, 1);

  // 3. computeWordMemoryStrength transitions honestly across tiers
  assert.equal(
    computeWordMemoryStrength({
      wordId: 'w1',
      masteredWordIds: [],
      sessionCorrectCounts: {},
      sessionMissCounts: {},
    }),
    'new'
  );
  assert.equal(
    computeWordMemoryStrength({
      wordId: 'w1',
      masteredWordIds: ['w1'],
      sessionCorrectCounts: { w1: 1 },
      sessionMissCounts: { w1: 2 },
    }),
    'learning'
  );
  assert.equal(
    computeWordMemoryStrength({
      wordId: 'w1',
      masteredWordIds: ['w1'],
      sessionCorrectCounts: { w1: 2 },
      sessionMissCounts: {},
    }),
    'mastered'
  );

  // 4. buildUnitListeningRecallStep generates clean audio-only step
  const listen = buildUnitListeningRecallStep(JAPANESE_UNITS[0], 1);
  assert.ok(listen);
  assert.equal(listen.stageBadge, 'LISTEN & RECALL');
  assert.equal(listen.targetJapanese, JAPANESE_UNITS[0].wordsTaught[1].japanese);
});
