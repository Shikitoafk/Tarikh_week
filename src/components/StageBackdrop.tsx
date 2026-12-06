import React, { useEffect, useRef } from 'react';

interface StageBackdropProps {
  simplifiedEffects: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  gold: boolean;
}

export const StageBackdrop: React.FC<StageBackdropProps> = ({
  simplifiedEffects,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (simplifiedEffects) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    const count = Math.min(34, Math.max(16, Math.floor(width / 55)));
    const particles: Particle[] = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.15 - Math.random() * 0.25,
      r: 0.9 + Math.random() * 1.5,
      alpha: 0.14 + Math.random() * 0.28,
      gold: idx % 3 === 0,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) {
          p.y = height + 10;
          p.x = Math.random() * width;
        }
        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.gold
          ? `rgba(233, 188, 100, ${p.alpha})`
          : `rgba(16, 197, 199, ${p.alpha})`;
        ctx.fill();
      }
      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
    };
  }, [simplifiedEffects]);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#091326]"
      aria-hidden="true"
    >
      {/* Top turquoise auditorium spotlight */}
      <div
        className="absolute -top-40 left-1/2 h-[540px] w-[1100px] -translate-x-1/2 rounded-full opacity-30 blur-[130px]"
        style={{
          background:
            'radial-gradient(circle, rgba(16,197,199,0.55) 0%, rgba(22,38,64,0.18) 55%, transparent 75%)',
        }}
      />
      {/* Warm gold lower stage rim */}
      <div
        className="absolute -bottom-52 left-1/2 h-[420px] w-[900px] -translate-x-1/2 rounded-full opacity-20 blur-[140px]"
        style={{
          background:
            'radial-gradient(circle, rgba(233,188,100,0.45) 0%, transparent 70%)',
        }}
      />
      {/* Subtle architectural perspective lines */}
      <div
        className="absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(244,247,251,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(244,247,251,0.35) 1px, transparent 1px)',
          backgroundSize: '112px 112px',
        }}
      />
      {/* Subtle vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 48%, rgba(4, 9, 20, 0.72) 100%)',
        }}
      />
      {!simplifiedEffects && (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full opacity-80"
        />
      )}
    </div>
  );
};
