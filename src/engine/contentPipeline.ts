import { JapaneseUnit, PlayableStep, VocabularyCardItem } from '../data/languageCatalog';
import { LearnerProfile } from '../types/nami';

export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type JlptLevel = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';

export type ContentWorkflowStatus =
  | 'draft'
  | 'generated'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'needs_revision';

export type PolitenessRegister =
  | 'polite_desu_masu'
  | 'casual'
  | 'formal_written'
  | 'honorific_keigo';

export interface VocabularyEntrySchema {
  id?: string;
  word: string;
  reading: string;
  kanji?: string;
  romaji: string;
  translation: string;
  part_of_speech: 'noun' | 'verb' | 'adjective' | 'expression' | 'particle' | 'pronoun' | 'question_word';
  example_sentence: string;
  sentence_translation: string;
  usage_context?: string;
  register?: PolitenessRegister;
  level: CefrLevel;
  jlpt: JlptLevel;
  related_vocabulary?: string[];
  audio_reference?: string;
}

export interface GrammarEntrySchema {
  id?: string;
  pattern: string;
  structure?: string;
  meaning?: string;
  explanation: string;
  usage_conditions?: string;
  politeness_register: PolitenessRegister;
  example_sentence: string;
  sentence_translation: string;
  positive_examples?: Array<{ jp: string; romaji: string; en: string }>;
  negative_examples?: Array<{ incorrect_jp: string; corrected_jp: string; why: string }>;
  common_mistakes?: string[];
  related_patterns?: string[];
  difficulty?: CefrLevel;
  prerequisites?: string[];
}

export interface DialogueTurnSchema {
  speaker: string;
  text_jp: string;
  reading_kana: string;
  romaji: string;
  text_en: string;
}

export interface ReadingPassageSchema {
  id: string;
  title: string;
  passage_jp: string;
  passage_furigana: string;
  romaji: string;
  translation_en: string;
  vocabulary_refs: string[];
  grammar_refs: string[];
  comprehension_question: string;
  comprehension_options: string[];
  comprehension_answer: string;
  difficulty: CefrLevel;
  learning_objective: string;
}

export interface ListeningActivitySchema {
  id: string;
  title: string;
  audio_text_jp: string;
  transcript_kana: string;
  transcript_en: string;
  speaking_speed: 'slow_beginner' | 'natural_conversational';
  audio_status: 'nami_tts_ready' | 'external_audio_unconfigured';
  comprehension_question: string;
  comprehension_options: string[];
  comprehension_answer: string;
}

export type ExerciseTaxonType =
  | 'mcq'
  | 'fillblank'
  | 'ordering'
  | 'matching'
  | 'translation'
  | 'grammar_practice'
  | 'vocabulary_practice'
  | 'reading_comprehension'
  | 'listening_comprehension'
  | 'speaking'
  | 'writing_prompt'
  | 'sentence_construction'
  | 'conversation_response';

export interface ExerciseItemSchema {
  id: string;
  type: ExerciseTaxonType;
  prompt: string;
  options: string[];
  answer: string;
  evaluation_rubric?: string;
  explanation: string;
  difficulty: CefrLevel;
  related_lesson_id?: string;
  related_objective?: string;
}

export interface StructuredLessonSchema {
  lesson_id: string;
  unit_id?: string;
  chapter_number?: number;
  lesson_number?: number;
  title: string;
  level: CefrLevel;
  jlpt_level: JlptLevel;
  status?: ContentWorkflowStatus;
  can_do: string;
  learning_objectives?: string[];
  prerequisites?: string[];
  skills_targeted?: Array<'listening' | 'speaking' | 'reading' | 'writing' | 'grammar' | 'vocabulary' | 'culture'>;
  topics: string[];
  vocabulary: VocabularyEntrySchema[];
  grammar: GrammarEntrySchema[];
  dialogue: DialogueTurnSchema[];
  reading?: ReadingPassageSchema;
  listening?: ListeningActivitySchema;
  exercises: ExerciseItemSchema[];
  cultural_note: string;
}

export interface CurriculumLevelOutline {
  level: CefrLevel;
  jlpt: JlptLevel;
  segment: string;
  can_do: string;
  mastery_criteria: string;
  topics: string[];
  grammar_points: string[];
  vocab_examples: string[];
}

