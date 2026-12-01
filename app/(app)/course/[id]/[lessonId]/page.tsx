import { notFound } from 'next/navigation';
import { LessonReader } from '@/components/reader';
import { all, get, now, run } from '@/lib/db';
import { materializeExercises } from '@/lib/exercises';
import type { Block, Brief } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function LessonPage({
  params,
}: {
  params: Promise<{ id: string; lessonId: string }>;
}) {
  const { id, lessonId } = await params;

  const course = get<any>('SELECT * FROM courses WHERE id = ?', id);
  const lesson = get<any>('SELECT * FROM lessons WHERE id = ? AND course_id = ?', lessonId, id);
  if (!course || !lesson) notFound();

  const siblings = all<any>(
    'SELECT id, idx, title FROM lessons WHERE course_id = ? ORDER BY idx',
    id,
  );
  const pos = siblings.findIndex((s) => s.id === lessonId);

  // Homework blocks become first-class exercises the first time a lesson opens.
  let exerciseIds: Record<string, string> = {};
  try {
    materializeExercises(lessonId);
    exerciseIds = Object.fromEntries(
      all<{ id: string; block_id: string; idx: number }>(
        'SELECT id, block_id, idx FROM exercises WHERE lesson_id = ?',
        lessonId,
      ).map((r) => [`${r.block_id}:${r.idx}`, r.id]),
    );
  } catch {
    /* exercises are a convenience; never block the lesson */
  }

  // Remember where the learner actually was, not when the course was created.
  try {
    run(
      "INSERT INTO lesson_progress (lesson_id, course_id, visited_at, completed) VALUES (?, ?, ?, 0) ON CONFLICT(lesson_id) DO UPDATE SET visited_at = excluded.visited_at",
      lessonId,
      id,
      now(),
    );
  } catch {
    /* progress is best effort */
  }

  return (
    <LessonReader
      lesson={{
        id: lesson.id,
        courseId: lesson.course_id,
        idx: lesson.idx,
        title: lesson.title,
        objective: lesson.objective,
        kind: lesson.kind,
        status: lesson.status,
        blocks: JSON.parse(lesson.blocks) as Block[],
      }}
      course={{
        id: course.id,
        title: course.title,
        brief: JSON.parse(course.brief) as Brief,
      }}
      prev={pos > 0 ? { id: siblings[pos - 1].id, title: siblings[pos - 1].title } : null}
      next={pos < siblings.length - 1 ? { id: siblings[pos + 1].id, title: siblings[pos + 1].title } : null}
      total={siblings.length}
      exerciseIds={exerciseIds}
    />
  );
}
