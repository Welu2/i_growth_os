import { SearchField } from '../components/SearchField';
import { DriveVideoUpload } from './DriveVideoUpload';
import { YouTubeSearch } from './YouTubeSearch';
import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { db } from '../data/database';
import type { Transcript } from '../domain/transcripts';
import { TranscriptContent } from './TranscriptContent';
import { UnlinkedTranscripts } from './UnlinkedTranscripts';
import './VideoLibrary.css';
import { ArrowUpRight, Plus, Sparkles, Trash2, BookOpen, GraduationCap, Search, Upload, SlidersHorizontal, Info, Play, Save } from 'lucide-react';
import type { GrowthController } from '../app/useGrowth';
import { parseVideo, type GrowthState } from '../domain/model';
import { Modal } from '../components/Modal';
import { PracticeTask } from './PracticeTask';
import { VideoPlayer } from '../components/VideoPlayer';
import { VideoLearning } from './VideoLearning';
import { CourseBuilder } from './CourseBuilder';
import { Courses } from './Courses';
import { GuidedChess } from './GuidedChess';
function Resource({ resource, app, openAssistant, hidden, source, sourcesReady }: { source?: Transcript; sourcesReady: boolean; hidden?: boolean; resource: GrowthState['resources'][number]; app: GrowthController; openAssistant: (id?: string) => void }) {
  const [notes, setNotes] = useState(resource.notes);
  const [revision, setRevision] = useState(resource.revision);
  const [savingNotes, setSavingNotes] = useState(false);
  const [open, setOpen] = useState(false);
  const [collection, setCollection] = useState(resource.collection);
  const [collectionRevision, setCollectionRevision] = useState(resource.revision);
  const [savingCollection, setSavingCollection] = useState(false);
  const video = parseVideo(resource.url);
  return <article className="resource-card" hidden={hidden}><div className="section-heading"><span className="pill">{video.provider}</span><button className="icon-button" aria-label={`Remove ${resource.title}`} onClick={() => { if (window.confirm('Remove this saved resource, its notes, and its local transcript?')) void app.dispatch({ type: 'resource.delete', id: resource.id }); }}><Trash2 size={16} /></button></div><h3>{resource.title}</h3>
    <div className="button-row"><button className="icon-button toolbar-add" aria-label="Open video" title="Play video" disabled={!app.online} onClick={() => setOpen(true)}><Play size={20} aria-hidden="true" /></button><a className="icon-button" aria-label={`View on ${video.provider}`} title={`View on ${video.provider}`} href={video.url} target="_blank" rel="noopener noreferrer"><ArrowUpRight size={20} aria-hidden="true" /></a>
    <button className="icon-button" aria-label="Create practice from this resource" title="Create practice" onClick={() => openAssistant(resource.id)}><Sparkles size={20} aria-hidden="true" /></button></div>
    <label>My notes<textarea value={notes} disabled={savingNotes} onChange={(e) => { if (notes === resource.notes) setRevision(resource.revision); setNotes(e.target.value); }} maxLength={5000} placeholder="What would you like to remember?" /></label>
    {revision !== resource.revision && notes !== resource.notes && <div className="callout">These notes changed elsewhere. Copy your draft before loading the latest version.<button className="subtle-button" onClick={() => { setNotes(resource.notes); setRevision(resource.revision); }}>Load latest notes</button></div>}
    <button className="icon-button resource-save" aria-label={savingNotes ? 'Saving notes…' : 'Save notes'} title="Save notes" disabled={savingNotes || notes === resource.notes} onClick={() => { setSavingNotes(true); void app.dispatch({ type: 'resource.notes', id: resource.id, notes, revision }, 'Notes saved.').then((ok) => { if (ok) setRevision(revision + 1); }).finally(() => setSavingNotes(false)); }}><Save size={19} aria-hidden="true" /></button>
    <form className="collection-editor" onSubmit={(e) => { e.preventDefault(); setSavingCollection(true); void app.dispatch({ type: 'resource.collection', id: resource.id, collection, revision: collectionRevision }, 'Collection saved.').then((ok) => { if (ok) setCollectionRevision(collectionRevision + 1); }).finally(() => setSavingCollection(false)); }}>
      <label>Collection<input value={collection} maxLength={80} list="library-collections" placeholder="e.g. Drawing" onChange={(e) => { if (collection === resource.collection) setCollectionRevision(resource.revision); setCollection(e.target.value); }} /></label>
      {collectionRevision !== resource.revision && collection !== resource.collection && <p className="fine-print">This resource changed. Copy your draft before loading its current collection.<button type="button" className="subtle-button" onClick={() => { setCollection(resource.collection); setCollectionRevision(resource.revision); }}>Load latest collection</button></p>}
      <button className="icon-button resource-save" aria-label="Save collection" title="Save collection" disabled={savingCollection || collection.trim() === resource.collection}><Save size={19} aria-hidden="true" /></button>
    </form>
    <TranscriptContent app={app} resourceId={resource.id} url={resource.url} source={source} ready={sourcesReady} />
    {open && <Modal title={resource.title} onClose={() => setOpen(false)}><p className="fine-print">This loads {video.provider}’s player and may send information to that provider. Video availability and playback are controlled by {video.provider}.</p>{app.online ? <VideoPlayer resource={resource} app={app} /> : <p className="callout">You’re offline. Your notes are still available.</p>}<p>If this video is private, removed, or unavailable here, <a href={video.url} target="_blank" rel="noopener noreferrer">open it on {video.provider}</a>.</p></Modal>}
  </article>;
}
export function Learn({ app, openAssistant }: { app: GrowthController; openAssistant: (id?: string) => void }) {
  const [sources, setSources] = useState<Transcript[]>([]);
  const [sourcesReady, setSourcesReady] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const [collectionFilter, setCollectionFilter] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  useEffect(() => {
    const subscription = liveQuery(() => db.sources.where('owner').equals(app.owner).toArray()).subscribe({
      next: (rows) => { setSources(rows); setSourcesReady(true); setSourceError(''); },
      error: () => { setSourcesReady(false); setSourceError('Local transcripts could not be opened. Keep a backup before changing browser storage.'); },
    });
    return () => subscription.unsubscribe();
  }, [app.owner]);
  const [view, setView] = useState<'videos' | 'practice' | 'library'>('videos');
  const [creating, setCreating] = useState<string | null>(null);
  const [activeCourse, setActiveCourse] = useState<string>();
  const [personalOpen, setPersonalOpen] = useState(!app.state!.curricula.length);
  const [chess, setChess] = useState(false);
  const [drive, setDrive] = useState(false);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState(''); const [url, setUrl] = useState(''); const [exercise, setExercise] = useState('');
  const [saving, setSaving] = useState(false);
  const state = app.state!;
  const courseTaskIds = new Set([...state.curricula.flatMap((course) => course.lessons.map((lesson) => lesson.id)), ...state.researchCourses.flatMap((course) => course.modules.flatMap((m) => m.lessons.map((l) => l.id)))]);
  const personalTasks = state.exercises.filter((task) => !courseTaskIds.has(task.id));
  const resources = state.resources.filter((r) => !r.deleted);
  const collections = [...new Set(resources.map((r) => r.collection).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const matches = resources.filter((r) => (!collectionFilter || r.collection === collectionFilter) && `${r.title} ${r.notes} ${r.collection}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  let duplicate: GrowthState['resources'][number] | undefined;
  try { const video = parseVideo(url); duplicate = resources.find((r) => parseVideo(r.url).embed === video.embed); } catch { /* The save command reports invalid links. */ }
  return <div className="learn-page"><div className="page-intro learn-intro"><div><h1>Learn</h1></div></div>
    <div className="view-switch" aria-label="Learning views"><button aria-pressed={view === 'videos'} onClick={() => { setCreating(null); setView('videos'); }}><Search size={18} /> Videos</button><button aria-pressed={view === 'practice'} onClick={() => { setCreating(null); setView('practice'); }}><GraduationCap size={18} /> Courses <span>{state.curricula.filter((course) => !course.archived).length + state.researchCourses.filter((course) => !course.archived).length}</span></button><button aria-pressed={view === 'library'} onClick={() => { setCreating(null); setView('library'); }}><BookOpen size={18} /> Library <span>{resources.length}</span></button></div>
    {creating !== null && <CourseBuilder key={app.owner} app={app} topic={creating} onBack={() => setCreating(null)} onOpen={(id) => { setCreating(null); setActiveCourse(id); setView('practice'); }} />}
    {creating === null && view === 'videos' && <VideoLearning key={app.owner} app={app} sources={sources} onCreateCourse={(topic) => setCreating(topic)} onOpenCourse={(id) => { setActiveCourse(id); setView('practice'); }} />}
    {creating === null && view === 'practice' && <Courses app={app} activeId={activeCourse} onOpen={setActiveCourse} onCreate={() => setCreating('')} />}
      <div hidden={creating !== null || view !== 'practice' || Boolean(activeCourse)}><details className="personal-practice" open={personalOpen} onToggle={(event) => setPersonalOpen(event.currentTarget.open)}><summary>Individual practice & tools</summary><div className="button-row"><button className="secondary-button" onClick={() => openAssistant()}><Sparkles size={17} /> Build a learning plan</button><button className="secondary-button" onClick={() => setChess(true)}>Learn chess</button></div><div className="list">{personalTasks.map((task) => <PracticeTask key={task.id} task={task} app={app} active={creating === null && view === 'practice' && !activeCourse && personalOpen} />)}</div><form className="inline-form" onSubmit={(event) => { event.preventDefault(); void app.dispatch({ type: 'exercise.add', id: crypto.randomUUID(), title: exercise }).then((ok) => { if (ok) setExercise(''); }); }}><input value={exercise} onChange={(event) => setExercise(event.target.value)} aria-label="New practice task" placeholder="One small thing to practice…" maxLength={160} required /><button className="icon-button" aria-label="Add practice task"><Plus size={20} /></button></form></details></div>
    <section className="library-workspace" hidden={creating !== null || view !== 'library'}>
      <div className="library-toolbar"><SearchField label="Search your library" value={query} onChange={setQuery} placeholder="Search library…" /><div className="library-actions">
        <button className="icon-button toolbar-add" aria-label="Save a resource" title="Save video" onClick={() => setAdding(true)}><Plus size={21} aria-hidden="true" /></button>
        <button className="icon-button" aria-label="Save a video file to Google Drive" title="Upload to Drive" onClick={() => setDrive(true)}><Upload size={21} aria-hidden="true" /></button>
        {resources.length > 0 && <button className={`icon-button ${collectionFilter ? 'filter-active' : ''}`} aria-label="Filter library" title="Collections" aria-expanded={filtersOpen} aria-controls="library-filters" onClick={() => setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={20} aria-hidden="true" /></button>}
        <button className="icon-button" aria-label="Library storage information" title="Storage info" aria-expanded={infoOpen} aria-controls="library-info" onClick={() => setInfoOpen(!infoOpen)}><Info size={20} aria-hidden="true" /></button>
      </div></div>
      <p id="library-info" hidden={!infoOpen} className="fine-print library-info">Links follow your sync settings. Transcripts stay on this device.</p>
      <div id="library-filters" className="library-filters" hidden={!filtersOpen || !resources.length}><label>Collections<select aria-label="Filter by collection" value={collectionFilter} onChange={(e) => setCollectionFilter(e.target.value)}><option value="">All collections</option>{collectionFilter && !collections.includes(collectionFilter) && <option value={collectionFilter}>{collectionFilter} (empty)</option>}{collections.map((name) => <option key={name}>{name}</option>)}</select></label></div>
      <datalist id="library-collections">{collections.map((name) => <option value={name} key={name} />)}</datalist>
      {sourceError && <p role="alert" className="error">{sourceError}</p>}
      <UnlinkedTranscripts app={app} sources={sources.filter((s) => !state.resources.some((r) => r.id === s.resourceId))} />
      <div className="resource-grid" hidden={!matches.length}>{resources.map((r) => <Resource key={r.id} resource={r} app={app} openAssistant={openAssistant} source={sources.find((s) => s.resourceId === r.id)} sourcesReady={sourcesReady} hidden={!matches.some((m) => m.id === r.id)} />)}</div>{!matches.length && <div className="empty-state library-empty"><BookOpen size={42} strokeWidth={1.3} /><h2>{query || collectionFilter ? 'No matches' : 'No saved videos'}</h2><p>{query || collectionFilter ? 'Try another search.' : 'Use + to save a video.'}</p>{(query || collectionFilter) && <button className="subtle-button" onClick={() => { setQuery(''); setCollectionFilter(''); }}>Clear filters</button>}</div>}
      <details className="discovery-section"><summary>Find videos</summary><YouTubeSearch app={app} /></details>
    </section>
    {drive && <DriveVideoUpload key={app.owner} online={app.online} onClose={() => setDrive(false)} />}
    {chess && <GuidedChess key={app.owner} app={app} onClose={() => setChess(false)} />}
    {adding && <Modal title="Save video" onClose={() => setAdding(false)}><p>YouTube or TikTok link</p><form className="stack" onSubmit={(e) => { e.preventDefault(); if (saving || duplicate) return; setSaving(true); void app.dispatch({ type: 'resource.add', id: crypto.randomUUID(), title, url }).then((ok) => { if (ok) { setTitle(''); setUrl(''); setAdding(false); } }).finally(() => setSaving(false)); }}><label>Give it a name<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="An idea worth trying" maxLength={160} required autoFocus /></label><label>Video link<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" maxLength={500} required /></label>{duplicate && <p className="callout">Already saved as “{duplicate.title}”.<button type="button" className="subtle-button" onClick={() => { setQuery(duplicate!.title); setCollectionFilter(''); setAdding(false); setUrl(''); setTitle(''); }}>Show saved video</button></p>}<button className="primary-button" aria-label={saving ? 'Saving…' : 'Save resource'} disabled={saving || Boolean(duplicate)}><Save size={18} aria-hidden="true" />{saving ? 'Saving…' : 'Save'}</button></form></Modal>}
  </div>;
}
