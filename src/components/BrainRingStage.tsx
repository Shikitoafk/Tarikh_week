import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  Film,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Trophy,
  XCircle,
} from 'lucide-react';
import { CATEGORIES } from '../data/questions';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';
import type { QuestionVideoMedia } from '../types/game';
import { soundEngine } from '../utils/sound';
import { createIdleVideoPlayback } from '../utils/video';
import { BuzzAlertBanner } from './BuzzAlertBanner';
import { CornerOrnament, OrnamentDivider } from './KazakhOrnament';
import { QuestionVisualBadge } from './QuestionVisualBadge';
import { RevealedAnswerMedia } from './RevealedAnswerMedia';
import { TimerRing } from './TimerRing';
import { VideoQuestionPlayer } from './VideoQuestionPlayer';

export const BrainRingStage: React.FC = () => {
  const { state, dispatch, isProjector, showToast } = useGame();
  const {
    snapshot,
    liveTimerRemaining,
    liveTimerExpired,
    serverOffsetMs,
    setBuzzerOpen,
    controlTimer,
    controlVideo,
    updateQuestionMedia,
    uploadQuestionVideo,
    revealAnswer,
    hideAnswer,
    rejectBuzz,
    awardQuestion,
    finishQuestionNoPoints,
    finishGame,
    startNextRound,
  } = useMultiplayer();

  const [settling, setSettling] = useState(false);

  const isMp = Boolean(snapshot);
  const isReadOnly =
    isProjector || (snapshot ? snapshot.self?.role !== 'HOST' : false);

  const teams = snapshot ? snapshot.teams : state.teams;
  const activeQuestionId = snapshot
    ? snapshot.session.activeQuestionId
    : state.activeQuestionId;

  const mpQuestion =
    snapshot && activeQuestionId
      ? snapshot.questions.find((q) => q.id === activeQuestionId) ?? null
      : null;

  const localQuestion =
    !snapshot && state.activeQuestionId
      ? state.questions.find((q) => q.id === state.activeQuestionId) ?? null
      : null;

  const activeQuestion = mpQuestion || localQuestion;
  const totalQuestions = snapshot
    ? snapshot.questions.length
    : state.questions.length;
  const usedCount = snapshot
    ? snapshot.questions.filter((q) => q.isUsed).length
    : state.usedQuestionIds.length;

  useEffect(() => {
    setSettling(false);
  }, [activeQuestionId]);

  if (!activeQuestion) {
    return (
      <main className="relative z-20 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-8 text-center">
        <div className="stage-panel-cyan relative w-full rounded-3xl p-8 sm:p-12">
          <CornerOrnament position="tl" />
          <CornerOrnament position="tr" />
          <CornerOrnament position="bl" />
          <CornerOrnament position="br" />

          <Trophy className="mx-auto mb-4 h-14 w-14 text-[#E9BC64]" />
          <h2 className="font-display text-3xl font-bold text-[#F4F7FB] sm:text-4xl">
            Брейн-ринг сұрақтары аяқталды!
          </h2>
          <p className="mt-3 text-sm text-[#B6C7DE] sm:text-base">
            Барлық {totalQuestions} сұрақ қайталанбай ойналды. Қорытынды экранға өтіп, жеңімпаздарды марапаттаңыз.
          </p>

          {!isReadOnly && (
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (isMp) void finishGame();
                  else dispatch({ type: 'NAVIGATE', screen: 'finale' });
                }}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#E9BC64] px-7 py-3.5 font-broadcast text-sm font-extrabold tracking-wider text-[#091326] transition hover:bg-[#f4ce7e]"
              >
                <Trophy className="h-5 w-5" />
                ҚОРЫТЫНДЫНЫ КӨРУ
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isMp) void startNextRound(true);
                  else dispatch({ type: 'START_NEXT_ROUND', keepScores: true });
                }}
                className="inline-flex items-center gap-2 rounded-2xl border border-[#10C5C7]/50 bg-[#10C5C7]/12 px-6 py-3.5 font-broadcast text-sm font-bold text-[#10C5C7] transition hover:bg-[#10C5C7]/22"
              >
                2-турды бастау
              </button>
            </div>
          )}
        </div>
      </main>
    );
  }

  const category = CATEGORIES.find((c) => c.id === activeQuestion.category);
  const currentNumber = Math.min(totalQuestions, usedCount + 1);
  const buzzedTeamId = snapshot
    ? snapshot.session.buzzedTeamId
    : state.buzzedTeamId;
  const buzzedTeam = buzzedTeamId
    ? teams.find((t) => t.id === buzzedTeamId) ?? null
    : null;
  const eliminatedIds = snapshot
    ? snapshot.session.eliminatedTeamIds
    : state.eliminatedTeamIdsForQuestion;
  const alreadyUsed = snapshot
    ? mpQuestion?.isUsed ?? false
    : state.usedQuestionIds.includes(activeQuestion.id);

  const isAnswerRevealed = snapshot
    ? mpQuestion?.isAnswerRevealed ?? false
    : state.isAnswerRevealed;
  const revealedAnswerText = snapshot
    ? mpQuestion?.isAnswerRevealed
      ? mpQuestion.revealedAnswer
      : null
    : state.isAnswerRevealed
      ? localQuestion?.answer ?? null
      : null;

  const revealedExplanation = snapshot
    ? mpQuestion?.isAnswerRevealed
      ? mpQuestion.revealedExplanation ?? null
      : null
    : state.isAnswerRevealed
      ? localQuestion?.explanation ?? null
      : null;

  const revealedImage = snapshot
    ? mpQuestion?.isAnswerRevealed
      ? mpQuestion.revealedImage ?? null
      : null
    : state.isAnswerRevealed
      ? localQuestion?.answerImage ?? null
      : null;

  const timerState = snapshot
    ? {
        duration: snapshot.session.timerDuration,
        remaining: liveTimerRemaining,
        isRunning: snapshot.session.timerIsRunning,
        expired: liveTimerExpired,
      }
    : state.timer;

  const isVideoQuestion = activeQuestion.type === 'video';
  const videoPlayback = snapshot
    ? snapshot.session.video
    : state.videoPlayback ?? createIdleVideoPlayback();
  const isVideoStage = isVideoQuestion && videoPlayback.stage === 'video';

  const handleVideoControl = (
    action: 'play' | 'pause' | 'seek' | 'show_question' | 'show_video',
    positionSec?: number,
  ) => {
    if (isReadOnly) return;
    if (isMp) {
      void controlVideo(action, positionSec);
    } else {
      dispatch({ type: 'VIDEO_CONTROL', action, positionSec });
    }
  };

  const handleAttachVideo = async (video: QuestionVideoMedia) => {
    if (isReadOnly) return;
    if (isMp) {
      await updateQuestionMedia(activeQuestion.id, { video });
    } else {
      dispatch({
        type: 'UPDATE_QUESTION_MEDIA',
        questionId: activeQuestion.id,
        patch: { video },
      });
    }
    showToast('Видеоүзінді сұраққа бекітілді', 'gold');
  };

  const handleApplyJokerSuitAlternative = async () => {
    if (isReadOnly || !activeQuestion.fallback) return;
    const patch = { ...activeQuestion.fallback, video: null };
    if (isMp) {
      await updateQuestionMedia(activeQuestion.id, patch);
    } else {
      dispatch({
        type: 'UPDATE_QUESTION_MEDIA',
        questionId: activeQuestion.id,
        patch,
      });
    }
    showToast('Сұрақ «костюм түсі» нұсқасына ауыстырылды', 'gold');
  };

  const handleBuzzTeam = (teamId: string) => {
    if (isMp || isReadOnly || eliminatedIds.includes(teamId) || settling) {
      return;
    }
    if (state.soundEnabled) {
      soundEngine.playBuzzer();
    }
    dispatch({ type: 'BUZZ_TEAM', teamId });
  };

  const handleToggleAnswer = () => {
    if (isReadOnly) return;
    if (isMp) {
      if (isAnswerRevealed) void hideAnswer();
      else void revealAnswer();
      return;
    }
    if (!state.isAnswerRevealed && state.soundEnabled) {
      soundEngine.playAnswerReveal();
    }
    dispatch({ type: 'TOGGLE_ANSWER' });
  };

  const handleAward = async (teamId: string, teamName: string) => {
    if (isReadOnly || settling || alreadyUsed) return;
    setSettling(true);
    if (isMp) {
      try {
        await awardQuestion(teamId);
        showToast(`«${teamName}» командасына +10 балл берілді`, 'gold');
      } finally {
        setSettling(false);
      }
      return;
    }
    if (state.soundEnabled) {
      soundEngine.playScoreAward();
    }
    dispatch({ type: 'AWARD_QUESTION', teamId });
    showToast(`«${teamName}» командасына +10 балл берілді`, 'gold');
  };

  const handleSkipNext = async () => {
    if (isReadOnly || settling || alreadyUsed) return;
    setSettling(true);
    if (isMp) {
      try {
        await finishQuestionNoPoints();
        showToast(`${activeQuestion.id}: келесі сұраққа өтті`);
      } finally {
        setSettling(false);
      }
      return;
    }
    dispatch({ type: 'FINISH_QUESTION_NO_POINTS' });
    showToast(`${activeQuestion.id}: келесі сұраққа өтті`);
  };

  return (
    <main className="relative z-20 mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-center px-3 pt-2 pb-6 sm:px-6">
      <motion.div
        key={activeQuestion.id}
        initial={
          state.simplifiedEffects
            ? { opacity: 0 }
            : { opacity: 0, y: 14, scale: 0.985 }
        }
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
        className="stage-panel-cyan relative rounded-3xl p-5 sm:p-8 lg:p-10"
      >
        <CornerOrnament position="tl" />
        <CornerOrnament position="tr" />
        <CornerOrnament position="bl" />
        <CornerOrnament position="br" />

        {/* Question Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg border border-[#E9BC64]/50 bg-[#E9BC64]/15 px-3 py-1 font-broadcast text-xs font-extrabold tabular-nums text-[#E9BC64]">
              СҰРАҚ {currentNumber} / {totalQuestions}
            </span>
            <span className="rounded-lg border border-[#10C5C7]/45 bg-[#10C5C7]/15 px-3 py-1 font-broadcast text-xs font-extrabold tracking-wider text-[#10C5C7] uppercase">
              {category?.title}
            </span>
            <span className="font-broadcast text-xs font-bold text-[#9BB0CE]">
              #{activeQuestion.id} · 10 БАЛЛ
            </span>
            {isVideoQuestion && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[#10C5C7]/45 bg-[#10C5C7]/12 px-2.5 py-1 font-broadcast text-xs font-extrabold text-[#10C5C7]">
                <Film className="h-3.5 w-3.5" />
                ВИДЕОСҰРАҚ
              </span>
            )}
          </div>

          {!isMp && buzzedTeam && (
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="inline-flex items-center gap-2 rounded-full border border-[#E9BC64] bg-[#E9BC64]/18 px-4 py-1.5 text-xs font-extrabold text-[#F6DFA4] shadow-[0_0_24px_rgba(233,188,100,0.45)]"
            >
              <BellRing className="h-4 w-4 text-[#E9BC64]" />
              Жауап береді: {buzzedTeam.name}
            </motion.div>
          )}
        </div>

        {/* Step 2: Synchronized Video Fragment Stage OR Step 3: Question + Timer */}
        {isVideoStage ? (
          <div className="mt-6 space-y-4">
            {activeQuestion.hint && (
              <div className="text-center lg:text-left">
                <div className="text-[11px] font-bold tracking-[0.26em] text-[#9BB0CE] uppercase">
                  Ассоциация · Бағыт
                </div>
                <div className="font-broadcast mt-1 text-xl font-black tracking-[0.08em] text-[#E9BC64] uppercase sm:text-2xl">
                  {activeQuestion.hint}
                </div>
              </div>
            )}

            <VideoQuestionPlayer
              questionId={activeQuestion.id}
              video={activeQuestion.video}
              playback={videoPlayback}
              serverOffsetMs={serverOffsetMs}
              isHost={!isReadOnly}
              isMultiplayer={isMp}
              onControl={handleVideoControl}
              onAttachVideo={handleAttachVideo}
              onUploadVideoFile={isMp ? uploadQuestionVideo : undefined}
              onApplyJokerSuitAlternative={
                activeQuestion.fallback
                  ? handleApplyJokerSuitAlternative
                  : undefined
              }
            />
          </div>
        ) : (
          <div className="mt-6 grid items-center gap-7 lg:grid-cols-[1fr_auto]">
            <div className="space-y-4 text-center lg:text-left">
              {activeQuestion.hint && (
                <div>
                  <div className="text-[11px] font-bold tracking-[0.26em] text-[#9BB0CE] uppercase">
                    Ассоциация · Бағыт
                  </div>
                  <div className="font-broadcast mt-1 text-2xl font-black tracking-[0.08em] text-[#E9BC64] uppercase sm:text-3xl lg:text-4xl">
                    {activeQuestion.hint}
                  </div>
                  <div className="mx-auto mt-2 h-[2px] w-24 bg-gradient-to-r from-[#E9BC64] to-[#10C5C7] lg:mx-0" />
                </div>
              )}

              <h2
                className={`font-sans-ui text-2xl leading-snug font-bold text-[#F4F7FB] sm:text-3xl ${
                  isReadOnly
                    ? 'lg:text-[2.65rem] lg:leading-[1.22]'
                    : 'lg:text-[2.35rem] lg:leading-[1.25]'
                }`}
              >
                {activeQuestion.question}
              </h2>

              {isVideoQuestion && !isReadOnly && (
                <div>
                  <button
                    type="button"
                    onClick={() => handleVideoControl('show_video')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#10C5C7]/45 bg-[#10C5C7]/10 px-3.5 py-1.5 text-xs font-bold text-[#10C5C7] transition hover:bg-[#10C5C7]/20"
                  >
                    <Film className="h-3.5 w-3.5" />
                    Видеоны қайта көру
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#091326]/75 px-7 py-5">
              <TimerRing timer={timerState} size="lg" />
              {!isReadOnly && (
                <div className="flex items-center gap-2">
                  {timerState.isRunning ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (isMp) void controlTimer('pause');
                        else dispatch({ type: 'TIMER_PAUSE' });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9BC64]/50 bg-[#E9BC64]/15 px-4 py-2 text-xs font-bold text-[#E9BC64] transition hover:bg-[#E9BC64]/25"
                    >
                      <Pause className="h-3.5 w-3.5" />
                      Кідірту
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (isMp) void controlTimer('start');
                        else dispatch({ type: 'TIMER_START' });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#10C5C7] px-4 py-2 text-xs font-extrabold text-[#091326] transition hover:bg-[#27dcde]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Бастау
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (isMp) void controlTimer('reset');
                      else dispatch({ type: 'TIMER_RESET' });
                    }}
                    title="Таймерді қайта бастау (R)"
                    className="rounded-xl border border-white/12 bg-white/5 p-2 text-[#D6E2F3] transition hover:border-white/30"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Multiplayer First-Buzz Banner */}
        {isMp && buzzedTeam && (
          <BuzzAlertBanner
            team={buzzedTeam}
            participantName={snapshot?.session.buzzedParticipantName}
            isHost={!isReadOnly}
            disabled={settling || alreadyUsed}
            onAccept={() => void handleAward(buzzedTeam.id, buzzedTeam.name)}
            onReject={() => void rejectBuzz()}
            onNoPoints={() => void handleSkipNext()}
          />
        )}

        {/* Answer Reveal */}
        <AnimatePresence>
          {isAnswerRevealed && revealedAnswerText && (
            <motion.div
              initial={
                state.simplifiedEffects
                  ? { opacity: 0 }
                  : { opacity: 0, y: 14, scale: 0.97 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.3 }}
              className="mt-6 rounded-2xl border border-[#E9BC64]/60 bg-gradient-to-r from-[#E9BC64]/16 via-[#162640]/92 to-[#E9BC64]/10 p-5 shadow-[0_0_38px_-10px_rgba(233,188,100,0.45)] sm:p-6"
            >
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="font-broadcast text-xs font-extrabold tracking-[0.24em] text-[#E9BC64] uppercase">
                    ДҰРЫС ЖАУАП
                  </div>
                  <div className="font-display mt-1.5 text-2xl font-bold text-[#F4F7FB] sm:text-3xl">
                    {revealedAnswerText}
                  </div>
                  {revealedExplanation && (
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#D6E2F3] sm:text-base">
                      {revealedExplanation}
                    </p>
                  )}
                </div>
                <QuestionVisualBadge
                  questionId={activeQuestion.id}
                  category={activeQuestion.category}
                />
              </div>
              <RevealedAnswerMedia
                questionId={activeQuestion.id}
                image={revealedImage}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Host Controls */}
        {!isReadOnly && !isVideoStage && (
          <>
            <OrnamentDivider className="my-6" tone="gold" />

            <div className="mb-5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-[0.16em] text-[#9BB0CE] uppercase">
                  {isMp
                    ? 'Командаларға +10 балл беру (немесе телефон қоңырауы):'
                    : `Бірінші белгі берген команда (немесе 1–${teams.length} пернелері):`}
                </span>
                {!isMp && buzzedTeam && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={settling}
                      onClick={() =>
                        void handleAward(buzzedTeam.id, buzzedTeam.name)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#2DD4A0] px-3.5 py-1.5 text-xs font-extrabold text-[#091326] transition hover:bg-[#49e3b3]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Дұрыс (+10 балл)
                    </button>
                    <button
                      type="button"
                      onClick={() => dispatch({ type: 'REJECT_BUZZED_TEAM' })}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#F25F5C]/50 bg-[#F25F5C]/15 px-3.5 py-1.5 text-xs font-bold text-[#FFD2D1] transition hover:bg-[#F25F5C]/25"
                    >
                      <XCircle className="h-4 w-4" />
                      Қате — жалғастыру
                    </button>
                  </div>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {teams.map((team, idx) => {
                  const isBuzzed = buzzedTeamId === team.id;
                  const isEliminated = eliminatedIds.includes(team.id);

                  return (
                    <div
                      key={team.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition ${
                        isBuzzed
                          ? 'border-[#E9BC64] bg-[#E9BC64]/16'
                          : isEliminated
                            ? 'border-white/5 bg-[#091326]/40 opacity-45'
                            : 'border-white/12 bg-[#091326]/78'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isMp || isEliminated || settling}
                        onClick={() => handleBuzzTeam(team.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 px-1 py-1 text-left"
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: team.color }}
                        />
                        <span className="font-broadcast text-[11px] font-bold text-[#9BB0CE]">
                          {idx + 1}.
                        </span>
                        <span className="truncate font-broadcast text-sm font-bold text-[#F4F7FB]">
                          {team.name}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={settling || alreadyUsed}
                        onClick={() => void handleAward(team.id, team.name)}
                        title={`«${team.name}» командасына +10 балл беру`}
                        className="shrink-0 rounded-lg border border-[#10C5C7]/40 bg-[#10C5C7]/15 px-2.5 py-1.5 font-broadcast text-xs font-extrabold text-[#10C5C7] transition hover:bg-[#10C5C7] hover:text-[#091326] disabled:opacity-40"
                      >
                        +10
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleToggleAnswer}
                  className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 font-broadcast text-xs font-extrabold tracking-wider uppercase transition sm:text-sm ${
                    isAnswerRevealed
                      ? 'border border-[#E9BC64]/50 bg-[#E9BC64]/15 text-[#E9BC64]'
                      : 'bg-gradient-to-r from-[#E9BC64] to-[#f4ce7e] text-[#091326] shadow-[0_8px_24px_-6px_rgba(233,188,100,0.65)]'
                  }`}
                >
                  {isAnswerRevealed ? (
                    <>
                      <EyeOff className="h-4 w-4" />
                      ЖАУАПТЫ ЖАСЫРУ
                    </>
                  ) : (
                    <>
                      <Eye className="h-4 w-4" />
                      ЖАУАПТЫ КӨРСЕТУ
                    </>
                  )}
                </button>

                {isMp && snapshot && (
                  <button
                    type="button"
                    onClick={() =>
                      void setBuzzerOpen(!snapshot.session.buzzerOpen)
                    }
                    className={`inline-flex items-center gap-2 rounded-xl border px-4 py-3 font-broadcast text-xs font-extrabold tracking-wider uppercase transition ${
                      snapshot.session.buzzerOpen
                        ? 'border-[#10C5C7] bg-[#10C5C7]/18 text-[#10C5C7]'
                        : 'border-white/15 bg-white/5 text-[#9BB0CE]'
                    }`}
                  >
                    {snapshot.session.buzzerOpen ? (
                      <>
                        <Bell className="h-4 w-4" />
                        Қоңырау: АШЫҚ
                      </>
                    ) : (
                      <>
                        <BellOff className="h-4 w-4" />
                        Қоңырау: ЖАБЫҚ
                      </>
                    )}
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={settling || alreadyUsed}
                onClick={() => void handleSkipNext()}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 font-broadcast text-xs font-bold tracking-wider text-[#F4F7FB] uppercase transition hover:border-[#10C5C7]/60 hover:bg-[#10C5C7]/12 disabled:opacity-40"
              >
                <SkipForward className="h-4 w-4 text-[#10C5C7]" />
                Баллсыз · Келесі сұрақ
              </button>
            </div>
          </>
        )}
      </motion.div>
    </main>
  );
};
