import { JAPANESE_UNITS } from '../data/languageCatalog';
import { AdaptiveWordItem } from './adaptiveQuizEngine';
import {
  buildActiveRecallChoices,
  buildFirstSoundHint,
  RescueChoiceOption,
  STORY_REMIX_CATALOG,
  StoryRemixChallenge,
} from './practiceArenaEngine';
import { LearnerIntelligenceProfile } from '../types/learningIntelligence';

export type WordDifficultyTier = 'hard' | 'core' | 'easy';

export type WordMasteryStage = 0 | 1 | 2 | 3;

export interface WordSentenceCue {
  wordId: string;
  tier: WordDifficultyTier;
  roleTag: string; // e.g., "Polite request", "Verb · Action", "Question word", "Connector"
  /** Natural short Japanese sentence (3–4 chunks) with this word blanked out */
  beforeBlankJp: string;
  beforeBlankRomaji: string;
  afterBlankJp: string;
  afterBlankRomaji: string;
  fullSentenceJp: string;
  fullSentenceRomaji: string;
  fullSentenceEnglish: string;
  usageTip: string;
}

export interface RankedMasteryWord {
  word: AdaptiveWordItem;
  tier: WordDifficultyTier;
  roleTag: string;
  masteryStage: WordMasteryStage; // 0 = Needs Recall, 1 = Seen/Assisted, 2 = Recalled, 3 = Mastered
  isMastered: boolean;
  isStruggling: boolean;
  isFading: boolean;
  priorityScore: number;
  priorityReason: string;
  sentenceCue: WordSentenceCue;
}

export type SprintCardKind = 'sentence_recall' | 'audio_sentence' | 'quick_choice';

export interface MasterySprintCard {
  id: string;
  roundNumber: number;
  totalRounds: number;
  kind: SprintCardKind;
  rankedWord: RankedMasteryWord;
  hintSyllable: string;
  maskedPattern: string;
  choices: RescueChoiceOption[];
}

export interface SpeedMatchPair {
  wordId: string;
  japanese: string;
  romaji: string;
  english: string;
  roleTag: string;
  tier: WordDifficultyTier;
  unitNumber: number;
}

export interface SpeedMatchBoard {
  id: string;
  leftItems: SpeedMatchPair[];
  rightItems: SpeedMatchPair[];
  hardCount: number;
}

export interface LearnedMasterySummary {
  totalLearnedWords: number;
  masteredCount: number;
  remainingCount: number;
  hardRemainingCount: number;
  hardTotalCount: number;
  masteryPercent: number;
}

