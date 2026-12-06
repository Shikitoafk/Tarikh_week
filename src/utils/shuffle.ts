import { CATEGORIES } from '../data/questions';
import type { CategoryId, GameState, QuestionOutcome, Team } from '../types/game';

export function shuffleArray<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

export interface RankedTeam {
  team: Team;
  rank: number;
  correctCount: number;
  isLeader: boolean;
}

export interface RankingsSummary {
  ranked: RankedTeam[];
  winners: RankedTeam[];
  topScore: number;
  isTie: boolean;
}

export function computeRankings(
  teams: Team[],
  questionOutcomes: Record<string, QuestionOutcome>,
): RankingsSummary {
  const correctCounts: Record<string, number> = {};
  for (const team of teams) {
    correctCounts[team.id] = 0;
  }
  for (const outcome of Object.values(questionOutcomes)) {
    if (outcome.awardedTeamId && correctCounts[outcome.awardedTeamId] !== undefined) {
      correctCounts[outcome.awardedTeamId] += 1;
    }
  }

  const sorted = [...teams].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (correctCounts[b.id] ?? 0) - (correctCounts[a.id] ?? 0);
  });

  const topScore = sorted.length > 0 ? sorted[0].score : 0;
  const ranked: RankedTeam[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const team = sorted[i];
    let rank = i + 1;
    if (i > 0 && team.score === sorted[i - 1].score) {
      rank = ranked[i - 1].rank;
    }
    const isLeader = rank === 1;
    ranked.push({
      team,
      rank,
      correctCount: correctCounts[team.id] ?? 0,
      isLeader,
    });
  }

  const winners = ranked.filter((item) => item.isLeader);
  const isTie = winners.length > 1;

  return {
    ranked,
    winners,
    topScore,
    isTie,
  };
}

export interface CategoryStats {
  categoryId: CategoryId;
  title: string;
  total: number;
  used: number;
  awardedPoints: number;
}

export interface GameStatsSummary {
  totalQuestions: number;
  usedQuestions: number;
  remainingQuestions: number;
  totalAwardedPoints: number;
  maxPossiblePoints: number;
  noPointsCount: number;
  categoryStats: CategoryStats[];
}

export function computeGameStats(state: GameState): GameStatsSummary {
  const usedSet = new Set(state.usedQuestionIds);
  let totalAwardedPoints = 0;
  let noPointsCount = 0;

  for (const outcome of Object.values(state.questionOutcomes)) {
    totalAwardedPoints += outcome.pointsAwarded;
    if (outcome.awardedTeamId === null) {
      noPointsCount += 1;
    }
  }

  const categoryStats: CategoryStats[] = CATEGORIES.map((cat) => {
    const catQuestions = state.questions.filter((q) => q.category === cat.id);
    const usedInCat = catQuestions.filter((q) => usedSet.has(q.id));
    const awardedPoints = usedInCat.reduce((sum, q) => {
      const outcome = state.questionOutcomes[q.id];
      return sum + (outcome ? outcome.pointsAwarded : 0);
    }, 0);

    return {
      categoryId: cat.id,
      title: cat.title,
      total: catQuestions.length,
      used: usedInCat.length,
      awardedPoints,
    };
  });

  return {
    totalQuestions: state.questions.length,
    usedQuestions: state.usedQuestionIds.length,
    remainingQuestions: Math.max(0, state.questions.length - state.usedQuestionIds.length),
    totalAwardedPoints,
    maxPossiblePoints: state.questions.length * 10,
    noPointsCount,
    categoryStats,
  };
}
