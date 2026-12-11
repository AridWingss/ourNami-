import { JAPANESE_UNITS } from '../data/languageCatalog';
import { AdaptiveWordItem } from './adaptiveQuizEngine';

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
import {
  normalizeRomajiOrJapanese,
  UnitSentenceFormationChallenge,
} from './learningEngine';
import { rankVocabularyForAdaptiveReview } from './learningIntelligenceEngine';
import { LearnerIntelligenceProfile } from '../types/learningIntelligence';

export interface StoryRemixChallenge {
  id: string;
  minUnitNumber: number;
  usedUnits: number[];
  sceneTitle: string;
  settingTag: string;
  speakerName: string;
  speakerRole: string;
  speakerJapanese: string;
  speakerRomaji: string;
  speakerEnglish: string;
  learnerGoalEnglish: string;
  replyBeforeBlank: { jp: string; romaji: string } | null;
  replyAfterBlank: { jp: string; romaji: string } | null;
  blankWordId: string;
  blankJapanese: string;
  blankRomaji: string;
  blankEnglish: string;
  blankFromUnit: number;
  fullReplyJapanese: string;
  fullReplyRomaji: string;
  fullReplyEnglish: string;
  reactionJapanese: string;
  reactionRomaji: string;
  reactionEnglish: string;
  distractorWordIds: string[];
}

export interface WordForgeChallenge extends UnitSentenceFormationChallenge {
  minUnitNumber: number;
  usedUnits: number[];
  recombinationLabel: string;
}

export interface MemoryRescuePrompt {
  word: AdaptiveWordItem;
  fromUnit: number;
  isFading: boolean;
  reasonLabel: string;
  hintSyllable: string;
  maskedPattern: string;
}

export interface ActiveRecallCheckResult {
  isCorrect: boolean;
  matchedScript: 'japanese' | 'romaji' | 'none';
  normalizedInput: string;
}

/**
 * Forgiving Romaji normalizer for beginner typing (handles macrons, long vowels,
 * double vowels like ou/oo/uu/aa/ii, hyphens, spaces, and case).
 */
export function normalizeRecallRomaji(raw: string): string {
  return normalizeRomajiOrJapanese(raw)
    .replace(/ou/g, 'o')
    .replace(/oo/g, 'o')
    .replace(/uu/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'e')
    .replace(/ii/g, 'i')
    .replace(/\s+/g, '');
}

/**
 * Checks whether a learner's typed Romaji or Japanese Kana accurately recalls
 * the target Japanese word (never accepts English meaning as a Japanese recall).
 */
export function evaluateActiveRecallInput(params: {
  userInput: string;
  targetJapanese: string;
  targetRomaji: string;
}): ActiveRecallCheckResult {
  const trimmed = params.userInput.trim();
  if (!trimmed) {
    return { isCorrect: false, matchedScript: 'none', normalizedInput: '' };
  }

  const normalizedInput = normalizeRomajiOrJapanese(trimmed).replace(/\s+/g, '');
  const normalizedTargetJp = normalizeRomajiOrJapanese(
    params.targetJapanese
  ).replace(/\s+/g, '');

  if (normalizedInput && normalizedInput === normalizedTargetJp) {
    return {
      isCorrect: true,
      matchedScript: 'japanese',
      normalizedInput,
    };
  }

  const relaxedInput = normalizeRecallRomaji(trimmed);
  const relaxedTargetRomaji = normalizeRecallRomaji(params.targetRomaji);

  if (relaxedInput && relaxedInput === relaxedTargetRomaji) {
    return {
      isCorrect: true,
      matchedScript: 'romaji',
      normalizedInput: relaxedInput,
    };
  }

  return {
    isCorrect: false,
    matchedScript: 'none',
    normalizedInput: relaxedInput,
  };
}

/**
 * Produces a gentle 1st-sound syllable hint without spoiling the whole word.
 */
export function buildFirstSoundHint(word: {
  romaji: string;
  syllableBreakdown?: string;
}): { hintSyllable: string; maskedPattern: string } {
  const parts = (word.syllableBreakdown || '')
    .split('·')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const first = parts[0];
    const capitalized = first.charAt(0).toUpperCase() + first.slice(1);
    const blanks = parts.slice(1).map(() => '__').join(' · ');
    return {
      hintSyllable: `${capitalized}...`,
      maskedPattern: `${capitalized} · ${blanks} (${parts.length} beats)`,
    };
  }

  const clean = word.romaji.trim();
  const lead = clean.slice(0, Math.min(2, clean.length));
  return {
    hintSyllable: `${lead}...`,
    maskedPattern: `${lead}___`,
  };
}

