import {
  JAPANESE_UNITS,
  JapaneseUnit,
  PlayableStep,
  VocabularyCardItem,
} from '../data/languageCatalog';
import { LearnerProfile, SessionLog } from '../types/nami';
import { shuffleArrayTrulyRandom } from './adaptiveQuizEngine';
import type { CompletedUnitPerformance } from './lessonPerformanceEngine';

export type AdaptiveDifficultyTier = 'easy' | 'medium' | 'hard';

export interface LearnerDifficultyAssessment {
  tier: AdaptiveDifficultyTier;
  label: string;
  shortLabel: string;
  rationale: string;
  recentAccuracyAvg: number | null;
  masteredRatioInUnit: number;
  isMasteryReplay: boolean;
  distractorTileCount: number;
  hideRomajiOnMediumSentences: boolean;
  hideRomajiOnHardSentences: boolean;
  skipMasteredDiscoveryCards: boolean;
}

export interface UnseenWordViolation {
  stepIndex: number;
  stepId: string;
  stepType: PlayableStep['type'];
  unseenToken: string;
  reason: string;
}

export interface LessonPrerequisiteAudit {
  unitId: string;
  valid: boolean;
  violations: UnseenWordViolation[];
}

interface ParticleClozeSpec {
  unitNumber: number;
  clozeDisplaySentence: string;
  englishPrompt: string;
  targetJapanese: string;
  targetRomaji: string;
  audioText: string;
  correctParticle: string;
  distractorParticles: string[];
  grammarContextId: string;
  explanation: string;
}

/**
 * Curated Bunpro/LingoDeer-inspired Grammar Particle Cloze challenges for Units 1–10.
 * Every single sentence uses ONLY words already taught in `1..unitNumber`!
 */
