import { NextResponse, type NextRequest } from 'next/server';
import { cancelRun, getRun } from '@/lib/execution/run-manager';

export const runtime = 'nodejs';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const snapshot = getRun(id);
  if (!snapshot) return NextResponse.json({ error: '运行不存在' }, { status: 404 });
  return NextResponse.json(snapshot);
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const cancelled = cancelRun(id);
  if (!cancelled) {
    return NextResponse.json({ error: '任务已结束或不存在' }, { status: 409 });
  }
  return NextResponse.json({ ok: true, status: 'cancelled' });
}
