import { describe, expect, it } from 'vitest';
import {
  CATEGORIES,
  CURRENT_STATE_VERSION,
  DEFAULT_TEAM_COUNT,
  INITIAL_QUESTIONS,
  MAX_TEAMS,
  validateQuestionBank,
} from '../data/questions';
import {
  createInitialGameState,
  createInitialTeams,
  gameReducer,
} from '../store/gameReducer';
import { computeGameStats, computeRankings } from '../utils/shuffle';
import { migrateGameState } from '../utils/storage';

function startTestGame(mode: 'topics' | 'brainring' = 'topics') {
  const initial = createInitialGameState();
  return gameReducer(initial, {
    type: 'START_NEW_GAME',
    payload: {
      mode,
      teams: [
        { name: 'Алаш', color: '#10C5C7' },
        { name: 'Барыс', color: '#E9BC64' },
        { name: 'Тұлпар', color: '#F25F5C' },
      ],
      timerDuration: 45,
      soundEnabled: false,
      simplifiedEffects: false,
    },
  });
}

describe('Zerde Question Bank & Integrity', () => {
  it('loads all 50 questions with exactly 10 in each of the 5 categories', () => {
    expect(INITIAL_QUESTIONS).toHaveLength(50);
    expect(CATEGORIES).toHaveLength(5);

    for (const cat of CATEGORIES) {
      const inCat = INITIAL_QUESTIONS.filter((q) => q.category === cat.id);
      expect(inCat).toHaveLength(10);
    }
  });

  it('has unique IDs, non-empty hints/questions/answers, and strictly 10 points each', () => {
    const ids = new Set<string>();
    let totalPoints = 0;

    for (const q of INITIAL_QUESTIONS) {
      expect(ids.has(q.id)).toBe(false);
      ids.add(q.id);
      expect(q.hint.trim().length).toBeGreaterThan(0);
      expect(q.question.trim().length).toBeGreaterThan(0);
      expect(q.answer.trim().length).toBeGreaterThan(0);
      expect(q.points).toBe(10);
      totalPoints += q.points;
    }

    expect(totalPoints).toBe(500);
  });

  it('preserves all special Kazakh letters (Ә, Ғ, Қ, Ң, Ө, Ұ, Ү, Һ, І)', () => {
    const allText = INITIAL_QUESTIONS.map(
      (q) => `${q.hint} ${q.question} ${q.answer}`,
    ).join(' ');

    for (const ch of ['Ә', 'Ғ', 'Қ', 'Ң', 'Ө', 'Ұ', 'Ү', 'І']) {
      const upperOrLower = allText.includes(ch) || allText.includes(ch.toLowerCase());
      expect(upperOrLower).toBe(true);
    }
  });

  it('validates imported JSON question banks strictly', () => {
    const validRes = validateQuestionBank(INITIAL_QUESTIONS);
    expect(validRes.valid).toBe(true);

    const dupRes = validateQuestionBank([
      INITIAL_QUESTIONS[0],
      INITIAL_QUESTIONS[0],
    ]);
    expect(dupRes.valid).toBe(false);

    const emptyAnswerRes = validateQuestionBank([
      { ...INITIAL_QUESTIONS[0], answer: '   ' },
    ]);
    expect(emptyAnswerRes.valid).toBe(false);
  });
});

