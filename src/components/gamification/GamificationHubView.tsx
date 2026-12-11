import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  Gift,
  Lock,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  COSMETIC_CATALOG,
  DAILY_GOAL_PRESETS,
  STREAK_CONFIG,
  SUBSCRIPTION_PLANS,
  WEEKLY_GOAL_PRESETS,
} from '../../config/gamificationConfig';
import {
  AchievementCategory,
  BillingInterval,
  DailyGoalTier,
  LeaderboardEntry,
  LeaderboardViewMode,
  LearnerGamificationState,
  MasterySkillId,
  SubscriptionTierId,
  WeeklyGoalTier,
} from '../../types/gamification';
import {
  ALL_MASTERY_SKILL_IDS,
  getDueRevisionItems,
} from '../../engine/masteryEngine';
import {
  buildWeeklyLeaderboard,
  computeAdaptiveGoalRecommendation,
  evaluateAllAchievements,
  getLocalDateKey,
  getMonthlyMilestoneProgress,
  getWeeklyGoalProgress,
  shiftDateKey,
} from '../../engine/progressionEngine';
import {
  computeGamificationAnalytics,
  resetAiUsagePeriodsIfNeeded,
  resolveEffectiveTier,
  SubscriptionLifecycleAction,
} from '../../engine/subscriptionEngine';
import {
  calculateLevelProgress,
  getRankTitleForLevel,
} from '../../engine/xpEconomyEngine';
import { syncLeaderboardWithServer } from '../../services/gamificationService';
import { speakTargetText } from '../../utils/audioController';
import { AnimatedNumber } from '../MotionPrimitives';

export type HubSectionTab =
  | 'overview'
  | 'mastery'
  | 'rewards'
  | 'leaderboard'
  | 'plans';

interface GamificationHubViewProps {
  gamification: LearnerGamificationState;
  userId: string;
  displayName: string;
  masteredWordsCount: number;
  unitsCompletedCount: number;
  initialTab?: HubSectionTab;
  onChangeDailyGoal: (tier: DailyGoalTier) => void;
  onChangeWeeklyGoal: (tier: WeeklyGoalTier) => void;
  onClaimQuest: (questId: string) => void;
  onPurchaseCosmetic: (cosmeticId: string) => void;
  onEquipCosmetic: (cosmeticId: string) => void;
  onToggleLeaderboardOptIn: (optedIn: boolean) => void;
  onSubscriptionAction: (action: SubscriptionLifecycleAction) => Promise<void> | void;
  onOpenPractice: () => void;
}

const ACHIEVEMENT_CATEGORIES: Array<{
  id: 'all' | AchievementCategory;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'consistency', label: 'Consistency' },
  { id: 'vocabulary', label: 'Vocabulary' },
  { id: 'grammar', label: 'Grammar' },
  { id: 'listening', label: 'Listening' },
  { id: 'reading', label: 'Reading' },
  { id: 'sentence_formation', label: 'Sentence' },
  { id: 'speaking', label: 'Speaking' },
  { id: 'communication', label: 'Conversation' },
  { id: 'curriculum', label: 'Curriculum' },
  { id: 'mastery', label: 'Mastery' },
];

