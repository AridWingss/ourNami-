import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AuthUserSummary,
  LearnerProfile,
  LearningMode,
  ScenarioModule,
  SupportedLanguageCode,
} from '../types/nami';
import { JAPANESE_UNITS, JapaneseUnit } from '../data/languageCatalog';
import {
  evaluateAllBadges,
  getBadgeSummaryStats,
  getNextClosestBadges,
} from '../engine/badgeEngine';
import { BadgeEmblem } from './BadgeEmblem';
import {
  Flame,
  Zap,
  Coins,
  Volume2,
  Turtle,
  BookOpen,
  Layers,
  MessageCircle,
  Trophy,
  Check,
  Lock,
  Play,
  ArrowRight,
  X,
  Sparkles,
  LogIn,
} from 'lucide-react';
import { speakTargetText } from '../utils/audioController';
import { NamiMascot } from './NamiMascot';
import {
  AudioWaveBars,
  RadialProgressRing,
  AnimatedNumber,
  SeigaihaWaveBackdrop,
} from './MotionPrimitives';

import {
  AdaptiveAttentionTarget,
  LearnerIntelligenceProfile,
} from '../types/learningIntelligence';
import { LearnerGamificationState } from '../types/gamification';
import { calculateLevelProgress } from '../engine/xpEconomyEngine';
import { selectNextAdaptiveActivity } from '../engine/learningIntelligenceEngine';

interface HomeViewProps {
  profile: LearnerProfile;
  learnerIntelligence?: LearnerIntelligenceProfile;
  gamification?: LearnerGamificationState;
  authUser?: AuthUserSummary | null;
  onRequestSignIn?: () => void;
  onStartSession: (
    mode?: LearningMode,
    scenario?: ScenarioModule,
    unitId?: string
  ) => void;
  onLaunchAdaptiveTarget?: (target: AdaptiveAttentionTarget) => void;
  onChangeTargetLanguage: (lang: SupportedLanguageCode) => void;
  onOpenPreferences: () => void;
  onNavigateTab: (tab: 'home' | 'session' | 'explore' | 'review' | 'progress') => void;
  onOpenPracticeMode?: (mode: 'story' | 'forge' | 'rescue' | 'quiz' | 'listen' | 'kana') => void;
}

interface UnitColorTheme {
  bannerBg: string;
  bannerBorder: string;
  nodeBg: string;
  nodeShadow: string;
  nodeRing: string;
  ringStroke: string;
  trailHex: string;
  accentText: string;
  softBg: string;
}

const UNIT_THEMES: UnitColorTheme[] = [
  {
    bannerBg: 'bg-gradient-to-br from-indigo-600 via-indigo-600 to-indigo-700',
    bannerBorder: 'border-indigo-800',
    nodeBg: 'bg-indigo-600 hover:bg-indigo-500',
    nodeShadow: 'shadow-[0_6px_0_0_#312E81]',
    nodeRing: 'ring-indigo-300',
    ringStroke: 'text-indigo-500',
    trailHex: '#4F46E5',
    accentText: 'text-indigo-600',
    softBg: 'bg-indigo-50',
  },
  {
    bannerBg: 'bg-gradient-to-br from-emerald-600 via-emerald-600 to-teal-700',
    bannerBorder: 'border-emerald-800',
    nodeBg: 'bg-emerald-600 hover:bg-emerald-500',
    nodeShadow: 'shadow-[0_6px_0_0_#065F46]',
    nodeRing: 'ring-emerald-300',
    ringStroke: 'text-emerald-500',
    trailHex: '#059669',
    accentText: 'text-emerald-600',
    softBg: 'bg-emerald-50',
  },
  {
    bannerBg: 'bg-gradient-to-br from-sky-600 via-sky-600 to-blue-700',
    bannerBorder: 'border-sky-800',
    nodeBg: 'bg-sky-600 hover:bg-sky-500',
    nodeShadow: 'shadow-[0_6px_0_0_#075985]',
    nodeRing: 'ring-sky-300',
    ringStroke: 'text-sky-500',
    trailHex: '#0284C7',
    accentText: 'text-sky-600',
    softBg: 'bg-sky-50',
  },
  {
    bannerBg: 'bg-gradient-to-br from-amber-500 via-amber-500 to-orange-600',
    bannerBorder: 'border-amber-700',
    nodeBg: 'bg-amber-500 hover:bg-amber-400',
    nodeShadow: 'shadow-[0_6px_0_0_#B45309]',
    nodeRing: 'ring-amber-300',
    ringStroke: 'text-amber-500',
    trailHex: '#D97706',
    accentText: 'text-amber-600',
    softBg: 'bg-amber-50',
  },
  {
    bannerBg: 'bg-gradient-to-br from-rose-500 via-rose-500 to-rose-600',
    bannerBorder: 'border-rose-700',
    nodeBg: 'bg-rose-500 hover:bg-rose-400',
    nodeShadow: 'shadow-[0_6px_0_0_#9F1239]',
    nodeRing: 'ring-rose-300',
    ringStroke: 'text-rose-500',
    trailHex: '#E11D48',
    accentText: 'text-rose-600',
    softBg: 'bg-rose-50',
  },
  {
    bannerBg: 'bg-gradient-to-br from-violet-600 via-violet-600 to-indigo-700',
    bannerBorder: 'border-violet-800',
    nodeBg: 'bg-violet-600 hover:bg-violet-500',
    nodeShadow: 'shadow-[0_6px_0_0_#4C1D95]',
    nodeRing: 'ring-violet-300',
    ringStroke: 'text-violet-500',
    trailHex: '#7C3AED',
    accentText: 'text-violet-600',
    softBg: 'bg-violet-50',
  },
];

