import React, { useState } from 'react';
import {
  Check,
  Volume2,
  ArrowRight,
  ArrowLeft,
  Lock,
  Sparkles,
} from 'lucide-react';
import {
  ExperienceStage,
  FamiliarLanguageCode,
  LearnerProfile,
} from '../types/nami';
import { FAMILIAR_LANGUAGES, JAPANESE_UNITS } from '../data/languageCatalog';
import { applyPlacementStageToProfile } from '../engine/accountEngine';
import { speakTargetText } from '../utils/audioController';
import { NamiLogoMark } from './TopNav';

interface FirstRunOnboardingProps {
  profile: LearnerProfile;
  userDisplayName?: string;
  onCompleteOnboarding: (
    updated: LearnerProfile,
    launchFirstLesson: boolean
  ) => void;
}

const COMING_SOON_LANGUAGES = [
  { code: 'es' as const, name: 'Spanish', nativeName: 'Español' },
  { code: 'fr' as const, name: 'French', nativeName: 'Français' },
  { code: 'ko' as const, name: 'Korean', nativeName: '한국어' },
];

const LEVEL_CHOICES: Array<{
  id: ExperienceStage;
  title: string;
  description: string;
  unlockNote: string;
}> = [
  {
    id: 'complete_beginner',
    title: 'Brand New',
    description: 'Start from zero — 1 word at a time with Romaji.',
    unlockNote: 'Starts at Unit 1',
  },
  {
    id: 'some_familiarity',
    title: 'Know a Few Words',
    description: 'Practice greetings, food, and polite requests.',
    unlockNote: 'Unlocks Units 1–2',
  },
  {
    id: 'conversational_foundation',
    title: 'Everyday Phrases',
    description: 'Jump into introductions & sentence drills.',
    unlockNote: 'Unlocks Units 1–3',
  },
  {
    id: 'natural_refinement',
    title: 'Natural Conversation',
    description: 'Practice Tokyo shops, stations & live scenes.',
    unlockNote: 'Unlocks Units 1–4',
  },
];

const DAILY_GOALS = [
  { xp: 30, label: 'Casual', minutes: '5 min / day' },
  { xp: 50, label: 'Regular', minutes: '10 min / day' },
  { xp: 100, label: 'Ambitious', minutes: '15 min / day' },
];

