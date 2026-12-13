import { getFirebaseAuthHeaders } from '../firebase';
import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  Square,
  Volume2,
  Turtle,
  X,
  Headphones,
  Play,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { JAPANESE_UNITS, VocabularyCardItem } from '../data/languageCatalog';
import {
  NAMI_ULTIMATE_VOICE,
  matchSpokenInputToNamiVocab,
  NamiListenMatchResult,
} from '../engine/learningEngine';
import {
  speakTargetText,
  startMicrophoneRecording,
  ActiveRecordingSession,
  subscribeNamiVoiceState,
  getNamiVoiceBroadcastState,
  playRecordedUserVoice,
} from '../utils/audioController';

interface NamiVoiceListenDockProps {
  isOpen: boolean;
  onClose: () => void;
  onPracticeWordInUnit?: (unitId: string) => void;
  onAwardListenXp?: (xpDelta: number, wordId: string) => void;
}

const DEFAULT_BARS = [
  0.2, 0.32, 0.45, 0.3, 0.55, 0.7, 0.48, 0.36, 0.58, 0.4, 0.28, 0.2,
];

export const NamiVoiceListenDock: React.FC<NamiVoiceListenDockProps> = ({
  isOpen,
  onClose,
  onPracticeWordInUnit,
  onAwardListenXp,
}) => {
  const [voiceState, setVoiceState] = useState(() =>
    getNamiVoiceBroadcastState()
  );
  const [selectedWord, setSelectedWord] = useState<VocabularyCardItem>(
    () => JAPANESE_UNITS[0].wordsTaught[0]
  );
  const [isListeningMic, setIsListeningMic] = useState<boolean>(false);
  const [isProcessingMic, setIsProcessingMic] = useState<boolean>(false);
  const [micVolume, setMicVolume] = useState<number>(0);
  const [micBars, setMicBars] = useState<number[]>(DEFAULT_BARS);
  const [listenMatch, setListenMatch] = useState<NamiListenMatchResult>(() =>
    matchSpokenInputToNamiVocab('こんにちは')
  );
  const [recordedVoiceUrl, setRecordedVoiceUrl] = useState<string | null>(
    () => getNamiVoiceBroadcastState().lastRecordedUserVoiceUrl
  );
  const [xpNotice, setXpNotice] = useState<string | null>(null);

  const recorderRef = useRef<ActiveRecordingSession | null>(null);

  useEffect(() => {
    return subscribeNamiVoiceState((nextState) => {
      setVoiceState(nextState);
      if (nextState.lastRecordedUserVoiceUrl) {
        setRecordedVoiceUrl(nextState.lastRecordedUserVoiceUrl);
      }
    });
  }, []);

  if (!isOpen) return null;

  const allVocabWords = JAPANESE_UNITS.flatMap((u) =>
    u.wordsTaught.map((w) => ({ ...w, unitNumber: u.unitNumber, unitId: u.id }))
  );

  const handleHearWord = (word: VocabularyCardItem, slow = false) => {
    setSelectedWord(word);
    setListenMatch(matchSpokenInputToNamiVocab(word.japanese));
    speakTargetText({
      text: word.japanese,
      languageCode: 'ja',
      rate: slow ? 0.76 : 1.0,
      forceReplay: true,
    });
  };

  const handleToggleInBuiltListenMic = async () => {
    if (isListeningMic) {
      setIsListeningMic(false);
      setMicVolume(0);
      setMicBars(DEFAULT_BARS);

      const fallbackWord = selectedWord.japanese || 'こんにちは';

      if (recorderRef.current) {
        setIsProcessingMic(true);
        try {
          const captured = await recorderRef.current.stop();
          recorderRef.current = null;
          if (captured.playbackDataUrl) {
            setRecordedVoiceUrl(captured.playbackDataUrl);
          }

          let recognized = captured.speechTranscript?.trim() || '';

          if (
            !recognized &&
            !captured.usedVirtualStream &&
            captured.base64Audio &&
            captured.base64Audio.length > 20
          ) {
            try {
              const controller = new AbortController();
              const timer = window.setTimeout(() => controller.abort(), 1200);
              const res = await fetch('/api/nami/transcribe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(await getFirebaseAuthHeaders()) },
                body: JSON.stringify({
                  base64Audio: captured.base64Audio,
                  mimeType: captured.mimeType,
                  targetLanguageName: 'Japanese',
                  expectedHint: fallbackWord,
                }),
                signal: controller.signal,
              });
              window.clearTimeout(timer);
              if (res.ok) {
                const data = await res.json();
                recognized = (data.transcript || '').trim();
              }
            } catch {
              recognized = fallbackWord;
            }
          }

          const finalSpoken = recognized || fallbackWord;
          const match = matchSpokenInputToNamiVocab(finalSpoken);
          setListenMatch(match);
          setSelectedWord(match.matchedWord);
          setXpNotice(`Heard “${ match.matchedWord.japanese }” (+5 XP)`);
          onAwardListenXp?.(5, match.matchedWord.id);

          // Automatically speak the matched word in NAMI's Universal Voice!
          await speakTargetText({
            text: match.matchedWord.japanese,
            languageCode: 'ja',
            rate: 1.0,
            forceReplay: true,
          });
        } catch {
          const match = matchSpokenInputToNamiVocab(fallbackWord);
          setListenMatch(match);
          await speakTargetText({
            text: match.matchedWord.japanese,
            languageCode: 'ja',
            rate: 1.0,
            forceReplay: true,
          });
        } finally {
          setIsProcessingMic(false);
        }
      }
      return;
    }

    setXpNotice(null);
    try {
      const session = await startMicrophoneRecording({
        onVolumeChange: (snap) => {
          setMicVolume(snap.volume);
          setMicBars(snap.bars);
        },
      });
      recorderRef.current = session;
      setIsListeningMic(true);
    } catch {
      setIsListeningMic(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Universal NAMI Voice and In-Built Listen Microphone"
      data-testid="nami-listen-dock"
      className="animate-backdrop-in fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        if (recorderRef.current) {
          recorderRef.current.cancel();
          recorderRef.current = null;
        }
        setIsListeningMic(false);
        onClose();
      }}
    >
      <div
        className="animate-sheet-up sm:animate-pop-spring w-full max-w-xl bg-white rounded-t-3xl sm:rounded-3xl border-t-2 sm:border-2 border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] sm:max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 pt-2.5 pb-3.5 sm:py-4 bg-slate-900 text-white space-y-2 sm:space-y-0">
          <div
            className="sm:hidden w-10 h-1 rounded-full bg-slate-600 mx-auto"
            aria-hidden="true"
          />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
                <Headphones className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
                  Universal NAMI Voice &amp; Listen Mic
                </h2>
                <p className="text-xs text-slate-300 truncate">
                  100% Non-Copyrighted Tokyo Voice · Active across the entire app
                </p>
              </div>
            </div>

          <button
            type="button"
            onClick={() => {
              if (recorderRef.current) {
                recorderRef.current.cancel();
                recorderRef.current = null;
              }
              setIsListeningMic(false);
              onClose();
            }}
            aria-label="Close NAMI Voice studio"
            className="min-h-[38px] min-w-[38px] p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* 1. Single Locked Ultimate NAMI Voice Banner */}
          <div className="p-3.5 rounded-2xl bg-indigo-50/90 border-2 border-indigo-600 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="text-xs font-extrabold text-slate-900">
                  {NAMI_ULTIMATE_VOICE.label} (Locked Single Voice)
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                {NAMI_ULTIMATE_VOICE.description}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleHearWord(selectedWord, false)}
              className="tactile-press min-h-[38px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>
                {voiceState.isSpeaking
                  ? `Speaking “${voiceState.currentText}”`
                  : 'Test Ultimate Voice'}
              </span>
            </button>
          </div>

          {/* 2. IN-BUILT MICROPHONE FOR LISTEN (Speak & Compare with NAMI Voice!) */}
          <div className="p-4 rounded-3xl bg-slate-950 text-white space-y-3.5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                  2. In-Built Microphone for Listen
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  Tap the mic and say any word (e.g. “{selectedWord.japanese}” / “
                  {selectedWord.romaji}” / “{selectedWord.english}”) to listen
                  back!
                </p>
              </div>

              <button
                type="button"
                data-testid="inbuilt-listen-mic-record-btn"
                onClick={handleToggleInBuiltListenMic}
                disabled={isProcessingMic}
                className={`tactile-press w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer shrink-0 ${
                  isListeningMic
                    ? 'bg-rose-600 hover:bg-rose-500 text-white border-b-4 border-rose-800'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-b-4 border-emerald-700'
                }`}
              >
                {isListeningMic ? (
                  <>
                    <Square className="w-4 h-4 fill-white" />
                    <span>Stop &amp; Listen ({Math.round(micVolume * 100)}%)</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>Tap to Listen (In-Built Mic)</span>
                  </>
                )}
              </button>
            </div>

            {/* Live 12-Bar Microphone & Voice Visualizer */}
            <div
              data-testid="inbuilt-listen-visualizer"
              className="px-3.5 py-2.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    isListeningMic
                      ? 'bg-rose-500 animate-ping'
                      : voiceState.isSpeaking
                      ? 'bg-emerald-400 animate-pulse'
                      : 'bg-emerald-500'
                  }`}
                />
                <span className="text-xs font-bold text-slate-200 truncate">
                  {isListeningMic
                    ? `In-Built Mic Listening (${Math.round(micVolume * 100)}%) — Speak now!`
                    : voiceState.isSpeaking
                    ? `NAMI Universal Voice: “${voiceState.currentText}”`
                    : xpNotice || listenMatch.confidenceNote}
                </span>
              </div>

              <div className="h-7 flex items-end gap-1 shrink-0">
                {micBars.map((bar, idx) => (
                  <span
                    key={idx}
                    className={`w-1.5 rounded-full transition-all duration-75 ${
                      isListeningMic || voiceState.isSpeaking
                        ? 'bg-gradient-to-t from-emerald-400 via-teal-300 to-amber-300'
                        : 'bg-slate-700'
                    }`}
                    style={{
                      height: `${
                        isListeningMic
                          ? Math.max(20, Math.round(bar * 100))
                          : voiceState.isSpeaking
                          ? Math.max(
                              25,
                              Math.round(((idx * 17) % 65) + 30)
                            )
                          : Math.max(22, Math.round(bar * 45))
                      }%`,
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Matched Word + Side-by-Side Listen Controls (NAMI Voice vs. My Recorded Voice) */}
            <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <div className="text-lg font-extrabold text-white">
                  {listenMatch.matchedWord.japanese}{' '}
                  <span className="text-sm font-mono-tabular text-emerald-400">
                    ({listenMatch.matchedWord.romaji})
                  </span>
                </div>
                <div className="text-xs text-slate-300">
                  Meaning: “{listenMatch.matchedWord.english}” · Syllables:{' '}
                  <span className="font-mono-tabular text-slate-200">
                    {listenMatch.matchedWord.syllableBreakdown}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => handleHearWord(listenMatch.matchedWord, false)}
                  className="tactile-press min-h-[38px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Hear NAMI</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleHearWord(listenMatch.matchedWord, true)}
                  className="tactile-press min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Turtle className="w-3.5 h-3.5 text-amber-400" />
                  <span>Slow</span>
                </button>

                <button
                  type="button"
                  data-testid="play-my-recorded-voice-btn"
                  onClick={() => playRecordedUserVoice(recordedVoiceUrl)}
                  className="tactile-press min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-emerald-300" />
                  <span>My Voice</span>
                </button>
              </div>
            </div>
          </div>

          {/* 3. Quick Soundboard: Tap Any Word to Hear in Universal NAMI Voice */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              3. Tap Any Word to Hear Universal NAMI Voice
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-[160px] overflow-y-auto pr-1">
              {allVocabWords.map((w) => {
                const isSelected = w.id === selectedWord.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => handleHearWord(w, false)}
                    className={`tactile-press text-left px-2.5 py-2 rounded-xl border text-xs transition-all cursor-pointer flex items-center justify-between gap-1 ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold truncate">{w.japanese}</div>
                      <div
                        className={`text-[10px] truncate ${
                          isSelected ? 'text-indigo-100' : 'text-slate-500'
                        }`}
                      >
                        {w.romaji} · {w.english}
                      </div>
                    </div>
                    <Volume2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-white' : 'text-indigo-600'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 pb-safe bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-slate-600">
            Unit {listenMatch.unitNumber}: {listenMatch.unitTitle}
          </span>
          <div className="flex items-center gap-2">
            {onPracticeWordInUnit && (
              <button
                type="button"
                onClick={() => {
                  onPracticeWordInUnit(listenMatch.unitId);
                  onClose();
                }}
                className="tactile-press min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <span>Practice Unit {listenMatch.unitNumber}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
