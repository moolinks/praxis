export interface CourseCard {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  sourceKind: string;
  ready: number;
  total: number;
  exercises: number;
  mastered: number;
}

export interface CategoryGroup {
  name: string;
  courses: CourseCard[];
}

export const UNCATEGORIZED = '未分类';

/**
 * Groups the library into folders. Named categories come first (by name),
 * 未分类 always last, and an empty group is never rendered.
 */
export function groupByCategory(courses: CourseCard[]): CategoryGroup[] {
  const map = new Map<string, CourseCard[]>();

  for (const course of courses) {
    const name = (course.category || '').trim() || UNCATEGORIZED;
    const list = map.get(name) ?? [];
    list.push(course);
    map.set(name, list);
  }

  return [...map.entries()]
    .map(([name, list]) => ({
      name,
      courses: [...list].sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN')),
    }))
    .sort((a, b) => {
      if (a.name === UNCATEGORIZED) return 1;
      if (b.name === UNCATEGORIZED) return -1;
      return a.name.localeCompare(b.name, 'zh-Hans-CN');
    });
}

/** Distinct categories already in use, for the picker's suggestions. */
export function existingCategories(courses: CourseCard[]): string[] {
  return [...new Set(courses.map((c) => (c.category || '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'zh-Hans-CN'),
  );
}
