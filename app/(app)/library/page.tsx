import Link from 'next/link';
import { all } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default function LibraryPage() {
  let courses: any[] = [];
  try {
    courses = all(
      `SELECT c.id, c.title, c.subtitle, c.source_kind, c.audience, c.created_at,
              (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND l.status = 'ready') AS ready,
              (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS total,
              (SELECT COUNT(*) FROM exercises e WHERE e.course_id = c.id) AS exercises,
              (SELECT COUNT(*) FROM exercises e WHERE e.course_id = c.id AND e.status = 'mastered') AS mastered
         FROM courses c ORDER BY c.created_at DESC`,
    );
  } catch {
    courses = [];
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>课程库</h1>
        <p>{courses.length} 门课程 · 按创建时间</p>
      </header>

      {!courses.length ? (
        <p className="empty-hint">
          还没有课程。<Link href="/">回首页</Link>输入一个主题就开始了。
        </p>
      ) : (
        <div className="library-grid">
          {courses.map((c) => (
            <Link key={c.id} href={`/course/${c.id}`} className="library-card">
              <span className="library-kind">{sourceLabel(c.source_kind)}</span>
              <span className="library-title">{c.title}</span>
              <span className="library-sub">{c.subtitle}</span>
              <span className="library-meta">
                {c.ready}/{c.total} 节
                {c.exercises ? ` · 作业 ${c.mastered}/${c.exercises} 掌握` : ''}
              </span>
              <span className="library-bar">
                <i style={{ width: `${c.total ? Math.round((c.ready / c.total) * 100) : 0}%` }} />
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function sourceLabel(kind: string) {
  return { topic: '主题', text: '文本', docs: '文档' }[kind] ?? kind;
}
