import { NextResponse, type NextRequest } from 'next/server';
import { all, get, run } from '@/lib/db';
import type { Brief } from '@/lib/types';

export const runtime = 'nodejs';

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const course = get<any>('SELECT * FROM courses WHERE id = ?', id);
  if (!course) return NextResponse.json({ error: '课程不存在' }, { status: 404 });

  const lessons = all<any>(
    'SELECT id, course_id, idx, title, objective, kind, status FROM lessons WHERE course_id = ? ORDER BY idx',
    id,
  );

  return NextResponse.json({
    id: course.id,
    title: course.title,
    subtitle: course.subtitle,
    sourceKind: course.source_kind,
    audience: course.audience,
    brief: JSON.parse(course.brief) as Brief,
    lessons: lessons.map((l) => ({
      id: l.id,
      idx: l.idx,
      title: l.title,
      objective: l.objective,
      kind: l.kind,
      status: l.status,
    })),
  });
}

/** Move a course into a folder ('' = uncategorized). */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  if (typeof body?.category !== 'string') {
    return NextResponse.json({ error: '缺少 category' }, { status: 400 });
  }
  const category = body.category.trim().slice(0, 40);
  run('UPDATE courses SET category = ? WHERE id = ?', category, id);
  return NextResponse.json({ ok: true, category });
}