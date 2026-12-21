import { X } from 'lucide-react';

interface AppAlertsProps {
  error: string;
  notice: string;
  setError: (message: string) => void;
  setNotice: (message: string) => void;
}

export function AppAlerts({ error, notice, setError, setNotice }: AppAlertsProps) {
  return <>
    {error && <div className="toast error" role="alert">
      <span>{error}</span>
      <button className="icon-button" aria-label="Dismiss error" onClick={() => setError('')}><X size={18} /></button>
    </div>}
    {notice && <div className="toast" role="status">
      <span>{notice}</span>
      <button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={18} /></button>
    </div>}
  </>;
}
