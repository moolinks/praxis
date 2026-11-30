import { NextResponse, type NextRequest } from 'next/server';
import { addMemory, deleteMemory, listMemories, setMemoryStatus } from '@/lib/profile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ memories: listMemories() });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  // Creating a memory: the user states it, so it starts as pending review.
  if (body?.observation) {
    const id = addMemory({
      category: String(body.category ?? 'observation').slice(0, 40),
      topic: String(body.topic ?? '').slice(0, 120),
      observation: String(body.observation).slice(0, 1000),
      confidence: Number(body.confidence ?? 0.9),
      evidence: Array.isArray(body.evidence) ? body.evidence.map(String).slice(0, 10) : [],
    });
    return NextResponse.json({ id });
  }

  // Updating status (confirm / reject / pause).
  if (body?.id && body?.status) {
    const ok = setMemoryStatus(String(body.id), String(body.status));
    return NextResponse.json({ ok });
  }

  return NextResponse.json({ error: '缺少参数' }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: '缺少 id' }, { status: 400 });
  deleteMemory(id);
  return NextResponse.json({ ok: true });
}
