import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { ApiError, ZerdeRoomStore } from './store.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const MAX_VIDEO_UPLOAD_BYTES = 50 * 1024 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

const VIDEO_EXT_BY_MIME = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 1024 * 1024) {
        reject(new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Сұрау көлемі тым үлкен.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new ApiError(400, 'INVALID_JSON', 'JSON пішімі қате.'));
      }
    });
    req.on('error', reject);
  });
}

async function readBinaryBody(req, maxBytes = MAX_VIDEO_UPLOAD_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(
          new ApiError(
            413,
            'PAYLOAD_TOO_LARGE',
            'Видео файл көлемі 50 МБ-тан аспауы тиіс.',
          ),
        );
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    req.on('error', reject);
  });
}

function serveFileWithRange(req, res, filePath, contentType, cacheControl) {
  const stat = fs.statSync(filePath);
  const totalSize = stat.size;
  const rangeHeader = req.headers.range;

  if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
    const [startRaw, endRaw] = rangeHeader.slice(6).split('-');
    let start = startRaw ? Number.parseInt(startRaw, 10) : 0;
    let end = endRaw ? Number.parseInt(endRaw, 10) : totalSize - 1;
    if (!Number.isFinite(start) || start < 0) start = 0;
    if (!Number.isFinite(end) || end >= totalSize) end = totalSize - 1;

    if (start > end || start >= totalSize) {
      res.writeHead(416, {
        'Content-Range': `bytes */${totalSize}`,
        'Access-Control-Allow-Origin': '*',
      });
      res.end();
      return;
    }

    res.writeHead(206, {
      'Content-Type': contentType,
      'Content-Range': `bytes ${start}-${end}/${totalSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Cache-Control': cacheControl,
      'Access-Control-Allow-Origin': '*',
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': totalSize,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl,
    'Access-Control-Allow-Origin': '*',
  });
  fs.createReadStream(filePath).pipe(res);
}

function getBearerToken(req, urlObj) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return urlObj.searchParams.get('token') || '';
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'local';
}

function resolveDefaultPersistPath() {
  if (process.env.ZERDE_DATA_PATH?.trim()) {
    return path.resolve(process.env.ZERDE_DATA_PATH.trim());
  }
  if (process.env.DATA_DIR?.trim()) {
    return path.resolve(process.env.DATA_DIR.trim(), 'rooms.json');
  }
  return path.resolve(__dirname, 'data/rooms.json');
}

export function createZerdeServer({
  port = Number(process.env.PORT || 3001),
  persistPath = resolveDefaultPersistPath(),
  serveStatic = process.env.SERVE_STATIC !== '0' && fs.existsSync(DIST_DIR),
  joinRateLimit = 45,
  invalidCodeRateLimit = 12,
  organizerKey = process.env.ZERDE_ORGANIZER_KEY?.trim() || '',
  requireOrganizerKey = process.env.NODE_ENV === 'production' || Boolean(organizerKey),
} = {}) {
  const store = new ZerdeRoomStore({
    persistPath,
    joinRateLimit,
    invalidCodeRateLimit,
  });
  const uploadsDir = path.resolve(
    persistPath ? path.dirname(persistPath) : path.join(__dirname, 'data'),
    'uploads',
  );
  // Map<roomId, Set<{ ws, role, participantId, token }>>
  const roomSockets = new Map();
  const organizerDigest = organizerKey
    ? crypto.createHash('sha256').update(organizerKey).digest()
    : null;

  function checkOrganizer(key, req) {
    if (!requireOrganizerKey) return;
    if (!organizerDigest) {
      throw new ApiError(503, 'HOST_SETUP_REQUIRED', 'Жүргізуші кілті серверде бапталмаған.');
    }
    const supplied = typeof key === 'string' ? key.trim() : '';
    if (!supplied) {
      throw new ApiError(401, 'ORGANIZER_KEY_REQUIRED', 'Жүргізуші кілтін енгізіңіз.');
    }
    const digest = crypto.createHash('sha256').update(supplied).digest();
    if (!crypto.timingSafeEqual(digest, organizerDigest)) {
      store.checkRateLimit(`organizer:${getClientIp(req)}`, 8, 60_000);
      throw new ApiError(401, 'ORGANIZER_KEY_INVALID', 'Жүргізуші кілті дұрыс емес.');
    }
  }

  function broadcastRoom(record) {
    const clients = roomSockets.get(record.room.id);
    if (!clients || clients.size === 0) return;

    const hostSnap = store.getSnapshot(record, 'HOST', record.participants[0]?.id);
    const spectatorSnap = store.getSnapshot(record, 'SPECTATOR', null);

    for (const client of clients) {
      if (client.ws.readyState !== 1) continue;
      let snap;
      if (client.role === 'HOST') {
        snap = hostSnap;
      } else if (client.role === 'PLAYER') {
        snap = store.getSnapshot(record, 'PLAYER', client.participantId);
      } else {
        snap = spectatorSnap;
      }
      client.ws.send(JSON.stringify({ type: 'SNAPSHOT', snapshot: snap }));
    }
  }

  function broadcastRoomClosed(roomId, code) {
    const clients = roomSockets.get(roomId);
    if (!clients) return;
    for (const client of clients) {
      if (client.ws.readyState === 1) {
        client.ws.send(
          JSON.stringify({
            type: 'ROOM_CLOSED',
            code,
            message: 'Жүргізуші ойын бөлмесін жапты.',
          }),
        );
      }
    }
  }

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization',
      });
      res.end();
      return;
    }

    const urlObj = new URL(req.url || '/', 'http://localhost');
    const pathname = urlObj.pathname;

    try {
      if (pathname === '/api/health' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          rooms: store.rooms.size,
          persistence: Boolean(persistPath),
          serveStatic,
          organizerKeyRequired: requireOrganizerKey,
          organizerReady: !requireOrganizerKey || Boolean(organizerDigest),
          serverTime: Date.now(),
        });
        return;
      }

      if (pathname === '/api/rooms' && req.method === 'POST') {
        const body = await readJsonBody(req);
        checkOrganizer(body?.organizerKey, req);
        const created = store.createRoom(body);
        sendJson(res, 201, created);
        return;
      }

      if (pathname === '/api/host/question-bank' && req.method === 'POST') {
        const body = await readJsonBody(req);
        checkOrganizer(body?.organizerKey, req);
        sendJson(res, 200, { questions: store.getOrganizerQuestionBank() });
        return;
      }

      const mediaMatch = pathname.match(/^\/api\/media\/([a-zA-Z0-9._-]+)$/);
      if (mediaMatch && req.method === 'GET') {
        const filename = mediaMatch[1];
        const resolved = path.resolve(uploadsDir, filename);
        if (
          resolved.startsWith(uploadsDir) &&
          fs.existsSync(resolved) &&
          fs.statSync(resolved).isFile()
        ) {
          const ext = path.extname(resolved).toLowerCase();
          serveFileWithRange(
            req,
            res,
            resolved,
            MIME_TYPES[ext] || 'application/octet-stream',
            'public, max-age=86400',
          );
          return;
        }
        sendJson(res, 404, { code: 'MEDIA_NOT_FOUND', message: 'Видео табылмады.' });
        return;
      }

      const roomMatch = pathname.match(/^\/api\/rooms\/([0-9]{6})(?:\/(.*))?$/);
      if (roomMatch) {
        const code = roomMatch[1];
        const subpath = roomMatch[2] || '';
        const token = getBearerToken(req, urlObj);
        const ip = getClientIp(req);

        if (subpath === 'preview' && req.method === 'GET') {
          sendJson(res, 200, store.previewRoom(code, ip));
          return;
        }

        if (subpath === 'projector' && req.method === 'GET') {
          const record = store.getRoomByCode(code);
          sendJson(res, 200, store.getSnapshot(record, 'SPECTATOR', null));
          return;
        }

        if (subpath === 'join' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const joined = store.joinRoom(code, body, ip);
          const record = store.getRoomByCode(code);
          broadcastRoom(record);
          sendJson(res, 200, joined);
          return;
        }

        if (subpath === 'state' && req.method === 'GET') {
          const { record, participant } = store.requireAuth(token, code);
          sendJson(
            res,
            200,
            store.getSnapshot(record, participant.role, participant.id),
          );
          return;
        }

        if (subpath === 'team' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const record = store.selectTeam(token, code, body.teamId);
          const { participant } = store.requireAuth(token, code);
          broadcastRoom(record);
          sendJson(
            res,
            200,
            store.getSnapshot(record, participant.role, participant.id),
          );
          return;
        }

        if (subpath === 'buzz' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = store.submitBuzz(token, code, body.questionId);
          const record = store.getRoomByCode(code);
          broadcastRoom(record);
          sendJson(res, result.accepted ? 200 : 409, result);
          return;
        }

        if (subpath === 'leave' && req.method === 'POST') {
          const record = store.leaveRoom(token, code);
          broadcastRoom(record);
          sendJson(res, 200, { ok: true });
          return;
        }

        // HOST-ONLY ROUTES
        if (subpath.startsWith('host/')) {
          const actionPath = subpath.slice(5);

          if (actionPath === 'upload-video' && req.method === 'POST') {
            store.requireHost(token, code);
            const rawMime = String(req.headers['content-type'] || '')
              .split(';')[0]
              .trim()
              .toLowerCase();
            const ext = VIDEO_EXT_BY_MIME[rawMime];
            if (!ext) {
              throw new ApiError(
                400,
                'INVALID_MEDIA_TYPE',
                'Тек MP4, WebM немесе MOV бейне файлдарын жүктеуге болады.',
              );
            }
            const buffer = await readBinaryBody(req, MAX_VIDEO_UPLOAD_BYTES);
            if (!buffer.length) {
              throw new ApiError(400, 'EMPTY_FILE', 'Бос видео файл жіберілді.');
            }
            fs.mkdirSync(uploadsDir, { recursive: true });
            const filename = `${code}_${crypto.randomUUID()}${ext}`;
            fs.writeFileSync(path.join(uploadsDir, filename), buffer);
            sendJson(res, 201, { url: `/api/media/${filename}` });
            return;
          }

          const body =
            req.method === 'GET' ? {} : await readJsonBody(req);

          let record;
          if (actionPath === 'settings' && req.method === 'PATCH') {
            record = store.updateRoomSettings(token, code, body);
          } else if (actionPath === 'teams' && req.method === 'POST') {
            record = store.addTeam(token, code, body);
          } else if (
            actionPath.startsWith('teams/') &&
            req.method === 'PATCH'
          ) {
            const teamId = actionPath.slice(6);
            record = store.updateTeam(token, code, teamId, body);
          } else if (
            actionPath.startsWith('teams/') &&
            req.method === 'DELETE'
          ) {
            const teamId = actionPath.slice(6);
            record = store.removeTeam(token, code, teamId);
          } else if (actionPath === 'assign-team' && req.method === 'POST') {
            record = store.assignParticipantTeam(
              token,
              code,
              body.participantId,
              body.teamId ?? null,
            );
          } else if (actionPath === 'start' && req.method === 'POST') {
            record = store.startGame(token, code);
          } else if (actionPath === 'open-question' && req.method === 'POST') {
            record = store.openQuestion(token, code, body.questionId);
          } else if (actionPath === 'close-question' && req.method === 'POST') {
            record = store.closeQuestion(token, code);
          } else if (actionPath === 'buzzer' && req.method === 'POST') {
            record = store.setBuzzerOpen(token, code, body.open);
          } else if (actionPath === 'timer' && req.method === 'POST') {
            record = store.controlTimer(
              token,
              code,
              body.action,
              body.duration,
            );
          } else if (actionPath === 'video' && req.method === 'POST') {
            record = store.controlVideo(
              token,
              code,
              body.action,
              body.positionSec,
            );
          } else if (actionPath === 'question-video' && req.method === 'POST') {
            record = store.updateQuestionMedia(
              token,
              code,
              body.questionId,
              body,
            );
          } else if (actionPath === 'reveal' && req.method === 'POST') {
            record = store.revealAnswer(token, code);
          } else if (actionPath === 'hide' && req.method === 'POST') {
            record = store.hideAnswer(token, code);
          } else if (actionPath === 'reject-buzz' && req.method === 'POST') {
            record = store.rejectBuzz(token, code);
          } else if (actionPath === 'award' && req.method === 'POST') {
            record = store.awardQuestion(token, code, body.teamId, body.questionId);
          } else if (actionPath === 'no-points' && req.method === 'POST') {
            record = store.finishQuestionNoPoints(token, code, body.questionId);
          } else if (actionPath === 'undo' && req.method === 'POST') {
            record = store.undoLastScore(token, code);
          } else if (actionPath === 'adjust-score' && req.method === 'POST') {
            record = store.manualAdjustScore(
              token,
              code,
              body.teamId,
              body.delta,
              body.reason,
            );
          } else if (actionPath === 'next-round' && req.method === 'POST') {
            record = store.startNextRound(
              token,
              code,
              body.keepScores !== false,
            );
          } else if (actionPath === 'finish' && req.method === 'POST') {
            record = store.finishGame(token, code);
          } else if (actionPath === 'close-room' && req.method === 'POST') {
            record = store.closeRoom(token, code);
            broadcastRoomClosed(record.room.id, record.room.code);
            sendJson(res, 200, store.getSnapshot(record, 'HOST', null));
            return;
          } else {
            sendJson(res, 404, { code: 'NOT_FOUND', message: 'Бағыт табылмады.' });
            return;
          }

          broadcastRoom(record);
          const hostPart = record.participants.find((p) => p.role === 'HOST');
          sendJson(res, 200, store.getSnapshot(record, 'HOST', hostPart?.id));
          return;
        }
      }

      // Static file serving for single-service cloud hosting (Render / Railway)
      if (serveStatic && !pathname.startsWith('/api/') && fs.existsSync(DIST_DIR) && req.method === 'GET') {
        const safePath = pathname === '/' ? '/index.html' : pathname;
        const resolved = path.resolve(DIST_DIR, `.${safePath}`);
        if (
          resolved.startsWith(DIST_DIR) &&
          fs.existsSync(resolved) &&
          fs.statSync(resolved).isFile()
        ) {
          const ext = path.extname(resolved).toLowerCase();
          const isHashedAsset = resolved.includes(`${path.sep}assets${path.sep}`);
          serveFileWithRange(
            req,
            res,
            resolved,
            MIME_TYPES[ext] || 'application/octet-stream',
            isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
          );
          return;
        }
        const indexHtml = path.join(DIST_DIR, 'index.html');
        if (fs.existsSync(indexHtml)) {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache',
          });
          fs.createReadStream(indexHtml).pipe(res);
          return;
        }
      }

      sendJson(res, 404, { code: 'NOT_FOUND', message: 'Ресурс табылмады.' });
    } catch (err) {
      if (err instanceof ApiError) {
        sendJson(res, err.status, { code: err.code, message: err.message });
      } else {
        sendJson(res, 500, {
          code: 'INTERNAL_ERROR',
          message: 'Серверлік қате орын алды.',
        });
      }
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  server.on('upgrade', (request, socket, head) => {
    const urlObj = new URL(request.url || '/', 'http://localhost');
    if (urlObj.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const code = urlObj.searchParams.get('code') || '';
    const token = urlObj.searchParams.get('token') || '';
    const view = urlObj.searchParams.get('view') || '';

    try {
      let role = 'SPECTATOR';
      let participantId = null;
      let record;

      if (view === 'projector' && !token) {
        record = store.getRoomByCode(code);
      } else {
        const auth = store.requireAuth(token, code);
        record = auth.record;
        role = auth.participant.role;
        participantId = auth.participant.id;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, { record, role, participantId, token });
      });
    } catch {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
    }
  });

  wss.on('connection', (ws, ctx) => {
    const { record, role, participantId, token } = ctx;
    const roomId = record.room.id;

    if (!roomSockets.has(roomId)) {
      roomSockets.set(roomId, new Set());
    }
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    const entry = { ws, role, participantId, token };
    roomSockets.get(roomId).add(entry);

    if (token) {
      store.setPresence(token, true);
    }

    // Send initial role-sanitized snapshot + notify room of online status
    broadcastRoom(record);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg?.type === 'PING') {
          ws.send(JSON.stringify({ type: 'PONG', serverTime: Date.now() }));
        }
      } catch {
        // Ignore invalid WS frame
      }
    });

    ws.on('close', () => {
      const set = roomSockets.get(roomId);
      if (set) {
        set.delete(entry);
        if (set.size === 0) roomSockets.delete(roomId);
      }
      if (token && ![...(set ?? [])].some((client) => client.token === token && client.ws.readyState === 1)) {
        const updatedRecord = store.setPresence(token, false);
        if (updatedRecord) broadcastRoom(updatedRecord);
      }
    });
  });

  // Authoritative countdown & timer expiry watcher
  const tickInterval = setInterval(() => {
    for (const record of store.rooms.values()) {
      if (record.room.status === 'closed') continue;
      const prevStatus = record.room.status;
      const prevExpired = record.session.timerExpired;
      store.syncDynamicTimers(record);
      if (
        record.room.status !== prevStatus ||
        record.session.timerExpired !== prevExpired
      ) {
        broadcastRoom(record);
      }
    }
  }, 400);

  // WebSocket keepalive heartbeat for reverse proxies (Render / Railway / Cloudflare)
  const keepaliveInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
  }, 25_000);

  return {
    server,
    wss,
    store,
    start: () =>
      new Promise((resolve) => {
        server.listen(port, '0.0.0.0', () => {
          const addr = server.address();
          resolve(typeof addr === 'object' && addr ? addr.port : port);
        });
      }),
    close: () =>
      new Promise((resolve) => {
        clearInterval(tickInterval);
        clearInterval(keepaliveInterval);
        store.flushToDisk();
        for (const ws of wss.clients) {
          ws.terminate();
        }
        wss.close(() => {
          server.close(() => resolve());
        });
      }),
  };
}

// Run directly if invoked via `node server/index.mjs`
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const instance = createZerdeServer();
  instance.start().then((listeningPort) => {
    console.log(
      `[ZERDE Multiplayer] HTTP + WebSocket сервері қосылды: http://0.0.0.0:${listeningPort}`,
    );
  });

  const gracefulExit = () => {
    instance.close().then(() => process.exit(0));
  };
  process.on('SIGINT', gracefulExit);
  process.on('SIGTERM', gracefulExit);
}
