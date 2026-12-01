import Link from 'next/link';
import { CategoryPicker } from '@/components/library/category-picker';
import { all } from '@/lib/db';
import { paths } from '@/lib/links';
import { existingCategories, groupByCategory, type CourseCard } from '@/lib/library';

export const dynamic = 'force-dynamic';

export default function LibraryPage() {
  let courses: CourseCard[] = [];
  try {
    courses = all<any>(
      `SELECT c.id, c.title, c.subtitle, c.category, c.source_kind,
              (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND l.status = 'ready') AS ready,
              (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS total,
              (SELECT COUNT(*) FROM exercises e WHERE e.course_id = c.id AND e.archived = 0) AS exercises,
              (SELECT COUNT(*) FROM exercises e WHERE e.course_id = c.id AND e.status = 'mastered') AS mastered
         FROM courses c
        ORDER BY c.created_at DESC`,
    ).map((row: any) => ({
      id: String(row.id),
      title: String(row.title),
      subtitle: String(row.subtitle ?? ''),
      category: String(row.category ?? ''),
      sourceKind: String(row.source_kind ?? ''),
      ready: Number(row.ready),
      total: Number(row.total),
      exercises: Number(row.exercises),
      mastered: Number(row.mastered),
    }));
  } catch {
    courses = [];
  }

  const groups = groupByCategory(courses);
  const suggestions = existingCategories(courses);

  return (
    <div className="page">
      <header className="page-head">
        <h1>课程库</h1>
        <p>
          {courses.length} 门课程 · {groups.length} 个分类 · 点课程卡上的分类名可以改名或移动
        </p>
      </header>

      {!courses.length ? (
        <p className="empty-hint">
          还没有课程。<Link href={paths.home()}>回首页</Link>输入一个主题就开始了。
        </p>
      ) : (
        <div className="library-groups">
          {groups.map((group) => (
            <section key={group.name} className="library-group">
              <div className="section-head">
                <h2>
                  {group.name}
                  <span className="group-count">{group.courses.length}</span>
                </h2>
              </div>

              <div className="library-grid">
                {group.courses.map((c) => (
                  <article key={c.id} className="library-card">
                    <Link href={paths.course(c.id)} className="library-link">
                      <span className="library-kind">{sourceLabel(c.sourceKind)}</span>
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
                    <div className="library-foot">
                      <CategoryPicker courseId={c.id} category={c.category} suggestions={suggestions} />
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function sourceLabel(kind: string) {
  return { topic: '主题', text: '文本', docs: '文档' }[kind] ?? kind;
}
