import { JAPANESE_UNITS } from '../data/languageCatalog';
import { DISCOVERY_VOCABULARY_CATALOG } from './sentenceFormationCatalog';

const JAPANESE_CHAR_REGEX = /[\u3040-\u30ff\u4e00-\u9faf]/;
const JAPANESE_RUN_REGEX = /[\u3040-\u30ff\u4e00-\u9fafー]+/g;

// Complete Hiragana + Katakana Modified Hepburn mapping (digraphs first, then single kana)
const DIGRAPH_MAP: Record<string, string> = {
  // Hiragana digraphs
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  // Katakana digraphs & modern loanword combinations
  キャ: 'kya', キュ: 'kyu', キョ: 'kyo',
  シャ: 'sha', シュ: 'shu', ショ: 'sho',
  チャ: 'cha', チュ: 'chu', チョ: 'cho',
  ニャ: 'nya', ニュ: 'nyu', ニョ: 'nyo',
  ヒャ: 'hya', ヒュ: 'hyu', ヒョ: 'hyo',
  ミャ: 'mya', ミュ: 'myu', ミョ: 'myo',
  リャ: 'rya', リュ: 'ryu', リョ: 'ryo',
  ギャ: 'gya', ギュ: 'gyu', ギョ: 'gyo',
  ジャ: 'ja', ジュ: 'ju', ジョ: 'jo',
  ビャ: 'bya', ビュ: 'byu', ビョ: 'byo',
  ピャ: 'pya', ピュ: 'pyu', ピョ: 'pyo',
  ティ: 'ti', ディ: 'di', ファ: 'fa', フィ: 'fi', フェ: 'fe', フォ: 'fo',
  ウィ: 'wi', ウェ: 'we', ウォ: 'wo', シェ: 'she', ジェ: 'je', チェ: 'che',
};

const KANA_MAP: Record<string, string> = {
  // Hiragana
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'o', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o',
  // Katakana
  ア: 'a', イ: 'i', ウ: 'u', エ: 'e', オ: 'o',
  カ: 'ka', キ: 'ki', ク: 'ku', ケ: 'ke', コ: 'ko',
  サ: 'sa', シ: 'shi', ス: 'su', セ: 'se', ソ: 'so',
  タ: 'ta', チ: 'chi', ツ: 'tsu', テ: 'te', ト: 'to',
  ナ: 'na', ニ: 'ni', ヌ: 'nu', ネ: 'ne', ノ: 'no',
  ハ: 'ha', ヒ: 'hi', フ: 'fu', ヘ: 'he', ホ: 'ho',
  マ: 'ma', ミ: 'mi', ム: 'mu', メ: 'me', モ: 'mo',
  ヤ: 'ya', ユ: 'yu', ヨ: 'yo',
  ラ: 'ra', リ: 'ri', ル: 'ru', レ: 're', ロ: 'ro',
  ワ: 'wa', ヲ: 'o', ン: 'n',
  ガ: 'ga', ギ: 'gi', グ: 'gu', ゲ: 'ge', ゴ: 'go',
  ザ: 'za', ジ: 'ji', ズ: 'zu', ゼ: 'ze', ゾ: 'zo',
  ダ: 'da', ヂ: 'ji', ヅ: 'zu', デ: 'de', ド: 'do',
  バ: 'ba', ビ: 'bi', ブ: 'bu', ベ: 'be', ボ: 'bo',
  パ: 'pa', ピ: 'pi', プ: 'pu', ペ: 'pe', ポ: 'po',
  ァ: 'a', ィ: 'i', ゥ: 'u', ェ: 'e', ォ: 'o',
};

const STANDALONE_PARTICLE_ROMAJI: Record<string, string> = {
  を: 'o',
  は: 'wa',
  が: 'ga',
  へ: 'e',
  と: 'to',
  に: 'ni',
  で: 'de',
  か: 'ka',
  の: 'no',
  も: 'mo',
};

interface KnownWordEntry {
  jp: string;
  romaji: string;
}

/**
 * Sorted longest-first dictionary of known Kanji, curriculum words, and common expressions
 * so Japanese sentences like "つめたいみずをください。" or "これは赤いりんごです。"
 * segment into clean, readable word-spaced Romaji for absolute beginners.
 */
