import { type NextRequest } from 'next/server';
import { getRun, replayEvents, subscribe, type RunEvent } from '@/lib/execution/run-manager';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Streams a run's events, resumable.
 *
 * Replays persisted events first, honouring Last-Event-ID (or ?after=), then
 * attaches to the live run. Each frame carries `id: <seq>` so a dropped
 * connection resumes exactly where it stopped.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const snapshot = getRun(id);
  if (!snapshot) return new Response('not found', { status: 404 });

  const lastEventId = req.headers.get('last-event-id');
  const afterParam = req.nextUrl.searchParams.get('after');
  const after = Math.max(0, Number(lastEventId ?? afterParam ?? 0) || 0);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let lastSeq = after;
      let sawEnd = false;

      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      const send = (event: RunEvent) => {
        if (closed) return;
        if (typeof event.seq === 'number') {
          if (event.seq <= lastSeq) return;
          lastSeq = event.seq;
        }
        if (event.type === 'end') sawEnd = true;
        try {
          controller.enqueue(
            encoder.encode(`id: ${event.seq ?? ''}\ndata: ${JSON.stringify(event)}\n\n`),
          );
        } catch {
          closed = true;
        }
      };

      for (const event of replayEvents(id, after)) send(event);

      if (!snapshot.running) {
        // A run restored from the database has a final status but may predate
        // event persistence; close it explicitly so the client never hangs.
        if (!sawEnd) {
          send({
            type: 'end',
            status: snapshot.status,
            code: snapshot.status === 'completed' ? 0 : 1,
            durationMs: 0,
            at: Date.now(),
          });
        }
        close();
        return;
      }

      const unsubscribe = subscribe(id, (event) => {
        send(event);
        if (event.type === 'end') {
          unsubscribe?.();
          close();
        }
      });

      req.signal.addEventListener('abort', () => {
        unsubscribe?.();
        close();
      });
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
