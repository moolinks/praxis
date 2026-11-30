import { notFound } from 'next/navigation';
import { ExerciseView } from '@/components/exercise/exercise-view';
import { attemptsFor, getExercise, messagesFor } from '@/lib/exercises';

export const dynamic = 'force-dynamic';

export default async function ExercisePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const exercise = getExercise(id);
  if (!exercise) notFound();

  return (
    <div className="page narrow">
      <ExerciseView exercise={exercise} attempts={attemptsFor(id)} messages={messagesFor(id)} />
    </div>
  );
}
