import { useId, useRef, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';

/** One labelled input, with an explicit clear action that keeps keyboard focus. */
export function SearchField({ label, value, onChange, placeholder, disabled, required, children }: {
  label: string; value: string; onChange: (value: string) => void; placeholder: string;
  disabled?: boolean; required?: boolean; children?: ReactNode;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  return <div className="compact-search">
    <label className="sr-only" htmlFor={id}>{label}</label>
    <Search size={20} aria-hidden="true" className="search-leading-icon" />
    <input ref={input} id={id} type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} disabled={disabled} required={required} minLength={required ? 3 : undefined} maxLength={500} />
    {value && <button type="button" className="icon-button" aria-label="Clear search" title="Clear search" disabled={disabled} onClick={() => { onChange(''); input.current?.focus(); }}><X size={18} aria-hidden="true" /></button>}
    {children}
  </div>;
}
