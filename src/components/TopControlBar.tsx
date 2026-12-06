import React from 'react';
import {
  Home,
  Maximize2,
  Minimize2,
  MonitorPlay,
  QrCode,
  Settings,
  SlidersHorizontal,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useFullscreen } from '../hooks/useFullscreen';
import { useMultiplayer } from '../realtime/MultiplayerContext';
import { useGame } from '../store/GameContext';

interface TopControlBarProps {
  onRequestMainMenu: () => void;
  onRequestFinishGame: () => void;
  onOpenQrModal?: () => void;
}

export const TopControlBar: React.FC<TopControlBarProps> = ({
  onRequestMainMenu,
  onRequestFinishGame,
  onOpenQrModal,
}) => {
  const {
    state,
    dispatch,
    isProjector,
    openProjectorWindow,
    setHostPanelOpen,
    setSettingsOpen,
    showToast,
  } = useGame();
  const {
    snapshot,
    connectionStatus,
    openProjectorForRoom,
    undoLastScore,
  } = useMultiplayer();
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  const isMp = Boolean(snapshot);
  const isSpectator =
    isProjector ||
    (snapshot?.self ? snapshot.self.role !== 'HOST' : isMp);

  const mode = snapshot ? snapshot.room.mode : state.mode;
  const roundNumber = snapshot ? snapshot.room.roundNumber : state.roundNumber;
  const totalCount = snapshot
    ? snapshot.questions.length
    : state.questions.length;
  const usedCount = snapshot
    ? snapshot.questions.filter((q) => q.isUsed).length
    : state.usedQuestionIds.length;
  const progressPct =
    totalCount > 0 ? Math.round((usedCount / totalCount) * 100) : 0;

  const canUndo = snapshot
    ? snapshot.scoreEvents.length > 0
    : state.history.length > 0;

  const onlineCount = snapshot
    ? snapshot.participants.filter((p) => p.role !== 'HOST' && p.isOnline)
        .length
    : 0;

  const handleUndo = () => {
    if (snapshot) {
      void undoLastScore().then(() =>
        showToast('Соңғы әрекет болдырылмады'),
      );
    } else {
      dispatch({ type: 'UNDO_LAST_ACTION' });
      showToast('Соңғы әрекет болдырылмады');
    }
  };

  return (
    <header className="relative z-30 border-b border-white/10 bg-[#091326]/85 px-3 py-2.5 backdrop-blur-md sm:px-6">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2.5">
        {/* Left: Brand & Mode & Room Code & Progress */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-4">
          <div className="flex items-center gap-2.5">
            <span className="font-display gold-shimmer-text text-xl font-bold tracking-wider sm:text-2xl">
              ЗЕРДЕ
            </span>
            <span className="hidden h-4 w-px bg-white/15 sm:inline-block" />
            <span className="rounded-lg border border-[#10C5C7]/35 bg-[#10C5C7]/12 px-2.5 py-0.5 font-broadcast text-[11px] font-bold tracking-wider text-[#10C5C7] uppercase">
              {mode === 'topics' ? 'Тақырыптар' : 'Брейн-ринг'}
            </span>
            {roundNumber > 1 && (
              <span className="rounded-lg border border-[#E9BC64]/40 bg-[#E9BC64]/15 px-2 py-0.5 font-broadcast text-[11px] font-bold text-[#E9BC64]">
                {roundNumber}-тур
              </span>
            )}
          </div>

          {snapshot && (
            <div className="flex items-center gap-2 rounded-xl border border-[#E9BC64]/35 bg-[#162640]/85 px-2.5 py-1 text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  connectionStatus === 'connected'
                    ? 'bg-[#2DD4A0]'
                    : 'bg-[#E9BC64]'
                }`}
              />
              <span className="font-broadcast font-extrabold tracking-widest tabular-nums text-[#E9BC64]">
                #{snapshot.room.code}
              </span>
              <span className="hidden text-[11px] text-[#9BB0CE] sm:inline">
                · {onlineCount} онлайн
              </span>
            </div>
          )}

          {/* Used questions progress pill */}
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#162640]/75 px-3 py-1.5">
            <span className="text-[11px] font-semibold text-[#9BB0CE]">
              Сұрақтар:
            </span>
            <span className="font-broadcast text-xs font-extrabold tabular-nums text-[#F4F7FB]">
              {usedCount} / {totalCount}
            </span>
            <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-white/10 sm:block">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#10C5C7] to-[#E9BC64] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right: Host controls or clean Projector indicator */}
        {!isSpectator ? (
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {canUndo && (
              <button
                type="button"
                onClick={handleUndo}
                title="Соңғы әрекетті болдырмау (Ctrl+Z)"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#162640]/80 px-2.5 py-1.5 text-xs font-semibold text-[#D6E2F3] transition hover:border-[#E9BC64]/60 hover:text-[#E9BC64]"
              >
                <Undo2 className="h-4 w-4" />
                <span className="hidden lg:inline">Болдырмау</span>
              </button>
            )}

            {snapshot && onOpenQrModal && (
              <button
                type="button"
                onClick={onOpenQrModal}
                title="QR-код және бөлме коды"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9BC64]/40 bg-[#E9BC64]/12 px-2.5 py-1.5 text-xs font-bold text-[#E9BC64] transition hover:bg-[#E9BC64]/22"
              >
                <QrCode className="h-4 w-4" />
                <span className="hidden sm:inline">QR</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => dispatch({ type: 'TOGGLE_SOUND' })}
              title="Дыбысты қосу/өшіру (M)"
              aria-label="Дыбыс"
              className="rounded-xl border border-white/12 bg-[#162640]/80 p-2 text-[#D6E2F3] transition hover:border-[#10C5C7]/50 hover:text-[#10C5C7]"
            >
              {state.soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[#10C5C7]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#9BB0CE]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setHostPanelOpen(true)}
              title="Жүргізуші панелі (H)"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#10C5C7]/45 bg-[#10C5C7]/15 px-3 py-1.5 text-xs font-bold text-[#10C5C7] transition hover:bg-[#10C5C7]/25"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">Жүргізуші панелі</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (snapshot) {
                  openProjectorForRoom(snapshot.room.code);
                } else {
                  openProjectorWindow();
                }
              }}
              title="Проектор терезесін ашу"
              className="hidden items-center gap-1.5 rounded-xl border border-white/12 bg-[#162640]/80 px-2.5 py-1.5 text-xs font-semibold text-[#D6E2F3] transition hover:border-[#10C5C7]/50 hover:text-[#10C5C7] xl:inline-flex"
            >
              <MonitorPlay className="h-4 w-4 text-[#10C5C7]" />
              <span>Проектор</span>
            </button>

            <button
              type="button"
              onClick={onRequestFinishGame}
              title="Ойынды аяқтау және жеңімпаздарды көрсету"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9BC64]/45 bg-[#E9BC64]/12 px-2.5 py-1.5 text-xs font-bold text-[#E9BC64] transition hover:bg-[#E9BC64]/22"
            >
              <Trophy className="h-4 w-4" />
              <span className="hidden md:inline">Қорытынды</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Баптаулар"
              aria-label="Баптаулар"
              className="rounded-xl border border-white/12 bg-[#162640]/80 p-2 text-[#D6E2F3] transition hover:border-white/30 hover:text-[#F4F7FB]"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title="Толық экран (F)"
              aria-label="Толық экран"
              className="rounded-xl border border-white/12 bg-[#162640]/80 p-2 text-[#D6E2F3] transition hover:border-[#10C5C7]/50 hover:text-[#10C5C7]"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4 text-[#10C5C7]" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onRequestMainMenu}
              title="Басты мәзірге оралу"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#162640]/80 px-2.5 py-1.5 text-xs font-semibold text-[#D6E2F3] transition hover:border-[#F25F5C]/50 hover:text-[#FFD2D1]"
            >
              <Home className="h-4 w-4" />
              <span className="hidden lg:inline">Басты мәзір</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="rounded-lg border border-white/10 bg-[#162640]/70 px-3 py-1 text-[11px] font-semibold tracking-wider text-[#9BB0CE] uppercase">
              {isProjector ? 'Проектор экраны' : 'Көрермен'}
            </span>
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Толық экран"
              className="rounded-xl border border-white/12 bg-[#162640]/80 p-2 text-[#D6E2F3] transition hover:border-[#10C5C7]/50 hover:text-[#10C5C7]"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4 text-[#10C5C7]" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
