import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Film, Minus, Trophy } from 'lucide-react';
import { CATEGORIES } from '../data/questions';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';
import { soundEngine } from '../utils/sound';

export const TopicsBoard: React.FC = () => {
  const { state, dispatch, isProjector } = useGame();
  const { snapshot, openQuestion, finishGame } = useMultiplayer();
  const [flippingCardId, setFlippingCardId] = useState<string | null>(null);

  const isMp = Boolean(snapshot);
  const isReadOnly =
    isProjector || (snapshot ? snapshot.self?.role !== 'HOST' : false);

  const teams = snapshot ? snapshot.teams : state.teams;
  const activeQuestionId = snapshot
    ? snapshot.session.activeQuestionId
    : state.activeQuestionId;

  const boardQuestions = snapshot
    ? snapshot.questions
    : state.questions.map((q) => ({
        ...q,
        isUsed: state.usedQuestionIds.includes(q.id),
        awardedTeamId: state.questionOutcomes[q.id]?.awardedTeamId ?? null,
      }));

  const usedCount = boardQuestions.filter((q) => q.isUsed).length;
  const allCompleted =
    boardQuestions.length > 0 && usedCount >= boardQuestions.length;

  useEffect(() => {
    if (activeQuestionId) {
      setFlippingCardId(null);
    }
  }, [activeQuestionId]);

  const handleCardClick = (questionId: string, isUsed: boolean) => {
    if (isReadOnly || isUsed || flippingCardId || activeQuestionId) {
      return;
    }

    if (state.soundEnabled) {
      soundEngine.playCardFlip();
    }

    const commitOpen = () => {
      if (isMp) {
        void openQuestion(questionId);
      } else {
        dispatch({ type: 'OPEN_QUESTION', questionId });
      }
    };

    if (state.simplifiedEffects) {
      commitOpen();
      return;
    }

    setFlippingCardId(questionId);
    window.setTimeout(() => {
      commitOpen();
      setFlippingCardId(null);
    }, 390);
  };

  const getTeamColor = (teamId: string | null | undefined) => {
    if (!teamId) return null;
    return teams.find((t) => t.id === teamId)?.color ?? null;
  };

  return (
    <main className="relative z-20 mx-auto flex w-full max-w-[1600px] flex-1 flex-col justify-center px-3 pt-1 pb-4 sm:px-6 sm:pb-5">
      {allCompleted && !activeQuestionId && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="stage-panel-cyan mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5"
        >
          <div>
            <div className="font-broadcast text-sm font-extrabold text-[#E9BC64] uppercase">
              Барлық 50 сұрақ ойналды!
            </div>
            <div className="text-xs text-[#C9D7EB]">
              Ойынды қорытындылап, жеңімпаздар экранын ашуға болады.
            </div>
          </div>
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => {
                if (isMp) {
                  void finishGame();
                } else {
                  dispatch({ type: 'NAVIGATE', screen: 'finale' });
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#E9BC64] px-5 py-2.5 font-broadcast text-xs font-extrabold tracking-wider text-[#091326] transition hover:bg-[#f4ce7e]"
            >
              <Trophy className="h-4 w-4" />
              ҚОРЫТЫНДЫҒА ӨТУ
            </button>
          )}
        </motion.div>
      )}

      {/* Slight dim during flip choreography */}
      <div
        className={`flex flex-1 flex-col justify-between gap-2.5 transition-all duration-300 lg:gap-2 ${
          flippingCardId ? 'brightness-75' : ''
        }`}
      >
        {CATEGORIES.map((category) => {
          const catQuestions = boardQuestions.filter(
            (q) => q.category === category.id,
          );
          const remainingCount = catQuestions.filter((q) => !q.isUsed).length;

          return (
            <div
              key={category.id}
              className="grid flex-1 grid-cols-1 gap-2 rounded-2xl border border-white/8 bg-[#0E1B34]/72 p-2.5 backdrop-blur-sm lg:grid-cols-[minmax(195px,235px)_repeat(10,minmax(0,1fr))] lg:items-stretch lg:gap-2 lg:p-2"
            >
              {/* Category Header Cell */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-gradient-to-br from-[#162640]/95 to-[#0D1A33]/95 px-3.5 py-2 lg:flex-col lg:items-start lg:justify-center lg:py-2.5">
                <div className="min-w-0">
                  <div className="font-broadcast break-words text-xs leading-snug font-bold text-[#F4F7FB] sm:text-sm xl:text-[15px]">
                    {category.title}
                  </div>
                  {category.subtitle && (
                    <div className="mt-0.5 text-[11px] font-medium text-[#10C5C7]">
                      {category.subtitle}
                    </div>
                  )}
                </div>
                <span className="shrink-0 rounded-md border border-white/10 bg-[#091326]/70 px-2 py-0.5 font-broadcast text-[11px] font-bold tabular-nums text-[#9BB0CE] lg:mt-1.5">
                  {remainingCount} / {catQuestions.length}
                </span>
              </div>

              {/* 10 Question Cards */}
              <div className="grid grid-cols-5 gap-2 lg:contents">
                {catQuestions.map((question, idx) => {
                  const isUsed = question.isUsed;
                  const isFlipping = flippingCardId === question.id;
                  const winnerColor = getTeamColor(question.awardedTeamId);

                  return (
                    <div
                      key={question.id}
                      className="perspective-1200 relative min-h-[54px] lg:min-h-[64px]"
                    >
                      <button
                        type="button"
                        disabled={isUsed || isReadOnly}
                        onClick={() => handleCardClick(question.id, isUsed)}
                        aria-label={`${category.title} — ${idx + 1}-сұрақ (${question.id}), 10 балл`}
                        className={`preserve-3d relative h-full w-full rounded-xl transition-transform duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#10C5C7] ${
                          isFlipping
                            ? 'z-30 -translate-y-1.5 scale-105 rotate-y-180'
                            : isUsed
                              ? 'cursor-not-allowed'
                              : isReadOnly
                                ? 'cursor-default'
                                : 'cursor-pointer hover:-translate-y-1 active:scale-[0.98]'
                        }`}
                      >
                        {/* Front Face */}
                        <div
                          className={`backface-hidden absolute inset-0 flex flex-col items-center justify-center rounded-xl transition-all duration-200 ${
                            isFlipping
                              ? 'border-2 border-[#10C5C7] bg-[#1D3254] shadow-[0_0_28px_rgba(16,197,199,0.7)]'
                              : isUsed
                                ? 'card-tile-used opacity-55'
                                : 'card-tile-ready'
                          }`}
                        >
                          {isUsed ? (
                            <div className="flex flex-col items-center justify-center gap-1">
                              {winnerColor ? (
                                <span
                                  className="flex h-6 w-6 items-center justify-center rounded-full border border-white/25"
                                  style={{ backgroundColor: `${winnerColor}33` }}
                                >
                                  <Check
                                    className="h-3.5 w-3.5"
                                    style={{ color: winnerColor }}
                                  />
                                </span>
                              ) : (
                                <Minus className="h-4 w-4 text-[#5E7494]" />
                              )}
                              <span className="font-broadcast text-[10px] font-semibold text-[#5E7494]">
                                {question.id}
                              </span>
                            </div>
                          ) : (
                            <>
                              {question.type === 'video' && (
                                <span
                                  title="Видеосұрақ"
                                  className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded bg-[#10C5C7]/20 text-[#10C5C7]"
                                >
                                  <Film className="h-2.5 w-2.5" />
                                </span>
                              )}
                              <span className="font-broadcast text-xl font-extrabold tracking-tight tabular-nums text-[#E9BC64] sm:text-2xl xl:text-[1.7rem]">
                                10
                              </span>
                              <span className="mt-0.5 text-[9px] font-semibold tracking-widest text-[#9BB0CE]/75 uppercase">
                                {idx + 1}
                              </span>
                            </>
                          )}
                        </div>

                        {/* Back Face (visible during 3D flip) */}
                        <div className="backface-hidden rotate-y-180 absolute inset-0 flex items-center justify-center rounded-xl border-2 border-[#E9BC64] bg-gradient-to-br from-[#162640] to-[#091326] shadow-[0_0_28px_rgba(233,188,100,0.55)]">
                          <span className="font-display text-sm font-bold tracking-widest text-[#E9BC64]">
                            ЗЕРДЕ
                          </span>
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
};
