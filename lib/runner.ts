import { spawn } from 'node:child_process';
import { join } from 'node:path';
import type { RunResult, TestCase } from './types';

export interface RunPayload {
  code: string;
  stdin?: string;
  tests?: TestCase[];
  timeoutMs?: number;
}

/**
 * Runs learner code in a throwaway temp directory via scripts/runner.py.
 * One process per request; wall-clock cap enforced on both sides.
 */
export function runPython(payload: RunPayload): Promise<RunResult> {
  const python = process.env.PYTHON_BIN || 'python';
  const script = join(process.cwd(), 'scripts', 'runner.py');
  const timeoutMs = Math.min(Math.max(payload.timeoutMs ?? 5000, 1000), 30000);

  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = '';
    let stderr = '';
    let settled = false;

    // The script path is resolved at runtime; keep the bundler from tracing the
    // whole project for it.
    const child = spawn(/* turbopackIgnore: true */ python, [script], {
      cwd: process.cwd(),
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', MPLBACKEND: 'Agg' },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const finish = (result: RunResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(killer);
      resolve(result);
    };

    const killer = setTimeout(() => {
      child.kill();
      finish({
        stdout: '',
        stderr: `执行超时（>${Math.round(timeoutMs / 1000)}s），已终止`,
        exit: 124,
        durationMs: Date.now() - started,
        error: 'timeout',
      });
    }, timeoutMs + 10000);

    child.stdout.on('data', (d: Buffer) => (stdout += d.toString('utf8')));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString('utf8')));

    child.on('error', (err: NodeJS.ErrnoException) => {
      finish({
        stdout: '',
        stderr:
          err.code === 'ENOENT'
            ? `找不到 Python（${python}）。设置 PYTHON_BIN 指向解释器，或确认 python 在 PATH 里。`
            : String(err.message),
        exit: 127,
        durationMs: Date.now() - started,
        error: 'spawn',
      });
    });

    child.on('close', (code) => {
      const raw = stdout.trim();
      try {
        const parsed = JSON.parse(raw) as RunResult;
        finish({ ...parsed, durationMs: parsed.durationMs ?? Date.now() - started });
      } catch {
        finish({
          stdout: raw.slice(-8000),
          stderr: (stderr || '执行器没有返回结构化结果').slice(-4000),
          exit: code ?? 1,
          durationMs: Date.now() - started,
          error: 'runner-output',
        });
      }
    });

    child.stdin.write(
      JSON.stringify({
        code: payload.code,
        stdin: payload.stdin ?? '',
        tests: payload.tests ?? [],
        timeout_ms: timeoutMs,
      }),
    );
    child.stdin.end();
  });
}
