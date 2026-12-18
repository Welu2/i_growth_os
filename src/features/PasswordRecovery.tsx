import { useState } from 'react';
import { PasswordField } from '../components/PasswordField';
import { accountFeedback } from '../services/accountFeedback';
import { auth } from '../services/cloud';
import type { GrowthController } from '../app/useGrowth';
export function PasswordRecovery({ app }: { app: GrowthController }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function close() { const url = new URL(location.href); url.searchParams.delete('recovery'); history.replaceState(null, '', url.pathname + url.search); app.setRecovery(false); }
  async function save() {
    if (busy) return;
    if (password.length < 8 || password.length > 128) { setError('Use a password with 8–128 characters.'); return; }
    if (password !== confirm) { setError('The passwords must match.'); return; }
    setBusy(true); setError('');
    try {
      if (!auth || app.owner === 'guest') throw new Error('Open a fresh password-reset link from your email.');
      const { error } = await auth.auth.updateUser({ password });
      if (error) throw error;
      setPassword(''); setConfirm(''); app.setNotice('Your password has been updated.'); close();
    } catch (e) { setError(accountFeedback(e).message); }
    finally { setBusy(false); }
  }
  return <main className="account-page"><section className="account-content stack"><h1>Choose a new password</h1><p>Use the recovery link sent to your email. Your saved progress stays with your account.</p>{app.owner === 'guest' && <p role="status">Waiting for a valid recovery session. If this link expired, return to Settings and request another reset email.</p>}<form className="account-form" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}><PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" hint="Use at least 8 characters." /><PasswordField label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />{error && <p role="alert">{error}</p>}<button className="primary-button" disabled={busy || app.owner === 'guest'}>{busy ? 'Updating…' : 'Update password'}</button></form><button className="subtle-button" disabled={busy} onClick={close}>Return to my workspace</button></section></main>;
}
