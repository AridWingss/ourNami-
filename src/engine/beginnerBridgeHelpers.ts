import { JAPANESE_UNITS } from '../data/languageCatalog';
import { LearnerProfile } from '../types/nami';
import {
  FuriganaSegment,
  StructuredContextualChallenge,
} from '../types/sentenceFormation';
import { DISCOVERY_VOCABULARY_CATALOG } from './sentenceFormationCatalog';
import { japaneseToRomaji } from './romajiHelper';

export interface BeginnerWordBridgeToken {
  text: string;
  displayKanji: string;
  displayKana: string;
  romaji: string;
  english: string;
  sourceLabel: string;
  particleTip?: string;
  isTarget: boolean;
  isParticle: boolean;
  isPunctuation: boolean;
}

interface KnownTokenMeta {
  kana: string;
  romaji: string;
  english: string;
  sourceLabel: string;
  particleTip?: string;
}

const PARTICLE_META: Record<string, KnownTokenMeta> = {
  を: {
    kana: 'を',
    romaji: 'o',
    english: 'links item',
    sourceLabel: 'Connector',
    particleTip: 'を (o) quietly connects the item you want to "kudasai" (please) or an action.',
  },
  は: {
    kana: 'は',
    romaji: 'wa',
    english: 'topic',
    sourceLabel: 'Connector',
    particleTip: 'は (pronounced "wa") marks what you are talking about.',
  },
  が: {
    kana: 'が',
    romaji: 'ga',
    english: 'subject',
    sourceLabel: 'Connector',
    particleTip: 'が (ga) connects what you like right before "suki desu" (like).',
  },
  へ: {
    kana: 'へ',
    romaji: 'e',
    english: 'toward',
    sourceLabel: 'Connector',
    particleTip: 'へ (pronounced "e") points toward a destination before "ikimasu" (go).',
  },
  と: {
    kana: 'と',
    romaji: 'to',
    english: 'with / and',
    sourceLabel: 'Connector',
    particleTip: 'と (to) connects two nouns ("and") or a person you go with ("with").',
  },
  に: {
    kana: 'に',
    romaji: 'ni',
    english: 'at / to',
    sourceLabel: 'Connector',
    particleTip: 'に (ni) marks a time or destination.',
  },
  で: {
    kana: 'で',
    romaji: 'de',
    english: 'by / at',
    sourceLabel: 'Connector',
    particleTip: 'で (de) shows how you travel or where an action happens.',
  },
  か: {
    kana: 'か',
    romaji: 'ka',
    english: 'question?',
    sourceLabel: 'Connector',
    particleTip: 'か (ka) at the end turns a polite sentence into a question.',
  },
};

const PUNCTUATION_SET = new Set(['。', '、', '！', '？', '!', '?']);

function buildLookupMap(): Map<string, KnownTokenMeta> {
  const map = new Map<string, KnownTokenMeta>();

  for (const [k, v] of Object.entries(PARTICLE_META)) {
    map.set(k, v);
  }

  for (const unit of JAPANESE_UNITS) {
    for (const w of unit.wordsTaught) {
      map.set(w.japanese, {
        kana: w.japanese,
        romaji: w.romaji.toLowerCase(),
        english: w.english.toLowerCase(),
        sourceLabel: `Unit ${unit.unitNumber}`,
      });
    }
  }

  // Common polite compound endings taught in lessons
  map.set('すきです', {
    kana: 'すきです',
    romaji: 'suki desu',
    english: 'like',
    sourceLabel: 'Unit 6',
  });
  map.set('をください', {
    kana: 'をください',
    romaji: 'o kudasai',
    english: 'please',
    sourceLabel: 'Unit 1',
  });
  map.set('行きます', {
    kana: 'いきます',
    romaji: 'ikimasu',
    english: 'go',
    sourceLabel: 'Unit 9',
  });

  // Also index all contextual discovery words so previously discovered words get full annotations
  for (const entry of DISCOVERY_VOCABULARY_CATALOG) {
    const meta: KnownTokenMeta = {
      kana: entry.reading,
      romaji: entry.romaji,
      english: entry.meaning.split('(')[0].trim(),
      sourceLabel: 'Discovered',
    };
    map.set(entry.japanese, meta);
    map.set(entry.reading, meta);
  }

  return map;
}

const TOKEN_LOOKUP = buildLookupMap();

/**
 * Turns every segment of a Japanese sentence into a beginner-friendly
 * word-by-word bridge showing pure Hiragana/Katakana, Romaji, English meaning,
 * and exact Lesson connection (e.g. "Unit 1").
 */
export function annotateSentenceForBeginner(
  segments: FuriganaSegment[],
  challenge: Pick<
    StructuredContextualChallenge,
    'targetVocabulary' | 'reading' | 'romaji' | 'meaning'
  >
): BeginnerWordBridgeToken[] {
  return segments.map((seg) => {
    const raw = seg.text.trim();
    if (PUNCTUATION_SET.has(raw)) {
      return {
        text: raw,
        displayKanji: raw,
        displayKana: raw,
        romaji: '',
        english: '',
        sourceLabel: '',
        isTarget: false,
        isParticle: false,
        isPunctuation: true,
      };
    }

    if (seg.isTarget) {
      return {
        text: raw,
        displayKanji: raw,
        displayKana: seg.reading || challenge.reading || raw,
        romaji: challenge.romaji,
        english: challenge.meaning.split('(')[0].trim(),
        sourceLabel: 'New Word',
        isTarget: true,
        isParticle: false,
        isPunctuation: false,
      };
    }

    const found =
      TOKEN_LOOKUP.get(raw) ||
      (seg.reading ? TOKEN_LOOKUP.get(seg.reading) : undefined);

    if (found) {
      return {
        text: raw,
        displayKanji: raw,
        displayKana: seg.reading || found.kana || raw,
        romaji: found.romaji,
        english: found.english,
        sourceLabel: found.sourceLabel,
        particleTip: found.particleTip,
        isTarget: false,
        isParticle: Boolean(seg.isParticle || PARTICLE_META[raw]),
        isPunctuation: false,
      };
    }

    return {
      text: raw,
      displayKanji: raw,
      displayKana: seg.reading || raw,
      romaji: japaneseToRomaji(seg.reading || raw).toLowerCase() || raw,
      english: 'familiar word',
      sourceLabel: 'Lesson',
      isTarget: false,
      isParticle: Boolean(seg.isParticle),
      isPunctuation: false,
    };
  });
}

