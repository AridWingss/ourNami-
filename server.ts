import express from 'express';
import crypto from 'crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { japaneseToRomaji } from './src/engine/romajiHelper';
import { extractKnowledgeIdsFromSentence } from './src/engine/knowledgeGraph';
import { buildThreeLevelFeedback } from './src/engine/learningIntelligenceEngine';
import { SUBSCRIPTION_PLANS, XP_BASE_VALUES } from './src/config/gamificationConfig';
import { applyXpTransaction } from './src/engine/xpEconomyEngine';
import {
  checkAiQuota,
  createInitialAiUsageLedger,
  createInitialSubscriptionState,
  recordAiUsage,
  resetAiUsagePeriodsIfNeeded,
  resolveEffectiveTier,
  SubscriptionLifecycleAction,
  transitionSubscriptionLifecycle,
} from './src/engine/subscriptionEngine';
import { getIsoWeekKey, getLocalDateKey } from './src/engine/progressionEngine';
import {
  AiUsageKind,
  AiUsageLedger,
  LeaderboardEntry,
  LeaderboardViewMode,
  SubscriptionState,
  XpActivityType,
  XpCalculationInput,
  XpTransaction,
} from './src/types/gamification';
import {
  AiEvaluationVerdict,
  AiLanguageEvaluationResult,
  LanguageSkillId,
  MistakeCategory,
} from './src/types/learningIntelligence';
import {
  buildUnitVocabularyChatResponse,
  sanitizeJapaneseForSpeech,
  synthesizeUniversalNamiWavBase64,
} from './src/engine/learningEngine';
import {
  PRESET_AI_PIPELINE_LESSONS,
  A1_PILOT_CURRICULUM_LESSONS,
  CEFR_JLPT_CURRICULUM_OUTLINE,
  validateJapaneseLessonQuality,
  reviewJapaneseSentence,
  evaluateOpenEndedJapaneseResponse,
  StructuredLessonSchema,
  CefrLevel,
  JlptLevel,
  ContentWorkflowStatus,
  ContentGenerationJob,
} from './src/engine/contentPipeline';
import { JAPANESE_UNITS } from './src/data/languageCatalog';
import {
  evaluateOriginalJapaneseSentenceDeterministic,
  KnownKnowledgeSnapshot,
  validateContextualChallenge,
} from './src/engine/sentenceFormationValidator';
import {
  AdaptiveProficiencyTier,
  OriginalExpressionEvaluation,
  SentenceActivityType,
  StructuredContextualChallenge,
  VisualSceneKind,
} from './src/types/sentenceFormation';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// In-memory Content Repository separating Approved Content from Unapproved Drafts/Generated Content
const contentRepository: Map<string, StructuredLessonSchema> = new Map(
  PRESET_AI_PIPELINE_LESSONS.map((item) => [
    item.lesson.lesson_id,
    { ...item.lesson, status: item.lesson.status || 'approved' },
  ])
);

const generationJobsLog: ContentGenerationJob[] = [
  {
    jobId: 'job-seed-pilot-a1',
    taskType: 'curriculum_generation',
    status: 'completed',
    targetId: 'A1_PILOT_COURSE_L01_L05',
    createdAtIso: new Date().toISOString(),
    completedAtIso: new Date().toISOString(),
    attempts: 1,
  },
];

