import { JapaneseUnit, PlayableStep } from '../data/languageCatalog';

export type SemanticCategory =
  | 'greeting'
  | 'drink'
  | 'food'
  | 'courtesy'
  | 'response'
  | 'demonstrative'
  | 'adjective'
  | 'place'
  | 'question_location'
  | 'pronoun'
  | 'copula_statement'
  | 'phrase_order'
  | 'phrase_pair'
  | 'verb'
  | 'time'
  | 'transport'
  | 'connector';

export interface SemanticLexiconEntry {
  id: string;
  japanese: string;
  romaji: string;
  english: string;
  category: SemanticCategory;
  /** Optional short nuance tag shown after checking */
  nuance?: string;
}

export interface AdaptiveMcqOption {
  id: string;
  label: string;
  sublabel?: string;
  revealAfterCheck: string;
  audioPreview?: string;
  isCorrect: boolean;
  category: SemanticCategory;
  /** Underlying Japanese & English metadata for contrastive feedback */
  japanese: string;
  romaji: string;
  english: string;
}

/**
 * Curated Japanese semantic confusable lexicon covering every curriculum word
 * plus high-value, natural same-category distractors (never random or obviously odd).
 */
export const SEMANTIC_LEXICON: SemanticLexiconEntry[] = [
  // ---- GREETINGS ----
  { id: 'lex-konnichiwa', japanese: 'こんにちは', romaji: 'Konnichiwa', english: 'Hello', category: 'greeting', nuance: 'daytime greeting' },
  { id: 'lex-ohayo', japanese: 'おはよう', romaji: 'Ohayō', english: 'Good morning', category: 'greeting', nuance: 'morning greeting' },
  { id: 'lex-konbanwa', japanese: 'こんばんは', romaji: 'Konbanwa', english: 'Good evening', category: 'greeting', nuance: 'evening greeting' },
  { id: 'lex-sayonara', japanese: 'さようなら', romaji: 'Sayōnara', english: 'Goodbye', category: 'greeting', nuance: 'farewell' },
  { id: 'lex-oyasumi', japanese: 'おやすみ', romaji: 'Oyasumi', english: 'Good night', category: 'greeting', nuance: 'bedtime greeting' },
  { id: 'lex-mata-ne', japanese: 'またね', romaji: 'Mata ne', english: 'See you later', category: 'greeting', nuance: 'casual farewell' },

  // ---- DRINKS (kept same-script / same-domain so choices are genuinely testing recall) ----
  { id: 'lex-mizu', japanese: 'みず', romaji: 'Mizu', english: 'Water', category: 'drink' },
  { id: 'lex-ocha', japanese: 'おちゃ', romaji: 'Ocha', english: 'Green tea', category: 'drink' },
  { id: 'lex-kohi', japanese: 'コーヒー', romaji: 'Kōhī', english: 'Coffee', category: 'drink' },
  { id: 'lex-kocha', japanese: 'こうちゃ', romaji: 'Kōcha', english: 'Black tea', category: 'drink' },
  { id: 'lex-gyunyu', japanese: 'ぎゅうにゅう', romaji: 'Gyūnyū', english: 'Milk', category: 'drink' },
  { id: 'lex-jusu', japanese: 'ジュース', romaji: 'Jūsu', english: 'Juice', category: 'drink' },
  { id: 'lex-osake', japanese: 'おさけ', romaji: 'Osake', english: 'Sake / Rice wine', category: 'drink' },
  { id: 'lex-biiru', japanese: 'ビール', romaji: 'Bīru', english: 'Beer', category: 'drink' },

  // ---- FOOD ----
  { id: 'lex-pan', japanese: 'パン', romaji: 'Pan', english: 'Bread', category: 'food' },
  { id: 'lex-gohan', japanese: 'ごはん', romaji: 'Gohan', english: 'Rice / Meal', category: 'food' },
  { id: 'lex-ramen', japanese: 'ラーメン', romaji: 'Rāmen', english: 'Ramen', category: 'food' },
  { id: 'lex-sushi', japanese: 'すし', romaji: 'Sushi', english: 'Sushi', category: 'food' },
  { id: 'lex-keki', japanese: 'ケーキ', romaji: 'Kēki', english: 'Cake', category: 'food' },
  { id: 'lex-tamago', japanese: 'たまご', romaji: 'Tamago', english: 'Egg', category: 'food' },
  { id: 'lex-sarada', japanese: 'サラダ', romaji: 'Sarada', english: 'Salad', category: 'food' },

  // ---- POLITE COURTESY & COUNTER EXPRESSIONS ----
  { id: 'lex-kudasai', japanese: 'ください', romaji: 'Kudasai', english: 'Please', category: 'courtesy', nuance: 'asking for an item' },
  { id: 'lex-arigato', japanese: 'ありがとう', romaji: 'Arigatō', english: 'Thank you', category: 'courtesy', nuance: 'gratitude' },
  { id: 'lex-sumimasen', japanese: 'すみません', romaji: 'Sumimasen', english: 'Excuse me', category: 'courtesy', nuance: 'getting attention / sorry' },
  { id: 'lex-dozo', japanese: 'どうぞ', romaji: 'Dōzo', english: 'Here you go', category: 'courtesy', nuance: 'offering politely' },
  { id: 'lex-gomennasai', japanese: 'ごめんなさい', romaji: 'Gomen nasai', english: 'I am sorry', category: 'courtesy', nuance: 'apology' },
  { id: 'lex-onegaishimasu', japanese: 'おねがいします', romaji: 'Onegaishimasu', english: 'Please (service)', category: 'courtesy', nuance: 'polite request' },

  // ---- SHORT RESPONSES ----
  { id: 'lex-hai', japanese: 'はい', romaji: 'Hai', english: 'Yes', category: 'response' },
  { id: 'lex-iie', japanese: 'いいえ', romaji: 'Iie', english: 'No', category: 'response' },
  { id: 'lex-ee', japanese: 'ええ', romaji: 'Ee', english: 'Yeah / Right', category: 'response' },
  { id: 'lex-chotto', japanese: 'ちょっと', romaji: 'Chotto', english: 'A little / Wait', category: 'response' },
  { id: 'lex-daijobu', japanese: 'だいじょうぶ', romaji: 'Daijōbu', english: 'It is okay', category: 'response' },
  { id: 'lex-wakarimashita', japanese: 'わかりました', romaji: 'Wakarimashita', english: 'Understood', category: 'response' },

  // ---- DEMONSTRATIVES (Ko-So-A-Do family — classic JLPT confusables!) ----
  { id: 'lex-kore', japanese: 'これ', romaji: 'Kore', english: 'This one', category: 'demonstrative' },
  { id: 'lex-sore', japanese: 'それ', romaji: 'Sore', english: 'That one', category: 'demonstrative' },
  { id: 'lex-are', japanese: 'あれ', romaji: 'Are', english: 'That over there', category: 'demonstrative' },
  { id: 'lex-dore', japanese: 'どれ', romaji: 'Dore', english: 'Which one?', category: 'demonstrative' },
  { id: 'lex-koko', japanese: 'ここ', romaji: 'Koko', english: 'Here', category: 'demonstrative' },
  { id: 'lex-soko', japanese: 'そこ', romaji: 'Soko', english: 'There', category: 'demonstrative' },
  { id: 'lex-asoko', japanese: 'あそこ', romaji: 'Asoko', english: 'Over there', category: 'demonstrative' },

  // ---- QUESTION WORDS ----
  { id: 'lex-doko', japanese: 'どこ', romaji: 'Doko', english: 'Where?', category: 'question_location' },
  { id: 'lex-ikura', japanese: 'いくら', romaji: 'Ikura', english: 'How much?', category: 'question_location' },
  { id: 'lex-itsu', japanese: 'いつ', romaji: 'Itsu', english: 'When?', category: 'question_location' },
  { id: 'lex-nani', japanese: 'なに', romaji: 'Nani', english: 'What?', category: 'question_location' },
  { id: 'lex-dare', japanese: 'だれ', romaji: 'Dare', english: 'Who?', category: 'question_location' },
  { id: 'lex-dore-q', japanese: 'どれ', romaji: 'Dore', english: 'Which one?', category: 'question_location' },

  // ---- ADJECTIVES & FEELINGS ----
  { id: 'lex-oishii', japanese: 'おいしい', romaji: 'Oishii', english: 'Delicious', category: 'adjective' },
  { id: 'lex-yasui', japanese: 'やすい', romaji: 'Yasui', english: 'Cheap', category: 'adjective' },
  { id: 'lex-takai', japanese: 'たかい', romaji: 'Takai', english: 'Expensive', category: 'adjective' },
  { id: 'lex-suki', japanese: 'すき', romaji: 'Suki', english: 'Like', category: 'adjective' },
  { id: 'lex-ii', japanese: 'いい', romaji: 'Ii', english: 'Good', category: 'adjective' },
  { id: 'lex-atsui', japanese: 'あつい', romaji: 'Atsui', english: 'Hot', category: 'adjective' },
  { id: 'lex-tsumetai', japanese: 'つめたい', romaji: 'Tsumetai', english: 'Cold (drink)', category: 'adjective' },
  { id: 'lex-tanoshii', japanese: 'たのしい', romaji: 'Tanoshii', english: 'Fun', category: 'adjective' },

  // ---- PLACES & TRAVEL ----
  { id: 'lex-eki', japanese: 'えき', romaji: 'Eki', english: 'Station', category: 'place' },
  { id: 'lex-hoteru', japanese: 'ホテル', romaji: 'Hoteru', english: 'Hotel', category: 'place' },
  { id: 'lex-nihon', japanese: 'にほん', romaji: 'Nihon', english: 'Japan', category: 'place' },
  { id: 'lex-kuko', japanese: 'くうこう', romaji: 'Kūkō', english: 'Airport', category: 'place' },
  { id: 'lex-mise', japanese: 'みせ', romaji: 'Mise', english: 'Shop / Store', category: 'place' },
  { id: 'lex-tokyo', japanese: 'とうきょう', romaji: 'Tōkyō', english: 'Tokyo', category: 'place' },
  { id: 'lex-kyoto', japanese: 'きょうと', romaji: 'Kyōto', english: 'Kyoto', category: 'place' },
  { id: 'lex-toire', japanese: 'トイレ', romaji: 'Toire', english: 'Restroom', category: 'place' },
  { id: 'lex-resutoran', japanese: 'レストラン', romaji: 'Resutoran', english: 'Restaurant', category: 'place' },

  // ---- PRONOUNS & PEOPLE ----
  { id: 'lex-watashi', japanese: 'わたし', romaji: 'Watashi', english: 'I / Me', category: 'pronoun' },
  { id: 'lex-anata', japanese: 'あなた', romaji: 'Anata', english: 'You', category: 'pronoun' },
  { id: 'lex-tomodachi', japanese: 'ともだち', romaji: 'Tomodachi', english: 'Friend', category: 'pronoun' },
  { id: 'lex-sensei', japanese: 'せんせい', romaji: 'Sensei', english: 'Teacher', category: 'pronoun' },
  { id: 'lex-minna', japanese: 'みんな', romaji: 'Minna', english: 'Everyone', category: 'pronoun' },

  // ---- COPULA & POLITE STATEMENTS ----
  { id: 'lex-desu', japanese: 'です', romaji: 'Desu', english: 'It is', category: 'copula_statement' },
  { id: 'lex-oishii-desu', japanese: 'おいしいです', romaji: 'Oishii desu', english: 'It is delicious', category: 'copula_statement' },
  { id: 'lex-ii-desu', japanese: 'いいです', romaji: 'Ii desu', english: 'It is good', category: 'copula_statement' },
  { id: 'lex-yasui-desu', japanese: 'やすいです', romaji: 'Yasui desu', english: 'It is cheap', category: 'copula_statement' },
  { id: 'lex-takai-desu', japanese: 'たかいです', romaji: 'Takai desu', english: 'It is expensive', category: 'copula_statement' },
  { id: 'lex-koko-desu', japanese: 'ここです', romaji: 'Koko desu', english: 'It is here', category: 'copula_statement' },
  { id: 'lex-suki-desu', japanese: 'すきです', romaji: 'Suki desu', english: 'I like it', category: 'copula_statement' },

  // ---- CONNECTED "AND" PAIRS ----
  { id: 'lex-mizu-to-kohi', japanese: 'みずとコーヒー', romaji: 'Mizu to kōhī', english: 'Water and coffee', category: 'phrase_pair' },
  { id: 'lex-ocha-to-pan', japanese: 'おちゃとパン', romaji: 'Ocha to pan', english: 'Green tea and bread', category: 'phrase_pair' },
  { id: 'lex-mizu-to-ocha', japanese: 'みずとおちゃ', romaji: 'Mizu to ocha', english: 'Water and green tea', category: 'phrase_pair' },
  { id: 'lex-kohi-to-pan', japanese: 'コーヒーとパン', romaji: 'Kōhī to pan', english: 'Coffee and bread', category: 'phrase_pair' },
  { id: 'lex-to', japanese: 'と', romaji: 'To', english: 'And', category: 'phrase_pair' },

  // ---- EXTRA POLITE COURTESY & ADJECTIVES (Unit 10) ----
  { id: 'lex-arigato-gozaimasu', japanese: 'ありがとうございます', romaji: 'Arigatō gozaimasu', english: 'Thank you very much', category: 'courtesy', nuance: 'formal gratitude' },
  { id: 'lex-samui', japanese: 'さむい', romaji: 'Samui', english: 'Cold (weather)', category: 'adjective' },
  { id: 'lex-ureshii', japanese: 'うれしい', romaji: 'Ureshii', english: 'Happy', category: 'adjective' },
  { id: 'lex-isogashii', japanese: 'いそがしい', romaji: 'Isogashii', english: 'Busy', category: 'adjective' },

  // ---- EVERYDAY VERBS (Units 7 & 9 — polite -masu forms) ----
  { id: 'lex-tabemasu', japanese: 'たべます', romaji: 'Tabemasu', english: 'Eat', category: 'verb' },
  { id: 'lex-nomimasu', japanese: 'のみます', romaji: 'Nomimasu', english: 'Drink', category: 'verb' },
  { id: 'lex-ikimasu', japanese: 'いきます', romaji: 'Ikimasu', english: 'Go', category: 'verb' },
  { id: 'lex-kimasu', japanese: 'きます', romaji: 'Kimasu', english: 'Come', category: 'verb' },
  { id: 'lex-mimasu', japanese: 'みます', romaji: 'Mimasu', english: 'See / Watch', category: 'verb' },
  { id: 'lex-kaimasu', japanese: 'かいます', romaji: 'Kaimasu', english: 'Buy', category: 'verb' },
  { id: 'lex-yomimasu', japanese: 'よみます', romaji: 'Yomimasu', english: 'Read', category: 'verb' },
  { id: 'lex-hanashimasu', japanese: 'はなします', romaji: 'Hanashimasu', english: 'Speak', category: 'verb' },

  // ---- TIME & SCHEDULE (Unit 8) ----
  { id: 'lex-ima', japanese: 'いま', romaji: 'Ima', english: 'Now', category: 'time' },
  { id: 'lex-kyo', japanese: 'きょう', romaji: 'Kyō', english: 'Today', category: 'time' },
  { id: 'lex-ashita', japanese: 'あした', romaji: 'Ashita', english: 'Tomorrow', category: 'time' },
  { id: 'lex-kino', japanese: 'きのう', romaji: 'Kinō', english: 'Yesterday', category: 'time' },
  { id: 'lex-mainichi', japanese: 'まいにち', romaji: 'Mainichi', english: 'Every day', category: 'time' },
  { id: 'lex-asa', japanese: 'あさ', romaji: 'Asa', english: 'Morning', category: 'time' },
  { id: 'lex-yoru', japanese: 'よる', romaji: 'Yoru', english: 'Night', category: 'time' },
  { id: 'lex-nanji', japanese: 'なんじ', romaji: 'Nanji', english: 'What time?', category: 'question_location' },

  // ---- TRANSPORT & GETTING AROUND (Unit 9) ----
  { id: 'lex-densha', japanese: 'でんしゃ', romaji: 'Densha', english: 'Train', category: 'transport' },
  { id: 'lex-chikatetsu', japanese: 'ちかてつ', romaji: 'Chikatetsu', english: 'Subway', category: 'transport' },
  { id: 'lex-jitensha', japanese: 'じてんしゃ', romaji: 'Jitensha', english: 'Bicycle', category: 'transport' },
  { id: 'lex-hikoki', japanese: 'ひこうき', romaji: 'Hikōki', english: 'Airplane', category: 'transport' },
  { id: 'lex-basu', japanese: 'バス', romaji: 'Basu', english: 'Bus', category: 'transport' },
  { id: 'lex-takushii', japanese: 'タクシー', romaji: 'Takushī', english: 'Taxi', category: 'transport' },
];

