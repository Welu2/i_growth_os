import { describe, expect, it } from 'vitest';
import { applyCommand, initialState, totalXp, balance, type Action } from '../src/domain/model';
import { dailyLoop, nextGardenMilestone } from '../src/domain/dailyLoop';
const at = Date.parse('2026-10-25T12:00:00Z');
const command = (action: Action, time = at) => ({ id: crypto.randomUUID(), at: time, action });
function setup(timezone = 'UTC') {
  return applyCommand(initialState(), command({ type: 'onboard', profile: { name: 'Ada', companionName: 'Babu', companionType: 'panda', timezone }, goal: 'Draw from life', habit: 'Sketch one leaf' }));
}
describe('daily continuity without extra rewards', () => {
  it('finishes today, previews tomorrow and reopens the habit only on the next local date', () => {
    let state = setup('Africa/Addis_Ababa');
    state = applyCommand(state, command({ type: 'habit.complete', id: state.habits[0].id }));
    const before = structuredClone(state);
    const today = dailyLoop(state, Date.parse('2026-10-25T20:59:59Z'));
    expect(today.finished).toBe(true);
    expect(today.next).toMatchObject({ day: '2026-10-26', offset: 1 });
    expect(dailyLoop(state, Date.parse('2026-10-25T21:00:00Z')).finished).toBe(false);
    expect(nextGardenMilestone(state)).toMatchObject({ chapter: { id: 'rhythm' }, value: 1, target: 3 });
    expect(state).toEqual(before);
    state = applyCommand(state, command({ type: 'habit.complete', id: state.habits[0].id }));
    expect(totalXp(state)).toBe(25); expect(balance(state)).toBe(0);
  });
  it.each(['2026-03-07T23:30:00-05:00', '2026-10-31T23:30:00-04:00'])('previews tomorrow correctly across DST at %s', (time) => {
    const state = setup('America/New_York');
    state.habits[0].days = [0];
    const loop = dailyLoop(state, Date.parse(time));
    expect(loop.resting).toBe(true);
    expect(loop.next?.offset).toBe(1);
    expect(loop.next?.day).toBe(time.startsWith('2026-03') ? '2026-03-08' : '2026-11-01');
  });
  it('respects rest days, archive, schedule edits and an empty workspace', () => {
    let state = setup();
    state = applyCommand(state, command({ type: 'habit.schedule', id: state.habits[0].id, days: [3] }));
    expect(dailyLoop(state, at)).toMatchObject({ resting: true, finished: false, next: { day: '2026-10-28', offset: 3 } });
    state = applyCommand(state, command({ type: 'habit.archive', id: state.habits[0].id }));
    expect(dailyLoop(state, at).next).toBeNull();
    expect(dailyLoop(state, at).resting).toBe(false);
    expect(dailyLoop(initialState(), at).next).toBeNull();
  });
  it('counts distinct earned days, preserves milestones after gaps and ignores observed time', () => {
    let state = setup();
    const second = crypto.randomUUID();
    state = applyCommand(state, command({ type: 'habit.add', id: second, title: 'Read', days: [0, 1, 2, 3, 4, 5, 6] }));
    for (const id of [state.habits[0].id, second]) state = applyCommand(state, command({ type: 'habit.complete', id }));
    expect(nextGardenMilestone(state)?.value).toBe(1);
    const later = at + 4 * 86_400_000;
    expect(dailyLoop(state, later).restarting).toBe(true);
    expect(nextGardenMilestone(state)?.value).toBe(1);
    state.visibleMinutes['2026-10-26'] = 500;
    state = applyCommand(state, command({ type: 'habit.complete', id: second }, later));
    expect(nextGardenMilestone(state)?.value).toBe(2);
    expect(dailyLoop(state, later).restarting).toBe(false);
    expect(dailyLoop(state, later).week.filter((day) => day.wins.length).length).toBe(2);
    state = applyCommand(state, command({ type: 'habit.complete', id: second }, later + 3 * 86_400_000));
    expect(state.story.map((chapter) => chapter.id)).toContain('rhythm');
    expect(nextGardenMilestone(state)?.chapter.id).toBe('practice');
  });
  it('reflects only this week’s eligible rewards, preserving empty days and excluding future dates', () => {
    let state = setup();
    state = applyCommand(state, command({ type: 'habit.complete', id: state.habits[0].id }, at - 7 * 86_400_000));
    const id = crypto.randomUUID();
    state = applyCommand(state, command({ type: 'exercise.add', id, title: 'Draw a leaf' }));
    state = applyCommand(state, command({ type: 'exercise.complete', id }, at - 2 * 86_400_000));
    state = applyCommand(state, command({ type: 'habit.complete', id: state.habits[0].id }, at + 86_400_000));
    const loop = dailyLoop(state, at);
    expect(loop.week).toHaveLength(7);
    expect(loop.week.flatMap((day) => day.wins)).toHaveLength(1);
    expect(loop.lastWin?.reason).toBe('Draw a leaf');
    expect(loop.week.at(-1)?.wins).toEqual([]);
    expect(dailyLoop(initialState(), at).week.every((day) => day.wins.length === 0)).toBe(true);
  });
  it('retains old focus-earned chapters and handles all story milestones unlocked', () => {
    let state = setup();
    const id = crypto.randomUUID();
    state = applyCommand(state, command({ type: 'focus.start', id, title: 'Legacy session', minutes: 1 }));
    state = applyCommand(state, command({ type: 'focus.finish', id }, at + 60_000));
    expect(state.story.some((chapter) => chapter.id === 'focus')).toBe(true);
    expect(dailyLoop(state, at + 60_000).week.flatMap((day) => day.wins)).toHaveLength(0);
    for (const offset of [0, 1, 2]) state = applyCommand(state, command({ type: 'habit.complete', id: state.habits[0].id }, at + offset * 86_400_000));
    const task = crypto.randomUUID();
    state = applyCommand(state, command({ type: 'exercise.add', id: task, title: 'Try' }));
    state = applyCommand(state, command({ type: 'exercise.complete', id: task }));
    state = applyCommand(state, command({ type: 'goal.complete', id: state.goals[0].id }));
    expect(nextGardenMilestone(state)).toBeNull();
  });
});
