import {
  CURRENT_STATE_VERSION,
  DEFAULT_TEAM_COUNT,
  DEFAULT_TEAM_PRESETS,
  MAX_TEAMS,
  MIN_TEAMS,
} from '../data/questions';
import type {
  GameMode,
  GameState,
  HistoryEntry,
  Question,
  QuestionVideoMedia,
  ScreenView,
  Team,
  TeamEmblemId,
  TimerDuration,
} from '../types/game';
import { shuffleArray } from '../utils/shuffle';
import {
  createIdleVideoPlayback,
  createInitialVideoPlaybackForQuestion,
} from '../utils/video';

export type GameAction =
  | { type: 'NAVIGATE'; screen: ScreenView }
  | {
      type: 'START_NEW_GAME';
      payload: {
        mode: GameMode;
        teams: Array<{ name: string; color: string; emblem?: TeamEmblemId }>;
        timerDuration: TimerDuration;
        soundEnabled: boolean;
        simplifiedEffects: boolean;
        questions?: Question[];
      };
    }
  | { type: 'RESUME_SAVED_GAME'; state: GameState }
  | { type: 'OPEN_QUESTION'; questionId: string }
  | { type: 'CLOSE_QUESTION_WITHOUT_CONSUMING' }
  | { type: 'REVEAL_ANSWER' }
  | { type: 'HIDE_ANSWER' }
  | { type: 'TOGGLE_ANSWER' }
  | { type: 'TIMER_START' }
  | { type: 'TIMER_PAUSE' }
  | { type: 'TIMER_RESET' }
  | { type: 'TIMER_TICK' }
  | { type: 'SET_TIMER_DURATION'; duration: TimerDuration }
  | { type: 'BUZZ_TEAM'; teamId: string }
  | { type: 'CLEAR_BUZZ' }
  | { type: 'REJECT_BUZZED_TEAM' }
  | { type: 'AWARD_QUESTION'; teamId: string }
  | { type: 'FINISH_QUESTION_NO_POINTS' }
  | { type: 'UNDO_LAST_ACTION' }
  | { type: 'MANUAL_ADJUST_SCORE'; teamId: string; delta: number; reason?: string }
  | { type: 'UPDATE_TEAMS'; teams: Team[] }
  | {
      type: 'UPDATE_QUESTION';
      questionId: string;
      patch: { hint: string; question: string; answer: string };
    }
  | { type: 'IMPORT_QUESTIONS'; questions: Question[] }
  | { type: 'RESET_DEFAULT_QUESTIONS'; questions: Question[] }
  | { type: 'START_NEXT_ROUND'; keepScores: boolean }
  | { type: 'RESTORE_BACKUP_STATE'; state: GameState }
  | {
      type: 'VIDEO_CONTROL';
      action: 'play' | 'pause' | 'seek' | 'show_question' | 'show_video';
      positionSec?: number;
    }
  | {
      type: 'UPDATE_QUESTION_MEDIA';
      questionId: string;
      patch: {
        video?: QuestionVideoMedia | null;
        question?: string;
        answer?: string;
        hint?: string;
      };
    }
  | { type: 'TOGGLE_SOUND'; enabled?: boolean }
  | { type: 'TOGGLE_SIMPLIFIED_EFFECTS'; enabled?: boolean }
  | { type: 'CLEAR_FLY_EVENT' }
  | { type: 'SYNC_EXTERNAL_STATE'; state: GameState };

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

export function createInitialTeams(count = DEFAULT_TEAM_COUNT): Team[] {
  const safeCount = Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, count));
  return DEFAULT_TEAM_PRESETS.slice(0, safeCount).map((preset, idx) => ({
    id: `team_${idx + 1}`,
    name: preset.name,
    color: preset.color,
    emblem: preset.emblem,
    score: 0,
    sortOrder: idx + 1,
  }));
}

export function buildBrainRingQueue(
  questions: Question[],
  usedQuestionIds: string[],
): string[] {
  const used = new Set(usedQuestionIds);
  const availableIds = questions
    .filter((q) => !used.has(q.id))
    .map((q) => q.id);
  return shuffleArray(availableIds);
}

