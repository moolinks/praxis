import { NextResponse, type NextRequest } from 'next/server';
import { attemptsFor, submitAttempt } from '@/lib/exercises';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return NextResponse.json({ attempts: attemptsFor(id) });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const answer = String(body?.answer ?? '').trim();
  if (answer.length < 2) return NextResponse.json({ error: '先写点什么再提交' }, { status: 400 });
  if (answer.length > 20000) return NextResponse.json({ error: '答案太长了' }, { status: 400 });

  try {
    const evidence = body?.evidence && typeof body.evidence === 'object' ? body.evidence : undefined;
    const result = await submitAttempt(id, answer, evidence);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '批改失败' },
      { status: 502 },
    );
  }
}
