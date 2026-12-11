import React, { useEffect, useId, useRef, useState } from 'react';

/**
 * AudioWaveBars — Crisp 4-bar audio equalizer that animates while Japanese TTS plays.
 */
export const AudioWaveBars: React.FC<{
  active?: boolean;
  colorClass?: string;
  barClassName?: string;
  className?: string;
}> = ({ active = true, colorClass, barClassName, className = '' }) => {
  const barColor = barClassName || colorClass || 'bg-current';
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-end gap-[2.5px] h-3.5 ${className}`}
    >
      <span
        className={`w-[2.5px] rounded-full ${barColor} ${
          active ? 'h-full animate-sound-wave-1' : 'h-1.5 opacity-60'
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full ${barColor} ${
          active ? 'h-full animate-sound-wave-2' : 'h-2.5 opacity-80'
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full ${barColor} ${
          active ? 'h-full animate-sound-wave-3' : 'h-2 opacity-70'
        }`}
      />
      <span
        className={`w-[2.5px] rounded-full ${barColor} ${
          active ? 'h-full animate-sound-wave-1' : 'h-1 opacity-55'
        }`}
      />
    </span>
  );
};

/**
 * RadialProgressRing — Apple Fitness / Duolingo style smooth SVG ring gauge.
 */
export const RadialProgressRing: React.FC<{
  percent?: number;
  progress?: number;
  size?: number;
  strokeWidth?: number;
  trackColor?: string;
  fillColor?: string;
  trackClassName?: string;
  strokeClassName?: string;
  children?: React.ReactNode;
  className?: string;
}> = ({
  percent,
  progress,
  size = 56,
  strokeWidth = 5,
  trackColor = '#E2E8F0',
  fillColor = '#10B981',
  trackClassName,
  strokeClassName,
  children,
  className = '',
}) => {
  const value = progress ?? percent ?? 0;
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackClassName ? 'currentColor' : trackColor}
          className={trackClassName}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeClassName ? 'currentColor' : fillColor}
          className={strokeClassName}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition: 'stroke-dashoffset 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      </svg>
      {children && (
        <div className="absolute inset-0 flex items-center justify-center">
          {children}
        </div>
      )}
    </div>
  );
};

/**
 * AnimatedNumber — Smoothly eases tabular numeric changes (XP / Streak / Counts).
 */
export const AnimatedNumber: React.FC<{
  value: number;
  className?: string;
}> = ({ value, className = '' }) => {
  const [displayed, setDisplayed] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const startVal = prevRef.current;
    const diff = value - startVal;
    prevRef.current = value;

    if (diff === 0) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || Math.abs(diff) <= 1) {
      setDisplayed(value);
      return;
    }

    const duration = 380;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Ease out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayed(Math.round(startVal + diff * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value]);

  return <span className={`font-mono-tabular ${className}`}>{displayed}</span>;
};

/**
 * SeigaihaWaveBackdrop — Traditional Japanese wave pattern at whisper-soft opacity
 * for authentic brand depth inside hero banners and chapter headers.
 */
export const SeigaihaWaveBackdrop: React.FC<{ className?: string }> = ({
  className = '',
}) => {
  const rawId = useId();
  const patternId = `nami-seigaiha-${rawId.replace(/:/g, '')}`;
  return (
    <svg
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 w-full h-full ${className}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <pattern
          id={patternId}
          width="48"
          height="24"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 24a12 12 0 0 1 24 0M24 24a12 12 0 0 1 24 0M12 12a12 12 0 0 1 24 0M-12 12a12 12 0 0 1 24 0M36 12a12 12 0 0 1 24 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <path
            d="M6 24a6 6 0 0 1 12 0M30 24a6 6 0 0 1 12 0M18 12a6 6 0 0 1 12 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            opacity="0.7"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
};
