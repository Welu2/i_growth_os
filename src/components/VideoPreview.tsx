import { useEffect, useRef, useState } from 'react';
import { loadYoutube, type YoutubePlayer } from '../services/youtubePlayer';

/** Ephemeral, muted preview. It never creates resources, progress events or rewards. */
export function VideoPreview({ embed, title }: { embed: string; title: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState('Muted preview · use the player controls for sound.');
  useEffect(() => {
    let disposed = false, player: YoutubePlayer | undefined;
    const iframe = document.createElement('iframe');
    const url = new URL(embed);
    url.searchParams.set('playsinline', '1'); url.searchParams.set('enablejsapi', '1'); url.searchParams.set('origin', location.origin);
    iframe.src = url.href; iframe.title = `Preview: ${title}`;
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    container.current!.append(iframe);
    void loadYoutube().then((youtube) => {
      if (disposed) return;
      player = new youtube.Player(iframe, { events: {
        onReady: ({ target }) => { if (!disposed) { target.mute(); target.playVideo(); } },
        onError: () => { if (!disposed) setMessage('This video cannot play here. Use the YouTube link below.'); },
        onAutoplayBlocked: () => { if (!disposed) setMessage('Tap Play in the video to start. Your browser paused autoplay.'); },
      } });
    }).catch(() => { if (!disposed) setMessage('Tap Play in the video to start.'); });
    return () => { disposed = true; player?.destroy(); iframe.remove(); };
  }, [embed, title]);
  return <><div className="learning-video-player" ref={container} /><span className="learning-preview-status" role="status">{message}</span></>;
}
