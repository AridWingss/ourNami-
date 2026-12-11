import {
  AdaptiveProficiencyTier,
  ChallengeValidationReport,
  OriginalExpressionEvaluation,
  StructuredContextualChallenge,
  ValidationCheckItem,
} from '../types/sentenceFormation';

export interface KnownKnowledgeSnapshot {
  knownWords: Set<string>;
  knownGrammarIds: Set<string>;
  familiarStructures: string[];
  adaptiveLevel: AdaptiveProficiencyTier;
  masteredProductiveWordIds: Set<string>;
  discoveredWordIds: Set<string>;
}

const KNOWN_PARTICLES_AND_PUNCTUATION = new Set([
  'は',
  'を',
  'が',
  'に',
  'へ',
  'で',
  'と',
  'も',
  'の',
  'か',
  'ね',
  'よ',
  '。',
  '、',
  '！',
  '？',
  '!',
  '?',
  ' ',
  '　',
]);

const JAPANESE_SCRIPT_REGEX = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/;
const LATIN_LEAK_REGEX = /[A-Za-z]{3,}/;
const UNNATURAL_NA_ADJECTIVE_REGEX = /(静か|しずか|きれい|すき)[^\sなはがをでにへとも。、！？]{1,}/;

function normalizeJpToken(token: string): string {
  return token.replace(/[。、！？!?\s　]/g, '').trim();
}

function isTokenKnown(token: string, reading: string | undefined, knownWords: Set<string>): boolean {
  const clean = normalizeJpToken(token);
  if (!clean || KNOWN_PARTICLES_AND_PUNCTUATION.has(clean)) return true;
  if (knownWords.has(clean)) return true;
  if (reading && knownWords.has(normalizeJpToken(reading))) return true;
  // Also accept polite compound suffixes made of known pieces (e.g., すきです, をください)
  for (const known of knownWords) {
    if (known.length >= 2 && clean === `${known}です`) return true;
    if (known.length >= 2 && clean === `${known}ます`) return true;
  }
  return false;
}

function isDifficultyAppropriate(
  challengeDifficulty: AdaptiveProficiencyTier,
  learnerLevel: AdaptiveProficiencyTier,
  sentenceLength: number
): boolean {
  if (learnerLevel === 'beginner') {
    return challengeDifficulty === 'beginner' && sentenceLength <= 26;
  }
  if (learnerLevel === 'developing') {
    return (
      (challengeDifficulty === 'beginner' || challengeDifficulty === 'developing') &&
      sentenceLength <= 38
    );
  }
  return sentenceLength <= 56;
}

/**
 * Phase 8: 10-Point Content Validation Gate.
 * Every challenge (curated OR Gemini-generated) MUST pass all 10 checks
 * before it can ever be presented to a learner.
 */
