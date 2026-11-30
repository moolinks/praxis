import { Sidebar } from '@/components/shell/sidebar';
import { all, get } from '@/lib/db';
import { exerciseCounts } from '@/lib/exercises';
import { getProfile } from '@/lib/profile';

export const dynamic = 'force-dynamic';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  let recent: any[] = [];
  let counts = { todo: 0, notes: 0, courses: 0 };
  let audience = '';

  try {
    // node:sqlite rows have a null prototype; React only forwards plain objects
    // to client components, so map them explicitly.
    recent = all(
      `SELECT c.id, c.title,
              (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND l.status = 'ready') AS ready,
              (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS total
         FROM courses c ORDER BY c.created_at DESC LIMIT 4`,
    ).map((r: any) => ({
      id: String(r.id),
      title: String(r.title),
      ready: Number(r.ready),
      total: Number(r.total),
    }));
    const ex = exerciseCounts();
    counts = {
      todo: ex.todo,
      notes: get<{ n: number }>('SELECT COUNT(*) AS n FROM notes')?.n ?? 0,
      courses: get<{ n: number }>('SELECT COUNT(*) AS n FROM courses')?.n ?? 0,
    };
    const profile = getProfile();
    audience = [profile.depth, profile.language].filter(Boolean).join(' · ');
  } catch {
    /* first run: tables may still be empty */
  }

  return (
    <div className="shell">
      <Sidebar counts={counts} recent={recent} audience={audience} />
      <main className="shell-main">{children}</main>
    </div>
  );
}
