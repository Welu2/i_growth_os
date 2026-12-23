import { z } from 'zod';
import { courseOptions, researchCourseSchema, validateOutline } from '../domain/researchCourse';

const schema = z.object({ options: courseOptions, parts: z.array(z.unknown()).max(6), model: z.string().max(100), draft: researchCourseSchema.optional(), at: z.number() });
type Draft = Omit<z.infer<typeof schema>, 'parts'> & { parts: ReturnType<typeof validateOutline>[] };
const memory = new Map<string, Draft>();
const key = (owner: string) => `growth-course-draft:${owner}`;
export function readCourseDraft(owner: string): Draft | undefined {
  try {
    let raw: unknown = memory.get(owner);
    try { const value = sessionStorage.getItem(key(owner)); if (value && value.length < 300_000) raw = JSON.parse(value); } catch { /* Fall back to this tab's draft. */ }
    if (!raw) return;
    const parsed = schema.parse(raw);
    if (parsed.at > Date.now() || Date.now() - parsed.at > 24 * 60 * 60 * 1000) return;
    if (parsed.parts.length > Math.ceil(parsed.options.days / 15)) return;
    const parts = parsed.parts.map((part, i) => validateOutline(part, { ...parsed.options, days: Math.min(15, parsed.options.days - i * 15) }));
    return { ...parsed, parts };
  } catch { return; }
}
export function saveCourseDraft(owner: string, draft: Omit<Draft, 'at'>) {
  const entry = { ...draft, at: Date.now() };
  memory.set(owner, entry);
  try { sessionStorage.setItem(key(owner), JSON.stringify(entry)); } catch { /* Still retained in this tab. */ }
}
export function clearCourseDraft(owner: string) {
  memory.delete(owner);
  try { sessionStorage.removeItem(key(owner)); } catch { /* Storage unavailable. */ }
}
