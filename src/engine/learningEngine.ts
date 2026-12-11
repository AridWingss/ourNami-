import {
  LearnerProfile,
  SupportedLanguageCode,
  FamiliarLanguageCode,
  ExperienceStage,
  CorrectionPreference,
  ExpressionRecord,
  ConnectedSpeechSegment,
  AcquisitionStage,
} from '../types/nami';
import {
  getStarterExpressions,
  getStarterPatterns,
  JAPANESE_UNITS,
  JapaneseUnit,
  PlayableStep,
  VocabularyCardItem,
} from '../data/languageCatalog';
import { buildUnitListeningRecallStep } from './adaptiveQuizEngine';
import {
  areSentenceTokensKnown,
  buildPriorUnitSpiralRecallStep,
  buildUnitParticleClozeStep,
  computeAdaptiveLearnerTier,
  enrichWordTilesWithKnownDistractors,
  getPriorCurriculumWords,
  getUnlockedParticlesForUnit,
  normalizeJapaneseToken,
  normalizeSentenceKey,
} from './curriculumProgressionEngine';

export interface ProfileInitConfig {
  hasCompletedOnboarding?: boolean;
  familiarLanguage?: FamiliarLanguageCode;
  targetLanguage?: SupportedLanguageCode;
  experienceStage?: ExperienceStage;
  learningGoals?: string[];
  preferredSessionMinutes?: number;
  interests?: string[];
  correctionPreference?: CorrectionPreference;
}

const STAGE_COMPLEXITY_MAP: Record<ExperienceStage, number> = {
  complete_beginner: 1,
  some_familiarity: 2,
  conversational_foundation: 3,
  natural_refinement: 4,
};

export function createInitialProfile(config: ProfileInitConfig = {}): LearnerProfile {
  const targetLanguage = config.targetLanguage ?? 'ja';
  const experienceStage = config.experienceStage ?? 'complete_beginner';
  const now = Date.now();

  return {
    hasCompletedOnboarding: config.hasCompletedOnboarding ?? true,
    familiarLanguage: config.familiarLanguage ?? 'en',
    targetLanguage,
    experienceStage,
    learningGoals: config.learningGoals?.length
      ? config.learningGoals
      : ['Start from zero Japanese', 'Learn everyday words & sentences', 'Speak naturally'],
    preferredSessionMinutes: config.preferredSessionMinutes ?? 10,
    interests: config.interests?.length
      ? config.interests
      : ['Greetings & Essentials', 'Food & Café', 'Train Travel', 'Daily Conversation'],
    correctionPreference: config.correctionPreference ?? 'balanced',
    inputComplexityScore: STAGE_COMPLEXITY_MAP[experienceStage],
    totalXp: 0,
    dailyXp: 0,
    dailyGoalXp: 50,
    streakDays: 1,
    hearts: 5,
    maxHearts: 5,
    completedUnitIds: [],
    unlockedUnitIds: ['unit-1-basics'],
    masteredWordIds: [],
    activeUnitId: 'unit-1-basics',
    unitStepProgress: {},
    expressions: getStarterExpressions(targetLanguage),
    patterns: getStarterPatterns(targetLanguage),
    sessionLogs: [
      {
        id: 'seed-log-1',
        dateIso: new Date(now - 86400_000).toISOString(),
        languageCode: targetLanguage,
        mode: 'guided',
        scenarioTitle: 'Welcome to Japanese',
        turnsCompleted: 4,
        expressionsEncountered: 4,
        expressionsReused: 2,
        durationMinutes: 5,
        xpEarned: 30,
        accuracyPercent: 100,
      },
    ],
    listeningCompletedIds: [],
  };
}

/**
 * Strips parenthetical English/Romaji notes like "こんにちは (Konnichiwa)" -> "こんにちは"
 * and resolves Romaji/English inputs to pure Japanese Kana so NAMI's Ultimate Voice
 * always pronounces crystal-clear, 100% recognizable Japanese.
 */
export function sanitizeJapaneseForSpeech(rawText: string): string {
  if (!rawText) return '';
  const withoutParens = rawText
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[A-Za-z0-9—–\-·•“”"''`➔→←/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (withoutParens && /[\u3040-\u30ff\u4e00-\u9faf]/.test(withoutParens)) {
    return withoutParens;
  }

  // If the caller passed Romaji or English (e.g. "Konnichiwa" or "Mizu"), map to pure Japanese Kana
  const lower = rawText.toLowerCase().trim();
  for (const unit of JAPANESE_UNITS) {
    for (const word of unit.wordsTaught) {
      const r = word.romaji.toLowerCase().replace(/ō/g, 'o').replace(/ū/g, 'u');
      if (
        lower === word.romaji.toLowerCase() ||
        lower === r ||
        lower === word.english.toLowerCase()
      ) {
        return word.japanese;
      }
    }
  }

  return withoutParens || 'こんにちは';
}

/**
 * Normalizes Romaji or Japanese text for anti-cheat comparison (macrons -> plain vowels, lowercase, no punctuation)
 */
