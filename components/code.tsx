'use client';

import { useEffect, useRef, useState } from 'react';
import { highlight } from '@/lib/highlight';
import type { TestCase } from '@/lib/types';
import { CodeEditor } from './workspace/code-editor';
import { usePythonRun } from './use-python-run';

interface Props {
  code: string;
  lang?: string;
  caption?: string;
  runnable?: boolean;
  editable?: boolean;
  blockId?: string;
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
  editable = true,
  blockId,
  tests,
  stdin,
  lessonId,
  compact,
  onOpenLab,
}: Props) {
  const [source, setSource] = useState(code);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle');
  const run = usePythonRun(lessonId);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const docName = blockId ? `block:${blockId}` : null;

  // Load this learner's edits for the block, if any.
  useEffect(() => {
    if (!editable || !docName || !lessonId) return;
    fetch(`/api/code/documents?lessonId=${lessonId}&name=${encodeURIComponent(docName)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.document?.content) setSource(d.document.content);
      })
      .catch(() => {});
  }, [docName, editable, lessonId]);

  function change(next: string) {
    setSource(next);
    if (!docName || !lessonId) return;
    if (timer.current) clearTimeout(timer.current);
    setSaved('saving');
    timer.current = setTimeout(async () => {
      await fetch('/api/code/documents', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lessonId, name: docName, content: next }),
      }).catch(() => {});
      setSaved('saved');
      setTimeout(() => setSaved('idle'), 1400);
    }, 800);
  }

  async function copy() {
    await navigator.clipboard?.writeText(source);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }

  const passed = run.cases?.filter((c) => c.pass).length ?? 0;
  const total = run.cases?.length ?? 0;
  const edited = source !== code;

  return (
    <div className={`code ${compact ? 'code-compact' : ''}`}>
      <div className="code-bar">
        <span className="code-lang">{lang}</span>
        {caption ? <span className="code-caption">{caption}</span> : null}
        {saved !== 'idle' ? <span className="code-saved">{saved === 'saving' ? '保存中…' : '已保存'}</span> : null}
        <span className="code-actions">
          {edited ? (
            <button className="ghost tiny" onClick={() => change(code)} title="丢掉你的改动">
              恢复原文
            </button>
          ) : null}
          <button onClick={copy} className="ghost tiny">
            {copied ? '已复制' : '复制'}
          </button>
          {onOpenLab ? (
            <button className="ghost tiny" onClick={() => onOpenLab(source, caption)}>
              展开
            </button>
          ) : null}
          {runnable ? (
            run.running ? (
              <button onClick={run.stop} className="stop tiny">
                ■ 停止
              </button>
            ) : (
              <button onClick={() => void run.start(source, tests, stdin)} className="run tiny">
                {tests?.length ? '提交判题' : '▶ 运行'}
              </button>
            )
          ) : null}
        </span>
      </div>

      {editable ? (
        <CodeEditor
          value={source}
          onChange={change}
          minHeight={Math.min(360, Math.max(110, source.split('\n').length * 20))}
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
