import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Eye,
  EyeOff,
  Film,
  Pause,
  Play,
  RotateCcw,
  Slash,
  X,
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

export const QuestionModal: React.FC = () => {
  const { state, dispatch, isProjector, showToast } = useGame();
  const {
    snapshot,
    liveTimerRemaining,
    liveTimerExpired,
    serverOffsetMs,
    closeQuestion,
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
  } = useMultiplayer();

  const [settling, setSettling] = useState(false);

  const isMp = Boolean(snapshot);
  const isReadOnly =
    isProjector || (snapshot ? snapshot.self?.role !== 'HOST' : false);

  const mode = snapshot ? snapshot.room.mode : state.mode;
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

  const activeQuestion =
    mode === 'topics' ? mpQuestion || localQuestion : null;

  useEffect(() => {
    setSettling(false);
  }, [activeQuestionId]);

  if (!activeQuestion) return null;

  const teams = snapshot ? snapshot.teams : state.teams;
  const category = CATEGORIES.find((c) => c.id === activeQuestion.category);
  const alreadyUsed = snapshot
    ? mpQuestion?.isUsed ?? false
    : state.usedQuestionIds.includes(activeQuestion.id);

  const isAnswerRevealed = snapshot
    ? mpQuestion?.isAnswerRevealed ?? false
    : state.isAnswerRevealed;

  // NEVER expose unrevealed answer text, explanation, or monument image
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

  const buzzedTeam = snapshot?.session.buzzedTeamId
    ? teams.find((t) => t.id === snapshot.session.buzzedTeamId) ?? null
    : null;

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

  const handleNoPoints = async () => {
    if (isReadOnly || settling || alreadyUsed) return;
    setSettling(true);
    if (isMp) {
      try {
        await finishQuestionNoPoints();
        showToast(`${activeQuestion.id}: баллсыз жабылды`);
      } finally {
        setSettling(false);
      }
      return;
    }
    dispatch({ type: 'FINISH_QUESTION_NO_POINTS' });
    showToast(`${activeQuestion.id}: баллсыз жабылды`);
  };

  const handleCloseWithoutConsuming = () => {
    if (isMp) void closeQuestion();
    else dispatch({ type: 'CLOSE_QUESTION_WITHOUT_CONSUMING' });
  };

  return (
    <AnimatePresence>
      <motion.div
        key={activeQuestion.id}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#040A17]/82 p-3 backdrop-blur-md sm:p-6"
      >
        <motion.div
          initial={
            state.simplifiedEffects
              ? { opacity: 0 }
              : { opacity: 0, scale: 0.92, y: 18 }
          }
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          role="dialog"
          aria-modal="true"
          className="stage-panel-cyan relative max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-3xl p-5 sm:p-8 lg:p-10"
        >
          <CornerOrnament position="tl" />
          <CornerOrnament position="tr" />
          <CornerOrnament position="bl" />
          <CornerOrnament position="br" />

          {/* Header */}
          <div className="relative flex items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-lg border border-[#10C5C7]/45 bg-[#10C5C7]/15 px-3 py-1 font-broadcast text-xs font-extrabold tracking-wider text-[#10C5C7] uppercase">
                  {category?.title}
                </span>
                <span className="rounded-lg border border-[#E9BC64]/45 bg-[#E9BC64]/15 px-3 py-1 font-broadcast text-xs font-extrabold text-[#E9BC64]">
                  10 БАЛЛ
                </span>
                {isVideoQuestion && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#10C5C7]/45 bg-[#10C5C7]/12 px-2.5 py-1 font-broadcast text-xs font-extrabold text-[#10C5C7]">
                    <Film className="h-3.5 w-3.5" />
                    ВИДЕОСҰРАҚ
                  </span>
                )}
                <span className="font-broadcast text-xs font-bold text-[#9BB0CE]">
                  #{activeQuestion.id}
                </span>
              </div>

              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="mt-3 h-[2px] w-48 origin-left bg-gradient-to-r from-[#10C5C7] via-[#E9BC64] to-transparent sm:w-72"
              />
            </div>

            {!isReadOnly && (
              <button
                type="button"
                onClick={handleCloseWithoutConsuming}
                title="Карточканы ашық күйде қалдырып тақтаға оралу"
                aria-label="Тақтаға оралу"
                className="rounded-xl border border-white/12 bg-white/5 p-2 text-[#9BB0CE] transition hover:border-white/30 hover:text-[#F4F7FB]"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          {/* Step 2: Synchronized Video Fragment Stage OR Step 3: Question + Timer */}
          {isVideoStage ? (
            <div className="mt-5 space-y-4">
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
            <div className="mt-5 grid items-center gap-6 lg:grid-cols-[1fr_auto]">
              <motion.div
                layout={!state.simplifiedEffects}
                className="space-y-4 text-center lg:text-left"
              >
                {activeQuestion.hint && (
                  <motion.div
                    initial={
                      state.simplifiedEffects ? false : { opacity: 0, y: 10 }
                    }
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.08, duration: 0.35 }}
                    className="inline-block max-w-full"
                  >
                    <div className="text-[11px] font-bold tracking-[0.26em] text-[#9BB0CE] uppercase">
                      Ассоциация · Бағыт
                    </div>
                    <div className="font-broadcast mt-1 text-2xl font-black tracking-[0.08em] text-[#E9BC64] uppercase drop-shadow-[0_4px_20px_rgba(233,188,100,0.28)] sm:text-3xl lg:text-4xl">
                      {activeQuestion.hint}
                    </div>
                    <div className="mx-auto mt-2 h-[2px] w-24 bg-gradient-to-r from-[#E9BC64] to-[#10C5C7] lg:mx-0" />
                  </motion.div>
                )}

                <motion.h2
                  layout={!state.simplifiedEffects}
                  className={`font-sans-ui text-xl leading-snug font-bold text-[#F4F7FB] sm:text-3xl ${
                    isReadOnly
                      ? 'lg:text-[2.6rem] lg:leading-[1.24]'
                      : 'lg:text-[2.15rem] lg:leading-[1.28]'
                  }`}
                >
                  {activeQuestion.question}
                </motion.h2>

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
              </motion.div>

              {/* Timer Column */}
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#091326]/70 px-6 py-4">
                <TimerRing timer={timerState} size="md" />

                {!isReadOnly && (
                  <div className="flex items-center gap-2">
                    {timerState.isRunning ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (isMp) void controlTimer('pause');
                          else dispatch({ type: 'TIMER_PAUSE' });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9BC64]/50 bg-[#E9BC64]/15 px-3.5 py-2 text-xs font-bold text-[#E9BC64] transition hover:bg-[#E9BC64]/25"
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
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#10C5C7] px-3.5 py-2 text-xs font-extrabold text-[#091326] transition hover:bg-[#27dcde]"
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

          {/* First Buzz Winner Banner (Multiplayer) */}
          {buzzedTeam && (
            <BuzzAlertBanner
              team={buzzedTeam}
              participantName={snapshot?.session.buzzedParticipantName}
              isHost={!isReadOnly}
              disabled={settling || alreadyUsed}
              onAccept={() => void handleAward(buzzedTeam.id, buzzedTeam.name)}
              onReject={() => void rejectBuzz()}
              onNoPoints={() => void handleNoPoints()}
            />
          )}

          {/* Revealed Answer Panel */}
          <AnimatePresence>
            {isAnswerRevealed && revealedAnswerText && (
              <motion.div
                initial={
                  state.simplifiedEffects
                    ? { opacity: 0 }
                    : { opacity: 0, y: 16, scale: 0.97 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                className="mt-6 overflow-hidden rounded-2xl border border-[#E9BC64]/60 bg-gradient-to-r from-[#E9BC64]/16 via-[#162640]/92 to-[#E9BC64]/10 p-5 shadow-[0_0_38px_-10px_rgba(233,188,100,0.45)] sm:p-6"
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

          {/* Host Controls Footer (shown after video stage completes) */}
          {!isReadOnly && !isVideoStage && (
            <>
              <OrnamentDivider className="my-6" tone="cyan" />

              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleToggleAnswer}
                      className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 font-broadcast text-xs font-extrabold tracking-wider uppercase transition sm:text-sm ${
                        isAnswerRevealed
                          ? 'border border-[#E9BC64]/50 bg-[#E9BC64]/15 text-[#E9BC64] hover:bg-[#E9BC64]/25'
                          : 'bg-gradient-to-r from-[#E9BC64] to-[#f4ce7e] text-[#091326] shadow-[0_8px_24px_-6px_rgba(233,188,100,0.65)] hover:-translate-y-0.5'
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
                    onClick={() => void handleNoPoints()}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-[#D0DCEF] transition hover:border-[#F25F5C]/50 hover:bg-[#F25F5C]/12 hover:text-[#FFD2D1] disabled:opacity-40"
                  >
                    <Slash className="h-4 w-4" />
                    Баллсыз аяқтау
                  </button>
                </div>

                {/* Award +10 to Team Buttons (supports 2..12 teams) */}
                <div>
                  <div className="mb-2 text-[11px] font-bold tracking-[0.16em] text-[#9BB0CE] uppercase">
                    Ұпай беру (+10 балл):
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {teams.map((team, idx) => (
                      <button
                        key={team.id}
                        type="button"
                        disabled={settling || alreadyUsed}
                        onClick={() => void handleAward(team.id, team.name)}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-white/12 bg-[#091326]/80 px-3.5 py-2.5 text-left transition hover:-translate-y-0.5 hover:border-[#10C5C7] hover:bg-[#162640] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <div className="flex min-w-0 items-center gap-2">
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
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#10C5C7]/15 px-2 py-1 font-broadcast text-xs font-extrabold text-[#10C5C7]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          +10
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
