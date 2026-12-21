import { lazy, Suspense, useMemo, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import type { ReadyGrowthController } from '../../app/useGrowth';
import { AppErrorBoundary } from '../../components/AppErrorBoundary';
import { PracticeTask } from '../PracticeTask';
import { personalPracticeTasks } from './selectors';

const GuidedChess = lazy(() => import('../GuidedChess').then((module) => ({ default: module.GuidedChess })));

interface PersonalPracticeProps {
  app: ReadyGrowthController;
  active: boolean;
  openAssistant: () => void;
}

export function PersonalPractice({ app, active, openAssistant }: PersonalPracticeProps) {
  const [open, setOpen] = useState(!app.state.curricula.length);
  const [chess, setChess] = useState(false);
  const [exercise, setExercise] = useState('');
  const tasks = useMemo(() => personalPracticeTasks(app.state), [app.state]);

  async function addExercise() {
    if (await app.dispatch({ type: 'exercise.add', id: crypto.randomUUID(), title: exercise })) setExercise('');
  }

  return <div hidden={!active}>
    <details className="personal-practice" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Individual practice & tools</summary>
      <div className="button-row">
        <button className="secondary-button" onClick={openAssistant}><Sparkles size={17} /> Build a learning plan</button>
        <button className="secondary-button" onClick={() => setChess(true)}>Learn chess</button>
      </div>
      <div className="list">{tasks.map((task) => <PracticeTask key={task.id} task={task} app={app} active={active && open} />)}</div>
      <form className="inline-form" onSubmit={(event) => { event.preventDefault(); void addExercise(); }}>
        <input value={exercise} onChange={(event) => setExercise(event.target.value)} aria-label="New practice task" placeholder="One small thing to practice…" maxLength={160} required />
        <button className="icon-button" aria-label="Add practice task"><Plus size={20} /></button>
      </form>
    </details>
    {active && chess && <AppErrorBoundary>
      <Suspense fallback={<p role="status">Opening chess…</p>}>
        <GuidedChess app={app} onClose={() => setChess(false)} />
      </Suspense>
    </AppErrorBoundary>}
  </div>;
}