export function createInitialGameState(questions: Question[] = []): GameState {
  return {
    version: CURRENT_STATE_VERSION,
    screen: 'start',
    mode: 'topics',
    roundNumber: 1,
    teams: createInitialTeams(2),
    questions,
    usedQuestionIds: [],
    questionOutcomes: {},
    activeQuestionId: null,
    isAnswerRevealed: false,
    brainRingQueue: [],
    brainRingIndex: 0,
    buzzedTeamId: null,
    eliminatedTeamIdsForQuestion: [],
    timer: {
      duration: 45,
      remaining: 45,
      isRunning: false,
      expired: false,
    },
    videoPlayback: createIdleVideoPlayback(),
    history: [],
    soundEnabled: true,
    simplifiedEffects: false,
    lastFlyEvent: null,
    updatedAt: Date.now(),
  };
}

function snapshotTeamScores(teams: Team[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const t of teams) {
    map[t.id] = t.score;
  }
  return map;
}

function advanceBrainRingAfterQuestion(
  state: GameState,
  nextUsedIds: string[],
): {
  nextIndex: number;
  nextQuestionId: string | null;
} {
  const usedSet = new Set(nextUsedIds);
  const { brainRingQueue, brainRingIndex } = state;

  for (let i = brainRingIndex + 1; i < brainRingQueue.length; i += 1) {
    const candidate = brainRingQueue[i];
    if (!usedSet.has(candidate)) {
      return { nextIndex: i, nextQuestionId: candidate };
    }
  }
  return { nextIndex: brainRingQueue.length, nextQuestionId: null };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  const now = Date.now();

  switch (action.type) {
    case 'SYNC_EXTERNAL_STATE': {
      return action.state;
    }

    case 'NAVIGATE': {
      const pauseTimer =
        action.screen !== 'game'
          ? { ...state.timer, isRunning: false }
          : state.timer;
      return {
        ...state,
        screen: action.screen,
        timer: pauseTimer,
        updatedAt: now,
      };
    }

    case 'START_NEW_GAME': {
      const { mode, teams, timerDuration, soundEnabled, simplifiedEffects } =
        action.payload;
      const questions = action.payload.questions ?? state.questions;
      const safeTeams: Team[] = teams.slice(0, MAX_TEAMS).map((t, idx) => ({
        id: `team_${idx + 1}_${now.toString(36).slice(-3)}`,
        name: t.name.trim() || `${idx + 1}-команда`,
        color: t.color,
        emblem: t.emblem ?? DEFAULT_TEAM_PRESETS[idx]?.emblem ?? 'sun',
        score: 0,
        sortOrder: idx + 1,
      }));
      const queue =
        mode === 'brainring' ? buildBrainRingQueue(questions, []) : [];
      const firstQuestionId = mode === 'brainring' ? (queue[0] ?? null) : null;
      const firstQuestion = firstQuestionId
        ? questions.find((q) => q.id === firstQuestionId) ?? null
        : null;

      return {
        ...state,
        screen: 'game',
        mode,
        roundNumber: 1,
        teams: safeTeams,
        questions,
        usedQuestionIds: [],
        questionOutcomes: {},
        activeQuestionId: firstQuestionId,
        isAnswerRevealed: false,
        brainRingQueue: queue,
        brainRingIndex: 0,
        buzzedTeamId: null,
        eliminatedTeamIdsForQuestion: [],
        timer: {
          duration: timerDuration,
          remaining: timerDuration,
          isRunning: false,
          expired: false,
        },
        videoPlayback: createInitialVideoPlaybackForQuestion(firstQuestion),
        history: [],
        soundEnabled,
        simplifiedEffects,
        lastFlyEvent: null,
        updatedAt: now,
      };
    }

    case 'RESUME_SAVED_GAME': {
      return {
        ...action.state,
        timer: {
          ...action.state.timer,
          isRunning: false,
        },
        videoPlayback: action.state.videoPlayback
          ? {
              ...action.state.videoPlayback,
              isPlaying: false,
              startedAt: null,
            }
          : createIdleVideoPlayback(),
        updatedAt: now,
      };
    }

    case 'OPEN_QUESTION': {
      if (state.usedQuestionIds.includes(action.questionId)) {
        return state;
      }
      const targetQuestion = state.questions.find(
        (q) => q.id === action.questionId,
      );
      if (!targetQuestion) return state;

      return {
        ...state,
        activeQuestionId: action.questionId,
        isAnswerRevealed: false,
        buzzedTeamId: null,
        eliminatedTeamIdsForQuestion: [],
        timer: {
          duration: state.timer.duration,
          remaining: state.timer.duration,
          isRunning: targetQuestion.type !== 'video',
          expired: false,
        },
        videoPlayback: createInitialVideoPlaybackForQuestion(targetQuestion),
        updatedAt: now,
      };
    }

    case 'CLOSE_QUESTION_WITHOUT_CONSUMING': {
      if (state.mode !== 'topics') return state;
      return {
        ...state,
        activeQuestionId: null,
        isAnswerRevealed: false,
        buzzedTeamId: null,
        eliminatedTeamIdsForQuestion: [],
        timer: {
          duration: state.timer.duration,
          remaining: state.timer.duration,
          isRunning: false,
          expired: false,
        },
        videoPlayback: createIdleVideoPlayback(),
        updatedAt: now,
      };
    }

    case 'REVEAL_ANSWER': {
      if (!state.activeQuestionId) return state;
      return {
        ...state,
        isAnswerRevealed: true,
        timer: {
          ...state.timer,
          isRunning: false,
        },
        updatedAt: now,
      };
    }

    case 'HIDE_ANSWER': {
      if (!state.activeQuestionId) return state;
      return {
        ...state,
        isAnswerRevealed: false,
        updatedAt: now,
      };
    }

    case 'TOGGLE_ANSWER': {
      if (!state.activeQuestionId) return state;
      const nextRevealed = !state.isAnswerRevealed;
      return {
        ...state,
        isAnswerRevealed: nextRevealed,
        timer: nextRevealed
          ? { ...state.timer, isRunning: false }
          : state.timer,
        updatedAt: now,
      };
    }

    case 'TIMER_START': {
      if (!state.activeQuestionId) return state;
      const remaining =
        state.timer.remaining <= 0
          ? state.timer.duration
          : state.timer.remaining;
      return {
        ...state,
        timer: {
          ...state.timer,
          remaining,
          isRunning: true,
          expired: false,
        },
        updatedAt: now,
      };
    }

    case 'TIMER_PAUSE': {
      if (!state.timer.isRunning) return state;
      return {
        ...state,
        timer: {
          ...state.timer,
          isRunning: false,
        },
        updatedAt: now,
      };
    }

    case 'TIMER_RESET': {
      return {
        ...state,
        timer: {
          duration: state.timer.duration,
          remaining: state.timer.duration,
          isRunning: false,
          expired: false,
        },
        updatedAt: now,
      };
    }

    case 'TIMER_TICK': {
      if (!state.timer.isRunning) return state;
      const nextRemaining = Math.max(0, state.timer.remaining - 1);
      const expired = nextRemaining === 0;
      return {
        ...state,
        timer: {
          ...state.timer,
          remaining: nextRemaining,
          isRunning: !expired,
          expired,
        },
        updatedAt: now,
      };
    }

    case 'SET_TIMER_DURATION': {
      const shouldResetRemaining =
        !state.activeQuestionId || !state.timer.isRunning;
      return {
        ...state,
        timer: {
          duration: action.duration,
          remaining: shouldResetRemaining
            ? action.duration
            : Math.min(state.timer.remaining, action.duration),
          isRunning: state.timer.isRunning,
          expired: false,
        },
        updatedAt: now,
      };
    }

    case 'BUZZ_TEAM': {
      if (
        !state.activeQuestionId ||
        state.eliminatedTeamIdsForQuestion.includes(action.teamId)
      ) {
        return state;
      }
      const teamExists = state.teams.some((t) => t.id === action.teamId);
      if (!teamExists) return state;

      return {
        ...state,
        buzzedTeamId: action.teamId,
        timer: {
          ...state.timer,
          isRunning: false,
        },
        updatedAt: now,
      };
    }

    case 'CLEAR_BUZZ': {
      return {
        ...state,
        buzzedTeamId: null,
        updatedAt: now,
      };
    }

    case 'REJECT_BUZZED_TEAM': {
      if (!state.buzzedTeamId) return state;
      const nextEliminated = state.eliminatedTeamIdsForQuestion.includes(
        state.buzzedTeamId,
      )
        ? state.eliminatedTeamIdsForQuestion
        : [...state.eliminatedTeamIdsForQuestion, state.buzzedTeamId];

      return {
        ...state,
        buzzedTeamId: null,
        eliminatedTeamIdsForQuestion: nextEliminated,
        timer: {
          ...state.timer,
          isRunning: state.timer.remaining > 0,
        },
        updatedAt: now,
      };
    }

    case 'AWARD_QUESTION': {
      const qId = state.activeQuestionId;
      // Strict guard against double-awarding the same question
      if (!qId || state.usedQuestionIds.includes(qId)) {
        return state;
      }
      const targetTeam = state.teams.find((t) => t.id === action.teamId);
      if (!targetTeam) return state;

      const prevScores = snapshotTeamScores(state.teams);
      const updatedTeams = state.teams.map((team) =>
        team.id === action.teamId ? { ...team, score: team.score + 10 } : team,
      );
      const nextUsedIds = [...state.usedQuestionIds, qId];
      const nextOutcomes = {
        ...state.questionOutcomes,
        [qId]: {
          questionId: qId,
          awardedTeamId: action.teamId,
          pointsAwarded: 10 as const,
          timestamp: now,
        },
      };

      const historyEntry: HistoryEntry = {
        id: makeId('hist'),
        timestamp: now,
        type: 'question_award',
        questionId: qId,
        teamId: action.teamId,
        delta: 10,
        note: `${qId}: «${targetTeam.name}» командасына +10 балл`,
        undoPayload: {
          previousTeamScores: prevScores,
          questionId: qId,
          previousBrainRingIndex:
            state.mode === 'brainring' ? state.brainRingIndex : undefined,
        },
      };

      const flyEvent = {
        id: makeId('fly'),
        teamId: action.teamId,
        points: 10 as const,
        timestamp: now,
      };

      if (state.mode === 'brainring') {
        const { nextIndex, nextQuestionId } = advanceBrainRingAfterQuestion(
          state,
          nextUsedIds,
        );
        const nextQuestion = nextQuestionId
          ? state.questions.find((q) => q.id === nextQuestionId) ?? null
          : null;
        return {
          ...state,
          teams: updatedTeams,
          usedQuestionIds: nextUsedIds,
          questionOutcomes: nextOutcomes,
          activeQuestionId: nextQuestionId,
          isAnswerRevealed: false,
          brainRingIndex: nextIndex,
          buzzedTeamId: null,
          eliminatedTeamIdsForQuestion: [],
          timer: {
            duration: state.timer.duration,
            remaining: state.timer.duration,
            isRunning: false,
            expired: false,
          },
          videoPlayback: createInitialVideoPlaybackForQuestion(nextQuestion),
          history: [...state.history, historyEntry],
          lastFlyEvent: flyEvent,
          updatedAt: now,
        };
      }

      return {
        ...state,
        teams: updatedTeams,
        usedQuestionIds: nextUsedIds,
        questionOutcomes: nextOutcomes,
        activeQuestionId: null,
        isAnswerRevealed: false,
        buzzedTeamId: null,
        eliminatedTeamIdsForQuestion: [],
        timer: {
          duration: state.timer.duration,
          remaining: state.timer.duration,
          isRunning: false,
          expired: false,
        },
        videoPlayback: createIdleVideoPlayback(),
        history: [...state.history, historyEntry],
        lastFlyEvent: flyEvent,
        updatedAt: now,
      };
    }

    case 'FINISH_QUESTION_NO_POINTS': {
      const qId = state.activeQuestionId;
      if (!qId || state.usedQuestionIds.includes(qId)) {
        return state;
      }

      const prevScores = snapshotTeamScores(state.teams);
      const nextUsedIds = [...state.usedQuestionIds, qId];
      const nextOutcomes = {
        ...state.questionOutcomes,
        [qId]: {
          questionId: qId,
          awardedTeamId: null,
          pointsAwarded: 0 as const,
          timestamp: now,
        },
      };

      const historyEntry: HistoryEntry = {
        id: makeId('hist'),
        timestamp: now,
        type: 'question_no_points',
        questionId: qId,
        delta: 0,
        note: `${qId}: баллсыз аяқталды`,
        undoPayload: {
          previousTeamScores: prevScores,
          questionId: qId,
          previousBrainRingIndex:
            state.mode === 'brainring' ? state.brainRingIndex : undefined,
        },
      };

      if (state.mode === 'brainring') {
        const { nextIndex, nextQuestionId } = advanceBrainRingAfterQuestion(
          state,
          nextUsedIds,
        );
        const nextQuestion = nextQuestionId
          ? state.questions.find((q) => q.id === nextQuestionId) ?? null
          : null;
        return {
          ...state,
          usedQuestionIds: nextUsedIds,
          questionOutcomes: nextOutcomes,
          activeQuestionId: nextQuestionId,
          isAnswerRevealed: false,
          brainRingIndex: nextIndex,
          buzzedTeamId: null,
          eliminatedTeamIdsForQuestion: [],
          timer: {
            duration: state.timer.duration,
            remaining: state.timer.duration,
            isRunning: false,
            expired: false,
          },
          videoPlayback: createInitialVideoPlaybackForQuestion(nextQuestion),
          history: [...state.history, historyEntry],
          updatedAt: now,
        };
      }

      return {
        ...state,
        usedQuestionIds: nextUsedIds,
        questionOutcomes: nextOutcomes,
        activeQuestionId: null,
        isAnswerRevealed: false,
        buzzedTeamId: null,
        eliminatedTeamIdsForQuestion: [],
        timer: {
          duration: state.timer.duration,
          remaining: state.timer.duration,
          isRunning: false,
          expired: false,
        },
        videoPlayback: createIdleVideoPlayback(),
        history: [...state.history, historyEntry],
        updatedAt: now,
      };
    }

    case 'UNDO_LAST_ACTION': {
      if (state.history.length === 0) return state;
      const lastEntry = state.history[state.history.length - 1];
      const remainingHistory = state.history.slice(0, -1);
      const { previousTeamScores, questionId, previousBrainRingIndex } =
        lastEntry.undoPayload;

      const restoredTeams = state.teams.map((team) => ({
        ...team,
        score:
          previousTeamScores[team.id] !== undefined
            ? previousTeamScores[team.id]
            : team.score,
      }));

      let nextUsedIds = state.usedQuestionIds;
      const nextOutcomes = { ...state.questionOutcomes };

      if (questionId) {
        nextUsedIds = state.usedQuestionIds.filter((id) => id !== questionId);
        delete nextOutcomes[questionId];
      }

      if (
        state.mode === 'brainring' &&
        questionId &&
        previousBrainRingIndex !== undefined
      ) {
        const restoredQuestion =
          state.questions.find((q) => q.id === questionId) ?? null;
        return {
          ...state,
          teams: restoredTeams,
          usedQuestionIds: nextUsedIds,
          questionOutcomes: nextOutcomes,
          brainRingIndex: previousBrainRingIndex,
          activeQuestionId: questionId,
          isAnswerRevealed: false,
          buzzedTeamId: null,
          eliminatedTeamIdsForQuestion: [],
          timer: {
            duration: state.timer.duration,
            remaining: state.timer.duration,
            isRunning: false,
            expired: false,
          },
          videoPlayback: createInitialVideoPlaybackForQuestion(restoredQuestion),
          history: remainingHistory,
          lastFlyEvent: null,
          updatedAt: now,
        };
      }

      return {
        ...state,
        teams: restoredTeams,
        usedQuestionIds: nextUsedIds,
        questionOutcomes: nextOutcomes,
        history: remainingHistory,
        lastFlyEvent: null,
        updatedAt: now,
      };
    }

    case 'MANUAL_ADJUST_SCORE': {
      const targetTeam = state.teams.find((t) => t.id === action.teamId);
      if (!targetTeam || action.delta === 0) return state;

      const prevScores = snapshotTeamScores(state.teams);
      const nextScore = Math.max(0, targetTeam.score + action.delta);
      const actualDelta = nextScore - targetTeam.score;
      if (actualDelta === 0) return state;

      const updatedTeams = state.teams.map((t) =>
        t.id === action.teamId ? { ...t, score: nextScore } : t,
      );

      const sign = actualDelta > 0 ? `+${actualDelta}` : `${actualDelta}`;
      const historyEntry: HistoryEntry = {
        id: makeId('hist'),
        timestamp: now,
        type: 'manual_adjust',
        teamId: action.teamId,
        delta: actualDelta,
        note:
          action.reason?.trim() ||
          `Қолмен түзету: «${targetTeam.name}» (${sign} балл)`,
        undoPayload: {
          previousTeamScores: prevScores,
        },
      };

      return {
        ...state,
        teams: updatedTeams,
        history: [...state.history, historyEntry],
        updatedAt: now,
      };
    }

    case 'UPDATE_TEAMS': {
      const clamped = action.teams.slice(0, MAX_TEAMS);
      if (clamped.length < MIN_TEAMS) return state;
      return {
        ...state,
        teams: clamped,
        updatedAt: now,
      };
    }

    case 'UPDATE_QUESTION': {
      const updated = state.questions.map((q) =>
        q.id === action.questionId
          ? {
              ...q,
              hint: action.patch.hint.trim(),
              question: action.patch.question.trim() || q.question,
              answer: action.patch.answer.trim() || q.answer,
              points: 10 as const,
            }
          : q,
      );
      return {
        ...state,
        questions: updated,
        updatedAt: now,
      };
    }

    case 'IMPORT_QUESTIONS': {
      const validQuestions = action.questions.map((q) => ({
        ...q,
        points: 10 as const,
      }));
      const validIds = new Set(validQuestions.map((q) => q.id));
      const filteredUsed = state.usedQuestionIds.filter((id) =>
        validIds.has(id),
      );
      const nextQueue =
        state.mode === 'brainring'
          ? buildBrainRingQueue(validQuestions, filteredUsed)
          : [];
      const nextActiveId =
        state.activeQuestionId && validIds.has(state.activeQuestionId)
          ? state.activeQuestionId
          : state.mode === 'brainring'
            ? (nextQueue[0] ?? null)
            : null;

      return {
        ...state,
        questions: validQuestions,
        usedQuestionIds: filteredUsed,
        brainRingQueue: nextQueue,
        brainRingIndex: 0,
        activeQuestionId: nextActiveId,
        updatedAt: now,
      };
    }

    case 'RESET_DEFAULT_QUESTIONS': {
      const nextQueue =
        state.mode === 'brainring'
          ? buildBrainRingQueue(action.questions, [])
          : [];
      return {
        ...state,
        questions: action.questions,
        usedQuestionIds: [],
        questionOutcomes: {},
        brainRingQueue: nextQueue,
        brainRingIndex: 0,
        activeQuestionId:
          state.mode === 'brainring' ? (nextQueue[0] ?? null) : null,
        isAnswerRevealed: false,
        updatedAt: now,
      };
    }

    case 'START_NEXT_ROUND': {
      const nextTeams = action.keepScores
        ? state.teams
        : state.teams.map((t) => ({ ...t, score: 0 }));
      const nextQueue =
        state.mode === 'brainring'
          ? buildBrainRingQueue(state.questions, [])
          : [];
      const firstId = state.mode === 'brainring' ? (nextQueue[0] ?? null) : null;
      const firstQ = firstId
        ? state.questions.find((q) => q.id === firstId) ?? null
        : null;
      return {
        ...state,
        screen: 'game',
        roundNumber: state.roundNumber + 1,
        teams: nextTeams,
        usedQuestionIds: [],
        questionOutcomes: {},
        activeQuestionId: firstId,
        isAnswerRevealed: false,
        brainRingQueue: nextQueue,
        brainRingIndex: 0,
        buzzedTeamId: null,
        eliminatedTeamIdsForQuestion: [],
        timer: {
          duration: state.timer.duration,
          remaining: state.timer.duration,
          isRunning: false,
          expired: false,
        },
        videoPlayback: createInitialVideoPlaybackForQuestion(firstQ),
        history: action.keepScores ? state.history : [],
        lastFlyEvent: null,
        updatedAt: now,
      };
    }

    case 'RESTORE_BACKUP_STATE': {
      return {
        ...action.state,
        timer: {
          ...action.state.timer,
          isRunning: false,
        },
        videoPlayback: action.state.videoPlayback
          ? {
              ...action.state.videoPlayback,
              isPlaying: false,
              startedAt: null,
            }
          : createIdleVideoPlayback(),
        updatedAt: now,
      };
    }

    case 'VIDEO_CONTROL': {
      const activeQ = state.activeQuestionId
        ? state.questions.find((q) => q.id === state.activeQuestionId) ?? null
        : null;
      const current = state.videoPlayback ?? createIdleVideoPlayback();
      const seq = current.syncSeq + 1;

      if (action.action === 'play') {
        const pos =
          typeof action.positionSec === 'number' &&
          Number.isFinite(action.positionSec)
            ? Math.max(0, action.positionSec)
            : current.positionSec;
        return {
          ...state,
          videoPlayback: {
            ...current,
            stage: 'video',
            isPlaying: true,
            positionSec: pos,
            startedAt: now,
            syncSeq: seq,
          },
          updatedAt: now,
        };
      }

      if (action.action === 'pause') {
        const computedPos =
          typeof action.positionSec === 'number' &&
          Number.isFinite(action.positionSec)
            ? Math.max(0, action.positionSec)
            : current.isPlaying && current.startedAt !== null
              ? Math.max(0, current.positionSec + (now - current.startedAt) / 1000)
              : current.positionSec;
        return {
          ...state,
          videoPlayback: {
            ...current,
            isPlaying: false,
            positionSec: computedPos,
            startedAt: null,
            syncSeq: seq,
          },
          updatedAt: now,
        };
      }

      if (action.action === 'seek') {
        const pos = Math.max(0, Number(action.positionSec) || 0);
        return {
          ...state,
          videoPlayback: {
            ...current,
            positionSec: pos,
            startedAt: current.isPlaying ? now : null,
            syncSeq: seq,
          },
          updatedAt: now,
        };
      }

      if (action.action === 'show_question') {
        if (current.stage !== 'video') return state;
        return {
          ...state,
          timer: { ...state.timer, isRunning: state.timer.remaining > 0 && !state.timer.expired },
          videoPlayback: {
            ...current,
            stage: 'question',
            isPlaying: false,
            startedAt: null,
            syncSeq: seq,
          },
          updatedAt: now,
        };
      }

      // show_video
      const startPos = Math.max(0, Number(activeQ?.video?.startSeconds) || 0);
      return {
        ...state,
        timer: {
          ...state.timer,
          isRunning: false,
        },
        videoPlayback: {
          stage: 'video',
          isPlaying: false,
          positionSec: startPos,
          startedAt: null,
          syncSeq: seq,
        },
        updatedAt: now,
      };
    }

    case 'UPDATE_QUESTION_MEDIA': {
      const updatesActiveQuestion = action.questionId === state.activeQuestionId;
      const updated = state.questions.map((q) => {
        if (q.id !== action.questionId) return q;
        const nextVideo =
          action.patch.video === null
            ? undefined
            : action.patch.video !== undefined
              ? action.patch.video
              : q.video;
        return {
          ...q,
          ...(typeof action.patch.hint === 'string'
            ? { hint: action.patch.hint.trim() }
            : {}),
          ...(typeof action.patch.question === 'string' &&
          action.patch.question.trim()
            ? { question: action.patch.question.trim() }
            : {}),
          ...(typeof action.patch.answer === 'string' &&
          action.patch.answer.trim()
            ? { answer: action.patch.answer.trim() }
            : {}),
          video: nextVideo,
          ...(action.patch.video === null && action.patch.question?.trim() ? { type: 'text' as const } : {}),
          points: 10 as const,
        };
      });
      return {
        ...state,
        questions: updated,
        ...(updatesActiveQuestion && action.patch.video && state.videoPlayback.stage === 'video'
          ? {
              videoPlayback: {
                ...createInitialVideoPlaybackForQuestion(updated.find((q) => q.id === action.questionId)),
                syncSeq: state.videoPlayback.syncSeq + 1,
              },
            }
          : {}),
        ...(updatesActiveQuestion && action.patch.video === null && action.patch.question?.trim()
          ? {
              videoPlayback: createIdleVideoPlayback(),
              timer: { ...state.timer, remaining: state.timer.duration, isRunning: true, expired: false },
            }
          : {}),
        updatedAt: now,
      };
    }

    case 'TOGGLE_SOUND': {
      return {
        ...state,
        soundEnabled:
          action.enabled !== undefined ? action.enabled : !state.soundEnabled,
        updatedAt: now,
      };
    }

    case 'TOGGLE_SIMPLIFIED_EFFECTS': {
      return {
        ...state,
        simplifiedEffects:
          action.enabled !== undefined
            ? action.enabled
            : !state.simplifiedEffects,
        updatedAt: now,
      };
    }

    case 'CLEAR_FLY_EVENT': {
      if (!state.lastFlyEvent) return state;
      return {
        ...state,
        lastFlyEvent: null,
      };
    }

    default:
      return state;
  }
}
