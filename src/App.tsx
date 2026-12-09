import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { BrainRingStage } from './components/BrainRingStage';
import { ConfirmDialog } from './components/ConfirmDialog';
import { CountdownOverlay } from './components/CountdownOverlay';
import { FinaleScreen } from './components/FinaleScreen';
import { FlyingScoreOverlay } from './components/FlyingScoreOverlay';
import { HostPanel } from './components/HostPanel';
import { JoinRoomScreen } from './components/JoinRoomScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { PlayerGameScreen } from './components/PlayerGameScreen';
import { QrInviteModal } from './components/QrInviteModal';
import { QuestionModal } from './components/QuestionModal';
import { RulesModal } from './components/RulesModal';
import { ScoreboardBar } from './components/ScoreboardBar';
import { SettingsModal } from './components/SettingsModal';
import { StageBackdrop } from './components/StageBackdrop';
import { StartScreen } from './components/StartScreen';
import { TeamManagerScreen } from './components/TeamManagerScreen';
import { TopControlBar } from './components/TopControlBar';
import { TopicsBoard } from './components/TopicsBoard';
import { useFullscreen } from './hooks/useFullscreen';
import { useHotkeys } from './hooks/useHotkeys';
import {
  MultiplayerProvider,
  useMultiplayer,
} from './realtime/MultiplayerContext';
import { GameProvider, useGame } from './store/GameContext';
import { buildLocalStateFromSnapshot } from './utils/snapshotFallback';
import { soundEngine } from './utils/sound';