function shuffleDeterministicOrRandom<T>(
  items: readonly T[],
  rng: () => number = Math.random
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Curated sentence-context & difficulty metadata for all 40 curriculum words.
 * Hard (Tier 3) = verbs, question words, polite glue, demonstratives, connectors,
 * and multi-beat native adjectives that unlock real Japanese sentences.
 * Core (Tier 2) = essential native Japanese nouns & short anchors.
 * Easy (Tier 1) = cognates / loanwords / day-1 greeting.
 */
export const WORD_SENTENCE_CUES: Record<string, WordSentenceCue> = {
  // ---------------- UNIT 1 ----------------
  'w-kudasai': {
    wordId: 'w-kudasai',
    tier: 'hard',
    roleTag: 'Polite request',
    beforeBlankJp: 'みず を',
    beforeBlankRomaji: 'Mizu o',
    afterBlankJp: '。',
    afterBlankRomaji: '.',
    fullSentenceJp: 'みず を ください。',
    fullSentenceRomaji: 'Mizu o kudasai.',
    fullSentenceEnglish: 'Water, please.',
    usageTip: 'Goes at the very end when asking for an item politely.',
  },
  'w-ocha': {
    wordId: 'w-ocha',
    tier: 'core',
    roleTag: 'Drink · Noun',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'を ください。',
    afterBlankRomaji: 'o kudasai.',
    fullSentenceJp: 'おちゃ を ください。',
    fullSentenceRomaji: 'Ocha o kudasai.',
    fullSentenceEnglish: 'Green tea, please.',
    usageTip: 'Put the drink right before を (o) ください (kudasai).',
  },
  'w-mizu': {
    wordId: 'w-mizu',
    tier: 'core',
    roleTag: 'Drink · Noun',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'を ください。',
    afterBlankRomaji: 'o kudasai.',
    fullSentenceJp: 'みず を ください。',
    fullSentenceRomaji: 'Mizu o kudasai.',
    fullSentenceEnglish: 'Water, please.',
    usageTip: 'Short 2-beat word: Mi · zu.',
  },
  'w-konnichiwa': {
    wordId: 'w-konnichiwa',
    tier: 'easy',
    roleTag: 'Daytime greeting',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: '！ みず を ください。',
    afterBlankRomaji: '! Mizu o kudasai.',
    fullSentenceJp: 'こんにちは！ みず を ください。',
    fullSentenceRomaji: 'Konnichiwa! Mizu o kudasai.',
    fullSentenceEnglish: 'Hello! Water, please.',
    usageTip: 'Warm daytime greeting before placing an order.',
  },

  // ---------------- UNIT 2 ----------------
  'w-arigato': {
    wordId: 'w-arigato',
    tier: 'hard',
    roleTag: 'Polite gratitude',
    beforeBlankJp: 'はい、',
    beforeBlankRomaji: 'Hai,',
    afterBlankJp: '！',
    afterBlankRomaji: '!',
    fullSentenceJp: 'はい、ありがとう！',
    fullSentenceRomaji: 'Hai, arigatō!',
    fullSentenceEnglish: 'Yes, thank you!',
    usageTip: '4 clear beats with a long final ō: a · ri · ga · tō.',
  },
  'w-hai': {
    wordId: 'w-hai',
    tier: 'core',
    roleTag: 'Polite response',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: '、コーヒー を ください。',
    afterBlankRomaji: ', kōhī o kudasai.',
    fullSentenceJp: 'はい、コーヒー を ください。',
    fullSentenceRomaji: 'Hai, kōhī o kudasai.',
    fullSentenceEnglish: 'Yes, coffee please.',
    usageTip: 'Crisp polite confirmation at the start of a reply.',
  },
  'w-kohi': {
    wordId: 'w-kohi',
    tier: 'easy',
    roleTag: 'Drink · Loanword',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'を ください。',
    afterBlankRomaji: 'o kudasai.',
    fullSentenceJp: 'コーヒー を ください。',
    fullSentenceRomaji: 'Kōhī o kudasai.',
    fullSentenceEnglish: 'Coffee, please.',
    usageTip: 'Both vowels stretch slightly: Kō · hī.',
  },
  'w-pan': {
    wordId: 'w-pan',
    tier: 'easy',
    roleTag: 'Food · Loanword',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'を ください。',
    afterBlankRomaji: 'o kudasai.',
    fullSentenceJp: 'パン を ください。',
    fullSentenceRomaji: 'Pan o kudasai.',
    fullSentenceEnglish: 'Bread, please.',
    usageTip: 'From Portuguese "pão" — super crisp 1-word bread order.',
  },

  // ---------------- UNIT 3 ----------------
  'w-oishii': {
    wordId: 'w-oishii',
    tier: 'hard',
    roleTag: 'Adjective · Taste',
    beforeBlankJp: 'これ は',
    beforeBlankRomaji: 'Kore wa',
    afterBlankJp: 'です！',
    afterBlankRomaji: 'desu!',
    fullSentenceJp: 'これ は おいしい です！',
    fullSentenceRomaji: 'Kore wa oishii desu!',
    fullSentenceEnglish: 'This is delicious!',
    usageTip: 'Describes taste right before です (desu).',
  },
  'w-kore': {
    wordId: 'w-kore',
    tier: 'hard',
    roleTag: 'Pointer · Near me',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'を ください。',
    afterBlankRomaji: 'o kudasai.',
    fullSentenceJp: 'これ を ください。',
    fullSentenceRomaji: 'Kore o kudasai.',
    fullSentenceEnglish: 'This one, please.',
    usageTip: 'KO-re = close to you ("this one"). Contrast with SO-re ("that one").',
  },
  'w-sore': {
    wordId: 'w-sore',
    tier: 'hard',
    roleTag: 'Pointer · Near you',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'を ください。',
    afterBlankRomaji: 'o kudasai.',
    fullSentenceJp: 'それ を ください。',
    fullSentenceRomaji: 'Sore o kudasai.',
    fullSentenceEnglish: 'That one, please.',
    usageTip: 'SO-re = closer to the clerk or listener ("that one").',
  },
  'w-desu': {
    wordId: 'w-desu',
    tier: 'hard',
    roleTag: 'Polite ending',
    beforeBlankJp: 'パン は おいしい',
    beforeBlankRomaji: 'Pan wa oishii',
    afterBlankJp: '。',
    afterBlankRomaji: '.',
    fullSentenceJp: 'パン は おいしい です。',
    fullSentenceRomaji: 'Pan wa oishii desu.',
    fullSentenceEnglish: 'The bread is delicious.',
    usageTip: 'Polite sentence closer — the final "u" is almost silent ("dess").',
  },

  // ---------------- UNIT 4 ----------------
  'w-doko': {
    wordId: 'w-doko',
    tier: 'hard',
    roleTag: 'Question · Place',
    beforeBlankJp: 'えき は',
    beforeBlankRomaji: 'Eki wa',
    afterBlankJp: 'です か？',
    afterBlankRomaji: 'desu ka?',
    fullSentenceJp: 'えき は どこ です か？',
    fullSentenceRomaji: 'Eki wa doko desu ka?',
    fullSentenceEnglish: 'Where is the station?',
    usageTip: 'DO-ko = "where?" (compare KO-ko = "here").',
  },
  'w-koko': {
    wordId: 'w-koko',
    tier: 'hard',
    roleTag: 'Pointer · Here',
    beforeBlankJp: 'ホテル は',
    beforeBlankRomaji: 'Hoteru wa',
    afterBlankJp: 'です。',
    afterBlankRomaji: 'desu.',
    fullSentenceJp: 'ホテル は ここ です。',
    fullSentenceRomaji: 'Hoteru wa koko desu.',
    fullSentenceEnglish: 'The hotel is here.',
    usageTip: 'KO-ko = "here" (both syllables start with K).',
  },
  'w-eki': {
    wordId: 'w-eki',
    tier: 'core',
    roleTag: 'Place · Noun',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'は どこ です か？',
    afterBlankRomaji: 'wa doko desu ka?',
    fullSentenceJp: 'えき は どこ です か？',
    fullSentenceRomaji: 'Eki wa doko desu ka?',
    fullSentenceEnglish: 'Where is the station?',
    usageTip: 'Every train stop in Japan uses えき (eki).',
  },
  'w-hoteru': {
    wordId: 'w-hoteru',
    tier: 'easy',
    roleTag: 'Place · Loanword',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'は ここ です。',
    afterBlankRomaji: 'wa koko desu.',
    fullSentenceJp: 'ホテル は ここ です。',
    fullSentenceRomaji: 'Hoteru wa koko desu.',
    fullSentenceEnglish: 'The hotel is here.',
    usageTip: 'Katakana loanword: Ho · te · ru.',
  },

  // ---------------- UNIT 5 ----------------
  'w-sumimasen': {
    wordId: 'w-sumimasen',
    tier: 'hard',
    roleTag: 'Polite opener',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: '、いくら です か？',
    afterBlankRomaji: ', ikura desu ka?',
    fullSentenceJp: 'すみません、いくら です か？',
    fullSentenceRomaji: 'Sumimasen, ikura desu ka?',
    fullSentenceEnglish: 'Excuse me, how much is it?',
    usageTip: 'Essential polite phrase to get attention or apologize.',
  },
  'w-ikura': {
    wordId: 'w-ikura',
    tier: 'hard',
    roleTag: 'Question · Price',
    beforeBlankJp: 'これ は',
    beforeBlankRomaji: 'Kore wa',
    afterBlankJp: 'です か？',
    afterBlankRomaji: 'desu ka?',
    fullSentenceJp: 'これ は いくら です か？',
    fullSentenceRomaji: 'Kore wa ikura desu ka?',
    fullSentenceEnglish: 'How much is this?',
    usageTip: 'Slot いくら (ikura) right before です か (desu ka) to ask price.',
  },
  'w-yasui': {
    wordId: 'w-yasui',
    tier: 'hard',
    roleTag: 'Adjective · Price',
    beforeBlankJp: 'パン は',
    beforeBlankRomaji: 'Pan wa',
    afterBlankJp: 'です！',
    afterBlankRomaji: 'desu!',
    fullSentenceJp: 'パン は やすい です！',
    fullSentenceRomaji: 'Pan wa yasui desu!',
    fullSentenceEnglish: 'The bread is cheap!',
    usageTip: 'I-adjective for affordable / good price: ya · su · i.',
  },
  'w-to': {
    wordId: 'w-to',
    tier: 'hard',
    roleTag: 'Connector · And',
    beforeBlankJp: 'コーヒー',
    beforeBlankRomaji: 'Kōhī',
    afterBlankJp: 'パン を ください。',
    afterBlankRomaji: 'pan o kudasai.',
    fullSentenceJp: 'コーヒー と パン を ください。',
    fullSentenceRomaji: 'Kōhī to pan o kudasai.',
    fullSentenceEnglish: 'Coffee and bread, please.',
    usageTip: 'Links two nouns cleanly: [Item A] と (to) [Item B].',
  },

  // ---------------- UNIT 6 ----------------
  'w-watashi': {
    wordId: 'w-watashi',
    tier: 'hard',
    roleTag: 'Pronoun · Topic',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'は にほん が すき です。',
    afterBlankRomaji: 'wa Nihon ga suki desu.',
    fullSentenceJp: 'わたし は にほん が すき です。',
    fullSentenceRomaji: 'Watashi wa Nihon ga suki desu.',
    fullSentenceEnglish: 'I like Japan.',
    usageTip: 'Polite "I / me" — usually paired with は (wa).',
  },
  'w-suki': {
    wordId: 'w-suki',
    tier: 'hard',
    roleTag: 'Preference · Like',
    beforeBlankJp: 'にほん が',
    beforeBlankRomaji: 'Nihon ga',
    afterBlankJp: 'です。',
    afterBlankRomaji: 'desu.',
    fullSentenceJp: 'にほん が すき です。',
    fullSentenceRomaji: 'Nihon ga suki desu.',
    fullSentenceEnglish: 'I like Japan.',
    usageTip: 'Pairs with が (ga): [Thing] が すき です (ga suki desu).',
  },
  'w-nihon': {
    wordId: 'w-nihon',
    tier: 'core',
    roleTag: 'Country · Noun',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'が すき です。',
    afterBlankRomaji: 'ga suki desu.',
    fullSentenceJp: 'にほん が すき です。',
    fullSentenceRomaji: 'Nihon ga suki desu.',
    fullSentenceEnglish: 'I like Japan.',
    usageTip: 'Ni · ho · n — "Japan".',
  },
  'w-ii': {
    wordId: 'w-ii',
    tier: 'core',
    roleTag: 'Adjective · Good',
    beforeBlankJp: 'これ は',
    beforeBlankRomaji: 'Kore wa',
    afterBlankJp: 'です ね！',
    afterBlankRomaji: 'desu ne!',
    fullSentenceJp: 'これ は いい です ね！',
    fullSentenceRomaji: 'Kore wa ii desu ne!',
    fullSentenceEnglish: 'This is great!',
    usageTip: 'Hold the double "i" clearly: i-i ("good / great").',
  },

  // ---------------- UNIT 7 ----------------
  'w-tabemasu': {
    wordId: 'w-tabemasu',
    tier: 'hard',
    roleTag: 'Verb · Action',
    beforeBlankJp: 'すし を',
    beforeBlankRomaji: 'Sushi o',
    afterBlankJp: '。',
    afterBlankRomaji: '.',
    fullSentenceJp: 'すし を たべます。',
    fullSentenceRomaji: 'Sushi o tabemasu.',
    fullSentenceEnglish: 'I eat sushi.',
    usageTip: 'Japanese verbs go at the END: [Food] を たべます (o tabemasu).',
  },
  'w-nomimasu': {
    wordId: 'w-nomimasu',
    tier: 'hard',
    roleTag: 'Verb · Action',
    beforeBlankJp: 'おちゃ を',
    beforeBlankRomaji: 'Ocha o',
    afterBlankJp: '。',
    afterBlankRomaji: '.',
    fullSentenceJp: 'おちゃ を のみます。',
    fullSentenceRomaji: 'Ocha o nomimasu.',
    fullSentenceEnglish: 'I drink green tea.',
    usageTip: 'Action verb for drinks: [Drink] を のみます (o nomimasu).',
  },
  'w-ramen': {
    wordId: 'w-ramen',
    tier: 'easy',
    roleTag: 'Food · Loanword',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'を たべます。',
    afterBlankRomaji: 'o tabemasu.',
    fullSentenceJp: 'ラーメン を たべます。',
    fullSentenceRomaji: 'Rāmen o tabemasu.',
    fullSentenceEnglish: 'I eat ramen.',
    usageTip: 'Long "a": Rā · me · n.',
  },
  'w-sushi': {
    wordId: 'w-sushi',
    tier: 'easy',
    roleTag: 'Food · Noun',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'が すき です。',
    afterBlankRomaji: 'ga suki desu.',
    fullSentenceJp: 'すし が すき です。',
    fullSentenceRomaji: 'Sushi ga suki desu.',
    fullSentenceEnglish: 'I like sushi.',
    usageTip: '2 crisp beats: Su · shi.',
  },

  // ---------------- UNIT 8 ----------------
  'w-nanji': {
    wordId: 'w-nanji',
    tier: 'hard',
    roleTag: 'Question · Time',
    beforeBlankJp: 'いま',
    beforeBlankRomaji: 'Ima',
    afterBlankJp: 'です か？',
    afterBlankRomaji: 'desu ka?',
    fullSentenceJp: 'いま なんじ です か？',
    fullSentenceRomaji: 'Ima nanji desu ka?',
    fullSentenceEnglish: 'What time is it now?',
    usageTip: 'Nan ("what") + ji ("hour") = "what time?"',
  },
  'w-ashita': {
    wordId: 'w-ashita',
    tier: 'hard',
    roleTag: 'Time · Tomorrow',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'すし を たべます。',
    afterBlankRomaji: 'sushi o tabemasu.',
    fullSentenceJp: 'あした すし を たべます。',
    fullSentenceRomaji: 'Ashita sushi o tabemasu.',
    fullSentenceEnglish: 'Tomorrow I will eat sushi.',
    usageTip: 'Time words sit right at the start of the sentence: A · shi · ta.',
  },
  'w-kyo': {
    wordId: 'w-kyo',
    tier: 'core',
    roleTag: 'Time · Today',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'ラーメン を たべます。',
    afterBlankRomaji: 'rāmen o tabemasu.',
    fullSentenceJp: 'きょう ラーメン を たべます。',
    fullSentenceRomaji: 'Kyō rāmen o tabemasu.',
    fullSentenceEnglish: 'Today I eat ramen.',
    usageTip: 'One smooth long syllable: Kyō ("today").',
  },
  'w-ima': {
    wordId: 'w-ima',
    tier: 'core',
    roleTag: 'Time · Now',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'なんじ です か？',
    afterBlankRomaji: 'nanji desu ka?',
    fullSentenceJp: 'いま なんじ です か？',
    fullSentenceRomaji: 'Ima nanji desu ka?',
    fullSentenceEnglish: 'What time is it now?',
    usageTip: 'Short 2-beat time anchor: I · ma ("now").',
  },

  // ---------------- UNIT 9 ----------------
  'w-ikimasu': {
    wordId: 'w-ikimasu',
    tier: 'hard',
    roleTag: 'Verb · Travel',
    beforeBlankJp: 'えき へ',
    beforeBlankRomaji: 'Eki e',
    afterBlankJp: '。',
    afterBlankRomaji: '.',
    fullSentenceJp: 'えき へ いきます。',
    fullSentenceRomaji: 'Eki e ikimasu.',
    fullSentenceEnglish: 'I go to the station.',
    usageTip: 'Direction particle へ (e) + いきます (ikimasu) = "go to".',
  },
  'w-kimasu': {
    wordId: 'w-kimasu',
    tier: 'hard',
    roleTag: 'Verb · Travel',
    beforeBlankJp: 'でんしゃ が',
    beforeBlankRomaji: 'Densha ga',
    afterBlankJp: '。',
    afterBlankRomaji: '.',
    fullSentenceJp: 'でんしゃ が きます。',
    fullSentenceRomaji: 'Densha ga kimasu.',
    fullSentenceEnglish: 'The train is coming.',
    usageTip: 'KI-masu ("come") vs I-ki-masu ("go").',
  },
  'w-densha': {
    wordId: 'w-densha',
    tier: 'hard',
    roleTag: 'Transport · Noun',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'で いきます。',
    afterBlankRomaji: 'de ikimasu.',
    fullSentenceJp: 'でんしゃ で いきます。',
    fullSentenceRomaji: 'Densha de ikimasu.',
    fullSentenceEnglish: 'I go by train.',
    usageTip: 'Pair with で (de) to say "by train": Den · sha.',
  },
  'w-kuko': {
    wordId: 'w-kuko',
    tier: 'hard',
    roleTag: 'Place · Long vowel',
    beforeBlankJp: 'あした',
    beforeBlankRomaji: 'Ashita',
    afterBlankJp: 'へ いきます。',
    afterBlankRomaji: 'e ikimasu.',
    fullSentenceJp: 'あした くうこう へ いきます。',
    fullSentenceRomaji: 'Ashita kūkō e ikimasu.',
    fullSentenceEnglish: 'Tomorrow I go to the airport.',
    usageTip: 'Two stretched vowels: Kū · kō ("airport").',
  },

  // ---------------- UNIT 10 ----------------
  'w-arigato-gozaimasu': {
    wordId: 'w-arigato-gozaimasu',
    tier: 'hard',
    roleTag: 'Formal gratitude',
    beforeBlankJp: 'はい、',
    beforeBlankRomaji: 'Hai,',
    afterBlankJp: '！',
    afterBlankRomaji: '!',
    fullSentenceJp: 'はい、ありがとうございます！',
    fullSentenceRomaji: 'Hai, arigatō gozaimasu!',
    fullSentenceEnglish: 'Yes, thank you very much!',
    usageTip: 'Polite full thank-you for staff, teachers, and hosts.',
  },
  'w-tomodachi': {
    wordId: 'w-tomodachi',
    tier: 'hard',
    roleTag: 'People · 4 beats',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'と いきます。',
    afterBlankRomaji: 'to ikimasu.',
    fullSentenceJp: 'ともだち と いきます。',
    fullSentenceRomaji: 'Tomodachi to ikimasu.',
    fullSentenceEnglish: 'I go with a friend.',
    usageTip: '4 crisp beats: To · mo · da · chi.',
  },
  'w-tanoshii': {
    wordId: 'w-tanoshii',
    tier: 'hard',
    roleTag: 'Adjective · Feeling',
    beforeBlankJp: 'にほん は',
    beforeBlankRomaji: 'Nihon wa',
    afterBlankJp: 'です！',
    afterBlankRomaji: 'desu!',
    fullSentenceJp: 'にほん は たのしい です！',
    fullSentenceRomaji: 'Nihon wa tanoshii desu!',
    fullSentenceEnglish: 'Japan is fun!',
    usageTip: 'Expresses enjoyment: Ta · no · shii.',
  },
  'w-atsui': {
    wordId: 'w-atsui',
    tier: 'hard',
    roleTag: 'Adjective · Weather',
    beforeBlankJp: 'きょう は',
    beforeBlankRomaji: 'Kyō wa',
    afterBlankJp: 'です ね。',
    afterBlankRomaji: 'desu ne.',
    fullSentenceJp: 'きょう は あつい です ね。',
    fullSentenceRomaji: 'Kyō wa atsui desu ne.',
    fullSentenceEnglish: 'Today is hot, isn’t it?',
    usageTip: 'Works for hot weather and hot drinks: A · tsu · i.',
  },
};

export function getWordDifficultyTier(wordId: string): WordDifficultyTier {
  return WORD_SENTENCE_CUES[wordId]?.tier ?? 'core';
}

export function getWordSentenceCue(word: AdaptiveWordItem): WordSentenceCue {
  const existing = WORD_SENTENCE_CUES[word.id];
  if (existing) return existing;
  return {
    wordId: word.id,
    tier: 'core',
    roleTag: 'Core word',
    beforeBlankJp: '',
    beforeBlankRomaji: '',
    afterBlankJp: 'です。',
    afterBlankRomaji: 'desu.',
    fullSentenceJp: `${word.japanese} です。`,
    fullSentenceRomaji: `${word.romaji} desu.`,
    fullSentenceEnglish: `It is ${word.english.toLowerCase()}.`,
    usageTip: `Remember ${word.japanese} (${word.romaji}) = ${word.english}.`,
  };
}

/**
 * Computes an honest 0–3 mastery stage for any learned curriculum word from
 * persistent profile mastery + Shared Learner Intelligence + live session hits/misses.
 */
export function computeWordMasteryStage(params: {
  wordId: string;
  masteredWordIds: readonly string[];
  intelligence?: LearnerIntelligenceProfile;
  sessionHits?: Record<string, number>;
  sessionMisses?: Record<string, number>;
}): WordMasteryStage {
  const { wordId, masteredWordIds, intelligence } = params;
  const hits = params.sessionHits?.[wordId] || 0;
  const misses = params.sessionMisses?.[wordId] || 0;
  const mem = intelligence?.knowledgeMemory?.[wordId];

  // Active struggle in current session drops effective mastery until repaired
  if (misses > hits) {
    return hits > 0 ? 1 : 0;
  }

  const isExplicitlyMastered = masteredWordIds.includes(wordId);
  const intelMastered =
    mem &&
    (mem.masteryStatus === 'durable_mastery' ||
      mem.masteryStatus === 'reliable' ||
      (mem.production.independentSuccesses >= 1 &&
        mem.retention.retrievability >= 0.72));

  if (
    (isExplicitlyMastered && (!mem || mem.retention.retrievability >= 0.65)) ||
    intelMastered ||
    hits >= 2
  ) {
    return 3;
  }

  if (
    isExplicitlyMastered ||
    hits >= 1 ||
    (mem &&
      (mem.production.successes >= 1 ||
        mem.recall.successes >= 1 ||
        mem.understanding.successes >= 1))
  ) {
    return 2;
  }

  if (mem && mem.recognition.successes >= 1) {
    return 1;
  }

  return 0;
}

/**
 * Ranks all unlocked/learned words with a STRICT HARD-FIRST SENTENCE-PRIORITY ENGINE:
 *   1. Struggling / missed / fading FSRS words (always rescued first!)
 *   2. Unmastered HARD (Tier 3) sentence-building words (verbs, questions, polite glue, adjectives, pointers)
 *   3. Unmastered CORE (Tier 2) native words
 *   4. Unmastered EASY (Tier 1) loanwords & greetings
 *   5. Already-mastered words (lowest FSRS retrievability & hard words first for maintenance)
 */
export function rankUnlockedWordsHardFirst(params: {
  allWords: readonly AdaptiveWordItem[];
  unlockedUnitNumbers: readonly number[];
  masteredWordIds: readonly string[];
  intelligence?: LearnerIntelligenceProfile;
  sessionHits?: Record<string, number>;
  sessionMisses?: Record<string, number>;
}): RankedMasteryWord[] {
  const allowedSet = new Set(
    params.unlockedUnitNumbers.length > 0 ? params.unlockedUnitNumbers : [1]
  );
  const maxUnlocked = Math.max(...Array.from(allowedSet));

  const unlockedWords = params.allWords.filter((w) =>
    allowedSet.has(w.unitNumber || 1)
  );
  const pool =
    unlockedWords.length > 0
      ? unlockedWords
      : params.allWords.filter((w) => (w.unitNumber || 1) === 1);

  const ranked: RankedMasteryWord[] = pool.map((word) => {
    const cue = getWordSentenceCue(word);
    const tier = cue.tier;
    const mem = params.intelligence?.knowledgeMemory?.[word.id];
    const hits = params.sessionHits?.[word.id] || 0;
    const misses = params.sessionMisses?.[word.id] || 0;
    const masteryStage = computeWordMasteryStage({
      wordId: word.id,
      masteredWordIds: params.masteredWordIds,
      intelligence: params.intelligence,
      sessionHits: params.sessionHits,
      sessionMisses: params.sessionMisses,
    });

    const isMastered = masteryStage === 3;
    const isFading = Boolean(
      mem &&
        (mem.retention.retrievability < 0.72 ||
          mem.masteryStatus === 'fragile')
    );
    const isStruggling = misses > hits || Boolean(mem && mem.masteryStatus === 'fragile');

    // Compute clear deterministic priority score (higher = surfaced FIRST)
    let score = 0;
    let reason = '';

    if (isStruggling) {
      score += 500 + misses * 40;
      reason = `Needs repair · Unit ${word.unitNumber}`;
    } else if (isFading) {
      score += 420 + Math.round((1 - (mem?.retention.retrievability ?? 0.5)) * 60);
      reason = `Fading memory · Unit ${word.unitNumber}`;
    } else if (!isMastered) {
      // Unmastered words: HARD sentence builders jump straight to the front!
      if (tier === 'hard') {
        score += 320;
        reason = `Hard sentence word · Unit ${word.unitNumber}`;
      } else if (tier === 'core') {
        score += 210;
        reason = `Core word · Unit ${word.unitNumber}`;
      } else {
        score += 110;
        reason = `Quick mastery · Unit ${word.unitNumber}`;
      }
      // Stage 0/1 comes slightly ahead of Stage 2 so everything levels up together
      score += (2 - masteryStage) * 12;
    } else {
      // Mastered maintenance: still prefer Hard words & lower retrievability
      const retPenalty = Math.round((1 - (mem?.retention.retrievability ?? 0.9)) * 40);
      score += (tier === 'hard' ? 60 : tier === 'core' ? 35 : 15) + retPenalty;
      reason = `Mastered refresh · Unit ${word.unitNumber}`;
    }

    // Earlier-unit spiral bonus when 2+ units are unlocked (keeps older words sharp!)
    if (maxUnlocked >= 2 && (word.unitNumber || 1) < maxUnlocked && !isMastered) {
      score += 25;
      if (!isStruggling && !isFading && tier === 'hard') {
        reason = `Earlier hard word · Unit ${word.unitNumber}`;
      }
    }

    // Slight penalty for words already nailed in this exact session so the sprint rotates cleanly
    score -= hits * 28;

    return {
      word,
      tier,
      roleTag: cue.roleTag,
      masteryStage,
      isMastered,
      isStruggling,
      isFading,
      priorityScore: score,
      priorityReason: reason,
      sentenceCue: cue,
    };
  });

  return ranked.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    return a.word.unitNumber - b.word.unitNumber || a.word.id.localeCompare(b.word.id);
  });
}

