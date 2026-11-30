import { NextResponse, type NextRequest } from 'next/server';
import { all, get, now, run, uid } from '@/lib/db';
import { normalizeBlocks } from '@/lib/lesson';
import { streamText } from '@/lib/llm';
import { TUTOR_SYSTEM, tutorUser } from '@/lib/prompts';
import type { Block, Brief, LessonMeta } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 180;

const MARKER = '<<<PATCH>>>';

/** Prior turns for this lesson, so reopening a lesson resumes the conversation. */
export async function GET(req: NextRequest) {
  const lessonId = req.nextUrl.searchParams.get('lessonId');
  if (!lessonId) return NextResponse.json({ messages: [] });
  const rows = all<any>(
    "SELECT role, content, meta, created_at FROM messages WHERE lesson_id = ? AND role IN ('user','assistant') ORDER BY created_at",
    lessonId,
  );
  return NextResponse.json({
    messages: rows.map((m) => ({
      role: m.role,
      text: m.content,
      meta: m.meta ? JSON.parse(m.meta) : null,
      at: m.created_at,
    })),
  });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { lessonId, blockIndex = -1, action = 'ask', question = '' } = body;

  const lesson = get<any>('SELECT * FROM lessons WHERE id = ?', lessonId);
  if (!lesson) return NextResponse.json({ error: '课程节不存在' }, { status: 404 });
  const course = get<any>('SELECT * FROM courses WHERE id = ?', lesson.course_id);
  if (!course) return NextResponse.json({ error: '课程不存在' }, { status: 404 });

  const blocks: Block[] = JSON.parse(lesson.blocks);
  const block = blockIndex >= 0 && blockIndex < blocks.length ? blocks[blockIndex] : undefined;

  const history = all<any>(
    'SELECT role, content FROM messages WHERE lesson_id = ? ORDER BY created_at DESC LIMIT 6',
    lessonId,
  ).reverse();

  const lessonMeta: LessonMeta = {
    id: lesson.id,
    idx: lesson.idx,
    title: lesson.title,
    objective: lesson.objective,
    kind: lesson.kind,
  };
  const brief = JSON.parse(course.brief) as Brief;

  run(
    `INSERT INTO messages (id, lesson_id, role, content, meta, created_at) VALUES (?, ?, 'user', ?, ?, ?)`,
    uid('m_'),
    lessonId,
    question,
    JSON.stringify({ action, blockIndex }),
    now(),
  );

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      let acc = '';
      let markerAt = -1;
      let emitted = 0;

      try {
        for await (const delta of streamText(
          TUTOR_SYSTEM,
          tutorUser({ brief, lesson: lessonMeta, block, blockIndex, action, question, history }),
          { temperature: 0.6, maxTokens: 4000, signal: req.signal },
        )) {
          acc += delta;
          if (markerAt === -1) markerAt = acc.indexOf(MARKER);
          const replyEnd = markerAt === -1 ? Math.max(0, acc.length - MARKER.length) : markerAt;
          if (replyEnd > emitted) {
            send('delta', { text: acc.slice(emitted, replyEnd) });
            emitted = replyEnd;
          }
        }

        const patchText = markerAt >= 0 ? acc.slice(markerAt + MARKER.length) : acc;
        const reply = (markerAt >= 0 ? acc.slice(0, markerAt) : acc).trim();
        const patch = safeParse(patchText);

        let next = [...blocks];
        const replace = normalizeBlocks(patch?.replace);
        const insert = normalizeBlocks(patch?.insert);
        if (replace.length && blockIndex >= 0) next[blockIndex] = replace[0];
        if (insert.length) {
          const at = blockIndex >= 0 ? blockIndex + 1 : next.length;
          next = [...next.slice(0, at), ...insert, ...next.slice(at)];
        }

        if (replace.length || insert.length) {
          run('UPDATE lessons SET blocks = ? WHERE id = ?', JSON.stringify(next), lessonId);
        }

        run(
          `INSERT INTO messages (id, lesson_id, role, content, meta, created_at) VALUES (?, ?, 'assistant', ?, ?, ?)`,
          uid('m_'),
          lessonId,
          reply,
          JSON.stringify({ action, replaced: replace.length, inserted: insert.length }),
          now(),
        );

        send('done', {
          reply,
          blocks: next,
          replaced: replace.length,
          inserted: insert.length,
        });
      } catch (error) {
        send('error', { message: error instanceof Error ? error.message : '导师调用失败' });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
}

function safeParse(text: string): any {
  const trimmed = (text || '').trim().replace(/^```[a-zA-Z]*\n?/, '').replace(/```$/, '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}
