import { NextResponse, type NextRequest } from 'next/server';
import { all, now, run, uid } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const courseId = req.nextUrl.searchParams.get('courseId');
  if (!courseId) return NextResponse.json({ error: '缺少 courseId' }, { status: 400 });
  const notes = all<any>(
    'SELECT id, lesson_id, kind, content, created_at FROM notes WHERE course_id = ? ORDER BY created_at',
    courseId,
  );
  return NextResponse.json({
    notes: notes.map((n) => ({
      id: n.id,
      lessonId: n.lesson_id,
      kind: n.kind,
      content: n.content,
      createdAt: n.created_at,
    })),
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { courseId, lessonId, kind = 'mine', content } = body;
  if (!courseId || typeof content !== 'string' || !content.trim()) {
    return NextResponse.json({ error: '缺少内容' }, { status: 400 });
  }
  const id = uid('n_');
  run(
    `INSERT INTO notes (id, course_id, lesson_id, kind, content, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    id,
    courseId,
    lessonId ?? null,
    ['mine', 'insight', 'board'].includes(kind) ? kind : 'mine',
    content.trim(),
    now(),
  );
  return NextResponse.json({ id });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: '缺少 id' }, { status: 400 });
  run('DELETE FROM notes WHERE id = ?', id);
  return NextResponse.json({ ok: true });
}