function buildKnownWordDictionary(): KnownWordEntry[] {
  const map = new Map<string, string>();

  // Common polite endings & everyday grammar chunks
  const builtins: Array<[string, string]> = [
    ['ありがとうございます', 'arigatou gozaimasu'],
    ['すみません', 'sumimasen'],
    ['こんにちは', 'konnichiwa'],
    ['こんばんは', 'konbanwa'],
    ['おはよう', 'ohayou'],
    ['さようなら', 'sayounara'],
    ['をください', 'o kudasai'],
    ['ください', 'kudasai'],
    ['すきです', 'suki desu'],
    ['どこですか', 'doko desu ka'],
    ['いくらですか', 'ikura desu ka'],
    ['ですか', 'desu ka'],
    ['です', 'desu'],
    ['いきます', 'ikimasu'],
    ['行きます', 'ikimasu'],
    ['たべます', 'tabemasu'],
    ['食べます', 'tabemasu'],
    ['のみます', 'nomimasu'],
    ['飲みます', 'nomimasu'],
    ['あります', 'arimasu'],
    ['います', 'imasu'],
    ['これは', 'kore wa'],
    ['それは', 'sore wa'],
    ['わたしは', 'watashi wa'],
    ['きょうは', 'kyou wa'],
    ['あしたは', 'ashita wa'],
    ['えきは', 'eki wa'],
    ['にほんが', 'nihon ga'],
    ['りんご', 'ringo'],
    ['おいしい', 'oishii'],
    ['つめたい', 'tsumetai'],
    ['あたたかい', 'atatakai'],
    ['あつい', 'atsui'],
    ['さむい', 'samui'],
    ['おおきい', 'ookii'],
    ['ちいさい', 'chiisai'],
    ['あかい', 'akai'],
    ['あまい', 'amai'],
    ['からい', 'karai'],
    ['はやい', 'hayai'],
    ['しずか', 'shizuka'],
    ['きれい', 'kirei'],
    ['たのしい', 'tanoshii'],
    ['うれしい', 'ureshii'],
    ['みず', 'mizu'],
    ['おちゃ', 'ocha'],
    ['コーヒー', 'koohii'],
    ['パン', 'pan'],
    ['ラーメン', 'raamen'],
    ['すし', 'sushi'],
    ['えき', 'eki'],
    ['ホテル', 'hoteru'],
    ['でんしゃ', 'densha'],
    ['くうこう', 'kuukou'],
    ['ともだち', 'tomodachi'],
    ['にほん', 'nihon'],
    ['わたし', 'watashi'],
    ['これ', 'kore'],
    ['それ', 'sore'],
    ['どこ', 'doko'],
    ['いくら', 'ikura'],
    ['きょう', 'kyou'],
    ['あした', 'ashita'],
    ['いま', 'ima'],
    ['はい', 'hai'],
    ['いいえ', 'iie'],
    ['ありがとう', 'arigatou'],
    ['どうぞ', 'douzo'],
    ['ねこ', 'neko'],
    ['ほん', 'hon'],
    ['はな', 'hana'],
    ['あめ', 'ame'],
    ['うみ', 'umi'],
    ['こうえん', 'kouen'],
  ];

  for (const [jp, romaji] of builtins) {
    map.set(jp, romaji);
  }

  // Pull every curriculum word from Units 1-10 (skip single-char kana particles so they never split mid-word)
  for (const unit of JAPANESE_UNITS) {
    for (const w of unit.wordsTaught) {
      if (
        w.japanese &&
        w.romaji &&
        (w.japanese.length > 1 || /[\u4e00-\u9faf]/.test(w.japanese))
      ) {
        map.set(w.japanese, w.romaji.toLowerCase());
      }
    }
  }

  // Pull every discovery word (both Kanji and Hiragana reading forms)
  for (const entry of DISCOVERY_VOCABULARY_CATALOG) {
    if (
      entry.japanese &&
      entry.romaji &&
      (entry.japanese.length > 1 || /[\u4e00-\u9faf]/.test(entry.japanese))
    ) {
      map.set(entry.japanese, entry.romaji.toLowerCase());
    }
    if (entry.reading && entry.romaji && entry.reading.length > 1) {
      map.set(entry.reading, entry.romaji.toLowerCase());
    }
  }

  return Array.from(map.entries())
    .map(([jp, romaji]) => ({ jp, romaji }))
    .sort((a, b) => b.jp.length - a.jp.length);
}

const KNOWN_WORDS = buildKnownWordDictionary();

/**
 * Returns true if the given string contains any Hiragana, Katakana, or Kanji characters.
 */
export function containsJapanese(text: string): boolean {
  return Boolean(text && JAPANESE_CHAR_REGEX.test(text));
}

