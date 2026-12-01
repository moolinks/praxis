import { NextResponse, type NextRequest } from 'next/server';
import { all, get, now, run } from '@/lib/db';
import { syncExercises } from '@/lib/exercises';
import { buildBlocks } from '@/lib/lesson';
import { sseResponse } from '@/lib/sse';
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

/**
 * Generates one lesson's blocks, streaming real phases.
 *
 * POST /api/lesson/:id (SSE)
 *   event: phase {phase, label, progress}
 *   event: done  {id, blocks, cached}
 *   event: error {message}
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));

  return sseResponse(async (send, signal) => {
    const lesson = get<any>('SELECT * FROM lessons WHERE id = ?', id);
    if (!lesson) throw new Error('课程节不存在');

    if (lesson.status === 'ready' && !body?.force) {
      const cachedIds = syncExercises(id).ids;
      send('done', { id, blocks: JSON.parse(lesson.blocks), cached: true, exerciseIds: cachedIds });
      return;
    }

    const course = get<any>('SELECT * FROM courses WHERE id = ?', lesson.course_id);
    if (!course) throw new Error('课程不存在');

    send('phase', { phase: 'read', label: '读课程简报', progress: 10 });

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

    send('phase', { phase: 'draft', label: '写讲义块', progress: 35 });
    const blocks = await buildBlocks(brief, meta, previous, signal);

    send('phase', { phase: 'validate', label: '校验结构', progress: 88 });

    run('UPDATE lessons SET blocks = ?, status = ? WHERE id = ?', JSON.stringify(blocks), 'ready', id);
    run(
      `INSERT INTO messages (id, lesson_id, role, content, meta, created_at) VALUES (?, ?, 'system', ?, ?, ?)`,
      `m_${id}_${now()}`,
      id,
      '讲义已生成',
      JSON.stringify({ generated: blocks.length }),
      now(),
    );

    // Homework blocks become exercises immediately, so the practice centre and
    // the in-lesson links agree with the lesson the moment it is generated.
    const { ids } = syncExercises(id);
    send('done', { id, blocks, cached: false, exerciseIds: ids });
  }, req.signal);
}
