import type {
  CategoryId,
  GameMode,
  Question,
  QuestionAnswerImage,
  QuestionType,
  QuestionVideoMedia,
  Team,
  TeamEmblemId,
  TimerDuration,
  HistoryUndoPayload,
  VideoPlaybackState,
} from './game';

export type UserRole = 'HOST' | 'PLAYER' | 'SPECTATOR';

export type RoomStatus = 'lobby' | 'countdown' | 'active' | 'finished' | 'closed';

export type AssignmentMode = 'free' | 'host';

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type MultiplayerBackendMode = 'supabase' | 'ws';

export interface RoomMeta {
  id: string;
  code: string;
  status: RoomStatus;
  mode: GameMode;
  joinOpen: boolean;
  allowLateJoin: boolean;
  assignmentMode: AssignmentMode;
  teamTargetSize: number;
  timerDuration: TimerDuration;
  roundNumber: number;
  createdAt: number;
}

export interface Participant {
  id: string;
  roomId: string;
  name: string;
  role: UserRole;
  teamId: string | null;
  isOnline: boolean;
  joinedAt: number;
  lastSeenAt: number;
}

export interface PublicQuestion {
  id: string;
  category: CategoryId;
  hint: string;
  question: string;
  type: QuestionType;
  video?: QuestionVideoMedia | null;
  points: 10;
  isUsed: boolean;
  isAnswerRevealed: boolean;
  revealedAnswer: string | null;
  revealedExplanation?: string | null;
  revealedImage?: QuestionAnswerImage | null;
  awardedTeamId: string | null;
  // Strictly undefined for PLAYER and SPECTATOR; present ONLY in HOST snapshots
  answer?: string;
  explanation?: string;
  answerImage?: QuestionAnswerImage;
  fallback?: Question['fallback'];
}

export interface AnswerBuzz {
  id: string;
  roomId: string;
  questionId: string;
  teamId: string;
  teamName: string;
  participantId: string;
  participantName: string;
  isWinner: boolean;
  outcome: 'pending' | 'accepted' | 'rejected';
  createdAt: number;
}

export interface ScoreEvent {
  id: string;
  roomId: string;
  questionId: string | null;
  teamId: string | null;
  delta: number;
  eventType:
    | 'question_award'
    | 'question_no_points'
    | 'manual_adjust'
    | 'undo';
  note: string;
  createdAt: number;
  undoPayload?: HistoryUndoPayload;
}

export interface RoomSessionState {
  mode: GameMode;
  roundNumber: number;
  activeQuestionId: string | null;
  brainRingIndex: number;
  brainRingTotal: number;
  countdownEndsAt: number | null;
  timerDuration: TimerDuration;
  timerRemaining: number;
  timerIsRunning: boolean;
  timerStartedAt: number | null;
  timerDeadlineAt?: number | null;
  timerExpired: boolean;
  buzzerOpen: boolean;
  buzzedTeamId: string | null;
  buzzedParticipantId: string | null;
  buzzedParticipantName: string | null;
  eliminatedTeamIds: string[];
  video: VideoPlaybackState;
}

export interface RoomSnapshot {
  room: RoomMeta;
  session: RoomSessionState;
  teams: Team[];
  participants: Participant[];
  questions: PublicQuestion[];
  buzzes: AnswerBuzz[];
  scoreEvents: ScoreEvent[];
  serverTime: number;
  self?: {
    participantId: string;
    name: string;
    role: UserRole;
    teamId: string | null;
  };
  hostBrainRingQueue?: string[];
}

export interface RoomPreview {
  id: string;
  code: string;
  status: RoomStatus;
  mode: GameMode;
  joinOpen: boolean;
  allowLateJoin: boolean;
  assignmentMode: AssignmentMode;
  teamTargetSize: number;
  teams: Array<{
    id: string;
    name: string;
    color: string;
    emblem?: TeamEmblemId;
    memberCount: number;
  }>;
  participantCount: number;
}

export interface CreateRoomPayload {
  organizerKey?: string;
  hostName?: string;
  mode: GameMode;
  timerDuration: TimerDuration;
  assignmentMode?: AssignmentMode;
  allowLateJoin?: boolean;
  teamTargetSize?: number;
  teams: Array<{
    name: string;
    color: string;
    emblem?: TeamEmblemId;
  }>;
}

export interface JoinRoomPayload {
  code: string;
  name: string;
  role: 'PLAYER' | 'SPECTATOR';
  teamId?: string | null;
}

export interface SessionCredentials {
  code: string;
  roomId: string;
  participantId: string;
  role: UserRole;
  token: string;
  name: string;
}

export interface BuzzSubmitResult {
  accepted: boolean;
  winnerTeamId: string | null;
  winnerTeamName: string | null;
  winnerParticipantName: string | null;
  reason?: string;
}

