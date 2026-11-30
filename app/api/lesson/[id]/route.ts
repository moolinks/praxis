import { NextResponse, type NextRequest } from 'next/server';
import { all, get, now, run } from '@/lib/db';
import { buildBlocks } from '@/lib/lesson';
import type { Brief, LessonMeta } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const lesson = get<any>('SELECT * FROM lessons WHERE id = ?', id);
  if (!lesson) return NextResponse.json({ error: '课程节不存在' }, { status: 404 });
  return NextResponse.json({
    id: lesson.id,
    courseId: lesson.course_id,
    idx: lesson.idx,
    title: lesson.title,
    objective: lesson.objective,
    kind: lesson.kind,
    status: lesson.status,
    blocks: JSON.parse(lesson.blocks),
  });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const body = await req.json().catch(() => ({}));
    const lesson = get<any>('SELECT * FROM lessons WHERE id = ?', id);
    if (!lesson) return NextResponse.json({ error: '课程节不存在' }, { status: 404 });

    if (lesson.status === 'ready' && !body?.force) {
      return NextResponse.json({ id, blocks: JSON.parse(lesson.blocks), cached: true });
    }

    const course = get<any>('SELECT * FROM courses WHERE id = ?', lesson.course_id);
    if (!course) return NextResponse.json({ error: '课程不存在' }, { status: 404 });

    const brief = JSON.parse(course.brief) as Brief;
    const previous = all<any>(
      'SELECT title FROM lessons WHERE course_id = ? AND idx < ? ORDER BY idx',
      lesson.course_id,
      lesson.idx,
    ).map((l) => l.title);

    const meta: LessonMeta = {
      id: lesson.id,
      idx: lesson.idx,
      title: lesson.title,
      objective: lesson.objective,
      kind: lesson.kind,
    };

    const blocks = await buildBlocks(brief, meta, previous);
    run('UPDATE lessons SET blocks = ?, status = ? WHERE id = ?', JSON.stringify(blocks), 'ready', id);
    run(
      `INSERT INTO messages (id, lesson_id, role, content, meta, created_at) VALUES (?, ?, 'system', ?, ?, ?)`,
      `m_${id}_${now()}`,
      id,
      '讲义已生成',
      JSON.stringify({ generated: blocks.length }),
      now(),
    );

    return NextResponse.json({ id, blocks, cached: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : '生成讲义失败';
    console.error('[lesson]', message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
