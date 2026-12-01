import Link from 'next/link';
import { Composer } from '@/components/composer';
import { Rich } from '@/components/md';
import { all } from '@/lib/db';
import { listExercises } from '@/lib/exercises';

export const dynamic = 'force-dynamic';

export default function Home() {
  const hour = new Date().getHours();
  const greeting = hour < 6 ? '夜深了' : hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好';

  let courses: any[] = [];
  let pending: any[] = [];
  let notes: any[] = [];

  try {
    courses = all(
      `SELECT c.id, c.title, c.subtitle,
              (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND l.status = 'ready') AS ready,
              (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS total
         FROM courses c ORDER BY COALESCE((SELECT MAX(p.visited_at) FROM lesson_progress p WHERE p.course_id = c.id), c.created_at) DESC LIMIT 3`,
    );
    pending = listExercises({ status: 'todo' }).slice(0, 5);
    notes = all(
      `SELECT n.id, n.content, n.created_at, c.id AS course_id, c.title AS course_title
         FROM notes n JOIN courses c ON c.id = n.course_id
        ORDER BY n.created_at DESC LIMIT 5`,
    );
  } catch {
    /* empty workspace */
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>{greeting}</h1>
        <p>今天想继续研究什么？</p>
      </header>

      <Composer />

      {courses.length ? (
        <section className="dash-section">
          <div className="section-head">
            <h2>继续学习</h2>
            <Link href="/library" className="section-link">
              全部课程 →
            </Link>
          </div>
          <div className="continue-grid">
            {courses.map((c) => (
              <Link key={c.id} href={`/course/${c.id}`} className="continue-card">
                <span className="continue-title">{c.title}</span>
                <span className="continue-sub">{c.subtitle}</span>
                <span className="continue-meta">
                  已生成 {c.ready}/{c.total} 节
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {pending.length ? (
        <section className="dash-section">
          <div className="section-head">
            <h2>需要完成</h2>
            <Link href="/practice" className="section-link">
              全部作业 →
            </Link>
          </div>
          <ul className="todo-list">
            {pending.map((ex) => (
              <li key={ex.id}>
                <Link href={`/practice/${ex.id}`}>
                  <span className={`todo-dot ${ex.status}`} />
                  <span className="todo-title">
                    <Rich text={ex.prompt} />
                  </span>
                  <span className="todo-meta">{ex.lessonTitle}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {notes.length ? (
        <section className="dash-section">
          <div className="section-head">
            <h2>最近笔记</h2>
            <Link href="/notes" className="section-link">
              全部笔记 →
            </Link>
          </div>
          <ul className="note-links">
            {notes.map((n) => (
              <li key={n.id}>
                <Link href={`/notes#${n.id}`}>{n.content.replace(/\n/g, ' ').slice(0, 80)}</Link>
                <span className="dim small">{n.course_title}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!courses.length && !pending.length ? (
        <p className="empty-hint">还没有课程。输入一个主题、粘一段材料，或拖入文档，第一门课就开始了。</p>
      ) : null}
    </div>
  );
}