export interface MultiplayerTransport {
  mode: MultiplayerBackendMode;
  createRoom: (
    payload: CreateRoomPayload,
  ) => Promise<{ credentials: SessionCredentials; snapshot: RoomSnapshot }>;
  previewRoom: (code: string) => Promise<RoomPreview>;
  joinRoom: (
    payload: JoinRoomPayload,
  ) => Promise<{ credentials: SessionCredentials; snapshot: RoomSnapshot }>;
  reconnect: (credentials: SessionCredentials) => Promise<RoomSnapshot>;
  fetchProjectorSnapshot: (code: string) => Promise<RoomSnapshot>;
  selectTeam: (
    credentials: SessionCredentials,
    teamId: string,
  ) => Promise<RoomSnapshot>;
  submitBuzz: (
    credentials: SessionCredentials,
    questionId: string,
  ) => Promise<BuzzSubmitResult>;
  leaveRoom: (credentials: SessionCredentials) => Promise<void>;

  // Host-only operations
  updateRoomSettings: (
    credentials: SessionCredentials,
    patch: Partial<{
      joinOpen: boolean;
      allowLateJoin: boolean;
      assignmentMode: AssignmentMode;
      teamTargetSize: number;
    }>,
  ) => Promise<RoomSnapshot>;
  addTeam: (
    credentials: SessionCredentials,
    team: { name: string; color: string; emblem?: TeamEmblemId },
  ) => Promise<RoomSnapshot>;
  updateTeam: (
    credentials: SessionCredentials,
    teamId: string,
    patch: Partial<{ name: string; color: string; emblem: TeamEmblemId }>,
  ) => Promise<RoomSnapshot>;
  removeTeam: (
    credentials: SessionCredentials,
    teamId: string,
  ) => Promise<RoomSnapshot>;
  assignParticipantTeam: (
    credentials: SessionCredentials,
    participantId: string,
    teamId: string | null,
  ) => Promise<RoomSnapshot>;
  startGame: (credentials: SessionCredentials) => Promise<RoomSnapshot>;
  openQuestion: (
    credentials: SessionCredentials,
    questionId: string,
  ) => Promise<RoomSnapshot>;
  closeQuestion: (credentials: SessionCredentials) => Promise<RoomSnapshot>;
  setBuzzerOpen: (
    credentials: SessionCredentials,
    open: boolean,
  ) => Promise<RoomSnapshot>;
  controlTimer: (
    credentials: SessionCredentials,
    action: 'start' | 'pause' | 'reset' | 'set_duration',
    duration?: TimerDuration,
  ) => Promise<RoomSnapshot>;
  controlVideo: (
    credentials: SessionCredentials,
    action: 'play' | 'pause' | 'seek' | 'show_question' | 'show_video',
    positionSec?: number,
  ) => Promise<RoomSnapshot>;
  updateQuestionMedia: (
    credentials: SessionCredentials,
    questionId: string,
    patch: {
      video?: QuestionVideoMedia | null;
      question?: string;
      answer?: string;
      hint?: string;
    },
  ) => Promise<RoomSnapshot>;
  uploadQuestionVideo: (
    credentials: SessionCredentials,
    file: File,
  ) => Promise<{ url: string }>;
  revealAnswer: (credentials: SessionCredentials) => Promise<RoomSnapshot>;
  hideAnswer: (credentials: SessionCredentials) => Promise<RoomSnapshot>;
  rejectBuzz: (credentials: SessionCredentials) => Promise<RoomSnapshot>;
  awardQuestion: (
    credentials: SessionCredentials,
    teamId: string,
    questionId: string,
  ) => Promise<RoomSnapshot>;
  finishQuestionNoPoints: (
    credentials: SessionCredentials,
    questionId: string,
  ) => Promise<RoomSnapshot>;
  undoLastScore: (credentials: SessionCredentials) => Promise<RoomSnapshot>;
  manualAdjustScore: (
    credentials: SessionCredentials,
    teamId: string,
    delta: number,
    reason?: string,
  ) => Promise<RoomSnapshot>;
  startNextRound: (
    credentials: SessionCredentials,
    keepScores: boolean,
  ) => Promise<RoomSnapshot>;
  finishGame: (credentials: SessionCredentials) => Promise<RoomSnapshot>;
  closeRoom: (credentials: SessionCredentials) => Promise<RoomSnapshot>;

  subscribe: (
    params:
      | { kind: 'auth'; credentials: SessionCredentials }
      | { kind: 'projector'; code: string },
    callbacks: {
      onSnapshot: (snapshot: RoomSnapshot) => void;
      onStatusChange: (status: ConnectionStatus) => void;
      onError?: (message: string) => void;
    },
  ) => () => void;
}
