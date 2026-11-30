import { NextResponse, type NextRequest } from 'next/server';
import { get, now, run as dbRun, uid } from '@/lib/db';

export const runtime = 'nodejs';

/** Latest scratch file for a lesson (or the course-level one). */
export async function GET(req: NextRequest) {
  const lessonId = req.nextUrl.searchParams.get('lessonId');
  const courseId = req.nextUrl.searchParams.get('courseId');
  const name = req.nextUrl.searchParams.get('name') || 'scratch.py';

  const row =
    lessonId
      ? get<any>(
          'SELECT * FROM code_documents WHERE lesson_id = ? AND name = ? ORDER BY updated_at DESC LIMIT 1',
          lessonId,
          name,
        )
      : get<any>(
          'SELECT * FROM code_documents WHERE course_id = ? AND lesson_id IS NULL AND name = ? ORDER BY updated_at DESC LIMIT 1',
          courseId,
          name,
        );

  return NextResponse.json({
    document: row
      ? { id: row.id, name: row.name, content: row.content, updatedAt: row.updated_at }
      : null,
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const content = typeof body?.content === 'string' ? body.content : null;
  const name = String(body?.name || 'scratch.py');
  if (content === null) return NextResponse.json({ error: '缺少内容' }, { status: 400 });

  const lessonId = body?.lessonId ?? null;
  const courseId = body?.courseId ?? null;

  const existing = lessonId
    ? get<any>(
        'SELECT id FROM code_documents WHERE lesson_id = ? AND name = ? ORDER BY updated_at DESC LIMIT 1',
        lessonId,
        name,
      )
    : get<any>(
        'SELECT id FROM code_documents WHERE course_id = ? AND lesson_id IS NULL AND name = ? ORDER BY updated_at DESC LIMIT 1',
        courseId,
        name,
      );

  const id = existing?.id ?? uid('doc_');
  if (existing) {
    dbRun('UPDATE code_documents SET content = ?, updated_at = ? WHERE id = ?', content, now(), id);
  } else {
    dbRun(
      'INSERT INTO code_documents (id, course_id, lesson_id, name, content, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      courseId,
      lessonId,
      name,
      content,
      now(),
    );
  }

  return NextResponse.json({ id });
}
