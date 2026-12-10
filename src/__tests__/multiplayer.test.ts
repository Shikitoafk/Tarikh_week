import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
// @ts-expect-error ESM server module without separate .d.ts
import { createZerdeServer } from '../../server/index.mjs';
import { DEFAULT_TEAM_PRESETS } from '../data/questions';

let srv: {
  start: () => Promise<number>;
  close: () => Promise<void>;
};
let baseUrl = '';
let wsBaseUrl = '';

async function req(
  path: string,
  opts: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
) {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

function connectWs(code: string, token?: string): Promise<{
  ws: WebSocket;
  messages: Array<Record<string, unknown>>;
}> {
  return new Promise((resolve, reject) => {
    const query = token
      ? `code=${code}&token=${token}`
      : `code=${code}&view=projector`;
    const ws = new WebSocket(`${wsBaseUrl}/ws?${query}`);
    const messages: Array<Record<string, unknown>> = [];

    ws.on('message', (raw) => {
      messages.push(JSON.parse(String(raw)));
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

async function waitForCondition(
  fn: () => boolean,
  timeoutMs = 2000,
): Promise<void> {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for WebSocket condition');
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

beforeAll(async () => {
  srv = createZerdeServer({ port: 0, persistPath: null });
  const port = await srv.start();
  baseUrl = `http://127.0.0.1:${port}`;
  wsBaseUrl = `ws://127.0.0.1:${port}`;
});

afterAll(async () => {
  await srv.close();
});

describe('Zerde Real-Time Multiplayer Backend', () => {
  it('creates isolated rooms with 2, 4, 6, and 12 teams and 6-digit codes', async () => {
    const codes = new Set<string>();
    for (const count of [2, 4, 6, 12]) {
      const { status, data } = await req('/api/rooms', {
        method: 'POST',
        body: {
          mode: 'topics',
          timerDuration: 45,
          teams: DEFAULT_TEAM_PRESETS.slice(0, count),
        },
      });
      expect(status).toBe(201);
      expect(data.credentials.code).toMatch(/^[0-9]{6}$/);
      expect(data.snapshot.teams).toHaveLength(count);
      codes.add(data.credentials.code);
    }
    expect(codes.size).toBe(4);
  });

  it('enforces answer secrecy, atomic buzzer, RBAC 403, double-award guard, presence, and live WS sync', async () => {
    // 1. Host creates 4-team room
    const created = await req('/api/rooms', {
      method: 'POST',
      body: {
        mode: 'topics',
        timerDuration: 45,
        teams: DEFAULT_TEAM_PRESETS.slice(0, 4),
      },
    });
    expect(created.status).toBe(201);
    const code = created.data.credentials.code as string;
    const hostToken = created.data.credentials.token as string;
    const teams = created.data.snapshot.teams as Array<{ id: string; name: string }>;

    // Another room for isolation check
    const roomB = await req('/api/rooms', {
      method: 'POST',
      body: {
        mode: 'topics',
        timerDuration: 45,
        teams: DEFAULT_TEAM_PRESETS.slice(0, 2),
      },
    });
    const codeB = roomB.data.credentials.code as string;

    // 2. Player 1 joins Team 1, Player 2 joins Team 2, Spectator joins
    const p1Join = await req(`/api/rooms/${code}/join`, {
      method: 'POST',
      body: { name: 'Айгүл', role: 'PLAYER', teamId: teams[0].id },
    });
    expect(p1Join.status).toBe(200);
    const p1Token = p1Join.data.credentials.token as string;

    const p2Join = await req(`/api/rooms/${code}/join`, {
      method: 'POST',
      body: { name: 'Ерлан', role: 'PLAYER', teamId: teams[1].id },
    });
    expect(p2Join.status).toBe(200);
    const p2Token = p2Join.data.credentials.token as string;

    const specJoin = await req(`/api/rooms/${code}/join`, {
      method: 'POST',
      body: { name: 'Көрермен', role: 'SPECTATOR' },
    });
    expect(specJoin.status).toBe(200);
    const specToken = specJoin.data.credentials.token as string;

    // Room isolation check: p1Token from Room A cannot read Room B
    const crossRoom = await req(`/api/rooms/${codeB}/state`, {
      token: p1Token,
    });
    expect(crossRoom.status).toBe(403);

    // Connect WebSockets for Host, Player 1, Player 2, and Projector
    const hostConn = await connectWs(code, hostToken);
    const p1Conn = await connectWs(code, p1Token);
    const p2Conn = await connectWs(code, p2Token);
    const projConn = await connectWs(code);

    // 3. Host starts game and opens W02 (Васко да Гама.)
    await req(`/api/rooms/${code}/host/start`, {
      method: 'POST',
      token: hostToken,
    });
    await req(`/api/rooms/${code}/host/open-question`, {
      method: 'POST',
      token: hostToken,
      body: { questionId: 'W02' },
    });

    await waitForCondition(() =>
      p1Conn.messages.some(
        (m) =>
          (m.snapshot as { session?: { activeQuestionId?: string } })?.session
            ?.activeQuestionId === 'W02',
      ),
    );

    // Verify STRICT ANSWER CONFIDENTIALITY before host reveal
    const p1State = await req(`/api/rooms/${code}/state`, { token: p1Token });
    const projState = await req(`/api/rooms/${code}/projector`);
    expect(JSON.stringify(p1State.data)).not.toContain('Васко да Гама.');
    expect(JSON.stringify(projState.data)).not.toContain('Васко да Гама.');
    expect(JSON.stringify(p1Conn.messages)).not.toContain('Васко да Гама.');
    expect(JSON.stringify(projConn.messages)).not.toContain('Васко да Гама.');

    // Verify Host privately has the answer in host snapshot
    const hostState = await req(`/api/rooms/${code}/state`, { token: hostToken });
    expect(JSON.stringify(hostState.data)).toContain('Васко да Гама.');

    // 4. Concurrent atomic buzzer race: Player 1 and Player 2 buzz simultaneously
    const [buzz1, buzz2] = await Promise.all([
      req(`/api/rooms/${code}/buzz`, {
        method: 'POST',
        token: p1Token,
        body: { questionId: 'W02' },
      }),
      req(`/api/rooms/${code}/buzz`, {
        method: 'POST',
        token: p2Token,
        body: { questionId: 'W02' },
      }),
    ]);

    const acceptedCount = [buzz1, buzz2].filter((r) => r.data.accepted).length;
    expect(acceptedCount).toBe(1);
    const winner = buzz1.data.accepted ? buzz1.data : buzz2.data;
    const loser = buzz1.data.accepted ? buzz2 : buzz1;
    expect(loser.status).toBe(409);
    expect(loser.data.winnerTeamId).toBe(winner.winnerTeamId);

    // Spectator cannot buzz
    const specBuzz = await req(`/api/rooms/${code}/buzz`, {
      method: 'POST',
      token: specToken,
      body: { questionId: 'W02' },
    });
    expect(specBuzz.status).toBe(403);

    // 5. Server-side RBAC: Player cannot call ANY host endpoints
    for (const [method, path, body] of [
      ['POST', `/api/rooms/${code}/host/award`, { teamId: teams[0].id }],
      ['POST', `/api/rooms/${code}/host/reveal`, {}],
      ['POST', `/api/rooms/${code}/host/adjust-score`, { teamId: teams[0].id, delta: 50 }],
      ['POST', `/api/rooms/${code}/host/finish`, {}],
    ] as const) {
      const forbiddenRes = await req(path, { method, token: p1Token, body });
      expect(forbiddenRes.status).toBe(403);
    }

    // 6. Host reveals answer -> now Player & Projector receive revealedAnswer
    await req(`/api/rooms/${code}/host/reveal`, {
      method: 'POST',
      token: hostToken,
    });
    const p1AfterReveal = await req(`/api/rooms/${code}/state`, { token: p1Token });
    const w02After = (
      p1AfterReveal.data.questions as Array<{
        id: string;
        isAnswerRevealed: boolean;
        revealedAnswer: string | null;
      }>
    ).find((q) => q.id === 'W02');
    expect(w02After?.isAnswerRevealed).toBe(true);
    expect(w02After?.revealedAnswer).toBe('Васко да Гама.');

    // 7. Host awards +10 to winning team; double award is blocked
    await req(`/api/rooms/${code}/host/award`, {
      method: 'POST',
      token: hostToken,
      body: { teamId: winner.winnerTeamId, questionId: 'W02' },
    });
    await req(`/api/rooms/${code}/host/award`, {
      method: 'POST',
      token: hostToken,
      body: { teamId: winner.winnerTeamId, questionId: 'W02' },
    });

    await waitForCondition(() => {
      const last = p2Conn.messages[p2Conn.messages.length - 1] as {
        snapshot?: { teams?: Array<{ id: string; score: number }> };
      };
      const awardedTeam = last?.snapshot?.teams?.find(
        (t) => t.id === winner.winnerTeamId,
      );
      return awardedTeam?.score === 10;
    });

    // 8. Team management during active game: add team, block deleting non-empty team, allow deleting empty team
    const addedTeam = await req(`/api/rooms/${code}/host/teams`, {
      method: 'POST',
      token: hostToken,
      body: { name: 'Қыран', color: '#FB923C', emblem: 'shield' },
    });
    expect(addedTeam.status).toBe(200);
    expect(addedTeam.data.teams).toHaveLength(5);

    const deleteOccupied = await req(
      `/api/rooms/${code}/host/teams/${teams[0].id}`,
      { method: 'DELETE', token: hostToken },
    );
    expect(deleteOccupied.status).toBe(400);

    const emptyTeamId = addedTeam.data.teams[4].id as string;
    const deleteEmpty = await req(
      `/api/rooms/${code}/host/teams/${emptyTeamId}`,
      { method: 'DELETE', token: hostToken },
    );
    expect(deleteEmpty.status).toBe(200);
    expect(deleteEmpty.data.teams).toHaveLength(4);

    // 9. Presence disconnect & reconnect
    p1Conn.ws.close();
    await waitForCondition(() => {
      const last = hostConn.messages[hostConn.messages.length - 1] as {
        snapshot?: { participants?: Array<{ name: string; isOnline: boolean }> };
      };
      const p1 = last?.snapshot?.participants?.find((p) => p.name === 'Айгүл');
      return p1?.isOnline === false;
    });

    const p1Reconnected = await req(`/api/rooms/${code}/state`, {
      token: p1Token,
    });
    expect(p1Reconnected.status).toBe(200);

    // 10. Finish game
    const finished = await req(`/api/rooms/${code}/host/finish`, {
      method: 'POST',
      token: hostToken,
    });
    expect(finished.status).toBe(200);
    expect(finished.data.room.status).toBe('finished');

    hostConn.ws.close();
    p2Conn.ws.close();
    projConn.ws.close();
  });

  it('serves updated v4 questions in new rooms and syncs video questions strictly across Host, Player, and Projector', async () => {
    const created = await req('/api/rooms', {
      method: 'POST',
      body: {
        mode: 'topics',
        timerDuration: 45,
        teams: DEFAULT_TEAM_PRESETS.slice(0, 2),
      },
    });
    expect(created.status).toBe(201);
    const code = created.data.credentials.code as string;
    const hostToken = created.data.credentials.token as string;
    const teams = created.data.snapshot.teams as Array<{ id: string }>;

    const hostQuestions = created.data.snapshot.questions as Array<{
      id: string;
      type: string;
      question: string;
      answer?: string;
    }>;
    expect(hostQuestions).toHaveLength(50);
    expect(hostQuestions.find((q) => q.id === 'W04')?.type).toBe('video');
    expect(hostQuestions.find((q) => q.id === 'W04')?.answer).toBe('Ақ түсті.');
    expect(hostQuestions.find((q) => q.id === 'H02')?.answer).toBe('Миллат.');
    expect(hostQuestions.find((q) => q.id === 'A01')?.answer).toBe(
      'Ертіс пен Үлбі.',
    );

    const pJoin = await req(`/api/rooms/${code}/join`, {
      method: 'POST',
      body: { name: 'Мұғалім', role: 'PLAYER', teamId: teams[0].id },
    });
    expect(pJoin.status).toBe(200);
    const pToken = pJoin.data.credentials.token as string;

    const pConn = await connectWs(code, pToken);
    const projConn = await connectWs(code);

    await req(`/api/rooms/${code}/host/start`, {
      method: 'POST',
      token: hostToken,
    });

    // 1. Open video question W04 -> enters video stage first, hides question & answer from players/projector
    await req(`/api/rooms/${code}/host/open-question`, {
      method: 'POST',
      token: hostToken,
      body: { questionId: 'W04' },
    });

    await waitForCondition(() =>
      pConn.messages.some(
        (m) =>
          (m.snapshot as { session?: { activeQuestionId?: string } })?.session
            ?.activeQuestionId === 'W04',
      ),
    );

    const pVideoStage = await req(`/api/rooms/${code}/state`, { token: pToken });
    const projVideoStage = await req(`/api/rooms/${code}/projector`);
    expect(pVideoStage.data.session.video.stage).toBe('video');
    expect(pVideoStage.data.session.buzzerOpen).toBe(false);
    expect(
      (
        pVideoStage.data.questions as Array<{
          id: string;
          question: string;
        }>
      ).find((q) => q.id === 'W04')?.question,
    ).toBe('');
    expect(JSON.stringify(pVideoStage.data)).not.toContain('Ақ түсті.');
    expect(JSON.stringify(projVideoStage.data)).not.toContain('Ақ түсті.');

    // Non-host RBAC checks for video endpoints
    const forbiddenVideo = await req(`/api/rooms/${code}/host/video`, {
      method: 'POST',
      token: pToken,
      body: { action: 'play' },
    });
    expect(forbiddenVideo.status).toBe(403);

    // 2. Host uploads an MP4 clip via raw upload + Range media endpoint
    const mockMp4 = Buffer.from('00000018667479706d703432', 'hex');
    const uploadRes = await fetch(`${baseUrl}/api/rooms/${code}/host/upload-video`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${hostToken}`,
        'Content-Type': 'video/mp4',
      },
      body: mockMp4,
    });
    expect(uploadRes.status).toBe(201);
    const uploadData = (await uploadRes.json()) as { url: string };
    expect(uploadData.url).toMatch(/^\/api\/media\//);

    const mediaRangeRes = await fetch(`${baseUrl}${uploadData.url}`, {
      headers: { Range: 'bytes=0-3' },
    });
    expect(mediaRangeRes.status).toBe(206);

    // 3. Host attaches uploaded clip & plays video -> Player and Projector sync over WebSocket
    await req(`/api/rooms/${code}/host/question-video`, {
      method: 'POST',
      token: hostToken,
      body: {
        questionId: 'W04',
        video: { sourceKind: 'file', src: uploadData.url, ready: true },
      },
    });
    await req(`/api/rooms/${code}/host/video`, {
      method: 'POST',
      token: hostToken,
      body: { action: 'play', positionSec: 0 },
    });

    await waitForCondition(() =>
      projConn.messages.some(
        (m) =>
          (m.snapshot as { session?: { video?: { isPlaying?: boolean } } })
            ?.session?.video?.isPlaying === true,
      ),
    );

    // 4. Host finishes clip -> show_question opens question text + buzzer, while answer stays secret
    await req(`/api/rooms/${code}/host/video`, {
      method: 'POST',
      token: hostToken,
      body: { action: 'show_question' },
    });

    const pQuestionStage = await req(`/api/rooms/${code}/state`, { token: pToken });
    expect(pQuestionStage.data.session.video.stage).toBe('question');
    expect(pQuestionStage.data.session.buzzerOpen).toBe(true);
    expect(
      (
        pQuestionStage.data.questions as Array<{
          id: string;
          question: string;
        }>
      ).find((q) => q.id === 'W04')?.question,
    ).toContain('шұлығы қандай түсті');
    expect(JSON.stringify(pQuestionStage.data)).not.toContain('Ақ түсті.');

    // 5. Host reveals answer -> Player sees 'Ақ түсті.'
    await req(`/api/rooms/${code}/host/reveal`, {
      method: 'POST',
      token: hostToken,
    });
    const pAfterReveal = await req(`/api/rooms/${code}/state`, { token: pToken });
    const w04After = (
      pAfterReveal.data.questions as Array<{
        id: string;
        isAnswerRevealed: boolean;
        revealedAnswer: string | null;
      }>
    ).find((q) => q.id === 'W04');
    expect(w04After?.isAnswerRevealed).toBe(true);
    expect(w04After?.revealedAnswer).toBe('Ақ түсті.');

    pConn.ws.close();
    projConn.ws.close();
  });

  it('enforces rate limiting on excessive invalid code guesses and excessive join floods', async () => {
    // Tight limit on invalid room code guesses (12/min)
    let invalidHit429 = false;
    for (let i = 0; i < 18; i += 1) {
      const res = await req('/api/rooms/999999/preview');
      if (res.status === 429) {
        invalidHit429 = true;
        break;
      }
    }
    expect(invalidHit429).toBe(true);

    // School-Wi-Fi friendly limit (45/min) still throttles extreme floods
    const created = await req('/api/rooms', {
      method: 'POST',
      body: {
        mode: 'topics',
        timerDuration: 45,
        teams: DEFAULT_TEAM_PRESETS.slice(0, 2),
      },
    });
    const code = created.data.credentials.code as string;

    let hit429 = false;
    for (let i = 0; i < 55; i += 1) {
      const res = await req(`/api/rooms/${code}/join`, {
        method: 'POST',
        body: { name: `User${i}`, role: 'SPECTATOR' },
      });
      if (res.status === 429) {
        hit429 = true;
        break;
      }
    }
    expect(hit429).toBe(true);
  });
});