export const FirstRunOnboarding: React.FC<FirstRunOnboardingProps> = ({
  profile,
  userDisplayName,
  onCompleteOnboarding,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [familiarLanguage, setFamiliarLanguage] =
    useState<FamiliarLanguageCode>(profile.familiarLanguage || 'en');
  const [experienceStage, setExperienceStage] = useState<ExperienceStage>(
    profile.experienceStage || 'complete_beginner'
  );
  const [dailyGoalXp, setDailyGoalXp] = useState<number>(
    profile.dailyGoalXp || 50
  );
  const [isTestingVoice, setIsTestingVoice] = useState(false);

  const firstName =
    userDisplayName && userDisplayName !== 'Guest Preview'
      ? userDisplayName.split(' ')[0]
      : '';

  const handleTestVoice = async () => {
    setIsTestingVoice(true);
    await speakTargetText({
      text: 'こんにちは！よろしくおねがいします。',
      languageCode: 'ja',
      rate: 1.0,
      forceReplay: true,
    });
    setIsTestingVoice(false);
  };

  const handleFinish = (launchFirstLesson: boolean) => {
    const updated = applyPlacementStageToProfile(profile, {
      familiarLanguage,
      experienceStage,
      dailyGoalXp,
      targetLanguage: 'ja',
    });
    onCompleteOnboarding(updated, launchFirstLesson);
  };

  const progressPct = step === 1 ? 33 : step === 2 ? 66 : 100;

  return (
    <div
      data-testid="first-run-onboarding"
      className="min-h-[100dvh] bg-white text-[#1E293B] flex flex-col"
    >
      {/* Duolingo-Style Top Progress Header */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-100 pt-safe">
        <div className="max-w-xl mx-auto px-5 h-16 flex items-center gap-4">
          {step > 1 ? (
            <button
              type="button"
              aria-label="Previous step"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="w-10 h-10 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <NamiLogoMark size="sm" />
          )}

          {/* Chunky Animated Progress Track */}
          <div className="flex-1 h-3.5 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300 ease-out relative"
              style={{ width: `${progressPct}%` }}
            >
              <div className="absolute inset-x-2 top-1 h-1 rounded-full bg-white/30" />
            </div>
          </div>

          <span className="text-xs font-mono-tabular font-bold text-slate-400 shrink-0">
            {step}/3
          </span>
        </div>
      </header>

      {/* Open Spacious Wizard Content */}
      <main className="flex-1 w-full max-w-xl mx-auto px-5 py-7 sm:py-10 flex flex-col justify-between gap-8 pb-safe">
        {/* Step 1: Language Choice */}
        {step === 1 && (
          <div
            key="onboard-step-1"
            className="flex-1 flex flex-col justify-between gap-8 animate-step-enter"
          >
            <div className="space-y-6">
              <div className="space-y-1.5">
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 leading-tight">
                  {firstName ? `Welcome, ${firstName}!` : 'Welcome to NAMI!'}{' '}
                  What would you like to learn?
                </h1>
                <p className="text-sm sm:text-base text-slate-500">
                  Pick your target language and your preferred guide language.
                </p>
              </div>

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => {}}
                  className="tactile-press w-full p-5 rounded-3xl border-2 border-indigo-600 border-b-4 bg-indigo-50/60 text-left flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="font-display text-xl font-extrabold text-slate-900">
                        Japanese
                      </span>
                      <span className="text-sm font-bold text-indigo-600">
                        日本語
                      </span>
                    </div>
                    <div className="text-xs sm:text-sm text-slate-600">
                      {JAPANESE_UNITS.length} Guided Units · Sentence Drills · Tokyo Scenarios
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Check className="w-4 h-4 stroke-[3]" />
                  </div>
                </button>

                <div className="grid grid-cols-3 gap-2.5">
                  {COMING_SOON_LANGUAGES.map((lang) => (
                    <div
                      key={lang.code}
                      aria-disabled="true"
                      className="p-3.5 rounded-2xl border-2 border-slate-100 bg-slate-50/70 text-left opacity-70"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-bold text-slate-700 truncate">
                          {lang.name}
                        </span>
                        <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        Coming soon
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label
                  htmlFor="first-run-familiar-lang"
                  className="block text-sm font-bold text-slate-700"
                >
                  Show translations &amp; grammar tips in
                </label>
                <select
                  id="first-run-familiar-lang"
                  value={familiarLanguage}
                  onChange={(e) =>
                    setFamiliarLanguage(e.target.value as FamiliarLanguageCode)
                  }
                  className="w-full min-h-[50px] px-4 py-3 text-sm bg-white border-2 border-slate-200 focus:border-indigo-500 rounded-2xl text-slate-900 font-bold outline-none"
                >
                  {FAMILIAR_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                data-testid="onboarding-next-step-1"
                onClick={() => setStep(2)}
                className="btn-3d w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Continue</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Level & Daily Goal */}
        {step === 2 && (
          <div
            key="onboard-step-2"
            className="flex-1 flex flex-col justify-between gap-8 animate-step-enter"
          >
            <div className="space-y-6">
              <div className="space-y-1.5">
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 leading-tight">
                  How much Japanese do you know?
                </h1>
                <p className="text-sm sm:text-base text-slate-500">
                  We’ll personalize your path right away — you can change this anytime.
                </p>
              </div>

              <div className="space-y-2.5">
                {LEVEL_CHOICES.map((lvl) => {
                  const active = experienceStage === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      data-testid={`onboarding-level-${lvl.id}`}
                      onClick={() => setExperienceStage(lvl.id)}
                      className={`tactile-press w-full text-left p-4 rounded-2xl border-2 border-b-4 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        active
                          ? 'border-indigo-600 bg-indigo-50/70'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-sm sm:text-base font-extrabold text-slate-900">
                          {lvl.title}
                        </div>
                        <p className="text-xs sm:text-sm text-slate-500">
                          {lvl.description}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold shrink-0 ${
                          active ? 'text-indigo-700' : 'text-slate-400'
                        }`}
                      >
                        {lvl.unlockNote}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                <div className="text-sm font-bold text-slate-700">
                  Pick a comfortable daily goal
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {DAILY_GOALS.map((goal) => {
                    const active = dailyGoalXp === goal.xp;
                    return (
                      <button
                        key={goal.xp}
                        type="button"
                        onClick={() => setDailyGoalXp(goal.xp)}
                        className={`tactile-press p-3.5 rounded-2xl border-2 border-b-4 text-center cursor-pointer transition-colors ${
                          active
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-sm font-extrabold">{goal.label}</div>
                        <div className="text-xs font-mono-tabular text-slate-500 mt-0.5">
                          {goal.minutes}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                data-testid="onboarding-next-step-2"
                onClick={() => setStep(3)}
                className="btn-3d w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Continue</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Audio Check & Launch */}
        {step === 3 && (
          <div
            key="onboard-step-3"
            className="flex-1 flex flex-col justify-between gap-8 animate-step-enter"
          >
            <div className="space-y-6 my-auto">
              <div className="space-y-2 text-center">
                <div className="w-14 h-14 rounded-3xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <Sparkles className="w-7 h-7" />
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 leading-tight">
                  Your Japanese path is ready!
                </h1>
                <p className="text-sm sm:text-base text-slate-500 max-w-md mx-auto">
                  Test NAMI’s natural Japanese voice below, then jump straight into Lesson 1.
                </p>
              </div>

              <button
                type="button"
                onClick={handleTestVoice}
                className="btn-3d w-full p-5 rounded-3xl bg-indigo-50 hover:bg-indigo-100/80 border-2 border-indigo-200 border-b-4 text-left flex items-center justify-between gap-4 cursor-pointer"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xl sm:text-2xl font-extrabold text-indigo-950">
                    こんにちは！よろしく。
                  </div>
                  <div className="text-xs sm:text-sm text-indigo-700">
                    Konnichiwa! Yoroshiku. · “Hello! Nice to meet you.”
                  </div>
                </div>
                <span className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Volume2
                    className={`w-6 h-6 ${isTestingVoice ? 'animate-pulse text-amber-300' : ''}`}
                  />
                </span>
              </button>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-sm">
                <span className="text-slate-500 font-medium">
                  Starting plan
                </span>
                <span className="font-bold text-slate-900">
                  Japanese ·{' '}
                  {LEVEL_CHOICES.find((l) => l.id === experienceStage)?.title} ·{' '}
                  {dailyGoalXp} XP/day
                </span>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="button"
                data-testid="onboarding-finish-btn"
                onClick={() => handleFinish(true)}
                className="btn-3d w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Start My First Lesson</span>
                <ArrowRight className="w-5 h-5" />
              </button>

              <button
                type="button"
                data-testid="onboarding-explore-path-btn"
                onClick={() => handleFinish(false)}
                className="btn-3d w-full min-h-[48px] px-5 py-2.5 rounded-2xl bg-white hover:bg-slate-50 border-2 border-slate-200 border-b-4 text-slate-700 font-extrabold text-sm cursor-pointer"
              >
                Explore the Learning Path First
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