/**
 * Computes honest Learned Words Mastery progress for the Practice Hub header.
 */
export function computeLearnedMasterySummary(
  rankedWords: readonly RankedMasteryWord[]
): LearnedMasterySummary {
  const totalLearnedWords = rankedWords.length;
  const masteredCount = rankedWords.filter((w) => w.isMastered).length;
  const remainingCount = Math.max(0, totalLearnedWords - masteredCount);
  const hardTotalCount = rankedWords.filter((w) => w.tier === 'hard').length;
  const hardRemainingCount = rankedWords.filter(
    (w) => w.tier === 'hard' && !w.isMastered
  ).length;
  const masteryPercent =
    totalLearnedWords > 0
      ? Math.round((masteredCount / totalLearnedWords) * 100)
      : 0;

  return {
    totalLearnedWords,
    masteredCount,
    remainingCount,
    hardRemainingCount,
    hardTotalCount,
    masteryPercent,
  };
}

/**
 * Builds a punchy 5-round Hard-First Mastery Sprint!
 * - Always leads with struggling / fading / HARD sentence-building words first.
 * - Supports optional `focusWordId` (from "Drill Now" in Word Mastery Vault) as Round 1.
 * - Varies challenge kinds across the 5 rounds (Sentence Recall -> Sentence Recall -> Audio Sentence -> Sentence Recall -> Audio Sentence)
 *   so every round tests real sentence-context recall, never boring passive easy-word flashcards!
 */
