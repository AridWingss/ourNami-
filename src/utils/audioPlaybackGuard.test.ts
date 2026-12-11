import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_SPEAK_DEDUPE_WINDOW_MS,
  beginSingleChannelPlayback,
  cancelSingleChannelPlayback,
  createPlaybackGuardState,
  isCurrentPlaybackGeneration,
  pickSingleConsistentJapaneseVoice,
  shouldNeverFallbackOnAudioError,
} from './audioPlaybackGuard';

test('single-channel playback guard suppresses rapid duplicate auto-speaks within dedupe window', () => {
  let state = createPlaybackGuardState();

  const first = beginSingleChannelPlayback(state, {
    key: 'ja:1:こんにちは',
    nowMs: 1000,
    forceReplay: false,
  });
  assert.equal(first.allowed, true);
  assert.equal(first.generation, 1);
  state = first.state;

  // Duplicate trigger 300ms later (e.g. StrictMode double-effect or re-render) is blocked
  const dup = beginSingleChannelPlayback(state, {
    key: 'ja:1:こんにちは',
    nowMs: 1300,
    forceReplay: false,
  });
  assert.equal(dup.allowed, false);
  assert.equal(dup.generation, 1);

  // Explicit user tap (forceReplay: true) IS allowed and invalidates previous generation
  const manualReplay = beginSingleChannelPlayback(state, {
    key: 'ja:1:こんにちは',
    nowMs: 1350,
    forceReplay: true,
  });
  assert.equal(manualReplay.allowed, true);
  assert.equal(manualReplay.generation, 2);
  assert.equal(isCurrentPlaybackGeneration(manualReplay.state, 1), false);
  assert.equal(isCurrentPlaybackGeneration(manualReplay.state, 2), true);

  // After dedupe window expires, auto-speak is allowed again
  const later = beginSingleChannelPlayback(manualReplay.state, {
    key: 'ja:1:こんにちは',
    nowMs: 1350 + AUTO_SPEAK_DEDUPE_WINDOW_MS + 50,
    forceReplay: false,
  });
  assert.equal(later.allowed, true);
  assert.equal(later.generation, 3);
});

test('starting a new word or cancelling immediately invalidates earlier in-flight playback generations', () => {
  let state = createPlaybackGuardState();

  const first = beginSingleChannelPlayback(state, {
    key: 'ja:1:こんにちは',
    nowMs: 2000,
    forceReplay: true,
  });
  state = first.state;

  const second = beginSingleChannelPlayback(state, {
    key: 'ja:1:みず',
    nowMs: 2100,
    forceReplay: true,
  });
  state = second.state;

  assert.equal(isCurrentPlaybackGeneration(state, first.generation), false);
  assert.equal(isCurrentPlaybackGeneration(state, second.generation), true);

  state = cancelSingleChannelPlayback(state);
  assert.equal(isCurrentPlaybackGeneration(state, second.generation), false);
  assert.equal(state.isSpeaking, false);
});

test('shouldNeverFallbackOnAudioError prevents switching to a second browser voice on abort or autoplay block', () => {
  const abortErr = Object.assign(new Error('Aborted'), { name: 'AbortError' });
  const autoplayErr = Object.assign(new Error('Blocked'), {
    name: 'NotAllowedError',
  });
  const networkErr = new Error('Offline');

  assert.equal(shouldNeverFallbackOnAudioError(abortErr), true);
  assert.equal(shouldNeverFallbackOnAudioError(autoplayErr), true);
  assert.equal(shouldNeverFallbackOnAudioError(networkErr), false);
});

test('pickSingleConsistentJapaneseVoice excludes male voices and locks one consistent female Japanese voice', () => {
  const voices = [
    { name: 'Microsoft Ichiro - Japanese (Japan)', lang: 'ja-JP' },
    { name: 'Otoya', lang: 'ja-JP' },
    { name: 'Google 日本語', lang: 'ja-JP' },
    { name: 'Kyoko', lang: 'ja-JP' },
    { name: 'Samantha', lang: 'en-US' },
  ];

  const picked = pickSingleConsistentJapaneseVoice(voices, 'ja-JP');
  assert.equal(picked?.name, 'Google 日本語');

  const onlyMaleAndKyoko = [
    { name: 'Microsoft Ichiro - Japanese (Japan)', lang: 'ja-JP' },
    { name: 'Kyoko', lang: 'ja-JP' },
  ];
  assert.equal(
    pickSingleConsistentJapaneseVoice(onlyMaleAndKyoko, 'ja-JP')?.name,
    'Kyoko'
  );
});