/**
 * Cryptographically strong (or injected PRNG for tests) float in [0, 1).
 */
export function getRandomUnitFloat(rng?: () => number): number {
  if (rng) return rng();
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

/**
 * True unbiased Fisher-Yates shuffle returning a new array.
 */
export function shuffleArrayTrulyRandom<T>(items: readonly T[], rng?: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(getRandomUnitFloat(rng) * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Shuffles sentence word tiles truly randomly while guaranteeing the tiles
 * NEVER start in the exact pre-solved sequence.
 */
export function shuffleTilesTrulyRandom<T extends { id: string }>(
  tiles: readonly T[],
  correctIds: readonly string[],
  rng?: () => number
): T[] {
  if (tiles.length <= 1) return [...tiles];
  const solvedKey = correctIds.join(',');

  for (let attempt = 0; attempt < 8; attempt++) {
    const shuffled = shuffleArrayTrulyRandom(tiles, rng);
    const prefixKey = shuffled
      .slice(0, correctIds.length)
      .map((t) => t.id)
      .join(',');
    if (prefixKey !== solvedKey) {
      return shuffled;
    }
  }

  // Deterministic fallback swap if all random draws hit the solved prefix
  const fallback = shuffleArrayTrulyRandom(tiles, rng);
  const first = fallback[0];
  fallback[0] = fallback[fallback.length - 1];
  fallback[fallback.length - 1] = first;
  return fallback;
}

/**
 * Shuffles the right-column Japanese match cards so they are truly randomized
 * AND guaranteed not to sit directly across from their own English match (derangement).
 */
export function shuffleMatchPairsDerangement<T extends { id: string }>(
  pairs: readonly T[],
  rng?: () => number
): T[] {
  if (pairs.length <= 1) return [...pairs];

  for (let attempt = 0; attempt < 16; attempt++) {
    const shuffled = shuffleArrayTrulyRandom(pairs, rng);
    const hasFixedPoint = shuffled.some((item, idx) => item.id === pairs[idx].id);
    if (!hasFixedPoint) return shuffled;
  }

  // Guaranteed cyclic derangement fallback
  const rotated = [...pairs.slice(1), pairs[0]];
  return rotated;
}

function normalizeLookup(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/[？?！!。、.\s]/g, '');
}

/**
 * Detects whether a Japanese string is predominantly Katakana (loanwords like コーヒー / ホテル).
 * Prevents mixing an obvious loanword into a pure Hiragana MCQ when asking for a Hiragana word!
 */
function isKatakanaWord(jp: string): boolean {
  const cleaned = jp.replace(/[\s・ー]/g, '');
  if (!cleaned) return false;
  let kataCount = 0;
  for (const ch of cleaned) {
    const code = ch.charCodeAt(0);
    if (code >= 0x30a0 && code <= 0x30ff) kataCount++;
  }
  return kataCount / cleaned.length >= 0.7;
}

/**
 * Resolves a curriculum word/phrase to its semantic category entry.
 */
export function findLexiconEntry(
  japanese: string,
  english?: string
): SemanticLexiconEntry | null {
  const normJp = normalizeLookup(japanese);
  const exactJp = SEMANTIC_LEXICON.find(
    (entry) => normalizeLookup(entry.japanese) === normJp
  );
  if (exactJp) return exactJp;

  if (english) {
    const normEn = normalizeLookup(english);
    const exactEn = SEMANTIC_LEXICON.find(
      (entry) => normalizeLookup(entry.english) === normEn
    );
    if (exactEn) return exactEn;
  }

  return null;
}

const RELATED_FALLBACK_CATEGORIES: Record<SemanticCategory, SemanticCategory[]> = {
  greeting: ['courtesy', 'response'],
  drink: ['food'],
  food: ['drink'],
  courtesy: ['greeting', 'response'],
  response: ['courtesy', 'greeting'],
  demonstrative: ['question_location'],
  question_location: ['demonstrative'],
  adjective: ['copula_statement'],
  place: ['demonstrative'],
  pronoun: ['demonstrative', 'response'],
  copula_statement: ['adjective', 'courtesy'],
  phrase_order: ['phrase_pair', 'copula_statement'],
  phrase_pair: ['phrase_order', 'drink'],
  verb: ['courtesy', 'adjective'],
  time: ['question_location', 'demonstrative'],
  transport: ['place'],
  connector: ['courtesy', 'copula_statement'],
};

/**
 * Generates 3 semantically coherent, non-obvious distractors from the SAME category
 * (and matching script/length profile when asking in Japanese), then performs a true
 * Fisher-Yates shuffle across all 4 positions!
 */
export function buildSmartRandomizedMcq(params: {
  targetJapanese: string;
  targetRomaji: string;
  targetEnglish: string;
  askInJapanese: boolean;
  /** Optional custom option id prefix */
  idPrefix?: string;
  rng?: () => number;
}): AdaptiveMcqOption[] {
  const {
    targetJapanese,
    targetRomaji,
    targetEnglish,
    askInJapanese,
    idPrefix = 'mcq',
    rng,
  } = params;

  const targetEntry = findLexiconEntry(targetJapanese, targetEnglish);
  const category: SemanticCategory = targetEntry?.category || 'courtesy';
  const targetNormJp = normalizeLookup(targetJapanese);
  const targetNormEn = normalizeLookup(targetEnglish);
  const targetIsKata = isKatakanaWord(targetJapanese);

  // 1. Primary pool: exact same semantic category, excluding the target and polite/plain prefix variants (e.g. ありがとう vs ありがとうございます)
  const isOverlappingVariant = (item: SemanticLexiconEntry): boolean => {
    const candJp = normalizeLookup(item.japanese);
    const candEn = normalizeLookup(item.english);
    if (candJp === targetNormJp || candEn === targetNormEn) return true;
    if (
      Math.min(candJp.length, targetNormJp.length) >= 4 &&
      (candJp.startsWith(targetNormJp) || targetNormJp.startsWith(candJp))
    ) {
      return true;
    }
    if (
      Math.min(candEn.length, targetNormEn.length) >= 5 &&
      (candEn.startsWith(targetNormEn) || targetNormEn.startsWith(candEn))
    ) {
      return true;
    }
    return false;
  };

  const primaryPool = SEMANTIC_LEXICON.filter(
    (item) => item.category === category && !isOverlappingVariant(item)
  );

  // When quizzing Japanese forms (EN -> JP), prefer same script (Hiragana with Hiragana, Katakana with Katakana)
  // so learners can't eliminate choices purely by spotting a Katakana loanword like コーヒー!
  let prioritizedPrimary = primaryPool;
  if (askInJapanese) {
    const sameScript = primaryPool.filter(
      (item) => isKatakanaWord(item.japanese) === targetIsKata
    );
    const otherScript = primaryPool.filter(
      (item) => isKatakanaWord(item.japanese) !== targetIsKata
    );
    prioritizedPrimary = [
      ...shuffleArrayTrulyRandom(sameScript, rng),
      ...shuffleArrayTrulyRandom(otherScript, rng),
    ];
  } else {
    prioritizedPrimary = shuffleArrayTrulyRandom(primaryPool, rng);
  }

  const picked: SemanticLexiconEntry[] = [];
  const seenLabels = new Set<string>([
    normalizeLookup(askInJapanese ? targetJapanese : targetEnglish),
  ]);

  const tryAdd = (entry: SemanticLexiconEntry) => {
    if (picked.length >= 3) return;
    const labelKey = normalizeLookup(
      askInJapanese ? entry.japanese : entry.english
    );
    if (seenLabels.has(labelKey)) return;
    // Prevent leaking the English answer inside a distractor label
    if (
      !askInJapanese &&
      normalizeLookup(entry.english) === targetNormEn
    ) {
      return;
    }
    seenLabels.add(labelKey);
    picked.push(entry);
  };

  for (const item of prioritizedPrimary) {
    tryAdd(item);
  }

  // 2. If fewer than 3 same-category distractors exist, pull only from closely related grammatical families
  if (picked.length < 3) {
    const fallbackCats = RELATED_FALLBACK_CATEGORIES[category] || ['courtesy'];
    const fallbackPool = shuffleArrayTrulyRandom(
      SEMANTIC_LEXICON.filter(
        (item) =>
          fallbackCats.includes(item.category) &&
          normalizeLookup(item.japanese) !== targetNormJp &&
          normalizeLookup(item.english) !== targetNormEn
      ),
      rng
    );
    for (const item of fallbackPool) {
      tryAdd(item);
    }
  }

  const correctOption: AdaptiveMcqOption = {
    id: `${idPrefix}-correct-${targetNormJp}`,
    label: askInJapanese ? targetJapanese : targetEnglish,
    sublabel: askInJapanese ? targetRomaji : undefined,
    revealAfterCheck: askInJapanese
      ? targetEnglish
      : `${targetJapanese} (${targetRomaji}) = ${targetEnglish}`,
    audioPreview: targetJapanese,
    isCorrect: true,
    category,
    japanese: targetJapanese,
    romaji: targetRomaji,
    english: targetEnglish,
  };

  const distractorOptions: AdaptiveMcqOption[] = picked.slice(0, 3).map((d) => ({
    id: `${idPrefix}-dist-${d.id}`,
    label: askInJapanese ? d.japanese : d.english,
    sublabel: askInJapanese ? d.romaji : undefined,
    revealAfterCheck: askInJapanese
      ? d.english
      : `${d.japanese} (${d.romaji}) = ${d.english}`,
    audioPreview: d.japanese,
    isCorrect: false,
    category: d.category,
    japanese: d.japanese,
    romaji: d.romaji,
    english: d.english,
  }));

  // 3. True Fisher-Yates shuffle across all 4 slots so every slot (1, 2, 3, 4) has equal 25% probability!
  return shuffleArrayTrulyRandom([correctOption, ...distractorOptions], rng);
}

/**
 * Builds randomized, semantically coherent MCQ options directly from a Lesson `PlayableStep`.
 * Automatically detects direction (JP -> EN vs EN -> JP) and replaces any legacy mismatched distractors
 * with same-category plausible options, freshly shuffled on every load or retry!
 */
export function buildAdaptiveOptionsForStep(
  step: PlayableStep,
  rng?: () => number
): AdaptiveMcqOption[] {
  // Preserve and truly randomize curated Grammar Particle Cloze options (e.g. を / は / が / へ) WITH Romaji sublabels
  if (step.isParticleCloze && step.options && step.options.length >= 2) {
    const mapped: AdaptiveMcqOption[] = step.options.map((opt) => ({
      id: opt.id,
      label: opt.label,
      sublabel: opt.sublabel || opt.label,
      revealAfterCheck: opt.revealAfterCheck || opt.label,
      audioPreview: opt.audioPreview,
      isCorrect: opt.isCorrect,
      category: 'connector',
      japanese: opt.label,
      romaji: opt.sublabel || opt.label,
      english: opt.revealAfterCheck || opt.label,
    }));
    return shuffleArrayTrulyRandom(mapped, rng);
  }

  const promptHasJapanese = /[\u3040-\u30ff\u4e00-\u9faf]/.test(
    step.englishPrompt
  );
  // If prompt is Japanese (e.g. "こんにちは") or audio-only listening recall, options are English meanings.
  // If prompt is English (e.g. "Water"), options are Japanese words.
  const isAudioListening =
    step.stageBadge.toUpperCase().includes('LISTEN') ||
    step.id.includes('listen');
  const askInJapanese = !promptHasJapanese && !isAudioListening;

  // Derive the clean English meaning of the target
  const correctExisting = step.options?.find((o) => o.isCorrect);
  const cleanEnglish = askInJapanese
    ? step.englishPrompt
    : correctExisting?.label || step.englishPrompt;

  return buildSmartRandomizedMcq({
    targetJapanese: step.targetJapanese,
    targetRomaji: step.targetRomaji,
    targetEnglish: cleanEnglish,
    askInJapanese,
    idPrefix: step.id,
    rng,
  });
}

/**
 * Competitor-grade Contrastive Feedback (Busuu / Speak style):
 * When a learner picks a plausible wrong option, explicitly contrast what they chose
 * against the target word so the mistake instantly builds durable memory!
 */
export function buildContrastiveWrongFeedback(params: {
  chosenOption: AdaptiveMcqOption;
  correctOption: AdaptiveMcqOption;
}): string {
  const { chosenOption, correctOption } = params;
  if (
    chosenOption.category === 'connector' &&
    chosenOption.japanese.length <= 2
  ) {
    return `You picked ${chosenOption.japanese} (${chosenOption.revealAfterCheck}). Here you need ${correctOption.revealAfterCheck}.`;
  }
  return `You picked ${chosenOption.japanese} (${chosenOption.romaji} — ${chosenOption.english}). ${correctOption.japanese} (${correctOption.romaji}) means "${correctOption.english}".`;
}

/**
 * Creates a clean audio-only Listening Comprehension step (Duolingo / Speak style)
 * for a unit word so every lesson exercises Eyes + Ears + Sentence Building + Speaking.
 */
export function buildUnitListeningRecallStep(
  unit: JapaneseUnit,
  wordIndex = 1
): PlayableStep | null {
  const word = unit.wordsTaught[wordIndex] || unit.wordsTaught[0];
  if (!word) return null;

  return {
    id: `${unit.id}-listen-recall-${word.id}`,
    type: 'recall_pick',
    stageBadge: 'LISTEN & RECALL',
    difficultyTier: 'medium',
    instruction: 'Listen carefully — what did you hear?',
    englishPrompt: word.english,
    targetJapanese: word.japanese,
    targetRomaji: word.romaji,
    audioText: word.japanese,
    options: [
      {
        id: `listen-opt-${word.id}`,
        label: word.english,
        revealAfterCheck: `${word.japanese} (${word.romaji}) = ${word.english}`,
        audioPreview: word.japanese,
        isCorrect: true,
      },
    ],
    tipNote: `${word.japanese} (${word.romaji}) = ${word.english}`,
  };
}

export type WordMemoryStrength = 'new' | 'learning' | 'strong' | 'mastered';

export interface AdaptiveWordItem {
  id: string;
  english: string;
  japanese: string;
  romaji: string;
  unitNumber: number;
  unitTitle: string;
  syllableBreakdown?: string;
  memoryTip?: string;
}

/**
 * Computes a word's honest memory strength tier for adaptive scheduling & UI indicators.
 */
export function computeWordMemoryStrength(params: {
  wordId: string;
  masteredWordIds: readonly string[];
  sessionCorrectCounts: Record<string, number>;
  sessionMissCounts: Record<string, number>;
}): WordMemoryStrength {
  const { wordId, masteredWordIds, sessionCorrectCounts, sessionMissCounts } =
    params;
  const misses = sessionMissCounts[wordId] || 0;
  const hits = sessionCorrectCounts[wordId] || 0;

  if (misses > hits) return 'learning';
  if (masteredWordIds.includes(wordId) && hits >= 2 && misses === 0) {
    return 'mastered';
  }
  if (masteredWordIds.includes(wordId) || hits >= 1) {
    return 'strong';
  }
  return 'new';
}

/**
 * Smart Adaptive Practice Selector (Duolingo Birdbrain / Busuu Smart Review inspired):
 * Prioritizes:
 *   1. Recently missed words (spaced repair)
 *   2. Unmastered words from unlocked units (active acquisition)
 *   3. Random review of remaining words (long-term retention)
 * Guarantees the next word is NEVER the exact same word back-to-back and always randomizes within priority tiers.
 */
export function selectNextAdaptivePracticeWord(params: {
  allWords: readonly AdaptiveWordItem[];
  unlockedUnitNumbers: readonly number[];
  masteredWordIds: readonly string[];
  sessionCorrectCounts: Record<string, number>;
  sessionMissCounts: Record<string, number>;
  previousWordId?: string | null;
  focusMode: 'smart' | 'all';
  rng?: () => number;
}): AdaptiveWordItem {
  const {
    allWords,
    unlockedUnitNumbers,
    masteredWordIds,
    sessionCorrectCounts,
    sessionMissCounts,
    previousWordId,
    focusMode,
    rng,
  } = params;

  const eligible = allWords.filter((w) => w.id !== previousWordId);
  const pool = eligible.length > 0 ? eligible : [...allWords];

  if (focusMode === 'all') {
    const idx = Math.floor(getRandomUnitFloat(rng) * pool.length);
    return pool[idx] || allWords[0];
  }

  // Tier 1: Words missed more than answered correctly this session
  const missedWords = pool.filter(
    (w) => (sessionMissCounts[w.id] || 0) > (sessionCorrectCounts[w.id] || 0)
  );
  if (missedWords.length > 0) {
    return missedWords[Math.floor(getRandomUnitFloat(rng) * missedWords.length)];
  }

  // Tier 2: Unmastered words from currently unlocked units
  const unlockedActive = pool.filter(
    (w) =>
      unlockedUnitNumbers.includes(w.unitNumber) &&
      !masteredWordIds.includes(w.id)
  );
  if (unlockedActive.length > 0) {
    return unlockedActive[
      Math.floor(getRandomUnitFloat(rng) * unlockedActive.length)
    ];
  }

  // Tier 3: Any unmastered word across the curriculum
  const anyUnmastered = pool.filter((w) => !masteredWordIds.includes(w.id));
  if (anyUnmastered.length > 0) {
    return anyUnmastered[
      Math.floor(getRandomUnitFloat(rng) * anyUnmastered.length)
    ];
  }

  // Tier 4: Spaced refresh across all mastered words (lowest recent hits first)
  const sortedByLeastSeen = [...pool].sort(
    (a, b) => (sessionCorrectCounts[a.id] || 0) - (sessionCorrectCounts[b.id] || 0)
  );
  const topCandidates = sortedByLeastSeen.slice(0, Math.min(5, sortedByLeastSeen.length));
  return topCandidates[Math.floor(getRandomUnitFloat(rng) * topCandidates.length)];
}
