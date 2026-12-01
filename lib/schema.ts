import { z } from 'zod';

export const BLOCK_TYPES = [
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
] as const;

export type BlockTypeName = (typeof BLOCK_TYPES)[number];

const base = z.object({ type: z.enum(BLOCK_TYPES), id: z.string().optional() }).passthrough();

export const VizSchema = z
  .object({
    kind: z.enum(['bars', 'line', 'matrix', 'graph', 'steps']),
    title: z.string().optional(),
    data: z.unknown(),
  })
  .passthrough();

const schemaFromType: Record<BlockTypeName, z.ZodTypeAny> = {
  goal: base.extend({ text: z.string().min(1) }),
  analogy: base.extend({ text: z.string().min(1), viz: VizSchema.optional() }),
  problem: base.extend({ text: z.string().min(1), code: z.string().optional() }),
  bruteforce: base.extend({ text: z.string().min(1), code: z.string().optional(), waste: z.string().optional() }),
  derive: base.extend({
    steps: z.array(z.object({ title: z.string().min(1), text: z.string().optional(), why: z.string().optional() }).passthrough()).min(1),
  }),
  predict: base.extend({ prompt: z.string().min(1), answer: z.string().min(1), hint: z.string().optional() }),
  template: base.extend({
    rows: z.array(z.object({ q: z.string().min(1), a: z.string().min(1) }).passthrough()).min(1),
    title: z.string().optional(),
  }),
  code: base.extend({ source: z.string().min(1), lang: z.string().optional(), caption: z.string().optional(), runnable: z.boolean().optional() }),
  trace: base.extend({
    columns: z.array(z.string()).min(1),
    rows: z.array(z.array(z.unknown())).min(1),
    title: z.string().optional(),
    question: z.string().optional(),
  }),
  viz: base.extend({ spec: VizSchema }),
  complexity: base.extend({ text: z.string().min(1) }),
  pitfall: base.extend({
    items: z.array(z.object({ wrong: z.string().min(1), right: z.string().min(1), why: z.string().optional() }).passthrough()).min(1),
  }),
  homework: base.extend({
    items: z
      .array(
        z
          .object({
            kind: z.enum(['trace', 'why', 'variant', 'code', 'math']),
            prompt: z.string().min(1),
            hint: z.string().optional(),
            starter: z.string().optional(),
            tests: z.array(z.record(z.string(), z.unknown())).optional(),
          })
          .passthrough(),
      )
      .min(1),
  }),
  note: base.extend({ text: z.string().min(1) }),
};

export interface BlockValidation {
  blocks: Record<string, unknown>[];
  problems: string[];
}

/**
 * Validates the model's block array. Valid blocks pass through untouched,
 * invalid ones are reported (type + first error path) so the caller can ask
 * the model for a targeted repair instead of rendering a broken lesson.
 */
export function validateBlocks(input: unknown): BlockValidation {
  const blocks: Record<string, unknown>[] = [];
  const problems: string[] = [];
  const list = Array.isArray(input) ? input : [];

  list.forEach((raw, index) => {
    const parsedBase = base.safeParse(raw);
    if (!parsedBase.success) {
      problems.push(`#${index + 1}: 未知的块类型或缺少 type`);
      return;
    }
    const type = parsedBase.data.type;
    const schema = schemaFromType[type];
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      problems.push(`#${index + 1} (${type}): ${issue.path.join('.') || '结构'} — ${issue.message}`);
      return;
    }
    blocks.push(parsed.data as Record<string, unknown>);
  });

  return { blocks, problems };
}

/** The brief is smaller; one schema covers every input kind. */
export const BriefSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().optional(),
  topic: z.string().min(1),
  audience: z.string().min(1),
  depth: z.enum(['intro', 'working', 'deep']).optional(),
  prerequisites: z.array(z.string()).default([]),
  concepts: z.array(z.object({ name: z.string().min(1), why: z.string().optional(), confidence: z.enum(['high', 'low']).optional() }).passthrough()).min(1),
  misconceptions: z.array(z.object({ wrong: z.string().min(1), why: z.string().optional() }).passthrough()).default([]),
  sources: z.array(z.object({ id: z.string().optional(), title: z.string().optional(), quote: z.string().optional() }).passthrough()).default([]),
  conflicts: z.array(z.object({ a: z.string(), b: z.string(), why: z.string().optional() }).passthrough()).optional(),
  assessmentIdeas: z.array(z.string()).default([]),
});

export const OutlineSchema = z.object({
  lessons: z
    .array(
      z.object({
        title: z.string().min(1),
        objective: z.string().optional(),
        kind: z.enum(['concept', 'algorithm', 'problem', 'paper']).optional(),
      }),
    )
    .min(1),
});
