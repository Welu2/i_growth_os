import { readCourseDraft, saveCourseDraft, clearCourseDraft } from '../data/courseDraft';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { GrowthController } from '../app/useGrowth';
import { courseOptions, validateOutline, prepareResearchCourse, type CourseOptions, type ResearchCourse } from '../domain/researchCourse';
import { api, cloudConfigured } from '../services/cloud';
import './ResearchCourse.css';

export function CourseBuilder({ app, topic, onBack, onOpen }: { app: GrowthController; topic: string; onBack: () => void; onOpen: (id: string) => void }) {
  const [restored] = useState(() => { const draft = readCourseDraft(app.owner); return draft && (!topic || draft.options.topic === topic) ? draft : undefined; });
  const [options, setOptions] = useState<CourseOptions>(restored?.options ?? { topic, days: 7, minutes: 30, level: 'beginner', language: 'English', formats: ['text', 'video'] });
  const [parts, setParts] = useState<ReturnType<typeof validateOutline>[]>(restored?.parts ?? []);
  const [planningStep, setPlanningStep] = useState(0);
  const [draft, setDraft] = useState<ResearchCourse | undefined>(restored?.draft);
  const [consent, setConsent] = useState(false);
  const [showValidation, setShowValidation] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const validation = courseOptions.safeParse(options);
  const messages: Partial<Record<keyof CourseOptions, string>> = {
    topic: 'Enter a learning topic with 3–500 characters.', days: 'Choose 1–90 whole days.',
    minutes: 'Choose 10–120 whole minutes a day.', language: 'Enter a language with 1–35 characters.',
    formats: 'Tick Text, Video, or both.',
  };
  const fieldErrors = Object.fromEntries(!validation.success && showValidation ? validation.error.issues.map((issue) => [issue.path[0], messages[issue.path[0] as keyof CourseOptions] ?? issue.message]) : []);
  const fieldError = (field: keyof CourseOptions) => fieldErrors[field] ? <span id={`course-${field}-error`} className="field-error" role="alert">{fieldErrors[field]}</span> : null;
  const fieldProps = (field: keyof CourseOptions) => ({ 'aria-label': ({ topic: 'Learning topic', days: 'Course days', minutes: 'Minutes a day', language: 'Course language' } as Partial<Record<keyof CourseOptions, string>>)[field], 'aria-invalid': Boolean(fieldErrors[field]), 'aria-describedby': fieldErrors[field] ? `course-${field}-error` : undefined });
  function toggleFormat(format: 'text' | 'video', checked: boolean) { update({ formats: checked ? [...options.formats, format] : options.formats.filter((f) => f !== format) }); }
  function update(change: Partial<CourseOptions>) { clearCourseDraft(app.owner); setOptions({ ...options, ...change }); setParts([]); setDraft(undefined); setSaved(false); setError(''); }
  async function generate() {
    if (busy) return;
    if (app.owner === 'guest') { app.openAccount('signin'); return; }
    setShowValidation(true);
    if (!validation.success) { setError(''); requestAnimationFrame(() => { const field = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]'); field?.closest('details')?.setAttribute('open', ''); field?.focus(); }); return; }
    if (!consent) { setError('Tick “Use my topic and pace with AI” to create your outline.'); form.current?.querySelector<HTMLElement>('[name="ai-consent"]')?.focus(); return; }
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError('');
    try {
      const accumulated = [...parts], total = Math.ceil(options.days / 15);
      let model = restored?.model ?? '';
      for (let part = accumulated.length; part < total; part++) {
        setPlanningStep(part + 1);
        const result = z.object({ outline: z.unknown(), model: z.string(), part: z.number(), totalParts: z.number() }).parse(await api('/learning/course', { options, part, previousModules: accumulated.map((p) => p.modules[0].title) }, AbortSignal.any([request.signal, AbortSignal.timeout(50000)]), undefined, app.owner));
        if (request.signal.aborted) return;
        if (result.part !== part || result.totalParts !== total) throw new Error('The course response did not match this planning step. Retry to continue.');
        accumulated.push(validateOutline(result.outline, { ...options, days: Math.min(15, options.days - part * 15) }));
        setParts([...accumulated]); model = result.model;
        saveCourseDraft(app.owner, { options, parts: accumulated, model });
      }
      if (!request.signal.aborted) { const ready = prepareResearchCourse({ title: accumulated[0].title, modules: accumulated.flatMap((p) => p.modules) }, options, model); setDraft(ready); saveCourseDraft(app.owner, { options, parts: accumulated, model, draft: ready }); setSaved(false); requestAnimationFrame(() => { heading.current?.focus(); heading.current?.scrollIntoView({ block: 'start' }); }); }
    } catch (e) { setError(request.signal.aborted ? 'Generation stopped. Your topic and settings are still here; try again when ready.' : e instanceof Error ? e.message : 'Could not create the outline.'); }
    finally { setBusy(false); }
  }
  return <section className="research-builder stack" aria-label="Create a course"><button className="text-button" onClick={onBack}>← Back to learning</button><div><span className="eyebrow">Your personal course</span><h2>What would you like to learn?</h2><p>Start with a topic. Get a clear path, then read, watch and practice here.</p></div>
    {!draft && <form ref={form} className="stack" onSubmit={(e) => { e.preventDefault(); void generate(); }} noValidate>
      <fieldset disabled={busy} className="stack">
        <label>Learning topic<textarea value={options.topic} maxLength={500} placeholder="Teach me chess from the beginning" {...fieldProps('topic')} onChange={(e) => update({ topic: e.target.value })} />{fieldError('topic')}</label>
        <fieldset className="course-formats" aria-describedby="course-formats-help">
          <legend>How do you want to learn?</legend>
          <p id="course-formats-help" className="fine-print">Tick either option, or both.</p>
          <div className="course-format-options">
            <label><input type="checkbox" checked={options.formats.includes('text')} {...fieldProps('formats')} onChange={(e) => toggleFormat('text', e.target.checked)} /><span>Text<small>Explanations, examples & quizzes</small></span></label>
            <label><input type="checkbox" checked={options.formats.includes('video')} {...fieldProps('formats')} onChange={(e) => toggleFormat('video', e.target.checked)} /><span>Video<small>Watch lessons inside the app</small></span></label>
          </div>{fieldError('formats')}
        </fieldset>
        <div className="two-column">
          <label>Minutes a day<input type="number" inputMode="numeric" min={10} max={120} step={1} value={Number.isFinite(options.minutes) ? options.minutes : ''} {...fieldProps('minutes')} onChange={(e) => update({ minutes: e.target.valueAsNumber })} />{fieldError('minutes')}</label>
          <label>Course days<input type="number" inputMode="numeric" min={1} max={90} step={1} value={Number.isFinite(options.days) ? options.days : ''} {...fieldProps('days')} onChange={(e) => update({ days: e.target.valueAsNumber })} />{fieldError('days')}</label>
        </div>
        <p className="fine-print">{validation.success ? `${Math.ceil(options.days / 15)} AI request${options.days > 15 ? 's' : ''} for this outline. Start with 7 days to use less.` : '10–120 minutes a day · 1–90 days'}</p>
        <details><summary>Level & language</summary><div className="two-column"><label>Starting level<select value={options.level} onChange={(e) => update({ level: e.target.value as CourseOptions['level'] })}><option value="beginner">Beginner</option><option value="basic">Some basics</option><option value="intermediate">Intermediate</option></select></label><label>Course language<input value={options.language} maxLength={35} {...fieldProps('language')} onChange={(e) => update({ language: e.target.value })} />{fieldError('language')}</label></div></details>
        <div className="callout">
          {validation.success ? <>Review your course outline first ({Math.ceil(options.days / 15)} AI {options.days <= 15 ? 'request' : 'requests'}).</> : 'Set your topic, format and pace to create an outline.'}
          {options.formats.includes('text') && <p>Write each lesson when you’re ready: AI reads public sources, then creates explanations, examples and quizzes. Two AI requests per lesson; saved text works offline.</p>}
          {options.formats.includes('video') && <p>Find and choose a video for each lesson, then watch here. Video search is separate from AI writing and needs a connection.</p>}
        </div>
        <label className="toggle-row"><span>Use my topic and pace with AI</span><input name="ai-consent" type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setError(''); }} /></label>
        <button className="primary-button" disabled={!app.online || (app.owner !== 'guest' && !cloudConfigured)}>{busy ? 'Creating your outline…' : parts.length ? 'Continue course outline' : 'Create course outline'}</button>
      </fieldset>
    </form>}
    {app.owner === 'guest' && <p>Sign in to create an AI course. Your local learning tools remain available.</p>}{!app.online && <p role="status">Connect to create a course. Your saved lessons are available offline.</p>}{!cloudConfigured && app.owner !== 'guest' && <p role="alert">AI courses need the published API configuration.</p>}
    {busy && <p role="status">Planning module {planningStep} of {Math.ceil(options.days / 15)}… <button className="subtle-button" onClick={() => controller.current?.abort()}>Cancel generation</button></p>}{error && <p className="error" role="alert">{error}{parts.length > 0 && ` ${parts.length} completed module(s) saved in this tab.`}</p>}
    {draft && <section className="draft stack" aria-label="Research course draft"><h3 ref={heading} tabIndex={-1}>Review your course outline</h3><p>{options.days} lessons · {options.minutes} minutes a day. {options.formats.includes('text') ? 'Text lessons will be researched when you request them.' : 'Choose a video for each lesson inside your course.'}</p><label>Course title<input value={draft.title} maxLength={160} disabled={saved || busy} onChange={(e) => { const next = { ...draft, title: e.target.value }; setDraft(next); if (next.title.trim()) saveCourseDraft(app.owner, { options, parts, model: next.model, draft: next }); }} /></label>{draft.modules.map((module, i) => <details className="outline-module" key={i} open={i === 0}><summary>Module {i + 1}: {module.title} · {module.lessons.length} lessons</summary><ol>{module.lessons.map((lesson) => <li key={lesson.id}><strong>{lesson.title}</strong><p>{lesson.objective}</p></li>)}</ol></details>)}<div className="button-row"><button className="primary-button" disabled={busy || !draft.title.trim()} onClick={() => {
      if (saved) { onOpen(draft.id); return; }
      setBusy(true); void app.dispatch({ type: 'course.save', course: draft }, 'Course outline saved.').then((ok) => { if (ok) { setSaved(true); clearCourseDraft(app.owner); } }).finally(() => setBusy(false));
    }}>{saved ? 'Open course' : 'Save course outline'}</button>{!saved && <button className="secondary-button" disabled={busy} onClick={() => { setDraft(undefined); setParts([]); clearCourseDraft(app.owner); }}>Edit topic & pace</button>}</div></section>}
  </section>;
}
