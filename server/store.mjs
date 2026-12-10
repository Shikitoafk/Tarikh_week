import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const QUESTIONS_BANK_URL = new URL(
  '../src/data/questionsBank.json',
  import.meta.url,
);
const DEFAULT_QUESTIONS = JSON.parse(
  fs.readFileSync(process.env.ZERDE_QUESTION_BANK_PATH?.trim() || QUESTIONS_BANK_URL, 'utf8'),
);
if (
  !Array.isArray(DEFAULT_QUESTIONS) || DEFAULT_QUESTIONS.length !== 50 ||
  new Set(DEFAULT_QUESTIONS.map((q) => q?.id)).size !== 50 ||
  DEFAULT_QUESTIONS.some((q) => !q?.id || !q.question?.trim() || !q.answer?.trim() || q.points !== 10)
) throw new Error('The question bank must contain 50 unique questions with answers worth 10 points each.');

export const BANK_VERSION = 7;
const DEFAULT_QUESTION_BY_ID = new Map(DEFAULT_QUESTIONS.map((q) => [q.id, q]));
const QUESTION_CATEGORY_MOVES = JSON.parse(
  fs.readFileSync(new URL('../src/data/questionCategoryMoves.json', import.meta.url), 'utf8'),
);
const V3_UPDATED_IDS = new Set(['L01', 'L03', 'A01', 'A08', 'A09', 'A10']);
const V4_UPDATED_IDS = new Set(['W04', 'H02', 'A01']);
const V5_VIDEO_UPDATED_IDS = new Set(['W04', 'H02']);

function createIdleVideoState() {
  return {
    stage: 'question',
    isPlaying: false,
    positionSec: 0,
    startedAt: null,
    syncSeq: 0,
  };
}

