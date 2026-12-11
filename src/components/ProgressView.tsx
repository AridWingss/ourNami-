import React, { useEffect, useMemo, useState } from 'react';
import { AuthUserSummary, LearnerProfile } from '../types/nami';
import { JAPANESE_UNITS } from '../data/languageCatalog';
import { getLearnerLevelInfo } from '../engine/learningEngine';
import { BadgeActionTarget } from '../engine/badgeEngine';
import { BadgesShowcase } from './BadgesShowcase';
import { KnowledgeProgressDrawer } from './KnowledgeProgressDrawer';
import {
  computeKnowledgeProgressSummary,
  createInitialSentenceKnowledge,
} from '../engine/sentenceFormationEngine';
import { loadSentenceKnowledge } from '../services/sentenceKnowledgeService';
import { LearnerSentenceKnowledgeProfile } from '../types/sentenceFormation';
import { speakTargetText } from '../utils/audioController';
import {
  Trash2,
  SlidersHorizontal,
  Flame,
  Zap,
  CheckCircle2,
  Award,
  Volume2,
  Cloud,
  LogOut,
  LogIn,
} from 'lucide-react';
import { NamiMascot } from './NamiMascot';
import { AnimatedNumber, SeigaihaWaveBackdrop } from './MotionPrimitives';
import { AbilityProfileSection } from './AbilityProfileSection';
import {
  AdaptiveAttentionTarget,
  LearnerIntelligenceProfile,
} from '../types/learningIntelligence';
import { createInitialLearnerIntelligence } from '../engine/learningIntelligenceEngine';
import {
  DailyGoalTier,
  LearnerGamificationState,
  WeeklyGoalTier,
} from '../types/gamification';
import { SubscriptionLifecycleAction } from '../engine/subscriptionEngine';
import { calculateLevelProgress } from '../engine/xpEconomyEngine';
import { GamificationHubView } from './gamification/GamificationHubView';

