import React from 'react';

export const OrnamentDivider: React.FC<{
  className?: string;
  tone?: 'gold' | 'cyan';
}> = ({ className = '', tone = 'gold' }) => {
  const strokeColor = tone === 'gold' ? '#E9BC64' : '#10C5C7';
  return (
    <div
      className={`flex items-center justify-center gap-3 select-none ${className}`}
      aria-hidden="true"
    >
      <div
        className="h-px flex-1"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${strokeColor}66 100%)`,
        }}
      />
      <svg
        width="54"
        height="18"
        viewBox="0 0 54 18"
        fill="none"
        className="shrink-0 opacity-85"
      >
        <path
          d="M27 2L33 9L27 16L21 9L27 2Z"
          stroke={strokeColor}
          strokeWidth="1.2"
        />
        <circle cx="27" cy="9" r="1.8" fill={strokeColor} />
        <path
          d="M17 9C14 5.5 10 5.5 7 9C10 12.5 14 12.5 17 9Z"
          stroke={strokeColor}
          strokeWidth="1"
          strokeOpacity="0.7"
        />
        <path
          d="M37 9C40 5.5 44 5.5 47 9C44 12.5 40 12.5 37 9Z"
          stroke={strokeColor}
          strokeWidth="1"
          strokeOpacity="0.7"
        />
      </svg>
      <div
        className="h-px flex-1"
        style={{
          background: `linear-gradient(90deg, ${strokeColor}66 0%, transparent 100%)`,
        }}
      />
    </div>
  );
};

export const CornerOrnament: React.FC<{
  position: 'tl' | 'tr' | 'bl' | 'br';
  className?: string;
}> = ({ position, className = '' }) => {
  const transforms: Record<typeof position, string> = {
    tl: '',
    tr: 'scale-x-[-1]',
    bl: 'scale-y-[-1]',
    br: 'scale-x-[-1] scale-y-[-1]',
  };
  const posClasses: Record<typeof position, string> = {
    tl: 'top-3 left-3',
    tr: 'top-3 right-3',
    bl: 'bottom-3 left-3',
    br: 'bottom-3 right-3',
  };

  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none absolute opacity-45 ${posClasses[position]} ${transforms[position]} ${className}`}
    >
      <path
        d="M1 24V7C1 3.68629 3.68629 1 7 1H24"
        stroke="#E9BC64"
        strokeWidth="1.2"
      />
      <path
        d="M5 17V8C5 6.34315 6.34315 5 8 5H17"
        stroke="#10C5C7"
        strokeWidth="1"
        strokeOpacity="0.7"
      />
      <circle cx="9" cy="9" r="1.4" fill="#E9BC64" />
    </svg>
  );
};

export const ShanyrakHalo: React.FC<{ className?: string }> = ({
  className = '',
}) => (
  <svg
    viewBox="0 0 400 400"
    fill="none"
    aria-hidden="true"
    className={`pointer-events-none select-none ${className}`}
  >
    <circle
      cx="200"
      cy="200"
      r="192"
      stroke="url(#shanyrakGold)"
      strokeWidth="0.9"
      strokeDasharray="6 6"
      opacity="0.4"
    />
    <circle
      cx="200"
      cy="200"
      r="152"
      stroke="url(#shanyrakCyan)"
      strokeWidth="1"
      opacity="0.35"
    />
    <circle
      cx="200"
      cy="200"
      r="102"
      stroke="url(#shanyrakGold)"
      strokeWidth="1.2"
      opacity="0.45"
    />
    {/* Kuldireuish crossbars */}
    <path
      d="M114 148 Q200 185 286 148 M114 252 Q200 215 286 252 M148 114 Q185 200 148 286 M252 114 Q215 200 252 286"
      stroke="#E9BC64"
      strokeWidth="0.9"
      opacity="0.35"
    />
    {/* Radial rays */}
    {Array.from({ length: 16 }).map((_, i) => {
      const angle = (i * Math.PI) / 8;
      const x1 = 200 + Math.cos(angle) * 102;
      const y1 = 200 + Math.sin(angle) * 102;
      const x2 = 200 + Math.cos(angle) * 152;
      const y2 = 200 + Math.sin(angle) * 152;
      return (
        <line
          key={i}
          x1={x1.toFixed(1)}
          y1={y1.toFixed(1)}
          x2={x2.toFixed(1)}
          y2={y2.toFixed(1)}
          stroke="#10C5C7"
          strokeWidth="0.8"
          opacity="0.32"
        />
      );
    })}
    <defs>
      <linearGradient id="shanyrakGold" x1="0" y1="0" x2="400" y2="400">
        <stop offset="0%" stopColor="#E9BC64" stopOpacity="0.9" />
        <stop offset="50%" stopColor="#F4F7FB" stopOpacity="0.2" />
        <stop offset="100%" stopColor="#E9BC64" stopOpacity="0.8" />
      </linearGradient>
      <linearGradient id="shanyrakCyan" x1="400" y1="0" x2="0" y2="400">
        <stop offset="0%" stopColor="#10C5C7" stopOpacity="0.85" />
        <stop offset="100%" stopColor="#10C5C7" stopOpacity="0.15" />
      </linearGradient>
    </defs>
  </svg>
);
