import { NextResponse, type NextRequest } from 'next/server';
import { runCodeAgent, type CodeMode } from '@/lib/ai/code-agent';
import { get, now, run as dbRun, uid } from '@/lib/db';
import { condense, diffLines, diffStats } from '@/lib/diff';

export const runtime = 'nodejs';
export const maxDuration = 120;

const MODES: CodeMode[] = ['ask', 'edit', 'debug', 'test'];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode = MODES.includes(body?.mode) ? (body.mode as CodeMode) : 'ask';
    const code = String(body?.code ?? '');
    const instruction = String(body?.instruction ?? '');
    if (!code.trim()) return NextResponse.json({ error: '当前没有代码' }, { status: 400 });
    if (!instruction.trim() && mode === 'ask') {
      return NextResponse.json({ error: '想问什么？' }, { status: 400 });
    }

    const lesson = body?.lessonId
      ? get<any>('SELECT title, objective FROM lessons WHERE id = ?', body.lessonId)
      : null;

    const result = await runCodeAgent(
      {
        mode,
        code,
        instruction,
        context: body?.context && typeof body.context === 'object' ? body.context : undefined,
        lesson: lesson ? { title: lesson.title, objective: lesson.objective } : null,
      },
      req.signal,
    );

    let diff = null;
    let stats = null;

    if (result.changed) {
      const lines = diffLines(code, result.code);
      diff = condense(lines);
      stats = diffStats(lines);

      // Snapshot what the learner had before the AI touched it.
      const docId = body?.documentId ? String(body.documentId) : null;
      if (docId) {
        dbRun(
          'INSERT INTO code_versions (id, document_id, content, source, created_at) VALUES (?, ?, ?, ?, ?)',
          uid('v_'),
          docId,
          code,
          'before-ai',
          now(),
        );
      }
    }

    return NextResponse.json({ ...result, diff, stats });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'AI 调用失败' },
      { status: 502 },
    );
  }
}
