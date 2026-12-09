import { INITIAL_QUESTIONS } from '../data/questions';
import { buildBrainRingQueue } from '../store/gameReducer';
import type { GameState, HistoryEntry, QuestionOutcome } from '../types/game';
import type { RoomSnapshot } from '../types/multiplayer';
import { createIdleVideoPlayback } from './video';

/**
 * Converts a live multiplayer RoomSnapshot into an equivalent local GameState
 * so the Host can continue running the quiz offline on their laptop if internet drops.
 */
export function buildLocalStateFromSnapshot(
  snapshot: RoomSnapshot,
  baseLocalState: GameState,
): GameState {
  const fullQuestionById = new Map(INITIAL_QUESTIONS.map((q) => [q.id, q]));

  const questions = snapshot.questions.map((pq) => {
    const fallback = fullQuestionById.get(pq.id);
    const matchesFallback = fallback && pq.question === fallback.question;
    const explanation =
      pq.revealedExplanation ??
      pq.explanation ??
      (matchesFallback ? fallback.explanation : undefined);
    const answerImage =
      pq.revealedImage ??
      (matchesFallback ? fallback.answerImage : undefined);

    return {
      id: pq.id,
      category: pq.category,
      type: pq.type === 'video' ? ('video' as const) : ('text' as const),
      hint: pq.hint,
      question: pq.question,
      answer: pq.answer ?? pq.revealedAnswer ?? fallback?.answer ?? '',
      ...(pq.video ? { video: pq.video } : matchesFallback && fallback?.video ? { video: fallback.video } : {}),
      ...(explanation ? { explanation } : {}),
      ...(answerImage ? { answerImage } : {}),
      points: 10 as const,
    };
  });

  const usedQuestionIds = snapshot.questions
    .filter((q) => q.isUsed)
    .map((q) => q.id);

  const questionOutcomes: Record<string, QuestionOutcome> = {};
  for (const q of snapshot.questions) {
    if (q.isUsed) {
      questionOutcomes[q.id] = {
        questionId: q.id,
        awardedTeamId: q.awardedTeamId,
        pointsAwarded: q.awardedTeamId ? 10 : 0,
        timestamp: Date.now(),
      };
    }
  }

  const history: HistoryEntry[] = snapshot.scoreEvents.map((ev) => ({
    id: ev.id,
    timestamp: ev.createdAt,
    type:
      ev.eventType === 'question_award'
        ? 'question_award'
        : ev.eventType === 'question_no_points'
          ? 'question_no_points'
          : 'manual_adjust',
    questionId: ev.questionId ?? undefined,
    teamId: ev.teamId ?? undefined,
    delta: ev.delta,
    note: ev.note,
    undoPayload: { previousTeamScores: {} },
  }));

  const brainRingQueue =
    snapshot.room.mode === 'brainring'
      ? buildBrainRingQueue(questions, usedQuestionIds)
      : [];

  return {
    ...baseLocalState,
    screen: snapshot.room.status === 'finished' ? 'finale' : 'game',
    mode: snapshot.room.mode,
    roundNumber: snapshot.room.roundNumber,
    teams: snapshot.teams.map((t) => ({ ...t })),
    questions,
    usedQuestionIds,
    questionOutcomes,
    activeQuestionId: snapshot.session.activeQuestionId,
    isAnswerRevealed: Boolean(
      snapshot.questions.find(
        (q) => q.id === snapshot.session.activeQuestionId,
      )?.isAnswerRevealed,
    ),
    brainRingQueue,
    brainRingIndex: 0,
    buzzedTeamId: null,
    eliminatedTeamIdsForQuestion: [],
    timer: {
      duration: snapshot.session.timerDuration,
      remaining: snapshot.session.timerRemaining,
      isRunning: false,
      expired: snapshot.session.timerExpired,
    },
    videoPlayback: snapshot.session.video
      ? {
          ...snapshot.session.video,
          isPlaying: false,
          startedAt: null,
        }
      : createIdleVideoPlayback(),
    history,
    lastFlyEvent: null,
    updatedAt: Date.now(),
  };
}