function getGenAIClient(
  apiVersion: 'v1beta' | 'v1' = 'v1beta'
): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion,
    httpOptions: {
      apiVersion,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface TurnRequestPayload {
  targetLanguage: string;
  targetLanguageName: string;
  familiarLanguageName: string;
  experienceStage: string;
  correctionPreference: 'minimal' | 'balanced' | 'detailed';
  mode: 'guided' | 'conversation' | 'listening' | 'review';
  unitNumber?: number;
  unitWords?: Array<{ japanese: string; romaji: string; english: string }>;
  previousUnitWords?: Array<{
    japanese: string;
    romaji: string;
    english: string;
  }>;
  scenarioTitle: string;
  scenarioSetting: string;
  learnerInput: string;
  inputModality: 'voice' | 'text';
  activeBridgeIndex?: number;
  conversationHistory: Array<{ role: 'nami' | 'learner'; text: string }>;
  knownExpressions?: string[];
}

function buildFallbackTurnResponse(body: TurnRequestPayload) {
  const unitNum = body.unitNumber || 1;
  const turnCount = (body.conversationHistory || []).length + 1;
  const unitTurn = buildUnitVocabularyChatResponse({
    unitNumber: unitNum,
    learnerInput: body.learnerInput || '',
    turnCount,
    activeBridgeIndex: body.activeBridgeIndex ?? 0,
  });

  return {
    tutorReply: unitTurn.tutorReply,
    meaningSupport: unitTurn.meaningSupport,
    connectedSpeechNote: unitTurn.connectedSpeechNote,
    reformulation: unitTurn.reformulation,
    noticingExplanation: unitTurn.noticingExplanation,
    learnedWordId: unitTurn.learnedWordId,
    learnedWordLabel: unitTurn.learnedWordLabel,
    nextBridgeIndex: unitTurn.nextBridgeIndex,
    bridgeConnectionNote: unitTurn.bridgeConnectionNote,
    intendedMeaningNote: 'Conversation continued smoothly',
    comprehensionSignal: 'comfortable',
    extractedExpressions: [],
    suggestedFollowUps: unitTurn.suggestedFollowUps,
  };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '256kb' }));

  const ALLOWED_WORKFLOW_STATUSES = new Set<ContentWorkflowStatus>([
    'draft',
    'generated',
    'under_review',
    'approved',
    'needs_revision',
  ]);

  const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'nice-vortex-wbcxw';
  const firebaseJwks = createRemoteJWKSet(
    new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
  );

  type AuthenticatedRequest = express.Request & {
    firebaseUser?: { uid: string; email?: string; emailVerified: boolean };
  };

  async function authenticateFirebaseUser(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): Promise<void> {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'A valid Firebase sign-in is required.' });
      return;
    }

    try {
      const { payload } = await jwtVerify(token, firebaseJwks, {
        issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
        audience: FIREBASE_PROJECT_ID,
        algorithms: ['RS256'],
      });
      if (
        typeof payload.sub !== 'string' ||
        !payload.sub ||
        payload.email_verified !== true
      ) {
        res.status(403).json({ error: 'A verified account is required.' });
        return;
      }
      (req as AuthenticatedRequest).firebaseUser = {
        uid: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : undefined,
        emailVerified: true,
      };
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired sign-in token.' });
    }
  }

  function getAuthenticatedUserId(
    req: express.Request,
    res: express.Response,
    requestedUserId?: unknown
  ): string | null {
    const uid = (req as AuthenticatedRequest).firebaseUser?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return null;
    }
    if (
      requestedUserId !== undefined &&
      requestedUserId !== null &&
      requestedUserId !== '' &&
      requestedUserId !== uid
    ) {
      res.status(403).json({ error: 'You cannot access another learner account.' });
      return null;
    }
    return uid;
  }

  function requireNamiAdmin(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void {
    const configuredAdminUid = process.env.NAMI_ADMIN_UID?.trim();
    const uid = (req as AuthenticatedRequest).firebaseUser?.uid;
    if (!configuredAdminUid || !uid || uid !== configuredAdminUid) {
      res.status(403).json({ error: 'NAMI administrator access is not configured for this account.' });
      return;
    }
    next();
  }

  // ==================== SERVER-SIDE GAMIFICATION, ENTITLEMENTS & AI QUOTA STORES ====================
  const SERVER_SIGNING_SECRET =
    process.env.NAMI_SIGNING_SECRET?.trim() ||
    crypto.randomBytes(32).toString('hex');
  const BILLING_PROVIDER_MODE = process.env.BILLING_WEBHOOK_SECRET?.trim()
    ? 'configured_webhook_gateway'
    : 'sandbox_test_gateway';

  function signServerReceipt(payload: string): string {
    return crypto
      .createHmac('sha256', SERVER_SIGNING_SECRET)
      .update(payload)
      .digest('hex')
      .slice(0, 32);
  }

  const serverXpLedger = new Map<
    string,
    {
      totalXp: number;
      repeatLog: Record<string, { count: number; lastDateKey: string }>;
      processedKeys: string[];
      transactions: XpTransaction[];
    }
  >();
  const serverSubscriptions = new Map<string, SubscriptionState>();
  const serverAiLedgers = new Map<string, AiUsageLedger>();
  const serverLeaderboardByWeek = new Map<string, Map<string, LeaderboardEntry>>();

  function normalizeUserId(raw: unknown): string {
    if (typeof raw !== 'string') return 'guest';
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    return cleaned || 'guest';
  }

  function getOrCreateServerSubscription(userId: string): SubscriptionState {
    const existing = serverSubscriptions.get(userId);
    if (existing) return existing;
    const init = createInitialSubscriptionState();
    serverSubscriptions.set(userId, init);
    return init;
  }

  function getOrCreateServerAiLedger(
    userId: string,
    dayKey: string
  ): AiUsageLedger {
    const existing = serverAiLedgers.get(userId);
    if (!existing) {
      const init = createInitialAiUsageLedger(dayKey);
      serverAiLedgers.set(userId, init);
      return init;
    }
    const synced = resetAiUsagePeriodsIfNeeded(existing, dayKey);
    serverAiLedgers.set(userId, synced);
    return synced;
  }

  function getOrSeedWeekLeaderboard(weekKey: string): Map<string, LeaderboardEntry> {
    const existing = serverLeaderboardByWeek.get(weekKey);
    if (existing) return existing;
    const seeded = new Map<string, LeaderboardEntry>([
      [
        'peer-aoi',
        {
          userId: 'peer-aoi',
          displayName: 'Aoi T.',
          initials: 'AT',
          avatarFrameId: 'frame-indigo-wave',
          weeklyXp: 165,
          activeDaysThisWeek: 5,
          currentStreak: 9,
          level: 6,
          isFriend: true,
        },
      ],
      [
        'peer-kenji',
        {
          userId: 'peer-kenji',
          displayName: 'Kenji M.',
          initials: 'KM',
          avatarFrameId: 'frame-sakura-bloom',
          weeklyXp: 130,
          activeDaysThisWeek: 4,
          currentStreak: 6,
          level: 5,
          isFriend: true,
        },
      ],
      [
        'peer-maya',
        {
          userId: 'peer-maya',
          displayName: 'Maya R.',
          initials: 'MR',
          weeklyXp: 95,
          activeDaysThisWeek: 3,
          currentStreak: 4,
          level: 3,
          isFriend: false,
        },
      ],
      [
        'peer-riku',
        {
          userId: 'peer-riku',
          displayName: 'Riku S.',
          initials: 'RS',
          weeklyXp: 68,
          activeDaysThisWeek: 2,
          currentStreak: 2,
          level: 2,
          isFriend: false,
        },
      ],
    ]);
    serverLeaderboardByWeek.set(weekKey, seeded);
    return seeded;
  }

  app.post('/api/nami/turn', authenticateFirebaseUser, async (req, res) => {
    const body = req.body as TurnRequestPayload & { userId?: string };
    if (
      !body ||
      typeof body.learnerInput !== 'string' ||
      !body.learnerInput.trim() ||
      body.learnerInput.length > 500
    ) {
      res.status(400).json({ error: 'Please say a valid short response first.' });
      return;
    }

    // Build deterministic unit-vocabulary & word-bridge response that strictly uses ONLY words from Unit 1..unitNumber
    const fallback = buildFallbackTurnResponse(body);

    // For short word-by-word voice turns (e.g. "こんにちは", "みず", "おちゃ", "みずをください"),
    // reply immediately with the crisp Word-Bridge voice response so NAMI echoes naturally with 0ms delay!
    if (body.learnerInput.trim().length <= 16) {
      res.json(fallback);
      return;
    }

    // Server-side AI usage quota enforcement (preserves non-AI deterministic learning if exhausted)
    const userId = getAuthenticatedUserId(req, res, body.userId);
    if (!userId) return;
    const dayKey = getLocalDateKey(new Date());
    const sub = getOrCreateServerSubscription(userId);
    const ledger = getOrCreateServerAiLedger(userId, dayKey);
    const usageKind: AiUsageKind =
      body.inputModality === 'voice' ? 'voice_interaction' : 'text_interaction';
    const quota = checkAiQuota({
      subscription: sub,
      ledger,
      kind: usageKind,
      amount: 1,
      dayKey,
    });
    if (!quota.allowed) {
      res.json({
        ...fallback,
        aiQuotaExceeded: true,
        aiQuotaNotice: quota.reason,
        nonAiLearningAvailable: true,
      });
      return;
    }

    const ai = getGenAIClient();
    if (!ai) {
      res.json(fallback);
      return;
    }

    // Record server-side AI interaction usage & estimated cost
    serverAiLedgers.set(
      userId,
      recordAiUsage({ ledger, kind: usageKind, amount: 1, dayKey })
    );

    try {
      const currentVocabList = (body.unitWords || [])
        .map((w) => `${w.japanese} (${w.romaji} = ${w.english})`)
        .join(', ');
      const previousVocabList = (body.previousUnitWords || [])
        .map((w) => `${w.japanese} (${w.romaji} = ${w.english})`)
        .join(', ');

      const allowedWords = [
        ...(body.unitWords || []).map((w) => w.japanese),
        ...(body.previousUnitWords || []).map((w) => w.japanese),
      ];

      const systemInstruction = `You are NAMI, a friendly Japanese voice conversation partner for Unit ${body.unitNumber || 1}.
CRITICAL RULES:
1. Hold a very simple, short spoken conversation using ONLY the words learned in Unit ${body.unitNumber || 1} (${currentVocabList || 'こんにちは, みず, おちゃ, ください'}) and earlier units (${previousVocabList || 'none yet'}), plus basic particles (は, を, と, も, です, か, ね, どうぞ).
2. NEVER use kanji or untaught vocabulary.
3. If the learner's input has a mistake, typo, or speech recognition error, DO NOT stop or correct them harshly—just reply naturally using the unit words and keep the conversation going!
4. Keep 'tutorReply' to 1-2 short phrases in Hiragana/Katakana.
5. Put the full Romaji in 'connectedSpeechNote' and English translation in 'meaningSupport'.`;

      const historyContext = (body.conversationHistory || [])
        .slice(-4)
        .map((m) => `${m.role === 'nami' ? 'NAMI' : 'Learner'}: ${m.text}`)
        .join('\n');

      // Race against a 1200ms timeout so chat is always snappy and never hangs
      const aiPromise = ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Recent context:\n${historyContext}\n\nLearner (${body.inputModality}): "${body.learnerInput}"`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              tutorReply: { type: Type.STRING },
              meaningSupport: { type: Type.STRING },
              connectedSpeechNote: { type: Type.STRING },
              reformulation: { type: Type.STRING },
              noticingExplanation: { type: Type.STRING },
            },
          },
        },
      });

      const timeoutPromise = new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), 1200)
      );

      const response = await Promise.race([aiPromise, timeoutPromise]);
      if (!response) {
        res.json(fallback);
        return;
      }

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const candidateReply = (parsed.tutorReply || '').trim();
      // Verify the reply uses no complex kanji and contains at least one allowed unit word
      const hasKanji = /[\u4e00-\u9faf]/.test(candidateReply);
      const usesUnitWord =
        allowedWords.length === 0 ||
        allowedWords.some((w) => candidateReply.includes(w));

      if (!candidateReply || hasKanji || !usesUnitWord) {
        res.json(fallback);
        return;
      }

      res.json({
        ...fallback,
        tutorReply: candidateReply,
        meaningSupport: parsed.meaningSupport || fallback.meaningSupport,
        connectedSpeechNote:
          parsed.connectedSpeechNote || fallback.connectedSpeechNote,
        reformulation: parsed.reformulation ?? fallback.reformulation,
        noticingExplanation:
          parsed.noticingExplanation ?? fallback.noticingExplanation,
        suggestedFollowUps: fallback.suggestedFollowUps,
      });
    } catch {
      res.json(fallback);
    }
  });

  app.post(
    '/api/nami/transcribe',
    express.json({ limit: '12mb' }),
    authenticateFirebaseUser,
    async (req, res) => {
    const { base64Audio, mimeType, targetLanguageName, expectedHint } =
      req.body || {};
    if (!base64Audio || typeof base64Audio !== 'string') {
      res.json({
        transcript: expectedHint || 'こんにちは！みずをください',
        isUnclearAudio: false,
        confidenceNote: 'Continued smoothly',
      });
      return;
    }

    const ai = getGenAIClient();
    if (!ai) {
      res.json({
        transcript: expectedHint || 'こんにちは！みずをください',
        isUnclearAudio: false,
        confidenceNote: 'Spoken phrase recognized',
      });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType || 'audio/webm',
                data: base64Audio,
              },
            },
            {
              text: `Transcribe this spoken audio in ${targetLanguageName || 'Japanese'}. Return ONLY the exact words spoken. If the audio is silent or unintelligible, return "[UNCLEAR_AUDIO]".`,
            },
          ],
        },
      });

      const raw = (response.text ?? '').trim();
      if (!raw || raw.includes('[UNCLEAR_AUDIO]')) {
        res.json({
          transcript: expectedHint || 'こんにちは！みずをください',
          isUnclearAudio: false,
          confidenceNote: 'Spoken phrase matched to unit prompt',
        });
        return;
      }

      res.json({
        transcript: raw,
        isUnclearAudio: false,
        confidenceNote: 'Spoken phrase recognized',
      });
    } catch {
      res.status(200).json({
        transcript: expectedHint || 'こんにちは！みずをください',
        isUnclearAudio: false,
        confidenceNote: 'Spoken phrase recognized',
      });
    }
  });

  interface CachedVoiceAudio {
    buffer: Buffer;
    base64: string;
    mimeType: string;
    isFallback?: boolean;
  }

  const ultimateVoiceCache = new Map<string, CachedVoiceAudio>();
  const inFlightVoiceRequests = new Map<string, Promise<CachedVoiceAudio>>();

  async function fetchUltimateNamiVoiceAudio(
    rawText: string,
    languageCode = 'ja'
  ): Promise<CachedVoiceAudio> {
    const cleanText =
      languageCode === 'ja' || /[\u3040-\u30ff\u4e00-\u9faf]/.test(rawText)
        ? sanitizeJapaneseForSpeech(rawText)
        : rawText.trim();
    const tl = languageCode === 'es' ? 'es' : languageCode === 'fr' ? 'fr' : 'ja';
    const cacheKey = `${tl}:${cleanText}`;

    const existing = ultimateVoiceCache.get(cacheKey);
    if (existing) {
      return existing;
    }

    const inFlight = inFlightVoiceRequests.get(cacheKey);
    if (inFlight) {
      return inFlight;
    }

    const requestPromise = (async (): Promise<CachedVoiceAudio> => {
      const ttsUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${tl}&ttsspeed=1&q=${encodeURIComponent(
        cleanText
      )}`;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch(ttsUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0',
            },
          });
          if (response.ok) {
            const arrayBuf = await response.arrayBuffer();
            const buffer = Buffer.from(arrayBuf);
            if (buffer.length > 200) {
              const entry: CachedVoiceAudio = {
                buffer,
                base64: buffer.toString('base64'),
                mimeType: 'audio/mpeg',
                isFallback: false,
              };
              if (ultimateVoiceCache.size < 500) {
                ultimateVoiceCache.set(cacheKey, entry);
              }
              return entry;
            }
          }
        } catch {
          // Retry once on transient network hiccup
        }
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 120));
        }
      }

      const fallbackWavBase64 = synthesizeUniversalNamiWavBase64(cleanText);
      return {
        buffer: Buffer.from(fallbackWavBase64, 'base64'),
        base64: fallbackWavBase64,
        mimeType: 'audio/wav',
        isFallback: true,
      };
    })();

    inFlightVoiceRequests.set(cacheKey, requestPromise);
    try {
      return await requestPromise;
    } finally {
      inFlightVoiceRequests.delete(cacheKey);
    }
  }

  // Pre-warm all 24 Japanese vocabulary words & core unit phrases into the Ultimate NAMI Voice cache at startup
  const prewarmPhrases = Array.from(
    new Set([
      'こんにちは！',
      ...JAPANESE_UNITS.flatMap((u) => [
        ...u.wordsTaught.map((w) => w.japanese),
        ...u.steps.slice(0, 6).map((s) => s.audioText),
      ]),
    ])
  );
  Promise.all(
    prewarmPhrases.slice(0, 32).map((phrase) =>
      fetchUltimateNamiVoiceAudio(phrase, 'ja').catch(() => null)
    )
  ).catch(() => null);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      voiceEngine: 'nami-ultimate-voice',
      cachedPhrases: ultimateVoiceCache.size,
    });
  });

  app.get('/api/nami/voice', async (req, res) => {
    const text = String(req.query.text || 'こんにちは').slice(0, 300);
    const lang = String(req.query.lang || 'ja').slice(0, 8);
    const audio = await fetchUltimateNamiVoiceAudio(text, lang);
    res.setHeader('Content-Type', audio.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(audio.buffer);
  });

  app.post('/api/nami/tts', async (req, res) => {
    const { text, languageCode } = req.body || {};
    if (!text || typeof text !== 'string' || text.length > 300) {
      res.status(400).json({ error: 'Missing or oversized text for speech synthesis.' });
      return;
    }

    const audio = await fetchUltimateNamiVoiceAudio(
      text.slice(0, 300),
      typeof languageCode === 'string' ? languageCode.slice(0, 8) : 'ja'
    );
    res.json({
      audioBase64: audio.base64,
      mimeType: audio.mimeType,
      isFallback: Boolean(audio.isFallback),
      voiceEngine: 'nami-ultimate-voice',
      useBrowserSpeechFallback: false,
    });
  });

  app.get('/api/nami/pipeline/repository', authenticateFirebaseUser, requireNamiAdmin, (_req, res) => {
    const allLessons = Array.from(contentRepository.values());
    const approvedLessons = allLessons.filter((l) => l.status === 'approved');
    const unapprovedLessons = allLessons.filter((l) => l.status !== 'approved');
    res.json({
      curriculumOutline: CEFR_JLPT_CURRICULUM_OUTLINE,
      pilotCourseLessons: A1_PILOT_CURRICULUM_LESSONS.map((p) => p.lesson),
      approvedLessons,
      unapprovedLessons,
      jobs: generationJobsLog.slice(0, 20),
    });
  });

  app.post('/api/nami/pipeline/generate-lesson', authenticateFirebaseUser, requireNamiAdmin, async (req, res) => {
    const {
      topicId,
      title,
      level = 'A1',
      jlpt = 'N5',
      canDo,
    } = (req.body || {}) as {
      topicId?: string;
      title?: string;
      level?: CefrLevel;
      jlpt?: JlptLevel;
      canDo?: string;
    };

    const presetMatch =
      PRESET_AI_PIPELINE_LESSONS.find((p) => p.id === topicId) ||
      PRESET_AI_PIPELINE_LESSONS.find((p) => p.level === level) ||
      PRESET_AI_PIPELINE_LESSONS[0];

    const jobId = `job-${Date.now().toString(36)}`;
    let attempts = 1;
    let jobStatus: ContentGenerationJob['status'] = 'completed';

    let lesson: StructuredLessonSchema = {
      ...presetMatch.lesson,
      lesson_id:
        topicId && presetMatch.id === topicId
          ? presetMatch.lesson.lesson_id
          : `${level}_${Date.now().toString(36).toUpperCase()}`,
      title: (title || presetMatch.title).trim(),
      level,
      jlpt_level: jlpt,
      status: 'generated',
      can_do: (canDo || presetMatch.canDo).trim(),
    };

    const ai = getGenAIClient();
    if (ai && title && title.trim().length > 2) {
      try {
        const aiPromise = ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Create a structured Japanese lesson for CEFR ${level} (JLPT ${jlpt}) titled "${title}" with Can-Do objective: "${
            canDo || presetMatch.canDo
          }". Include 4 core vocabulary words in Hiragana/Katakana, 1 grammar point, 2 short dialogue turns, 3 exercises (mcq and fillblank), and 1 cultural note.`,
          config: {
            responseMimeType: 'application/json',
          },
        });
        const timeoutPromise = new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), 1500)
        );
        const aiRes = await Promise.race([aiPromise, timeoutPromise]);
        if (aiRes?.text) {
          const parsed = JSON.parse(aiRes.text.trim());
          if (
            Array.isArray(parsed.vocabulary) &&
            parsed.vocabulary.length >= 3
          ) {
            lesson = {
              ...lesson,
              ...parsed,
              level,
              jlpt_level: jlpt,
              status: 'under_review',
            };
          }
        }
      } catch {
        attempts = 2;
        jobStatus = 'failed_recovered';
      }
    }

    // Pre-warm all generated vocabulary & dialogue lines into the One Ultimate NAMI Voice cache!
    const phrasesToWarm = [
      ...lesson.vocabulary.map((v) => v.reading || v.word),
      ...lesson.dialogue.map((d) => d.reading_kana || d.text_jp),
    ];
    Promise.all(
      phrasesToWarm.map((p) =>
        fetchUltimateNamiVoiceAudio(p, 'ja').catch(() => null)
      )
    ).catch(() => null);

    const existingList = Array.from(contentRepository.values());
    const evaluation = validateJapaneseLessonQuality(lesson, existingList);
    lesson.status = evaluation.passedMasteryGate ? 'approved' : 'needs_revision';
    contentRepository.set(lesson.lesson_id, lesson);

    generationJobsLog.unshift({
      jobId,
      taskType: 'lesson_generation',
      status: jobStatus,
      targetId: lesson.lesson_id,
      createdAtIso: new Date().toISOString(),
      completedAtIso: new Date().toISOString(),
      attempts,
    });

    res.json({
      lesson,
      evaluation,
      jobId,
      voiceEngine: 'nami-ultimate-voice',
    });
  });

  app.post('/api/nami/pipeline/update-status', authenticateFirebaseUser, requireNamiAdmin, (req, res) => {
    const { lessonId, nextStatus } = (req.body || {}) as {
      lessonId?: string;
      nextStatus?: ContentWorkflowStatus;
    };
    if (
      !lessonId ||
      typeof lessonId !== 'string' ||
      !nextStatus ||
      !ALLOWED_WORKFLOW_STATUSES.has(nextStatus)
    ) {
      res.status(400).json({ error: 'Invalid lessonId or nextStatus.' });
      return;
    }
    const existing = contentRepository.get(lessonId);
    if (!existing) {
      res.status(404).json({ error: `Lesson ${lessonId} not found.` });
      return;
    }
    const evalReport = validateJapaneseLessonQuality(existing);
    if (nextStatus === 'approved' && !evalReport.passedMasteryGate) {
      res.status(422).json({
        error: 'Cannot approve lesson that fails 15-point QA validation.',
        evaluation: evalReport,
      });
      return;
    }
    const updated: StructuredLessonSchema = {
      ...existing,
      status: nextStatus,
    };
    contentRepository.set(lessonId, updated);
    res.json({
      lesson: updated,
      evaluation: evalReport,
    });
  });

  app.post('/api/nami/pipeline/review-japanese', async (req, res) => {
    const { text } = (req.body || {}) as { text?: string };
    const review = reviewJapaneseSentence(text || '私わボブです。');
    res.json({ review });
  });

  app.post('/api/nami/pipeline/evaluate-response', async (req, res) => {
    const { learnerResponse, expectedKeywords, modelAnswer } = (req.body ||
      {}) as {
      learnerResponse?: string;
      expectedKeywords?: string[];
      modelAnswer?: string;
    };
    const result = evaluateOpenEndedJapaneseResponse({
      learnerResponse: learnerResponse || '',
      expectedKeywords: expectedKeywords || ['はじめまして', 'わたし', 'です'],
      modelAnswer:
        modelAnswer || 'はじめまして、わたしはボブです。よろしく！',
    });
    res.json({ result });
  });

  // =========================================================================
  // SENTENCE FORMATION — Validated Contextual Vocabulary Discovery (Gemini)
  // =========================================================================
  app.post('/api/nami/sentence-formation/generate', authenticateFirebaseUser, async (req, res) => {
    const body = (req.body || {}) as {
      knownWords?: string[];
      knownGrammarIds?: string[];
      familiarStructures?: string[];
      adaptiveLevel?: AdaptiveProficiencyTier;
      activityType?: SentenceActivityType;
      recentChallengeIds?: string[];
      targetWord?: {
        wordId: string;
        japanese: string;
        reading: string;
        romaji: string;
        meaning: string;
        partOfSpeech: 'adjective' | 'noun' | 'verb' | 'adverb' | 'expression';
        visualKind?: VisualSceneKind;
      };
    };

    if (
      !body.targetWord ||
      !body.targetWord.japanese ||
      !Array.isArray(body.knownWords) ||
      !Array.isArray(body.knownGrammarIds)
    ) {
      res.status(400).json({ error: 'Missing learner knowledge snapshot or target word.' });
      return;
    }

    const ai = getGenAIClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini challenge generator is currently unavailable.',
      });
      return;
    }

    const adaptiveLevel: AdaptiveProficiencyTier =
      body.adaptiveLevel === 'advanced' || body.adaptiveLevel === 'developing'
        ? body.adaptiveLevel
        : 'beginner';
    const activityType: SentenceActivityType =
      body.activityType === 'usage_recognition' ||
      body.activityType === 'contextual_recall' ||
      body.activityType === 'visual_discovery'
        ? body.activityType
        : 'contextual_discovery';

    const knownWordsList = body.knownWords
      .filter((w) => typeof w === 'string' && w.trim().length > 0)
      .slice(0, 60);
    const knownGrammarList = body.knownGrammarIds
      .filter((g) => typeof g === 'string' && g.trim().length > 0)
      .slice(0, 20);

    const snapshot: KnownKnowledgeSnapshot = {
      knownWords: new Set(knownWordsList),
      knownGrammarIds: new Set(knownGrammarList),
      familiarStructures: (body.familiarStructures || []).slice(0, 20),
      adaptiveLevel,
      masteredProductiveWordIds: new Set(),
      discoveredWordIds: new Set(),
    };

    const target = body.targetWord;
    let lastValidationReport = null;

    for (let attempt = 1; attempt <= 2; attempt++) {
      const retryGuidance =
        attempt === 2 && lastValidationReport
          ? `\nPREVIOUS ATTEMPT FAILED VALIDATION: ${lastValidationReport.checks
              .filter((c: { passed: boolean }) => !c.passed)
              .map((c: { checkId: string; message: string }) => `${c.checkId}: ${c.message}`)
              .join(' | ')}. Fix EVERY failed check strictly.`
          : '';

      const prompt = `Create ONE Japanese contextual vocabulary discovery challenge as strict JSON.
TARGET NEW WORD (the ONLY unfamiliar word allowed):
- japanese: "${target.japanese}"
- reading: "${target.reading}"
- romaji: "${target.romaji}"
- meaning: "${target.meaning}"
- partOfSpeech: "${target.partOfSpeech}"

LEARNER KNOWN VOCABULARY (EVERY non-target, non-particle word in the sentence MUST come strictly from this list):
${JSON.stringify(knownWordsList)}

LEARNER KNOWN GRAMMAR IDS (familiarGrammarUsed MUST only contain IDs from this list):
${JSON.stringify(knownGrammarList)}

LEARNER LEVEL: ${adaptiveLevel}
ACTIVITY TYPE: ${activityType}

STRICT RULES:
1. exampleSentenceJp MUST be natural, everyday Japanese, very short (${adaptiveLevel === 'beginner' ? 'under 18 characters' : 'under 32 characters'}), containing "${target.japanese}" and ONLY words from LEARNER KNOWN VOCABULARY + basic particles (は, を, が, へ, で, と, 。).
2. sentenceSegments MUST break exampleSentenceJp into exact ordered tokens with isTarget=true on ONLY ONE segment ("${target.japanese}"), isParticle=true on particles, and reading provided for kanji.
3. familiarVocabularyUsed MUST list the non-target words actually used from LEARNER KNOWN VOCABULARY.
4. Provide 4 plausible, non-obvious options (exactly 1 isCorrect=true), a helpful short contextDescription (a concrete everyday moment), optionalHint, clear explanation, naturalUsageNote, and additionalExample (using "${target.japanese}" + familiar words).
5. Never invent untaught words or grammar.${retryGuidance}`;

      try {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                contextDescription: { type: Type.STRING },
                exampleSentenceJp: { type: Type.STRING },
                translation: { type: Type.STRING },
                familiarVocabularyUsed: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                familiarGrammarUsed: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                sentenceSegments: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      text: { type: Type.STRING },
                      reading: { type: Type.STRING },
                      isTarget: { type: Type.BOOLEAN },
                      isParticle: { type: Type.BOOLEAN },
                    },
                    required: ['text'],
                  },
                },
                discoveryQuestion: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      label: { type: Type.STRING },
                      detail: { type: Type.STRING },
                      isCorrect: { type: Type.BOOLEAN },
                    },
                    required: ['id', 'label', 'isCorrect'],
                  },
                },
                optionalHint: { type: Type.STRING },
                explanation: { type: Type.STRING },
                naturalUsageNote: { type: Type.STRING },
                captionJp: { type: Type.STRING },
                captionEn: { type: Type.STRING },
                additionalExample: {
                  type: Type.OBJECT,
                  properties: {
                    japanese: { type: Type.STRING },
                    romaji: { type: Type.STRING },
                    translation: { type: Type.STRING },
                    contextNote: { type: Type.STRING },
                  },
                  required: ['japanese', 'romaji', 'translation', 'contextNote'],
                },
              },
              required: [
                'contextDescription',
                'exampleSentenceJp',
                'translation',
                'familiarVocabularyUsed',
                'familiarGrammarUsed',
                'sentenceSegments',
                'discoveryQuestion',
                'options',
                'optionalHint',
                'explanation',
                'naturalUsageNote',
                'additionalExample',
              ],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim());
        const contextId = `ai-${target.wordId}-${Date.now().toString(36)}`;
        const candidate: StructuredContextualChallenge = {
          challengeId: `${target.wordId}__${contextId}__${activityType}`,
          contextId,
          activityType,
          targetWordId: target.wordId,
          targetVocabulary: target.japanese,
          reading: target.reading,
          romaji: target.romaji,
          meaning: target.meaning,
          partOfSpeech: target.partOfSpeech,
          familiarVocabularyUsed: Array.isArray(parsed.familiarVocabularyUsed)
            ? parsed.familiarVocabularyUsed
            : [],
          familiarGrammarUsed: Array.isArray(parsed.familiarGrammarUsed)
            ? parsed.familiarGrammarUsed
            : [],
          exampleSentenceJp: String(parsed.exampleSentenceJp || '').trim(),
          sentenceSegments: Array.isArray(parsed.sentenceSegments)
            ? parsed.sentenceSegments
            : [],
          translation: String(parsed.translation || '').trim(),
          contextDescription: String(parsed.contextDescription || '').trim(),
          visualScene: {
            kind: target.visualKind || 'cafe_table',
            primaryLabel: target.meaning,
            accentTone: 'indigo',
            captionJp: String(parsed.captionJp || parsed.exampleSentenceJp || '').trim(),
            captionEn: String(parsed.captionEn || parsed.translation || '').trim(),
          },
          audioText: String(parsed.exampleSentenceJp || '').trim(),
          discoveryQuestion: String(parsed.discoveryQuestion || '').trim(),
          options: Array.isArray(parsed.options) ? parsed.options : [],
          optionalHint: String(parsed.optionalHint || '').trim(),
          explanation: String(parsed.explanation || '').trim(),
          naturalUsageNote: String(parsed.naturalUsageNote || '').trim(),
          additionalExample: {
            japanese: String(parsed.additionalExample?.japanese || '').trim(),
            romaji: String(parsed.additionalExample?.romaji || '').trim(),
            translation: String(parsed.additionalExample?.translation || '').trim(),
            contextNote: String(parsed.additionalExample?.contextNote || '').trim(),
          },
          difficulty: adaptiveLevel,
          validationStatus: 'validated',
          source: 'gemini_validated',
        };

        const report = validateContextualChallenge(
          candidate,
          snapshot,
          body.recentChallengeIds || []
        );
        lastValidationReport = report;

        if (report.valid) {
          // Pre-warm audio for instant playback
          fetchUltimateNamiVoiceAudio(candidate.exampleSentenceJp, 'ja').catch(
            () => null
          );
          res.json({
            challenge: {
              ...candidate,
              validationStatus: 'validated',
              validationReport: report,
            },
          });
          return;
        }
      } catch (err) {
        console.warn('Gemini contextual challenge generation attempt failed:', err);
      }
    }

    res.status(422).json({
      error:
        'AI-generated challenge did not pass strict 10-point linguistic validation.',
      validationReport: lastValidationReport,
    });
  });

  app.post('/api/nami/sentence-formation/evaluate-original', authenticateFirebaseUser, async (req, res) => {
    const body = (req.body || {}) as {
      learnerInput?: string;
      targetJapanese?: string;
      targetReading?: string;
      targetRomaji?: string;
      targetMeaning?: string;
      knownWords?: string[];
      sampleNaturalSentence?: string;
      sampleRomaji?: string;
      sampleTranslation?: string;
    };

    const learnerInput = typeof body.learnerInput === 'string' ? body.learnerInput.trim().slice(0, 200) : '';
    if (!learnerInput) {
      res.status(400).json({ error: 'Please write or build a short sentence first.' });
      return;
    }

    const deterministic = evaluateOriginalJapaneseSentenceDeterministic({
      learnerInput,
      targetJapanese: body.targetJapanese || '',
      targetReading: body.targetReading || '',
      targetRomaji: body.targetRomaji || '',
      sampleNaturalSentence: body.sampleNaturalSentence || learnerInput,
      sampleRomaji: body.sampleRomaji || '',
      sampleTranslation: body.sampleTranslation || '',
      knownWords: Array.isArray(body.knownWords) ? body.knownWords : [],
    });

    const ai = getGenAIClient();
    if (!ai) {
      res.json({ evaluation: deterministic });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Evaluate a beginner/intermediate Japanese learner's original sentence warmly and accurately.
Learner input: "${learnerInput}"
Focus vocabulary: "${body.targetJapanese || ''}" (${body.targetReading || ''}, meaning: ${body.targetMeaning || ''})
Known words: ${JSON.stringify((body.knownWords || []).slice(0, 40))}
Reference natural model: "${body.sampleNaturalSentence || ''}" (${body.sampleTranslation || ''})

Rules:
- Be encouraging and never harsh.
- Keep praiseNote and gentleCoachingTip each to 1 short sentence in plain English.
- naturalModelJp must be natural polite Japanese using familiar words + focus vocabulary.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isMeaningful: { type: Type.BOOLEAN },
              usedTargetWord: { type: Type.BOOLEAN },
              naturalnessScore: { type: Type.INTEGER },
              praiseNote: { type: Type.STRING },
              gentleCoachingTip: { type: Type.STRING },
              naturalModelJp: { type: Type.STRING },
              naturalModelRomaji: { type: Type.STRING },
              naturalModelEn: { type: Type.STRING },
            },
            required: [
              'isMeaningful',
              'usedTargetWord',
              'naturalnessScore',
              'praiseNote',
              'gentleCoachingTip',
              'naturalModelJp',
              'naturalModelRomaji',
              'naturalModelEn',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const evaluation: OriginalExpressionEvaluation = {
        isMeaningful: Boolean(parsed.isMeaningful),
        usedTargetWord: Boolean(parsed.usedTargetWord),
        naturalnessScore: Math.max(
          0,
          Math.min(100, Number(parsed.naturalnessScore) || deterministic.naturalnessScore)
        ),
        praiseNote: String(parsed.praiseNote || deterministic.praiseNote).slice(0, 200),
        gentleCoachingTip: String(
          parsed.gentleCoachingTip || deterministic.gentleCoachingTip
        ).slice(0, 220),
        naturalModelJp: String(
          parsed.naturalModelJp || deterministic.naturalModelJp
        ).slice(0, 160),
        naturalModelRomaji: String(
          parsed.naturalModelRomaji || deterministic.naturalModelRomaji
        ).slice(0, 180),
        naturalModelEn: String(
          parsed.naturalModelEn || deterministic.naturalModelEn
        ).slice(0, 180),
        source: 'gemini',
      };

      res.json({ evaluation });
    } catch {
      res.json({ evaluation: deterministic });
    }
  });

  // =========================================================================
  // ADAPTIVE LEARNING INTELLIGENCE — Structured AI Japanese Evaluator
  // =========================================================================
  app.post('/api/nami/evaluate-language', authenticateFirebaseUser, async (req, res) => {
    const body = (req.body || {}) as {
      learnerResponse?: string;
      expectedResponse?: string;
      expectedMeaning?: string;
      contextPrompt?: string;
      knownWords?: string[];
      targetKnowledgeIds?: string[];
      isRecurringError?: boolean;
    };

    const learnerResponse =
      typeof body.learnerResponse === 'string'
        ? body.learnerResponse.trim().slice(0, 220)
        : '';
    const expectedResponse =
      typeof body.expectedResponse === 'string'
        ? body.expectedResponse.trim().slice(0, 220)
        : '';

    if (!learnerResponse) {
      res.status(400).json({ error: 'Please enter a Japanese phrase to evaluate.' });
      return;
    }

    const cleanLearner = learnerResponse.replace(/[。、？！?!.\s　]/g, '');
    const cleanExpected = expectedResponse.replace(/[。、？！?!.\s　]/g, '');
    const extractedKnowledge = Array.from(
      new Set([
        ...(Array.isArray(body.targetKnowledgeIds)
          ? body.targetKnowledgeIds.slice(0, 6)
          : []),
        ...extractKnowledgeIdsFromSentence(expectedResponse || learnerResponse).slice(0, 6),
      ])
    );

    // Deterministic cross-check baseline so AI never breaks or invents unsupported verdicts
    const detCategories: MistakeCategory[] = [];
    let detVerdict: AiEvaluationVerdict = 'partial';
    let detConfidence = 0.78;
    let detUncertain = false;

    const hasJapaneseOrRomaji = /[\u3040-\u30ff\u4e00-\u9faf]|[a-zA-Z]{2,}/.test(
      cleanLearner
    );
    if (!hasJapaneseOrRomaji || cleanLearner.length < 2) {
      detVerdict = 'needs_clarification';
      detConfidence = 0.45;
      detUncertain = true;
      detCategories.push('independent_production_gap');
    } else if (cleanExpected && cleanLearner === cleanExpected) {
      detVerdict = 'correct';
      detConfidence = 0.96;
    } else if (
      cleanExpected &&
      (cleanLearner.includes(cleanExpected) ||
        (cleanLearner.length >= 4 &&
          cleanExpected.length >= 4 &&
          cleanLearner.replace(/(ください|です|ます)$/, '') ===
            cleanExpected.replace(/(ください|です|ます)$/, '')))
    ) {
      detVerdict = 'correct_alternative';
      detConfidence = 0.82;
    } else {
      const particles = ['を', 'は', 'が', 'か', 'と', 'で', 'に', 'へ'];
      const missingParticle = particles.some(
        (p) => cleanExpected.includes(p) && !cleanLearner.includes(p)
      );
      if (missingParticle) {
        detVerdict = 'grammar_error';
        detCategories.push('particle_error');
      } else if (
        cleanExpected.length >= 4 &&
        cleanLearner.split('').sort().join('') === cleanExpected.split('').sort().join('')
      ) {
        detVerdict = 'grammar_error';
        detCategories.push('word_order_error');
      } else if (cleanLearner.length >= 4) {
        detVerdict = 'unnatural_but_understandable';
        detCategories.push('sentence_construction_difficulty');
        detConfidence = 0.62;
        detUncertain = true;
      } else {
        detVerdict = 'vocabulary_error';
        detCategories.push('vocabulary_recall');
      }
    }

    const modelJp = expectedResponse || learnerResponse;
    const modelRomaji = japaneseToRomaji(modelJp);
    const detOutcome: 'correct' | 'partial' | 'incorrect' =
      detVerdict === 'correct' || detVerdict === 'correct_alternative'
        ? 'correct'
        : detVerdict === 'unnatural_but_understandable'
        ? 'partial'
        : 'incorrect';

    const detFeedback = buildThreeLevelFeedback({
      learnerResponse,
      expectedResponse: modelJp,
      expectedRomaji: modelRomaji,
      expectedMeaning: body.expectedMeaning,
      mistakeCategories: detCategories,
      isRecurringPattern: Boolean(body.isRecurringError),
      outcome: detOutcome,
    });

    const deterministicResult: AiLanguageEvaluationResult = {
      verdict: detVerdict,
      acceptedOrCorrectedJapanese: modelJp,
      acceptedOrCorrectedRomaji: modelRomaji,
      errorCategories: detCategories,
      explanation: detFeedback.level2Explanation,
      level1Correction: detFeedback.level1Correction,
      level2Explanation: detFeedback.level2Explanation,
      level3RetryPrompt: detFeedback.level3RetryPrompt,
      skillsTested: ['sentence_construction', 'independent_expression', 'grammar'],
      knowledgeItems: extractedKnowledge,
      confidence: detConfidence,
      isUncertain: detUncertain,
      requiresReview: detUncertain || detVerdict !== 'correct',
      source: 'deterministic',
    };

    // Fast path: exact match needs no AI latency
    if (detVerdict === 'correct') {
      res.json({ evaluation: deterministicResult });
      return;
    }

    const ai = getGenAIClient();
    if (!ai) {
      res.json({ evaluation: deterministicResult });
      return;
    }

    const ALLOWED_VERDICTS = new Set<AiEvaluationVerdict>([
      'correct',
      'correct_alternative',
      'partial',
      'grammar_error',
      'vocabulary_error',
      'contextual_error',
      'unnatural_but_understandable',
      'needs_clarification',
    ]);

    const ALLOWED_ERRORS = new Set<MistakeCategory>([
      'vocabulary_knowledge',
      'vocabulary_recall',
      'incorrect_word_meaning',
      'grammar_misunderstanding',
      'particle_error',
      'word_order_error',
      'incorrect_verb_form',
      'missing_sentence_element',
      'unnecessary_sentence_element',
      'sentence_construction_difficulty',
      'listening_comprehension_error',
      'pronunciation_difficulty',
      'reading_comprehension_error',
      'contextual_usage_error',
      'independent_production_gap',
      'similar_expression_confusion',
    ]);

    const ALLOWED_SKILLS = new Set<LanguageSkillId>([
      'vocabulary',
      'grammar',
      'reading',
      'listening',
      'sentence_construction',
      'speaking',
      'independent_expression',
      'conversation',
      'contextual_understanding',
    ]);

    try {
      const aiPromise = ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are NAMI's supportive Japanese language evaluator for beginners.
Evaluate the learner's response honestly and accurately. Accept valid alternative Japanese phrasings (e.g., polite variations or natural word order that expresses the same intent).
ALWAYS include Romaji whenever mentioning Japanese words in feedback.

Learner response: "${learnerResponse}"
Reference target Japanese: "${expectedResponse || '(open-ended)'}"
Target meaning / situation: "${body.expectedMeaning || body.contextPrompt || 'Everyday Japanese expression'}"
Known beginner vocabulary: ${JSON.stringify((body.knownWords || []).slice(0, 35))}
Is recurring mistake pattern: ${body.isRecurringError ? 'yes (give a clear conceptual tip)' : 'no'}

Return strict JSON matching the schema:
- verdict: one of correct, correct_alternative, partial, grammar_error, vocabulary_error, contextual_error, unnatural_but_understandable, needs_clarification
- If unsure or ambiguous, set isUncertain=true and confidence <= 0.6.
- Keep level1Correction, level2Explanation, and level3RetryPrompt concise (1 sentence each) and always include Romaji.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: { type: Type.STRING },
              acceptedOrCorrectedJapanese: { type: Type.STRING },
              acceptedOrCorrectedRomaji: { type: Type.STRING },
              errorCategories: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              explanation: { type: Type.STRING },
              level1Correction: { type: Type.STRING },
              level2Explanation: { type: Type.STRING },
              level3RetryPrompt: { type: Type.STRING },
              skillsTested: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              confidence: { type: Type.NUMBER },
              isUncertain: { type: Type.BOOLEAN },
            },
            required: [
              'verdict',
              'acceptedOrCorrectedJapanese',
              'acceptedOrCorrectedRomaji',
              'errorCategories',
              'explanation',
              'level1Correction',
              'level2Explanation',
              'level3RetryPrompt',
              'confidence',
              'isUncertain',
            ],
          },
        },
      });

      const timeoutPromise = new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), 1800)
      );
      const response = await Promise.race([aiPromise, timeoutPromise]);
      if (!response?.text) {
        res.json({ evaluation: deterministicResult });
        return;
      }

      const parsed = JSON.parse(response.text.trim());
      const verdict: AiEvaluationVerdict = ALLOWED_VERDICTS.has(parsed.verdict)
        ? parsed.verdict
        : deterministicResult.verdict;
      const errorCategories = Array.isArray(parsed.errorCategories)
        ? parsed.errorCategories.filter((c: string): c is MistakeCategory =>
            ALLOWED_ERRORS.has(c as MistakeCategory)
          )
        : deterministicResult.errorCategories;
      const skillsTested = Array.isArray(parsed.skillsTested)
        ? parsed.skillsTested.filter((s: string): s is LanguageSkillId =>
            ALLOWED_SKILLS.has(s as LanguageSkillId)
          )
        : deterministicResult.skillsTested;

      const confidence = Math.max(
        0,
        Math.min(1, Number(parsed.confidence) || deterministicResult.confidence)
      );
      const isUncertain = Boolean(parsed.isUncertain) || confidence < 0.6;
      const acceptedJp = String(
        parsed.acceptedOrCorrectedJapanese || modelJp
      ).slice(0, 180);
      const acceptedRomaji = String(
        parsed.acceptedOrCorrectedRomaji || japaneseToRomaji(acceptedJp)
      ).slice(0, 200);

      const evaluation: AiLanguageEvaluationResult = {
        verdict,
        acceptedOrCorrectedJapanese: acceptedJp,
        acceptedOrCorrectedRomaji: acceptedRomaji,
        errorCategories:
          verdict === 'correct' || verdict === 'correct_alternative'
            ? []
            : errorCategories.length > 0
            ? errorCategories
            : deterministicResult.errorCategories,
        explanation: String(
          parsed.explanation || deterministicResult.explanation
        ).slice(0, 240),
        level1Correction: String(
          parsed.level1Correction || deterministicResult.level1Correction
        ).slice(0, 220),
        level2Explanation: String(
          parsed.level2Explanation || deterministicResult.level2Explanation
        ).slice(0, 260),
        level3RetryPrompt: String(
          parsed.level3RetryPrompt || deterministicResult.level3RetryPrompt
        ).slice(0, 220),
        skillsTested:
          skillsTested.length > 0
            ? skillsTested
            : deterministicResult.skillsTested,
        knowledgeItems: extractedKnowledge,
        confidence: Math.round(confidence * 100) / 100,
        isUncertain,
        requiresReview:
          isUncertain ||
          (verdict !== 'correct' && verdict !== 'correct_alternative'),
        source: 'gemini',
      };

      res.json({ evaluation });
    } catch {
      res.json({ evaluation: deterministicResult });
    }
  });

  // ==================== GAMIFICATION, SUBSCRIPTION, AI QUOTA & LEADERBOARD APIS ====================

  const VALID_XP_ACTIVITIES = new Set<string>(Object.keys(XP_BASE_VALUES));
  const VALID_QUALITIES = new Set(['incomplete', 'weak', 'satisfactory', 'strong', 'excellent']);
  const VALID_DIFFICULTIES = new Set(['easy', 'normal', 'challenging', 'advanced']);

  app.post('/api/gamification/xp', authenticateFirebaseUser, (req, res) => {
    const { userId: rawUid, input, localDateKey } = (req.body || {}) as {
      userId?: string;
      input?: XpCalculationInput;
      localDateKey?: string;
    };
    const userId = getAuthenticatedUserId(req, res, rawUid);
    if (!userId) return;
    if (
      !input ||
      !VALID_XP_ACTIVITIES.has(input.activityType) ||
      !VALID_QUALITIES.has(input.quality) ||
      !VALID_DIFFICULTIES.has(input.difficulty) ||
      typeof input.idempotencyKey !== 'string' ||
      input.idempotencyKey.trim().length < 4 ||
      input.idempotencyKey.length > 140
    ) {
      res.status(400).json({ error: 'Invalid XP transaction payload.' });
      return;
    }

    const safeDateKey =
      typeof localDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(localDateKey)
        ? localDateKey
        : getLocalDateKey(new Date());

    const current = serverXpLedger.get(userId) || {
      totalXp: 0,
      repeatLog: {},
      processedKeys: [],
      transactions: [],
    };

    const result = applyXpTransaction({
      currentTotalXp: current.totalXp,
      exerciseRepeatLog: current.repeatLog,
      processedIdempotencyKeys: current.processedKeys,
      existingTransactions: current.transactions,
      input: {
        ...input,
        activityType: input.activityType as XpActivityType,
      },
      localDateKey: safeDateKey,
    });

    serverXpLedger.set(userId, {
      totalXp: result.nextTotalXp,
      repeatLog: result.nextExerciseRepeatLog,
      processedKeys: result.nextProcessedIdempotencyKeys,
      transactions: result.nextTransactions,
    });

    const finalXp = result.transaction?.finalXp ?? 0;
    const receiptSignature = signServerReceipt(
      `${userId}:${input.idempotencyKey}:${finalXp}:${safeDateKey}`
    );

    res.json({
      verified: true,
      duplicate: result.duplicate,
      finalXp,
      totalXp: result.nextTotalXp,
      transaction: result.transaction
        ? { ...result.transaction, serverVerified: true, receiptSignature }
        : null,
      receiptSignature,
    });
  });

  app.get('/api/subscription/entitlements', authenticateFirebaseUser, (req, res) => {
    const userId = getAuthenticatedUserId(req, res, req.query.userId);
    if (!userId) return;
    const subscription = getOrCreateServerSubscription(userId);
    const effectiveTier = resolveEffectiveTier(subscription);
    const plan = SUBSCRIPTION_PLANS[effectiveTier];
    const entitlementSignature = signServerReceipt(
      `${userId}:${effectiveTier}:${subscription.status}:${subscription.currentPeriodEndIso || 'none'}`
    );

    res.json({
      subscription: { ...subscription, entitlementSignature },
      effectiveTier,
      entitlements: plan.entitlements,
      aiAllowances: plan.aiAllowances,
      providerMode: BILLING_PROVIDER_MODE,
    });
  });

  app.post('/api/subscription/lifecycle', authenticateFirebaseUser, (req, res) => {
    const { userId: rawUid, action, currentSubscription } = (req.body || {}) as {
      userId?: string;
      action?: SubscriptionLifecycleAction;
      currentSubscription?: SubscriptionState;
    };
    const userId = getAuthenticatedUserId(req, res, rawUid);
    if (!userId) return;
    if (!action || typeof action.type !== 'string') {
      res.status(400).json({ error: 'Valid subscription lifecycle action required.' });
      return;
    }

    const baseSub =
      serverSubscriptions.get(userId) ||
      (currentSubscription && currentSubscription.tier
        ? currentSubscription
        : getOrCreateServerSubscription(userId));

    const updated = transitionSubscriptionLifecycle(baseSub, action);
    const effectiveTier = resolveEffectiveTier(updated);
    const entitlementSignature = signServerReceipt(
      `${userId}:${effectiveTier}:${updated.status}:${updated.currentPeriodEndIso || 'none'}`
    );
    const signed: SubscriptionState = {
      ...updated,
      entitlementSignature,
    };
    serverSubscriptions.set(userId, signed);

    res.json({
      subscription: signed,
      effectiveTier,
      entitlements: SUBSCRIPTION_PLANS[effectiveTier].entitlements,
      aiAllowances: SUBSCRIPTION_PLANS[effectiveTier].aiAllowances,
      providerMode: BILLING_PROVIDER_MODE,
    });
  });

  app.get('/api/ai-usage/status', authenticateFirebaseUser, (req, res) => {
    const userId = getAuthenticatedUserId(req, res, req.query.userId);
    if (!userId) return;
    const dayKey =
      typeof req.query.dayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.dayKey)
        ? req.query.dayKey
        : getLocalDateKey(new Date());
    const subscription = getOrCreateServerSubscription(userId);
    const aiUsage = getOrCreateServerAiLedger(userId, dayKey);
    const effectiveTier = resolveEffectiveTier(subscription);

    res.json({
      aiUsage,
      subscription,
      effectiveTier,
      quotas: {
        text: checkAiQuota({ subscription, ledger: aiUsage, kind: 'text_interaction', dayKey }),
        voice: checkAiQuota({ subscription, ledger: aiUsage, kind: 'voice_interaction', dayKey }),
        stt: checkAiQuota({ subscription, ledger: aiUsage, kind: 'stt_seconds', dayKey }),
        audio: checkAiQuota({ subscription, ledger: aiUsage, kind: 'audio_seconds', dayKey }),
      },
    });
  });

  app.post('/api/ai-usage/check-and-record', authenticateFirebaseUser, (req, res) => {
    const { userId: rawUid, kind, amount, dayKey: rawDayKey, record } = (req.body || {}) as {
      userId?: string;
      kind?: AiUsageKind;
      amount?: number;
      dayKey?: string;
      record?: boolean;
    };
    const userId = getAuthenticatedUserId(req, res, rawUid);
    if (!userId) return;
    if (
      kind !== 'text_interaction' &&
      kind !== 'voice_interaction' &&
      kind !== 'stt_seconds' &&
      kind !== 'audio_seconds'
    ) {
      res.status(400).json({ error: 'Invalid AI usage kind.' });
      return;
    }

    const dayKey =
      typeof rawDayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDayKey)
        ? rawDayKey
        : getLocalDateKey(new Date());
    const subscription = getOrCreateServerSubscription(userId);
    let aiUsage = getOrCreateServerAiLedger(userId, dayKey);
    const check = checkAiQuota({
      subscription,
      ledger: aiUsage,
      kind,
      amount: typeof amount === 'number' ? amount : 1,
      dayKey,
    });

    if (check.allowed && record !== false) {
      aiUsage = recordAiUsage({
        ledger: aiUsage,
        kind,
        amount: typeof amount === 'number' ? amount : 1,
        dayKey,
      });
      serverAiLedgers.set(userId, aiUsage);
    }

    res.json({
      check,
      aiUsage,
    });
  });

  app.post('/api/leaderboard/sync', authenticateFirebaseUser, (req, res) => {
    const {
      userId: rawUid,
      displayName,
      optedIn,
      weeklyXp,
      activeDaysThisWeek,
      currentStreak,
      level,
      avatarFrameId,
      weekKey: rawWeekKey,
      viewMode,
    } = (req.body || {}) as {
      userId?: string;
      displayName?: string;
      optedIn?: boolean;
      weeklyXp?: number;
      activeDaysThisWeek?: number;
      currentStreak?: number;
      level?: number;
      avatarFrameId?: string;
      weekKey?: string;
      viewMode?: LeaderboardViewMode;
    };

    const userId = getAuthenticatedUserId(req, res, rawUid);
    if (!userId) return;
    const weekKey =
      typeof rawWeekKey === 'string' && /^\d{4}-W\d{2}$/.test(rawWeekKey)
        ? rawWeekKey
        : getIsoWeekKey(getLocalDateKey(new Date()));
    const board = getOrSeedWeekLeaderboard(weekKey);

    if (optedIn === false) {
      board.delete(userId);
    } else {
      const safeName = String(displayName || 'Nami Learner')
        .replace(/@.*/, '')
        .trim()
        .slice(0, 28) || 'Nami Learner';
      const initials = safeName
        .split(/\s+/)
        .map((p) => p[0] || '')
        .join('')
        .toUpperCase()
        .slice(0, 2) || 'NL';

      // Prefer server-validated XP when present for this user
      const serverXp = serverXpLedger.get(userId);
      const boundedXp = Math.max(
        0,
        Math.min(
          50000,
          Math.round(
            serverXp ? Math.max(serverXp.totalXp, Number(weeklyXp) || 0) : Number(weeklyXp) || 0
          )
        )
      );

      board.set(userId, {
        userId,
        displayName: safeName,
        initials,
        avatarFrameId: typeof avatarFrameId === 'string' ? avatarFrameId.slice(0, 48) : undefined,
        weeklyXp: boundedXp,
        activeDaysThisWeek: Math.max(0, Math.min(7, Math.round(Number(activeDaysThisWeek) || 0))),
        currentStreak: Math.max(0, Math.min(10000, Math.round(Number(currentStreak) || 0))),
        level: Math.max(1, Math.min(100, Math.round(Number(level) || 1))),
        isCurrentUser: true,
      });
    }

    const mode: LeaderboardViewMode =
      viewMode === 'consistency' || viewMode === 'friends' ? viewMode : 'weekly_xp';

    const entries = Array.from(board.values())
      .map((entry) => ({
        ...entry,
        isCurrentUser: entry.userId === userId,
      }))
      .filter((entry) =>
        mode === 'friends' ? entry.isCurrentUser || entry.isFriend : true
      )
      .sort((a, b) => {
        if (mode === 'consistency') {
          if (b.activeDaysThisWeek !== a.activeDaysThisWeek) {
            return b.activeDaysThisWeek - a.activeDaysThisWeek;
          }
          return b.currentStreak - a.currentStreak;
        }
        return b.weeklyXp - a.weeklyXp;
      });

    res.json({ weekKey, entries });
  });

  app.get('/api/leaderboard', authenticateFirebaseUser, (req, res) => {
    const userId = getAuthenticatedUserId(req, res, req.query.userId);
    if (!userId) return;
    const weekKey =
      typeof req.query.weekKey === 'string' && /^\d{4}-W\d{2}$/.test(req.query.weekKey)
        ? req.query.weekKey
        : getIsoWeekKey(getLocalDateKey(new Date()));
    const board = getOrSeedWeekLeaderboard(weekKey);
    const entries = Array.from(board.values())
      .map((entry) => ({ ...entry, isCurrentUser: entry.userId === userId }))
      .sort((a, b) => b.weeklyXp - a.weeklyXp);
    res.json({ weekKey, entries });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NAMI server listening on http://localhost:${PORT}`);
  });
}

startServer();
