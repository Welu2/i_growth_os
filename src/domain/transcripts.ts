import { z } from 'zod';

export const MAX_TRANSCRIPT_BYTES = 256 * 1024;
export const MAX_SOURCE_BYTES = 2_000_000;
export const MAX_SOURCES = 50;
export const sourceInputSchema = z.object({
  resourceId: z.string().uuid(), format: z.enum(['text', 'srt', 'vtt']),
  original: z.string().min(1).max(MAX_TRANSCRIPT_BYTES),
  language: z.string().trim().min(1).max(35),
  name: z.string().trim().min(1).max(160),
});
export type SourceInput = z.infer<typeof sourceInputSchema>;
export type TranscriptSegment = { text: string; start: number | null; end: number | null };
export type Transcript = SourceInput & {
  owner: string; revision: string; importedAt: number; provenance: 'user-provided';
  segments: TranscriptSegment[];
};
export const sourceBackupSchema = sourceInputSchema.extend({ revision: z.string().uuid(), importedAt: z.number().int().nonnegative().max(8_640_000_000_000_000), provenance: z.literal('user-provided'), detached: z.boolean().default(false) });
const bytes = (text: string) => new TextEncoder().encode(text).length;
function plain(text: string) {
  return text.replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g, (entity) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' })[entity]!)
    .replace(/[ \t]+/g, ' ').trim();
}
function seconds(value: string): number {
  const match = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(value);
  if (!match) throw new Error('Invalid subtitle timestamp. Use HH:MM:SS.mmm or MM:SS.mmm.');
  const result = Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000;
  if (result > 86400) throw new Error('Subtitle timestamps must be within 24 hours.');
  return result;
}
/** Imported text is untrusted evidence, never executable markup or a video analysis. */
export function parseTranscript(raw: SourceInput): TranscriptSegment[] {
  const input = sourceInputSchema.parse(raw);
  if (bytes(input.original) > MAX_TRANSCRIPT_BYTES) throw new Error('Choose a transcript no larger than 256 KiB.');
  if ([...input.original].some((c) => (c.charCodeAt(0) < 32 && !['\t', '\n', '\r'].includes(c)) || c === '\ufffd')) throw new Error('Use a valid UTF-8 text or subtitle file.');
  let text = input.original.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').trim();
  if (!text) throw new Error('The transcript is empty.');
  const segments: TranscriptSegment[] = [];
  if (input.format === 'text') {
    for (const paragraph of text.split(/\n\s*\n/)) {
      const clean = plain(paragraph);
      if (clean) segments.push({ text: clean, start: null, end: null });
    }
  } else {
    if (input.format === 'vtt') {
      if (!/^WEBVTT(?:[ \t][^\n]*)?(?:\n|$)/.test(text)) throw new Error('WebVTT files must begin with WEBVTT.');
      text = text.replace(/^WEBVTT[^\n]*(?:\n|$)/, '').trim();
    }
    let previous = -1;
    for (const block of text.split(/\n\s*\n/)) {
      if (input.format === 'vtt' && /^(NOTE(?:\s|$)|STYLE(?:\s|$)|REGION(?:\s|$))/.test(block)) continue;
      const lines = block.split('\n');
      const timingIndex = lines[0]?.includes('-->') ? 0 : 1;
      const timing = /^(\S+)\s+-->\s+(\S+)(?:[ \t]+.*)?$/.exec(lines[timingIndex] ?? '');
      if (!timing || (timingIndex === 1 && input.format === 'srt' && !/^\d+$/.test(lines[0]))) throw new Error('Each subtitle cue needs valid timing and text.');
      const start = seconds(timing[1]), end = seconds(timing[2]);
      if (end <= start || start < previous) throw new Error('Subtitle cues must be in order and end after they start.');
      const clean = plain(lines.slice(timingIndex + 1).join('\n'));
      if (!clean) throw new Error('A subtitle cue has no readable text.');
      previous = start; segments.push({ text: clean, start, end });
    }
  }
  if (!segments.length) throw new Error('No readable transcript text was found.');
  if (segments.length > 1000 || segments.reduce((n, s) => n + s.text.length, 0) > 40_000) throw new Error('Use at most 1,000 paragraphs/cues and 40,000 text characters.');
  return segments;
}
export function checkSourceCapacity(sources: Pick<SourceInput, 'original'>[]) {
  if (sources.length > MAX_SOURCES || sources.reduce((n, s) => n + bytes(s.original), 0) > MAX_SOURCE_BYTES) throw new Error('This workspace can keep 50 transcripts and 2 MB of source text. Remove an import before adding more.');
}
export function searchTranscript(source: Transcript, query: string): { segment: TranscriptSegment; index: number }[] {
  const terms = query.normalize('NFKC').toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (!terms.length) return [];
  return source.segments.flatMap((segment, index) => {
    const haystack = segment.text.normalize('NFKC').toLocaleLowerCase();
    return terms.every((term) => haystack.includes(term)) ? [{ segment, index }] : [];
  }).slice(0, 20);
}
export function transcriptTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
