import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  FlyScoreEvent,
  QuestionVideoMedia,
  TeamEmblemId,
  TimerDuration,
} from '../types/game';
import type {
  AssignmentMode,
  BuzzSubmitResult,
  ConnectionStatus,
  CreateRoomPayload,
  JoinRoomPayload,
  MultiplayerBackendMode,
  MultiplayerTransport,
  RoomPreview,
  RoomSnapshot,
  SessionCredentials,
} from '../types/multiplayer';
import { soundEngine } from '../utils/sound';
import { getBackendMode } from './config';
import { supabaseTransport } from './supabaseTransport';
import { HttpApiError, wsTransport } from './wsTransport';

const SESSION_CRED_KEY = 'zerde_mp_session_v1';
const HOST_BACKUP_KEY = 'zerde_mp_host_backup_v1';
const HOST_SNAPSHOT_KEY = 'zerde_mp_host_snapshot_v1';

interface MultiplayerContextValue {
  backendMode: MultiplayerBackendMode;
  credentials: SessionCredentials | null;
  snapshot: RoomSnapshot | null;
  connectionStatus: ConnectionStatus;
  projectorRoomCode: string | null;
  initialJoinCode: string | null;
  clearInitialJoinCode: () => void;
  liveTimerRemaining: number;
  liveTimerExpired: boolean;
  serverOffsetMs: number;
  countdownDigit: number | null;
  mpFlyEvent: FlyScoreEvent | null;
  errorMessage: string | null;
  clearError: () => void;

  // Actions
  createRoom: (payload: CreateRoomPayload) => Promise<RoomSnapshot>;
  previewRoom: (code: string) => Promise<RoomPreview>;
  joinRoom: (payload: JoinRoomPayload) => Promise<RoomSnapshot>;
  selectTeam: (teamId: string) => Promise<void>;
  submitBuzz: (questionId: string) => Promise<BuzzSubmitResult>;
  leaveRoom: () => Promise<void>;
  resumeHostBackup: () => Promise<boolean>;
  openProjectorForRoom: (code: string) => void;

  // Host actions
  updateRoomSettings: (
    patch: Partial<{
      joinOpen: boolean;
      allowLateJoin: boolean;
      assignmentMode: AssignmentMode;
      teamTargetSize: number;
    }>,
  ) => Promise<void>;
  addTeam: (team: {
    name: string;
    color: string;
    emblem?: TeamEmblemId;
  }) => Promise<void>;
  updateTeam: (
    teamId: string,
    patch: Partial<{ name: string; color: string; emblem: TeamEmblemId }>,
  ) => Promise<void>;
  removeTeam: (teamId: string) => Promise<void>;
  assignParticipantTeam: (
    participantId: string,
    teamId: string | null,
  ) => Promise<void>;
  startGame: () => Promise<void>;
  openQuestion: (questionId: string) => Promise<void>;
  closeQuestion: () => Promise<void>;
  setBuzzerOpen: (open: boolean) => Promise<void>;
  controlTimer: (
    action: 'start' | 'pause' | 'reset' | 'set_duration',
    duration?: TimerDuration,
  ) => Promise<void>;
  controlVideo: (
    action: 'play' | 'pause' | 'seek' | 'show_question' | 'show_video',
    positionSec?: number,
  ) => Promise<void>;
  updateQuestionMedia: (
    questionId: string,
    patch: {
      video?: QuestionVideoMedia | null;
      question?: string;
      answer?: string;
      hint?: string;
    },
  ) => Promise<void>;
  uploadQuestionVideo: (file: File) => Promise<{ url: string }>;
  revealAnswer: () => Promise<void>;
  hideAnswer: () => Promise<void>;
  rejectBuzz: () => Promise<void>;
  awardQuestion: (teamId: string) => Promise<void>;
  finishQuestionNoPoints: () => Promise<void>;
  undoLastScore: () => Promise<void>;
  manualAdjustScore: (
    teamId: string,
    delta: number,
    reason?: string,
  ) => Promise<void>;
  startNextRound: (keepScores: boolean) => Promise<void>;
  finishGame: () => Promise<void>;
  closeRoom: () => Promise<void>;
}

