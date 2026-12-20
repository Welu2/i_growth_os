import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { GrowthController } from '../app/useGrowth';
import { courseOptions, validateOutline, prepareResearchCourse, type CourseOptions, type ResearchCourse } from '../domain/researchCourse';
import { api, cloudConfigured } from '../services/cloud';
import './ResearchCourse.css';

export function CourseBuilder({ app, topic, onBack, onOpen }: { app: GrowthController; topic: string; onBack: () => void; onOpen: (id: string) => void }) {
  const [options, setOptions] = useState<CourseOptions>({ topic, days: 7, minutes: 30, level: 'beginner', language: 'English' });
  const [parts, setParts] = useState<ReturnType<typeof validateOutline>[]>([]);
  const [planningStep, setPlanningStep] = useState(0);
  const [draft, setDraft] = useState<ResearchCourse>();
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const invalid = courseOptions.safeParse(options);
  function update(change: Partial<CourseOptions>) { setOptions({ ...options, ...change }); setParts([]); setDraft(undefined); setSaved(false); setError(''); }
  async function generate() {
    if (busy) return;
    if (app.owner === 'guest') { app.openAccount('signin'); return; }
    if (!invalid.success) { setError('Enter a topic of at least 3 characters, 1–90 whole days and 10–120 minutes a day.'); return; }
    if (!consent) { setError('Allow AI to use your topic and pace before creating the outline.'); return; }
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError('');
    try {
      const accumulated = [...parts], total = Math.ceil(options.days / 15);
      let model = '';
      for (let part = accumulated.length; part < total; part++) {
        setPlanningStep(part + 1);
        const result = z.object({ outline: z.unknown(), model: z.string(), part: z.number(), totalParts: z.number() }).parse(await api('/learning/course', { options, part, previousModules: accumulated.map((p) => p.modules[0].title) }, AbortSignal.any([request.signal, AbortSignal.timeout(50000)]), undefined, app.owner));
        if (request.signal.aborted) return;
        if (result.part !== part || result.totalParts !== total) throw new Error('The course response did not match this planning step. Retry to continue.');
        accumulated.push(validateOutline(result.outline, { ...options, days: Math.min(15, options.days - part * 15) }));
        setParts([...accumulated]); model = result.model;
      }
      if (!request.signal.aborted) { setDraft(prepareResearchCourse({ title: accumulated[0].title, modules: accumulated.flatMap((p) => p.modules) }, options, model)); setSaved(false); requestAnimationFrame(() => { heading.current?.focus(); heading.current?.scrollIntoView({ block: 'start' }); }); }
    } catch (e) { setError(request.signal.aborted ? 'Generation stopped. Your topic and settings are still here; try again when ready.' : e instanceof Error ? e.message : 'Could not create the outline.'); }
    finally { setBusy(false); }
  }
  return <section className="research-builder stack" aria-label="Create a course"><button className="text-button" onClick={onBack}>← Back to learning</button><div><span className="eyebrow">Your personal course</span><h2>What would you like to learn?</h2><p>Start with a topic. Get a clear path, then learn through explanations, examples and practice here.</p></div>
    {!draft && <form className="stack" onSubmit={(e) => { e.preventDefault(); void generate(); }} noValidate><fieldset disabled={busy} className="stack"><label>Learning topic<textarea value={options.topic} maxLength={500} placeholder="Teach me chess from the beginning" onChange={(e) => update({ topic: e.target.value })} /></label><div className="two-column"><label>Minutes a day<input type="number" min={10} max={120} value={options.minutes} onChange={(e) => update({ minutes: Number(e.target.value) })} /></label><label>Course days<input type="number" min={1} max={90} value={options.days} aria-describedby="course-duration-help" onChange={(e) => update({ days: Number(e.target.value) })} /></label></div><p id="course-duration-help" className="fine-print">Choose 1–90 days. One lesson each day, at your own pace.</p><details><summary>Level & language</summary><div className="two-column"><label>Starting level<select value={options.level} onChange={(e) => update({ level: e.target.value as CourseOptions['level'] })}><option value="beginner">Beginner</option><option value="basic">Some basics</option><option value="intermediate">Intermediate</option></select></label><label>Course language<input value={options.language} maxLength={35} onChange={(e) => update({ language: e.target.value })} /></label></div></details><div className="callout">First review your course outline (up to {Math.ceil(options.days / 15) || 1} AI requests). Each lesson is researched and written when you choose it, then saved for offline reading. Web research and writing use your shared AI allowance. Videos are optional.</div><label className="toggle-row"><span>Use my topic and pace with AI</span><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /></label><button className="primary-button" disabled={!app.online || (app.owner !== 'guest' && !cloudConfigured)}>{busy ? 'Creating your outline…' : parts.length ? 'Continue course outline' : 'Create course outline'}</button></fieldset></form>}
    {app.owner === 'guest' && <p>Sign in to create an AI course. Your local learning tools remain available.</p>}{!app.online && <p role="status">Connect to create a course. Your saved lessons are available offline.</p>}{!cloudConfigured && app.owner !== 'guest' && <p role="alert">AI courses need the published API configuration.</p>}
    {busy && <p role="status">Planning module {planningStep} of {Math.ceil(options.days / 15)}… <button className="subtle-button" onClick={() => controller.current?.abort()}>Cancel generation</button></p>}{error && <p className="error" role="alert">{error}{parts.length > 0 && ` ${parts.length} completed module(s) retained in this form.`}</p>}
    {draft && <section className="draft stack" aria-label="Research course draft"><h3 ref={heading} tabIndex={-1}>Review your course outline</h3><p>{options.days} lessons · {options.minutes} minutes a day. This is an AI-proposed outline; individual lessons will be researched before teaching material is shown.</p><label>Course title<input value={draft.title} maxLength={160} disabled={saved || busy} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>{draft.modules.map((module, i) => <details className="outline-module" key={i} open={i === 0}><summary>Module {i + 1}: {module.title} · {module.lessons.length} lessons</summary><ol>{module.lessons.map((lesson) => <li key={lesson.id}><strong>{lesson.title}</strong><p>{lesson.objective}</p></li>)}</ol></details>)}<div className="button-row"><button className="primary-button" disabled={busy || !draft.title.trim()} onClick={() => {
      if (saved) { onOpen(draft.id); return; }
      setBusy(true); void app.dispatch({ type: 'course.save', course: draft }, 'Course outline saved.').then((ok) => { if (ok) setSaved(true); }).finally(() => setBusy(false));
    }}>{saved ? 'Open course' : 'Save course outline'}</button>{!saved && <button className="secondary-button" disabled={busy} onClick={() => { setDraft(undefined); setParts([]); }}>Edit topic & pace</button>}</div></section>}
  </section>;
}
