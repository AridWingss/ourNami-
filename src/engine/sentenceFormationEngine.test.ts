import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialProfile } from './learningEngine';
import {
  computeAdaptiveLevel,
  computeKnowledgeProgressSummary,
  createInitialSentenceKnowledge,
  deriveKnownKnowledgeSnapshot,
  recordChallengeOutcome,
  selectNextAdaptiveChallenge,
} from './sentenceFormationEngine';
import {
  evaluateOriginalJapaneseSentenceDeterministic,
  validateContextualChallenge,
} from './sentenceFormationValidator';
import { sanitizeSentenceKnowledgePayload } from '../services/sentenceKnowledgeService';
import {
  annotateSentenceForBeginner,
  buildGuidedExpressionBricks,
  buildSentenceRomaji,
  formatTextForBeginnerMode,
} from './beginnerBridgeHelpers';
import { StructuredContextualChallenge } from '../types/sentenceFormation';

const FIXED_RNG = () => 0.42;

test('Persona 1 (Complete Beginner): receives only 1-new-word Unit-1-grounded beginner challenges', () => {
  const beginnerProfile = createInitialProfile({
    targetLanguage: 'ja',
    familiarLanguage: 'en',
    experienceStage: 'complete_beginner',
    hasCompletedOnboarding: true,
  });
  beginnerProfile.completedUnitIds = ['unit-1-basics'];
  beginnerProfile.masteredWordIds = [
    'w-konnichiwa',
    'w-mizu',
    'w-ocha',
    'w-kudasai',
  ];

  const knowledge = createInitialSentenceKnowledge(beginnerProfile);
  const snapshot = deriveKnownKnowledgeSnapshot(beginnerProfile, knowledge);

  assert.equal(snapshot.adaptiveLevel, 'beginner');
  assert.ok(snapshot.knownGrammarIds.has('o_kudasai'));
  assert.ok(!snapshot.knownGrammarIds.has('wa_desu'));
  assert.ok(!snapshot.knownGrammarIds.has('de_e_motion'));

  const challenge = selectNextAdaptiveChallenge(beginnerProfile, knowledge, {
    now: 1_700_000_000_000,
    randomFn: FIXED_RNG,
  });

  assert.equal(challenge.difficulty, 'beginner');
  assert.equal(challenge.validationStatus, 'validated');
  assert.ok(
    challenge.activityType === 'contextual_discovery' ||
      challenge.activityType === 'visual_discovery'
  );
  // Strictly 1 target word in sentenceSegments, every other word known
  assert.equal(
    challenge.sentenceSegments.filter((s) => s.isTarget).length,
    1
  );
  for (const w of challenge.familiarVocabularyUsed) {
    assert.ok(
      snapshot.knownWords.has(w),
      `Expected supporting word '${w}' to be known by beginner`
    );
  }
  for (const g of challenge.familiarGrammarUsed) {
    assert.ok(
      snapshot.knownGrammarIds.has(g),
      `Expected grammar '${g}' to be known by beginner`
    );
  }
});

