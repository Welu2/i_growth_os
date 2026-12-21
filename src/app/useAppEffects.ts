import { useEffect } from 'react';
import type { GrowthState } from '../domain/model';
import type { AppTab } from './navigation';

export function useAppEffects(
  tab: AppTab,
  preferences: GrowthState['preferences'] | undefined,
  notice: string,
  setNotice: (message: string) => void,
) {
  const theme = preferences?.theme ?? 'dark';
  const largeText = preferences?.largeText ?? false;
  const reducedMotion = preferences?.reducedMotion ?? false;

  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [tab]);
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#191813' : '#faf6e8');
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.textSize = largeText ? 'large' : 'normal';
    document.documentElement.classList.toggle('reduce-motion', reducedMotion);
  }, [theme, largeText, reducedMotion]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5500);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);
  useEffect(() => {
    const update = () => document.documentElement.classList.toggle('animation-paused', document.hidden);
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      document.documentElement.classList.remove('animation-paused');
    };
  }, []);
}
