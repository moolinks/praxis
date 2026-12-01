import { type NextRequest } from 'next/server';
import { buildBrief } from '@/lib/brief';
import { now, run, tx, uid } from '@/lib/db';
import { buildOutline } from '@/lib/lesson';
import { sseResponse } from '@/lib/sse';
import type { SourceKind } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 240;

/**
 * Creates a course while reporting real phases.
 *
 * POST /api/course (SSE)
 *   event: phase  {phase, label, progress}
 *   event: done   {id, brief, lessons}
 *   event: error  {message}
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const kind = body?.kind as SourceKind;

  return sseResponse(async (send, signal) => {
    if (!['topic', 'text', 'docs'].includes(kind)) {
      throw new Error('kind 必须是 topic / text / docs');
    }

    send('phase', { phase: 'parse', label: '读懂材料', progress: 12 });

    const brief = await buildBrief(
      {
        kind,
        topic: body.topic,
        text: body.text,
        docs: body.docs,
        instruction: body.instruction,
        audience: body.audience || '想真正理解原理的成年人',
        depth: body.depth || 'intro',
      },
      signal,
    );

    send('phase', { phase: 'brief', label: '拆出概念', progress: 55, brief });

    const lessons = await buildOutline(brief, signal);
    send('phase', { phase: 'outline', label: '生成大纲', progress: 86, lessons });

    const courseId = uid('c_');
    const ts = now();

    tx(() => {
      run(
        `INSERT INTO courses (id, title, subtitle, source_kind, audience, brief, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        courseId,
        brief.title,
        brief.subtitle ?? '',
        kind,
        brief.audience,
        JSON.stringify(brief),
        ts,
      );

      for (const lesson of lessons) {
        run(
          `INSERT INTO lessons (id, course_id, idx, title, objective, kind, blocks, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, '[]', 'pending', ?)`,
          lesson.id,
          courseId,
          lesson.idx,
          lesson.title,
          lesson.objective,
          lesson.kind,
          ts,
        );
      }
    });

    send('phase', { phase: 'done', label: '已保存', progress: 100 });
    send('done', { id: courseId, brief, lessons });
  }, req.signal);
}