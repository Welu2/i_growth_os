export type YoutubePlayer = {
  getCurrentTime: () => number; getPlayerState: () => number; getPlaybackRate: () => number;
  mute: () => void; playVideo: () => void; destroy: () => void;
};
type Youtube = { Player: new (element: HTMLIFrameElement, options: { events: {
  onReady: (event: { target: YoutubePlayer }) => void; onError: () => void; onAutoplayBlocked?: () => void;
} }) => YoutubePlayer };
const youtubeWindow = window as Window & { YT?: Youtube; onYouTubeIframeAPIReady?: () => void };
let loading: Promise<Youtube> | undefined;

// Shared by saved-resource tracking and feed previews so API-ready callbacks cannot collide.
export function loadYoutube(): Promise<Youtube> {
  if (youtubeWindow.YT?.Player) return Promise.resolve(youtubeWindow.YT);
  if (loading) return loading;
  loading = new Promise<Youtube>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => { clearTimeout(timer); script.remove(); reject(new Error('Player controls unavailable.')); };
    const timer = setTimeout(fail, 15_000);
    youtubeWindow.onYouTubeIframeAPIReady = () => { clearTimeout(timer); if (youtubeWindow.YT) resolve(youtubeWindow.YT); else fail(); };
    script.src = 'https://www.youtube.com/iframe_api'; script.onerror = fail; document.head.append(script);
  }).catch((error: unknown) => { loading = undefined; throw error; });
  return loading;
}
