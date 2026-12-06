import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface CountdownOverlayProps {
  digit: number | null;
}

export const CountdownOverlay: React.FC<CountdownOverlayProps> = ({
  digit,
}) => {
  return (
    <AnimatePresence>
      {digit !== null && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#040914]/90 backdrop-blur-lg"
        >
          <div className="mb-4 font-broadcast text-xs font-extrabold tracking-[0.28em] text-[#10C5C7] uppercase sm:text-sm">
            ОЙЫН БАСТАЛАДЫ
          </div>
          <motion.div
            key={digit}
            initial={{ scale: 0.55, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.35, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="font-display gold-shimmer-text text-[8rem] leading-none font-bold drop-shadow-[0_0_50px_rgba(233,188,100,0.45)] sm:text-[11rem]"
          >
            {digit}
          </motion.div>
          <div className="mt-4 text-sm font-semibold text-[#9BB0CE]">
            Дайындалыңыз...
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
