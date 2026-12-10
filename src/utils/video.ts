import type {
  QuestionType,
  QuestionVideoMedia,
  VideoPlaybackState,
  VideoSourceKind,
} from '../types/game';

export type ParsedVideoResult =
  | {
      valid: true;
      sourceKind: VideoSourceKind;
      normalizedSrc: string;
      embedUrl?: string;
      startSeconds?: number;
      endSeconds?: number;
      provider: 'youtube' | 'vimeo' | 'file';
    }
  | {
      valid: false;
      error: string;
    };

export function createIdleVideoPlayback(): VideoPlaybackState {
  return {
    stage: 'question',
    isPlaying: false,
    positionSec: 0,
    startedAt: null,
    syncSeq: 0,
  };
}

export function createInitialVideoPlaybackForQuestion(
  q?: { type?: QuestionType; video?: QuestionVideoMedia | null } | null,
): VideoPlaybackState {
  if (q?.type === 'video') {
    return {
      stage: 'video',
      isPlaying: false,
      positionSec: Math.max(0, Number(q.video?.startSeconds) || 0),
      startedAt: null,
      syncSeq: 1,
    };
  }
  return createIdleVideoPlayback();
}

function extractYouTubeId(urlObj: URL): string | null {
  const host = urlObj.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'youtu.be') {
    const seg = urlObj.pathname.split('/').filter(Boolean)[0];
    return seg || null;
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (urlObj.pathname === '/watch') {
      return urlObj.searchParams.get('v');
    }
    const parts = urlObj.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && (parts[0] === 'embed' || parts[0] === 'shorts')) {
      return parts[1];
    }
  }
  return null;
}

function extractVimeoId(urlObj: URL): string | null {
  const host = urlObj.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'vimeo.com') {
    const seg = urlObj.pathname.split('/').filter(Boolean)[0];
    return seg && /^[0-9]+$/.test(seg) ? seg : null;
  }
  if (host === 'player.vimeo.com') {
    const parts = urlObj.pathname.split('/').filter(Boolean);
    if (parts[0] === 'video' && parts[1] && /^[0-9]+$/.test(parts[1])) {
      return parts[1];
    }
  }
  return null;
}

export function buildYouTubeEmbedUrl(
  videoId: string,
  opts?: { startSeconds?: number; endSeconds?: number },
): string {
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    enablejsapi: '1',
    playsinline: '1',
  });
  if (typeof opts?.startSeconds === 'number' && opts.startSeconds > 0) {
    params.set('start', String(Math.floor(opts.startSeconds)));
  }
  if (
    typeof opts?.endSeconds === 'number' &&
    opts.endSeconds > (opts.startSeconds ?? 0)
  ) {
    params.set('end', String(Math.floor(opts.endSeconds)));
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

function readSeconds(value: string | null): number | undefined {
  return value && /^\d+s?$/.test(value) ? Number.parseInt(value, 10) : undefined;
}

export function parseVideoInputUrl(
  rawUrl: string,
  opts?: { startSeconds?: number; endSeconds?: number },
): ParsedVideoResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Видео сілтемесін немесе файл жолын енгізіңіз.' };
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:')) {
    return { valid: false, error: 'Қауіпсіздік себебімен бұл сілтеме пішімі жарамсыз.' };
  }

  if (trimmed.startsWith('/') || trimmed.startsWith('blob:')) {
    return {
      valid: true,
      sourceKind: 'file',
      normalizedSrc: trimmed,
      provider: 'file',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Жарамды https:// сілтемесін немесе /videos/... файл жолын енгізіңіз.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'Тек http://, https:// немесе жергілікті /videos/... жолдары қолданылады.',
    };
  }

  const ytId = extractYouTubeId(parsed);
  if (ytId) {
    const startSeconds = opts?.startSeconds ?? readSeconds(parsed.searchParams.get('start') ?? parsed.searchParams.get('t'));
    const requestedEnd = opts?.endSeconds ?? readSeconds(parsed.searchParams.get('end'));
    const endSeconds = requestedEnd !== undefined && requestedEnd > (startSeconds ?? 0)
      ? requestedEnd
      : undefined;
    const embedUrl = buildYouTubeEmbedUrl(ytId, { startSeconds, endSeconds });
    return {
      valid: true,
      sourceKind: 'embed',
      normalizedSrc: embedUrl,
      embedUrl,
      startSeconds,
      endSeconds,
      provider: 'youtube',
    };
  }

  const vimeoId = extractVimeoId(parsed);
  if (vimeoId) {
    const embedUrl = `https://player.vimeo.com/video/${encodeURIComponent(vimeoId)}`;
    return {
      valid: true,
      sourceKind: 'embed',
      normalizedSrc: embedUrl,
      embedUrl,
      provider: 'vimeo',
    };
  }

  return {
    valid: true,
    sourceKind: 'file',
    normalizedSrc: trimmed,
    provider: 'file',
  };
}

export function getEmbedSrc(video?: QuestionVideoMedia | null): string | null {
  if (!video || video.sourceKind !== 'embed' || !video.src.trim()) {
    return null;
  }
  const parsed = parseVideoInputUrl(video.src, {
    startSeconds: video.startSeconds,
    endSeconds: video.endSeconds,
  });
  if (!parsed.valid || parsed.sourceKind !== 'embed') {
    return null;
  }
  return parsed.embedUrl ?? parsed.normalizedSrc;
}

export function getYouTubeWatchUrl(embedSrc: string): string {
  const embed = new URL(embedSrc);
  const watch = new URL('https://www.youtube.com/watch');
  watch.searchParams.set('v', decodeURIComponent(embed.pathname.split('/').at(-1) ?? ''));
  const start = embed.searchParams.get('start');
  if (start) watch.searchParams.set('t', `${start}s`);
  return watch.href;
}
