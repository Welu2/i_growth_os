import { useState } from 'react';
import { ArrowUpRight, Play, Save, Sparkles, Trash2 } from 'lucide-react';
import type { ReadyGrowthController } from '../../app/useGrowth';
import { Modal } from '../../components/Modal';
import { VideoPlayer } from '../../components/VideoPlayer';
import { parseVideo } from '../../domain/model';
import type { Transcript } from '../../domain/transcripts';
import { TranscriptContent } from '../TranscriptContent';
import type { Resource } from './selectors';

interface ResourceCardProps {
  resource: Resource;
  app: ReadyGrowthController;
  openAssistant: (id?: string) => void;
  hidden: boolean;
  active: boolean;
  source?: Transcript;
  sourcesReady: boolean;
}

export function ResourceCard({ resource, app, openAssistant, hidden, active, source, sourcesReady }: ResourceCardProps) {
  const [notes, setNotes] = useState(resource.notes);
  const [revision, setRevision] = useState(resource.revision);
  const [savingNotes, setSavingNotes] = useState(false);
  const [open, setOpen] = useState(false);
  const [collection, setCollection] = useState(resource.collection);
  const [collectionRevision, setCollectionRevision] = useState(resource.revision);
  const [savingCollection, setSavingCollection] = useState(false);
  const video = parseVideo(resource.url);

  async function saveNotes() {
    if (savingNotes) return;
    setSavingNotes(true);
    try {
      if (await app.dispatch({ type: 'resource.notes', id: resource.id, notes, revision }, 'Notes saved.')) setRevision(revision + 1);
    } finally { setSavingNotes(false); }
  }
  async function saveCollection() {
    if (savingCollection) return;
    setSavingCollection(true);
    try {
      if (await app.dispatch({ type: 'resource.collection', id: resource.id, collection, revision: collectionRevision }, 'Collection saved.')) {
        setCollectionRevision(collectionRevision + 1);
      }
    } finally { setSavingCollection(false); }
  }

  return <article className="resource-card" hidden={hidden}>
    <div className="section-heading">
      <span className="pill">{video.provider}</span>
      <button className="icon-button" aria-label={`Remove ${resource.title}`} onClick={() => {
        if (window.confirm('Remove this saved resource, its notes, and its local transcript?')) void app.dispatch({ type: 'resource.delete', id: resource.id });
      }}><Trash2 size={16} /></button>
    </div>
    <h3>{resource.title}</h3>
    <div className="button-row">
      <button className="icon-button toolbar-add" aria-label="Open video" title="Play video" disabled={!app.online} onClick={() => setOpen(true)}><Play size={20} aria-hidden="true" /></button>
      <a className="icon-button" aria-label={`View on ${video.provider}`} title={`View on ${video.provider}`} href={video.url} target="_blank" rel="noopener noreferrer"><ArrowUpRight size={20} aria-hidden="true" /></a>
      <button className="icon-button" aria-label="Create practice from this resource" title="Create practice" onClick={() => openAssistant(resource.id)}><Sparkles size={20} aria-hidden="true" /></button>
    </div>
    <label>My notes<textarea value={notes} disabled={savingNotes} onChange={(event) => {
      if (notes === resource.notes) setRevision(resource.revision);
      setNotes(event.target.value);
    }} maxLength={5000} placeholder="What would you like to remember?" /></label>
    {revision !== resource.revision && notes !== resource.notes && <div className="callout">
      These notes changed elsewhere. Copy your draft before loading the latest version.
      <button className="subtle-button" onClick={() => { setNotes(resource.notes); setRevision(resource.revision); }}>Load latest notes</button>
    </div>}
    <button className="icon-button resource-save" aria-label={savingNotes ? 'Saving notes…' : 'Save notes'} title="Save notes"
      disabled={savingNotes || notes === resource.notes} onClick={() => void saveNotes()}><Save size={19} aria-hidden="true" /></button>
    <form className="collection-editor" onSubmit={(event) => { event.preventDefault(); void saveCollection(); }}>
      <label>Collection<input value={collection} maxLength={80} list="library-collections" placeholder="e.g. Drawing" onChange={(event) => {
        if (collection === resource.collection) setCollectionRevision(resource.revision);
        setCollection(event.target.value);
      }} /></label>
      {collectionRevision !== resource.revision && collection !== resource.collection && <p className="fine-print">
        This resource changed. Copy your draft before loading its current collection.
        <button type="button" className="subtle-button" onClick={() => { setCollection(resource.collection); setCollectionRevision(resource.revision); }}>Load latest collection</button>
      </p>}
      <button className="icon-button resource-save" aria-label="Save collection" title="Save collection" disabled={savingCollection || collection.trim() === resource.collection}><Save size={19} aria-hidden="true" /></button>
    </form>
    <TranscriptContent app={app} resourceId={resource.id} url={resource.url} source={source} ready={sourcesReady} />
    {open && active && !hidden && <Modal title={resource.title} onClose={() => setOpen(false)}>
      <p className="fine-print">This loads {video.provider}’s player and may send information to that provider. Video availability and playback are controlled by {video.provider}.</p>
      {app.online ? <VideoPlayer resource={resource} app={app} /> : <p className="callout">You’re offline. Your notes are still available.</p>}
      <p>If this video is private, removed, or unavailable here, <a href={video.url} target="_blank" rel="noopener noreferrer">open it on {video.provider}</a>.</p>
    </Modal>}
  </article>;
}
