import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { all, get, now, run as dbRun, uid } from '@/lib/db';
import { safePythonEnv } from './env';
import type { TestCase } from '@/lib/types';

export type RunStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'timed_out'
  | 'interrupted';

export type RunEvent = {
  type: 'start' | 'out' | 'err' | 'status' | 'end';
  text?: string;
  status?: RunStatus;
  code?: number;
  durationMs?: number;
  cases?: { name?: string; pass: boolean; got: unknown; expect: unknown }[];
  images?: string[];
  at: number;
  seq?: number;
};

export interface RunSpec {
  code: string;
  stdin?: string;
  tests?: TestCase[];
  timeoutMs?: number;
  lessonId?: string | null;
}

interface LiveRun {
  id: string;
  status: RunStatus;
  events: RunEvent[];
  listeners: Set<(event: RunEvent) => void>;
  child?: ChildProcess;
  workdir: string;
  outputChars: number;
  pendingOut: string;
  flushTimer?: ReturnType<typeof setTimeout> | null;
  seq: number;
  finishedAt?: number;
}

const g = globalThis as unknown as { __praxisRuns?: Map<string, LiveRun> };
const runs: Map<string, LiveRun> = g.__praxisRuns ?? (g.__praxisRuns = new Map());

const MAX_CONCURRENT = 4;
const MAX_OUTPUT_CHARS = 200_000;
const MAX_EVENTS = 800;

export function activeRunCount() {
  let n = 0;
  for (const r of runs.values()) if (r.status === 'running' || r.status === 'queued') n++;
  return n;
}

export function listRuns(lessonId?: string) {
  return lessonId
    ? all('SELECT id, status, created_at FROM code_runs WHERE lesson_id = ? ORDER BY created_at DESC LIMIT 20', lessonId)
    : all('SELECT id, status, created_at FROM code_runs ORDER BY created_at DESC LIMIT 20');
}

export function getRun(id: string) {
  const live = runs.get(id);
  if (live) {
    return {
      id: live.id,
      status: live.status,
      events: live.events,
      running: live.status === 'running' || live.status === 'queued',
    };
  }
  const row = get<any>('SELECT * FROM code_runs WHERE id = ?', id);
  if (!row) return null;
  return {
    id: row.id,
    status: row.status as RunStatus,
    events: [] as RunEvent[],
    running: false,
    result: row.result ? JSON.parse(row.result) : null,
  };
}

export function createRun(spec: RunSpec): string {
  if (activeRunCount() >= MAX_CONCURRENT) {
    throw new Error(`同时最多 ${MAX_CONCURRENT} 个运行中的任务，先停掉一个再试`);
  }

  const id = uid('run_');
  // Outside the project: learner code must not be able to read .env.local or
  // any other file that ships with the app.
  const workdir = join(tmpdir(), 'praxis-runs', id);
  mkdirSync(workdir, { recursive: true });

  const live: LiveRun = {
    id,
    status: 'running',
    events: [],
    listeners: new Set(),
    workdir,
    outputChars: 0,
    pendingOut: '',
    flushTimer: null,
    seq: 0,
  };
  runs.set(id, live);

  dbRun(
    `INSERT INTO code_runs (id, lesson_id, code, status, created_at, updated_at) VALUES (?, ?, ?, 'running', ?, ?)`,
    id,
    spec.lessonId ?? null,
    spec.code,
    now(),
    now(),
  );

  void startProcess(live, spec);
  return id;
}

