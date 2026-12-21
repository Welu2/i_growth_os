import { BookOpen, ChartNoAxesCombined, House, Settings } from 'lucide-react';

export const APP_TABS = [
  { id: 'today', title: 'Today', icon: House },
  { id: 'learn', title: 'Learn', icon: BookOpen },
  { id: 'progress', title: 'Progress', icon: ChartNoAxesCombined },
  { id: 'settings', title: 'Settings', icon: Settings },
] as const;

export type AppTab = typeof APP_TABS[number]['id'];
export type ProgressView = 'journey' | 'home' | 'activity';
