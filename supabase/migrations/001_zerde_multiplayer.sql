-- ============================================================================
-- ZERDE — Multiplayer Schema, RLS, Atomic Buzzer RPC & Realtime Publication
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Core Tables
CREATE TABLE IF NOT EXISTS public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code CHAR(6) NOT NULL UNIQUE CHECK (code ~ '^[0-9]{6}$'),
  host_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'lobby'
    CHECK (status IN ('lobby', 'countdown', 'active', 'finished', 'closed')),
  mode TEXT NOT NULL DEFAULT 'topics'
    CHECK (mode IN ('topics', 'brainring')),
  join_open BOOLEAN NOT NULL DEFAULT true,
  allow_late_join BOOLEAN NOT NULL DEFAULT true,
  assignment_mode TEXT NOT NULL DEFAULT 'free'
    CHECK (assignment_mode IN ('free', 'host')),
  team_target_size INTEGER NOT NULL DEFAULT 2 CHECK (team_target_size >= 1 AND team_target_size <= 20),
  timer_duration INTEGER NOT NULL DEFAULT 45 CHECK (timer_duration IN (30, 45, 60)),
  round_number INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ NULL
);

CREATE TABLE IF NOT EXISTS public.teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 32),
  color TEXT NOT NULL DEFAULT '#10C5C7',
  emblem TEXT NOT NULL DEFAULT 'sun',
  score INTEGER NOT NULL DEFAULT 0 CHECK (score >= 0),
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 32),
  role TEXT NOT NULL CHECK (role IN ('HOST', 'PLAYER', 'SPECTATOR')),
  team_id UUID NULL REFERENCES public.teams(id) ON DELETE SET NULL,
  is_online BOOLEAN NOT NULL DEFAULT true,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (room_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.game_sessions (
  room_id UUID PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'topics' CHECK (mode IN ('topics', 'brainring')),
  round_number INTEGER NOT NULL DEFAULT 1,
  active_question_id TEXT NULL,
  brain_ring_queue TEXT[] NOT NULL DEFAULT '{}',
  brain_ring_index INTEGER NOT NULL DEFAULT 0,
  countdown_ends_at TIMESTAMPTZ NULL,
  timer_duration INTEGER NOT NULL DEFAULT 45 CHECK (timer_duration IN (30, 45, 60)),
  timer_remaining INTEGER NOT NULL DEFAULT 45,
  timer_is_running BOOLEAN NOT NULL DEFAULT false,
  timer_started_at TIMESTAMPTZ NULL,
  timer_expired BOOLEAN NOT NULL DEFAULT false,
  buzzer_open BOOLEAN NOT NULL DEFAULT false,
  buzzed_team_id UUID NULL REFERENCES public.teams(id) ON DELETE SET NULL,
  buzzed_participant_id UUID NULL REFERENCES public.participants(id) ON DELETE SET NULL,
  eliminated_team_ids UUID[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Publicly visible question state (revealed_answer stays NULL until host reveals)
CREATE TABLE IF NOT EXISTS public.question_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  category TEXT NOT NULL,
  hint TEXT NOT NULL DEFAULT '',
  question_text TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 10 CHECK (points = 10),
  sort_order INTEGER NOT NULL DEFAULT 1,
  is_used BOOLEAN NOT NULL DEFAULT false,
  is_answer_revealed BOOLEAN NOT NULL DEFAULT false,
  revealed_answer TEXT NULL,
  awarded_team_id UUID NULL REFERENCES public.teams(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (room_id, question_id)
);

-- Secret answers table readable ONLY by the room HOST
CREATE TABLE IF NOT EXISTS public.room_question_bank (
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  secret_answer TEXT NOT NULL,
  PRIMARY KEY (room_id, question_id)
);

CREATE TABLE IF NOT EXISTS public.answer_buzzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  question_state_id UUID NOT NULL REFERENCES public.question_states(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  is_winner BOOLEAN NOT NULL DEFAULT false,
  outcome TEXT NOT NULL DEFAULT 'pending' CHECK (outcome IN ('pending', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enforce at most ONE winning buzz per question at the database level
CREATE UNIQUE INDEX IF NOT EXISTS answer_buzzes_one_winner_per_question
  ON public.answer_buzzes (question_state_id)
  WHERE is_winner = true;

CREATE TABLE IF NOT EXISTS public.score_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  question_id TEXT NULL,
  team_id UUID NULL REFERENCES public.teams(id) ON DELETE SET NULL,
  delta INTEGER NOT NULL DEFAULT 0,
  event_type TEXT NOT NULL CHECK (event_type IN ('question_award', 'question_no_points', 'manual_adjust', 'undo')),
  note TEXT NOT NULL,
  undo_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rate_limits (
  bucket_key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket_key, window_start)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_rooms_code ON public.rooms (code);
CREATE INDEX IF NOT EXISTS idx_teams_room ON public.teams (room_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_participants_room ON public.participants (room_id);
CREATE INDEX IF NOT EXISTS idx_question_states_room ON public.question_states (room_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_buzzes_room_q ON public.answer_buzzes (room_id, question_id, created_at);
CREATE INDEX IF NOT EXISTS idx_score_events_room ON public.score_events (room_id, created_at);

-- 2. Helper Functions for Authorization & Rate Limiting
CREATE OR REPLACE FUNCTION public.is_room_member(p_room_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rooms r
    WHERE r.id = p_room_id AND r.host_user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.participants p
    WHERE p.room_id = p_room_id AND p.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_room_host(p_room_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rooms r
    WHERE r.id = p_room_id AND r.host_user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_bucket TEXT,
  p_max_hits INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_window TIMESTAMPTZ;
  v_hits INTEGER;
BEGIN
  v_window := date_trunc('minute', now()) +
    floor(extract(epoch FROM (now() - date_trunc('minute', now()))) / p_window_seconds) * (p_window_seconds || ' seconds')::interval;

  INSERT INTO public.rate_limits (bucket_key, window_start, hit_count)
  VALUES (p_bucket, v_window, 1)
  ON CONFLICT (bucket_key, window_start)
  DO UPDATE SET hit_count = public.rate_limits.hit_count + 1
  RETURNING hit_count INTO v_hits;

  RETURN v_hits <= p_max_hits;
END;
$$;

-- 3. Enable RLS & Strict Isolation Policies
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answer_buzzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.score_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Room members can read room data; zero direct client writes (all writes go via validated RPCs)
CREATE POLICY rooms_select_member ON public.rooms
  FOR SELECT USING (public.is_room_member(id));

CREATE POLICY teams_select_member ON public.teams
  FOR SELECT USING (public.is_room_member(room_id));

CREATE POLICY participants_select_member ON public.participants
  FOR SELECT USING (public.is_room_member(room_id));

CREATE POLICY sessions_select_member ON public.game_sessions
  FOR SELECT USING (public.is_room_member(room_id));

CREATE POLICY question_states_select_member ON public.question_states
  FOR SELECT USING (public.is_room_member(room_id));

-- STRICT SECRECY: ONLY the room HOST can SELECT unrevealed answers
CREATE POLICY question_bank_select_host_only ON public.room_question_bank
  FOR SELECT USING (public.is_room_host(room_id));

CREATE POLICY buzzes_select_member ON public.answer_buzzes
  FOR SELECT USING (public.is_room_member(room_id));

CREATE POLICY score_events_select_member ON public.score_events
  FOR SELECT USING (public.is_room_member(room_id));

-- 4. RPC Functions (Authoritative Server Logic)

CREATE OR REPLACE FUNCTION public.preview_zerde_room(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.rooms;
  v_teams JSONB;
  v_count INTEGER;
BEGIN
  IF NOT public.check_rate_limit('preview:' || coalesce(auth.uid()::text, 'anon'), 30, 60) THEN
    RAISE EXCEPTION 'RATE_LIMITED';
  END IF;

  SELECT * INTO v_room FROM public.rooms
  WHERE code = trim(p_code) AND status <> 'closed'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', t.id,
      'name', t.name,
      'color', t.color,
      'emblem', t.emblem,
      'memberCount', (
        SELECT count(*) FROM public.participants p
        WHERE p.room_id = v_room.id AND p.team_id = t.id AND p.role = 'PLAYER'
      )
    ) ORDER BY t.sort_order
  ), '[]'::jsonb)
  INTO v_teams
  FROM public.teams t
  WHERE t.room_id = v_room.id;

  SELECT count(*) INTO v_count
  FROM public.participants p
  WHERE p.room_id = v_room.id AND p.role <> 'HOST';

  RETURN jsonb_build_object(
    'id', v_room.id,
    'code', v_room.code,
    'status', v_room.status,
    'mode', v_room.mode,
    'joinOpen', v_room.join_open,
    'allowLateJoin', v_room.allow_late_join,
    'assignmentMode', v_room.assignment_mode,
    'teamTargetSize', v_room.team_target_size,
    'teams', v_teams,
    'participantCount', v_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_zerde_room(
  p_host_name TEXT,
  p_mode TEXT,
  p_timer_duration INTEGER,
  p_assignment_mode TEXT,
  p_allow_late_join BOOLEAN,
  p_team_target_size INTEGER,
  p_teams JSONB,
  p_questions JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT;
  v_room_id UUID;
  v_host_participant_id UUID;
  v_team JSONB;
  v_idx INTEGER := 0;
  v_q JSONB;
  v_q_idx INTEGER := 0;
  v_queue TEXT[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF jsonb_array_length(p_teams) < 2 OR jsonb_array_length(p_teams) > 12 THEN
    RAISE EXCEPTION 'INVALID_TEAM_COUNT';
  END IF;

  -- Generate unique 6-digit numeric code
  LOOP
    v_code := lpad((floor(random() * 900000) + 100000)::int::text, 6, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.rooms WHERE code = v_code AND status <> 'closed'
    );
  END LOOP;

  INSERT INTO public.rooms (
    code, host_user_id, mode, assignment_mode, allow_late_join, team_target_size, timer_duration
  )
  VALUES (
    v_code,
    v_uid,
    p_mode,
    coalesce(p_assignment_mode, 'free'),
    coalesce(p_allow_late_join, true),
    greatest(1, coalesce(p_team_target_size, 2)),
    p_timer_duration
  )
  RETURNING id INTO v_room_id;

  FOR v_team IN SELECT * FROM jsonb_array_elements(p_teams) LOOP
    v_idx := v_idx + 1;
    INSERT INTO public.teams (room_id, name, color, emblem, sort_order)
    VALUES (
      v_room_id,
      coalesce(nullif(trim(v_team->>'name'), ''), v_idx || '-команда'),
      coalesce(nullif(trim(v_team->>'color'), ''), '#10C5C7'),
      coalesce(nullif(trim(v_team->>'emblem'), ''), 'sun'),
      v_idx
    );
  END LOOP;

  INSERT INTO public.participants (room_id, user_id, name, role, is_online)
  VALUES (
    v_room_id,
    v_uid,
    coalesce(nullif(trim(p_host_name), ''), 'Жүргізуші'),
    'HOST',
    true
  )
  RETURNING id INTO v_host_participant_id;

  FOR v_q IN SELECT * FROM jsonb_array_elements(p_questions) LOOP
    v_q_idx := v_q_idx + 1;
    INSERT INTO public.question_states (
      room_id, question_id, category, hint, question_text, points, sort_order
    )
    VALUES (
      v_room_id,
      v_q->>'id',
      v_q->>'category',
      coalesce(v_q->>'hint', ''),
      v_q->>'question',
      10,
      v_q_idx
    );

    INSERT INTO public.room_question_bank (room_id, question_id, secret_answer)
    VALUES (v_room_id, v_q->>'id', v_q->>'answer');
  END LOOP;

  SELECT array_agg(question_id ORDER BY random())
  INTO v_queue
  FROM public.question_states
  WHERE room_id = v_room_id;

  INSERT INTO public.game_sessions (
    room_id, mode, round_number, brain_ring_queue, timer_duration, timer_remaining
  )
  VALUES (
    v_room_id, p_mode, 1, coalesce(v_queue, '{}'), p_timer_duration, p_timer_duration
  );

  RETURN jsonb_build_object(
    'roomId', v_room_id,
    'code', v_code,
    'participantId', v_host_participant_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.join_zerde_room(
  p_code TEXT,
  p_name TEXT,
  p_role TEXT DEFAULT 'PLAYER',
  p_team_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_room public.rooms;
  v_participant public.participants;
  v_team_id UUID := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  IF NOT public.check_rate_limit('join:' || v_uid::text, 15, 60) THEN
    RAISE EXCEPTION 'RATE_LIMITED';
  END IF;

  IF p_role NOT IN ('PLAYER', 'SPECTATOR') THEN
    RAISE EXCEPTION 'INVALID_ROLE';
  END IF;

  SELECT * INTO v_room FROM public.rooms
  WHERE code = trim(p_code) AND status <> 'closed'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF NOT v_room.join_open THEN
    RAISE EXCEPTION 'JOIN_CLOSED';
  END IF;

  IF v_room.status IN ('active', 'countdown') AND NOT v_room.allow_late_join THEN
    RAISE EXCEPTION 'LATE_JOIN_DISABLED';
  END IF;

  IF p_role = 'PLAYER' AND p_team_id IS NOT NULL AND v_room.assignment_mode = 'free' THEN
    SELECT id INTO v_team_id FROM public.teams WHERE id = p_team_id AND room_id = v_room.id;
  END IF;

  INSERT INTO public.participants (room_id, user_id, name, role, team_id, is_online, last_seen_at)
  VALUES (
    v_room.id,
    v_uid,
    left(trim(p_name), 32),
    p_role,
    v_team_id,
    true,
    now()
  )
  ON CONFLICT (room_id, user_id) DO UPDATE SET
    name = EXCLUDED.name,
    role = CASE WHEN public.participants.role = 'HOST' THEN 'HOST' ELSE EXCLUDED.role END,
    team_id = CASE
      WHEN public.participants.role = 'HOST' THEN NULL
      WHEN v_room.assignment_mode = 'free' AND EXCLUDED.team_id IS NOT NULL THEN EXCLUDED.team_id
      ELSE public.participants.team_id
    END,
    is_online = true,
    last_seen_at = now()
  RETURNING * INTO v_participant;

  RETURN jsonb_build_object(
    'roomId', v_room.id,
    'code', v_room.code,
    'participantId', v_participant.id,
    'role', v_participant.role,
    'teamId', v_participant.team_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.select_participant_team(
  p_room_id UUID,
  p_team_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.rooms;
BEGIN
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'ROOM_NOT_FOUND'; END IF;
  IF v_room.assignment_mode <> 'free' THEN RAISE EXCEPTION 'HOST_ASSIGNMENT_ONLY'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.teams WHERE id = p_team_id AND room_id = p_room_id) THEN
    RAISE EXCEPTION 'TEAM_NOT_FOUND';
  END IF;

  UPDATE public.participants
  SET team_id = p_team_id, last_seen_at = now()
  WHERE room_id = p_room_id AND user_id = auth.uid() AND role = 'PLAYER';
END;
$$;

-- ATOMIC SERVER-SIDE FIRST-BUZZ LOCK
CREATE OR REPLACE FUNCTION public.submit_answer_buzz(
  p_room_id UUID,
  p_question_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_participant public.participants;
  v_session public.game_sessions;
  v_qstate public.question_states;
  v_winner_team public.teams;
  v_winner_participant public.participants;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  IF NOT public.check_rate_limit('buzz:' || v_uid::text, 8, 10) THEN
    RAISE EXCEPTION 'RATE_LIMITED';
  END IF;

  SELECT * INTO v_participant
  FROM public.participants
  WHERE room_id = p_room_id AND user_id = v_uid;

  IF NOT FOUND OR v_participant.role <> 'PLAYER' THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_participant.team_id IS NULL THEN
    RAISE EXCEPTION 'NO_TEAM';
  END IF;

  -- Lock session and question state atomically
  SELECT * INTO v_session
  FROM public.game_sessions
  WHERE room_id = p_room_id
  FOR UPDATE;

  IF NOT FOUND OR v_session.active_question_id IS DISTINCT FROM p_question_id THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'QUESTION_MISMATCH');
  END IF;

  SELECT * INTO v_qstate
  FROM public.question_states
  WHERE room_id = p_room_id AND question_id = p_question_id
  FOR UPDATE;

  IF v_qstate.is_used THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'QUESTION_CLOSED');
  END IF;

  IF NOT v_session.buzzer_open THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'BUZZER_CLOSED');
  END IF;

  IF v_participant.team_id = ANY(v_session.eliminated_team_ids) THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'TEAM_ELIMINATED');
  END IF;

  IF v_session.buzzed_team_id IS NOT NULL THEN
    SELECT * INTO v_winner_team FROM public.teams WHERE id = v_session.buzzed_team_id;
    SELECT * INTO v_winner_participant FROM public.participants WHERE id = v_session.buzzed_participant_id;
    RETURN jsonb_build_object(
      'accepted', false,
      'winnerTeamId', v_session.buzzed_team_id,
      'winnerTeamName', v_winner_team.name,
      'winnerParticipantName', v_winner_participant.name,
      'reason', 'ALREADY_BUZZED'
    );
  END IF;

  -- First valid buzz wins atomically
  INSERT INTO public.answer_buzzes (
    room_id, question_state_id, question_id, team_id, participant_id, is_winner, outcome
  )
  VALUES (
    p_room_id, v_qstate.id, p_question_id, v_participant.team_id, v_participant.id, true, 'pending'
  );

  UPDATE public.game_sessions
  SET
    buzzed_team_id = v_participant.team_id,
    buzzed_participant_id = v_participant.id,
    timer_is_running = false,
    timer_started_at = NULL,
    updated_at = now()
  WHERE room_id = p_room_id;

  SELECT * INTO v_winner_team FROM public.teams WHERE id = v_participant.team_id;

  RETURN jsonb_build_object(
    'accepted', true,
    'winnerTeamId', v_participant.team_id,
    'winnerTeamName', v_winner_team.name,
    'winnerParticipantName', v_participant.name
  );
END;
$$;

-- Host-only RPCs (every function verifies public.is_room_host(p_room_id))
CREATE OR REPLACE FUNCTION public.host_reveal_answer(p_room_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active_q TEXT;
  v_secret TEXT;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  SELECT active_question_id INTO v_active_q FROM public.game_sessions WHERE room_id = p_room_id;
  IF v_active_q IS NULL THEN RETURN; END IF;

  SELECT secret_answer INTO v_secret
  FROM public.room_question_bank
  WHERE room_id = p_room_id AND question_id = v_active_q;

  UPDATE public.question_states
  SET is_answer_revealed = true, revealed_answer = v_secret, updated_at = now()
  WHERE room_id = p_room_id AND question_id = v_active_q;

  UPDATE public.game_sessions
  SET timer_is_running = false, timer_started_at = NULL, updated_at = now()
  WHERE room_id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_award_question(p_room_id UUID, p_team_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions;
  v_qstate public.question_states;
  v_team public.teams;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  SELECT * INTO v_session FROM public.game_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.active_question_id IS NULL THEN RETURN; END IF;

  SELECT * INTO v_qstate FROM public.question_states
  WHERE room_id = p_room_id AND question_id = v_session.active_question_id
  FOR UPDATE;

  -- Double-award prevention
  IF v_qstate.is_used THEN RETURN; END IF;

  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id AND room_id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TEAM_NOT_FOUND'; END IF;

  UPDATE public.teams SET score = score + 10 WHERE id = p_team_id;
  UPDATE public.question_states
  SET is_used = true, awarded_team_id = p_team_id, updated_at = now()
  WHERE id = v_qstate.id;

  UPDATE public.answer_buzzes
  SET outcome = 'accepted'
  WHERE question_state_id = v_qstate.id AND is_winner = true;

  INSERT INTO public.score_events (room_id, question_id, team_id, delta, event_type, note, created_by)
  VALUES (
    p_room_id,
    v_qstate.question_id,
    p_team_id,
    10,
    'question_award',
    v_qstate.question_id || ': «' || v_team.name || '» командасына +10 балл',
    auth.uid()
  );

  UPDATE public.game_sessions
  SET
    active_question_id = NULL,
    buzzer_open = false,
    buzzed_team_id = NULL,
    buzzed_participant_id = NULL,
    eliminated_team_ids = '{}',
    timer_is_running = false,
    timer_started_at = NULL,
    timer_remaining = timer_duration,
    timer_expired = false,
    updated_at = now()
  WHERE room_id = p_room_id;
END;
$$;

-- Enable Realtime on core multiplayer tables
ALTER PUBLICATION supabase_realtime ADD TABLE
  public.rooms,
  public.teams,
  public.participants,
  public.game_sessions,
  public.question_states,
  public.answer_buzzes,
  public.score_events;

-- Additional Host Management RPCs (100% alignment with client MultiplayerTransport)

CREATE OR REPLACE FUNCTION public.host_update_room_settings(
  p_room_id UUID,
  p_join_open BOOLEAN DEFAULT NULL,
  p_allow_late_join BOOLEAN DEFAULT NULL,
  p_assignment_mode TEXT DEFAULT NULL,
  p_team_target_size INTEGER DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.rooms
  SET
    join_open = coalesce(p_join_open, join_open),
    allow_late_join = coalesce(p_allow_late_join, allow_late_join),
    assignment_mode = coalesce(p_assignment_mode, assignment_mode),
    team_target_size = coalesce(p_team_target_size, team_target_size),
    updated_at = now()
  WHERE id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_add_team(
  p_room_id UUID,
  p_name TEXT,
  p_color TEXT,
  p_emblem TEXT DEFAULT 'sun'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_team_id UUID;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT count(*) INTO v_count FROM public.teams WHERE room_id = p_room_id;
  IF v_count >= 12 THEN RAISE EXCEPTION 'MAX_TEAMS_REACHED'; END IF;

  INSERT INTO public.teams (room_id, name, color, emblem, sort_order)
  VALUES (p_room_id, trim(p_name), p_color, coalesce(p_emblem, 'sun'), v_count + 1)
  RETURNING id INTO v_team_id;
  RETURN v_team_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_update_team(
  p_room_id UUID,
  p_team_id UUID,
  p_name TEXT DEFAULT NULL,
  p_color TEXT DEFAULT NULL,
  p_emblem TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.teams
  SET
    name = coalesce(nullif(trim(p_name), ''), name),
    color = coalesce(nullif(trim(p_color), ''), color),
    emblem = coalesce(nullif(trim(p_emblem), ''), emblem)
  WHERE id = p_team_id AND room_id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_remove_team(p_room_id UUID, p_team_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.rooms;
  v_team_count INTEGER;
  v_member_count INTEGER;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;
  SELECT count(*) INTO v_team_count FROM public.teams WHERE room_id = p_room_id;
  IF v_team_count <= 2 THEN RAISE EXCEPTION 'MIN_TEAMS_REQUIRED'; END IF;

  SELECT count(*) INTO v_member_count
  FROM public.participants WHERE room_id = p_room_id AND team_id = p_team_id;
  IF v_room.status <> 'lobby' AND v_member_count > 0 THEN
    RAISE EXCEPTION 'TEAM_NOT_EMPTY';
  END IF;

  DELETE FROM public.teams WHERE id = p_team_id AND room_id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_assign_participant_team(
  p_room_id UUID,
  p_participant_id UUID,
  p_team_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.participants
  SET team_id = p_team_id
  WHERE id = p_participant_id AND room_id = p_room_id AND role = 'PLAYER';
END;
$$;

CREATE OR REPLACE FUNCTION public.host_start_game(p_room_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.rooms;
  v_first_q TEXT;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO v_room FROM public.rooms WHERE id = p_room_id;

  UPDATE public.rooms SET status = 'active', updated_at = now() WHERE id = p_room_id;
  IF v_room.mode = 'brainring' THEN
    SELECT brain_ring_queue[1] INTO v_first_q FROM public.game_sessions WHERE room_id = p_room_id;
    UPDATE public.game_sessions
    SET active_question_id = v_first_q, countdown_ends_at = now() + interval '3 seconds', updated_at = now()
    WHERE room_id = p_room_id;
  ELSE
    UPDATE public.game_sessions
    SET countdown_ends_at = now() + interval '3 seconds', updated_at = now()
    WHERE room_id = p_room_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_open_question(p_room_id UUID, p_question_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qstate public.question_states;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO v_qstate FROM public.question_states
  WHERE room_id = p_room_id AND question_id = p_question_id;
  IF NOT FOUND OR v_qstate.is_used THEN RETURN; END IF;

  UPDATE public.game_sessions
  SET
    active_question_id = p_question_id,
    timer_remaining = timer_duration,
    timer_is_running = false,
    timer_started_at = NULL,
    timer_expired = false,
    buzzer_open = false,
    buzzed_team_id = NULL,
    buzzed_participant_id = NULL,
    eliminated_team_ids = '{}',
    updated_at = now()
  WHERE room_id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_close_question(p_room_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.game_sessions
  SET
    active_question_id = NULL,
    timer_is_running = false,
    timer_started_at = NULL,
    timer_remaining = timer_duration,
    timer_expired = false,
    buzzer_open = false,
    buzzed_team_id = NULL,
    buzzed_participant_id = NULL,
    eliminated_team_ids = '{}',
    updated_at = now()
  WHERE room_id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_set_buzzer_open(p_room_id UUID, p_open BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.game_sessions
  SET buzzer_open = p_open, updated_at = now()
  WHERE room_id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_timer_control(
  p_room_id UUID,
  p_action TEXT,
  p_duration INTEGER DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions;
  v_elapsed INTEGER;
  v_rem INTEGER;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO v_session FROM public.game_sessions WHERE room_id = p_room_id FOR UPDATE;

  IF p_action = 'start' THEN
    v_rem := CASE WHEN v_session.timer_remaining <= 0 THEN v_session.timer_duration ELSE v_session.timer_remaining END;
    UPDATE public.game_sessions
    SET timer_remaining = v_rem, timer_is_running = true, timer_started_at = now(), timer_expired = false, updated_at = now()
    WHERE room_id = p_room_id;
  ELSIF p_action = 'pause' THEN
    IF v_session.timer_is_running AND v_session.timer_started_at IS NOT NULL THEN
      v_elapsed := floor(extract(epoch FROM (now() - v_session.timer_started_at)));
      v_rem := greatest(0, v_session.timer_remaining - v_elapsed);
    ELSE
      v_rem := v_session.timer_remaining;
    END IF;
    UPDATE public.game_sessions
    SET timer_remaining = v_rem, timer_is_running = false, timer_started_at = NULL, timer_expired = (v_rem = 0), updated_at = now()
    WHERE room_id = p_room_id;
  ELSIF p_action = 'reset' THEN
    UPDATE public.game_sessions
    SET timer_remaining = timer_duration, timer_is_running = false, timer_started_at = NULL, timer_expired = false, updated_at = now()
    WHERE room_id = p_room_id;
  ELSIF p_action = 'set_duration' AND p_duration IN (30, 45, 60) THEN
    UPDATE public.game_sessions
    SET timer_duration = p_duration, timer_remaining = p_duration, timer_is_running = false, timer_started_at = NULL, timer_expired = false, updated_at = now()
    WHERE room_id = p_room_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_hide_answer(p_room_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active_q TEXT;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT active_question_id INTO v_active_q FROM public.game_sessions WHERE room_id = p_room_id;
  IF v_active_q IS NULL THEN RETURN; END IF;
  UPDATE public.question_states
  SET is_answer_revealed = false, revealed_answer = NULL, updated_at = now()
  WHERE room_id = p_room_id AND question_id = v_active_q;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_reject_buzz(p_room_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO v_session FROM public.game_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.buzzed_team_id IS NULL THEN RETURN; END IF;

  UPDATE public.answer_buzzes
  SET outcome = 'rejected', is_winner = false
  WHERE room_id = p_room_id AND question_id = v_session.active_question_id AND is_winner = true;

  UPDATE public.game_sessions
  SET
    eliminated_team_ids = array_append(eliminated_team_ids, v_session.buzzed_team_id),
    buzzed_team_id = NULL,
    buzzed_participant_id = NULL,
    buzzer_open = true,
    updated_at = now()
  WHERE room_id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_finish_question_no_points(p_room_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session public.game_sessions;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO v_session FROM public.game_sessions WHERE room_id = p_room_id FOR UPDATE;
  IF v_session.active_question_id IS NULL THEN RETURN; END IF;

  UPDATE public.question_states
  SET is_used = true, awarded_team_id = NULL, updated_at = now()
  WHERE room_id = p_room_id AND question_id = v_session.active_question_id;

  INSERT INTO public.score_events (room_id, question_id, team_id, delta, event_type, note, created_by)
  VALUES (
    p_room_id, v_session.active_question_id, NULL, 0, 'question_no_points',
    v_session.active_question_id || ': баллсыз аяқталды', auth.uid()
  );

  UPDATE public.game_sessions
  SET
    active_question_id = NULL,
    buzzer_open = false,
    buzzed_team_id = NULL,
    buzzed_participant_id = NULL,
    eliminated_team_ids = '{}',
    timer_is_running = false,
    timer_started_at = NULL,
    timer_remaining = timer_duration,
    timer_expired = false,
    updated_at = now()
  WHERE room_id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_manual_adjust_score(
  p_room_id UUID,
  p_team_id UUID,
  p_delta INTEGER,
  p_reason TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team public.teams;
  v_next INTEGER;
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id AND room_id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TEAM_NOT_FOUND'; END IF;

  v_next := greatest(0, v_team.score + p_delta);
  UPDATE public.teams SET score = v_next WHERE id = p_team_id;

  INSERT INTO public.score_events (room_id, question_id, team_id, delta, event_type, note, created_by)
  VALUES (
    p_room_id, NULL, p_team_id, v_next - v_team.score, 'manual_adjust',
    coalesce(nullif(trim(p_reason), ''), 'Қолмен түзету: «' || v_team.name || '»'), auth.uid()
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.host_finish_game(p_room_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.rooms SET status = 'finished', updated_at = now() WHERE id = p_room_id;
  UPDATE public.game_sessions
  SET active_question_id = NULL, timer_is_running = false, buzzer_open = false, updated_at = now()
  WHERE room_id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.host_close_room(p_room_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_room_host(p_room_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.rooms SET status = 'closed', join_open = false, closed_at = now(), updated_at = now()
  WHERE id = p_room_id;
END;
$$;
