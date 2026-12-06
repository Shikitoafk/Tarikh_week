import React, { useEffect, useRef } from 'react';

interface ConfettiCanvasProps {
  active: boolean;
  simplifiedEffects: boolean;
}

interface Ribbon {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  color: string;
  alpha: number;
}

const COLORS = ['#E9BC64', '#F6DFA4', '#D49F41', '#10C5C7', '#F4F7FB'];

export const ConfettiCanvas: React.FC<ConfettiCanvasProps> = ({
  active,
  simplifiedEffects,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active || simplifiedEffects) return;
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

    const count = Math.min(110, Math.max(55, Math.floor(width / 16)));
    const ribbons: Ribbon[] = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * -height,
      w: 6 + Math.random() * 6,
      h: 10 + Math.random() * 8,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 1.8 + Math.random() * 2.4,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.08,
      color: COLORS[idx % COLORS.length],
      alpha: 0.7 + Math.random() * 0.3,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const r of ribbons) {
        r.x += r.vx + Math.sin(r.y * 0.015) * 0.5;
        r.y += r.vy;
        r.angle += r.spin;

        if (r.y > height + 24) {
          r.y = -24;
          r.x = Math.random() * width;
        }

        ctx.save();
        ctx.translate(r.x, r.y);
        ctx.rotate(r.angle);
        ctx.globalAlpha = r.alpha;
        ctx.fillStyle = r.color;
        ctx.fillRect(-r.w / 2, -r.h / 2, r.w, r.h);
        ctx.restore();
      }
      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
    };
  }, [active, simplifiedEffects]);

  if (!active || simplifiedEffects) return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-10 h-full w-full"
      aria-hidden="true"
    />
  );
};
