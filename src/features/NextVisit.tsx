import { ArrowRight, CalendarDays } from 'lucide-react';
import { calendarLabel, dailyLoop } from '../domain/dailyLoop';
import type { GrowthState } from '../domain/model';

export function NextVisit({ state, now }: { state: GrowthState; now: number }) {
  const { next } = dailyLoop(state, now);
  if (!next) return null;
  return <section id="next-visit" className="next-visit" aria-label="Your next visit" tabIndex={-1}>
    <span className="next-visit-icon" aria-hidden="true"><CalendarDays size={24} /></span>
    <div><span className="eyebrow">{next.offset === 1 ? 'Tomorrow' : calendarLabel(next.day)} · Your next visit</span>
      <h2>{next.habit.title}</h2>
      <p>{next.offset === 1 ? 'One familiar step is ready for tomorrow.' : 'No habit is scheduled tomorrow. Your next step can wait until this day.'} Your garden keeps everything you have earned.</p>
      <span className="small">From your habit schedule · {calendarLabel(next.day)}</span>
    </div><ArrowRight size={20} aria-hidden="true" />
  </section>;
}
