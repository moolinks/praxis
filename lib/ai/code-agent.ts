import { chatJSON } from '@/lib/llm';

export type CodeMode = 'ask' | 'edit' | 'debug' | 'test';

const SYSTEM = `你是一个在代码编辑器里工作的编程助手。学生正在学一门课，代码就在当前文件里。

原则：
- 用中文回答，<=160 字，直接说结论，不要客套。
- 只改必要的地方，保持学生原有的风格与命名，不要重写整个文件。
- 不要引入教学场景里用不到的重依赖。
- 如果学生的代码有错，先指出错在哪一行、为什么错。

严格输出 json：
{"reply":"给学生的回答","code":"修改后的完整文件内容，未修改则原样返回","changed":true|false}`;

const MODE_HINT: Record<CodeMode, string> = {
  ask: '只回答问题，不要改代码（code 原样返回，changed=false）。',
  edit: '按学生要求修改代码，返回完整文件。',
  debug: '根据报错定位并修复代码，返回完整文件，reply 里说明根因。',
  test: '为现有代码补充测试用例（assert 或 pytest 风格），返回完整文件。',
};

export interface ExecutionContext {
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  timedOut?: boolean;
  cases?: { name?: string; pass: boolean; got: unknown; expect: unknown }[];
}

export async function runCodeAgent(
  input: {
    mode: CodeMode;
    code: string;
    instruction: string;
    context?: ExecutionContext;
    lesson?: { title: string; objective: string } | null;
  },
  signal?: AbortSignal,
): Promise<{ reply: string; code: string; changed: boolean }> {
  const user = `当前课程：${input.lesson ? `${input.lesson.title}（${input.lesson.objective}）` : '（未关联课程）'}

当前文件：
\`\`\`python
${input.code.slice(0, 12000)}
\`\`\`

${describeRun(input.context)}
模式：${input.mode}。${MODE_HINT[input.mode]}
学生要求：${input.instruction || '（没有额外要求，按模式处理）'}`;

  const raw = await chatJSON<{ reply?: string; code?: string; changed?: boolean }>(SYSTEM, user, {
    temperature: 0.3,
    maxTokens: 6000,
    signal,
  });

  const code = typeof raw?.code === 'string' && raw.code.trim() ? raw.code : input.code;
  return {
    reply: String(raw?.reply ?? '').slice(0, 800),
    code,
    changed: Boolean(raw?.changed) && code !== input.code,
  };
}

/** Turns the last run into something the model can actually reason about. */
function describeRun(ctx?: ExecutionContext): string {
  if (!ctx || (!ctx.stdout && !ctx.stderr && !ctx.cases?.length && ctx.exitCode === undefined)) {
    return '最近一次运行：还没跑过。\n';
  }
  const lines = ['最近一次运行：'];
  if (ctx.timedOut) lines.push('- 结果：超时被终止');
  else lines.push(`- 退出码：${ctx.exitCode ?? '?'}`);

  if (ctx.cases?.length) {
    const failed = ctx.cases.filter((c) => !c.pass);
    lines.push(`- 测试：${ctx.cases.length - failed.length}/${ctx.cases.length} 通过`);
    for (const c of failed.slice(0, 4)) {
      lines.push(`  · ${c.name ?? 'case'}: 期望 ${String(c.expect)}，实际 ${String(c.got)}`);
    }
  }
  if (ctx.stderr?.trim()) {
    lines.push(`- stderr（截断）：\n${ctx.stderr.trim().slice(0, 1200)}`);
  }
  if (ctx.stdout?.trim()) {
    lines.push(`- stdout（截断）：\n${ctx.stdout.trim().slice(0, 800)}`);
  }
  return lines.join('\n') + '\n';
}
