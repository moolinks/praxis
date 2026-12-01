import { chatJSON } from './llm';
import {
  briefDocsUser,
  briefSystem,
  briefTextUser,
  briefTopicUser,
} from './prompts';
import { buildLearnerContext } from './ai/context';
import { BriefSchema } from './schema';
import type { Brief, SourceKind } from './types';

export interface BriefInput {
  kind: SourceKind;
  topic?: string;
  text?: string;
  docs?: { title: string; text: string }[];
  /** What the learner typed, kept even when documents are attached. */
  instruction?: string;
  audience: string;
  depth: 'intro' | 'working' | 'deep';
}

const DEPTH_LABEL = {
  intro: '零基础（不要默认我懂任何前置概念）',
  working: '有基础（会写代码，但没系统学过这个主题）',
  deep: '想深入（要原理级理解，能推导）',
};

export async function buildBrief(input: BriefInput, signal?: AbortSignal): Promise<Brief> {
  const audience = `${input.audience}（${DEPTH_LABEL[input.depth]}）`;

  const learner = buildLearnerContext({ task: 'course' }).text;

  let user: string;
  if (input.kind === 'topic') {
    if (!input.topic?.trim()) throw new Error('请输入一个主题');
    user = briefTopicUser({ topic: input.topic.trim(), audience, depth: input.depth, learner });
  } else if (input.kind === 'text') {
    if (!input.text?.trim() || input.text.trim().length < 30) {
      throw new Error('请粘贴至少 30 个字的文本');
    }
    user = briefTextUser({ text: input.text.trim(), audience, depth: input.depth, learner });
  } else {
    if (!input.docs?.length) throw new Error('请至少上传一份文档');
    user = briefDocsUser({
      docs: input.docs,
      instruction: input.instruction,
      audience,
      depth: input.depth,
      learner,
    });
  }

  const raw = await chatJSON<any>(briefSystem(), user, { temperature: 0.35, signal });
  const brief = normalizeBrief(raw, input);

  const check = BriefSchema.safeParse(brief);
  if (!check.success) {
    const issue = check.error.issues[0];
    throw new Error(`课程简报结构不合格：${issue?.path.join('.') || 'brief'} — ${issue?.message}`);
  }
  return brief;
}

function normalizeBrief(raw: any, input: BriefInput): Brief {
  const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v.trim() : fallback);
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);

  const concepts = arr(raw?.concepts)
    .map((c: any) => ({
      name: str(c?.name),
      why: str(c?.why),
      confidence: c?.confidence === 'low' ? ('low' as const) : ('high' as const),
    }))
    .filter((c: any) => c.name);

  if (!concepts.length) throw new Error('模型没有给出可用概念，换个描述再试一次');

  const brief: Brief = {
    title: str(raw?.title) || str(input.topic) || '未命名课程',
    subtitle: str(raw?.subtitle),
    topic: str(raw?.topic) || str(input.topic) || str(raw?.title),
    audience: str(raw?.audience) || input.audience,
    depth: (['intro', 'working', 'deep'] as const).includes(raw?.depth) ? raw.depth : input.depth,
    prerequisites: arr(raw?.prerequisites).map((p: unknown) => str(p)).filter(Boolean).slice(0, 6),
    concepts,
    misconceptions: arr(raw?.misconceptions)
      .map((m: any) => ({ wrong: str(m?.wrong), why: str(m?.why) }))
      .filter((m: any) => m.wrong && m.why)
      .slice(0, 6),
    sources: arr(raw?.sources)
      .map((s: any, i: number) => ({
        id: str(s?.id) || `s${i + 1}`,
        title: str(s?.title),
        quote: str(s?.quote),
      }))
      .filter((s: any) => s.title || s.quote)
      .slice(0, 12),
    conflicts: arr(raw?.conflicts)
      .map((c: any) => ({ a: str(c?.a), b: str(c?.b), why: str(c?.why) }))
      .filter((c: any) => c.a && c.b),
    assessmentIdeas: arr(raw?.assessmentIdeas).map((a: unknown) => str(a)).filter(Boolean).slice(0, 6),
  };

  if (!brief.subtitle) {
    brief.subtitle = `学完能独立解释「${brief.concepts[0].name}」并动手用起来`;
  }
  return brief;
}
