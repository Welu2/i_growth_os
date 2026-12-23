import { revisionBase, revisionRequest, revisionResult } from '../domain/courseRevision';
import type { ResearchCourse } from '../domain/researchCourse';
import { z } from 'zod';

const schema = revisionResult.extend({ courseId: revisionRequest.shape.courseId, module: revisionRequest.shape.module, feedback: revisionRequest.shape.feedback, at: z.number() });
export type CourseRevisionDraft = z.infer<typeof schema>;
const key = (owner: string) => `growth-course-revision:${owner}`;
export function clearCourseRevision(owner: string) { try { sessionStorage.removeItem(key(owner)); } catch { /* Storage unavailable. */ } }
export function readCourseRevision(owner: string, courses: ResearchCourse[], tasks: ReadonlyArray<{ id: string }>): CourseRevisionDraft | undefined {
  try {
    const raw = sessionStorage.getItem(key(owner)); if (!raw || raw.length > 100000) return;
    const draft = schema.parse(JSON.parse(raw)), course = courses.find((c) => c.id === draft.courseId);
    if (!course || course.archived || draft.at > Date.now() || Date.now() - draft.at > 86400000 || revisionBase(course, draft.module, tasks) !== draft.base) { clearCourseRevision(owner); return; }
    return draft;
  } catch { clearCourseRevision(owner); return; }
}
export function saveCourseRevision(owner: string, draft: Omit<CourseRevisionDraft, 'at'>) {
  try { sessionStorage.setItem(key(owner), JSON.stringify(schema.parse({ ...draft, at: Date.now() }))); } catch { /* The open review remains usable. */ }
}
