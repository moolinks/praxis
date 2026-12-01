import Link from 'next/link';
import { Md } from '@/components/md';
import { all } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default function NotesPage() {
  let notes: any[] = [];
  try {
    notes = all(
      `SELECT n.id, n.content, n.kind, n.created_at, n.lesson_id,
              c.id AS course_id, c.title AS course_title, l.title AS lesson_title
         FROM notes n
         JOIN courses c ON c.id = n.course_id
         LEFT JOIN lessons l ON l.id = n.lesson_id
        ORDER BY n.created_at DESC`,
    );
  } catch {
    notes = [];
  }

  const groups = new Map<string, { title: string; courseId: string; items: any[] }>();
  for (const n of notes) {
    const key = n.course_id;
    if (!groups.has(key)) groups.set(key, { title: n.course_title, courseId: key, items: [] });
    groups.get(key)!.items.push(n);
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>笔记</h1>
        <p>{notes.length} 条 · 按课程分组，按时间倒序</p>
      </header>

      {!notes.length ? (
        <p className="empty-hint">还没有笔记。在讲义右侧点「笔记」就能记，导出讲义时会一并带上。</p>
      ) : (
        <div className="notes-groups">
          {[...groups.values()].map((group) => (
            <section key={group.courseId} className="notes-group">
              <div className="section-head">
                <h2>
                  <Link href={`/course/${group.courseId}`}>{group.title}</Link>
                </h2>
                <span className="dim small">{group.items.length} 条</span>
              </div>
              <ul>
                {group.items.map((n) => (
                  <li key={n.id} id={n.id} className="note-line">
                    <div className="note-line-md">
                      <Md>{n.content}</Md>
                    </div>
                    <span className="dim small">
                      {n.lesson_title ? (
                        <Link href={`/course/${group.courseId}/${n.lesson_id}`}>{n.lesson_title}</Link>
                      ) : (
                        '课程级'
                      )}
                      {' · '}
                      {new Date(n.created_at).toLocaleDateString('zh-CN')}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