/**
 * Builds the full Romaji reading for a segmented sentence so absolute beginners
 * can always sound out the entire sentence immediately.
 */
export function buildSentenceRomaji(tokens: BeginnerWordBridgeToken[]): string {
  const parts = tokens
    .filter((t) => !t.isPunctuation && t.romaji)
    .map((t) => t.romaji);
  if (parts.length === 0) return '';
  const joined = parts.join(' ');
  return joined.charAt(0).toUpperCase() + joined.slice(1) + '.';
}

/**
 * Replaces scary Kanji with readable Hiragana in prompts, options, hints, and
 * examples whenever the learner is in Easy Beginner Mode (showKanji === false).
 */
export function formatTextForBeginnerMode(
  text: string,
  showKanji: boolean
): string {
  if (showKanji || !text) return text;
  let result = text;
  for (const entry of DISCOVERY_VOCABULARY_CATALOG) {
    if (entry.japanese !== entry.reading && result.includes(entry.japanese)) {
      result = result.split(entry.japanese).join(entry.reading);
    }
  }
  result = result.split('行きます').join('いきます');
  return result;
}

/**
 * Returns the concrete lesson words the learner has already learned (with a
 * friendly Unit 1 starter set if they are brand new) so the UI can visibly
 * connect Sentence Formation to the Learning section.
 */
export function getConnectedLessonWords(profile: LearnerProfile): Array<{
  id: string;
  japanese: string;
  romaji: string;
  english: string;
  unitNumber: number;
}> {
  const completedSet = new Set(profile.completedUnitIds || []);
  const masteredSet = new Set(profile.masteredWordIds || []);
  const collected: Array<{
    id: string;
    japanese: string;
    romaji: string;
    english: string;
    unitNumber: number;
  }> = [];

  for (const unit of JAPANESE_UNITS) {
    const unitDone = completedSet.has(unit.id);
    for (const w of unit.wordsTaught) {
      if (unitDone || masteredSet.has(w.id) || unit.unitNumber === 1) {
        collected.push({
          id: w.id,
          japanese: w.japanese,
          romaji: w.romaji,
          english: w.english,
          unitNumber: unit.unitNumber,
        });
      }
    }
  }

  return collected;
}

export interface GuidedBuilderBrick {
  jp: string;
  kana: string;
  romaji: string;
  en: string;
  role: 'new_word' | 'lesson_word' | 'ending';
}

/**
 * Builds a 3-column 1-tap phrase builder for Independent Expression so absolute
 * beginners without a Japanese keyboard can genuinely create original sentences!
 */
export function buildGuidedExpressionBricks(
  challenge: StructuredContextualChallenge,
  profile: LearnerProfile,
  showKanji: boolean
): {
  newWordBricks: GuidedBuilderBrick[];
  lessonWordBricks: GuidedBuilderBrick[];
  endingBricks: GuidedBuilderBrick[];
} {
  const lessonWords = getConnectedLessonWords(profile);

  const newWordBricks: GuidedBuilderBrick[] = [
    {
      jp: showKanji ? challenge.targetVocabulary : challenge.reading,
      kana: challenge.reading,
      romaji: challenge.romaji,
      en: challenge.meaning.split('(')[0].trim(),
      role: 'new_word',
    },
  ];

  // Pick natural nouns from the learner's known lesson words
  const preferredOrder = ['みず', 'おちゃ', 'コーヒー', 'パン', 'これ', 'それ', 'えき', 'ホテル', 'ラーメン', 'すし', 'ともだち'];
  const nounCandidates = lessonWords
    .filter((w) => preferredOrder.includes(w.japanese))
    .slice(0, 4);

  const lessonWordBricks: GuidedBuilderBrick[] =
    nounCandidates.length > 0
      ? nounCandidates.map((w) => ({
          jp: w.japanese,
          kana: w.japanese,
          romaji: w.romaji.toLowerCase(),
          en: w.english.toLowerCase(),
          role: 'lesson_word',
        }))
      : [
          { jp: 'みず', kana: 'みず', romaji: 'mizu', en: 'water', role: 'lesson_word' },
          { jp: 'おちゃ', kana: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'lesson_word' },
        ];

  const hasWaDesu = (profile.completedUnitIds || []).includes('unit-3-market');
  const endingBricks: GuidedBuilderBrick[] = [
    {
      jp: 'をください。',
      kana: 'をください。',
      romaji: 'o kudasai.',
      en: 'please',
      role: 'ending',
    },
  ];

  if (hasWaDesu) {
    endingBricks.push({
      jp: 'です。',
      kana: 'です。',
      romaji: 'desu.',
      en: 'it is',
      role: 'ending',
    });
  }

  return {
    newWordBricks,
    lessonWordBricks,
    endingBricks,
  };
}
