/**
 * Every route in the app, in one place. Components import these instead of
 * hand-writing template strings, and tests can assert the shapes.
 */
export const paths = {
  home: () => '/',
  library: () => '/library',
  practice: () => `/practice`,
  exercise: (id: string) => `/practice/${encodeURIComponent(id)}`,
  course: (id: string) => `/course/${encodeURIComponent(id)}`,
  lesson: (courseId: string, lessonId: string) =>
    `/course/${encodeURIComponent(courseId)}/${encodeURIComponent(lessonId)}`,
  notes: () => '/notes',
  noteAnchor: (id: string) => `/notes#${encodeURIComponent(id)}`,
  profile: () => '/profile',
} as const;

/** Paths that actually exist under app/(app). Used as a guard in tests. */
export const ROUTES = [
  '/',
  '/library',
  '/practice',
  '/practice/[id]',
  '/course/[id]',
  '/course/[id]/[lessonId]',
  '/notes',
  '/profile',
];
