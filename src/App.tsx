import React, { useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { BrainRingStage } from './components/BrainRingStage';
import { ConfirmDialog } from './components/ConfirmDialog';
import { FinaleScreen } from './components/FinaleScreen';
import { FlyingScoreOverlay } from './components/FlyingScoreOverlay';
import { HostPanel } from './components/HostPanel';
import { QuestionModal } from './components/QuestionModal';
import { RulesModal } from './components/RulesModal';
import { ScoreboardBar } from './components/ScoreboardBar';
import { SettingsModal } from './components/SettingsModal';
import { SetupScreen } from './components/SetupScreen';
import { StageBackdrop } from './components/StageBackdrop';
import { StartScreen } from './components/StartScreen';
import { TopControlBar } from './components/TopControlBar';
import { TopicsBoard } from './components/TopicsBoard';
import { useFullscreen } from './hooks/useFullscreen';
import { useHotkeys } from './hooks/useHotkeys';
import { MultiplayerProvider } from './realtime/MultiplayerContext';
import { GameProvider, useGame } from './store/GameContext';
import { soundEngine } from './utils/sound';

const ZerdeStage: React.FC = () => {
  const {
    state, dispatch, isProjector, toast, showToast,
    isHostPanelOpen, setHostPanelOpen, isRulesOpen, setRulesOpen,
    isSettingsOpen, setSettingsOpen,
  } = useGame();
  const { toggleFullscreen } = useFullscreen();
  const [confirmMode, setConfirmMode] = useState<'menu' | 'finish' | null>(null);

  const isGameActive = state.screen === 'game';
  const modalBlocking = isHostPanelOpen || isRulesOpen || isSettingsOpen || confirmMode !== null;
  const canControlQuestion = isGameActive && Boolean(state.activeQuestionId) &&
    !modalBlocking && state.videoPlayback.stage !== 'video';

  useHotkeys({
    enabled: !isProjector,
    onToggleTimer: () => {
      if (canControlQuestion) {
        dispatch({ type: state.timer.isRunning ? 'TIMER_PAUSE' : 'TIMER_START' });
      }
    },
    onResetTimer: () => {
      if (canControlQuestion) dispatch({ type: 'TIMER_RESET' });
    },
    onToggleAnswer: () => {
      if (!canControlQuestion) return;
      if (!state.isAnswerRevealed && state.soundEnabled) soundEngine.playAnswerReveal();
      dispatch({ type: 'TOGGLE_ANSWER' });
    },
    onAwardTeamIndex: (index) => {
      const team = state.teams[index];
      if (!canControlQuestion || !team) return;
      if (state.mode === 'brainring' && !state.buzzedTeamId) {
        if (state.soundEnabled) soundEngine.playBuzzer();
        dispatch({ type: 'BUZZ_TEAM', teamId: team.id });
        return;
      }
      if (state.soundEnabled) soundEngine.playScoreAward();
      dispatch({ type: 'AWARD_QUESTION', teamId: team.id });
      showToast('«' + team.name + '» командасына +10 балл берілді', 'gold');
    },
    onFinishNoPoints: () => {
      if (canControlQuestion) dispatch({ type: 'FINISH_QUESTION_NO_POINTS' });
    },
    onUndo: () => {
      if (!state.history.length) return;
      dispatch({ type: 'UNDO_LAST_ACTION' });
      showToast('Соңғы әрекет болдырылмады');
    },
    onToggleHostPanel: () => {
      if (isGameActive) setHostPanelOpen(!isHostPanelOpen);
    },
    onToggleFullscreen: () => void toggleFullscreen(),
    onToggleSound: () => dispatch({ type: 'TOGGLE_SOUND' }),
    onEscape: () => {
      if (confirmMode) setConfirmMode(null);
      else if (isHostPanelOpen) setHostPanelOpen(false);
      else if (isSettingsOpen) setSettingsOpen(false);
      else if (isRulesOpen) setRulesOpen(false);
      else if (isGameActive && state.activeQuestionId && state.mode === 'topics') {
        dispatch({ type: 'CLOSE_QUESTION_WITHOUT_CONSUMING' });
      }
    },
  });

  const renderMainStage = () => {
    if (state.screen === 'setup' && !isProjector) return <SetupScreen />;
    if (state.screen === 'finale') return <FinaleScreen />;
    if (!isGameActive) return <StartScreen />;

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
  };

  return (
    <MotionConfig reducedMotion={state.simplifiedEffects ? 'always' : 'user'}>
      <div className="relative flex min-h-screen flex-col text-[#F4F7FB]">
        <StageBackdrop simplifiedEffects={state.simplifiedEffects} />

        {renderMainStage()}

        <FlyingScoreOverlay event={state.lastFlyEvent} simplifiedEffects={state.simplifiedEffects} />

        {!isProjector && (
          <>
            <HostPanel
              open={isHostPanelOpen}
              onClose={() => setHostPanelOpen(false)}
              onRequestFinishGame={() => setConfirmMode('finish')}
            />
            <RulesModal open={isRulesOpen} onClose={() => setRulesOpen(false)} />
            <SettingsModal open={isSettingsOpen} onClose={() => setSettingsOpen(false)} />

            <ConfirmDialog
              open={confirmMode === 'menu'}
              title="Басты мәзірге оралу"
              description="Ойын барысы сақталады. Басты мәзірге ораласыз ба?"
              confirmLabel="Басты мәзірге өту"
              onCancel={() => setConfirmMode(null)}
              onConfirm={() => {
                setConfirmMode(null);
                dispatch({ type: 'NAVIGATE', screen: 'start' });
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
                dispatch({ type: 'NAVIGATE', screen: 'finale' });
              }}
            />
          </>
        )}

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
      <MultiplayerProvider localOnly>
        <ZerdeStage />
      </MultiplayerProvider>
    </GameProvider>
  );
}

export default App;
