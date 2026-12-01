import { uid } from './db';
import { chatJSON } from './llm';
import { lessonSystem, lessonUser, OUTLINE_SYSTEM, outlineUser } from './prompts';
import { buildLearnerContext } from './ai/context';
import { validateBlocks } from './schema';
import type { Block, Brief, LessonMeta } from './types';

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
  const system = lessonSystem();
  const user = lessonUser({ brief, lesson, previous, learner: buildLearnerContext({ task: 'lesson', lessonId: lesson.id }).text });

  const first = await chatJSON<any>(system, user, { temperature: 0.5, maxTokens: 8000, signal });
  let { blocks, problems } = validateBlocks(first?.blocks);

  // One targeted repair: hand the model its own structural errors back.
  if (problems.length) {
    const repairUser = `${user}

上一次输出的这些块结构不合格：
${problems.slice(0, 8).join('\n')}

请只输出修正后的完整 {"blocks":[...]}：保持已有内容与顺序，修好上述结构问题，不要新增解释。`;
    const second = await chatJSON<any>(system, repairUser, { temperature: 0.3, maxTokens: 8000, signal });
    const repaired = validateBlocks(second?.blocks);
    if (repaired.blocks.length >= blocks.length) {
      blocks = repaired.blocks;
      problems = repaired.problems;
    }
  }

  if (!blocks.length) {
    throw new Error(`模型返回的讲义结构不合格：${problems.slice(0, 3).join('；') || '没有可用块'}`);
  }

  const withIds = blocks.map((b) => ({ ...b, id: uid('b_') }) as Block);
  return ensureSkeleton(withIds);
}

/** Used for tutor patches: keep only blocks that pass the schema. */
export function normalizeBlocks(input: unknown): Block[] {
  return validateBlocks(input).blocks.map((b) => ({ ...b, id: uid('b_') }) as Block);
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
