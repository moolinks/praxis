'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { readSse } from '@/lib/sse';
import type { Block } from '@/lib/types';
import { BlockView } from './blocks';
import { Md } from './md';
import { CodeLab } from './workspace/code-lab';

interface Note {
  id: string;
  lessonId: string | null;
  kind: string;
  content: string;
  createdAt: number;
}

interface Props {
  lesson: {
    id: string;
    courseId: string;
    idx: number;
    title: string;
    objective: string;
    kind: string;
    status: string;
    blocks: Block[];
  };
  course: { id: string; title: string; brief: any };
  prev?: { id: string; title: string } | null;
  next?: { id: string; title: string } | null;
  total: number;
  exerciseIds?: Record<string, string>;
}

const STEPS = ['读课程简报', '写讲义块', '校验结构'];
const PHASE_INDEX: Record<string, number> = { read: 0, draft: 1, validate: 2 };

export function LessonReader({ lesson, course, prev, next, total, exerciseIds: initialExerciseIds }: Props) {
  const [exerciseIds, setExerciseIds] = useState<Record<string, string>>(initialExerciseIds ?? {});
  const [blocks, setBlocks] = useState<Block[]>(lesson.blocks ?? []);
  const [status, setStatus] = useState(lesson.status);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');

  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [streaming, setStreaming] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const [labSeed, setLabSeed] = useState<{ code: string; title?: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const genAbortRef = useRef<AbortController | null>(null);

  const [notes, setNotes] = useState<Note[]>([]);
  const [noteText, setNoteText] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const [labWidth, setLabWidth] = useState(480);
  const dragging = useRef<{ startX: number; startW: number } | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status === 'pending') void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetch(`/api/notes?courseId=${course.id}`)
      .then((r) => r.json())
      .then((d) => setNotes(d.notes ?? []))
      .catch(() => {});
  }, [course.id]);

  // Resume the conversation that belongs to this lesson.
  useEffect(() => {
    fetch(`/api/chat?lessonId=${lesson.id}`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.messages) && d.messages.length) {
          setMessages(d.messages.map((m: any) => ({ role: m.role, text: m.text })));
        }
      })
      .catch(() => {});
  }, [lesson.id]);

  // ⌘⇧J opens the code lab from anywhere on the page; Esc closes it.
  // ?lab=1 opens it directly, which is handy for bookmarking a work session.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('lab') === '1') setLabOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.altKey && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setLabOpen((open) => !open);
      }
      if (e.key === 'Escape' && document.querySelector('.lab')) setLabOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  // Remember the pane width the learner chose.
  useEffect(() => {
    const saved = Number(localStorage.getItem('praxis:lab-width'));
    if (Number.isFinite(saved) && saved >= 380 && saved <= 760) setLabWidth(saved);
  }, []);

  function beginResize(e: React.MouseEvent) {
    e.preventDefault();
    dragging.current = { startX: e.clientX, startW: labWidth };
    const onMove = (ev: MouseEvent) => {
      const drag = dragging.current;
      if (!drag) return;
      setLabWidth(Math.min(760, Math.max(380, drag.startW - (ev.clientX - drag.startX))));
    };
    const onUp = () => {
      dragging.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setLabWidth((w) => {
        localStorage.setItem('praxis:lab-width', String(w));
        return w;
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  useEffect(() => {
    if (status === 'generating') setStep(0);
  }, [status]);

  async function generate(force = false) {
    setStatus('generating');
    setError('');
    setStep(0);

    const controller = new AbortController();
    genAbortRef.current = controller;

    try {
      const res = await fetch(`/api/lesson/${lesson.id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ force }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error(`生成失败（${res.status}）`);

      let next: Block[] | null = null;
      let ids: Record<string, string> | null = null;
      let failure = '';
      await readSse(res, (event, data) => {
        if (event === 'phase') setStep(PHASE_INDEX[data.phase] ?? 0);
        else if (event === 'done') {
          next = data.blocks;
          ids = data.exerciseIds ?? null;
        }
        else if (event === 'error') failure = data.message;
      });

      if (failure) throw new Error(failure);
      if (!next) throw new Error('没有拿到讲义');
      if (ids) setExerciseIds(ids);
      setBlocks(next);
      setStatus('ready');
    } catch (e) {
      if ((e as any)?.name === 'AbortError') {
        setStatus('error');
        setError('已停止生成');
        return;
      }
      setError(e instanceof Error ? e.message : '生成失败');
      setStatus('error');
    } finally {
      genAbortRef.current = null;
    }
  }

  async function send(action: string, question: string) {
    if (busy || !question.trim()) return;
    setBusy(true);
    setChatOpen(true);
    setInput('');
    setMessages((m) => [...m, { role: 'user', text: question }]);
    setStreaming('');

    const controller = new AbortController();
    abortRef.current = controller;
    let reply = '';

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          lessonId: lesson.id,
          blockIndex: activeIndex,
          action,
          question,
        }),
      });
      if (!res.body) throw new Error('无响应');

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
          const ev = /event:\s*(\w+)/.exec(frame)?.[1];
          const dataLine = /data:\s*(.*)/.exec(frame)?.[1];
          if (!ev || !dataLine) continue;
          const data = JSON.parse(dataLine);
          if (ev === 'delta') {
            reply += data.text;
            setStreaming(reply);
          } else if (ev === 'done') {
            setBlocks(data.blocks);
            setMessages((m) => [...m, { role: 'assistant', text: data.reply || reply }]);
            setStreaming('');
          } else if (ev === 'error') {
            setMessages((m) => [...m, { role: 'assistant', text: `出错了：${data.message}` }]);
            setStreaming('');
          }
        }
      }
    } catch (e) {
      if ((e as any)?.name === 'AbortError') {
        setMessages((m) => [...m, { role: 'assistant', text: reply ? `${reply}\n\n（已停止）` : '（已停止）' }]);
        setStreaming('');
      } else {
        setMessages((m) => [...m, { role: 'assistant', text: `出错了：${String(e)}` }]);
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  async function addNote() {
    const content = noteText.trim();
    if (!content) return;
    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ courseId: course.id, lessonId: lesson.id, kind: 'mine', content }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotes((n) => [
        ...n,
        { id: data.id, lessonId: lesson.id, kind: 'mine', content, createdAt: Date.now() },
      ]);
      setNoteText('');
    }
  }

  async function dropNote(id: string) {
    await fetch(`/api/notes?id=${id}`, { method: 'DELETE' });
    setNotes((n) => n.filter((x) => x.id !== id));
  }

  const lessonNotes = notes.filter((n) => !n.lessonId || n.lessonId === lesson.id);

  return (
    <div
      className={`reader wide ${labOpen ? 'with-lab' : ''}`}
      style={{ ['--lab-w' as string]: `${labWidth}px` } as React.CSSProperties}
    >
      <header className="reader-top">
        <div className="crumbs">
          <Link href="/">praxis</Link>
          <span>/</span>
          <Link href={`/course/${course.id}`}>{course.title}</Link>
          <span>/</span>
          <span className="cur">L{lesson.idx + 1}</span>
        </div>
        <div className="top-right">
          <span className="dim">
            {lesson.idx + 1}/{total} · {kindLabel(lesson.kind)}
          </span>
          <button className="ghost" onClick={() => setNotesOpen((o) => !o)}>
            笔记
          </button>
          <button className="ghost" onClick={() => setLabOpen(true)} title="⌘⇧J">
            代码实验
          </button>
          <button className="ghost" onClick={() => exportMarkdown(course.title, lesson, blocks)}>
            导出讲义
          </button>
          <button className="ghost" onClick={() => generate(true)} disabled={status === 'generating'}>
            重写本课
          </button>
        </div>
      </header>

      <div className="reader-grid">
        <aside className="toc">
          <p className="toc-kicker">本课目标</p>
          <p className="toc-obj">{lesson.objective}</p>
          <nav>
            {blocks.map((b, i) => (
              <a key={b.id} href={`#b${i}`} className={activeIndex === i ? 'on' : ''}>
                {labelOf(b.type)}
              </a>
            ))}
          </nav>
        </aside>

        <main className="stage">
          <h1 className="lesson-title">{lesson.title}</h1>

          {status === 'generating' ? (
            <div className="prep">
              <p className="prep-title">老师在备课…</p>
              <ol>
                {STEPS.map((s, i) => (
                  <li key={s} className={i <= step ? 'on' : ''}>
                    {i < step ? '✓' : i === step ? '◐' : '○'} {s}
                  </li>
                ))}
              </ol>
              <button className="ghost tiny" onClick={() => genAbortRef.current?.abort()}>
                停止
              </button>
            </div>
          ) : null}

          {status === 'error' ? (
            <div className="prep">
              <p className="prep-title">备课失败</p>
              <p className="dim">{error}</p>
              <button className="run" onClick={() => generate(false)}>
                重试
              </button>
            </div>
          ) : null}

          {blocks.map((block, i) => (
            <div key={block.id} onFocusCapture={() => setActiveIndex(i)} onClick={() => setActiveIndex(i)}>
              <BlockView
                block={block}
                index={i}
                lessonId={lesson.id}
                exerciseIds={exerciseIds}
                onAsk={(idx) => {
                  setActiveIndex(idx);
                  setChatOpen(true);
                }}
                onOpenLab={(code, title) => {
                  setLabSeed({ code, title });
                  setLabOpen(true);
                }}
              />
            </div>
          ))}

          <nav className="lesson-nav">
            {prev ? <Link href={`/course/${course.id}/${prev.id}`}>← {prev.title}</Link> : <span />}
            {next ? <Link href={`/course/${course.id}/${next.id}`}>{next.title} →</Link> : <span />}
          </nav>
        </main>
      </div>

      <div className={`dock ${chatOpen ? 'open' : ''}`}>
        {chatOpen ? (
          <div className="dock-panel">
            <div className="dock-msgs">
              {messages.map((m, i) => (
                <div key={i} className={`msg ${m.role}`}>
                  <span className="msg-role">{m.role === 'user' ? '你' : '老师'}</span>
                  <div className="msg-text">
                    <Md>{m.text}</Md>
                  </div>
                </div>
              ))}
              {streaming ? (
                <div className="msg assistant">
                  <span className="msg-role">老师</span>
                  <div className="msg-text">
                    <Md>{streaming}</Md>
                    <span className="caret" />
                  </div>
                </div>
              ) : null}
              {!messages.length && !streaming ? (
                <p className="dim small">
                  随时打断。选中某一块再问，老师只改那一块 —— 换讲法、补例子、出变形题都行。
                </p>
              ) : null}
              <div ref={chatEnd} />
            </div>
            <div className="dock-actions">
              {busy ? (
                <button className="chip stop" onClick={() => abortRef.current?.abort()}>
                  ■ 停止生成
                </button>
              ) : null}
              {[
                ['simplify', '换个讲法'],
                ['explain_more', '再讲细一点'],
                ['example', '举个例子'],
                ['challenge', '考考我'],
              ].map(([action, label]) => (
                <button
                  key={action}
                  className="chip"
                  disabled={busy}
                  onClick={() =>
                    send(
                      action,
                      activeIndex >= 0
                        ? `${label}：针对第 ${activeIndex + 1} 块（${labelOf(blocks[activeIndex]?.type)}）`
                        : `${label}：针对整节课`,
                    )
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="dock-input">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={activeIndex >= 0 ? `问关于「${labelOf(blocks[activeIndex]?.type)}」这一块…` : '问点什么…'}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send('ask', input);
                  }
                }}
              />
              <button className="run" disabled={busy || !input.trim()} onClick={() => send('ask', input)}>
                {busy ? '…' : '发送'}
              </button>
            </div>
          </div>
        ) : null}
        <button className="dock-toggle" onClick={() => setChatOpen((o) => !o)}>
          {chatOpen ? '收起导师' : '问老师'}
        </button>
      </div>

      {notesOpen ? (
        <aside className="notes-drawer">
          <div className="notes-head">
            <span>我的笔记</span>
            <button className="ghost tiny" onClick={() => setNotesOpen(false)}>
              ✕
            </button>
          </div>
          <div className="note-list">
            {lessonNotes.map((n) => (
              <div className="note" key={n.id}>
                <p>{n.content}</p>
                <button className="note-x" onClick={() => dropNote(n.id)} title="删除">
                  ×
                </button>
              </div>
            ))}
            {!lessonNotes.length ? (
              <p className="dim small">还没有笔记。边学边记，导出讲义时会带上。</p>
            ) : null}
          </div>
          <textarea
            className="note-input"
            placeholder="记一句：刚才哪里卡住了？"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void addNote();
            }}
            rows={5}
          />
          <button className="run tiny" onClick={addNote}>
            保存笔记
          </button>
        </aside>
      ) : null}

      {labOpen ? <div className="lab-grip" onMouseDown={beginResize} /> : null}

      <CodeLab
        open={labOpen}
        onClose={() => setLabOpen(false)}
        courseId={course.id}
        lessonId={lesson.id}
        lessonTitle={lesson.title}
        seedCode={labSeed?.code}
        seedTitle={labSeed?.title}
      />
    </div>
  );
}

/* ------------------------------- helpers -------------------------------- */

const LABELS: Record<string, string> = {
  goal: '目标',
  analogy: '类比',
  problem: '问题',
  bruteforce: '笨办法',
  derive: '推导',
  predict: '先猜',
  template: '模板',
  code: '代码',
  trace: '手推',
  viz: '图',
  complexity: '复杂度',
  pitfall: '易错',
  homework: '作业',
  note: '补充',
};

function labelOf(type?: string) {
  return (type && LABELS[type]) || type || '';
}

function kindLabel(kind: string) {
  return { concept: '概念课', algorithm: '算法课', problem: '题目课', paper: '论文课' }[kind] ?? kind;
}

function escapeHtml(s: unknown) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function exportMarkdown(courseTitle: string, lesson: any, blocks: Block[]) {
  const lines: string[] = [`# ${lesson.title}`, '', `> ${lesson.objective}`, ''];
  for (const b of blocks) {
    switch (b.type) {
      case 'goal':
        lines.push(`**目标**：${b.text}`, '');
        break;
      case 'analogy':
        lines.push('## 类比', b.text ?? '', '');
        break;
      case 'problem':
        lines.push('## 问题', b.text ?? '', '');
        break;
      case 'bruteforce':
        lines.push('## 笨办法', b.text ?? '');
        if (b.code) lines.push('```python', b.code, '```');
        if (b.waste) lines.push(`> 浪费在：${b.waste}`);
        lines.push('');
        break;
      case 'derive':
        lines.push('## 推导');
        (b.steps ?? []).forEach((s: any, i: number) => {
          lines.push(`${i + 1}. **${s.title}** — ${s.text}`);
          if (s.why) lines.push(`   > 因为 ${s.why}`);
        });
        lines.push('');
        break;
      case 'predict':
        lines.push('## 先猜', b.prompt ?? '', '', `答案：${b.answer ?? ''}`, '');
        break;
      case 'template':
        lines.push(`## 模板：${b.title ?? ''}`, '');
        lines.push('| 问题 | 答案 |', '| --- | --- |');
        (b.rows ?? []).forEach((r: any) => lines.push(`| ${r.q} | ${r.a} |`));
        lines.push('');
        break;
      case 'code':
        lines.push('## 代码', '```python', b.source ?? '', '```', '');
        break;
      case 'trace':
        lines.push(`## 手推：${b.title ?? ''}`, '');
        lines.push(`| ${(b.columns ?? []).join(' | ')} |`);
        lines.push(`| ${(b.columns ?? []).map(() => '---').join(' | ')} |`);
        (b.rows ?? []).forEach((r: any[]) => lines.push(`| ${r.join(' | ')} |`));
        lines.push('');
        break;
      case 'complexity':
        lines.push('## 复杂度', b.text ?? '', '');
        break;
      case 'pitfall':
        lines.push('## 易错');
        (b.items ?? []).forEach((p: any) => lines.push(`- ✕ ${p.wrong} → ✓ ${p.right}（${p.why}）`));
        lines.push('');
        break;
      case 'homework':
        lines.push('## 作业');
        (b.items ?? []).forEach((h: any) => lines.push(`- [${h.kind}] ${h.prompt}`));
        lines.push('');
        break;
      default:
        break;
    }
  }
  const blob = new Blob([`<!-- ${courseTitle} -->\n`, lines.join('\n')], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${lesson.title}.md`;
  a.click();
  URL.revokeObjectURL(url);
}
