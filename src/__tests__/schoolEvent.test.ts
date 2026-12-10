import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
// @ts-expect-error ESM server module without separate .d.ts
import { createZerdeServer } from '../../server/index.mjs';
import { DEFAULT_TEAM_PRESETS } from '../data/questions';
import { createInitialGameState } from '../store/gameReducer';
import type { RoomSnapshot } from '../types/multiplayer';
import { buildLocalStateFromSnapshot } from '../utils/snapshotFallback';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zerde-school-test-'));
const persistPath = path.join(tempDir, 'rooms.json');

afterAll(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function api(
  baseUrl: string,
  reqPath: string,
  opts: { method?: string; token?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${baseUrl}${reqPath}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

function connectWs(wsBase: string, code: string, token?: string): Promise<{
  ws: WebSocket;
  latest: () => RoomSnapshot | null;
}> {
  return new Promise((resolve, reject) => {
    const query = token
      ? `code=${code}&token=${token}`
      : `code=${code}&view=projector`;
    const ws = new WebSocket(`${wsBase}/ws?${query}`);
    let latestSnap: RoomSnapshot | null = null;

    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw)) as {
        type: string;
        snapshot?: RoomSnapshot;
      };
      if (msg.type === 'SNAPSHOT' && msg.snapshot) {
        latestSnap = msg.snapshot;
      }
    });
    ws.once('open', () =>
      resolve({
        ws,
        latest: () => latestSnap,
      }),
    );
    ws.once('error', reject);
  });
}

