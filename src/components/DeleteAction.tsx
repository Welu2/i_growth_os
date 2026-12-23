import { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import './DeleteAction.css';

export function DeleteAction({ label, description, onDelete }: {
  label: string;
  description: string;
  onDelete: () => Promise<boolean>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  function cancel() { setConfirming(false); trigger.current?.focus(); }
  async function remove() {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true);
    try { if (await onDelete()) setConfirming(false); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <div className="delete-action" data-confirming={confirming}>
    <button ref={trigger} type="button" className="icon-button" aria-label={label} title={label} aria-expanded={confirming} disabled={busy} onClick={() => setConfirming(!confirming)}><Trash2 size={19} aria-hidden="true" /></button>
    {confirming && <div className="delete-confirmation" role="group" aria-label={label} onKeyDown={(event) => { if (event.key === 'Escape' && !busy) cancel(); }}>
      <p>{description}</p>
      <div className="button-row"><button type="button" className="secondary-button" disabled={busy} onClick={cancel}>Cancel</button><button type="button" className="primary-button" disabled={busy} onClick={() => void remove()}>{busy ? 'Deleting…' : 'Delete'}</button></div>
    </div>}
  </div>;
}
