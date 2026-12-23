import { ArrowRight, BookOpen, Heart, Leaf, Sparkles, Sprout } from 'lucide-react';
import type { GrowthController } from '../app/useGrowth';
import { EntryGarden } from '../components/EntryGarden';
import { PwaStatus } from './PwaStatus';
import './Entry.css';

export function Welcome({ app }: { app: GrowthController }) {
  return <main className="entry-page welcome">
    <header className="entry-header">
      <span className="brand"><span className="brand-mark"><Sprout size={24} /></span>growth<span className="brand-light">os</span></span>
      <span className="entry-header-note"><Heart size={15} aria-hidden="true" /> A little better, together</span>
    </header>
    <div className="welcome-hero">
      <section className="welcome-copy" aria-labelledby="welcome-title">
        <h2 className="entry-eyebrow"><span /> Welcome to Growth OS</h2>
        <h1 id="welcome-title">Small steps.<br /><span>A brighter you.</span></h1>
        <p>A little learning. A habit that sticks. A companion growing right beside you.</p>
        <div className="welcome-actions">
          <button className="primary-button" onClick={() => app.openAccount('signin')}>Sign in <ArrowRight size={19} aria-hidden="true" /></button>
          <button className="secondary-button" onClick={() => app.openAccount('signup')}>Sign up</button>
        </div>
        <div className="welcome-guest">
          <button className="text-button" onClick={app.chooseGuest}>Continue as guest <ArrowRight size={16} aria-hidden="true" /></button>
          <span>Try it first. Progress stays on this device.</span>
        </div>
        <div className="welcome-install"><PwaStatus /></div>
      </section>
      <EntryGarden />
    </div>
    <section className="welcome-features" aria-label="A little space for your growth">
      <div><span className="entry-feature-icon"><Leaf size={22} aria-hidden="true" /></span><div><h3>Small habits</h3><p>One doable step at a time.</p></div></div>
      <div><span className="entry-feature-icon"><BookOpen size={22} aria-hidden="true" /></span><div><h3>Curious minds</h3><p>Videos and courses, your way.</p></div></div>
      <div><span className="entry-feature-icon"><Sparkles size={22} aria-hidden="true" /></span><div><h3>A growing companion</h3><p>Your effort brings its world to life.</p></div></div>
    </section>
    <footer className="entry-footer">Made for progress. Room for being human.</footer>
  </main>;
}
