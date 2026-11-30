import { describe, expect, it } from 'vitest';
import { classifyInput } from './classify';

describe('classifyInput', () => {
  it('treats a short phrase as a topic', () => {
    const r = classifyInput({ text: '并查集为什么能做路径压缩', fileCount: 0 });
    expect(r.kind).toBe('topic');
    expect(r.confidence).toBeGreaterThan(0.5);
  });

  it('treats attachments as documents regardless of text', () => {
    const r = classifyInput({ text: '比较这两篇', fileCount: 2 });
    expect(r.kind).toBe('docs');
  });

  it('detects a citation-heavy paste as source material', () => {
    const r = classifyInput({
      text: '本文参考 [1] 与 [2]，https://arxiv.org/abs/1234 提出了新的方法。',
      fileCount: 0,
    });
    expect(r.kind).toBe('text');
  });

  it('detects a markdown heading as material', () => {
    const r = classifyInput({ text: '# 第三章 二分查找\n\n本节讨论……', fileCount: 0 });
    expect(r.kind).toBe('text');
  });

  it('treats a long multi-paragraph text as material', () => {
    const para = '二分查找的关键在于区间不变量。'.repeat(20);
    const r = classifyInput({ text: `${para}\n\n${para}\n\n${para}`, fileCount: 0 });
    expect(r.kind).toBe('text');
  });

  it('returns topic with zero confidence for empty input', () => {
    expect(classifyInput({ text: '   ', fileCount: 0 }).confidence).toBe(0);
  });
});