export function buildMasterySprintDeck(params: {
  rankedWords: readonly RankedMasteryWord[];
  unlockedUnitNumbers: readonly number[];
  focusWordId?: string | null;
  deckSize?: number;
  excludeWordIds?: readonly string[];
  rng?: () => number;
}): MasterySprintCard[] {
  const totalRounds = Math.max(1, params.deckSize ?? 5);
  const rng = params.rng || Math.random;
  if (params.rankedWords.length === 0) return [];

  const excluded = new Set(params.excludeWordIds || []);
  const selected: RankedMasteryWord[] = [];

  // 1. Optional pinned focus word (from "Drill Now" button in Mastery Vault)
  if (params.focusWordId) {
    const pinned = params.rankedWords.find(
      (r) => r.word.id === params.focusWordId
    );
    if (pinned) {
      selected.push(pinned);
    }
  }

  // 2. Fill remaining slots from highest-priority hard/unmastered words first
  const primaryPool = params.rankedWords.filter(
    (r) => !selected.some((s) => s.word.id === r.word.id) && !excluded.has(r.word.id)
  );
  for (const candidate of primaryPool) {
    if (selected.length >= totalRounds) break;
    selected.push(candidate);
  }

  // 3. If unlocked pool has fewer than 5 unique words (e.g., brand-new Unit 1 learner with 4 words),
  //    wrap smoothly without putting the exact same word back-to-back!
  const fallbackPool = params.rankedWords.filter(
    (r) => !selected.some((s) => s.word.id === r.word.id)
  );
  for (const candidate of fallbackPool) {
    if (selected.length >= totalRounds) break;
    selected.push(candidate);
  }

  let wrapCursor = 0;
  while (selected.length < totalRounds && params.rankedWords.length > 0) {
    const prevId = selected[selected.length - 1]?.word.id;
    const candidate =
      params.rankedWords.find(
        (r, idx) => idx >= wrapCursor && r.word.id !== prevId
      ) || params.rankedWords[0];
    selected.push(candidate);
    wrapCursor = (wrapCursor + 1) % params.rankedWords.length;
  }

  const unlockedNums =
    params.unlockedUnitNumbers.length > 0
      ? [...params.unlockedUnitNumbers]
      : [1];

  return selected.slice(0, totalRounds).map((rankedWord, index) => {
    // Round 1 & 2 & 4: Sentence Gap Recall (active recall inside sentence!)
    // Round 3 & 5: Audio-in-Sentence Recall (ear + meaning in sentence!)
    const kind: SprintCardKind =
      index === 2 || index === 4 ? 'audio_sentence' : 'sentence_recall';

    const { hintSyllable, maskedPattern } = buildFirstSoundHint(rankedWord.word);
    const choices = buildActiveRecallChoices({
      targetWordId: rankedWord.word.id,
      unlockedUnitNumbers: unlockedNums,
      rng,
    });

    return {
      id: `sprint-${index + 1}-${rankedWord.word.id}`,
      roundNumber: index + 1,
      totalRounds: Math.min(totalRounds, selected.length),
      kind,
      rankedWord,
      hintSyllable,
      maskedPattern,
      choices,
    };
  });
}