const UNIT_PARTICLE_CLOZE_SPECS: Record<number, ParticleClozeSpec> = {
  1: {
    unitNumber: 1,
    clozeDisplaySentence: 'みず [ ___ ] ください',
    englishPrompt: 'Water, please.',
    targetJapanese: 'みず を ください',
    targetRomaji: 'Mizu o kudasai',
    audioText: 'みずをください',
    correctParticle: 'を',
    distractorParticles: ['は', 'が', 'へ'],
    grammarContextId: 'gc-o-kudasai',
    explanation: 'を (o) links the item you want (みず) directly to ください (please).',
  },
  2: {
    unitNumber: 2,
    clozeDisplaySentence: 'コーヒー [ ___ ] ください',
    englishPrompt: 'Coffee, please.',
    targetJapanese: 'コーヒー を ください',
    targetRomaji: 'Kōhī o kudasai',
    audioText: 'コーヒーをください',
    correctParticle: 'を',
    distractorParticles: ['は', 'で', 'か'],
    grammarContextId: 'gc-o-kudasai',
    explanation: 'Use を (o) between a café item like コーヒー and ください.',
  },
  3: {
    unitNumber: 3,
    clozeDisplaySentence: 'これ [ ___ ] おいしい です',
    englishPrompt: 'This is delicious.',
    targetJapanese: 'これ は おいしい です',
    targetRomaji: 'Kore wa oishii desu',
    audioText: 'これはおいしいです',
    correctParticle: 'は',
    distractorParticles: ['を', 'が', 'か'],
    grammarContextId: 'gc-wa-desu',
    explanation: 'は (pronounced "wa") marks これ (this) as the topic of the sentence.',
  },
  4: {
    unitNumber: 4,
    clozeDisplaySentence: 'えき は どこ です [ ___ ]',
    englishPrompt: 'Where is the station?',
    targetJapanese: 'えき は どこ です か',
    targetRomaji: 'Eki wa doko desu ka?',
    audioText: 'えきはどこですか',
    correctParticle: 'か',
    distractorParticles: ['を', 'は', 'と'],
    grammarContextId: 'gc-ka-question',
    explanation: 'Add か (ka) at the end of です to turn any statement into a polite question.',
  },
  5: {
    unitNumber: 5,
    clozeDisplaySentence: 'コーヒー [ ___ ] パン を ください',
    englishPrompt: 'Coffee and bread, please.',
    targetJapanese: 'コーヒー と パン を ください',
    targetRomaji: 'Kōhī to pan o kudasai',
    audioText: 'コーヒーとパンをください',
    correctParticle: 'と',
    distractorParticles: ['は', 'が', 'か'],
    grammarContextId: 'gc-to-connector',
    explanation: 'と (to) connects two nouns together as "and" (コーヒー と パン).',
  },
  6: {
    unitNumber: 6,
    clozeDisplaySentence: 'わたし は にほん [ ___ ] すき です',
    englishPrompt: 'I like Japan.',
    targetJapanese: 'わたし は にほん が すき です',
    targetRomaji: 'Watashi wa Nihon ga suki desu',
    audioText: 'わたしはにほんがすきです',
    correctParticle: 'が',
    distractorParticles: ['を', 'へ', 'か'],
    grammarContextId: 'gc-ga-suki',
    explanation: 'With すき です (like), always mark what you like using が (ga), not を.',
  },
  7: {
    unitNumber: 7,
    clozeDisplaySentence: 'ラーメン [ ___ ] たべます',
    englishPrompt: 'I eat ramen.',
    targetJapanese: 'ラーメン を たべます',
    targetRomaji: 'Rāmen o tabemasu',
    audioText: 'ラーメンをたべます',
    correctParticle: 'を',
    distractorParticles: ['は', 'へ', 'で'],
    grammarContextId: 'gc-o-verb',
    explanation: 'を (o) marks the direct object of action verbs like たべます (eat) and のみます (drink).',
  },
  8: {
    unitNumber: 8,
    clozeDisplaySentence: 'きょう [ ___ ] すし を たべます',
    englishPrompt: 'Today I eat sushi.',
    targetJapanese: 'きょう は すし を たべます',
    targetRomaji: 'Kyō wa sushi o tabemasu',
    audioText: 'きょうはすしをたべます',
    correctParticle: 'は',
    distractorParticles: ['を', 'が', 'か'],
    grammarContextId: 'gc-time-topic',
    explanation: 'は (wa) sets きょう (today) as the timeframe topic before stating your plan.',
  },
  9: {
    unitNumber: 9,
    clozeDisplaySentence: 'でんしゃ [ ___ ] くうこう へ いきます',
    englishPrompt: 'I go to the airport by train.',
    targetJapanese: 'でんしゃ で くうこう へ いきます',
    targetRomaji: 'Densha de kūkō e ikimasu',
    audioText: 'でんしゃでくうこうへいきます',
    correctParticle: 'で',
    distractorParticles: ['を', 'は', 'が'],
    grammarContextId: 'gc-e-direction',
    explanation: 'で (de) marks the means of transport ("by train"), while へ (e) marks destination.',
  },
  10: {
    unitNumber: 10,
    clozeDisplaySentence: 'ともだち [ ___ ] ラーメン を たべます',
    englishPrompt: 'I eat ramen with my friend.',
    targetJapanese: 'ともだち と ラーメン を たべます',
    targetRomaji: 'Tomodachi to rāmen o tabemasu',
    audioText: 'ともだちとラーメンをたべます',
    correctParticle: 'と',
    distractorParticles: ['を', 'が', 'か'],
    grammarContextId: 'gc-to-with',
    explanation: 'After a person like ともだち (friend), と (to) means "with"!',
  },
};

const PARTICLE_ROMAJI_MAP: Record<string, string> = {
  を: 'o (object marker)',
  は: 'wa (topic marker)',
  が: 'ga (subject / likes)',
  か: 'ka (question marker)',
  と: 'to (and / with)',
  で: 'de (by / at)',
  へ: 'e (toward / to)',
};

