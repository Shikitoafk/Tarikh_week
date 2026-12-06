import React from 'react';
import { Crown } from 'lucide-react';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';
import { TeamEmblemIcon } from './TeamEmblemIcon';

export const ScoreboardBar: React.FC = () => {
  const { state } = useGame();
  const { snapshot } = useMultiplayer();

  const isMp = Boolean(snapshot);
  const teams = snapshot ? snapshot.teams : state.teams;
  const buzzedTeamId = snapshot
    ? snapshot.session.buzzedTeamId
    : state.buzzedTeamId;
  const participants = snapshot?.participants ?? [];

  const maxScore = Math.max(...teams.map((t) => t.score), 0);
  const count = teams.length;
  const compact = count > 6;

  const gridColsClass =
    count <= 2
      ? 'grid-cols-2'
      : count === 3
        ? 'grid-cols-2 sm:grid-cols-3'
        : count === 4
          ? 'grid-cols-2 lg:grid-cols-4'
          : count === 5
            ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
            : count === 6
              ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
              : count <= 8
                ? 'grid-cols-2 sm:grid-cols-4 xl:grid-cols-8'
                : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6';

  return (
    <section
      aria-label="Командалар таблосы"
      className="relative z-20 mx-auto w-full max-w-[1600px] px-3 pt-2 pb-1.5 sm:px-6"
    >
      <div className={`grid gap-2 ${gridColsClass}`}>
        {teams.map((team, idx) => {
          const isLeader = maxScore > 0 && team.score === maxScore;
          const isBuzzed = buzzedTeamId === team.id;
          const onlineMembers = isMp
            ? participants.filter(
                (p) => p.role === 'PLAYER' && p.teamId === team.id && p.isOnline,
              ).length
            : 0;
          const totalMembers = isMp
            ? participants.filter(
                (p) => p.role === 'PLAYER' && p.teamId === team.id,
              ).length
            : 0;

          return (
            <div
              key={team.id}
              data-team-score-id={team.id}
              className={`relative flex items-center justify-between gap-2 overflow-hidden rounded-2xl border transition-all duration-300 ${
                compact ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'
              } ${
                isBuzzed
                  ? 'border-[#E9BC64] bg-[#1D3254] shadow-[0_0_24px_-4px_rgba(233,188,100,0.65)]'
                  : isLeader
                    ? 'border-[#E9BC64]/55 bg-[#162640]/92 shadow-[0_10px_28px_-14px_rgba(233,188,100,0.5)]'
                    : 'border-white/10 bg-[#162640]/75'
              }`}
            >
              {/* Left color bar */}
              <div
                className="absolute top-0 bottom-0 left-0 w-1.5"
                style={{ backgroundColor: team.color }}
              />

              <div className="min-w-0 pl-1.5">
                <div className="flex items-center gap-1.5">
                  <TeamEmblemIcon
                    emblem={team.emblem}
                    color={team.color}
                    className="h-3 w-3 shrink-0"
                  />
                  <span className="font-broadcast text-[10px] font-bold text-[#9BB0CE]">
                    #{idx + 1}
                  </span>
                  {isLeader && (
                    <Crown
                      className="h-3.5 w-3.5 shrink-0 text-[#E9BC64]"
                      aria-label="Көшбасшы"
                    />
                  )}
                  {isMp && totalMembers > 0 && (
                    <span className="rounded bg-white/8 px-1 py-0.2 text-[9px] font-bold tabular-nums text-[#9BB0CE]">
                      {onlineMembers}/{totalMembers}
                    </span>
                  )}
                </div>
                <div
                  className={`truncate font-broadcast font-bold text-[#F4F7FB] ${
                    compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                  }`}
                >
                  {team.name}
                </div>
              </div>

              <div className="shrink-0 text-right">
                <div
                  className={`font-broadcast leading-none font-extrabold tabular-nums ${
                    compact ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'
                  } ${isLeader ? 'text-[#E9BC64]' : 'text-[#F4F7FB]'}`}
                >
                  {team.score}
                </div>
                <div className="mt-0.5 text-[9px] font-semibold tracking-wider text-[#9BB0CE] uppercase">
                  балл
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
