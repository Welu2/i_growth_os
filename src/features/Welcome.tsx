import { useState } from 'react';
import type { GrowthController } from '../app/useGrowth';
import { AccountForm } from './AccountForm';
import { Modal } from '../components/Modal';
import { CompanionScene } from '../components/CompanionScene';

export function Welcome({ app }: { app: GrowthController }) {
  const [accountOpen, setAccountOpen] = useState(false);
  return <main className="onboarding welcome">
    <div className="brand">growthos</div>
    <div className="onboarding-grid">
      <div className="onboarding-intro"><span className="eyebrow">A little better, together</span><h1>Your next chapter starts here.</h1><p>Build habits, learn with videos, and grow your companion.</p><CompanionScene type="panda" unlocks={[]} mood="idle" habitat={null} /></div>
      <section className="onboarding-form stack"><h2>Welcome to Growth OS</h2><p>Sign in or create an account for video discovery, AI learning plans, and progress across devices.</p>
        <button className="primary-button wide" onClick={() => setAccountOpen(true)}>Sign in</button>
        <button className="secondary-button wide" onClick={() => setAccountOpen(true)}>Create account</button>
        <p>Prefer to try it first? Guest mode saves progress on this device and includes curated practice.</p>
        <button className="subtle-button" onClick={app.chooseGuest}>Continue as guest</button>
      </section>
    </div>
    {accountOpen && <Modal title="Your account" onClose={() => setAccountOpen(false)}><AccountForm app={app} /></Modal>}
  </main>;
}
