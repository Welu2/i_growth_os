import { useEffect, useId, useRef, useState } from 'react';
import type { GrowthController } from '../app/useGrowth';
import { auth, signUpWithoutEmail } from '../services/cloud';
import { accountFeedback, validateAccount, type AccountFields, type AccountMode } from '../services/accountFeedback';
import { PasswordField } from '../components/PasswordField';
import { LockKeyhole, Sprout } from 'lucide-react';
import './Account.css';
export function AccountForm({ app, initialMode = 'signin' }: { app: GrowthController; initialMode?: AccountMode }) {
  const [mode, setMode] = useState(initialMode);
  const [fields, setFields] = useState<AccountFields>({ email: '', password: '', confirm: '' });
  const [touched, setTouched] = useState<Partial<Record<keyof AccountFields, boolean>>>({});
  const [busy, setBusy] = useState(false); const inFlight = useRef(false);
  const [error, setError] = useState('');
  const emailId = useId(); const form = useRef<HTMLFormElement>(null); const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [mode]);
  const errors = validateAccount(mode, fields);
  function update(field: keyof AccountFields, value: string) { setFields((f) => ({ ...f, [field]: value })); setError(''); }
  function touch(field: keyof AccountFields) { setTouched((t) => ({ ...t, [field]: true })); }
  function changeMode(next: AccountMode) { setMode(next); setTouched({}); setFields((f) => ({ ...f, password: '', confirm: '' })); setError(''); }
  async function submit() {
    if (inFlight.current || !app.online) return;
    setTouched({ email: true, password: true, confirm: true }); setError('');
    if (Object.keys(errors).length) { const first = Object.keys(errors)[0]; const inputs = form.current?.querySelectorAll('input'); inputs?.[first === 'email' ? 0 : first === 'password' ? 1 : 2]?.focus(); return; }
    if (!auth) return;
    inFlight.current = true; setBusy(true);
    try {
      const result = mode === 'signup'
        ? await signUpWithoutEmail(fields.email.trim(), fields.password)
        : await auth.auth.signInWithPassword({ email: fields.email.trim(), password: fields.password });
      if (result.error) throw result.error;
      if (!result.data.session) { setError('Your account could not be opened. Contact the app owner to check account setup.'); return; }
      setFields((f) => ({ ...f, password: '', confirm: '' })); setTouched({});
      app.setNotice('Signed in. Your account has its own private workspace.');
    } catch (e) { setError(accountFeedback(e).message); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const title = mode === 'signin' ? 'Sign in' : 'Sign up';
  return <div className="account-content account-card">
    <div className="account-heading"><span className="account-emblem"><Sprout size={24} aria-hidden="true" /></span><h1 ref={heading} tabIndex={-1}>{title}</h1></div>
    {!auth ? <p role="status" className="callout">Account sign-in is unavailable in this version. You can continue on this device and try again later.</p> : <form ref={form} className="account-form" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} aria-busy={busy}>
      <fieldset disabled={busy} className="account-fields">
        <div className="account-field"><label htmlFor={emailId}>Email</label><input id={emailId} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="you@example.com" required maxLength={254} value={fields.email} onChange={(e) => update('email', e.target.value)} onBlur={() => touch('email')} aria-invalid={Boolean(touched.email && errors.email)} aria-describedby={touched.email && errors.email ? `${emailId}-error` : undefined} />{touched.email && errors.email && <p id={`${emailId}-error`} className="field-error">{errors.email}</p>}</div>
        <PasswordField key={mode} label="Password" value={fields.password} onChange={(v) => update('password', v)} onBlur={() => touch('password')} error={touched.password ? errors.password : undefined} hint={mode === 'signup' ? '8+ characters' : undefined} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
        {mode === 'signup' && <PasswordField label="Confirm password" value={fields.confirm} onChange={(v) => update('confirm', v)} onBlur={() => touch('confirm')} error={touched.confirm ? errors.confirm : undefined} autoComplete="new-password" />}
      </fieldset>
      {error && <p className="account-feedback error" role="alert">{error}</p>}
      {!app.online && <p className="account-feedback" role="status">You’re offline. Reconnect to continue with your account.</p>}
      <button className="primary-button wide" disabled={busy || !app.online}>{busy ? (mode === 'signup' ? 'Signing up…' : 'Signing in…') : title}</button>
      <p className="fine-print account-password-note"><LockKeyhole size={15} aria-hidden="true" /><span>Email resets are off.</span></p>
      <div className="account-switch"><p>{mode === 'signin' ? 'New here?' : 'Have an account?'}</p><button type="button" className="text-button" disabled={busy} onClick={() => changeMode(mode === 'signin' ? 'signup' : 'signin')}>{mode === 'signin' ? 'Sign up' : 'Sign in'}</button></div>
    </form>}
  </div>;
}
