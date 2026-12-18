import { DriveVideoUpload } from './DriveVideoUpload';
import { YouTubeSearch } from './YouTubeSearch';
import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { db } from '../data/database';
import type { Transcript } from '../domain/transcripts';
import { TranscriptContent } from './TranscriptContent';
import { UnlinkedTranscripts } from './UnlinkedTranscripts';
import './VideoLibrary.css';
import { ArrowUpRight, Plus, Sparkles, Trash2, BookOpen, PencilLine, Search } from 'lucide-react';
import type { GrowthController } from '../app/useGrowth';
import { parseVideo, type GrowthState } from '../domain/model';
import { Modal } from '../components/Modal';
import { PracticeTask } from './PracticeTask';
import { VideoPlayer } from '../components/VideoPlayer';
import { VideoLearning, SavedCurricula } from './VideoLearning';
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
    <div className="button-row"><button className="secondary-button" disabled={!app.online} onClick={() => setOpen(true)}>Open video</button><a className="text-link" href={video.url} target="_blank" rel="noopener noreferrer">View on {video.provider} <ArrowUpRight size={14} /></a></div>
    <button className="subtle-button" onClick={() => openAssistant(resource.id)}><Sparkles size={17} /> Create practice from this resource</button>
    <label>My notes<textarea value={notes} disabled={savingNotes} onChange={(e) => { if (notes === resource.notes) setRevision(resource.revision); setNotes(e.target.value); }} maxLength={5000} placeholder="What would you like to remember?" /></label>
    {revision !== resource.revision && notes !== resource.notes && <div className="callout">These notes changed elsewhere. Copy your draft before loading the latest version.<button className="subtle-button" onClick={() => { setNotes(resource.notes); setRevision(resource.revision); }}>Load latest notes</button></div>}
    <button className="subtle-button" disabled={savingNotes || notes === resource.notes} onClick={() => { setSavingNotes(true); void app.dispatch({ type: 'resource.notes', id: resource.id, notes, revision }, 'Notes saved.').then((ok) => { if (ok) setRevision(revision + 1); }).finally(() => setSavingNotes(false)); }}>{savingNotes ? 'Saving notes…' : 'Save notes'}</button>
    <form className="collection-editor" onSubmit={(e) => { e.preventDefault(); setSavingCollection(true); void app.dispatch({ type: 'resource.collection', id: resource.id, collection, revision: collectionRevision }, 'Collection saved.').then((ok) => { if (ok) setCollectionRevision(collectionRevision + 1); }).finally(() => setSavingCollection(false)); }}>
      <label>Collection<input value={collection} maxLength={80} list="library-collections" placeholder="e.g. Drawing" onChange={(e) => { if (collection === resource.collection) setCollectionRevision(resource.revision); setCollection(e.target.value); }} /></label>
      {collectionRevision !== resource.revision && collection !== resource.collection && <p className="fine-print">This resource changed. Copy your draft before loading its current collection.<button type="button" className="subtle-button" onClick={() => { setCollection(resource.collection); setCollectionRevision(resource.revision); }}>Load latest collection</button></p>}
      <button className="subtle-button" disabled={savingCollection || collection.trim() === resource.collection}>Save collection</button>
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
  useEffect(() => {
    const subscription = liveQuery(() => db.sources.where('owner').equals(app.owner).toArray()).subscribe({
      next: (rows) => { setSources(rows); setSourcesReady(true); setSourceError(''); },
      error: () => { setSourcesReady(false); setSourceError('Local transcripts could not be opened. Keep a backup before changing browser storage.'); },
    });
    return () => subscription.unsubscribe();
  }, [app.owner]);
  const [view, setView] = useState<'practice' | 'library'>('practice');
  const [chess, setChess] = useState(false);
  const [videoLearning, setVideoLearning] = useState(false);
  const [drive, setDrive] = useState(false);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState(''); const [url, setUrl] = useState(''); const [exercise, setExercise] = useState('');
  const [saving, setSaving] = useState(false);
  const state = app.state!;
  const resources = state.resources.filter((r) => !r.deleted);
  const collections = [...new Set(resources.map((r) => r.collection).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const matches = resources.filter((r) => (!collectionFilter || r.collection === collectionFilter) && `${r.title} ${r.notes} ${r.collection}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  let duplicate: GrowthState['resources'][number] | undefined;
  try { const video = parseVideo(url); duplicate = resources.find((r) => parseVideo(r.url).embed === video.embed); } catch { /* The save command reports invalid links. */ }
  return <div className="learn-page"><div className="page-intro"><div><span className="eyebrow">Follow that spark</span><h1>A little learning.<br /><span className="muted-heading">Something that stays.</span></h1></div><button className="secondary-button" onClick={() => openAssistant()}><Sparkles size={17} /> Build a learning plan</button></div>
    <section className="chess-entry"><div><span className="eyebrow">Your goal, your pace</span><h2>Let your videos become a learning plan.</h2><p>Find real videos, ask questions from your transcripts, and prepare daily practice.</p></div><button className="primary-button" onClick={() => setVideoLearning(true)}>Learn with videos <Sparkles size={18} /></button></section>
    <section className="chess-entry" aria-label="Guided chess learning"><span className="chess-entry-piece" aria-hidden="true">♘</span><div><span className="eyebrow">One skill. One small session.</span><h2>Learn chess, one move at a time.</h2><p>Choose your pace, find a short lesson, and try a move yourself.</p></div><button className="primary-button" onClick={() => { setView('practice'); setChess(true); }}>Learn chess <ArrowUpRight size={18} /></button></section>
    <div className="view-switch" aria-label="Learning views"><button aria-pressed={view === 'practice'} onClick={() => setView('practice')}><PencilLine size={18} /> Practice <span>{state.exercises.filter((e) => !e.completed).length}</span></button><button aria-pressed={view === 'library'} onClick={() => setView('library')}><BookOpen size={18} /> Library <span>{resources.length}</span></button></div>
    <div className="learning-workspace" hidden={view !== 'practice'}><section className="practice-workspace"><div className="section-heading"><div><h2>Learn by doing.</h2><p>A sketch. A reflection. An idea put to work.</p></div><span className="pill">30 XP + 10 coins</span></div>
      {!state.exercises.length && <div className="empty-state practice-empty"><span className="empty-orbit"><PencilLine size={38} strokeWidth={1.3} /></span><h3>What would you like to try?</h3><p>Give yourself one small exercise. Progress starts with practice.</p></div>}
      <SavedCurricula app={app} /><div className="list">{state.exercises.map((e) => <PracticeTask key={e.id} task={e} app={app} />)}</div><form className="inline-form" onSubmit={(e) => { e.preventDefault(); void app.dispatch({ type: 'exercise.add', id: crypto.randomUUID(), title: exercise }).then((ok) => { if (ok) setExercise(''); }); }}><input value={exercise} onChange={(e) => setExercise(e.target.value)} aria-label="New practice task" placeholder="One small thing to practice…" maxLength={160} required /><button className="icon-button" aria-label="Add practice task"><Plus size={20} /></button></form><p className="fine-print practice-note">Rewards recognize your practice. Watching videos doesn’t earn XP or coins.</p></section>
      <aside className="learning-note"><span className="eyebrow">Something just for you</span><h2>Found something<br />you’d love to try?</h2><p>Save something useful in your library, then turn one idea into a practice step.</p><button className="text-button" onClick={() => setView('library')}>Explore your library <ArrowUpRight size={17} /></button><div className="note-illustration" aria-hidden="true"><BookOpen size={86} strokeWidth={.8} /><Sparkles size={26} /></div></aside></div><section className="library-workspace" hidden={view !== 'library'}>
      <div className="library-toolbar"><label className="search-field"><Search size={18} /><input aria-label="Search your library" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find something you saved…" /></label><button className="primary-button" onClick={() => setAdding(true)}><Plus size={18} /> Save a resource</button></div>
      <div className="button-row"><button className="secondary-button" onClick={() => setDrive(true)}>Save a video file to Google Drive</button></div>
      <div className="library-filters"><label>Filter by collection<select value={collectionFilter} onChange={(e) => setCollectionFilter(e.target.value)}><option value="">All collections</option>{collectionFilter && !collections.includes(collectionFilter) && <option value={collectionFilter}>{collectionFilter} (empty)</option>}{collections.map((name) => <option key={name}>{name}</option>)}</select></label><p className="fine-print">Links and collections follow your sync settings. Imported transcripts stay on this device.</p></div>
      <datalist id="library-collections">{collections.map((name) => <option value={name} key={name} />)}</datalist>
      {sourceError && <p role="alert" className="error">{sourceError}</p>}
      <UnlinkedTranscripts app={app} sources={sources.filter((s) => !state.resources.some((r) => r.id === s.resourceId))} />
      <div className="resource-grid" hidden={!matches.length}>{resources.map((r) => <Resource key={r.id} resource={r} app={app} openAssistant={openAssistant} source={sources.find((s) => s.resourceId === r.id)} sourcesReady={sourcesReady} hidden={!matches.some((m) => m.id === r.id)} />)}</div>{!matches.length && <div className="empty-state library-empty"><BookOpen size={42} strokeWidth={1.3} /><h2>{query || collectionFilter ? 'Nothing matches just yet.' : 'A shelf for your curiosity.'}</h2><p>{query || collectionFilter ? 'Try another title or clear your filters.' : 'Keep useful videos and your own notes in one quiet place.'}</p>{(query || collectionFilter) && <button className="subtle-button" onClick={() => { setQuery(''); setCollectionFilter(''); }}>Clear filters</button>}</div>}
      <details className="discovery-section"><summary>Discover something on YouTube</summary><YouTubeSearch app={app} /></details>
    </section>
    {drive && <DriveVideoUpload key={app.owner} online={app.online} onClose={() => setDrive(false)} />}
    {videoLearning && <VideoLearning key={app.owner} app={app} sources={sources} onClose={() => setVideoLearning(false)} />}
    {chess && <GuidedChess key={app.owner} app={app} onClose={() => setChess(false)} />}
    {adding && <Modal title="Keep something worth learning" onClose={() => setAdding(false)}><p>Save a YouTube or TikTok video. Your notes stay available offline.</p><form className="stack" onSubmit={(e) => { e.preventDefault(); if (saving || duplicate) return; setSaving(true); void app.dispatch({ type: 'resource.add', id: crypto.randomUUID(), title, url }).then((ok) => { if (ok) { setTitle(''); setUrl(''); setAdding(false); } }).finally(() => setSaving(false)); }}><label>Give it a name<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="An idea worth trying" maxLength={160} required autoFocus /></label><label>Video link<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" maxLength={500} required /></label>{duplicate && <p className="callout">Already saved as “{duplicate.title}”.<button type="button" className="subtle-button" onClick={() => { setQuery(duplicate!.title); setCollectionFilter(''); setAdding(false); setUrl(''); setTitle(''); }}>Show saved video</button></p>}<button className="primary-button" disabled={saving || Boolean(duplicate)}>{saving ? 'Saving…' : 'Save resource'}</button></form></Modal>}
  </div>;
}
