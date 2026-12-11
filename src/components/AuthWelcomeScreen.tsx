import React, { useState } from 'react';
import {
  Volume2,
  ArrowRight,
  Loader2,
  CheckCircle2,
  MessageCircle,
  Layers,
  Award,
} from 'lucide-react';
import { IMG_HERO_CAFE } from '../data/languageCatalog';
import { speakTargetText } from '../utils/audioController';
import { NamiLogoMark } from './TopNav';
import { NamiMascot } from './NamiMascot';
import { AudioWaveBars } from './MotionPrimitives';

interface AuthWelcomeScreenProps {
  onSignInWithGoogle: () => Promise<void>;
  onContinueAsGuest: () => void;
  authError?: string | null;
  isSigningIn?: boolean;
}

const DEMO_PHRASES = [
  {
    id: 'water',
    label: 'Café',
    japanese: 'こんにちは！みずをください。',
    romaji: 'Konnichiwa! Mizu o kudasai.',
    english: 'Hello! Water, please.',
  },
  {
    id: 'coffee',
    label: 'Order',
    japanese: 'すみません、コーヒーをください。',
    romaji: 'Sumimasen, kōhī o kudasai.',
    english: 'Excuse me, coffee please.',
  },
  {
    id: 'thanks',
    label: 'Polite',
    japanese: 'ありがとうございます！',
    romaji: 'Arigatō gozaimasu!',
    english: 'Thank you very much!',
  },
] as const;

