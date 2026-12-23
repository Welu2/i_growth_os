import { useState } from 'react';
import { BookOpen, GraduationCap, Search } from 'lucide-react';
import type { ReadyGrowthController } from '../app/useGrowth';
import { CourseBuilder } from './CourseBuilder';
import { Courses } from './Courses';
import { VideoLearning } from './VideoLearning';
import { Library } from './learn/Library';
import { PersonalPractice } from './learn/PersonalPractice';
import { useLocalTranscripts } from './learn/useLocalTranscripts';

import type { LearningView, Navigation } from '../app/useNavigation';

export function Learn({ app, openAssistant, navigation, onNavigate }: { app: ReadyGrowthController; openAssistant: (id?: string) => void; navigation: Navigation; onNavigate: (next: Navigation) => void }) {
  const view = navigation.learn;
  const [creatingTopic, setCreatingTopic] = useState('');
  const creating = navigation.create ? creatingTopic : null;
  function setCreating(topic: string | null) {
    if (topic !== null) setCreatingTopic(topic);
    onNavigate({ ...navigation, create: topic !== null });
  }
  const activeCourse = [...app.state.curricula, ...app.state.researchCourses].some((c) => c.id === navigation.course) ? navigation.course : undefined;
  const setActiveCourse = (course?: string) => onNavigate({ ...navigation, learn: 'practice', course, step: undefined, create: false });
  const transcripts = useLocalTranscripts(app.owner);
  const state = app.state;
  const courseCount = state.curricula.filter((course) => !course.archived).length
    + state.researchCourses.filter((course) => !course.archived).length;
  const resourceCount = state.resources.filter((resource) => !resource.deleted).length;

  function changeView(next: LearningView) {
    onNavigate({ ...navigation, learn: next, course: undefined, step: undefined, create: false });
  }
  function openCourse(id: string) {
    setActiveCourse(id);
  }

  return <div className="learn-page">
    <div className="page-intro learn-intro"><div><h1>Learn</h1></div></div>
    <div className="view-switch" aria-label="Learning views">
      <button aria-pressed={view === 'videos'} onClick={() => changeView('videos')}><Search size={18} /> Videos</button>
      <button aria-pressed={view === 'practice'} onClick={() => changeView('practice')}><GraduationCap size={18} /> Courses <span>{courseCount}</span></button>
      <button aria-pressed={view === 'library'} onClick={() => changeView('library')}><BookOpen size={18} /> Library <span>{resourceCount}</span></button>
    </div>
    {creating !== null && <CourseBuilder app={app} topic={creating} onBack={() => setCreating(null)} onOpen={openCourse} />}
    {creating === null && view === 'videos' && <VideoLearning app={app} sources={transcripts.sources} onCreateCourse={setCreating} onOpenCourse={openCourse} />}
    {creating === null && view === 'practice' && <Courses app={app} step={navigation.step} onStepChange={(step) => onNavigate({ ...navigation, step })} activeId={activeCourse} onOpen={setActiveCourse} onCreate={() => setCreating('')} />}
    <PersonalPractice app={app} active={creating === null && view === 'practice' && !activeCourse} openAssistant={() => openAssistant()} />
    <Library app={app} active={creating === null && view === 'library'} openAssistant={openAssistant}
      sources={transcripts.sources} sourcesReady={transcripts.ready} sourceError={transcripts.error} />
  </div>;
}