async function startProcess(live: LiveRun, spec: RunSpec) {
  const python = process.env.PYTHON_BIN || 'python';
  const script = join(process.cwd(), 'scripts', 'runner.py');

  let child: ChildProcess;
  try {
    child = spawn(/* turbopackIgnore: true */ python, [script], {
      cwd: process.cwd(),
      env: safePythonEnv(live.workdir) as NodeJS.ProcessEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      // POSIX: a new process group so kill(-pid) reaches only this run and
      // never the Next.js server that spawned it.
      detached: process.platform !== 'win32',
    });
  } catch (error) {
    finish(live, 'failed', { error: String(error) });
    return;
  }

  live.child = child;

  let buffer = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    let index = buffer.indexOf('\n');
    while (index >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (line) handleLine(live, line);
      index = buffer.indexOf('\n');
    }
  });

  const onCrash = (message: string) => {
    if (live.status !== 'running') return;
    push(live, { type: 'err', text: message, at: Date.now() });
    finish(live, 'failed');
  };

  child.stderr?.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8');
    push(live, { type: 'err', text, at: Date.now() });
  });

  child.on('error', (error: NodeJS.ErrnoException) => {
    onCrash(
      error.code === 'ENOENT'
        ? `找不到 Python（${python}）。设置 PYTHON_BIN，或确认 python 在 PATH 里。`
        : String(error.message),
    );
  });

  child.on('close', (code) => {
    if (live.status !== 'running') return;
    finish(live, code === 0 ? 'completed' : 'failed', { code: code ?? 1 });
  });

  child.stdin?.write(
    JSON.stringify({
      code: spec.code,
      stdin: spec.stdin ?? '',
      tests: spec.tests ?? [],
      timeout_ms: Math.min(Math.max(spec.timeoutMs ?? 5000, 1000), 30000),
      workdir: live.workdir,
    }),
  );
  child.stdin?.end();
}

function handleLine(live: LiveRun, line: string) {
  // After a finish/cancel the runner may still flush buffered lines; they must
  // not be persisted or the event table floods after the run is already over.
  if (live.status !== 'running') return;
  let event: any;
  try {
    event = JSON.parse(line);
  } catch {
    push(live, { type: 'out', text: line + '\n', at: Date.now() });
    return;
  }

  if (event.type === 'out' || event.type === 'err') {
    const chunk = String(event.text ?? '');
    live.outputChars += chunk.length;
    if (live.outputChars > MAX_OUTPUT_CHARS) {
      push(live, {
        type: 'err',
        text: `\n[输出超过 ${MAX_OUTPUT_CHARS} 字符，已终止]\n`,
        at: Date.now(),
      });
      const pid = live.child?.pid;
      live.child = undefined;
      if (pid) killTree(pid);
      finish(live, 'failed', { code: 1, error: 'output limit exceeded' });
      return;
    }
    if (event.type === 'err') {
      push(live, { type: 'err', text: chunk, at: Date.now() });
    } else {
      // Coalesce stdout: printing in a loop must not create one row per line.
      live.pendingOut += chunk;
      scheduleFlush(live);
    }
    return;
  }

  if (event.type === 'end') {
    const status: RunStatus = event.timedOut ? 'timed_out' : event.code === 0 ? 'completed' : 'failed';
    finish(live, status, event);
  }
}

function scheduleFlush(live: LiveRun) {
  if (live.flushTimer) return;
  live.flushTimer = setTimeout(() => {
    live.flushTimer = null;
    flushOutput(live);
  }, 50);
}

function flushOutput(live: LiveRun) {
  if (!live.pendingOut) return;
  const text = live.pendingOut;
  live.pendingOut = '';
  push(live, { type: 'out', text, at: Date.now() });
}

function push(live: LiveRun, event: RunEvent) {
  live.seq += 1;
  const stamped = { ...event, seq: live.seq };
  live.events.push(stamped);
  if (live.events.length > MAX_EVENTS) live.events.splice(0, live.events.length - MAX_EVENTS);

  // Persist so a reload or a restart can replay what happened.
  try {
    dbRun(
      'INSERT OR REPLACE INTO run_events (run_id, seq, type, payload, created_at) VALUES (?, ?, ?, ?, ?)',
      live.id,
      stamped.seq,
      stamped.type,
      JSON.stringify(stamped),
      Date.now(),
    );
  } catch {
    /* persistence must never break a run */
  }

  for (const listener of live.listeners) {
    try {
      listener(stamped);
    } catch {
      /* a broken subscriber must not kill the run */
    }
  }
}

