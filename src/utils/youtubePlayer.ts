export interface YouTubePlayer {
  loadVideoById(clip: { videoId: string; startSeconds: number; endSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  getCurrentTime(): number;
  mute(): void;
  unMute(): void;
  destroy(): void;
}

type PlayerEvent = { target: YouTubePlayer };

interface YouTubeIframeApi {
  Player: new (frame: HTMLIFrameElement, options: {
    events: {
      onReady(event: PlayerEvent): void;
      onStateChange(event: PlayerEvent & { data: number }): void;
      onError(): void;
      onAutoplayBlocked(event: PlayerEvent): void;
    };
  }) => YouTubePlayer;
  PlayerState: { ENDED: number };
}

const youtubeWindow = () => window as Window & {
  YT?: YouTubeIframeApi;
  onYouTubeIframeAPIReady?: () => void;
};

let apiPromise: Promise<YouTubeIframeApi> | undefined;

export function loadYouTubeIframeApi(): Promise<YouTubeIframeApi> {
  const host = youtubeWindow();
  if (host.YT?.Player) return Promise.resolve(host.YT);

  apiPromise ??= new Promise<YouTubeIframeApi>((resolve, reject) => {
    const script = document.createElement('script');
    const previousReady = host.onYouTubeIframeAPIReady;
    host.onYouTubeIframeAPIReady = () => {
      host.onYouTubeIframeAPIReady = previousReady;
      if (host.YT?.Player) resolve(host.YT);
      else reject(new Error('YouTube player could not initialize'));
      previousReady?.();
    };
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      host.onYouTubeIframeAPIReady = previousReady;
      script.remove();
      reject(new Error('YouTube player could not load'));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    apiPromise = undefined;
    throw error;
  });

  return apiPromise;
}
