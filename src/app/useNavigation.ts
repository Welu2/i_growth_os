import { useCallback, useEffect, useState } from 'react';
import type { AppTab, ProgressView } from './navigation';

export type LearningView = 'videos' | 'practice' | 'library';
export interface Navigation {
  tab: AppTab;
  learn: LearningView;
  progress: ProgressView;
  course?: string;
  step?: string;
  create?: boolean;
}
export const homeNavigation: Navigation = { tab: 'today', learn: 'videos', progress: 'journey' };
export function parseNavigation(hash: string): Navigation {
  const [path, query] = hash.replace(/^#/, '').split('?');
  if (!['today', 'learn', 'progress', 'settings'].includes(path)) return { ...homeNavigation };
  const params = new URLSearchParams(query);
  const view = params.get('view');
  const course = params.get('course') ?? '';
  const step = params.get('step') ?? '';
  return {
    tab: path as AppTab,
    learn: view === 'practice' || view === 'library' ? view : 'videos',
    progress: view === 'home' || view === 'activity' ? view : 'journey',
    course: path === 'learn' && view === 'practice' && /^[a-f\d-]{36}$/i.test(course) ? course : undefined,
    step: /^[a-z\d:_-]{1,120}$/i.test(step) ? step : undefined,
    create: path === 'learn' && params.get('create') === '1',
  };
}
export function navigationHash(route: Navigation) {
  const params = new URLSearchParams();
  if (route.tab === 'learn') {
    params.set('view', route.learn);
    if (route.create) params.set('create', '1');
    if (route.learn === 'practice' && route.course) {
      params.set('course', route.course);
      if (route.step) params.set('step', route.step);
    }
  }
  if (route.tab === 'progress') params.set('view', route.progress);
  return `#${route.tab}${params.size ? `?${params}` : ''}`;
}
export function useNavigation() {
  const [route, setRoute] = useState(() => parseNavigation(location.hash));
  useEffect(() => {
    const read = () => setRoute(parseNavigation(location.hash));
    window.addEventListener('hashchange', read);
    window.addEventListener('popstate', read);
    return () => { window.removeEventListener('hashchange', read); window.removeEventListener('popstate', read); };
  }, []);
  const navigate = useCallback((next: Navigation) => {
    // Only explicit app navigation changes the fragment; auth callback tokens
    // remain untouched while Supabase processes the initial URL.
    history.replaceState(history.state, '', `${location.pathname}${location.search}${navigationHash(next)}`);
    setRoute(next);
  }, []);
  return { route, navigate };
}
