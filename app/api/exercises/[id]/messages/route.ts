import { NextResponse, type NextRequest } from 'next/server';
import { replyToExercise } from '@/lib/exercises';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const question = String(body?.content ?? '').trim();
  if (!question) return NextResponse.json({ error: '说点什么' }, { status: 400 });

  try {
    return NextResponse.json(await replyToExercise(id, question.slice(0, 4000)));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '导师调用失败' },
      { status: 502 },
    );
  }
}
