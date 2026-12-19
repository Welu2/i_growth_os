import { useEffect, useRef, useState } from 'react';
import { Play, Check, Plus, ExternalLink } from 'lucide-react';
import { parseVideo } from '../domain/model';
import type { LearningEvidence } from '../domain/videoLearning';
import { runtime } from '../services/youtube';
import { VideoPreview } from '../components/VideoPreview';

export function LearningVideoResults({ results, evidence, online, selecting, onChoose }: {
  results: LearningEvidence[]; evidence: LearningEvidence[]; online: boolean; selecting: boolean;
  onChoose: (source: LearningEvidence, checked: boolean) => void;
}) {
  const feed = useRef<HTMLElement>(null);
  const [autoplay, setAutoplay] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches && !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
  const [active, setActive] = useState<string | null>(null);
  const choosePreview = useRef<(id: string) => void>(() => {});
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => { if (media.matches) setAutoplay(false); };
    media.addEventListener('change', change); return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    if (!feed.current) return;
    const root = feed.current.closest('dialog');
    const scrollTarget = root ?? window;
    const previews = [...feed.current.querySelectorAll<HTMLElement>('[data-preview-id]')];
    const visible = new Map<string, number>();
    let preferred: string | null = null, timer: ReturnType<typeof setTimeout> | undefined;
    const pick = () => {
      if (document.hidden || !online) { setActive(null); return; }
      if (preferred && !visible.has(preferred)) preferred = null;
      const bounds = root?.getBoundingClientRect();
      const center = bounds ? (bounds.top + 80 + bounds.bottom) / 2 : innerHeight / 2;
      const best = previews.filter((node) => visible.has(node.dataset.previewId!)).sort((a, b) => {
        const first = a.getBoundingClientRect(), second = b.getBoundingClientRect();
        const distance = Math.abs((first.top + first.bottom) / 2 - center) - Math.abs((second.top + second.bottom) / 2 - center);
        // Fractional column widths must not randomly favor a different card in the same row.
        return Math.abs(distance) > 8 ? distance : first.left - second.left;
      })[0]?.dataset.previewId ?? null;
      setActive(preferred ?? (autoplay ? best : null));
    };
    choosePreview.current = (id) => { preferred = id; pick(); };
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.previewId!;
        if (entry.isIntersecting && entry.intersectionRatio >= .65) visible.set(id, entry.intersectionRatio);
        else visible.delete(id);
      }
      // Stop immediately when a preview leaves view; wait briefly before starting its replacement.
      setActive((current) => current && visible.has(current) && !document.hidden && online ? current : null);
      clearTimeout(timer); timer = setTimeout(pick, 180);
    }, { root, rootMargin: '-80px 0px 0px 0px', threshold: [0, .25, .5, .65, .85, 1] });
    previews.forEach((node) => observer.observe(node));
    const scroll = () => { if (autoplay) preferred = null; clearTimeout(timer); timer = setTimeout(pick, 180); };
    scrollTarget.addEventListener('scroll', scroll, { passive: true });
    document.addEventListener('visibilitychange', pick);
    return () => { observer.disconnect(); clearTimeout(timer); scrollTarget.removeEventListener('scroll', scroll); document.removeEventListener('visibilitychange', pick); choosePreview.current = () => {}; };
  }, [results, online, autoplay]);
  return <section className="learning-feed" ref={feed} aria-label="Video results">
    <div className="learning-feed-heading">{selecting && <p>{evidence.length} of 5 videos selected</p>}
      <label className="toggle-row learning-autoplay"><span>Autoplay previews</span><input type="checkbox" checked={autoplay} onChange={(event) => { setActive(null); setAutoplay(event.target.checked); }} /></label>
    </div>
    <div className="learning-video-grid">{results.map((source) => {
      const video = parseVideo(source.url);
      const id = video.provider === 'YouTube' ? new URL(video.url).searchParams.get('v') : null;
      const chosen = evidence.some((item) => item.id === source.id);
      return <article key={source.id} className="learning-video-card" aria-label={source.title} data-selected={chosen}>
        <div className="learning-video-media" data-preview-id={source.id} data-active={active === source.id} onPointerMove={(event) => { if (autoplay && event.pointerType === 'mouse') choosePreview.current(source.id); }}>
          {active === source.id && online && id ? <VideoPreview embed={video.embed} title={source.title} /> : <button type="button" className="learning-video-preview" aria-label={`Play preview: ${source.title}`} disabled={!online} onClick={() => choosePreview.current(source.id)}>
            {id && <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
            <span className="learning-video-play"><Play size={24} fill="currentColor" aria-hidden="true" /><span className="sr-only">Play preview</span></span>
            {source.durationSeconds !== null && <span className="learning-video-duration">{runtime(source.durationSeconds)}</span>}
          </button>}
        </div>
        <div className="learning-video-info"><h4>{source.title}</h4><span className="learning-video-meta">{video.provider}{source.durationSeconds !== null && ` · ${runtime(source.durationSeconds)}`}</span>
          <div className="learning-video-actions">{selecting && <label className={`learning-video-select ${chosen ? 'chosen' : ''}`}><input type="checkbox" aria-label={`Choose ${source.title}`} checked={chosen} disabled={!chosen && evidence.length >= 5} onChange={(event) => onChoose(source, event.target.checked)} />{chosen ? <Check size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}<span>{chosen ? 'Added to plan' : 'Add to plan'}</span></label>}
            <a className="learning-video-original" href={video.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${source.title} on ${video.provider}`}><ExternalLink size={17} aria-hidden="true" /> YouTube</a>
          </div>
          {!online && <p className="fine-print">Reconnect to watch this video.</p>}
        </div>
      </article>;
    })}</div>
  </section>;
}