describe('Zerde Game Engine & Double-Award Protection', () => {
  it('defaults timer to 45 seconds and keeps answer hidden on open', () => {
    let state = startTestGame('topics');
    expect(state.timer.duration).toBe(45);
    expect(state.timer.remaining).toBe(45);

    state = gameReducer(state, { type: 'OPEN_QUESTION', questionId: 'A01' });
    expect(state.activeQuestionId).toBe('A01');
    expect(state.isAnswerRevealed).toBe(false);
  });

  it('awards strictly +10 once and blocks duplicate awarding or reopening', () => {
    let state = startTestGame('topics');
    const team1 = state.teams[0];

    state = gameReducer(state, { type: 'OPEN_QUESTION', questionId: 'A01' });
    state = gameReducer(state, { type: 'REVEAL_ANSWER' });
    expect(state.isAnswerRevealed).toBe(true);

    state = gameReducer(state, { type: 'AWARD_QUESTION', teamId: team1.id });
    expect(state.teams[0].score).toBe(10);
    expect(state.usedQuestionIds).toContain('A01');
    expect(state.activeQuestionId).toBeNull();

    // Attempt second award without opening another card -> no change
    const afterDoubleAward = gameReducer(state, {
      type: 'AWARD_QUESTION',
      teamId: team1.id,
    });
    expect(afterDoubleAward.teams[0].score).toBe(10);

    // Attempt reopening used card -> refused
    const afterReopen = gameReducer(state, {
      type: 'OPEN_QUESTION',
      questionId: 'A01',
    });
    expect(afterReopen.activeQuestionId).toBeNull();
  });

  it('undoes last award action cleanly (restores score & unlocks card)', () => {
    let state = startTestGame('topics');
    const team1 = state.teams[0];

    state = gameReducer(state, { type: 'OPEN_QUESTION', questionId: 'W01' });
    state = gameReducer(state, { type: 'AWARD_QUESTION', teamId: team1.id });
    expect(state.teams[0].score).toBe(10);
    expect(state.usedQuestionIds).toContain('W01');

    state = gameReducer(state, { type: 'UNDO_LAST_ACTION' });
    expect(state.teams[0].score).toBe(0);
    expect(state.usedQuestionIds).not.toContain('W01');
    expect(state.history).toHaveLength(0);
  });

  it('handles finishing question without points and timer expiration', () => {
    let state = startTestGame('topics');
    state = gameReducer(state, { type: 'OPEN_QUESTION', questionId: 'G01' });
    state = gameReducer(state, { type: 'TIMER_START' });
    expect(state.timer.isRunning).toBe(true);

    for (let i = 0; i < 45; i += 1) {
      state = gameReducer(state, { type: 'TIMER_TICK' });
    }
    expect(state.timer.remaining).toBe(0);
    expect(state.timer.expired).toBe(true);
    expect(state.timer.isRunning).toBe(false);

    state = gameReducer(state, { type: 'FINISH_QUESTION_NO_POINTS' });
    expect(state.usedQuestionIds).toContain('G01');
    expect(state.teams.every((t) => t.score === 0)).toBe(true);
    expect(state.questionOutcomes['G01']?.awardedTeamId).toBeNull();
  });

  it('runs all 50 questions in Brain-Ring mode with zero repeats', () => {
    let state = startTestGame('brainring');
    expect(state.brainRingQueue).toHaveLength(50);
    expect(new Set(state.brainRingQueue).size).toBe(50);

    const seen: string[] = [];
    for (let i = 0; i < 50; i += 1) {
      expect(state.activeQuestionId).not.toBeNull();
      seen.push(state.activeQuestionId!);
      const team = state.teams[i % state.teams.length];
      state = gameReducer(state, { type: 'AWARD_QUESTION', teamId: team.id });
    }

    expect(seen).toHaveLength(50);
    expect(new Set(seen).size).toBe(50);
    expect(state.activeQuestionId).toBeNull();

    const stats = computeGameStats(state);
    expect(stats.usedQuestions).toBe(50);
    expect(stats.totalAwardedPoints).toBe(500);
    expect(stats.maxPossiblePoints).toBe(500);
  });
});

describe('Zerde Rankings & Tie Handling', () => {
  it('computes single winner, 2-way tie, and 3-way tie correctly', () => {
    const baseTeams = startTestGame('topics').teams;

    // Single winner
    const single = computeRankings(
      [
        { ...baseTeams[0], score: 30 },
        { ...baseTeams[1], score: 20 },
        { ...baseTeams[2], score: 10 },
      ],
      {},
    );
    expect(single.isTie).toBe(false);
    expect(single.winners).toHaveLength(1);
    expect(single.winners[0].team.id).toBe(baseTeams[0].id);

    // 2-way tie at top
    const twoTie = computeRankings(
      [
        { ...baseTeams[0], score: 20 },
        { ...baseTeams[1], score: 20 },
        { ...baseTeams[2], score: 10 },
      ],
      {},
    );
    expect(twoTie.isTie).toBe(true);
    expect(twoTie.winners).toHaveLength(2);
    expect(twoTie.ranked[0].rank).toBe(1);
    expect(twoTie.ranked[1].rank).toBe(1);
    expect(twoTie.ranked[2].rank).toBe(3);

    // 3-way tie at zero
    const zeroTie = computeRankings(baseTeams, {});
    expect(zeroTie.isTie).toBe(true);
    expect(zeroTie.winners).toHaveLength(3);
  });
});

