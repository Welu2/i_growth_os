import { CourseFeedback } from './learn/CourseFeedback';
import { readLessonDraft, saveLessonDraft } from '../data/lessonDraft';
import { DeleteCourse } from './learn/DeleteCourse';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { ArrowLeft } from 'lucide-react';
import type { GrowthController } from '../app/useGrowth';
import { materialSchema, publicWebUrl, type ResearchCourse, type LessonMaterial } from '../domain/researchCourse';
import { evidenceSchema, type LearningEvidence } from '../domain/videoLearning';
import { api, syncAccount } from '../services/cloud';
import { ResearchMaterial } from './ResearchMaterial';
import type { GrowthState } from '../domain/model';
import { VideoPlayer } from '../components/VideoPlayer';
import './ResearchCourse.css';

type Lesson = ResearchCourse['modules'][number]['lessons'][number];
export function ResearchClassroom({ app, course, onBack, initialStep, onStepChange }: { initialStep?: string; onStepChange: (step: string) => void; app: GrowthController; course: ResearchCourse; onBack: () => void }) {
  const lessons = course.modules.flatMap((m) => m.lessons);
  const active = (lessons.find((l) => l.id === initialStep) ?? lessons.find((l) => !app.state!.exercises.find((e) => e.id === l.id)?.completed) ?? lessons[0]).id;
  function setActive(id: string) { onStepChange(id); }
  const [outline, setOutline] = useState(false);
  useEffect(() => { if (initialStep !== active) onStepChange(active); }, [active, initialStep, onStepChange]);
  const lesson = lessons.find((l) => l.id === active) ?? lessons[0];
  const index = lessons.findIndex((l) => l.id === lesson.id);
  const complete = lessons.filter((l) => app.state!.exercises.some((e) => e.id === l.id && e.completed)).length;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); heading.current?.scrollIntoView({ block: 'start' }); }, [active]);
  return <section className="course-room" aria-label="Research course classroom"><div className="section-heading"><button className="icon-button" aria-label="All courses" title="All courses" onClick={onBack}><ArrowLeft size={20} /></button><DeleteCourse app={app} id={course.id} title={course.title} kind="course" onDeleted={onBack} /></div><header className="course-heading"><h2>{course.title}</h2><p>{complete} of {lessons.length} lessons practiced · {course.options.minutes} min a day</p><progress aria-label="Course progress" value={complete} max={lessons.length} /></header><button className="secondary-button course-outline-toggle" aria-expanded={outline} onClick={() => setOutline(!outline)}>Course outline · Lesson {index + 1}</button>
    <CourseFeedback app={app} course={course} currentModule={course.modules.findIndex((m) => m.lessons.some((l) => l.id === active))} />
    <div className="course-layout"><nav className="course-outline" data-open={outline} aria-label="Course outline">{course.modules.map((module, i) => <section key={i}><h3>{i + 1}. {module.title}</h3><ol>{module.lessons.map((l) => <li key={l.id}><button aria-current={l.id === active ? 'step' : undefined} onClick={() => { setActive(l.id); setOutline(false); }}><span>{app.state!.exercises.some((e) => e.id === l.id && e.completed) ? '✓ ' : ''}{l.title}<small>{l.material ? 'Ready to read' : l.videoResourceId ? 'Video ready' : course.options.formats.includes('text') ? 'Write when ready' : 'Choose a video'}</small></span></button></li>)}</ol></section>)}</nav><article className="course-content"><span className="eyebrow">Lesson {index + 1}</span><h3 ref={heading} tabIndex={-1}>{lesson.title}</h3><p>{lesson.objective}</p><LessonContent key={`${app.owner}:${lesson.id}`} app={app} course={course} lesson={lesson} /><div className="course-navigation"><button className="secondary-button" disabled={index === 0} onClick={() => setActive(lessons[index - 1].id)}>← Previous</button>{index + 1 < lessons.length ? <button className="primary-button" onClick={() => setActive(lessons[index + 1].id)}>Next →</button> : <button className="secondary-button" onClick={onBack}>Back to courses</button>}</div></article></div>
    <details className="course-options"><summary>Course options</summary><p>Reading, videos and quizzes award no coins. Complete independent practice when you are ready.</p>{!course.archived && <button className="subtle-button" onClick={() => { if (window.confirm('Archive this course and retain its lessons and progress?')) void app.dispatch({ type: 'course.archive', id: course.id }).then((ok) => { if (ok) onBack(); }); }}>Archive course</button>}</details>
  </section>;
}
function LessonContent({ app, course, lesson }: { app: GrowthController; course: ResearchCourse; lesson: Lesson }) {
  const moduleIndex = course.modules.findIndex((m) => m.lessons.some((l) => l.id === lesson.id));
  const [readingLinks, setReadingLinks] = useState(course.modules[moduleIndex].readingUrls.join('\n'));
  const [draft, setDraft] = useState<LessonMaterial | undefined>(() => readLessonDraft(app.owner, course, lesson.id));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [consent, setConsent] = useState(false);
  const [videoQuery, setVideoQuery] = useState(`${course.options.topic} ${lesson.title}`.slice(0, 500));
  const [videos, setVideos] = useState<LearningEvidence[]>([]);
  const controller = useRef<AbortController | null>(null);
  const ready = useRef<HTMLDivElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const wantsText = course.options.formats.includes('text'), wantsVideo = course.options.formats.includes('video');
  const material = lesson.material ?? draft;
  const task = app.state!.exercises.find((e) => e.id === lesson.id);
  const resource = app.state!.resources.find((r) => r.id === lesson.videoResourceId && !r.deleted);
  async function run(label: string, action: (signal: AbortSignal) => Promise<void>) {
    if (busy) return;
    const c = new AbortController(); controller.current = c;
    const timer = setTimeout(() => c.abort(), 90000);
    setBusy(label); setError('');
    try { await action(c.signal); }
    catch (e) { if (!c.signal.aborted || controller.current === c) setError(c.signal.aborted ? 'Request stopped. Your saved course is unchanged; retry when ready.' : e instanceof Error ? e.message : 'This step could not finish.'); }
    finally { clearTimeout(timer); setBusy(''); }
  }
  return <div className="stack">
    {wantsVideo && resource && (app.online ? <VideoPlayer key={resource.id} resource={resource} app={app} showStatus={false} /> : <p className="callout">Connect to play the lesson video. Saved text and practice remain available offline.</p>)}
      {wantsVideo && <details open={wantsText ? undefined : true}><summary>{wantsText ? (resource ? 'Change optional video' : 'Add an optional video') : (resource ? 'Change lesson video' : 'Choose your lesson video')}</summary><p>Choose a video that matches this lesson’s objective. Watch it here; no written lesson is required.</p><label>Lesson video search<input value={videoQuery} maxLength={500} onChange={(e) => setVideoQuery(e.target.value)} /></label><button className="secondary-button" disabled={!app.online || Boolean(busy) || course.archived || videoQuery.trim().length < 3} onClick={() => void run('Finding supporting videos…', async (signal) => {
        const result = z.object({ evidence: z.array(evidenceSchema).max(12) }).parse(await api('/learning/discover', { query: videoQuery.trim() }, signal, undefined, app.owner));
        if (!signal.aborted) { setVideos(result.evidence.slice(0, 4)); if (!result.evidence.length) setError('No playable videos found for this lesson. Try a different search.'); }
      })}>Find lesson videos</button><div className="lesson-video-choices">{videos.map((video) => <article key={video.id}><img src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`} alt="" loading="lazy" /><h4>{video.title}</h4><button className="secondary-button" disabled={Boolean(busy)} onClick={() => { setBusy('Saving video…'); void app.dispatch({ type: 'course.video', courseId: course.id, lessonId: lesson.id, resource: { id: crypto.randomUUID(), title: video.title, url: video.url } }, 'Video added to this lesson.').then((ok) => { if (ok) setVideos([]); }).finally(() => setBusy('')); }}>Use this video</button></article>)}</div></details>}
    {!wantsText && task?.details && <section className="research-practice"><h4>Try it yourself · {task.details.minutes} min</h4><p className="fine-print">Offline practice template · Watching earns no coins.</p><p>{task.details.instructions}</p><p>Done when: {task.details.criteria}</p><ResearchPractice task={task} app={app} /></section>}
    {wantsText && !material && <div className="lesson-empty stack"><h4>Let’s write this lesson</h4><p>AI will research accessible web pages and write explanations, a worked example, practice and a quiz. Review the material before saving it.</p><p className="fine-print">This uses two requests from your AI allowance: read the module’s public sources, then write the lesson. Only the course topic, pace and lesson objective are shared.</p><label className="toggle-row"><span>Use this lesson topic for AI and web research</span><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={Boolean(busy)} /></label><button className="primary-button" disabled={Boolean(busy) || !app.online || course.archived} onClick={() => {
      if (app.owner === 'guest') { app.openAccount('signin'); return; }
      if (!consent) { setError('Allow AI and web research for this lesson first.'); return; }
      void run('Researching and writing your lesson…', async (signal) => {
        await syncAccount(app.owner); if (signal.aborted) return;
        const result = z.object({ material: materialSchema }).parse(await api('/learning/material', { courseId: course.id, lessonId: lesson.id }, signal, undefined, app.owner));
        if (!signal.aborted) { saveLessonDraft(app.owner, course, lesson.id, result.material); setDraft(result.material); requestAnimationFrame(() => ready.current?.scrollIntoView({ block: 'start' })); }
      });
    }}>Write this lesson</button>{!app.online && <p role="status">This lesson has not been written yet. Connect to research it; saved lessons remain available offline.</p>}</div>}
    {wantsText && !lesson.material && <details><summary>Module reading sources</summary><p className="fine-print">AI proposed these pages when planning the course. They are only cited after successful retrieval. Replace inaccessible or irrelevant pages with 1–3 public reading links; saved lessons stay unchanged.</p><label>Reading page URLs<textarea value={readingLinks} onChange={(e) => setReadingLinks(e.target.value)} maxLength={6000} disabled={Boolean(busy)} /></label><button className="secondary-button" disabled={Boolean(busy)} onClick={() => {
      const urls = readingLinks.split('\n').map((s) => s.trim()).filter(Boolean);
      if (!z.array(publicWebUrl).min(1).max(3).safeParse(urls).success) { setError('Enter 1–3 public HTTPS reading links, one per line.'); return; }
      setBusy('Saving reading sources…'); void app.dispatch({ type: 'course.sources', courseId: course.id, module: moduleIndex, urls }, 'Reading sources updated.').then((ok) => { if (ok) { setDraft(undefined); setError(''); } }).finally(() => setBusy(''));
    }}>Save reading sources</button></details>}
    {course.archived && <p className="callout">This course is archived. Saved lessons remain available.</p>}
    {busy && <p role="status">{busy} <button className="subtle-button" onClick={() => controller.current?.abort()}>Cancel request</button></p>}{error && <p className="error" role="alert">{error}</p>}
    {material && <div ref={ready} className="stack">{!lesson.material && <div className="callout"><strong>Review this lesson draft</strong><p>Save it to keep the reading, example and quiz in your course.</p><button className="primary-button" disabled={Boolean(busy)} onClick={() => { setBusy('Saving lesson…'); void app.dispatch({ type: 'course.material', courseId: course.id, lessonId: lesson.id, material }, 'Lesson saved for offline reading.').then((ok) => { if (ok) setDraft(undefined); }).finally(() => setBusy('')); }}>Save lesson</button></div>}
      <ResearchMaterial material={material} />
      {lesson.material && task ? <section className="research-practice"><h4>Try it yourself · {material.practice.minutes} min</h4><p>{material.practice.instructions}</p><p>Done when: {material.practice.criteria}</p><ResearchPractice task={task} app={app} /></section> : <section className="worked-example"><h4>Practice preview · {material.practice.minutes} min</h4><p>{material.practice.instructions}</p><p>Done when: {material.practice.criteria}</p></section>}

    </div>}
  </div>;
}

function ResearchPractice({ task, app }: { task: GrowthState['exercises'][number]; app: GrowthController }) {
  const [reflection, setReflection] = useState(task.details?.reflection ?? '');
  const [busy, setBusy] = useState(false);
  return <div className="stack"><label>My practice reflection<textarea value={reflection} maxLength={2000} onChange={(e) => setReflection(e.target.value)} placeholder="What did you try? What did you learn?" /></label><button className="subtle-button" disabled={busy || reflection === task.details?.reflection} onClick={() => { setBusy(true); void app.dispatch({ type: 'exercise.reflect', id: task.id, reflection }, 'Reflection saved.').finally(() => setBusy(false)); }}>Save reflection</button><button className="primary-button" aria-label={`Complete practice ${task.title}`} disabled={busy || task.completed} onClick={() => { setBusy(true); void app.dispatch({ type: 'exercise.complete', id: task.id }, 'Practice complete.').finally(() => setBusy(false)); }}>{task.completed ? 'Practice completed' : 'I completed the practice'}</button></div>;
}
