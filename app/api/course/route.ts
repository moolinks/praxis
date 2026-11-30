import { NextResponse, type NextRequest } from 'next/server';
import { buildBrief } from '@/lib/brief';
import { now, run, uid } from '@/lib/db';
import { buildOutline } from '@/lib/lesson';
import type { SourceKind } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 180;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const kind = body?.kind as SourceKind;
    if (!['topic', 'text', 'docs'].includes(kind)) {
      return NextResponse.json({ error: 'kind 必须是 topic / text / docs' }, { status: 400 });
    }

    const brief = await buildBrief({
      kind,
      topic: body.topic,
      text: body.text,
      docs: body.docs,
      audience: body.audience || '想真正理解原理的成年人',
      depth: body.depth || 'intro',
    });

    const lessons = await buildOutline(brief);
    const courseId = uid('c_');
    const ts = now();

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

    return NextResponse.json({ id: courseId, brief, lessons });
  } catch (error) {
    const message = error instanceof Error ? error.message : '创建课程失败';
    console.error('[course]', message);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
