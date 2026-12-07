export type CategoryId =
  | 'world-history'
  | 'geography'
  | 'kazakhstan-history'
  | 'law'
  | 'independent-kazakhstan';

export interface CategoryMeta {
  id: CategoryId;
  title: string;
  subtitle?: string;
  order: number;
}

export interface QuestionAnswerImage {
  src: string;
  alt: string;
  caption?: string;
  credit?: string;
}

export interface Question {
  id: string;
  category: CategoryId;
  hint: string;
  question: string;
  answer: string;
  explanation?: string;
  answerImage?: QuestionAnswerImage;
  points: 10;
}

export type GameMode = 'topics' | 'brainring';

export type ScreenView =
  | 'start'
  | 'setup'
  | 'lobby'
  | 'game'
  | 'finale'
  | 'join'
  | 'player';

export type TeamEmblemId =
  | 'sun'
  | 'eagle'
  | 'horse'
  | 'shield'
  | 'crown'
  | 'flame'
  | 'star'
  | 'compass'
  | 'book'
  | 'mountain'
  | 'crescent'
  | 'diamond';

export interface Team {
  id: string;
  name: string;
  color: string;
  emblem?: TeamEmblemId;
  score: number;
  sortOrder?: number;
}

export interface QuestionOutcome {
  questionId: string;
  awardedTeamId: string | null;
  pointsAwarded: 0 | 10;
  timestamp: number;
}

export type HistoryEntryType =
  | 'question_award'
  | 'question_no_points'
  | 'manual_adjust';

export interface HistoryUndoPayload {
  previousTeamScores: Record<string, number>;
  questionId?: string;
  previousOutcome?: QuestionOutcome;
  previousBrainRingIndex?: number;
}

export interface HistoryEntry {
  id: string;
  timestamp: number;
  type: HistoryEntryType;
  questionId?: string;
  teamId?: string;
  delta: number;
  note: string;
  undoPayload: HistoryUndoPayload;
}

export type TimerDuration = 30 | 45 | 60;

export interface TimerState {
  duration: TimerDuration;
  remaining: number;
  isRunning: boolean;
  expired: boolean;
}

export interface FlyScoreEvent {
  id: string;
  teamId: string;
  points: 10;
  timestamp: number;
}

export interface GameState {
  version: number;
  screen: ScreenView;
  mode: GameMode;
  roundNumber: number;
  teams: Team[];
  questions: Question[];
  usedQuestionIds: string[];
  questionOutcomes: Record<string, QuestionOutcome>;
  activeQuestionId: string | null;
  isAnswerRevealed: boolean;
  brainRingQueue: string[];
  brainRingIndex: number;
  buzzedTeamId: string | null;
  eliminatedTeamIdsForQuestion: string[];
  timer: TimerState;
  history: HistoryEntry[];
  soundEnabled: boolean;
  simplifiedEffects: boolean;
  lastFlyEvent: FlyScoreEvent | null;
  updatedAt: number;
}
