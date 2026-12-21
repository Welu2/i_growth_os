import { useEffect, useState } from 'react';
import { ArrowLeft, RotateCw, WifiOff } from 'lucide-react';
import './StatusPage.css';

type StatusKind = 'not-found' | 'error' | 'loading';

export function StatusPage({ kind, fullPage = false, message }: { kind: StatusKind; fullPage?: boolean; message?: string }) {
  const [online, setOnline] = useState(navigator.onLine);
  const [paused, setPaused] = useState(document.hidden);
  useEffect(() => {
    const connection = () => setOnline(navigator.onLine);
    const visibility = () => setPaused(document.hidden);
    window.addEventListener('online', connection); window.addEventListener('offline', connection);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('online', connection); window.removeEventListener('offline', connection);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  useEffect(() => {
    if (kind === 'not-found') document.title = 'Page not found · Growth OS';
  }, [kind]);
  const offline = kind === 'error' && !online;
  const heading = kind === 'not-found' ? 'A little off the path.' : kind === 'loading' ? 'Growing your space…' : offline ? 'Waiting for a connection.' : 'Let’s try that again.';
  const content = <section className={`status-page status-${kind}`} data-paused={paused} aria-label={kind === 'not-found' ? 'Page not found' : kind === 'loading' ? 'Loading' : 'Page unavailable'}>
    <div className="status-art" aria-hidden="true">
      <span className="status-orbit orbit-one" /><span className="status-orbit orbit-two" />
      <svg viewBox="0 0 280 240" fill="none">
        <ellipse cx="140" cy="216" rx="74" ry="12" className="status-shadow" />
        <path d="M99 156h82l-9 49c-2 12-62 12-64 0z" className="status-pot" />
        <rect x="94" y="151" width="92" height="15" rx="7.5" className="status-rim" />
        <g className="status-sprout">
          <path d="M140 153V85" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
          <path d="M138 122C96 123 80 103 86 78c32-1 51 16 52 44Z" className="status-leaf" />
          <path d="M142 103c-4-37 20-60 52-58 3 31-15 56-52 58Z" className="status-leaf leaf-light" />
          <path d="m103 95 29 22m18-24 27-29" stroke="var(--growth-ink)" strokeWidth="2" strokeLinecap="round" opacity=".35" />
        </g>
        <g className="status-face" stroke="var(--accent-ink)" strokeWidth="3" strokeLinecap="round">
          <path d="M127 181v2m26-2v2m-22 10q9 8 18 0" />
        </g>
        <path d="m61 128 4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" className="status-spark" />
      </svg>
      {kind === 'not-found' && <span className="status-code">404</span>}
      {offline && <span className="status-code"><WifiOff size={24} /></span>}
    </div>
    {kind === 'loading' ? <div role="status"><h2>{message ?? heading}</h2><span className="status-dots" aria-hidden="true"><i /><i /><i /></span></div> : <>
      {fullPage ? <h1>{heading}</h1> : <h2>{heading}</h2>}
      <p>{kind === 'not-found' ? 'This page doesn’t exist. Your next step is back home.' : offline ? 'Reconnect to open this page. Saved lessons may still work from Home.' : 'This page couldn’t open. Reload to try again.'}</p>
      <div className="status-actions">
        {kind === 'error' && <button className="primary-button" onClick={() => window.location.reload()}><RotateCw size={18} aria-hidden="true" /> Reload</button>}
        <a className={kind === 'not-found' ? 'primary-button' : 'secondary-button'} href="/"><ArrowLeft size={18} aria-hidden="true" /> Home</a>
      </div>
      {kind === 'error' && <small>Reloading keeps saved progress. Unsaved drafts may be lost.</small>}
    </>}
  </section>;
  return fullPage ? <main className="status-screen">{content}</main> : content;
}
