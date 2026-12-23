import { cachedVideoSearch, lastVideoSearch, saveVideoSearch } from '../data/searchCache';
import { Search, Plus, X, ListVideo, Play, ArrowUpRight } from 'lucide-react';
import { SearchField } from '../components/SearchField';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { GrowthController } from '../app/useGrowth';
import { db } from '../data/database';
import type { Transcript } from '../domain/transcripts';
import { evidenceIsCurrent, evidenceSchema, learningOptions, prepareCurriculum, retrieveEvidence, savedCurriculumSchema, validateAnswer, validateCurriculum, type CurriculumDraft, type LearningAnswer, type LearningEvidence, type LearningOptions, type SavedCurriculum } from '../domain/videoLearning';
import { zumbaOptions, zumbaStarter } from '../domain/zumbaStarter';
import { api, cloudConfigured } from '../services/cloud';
import { runtime } from '../services/youtube';
import { LearningVideoResults } from './LearningVideoResults';
import './VideoLearning.css';

function sourceLink(e: LearningEvidence) {
  const url = new URL(e.url);
  if (e.start !== null && url.hostname === 'www.youtube.com') url.searchParams.set('t', `${Math.floor(e.start)}s`);
  return url.href;
}
export function VideoLearning({ app, sources, onOpenCourse, onCreateCourse }: { app: GrowthController; sources: Transcript[]; onOpenCourse: (id: string) => void; onCreateCourse: (topic: string) => void }) {
  const [restored] = useState(() => lastVideoSearch(app.owner));
  const [reused, setReused] = useState(Boolean(restored));
  const [options, setOptions] = useState<LearningOptions>({ ...zumbaOptions, goal: restored?.query ?? '', warmup: 0, cooldown: 0 });
  const [planning, setPlanning] = useState(false);
  const [nextPage, setNextPage] = useState<string | undefined>(restored?.nextPageToken);
  const [searchQuery, setSearchQuery] = useState(restored?.query ?? '');
  const [mode, setMode] = useState<'plan' | 'ask'>('plan');
  const [question, setQuestion] = useState('');
  const [results, setResults] = useState<LearningEvidence[]>(restored?.evidence ?? []);
  const [selected, setSelected] = useState<string[]>([]);
  const [evidence, setEvidence] = useState<LearningEvidence[]>([]);
  const [consent, setConsent] = useState(false);
  const [draft, setDraft] = useState<CurriculumDraft>();
  const [plan, setPlan] = useState<SavedCurriculum>();
  const [answer, setAnswer] = useState<LearningAnswer>();
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [searched, setSearched] = useState(Boolean(restored));
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const draftView = useRef<HTMLElement>(null);
  useEffect(() => { if (draftView.current) { draftView.current?.focus(); draftView.current?.scrollIntoView({ block: 'start' }); } }, [plan?.id]);
  useEffect(() => () => request.current?.abort(), []);
  const connected = cloudConfigured && app.owner !== 'guest' && app.online;
  const resources = app.state!.resources.filter((r) => !r.deleted);
  const current = evidenceIsCurrent(evidence, sources, app.state!.resources);
  const validOptions = learningOptions.safeParse(options).success;
  function reset() { request.current?.abort(); setConsent(false); setPlan(undefined); setDraft(undefined); setAnswer(undefined); setSaved(false); setError(''); }
  function updateOptions(changes: Partial<LearningOptions>) { reset(); setOptions({ ...options, ...changes }); }
  async function run(task: (signal: AbortSignal) => Promise<void>) {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    const timer = setTimeout(() => controller.abort(), 50000);
    setBusy(true); setError('');
    try { await task(controller.signal); }
    catch (e) { if (request.current === controller) setError(controller.signal.aborted ? 'Request stopped. You can try again.' : e instanceof Error ? e.message : 'This request could not finish.'); }
    finally { clearTimeout(timer); if (request.current === controller) setBusy(false); }
  }
  async function discover(more = false, suggestedQuery?: string) {
    if (busy || saving) return;
    if (app.owner === 'guest') { app.openAccount('signin'); return; }
    if (!cloudConfigured) { setError('Video search is not configured yet.'); return; }
    const query = more ? searchQuery : (suggestedQuery ?? options.goal).trim();
    if (query.length < 3) { setError('Enter at least three characters to search.'); return; }
    if (!more) { if (suggestedQuery) setOptions({ ...options, goal: query }); reset(); setEvidence([]); setResults([]); setSearched(false); setNextPage(undefined); setSearchQuery(query); setPlanning(false); }
    await run(async (signal) => {
      const page = more ? nextPage ?? '' : '';
      const cached = cachedVideoSearch(app.owner, query, page);
      const data = cached ?? z.object({ evidence: z.array(evidenceSchema).max(12), nextPageToken: z.string().max(512).optional() }).parse(await api('/learning/discover', { query, ...(page ? { pageToken: page } : {}) }, signal, undefined, app.owner));
      if (!signal.aborted) {
        const combined = more ? [...results, ...data.evidence.filter((item) => !results.some((old) => old.id === item.id))].slice(0, 48) : data.evidence;
        setResults(combined); setReused(Boolean(cached));
        saveVideoSearch(app.owner, query, page, data, { evidence: combined, nextPageToken: data.nextPageToken }, cached?.at);
        setNextPage(data.nextPageToken); setSearched(true);
      }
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
    reset(); setPlanning(true); const data = zumbaStarter(); setOptions({ ...zumbaOptions }); setMode('plan'); setResults([]); setEvidence(data.evidence); setDraft(data.draft); setPlan(data.plan);
    setSaved(app.state!.curricula.some((p) => p.id === data.plan.id));
  }
  const citationView = (citations: { evidenceId: string; quote: string }[]) => citations.map((c, i) => { const source = evidence.find((e) => e.id === c.evidenceId); return source && <blockquote key={`${c.evidenceId}:${i}`}><p>{c.quote}</p><a href={sourceLink(source)} target="_blank" rel="noopener noreferrer">{source.title}{source.start !== null ? ` · imported time ${runtime(source.start)}` : ''} ↗</a></blockquote>; });
  return <section className="learning-browser" aria-label="Video search">
    <form className="video-search-form" onSubmit={(event) => { event.preventDefault(); void discover(); }}>
      <SearchField label="What do you want to learn?" value={options.goal} onChange={(goal) => { reset(); setEvidence([]); setResults([]); setSearched(false); setPlanning(false); setNextPage(undefined); setOptions({ ...options, goal }); }} placeholder="Search any topic…" disabled={busy || saving} required>
        <button className="primary-button search-submit" aria-label="Search videos" title="Search videos" disabled={busy || saving || !app.online}><Search size={21} aria-hidden="true" /></button>
      </SearchField>
    </form>
    <div className="search-actions"><span className="fine-print">Watch here. Learn at your pace.</span><button className="secondary-button" aria-label="Create a course from this topic" onClick={() => onCreateCourse(options.goal)}><Plus size={18} aria-hidden="true" /> Create a course</button></div>
    {!connected && <p className="fine-print">{app.owner === 'guest' ? 'Sign in to search YouTube. Your saved practice is available without a search.' : !app.online ? 'You’re offline. Your saved practice and notes are still available.' : 'Video search needs the published API configuration.'}</p>}
    {!searched && !busy && <div className="video-search-empty"><h2>A little inspiration</h2><p>Pick a topic to find videos.</p><div className="topic-suggestions">{[{ title: 'Move with Zumba', query: '20 minute Zumba workout', detail: '20-minute workout' }, { title: 'Design with Figma', query: 'Figma mobile app design step by step', detail: 'Step-by-step tutorials' }, { title: 'Speak English', query: 'Conversational English practice', detail: 'Everyday conversation' }].map(({ title, query, detail }) => <button key={query} disabled={!app.online || saving} onClick={() => void discover(false, query)}><span><strong>{title}</strong><small>{detail}</small></span><ArrowUpRight size={20} aria-hidden="true" /></button>)}</div></div>}
    {busy && <p role="status">Working on your request… <button className="subtle-button" onClick={() => request.current?.abort()}>Cancel request</button></p>}
    {!current && <p role="alert" className="error">A source was changed or removed. Review the latest excerpts before continuing.</p>}
    {error && <p role="alert" className="error">{error}</p>}
    <fieldset disabled={busy || saving} className="stack video-learning">
      {searched && <div className="section-heading"><p>{results.length} videos for “{searchQuery}”{reused && <small className="small">Recent results · no new search</small>}</p><button className="secondary-button" aria-label={planning ? 'Just watch videos' : 'Plan from selected videos'} title={planning ? 'Just watch videos' : 'Plan from selected videos'} onClick={() => { reset(); setMode('plan'); setPlanning(!planning); setEvidence(planning ? [] : results.slice(0, 3)); }}>{planning ? <Play size={18} aria-hidden="true" /> : <ListVideo size={18} aria-hidden="true" />}<span>{planning ? 'Watch only' : 'Video plan'}</span></button></div>}
      {planning && !plan && <section className="curriculum-options stack" aria-label="Curriculum settings"><h2>Plan from video excerpts</h2><p>Start with the selected search results, or change them below. Set your pace, then generate your course.</p>
      <div className="stack"><div className="two-column"><label>Daily minutes<input type="number" min={10} max={120} value={options.minutes} onChange={(e) => updateOptions({ minutes: Number(e.target.value) })} /></label><label>Number of days<input type="number" min={1} max={30} step={1} value={options.days} onChange={(e) => updateOptions({ days: Number(e.target.value) })} /></label></div>
      <details><summary>More course settings</summary><div className="two-column"><label>Starting level<select value={options.level} onChange={(e) => updateOptions({ level: e.target.value as LearningOptions['level'] })}><option value="beginner">Beginner</option><option value="basic">Some basics</option><option value="intermediate">Intermediate</option></select></label><label>Plan language<input value={options.language} onChange={(e) => updateOptions({ language: e.target.value })} maxLength={35} /></label></div>
      <label className="toggle-row"><span>Reserve time for movement warm-up and cool-down</span><input type="checkbox" checked={options.warmup > 0} onChange={(e) => updateOptions({ warmup: e.target.checked ? 5 : 0, cooldown: e.target.checked ? 5 : 0 })} /></label>
      <p className="callout">{options.warmup > 0 ? `${options.warmup} min warm-up + ${options.minutes - options.warmup - options.cooldown} min learning and practice + ${options.cooldown} min cool-down.` : `${options.minutes} minutes for optional video and independent practice.`}</p>
      </details>
      {!validOptions && <p role="alert">Video-excerpt plans support 1–30 whole days and 10–120 daily minutes. For up to 90 days with text, video or both, choose Create a course from this topic above.</p>}
      </div>      {evidence.length > 0 && !plan && <section className="stack"><h3>Selected sources</h3><ul className="selected-course-sources">{evidence.map((source) => <li key={source.id}>{source.title}<button className="subtle-button" aria-label={`Remove selected ${source.title}`} onClick={() => { reset(); setEvidence(evidence.filter((item) => item.id !== source.id)); }} title="Remove source"><X size={18} aria-hidden="true" /></button></li>)}</ul><p className="fine-print">AI receives your topic, time settings and selected source details. Other notes stay private. These sources contain descriptions or imported text, not video analysis.</p><details><summary>Read {evidence.length} selected excerpts</summary>{evidence.map((e) => <div className="learning-source" key={e.id}><strong>{e.title}</strong><span className="small">{e.kind === 'youtube-metadata' ? 'Provider metadata' : 'Imported transcript'}</span><p className="evidence-text">{e.text}</p></div>)}</details><label className="toggle-row"><span>Use selected sources with AI</span><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /></label><button className="primary-button" disabled={!connected || !current || !consent || (mode === 'plan' && !validOptions)} onClick={() => void generate()}>{mode === 'plan' ? 'Generate video plan' : 'Ask about these excerpts'}</button></section>}
      {!evidence.length && <p role="status">Select at least one video below to create your course.</p>}
      </section>}
      {searched && !results.length && <p role="status">No playable videos found. Try another search.</p>}
      {results.length > 0 && !plan && <LearningVideoResults results={results} evidence={evidence} online={app.online} selecting={planning} onChoose={(source, checked) => { reset(); if (!checked || evidence.length < 5) setEvidence(checked ? [...evidence, source] : evidence.filter((item) => item.id !== source.id)); }} />}
      {!plan && nextPage && results.length < 48 && <button className="secondary-button" onClick={() => void discover(true)}>Show more videos</button>}
      {planning && <>
      <details><summary>Use my saved transcripts</summary><div className="stack"><label>What would you like to do?<select value={mode} onChange={(e) => { reset(); setEvidence([]); setMode(e.target.value as 'plan' | 'ask'); }}><option value="plan">Build a curriculum</option><option value="ask">Ask a cited question</option></select></label>{mode === 'ask' && <label>Your question<textarea value={question} maxLength={1000} onChange={(e) => { reset(); setEvidence([]); setQuestion(e.target.value); }} /></label>}{sources.filter((s) => resources.some((r) => r.id === s.resourceId)).map((s) => <label className="toggle-row" key={s.resourceId}><span>{resources.find((r) => r.id === s.resourceId)?.title}</span><input type="checkbox" checked={selected.includes(s.resourceId)} disabled={!selected.includes(s.resourceId) && selected.length >= 5} onChange={(e) => { reset(); setEvidence([]); setSelected(e.target.checked ? [...selected, s.resourceId] : selected.filter((id) => id !== s.resourceId)); }} /></label>)}{!sources.length && <p>Add a transcript to a saved video in Library first. YouTube and TikTok links alone do not supply transcripts.</p>}<button className="secondary-button" disabled={!selected.length || (mode === 'ask' && question.trim().length < 3)} onClick={reviewLocal}>Review transcript excerpts</button></div></details>

      </>}
      {!searched && <details><summary>More learning options</summary><div className="button-row"><button className="secondary-button" onClick={starter}>Try curated Zumba starter</button><button className="subtle-button" onClick={() => setPlanning(true)}>Use saved transcripts</button></div></details>}
    </fieldset>
    {current && answer && <section className="draft"><h3>Answer from your selected sources</h3>{answer.status === 'insufficient_evidence' ? <p>These excerpts do not support an answer. Visual movement questions need actual video analysis.</p> : answer.claims.map((c, i) => <div key={i}><p>{c.text}</p>{citationView(c.citations)}</div>)}</section>}
    {current && draft?.status === 'insufficient_evidence' && <p role="status">These excerpts do not cover your goal well enough to create a plan. Try other sources.</p>}
    {current && plan && <section ref={draftView} tabIndex={-1} aria-label="Course draft" className="draft stack"><span className="pill">{plan.source}</span><h3>Review your course</h3><p>{plan.options.days} days · up to {plan.options.minutes} minutes daily. Video portions are optional; practice and review are what you complete.</p>{plan.gaps.map((gap, i) => <p className="callout" key={i}>{gap}</p>)}<fieldset disabled={saved || saving || busy} className="stack"><label>Plan title<input value={plan.title} maxLength={160} onChange={(e) => setPlan({ ...plan, title: e.target.value })} /></label>{plan.lessons.map((lesson, i) => <details key={lesson.id} className="assignment-draft" open={i === 0}><summary>Lesson {lesson.day}: {lesson.title} · {lesson.videoMinutes ? 'Video + reading' : 'Reading'}</summary><div className="stack"><label htmlFor={`lesson-practice-${lesson.id}`}>Practice for day {lesson.day}</label><textarea id={`lesson-practice-${lesson.id}`} value={lesson.instructions} maxLength={1400} onChange={(e) => setPlan({ ...plan, lessons: plan.lessons.map((l, n) => n === i ? { ...l, instructions: e.target.value } : l) })} /><div className="two-column"><label>Video minutes for day {lesson.day}<input type="number" min={0} max={120} value={lesson.videoMinutes} onChange={(e) => setPlan({ ...plan, lessons: plan.lessons.map((l, n) => n === i ? { ...l, videoMinutes: Number(e.target.value) } : l) })} /></label><label>Practice minutes for day {lesson.day}<input type="number" min={1} max={120} value={lesson.practiceMinutes} onChange={(e) => setPlan({ ...plan, lessons: plan.lessons.map((l, n) => n === i ? { ...l, practiceMinutes: Number(e.target.value) } : l) })} /></label></div><p>Total: {lesson.videoMinutes + lesson.practiceMinutes + plan.options.warmup + plan.options.cooldown} / {plan.options.minutes} minutes including warm-up/cool-down.</p><p>Done when: {lesson.criteria}</p><details><summary>Source evidence for day {lesson.day}</summary>{citationView(draft?.lessons[i]?.citations ?? [])}</details></div></details>)}</fieldset><p className="fine-print">Save the reviewed tasks and video links under your account sync settings. Raw excerpts and quotation text are not saved in the curriculum. Saving awards no XP or coins.</p>{!savedCurriculumSchema.safeParse(plan).success && <p role="alert">Each day needs practice time and must fit your daily budget.</p>}<button className="primary-button" disabled={saved || saving || busy || !savedCurriculumSchema.safeParse(plan).success} onClick={() => { setSaving(true); void app.dispatch({ type: 'curriculum.save', curriculum: plan }, 'Your course is saved.').then((ok) => { if (ok) setSaved(true); }).finally(() => setSaving(false)); }}>{saved ? 'Course saved' : saving ? 'Saving curriculum…' : 'Save course'}</button>{saved && <button className="primary-button" onClick={() => onOpenCourse(plan.id)}>Open course</button>}</section>}
  </section>;
}