/**
 * Builds a tactile 4-pair Speed Match board prioritizing HARD unmastered words
 * from the learner's unlocked units.
 */
export function buildSpeedMatchBoard(params: {
  rankedWords: readonly RankedMasteryWord[];
  previousBoardWordIds?: readonly string[];
  boardSize?: number;
  rng?: () => number;
}): SpeedMatchBoard {
  const rng = params.rng || Math.random;
  const size = Math.min(params.boardSize ?? 4, Math.max(2, params.rankedWords.length));
  const prevSet = new Set(params.previousBoardWordIds || []);

  // Prefer words not on the immediately previous board, still preserving hard-first priority
  const fresh = params.rankedWords.filter((r) => !prevSet.has(r.word.id));
  const picked: RankedMasteryWord[] = [];

  for (const item of fresh) {
    if (picked.length >= size) break;
    picked.push(item);
  }
  for (const item of params.rankedWords) {
    if (picked.length >= size) break;
    if (!picked.some((p) => p.word.id === item.word.id)) {
      picked.push(item);
    }
  }

  const pairs: SpeedMatchPair[] = picked.map((item) => ({
    wordId: item.word.id,
    japanese: item.word.japanese,
    romaji: item.word.romaji,
    english: item.word.english,
    roleTag: item.roleTag,
    tier: item.tier,
    unitNumber: item.word.unitNumber || 1,
  }));

  const leftItems = shuffleDeterministicOrRandom(pairs, rng);
  let rightItems = shuffleDeterministicOrRandom(pairs, rng);

  // Avoid trivial identical top-to-bottom alignment when 3+ pairs exist
  if (
    rightItems.length >= 3 &&
    rightItems.every((r, idx) => r.wordId === leftItems[idx]?.wordId)
  ) {
    rightItems = [...rightItems.slice(1), rightItems[0]];
  }

  return {
    id: `match-${pairs.map((p) => p.wordId).join('-')}`,
    leftItems,
    rightItems,
    hardCount: pairs.filter((p) => p.tier === 'hard').length,
  };
}

