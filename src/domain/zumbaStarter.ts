import { prepareCurriculum, type CurriculumDraft, type LearningEvidence, type LearningOptions } from './videoLearning';

export const zumbaOptions: LearningOptions = { goal: 'Learn Zumba', level: 'beginner', language: 'English', minutes: 20, days: 7, warmup: 5, cooldown: 5 };
/** Curated from official channel descriptions; checked 2026-12-18. Not a live AI response or visual analysis. */
export function zumbaStarter() {
  const evidence: LearningEvidence[] = [
    { id: 'uiHImRyj8F4', title: 'Zumba basic steps with Sandra Harnes', text: 'A beginner tutorial covering merengue, salsa, cumbia, and reggaeton.', durationSeconds: 480 },
    { id: 'e5rW7qjd3BY', title: 'Zumba Latin basic-steps tutorial', text: 'Creator chapters: 0:21 Cumbia; 2:47 Merengue; 6:00 Salsa; 9:17 Reggaeton.', durationSeconds: 692 },
    { id: 'lnaEqAZygdY', title: 'Zumba mini workout with Giovanni Pernice', text: 'An easy Zumba cardio dance workout with Giovanni Pernice, Sandra Harnes and Selina Wedderburn.', durationSeconds: 885 },
  ].map((e) => ({ ...e, url: `https://www.youtube.com/watch?v=${e.id}`, kind: 'youtube-metadata', resourceId: null, revision: 'curated-2026-12-18', segment: 0, offset: 0, start: null }));
  const topics = ['Meet the basic steps', 'Try cumbia', 'Try merengue', 'Try salsa', 'Try reggaeton', 'Try a mini class', 'Lighter review'];
  const instructions = [
    'Use the eight-minute introduction, then repeat one comfortable step for two minutes. Pauses count toward the learning budget.',
    'Optional chapter: 0:21–2:47 of the Latin tutorial. Practice its basic pattern slowly. Focus on one comfortable movement.',
    'Optional chapter: 2:47–6:00 of the Latin tutorial. Repeat the basic pattern at your own pace, with breaks as needed.',
    'Optional chapter: 6:00–9:17 of the Latin tutorial. Practice the feet before adding arms; use a small comfortable range.',
    'Optional chapter: 9:17 to the end of the Latin tutorial. Repeat one comfortable movement and name the rhythm.',
    'Use up to eight minutes of the mini class, including pauses, then practice one familiar step for two minutes. You do not need to finish the video.',
    'Keep today easy: review the introduction, seated if preferred, then spend two minutes reflecting on one step to revisit next week.',
  ];
  const videoMinutes = [8, 3, 4, 4, 3, 8, 8];
  const draft: CurriculumDraft = { status: 'draft', title: 'My 20-minute Zumba week', gaps: ['Curated from creator descriptions and chapters, not visual analysis. Timings were checked on 18 December 2026; playback may change. Keep movement comfortable and stop if it hurts.'], lessons: topics.map((title, i) => {
    const e = evidence[i === 0 || i === 6 ? 0 : i === 5 ? 2 : 1];
    return { day: i + 1, title, objective: 'Build confidence with basic Zumba rhythms.', instructions: instructions[i], criteria: i === 6 ? 'Name one step to revisit next week.' : 'Try one comfortable pattern and note what needs more practice.', videoMinutes: videoMinutes[i], practiceMinutes: 10 - videoMinutes[i], prerequisites: i ? [i] : [], citations: [{ evidenceId: e.id, quote: e.text }] };
  }) };
  const plan = prepareCurriculum(draft, zumbaOptions, evidence, 'Curated plan', 'curated-zumba-v1');
  plan.id = '259827ab-5a76-4717-bf8c-cd67f8c10000';
  plan.lessons.forEach((l, i) => { l.id = `259827ab-5a76-4717-bf8c-cd67f8c1000${i + 1}`; });
  plan.references.forEach((r, i) => { r.resourceId = `259827ab-5a76-4717-bf8c-cd67f8c1100${i + 1}`; });
  return { evidence, draft, plan };
}