const PARTICLE_ROMAJI_SHORT: Record<string, string> = {
  を: 'o',
  は: 'wa',
  が: 'ga',
  か: 'ka',
  と: 'to',
  で: 'de',
  へ: 'e',
};

const GRAMMAR_PARTICLES_SET = new Set([
  'を',
  'は',
  'が',
  'か',
  'と',
  'で',
  'へ',
  'の',
  'も',
  'に',
]);

export function normalizeJapaneseToken(raw: string): string {
  return raw
    .trim()
    .replace(/[？?！!。、.,「」『』\s]/g, '')
    .toLowerCase();
}

export function normalizeSentenceKey(raw: string): string {
  return normalizeJapaneseToken(raw);
}

/**
 * Assesses the learner's tracked mastery and computes the optimal difficulty tier
 * (Easy / Medium / Hard) for the target unit without making lessons boring or unfair.
 */
export function computeAdaptiveLearnerTier(
  profile: LearnerProfile | undefined,
  unit: JapaneseUnit
): LearnerDifficultyAssessment {
  const unitWordIds = unit.wordsTaught.map((w) => w.id);
  const masteredIds = new Set(profile?.masteredWordIds || []);
  const masteredInUnit = unitWordIds.filter((id) => masteredIds.has(id)).length;
  const masteredRatioInUnit =
    unitWordIds.length > 0 ? masteredInUnit / unitWordIds.length : 0;

  const isUnitCompleted = Boolean(
    profile?.completedUnitIds?.includes(unit.id)
  );
  const isMasteryReplay = isUnitCompleted;

  // Compute average recent accuracy across last 3 logged sessions (if any)
  const gradedLogs = (profile?.sessionLogs || [])
    .filter((log) => typeof log.accuracyPercent === 'number')
    .slice(0, 3);
  const recentAccuracyAvg =
    gradedLogs.length > 0
      ? Math.round(
          gradedLogs.reduce((acc, l) => acc + (l.accuracyPercent || 0), 0) /
            gradedLogs.length
        )
      : null;

  const complexityScore = profile?.inputComplexityScore ?? 2;
  const completedCount = profile?.completedUnitIds?.length ?? 0;

  let tier: AdaptiveDifficultyTier = 'medium';
  let rationale =
    'Slow-run spiral pace: revisits earlier units gently before building short sentences.';

  if (
    isMasteryReplay ||
    completedCount >= 4 ||
    complexityScore >= 7 ||
    profile?.experienceStage === 'natural_refinement'
  ) {
    tier = 'hard';
    rationale = isMasteryReplay
      ? 'Mastery Review: skips passive intros and focuses on active recall and short sentence synthesis.'
      : 'Steady mastery built across units: crisp recall with two plausible distractor tiles.';
  } else if (recentAccuracyAvg !== null && recentAccuracyAvg < 72) {
    tier = 'easy';
    rationale =
      'Calm guided pace: lighter distractor load and clear Romaji cues on every card.';
  }

  return {
    tier,
    label:
      tier === 'hard'
        ? 'Steady · Mastery Review'
        : tier === 'easy'
        ? 'Calm · Guided Pace'
        : 'Slow-Run · Spiral Pace',
    shortLabel:
      tier === 'hard' ? 'Hard' : tier === 'easy' ? 'Easy' : 'Medium',
    rationale,
    recentAccuracyAvg,
    masteredRatioInUnit,
    isMasteryReplay,
    distractorTileCount: tier === 'hard' ? 2 : 1,
    hideRomajiOnMediumSentences: false,
    hideRomajiOnHardSentences: false,
    skipMasteredDiscoveryCards: isMasteryReplay,
  };
}

/**
 * Collects every vocabulary word from earlier units (1 .. unitNumber - 1)
 * plus any already-mastered words up to the current unit, ensuring zero future spoilers.
 */