export const GamificationHubView: React.FC<GamificationHubViewProps> = ({
  gamification,
  userId,
  displayName,
  masteredWordsCount,
  unitsCompletedCount,
  initialTab = 'overview',
  onChangeDailyGoal,
  onChangeWeeklyGoal,
  onClaimQuest,
  onPurchaseCosmetic,
  onEquipCosmetic,
  onToggleLeaderboardOptIn,
  onSubscriptionAction,
  onOpenPractice,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<HubSectionTab>(initialTab);
  const [expandedSkillId, setExpandedSkillId] = useState<MasterySkillId | null>(
    'vocabulary'
  );
  const [selectedAchCategory, setSelectedAchCategory] = useState<
    'all' | AchievementCategory
  >('all');
  const [leaderboardMode, setLeaderboardMode] =
    useState<LeaderboardViewMode>('weekly_xp');
  const [serverPeers, setServerPeers] = useState<LeaderboardEntry[]>([]);
  const [billingInterval, setBillingInterval] =
    useState<BillingInterval>(gamification.subscription.billingInterval || 'monthly');
  const [subBusy, setSubBusy] = useState<boolean>(false);
  const [shopNotice, setShopNotice] = useState<string | null>(null);

  const todayDateKey = useMemo(
    () => getLocalDateKey(new Date(), gamification.streak.timezone),
    [gamification.streak.timezone]
  );

  const levelInfo = useMemo(
    () => calculateLevelProgress(gamification.totalXp),
    [gamification.totalXp]
  );
  const rankInfo = useMemo(
    () => getRankTitleForLevel(levelInfo.level),
    [levelInfo.level]
  );

  const todayRecord = gamification.goals.dailyHistory[todayDateKey];
  const todayXp = todayRecord?.xpEarned || 0;
  const dailyPct = Math.min(
    100,
    Math.round((todayXp / Math.max(1, gamification.goals.dailyXpTarget)) * 100)
  );

  const weeklyProgress = useMemo(
    () => getWeeklyGoalProgress(gamification.goals, todayDateKey),
    [gamification.goals, todayDateKey]
  );

  const monthlyProgress = useMemo(
    () =>
      getMonthlyMilestoneProgress(
        gamification.goals,
        todayDateKey,
        unitsCompletedCount
      ),
    [gamification.goals, todayDateKey, unitsCompletedCount]
  );

  const adaptiveGoalRec = useMemo(
    () =>
      computeAdaptiveGoalRecommendation(
        gamification.goals.dailyHistory,
        todayDateKey
      ),
    [gamification.goals.dailyHistory, todayDateKey]
  );

  const achievements = useMemo(
    () => evaluateAllAchievements(gamification, masteredWordsCount),
    [gamification, masteredWordsCount]
  );

  const filteredAchievements = useMemo(
    () =>
      selectedAchCategory === 'all'
        ? achievements
        : achievements.filter((a) => a.category === selectedAchCategory),
    [achievements, selectedAchCategory]
  );

  const dueRevisions = useMemo(
    () => getDueRevisionItems(gamification.revisionItems),
    [gamification.revisionItems]
  );

  const allRevisions = useMemo(
    () =>
      Object.values(gamification.revisionItems).sort(
        (a, b) => a.recallConfidence - b.recallConfidence
      ),
    [gamification.revisionItems]
  );

  const effectiveTier = useMemo(
    () => resolveEffectiveTier(gamification.subscription),
    [gamification.subscription]
  );

  const activePlan = SUBSCRIPTION_PLANS[effectiveTier];
  const aiSynced = useMemo(
    () => resetAiUsagePeriodsIfNeeded(gamification.aiUsage, todayDateKey),
    [gamification.aiUsage, todayDateKey]
  );

  const analytics = useMemo(
    () => computeGamificationAnalytics(gamification),
    [gamification]
  );

  // Sync leaderboard with server when leaderboard tab is active
  useEffect(() => {
    if (activeSubTab !== 'leaderboard') return;
    let mounted = true;
    syncLeaderboardWithServer({
      userId,
      displayName,
      optedIn: gamification.leaderboardPrefs.optedIn,
      weeklyXp: weeklyProgress.xpEarned,
      activeDaysThisWeek: weeklyProgress.activeDays,
      currentStreak: gamification.streak.currentStreakDays,
      level: levelInfo.level,
      avatarFrameId: gamification.wallet.equippedCosmetics.avatar_frame,
      todayDateKey,
      viewMode: leaderboardMode,
    }).then((res) => {
      if (mounted && res?.entries) {
        setServerPeers(res.entries);
      }
    });
    return () => {
      mounted = false;
    };
  }, [
    activeSubTab,
    userId,
    displayName,
    gamification.leaderboardPrefs.optedIn,
    weeklyProgress.xpEarned,
    weeklyProgress.activeDays,
    gamification.streak.currentStreakDays,
    levelInfo.level,
    gamification.wallet.equippedCosmetics.avatar_frame,
    todayDateKey,
    leaderboardMode,
  ]);

  const leaderboardData = useMemo(
    () =>
      buildWeeklyLeaderboard({
        state: gamification,
        userId,
        displayName,
        todayDateKey,
        peerEntries: serverPeers,
        viewMode: leaderboardMode,
      }),
    [gamification, userId, displayName, todayDateKey, serverPeers, leaderboardMode]
  );

  const last14Days = useMemo(
    () =>
      Array.from({ length: 14 }, (_, idx) => {
        const key = shiftDateKey(todayDateKey, -(13 - idx));
        const rec = gamification.goals.dailyHistory[key];
        const isFrozen = gamification.streak.frozenDateKeys.includes(key);
        return {
          dateKey: key,
          dayNum: key.slice(8),
          xp: rec?.xpEarned || 0,
          active: (rec?.qualifyingActivities || 0) > 0,
          goalMet: Boolean(rec?.dailyGoalMet),
          isFrozen,
          isToday: key === todayDateKey,
        };
      }),
    [todayDateKey, gamification.goals.dailyHistory, gamification.streak.frozenDateKeys]
  );

  const handlePlanTransition = async (action: SubscriptionLifecycleAction) => {
    setSubBusy(true);
    try {
      await onSubscriptionAction(action);
    } finally {
      setSubBusy(false);
    }
  };

  const themeAccentHeader =
    gamification.wallet.equippedCosmetics.profile_theme === 'theme-kyoto-mist'
      ? 'bg-gradient-to-br from-emerald-700 via-emerald-700 to-teal-900 border-emerald-950'
      : gamification.wallet.equippedCosmetics.profile_theme === 'theme-tokyo-dusk'
      ? 'bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 border-slate-950'
      : 'bg-gradient-to-br from-indigo-600 via-indigo-600 to-indigo-800 border-indigo-900';

  const SUB_TABS: Array<{
    id: HubSectionTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Goals & Quests', icon: Target },
    { id: 'mastery', label: 'Skill Mastery', icon: TrendingUp },
    { id: 'rewards', label: 'Badges & Shop', icon: Coins },
    { id: 'leaderboard', label: 'Leaderboard', icon: Users },
    { id: 'plans', label: 'Plans & AI', icon: Crown },
  ];

  return (
    <div data-testid="gamification-hub" className="space-y-6">
      {/* 1. Unified 100-Level Activity Banner + Quick Wallet Strip */}
      <section
        aria-label="Activity level and Nami Coins"
        className={`rounded-3xl ${themeAccentHeader} border-b-4 p-5 sm:p-6 text-white space-y-4 shadow-sm`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-semibold text-white/80">
              Activity Level {levelInfo.level} of {levelInfo.maxLevel} ·{' '}
              {activePlan.name}
            </div>
            <div className="font-display text-2xl font-extrabold text-white tracking-tight">
              {rankInfo.title}{' '}
              <span className="font-jp text-base font-bold text-white/85">
                {rankInfo.japanese} ({rankInfo.romaji})
              </span>
            </div>
            <p className="text-xs text-white/80">
              Activity XP tracks your study effort and consistency. Language
              proficiency is measured separately in Skill Mastery.
            </p>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/75">
                Nami Coins
              </div>
              <div
                data-testid="hub-coin-balance"
                className="font-mono-tabular text-xl font-extrabold text-amber-300 inline-flex items-center gap-1.5"
              >
                <Coins className="w-4 h-4" />
                <AnimatedNumber value={gamification.wallet.balance} />
              </div>
            </div>
            <div className="h-9 w-px bg-white/20" aria-hidden="true" />
            <div className="text-right">
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/75">
                Next Level
              </div>
              <div className="font-mono-tabular text-sm font-extrabold text-emerald-300">
                {levelInfo.isMaxLevel
                  ? 'Max Level 100'
                  : `${levelInfo.xpIntoCurrentLevel} / ${levelInfo.xpNeededForNextLevel} XP`}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="h-3 w-full rounded-full bg-black/25 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-500"
              style={{ width: `${Math.max(5, levelInfo.progressPercent)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-semibold text-white/80 font-mono-tabular">
            <span>Total XP: {levelInfo.totalXp}</span>
            <span>
              {levelInfo.isMaxLevel
                ? 'Centurion rank achieved'
                : `${levelInfo.xpRemainingToNextLevel} XP to Level ${levelInfo.level + 1}`}
            </span>
          </div>
        </div>
      </section>

      {/* 2. Clean 5-Section Navigation Bar */}
      <div
        role="tablist"
        aria-label="Progression and subscription sections"
        className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-200"
      >
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`hub-tab-${tab.id}`}
              onClick={() => setActiveSubTab(tab.id)}
              className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: GOALS, STREAK & QUESTS ==================== */}
      {activeSubTab === 'overview' && (
        <div className="space-y-6">
          {/* Adaptive Daily, Weekly & Monthly Goals */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Daily Goal Card */}
            <div className="surface-card rounded-3xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-extrabold text-slate-900">
                    Daily Goal
                  </h3>
                  <p className="text-xs text-slate-500">
                    +10 Bonus XP &amp; +5 Coins on completion
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-extrabold text-emerald-700">
                  {todayXp}/{gamification.goals.dailyXpTarget} XP
                </span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${Math.max(4, dailyPct)}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(['relaxed', 'regular', 'intensive'] as DailyGoalTier[]).map(
                  (tier) => {
                    const preset = DAILY_GOAL_PRESETS[tier];
                    const selected = gamification.goals.dailyTier === tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        data-testid={`daily-goal-${tier}`}
                        onClick={() => onChangeDailyGoal(tier)}
                        className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-center cursor-pointer transition-colors ${
                          selected
                            ? 'bg-indigo-50 border-indigo-500 text-indigo-800 font-extrabold'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 font-bold'
                        }`}
                      >
                        <div className="text-[11px] leading-tight">
                          {preset.label}
                        </div>
                        <div className="font-mono-tabular text-[11px] opacity-80">
                          {preset.xpTarget} XP
                        </div>
                      </button>
                    );
                  }
                )}
              </div>

              {adaptiveGoalRec.recommendedDailyTier !==
                gamification.goals.dailyTier && (
                <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200 p-3 space-y-2">
                  <p className="text-xs text-indigo-900 leading-relaxed">
                    <span className="font-extrabold">Adaptive suggestion: </span>
                    {adaptiveGoalRec.reason}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDailyGoal(adaptiveGoalRec.recommendedDailyTier)
                    }
                    className="text-xs font-extrabold text-indigo-700 hover:text-indigo-900 underline cursor-pointer"
                  >
                    Switch to {DAILY_GOAL_PRESETS[adaptiveGoalRec.recommendedDailyTier].label} (
                    {adaptiveGoalRec.recommendedDailyXp} XP)
                  </button>
                </div>
              )}
            </div>

            {/* Weekly Goal Card */}
            <div className="surface-card rounded-3xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-extrabold text-slate-900">
                    Weekly Goal
                  </h3>
                  <p className="text-xs text-slate-500">
                    {weeklyProgress.weekKey} · +20 Coins on completion
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-extrabold text-indigo-700">
                  {weeklyProgress.xpEarned}/{weeklyProgress.xpTarget} XP
                </span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-500"
                  style={{ width: `${Math.max(4, weeklyProgress.percent)}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(['starter', 'regular', 'advanced'] as WeeklyGoalTier[]).map(
                  (tier) => {
                    const preset = WEEKLY_GOAL_PRESETS[tier];
                    const selected = gamification.goals.weeklyTier === tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        data-testid={`weekly-goal-${tier}`}
                        onClick={() => onChangeWeeklyGoal(tier)}
                        className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-center cursor-pointer transition-colors ${
                          selected
                            ? 'bg-indigo-50 border-indigo-500 text-indigo-800 font-extrabold'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 font-bold'
                        }`}
                      >
                        <div className="text-[11px] leading-tight">
                          {preset.label}
                        </div>
                        <div className="font-mono-tabular text-[11px] opacity-80">
                          {preset.xpTarget} XP
                        </div>
                      </button>
                    );
                  }
                )}
              </div>

              <div className="text-xs text-slate-500 font-semibold">
                Active days this week:{' '}
                <span className="font-mono-tabular text-slate-900 font-extrabold">
                  {weeklyProgress.activeDays} / 7
                </span>
              </div>
            </div>

            {/* Monthly Milestone Card */}
            <div className="surface-card rounded-3xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-extrabold text-slate-900">
                    Monthly Milestone
                  </h3>
                  <p className="text-xs text-slate-500">
                    {monthlyProgress.monthKey} · Consistency &amp; Units
                  </p>
                </div>
                <span className="font-mono-tabular text-sm font-extrabold text-amber-700">
                  {monthlyProgress.percent}%
                </span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all duration-500"
                  style={{ width: `${Math.max(4, monthlyProgress.percent)}%` }}
                />
              </div>

              <div className="space-y-2 text-xs font-semibold text-slate-600">
                <div className="flex items-center justify-between">
                  <span>Active study days</span>
                  <span className="font-mono-tabular text-slate-900 font-extrabold">
                    {monthlyProgress.activeDays}/{monthlyProgress.activeDaysTarget}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Monthly XP</span>
                  <span className="font-mono-tabular text-slate-900 font-extrabold">
                    {monthlyProgress.xpEarned}/{monthlyProgress.xpTarget} XP
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Units completed</span>
                  <span className="font-mono-tabular text-slate-900 font-extrabold">
                    {monthlyProgress.unitsCompleted}/{monthlyProgress.unitsTarget}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Local-Calendar Streak & 14-Day History */}
          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Flame className="w-5 h-5 text-amber-500 fill-amber-500" />
                  <h3 className="font-display text-lg font-extrabold text-slate-900">
                    {gamification.streak.currentStreakDays}-Day Local Streak
                  </h3>
                </div>
                <p className="text-xs text-slate-500">
                  Tracked in your local timezone ({gamification.streak.timezone}) ·
                  Counts only qualifying learning activities · Longest:{' '}
                  <span className="font-mono-tabular font-extrabold text-slate-700">
                    {gamification.streak.longestStreakDays} days
                  </span>
                </p>
              </div>

              <div className="text-xs font-bold text-sky-800 bg-sky-50 border border-sky-200 rounded-2xl px-3.5 py-2 shrink-0">
                Free Streak Freezes:{' '}
                <span className="font-mono-tabular font-extrabold">
                  {gamification.streak.freezesAvailable}/
                  {gamification.streak.maxFreezes}
                </span>{' '}
                <span className="font-normal text-sky-700">
                  (earned every 7 active days, never sold)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-7 sm:grid-cols-14 gap-1.5">
              {last14Days.map((day) => (
                <div
                  key={day.dateKey}
                  title={`${day.dateKey}: ${day.xp} XP${day.isFrozen ? ' (Freeze used)' : ''}`}
                  className={`rounded-xl py-2 text-center border transition-colors ${
                    day.active
                      ? 'bg-amber-400/90 border-amber-500 text-amber-950 font-extrabold'
                      : day.isFrozen
                      ? 'bg-sky-100 border-sky-300 text-sky-900 font-bold'
                      : day.isToday
                      ? 'bg-indigo-50 border-indigo-400 text-indigo-800 font-extrabold'
                      : 'bg-slate-50 border-slate-200 text-slate-400 font-semibold'
                  }`}
                >
                  <div className="text-[11px] font-mono-tabular">{day.dayNum}</div>
                  <div className="text-[10px] mt-0.5">
                    {day.active ? '✓' : day.isFrozen ? '❄' : '·'}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="font-bold text-slate-500">Milestones:</span>
              {STREAK_CONFIG.milestones.map((m) => {
                const hit = gamification.streak.unlockedMilestones.includes(m);
                return (
                  <span
                    key={m}
                    className={`font-mono-tabular px-2 py-0.5 rounded-lg border text-[11px] font-extrabold ${
                      hit
                        ? 'bg-amber-50 border-amber-300 text-amber-800'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                    }`}
                  >
                    {m}d {hit ? '✓' : ''}
                  </span>
                );
              })}
            </div>
          </section>

          {/* Active Daily, Weekly & Special Quests */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  Active Quests &amp; Missions
                </h3>
                <p className="text-xs text-slate-500">
                  100% completable on Free tier — distinct exercises required so
                  real learning always beats trivial repetition.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {gamification.quests.map((quest) => {
                const pct = Math.min(
                  100,
                  Math.round((quest.progress / Math.max(1, quest.target)) * 100)
                );
                return (
                  <div
                    key={quest.id}
                    data-testid={`quest-card-${quest.cadence}`}
                    className="surface-card rounded-2xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
                          {quest.cadence} Quest
                        </span>
                        <span className="font-mono-tabular text-xs font-extrabold text-amber-700">
                          +{quest.xpReward} XP · +{quest.coinReward} Coins
                        </span>
                      </div>
                      <div className="font-display text-sm font-extrabold text-slate-900">
                        {quest.title}
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {quest.description}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-mono-tabular font-bold text-slate-600">
                        <span>
                          {quest.progress} / {quest.target}
                        </span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            quest.completed ? 'bg-emerald-500' : 'bg-indigo-500'
                          }`}
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                      {quest.completed && !quest.rewardClaimed ? (
                        <button
                          type="button"
                          data-testid={`claim-quest-${quest.id}`}
                          onClick={() => onClaimQuest(quest.id)}
                          className="btn-3d w-full min-h-[40px] px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 border-b-3 border-emerald-700 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Gift className="w-4 h-4" />
                          <span>Claim Quest Reward</span>
                        </button>
                      ) : quest.rewardClaimed ? (
                        <div className="text-xs font-extrabold text-emerald-700 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Reward claimed</span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 2: INDEPENDENT 8-SKILL MASTERY & SRS ==================== */}
      {activeSubTab === 'mastery' && (
        <div className="space-y-6">
          <div className="surface-card rounded-3xl p-5 sm:p-6 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  Independent 8-Skill Mastery
                </h3>
                <p className="text-xs text-slate-500">
                  Calculated strictly from demonstrated learning evidence (assisted
                  vs. independent attempts and delayed recall) — never inflated by
                  XP, streaks, or screen time.
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Demonstrated Average
                </div>
                <div className="font-mono-tabular text-2xl font-extrabold text-indigo-700">
                  {gamification.mastery.overallDemonstratedScore !== null
                    ? `${gamification.mastery.overallDemonstratedScore}%`
                    : 'Not enough evidence'}
                </div>
              </div>
            </div>
          </div>

          {/* 8 Skill Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ALL_MASTERY_SKILL_IDS.map((skillId) => {
              const summary = gamification.mastery.summaries[skillId];
              const isExpanded = expandedSkillId === skillId;
              return (
                <div
                  key={skillId}
                  data-testid={`mastery-skill-${skillId}`}
                  className="surface-card rounded-3xl p-5 space-y-3"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedSkillId(isExpanded ? null : skillId)
                    }
                    className="w-full text-left flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-display text-base font-extrabold text-slate-900">
                        {summary.label}{' '}
                        <span className="text-xs font-bold text-slate-500">
                          {summary.japaneseLabel} ({summary.romajiLabel})
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-500">
                        {summary.totalEvidenceCount} evidence checks ·{' '}
                        {summary.independentEvidenceCount} independent ·{' '}
                        {summary.assistedEvidenceCount} assisted
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono-tabular text-lg font-extrabold text-slate-900">
                        {summary.hasEnoughEvidence && summary.score !== null
                          ? `${summary.score}%`
                          : '—'}
                      </div>
                      <div
                        className={`text-[11px] font-extrabold ${
                          summary.band === 'mastered'
                            ? 'text-emerald-700'
                            : summary.band === 'strong'
                            ? 'text-indigo-700'
                            : summary.band === 'insufficient_evidence'
                            ? 'text-slate-400'
                            : 'text-amber-700'
                        }`}
                      >
                        {summary.bandLabel}
                      </div>
                    </div>
                  </button>

                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        summary.band === 'mastered'
                          ? 'bg-emerald-500'
                          : summary.band === 'strong'
                          ? 'bg-indigo-500'
                          : summary.band === 'insufficient_evidence'
                          ? 'bg-slate-300'
                          : 'bg-amber-400'
                      }`}
                      style={{
                        width: `${
                          summary.hasEnoughEvidence && summary.score !== null
                            ? Math.max(6, summary.score)
                            : Math.min(
                                100,
                                Math.round(
                                  (summary.totalEvidenceCount /
                                    Math.max(1, summary.minEvidenceRequired)) *
                                    28
                                )
                              )
                        }%`,
                      }}
                    />
                  </div>

                  {!summary.hasEnoughEvidence ? (
                    <p className="text-xs text-slate-500">
                      Complete{' '}
                      <span className="font-mono-tabular font-bold text-slate-700">
                        {Math.max(
                          1,
                          summary.minEvidenceRequired - summary.totalEvidenceCount
                        )}
                      </span>{' '}
                      more {summary.label.toLowerCase()} check(s) so Nami can
                      calculate a trustworthy score.
                    </p>
                  ) : (
                    <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between">
                      <span>Confidence: {summary.confidencePercent}%</span>
                      <span className="text-indigo-600 font-bold">
                        {isExpanded ? 'Hide formula breakdown' : 'Show formula breakdown'}
                      </span>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      {summary.components.map((comp) => (
                        <div key={comp.key} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-slate-600">
                              {comp.label}{' '}
                              <span className="text-slate-400">
                                ({Math.round(comp.weight * 100)}%)
                              </span>
                            </span>
                            <span className="font-mono-tabular font-bold text-slate-800">
                              {comp.evidenceCount > 0 ? `${comp.score}%` : 'No data'}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-indigo-400"
                              style={{
                                width: `${comp.evidenceCount > 0 ? Math.max(4, comp.score) : 0}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Spaced Repetition Revision Schedule */}
          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  Spaced Repetition Schedule
                </h3>
                <p className="text-xs text-slate-500">
                  Ladder: 0d → 1d → 3d → 7d → 14d → 30d → 60d ·{' '}
                  <span className="font-mono-tabular font-extrabold text-indigo-700">
                    {dueRevisions.length} due now
                  </span>{' '}
                  out of {allRevisions.length} tracked items
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenPractice}
                className="btn-3d min-h-[42px] px-4 py-2 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <BookOpen className="w-4 h-4" />
                <span>Practice Due Items</span>
              </button>
            </div>

            {allRevisions.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                Complete any lesson step, sentence formation round, or Practice Hub
                sprint to populate your personalized spaced-repetition schedule.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {allRevisions.slice(0, 8).map((item) => (
                  <div
                    key={item.itemId}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          speakTargetText({
                            text: item.japanese,
                            languageCode: 'ja',
                            forceReplay: true,
                          })
                        }
                        aria-label={`Listen to ${item.english}`}
                        className="w-6 h-6 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-900 truncate">
                          {item.japanese}{' '}
                          <span className="text-xs font-bold text-indigo-600">
                            {item.romaji}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {item.english} · Interval {item.intervalDays}d ·{' '}
                          {item.successCount}✓ / {item.errorCount}✕
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-tabular text-xs font-extrabold text-slate-800">
                        {item.recallConfidence}% recall
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Next: {item.nextDueAtIso.slice(0, 10)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 3: 10-CATEGORY ACHIEVEMENTS & COSMETIC SHOP ==================== */}
      {activeSubTab === 'rewards' && (
        <div className="space-y-6">
          {/* 10-Category Achievements */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  10-Category Achievements
                </h3>
                <p className="text-xs text-slate-500">
                  {achievements.filter((a) => a.unlocked).length} of{' '}
                  {achievements.length} unlocked across all learning domains.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {ACHIEVEMENT_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedAchCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                    selectedAchCategory === cat.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredAchievements.map((ach) => (
                <div
                  key={ach.id}
                  className={`rounded-2xl border-2 p-4 space-y-2.5 ${
                    ach.unlocked
                      ? 'bg-emerald-50/40 border-emerald-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
                        {ach.category.replace('_', ' ')} · {ach.rarity}
                      </div>
                      <div className="font-display text-sm font-extrabold text-slate-900">
                        {ach.title}{' '}
                        <span className="text-xs font-bold text-slate-500">
                          {ach.japaneseTitle} ({ach.romajiTitle})
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {ach.description}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {ach.unlocked ? (
                        <Award className="w-6 h-6 text-emerald-600" />
                      ) : (
                        <Lock className="w-5 h-5 text-slate-300" />
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular font-bold text-slate-600">
                      <span>
                        {ach.current}/{ach.target} {ach.unitLabel}
                      </span>
                      <span>
                        +{ach.xpReward} XP · +{ach.coinReward} Coins
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          ach.unlocked ? 'bg-emerald-500' : 'bg-indigo-500'
                        }`}
                        style={{ width: `${Math.max(4, ach.percent)}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Nami Coins Cosmetic Shop */}
          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  Nami Coins Cosmetic Atelier
                </h3>
                <p className="text-xs text-slate-500">
                  Strictly cosmetic rewards only — Nami never sells mastery, XP,
                  streak shields, or quiz answers.
                </p>
              </div>
              <div className="font-mono-tabular text-base font-extrabold text-amber-700 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-2 inline-flex items-center gap-1.5 shrink-0">
                <Coins className="w-4 h-4" />
                <span>{gamification.wallet.balance} Coins</span>
              </div>
            </div>

            {shopNotice && (
              <div
                role="status"
                className="rounded-2xl bg-indigo-50 border border-indigo-200 px-3.5 py-2 text-xs font-bold text-indigo-800"
              >
                {shopNotice}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {COSMETIC_CATALOG.map((item) => {
                const owned = gamification.wallet.ownedCosmeticIds.includes(item.id);
                const equipped =
                  gamification.wallet.equippedCosmetics[item.slot] === item.id;
                const canAfford = gamification.wallet.balance >= item.costCoins;

                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border-2 border-slate-200 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="w-5 h-5 rounded-full border-2 border-white shadow-xs shrink-0"
                          style={{ backgroundColor: item.previewAccent }}
                          aria-hidden="true"
                        />
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                          {item.slot.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="font-display text-sm font-extrabold text-slate-900">
                        {item.name}
                      </div>
                      <div className="text-[11px] font-bold text-indigo-600">
                        {item.japaneseName} · {item.romajiName}
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    {owned ? (
                      <button
                        type="button"
                        onClick={() => {
                          onEquipCosmetic(item.id);
                          setShopNotice(`Equipped ${item.name}.`);
                        }}
                        disabled={equipped}
                        className={`min-h-[40px] w-full px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                          equipped
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        }`}
                      >
                        {equipped ? 'Equipped ✓' : 'Equip'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => {
                          onPurchaseCosmetic(item.id);
                          setShopNotice(`Unlocked and equipped ${item.name}!`);
                        }}
                        className={`min-h-[40px] w-full px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 ${
                          canAfford
                            ? 'bg-amber-400 hover:bg-amber-300 text-amber-950 cursor-pointer'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <Coins className="w-3.5 h-3.5" />
                        <span>Unlock · {item.costCoins} Coins</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB 4: OPTIONAL WEEKLY LEADERBOARD ==================== */}
      {activeSubTab === 'leaderboard' && (
        <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-500" />
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  Weekly Study Circle ({leaderboardData.weekKey})
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Weekly XP measures study activity, not Japanese fluency. Only
                validated XP transactions count; private details are never shared.
              </p>
            </div>

            <button
              type="button"
              data-testid="leaderboard-optin-toggle"
              onClick={() =>
                onToggleLeaderboardOptIn(!gamification.leaderboardPrefs.optedIn)
              }
              className={`min-h-[42px] px-4 py-2 rounded-2xl border-2 text-xs font-extrabold cursor-pointer shrink-0 ${
                gamification.leaderboardPrefs.optedIn
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-slate-100 border-slate-300 text-slate-700'
              }`}
            >
              {gamification.leaderboardPrefs.optedIn
                ? 'Leaderboard: Opted In (Tap to Opt Out)'
                : 'Leaderboard: Opted Out (Tap to Join)'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {(
              [
                { id: 'weekly_xp', label: 'Weekly XP' },
                { id: 'consistency', label: 'Consistency' },
                { id: 'friends', label: 'Friends' },
              ] as Array<{ id: LeaderboardViewMode; label: string }>
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setLeaderboardMode(mode.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                  leaderboardMode === mode.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {!gamification.leaderboardPrefs.optedIn && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs font-semibold text-slate-600">
              You are currently opted out of leaderboards. Your profile is hidden
              from community rankings, and all your personal XP, goals, and mastery
              continue working privately.
            </div>
          )}

          <div className="divide-y divide-slate-100">
            {leaderboardData.entries.map((entry, idx) => (
              <div
                key={entry.userId}
                className={`py-3 px-3 rounded-2xl flex items-center justify-between gap-3 ${
                  entry.isCurrentUser ? 'bg-indigo-50/75' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tabular w-6 text-center text-sm font-extrabold text-slate-500">
                    #{idx + 1}
                  </span>
                  <span className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-800 text-xs font-extrabold flex items-center justify-center shrink-0">
                    {entry.initials}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 truncate">
                      {entry.displayName}{' '}
                      {entry.isCurrentUser ? '(You)' : ''}
                    </div>
                    <div className="text-xs text-slate-500">
                      Lv. {entry.level} · {entry.activeDaysThisWeek} active days ·{' '}
                      {entry.currentStreak}d streak
                    </div>
                  </div>
                </div>
                <div className="font-mono-tabular text-sm font-extrabold text-emerald-700 shrink-0">
                  {entry.weeklyXp} XP
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ==================== TAB 5: SUBSCRIPTION PLANS, AI USAGE & ANALYTICS ==================== */}
      {activeSubTab === 'plans' && (
        <div className="space-y-6">
          {/* Active Subscription Banner + Sandbox Notice */}
          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-600 uppercase tracking-wider">
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    Server-Verified Plan · Status:{' '}
                    {gamification.subscription.status.replace('_', ' ')}
                  </span>
                </div>
                <h3 className="font-display text-xl font-extrabold text-slate-900">
                  Current Plan: {activePlan.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {activePlan.tagline}
                </p>
              </div>

              {/* Monthly / Annual Billing Toggle */}
              <div className="inline-flex items-center rounded-2xl bg-slate-100 p-1 shrink-0 self-start">
                {(['monthly', 'annual'] as BillingInterval[]).map((iv) => (
                  <button
                    key={iv}
                    type="button"
                    data-testid={`billing-toggle-${iv}`}
                    onClick={() => setBillingInterval(iv)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
                      billingInterval === iv
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {iv === 'monthly' ? 'Monthly (INR)' : 'Annual (Save up to 36%)'}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-600 leading-relaxed">
              <span className="font-extrabold text-slate-800">
                Billing Mode Notice:{' '}
              </span>
              This workspace runs server-verified sandbox entitlement lifecycle
              testing. Connecting live Razorpay or Stripe checkout requires adding
              your production webhook secret (<code className="font-mono">BILLING_WEBHOOK_SECRET</code>)
              in server environment settings.
            </div>

            {/* 3 Configurable Tier Cards (Free / Plus / Pro) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
              {(['free', 'plus', 'pro'] as SubscriptionTierId[]).map((tierId) => {
                const plan = SUBSCRIPTION_PLANS[tierId];
                const isCurrent = effectiveTier === tierId;
                const priceDisplay =
                  tierId === 'free'
                    ? '₹0'
                    : billingInterval === 'annual'
                    ? `₹${plan.annualPriceInr.toLocaleString('en-IN')}`
                    : `₹${plan.monthlyPriceInr.toLocaleString('en-IN')}`;

                return (
                  <div
                    key={tierId}
                    data-testid={`plan-card-${tierId}`}
                    className={`rounded-3xl border-2 p-5 flex flex-col justify-between gap-4 ${
                      isCurrent
                        ? 'bg-indigo-50/50 border-indigo-500'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-display text-lg font-extrabold text-slate-900">
                          {plan.name}
                        </h4>
                        {isCurrent ? (
                          <span className="text-[11px] font-extrabold text-indigo-700">
                            Active Plan
                          </span>
                        ) : plan.badge ? (
                          <span className="text-[11px] font-extrabold text-emerald-700">
                            {plan.badge}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-baseline gap-1">
                        <span className="font-mono-tabular text-3xl font-extrabold text-slate-900">
                          {priceDisplay}
                        </span>
                        <span className="text-xs font-bold text-slate-500">
                          {tierId === 'free'
                            ? 'forever'
                            : billingInterval === 'annual'
                            ? '/ year'
                            : '/ month'}
                        </span>
                      </div>

                      <p className="text-xs text-slate-500 leading-relaxed">
                        {plan.tagline}
                      </p>

                      <ul className="space-y-2 pt-1">
                        {plan.highlights.map((h) => (
                          <li
                            key={h}
                            className="flex items-start gap-2 text-xs font-semibold text-slate-700"
                          >
                            <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2 pt-2">
                      {isCurrent ? (
                        tierId !== 'free' ? (
                          <button
                            type="button"
                            disabled={subBusy}
                            onClick={() =>
                              handlePlanTransition({ type: 'cancel', immediate: false })
                            }
                            className="w-full min-h-[42px] px-4 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer"
                          >
                            Cancel at Period End
                          </button>
                        ) : (
                          <div className="w-full min-h-[42px] px-4 py-2 rounded-2xl bg-indigo-100/70 text-indigo-800 text-xs font-extrabold flex items-center justify-center">
                            Active Free Foundation
                          </div>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={subBusy}
                          data-testid={`select-plan-${tierId}`}
                          onClick={() =>
                            handlePlanTransition({
                              type: 'change_plan',
                              targetTier: tierId,
                              billingInterval,
                            })
                          }
                          className={`btn-3d w-full min-h-[44px] px-4 py-2 rounded-2xl border-b-4 text-xs font-extrabold cursor-pointer ${
                            tierId === 'free'
                              ? 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                              : 'bg-indigo-600 hover:bg-indigo-500 border-indigo-800 text-white'
                          }`}
                        >
                          {tierId === 'free'
                            ? 'Switch to Free'
                            : `Select ${plan.name}`}
                        </button>
                      )}

                      {tierId !== 'free' && !isCurrent && (
                        <button
                          type="button"
                          disabled={subBusy}
                          onClick={() =>
                            handlePlanTransition({
                              type: 'start_trial',
                              targetTier: tierId,
                              trialDays: 7,
                              billingInterval,
                            })
                          }
                          className="w-full min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                        >
                          Try 7-Day Sandbox Trial
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* AI Usage & Cost Accounting Dashboard */}
          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  AI Allowance &amp; Usage Ledger
                </h3>
                <p className="text-xs text-slate-500">
                  Transparent daily &amp; monthly AI quotas for {activePlan.name}.
                  Hitting an AI limit never blocks core lessons, Sentence
                  Formation, or Practice Hub.
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Est. Monthly AI Cost
                </div>
                <div className="font-mono-tabular text-sm font-extrabold text-slate-800">
                  ₹{aiSynced.estimatedMonthlyCostInr.toFixed(2)} ($
                  {aiSynced.estimatedMonthlyCostUsd.toFixed(4)})
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* AI Text */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>AI Text Today</span>
                  <span className="font-mono-tabular">
                    {aiSynced.dailyTextInteractions}/
                    {activePlan.aiAllowances.dailyTextInteractions}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (aiSynced.dailyTextInteractions /
                            Math.max(1, activePlan.aiAllowances.dailyTextInteractions)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
                <div className="text-[11px] text-slate-500 font-mono-tabular">
                  Monthly: {aiSynced.monthlyTextInteractions}/
                  {activePlan.aiAllowances.monthlyTextInteractions}
                </div>
              </div>

              {/* AI Voice */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>AI Voice Today</span>
                  <span className="font-mono-tabular">
                    {aiSynced.dailyVoiceInteractions}/
                    {activePlan.aiAllowances.dailyVoiceInteractions}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-600"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (aiSynced.dailyVoiceInteractions /
                            Math.max(1, activePlan.aiAllowances.dailyVoiceInteractions)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
                <div className="text-[11px] text-slate-500 font-mono-tabular">
                  Monthly: {aiSynced.monthlyVoiceInteractions}/
                  {activePlan.aiAllowances.monthlyVoiceInteractions}
                </div>
              </div>

              {/* Speech-to-Text */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>Speech-to-Text (Mo)</span>
                  <span className="font-mono-tabular">
                    {(aiSynced.monthlySttSeconds / 60).toFixed(1)}/
                    {activePlan.aiAllowances.monthlySttMinutes}m
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-500"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (aiSynced.monthlySttSeconds /
                            Math.max(1, activePlan.aiAllowances.monthlySttMinutes * 60)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
                <div className="text-[11px] text-slate-500 font-mono-tabular">
                  Period: {aiSynced.monthKey}
                </div>
              </div>
            </div>
          </section>

          {/* Engagement, Learning Outcome & Business Sustainability Analytics */}
          <section className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-indigo-600" />
              <h3 className="font-display text-lg font-extrabold text-slate-900">
                Learning &amp; Sustainability Analytics
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="font-extrabold text-slate-800 uppercase tracking-wider text-[11px]">
                  Engagement
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Active days recorded</span>
                  <span className="font-mono-tabular font-extrabold text-slate-900">
                    {analytics.engagement.activeDaysRecorded}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Daily goal hit rate</span>
                  <span className="font-mono-tabular font-extrabold text-slate-900">
                    {analytics.engagement.dailyGoalCompletionRate}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Quest completion</span>
                  <span className="font-mono-tabular font-extrabold text-slate-900">
                    {analytics.engagement.questCompletionRate}%
                  </span>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="font-extrabold text-slate-800 uppercase tracking-wider text-[11px]">
                  Learning Outcomes
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Skills with evidence</span>
                  <span className="font-mono-tabular font-extrabold text-slate-900">
                    {analytics.learningOutcomes.skillsWithEnoughEvidence} / 8
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Avg SRS recall</span>
                  <span className="font-mono-tabular font-extrabold text-slate-900">
                    {analytics.learningOutcomes.avgRecallConfidence !== null
                      ? `${analytics.learningOutcomes.avgRecallConfidence}%`
                      : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Sentences formed</span>
                  <span className="font-mono-tabular font-extrabold text-slate-900">
                    {analytics.learningOutcomes.sentenceFormationCompleted}
                  </span>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="font-extrabold text-slate-800 uppercase tracking-wider text-[11px]">
                  Unit Economics
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Effective tier</span>
                  <span className="font-extrabold text-indigo-700 uppercase">
                    {analytics.businessAndAi.effectiveTier}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Monthly equiv. rev.</span>
                  <span className="font-mono-tabular font-extrabold text-slate-900">
                    ₹{analytics.businessAndAi.monthlyRevenueEquivalentInr}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Est. AI cost (mo)</span>
                  <span className="font-mono-tabular font-extrabold text-emerald-700">
                    ₹{analytics.businessAndAi.estimatedMonthlyAiCostInr}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
