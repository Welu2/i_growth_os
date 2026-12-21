import { useEffect, useState } from 'react';
import { observeTranscripts } from '../../data/observations';
import type { Transcript } from '../../domain/transcripts';

interface TranscriptSnapshot {
  owner: string;
  sources: Transcript[];
  ready: boolean;
  error: string;
}
const EMPTY_SOURCES: Transcript[] = [];

export function useLocalTranscripts(owner: string) {
  const [snapshot, setSnapshot] = useState<TranscriptSnapshot>();
  useEffect(() => observeTranscripts(owner, {
    next: (sources) => setSnapshot({ owner, sources, ready: true, error: '' }),
    error: () => setSnapshot({
      owner, sources: [], ready: false,
      error: 'Local transcripts could not be opened. Keep a backup before changing browser storage.',
    }),
  }), [owner]);

  const current = snapshot?.owner === owner ? snapshot : undefined;
  return { sources: current?.sources ?? EMPTY_SOURCES, ready: current?.ready ?? false, error: current?.error ?? '' };
}