export function getPriorCurriculumWords(unitNumber: number): VocabularyCardItem[] {
  const words: VocabularyCardItem[] = [];
  for (const u of JAPANESE_UNITS) {
    if (u.unitNumber < unitNumber) {
      words.push(...u.wordsTaught);
    }
  }
  return words;
}

/**
 * Builds a Slow-Run Spiral Review step for Units 2–10 that actively recalls a core word
 * from an earlier unit (1 .. unitNumber - 1) BEFORE rushing into new vocabulary.
 * Prioritizes words not yet marked mastered so forgotten words surface naturally.
 */
export function buildPriorUnitSpiralRecallStep(
  unit: JapaneseUnit,
  profile?: LearnerProfile,
  rng?: () => number
): PlayableStep | null {
  if (unit.unitNumber <= 1) return null;
  const priorWords = getPriorCurriculumWords(unit.unitNumber);
  if (priorWords.length === 0) return null;

  const masteredSet = new Set(profile?.masteredWordIds || []);
  const needsRefresh = priorWords.filter((w) => !masteredSet.has(w.id));
  const candidatePool = needsRefresh.length > 0 ? needsRefresh : priorWords;

  // Deterministic yet varied pick across units (revisits older units, not just the immediately prior one)
  const pickedWord =
    candidatePool[(unit.unitNumber * 3 - 1) % candidatePool.length] ||
    priorWords[0];

  const distractorPool = shuffleArrayTrulyRandom(
    priorWords.filter((w) => w.id !== pickedWord.id),
    rng
  ).slice(0, 3);

  const rawOptions = [
    {
      id: `spiral-opt-${unit.unitNumber}-correct`,
      label: pickedWord.japanese,
      sublabel: pickedWord.romaji,
      revealAfterCheck: `${pickedWord.japanese} (${pickedWord.romaji}) = ${pickedWord.english}`,
      audioPreview: pickedWord.japanese,
      isCorrect: true,
    },
    ...distractorPool.map((d, idx) => ({
      id: `spiral-opt-${unit.unitNumber}-d${idx}`,
      label: d.japanese,
      sublabel: d.romaji,
      revealAfterCheck: `${d.japanese} (${d.romaji}) = ${d.english}`,
      audioPreview: d.japanese,
      isCorrect: false,
    })),
  ];

  const sourceUnit = pickedWord.unitNumber || Math.max(1, unit.unitNumber - 1);

  return {
    id: `${unit.id}-spiral-warmup`,
    type: 'recall_pick',
    stageBadge: `SPIRAL REVIEW · UNIT ${sourceUnit}`,
    difficultyTier: 'easy',
    instruction: `Warm-up from Unit ${sourceUnit} — recall this word before learning new ones:`,
    englishPrompt: pickedWord.english,
    targetJapanese: pickedWord.japanese,
    targetRomaji: pickedWord.romaji,
    audioText: pickedWord.japanese,
    connectionNote: `Slow-run revision keeps Unit ${sourceUnit} fresh while you build Unit ${unit.unitNumber}.`,
    options: shuffleArrayTrulyRandom(rawOptions, rng),
    tipNote: `${pickedWord.japanese} (${pickedWord.romaji}) = ${pickedWord.english} (from Unit ${sourceUnit})`,
  };
}

/**
 * Builds a Bunpro/LingoDeer-inspired Grammar Particle Cloze step using ONLY known words.
 */
