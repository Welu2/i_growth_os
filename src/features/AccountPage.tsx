import { ArrowLeft, Sprout } from 'lucide-react';
import type { GrowthController } from '../app/useGrowth';
import { AccountForm } from './AccountForm';
import './Account.css';
export function AccountPage({ app }: { app: GrowthController }) {
  return <main className="account-page"><header className="account-top"><span className="brand"><span className="brand-mark"><Sprout size={24} /></span>growthos</span><button className="subtle-button" onClick={app.closeAccount}><ArrowLeft size={18} /> Back</button></header>
    {app.owner === 'guest' ? <AccountForm app={app} initialMode={app.accountScreen === 'account' || !app.accountScreen ? 'signin' : app.accountScreen} /> : <section className="account-content stack"><h1>Your account</h1><p>You are signed in. Your progress belongs to this account.</p><button className="primary-button" onClick={() => void app.signOut()}>Sign out of this device</button><p className="fine-print">Signing out clears this account’s local data, including imported transcripts. Export a backup from Settings first if you need a copy.</p></section>}
  </main>;
}