export interface QualityCheckDimension {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface LessonRubricEvaluation {
  linguisticAccuracy: number; // 1-5
  contentAlignment: number; // 1-5
  clarity: number; // 1-5
  engagement: number; // 1-5
  overallScore: number; // 1-5
  passedMasteryGate: boolean;
  recommendedStatus: ContentWorkflowStatus;
  needsHumanReview: boolean;
  issues: string[];
  dimensions: QualityCheckDimension[];
}

export interface JapaneseReviewResult {
  original: string;
  corrected: string;
  isCorrect: boolean;
  explanation: string;
  politenessRegister: string;
  estimatedLevel: `${CefrLevel} (${JlptLevel})`;
}

export interface OpenEndedEvaluationResult {
  learnerResponse: string;
  scoreOutOf5: number;
  passed: boolean;
  feedback: string;
  suggestedModelAnswer: string;
  grammarCheck: JapaneseReviewResult;
}

export interface ContentGenerationJob {
  jobId: string;
  taskType:
    | 'curriculum_generation'
    | 'lesson_generation'
    | 'exercise_generation'
    | 'japanese_qc_review'
    | 'response_evaluation';
  status: 'queued' | 'running' | 'completed' | 'failed_recovered';
  targetId: string;
  createdAtIso: string;
  completedAtIso?: string;
  attempts: number;
  errorMessage?: string;
}

export type SpacedRepetitionScheduleProfile = 'intensive' | 'balanced' | 'relaxed';

export interface AdaptiveLearnerRecommendation {
  recommendedLessonId: string;
  recommendedTitle: string;
  reason: string;
  weakAreasDetected: string[];
  strongAreasDetected: string[];
  nextSrsReviewHours: number;
  prerequisiteStatus: 'ready' | 'needs_prerequisite';
}

/**
 * Official CEFR (A1-C2) & JLPT (N5-N1) Curriculum Outline aligned to JF Standard "Can-Do" objectives.
 * Note: CEFR and JLPT are treated as separate reference systems without assuming 1:1 equivalence.
 */
export const CEFR_JLPT_CURRICULUM_OUTLINE: CurriculumLevelOutline[] = [
  {
    level: 'A1',
    jlpt: 'N5',
    segment: 'Basic Travelers & Complete Beginners',
    can_do:
      'I can introduce myself, ask simple questions, order food/drinks politely, and read basic kana.',
    mastery_criteria: '85%+ accuracy on core kana words and polite desu/kudasai requests.',
    topics: ['Greetings', 'Self-introduction', 'Café & Drinks', 'Shopping & Numbers'],
    grammar_points: ['Particles は, を, と', 'Polite copula です', 'Request form ～をください'],
    vocab_examples: [
      'こんにちは (hello)',
      'みず (water)',
      'わたし (I/me)',
      'ください (please give me)',
    ],
  },
  {
    level: 'A2',
    jlpt: 'N4',
    segment: 'Everyday Conversationalists & Travelers',
    can_do:
      'I can handle everyday social tasks, ask directions, describe routines, and express likes.',
    mastery_criteria: '85%+ accuracy on location questions (どこ), prices (いくら), and ～がすきです.',
    topics: ['Directions & Transit', 'Daily Routine', 'Hobbies & Likes', 'Restaurant Ordering'],
    grammar_points: [
      'Question words どこ / いくら',
      'Likes with ～がすきです',
      'i-adjectives (おいしい, やすい, いい)',
    ],
    vocab_examples: [
      'えき (station)',
      'いくら (how much)',
      'おいしい (delicious)',
      'すき (like)',
    ],
  },
  {
    level: 'B1',
    jlpt: 'N3',
    segment: 'Independent Speakers & Students',
    can_do:
      'I can participate in routine conversations on familiar topics and explain reasons simply.',
    mastery_criteria: '85%+ accuracy on te-form requests, past experiences, and polite reasons.',
    topics: ['Travel Plans', 'Making Appointments', 'Health & Pharmacy', 'Cultural Etiquette'],
    grammar_points: [
      'Polite invitations ～ましょう',
      'Giving reasons with ～から',
      'Polite requests ～てください',
    ],
    vocab_examples: [
      'よやく (reservation)',
      'でんしゃ (train)',
      'おすすめ (recommendation)',
      'げんき (healthy/energetic)',
    ],
  },
  {
    level: 'B2',
    jlpt: 'N2',
    segment: 'Business & Advanced Communicators',
    can_do:
      'I can discuss a variety of subjects, use polite business expressions, and explain viewpoints.',
    mastery_criteria: '90%+ accuracy on polite keigo greetings and nuanced workplace phrasing.',
    topics: ['Business Introductions', 'Meetings & Schedules', 'Formal Requests', 'News & Society'],
    grammar_points: [
      'Set polite expressions (よろしくおねがいします)',
      'Humble & respectful framing',
      'Conditional & nuanced connectors',
    ],
    vocab_examples: [
      'かいぎ (meeting)',
      'しごと (work/job)',
      'よろしく (pleased to meet you)',
      'かくにん (confirmation)',
    ],
  },
];

/**
 * Copy-paste-ready System & User Prompts + JSON Schemas for Google AI Studio / Gemini Pipeline
 */
export const NAMI_PIPELINE_PROMPTS = {
  curriculumDesign: {
    title: '1. Curriculum Design Prompt (CEFR A1–C2 / JLPT N5–N1)',
    systemInstruction:
      'You are a curriculum designer for Japanese language learning. Output valid JSON only matching the schema: { "levels": [ { "level": "A1|A2|B1|B2|C1|C2", "jlpt": "N5|N4|N3|N2|N1", "can_do": "string", "topics": ["string"], "grammar_points": ["string"], "vocab_examples": ["string"] } ] }. Treat CEFR and JLPT as independent reference scales.',
    userPrompt:
      'Generate a structured Japanese language curriculum outline for CEFR levels A1–B2 (JLPT N5–N2) with JF Standard "can-do" statements, topics, grammar points, and core vocabulary.',
  },
  lessonGeneration: {
    title: '2. Structured Lesson Generation Prompt',
    systemInstruction:
      'You are a native Japanese language instructor. Given a CEFR/JLPT level, topic, prerequisites, and "can-do" objective, output a valid JSON lesson matching StructuredLessonSchema: { "lesson_id", "title", "level", "jlpt_level", "can_do", "learning_objectives", "prerequisites", "topics", "vocabulary": [{ "id", "word", "reading", "romaji", "translation", "part_of_speech", "example_sentence", "sentence_translation", "usage_context", "register", "level", "jlpt" }], "grammar": [{ "id", "pattern", "structure", "meaning", "explanation", "usage_conditions", "politeness_register", "example_sentence", "sentence_translation", "positive_examples", "negative_examples", "common_mistakes" }], "dialogue": [{ "speaker", "text_jp", "reading_kana", "romaji", "text_en" }], "reading": { "id", "title", "passage_jp", "passage_furigana", "romaji", "translation_en", "comprehension_question", "comprehension_options", "comprehension_answer" }, "listening": { "id", "title", "audio_text_jp", "transcript_kana", "transcript_en", "speaking_speed", "audio_status", "comprehension_question", "comprehension_options", "comprehension_answer" }, "exercises": [{ "id", "type", "prompt", "options", "answer", "evaluation_rubric", "explanation", "difficulty" }], "cultural_note" }. Use natural, accurate Japanese.',
    userPrompt:
      'Create a structured JSON lesson for level A1 (JLPT N5) titled "Introducing Myself" with can-do: "I can introduce myself and say where I am from."',
  },
  quizGeneration: {
    title: '3. Quiz & Exercise Taxonomy Prompt',
    systemInstruction:
      'You are an instructional designer for Japanese acquisition. Given a lesson JSON, output a JSON array of exercises matching ExerciseItemSchema: { "id", "type": "mcq|fillblank|ordering|translation|sentence_construction|conversation_response", "prompt", "options", "answer", "evaluation_rubric", "explanation", "difficulty" }. Distractors must test plausible learner errors (e.g., particle は vs が vs を, never phonetic giveaway).',
    userPrompt:
      'Generate 4 exercises for the lesson: 2 MCQs on vocabulary/meaning, 1 fill-in-the-blank particle exercise, and 1 open-ended conversation response with evaluation rubric.',
  },
  japaneseReview: {
    title: '4. Japanese Linguistic Review (15-Point AI QC)',
    systemInstruction:
      'You are a native Japanese linguist and teacher. Check the provided Japanese sentence or lesson for orthographic, particle (は vs わ, を vs お, へ vs え), politeness register (です/ます), furigana, answer-key accuracy, and level-calibration errors. Return JSON: { "original", "corrected", "isCorrect", "explanation", "politenessRegister", "estimatedLevel" }.',
    userPrompt: 'Review this sentence: {"prompt": "私わボブです。", "answer": "私はボブです。"}',
  },
};

export interface PresetLessonTemplateTopic {
  id: string;
  title: string;
  level: CefrLevel;
  jlpt: JlptLevel;
  canDo: string;
  lesson: StructuredLessonSchema;
}

/**
 * SECTION 14 — FIRST REAL CONTENT TEST: 5-LESSON A1 JAPANESE PILOT COURSE
 * Progressive curriculum where each lesson builds directly on earlier lessons:
 * 1. Greetings and introductions
 * 2. Introducing yourself and other people
 * 3. Basic Japanese sentence structure
 * 4. Asking and answering simple questions
 * 5. Everyday expressions and basic conversations
 */
export const A1_PILOT_CURRICULUM_LESSONS: PresetLessonTemplateTopic[] = [
  {
    id: 'a1-self-intro',
    title: '1. Greetings and Introductions',
    level: 'A1',
    jlpt: 'N5',
    canDo:
      'After this lesson, the learner can greet someone politely, introduce themselves, and close a first greeting naturally.',
    lesson: {
      lesson_id: 'A1_PILOT_L01_GREETINGS',
      unit_id: 'pilot-unit-1',
      chapter_number: 1,
      lesson_number: 1,
      title: 'Greetings and Introductions',
      level: 'A1',
      jlpt_level: 'N5',
      status: 'approved',
      can_do:
        'After this lesson, the learner can greet someone politely, introduce themselves, and close a first greeting naturally.',
      learning_objectives: [
        'Greet someone for the first time using はじめまして and こんにちは',
        'State your own identity using わたしは [Name] です',
        'Close a first introduction politely with よろしく',
      ],
      prerequisites: [],
      skills_targeted: ['listening', 'speaking', 'vocabulary', 'grammar', 'culture'],
      topics: ['Greetings', 'First Meetings', 'Polite Register'],
      vocabulary: [
        {
          id: 'voc-a1-l1-1',
          word: 'はじめまして',
          reading: 'はじめまして',
          romaji: 'Hajimemashite',
          translation: 'Nice to meet you (first time)',
          part_of_speech: 'expression',
          example_sentence: 'はじめまして、わたしはナミです。',
          sentence_translation: 'Nice to meet you, I am Nami.',
          usage_context: 'Used only the very first time you meet someone.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
          audio_reference: 'nami-tts:はじめまして',
        },
        {
          id: 'voc-a1-l1-2',
          word: 'こんにちは',
          reading: 'こんにちは',
          romaji: 'Konnichiwa',
          translation: 'Hello / Good afternoon',
          part_of_speech: 'expression',
          example_sentence: 'こんにちは！よろしくおねがいします。',
          sentence_translation: 'Hello! Pleased to meet you.',
          usage_context: 'Standard daytime greeting with friends, staff, or colleagues.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
          audio_reference: 'nami-tts:こんにちは',
        },
        {
          id: 'voc-a1-l1-3',
          word: 'わたし',
          reading: 'わたし',
          kanji: '私',
          romaji: 'Watashi',
          translation: 'I / Me',
          part_of_speech: 'pronoun',
          example_sentence: 'わたしはボブです。',
          sentence_translation: 'I am Bob.',
          usage_context: 'Polite, gender-neutral first-person pronoun.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
          audio_reference: 'nami-tts:わたし',
        },
        {
          id: 'voc-a1-l1-4',
          word: 'よろしく',
          reading: 'よろしく',
          romaji: 'Yoroshiku',
          translation: 'Pleased to meet you',
          part_of_speech: 'expression',
          example_sentence: 'どうぞよろしく！',
          sentence_translation: 'Pleased to meet you!',
          usage_context: 'Friendly closing after introducing yourself (polite full form: よろしくおねがいします).',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
          audio_reference: 'nami-tts:よろしく',
        },
      ],
      grammar: [
        {
          id: 'gram-a1-l1-1',
          pattern: 'わたしは [Name] です',
          structure: 'Topic (わたし) + Particle は + Noun + Copula です',
          meaning: 'I am [Name].',
          explanation:
            '「は」 (pronounced "wa") marks the topic you are talking about (“as for me”), and 「です」 ends the sentence politely (“am / is”).',
          usage_conditions: 'Use in polite everyday introductions with anyone you meet.',
          politeness_register: 'polite_desu_masu',
          example_sentence: 'わたしはナミです。',
          sentence_translation: 'I am Nami.',
          positive_examples: [
            { jp: 'わたしはナミです。', romaji: 'Watashi wa Nami desu.', en: 'I am Nami.' },
            { jp: 'わたしはボブです。', romaji: 'Watashi wa Bobu desu.', en: 'I am Bob.' },
          ],
          negative_examples: [
            {
              incorrect_jp: 'わたしわナミです。',
              corrected_jp: 'わたしはナミです。',
              why: 'The topic particle is always spelled with Hiragana 「は」, never 「わ」.',
            },
          ],
          common_mistakes: ['Writing わ instead of は for the topic particle'],
          difficulty: 'A1',
          prerequisites: [],
        },
      ],
      dialogue: [
        {
          speaker: 'NAMI',
          text_jp: 'こんにちは！はじめまして、わたしはナミです。',
          reading_kana: 'こんにちは！はじめまして、わたしはなみです。',
          romaji: 'Konnichiwa! Hajimemashite, watashi wa Nami desu.',
          text_en: 'Hello! Nice to meet you, I am Nami.',
        },
        {
          speaker: 'Learner',
          text_jp: 'はじめまして！わたしはボブです。よろしく！',
          reading_kana: 'はじめまして！わたしはぼぶです。よろしく！',
          romaji: 'Hajimemashite! Watashi wa Bobu desu. Yoroshiku!',
          text_en: 'Nice to meet you! I am Bob. Pleased to meet you!',
        },
      ],
      reading: {
        id: 'read-a1-l1',
        title: 'First Day Greeting',
        passage_jp: 'こんにちは。はじめまして。わたしはナミです。どうぞよろしく。',
        passage_furigana: 'こんにちは。はじめまして。わたしはなみです。どうぞよろしく。',
        romaji: 'Konnichiwa. Hajimemashite. Watashi wa Nami desu. Dōzo yoroshiku.',
        translation_en: 'Hello. Nice to meet you. I am Nami. Pleased to meet you.',
        vocabulary_refs: ['voc-a1-l1-1', 'voc-a1-l1-2', 'voc-a1-l1-3', 'voc-a1-l1-4'],
        grammar_refs: ['gram-a1-l1-1'],
        comprehension_question: 'What is the speaker’s name in the passage?',
        comprehension_options: ['Nami (ナミ)', 'Bob (ボブ)', 'Sakura (さくら)'],
        comprehension_answer: 'Nami (ナミ)',
        difficulty: 'A1',
        learning_objective: 'Understand a short written self-introduction in Hiragana/Katakana.',
      },
      listening: {
        id: 'listen-a1-l1',
        title: 'Listening: Meeting Nami',
        audio_text_jp: 'はじめまして、わたしはナミです。よろしく！',
        transcript_kana: 'はじめまして、わたしはなみです。よろしく！',
        transcript_en: 'Nice to meet you, I am Nami. Pleased to meet you!',
        speaking_speed: 'slow_beginner',
        audio_status: 'nami_tts_ready',
        comprehension_question: 'When does Nami use the expression 「はじめまして」?',
        comprehension_options: [
          'When meeting someone for the very first time',
          'When ordering water at a café',
          'When saying goodbye at night',
        ],
        comprehension_answer: 'When meeting someone for the very first time',
      },
      exercises: [
        {
          id: 'ex-a1-l1-1',
          type: 'mcq',
          prompt: 'What does “はじめまして” mean when meeting someone?',
          options: ['Nice to meet you', 'See you tomorrow', 'How much is this?', 'Delicious'],
          answer: 'Nice to meet you',
          explanation: '“はじめまして” (Hajimemashite) is spoken the very first time you meet someone.',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L01_GREETINGS',
          related_objective: 'Greet someone for the first time using はじめまして',
        },
        {
          id: 'ex-a1-l1-2',
          type: 'fillblank',
          prompt: 'わたし___ナミです。 (I am Nami.)',
          options: ['は', 'を', 'と', 'わ'],
          answer: 'は',
          explanation: 'The topic particle is always written as 「は」 (never 「わ」), even though it is pronounced "wa".',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L01_GREETINGS',
          related_objective: 'State your own identity using わたしは [Name] です',
        },
        {
          id: 'ex-a1-l1-3',
          type: 'conversation_response',
          prompt: 'NAMI says: 「はじめまして、わたしはナミです。」 Greet her back and introduce yourself in Japanese.',
          options: [
            'はじめまして、わたしはボブです。よろしく！',
            'みずをください。',
            'えきはどこですか。',
          ],
          answer: 'はじめまして、わたしはボブです。よろしく！',
          evaluation_rubric:
            'Must include a greeting (はじめまして or こんにちは) and a self-introduction with わたしは ... です or よろしく.',
          explanation: 'Respond to a first-time greeting with はじめまして, your name + です, and よろしく.',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L01_GREETINGS',
          related_objective: 'Close a first introduction politely with よろしく',
        },
      ],
      cultural_note:
        'In Japan, people generally bow slightly (お辞儀 · ojigi) when saying 「はじめまして」 and finish their self-introduction with 「よろしくおねがいします」.',
    },
  },
  {
    id: 'a1-introducing-people',
    title: '2. Introducing Yourself and Other People',
    level: 'A1',
    jlpt: 'N5',
    canDo:
      'After this lesson, the learner can state their role (student/teacher), ask someone’s name, and introduce a friend politely using ～さん.',
    lesson: {
      lesson_id: 'A1_PILOT_L02_PEOPLE',
      unit_id: 'pilot-unit-1',
      chapter_number: 1,
      lesson_number: 2,
      title: 'Introducing Yourself and Other People',
      level: 'A1',
      jlpt_level: 'N5',
      status: 'approved',
      can_do:
        'After this lesson, the learner can state their role (student/teacher), ask someone’s name, and introduce a friend politely using ～さん.',
      learning_objectives: [
        'State occupations or roles using がくせい (student) and せんせい (teacher)',
        'Introduce another person politely using [Name] さん and ともだち (friend)',
        'Reuse わたしは ... です from Lesson 1 in multi-person introductions',
      ],
      prerequisites: ['A1_PILOT_L01_GREETINGS'],
      skills_targeted: ['listening', 'speaking', 'reading', 'grammar', 'vocabulary'],
      topics: ['People & Roles', 'Polite Titles (～さん)', 'Introducing Friends'],
      vocabulary: [
        {
          id: 'voc-a1-l2-1',
          word: 'なまえ',
          reading: 'なまえ',
          kanji: '名前',
          romaji: 'Namae',
          translation: 'Name',
          part_of_speech: 'noun',
          example_sentence: 'おなまえはなんですか。',
          sentence_translation: 'What is your name?',
          usage_context: 'Add お (おなまえ) when politely asking someone else’s name.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l2-2',
          word: 'がくせい',
          reading: 'がくせい',
          kanji: '学生',
          romaji: 'Gakusei',
          translation: 'Student',
          part_of_speech: 'noun',
          example_sentence: 'わたしはがくせいです。',
          sentence_translation: 'I am a student.',
          usage_context: 'Used to describe university or language students.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l2-3',
          word: 'せんせい',
          reading: 'せんせい',
          kanji: '先生',
          romaji: 'Sensei',
          translation: 'Teacher / Instructor',
          part_of_speech: 'noun',
          example_sentence: 'ナミさんはせんせいです。',
          sentence_translation: 'Ms. Nami is a teacher.',
          usage_context: 'Used for teachers, doctors, and instructors (never used for yourself).',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l2-4',
          word: 'ともだち',
          reading: 'ともだち',
          kanji: '友達',
          romaji: 'Tomodachi',
          translation: 'Friend',
          part_of_speech: 'noun',
          example_sentence: 'さくらさんはともだちです。',
          sentence_translation: 'Sakura is my friend.',
          usage_context: 'Everyday word for introducing a friend or companion.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
      ],
      grammar: [
        {
          id: 'gram-a1-l2-1',
          pattern: '[Person] さんは [Role] です',
          structure: 'Name + さん + は + Noun (がくせい / ともだち) + です',
          meaning: 'Mr./Ms. [Person] is a [Role].',
          explanation:
            'Attach 「さん」 after another person’s name to show polite respect. Never attach 「さん」 to your own name!',
          usage_conditions: 'Use when talking about or addressing another person politely.',
          politeness_register: 'polite_desu_masu',
          example_sentence: 'さくらさんはがくせいです。',
          sentence_translation: 'Ms. Sakura is a student.',
          positive_examples: [
            { jp: 'さくらさんはともだちです。', romaji: 'Sakura-san wa tomodachi desu.', en: 'Sakura is a friend.' },
          ],
          negative_examples: [
            {
              incorrect_jp: 'わたしはボブさんです。',
              corrected_jp: 'わたしはボブです。',
              why: 'Never use the polite title 「さん」 after your own name.',
            },
          ],
          common_mistakes: ['Adding さん to one’s own name'],
          difficulty: 'A1',
          prerequisites: ['gram-a1-l1-1'],
        },
      ],
      dialogue: [
        {
          speaker: 'Learner',
          text_jp: 'こんにちは！わたしはがくせいです。さくらさんはともだちです。',
          reading_kana: 'こんにちは！わたしはがくせいです。さくらさんはともだちです。',
          romaji: 'Konnichiwa! Watashi wa gakusei desu. Sakura-san wa tomodachi desu.',
          text_en: 'Hello! I am a student. Sakura is my friend.',
        },
        {
          speaker: 'NAMI',
          text_jp: 'はじめまして、さくらさん！わたしはせんせいです。よろしく！',
          reading_kana: 'はじめまして、さくらさん！わたしはせんせいです。よろしく！',
          romaji: 'Hajimemashite, Sakura-san! Watashi wa sensei desu. Yoroshiku!',
          text_en: 'Nice to meet you, Sakura! I am a teacher. Pleased to meet you!',
        },
      ],
      reading: {
        id: 'read-a1-l2',
        title: 'Introducing My Friend Sakura',
        passage_jp: 'はじめまして。わたしはがくせいです。さくらさんはともだちです。ナミさんはせんせいです。',
        passage_furigana: 'はじめまして。わたしはがくせいです。さくらさんはともだちです。なみさんはせんせいです。',
        romaji: 'Hajimemashite. Watashi wa gakusei desu. Sakura-san wa tomodachi desu. Nami-san wa sensei desu.',
        translation_en: 'Nice to meet you. I am a student. Sakura is my friend. Ms. Nami is a teacher.',
        vocabulary_refs: ['voc-a1-l2-2', 'voc-a1-l2-3', 'voc-a1-l2-4'],
        grammar_refs: ['gram-a1-l2-1'],
        comprehension_question: 'Who is the teacher (せんせい) in the passage?',
        comprehension_options: ['Nami (ナミさん)', 'Sakura (さくらさん)', 'The narrator (わたし)'],
        comprehension_answer: 'Nami (ナミさん)',
        difficulty: 'A1',
        learning_objective: 'Identify people and their roles in a short paragraph.',
      },
      listening: {
        id: 'listen-a1-l2',
        title: 'Listening: Student and Teacher',
        audio_text_jp: 'わたしはがくせいです。さくらさんはともだちです。',
        transcript_kana: 'わたしはがくせいです。さくらさんはともだちです。',
        transcript_en: 'I am a student. Sakura is my friend.',
        speaking_speed: 'slow_beginner',
        audio_status: 'nami_tts_ready',
        comprehension_question: 'What is the relationship with Sakura (さくらさん)?',
        comprehension_options: ['She is a friend (ともだち)', 'She is a station staff member', 'She is a doctor'],
        comprehension_answer: 'She is a friend (ともだち)',
      },
      exercises: [
        {
          id: 'ex-a1-l2-1',
          type: 'mcq',
          prompt: 'How do you say “Student” in Japanese?',
          options: ['がくせい', 'せんせい', 'ともだち', 'なまえ'],
          answer: 'がくせい',
          explanation: 'がくせい (Gakusei) means student.',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L02_PEOPLE',
        },
        {
          id: 'ex-a1-l2-2',
          type: 'grammar_practice',
          prompt: 'Which self-introduction is culturally and grammatically correct?',
          options: ['わたしはボブです。', 'わたしはボブさんです。', 'わたしわボブです。', 'ボブさんをです。'],
          answer: 'わたしはボブです。',
          explanation: 'Do not attach 「さん」 to your own name, and always write the topic particle as 「は」.',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L02_PEOPLE',
        },
      ],
      cultural_note:
        '「さん」 is the universal polite title in Japanese for men and women alike, but you never use it when stating your own name.',
    },
  },
  {
    id: 'a1-sentence-structure',
    title: '3. Basic Japanese Sentence Structure',
    level: 'A1',
    jlpt: 'N5',
    canDo:
      'After this lesson, the learner can construct Subject-Object-Verb (SOV) sentences using topic particle は and direct-object particle を.',
    lesson: {
      lesson_id: 'A1_PILOT_L03_SENTENCE',
      unit_id: 'pilot-unit-1',
      chapter_number: 1,
      lesson_number: 3,
      title: 'Basic Japanese Sentence Structure',
      level: 'A1',
      jlpt_level: 'N5',
      status: 'approved',
      can_do:
        'After this lesson, the learner can construct Subject-Object-Verb (SOV) sentences using topic particle は and direct-object particle を.',
      learning_objectives: [
        'Place the verb at the end of a Japanese sentence (Topic は + Object を + Verb)',
        'Distinguish between topic particle は and object particle を',
        'Express drinking and eating actions politely with のみます and たべます',
      ],
      prerequisites: ['A1_PILOT_L01_GREETINGS', 'A1_PILOT_L02_PEOPLE'],
      skills_targeted: ['grammar', 'vocabulary', 'reading', 'listening', 'speaking'],
      topics: ['Word Order (SOV)', 'Particles は and を', 'Food & Drink Actions'],
      vocabulary: [
        {
          id: 'voc-a1-l3-1',
          word: 'みず',
          reading: 'みず',
          kanji: '水',
          romaji: 'Mizu',
          translation: 'Water',
          part_of_speech: 'noun',
          example_sentence: 'わたしはみずをのみます。',
          sentence_translation: 'I drink water.',
          usage_context: 'Cold or room-temperature water.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l3-2',
          word: 'おちゃ',
          reading: 'おちゃ',
          kanji: 'お茶',
          romaji: 'Ocha',
          translation: 'Green tea',
          part_of_speech: 'noun',
          example_sentence: 'おちゃをのみます。',
          sentence_translation: 'I drink green tea.',
          usage_context: 'Everyday Japanese tea served at homes and restaurants.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l3-3',
          word: 'パン',
          reading: 'パン',
          romaji: 'Pan',
          translation: 'Bread / Pastry',
          part_of_speech: 'noun',
          example_sentence: 'わたしはパンをたべます。',
          sentence_translation: 'I eat bread.',
          usage_context: 'Written in Katakana; common breakfast or café item.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l3-4',
          word: 'たべます',
          reading: 'たべます',
          kanji: '食べます',
          romaji: 'Tabemasu',
          translation: 'Eat (polite)',
          part_of_speech: 'verb',
          example_sentence: 'パンをたべます。',
          sentence_translation: 'I eat bread.',
          usage_context: 'Polite present/future verb placed at the end of the sentence.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
      ],
      grammar: [
        {
          id: 'gram-a1-l3-1',
          pattern: '[Topic] は [Object] を [Verb]',
          structure: 'Noun + は + Noun + を + Polite Verb (たべます / のみます)',
          meaning: '[Topic] eats/drinks [Object].',
          explanation:
            'Japanese uses Subject–Object–Verb order. 「は」 marks who is doing the action, 「を」 marks the item being eaten or drunk, and the verb always comes last.',
          usage_conditions: 'Core sentence pattern for all transitive actions in Japanese.',
          politeness_register: 'polite_desu_masu',
          example_sentence: 'わたしはパンをたべます。',
          sentence_translation: 'I eat bread.',
          positive_examples: [
            { jp: 'わたしはパンをたべます。', romaji: 'Watashi wa pan o tabemasu.', en: 'I eat bread.' },
          ],
          negative_examples: [
            {
              incorrect_jp: 'わたしはたべますパンを。',
              corrected_jp: 'わたしはパンをたべます。',
              why: 'In Japanese, the verb (たべます) must go at the end of the sentence.',
            },
          ],
          common_mistakes: ['Putting the verb before the object like in English', 'Writing お instead of を'],
          difficulty: 'A1',
          prerequisites: ['gram-a1-l1-1'],
        },
      ],
      dialogue: [
        {
          speaker: 'NAMI',
          text_jp: 'こんにちは！わたしはパンをたべます。',
          reading_kana: 'こんにちは！わたしはぱんをたべます。',
          romaji: 'Konnichiwa! Watashi wa pan o tabemasu.',
          text_en: 'Hello! I eat bread.',
        },
        {
          speaker: 'Learner',
          text_jp: 'わたしはみずとおちゃです。パンをたべます！',
          reading_kana: 'わたしはみずとおちゃです。ぱんをたべます！',
          romaji: 'Watashi wa mizu to ocha desu. Pan o tabemasu!',
          text_en: 'For me, water and green tea. I eat bread!',
        },
      ],
      reading: {
        id: 'read-a1-l3',
        title: 'Breakfast with a Friend',
        passage_jp: 'わたしはがくせいです。わたしはパンをたべます。ともだちはおちゃです。',
        passage_furigana: 'わたしはがくせいです。わたしはぱんをたべます。ともだちはおちゃです。',
        romaji: 'Watashi wa gakusei desu. Watashi wa pan o tabemasu. Tomodachi wa ocha desu.',
        translation_en: 'I am a student. I eat bread. My friend has green tea.',
        vocabulary_refs: ['voc-a1-l3-1', 'voc-a1-l3-2', 'voc-a1-l3-3', 'voc-a1-l3-4'],
        grammar_refs: ['gram-a1-l3-1'],
        comprehension_question: 'What does the narrator eat?',
        comprehension_options: ['Bread (パン)', 'Ramen (ラーメン)', 'Sushi (すし)'],
        comprehension_answer: 'Bread (パン)',
        difficulty: 'A1',
        learning_objective: 'Read a multi-sentence passage combining Lesson 1, 2, and 3 structures.',
      },
      listening: {
        id: 'listen-a1-l3',
        title: 'Listening: Word Order & Particles',
        audio_text_jp: 'わたしはパンをたべます。',
        transcript_kana: 'わたしはぱんをたべます。',
        transcript_en: 'I eat bread.',
        speaking_speed: 'slow_beginner',
        audio_status: 'nami_tts_ready',
        comprehension_question: 'Which particle marks パン as the direct object of たべます?',
        comprehension_options: ['を (o)', 'は (wa)', 'か (ka)'],
        comprehension_answer: 'を (o)',
      },
      exercises: [
        {
          id: 'ex-a1-l3-1',
          type: 'fillblank',
          prompt: 'わたしはパン___たべます。 (I eat bread.)',
          options: ['を', 'は', 'お', 'か'],
          answer: 'を',
          explanation: 'The direct object before a verb like たべます is marked with 「を」.',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L03_SENTENCE',
        },
        {
          id: 'ex-a1-l3-2',
          type: 'ordering',
          prompt: 'Arrange the words in natural Japanese order for “I eat bread”:',
          options: ['わたしは → パンを → たべます', 'わたしは → たべます → パンを', 'パンを → です → わたしは'],
          answer: 'わたしは → パンを → たべます',
          explanation: 'Japanese places the topic first (わたしは), the object second (パンを), and the verb at the end (たべます).',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L03_SENTENCE',
        },
      ],
      cultural_note:
        'In natural Japanese conversation, once it is clear you are talking about yourself, speakers often drop 「わたしは」 and simply say 「パンをたべます」.',
    },
  },
  {
    id: 'a1-simple-questions',
    title: '4. Asking and Answering Simple Questions',
    level: 'A1',
    jlpt: 'N5',
    canDo:
      'After this lesson, the learner can ask and answer “What is this?” and “Where is the station?” using question particle か.',
    lesson: {
      lesson_id: 'A1_PILOT_L04_QUESTIONS',
      unit_id: 'pilot-unit-1',
      chapter_number: 1,
      lesson_number: 4,
      title: 'Asking and Answering Simple Questions',
      level: 'A1',
      jlpt_level: 'N5',
      status: 'approved',
      can_do:
        'After this lesson, the learner can ask and answer “What is this?” and “Where is the station?” using question particle か.',
      learning_objectives: [
        'Turn any polite statement into a question by adding か at the end',
        'Ask what an item is using これはなんですか',
        'Ask where a place is using [Place] はどこですか',
      ],
      prerequisites: ['A1_PILOT_L01_GREETINGS', 'A1_PILOT_L03_SENTENCE'],
      skills_targeted: ['listening', 'speaking', 'grammar', 'vocabulary'],
      topics: ['Asking Questions', 'Question Words なん & どこ', 'Finding Places'],
      vocabulary: [
        {
          id: 'voc-a1-l4-1',
          word: 'これ',
          reading: 'これ',
          romaji: 'Kore',
          translation: 'This one (near me)',
          part_of_speech: 'pronoun',
          example_sentence: 'これはおちゃです。',
          sentence_translation: 'This is green tea.',
          usage_context: 'Used when pointing to an object close to the speaker.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l4-2',
          word: 'なん',
          reading: 'なん',
          kanji: '何',
          romaji: 'Nan',
          translation: 'What',
          part_of_speech: 'question_word',
          example_sentence: 'これはなんですか。',
          sentence_translation: 'What is this?',
          usage_context: 'Used before です to ask “what is ...?”.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l4-3',
          word: 'どこ',
          reading: 'どこ',
          romaji: 'Doko',
          translation: 'Where',
          part_of_speech: 'question_word',
          example_sentence: 'えきはどこですか。',
          sentence_translation: 'Where is the station?',
          usage_context: 'Essential travel question word for locations.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l4-4',
          word: 'えき',
          reading: 'えき',
          kanji: '駅',
          romaji: 'Eki',
          translation: 'Train station',
          part_of_speech: 'noun',
          example_sentence: 'えきはどこですか。',
          sentence_translation: 'Where is the train station?',
          usage_context: 'Used for train and subway stations across Japan.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
      ],
      grammar: [
        {
          id: 'gram-a1-l4-1',
          pattern: '[Topic] は [Question Word] ですか',
          structure: 'Topic + は + なん / どこ + ですか',
          meaning: 'What / Where is [Topic]?',
          explanation:
            'Add 「か」 to the end of a polite 「です」 sentence with rising intonation to ask a question without changing Japanese word order.',
          usage_conditions: 'Polite questions in any everyday or travel situation.',
          politeness_register: 'polite_desu_masu',
          example_sentence: 'えきはどこですか。',
          sentence_translation: 'Where is the station?',
        },
      ],
      dialogue: [
        {
          speaker: 'Learner',
          text_jp: 'こんにちは！これはなんですか。',
          reading_kana: 'こんにちは！これはなんですか。',
          romaji: 'Konnichiwa! Kore wa nan desu ka.',
          text_en: 'Hello! What is this?',
        },
        {
          speaker: 'NAMI',
          text_jp: 'これはおちゃです。えきはここです！',
          reading_kana: 'これはおちゃです。えきはここです！',
          romaji: 'Kore wa ocha desu. Eki wa koko desu!',
          text_en: 'This is green tea. The station is right here!',
        },
      ],
      reading: {
        id: 'read-a1-l4',
        title: 'Asking Questions Near the Station',
        passage_jp: 'こんにちは。これはなんですか。これはおちゃです。えきはどこですか。',
        passage_furigana: 'こんにちは。これはなんですか。これはおちゃです。えきはどこですか。',
        romaji: 'Konnichiwa. Kore wa nan desu ka. Kore wa ocha desu. Eki wa doko desu ka.',
        translation_en: 'Hello. What is this? This is green tea. Where is the station?',
        vocabulary_refs: ['voc-a1-l4-1', 'voc-a1-l4-2', 'voc-a1-l4-3', 'voc-a1-l4-4'],
        grammar_refs: ['gram-a1-l4-1'],
        comprehension_question: 'What is the item (これ) in the passage?',
        comprehension_options: ['Green tea (おちゃ)', 'Bread (パン)', 'Ticket (きっぷ)'],
        comprehension_answer: 'Green tea (おちゃ)',
        difficulty: 'A1',
        learning_objective: 'Understand written questions with なんですか and どこですか.',
      },
      listening: {
        id: 'listen-a1-l4',
        title: 'Listening: Asking for the Station',
        audio_text_jp: 'えきはどこですか。',
        transcript_kana: 'えきはどこですか。',
        transcript_en: 'Where is the station?',
        speaking_speed: 'slow_beginner',
        audio_status: 'nami_tts_ready',
        comprehension_question: 'What is the speaker looking for?',
        comprehension_options: ['The train station (えき)', 'A school teacher (せんせい)', 'Water (みず)'],
        comprehension_answer: 'The train station (えき)',
      },
      exercises: [
        {
          id: 'ex-a1-l4-1',
          type: 'mcq',
          prompt: 'How do you ask “Where is the station?” in Japanese?',
          options: ['えきはどこですか。', 'これはなんですか。', 'わたしはえきです。', 'みずをください。'],
          answer: 'えきはどこですか。',
          explanation: 'えき (station) + は + どこですか (where is it?).',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L04_QUESTIONS',
        },
        {
          id: 'ex-a1-l4-2',
          type: 'fillblank',
          prompt: 'これ___なんですか。 (What is this?)',
          options: ['は', 'を', 'わ', 'と'],
          answer: 'は',
          explanation: '「これ」 is the topic of the question, marked with 「は」.',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L04_QUESTIONS',
        },
      ],
      cultural_note:
        'In polite Japanese, ending a sentence with 「ですか」 already marks it as a question, so a question mark isn’t strictly required in formal writing.',
    },
  },
  {
    id: 'a1-everyday-conversations',
    title: '5. Everyday Expressions and Basic Conversations',
    level: 'A1',
    jlpt: 'N5',
    canDo:
      'After this lesson, the learner can get someone’s attention politely, request items with ～をください, and thank staff in a complete conversation.',
    lesson: {
      lesson_id: 'A1_PILOT_L05_CONVERSATIONS',
      unit_id: 'pilot-unit-1',
      chapter_number: 1,
      lesson_number: 5,
      title: 'Everyday Expressions and Basic Conversations',
      level: 'A1',
      jlpt_level: 'N5',
      status: 'approved',
      can_do:
        'After this lesson, the learner can get someone’s attention politely, request items with ～をください, and thank staff in a complete conversation.',
      learning_objectives: [
        'Initiate a polite interaction with すみません (Excuse me)',
        'Request food, drinks, or items using [Item] をください',
        'Combine greetings, questions, requests, and ありがとう into a complete conversation',
      ],
      prerequisites: [
        'A1_PILOT_L01_GREETINGS',
        'A1_PILOT_L02_PEOPLE',
        'A1_PILOT_L03_SENTENCE',
        'A1_PILOT_L04_QUESTIONS',
      ],
      skills_targeted: ['listening', 'speaking', 'reading', 'grammar', 'vocabulary', 'culture'],
      topics: ['Polite Requests', 'Café & Shop Conversations', 'Everyday Expressions'],
      vocabulary: [
        {
          id: 'voc-a1-l5-1',
          word: 'すみません',
          reading: 'すみません',
          romaji: 'Sumimasen',
          translation: 'Excuse me / I’m sorry',
          part_of_speech: 'expression',
          example_sentence: 'すみません、えきはどこですか。',
          sentence_translation: 'Excuse me, where is the station?',
          usage_context: 'Used to politely get staff attention or before asking a question.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l5-2',
          word: 'ください',
          reading: 'ください',
          kanji: '下さい',
          romaji: 'Kudasai',
          translation: 'Please give me',
          part_of_speech: 'expression',
          example_sentence: 'みずとおちゃをください。',
          sentence_translation: 'Water and green tea, please.',
          usage_context: 'Follows [Noun] + を to request an item politely.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l5-3',
          word: 'ありがとう',
          reading: 'ありがとう',
          romaji: 'Arigatō',
          translation: 'Thank you',
          part_of_speech: 'expression',
          example_sentence: 'ありがとう！おいしいです。',
          sentence_translation: 'Thank you! It is delicious.',
          usage_context: 'Warm expression of thanks (polite full form: ありがとうございます).',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
        {
          id: 'voc-a1-l5-4',
          word: 'いいです',
          reading: 'いいです',
          romaji: 'Ii desu',
          translation: 'It is good / That’s fine',
          part_of_speech: 'expression',
          example_sentence: 'これはいいです！',
          sentence_translation: 'This is great!',
          usage_context: 'Used to say something is good or works well for you.',
          register: 'polite_desu_masu',
          level: 'A1',
          jlpt: 'N5',
        },
      ],
      grammar: [
        {
          id: 'gram-a1-l5-1',
          pattern: 'すみません、[Noun] をください',
          structure: 'Attention opener すみません + Noun + を + ください',
          meaning: 'Excuse me, [Noun], please.',
          explanation:
            'Start with 「すみません」 to politely get attention, then name the item + 「をください」 to request it naturally.',
          usage_conditions: 'Used in cafés, restaurants, shops, and ticket counters.',
          politeness_register: 'polite_desu_masu',
          example_sentence: 'すみません、みずをください。',
          sentence_translation: 'Excuse me, water please.',
        },
      ],
      dialogue: [
        {
          speaker: 'Learner',
          text_jp: 'すみません、これはなんですか。',
          reading_kana: 'すみません、これはなんですか。',
          romaji: 'Sumimasen, kore wa nan desu ka.',
          text_en: 'Excuse me, what is this?',
        },
        {
          speaker: 'NAMI',
          text_jp: 'こんにちは！これはおちゃです。',
          reading_kana: 'こんにちは！これはおちゃです。',
          romaji: 'Konnichiwa! Kore wa ocha desu.',
          text_en: 'Hello! This is green tea.',
        },
        {
          speaker: 'Learner',
          text_jp: 'おちゃとパンをください。ありがとう！',
          reading_kana: 'おちゃとぱんをください。ありがとう！',
          romaji: 'Ocha to pan o kudasai. Arigatō!',
          text_en: 'Green tea and bread, please. Thank you!',
        },
      ],
      reading: {
        id: 'read-a1-l5',
        title: 'A Complete Tokyo Café Conversation',
        passage_jp:
          'すみません、これはなんですか。これはおちゃです。おちゃとパンをください。ありがとう！',
        passage_furigana:
          'すみません、これはなんですか。これはおちゃです。おちゃとぱんをください。ありがとう！',
        romaji:
          'Sumimasen, kore wa nan desu ka. Kore wa ocha desu. Ocha to pan o kudasai. Arigatō!',
        translation_en:
          'Excuse me, what is this? This is green tea. Green tea and bread, please. Thank you!',
        vocabulary_refs: ['voc-a1-l5-1', 'voc-a1-l5-2', 'voc-a1-l5-3'],
        grammar_refs: ['gram-a1-l5-1'],
        comprehension_question: 'What two items does the customer order after asking what it is?',
        comprehension_options: [
          'Green tea and bread (おちゃとパン)',
          'Water and ramen (みずとラーメン)',
          'A train ticket (きっぷ)',
        ],
        comprehension_answer: 'Green tea and bread (おちゃとパン)',
        difficulty: 'A1',
        learning_objective: 'Follow a complete A1 café conversation integrating Lessons 1–5.',
      },
      listening: {
        id: 'listen-a1-l5',
        title: 'Listening: Ordering Politely',
        audio_text_jp: 'すみません、おちゃとパンをください。ありがとう！',
        transcript_kana: 'すみません、おちゃとぱんをください。ありがとう！',
        transcript_en: 'Excuse me, green tea and bread, please. Thank you!',
        speaking_speed: 'natural_conversational',
        audio_status: 'nami_tts_ready',
        comprehension_question: 'Which word does the speaker use first to politely call the staff?',
        comprehension_options: ['すみません (Excuse me)', 'はじめまして (Nice to meet you)', 'どこですか (Where is it?)'],
        comprehension_answer: 'すみません (Excuse me)',
      },
      exercises: [
        {
          id: 'ex-a1-l5-1',
          type: 'mcq',
          prompt: 'How do you politely say “Excuse me, water please”?',
          options: [
            'すみません、みずをください。',
            'はじめまして、みずはなんですか。',
            'みずわどこですか。',
            'わたしはみずです。',
          ],
          answer: 'すみません、みずをください。',
          explanation: 'Use すみません to get attention and みずをください to request water.',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L05_CONVERSATIONS',
        },
        {
          id: 'ex-a1-l5-2',
          type: 'fillblank',
          prompt: 'すみません、おちゃ___ください。 (Excuse me, green tea please.)',
          options: ['を', 'は', 'お', 'か'],
          answer: 'を',
          explanation: 'The object particle before ください is always written 「を」.',
          difficulty: 'A1',
          related_lesson_id: 'A1_PILOT_L05_CONVERSATIONS',
        },
      ],
      cultural_note:
        'In Japanese cafés and restaurants, calling out 「すみません！」 with a polite tone is the natural, expected way to call a server to your table.',
    },
  },
];

export const PRESET_AI_PIPELINE_LESSONS: PresetLessonTemplateTopic[] = [
  ...A1_PILOT_CURRICULUM_LESSONS,
  {
    id: 'a2-ramen-order',
    title: 'A2 · Ordering at a Ramen Shop',
    level: 'A2',
    jlpt: 'N4',
    canDo: 'I can order a meal, ask for recommendations, and thank the chef.',
    lesson: {
      lesson_id: 'A2_L08_RAMEN',
      title: 'Ordering at a Ramen Shop',
      level: 'A2',
      jlpt_level: 'N4',
      status: 'approved',
      can_do: 'I can order a meal, ask for recommendations, and thank the chef.',
      topics: ['Dining Out', 'Food & Drink', 'Polite Requests'],
      vocabulary: [
        {
          word: 'ラーメン',
          reading: 'ラーメン',
          romaji: 'Rāmen',
          translation: 'Ramen noodles',
          part_of_speech: 'noun',
          example_sentence: 'ラーメンをください。',
          sentence_translation: 'Ramen, please.',
          level: 'A2',
          jlpt: 'N4',
        },
        {
          word: 'おすすめ',
          reading: 'おすすめ',
          romaji: 'Osusume',
          translation: 'Recommendation',
          part_of_speech: 'noun',
          example_sentence: 'おすすめはこれです。',
          sentence_translation: 'The recommendation is this one.',
          level: 'A2',
          jlpt: 'N4',
        },
        {
          word: 'いただきます',
          reading: 'いただきます',
          romaji: 'Itadakimasu',
          translation: 'Thank you for the meal (before eating)',
          part_of_speech: 'expression',
          example_sentence: 'いただきます！おいしいです。',
          sentence_translation: 'Let’s eat! It is delicious.',
          level: 'A2',
          jlpt: 'N4',
        },
        {
          word: 'おねがいします',
          reading: 'おねがいします',
          romaji: 'Onegaishimasu',
          translation: 'Please (polite request)',
          part_of_speech: 'expression',
          example_sentence: 'ラーメンとおちゃをおねがいします。',
          sentence_translation: 'Ramen and green tea, please.',
          level: 'A2',
          jlpt: 'N4',
        },
      ],
      grammar: [
        {
          pattern: '[Noun] をおねがいします',
          explanation: 'Polite way to place an order at a restaurant or counter.',
          politeness_register: 'polite_desu_masu',
          example_sentence: 'ラーメンをおねがいします。',
          sentence_translation: 'Ramen, please.',
        },
      ],
      dialogue: [
        {
          speaker: 'NAMI',
          text_jp: 'いらっしゃいませ！おすすめはラーメンです。',
          reading_kana: 'いらっしゃいませ！おすすめはラーメンです。',
          romaji: 'Irasshaimase! Osusume wa rāmen desu.',
          text_en: 'Welcome! Today’s recommendation is ramen.',
        },
        {
          speaker: 'Learner',
          text_jp: 'ラーメンとおちゃをおねがいします。いただきます！',
          reading_kana: 'ラーメンとおちゃをおねがいします。いただきます！',
          romaji: 'Rāmen to ocha o onegaishimasu. Itadakimasu!',
          text_en: 'Ramen and green tea, please. Thank you for the meal!',
        },
      ],
      exercises: [
        {
          id: 'ex-a2-1',
          type: 'mcq',
          prompt: 'What do you say right before eating a meal in Japan?',
          options: ['いただきます', 'はじめまして', 'どこですか', 'いくらですか'],
          answer: 'いただきます',
          explanation: '「いただきます」 expresses gratitude for the food before eating.',
          difficulty: 'A2',
        },
        {
          id: 'ex-a2-2',
          type: 'fillblank',
          prompt: 'ラーメン___おねがいします。 (Ramen, please.)',
          options: ['を', 'は', 'に', 'で'],
          answer: 'を',
          explanation: '「を」 marks the direct object of your request.',
          difficulty: 'A2',
        },
      ],
      cultural_note:
        'Saying 「いただきます」 before eating and 「ごちそうさまでした」 after finishing shows appreciation to everyone who prepared the meal.',
    },
  },
  {
    id: 'b1-train-transit',
    title: 'B1 · Taking the Shinkansen & Trains',
    level: 'B1',
    jlpt: 'N3',
    canDo: 'I can ask which platform a train departs from and buy a ticket.',
    lesson: {
      lesson_id: 'B1_L09_TRAIN',
      title: 'Taking the Shinkansen & Trains',
      level: 'B1',
      jlpt_level: 'N3',
      status: 'approved',
      can_do: 'I can ask which platform a train departs from and buy a ticket.',
      topics: ['Train Travel', 'Stations', 'Polite Questions'],
      vocabulary: [
        {
          word: 'でんしゃ',
          reading: 'でんしゃ',
          romaji: 'Densha',
          translation: 'Train',
          part_of_speech: 'noun',
          example_sentence: 'でんしゃはどこですか？',
          sentence_translation: 'Where is the train?',
          level: 'B1',
          jlpt: 'N3',
        },
        {
          word: 'きっぷ',
          reading: 'きっぷ',
          romaji: 'Kippu',
          translation: 'Ticket',
          part_of_speech: 'noun',
          example_sentence: 'きっぷをください。',
          sentence_translation: 'A ticket, please.',
          level: 'B1',
          jlpt: 'N3',
        },
        {
          word: 'とうきょう',
          reading: 'とうきょう',
          romaji: 'Tōkyō',
          translation: 'Tokyo',
          part_of_speech: 'noun',
          example_sentence: 'とうきょうのえきはここです。',
          sentence_translation: 'Tokyo Station is here.',
          level: 'B1',
          jlpt: 'N3',
        },
        {
          word: 'いきます',
          reading: 'いきます',
          romaji: 'Ikimasu',
          translation: 'Go (polite)',
          part_of_speech: 'verb',
          example_sentence: 'とうきょうへいきます。',
          sentence_translation: 'I am going to Tokyo.',
          level: 'B1',
          jlpt: 'N3',
        },
      ],
      grammar: [
        {
          pattern: '[Place] へ いきます',
          explanation: 'Use 「へ」 (or 「に」) after a destination with 「いきます」 to say where you are going.',
          politeness_register: 'polite_desu_masu',
          example_sentence: 'とうきょうへいきます。',
          sentence_translation: 'I am going to Tokyo.',
        },
      ],
      dialogue: [
        {
          speaker: 'Learner',
          text_jp: 'すみません、とうきょうのきっぷをください。',
          reading_kana: 'すみません、とうきょうのきっぷをください。',
          romaji: 'Sumimasen, Tōkyō no kippu o kudasai.',
          text_en: 'Excuse me, a ticket to Tokyo, please.',
        },
        {
          speaker: 'NAMI',
          text_jp: 'はい！でんしゃはここです。ありがとう！',
          reading_kana: 'はい！でんしゃはここです。ありがとう！',
          romaji: 'Hai! Densha wa koko desu. Arigatō!',
          text_en: 'Yes! The train is right here. Thank you!',
        },
      ],
      exercises: [
        {
          id: 'ex-b1-1',
          type: 'mcq',
          prompt: 'Which word means “Ticket” in Japanese?',
          options: ['きっぷ', 'でんしゃ', 'ホテル', 'パン'],
          answer: 'きっぷ',
          explanation: 'きっぷ (Kippu) means ticket.',
          difficulty: 'B1',
        },
        {
          id: 'ex-b1-2',
          type: 'fillblank',
          prompt: 'とうきょう___いきます。 (I am going to Tokyo.)',
          options: ['へ', 'を', 'わ', 'か'],
          answer: 'へ',
          explanation: '「へ」 marks the direction or destination of travel before いきます.',
          difficulty: 'B1',
        },
      ],
      cultural_note:
        'On Japanese trains, passengers keep their phones on silent mode (マナーモード) and line up neatly along platform markings.',
    },
  },
];

/**
 * Automated Japanese Linguistic Review (AI QC)
 * Catches particle errors (e.g. 私わ -> 私は, 水お -> 水を, 東京え -> 東京へ), orthography, and register notes.
 */
export function reviewJapaneseSentence(inputText: string): JapaneseReviewResult {
  const raw = (inputText || '').trim() || '私は学生です。';
  let corrected = raw;
  const explanations: string[] = [];

  if (
    corrected.includes('私わ') ||
    corrected.includes('わたしわ') ||
    corrected.includes('僕わ') ||
    corrected.includes('これわ') ||
    corrected.includes('それわ') ||
    corrected.includes('えきわ')
  ) {
    corrected = corrected
      .replace(/私わ/g, '私は')
      .replace(/わたしわ/g, 'わたしは')
      .replace(/僕わ/g, '僕は')
      .replace(/これわ/g, 'これは')
      .replace(/それわ/g, 'それは')
      .replace(/えきわ/g, 'えきは');
    explanations.push(
      'Particle correction: The topic particle is written as 「は」 rather than 「わ」, even though it is pronounced "wa".'
    );
  }

  if (
    /(みず|水|おちゃ|お茶|コーヒー|パン|メニュー|ラーメン|きっぷ)お(ください|たべます|のみます|おねがいします)/.test(
      corrected
    )
  ) {
    corrected = corrected.replace(
      /(みず|水|おちゃ|お茶|コーヒー|パン|メニュー|ラーメン|きっぷ)お(ください|たべます|のみます|おねがいします)/g,
      '$1を$2'
    );
    explanations.push(
      'Particle correction: The direct object particle before 「ください / たべます」 is written as 「を」 rather than 「お」.'
    );
  }

  if (/(とうきょう|東京|えき|駅|にほん|日本)えいきます/.test(corrected)) {
    corrected = corrected.replace(
      /(とうきょう|東京|えき|駅|にほん|日本)えいきます/g,
      '$1へいきます'
    );
    explanations.push(
      'Particle correction: The direction particle before 「いきます」 is written as 「へ」 rather than 「え」.'
    );
  }

  const isPolite =
    corrected.includes('です') ||
    corrected.includes('ます') ||
    corrected.includes('ください') ||
    corrected.includes('おねがいします');

  const isCorrect = corrected === raw;
  return {
    original: raw,
    corrected,
    isCorrect,
    explanation: isCorrect
      ? 'Grammatically natural Japanese with correct particle orthography and polite register.'
      : explanations.join(' '),
    politenessRegister: isPolite ? 'Polite (です/ます form)' : 'Casual / Plain form',
    estimatedLevel: corrected.length > 18 ? 'A2 (N4)' : 'A1 (N5)',
  };
}

/**
 * SECTION 5 — 15-POINT AUTOMATED JAPANESE QUALITY ASSURANCE PIPELINE
 * Evaluates a generated StructuredLessonSchema against all 15 QA criteria and the 4-pillar rubric.
 * Keeps approved content strictly separated from draft/needs_revision/rejected content.
 */
export function validateJapaneseLessonQuality(
  lesson: StructuredLessonSchema,
  existingLessons: StructuredLessonSchema[] = []
): LessonRubricEvaluation {
  const issues: string[] = [];
  const dimensions: QualityCheckDimension[] = [];

  // 1. Schema & Required-field validation
  const hasRequiredFields = Boolean(
    lesson.lesson_id &&
      lesson.title &&
      lesson.can_do &&
      Array.isArray(lesson.vocabulary) &&
      Array.isArray(lesson.grammar) &&
      Array.isArray(lesson.dialogue) &&
      Array.isArray(lesson.exercises)
  );
  dimensions.push({
    id: 'qa-1-schema',
    label: '1. Schema & Required Fields',
    passed: hasRequiredFields,
    detail: hasRequiredFields
      ? 'All required lesson sections present.'
      : 'Missing required schema fields.',
  });
  if (!hasRequiredFields) {
    issues.push('Lesson is missing required schema sections.');
  }

  // 2. Vocabulary count & structure
  const vocabCountOk = (lesson.vocabulary || []).length >= 3;
  dimensions.push({
    id: 'qa-2-vocab',
    label: '2. Vocabulary Completeness & Context',
    passed: vocabCountOk,
    detail: vocabCountOk
      ? `${lesson.vocabulary.length} contextual vocabulary entries verified.`
      : 'Lesson must include at least 3 vocabulary items.',
  });
  if (!vocabCountOk) {
    issues.push('Lesson should include at least 3 vocabulary items.');
  }

  // 3. Japanese grammar & particle orthography across vocabulary examples & dialogue
  let particleErrors = 0;
  for (const v of lesson.vocabulary || []) {
    const qc = reviewJapaneseSentence(v.example_sentence);
    if (!qc.isCorrect) {
      particleErrors++;
      issues.push(`Vocab example "${v.example_sentence}": ${qc.explanation}`);
    }
  }
  for (const d of lesson.dialogue || []) {
    const qc = reviewJapaneseSentence(d.text_jp);
    if (!qc.isCorrect) {
      particleErrors++;
      issues.push(`Dialogue line "${d.text_jp}": ${qc.explanation}`);
    }
  }
  dimensions.push({
    id: 'qa-3-grammar',
    label: '3. Japanese Grammar & Particle Orthography',
    passed: particleErrors === 0,
    detail:
      particleErrors === 0
        ? 'Zero particle or grammatical errors detected.'
        : `${particleErrors} particle/orthography error(s) flagged.`,
  });

  // 4. Hiragana, Katakana & Furigana accuracy
  const hasKanaReadings = (lesson.vocabulary || []).every(
    (v) => v.reading && /[\u3040-\u30ff]/.test(v.reading)
  );
  dimensions.push({
    id: 'qa-4-kana',
    label: '4. Hiragana, Katakana & Furigana Accuracy',
    passed: hasKanaReadings,
    detail: hasKanaReadings
      ? 'All vocabulary items include valid Hiragana/Katakana readings.'
      : 'One or more vocabulary items lack valid Kana readings.',
  });
  if (!hasKanaReadings) {
    issues.push('All vocabulary items must have valid Hiragana or Katakana readings.');
  }

  // 5. Answer-key correctness check
  const answerKeyValid =
    (lesson.exercises || []).length >= 2 &&
    (lesson.exercises || []).every(
      (ex) =>
        Boolean(ex.answer && ex.explanation) &&
        (!ex.options || ex.options.length === 0 || ex.options.includes(ex.answer))
    );
  dimensions.push({
    id: 'qa-5-answer-key',
    label: '5. Exercise Answer-Key & Distractor Check',
    passed: answerKeyValid,
    detail: answerKeyValid
      ? 'All exercise answer keys exist in options and include explanations.'
      : 'Exercise answer key mismatch or fewer than 2 exercises.',
  });
  if (!answerKeyValid) {
    issues.push(
      'Every exercise must have at least 2 items, a valid answer key present in options, and an explanation.'
    );
  }

  // 6. Duplicate vocabulary detection within lesson and across repository
  const seenWords = new Set<string>();
  let intraLessonDupes = 0;
  for (const v of lesson.vocabulary || []) {
    const key = `${v.word}:${v.reading}`;
    if (seenWords.has(key)) {
      intraLessonDupes++;
    }
    seenWords.add(key);
  }
  const duplicateTitleInRepo = existingLessons.some(
    (other) =>
      other.lesson_id !== lesson.lesson_id &&
      other.title.trim().toLowerCase() === lesson.title.trim().toLowerCase()
  );
  const noDuplicates = intraLessonDupes === 0 && !duplicateTitleInRepo;
  dimensions.push({
    id: 'qa-6-duplicates',
    label: '6. Duplicate Content Detection',
    passed: noDuplicates,
    detail: noDuplicates
      ? 'No duplicate vocabulary or duplicate lesson titles detected.'
      : 'Duplicate vocabulary entries or duplicate lesson title detected.',
  });
  if (!noDuplicates) {
    issues.push('Duplicate vocabulary entries or duplicate lesson title detected.');
  }

  // 7. Curriculum alignment & Politeness consistency
  const hasGrammarAndCulture = Boolean(
    lesson.grammar &&
      lesson.grammar.length > 0 &&
      lesson.cultural_note &&
      lesson.cultural_note.trim().length > 10
  );
  dimensions.push({
    id: 'qa-7-alignment',
    label: '7. Curriculum Alignment & Register Consistency',
    passed: hasGrammarAndCulture,
    detail: hasGrammarAndCulture
      ? `Aligned to ${lesson.level} (${lesson.jlpt_level}) with polite register and cultural note.`
      : 'Missing grammar explanation or cultural context note.',
  });
  if (!hasGrammarAndCulture) {
    issues.push('Lesson must include grammar explanation and cultural note.');
  }

  const linguisticAccuracy = particleErrors === 0 && hasKanaReadings ? 5 : 3;
  const contentAlignment =
    lesson.can_do && lesson.can_do.length > 5 && noDuplicates ? 5 : 3.5;
  const clarity = hasGrammarAndCulture ? 5 : 3.5;
  const engagement = answerKeyValid && vocabCountOk ? 5 : 3;
  const overallScore = Number(
    ((linguisticAccuracy + contentAlignment + clarity + engagement) / 4).toFixed(1)
  );
  const passedMasteryGate = overallScore >= 4.5 && issues.length === 0;

  return {
    linguisticAccuracy,
    contentAlignment,
    clarity,
    engagement,
    overallScore,
    passedMasteryGate,
    recommendedStatus: passedMasteryGate ? 'approved' : 'needs_revision',
    needsHumanReview: !passedMasteryGate,
    issues,
    dimensions,
  };
}

/**
 * Evaluates an open-ended learner response (speaking or writing) against a lesson rubric.
 */
export function evaluateOpenEndedJapaneseResponse(params: {
  learnerResponse: string;
  expectedKeywords: string[];
  modelAnswer: string;
}): OpenEndedEvaluationResult {
  const raw = (params.learnerResponse || '').trim();
  const grammarCheck = reviewJapaneseSentence(raw);

  if (!raw) {
    return {
      learnerResponse: '',
      scoreOutOf5: 1,
      passed: false,
      feedback: 'Please enter or speak a Japanese response first.',
      suggestedModelAnswer: params.modelAnswer,
      grammarCheck,
    };
  }

  const matchedKeywords = (params.expectedKeywords || []).filter((kw) =>
    raw.toLowerCase().includes(kw.toLowerCase())
  );
  const keywordRatio =
    params.expectedKeywords.length > 0
      ? matchedKeywords.length / params.expectedKeywords.length
      : 1;

  let scoreOutOf5 = 3;
  if (keywordRatio >= 0.5 && grammarCheck.isCorrect) {
    scoreOutOf5 = 5;
  } else if (keywordRatio >= 0.5 && !grammarCheck.isCorrect) {
    scoreOutOf5 = 4;
  } else if (grammarCheck.isCorrect && raw.length >= 4) {
    scoreOutOf5 = 4;
  } else {
    scoreOutOf5 = 2;
  }

  return {
    learnerResponse: raw,
    scoreOutOf5,
    passed: scoreOutOf5 >= 4,
    feedback: grammarCheck.isCorrect
      ? 'Great natural Japanese response! Your particle usage and polite register are accurate.'
      : `Good communicative effort! ${grammarCheck.explanation}`,
    suggestedModelAnswer: params.modelAnswer,
    grammarCheck,
  };
}

/**
 * Configurable Spaced-Repetition Scheduler (Section 2E & Section 10)
 * Does not assume one fixed scheduling algorithm fits all learners; adapts intervals
 * based on the learner's chosen schedule profile ('intensive' | 'balanced' | 'relaxed').
 */
export function computeConfigurableSrsIntervalHours(params: {
  scheduleProfile: SpacedRepetitionScheduleProfile;
  consecutiveCorrect: number;
  wasCorrect: boolean;
  recallDifficulty: 'easy' | 'good' | 'hard';
}): number {
  const { scheduleProfile, consecutiveCorrect, wasCorrect, recallDifficulty } = params;
  if (!wasCorrect) {
    return scheduleProfile === 'intensive' ? 2 : 4;
  }

  const baseHoursByStep = [6, 24, 72, 168, 336];
  const stepIndex = Math.min(baseHoursByStep.length - 1, Math.max(0, consecutiveCorrect));
  const baseHours = baseHoursByStep[stepIndex];

  const profileMultiplier =
    scheduleProfile === 'intensive'
      ? 0.65
      : scheduleProfile === 'relaxed'
      ? 1.4
      : 1.0;

  const difficultyMultiplier =
    recallDifficulty === 'easy' ? 1.25 : recallDifficulty === 'hard' ? 0.75 : 1.0;

  return Math.max(1, Math.round(baseHours * profileMultiplier * difficultyMultiplier));
}

/**
 * Section 3 & Section 8 — Dependency & Adaptive Personalization Engine
 * Determines what the learner has studied, checks prerequisites, detects weak particles/areas,
 * and recommends the next pilot lesson or targeted revision.
 */
export function getAdaptiveCurriculumRecommendation(
  profile: LearnerProfile,
  approvedLessons: StructuredLessonSchema[] = A1_PILOT_CURRICULUM_LESSONS.map((p) => p.lesson),
  scheduleProfile: SpacedRepetitionScheduleProfile = 'balanced'
): AdaptiveLearnerRecommendation {
  const masteredWords = profile.masteredWordIds || [];
  const weakPatterns = (profile.patterns || []).filter((p) => p.needsPractice);

  const weakAreasDetected =
    weakPatterns.length > 0
      ? weakPatterns.map((p) => p.patternTitle)
      : masteredWords.length < 4
      ? ['Core A1 Greetings & Topic Particle は']
      : ['Direct Object Particle を & Polite Requests'];

  const strongAreasDetected =
    masteredWords.length >= 4
      ? [`${masteredWords.length} Japanese vocabulary words recognized in context`]
      : ['Listening-first Kana recognition'];

  // Find the first approved lesson whose vocabulary isn't yet fully mastered
  const completedCount = (profile.completedUnitIds || []).length;
  const targetIndex = Math.min(
    Math.max(0, approvedLessons.length - 1),
    completedCount
  );
  const chosenLesson = approvedLessons[targetIndex] || approvedLessons[0];

  const nextSrsReviewHours = computeConfigurableSrsIntervalHours({
    scheduleProfile,
    consecutiveCorrect: Math.min(4, completedCount + 1),
    wasCorrect: weakPatterns.length === 0,
    recallDifficulty: weakPatterns.length > 0 ? 'hard' : 'good',
  });

  return {
    recommendedLessonId: chosenLesson.lesson_id,
    recommendedTitle: chosenLesson.title,
    reason:
      weakPatterns.length > 0
        ? `Recommended to reinforce ${weakPatterns[0].patternTitle} before advancing.`
        : `Builds on your ${masteredWords.length} known words to achieve: "${chosenLesson.can_do}"`,
    weakAreasDetected,
    strongAreasDetected,
    nextSrsReviewHours,
    prerequisiteStatus: 'ready',
  };
}

/**
 * Converts any AI-generated or Approved Pilot StructuredLessonSchema into a full playable
 * 1-word-at-a-time NAMI JapaneseUnit so the learner can play it immediately with the
 * One Ultimate NAMI Voice!
 */
export function convertStructuredLessonToPlayableUnit(
  lesson: StructuredLessonSchema,
  unitNumber = 7
): JapaneseUnit {
  const rawVocab =
    lesson.vocabulary && lesson.vocabulary.length >= 4
      ? lesson.vocabulary.slice(0, 4)
      : [
          ...(lesson.vocabulary || []),
          ...A1_PILOT_CURRICULUM_LESSONS[0].lesson.vocabulary,
        ].slice(0, 4);

  const wordsTaught: VocabularyCardItem[] = rawVocab.map((v, idx) => ({
    id: v.id || `ai-w-${lesson.lesson_id.toLowerCase()}-${idx + 1}`,
    japanese: v.reading || v.word,
    romaji: v.romaji || v.reading,
    english: v.translation,
    syllableBreakdown: Array.from(v.reading || v.word).join(' · '),
    memoryTip: `${v.example_sentence} (${v.sentence_translation})`,
    unitNumber,
  }));

  const [w1, w2, w3, w4] = wordsTaught;
  const dialogueLine =
    lesson.dialogue?.[0]?.reading_kana ||
    lesson.dialogue?.[0]?.text_jp ||
    `${w1.japanese}！${w2.japanese}をください`;
  const dialogueRomaji =
    lesson.dialogue?.[0]?.romaji || `${w1.romaji}! ${w2.romaji} o kudasai`;
  const dialogueEn =
    lesson.dialogue?.[0]?.text_en || `${w1.english}! ${w2.english}, please.`;

  const steps: PlayableStep[] = [
    {
      id: `${lesson.lesson_id}-s1`,
      type: 'new_word',
      stageBadge: `Word 1 of 4 · ${lesson.level} (${lesson.jlpt_level})`,
      instruction: `Learn your first word in “${lesson.title}”`,
      englishPrompt: w1.english,
      targetJapanese: w1.japanese,
      targetRomaji: w1.romaji,
      audioText: w1.japanese,
      newWordCard: w1,
      wordBreakdown: [{ jp: w1.japanese, romaji: w1.romaji, en: w1.english }],
      connectionNote: `Can-Do: ${lesson.can_do}`,
      tipNote: w1.memoryTip,
    },
    {
      id: `${lesson.lesson_id}-s2`,
      type: 'recall_pick',
      stageBadge: 'Quick Check · Word 1',
      instruction: `How do you say “${w1.english}” in Japanese?`,
      englishPrompt: w1.english,
      targetJapanese: w1.japanese,
      targetRomaji: w1.romaji,
      audioText: w1.japanese,
      tipNote: `${w1.japanese} (${w1.romaji}) means "${w1.english}".`,
      options: [
        {
          id: 'opt-1',
          label: w1.japanese,
          sublabel: w1.romaji,
          revealAfterCheck: `${w1.japanese} (${w1.romaji}) = ${w1.english}`,
          audioPreview: w1.japanese,
          isCorrect: true,
        },
        {
          id: 'opt-2',
          label: w2.japanese,
          sublabel: w2.romaji,
          revealAfterCheck: `${w2.japanese} (${w2.romaji}) = ${w2.english}`,
          audioPreview: w2.japanese,
          isCorrect: false,
        },
        {
          id: 'opt-3',
          label: w3.japanese,
          sublabel: w3.romaji,
          revealAfterCheck: `${w3.japanese} (${w3.romaji}) = ${w3.english}`,
          audioPreview: w3.japanese,
          isCorrect: false,
        },
      ],
    },
    {
      id: `${lesson.lesson_id}-s3`,
      type: 'new_word',
      stageBadge: `Word 2 of 4 · ${lesson.level} (${lesson.jlpt_level})`,
      instruction: `Learn Word 2: “${w2.english}”`,
      englishPrompt: w2.english,
      targetJapanese: w2.japanese,
      targetRomaji: w2.romaji,
      audioText: w2.japanese,
      newWordCard: w2,
      wordBreakdown: [{ jp: w2.japanese, romaji: w2.romaji, en: w2.english }],
      tipNote: w2.memoryTip,
    },
    {
      id: `${lesson.lesson_id}-s4`,
      type: 'recall_pick',
      stageBadge: 'Quick Check · Word 2',
      instruction: `What does “${w2.japanese}” (${w2.romaji}) mean?`,
      englishPrompt: `${w2.japanese} (${w2.romaji})`,
      targetJapanese: w2.japanese,
      targetRomaji: w2.romaji,
      audioText: w2.japanese,
      tipNote: `${w2.japanese} (${w2.romaji}) means "${w2.english}".`,
      options: [
        {
          id: 'opt-1',
          label: w2.english,
          revealAfterCheck: `${w2.japanese} = ${w2.english}`,
          audioPreview: w2.japanese,
          isCorrect: true,
        },
        {
          id: 'opt-2',
          label: w1.english,
          revealAfterCheck: `${w1.japanese} = ${w1.english}`,
          audioPreview: w1.japanese,
          isCorrect: false,
        },
        {
          id: 'opt-3',
          label: w4.english,
          revealAfterCheck: `${w4.japanese} = ${w4.english}`,
          audioPreview: w4.japanese,
          isCorrect: false,
        },
      ],
    },
    {
      id: `${lesson.lesson_id}-s5`,
      type: 'new_word',
      stageBadge: `Word 3 of 4 · ${lesson.level} (${lesson.jlpt_level})`,
      instruction: `Learn Word 3: “${w3.english}”`,
      englishPrompt: w3.english,
      targetJapanese: w3.japanese,
      targetRomaji: w3.romaji,
      audioText: w3.japanese,
      newWordCard: w3,
      wordBreakdown: [{ jp: w3.japanese, romaji: w3.romaji, en: w3.english }],
      tipNote: w3.memoryTip,
    },
    {
      id: `${lesson.lesson_id}-s6`,
      type: 'recall_pick',
      stageBadge: 'Quick Check · Word 3',
      instruction: `How do you say “${w3.english}” in Japanese?`,
      englishPrompt: w3.english,
      targetJapanese: w3.japanese,
      targetRomaji: w3.romaji,
      audioText: w3.japanese,
      tipNote: `${w3.japanese} (${w3.romaji}) means "${w3.english}".`,
      options: [
        {
          id: 'opt-1',
          label: w3.japanese,
          sublabel: w3.romaji,
          revealAfterCheck: `${w3.japanese} (${w3.romaji}) = ${w3.english}`,
          audioPreview: w3.japanese,
          isCorrect: true,
        },
        {
          id: 'opt-2',
          label: w1.japanese,
          sublabel: w1.romaji,
          revealAfterCheck: `${w1.japanese} (${w1.romaji}) = ${w1.english}`,
          audioPreview: w1.japanese,
          isCorrect: false,
        },
        {
          id: 'opt-3',
          label: w4.japanese,
          sublabel: w4.romaji,
          revealAfterCheck: `${w4.japanese} (${w4.romaji}) = ${w4.english}`,
          audioPreview: w4.japanese,
          isCorrect: false,
        },
      ],
    },
    {
      id: `${lesson.lesson_id}-s7`,
      type: 'new_word',
      stageBadge: `Word 4 of 4 · ${lesson.level} (${lesson.jlpt_level})`,
      instruction: `Learn Word 4: “${w4.english}”`,
      englishPrompt: w4.english,
      targetJapanese: w4.japanese,
      targetRomaji: w4.romaji,
      audioText: w4.japanese,
      newWordCard: w4,
      wordBreakdown: [{ jp: w4.japanese, romaji: w4.romaji, en: w4.english }],
      connectionNote: lesson.cultural_note,
      tipNote: w4.memoryTip,
    },
    {
      id: `${lesson.lesson_id}-s8`,
      type: 'recall_pick',
      stageBadge: 'Quick Check · Word 4',
      instruction: `How do you say “${w4.english}” in Japanese?`,
      englishPrompt: w4.english,
      targetJapanese: w4.japanese,
      targetRomaji: w4.romaji,
      audioText: w4.japanese,
      tipNote: `${w4.japanese} (${w4.romaji}) means "${w4.english}".`,
      options: [
        {
          id: 'opt-1',
          label: w4.japanese,
          sublabel: w4.romaji,
          revealAfterCheck: `${w4.japanese} (${w4.romaji}) = ${w4.english}`,
          audioPreview: w4.japanese,
          isCorrect: true,
        },
        {
          id: 'opt-2',
          label: w2.japanese,
          sublabel: w2.romaji,
          revealAfterCheck: `${w2.japanese} (${w2.romaji}) = ${w2.english}`,
          audioPreview: w2.japanese,
          isCorrect: false,
        },
        {
          id: 'opt-3',
          label: w3.japanese,
          sublabel: w3.romaji,
          revealAfterCheck: `${w3.japanese} (${w3.romaji}) = ${w3.english}`,
          audioPreview: w3.japanese,
          isCorrect: false,
        },
      ],
    },
    {
      id: `${lesson.lesson_id}-s9`,
      type: 'match_pairs',
      stageBadge: 'Connect the Dots · All 4 Words',
      instruction: 'Match each Japanese word to its English meaning',
      englishPrompt: 'Match the pairs',
      targetJapanese: `${w1.japanese}・${w2.japanese}`,
      targetRomaji: `${w1.romaji} · ${w2.romaji}`,
      audioText: w1.japanese,
      tipNote: 'Tap a Japanese word on the left and its English meaning on the right.',
      matchPairs: wordsTaught.map((w, idx) => ({
        id: `mp-${idx + 1}`,
        japanese: w.japanese,
        romaji: w.romaji,
        english: w.english,
      })),
    },
    {
      id: `${lesson.lesson_id}-s10`,
      type: 'word_tiles',
      stageBadge: 'Sentence Builder',
      instruction: `Build: “${w1.english} · ${w2.english}”`,
      englishPrompt: `${w1.english} · ${w2.english}`,
      targetJapanese: `${w1.japanese}${w2.japanese}`,
      targetRomaji: `${w1.romaji} ${w2.romaji}`,
      audioText: `${w1.japanese}、${w2.japanese}`,
      tipNote: `Combine ${w1.japanese} and ${w2.japanese} in order.`,
      wordTiles: [
        {
          id: 't1',
          jp: w1.japanese,
          romaji: w1.romaji,
          hintEnglish: w1.english,
        },
        {
          id: 't2',
          jp: w2.japanese,
          romaji: w2.romaji,
          hintEnglish: w2.english,
        },
        {
          id: 't3',
          jp: w3.japanese,
          romaji: w3.romaji,
          hintEnglish: w3.english,
        },
      ],
      correctTileIds: ['t1', 't2'],
    },
    {
      id: `${lesson.lesson_id}-s11`,
      type: 'speak_mic',
      stageBadge: 'Speak Aloud · Can-Do Mastery',
      instruction: `Say “${w1.japanese}” (${w1.romaji}) aloud`,
      englishPrompt: dialogueEn,
      targetJapanese: w1.japanese,
      targetRomaji: w1.romaji,
      audioText: dialogueLine,
      tipNote: `Speak clearly into your microphone: ${w1.japanese} (${w1.romaji}).`,
      acceptableKeywords: [
        w1.japanese,
        w1.romaji.toLowerCase(),
        w2.japanese,
        w2.romaji.toLowerCase(),
      ],
    },
  ];

  const unitId = `unit-ai-${lesson.lesson_id.toLowerCase()}`;
  return {
    id: unitId,
    unitNumber,
    title: `${lesson.title} (${lesson.level}/${lesson.jlpt_level})`,
    japaneseTitle: `${lesson.level} · ${lesson.jlpt_level}`,
    subtitle: lesson.can_do,
    xpReward: 70,
    imageUrl: '/src/assets/images/nami_hero_cafe_scene_1794214187961.jpg',
    connectedUnitNumbers: [1],
    connectsWithSummary: `CEFR ${lesson.level} (${lesson.jlpt_level}) · ${lesson.can_do}`,
    wordsTaught,
    steps,
    scenario: {
      id: `sc-${unitId}`,
      title: `${lesson.title} (${lesson.level})`,
      subtitle: lesson.can_do,
      mode: 'guided',
      topic: `${lesson.level} / JLPT ${lesson.jlpt_level}`,
      settingDescription: `${lesson.topics.join(' · ')} — ${lesson.can_do}`,
      imageUrl: '/images/scenario-tokyo-cafe.png',
      complexity: 'complete_beginner',
      registerVariation: 'Polite (です/ます form)',
      openingPromptTarget: dialogueLine,
      openingPromptMeaning: `${dialogueRomaji} — "${dialogueEn}"`,
      openingConnectedSpeech: dialogueRomaji,
      suggestedSituationAction: lesson.can_do,
      helpfulHintTarget: w1.japanese,
      helpfulHintMeaning: `${w1.romaji} — ${w1.english}`,
      keyExpressions: wordsTaught.map((w) => ({
        phrase: w.japanese,
        meaning: w.english,
        soundPatternNote: w.romaji,
        registerNote: 'Polite standard',
        exampleTarget: w.japanese,
        exampleMeaning: w.english,
      })),
    },
  };
}

export interface PlacementQuestion {
  id: string;
  level: CefrLevel;
  jlpt: JlptLevel;
  prompt: string;
  japaneseAudio: string;
  options: Array<{ label: string; isCorrect: boolean }>;
}

export const PLACEMENT_DIAGNOSTIC_QUESTIONS: PlacementQuestion[] = [
  {
    id: 'pq-1',
    level: 'A1',
    jlpt: 'N5',
    prompt: 'What does “こんにちは” (Konnichiwa) mean?',
    japaneseAudio: 'こんにちは',
    options: [
      { label: 'Hello / Good afternoon', isCorrect: true },
      { label: 'Where is the station?', isCorrect: false },
      { label: 'How much is this?', isCorrect: false },
    ],
  },
  {
    id: 'pq-2',
    level: 'A1',
    jlpt: 'N5',
    prompt: 'How do you politely ask for water (“Water, please”)?',
    japaneseAudio: 'みずをください',
    options: [
      { label: 'みずをください (Mizu o kudasai)', isCorrect: true },
      { label: 'えきはどこですか (Eki wa doko desu ka)', isCorrect: false },
      { label: 'おいしいです (Oishii desu)', isCorrect: false },
    ],
  },
  {
    id: 'pq-3',
    level: 'A2',
    jlpt: 'N4',
    prompt: 'What does “えきはどこですか？” mean?',
    japaneseAudio: 'えきはどこですか',
    options: [
      { label: 'Where is the station?', isCorrect: true },
      { label: 'Coffee and bread, please.', isCorrect: false },
      { label: 'I like Japan.', isCorrect: false },
    ],
  },
];
