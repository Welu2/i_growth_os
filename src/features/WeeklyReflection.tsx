import { Check, Sprout } from 'lucide-react';
import { useLocalDayClock } from '../app/useLocalDayClock';
import { calendarLabel, dailyLoop } from '../domain/dailyLoop';
import type { GrowthState } from '../domain/model';

export function WeeklyReflection({ state, pending }: { state: GrowthState; pending: boolean }) {
  const now = useLocalDayClock(state.profile?.timezone ?? 'UTC');
  const { week } = dailyLoop(state, now);
  const days = week.filter((day) => day.wins.length > 0).length;
  const wins = week.flatMap((day) => day.wins);
  const latest = wins.at(-1);
  return <section className="weekly-reflection panel" aria-label="Your last seven days">
    <span className="eyebrow"><Sprout size={17} /> Your last seven days</span>
    <h2>{days ? `${days} ${days === 1 ? 'day' : 'days'} of small steps.` : 'Your next step can start this story.'}</h2>
    <p>{wins.length ? `${wins.length} rewarded ${wins.length === 1 ? 'win' : 'wins'}, with room for rest in between. These days do not need to be consecutive.` : 'A completed habit, practice task, or goal will appear here. There is no streak to catch up with.'}</p>
    <ol className="reflection-days">{week.map((day) => <li key={day.day} className={day.wins.length ? 'has-wins' : ''} aria-label={`${calendarLabel(day.day)}: ${day.wins.length ? `${day.wins.length} rewarded wins` : 'no rewarded completion recorded'}`}>
      <span>{calendarLabel(day.day, { weekday: 'short' })}</span><span className="reflection-dot" aria-hidden="true">{day.wins.length ? <Check size={19} /> : '·'}</span><small>{calendarLabel(day.day, { day: 'numeric' })}</small>
    </li>)}</ol>
    {latest && <p className="reflection-keepsake"><strong>A step to remember:</strong> {latest.reason}</p>}
    <details><summary>A question for your next week</summary><p>Which step felt useful enough to repeat? Keep one habit that fits your life; adjust its days in Today → Manage habit schedules.</p></details>
    <p className="fine-print">From saved, self-reported habit, practice, and goal rewards. Days without a record do not mean you did nothing. This is completion history, not app visits.{pending ? ' Recent progress is pending account sync.' : ''}</p>
  </section>;
}
