import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { INITIAL_QUESTIONS } from '../data/questions';
import type { CategoryId, GameMode, Team, TimerDuration } from '../types/game';
import { createIdleVideoPlayback } from '../utils/video';
import type {
  AssignmentMode,
  BuzzSubmitResult,
  CreateRoomPayload,
  JoinRoomPayload,
  MultiplayerTransport,
  Participant,
  PublicQuestion,
  RoomPreview,
  RoomSnapshot,
  ScoreEvent,
  SessionCredentials,
  UserRole,
} from '../types/multiplayer';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

let cachedClient: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return cachedClient;
}

async function ensureAuthUser(): Promise<string> {
  const client = getClient();
  const { data } = await client.auth.getSession();
  if (data.session?.user?.id) {
    return data.session.user.id;
  }
  const { data: anon, error } = await client.auth.signInAnonymously();
  if (error || !anon.user) {
    throw new Error(error?.message || 'Анонимді сессия ашылмады.');
  }
  return anon.user.id;
}

async function fetchRoomSnapshot(
  roomId: string,
  role: UserRole,
  participantId?: string,
): Promise<RoomSnapshot> {
  const client = getClient();
  const [roomRes, teamsRes, partsRes, sessionRes, qStatesRes, buzzRes, scoreRes] =
    await Promise.all([
      client.from('rooms').select('*').eq('id', roomId).single(),
      client
        .from('teams')
        .select('*')
        .eq('room_id', roomId)
        .order('sort_order', { ascending: true }),
      client
        .from('participants')
        .select('*')
        .eq('room_id', roomId)
        .order('joined_at', { ascending: true }),
      client.from('game_sessions').select('*').eq('room_id', roomId).single(),
      client
        .from('question_states')
        .select('*')
        .eq('room_id', roomId)
        .order('sort_order', { ascending: true }),
      client
        .from('answer_buzzes')
        .select('*')
        .eq('room_id', roomId)
        .order('created_at', { ascending: true }),
      client
        .from('score_events')
        .select('*')
        .eq('room_id', roomId)
        .order('created_at', { ascending: true }),
    ]);

  if (roomRes.error || !roomRes.data) {
    throw new Error(roomRes.error?.message || 'Бөлме табылмады.');
  }
  if (sessionRes.error || !sessionRes.data) {
    throw new Error(sessionRes.error?.message || 'Ойын сессиясы табылмады.');
  }

  let secretAnswersMap = new Map<string, string>();
  if (role === 'HOST') {
    const bankRes = await client
      .from('room_question_bank')
      .select('question_id, secret_answer')
      .eq('room_id', roomId);
    if (!bankRes.error && bankRes.data) {
      secretAnswersMap = new Map(
        bankRes.data.map((row) => [row.question_id, row.secret_answer]),
      );
    }
  }

  const r = roomRes.data;
  const s = sessionRes.data;
  const teams: Team[] = (teamsRes.data ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    color: t.color,
    emblem: t.emblem,
    score: t.score,
    sortOrder: t.sort_order,
  }));
  const teamMap = new Map(teams.map((t) => [t.id, t]));

  const participants: Participant[] = (partsRes.data ?? []).map((p) => ({
    id: p.id,
    roomId: p.room_id,
    name: p.name,
    role: p.role as UserRole,
    teamId: p.team_id,
    isOnline: Boolean(p.is_online),
    joinedAt: new Date(p.joined_at).getTime(),
    lastSeenAt: new Date(p.last_seen_at).getTime(),
  }));
  const partMap = new Map(participants.map((p) => [p.id, p]));

  const localBankById = new Map(INITIAL_QUESTIONS.map((q) => [q.id, q]));

  const questions: PublicQuestion[] = (qStatesRes.data ?? []).map((q) => {
    const matched = localBankById.get(q.question_id);
    const sameText = Boolean(matched && matched.question === q.question_text);
    const isRevealed = Boolean(q.is_answer_revealed);

    const base: PublicQuestion = {
      id: q.question_id,
      category: q.category as CategoryId,
      type: matched?.type === 'video' ? 'video' : 'text',
      hint: q.hint,
      question: q.question_text,
      video: matched?.video ? matched.video : null,
      points: 10,
      isUsed: Boolean(q.is_used),
      isAnswerRevealed: isRevealed,
      revealedAnswer: isRevealed ? q.revealed_answer : null,
      revealedExplanation:
        isRevealed && sameText ? (matched?.explanation ?? null) : null,
      revealedImage:
        isRevealed && sameText ? (matched?.answerImage ?? null) : null,
      awardedTeamId: q.awarded_team_id,
    };
    if (role === 'HOST') {
      base.answer = secretAnswersMap.get(q.question_id);
      if (sameText && matched?.explanation) {
        base.explanation = matched.explanation;
      }
    }
    return base;
  });

  const buzzes = (buzzRes.data ?? []).map((b) => ({
    id: b.id,
    roomId: b.room_id,
    questionId: b.question_id,
    teamId: b.team_id,
    teamName: teamMap.get(b.team_id)?.name ?? 'Команда',
    participantId: b.participant_id,
    participantName: partMap.get(b.participant_id)?.name ?? 'Қатысушы',
    isWinner: Boolean(b.is_winner),
    outcome: b.outcome as 'pending' | 'accepted' | 'rejected',
    createdAt: new Date(b.created_at).getTime(),
  }));

  const scoreEvents: ScoreEvent[] = (scoreRes.data ?? []).map((ev) => ({
    id: ev.id,
    roomId: ev.room_id,
    questionId: ev.question_id,
    teamId: ev.team_id,
    delta: ev.delta,
    eventType: ev.event_type,
    note: ev.note,
    createdAt: new Date(ev.created_at).getTime(),
  }));

  const selfPart = participantId ? partMap.get(participantId) : undefined;
  const buzzedPart = s.buzzed_participant_id
    ? partMap.get(s.buzzed_participant_id)
    : undefined;

  return {
    room: {
      id: r.id,
      code: r.code,
      status: r.status,
      mode: r.mode as GameMode,
      joinOpen: Boolean(r.join_open),
      allowLateJoin: Boolean(r.allow_late_join),
      assignmentMode: r.assignment_mode as AssignmentMode,
      teamTargetSize: r.team_target_size,
      timerDuration: r.timer_duration as TimerDuration,
      roundNumber: r.round_number,
      createdAt: new Date(r.created_at).getTime(),
    },
    session: {
      mode: s.mode as GameMode,
      roundNumber: s.round_number,
      activeQuestionId: s.active_question_id,
      brainRingIndex: s.brain_ring_index,
      brainRingTotal: Array.isArray(s.brain_ring_queue)
        ? s.brain_ring_queue.length
        : questions.length,
      countdownEndsAt: s.countdown_ends_at
        ? new Date(s.countdown_ends_at).getTime()
        : null,
      timerDuration: s.timer_duration as TimerDuration,
      timerRemaining: s.timer_remaining,
      timerIsRunning: Boolean(s.timer_is_running),
      timerStartedAt: s.timer_started_at
        ? new Date(s.timer_started_at).getTime()
        : null,
      timerExpired: Boolean(s.timer_expired),
      buzzerOpen: Boolean(s.buzzer_open),
      buzzedTeamId: s.buzzed_team_id,
      buzzedParticipantId: s.buzzed_participant_id,
      buzzedParticipantName: buzzedPart?.name ?? null,
      eliminatedTeamIds: Array.isArray(s.eliminated_team_ids)
        ? s.eliminated_team_ids
        : [],
      video: createIdleVideoPlayback(),
    },
    teams,
    participants,
    questions,
    buzzes,
    scoreEvents,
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

export const supabaseTransport: MultiplayerTransport = {
  mode: 'supabase',

  async createRoom(payload: CreateRoomPayload) {
    const uid = await ensureAuthUser();
    const client = getClient();
    const { data, error } = await client.rpc('create_zerde_room', {
      p_host_name: payload.hostName || 'Жүргізуші',
      p_mode: payload.mode,
      p_timer_duration: payload.timerDuration,
      p_assignment_mode: payload.assignmentMode || 'free',
      p_allow_late_join: payload.allowLateJoin ?? true,
      p_team_target_size: payload.teamTargetSize ?? 2,
      p_teams: payload.teams,
      p_questions: INITIAL_QUESTIONS,
    });
    if (error || !data) {
      throw new Error(error?.message || 'Бөлме құрылмады.');
    }
    const credentials: SessionCredentials = {
      code: data.code,
      roomId: data.roomId,
      participantId: data.participantId,
      role: 'HOST',
      token: uid,
      name: payload.hostName || 'Жүргізуші',
    };
    const snapshot = await fetchRoomSnapshot(
      credentials.roomId,
      'HOST',
      credentials.participantId,
    );
    return { credentials, snapshot };
  },

  async previewRoom(code: string): Promise<RoomPreview> {
    await ensureAuthUser();
    const client = getClient();
    const { data, error } = await client.rpc('preview_zerde_room', {
      p_code: code,
    });
    if (error || !data) {
      throw new Error('Бөлме табылмады немесе жабық.');
    }
    return data as RoomPreview;
  },

  async joinRoom(payload: JoinRoomPayload) {
    const uid = await ensureAuthUser();
    const client = getClient();
    const { data, error } = await client.rpc('join_zerde_room', {
      p_code: payload.code,
      p_name: payload.name,
      p_role: payload.role,
      p_team_id: payload.teamId ?? null,
    });
    if (error || !data) {
      throw new Error(error?.message || 'Бөлмеге қосылу мүмкін болмады.');
    }
    const credentials: SessionCredentials = {
      code: data.code,
      roomId: data.roomId,
      participantId: data.participantId,
      role: data.role as UserRole,
      token: uid,
      name: payload.name,
    };
    const snapshot = await fetchRoomSnapshot(
      credentials.roomId,
      credentials.role,
      credentials.participantId,
    );
    return { credentials, snapshot };
  },

  async reconnect(credentials) {
    await ensureAuthUser();
    return fetchRoomSnapshot(
      credentials.roomId,
      credentials.role,
      credentials.participantId,
    );
  },

  async fetchProjectorSnapshot(code: string) {
    await ensureAuthUser();
    const preview = await this.previewRoom(code);
    return fetchRoomSnapshot(preview.id, 'SPECTATOR');
  },

  async selectTeam(credentials, teamId) {
    const client = getClient();
    const { error } = await client.rpc('select_participant_team', {
      p_room_id: credentials.roomId,
      p_team_id: teamId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(
      credentials.roomId,
      credentials.role,
      credentials.participantId,
    );
  },

  async submitBuzz(credentials, questionId): Promise<BuzzSubmitResult> {
    const client = getClient();
    const { data, error } = await client.rpc('submit_answer_buzz', {
      p_room_id: credentials.roomId,
      p_question_id: questionId,
    });
    if (error) throw new Error(error.message);
    return data as BuzzSubmitResult;
  },

  async leaveRoom() {
    // Presence channel disconnects cleanly in unsubscribe()
  },

  async updateRoomSettings(credentials, patch) {
    const client = getClient();
    const { error } = await client.rpc('host_update_room_settings', {
      p_room_id: credentials.roomId,
      p_join_open: patch.joinOpen ?? null,
      p_allow_late_join: patch.allowLateJoin ?? null,
      p_assignment_mode: patch.assignmentMode ?? null,
      p_team_target_size: patch.teamTargetSize ?? null,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async addTeam(credentials, team) {
    const client = getClient();
    const { error } = await client.rpc('host_add_team', {
      p_room_id: credentials.roomId,
      p_name: team.name,
      p_color: team.color,
      p_emblem: team.emblem ?? 'sun',
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async updateTeam(credentials, teamId, patch) {
    const client = getClient();
    const { error } = await client.rpc('host_update_team', {
      p_room_id: credentials.roomId,
      p_team_id: teamId,
      p_name: patch.name ?? null,
      p_color: patch.color ?? null,
      p_emblem: patch.emblem ?? null,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async removeTeam(credentials, teamId) {
    const client = getClient();
    const { error } = await client.rpc('host_remove_team', {
      p_room_id: credentials.roomId,
      p_team_id: teamId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async assignParticipantTeam(credentials, participantId, teamId) {
    const client = getClient();
    const { error } = await client.rpc('host_assign_participant_team', {
      p_room_id: credentials.roomId,
      p_participant_id: participantId,
      p_team_id: teamId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async startGame(credentials) {
    const client = getClient();
    const { error } = await client.rpc('host_start_game', {
      p_room_id: credentials.roomId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async openQuestion(credentials, questionId) {
    const client = getClient();
    const { error } = await client.rpc('host_open_question', {
      p_room_id: credentials.roomId,
      p_question_id: questionId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async closeQuestion(credentials) {
    const client = getClient();
    const { error } = await client.rpc('host_close_question', {
      p_room_id: credentials.roomId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async setBuzzerOpen(credentials, open) {
    const client = getClient();
    const { error } = await client.rpc('host_set_buzzer_open', {
      p_room_id: credentials.roomId,
      p_open: open,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async controlTimer(credentials, action, duration) {
    const client = getClient();
    const { error } = await client.rpc('host_timer_control', {
      p_room_id: credentials.roomId,
      p_action: action,
      p_duration: duration ?? null,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async controlVideo(credentials) {
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async updateQuestionMedia() {
    throw new Error('Supabase режимінде видео параметрлерін өңдеу қолдау көрсетілмейді.');
  },

  async uploadQuestionVideo() {
    throw new Error('Видео файлды жүктеу үшін Node сервері қажет.');
  },

  async revealAnswer(credentials) {
    const client = getClient();
    const { error } = await client.rpc('host_reveal_answer', {
      p_room_id: credentials.roomId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async hideAnswer(credentials) {
    const client = getClient();
    const { error } = await client.rpc('host_hide_answer', {
      p_room_id: credentials.roomId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async rejectBuzz(credentials) {
    const client = getClient();
    const { error } = await client.rpc('host_reject_buzz', {
      p_room_id: credentials.roomId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async awardQuestion(credentials, teamId) {
    const client = getClient();
    const { error } = await client.rpc('host_award_question', {
      p_room_id: credentials.roomId,
      p_team_id: teamId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async finishQuestionNoPoints(credentials) {
    const client = getClient();
    const { error } = await client.rpc('host_finish_question_no_points', {
      p_room_id: credentials.roomId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async undoLastScore() {
    throw new Error('Supabase undo RPC requires explicit score event snapshot.');
  },

  async manualAdjustScore(credentials, teamId, delta, reason) {
    const client = getClient();
    const { error } = await client.rpc('host_manual_adjust_score', {
      p_room_id: credentials.roomId,
      p_team_id: teamId,
      p_delta: delta,
      p_reason: reason ?? null,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async startNextRound(credentials) {
    return this.startGame(credentials);
  },

  async finishGame(credentials) {
    const client = getClient();
    const { error } = await client.rpc('host_finish_game', {
      p_room_id: credentials.roomId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  async closeRoom(credentials) {
    const client = getClient();
    const { error } = await client.rpc('host_close_room', {
      p_room_id: credentials.roomId,
    });
    if (error) throw new Error(error.message);
    return fetchRoomSnapshot(credentials.roomId, 'HOST', credentials.participantId);
  },

  subscribe(params, callbacks) {
    const client = getClient();
    const role: UserRole =
      params.kind === 'auth' ? params.credentials.role : 'SPECTATOR';
    const participantId =
      params.kind === 'auth' ? params.credentials.participantId : undefined;

    let active = true;
    let roomId = params.kind === 'auth' ? params.credentials.roomId : '';
    let channel: ReturnType<SupabaseClient['channel']> | null = null;

    const refresh = async () => {
      if (!active || !roomId) return;
      try {
        const snap = await fetchRoomSnapshot(roomId, role, participantId);
        if (active) callbacks.onSnapshot(snap);
      } catch (err) {
        if (active) callbacks.onError?.((err as Error).message);
      }
    };

    const start = async () => {
      callbacks.onStatusChange('connecting');
      if (!roomId && params.kind === 'projector') {
        const preview = await this.previewRoom(params.code);
        roomId = preview.id;
      }
      await refresh();
      if (!active) return;

      channel = client
        .channel(`room:${roomId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', filter: `room_id=eq.${roomId}` },
          () => {
            void refresh();
          },
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
          () => {
            void refresh();
          },
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === 'SUBSCRIBED') callbacks.onStatusChange('connected');
          else if (status === 'CHANNEL_ERROR') callbacks.onStatusChange('reconnecting');
        });
    };

    void start();

    return () => {
      active = false;
      if (channel) {
        void client.removeChannel(channel);
      }
    };
  },
};
