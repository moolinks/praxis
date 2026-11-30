'use client';

import { useState } from 'react';
import { highlight } from '@/lib/highlight';
import type { RunResult, TestCase } from '@/lib/types';

interface Props {
  code: string;
  lang?: string;
  caption?: string;
  runnable?: boolean;
  editable?: boolean;
  tests?: TestCase[];
  stdin?: string;
  lessonId?: string;
  compact?: boolean;
}

export function CodeBlock({
  code,
  lang = 'python',
  caption,
  runnable = true,
  editable = false,
  tests,
  stdin,
  lessonId,
  compact,
}: Props) {
  const [source, setSource] = useState(code);
  const [result, setResult] = useState<RunResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function run() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch('/api/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: source, tests, stdin, lessonId }),
      });
      const data = await res.json();
      setResult(res.ok ? data : { stdout: '', stderr: data.error ?? '执行失败', exit: 1, durationMs: 0 });
    } catch (e) {
      setResult({ stdout: '', stderr: String(e), exit: 1, durationMs: 0 });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    await navigator.clipboard?.writeText(source);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }

  const passed = result?.cases?.filter((c) => c.pass).length ?? 0;
  const total = result?.cases?.length ?? 0;

  return (
    <div className={`code ${compact ? 'code-compact' : ''}`}>
      <div className="code-bar">
        <span className="code-lang">{lang}</span>
        {caption ? <span className="code-caption">{caption}</span> : null}
        <span className="code-actions">
          <button onClick={copy} className="ghost">{copied ? '已复制' : '复制'}</button>
          {runnable ? (
            <button onClick={run} disabled={busy} className="run">
              {busy ? '运行中…' : tests?.length ? '提交判题' : '▶ 运行'}
            </button>
          ) : null}
        </span>
      </div>

      {editable ? (
        <textarea
          className="code-edit"
          value={source}
          spellCheck={false}
          onChange={(e) => setSource(e.target.value)}
          rows={Math.min(18, Math.max(6, source.split('\n').length + 1))}
        />
      ) : (
        <pre className="code-pre">
          <code dangerouslySetInnerHTML={{ __html: highlight(source, lang) }} />
        </pre>
      )}

      {result ? (
        <div className="code-out">
          {total > 0 ? (
            <div className="cases">
              <div className={`cases-sum ${passed === total ? 'ok' : 'bad'}`}>
                {passed === total ? '全部通过' : `${passed}/${total} 通过`}
                <span className="dim"> · {result.durationMs}ms</span>
              </div>
              {result.cases!.map((c, i) => (
                <div key={i} className={`case ${c.pass ? 'ok' : 'bad'}`}>
                  <span className="case-mark">{c.pass ? '✓' : '✕'}</span>
                  <span className="case-name">{c.name ?? `case ${i + 1}`}</span>
                  {!c.pass ? (
                    <span className="case-diff">
                      期望 <b>{String(c.expect)}</b> 得到 <b>{String(c.got)}</b>
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {result.stdout ? <pre className="out">{result.stdout}</pre> : null}
          {result.stderr ? <pre className="err">{result.stderr}</pre> : null}
          {result.images?.length ? (
            <div className="figs">
              {result.images.map((img, i) => (
                <img key={i} src={`data:image/png;base64,${img}`} alt={`figure ${i + 1}`} />
              ))}
            </div>
          ) : null}
          {!result.stdout && !result.stderr && !total ? <div className="dim">（无输出）</div> : null}
        </div>
      ) : null}
    </div>
  );
}
