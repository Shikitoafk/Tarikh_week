import React from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  Crown,
  Download,
  Home,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';
import { computeGameStats, computeRankings } from '../utils/shuffle';
import { exportGameResultsJson } from '../utils/storage';
import { ConfettiCanvas } from './ConfettiCanvas';
import { OrnamentDivider, ShanyrakHalo } from './KazakhOrnament';
import { TeamEmblemIcon } from './TeamEmblemIcon';

export const FinaleScreen: React.FC = () => {
  const { state, dispatch, isProjector, showToast } = useGame();
  const { snapshot, startNextRound, closeRoom, leaveRoom } = useMultiplayer();

  const isMp = Boolean(snapshot);
  const isReadOnly =
    isProjector || (snapshot ? snapshot.self?.role !== 'HOST' : false);

  const teams = snapshot ? snapshot.teams : state.teams;
  const roundNumber = snapshot ? snapshot.room.roundNumber : state.roundNumber;

  const mpOutcomes = snapshot
    ? Object.fromEntries(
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
      )
    : state.questionOutcomes;

  const synthState = snapshot
    ? {
        ...state,
        mode: snapshot.room.mode,
        roundNumber: snapshot.room.roundNumber,
        teams: snapshot.teams,
        questions: snapshot.questions.map((q) => ({
          id: q.id,
          category: q.category,
          hint: q.hint,
          question: q.question,
          answer: q.answer ?? q.revealedAnswer ?? '',
          points: 10 as const,
        })),
        usedQuestionIds: snapshot.questions
          .filter((q) => q.isUsed)
          .map((q) => q.id),
        questionOutcomes: mpOutcomes,
      }
    : state;

  const rankings = computeRankings(teams, mpOutcomes);
  const stats = computeGameStats(synthState);

  const handleExport = () => {
    exportGameResultsJson(synthState);
    showToast('Ойын нәтижелері JSON файлына сақталды', 'gold');
  };

  return (
    <div className="relative z-20 flex min-h-screen flex-col items-center justify-center px-4 py-8 sm:px-8 sm:py-10">
      <ConfettiCanvas
        active={true}
        simplifiedEffects={state.simplifiedEffects}
      />

      <ShanyrakHalo className="pointer-events-none fixed top-1/2 left-1/2 z-0 h-[440px] w-[440px] -translate-x-1/2 -translate-y-1/2 opacity-30 sm:h-[680px] sm:w-[680px]" />

      <motion.div
        initial={false}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="stage-panel-cyan relative z-20 w-full max-w-5xl rounded-3xl p-6 sm:p-10"
      >
        {/* Grand Celebration Header */}
        <div className="text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#E9BC64]/45 bg-[#E9BC64]/15 px-4 py-1 text-xs font-extrabold tracking-[0.22em] text-[#E9BC64] uppercase">
            <Sparkles className="h-3.5 w-3.5" />
            ЗЕРДЕ · {roundNumber}-ТУР ҚОРЫТЫНДЫСЫ
          </div>

          <h1 className="font-display gold-shimmer-text text-4xl font-bold tracking-wider sm:text-6xl">
            ҚҰТТЫҚТАЙМЫЗ!
          </h1>

          <OrnamentDivider className="mx-auto my-5 max-w-md" tone="gold" />

          {/* Winner / Tie Spotlight */}
          {rankings.isTie ? (
            <div className="rounded-2xl border border-[#E9BC64]/50 bg-gradient-to-b from-[#E9BC64]/16 to-[#091326]/70 px-6 py-5">
              <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-[#E9BC64] px-3.5 py-1 font-broadcast text-xs font-extrabold tracking-wider text-[#091326] uppercase">
                <Award className="h-4 w-4" />
                ТЕҢ ОЙЫН!
              </div>
              <div className="font-display mt-1 text-2xl font-bold text-[#F4F7FB] sm:text-3xl">
                {rankings.winners.map((w) => w.team.name).join(' · ')}
              </div>
              <div className="font-broadcast mt-2 text-lg font-extrabold tabular-nums text-[#E9BC64]">
                Әрқайсысы {rankings.topScore} балл жинады
              </div>
            </div>
          ) : (
            rankings.winners[0] && (
              <div className="rounded-2xl border border-[#E9BC64]/55 bg-gradient-to-b from-[#E9BC64]/18 to-[#091326]/70 px-6 py-5 shadow-[0_0_45px_-14px_rgba(233,188,100,0.5)]">
                <div className="mb-1.5 flex items-center justify-center gap-2 text-xs font-bold tracking-[0.22em] text-[#E9BC64] uppercase">
                  <Crown className="h-4 w-4" />
                  Ойын жеңімпазы
                </div>
                <div className="font-display text-3xl font-bold text-[#F4F7FB] sm:text-5xl">
                  {rankings.winners[0].team.name}
                </div>
                <div className="font-broadcast mt-2 text-xl font-extrabold tabular-nums text-[#E9BC64]">
                  {rankings.winners[0].team.score} балл ·{' '}
                  {rankings.winners[0].correctCount} дұрыс жауап
                </div>
              </div>
            )
          )}
        </div>

        {/* Full Standings Table (supports 2..12 teams cleanly) */}
        <div className="mt-7">
          <h2 className="mb-3 font-broadcast text-xs font-bold tracking-[0.2em] text-[#9BB0CE] uppercase">
            Қорытынды турнир кестесі ({teams.length} команда)
          </h2>
          <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
            {rankings.ranked.map((entry) => {
              const barPct =
                rankings.topScore > 0
                  ? Math.max(
                      6,
                      Math.round((entry.team.score / rankings.topScore) * 100),
                    )
                  : 0;

              return (
                <div
                  key={entry.team.id}
                  className={`relative flex flex-col gap-2 overflow-hidden rounded-2xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
                    entry.isLeader
                      ? 'border-[#E9BC64]/65 bg-[#1D3254]/90'
                      : 'border-white/10 bg-[#091326]/75'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-broadcast text-sm font-extrabold tabular-nums ${
                        entry.rank === 1
                          ? 'bg-[#E9BC64] text-[#091326]'
                          : entry.rank === 2
                            ? 'bg-[#D6E2F3]/20 text-[#F4F7FB]'
                            : entry.rank === 3
                              ? 'bg-[#C98449]/25 text-[#F2B783]'
                              : 'bg-white/8 text-[#9BB0CE]'
                      }`}
                    >
                      {entry.rank}
                    </span>

                    <TeamEmblemIcon
                      emblem={entry.team.emblem}
                      color={entry.team.color}
                      className="h-4 w-4 shrink-0"
                    />

                    <div>
                      <div className="flex items-center gap-2 font-broadcast text-base font-bold text-[#F4F7FB]">
                        <span>{entry.team.name}</span>
                        {entry.isLeader && (
                          <Crown className="h-4 w-4 text-[#E9BC64]" />
                        )}
                      </div>
                      <div className="text-xs text-[#9BB0CE]">
                        Дұрыс жауаптар:{' '}
                        <span className="font-semibold tabular-nums text-[#D6E2F3]">
                          {entry.correctCount}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 sm:min-w-[230px] sm:justify-end">
                    <div className="hidden h-2 flex-1 overflow-hidden rounded-full bg-white/10 sm:block">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${barPct}%`,
                          backgroundColor: entry.team.color,
                        }}
                      />
                    </div>
                    <div className="font-broadcast text-2xl font-extrabold tabular-nums text-[#E9BC64]">
                      {entry.team.score}{' '}
                      <span className="text-xs font-semibold text-[#9BB0CE]">
                        балл
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Game Statistics */}
        <div className="mt-7 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-[#091326]/70 p-4">
            <div className="text-xs font-semibold text-[#9BB0CE]">
              Ойналған сұрақтар
            </div>
            <div className="font-broadcast mt-1 text-2xl font-extrabold tabular-nums text-[#F4F7FB]">
              {stats.usedQuestions}{' '}
              <span className="text-sm font-semibold text-[#9BB0CE]">
                / {stats.totalQuestions}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#091326]/70 p-4">
            <div className="text-xs font-semibold text-[#9BB0CE]">
              Берілген жалпы ұпай
            </div>
            <div className="font-broadcast mt-1 text-2xl font-extrabold tabular-nums text-[#10C5C7]">
              {stats.totalAwardedPoints}{' '}
              <span className="text-sm font-semibold text-[#9BB0CE]">
                / {stats.maxPossiblePoints}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#091326]/70 p-4">
            <div className="text-xs font-semibold text-[#9BB0CE]">
              Баллсыз аяқталған сұрақ
            </div>
            <div className="font-broadcast mt-1 text-2xl font-extrabold tabular-nums text-[#F4F7FB]">
              {stats.noPointsCount}
            </div>
          </div>
        </div>

        {/* Category breakdown */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-5">
          {stats.categoryStats.map((cat) => (
            <div
              key={cat.categoryId}
              className="rounded-xl border border-white/8 bg-[#091326]/60 px-3 py-2.5"
            >
              <div className="truncate text-xs font-bold text-[#D6E2F3]">
                {cat.title}
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-[#9BB0CE]">
                <span className="tabular-nums">
                  {cat.used}/{cat.total} сұрақ
                </span>
                <span className="font-bold tabular-nums text-[#E9BC64]">
                  {cat.awardedPoints} б.
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Host Action Buttons */}
        {!isReadOnly && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6">
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-2 rounded-xl border border-[#10C5C7]/45 bg-[#10C5C7]/14 px-4 py-2.5 text-xs font-bold text-[#10C5C7] transition hover:bg-[#10C5C7]/24"
              >
                <Download className="h-4 w-4" />
                Нәтижелерді JSON экспорттау
              </button>

              {!isMp && stats.remainingQuestions > 0 && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'NAVIGATE', screen: 'game' })}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-[#F4F7FB] transition hover:bg-white/10"
                >
                  <Play className="h-4 w-4" />
                  Ойынға оралу
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (isMp) {
                    void startNextRound(true).then(() =>
                      showToast('Келесі тур басталды (ұпайлар сақталды)', 'gold'),
                    );
                  } else {
                    dispatch({ type: 'START_NEXT_ROUND', keepScores: true });
                    showToast('Келесі тур басталды (ұпайлар сақталды)', 'gold');
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E9BC64]/50 bg-[#E9BC64]/15 px-4 py-2.5 text-xs font-extrabold text-[#E9BC64] transition hover:bg-[#E9BC64]/25"
              >
                <RotateCcw className="h-4 w-4" />
                2-турды бастау
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isMp) {
                    void closeRoom().then(() =>
                      dispatch({ type: 'NAVIGATE', screen: 'setup' }),
                    );
                  } else {
                    dispatch({ type: 'NAVIGATE', screen: 'setup' });
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#10C5C7] px-5 py-2.5 text-xs font-extrabold text-[#091326] transition hover:bg-[#27dcde]"
              >
                Жаңа ойын
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isMp) {
                    void leaveRoom().then(() =>
                      dispatch({ type: 'NAVIGATE', screen: 'start' }),
                    );
                  } else {
                    dispatch({ type: 'NAVIGATE', screen: 'start' });
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-[#D6E2F3] transition hover:bg-white/10"
              >
                <Home className="h-4 w-4" />
                Басты бетке
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
};