test('Persona 2 (Developing Learner struggling with contextual usage): prioritizes spaced revisiting in a NEW context and does not advance difficulty merely from attempt count', () => {
  const developingProfile = createInitialProfile({
    targetLanguage: 'ja',
    familiarLanguage: 'en',
    experienceStage: 'some_familiarity',
    hasCompletedOnboarding: true,
  });
  developingProfile.completedUnitIds = [
    'unit-1-basics',
    'unit-2-cafe',
    'unit-3-market',
    'unit-4-train',
    'unit-5-shopping',
  ];

  const now = 1_700_000_000_000;
  const knowledge = createInitialSentenceKnowledge(developingProfile);
  knowledge.totalAttempts = 25; // Many attempts, but poor contextual accuracy!
  knowledge.contextualUnderstandingScore = 44;
  knowledge.retentionScore = 40;
  knowledge.wordHistory['sf-chikai'] = {
    wordId: 'sf-chikai',
    japanese: '近い',
    reading: 'ちかい',
    romaji: 'chikai',
    meaning: 'near / close by',
    stage: 'recognised',
    encounters: 3,
    recognitionHits: 2,
    contextualHits: 0,
    receptiveHits: 0,
    productiveUses: 0,
    mistakeCount: 3,
    hintCount: 2,
    seenContextIds: ['chikai-station-walk'],
    lastSeenAt: now - 3_600_000,
    nextReviewAt: now - 60_000, // Overdue
  };

  // High attempt count alone MUST NOT advance to 'advanced'
  assert.notEqual(computeAdaptiveLevel(developingProfile, knowledge), 'advanced');

  // Make learner solidly developing to test developing-tier revisiting
  knowledge.contextualUnderstandingScore = 62;
  knowledge.wordHistory['sf-tsumetai'] = {
    wordId: 'sf-tsumetai',
    japanese: '冷たい',
    reading: 'つめたい',
    romaji: 'tsumetai',
    meaning: 'cold',
    stage: 'contextually_understood',
    encounters: 3,
    recognitionHits: 2,
    contextualHits: 2,
    receptiveHits: 1,
    productiveUses: 1,
    mistakeCount: 0,
    hintCount: 0,
    seenContextIds: ['tsumetai-cafe-water'],
    lastSeenAt: now - 5_000_000,
    nextReviewAt: now + 5_000_000,
  };
  knowledge.wordHistory['sf-amai'] = {
    wordId: 'sf-amai',
    japanese: '甘い',
    reading: 'あまい',
    romaji: 'amai',
    meaning: 'sweet',
    stage: 'contextually_understood',
    encounters: 3,
    recognitionHits: 2,
    contextualHits: 2,
    receptiveHits: 1,
    productiveUses: 1,
    mistakeCount: 0,
    hintCount: 0,
    seenContextIds: ['amai-sweet-bread'],
    lastSeenAt: now - 5_000_000,
    nextReviewAt: now + 5_000_000,
  };

  const next = selectNextAdaptiveChallenge(developingProfile, knowledge, {
    now,
    randomFn: FIXED_RNG,
  });

  // Must revisit the overdue/mistake-heavy word sf-chikai in a DIFFERENT context!
  assert.equal(next.targetWordId, 'sf-chikai');
  assert.notEqual(next.contextId, 'chikai-station-walk');
  assert.ok(
    next.activityType === 'usage_recognition' ||
      next.activityType === 'contextual_recall',
    `Expected contextual revisiting activity, got ${next.activityType}`
  );
});