export const AuthWelcomeScreen: React.FC<AuthWelcomeScreenProps> = ({
  onSignInWithGoogle,
  onContinueAsGuest,
  authError,
  isSigningIn = false,
}) => {
  const [activePhraseIdx, setActivePhraseIdx] = useState(0);
  const [isPlayingDemo, setIsPlayingDemo] = useState(false);

  const activePhrase = DEMO_PHRASES[activePhraseIdx];

  const playPhrase = async (idx: number) => {
    const target = DEMO_PHRASES[idx];
    setIsPlayingDemo(true);
    await speakTargetText({
      text: target.japanese,
      languageCode: 'ja',
      rate: 1.0,
      forceReplay: true,
    });
    setIsPlayingDemo(false);
  };

  const handleHearDemo = () => {
    void playPhrase(activePhraseIdx);
  };

  const handleSelectPhrase = (idx: number) => {
    setActivePhraseIdx(idx);
    void playPhrase(idx);
  };

  return (
    <div
      data-testid="auth-welcome-screen"
      className="min-h-[100dvh] bg-white text-[#1E293B] flex flex-col"
    >
      {/* Airy Top Header */}
      <header className="w-full max-w-[1100px] mx-auto px-5 sm:px-8 h-16 sm:h-20 flex items-center justify-between pt-safe">
        <div className="flex items-center gap-2.5">
          <NamiLogoMark size="md" />
          <span className="font-display text-2xl font-extrabold tracking-tight text-indigo-600">
            nami
          </span>
        </div>

        <button
          type="button"
          onClick={handleHearDemo}
          className="tactile-press min-h-[40px] px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-bold text-indigo-700 hover:bg-indigo-50 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          {isPlayingDemo ? (
            <AudioWaveBars active barClassName="bg-emerald-500" />
          ) : (
            <Volume2 className="w-4 h-4 text-indigo-600" />
          )}
          <span>Hear Japanese</span>
        </button>
      </header>

      {/* Open Spacious Hero Split */}
      <main className="flex-1 w-full max-w-[1100px] mx-auto px-5 sm:px-8 py-6 sm:py-12 pb-safe flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left Visual Showcase: Interactive 3-Phrase Japanese Stage */}
          <div className="lg:col-span-6 order-2 lg:order-1 animate-stagger-2">
            <div className="relative rounded-[28px] overflow-hidden shadow-xl shadow-indigo-950/10 border border-slate-200/80 bg-white">
              <div className="relative h-60 sm:h-76 bg-slate-900">
                <img
                  src={IMG_HERO_CAFE}
                  alt="Tokyo café street scene"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/40 to-slate-950/20" />

                {/* Top Phrase Switcher inside Stage */}
                <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label="Sample Japanese phrases"
                    className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-950/55 backdrop-blur-md border border-white/15"
                  >
                    {DEMO_PHRASES.map((phrase, idx) => {
                      const isActive = idx === activePhraseIdx;
                      return (
                        <button
                          key={phrase.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => handleSelectPhrase(idx)}
                          className={`px-3 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            isActive
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-white/80 hover:text-white'
                          }`}
                        >
                          {phrase.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-bold text-white/80 bg-slate-950/45 backdrop-blur-md px-2.5 py-1 rounded-xl border border-white/10">
                    <span>Tap to hear</span>
                  </div>
                </div>

                {/* Bottom Active Phrase + 3D Emerald Listen Button */}
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                  <div
                    key={activePhrase.id}
                    className="space-y-1 min-w-0 animate-card-enter"
                  >
                    <div className="text-xs font-bold text-amber-300">
                      Try a real Tokyo phrase
                    </div>
                    <div className="text-xl sm:text-3xl font-extrabold text-white tracking-tight leading-snug">
                      {activePhrase.japanese}
                    </div>
                    <div className="text-xs sm:text-sm text-slate-200">
                      {activePhrase.romaji} · “{activePhrase.english}”
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleHearDemo}
                    aria-label="Listen to Japanese phrase"
                    className="btn-3d min-h-[50px] min-w-[50px] px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
                  >
                    {isPlayingDemo ? (
                      <AudioWaveBars active barClassName="bg-slate-950" />
                    ) : (
                      <Volume2 className="w-5 h-5" />
                    )}
                    <span className="hidden sm:inline">
                      {isPlayingDemo ? 'Playing' : 'Listen'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Clean 3-column Value Strip */}
              <div className="bg-slate-50/90 px-5 py-4 grid grid-cols-3 gap-3 text-center sm:text-left">
                <div className="flex flex-col sm:flex-row items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-700">
                    Sentence Drills
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-700">
                    Tokyo Roleplay
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-2">
                  <Award className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-xs font-bold text-slate-700">
                    9 Seals &amp; Streaks
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Action Column: Mascot Greeting + Joyful Headline + 3D Push Buttons */}
          <div className="lg:col-span-6 order-1 lg:order-2 space-y-6 text-center lg:text-left animate-stagger-1">
            <div className="flex items-center justify-center lg:justify-start gap-3">
              <NamiMascot
                mood={isPlayingDemo ? 'listen' : 'wave'}
                size="sm"
              />
              <span className="text-xs font-extrabold tracking-wide uppercase text-indigo-600">
                Japanese · Beginner to Conversational
              </span>
            </div>

            <div className="space-y-3">
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-slate-900 leading-[1.08] tracking-tight">
                The fun, natural way to speak{' '}
                <span className="text-indigo-600">Japanese.</span>
              </h1>
              <p className="text-base sm:text-lg text-slate-500 max-w-md mx-auto lg:mx-0 leading-relaxed">
                Follow a joyful step-by-step path from your very first words to
                real café, train, and Tokyo street conversations.
              </p>
            </div>

            {authError && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 text-left"
              >
                {authError}
              </div>
            )}

            <div className="space-y-3 max-w-sm mx-auto lg:mx-0 pt-1">
              <button
                type="button"
                data-testid="auth-google-signin-btn"
                onClick={onSignInWithGoogle}
                disabled={isSigningIn}
                className="btn-3d btn-shimmer w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
              >
                {isSigningIn ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Signing in…</span>
                  </>
                ) : (
                  <>
                    <svg
                      viewBox="0 0 24 24"
                      className="w-5 h-5 shrink-0 bg-white rounded-full p-0.5"
                      aria-hidden="true"
                    >
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.14-4.06 1.14-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l4-3.1z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77z"
                      />
                    </svg>
                    <span>Get Started with Google</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </>
                )}
              </button>

              <button
                type="button"
                data-testid="auth-guest-preview-btn"
                onClick={onContinueAsGuest}
                className="btn-3d w-full min-h-[50px] px-6 py-3 rounded-2xl bg-white hover:bg-slate-50 border-2 border-slate-200 border-b-4 text-indigo-700 font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Try Without an Account</span>
              </button>
            </div>

            <div className="flex items-center justify-center lg:justify-start gap-2 text-xs text-slate-500 pt-1">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                Free personal progress · Private per-account cloud sync
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
