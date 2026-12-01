import { NextResponse, type NextRequest } from 'next/server';
import { saveDraft } from '@/lib/exercises';

export const runtime = 'nodejs';

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const draft = typeof body?.draft === 'string' ? body.draft : null;
  if (draft === null) return NextResponse.json({ error: '缺少 draft' }, { status: 400 });
  saveDraft(id, draft);
  return NextResponse.json({ ok: true, savedAt: Date.now() });
}
