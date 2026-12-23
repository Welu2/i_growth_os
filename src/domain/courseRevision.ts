import { z } from 'zod';
import type { ResearchCourse } from './researchCourse.js';

const text = z.string().trim().min(1).max(160).refine((s) => !/https?:\/\/|www\./i.test(s), 'Keep links in the module sources.');
export const revisionLesson = z.object({ id: z.string().uuid(), title: text, objective: text }).strict();
export const revisionProposal = z.object({ summary: text, lessons: z.array(revisionLesson).min(1).max(15) }).strict();
export const revisionRequest = z.object({ courseId: z.string().uuid(), module: z.number().int().min(0).max(17), base: z.string().min(1).max(20000), feedback: z.string().trim().min(5).max(1500) }).strict();
export const revisionResult = revisionProposal.extend({ base: revisionRequest.shape.base });
export const revisionAction = z.object({ type: z.literal('course.revise'), courseId: z.string().uuid(), module: revisionRequest.shape.module, base: revisionRequest.shape.base, lessons: z.array(revisionLesson.extend({ previousId: z.string().uuid() })).min(1).max(15) }).strict();

type Tasks = ReadonlyArray<{ id: string }>;
export function revisionTargets(course: ResearchCourse, module: number, tasks: Tasks) {
  return course.modules[module]?.lessons.filter((l) => !l.material && !l.videoResourceId && !tasks.some((t) => t.id === l.id)) ?? [];
}
/** A comparable outline snapshot, excluding private reflections and teaching content. */
export function revisionBase(course: ResearchCourse, module: number, tasks: Tasks) {
  const selected = course.modules[module];
  if (!selected) throw new Error('Choose a course module.');
  const targets = revisionTargets(course, module, tasks);
  return JSON.stringify([course.id, course.title, course.options, course.archived, selected.title, selected.readingUrls,
    selected.lessons.map((l) => [l.id, l.title, l.objective, targets.some((t) => t.id === l.id)])]);
}
export function validateRevision(raw: unknown, targets: ReadonlyArray<{ id: string }>) {
  const result = revisionProposal.parse(raw);
  if (result.lessons.length !== targets.length || result.lessons.some((l, i) => l.id !== targets[i].id)) throw new Error('The update must preserve the selected lesson order.');
  return result;
}
