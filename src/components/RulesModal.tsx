import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Award, Grid3X3, Keyboard, X, Zap } from 'lucide-react';
import { OrnamentDivider } from './KazakhOrnament';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Space', desc: 'Таймерді бастау / кідірту' },
  { keys: 'R', desc: 'Таймерді қайта бастау' },
  { keys: 'Enter / A', desc: 'Дұрыс жауапты көрсету немесе жасыру' },
  { keys: '1 – 6', desc: 'Командаға +10 балл беру (Брейн-рингте — белгі беру)' },
  { keys: '0 / X', desc: 'Сұрақты баллсыз аяқтау' },
  { keys: 'Ctrl + Z', desc: 'Соңғы әрекетті болдырмау' },
  { keys: 'H', desc: 'Жүргізуші панелін ашу / жабу' },
  { keys: 'F', desc: 'Толық экран режимі' },
  { keys: 'M', desc: 'Дыбысты қосу / өшіру' },
];

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-[#040914]/82 p-4 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            className="stage-panel-cyan relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl p-6 sm:p-8"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Жабу"
              className="absolute top-5 right-5 rounded-xl border border-white/10 bg-white/5 p-2 text-[#9BB0CE] transition hover:bg-white/10 hover:text-[#F4F7FB]"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="mb-2 text-xs font-bold tracking-[0.22em] text-[#10C5C7] uppercase">
              ЗЕРДЕ · ОЙЫН ЕРЕЖЕЛЕРІ
            </div>
            <h2 className="font-display text-2xl font-bold text-[#F4F7FB] sm:text-3xl">
              Білім мен логика сайысының тәртібі
            </h2>

            <OrnamentDivider className="my-5" tone="gold" />

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[#10C5C7]/25 bg-[#091326]/65 p-5">
                <div className="mb-2.5 flex items-center gap-2.5 text-[#10C5C7]">
                  <Grid3X3 className="h-5 w-5" />
                  <h3 className="font-broadcast text-base font-bold">
                    1-режим: «Тақырыптар»
                  </h3>
                </div>
                <ul className="space-y-2 text-sm leading-relaxed text-[#D0DCEF]">
                  <li>• Ойын алаңында 5 санат және әр санатта 10 жабық карточка бар (барлығы 50 сұрақ).</li>
                  <li>• Командалар кезекпен санат пен карточканы таңдайды.</li>
                  <li>• Әр дұрыс жауап дәл <strong>10 балл</strong> береді.</li>
                  <li>• Ашылған карточка қайта таңдалмайды.</li>
                </ul>
              </div>

              <div className="rounded-xl border border-[#E9BC64]/25 bg-[#091326]/65 p-5">
                <div className="mb-2.5 flex items-center gap-2.5 text-[#E9BC64]">
                  <Zap className="h-5 w-5" />
                  <h3 className="font-broadcast text-base font-bold">
                    2-режим: «Брейн-ринг»
                  </h3>
                </div>
                <ul className="space-y-2 text-sm leading-relaxed text-[#D0DCEF]">
                  <li>• Сұрақтар кездейсоқ ретпен, қайталанбай бірінен соң бірі шығады.</li>
                  <li>• Қай команда бірінші қол көтерсе немесе белгі берсе, жүргізуші сол команданы таңдайды.</li>
                  <li>• Қате жауап берілсе, таймер жалғасып, қалған командалар жауап бере алады.</li>
                </ul>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-[#091326]/60 p-5">
              <div className="mb-2 flex items-center gap-2 text-[#E9BC64]">
                <Award className="h-5 w-5" />
                <h3 className="font-broadcast text-sm font-bold tracking-wide uppercase">
                  Бағалау жүйесі
                </h3>
              </div>
              <p className="text-sm leading-relaxed text-[#D0DCEF]">
                Барлық 50 сұрақтың құны бірдей — <strong>10 балл</strong> (ең жоғарғы жиынтық қор — 500 балл).
                Дұрыс жауаптың дәлдігін жүргізуші бекітеді. Жүргізуші панелінде ұпайды түзету және соңғы әрекетті болдырмау мүмкіндігі бар.
              </p>
            </div>

            <div className="mt-5">
              <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-[0.18em] text-[#9BB0CE] uppercase">
                <Keyboard className="h-4 w-4 text-[#10C5C7]" />
                Жүргізушіге арналған жылдам пернелер
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {SHORTCUTS.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#091326]/70 px-3.5 py-2 text-xs"
                  >
                    <span className="text-[#C8D6EA]">{item.desc}</span>
                    <kbd className="shrink-0 rounded border border-[#10C5C7]/40 bg-[#162640] px-2 py-0.5 font-broadcast font-bold text-[#10C5C7]">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[#10C5C7] px-6 py-2.5 text-sm font-bold text-[#091326] transition hover:bg-[#27dcde]"
              >
                Түсінікті
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