describe('Updated «Дүниежүзі тарихы» (W01–W10) & Migration', () => {
  it('contains exact 10 updated world-history questions with W01–W10 IDs, 10 points, hints, and no yes/no answers', () => {
    const worldHistory = INITIAL_QUESTIONS.filter(
      (q) => q.category === 'world-history',
    );
    expect(worldHistory).toHaveLength(10);
    expect(worldHistory.map((q) => q.id)).toEqual([
      'W01',
      'W02',
      'W03',
      'W04',
      'W05',
      'W06',
      'W07',
      'W08',
      'W09',
      'W10',
    ]);

    const expected: Array<[string, string, string]> = [
      [
        'W01',
        '1492 жылы Америкаға жеткен әйгілі еуропалық саяхатшы кім?',
        'Христофор Колумб.',
      ],
      [
        'W02',
        'Еуропадан Үндістанға Африканы айналып өтетін теңіз жолын ашқан саяхатшы кім?',
        'Васко да Гама.',
      ],
      [
        'W03',
        'Алғашқы дүниежүзін айналу экспедициясын бастаған саяхатшы кім?',
        'Фернан Магеллан.',
      ],
      [
        'W04',
        'Аустралияның шығыс жағалауын зерттеген әйгілі ағылшын теңізшісі кім?',
        'Джеймс Кук.',
      ],
      [
        'W05',
        'Ұлы Жібек жолының атауы қандай тауарға байланысты қойылған?',
        'Жібек.',
      ],
      [
        'W06',
        'Ежелгі Мысырдағы билеушілер қалай аталған?',
        'Перғауындар.',
      ],
      [
        'W07',
        'Ежелгі Олимпиада ойындары алғаш қай елде өткізілді?',
        'Грекияда.',
      ],
      [
        'W08',
        '«Мона Лиза» картинасын салған суретші кім?',
        'Леонардо да Винчи.',
      ],
      [
        'W09',
        '1812 жылы Ресейге жорық жасаған француз императоры кім?',
        'Наполеон Бонапарт.',
      ],
      [
        'W10',
        '1961 жылы ғарышқа ұшқан тұңғыш адам кім?',
        'Юрий Гагарин.',
      ],
    ];

    expected.forEach(([id, question, answer], idx) => {
      const item = worldHistory[idx];
      expect(item.id).toBe(id);
      expect(item.question).toBe(question);
      expect(item.answer).toBe(answer);
      expect(item.points).toBe(10);
      expect(item.hint.trim().length).toBeGreaterThan(0);
      expect(item.answer.toLowerCase()).not.toMatch(/^(иә|жоқ)\b/);
    });
  });

  it('keeps all other 40 questions untouched', () => {
    const others = INITIAL_QUESTIONS.filter(
      (q) => q.category !== 'world-history',
    );
    expect(others).toHaveLength(40);
    expect(others.find((q) => q.id === 'G01')?.answer).toBe('Экватор.');
    expect(others.find((q) => q.id === 'G10')?.answer).toBe('Климат.');
    expect(others.find((q) => q.id === 'H01')?.answer).toBe('Қазақ хандығының.');
    expect(others.find((q) => q.id === 'H10')?.answer).toBe('Тоқтар Әубәкіров.');
    expect(others.find((q) => q.id === 'L01')?.answer).toBe('Конституция.');
    expect(others.find((q) => q.id === 'L10')?.answer).toBe('Чек немесе фискалдық чек.');
    expect(others.find((q) => q.id === 'A01')?.answer).toBe(
      'Қазақстан Республикасының Мемлекеттік туында.',
    );
    expect(others.find((q) => q.id === 'A10')?.answer).toBe('35 жылдығы.');
  });

  it('migrates version 1 saved state to version 2 without losing scores or other 40 questions', () => {
    const base = startTestGame('topics');
    const oldV1State = {
      ...base,
      version: 1,
      teams: base.teams.map((t, idx) =>
        idx === 0 ? { ...t, score: 20 } : t,
      ),
      usedQuestionIds: ['G01', 'A01'],
      questions: base.questions.map((q) =>
        q.id === 'W01'
          ? {
              ...q,
              hint: '1789 · БАСТИЛИЯ',
              question: 'Old W01',
              answer: 'Франция.',
            }
          : q,
      ),
    };

    const migrated = migrateGameState(oldV1State);
    expect(migrated.version).toBe(CURRENT_STATE_VERSION);
    expect(migrated.teams[0].score).toBe(20);
    expect(migrated.usedQuestionIds).toEqual(['G01', 'A01']);
    expect(migrated.questions.find((q) => q.id === 'W01')?.answer).toBe(
      'Христофор Колумб.',
    );
    expect(migrated.questions.find((q) => q.id === 'W02')?.answer).toBe(
      'Васко да Гама.',
    );
    expect(migrated.questions.find((q) => q.id === 'A01')?.answer).toBe(
      'Қазақстан Республикасының Мемлекеттік туында.',
    );
  });

  it('keeps answers hidden for updated world-history cards until host reveals', () => {
    let state = startTestGame('topics');
    state = gameReducer(state, { type: 'OPEN_QUESTION', questionId: 'W02' });
    expect(state.activeQuestionId).toBe('W02');
    expect(state.isAnswerRevealed).toBe(false);

    state = gameReducer(state, { type: 'REVEAL_ANSWER' });
    expect(state.isAnswerRevealed).toBe(true);
  });

  it('supports dynamic 2 to 12 teams with 2 default teams and team emblems', () => {
    const initial = createInitialGameState();
    expect(DEFAULT_TEAM_COUNT).toBe(2);
    expect(MAX_TEAMS).toBe(12);
    expect(initial.teams).toHaveLength(2);

    const twelve = createInitialTeams(12);
    expect(twelve).toHaveLength(12);
    for (const team of twelve) {
      expect(team.name.trim().length).toBeGreaterThan(0);
      expect(team.emblem).toBeTruthy();
    }

    const updated = gameReducer(initial, {
      type: 'UPDATE_TEAMS',
      teams: twelve,
    });
    expect(updated.teams).toHaveLength(12);
  });
});
