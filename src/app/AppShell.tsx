import type { ReactNode } from 'react';
import { Coins, LogIn, Moon, Sparkles, Sprout, Sun, UserRound } from 'lucide-react';
import { GrowthFooter } from '../components/GrowthFooter';
import { balance } from '../domain/model';
import { APP_TABS, type AppTab } from './navigation';
import type { ReadyGrowthController } from './useGrowth';

interface NavigationProps {
  tab: AppTab;
  onNavigate: (tab: AppTab) => void;
  mobile?: boolean;
}

function Navigation({ tab, onNavigate, mobile = false }: NavigationProps) {
  return <nav className={mobile ? 'mobile-nav' : 'desktop-nav'} aria-label={mobile ? 'Mobile navigation' : 'Main navigation'}>
    {APP_TABS.map(({ id, title, icon: Icon }) => <button
      key={id}
      className={tab === id ? 'active' : ''}
      aria-current={tab === id ? 'page' : undefined}
      onClick={() => onNavigate(id)}
    ><Icon size={18} /><span>{title}</span></button>)}
  </nav>;
}

interface AppShellProps extends NavigationProps {
  app: ReadyGrowthController;
  onOpenAssistant: () => void;
  onOpenProgress: () => void;
  children: ReactNode;
}

export function AppShell({ app, tab, onNavigate, onOpenAssistant, onOpenProgress, children }: AppShellProps) {
  const dark = app.state.preferences.theme === 'dark';
  const coins = balance(app.state);
  return <div className="app-shell" data-tab={tab}>
    <a href="#main" className="skip-link" onClick={(event) => { event.preventDefault(); const main = document.getElementById('main'); main?.focus(); main?.scrollIntoView({ block: 'start' }); }}>Skip to content</a>
    <header className="app-header">
      <a href="#" className="brand" aria-label="Growth OS home" onClick={(event) => { event.preventDefault(); onNavigate('today'); }}>
        <span className="brand-mark"><Sprout size={24} strokeWidth={1.6} /></span>
        <span>growth<span className="brand-light">os</span></span>
      </a>
      <Navigation tab={tab} onNavigate={onNavigate} />
      <div className="header-actions">
        <button className="icon-button theme-switch" aria-label={dark ? 'Switch to light appearance' : 'Switch to dark appearance'}
          onClick={() => void app.dispatch({ type: 'preferences', preferences: { theme: dark ? 'light' : 'dark' } })}>
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button className="coin-balance" onClick={onOpenProgress} aria-label={`${coins} Growth Coins. Open progress.`}>
          <Coins size={17} />{coins}
        </button>
        {app.owner === 'guest'
          ? <button className="account-button" aria-label="Guest · Sign in" title="Guest · Sign in" onClick={() => app.openAccount('signin')}><LogIn size={20} aria-hidden="true" /><span>Sign in</span></button>
          : <button className="account-button" aria-label="Account" title="Account" onClick={() => app.openAccount('account')}><UserRound size={21} aria-hidden="true" /></button>}
      </div>
    </header>
    <main id="main" className="main-content" tabIndex={-1}>{children}<GrowthFooter app={app} /></main>
    <button className="assistant-fab" aria-label="Assistant" title="Assistant" onClick={onOpenAssistant}><Sparkles size={20} aria-hidden="true" /></button>
    <Navigation tab={tab} onNavigate={onNavigate} mobile />
  </div>;
}
