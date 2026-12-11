import React, { useEffect, useState } from 'react';
import {
  Compass,
  MessageCircle,
  BookOpen,
  User,
  Mic,
  Flame,
  Zap,
  Coins,
  LogIn,
} from 'lucide-react';
import { AuthUserSummary } from '../types/nami';
import {
  subscribeNamiVoiceState,
  getNamiVoiceBroadcastState,
} from '../utils/audioController';
import { AudioWaveBars, AnimatedNumber } from './MotionPrimitives';

export type MainTab = 'home' | 'session' | 'explore' | 'review' | 'progress';

interface NavStats {
  streakDays: number;
  totalXp: number;
  coins: number;
  level: number;
}

interface TopNavProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
  onPrimaryAction: () => void;
  primaryActionLabel: string;
  onOpenListenMic?: () => void;
  authUser?: AuthUserSummary | null;
  onRequestSignIn?: () => void;
  stats?: NavStats;
}

const NAV_ITEMS: Array<{
  id: MainTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Learn', icon: Compass },
  { id: 'explore', label: 'Scenarios', icon: MessageCircle },
  { id: 'review', label: 'Practice', icon: BookOpen },
  { id: 'progress', label: 'Profile', icon: User },
];

/**
 * Clean NAMI Wave Brand Mark (inline SVG — zero external asset risk)
 */
