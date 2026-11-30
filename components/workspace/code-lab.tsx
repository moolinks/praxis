'use client';

import { useEffect, useRef, useState } from 'react';
import { autocompletion } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { HighlightStyle, bracketMatching, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { python } from '@codemirror/lang-python';
import { tags } from '@lezer/highlight';
import { EditorState } from '@codemirror/state';
import {
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
  placeholder as placeholderExt,
} from '@codemirror/view';
import type { DiffLine } from '@/lib/diff';

interface Props {
  open: boolean;
  onClose: () => void;
  courseId?: string;
  lessonId?: string | null;
  lessonTitle?: string;
  seedCode?: string;
  seedTitle?: string;
}

type RunState = {
  id: string | null;
  status: 'idle' | 'starting' | 'running' | 'completed' | 'failed' | 'cancelled' | 'timed_out';
  out: string;
  err: string;
  cases?: { name?: string; pass: boolean; got: unknown; expect: unknown }[];
  images?: string[];
  ms?: number;
};

const DEFAULT_CODE = `# Ctrl+Enter 运行，Ctrl+Shift+J 收起工作区
def solve(nums, target):
    for i, x in enumerate(nums):
        if x == target:
            return i
    return -1

print(solve([1, 3, 5, 7], 5))
`;

const MODES: [string, string][] = [
  ['ask', '问'],
  ['edit', '改'],
  ['test', '加测试'],
  ['debug', '修错'],
];

const CODE_STYLE = HighlightStyle.define([
  { tag: tags.keyword, color: '#c792ea' },
  { tag: [tags.string, tags.special(tags.string)], color: '#a5d6a7' },
  { tag: tags.comment, color: '#6b7075', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool, tags.null], color: '#f0a35e' },
  {
    tag: [tags.function(tags.variableName), tags.definition(tags.function(tags.variableName))],
    color: '#82aaff',
  },
  { tag: [tags.typeName, tags.className, tags.namespace], color: '#ffcb6b' },
  { tag: tags.operator, color: '#c9ccd0' },
  { tag: [tags.propertyName, tags.attributeName], color: '#e0a458' },
]);

