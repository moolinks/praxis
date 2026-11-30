'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TestCase } from '@/lib/types';

export type RunPhase = 'idle' | 'running' | 'completed' | 'failed' | 'cancelled' | 'timed_out';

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

  const close = useCallback(() => {
    source.current?.close();
    source.current = null;
  }, []);

  useEffect(() => () => close(), [close]);

  const start = useCallback(
    async (code: string, tests?: TestCase[], stdin?: string) => {
      close();
      setState({ ...EMPTY, status: 'running' });

      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, tests, stdin, lessonId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setState({ ...EMPTY, status: 'failed', error: data.error ?? '启动失败', stderr: data.error ?? '' });
        return;
      }

      setState((s) => ({ ...s, id: data.id }));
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
    if (!state.id) return;
    await fetch(`/api/runs/${state.id}`, { method: 'DELETE' }).catch(() => {});
    close();
    setState((s) => ({ ...s, status: 'cancelled' }));
  }, [close, state.id]);

  return { ...state, start, stop, running: state.status === 'running' };
}
