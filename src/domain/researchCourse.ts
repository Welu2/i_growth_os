import { z } from 'zod';

const title = z.string().trim().min(1).max(160);
export const courseOptions = z.object({ topic: z.string().trim().min(3).max(500), days: z.number().int().min(1).max(90), minutes: z.number().int().min(10).max(120), level: z.enum(['beginner', 'basic', 'intermediate']), language: z.string().trim().min(1).max(35), formats: z.array(z.enum(['text', 'video'])).min(1).max(2).refine((values) => new Set(values).size === values.length).default(['text', 'video']) }).strict();
export type CourseOptions = z.infer<typeof courseOptions>;
export const publicWebUrl = z.string().max(2000).refine((value) => {
  try {
    const u = new URL(value), h = u.hostname.toLowerCase();
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && h.includes('.') && !/^[\d.]+$/.test(h) && !h.includes(':') && !/(^|\.)(localhost|local|internal|test|invalid)$/.test(h);
  } catch { return false; }
}, 'Use a public HTTPS source.');
const source = z.object({ id: z.string().regex(/^web-\d+$/), title, url: publicWebUrl, retrieved: z.literal(true) }).strict();
const citationIds = z.array(z.string().regex(/^web-\d+$/)).min(1).max(5);
const teachingText = z.string().trim().min(20).max(4500).refine((s) => !/https?:\/\/|www\./i.test(s), 'Put source URLs in citations, not teaching text.');
export const authoredLessonSchema = z.object({
  sections: z.array(z.object({ heading: title, text: teachingText.min(100), sourceIds: citationIds }).strict()).min(2).max(5),
  example: z.object({ title, scenario: teachingText, steps: z.array(teachingText).min(2).max(6), sourceIds: citationIds }).strict(),
  practice: z.object({ instructions: z.string().trim().min(20).max(1400), criteria: title, minutes: z.number().int().min(1).max(120) }).strict(),
  quiz: z.array(z.object({ question: title, choices: z.array(title).min(2).max(4), answer: z.number().int().min(0).max(3), explanation: teachingText, sourceIds: citationIds }).strict().refine((q) => q.answer < q.choices.length, 'Invalid quiz answer.')).min(1).max(3),
}).strict();
export const materialSchema = authoredLessonSchema.extend({ sources: z.array(source).min(1).max(12), researchedAt: z.number().int().nonnegative(), model: z.string().min(1).max(100) }).superRefine((m, ctx) => {
  const ids = m.sources.map((s) => s.id);
  const cited = [...m.sections.flatMap((s) => s.sourceIds), ...m.example.sourceIds, ...m.quiz.flatMap((q) => q.sourceIds)];
  if (new Set(ids).size !== ids.length || cited.some((id) => !ids.includes(id)) || !m.sources.some((s) => s.retrieved)) ctx.addIssue({ code: 'custom', message: 'Teaching material needs valid citations and at least one retrieved web page.' });
});
export type LessonMaterial = z.infer<typeof materialSchema>;
export const outlineSchema = z.object({ title, modules: z.array(z.object({ title, readingUrls: z.array(publicWebUrl).max(3), lessons: z.array(z.object({ title, objective: title }).strict()).min(1).max(15) }).strict()).min(1).max(18) }).strict();
export function validateOutline(raw: unknown, options: CourseOptions) {
  const outline = outlineSchema.parse(raw);
  if (outline.modules.flatMap((m) => m.lessons).length !== options.days) throw new Error('The outline must include one lesson for each requested day. Please retry.');
  if (/https?:\/\/|www\./i.test(JSON.stringify({ title: outline.title, lessons: outline.modules.flatMap((m) => m.lessons), modules: outline.modules.map((m) => m.title) }))) throw new Error('An outline cannot include unverified links.');
  if (options.formats.includes('text') && outline.modules.some((m) => !m.readingUrls.length)) throw new Error('Text lessons need public reading sources. Retry the outline.');
  return outline;
}
const savedLesson = z.object({ id: z.string().uuid(), title, objective: title, material: materialSchema.optional(), videoResourceId: z.string().uuid().optional() });
export const researchCourseSchema = z.object({ id: z.string().uuid(), title, options: courseOptions, model: z.string().max(100), archived: z.boolean(), modules: z.array(z.object({ title, readingUrls: z.array(publicWebUrl).max(3), lessons: z.array(savedLesson).min(1).max(15) })).min(1).max(18) }).superRefine((course, ctx) => {
  if (course.options.formats.includes('text') && course.modules.some((m) => !m.readingUrls.length)) ctx.addIssue({ code: 'custom', message: 'Text lessons need reading sources.' });
  const lessons = course.modules.flatMap((m) => m.lessons);
  if (lessons.some((l) => (!course.options.formats.includes('text') && l.material) || (!course.options.formats.includes('video') && l.videoResourceId))) ctx.addIssue({ code: 'custom', message: 'Lesson content must match the selected course formats.' });
  if (lessons.length !== course.options.days || new Set(lessons.map((l) => l.id)).size !== lessons.length || lessons.some((l) => l.material && l.material.practice.minutes >= course.options.minutes)) ctx.addIssue({ code: 'custom', message: 'Invalid course lesson identities or daily time budget.' });
});
export type ResearchCourse = z.infer<typeof researchCourseSchema>;
export function prepareResearchCourse(raw: unknown, options: CourseOptions, model: string): ResearchCourse {
  const outline = validateOutline(raw, options);
  return researchCourseSchema.parse({ ...outline, id: crypto.randomUUID(), options, model, archived: false, modules: outline.modules.map((m) => ({ ...m, lessons: m.lessons.map((l) => ({ ...l, id: crypto.randomUUID() })) })) });
}
