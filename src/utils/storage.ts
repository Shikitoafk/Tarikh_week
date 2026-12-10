import {
  CURRENT_STATE_VERSION,
  UPDATED_V3_QUESTION_IDS,
  UPDATED_V4_QUESTION_IDS,
  UPDATED_V5_VIDEO_QUESTION_IDS,
  validateQuestionBank,
} from '../data/questions';
import type { GameState, Question } from '../types/game';
import questionCategoryMoves from '../data/questionCategoryMoves.json';
import { computeGameStats, computeRankings } from './shuffle';
import { createIdleVideoPlayback } from './video';

export const ACTIVE_STATE_KEY = 'zerde_active_state_v1';
export const SAVED_SESSION_KEY = 'zerde_saved_session_v1';

declare const __PUBLIC_VIDEO_UPDATES__: Array<Pick<Question, 'id' | 'question' | 'video'>>;

function updateSavedQuestion(q: Question): Question {
  const move = questionCategoryMoves[q.id as keyof typeof questionCategoryMoves];
  const videoUpdate = __PUBLIC_VIDEO_UPDATES__.find(({ id }) => id === q.id);
  return {
    ...q,
    ...(move && q.category === move.from ? { category: move.to as Question['category'] } : {}),
    ...(!q.video?.src && videoUpdate?.question === q.question
      ? { type: 'video' as const, video: videoUpdate.video }
      : {}),
  };
}

export function migrateGameState(state: GameState, currentBank: Question[] = []): GameState {
  const version = state.version ?? 1;
  const baseVideoPlayback = state.videoPlayback
    ? {
        ...state.videoPlayback,
        isPlaying: false,
        startedAt: null,
      }
    : createIdleVideoPlayback();

  if (version >= CURRENT_STATE_VERSION || currentBank.length === 0) {
    return {
      ...state,
      ...(version < 7 ? { questions: state.questions.map(updateSavedQuestion) } : {}),
      videoPlayback: state.videoPlayback ?? baseVideoPlayback,
    };
  }

  const updatesById = new Map<string, Question>();

  if (version < 2) {
    for (const q of currentBank) {
      if (q.category === 'world-history') {
        updatesById.set(q.id, q);
      }
    }
  }

  if (version < 3) {
    const v3Set = new Set<string>(UPDATED_V3_QUESTION_IDS);
    for (const q of currentBank) {
      if (v3Set.has(q.id)) {
        updatesById.set(q.id, q);
      }
    }
  }

  if (version < 4) {
    const v4Set = new Set<string>(UPDATED_V4_QUESTION_IDS);
    for (const q of currentBank) {
      if (v4Set.has(q.id)) {
        updatesById.set(q.id, q);
      }
    }
  }

  const currentQuestionsById = new Map(currentBank.map((q) => [q.id, q]));
  for (const q of state.questions) {
    const fresh = currentQuestionsById.get(q.id);
    const getsDefaultVideo = q.id === 'H02' || (version < 5 && UPDATED_V5_VIDEO_QUESTION_IDS.has(q.id));
    if (getsDefaultVideo && fresh?.type === 'video' &&
      !q.video?.src && q.question === fresh.question && q.answer === fresh.answer &&
      !state.usedQuestionIds.includes(q.id) && state.activeQuestionId !== q.id) {
      updatesById.set(q.id, { ...q, type: fresh.type, video: fresh.video });
    }
  }

  const migratedQuestions = state.questions.map((q) => {
    const updated = updateSavedQuestion(updatesById.get(q.id) ?? q);
    return {
      ...updated,
      type: updated.type === 'video' ? ('video' as const) : ('text' as const),
    };
  });

  return {
    ...state,
    version: CURRENT_STATE_VERSION,
    questions: migratedQuestions,
    videoPlayback: baseVideoPlayback,
  };
}

export function saveActiveGameState(state: GameState): void {
  try {
    const serializable: GameState = {
      ...state,
      timer: {
        ...state.timer,
        // Prevent auto-running uncontrollably across closed sessions unless live
        isRunning: state.timer.isRunning,
      },
    };
    localStorage.setItem(ACTIVE_STATE_KEY, JSON.stringify(serializable));
    if (state.screen === 'game' || state.screen === 'finale') {
      localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(serializable));
    }
  } catch {
    // Ignore quota or storage restriction errors silently
  }
}