// ============================================================================
// 1. STORY REMIX CATALOG — 22 LIVELY TOKYO MINI-SITUATIONS
// Every scene forces active recall of a previously learned curriculum word in a
// brand-new, natural 2-turn conversation (0 surprise vocabulary in the reply).
// ============================================================================
export const STORY_REMIX_CATALOG: StoryRemixChallenge[] = [
  // UNIT 1 SCENES (unlocked right from day 1)
  {
    id: 'sr-u1-water-stop',
    minUnitNumber: 1,
    usedUnits: [1],
    sceneTitle: 'Sunny Tokyo Café',
    settingTag: 'Café Counter',
    speakerName: 'Mika',
    speakerRole: 'Barista',
    speakerJapanese: 'こんにちは！',
    speakerRomaji: 'Konnichiwa!',
    speakerEnglish: 'Hello!',
    learnerGoalEnglish: 'Ask for water politely.',
    replyBeforeBlank: null,
    replyAfterBlank: { jp: 'を ください。', romaji: 'o kudasai.' },
    blankWordId: 'w-mizu',
    blankJapanese: 'みず',
    blankRomaji: 'Mizu',
    blankEnglish: 'Water',
    blankFromUnit: 1,
    fullReplyJapanese: 'みず を ください。',
    fullReplyRomaji: 'Mizu o kudasai.',
    fullReplyEnglish: 'Water, please.',
    reactionJapanese: 'はい、みず です！',
    reactionRomaji: 'Hai, mizu desu!',
    reactionEnglish: 'Yes, here is your water!',
    distractorWordIds: ['w-ocha', 'w-konnichiwa', 'w-kudasai'],
  },
  {
    id: 'sr-u1-tea-break',
    minUnitNumber: 1,
    usedUnits: [1],
    sceneTitle: 'Quiet Tea Room',
    settingTag: 'Tea Shop',
    speakerName: 'Kenji',
    speakerRole: 'Tea Host',
    speakerJapanese: 'こんにちは！みず？おちゃ？',
    speakerRomaji: 'Konnichiwa! Mizu? Ocha?',
    speakerEnglish: 'Hello! Water or green tea?',
    learnerGoalEnglish: 'Choose green tea politely.',
    replyBeforeBlank: null,
    replyAfterBlank: { jp: 'を ください。', romaji: 'o kudasai.' },
    blankWordId: 'w-ocha',
    blankJapanese: 'おちゃ',
    blankRomaji: 'Ocha',
    blankEnglish: 'Green tea',
    blankFromUnit: 1,
    fullReplyJapanese: 'おちゃ を ください。',
    fullReplyRomaji: 'Ocha o kudasai.',
    fullReplyEnglish: 'Green tea, please.',
    reactionJapanese: 'はい、おちゃ です！',
    reactionRomaji: 'Hai, ocha desu!',
    reactionEnglish: 'Sure, green tea coming up!',
    distractorWordIds: ['w-mizu', 'w-konnichiwa', 'w-kudasai'],
  },
  {
    id: 'sr-u1-polite-ending',
    minUnitNumber: 1,
    usedUnits: [1],
    sceneTitle: 'Shibuya Kiosk',
    settingTag: 'Drink Stand',
    speakerName: 'Yuki',
    speakerRole: 'Clerk',
    speakerJapanese: 'こんにちは！',
    speakerRomaji: 'Konnichiwa!',
    speakerEnglish: 'Hello!',
    learnerGoalEnglish: 'Finish your water order politely with "please".',
    replyBeforeBlank: { jp: 'みず を', romaji: 'Mizu o' },
    replyAfterBlank: null,
    blankWordId: 'w-kudasai',
    blankJapanese: 'ください',
    blankRomaji: 'Kudasai',
    blankEnglish: 'Please',
    blankFromUnit: 1,
    fullReplyJapanese: 'みず を ください。',
    fullReplyRomaji: 'Mizu o kudasai.',
    fullReplyEnglish: 'Water, please.',
    reactionJapanese: 'はい、どうぞ！',
    reactionRomaji: 'Hai, dōzo!',
    reactionEnglish: 'Here you go!',
    distractorWordIds: ['w-konnichiwa', 'w-ocha', 'w-mizu'],
  },

  // UNIT 2 SCENES (reuses Unit 1 + Unit 2)
  {
    id: 'sr-u2-morning-bakery',
    minUnitNumber: 2,
    usedUnits: [1, 2],
    sceneTitle: 'Morning Bakery',
    settingTag: 'Bakery',
    speakerName: 'Haru',
    speakerRole: 'Baker',
    speakerJapanese: 'こんにちは！パン？',
    speakerRomaji: 'Konnichiwa! Pan?',
    speakerEnglish: 'Hello! Bread?',
    learnerGoalEnglish: 'Say yes and finish the order with Unit 1’s "please".',
    replyBeforeBlank: { jp: 'はい、パン を', romaji: 'Hai, pan o' },
    replyAfterBlank: null,
    blankWordId: 'w-kudasai',
    blankJapanese: 'ください',
    blankRomaji: 'Kudasai',
    blankEnglish: 'Please',
    blankFromUnit: 1,
    fullReplyJapanese: 'はい、パン を ください。',
    fullReplyRomaji: 'Hai, pan o kudasai.',
    fullReplyEnglish: 'Yes, bread please.',
    reactionJapanese: 'はい、パン です！',
    reactionRomaji: 'Hai, pan desu!',
    reactionEnglish: 'Yes, here is your bread!',
    distractorWordIds: ['w-arigato', 'w-hai', 'w-kohi'],
  },
  {
    id: 'sr-u2-cafe-tea-switch',
    minUnitNumber: 2,
    usedUnits: [1, 2],
    sceneTitle: 'Rainy Afternoon Café',
    settingTag: 'Café',
    speakerName: 'Mika',
    speakerRole: 'Barista',
    speakerJapanese: 'コーヒー？おちゃ？',
    speakerRomaji: 'Kōhī? Ocha?',
    speakerEnglish: 'Coffee or green tea?',
    learnerGoalEnglish: 'Order green tea (from Unit 1) and thank the barista.',
    replyBeforeBlank: null,
    replyAfterBlank: { jp: 'を ください。ありがとう！', romaji: 'o kudasai. Arigatō!' },
    blankWordId: 'w-ocha',
    blankJapanese: 'おちゃ',
    blankRomaji: 'Ocha',
    blankEnglish: 'Green tea',
    blankFromUnit: 1,
    fullReplyJapanese: 'おちゃ を ください。ありがとう！',
    fullReplyRomaji: 'Ocha o kudasai. Arigatō!',
    fullReplyEnglish: 'Green tea, please. Thank you!',
    reactionJapanese: 'はい、おちゃ です！',
    reactionRomaji: 'Hai, ocha desu!',
    reactionEnglish: 'Coming right up, green tea!',
    distractorWordIds: ['w-kohi', 'w-mizu', 'w-pan'],
  },
  {
    id: 'sr-u2-say-thanks',
    minUnitNumber: 2,
    usedUnits: [1, 2],
    sceneTitle: 'Coffee Pickup',
    settingTag: 'Café Window',
    speakerName: 'Mika',
    speakerRole: 'Barista',
    speakerJapanese: 'はい、コーヒー です！',
    speakerRomaji: 'Hai, kōhī desu!',
    speakerEnglish: 'Here is your coffee!',
    learnerGoalEnglish: 'Thank Mika warmly.',
    replyBeforeBlank: { jp: 'はい、', romaji: 'Hai,' },
    replyAfterBlank: null,
    blankWordId: 'w-arigato',
    blankJapanese: 'ありがとう',
    blankRomaji: 'Arigatō',
    blankEnglish: 'Thank you',
    blankFromUnit: 2,
    fullReplyJapanese: 'はい、ありがとう！',
    fullReplyRomaji: 'Hai, arigatō!',
    fullReplyEnglish: 'Yes, thank you!',
    reactionJapanese: 'また ね！',
    reactionRomaji: 'Mata ne!',
    reactionEnglish: 'See you again!',
    distractorWordIds: ['w-konnichiwa', 'w-kudasai', 'w-pan'],
  },

  // UNIT 3 SCENES (reuses Unit 1 & 2 words in taste/pointing scenes)
  {
    id: 'sr-u3-pastry-compliment',
    minUnitNumber: 3,
    usedUnits: [2, 3],
    sceneTitle: 'Fresh Croissant Tasting',
    settingTag: 'Bakery Table',
    speakerName: 'Haru',
    speakerRole: 'Baker',
    speakerJapanese: 'パン は おいしい？',
    speakerRomaji: 'Pan wa oishii?',
    speakerEnglish: 'Is the bread delicious?',
    learnerGoalEnglish: 'Tell Haru that the bread (Unit 2) is delicious.',
    replyBeforeBlank: { jp: 'はい、', romaji: 'Hai,' },
    replyAfterBlank: { jp: 'は おいしい です！', romaji: 'wa oishii desu!' },
    blankWordId: 'w-pan',
    blankJapanese: 'パン',
    blankRomaji: 'Pan',
    blankEnglish: 'Bread',
    blankFromUnit: 2,
    fullReplyJapanese: 'はい、パン は おいしい です！',
    fullReplyRomaji: 'Hai, pan wa oishii desu!',
    fullReplyEnglish: 'Yes, the bread is delicious!',
    reactionJapanese: 'ありがとう！',
    reactionRomaji: 'Arigatō!',
    reactionEnglish: 'Thank you!',
    distractorWordIds: ['w-kohi', 'w-mizu', 'w-kore'],
  },
  {
    id: 'sr-u3-coffee-praise',
    minUnitNumber: 3,
    usedUnits: [2, 3],
    sceneTitle: 'Roastery Counter',
    settingTag: 'Coffee Bar',
    speakerName: 'Kenji',
    speakerRole: 'Roaster',
    speakerJapanese: 'コーヒー は どう？',
    speakerRomaji: 'Kōhī wa dō?',
    speakerEnglish: 'How is the coffee?',
    learnerGoalEnglish: 'Say the coffee (Unit 2) is delicious.',
    replyBeforeBlank: null,
    replyAfterBlank: { jp: 'は おいしい です！', romaji: 'wa oishii desu!' },
    blankWordId: 'w-kohi',
    blankJapanese: 'コーヒー',
    blankRomaji: 'Kōhī',
    blankEnglish: 'Coffee',
    blankFromUnit: 2,
    fullReplyJapanese: 'コーヒー は おいしい です！',
    fullReplyRomaji: 'Kōhī wa oishii desu!',
    fullReplyEnglish: 'The coffee is delicious!',
    reactionJapanese: 'よかった！ありがとう！',
    reactionRomaji: 'Yokatta! Arigatō!',
    reactionEnglish: 'So glad! Thank you!',
    distractorWordIds: ['w-ocha', 'w-pan', 'w-sore'],
  },
  {
    id: 'sr-u3-point-order',
    minUnitNumber: 3,
    usedUnits: [1, 3],
    sceneTitle: 'Display Case',
    settingTag: 'Pastry Counter',
    speakerName: 'Yuki',
    speakerRole: 'Clerk',
    speakerJapanese: 'これ？それ？',
    speakerRomaji: 'Kore? Sore?',
    speakerEnglish: 'This one or that one?',
    learnerGoalEnglish: 'Point close to you and say "This one, please."',
    replyBeforeBlank: null,
    replyAfterBlank: { jp: 'を ください。', romaji: 'o kudasai.' },
    blankWordId: 'w-kore',
    blankJapanese: 'これ',
    blankRomaji: 'Kore',
    blankEnglish: 'This one',
    blankFromUnit: 3,
    fullReplyJapanese: 'これ を ください。',
    fullReplyRomaji: 'Kore o kudasai.',
    fullReplyEnglish: 'This one, please.',
    reactionJapanese: 'はい、これ です！',
    reactionRomaji: 'Hai, kore desu!',
    reactionEnglish: 'Sure, this one!',
    distractorWordIds: ['w-sore', 'w-oishii', 'w-mizu'],
  },

  // UNIT 4 SCENES (Directions — recalls Unit 2/3/4)
  {
    id: 'sr-u4-station-help',
    minUnitNumber: 4,
    usedUnits: [3, 4],
    sceneTitle: 'Shinjuku Crosswalk',
    settingTag: 'City Street',
    speakerName: 'Sora',
    speakerRole: 'Local Passerby',
    speakerJapanese: 'こんにちは！',
    speakerRomaji: 'Konnichiwa!',
    speakerEnglish: 'Hello!',
    learnerGoalEnglish: 'Ask where the station is.',
    replyBeforeBlank: { jp: 'えき は', romaji: 'Eki wa' },
    replyAfterBlank: { jp: 'です か？', romaji: 'desu ka?' },
    blankWordId: 'w-doko',
    blankJapanese: 'どこ',
    blankRomaji: 'Doko',
    blankEnglish: 'Where?',
    blankFromUnit: 4,
    fullReplyJapanese: 'えき は どこ です か？',
    fullReplyRomaji: 'Eki wa doko desu ka?',
    fullReplyEnglish: 'Where is the station?',
    reactionJapanese: 'えき は ここ です！',
    reactionRomaji: 'Eki wa koko desu!',
    reactionEnglish: 'The station is right here!',
    distractorWordIds: ['w-koko', 'w-hoteru', 'w-kore'],
  },
  {
    id: 'sr-u4-hotel-thanks',
    minUnitNumber: 4,
    usedUnits: [2, 4],
    sceneTitle: 'Evening Check-In',
    settingTag: 'Hotel Street',
    speakerName: 'Sora',
    speakerRole: 'Guide',
    speakerJapanese: 'ホテル は ここ です！',
    speakerRomaji: 'Hoteru wa koko desu!',
    speakerEnglish: 'The hotel is right here!',
    learnerGoalEnglish: 'Say "Yes, thank you!" using Unit 2.',
    replyBeforeBlank: { jp: 'はい、', romaji: 'Hai,' },
    replyAfterBlank: { jp: '！', romaji: '!' },
    blankWordId: 'w-arigato',
    blankJapanese: 'ありがとう',
    blankRomaji: 'Arigatō',
    blankEnglish: 'Thank you',
    blankFromUnit: 2,
    fullReplyJapanese: 'はい、ありがとう！',
    fullReplyRomaji: 'Hai, arigatō!',
    fullReplyEnglish: 'Yes, thank you!',
    reactionJapanese: 'いいえ！',
    reactionRomaji: 'Iie!',
    reactionEnglish: 'You are welcome!',
    distractorWordIds: ['w-koko', 'w-doko', 'w-eki'],
  },

  // UNIT 5 SCENES (Shopping — recalls Unit 1–4 words)
  {
    id: 'sr-u5-price-check',
    minUnitNumber: 5,
    usedUnits: [3, 5],
    sceneTitle: 'Souvenir Stall',
    settingTag: 'Market',
    speakerName: 'Ren',
    speakerRole: 'Shopkeeper',
    speakerJapanese: 'こんにちは！',
    speakerRomaji: 'Konnichiwa!',
    speakerEnglish: 'Hello!',
    learnerGoalEnglish: 'Point at an item (Unit 3 "this one") and ask the price.',
    replyBeforeBlank: { jp: 'すみません、', romaji: 'Sumimasen,' },
    replyAfterBlank: { jp: 'は いくら です か？', romaji: 'wa ikura desu ka?' },
    blankWordId: 'w-kore',
    blankJapanese: 'これ',
    blankRomaji: 'Kore',
    blankEnglish: 'This one',
    blankFromUnit: 3,
    fullReplyJapanese: 'すみません、これ は いくら です か？',
    fullReplyRomaji: 'Sumimasen, kore wa ikura desu ka?',
    fullReplyEnglish: 'Excuse me, how much is this one?',
    reactionJapanese: 'やすい です よ！',
    reactionRomaji: 'Yasui desu yo!',
    reactionEnglish: 'It is a great price!',
    distractorWordIds: ['w-koko', 'w-sore', 'w-yasui'],
  },
  {
    id: 'sr-u5-combo-order',
    minUnitNumber: 5,
    usedUnits: [1, 2, 5],
    sceneTitle: 'Station Convenience Store',
    settingTag: 'Konbini',
    speakerName: 'Yuki',
    speakerRole: 'Cashier',
    speakerJapanese: 'パン と なに？',
    speakerRomaji: 'Pan to nani?',
    speakerEnglish: 'Bread and what else?',
    learnerGoalEnglish: 'Ask for bread and water (Unit 1) together.',
    replyBeforeBlank: { jp: 'パン と', romaji: 'Pan to' },
    replyAfterBlank: { jp: 'を ください。', romaji: 'o kudasai.' },
    blankWordId: 'w-mizu',
    blankJapanese: 'みず',
    blankRomaji: 'Mizu',
    blankEnglish: 'Water',
    blankFromUnit: 1,
    fullReplyJapanese: 'パン と みず を ください。',
    fullReplyRomaji: 'Pan to mizu o kudasai.',
    fullReplyEnglish: 'Bread and water, please.',
    reactionJapanese: 'はい、ありがとう！',
    reactionRomaji: 'Hai, arigatō!',
    reactionEnglish: 'Sure, thank you!',
    distractorWordIds: ['w-ocha', 'w-kohi', 'w-ikura'],
  },

  // UNIT 6 SCENES (Preferences — recalls earlier drinks/food)
  {
    id: 'sr-u6-tea-lover',
    minUnitNumber: 6,
    usedUnits: [1, 6],
    sceneTitle: 'Café Chat',
    settingTag: 'Café Table',
    speakerName: 'Aoi',
    speakerRole: 'New Friend',
    speakerJapanese: 'おちゃ が すき です か？',
    speakerRomaji: 'Ocha ga suki desu ka?',
    speakerEnglish: 'Do you like green tea?',
    learnerGoalEnglish: 'Say "Yes, I like green tea" recalling Unit 1.',
    replyBeforeBlank: { jp: 'はい、', romaji: 'Hai,' },
    replyAfterBlank: { jp: 'が すき です！', romaji: 'ga suki desu!' },
    blankWordId: 'w-ocha',
    blankJapanese: 'おちゃ',
    blankRomaji: 'Ocha',
    blankEnglish: 'Green tea',
    blankFromUnit: 1,
    fullReplyJapanese: 'はい、おちゃ が すき です！',
    fullReplyRomaji: 'Hai, ocha ga suki desu!',
    fullReplyEnglish: 'Yes, I like green tea!',
    reactionJapanese: 'わたし も です！',
    reactionRomaji: 'Watashi mo desu!',
    reactionEnglish: 'Me too!',
    distractorWordIds: ['w-kohi', 'w-mizu', 'w-nihon'],
  },
  {
    id: 'sr-u6-love-japan',
    minUnitNumber: 6,
    usedUnits: [3, 6],
    sceneTitle: 'Park Bench Chat',
    settingTag: 'Yoyogi Park',
    speakerName: 'Aoi',
    speakerRole: 'New Friend',
    speakerJapanese: 'にほん は どう です か？',
    speakerRomaji: 'Nihon wa dō desu ka?',
    speakerEnglish: 'How is Japan?',
    learnerGoalEnglish: 'Tell Aoi that you like Japan.',
    replyBeforeBlank: { jp: 'にほん が', romaji: 'Nihon ga' },
    replyAfterBlank: { jp: 'です！', romaji: 'desu!' },
    blankWordId: 'w-suki',
    blankJapanese: 'すき',
    blankRomaji: 'Suki',
    blankEnglish: 'Like',
    blankFromUnit: 6,
    fullReplyJapanese: 'にほん が すき です！',
    fullReplyRomaji: 'Nihon ga suki desu!',
    fullReplyEnglish: 'I like Japan!',
    reactionJapanese: 'うれしい です！',
    reactionRomaji: 'Ureshii desu!',
    reactionEnglish: 'That makes me happy!',
    distractorWordIds: ['w-ii', 'w-oishii', 'w-yasui'],
  },

  // UNIT 7 SCENES (Dining — recalls Unit 1, 2, 3, 7)
  {
    id: 'sr-u7-ramen-taste',
    minUnitNumber: 7,
    usedUnits: [3, 7],
    sceneTitle: 'Evening Ramen Counter',
    settingTag: 'Ramen Shop',
    speakerName: 'Chef Taro',
    speakerRole: 'Ramen Chef',
    speakerJapanese: 'ラーメン は どう です か？',
    speakerRomaji: 'Rāmen wa dō desu ka?',
    speakerEnglish: 'How is the ramen?',
    learnerGoalEnglish: 'Compliment the ramen using Unit 3’s "delicious".',
    replyBeforeBlank: { jp: 'ラーメン は', romaji: 'Rāmen wa' },
    replyAfterBlank: { jp: 'です！', romaji: 'desu!' },
    blankWordId: 'w-oishii',
    blankJapanese: 'おいしい',
    blankRomaji: 'Oishii',
    blankEnglish: 'Delicious',
    blankFromUnit: 3,
    fullReplyJapanese: 'ラーメン は おいしい です！',
    fullReplyRomaji: 'Rāmen wa oishii desu!',
    fullReplyEnglish: 'The ramen is delicious!',
    reactionJapanese: 'ありがとう！',
    reactionRomaji: 'Arigatō!',
    reactionEnglish: 'Thank you!',
    distractorWordIds: ['w-yasui', 'w-suki', 'w-sushi'],
  },
  {
    id: 'sr-u7-drink-choice',
    minUnitNumber: 7,
    usedUnits: [2, 7],
    sceneTitle: 'Lunch Café',
    settingTag: 'Café',
    speakerName: 'Mika',
    speakerRole: 'Server',
    speakerJapanese: 'なに を のみます か？',
    speakerRomaji: 'Nani o nomimasu ka?',
    speakerEnglish: 'What will you drink?',
    learnerGoalEnglish: 'Say you will drink coffee (Unit 2).',
    replyBeforeBlank: null,
    replyAfterBlank: { jp: 'を のみます。', romaji: 'o nomimasu.' },
    blankWordId: 'w-kohi',
    blankJapanese: 'コーヒー',
    blankRomaji: 'Kōhī',
    blankEnglish: 'Coffee',
    blankFromUnit: 2,
    fullReplyJapanese: 'コーヒー を のみます。',
    fullReplyRomaji: 'Kōhī o nomimasu.',
    fullReplyEnglish: 'I drink coffee.',
    reactionJapanese: 'はい、コーヒー です！',
    reactionRomaji: 'Hai, kōhī desu!',
    reactionEnglish: 'Sure, coffee coming up!',
    distractorWordIds: ['w-ramen', 'w-sushi', 'w-pan'],
  },

  // UNIT 8 SCENES (Time & Plans — recalls Unit 7 & 8)
  {
    id: 'sr-u8-tonight-sushi',
    minUnitNumber: 8,
    usedUnits: [7, 8],
    sceneTitle: 'Dinner Plans',
    settingTag: 'Text Message',
    speakerName: 'Aoi',
    speakerRole: 'Friend',
    speakerJapanese: 'きょう、なに を たべます か？',
    speakerRomaji: 'Kyō, nani o tabemasu ka?',
    speakerEnglish: 'What will you eat today?',
    learnerGoalEnglish: 'Tell Aoi you are eating sushi (Unit 7) today.',
    replyBeforeBlank: { jp: 'きょう、', romaji: 'Kyō,' },
    replyAfterBlank: { jp: 'を たべます！', romaji: 'o tabemasu!' },
    blankWordId: 'w-sushi',
    blankJapanese: 'すし',
    blankRomaji: 'Sushi',
    blankEnglish: 'Sushi',
    blankFromUnit: 7,
    fullReplyJapanese: 'きょう、すし を たべます！',
    fullReplyRomaji: 'Kyō, sushi o tabemasu!',
    fullReplyEnglish: 'Today I will eat sushi!',
    reactionJapanese: 'いい です ね！',
    reactionRomaji: 'Ii desu ne!',
    reactionEnglish: 'Sounds great!',
    distractorWordIds: ['w-ramen', 'w-pan', 'w-ima'],
  },
  {
    id: 'sr-u8-tomorrow-plan',
    minUnitNumber: 8,
    usedUnits: [6, 8],
    sceneTitle: 'Scheduling Coffee',
    settingTag: 'Lobby',
    speakerName: 'Kenji',
    speakerRole: 'Friend',
    speakerJapanese: 'あした は どう です か？',
    speakerRomaji: 'Ashita wa dō desu ka?',
    speakerEnglish: 'How about tomorrow?',
    learnerGoalEnglish: 'Say "Tomorrow is good" using Unit 6’s "good".',
    replyBeforeBlank: { jp: 'あした は', romaji: 'Ashita wa' },
    replyAfterBlank: { jp: 'です！', romaji: 'desu!' },
    blankWordId: 'w-ii',
    blankJapanese: 'いい',
    blankRomaji: 'Ii',
    blankEnglish: 'Good / Great',
    blankFromUnit: 6,
    fullReplyJapanese: 'あした は いい です！',
    fullReplyRomaji: 'Ashita wa ii desu!',
    fullReplyEnglish: 'Tomorrow is good!',
    reactionJapanese: 'じゃ、あした！',
    reactionRomaji: 'Ja, ashita!',
    reactionEnglish: 'See you tomorrow then!',
    distractorWordIds: ['w-ima', 'w-kyo', 'w-yasui'],
  },

  // UNIT 9 SCENES (Going Places — recalls Unit 4, 8, 9)
  {
    id: 'sr-u9-station-trip',
    minUnitNumber: 9,
    usedUnits: [4, 9],
    sceneTitle: 'Morning Departure',
    settingTag: 'Hotel Lobby',
    speakerName: 'Concierge',
    speakerRole: 'Hotel Staff',
    speakerJapanese: 'どこ へ いきます か？',
    speakerRomaji: 'Doko e ikimasu ka?',
    speakerEnglish: 'Where are you heading?',
    learnerGoalEnglish: 'Say you are going to the station (Unit 4).',
    replyBeforeBlank: null,
    replyAfterBlank: { jp: 'へ いきます。', romaji: 'e ikimasu.' },
    blankWordId: 'w-eki',
    blankJapanese: 'えき',
    blankRomaji: 'Eki',
    blankEnglish: 'Station',
    blankFromUnit: 4,
    fullReplyJapanese: 'えき へ いきます。',
    fullReplyRomaji: 'Eki e ikimasu.',
    fullReplyEnglish: 'I am going to the station.',
    reactionJapanese: 'でんしゃ は すぐ です よ！',
    reactionRomaji: 'Densha wa sugu desu yo!',
    reactionEnglish: 'The train is right nearby!',
    distractorWordIds: ['w-kuko', 'w-hoteru', 'w-densha'],
  },
  {
    id: 'sr-u9-airport-day',
    minUnitNumber: 9,
    usedUnits: [8, 9],
    sceneTitle: 'Flight Check',
    settingTag: 'Station Gate',
    speakerName: 'Aoi',
    speakerRole: 'Friend',
    speakerJapanese: 'くうこう へ いきます か？',
    speakerRomaji: 'Kūkō e ikimasu ka?',
    speakerEnglish: 'Are you going to the airport?',
    learnerGoalEnglish: 'Say you are going tomorrow (Unit 8).',
    replyBeforeBlank: { jp: 'はい、', romaji: 'Hai,' },
    replyAfterBlank: { jp: 'いきます。', romaji: 'ikimasu.' },
    blankWordId: 'w-ashita',
    blankJapanese: 'あした',
    blankRomaji: 'Ashita',
    blankEnglish: 'Tomorrow',
    blankFromUnit: 8,
    fullReplyJapanese: 'はい、あした いきます。',
    fullReplyRomaji: 'Hai, ashita ikimasu.',
    fullReplyEnglish: 'Yes, I am going tomorrow.',
    reactionJapanese: 'き を つけて！',
    reactionRomaji: 'Ki o tsukete!',
    reactionEnglish: 'Have a safe trip!',
    distractorWordIds: ['w-kyo', 'w-ima', 'w-densha'],
  },

  // UNIT 10 SCENES (Daily Life & Friends — recalls Unit 6, 7, 10)
  {
    id: 'sr-u10-fun-japan',
    minUnitNumber: 10,
    usedUnits: [6, 10],
    sceneTitle: 'Farewell Dinner',
    settingTag: 'Izakaya',
    speakerName: 'Aoi',
    speakerRole: 'Friend',
    speakerJapanese: 'にほん は どう です か？',
    speakerRomaji: 'Nihon wa dō desu ka?',
    speakerEnglish: 'How has Japan been?',
    learnerGoalEnglish: 'Say "Japan is fun!" recalling Unit 6’s "Japan".',
    replyBeforeBlank: null,
    replyAfterBlank: { jp: 'は たのしい です！', romaji: 'wa tanoshii desu!' },
    blankWordId: 'w-nihon',
    blankJapanese: 'にほん',
    blankRomaji: 'Nihon',
    blankEnglish: 'Japan',
    blankFromUnit: 6,
    fullReplyJapanese: 'にほん は たのしい です！',
    fullReplyRomaji: 'Nihon wa tanoshii desu!',
    fullReplyEnglish: 'Japan is fun!',
    reactionJapanese: 'よかった！ありがとう！',
    reactionRomaji: 'Yokatta! Arigatō!',
    reactionEnglish: 'I am so glad! Thank you!',
    distractorWordIds: ['w-tomodachi', 'w-eki', 'w-hoteru'],
  },
];

