import { z } from 'zod';
import { materialSchema, type ResearchCourse, type LessonMaterial } from '../domain/researchCourse';

const entry = z.object({ course: z.string().uuid(), key: z.string().max(8000), at: z.number(), material: materialSchema });
const schema = z.array(entry).max(6);
const key = (owner: string) => `growth-lesson-drafts:${owner}`;
function read(owner: string) {
  try { const raw = sessionStorage.getItem(key(owner)) ?? '[]'; if (raw.length > 300_000) return []; return schema.parse(JSON.parse(raw)).filter((e) => e.at <= Date.now() && Date.now() - e.at < 24 * 60 * 60 * 1000); }
  catch { return []; }
}
function write(owner: string, entries: z.infer<typeof schema>) {
  try { if (entries.length) sessionStorage.setItem(key(owner), JSON.stringify(entries)); else sessionStorage.removeItem(key(owner)); } catch { /* Saved lessons remain in IndexedDB. */ }
}
function identity(course: ResearchCourse, lessonId: string) {
  const module = course.modules.find((m) => m.lessons.some((l) => l.id === lessonId));
  const lesson = module?.lessons.find((l) => l.id === lessonId);
  return JSON.stringify([course.id, course.options, lesson?.id, lesson?.title, lesson?.objective, module?.readingUrls]);
}
export function readLessonDraft(owner: string, course: ResearchCourse, lessonId: string) {
  return read(owner).find((e) => e.key === identity(course, lessonId))?.material;
}
export function saveLessonDraft(owner: string, course: ResearchCourse, lessonId: string, material: LessonMaterial) {
  const id = identity(course, lessonId);
  write(owner, [...read(owner).filter((e) => e.key !== id), entry.parse({ course: course.id, key: id, at: Date.now(), material })].slice(-6));
}
export function pruneLessonDrafts(owner: string, courses: ResearchCourse[]) {
  const allowed = new Set(courses.flatMap((c) => c.modules.flatMap((m) => m.lessons.filter((l) => !l.material).map((l) => identity(c, l.id)))));
  write(owner, read(owner).filter((e) => allowed.has(e.key)));
}
