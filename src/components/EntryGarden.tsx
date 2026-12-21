import { Heart, Sparkles, Sun } from 'lucide-react';
import { AnimatedMascot } from './AnimatedMascot';

/** Decorative brand artwork; never represents earned progress. */
export function EntryGarden() {
  return <div className="entry-garden" aria-hidden="true">
    <div className="entry-garden-orbit" />
    <span className="entry-garden-sun"><Sun size={42} strokeWidth={1.4} /></span>
    <span className="entry-garden-spark"><Sparkles size={28} strokeWidth={1.5} /></span>
    <span className="entry-garden-note"><Heart size={16} /> A little care goes a long way.</span>
    <div className="entry-garden-plant"><AnimatedMascot type="seedling" grown /></div>
    <div className="entry-garden-ground" />
    <span className="entry-garden-tag">Grow at your own pace.</span>
  </div>;
}
