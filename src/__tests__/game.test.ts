import { describe, expect, it } from 'vitest';
import {
  CATEGORIES,
  CURRENT_STATE_VERSION,
  DEFAULT_TEAM_COUNT,
  MAX_TEAMS,
  UPDATED_V3_QUESTION_IDS,
  UPDATED_V4_QUESTION_IDS,
  validateQuestionBank,
} from '../data/questions';
import {
  createInitialGameState,
  createInitialTeams,
  gameReducer,
} from '../store/gameReducer';
import { computeGameStats, computeRankings } from '../utils/shuffle';
import { migrateGameState } from '../utils/storage';
import { parseVideoInputUrl } from '../utils/video';
import bank from '../data/questionsBank.json';
import type { CategoryId, GameState, Question } from '../types/game';

const INITIAL_QUESTIONS = bank.map((q) => ({
  ...q,
  type: q.type === 'video' ? 'video' : 'text',
})) as Question[];

function startTestGame(mode: 'topics' | 'brainring' = 'topics') {
  const initial = createInitialGameState(INITIAL_QUESTIONS);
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

describe('Updated «Дүниежүзі тарихы» and saved games', () => {
  it('contains 10 world-history questions with 10 points, hints, and no yes/no answers', () => {
    const worldHistory = INITIAL_QUESTIONS.filter(
      (q) => q.category === 'world-history',
    );
    expect(worldHistory).toHaveLength(10);
    expect(worldHistory.map((q) => q.id)).toEqual([
      'W01',
      'W02',
      'W03',
      'W05',
      'W06',
      'W07',
      'W08',
      'W09',
      'W10',
      'A05',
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
      [
        'A05',
        '2017 жылы Астанада өткен халықаралық көрме қалай аталды?',
        'EXPO-2017.',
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

  it('keeps all other 40 questions untouched (except targeted v3 updates)', () => {
    const others = INITIAL_QUESTIONS.filter(
      (q) => q.category !== 'world-history',
    );
    expect(others).toHaveLength(40);
    expect(others.find((q) => q.id === 'G01')?.answer).toBe('Экватор.');
    expect(others.find((q) => q.id === 'G10')?.answer).toBe('Климат.');
    expect(others.find((q) => q.id === 'H01')?.answer).toBe('Қазақ хандығының.');
    expect(others.find((q) => q.id === 'H10')?.answer).toBe('Тоқтар Әубәкіров.');
    expect(others.find((q) => q.id === 'L01')?.answer).toBe('15 наурыз 2026 жыл.');
    expect(others.find((q) => q.id === 'L10')?.answer).toBe('Чек немесе фискалдық чек.');
    expect(others.find((q) => q.id === 'A01')?.answer).toBe(
      'Ертіс пен Үлбі.',
    );
    expect(others.find((q) => q.id === 'A10')?.answer).toBe('Яков Ушанов.');
  });

  it('migrates version 1 saved state to latest version without losing scores or untouched questions', () => {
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

    const migrated = migrateGameState(oldV1State, INITIAL_QUESTIONS);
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
      'Ертіс пен Үлбі.',
    );
    expect(migrated.questions.find((q) => q.id === 'G01')?.answer).toBe(
      'Экватор.',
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
    const initial = createInitialGameState(INITIAL_QUESTIONS);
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

describe('Targeted 6-Question Update & Category 5 Title (v3)', () => {
  it('keeps all 50 questions (10 per category), 10 points each, and renames category 5 display title while keeping ID', () => {
    expect(INITIAL_QUESTIONS).toHaveLength(50);
    expect(CATEGORIES).toHaveLength(5);

    const cat5 = CATEGORIES[4];
    expect(cat5.id).toBe('independent-kazakhstan');
    expect(cat5.title).toBe('ТӘУЕЛСІЗ ҚАЗАҚСТАН ЖӘНЕ ТУҒАН ӨЛКЕ');
    expect(cat5.order).toBe(5);

    for (const cat of CATEGORIES) {
      expect(INITIAL_QUESTIONS.filter((q) => q.category === cat.id)).toHaveLength(
        10,
      );
    }
    expect(INITIAL_QUESTIONS.every((q) => q.points === 10)).toBe(true);
  });

  it('contains exact updated text, hints, answers, and explanation for L01, L03, A01, A08, A09, A10', () => {
    const byId = new Map(INITIAL_QUESTIONS.map((q) => [q.id, q]));

    expect(byId.get('L01')).toMatchObject({
      id: 'L01',
      category: 'law',
      hint: '2026 · ЖАҢА КОНСТИТУЦИЯ',
      question:
        '2026 жылы Қазақстанның жаңа Конституциясы қай күні қабылданды?',
      answer: '15 наурыз 2026 жыл.',
      points: 10,
    });

    expect(byId.get('L03')).toMatchObject({
      id: 'L03',
      category: 'law',
      hint: 'ПРЕЗИДЕНТ · ӨКІЛЕТТІК МЕРЗІМІ',
      question:
        'Қазақстан Республикасының Президенті неше жыл мерзімге сайланады?',
      answer: '7 жыл.',
      points: 10,
    });

    expect(byId.get('A01')).toMatchObject({
      id: 'A01',
      category: 'independent-kazakhstan',
      type: 'text',
      hint: 'ТУҒАН ӨЛКЕ · ӨСКЕМЕН',
      question:
        'Өскемен қаласы қай екі өзеннің тоғысқан жерінде орналасқан?',
      answer: 'Ертіс пен Үлбі.',
      points: 10,
    });

    expect(byId.get('A08')).toMatchObject({
      id: 'A08',
      category: 'kazakhstan-history',
      hint: 'ӨСКЕМЕН · КЕРЕЙ · ЖӘНІБЕК · ҮШ БИ',
      question:
        'Өскеменде Керей мен Жәнібек хандар және үш бидің мүсіндері орналасқан монумент қалай аталады?',
      answer: 'Тәуелсіздік монументі.',
      points: 10,
    });

    expect(byId.get('A09')).toMatchObject({
      id: 'A09',
      category: 'independent-kazakhstan',
      hint: 'КШТ · ӨТЕПОВ · ЖАСТАР',
      question:
        'Өскеменнің КШТ ықшамауданындағы Өтепов пен Жастар көшелерінің қиылысында қай жазушының ескерткіші орналасқан?',
      answer: 'Оралхан Бөкей.',
      points: 10,
    });

    expect(byId.get('A10')).toMatchObject({
      id: 'A10',
      category: 'independent-kazakhstan',
      hint: 'ӨСКЕМЕН · УШАНОВ АЛАҢЫ',
      question:
        'Өскемен қаласындағы Ушанов алаңында кімнің құрметіне ескерткіш орнатылған?',
      answer: 'Яков Ушанов.',
      points: 10,
    });
  });

  it('keeps all other 44 questions unchanged', () => {
    const byId = new Map(INITIAL_QUESTIONS.map((q) => [q.id, q]));
    const updatedSet = new Set<string>(UPDATED_V3_QUESTION_IDS);
    const untouched = INITIAL_QUESTIONS.filter((q) => !updatedSet.has(q.id));
    expect(untouched).toHaveLength(44);

    expect(byId.get('L02')?.answer).toBe('Қазақ тілі.');
    expect(byId.get('L04')?.answer).toBe('Референдум.');
    expect(byId.get('L09')?.answer).toBe('Полиция.');
    expect(byId.get('A02')?.answer).toBe('Иманбек Зейкенов.');
    expect(byId.get('A03')?.answer).toBe('Димаш Құдайберген.');
    expect(byId.get('A04')?.answer).toBe('«Реал Мадрид».');
    expect(byId.get('A05')?.answer).toBe('EXPO-2017.');
    expect(byId.get('A06')?.answer).toBe('Елдос Сметов.');
    expect(byId.get('A07')?.answer).toBe('Елена Рыбакина.');
  });

  it('migrates v2 saved state to v3 updating only the 6 questions while preserving scores and history', () => {
    const base = startTestGame('topics');
    const oldV2State = {
      ...base,
      version: 2,
      teams: base.teams.map((t, idx) =>
        idx === 0 ? { ...t, score: 30 } : t,
      ),
      usedQuestionIds: ['W01', 'L02', 'A02'],
      questions: base.questions.map((q) =>
        q.id === 'L01'
          ? {
              ...q,
              hint: 'АТА ЗАҢ',
              question: 'Қазақстанның Ата Заңы қалай аталады?',
              answer: 'Конституция.',
            }
          : q.id === 'A08'
            ? {
                ...q,
                hint: '1993 · ШЕТЕЛДЕ БІЛІМ АЛУ',
                question: 'Old A08',
                answer: '«Болашақ».',
              }
            : q,
      ),
    };

    const migrated = migrateGameState(oldV2State, INITIAL_QUESTIONS);
    expect(migrated.version).toBe(CURRENT_STATE_VERSION);
    expect(migrated.teams[0].score).toBe(30);
    expect(migrated.usedQuestionIds).toEqual(['W01', 'L02', 'A02']);
    expect(migrated.questions.find((q) => q.id === 'L01')?.answer).toBe(
      '15 наурыз 2026 жыл.',
    );
    expect(migrated.questions.find((q) => q.id === 'A08')?.answer).toBe(
      'Тәуелсіздік монументі.',
    );
    expect(migrated.questions.find((q) => q.id === 'A01')?.answer).toBe(
      'Ертіс пен Үлбі.',
    );
    expect(migrated.questions.find((q) => q.id === 'L02')?.answer).toBe(
      'Қазақ тілі.',
    );
  });

  it('preserves optional explanation and answerImage in validateQuestionBank', () => {
    const sample = INITIAL_QUESTIONS.map((q) =>
      q.id === 'A08'
        ? {
            ...q,
            explanation: 'Тест түсіндірмесі.',
            answerImage: {
              src: '/monuments/tauelsizdik.jpg',
              alt: 'Тәуелсіздік монументі',
              caption: 'Өскемен қаласы',
            },
          }
        : q,
    );
    const res = validateQuestionBank(sample);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.questions.find((q) => q.id === 'W04')?.type).toBe('video');
      expect(res.questions.find((q) => q.id === 'A08')?.explanation).toBe(
        'Тест түсіндірмесі.',
      );
      expect(res.questions.find((q) => q.id === 'A08')?.answerImage?.src).toBe(
        '/monuments/tauelsizdik.jpg',
      );
    }
  });
});

describe('Targeted Cinema, Local Oskemen & Video Questions', () => {
  it('keeps all 50 questions (10 per category, 10 points each) and updates W04, H02, A01 accurately', () => {
    expect(INITIAL_QUESTIONS).toHaveLength(50);
    expect(INITIAL_QUESTIONS.every((q) => q.points === 10)).toBe(true);
    for (const cat of CATEGORIES) {
      expect(INITIAL_QUESTIONS.filter((q) => q.category === cat.id)).toHaveLength(
        10,
      );
    }

    const byId = new Map(INITIAL_QUESTIONS.map((q) => [q.id, q]));

    expect(byId.get('W04')).toMatchObject({
      id: 'W04',
      category: 'independent-kazakhstan',
      type: 'video',
      hint: 'КИНО · ЗЕЙІНДІЛІК',
      question:
        '«Джокер» фильміндегі баспалдақта билейтін көріністе кейіпкердің шұлығы қандай түсті?',
      answer: 'Ақ түсті.',
      points: 10,
    });
    expect(byId.get('W04')?.video).toMatchObject({
      sourceKind: 'embed',
      src: 'https://www.youtube.com/watch?v=Tl5zk46i0Bs',
      startSeconds: 25,
      endSeconds: 37,
      ready: true,
    });

    expect(byId.get('H02')).toMatchObject({
      id: 'H02',
      category: 'independent-kazakhstan',
      type: 'video',
      hint: 'ҚАЗАҚ КИНОСЫ · 1963',
      question: '«Менің атым Қожа» фильміндегі Қожаның анасының есімі кім?',
      answer: 'Миллат.',
      video: {
        sourceKind: 'embed',
        src: 'https://www.youtube.com/watch?v=yQa1xX0FKPs',
        startSeconds: 4272,
        endSeconds: 4288,
        ready: true,
      },
      points: 10,
    });

    expect(byId.get('A01')).toMatchObject({
      id: 'A01',
      category: 'independent-kazakhstan',
      type: 'text',
      hint: 'ТУҒАН ӨЛКЕ · ӨСКЕМЕН',
      question:
        'Өскемен қаласы қай екі өзеннің тоғысқан жерінде орналасқан?',
      answer: 'Ертіс пен Үлбі.',
      points: 10,
    });
  });

  it('keeps all other 47 questions untouched in v4', () => {
    const v4Set = new Set<string>(UPDATED_V4_QUESTION_IDS);
    const untouched = INITIAL_QUESTIONS.filter((q) => !v4Set.has(q.id));
    expect(untouched).toHaveLength(47);

    const byId = new Map(INITIAL_QUESTIONS.map((q) => [q.id, q]));
    expect(byId.get('W03')?.answer).toBe('Фернан Магеллан.');
    expect(byId.get('H01')?.answer).toBe('Қазақ хандығының.');
    expect(byId.get('H03')?.answer).toBe('Ыбырай Алтынсарин.');
    expect(byId.get('L01')?.answer).toBe('15 наурыз 2026 жыл.');
    expect(byId.get('L03')?.answer).toBe('7 жыл.');
    expect(byId.get('A08')?.answer).toBe('Тәуелсіздік монументі.');
    expect(byId.get('A09')?.answer).toBe('Оралхан Бөкей.');
    expect(byId.get('A10')?.answer).toBe('Яков Ушанов.');
  });

  it('parses YouTube, Vimeo, and organizer media file URLs while rejecting unsafe schemes', () => {
    const yt = parseVideoInputUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(yt.valid).toBe(true);
    if (yt.valid) {
      expect(yt.sourceKind).toBe('embed');
      expect(yt.provider).toBe('youtube');
      expect(yt.normalizedSrc).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
    }

    const ytShort = parseVideoInputUrl('https://youtu.be/dQw4w9WgXcQ?t=25s&end=37');
    expect(ytShort).toMatchObject({ valid: true, startSeconds: 25, endSeconds: 37 });

    const vimeo = parseVideoInputUrl('https://vimeo.com/123456789');
    expect(vimeo.valid).toBe(true);
    if (vimeo.valid) {
      expect(vimeo.sourceKind).toBe('embed');
      expect(vimeo.provider).toBe('vimeo');
    }

    const fileUrl = parseVideoInputUrl('/videos/joker-stairs.mp4');
    expect(fileUrl.valid).toBe(true);
    if (fileUrl.valid) {
      expect(fileUrl.sourceKind).toBe('file');
      expect(fileUrl.normalizedSrc).toBe('/videos/joker-stairs.mp4');
    }

    const bad = parseVideoInputUrl('javascript:alert(1)');
    expect(bad.valid).toBe(false);
  });

  it('manages local video question lifecycle (video stage -> play -> pause -> seek -> show_question -> update media)', () => {
    let state = startTestGame('topics');

    state = gameReducer(state, { type: 'OPEN_QUESTION', questionId: 'W04' });
    expect(state.activeQuestionId).toBe('W04');
    expect(state.videoPlayback.stage).toBe('video');
    expect(state.videoPlayback.isPlaying).toBe(false);

    state = gameReducer(state, { type: 'VIDEO_CONTROL', action: 'play', positionSec: 2 });
    expect(state.videoPlayback.isPlaying).toBe(true);
    expect(state.videoPlayback.positionSec).toBe(2);

    state = gameReducer(state, { type: 'VIDEO_CONTROL', action: 'seek', positionSec: 7.5 });
    expect(state.videoPlayback.positionSec).toBe(7.5);

    state = gameReducer(state, { type: 'VIDEO_CONTROL', action: 'pause', positionSec: 8 });
    expect(state.videoPlayback.isPlaying).toBe(false);
    expect(state.videoPlayback.positionSec).toBe(8);

    state = gameReducer(state, { type: 'VIDEO_CONTROL', action: 'show_question' });
    expect(state.videoPlayback.stage).toBe('question');
    expect(state.isAnswerRevealed).toBe(false);

    state = gameReducer(state, {
      type: 'UPDATE_QUESTION_MEDIA',
      questionId: 'W04',
      patch: {
        video: {
          sourceKind: 'file',
          src: '/api/media/clip.mp4',
          ready: true,
        },
      },
    });
    expect(state.questions.find((q) => q.id === 'W04')?.video?.src).toBe(
      '/api/media/clip.mp4',
    );
  });

  it('migrates v3 saved state updating W04, H02, A01 without resetting scores or history', () => {
    const base = startTestGame('topics');
    const oldV3State = {
      ...base,
      version: 3,
      teams: base.teams.map((t, idx) =>
        idx === 0 ? { ...t, score: 40 } : t,
      ),
      usedQuestionIds: ['W01', 'A08'],
      questions: base.questions.map((q) =>
        q.id === 'H02'
          ? {
              ...q,
              hint: '45 ҚАРА СӨЗ',
              question: 'Old H02',
              answer: 'Абай Құнанбайұлы.',
            }
          : q.id === 'A01'
            ? {
                ...q,
                hint: '32 ШАПАҚ',
                question: 'Old A01',
                answer: 'Күн сәулесі.',
                explanation: 'Old explanation',
              }
            : q,
      ),
    };

    const migrated = migrateGameState(oldV3State, INITIAL_QUESTIONS);
    expect(migrated.version).toBe(CURRENT_STATE_VERSION);
    expect(migrated.teams[0].score).toBe(40);
    expect(migrated.usedQuestionIds).toEqual(['W01', 'A08']);
    expect(migrated.questions.find((q) => q.id === 'W04')?.type).toBe('video');
    expect(migrated.questions.find((q) => q.id === 'H02')?.answer).toBe('Миллат.');
    expect(migrated.questions.find((q) => q.id === 'A01')?.answer).toBe(
      'Ертіс пен Үлбі.',
    );
    expect(migrated.questions.find((q) => q.id === 'A08')?.answer).toBe(
      'Тәуелсіздік монументі.',
    );
  });

  it('fills the missing H02 video in v5 saves and preserves an organizer clip', () => {
    const base = startTestGame('topics');
    const restoreWithClip = (src: string) => migrateGameState({
      ...base,
      version: 5,
      questions: base.questions.map((q) => q.id === 'H02'
        ? { ...q, video: { sourceKind: 'file', src } }
        : q),
    }, INITIAL_QUESTIONS).questions.find((q) => q.id === 'H02')?.video;

    expect(restoreWithClip('')).toEqual(INITIAL_QUESTIONS.find((q) => q.id === 'H02')?.video);
    expect(restoreWithClip('/videos/kazakhfilm.mp4')).toEqual({ sourceKind: 'file', src: '/videos/kazakhfilm.mp4' });
  });

  it('updates the old board and both missing clips in offline saves without a server bank', () => {
    const base = startTestGame('topics');
    const previousCategories = new Map<string, CategoryId>([
      ['W04', 'world-history'],
      ['H02', 'kazakhstan-history'],
      ['A05', 'independent-kazakhstan'],
      ['A08', 'independent-kazakhstan'],
    ]);
    const oldSave: GameState = {
      ...base,
      version: 4,
      usedQuestionIds: ['A08'],
      questions: base.questions.map((q) => {
        const category = previousCategories.get(q.id) ?? q.category;
        return q.id === 'W04' || q.id === 'H02' ? { ...q, category, type: 'text', video: undefined } : { ...q, category };
      }),
    };
    const restored = migrateGameState(oldSave);
    for (const id of previousCategories.keys()) {
      expect(restored.questions.find((q) => q.id === id)).toEqual(INITIAL_QUESTIONS.find((q) => q.id === id));
    }
    expect(restored.usedQuestionIds).toEqual(['A08']);
  });
});
