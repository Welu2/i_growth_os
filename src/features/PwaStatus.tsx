import { useId, useState, useSyncExternalStore } from 'react';
import { Check, Download, WifiOff } from 'lucide-react';
import { pwa } from '../services/pwa';
import './PwaStatus.css';

export function PwaStatus() {
  const status = useSyncExternalStore(pwa.subscribe, pwa.getSnapshot);
  const [help, setHelp] = useState(false);
  const [prompting, setPrompting] = useState(false);
  const helpId = useId();
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(navigator.userAgent);
  const install = () => {
    if (!status.canInstall) { setHelp(!help); return; }
    setPrompting(true);
    void pwa.install().then((result) => { setPrompting(false); setHelp(result === 'unavailable'); });
  };
  return <div className="pwa-status">
    <div className="pwa-actions">
      {!status.installed && <button className="install-pill" onClick={install} disabled={prompting} aria-expanded={help} aria-controls={helpId}><Download size={18} aria-hidden="true" /> Install app</button>}
      <span className="pwa-readiness" role="status">
        {status.offline === 'ready' ? <><Check size={15} aria-hidden="true" /> Ready offline</> : status.offline === 'unsupported' ? 'Use in your browser' : status.offline === 'retrying' ? <><WifiOff size={15} aria-hidden="true" /> Offline setup will retry</> : 'Preparing offline…'}
      </span>
    </div>
    {help && !status.installed && <div className="pwa-install-help" id={helpId}>
      <p>{ios ? 'In Safari: Share → Add to Home Screen.' : android ? 'In Chrome: ⋮ → Install and create shortcut → Install.' : 'Open your browser’s menu and choose Install app.'}</p>
      <p className="fine-print">{ios ? 'Open this site in Safari if the option is missing.' : 'Missing the option? Open this site directly in Chrome, outside private browsing or another app.'} Stay online until “Ready offline” appears.</p>
      <p className="fine-print">Saved lessons work offline. Videos, AI and sync need internet.</p>
    </div>}
    {status.updateReady && <p className="pwa-update" role="status">Update downloaded. Applies next time you open or refresh.</p>}
  </div>;
}
