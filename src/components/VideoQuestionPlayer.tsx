import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Film,
  Link2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Upload,
  Volume2,
} from 'lucide-react';
import type { QuestionVideoMedia, VideoPlaybackState } from '../types/game';
import { getEmbedSrc, getYouTubeWatchUrl, parseVideoInputUrl } from '../utils/video';
import { loadYouTubeIframeApi, type YouTubePlayer } from '../utils/youtubePlayer';

interface VideoQuestionPlayerProps {
  questionId: string;
  video?: QuestionVideoMedia | null;
  playback: VideoPlaybackState;
  serverOffsetMs?: number;
  isHost: boolean;
  isMultiplayer: boolean;
  compact?: boolean;
  onControl: (
    action: 'play' | 'pause' | 'seek' | 'show_question' | 'show_video',
    positionSec?: number,
  ) => void;
  onAttachVideo: (video: QuestionVideoMedia) => Promise<void> | void;
  onUploadVideoFile?: (file: File) => Promise<{ url: string }>;
  onApplyJokerSuitAlternative?: () => Promise<void> | void;
}

export const VideoQuestionPlayer: React.FC<VideoQuestionPlayerProps> = ({
  questionId,
  video,
  playback,
  serverOffsetMs = 0,
  isHost,
  isMultiplayer,
  compact = false,
  onControl,
  onAttachVideo,
  onUploadVideoFile,
  onApplyJokerSuitAlternative,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const youtubeContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoAdvancedRef = useRef(false);
  const onControlRef = useRef(onControl);
  const lastYouTubeSync = useRef<{ player: YouTubePlayer; seq: number } | null>(null);

  const [urlInput, setUrlInput] = useState(getEmbedSrc(video) || video?.src || '');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [needsSoundUnlock, setNeedsSoundUnlock] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [youtubePlayer, setYoutubePlayer] = useState<YouTubePlayer | null>(null);

  const srcTrimmed = video?.src?.trim() || '';
  const hasClip = Boolean(srcTrimmed);
  const embedSrc = video?.sourceKind === 'embed' ? getEmbedSrc(video) : null;
  const youtubeSrc = embedSrc?.startsWith('https://www.youtube-nocookie.com/') ? embedSrc : null;
  const youtubeWatchUrl = youtubeSrc && getYouTubeWatchUrl(youtubeSrc);
  const videoTitle = video?.title || questionId;

  useEffect(() => {
    onControlRef.current = onControl;
  }, [onControl]);

  useEffect(() => {
    setUrlInput(embedSrc || video?.src || '');
    setMediaError(false);
    setNeedsSoundUnlock(false);
    autoAdvancedRef.current = false;
  }, [embedSrc, questionId, video?.src]);

  useEffect(() => {
    autoAdvancedRef.current = false;
  }, [playback.stage, questionId]);

  // Authoritative sync for HTML5 <video>
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !hasClip || video?.sourceKind !== 'file') return;

    const targetSec =
      playback.isPlaying && playback.startedAt !== null
        ? playback.positionSec +
          Math.max(0, (Date.now() + serverOffsetMs - playback.startedAt) / 1000)
        : playback.positionSec;

    if (Math.abs(el.currentTime - targetSec) > 0.75) {
      try {
        el.currentTime = targetSec;
      } catch {
        // Metadata may still be loading
      }
    }

    if (playback.isPlaying) {
      el.play().catch(() => {
        // Fallback to muted autoplay so projector & mobile phones stay visually synced
        el.muted = true;
        setNeedsSoundUnlock(true);
        el.play().catch(() => {});
      });
    } else {
      el.pause();
    }
  }, [
    hasClip,
    video?.sourceKind,
    video?.src,
    playback.isPlaying,
    playback.positionSec,
    playback.startedAt,
    playback.syncSeq,
    serverOffsetMs,
  ]);

  useEffect(() => {
    const container = youtubeContainerRef.current;
    if (!container || !youtubeSrc) return;

    let disposed = false;
    let player: YouTubePlayer | undefined;
    const url = new URL(youtubeSrc);
    url.searchParams.set('origin', window.location.origin);
    const frame = document.createElement('iframe');
    frame.src = url.href;
    frame.title = videoTitle;
    frame.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.className = 'h-full w-full border-0';
    container.append(frame);

    loadYouTubeIframeApi().then((api) => {
      if (disposed) return;
      player = new api.Player(frame, {
        events: {
          onReady: ({ target }) => {
            if (!disposed) setYoutubePlayer(target);
          },
          onStateChange: ({ data }) => {
            if (disposed || !isHost || data !== api.PlayerState.ENDED || autoAdvancedRef.current) return;
            autoAdvancedRef.current = true;
            onControlRef.current('show_question');
          },
          onError: () => {
            if (!disposed) setMediaError(true);
          },
          onAutoplayBlocked: ({ target }) => {
            if (disposed) return;
            target.mute();
            setNeedsSoundUnlock(true);
            target.playVideo();
          },
        },
      });
    }).catch(() => {
      if (!disposed) setMediaError(true);
    });

    return () => {
      disposed = true;
      setYoutubePlayer(null);
      player?.destroy();
      frame.remove();
    };
  }, [isHost, videoTitle, youtubeSrc]);

  useEffect(() => {
    if (!youtubePlayer || !youtubeSrc) return;
    if (lastYouTubeSync.current?.player === youtubePlayer && lastYouTubeSync.current.seq === playback.syncSeq) return;
    lastYouTubeSync.current = { player: youtubePlayer, seq: playback.syncSeq };
    if (!playback.isPlaying) {
      youtubePlayer.pauseVideo();
      return;
    }

    const url = new URL(youtubeSrc);
    const offset = !isHost && playback.startedAt !== null
      ? Math.max(0, (Date.now() + serverOffsetMs - playback.startedAt) / 1000)
      : 0;
    const endSeconds = video?.endSeconds;
    const position = Math.max(video?.startSeconds ?? 0, playback.positionSec + offset);
    if (endSeconds !== undefined && position >= endSeconds) return;
    youtubePlayer.loadVideoById({
      videoId: decodeURIComponent(url.pathname.split('/').at(-1) ?? ''),
      startSeconds: position,
      endSeconds,
    });
  }, [isHost, playback, serverOffsetMs, video?.endSeconds, video?.startSeconds, youtubePlayer, youtubeSrc]);

  // Vimeo players keep their existing playback controls.
  useEffect(() => {
    const frame = iframeRef.current;
    if (!frame?.contentWindow || video?.sourceKind !== 'embed' || !embedSrc) {
      return;
    }
    frame.contentWindow.postMessage(
      JSON.stringify({ method: playback.isPlaying ? 'play' : 'pause' }),
      new URL(embedSrc).origin,
    );
  }, [embedSrc, video?.sourceKind, playback.isPlaying, playback.syncSeq]);

  const handleAttachByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    const parsed = parseVideoInputUrl(urlInput);
    if (!parsed.valid) {
      setUrlError(parsed.error);
      return;
    }
    await onAttachVideo({
      sourceKind: parsed.sourceKind,
      src: parsed.normalizedSrc,
      title: video?.title,
      startSeconds: parsed.startSeconds,
      endSeconds: parsed.endSeconds,
      fallbackNote: video?.fallbackNote,
      ready: true,
    });
    setShowSetup(false);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUrlError(null);

    if (isMultiplayer && onUploadVideoFile) {
      setUploading(true);
      try {
        const res = await onUploadVideoFile(file);
        await onAttachVideo({
          sourceKind: 'file',
          src: res.url,
          title: video?.title || file.name,
          startSeconds: video?.sourceKind === 'file' ? video.startSeconds : undefined,
          endSeconds: video?.sourceKind === 'file' ? video.endSeconds : undefined,
          fallbackNote: video?.fallbackNote,
          ready: true,
        });
        setShowSetup(false);
      } catch (err) {
        setUrlError((err as Error).message);
      } finally {
        setUploading(false);
      }
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    await onAttachVideo({
      sourceKind: 'file',
      src: objectUrl,
      title: video?.title || file.name,
      startSeconds: video?.sourceKind === 'file' ? video.startSeconds : undefined,
      endSeconds: video?.sourceKind === 'file' ? video.endSeconds : undefined,
      fallbackNote: video?.fallbackNote,
      ready: true,
    });
    setShowSetup(false);
  };

  const handleUnlockAudio = () => {
    if (youtubePlayer) {
      youtubePlayer.unMute();
      setNeedsSoundUnlock(false);
      if (playback.isPlaying) youtubePlayer.playVideo();
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    el.muted = false;
    setNeedsSoundUnlock(false);
    if (playback.isPlaying) {
      void el.play().catch(() => {});
    }
  };

  const handleRestartVideo = () => {
    const startSec = Math.max(0, Number(video?.startSeconds) || 0);
    onControl('play', startSec);
  };

  const renderSetupForm = () => (
    <div className="space-y-4 rounded-2xl border border-[#E9BC64]/40 bg-[#091326]/90 p-4 text-left sm:p-5">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#E9BC64]" />
        <div className="space-y-1">
          <div className="font-broadcast text-xs font-extrabold tracking-wider text-[#E9BC64] uppercase">
            {hasClip
              ? 'Видеоүзіндіні ауыстыру немесе баптау'
              : 'Видеоүзінді әлі қосылмаған'}
          </div>
          {video?.fallbackNote && (
            <p className="text-xs leading-relaxed text-[#D0DCEF]">
              {video.fallbackNote}
            </p>
          )}
        </div>
      </div>

      {/* Upload Organizer File */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#10C5C7] px-4 py-2.5 text-xs font-extrabold text-[#091326] transition hover:bg-[#27dcde] disabled:opacity-50"
        >
          <Upload className="h-4 w-4" />
          {uploading
            ? 'Жүктелуде...'
            : 'Файл таңдау (MP4 / WebM / MOV)'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          className="hidden"
          onChange={(e) => void handleFileSelected(e)}
        />

        {questionId === 'W04' && onApplyJokerSuitAlternative && (
          <button
            type="button"
            onClick={() => void onApplyJokerSuitAlternative()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9BC64]/50 bg-[#E9BC64]/12 px-3.5 py-2.5 text-xs font-bold text-[#E9BC64] transition hover:bg-[#E9BC64]/22"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            «Костюм түсі» нұсқасына ауыстыру
          </button>
        )}
      </div>

      {/* Official Embed or Hosted Clip URL */}
      <form onSubmit={(e) => void handleAttachByUrl(e)} className="space-y-2">
        <label className="block text-[11px] font-bold tracking-wider text-[#9BB0CE] uppercase">
          Немесе ресми YouTube / Vimeo сілтемесі · файл жолы:
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9BB0CE]" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://youtube.com/... немесе /videos/clip.mp4"
              className="w-full rounded-xl border border-white/15 bg-[#162640]/80 py-2.5 pr-3 pl-9 text-xs text-[#F4F7FB] placeholder:text-[#6E84A5] focus:border-[#10C5C7] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl border border-[#10C5C7]/60 bg-[#10C5C7]/15 px-4 py-2.5 text-xs font-extrabold text-[#10C5C7] transition hover:bg-[#10C5C7]/25"
          >
            Қосу
          </button>
        </div>
        {urlError && (
          <div className="text-xs font-semibold text-[#FFD2D1]">{urlError}</div>
        )}
      </form>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Player Viewport */}
      {hasClip && !mediaError ? (
        <div className="relative overflow-hidden rounded-2xl border border-[#10C5C7]/45 bg-[#040914] shadow-[0_16px_44px_-12px_rgba(16,197,199,0.38)]">
          {youtubeSrc ? (
            <div ref={youtubeContainerRef} className="aspect-video w-full" />
          ) : video?.sourceKind === 'embed' && embedSrc ? (
            <div className="aspect-video w-full">
              <iframe
                ref={iframeRef}
                src={embedSrc}
                title={videoTitle}
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          ) : (
            <video
              ref={videoRef}
              src={srcTrimmed}
              playsInline
              preload="auto"
              controls={isHost}
              onError={() => setMediaError(true)}
              onTimeUpdate={() => {
                const el = videoRef.current;
                if (
                  isHost &&
                  el &&
                  typeof video?.endSeconds === 'number' &&
                  video.endSeconds > 0 &&
                  el.currentTime >= video.endSeconds &&
                  !autoAdvancedRef.current
                ) {
                  autoAdvancedRef.current = true;
                  onControl('show_question');
                }
              }}
              onEnded={() => {
                if (isHost && !autoAdvancedRef.current) {
                  autoAdvancedRef.current = true;
                  onControl('show_question');
                }
              }}
              className={`mx-auto w-full bg-black object-contain ${
                compact ? 'max-h-56' : 'max-h-[42vh] sm:max-h-[48vh]'
              }`}
            />
          )}

          {needsSoundUnlock && (
            <button
              type="button"
              onClick={handleUnlockAudio}
              className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-xl bg-[#E9BC64] px-3 py-1.5 text-xs font-extrabold text-[#091326] shadow-lg"
            >
              <Volume2 className="h-4 w-4" />
              Дыбысты қосу
            </button>
          )}
        </div>
      ) : mediaError ? (
        <div className="rounded-2xl border border-[#F25F5C]/45 bg-[#32151C]/50 p-6 text-center text-xs text-[#FFD2D1]">
          Видеоүзінді жүктелмеді немесе браузер пішімін оқи алмады.
        </div>
      ) : !isHost ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#10C5C7]/35 bg-[#091326]/85 px-6 py-10 text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#10C5C7]/40 bg-[#10C5C7]/12 text-[#10C5C7]">
            <Film className="h-7 w-7" />
          </div>
          <div className="font-broadcast text-sm font-extrabold tracking-wider text-[#E9BC64] uppercase">
            ВИДЕОСҰРАҚ · ЗЕЙІНДІЛІК
          </div>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-[#B6C7DE] sm:text-sm">
            Жүргізуші видеоүзіндіні іске қосқанша күтіңіз. Үзінді аяқталған соң сұрақ мәтіні ашылады.
          </p>
        </div>
      ) : null}

      {/* Inline Setup Form for Host when missing clip or toggled */}
      {isHost && (!hasClip || showSetup || mediaError) && renderSetupForm()}

      {/* Host Playback & Stage Controls */}
      {isHost && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-[#091326]/80 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {youtubeWatchUrl && (questionId === 'H02' || mediaError) && (
              <a
                href={youtubeWatchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl border border-white/12 bg-white/5 px-3 py-2 text-xs font-semibold text-[#D6E2F3] transition hover:border-white/30"
              >
                YouTube-та ашу
              </a>
            )}
            {hasClip && (
              <>
                {playback.isPlaying ? (
                  <button
                    type="button"
                    onClick={() =>
                      onControl('pause', videoRef.current?.currentTime ?? youtubePlayer?.getCurrentTime())
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E9BC64]/50 bg-[#E9BC64]/15 px-3.5 py-2 text-xs font-bold text-[#E9BC64] transition hover:bg-[#E9BC64]/25"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Кідірту
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onControl('play', videoRef.current?.currentTime)
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#10C5C7] px-3.5 py-2 text-xs font-extrabold text-[#091326] transition hover:bg-[#27dcde]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Ойнату
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleRestartVideo}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#D6E2F3] transition hover:border-white/30"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Басынан
                </button>

                <button
                  type="button"
                  onClick={() => setShowSetup((v) => !v)}
                  className="rounded-xl border border-white/12 bg-white/5 px-3 py-2 text-xs font-semibold text-[#9BB0CE] transition hover:text-[#F4F7FB]"
                >
                  {showSetup ? 'Баптауды жабу' : 'Видеоны ауыстыру'}
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={questionId === 'W04' && (!hasClip || mediaError)}
            onClick={() => onControl('show_question')}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#E9BC64] to-[#f4ce7e] px-5 py-2.5 font-broadcast text-xs font-extrabold tracking-wider text-[#091326] uppercase shadow-[0_8px_22px_-6px_rgba(233,188,100,0.6)] transition enabled:hover:-translate-y-0.5 disabled:opacity-45 sm:text-sm"
          >
            <span>Сұрақты көрсету</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
};