export function buildUnitParticleClozeStep(
  unit: JapaneseUnit,
  rng?: () => number
): PlayableStep {
  const spec =
    UNIT_PARTICLE_CLOZE_SPECS[unit.unitNumber] || UNIT_PARTICLE_CLOZE_SPECS[1];

  const rawOptions = [
    {
      id: `cloze-opt-${unit.unitNumber}-correct`,
      label: spec.correctParticle,
      sublabel: PARTICLE_ROMAJI_SHORT[spec.correctParticle] || spec.correctParticle,
      revealAfterCheck: `${spec.correctParticle} — ${
        PARTICLE_ROMAJI_MAP[spec.correctParticle] || 'correct particle'
      }`,
      audioPreview: spec.correctParticle,
      isCorrect: true,
    },
    ...spec.distractorParticles.map((p, idx) => ({
      id: `cloze-opt-${unit.unitNumber}-d${idx}`,
      label: p,
      sublabel: PARTICLE_ROMAJI_SHORT[p] || p,
      revealAfterCheck: `${p} — ${PARTICLE_ROMAJI_MAP[p] || 'different particle'}`,
      audioPreview: p,
      isCorrect: false,
    })),
  ];

  return {
    id: `${unit.id}-particle-cloze`,
    type: 'recall_pick',
    stageBadge: 'FILL THE PARTICLE',
    difficultyTier: 'hard',
    isParticleCloze: true,
    clozeDisplaySentence: spec.clozeDisplaySentence,
    grammarContextId: spec.grammarContextId,
    instruction: 'Choose the exact Japanese particle to complete this sentence:',
    englishPrompt: spec.englishPrompt,
    targetJapanese: spec.targetJapanese,
    targetRomaji: spec.targetRomaji,
    audioText: spec.audioText,
    connectionNote: spec.explanation,
    options: shuffleArrayTrulyRandom(rawOptions, rng),
    tipNote: `${spec.targetJapanese} (${spec.targetRomaji}) — ${spec.explanation}`,
  };
}

/**
 * Adds plausible distractor tiles drawn STRICTLY from already-known words (never unseen future words!)
 * so sentence builders are genuinely Medium/Hard instead of blindly clicking every tile.
 */
export function enrichWordTilesWithKnownDistractors(params: {
  step: PlayableStep;
  knownWords: VocabularyCardItem[];
  distractorCount: number;
  hideRomaji: boolean;
  rng?: () => number;
}): PlayableStep {
  const { step, knownWords, distractorCount, hideRomaji, rng } = params;
  if (step.type !== 'word_tiles') return step;

  const isReverse = step.sentenceDirection === 'jp_to_en';

  if (isReverse && step.englishTiles && step.correctEnglishTileIds) {
    const existingCount = step.englishTiles.length;
    const correctCount = step.correctEnglishTileIds.length;
    const currentDistractors = Math.max(0, existingCount - correctCount);
    const needed = Math.max(0, distractorCount - currentDistractors);

    if (needed === 0) {
      return { ...step };
    }

    const usedLower = new Set(
      step.englishTiles.map((t) => t.text.toLowerCase().replace(/[.,!?]/g, ''))
    );
    const candidateWords = shuffleArrayTrulyRandom(knownWords, rng).filter(
      (w) => {
        const clean = w.english.split('/')[0].trim().toLowerCase();
        return clean.length > 0 && !usedLower.has(clean);
      }
    );

    const added = candidateWords.slice(0, needed).map((w, idx) => ({
      id: `${step.id}-en-dist-${idx}`,
      text: w.english.split('/')[0].trim(),
    }));

    return {
      ...step,
      englishTiles: [...step.englishTiles, ...added],
    };
  }

  if (!isReverse && step.wordTiles && step.correctTileIds) {
    // First filter out any existing distractor tile that is NOT in knownWords (safety guard!)
    const knownJpSet = new Set(
      knownWords.map((w) => normalizeJapaneseToken(w.japanese))
    );
    const correctIdSet = new Set(step.correctTileIds);

    const safeTiles = step.wordTiles.filter((t) => {
      if (correctIdSet.has(t.id)) return true;
      const norm = normalizeJapaneseToken(t.jp);
      return knownJpSet.has(norm) || GRAMMAR_PARTICLES_SET.has(norm);
    });

    const currentDistractors = Math.max(0, safeTiles.length - correctIdSet.size);
    const needed = Math.max(0, distractorCount - currentDistractors);

    const usedJp = new Set(safeTiles.map((t) => normalizeJapaneseToken(t.jp)));
    const candidateWords = shuffleArrayTrulyRandom(knownWords, rng).filter(
      (w) => !usedJp.has(normalizeJapaneseToken(w.japanese))
    );

    const added = candidateWords.slice(0, needed).map((w, idx) => ({
      id: `${step.id}-jp-dist-${idx}`,
      jp: w.japanese,
      romaji: w.romaji,
      hintEnglish: w.english,
      fromUnit: w.unitNumber,
    }));

    return {
      ...step,
      hideRomajiOnTiles: hideRomaji,
      wordTiles: [...safeTiles, ...added],
    };
  }

  return { ...step, hideRomajiOnTiles: hideRomaji };
}

