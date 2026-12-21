import { ArrowLeft, Sprout } from 'lucide-react';
import type { GrowthController } from '../app/useGrowth';
import { AccountForm } from './AccountForm';
import { EntryGarden } from '../components/EntryGarden';
import './Entry.css';
import './Account.css';
export function AccountPage({ app }: { app: GrowthController }) {
  return <main className="entry-page account-page"><header className="entry-header account-top"><span className="brand"><span className="brand-mark"><Sprout size={24} /></span>growth<span className="brand-light">os</span></span><button className="icon-button" aria-label="Back" title="Back" onClick={app.closeAccount}><ArrowLeft size={21} aria-hidden="true" /></button></header>
    {app.owner === 'guest' ? <div className="account-layout">
      <aside className="account-welcome"><h2>Your space.<br /><span>Your pace.</span></h2><EntryGarden /></aside>
      <AccountForm app={app} initialMode={app.accountScreen === 'account' || !app.accountScreen ? 'signin' : app.accountScreen} />
    </div> : <section className="account-content account-card stack"><span className="account-emblem"><Sprout size={25} aria-hidden="true" /></span><h1>Your account</h1><p>You are signed in. Your progress belongs to this account.</p><button className="primary-button" onClick={() => void app.signOut()}>Sign out of this device</button><p className="fine-print">Signing out clears this account’s local data, including imported transcripts. Export a backup from Settings first if you need a copy.</p></section>}
  </main>;
}
