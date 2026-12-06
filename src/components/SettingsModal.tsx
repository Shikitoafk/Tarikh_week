import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Clock, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';
import type { TimerDuration } from '../types/game';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const TIMER_OPTIONS: TimerDuration[] = [30, 45, 60];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
}) => {
  const { state, dispatch, showToast } = useGame();
  const { snapshot, controlTimer } = useMultiplayer();
  const activeDuration = snapshot
    ? snapshot.session.timerDuration
    : state.timer.duration;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-[#040914]/80 p-4 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            className="stage-panel relative w-full max-w-lg rounded-2xl p-6 sm:p-7"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Жабу"
              className="absolute top-4 right-4 rounded-lg p-1.5 text-[#9BB0CE] transition hover:bg-white/10 hover:text-[#F4F7FB]"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="mb-1 font-display text-2xl font-bold text-[#F4F7FB]">
              Ойын баптаулары
            </h2>
            <p className="mb-6 text-sm text-[#9BB0CE]">
              Дыбыс, таймер және анимация сапасын ойын барысында реттеуге болады.
            </p>

            <div className="space-y-5">
              {/* Timer duration */}
              <div>
                <div className="mb-2.5 flex items-center gap-2 text-xs font-bold tracking-wider text-[#9BB0CE] uppercase">
                  <Clock className="h-4 w-4 text-[#10C5C7]" />
                  Сұраққа берілетін уақыт
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {TIMER_OPTIONS.map((sec) => {
                    const active = activeDuration === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          if (snapshot) {
                            void controlTimer('set_duration', sec);
                          } else {
                            dispatch({
                              type: 'SET_TIMER_DURATION',
                              duration: sec,
                            });
                          }
                          showToast(`Таймер ${sec} секундқа орнатылды`);
                        }}
                        className={`rounded-xl border py-2.5 font-broadcast text-sm font-bold tabular-nums transition ${
                          active
                            ? 'border-[#10C5C7] bg-[#10C5C7]/20 text-[#10C5C7]'
                            : 'border-white/10 bg-[#091326]/65 text-[#C8D6EA] hover:border-white/25'
                        }`}
                      >
                        {sec} сек
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sound toggle */}
              <div className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#091326]/60 px-4 py-3.5">
                <div className="flex items-center gap-3">
                  {state.soundEnabled ? (
                    <Volume2 className="h-5 w-5 text-[#10C5C7]" />
                  ) : (
                    <VolumeX className="h-5 w-5 text-[#9BB0CE]" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-[#F4F7FB]">
                      Дыбыстық эффектілер
                    </div>
                    <div className="text-xs text-[#9BB0CE]">
                      Карточка, жауап және таймер дыбыстары
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'TOGGLE_SOUND' })}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                    state.soundEnabled
                      ? 'bg-[#10C5C7] text-[#091326]'
                      : 'border border-white/15 bg-white/5 text-[#C8D6EA]'
                  }`}
                >
                  {state.soundEnabled ? 'Қосулы' : 'Өшірулі'}
                </button>
              </div>

              {/* Simplified effects toggle */}
              <div className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#091326]/60 px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <Sparkles className="h-5 w-5 text-[#E9BC64]" />
                  <div>
                    <div className="text-sm font-semibold text-[#F4F7FB]">
                      Жеңілдетілген анимациялар
                    </div>
                    <div className="text-xs text-[#9BB0CE]">
                      Орташа ноутбуктерде бірқалыпты жұмыс үшін
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'TOGGLE_SIMPLIFIED_EFFECTS' })}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                    state.simplifiedEffects
                      ? 'bg-[#E9BC64] text-[#091326]'
                      : 'border border-white/15 bg-white/5 text-[#C8D6EA]'
                  }`}
                >
                  {state.simplifiedEffects ? 'Қосулы' : 'Өшірулі'}
                </button>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[#10C5C7] px-6 py-2.5 text-sm font-bold text-[#091326] transition hover:bg-[#27dcde]"
              >
                Дайын
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
