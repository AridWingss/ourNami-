import React from 'react';

interface CelebrationBurstProps {
  active?: boolean;
  className?: string;
}

interface BurstParticle {
  id: number;
  dx: string;
  dy: string;
  rot: string;
  delay: string;
  color: string;
  shape: 'petal' | 'star' | 'diamond';
}

const BURST_PARTICLES: BurstParticle[] = [
  { id: 1, dx: '-96px', dy: '-74px', rot: '-42deg', delay: '0ms', color: '#10B981', shape: 'star' },
  { id: 2, dx: '-58px', dy: '-104px', rot: '28deg', delay: '30ms', color: '#F59E0B', shape: 'diamond' },
  { id: 3, dx: '0px', dy: '-112px', rot: '-18deg', delay: '15ms', color: '#6366F1', shape: 'petal' },
  { id: 4, dx: '62px', dy: '-102px', rot: '48deg', delay: '40ms', color: '#F43F5E', shape: 'petal' },
  { id: 5, dx: '102px', dy: '-70px', rot: '-35deg', delay: '20ms', color: '#10B981', shape: 'diamond' },
  { id: 6, dx: '112px', dy: '-14px', rot: '60deg', delay: '50ms', color: '#F59E0B', shape: 'star' },
  { id: 7, dx: '92px', dy: '48px', rot: '-52deg', delay: '25ms', color: '#6366F1', shape: 'petal' },
  { id: 8, dx: '-108px', dy: '-18px', rot: '-64deg', delay: '45ms', color: '#F43F5E', shape: 'petal' },
  { id: 9, dx: '-88px', dy: '46px', rot: '38deg', delay: '35ms', color: '#F59E0B', shape: 'diamond' },
  { id: 10, dx: '-36px', dy: '-62px', rot: '18deg', delay: '60ms', color: '#34D399', shape: 'petal' },
  { id: 11, dx: '40px', dy: '-64px', rot: '-26deg', delay: '55ms', color: '#818CF8', shape: 'star' },
  { id: 12, dx: '20px', dy: '-88px', rot: '72deg', delay: '10ms', color: '#FBBF24', shape: 'diamond' },
];

/**
 * CelebrationBurst — Compositor-only radial burst of sakura petals, stars, and gold diamonds.
 * Automatically disabled under prefers-reduced-motion.
 */
export const CelebrationBurst: React.FC<CelebrationBurstProps> = ({
  active = true,
  className = '',
}) => {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible ${className}`}
    >
      {BURST_PARTICLES.map((p) => (
        <span
          key={p.id}
          className="animate-confetti-burst absolute"
          style={
            {
              '--burst-x': p.dx,
              '--burst-y': p.dy,
              '--burst-rot': p.rot,
              animationDelay: p.delay,
            } as React.CSSProperties
          }
        >
          {p.shape === 'star' ? (
            <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill={p.color}>
              <path d="M8 0.5L10.1 5.6L15.5 6.1L11.4 9.7L12.6 15L8 12.1L3.4 15L4.6 9.7L0.5 6.1L5.9 5.6L8 0.5Z" />
            </svg>
          ) : p.shape === 'petal' ? (
            <svg viewBox="0 0 14 18" className="w-3 h-3.5" fill={p.color}>
              <path d="M7 0.5C11 4 13.5 8.5 12 13.5C10.8 16.5 8.5 17.5 7 15.5C5.5 17.5 3.2 16.5 2 13.5C0.5 8.5 3 4 7 0.5Z" />
            </svg>
          ) : (
            <span
              className="block w-2.5 h-2.5 rounded-[3px] rotate-45"
              style={{ backgroundColor: p.color }}
            />
          )}
        </span>
      ))}
    </div>
  );
};
