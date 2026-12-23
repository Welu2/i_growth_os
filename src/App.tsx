import { lazy, Suspense, useState } from 'react';
import { AppAlerts } from './app/AppAlerts';
import { AppShell } from './app/AppShell';
import type { AppTab, ProgressView } from './app/navigation';
import { useAppEffects } from './app/useAppEffects';
import { useGrowth, type ReadyGrowthController } from './app/useGrowth';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { StatusPage } from './components/StatusPage';
import { cloudConfigured } from './services/cloud';
import { SyncRecovery } from './features/SyncRecovery';
import { Welcome } from './features/Welcome';
import { Onboarding } from './features/Onboarding';
import { Today } from './features/Today';
import { PasswordRecovery } from './features/PasswordRecovery';
import { AccountPage } from './features/AccountPage';

const Learn = lazy(() => import('./features/Learn').then((module) => ({ default: module.Learn })));
const Progress = lazy(() => import('./features/Progress').then((module) => ({ default: module.Progress })));
const Settings = lazy(() => import('./features/Settings').then((module) => ({ default: module.Settings })));
const Assistant = lazy(() => import('./features/Assistant').then((module) => ({ default: module.Assistant })));

export default function App() {
  const [tab, setTab] = useState<AppTab>('today');
  const [progressView, setProgressView] = useState<ProgressView>('journey');
  const [assistant, setAssistant] = useState(false);
  const [assistantResource, setAssistantResource] = useState<string>();
  const app = useGrowth(assistant ? 'assistant' : tab);
  const state = app.state;
  useAppEffects(tab, state?.preferences, app.notice, app.setNotice);

  // Reset before committing children so another owner never sees an old assistant.
  const [previousOwner, setPreviousOwner] = useState(app.owner);
  if (previousOwner !== app.owner) {
    setPreviousOwner(app.owner);
    setAssistant(false);
    setAssistantResource(undefined);
  }
  function openAssistant(resourceId?: string) {
    setAssistantResource(resourceId);
    setAssistant(true);
  }
  function navigate(next: AppTab) {
    setProgressView('journey');
    setTab(next);
  }
  function openProgress(view: ProgressView) {
    setProgressView(view);
    setTab('progress');
  }

  const syncRecovery = app.syncIssue ? <SyncRecovery key={app.owner} app={app} /> : null;
  const alerts = <AppAlerts error={app.error} notice={app.notice} setError={app.setError} setNotice={app.setNotice} />;

  if (app.recovery) return <PasswordRecovery key={app.owner} app={app} />;
  if (!state || !app.authReady) return <>
    <StatusPage fullPage kind={app.error ? 'error' : 'loading'} message="Opening your growth space…" />
    {syncRecovery}{alerts}
  </>;
  if (app.accountScreen) return <>{syncRecovery}<AccountPage app={app} />{alerts}</>;
  if (app.owner === 'guest' && !app.guestChosen) return <><Welcome app={app} />{alerts}</>;
  if (!state.profile && app.owner !== 'guest' && !app.lastSynced && cloudConfigured) {
    const needsRecovery = !app.online || app.syncIssue || app.syncFailure;
    return <main className="status-screen">
      {needsRecovery ? <section className="status-page" aria-label="Account connection">
        <h1>{app.online ? 'Let’s reconnect.' : 'You’re offline.'}</h1>
        <p>{app.online ? 'Your saved progress is safe.' : 'Connect to open your account.'}</p>
        {syncRecovery}
        {!app.syncIssue && <button className="secondary-button" disabled={!app.online || app.syncing} onClick={() => void app.sync()}>Retry connection</button>}
        <button className="subtle-button" onClick={() => void app.signOut()}>Sign out</button>
      </section> : <StatusPage kind="loading" message="Opening your home…" />}
      {alerts}
    </main>;
  }
  if (!state.profile) return <>{syncRecovery}<Onboarding app={app} />{alerts}</>;

  const readyApp: ReadyGrowthController = { ...app, state };
  return <>
    <AppShell app={readyApp} tab={tab} onNavigate={navigate} onOpenAssistant={() => openAssistant()} onOpenProgress={() => setTab('progress')}>
      {syncRecovery}
      <AppErrorBoundary key={`${app.owner}:${tab}`}>
        <Suspense fallback={<StatusPage kind="loading" message="Opening your space…" />}>
          <div className="page-enter" key={`${app.owner}:${tab}`}>
            {tab === 'today' && <Today app={readyApp} openAssistant={() => openAssistant()} openLearn={() => setTab('learn')} openProgress={() => openProgress('activity')} openHome={() => openProgress('home')} />}
            {tab === 'learn' && <Learn app={readyApp} openAssistant={openAssistant} />}
            {tab === 'progress' && <Progress app={readyApp} initialView={progressView} />}
            {tab === 'settings' && <Settings app={readyApp} />}
          </div>
        </Suspense>
      </AppErrorBoundary>
    </AppShell>
    {assistant && <Suspense fallback={null}>
      <Assistant key={app.owner} resourceId={assistantResource} app={readyApp} onClose={() => setAssistant(false)} />
    </Suspense>}
    {alerts}
  </>;
}