function createInitialVideoState(qState) {
  if (qState?.type === 'video') {
    return {
      stage: 'video',
      isPlaying: false,
      positionSec: Math.max(0, Number(qState.video?.startSeconds) || 0),
      startedAt: null,
      syncSeq: 1,
    };
  }
  return createIdleVideoState();
}

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 12;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function makeToken() {
  return crypto.randomBytes(24).toString('hex');
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

export class ZerdeRoomStore {
  getOrganizerQuestionBank() {
    return DEFAULT_QUESTIONS;
  }

  constructor({
    persistPath = null,
    joinRateLimit = 45,
    invalidCodeRateLimit = 12,
  } = {}) {
    this.persistPath = persistPath;
    this.joinRateLimit = joinRateLimit;
    this.invalidCodeRateLimit = invalidCodeRateLimit;
    this.rooms = new Map(); // roomId -> room
    this.codeToRoomId = new Map(); // code -> roomId
    this.tokens = new Map(); // token -> { roomId, participantId, role }
    this.rateLimits = new Map(); // bucket -> timestamps[]

    if (this.persistPath) {
      this.loadFromDisk();
    }
  }

  readSnapshotFile(filePath) {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.rooms)) return null;
    return parsed;
  }

  loadFromDisk() {
    const candidates = [this.persistPath, `${this.persistPath}.bak`];
    for (const candidate of candidates) {
      try {
        const parsed = this.readSnapshotFile(candidate);
        if (!parsed) continue;

        for (const roomRecord of parsed.rooms) {
          if (!roomRecord?.room || roomRecord.room.status === 'closed') continue;
          for (const p of roomRecord.participants ?? []) {
            p.isOnline = false;
          }
          if (!roomRecord.secretMeta || typeof roomRecord.secretMeta !== 'object') {
            roomRecord.secretMeta = {};
          }
          if (!roomRecord.session.video) {
            const activeQ = (roomRecord.questionStates ?? []).find(
              (q) => q.id === roomRecord.session?.activeQuestionId,
            );
            roomRecord.session.video = createInitialVideoState(activeQ);
          }
          for (const q of roomRecord.questionStates ?? []) {
            if (!q.type) {
              q.type = 'text';
            }
            if (q.video === undefined) {
              q.video = null;
            }
            if (!roomRecord.secretMeta[q.id]) {
              const fresh = DEFAULT_QUESTION_BY_ID.get(q.id);
              if (fresh && fresh.question === q.question) {
                roomRecord.secretMeta[q.id] = {
                  explanation: fresh.explanation ?? null,
                  answerImage: fresh.answerImage ?? null,
                };
              }
            }
          }
          const loadedVersion = roomRecord.bankVersion ?? 1;
          if (loadedVersion < BANK_VERSION) {
            const activeQId = roomRecord.session?.activeQuestionId ?? null;
            const upgradeIds = new Set();
            if (loadedVersion < 3) {
              for (const id of V3_UPDATED_IDS) upgradeIds.add(id);
            }
            if (loadedVersion < 4) {
              for (const id of V4_UPDATED_IDS) upgradeIds.add(id);
            }
            for (const q of roomRecord.questionStates ?? []) {
              const fresh = DEFAULT_QUESTION_BY_ID.get(q.id);
              const move = QUESTION_CATEGORY_MOVES[q.id];
              if (move && q.category === move.from && fresh?.category === move.to) {
                q.category = move.to;
              }
              const getsDefaultVideo = q.id === 'H02' || (loadedVersion < 5 && V5_VIDEO_UPDATED_IDS.has(q.id));
              if (getsDefaultVideo && fresh?.type === 'video' &&
                !q.isUsed && activeQId !== q.id && !q.video?.src &&
                q.question === fresh.question && roomRecord.secretBank[q.id] === fresh.answer) {
                q.type = fresh.type;
                q.video = fresh.video ? { ...fresh.video } : null;
              }
              if (
                upgradeIds.has(q.id) &&
                !q.isUsed &&
                activeQId !== q.id
              ) {
                if (fresh) {
                  q.type = fresh.type === 'video' ? 'video' : 'text';
                  q.hint = fresh.hint;
                  q.question = fresh.question;
                  q.video = fresh.video ? { ...fresh.video } : null;
                  q.isAnswerRevealed = false;
                  q.revealedAnswer = null;
                  q.revealedExplanation = null;
                  q.revealedImage = null;
                  roomRecord.secretBank[q.id] = fresh.answer;
                  roomRecord.secretMeta[q.id] = {
                    explanation: fresh.explanation ?? null,
                    answerImage: fresh.answerImage ?? null,
                  };
                }
              }
            }
            roomRecord.bankVersion = BANK_VERSION;
          }
          this.rooms.set(roomRecord.room.id, roomRecord);
          this.codeToRoomId.set(roomRecord.room.code, roomRecord.room.id);
          this.syncDynamicTimers(roomRecord);
        }

        if (Array.isArray(parsed.tokens)) {
          for (const [token, meta] of parsed.tokens) {
            if (meta && this.rooms.has(meta.roomId)) {
              this.tokens.set(token, meta);
            }
          }
        }
        return;
      } catch {
        // Try backup file if primary JSON was truncated or unreadable
      }
    }
  }

  scheduleSave() {
    // Immediate atomic persistence on every mutation so scores and rooms survive crashes
    this.flushToDisk();
  }

  flushToDisk() {
    if (!this.persistPath) return;
    const tmpPath = `${this.persistPath}.tmp`;
    const bakPath = `${this.persistPath}.bak`;
    try {
      const dir = path.dirname(this.persistPath);
      fs.mkdirSync(dir, { recursive: true });
      const payload = {
        rooms: Array.from(this.rooms.values()).filter(
          (r) => r.room.status !== 'closed',
        ),
        tokens: Array.from(this.tokens.entries()),
        savedAt: Date.now(),
      };
      const serialized = JSON.stringify(payload, null, 2);
      fs.writeFileSync(tmpPath, serialized, 'utf8');

      if (fs.existsSync(this.persistPath)) {
        try {
          fs.copyFileSync(this.persistPath, bakPath);
        } catch {
          // Best-effort backup copy
        }
      }

      try {
        fs.renameSync(tmpPath, this.persistPath);
      } catch {
        // Fallback for Windows file-lock contention
        fs.writeFileSync(this.persistPath, serialized, 'utf8');
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // Ignore temp cleanup
        }
      }
    } catch {
      // Ignore write failure when filesystem is read-only
    }
  }

  checkRateLimit(bucket, maxHits, windowMs) {
    const now = Date.now();
    const list = (this.rateLimits.get(bucket) ?? []).filter(
      (ts) => now - ts < windowMs,
    );
    if (list.length >= maxHits) {
      this.rateLimits.set(bucket, list);
      throw new ApiError(
        429,
        'RATE_LIMITED',
        'Тым көп әрекет жасалды. Бірнеше секунд күтіңіз.',
      );
    }
    list.push(now);
    this.rateLimits.set(bucket, list);
  }

  generateUniqueCode() {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const code = String(crypto.randomInt(100000, 1000000));
      const existingId = this.codeToRoomId.get(code);
      if (!existingId) return code;
      const existing = this.rooms.get(existingId);
      if (!existing || existing.room.status === 'closed') {
        return code;
      }
    }
    throw new ApiError(500, 'CODE_GEN_FAILED', 'Бөлме коды жасалмады.');
  }

  getRoomByCode(code) {
    const normalized = String(code ?? '').trim();
    const roomId = this.codeToRoomId.get(normalized);
    if (!roomId) {
      throw new ApiError(404, 'ROOM_NOT_FOUND', 'Мұндай бөлме табылмады.');
    }
    const record = this.rooms.get(roomId);
    if (!record || record.room.status === 'closed') {
      throw new ApiError(404, 'ROOM_CLOSED', 'Бұл ойын бөлмесі жабылған.');
    }
    this.syncDynamicTimers(record);
    return record;
  }

  requireAuth(token, code) {
    if (!token) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Авторизация токені жоқ.');
    }
    const meta = this.tokens.get(token);
    if (!meta) {
      throw new ApiError(401, 'INVALID_TOKEN', 'Сессия токені жарамсыз.');
    }
    const record = this.getRoomByCode(code);
    if (record.room.id !== meta.roomId) {
      throw new ApiError(
        403,
        'ROOM_ISOLATION',
        'Басқа бөлмеге кіруге тыйым салынған.',
      );
    }
    const participant = record.participants.find(
      (p) => p.id === meta.participantId,
    );
    if (!participant) {
      throw new ApiError(401, 'PARTICIPANT_NOT_FOUND', 'Қатысушы табылмады.');
    }
    return { record, participant, meta };
  }

  requireHost(token, code) {
    const { record, participant, meta } = this.requireAuth(token, code);
    if (participant.role !== 'HOST' || meta.role !== 'HOST') {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Тек жүргізушіге ғана рұқсат етілген.',
      );
    }
    return { record, participant };
  }

  syncDynamicTimers(record) {
    const now = Date.now();
    const { room, session } = record;

    if (
      room.status === 'countdown' &&
      session.countdownEndsAt !== null &&
      now >= session.countdownEndsAt
    ) {
      room.status = 'active';
      session.countdownEndsAt = null;
      if (room.mode === 'brainring' && !session.activeQuestionId) {
        session.activeQuestionId = session.brainRingQueue[0] ?? null;
      }
      this.scheduleSave();
    }

    if (session.timerIsRunning && session.timerStartedAt !== null) {
      const elapsedSec = Math.floor((now - session.timerStartedAt) / 1000);
      const currentRemaining = Math.max(0, session.timerRemaining - elapsedSec);
      if (currentRemaining === 0) {
        session.timerRemaining = 0;
        session.timerIsRunning = false;
        session.timerStartedAt = null;
        session.timerExpired = true;
        this.scheduleSave();
      }
    }
  }

  getComputedRemaining(session) {
    if (!session.timerIsRunning || session.timerStartedAt === null) {
      return session.timerRemaining;
    }
    const elapsedSec = Math.floor(
      (Date.now() - session.timerStartedAt) / 1000,
    );
    return Math.max(0, session.timerRemaining - elapsedSec);
  }

  createRoom(payload) {
    const now = Date.now();
    const teamsInput = Array.isArray(payload?.teams) ? payload.teams : [];
    if (teamsInput.length < MIN_TEAMS || teamsInput.length > MAX_TEAMS) {
      throw new ApiError(
        400,
        'INVALID_TEAM_COUNT',
        `Командалар саны ${MIN_TEAMS} мен ${MAX_TEAMS} аралығында болуы тиіс.`,
      );
    }

    const mode = payload.mode === 'brainring' ? 'brainring' : 'topics';
    const timerDuration = [30, 45, 60].includes(payload.timerDuration)
      ? payload.timerDuration
      : 45;
    const assignmentMode = payload.assignmentMode === 'host' ? 'host' : 'free';
    const allowLateJoin = payload.allowLateJoin !== false;
    const teamTargetSize = Math.max(
      1,
      Math.min(20, Number(payload.teamTargetSize) || 2),
    );

    const roomId = makeId('room');
    const code = this.generateUniqueCode();
    const hostId = makeId('part');
    const hostToken = makeToken();

    const teams = teamsInput.map((t, idx) => ({
      id: makeId('team'),
      name: String(t?.name ?? '').trim().slice(0, 32) || `${idx + 1}-команда`,
      color: String(t?.color ?? '#10C5C7'),
      emblem: String(t?.emblem ?? 'sun'),
      score: 0,
      sortOrder: idx + 1,
    }));

    const questionStates = DEFAULT_QUESTIONS.map((q) => ({
      id: q.id,
      category: q.category,
      type: q.type === 'video' ? 'video' : 'text',
      hint: q.hint,
      question: q.question,
      video: q.video ? { ...q.video } : null,
      points: 10,
      isUsed: false,
      isAnswerRevealed: false,
      revealedAnswer: null,
      revealedExplanation: null,
      revealedImage: null,
      awardedTeamId: null,
    }));

    const secretBank = Object.fromEntries(
      DEFAULT_QUESTIONS.map((q) => [q.id, q.answer]),
    );

    const secretMeta = Object.fromEntries(
      DEFAULT_QUESTIONS.map((q) => [
        q.id,
        {
          explanation: q.explanation ?? null,
          answerImage: q.answerImage ?? null,
        },
      ]),
    );

    const brainRingQueue = shuffleArray(DEFAULT_QUESTIONS.map((q) => q.id));

    const record = {
      bankVersion: BANK_VERSION,
      room: {
        id: roomId,
        code,
        status: 'lobby',
        mode,
        joinOpen: true,
        allowLateJoin,
        assignmentMode,
        teamTargetSize,
        timerDuration,
        roundNumber: 1,
        createdAt: now,
      },
      session: {
        mode,
        roundNumber: 1,
        activeQuestionId: null,
        brainRingQueue,
        brainRingIndex: 0,
        countdownEndsAt: null,
        timerDuration,
        timerRemaining: timerDuration,
        timerIsRunning: false,
        timerStartedAt: null,
        timerExpired: false,
        buzzerOpen: false,
        buzzedTeamId: null,
        buzzedParticipantId: null,
        eliminatedTeamIds: [],
        video: createIdleVideoState(),
      },
      teams,
      participants: [
        {
          id: hostId,
          roomId,
          name: String(payload.hostName || 'Жүргізуші').trim().slice(0, 32),
          role: 'HOST',
          teamId: null,
          isOnline: true,
          joinedAt: now,
          lastSeenAt: now,
        },
      ],
      questionStates,
      secretBank,
      secretMeta,
      answerBuzzes: [],
      scoreEvents: [],
    };

    this.rooms.set(roomId, record);
    this.codeToRoomId.set(code, roomId);
    this.tokens.set(hostToken, {
      roomId,
      participantId: hostId,
      role: 'HOST',
    });
    this.scheduleSave();

    return {
      credentials: {
        code,
        roomId,
        participantId: hostId,
        role: 'HOST',
        token: hostToken,
        name: record.participants[0].name,
      },
      snapshot: this.getSnapshot(record, 'HOST', hostId),
    };
  }

  previewRoom(code, ip = 'local') {
    this.checkRateLimit(`preview:${ip}`, this.joinRateLimit, 60_000);
    let record;
    try {
      record = this.getRoomByCode(code);
    } catch (err) {
      this.checkRateLimit(`invalid:${ip}`, this.invalidCodeRateLimit, 60_000);
      throw err;
    }
    const nonHostCount = record.participants.filter(
      (p) => p.role !== 'HOST',
    ).length;

    return {
      id: record.room.id,
      code: record.room.code,
      status: record.room.status,
      mode: record.room.mode,
      joinOpen: record.room.joinOpen,
      allowLateJoin: record.room.allowLateJoin,
      assignmentMode: record.room.assignmentMode,
      teamTargetSize: record.room.teamTargetSize,
      teams: record.teams.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        emblem: t.emblem,
        memberCount: record.participants.filter(
          (p) => p.role === 'PLAYER' && p.teamId === t.id,
        ).length,
      })),
      participantCount: nonHostCount,
    };
  }

  joinRoom(code, payload, ip = 'local') {
    this.checkRateLimit(`join:${ip}`, this.joinRateLimit, 60_000);
    let record;
    try {
      record = this.getRoomByCode(code);
    } catch (err) {
      this.checkRateLimit(`invalid:${ip}`, this.invalidCodeRateLimit, 60_000);
      throw err;
    }

    if (!record.room.joinOpen) {
      throw new ApiError(
        403,
        'JOIN_CLOSED',
        'Жүргізуші бөлмеге қосылуды уақытша жапты.',
      );
    }

    if (
      (record.room.status === 'active' || record.room.status === 'countdown') &&
      !record.room.allowLateJoin
    ) {
      throw new ApiError(
        403,
        'LATE_JOIN_DISABLED',
        'Ойын басталып кетті, жаңа қатысушылар қосыла алмайды.',
      );
    }

    const name = String(payload?.name ?? '').trim().slice(0, 32);
    if (!name) {
      throw new ApiError(400, 'INVALID_NAME', 'Атыңызды енгізіңіз.');
    }

    const role = payload?.role === 'SPECTATOR' ? 'SPECTATOR' : 'PLAYER';
    let teamId = null;

    if (
      role === 'PLAYER' &&
      record.room.assignmentMode === 'free' &&
      payload?.teamId
    ) {
      const targetTeam = record.teams.find((t) => t.id === payload.teamId);
      if (!targetTeam) {
        throw new ApiError(400, 'TEAM_NOT_FOUND', 'Таңдалған команда табылмады.');
      }
      teamId = targetTeam.id;
    }

    const now = Date.now();
    const participantId = makeId('part');
    const token = makeToken();

    const participant = {
      id: participantId,
      roomId: record.room.id,
      name,
      role,
      teamId,
      isOnline: true,
      joinedAt: now,
      lastSeenAt: now,
    };

    record.participants.push(participant);
    this.tokens.set(token, {
      roomId: record.room.id,
      participantId,
      role,
    });
    this.scheduleSave();

    return {
      credentials: {
        code: record.room.code,
        roomId: record.room.id,
        participantId,
        role,
        token,
        name,
      },
      snapshot: this.getSnapshot(record, role, participantId),
    };
  }

  selectTeam(token, code, teamId) {
    const { record, participant } = this.requireAuth(token, code);
    if (participant.role !== 'PLAYER') {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Тек ойыншылар команда таңдай алады.',
      );
    }
    if (record.room.assignmentMode !== 'free') {
      throw new ApiError(
        403,
        'HOST_ASSIGNMENT_ONLY',
        'Бұл ойында команданы жүргізуші тағайындайды.',
      );
    }
    const target = record.teams.find((t) => t.id === teamId);
    if (!target) {
      throw new ApiError(404, 'TEAM_NOT_FOUND', 'Команда табылмады.');
    }
    participant.teamId = target.id;
    participant.lastSeenAt = Date.now();
    this.scheduleSave();
    return record;
  }

  leaveRoom(token, code) {
    const { record, participant } = this.requireAuth(token, code);
    if (participant.role === 'HOST') return record;
    record.participants = record.participants.filter(
      (p) => p.id !== participant.id,
    );
    this.tokens.delete(token);
    this.scheduleSave();
    return record;
  }

  setPresence(token, isOnline) {
    const meta = this.tokens.get(token);
    if (!meta) return null;
    const record = this.rooms.get(meta.roomId);
    if (!record) return null;
    const participant = record.participants.find(
      (p) => p.id === meta.participantId,
    );
    if (!participant) return null;
    participant.isOnline = isOnline;
    participant.lastSeenAt = Date.now();
    return record;
  }

  // ATOMIC SERVER-SIDE FIRST-BUZZ LOCK
  submitBuzz(token, code, questionId) {
    const { record, participant } = this.requireAuth(token, code);
    if (participant.role !== 'PLAYER') {
      throw new ApiError(
        403,
        'FORBIDDEN',
        'Тек ойыншылар ғана жауап сигналын бере алады.',
      );
    }
    this.checkRateLimit(`buzz:${participant.id}`, 8, 10_000);

    if (!participant.teamId) {
      return {
        accepted: false,
        winnerTeamId: null,
        winnerTeamName: null,
        winnerParticipantName: null,
        reason: 'NO_TEAM',
      };
    }

    const { session } = record;
    this.syncDynamicTimers(record);
    if (!session.activeQuestionId || session.activeQuestionId !== questionId) {
      return {
        accepted: false,
        winnerTeamId: null,
        winnerTeamName: null,
        winnerParticipantName: null,
        reason: 'QUESTION_MISMATCH',
      };
    }

    const qState = record.questionStates.find((q) => q.id === questionId);
    if (!qState || qState.isUsed) {
      return {
        accepted: false,
        winnerTeamId: null,
        winnerTeamName: null,
        winnerParticipantName: null,
        reason: 'QUESTION_CLOSED',
      };
    }

    if (record.room.status !== 'active' || !session.buzzerOpen || session.timerExpired || session.video?.stage === 'video') {
      return {
        accepted: false,
        winnerTeamId: null,
        winnerTeamName: null,
        winnerParticipantName: null,
        reason: 'BUZZER_CLOSED',
      };
    }

    if (session.eliminatedTeamIds.includes(participant.teamId)) {
      return {
        accepted: false,
        winnerTeamId: null,
        winnerTeamName: null,
        winnerParticipantName: null,
        reason: 'TEAM_ELIMINATED',
      };
    }

    if (session.buzzedTeamId !== null) {
      const winnerTeam = record.teams.find(
        (t) => t.id === session.buzzedTeamId,
      );
      const winnerPart = record.participants.find(
        (p) => p.id === session.buzzedParticipantId,
      );
      return {
        accepted: false,
        winnerTeamId: session.buzzedTeamId,
        winnerTeamName: winnerTeam?.name ?? null,
        winnerParticipantName: winnerPart?.name ?? null,
        reason: 'ALREADY_BUZZED',
      };
    }

    // Lock winner atomically
    const myTeam = record.teams.find((t) => t.id === participant.teamId);
    session.buzzedTeamId = participant.teamId;
    session.buzzedParticipantId = participant.id;

    // Pause timer while team answers
    if (session.timerIsRunning) {
      session.timerRemaining = this.getComputedRemaining(session);
      session.timerIsRunning = false;
      session.timerStartedAt = null;
    }

    record.answerBuzzes.push({
      id: makeId('buzz'),
      roomId: record.room.id,
      questionId,
      teamId: participant.teamId,
      teamName: myTeam?.name ?? 'Команда',
      participantId: participant.id,
      participantName: participant.name,
      isWinner: true,
      outcome: 'pending',
      createdAt: Date.now(),
    });

    this.scheduleSave();

    return {
      accepted: true,
      winnerTeamId: participant.teamId,
      winnerTeamName: myTeam?.name ?? null,
      winnerParticipantName: participant.name,
    };
  }

  // HOST MUTATIONS (all strictly gated via requireHost)
  updateRoomSettings(token, code, patch) {
    const { record } = this.requireHost(token, code);
    if (typeof patch?.joinOpen === 'boolean') {
      record.room.joinOpen = patch.joinOpen;
    }
    if (typeof patch?.allowLateJoin === 'boolean') {
      record.room.allowLateJoin = patch.allowLateJoin;
    }
    if (patch?.assignmentMode === 'free' || patch?.assignmentMode === 'host') {
      record.room.assignmentMode = patch.assignmentMode;
    }
    if (typeof patch?.teamTargetSize === 'number') {
      record.room.teamTargetSize = Math.max(
        1,
        Math.min(20, patch.teamTargetSize),
      );
    }
    this.scheduleSave();
    return record;
  }

  addTeam(token, code, payload) {
    const { record } = this.requireHost(token, code);
    if (record.teams.length >= MAX_TEAMS) {
      throw new ApiError(
        400,
        'MAX_TEAMS_REACHED',
        `Ең көбі ${MAX_TEAMS} команда қосуға болады.`,
      );
    }
    const nextOrder = record.teams.length + 1;
    record.teams.push({
      id: makeId('team'),
      name:
        String(payload?.name ?? '').trim().slice(0, 32) ||
        `${nextOrder}-команда`,
      color: String(payload?.color ?? '#10C5C7'),
      emblem: String(payload?.emblem ?? 'sun'),
      score: 0,
      sortOrder: nextOrder,
    });
    this.scheduleSave();
    return record;
  }

  updateTeam(token, code, teamId, patch) {
    const { record } = this.requireHost(token, code);
    const team = record.teams.find((t) => t.id === teamId);
    if (!team) {
      throw new ApiError(404, 'TEAM_NOT_FOUND', 'Команда табылмады.');
    }
    if (typeof patch?.name === 'string' && patch.name.trim()) {
      team.name = patch.name.trim().slice(0, 32);
    }
    if (typeof patch?.color === 'string' && patch.color.trim()) {
      team.color = patch.color.trim();
    }
    if (typeof patch?.emblem === 'string' && patch.emblem.trim()) {
      team.emblem = patch.emblem.trim();
    }
    this.scheduleSave();
    return record;
  }

  removeTeam(token, code, teamId) {
    const { record } = this.requireHost(token, code);
    if (record.teams.length <= MIN_TEAMS) {
      throw new ApiError(
        400,
        'MIN_TEAMS_REQUIRED',
        `Кемінде ${MIN_TEAMS} команда болуы тиіс.`,
      );
    }
    const members = record.participants.filter(
      (p) => p.role === 'PLAYER' && p.teamId === teamId,
    );
    if (members.length > 0) {
      throw new ApiError(
        400,
        'TEAM_NOT_EMPTY',
        'Тек қатысушысы жоқ бос команданы өшіруге болады.',
      );
    }
    record.teams = record.teams.filter((t) => t.id !== teamId);
    this.scheduleSave();
    return record;
  }

  assignParticipantTeam(token, code, participantId, teamId) {
    const { record } = this.requireHost(token, code);
    const part = record.participants.find(
      (p) => p.id === participantId && p.role === 'PLAYER',
    );
    if (!part) {
      throw new ApiError(404, 'PARTICIPANT_NOT_FOUND', 'Қатысушы табылмады.');
    }
    if (teamId !== null && !record.teams.some((t) => t.id === teamId)) {
      throw new ApiError(404, 'TEAM_NOT_FOUND', 'Команда табылмады.');
    }
    part.teamId = teamId;
    this.scheduleSave();
    return record;
  }

  startGame(token, code) {
    const { record } = this.requireHost(token, code);
    const now = Date.now();
    record.room.status = 'countdown';
    record.session.countdownEndsAt = now + 3200;
    if (record.room.mode === 'brainring') {
      const firstId =
        record.session.brainRingQueue[record.session.brainRingIndex] ?? null;
      const firstQ = firstId
        ? record.questionStates.find((q) => q.id === firstId)
        : null;
      record.session.activeQuestionId = firstId;
      record.session.video = createInitialVideoState(firstQ);
      record.session.buzzerOpen = record.session.video.stage !== 'video';
    } else {
      record.session.activeQuestionId = null;
      record.session.buzzerOpen = false;
      record.session.video = createIdleVideoState();
    }
    this.scheduleSave();
    return record;
  }

  openQuestion(token, code, questionId) {
    const { record } = this.requireHost(token, code);
    if (record.room.status === 'finished') return record;
    const qState = record.questionStates.find((q) => q.id === questionId);
    if (!qState || qState.isUsed) {
      return record;
    }

    // Also finish countdown immediately if host opens a card right away
    if (record.room.status === 'countdown' || record.room.status === 'lobby') {
      record.room.status = 'active';
      record.session.countdownEndsAt = null;
    }

    record.session.activeQuestionId = questionId;
    record.session.video = createInitialVideoState(qState);
    record.session.timerRemaining = record.session.timerDuration;
    record.session.timerIsRunning = record.session.video.stage === 'question';
    record.session.timerStartedAt = record.session.timerIsRunning ? Date.now() : null;
    record.session.timerExpired = false;
    record.session.buzzerOpen = record.session.video.stage !== 'video';
    record.session.buzzedTeamId = null;
    record.session.buzzedParticipantId = null;
    record.session.eliminatedTeamIds = [];
    this.scheduleSave();
    return record;
  }

  closeQuestion(token, code) {
    const { record } = this.requireHost(token, code);
    if (record.room.mode !== 'topics') return record;
    record.session.activeQuestionId = null;
    record.session.timerIsRunning = false;
    record.session.timerStartedAt = null;
    record.session.timerRemaining = record.session.timerDuration;
    record.session.timerExpired = false;
    record.session.buzzerOpen = false;
    record.session.buzzedTeamId = null;
    record.session.buzzedParticipantId = null;
    record.session.eliminatedTeamIds = [];
    record.session.video = createIdleVideoState();
    this.scheduleSave();
    return record;
  }

  controlVideo(token, code, action, positionSec) {
    const { record } = this.requireHost(token, code);
    const { session } = record;
    const now = Date.now();
    const activeQ = session.activeQuestionId
      ? record.questionStates.find((q) => q.id === session.activeQuestionId)
      : null;

    if (!session.video) {
      session.video = createInitialVideoState(activeQ);
    }

    const seq = (session.video.syncSeq ?? 0) + 1;

    if (action === 'play') {
      const pos =
        typeof positionSec === 'number' && Number.isFinite(positionSec)
          ? Math.max(0, positionSec)
          : session.video.positionSec;
      session.video = {
        ...session.video,
        stage: 'video',
        isPlaying: true,
        positionSec: pos,
        startedAt: now,
        syncSeq: seq,
      };
    } else if (action === 'pause') {
      const computedPos =
        typeof positionSec === 'number' && Number.isFinite(positionSec)
          ? Math.max(0, positionSec)
          : session.video.isPlaying && session.video.startedAt !== null
            ? Math.max(
                0,
                session.video.positionSec +
                  (now - session.video.startedAt) / 1000,
              )
            : session.video.positionSec;
      session.video = {
        ...session.video,
        isPlaying: false,
        positionSec: computedPos,
        startedAt: null,
        syncSeq: seq,
      };
    } else if (action === 'seek') {
      session.video = {
        ...session.video,
        positionSec: Math.max(0, Number(positionSec) || 0),
        startedAt: session.video.isPlaying ? now : null,
        syncSeq: seq,
      };
    } else if (action === 'show_question') {
      if (!activeQ || activeQ.isUsed || session.video.stage !== 'video') return record;
      session.video = {
        ...session.video,
        stage: 'question',
        isPlaying: false,
        startedAt: null,
        syncSeq: seq,
      };
      if (activeQ && !activeQ.isUsed && !activeQ.isAnswerRevealed) {
        session.buzzerOpen = true;
        if (session.timerRemaining > 0 && !session.timerExpired) {
          session.timerIsRunning = true;
          session.timerStartedAt = now;
        }
      }
    } else if (action === 'show_video') {
      if (session.timerIsRunning) {
        session.timerRemaining = this.getComputedRemaining(session);
        session.timerIsRunning = false;
        session.timerStartedAt = null;
      }
      session.buzzerOpen = false;
      session.video = {
        stage: 'video',
        isPlaying: false,
        positionSec: Math.max(0, Number(activeQ?.video?.startSeconds) || 0),
        startedAt: null,
        syncSeq: seq,
      };
    }

    this.scheduleSave();
    return record;
  }

  updateQuestionMedia(token, code, questionId, patch) {
    const { record } = this.requireHost(token, code);
    const qState = record.questionStates.find((q) => q.id === questionId);
    if (!qState) {
      throw new ApiError(404, 'QUESTION_NOT_FOUND', 'Сұрақ табылмады.');
    }

    if (patch?.video === null) {
      qState.video = null;
      if (typeof patch.question === 'string' && patch.question.trim()) {
        qState.type = 'text';
        if (record.session.activeQuestionId === questionId) {
          record.session.video = createIdleVideoState();
          record.session.timerRemaining = record.session.timerDuration;
          record.session.timerStartedAt = Date.now();
          record.session.timerIsRunning = true;
          record.session.timerExpired = false;
          record.session.buzzerOpen = true;
        }
      }
    } else if (patch?.video && typeof patch.video === 'object') {
      qState.video = {
        sourceKind: patch.video.sourceKind === 'embed' ? 'embed' : 'file',
        src: String(patch.video.src ?? '').trim(),
        ...(typeof patch.video.startSeconds === 'number' &&
        Number.isFinite(patch.video.startSeconds)
          ? { startSeconds: Math.max(0, patch.video.startSeconds) }
          : {}),
        ...(typeof patch.video.endSeconds === 'number' &&
        Number.isFinite(patch.video.endSeconds)
          ? { endSeconds: Math.max(0, patch.video.endSeconds) }
          : {}),
        ...(typeof patch.video.title === 'string' && patch.video.title.trim()
          ? { title: patch.video.title.trim() }
          : {}),
        ready: Boolean(patch.video.ready ?? String(patch.video.src ?? '').trim()),
        ...(typeof patch.video.fallbackNote === 'string' &&
        patch.video.fallbackNote.trim()
          ? { fallbackNote: patch.video.fallbackNote.trim() }
          : {}),
      };
      if (record.session.activeQuestionId === questionId && record.session.video?.stage === 'video') {
        record.session.video = {
          ...createInitialVideoState(qState),
          syncSeq: record.session.video.syncSeq + 1,
        };
      }
    }

    if (typeof patch?.hint === 'string') {
      qState.hint = patch.hint.trim();
    }
    if (typeof patch?.question === 'string' && patch.question.trim()) {
      qState.question = patch.question.trim();
    }
    if (typeof patch?.answer === 'string' && patch.answer.trim()) {
      record.secretBank[questionId] = patch.answer.trim();
      if (qState.isAnswerRevealed) {
        qState.revealedAnswer = record.secretBank[questionId];
      }
    }

    this.scheduleSave();
    return record;
  }

  setBuzzerOpen(token, code, open) {
    const { record } = this.requireHost(token, code);
    record.session.buzzerOpen = Boolean(open);
    this.scheduleSave();
    return record;
  }

  controlTimer(token, code, action, duration) {
    const { record } = this.requireHost(token, code);
    const { session } = record;
    const now = Date.now();

    if (action === 'start') {
      const rem =
        session.timerRemaining <= 0
          ? session.timerDuration
          : this.getComputedRemaining(session);
      session.timerRemaining = rem;
      session.timerIsRunning = true;
      session.timerStartedAt = now;
      session.timerExpired = false;
    } else if (action === 'pause') {
      session.timerRemaining = this.getComputedRemaining(session);
      session.timerIsRunning = false;
      session.timerStartedAt = null;
      session.timerExpired = session.timerRemaining === 0;
    } else if (action === 'reset') {
      session.timerRemaining = session.timerDuration;
      session.timerIsRunning = false;
      session.timerStartedAt = null;
      session.timerExpired = false;
    } else if (
      action === 'set_duration' &&
      [30, 45, 60].includes(Number(duration))
    ) {
      session.timerDuration = Number(duration);
      record.room.timerDuration = Number(duration);
      if (!session.timerIsRunning) {
        session.timerRemaining = Number(duration);
        session.timerExpired = false;
      }
    }

    this.scheduleSave();
    return record;
  }

  revealAnswer(token, code) {
    const { record } = this.requireHost(token, code);
    const activeId = record.session.activeQuestionId;
    if (!activeId) return record;
    const qState = record.questionStates.find((q) => q.id === activeId);
    if (!qState) return record;

    qState.isAnswerRevealed = true;
    qState.revealedAnswer = record.secretBank[activeId] ?? null;
    qState.revealedExplanation =
      record.secretMeta?.[activeId]?.explanation ?? null;
    qState.revealedImage =
      record.secretMeta?.[activeId]?.answerImage ?? null;

    if (record.session.timerIsRunning) {
      record.session.timerRemaining = this.getComputedRemaining(record.session);
      record.session.timerIsRunning = false;
      record.session.timerStartedAt = null;
    }
    record.session.buzzerOpen = false;
    this.scheduleSave();
    return record;
  }

  hideAnswer(token, code) {
    const { record } = this.requireHost(token, code);
    const activeId = record.session.activeQuestionId;
    if (!activeId) return record;
    const qState = record.questionStates.find((q) => q.id === activeId);
    if (!qState) return record;
    qState.isAnswerRevealed = false;
    qState.revealedAnswer = null;
    qState.revealedExplanation = null;
    qState.revealedImage = null;
    this.scheduleSave();
    return record;
  }

  rejectBuzz(token, code) {
    const { record } = this.requireHost(token, code);
    const { session } = record;
    if (!session.buzzedTeamId) return record;

    if (!session.eliminatedTeamIds.includes(session.buzzedTeamId)) {
      session.eliminatedTeamIds.push(session.buzzedTeamId);
    }
    const lastBuzz = [...record.answerBuzzes]
      .reverse()
      .find(
        (b) =>
          b.questionId === session.activeQuestionId && b.isWinner === true,
      );
    if (lastBuzz) {
      lastBuzz.outcome = 'rejected';
      lastBuzz.isWinner = false;
    }

    session.buzzedTeamId = null;
    session.buzzedParticipantId = null;
    session.buzzerOpen = true;
    if (session.timerRemaining > 0) {
      session.timerIsRunning = true;
      session.timerStartedAt = Date.now();
    }
    this.scheduleSave();
    return record;
  }

  advanceBrainRing(record) {
    const { session, questionStates } = record;
    const usedSet = new Set(
      questionStates.filter((q) => q.isUsed).map((q) => q.id),
    );
    let nextQuestionId = null;
    let nextIdx = session.brainRingQueue.length;

    for (let i = session.brainRingIndex + 1; i < session.brainRingQueue.length; i += 1) {
      const candidate = session.brainRingQueue[i];
      if (!usedSet.has(candidate)) {
        nextQuestionId = candidate;
        nextIdx = i;
        break;
      }
    }

    session.brainRingIndex = nextIdx;
    session.activeQuestionId = nextQuestionId;
    const nextQ = nextQuestionId
      ? questionStates.find((q) => q.id === nextQuestionId)
      : null;
    session.video = createInitialVideoState(nextQ);
    session.buzzerOpen =
      Boolean(nextQuestionId) && session.video.stage !== 'video';
  }

  awardQuestion(token, code, teamId, expectedQuestionId) {
    const { record } = this.requireHost(token, code);
    const qId = record.session.activeQuestionId;
    if (!qId || qId !== expectedQuestionId) return record;

    const qState = record.questionStates.find((q) => q.id === qId);
    // Double-award guard
    if (!qState || qState.isUsed) return record;

    const team = record.teams.find((t) => t.id === teamId);
    if (!team) {
      throw new ApiError(404, 'TEAM_NOT_FOUND', 'Команда табылмады.');
    }

    const prevScores = Object.fromEntries(
      record.teams.map((t) => [t.id, t.score]),
    );
    const prevBrainRingIndex = record.session.brainRingIndex;

    team.score += 10;
    qState.isUsed = true;
    qState.awardedTeamId = team.id;

    const winningBuzz = [...record.answerBuzzes]
      .reverse()
      .find((b) => b.questionId === qId && b.isWinner);
    if (winningBuzz) {
      winningBuzz.outcome = 'accepted';
    }

    record.scoreEvents.push({
      id: makeId('score'),
      roomId: record.room.id,
      questionId: qId,
      teamId: team.id,
      delta: 10,
      eventType: 'question_award',
      note: `${qId}: «${team.name}» командасына +10 балл`,
      undoPayload: {
        previousTeamScores: prevScores,
        questionId: qId,
        previousBrainRingIndex:
          record.room.mode === 'brainring' ? prevBrainRingIndex : undefined,
      },
      createdAt: Date.now(),
    });

    if (record.room.mode === 'brainring') {
      this.advanceBrainRing(record);
    } else {
      record.session.activeQuestionId = null;
      record.session.buzzerOpen = false;
      record.session.video = createIdleVideoState();
    }

    record.session.buzzedTeamId = null;
    record.session.buzzedParticipantId = null;
    record.session.eliminatedTeamIds = [];
    record.session.timerRemaining = record.session.timerDuration;
    record.session.timerIsRunning = false;
    record.session.timerStartedAt = null;
    record.session.timerExpired = false;

    this.scheduleSave();
    return record;
  }

  finishQuestionNoPoints(token, code, expectedQuestionId) {
    const { record } = this.requireHost(token, code);
    const qId = record.session.activeQuestionId;
    if (!qId || qId !== expectedQuestionId) return record;

    const qState = record.questionStates.find((q) => q.id === qId);
    if (!qState || qState.isUsed) return record;

    const prevScores = Object.fromEntries(
      record.teams.map((t) => [t.id, t.score]),
    );
    const prevBrainRingIndex = record.session.brainRingIndex;

    qState.isUsed = true;
    qState.awardedTeamId = null;

    record.scoreEvents.push({
      id: makeId('score'),
      roomId: record.room.id,
      questionId: qId,
      teamId: null,
      delta: 0,
      eventType: 'question_no_points',
      note: `${qId}: баллсыз аяқталды`,
      undoPayload: {
        previousTeamScores: prevScores,
        questionId: qId,
        previousBrainRingIndex:
          record.room.mode === 'brainring' ? prevBrainRingIndex : undefined,
      },
      createdAt: Date.now(),
    });

    if (record.room.mode === 'brainring') {
      this.advanceBrainRing(record);
    } else {
      record.session.activeQuestionId = null;
      record.session.buzzerOpen = false;
      record.session.video = createIdleVideoState();
    }

    record.session.buzzedTeamId = null;
    record.session.buzzedParticipantId = null;
    record.session.eliminatedTeamIds = [];
    record.session.timerRemaining = record.session.timerDuration;
    record.session.timerIsRunning = false;
    record.session.timerStartedAt = null;
    record.session.timerExpired = false;

    this.scheduleSave();
    return record;
  }

  undoLastScore(token, code) {
    const { record } = this.requireHost(token, code);
    if (record.scoreEvents.length === 0) return record;

    const last = record.scoreEvents.pop();
    const { previousTeamScores, questionId, previousBrainRingIndex } =
      last.undoPayload ?? {};

    if (previousTeamScores) {
      for (const team of record.teams) {
        if (previousTeamScores[team.id] !== undefined) {
          team.score = previousTeamScores[team.id];
        }
      }
    }

    if (questionId) {
      const qState = record.questionStates.find((q) => q.id === questionId);
      if (qState) {
        qState.isUsed = false;
        qState.awardedTeamId = null;
        qState.isAnswerRevealed = false;
        qState.revealedAnswer = null;
        qState.revealedExplanation = null;
        qState.revealedImage = null;
      }
      if (
        record.room.mode === 'brainring' &&
        previousBrainRingIndex !== undefined
      ) {
        record.session.brainRingIndex = previousBrainRingIndex;
        record.session.activeQuestionId = questionId;
        record.session.video = createInitialVideoState(qState);
        record.session.buzzerOpen = record.session.video.stage !== 'video';
      }
    }

    this.scheduleSave();
    return record;
  }

  manualAdjustScore(token, code, teamId, delta, reason) {
    const { record } = this.requireHost(token, code);
    const team = record.teams.find((t) => t.id === teamId);
    if (!team) {
      throw new ApiError(404, 'TEAM_NOT_FOUND', 'Команда табылмады.');
    }
    const numericDelta = Number(delta) || 0;
    if (numericDelta === 0) return record;

    const prevScores = Object.fromEntries(
      record.teams.map((t) => [t.id, t.score]),
    );
    const nextScore = Math.max(0, team.score + numericDelta);
    const actualDelta = nextScore - team.score;
    if (actualDelta === 0) return record;

    team.score = nextScore;
    const sign = actualDelta > 0 ? `+${actualDelta}` : `${actualDelta}`;
    record.scoreEvents.push({
      id: makeId('score'),
      roomId: record.room.id,
      questionId: null,
      teamId: team.id,
      delta: actualDelta,
      eventType: 'manual_adjust',
      note:
        String(reason ?? '').trim() ||
        `Қолмен түзету: «${team.name}» (${sign} балл)`,
      undoPayload: {
        previousTeamScores: prevScores,
      },
      createdAt: Date.now(),
    });
    this.scheduleSave();
    return record;
  }

  startNextRound(token, code, keepScores = true) {
    const { record } = this.requireHost(token, code);
    record.room.roundNumber += 1;
    record.session.roundNumber = record.room.roundNumber;
    record.room.status = 'active';
    record.session.countdownEndsAt = null;

    if (!keepScores) {
      for (const team of record.teams) team.score = 0;
      record.scoreEvents = [];
    }

    for (const q of record.questionStates) {
      q.isUsed = false;
      q.isAnswerRevealed = false;
      q.revealedAnswer = null;
      q.revealedExplanation = null;
      q.revealedImage = null;
      q.awardedTeamId = null;
    }

    record.answerBuzzes = [];
    record.session.brainRingQueue = shuffleArray(
      record.questionStates.map((q) => q.id),
    );
    record.session.brainRingIndex = 0;
    const firstId =
      record.room.mode === 'brainring'
        ? (record.session.brainRingQueue[0] ?? null)
        : null;
    const firstQ = firstId
      ? record.questionStates.find((q) => q.id === firstId)
      : null;
    record.session.activeQuestionId = firstId;
    record.session.video = createInitialVideoState(firstQ);
    record.session.buzzerOpen =
      record.room.mode === 'brainring' && record.session.video.stage !== 'video';
    record.session.buzzedTeamId = null;
    record.session.buzzedParticipantId = null;
    record.session.eliminatedTeamIds = [];
    record.session.timerRemaining = record.session.timerDuration;
    record.session.timerIsRunning = false;
    record.session.timerStartedAt = null;
    record.session.timerExpired = false;

    this.scheduleSave();
    return record;
  }

  finishGame(token, code) {
    const { record } = this.requireHost(token, code);
    record.room.status = 'finished';
    record.session.activeQuestionId = null;
    record.session.timerIsRunning = false;
    record.session.timerStartedAt = null;
    record.session.buzzerOpen = false;
    record.session.video = createIdleVideoState();
    this.scheduleSave();
    return record;
  }

  closeRoom(token, code) {
    const { record } = this.requireHost(token, code);
    record.room.status = 'closed';
    record.room.joinOpen = false;
    this.scheduleSave();
    return record;
  }

  getSnapshot(record, role = 'SPECTATOR', participantId = null) {
    this.syncDynamicTimers(record);
    const { room, session } = record;
    const isHost = role === 'HOST';

    const selfPart = participantId
      ? record.participants.find((p) => p.id === participantId)
      : undefined;

    const buzzedPart = session.buzzedParticipantId
      ? record.participants.find((p) => p.id === session.buzzedParticipantId)
      : undefined;

    return {
      room: { ...room },
      session: {
        mode: session.mode,
        roundNumber: session.roundNumber,
        activeQuestionId: session.activeQuestionId,
        brainRingIndex: session.brainRingIndex,
        brainRingTotal: session.brainRingQueue.length,
        countdownEndsAt: session.countdownEndsAt,
        timerDuration: session.timerDuration,
        timerRemaining: this.getComputedRemaining(session),
        timerIsRunning: session.timerIsRunning,
        timerStartedAt: session.timerStartedAt,
        timerDeadlineAt: session.timerIsRunning && session.timerStartedAt !== null
          ? session.timerStartedAt + session.timerRemaining * 1000
          : null,
        timerExpired: session.timerExpired,
        buzzerOpen: session.buzzerOpen,
        buzzedTeamId: session.buzzedTeamId,
        buzzedParticipantId: session.buzzedParticipantId,
        buzzedParticipantName: buzzedPart?.name ?? null,
        eliminatedTeamIds: [...session.eliminatedTeamIds],
        video: session.video ? { ...session.video } : createIdleVideoState(),
      },
      teams: record.teams.map((t) => ({ ...t })),
      participants: record.participants.map((p) => ({ ...p })),
      questions: record.questionStates.map((q) => {
        const isActiveVideoStage =
          session.activeQuestionId === q.id &&
          q.type === 'video' &&
          session.video?.stage === 'video';

        const publicQ = {
          id: q.id,
          category: q.category,
          type: q.type === 'video' ? 'video' : 'text',
          hint: q.hint,
          question: !isHost && isActiveVideoStage ? '' : q.question,
          video: q.video ? { ...q.video } : null,
          points: 10,
          isUsed: q.isUsed,
          isAnswerRevealed: q.isAnswerRevealed,
          revealedAnswer: q.isAnswerRevealed ? q.revealedAnswer : null,
          revealedExplanation: q.isAnswerRevealed
            ? (q.revealedExplanation ?? null)
            : null,
          revealedImage: q.isAnswerRevealed ? (q.revealedImage ?? null) : null,
          awardedTeamId: q.awardedTeamId,
        };
        if (isHost) {
          publicQ.answer = record.secretBank[q.id];
          const fallback = DEFAULT_QUESTION_BY_ID.get(q.id)?.fallback;
          if (q.type === 'video' && fallback) publicQ.fallback = fallback;
          const hostExplanation = record.secretMeta?.[q.id]?.explanation;
          const hostImage = record.secretMeta?.[q.id]?.answerImage;
          if (hostImage) publicQ.answerImage = hostImage;
          if (hostExplanation) {
            publicQ.explanation = hostExplanation;
          }
        }
        return publicQ;
      }),
      buzzes: record.answerBuzzes.map((b) => ({ ...b })),
      scoreEvents: record.scoreEvents.map((ev) => ({
        id: ev.id,
        roomId: ev.roomId,
        questionId: ev.questionId,
        teamId: ev.teamId,
        delta: ev.delta,
        eventType: ev.eventType,
        note: ev.note,
        createdAt: ev.createdAt,
        ...(isHost && ev.undoPayload ? { undoPayload: ev.undoPayload } : {}),
      })),
      ...(isHost ? { hostBrainRingQueue: [...session.brainRingQueue] } : {}),
      serverTime: Date.now(),
      self: selfPart
        ? {
            participantId: selfPart.id,
            name: selfPart.name,
            role: selfPart.role,
            teamId: selfPart.teamId,
          }
        : undefined,
    };
  }
}