async function waitUntil(fn: () => boolean, timeoutMs = 3000) {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for condition');
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

it('guards the host bank and applies a repeated brain-ring score only once', async () => {
  const organizerKey = 'local-test-organizer';
  const service = createZerdeServer({ port: 0, persistPath: null, organizerKey });
  const base = `http://127.0.0.1:${await service.start()}`;
  try {
    const body = { mode: 'brainring', timerDuration: 45, teams: DEFAULT_TEAM_PRESETS.slice(0, 2) };
    expect((await api(base, '/api/rooms', { method: 'POST', body })).status).toBe(401);
    expect((await api(base, '/api/host/question-bank', { method: 'POST', body: {} })).status).toBe(401);
    const bank = await api(base, '/api/host/question-bank', { method: 'POST', body: { organizerKey } });
    expect(bank.data.questions).toHaveLength(50);
    const created = await api(base, '/api/rooms', { method: 'POST', body: { ...body, organizerKey } });
    expect(created.status).toBe(201);
    const { code, token } = created.data.credentials;
    const teamId = created.data.snapshot.teams[0].id;
    const projector = await api(base, `/api/rooms/${code}/projector`);
    expect(projector.data.questions.every((q: Record<string, unknown>) => !q.answer && !q.answerImage && !q.fallback)).toBe(true);
    await api(base, `/api/rooms/${code}/host/start`, { method: 'POST', token });
    await api(base, `/api/rooms/${code}/host/open-question`, { method: 'POST', token, body: { questionId: 'H02' } });
    for (let request = 0; request < 2; request += 1) {
      await api(base, `/api/rooms/${code}/host/award`, {
        method: 'POST', token, body: { teamId, questionId: 'H02' },
      });
    }
    const next = await api(base, `/api/rooms/${code}/state`, { token });
    expect(next.data.teams[0].score).toBe(10);
    expect(next.data.scoreEvents).toHaveLength(1);
    await api(base, `/api/rooms/${code}/host/open-question`, { method: 'POST', token, body: { questionId: 'W04' } });
    const inVideo = await api(base, `/api/rooms/${code}/state`, { token });
    expect(inVideo.data.session.video.stage).toBe('video');
    expect(inVideo.data.session.timerIsRunning).toBe(false);
    const fallback = inVideo.data.questions.find((q: { id: string }) => q.id === 'W04').fallback;
    const replaced = await api(base, `/api/rooms/${code}/host/question-video`, {
      method: 'POST', token, body: { questionId: 'W04', ...fallback, video: null },
    });
    expect(replaced.status).toBe(200);
    const current = await api(base, `/api/rooms/${code}/projector`);
    expect(current.data.session.video.stage).toBe('question');
    expect(current.data.session.timerIsRunning).toBe(true);
    expect(current.data.questions.find((q: { id: string }) => q.id === 'W04').revealedAnswer).toBeNull();
  } finally {
    await service.close();
  }
});

describe('Zerde School Event Scenario (4 teams × 3 players = 12, Restart Persistence & Offline Fallback)', () => {
  it('handles 12 simultaneous players + Host + Projector, disconnect/reconnect, server restart recovery, and offline fallback', async () => {
    // 1. Start server instance 1 with real disk persistence
    const srv1 = createZerdeServer({ port: 0, persistPath });
    const port1 = await srv1.start();
    const base1 = `http://127.0.0.1:${port1}`;
    const ws1 = `ws://127.0.0.1:${port1}`;

    // Verify /api/health
    const health = await api(base1, '/api/health');
    expect(health.status).toBe(200);
    expect(health.data.ok).toBe(true);
    expect(health.data.persistence).toBe(true);

    // 2. Host creates 4-team room
    const created = await api(base1, '/api/rooms', {
      method: 'POST',
      body: {
        mode: 'topics',
        timerDuration: 45,
        teamTargetSize: 3,
        teams: DEFAULT_TEAM_PRESETS.slice(0, 4),
      },
    });
    expect(created.status).toBe(201);
    const code = created.data.credentials.code as string;
    const hostToken = created.data.credentials.token as string;
    const teams = created.data.snapshot.teams as Array<{
      id: string;
      name: string;
    }>;
    expect(teams).toHaveLength(4);

    // 3. Join 12 players (3 per team) from same school IP -> 0 rate limit rejections
    const players: Array<{
      name: string;
      teamId: string;
      token: string;
      id: string;
    }> = [];

    for (let tIdx = 0; tIdx < 4; tIdx += 1) {
      for (let mIdx = 0; mIdx < 3; mIdx += 1) {
        const pName = `Мұғалім_${tIdx + 1}_${mIdx + 1}`;
        const joined = await api(base1, `/api/rooms/${code}/join`, {
          method: 'POST',
          body: { name: pName, role: 'PLAYER', teamId: teams[tIdx].id },
        });
        expect(joined.status).toBe(200);
        players.push({
          name: pName,
          teamId: teams[tIdx].id,
          token: joined.data.credentials.token,
          id: joined.data.credentials.participantId,
        });
      }
    }
    expect(players).toHaveLength(12);

    // 4. Connect all 14 concurrent WebSockets (Host + Projector + 12 Phones)
    const hostWs = await connectWs(ws1, code, hostToken);
    const projWs = await connectWs(ws1, code);
    const playerSockets = await Promise.all(
      players.map((p) => connectWs(ws1, code, p.token)),
    );

    await waitUntil(() => {
      const snap = hostWs.latest();
      return (
        snap !== null &&
        snap.participants.filter((p) => p.role === 'PLAYER' && p.isOnline)
          .length === 12
      );
    });

    // 5. Start game & open question W02
    await api(base1, `/api/rooms/${code}/host/start`, {
      method: 'POST',
      token: hostToken,
    });
    await api(base1, `/api/rooms/${code}/host/open-question`, {
      method: 'POST',
      token: hostToken,
      body: { questionId: 'W02' },
    });

    await waitUntil(() =>
      playerSockets.every(
        (s) => s.latest()?.session.activeQuestionId === 'W02',
      ),
    );

    // Confirm unrevealed answer is strictly absent from all 12 phones and Projector
    for (const sock of [projWs, ...playerSockets]) {
      const q = sock.latest()?.questions.find((item) => item.id === 'W02');
      expect(q?.isAnswerRevealed).toBe(false);
      expect(q?.revealedAnswer).toBeNull();
      expect(q?.answer).toBeUndefined();
    }

    // 6. All 12 phones tap BUZZ simultaneously
    const buzzResults = await Promise.all(
      players.map((p) =>
        api(base1, `/api/rooms/${code}/buzz`, {
          method: 'POST',
          token: p.token,
          body: { questionId: 'W02' },
        }),
      ),
    );
    const accepted = buzzResults.filter((r) => r.status === 200 && r.data.accepted);
    const rejected = buzzResults.filter((r) => r.status === 409 && !r.data.accepted);
    expect(accepted).toHaveLength(1);
    expect(rejected).toHaveLength(11);

    const firstWinnerTeamId = accepted[0].data.winnerTeamId as string;

    // 7. Host rejects first team -> remaining 9 players from the other 3 teams buzz
    await api(base1, `/api/rooms/${code}/host/reject-buzz`, {
      method: 'POST',
      token: hostToken,
    });

    const round2Buzzes = await Promise.all(
      players
        .filter((p) => p.teamId !== firstWinnerTeamId)
        .map((p) =>
          api(base1, `/api/rooms/${code}/buzz`, {
            method: 'POST',
            token: p.token,
            body: { questionId: 'W02' },
          }),
        ),
    );
    const secondAccepted = round2Buzzes.filter(
      (r) => r.status === 200 && r.data.accepted,
    );
    expect(secondAccepted).toHaveLength(1);
    const secondWinnerTeamId = secondAccepted[0].data.winnerTeamId as string;
    expect(secondWinnerTeamId).not.toBe(firstWinnerTeamId);

    // 8. Host reveals answer & awards +10 to secondWinnerTeamId
    await api(base1, `/api/rooms/${code}/host/reveal`, {
      method: 'POST',
      token: hostToken,
    });
    await api(base1, `/api/rooms/${code}/host/award`, {
      method: 'POST',
      token: hostToken,
      body: { teamId: secondWinnerTeamId, questionId: 'W02' },
    });

    await waitUntil(() =>
      playerSockets.every(
        (s) =>
          s.latest()?.teams.find((t) => t.id === secondWinnerTeamId)?.score ===
          10,
      ),
    );

    // 9. Simulate 2 phones losing signal and reconnecting
    playerSockets[0].ws.close();
    playerSockets[1].ws.close();
    await waitUntil(() => {
      const snap = hostWs.latest();
      const offline = snap?.participants.filter(
        (p) => p.role === 'PLAYER' && !p.isOnline,
      );
      return (offline?.length ?? 0) === 2;
    });

    const reconnected0 = await connectWs(ws1, code, players[0].token);
    const reconnected1 = await connectWs(ws1, code, players[1].token);
    await waitUntil(() => {
      const snap = hostWs.latest();
      return (
        snap !== null &&
        snap.participants.filter((p) => p.role === 'PLAYER' && p.isOnline)
          .length === 12
      );
    });

    // Close all sockets and shut down Server 1 (simulating Node restart)
    for (const s of [hostWs, projWs, reconnected0, reconnected1, ...playerSockets.slice(2)]) {
      s.ws.close();
    }
    await srv1.close();
    expect(fs.existsSync(persistPath)).toBe(true);

    // 10. Start brand new Server 2 reading ONLY from persistPath
    const srv2 = createZerdeServer({ port: 0, persistPath });
    const port2 = await srv2.start();
    const base2 = `http://127.0.0.1:${port2}`;

    const restoredHost = await api(base2, `/api/rooms/${code}/state`, {
      token: hostToken,
    });
    expect(restoredHost.status).toBe(200);
    expect(restoredHost.data.teams).toHaveLength(4);
    expect(
      restoredHost.data.teams.find(
        (t: { id: string }) => t.id === secondWinnerTeamId,
      )?.score,
    ).toBe(10);
    expect(
      restoredHost.data.questions.find((q: { id: string }) => q.id === 'W02')
        ?.isUsed,
    ).toBe(true);
    expect(
      restoredHost.data.participants.filter(
        (p: { role: string }) => p.role === 'PLAYER',
      ),
    ).toHaveLength(12);

    // Player token also survives server restart
    const restoredPlayer = await api(base2, `/api/rooms/${code}/state`, {
      token: players[5].token,
    });
    expect(restoredPlayer.status).toBe(200);

    // Host opens A01 and awards +10 after server restart
    await api(base2, `/api/rooms/${code}/host/open-question`, {
      method: 'POST',
      token: hostToken,
      body: { questionId: 'A01' },
    });
    await api(base2, `/api/rooms/${code}/host/award`, {
      method: 'POST',
      token: hostToken,
      body: { teamId: secondWinnerTeamId, questionId: 'A01' },
    });

    const afterAward2 = await api(base2, `/api/rooms/${code}/state`, {
      token: hostToken,
    });
    expect(
      afterAward2.data.teams.find(
        (t: { id: string }) => t.id === secondWinnerTeamId,
      )?.score,
    ).toBe(20);

    // 11. Verify offline fallback conversion preserves everything cleanly
    const offlineState = buildLocalStateFromSnapshot(
      afterAward2.data as RoomSnapshot,
      createInitialGameState(),
    );
    expect(offlineState.screen).toBe('game');
    expect(offlineState.teams).toHaveLength(4);
    expect(
      offlineState.teams.find((t) => t.id === secondWinnerTeamId)?.score,
    ).toBe(20);
    expect(offlineState.usedQuestionIds).toContain('W02');
    expect(offlineState.usedQuestionIds).toContain('A01');
    expect(offlineState.questions).toHaveLength(50);
    expect(
      offlineState.questions.find((q) => q.id === 'A02')?.answer,
    ).toBe('Иманбек Зейкенов.');

    await srv2.close();
  });

  it('upgrades legacy persisted rooms to the 6 updated questions without resetting teams, scores, or used cards', async () => {
    const legacyPersistPath = path.join(tempDir, 'legacy-rooms.json');
    const srvInit = createZerdeServer({ port: 0, persistPath: legacyPersistPath });
    const portInit = await srvInit.start();
    const baseInit = `http://127.0.0.1:${portInit}`;

    const created = await api(baseInit, '/api/rooms', {
      method: 'POST',
      body: {
        mode: 'topics',
        timerDuration: 45,
        teams: DEFAULT_TEAM_PRESETS.slice(0, 2),
      },
    });
    const code = created.data.credentials.code as string;
    const hostToken = created.data.credentials.token as string;
    const team0Id = created.data.snapshot.teams[0].id as string;

    const pJoin = await api(baseInit, `/api/rooms/${code}/join`, {
      method: 'POST',
      body: { name: 'Сынақ мұғалімі', role: 'PLAYER', teamId: team0Id },
    });
    const playerToken = pJoin.data.credentials.token as string;

    await api(baseInit, `/api/rooms/${code}/host/start`, {
      method: 'POST',
      token: hostToken,
    });
    await api(baseInit, `/api/rooms/${code}/host/open-question`, {
      method: 'POST',
      token: hostToken,
      body: { questionId: 'L01' },
    });
    await api(baseInit, `/api/rooms/${code}/host/award`, {
      method: 'POST',
      token: hostToken,
      body: { teamId: team0Id, questionId: 'L01' },
    });
    await srvInit.close();

    // Simulate a legacy v2 rooms.json file saved prior to the 6-question update
    const saved = JSON.parse(fs.readFileSync(legacyPersistPath, 'utf8'));
    delete saved.rooms[0].bankVersion;
    delete saved.rooms[0].secretMeta;
    const oldCategories: Record<string, string> = {
      W04: 'world-history',
      H02: 'kazakhstan-history',
      A05: 'independent-kazakhstan',
      A08: 'independent-kazakhstan',
    };
    for (const q of saved.rooms[0].questionStates) {
      q.category = oldCategories[q.id] ?? q.category;
      if (q.id === 'L01') {
        q.hint = 'АТА ЗАҢ';
        q.question = 'Қазақстанның Ата Заңы қалай аталады?';
      } else if (q.id === 'A01') {
        q.question = 'Old A01 question';
        saved.rooms[0].secretBank.A01 = 'Old A01 answer';
      } else if (q.id === 'A08') {
        q.question = 'Old A08 question';
        saved.rooms[0].secretBank.A08 = 'Old A08 answer';
      }
    }
    saved.rooms[0].secretBank.L01 = 'Конституция.';
    fs.writeFileSync(legacyPersistPath, JSON.stringify(saved, null, 2), 'utf8');

    const srvUpgraded = createZerdeServer({
      port: 0,
      persistPath: legacyPersistPath,
    });
    const portUpgraded = await srvUpgraded.start();
    const baseUpgraded = `http://127.0.0.1:${portUpgraded}`;

    const hostState = await api(baseUpgraded, `/api/rooms/${code}/state`, {
      token: hostToken,
    });
    expect(hostState.status).toBe(200);
    expect(hostState.data.teams[0].score).toBe(10);

    const qs = hostState.data.questions as Array<{
      id: string;
      category: string;
      type: string;
      isUsed: boolean;
      question: string;
      answer?: string;
    }>;
    // Already-used L01 stays untouched so history remains consistent
    expect(qs.find((q) => q.id === 'L01')?.isUsed).toBe(true);
    expect(qs.find((q) => q.id === 'L01')?.question).toBe(
      'Қазақстанның Ата Заңы қалай аталады?',
    );
    // Unused v3/v4 cards are automatically upgraded
    expect(qs.find((q) => q.id === 'W04')?.type).toBe('video');
    expect(qs.find((q) => q.id === 'W04')?.answer).toBe('Ақ түсті.');
    expect(qs.find((q) => q.id === 'H02')?.answer).toBe('Миллат.');
    expect(qs.filter((q) => q.id === 'H02' || q.id === 'W04').map((q) => q.category)).toEqual([
      'independent-kazakhstan', 'independent-kazakhstan',
    ]);
    expect(qs.find((q) => q.id === 'A05')?.category).toBe('world-history');
    expect(qs.find((q) => q.id === 'A08')?.category).toBe('kazakhstan-history');
    expect(qs.find((q) => q.id === 'A01')?.question).toBe(
      'Өскемен қаласы қай екі өзеннің тоғысқан жерінде орналасқан?',
    );
    expect(qs.find((q) => q.id === 'A01')?.answer).toBe('Ертіс пен Үлбі.');
    expect(qs.find((q) => q.id === 'A08')?.answer).toBe(
      'Тәуелсіздік монументі.',
    );

    // Player still cannot see unrevealed answers after migration
    const pState = await api(baseUpgraded, `/api/rooms/${code}/state`, {
      token: playerToken,
    });
    expect(pState.status).toBe(200);
    expect(JSON.stringify(pState.data)).not.toContain('Тәуелсіздік монументі.');
    expect(JSON.stringify(pState.data)).not.toContain('Ертіс пен Үлбі.');

    // Reveal A01 works on upgraded room
    await api(baseUpgraded, `/api/rooms/${code}/host/open-question`, {
      method: 'POST',
      token: hostToken,
      body: { questionId: 'A01' },
    });
    await api(baseUpgraded, `/api/rooms/${code}/host/reveal`, {
      method: 'POST',
      token: hostToken,
    });
    const pRevealed = await api(baseUpgraded, `/api/rooms/${code}/state`, {
      token: playerToken,
    });
    const a01Revealed = (
      pRevealed.data.questions as Array<{
        id: string;
        revealedAnswer: string | null;
      }>
    ).find((q) => q.id === 'A01');
    expect(a01Revealed?.revealedAnswer).toBe('Ертіс пен Үлбі.');

    await srvUpgraded.close();
  });
});
