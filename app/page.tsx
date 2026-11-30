import Link from 'next/link';
import { Composer } from '@/components/composer';
import { all } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default function Home() {
  let courses: any[] = [];
  try {
    courses = all('SELECT id, title, subtitle, source_kind, created_at FROM courses ORDER BY created_at DESC LIMIT 8');
  } catch {
    courses = [];
  }

  return (
    <main className="wrap">
      <h1 className="brand">
        pra<span>xis</span>
      </h1>
      <p className="tagline">
        一个主题、一段文字、几份文档 —— 变成一门按教学法拆过的课：目标 → 类比 → 暴力解 → 推导 → 模板 → 代码 → 手推 → 作业。
      </p>

      <Composer />

      {courses.length ? (
        <section style={{ marginTop: 64 }}>
          <p className="kicker">继续学习</p>
          <div className="lessons" style={{ marginTop: 10 }}>
            {courses.map((c) => (
              <Link key={c.id} href={`/course/${c.id}`} className="lesson-row">
                <span className="lesson-idx">{sourceLabel(c.source_kind)}</span>
                <span>
                  <span className="lesson-name">{c.title}</span>
                  <br />
                  <span className="lesson-obj">{c.subtitle}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <footer style={{ marginTop: 72, color: 'var(--dim)', fontSize: 12 }}>
        本地运行 · 课程存在 <code style={{ fontFamily: 'var(--mono)' }}>data/app.db</code> · 模型走 DeepSeek
      </footer>
    </main>
  );
}

function sourceLabel(kind: string) {
  return { topic: '主题', text: '文本', docs: '文档' }[kind] ?? kind;
}