// ============================================================================
// 2. WORD FORGE CATALOG — 26 SHORT (3–5 BLOCK) ZERO-NEW-WORD RECOMBINATIONS
// Strictly built from core curriculum words across Units 1–10.
// Every challenge has 3 to 5 correct blocks — never overwhelming!
// ============================================================================
export const WORD_FORGE_CATALOG: WordForgeChallenge[] = [
  // UNIT 1 (0 new words)
  {
    id: 'wf-u1-1',
    unitNumber: 1,
    minUnitNumber: 1,
    usedUnits: [1],
    recombinationLabel: 'Unit 1 Core · 0 new words',
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'Water, please.',
    targetJapanese: 'みず を ください',
    targetRomaji: 'Mizu o kudasai',
    grammarFormula: '[Item] + を (o) + ください (please)',
    grammarExplanation: 'を (o) links what you want (みず) directly to ください (please).',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'wf1-1', jp: 'みず', romaji: 'mizu', en: 'water', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf1-2', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf1-3', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf1-d1', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf1-1', 'wf1-2', 'wf1-3'],
    englishTiles: [
      { id: 'wfe1-1', text: 'Water,' },
      { id: 'wfe1-2', text: 'please.' },
      { id: 'wfe1-d1', text: 'Green tea,' },
    ],
    correctEnglishTileIds: ['wfe1-1', 'wfe1-2'],
    realLifeReply: {
      speaker: 'Barista',
      japanese: 'はい、みず です！',
      romaji: 'Hai, mizu desu!',
      english: 'Yes, here is your water!',
    },
  },
  {
    id: 'wf-u1-2',
    unitNumber: 1,
    minUnitNumber: 1,
    usedUnits: [1],
    recombinationLabel: 'Unit 1 Core · 0 new words',
    stepOrder: 2,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'Green tea, please.',
    targetJapanese: 'おちゃ を ください',
    targetRomaji: 'Ocha o kudasai',
    grammarFormula: '[Item] + を (o) + ください (please)',
    grammarExplanation: 'Swap みず for おちゃ in the exact same calm pattern.',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'wf1b-1', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf1b-2', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf1b-3', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf1b-d1', jp: 'こんにちは', romaji: 'konnichiwa', en: 'hello', role: 'greeting', roleLabel: 'Greeting', fromUnit: 1 },
    ],
    correctBlockIds: ['wf1b-1', 'wf1b-2', 'wf1b-3'],
    englishTiles: [
      { id: 'wfe1b-1', text: 'Green tea,' },
      { id: 'wfe1b-2', text: 'please.' },
      { id: 'wfe1b-d1', text: 'Hello!' },
    ],
    correctEnglishTileIds: ['wfe1b-1', 'wfe1b-2'],
    realLifeReply: {
      speaker: 'Tea Host',
      japanese: 'はい、おちゃ です！',
      romaji: 'Hai, ocha desu!',
      english: 'Yes, green tea right away!',
    },
  },
  {
    id: 'wf-u1-3',
    unitNumber: 1,
    minUnitNumber: 1,
    usedUnits: [1],
    recombinationLabel: 'Unit 1 Core · 0 new words',
    stepOrder: 3,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Hello, water please.',
    targetJapanese: 'こんにちは みず を ください',
    targetRomaji: 'Konnichiwa, mizu o kudasai',
    grammarFormula: 'こんにちは + [Item] + を + ください',
    grammarExplanation: 'Open warmly with こんにちは, then request with を ください.',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'wf1c-1', jp: 'こんにちは', romaji: 'konnichiwa', en: 'hello', role: 'greeting', roleLabel: 'Greeting', fromUnit: 1 },
      { id: 'wf1c-2', jp: 'みず', romaji: 'mizu', en: 'water', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf1c-3', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf1c-4', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf1c-d1', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf1c-1', 'wf1c-2', 'wf1c-3', 'wf1c-4'],
    englishTiles: [
      { id: 'wfe1c-1', text: 'Hello,' },
      { id: 'wfe1c-2', text: 'water' },
      { id: 'wfe1c-3', text: 'please.' },
      { id: 'wfe1c-d1', text: 'tea' },
    ],
    correctEnglishTileIds: ['wfe1c-1', 'wfe1c-2', 'wfe1c-3'],
    realLifeReply: {
      speaker: 'Server',
      japanese: 'こんにちは！はい、みず です！',
      romaji: 'Konnichiwa! Hai, mizu desu!',
      english: 'Hello! Here is your water!',
    },
  },

  // UNIT 2 (Recombining Unit 1 + Unit 2)
  {
    id: 'wf-u2-1',
    unitNumber: 2,
    minUnitNumber: 2,
    usedUnits: [1, 2],
    recombinationLabel: 'Unit 1 + Unit 2 · 0 new words',
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'Coffee, please.',
    targetJapanese: 'コーヒー を ください',
    targetRomaji: 'Kōhī o kudasai',
    grammarFormula: 'コーヒー (Unit 2) + を + ください (Unit 1)',
    grammarExplanation: 'Drop Unit 2’s coffee straight into Unit 1’s polite request frame.',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'wf2a-1', jp: 'コーヒー', romaji: 'kōhī', en: 'coffee', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf2a-2', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf2a-3', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf2a-d1', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf2a-1', 'wf2a-2', 'wf2a-3'],
    englishTiles: [
      { id: 'wfe2a-1', text: 'Coffee,' },
      { id: 'wfe2a-2', text: 'please.' },
      { id: 'wfe2a-d1', text: 'Bread,' },
    ],
    correctEnglishTileIds: ['wfe2a-1', 'wfe2a-2'],
    realLifeReply: {
      speaker: 'Barista',
      japanese: 'はい、コーヒー です！',
      romaji: 'Hai, kōhī desu!',
      english: 'Yes, one coffee!',
    },
  },
  {
    id: 'wf-u2-2',
    unitNumber: 2,
    minUnitNumber: 2,
    usedUnits: [1, 2],
    recombinationLabel: 'Unit 1 + Unit 2 · 0 new words',
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Yes, green tea please.',
    targetJapanese: 'はい おちゃ を ください',
    targetRomaji: 'Hai, ocha o kudasai',
    grammarFormula: 'はい (Unit 2) + おちゃ (Unit 1) + を + ください (Unit 1)',
    grammarExplanation: 'Confirm with はい and bring back Unit 1’s green tea.',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'wf2b-1', jp: 'はい', romaji: 'hai', en: 'yes', role: 'greeting', roleLabel: 'Greeting', fromUnit: 1 },
      { id: 'wf2b-2', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf2b-3', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf2b-4', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf2b-d1', jp: 'みず', romaji: 'mizu', en: 'water', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf2b-1', 'wf2b-2', 'wf2b-3', 'wf2b-4'],
    englishTiles: [
      { id: 'wfe2b-1', text: 'Yes,' },
      { id: 'wfe2b-2', text: 'green tea' },
      { id: 'wfe2b-3', text: 'please.' },
      { id: 'wfe2b-d1', text: 'coffee' },
    ],
    correctEnglishTileIds: ['wfe2b-1', 'wfe2b-2', 'wfe2b-3'],
    realLifeReply: {
      speaker: 'Host',
      japanese: 'はい、おちゃ です！',
      romaji: 'Hai, ocha desu!',
      english: 'Yes, green tea for you!',
    },
  },
  {
    id: 'wf-u2-3',
    unitNumber: 2,
    minUnitNumber: 2,
    usedUnits: [1, 2],
    recombinationLabel: 'Unit 1 + Unit 2 · 0 new words',
    stepOrder: 3,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Yes, bread please.',
    targetJapanese: 'はい パン を ください',
    targetRomaji: 'Hai, pan o kudasai',
    grammarFormula: 'はい + パン + を + ください',
    grammarExplanation: 'Short, natural bakery order linking Unit 2 + Unit 1.',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'wf2c-1', jp: 'はい', romaji: 'hai', en: 'yes', role: 'greeting', roleLabel: 'Greeting', fromUnit: 1 },
      { id: 'wf2c-2', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf2c-3', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf2c-4', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf2c-d1', jp: 'ありがとう', romaji: 'arigatō', en: 'thank you', role: 'greeting', roleLabel: 'Greeting', fromUnit: 1 },
    ],
    correctBlockIds: ['wf2c-1', 'wf2c-2', 'wf2c-3', 'wf2c-4'],
    englishTiles: [
      { id: 'wfe2c-1', text: 'Yes,' },
      { id: 'wfe2c-2', text: 'bread' },
      { id: 'wfe2c-3', text: 'please.' },
      { id: 'wfe2c-d1', text: 'thank you.' },
    ],
    correctEnglishTileIds: ['wfe2c-1', 'wfe2c-2', 'wfe2c-3'],
    realLifeReply: {
      speaker: 'Baker',
      japanese: 'はい、パン です！',
      romaji: 'Hai, pan desu!',
      english: 'Here is your fresh bread!',
    },
  },

  // UNIT 3 (Recombining Unit 1, 2 + Unit 3)
  {
    id: 'wf-u3-1',
    unitNumber: 3,
    minUnitNumber: 3,
    usedUnits: [1, 3],
    recombinationLabel: 'Unit 1 + Unit 3 · 0 new words',
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'Green tea is delicious.',
    targetJapanese: 'おちゃ は おいしい です',
    targetRomaji: 'Ocha wa oishii desu',
    grammarFormula: 'おちゃ (Unit 1) + は (wa) + おいしい + です',
    grammarExplanation: 'は (pronounced "wa") sets the topic: green tea is delicious.',
    grammarContextId: 'gc-wa-desu',
    blocks: [
      { id: 'wf3a-1', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
      { id: 'wf3a-2', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf3a-3', jp: 'おいしい', romaji: 'oishii', en: 'delicious', role: 'adjective', roleLabel: 'Description', fromUnit: 1 },
      { id: 'wf3a-4', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite is', fromUnit: 1 },
      { id: 'wf3a-d1', jp: 'みず', romaji: 'mizu', en: 'water', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
    ],
    correctBlockIds: ['wf3a-1', 'wf3a-2', 'wf3a-3', 'wf3a-4'],
    englishTiles: [
      { id: 'wfe3a-1', text: 'Green tea' },
      { id: 'wfe3a-2', text: 'is' },
      { id: 'wfe3a-3', text: 'delicious.' },
      { id: 'wfe3a-d1', text: 'Coffee' },
    ],
    correctEnglishTileIds: ['wfe3a-1', 'wfe3a-2', 'wfe3a-3'],
    realLifeReply: {
      speaker: 'Tea Host',
      japanese: 'ありがとう！',
      romaji: 'Arigatō!',
      english: 'Thank you!',
    },
  },
  {
    id: 'wf-u3-2',
    unitNumber: 3,
    minUnitNumber: 3,
    usedUnits: [2, 3],
    recombinationLabel: 'Unit 2 + Unit 3 · 0 new words',
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Coffee is delicious.',
    targetJapanese: 'コーヒー は おいしい です',
    targetRomaji: 'Kōhī wa oishii desu',
    grammarFormula: 'コーヒー (Unit 2) + は (wa) + おいしい + です',
    grammarExplanation: 'Reuse the Unit 3 topic pattern with Unit 2’s coffee.',
    grammarContextId: 'gc-wa-desu',
    blocks: [
      { id: 'wf3b-1', jp: 'コーヒー', romaji: 'kōhī', en: 'coffee', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
      { id: 'wf3b-2', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf3b-3', jp: 'おいしい', romaji: 'oishii', en: 'delicious', role: 'adjective', roleLabel: 'Description', fromUnit: 1 },
      { id: 'wf3b-4', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite is', fromUnit: 1 },
      { id: 'wf3b-d1', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
    ],
    correctBlockIds: ['wf3b-1', 'wf3b-2', 'wf3b-3', 'wf3b-4'],
    englishTiles: [
      { id: 'wfe3b-1', text: 'Coffee' },
      { id: 'wfe3b-2', text: 'is' },
      { id: 'wfe3b-3', text: 'delicious.' },
      { id: 'wfe3b-d1', text: 'Bread' },
    ],
    correctEnglishTileIds: ['wfe3b-1', 'wfe3b-2', 'wfe3b-3'],
    realLifeReply: {
      speaker: 'Barista',
      japanese: 'ありがとう！',
      romaji: 'Arigatō!',
      english: 'Thank you so much!',
    },
  },
  {
    id: 'wf-u3-3',
    unitNumber: 3,
    minUnitNumber: 3,
    usedUnits: [1, 3],
    recombinationLabel: 'Unit 1 + Unit 3 · 0 new words',
    stepOrder: 3,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'That one, please.',
    targetJapanese: 'それ を ください',
    targetRomaji: 'Sore o kudasai',
    grammarFormula: 'それ (Unit 3) + を + ください (Unit 1)',
    grammarExplanation: 'Point at something near the clerk with それ (that one).',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'wf3c-1', jp: 'それ', romaji: 'sore', en: 'that one', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf3c-2', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf3c-3', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf3c-d1', jp: 'これ', romaji: 'kore', en: 'this one', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf3c-1', 'wf3c-2', 'wf3c-3'],
    englishTiles: [
      { id: 'wfe3c-1', text: 'That one,' },
      { id: 'wfe3c-2', text: 'please.' },
      { id: 'wfe3c-d1', text: 'This one,' },
    ],
    correctEnglishTileIds: ['wfe3c-1', 'wfe3c-2'],
    realLifeReply: {
      speaker: 'Clerk',
      japanese: 'はい、それ です！',
      romaji: 'Hai, sore desu!',
      english: 'Sure, that one!',
    },
  },

  // UNIT 4 (Recombining Unit 3 + Unit 4)
  {
    id: 'wf-u4-1',
    unitNumber: 4,
    minUnitNumber: 4,
    usedUnits: [3, 4],
    recombinationLabel: 'Unit 3 + Unit 4 · 0 new words',
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'The hotel is here.',
    targetJapanese: 'ホテル は ここ です',
    targetRomaji: 'Hoteru wa koko desu',
    grammarFormula: 'ホテル + は + ここ + です (Unit 3)',
    grammarExplanation: 'Reuse は...です from Unit 3 to point out where the hotel is.',
    grammarContextId: 'gc-wa-desu',
    blocks: [
      { id: 'wf4a-1', jp: 'ホテル', romaji: 'hoteru', en: 'hotel', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
      { id: 'wf4a-2', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf4a-3', jp: 'ここ', romaji: 'koko', en: 'here', role: 'noun', roleLabel: 'Place', fromUnit: 1 },
      { id: 'wf4a-4', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite is', fromUnit: 1 },
      { id: 'wf4a-d1', jp: 'どこ', romaji: 'doko', en: 'where', role: 'noun', roleLabel: 'Place', fromUnit: 1 },
    ],
    correctBlockIds: ['wf4a-1', 'wf4a-2', 'wf4a-3', 'wf4a-4'],
    englishTiles: [
      { id: 'wfe4a-1', text: 'The hotel' },
      { id: 'wfe4a-2', text: 'is' },
      { id: 'wfe4a-3', text: 'here.' },
      { id: 'wfe4a-d1', text: 'station' },
    ],
    correctEnglishTileIds: ['wfe4a-1', 'wfe4a-2', 'wfe4a-3'],
    realLifeReply: {
      speaker: 'Traveler',
      japanese: 'ありがとう！',
      romaji: 'Arigatō!',
      english: 'Thank you!',
    },
  },
  {
    id: 'wf-u4-2',
    unitNumber: 4,
    minUnitNumber: 4,
    usedUnits: [3, 4],
    recombinationLabel: 'Unit 3 + Unit 4 · 0 new words',
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Where is the station?',
    targetJapanese: 'えき は どこ です か',
    targetRomaji: 'Eki wa doko desu ka',
    grammarFormula: 'えき + は + どこ + です + か (?)',
    grammarExplanation: 'Add か at the end of です to turn any statement into a polite question.',
    grammarContextId: 'gc-desu-ka',
    blocks: [
      { id: 'wf4b-1', jp: 'えき', romaji: 'eki', en: 'station', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
      { id: 'wf4b-2', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf4b-3', jp: 'どこ', romaji: 'doko', en: 'where', role: 'noun', roleLabel: 'Place', fromUnit: 1 },
      { id: 'wf4b-4', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite is', fromUnit: 1 },
      { id: 'wf4b-5', jp: 'か', romaji: 'ka', en: '?', role: 'question', roleLabel: 'Question ?', fromUnit: 1 },
      { id: 'wf4b-d1', jp: 'ここ', romaji: 'koko', en: 'here', role: 'noun', roleLabel: 'Place', fromUnit: 1 },
    ],
    correctBlockIds: ['wf4b-1', 'wf4b-2', 'wf4b-3', 'wf4b-4', 'wf4b-5'],
    englishTiles: [
      { id: 'wfe4b-1', text: 'Where' },
      { id: 'wfe4b-2', text: 'is' },
      { id: 'wfe4b-3', text: 'the station?' },
      { id: 'wfe4b-d1', text: 'here' },
    ],
    correctEnglishTileIds: ['wfe4b-1', 'wfe4b-2', 'wfe4b-3'],
    realLifeReply: {
      speaker: 'Guide',
      japanese: 'えき は ここ です！',
      romaji: 'Eki wa koko desu!',
      english: 'The station is right here!',
    },
  },

  // UNIT 5 (Recombining Unit 1, 2, 3 + Unit 5)
  {
    id: 'wf-u5-1',
    unitNumber: 5,
    minUnitNumber: 5,
    usedUnits: [1, 2, 5],
    recombinationLabel: 'Unit 1 + 2 + 5 · 0 new words',
    stepOrder: 1,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Coffee and bread, please.',
    targetJapanese: 'コーヒー と パン を ください',
    targetRomaji: 'Kōhī to pan o kudasai',
    grammarFormula: 'コーヒー + と (and) + パン + を + ください',
    grammarExplanation: 'Use と (and) to pair two Unit 2 favorites with Unit 1’s ください.',
    grammarContextId: 'gc-to-and',
    blocks: [
      { id: 'wf5a-1', jp: 'コーヒー', romaji: 'kōhī', en: 'coffee', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf5a-2', jp: 'と', romaji: 'to', en: 'and', role: 'connector', roleLabel: 'Connector', fromUnit: 1 },
      { id: 'wf5a-3', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf5a-4', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf5a-5', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf5a-d1', jp: 'みず', romaji: 'mizu', en: 'water', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf5a-1', 'wf5a-2', 'wf5a-3', 'wf5a-4', 'wf5a-5'],
    englishTiles: [
      { id: 'wfe5a-1', text: 'Coffee' },
      { id: 'wfe5a-2', text: 'and' },
      { id: 'wfe5a-3', text: 'bread,' },
      { id: 'wfe5a-4', text: 'please.' },
      { id: 'wfe5a-d1', text: 'water' },
    ],
    correctEnglishTileIds: ['wfe5a-1', 'wfe5a-2', 'wfe5a-3', 'wfe5a-4'],
    realLifeReply: {
      speaker: 'Barista',
      japanese: 'はい、コーヒー と パン です！',
      romaji: 'Hai, kōhī to pan desu!',
      english: 'Yes, coffee and bread coming up!',
    },
  },
  {
    id: 'wf-u5-2',
    unitNumber: 5,
    minUnitNumber: 5,
    usedUnits: [1, 5],
    recombinationLabel: 'Unit 1 + Unit 5 · 0 new words',
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Water and green tea, please.',
    targetJapanese: 'みず と おちゃ を ください',
    targetRomaji: 'Mizu to ocha o kudasai',
    grammarFormula: 'みず (Unit 1) + と (Unit 5) + おちゃ + を + ください',
    grammarExplanation: 'Combine both Unit 1 drinks cleanly using と (and).',
    grammarContextId: 'gc-to-and',
    blocks: [
      { id: 'wf5b-1', jp: 'みず', romaji: 'mizu', en: 'water', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf5b-2', jp: 'と', romaji: 'to', en: 'and', role: 'connector', roleLabel: 'Connector', fromUnit: 1 },
      { id: 'wf5b-3', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf5b-4', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf5b-5', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf5b-d1', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf5b-1', 'wf5b-2', 'wf5b-3', 'wf5b-4', 'wf5b-5'],
    englishTiles: [
      { id: 'wfe5b-1', text: 'Water' },
      { id: 'wfe5b-2', text: 'and' },
      { id: 'wfe5b-3', text: 'green tea,' },
      { id: 'wfe5b-4', text: 'please.' },
      { id: 'wfe5b-d1', text: 'coffee' },
    ],
    correctEnglishTileIds: ['wfe5b-1', 'wfe5b-2', 'wfe5b-3', 'wfe5b-4'],
    realLifeReply: {
      speaker: 'Server',
      japanese: 'はい、どうぞ！',
      romaji: 'Hai, dōzo!',
      english: 'Here you go!',
    },
  },
  {
    id: 'wf-u5-3',
    unitNumber: 5,
    minUnitNumber: 5,
    usedUnits: [3, 5],
    recombinationLabel: 'Unit 3 + Unit 5 · 0 new words',
    stepOrder: 3,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'That one is cheap.',
    targetJapanese: 'それ は やすい です',
    targetRomaji: 'Sore wa yasui desu',
    grammarFormula: 'それ (Unit 3) + は + やすい (Unit 5) + です',
    grammarExplanation: 'Short 4-chunk description using Unit 3’s それ and Unit 5’s やすい.',
    grammarContextId: 'gc-wa-desu',
    blocks: [
      { id: 'wf5c-1', jp: 'それ', romaji: 'sore', en: 'that one', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
      { id: 'wf5c-2', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf5c-3', jp: 'やすい', romaji: 'yasui', en: 'cheap', role: 'adjective', roleLabel: 'Description', fromUnit: 1 },
      { id: 'wf5c-4', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite is', fromUnit: 1 },
      { id: 'wf5c-d1', jp: 'いくら', romaji: 'ikura', en: 'how much', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf5c-1', 'wf5c-2', 'wf5c-3', 'wf5c-4'],
    englishTiles: [
      { id: 'wfe5c-1', text: 'That one' },
      { id: 'wfe5c-2', text: 'is' },
      { id: 'wfe5c-3', text: 'cheap.' },
      { id: 'wfe5c-d1', text: 'delicious.' },
    ],
    correctEnglishTileIds: ['wfe5c-1', 'wfe5c-2', 'wfe5c-3'],
    realLifeReply: {
      speaker: 'Shopkeeper',
      japanese: 'はい、やすい です よ！',
      romaji: 'Hai, yasui desu yo!',
      english: 'Yes, it is a great deal!',
    },
  },

  // UNIT 6 (Recombining Unit 1, 2, 3 + Unit 6)
  {
    id: 'wf-u6-1',
    unitNumber: 6,
    minUnitNumber: 6,
    usedUnits: [2, 6],
    recombinationLabel: 'Unit 2 + Unit 6 · 0 new words',
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'I like coffee.',
    targetJapanese: 'コーヒー が すき です',
    targetRomaji: 'Kōhī ga suki desu',
    grammarFormula: 'コーヒー (Unit 2) + が (ga) + すき + です',
    grammarExplanation: 'In natural Japanese, you can skip わたしは and say [Item] が すき です.',
    grammarContextId: 'gc-ga-suki',
    blocks: [
      { id: 'wf6a-1', jp: 'コーヒー', romaji: 'kōhī', en: 'coffee', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf6a-2', jp: 'が', romaji: 'ga', en: 'subject marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf6a-3', jp: 'すき', romaji: 'suki', en: 'like', role: 'adjective', roleLabel: 'Description', fromUnit: 1 },
      { id: 'wf6a-4', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite is', fromUnit: 1 },
      { id: 'wf6a-d1', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf6a-1', 'wf6a-2', 'wf6a-3', 'wf6a-4'],
    englishTiles: [
      { id: 'wfe6a-1', text: 'I' },
      { id: 'wfe6a-2', text: 'like' },
      { id: 'wfe6a-3', text: 'coffee.' },
      { id: 'wfe6a-d1', text: 'bread.' },
    ],
    correctEnglishTileIds: ['wfe6a-1', 'wfe6a-2', 'wfe6a-3'],
    realLifeReply: {
      speaker: 'Aoi',
      japanese: 'わたし も コーヒー が すき です！',
      romaji: 'Watashi mo kōhī ga suki desu!',
      english: 'I like coffee too!',
    },
  },
  {
    id: 'wf-u6-2',
    unitNumber: 6,
    minUnitNumber: 6,
    usedUnits: [2, 6],
    recombinationLabel: 'Unit 2 + Unit 6 · 0 new words',
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'I like bread.',
    targetJapanese: 'パン が すき です',
    targetRomaji: 'Pan ga suki desu',
    grammarFormula: 'パン (Unit 2) + が + すき + です',
    grammarExplanation: 'Just 4 crisp chunks — plug in any food or drink before が すき です.',
    grammarContextId: 'gc-ga-suki',
    blocks: [
      { id: 'wf6b-1', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf6b-2', jp: 'が', romaji: 'ga', en: 'subject marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf6b-3', jp: 'すき', romaji: 'suki', en: 'like', role: 'adjective', roleLabel: 'Description', fromUnit: 1 },
      { id: 'wf6b-4', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite is', fromUnit: 1 },
      { id: 'wf6b-d1', jp: 'いい', romaji: 'ii', en: 'good', role: 'adjective', roleLabel: 'Description', fromUnit: 1 },
    ],
    correctBlockIds: ['wf6b-1', 'wf6b-2', 'wf6b-3', 'wf6b-4'],
    englishTiles: [
      { id: 'wfe6b-1', text: 'I' },
      { id: 'wfe6b-2', text: 'like' },
      { id: 'wfe6b-3', text: 'bread.' },
      { id: 'wfe6b-d1', text: 'water.' },
    ],
    correctEnglishTileIds: ['wfe6b-1', 'wfe6b-2', 'wfe6b-3'],
    realLifeReply: {
      speaker: 'Haru',
      japanese: 'パン は おいしい です ね！',
      romaji: 'Pan wa oishii desu ne!',
      english: 'Bread is delicious, right!',
    },
  },
  {
    id: 'wf-u6-3',
    unitNumber: 6,
    minUnitNumber: 6,
    usedUnits: [4, 6],
    recombinationLabel: 'Unit 4 + Unit 6 · 0 new words',
    stepOrder: 3,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'The hotel is good.',
    targetJapanese: 'ホテル は いい です',
    targetRomaji: 'Hoteru wa ii desu',
    grammarFormula: 'ホテル (Unit 4) + は + いい (Unit 6) + です',
    grammarExplanation: 'Revisit Unit 4’s ホテル with Unit 6’s いい (good).',
    grammarContextId: 'gc-wa-desu',
    blocks: [
      { id: 'wf6c-1', jp: 'ホテル', romaji: 'hoteru', en: 'hotel', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
      { id: 'wf6c-2', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf6c-3', jp: 'いい', romaji: 'ii', en: 'good', role: 'adjective', roleLabel: 'Description', fromUnit: 1 },
      { id: 'wf6c-4', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite is', fromUnit: 1 },
      { id: 'wf6c-d1', jp: 'えき', romaji: 'eki', en: 'station', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
    ],
    correctBlockIds: ['wf6c-1', 'wf6c-2', 'wf6c-3', 'wf6c-4'],
    englishTiles: [
      { id: 'wfe6c-1', text: 'The hotel' },
      { id: 'wfe6c-2', text: 'is' },
      { id: 'wfe6c-3', text: 'good.' },
      { id: 'wfe6c-d1', text: 'station' },
    ],
    correctEnglishTileIds: ['wfe6c-1', 'wfe6c-2', 'wfe6c-3'],
    realLifeReply: {
      speaker: 'Aoi',
      japanese: 'よかった です！',
      romaji: 'Yokatta desu!',
      english: 'That is great!',
    },
  },

  // UNIT 7 (Recombining Unit 1, 2, 3, 6 + Unit 7)
  {
    id: 'wf-u7-1',
    unitNumber: 7,
    minUnitNumber: 7,
    usedUnits: [1, 7],
    recombinationLabel: 'Unit 1 + Unit 7 · 0 new words',
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'I drink green tea.',
    targetJapanese: 'おちゃ を のみます',
    targetRomaji: 'Ocha o nomimasu',
    grammarFormula: 'おちゃ (Unit 1) + を + のみます (Unit 7)',
    grammarExplanation: 'Just 3 chunks: [Drink] + を + のみます (drink).',
    grammarContextId: 'gc-o-verb',
    blocks: [
      { id: 'wf7a-1', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf7a-2', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf7a-3', jp: 'のみます', romaji: 'nomimasu', en: 'drink', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf7a-d1', jp: 'たべます', romaji: 'tabemasu', en: 'eat', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
    ],
    correctBlockIds: ['wf7a-1', 'wf7a-2', 'wf7a-3'],
    englishTiles: [
      { id: 'wfe7a-1', text: 'I drink' },
      { id: 'wfe7a-2', text: 'green tea.' },
      { id: 'wfe7a-d1', text: 'I eat' },
    ],
    correctEnglishTileIds: ['wfe7a-1', 'wfe7a-2'],
    realLifeReply: {
      speaker: 'Server',
      japanese: 'はい、おちゃ です！',
      romaji: 'Hai, ocha desu!',
      english: 'Here is your green tea!',
    },
  },
  {
    id: 'wf-u7-2',
    unitNumber: 7,
    minUnitNumber: 7,
    usedUnits: [2, 7],
    recombinationLabel: 'Unit 2 + Unit 7 · 0 new words',
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'I eat bread.',
    targetJapanese: 'パン を たべます',
    targetRomaji: 'Pan o tabemasu',
    grammarFormula: 'パン (Unit 2) + を + たべます (Unit 7)',
    grammarExplanation: 'Pair Unit 2’s パン with Unit 7’s verb たべます (eat).',
    grammarContextId: 'gc-o-verb',
    blocks: [
      { id: 'wf7b-1', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf7b-2', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf7b-3', jp: 'たべます', romaji: 'tabemasu', en: 'eat', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf7b-d1', jp: 'のみます', romaji: 'nomimasu', en: 'drink', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
    ],
    correctBlockIds: ['wf7b-1', 'wf7b-2', 'wf7b-3'],
    englishTiles: [
      { id: 'wfe7b-1', text: 'I eat' },
      { id: 'wfe7b-2', text: 'bread.' },
      { id: 'wfe7b-d1', text: 'ramen.' },
    ],
    correctEnglishTileIds: ['wfe7b-1', 'wfe7b-2'],
    realLifeReply: {
      speaker: 'Baker',
      japanese: 'おいしい です よ！',
      romaji: 'Oishii desu yo!',
      english: 'It is delicious!',
    },
  },
  {
    id: 'wf-u7-3',
    unitNumber: 7,
    minUnitNumber: 7,
    usedUnits: [6, 7],
    recombinationLabel: 'Unit 6 + Unit 7 · 0 new words',
    stepOrder: 3,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'I like sushi.',
    targetJapanese: 'すし が すき です',
    targetRomaji: 'Sushi ga suki desu',
    grammarFormula: 'すし (Unit 7) + が + すき + です (Unit 6)',
    grammarExplanation: 'Connect Unit 7’s sushi straight back to Unit 6’s が すき です.',
    grammarContextId: 'gc-ga-suki',
    blocks: [
      { id: 'wf7c-1', jp: 'すし', romaji: 'sushi', en: 'sushi', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf7c-2', jp: 'が', romaji: 'ga', en: 'subject marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf7c-3', jp: 'すき', romaji: 'suki', en: 'like', role: 'adjective', roleLabel: 'Description', fromUnit: 1 },
      { id: 'wf7c-4', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite is', fromUnit: 1 },
      { id: 'wf7c-d1', jp: 'ラーメン', romaji: 'rāmen', en: 'ramen', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf7c-1', 'wf7c-2', 'wf7c-3', 'wf7c-4'],
    englishTiles: [
      { id: 'wfe7c-1', text: 'I' },
      { id: 'wfe7c-2', text: 'like' },
      { id: 'wfe7c-3', text: 'sushi.' },
      { id: 'wfe7c-d1', text: 'ramen.' },
    ],
    correctEnglishTileIds: ['wfe7c-1', 'wfe7c-2', 'wfe7c-3'],
    realLifeReply: {
      speaker: 'Chef',
      japanese: 'すし は おいしい です ね！',
      romaji: 'Sushi wa oishii desu ne!',
      english: 'Sushi is delicious, right!',
    },
  },

  // UNIT 8 (Recombining Unit 2, 7 + Unit 8)
  {
    id: 'wf-u8-1',
    unitNumber: 8,
    minUnitNumber: 8,
    usedUnits: [7, 8],
    recombinationLabel: 'Unit 7 + Unit 8 · 0 new words',
    stepOrder: 1,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Today I eat ramen.',
    targetJapanese: 'きょう ラーメン を たべます',
    targetRomaji: 'Kyō rāmen o tabemasu',
    grammarFormula: 'きょう (Unit 8) + ラーメン + を + たべます (Unit 7)',
    grammarExplanation: 'Put the time word first (きょう), then a crisp 3-chunk action.',
    grammarContextId: 'gc-o-verb',
    blocks: [
      { id: 'wf8a-1', jp: 'きょう', romaji: 'kyō', en: 'today', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
      { id: 'wf8a-2', jp: 'ラーメン', romaji: 'rāmen', en: 'ramen', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf8a-3', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf8a-4', jp: 'たべます', romaji: 'tabemasu', en: 'eat', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf8a-d1', jp: 'あした', romaji: 'ashita', en: 'tomorrow', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
    ],
    correctBlockIds: ['wf8a-1', 'wf8a-2', 'wf8a-3', 'wf8a-4'],
    englishTiles: [
      { id: 'wfe8a-1', text: 'Today' },
      { id: 'wfe8a-2', text: 'I eat' },
      { id: 'wfe8a-3', text: 'ramen.' },
      { id: 'wfe8a-d1', text: 'Tomorrow' },
    ],
    correctEnglishTileIds: ['wfe8a-1', 'wfe8a-2', 'wfe8a-3'],
    realLifeReply: {
      speaker: 'Aoi',
      japanese: 'いい です ね！',
      romaji: 'Ii desu ne!',
      english: 'Sounds great!',
    },
  },
  {
    id: 'wf-u8-2',
    unitNumber: 8,
    minUnitNumber: 8,
    usedUnits: [2, 7, 8],
    recombinationLabel: 'Unit 2 + 7 + 8 · 0 new words',
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Now I drink coffee.',
    targetJapanese: 'いま コーヒー を のみます',
    targetRomaji: 'Ima kōhī o nomimasu',
    grammarFormula: 'いま (Unit 8) + コーヒー (Unit 2) + を + のみます (Unit 7)',
    grammarExplanation: 'Just 4 chunks combining Units 2, 7, and 8 smoothly.',
    grammarContextId: 'gc-o-verb',
    blocks: [
      { id: 'wf8b-1', jp: 'いま', romaji: 'ima', en: 'now', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
      { id: 'wf8b-2', jp: 'コーヒー', romaji: 'kōhī', en: 'coffee', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf8b-3', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf8b-4', jp: 'のみます', romaji: 'nomimasu', en: 'drink', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf8b-d1', jp: 'みず', romaji: 'mizu', en: 'water', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['wf8b-1', 'wf8b-2', 'wf8b-3', 'wf8b-4'],
    englishTiles: [
      { id: 'wfe8b-1', text: 'Now' },
      { id: 'wfe8b-2', text: 'I drink' },
      { id: 'wfe8b-3', text: 'coffee.' },
      { id: 'wfe8b-d1', text: 'water.' },
    ],
    correctEnglishTileIds: ['wfe8b-1', 'wfe8b-2', 'wfe8b-3'],
    realLifeReply: {
      speaker: 'Mika',
      japanese: 'どうぞ！',
      romaji: 'Dōzo!',
      english: 'Enjoy!',
    },
  },

  // UNIT 9 (Recombining Unit 4, 8 + Unit 9)
  {
    id: 'wf-u9-1',
    unitNumber: 9,
    minUnitNumber: 9,
    usedUnits: [4, 9],
    recombinationLabel: 'Unit 4 + Unit 9 · 0 new words',
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'I go to the station.',
    targetJapanese: 'えき へ いきます',
    targetRomaji: 'Eki e ikimasu',
    grammarFormula: 'えき (Unit 4) + へ (toward "e") + いきます (Unit 9)',
    grammarExplanation: 'Short 3-chunk travel phrase reusing Unit 4’s station.',
    grammarContextId: 'gc-e-ikimasu',
    blocks: [
      { id: 'wf9a-1', jp: 'えき', romaji: 'eki', en: 'station', role: 'noun', roleLabel: 'Place', fromUnit: 1 },
      { id: 'wf9a-2', jp: 'へ', romaji: 'e', en: 'to (direction)', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf9a-3', jp: 'いきます', romaji: 'ikimasu', en: 'go', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf9a-d1', jp: 'ホテル', romaji: 'hoteru', en: 'hotel', role: 'noun', roleLabel: 'Place', fromUnit: 1 },
    ],
    correctBlockIds: ['wf9a-1', 'wf9a-2', 'wf9a-3'],
    englishTiles: [
      { id: 'wfe9a-1', text: 'I go' },
      { id: 'wfe9a-2', text: 'to the station.' },
      { id: 'wfe9a-d1', text: 'to the hotel.' },
    ],
    correctEnglishTileIds: ['wfe9a-1', 'wfe9a-2'],
    realLifeReply: {
      speaker: 'Staff',
      japanese: 'えき は ここ です よ！',
      romaji: 'Eki wa koko desu yo!',
      english: 'The station is right here!',
    },
  },
  {
    id: 'wf-u9-2',
    unitNumber: 9,
    minUnitNumber: 9,
    usedUnits: [4, 8, 9],
    recombinationLabel: 'Unit 4 + 8 + 9 · 0 new words',
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Tomorrow I go to the hotel.',
    targetJapanese: 'あした ホテル へ いきます',
    targetRomaji: 'Ashita hoteru e ikimasu',
    grammarFormula: 'あした (Unit 8) + ホテル (Unit 4) + へ + いきます (Unit 9)',
    grammarExplanation: '4 crisp chunks linking Units 4, 8, and 9 with zero clutter.',
    grammarContextId: 'gc-e-ikimasu',
    blocks: [
      { id: 'wf9b-1', jp: 'あした', romaji: 'ashita', en: 'tomorrow', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
      { id: 'wf9b-2', jp: 'ホテル', romaji: 'hoteru', en: 'hotel', role: 'noun', roleLabel: 'Place', fromUnit: 1 },
      { id: 'wf9b-3', jp: 'へ', romaji: 'e', en: 'to', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf9b-4', jp: 'いきます', romaji: 'ikimasu', en: 'go', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf9b-d1', jp: 'くうこう', romaji: 'kūkō', en: 'airport', role: 'noun', roleLabel: 'Place', fromUnit: 1 },
    ],
    correctBlockIds: ['wf9b-1', 'wf9b-2', 'wf9b-3', 'wf9b-4'],
    englishTiles: [
      { id: 'wfe9b-1', text: 'Tomorrow' },
      { id: 'wfe9b-2', text: 'I go' },
      { id: 'wfe9b-3', text: 'to the hotel.' },
      { id: 'wfe9b-d1', text: 'to the airport.' },
    ],
    correctEnglishTileIds: ['wfe9b-1', 'wfe9b-2', 'wfe9b-3'],
    realLifeReply: {
      speaker: 'Aoi',
      japanese: 'いい です ね！',
      romaji: 'Ii desu ne!',
      english: 'Sounds great!',
    },
  },

  // UNIT 10 (Recombining Unit 5, 6, 8, 9 + Unit 10)
  {
    id: 'wf-u10-1',
    unitNumber: 10,
    minUnitNumber: 10,
    usedUnits: [5, 9, 10],
    recombinationLabel: 'Unit 5 + 9 + 10 · 0 new words',
    stepOrder: 1,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'I go with a friend.',
    targetJapanese: 'ともだち と いきます',
    targetRomaji: 'Tomodachi to ikimasu',
    grammarFormula: 'ともだち (Unit 10) + と (with, Unit 5) + いきます (Unit 9)',
    grammarExplanation: 'と also means "with" a person — just 3 calm chunks.',
    grammarContextId: 'gc-to-and',
    blocks: [
      { id: 'wf10a-1', jp: 'ともだち', romaji: 'tomodachi', en: 'friend', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'wf10a-2', jp: 'と', romaji: 'to', en: 'with', role: 'connector', roleLabel: 'Connector', fromUnit: 1 },
      { id: 'wf10a-3', jp: 'いきます', romaji: 'ikimasu', en: 'go', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
      { id: 'wf10a-d1', jp: 'きます', romaji: 'kimasu', en: 'come', role: 'polite_request', roleLabel: 'Action', fromUnit: 1 },
    ],
    correctBlockIds: ['wf10a-1', 'wf10a-2', 'wf10a-3'],
    englishTiles: [
      { id: 'wfe10a-1', text: 'I go' },
      { id: 'wfe10a-2', text: 'with a friend.' },
      { id: 'wfe10a-d1', text: 'by train.' },
    ],
    correctEnglishTileIds: ['wfe10a-1', 'wfe10a-2'],
    realLifeReply: {
      speaker: 'Aoi',
      japanese: 'たのしい です ね！',
      romaji: 'Tanoshii desu ne!',
      english: 'That sounds fun!',
    },
  },
  {
    id: 'wf-u10-2',
    unitNumber: 10,
    minUnitNumber: 10,
    usedUnits: [6, 10],
    recombinationLabel: 'Unit 6 + Unit 10 · 0 new words',
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Japan is fun.',
    targetJapanese: 'にほん は たのしい です',
    targetRomaji: 'Nihon wa tanoshii desu',
    grammarFormula: 'にほん (Unit 6) + は + たのしい (Unit 10) + です',
    grammarExplanation: 'Warm 4-chunk summary connecting Unit 6 and Unit 10.',
    grammarContextId: 'gc-wa-desu',
    blocks: [
      { id: 'wf10b-1', jp: 'にほん', romaji: 'nihon', en: 'Japan', role: 'noun', roleLabel: 'Topic', fromUnit: 1 },
      { id: 'wf10b-2', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Particle', fromUnit: 1 },
      { id: 'wf10b-3', jp: 'たのしい', romaji: 'tanoshii', en: 'fun', role: 'adjective', roleLabel: 'Description', fromUnit: 1 },
      { id: 'wf10b-4', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite is', fromUnit: 1 },
      { id: 'wf10b-d1', jp: 'あつい', romaji: 'atsui', en: 'hot', role: 'adjective', roleLabel: 'Description', fromUnit: 1 },
    ],
    correctBlockIds: ['wf10b-1', 'wf10b-2', 'wf10b-3', 'wf10b-4'],
    englishTiles: [
      { id: 'wfe10b-1', text: 'Japan' },
      { id: 'wfe10b-2', text: 'is' },
      { id: 'wfe10b-3', text: 'fun.' },
      { id: 'wfe10b-d1', text: 'hot.' },
    ],
    correctEnglishTileIds: ['wfe10b-1', 'wfe10b-2', 'wfe10b-3'],
    realLifeReply: {
      speaker: 'Aoi',
      japanese: 'ありがとうございます！',
      romaji: 'Arigatō gozaimasu!',
      english: 'Thank you very much!',
    },
  },
];

// ============================================================================
// 3. STRICTLY GATED & PRIOR-UNIT-PRIORITIZING SELECTORS
// ============================================================================

export function getEligibleStoryRemixes(
  unlockedUnitNumbers: number[]
): StoryRemixChallenge[] {
  const allowedSet = new Set(
    unlockedUnitNumbers.length > 0 ? unlockedUnitNumbers : [1]
  );
  const maxUnlocked = Math.max(...Array.from(allowedSet));

  const eligible = STORY_REMIX_CATALOG.filter(
    (scene) =>
      scene.minUnitNumber <= maxUnlocked &&
      scene.usedUnits.every((u) => allowedSet.has(u))
  );

  if (eligible.length === 0) {
    return STORY_REMIX_CATALOG.filter((s) => s.minUnitNumber === 1);
  }

  // When learner has unlocked 2+ units, put scenes that pull from EARLIER units first!
  if (maxUnlocked >= 2) {
    return [...eligible].sort((a, b) => {
      const aPullsEarlier = a.blankFromUnit < maxUnlocked ? 1 : 0;
      const bPullsEarlier = b.blankFromUnit < maxUnlocked ? 1 : 0;
      if (aPullsEarlier !== bPullsEarlier) {
        return bPullsEarlier - aPullsEarlier;
      }
      // Prefer more recent contexts that test earlier vocabulary
      if (a.minUnitNumber !== b.minUnitNumber) {
        return b.minUnitNumber - a.minUnitNumber;
      }
      return a.id.localeCompare(b.id);
    });
  }

  return eligible;
}

export function getEligibleWordForgeChallenges(
  unlockedUnitNumbers: number[]
): WordForgeChallenge[] {
  const allowedSet = new Set(
    unlockedUnitNumbers.length > 0 ? unlockedUnitNumbers : [1]
  );
  const maxUnlocked = Math.max(...Array.from(allowedSet));

  const eligible = WORD_FORGE_CATALOG.filter(
    (challenge) =>
      challenge.minUnitNumber <= maxUnlocked &&
      challenge.usedUnits.every((u) => allowedSet.has(u))
  );

  if (eligible.length === 0) {
    return WORD_FORGE_CATALOG.filter((c) => c.minUnitNumber === 1);
  }

  // Prioritize cross-unit recombinations when learner has 2+ units unlocked
  if (maxUnlocked >= 2) {
    return [...eligible].sort((a, b) => {
      const aCross = a.usedUnits.length >= 2 ? 1 : 0;
      const bCross = b.usedUnits.length >= 2 ? 1 : 0;
      if (aCross !== bCross) return bCross - aCross;
      if (a.minUnitNumber !== b.minUnitNumber) {
        return b.minUnitNumber - a.minUnitNumber;
      }
      return a.stepOrder - b.stepOrder;
    });
  }

  return eligible;
}

/**
 * Selects the best unlocked word for Memory Rescue (blind active recall),
 * prioritizing fading FSRS memory items and earlier-unit words.
 */
export function selectMemoryRescueWord(params: {
  allWords: AdaptiveWordItem[];
  unlockedUnitNumbers: number[];
  intelligence?: LearnerIntelligenceProfile;
  masteredWordIds: string[];
  previousWordId?: string | null;
  rng?: () => number;
}): MemoryRescuePrompt {
  const allowedSet = new Set(
    params.unlockedUnitNumbers.length > 0 ? params.unlockedUnitNumbers : [1]
  );
  const maxUnlocked = Math.max(...Array.from(allowedSet));
  const rng = params.rng || Math.random;

  const unlockedPool = params.allWords.filter((w) =>
    allowedSet.has(w.unitNumber || 1)
  );
  const pool =
    unlockedPool.length > 0
      ? unlockedPool
      : params.allWords.filter((w) => (w.unitNumber || 1) === 1);

  const nonRepeatPool = pool.filter((w) => w.id !== params.previousWordId);
  const candidates = nonRepeatPool.length > 0 ? nonRepeatPool : pool;

  let chosen: AdaptiveWordItem | undefined;
  let isFading = false;
  let reasonLabel = `Recall from Unit ${candidates[0]?.unitNumber || 1}`;

  if (params.intelligence) {
    // 1. Prioritize words whose FSRS memory is explicitly fading or fragile
    const fadingCandidates = candidates
      .filter((w) => {
        const mem = params.intelligence!.knowledgeMemory[w.id];
        return Boolean(
          mem &&
            (mem.retention.retrievability < 0.72 ||
              mem.masteryStatus === 'fragile')
        );
      })
      .sort((a, b) => {
        const memA = params.intelligence!.knowledgeMemory[a.id];
        const memB = params.intelligence!.knowledgeMemory[b.id];
        return (
          (memA?.retention.retrievability ?? 1) -
          (memB?.retention.retrievability ?? 1)
        );
      });

    if (fadingCandidates.length > 0) {
      const topFading = fadingCandidates.slice(
        0,
        Math.min(2, fadingCandidates.length)
      );
      chosen = topFading[Math.floor(rng() * topFading.length)];
    } else {
      const rankedIds = rankVocabularyForAdaptiveReview(
        params.intelligence,
        candidates.map((w) => w.id)
      );
      const topPool = rankedIds.slice(0, Math.min(3, rankedIds.length));
      const pickedId = topPool[Math.floor(rng() * topPool.length)];
      chosen = candidates.find((w) => w.id === pickedId);
    }

    if (chosen) {
      const mem = params.intelligence.knowledgeMemory[chosen.id];
      const unitNum = chosen.unitNumber || 1;
      if (mem && mem.retention.retrievability < 0.72) {
        isFading = true;
        reasonLabel = `Fading memory · Unit ${unitNum}`;
      } else if (maxUnlocked >= 2 && unitNum < maxUnlocked) {
        reasonLabel = `Earlier unit spiral · Unit ${unitNum}`;
      } else {
        reasonLabel = `Active recall · Unit ${unitNum}`;
      }
    }
  }

  if (!chosen) {
    // Prefer earlier-unit words when 2+ units unlocked
    const earlier =
      maxUnlocked >= 2
        ? candidates.filter((w) => (w.unitNumber || 1) < maxUnlocked)
        : [];
    const pickFrom = earlier.length > 0 ? earlier : candidates;
    chosen = pickFrom[Math.floor(rng() * pickFrom.length)] || candidates[0];
    const unitNum = chosen.unitNumber || 1;
    reasonLabel =
      maxUnlocked >= 2 && unitNum < maxUnlocked
        ? `Earlier unit spiral · Unit ${unitNum}`
        : `Active recall · Unit ${unitNum}`;
  }

  const { hintSyllable, maskedPattern } = buildFirstSoundHint(chosen);

  return {
    word: chosen,
    fromUnit: chosen.unitNumber || 1,
    isFading,
    reasonLabel,
    hintSyllable,
    maskedPattern,
  };
}

export interface RescueChoiceOption {
  id: string;
  wordId: string;
  japanese: string;
  romaji: string;
  english: string;
  unitNumber: number;
  isCorrect: boolean;
}

/**
 * Builds 4 randomized choices (1 correct + 3 unlocked/curriculum distractors)
 * for the "Show 4 Choices" lifeline in Story Remix & Memory Rescue.
 */
export function buildActiveRecallChoices(params: {
  targetWordId: string;
  preferredDistractorIds?: string[];
  unlockedUnitNumbers: number[];
  rng?: () => number;
}): RescueChoiceOption[] {
  const allWords = JAPANESE_UNITS.flatMap((u) =>
    u.wordsTaught.map((w) => ({ ...w, unitNumber: u.unitNumber }))
  );
  const target = allWords.find((w) => w.id === params.targetWordId);
  if (!target) return [];

  const allowedSet = new Set(
    params.unlockedUnitNumbers.length > 0 ? params.unlockedUnitNumbers : [1]
  );

  const chosenDistractors: typeof allWords = [];
  const usedIds = new Set<string>([target.id]);

  // 1. Add preferred distractors first if provided
  for (const dId of params.preferredDistractorIds || []) {
    if (chosenDistractors.length >= 3) break;
    if (usedIds.has(dId)) continue;
    const found = allWords.find((w) => w.id === dId);
    if (found) {
      chosenDistractors.push(found);
      usedIds.add(found.id);
    }
  }

  // 2. Fill remaining slots from unlocked units first, then curriculum fallback
  const unlockedFallbacks = shuffleArray(
    allWords.filter((w) => !usedIds.has(w.id) && allowedSet.has(w.unitNumber)),
    params.rng
  );
  for (const w of unlockedFallbacks) {
    if (chosenDistractors.length >= 3) break;
    chosenDistractors.push(w);
    usedIds.add(w.id);
  }

  if (chosenDistractors.length < 3) {
    const anyFallbacks = shuffleArray(
      allWords.filter((w) => !usedIds.has(w.id)),
      params.rng
    );
    for (const w of anyFallbacks) {
      if (chosenDistractors.length >= 3) break;
      chosenDistractors.push(w);
      usedIds.add(w.id);
    }
  }

  const options: RescueChoiceOption[] = [
    {
      id: `choice-${target.id}`,
      wordId: target.id,
      japanese: target.japanese,
      romaji: target.romaji,
      english: target.english,
      unitNumber: target.unitNumber,
      isCorrect: true,
    },
    ...chosenDistractors.slice(0, 3).map((d) => ({
      id: `choice-${d.id}`,
      wordId: d.id,
      japanese: d.japanese,
      romaji: d.romaji,
      english: d.english,
      unitNumber: d.unitNumber,
      isCorrect: false,
    })),
  ];

  return shuffleArray(options, params.rng);
}
