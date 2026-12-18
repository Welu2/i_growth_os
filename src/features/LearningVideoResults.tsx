import { useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import { parseVideo } from '../domain/model';
import type { LearningEvidence } from '../domain/videoLearning';
import { runtime } from '../services/youtube';

export function LearningVideoResults({ results, evidence, online, onChoose }: {
  results: LearningEvidence[]; evidence: LearningEvidence[]; online: boolean;
  onChoose: (source: LearningEvidence, checked: boolean) => void;
}) {
  const [active, setActive] = useState<string | null>(null);
  return <section className="stack"><h3>Choose your videos</h3>
    <p>Watch here, then choose videos for your plan. Longer videos can be used in short portions.</p>
    {results.map((source) => <VideoResult key={source.id} source={source} active={active === source.id} online={online}
      chosen={evidence.some((item) => item.id === source.id)} onChoose={onChoose}
      onPreview={() => setActive(source.id)} onClose={() => setActive(null)} />)}
  </section>;
}

function VideoResult({ source, active, chosen, online, onChoose, onPreview, onClose }: {
  source: LearningEvidence; active: boolean; chosen: boolean; online: boolean;
  onChoose: (source: LearningEvidence, checked: boolean) => void; onPreview: () => void; onClose: () => void;
}) {
  const previewButton = useRef<HTMLButtonElement>(null);
  const video = parseVideo(source.url);
  const id = video.provider === 'YouTube' ? new URL(video.url).searchParams.get('v') : null;
  const embed = `${video.embed}${id ? '?playsinline=1' : ''}`;
  return <article className="learning-source learning-video-card" aria-label={source.title}>
    {active && online ? <div className="learning-video-player">
      <iframe title={`Preview: ${source.title}`} src={embed} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      <button type="button" className="subtle-button" onClick={() => { onClose(); requestAnimationFrame(() => previewButton.current?.focus()); }}><X size={16} aria-hidden="true" /> Close preview</button>
    </div> : <button ref={previewButton} type="button" className="learning-video-preview" aria-label={`Watch here: ${source.title}`} disabled={!online} onClick={onPreview}>
      {id && <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
      <span className="learning-video-play"><Play size={24} fill="currentColor" aria-hidden="true" /> Watch here</span>
    </button>}
    <div className="learning-video-info">
      <span className="learning-video-meta">{video.provider}{source.durationSeconds !== null && ` · ${runtime(source.durationSeconds)}`}</span>
      <h4>{source.title}</h4>
      <label className="toggle-row"><span>Use in my plan</span><input type="checkbox" aria-label={`Choose ${source.title}`} checked={chosen} onChange={(event) => onChoose(source, event.target.checked)} /></label>
      {!online && <p className="fine-print">Reconnect to watch this video.</p>}
      <a className="learning-video-original" href={video.url} target="_blank" rel="noopener noreferrer">Open on {video.provider} ↗</a>
      {active && online && <p className="fine-print">If the video cannot play here, use the original link above.</p>}
    </div>
  </article>;
}
