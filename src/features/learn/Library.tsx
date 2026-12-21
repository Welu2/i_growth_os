import { lazy, Suspense, useMemo, useState } from 'react';
import { BookOpen, Info, Plus, SlidersHorizontal, Upload } from 'lucide-react';
import type { ReadyGrowthController } from '../../app/useGrowth';
import { AppErrorBoundary } from '../../components/AppErrorBoundary';
import { SearchField } from '../../components/SearchField';
import type { Transcript } from '../../domain/transcripts';
import { UnlinkedTranscripts } from '../UnlinkedTranscripts';
import { YouTubeSearch } from '../YouTubeSearch';
import { ResourceCard } from './ResourceCard';
import { SaveResourceDialog } from './SaveResourceDialog';
import { indexLibrary, matchingResourceIds } from './selectors';
import '../VideoLibrary.css';

const DriveVideoUpload = lazy(() => import('../DriveVideoUpload').then((module) => ({ default: module.DriveVideoUpload })));

interface LibraryProps {
  app: ReadyGrowthController;
  active: boolean;
  sources: Transcript[];
  sourcesReady: boolean;
  sourceError: string;
  openAssistant: (id?: string) => void;
}

export function Library({ app, active, sources, sourcesReady, sourceError, openAssistant }: LibraryProps) {
  const [collectionFilter, setCollectionFilter] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [drive, setDrive] = useState(false);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const index = useMemo(() => indexLibrary(app.state.resources, sources), [app.state.resources, sources]);
  const matches = useMemo(() => matchingResourceIds(index.resources, query, collectionFilter), [index.resources, query, collectionFilter]);

  function clearFilters() {
    setQuery('');
    setCollectionFilter('');
  }

  return <section className="library-workspace" hidden={!active}>
    <div className="library-toolbar">
      <SearchField label="Search your library" value={query} onChange={setQuery} placeholder="Search library…" />
      <div className="library-actions">
        <button className="icon-button toolbar-add" aria-label="Save a resource" title="Save video" onClick={() => setAdding(true)}><Plus size={21} aria-hidden="true" /></button>
        <button className="icon-button" aria-label="Save a video file to Google Drive" title="Upload to Drive" onClick={() => setDrive(true)}><Upload size={21} aria-hidden="true" /></button>
        {index.resources.length > 0 && <button className={`icon-button ${collectionFilter ? 'filter-active' : ''}`} aria-label="Filter library" title="Collections"
          aria-expanded={filtersOpen} aria-controls="library-filters" onClick={() => setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={20} aria-hidden="true" /></button>}
        <button className="icon-button" aria-label="Library storage information" title="Storage info" aria-expanded={infoOpen} aria-controls="library-info" onClick={() => setInfoOpen(!infoOpen)}><Info size={20} aria-hidden="true" /></button>
      </div>
    </div>
    <p id="library-info" hidden={!infoOpen} className="fine-print library-info">Links follow your sync settings. Transcripts stay on this device.</p>
    <div id="library-filters" className="library-filters" hidden={!filtersOpen || !index.resources.length}>
      <label>Collections<select aria-label="Filter by collection" value={collectionFilter} onChange={(event) => setCollectionFilter(event.target.value)}>
        <option value="">All collections</option>
        {collectionFilter && !index.collections.includes(collectionFilter) && <option value={collectionFilter}>{collectionFilter} (empty)</option>}
        {index.collections.map((name) => <option key={name}>{name}</option>)}
      </select></label>
    </div>
    <datalist id="library-collections">{index.collections.map((name) => <option value={name} key={name} />)}</datalist>
    {sourceError && <p role="alert" className="error">{sourceError}</p>}
    <UnlinkedTranscripts app={app} sources={index.unlinkedSources} />
    {/* Keep editors mounted across filters and views; only playback follows visibility. */}
    <div className="resource-grid" hidden={!matches.size}>
      {index.resources.map((resource) => <ResourceCard key={resource.id} resource={resource} app={app}
        openAssistant={openAssistant} source={index.sourcesByResource.get(resource.id)} sourcesReady={sourcesReady}
        active={active} hidden={!matches.has(resource.id)} />)}
    </div>
    {!matches.size && <div className="empty-state library-empty">
      <BookOpen size={42} strokeWidth={1.3} />
      <h2>{query || collectionFilter ? 'No matches' : 'No saved videos'}</h2>
      <p>{query || collectionFilter ? 'Try another search.' : 'Use + to save a video.'}</p>
      {(query || collectionFilter) && <button className="subtle-button" onClick={clearFilters}>Clear filters</button>}
    </div>}
    <details className="discovery-section"><summary>Find videos</summary><YouTubeSearch app={app} /></details>
    <SaveResourceDialog open={active && adding} dispatch={app.dispatch} resourcesByVideo={index.resourcesByVideo}
      onClose={() => setAdding(false)} onShowDuplicate={(resource) => { setQuery(resource.title); setCollectionFilter(''); }} />
    {active && drive && <AppErrorBoundary>
      <Suspense fallback={<p role="status">Opening uploader…</p>}>
        <DriveVideoUpload online={app.online} onClose={() => setDrive(false)} />
      </Suspense>
    </AppErrorBoundary>}
  </section>;
}