const MultiplayerContext = createContext<MultiplayerContextValue | null>(null);

function readInitialUrlParams(): {
  joinCode: string | null;
  projectorRoomCode: string | null;
  isProjectorView: boolean;
} {
  if (typeof window === 'undefined') {
    return { joinCode: null, projectorRoomCode: null, isProjectorView: false };
  }
  const params = new URLSearchParams(window.location.search);
  const joinRaw = params.get('join')?.trim() || '';
  const roomRaw = params.get('room')?.trim() || '';
  const isProjectorView = params.get('view') === 'projector';

  return {
    joinCode: /^[0-9]{6}$/.test(joinRaw) ? joinRaw : null,
    projectorRoomCode: /^[0-9]{6}$/.test(roomRaw) ? roomRaw : null,
    isProjectorView,
  };
}

function loadSessionCredentials(): SessionCredentials | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_CRED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionCredentials;
    return parsed?.token && parsed?.code ? parsed : null;
  } catch {
    return null;
  }
}

function saveSessionCredentials(cred: SessionCredentials | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!cred) {
      window.sessionStorage.removeItem(SESSION_CRED_KEY);
      window.sessionStorage.removeItem(HOST_SNAPSHOT_KEY);
      return;
    }
    window.sessionStorage.setItem(SESSION_CRED_KEY, JSON.stringify(cred));
    if (cred.role === 'HOST') {
      window.localStorage.setItem(HOST_BACKUP_KEY, JSON.stringify(cred));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function loadHostSnapshot(credentials: SessionCredentials | null): RoomSnapshot | null {
  if (credentials?.role !== 'HOST') return null;
  try {
    const snapshot = JSON.parse(window.sessionStorage.getItem(HOST_SNAPSHOT_KEY) ?? 'null') as RoomSnapshot | null;
    return snapshot?.room.id === credentials.roomId &&
      snapshot.self?.participantId === credentials.participantId ? snapshot : null;
  } catch {
    return null;
  }
}

export function loadSavedHostBackup(): SessionCredentials | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(HOST_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionCredentials;
    return parsed?.token && parsed?.code && parsed.role === 'HOST'
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export const MultiplayerProvider: React.FC<{ children: React.ReactNode; localOnly?: boolean }> = ({
  children,
  localOnly = false,
}) => {
  const backendMode = useMemo(() => getBackendMode(), []);
  const transport: MultiplayerTransport = useMemo(
    () => (backendMode === 'supabase' ? supabaseTransport : wsTransport),
    [backendMode],
  );

  const urlInfo = useMemo(() => localOnly
    ? { joinCode: null, projectorRoomCode: null, isProjectorView: false }
    : readInitialUrlParams(), [localOnly]);

  const [credentials, setCredentials] = useState<SessionCredentials | null>(
    () => (localOnly || urlInfo.isProjectorView ? null : loadSessionCredentials()),
  );
  const [projectorRoomCode] = useState<string | null>(() =>
    urlInfo.isProjectorView ? urlInfo.projectorRoomCode : null,
  );
  const [initialJoinCode, setInitialJoinCode] = useState<string | null>(
    () => urlInfo.joinCode,
  );
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(() => loadHostSnapshot(credentials));
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [mpFlyEvent, setMpFlyEvent] = useState<FlyScoreEvent | null>(null);

  const prevSnapRef = useRef<RoomSnapshot | null>(null);
  const lastUrgentSecRef = useRef<number>(-1);

  const clearError = useCallback(() => setErrorMessage(null), []);
  const clearInitialJoinCode = useCallback(() => setInitialJoinCode(null), []);

  const applySnapshot = useCallback((next: RoomSnapshot) => {
    const prev = prevSnapRef.current;
    if (prev?.room.id === next.room.id && prev.serverTime > next.serverTime) return;
    prevSnapRef.current = next;
    setServerOffsetMs(next.serverTime - Date.now());
    setSnapshot(next);
    if (next.self?.role === 'HOST') {
      try {
        window.sessionStorage.setItem(HOST_SNAPSHOT_KEY, JSON.stringify(next));
      } catch {
        // A live snapshot remains available even if the browser blocks storage.
      }
    }

    // Trigger host/projector audio cues and fly score animation cleanly
    const isHost = next.self?.role === 'HOST';
    if (
      prev &&
      !prev.session.buzzedTeamId &&
      next.session.buzzedTeamId &&
      isHost
    ) {
      soundEngine.playBuzzer();
    }

    if (prev && next.scoreEvents.length > prev.scoreEvents.length) {
      const latest = next.scoreEvents[next.scoreEvents.length - 1];
      if (latest.eventType === 'question_award' && latest.teamId) {
        if (isHost) soundEngine.playScoreAward();
        setMpFlyEvent({
          id: latest.id,
          teamId: latest.teamId,
          points: 10,
          timestamp: latest.createdAt,
        });
      }
    }

    if (prev && prev.room.status !== 'finished' && next.room.status === 'finished') {
      if (isHost) soundEngine.playVictory();
    }
  }, []);

  // Clear ephemeral fly score event
  useEffect(() => {
    if (!mpFlyEvent) return;
    const id = window.setTimeout(() => setMpFlyEvent(null), 1100);
    return () => window.clearTimeout(id);
  }, [mpFlyEvent]);

  // Smooth local clock for synchronized timer & 3-2-1 countdown
  useEffect(() => {
    const needsTick =
      snapshot?.room.status === 'countdown' ||
      snapshot?.session.timerIsRunning;
    if (!needsTick) return;

    const id = window.setInterval(() => {
      setNowTick(Date.now());
    }, 200);
    return () => window.clearInterval(id);
  }, [snapshot?.room.status, snapshot?.session.timerIsRunning]);

  // Subscribe to WebSocket / Supabase Realtime whenever credentials or projectorRoomCode are active
  useEffect(() => {
    if (!credentials && !projectorRoomCode) {
      setConnectionStatus('idle');
      return;
    }

    let cancelled = false;
    const subParams = credentials
      ? ({ kind: 'auth', credentials } as const)
      : ({ kind: 'projector', code: projectorRoomCode! } as const);

    // Initial HTTP reconnect/fetch to hydrate quickly even before WS finishes handshake
    const hydrate = async () => {
      try {
        const snap = credentials
          ? await transport.reconnect(credentials)
          : await transport.fetchProjectorSnapshot(projectorRoomCode!);
        if (!cancelled) applySnapshot(snap);
      } catch (err) {
        if (!cancelled && credentials) {
          const isAuthOrGone =
            err instanceof HttpApiError &&
            (err.status === 401 || err.status === 403 || err.status === 404);

          if (isAuthOrGone) {
            setErrorMessage(err.message);
            saveSessionCredentials(null);
            if (credentials.role === 'HOST') {
              window.localStorage.removeItem(HOST_BACKUP_KEY);
            }
            setCredentials(null);
            setSnapshot(null);
          } else {
            // Transient network / server restart error: preserve credentials and let WS auto-reconnect
            setConnectionStatus('reconnecting');
          }
        }
      }
    };
    void hydrate();

    const unsubscribe = transport.subscribe(subParams, {
      onSnapshot: (snap) => {
        if (!cancelled) applySnapshot(snap);
      },
      onStatusChange: (status) => {
        if (!cancelled) setConnectionStatus(status);
      },
      onError: (msg) => {
        if (!cancelled) {
          setErrorMessage(msg);
          if (msg.includes('жабыл')) {
            saveSessionCredentials(null);
            window.localStorage.removeItem(HOST_BACKUP_KEY);
            setCredentials(null);
            setSnapshot(null);
          }
        }
      },
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [credentials, projectorRoomCode, transport, applySnapshot]);

  // Compute live synchronized timer & countdown
  const serverNow = nowTick + serverOffsetMs;

  const liveTimerRemaining = useMemo(() => {
    if (!snapshot) return 45;
    const { session } = snapshot;
    if (!session.timerIsRunning || session.timerStartedAt === null) {
      return session.timerRemaining;
    }
    if (typeof session.timerDeadlineAt === 'number') {
      return Math.max(0, Math.min(session.timerRemaining, Math.ceil((session.timerDeadlineAt - serverNow) / 1000)));
    }
    const elapsedSec = Math.max(0, Math.floor((serverNow - session.timerStartedAt) / 1000));
    return Math.max(0, session.timerRemaining - elapsedSec);
  }, [snapshot, serverNow]);

  const liveTimerExpired = useMemo(() => {
    if (!snapshot) return false;
    return snapshot.session.timerExpired || (snapshot.session.timerIsRunning && liveTimerRemaining === 0);
  }, [snapshot, liveTimerRemaining]);

  const countdownDigit = useMemo(() => {
    if (!snapshot || snapshot.room.status !== 'countdown') return null;
    const endsAt = snapshot.session.countdownEndsAt;
    if (!endsAt) return 1;
    const diffMs = Math.max(0, endsAt - serverNow);
    return Math.min(3, Math.max(1, Math.ceil(diffMs / 1000)));
  }, [snapshot, serverNow]);

  // Play timer urgent ticks & expiry cue on Host
  useEffect(() => {
    if (!snapshot || snapshot.self?.role !== 'HOST') return;
    if (
      snapshot.session.timerIsRunning &&
      liveTimerRemaining > 0 &&
      liveTimerRemaining <= 5 &&
      lastUrgentSecRef.current !== liveTimerRemaining
    ) {
      lastUrgentSecRef.current = liveTimerRemaining;
      soundEngine.playTimerTick(true);
    } else if (!snapshot.session.timerIsRunning) {
      lastUrgentSecRef.current = -1;
    }
  }, [snapshot, liveTimerRemaining]);

  const createRoom = useCallback(
    async (payload: CreateRoomPayload) => {
      setErrorMessage(null);
      const res = await transport.createRoom(payload);
      saveSessionCredentials(res.credentials);
      setCredentials(res.credentials);
      applySnapshot(res.snapshot);
      return res.snapshot;
    },
    [transport, applySnapshot],
  );

  const previewRoom = useCallback(
    async (code: string) => {
      setErrorMessage(null);
      return transport.previewRoom(code);
    },
    [transport],
  );

  const joinRoom = useCallback(
    async (payload: JoinRoomPayload) => {
      setErrorMessage(null);
      const res = await transport.joinRoom(payload);
      saveSessionCredentials(res.credentials);
      setCredentials(res.credentials);
      applySnapshot(res.snapshot);
      return res.snapshot;
    },
    [transport, applySnapshot],
  );

  const selectTeam = useCallback(
    async (teamId: string) => {
      if (!credentials) return;
      const snap = await transport.selectTeam(credentials, teamId);
      applySnapshot(snap);
    },
    [credentials, transport, applySnapshot],
  );

  const submitBuzz = useCallback(
    async (questionId: string) => {
      if (!credentials) {
        throw new Error('Белсенді ойын сессиясы жоқ.');
      }
      return transport.submitBuzz(credentials, questionId);
    },
    [credentials, transport],
  );

  const leaveRoom = useCallback(async () => {
    const current = credentials;
    saveSessionCredentials(null);
    if (current?.role === 'HOST') {
      window.localStorage.removeItem(HOST_BACKUP_KEY);
    }
    setCredentials(null);
    setSnapshot(null);
    prevSnapRef.current = null;
    if (current) {
      await transport.leaveRoom(current);
    }
  }, [credentials, transport]);

  const resumeHostBackup = useCallback(async () => {
    const backup = loadSavedHostBackup();
    if (!backup) return false;
    try {
      const snap = await transport.reconnect(backup);
      saveSessionCredentials(backup);
      setCredentials(backup);
      applySnapshot(snap);
      return true;
    } catch {
      window.localStorage.removeItem(HOST_BACKUP_KEY);
      return false;
    }
  }, [transport, applySnapshot]);

  const openProjectorForRoom = useCallback((code: string) => {
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('view', 'projector');
    url.searchParams.set('room', code);
    window.open(url.toString(), 'zerde_projector', 'noopener,noreferrer');
  }, []);

  const withHost = useCallback(
    async (fn: (cred: SessionCredentials) => Promise<RoomSnapshot>) => {
      if (!credentials || credentials.role !== 'HOST') {
        throw new Error('Тек жүргізушіге ғана рұқсат етілген.');
      }
      const snap = await fn(credentials);
      applySnapshot(snap);
    },
    [credentials, applySnapshot],
  );

  const updateRoomSettings = useCallback(
    (
      patch: Partial<{
        joinOpen: boolean;
        allowLateJoin: boolean;
        assignmentMode: AssignmentMode;
        teamTargetSize: number;
      }>,
    ) => withHost((c) => transport.updateRoomSettings(c, patch)),
    [withHost, transport],
  );

  const addTeam = useCallback(
    (team: { name: string; color: string; emblem?: TeamEmblemId }) =>
      withHost((c) => transport.addTeam(c, team)),
    [withHost, transport],
  );

  const updateTeam = useCallback(
    (
      teamId: string,
      patch: Partial<{ name: string; color: string; emblem: TeamEmblemId }>,
    ) => withHost((c) => transport.updateTeam(c, teamId, patch)),
    [withHost, transport],
  );

  const removeTeam = useCallback(
    (teamId: string) => withHost((c) => transport.removeTeam(c, teamId)),
    [withHost, transport],
  );

  const assignParticipantTeam = useCallback(
    (participantId: string, teamId: string | null) =>
      withHost((c) => transport.assignParticipantTeam(c, participantId, teamId)),
    [withHost, transport],
  );

  const startGame = useCallback(
    () => withHost((c) => transport.startGame(c)),
    [withHost, transport],
  );

  const openQuestion = useCallback(
    (questionId: string) =>
      withHost((c) => transport.openQuestion(c, questionId)),
    [withHost, transport],
  );

  const closeQuestion = useCallback(
    () => withHost((c) => transport.closeQuestion(c)),
    [withHost, transport],
  );

  const setBuzzerOpen = useCallback(
    (open: boolean) => withHost((c) => transport.setBuzzerOpen(c, open)),
    [withHost, transport],
  );

  const controlTimer = useCallback(
    (
      action: 'start' | 'pause' | 'reset' | 'set_duration',
      duration?: TimerDuration,
    ) => withHost((c) => transport.controlTimer(c, action, duration)),
    [withHost, transport],
  );

  const controlVideo = useCallback(
    (
      action: 'play' | 'pause' | 'seek' | 'show_question' | 'show_video',
      positionSec?: number,
    ) => withHost((c) => transport.controlVideo(c, action, positionSec)),
    [withHost, transport],
  );

  const updateQuestionMedia = useCallback(
    (
      questionId: string,
      patch: {
        video?: QuestionVideoMedia | null;
        question?: string;
        answer?: string;
        hint?: string;
      },
    ) =>
      withHost((c) => transport.updateQuestionMedia(c, questionId, patch)),
    [withHost, transport],
  );

  const uploadQuestionVideo = useCallback(
    async (file: File) => {
      if (!credentials || credentials.role !== 'HOST') {
        throw new Error('Тек жүргізушіге ғана рұқсат етілген.');
      }
      return transport.uploadQuestionVideo(credentials, file);
    },
    [credentials, transport],
  );

  const revealAnswer = useCallback(async () => {
    soundEngine.playAnswerReveal();
    await withHost((c) => transport.revealAnswer(c));
  }, [withHost, transport]);

  const hideAnswer = useCallback(
    () => withHost((c) => transport.hideAnswer(c)),
    [withHost, transport],
  );

  const rejectBuzz = useCallback(
    () => withHost((c) => transport.rejectBuzz(c)),
    [withHost, transport],
  );

  const awardQuestion = useCallback(
    async (teamId: string) => {
      const questionId = snapshot?.session.activeQuestionId;
      if (questionId) await withHost((c) => transport.awardQuestion(c, teamId, questionId));
    },
    [withHost, transport, snapshot?.session.activeQuestionId],
  );

  const finishQuestionNoPoints = useCallback(
    async () => {
      const questionId = snapshot?.session.activeQuestionId;
      if (questionId) await withHost((c) => transport.finishQuestionNoPoints(c, questionId));
    },
    [withHost, transport, snapshot?.session.activeQuestionId],
  );

  const undoLastScore = useCallback(
    () => withHost((c) => transport.undoLastScore(c)),
    [withHost, transport],
  );

  const manualAdjustScore = useCallback(
    (teamId: string, delta: number, reason?: string) =>
      withHost((c) => transport.manualAdjustScore(c, teamId, delta, reason)),
    [withHost, transport],
  );

  const startNextRound = useCallback(
    (keepScores: boolean) =>
      withHost((c) => transport.startNextRound(c, keepScores)),
    [withHost, transport],
  );

  const finishGame = useCallback(
    () => withHost((c) => transport.finishGame(c)),
    [withHost, transport],
  );

  const closeRoom = useCallback(async () => {
    if (!credentials || credentials.role !== 'HOST') return;
    await transport.closeRoom(credentials).catch(() => {});
    saveSessionCredentials(null);
    window.localStorage.removeItem(HOST_BACKUP_KEY);
    setCredentials(null);
    setSnapshot(null);
    prevSnapRef.current = null;
  }, [credentials, transport]);

  const value = useMemo<MultiplayerContextValue>(
    () => ({
      backendMode,
      credentials,
      snapshot,
      connectionStatus,
      projectorRoomCode,
      initialJoinCode,
      clearInitialJoinCode,
      liveTimerRemaining,
      liveTimerExpired,
      serverOffsetMs,
      countdownDigit,
      mpFlyEvent,
      errorMessage,
      clearError,
      createRoom,
      previewRoom,
      joinRoom,
      selectTeam,
      submitBuzz,
      leaveRoom,
      resumeHostBackup,
      openProjectorForRoom,
      updateRoomSettings,
      addTeam,
      updateTeam,
      removeTeam,
      assignParticipantTeam,
      startGame,
      openQuestion,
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
      undoLastScore,
      manualAdjustScore,
      startNextRound,
      finishGame,
      closeRoom,
    }),
    [
      backendMode,
      credentials,
      snapshot,
      connectionStatus,
      projectorRoomCode,
      initialJoinCode,
      clearInitialJoinCode,
      liveTimerRemaining,
      liveTimerExpired,
      serverOffsetMs,
      countdownDigit,
      mpFlyEvent,
      errorMessage,
      clearError,
      createRoom,
      previewRoom,
      joinRoom,
      selectTeam,
      submitBuzz,
      leaveRoom,
      resumeHostBackup,
      openProjectorForRoom,
      updateRoomSettings,
      addTeam,
      updateTeam,
      removeTeam,
      assignParticipantTeam,
      startGame,
      openQuestion,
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
      undoLastScore,
      manualAdjustScore,
      startNextRound,
      finishGame,
      closeRoom,
    ],
  );

  return (
    <MultiplayerContext.Provider value={value}>
      {children}
    </MultiplayerContext.Provider>
  );
};

export function useMultiplayer(): MultiplayerContextValue {
  const ctx = useContext(MultiplayerContext);
  if (!ctx) {
    throw new Error('useMultiplayer must be used inside MultiplayerProvider');
  }
  return ctx;
}
