'use client';

import { useState } from 'react';
import { highlight } from '@/lib/highlight';
import type { TestCase } from '@/lib/types';
import { usePythonRun } from './use-python-run';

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
  onOpenLab?: (code: string, title?: string) => void;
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
  onOpenLab,
}: Props) {
  const [source, setSource] = useState(code);
  const [copied, setCopied] = useState(false);
  const run = usePythonRun(lessonId);

  async function copy() {
    await navigator.clipboard?.writeText(source);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }

  const passed = run.cases?.filter((c) => c.pass).length ?? 0;
  const total = run.cases?.length ?? 0;

  return (
    <div className={`code ${compact ? 'code-compact' : ''}`}>
      <div className="code-bar">
        <span className="code-lang">{lang}</span>
        {caption ? <span className="code-caption">{caption}</span> : null}
        <span className="code-actions">
          <button onClick={copy} className="ghost tiny">
            {copied ? '已复制' : '复制'}
          </button>
          {onOpenLab ? (
            <button className="ghost tiny" onClick={() => onOpenLab(source, caption)}>
              在工作区打开
            </button>
          ) : null}
          {runnable ? (
            run.running ? (
              <button onClick={run.stop} className="stop tiny">
                ■ 停止
              </button>
            ) : (
              <button
                onClick={() => void run.start(source, tests, stdin)}
                className="run tiny"
              >
                {tests?.length ? '提交判题' : '▶ 运行'}
              </button>
            )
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

      {run.status !== 'idle' ? (
        <div className="code-out">
          {total > 0 ? (
            <div className="cases">
              <div className={`cases-sum ${passed === total ? 'ok' : 'bad'}`}>
                {passed === total ? '全部通过' : `${passed}/${total} 通过`}
                {run.durationMs ? <span className="dim"> · {run.durationMs}ms</span> : null}
              </div>
              {run.cases!.map((c, i) => (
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

          {run.stdout ? <pre className="out">{run.stdout}</pre> : null}
          {run.stderr ? <pre className="err">{run.stderr}</pre> : null}
          {run.status === 'running' ? <p className="dim small">运行中…</p> : null}
          {run.images?.length ? (
            <div className="figs">
              {run.images.map((img, i) => (
                <img key={i} src={`data:image/png;base64,${img}`} alt={`figure ${i + 1}`} />
              ))}
            </div>
          ) : null}
          {!run.stdout && !run.stderr && !total && run.status !== 'running' ? (
            <div className="dim">（无输出）</div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
