import { NextResponse, type NextRequest } from 'next/server';
import { parseFile } from '@/lib/parse';

export const runtime = 'nodejs';
export const maxDuration = 120;

const MAX_FILES = 6;
const MAX_TOTAL_CHARS = 120_000;

/** Parses uploaded PDF/DOCX/TXT/MD into plain text for the brief builder. */
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const files = form.getAll('files').filter((f): f is File => f instanceof File);
    if (!files.length) return NextResponse.json({ error: '没有收到文件' }, { status: 400 });
    if (files.length > MAX_FILES) {
      return NextResponse.json({ error: `一次最多 ${MAX_FILES} 份文档` }, { status: 400 });
    }

    const docs: { title: string; text: string; chars: number }[] = [];
    let total = 0;
    for (const file of files) {
      const parsed = await parseFile(file);
      const remaining = MAX_TOTAL_CHARS - total;
      if (remaining <= 0) break;
      const text = parsed.text.slice(0, Math.min(remaining, 40_000));
      total += text.length;
      docs.push({ title: parsed.title, text, chars: text.length });
    }

    if (!docs.length) return NextResponse.json({ error: '文档里没有可用文字' }, { status: 400 });
    return NextResponse.json({ docs, totalChars: total });
  } catch (error) {
    const message = error instanceof Error ? error.message : '解析失败';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
