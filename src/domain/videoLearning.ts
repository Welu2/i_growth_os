import { z } from 'zod';
import type { Transcript } from './transcripts.js';

export const MAX_LEARNING_DAYS = 30;

const title = z.string().trim().min(1).max(160);
const uuid = z.string().uuid();
const videoUrl = z.string().max(500).refine((url) => /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(url) || /^https:\/\/www\.tiktok\.com\/@[\w.-]+\/video\/\d{15,25}\/?$/.test(url), 'Use a canonical YouTube or TikTok video link.');
export const learningOptions = z.object({
  goal: z.string().trim().min(3).max(500), language: z.string().trim().min(1).max(35),
  level: z.enum(['beginner', 'basic', 'intermediate']), days: z.number().int().min(1).max(MAX_LEARNING_DAYS),
  minutes: z.number().int().min(10).max(120), warmup: z.number().int().min(0).max(15), cooldown: z.number().int().min(0).max(15),
}).strict().refine((o) => o.minutes - o.warmup - o.cooldown >= 5, 'Leave at least five minutes for learning and practice.');
export type LearningOptions = z.infer<typeof learningOptions>;
export const evidenceSchema = z.object({
  id: z.string().regex(/^[\w:-]{1,120}$/), kind: z.enum(['youtube-metadata', 'imported-transcript']),
  resourceId: uuid.nullable(), revision: z.string().min(1).max(100), title, url: videoUrl,
  text: z.string().trim().min(1).max(2000), segment: z.number().int().min(0).max(999), offset: z.number().int().min(0).max(40000),
  start: z.number().min(0).max(86400).nullable(), durationSeconds: z.number().int().positive().max(7200).nullable(),
}).strict();
export type LearningEvidence = z.infer<typeof evidenceSchema>;
export const evidenceList = z.array(evidenceSchema).min(1).max(8).refine((items) =>
  new Set(items.map((e) => e.id)).size === items.length && items.reduce((n, e) => n + e.text.length, 0) <= 12000 &&
  new Set(items.map((e) => e.resourceId ?? e.url)).size <= 5, 'Choose up to five sources and eight distinct excerpts.');
export const learningRequest = z.object({ options: learningOptions, evidence: evidenceList }).strict();
export const questionRequest = z.object({ question: z.string().trim().min(3).max(1000), evidence: evidenceList }).strict();
export const citationSchema = z.object({ evidenceId: z.string().min(1).max(120), quote: z.string().min(1).max(400) }).strict();
const lessonSchema = z.object({
  day: z.number().int().min(1).max(MAX_LEARNING_DAYS), title, objective: title,
  instructions: z.string().trim().min(1).max(1400), criteria: title,
  videoMinutes: z.number().int().min(0).max(120), practiceMinutes: z.number().int().min(1).max(120),
  prerequisites: z.array(z.number().int().min(1).max(MAX_LEARNING_DAYS)).max(MAX_LEARNING_DAYS - 1), citations: z.array(citationSchema).min(1).max(3),
}).strict();
export const curriculumDraftSchema = z.object({
  status: z.enum(['draft', 'insufficient_evidence']), title,
  gaps: z.array(z.string().max(300)).max(10), lessons: z.array(lessonSchema).max(MAX_LEARNING_DAYS),
}).strict();
export type CurriculumDraft = z.infer<typeof curriculumDraftSchema>;
export const answerSchema = z.object({ status: z.enum(['answered', 'insufficient_evidence']), claims: z.array(z.object({ text: z.string().min(1).max(1000), citations: z.array(citationSchema).min(1).max(3) }).strict()).max(8) }).strict();
export type LearningAnswer = z.infer<typeof answerSchema>;
export function validateCitations(citations: z.infer<typeof citationSchema>[], evidence: LearningEvidence[]) {
  for (const c of citations) if (!evidence.find((e) => e.id === c.evidenceId)?.text.includes(c.quote)) throw new Error('The AI returned an unsupported citation. Try again with clearer excerpts.');
}
export function validateAnswer(raw: unknown, evidence: LearningEvidence[]) {
  const answer = answerSchema.parse(raw);
  if ((answer.status === 'answered') !== Boolean(answer.claims.length)) throw new Error('Invalid answer status.');
  for (const claim of answer.claims) {
    if (/https?:\/\/|www\./i.test(claim.text)) throw new Error('The AI returned an unverified link.');
    validateCitations(claim.citations, evidence);
  }
  return answer;
}
export function validateCurriculum(raw: unknown, options: LearningOptions, evidence: LearningEvidence[]) {
  const draft = curriculumDraftSchema.parse(raw);
  if (draft.status === 'insufficient_evidence') { if (draft.lessons.length) throw new Error('Invalid empty curriculum.'); return draft; }
  if (draft.lessons.length !== options.days) throw new Error('The plan must include one lesson for each selected day.');
  if (/https?:\/\/|www\./i.test(JSON.stringify({ title: draft.title, gaps: draft.gaps, lessons: draft.lessons.map(({ citations: _c, ...rest }) => rest) }))) throw new Error('The AI returned unverified links.');
  draft.lessons.forEach((lesson, index) => {
    if (lesson.day !== index + 1 || lesson.prerequisites.some((day) => day >= lesson.day) || new Set(lesson.prerequisites).size !== lesson.prerequisites.length) throw new Error('Lesson prerequisites must refer to earlier days.');
    if (lesson.videoMinutes + lesson.practiceMinutes + options.warmup + options.cooldown > options.minutes) throw new Error('This plan exceeds your daily time budget.');
    validateCitations(lesson.citations, evidence);
  });
  return draft;
}