function convertPureKanaRun(kana: string): string {
  let out = '';
  let i = 0;

  while (i < kana.length) {
    const ch = kana[i];

    // Small tsu (っ / ッ) doubles the consonant of the next kana
    if (ch === 'っ' || ch === 'ッ') {
      const nextPair = kana.slice(i + 1, i + 3);
      const nextSound = DIGRAPH_MAP[nextPair] || KANA_MAP[kana[i + 1]] || '';
      if (nextSound && /^[a-z]/.test(nextSound)) {
        out += nextSound.startsWith('ch') ? 't' : nextSound[0];
      }
      i += 1;
      continue;
    }

    // Long vowel mark (ー) repeats the previous vowel
    if (ch === 'ー') {
      const lastVowel = out.match(/[aeiou]$/)?.[0];
      if (lastVowel) {
        out += lastVowel;
      }
      i += 1;
      continue;
    }

    // Check 2-char digraph first
    const pair = kana.slice(i, i + 2);
    if (DIGRAPH_MAP[pair]) {
      out += DIGRAPH_MAP[pair];
      i += 2;
      continue;
    }

    // Single kana
    if (KANA_MAP[ch]) {
      out += KANA_MAP[ch];
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Converts a continuous Japanese run (with optional Kanji + Hiragana + Katakana)
 * into clean, word-spaced Romaji using longest-match known words + full Hepburn kana fallback.
 */
function convertJapaneseRun(run: string): string {
  const trimmed = run.trim();
  if (!trimmed) return '';

  // Single-character particle (e.g. を, は, へ, が)
  if (trimmed.length === 1 && STANDALONE_PARTICLE_ROMAJI[trimmed]) {
    return STANDALONE_PARTICLE_ROMAJI[trimmed];
  }

  const tokens: string[] = [];
  let i = 0;
  let pendingKana = '';

  const flushPendingKana = () => {
    if (!pendingKana) return;
    if (pendingKana.length === 1 && STANDALONE_PARTICLE_ROMAJI[pendingKana]) {
      tokens.push(STANDALONE_PARTICLE_ROMAJI[pendingKana]);
    } else {
      tokens.push(convertPureKanaRun(pendingKana));
    }
    pendingKana = '';
  };

  while (i < trimmed.length) {
    let matched: KnownWordEntry | null = null;
    for (const entry of KNOWN_WORDS) {
      if (trimmed.startsWith(entry.jp, i)) {
        matched = entry;
        break;
      }
    }

    if (matched) {
      flushPendingKana();
      tokens.push(matched.romaji);
      i += matched.jp.length;
      continue;
    }

    // Standalone particle between known words (e.g., を, は, が, へ, と, で, に, か)
    const ch = trimmed[i];
    if (
      (ch === 'を' || ch === 'は' || ch === 'へ') &&
      (pendingKana.length === 0 || tokens.length > 0) &&
      i > 0 &&
      i < trimmed.length - 1
    ) {
      // Check if remaining suffix starts with a known word
      const rest = trimmed.slice(i + 1);
      const restStartsKnown = KNOWN_WORDS.some((w) => rest.startsWith(w.jp));
      if (restStartsKnown) {
        flushPendingKana();
        tokens.push(STANDALONE_PARTICLE_ROMAJI[ch]);
        i += 1;
        continue;
      }
    }

    pendingKana += ch;
    i += 1;
  }

  flushPendingKana();
  return tokens.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Deterministically converts any Japanese word, phrase, cloze template, or full sentence
 * into natural, beginner-readable Romaji.
 *
 * Examples:
 * - "つめたいみずをください。" -> "Tsumetai mizu o kudasai."
 * - "みず [ ___ ] ください" -> "Mizu [ ___ ] kudasai"
 * - "を" -> "o"
 * - "は" -> "wa"
 */
export function japaneseToRomaji(text: string): string {
  if (!text || !containsJapanese(text)) return '';

  const trimmed = text.trim();
  if (trimmed.length === 1 && STANDALONE_PARTICLE_ROMAJI[trimmed]) {
    return STANDALONE_PARTICLE_ROMAJI[trimmed];
  }

  const converted = trimmed
    .replace(JAPANESE_RUN_REGEX, (run) => convertJapaneseRun(run))
    .replace(/。/g, '.')
    .replace(/、/g, ', ')
    .replace(/？/g, '?')
    .replace(/！/g, '!')
    .replace(/\s+([.,!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  if (!converted) return '';

  // Capitalize first letter for full sentences/phrases (keep single-syllable particles lowercase)
  if (converted.length <= 2 && /^[a-z]+$/.test(converted)) {
    return converted;
  }
  return converted.charAt(0).toUpperCase() + converted.slice(1);
}

/**
 * Ensures any Japanese word embedded inside an English question, clue, or explanation
 * is immediately followed by its Romaji in parentheses — without ever double-annotating
 * words that already have "(romaji)" right after them.
 *
 * Example:
 * - "What does つめたい (tsumetai) describe about the みず?"
 *   -> "What does つめたい (tsumetai) describe about the みず (mizu)?"
 */
export function annotateInlineJapaneseWithRomaji(text: string): string {
  if (!text || !containsJapanese(text)) return text;

  return text.replace(
    /(\()?\s*([\u3040-\u30ff\u4e00-\u9fafー]+)(\s*\))?(\s*\([^)]*\))?/g,
    (
      fullMatch,
      openParen: string | undefined,
      jpRun: string,
      closeParen: string | undefined,
      existingParen: string | undefined
    ) => {
      if (existingParen) {
        return fullMatch;
      }
      const romaji = convertJapaneseRun(jpRun);
      if (!romaji || containsJapanese(romaji)) {
        return fullMatch;
      }
      if (openParen && closeParen) {
        return `${openParen}${jpRun} · ${romaji}${closeParen}`;
      }
      const leadingSpace = fullMatch.startsWith(' ') ? ' ' : '';
      return `${leadingSpace}${openParen || ''}${jpRun} (${romaji})${closeParen || ''}`;
    }
  );
}
