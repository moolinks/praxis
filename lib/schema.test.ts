import { describe, expect, it } from 'vitest';
import { BriefSchema, validateBlocks } from './schema';

describe('validateBlocks', () => {
  it('accepts a well-formed lesson', () => {
    const { blocks, problems } = validateBlocks([
      { type: 'goal', text: '说清什么是二分查找' },
      { type: 'predict', prompt: 'mid 会落在哪？', answer: '中间' },
      { type: 'template', rows: [{ q: '存什么', a: '左右指针' }] },
      {
        type: 'code',
        source: 'def f():\n    pass',
        runnable: true,
      },
      {
        type: 'trace',
        columns: ['i', 'state'],
        rows: [[1, 'a']],
        question: '最后一格是什么',
      },
      { type: 'homework', items: [{ kind: 'why', prompt: '为什么' }] },
    ]);
    expect(problems).toEqual([]);
    expect(blocks).toHaveLength(6);
  });

  it('rejects a trace without rows (the case that used to crash rendering)', () => {
    const { blocks, problems } = validateBlocks([{ type: 'trace', columns: ['i'], rows: null }]);
    expect(blocks).toHaveLength(0);
    expect(problems[0]).toMatch(/trace/);
  });

  it('rejects an unknown block type', () => {
    const { problems } = validateBlocks([{ type: 'diagram', text: 'x' }]);
    expect(problems[0]).toMatch(/未知的块类型/);
  });

  it('rejects homework without items', () => {
    const { problems } = validateBlocks([{ type: 'homework', items: [] }]);
    expect(problems).toHaveLength(1);
  });

  it('keeps valid blocks and reports only the broken ones', () => {
    const { blocks, problems } = validateBlocks([
      { type: 'goal', text: 'ok' },
      { type: 'code' },
      { type: 'complexity', text: 'O(log n)' },
    ]);
    expect(blocks).toHaveLength(2);
    expect(problems).toHaveLength(1);
  });
});

describe('BriefSchema', () => {
  const brief = {
    title: '二分查找',
    topic: '二分查找',
    audience: '零基础',
    concepts: [{ name: '区间不变量', why: '决定边界写法' }],
    prerequisites: [],
    misconceptions: [],
    sources: [],
    assessmentIdeas: [],
  };

  it('accepts a minimal brief', () => {
    expect(BriefSchema.safeParse(brief).success).toBe(true);
  });

  it('rejects a brief with no concepts', () => {
    expect(BriefSchema.safeParse({ ...brief, concepts: [] }).success).toBe(false);
  });

  it('rejects a brief with no title', () => {
    expect(BriefSchema.safeParse({ ...brief, title: '' }).success).toBe(false);
  });
});