/**
 * Checks whether all content tokens in a sentence's tiles are already in `knownJpTokens`.
 */
export function areSentenceTokensKnown(
  tiles: NonNullable<PlayableStep['wordTiles']>,
  correctIds: string[],
  knownJpTokens: Set<string>,
  allowedParticles: Set<string>
): boolean {
  const correctSet = new Set(correctIds);
  for (const tile of tiles) {
    if (!correctSet.has(tile.id)) continue;
    const norm = normalizeJapaneseToken(tile.jp);
    if (!norm) continue;
    if (allowedParticles.has(norm)) continue;
    if (!knownJpTokens.has(norm)) {
      return false;
    }
  }
  return true;
}

/**
 * Collects grammar particles that are explicitly taught/introduced in units up to `unitNumber`.
 */
export function getUnlockedParticlesForUnit(unitNumber: number): Set<string> {
  const particles = new Set<string>(['を']); // Unit 1 introduces を with ください
  if (unitNumber >= 3) particles.add('は');
  if (unitNumber >= 4) particles.add('か');
  if (unitNumber >= 5) particles.add('と');
  if (unitNumber >= 6) particles.add('が');
  if (unitNumber >= 9) {
    particles.add('で');
    particles.add('へ');
  }
  return particles;
}

/**
 * Checks whether a continuous Japanese phrase can be completely decomposed
 * into already-taught vocabulary tokens and unlocked grammar particles.
 */
function isComposableFromKnownTokens(
  phrase: string,
  knownTokens: Set<string>,
  allowedParticles: Set<string>
): boolean {
  if (!phrase) return true;
  if (knownTokens.has(phrase) || allowedParticles.has(phrase)) return true;

  const vocabList = [...knownTokens, ...allowedParticles].filter(
    (t) => t.length > 0
  );
  const n = phrase.length;
  const dp = new Array<boolean>(n + 1).fill(false);
  dp[0] = true;

  for (let i = 0; i < n; i++) {
    if (!dp[i]) continue;
    for (const token of vocabList) {
      const end = i + token.length;
      if (end <= n && !dp[end] && phrase.startsWith(token, i)) {
        dp[end] = true;
      }
    }
  }
  return dp[n];
}

/**
 * Strict Zero-Unseen-Words Validator:
 * Walks a lesson's step queue from index 0 to N-1, tracking every word introduced by `new_word`
 * cards (starting from `priorUnits` words). Flags ANY step that quizzes, pairs, or asks the user
 * to construct a sentence using a word that has NOT YET been introduced!
 */