interface ProgressViewProps {
  profile: LearnerProfile;
  learnerIntelligence?: LearnerIntelligenceProfile;
  gamification: LearnerGamificationState;
  authUser?: AuthUserSummary | null;
  onOpenPreferences: () => void;
  onClearAllData: () => void;
  onSignOut?: () => void;
  onSignIn?: () => void;
  onNavigateAction?: (target: BadgeActionTarget) => void;
  onLaunchAdaptiveTarget?: (target: AdaptiveAttentionTarget) => void;
  onChangeDailyGoal: (tier: DailyGoalTier) => void;
  onChangeWeeklyGoal: (tier: WeeklyGoalTier) => void;
  onClaimQuest: (questId: string) => void;
  onPurchaseCosmetic: (cosmeticId: string) => void;
  onEquipCosmetic: (cosmeticId: string) => void;
  onToggleLeaderboardOptIn: (optedIn: boolean) => void;
  onSubscriptionAction: (action: SubscriptionLifecycleAction) => Promise<void> | void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  profile,
  learnerIntelligence,
  gamification,
  authUser,
  onOpenPreferences,
  onClearAllData,
  onSignOut,
  onSignIn,
  onNavigateAction,
  onLaunchAdaptiveTarget,
  onChangeDailyGoal,
  onChangeWeeklyGoal,
  onClaimQuest,
  onPurchaseCosmetic,
  onEquipCosmetic,
  onToggleLeaderboardOptIn,
  onSubscriptionAction,
}) => {
  const effectiveIntelligence = useMemo(
    () => learnerIntelligence || createInitialLearnerIntelligence(profile),
    [learnerIntelligence, profile]
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const levelInfo = calculateLevelProgress(
    Math.max(profile.totalXp || 0, gamification.totalXp || 0)
  );
  const completedCount = (profile.completedUnitIds || []).length;
  const masteredWordsCount = (profile.masteredWordIds || []).length;
  const isCloudAccount = Boolean(authUser && !authUser.isGuest);
  const uid = authUser?.uid || 'guest';

  const [sentenceKnowledge, setSentenceKnowledge] =
    useState<LearnerSentenceKnowledgeProfile>(() =>
      createInitialSentenceKnowledge(profile)
    );

  useEffect(() => {
    let mounted = true;
    const fallback = createInitialSentenceKnowledge(profile);
    loadSentenceKnowledge(uid, profile, fallback).then((loaded) => {
      if (mounted) setSentenceKnowledge(loaded);
    });
    return () => {
      mounted = false;
    };
  }, [uid, profile.completedUnitIds?.length, profile.sentenceDrillsCompleted]);

  const knowledgeSummary = useMemo(
    () => computeKnowledgeProgressSummary(profile, sentenceKnowledge),
    [profile, sentenceKnowledge]
  );

  const avatarFrameClass =
    gamification.wallet.equippedCosmetics.avatar_frame === 'frame-sakura-bloom'
      ? 'border-rose-400 ring-2 ring-rose-200'
      : gamification.wallet.equippedCosmetics.avatar_frame === 'frame-gold-kintsugi'
      ? 'border-amber-500 ring-2 ring-amber-200'
      : gamification.wallet.equippedCosmetics.avatar_frame === 'frame-indigo-wave'
      ? 'border-indigo-500 ring-2 ring-indigo-200'
      : 'border-indigo-200';

  return (
    <div className="max-w-[960px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-8">
      {/* Open Flagship Profile Header */}
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div
            className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-indigo-50 border-2 ${avatarFrameClass} text-indigo-700 font-display font-extrabold text-xl flex items-center justify-center shrink-0 overflow-hidden`}
          >
            {isCloudAccount && authUser?.photoURL ? (
              <img
                src={authUser.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : isCloudAccount ? (
              (authUser?.displayName?.[0] || 'N').toUpperCase()
            ) : (
              'G'
            )}
          </div>

          <div className="min-w-0 space-y-0.5">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight truncate">
              {isCloudAccount ? authUser?.displayName : 'Your Profile'}
            </h1>
            <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 text-xs sm:text-sm font-semibold text-slate-500">
              <span className="text-indigo-700 font-extrabold">
                Level {levelInfo.level} · {levelInfo.rankTitle}
              </span>
              <span className="hidden sm:inline text-slate-300">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                <Cloud className="w-3.5 h-3.5" />
                <span>{isCloudAccount ? 'Cloud Synced' : 'Guest Mode'}</span>
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenPreferences}
          className="tactile-press min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 bg-white border border-slate-200/90 shadow-xs rounded-xl hover:bg-slate-50 cursor-pointer shrink-0"
        >
          <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
          <span>Settings</span>
        </button>
      </header>

      {/* Flagship Unified Gamification, Mastery, Rewards, Leaderboard & Plans Hub */}
      <GamificationHubView
        gamification={gamification}
        userId={uid}
        displayName={isCloudAccount ? authUser?.displayName || 'Nami Learner' : 'Guest Learner'}
        masteredWordsCount={masteredWordsCount}
        unitsCompletedCount={completedCount}
        onChangeDailyGoal={onChangeDailyGoal}
        onChangeWeeklyGoal={onChangeWeeklyGoal}
        onClaimQuest={onClaimQuest}
        onPurchaseCosmetic={onPurchaseCosmetic}
        onEquipCosmetic={onEquipCosmetic}
        onToggleLeaderboardOptIn={onToggleLeaderboardOptIn}
        onSubscriptionAction={onSubscriptionAction}
        onOpenPractice={() => onNavigateAction?.('review')}
      />

      {/* Focused Curriculum Coverage Strip (Words & Units — XP & Streak live in the Activity Hub above) */}
      <section aria-label="Curriculum coverage" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="surface-card rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>Words Learned</span>
            </div>
            <div className="text-xl font-extrabold font-mono-tabular text-slate-900 leading-none">
              {masteredWordsCount}
              <span className="text-sm text-slate-400">
                /{JAPANESE_UNITS.reduce((sum, u) => sum + u.wordsTaught.length, 0)}
              </span>
            </div>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-500 transition-all duration-500"
              style={{
                width: `${Math.min(
                  100,
                  Math.round(
                    (masteredWordsCount /
                      Math.max(
                        1,
                        JAPANESE_UNITS.reduce(
                          (sum, u) => sum + u.wordsTaught.length,
                          0
                        )
                      )) *
                      100
                  )
                )}%`,
              }}
            />
          </div>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <Award className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Units Completed</span>
            </div>
            <div className="text-xl font-extrabold font-mono-tabular text-slate-900 leading-none">
              {completedCount}
              <span className="text-sm text-slate-400">
                /{JAPANESE_UNITS.length}
              </span>
            </div>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-amber-400 transition-all duration-500"
              style={{
                width: `${Math.min(
                  100,
                  Math.round((completedCount / JAPANESE_UNITS.length) * 100)
                )}%`,
              }}
            />
          </div>
        </div>
      </section>

      {/* 1a. Shared Adaptive Learning Intelligence: 9-Skill Ability Profile & Memory Insights */}
      <AbilityProfileSection
        profile={profile}
        intelligence={effectiveIntelligence}
        onLaunchAdaptiveTarget={onLaunchAdaptiveTarget}
      />

      {/* 1b. Open Milestone Badges Showcase (Full Readable Cards on All Devices) */}
      <BadgesShowcase profile={profile} onNavigateAction={onNavigateAction} />

      {/* 1c. Adaptive Sentence Discovery & Expression Knowledge Map */}
      <KnowledgeProgressDrawer
        summary={knowledgeSummary}
        knowledge={sentenceKnowledge}
        embedded
      />

      {/* 2. Japanese Units & Quick Audio Review */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
            Japanese Units &amp; Audio Review
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Tap any word or unit button to hear native Japanese pronunciation.
          </p>
        </div>

        <div className="surface-card rounded-3xl divide-y divide-slate-100 px-4 sm:px-6">
          {JAPANESE_UNITS.map((u) => {
            const isDone = (profile.completedUnitIds || []).includes(u.id);
            const savedStep = profile.unitStepProgress?.[u.id] || 0;
            return (
              <div
                key={u.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-base font-extrabold text-slate-900">
                      Unit {u.unitNumber}: {u.title}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        speakTargetText({
                          text: u.wordsTaught.map((w) => w.japanese).join('、'),
                          languageCode: 'ja',
                          rate: 1.0,
                          forceReplay: true,
                        })
                      }
                      className="btn-3d px-2.5 py-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Hear Unit</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {u.wordsTaught.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() =>
                          speakTargetText({
                            text: w.japanese,
                            languageCode: 'ja',
                            rate: 1.0,
                            forceReplay: true,
                          })
                        }
                        className="btn-3d px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Volume2 className="w-3 h-3 text-indigo-600" />
                        <span>{w.japanese}</span>
                        <span className="text-[11px] text-slate-500">
                          ({w.english})
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <span
                  className={`self-start sm:self-center text-xs font-mono-tabular font-extrabold shrink-0 ${
                    isDone
                      ? 'text-emerald-700'
                      : savedStep > 0
                      ? 'text-indigo-700'
                      : 'text-slate-400'
                  }`}
                >
                  {isDone
                    ? 'Completed ✓'
                    : savedStep > 0
                    ? `Step ${savedStep + 1}/${u.steps.length}`
                    : 'Ready'}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Account & Cloud Sync Management */}
      <section
        data-testid="profile-account-card"
        className="surface-card rounded-3xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h2 className="font-display text-lg font-extrabold text-slate-900">
              {isCloudAccount ? authUser?.displayName : 'Guest Preview Account'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              {isCloudAccount
                ? `${authUser?.email} · Your XP, streaks, and badges are saved privately to your cloud account.`
                : 'Sign in with Google to save your XP, streaks, and Milestone Badges across devices.'}
            </p>
          </div>

          <div className="shrink-0">
            {isCloudAccount && onSignOut ? (
              <button
                type="button"
                data-testid="profile-signout-btn"
                onClick={onSignOut}
                className="btn-3d min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2 text-xs sm:text-sm font-extrabold text-slate-800 bg-slate-100 hover:bg-slate-200 border-b-3 border-slate-300 rounded-2xl cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            ) : (
              onSignIn && (
                <button
                  type="button"
                  data-testid="profile-signin-btn"
                  onClick={onSignIn}
                  className="btn-3d btn-shimmer min-h-[46px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2 text-xs sm:text-sm font-extrabold text-white bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 rounded-2xl cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign In with Google</span>
                </button>
              )
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Want a fresh start on your units and badges? Resetting only clears
            your own progress.
          </p>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="btn-3d self-start sm:self-auto min-h-[42px] inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-extrabold text-red-700 bg-red-50 hover:bg-red-100 border-2 border-red-200 rounded-xl cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset Progress</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  onClearAllData();
                }}
                className="btn-3d min-h-[42px] px-4 py-1.5 text-xs font-extrabold text-white bg-red-600 hover:bg-red-700 rounded-xl cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[42px] px-3 py-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
