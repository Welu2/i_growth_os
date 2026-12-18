import type { Transcript } from '../domain/transcripts';
import { deleteTranscript } from '../data/database';
import type { GrowthController } from '../app/useGrowth';

export function UnlinkedTranscripts({ sources, app }: { sources: Transcript[]; app: GrowthController }) {
  if (!sources.length) return null;
  return <section className="callout stack" aria-label="Transcripts to recover"><h3>Keep your imported text</h3><p>A saved link could not be synchronized. These transcripts are retained on this device and included in backups. Download the text, open the saved video you want, and import it there.</p>
    {sources.map((source) => <div className="stack" key={source.resourceId}><strong>{source.name}</strong><div className="button-row"><button className="secondary-button" onClick={() => {
      const url = URL.createObjectURL(new Blob([source.original], { type: 'text/plain;charset=utf-8' }));
      const link = document.createElement('a'); link.href = url; link.download = `transcript.${source.format === 'text' ? 'txt' : source.format}`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}>Download transcript</button><button className="subtle-button danger" onClick={() => {
      if (window.confirm('Permanently remove this unlinked transcript? Download it first if you want to keep it.')) void deleteTranscript(app.owner, source.resourceId, source.revision).catch((error: unknown) => app.setError(error instanceof Error ? error.message : 'Could not remove transcript.'));
    }}>Remove unlinked transcript</button></div></div>)}
  </section>;
}
