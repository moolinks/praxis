import Link from 'next/link';
import { Rich } from '@/components/md';
import { exerciseCounts, listExercises } from '@/lib/exercises';

export const dynamic = 'force-dynamic';

const FILTERS = [
  { key: 'todo', label: '待完成' },
  { key: 'submitted', label: '已提交' },
  { key: 'mastered', label: '已掌握' },
  { key: 'all', label: '全部' },
];

export default async function PracticePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status = 'todo' } = await searchParams;

  let exercises: any[] = [];
  let counts = { all: 0, todo: 0, submitted: 0, mastered: 0 };
  try {
    exercises = listExercises({ status });
    counts = exerciseCounts();
  } catch {
    /* first run */
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>作业与练习</h1>
        <p>
          共 {counts.all} 题 · 待完成 {counts.todo} · 已掌握 {counts.mastered}
        </p>
      </header>

      <div className="filters">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/practice?status=${f.key}`}
            className={`filter ${status === f.key ? 'on' : ''}`}
          >
            {f.label}
            <span className="filter-count">
              {f.key === 'all' ? counts.all : (counts as any)[f.key] ?? 0}
            </span>
          </Link>
        ))}
      </div>

      {!exercises.length ? (
        <p className="empty-hint">
          {status === 'todo'
            ? '没有待完成的题。打开一节课，讲义末尾的作业会自动出现在这里。'
            : '这个分类下还没有内容。'}
        </p>
      ) : (
        <ul className="practice-list">
          {exercises.map((ex) => (
            <li key={ex.id}>
              <Link href={`/practice/${ex.id}`} className="practice-row">
                <span className={`status-pill ${ex.status}`}>{statusLabel(ex.status)}</span>
                <span className="practice-body">
                  <span className="practice-title">
                    <Rich text={ex.prompt} />
                  </span>
                  <span className="practice-meta">
                    {ex.courseTitle} · {ex.lessonTitle} ·{' '}
                    {({ why: '理解题', trace: '手推题', variant: '变形题', code: '编程题', math: '推导题' } as any)[
                      ex.type
                    ] ?? ex.type}
                  </span>
                </span>
                <span className="practice-arrow">→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function statusLabel(status: string) {
  return (
    { not_started: '未开始', in_progress: '进行中', submitted: '已提交', mastered: '已掌握' }[status] ??
    status
  );
}