export function validateContextualChallenge(
  challenge: StructuredContextualChallenge,
  snapshot: KnownKnowledgeSnapshot,
  recentChallengeIds: string[] = []
): ChallengeValidationReport {
  const checks: ValidationCheckItem[] = [];

  const targetClean = normalizeJpToken(challenge.targetVocabulary);
  const readingClean = normalizeJpToken(challenge.reading || '');
  const isDiscoveryActivity =
    challenge.activityType === 'contextual_discovery' ||
    challenge.activityType === 'visual_discovery';

  // 1. Word eligibility
  const alreadyProductivelyMastered = snapshot.masteredProductiveWordIds.has(
    challenge.targetWordId
  );
  const wordEligibilityPassed =
    Boolean(challenge.targetWordId) &&
    targetClean.length >= 1 &&
    JAPANESE_SCRIPT_REGEX.test(targetClean) &&
    !(isDiscoveryActivity && alreadyProductivelyMastered);
  checks.push({
    checkId: 'word_eligibility',
    passed: wordEligibilityPassed,
    message: wordEligibilityPassed
      ? 'Target word is eligible for this learner.'
      : 'Target word is invalid or already productively mastered for a first-time discovery.',
  });

  // Analyze segments for single-new-word and familiarity checks
  const segments = Array.isArray(challenge.sentenceSegments)
    ? challenge.sentenceSegments
    : [];
  const targetSegments = segments.filter((s) => s.isTarget);
  const nonTargetContentSegments = segments.filter(
    (s) => !s.isTarget && !s.isParticle && normalizeJpToken(s.text).length > 0
  );

  const unfamiliarNonTargetTokens = nonTargetContentSegments.filter(
    (s) => !isTokenKnown(s.text, s.reading, snapshot.knownWords)
  );

  // 2. Single new vocabulary item rule (strictly 1 target in discovery; <=1 in all)
  const singleNewWordPassed =
    targetSegments.length === 1 &&
    unfamiliarNonTargetTokens.length === 0 &&
    (challenge.exampleSentenceJp.includes(targetClean) ||
      (readingClean.length > 0 && challenge.exampleSentenceJp.includes(readingClean)));
  checks.push({
    checkId: 'single_new_word',
    passed: singleNewWordPassed,
    message: singleNewWordPassed
      ? 'Exactly one target vocabulary item is introduced in the sentence.'
      : `Single-new-word rule violated (targetSegments=${targetSegments.length}, unfamiliarOther=${unfamiliarNonTargetTokens.map((s) => s.text).join(',')}).`,
  });

  // 3. All other words familiar to the learner
  const declaredFamiliar = Array.isArray(challenge.familiarVocabularyUsed)
    ? challenge.familiarVocabularyUsed
    : [];
  const unknownDeclaredFamiliar = declaredFamiliar.filter(
    (w) => !isTokenKnown(w, undefined, snapshot.knownWords)
  );
  const allOtherFamiliarPassed =
    unfamiliarNonTargetTokens.length === 0 &&
    unknownDeclaredFamiliar.length === 0 &&
    declaredFamiliar.length >= 1;
  checks.push({
    checkId: 'all_other_words_familiar',
    passed: allOtherFamiliarPassed,
    message: allOtherFamiliarPassed
      ? 'All supporting words in the sentence are already familiar to the learner.'
      : `Supporting words include unfamiliar vocabulary: ${[
          ...unfamiliarNonTargetTokens.map((s) => s.text),
          ...unknownDeclaredFamiliar,
        ].join(', ')}`,
  });

  // 4. Grammar already understood
  const declaredGrammar = Array.isArray(challenge.familiarGrammarUsed)
    ? challenge.familiarGrammarUsed
    : [];
  const unknownGrammar = declaredGrammar.filter(
    (g) => !snapshot.knownGrammarIds.has(g)
  );
  const grammarPassed = declaredGrammar.length >= 1 && unknownGrammar.length === 0;
  checks.push({
    checkId: 'grammar_understood',
    passed: grammarPassed,
    message: grammarPassed
      ? 'All sentence grammar patterns are already known.'
      : `Unfamiliar grammar detected: ${unknownGrammar.join(', ') || 'none specified'}.`,
  });

  // 5. Natural & grammatically correct Japanese
  const sentenceJp = (challenge.exampleSentenceJp || '').trim();
  const naturalJapanesePassed =
    sentenceJp.length >= 4 &&
    JAPANESE_SCRIPT_REGEX.test(sentenceJp) &&
    !LATIN_LEAK_REGEX.test(sentenceJp) &&
    !UNNATURAL_NA_ADJECTIVE_REGEX.test(sentenceJp) &&
    !sentenceJp.includes('undefined') &&
    !sentenceJp.includes('null');
  checks.push({
    checkId: 'natural_japanese',
    passed: naturalJapanesePassed,
    message: naturalJapanesePassed
      ? 'Japanese sentence is natural and structurally well-formed.'
      : 'Japanese sentence failed naturalness or script hygiene checks.',
  });

  // 6. Context sufficient to infer meaning
  const hasGoodOptions =
    challenge.activityType === 'sentence_construction'
      ? Boolean(challenge.constructionTiles?.length && challenge.correctTileIds?.length)
      : challenge.activityType === 'independent_expression'
        ? Boolean(challenge.expressionPrompt?.situation && challenge.expressionPrompt?.sampleNaturalSentence)
        : Boolean(
            challenge.options &&
              challenge.options.length >= 3 &&
              challenge.options.filter((o) => o.isCorrect).length === 1
          );
  const sufficientContextPassed =
    (challenge.contextDescription || '').trim().length >= 16 &&
    Boolean(challenge.visualScene?.captionEn) &&
    (challenge.optionalHint || '').trim().length >= 10 &&
    hasGoodOptions;
  checks.push({
    checkId: 'sufficient_context',
    passed: sufficientContextPassed,
    message: sufficientContextPassed
      ? 'Context, hint, and interactive prompts support meaningful inference.'
      : 'Context or interactive activity fields are incomplete.',
  });

  // 7. Accurate explanation & additional example
  const additionalJp = challenge.additionalExample?.japanese || '';
  const accurateExplanationPassed =
    (challenge.explanation || '').trim().length >= 18 &&
    (challenge.naturalUsageNote || '').trim().length >= 15 &&
    (challenge.meaning || '').trim().length >= 2 &&
    additionalJp.length >= 4 &&
    JAPANESE_SCRIPT_REGEX.test(additionalJp) &&
    (additionalJp.includes(targetClean) ||
      (readingClean.length > 0 && additionalJp.includes(readingClean))) &&
    Boolean(challenge.additionalExample?.translation?.trim());
  checks.push({
    checkId: 'accurate_explanation',
    passed: accurateExplanationPassed,
    message: accurateExplanationPassed
      ? 'Explanation, usage note, and second example are complete and aligned.'
      : 'Explanation or additional example is missing or omits the target word.',
  });

  // 8. Difficulty appropriate for learner tier
  const difficultyPassed = isDifficultyAppropriate(
    challenge.difficulty,
    snapshot.adaptiveLevel,
    sentenceJp.length
  );
  checks.push({
    checkId: 'difficulty_match',
    passed: difficultyPassed,
    message: difficultyPassed
      ? 'Challenge difficulty and sentence length match learner tier.'
      : `Challenge difficulty (${challenge.difficulty}, len=${sentenceJp.length}) exceeds learner tier (${snapshot.adaptiveLevel}).`,
  });

  // 9. Non-repetitive compared to recent history
  const immediateRecent = recentChallengeIds.slice(0, 3);
  const nonRepetitivePassed = !immediateRecent.includes(challenge.challengeId);
  checks.push({
    checkId: 'non_repetitive',
    passed: nonRepetitivePassed,
    message: nonRepetitivePassed
      ? 'Challenge differs from immediately preceding activities.'
      : 'Challenge duplicates an immediately recent activity.',
  });

  // 10. Useful everyday vocabulary
  const usefulPassed =
    targetClean.length >= 1 &&
    targetClean.length <= 12 &&
    Boolean(challenge.partOfSpeech) &&
    Boolean(challenge.romaji?.trim()) &&
    !/^(test|foo|bar|unknown|placeholder)$/i.test(challenge.meaning.trim());
  checks.push({
    checkId: 'useful_vocabulary',
    passed: usefulPassed,
    message: usefulPassed
      ? 'Vocabulary item is practical and well-described.'
      : 'Vocabulary metadata failed usefulness check.',
  });

  const failedCheckIds = checks.filter((c) => !c.passed).map((c) => c.checkId);
  const passedCount = checks.length - failedCheckIds.length;

  return {
    valid: failedCheckIds.length === 0,
    score: Math.round((passedCount / checks.length) * 100),
    checks,
    failedCheckIds,
  };
}

