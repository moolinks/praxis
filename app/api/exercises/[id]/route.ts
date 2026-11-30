import { NextResponse, type NextRequest } from 'next/server';
import { attemptsFor, getExercise, messagesFor } from '@/lib/exercises';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const exercise = getExercise(id);
  if (!exercise) return NextResponse.json({ error: '作业不存在' }, { status: 404 });
  return NextResponse.json({
    exercise,
    attempts: attemptsFor(id),
    messages: messagesFor(id),
  });
}
