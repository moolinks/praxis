import { type NextRequest } from 'next/server';
import { getRun, subscribe, type RunEvent } from '@/lib/execution/run-manager';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Streams one run's events: buffered history first, then live ones. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const snapshot = getRun(id);
  if (!snapshot) return new Response('not found', { status: 404 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (event: RunEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      for (const event of snapshot.events) send(event);
      if (!snapshot.running) {
        // A finished run restored from the database has no buffered events;
        // close it explicitly so the client never waits forever.
        if (!snapshot.events.some((e) => e.type === 'end')) {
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
