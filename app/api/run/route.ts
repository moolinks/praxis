import { NextResponse, type NextRequest } from 'next/server';
import { now, run, uid } from '@/lib/db';
import { runPython } from '@/lib/runner';
import type { TestCase } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const code = String(body?.code ?? '');
    if (!code.trim()) return NextResponse.json({ error: '代码为空' }, { status: 400 });
    if (code.length > 40_000) return NextResponse.json({ error: '代码太长' }, { status: 400 });

    const tests = Array.isArray(body?.tests) ? (body.tests as TestCase[]) : undefined;
    const result = await runPython({
      code,
      stdin: typeof body?.stdin === 'string' ? body.stdin : '',
      tests,
      timeoutMs: Number(body?.timeoutMs) || 5000,
    });

    if (body?.lessonId) {
      run(
        `INSERT INTO runs (id, lesson_id, code, result, created_at) VALUES (?, ?, ?, ?, ?)`,
        uid('r_'),
        String(body.lessonId),
        code,
        JSON.stringify(result),
        now(),
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '执行失败' },
      { status: 500 },
    );
  }
}
