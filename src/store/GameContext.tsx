import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import type { GameState } from '../types/game';
import { STATIC_QUESTIONS } from '../data/staticQuestions';
import { soundEngine } from '../utils/sound';
import {
  ACTIVE_STATE_KEY,
  loadActiveGameState,
  loadSavedSession,
  saveActiveGameState,
} from '../utils/storage';
import {
  createInitialGameState,
  gameReducer,
  type GameAction,
} from './gameReducer';

const CHANNEL_NAME = 'zerde-quiz-sync';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'info' | 'gold' | 'danger';
}

interface GameContextValue {
  state: GameState;
  dispatch: React.Dispatch<GameAction>;
  isProjector: boolean;
  savedSession: GameState | null;
  refreshSavedSession: () => void;
  openProjectorWindow: () => void;
  toast: ToastMessage | null;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  isHostPanelOpen: boolean;
  setHostPanelOpen: (open: boolean) => void;
  isRulesOpen: boolean;
  setRulesOpen: (open: boolean) => void;
  isSettingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
}

const GameContext = createContext<GameContextValue | null>(null);

function detectProjectorMode(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('view') === 'projector';
}

function initState(isProjector: boolean): GameState {
  const active = loadActiveGameState();
  if (active) {
    return {
      ...active,
      questions: active.questions.length ? active.questions : STATIC_QUESTIONS,
      timer: {
        ...active.timer,
        // Pause timer automatically on fresh page reload unless mirrored live
        isRunning: isProjector ? active.timer.isRunning : false,
      },
    };
  }
  return createInitialGameState(STATIC_QUESTIONS);
}

export const GameProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const isProjector = useMemo(() => detectProjectorMode(), []);
  const [state, rawDispatch] = useReducer(
    gameReducer,
    isProjector,
    initState,
  );
  const [savedSession, setSavedSession] = useState<GameState | null>(() =>
    loadSavedSession(),
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [isHostPanelOpen, setHostPanelOpen] = useState(false);
  const [isRulesOpen, setRulesOpen] = useState(false);
  const [isSettingsOpen, setSettingsOpen] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const prevStateRef = useRef<GameState>(state);

  const showToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToast({ id, text, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 2800);
    },
    [],
  );

  const refreshSavedSession = useCallback(() => {
    setSavedSession(loadSavedSession());
  }, []);

  const dispatch = useCallback<React.Dispatch<GameAction>>(
    (action) => {
      if (isProjector && action.type !== 'SYNC_EXTERNAL_STATE') {
        return;
      }
      rawDispatch(action);
    },
    [isProjector],
  );

  // Sync SoundEngine enabled state & simplified-effects body class
  useEffect(() => {
    soundEngine.setEnabled(!isProjector && state.soundEnabled);
    if (state.simplifiedEffects) {
      document.body.classList.add('simplified-effects');
    } else {
      document.body.classList.remove('simplified-effects');
    }
  }, [isProjector, state.soundEnabled, state.simplifiedEffects]);

  // Sound cues for timer countdown, time-up, and finale
  useEffect(() => {
    const prev = prevStateRef.current;
    prevStateRef.current = state;

    if (isProjector || !state.soundEnabled) return;

    if (
      state.timer.isRunning &&
      state.timer.remaining !== prev.timer.remaining &&
      state.timer.remaining > 0 &&
      state.timer.remaining <= 5
    ) {
      soundEngine.playTimerTick(true);
    }

    if (!prev.timer.expired && state.timer.expired) {
      soundEngine.playTimeUp();
    }

    if (prev.screen !== 'finale' && state.screen === 'finale') {
      soundEngine.playVictory();
    }
  }, [state, isProjector]);

  // Timer interval (Host only)
  useEffect(() => {
    if (isProjector || !state.timer.isRunning || state.screen !== 'game') {
      return;
    }
    const id = window.setInterval(() => {
      rawDispatch({ type: 'TIMER_TICK' });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isProjector, state.timer.isRunning, state.screen]);

  // Clear ephemeral fly score event after animation duration
  useEffect(() => {
    if (!state.lastFlyEvent || isProjector) return;
    const id = window.setTimeout(() => {
      rawDispatch({ type: 'CLEAR_FLY_EVENT' });
    }, 1100);
    return () => window.clearTimeout(id);
  }, [state.lastFlyEvent, isProjector]);

  // Persist to localStorage & broadcast to projector window
  useEffect(() => {
    if (isProjector) return;
    saveActiveGameState(state);
    if (state.screen === 'game' || state.screen === 'finale') {
      setSavedSession(state);
    }
    try {
      channelRef.current?.postMessage({ type: 'STATE_SYNC', state });
    } catch {
      // BroadcastChannel may fail if closed
    }
  }, [state, isProjector]);

  // Setup BroadcastChannel & storage listener for Host <-> Projector sync
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = channel;

      channel.onmessage = (event: MessageEvent) => {
        const data = event.data as
          | { type: 'STATE_SYNC'; state: GameState }
          | { type: 'REQUEST_SYNC' }
          | undefined;
        if (!data) return;

        if (isProjector && data.type === 'STATE_SYNC') {
          rawDispatch({ type: 'SYNC_EXTERNAL_STATE', state: data.state });
        } else if (!isProjector && data.type === 'REQUEST_SYNC') {
          channel?.postMessage({
            type: 'STATE_SYNC',
            state: prevStateRef.current,
          });
        }
      };

      if (isProjector) {
        channel.postMessage({ type: 'REQUEST_SYNC' });
      }
    }

    const onStorage = (event: StorageEvent) => {
      if (!isProjector || event.key !== ACTIVE_STATE_KEY || !event.newValue) {
        return;
      }
      try {
        const parsed = JSON.parse(event.newValue) as GameState;
        if (parsed && parsed.teams && parsed.questions) {
          rawDispatch({ type: 'SYNC_EXTERNAL_STATE', state: parsed });
        }
      } catch {
        // Ignore parse error
      }
    };

    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      channel?.close();
      channelRef.current = null;
    };
  }, [isProjector]);

  const openProjectorWindow = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'projector');
    const win = window.open(
      url.toString(),
      'zerde_projector',
      'noopener,noreferrer',
    );
    if (!win) {
      showToast(
        'Қалқымалы терезені браузер бұғаттады. Проектор терезесіне рұқсат беріңіз.',
        'danger',
      );
    } else {
      showToast('Проектор терезесі ашылды', 'info');
    }
  }, [showToast]);

  const value = useMemo<GameContextValue>(
    () => ({
      state,
      dispatch,
      isProjector,
      savedSession,
      refreshSavedSession,
      openProjectorWindow,
      toast,
      showToast,
      isHostPanelOpen,
      setHostPanelOpen,
      isRulesOpen,
      setRulesOpen,
      isSettingsOpen,
      setSettingsOpen,
    }),
    [
      state,
      dispatch,
      isProjector,
      savedSession,
      refreshSavedSession,
      openProjectorWindow,
      toast,
      showToast,
      isHostPanelOpen,
      isRulesOpen,
      isSettingsOpen,
    ],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
};

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) {
    throw new Error('useGame must be used inside GameProvider');
  }
  return ctx;
}
