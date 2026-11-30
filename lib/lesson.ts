import { uid } from './db';
import { chatJSON } from './llm';
import { lessonSystem, lessonUser, OUTLINE_SYSTEM, outlineUser } from './prompts';
import type { Block, BlockType, Brief, LessonMeta } from './types';

const BLOCK_TYPES = new Set<BlockType>([
  'goal',
  'analogy',
  'problem',
  'bruteforce',
  'derive',
  'predict',
  'template',
  'code',
  'trace',
  'viz',
  'complexity',
  'pitfall',
  'homework',
  'note',
]);

const LESSON_KINDS = new Set(['concept', 'algorithm', 'problem', 'paper']);

export async function buildOutline(brief: Brief, signal?: AbortSignal): Promise<LessonMeta[]> {
  const raw = await chatJSON<any>(OUTLINE_SYSTEM, outlineUser(brief), { temperature: 0.4, signal });
  const list = Array.isArray(raw?.lessons) ? raw.lessons : [];

  const lessons: LessonMeta[] = list.slice(0, 8).map((l: any, i: number) => ({
    id: uid('ls_'),
    idx: i,
    title: String(l?.title || `第 ${i + 1} 课`).slice(0, 40),
    objective: String(l?.objective || '').slice(0, 120),
    kind: LESSON_KINDS.has(l?.kind) ? l.kind : 'concept',
  }));

  if (!lessons.length) throw new Error('模型没有拆出课程大纲，请重试');
  if (lessons[0].kind === 'problem' && lessons.length > 1) lessons[0].kind = 'concept';
  return lessons;
}

export async function buildBlocks(
  brief: Brief,
  lesson: LessonMeta,
  previous: string[],
  signal?: AbortSignal,
): Promise<Block[]> {
  const raw = await chatJSON<any>(
    lessonSystem(),
    lessonUser({ brief, lesson, previous }),
    { temperature: 0.5, maxTokens: 8000, signal },
  );
  const blocks = normalizeBlocks(raw?.blocks);
  if (!blocks.length) throw new Error('模型没有返回可用讲义，请重试');
  return ensureSkeleton(blocks);
}

export function normalizeBlocks(input: unknown): Block[] {
  const arr = Array.isArray(input) ? input : [];
  const out: Block[] = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== 'object') continue;
    const type = (raw as any).type as BlockType;
    if (!BLOCK_TYPES.has(type)) continue;
    const block = { ...(raw as Record<string, unknown>), type, id: uid('b_') } as Block;
    out.push(block);
  }
  return out;
}

/** A lesson must at least open with a goal and close with homework; fill gaps. */
function ensureSkeleton(blocks: Block[]): Block[] {
  const out = [...blocks];
  if (out[0]?.type !== 'goal') {
    out.unshift({ id: uid('b_'), type: 'goal', text: '本课目标：理解这个概念并能手推一遍' });
  }
  if (!out.some((b) => b.type === 'homework')) {
    out.push({
      id: uid('b_'),
      type: 'homework',
      items: [
        { kind: 'why', prompt: '用一句话解释这一课的核心思想。' },
        { kind: 'variant', prompt: '把本课的方法用到另一个相似场景，写出你会怎么改。' },
      ],
    });
  }
  return out;
}
