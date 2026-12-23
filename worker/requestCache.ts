import { HttpError } from './platform.js';

/** Warm-instance cache for Vercel and Workers. Never a replacement for atomic budgets. */
export class RequestCache<T> {
  private values = new Map<string, { value: T; until: number }>();
  private pending = new Map<string, Promise<T>>();
  constructor(private ttl: number, private capacity = 80) {}
  async get(key: string, load: () => Promise<T>): Promise<T> {
    for (const [id, entry] of this.values) if (entry.until <= Date.now()) this.values.delete(id);
    const hit = this.values.get(key);
    if (hit) return structuredClone(hit.value);
    const running = this.pending.get(key);
    if (running) return structuredClone(await running);
    if (this.pending.size >= 20) throw new HttpError(503, 'Search is busy. Please try again shortly.');
    const task = load().then((value) => {
      if (this.values.size >= this.capacity) this.values.delete(this.values.keys().next().value!);
      this.values.set(key, { value: structuredClone(value), until: Date.now() + this.ttl });
      return value;
    }).finally(() => { this.pending.delete(key); });
    this.pending.set(key, task);
    return structuredClone(await task);
  }
}