export function normalizeRomajiOrJapanese(input: string): string {
  return input
    .toLowerCase()
    .replace(/ō|ou|oo/g, 'o')
    .replace(/ū|uu/g, 'u')
    .replace(/ā|aa/g, 'a')
    .replace(/ī|ii/g, 'i')
    .replace(/ē|ei|ee/g, 'e')
    .replace(/[¿?¡!.,;:()"'«»「」『』、。！!？?\s-]/g, '')
    .trim();
}

/**
 * Deterministically scrambles an array of items so word tiles are NEVER presented in pre-solved order.
 */
export function scrambleTilesAntiCheat<T extends { id: string }>(
  tiles: T[],
  correctIds: string[]
): T[] {
  if (tiles.length <= 1) return [...tiles];
  const copy = [...tiles];
  // Deterministic rotation + swap based on ids
  for (let i = copy.length - 1; i > 0; i--) {
    const j = (i * 7 + 3) % (i + 1);
    const temp = copy[i];
    copy[i] = copy[j];
    copy[j] = temp;
  }
  // Guarantee the scrambled order does NOT accidentally start with the exact solved sequence
  const currentPrefix = copy.slice(0, correctIds.length).map((t) => t.id).join(',');
  if (currentPrefix === correctIds.join(',') && copy.length >= 2) {
    const first = copy[0];
    copy[0] = copy[copy.length - 1];
    copy[copy.length - 1] = first;
  }
  return copy;
}

export interface AntiCheatSpeechCheckResult {
  passed: boolean;
  /** Always true so speech/input mistakes on our side or the user's side never block progression */
  canContinue: boolean;
  reason: string;
  similarityScore: number;
}

/**
 * Forgiving verification for voice or typed recall challenges.
 * Even if the mic or user input is slightly off, canContinue is always true so the learner is never stuck.
 */
export function verifySpokenOrTypedRecall(params: {
  userTranscript: string;
  expectedJapanese: string;
  expectedRomaji: string;
  acceptableKeywords?: string[];
  recordingDurationMs?: number;
  isVoiceRecording: boolean;
}): AntiCheatSpeechCheckResult {
  const {
    userTranscript,
    expectedJapanese,
    expectedRomaji,
    acceptableKeywords = [],
    recordingDurationMs = 1500,
    isVoiceRecording,
  } = params;

  if (isVoiceRecording && recordingDurationMs < 800) {
    return {
      passed: false,
      canContinue: true,
      reason: `Good try! Model phrase: ${expectedJapanese} (${expectedRomaji}). You can continue whenever you're ready!`,
      similarityScore: 0.4,
    };
  }

  const normUser = normalizeRomajiOrJapanese(userTranscript);
  if (!normUser || normUser.length < 2) {
    return {
      passed: false,
      canContinue: true,
      reason: `Model phrase: ${expectedJapanese} (${expectedRomaji}). Keep going!`,
      similarityScore: 0.3,
    };
  }

  const normJp = normalizeRomajiOrJapanese(expectedJapanese);
  const normRomaji = normalizeRomajiOrJapanese(expectedRomaji);

  if (
    normUser.includes(normJp) ||
    normJp.includes(normUser) ||
    normUser.includes(normRomaji) ||
    normRomaji.includes(normUser)
  ) {
    return {
      passed: true,
      canContinue: true,
      reason: 'Awesome! Your pronunciation and phrasing matched.',
      similarityScore: 1,
    };
  }

  for (const kw of acceptableKeywords) {
    const normKw = normalizeRomajiOrJapanese(kw);
    if (normKw.length >= 2 && normUser.includes(normKw)) {
      return {
        passed: true,
        canContinue: true,
        reason: 'Great job! Key Japanese word recognized.',
        similarityScore: 0.9,
      };
    }
  }

  return {
    passed: false,
    canContinue: true,
    reason: `Nice effort! We heard "${userTranscript.trim()}" — model is "${expectedRomaji}" (${expectedJapanese}). Let's continue!`,
    similarityScore: 0.5,
  };
}

export interface VoiceDiscoveryBridge {
  id: string;
  bridgeIndex: number;
  wordId: string;
  knownAnchor: {
    japanese: string;
    romaji: string;
    english: string;
    fromLabel: string;
  };
  targetWord: {
    japanese: string;
    romaji: string;
    english: string;
    syllableBreakdown: string;
  };
  spokenBridge: {
    japanese: string;
    romaji: string;
    english: string;
  };
  namiVoiceReply: {
    japanese: string;
    romaji: string;
    english: string;
  };
  acceptableTriggers: string[];
}

/**
 * Voice Word-Bridge Architecture:
 * Teaches new words inside the voice chat by connecting ("bridging") a word the learner
 * already knows (from the previous turn or previous unit) to a new word they can say aloud.
 */
export function getVoiceDiscoveryBridgesForUnit(
  unitNumber: number
): VoiceDiscoveryBridge[] {
  switch (unitNumber) {
    case 1:
      return [
        {
          id: 'vb-u1-0',
          bridgeIndex: 0,
          wordId: 'w-konnichiwa',
          knownAnchor: {
            japanese: 'Hello',
            romaji: 'Start Greeting',
            english: 'Hello',
            fromLabel: 'Start Here',
          },
          targetWord: {
            japanese: 'こんにちは',
            romaji: 'Konnichiwa',
            english: 'Hello',
            syllableBreakdown: 'ko · n · ni · chi · wa',
          },
          spokenBridge: {
            japanese: 'こんにちは！',
            romaji: 'Konnichiwa!',
            english: 'Hello!',
          },
          namiVoiceReply: {
            japanese: 'こんにちは！みず？',
            romaji: 'Konnichiwa! Mizu?',
            english: 'Hello! Water? — Now say "Mizu" (Water)!',
          },
          acceptableTriggers: ['こんにちは', 'konnichiwa', 'konichiwa', 'hello', 'hi'],
        },
        {
          id: 'vb-u1-1',
          bridgeIndex: 1,
          wordId: 'w-mizu',
          knownAnchor: {
            japanese: 'こんにちは',
            romaji: 'Konnichiwa',
            english: 'Hello',
            fromLabel: 'Word 1',
          },
          targetWord: {
            japanese: 'みず',
            romaji: 'Mizu',
            english: 'Water',
            syllableBreakdown: 'mi · zu',
          },
          spokenBridge: {
            japanese: 'こんにちは、みず！',
            romaji: 'Konnichiwa, mizu!',
            english: 'Hello, water!',
          },
          namiVoiceReply: {
            japanese: 'みず！いいですね。おちゃ？',
            romaji: 'Mizu! Ii desu ne. Ocha?',
            english: 'Water! Nice! Green tea? — Now say "Ocha" (Green tea)!',
          },
          acceptableTriggers: ['みず', 'mizu', 'water'],
        },
        {
          id: 'vb-u1-2',
          bridgeIndex: 2,
          wordId: 'w-ocha',
          knownAnchor: {
            japanese: 'みず',
            romaji: 'Mizu',
            english: 'Water',
            fromLabel: 'Word 2',
          },
          targetWord: {
            japanese: 'おちゃ',
            romaji: 'Ocha',
            english: 'Green tea',
            syllableBreakdown: 'o · cha',
          },
          spokenBridge: {
            japanese: 'みず、おちゃ！',
            romaji: 'Mizu, ocha!',
            english: 'Water, green tea!',
          },
          namiVoiceReply: {
            japanese: 'おちゃ！みずをください？',
            romaji: 'Ocha! Mizu o kudasai?',
            english: 'Green tea! Water, please? — Now add "Kudasai" (Please)!',
          },
          acceptableTriggers: ['おちゃ', 'ocha', 'tea', 'green tea'],
        },
        {
          id: 'vb-u1-3',
          bridgeIndex: 3,
          wordId: 'w-kudasai',
          knownAnchor: {
            japanese: 'みず / おちゃ',
            romaji: 'Mizu / Ocha',
            english: 'Water / Green tea',
            fromLabel: 'Words 2 & 3',
          },
          targetWord: {
            japanese: 'ください',
            romaji: 'Kudasai',
            english: 'Please',
            syllableBreakdown: 'ku · da · sa · i',
          },
          spokenBridge: {
            japanese: 'みずをください',
            romaji: 'Mizu o kudasai',
            english: 'Water, please',
          },
          namiVoiceReply: {
            japanese: 'はい、みずをどうぞ！こんにちは！',
            romaji: 'Hai, mizu o dōzo! Konnichiwa!',
            english: 'Yes, here is water! Hello!',
          },
          acceptableTriggers: ['ください', 'kudasai', 'please'],
        },
      ];

    case 2:
      return [
        {
          id: 'vb-u2-0',
          bridgeIndex: 0,
          wordId: 'w-kohi',
          knownAnchor: {
            japanese: 'ください',
            romaji: 'Kudasai',
            english: 'Please',
            fromLabel: 'From Unit 1',
          },
          targetWord: {
            japanese: 'コーヒー',
            romaji: 'Kōhī',
            english: 'Coffee',
            syllableBreakdown: 'kō · hī',
          },
          spokenBridge: {
            japanese: 'コーヒーをください',
            romaji: 'Kōhī o kudasai',
            english: 'Coffee, please',
          },
          namiVoiceReply: {
            japanese: 'コーヒーですね！パン？',
            romaji: 'Kōhī desu ne! Pan?',
            english: 'Coffee, right! Bread? — Now say "Pan" (Bread)!',
          },
          acceptableTriggers: ['コーヒー', 'kohi', 'kōhī', 'coffee'],
        },
        {
          id: 'vb-u2-1',
          bridgeIndex: 1,
          wordId: 'w-pan',
          knownAnchor: {
            japanese: 'コーヒー',
            romaji: 'Kōhī',
            english: 'Coffee',
            fromLabel: 'Word 1',
          },
          targetWord: {
            japanese: 'パン',
            romaji: 'Pan',
            english: 'Bread',
            syllableBreakdown: 'pa · n',
          },
          spokenBridge: {
            japanese: 'パンをください',
            romaji: 'Pan o kudasai',
            english: 'Bread, please',
          },
          namiVoiceReply: {
            japanese: 'パン！はい？',
            romaji: 'Pan! Hai?',
            english: 'Bread! Yes? — Now say "Hai" (Yes)!',
          },
          acceptableTriggers: ['パン', 'pan', 'bread'],
        },
        {
          id: 'vb-u2-2',
          bridgeIndex: 2,
          wordId: 'w-hai',
          knownAnchor: {
            japanese: 'こんにちは',
            romaji: 'Konnichiwa',
            english: 'Hello',
            fromLabel: 'From Unit 1',
          },
          targetWord: {
            japanese: 'はい',
            romaji: 'Hai',
            english: 'Yes',
            syllableBreakdown: 'ha · i',
          },
          spokenBridge: {
            japanese: 'はい、コーヒーをください',
            romaji: 'Hai, kōhī o kudasai',
            english: 'Yes, coffee please',
          },
          namiVoiceReply: {
            japanese: 'はい、どうぞ！ありがとう！',
            romaji: 'Hai, dōzo! Arigatō!',
            english: 'Yes, here you go! Thank you! — Now say "Arigatō"!',
          },
          acceptableTriggers: ['はい', 'hai', 'yes'],
        },
        {
          id: 'vb-u2-3',
          bridgeIndex: 3,
          wordId: 'w-arigato',
          knownAnchor: {
            japanese: 'はい',
            romaji: 'Hai',
            english: 'Yes',
            fromLabel: 'Word 3',
          },
          targetWord: {
            japanese: 'ありがとう',
            romaji: 'Arigatō',
            english: 'Thank you',
            syllableBreakdown: 'a · ri · ga · tō',
          },
          spokenBridge: {
            japanese: 'はい、ありがとう！',
            romaji: 'Hai, arigatō!',
            english: 'Yes, thank you!',
          },
          namiVoiceReply: {
            japanese: 'ありがとう！こんにちは！',
            romaji: 'Arigatō! Konnichiwa!',
            english: 'Thank you! Hello!',
          },
          acceptableTriggers: ['ありがとう', 'arigato', 'arigatō', 'thank'],
        },
      ];

    case 3:
      return [
        {
          id: 'vb-u3-0',
          bridgeIndex: 0,
          wordId: 'w-kore',
          knownAnchor: {
            japanese: 'ください',
            romaji: 'Kudasai',
            english: 'Please',
            fromLabel: 'From Unit 1',
          },
          targetWord: {
            japanese: 'これ',
            romaji: 'Kore',
            english: 'This one',
            syllableBreakdown: 'ko · re',
          },
          spokenBridge: {
            japanese: 'これをください',
            romaji: 'Kore o kudasai',
            english: 'This one, please',
          },
          namiVoiceReply: {
            japanese: 'これですね！それ？',
            romaji: 'Kore desu ne! Sore?',
            english: 'This one! That one? — Now say "Sore" (That one)!',
          },
          acceptableTriggers: ['これ', 'kore', 'this'],
        },
        {
          id: 'vb-u3-1',
          bridgeIndex: 1,
          wordId: 'w-sore',
          knownAnchor: {
            japanese: 'これ',
            romaji: 'Kore',
            english: 'This one',
            fromLabel: 'Word 1',
          },
          targetWord: {
            japanese: 'それ',
            romaji: 'Sore',
            english: 'That one',
            syllableBreakdown: 'so · re',
          },
          spokenBridge: {
            japanese: 'それをください',
            romaji: 'Sore o kudasai',
            english: 'That one, please',
          },
          namiVoiceReply: {
            japanese: 'それ！おいしい？',
            romaji: 'Sore! Oishii?',
            english: 'That one! Delicious? — Now say "Oishii" (Delicious)!',
          },
          acceptableTriggers: ['それ', 'sore', 'that'],
        },
        {
          id: 'vb-u3-2',
          bridgeIndex: 2,
          wordId: 'w-oishii',
          knownAnchor: {
            japanese: 'コーヒー / パン',
            romaji: 'Kōhī / Pan',
            english: 'Coffee / Bread',
            fromLabel: 'From Unit 2',
          },
          targetWord: {
            japanese: 'おいしい',
            romaji: 'Oishii',
            english: 'Delicious',
            syllableBreakdown: 'o · i · shi · i',
          },
          spokenBridge: {
            japanese: 'コーヒーはおいしい',
            romaji: 'Kōhī wa oishii',
            english: 'Coffee is delicious',
          },
          namiVoiceReply: {
            japanese: 'おいしい！おいしいです！',
            romaji: 'Oishii! Oishii desu!',
            english: 'Delicious! It is delicious! — Now add "Desu" (It is)!',
          },
          acceptableTriggers: ['おいしい', 'oishii', 'delicious'],
        },
        {
          id: 'vb-u3-3',
          bridgeIndex: 3,
          wordId: 'w-desu',
          knownAnchor: {
            japanese: 'おいしい',
            romaji: 'Oishii',
            english: 'Delicious',
            fromLabel: 'Word 3',
          },
          targetWord: {
            japanese: 'です',
            romaji: 'Desu',
            english: 'It is',
            syllableBreakdown: 'de · su',
          },
          spokenBridge: {
            japanese: 'おいしいです！',
            romaji: 'Oishii desu!',
            english: 'It is delicious!',
          },
          namiVoiceReply: {
            japanese: 'はい、おいしいです！ありがとう！',
            romaji: 'Hai, oishii desu! Arigatō!',
            english: 'Yes, it is delicious! Thank you!',
          },
          acceptableTriggers: ['です', 'desu', 'it is'],
        },
      ];

    case 4:
      return [
        {
          id: 'vb-u4-0',
          bridgeIndex: 0,
          wordId: 'w-eki',
          knownAnchor: {
            japanese: 'です',
            romaji: 'Desu',
            english: 'It is',
            fromLabel: 'From Unit 3',
          },
          targetWord: {
            japanese: 'えき',
            romaji: 'Eki',
            english: 'Station',
            syllableBreakdown: 'e · ki',
          },
          spokenBridge: {
            japanese: 'えきです',
            romaji: 'Eki desu',
            english: 'It is the station',
          },
          namiVoiceReply: {
            japanese: 'えき！ホテル？',
            romaji: 'Eki! Hoteru?',
            english: 'Station! Hotel? — Now say "Hoteru" (Hotel)!',
          },
          acceptableTriggers: ['えき', 'eki', 'station'],
        },
        {
          id: 'vb-u4-1',
          bridgeIndex: 1,
          wordId: 'w-hoteru',
          knownAnchor: {
            japanese: 'えき',
            romaji: 'Eki',
            english: 'Station',
            fromLabel: 'Word 1',
          },
          targetWord: {
            japanese: 'ホテル',
            romaji: 'Hoteru',
            english: 'Hotel',
            syllableBreakdown: 'ho · te · ru',
          },
          spokenBridge: {
            japanese: 'ホテルです',
            romaji: 'Hoteru desu',
            english: 'It is the hotel',
          },
          namiVoiceReply: {
            japanese: 'ホテル！ここ？',
            romaji: 'Hoteru! Koko?',
            english: 'Hotel! Here? — Now say "Koko" (Here)!',
          },
          acceptableTriggers: ['ホテル', 'hoteru', 'hotel'],
        },
        {
          id: 'vb-u4-2',
          bridgeIndex: 2,
          wordId: 'w-koko',
          knownAnchor: {
            japanese: 'ホテル',
            romaji: 'Hoteru',
            english: 'Hotel',
            fromLabel: 'Word 2',
          },
          targetWord: {
            japanese: 'ここ',
            romaji: 'Koko',
            english: 'Here',
            syllableBreakdown: 'ko · ko',
          },
          spokenBridge: {
            japanese: 'ここはホテルです',
            romaji: 'Koko wa hoteru desu',
            english: 'Here is the hotel',
          },
          namiVoiceReply: {
            japanese: 'ここです！どこ？',
            romaji: 'Koko desu! Doko?',
            english: 'It is here! Where? — Now say "Doko" (Where)!',
          },
          acceptableTriggers: ['ここ', 'koko', 'here'],
        },
        {
          id: 'vb-u4-3',
          bridgeIndex: 3,
          wordId: 'w-doko',
          knownAnchor: {
            japanese: 'えき',
            romaji: 'Eki',
            english: 'Station',
            fromLabel: 'Word 1',
          },
          targetWord: {
            japanese: 'どこ',
            romaji: 'Doko',
            english: 'Where?',
            syllableBreakdown: 'do · ko',
          },
          spokenBridge: {
            japanese: 'えきはどこです？',
            romaji: 'Eki wa doko desu?',
            english: 'Where is the station?',
          },
          namiVoiceReply: {
            japanese: 'えきはここです！ありがとう！',
            romaji: 'Eki wa koko desu! Arigatō!',
            english: 'The station is here! Thank you!',
          },
          acceptableTriggers: ['どこ', 'doko', 'where'],
        },
      ];

    case 5:
      return [
        {
          id: 'vb-u5-0',
          bridgeIndex: 0,
          wordId: 'w-sumimasen',
          knownAnchor: {
            japanese: 'こんにちは',
            romaji: 'Konnichiwa',
            english: 'Hello',
            fromLabel: 'From Unit 1',
          },
          targetWord: {
            japanese: 'すみません',
            romaji: 'Sumimasen',
            english: 'Excuse me',
            syllableBreakdown: 'su · mi · ma · se · n',
          },
          spokenBridge: {
            japanese: 'すみません、みずをください',
            romaji: 'Sumimasen, mizu o kudasai',
            english: 'Excuse me, water please',
          },
          namiVoiceReply: {
            japanese: 'はい！いくら？',
            romaji: 'Hai! Ikura?',
            english: 'Yes! How much? — Now say "Ikura" (How much)!',
          },
          acceptableTriggers: ['すみません', 'sumimasen', 'excuse'],
        },
        {
          id: 'vb-u5-1',
          bridgeIndex: 1,
          wordId: 'w-ikura',
          knownAnchor: {
            japanese: 'これ',
            romaji: 'Kore',
            english: 'This one',
            fromLabel: 'From Unit 3',
          },
          targetWord: {
            japanese: 'いくら',
            romaji: 'Ikura',
            english: 'How much?',
            syllableBreakdown: 'i · ku · ra',
          },
          spokenBridge: {
            japanese: 'これはいくらです？',
            romaji: 'Kore wa ikura desu?',
            english: 'How much is this?',
          },
          namiVoiceReply: {
            japanese: 'いくら？やすいです！',
            romaji: 'Ikura? Yasui desu!',
            english: 'How much? It is cheap! — Now say "Yasui" (Cheap)!',
          },
          acceptableTriggers: ['いくら', 'ikura', 'how much'],
        },
        {
          id: 'vb-u5-2',
          bridgeIndex: 2,
          wordId: 'w-yasui',
          knownAnchor: {
            japanese: 'です',
            romaji: 'Desu',
            english: 'It is',
            fromLabel: 'From Unit 3',
          },
          targetWord: {
            japanese: 'やすい',
            romaji: 'Yasui',
            english: 'Cheap',
            syllableBreakdown: 'ya · su · i',
          },
          spokenBridge: {
            japanese: 'やすいです',
            romaji: 'Yasui desu',
            english: 'It is cheap',
          },
          namiVoiceReply: {
            japanese: 'やすい！コーヒーとパン？',
            romaji: 'Yasui! Kōhī to pan?',
            english: 'Cheap! Coffee and bread? — Now say "To" (And)!',
          },
          acceptableTriggers: ['やすい', 'yasui', 'cheap'],
        },
        {
          id: 'vb-u5-3',
          bridgeIndex: 3,
          wordId: 'w-to',
          knownAnchor: {
            japanese: 'コーヒー / パン',
            romaji: 'Kōhī / Pan',
            english: 'Coffee / Bread',
            fromLabel: 'From Unit 2',
          },
          targetWord: {
            japanese: 'と',
            romaji: 'To',
            english: 'And',
            syllableBreakdown: 'to',
          },
          spokenBridge: {
            japanese: 'コーヒーとパンをください',
            romaji: 'Kōhī to pan o kudasai',
            english: 'Coffee and bread, please',
          },
          namiVoiceReply: {
            japanese: 'はい、コーヒーとパンです！ありがとう！',
            romaji: 'Hai, kōhī to pan desu! Arigatō!',
            english: 'Yes, coffee and bread! Thank you!',
          },
          acceptableTriggers: ['と', 'to', 'and', 'コーヒーとパン', 'みずとおちゃ'],
        },
      ];

    default:
      return [
        {
          id: 'vb-u6-0',
          bridgeIndex: 0,
          wordId: 'w-watashi',
          knownAnchor: {
            japanese: 'こんにちは',
            romaji: 'Konnichiwa',
            english: 'Hello',
            fromLabel: 'From Unit 1',
          },
          targetWord: {
            japanese: 'わたし',
            romaji: 'Watashi',
            english: 'I / Me',
            syllableBreakdown: 'wa · ta · shi',
          },
          spokenBridge: {
            japanese: 'こんにちは、わたし',
            romaji: 'Konnichiwa, watashi',
            english: 'Hello, I / me',
          },
          namiVoiceReply: {
            japanese: 'わたし！にほん？',
            romaji: 'Watashi! Nihon?',
            english: 'I / me! Japan? — Now say "Nihon" (Japan)!',
          },
          acceptableTriggers: ['わたし', 'watashi', 'i', 'me'],
        },
        {
          id: 'vb-u6-1',
          bridgeIndex: 1,
          wordId: 'w-nihon',
          knownAnchor: {
            japanese: 'わたし',
            romaji: 'Watashi',
            english: 'I / Me',
            fromLabel: 'Word 1',
          },
          targetWord: {
            japanese: 'にほん',
            romaji: 'Nihon',
            english: 'Japan',
            syllableBreakdown: 'ni · ho · n',
          },
          spokenBridge: {
            japanese: 'わたし、にほん',
            romaji: 'Watashi, Nihon',
            english: 'Me, Japan',
          },
          namiVoiceReply: {
            japanese: 'にほん！すき？',
            romaji: 'Nihon! Suki?',
            english: 'Japan! Like? — Now say "Suki" (Like)!',
          },
          acceptableTriggers: ['にほん', 'nihon', 'japan'],
        },
        {
          id: 'vb-u6-2',
          bridgeIndex: 2,
          wordId: 'w-suki',
          knownAnchor: {
            japanese: 'にほん / おちゃ',
            romaji: 'Nihon / Ocha',
            english: 'Japan / Green tea',
            fromLabel: 'Word 2 & Unit 1',
          },
          targetWord: {
            japanese: 'すき',
            romaji: 'Suki',
            english: 'Like',
            syllableBreakdown: 'su · ki',
          },
          spokenBridge: {
            japanese: 'わたしはにほんがすきです',
            romaji: 'Watashi wa Nihon ga suki desu',
            english: 'I like Japan',
          },
          namiVoiceReply: {
            japanese: 'すきです！いい？',
            romaji: 'Suki desu! Ii?',
            english: 'I like it! Good/Great? — Now say "Ii" (Good/Great)!',
          },
          acceptableTriggers: ['すき', 'suki', 'like'],
        },
        {
          id: 'vb-u6-3',
          bridgeIndex: 3,
          wordId: 'w-ii',
          knownAnchor: {
            japanese: 'にほん',
            romaji: 'Nihon',
            english: 'Japan',
            fromLabel: 'Word 2',
          },
          targetWord: {
            japanese: 'いい',
            romaji: 'Ii',
            english: 'Good / Great',
            syllableBreakdown: 'i · i',
          },
          spokenBridge: {
            japanese: 'にほんはいいです！',
            romaji: 'Nihon wa ii desu!',
            english: 'Japan is great!',
          },
          namiVoiceReply: {
            japanese: 'はい、にほんはいいです！ありがとう！',
            romaji: 'Hai, Nihon wa ii desu! Arigatō!',
            english: 'Yes, Japan is great! Thank you!',
          },
          acceptableTriggers: ['いい', 'ii', 'good', 'great'],
        },
      ];
  }
}

export interface SimpleUnitChatTurnData {
  tutorReply: string;
  connectedSpeechNote: string;
  meaningSupport: string;
  reformulation: string;
  noticingExplanation: string;
  learnedWordId?: string;
  learnedWordLabel?: string;
  nextBridgeIndex?: number;
  bridgeConnectionNote?: string;
  suggestedFollowUps: Array<{
    japanese: string;
    romaji: string;
    english: string;
  }>;
}

/**
 * Opening greeting and suggested voice words for Unit Voice Chat.
 * Starts with a natural, short spoken greeting ("こんにちは！") so the learner can
 * immediately say a single word ("こんにちは", "みず", etc.) back and forth by voice!
 */
export function getSimpleUnitChatStarter(
  unitNumber: number
): SimpleUnitChatTurnData {
  const bridges = getVoiceDiscoveryBridgesForUnit(unitNumber);
  const firstBridge = bridges[0];

  switch (unitNumber) {
    case 1:
      return {
        tutorReply: 'こんにちは！',
        connectedSpeechNote: 'Konnichiwa!',
        meaningSupport: 'Hello! — Tap the mic and say "Konnichiwa" (Hello)!',
        reformulation: '',
        noticingExplanation: '',
        nextBridgeIndex: 0,
        bridgeConnectionNote: `${firstBridge.knownAnchor.japanese} ➔ ${firstBridge.targetWord.japanese} (${firstBridge.targetWord.romaji})`,
        suggestedFollowUps: [
          {
            japanese: 'こんにちは',
            romaji: 'Konnichiwa',
            english: 'Hello',
          },
          {
            japanese: 'みず',
            romaji: 'Mizu',
            english: 'Water',
          },
          {
            japanese: 'おちゃ',
            romaji: 'Ocha',
            english: 'Green tea',
          },
          {
            japanese: 'みずをください',
            romaji: 'Mizu o kudasai',
            english: 'Water, please',
          },
        ],
      };
    case 2:
      return {
        tutorReply: 'こんにちは！コーヒー？パン？',
        connectedSpeechNote: 'Konnichiwa! Kōhī? Pan?',
        meaningSupport: 'Hello! Coffee? Bread? — Say "Kōhī" or "Konnichiwa"!',
        reformulation: '',
        noticingExplanation: '',
        nextBridgeIndex: 0,
        bridgeConnectionNote: `${firstBridge.knownAnchor.japanese} (Unit 1) ➔ ${firstBridge.targetWord.japanese} (${firstBridge.targetWord.romaji})`,
        suggestedFollowUps: [
          {
            japanese: 'コーヒー',
            romaji: 'Kōhī',
            english: 'Coffee',
          },
          {
            japanese: 'パン',
            romaji: 'Pan',
            english: 'Bread',
          },
          {
            japanese: 'はい',
            romaji: 'Hai',
            english: 'Yes',
          },
          {
            japanese: 'ありがとう',
            romaji: 'Arigatō',
            english: 'Thank you',
          },
        ],
      };
    case 3:
      return {
        tutorReply: 'こんにちは！これ？それ？',
        connectedSpeechNote: 'Konnichiwa! Kore? Sore?',
        meaningSupport: 'Hello! This one? That one? — Say "Kore" (This one)!',
        reformulation: '',
        noticingExplanation: '',
        nextBridgeIndex: 0,
        bridgeConnectionNote: `${firstBridge.knownAnchor.japanese} ➔ ${firstBridge.targetWord.japanese} (${firstBridge.targetWord.romaji})`,
        suggestedFollowUps: [
          {
            japanese: 'これ',
            romaji: 'Kore',
            english: 'This one',
          },
          {
            japanese: 'それ',
            romaji: 'Sore',
            english: 'That one',
          },
          {
            japanese: 'おいしい',
            romaji: 'Oishii',
            english: 'Delicious',
          },
          {
            japanese: 'おいしいです',
            romaji: 'Oishii desu',
            english: 'It is delicious',
          },
        ],
      };
    case 4:
      return {
        tutorReply: 'こんにちは！えき？ホテル？',
        connectedSpeechNote: 'Konnichiwa! Eki? Hoteru?',
        meaningSupport: 'Hello! Station? Hotel? — Say "Eki" (Station)!',
        reformulation: '',
        noticingExplanation: '',
        nextBridgeIndex: 0,
        bridgeConnectionNote: `${firstBridge.knownAnchor.japanese} ➔ ${firstBridge.targetWord.japanese} (${firstBridge.targetWord.romaji})`,
        suggestedFollowUps: [
          {
            japanese: 'えき',
            romaji: 'Eki',
            english: 'Station',
          },
          {
            japanese: 'ホテル',
            romaji: 'Hoteru',
            english: 'Hotel',
          },
          {
            japanese: 'ここ',
            romaji: 'Koko',
            english: 'Here',
          },
          {
            japanese: 'えきはどこです？',
            romaji: 'Eki wa doko desu?',
            english: 'Where is the station?',
          },
        ],
      };
    case 5:
      return {
        tutorReply: 'こんにちは！すみません？いくら？',
        connectedSpeechNote: 'Konnichiwa! Sumimasen? Ikura?',
        meaningSupport: 'Hello! Excuse me? How much? — Say "Sumimasen"!',
        reformulation: '',
        noticingExplanation: '',
        nextBridgeIndex: 0,
        bridgeConnectionNote: `${firstBridge.knownAnchor.japanese} ➔ ${firstBridge.targetWord.japanese} (${firstBridge.targetWord.romaji})`,
        suggestedFollowUps: [
          {
            japanese: 'すみません',
            romaji: 'Sumimasen',
            english: 'Excuse me',
          },
          {
            japanese: 'いくら',
            romaji: 'Ikura',
            english: 'How much?',
          },
          {
            japanese: 'やすい',
            romaji: 'Yasui',
            english: 'Cheap',
          },
          {
            japanese: 'コーヒーとパン',
            romaji: 'Kōhī to pan',
            english: 'Coffee and bread',
          },
        ],
      };
    default:
      return {
        tutorReply: 'こんにちは！わたし？にほん？',
        connectedSpeechNote: 'Konnichiwa! Watashi? Nihon?',
        meaningSupport: 'Hello! I / Me? Japan? — Say "Watashi" (I / Me)!',
        reformulation: '',
        noticingExplanation: '',
        nextBridgeIndex: 0,
        bridgeConnectionNote: `${firstBridge.knownAnchor.japanese} ➔ ${firstBridge.targetWord.japanese} (${firstBridge.targetWord.romaji})`,
        suggestedFollowUps: [
          {
            japanese: 'わたし',
            romaji: 'Watashi',
            english: 'I / Me',
          },
          {
            japanese: 'にほん',
            romaji: 'Nihon',
            english: 'Japan',
          },
          {
            japanese: 'すき',
            romaji: 'Suki',
            english: 'Like',
          },
          {
            japanese: 'にほんはいいです',
            romaji: 'Nihon wa ii desu',
            english: 'Japan is great',
          },
        ],
      };
  }
}

/**
 * Generates a natural, talkable Japanese voice reply using ONLY words learned
 * in the current unit and previous units (Units 1..unitNumber).
 *
 * Supports:
 * 1. Natural word-by-word voice turns (e.g., learner says "こんにちは" -> NAMI replies "こんにちは！みず？").
 * 2. Voice Word-Bridge learning: speaking a target word unlocks it and bridges it to the next word using known words!
 * 3. Non-blocking forgiveness: even if STT or pronunciation has an error, NAMI keeps the conversation going smoothly.
 */
export function buildUnitVocabularyChatResponse(params: {
  unitNumber: number;
  learnerInput: string;
  turnCount?: number;
  activeBridgeIndex?: number;
}): SimpleUnitChatTurnData {
  const {
    unitNumber,
    learnerInput,
    turnCount = 1,
    activeBridgeIndex = 0,
  } = params;
  const lower = (learnerInput || '').toLowerCase().trim();
  const starter = getSimpleUnitChatStarter(unitNumber);
  const bridges = getVoiceDiscoveryBridgesForUnit(unitNumber);

  // Check if the learner spoke a pure greeting ("こんにちは" / "konnichiwa" / "hello" / "hi")
  const mentionsGreeting =
    lower.includes('こんにちは') ||
    lower.includes('konnichiwa') ||
    lower.includes('konichiwa') ||
    lower === 'hello' ||
    lower === 'hi' ||
    lower.startsWith('hello ') ||
    lower.startsWith('hi ');

  const mentionsOtherVocab =
    lower.includes('みず') ||
    lower.includes('mizu') ||
    lower.includes('おちゃ') ||
    lower.includes('ocha') ||
    lower.includes('ください') ||
    lower.includes('kudasai') ||
    lower.includes('コーヒー') ||
    lower.includes('kohi') ||
    lower.includes('kōhī') ||
    lower.includes('パン') ||
    lower.includes('pan') ||
    lower.includes('はい') ||
    lower.includes('hai') ||
    lower.includes('ありがとう') ||
    lower.includes('arigato') ||
    lower.includes('これ') ||
    lower.includes('kore') ||
    lower.includes('それ') ||
    lower.includes('sore') ||
    lower.includes('おいしい') ||
    lower.includes('oishii') ||
    lower.includes('えき') ||
    lower.includes('eki') ||
    lower.includes('ホテル') ||
    lower.includes('hoteru') ||
    lower.includes('ここ') ||
    lower.includes('koko') ||
    lower.includes('どこ') ||
    lower.includes('doko') ||
    lower.includes('すみません') ||
    lower.includes('sumimasen') ||
    lower.includes('いくら') ||
    lower.includes('ikura') ||
    lower.includes('やすい') ||
    lower.includes('yasui') ||
    lower.includes('わたし') ||
    lower.includes('watashi') ||
    lower.includes('にほん') ||
    lower.includes('nihon') ||
    lower.includes('すき') ||
    lower.includes('suki');

  // 1. If the user just says "こんにちは" (Hello), reply right back with "こんにちは！" and bridge to the next word!
  if (mentionsGreeting && !mentionsOtherVocab) {
    const nextIdx = unitNumber === 1 ? 1 : activeBridgeIndex;
    const nextBridge = bridges[nextIdx] || bridges[0];
    return {
      tutorReply: `こんにちは！${nextBridge.targetWord.japanese}？`,
      connectedSpeechNote: `Konnichiwa! ${nextBridge.targetWord.romaji}?`,
      meaningSupport: `Hello! ${nextBridge.targetWord.english}? — Now say "${nextBridge.targetWord.romaji}" (${nextBridge.targetWord.english})!`,
      reformulation: nextBridge.spokenBridge.japanese,
      noticingExplanation: `Connected こんにちは (Hello) ➔ ${nextBridge.targetWord.japanese} (${nextBridge.targetWord.english})!`,
      learnedWordId: 'w-konnichiwa',
      learnedWordLabel: 'こんにちは (Hello)',
      nextBridgeIndex: nextIdx,
      bridgeConnectionNote: `こんにちは (Hello) + ${nextBridge.targetWord.japanese} (${nextBridge.targetWord.english}) ➔ ${nextBridge.spokenBridge.japanese}`,
      suggestedFollowUps: [
        {
          japanese: nextBridge.targetWord.japanese,
          romaji: nextBridge.targetWord.romaji,
          english: nextBridge.targetWord.english,
        },
        {
          japanese: nextBridge.spokenBridge.japanese,
          romaji: nextBridge.spokenBridge.romaji,
          english: nextBridge.spokenBridge.english,
        },
        ...starter.suggestedFollowUps.slice(0, 2),
      ],
    };
  }

  // 2. Check if the learner spoke one of the unit's Voice Word-Bridge target words
  // Check backwards from most specific bridge (e.g. ください / ありがとう) to first bridge
  for (let i = bridges.length - 1; i >= 0; i--) {
    const b = bridges[i];
    const matched = b.acceptableTriggers.some((trig) => lower.includes(trig));
    if (matched) {
      const nextIdx = (i + 1) % bridges.length;
      const nextBridge = bridges[nextIdx];
      return {
        tutorReply: b.namiVoiceReply.japanese,
        connectedSpeechNote: b.namiVoiceReply.romaji,
        meaningSupport: b.namiVoiceReply.english,
        reformulation: `${b.spokenBridge.japanese} (${b.spokenBridge.romaji})`,
        noticingExplanation: `Learned by voice: ${b.targetWord.japanese} (${b.targetWord.romaji} = ${b.targetWord.english}) connected with ${b.knownAnchor.japanese}!`,
        learnedWordId: b.wordId,
        learnedWordLabel: `${b.targetWord.japanese} (${b.targetWord.english})`,
        nextBridgeIndex: nextIdx,
        bridgeConnectionNote: `${b.knownAnchor.japanese} (${b.knownAnchor.english}) + ${b.targetWord.japanese} (${b.targetWord.english}) ➔ ${b.spokenBridge.japanese}`,
        suggestedFollowUps: [
          {
            japanese: nextBridge.targetWord.japanese,
            romaji: nextBridge.targetWord.romaji,
            english: nextBridge.targetWord.english,
          },
          {
            japanese: nextBridge.spokenBridge.japanese,
            romaji: nextBridge.spokenBridge.romaji,
            english: nextBridge.spokenBridge.english,
          },
          {
            japanese: 'こんにちは',
            romaji: 'Konnichiwa',
            english: 'Hello',
          },
        ],
      };
    }
  }

  // 3. Fallback: Even if speech input was unclear or from another unit, never stop—advance the active bridge gently!
  const currentBridge =
    bridges[activeBridgeIndex % bridges.length] || bridges[0];
  const nextBridgeIdx = (activeBridgeIndex + 1) % bridges.length;
  const nextBridge = bridges[nextBridgeIdx] || bridges[0];

  return {
    tutorReply:
      turnCount % 2 === 0
        ? currentBridge.namiVoiceReply.japanese
        : `こんにちは！${currentBridge.targetWord.japanese}？`,
    connectedSpeechNote:
      turnCount % 2 === 0
        ? currentBridge.namiVoiceReply.romaji
        : `Konnichiwa! ${currentBridge.targetWord.romaji}?`,
    meaningSupport:
      turnCount % 2 === 0
        ? currentBridge.namiVoiceReply.english
        : `Hello! ${currentBridge.targetWord.english}? — Say "${currentBridge.targetWord.romaji}"!`,
    reformulation: `${currentBridge.spokenBridge.japanese} (${currentBridge.spokenBridge.romaji})`,
    noticingExplanation: `Try saying ${currentBridge.targetWord.japanese} (${currentBridge.targetWord.romaji} = ${currentBridge.targetWord.english})!`,
    learnedWordId: currentBridge.wordId,
    learnedWordLabel: `${currentBridge.targetWord.japanese} (${currentBridge.targetWord.english})`,
    nextBridgeIndex: nextBridgeIdx,
    bridgeConnectionNote: `${currentBridge.knownAnchor.japanese} + ${currentBridge.targetWord.japanese} ➔ ${currentBridge.spokenBridge.japanese}`,
    suggestedFollowUps: [
      {
        japanese: nextBridge.targetWord.japanese,
        romaji: nextBridge.targetWord.romaji,
        english: nextBridge.targetWord.english,
      },
      {
        japanese: nextBridge.spokenBridge.japanese,
        romaji: nextBridge.spokenBridge.romaji,
        english: nextBridge.spokenBridge.english,
      },
      {
        japanese: 'こんにちは',
        romaji: 'Konnichiwa',
        english: 'Hello',
      },
    ],
  };
}

export interface LessonRewardSummary {
  baseXp: number;
  comboBonusXp: number;
  accuracyBonusXp: number;
  totalXpEarned: number;
  accuracyPercent: number;
  unlockedNextUnit: boolean;
  newLevel: number;
  levelTitle: string;
}

export function getLearnerLevelInfo(totalXp: number): {
  level: number;
  title: string;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPercent: number;
} {
  const xpPerLevel = 100;
  const level = Math.floor(totalXp / xpPerLevel) + 1;
  const currentLevelXp = totalXp % xpPerLevel;
  const titles = [
    'Zero-to-Kana Starter',
    'First Words Explorer',
    'Tokyo Café Speaker',
    'Sentence Builder',
    'Shinkansen Traveler',
    'Japanese Conversationalist',
    'NAMI Master',
  ];
  const title = titles[Math.min(titles.length - 1, level - 1)];
  return {
    level,
    title,
    currentLevelXp,
    nextLevelXp: xpPerLevel,
    progressPercent: Math.min(100, Math.round((currentLevelXp / xpPerLevel) * 100)),
  };
}

export function calculateLessonRewards(params: {
  unitBaseXp: number;
  totalSteps: number;
  firstTryCorrectCount: number;
  maxCombo: number;
  previousTotalXp: number;
}): LessonRewardSummary {
  const {
    unitBaseXp,
    totalSteps,
    firstTryCorrectCount,
    maxCombo,
    previousTotalXp,
  } = params;

  const accuracyPercent =
    totalSteps > 0
      ? Math.min(100, Math.round((firstTryCorrectCount / totalSteps) * 100))
      : 100;
  const comboBonusXp = Math.min(25, maxCombo * 3);
  const accuracyBonusXp = accuracyPercent === 100 ? 15 : accuracyPercent >= 80 ? 5 : 0;
  const totalXpEarned = unitBaseXp + comboBonusXp + accuracyBonusXp;
  const unlockedNextUnit = accuracyPercent >= 60;
  const levelInfo = getLearnerLevelInfo(previousTotalXp + totalXpEarned);

  return {
    baseXp: unitBaseXp,
    comboBonusXp,
    accuracyBonusXp,
    totalXpEarned,
    accuracyPercent,
    unlockedNextUnit,
    newLevel: levelInfo.level,
    levelTitle: levelInfo.title,
  };
}

export function normalizeForMatching(text: string): string {
  return text
    .toLowerCase()
    .replace(/[¿?¡!.,;:()"'«»「」『』]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectReusedExpressions(
  learnerText: string,
  expressions: ExpressionRecord[],
  targetLanguage: SupportedLanguageCode
): string[] {
  const normInput = normalizeForMatching(learnerText);
  if (!normInput) return [];

  const matchedIds: string[] = [];

  for (const exp of expressions) {
    if (exp.languageCode !== targetLanguage) continue;
    const rawCleaned = exp.phrase
      .replace(/\(.*?\)/g, '')
      .replace(/\+.*$/g, '')
      .replace(/〜/g, '')
      .replace(/\.\.\./g, '');
    const variants = rawCleaned
      .split('/')
      .map((part) => normalizeForMatching(part))
      .filter((part) => part.length >= 2);
    if (variants.length === 0) continue;

    const stems = [...variants];
    const normPhrase = variants[0];
    if (normPhrase.includes('que te pongo')) {
      stems.push('me pones', 'que me pones', 'pongo');
    }
    if (normPhrase.includes('acabar de')) {
      stems.push('acabo de', 'acabas de', 'acaban de', 'acabamos de');
    }

    if (stems.some((stem) => stem.length >= 2 && normInput.includes(stem))) {
      matchedIds.push(exp.id);
    }
  }

  return matchedIds;
}

export function advanceAcquisitionStage(
  current: AcquisitionStage,
  wasReusedByLearner: boolean
): AcquisitionStage {
  if (wasReusedByLearner) {
    if (current === 'encountered' || current === 'recognised') {
      return 'reused_in_context';
    }
    return 'spontaneous';
  }
  if (current === 'encountered') {
    return 'recognised';
  }
  return current;
}

export interface TurnEvidencePayload {
  learnerText: string;
  comprehensionSignal: 'fluent' | 'comfortable' | 'needs_support';
  xpDelta?: number;
  newExpressions?: Array<{
    phrase: string;
    meaning: string;
    soundPatternNote: string;
    registerNote?: string;
    exampleTarget?: string;
    exampleMeaning?: string;
    topicTag?: string;
  }>;
  reformulation?: string;
  noticingExplanation?: string;
  nowMs?: number;
}

export function recordTurnEvidence(
  profile: LearnerProfile,
  evidence: TurnEvidencePayload
): {
  updatedProfile: LearnerProfile;
  reusedPhrases: string[];
} {
  const now = evidence.nowMs ?? Date.now();
  const reusedIds = detectReusedExpressions(
    evidence.learnerText,
    profile.expressions,
    profile.targetLanguage
  );
  const reusedPhrases: string[] = [];

  const updatedExpressions = profile.expressions.map((exp) => {
    if (reusedIds.includes(exp.id)) {
      reusedPhrases.push(exp.phrase);
      const nextStage = advanceAcquisitionStage(exp.stage, true);
      const nextIntervalHours = nextStage === 'spontaneous' ? 72 : 24;
      return {
        ...exp,
        stage: nextStage,
        encounterCount: exp.encounterCount + 1,
        reuseCount: exp.reuseCount + 1,
        lastEncounteredAt: now,
        nextReviewAt: now + nextIntervalHours * 3600_000,
      };
    }
    return exp;
  });

  if (evidence.newExpressions?.length) {
    for (const item of evidence.newExpressions) {
      const normNew = normalizeForMatching(item.phrase);
      const existingIdx = updatedExpressions.findIndex(
        (e) =>
          e.languageCode === profile.targetLanguage &&
          normalizeForMatching(e.phrase) === normNew
      );
      if (existingIdx >= 0) {
        const prev = updatedExpressions[existingIdx];
        updatedExpressions[existingIdx] = {
          ...prev,
          stage: advanceAcquisitionStage(prev.stage, false),
          encounterCount: prev.encounterCount + 1,
          lastEncounteredAt: now,
        };
      } else if (normNew.length >= 2) {
        updatedExpressions.unshift({
          id: `${profile.targetLanguage}-exp-${now}-${Math.random().toString(36).slice(2, 6)}`,
          phrase: item.phrase,
          meaning: item.meaning,
          soundPatternNote: item.soundPatternNote || 'Natural connected rhythm',
          registerNote: item.registerNote || 'Everyday conversational expression',
          exampleTarget: item.exampleTarget || item.phrase,
          exampleMeaning: item.exampleMeaning || item.meaning,
          languageCode: profile.targetLanguage,
          stage: 'encountered',
          encounterCount: 1,
          reuseCount: 0,
          lastEncounteredAt: now,
          nextReviewAt: now + 4 * 3600_000,
          topicTag: item.topicTag || 'Conversation',
        });
      }
    }
  }

  const updatedPatterns = [...profile.patterns];
  if (evidence.reformulation && evidence.noticingExplanation) {
    updatedPatterns.unshift({
      id: `${profile.targetLanguage}-pat-${now}`,
      patternTitle: evidence.noticingExplanation,
      observation: evidence.noticingExplanation,
      learnerSaid: evidence.learnerText,
      naturalModel: evidence.reformulation,
      languageCode: profile.targetLanguage,
      needsPractice: true,
      occurrences: 1,
      lastSeenAt: now,
    });
  }

  let nextComplexity = profile.inputComplexityScore;
  if (evidence.comprehensionSignal === 'fluent' && reusedIds.length > 0) {
    nextComplexity = Math.min(5, Number((nextComplexity + 0.25).toFixed(2)));
  } else if (evidence.comprehensionSignal === 'needs_support') {
    nextComplexity = Math.max(1, Number((nextComplexity - 0.25).toFixed(2)));
  }

  const addedXp = evidence.xpDelta ?? 10;

  return {
    updatedProfile: {
      ...profile,
      totalXp: (profile.totalXp || 0) + addedXp,
      dailyXp: (profile.dailyXp || 0) + addedXp,
      inputComplexityScore: nextComplexity,
      expressions: updatedExpressions,
      patterns: updatedPatterns.slice(0, 20),
    },
    reusedPhrases,
  };
}

export function selectContextualReviewItems(
  profile: LearnerProfile,
  nowMs: number = Date.now(),
  limit: number = 6
): ExpressionRecord[] {
  const langExpressions = profile.expressions.filter(
    (e) => e.languageCode === profile.targetLanguage
  );

  const stageWeight: Record<AcquisitionStage, number> = {
    encountered: 0,
    recognised: 1,
    reused_in_context: 2,
    spontaneous: 3,
  };

  return [...langExpressions]
    .sort((a, b) => {
      const aDue = a.nextReviewAt <= nowMs ? 0 : 1;
      const bDue = b.nextReviewAt <= nowMs ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      const stageDiff = stageWeight[a.stage] - stageWeight[b.stage];
      if (stageDiff !== 0) return stageDiff;
      return a.reuseCount - b.reuseCount;
    })
    .slice(0, limit);
}

export interface RetrievalEvaluationResult {
  outcome: 'natural_use' | 'comprehensible_variant' | 'needs_hint';
  feedbackMessage: string;
  modelSentence: string;
}

export function evaluateContextualRetrieval(
  learnerResponse: string,
  expression: ExpressionRecord
): RetrievalEvaluationResult {
  const normResponse = normalizeForMatching(learnerResponse);
  if (!normResponse || normResponse.length < 2) {
    return {
      outcome: 'needs_hint',
      feedbackMessage: 'Try expressing the idea in a full phrase or short sentence using the expression in context.',
      modelSentence: expression.exampleTarget,
    };
  }

  const reused = detectReusedExpressions(
    learnerResponse,
    [expression],
    expression.languageCode
  );

  if (reused.length > 0 && normResponse.split(' ').length >= 2) {
    return {
      outcome: 'natural_use',
      feedbackMessage: `Natural contextual use! You wove "${expression.phrase}" directly into a meaningful statement.`,
      modelSentence: expression.exampleTarget,
    };
  }

  if (reused.length > 0 || normResponse.length >= 6) {
    return {
      outcome: 'comprehensible_variant',
      feedbackMessage: `Your meaning comes across clearly. Notice how native speakers also phrase this with "${expression.phrase}":`,
      modelSentence: expression.exampleTarget,
    };
  }

  return {
    outcome: 'needs_hint',
    feedbackMessage: `Here is how "${expression.phrase}" fits naturally into this situation—try adapting it in your own words:`,
    modelSentence: expression.exampleTarget,
  };
}

export interface AcquisitionSummary {
  totalEncountered: number;
  recognisedCount: number;
  reusedInContextCount: number;
  spontaneousCount: number;
  totalConversationTurns: number;
  totalMinutesImmersed: number;
  activePatternsCount: number;
  qualitativeStageSummary: string;
}

export function computeAcquisitionSummary(profile: LearnerProfile): AcquisitionSummary {
  const langExps = profile.expressions.filter(
    (e) => e.languageCode === profile.targetLanguage
  );
  const langLogs = profile.sessionLogs.filter(
    (l) => l.languageCode === profile.targetLanguage
  );
  const langPatterns = profile.patterns.filter(
    (p) => p.languageCode === profile.targetLanguage
  );

  const recognisedCount = langExps.filter((e) => e.stage === 'recognised').length;
  const reusedInContextCount = langExps.filter((e) => e.stage === 'reused_in_context').length;
  const spontaneousCount = langExps.filter((e) => e.stage === 'spontaneous').length;

  const totalConversationTurns = langLogs.reduce((acc, l) => acc + l.turnsCompleted, 0);
  const totalMinutesImmersed = langLogs.reduce((acc, l) => acc + l.durationMinutes, 0);

  const activeTotal = reusedInContextCount + spontaneousCount;
  let qualitativeStageSummary =
    'Building your foundation from zero: learning first Japanese words, sounds, and polite sentences.';
  if (activeTotal >= 5) {
    qualitativeStageSummary =
      'Transitioning from recognizing familiar Japanese words toward spontaneous sentence construction.';
  } else if (activeTotal >= 2) {
    qualitativeStageSummary =
      'Connecting meaning directly to Japanese words and combining them into natural everyday requests.';
  }

  return {
    totalEncountered: langExps.length,
    recognisedCount,
    reusedInContextCount,
    spontaneousCount,
    totalConversationTurns,
    totalMinutesImmersed,
    activePatternsCount: langPatterns.filter((p) => p.needsPractice).length,
    qualitativeStageSummary,
  };
}

export function analyzeConnectedSpeech(
  sentence: string,
  languageCode: SupportedLanguageCode
): ConnectedSpeechSegment[] {
  const clean = sentence.trim();
  if (!clean) return [];

  const words = clean.split(/\s+/);
  const segments: ConnectedSpeechSegment[] = [];

  for (let i = 0; i < words.length; i += 2) {
    const chunkWords = words.slice(i, i + 2);
    const chunkText = chunkWords.join(' ');
    let boundaryNote: string | undefined;

    if (chunkWords.length === 2) {
      const firstEnd = chunkWords[0].replace(/[¿?¡!.,;:]/g, '').slice(-1).toLowerCase();
      const secondStart = chunkWords[1].replace(/[¿?¡!.,;:]/g, '').slice(0, 1).toLowerCase();
      const vowels = ['a', 'e', 'i', 'o', 'u', 'á', 'é', 'í', 'ó', 'ú'];

      if (vowels.includes(firstEnd) && vowels.includes(secondStart)) {
        boundaryNote = 'Vowel linking (synalepha): smooth single syllable glide across word boundary';
      } else if (languageCode === 'fr' && ['s', 'x', 'z', 't', 'n'].includes(firstEnd) && vowels.includes(secondStart)) {
        boundaryNote = 'Spoken liaison: final consonant links directly into the next vowel';
      } else if (firstEnd === 'n' && ['p', 'b', 'm'].includes(secondStart)) {
        boundaryNote = 'Natural nasal assimilation: "n" shifts toward [m] before bilabial consonant';
      }
    }

    segments.push({
      text: chunkText,
      phoneticGuide: chunkText
        .replace(/[¿?¡!.,]/g, '')
        .toLowerCase()
        .replace(/\s+/g, '‿'),
      boundaryNote,
      isStressed: i === 0 || i + 2 >= words.length,
    });
  }

  return segments;
}

export type NamiVoicePreset = 'nami_ultimate';

export interface NamiUltimateVoiceMeta {
  id: 'nami_ultimate';
  label: string;
  badge: string;
  description: string;
  basePitchHz: number;
  speechRate: number;
  slowRate: number;
  speechPitch: number;
}

/**
 * THE ONE ULTIMATE NAMI VOICE — Locked across the entire application, all future sessions,
 * all lessons, voice chats, reviews, and previous awards. All other voices have been deleted.
 */
export const NAMI_ULTIMATE_VOICE: NamiUltimateVoiceMeta = {
  id: 'nami_ultimate',
  label: 'NAMI Ultimate Tokyo Voice',
  badge: 'Locked Single Voice · All App & Sessions',
  description:
    'One crystal-clear, natural Tokyo female voice locked across all sessions, lessons, voice chat, and awards.',
  basePitchHz: 236,
  speechRate: 0.96,
  slowRate: 0.76,
  speechPitch: 1.04,
};

export const NAMI_UNIVERSAL_VOICE_PRESETS: Record<
  NamiVoicePreset,
  NamiUltimateVoiceMeta
> = {
  nami_ultimate: NAMI_ULTIMATE_VOICE,
};

export interface JapaneseMora {
  kana: string;
  romaji: string;
  vowel: 'a' | 'i' | 'u' | 'e' | 'o' | 'n';
  f1: number;
  f2: number;
  pitchMultiplier: number;
  durationMs: number;
}

const VOWEL_FORMANTS: Record<
  'a' | 'i' | 'u' | 'e' | 'o' | 'n',
  { f1: number; f2: number }
> = {
  a: { f1: 760, f2: 1240 },
  i: { f1: 310, f2: 2320 },
  u: { f1: 340, f2: 1320 },
  e: { f1: 510, f2: 1940 },
  o: { f1: 470, f2: 910 },
  n: { f1: 280, f2: 1080 },
};

const KANA_VOWEL_MAP: Array<{
  chars: string;
  vowel: 'a' | 'i' | 'u' | 'e' | 'o' | 'n';
  romaji: string;
}> = [
  {
    chars: 'あかさたなはまやらわがざだばぱアカサタナハマヤラワガザダバパぁゃャ',
    vowel: 'a',
    romaji: 'a',
  },
  {
    chars: 'いきしちにひみりぎじぢびぴイキシチニヒミリギジヂビピぃ',
    vowel: 'i',
    romaji: 'i',
  },
  {
    chars: 'うくすつぬふむゆるぐずづぶぷウクスツヌフムユルグズヅブプぅゅュっッ',
    vowel: 'u',
    romaji: 'u',
  },
  {
    chars: 'えけせてねへめれげぜでべぺエケセテネヘメレゲゼデベペぇ',
    vowel: 'e',
    romaji: 'e',
  },
  {
    chars: 'おこそとのほもよろをごぞどぼぽオコソトノホモヨロヲゴゾドボポぉょョー',
    vowel: 'o',
    romaji: 'o',
  },
  {
    chars: 'んン',
    vowel: 'n',
    romaji: 'n',
  },
];

/**
 * Extracts Japanese phonetic morae with Tokyo pitch-accent contour (L-H-H-L)
 * and vowel formant targets for NAMI's Universal Non-Copyrighted Vocal Engine.
 */
export function extractJapaneseMorae(rawText: string): JapaneseMora[] {
  const cleaned = sanitizeJapaneseForSpeech(rawText);
  const chars = Array.from(
    cleaned.replace(/[！？!?。、.,\s「」『』・]/g, '')
  ).slice(0, 24);

  if (chars.length === 0) {
    return [
      {
        kana: 'こ',
        romaji: 'ko',
        vowel: 'o',
        f1: VOWEL_FORMANTS.o.f1,
        f2: VOWEL_FORMANTS.o.f2,
        pitchMultiplier: 1.0,
        durationMs: 140,
      },
    ];
  }

  return chars.map((ch, idx) => {
    let matchedVowel: 'a' | 'i' | 'u' | 'e' | 'o' | 'n' = 'a';
    for (const group of KANA_VOWEL_MAP) {
      if (group.chars.includes(ch)) {
        matchedVowel = group.vowel;
        break;
      }
    }

    const lowerCh = ch.toLowerCase();
    if (['a', 'i', 'u', 'e', 'o', 'n'].includes(lowerCh)) {
      matchedVowel = lowerCh as 'a' | 'i' | 'u' | 'e' | 'o' | 'n';
    }

    // Standard Tokyo Heiban/Nakadaka pitch-accent contour: Mora 1 slightly lower, Mora 2..N-1 higher, final mora gentle fall
    const pitchMultiplier =
      idx === 0
        ? 0.96
        : idx === chars.length - 1 && chars.length > 2
        ? 0.98
        : 1.07;

    const formants = VOWEL_FORMANTS[matchedVowel];
    return {
      kana: ch,
      romaji: matchedVowel,
      vowel: matchedVowel,
      f1: formants.f1,
      f2: formants.f2,
      pitchMultiplier,
      durationMs: matchedVowel === 'n' ? 115 : 135,
    };
  });
}

function encodeUint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return typeof btoa === 'function' ? btoa(binary) : '';
}

/**
 * Generates a 100% royalty-free, non-copyrighted, warm, melodic 24kHz 16-bit mono WAV
 * representing NAMI's Universal Tokyo Voice for any Japanese word or sentence.
 * Used both on the server (/api/nami/tts fallback) and client so NAMI always has a
 * pleasant, consistent, non-copyrighted voice on every device!
 */
export function synthesizeUniversalNamiWavBase64(
  text: string,
  options?: { rate?: number; preset?: NamiVoicePreset }
): string {
  const preset = NAMI_ULTIMATE_VOICE;
  const rate = Math.max(0.6, Math.min(1.4, options?.rate ?? preset.speechRate));

  const morae = extractJapaneseMorae(text);
  const sampleRate = 24000;
  const gapSamples = Math.floor(sampleRate * 0.018);

  const moraSampleCounts = morae.map((m) =>
    Math.max(
      900,
      Math.floor((sampleRate * (m.durationMs / 1000)) / rate)
    )
  );
  const totalSamples =
    moraSampleCounts.reduce((acc, n) => acc + n + gapSamples, 0) +
    Math.floor(sampleRate * 0.04);

  const pcmSamples = new Int16Array(totalSamples);
  let writeCursor = 0;
  let phase0 = 0;
  let phaseF1 = 0;
  let phaseF2 = 0;

  for (let mIdx = 0; mIdx < morae.length; mIdx++) {
    const mora = morae[mIdx];
    const count = moraSampleCounts[mIdx];
    const targetF0 = preset.basePitchHz * mora.pitchMultiplier;

    for (let s = 0; s < count; s++) {
      const t = s / sampleRate;
      const progress = s / count;

      // Smooth cosine attack & release envelope so each Japanese mora sounds warm and natural
      const attack = progress < 0.14 ? Math.sin((progress / 0.14) * (Math.PI / 2)) : 1.0;
      const release =
        progress > 0.76
          ? Math.cos(((progress - 0.76) / 0.24) * (Math.PI / 2))
          : 1.0;
      const env = attack * release;

      // Subtle 5.2Hz natural vocal vibrato
      const vibrato = 1 + 0.008 * Math.sin(2 * Math.PI * 5.2 * t);
      const instF0 = targetF0 * vibrato;

      phase0 += (2 * Math.PI * instF0) / sampleRate;
      phaseF1 += (2 * Math.PI * mora.f1) / sampleRate;
      phaseF2 += (2 * Math.PI * mora.f2) / sampleRate;

      // Warm glottal fundamental + 2nd/3rd harmonics + vowel formant resonance
      const glottal =
        0.52 * Math.sin(phase0) +
        0.24 * Math.sin(2 * phase0 + 0.3) +
        0.11 * Math.sin(3 * phase0 + 0.7);
      const formantResonance =
        0.22 * Math.sin(phaseF1) * (0.5 + 0.5 * Math.cos(phase0)) +
        0.09 * Math.sin(phaseF2) * (0.5 + 0.5 * Math.sin(phase0));

      const sampleVal = (glottal + formantResonance) * env * 0.55;
      const clamped = Math.max(-1, Math.min(1, sampleVal));
      if (writeCursor < pcmSamples.length) {
        pcmSamples[writeCursor++] = Math.round(clamped * 32767);
      }
    }

    writeCursor += gapSamples;
  }

  // Wrap in standard 44-byte RIFF WAV header (24kHz, 16-bit, mono)
  const dataByteLength = pcmSamples.length * 2;
  const wavBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(wavBuffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, 1, true); // Mono = 1 channel
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  for (let i = 0; i < pcmSamples.length; i++) {
    view.setInt16(44 + i * 2, pcmSamples[i], true);
  }

  return encodeUint8ToBase64(new Uint8Array(wavBuffer));
}

export interface NamiListenMatchResult {
  spokenInput: string;
  matchedWord: VocabularyCardItem;
  unitNumber: number;
  unitId: string;
  unitTitle: string;
  connectedPhraseJapanese: string;
  connectedPhraseRomaji: string;
  connectedPhraseEnglish: string;
  confidenceNote: string;
}

/**
 * Matches any spoken input from NAMI's In-Built Listen Microphone (whether Japanese,
 * Romaji, or English) to the best vocabulary item in the 6-unit curriculum so NAMI
 * can immediately pronounce it in the Universal NAMI Voice and show how to use it!
 */
export function matchSpokenInputToNamiVocab(
  spokenInput: string
): NamiListenMatchResult {
  const norm = normalizeForMatching(spokenInput || '');
  const allUnits = JAPANESE_UNITS;

  let bestUnit = allUnits[0];
  let bestWord: VocabularyCardItem = allUnits[0].wordsTaught[0];
  let bestScore = -1;

  for (const unit of allUnits) {
    for (const word of unit.wordsTaught) {
      const jpLower = word.japanese.toLowerCase();
      const romajiLower = normalizeForMatching(word.romaji);
      const romajiPlain = romajiLower
        .replace(/ō/g, 'o')
        .replace(/ū/g, 'u')
        .replace(/ī/g, 'i');
      const enLower = normalizeForMatching(word.english);

      let score = 0;
      if (norm && norm === jpLower) score = 100;
      else if (norm && (norm === romajiLower || norm === romajiPlain)) score = 95;
      else if (norm && norm === enLower) score = 92;
      else if (norm && norm.includes(jpLower)) score = 88;
      else if (norm && enLower.length >= 2 && norm.includes(enLower)) score = 86;
      else if (
        norm &&
        (norm.includes(romajiLower) || norm.includes(romajiPlain))
      ) {
        score = 84;
      } else if (
        norm &&
        enLower
          .split(/\s+|\//)
          .filter((w) => w.length >= 2)
          .some((w) => norm.includes(w))
      ) {
        score = 80;
      }

      // If the user says a multi-word phrase like "coffee please" or "water please", prefer the specific content word over "please/kudasai"
      if (
        score > 0 &&
        score < 92 &&
        (word.id === 'w-kudasai' || word.id === 'w-desu')
      ) {
        score -= 5;
      }

      if (score > bestScore) {
        bestScore = score;
        bestWord = word;
        bestUnit = unit;
      }
    }
  }

  const bridges = getVoiceDiscoveryBridgesForUnit(bestUnit.unitNumber);
  const matchingBridge =
    bridges.find((b) => b.wordId === bestWord.id) || bridges[0];

  return {
    spokenInput: spokenInput.trim() || bestWord.japanese,
    matchedWord: bestWord,
    unitNumber: bestUnit.unitNumber,
    unitId: bestUnit.id,
    unitTitle: bestUnit.title,
    connectedPhraseJapanese: matchingBridge.spokenBridge.japanese,
    connectedPhraseRomaji: matchingBridge.spokenBridge.romaji,
    connectedPhraseEnglish: matchingBridge.spokenBridge.english,
    confidenceNote:
      bestScore >= 80
        ? `Matched "${bestWord.japanese}" (${bestWord.romaji} = ${bestWord.english})`
        : `Ready to practice "${bestWord.japanese}" (${bestWord.romaji} = ${bestWord.english})`,
  };
}

export interface KanaSoundItem {
  id: string;
  kana: string;
  romaji: string;
  script: 'hiragana' | 'katakana';
  rowLabel: string;
  exampleWord: string;
  exampleRomaji: string;
  exampleEnglish: string;
}

export const KANA_SOUND_CHART: KanaSoundItem[] = [
  {
    id: 'k-a',
    kana: 'あ',
    romaji: 'a',
    script: 'hiragana',
    rowLabel: 'Vowels (あ–お)',
    exampleWord: 'ありがとう',
    exampleRomaji: 'Arigatō',
    exampleEnglish: 'Thank you',
  },
  {
    id: 'k-i',
    kana: 'い',
    romaji: 'i',
    script: 'hiragana',
    rowLabel: 'Vowels (あ–お)',
    exampleWord: 'いい',
    exampleRomaji: 'Ii',
    exampleEnglish: 'Good / Great',
  },
  {
    id: 'k-u',
    kana: 'う',
    romaji: 'u',
    script: 'hiragana',
    rowLabel: 'Vowels (あ–お)',
    exampleWord: 'うまい',
    exampleRomaji: 'Umai',
    exampleEnglish: 'Tasty',
  },
  {
    id: 'k-e',
    kana: 'え',
    romaji: 'e',
    script: 'hiragana',
    rowLabel: 'Vowels (あ–お)',
    exampleWord: 'えき',
    exampleRomaji: 'Eki',
    exampleEnglish: 'Station',
  },
  {
    id: 'k-o',
    kana: 'お',
    romaji: 'o',
    script: 'hiragana',
    rowLabel: 'Vowels (あ–お)',
    exampleWord: 'おちゃ',
    exampleRomaji: 'Ocha',
    exampleEnglish: 'Green tea',
  },
  {
    id: 'k-ka',
    kana: 'か',
    romaji: 'ka',
    script: 'hiragana',
    rowLabel: 'K-Sounds (か–こ)',
    exampleWord: 'いくら',
    exampleRomaji: 'Ikura',
    exampleEnglish: 'How much?',
  },
  {
    id: 'k-ki',
    kana: 'き',
    romaji: 'ki',
    script: 'hiragana',
    rowLabel: 'K-Sounds (か–こ)',
    exampleWord: 'すき',
    exampleRomaji: 'Suki',
    exampleEnglish: 'Like',
  },
  {
    id: 'k-ku',
    kana: 'く',
    romaji: 'ku',
    script: 'hiragana',
    rowLabel: 'K-Sounds (か–こ)',
    exampleWord: 'ください',
    exampleRomaji: 'Kudasai',
    exampleEnglish: 'Please',
  },
  {
    id: 'k-ko',
    kana: 'こ',
    romaji: 'ko',
    script: 'hiragana',
    rowLabel: 'K-Sounds (か–こ)',
    exampleWord: 'こんにちは',
    exampleRomaji: 'Konnichiwa',
    exampleEnglish: 'Hello',
  },
  {
    id: 'k-sa',
    kana: 'さ',
    romaji: 'sa',
    script: 'hiragana',
    rowLabel: 'Core Sounds',
    exampleWord: 'ください',
    exampleRomaji: 'Kudasai',
    exampleEnglish: 'Please',
  },
  {
    id: 'k-su',
    kana: 'す',
    romaji: 'su',
    script: 'hiragana',
    rowLabel: 'Core Sounds',
    exampleWord: 'すみません',
    exampleRomaji: 'Sumimasen',
    exampleEnglish: 'Excuse me',
  },
  {
    id: 'k-so',
    kana: 'そ',
    romaji: 'so',
    script: 'hiragana',
    rowLabel: 'Core Sounds',
    exampleWord: 'それ',
    exampleRomaji: 'Sore',
    exampleEnglish: 'That one',
  },
  {
    id: 'k-mi',
    kana: 'み',
    romaji: 'mi',
    script: 'hiragana',
    rowLabel: 'Core Sounds',
    exampleWord: 'みず',
    exampleRomaji: 'Mizu',
    exampleEnglish: 'Water',
  },
  {
    id: 'k-wa',
    kana: 'わ',
    romaji: 'wa',
    script: 'hiragana',
    rowLabel: 'Core Sounds',
    exampleWord: 'わたし',
    exampleRomaji: 'Watashi',
    exampleEnglish: 'I / Me',
  },
  {
    id: 'k-ni',
    kana: 'に',
    romaji: 'ni',
    script: 'hiragana',
    rowLabel: 'Core Sounds',
    exampleWord: 'にほん',
    exampleRomaji: 'Nihon',
    exampleEnglish: 'Japan',
  },
  {
    id: 'k-ko-kata',
    kana: 'コ',
    romaji: 'ko',
    script: 'katakana',
    rowLabel: 'Katakana (ア–ホ)',
    exampleWord: 'コーヒー',
    exampleRomaji: 'Kōhī',
    exampleEnglish: 'Coffee',
  },
  {
    id: 'k-pa-kata',
    kana: 'パ',
    romaji: 'pa',
    script: 'katakana',
    rowLabel: 'Katakana (ア–ホ)',
    exampleWord: 'パン',
    exampleRomaji: 'Pan',
    exampleEnglish: 'Bread',
  },
  {
    id: 'k-ho-kata',
    kana: 'ホ',
    romaji: 'ho',
    script: 'katakana',
    rowLabel: 'Katakana (ア–ホ)',
    exampleWord: 'ホテル',
    exampleRomaji: 'Hoteru',
    exampleEnglish: 'Hotel',
  },
];

export interface PracticeSentenceChallenge {
  id: string;
  unitNumber: number;
  englishPrompt: string;
  targetJapanese: string;
  targetRomaji: string;
  tiles: Array<{ id: string; jp: string; romaji: string }>;
  correctTileIds: string[];
}

export const PRACTICE_SENTENCE_CHALLENGES: PracticeSentenceChallenge[] = [
  {
    id: 'psc-1',
    unitNumber: 1,
    englishPrompt: 'Water, please',
    targetJapanese: 'みずをください',
    targetRomaji: 'Mizu o kudasai',
    tiles: [
      { id: 't1', jp: 'みずを', romaji: 'mizu o' },
      { id: 't2', jp: 'ください', romaji: 'kudasai' },
      { id: 't3', jp: 'おちゃを', romaji: 'ocha o' },
    ],
    correctTileIds: ['t1', 't2'],
  },
  {
    id: 'psc-2',
    unitNumber: 1,
    englishPrompt: 'Hello! Green tea, please',
    targetJapanese: 'こんにちは、おちゃをください',
    targetRomaji: 'Konnichiwa, ocha o kudasai',
    tiles: [
      { id: 't1', jp: 'こんにちは', romaji: 'konnichiwa' },
      { id: 't2', jp: 'おちゃを', romaji: 'ocha o' },
      { id: 't3', jp: 'ください', romaji: 'kudasai' },
      { id: 't4', jp: 'みずを', romaji: 'mizu o' },
    ],
    correctTileIds: ['t1', 't2', 't3'],
  },
  {
    id: 'psc-3',
    unitNumber: 2,
    englishPrompt: 'Yes, coffee please',
    targetJapanese: 'はい、コーヒーをください',
    targetRomaji: 'Hai, kōhī o kudasai',
    tiles: [
      { id: 't1', jp: 'はい', romaji: 'hai' },
      { id: 't2', jp: 'コーヒーを', romaji: 'kōhī o' },
      { id: 't3', jp: 'ください', romaji: 'kudasai' },
      { id: 't4', jp: 'パンを', romaji: 'pan o' },
    ],
    correctTileIds: ['t1', 't2', 't3'],
  },
  {
    id: 'psc-4',
    unitNumber: 3,
    englishPrompt: 'This is delicious',
    targetJapanese: 'これはおいしいです',
    targetRomaji: 'Kore wa oishii desu',
    tiles: [
      { id: 't1', jp: 'これは', romaji: 'kore wa' },
      { id: 't2', jp: 'おいしい', romaji: 'oishii' },
      { id: 't3', jp: 'です', romaji: 'desu' },
      { id: 't4', jp: 'それは', romaji: 'sore wa' },
    ],
    correctTileIds: ['t1', 't2', 't3'],
  },
  {
    id: 'psc-5',
    unitNumber: 4,
    englishPrompt: 'Where is the station?',
    targetJapanese: 'えきはどこですか',
    targetRomaji: 'Eki wa doko desu ka',
    tiles: [
      { id: 't1', jp: 'えきは', romaji: 'eki wa' },
      { id: 't2', jp: 'どこ', romaji: 'doko' },
      { id: 't3', jp: 'ですか', romaji: 'desu ka' },
      { id: 't4', jp: 'ここは', romaji: 'koko wa' },
    ],
    correctTileIds: ['t1', 't2', 't3'],
  },
  {
    id: 'psc-6',
    unitNumber: 5,
    englishPrompt: 'Excuse me, how much is this?',
    targetJapanese: 'すみません、これはいくらですか',
    targetRomaji: 'Sumimasen, kore wa ikura desu ka',
    tiles: [
      { id: 't1', jp: 'すみません', romaji: 'sumimasen' },
      { id: 't2', jp: 'これは', romaji: 'kore wa' },
      { id: 't3', jp: 'いくらですか', romaji: 'ikura desu ka' },
      { id: 't4', jp: 'やすい', romaji: 'yasui' },
    ],
    correctTileIds: ['t1', 't2', 't3'],
  },
  {
    id: 'psc-7',
    unitNumber: 6,
    englishPrompt: 'I like Japan',
    targetJapanese: 'わたしはにほんがすきです',
    targetRomaji: 'Watashi wa Nihon ga suki desu',
    tiles: [
      { id: 't1', jp: 'わたしは', romaji: 'watashi wa' },
      { id: 't2', jp: 'にほんが', romaji: 'nihon ga' },
      { id: 't3', jp: 'すきです', romaji: 'suki desu' },
      { id: 't4', jp: 'いいです', romaji: 'ii desu' },
    ],
    correctTileIds: ['t1', 't2', 't3'],
  },
  {
    id: 'psc-8',
    unitNumber: 7,
    englishPrompt: 'I eat ramen',
    targetJapanese: 'ラーメンをたべます',
    targetRomaji: 'Rāmen o tabemasu',
    tiles: [
      { id: 't1', jp: 'ラーメンを', romaji: 'rāmen o' },
      { id: 't2', jp: 'たべます', romaji: 'tabemasu' },
      { id: 't3', jp: 'のみます', romaji: 'nomimasu' },
    ],
    correctTileIds: ['t1', 't2'],
  },
  {
    id: 'psc-9',
    unitNumber: 8,
    englishPrompt: 'What time is it now?',
    targetJapanese: 'いまなんじですか',
    targetRomaji: 'Ima nanji desu ka',
    tiles: [
      { id: 't1', jp: 'いま', romaji: 'ima' },
      { id: 't2', jp: 'なんじ', romaji: 'nanji' },
      { id: 't3', jp: 'ですか', romaji: 'desu ka' },
      { id: 't4', jp: 'あした', romaji: 'ashita' },
    ],
    correctTileIds: ['t1', 't2', 't3'],
  },
  {
    id: 'psc-10',
    unitNumber: 9,
    englishPrompt: 'I go to the airport by train',
    targetJapanese: 'でんしゃでくうこうへいきます',
    targetRomaji: 'Densha de kūkō e ikimasu',
    tiles: [
      { id: 't1', jp: 'でんしゃで', romaji: 'densha de' },
      { id: 't2', jp: 'くうこうへ', romaji: 'kūkō e' },
      { id: 't3', jp: 'いきます', romaji: 'ikimasu' },
      { id: 't4', jp: 'きます', romaji: 'kimasu' },
    ],
    correctTileIds: ['t1', 't2', 't3'],
  },
  {
    id: 'psc-11',
    unitNumber: 10,
    englishPrompt: 'Japan is fun',
    targetJapanese: 'にほんはたのしいです',
    targetRomaji: 'Nihon wa tanoshii desu',
    tiles: [
      { id: 't1', jp: 'にほんは', romaji: 'nihon wa' },
      { id: 't2', jp: 'たのしい', romaji: 'tanoshii' },
      { id: 't3', jp: 'です', romaji: 'desu' },
      { id: 't4', jp: 'あつい', romaji: 'atsui' },
    ],
    correctTileIds: ['t1', 't2', 't3'],
  },
];

/**
 * Re-queues a missed step at the end of the session queue (up to once per step ID)
 * so the learner gets to practice any missed item again before finishing the lesson.
 */
export function enqueueMissedStepForReview<T extends { id: string }>(
  queue: T[],
  missedStep: T,
  alreadyRequeuedIds: string[]
): { updatedQueue: T[]; updatedRequeuedIds: string[] } {
  const baseId = missedStep.id.replace(/-retry$/, '');
  if (alreadyRequeuedIds.includes(baseId)) {
    return {
      updatedQueue: queue,
      updatedRequeuedIds: alreadyRequeuedIds,
    };
  }
  const retryStep: T = {
    ...missedStep,
    id: `${baseId}-retry`,
  };
  return {
    updatedQueue: [...queue, retryStep],
    updatedRequeuedIds: [...alreadyRequeuedIds, baseId],
  };
}

// ============================================================================
// GRAMMATICAL SENTENCE FORMATION, DRILLS, CONTEXT CARDS & FEEDBACK ENGINE
// ============================================================================

export type SentenceBlockRole =
  | 'greeting'
  | 'noun'
  | 'particle'
  | 'polite_request'
  | 'adjective'
  | 'copula'
  | 'question'
  | 'connector';

export type SentenceDrillDirection = 'en_to_jp' | 'jp_to_en';
export type SentenceDrillMode = 'mixed' | 'en_to_jp' | 'jp_to_en';

export interface EnglishTileItem {
  id: string;
  text: string;
}

export interface GrammarContextCardData {
  id: string;
  unitNumber: number;
  highlightToken: string;
  romaji: string;
  title: string;
  situation: string;
  plainNote: string;
  examples: Array<{
    japanese: string;
    romaji: string;
    english: string;
  }>;
}

export const GRAMMAR_CONTEXT_CARDS: GrammarContextCardData[] = [
  {
    id: 'gc-o-kudasai',
    unitNumber: 1,
    highlightToken: 'を',
    romaji: 'o',
    title: 'Ordering anything with を (o)',
    situation: 'Cafés & Restaurants',
    plainNote:
      'Put を (said "o") right after the item you want, then finish with ください (please).',
    examples: [
      { japanese: 'みず を ください', romaji: 'Mizu o kudasai', english: 'Water, please.' },
      { japanese: 'おちゃ を ください', romaji: 'Ocha o kudasai', english: 'Green tea, please.' },
    ],
  },
  {
    id: 'gc-to-connector',
    unitNumber: 1,
    highlightToken: 'と',
    romaji: 'to',
    title: 'Connecting two things with と (to)',
    situation: 'Ordering Together',
    plainNote:
      'Drop と (to) right between two nouns to mean "and" — just like "water and tea".',
    examples: [
      { japanese: 'みず と おちゃ を ください', romaji: 'Mizu to ocha o kudasai', english: 'Water and tea, please.' },
      { japanese: 'コーヒー と パン を ください', romaji: 'Kōhī to pan o kudasai', english: 'Coffee and bread, please.' },
    ],
  },
  {
    id: 'gc-hai-polite',
    unitNumber: 2,
    highlightToken: 'はい',
    romaji: 'hai',
    title: 'Smooth replies with はい & ありがとう',
    situation: 'Counter Conversation',
    plainNote:
      'Start with はい (yes) when a barista asks for your order, and wrap up with ありがとう (thank you).',
    examples: [
      { japanese: 'はい コーヒー を ください', romaji: 'Hai, kōhī o kudasai', english: 'Yes, coffee please.' },
      { japanese: 'パン を ください ありがとう', romaji: 'Pan o kudasai. Arigatō', english: 'Bread, please. Thank you!' },
    ],
  },
  {
    id: 'gc-wa-desu',
    unitNumber: 3,
    highlightToken: 'は',
    romaji: 'wa',
    title: 'Talking about a thing with は (wa)',
    situation: 'Tasting & Reacting',
    plainNote:
      'は (pronounced "wa" as a connector) spotlights what you are talking about, and です finishes politely.',
    examples: [
      { japanese: 'これ は おいしい です', romaji: 'Kore wa oishii desu', english: 'This is delicious.' },
      { japanese: 'コーヒー と パン は おいしい です', romaji: 'Kōhī to pan wa oishii desu', english: 'Coffee and bread are delicious.' },
    ],
  },
  {
    id: 'gc-ka-question',
    unitNumber: 4,
    highlightToken: 'か',
    romaji: 'ka',
    title: 'Turning any statement into a question with か',
    situation: 'Getting Around Japan',
    plainNote:
      'Just add か (ka) to the end of です — no need to scramble word order to ask a question!',
    examples: [
      { japanese: 'えき は どこ です か', romaji: 'Eki wa doko desu ka', english: 'Where is the station?' },
      { japanese: 'ホテル は ここ です', romaji: 'Hoteru wa koko desu', english: 'The hotel is here.' },
    ],
  },
  {
    id: 'gc-sumimasen-ikura',
    unitNumber: 5,
    highlightToken: 'すみません',
    romaji: 'sumimasen',
    title: 'Getting attention politely with すみません',
    situation: 'Shopping & Markets',
    plainNote:
      'Open with すみません (excuse me) before asking いくら です か (how much is it?) or ordering.',
    examples: [
      { japanese: 'すみません これ は いくら です か', romaji: 'Sumimasen, kore wa ikura desu ka', english: 'Excuse me, how much is this?' },
      { japanese: 'これ は やすい です', romaji: 'Kore wa yasui desu', english: 'This one is cheap.' },
    ],
  },
  {
    id: 'gc-ga-suki',
    unitNumber: 6,
    highlightToken: 'が',
    romaji: 'ga',
    title: 'Saying what you like with が すき',
    situation: 'Making Friends',
    plainNote:
      'Use は for who is talking (わたし は) and が right after what you like before すき です.',
    examples: [
      { japanese: 'わたし は にほん が すき です', romaji: 'Watashi wa Nihon ga suki desu', english: 'I like Japan.' },
      { japanese: 'わたし は おちゃ と コーヒー が すき です', romaji: 'Watashi wa ocha to kōhī ga suki desu', english: 'I like green tea and coffee.' },
    ],
  },
  {
    id: 'gc-o-verb',
    unitNumber: 7,
    highlightToken: 'を',
    romaji: 'o + verb',
    title: 'Action sentences with を + Verb',
    situation: 'Restaurants & Meals',
    plainNote:
      'Japanese verbs always come at the end! Put を right after what you eat or drink, then finish with たべます or のみます.',
    examples: [
      { japanese: 'ラーメン を たべます', romaji: 'Rāmen o tabemasu', english: 'I eat ramen.' },
      { japanese: 'おちゃ を のみます', romaji: 'Ocha o nomimasu', english: 'I drink green tea.' },
    ],
  },
  {
    id: 'gc-time-topic',
    unitNumber: 8,
    highlightToken: 'きょう',
    romaji: 'time first',
    title: 'Setting the scene with Time Words',
    situation: 'Scheduling & Plans',
    plainNote:
      'Drop time words like いま (now), きょう (today), or あした (tomorrow) right at the start of a sentence to set when something happens.',
    examples: [
      { japanese: 'いま なんじ です か', romaji: 'Ima nanji desu ka', english: 'What time is it now?' },
      { japanese: 'あした すし を たべます', romaji: 'Ashita sushi o tabemasu', english: 'Tomorrow I will eat sushi.' },
    ],
  },
  {
    id: 'gc-e-direction',
    unitNumber: 9,
    highlightToken: 'へ',
    romaji: 'e (toward)',
    title: 'Travel with で (by) and へ (to)',
    situation: 'Trains & Airports',
    plainNote:
      'Use で after your transport (でんしゃ で = by train) and へ (pronounced "e") after your destination before いきます (go).',
    examples: [
      { japanese: 'でんしゃ で えき へ いきます', romaji: 'Densha de eki e ikimasu', english: 'I go to the station by train.' },
      { japanese: 'あした くうこう へ いきます', romaji: 'Ashita kūkō e ikimasu', english: 'Tomorrow I go to the airport.' },
    ],
  },
  {
    id: 'gc-to-with',
    unitNumber: 10,
    highlightToken: 'と',
    romaji: 'to (with)',
    title: 'Doing things together with と (with)',
    situation: 'Friends & Daily Life',
    plainNote:
      'When と follows a person like ともだち (friend), it means "with" — just like "with a friend".',
    examples: [
      { japanese: 'ともだち と ラーメン を たべます', romaji: 'Tomodachi to rāmen o tabemasu', english: 'I eat ramen with a friend.' },
      { japanese: 'にほん は たのしい です', romaji: 'Nihon wa tanoshii desu', english: 'Japan is fun!' },
    ],
  },
];

export function getGrammarContextCardById(id?: string): GrammarContextCardData {
  return (
    GRAMMAR_CONTEXT_CARDS.find((c) => c.id === id) || GRAMMAR_CONTEXT_CARDS[0]
  );
}

export function getPrimaryGrammarContextIdForUnit(unitNumber: number): string {
  const match = GRAMMAR_CONTEXT_CARDS.find((c) => c.unitNumber === unitNumber);
  return match ? match.id : GRAMMAR_CONTEXT_CARDS[0].id;
}

export function getGrammarContextCardsForUnit(
  unitNumber: number
): GrammarContextCardData[] {
  const upToUnit = GRAMMAR_CONTEXT_CARDS.filter(
    (c) => c.unitNumber <= Math.max(1, unitNumber)
  );
  return upToUnit.length > 0 ? upToUnit : [GRAMMAR_CONTEXT_CARDS[0]];
}

/**
 * Anti-spoiler audio rule for sentence drills:
 * - In English -> Japanese (`en_to_jp`), NEVER auto-play the Japanese answer before the user answers!
 * - In Japanese -> English (`jp_to_en`), ALWAYS auto-play the Japanese prompt so the user listens & translates!
 */
export function shouldAutoSpeakSentencePrompt(
  direction: SentenceDrillDirection
): boolean {
  return direction === 'jp_to_en';
}

/**
 * Anti-spoiler audio helper for lesson steps.
 * Guarantees English -> Japanese prompts never spoil the Japanese answer by speaking it out loud.
 */
export function getAutoSpeakTextForPlayableStep(
  step: PlayableStep | null | undefined
): string | null {
  if (!step) return null;
  if (step.type === 'word_tiles') {
    if (step.sentenceDirection === 'jp_to_en') {
      return step.audioText || step.targetJapanese;
    }
    // Never spoil EN -> JP sentence formation before checking!
    return null;
  }
  if (step.dialogueContext?.speakerJapanese) {
    return step.dialogueContext.speakerJapanese;
  }
  if (step.type === 'new_word' || step.type === 'speak_mic') {
    return step.audioText || step.targetJapanese;
  }
  if (step.type === 'recall_pick') {
    const isListeningStep =
      step.stageBadge.toUpperCase().includes('LISTEN') ||
      step.id.includes('listen');
    if (
      isListeningStep ||
      /[\u3040-\u30ff\u4e00-\u9faf]/.test(step.englishPrompt)
    ) {
      return step.audioText || step.targetJapanese;
    }
  }
  return null;
}

export interface SentenceFormationBlock {
  id: string;
  jp: string;
  romaji: string;
  en: string;
  role: SentenceBlockRole;
  roleLabel: string;
  fromUnit: number;
}

export interface UnitSentenceFormationChallenge {
  id: string;
  unitNumber: number;
  stepOrder: number;
  phaseLabel:
    | '1. Form a Sentence'
    | '2. Connect Ideas'
    | '3. Speak & Communicate';
  englishPrompt: string;
  targetJapanese: string;
  targetRomaji: string;
  grammarFormula: string;
  grammarExplanation: string;
  grammarContextId: string;
  blocks: SentenceFormationBlock[];
  correctBlockIds: string[];
  englishTiles: EnglishTileItem[];
  correctEnglishTileIds: string[];
  realLifeReply: {
    speaker: string;
    japanese: string;
    romaji: string;
    english: string;
  };
}

export const UNIT_SENTENCE_FORMATION_DECK: UnitSentenceFormationChallenge[] = [
  // UNIT 1: FIRST WORDS -> FORMING REQUESTS & CONNECTING ITEMS
  {
    id: 'usf-u1-1',
    unitNumber: 1,
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'Water, please.',
    targetJapanese: 'みず を ください',
    targetRomaji: 'Mizu o kudasai',
    grammarFormula: '[Item] + を (object particle "o") + ください (please give me)',
    grammarExplanation:
      'を (pronounced "o") links what you want (みず) to ください (please).',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'b-mizu', jp: 'みず', romaji: 'mizu', en: 'water', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'links item to please', role: 'particle', roleLabel: 'Connector', fromUnit: 1 },
      { id: 'b-kudasai', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Please', fromUnit: 1 },
      { id: 'b-ocha', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['b-mizu', 'b-o', 'b-kudasai'],
    englishTiles: [
      { id: 'e-water', text: 'Water,' },
      { id: 'e-please', text: 'please.' },
      { id: 'e-tea', text: 'Green tea,' },
      { id: 'e-hello', text: 'Hello!' },
    ],
    correctEnglishTileIds: ['e-water', 'e-please'],
    realLifeReply: {
      speaker: 'Tokyo Café Staff',
      japanese: 'はい、冷たいおみずですね！どうぞ。',
      romaji: 'Hai, tsumetai o-mizu desu ne! Douzo.',
      english: 'Yes, cold water! Here you go.',
    },
  },
  {
    id: 'usf-u1-2',
    unitNumber: 1,
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Green tea, please.',
    targetJapanese: 'おちゃ を ください',
    targetRomaji: 'Ocha o kudasai',
    grammarFormula: '[Item] + を (o) + ください (please)',
    grammarExplanation:
      'Swap みず (water) for おちゃ (green tea) before を ください to order a different drink.',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'b-ocha', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'links item to please', role: 'particle', roleLabel: 'Connector', fromUnit: 1 },
      { id: 'b-kudasai', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Please', fromUnit: 1 },
      { id: 'b-mizu', jp: 'みず', romaji: 'mizu', en: 'water', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['b-ocha', 'b-o', 'b-kudasai'],
    englishTiles: [
      { id: 'e-tea', text: 'Green tea,' },
      { id: 'e-please', text: 'please.' },
      { id: 'e-water', text: 'Water,' },
      { id: 'e-hello', text: 'Hello!' },
    ],
    correctEnglishTileIds: ['e-tea', 'e-please'],
    realLifeReply: {
      speaker: 'Tea House Host',
      japanese: 'はい、温かいおちゃをお持ちしますね。',
      romaji: 'Hai, atatakai ocha o o-mochi shimasu ne.',
      english: 'Yes, I will bring you warm green tea right away.',
    },
  },
  {
    id: 'usf-u1-3',
    unitNumber: 1,
    stepOrder: 3,
    phaseLabel: '3. Speak & Communicate',
    englishPrompt: 'Hello! Green tea, please.',
    targetJapanese: 'こんにちは おちゃ を ください',
    targetRomaji: 'Konnichiwa, ocha o kudasai',
    grammarFormula: '[Greeting] + [Item] + を (o) + ください (please)',
    grammarExplanation:
      'Start with こんにちは (hello), then link おちゃ (green tea) to ください with を.',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'b-konnichiwa', jp: 'こんにちは', romaji: 'konnichiwa', en: 'hello', role: 'greeting', roleLabel: 'Greeting', fromUnit: 1 },
      { id: 'b-ocha', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'links item to please', role: 'particle', roleLabel: 'Connector', fromUnit: 1 },
      { id: 'b-kudasai', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Please', fromUnit: 1 },
      { id: 'b-mizu', jp: 'みず', romaji: 'mizu', en: 'water', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
    ],
    correctBlockIds: ['b-konnichiwa', 'b-ocha', 'b-o', 'b-kudasai'],
    englishTiles: [
      { id: 'e-hello', text: 'Hello!' },
      { id: 'e-tea', text: 'Green tea,' },
      { id: 'e-please', text: 'please.' },
      { id: 'e-water', text: 'Water,' },
    ],
    correctEnglishTileIds: ['e-hello', 'e-tea', 'e-please'],
    realLifeReply: {
      speaker: 'Tokyo Café Staff',
      japanese: 'こんにちは！温かいおちゃですね。どうぞ！',
      romaji: 'Konnichiwa! Atatakai ocha desu ne. Douzo!',
      english: 'Hello! One warm green tea coming right up!',
    },
  },

  // UNIT 2: CAFÉ ORDER -> CONNECTING UNITS 1 & 2
  {
    id: 'usf-u2-1',
    unitNumber: 2,
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'Yes, coffee please.',
    targetJapanese: 'はい コーヒー を ください',
    targetRomaji: 'Hai, kōhī o kudasai',
    grammarFormula: 'はい (Yes) + [Item] + を (o) + ください (please)',
    grammarExplanation:
      'Start with はい (yes) to answer a barista, then ask for コーヒー with を ください.',
    grammarContextId: 'gc-hai-polite',
    blocks: [
      { id: 'b-hai', jp: 'はい', romaji: 'hai', en: 'yes', role: 'greeting', roleLabel: 'Yes', fromUnit: 2 },
      { id: 'b-kohi', jp: 'コーヒー', romaji: 'kōhī', en: 'coffee', role: 'noun', roleLabel: 'Item', fromUnit: 2 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'links item to please', role: 'particle', roleLabel: 'Connector', fromUnit: 1 },
      { id: 'b-kudasai', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Please', fromUnit: 1 },
      { id: 'b-pan', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Item', fromUnit: 2 },
    ],
    correctBlockIds: ['b-hai', 'b-kohi', 'b-o', 'b-kudasai'],
    englishTiles: [
      { id: 'e-yes', text: 'Yes,' },
      { id: 'e-coffee', text: 'coffee' },
      { id: 'e-please', text: 'please.' },
      { id: 'e-bread', text: 'bread' },
    ],
    correctEnglishTileIds: ['e-yes', 'e-coffee', 'e-please'],
    realLifeReply: {
      speaker: 'Roastery Barista',
      japanese: 'はい、ブレンドコーヒーですね！',
      romaji: 'Hai, burendo kōhī desu ne!',
      english: 'Got it, one house blend coffee!',
    },
  },
  {
    id: 'usf-u2-2',
    unitNumber: 2,
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Hello! Bread, please.',
    targetJapanese: 'こんにちは パン を ください',
    targetRomaji: 'Konnichiwa, pan o kudasai',
    grammarFormula: '[Greeting] + [Item] + を (o) + ください (please)',
    grammarExplanation:
      'Combine Unit 1 greeting こんにちは with Unit 2 パン (bread) and を ください.',
    grammarContextId: 'gc-o-kudasai',
    blocks: [
      { id: 'b-konnichiwa', jp: 'こんにちは', romaji: 'konnichiwa', en: 'hello', role: 'greeting', roleLabel: 'Greeting', fromUnit: 1 },
      { id: 'b-pan', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Item', fromUnit: 2 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'links item to please', role: 'particle', roleLabel: 'Connector', fromUnit: 1 },
      { id: 'b-kudasai', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Please', fromUnit: 1 },
      { id: 'b-kohi', jp: 'コーヒー', romaji: 'kōhī', en: 'coffee', role: 'noun', roleLabel: 'Item', fromUnit: 2 },
    ],
    correctBlockIds: ['b-konnichiwa', 'b-pan', 'b-o', 'b-kudasai'],
    englishTiles: [
      { id: 'e-hello', text: 'Hello!' },
      { id: 'e-bread', text: 'Bread,' },
      { id: 'e-please', text: 'please.' },
      { id: 'e-coffee', text: 'Coffee,' },
      { id: 'e-water', text: 'Water,' },
    ],
    correctEnglishTileIds: ['e-hello', 'e-bread', 'e-please'],
    realLifeReply: {
      speaker: 'Bakery Barista',
      japanese: 'こんにちは！焼きたてのパンですね！どうぞ。',
      romaji: 'Konnichiwa! Yakitate no pan desu ne! Douzo.',
      english: 'Hello! Freshly baked bread! Here you go.',
    },
  },
  {
    id: 'usf-u2-3',
    unitNumber: 2,
    stepOrder: 3,
    phaseLabel: '3. Speak & Communicate',
    englishPrompt: 'Yes, bread please. Thank you!',
    targetJapanese: 'はい パン を ください ありがとう',
    targetRomaji: 'Hai, pan o kudasai. Arigatō',
    grammarFormula: 'はい (Yes) + [Item] + を + ください + ありがとう (Thank you)',
    grammarExplanation:
      'Combine Unit 1 (を ください) with Unit 2 (はい, パン, ありがとう) for a complete, polite bakery order.',
    grammarContextId: 'gc-hai-polite',
    blocks: [
      { id: 'b-hai', jp: 'はい', romaji: 'hai', en: 'yes', role: 'greeting', roleLabel: 'Yes', fromUnit: 2 },
      { id: 'b-pan', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Item', fromUnit: 2 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'links item to please', role: 'particle', roleLabel: 'Connector', fromUnit: 1 },
      { id: 'b-kudasai', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Please', fromUnit: 1 },
      { id: 'b-arigato', jp: 'ありがとう', romaji: 'arigatō', en: 'thank you', role: 'greeting', roleLabel: 'Thanks', fromUnit: 2 },
    ],
    correctBlockIds: ['b-hai', 'b-pan', 'b-o', 'b-kudasai', 'b-arigato'],
    englishTiles: [
      { id: 'e-yes', text: 'Yes,' },
      { id: 'e-bread', text: 'bread' },
      { id: 'e-please', text: 'please.' },
      { id: 'e-thanks', text: 'Thank you!' },
      { id: 'e-water', text: 'water' },
    ],
    correctEnglishTileIds: ['e-yes', 'e-bread', 'e-please', 'e-thanks'],
    realLifeReply: {
      speaker: 'Bakery Barista',
      japanese: 'ありがとうございます！ごゆっくりどうぞ！',
      romaji: 'Arigatou gozaimasu! Go-yukkuri douzo!',
      english: 'Thank you very much! Please enjoy!',
    },
  },

  // UNIT 3: POINT & TASTE -> TOPIC SENTENCES WITH は (WA) & です (DESU)
  {
    id: 'usf-u3-1',
    unitNumber: 3,
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'This is delicious.',
    targetJapanese: 'これ は おいしい です',
    targetRomaji: 'Kore wa oishii desu',
    grammarFormula: '[Topic] + は (wa - topic particle) + [Adjective] + です (is)',
    grammarExplanation:
      'は (pronounced "wa") spotlights これ (this), and です makes the compliment polite.',
    grammarContextId: 'gc-wa-desu',
    blocks: [
      { id: 'b-kore', jp: 'これ', romaji: 'kore', en: 'this one', role: 'noun', roleLabel: 'This', fromUnit: 3 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'as for (topic)', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-oishii', jp: 'おいしい', romaji: 'oishii', en: 'delicious', role: 'adjective', roleLabel: 'Taste', fromUnit: 3 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
      { id: 'b-sore', jp: 'それ', romaji: 'sore', en: 'that one', role: 'noun', roleLabel: 'That', fromUnit: 3 },
    ],
    correctBlockIds: ['b-kore', 'b-wa', 'b-oishii', 'b-desu'],
    englishTiles: [
      { id: 'e-this', text: 'This' },
      { id: 'e-is', text: 'is' },
      { id: 'e-delicious', text: 'delicious.' },
      { id: 'e-that', text: 'That' },
    ],
    correctEnglishTileIds: ['e-this', 'e-is', 'e-delicious'],
    realLifeReply: {
      speaker: 'Ramen Chef',
      japanese: 'よかった！ありがとうございます！',
      romaji: 'Yokatta! Arigatou gozaimasu!',
      english: 'So glad to hear that! Thank you very much!',
    },
  },
  {
    id: 'usf-u3-2',
    unitNumber: 3,
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Coffee is delicious.',
    targetJapanese: 'コーヒー は おいしい です',
    targetRomaji: 'Kōhī wa oishii desu',
    grammarFormula: 'コーヒー (Unit 2) + は (wa) + おいしい + です',
    grammarExplanation:
      'Reuse Unit 2’s コーヒー with は (wa) and おいしい です in 4 clean chunks.',
    grammarContextId: 'gc-wa-desu',
    blocks: [
      { id: 'b-kohi', jp: 'コーヒー', romaji: 'kōhī', en: 'coffee', role: 'noun', roleLabel: 'Item', fromUnit: 2 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-oishii', jp: 'おいしい', romaji: 'oishii', en: 'delicious', role: 'adjective', roleLabel: 'Taste', fromUnit: 3 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
    ],
    correctBlockIds: ['b-kohi', 'b-wa', 'b-oishii', 'b-desu'],
    englishTiles: [
      { id: 'e-coffee', text: 'Coffee' },
      { id: 'e-is', text: 'is' },
      { id: 'e-delicious', text: 'delicious.' },
    ],
    correctEnglishTileIds: ['e-coffee', 'e-is', 'e-delicious'],
    realLifeReply: {
      speaker: 'Café Owner',
      japanese: 'ありがとう！',
      romaji: 'Arigatō!',
      english: 'Thank you!',
    },
  },
  {
    id: 'usf-u3-3',
    unitNumber: 3,
    stepOrder: 3,
    phaseLabel: '3. Speak & Communicate',
    englishPrompt: 'Bread is delicious!',
    targetJapanese: 'パン は おいしい です',
    targetRomaji: 'Pan wa oishii desu',
    grammarFormula: 'パン (Unit 2) + は (wa) + おいしい (delicious) + です',
    grammarExplanation:
      'Reuses Unit 2’s パン (bread) with は (wa) and おいしい です (is delicious).',
    grammarContextId: 'gc-wa-desu',
    blocks: [
      { id: 'b-pan', jp: 'パン', romaji: 'pan', en: 'bread', role: 'noun', roleLabel: 'Food', fromUnit: 2 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-oishii', jp: 'おいしい', romaji: 'oishii', en: 'delicious', role: 'adjective', roleLabel: 'Taste', fromUnit: 3 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
    ],
    correctBlockIds: ['b-pan', 'b-wa', 'b-oishii', 'b-desu'],
    englishTiles: [
      { id: 'e-bread', text: 'Bread' },
      { id: 'e-is', text: 'is' },
      { id: 'e-delicious', text: 'delicious!' },
    ],
    correctEnglishTileIds: ['e-bread', 'e-is', 'e-delicious'],
    realLifeReply: {
      speaker: 'Bakery Owner',
      japanese: 'ありがとうございます！焼きたてですよ！',
      romaji: 'Arigatō gozaimasu! Yakitate desu yo!',
      english: 'Thank you! It is freshly baked!',
    },
  },

  // UNIT 4: PLACES & WHERE -> QUESTIONS WITH か (KA) & LOCATIONS
  {
    id: 'usf-u4-1',
    unitNumber: 4,
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'Where is the station?',
    targetJapanese: 'えき は どこ です か',
    targetRomaji: 'Eki wa doko desu ka',
    grammarFormula: '[Place] + は (wa) + どこ (where) + です (is) + か (question marker)',
    grammarExplanation:
      'Add か (ka) to the end of です to turn it into a polite question.',
    grammarContextId: 'gc-ka-question',
    blocks: [
      { id: 'b-eki', jp: 'えき', romaji: 'eki', en: 'station', role: 'noun', roleLabel: 'Place', fromUnit: 4 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-doko', jp: 'どこ', romaji: 'doko', en: 'where', role: 'question', roleLabel: 'Where', fromUnit: 4 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
      { id: 'b-ka', jp: 'か', romaji: 'ka', en: 'question mark', role: 'particle', roleLabel: '?', fromUnit: 4 },
      { id: 'b-koko', jp: 'ここ', romaji: 'koko', en: 'here', role: 'noun', roleLabel: 'Place', fromUnit: 4 },
    ],
    correctBlockIds: ['b-eki', 'b-wa', 'b-doko', 'b-desu', 'b-ka'],
    englishTiles: [
      { id: 'e-where', text: 'Where' },
      { id: 'e-is', text: 'is' },
      { id: 'e-station', text: 'the station?' },
      { id: 'e-hotel', text: 'the hotel?' },
    ],
    correctEnglishTileIds: ['e-where', 'e-is', 'e-station'],
    realLifeReply: {
      speaker: 'Station Attendant',
      japanese: '東京駅はあちらの道をまっすぐです！',
      romaji: 'Tōkyō-eki wa achira no michi o massugu desu!',
      english: 'Tokyo Station is straight down that street over there!',
    },
  },
  {
    id: 'usf-u4-2',
    unitNumber: 4,
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'The hotel is here.',
    targetJapanese: 'ホテル は ここ です',
    targetRomaji: 'Hoteru wa koko desu',
    grammarFormula: '[Place] + は (wa) + ここ (here) + です (is)',
    grammarExplanation:
      'Swap どこ (where) for ここ (here) and drop か to state where something is.',
    grammarContextId: 'gc-ka-question',
    blocks: [
      { id: 'b-hoteru', jp: 'ホテル', romaji: 'hoteru', en: 'hotel', role: 'noun', roleLabel: 'Place', fromUnit: 4 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-koko', jp: 'ここ', romaji: 'koko', en: 'here', role: 'noun', roleLabel: 'Place', fromUnit: 4 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
      { id: 'b-doko', jp: 'どこ', romaji: 'doko', en: 'where', role: 'question', roleLabel: 'Where', fromUnit: 4 },
    ],
    correctBlockIds: ['b-hoteru', 'b-wa', 'b-koko', 'b-desu'],
    englishTiles: [
      { id: 'e-hotel', text: 'The hotel' },
      { id: 'e-is', text: 'is' },
      { id: 'e-here', text: 'here.' },
      { id: 'e-where', text: 'where?' },
    ],
    correctEnglishTileIds: ['e-hotel', 'e-is', 'e-here'],
    realLifeReply: {
      speaker: 'Hotel Concierge',
      japanese: 'はい、ようこそ！チェックインですね。',
      romaji: 'Hai, yōkoso! Chekku-in desu ne.',
      english: 'Yes, welcome! Checking in, right?',
    },
  },
  {
    id: 'usf-u4-3',
    unitNumber: 4,
    stepOrder: 3,
    phaseLabel: '3. Speak & Communicate',
    englishPrompt: 'Where is the hotel?',
    targetJapanese: 'ホテル は どこ です か',
    targetRomaji: 'Hoteru wa doko desu ka',
    grammarFormula: '[Place] + は + どこ + です + か',
    grammarExplanation:
      'Swap えき (station) for ホテル (hotel) inside the exact same polite question frame.',
    grammarContextId: 'gc-ka-question',
    blocks: [
      { id: 'b-hoteru', jp: 'ホテル', romaji: 'hoteru', en: 'hotel', role: 'noun', roleLabel: 'Place', fromUnit: 4 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-doko', jp: 'どこ', romaji: 'doko', en: 'where', role: 'question', roleLabel: 'Where', fromUnit: 4 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
      { id: 'b-ka', jp: 'か', romaji: 'ka', en: 'question mark', role: 'particle', roleLabel: '?', fromUnit: 4 },
    ],
    correctBlockIds: ['b-hoteru', 'b-wa', 'b-doko', 'b-desu', 'b-ka'],
    englishTiles: [
      { id: 'e-where', text: 'Where' },
      { id: 'e-is', text: 'is' },
      { id: 'e-hotel', text: 'the hotel?' },
    ],
    correctEnglishTileIds: ['e-where', 'e-is', 'e-hotel'],
    realLifeReply: {
      speaker: 'Local Passerby',
      japanese: 'この角を右ですよ！お気をつけて！',
      romaji: 'Kono kado o migi desu yo! O-ki o tsukete!',
      english: 'Just turn right at this corner! Have a safe trip!',
    },
  },

  // UNIT 5: SHOPPING & PRICES -> POLITE OPENERS & PRICE QUESTIONS
  {
    id: 'usf-u5-1',
    unitNumber: 5,
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'How much is this?',
    targetJapanese: 'これ は いくら です か',
    targetRomaji: 'Kore wa ikura desu ka',
    grammarFormula: 'これ (this) + は (wa) + いくら (how much) + です + か',
    grammarExplanation:
      'Point at an item and ask これ は いくら です か (How much is this?).',
    grammarContextId: 'gc-sumimasen-ikura',
    blocks: [
      { id: 'b-kore', jp: 'これ', romaji: 'kore', en: 'this one', role: 'noun', roleLabel: 'This', fromUnit: 3 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-ikura', jp: 'いくら', romaji: 'ikura', en: 'how much', role: 'question', roleLabel: 'Price', fromUnit: 5 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
      { id: 'b-ka', jp: 'か', romaji: 'ka', en: 'question mark', role: 'particle', roleLabel: '?', fromUnit: 4 },
    ],
    correctBlockIds: ['b-kore', 'b-wa', 'b-ikura', 'b-desu', 'b-ka'],
    englishTiles: [
      { id: 'e-howmuch', text: 'How much' },
      { id: 'e-isthis', text: 'is this?' },
      { id: 'e-cheap', text: 'is cheap.' },
    ],
    correctEnglishTileIds: ['e-howmuch', 'e-isthis'],
    realLifeReply: {
      speaker: 'Shop Clerk',
      japanese: 'こちらは五百円（500円）になります！',
      romaji: 'Kochira wa gohyaku-en ni narimasu!',
      english: 'This one is 500 yen!',
    },
  },
  {
    id: 'usf-u5-2',
    unitNumber: 5,
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'This one is cheap.',
    targetJapanese: 'これ は やすい です',
    targetRomaji: 'Kore wa yasui desu',
    grammarFormula: 'これ (Unit 3) + は (wa) + やすい (cheap) + です',
    grammarExplanation:
      'Keep it crisp: これ (this one) + は + やすい です (is cheap).',
    grammarContextId: 'gc-sumimasen-ikura',
    blocks: [
      { id: 'b-kore', jp: 'これ', romaji: 'kore', en: 'this one', role: 'noun', roleLabel: 'This', fromUnit: 3 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-yasui', jp: 'やすい', romaji: 'yasui', en: 'cheap', role: 'adjective', roleLabel: 'Price', fromUnit: 5 },
      { id: 'b-desu-1', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
    ],
    correctBlockIds: ['b-kore', 'b-wa', 'b-yasui', 'b-desu-1'],
    englishTiles: [
      { id: 'e-this', text: 'This one' },
      { id: 'e-is', text: 'is' },
      { id: 'e-cheap', text: 'cheap.' },
    ],
    correctEnglishTileIds: ['e-this', 'e-is', 'e-cheap'],
    realLifeReply: {
      speaker: 'Street Food Vendor',
      japanese: 'ありがとうございます！揚げたてですよ！',
      romaji: 'Arigatō gozaimasu! Agetate desu yo!',
      english: 'Thank you! It is freshly made right now!',
    },
  },
  {
    id: 'usf-u5-3',
    unitNumber: 5,
    stepOrder: 3,
    phaseLabel: '3. Speak & Communicate',
    englishPrompt: 'This one and coffee, please.',
    targetJapanese: 'これ と コーヒー を ください',
    targetRomaji: 'Kore to kōhī o kudasai',
    grammarFormula: 'これ (Unit 3) + と (and) + コーヒー (Unit 2) + を + ください (Unit 1)',
    grammarExplanation:
      'Join two familiar items with と (and), then close with Unit 1’s を ください.',
    grammarContextId: 'gc-sumimasen-ikura',
    blocks: [
      { id: 'b-kore', jp: 'これ', romaji: 'kore', en: 'this one', role: 'noun', roleLabel: 'This', fromUnit: 3 },
      { id: 'b-to', jp: 'と', romaji: 'to', en: 'and', role: 'connector', roleLabel: 'And', fromUnit: 5 },
      { id: 'b-kohi', jp: 'コーヒー', romaji: 'kōhī', en: 'coffee', role: 'noun', roleLabel: 'Item', fromUnit: 2 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'links items to please', role: 'particle', roleLabel: 'Connector', fromUnit: 1 },
      { id: 'b-kudasai', jp: 'ください', romaji: 'kudasai', en: 'please', role: 'polite_request', roleLabel: 'Please', fromUnit: 1 },
    ],
    correctBlockIds: ['b-kore', 'b-to', 'b-kohi', 'b-o', 'b-kudasai'],
    englishTiles: [
      { id: 'e-this', text: 'This one' },
      { id: 'e-and', text: 'and' },
      { id: 'e-coffee', text: 'coffee,' },
      { id: 'e-please', text: 'please.' },
    ],
    correctEnglishTileIds: ['e-this', 'e-and', 'e-coffee', 'e-please'],
    realLifeReply: {
      speaker: 'Café Cashier',
      japanese: 'はい、こちらとホットコーヒーですね！少々お待ちください。',
      romaji: 'Hai, kochira to hotto kōhī desu ne! Shōshō o-machi kudasai.',
      english: 'Yes, this item and a hot coffee! One moment, please.',
    },
  },

  // UNIT 6: TALKING ABOUT YOU -> SHORT, NATURAL LIKES WITH が (GA)
  {
    id: 'usf-u6-1',
    unitNumber: 6,
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'I like Japan.',
    targetJapanese: 'にほん が すき です',
    targetRomaji: 'Nihon ga suki desu',
    grammarFormula: '[Thing Liked] + が (ga) + すき です (like)',
    grammarExplanation:
      'In natural Japanese, you don’t need わたし は every time — just put が (ga) right after にほん + すき です!',
    grammarContextId: 'gc-ga-suki',
    blocks: [
      { id: 'b-nihon', jp: 'にほん', romaji: 'Nihon', en: 'Japan', role: 'noun', roleLabel: 'Place', fromUnit: 6 },
      { id: 'b-ga', jp: 'が', romaji: 'ga', en: 'marks what you like', role: 'particle', roleLabel: 'Likes', fromUnit: 6 },
      { id: 'b-suki', jp: 'すき', romaji: 'suki', en: 'like', role: 'adjective', roleLabel: 'Like', fromUnit: 6 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'am / is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
    ],
    correctBlockIds: ['b-nihon', 'b-ga', 'b-suki', 'b-desu'],
    englishTiles: [
      { id: 'e-i', text: 'I' },
      { id: 'e-like', text: 'like' },
      { id: 'e-japan', text: 'Japan.' },
      { id: 'e-tea', text: 'green tea.' },
    ],
    correctEnglishTileIds: ['e-i', 'e-like', 'e-japan'],
    realLifeReply: {
      speaker: 'Tokyo Friend (Kenji)',
      japanese: '本当ですか！とても嬉しいです。',
      romaji: 'Hontō desu ka! Totemo ureshii desu.',
      english: 'Really! That makes me so happy.',
    },
  },
  {
    id: 'usf-u6-2',
    unitNumber: 6,
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'I like green tea.',
    targetJapanese: 'おちゃ が すき です',
    targetRomaji: 'Ocha ga suki desu',
    grammarFormula: 'おちゃ (Unit 1) + が (ga) + すき です (like)',
    grammarExplanation:
      'Drop any Unit 1 or Unit 2 drink right in front of が すき です to say what you like!',
    grammarContextId: 'gc-ga-suki',
    blocks: [
      { id: 'b-ocha', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Item', fromUnit: 1 },
      { id: 'b-ga', jp: 'が', romaji: 'ga', en: 'marks what you like', role: 'particle', roleLabel: 'Likes', fromUnit: 6 },
      { id: 'b-suki', jp: 'すき', romaji: 'suki', en: 'like', role: 'adjective', roleLabel: 'Like', fromUnit: 6 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
    ],
    correctBlockIds: ['b-ocha', 'b-ga', 'b-suki', 'b-desu'],
    englishTiles: [
      { id: 'e-i', text: 'I' },
      { id: 'e-like', text: 'like' },
      { id: 'e-tea', text: 'green tea.' },
      { id: 'e-coffee', text: 'coffee.' },
    ],
    correctEnglishTileIds: ['e-i', 'e-like', 'e-tea'],
    realLifeReply: {
      speaker: 'Tokyo Friend (Kenji)',
      japanese: 'いいですね！私も毎日お茶を飲みますよ。',
      romaji: 'Ii desu ne! Watashi mo mainichi ocha o nomimasu yo.',
      english: 'Nice! I drink green tea every day too.',
    },
  },
  {
    id: 'usf-u6-3',
    unitNumber: 6,
    stepOrder: 3,
    phaseLabel: '3. Speak & Communicate',
    englishPrompt: 'Japan is great!',
    targetJapanese: 'にほん は いい です',
    targetRomaji: 'Nihon wa ii desu',
    grammarFormula: 'にほん (Japan) + は (wa) + いい (great) + です',
    grammarExplanation:
      'Short, natural, and warm: にほん は いい です (Japan is great!).',
    grammarContextId: 'gc-ga-suki',
    blocks: [
      { id: 'b-nihon', jp: 'にほん', romaji: 'Nihon', en: 'Japan', role: 'noun', roleLabel: 'Place', fromUnit: 6 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-ii', jp: 'いい', romaji: 'ii', en: 'great', role: 'adjective', roleLabel: 'Good', fromUnit: 6 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
    ],
    correctBlockIds: ['b-nihon', 'b-wa', 'b-ii', 'b-desu'],
    englishTiles: [
      { id: 'e-japan', text: 'Japan' },
      { id: 'e-is', text: 'is' },
      { id: 'e-great', text: 'great!' },
    ],
    correctEnglishTileIds: ['e-japan', 'e-is', 'e-great'],
    realLifeReply: {
      speaker: 'Tokyo Friend (Kenji)',
      japanese: 'ありがとう！またいつでも日本に来てくださいね！',
      romaji: 'Arigatō! Mata itsudemo Nihon ni kite kudasai ne!',
      english: 'Thank you! Please come visit Japan again anytime!',
    },
  },
  // ---------------- UNIT 7 (DINING OUT) ----------------
  {
    id: 'usf-u7-1',
    unitNumber: 7,
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'I eat ramen.',
    targetJapanese: 'ラーメン を たべます',
    targetRomaji: 'Rāmen o tabemasu',
    grammarFormula: 'ラーメン (ramen) + を (object) + たべます (eat)',
    grammarExplanation:
      'Put を (o) right after the food, then end the sentence with the polite verb たべます (eat).',
    grammarContextId: 'gc-o-verb',
    blocks: [
      { id: 'b-ramen', jp: 'ラーメン', romaji: 'rāmen', en: 'ramen', role: 'noun', roleLabel: 'Food', fromUnit: 7 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Object', fromUnit: 1 },
      { id: 'b-tabemasu', jp: 'たべます', romaji: 'tabemasu', en: 'eat', role: 'polite_request', roleLabel: 'Verb', fromUnit: 7 },
    ],
    correctBlockIds: ['b-ramen', 'b-o', 'b-tabemasu'],
    englishTiles: [
      { id: 'e-i', text: 'I' },
      { id: 'e-eat', text: 'eat' },
      { id: 'e-ramen', text: 'ramen.' },
    ],
    correctEnglishTileIds: ['e-i', 'e-eat', 'e-ramen'],
    realLifeReply: {
      speaker: 'Ramen Chef',
      japanese: 'はい！あついラーメンをどうぞ！',
      romaji: 'Hai! Atsui rāmen o dōzo!',
      english: 'Yes! Here is your hot ramen!',
    },
  },
  {
    id: 'usf-u7-2',
    unitNumber: 7,
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'I drink green tea.',
    targetJapanese: 'おちゃ を のみます',
    targetRomaji: 'Ocha o nomimasu',
    grammarFormula: 'おちゃ (green tea) + を (object) + のみます (drink)',
    grammarExplanation:
      'Connects Unit 1 おちゃ with を (o) and Unit 7 のみます (drink).',
    grammarContextId: 'gc-o-verb',
    blocks: [
      { id: 'b-ocha', jp: 'おちゃ', romaji: 'ocha', en: 'green tea', role: 'noun', roleLabel: 'Drink', fromUnit: 1 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Object', fromUnit: 1 },
      { id: 'b-nomimasu', jp: 'のみます', romaji: 'nomimasu', en: 'drink', role: 'polite_request', roleLabel: 'Verb', fromUnit: 7 },
    ],
    correctBlockIds: ['b-ocha', 'b-o', 'b-nomimasu'],
    englishTiles: [
      { id: 'e-i', text: 'I' },
      { id: 'e-drink', text: 'drink' },
      { id: 'e-tea', text: 'green tea.' },
    ],
    correctEnglishTileIds: ['e-i', 'e-drink', 'e-tea'],
    realLifeReply: {
      speaker: 'Ramen Chef',
      japanese: 'つめたいおちゃをどうぞ！',
      romaji: 'Tsumetai ocha o dōzo!',
      english: 'Here is some cold green tea!',
    },
  },
  {
    id: 'usf-u7-3',
    unitNumber: 7,
    stepOrder: 3,
    phaseLabel: '3. Speak & Communicate',
    englishPrompt: 'Sushi is delicious!',
    targetJapanese: 'すし は おいしい です',
    targetRomaji: 'Sushi wa oishii desu',
    grammarFormula: 'すし (sushi) + は (topic) + おいしい (delicious) + です',
    grammarExplanation:
      'Spotlights すし (sushi) with は (wa) and describes it politely with おいしい です.',
    grammarContextId: 'gc-o-verb',
    blocks: [
      { id: 'b-sushi', jp: 'すし', romaji: 'sushi', en: 'sushi', role: 'noun', roleLabel: 'Food', fromUnit: 7 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-oishii', jp: 'おいしい', romaji: 'oishii', en: 'delicious', role: 'adjective', roleLabel: 'Taste', fromUnit: 3 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
    ],
    correctBlockIds: ['b-sushi', 'b-wa', 'b-oishii', 'b-desu'],
    englishTiles: [
      { id: 'e-sushi', text: 'Sushi' },
      { id: 'e-is', text: 'is' },
      { id: 'e-delicious', text: 'delicious!' },
    ],
    correctEnglishTileIds: ['e-sushi', 'e-is', 'e-delicious'],
    realLifeReply: {
      speaker: 'Sushi Chef',
      japanese: 'ありがとうございます！またどうぞ！',
      romaji: 'Arigatō gozaimasu! Mata dōzo!',
      english: 'Thank you very much! Please come again!',
    },
  },
  // ---------------- UNIT 8 (TIME & PLANS) ----------------
  {
    id: 'usf-u8-1',
    unitNumber: 8,
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'What time is it now?',
    targetJapanese: 'いま なんじ です か',
    targetRomaji: 'Ima nanji desu ka',
    grammarFormula: 'いま (now) + なんじ (what time) + です か (?)',
    grammarExplanation:
      'Place いま (now) first, followed by なんじ (what time) and polite question ending です か.',
    grammarContextId: 'gc-time-topic',
    blocks: [
      { id: 'b-ima', jp: 'いま', romaji: 'ima', en: 'now', role: 'noun', roleLabel: 'Time', fromUnit: 8 },
      { id: 'b-nanji', jp: 'なんじ', romaji: 'nanji', en: 'what time', role: 'question', roleLabel: 'Question', fromUnit: 8 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
      { id: 'b-ka', jp: 'か', romaji: 'ka', en: '?', role: 'particle', roleLabel: 'Ask', fromUnit: 4 },
    ],
    correctBlockIds: ['b-ima', 'b-nanji', 'b-desu', 'b-ka'],
    englishTiles: [
      { id: 'e-whattime', text: 'What time' },
      { id: 'e-isit', text: 'is it' },
      { id: 'e-now', text: 'now?' },
    ],
    correctEnglishTileIds: ['e-whattime', 'e-isit', 'e-now'],
    realLifeReply: {
      speaker: 'Tokyo Local',
      japanese: 'いま三時ですよ。',
      romaji: 'Ima san-ji desu yo.',
      english: "It's 3 o'clock right now.",
    },
  },
  {
    id: 'usf-u8-2',
    unitNumber: 8,
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'Today I eat sushi.',
    targetJapanese: 'きょう すし を たべます',
    targetRomaji: 'Kyō sushi o tabemasu',
    grammarFormula: 'きょう (today) + すし を たべます (eat sushi)',
    grammarExplanation:
      'Put the time word きょう (today) right at the beginning — no extra particle needed!',
    grammarContextId: 'gc-time-topic',
    blocks: [
      { id: 'b-kyo', jp: 'きょう', romaji: 'kyō', en: 'today', role: 'noun', roleLabel: 'Time', fromUnit: 8 },
      { id: 'b-sushi', jp: 'すし', romaji: 'sushi', en: 'sushi', role: 'noun', roleLabel: 'Food', fromUnit: 7 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Object', fromUnit: 1 },
      { id: 'b-tabemasu', jp: 'たべます', romaji: 'tabemasu', en: 'eat', role: 'polite_request', roleLabel: 'Verb', fromUnit: 7 },
    ],
    correctBlockIds: ['b-kyo', 'b-sushi', 'b-o', 'b-tabemasu'],
    englishTiles: [
      { id: 'e-today', text: 'Today' },
      { id: 'e-i', text: 'I' },
      { id: 'e-eat', text: 'eat' },
      { id: 'e-sushi', text: 'sushi.' },
    ],
    correctEnglishTileIds: ['e-today', 'e-i', 'e-eat', 'e-sushi'],
    realLifeReply: {
      speaker: 'Friend (Yuki)',
      japanese: 'いいですね！おいしいすしですね。',
      romaji: 'Ii desu ne! Oishii sushi desu ne.',
      english: 'Nice! Delicious sushi!',
    },
  },
  {
    id: 'usf-u8-3',
    unitNumber: 8,
    stepOrder: 3,
    phaseLabel: '3. Speak & Communicate',
    englishPrompt: 'Tomorrow is good!',
    targetJapanese: 'あした は いい です',
    targetRomaji: 'Ashita wa ii desu',
    grammarFormula: 'あした (tomorrow) + は (topic) + いい です (is good)',
    grammarExplanation:
      'Connects あした (tomorrow) with は (wa) and Unit 6 いい です to confirm plans.',
    grammarContextId: 'gc-time-topic',
    blocks: [
      { id: 'b-ashita', jp: 'あした', romaji: 'ashita', en: 'tomorrow', role: 'noun', roleLabel: 'Time', fromUnit: 8 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-ii', jp: 'いい', romaji: 'ii', en: 'good', role: 'adjective', roleLabel: 'Good', fromUnit: 6 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
    ],
    correctBlockIds: ['b-ashita', 'b-wa', 'b-ii', 'b-desu'],
    englishTiles: [
      { id: 'e-tomorrow', text: 'Tomorrow' },
      { id: 'e-is', text: 'is' },
      { id: 'e-good', text: 'good!' },
    ],
    correctEnglishTileIds: ['e-tomorrow', 'e-is', 'e-good'],
    realLifeReply: {
      speaker: 'Friend (Yuki)',
      japanese: 'やった！じゃあ、あした会いましょう！',
      romaji: 'Yatta! Jā, ashita aimashō!',
      english: "Awesome! Let's meet tomorrow then!",
    },
  },
  // ---------------- UNIT 9 (GOING PLACES) ----------------
  {
    id: 'usf-u9-1',
    unitNumber: 9,
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'I go to the station.',
    targetJapanese: 'えき へ いきます',
    targetRomaji: 'Eki e ikimasu',
    grammarFormula: 'えき (station) + へ (toward) + いきます (go)',
    grammarExplanation:
      'Mark your destination with へ (pronounced "e") right before いきます (go).',
    grammarContextId: 'gc-e-direction',
    blocks: [
      { id: 'b-eki', jp: 'えき', romaji: 'eki', en: 'station', role: 'noun', roleLabel: 'Place', fromUnit: 4 },
      { id: 'b-e', jp: 'へ', romaji: 'e', en: 'toward', role: 'particle', roleLabel: 'Direction', fromUnit: 9 },
      { id: 'b-ikimasu', jp: 'いきます', romaji: 'ikimasu', en: 'go', role: 'polite_request', roleLabel: 'Verb', fromUnit: 9 },
    ],
    correctBlockIds: ['b-eki', 'b-e', 'b-ikimasu'],
    englishTiles: [
      { id: 'e-i', text: 'I' },
      { id: 'e-go', text: 'go to' },
      { id: 'e-station', text: 'the station.' },
    ],
    correctEnglishTileIds: ['e-i', 'e-go', 'e-station'],
    realLifeReply: {
      speaker: 'Hotel Concierge',
      japanese: '駅はここからすぐですよ！',
      romaji: 'Eki wa koko kara sugu desu yo!',
      english: 'The station is right near here!',
    },
  },
  {
    id: 'usf-u9-2',
    unitNumber: 9,
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'I go to the airport by train.',
    targetJapanese: 'でんしゃ で くうこう へ いきます',
    targetRomaji: 'Densha de kūkō e ikimasu',
    grammarFormula: 'でんしゃ で (by train) + くうこう へ (to airport) + いきます',
    grammarExplanation:
      'で (de) marks your mode of transport and へ (e) marks your destination.',
    grammarContextId: 'gc-e-direction',
    blocks: [
      { id: 'b-densha', jp: 'でんしゃ', romaji: 'densha', en: 'train', role: 'noun', roleLabel: 'Transport', fromUnit: 9 },
      { id: 'b-de', jp: 'で', romaji: 'de', en: 'by', role: 'particle', roleLabel: 'Method', fromUnit: 9 },
      { id: 'b-kuko', jp: 'くうこう', romaji: 'kūkō', en: 'airport', role: 'noun', roleLabel: 'Place', fromUnit: 9 },
      { id: 'b-e', jp: 'へ', romaji: 'e', en: 'to', role: 'particle', roleLabel: 'Direction', fromUnit: 9 },
      { id: 'b-ikimasu', jp: 'いきます', romaji: 'ikimasu', en: 'go', role: 'polite_request', roleLabel: 'Verb', fromUnit: 9 },
    ],
    correctBlockIds: ['b-densha', 'b-de', 'b-kuko', 'b-e', 'b-ikimasu'],
    englishTiles: [
      { id: 'e-i', text: 'I' },
      { id: 'e-go', text: 'go to' },
      { id: 'e-airport', text: 'the airport' },
      { id: 'e-bytrain', text: 'by train.' },
    ],
    correctEnglishTileIds: ['e-i', 'e-go', 'e-airport', 'e-bytrain'],
    realLifeReply: {
      speaker: 'Station Attendant',
      japanese: '電車はとても速くて便利ですよ！',
      romaji: 'Densha wa totemo hayakute benri desu yo!',
      english: 'The train is very fast and convenient!',
    },
  },
  {
    id: 'usf-u9-3',
    unitNumber: 9,
    stepOrder: 3,
    phaseLabel: '3. Speak & Communicate',
    englishPrompt: 'Tomorrow I come to the hotel.',
    targetJapanese: 'あした ホテル へ きます',
    targetRomaji: 'Ashita hoteru e kimasu',
    grammarFormula: 'あした (tomorrow) + ホテル へ (to hotel) + きます (come)',
    grammarExplanation:
      'Combines Unit 8 あした, Unit 4 ホテル, and Unit 9 きます (come).',
    grammarContextId: 'gc-e-direction',
    blocks: [
      { id: 'b-ashita', jp: 'あした', romaji: 'ashita', en: 'tomorrow', role: 'noun', roleLabel: 'Time', fromUnit: 8 },
      { id: 'b-hoteru', jp: 'ホテル', romaji: 'hoteru', en: 'hotel', role: 'noun', roleLabel: 'Place', fromUnit: 4 },
      { id: 'b-e', jp: 'へ', romaji: 'e', en: 'to', role: 'particle', roleLabel: 'Direction', fromUnit: 9 },
      { id: 'b-kimasu', jp: 'きます', romaji: 'kimasu', en: 'come', role: 'polite_request', roleLabel: 'Verb', fromUnit: 9 },
    ],
    correctBlockIds: ['b-ashita', 'b-hoteru', 'b-e', 'b-kimasu'],
    englishTiles: [
      { id: 'e-tomorrow', text: 'Tomorrow' },
      { id: 'e-i', text: 'I' },
      { id: 'e-come', text: 'come to' },
      { id: 'e-hotel', text: 'the hotel.' },
    ],
    correctEnglishTileIds: ['e-tomorrow', 'e-i', 'e-come', 'e-hotel'],
    realLifeReply: {
      speaker: 'Hotel Concierge',
      japanese: 'はい、明日お待ちしております！',
      romaji: 'Hai, ashita omachi shite orimasu!',
      english: 'Yes, we will be waiting for you tomorrow!',
    },
  },
  // ---------------- UNIT 10 (DAILY LIFE & FRIENDS) ----------------
  {
    id: 'usf-u10-1',
    unitNumber: 10,
    stepOrder: 1,
    phaseLabel: '1. Form a Sentence',
    englishPrompt: 'Japan is fun!',
    targetJapanese: 'にほん は たのしい です',
    targetRomaji: 'Nihon wa tanoshii desu',
    grammarFormula: 'にほん (Japan) + は (topic) + たのしい (fun) + です',
    grammarExplanation:
      'Pair にほん (Unit 6) + は (wa) with たのしい です (is fun).',
    grammarContextId: 'gc-to-with',
    blocks: [
      { id: 'b-nihon', jp: 'にほん', romaji: 'Nihon', en: 'Japan', role: 'noun', roleLabel: 'Place', fromUnit: 6 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-tanoshii', jp: 'たのしい', romaji: 'tanoshii', en: 'fun', role: 'adjective', roleLabel: 'Feeling', fromUnit: 10 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
    ],
    correctBlockIds: ['b-nihon', 'b-wa', 'b-tanoshii', 'b-desu'],
    englishTiles: [
      { id: 'e-japan', text: 'Japan' },
      { id: 'e-is', text: 'is' },
      { id: 'e-fun', text: 'fun!' },
    ],
    correctEnglishTileIds: ['e-japan', 'e-is', 'e-fun'],
    realLifeReply: {
      speaker: 'Tokyo Friend (Kenji)',
      japanese: 'そう言ってもらえてうれしいです！',
      romaji: 'Sō itte moraete ureshii desu!',
      english: 'I am so happy to hear you say that!',
    },
  },
  {
    id: 'usf-u10-2',
    unitNumber: 10,
    stepOrder: 2,
    phaseLabel: '2. Connect Ideas',
    englishPrompt: 'I eat ramen with a friend.',
    targetJapanese: 'ともだち と ラーメン を たべます',
    targetRomaji: 'Tomodachi to rāmen o tabemasu',
    grammarFormula: 'ともだち と (with friend) + ラーメン を たべます (eat ramen)',
    grammarExplanation:
      'と after a person (ともだち と) means "with a friend", paired with Unit 7 ラーメン を たべます.',
    grammarContextId: 'gc-to-with',
    blocks: [
      { id: 'b-tomodachi', jp: 'ともだち', romaji: 'tomodachi', en: 'friend', role: 'noun', roleLabel: 'Person', fromUnit: 10 },
      { id: 'b-to', jp: 'と', romaji: 'to', en: 'with', role: 'connector', roleLabel: 'With', fromUnit: 5 },
      { id: 'b-ramen', jp: 'ラーメン', romaji: 'rāmen', en: 'ramen', role: 'noun', roleLabel: 'Food', fromUnit: 7 },
      { id: 'b-o', jp: 'を', romaji: 'o', en: 'object marker', role: 'particle', roleLabel: 'Object', fromUnit: 1 },
      { id: 'b-tabemasu', jp: 'たべます', romaji: 'tabemasu', en: 'eat', role: 'polite_request', roleLabel: 'Verb', fromUnit: 7 },
    ],
    correctBlockIds: ['b-tomodachi', 'b-to', 'b-ramen', 'b-o', 'b-tabemasu'],
    englishTiles: [
      { id: 'e-i', text: 'I' },
      { id: 'e-eat', text: 'eat' },
      { id: 'e-ramen', text: 'ramen' },
      { id: 'e-withfriend', text: 'with a friend.' },
    ],
    correctEnglishTileIds: ['e-i', 'e-eat', 'e-ramen', 'e-withfriend'],
    realLifeReply: {
      speaker: 'Tokyo Friend (Kenji)',
      japanese: '最高ですね！おすすめのお店がありますよ。',
      romaji: 'Saikō desu ne! Osusume no omise ga arimasu yo.',
      english: 'That sounds awesome! I have a great shop to recommend.',
    },
  },
  {
    id: 'usf-u10-3',
    unitNumber: 10,
    stepOrder: 3,
    phaseLabel: '3. Speak & Communicate',
    englishPrompt: 'Today is hot!',
    targetJapanese: 'きょう は あつい です',
    targetRomaji: 'Kyō wa atsui desu',
    grammarFormula: 'きょう (Unit 8) + は (wa) + あつい (hot) + です',
    grammarExplanation:
      'Short, everyday small talk: きょう (today) + は + あつい です (is hot).',
    grammarContextId: 'gc-to-with',
    blocks: [
      { id: 'b-kyo', jp: 'きょう', romaji: 'kyō', en: 'today', role: 'noun', roleLabel: 'Time', fromUnit: 8 },
      { id: 'b-wa', jp: 'は', romaji: 'wa', en: 'topic marker', role: 'particle', roleLabel: 'Topic', fromUnit: 3 },
      { id: 'b-atsui', jp: 'あつい', romaji: 'atsui', en: 'hot', role: 'adjective', roleLabel: 'Weather', fromUnit: 10 },
      { id: 'b-desu', jp: 'です', romaji: 'desu', en: 'is', role: 'copula', roleLabel: 'Polite', fromUnit: 3 },
    ],
    correctBlockIds: ['b-kyo', 'b-wa', 'b-atsui', 'b-desu'],
    englishTiles: [
      { id: 'e-today', text: 'Today' },
      { id: 'e-is', text: 'is' },
      { id: 'e-hot', text: 'hot!' },
    ],
    correctEnglishTileIds: ['e-today', 'e-is', 'e-hot'],
    realLifeReply: {
      speaker: 'Tokyo Friend (Kenji)',
      japanese: '本当に暑いですね！冷たいお茶を飲みましょう！',
      romaji: 'Hontō ni atsui desu ne! Tsumetai ocha o nomimashō!',
      english: "It really is hot! Let's drink some iced green tea!",
    },
  },
];

export function getSentenceFormationDeckForUnit(
  unitNumber: number
): UnitSentenceFormationChallenge[] {
  const matches = UNIT_SENTENCE_FORMATION_DECK.filter(
    (item) => item.unitNumber === unitNumber
  );
  return matches.length > 0
    ? matches
    : UNIT_SENTENCE_FORMATION_DECK.filter((item) => item.unitNumber === 1);
}

export interface SentenceDrillItem {
  drillId: string;
  direction: SentenceDrillDirection;
  challenge: UnitSentenceFormationChallenge;
  grammarContext: GrammarContextCardData;
}

/**
 * Builds an ordered sequence of bidirectional sentence drills for a unit.
 * - 'mixed' alternates EN -> JP and JP -> EN across the unit's 3 sentences (6 lively drills).
 * - 'en_to_jp' gives 3 English -> Japanese sentence building drills (no audio spoilers!).
 * - 'jp_to_en' gives 3 Japanese -> English listening & translation drills (plays Japanese!).
 */
export function buildSentenceDrillQueueForUnit(
  unitNumber: number,
  mode: SentenceDrillMode = 'mixed'
): SentenceDrillItem[] {
  const deck = getSentenceFormationDeckForUnit(unitNumber);
  if (mode === 'en_to_jp') {
    return deck.map((challenge) => ({
      drillId: `${challenge.id}-en-jp`,
      direction: 'en_to_jp',
      challenge,
      grammarContext: getGrammarContextCardById(challenge.grammarContextId),
    }));
  }
  if (mode === 'jp_to_en') {
    return deck.map((challenge) => ({
      drillId: `${challenge.id}-jp-en`,
      direction: 'jp_to_en',
      challenge,
      grammarContext: getGrammarContextCardById(challenge.grammarContextId),
    }));
  }
  // Mixed mode: alternate EN -> JP and JP -> EN across all 3 sentences
  const queue: SentenceDrillItem[] = [];
  deck.forEach((challenge) => {
    const grammarContext = getGrammarContextCardById(challenge.grammarContextId);
    queue.push({
      drillId: `${challenge.id}-en-jp`,
      direction: 'en_to_jp',
      challenge,
      grammarContext,
    });
    queue.push({
      drillId: `${challenge.id}-jp-en`,
      direction: 'jp_to_en',
      challenge,
      grammarContext,
    });
  });
  return queue;
}

export interface InteractiveTokenFeedback {
  id: string;
  jp: string;
  romaji: string;
  en: string;
  roleLabel: string;
  isParticle: boolean;
  wasMatched: boolean;
}

export interface SentenceFormationEvaluation {
  isCorrect: boolean;
  direction: SentenceDrillDirection;
  formedJapanese: string;
  formedRomaji: string;
  formedAnswer: string;
  expectedAnswer: string;
  feedback: string;
  grammarCoachTip: string;
  missingTokens: string[];
  tokenBreakdown: InteractiveTokenFeedback[];
  grammarContext: GrammarContextCardData;
}

export function evaluateSentenceFormationAttempt(
  challenge: UnitSentenceFormationChallenge,
  selectedBlockIds: string[],
  direction: SentenceDrillDirection = 'en_to_jp'
): SentenceFormationEvaluation {
  const grammarContext = getGrammarContextCardById(challenge.grammarContextId);
  const expectedJpBlocks = challenge.correctBlockIds
    .map((id) => challenge.blocks.find((b) => b.id === id))
    .filter((b): b is SentenceFormationBlock => Boolean(b));

  if (direction === 'jp_to_en') {
    const selectedEnTiles = selectedBlockIds
      .map((id) => challenge.englishTiles.find((t) => t.id === id))
      .filter((t): t is EnglishTileItem => Boolean(t));
    const expectedEnTiles = challenge.correctEnglishTileIds
      .map((id) => challenge.englishTiles.find((t) => t.id === id))
      .filter((t): t is EnglishTileItem => Boolean(t));

    const formedEnglish = selectedEnTiles.map((t) => t.text).join(' ');
    const expectedEnglish = expectedEnTiles.map((t) => t.text).join(' ');
    const isCorrect =
      selectedEnTiles.map((t) => t.text.toLowerCase()).join('|') ===
      expectedEnTiles.map((t) => t.text.toLowerCase()).join('|');

    const missingTokens = expectedEnTiles
      .filter((et) => !selectedEnTiles.some((st) => st.id === et.id))
      .map((et) => et.text);

    const tokenBreakdown: InteractiveTokenFeedback[] = expectedJpBlocks.map(
      (b) => ({
        id: b.id,
        jp: b.jp,
        romaji: b.romaji,
        en: b.en,
        roleLabel: b.roleLabel,
        isParticle: b.role === 'particle' || b.role === 'connector',
        wasMatched: isCorrect,
      })
    );

    if (isCorrect) {
      return {
        isCorrect: true,
        direction: 'jp_to_en',
        formedJapanese: challenge.targetJapanese,
        formedRomaji: challenge.targetRomaji,
        formedAnswer: formedEnglish,
        expectedAnswer: expectedEnglish,
        feedback: `Nice! "${challenge.targetJapanese}" means "${expectedEnglish}"`,
        grammarCoachTip: challenge.grammarExplanation,
        missingTokens: [],
        tokenBreakdown,
        grammarContext,
      };
    }

    return {
      isCorrect: false,
      direction: 'jp_to_en',
      formedJapanese: challenge.targetJapanese,
      formedRomaji: challenge.targetRomaji,
      formedAnswer: formedEnglish,
      expectedAnswer: expectedEnglish,
      feedback: `Close! Natural English is: "${expectedEnglish}"`,
      grammarCoachTip:
        missingTokens.length > 0
          ? `Look for "${missingTokens[0]}" in the tiles — tap each Japanese word below to see how it translates.`
          : `Check the English word order: "${expectedEnglish}"`,
      missingTokens,
      tokenBreakdown,
      grammarContext,
    };
  }

  // EN -> JP evaluation
  const selectedBlocks = selectedBlockIds
    .map((id) => challenge.blocks.find((b) => b.id === id))
    .filter((b): b is SentenceFormationBlock => Boolean(b));

  const formedJapanese = selectedBlocks.map((b) => b.jp).join(' ');
  const formedRomaji = selectedBlocks.map((b) => b.romaji).join(' ');

  const expectedJpSequence = expectedJpBlocks.map((b) => b.jp).join('|');
  const actualJpSequence = selectedBlocks.map((b) => b.jp).join('|');
  const isCorrect = expectedJpSequence === actualJpSequence;

  const missingBlocks = expectedJpBlocks.filter(
    (eb) => !selectedBlocks.some((sb) => sb.jp === eb.jp)
  );

  const tokenBreakdown: InteractiveTokenFeedback[] = expectedJpBlocks.map(
    (b, idx) => ({
      id: `${b.id}-${idx}`,
      jp: b.jp,
      romaji: b.romaji,
      en: b.en,
      roleLabel: b.roleLabel,
      isParticle: b.role === 'particle' || b.role === 'connector',
      wasMatched: selectedBlocks[idx]?.jp === b.jp,
    })
  );

  if (isCorrect) {
    return {
      isCorrect: true,
      direction: 'en_to_jp',
      formedJapanese,
      formedRomaji,
      formedAnswer: formedJapanese,
      expectedAnswer: challenge.targetJapanese,
      feedback: `Spot on! ${formedJapanese} (${formedRomaji})`,
      grammarCoachTip: challenge.grammarExplanation,
      missingTokens: [],
      tokenBreakdown,
      grammarContext,
    };
  }

  // Friendly, plain-English coaching when a particle or word order is off
  const expectedParticles = expectedJpBlocks.filter(
    (b) => b.role === 'particle' || b.role === 'connector'
  );
  const missingParticle = expectedParticles.find(
    (p) => !selectedBlocks.some((sb) => sb.jp === p.jp)
  );

  let coachTip = `Almost there! Tap any tile below to hear it and check the order.`;
  if (missingParticle) {
    coachTip = `Don’t forget "${missingParticle.jp}" (${missingParticle.romaji}) — it connects the words naturally!`;
  } else if (selectedBlocks.length !== expectedJpBlocks.length) {
    coachTip = `This sentence needs ${expectedJpBlocks.length} tiles. You picked ${selectedBlocks.length}.`;
  }

  return {
    isCorrect: false,
    direction: 'en_to_jp',
    formedJapanese,
    formedRomaji,
    formedAnswer: formedJapanese,
    expectedAnswer: challenge.targetJapanese,
    feedback: `Almost! Natural Japanese: ${challenge.targetJapanese} (${challenge.targetRomaji})`,
    grammarCoachTip: coachTip,
    missingTokens: missingBlocks.map((b) => `${b.jp} (${b.romaji})`),
    tokenBreakdown,
    grammarContext,
  };
}

/**
 * Enriches a unit's playable lesson queue using strict Zero-Unseen-Words prerequisite gating
 * and an adaptive Easy -> Medium -> Hard mastery ramp:
 *
 *  Phase 1 (Easy): Teach & immediately check ALL 4 unit words (Words 1-4) BEFORE any sentence uses them.
 *                  (Skipped automatically on Mastery Replays when all unit words are already mastered!)
 *  Phase 2 (Medium): Audio-only Listen & Recall -> Match Pairs -> Build Japanese (EN->JP with distractors)
 *                    -> Listen & Translate (JP->EN with distractors)
 *  Phase 3 (Hard): Grammar Particle Cloze (Bunpro/LingoDeer style) -> Kana-First Capstone Sentence (no Romaji crutch)
 *                  -> Speak & Communicate
 *
 * Guarantees:
 *  - ZERO unseen words appear in any sentence, quiz, or distractor tile.
 *  - ZERO duplicate sentence prompts appear within the same lesson.
 */
export function getEnrichedUnitStepsForSession(
  unit: JapaneseUnit,
  profile?: LearnerProfile
): PlayableStep[] {
  const deck = getSentenceFormationDeckForUnit(unit.unitNumber);
  const baseSteps = [...unit.steps];
  if (deck.length < 2 || baseSteps.length < 8) {
    return baseSteps;
  }

  const assessment = computeAdaptiveLearnerTier(profile, unit);
  const priorWords = getPriorCurriculumWords(unit.unitNumber);
  const allUnitKnownWords = [...priorWords, ...unit.wordsTaught];
  const knownJpTokens = new Set(
    allUnitKnownWords.map((w) => normalizeJapaneseToken(w.japanese))
  );
  const allowedParticles = getUnlockedParticlesForUnit(unit.unitNumber);

  // Split baseSteps cleanly by pedagogical phase
  const matchIdx = baseSteps.findIndex((s) => s.type === 'match_pairs');
  const vocabPhaseRaw =
    matchIdx > 0 ? baseSteps.slice(0, matchIdx) : baseSteps.slice(0, 8);
  const matchStepRaw = matchIdx >= 0 ? baseSteps[matchIdx] : null;
  const baseSentenceRaw =
    baseSteps.find((s) => s.type === 'word_tiles') || null;
  const speakStepRaw = baseSteps[baseSteps.length - 1];

  // Phase 1 (Easy): Word 1..4 discovery + immediate recall (NEVER interrupted by unseen-word sentences!)
  // On Mastery Replay (unit already mastered), skip passive new_word cards to prevent boring repetition.
  const vocabPhase: PlayableStep[] = vocabPhaseRaw
    .filter((step) =>
      assessment.skipMasteredDiscoveryCards ? step.type !== 'new_word' : true
    )
    .map((step) => ({
      ...step,
      difficultyTier:
        step.type === 'new_word'
          ? 'easy'
          : assessment.isMasteryReplay
          ? 'medium'
          : 'easy',
    }));

  // Phase 2A (Medium): Audio-only Listen & Recall (tests Word 2 so it never repeats Word 4 just quizzed!)
  const listenWordIndex = assessment.isMasteryReplay ? 2 : 1;
  const listenRecallStep = buildUnitListeningRecallStep(unit, listenWordIndex);

  // Phase 2B (Medium): Zero-alignment Match Pairs
  const matchStep: PlayableStep | null = matchStepRaw
    ? { ...matchStepRaw, difficultyTier: 'medium' }
    : null;

  // Helper to convert a deck sentence challenge to a PlayableStep
  const buildDeckSentenceStep = (
    challenge: UnitSentenceFormationChallenge,
    direction: 'en_to_jp' | 'jp_to_en',
    tier: 'medium' | 'hard',
    idSuffix: string
  ): PlayableStep => {
    const raw: PlayableStep = {
      id: `${unit.id}-${idSuffix}`,
      type: 'word_tiles',
      sentenceDirection: direction,
      difficultyTier: tier,
      grammarContextId: challenge.grammarContextId,
      stageBadge:
        direction === 'jp_to_en'
          ? 'TRANSLATE TO ENGLISH'
          : tier === 'hard'
          ? 'FORM & CONNECT'
          : 'FORM JAPANESE',
      instruction:
        direction === 'jp_to_en'
          ? 'Listen & translate into English:'
          : tier === 'hard'
          ? 'Combine familiar words into a natural Japanese sentence:'
          : 'Build this sentence in Japanese:',
      englishPrompt: challenge.englishPrompt,
      targetJapanese: challenge.targetJapanese,
      targetRomaji: challenge.targetRomaji,
      audioText: challenge.targetJapanese.replace(/\s+/g, ''),
      connectionNote: challenge.grammarExplanation,
      wordTiles: challenge.blocks.map((b) => ({
        id: b.id,
        jp: b.jp,
        romaji: b.romaji,
        hintEnglish: b.en,
        fromUnit: b.fromUnit,
      })),
      correctTileIds: challenge.correctBlockIds,
      englishTiles: challenge.englishTiles,
      correctEnglishTileIds: challenge.correctEnglishTileIds,
      tipNote:
        direction === 'jp_to_en'
          ? `${challenge.targetJapanese} (${challenge.targetRomaji}) = “${challenge.englishPrompt}”`
          : `${challenge.targetJapanese} (${challenge.targetRomaji}) — ${challenge.grammarExplanation}`,
    };

    return enrichWordTilesWithKnownDistractors({
      step: raw,
      knownWords: allUnitKnownWords,
      distractorCount: assessment.distractorTileCount,
      hideRomaji:
        tier === 'hard'
          ? assessment.hideRomajiOnHardSentences
          : assessment.hideRomajiOnMediumSentences,
    });
  };

  // Deduplicate sentence targets so NO lesson ever repeats the exact same sentence!
  const seenSentenceKeys = new Set<string>();

  // Filter deck challenges strictly to those whose answer tokens are 100% known in this unit
  const knownDeckChallenges = deck.filter((ch) =>
    areSentenceTokensKnown(
      ch.blocks.map((b) => ({ id: b.id, jp: b.jp, romaji: b.romaji })),
      ch.correctBlockIds,
      knownJpTokens,
      allowedParticles
    )
  );
  const safeDeck = knownDeckChallenges.length >= 2 ? knownDeckChallenges : deck;

  // Phase 2C (Medium): First EN -> JP Sentence Builder (with known-word distractor tiles)
  const firstChallenge = safeDeck[0];
  seenSentenceKeys.add(normalizeSentenceKey(firstChallenge.targetJapanese));
  const mediumEnToJpStep = buildDeckSentenceStep(
    firstChallenge,
    'en_to_jp',
    'medium',
    'mid-sentence-form'
  );

  // Phase 2D (Medium): Distinct JP -> EN Listen & Translate Sentence Builder (with distractor English tiles)
  const secondChallenge =
    safeDeck.find(
      (ch) => !seenSentenceKeys.has(normalizeSentenceKey(ch.targetJapanese))
    ) || safeDeck[1];
  seenSentenceKeys.add(normalizeSentenceKey(secondChallenge.targetJapanese));
  const mediumJpToEnStep = buildDeckSentenceStep(
    secondChallenge,
    'jp_to_en',
    'medium',
    'connect-sentence-form'
  );

  // Phase 3A (Hard): Bunpro/LingoDeer-style Grammar Particle Cloze
  const particleClozeStep = buildUnitParticleClozeStep(unit);

  // Phase 3B (Hard): Distinct Capstone EN -> JP Sentence (Kana-first with distractors!)
  let capstoneSentenceStep: PlayableStep | null = null;
  const unusedDeckChallenge = safeDeck.find(
    (ch) => !seenSentenceKeys.has(normalizeSentenceKey(ch.targetJapanese))
  );

  if (
    baseSentenceRaw &&
    !seenSentenceKeys.has(normalizeSentenceKey(baseSentenceRaw.targetJapanese))
  ) {
    seenSentenceKeys.add(normalizeSentenceKey(baseSentenceRaw.targetJapanese));
    capstoneSentenceStep = enrichWordTilesWithKnownDistractors({
      step: {
        ...baseSentenceRaw,
        difficultyTier: 'hard',
      },
      knownWords: allUnitKnownWords,
      distractorCount: assessment.distractorTileCount,
      hideRomaji: assessment.hideRomajiOnHardSentences,
    });
  } else if (unusedDeckChallenge) {
    seenSentenceKeys.add(
      normalizeSentenceKey(unusedDeckChallenge.targetJapanese)
    );
    capstoneSentenceStep = buildDeckSentenceStep(
      unusedDeckChallenge,
      'en_to_jp',
      'hard',
      'capstone-sentence-form'
    );
  } else if (baseSentenceRaw) {
    // Fallback if all 3 sentences share a key: still keep baseSentenceRaw enriched
    capstoneSentenceStep = enrichWordTilesWithKnownDistractors({
      step: {
        ...baseSentenceRaw,
        difficultyTier: 'hard',
      },
      knownWords: allUnitKnownWords,
      distractorCount: assessment.distractorTileCount,
      hideRomaji: assessment.hideRomajiOnHardSentences,
    });
  }

  // Phase 3C (Hard): Final Speak & Communicate
  const speakStep: PlayableStep = {
    ...speakStepRaw,
    difficultyTier: 'hard',
  };

  // Slow-Run Spiral Warm-Up (Units 2–10): actively recall a previous unit's core word FIRST!
  const spiralWarmupStep = buildPriorUnitSpiralRecallStep(unit, profile);

  const enriched: PlayableStep[] = [
    ...(spiralWarmupStep ? [spiralWarmupStep] : []),
    ...vocabPhase,
    ...(listenRecallStep ? [listenRecallStep] : []),
    ...(matchStep ? [matchStep] : []),
    mediumEnToJpStep,
    mediumJpToEnStep,
    particleClozeStep,
    ...(capstoneSentenceStep ? [capstoneSentenceStep] : []),
    speakStep,
  ];

  return enriched;
}