export function validateZeroUnseenWordsInLesson(
  unit: JapaneseUnit,
  steps: PlayableStep[],
  extraKnownJapaneseWords: string[] = []
): LessonPrerequisiteAudit {
  const knownTokens = new Set<string>();
  for (const w of getPriorCurriculumWords(unit.unitNumber)) {
    knownTokens.add(normalizeJapaneseToken(w.japanese));
  }
  for (const w of extraKnownJapaneseWords) {
    knownTokens.add(normalizeJapaneseToken(w));
  }

  const allowedParticles = getUnlockedParticlesForUnit(unit.unitNumber);
  const violations: UnseenWordViolation[] = [];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];

    if (step.type === 'new_word') {
      if (step.newWordCard?.japanese) {
        knownTokens.add(normalizeJapaneseToken(step.newWordCard.japanese));
      }
      if (step.targetJapanese) {
        knownTokens.add(normalizeJapaneseToken(step.targetJapanese));
      }
      continue;
    }

    if (step.type === 'recall_pick' && !step.isParticleCloze) {
      const targetNorm = normalizeJapaneseToken(step.targetJapanese);
      if (
        targetNorm &&
        !isComposableFromKnownTokens(targetNorm, knownTokens, allowedParticles)
      ) {
        violations.push({
          stepIndex: i,
          stepId: step.id,
          stepType: step.type,
          unseenToken: step.targetJapanese,
          reason: `Recall step tests "${step.targetJapanese}" before it was taught in a new_word card.`,
        });
      }
      continue;
    }

    if (step.type === 'match_pairs' && step.matchPairs) {
      for (const pair of step.matchPairs) {
        const norm = normalizeJapaneseToken(pair.japanese);
        if (norm && !knownTokens.has(norm)) {
          violations.push({
            stepIndex: i,
            stepId: step.id,
            stepType: step.type,
            unseenToken: pair.japanese,
            reason: `Match pair includes "${pair.japanese}" before it was taught.`,
          });
        }
      }
      continue;
    }

    if (step.type === 'word_tiles' && step.wordTiles && step.correctTileIds) {
      const correctSet = new Set(step.correctTileIds);
      for (const tile of step.wordTiles) {
        const norm = normalizeJapaneseToken(tile.jp);
        if (!norm || allowedParticles.has(norm)) continue;
        if (!knownTokens.has(norm)) {
          violations.push({
            stepIndex: i,
            stepId: step.id,
            stepType: step.type,
            unseenToken: tile.jp,
            reason: correctSet.has(tile.id)
              ? `Sentence answer requires unseen word "${tile.jp}" (${tile.romaji}) before it was taught!`
              : `Sentence distractor tile includes unseen word "${tile.jp}" (${tile.romaji})!`,
          });
        }
      }
    }
  }

  return {
    unitId: unit.id,
    valid: violations.length === 0,
    violations,
  };
}

/**
 * Persists learner mastery progression after completing a unit without violating
 * Firestore's strict key allowlist (updates `inputComplexityScore` 1–10 and `sessionLogs`).
 */
export function recordUnitMasteryTransition(
  profile: LearnerProfile,
  params: {
    unit: JapaneseUnit;
    performance: CompletedUnitPerformance;
    nowIso?: string;
  }
): Pick<LearnerProfile, 'inputComplexityScore' | 'sessionLogs'> {
  const { unit, performance, nowIso = new Date().toISOString() } = params;

  const currentComplexity = profile.inputComplexityScore ?? 2;
  let delta = 0.5;
  if (performance.accuracyPercent >= 90) {
    delta = 1;
  } else if (performance.accuracyPercent < 70) {
    delta = -0.5;
  }
  const nextComplexity = Math.max(
    1,
    Math.min(10, Number((currentComplexity + delta).toFixed(1)))
  );

  const newLog: SessionLog = {
    id: `unit-log-${unit.id}-${Date.now()}`,
    dateIso: nowIso.slice(0, 10),
    languageCode: profile.targetLanguage || 'ja',
    mode: 'guided',
    scenarioTitle: `Unit ${unit.unitNumber}: ${unit.title}`,
    turnsCompleted: performance.gradedTotal,
    expressionsEncountered: unit.wordsTaught.length,
    expressionsReused: performance.firstTryCorrectCount,
    durationMinutes: 4,
    xpEarned: performance.totalUnitXpEarned,
    accuracyPercent: performance.accuracyPercent,
  };

  // Keep max 45 logs (well inside Firestore's 60-item cap)
  const nextLogs = [newLog, ...(profile.sessionLogs || [])].slice(0, 45);

  return {
    inputComplexityScore: nextComplexity,
    sessionLogs: nextLogs,
  };
}