const ZerdeStage: React.FC = () => {
  const {
    state,
    dispatch,
    isProjector,
    toast,
    showToast,
    isHostPanelOpen,
    setHostPanelOpen,
    isRulesOpen,
    setRulesOpen,
    isSettingsOpen,
    setSettingsOpen,
  } = useGame();
  const {
    snapshot,
    connectionStatus,
    projectorRoomCode,
    initialJoinCode,
    countdownDigit,
    mpFlyEvent,
    errorMessage,
    clearError,
    controlTimer,
    revealAnswer,
    hideAnswer,
    awardQuestion,
    finishQuestionNoPoints,
    undoLastScore,
    closeQuestion,
    finishGame,
    leaveRoom,
  } = useMultiplayer();
  const { toggleFullscreen } = useFullscreen();

  const [confirmMode, setConfirmMode] = useState<'menu' | 'finish' | null>(null);
  const [isQrOpen, setIsQrOpen] = useState(false);

  const switchToOfflineFallback = () => {
    if (!snapshot) return;
    const localConverted = buildLocalStateFromSnapshot(snapshot, state);
    dispatch({ type: 'RESUME_SAVED_GAME', state: localConverted });
    void leaveRoom();
    showToast(
      'Офлайн режимге көшірілді — барлық ұпайлар мен сұрақтар сақталды',
      'gold',
    );
  };

  // Auto-open Join view if arrived via QR link (?join=482731)
  useEffect(() => {
    if (initialJoinCode && !snapshot && !projectorRoomCode) {
      dispatch({ type: 'NAVIGATE', screen: 'join' });
    }
  }, [initialJoinCode, snapshot, projectorRoomCode, dispatch]);

  useEffect(() => {
    if (errorMessage) {
      showToast(errorMessage, 'danger');
      clearError();
    }
  }, [errorMessage, showToast, clearError]);

  const isMp = Boolean(snapshot);
  const mpRole = snapshot?.self?.role;
  const isHostControlsAllowed =
    !isProjector && (!isMp || mpRole === 'HOST');

  const isGameActive = snapshot
    ? snapshot.room.status === 'active'
    : state.screen === 'game';

  const activeQuestionId = snapshot
    ? snapshot.session.activeQuestionId
    : state.activeQuestionId;

  const activePlayback = snapshot
    ? snapshot.session.video
    : state.videoPlayback;
  const activeIsVideoStage =
    Boolean(activeQuestionId) &&
    (snapshot
      ? snapshot.questions.find((q) => q.id === activeQuestionId)?.type ===
        'video'
      : state.questions.find((q) => q.id === activeQuestionId)?.type ===
        'video') &&
    activePlayback?.stage === 'video';

  const modalBlocking =
    isHostPanelOpen ||
    isRulesOpen ||
    isSettingsOpen ||
    isQrOpen ||
    confirmMode !== null;

  const hotkeyHandlers = useMemo(
    () => ({
      enabled: isHostControlsAllowed,
      onToggleTimer: () => {
        if (
          !isGameActive ||
          !activeQuestionId ||
          modalBlocking ||
          activeIsVideoStage
        ) {
          return;
        }
        if (snapshot) {
          void controlTimer(
            snapshot.session.timerIsRunning ? 'pause' : 'start',
          );
        } else {
          dispatch({
            type: state.timer.isRunning ? 'TIMER_PAUSE' : 'TIMER_START',
          });
        }
      },
      onResetTimer: () => {
        if (
          !isGameActive ||
          !activeQuestionId ||
          modalBlocking ||
          activeIsVideoStage
        ) {
          return;
        }
        if (snapshot) void controlTimer('reset');
        else dispatch({ type: 'TIMER_RESET' });
      },
      onToggleAnswer: () => {
        if (
          !isGameActive ||
          !activeQuestionId ||
          modalBlocking ||
          activeIsVideoStage
        ) {
          return;
        }
        if (snapshot) {
          const activeQ = snapshot.questions.find(
            (q) => q.id === activeQuestionId,
          );
          if (activeQ?.isAnswerRevealed) void hideAnswer();
          else void revealAnswer();
          return;
        }
        if (!state.isAnswerRevealed && state.soundEnabled) {
          soundEngine.playAnswerReveal();
        }
        dispatch({ type: 'TOGGLE_ANSWER' });
      },
      onAwardTeamIndex: (idx: number) => {
        if (!isGameActive || !activeQuestionId || modalBlocking) return;
        const teamsList = snapshot ? snapshot.teams : state.teams;
        const team = teamsList[idx];
        if (!team) return;

        if (snapshot) {
          void awardQuestion(team.id).then(() =>
            showToast(`«${team.name}» командасына +10 балл берілді`, 'gold'),
          );
          return;
        }

        if (state.mode === 'brainring' && !state.buzzedTeamId) {
          if (state.soundEnabled) soundEngine.playBuzzer();
          dispatch({ type: 'BUZZ_TEAM', teamId: team.id });
        } else {
          if (state.soundEnabled) soundEngine.playScoreAward();
          dispatch({ type: 'AWARD_QUESTION', teamId: team.id });
          showToast(`«${team.name}» командасына +10 балл берілді`, 'gold');
        }
      },
      onFinishNoPoints: () => {
        if (!isGameActive || !activeQuestionId || modalBlocking) return;
        if (snapshot) void finishQuestionNoPoints();
        else dispatch({ type: 'FINISH_QUESTION_NO_POINTS' });
      },
      onUndo: () => {
        if (snapshot) {
          if (snapshot.scoreEvents.length === 0) return;
          void undoLastScore().then(() =>
            showToast('Соңғы әрекет болдырылмады'),
          );
          return;
        }
        if (state.history.length === 0) return;
        dispatch({ type: 'UNDO_LAST_ACTION' });
        showToast('Соңғы әрекет болдырылмады');
      },
      onToggleHostPanel: () => {
        if (!isGameActive) return;
        setHostPanelOpen(!isHostPanelOpen);
      },
      onToggleFullscreen: () => {
        void toggleFullscreen();
      },
      onToggleSound: () => {
        dispatch({ type: 'TOGGLE_SOUND' });
      },
      onEscape: () => {
        if (confirmMode) {
          setConfirmMode(null);
          return;
        }
        if (isQrOpen) {
          setIsQrOpen(false);
          return;
        }
        if (isHostPanelOpen) {
          setHostPanelOpen(false);
          return;
        }
        if (isSettingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (isRulesOpen) {
          setRulesOpen(false);
          return;
        }
        if (isGameActive && activeQuestionId) {
          const mode = snapshot ? snapshot.room.mode : state.mode;
          if (mode === 'topics') {
            if (snapshot) void closeQuestion();
            else dispatch({ type: 'CLOSE_QUESTION_WITHOUT_CONSUMING' });
          }
        }
      },
    }),
    [
      isHostControlsAllowed,
      isGameActive,
      activeQuestionId,
      activeIsVideoStage,
      modalBlocking,
      snapshot,
      state.timer.isRunning,
      state.isAnswerRevealed,
      state.soundEnabled,
      state.teams,
      state.mode,
      state.buzzedTeamId,
      state.history.length,
      isHostPanelOpen,
      isSettingsOpen,
      isRulesOpen,
      isQrOpen,
      confirmMode,
      controlTimer,
      revealAnswer,
      hideAnswer,
      awardQuestion,
      finishQuestionNoPoints,
      undoLastScore,
      closeQuestion,
      dispatch,
      showToast,
      setHostPanelOpen,
      setSettingsOpen,
      setRulesOpen,
      toggleFullscreen,
    ],
  );

  useHotkeys(hotkeyHandlers);

  const renderMainStage = () => {
    // 1. Dedicated Room Projector URL (`?view=projector&room=482731`)
    if (projectorRoomCode) {
      if (!snapshot) {
        return (
          <div className="relative z-20 flex min-h-screen flex-col items-center justify-center px-4 text-center">
            <div className="stage-panel-cyan rounded-3xl p-8">
              <div className="font-display gold-shimmer-text text-4xl font-bold">
                ЗЕРДЕ
              </div>
              <div className="mt-3 text-sm font-semibold text-[#10C5C7]">
                Проектор экраны · Бөлме #{projectorRoomCode} жүктелуде...
              </div>
            </div>
          </div>
        );
      }

      if (snapshot.room.status === 'lobby' || snapshot.room.status === 'countdown') {
        return <LobbyScreen projectorView />;
      }
      if (snapshot.room.status === 'finished') {
        return <FinaleScreen />;
      }
      return (
        <div className="relative z-20 flex min-h-screen flex-col">
          <TopControlBar
            onRequestMainMenu={() => {}}
            onRequestFinishGame={() => {}}
          />
          <ScoreboardBar />
          {snapshot.room.mode === 'topics' ? (
            <>
              <TopicsBoard />
              <QuestionModal />
            </>
          ) : (
            <BrainRingStage />
          )}
        </div>
      );
    }

    // 2. Active Multiplayer Session (HOST / PLAYER / SPECTATOR)
    if (snapshot && snapshot.self) {
      if (snapshot.self.role === 'PLAYER') {
        if (
          snapshot.room.status === 'lobby' ||
          snapshot.room.status === 'countdown'
        ) {
          return <JoinRoomScreen />;
        }
        return <PlayerGameScreen />;
      }

      if (
        snapshot.room.status === 'lobby' ||
        snapshot.room.status === 'countdown'
      ) {
        return <LobbyScreen projectorView={snapshot.self.role === 'SPECTATOR'} />;
      }

      if (snapshot.room.status === 'finished') {
        return <FinaleScreen />;
      }

      return (
        <div className="relative z-20 flex min-h-screen flex-col">
          <TopControlBar
            onRequestMainMenu={() => setConfirmMode('menu')}
            onRequestFinishGame={() => setConfirmMode('finish')}
            onOpenQrModal={() => setIsQrOpen(true)}
          />
          <ScoreboardBar />
          {snapshot.room.mode === 'topics' ? (
            <>
              <TopicsBoard />
              <QuestionModal />
            </>
          ) : (
            <BrainRingStage />
          )}
        </div>
      );
    }

    // 3. Local Offline / Start / Setup / Join Flows
    if (state.screen === 'join') {
      return isProjector ? <StartScreen /> : <JoinRoomScreen />;
    }

    if (state.screen === 'setup') {
      return isProjector ? <StartScreen /> : <TeamManagerScreen />;
    }

    if (state.screen === 'game') {
      return (
        <div className="relative z-20 flex min-h-screen flex-col">
          <TopControlBar
            onRequestMainMenu={() => setConfirmMode('menu')}
            onRequestFinishGame={() => setConfirmMode('finish')}
          />
          <ScoreboardBar />
          {state.mode === 'topics' ? (
            <>
              <TopicsBoard />
              <QuestionModal />
            </>
          ) : (
            <BrainRingStage />
          )}
        </div>
      );
    }

    if (state.screen === 'finale') {
      return <FinaleScreen />;
    }

    return <StartScreen />;
  };

  return (
    <MotionConfig
      reducedMotion={state.simplifiedEffects ? 'always' : 'user'}
    >
      <div className="relative flex min-h-screen flex-col text-[#F4F7FB]">
        <StageBackdrop simplifiedEffects={state.simplifiedEffects} />

        {renderMainStage()}

        {snapshot &&
          isHostControlsAllowed &&
          (connectionStatus === 'reconnecting' ||
            connectionStatus === 'error') && (
            <div className="fixed top-16 left-1/2 z-[80] flex w-[92vw] max-w-xl -translate-x-1/2 flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E9BC64]/60 bg-[#162640]/95 px-4 py-2.5 text-xs shadow-2xl backdrop-blur-md">
              <span className="font-semibold text-[#F6DFA4]">
                Сервермен байланыс үзілді. Қайта қосылуда...
              </span>
              <button
                type="button"
                onClick={switchToOfflineFallback}
                className="rounded-xl bg-[#E9BC64] px-3 py-1.5 font-bold text-[#091326]"
              >
                Офлайн режимде жалғастыру
              </button>
            </div>
          )}

        <CountdownOverlay digit={countdownDigit} />

        <FlyingScoreOverlay
          event={snapshot ? mpFlyEvent : state.lastFlyEvent}
          simplifiedEffects={state.simplifiedEffects}
        />

        {isHostControlsAllowed && (
          <>
            <HostPanel
              open={isHostPanelOpen}
              onClose={() => setHostPanelOpen(false)}
              onRequestFinishGame={() => setConfirmMode('finish')}
              onSwitchToOffline={switchToOfflineFallback}
            />
            <RulesModal
              open={isRulesOpen}
              onClose={() => setRulesOpen(false)}
            />
            <SettingsModal
              open={isSettingsOpen}
              onClose={() => setSettingsOpen(false)}
            />
            <QrInviteModal
              open={isQrOpen}
              onClose={() => setIsQrOpen(false)}
            />

            <ConfirmDialog
              open={confirmMode === 'menu'}
              title="Басты мәзірге оралу"
              description={
                snapshot
                  ? 'Онлайн ойын бөлмесінен басты мәзірге ораласыз. Бөлмеге қайта кіруге болады.'
                  : 'Ағымдағы ойын барысы сақталады, бірақ сіз басты экранға шығасыз. Жалғастырасыз ба?'
              }
              confirmLabel="Басты мәзірге өту"
              onCancel={() => setConfirmMode(null)}
              onConfirm={() => {
                setConfirmMode(null);
                if (snapshot) {
                  void leaveRoom().then(() =>
                    dispatch({ type: 'NAVIGATE', screen: 'start' }),
                  );
                } else {
                  dispatch({ type: 'NAVIGATE', screen: 'start' });
                }
              }}
            />

            <ConfirmDialog
              open={confirmMode === 'finish'}
              title="Ойынды аяқтау"
              description="Ағымдағы ұпайлар бойынша қорытынды табло және жеңімпаздар экраны ашылады."
              confirmLabel="Қорытындыны ашу"
              tone="gold"
              onCancel={() => setConfirmMode(null)}
              onConfirm={() => {
                setConfirmMode(null);
                if (snapshot) void finishGame();
                else dispatch({ type: 'NAVIGATE', screen: 'finale' });
              }}
            />
          </>
        )}

        {/* Toast Notification */}
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-[110] w-max max-w-[92vw] -translate-x-1/2 px-2">
          <AnimatePresence>
            {toast && (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                className={`rounded-2xl border px-4 py-2 text-center text-xs font-bold shadow-2xl backdrop-blur-md sm:px-5 sm:text-sm ${
                  toast.tone === 'gold'
                    ? 'border-[#E9BC64]/60 bg-[#162640]/95 text-[#F6DFA4]'
                    : toast.tone === 'danger'
                      ? 'border-[#F25F5C]/60 bg-[#32151C]/95 text-[#FFD2D1]'
                      : 'border-[#10C5C7]/50 bg-[#162640]/95 text-[#F4F7FB]'
                }`}
              >
                {toast.text}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
};

export function App() {
  return (
    <GameProvider>
      <MultiplayerProvider>
        <ZerdeStage />
      </MultiplayerProvider>
    </GameProvider>
  );
}

export default App;
