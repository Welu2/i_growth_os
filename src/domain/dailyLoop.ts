import { localDay, weekday, type GrowthState } from './model';
import { shiftDay } from './insights';
import { STORY } from './story';

/** Calendar previews and reflections only. Reading these never issues rewards. */
export function dailyLoop(state: GrowthState, now: number) {
  const zone = state.profile?.timezone ?? 'UTC';
  const today = localDay(now, zone);
  const active = state.habits.filter((habit) => !habit.archived);
  const due = active.filter((habit) => habit.days.includes(weekday(now, zone)));
  const completed = due.filter((habit) => state.completions.includes(`habit:${habit.id}:${today}`));
  let next: { habit: GrowthState['habits'][number]; day: string; offset: number } | null = null;
  for (let offset = 1; offset <= 7; offset++) {
    const day = shiftDay(today, offset);
    // Work with calendar dates, not now + 24h (which breaks around DST).
    const dayOfWeek = new Date(day + 'T12:00:00Z').getUTCDay();
    const habit = active.find((candidate) => candidate.days.includes(dayOfWeek));
    if (habit) { next = { habit, day, offset }; break; }
  }
  const wins = [...new Map(state.ledger.filter((row) => row.xp > 0 && /^(habit|exercise|goal):/.test(row.id)).map((row) => [row.id, row])).values()]
    .map((row) => ({ ...row, day: row.id.startsWith('habit:') ? row.id.split(':').at(-1)! : localDay(row.at, zone) }))
    .filter((row) => row.day <= today)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const week = Array.from({ length: 7 }, (_, index) => {
    const day = shiftDay(today, index - 6);
    return { day, wins: wins.filter((row) => row.day === day) };
  });
  const lastWin = wins.at(-1);
  return {
    today, due, completed, next, week, lastWin,
    finished: due.length > 0 && completed.length === due.length,
    resting: active.length > 0 && due.length === 0,
    restarting: Boolean(lastWin && lastWin.day < shiftDay(today, -1)),
    todayWins: wins.filter((row) => row.day === today),
  };
}

export function nextGardenMilestone(state: GrowthState) {
  const chapter = STORY.find((item) => !state.story.some((earned) => earned.id === item.id));
  if (!chapter) return null;
  const rows = state.ledger.filter((row) => row.xp > 0);
  const habitDays = new Set(rows.filter((row) => row.id.startsWith('habit:')).map((row) => row.id.split(':').at(-1)));
  const practices = new Set(rows.filter((row) => row.id.startsWith('exercise:')).map((row) => row.id));
  const counts = {
    begin: { value: habitDays.size ? 1 : 0, target: 1, unit: 'habit' },
    rhythm: { value: habitDays.size, target: 3, unit: 'different days' },
    practice: { value: practices.size, target: 1, unit: 'practice task' },
    focus: { value: practices.size, target: 3, unit: 'practice tasks' },
    goal: { value: rows.some((row) => row.id.startsWith('goal:')) ? 1 : 0, target: 1, unit: 'goal' },
  }[chapter.id];
  return { chapter, ...counts, value: Math.min(counts.value, counts.target) };
}

export function calendarLabel(day: string, options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
}
