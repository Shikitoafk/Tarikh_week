import { validateQuestionBank } from '../data/questions';
import type { QuestionVideoMedia } from '../types/game';
import type {
  BuzzSubmitResult,
  CreateRoomPayload,
  JoinRoomPayload,
  MultiplayerTransport,
  RoomPreview,
  RoomSnapshot,
  SessionCredentials,
} from '../types/multiplayer';
import { MULTIPLAYER_SERVER_URL } from './config';

export class HttpApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function getHttpBase(): string {
  if (MULTIPLAYER_SERVER_URL) {
    return MULTIPLAYER_SERVER_URL.replace(/\/$/, '');
  }
  return '';
}

function getWsUrl(query: string): string {
  const base = getHttpBase();
  if (base) {
    const wsBase = base.replace(/^http/i, 'ws');
    return `${wsBase}/ws?${query}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?${query}`;
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    token?: string;
    allowStatuses?: number[];
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`${getHttpBase()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });

  const data = (await res.json().catch(() => ({}))) as T & {
    message?: string;
    code?: string;
  };

  if (!res.ok && !(options.allowStatuses ?? []).includes(res.status)) {
    throw new HttpApiError(
      res.status,
      data.message || (res.status === 404
        ? 'Онлайн ойын сервері осы мекенжайға қосылмаған.'
        : `Сервер қатесі (${res.status})`),
      data.code,
    );
  }

  return data;
}

export async function fetchOrganizerQuestionBank(organizerKey?: string) {
  const data = await apiRequest<{ questions: unknown }>('/api/host/question-bank', {
    method: 'POST',
    body: { organizerKey },
  });
  const result = validateQuestionBank(data.questions);
  if (!result.valid) throw new Error(result.error);
  return result.questions;
}

export function fetchOrganizerSettings() {
  return apiRequest<{ organizerKeyRequired: boolean }>('/api/health');
}

export const wsTransport: MultiplayerTransport = {
  mode: 'ws',

  createRoom(payload: CreateRoomPayload) {
    return apiRequest<{
      credentials: SessionCredentials;
      snapshot: RoomSnapshot;
    }>('/api/rooms', {
      method: 'POST',
      body: payload,
    });
  },

  previewRoom(code: string) {
    return apiRequest<RoomPreview>(
      `/api/rooms/${encodeURIComponent(code.trim())}/preview`,
    );
  },

  joinRoom(payload: JoinRoomPayload) {
    return apiRequest<{
      credentials: SessionCredentials;
      snapshot: RoomSnapshot;
    }>(`/api/rooms/${encodeURIComponent(payload.code.trim())}/join`, {
      method: 'POST',
      body: payload,
    });
  },

  reconnect(credentials) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/state`,
      { token: credentials.token },
    );
  },

  fetchProjectorSnapshot(code: string) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(code.trim())}/projector`,
    );
  },

  selectTeam(credentials, teamId) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/team`,
      {
        method: 'POST',
        token: credentials.token,
        body: { teamId },
      },
    );
  },

  submitBuzz(credentials, questionId) {
    return apiRequest<BuzzSubmitResult>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/buzz`,
      {
        method: 'POST',
        token: credentials.token,
        body: { questionId },
        allowStatuses: [409],
      },
    );
  },

  async leaveRoom(credentials) {
    await apiRequest(`/api/rooms/${encodeURIComponent(credentials.code)}/leave`, {
      method: 'POST',
      token: credentials.token,
    }).catch(() => {});
  },

  updateRoomSettings(credentials, patch) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/settings`,
      {
        method: 'PATCH',
        token: credentials.token,
        body: patch,
      },
    );
  },

  addTeam(credentials, team) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/teams`,
      {
        method: 'POST',
        token: credentials.token,
        body: team,
      },
    );
  },

  updateTeam(credentials, teamId, patch) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/teams/${encodeURIComponent(teamId)}`,
      {
        method: 'PATCH',
        token: credentials.token,
        body: patch,
      },
    );
  },

  removeTeam(credentials, teamId) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/teams/${encodeURIComponent(teamId)}`,
      {
        method: 'DELETE',
        token: credentials.token,
      },
    );
  },

  assignParticipantTeam(credentials, participantId, teamId) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/assign-team`,
      {
        method: 'POST',
        token: credentials.token,
        body: { participantId, teamId },
      },
    );
  },

  startGame(credentials) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/start`,
      {
        method: 'POST',
        token: credentials.token,
      },
    );
  },

  openQuestion(credentials, questionId) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/open-question`,
      {
        method: 'POST',
        token: credentials.token,
        body: { questionId },
      },
    );
  },

  closeQuestion(credentials) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/close-question`,
      {
        method: 'POST',
        token: credentials.token,
      },
    );
  },

  setBuzzerOpen(credentials, open) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/buzzer`,
      {
        method: 'POST',
        token: credentials.token,
        body: { open },
      },
    );
  },

  controlTimer(credentials, action, duration) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/timer`,
      {
        method: 'POST',
        token: credentials.token,
        body: { action, duration },
      },
    );
  },

  controlVideo(credentials, action, positionSec) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/video`,
      {
        method: 'POST',
        token: credentials.token,
        body: { action, positionSec },
      },
    );
  },

  updateQuestionMedia(
    credentials,
    questionId,
    patch: {
      video?: QuestionVideoMedia | null;
      question?: string;
      answer?: string;
      hint?: string;
    },
  ) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/question-video`,
      {
        method: 'POST',
        token: credentials.token,
        body: { questionId, ...patch },
      },
    );
  },

  async uploadQuestionVideo(credentials, file) {
    const res = await fetch(
      `${getHttpBase()}/api/rooms/${encodeURIComponent(credentials.code)}/host/upload-video`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${credentials.token}`,
          'Content-Type': file.type || 'video/mp4',
        },
        body: file,
      },
    );
    const data = (await res.json().catch(() => ({}))) as {
      url?: string;
      message?: string;
      code?: string;
    };
    if (!res.ok || !data.url) {
      throw new HttpApiError(
        res.status,
        data.message || `Видео жүктеу қатесі (${res.status})`,
        data.code,
      );
    }
    const base = getHttpBase();
    const resolvedUrl =
      base && data.url.startsWith('/') ? `${base}${data.url}` : data.url;
    return { url: resolvedUrl };
  },

  revealAnswer(credentials) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/reveal`,
      {
        method: 'POST',
        token: credentials.token,
      },
    );
  },

  hideAnswer(credentials) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/hide`,
      {
        method: 'POST',
        token: credentials.token,
      },
    );
  },

  rejectBuzz(credentials) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/reject-buzz`,
      {
        method: 'POST',
        token: credentials.token,
      },
    );
  },

  awardQuestion(credentials, teamId, questionId) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/award`,
      {
        method: 'POST',
        token: credentials.token,
        body: { teamId, questionId },
      },
    );
  },

  finishQuestionNoPoints(credentials, questionId) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/no-points`,
      {
        method: 'POST',
        token: credentials.token,
        body: { questionId },
      },
    );
  },

  undoLastScore(credentials) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/undo`,
      {
        method: 'POST',
        token: credentials.token,
      },
    );
  },

  manualAdjustScore(credentials, teamId, delta, reason) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/adjust-score`,
      {
        method: 'POST',
        token: credentials.token,
        body: { teamId, delta, reason },
      },
    );
  },

  startNextRound(credentials, keepScores) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/next-round`,
      {
        method: 'POST',
        token: credentials.token,
        body: { keepScores },
      },
    );
  },

  finishGame(credentials) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/finish`,
      {
        method: 'POST',
        token: credentials.token,
      },
    );
  },

  closeRoom(credentials) {
    return apiRequest<RoomSnapshot>(
      `/api/rooms/${encodeURIComponent(credentials.code)}/host/close-room`,
      {
        method: 'POST',
        token: credentials.token,
      },
    );
  },

  subscribe(params, callbacks) {
    let closed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const query =
      params.kind === 'auth'
        ? `code=${encodeURIComponent(params.credentials.code)}&token=${encodeURIComponent(params.credentials.token)}`
        : `code=${encodeURIComponent(params.code)}&view=projector`;

    const connect = () => {
      if (closed) return;
      callbacks.onStatusChange(attempt === 0 ? 'connecting' : 'reconnecting');

      socket = new WebSocket(getWsUrl(query));

      socket.onopen = () => {
        if (closed) return;
        attempt = 0;
        callbacks.onStatusChange('connected');
        pingTimer = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'PING' }));
          }
        }, 12_000);
      };

      socket.onmessage = (event) => {
        if (closed) return;
        try {
          const msg = JSON.parse(String(event.data)) as
            | { type: 'SNAPSHOT'; snapshot: RoomSnapshot }
            | { type: 'ROOM_CLOSED'; message?: string }
            | { type: 'PONG'; serverTime: number };
          if (msg.type === 'SNAPSHOT') {
            callbacks.onSnapshot(msg.snapshot);
          } else if (msg.type === 'ROOM_CLOSED') {
            callbacks.onError?.(msg.message || 'Бөлме жабылды.');
            callbacks.onStatusChange('error');
            closed = true;
            socket?.close();
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      socket.onclose = () => {
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (closed) return;
        const delay = Math.min(8000, 1000 * 2 ** Math.min(attempt, 3));
        attempt += 1;
        callbacks.onStatusChange('reconnecting');
        reconnectTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        // onclose handles reconnect cleanly
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      socket?.close();
    };
  },
};
