import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import '../features/Account.css';
export function PasswordField({ label, value, onChange, onBlur, error, hint, autoComplete = 'current-password' }: {
  label: string; value: string; onChange: (value: string) => void; onBlur?: () => void;
  error?: string; hint?: string; autoComplete?: 'current-password' | 'new-password';
}) {
  const id = useId(); const [visible, setVisible] = useState(false);
  return <div className="account-field">
    <label htmlFor={id}>{label}</label>
    <div className="password-control"><input id={id} type={visible ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} autoComplete={autoComplete} required maxLength={128} aria-invalid={Boolean(error)} aria-describedby={error || hint ? `${id}-help` : undefined} spellCheck={false} autoCapitalize="none" />
      <button type="button" className="password-toggle" title={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={19} /> : <Eye size={19} />}<span>{visible ? 'Hide' : 'Show'}</span></button>
    </div>
    {(error || hint) && <p id={`${id}-help`} className={error ? 'field-error' : 'fine-print'}>{error || hint}</p>}
  </div>;
}
