import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { FlyScoreEvent } from '../types/game';

interface FlyingScoreOverlayProps {
  event: FlyScoreEvent | null;
  simplifiedEffects: boolean;
}

interface Trajectory {
  id: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export const FlyingScoreOverlay: React.FC<FlyingScoreOverlayProps> = ({
  event,
  simplifiedEffects,
}) => {
  const [trajectory, setTrajectory] = useState<Trajectory | null>(null);

  useEffect(() => {
    if (!event) {
      setTrajectory(null);
      return;
    }

    const startX = window.innerWidth / 2;
    const startY = window.innerHeight * 0.56;
    const targetEl = document.querySelector(
      `[data-team-score-id="${event.teamId}"]`,
    ) as HTMLElement | null;

    let endX = startX;
    let endY = 86;
    if (targetEl) {
      const rect = targetEl.getBoundingClientRect();
      endX = rect.left + rect.width / 2;
      endY = rect.top + rect.height / 2;
    }

    setTrajectory({
      id: event.id,
      startX,
      startY,
      endX,
      endY,
    });
  }, [event]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[90] overflow-hidden">
      <AnimatePresence>
        {trajectory && (
          <motion.div
            key={trajectory.id}
            initial={
              simplifiedEffects
                ? {
                    x: trajectory.endX - 42,
                    y: trajectory.endY - 22,
                    scale: 1,
                    opacity: 1,
                  }
                : {
                    x: trajectory.startX - 48,
                    y: trajectory.startY - 28,
                    scale: 0.75,
                    opacity: 0,
                  }
            }
            animate={
              simplifiedEffects
                ? {
                    x: trajectory.endX - 42,
                    y: trajectory.endY - 26,
                    scale: 1.05,
                    opacity: 0,
                  }
                : {
                    x: [
                      trajectory.startX - 48,
                      (trajectory.startX + trajectory.endX) / 2 - 44,
                      trajectory.endX - 38,
                    ],
                    y: [
                      trajectory.startY - 28,
                      Math.min(trajectory.startY, trajectory.endY) - 60,
                      trajectory.endY - 22,
                    ],
                    scale: [1.35, 1.15, 0.78],
                    opacity: [1, 1, 0],
                  }
            }
            transition={{
              duration: simplifiedEffects ? 0.35 : 0.88,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="absolute top-0 left-0 flex items-center justify-center rounded-full border border-[#E9BC64]/80 bg-gradient-to-br from-[#F6DFA4] via-[#E9BC64] to-[#C88E2B] px-5 py-2 font-broadcast text-2xl font-extrabold text-[#091326] shadow-[0_0_32px_rgba(233,188,100,0.7)]"
          >
            +10
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
