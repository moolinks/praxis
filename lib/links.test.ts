import { describe, expect, it } from 'vitest';
import { paths, ROUTES } from './links';

describe('paths', () => {
  it('builds course and lesson URLs from ids', () => {
    expect(paths.course('c_abc')).toBe('/course/c_abc');
    expect(paths.lesson('c_abc', 'ls_1')).toBe('/course/c_abc/ls_1');
  });

  it('builds practice and exercise URLs', () => {
    expect(paths.practice()).toBe('/practice');
    expect(paths.exercise('ex_1')).toBe('/practice/ex_1');
  });

  it('escapes ids instead of trusting them', () => {
    expect(paths.course('a/b')).toBe('/course/a%2Fb');
    expect(paths.exercise('x y')).toBe('/practice/x%20y');
  });

  it('never produces a double slash', () => {
    for (const url of [paths.home(), paths.library(), paths.course('c1'), paths.lesson('c1', 'l1'), paths.notes()]) {
      expect(url.startsWith('//')).toBe(false);
      expect(url.includes('//')).toBe(false);
    }
  });

  it('every generated path matches a route that exists', () => {
    const samples = [
      paths.home(),
      paths.library(),
      paths.practice(),
      paths.exercise('id'),
      paths.course('id'),
      paths.lesson('c', 'l'),
      paths.notes(),
      paths.profile(),
    ];

    for (const url of samples) {
      const matched = ROUTES.some((route) => {
        const pattern = new RegExp('^' + route.replace(/\[[^\]]+\]/g, '[^/]+') + '$');
        return pattern.test(url.split('#')[0]);
      });
      expect(matched, `${url} should match a real route`).toBe(true);
    }
  });

  it('note anchors keep the id', () => {
    expect(paths.noteAnchor('n_1')).toBe('/notes#n_1');
    expect(paths.noteAnchor('n_1').split('#')[0]).toBe(paths.notes());
  });
});
