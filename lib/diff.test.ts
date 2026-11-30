import { describe, expect, it } from 'vitest';
import { condense, diffLines, diffStats } from '../lib/diff';

describe('diffLines', () => {
  it('marks unchanged lines as same', () => {
    const lines = diffLines('a\nb\nc', 'a\nb\nc');
    expect(lines.every((l) => l.type === 'same')).toBe(true);
    expect(lines).toHaveLength(3);
  });

  it('detects an insertion', () => {
    const lines = diffLines('a\nc', 'a\nb\nc');
    const stats = diffStats(lines);
    expect(stats.added).toBe(1);
    expect(stats.removed).toBe(0);
    expect(lines.find((l) => l.type === 'add')?.text).toBe('b');
  });

  it('detects a replacement as one del + one add', () => {
    const lines = diffLines('x = 1', 'x = 2');
    const stats = diffStats(lines);
    expect(stats).toEqual({ added: 1, removed: 1 });
  });

  it('keeps line numbers aligned for context lines', () => {
    const lines = diffLines('a\nb', 'a\nb').filter((l) => l.type === 'same');
    expect(lines.map((l) => [l.oldNo, l.newNo])).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });
});

describe('condense', () => {
  it('collapses long unchanged runs into a gap', () => {
    const before = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
    const after = `${before}\nnew line`;
    const lines = condense(diffLines(before, after), 1);
    expect(lines.some((l) => l.type === 'gap')).toBe(true);
    expect(lines.some((l) => l.type === 'add')).toBe(true);
  });
});