test('Persona 3 (Recognition-Heavy Learner): steers into sentence construction and independent expression to close the production gap', () => {
  const profile = createInitialProfile({
    targetLanguage: 'ja',
    familiarLanguage: 'en',
    experienceStage: 'some_familiarity',
    hasCompletedOnboarding: true,
  });
  profile.completedUnitIds = ['unit-1-basics', 'unit-2-cafe', 'unit-3-market'];

  const now = 1_700_000_000_000;
  const knowledge = createInitialSentenceKnowledge(profile);
  knowledge.contextualUnderstandingScore = 82;
  knowledge.retentionScore = 70;
  knowledge.sentenceConstructionsCompleted = 0;
  knowledge.independentSentencesCompleted = 0;

  // Recognises & understands 3 words, but has ZERO productive uses
  knowledge.wordHistory['sf-tsumetai'] = {
    wordId: 'sf-tsumetai',
    japanese: '冷たい',
    reading: 'つめたい',
    romaji: 'tsumetai',
    meaning: 'cold',
    stage: 'contextually_understood',
    encounters: 3,
    recognitionHits: 2,
    contextualHits: 2,
    receptiveHits: 1,
    productiveUses: 0,
    mistakeCount: 0,
    hintCount: 0,
    seenContextIds: ['tsumetai-cafe-water'],
    lastSeenAt: now - 10_000,
    nextReviewAt: now + 90_000_000,
  };
  knowledge.wordHistory['sf-atatakai'] = {
    wordId: 'sf-atatakai',
    japanese: '温かい',
    reading: 'あたたかい',
    romaji: 'atatakai',
    meaning: 'warm',
    stage: 'recognised',
    encounters: 2,
    recognitionHits: 2,
    contextualHits: 0,
    receptiveHits: 0,
    productiveUses: 0,
    mistakeCount: 0,
    hintCount: 0,
    seenContextIds: ['atatakai-tea-mug'],
    lastSeenAt: now - 20_000,
    nextReviewAt: now + 90_000_000,
  };
  knowledge.wordHistory['sf-ringo'] = {
    wordId: 'sf-ringo',
    japanese: 'りんご',
    reading: 'りんご',
    romaji: 'ringo',
    meaning: 'apple',
    stage: 'contextually_understood',
    encounters: 2,
    recognitionHits: 1,
    contextualHits: 1,
    receptiveHits: 0,
    productiveUses: 0,
    mistakeCount: 0,
    hintCount: 0,
    seenContextIds: ['ringo-market-fruit'],
    lastSeenAt: now - 30_000,
    nextReviewAt: now + 90_000_000,
  };

  const next = selectNextAdaptiveChallenge(profile, knowledge, {
    now,
    randomFn: FIXED_RNG,
  });

  assert.ok(
    next.activityType === 'sentence_construction' ||
      next.activityType === 'independent_expression',
    `Expected productive challenge for recognition-heavy learner, got ${next.activityType}`
  );
});

test('5-stage acquisition never marks a word mastered from a single exposure or reveal', () => {
  const profile = createInitialProfile({ hasCompletedOnboarding: true });
  profile.completedUnitIds = ['unit-1-basics'];
  let knowledge = createInitialSentenceKnowledge(profile);
  const now = 1_700_000_000_000;

  const firstChallenge = selectNextAdaptiveChallenge(profile, knowledge, {
    now,
    randomFn: FIXED_RNG,
  });

  // Case A: Learner chooses "Not sure? Reveal meaning" -> stays 'encountered', zero harsh penalty
  const revealRes = recordChallengeOutcome(profile, knowledge, firstChallenge, {
    isCorrect: false,
    revealedWithoutGuessing: true,
    now,
  });
  knowledge = revealRes.updatedKnowledge;
  assert.equal(knowledge.wordHistory[firstChallenge.targetWordId].stage, 'encountered');
  assert.equal(knowledge.wordHistory[firstChallenge.targetWordId].mistakeCount, 0);

  // Case B: Learner answers discovery correctly -> becomes 'recognised' (NOT 'productively_used')
  const discRes = recordChallengeOutcome(profile, knowledge, firstChallenge, {
    isCorrect: true,
    now: now + 1000,
  });
  knowledge = discRes.updatedKnowledge;
  assert.equal(knowledge.wordHistory[firstChallenge.targetWordId].stage, 'recognised');

  // Case C: Usage recognition -> becomes 'contextually_understood'
  const usageChallenge = selectNextAdaptiveChallenge(profile, knowledge, {
    preferredActivity: 'usage_recognition',
    now: now + 2000,
    randomFn: FIXED_RNG,
  });
  const usageRes = recordChallengeOutcome(profile, knowledge, usageChallenge, {
    isCorrect: true,
    now: now + 3000,
  });
  knowledge = usageRes.updatedKnowledge;
  assert.equal(
    knowledge.wordHistory[usageChallenge.targetWordId].stage,
    'contextually_understood'
  );

  // Case D: Sentence construction -> now qualifies for 'productively_used'
  const buildChallenge = selectNextAdaptiveChallenge(profile, knowledge, {
    preferredActivity: 'sentence_construction',
    now: now + 4000,
    randomFn: FIXED_RNG,
  });
  const buildRes = recordChallengeOutcome(profile, knowledge, buildChallenge, {
    isCorrect: true,
    now: now + 5000,
  });
  knowledge = buildRes.updatedKnowledge;
  assert.equal(
    knowledge.wordHistory[buildChallenge.targetWordId].stage,
    'productively_used'
  );

  const summary = computeKnowledgeProgressSummary(profile, knowledge, now + 6000);
  assert.equal(summary.wordsProductivelyUsed, 1);
  assert.equal(summary.sentenceConstructionsCompleted, 1);
});

