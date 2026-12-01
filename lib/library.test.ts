import { describe, expect, it } from 'vitest';
import { existingCategories, groupByCategory, UNCATEGORIZED, type CourseCard } from './library';

function course(id: string, title: string, category = ''): CourseCard {
  return {
    id,
    title,
    subtitle: '',
    category,
    sourceKind: 'topic',
    ready: 0,
    total: 0,
    exercises: 0,
    mastered: 0,
  };
}

describe('groupByCategory', () => {
  it('puts courses with the same category under one folder', () => {
    const groups = groupByCategory([
      course('a', '并查集', '算法'),
      course('b', '双指针', '算法'),
      course('c', '推荐系统', '机器学习'),
    ]);
    expect(groups.map((g) => g.name)).toEqual(['机器学习', '算法']);
    expect(groups.find((g) => g.name === '算法')?.courses.map((c) => c.id)).toEqual(['b', 'a'].sort());
  });

  it('keeps uncategorized last, even if it sorts first alphabetically', () => {
    const groups = groupByCategory([course('a', '散的'), course('b', '有类', 'Zeta')]);
    expect(groups.at(-1)?.name).toBe(UNCATEGORIZED);
  });

  it('treats blank and whitespace categories as uncategorized', () => {
    const groups = groupByCategory([course('a', 'x', ''), course('b', 'y', '   ')]);
    expect(groups).toHaveLength(1);
    expect(groups[0].name).toBe(UNCATEGORIZED);
    expect(groups[0].courses).toHaveLength(2);
  });

  it('sorts within a folder by title', () => {
    const groups = groupByCategory([course('a', 'Z 题', '算法'), course('b', 'A 题', '算法')]);
    expect(groups[0].courses.map((c) => c.title)).toEqual(['A 题', 'Z 题']);
  });

  it('never returns empty groups', () => {
    expect(groupByCategory([])).toEqual([]);
  });
});

describe('existingCategories', () => {
  it('dedupes, trims and drops blanks', () => {
    const cats = existingCategories([course('a', 'x', '算法'), course('b', 'y', '算法 '), course('c', 'z', '')]);
    expect(cats).toEqual(['算法']);
  });
});