export function CodeLab({ open, onClose, courseId, lessonId, lessonTitle, seedCode, seedTitle }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const stream = useRef<EventSource | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCancel = useRef(false);
  const aiAbort = useRef<AbortController | null>(null);

  const [docId, setDocId] = useState<string | null>(null);
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [run, setRun] = useState<RunState>({ id: null, status: 'idle', out: '', err: '' });
  const [mode, setMode] = useState('ask');
  const [instruction, setInstruction] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiReply, setAiReply] = useState('');
  const [proposal, setProposal] = useState<{ code: string; diff: (DiffLine | { type: 'gap'; count: number })[]; stats: { added: number; removed: number } } | null>(null);

  const currentCode = () => view.current?.state.doc.toString() ?? '';

  /* ------------------------------- editor ------------------------------- */
  useEffect(() => {
    if (!open || !host.current || view.current) return;

    const state = EditorState.create({
      doc: seedCode || DEFAULT_CODE,
      extensions: [
        lineNumbers(),
        history(),
        highlightActiveLine(),
        indentOnInput(),
        bracketMatching(),
        autocompletion(),
        python(),
        syntaxHighlighting(CODE_STYLE),
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        placeholderExt('在这里写 Python…'),
        EditorView.theme(
          {
            '&': { backgroundColor: '#0e0f11', color: '#e9e6df', fontSize: '13px', height: '100%' },
            '.cm-content': { fontFamily: 'ui-monospace, Consolas, monospace', padding: '10px 0' },
            '.cm-gutters': { backgroundColor: '#0e0f11', color: '#4c4d52', border: 'none' },
            '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,0.03)' },
            '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#8d8b85' },
            '.cm-cursor': { borderLeftColor: '#e0a458' },
            '&.cm-focused': { outline: 'none' },
            '.cm-selectionBackground': { backgroundColor: 'rgba(224,164,88,0.18)' },
          },
          { dark: true },
        ),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;
          if (timer.current) clearTimeout(timer.current);
          setSaved('saving');
          timer.current = setTimeout(() => void persist(update.state.doc.toString()), 900);
        }),
      ],
    });

    view.current = new EditorView({ state, parent: host.current });
    return () => {
      view.current?.destroy();
      view.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /* ------------------------------ load file ----------------------------- */
  useEffect(() => {
    if (!open) return;
    const params = new URLSearchParams();
    if (lessonId) params.set('lessonId', lessonId);
    if (courseId) params.set('courseId', courseId);
    params.set('name', 'scratch.py');

    fetch(`/api/code/documents?${params}`)
      .then((r) => r.json())
      .then((data) => {
        const doc = data.document;
        setDocId(doc?.id ?? null);
        const content = doc?.content || seedCode || DEFAULT_CODE;
        if (view.current && content !== currentCode()) {
          view.current.dispatch({
            changes: { from: 0, to: view.current.state.doc.length, insert: content },
          });
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lessonId, courseId]);

  /* ----------------------------- save / run ----------------------------- */
  async function persist(content: string) {
    const res = await fetch('/api/code/documents', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ courseId, lessonId, name: 'scratch.py', content }),
    });
    const data = await res.json().catch(() => ({}));
    if (data?.id) setDocId(data.id);
    setSaved('saved');
    setTimeout(() => setSaved('idle'), 1600);
  }

  function closeStream() {
    stream.current?.close();
    stream.current = null;
  }

  async function start() {
    closeStream();
    pendingCancel.current = false;
    setRun({ id: null, status: 'starting', out: '', err: '' });
    const res = await fetch('/api/runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: currentCode(), lessonId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setRun({ id: null, status: 'failed', out: '', err: data.error ?? '启动失败' });
      return;
    }

    // Stop may have been pressed while the request was in flight.
    if (pendingCancel.current) {
      await fetch(`/api/runs/${data.id}`, { method: 'DELETE' }).catch(() => {});
      setRun({ id: data.id, status: 'cancelled', out: '', err: '' });
      return;
    }

    setRun((r) => ({ ...r, id: data.id, status: 'running' }));
    const es = new EventSource(`/api/runs/${data.id}/events`);
    stream.current = es;

    es.onmessage = (event) => {
      let payload: any;
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }
      if (payload.type === 'out') setRun((r) => ({ ...r, out: r.out + payload.text }));
      else if (payload.type === 'err') setRun((r) => ({ ...r, err: r.err + payload.text }));
      else if (payload.type === 'end') {
        setRun((r) => ({
          ...r,
          status: payload.status,
          cases: payload.cases ?? undefined,
          images: payload.images ?? [],
          ms: payload.durationMs,
        }));
        closeStream();
      }
    };
    es.onerror = () => {
      closeStream();
      setRun((r) => (r.status === 'running' ? { ...r, status: 'failed', err: r.err || '连接中断' } : r));
    };
  }

  async function stop() {
    if (!run.id) {
      // The run id has not come back yet: remember the intent and cancel on arrival.
      pendingCancel.current = true;
      setRun((r) => ({ ...r, status: 'cancelled' }));
      return;
    }
    await fetch(`/api/runs/${run.id}`, { method: 'DELETE' }).catch(() => {});
    closeStream();
    setRun((r) => ({ ...r, status: 'cancelled' }));
  }

  /* -------------------------------- AI ---------------------------------- */
  async function askAI() {
    if (aiBusy) return;
    if (mode === 'ask' && !instruction.trim()) return;

    const controller = new AbortController();
    aiAbort.current = controller;
    setAiBusy(true);
    setAiReply('');
    setProposal(null);

    try {
      const res = await fetch('/api/code', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          mode,
          code: currentCode(),
          instruction,
          context: {
            stdout: run.out,
            stderr: run.err,
            exitCode:
              run.status === 'completed' ? 0 : run.status === 'timed_out' ? 124 : run.status === 'failed' ? 1 : undefined,
            timedOut: run.status === 'timed_out',
            cases: run.cases,
          },
          lessonId,
          documentId: docId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiReply(`出错了：${data.error}`);
        return;
      }
      setAiReply(data.reply || '');
      if (data.changed && data.diff) {
        setProposal({ code: data.code, diff: data.diff, stats: data.stats });
      }
    } catch (e) {
      if ((e as any)?.name === 'AbortError') setAiReply('（已停止，草稿未应用）');
      else setAiReply(`出错了：${String(e)}`);
    } finally {
      aiAbort.current = null;
      setAiBusy(false);
    }
  }

  function accept() {
    if (!proposal || !view.current) return;
    view.current.dispatch({
      changes: { from: 0, to: view.current.state.doc.length, insert: proposal.code },
    });
    setProposal(null);
    setInstruction('');
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !proposal) onClose();
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        void start();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, proposal]);

  useEffect(() => () => closeStream(), []);

  if (!open) return null;

  const running = run.status === 'running' || run.status === 'starting';

  return (
    <div className="lab">
      <div className="lab-head">
        <span className="lab-file">scratch.py</span>
        <span className="lab-hint">{lessonTitle ? lessonTitle : '临时文件'}</span>
        <span className="lab-save">{saved === 'saving' ? '保存中…' : saved === 'saved' ? '已保存' : ''}</span>
        <button className="ghost tiny" onClick={onClose} title="⌘⇧J">
          ✕
        </button>
      </div>

      <div className="lab-editor" ref={host} />

      <div className="lab-ai">
        <div className="lab-ai-bar">
          {MODES.map(([key, label]) => (
            <button
              key={key}
              className={`chip ${mode === key ? 'on' : ''}`}
              onClick={() => setMode(key)}
              disabled={aiBusy}
            >
              {label}
            </button>
          ))}
          <input
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void askAI();
              }
            }}
            placeholder={mode === 'ask' ? '问这段代码…' : '说明你要怎么改…'}
            className="lab-ai-input"
            disabled={aiBusy}
          />
          {aiBusy ? (
            <button className="stop tiny" onClick={() => aiAbort.current?.abort()}>
              ■ 停止
            </button>
          ) : (
            <button className="run tiny" onClick={askAI}>
              AI
            </button>
          )}
        </div>

        {aiReply ? <p className="lab-ai-reply">{aiReply}</p> : null}

        {proposal ? (
          <div className="lab-diff">
            <div className="lab-diff-head">
              <span>
                修改预览 <b className="add">+{proposal.stats.added}</b>{' '}
                <b className="del">-{proposal.stats.removed}</b>
              </span>
              <span className="lab-diff-actions">
                <button className="ghost tiny" onClick={() => setProposal(null)}>
                  拒绝
                </button>
                <button className="run tiny" onClick={accept}>
                  接受
                </button>
              </span>
            </div>
            <div className="lab-diff-body">
              {proposal.diff.map((line, i) =>
                line.type === 'gap' ? (
                  <div key={i} className="diff-gap">
                    ⋯ {(line as any).count} 行未变
                  </div>
                ) : (
                  <div key={i} className={`diff-line ${line.type}`}>
                    <span className="diff-sign">
                      {line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '}
                    </span>
                    <span>{line.text}</span>
                  </div>
                ),
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="lab-console">
        <div className="lab-console-head">
          <span className={`dot ${run.status}`} />
          <span className="lab-status">{statusLabel(run.status)}</span>
          {run.ms ? <span className="dim small">{run.ms}ms</span> : null}
          <span className="lab-console-actions">
            {running ? (
              <button className="stop tiny" onClick={stop}>
                ■ 停止
              </button>
            ) : (
              <button className="run tiny" onClick={start}>
                ▶ 运行
              </button>
            )}
            <span className="dim small">Ctrl+Enter</span>
          </span>
        </div>

        <div className="lab-out">
          {run.cases?.length ? (
            <div className="lab-cases">
              {run.cases.map((c, i) => (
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
          {run.out ? <pre className="out">{run.out}</pre> : null}
          {run.err ? <pre className="err">{run.err}</pre> : null}
          {run.status === 'idle' ? <p className="dim small">等待执行…</p> : null}
          {run.images?.map((img, i) => (
            <img key={i} className="lab-fig" src={`data:image/png;base64,${img}`} alt={`figure ${i}`} />
          ))}
        </div>
      </div>
    </div>
  );
}

function statusLabel(status: RunState['status']) {
  return (
    {
      idle: '就绪',
      starting: '启动中',
      running: '运行中',
      completed: '已完成',
      failed: '失败',
      cancelled: '已停止',
      timed_out: '超时',
      interrupted: '已中断',
    }[status] ?? status
  );
}
