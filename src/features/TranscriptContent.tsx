import { useState } from 'react';
import { deleteTranscript } from '../data/database';
import { parseVideo } from '../domain/model';
import { searchTranscript, transcriptTime, type Transcript } from '../domain/transcripts';
import { TranscriptImport } from './TranscriptImport';
import type { GrowthController } from '../app/useGrowth';

export function TranscriptContent({ app, resourceId, url, source, ready }: { app: GrowthController; resourceId: string; url: string; source?: Transcript; ready: boolean }) {
  const [importing, setImporting] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const matches = source ? searchTranscript(source, query) : [];
  const video = parseVideo(url);
  return <div className="transcript-content">
    <span className="pill">{!ready ? 'Loading local text…' : source ? 'Local text ready' : 'Link saved · content needed'}</span>
    <details><summary>Transcript and local search</summary><div className="stack">
      <p className="fine-print">{source ? `User-provided · ${source.language} · ${source.segments.length} passages · imported ${new Date(source.importedAt).toLocaleDateString()}. Local only; not automatically shared with AI or synchronized.` : 'Add text to keep and search alongside this video. Saving a link does not retrieve its content.'}</p>
      <button className="secondary-button" disabled={!ready || busy} onClick={() => setImporting(true)}>{source ? 'Replace transcript' : 'Add transcript'}</button>
      {source && <><label>Search transcript<input type="search" value={query} maxLength={200} onChange={(e) => setQuery(e.target.value)} placeholder="Words or a phrase…" /></label>
        <p className="fine-print" role="status">{query.trim() ? `${matches.length}${matches.length === 20 ? '+' : ''} matching passages. Local word matching, not an AI answer.` : 'Search words in your imported text. No network request is made.'}</p>
        <div className="transcript-passages">{matches.map(({ segment, index }) => <blockquote key={index}>
          {segment.start === null ? <span className="pill">Paragraph {index + 1}</span> : <a href={video.provider === 'YouTube' ? `${video.url}&t=${Math.floor(segment.start)}s` : video.url} target="_blank" rel="noopener noreferrer">{transcriptTime(segment.start)} · {video.provider === 'YouTube' ? 'Open moment' : 'Open TikTok'}<span className="sr-only"> (opens a new tab)</span></a>}
          <p>{segment.text}</p></blockquote>)}</div>
        <button className="subtle-button danger" disabled={busy} onClick={() => { if (!window.confirm('Remove the imported transcript? The saved link and your notes will stay.')) return; setBusy(true); setError(''); void deleteTranscript(app.owner, resourceId, source.revision).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not remove transcript.')).finally(() => setBusy(false)); }}>Remove transcript</button>
      </>}
      {error && <p role="alert" className="error">{error}</p>}
    </div></details>
    {importing && <TranscriptImport owner={app.owner} resourceId={resourceId} source={source} onClose={() => setImporting(false)} />}
  </div>;
}
