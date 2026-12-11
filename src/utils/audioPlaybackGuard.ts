/**
 * Pure, deterministic playback coordinator that enforces:
 * 1. Strictly ONE active speech request at any time (monotonic generation token).
 * 2. Duplicate suppression for rapid identical auto-speak triggers (e.g., StrictMode / step re-renders).
 * 3. Safe cancellation so aborted or stale async fetches/audio callbacks can NEVER overlap or trigger fallback voices.
 */
export interface PlaybackGuardState {
  activeGeneration: number;
  lastKey: string;
  lastTimestampMs: number;
  isSpeaking: boolean;
}

export interface BeginPlaybackResult {
  allowed: boolean;
  generation: number;
  state: PlaybackGuardState;
}

export const AUTO_SPEAK_DEDUPE_WINDOW_MS = 900;

export function createPlaybackGuardState(): PlaybackGuardState {
  return {
    activeGeneration: 0,
    lastKey: '',
    lastTimestampMs: 0,
    isSpeaking: false,
  };
}

/**
 * Attempts to start a new single-channel playback session.
 * - If `!forceReplay` and the exact same phrase/rate was triggered within `dedupeWindowMs`, suppresses the duplicate.
 * - Otherwise increments `activeGeneration`, immediately invalidating all previous in-flight requests/callbacks.
 */
export function beginSingleChannelPlayback(
  state: PlaybackGuardState,
  params: {
    key: string;
    nowMs: number;
    forceReplay: boolean;
    dedupeWindowMs?: number;
  }
): BeginPlaybackResult {
  const windowMs = params.dedupeWindowMs ?? AUTO_SPEAK_DEDUPE_WINDOW_MS;
  if (
    !params.forceReplay &&
    params.key === state.lastKey &&
    params.nowMs - state.lastTimestampMs < windowMs
  ) {
    return {
      allowed: false,
      generation: state.activeGeneration,
      state,
    };
  }

  const nextGeneration = state.activeGeneration + 1;
  return {
    allowed: true,
    generation: nextGeneration,
    state: {
      activeGeneration: nextGeneration,
      lastKey: params.key,
      lastTimestampMs: params.nowMs,
      isSpeaking: true,
    },
  };
}

/**
 * Invalidates any active playback session (e.g. stop button, unmount, or new playback).
 */
export function cancelSingleChannelPlayback(
  state: PlaybackGuardState
): PlaybackGuardState {
  return {
    ...state,
    activeGeneration: state.activeGeneration + 1,
    isSpeaking: false,
  };
}

/**
 * Returns true ONLY if `generation` is still the active playback session.
 */
export function isCurrentPlaybackGeneration(
  state: PlaybackGuardState,
  generation: number
): boolean {
  return generation > 0 && state.activeGeneration === generation;
}

/**
 * Classifies playback errors so browser autoplay restrictions or intentional aborts
 * NEVER fall back to a second/different OS voice!
 */
export function shouldNeverFallbackOnAudioError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  return (
    name === 'AbortError' ||
    name === 'NotAllowedError' ||
    name === 'NotSupportedError'
  );
}

/**
 * Selects strictly ONE consistent female Japanese offline voice (excluding male voices)
 * ONLY if the server TTS endpoint is completely unreachable offline.
 */
export function pickSingleConsistentJapaneseVoice<
  T extends { name: string; lang: string }
>(voices: readonly T[], bcp47: string): T | undefined {
  const langPrefix = bcp47.slice(0, 2).toLowerCase();
  const langVoices = voices.filter((v) =>
    v.lang.toLowerCase().replace('_', '-').startsWith(langPrefix)
  );
  if (langVoices.length === 0) return undefined;

  const maleVoiceHints = [
    'ichiro',
    'otoya',
    'keita',
    'hattori',
    'takumi',
    'daichi',
    'naoki',
    'male',
  ];
  const femalePreferred = langVoices.filter((v) => {
    const lower = v.name.toLowerCase();
    return !maleVoiceHints.some((hint) => lower.includes(hint));
  });
  const pool = femalePreferred.length > 0 ? femalePreferred : langVoices;

  const preferredKeywords = [
    'google 日本語',
    'nanami',
    'kyoko',
    'o-ren',
    'haruka',
    'sayaka',
    'ayumi',
    'natural',
    'neural',
  ];

  for (const kw of preferredKeywords) {
    const found = pool.find((v) => v.name.toLowerCase().includes(kw));
    if (found) return found;
  }

  return pool[0];
}
