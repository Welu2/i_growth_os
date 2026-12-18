import { useEffect, useId, useRef, useState } from 'react';
import { Modal } from '../components/Modal';
import { saveTranscript } from '../data/database';
import { MAX_TRANSCRIPT_BYTES, parseTranscript, transcriptTime, type SourceInput, type Transcript, type TranscriptSegment } from '../domain/transcripts';

export function TranscriptImport({ owner, resourceId, source, onClose }: { owner: string; resourceId: string; source?: Transcript; onClose: () => void }) {
  const textId = useId();
  const [input, setInput] = useState<SourceInput>({ resourceId, format: source?.format ?? 'text', original: source?.original ?? '', name: source?.name ?? 'Pasted transcript', language: source?.language ?? 'Unspecified' });
  const [revision] = useState(source?.revision ?? null);
  const [preview, setPreview] = useState<TranscriptSegment[]>();
  const [permission, setPermission] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);
  function change(changes: Partial<SourceInput>) { generation.current++; setInput((old) => ({ ...old, ...changes })); setPreview(undefined); setPermission(false); setError(''); }
  async function readFile(file: File) {
    const token = ++generation.current;
    setPreview(undefined); setPermission(false); setError(''); setBusy(true);
    try {
      if (file.size > MAX_TRANSCRIPT_BYTES) throw new Error('Choose a transcript no larger than 256 KiB.');
      const extension = file.name.split('.').pop()?.toLowerCase();
      if (!['txt', 'srt', 'vtt'].includes(extension ?? '')) throw new Error('Choose a .txt, .srt, or .vtt file.');
      const original = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (generation.current !== token) return;
      setInput((old) => ({ ...old, original, name: file.name.slice(0, 160), format: extension === 'txt' ? 'text' : extension as 'srt' | 'vtt' }));
    } catch (e) { if (generation.current === token) setError(e instanceof Error ? e.message : 'Could not read this transcript.'); }
    finally { if (generation.current === token) setBusy(false); }
  }
  return <Modal title={source ? 'Replace imported transcript' : 'Add a transcript'} onClose={onClose}>
    <p>Paste text or choose a UTF-8 .txt, .srt, or .vtt file you may use. This is text you supply, not an automatic video transcript.</p>
    <p className="callout">Stored only on this device. Only excerpts you review in Learn with videos can be shared with AI. Export a backup before signing out to keep it.</p>
    <form className="stack" onSubmit={(e) => { e.preventDefault(); setError(''); try { setPreview(parseTranscript(input)); } catch (error) { setPreview(undefined); setError(error instanceof Error ? error.message : 'Invalid transcript.'); } }}>
      <fieldset disabled={busy} className="stack">
        <label className="file-button">Choose transcript file<input type="file" accept=".txt,.srt,.vtt,text/plain,text/vtt" onChange={(e) => { const file = e.target.files?.[0]; if (file) void readFile(file); e.target.value = ''; }} /></label>
        <label>Source name<input value={input.name} maxLength={160} required onChange={(e) => change({ name: e.target.value })} /></label>
        <div className="two-column"><label>Text format<select value={input.format} onChange={(e) => change({ format: e.target.value as SourceInput['format'] })}><option value="text">Plain text</option><option value="srt">SRT subtitles</option><option value="vtt">WebVTT subtitles</option></select></label><label>Transcript language<input value={input.language} maxLength={35} required onChange={(e) => change({ language: e.target.value })} placeholder="English, Amharic…" /></label></div>
        <div className="stack"><label htmlFor={textId}>Transcript text</label><textarea id={textId} value={input.original} maxLength={MAX_TRANSCRIPT_BYTES} required rows={8} onChange={(e) => change({ original: e.target.value })} /></div>
        <p className="fine-print">Up to 256 KiB, 40,000 text characters, and 1,000 cues or paragraphs. Timing comes from your file and is not verified against the video.</p>
        <button className="secondary-button">Preview transcript</button>
      </fieldset>
    </form>
    {error && <p role="alert" className="error">{error}</p>}
    {preview && <section className="transcript-preview stack" aria-label="Transcript preview"><h3>{preview.length} {input.format === 'text' ? 'paragraphs' : 'timed cues'} ready for review</h3>
      <div className="transcript-passages">{preview.slice(0, 5).map((segment, index) => <blockquote key={index}><span className="pill">{segment.start === null ? `Paragraph ${index + 1}` : transcriptTime(segment.start)}</span><p>{segment.text}</p></blockquote>)}</div>
      {preview.length > 5 && <p className="fine-print">Showing the first five passages. All {preview.length} will be saved.</p>}
      <label className="toggle-row"><span>I may use this text and want to save it locally.</span><input type="checkbox" checked={permission} onChange={(e) => setPermission(e.target.checked)} disabled={busy} /></label>
      <button className="primary-button" disabled={!permission || busy} onClick={() => { setBusy(true); setError(''); const token = generation.current; void saveTranscript(owner, input, revision).then(() => { if (token === generation.current) onClose(); }).catch((e: unknown) => { if (token === generation.current) setError(e instanceof Error ? e.message : 'Could not save the transcript.'); }).finally(() => { if (token === generation.current) setBusy(false); }); }}>{busy ? 'Saving…' : source ? 'Replace local transcript' : 'Save local transcript'}</button>
    </section>}
  </Modal>;
}
