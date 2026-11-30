'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TestCase } from '@/lib/types';

export type RunPhase = 'idle' | 'starting' | 'running' | 'completed' | 'failed' | 'cancelled' | 'timed_out';

export interface RunSnapshot {
  id: string | null;
  status: RunPhase;
  stdout: string;
  stderr: string;
  cases?: { name?: string; pass: boolean; got: unknown; expect: unknown }[];
  images?: string[];
  durationMs?: number;
  error?: string;
}

const EMPTY: RunSnapshot = { id: null, status: 'idle', stdout: '', stderr: '' };

/** One cancellable Python run: POST /api/runs then stream /events. */
export function usePythonRun(lessonId?: string | null) {
  const [state, setState] = useState<RunSnapshot>(EMPTY);
  const source = useRef<EventSource | null>(null);
  const createController = useRef<AbortController | null>(null);
  const pendingCancel = useRef(false);

  const close = useCallback(() => {
    source.current?.close();
    source.current = null;
  }, []);

  useEffect(() => () => {
    close();
    createController.current?.abort();
  }, [close]);

  const start = useCallback(
    async (code: string, tests?: TestCase[], stdin?: string) => {
      close();
      pendingCancel.current = false;
      setState({ ...EMPTY, status: 'starting' });

      const controller = new AbortController();
      createController.current = controller;

      let created: Response;
      try {
        created = await fetch('/api/runs', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ code, tests, stdin, lessonId }),
        });
      } catch (e) {
        if ((e as any)?.name === 'AbortError') {
          setState({ ...EMPTY, status: 'cancelled' });
        } else {
          setState({ ...EMPTY, status: 'failed', stderr: String(e) });
        }
        createController.current = null;
        return;
      }

      const data = await created.json().catch(() => ({}));
      createController.current = null;

      if (!created.ok) {
        setState({ ...EMPTY, status: 'failed', error: data.error, stderr: data.error ?? '启动失败' });
        return;
      }

      // Stop pressed while the request was in flight.
      if (pendingCancel.current) {
        await fetch(`/api/runs/${data.id}`, { method: 'DELETE' }).catch(() => {});
        setState({ ...EMPTY, id: data.id, status: 'cancelled' });
        return;
      }

      setState({ ...EMPTY, id: data.id, status: 'running' });

      const es = new EventSource(`/api/runs/${data.id}/events`);
      source.current = es;

      es.onmessage = (event) => {
        let payload: any;
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }
        if (payload.type === 'out') {
          setState((s) => ({ ...s, stdout: s.stdout + payload.text }));
        } else if (payload.type === 'err') {
          setState((s) => ({ ...s, stderr: s.stderr + payload.text }));
        } else if (payload.type === 'end') {
          setState((s) => ({
            ...s,
            status: payload.status,
            cases: payload.cases ?? undefined,
            images: payload.images ?? [],
            durationMs: payload.durationMs,
          }));
          close();
        }
      };
      es.onerror = () => {
        close();
        setState((s) =>
          s.status === 'running' ? { ...s, status: 'failed', stderr: s.stderr || '连接中断' } : s,
        );
      };
    },
    [close, lessonId],
  );

  const stop = useCallback(async () => {
    // Still creating: remember the intent and cancel the fetch itself.
    if (state.status === 'starting') {
      pendingCancel.current = true;
      createController.current?.abort();
      setState((s) => ({ ...s, status: 'cancelled' }));
      return;
    }
    if (!state.id) return;
    await fetch(`/api/runs/${state.id}`, { method: 'DELETE' }).catch(() => {});
    close();
    setState((s) => ({ ...s, status: 'cancelled' }));
  }, [close, state.id, state.status]);

  return { ...state, start, stop, running: state.status === 'running' || state.status === 'starting' };
}
