import Link from 'next/link';
import { notFound } from 'next/navigation';
import { all, get } from '@/lib/db';
import type { Brief } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const course = get<any>('SELECT * FROM courses WHERE id = ?', id);
  if (!course) notFound();

  const brief = JSON.parse(course.brief) as Brief;
  const lessons = all<any>(
    'SELECT id, idx, title, objective, kind, status FROM lessons WHERE course_id = ? ORDER BY idx',
    id,
  );

  return (
    <main className="wrap" style={{ maxWidth: 860 }}>
      <div className="crumbs" style={{ marginBottom: 18 }}>
        <Link href="/">praxis</Link>
        <span>/</span>
        <span className="cur">课程</span>
      </div>

      <header className="course-head">
        <p className="kicker">{sourceLabel(course.source_kind)} · {lessons.length} 节</p>
        <h1 className="course-title">{brief.title}</h1>
        <p className="course-sub">{brief.subtitle}</p>

        <div style={{ display: 'flex', gap: 14, fontSize: 12.5, color: 'var(--dim)' }}>
          <span>学生：{brief.audience}</span>
          <span>·</span>
          <span>{lessons.filter((l) => l.status === 'ready').length} 节已生成</span>
        </div>

        <div className="meta-grid">
          {brief.prerequisites.length ? (
            <div className="meta-cell">
              <h4>前置</h4>
              <ul>
                {brief.prerequisites.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {brief.concepts.length ? (
            <div className="meta-cell">
              <h4>概念地图</h4>
              <ul>
                {brief.concepts.map((c, i) => (
                  <li key={i}>
                    {c.name}
                    {c.confidence === 'low' ? <span className="dim"> (存疑)</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {brief.misconceptions.length ? (
            <div className="meta-cell">
              <h4>常见误区</h4>
              <ul>
                {brief.misconceptions.map((m, i) => (
                  <li key={i}>{m.wrong}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {brief.conflicts?.length ? (
            <div className="meta-cell">
              <h4>材料冲突</h4>
              <ul>
                {brief.conflicts.map((c, i) => (
                  <li key={i}>
                    {c.a} ↔ {c.b}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </header>

      <p className="kicker">课程</p>
      <div className="lessons">
        {lessons.map((l) => (
          <Link key={l.id} href={`/course/${id}/${l.id}`} className="lesson-row">
            <span className="lesson-idx">L{l.idx + 1}</span>
            <span style={{ flex: 1 }}>
              <span className="lesson-name">{l.title}</span>
              <br />
              <span className="lesson-obj">{l.objective}</span>
            </span>
            <span className="dim small">{l.status === 'ready' ? '已生成' : '待生成'}</span>
          </Link>
        ))}
      </div>

      {brief.sources.length ? (
        <section style={{ marginTop: 48 }}>
          <p className="kicker">材料</p>
          <ul style={{ fontSize: 13, color: 'var(--muted)', paddingLeft: 18 }}>
            {brief.sources.map((s) => (
              <li key={s.id}>
                {s.title}
                {s.quote ? <span className="dim"> — “{s.quote}”</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

function sourceLabel(kind: string) {
  return { topic: '主题', text: '文本', docs: '文档' }[kind] ?? kind;
}

function depthLabel(depth: string) {
  return { intro: '零基础', working: '有基础', deep: '想深入' }[depth] ?? depth;
}
