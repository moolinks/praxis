export type SseSend = (event: string, data: unknown) => void;

/**
 * Wraps a long job in an SSE response.
 *
 * The handler receives `send` and the request's AbortSignal: when the browser
 * disconnects (or the user hits stop), `signal` aborts and the model call that
 * observes it is cancelled upstream instead of finishing into the void.
 */
export function sseResponse(
  handler: (send: SseSend, signal: AbortSignal) => Promise<void>,
  signal?: AbortSignal,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send: SseSend = (event, data) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      try {
        await handler(send, signal ?? new AbortController().signal);
      } catch (error) {
        send('error', { message: error instanceof Error ? error.message : '任务失败' });
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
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

/** Reads an SSE response body frame by frame. */
export async function readSse(
  res: Response,
  onEvent: (event: string, data: any) => void,
): Promise<void> {
  if (!res.body) throw new Error('无响应体');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';
    for (const frame of frames) {
      const event = /event:\s*(\w+)/.exec(frame)?.[1];
      const raw = /data:\s*(.*)/.exec(frame)?.[1];
      if (!event || !raw) continue;
      try {
        onEvent(event, JSON.parse(raw));
      } catch {
        /* skip malformed frame */
      }
    }
  }
}
