import { z } from 'zod';
import { evidenceSchema } from '../domain/videoLearning';

export const SEARCH_CACHE_TTL = 6 * 60 * 60 * 1000;
const resultSchema = z.object({ evidence: z.array(evidenceSchema).max(48), nextPageToken: z.string().max(512).optional() });
export type SearchResult = z.infer<typeof resultSchema>;
const entrySchema = resultSchema.extend({ query: z.string().max(500), page: z.string().max(512), at: z.number() });
const cacheSchema = z.object({ entries: z.array(entrySchema).max(16), last: entrySchema.optional() });
type Cache = z.infer<typeof cacheSchema>;
const memory = new Map<string, Cache>();
const key = (owner: string) => `growth-video-search:${owner}`;
export const normalizeSearch = (query: string) => query.trim().replace(/\s+/g, ' ').toLowerCase();
function read(owner: string): Cache {
  try {
    const raw = sessionStorage.getItem(key(owner));
    if (raw && raw.length < 500_000) return cacheSchema.parse(JSON.parse(raw));
  } catch { /* Storage may be unavailable. Keep the in-tab cache useful. */ }
  return memory.get(owner) ?? { entries: [] };
}
const fresh = (at: number) => at <= Date.now() && Date.now() - at < SEARCH_CACHE_TTL;
export function cachedVideoSearch(owner: string, query: string, page = '') {
  return read(owner).entries.find((e) => normalizeSearch(e.query) === normalizeSearch(query) && e.page === page && fresh(e.at));
}
export function lastVideoSearch(owner: string) {
  const last = read(owner).last;
  return last && fresh(last.at) ? last : undefined;
}
export function saveVideoSearch(owner: string, query: string, page: string, result: SearchResult, combined: SearchResult, at = Date.now()) {
  const previous = read(owner);
  const entry = entrySchema.parse({ ...result, query, page, at });
  const entries = previous.entries.filter((e) => fresh(e.at) && !(normalizeSearch(e.query) === normalizeSearch(query) && e.page === page));
  const cache = { entries: [...entries, entry].slice(-16), last: entrySchema.parse({ ...combined, query, page: '', at: Math.min(at, page && previous.last && normalizeSearch(previous.last.query) === normalizeSearch(query) ? previous.last.at : at) }) };
  memory.set(owner, cache);
  try { sessionStorage.setItem(key(owner), JSON.stringify(cache)); } catch { /* Results still work in memory. */ }
}
export function clearVideoSearch(owner: string) {
  memory.delete(owner);
  try { sessionStorage.removeItem(key(owner)); } catch { /* Unavailable storage has no readable session cache. */ }
}