export const NamiLogoMark: React.FC<{ size?: 'sm' | 'md' }> = ({
  size = 'md',
}) => {
  const dim = size === 'sm' ? 'w-7 h-7 rounded-xl' : 'w-9 h-9 rounded-2xl';
  return (
    <span
      aria-hidden="true"
      className={`${dim} bg-indigo-600 text-white inline-flex items-center justify-center shadow-[0_3px_0_0_#3730A3] shrink-0`}
    >
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
        <path
          d="M3.5 14.5C5.5 10 8.5 8 11.5 11.5C14 14.5 17 13.5 20.5 9.5"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M5 18C7.5 15.5 10.5 15.5 13 17C15.5 18.5 18 17.5 20 15.5"
          stroke="#6EE7B7"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
};

/**
 * Desktop Left Navigation Rail (Duolingo / Busuu Web App Pattern)
 */
export const DesktopSidebarNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenListenMic,
  authUser,
  onRequestSignIn,
}) => {
  const [voiceState, setVoiceState] = useState(() =>
    getNamiVoiceBroadcastState()
  );

  useEffect(() => {
    return subscribeNamiVoiceState((nextState) => {
      setVoiceState(nextState);
    });
  }, []);

  if (activeTab === 'session') return null;

  const userInitial = (
    authUser?.displayName?.trim()?.[0] ||
    authUser?.email?.trim()?.[0] ||
    'N'
  ).toUpperCase();

  return (
    <aside
      aria-label="Main navigation"
      className="hidden md:flex flex-col justify-between sticky top-0 h-screen w-[228px] lg:w-[248px] shrink-0 bg-white border-r border-slate-200/75 px-4 py-6 z-30"
    >
      <div className="space-y-8">
        {/* Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="flex items-center gap-2.5 px-2.5 text-left cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <NamiLogoMark size="md" />
          <span className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
            nami
          </span>
        </button>

        {/* Primary Destinations */}
        <nav aria-label="Primary destinations" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isCurrent = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isCurrent ? 'page' : undefined}
                className={`tactile-press w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl flex items-center gap-3 text-[15px] tracking-tight transition-colors cursor-pointer whitespace-nowrap ${
                  isCurrent
                    ? 'bg-indigo-50/90 text-indigo-700 font-extrabold ring-1 ring-indigo-600/15'
                    : 'text-slate-600 font-semibold hover:bg-slate-100/75 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-[19px] h-[19px] shrink-0 ${
                    isCurrent ? 'text-indigo-600 stroke-[2.3]' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Utility Actions: Voice Mic + Account */}
      <div className="space-y-2.5 pt-4 border-t border-slate-200/70">
        {onOpenListenMic && (
          <button
            type="button"
            data-testid="nami-listen-mic-btn"
            onClick={onOpenListenMic}
            aria-label="Open Universal NAMI Voice and In-Built Listen Microphone"
            className={`tactile-press w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2.5 cursor-pointer transition-colors ${
              voiceState.isSpeaking
                ? 'bg-indigo-600 border-indigo-700 text-white'
                : 'bg-slate-50/80 hover:bg-slate-100 border-slate-200/80 text-slate-700'
            }`}
          >
            {voiceState.isSpeaking ? (
              <AudioWaveBars active barClassName="bg-emerald-300" />
            ) : (
              <Mic className="w-4 h-4 shrink-0 text-emerald-600" />
            )}
            <span className="truncate">
              {voiceState.isSpeaking ? 'Speaking…' : 'Voice & Mic Studio'}
            </span>
          </button>
        )}

        {authUser && !authUser.isGuest ? (
          <button
            type="button"
            data-testid="topnav-account-btn"
            onClick={() => onSelectTab('progress')}
            aria-label={`Account profile for ${authUser.displayName}`}
            className="tactile-press w-full min-h-[48px] px-2.5 py-2 rounded-2xl hover:bg-slate-100/80 flex items-center gap-2.5 cursor-pointer text-left"
          >
            {authUser.photoURL ? (
              <img
                src={authUser.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <span className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                {userInitial}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-900 truncate">
                {authUser.displayName}
              </div>
              <div className="text-[11px] text-emerald-600 font-semibold">
                Cloud Synced
              </div>
            </div>
          </button>
        ) : (
          onRequestSignIn && (
            <button
              type="button"
              data-testid="topnav-signin-btn"
              onClick={onRequestSignIn}
              className="tactile-press w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Save Progress</span>
            </button>
          )
        )}
      </div>
    </aside>
  );
};

/**
 * Clean Mobile Top Status Bar (Duolingo / Speak Pattern: Brand + Live Unboxed Metrics + Mic)
 */
export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  onSelectTab,
  onOpenListenMic,
  stats,
}) => {
  const [voiceState, setVoiceState] = useState(() =>
    getNamiVoiceBroadcastState()
  );

  useEffect(() => {
    return subscribeNamiVoiceState((nextState) => {
      setVoiceState(nextState);
    });
  }, []);

  if (activeTab === 'session') return null;

  return (
    <header className="md:hidden sticky top-0 z-30 h-14 pt-safe bg-white/92 backdrop-blur-md border-b border-slate-100">
      <div className="h-full px-4 flex items-center justify-between gap-3">
        {/* Left: Compact NAMI Wave Logo */}
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="flex items-center gap-2 cursor-pointer shrink-0"
        >
          <NamiLogoMark size="sm" />
          <span className="font-display text-lg font-extrabold tracking-tight text-indigo-600">
            nami
          </span>
        </button>

        {/* Center/Right: Clean Unboxed Live Metrics (Zero Pill Clutter!) */}
        <div className="flex items-center gap-4">
          <div
            className="flex items-center gap-1 text-amber-500 font-mono-tabular text-sm font-bold"
            aria-label={`${stats?.streakDays ?? 0} day streak`}
          >
            <Flame
              className={`w-[18px] h-[18px] fill-amber-500 ${
                (stats?.streakDays ?? 0) > 0 ? 'animate-flame-flicker' : ''
              }`}
            />
            <span>{stats?.streakDays ?? 0}</span>
          </div>

          <div
            className="flex items-center gap-1 text-emerald-600 font-mono-tabular text-sm font-bold"
            aria-label={`${stats?.totalXp ?? 0} XP`}
          >
            <Zap className="w-[17px] h-[17px] fill-emerald-500 text-emerald-500" />
            <AnimatedNumber value={stats?.totalXp ?? 0} />
          </div>

          <div
            className="flex items-center gap-1 text-amber-600 font-mono-tabular text-sm font-bold"
            aria-label={`${stats?.coins ?? 0} Nami Coins`}
          >
            <Coins className="w-[17px] h-[17px]" />
            <span>{stats?.coins ?? 0}</span>
          </div>

          {onOpenListenMic && (
            <button
              type="button"
              data-testid="nami-listen-mic-mobile-btn"
              onClick={onOpenListenMic}
              aria-label="Open Universal NAMI Voice and Listen Microphone"
              className={`tactile-press w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                voiceState.isSpeaking
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {voiceState.isSpeaking ? (
                <AudioWaveBars active barClassName="bg-emerald-300" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

/**
 * Airy Translucent Mobile Bottom Tab Bar (iOS / Duolingo Native Feel)
 */
export const MobileBottomNav: React.FC<{
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
}> = ({ activeTab, onSelectTab }) => {
  if (activeTab === 'session') return null;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      data-testid="mobile-bottom-nav"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/94 backdrop-blur-lg border-t border-slate-200/75 px-3 pt-1.5 pb-[calc(0.35rem+env(safe-area-inset-bottom,0px))]"
    >
      <div className="grid grid-cols-4 items-center max-w-md mx-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isCurrent = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isCurrent ? 'page' : undefined}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors cursor-pointer active:scale-95 ${
                isCurrent
                  ? 'text-indigo-600 font-extrabold'
                  : 'text-slate-400 hover:text-slate-700 font-semibold'
              }`}
            >
              {isCurrent && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-indigo-600"
                />
              )}
              <span
                className={`w-10 h-7 rounded-full flex items-center justify-center transition-colors ${
                  isCurrent ? 'bg-indigo-50/90' : 'bg-transparent'
                }`}
              >
                <Icon
                  key={isCurrent ? `${item.id}-active` : item.id}
                  className={`w-[21px] h-[21px] ${
                    isCurrent ? 'animate-nav-bounce text-indigo-600' : ''
                  }`}
                />
              </span>
              <span className="text-[11px] leading-none tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