function finish(
  live: LiveRun,
  status: RunStatus,
  extra: {
    code?: number;
    durationMs?: number;
    cases?: { name?: string; pass: boolean; got: unknown; expect: unknown }[] | null;
    images?: string[];
    error?: string;
  } = {},
) {
  if (live.status !== 'running') return;
  if (live.flushTimer) {
    clearTimeout(live.flushTimer);
    live.flushTimer = null;
  }
  flushOutput(live);
  live.status = status;
  live.finishedAt = Date.now();

  const stdout = live.events.filter((e) => e.type === 'out').map((e) => (e as any).text).join('');
  const stderr =
    live.events.filter((e) => e.type === 'err').map((e) => (e as any).text).join('') ||
    extra.error ||
    '';

  const result = {
    stdout,
    stderr,
    exit: extra.code ?? (status === 'timed_out' ? 124 : 1),
    durationMs: extra.durationMs ?? Date.now() - (live.events[0]?.at ?? Date.now()),
    cases: extra.cases ?? null,
    images: extra.images ?? [],
  };

  dbRun(
    'UPDATE code_runs SET status = ?, result = ?, updated_at = ? WHERE id = ?',
    status,
    JSON.stringify(result),
    now(),
    live.id,
  );

  push(live, {
    type: 'end',
    status,
    code: result.exit,
    durationMs: result.durationMs,
    cases: result.cases ?? undefined,
    images: result.images,
    at: Date.now(),
  });

  try {
    rmSync(live.workdir, { recursive: true, force: true });
  } catch {
    /* leave it for the OS to clean */
  }
  live.child = undefined;

  // Keep it in memory briefly for late subscribers, then let GC take it.
  setTimeout(() => {
    if (runs.get(live.id) === live) runs.delete(live.id);
  }, 10 * 60 * 1000).unref?.();
}

export function cancelRun(id: string): boolean {
  const live = runs.get(id);
  if (!live) return false;
  if (live.status !== 'running' && live.status !== 'queued') return false;

  live.status = 'cancelled';
  live.finishedAt = Date.now();
  const pid = live.child?.pid;
  live.child = undefined;

  if (pid) killTree(pid);

  dbRun(
    "UPDATE code_runs SET status = 'cancelled', updated_at = ? WHERE id = ?",
    now(),
    id,
  );
  push(live, { type: 'status', status: 'cancelled', at: Date.now() });
  push(live, {
    type: 'end',
    status: 'cancelled',
    code: 130,
    durationMs: Date.now() - (live.events[0]?.at ?? Date.now()),
    at: Date.now(),
  });

  try {
    rmSync(live.workdir, { recursive: true, force: true });
  } catch {
    /* the OS can finish the cleanup */
  }
  return true;
}

export function subscribe(id: string, listener: (event: RunEvent) => void): (() => void) | null {
  const live = runs.get(id);
  if (!live) return null;
  live.listeners.add(listener);
  return () => live.listeners.delete(listener);
}

/** Events persisted for a run, strictly after `after` (Last-Event-ID resume). */
export function replayEvents(id: string, after = 0): RunEvent[] {
  const rows = all<{ payload: string }>(
    'SELECT payload FROM run_events WHERE run_id = ? AND seq > ? ORDER BY seq',
    id,
    after,
  );
  return rows.map((r) => JSON.parse(r.payload) as RunEvent);
}

function killTree(pid: number) {
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { windowsHide: true, stdio: 'ignore' });
    } catch {
      /* already gone */
    }
    return;
  }

  // POSIX: the child was spawned detached, so it leads its own group.
  // SIGTERM first, SIGKILL only if it ignores us.
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    return;
  }
  setTimeout(() => {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      /* exited in time */
    }
  }, 1500).unref?.();
}