export function saveManualSessionSnapshot(state: GameState): void {
  try {
    localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(state));
    localStorage.setItem(ACTIVE_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage error
  }
}

function parseStoredState(raw: string | null): GameState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.teams) ||
      !Array.isArray(parsed.questions) ||
      !Array.isArray(parsed.usedQuestionIds) ||
      !parsed.timer
    ) {
      return null;
    }
    return migrateGameState(parsed as GameState);
  } catch {
    return null;
  }
}

export function loadActiveGameState(): GameState | null {
  try {
    return parseStoredState(localStorage.getItem(ACTIVE_STATE_KEY));
  } catch {
    return null;
  }
}

export function loadSavedSession(): GameState | null {
  try {
    return parseStoredState(localStorage.getItem(SAVED_SESSION_KEY));
  } catch {
    return null;
  }
}

export function clearSavedSession(): void {
  try {
    localStorage.removeItem(SAVED_SESSION_KEY);
  } catch {
    // Ignore
  }
}

export function downloadJsonFile(filename: string, payload: unknown): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportQuestionsJson(questions: Question[]): void {
  const dateTag = new Date().toISOString().slice(0, 10);
  downloadJsonFile(`zerde-questions-${dateTag}.json`, questions);
}

export function exportGameResultsJson(state: GameState): void {
  const rankings = computeRankings(state.teams, state.questionOutcomes);
  const stats = computeGameStats(state);
  const dateTag = new Date().toISOString().slice(0, 10);

  const payload = {
    project: 'ЗЕРДЕ — Білім мен логика сайысы',
    exportedAt: new Date().toISOString(),
    mode: state.mode,
    roundNumber: state.roundNumber,
    isTie: rankings.isTie,
    winners: rankings.winners.map((w) => ({
      name: w.team.name,
      score: w.team.score,
      correctCount: w.correctCount,
    })),
    standings: rankings.ranked.map((r) => ({
      rank: r.rank,
      name: r.team.name,
      color: r.team.color,
      score: r.team.score,
      correctCount: r.correctCount,
    })),
    stats,
    history: state.history.map((h) => ({
      timestamp: new Date(h.timestamp).toISOString(),
      type: h.type,
      questionId: h.questionId ?? null,
      teamId: h.teamId ?? null,
      delta: h.delta,
      note: h.note,
    })),
  };

  downloadJsonFile(`zerde-results-${dateTag}.json`, payload);
}

export function exportGameBackupJson(state: GameState): void {
  const dateTag = new Date().toISOString().slice(0, 10);
  downloadJsonFile(`zerde-backup-${dateTag}.json`, state);
}

export function parseImportedQuestionsJson(
  text: string,
): { valid: true; questions: Question[] } | { valid: false; error: string } {
  try {
    const raw = JSON.parse(text) as unknown;
    // Allow either bare array or { questions: [...] }
    const maybeArray =
      raw && typeof raw === 'object' && !Array.isArray(raw) && 'questions' in raw
        ? (raw as { questions: unknown }).questions
        : raw;
    return validateQuestionBank(maybeArray);
  } catch {
    return { valid: false, error: 'JSON файлы оқылмады. Пішімін тексеріңіз.' };
  }
}

export function parseImportedBackupJson(
  text: string,
): { valid: true; state: GameState } | { valid: false; error: string } {
  try {
    const parsed = parseStoredState(text);
    if (!parsed) {
      return {
        valid: false,
        error: 'Ойын көшірмесінің JSON құрылымы жарамсыз.',
      };
    }
    const qValidation = validateQuestionBank(parsed.questions);
    if (!qValidation.valid) {
      return { valid: false, error: qValidation.error };
    }
    return {
      valid: true,
      state: {
        ...parsed,
        questions: qValidation.questions,
      },
    };
  } catch {
    return { valid: false, error: 'Файл оқылмады.' };
  }
}
