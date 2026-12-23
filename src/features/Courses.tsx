import { SearchField } from '../components/SearchField';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, Play, Plus } from 'lucide-react';
import type { GrowthController } from '../app/useGrowth';
import type { SavedCurriculum } from '../domain/videoLearning';
import { VideoPlayer } from '../components/VideoPlayer';
import './Courses.css';
import { ResearchClassroom } from './ResearchClassroom';
import { DeleteCourse } from './learn/DeleteCourse';

type Lesson = SavedCurriculum['lessons'][number];
type Step = { id: string; lesson: Lesson; kind: 'video' | 'reading'; resourceId?: string; title: string };
function courseSteps(course: SavedCurriculum): Step[] {
  return course.lessons.flatMap((lesson) => {
    const refs = course.references.filter((ref) => lesson.evidenceIds.includes(ref.key));
    const videos: Step[] = lesson.videoMinutes > 0 ? [...new Map(refs.map((ref) => [ref.resourceId, ref])).values()].map((ref) => ({ id: `${lesson.id}:${ref.resourceId}`, lesson, kind: 'video', resourceId: ref.resourceId, title: ref.title })) : [];
    return [...videos, { id: `${lesson.id}:reading`, lesson, kind: 'reading' as const, title: 'Read & practice' }];
  });
}
export function Courses({ app, activeId, onOpen, onCreate, step, onStepChange }: { step?: string; onStepChange: (step: string) => void; app: GrowthController; activeId?: string; onOpen: (id?: string) => void; onCreate: () => void }) {
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState('');
  const matches = (title: string) => title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const research = app.state!.researchCourses.find((c) => c.id === activeId);
  if (research) return <ResearchClassroom key={`${app.owner}:${research.id}`} app={app} course={research} initialStep={step} onStepChange={onStepChange} onBack={() => onOpen(undefined)} />;
  const course = app.state!.curricula.find((item) => item.id === activeId);
  if (course) return <CourseRoom key={`${app.owner}:${course.id}`} app={app} course={course} initialStep={step} onStepChange={onStepChange} onBack={() => onOpen(undefined)} />;
  const courses = app.state!.curricula.filter((item) => (showArchived || !item.archived) && matches(item.title));
  const researchCourses = app.state!.researchCourses.filter((item) => (showArchived || !item.archived) && matches(item.title));
  return <section className="courses" aria-label="My courses"><div className="section-heading"><div><h2>My courses</h2></div><button className="primary-button" onClick={onCreate}><Plus size={18} aria-hidden="true" /> Create a course</button></div>
    {(app.state!.curricula.length + app.state!.researchCourses.length > 0) && <div className="course-search"><SearchField label="Search your courses" value={query} onChange={setQuery} placeholder="Find a course…" /></div>}
    {!courses.length && !researchCourses.length && <p className="callout" role="status">{query ? 'No courses match. Try another topic or clear your search.' : 'Create a course on any topic, with text, videos, or both.'}</p>}
    <div className="course-grid">{researchCourses.map((c) => {
      const lessons = c.modules.flatMap((m) => m.lessons), completed = lessons.filter((l) => app.state!.exercises.some((e) => e.id === l.id && e.completed)).length;
      return <article className="course-card" key={c.id}><span className="eyebrow">{c.archived ? 'Archived course' : 'AI learning course'}</span><h3>{c.title}</h3><p>{c.modules.length} modules · {lessons.length} lessons · {c.options.minutes} min a day</p><progress aria-label={`${c.title} progress`} max={lessons.length} value={completed} /><p>{completed} practiced{c.options.formats.includes('text') && ` · ${lessons.filter((l) => l.material).length} ready to read`}{c.options.formats.includes('video') && ` · ${lessons.filter((l) => l.videoResourceId).length} videos`}</p><button className="secondary-button" onClick={() => onOpen(c.id)}>{completed ? 'Continue course' : 'Start course'} <ArrowRight size={17} /></button><DeleteCourse app={app} id={c.id} title={c.title} kind="course" /></article>;
    })}{courses.map((item) => {
      const completed = item.lessons.filter((lesson) => app.state!.exercises.some((task) => task.id === lesson.id && task.completed)).length;
      return <article className="course-card" key={item.id}><span className="eyebrow">{item.archived ? 'Archived course' : item.source === 'Curated plan' ? 'Curated course' : 'AI-assisted course'}</span><h3>{item.title}</h3><p>{item.lessons.length} lessons · {item.options.minutes} min a day</p><progress aria-label={`${item.title} progress`} max={item.lessons.length} value={completed} /><p>{completed} of {item.lessons.length} lessons practiced</p><button className="secondary-button" onClick={() => onOpen(item.id)}>{completed ? 'Continue course' : 'Start course'} <ArrowRight size={17} /></button><DeleteCourse app={app} id={item.id} title={item.title} kind="curriculum" /></article>;
    })}</div>
    {(app.state!.curricula.some((item) => item.archived) || app.state!.researchCourses.some((c) => c.archived)) && <button className="subtle-button" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Hide archived courses' : 'Show archived courses'}</button>}
  </section>;
}
function CourseRoom({ app, course, onBack, initialStep, onStepChange }: { initialStep?: string; onStepChange: (step: string) => void; app: GrowthController; course: SavedCurriculum; onBack: () => void }) {
  const steps = courseSteps(course);
  const first = steps.find((step) => !app.state!.exercises.find((task) => task.id === step.lesson.id)?.completed) ?? steps[0];
  const active = steps.find((s) => s.id === initialStep)?.id ?? first.id;
  const [outline, setOutline] = useState(false);
  useEffect(() => { if (initialStep !== active) onStepChange(active); }, [active, initialStep, onStepChange]);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); title.current?.scrollIntoView({ block: 'start' }); }, []);
  const step = steps.find((item) => item.id === active) ?? first;
  const index = steps.findIndex((item) => item.id === step.id);
  const resource = app.state!.resources.find((item) => item.id === step.resourceId && !item.deleted);
  const completed = course.lessons.filter((lesson) => app.state!.exercises.some((task) => task.id === lesson.id && task.completed)).length;
  function go(id: string) { onStepChange(id); setOutline(false); requestAnimationFrame(() => { heading.current?.focus(); heading.current?.scrollIntoView({ block: 'start' }); }); }
  return <section className="course-room" aria-label="Course classroom">
    <div className="section-heading"><button className="icon-button" aria-label="All courses" title="All courses" onClick={onBack}><ArrowLeft size={20} /></button><DeleteCourse app={app} id={course.id} title={course.title} kind="curriculum" onDeleted={onBack} /></div>
    <header className="course-heading"><h2 ref={title} tabIndex={-1}>{course.title}</h2><p>{completed} of {course.lessons.length} lessons practiced · {course.source}</p><p>{course.options.minutes} min a day{course.options.warmup > 0 && ` · ${course.options.warmup} min warm-up`}{course.options.cooldown > 0 && ` · ${course.options.cooldown} min cool-down`}</p><progress aria-label="Course progress" max={course.lessons.length} value={completed} /></header>
    <button className="secondary-button course-outline-toggle" aria-expanded={outline} onClick={() => setOutline(!outline)}>Course outline · Lesson {step.lesson.day}</button>
    <div className="course-layout"><nav className="course-outline" data-open={outline} aria-label="Course outline"><h3>Course content</h3><ol>{course.lessons.map((lesson) => {
      const done = app.state!.exercises.some((task) => task.id === lesson.id && task.completed);
      return <li key={lesson.id}><strong>{done && <Check size={16} aria-label="Practiced" />} {lesson.day}. {lesson.title}</strong><ul>{steps.filter((item) => item.lesson.id === lesson.id).map((item) => <li key={item.id}><button aria-current={item.id === step.id ? 'step' : undefined} onClick={() => go(item.id)}>{item.kind === 'video' ? <Play size={16} /> : <BookOpen size={16} />}<span>{item.title}</span></button></li>)}</ul></li>;
    })}</ol></nav>
      <article className="course-content"><span className="eyebrow">Lesson {step.lesson.day} · {step.kind === 'video' ? 'Video' : 'Reading & practice'}</span><h3 ref={heading} tabIndex={-1}>{step.kind === 'video' ? step.title : step.lesson.title}</h3>
        {step.kind === 'video' ? <div className="course-video" key={step.id}>{!resource ? <p className="callout">This video was removed from your library. The reading and practice are still available.</p> : app.online ? <VideoPlayer resource={resource} app={app} showStatus={false} /> : <p className="callout">Connect to the internet to play this video. You can read and practice offline.</p>}<p className="fine-print">Plan up to {step.lesson.videoMinutes} minutes across this lesson’s videos. Use the player controls to watch here.</p></div> : <CourseReading key={step.id} lesson={step.lesson} app={app} />}
        <div className="course-navigation"><button className="secondary-button" disabled={index === 0} onClick={() => go(steps[index - 1].id)}><ArrowLeft size={17} /> Previous</button>{index + 1 < steps.length ? <button className="primary-button" onClick={() => go(steps[index + 1].id)}>Next <ArrowRight size={17} /></button> : <button className="secondary-button" onClick={onBack}>Back to courses</button>}</div>
      </article></div>
    <details className="course-options"><summary>Course options</summary><p>Videos are optional resources. Watching or reading alone does not award Growth Coins; complete the independent practice when ready.</p>{course.gaps.map((gap, i) => <p key={i}>{gap}</p>)}{!course.archived && <button className="subtle-button" onClick={() => { if (window.confirm('Archive this course? Its lessons and progress will remain available under archived courses.')) void app.dispatch({ type: 'curriculum.archive', id: course.id }).then((ok) => { if (ok) onBack(); }); }}>Archive course</button>}</details>
  </section>;
}
function CourseReading({ lesson, app }: { lesson: Lesson; app: GrowthController }) {
  const task = app.state!.exercises.find((item) => item.id === lesson.id);
  const [reflection, setReflection] = useState(task?.details?.reflection ?? '');
  const [busy, setBusy] = useState(false);
  return <div className="course-reading stack"><p className="course-objective">{lesson.objective}</p><div className="course-reading-text">{lesson.instructions.split('\n').filter(Boolean).map((paragraph, i) => <p key={i}>{paragraph}</p>)}</div><section className="course-practice"><h4>Try it yourself · {lesson.practiceMinutes} min</h4><p>{lesson.criteria}</p>{task ? <><label>My practice reflection<textarea value={reflection} onChange={(event) => setReflection(event.target.value)} maxLength={2000} placeholder="What did you try? What did you learn?" /></label><button className="subtle-button" disabled={busy || reflection === task.details?.reflection} onClick={() => { setBusy(true); void app.dispatch({ type: 'exercise.reflect', id: task.id, reflection }, 'Reflection saved.').finally(() => setBusy(false)); }}>Save reflection</button><button className="primary-button" aria-label={`Complete practice ${task.title}`} disabled={task.completed || busy} onClick={() => { setBusy(true); void app.dispatch({ type: 'exercise.complete', id: task.id }, 'Practice complete.').finally(() => setBusy(false)); }}>{task.completed ? <><Check size={17} /> Practice completed</> : 'I completed the practice'}</button></> : <p>Practice progress is unavailable. Reopen the course after synchronization.</p>}</section></div>;
}
