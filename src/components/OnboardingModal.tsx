import React, { useEffect, useState } from 'react';
import {
  LearnerProfile,
  FamiliarLanguageCode,
  ExperienceStage,
} from '../types/nami';
import { FAMILIAR_LANGUAGES } from '../data/languageCatalog';
import { applyPlacementStageToProfile } from '../engine/accountEngine';
import { X, Check, Volume2 } from 'lucide-react';
import { speakTargetText } from '../utils/audioController';

interface OnboardingModalProps {
  profile: LearnerProfile;
  isOpen: boolean;
  onSaveProfile: (updated: LearnerProfile) => void;
  onClose?: () => void;
}

const EXPERIENCE_STAGES: Array<{
  id: ExperienceStage;
  title: string;
  description: string;
  complexity: number;
}> = [
  {
    id: 'complete_beginner',
    title: 'Brand New to Japanese',
    description: 'Learn 1 word at a time from zero.',
    complexity: 1,
  },
  {
    id: 'some_familiarity',
    title: 'Know a Few Words',
    description: 'Practice greetings and short phrases.',
    complexity: 2,
  },
  {
    id: 'conversational_foundation',
    title: 'Everyday Phrases',
    description: 'Practice ordering and asking directions.',
    complexity: 3,
  },
  {
    id: 'natural_refinement',
    title: 'Natural Conversation',
    description: 'Practice speaking at natural speed.',
    complexity: 4,
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  profile,
  isOpen,
  onSaveProfile,
  onClose,
}) => {
  const [familiarLanguage, setFamiliarLanguage] =
    useState<FamiliarLanguageCode>(profile.familiarLanguage);
  const [experienceStage, setExperienceStage] = useState<ExperienceStage>(
    profile.experienceStage
  );
  const [dailyGoalXp, setDailyGoalXp] = useState<number>(
    profile.dailyGoalXp || 50
  );

  useEffect(() => {
    if (isOpen) {
      setFamiliarLanguage(profile.familiarLanguage || 'en');
      setExperienceStage(profile.experienceStage || 'complete_beginner');
      setDailyGoalXp(profile.dailyGoalXp || 50);
    }
  }, [isOpen, profile.familiarLanguage, profile.experienceStage, profile.dailyGoalXp]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = applyPlacementStageToProfile(profile, {
      familiarLanguage,
      experienceStage,
      dailyGoalXp,
      targetLanguage: 'ja',
    });

    onSaveProfile(updated);
    onClose?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => onClose?.()}
    >
      <div
        className="animate-sheet-up sm:animate-pop-spring bg-white border-t-2 sm:border-2 border-slate-200 rounded-t-3xl sm:rounded-3xl max-w-lg w-full p-5 sm:p-6 pb-safe shadow-2xl max-h-[90dvh] overflow-y-auto no-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 mx-auto -mt-1 mb-3"
          aria-hidden="true"
        />
        <div className="flex items-center justify-between gap-4 pb-3.5 sm:pb-4 border-b border-slate-200">
          <h2
            id="onboarding-title"
            className="text-lg sm:text-xl font-extrabold text-slate-900 font-display"
          >
            Learning Settings
          </h2>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="min-h-[38px] min-w-[38px] p-2 text-slate-500 hover:text-slate-900 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5 pt-4 pb-2 sm:pb-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label
                htmlFor="familiar-lang-select"
                className="block text-xs font-bold text-slate-700 mb-1"
              >
                Your Language
              </label>
              <select
                id="familiar-lang-select"
                value={familiarLanguage}
                onChange={(e) =>
                  setFamiliarLanguage(e.target.value as FamiliarLanguageCode)
                }
                className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-bold"
              >
                {FAMILIAR_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() =>
                speakTargetText({
                  text: 'こんにちは！',
                  languageCode: 'ja',
                  rate: 1.0,
                  forceReplay: true,
                })
              }
              className="tactile-press min-h-[42px] w-full px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <Volume2 className="w-4 h-4 text-indigo-600" />
              <span>Test Voice</span>
            </button>
          </div>

          <div>
            <span className="block text-xs font-bold text-slate-700 mb-2">
              Your Level
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {EXPERIENCE_STAGES.map((stage) => {
                const active = experienceStage === stage.id;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => setExperienceStage(stage.id)}
                    className={`text-left p-3 rounded-2xl border-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-indigo-600 bg-indigo-50/70 text-slate-900'
                        : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">
                        {stage.title}
                      </span>
                      {active && (
                        <Check className="w-4 h-4 text-indigo-600 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {stage.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="daily-goal-select"
              className="block text-xs font-bold text-slate-700 mb-1"
            >
              Daily XP Goal
            </label>
            <select
              id="daily-goal-select"
              value={dailyGoalXp}
              onChange={(e) => setDailyGoalXp(Number(e.target.value))}
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-bold"
            >
              <option value={30}>30 XP (Casual)</option>
              <option value={50}>50 XP (Regular)</option>
              <option value={100}>100 XP (Serious)</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              className="tactile-press px-5 py-2.5 text-xs sm:text-sm font-extrabold text-slate-950 bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 rounded-xl cursor-pointer"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
