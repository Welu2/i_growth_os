import { DeleteAction } from '../../components/DeleteAction';
import type { GrowthController } from '../../app/useGrowth';

export function DeleteCourse({ app, id, title, kind, onDeleted }: {
  app: GrowthController;
  id: string;
  title: string;
  kind: 'course' | 'curriculum';
  onDeleted?: () => void;
}) {
  return <DeleteAction label={`Delete course ${title}`} description="Delete this course and its tasks? Library videos and earned rewards stay." onDelete={async () => {
    const ok = await app.dispatch({ type: kind === 'course' ? 'course.delete' : 'curriculum.delete', id }, 'Course deleted.');
    if (ok) onDeleted?.();
    return ok;
  }} />;
}
