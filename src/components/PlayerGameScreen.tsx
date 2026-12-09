import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BellRing,
  CheckCircle2,
  Crown,
  Film,
  Lock,
  LogOut,
  Users,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { CATEGORIES } from '../data/questions';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';
import { computeRankings } from '../utils/shuffle';
import { soundEngine } from '../utils/sound';
import { OrnamentDivider } from './KazakhOrnament';
import { RevealedAnswerMedia } from './RevealedAnswerMedia';
import { TeamEmblemIcon } from './TeamEmblemIcon';
import { TimerRing } from './TimerRing';
import { VideoQuestionPlayer } from './VideoQuestionPlayer';

export const PlayerGameScreen: React.FC = () => {
  const {
    snapshot,
    connectionStatus,
    liveTimerRemaining,
    liveTimerExpired,
    serverOffsetMs,
    submitBuzz,
    selectTeam,
    leaveRoom,
  } = useMultiplayer();
  const { dispatch, showToast } = useGame();

  const [buzzSubmitting, setBuzzSubmitting] = useState(false);
  const [showTeammates, setShowTeammates] = useState(false);

  const activeQuestionId = snapshot?.session.activeQuestionId ?? null;

  useEffect(() => {
    setBuzzSubmitting(false);
  }, [activeQuestionId]);

  if (!snapshot || !snapshot.self) return null;

  const myTeam = snapshot.teams.find((t) => t.id === snapshot.self?.teamId);
  const teammates = myTeam
    ? snapshot.participants.filter(
        (p) => p.role === 'PLAYER' && p.teamId === myTeam.id,
      )
    : [];

  const activeQuestion = activeQuestionId
    ? snapshot.questions.find((q) => q.id === activeQuestionId) ?? null
    : null;
  const activeCategory = activeQuestion
    ? CATEGORIES.find((c) => c.id === activeQuestion.category)
    : null;

  const { session } = snapshot;
  const isVideoStage =
    Boolean(activeQuestion) &&
    activeQuestion?.type === 'video' &&
    session.video?.stage === 'video';
  const buzzedTeam = session.buzzedTeamId
    ? snapshot.teams.find((t) => t.id === session.buzzedTeamId) ?? null
    : null;
  const myTeamBuzzed = Boolean(myTeam && session.buzzedTeamId === myTeam.id);
  const myTeamEliminated = Boolean(
    myTeam && session.eliminatedTeamIds.includes(myTeam.id),
  );

  const handleBuzz = async () => {
    if (
      !activeQuestionId ||
      !myTeam ||
      !session.buzzerOpen ||
      session.buzzedTeamId !== null ||
      myTeamEliminated ||
      buzzSubmitting
    ) {
      return;
    }
    setBuzzSubmitting(true);
    try {
      const res = await submitBuzz(activeQuestionId);
      if (res.accepted) {
        soundEngine.playBuzzer();
        showToast('Сигналыңыз қабылданды! Жауап беріңіз', 'gold');
      } else if (res.winnerTeamName) {
        showToast(`Бірінші болып «${res.winnerTeamName}» басты`);
      }
    } catch (err) {
      showToast((err as Error).message, 'danger');
    } finally {
      setBuzzSubmitting(false);
    }
  };

  // Finale view on phone
  if (snapshot.room.status === 'finished') {
    const outcomes = Object.fromEntries(
      snapshot.questions
        .filter((q) => q.isUsed)
        .map((q) => [
          q.id,
          {
            questionId: q.id,
            awardedTeamId: q.awardedTeamId,
            pointsAwarded: (q.awardedTeamId ? 10 : 0) as 0 | 10,
            timestamp: Date.now(),
          },
        ]),
    );
    const rankings = computeRankings(snapshot.teams, outcomes);

    return (
      <div className="relative z-20 mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-4 py-6">
        <div className="stage-panel-cyan rounded-3xl p-6 text-center">
          <div className="text-xs font-bold tracking-[0.2em] text-[#E9BC64] uppercase">
            ОЙЫН АЯҚТАЛДЫ
          </div>
          <h1 className="font-display gold-shimmer-text mt-1 text-3xl font-bold">
            ҚҰТТЫҚТАЙМЫЗ!
          </h1>

          <OrnamentDivider className="my-4" tone="gold" />

          <div className="mb-4 rounded-2xl border border-[#E9BC64]/45 bg-[#091326]/75 p-4">
            <div className="text-xs font-bold text-[#E9BC64] uppercase">
              {rankings.isTie ? 'ТЕҢ ОЙЫН!' : 'ЖЕҢІМПАЗ'}
            </div>
            <div className="font-display mt-1 text-2xl font-bold text-[#F4F7FB]">
              {rankings.winners.map((w) => w.team.name).join(' · ')}
            </div>
            <div className="font-broadcast mt-1 text-sm font-extrabold tabular-nums text-[#E9BC64]">
              {rankings.topScore} балл
            </div>
          </div>

          <div className="space-y-2 text-left">
            {rankings.ranked.map((r) => (
              <div
                key={r.team.id}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm ${
                  myTeam?.id === r.team.id
                    ? 'border-[#10C5C7] bg-[#10C5C7]/15'
                    : 'border-white/10 bg-[#091326]/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-broadcast text-xs font-extrabold text-[#9BB0CE]">
                    #{r.rank}
                  </span>
                  <span className="font-bold text-[#F4F7FB]">
                    {r.team.name}
                  </span>
                  {r.isLeader && <Crown className="h-4 w-4 text-[#E9BC64]" />}
                </div>
                <span className="font-broadcast font-extrabold tabular-nums text-[#E9BC64]">
                  {r.team.score}
                </span>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              void leaveRoom().then(() =>
                dispatch({ type: 'NAVIGATE', screen: 'start' }),
              );
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-bold text-[#F4F7FB]"
          >
            <LogOut className="h-4 w-4" />
            Шығу
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative z-20 mx-auto flex min-h-screen w-full max-w-xl flex-col justify-between px-3.5 py-4 sm:px-6">
      {/* Top Team & Connection Header */}
      <header className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-display gold-shimmer-text text-lg font-bold">
              ЗЕРДЕ
            </span>
            <span className="rounded-lg border border-white/12 bg-[#162640]/85 px-2 py-0.5 font-broadcast text-[11px] font-bold text-[#9BB0CE]">
              #{snapshot.room.code}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                connectionStatus === 'connected'
                  ? 'border-[#2DD4A0]/40 bg-[#2DD4A0]/12 text-[#2DD4A0]'
                  : 'border-[#E9BC64]/45 bg-[#E9BC64]/15 text-[#E9BC64]'
              }`}
            >
              {connectionStatus === 'connected' ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              {connectionStatus === 'connected' ? 'Онлайн' : 'Қайта қосылуда...'}
            </span>

            <button
              type="button"
              onClick={() => {
                void leaveRoom().then(() =>
                  dispatch({ type: 'NAVIGATE', screen: 'start' }),
                );
              }}
              title="Шығу"
              aria-label="Шығу"
              className="rounded-xl border border-white/12 bg-[#162640]/80 p-1.5 text-[#9BB0CE]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* My Team Banner */}
        {myTeam ? (
          <div
            className="relative flex items-center justify-between overflow-hidden rounded-2xl border bg-[#162640]/90 px-4 py-3"
            style={{ borderColor: `${myTeam.color}66` }}
          >
            <div
              className="absolute top-0 bottom-0 left-0 w-1.5"
              style={{ backgroundColor: myTeam.color }}
            />
            <div className="min-w-0 pl-1.5">
              <div className="flex items-center gap-2">
                <TeamEmblemIcon
                  emblem={myTeam.emblem}
                  color={myTeam.color}
                  className="h-4 w-4 shrink-0"
                />
                <span className="truncate font-broadcast text-base font-extrabold text-[#F4F7FB]">
                  {myTeam.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowTeammates((v) => !v)}
                className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#9BB0CE] hover:text-[#10C5C7]"
              >
                <Users className="h-3 w-3" />
                {teammates.length} мүше · Тізімді көру
              </button>
            </div>

            <div className="text-right">
              <div className="font-broadcast text-3xl leading-none font-extrabold tabular-nums text-[#E9BC64]">
                {myTeam.score}
              </div>
              <div className="text-[10px] font-bold tracking-wider text-[#9BB0CE] uppercase">
                балл
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E9BC64]/45 bg-[#162640]/90 p-3.5 text-xs">
            {snapshot.room.assignmentMode === 'free' ? (
              <div className="space-y-2">
                <div className="font-bold text-[#E9BC64]">
                  Командаңызды таңдаңыз:
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {snapshot.teams.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void selectTeam(t.id)}
                      className="truncate rounded-lg border border-white/15 bg-[#091326]/80 px-2.5 py-2 text-left font-bold text-[#F4F7FB]"
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-[#D6E2F3]">
                Жүргізуші сізді командаға бөлгенше күтіңіз...
              </div>
            )}
          </div>
        )}

        <AnimatePresence>
          {showTeammates && myTeam && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden rounded-2xl border border-white/10 bg-[#091326]/90 px-4 py-3 text-xs"
            >
              <div className="mb-1.5 font-bold text-[#9BB0CE] uppercase">
                Команда мүшелері:
              </div>
              <div className="flex flex-wrap gap-2">
                {teammates.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#162640] px-2.5 py-1 text-[#F4F7FB]"
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        m.isOnline ? 'bg-[#2DD4A0]' : 'bg-[#6E84A5]'
                      }`}
                    />
                    {m.name}
                  </span>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Center Stage: Live Question or Waiting for Host Selection */}
      <main className="my-4 flex flex-1 flex-col justify-center">
        {activeQuestion ? (
          <div className="stage-panel-cyan rounded-3xl p-5 text-center">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-lg border border-[#10C5C7]/45 bg-[#10C5C7]/15 px-2.5 py-1 font-broadcast text-[11px] font-extrabold text-[#10C5C7] uppercase">
                {activeCategory?.title}
              </span>
              <span className="font-broadcast text-xs font-bold text-[#E9BC64]">
                10 БАЛЛ · #{activeQuestion.id}
              </span>
            </div>

            {activeQuestion.hint && (
              <div className="mt-4">
                <div className="font-broadcast text-lg font-black tracking-wider text-[#E9BC64] uppercase">
                  {activeQuestion.hint}
                </div>
                <div className="mx-auto mt-1.5 h-[2px] w-16 bg-gradient-to-r from-[#E9BC64] to-[#10C5C7]" />
              </div>
            )}

            {isVideoStage ? (
              <div className="mt-4 space-y-3">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#10C5C7]/45 bg-[#10C5C7]/12 px-3 py-1 font-broadcast text-[11px] font-extrabold text-[#10C5C7]">
                  <Film className="h-3.5 w-3.5" />
                  ВИДЕОСҰРАҚ · МҰҚИЯТ ҚАРАҢЫЗ
                </div>
                <VideoQuestionPlayer
                  questionId={activeQuestion.id}
                  video={activeQuestion.video}
                  playback={session.video}
                  serverOffsetMs={serverOffsetMs}
                  isHost={false}
                  isMultiplayer={true}
                  compact
                  onControl={() => {}}
                  onAttachVideo={() => {}}
                />
              </div>
            ) : (
              <>
                <h2 className="mt-4 text-lg leading-snug font-bold text-[#F4F7FB] sm:text-xl">
                  {activeQuestion.question}
                </h2>

                <div className="mt-4 flex justify-center">
                  <TimerRing
                    timer={{
                      duration: session.timerDuration,
                      remaining: liveTimerRemaining,
                      isRunning: session.timerIsRunning,
                      expired: liveTimerExpired,
                    }}
                    size="md"
                  />
                </div>

                {/* Revealed Answer (ONLY rendered after host reveals) */}
                {activeQuestion.isAnswerRevealed &&
                  activeQuestion.revealedAnswer && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-4 rounded-2xl border border-[#E9BC64]/60 bg-[#E9BC64]/15 p-4 text-left"
                    >
                      <div className="font-broadcast text-[11px] font-extrabold tracking-widest text-[#E9BC64] uppercase">
                        ДҰРЫС ЖАУАП
                      </div>
                      <div className="font-display mt-1 text-lg font-bold text-[#F4F7FB]">
                        {activeQuestion.revealedAnswer}
                      </div>
                      {activeQuestion.revealedExplanation && (
                        <p className="mt-1.5 text-xs leading-relaxed text-[#D6E2F3]">
                          {activeQuestion.revealedExplanation}
                        </p>
                      )}
                      <RevealedAnswerMedia
                        questionId={activeQuestion.id}
                        image={activeQuestion.revealedImage}
                        compact
                      />
                    </motion.div>
                  )}
              </>
            )}
          </div>
        ) : (
          <div className="stage-panel rounded-3xl p-6 text-center">
            <div className="font-broadcast text-sm font-bold text-[#10C5C7] uppercase">
              Сұрақ таңдалуда
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#9BB0CE]">
              Жүргізуші келесі сұрақты ашқан бойда, ол осы жерде пайда болады.
            </p>
          </div>
        )}
      </main>

      {/* Bottom Giant Buzzer Action */}
      <footer className="pb-2">
        {isVideoStage ? (
          <div className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-[#10C5C7]/35 bg-[#162640]/85 px-5 py-5 font-broadcast text-sm font-bold text-[#10C5C7]">
            <Film className="h-5 w-5 shrink-0" />
            <span>Видео аяқталған соң сұрақ ашылады</span>
          </div>
        ) : activeQuestion && myTeam ? (
          myTeamBuzzed ? (
            <div className="flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-[#2DD4A0] bg-[#2DD4A0]/20 px-6 py-5 font-broadcast text-base font-extrabold text-[#2DD4A0] shadow-[0_0_32px_rgba(45,212,160,0.4)]">
              <CheckCircle2 className="h-6 w-6 shrink-0" />
              <span>СІЗДІҢ КОМАНДА БІРІНШІ БОЛДЫ!</span>
            </div>
          ) : myTeamEliminated ? (
            <div className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-[#F25F5C]/45 bg-[#F25F5C]/12 px-5 py-5 font-broadcast text-sm font-bold text-[#FFD2D1]">
              <XCircle className="h-5 w-5 shrink-0" />
              <span>Бұл сұрақта командаңыз жауап беріп қойды</span>
            </div>
          ) : buzzedTeam ? (
            <div className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-[#E9BC64]/45 bg-[#162640]/90 px-5 py-5 font-broadcast text-sm font-bold text-[#E9BC64]">
              <Lock className="h-5 w-5 shrink-0" />
              <span>Жауап береді: {buzzedTeam.name}</span>
            </div>
          ) : !session.buzzerOpen ? (
            <div className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/12 bg-[#162640]/80 px-5 py-5 font-broadcast text-sm font-bold text-[#9BB0CE]">
              <Lock className="h-5 w-5 shrink-0" />
              <span>Жүргізуші рұқсатын күтуде</span>
            </div>
          ) : (
            <button
              type="button"
              disabled={buzzSubmitting}
              onClick={() => void handleBuzz()}
              className="flex w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-[#E9BC64] via-[#f6d486] to-[#E9BC64] px-6 py-5 font-broadcast text-xl font-black tracking-wider text-[#091326] shadow-[0_14px_36px_-6px_rgba(233,188,100,0.75)] transition active:scale-[0.97] disabled:opacity-60"
            >
              <BellRing className="h-7 w-7" />
              <span>{buzzSubmitting ? 'ЖІБЕРІЛУДЕ...' : 'ЖАУАП БЕРУ'}</span>
            </button>
          )
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#162640]/60 px-4 py-3 text-center text-xs text-[#9BB0CE]">
            Ойын барысын қадағалаңыз · {snapshot.questions.filter((q) => q.isUsed).length} / {snapshot.questions.length} сұрақ өтті
          </div>
        )}
      </footer>
    </div>
  );
};
