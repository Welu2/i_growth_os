import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { GrowthController } from '../app/useGrowth';
import { AccountForm } from './AccountForm';
import { Modal } from '../components/Modal';
import { db } from '../data/database';
import type { Transcript } from '../domain/transcripts';
import { evidenceIsCurrent, evidenceSchema, learningOptions, prepareCurriculum, retrieveEvidence, savedCurriculumSchema, validateAnswer, validateCurriculum, type CurriculumDraft, type LearningAnswer, type LearningEvidence, type LearningOptions, type SavedCurriculum } from '../domain/videoLearning';
import { zumbaOptions, zumbaStarter } from '../domain/zumbaStarter';
import { api, cloudConfigured } from '../services/cloud';
import { runtime } from '../services/youtube';
import './VideoLearning.css';

function sourceLink(e: LearningEvidence) {
  const url = new URL(e.url);
  if (e.start !== null && url.hostname === 'www.youtube.com') url.searchParams.set('t', `${Math.floor(e.start)}s`);
  return url.href;
}
export function VideoLearning({ app, sources, onClose }: { app: GrowthController; sources: Transcript[]; onClose: () => void }) {
  const [signInOpen, setSignInOpen] = useState(false);
  const [options, setOptions] = useState<LearningOptions>({ ...zumbaOptions });
  const [mode, setMode] = useState<'plan' | 'ask'>('plan');
  const [question, setQuestion] = useState('');
  const [results, setResults] = useState<LearningEvidence[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [evidence, setEvidence] = useState<LearningEvidence[]>([]);
  const [consent, setConsent] = useState(false);
  const [draft, setDraft] = useState<CurriculumDraft>();
  const [plan, setPlan] = useState<SavedCurriculum>();
  const [answer, setAnswer] = useState<LearningAnswer>();
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const connected = cloudConfigured && app.owner !== 'guest' && app.online;
  const resources = app.state!.resources.filter((r) => !r.deleted);
  const current = evidenceIsCurrent(evidence, sources, app.state!.resources);
  const validOptions = learningOptions.safeParse(options).success;
  function reset() { request.current?.abort(); setConsent(false); setPlan(undefined); setDraft(undefined); setAnswer(undefined); setSaved(false); setError(''); }
  function updateOptions(changes: Partial<LearningOptions>) { reset(); setEvidence([]); setResults([]); setSearched(false); setOptions({ ...options, ...changes }); }
  async function run(task: (signal: AbortSignal) => Promise<void>) {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    const timer = setTimeout(() => controller.abort(), 50000);
    setBusy(true); setError('');
    try { await task(controller.signal); }
    catch (e) { if (request.current === controller) setError(controller.signal.aborted ? 'Request stopped. You can try again.' : e instanceof Error ? e.message : 'This request could not finish.'); }
    finally { clearTimeout(timer); if (request.current === controller) setBusy(false); }
  }
  async function discover() {
    reset(); setEvidence([]); setResults([]); setSearched(false);
    await run(async (signal) => {
      const data = z.object({ evidence: z.array(evidenceSchema).max(5) }).parse(await api('/learning/discover', learningOptions.parse(options), signal, undefined, app.owner));
      if (!signal.aborted) { setResults(data.evidence); setSearched(true); }
    });
  }
  function reviewLocal() {
    reset(); setResults([]);
    const groups = selected.map((id) => { const resource = resources.find((r) => r.id === id); const source = sources.find((s) => s.resourceId === id); return source && resource ? retrieveEvidence(source, resource, mode === 'ask' ? question : options.goal, mode === 'plan') : []; });
    const passages = [...groups.flatMap((g) => g.slice(0, 1)), ...groups.flatMap((g) => g.slice(1))].slice(0, 8);
    setEvidence(passages);
    if (!passages.length) setError('No matching transcript passages. Try words from your transcript or import more relevant text.');
    else if (groups.some((g) => !g.length)) setError('Some selected sources have no matching passages. Only the excerpts below will be shared.');
  }
  async function generate() {
    setPlan(undefined); setDraft(undefined); setAnswer(undefined); setSaved(false);
    await run(async (signal) => {
      if (!consent || !current) throw new Error('Review the current excerpts before sharing.');
      if (evidence.some((e) => e.resourceId)) await app.sync();
      if (signal.aborted) return;
      const local = await db.sources.where('owner').equals(app.owner).toArray();
      const doc = await db.documents.get(app.owner);
      if (!doc || !evidenceIsCurrent(evidence, local, doc.state.resources)) throw new Error('A source changed. Review the excerpts again.');
      const data = await api(mode === 'plan' ? '/learning/plan' : '/learning/ask', mode === 'plan' ? { options, evidence } : { question, evidence }, signal, undefined, app.owner);
      const after = await db.sources.where('owner').equals(app.owner).toArray();
      const document = await db.documents.get(app.owner);
      if (signal.aborted) return;
      if (!document || !evidenceIsCurrent(evidence, after, document.state.resources)) throw new Error('A source changed during generation. Review the excerpts again.');
      if (mode === 'plan') {
        const result = z.object({ draft: z.unknown(), model: z.string().max(100) }).parse(data);
        const checked = validateCurriculum(result.draft, options, evidence); setDraft(checked);
        if (checked.status === 'draft') setPlan(prepareCurriculum(checked, options, evidence, 'AI response', result.model));
      } else setAnswer(validateAnswer(z.object({ answer: z.unknown() }).parse(data).answer, evidence));
    });
  }
  function starter() {
    reset(); const data = zumbaStarter(); setOptions({ ...zumbaOptions }); setMode('plan'); setResults([]); setEvidence(data.evidence); setDraft(data.draft); setPlan(data.plan);
    setSaved(app.state!.curricula.some((p) => p.id === data.plan.id));
  }
  const citationView = (citations: { evidenceId: string; quote: string }[]) => citations.map((c, i) => { const source = evidence.find((e) => e.id === c.evidenceId); return source && <blockquote key={`${c.evidenceId}:${i}`}><p>{c.quote}</p><a href={sourceLink(source)} target="_blank" rel="noopener noreferrer">{source.title}{source.start !== null ? ` · imported time ${runtime(source.start)}` : ''} ↗</a></blockquote>; });
  return <Modal title="Learn with videos" onClose={() => { request.current?.abort(); onClose(); }}>
    <p>Choose a goal and a daily budget. Open videos for a one-time session, or review the sources and build an optional plan of up to 30 days.</p>
    <fieldset disabled={busy || saving} className="stack video-learning">
      <label>Learning goal<input value={options.goal} onChange={(e) => updateOptions({ goal: e.target.value })} maxLength={500} placeholder="Learn Zumba" /></label>
      <div className="two-column"><label>Daily minutes<input type="number" min={10} max={120} value={options.minutes} onChange={(e) => updateOptions({ minutes: Number(e.target.value) })} /></label><label>Number of days<input type="number" min={1} max={30} step={1} value={options.days} onChange={(e) => updateOptions({ days: Number(e.target.value) })} /></label></div>
      <div className="two-column"><label>Starting level<select value={options.level} onChange={(e) => updateOptions({ level: e.target.value as LearningOptions['level'] })}><option value="beginner">Beginner</option><option value="basic">Some basics</option><option value="intermediate">Intermediate</option></select></label><label>Plan language<input value={options.language} onChange={(e) => updateOptions({ language: e.target.value })} maxLength={35} /></label></div>
      <label className="toggle-row"><span>Reserve time for movement warm-up and cool-down</span><input type="checkbox" checked={options.warmup > 0} onChange={(e) => updateOptions({ warmup: e.target.checked ? 5 : 0, cooldown: e.target.checked ? 5 : 0 })} /></label>
      <p className="callout">{options.warmup > 0 ? `${options.warmup} min warm-up + ${options.minutes - options.warmup - options.cooldown} min learning and practice + ${options.cooldown} min cool-down.` : `${options.minutes} minutes for optional video and independent practice.`}</p>
      {!validOptions && <p role="alert">Choose 1–30 whole days and 10–120 daily minutes. Leave at least five minutes for learning.</p>}
      <div className="button-row"><button className="primary-button" disabled={!app.online || !validOptions} onClick={() => { if (app.owner === 'guest') setSignInOpen(true); else if (!cloudConfigured) setError('Connected learning needs the published API configuration.'); else void discover(); }}>Find videos for my goal</button><button className="secondary-button" onClick={starter}>Try curated Zumba starter</button></div>
      {!connected && <p className="callout">{app.owner === 'guest' ? 'You are in guest mode. Find videos opens sign-in; the curated starter works without an account.' : !app.online ? 'You are offline. Saved practice and the curated starter remain available.' : 'Connected learning needs the published API configuration.'}</p>}
      {searched && !results.length && <p role="status">No available videos were found. Try a more specific goal or use saved transcripts.</p>}
      {results.length > 0 && <section className="stack"><h3>Choose your videos</h3><p>Provider titles and descriptions, not transcripts or visual analysis. Longer videos can be used in short portions.</p>{results.map((e) => <div key={e.id} className="learning-source"><label className="toggle-row"><span>{e.title} · {runtime(e.durationSeconds!)}</span><input type="checkbox" aria-label={`Choose ${e.title}`} checked={evidence.some((s) => s.id === e.id)} onChange={(event) => { reset(); setEvidence(event.target.checked ? [...evidence, e] : evidence.filter((s) => s.id !== e.id)); }} /></label><a href={e.url} target="_blank" rel="noopener noreferrer">Open on YouTube ↗</a></div>)}</section>}
      <details><summary>Use my saved transcripts</summary><div className="stack"><label>What would you like to do?<select value={mode} onChange={(e) => { reset(); setEvidence([]); setMode(e.target.value as 'plan' | 'ask'); }}><option value="plan">Build a curriculum</option><option value="ask">Ask a cited question</option></select></label>{mode === 'ask' && <label>Your question<textarea value={question} maxLength={1000} onChange={(e) => { reset(); setEvidence([]); setQuestion(e.target.value); }} /></label>}{sources.filter((s) => resources.some((r) => r.id === s.resourceId)).map((s) => <label className="toggle-row" key={s.resourceId}><span>{resources.find((r) => r.id === s.resourceId)?.title}</span><input type="checkbox" checked={selected.includes(s.resourceId)} disabled={!selected.includes(s.resourceId) && selected.length >= 5} onChange={(e) => { reset(); setEvidence([]); setSelected(e.target.checked ? [...selected, s.resourceId] : selected.filter((id) => id !== s.resourceId)); }} /></label>)}{!sources.length && <p>Add a transcript to a saved video in Library first. YouTube and TikTok links alone do not supply transcripts.</p>}<button className="secondary-button" disabled={!selected.length || (mode === 'ask' && question.trim().length < 3)} onClick={reviewLocal}>Review transcript excerpts</button></div></details>
      {evidence.length > 0 && <section className="stack"><h3>Review what AI will receive</h3><p className="fine-print">Only your goal/question, time settings and these excerpts are sent. Full transcripts, other notes and activity history are excluded. Excerpts may omit relevant content. Source text is not a verified analysis of the video.</p><details><summary>Read {evidence.length} selected excerpts</summary>{evidence.map((e) => <div className="learning-source" key={e.id}><strong>{e.title}</strong><span className="small">{e.kind === 'youtube-metadata' ? 'Provider metadata' : 'Imported transcript'}</span><p className="evidence-text">{e.text}</p></div>)}</details><label className="toggle-row"><span>Share these reviewed excerpts with the AI provider for this request</span><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /></label><button className="primary-button" disabled={!connected || !current || !consent || !validOptions || plan?.source === 'Curated plan'} onClick={() => void generate()}>{mode === 'plan' ? 'Generate my video plan' : 'Ask about these excerpts'}</button></section>}
    </fieldset>
    {signInOpen && app.owner === 'guest' && <Modal title="Sign in to find videos" onClose={() => setSignInOpen(false)}><p>Sign in for live YouTube discovery and AI. Your account has its own workspace; reopen Learn with videos after signing in.</p><AccountForm app={app} /></Modal>}
    {busy && <p role="status">Preparing your learning… <button className="subtle-button" onClick={() => request.current?.abort()}>Cancel request</button></p>}
    {!current && <p role="alert" className="error">A source was changed or removed. Review the latest excerpts before continuing.</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {current && answer && <section className="draft"><h3>Answer from your selected sources</h3>{answer.status === 'insufficient_evidence' ? <p>These excerpts do not support an answer. Visual movement questions need actual video analysis.</p> : answer.claims.map((c, i) => <div key={i}><p>{c.text}</p>{citationView(c.citations)}</div>)}</section>}
    {current && draft?.status === 'insufficient_evidence' && <p role="status">These excerpts do not cover your goal well enough to create a plan. Try other sources.</p>}
    {current && plan && <section className="draft stack"><span className="pill">{plan.source}</span><h3>Review your curriculum</h3><p>{plan.options.days} days · up to {plan.options.minutes} minutes daily. Video portions are optional; practice and review are what you complete.</p>{plan.gaps.map((gap, i) => <p className="callout" key={i}>{gap}</p>)}<fieldset disabled={saved || saving || busy} className="stack"><label>Plan title<input value={plan.title} maxLength={160} onChange={(e) => setPlan({ ...plan, title: e.target.value })} /></label>{plan.lessons.map((lesson, i) => <div key={lesson.id} className="assignment-draft stack"><h4>Day {lesson.day}: {lesson.title}</h4><label htmlFor={`lesson-practice-${lesson.id}`}>Practice for day {lesson.day}</label><textarea id={`lesson-practice-${lesson.id}`} value={lesson.instructions} maxLength={1400} onChange={(e) => setPlan({ ...plan, lessons: plan.lessons.map((l, n) => n === i ? { ...l, instructions: e.target.value } : l) })} /><div className="two-column"><label>Video minutes for day {lesson.day}<input type="number" min={0} max={120} value={lesson.videoMinutes} onChange={(e) => setPlan({ ...plan, lessons: plan.lessons.map((l, n) => n === i ? { ...l, videoMinutes: Number(e.target.value) } : l) })} /></label><label>Practice minutes for day {lesson.day}<input type="number" min={1} max={120} value={lesson.practiceMinutes} onChange={(e) => setPlan({ ...plan, lessons: plan.lessons.map((l, n) => n === i ? { ...l, practiceMinutes: Number(e.target.value) } : l) })} /></label></div><p>Total: {lesson.videoMinutes + lesson.practiceMinutes + plan.options.warmup + plan.options.cooldown} / {plan.options.minutes} minutes including warm-up/cool-down.</p><p>Done when: {lesson.criteria}</p><details><summary>Source evidence for day {lesson.day}</summary>{citationView(draft?.lessons[i]?.citations ?? [])}</details></div>)}</fieldset><p className="fine-print">Save the reviewed tasks and video links under your account sync settings. Raw excerpts and quotation text are not saved in the curriculum. Saving awards no XP or coins.</p>{!savedCurriculumSchema.safeParse(plan).success && <p role="alert">Each day needs practice time and must fit your daily budget.</p>}<button className="primary-button" disabled={saved || saving || busy || !savedCurriculumSchema.safeParse(plan).success} onClick={() => { setSaving(true); void app.dispatch({ type: 'curriculum.save', curriculum: plan }, 'Your video curriculum is saved to Practice.').then((ok) => { if (ok) setSaved(true); }).finally(() => setSaving(false)); }}>{saved ? 'Saved to Practice' : saving ? 'Saving curriculum…' : 'Save reviewed curriculum'}</button></section>}
  </Modal>;
}

export function SavedCurricula({ app }: { app: GrowthController }) {
  return <div className="stack">{app.state!.curricula.filter((p) => !p.archived).map((plan) => {
    const done = plan.lessons.filter((l) => app.state!.exercises.some((e) => e.id === l.id && e.completed)).length;
    return <details className="panel" key={plan.id}><summary>{plan.title} · {done}/{plan.lessons.length} days practiced</summary><p>{plan.source} · {plan.options.minutes} minutes per day</p><ol>{plan.lessons.map((lesson) => <li key={lesson.id}><a href={`#practice-${lesson.id}`}>Day {lesson.day}: {lesson.title}</a>{app.state!.exercises.some((e) => e.id === lesson.id && e.completed) ? ' · Completed' : ''}</li>)}</ol><button className="subtle-button" onClick={() => void app.dispatch({ type: 'curriculum.archive', id: plan.id }, 'Curriculum archived. Practice and rewards are retained.')}>Archive curriculum</button></details>;
  })}</div>;
}
