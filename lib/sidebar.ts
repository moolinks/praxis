import { all, get } from './db';
import { exerciseCounts } from './exercises';
import { getProfile } from './profile';

export interface SidebarCourse {
  id: string;
  title: string;
  ready: number;
  total: number;
}

export interface SidebarData {
  counts: { todo: number; notes: number; courses: number };
  recent: SidebarCourse[];
  audience: string;
}

/**
 * Everything the sidebar shows. It is loaded per request by both the layout
 * (first paint) and /api/sidebar (after client navigations), because a layout
 * is cached across soft navigations and would otherwise keep showing a course
 * list from before the learner created a course.
 */
export function loadSidebar(): SidebarData {
  let recent: SidebarCourse[] = [];
  let counts = { todo: 0, notes: 0, courses: 0 };
  let audience = '';

  try {
    recent = all<any>(
      `SELECT c.id, c.title,
              (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND l.status = 'ready') AS ready,
              (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS total,
              COALESCE((SELECT MAX(p.visited_at) FROM lesson_progress p WHERE p.course_id = c.id), c.created_at) AS touched
         FROM courses c
        ORDER BY touched DESC
        LIMIT 5`,
    ).map((row: any) => ({
      id: String(row.id),
      title: String(row.title),
      ready: Number(row.ready),
      total: Number(row.total),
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
    /* empty workspace */
  }

  return { counts, recent, audience };
}
