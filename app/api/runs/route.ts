import { NextResponse, type NextRequest } from 'next/server';
import { createRun, listRuns } from '@/lib/execution/run-manager';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const lessonId = req.nextUrl.searchParams.get('lessonId') || undefined;
  return NextResponse.json({ runs: listRuns(lessonId) });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const code = String(body?.code ?? '');
    if (!code.trim()) return NextResponse.json({ error: '代码为空' }, { status: 400 });
    if (code.length > 40_000) return NextResponse.json({ error: '代码太长' }, { status: 400 });

    const id = createRun({
      code,
      stdin: typeof body?.stdin === 'string' ? body.stdin : '',
      tests: Array.isArray(body?.tests) ? body.tests : undefined,
      timeoutMs: Number(body?.timeoutMs) || 5000,
      lessonId: body?.lessonId ?? null,
    });

    return NextResponse.json({ id }, { status: 202 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '创建运行失败' },
      { status: 429 },
    );
  }
}