// Evidence stays ephemeral. Saved references contain no transcript text or quotes.
const reference = z.object({ key: z.string().min(1).max(120), resourceId: uuid, title, url: videoUrl, kind: z.enum(['youtube-metadata', 'imported-transcript']), revision: z.string().max(100) });
export const savedCurriculumSchema = z.object({
  id: uuid, title, options: learningOptions, source: z.enum(['AI response', 'Curated plan']), model: z.string().max(100),
  archived: z.boolean(), references: z.array(reference).min(1).max(8), gaps: z.array(z.string().max(300)).max(10),
  lessons: z.array(lessonSchema.omit({ citations: true }).extend({ id: uuid, evidenceIds: z.array(z.string().max(120)).min(1).max(3) })).min(1).max(MAX_LEARNING_DAYS),
}).superRefine((plan, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
  if (plan.lessons.length !== plan.options.days || new Set(plan.lessons.map((l) => l.id)).size !== plan.lessons.length || new Set(plan.references.map((r) => r.key)).size !== plan.references.length) fail('Invalid curriculum identities.');
  plan.lessons.forEach((l, i) => {
    if (l.day !== i + 1 || l.prerequisites.some((p) => p >= l.day) || l.videoMinutes + l.practiceMinutes + plan.options.warmup + plan.options.cooldown > plan.options.minutes || l.evidenceIds.some((id) => !plan.references.some((r) => r.key === id))) fail('Invalid lesson timing or references.');
  });
});
export type SavedCurriculum = z.infer<typeof savedCurriculumSchema>;
export function prepareCurriculum(draft: CurriculumDraft, options: LearningOptions, evidence: LearningEvidence[], source: SavedCurriculum['source'], model: string): SavedCurriculum {
  validateCurriculum(draft, options, evidence);
  const resources = new Map<string, string>();
  return savedCurriculumSchema.parse({ id: crypto.randomUUID(), title: draft.title, options, source, model, archived: false, gaps: draft.gaps,
    references: evidence.map((e) => { const id = e.resourceId ?? resources.get(e.url) ?? crypto.randomUUID(); resources.set(e.url, id); return { key: e.id, resourceId: id, title: e.title, url: e.url, kind: e.kind, revision: e.revision }; }),
    lessons: draft.lessons.map(({ citations, ...lesson }) => ({ ...lesson, id: crypto.randomUUID(), evidenceIds: citations.map((c) => c.evidenceId) })),
  });
}

/** Unicode lexical retrieval; rankings never imply calibrated confidence or visual understanding. */
export function retrieveEvidence(source: Transcript, resource: { id: string; title: string; url: string }, query: string, coverage = false): LearningEvidence[] {
  const stop = new Set(['the', 'a', 'an', 'to', 'i', 'how', 'what', 'is', 'are', 'do', 'can', 'learn', 'about', 'and', 'in', 'of', 'for', 'me']);
  const words = [...new Set((query.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((s) => !stop.has(s)))];
  const chunks = source.segments.flatMap((segment, index) => {
    const result: (LearningEvidence & { score: number })[] = [];
    for (let offset = 0; offset < segment.text.length;) {
      let end = Math.min(offset + 1500, segment.text.length);
      if (end < segment.text.length && /[\uD800-\uDBFF]/.test(segment.text[end - 1])) end--;
      const text = segment.text.slice(offset, end), normalized = text.normalize('NFKC').toLowerCase();
      result.push({ id: `${resource.id}:${index}:${offset}`, kind: 'imported-transcript', resourceId: resource.id, revision: source.revision, title: resource.title, url: resource.url, text, segment: index, offset, start: segment.start, durationSeconds: null, score: words.filter((w) => normalized.includes(w)).length });
      offset = end;
    }
    return result;
  });
  return chunks.filter((c) => coverage || c.score > 0).sort((a, b) => b.score - a.score || a.segment - b.segment || a.offset - b.offset).slice(0, 2).map(({ score: _score, ...chunk }) => chunk);
}
export function evidenceIsCurrent(evidence: LearningEvidence[], sources: Transcript[], resources: { id: string; url: string; deleted: boolean }[]) {
  return evidence.every((e) => {
    if (e.kind === 'youtube-metadata') return true;
    const source = sources.find((s) => s.resourceId === e.resourceId && s.revision === e.revision);
    return resources.some((r) => r.id === e.resourceId && !r.deleted && r.url === e.url) && source?.segments[e.segment]?.text.slice(e.offset, e.offset + e.text.length) === e.text;
  });
}