test('10-point Phase 8 Content Validator rejects multi-unknown words, unfamiliar grammar, unnatural Japanese, and mismatched difficulty', () => {
  const beginnerProfile = createInitialProfile({ hasCompletedOnboarding: true });
  beginnerProfile.completedUnitIds = ['unit-1-basics'];
  const knowledge = createInitialSentenceKnowledge(beginnerProfile);
  const snapshot = deriveKnownKnowledgeSnapshot(beginnerProfile, knowledge);

  const validChallenge = selectNextAdaptiveChallenge(beginnerProfile, knowledge, {
    randomFn: FIXED_RNG,
  });
  const validReport = validateContextualChallenge(validChallenge, snapshot, []);
  assert.equal(validReport.valid, true);
  assert.equal(validReport.score, 100);

  // Reject 1: Two unfamiliar words in sentenceSegments
  const twoNewWords: StructuredContextualChallenge = {
    ...validChallenge,
    sentenceSegments: [
      { text: '冷たい', reading: 'つめたい', isTarget: true },
      { text: '未知の単語' }, // Unfamiliar non-target word!
      { text: 'を', isParticle: true },
      { text: 'ください' },
    ],
  };
  const report1 = validateContextualChallenge(twoNewWords, snapshot, []);
  assert.equal(report1.valid, false);
  assert.ok(report1.failedCheckIds.includes('single_new_word'));
  assert.ok(report1.failedCheckIds.includes('all_other_words_familiar'));

  // Reject 2: Unfamiliar grammar
  const unknownGrammar: StructuredContextualChallenge = {
    ...validChallenge,
    familiarGrammarUsed: ['de_e_motion'],
  };
  const report2 = validateContextualChallenge(unknownGrammar, snapshot, []);
  assert.equal(report2.valid, false);
  assert.ok(report2.failedCheckIds.includes('grammar_understood'));

  // Reject 3: Unnatural Japanese (na-adjective missing な)
  const unnaturalJp: StructuredContextualChallenge = {
    ...validChallenge,
    exampleSentenceJp: 'これはきれい花です。',
  };
  const report3 = validateContextualChallenge(unnaturalJp, snapshot, []);
  assert.equal(report3.valid, false);
  assert.ok(report3.failedCheckIds.includes('natural_japanese'));

  // Reject 4: Advanced difficulty sent to beginner
  const tooHard: StructuredContextualChallenge = {
    ...validChallenge,
    difficulty: 'advanced',
  };
  const report4 = validateContextualChallenge(tooHard, snapshot, []);
  assert.equal(report4.valid, false);
  assert.ok(report4.failedCheckIds.includes('difficulty_match'));
});

test('Deterministic original expression evaluator rewards target word + polite phrasing gently', () => {
  const good = evaluateOriginalJapaneseSentenceDeterministic({
    learnerInput: '冷たいおちゃをください。',
    targetJapanese: '冷たい',
    targetReading: 'つめたい',
    targetRomaji: 'tsumetai',
    sampleNaturalSentence: '冷たいおちゃをください。',
    sampleRomaji: 'Tsumetai ocha o kudasai.',
    sampleTranslation: 'Cold green tea, please.',
    knownWords: ['おちゃ', 'みず', 'ください'],
  });
  assert.equal(good.isMeaningful, true);
  assert.equal(good.usedTargetWord, true);
  assert.ok(good.naturalnessScore >= 85);

  const missingTarget = evaluateOriginalJapaneseSentenceDeterministic({
    learnerInput: 'おちゃをください。',
    targetJapanese: '冷たい',
    targetReading: 'つめたい',
    targetRomaji: 'tsumetai',
    sampleNaturalSentence: '冷たいおちゃをください。',
    sampleRomaji: 'Tsumetai ocha o kudasai.',
    sampleTranslation: 'Cold green tea, please.',
    knownWords: ['おちゃ', 'みず', 'ください'],
  });
  assert.equal(missingTarget.isMeaningful, true);
  assert.equal(missingTarget.usedTargetWord, false);
});