const WEEK_DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

// Gentle S-curve horizontal offsets (in px) for the 4 stepping-stone nodes inside each unit
const NODE_CURVE_OFFSETS = [0, -48, -28, 42];

type PathNodeKind = 'guided' | 'retrieval' | 'conversation' | 'trophy';

interface ActivePopoverState {
  unitId: string;
  kind: PathNodeKind;
}

export const HomeView: React.FC<HomeViewProps> = ({
  profile,
  learnerIntelligence,
  gamification,
  authUser,
  onRequestSignIn,
  onStartSession,
  onLaunchAdaptiveTarget,
  onNavigateTab,
  onOpenPracticeMode,
}) => {
  const [guidebookUnit, setGuidebookUnit] = useState<JapaneseUnit | null>(null);
  const [selectedNode, setSelectedNode] = useState<ActivePopoverState | null>(
    null
  );
  const [playingSampleKey, setPlayingSampleKey] = useState<string | null>(null);

  useEffect(() => {
    if (!guidebookUnit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGuidebookUnit(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guidebookUnit]);

  const unlockedUnitIds = profile.unlockedUnitIds || ['unit-1-basics'];
  const completedUnitIds = profile.completedUnitIds || [];
  const totalXp = Math.max(profile.totalXp || 0, gamification?.totalXp || 0);
  const levelSnapshot = calculateLevelProgress(totalXp);
  const dailyXp = profile.dailyXp || 0;
  const dailyGoal = gamification?.goals.dailyXpTarget || profile.dailyGoalXp || 40;
  const dailyProgressPct = Math.min(100, Math.round((dailyXp / dailyGoal) * 100));
  const streakDays = Math.max(
    profile.streakDays ?? 0,
    gamification?.streak.currentStreakDays ?? 0
  );
  const coinBalance = gamification?.wallet.balance ?? 0;

  const badgeSummary = useMemo(() => getBadgeSummaryStats(profile), [profile]);
  const evaluatedBadges = useMemo(() => evaluateAllBadges(profile), [profile]);
  const nextBadge = useMemo(
    () => getNextClosestBadges(profile, 1)[0] || null,
    [profile]
  );

  const adaptiveSuggestion = useMemo(
    () =>
      learnerIntelligence
        ? selectNextAdaptiveActivity(learnerIntelligence, profile)
        : null,
    [learnerIntelligence, profile]
  );

  // Determine the user's current active unit along the winding journey
  const activeUnit =
    JAPANESE_UNITS.find(
      (u) => unlockedUnitIds.includes(u.id) && !completedUnitIds.includes(u.id)
    ) || JAPANESE_UNITS[0];

  const handleHearSample = async (text: string, key: string, slow = false) => {
    setPlayingSampleKey(key);
    await speakTargetText({
      text,
      languageCode: 'ja',
      rate: slow ? 0.72 : 1.0,
      forceReplay: true,
    });
    setPlayingSampleKey(null);
  };

  const handleLaunchUnit = (unit: JapaneseUnit, mode: LearningMode) => {
    setSelectedNode(null);
    setGuidebookUnit(null);
    const savedStep = profile.unitStepProgress?.[unit.id] || 0;
    const stepObj = unit.steps[savedStep] || unit.steps[0];
    if (mode !== 'conversation' && stepObj?.audioText) {
      speakTargetText({
        text: stepObj.audioText,
        languageCode: 'ja',
        rate: 1.0,
      });
    }
    onStartSession(mode, unit.scenario, unit.id);
  };

  const isGuest = !authUser || authUser.isGuest;

  return (
    <div
      data-testid="winding-learning-path"
      className="w-full max-w-[1060px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8"
    >
      <div className="flex flex-col xl:flex-row items-start gap-10">
        {/* ================= CENTER: THE WINDING JOURNEY PATH ================= */}
        <div className="w-full flex-1 max-w-[600px] mx-auto space-y-10">
          {JAPANESE_UNITS.map((unit, unitIndex) => {
            const theme = UNIT_THEMES[unitIndex % UNIT_THEMES.length];
            const isUnlocked = unlockedUnitIds.includes(unit.id);
            const isCompleted = completedUnitIds.includes(unit.id);
            const isCurrentUnit = unit.id === activeUnit.id;
            const savedStep = profile.unitStepProgress?.[unit.id] || 0;
            const totalSteps = unit.steps.length;

            // Define the 4 stepping-stone nodes for this unit
            const unitNodes: Array<{
              kind: PathNodeKind;
              label: string;
              subtitle: string;
              xpLabel: string;
              icon: React.ComponentType<{ className?: string }>;
              isNodeDone: boolean;
              isNodeActive: boolean;
            }> = [
              {
                kind: 'guided',
                label:
                  savedStep > 0 && !isCompleted
                    ? `Continue Unit ${unit.unitNumber}`
                    : `Words & Audio`,
                subtitle:
                  savedStep > 0 && !isCompleted
                    ? `Step ${savedStep + 1} of ${totalSteps} · ${unit.wordsTaught.map((w) => w.english).join(', ')}`
                    : `Learn ${unit.wordsTaught.length} core words one by one`,
                xpLabel: `+${unit.xpReward} XP`,
                icon: BookOpen,
                isNodeDone: isCompleted,
                isNodeActive: isCurrentUnit && !isCompleted,
              },
              {
                kind: 'retrieval',
                label: 'Sentence Builder',
                subtitle: 'Connect words into real Japanese sentences (EN ↔ JP)',
                xpLabel: '+30 XP',
                icon: Layers,
                isNodeDone: isCompleted,
                isNodeActive: false,
              },
              {
                kind: 'conversation',
                label: 'Tokyo Roleplay',
                subtitle: `Use Unit ${unit.unitNumber} in a live Japanese conversation`,
                xpLabel: '+25 XP',
                icon: MessageCircle,
                isNodeDone: isCompleted,
                isNodeActive: false,
              },
              {
                kind: 'trophy',
                label: `Unit ${unit.unitNumber} Mastery`,
                subtitle: isCompleted
                  ? 'Completed! Tap to review all words in this unit.'
                  : 'Complete the unit lesson to earn this golden seal.',
                xpLabel: isCompleted ? 'Earned' : 'Milestone',
                icon: Trophy,
                isNodeDone: isCompleted,
                isNodeActive: false,
              },
            ];

            return (
              <section
                key={unit.id}
                aria-label={`Unit ${unit.unitNumber}: ${unit.title}`}
                className="space-y-8"
              >
                {/* Colorful Chapter Header Banner with Whisper-Soft Seigaiha Wave Texture */}
                <div
                  className={`relative overflow-hidden rounded-3xl p-5 sm:p-6 text-white border-b-4 transition-colors ${
                    isUnlocked
                      ? `${theme.bannerBg} ${theme.bannerBorder}`
                      : 'bg-slate-200 border-slate-300 text-slate-600'
                  }`}
                >
                  <SeigaihaWaveBackdrop
                    className={
                      isUnlocked
                        ? 'text-white opacity-[0.09]'
                        : 'text-slate-500 opacity-[0.06]'
                    }
                  />
                  <div className="relative z-10 flex items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div
                        className={`text-xs font-extrabold uppercase tracking-wider ${
                          isUnlocked ? 'text-white/85' : 'text-slate-500'
                        }`}
                      >
                        Unit {unit.unitNumber} · {unit.japaneseTitle}
                        {isCompleted
                          ? ' · Completed ✓'
                          : savedStep > 0
                          ? ` · Step ${savedStep}/${totalSteps}`
                          : ''}
                      </div>
                      <h2
                        className={`font-display text-xl sm:text-2xl font-extrabold leading-tight ${
                          isUnlocked ? 'text-white' : 'text-slate-700'
                        }`}
                      >
                        {unit.title}
                      </h2>
                      <p
                        className={`text-xs sm:text-sm truncate ${
                          isUnlocked ? 'text-white/85' : 'text-slate-500'
                        }`}
                      >
                        {unit.subtitle}
                      </p>
                      {unit.unitNumber >= 2 && (
                        <p
                          className={`text-[11px] font-semibold truncate ${
                            isUnlocked ? 'text-white/75' : 'text-slate-400'
                          }`}
                        >
                          Spiral review · {unit.connectsWithSummary}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid={`unit-guidebook-btn-${unit.unitNumber}`}
                      onClick={() => setGuidebookUnit(unit)}
                      className={`btn-3d min-h-[44px] px-3.5 sm:px-4 py-2 rounded-2xl border-2 border-b-4 text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer shrink-0 whitespace-nowrap ${
                        isUnlocked
                          ? 'bg-white/15 hover:bg-white/25 border-white/30 text-white'
                          : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
                      }`}
                    >
                      <BookOpen className="w-4 h-4 shrink-0" />
                      <span>Guidebook</span>
                    </button>
                  </div>
                </div>

                {/* Winding S-Curve Stepping-Stone Nodes with SVG Connecting Trail */}
                <div className="relative flex flex-col items-center py-2">
                  {/* Friendly NAMI Wave Mascot Floating in Open Space Beside the Active Unit */}
                  {isCurrentUnit && (
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-[150px] z-10 flex flex-col items-center gap-1 ${
                        unitIndex % 2 === 0
                          ? 'right-2 sm:right-10'
                          : 'left-2 sm:left-10'
                      }`}
                    >
                      <NamiMascot
                        mood={savedStep > 0 ? 'happy' : 'wave'}
                        size="md"
                      />
                      <span className="text-[11px] font-extrabold text-indigo-600/85 bg-white/90 px-2.5 py-0.5 rounded-xl border border-indigo-100 shadow-xs whitespace-nowrap">
                        {savedStep > 0 ? 'Keep going!' : 'Start here!'}
                      </span>
                    </div>
                  )}

                  {unitNodes.map((node, nodeIdx) => {
                    const Icon = node.icon;
                    const dir = unitIndex % 2 === 0 ? 1 : -1;
                    const offset =
                      NODE_CURVE_OFFSETS[nodeIdx % NODE_CURVE_OFFSETS.length] *
                      dir;
                    const nextOffset =
                      nodeIdx < unitNodes.length - 1
                        ? NODE_CURVE_OFFSETS[
                            (nodeIdx + 1) % NODE_CURVE_OFFSETS.length
                          ] * dir
                        : null;
                    const isPopoverOpen =
                      selectedNode?.unitId === unit.id &&
                      selectedNode?.kind === node.kind;
                    const isPrimaryStartNode =
                      isCurrentUnit && node.kind === 'guided';
                    const activeProgressPct = Math.max(
                      14,
                      Math.round((savedStep / Math.max(1, totalSteps)) * 100)
                    );

                    return (
                      <div
                        key={`${unit.id}-${node.kind}`}
                        className="relative flex flex-col items-center w-full"
                      >
                        {/* Positioned Node Button along the S-curve */}
                        <div
                          className="relative z-10 flex flex-col items-center"
                          style={{ transform: `translateX(${offset}px)` }}
                        >
                          {/* Floating START Callout Bubble above Active Node */}
                          {isPrimaryStartNode && !isPopoverOpen && (
                            <div className="animate-float-gentle mb-4 relative">
                              <button
                                type="button"
                                data-testid="path-start-bubble-btn"
                                onClick={() => handleLaunchUnit(unit, 'guided')}
                                className="px-4 py-1.5 rounded-xl bg-white border-2 border-slate-200 shadow-md text-xs font-extrabold uppercase tracking-wider text-indigo-600 cursor-pointer whitespace-nowrap"
                              >
                                {savedStep > 0 ? 'Continue' : 'Start'}
                              </button>
                              <div
                                aria-hidden="true"
                                className="w-3 h-3 bg-white border-r-2 border-b-2 border-slate-200 rotate-45 mx-auto -mt-1.5"
                              />
                            </div>
                          )}

                          {/* Outer Radial Progress Ring + Halo on Active Node */}
                          <div className="relative flex items-center justify-center">
                            {isPrimaryStartNode && (
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute -inset-3.5 flex items-center justify-center"
                              >
                                <RadialProgressRing
                                  progress={activeProgressPct}
                                  size={98}
                                  strokeWidth={5}
                                  strokeClassName={theme.ringStroke}
                                  trackClassName="text-slate-200/85"
                                />
                              </div>
                            )}

                            <button
                              type="button"
                              data-testid={
                                isPrimaryStartNode
                                  ? 'path-active-node-btn'
                                  : `path-node-u${unit.unitNumber}-${node.kind}`
                              }
                              aria-label={`Unit ${unit.unitNumber} ${node.label}`}
                              onClick={() => {
                                if (isPrimaryStartNode) {
                                  handleLaunchUnit(unit, 'guided');
                                  return;
                                }
                                setSelectedNode(
                                  isPopoverOpen
                                    ? null
                                    : { unitId: unit.id, kind: node.kind }
                                );
                              }}
                              className={`btn-3d relative w-[74px] h-[68px] rounded-[36px] flex items-center justify-center cursor-pointer transition-all overflow-hidden ${
                                !isUnlocked
                                  ? 'bg-slate-200 text-slate-400 shadow-[0_6px_0_0_#CBD5E1]'
                                  : node.isNodeDone && node.kind === 'trophy'
                                  ? 'bg-amber-400 hover:bg-amber-300 text-amber-950 shadow-[0_6px_0_0_#B45309]'
                                  : node.isNodeDone
                                  ? `${theme.nodeBg} text-white ${theme.nodeShadow}`
                                  : isPrimaryStartNode
                                  ? `${theme.nodeBg} text-white ${theme.nodeShadow}`
                                  : node.kind === 'trophy'
                                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-500 border-2 border-amber-200 shadow-[0_6px_0_0_#FDE68A]'
                                  : 'bg-white hover:bg-slate-50 text-slate-700 border-2 border-slate-200 shadow-[0_6px_0_0_#CBD5E1]'
                              }`}
                            >
                              {/* Tactile Ceramic Cap Sheen on Unlocked Nodes */}
                              {isUnlocked && (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 w-8 h-1.5 rounded-full bg-white/30"
                                />
                              )}
                              {!isUnlocked ? (
                                <Lock className="w-6 h-6" />
                              ) : node.isNodeDone && node.kind !== 'trophy' ? (
                                <Check className="w-8 h-8 stroke-[3]" />
                              ) : (
                                <Icon className="w-7 h-7" />
                              )}
                            </button>
                          </div>

                          {/* Quiet Caption Below Each Node */}
                          <span
                            className={`text-xs font-bold tracking-tight text-center whitespace-nowrap ${
                              isPrimaryStartNode
                                ? 'mt-5 text-slate-900'
                                : isUnlocked
                                ? 'mt-2.5 text-slate-500'
                                : 'mt-2.5 text-slate-400'
                            }`}
                          >
                            {node.label}
                          </span>
                        </div>

                        {/* Friendly Inline Action Popover Card when a node is tapped */}
                        {isPopoverOpen && (
                          <div
                            data-testid="path-node-popover"
                            className={`animate-pop-spring mt-3 w-full max-w-[320px] rounded-3xl p-4 shadow-xl border-2 text-left space-y-3 z-20 ${
                              isUnlocked
                                ? `${theme.bannerBg} ${theme.bannerBorder} text-white`
                                : 'bg-white border-slate-200 text-slate-800'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="space-y-0.5">
                                <div className="font-display text-base font-extrabold">
                                  {node.label}
                                </div>
                                <p
                                  className={`text-xs leading-relaxed ${
                                    isUnlocked
                                      ? 'text-white/85'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {isUnlocked
                                    ? node.subtitle
                                    : `Complete Unit ${Math.max(1, unit.unitNumber - 1)} to unlock — or preview all words in the Guidebook right now!`}
                                </p>
                              </div>
                              <button
                                type="button"
                                aria-label="Close popover"
                                onClick={() => setSelectedNode(null)}
                                className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer shrink-0 ${
                                  isUnlocked
                                    ? 'bg-white/15 hover:bg-white/25 text-white'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-500'
                                }`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {isUnlocked ? (
                              node.kind === 'trophy' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedNode(null);
                                    setGuidebookUnit(unit);
                                  }}
                                  className="btn-3d w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white text-slate-900 border-b-4 border-slate-200 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                                >
                                  <BookOpen className="w-4 h-4" />
                                  <span>Open Unit {unit.unitNumber} Guidebook</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleLaunchUnit(
                                      unit,
                                      node.kind as LearningMode
                                    )
                                  }
                                  className="btn-3d w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-white text-slate-900 border-b-4 border-slate-200 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                                >
                                  <Play className="w-4 h-4 fill-slate-900" />
                                  <span>
                                    Start · {node.xpLabel}
                                  </span>
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedNode(null);
                                  setGuidebookUnit(unit);
                                }}
                                className="btn-3d w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-2 border-indigo-200 border-b-4 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Volume2 className="w-4 h-4" />
                                <span>Preview Unit {unit.unitNumber} Words</span>
                              </button>
                            )}
                          </div>
                        )}

                        {/* Smooth SVG Cubic Bézier Trail Connector to Next Stepping-Stone */}
                        {nextOffset !== null && (
                          <svg
                            viewBox="0 0 260 44"
                            aria-hidden="true"
                            className="w-[260px] h-[38px] pointer-events-none overflow-visible my-0.5"
                          >
                            <path
                              d={`M ${130 + offset} 2 C ${130 + offset} 22, ${130 + nextOffset} 22, ${130 + nextOffset} 42`}
                              fill="none"
                              stroke={
                                node.isNodeDone ? theme.trailHex : '#CBD5E1'
                              }
                              strokeWidth={node.isNodeDone ? 4 : 3}
                              strokeLinecap="round"
                              strokeDasharray={
                                node.isNodeDone ? undefined : '6 7'
                              }
                              opacity={isUnlocked ? 0.85 : 0.45}
                            />
                          </svg>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* ================= DESKTOP RIGHT RAIL (Clean Duolingo-Style Companion) ================= */}
        <aside className="hidden xl:flex flex-col gap-5 w-[330px] shrink-0 sticky top-8">
          {/* 1. Clean Unboxed Live Stats Row */}
          <div className="flex items-center justify-between px-2 py-1">
            <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-800">
              <span className="text-base" aria-hidden="true">
                🇯🇵
              </span>
              <span>Japanese</span>
            </div>

            <div className="flex items-center gap-4">
              <div
                className="flex items-center gap-1 text-amber-500 font-mono-tabular text-sm font-extrabold"
                title="Day streak"
              >
                <Flame
                  className={`w-5 h-5 fill-amber-500 ${
                    streakDays > 0 ? 'animate-flame-flicker' : ''
                  }`}
                />
                <span>{streakDays}</span>
              </div>
              <div
                className="flex items-center gap-1 text-emerald-600 font-mono-tabular text-sm font-extrabold"
                title="Total XP"
              >
                <Zap className="w-5 h-5 fill-emerald-500 text-emerald-500" />
                <AnimatedNumber value={totalXp} />
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('progress')}
                className="flex items-center gap-1 text-amber-600 font-mono-tabular text-sm font-extrabold cursor-pointer hover:text-amber-700"
                title={`Level ${levelSnapshot.level} · Nami Coins`}
              >
                <Coins className="w-4 h-4" />
                <span>{coinBalance}</span>
              </button>
            </div>
          </div>

          {/* 2. Daily Goal Quest Card with Radial Gauge & 7-Day Momentum Strip */}
          <div className="surface-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  Daily Quest
                </h3>
                <p className="text-xs font-semibold text-slate-500">
                  <span className="font-mono-tabular text-emerald-600 font-extrabold">
                    {dailyXp}
                  </span>{' '}
                  / {dailyGoal} XP today
                </p>
              </div>
              <RadialProgressRing
                progress={dailyProgressPct}
                size={56}
                strokeWidth={5}
                strokeClassName="text-emerald-500"
                trackClassName="text-slate-100"
              >
                <span className="font-mono-tabular text-xs font-extrabold text-slate-800">
                  {dailyProgressPct}%
                </span>
              </RadialProgressRing>
            </div>

            {/* 7-Day Habit Momentum Strip */}
            <div className="grid grid-cols-7 gap-1.5 pt-1">
              {WEEK_DAY_LABELS.map((dayLabel, idx) => {
                const todayIdx = (new Date().getDay() + 6) % 7;
                const isToday = idx === todayIdx;
                const isEarned =
                  (isToday && dailyXp > 0) ||
                  (streakDays > 0 &&
                    idx <= todayIdx &&
                    todayIdx - idx < Math.min(7, streakDays));
                return (
                  <div
                    key={`${dayLabel}-${idx}`}
                    className="flex flex-col items-center gap-1"
                  >
                    <span
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-extrabold transition-colors ${
                        isEarned
                          ? 'bg-amber-400 text-amber-950 shadow-xs'
                          : isToday
                          ? 'bg-indigo-50 ring-2 ring-indigo-500/70 text-indigo-700'
                          : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {isEarned ? (
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      ) : (
                        dayLabel
                      )}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                data-testid="hero-form-sentences-btn"
                onClick={() => handleLaunchUnit(activeUnit, 'retrieval')}
                className="tactile-press w-full min-h-[42px] px-4 py-2 rounded-xl bg-indigo-50/90 hover:bg-indigo-100/90 border border-indigo-200/80 text-indigo-700 font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Layers className="w-4 h-4 shrink-0" />
                <span>Core Sentence Remix (0 New Words)</span>
              </button>
              <button
                type="button"
                data-testid="hero-revise-earlier-btn"
                onClick={() =>
                  onOpenPracticeMode
                    ? onOpenPracticeMode('story')
                    : onNavigateTab('review')
                }
                className="tactile-press w-full min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-700 font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Revise Earlier Units · Story Remix</span>
              </button>
            </div>
          </div>

          {/* 2b. Calm "Next for You" Adaptive Guidance Card */}
          {adaptiveSuggestion && onLaunchAdaptiveTarget && (
            <div
              data-testid="home-adaptive-next-card"
              className="surface-card rounded-3xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Next for you</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('progress')}
                  className="text-xs font-semibold text-slate-400 hover:text-indigo-600 cursor-pointer"
                >
                  Insights
                </button>
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-sm font-extrabold text-slate-900 leading-snug">
                  {adaptiveSuggestion.headline}
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {adaptiveSuggestion.plainReason}
                </p>
              </div>
              <button
                type="button"
                data-testid="home-adaptive-cta-btn"
                onClick={() => onLaunchAdaptiveTarget(adaptiveSuggestion)}
                className="tactile-press w-full min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>{adaptiveSuggestion.ctaLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 3. Milestone Badges Preview Card */}
          <div
            data-testid="home-badges-card"
            className="surface-card rounded-3xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  Milestone Badges
                </h3>
                <p className="text-xs font-medium text-slate-500">
                  {badgeSummary.unlockedCount} of {badgeSummary.totalCount} seals earned
                </p>
              </div>
              <button
                type="button"
                data-testid="home-view-badges-btn"
                onClick={() => onNavigateTab('progress')}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-500 cursor-pointer"
              >
                View all
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 py-1">
              {evaluatedBadges.slice(0, 4).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  title={b.title}
                  onClick={() => onNavigateTab('progress')}
                  className="tactile-press cursor-pointer"
                >
                  <BadgeEmblem
                    iconKey={b.iconKey}
                    tier={b.tier}
                    sealKanji={b.sealKanji}
                    isUnlocked={b.isUnlocked}
                    size="sm"
                  />
                </button>
              ))}
            </div>

            {nextBadge && (
              <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 truncate">
                    Next: {nextBadge.title}
                  </span>
                  <span className="font-mono-tabular font-bold text-indigo-600 shrink-0">
                    {nextBadge.current}/{nextBadge.target}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-500"
                    style={{ width: `${Math.max(6, nextBadge.percent)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* 4. Friendly Cloud Sync Card for Guest Users */}
          {isGuest && onRequestSignIn && (
            <div className="surface-recessed rounded-3xl p-5 space-y-3">
              <div className="space-y-1">
                <h3 className="font-display text-sm font-extrabold text-slate-900">
                  Save progress across devices
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Sign in with Google so your streaks, mastery, and completed units stay synced.
                </p>
              </div>
              <button
                type="button"
                onClick={onRequestSignIn}
                className="tactile-press w-full min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/90 text-slate-900 font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs"
              >
                <LogIn className="w-3.5 h-3.5 text-indigo-600" />
                <span>Sign In with Google</span>
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* ================= UNIT GUIDEBOOK SHEET (Portaled cleanly to body) ================= */}
      {guidebookUnit &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Unit ${guidebookUnit.unitNumber} Guidebook`}
            data-testid="unit-guidebook-modal"
            className="animate-backdrop-in fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setGuidebookUnit(null)}
          >
            <div
              className="animate-sheet-up sm:animate-pop-spring bg-white rounded-t-3xl sm:rounded-3xl border-t-2 sm:border-2 border-slate-200 max-w-lg w-full max-h-[88dvh] overflow-hidden flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Photo Banner Header */}
              <div className="relative h-36 sm:h-40 bg-slate-900 shrink-0">
                <img
                  src={guidebookUnit.imageUrl}
                  alt={guidebookUnit.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-70"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/50 to-transparent" />
                <div className="sm:hidden absolute top-2.5 left-1/2 -translate-x-1/2 w-10 h-1.5 rounded-full bg-white/50" />
                <button
                  type="button"
                  aria-label="Close guidebook"
                  onClick={() => setGuidebookUnit(null)}
                  className="absolute top-3 right-3 w-9 h-9 rounded-full bg-slate-950/60 hover:bg-slate-950/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="absolute bottom-3.5 left-5 right-5 text-white">
                  <div className="text-xs font-bold text-amber-300">
                    Unit {guidebookUnit.unitNumber} Guidebook ·{' '}
                    {guidebookUnit.japaneseTitle}
                  </div>
                  <h3 className="font-display text-2xl font-extrabold">
                    {guidebookUnit.title}
                  </h3>
                </div>
              </div>

              {/* Word Soundboard List */}
              <div className="p-5 overflow-y-auto space-y-3">
                {guidebookUnit.connectsWithSummary && (
                  <div className="rounded-2xl bg-indigo-50/75 border border-indigo-200/80 px-3.5 py-2.5 text-xs font-semibold text-indigo-900">
                    <span className="font-extrabold text-indigo-700">
                      Slow-run spiral:{' '}
                    </span>
                    {guidebookUnit.connectsWithSummary}
                  </div>
                )}
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                  Key Words &amp; Pronunciation
                </div>
                <div className="space-y-2.5">
                  {guidebookUnit.wordsTaught.map((word) => {
                    const key = `gb-${word.id}`;
                    const playing = playingSampleKey === key;
                    return (
                      <div
                        key={word.id}
                        className={`p-3.5 rounded-2xl border-2 flex items-center justify-between gap-3 transition-colors ${
                          playing
                            ? 'bg-indigo-50 border-indigo-400'
                            : 'bg-slate-50/70 border-slate-200/80'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-lg font-extrabold text-slate-900">
                            {word.japanese}
                          </div>
                          <div className="text-xs font-semibold text-slate-500">
                            <span className="text-indigo-700 font-bold">
                              {word.romaji}
                            </span>{' '}
                            · {word.english}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleHearSample(word.japanese, key, false)
                            }
                            aria-label={`Listen to ${word.english}`}
                            className="btn-3d w-10 h-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 border-b-3 border-indigo-800 text-white flex items-center justify-center cursor-pointer"
                          >
                            {playing ? (
                              <AudioWaveBars active barClassName="bg-emerald-300" />
                            ) : (
                              <Volume2 className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleHearSample(word.japanese, key, true)
                            }
                            aria-label={`Listen slowly to ${word.english}`}
                            className="btn-3d w-10 h-10 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-200 border-b-3 text-amber-600 flex items-center justify-center cursor-pointer"
                          >
                            <Turtle className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom CTA Footer */}
              <div className="p-4 pb-safe border-t border-slate-100 bg-slate-50/80 flex items-center gap-2.5">
                {unlockedUnitIds.includes(guidebookUnit.id) ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleLaunchUnit(guidebookUnit, 'guided')}
                      className="btn-3d flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 border-b-4 border-emerald-700 text-slate-950 font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>Start Unit {guidebookUnit.unitNumber}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleLaunchUnit(guidebookUnit, 'retrieval')
                      }
                      className="btn-3d min-h-[48px] px-4 py-2.5 rounded-2xl bg-white hover:bg-slate-50 border-2 border-slate-200 border-b-4 text-slate-800 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Layers className="w-4 h-4 text-indigo-600" />
                      <span>Sentences</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setGuidebookUnit(null)}
                    className="btn-3d w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 border-b-4 border-indigo-800 text-white font-extrabold text-sm cursor-pointer"
                  >
                    Got It — Back to Path
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