/**
 * Returns eligible Tokyo Story Remix scenes sorted HARD-WORD FIRST
 * (and unmastered first!), so Story Cloze drills hard sentence glue instead of easy nouns.
 */
export function getHardFirstStoryRemixes(params: {
  unlockedUnitNumbers: readonly number[];
  masteredWordIds: readonly string[];
}): StoryRemixChallenge[] {
  const allowedSet = new Set(
    params.unlockedUnitNumbers.length > 0 ? params.unlockedUnitNumbers : [1]
  );
  const maxUnlocked = Math.max(...Array.from(allowedSet));
  const masteredSet = new Set(params.masteredWordIds);

  const eligible = STORY_REMIX_CATALOG.filter(
    (s) =>
      s.minUnitNumber <= maxUnlocked &&
      s.usedUnits.every((u) => allowedSet.has(u))
  );

  const pool =
    eligible.length > 0
      ? eligible
      : STORY_REMIX_CATALOG.filter((s) => s.minUnitNumber === 1);

  return [...pool].sort((a, b) => {
    const aUnmastered = masteredSet.has(a.blankWordId) ? 0 : 1;
    const bUnmastered = masteredSet.has(b.blankWordId) ? 0 : 1;
    if (aUnmastered !== bUnmastered) return bUnmastered - aUnmastered;

    const tierScore = (id: string) => {
      const t = getWordDifficultyTier(id);
      return t === 'hard' ? 3 : t === 'core' ? 2 : 1;
    };
    const aTier = tierScore(a.blankWordId);
    const bTier = tierScore(b.blankWordId);
    if (aTier !== bTier) return bTier - aTier;

    // Prefer earlier-unit spiral recall when 2+ units unlocked
    const aEarlier = maxUnlocked >= 2 && a.blankFromUnit < maxUnlocked ? 1 : 0;
    const bEarlier = maxUnlocked >= 2 && b.blankFromUnit < maxUnlocked ? 1 : 0;
    if (aEarlier !== bEarlier) return bEarlier - aEarlier;

    return b.minUnitNumber - a.minUnitNumber || a.id.localeCompare(b.id);
  });
}

export function getAllCurriculumWords(): AdaptiveWordItem[] {
  return JAPANESE_UNITS.flatMap((u) =>
    u.wordsTaught.map((w) => ({
      ...w,
      unitNumber: u.unitNumber,
      unitTitle: u.title,
    }))
  );
}