test('sanitizeSentenceKnowledgePayload enforces Firestore blueprint limits cleanly', () => {
  const profile = createInitialProfile({ hasCompletedOnboarding: true });
  const knowledge = createInitialSentenceKnowledge(profile);
  knowledge.recentChallengeIds = Array.from({ length: 60 }, (_, i) => `c-${i}`);
  knowledge.contextualUnderstandingScore = 145;
  knowledge.retentionScore = -12;

  const sanitized = sanitizeSentenceKnowledgePayload(knowledge, 'user-123');
  assert.equal(sanitized.userId, 'user-123');
  assert.equal(sanitized.recentChallengeIds.length, 40);
  assert.equal(sanitized.contextualUnderstandingScore, 100);
  assert.equal(sanitized.retentionScore, 0);
});

test('Absolute Beginner Bridge annotates every Unit 1 word with Kana, Romaji, English, lesson origin, and strips Kanji in Easy Mode', () => {
  const beginnerProfile = createInitialProfile({ hasCompletedOnboarding: true });
  beginnerProfile.completedUnitIds = ['unit-1-basics'];
  const knowledge = createInitialSentenceKnowledge(beginnerProfile);

  const challenge = selectNextAdaptiveChallenge(beginnerProfile, knowledge, {
    randomFn: FIXED_RNG,
  });

  const tokens = annotateSentenceForBeginner(challenge.sentenceSegments, challenge);
  const wordTokens = tokens.filter((t) => !t.isPunctuation);
  assert.ok(wordTokens.length >= 3);

  // Target word has pure Hiragana displayKana and Romaji
  const target = wordTokens.find((t) => t.isTarget);
  assert.ok(target);
  assert.ok(!/[\u4e00-\u9faf]/.test(target.displayKana), 'Easy Mode target kana must not contain Kanji');
  assert.ok(target.romaji.length >= 2);
  assert.equal(target.sourceLabel, 'New Word');

  // Familiar Unit 1 words show Unit 1 badge + English meaning + Romaji
  const mizuOrOcha = wordTokens.find(
    (t) => t.displayKana === 'みず' || t.displayKana === 'おちゃ'
  );
  assert.ok(mizuOrOcha);
  assert.equal(mizuOrOcha.sourceLabel, 'Unit 1');
  assert.ok(mizuOrOcha.english.includes('water') || mizuOrOcha.english.includes('tea'));

  // Particle を includes a friendly beginner explanation tip
  const particleO = wordTokens.find((t) => t.displayKana === 'を');
  assert.ok(particleO?.particleTip && particleO.particleTip.length > 10);

  // Full sentence Romaji is readable
  const fullRomaji = buildSentenceRomaji(tokens);
  assert.ok(fullRomaji.toLowerCase().includes('kudasai'));

  // Easy Mode removes Kanji from text cleanly
  assert.equal(formatTextForBeginnerMode('冷たいみずをください。', false), 'つめたいみずをください。');
  assert.equal(formatTextForBeginnerMode('冷たいみずをください。', true), '冷たいみずをください。');

  // Zero-keyboard guided expression bricks provide 3 columns
  const bricks = buildGuidedExpressionBricks(challenge, beginnerProfile, false);
  assert.ok(bricks.newWordBricks.length >= 1);
  assert.ok(bricks.lessonWordBricks.length >= 2);
  assert.ok(bricks.endingBricks.length >= 1);
  assert.ok(!/[\u4e00-\u9faf]/.test(bricks.newWordBricks[0].jp));
});

