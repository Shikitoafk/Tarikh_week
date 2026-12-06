import React from 'react';
import type { TimerState } from '../types/game';

interface TimerRingProps {
  timer: TimerState;
  size?: 'md' | 'lg';
}

export const TimerRing: React.FC<TimerRingProps> = ({ timer, size = 'md' }) => {
  const { duration, remaining, isRunning, expired } = timer;
  const isUrgent = remaining > 0 && remaining <= 5;
  const ratio = duration > 0 ? Math.max(0, Math.min(1, remaining / duration)) : 0;

  const boxSize = size === 'lg' ? 148 : 116;
  const strokeWidth = size === 'lg' ? 7 : 6;
  const radius = (boxSize - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  // Ring fills as time elapses (progress = 1 - ratio)
  const filledDash = circumference * (1 - ratio);

  const ringColor = expired
    ? '#F25F5C'
    : isUrgent
      ? '#F25F5C'
      : '#10C5C7';

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className={`relative flex items-center justify-center rounded-full transition-transform duration-300 ${
          isUrgent && isRunning ? 'scale-105' : ''
        }`}
        style={{ width: boxSize, height: boxSize }}
      >
        {/* Outer soft ambient glow */}
        <div
          className="pointer-events-none absolute inset-1 rounded-full blur-md transition-opacity duration-300"
          style={{
            background: ringColor,
            opacity: isRunning ? (isUrgent ? 0.28 : 0.16) : expired ? 0.2 : 0.06,
          }}
        />
        <svg
          width={boxSize}
          height={boxSize}
          viewBox={`0 0 ${boxSize} ${boxSize}`}
          className="-rotate-90"
        >
          <circle
            cx={boxSize / 2}
            cy={boxSize / 2}
            r={radius}
            fill="rgba(9, 19, 38, 0.86)"
            stroke="rgba(244, 247, 251, 0.1)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={boxSize / 2}
            cy={boxSize / 2}
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${circumference}`}
            strokeDashoffset={circumference - filledDash}
            style={{
              transition: 'stroke-dashoffset 0.55s linear, stroke 0.25s ease',
            }}
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className={`font-broadcast tabular-nums font-bold tracking-tight transition-colors ${
              size === 'lg' ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl'
            } ${
              expired
                ? 'text-[#F25F5C]'
                : isUrgent
                  ? 'text-[#F25F5C]'
                  : 'text-[#F4F7FB]'
            }`}
          >
            {remaining}
          </span>
          <span className="text-[11px] font-semibold tracking-wider text-[#9BB0CE] uppercase">
            сек
          </span>
        </div>
      </div>

      {expired && (
        <div className="rounded-full border border-[#F25F5C]/50 bg-[#F25F5C]/15 px-3.5 py-1 text-xs font-bold tracking-wider text-[#FFD3D2] shadow-[0_0_20px_rgba(242,95,92,0.3)]">
          УАҚЫТ АЯҚТАЛДЫ
        </div>
      )}
    </div>
  );
};
