import { NextResponse, type NextRequest } from 'next/server';
import { exerciseCounts, listExercises } from '@/lib/exercises';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const status = req.nextUrl.searchParams.get('status') ?? 'all';
  const courseId = req.nextUrl.searchParams.get('courseId') ?? undefined;
  return NextResponse.json({
    exercises: listExercises({ status, courseId }),
    counts: exerciseCounts(),
  });
}