/**
 * Deterministic linguistic evaluator for Independent Expression sentences.
 * Gives warm, constructive feedback without requiring a network roundtrip,
 * and serves as an honest structured check alongside Gemini evaluation.
 */
export function evaluateOriginalJapaneseSentenceDeterministic(params: {
  learnerInput: string;
  targetJapanese: string;
  targetReading: string;
  targetRomaji: string;
  sampleNaturalSentence: string;
  sampleRomaji: string;
  sampleTranslation: string;
  knownWords: string[];
}): OriginalExpressionEvaluation {
  const raw = params.learnerInput.trim();
  const normalized = raw.replace(/\s+/g, '');
  const lower = raw.toLowerCase();

  const hasJapanese = JAPANESE_SCRIPT_REGEX.test(normalized);
  const usedTargetWord =
    normalized.includes(params.targetJapanese) ||
    (params.targetReading.length > 0 && normalized.includes(params.targetReading)) ||
    (params.targetRomaji.length >= 3 &&
      lower.includes(params.targetRomaji.toLowerCase()));

  const hasPoliteEnding =
    /(です|ください|ます|desu|kudasai|masu)[。!！?？]?$/i.test(normalized);
  const hasParticle = /[はをがへでと]/.test(normalized);

  const familiarHits = params.knownWords.filter(
    (w) => w.length >= 2 && normalized.includes(w)
  ).length;

  const isMeaningful =
    raw.length >= 4 &&
    (hasJapanese || lower.split(/\s+/).length >= 2) &&
    (usedTargetWord || familiarHits >= 1);

  let naturalnessScore = 40;
  if (usedTargetWord) naturalnessScore += 28;
  if (hasJapanese) naturalnessScore += 12;
  if (hasPoliteEnding) naturalnessScore += 12;
  if (hasParticle) naturalnessScore += 8;
  naturalnessScore = Math.min(100, naturalnessScore);

  if (!isMeaningful) {
    return {
      isMeaningful: false,
      usedTargetWord,
      naturalnessScore: 25,
      praiseNote: 'Great first try! Try combining a couple of familiar words into a short phrase.',
      gentleCoachingTip: `Include ${params.targetJapanese} (${params.targetRomaji}) with a familiar ending like をください or です.`,
      naturalModelJp: params.sampleNaturalSentence,
      naturalModelRomaji: params.sampleRomaji,
      naturalModelEn: params.sampleTranslation,
      source: 'deterministic',
    };
  }

  if (usedTargetWord && hasPoliteEnding && hasJapanese) {
    return {
      isMeaningful: true,
      usedTargetWord: true,
      naturalnessScore,
      praiseNote: `Natural expression! You used ${params.targetJapanese} inside a polite Japanese sentence.`,
      gentleCoachingTip: hasParticle
        ? 'Your particle flow and polite ending sound clear and polite.'
        : 'Tip: check if a small particle like を, は, or が makes the connection even smoother.',
      naturalModelJp: params.sampleNaturalSentence,
      naturalModelRomaji: params.sampleRomaji,
      naturalModelEn: params.sampleTranslation,
      source: 'deterministic',
    };
  }

  if (!usedTargetWord) {
    return {
      isMeaningful: true,
      usedTargetWord: false,
      naturalnessScore: Math.min(naturalnessScore, 68),
      praiseNote: 'Nice Japanese phrasing using words you already know!',
      gentleCoachingTip: `Next, try weaving in today’s focus word ${params.targetJapanese} (${params.targetRomaji}).`,
      naturalModelJp: params.sampleNaturalSentence,
      naturalModelRomaji: params.sampleRomaji,
      naturalModelEn: params.sampleTranslation,
      source: 'deterministic',
    };
  }

  return {
    isMeaningful: true,
    usedTargetWord: true,
    naturalnessScore,
    praiseNote: `Awesome — you brought ${params.targetJapanese} into your own sentence!`,
    gentleCoachingTip: hasPoliteEnding
      ? 'Using Japanese script (or tapping the starter chips) builds reading fluency even faster.'
      : 'Adding a polite ending like です or をください makes it sound ready for real conversations.',
    naturalModelJp: params.sampleNaturalSentence,
    naturalModelRomaji: params.sampleRomaji,
    naturalModelEn: params.sampleTranslation,
    source: 'deterministic',
  };
}
