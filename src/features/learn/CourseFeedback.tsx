import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Sparkles } from 'lucide-react';
import type { GrowthController } from '../../app/useGrowth';
import type { ResearchCourse } from '../../domain/researchCourse';
import { revisionBase, revisionRequest, revisionResult, revisionTargets, validateRevision } from '../../domain/courseRevision';
import { clearCourseRevision, readCourseRevision, saveCourseRevision, type CourseRevisionDraft } from '../../data/courseRevisionDraft';
import { api, syncAccount } from '../../services/cloud';

export function CourseFeedback({ app, course, currentModule }: { app: GrowthController; course: ResearchCourse; currentModule: number }) {
  const [restored] = useState(() => { const d = readCourseRevision(app.owner, app.state!.researchCourses, app.state!.exercises); return d?.courseId === course.id ? d : undefined; });
  const [open, setOpen] = useState(Boolean(restored));
  const [module, setModule] = useState(restored?.module ?? (revisionTargets(course, currentModule, app.state!.exercises).length ? currentModule : Math.max(0, course.modules.findIndex((_, i) => revisionTargets(course, i, app.state!.exercises).length))));
  const [feedback, setFeedback] = useState(restored?.feedback ?? '');
  const [draft, setDraft] = useState<CourseRevisionDraft | undefined>(restored);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const controller = useRef<AbortController | null>(null);
  const review = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const base = revisionBase(course, module, app.state!.exercises);
  const targets = revisionTargets(course, module, app.state!.exercises);
  const stale = draft && draft.base !== base;
  function discard() { setDraft(undefined); clearCourseRevision(app.owner); setError(''); setNotice(''); }
  async function generate() {
    if (busy) return;
    if (app.owner === 'guest') { app.openAccount('signin'); return; }
    const parsed = revisionRequest.safeParse({ courseId: course.id, module, base, feedback });
    if (!parsed.success) { setError('Describe the change in 5–1,500 characters.'); return; }
    if (!consent) { setError('Allow AI to use your feedback first.'); return; }
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError(''); setNotice('');
    try {
      await syncAccount(app.owner); if (request.signal.aborted) return;
      const result = revisionResult.parse(await api('/learning/revise', parsed.data, AbortSignal.any([request.signal, AbortSignal.timeout(50000)]), undefined, app.owner));
      if (request.signal.aborted) return;
      if (result.base !== base) throw new Error('This course changed. Request a fresh update.');
      validateRevision(resultWithoutBase(result), targets);
      const next = { ...result, courseId: course.id, module, feedback: parsed.data.feedback, at: Date.now() };
      saveCourseRevision(app.owner, next); setDraft(next);
      requestAnimationFrame(() => { review.current?.focus(); review.current?.scrollIntoView({ block: 'center' }); });
    } catch (e) { if (!request.signal.aborted) setError(e instanceof Error ? e.message : 'Could not update this course.'); }
    finally { setBusy(false); }
  }
  return <details className="course-feedback" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><MessageSquare size={18} aria-hidden="true" /> Adjust course</summary>
    <div className="stack">
      <p className="fine-print">Update unstarted lessons. Saved lessons, videos and progress stay.</p>
      {!draft && <form className="stack" onSubmit={(event) => { event.preventDefault(); void generate(); }}>
        <label>Module<select value={module} disabled={busy || course.archived} onChange={(e) => { setModule(Number(e.target.value)); setError(''); }}>
          {course.modules.map((m, i) => <option key={i} value={i}>{i + 1}. {m.title} · {revisionTargets(course, i, app.state!.exercises).length} to update</option>)}
        </select></label>
        <label>Your feedback<textarea value={feedback} minLength={5} maxLength={1500} required disabled={busy || course.archived} placeholder="Make this easier. Add everyday examples and smaller steps." onChange={(e) => { setFeedback(e.target.value); setError(''); setNotice(''); }} /></label>
        <label className="toggle-row"><span>Share feedback with AI · 1 request</span><input type="checkbox" checked={consent} disabled={busy} onChange={(e) => { setConsent(e.target.checked); setError(''); }} /></label>
        <button className="primary-button" disabled={busy || !app.online || course.archived || !targets.length}><Sparkles size={18} aria-hidden="true" />{busy ? 'Updating…' : 'Preview update'}</button>
      </form>}
      {!targets.length && <p role="status">No unstarted lessons in this module. Choose another module.</p>}
      {course.archived && <p role="status">Archived courses cannot be updated.</p>}
      {!app.online && <p role="status">Connect to request an AI update. Saved lessons still work offline.</p>}
      {busy && !saving && <button className="subtle-button" onClick={() => { controller.current?.abort(); setNotice('Update cancelled. Your course is unchanged.'); }}>Cancel request</button>}
      {error && <p className="error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
      {draft && <section className="stack" aria-label="Review course update"><h3 ref={review} tabIndex={-1}>Review update</h3><p>{draft.summary}</p>
        {draft.lessons.map((l) => { const previous = course.modules[module].lessons.find((old) => old.id === l.id); return <article className="callout" key={l.id}><small>Before: {previous?.title ?? 'Lesson changed'}</small><h4>{l.title}</h4><p>{l.objective}</p><details><summary>Previous objective</summary><p>{previous?.objective ?? 'This outline has changed.'}</p></details></article>; })}
        {stale && <p className="error" role="alert">This course changed. Edit feedback and request a fresh update.</p>}
        <div className="button-row"><button className="primary-button" disabled={busy || Boolean(stale) || course.archived} onClick={() => {
          setBusy(true); setSaving(true); setError('');
          void app.dispatch({ type: 'course.revise', courseId: course.id, module, base: draft.base, lessons: draft.lessons.map((l) => ({ ...l, previousId: l.id, id: crypto.randomUUID() })) }, 'Course updated.').then((ok) => { if (ok) { discard(); setNotice('Course updated. Your progress is kept.'); } }).finally(() => { setBusy(false); setSaving(false); });
        }}>Apply update</button><button className="secondary-button" disabled={busy} onClick={discard}>Edit feedback</button></div>
        <button className="subtle-button" disabled={busy} onClick={() => { discard(); setFeedback(''); setConsent(false); }}>Discard update</button>
      </section>}
    </div>
  </details>;
}
function resultWithoutBase(result: ReturnType<typeof revisionResult.parse>) { return { summary: result.summary, lessons: result.lessons }; }
